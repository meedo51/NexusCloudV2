import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiCpu, FiSend, FiX, FiPlus, FiTrash2, FiFileText,
  FiBookOpen, FiZap, FiCheck
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import { aiApi } from '../services/api';
import { AIConversation, AIMessage } from '../types';

interface AIAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  contextFileId?: string;
}

export default function AIAssistantModal({ isOpen, onClose, contextFileId }: AIAssistantModalProps) {
  const [conversations, setConversations] = useState<AIConversation[]>([]);
  const [currentConvId, setCurrentConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<AIMessage[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      loadConversations();
    }
  }, [isOpen]);

  const loadConversations = async () => {
    try {
      const list = await aiApi.getConversations();
      setConversations(list);
      if (list.length > 0) {
        loadConversationMessages(list[0].id);
      } else {
        startNewChat();
      }
    } catch {}
  };

  const loadConversationMessages = async (id: string) => {
    try {
      const conv = await aiApi.getConversation(id);
      setCurrentConvId(id);
      setMessages(conv.messages || []);
    } catch {}
  };

  const startNewChat = async () => {
    try {
      const conv = await aiApi.createConversation({
        title: 'New AI Assistant Chat',
        scope: contextFileId ? 'file' : 'drive',
        contextFileId,
      });
      setConversations(prev => [conv, ...prev]);
      setCurrentConvId(conv.id);
      setMessages([
        {
          id: 'welcome',
          conversationId: conv.id,
          role: 'assistant',
          content: 'Hello! I am your NexusAI Drive Assistant. Ask me anything about your files, PDFs, invoices, and documents. I synthesize answers with citations from your storage!',
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch {}
  };

  const handleSend = async (customPrompt?: string) => {
    const textToSend = customPrompt || inputMessage;
    if (!textToSend.trim() || loading) return;

    const userMsg: AIMessage = {
      id: String(Date.now()),
      conversationId: currentConvId || '',
      role: 'user',
      content: textToSend.trim(),
      createdAt: new Date().toISOString(),
    };

    setMessages(prev => [...prev, userMsg]);
    if (!customPrompt) setInputMessage('');
    setLoading(true);

    try {
      const res = await aiApi.chat({
        conversationId: currentConvId || undefined,
        message: textToSend.trim(),
        contextFileId,
        scope: contextFileId ? 'file' : 'drive',
      });

      if (!currentConvId) {
        setCurrentConvId(res.conversationId);
      }
      setMessages(prev => [...prev, res.message]);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'AI assistant failed to respond');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-end bg-black/60 backdrop-blur-sm">
        <motion.div
          initial={{ x: '100%' }}
          animate={{ x: 0 }}
          exit={{ x: '100%' }}
          transition={{ type: 'spring', damping: 25, stiffness: 200 }}
          className="w-full max-w-lg h-full glass-strong border-l border-cyan/30 flex flex-col p-5 space-y-4 shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-white/5 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-cyan via-purple-500 to-pink-500 flex items-center justify-center text-black font-bold text-sm shadow-md shadow-cyan/20">
                <FiZap size={16} />
              </div>
              <div>
                <h3 className="font-bold text-sm text-white flex items-center gap-1.5">
                  NexusAI Drive Assistant
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-cyan/10 text-cyan border border-cyan/30">
                    RAG v2.0
                  </span>
                </h3>
                <p className="text-[11px] text-fg-subtle">Context-aware Q&A with your documents</p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={startNewChat}
                className="p-2 rounded-xl glass hover:bg-white/10 text-white/60 hover:text-cyan transition-colors"
                title="New Chat"
              >
                <FiPlus size={16} />
              </button>
              <button aria-label="Close" title="Close"
                onClick={onClose}
                className="p-2 rounded-xl glass hover:bg-white/10 text-white/60 hover:text-white transition-colors"
              >
                <FiX size={16} />
              </button>
            </div>
          </div>

          {/* Messages Container */}
          <div className="flex-1 overflow-y-auto space-y-3.5 custom-scrollbar pr-1">
            {messages.map((m, i) => {
              const isAssistant = m.role === 'assistant';
              return (
                <div
                  key={m.id || i}
                  className={`flex flex-col ${isAssistant ? 'items-start' : 'items-end'}`}
                >
                  <div
                    className={`p-3.5 rounded-2xl max-w-[90%] text-xs leading-relaxed ${
                      isAssistant
                        ? 'glass border border-cyan/20 text-white/90 bg-slate-900/60'
                        : 'bg-gradient-to-r from-cyan to-blue-500 text-black font-medium shadow-md'
                    }`}
                  >
                    <div className="whitespace-pre-wrap">{m.content}</div>

                    {/* Sources tags if available */}
                    {m.sources && m.sources.length > 0 && (
                      <div className="mt-2.5 pt-2 border-t border-white/10 space-y-1">
                        <span className="text-[11px] font-mono text-cyan uppercase tracking-wider block">
                          Cited Sources:
                        </span>
                        {m.sources.map((src, sIdx) => (
                          <div key={sIdx} className="text-[11px] text-white/60 flex items-center gap-1">
                            <FiFileText size={10} className="text-cyan shrink-0" />
                            <span className="font-semibold text-white/80">{src.fileName}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="text-[11px] font-mono text-fg-subtle mt-1 px-1">
                    {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              );
            })}

            {loading && (
              <div className="flex items-center gap-2 text-xs text-cyan glass p-3 rounded-2xl w-fit">
                <span className="w-2 h-2 rounded-full bg-cyan animate-ping" />
                <span>Searching drive and synthesizing response...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Quick Prompts */}
          <div className="space-y-1.5 border-t border-white/5 pt-3">
            <span className="text-[11px] font-mono text-fg-subtle uppercase tracking-wider">Quick Suggestions:</span>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => handleSend('Summarize all my recent documents and notes')}
                className="text-[11px] px-2.5 py-1 rounded-lg glass hover:bg-cyan/20 text-white/70 hover:text-cyan transition-colors"
              >
                📋 Summarize recent docs
              </button>
              <button
                onClick={() => handleSend('What projects or milestones are mentioned in my files?')}
                className="text-[11px] px-2.5 py-1 rounded-lg glass hover:bg-cyan/20 text-white/70 hover:text-cyan transition-colors"
              >
                🎯 Find project milestones
              </button>
              <button
                onClick={() => handleSend('Find any invoices, payments, or contracts')}
                className="text-[11px] px-2.5 py-1 rounded-lg glass hover:bg-cyan/20 text-white/70 hover:text-cyan transition-colors"
              >
                💳 Find invoices & contracts
              </button>
            </div>
          </div>

          {/* Input Box */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              placeholder="Ask anything about your drive..."
              value={inputMessage}
              onChange={e => setInputMessage(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSend()}
              className="flex-1 px-4 py-3 rounded-2xl glass border border-white/10 text-xs text-white placeholder-white/50 focus:outline-none focus:border-cyan"
            />
            <button aria-label="Send" title="Send"
              onClick={() => handleSend()}
              disabled={!inputMessage.trim() || loading}
              className="p-3 rounded-2xl bg-gradient-to-r from-cyan to-blue-500 text-black font-bold shadow-lg shadow-cyan/20 disabled:opacity-30 disabled:cursor-not-allowed hover:scale-105 transition-all"
            >
              <FiSend size={16} />
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
