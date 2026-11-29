import { useCallback, useRef, useState, useEffect, useMemo } from 'react';
import { useEditor, EditorContent, BubbleMenu } from '@tiptap/react';
import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import { getAccessToken } from '../../services/tokenStore';
import { WebsocketProvider } from 'y-websocket';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCursor from '@tiptap/extension-collaboration-cursor';
import * as syncProtocol from 'y-protocols/sync';
import * as encoding from 'lib0/encoding';
import { useAuth } from '../../contexts/AuthContext';
import { Color } from '@tiptap/extension-color';
import Highlight from '@tiptap/extension-highlight';
import TaskItem from '@tiptap/extension-task-item';
import TaskList from '@tiptap/extension-task-list';
import Link from '@tiptap/extension-link';
import Table from '@tiptap/extension-table';
import TableRow from '@tiptap/extension-table-row';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TextAlign from '@tiptap/extension-text-align';
import Underline from '@tiptap/extension-underline';
import Placeholder from '@tiptap/extension-placeholder';
import CharacterCount from '@tiptap/extension-character-count';
import FontFamily from '@tiptap/extension-font-family';
import TextStyle from '@tiptap/extension-text-style';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import StarterKit from '@tiptap/starter-kit';
import { motion } from 'framer-motion';
import {
  FiDownload, FiClock, FiSave, FiMenu, FiZap,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import DocumentToolbar from './DocumentToolbar';
import FloatingToolbar from './FloatingToolbar';
import StatusBar from './StatusBar';
import ExportDialog from './ExportDialog';
import DocumentSidebar from './DocumentSidebar';
import FindReplaceDialog from './FindReplaceDialog';
import ImageInsertModal from './ImageInsertModal';
import ImageToolbar from './ImageToolbar';
import TableProperties from './TableProperties';
import BackButton from './BackButton';
import AICopilotModal from './AICopilotModal';
import { FindReplaceExtension } from '../../extensions/FindReplaceExtension';
import { FontSizeExtension } from '../../extensions/FontSizeExtension';
import { ExtendedImage } from '../../extensions/ExtendedImage';
import { useAutoSave } from '../../hooks/useAutoSave';
import api from '../../services/api';
import type { NexusDocument } from '../../types';

interface DocumentEditorProps {
  document: NexusDocument;
  onSave: (content: string, meta: { wordCount: number; characterCount: number; updateVector?: string }) => void;
  onBack: () => void;
}

export default function DocumentEditor({ document, onSave, onBack }: DocumentEditorProps) {
  const { user } = useAuth();
  const [showExport, setShowExport] = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [showImageModal, setShowImageModal] = useState(false);
  const [showCopilot, setShowCopilot] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [whitePage, setWhitePage] = useState(false);
  const [collabStatus, setCollabStatus] = useState<'synced' | 'connecting' | 'offline'>('connecting');
  const [connectedUsers, setConnectedUsers] = useState<number>(1);

  // User cursor color based on username/id
  const userColors = ['#00F0FF', '#FF6B6B', '#4ADE80', '#A78BFA', '#FBBF24', '#F472B6', '#38BDF8'];
  const userColor = useMemo(() => {
    const name = user?.displayName || user?.username || 'NexusUser';
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
    return userColors[Math.abs(hash) % userColors.length];
  }, [user]);

  // 1. Create Yjs Document
  const ydoc = useMemo(() => new Y.Doc(), [document.id]);

  // 2. Bind Yjs document to local IndexedDB via y-indexeddb
  // Offline edits are continuously tracked as structural vectors rather than raw text replacements
  const indexeddbProvider = useMemo(() => {
    return new IndexeddbPersistence(`nexusdoc-${document.id}`, ydoc);
  }, [document.id, ydoc]);

  // 3. Bind Yjs document to WebSocket endpoint for real-time collaboration & sync
  const wsProvider = useMemo(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const wsUrl = `${protocol}//${host}/api/documents-ws`;
    const token = getAccessToken() || '';

    const provider = new WebsocketProvider(wsUrl, `nexusdoc-${document.id}`, ydoc, {
      params: token ? { token, docId: document.id } : { docId: document.id },
      connect: typeof navigator !== 'undefined' ? navigator.onLine : true,
    });

    // Access tokens are short-lived: refresh the URL param before every reconnect
    // (the server also accepts the httpOnly media cookie as a fallback).
    provider.on('status', ({ status }: { status: string }) => {
      if (status !== 'connected') {
        const fresh = getAccessToken();
        provider.params = fresh ? { token: fresh, docId: document.id } : { docId: document.id };
      }
    });

    return provider;
  }, [document.id, ydoc]);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        history: false, // Replaced by Yjs Collaboration extension
        heading: { levels: [1, 2, 3, 4, 5, 6] },
      }),
      Collaboration.configure({
        document: ydoc,
      }),
      CollaborationCursor.configure({
        provider: wsProvider,
        user: {
          name: user?.displayName || user?.username || 'Collaborator',
          color: userColor,
        },
      }),
      Underline,
      Link.configure({ openOnClick: false, HTMLAttributes: { class: 'text-cyan underline' } }),
      ExtendedImage.configure({ inline: false, allowBase64: true }),
      Table.configure({ resizable: true }),
      TableRow,
      TableCell,
      TableHeader,
      TextAlign.configure({ types: ['heading', 'paragraph'] }),
      Color,
      Highlight.configure({ multicolor: true }),
      FontFamily,
      TextStyle,
      FontSizeExtension,
      Placeholder.configure({ placeholder: 'Start writing...' }),
      CharacterCount,
      TaskList,
      TaskItem.configure({ nested: true }),
      Subscript,
      Superscript,
      FindReplaceExtension,
    ],
    editorProps: {
      attributes: {
        class: 'prose prose-invert max-w-none focus:outline-none min-h-[600px] px-10 py-8',
      },
    },
  });

  // 4. When Service Worker or browser detects network restoration, flush pending IndexedDB vectors to WebSocket
  useEffect(() => {
    const flushPendingVectors = () => {
      console.log('[Yjs Sync] Network restored: reconnecting and flushing pending IndexedDB vectors...');
      if (!wsProvider.wsconnected) {
        wsProvider.connect();
      }
      if (wsProvider.ws && wsProvider.ws.readyState === WebSocket.OPEN) {
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, 0); // messageSync
        syncProtocol.writeSyncStep1(encoder, ydoc);
        wsProvider.ws.send(encoding.toUint8Array(encoder));
      }
    };

    const handleSWMessage = (event: MessageEvent) => {
      if (
        event.data?.type === 'NETWORK_RESTORED' ||
        event.data?.type === 'YJS_SYNC_FLUSH' ||
        event.data?.type === 'BACKGROUND_SYNC'
      ) {
        flushPendingVectors();
      }
    };

    window.addEventListener('online', flushPendingVectors);
    navigator.serviceWorker?.addEventListener('message', handleSWMessage);

    return () => {
      window.removeEventListener('online', flushPendingVectors);
      navigator.serviceWorker?.removeEventListener('message', handleSWMessage);
    };
  }, [wsProvider, ydoc]);

  // 5. Track connection status and awareness
  useEffect(() => {
    const onStatus = (event: { status: 'connected' | 'connecting' | 'disconnected' }) => {
      if (event.status === 'connected') setCollabStatus('synced');
      else if (event.status === 'connecting') setCollabStatus('connecting');
      else setCollabStatus('offline');
    };

    const onAwarenessChange = () => {
      const states = wsProvider.awareness.getStates();
      setConnectedUsers(Math.max(1, states.size));
    };

    wsProvider.on('status', onStatus);
    wsProvider.awareness.on('change', onAwarenessChange);

    return () => {
      wsProvider.off('status', onStatus);
      wsProvider.awareness.off('change', onAwarenessChange);
    };
  }, [wsProvider]);

  // 6. Seed initial content if local Y.Doc is completely empty and document.content is present
  useEffect(() => {
    let isMounted = true;
    indexeddbProvider.whenSynced.then(() => {
      if (!isMounted) return;
      const fragment = ydoc.getXmlFragment('default');
      if (fragment.length === 0 && document.content && editor) {
        editor.commands.setContent(document.content);
      }
    });
    return () => {
      isMounted = false;
    };
  }, [indexeddbProvider, ydoc, document.content, editor]);

  // 7. Cleanup providers on unmount
  useEffect(() => {
    return () => {
      indexeddbProvider.destroy();
      wsProvider.destroy();
      ydoc.destroy();
    };
  }, [indexeddbProvider, wsProvider, ydoc]);

  // Helper to serialize current Yjs update vector as base64
  const getUpdateVectorBase64 = useCallback(() => {
    try {
      const state = Y.encodeStateAsUpdate(ydoc);
      let binary = '';
      for (let i = 0; i < state.byteLength; i++) {
        binary += String.fromCharCode(state[i]);
      }
      return btoa(binary);
    } catch {
      return undefined;
    }
  }, [ydoc]);

  // Toggle white-page class on outer wrapper
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    dom.classList.toggle('white-page', whitePage);
  }, [editor, whitePage]);

  // Keyboard shortcuts
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;
  const editorRef = useRef(editor);
  editorRef.current = editor;
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault();
        setShowFindReplace(prev => !prev);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        const ed = editorRef.current;
        if (ed) {
          const content = ed.getHTML();
          const meta = {
            wordCount: ed.storage.characterCount?.words?.() || 0,
            characterCount: ed.storage.characterCount?.characters?.() || 0,
            updateVector: getUpdateVectorBase64(),
          };
          setIsSaving(true);
          Promise.resolve(onSaveRef.current(content, meta)).finally(() => setIsSaving(false));
        }
        return;
      }
      if (e.key === 'Escape') {
        setShowFindReplace(false);
        setShowImageModal(false);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [getUpdateVectorBase64]);

  useAutoSave({
    editor,
    documentId: document.id,
    onSave: async (content, meta) => {
      setIsSaving(true);
      try {
        await onSave(content, { ...meta, updateVector: getUpdateVectorBase64() });
      } finally {
        setIsSaving(false);
      }
    },
  });

  const handleInsertImage = useCallback((src: string, alt?: string) => {
    if (!editor) return;
    editor.chain().focus().setImage({ src, alt: alt || '' }).run();
    setShowImageModal(false);
    toast.success('Image inserted');
  }, [editor]);

  const handleExport = async (format: string): Promise<void> => {
    if (!editor) throw new Error('Editor not ready');
    let content = '';
    let filename = document.name.replace(/[^a-zA-Z0-9_-]/g, '_');

    const backendFormat = format === 'markdown' ? 'md' : format;

    switch (format) {
      case 'html':
        content = editor.getHTML();
        filename += '.html';
        break;
      case 'markdown': {
        const TurndownService = (await import('turndown')).default;
        const turndown = new TurndownService({ headingStyle: 'atx' });
        content = turndown.turndown(editor.getHTML());
        filename += '.md';
        break;
      }
      case 'txt':
        content = editor.getText();
        filename += '.txt';
        break;
      case 'pdf': {
        const html2canvas = (await import('html2canvas')).default;
        const jsPDF = (await import('jspdf')).default;
        const canvas = await html2canvas(editor.view.dom);
        const imgData = canvas.toDataURL('image/png');
        const pdf = new jsPDF('p', 'mm', 'a4');
        const pdfWidth = pdf.internal.pageSize.getWidth();
        const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
        pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
        pdf.save(`${filename}.pdf`);
        toast.success('PDF downloaded');
        return;
      }
      default:
        content = editor.getHTML();
        filename += '.html';
    }

    const blob = new Blob([content], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);

    try {
      await api.post(`/documents/${document.id}/export`, { format: backendFormat });
    } catch {
      // Non-fatal: file was already downloaded client-side
    }

    toast.success(`Exported as ${format}`);
  };

  if (!editor) return null;

  return (
    <div className={`document-editor ${whitePage ? 'white-page' : ''} fixed inset-0 z-50 overflow-hidden ${whitePage ? 'bg-white' : 'bg-[#0B0F19]'}`}>
      {!whitePage && <div className="gradient-mesh" />}

      {/* Back button rendered via Portal to document.body */}
      <BackButton onClick={onBack} whitePage={whitePage} />

      {/* Header buttons */}
      <div className="fixed top-4 right-4 z-50 flex items-center gap-2">
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg" style={{ minHeight: 36 }}>
          {isSaving && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={`flex items-center gap-1.5 text-xs ${whitePage ? 'text-gray-400' : 'text-fg-subtle'}`}>
              <FiClock size={11} className="animate-pulse" />
              Saving...
            </motion.div>
          )}
          <span className={`text-xs ${whitePage ? 'text-gray-400' : 'text-fg-subtle'} opacity-60`}>
            v{document.version || 1}
          </span>
        </div>
        <motion.button
          whileHover={{ scale: 1.05 }}
          onClick={() => setShowCopilot(true)}
          className="glass rounded-2xl px-3 py-2 text-sm flex items-center gap-1.5 border border-cyan/30 text-cyan bg-cyan/10 hover:bg-cyan/20 transition-all font-medium shadow-sm"
          title="AI writing assistant"
        >
          <FiZap size={14} className="text-cyan animate-pulse" />
          <span className="hidden sm:inline">AI Copilot</span>
        </motion.button>
        <motion.button
          whileHover={{ scale: 1.05 }}
          onClick={() => setShowSidebar(!showSidebar)}
          className={`glass rounded-2xl px-3 py-2 text-sm flex items-center gap-2 border transition-all ${
            showSidebar
              ? 'text-cyan border-cyan/30'
              : whitePage
                ? 'text-gray-500 hover:text-gray-700 border-gray-200 hover:border-gray-400 bg-white/80'
                : 'text-white/60 hover:text-cyan border-white/5 hover:border-cyan/30'
          }`}
          title="Toggle sidebar"
        >
          <FiMenu size={14} />
        </motion.button>
        <motion.button
          whileHover={{ scale: 1.05 }}
          onClick={() => setShowExport(true)}
          className={`glass rounded-2xl px-4 py-2 text-sm flex items-center gap-2 border transition-all ${
            whitePage ? 'text-gray-500 hover:text-gray-700 border-gray-200 hover:border-gray-400 bg-white/80' : 'text-white/60 hover:text-cyan border-white/5 hover:border-cyan/30'
          }`}
        >
          <FiDownload size={14} />
          <span className="hidden sm:inline">Export</span>
        </motion.button>
      </div>

      {/* Toolbar */}
      <div className="toolbar-wrapper pt-16 px-4">
        <DocumentToolbar
          editor={editor}
          onToggleWhitePage={() => setWhitePage(!whitePage)}
          isWhitePage={whitePage}
          onOpenImageModal={() => setShowImageModal(true)}
        />
      </div>

      {/* Editor area */}
      <div className={`flex h-[calc(100vh-200px)] overflow-hidden ${whitePage ? 'bg-gray-50' : ''}`}>
        <div className="flex-1 overflow-y-auto custom-scrollbar">
          <div className="max-w-4xl mx-auto my-6">
            <div className={`rounded-2xl shadow-2xl border overflow-hidden ${
              whitePage
                ? 'bg-white border-gray-200 shadow-gray-200/50'
                : 'bg-[#0F1521] border-white/5'
            }`}>
              <BubbleMenu editor={editor} tippyOptions={{ duration: 150 }}>
                <FloatingToolbar editor={editor} />
              </BubbleMenu>
              <BubbleMenu
                editor={editor}
                pluginKey="imageMenu"
                tippyOptions={{ duration: 150, placement: 'top' }}
                shouldShow={({ editor }) => editor.isActive('image')}
              >
                <ImageToolbar editor={editor} />
              </BubbleMenu>
              <BubbleMenu
                editor={editor}
                pluginKey="tableMenu"
                tippyOptions={{ duration: 150, placement: 'top' }}
                shouldShow={({ editor }) => editor.isActive('table')}
              >
                <TableProperties editor={editor} />
              </BubbleMenu>
              <div className="p-4">
                <EditorContent editor={editor} />
              </div>
            </div>
          </div>
        </div>
        <DocumentSidebar
          editor={editor}
          document={document}
          isOpen={showSidebar}
          onClose={() => setShowSidebar(false)}
        />
      </div>

      {/* Status bar */}
      <StatusBar
        editor={editor}
        version={document.version}
        whitePage={whitePage}
        collabStatus={collabStatus}
        connectedUsers={connectedUsers}
      />

      {/* Find/Replace dialog */}
      <FindReplaceDialog
        editor={editor}
        isOpen={showFindReplace}
        onClose={() => setShowFindReplace(false)}
      />

      {/* Image Insert Modal */}
      <ImageInsertModal
        isOpen={showImageModal}
        onClose={() => setShowImageModal(false)}
        onInsert={handleInsertImage}
      />

      {/* AI Copilot Modal */}
      <AICopilotModal
        isOpen={showCopilot}
        onClose={() => setShowCopilot(false)}
        selectedText={editor.state.doc.textBetween(
          editor.state.selection.from,
          editor.state.selection.to,
          ' '
        ) || editor.getText()}
        onApply={(replacement) => {
          if (!editor.state.selection.empty) {
            editor.commands.insertContent(replacement);
          } else {
            editor.commands.setContent(replacement);
          }
        }}
      />

      {/* Export dialog */}
      {showExport && <ExportDialog onExport={handleExport} onClose={() => setShowExport(false)} />}
    </div>
  );
}
