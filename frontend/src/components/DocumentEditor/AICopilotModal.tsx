import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiZap, FiCheck, FiX, FiRefreshCw, FiCopy, FiCornerDownLeft,
  FiGlobe, FiSliders, FiList, FiAlignLeft
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import { aiApi } from '../../services/api';

interface AICopilotModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedText: string;
  onApply: (replacementText: string) => void;
}

export default function AICopilotModal({
  isOpen, onClose, selectedText, onApply,
}: AICopilotModalProps) {
  const [promptText, setPromptText] = useState(selectedText || '');
  const [resultText, setResultText] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedAction, setSelectedAction] = useState('summarize');
  const [targetLang, setTargetLang] = useState('Spanish');
  const [targetTone, setTargetTone] = useState('professional');

  if (!isOpen) return null;

  const handleRunCopilot = async (action: string) => {
    if (!promptText.trim() || loading) return;
    setSelectedAction(action);
    setLoading(true);
    try {
      const res = await aiApi.copilot({
        action,
        text: promptText.trim(),
        targetLang,
        tone: targetTone,
      });
      setResultText(res.result);
      toast.success('AI processing complete');
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'AI Copilot request failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-md p-4">
      <motion.div
        initial={{ scale: 0.95, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="w-full max-w-2xl glass-strong rounded-3xl p-6 border border-cyan/30 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-white/5 pb-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan via-purple-500 to-pink-500 flex items-center justify-center text-black font-bold shadow-md shadow-cyan/20">
              <FiZap size={16} />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">AI writing assistant</h3>
              <p className="text-[11px] text-fg-subtle">Writing assistant, summarizer, translator, and outline generator</p>
            </div>
          </div>
          <button aria-label="Close" title="Close" onClick={onClose} className="p-1.5 rounded-lg text-fg-subtle hover:text-white">
            <FiX size={18} />
          </button>
        </div>

        {/* Action Pills */}
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => handleRunCopilot('summarize')}
            className={`px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-colors ${
              selectedAction === 'summarize' ? 'bg-cyan/20 text-cyan border border-cyan/30' : 'glass text-white/60 hover:text-white'
            }`}
          >
            📋 Summarize
          </button>
          <button
            onClick={() => handleRunCopilot('fix_grammar')}
            className={`px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-colors ${
              selectedAction === 'fix_grammar' ? 'bg-cyan/20 text-cyan border border-cyan/30' : 'glass text-white/60 hover:text-white'
            }`}
          >
            ✨ Fix Grammar
          </button>
          <button
            onClick={() => handleRunCopilot('change_tone')}
            className={`px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-colors ${
              selectedAction === 'change_tone' ? 'bg-cyan/20 text-cyan border border-cyan/30' : 'glass text-white/60 hover:text-white'
            }`}
          >
            🎭 Change Tone
          </button>
          <button
            onClick={() => handleRunCopilot('generate_outline')}
            className={`px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-colors ${
              selectedAction === 'generate_outline' ? 'bg-cyan/20 text-cyan border border-cyan/30' : 'glass text-white/60 hover:text-white'
            }`}
          >
            📑 Make Outline
          </button>
          <button
            onClick={() => handleRunCopilot('make_table')}
            className={`px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-colors ${
              selectedAction === 'make_table' ? 'bg-cyan/20 text-cyan border border-cyan/30' : 'glass text-white/60 hover:text-white'
            }`}
          >
            📊 Make Table
          </button>
          <button
            onClick={() => handleRunCopilot('translate')}
            className={`px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-colors ${
              selectedAction === 'translate' ? 'bg-cyan/20 text-cyan border border-cyan/30' : 'glass text-white/60 hover:text-white'
            }`}
          >
            🌐 Translate
          </button>
        </div>

        {/* Options Row (Language / Tone) */}
        {selectedAction === 'translate' && (
          <div className="flex items-center gap-2 text-xs text-white/60">
            <span>Target Language:</span>
            <select
              value={targetLang}
              onChange={e => setTargetLang(e.target.value)}
              className="p-1.5 rounded-xl glass border border-white/10 text-white bg-transparent"
            >
              {['Spanish', 'French', 'German', 'Japanese', 'Chinese', 'Arabic', 'Portuguese'].map(l => (
                <option key={l} value={l} className="bg-slate-900">{l}</option>
              ))}
            </select>
          </div>
        )}

        {selectedAction === 'change_tone' && (
          <div className="flex items-center gap-2 text-xs text-white/60">
            <span>Desired Tone:</span>
            <select
              value={targetTone}
              onChange={e => setTargetTone(e.target.value)}
              className="p-1.5 rounded-xl glass border border-white/10 text-white bg-transparent"
            >
              <option value="professional" className="bg-slate-900">Professional</option>
              <option value="casual" className="bg-slate-900">Casual</option>
              <option value="academic" className="bg-slate-900">Academic & Formal</option>
            </select>
          </div>
        )}

        {/* Text Areas */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 min-h-[160px]">
          <div className="flex flex-col space-y-1">
            <label className="text-[11px] text-fg-subtle uppercase">Input Text:</label>
            <textarea
              rows={6}
              value={promptText}
              onChange={e => setPromptText(e.target.value)}
              placeholder="Paste or type text to process..."
              className="w-full flex-1 p-3 rounded-2xl glass border border-white/10 text-xs text-white/90 focus:outline-none focus:border-cyan"
            />
          </div>

          <div className="flex flex-col space-y-1">
            <label className="text-[11px] text-fg-subtle uppercase">AI Output:</label>
            <div className="w-full flex-1 p-3 rounded-2xl bg-black/40 border border-cyan/20 text-xs text-cyan font-mono overflow-y-auto custom-scrollbar whitespace-pre-wrap">
              {loading ? (
                <div className="flex items-center gap-2 text-fg-subtle animate-pulse py-8 justify-center">
                  <FiZap className="animate-spin" /> Synthesizing with AI Copilot...
                </div>
              ) : (
                resultText || '(Click an AI action above to see results)'
              )}
            </div>
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between pt-2 border-t border-white/5">
          <button
            onClick={() => handleRunCopilot(selectedAction)}
            disabled={loading || !promptText.trim()}
            className="px-4 py-2 rounded-xl bg-cyan hover:bg-cyan/85 text-space font-semibold text-xs shadow-md disabled:opacity-30"
          >
            {loading ? 'Processing...' : 'Run Action'}
          </button>

          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="px-3 py-1.5 rounded-xl glass text-xs text-white/60 hover:text-white"
            >
              Cancel
            </button>
            <button
              onClick={() => {
                if (resultText) {
                  onApply(resultText);
                  onClose();
                  toast.success('Inserted AI content into document');
                }
              }}
              disabled={!resultText}
              className="px-4 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-xs font-semibold hover:bg-emerald-500/30 disabled:opacity-30 flex items-center gap-1.5"
            >
              <FiCornerDownLeft size={14} /> Apply to Document
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
