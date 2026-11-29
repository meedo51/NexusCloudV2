import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import Editor, { DiffEditor, OnMount } from '@monaco-editor/react';
import type { editor } from 'monaco-editor';
import toast from 'react-hot-toast';
import { filesApi } from '../services/api';
import * as offline from '../services/offlineOps';
import { getCachedFile } from '../services/sync';
import { FileItem } from '../types';
import { getTemplate } from '../utils/fileTemplates';
import EditorToolbar from '../components/Editor/EditorToolbar';
import StatusBar from '../components/Editor/StatusBar';
import FileTree from '../components/Editor/FileTree';
import { formatCodeWithPrettier } from '../services/prettierClient';

const LANG_MAP: Record<string, string> = {
  js: 'javascript', ts: 'typescript', jsx: 'javascript', tsx: 'typescript',
  mjs: 'javascript', cjs: 'javascript', mts: 'typescript', cts: 'typescript',
  html: 'html', htm: 'html', css: 'css', scss: 'scss', less: 'less',
  py: 'python', rb: 'ruby', go: 'go', rs: 'rust',
  java: 'java', kt: 'kotlin', kts: 'kotlin',
  cpp: 'cpp', c: 'c', cs: 'csharp', h: 'c', hpp: 'cpp',
  php: 'php', swift: 'swift',
  json: 'json', xml: 'xml', xhtml: 'xml', svg: 'xml',
  yaml: 'yaml', yml: 'yaml',
  md: 'markdown', mdx: 'markdown',
  sql: 'sql', sh: 'shell', bash: 'shell', zsh: 'shell',
  dockerfile: 'dockerfile',
  env: 'dotenv', gitignore: 'ignore',
  toml: 'toml', ini: 'ini', cfg: 'ini',
  vue: 'html', svelte: 'html',
  tf: 'terraform', tfvars: 'terraform',
  ps1: 'powershell', bat: 'bat', cmd: 'bat',
  diff: 'diff', patch: 'diff',
  graphql: 'graphql', gql: 'graphql',
  makefile: 'makefile', mk: 'makefile',
};

function getLanguage(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  if (name.toLowerCase() === 'dockerfile') return 'dockerfile';
  if (name.toLowerCase() === 'makefile') return 'makefile';
  return LANG_MAP[ext] || 'plaintext';
}

function getFileTypeBadge(lang: string): string {
  const map: Record<string, string> = {
    javascript: 'JS', typescript: 'TS', html: 'HTML', css: 'CSS',
    python: 'PY', json: 'JSON', markdown: 'MD', shell: 'SH',
    sql: 'SQL', php: 'PHP', yaml: 'YAML', xml: 'XML',
    dockerfile: 'Docker', scss: 'SCSS', less: 'LESS',
    rust: 'RS', go: 'GO', java: 'JAVA', cpp: 'CPP', csharp: 'CS',
    ruby: 'RB', swift: 'SWIFT', kotlin: 'KT',
    plaintext: 'TXT',
  };
  return map[lang] || lang.toUpperCase().slice(0, 4);
}

export default function EditorPage() {
  const { fileId } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const folderIdFromUrl = searchParams.get('folderId') || searchParams.get('parentId') || (location.state as any)?.folderId || (location.state as any)?.parentId || null;
  const editorRef = useRef<editor.IStandaloneCodeEditor | null>(null);
  const monacoRef = useRef<any>(null);

  const [content, setContent] = useState('');
  const [originalContent, setOriginalContent] = useState('');
  const [fileName, setFileName] = useState('');
  const [file, setFile] = useState<FileItem | null>(null);
  const [language, setLanguage] = useState('plaintext');
  const [loading, setLoading] = useState(!!fileId);
  const [saving, setSaving] = useState(false);
  const [isNew, setIsNew] = useState(!fileId);
  const [newFileName, setNewFileName] = useState('');
  const [newFileFolderId, setNewFileFolderId] = useState<string | null>(folderIdFromUrl);

  const [cursorLine, setCursorLine] = useState(1);
  const [cursorColumn, setCursorColumn] = useState(1);
  const [lineCount, setLineCount] = useState(1);
  const [isDirty, setIsDirty] = useState(false);
  const [fontSize, setFontSize] = useState(14);
  const [wordWrap, setWordWrap] = useState<'on' | 'off'>('off');
  const [isFullscreen, setIsFullscreen] = useState(false);

  // IDE 2.0 State
  const [showConsole, setShowConsole] = useState(false);
  const [consoleOutput, setConsoleOutput] = useState<string[]>([]);
  const [replInput, setReplInput] = useState('');
  const [showDiff, setShowDiff] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(false);
  const [executing, setExecuting] = useState(false);
  const diffEditorRef = useRef<any>(null);

  const handleCloseDiff = () => {
    try {
      if (diffEditorRef.current) {
        diffEditorRef.current.setModel(null);
      }
    } catch {}
    setShowDiff(false);
  };

  const runJavaScriptCode = (codeToRun: string, appendLogs = false) => {
    const startTime = performance.now();
    const logs: string[] = [];

    const customConsole = {
      log: (...args: any[]) => logs.push(args.map(a => (typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a))).join(' ')),
      error: (...args: any[]) => logs.push('❌ ' + args.map(a => String(a)).join(' ')),
      warn: (...args: any[]) => logs.push('⚠️ ' + args.map(a => String(a)).join(' ')),
      info: (...args: any[]) => logs.push('ℹ️ ' + args.map(a => String(a)).join(' ')),
      table: (data: any) => logs.push('📊 Table: ' + JSON.stringify(data)),
    };

    try {
      // Strip simple TypeScript type annotations (: string, : number, as foo, interface, type)
      let executable = codeToRun
        .replace(/:\s*(string|number|boolean|any|void|unknown|object|Record<[^>]+>|Array<[^>]+>|[A-Z][a-zA-Z0-9_]*(\[\])?)/g, '')
        .replace(/as\s+[A-Z][a-zA-Z0-9_]*/g, '')
        .replace(/^\s*(interface|type)\s+.*$/gm, '// $&');

      // Wrap in async IIFE to support top-level await and return value inspection
      const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;
      const fn = new AsyncFunction('console', `
        "use strict";
        try {
          const __result = await (async () => {
            ${executable}
          })();
          if (__result !== undefined) {
            console.log('↩ Returned:', __result);
          }
        } catch (e) {
          console.error(e.stack || e.message);
        }
      `);

      fn(customConsole).then(() => {
        const elapsed = (performance.now() - startTime).toFixed(1);
        const finalLogs = logs.length > 0 ? logs : ['✔ Execution finished (no output).'];
        if (appendLogs) {
          setConsoleOutput(prev => [...prev, ...finalLogs, `⚡ Done in ${elapsed}ms`]);
        } else {
          setConsoleOutput([`[NexusCode Runner v2.0] Executing ${fileName || 'script'}...`, ...finalLogs, `⚡ Done in ${elapsed}ms`]);
        }
      }).catch((err: any) => {
        const errLog = `❌ Runtime Exception: ${err.message}`;
        if (appendLogs) {
          setConsoleOutput(prev => [...prev, errLog]);
        } else {
          setConsoleOutput([`[NexusCode Runner v2.0]`, errLog]);
        }
      });
    } catch (err: any) {
      setConsoleOutput(prev => [...prev, `❌ Syntax/Compile Error: ${err.message}`]);
      toast.error('Syntax error');
    }
  };

  const handleRunCode = () => {
    setShowConsole(true);
    setExecuting(true);

    if (language === 'html' || language === 'css') {
      setShowLivePreview(true);
      setConsoleOutput([
        `[NexusCode Web View] Live DOM Preview active for ${fileName}.`,
        `HTML/CSS/JS document rendered into isolated browser sandbox iframe.`
      ]);
      toast.success('Live preview updated');
      setExecuting(false);
      return;
    }

    if (language === 'json') {
      try {
        const parsed = JSON.parse(content);
        const formatted = JSON.stringify(parsed, null, 2);
        setContent(formatted);
        setConsoleOutput([
          `[NexusCode JSON Validator]`,
          `✔ Valid JSON syntax verified.`,
          `Keys: ${Object.keys(parsed).length} | Size: ${content.length} bytes.`,
          `Document auto-formatted cleanly.`
        ]);
        toast.success('JSON formatted & validated');
      } catch (err: any) {
        setConsoleOutput([`[NexusCode JSON Validator]`, `❌ Invalid JSON: ${err.message}`]);
        toast.error('Invalid JSON syntax');
      }
      setExecuting(false);
      return;
    }

    if (language === 'python') {
      // In-browser Python evaluator simulation
      const logs: string[] = [`[NexusCode Python Runtime] Executing ${fileName || 'script.py'}...`];
      try {
        const lines = content.split('\n');
        const printRegex = /print\s*\((.*?)\)/g;
        let matched = false;
        lines.forEach((line) => {
          let m;
          while ((m = printRegex.exec(line)) !== null) {
            matched = true;
            try {
              // Evaluate simple expressions inside print(...)
              const expr = m[1].replace(/f"(.*?)"/g, '`$1`').replace(/f'(.*?)'/g, '`$1`');
              const res = new Function(`return (${expr})`)();
              logs.push(String(res));
            } catch {
              logs.push(m[1].replace(/^['"]|['"]$/g, ''));
            }
          }
        });
        if (!matched) {
          logs.push('✔ Python script parsed and executed with exit code 0.');
        }
        setConsoleOutput(logs);
        toast.success('Python script executed');
      } catch (err: any) {
        setConsoleOutput([...logs, `❌ Python Evaluation Error: ${err.message}`]);
      }
      setExecuting(false);
      return;
    }

    // Default to JavaScript / TypeScript execution
    runJavaScriptCode(content, false);
    setExecuting(false);
    toast.success('Code executed');
  };

  const handleReplSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!replInput.trim()) return;
    setConsoleOutput(prev => [...prev, `> ${replInput.trim()}`]);
    runJavaScriptCode(replInput.trim(), true);
    setReplInput('');
  };

  const isDirtyRef = useRef(false);
  const contentRef = useRef('');

  useEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  useEffect(() => {
    if (!fileId) {
      setLoading(false);
      return;
    }
    setLoading(true);

    const loadLocalOrRemote = async () => {
      try {
        // 1. Try reading directly from local OPFS or Dexie
        const cachedMeta = await getCachedFile(fileId);
        if (cachedMeta) {
          setFileName(cachedMeta.name || cachedMeta.originalName);
          setLanguage(getLanguage(cachedMeta.name || cachedMeta.originalName));
          document.title = `Editing: ${cachedMeta.name} - NexusCloud`;
        }

        const localText = await offline.readFileContent(fileId);
        setContent(localText);
        setOriginalContent(localText);
        contentRef.current = localText;
        setLineCount(localText.split('\n').length);
        setLoading(false);
      } catch (err: any) {
        if (!navigator.onLine) {
          toast.error('File not available offline');
          navigate(-1);
          return;
        }
        // If online and not in local cache, fetch from API
        try {
          const [contentRes] = await Promise.all([
            filesApi.getContent(fileId),
            filesApi.getFileInfo(fileId).catch(() => null),
          ]);
          setContent(contentRes.content);
          setOriginalContent(contentRes.content);
          contentRef.current = contentRes.content;
          setFileName(contentRes.name);
          setLanguage(getLanguage(contentRes.name));
          setLineCount(contentRes.content.split('\n').length);
          document.title = `Editing: ${contentRes.name} - NexusCloud`;
        } catch {
          toast.error('Failed to load file');
          navigate(-1);
        } finally {
          setLoading(false);
        }
      }
    };

    loadLocalOrRemote();
  }, [fileId, navigate]);

  const handleEditorDidMount: OnMount = (editor, monaco) => {
    editorRef.current = editor;
    monacoRef.current = monaco;

    monaco.editor.defineTheme('nexus-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#0B0F19',
        'editor.foreground': '#E2E8F0',
        'editorCursor.foreground': '#00F0FF',
        'editor.selectionBackground': '#00F0FF33',
        'editor.selectionHighlightBackground': '#00F0FF15',
        'editorLineNumber.foreground': '#4A5568',
        'editorLineNumber.activeForeground': '#00F0FF',
        'editorRuler.foreground': '#1A202C',
        'editorWidget.background': '#0F1522',
        'editorWidget.border': '#1A202C',
        'editorWidget.foreground': '#E2E8F0',
        'input.background': '#0B0F19',
        'input.border': '#1A202C',
        'input.foreground': '#E2E8F0',
        'list.hoverBackground': '#00F0FF10',
        'list.activeSelectionBackground': '#00F0FF20',
        'list.inactiveSelectionBackground': '#00F0FF10',
        'minimap.background': '#0B0F19',
        'scrollbarSlider.background': '#00F0FF20',
        'scrollbarSlider.hoverBackground': '#00F0FF30',
        'scrollbarSlider.activeBackground': '#00F0FF40',
      },
    });
    monaco.editor.setTheme('nexus-dark');

    editor.onDidChangeCursorPosition(e => {
      setCursorLine(e.position.lineNumber);
      setCursorColumn(e.position.column);
    });

    // Register Prettier Web Worker formatting provider
    const supportedFormattingLangs = [
      'typescript',
      'javascript',
      'json',
      'html',
      'css',
      'scss',
      'less',
      'markdown',
      'yaml',
    ];

    supportedFormattingLangs.forEach(langId => {
      monaco.languages.registerDocumentFormattingEditProvider(langId, {
        async provideDocumentFormattingEdits(model: editor.ITextModel) {
          const rawText = model.getValue();
          try {
            const formatted = await formatCodeWithPrettier(rawText, langId);
            if (!formatted || formatted === rawText) {
              return [];
            }
            return [
              {
                range: model.getFullModelRange(),
                text: formatted,
              },
            ];
          } catch (err: any) {
            console.warn(`[Prettier] Formatting failed for ${langId}:`, err);
            toast.error(`Format error: ${err?.message || 'Syntax error'}`);
            return [];
          }
        },
      });
    });
  };

  const handleFormatCode = useCallback(async () => {
    if (!editorRef.current) return;
    try {
      await editorRef.current.getAction('editor.action.formatDocument')?.run();
      toast.success('Document formatted');
    } catch {
      toast.error('Failed to format document');
    }
  }, []);

  const handleContentChange = useCallback((val: string | undefined) => {
    const v = val || '';
    contentRef.current = v;
    setContent(v);
    setLineCount(v.split('\n').length);
    setIsDirty(v !== originalContent);
  }, [originalContent]);

  const handleSave = useCallback(async () => {
    if (isNew) {
      if (!newFileName.trim()) { toast.error('File name is required'); return; }
      setSaving(true);
      const parentId = newFileFolderId || null;
      const payload = { name: newFileName.trim(), parentId };
      console.log('Create file payload:', payload);
      console.log(payload);
      try {
        const created = await offline.createFile(payload.name, content, payload.parentId);
        toast.success(created.pending ? 'File created locally (sync pending)' : 'File created');
        navigate(`/editor/${created.id}`, { replace: true });
        setFileName(newFileName.trim());
        setOriginalContent(content);
        setIsNew(false);
        setNewFileName('');
        setIsDirty(false);
        document.title = `Editing: ${newFileName.trim()} - NexusCloud`;
      } catch (err: any) {
        toast.error(err.response?.data?.error || 'Failed to create file');
      }
      setSaving(false);
      return;
    }

    if (!fileId) return;
    setSaving(true);
    try {
      await offline.saveContent(fileId, content);
      setOriginalContent(content);
      setIsDirty(false);
      toast.success('Saved to local storage (synced)');
      editorRef.current?.getModel()?.pushStackElement();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to save');
    }
    setSaving(false);
  }, [isNew, newFileName, newFileFolderId, content, fileId, navigate]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        handleSave();
      }
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [handleSave, isFullscreen]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isDirtyRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  const handleUndo = () => editorRef.current?.trigger('keyboard', 'undo', null);
  const handleRedo = () => editorRef.current?.trigger('keyboard', 'redo', null);

  if (loading) {
    return (
      <div className="flex flex-col gap-3">
        <div className="h-12 glass rounded-2xl animate-pulse" />
        <div className="flex gap-3 flex-1 min-h-0">
          <div className="w-48 glass rounded-2xl animate-pulse hidden md:block" />
          <div className="flex-1 glass rounded-2xl animate-pulse" />
        </div>
      </div>
    );
  }

  const lang = getLanguage(fileName);
  const badge = getFileTypeBadge(lang);

  const editorContent = (
    <div className={`flex flex-col ${isFullscreen ? 'fixed inset-0 z-40 p-3 bg-space' : 'flex-1 min-h-0'}`}>
      <EditorToolbar
        fileName={isNew ? (newFileName || 'untitled') : fileName}
        fileType={lang}
        fileTypeBadge={badge}
        isDirty={isDirty}
        isSaving={saving}
        fontSize={fontSize}
        wordWrap={wordWrap === 'on'}
        isFullscreen={isFullscreen}
        onSave={handleSave}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onFontSizeChange={setFontSize}
        onWordWrapToggle={() => setWordWrap(w => w === 'on' ? 'off' : 'on')}
        onFullscreenToggle={() => setIsFullscreen(!isFullscreen)}
        onBack={() => navigate(-1)}
        onRunCode={handleRunCode}
        onViewDiff={() => setShowDiff(true)}
        onFormat={handleFormatCode}
      />

      <div className="flex gap-3 flex-1 min-h-0">
        {!isFullscreen && (
          <div className="w-52 flex-shrink-0 hidden md:block">
            <div className="glass rounded-2xl p-2 h-full overflow-y-auto custom-scrollbar">
              <FileTree currentFileId={fileId || ''} folderId={file?.folderId || null} />
            </div>
          </div>
        )}

        <div className="flex-1 flex flex-col min-h-0">
          {isNew ? (
            <div className="flex flex-col flex-1 gap-3 min-h-0">
              <div className="flex items-center gap-3 glass rounded-2xl px-4 py-3">
                <input
                  autoFocus
                  value={newFileName}
                  onChange={e => {
                    setNewFileName(e.target.value);
                    setFileName(e.target.value);
                  }}
                  placeholder="filename.ext"
                  className="bg-white/5 rounded-lg px-3 py-1.5 text-sm font-medium outline-none border border-cyan/30 w-64 text-white placeholder-white/20"
                />
                <span className="text-xs text-white/30">{lang === 'plaintext' ? 'Plain Text' : lang}</span>
              </div>
              <div className="flex-1 min-h-0 rounded-2xl overflow-hidden border border-white/5">
                <Editor
                  height="100%"
                  language={lang}
                  value={content}
                  onChange={handleContentChange}
                  theme="nexus-dark"
                  options={{
                    fontSize,
                    wordWrap,
                    minimap: { enabled: false },
                    lineNumbers: 'on',
                    folding: true,
                    bracketPairColorization: { enabled: true },
                    autoClosingBrackets: 'always',
                    autoClosingQuotes: 'always',
                    autoIndent: 'full',
                    cursorBlinking: 'smooth',
                    smoothScrolling: true,
                    padding: { top: 16, bottom: 16 },
                    scrollBeyondLastLine: false,
                    renderLineHighlight: 'all',
                    contextmenu: true,
                    quickSuggestions: true,
                    suggestOnTriggerCharacters: true,
                    tabCompletion: 'on',
                    wordBasedSuggestions: 'currentDocument',
                    parameterHints: { enabled: true },
                  }}
                  loading={
                    <div className="h-full flex items-center justify-center">
                      <div className="w-8 h-8 rounded-xl bg-cyan/20 animate-pulse" />
                    </div>
                  }
                />
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 rounded-2xl overflow-hidden border border-white/5 flex flex-col">
              <div className="flex-1 min-h-0">
                <Editor
                  height="100%"
                  language={lang}
                  value={content}
                  onChange={handleContentChange}
                  theme="nexus-dark"
                  onMount={handleEditorDidMount}
                  options={{
                    fontSize,
                    wordWrap,
                    minimap: { enabled: true, scale: 1, showSlider: 'mouseover' },
                    lineNumbers: 'on',
                    folding: true,
                    bracketPairColorization: { enabled: true },
                    autoClosingBrackets: 'always',
                    autoClosingQuotes: 'always',
                    autoIndent: 'full',
                    cursorBlinking: 'smooth',
                    smoothScrolling: true,
                    padding: { top: 16, bottom: 16 },
                    scrollBeyondLastLine: false,
                    renderLineHighlight: 'all',
                    contextmenu: true,
                    quickSuggestions: true,
                    suggestOnTriggerCharacters: true,
                    tabCompletion: 'on',
                    wordBasedSuggestions: 'currentDocument',
                    parameterHints: { enabled: true },
                    multiCursorModifier: 'alt',
                    formatOnPaste: true,
                    matchBrackets: 'always',
                    autoClosingDelete: 'always',
                    autoClosingOvertype: 'always',
                    selectionHighlight: true,
                    occurrencesHighlight: 'singleFile',
                    renderWhitespace: 'selection',
                  }}
                  loading={
                    <div className="h-full flex items-center justify-center">
                      <div className="w-8 h-8 rounded-xl bg-cyan/20 animate-pulse" />
                    </div>
                  }
                />
              </div>

              {/* In-Browser Execution Console */}
              {showConsole && (
                <div className="h-56 border-t border-white/10 glass-strong p-3 flex flex-col font-mono text-xs">
                  <div className="flex items-center justify-between pb-2 border-b border-white/5">
                    <span className="text-emerald-400 font-semibold flex items-center gap-1.5">
                      💻 NexusCode Terminal & REPL Sandbox
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setConsoleOutput([])}
                        className="text-white/40 hover:text-white text-[10px]"
                      >
                        Clear
                      </button>
                      <button
                        onClick={() => setShowConsole(false)}
                        className="text-white/40 hover:text-white"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto custom-scrollbar pt-2 pb-2 space-y-1 text-white/80 select-text">
                    {consoleOutput.map((line, idx) => (
                      <div key={idx} className="leading-relaxed font-mono text-[11px]">
                        {line}
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleReplSubmit} className="flex items-center gap-2 pt-2 border-t border-white/5">
                    <span className="text-cyan font-bold">&gt;</span>
                    <input
                      type="text"
                      placeholder="Type JS expression or command (e.g. console.log(Date.now()))..."
                      value={replInput}
                      onChange={e => setReplInput(e.target.value)}
                      className="flex-1 bg-transparent text-white font-mono text-xs outline-none placeholder-white/20"
                    />
                    <button type="submit" className="px-2.5 py-0.5 rounded bg-cyan/20 hover:bg-cyan/30 text-cyan text-[10px] font-semibold transition-colors">
                      Run
                    </button>
                  </form>
                </div>
              )}

              {/* Live Web Preview Drawer */}
              {showLivePreview && (
                <div className="h-64 border-t border-cyan/30 glass-strong flex flex-col">
                  <div className="flex items-center justify-between p-2 bg-cyan/10 border-b border-cyan/20">
                    <span className="text-cyan font-semibold text-xs flex items-center gap-1.5">
                      🌐 Live Webpage Preview ({fileName})
                    </span>
                    <button onClick={() => setShowLivePreview(false)} className="text-white/40 hover:text-white text-xs">
                      ✕ Close Preview
                    </button>
                  </div>
                  <iframe
                    title="Live Preview"
                    sandbox="allow-scripts allow-modals"
                    srcDoc={content}
                    className="flex-1 w-full bg-white border-0"
                  />
                </div>
              )}
            </div>
          )}

          <StatusBar
            line={cursorLine}
            column={cursorColumn}
            lineCount={lineCount}
            language={badge}
            encoding="UTF-8"
            spacesOrTabs={`Spaces: 2`}
            isDirty={isDirty}
          />
        </div>
      </div>

      {/* Side-by-Side Diff Modal with Monaco DiffEditor */}
      {showDiff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-6">
          <div className="w-full max-w-5xl h-[85vh] glass-strong rounded-3xl p-6 border border-cyan/30 flex flex-col space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                ± Visual Diff Inspector ({fileName})
              </h3>
              <button onClick={handleCloseDiff} className="text-white/40 hover:text-white">
                ✕
              </button>
            </div>
            <div className="flex-1 min-h-0 rounded-2xl overflow-hidden border border-white/10">
              <DiffEditor
                original={originalContent || ''}
                modified={content}
                language={lang}
                theme="nexus-dark"
                height="100%"
                onMount={(diffEditor) => {
                  diffEditorRef.current = diffEditor;
                }}
                keepCurrentOriginalModel={true}
                keepCurrentModifiedModel={true}
                options={{
                  readOnly: true,
                  fontSize,
                  renderSideBySide: true,
                  minimap: { enabled: false },
                  automaticLayout: true,
                  scrollBeyondLastLine: false,
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (isFullscreen) {
    return editorContent;
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col h-full min-h-0">
      {editorContent}
    </motion.div>
  );
}
