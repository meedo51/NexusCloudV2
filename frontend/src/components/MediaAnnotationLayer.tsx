import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiMessageSquare, FiSend, FiX, FiCheck, FiTrash2, FiCornerDownRight } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { annotationsApi } from '../services/api';
import { FileAnnotation } from '../types';

interface MediaAnnotationLayerProps {
  fileId: string;
  targetType: 'image' | 'video' | 'code' | 'pdf' | 'general';
  active: boolean;
  onToggleActive?: () => void;
}

export default function MediaAnnotationLayer({
  fileId, targetType, active, onToggleActive,
}: MediaAnnotationLayerProps) {
  const [annotations, setAnnotations] = useState<FileAnnotation[]>([]);
  const [activePinId, setActivePinId] = useState<string | null>(null);
  const [newCommentPos, setNewCommentPos] = useState<{ x: number; y: number } | null>(null);
  const [newCommentText, setNewCommentText] = useState('');
  const [replyText, setReplyText] = useState('');

  useEffect(() => {
    if (fileId) {
      loadAnnotations();
    }
  }, [fileId]);

  const loadAnnotations = async () => {
    try {
      const data = await annotationsApi.getByFile(fileId);
      setAnnotations(data);
    } catch {}
  };

  const handleContainerClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setNewCommentPos({ x, y });
    setActivePinId(null);
  };

  const handleCreateAnnotation = async () => {
    if (!newCommentText.trim() || !newCommentPos) return;
    try {
      const created = await annotationsApi.create(fileId, {
        targetType,
        position: newCommentPos,
        content: newCommentText.trim(),
      });
      setAnnotations(prev => [...prev, created]);
      setNewCommentPos(null);
      setNewCommentText('');
      toast.success('Pinpoint annotation placed');
    } catch {
      toast.error('Failed to create annotation');
    }
  };

  const handleAddReply = async (annotationId: string) => {
    if (!replyText.trim()) return;
    try {
      const reply = await annotationsApi.addReply(annotationId, replyText.trim());
      setAnnotations(prev =>
        prev.map(a => (a.id === annotationId ? { ...a, replies: [...(a.replies || []), reply] } : a))
      );
      setReplyText('');
      toast.success('Reply added');
    } catch {
      toast.error('Failed to add reply');
    }
  };

  const handleResolve = async (annotationId: string, currentStatus: boolean) => {
    try {
      await annotationsApi.update(annotationId, { resolved: !currentStatus });
      setAnnotations(prev =>
        prev.map(a => (a.id === annotationId ? { ...a, resolved: !currentStatus } : a))
      );
      toast.success(!currentStatus ? 'Marked as resolved' : 'Reopened');
    } catch {
      toast.error('Failed to update status');
    }
  };

  const handleDelete = async (annotationId: string) => {
    try {
      await annotationsApi.delete(annotationId);
      setAnnotations(prev => prev.filter(a => a.id !== annotationId));
      setActivePinId(null);
      toast.success('Annotation deleted');
    } catch {
      toast.error('Failed to delete annotation');
    }
  };

  return (
    <div
      onClick={handleContainerClick}
      className={`absolute inset-0 z-30 ${active ? 'cursor-crosshair' : 'pointer-events-none'}`}
    >
      {/* Existing Pinpoints */}
      {annotations.map((ann, idx) => {
        const posX = ann.position?.x ?? 50;
        const posY = ann.position?.y ?? 50;
        const isSelected = activePinId === ann.id;

        return (
          <div
            key={ann.id}
            style={{ left: `${posX}%`, top: `${posY}%` }}
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-auto"
            onClick={e => {
              e.stopPropagation();
              setActivePinId(isSelected ? null : ann.id);
            }}
          >
            {/* Pin Badge */}
            <motion.button
              whileHover={{ scale: 1.2 }}
              className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shadow-lg transition-all ${
                ann.resolved
                  ? 'bg-slate-700 text-white/50 border border-white/20'
                  : isSelected
                  ? 'bg-gradient-to-r from-pink-500 to-purple-600 text-white scale-110 ring-4 ring-pink-500/30'
                  : 'bg-gradient-to-r from-cyan to-blue-500 text-black shadow-cyan/50'
              }`}
            >
              {ann.resolved ? <FiCheck size={12} /> : idx + 1}
            </motion.button>

            {/* Expanded Comment Card */}
            {isSelected && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                onClick={e => e.stopPropagation()}
                className="absolute left-1/2 top-9 -translate-x-1/2 w-72 glass-strong rounded-2xl p-4 border border-cyan/30 shadow-2xl z-50 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between border-b border-white/5 pb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-white truncate">{ann.displayName || ann.username || 'User'}</span>
                    <span className="text-[11px] text-fg-subtle">{new Date(ann.createdAt).toLocaleDateString()}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleResolve(ann.id, ann.resolved)}
                      className={`p-1 rounded-lg text-[11px] flex items-center gap-1 ${
                        ann.resolved ? 'text-green-400 bg-green-500/10' : 'text-fg-subtle hover:text-white'
                      }`}
                    >
                      <FiCheck size={12} /> {ann.resolved ? 'Resolved' : 'Resolve'}
                    </button>
                    <button aria-label="Delete" title="Delete" onClick={() => handleDelete(ann.id)} className="p-1 text-red-400 hover:text-red-300">
                      <FiTrash2 size={12} />
                    </button>
                  </div>
                </div>

                <p className="text-white/90 leading-relaxed whitespace-pre-wrap">{ann.content}</p>

                {/* Replies */}
                {ann.replies && ann.replies.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-white/5 max-h-32 overflow-y-auto custom-scrollbar">
                    {ann.replies.map(r => (
                      <div key={r.id} className="p-2 rounded-xl glass text-[11px] space-y-1">
                        <div className="flex justify-between text-[11px] text-fg-subtle">
                          <span className="font-semibold text-cyan">{r.displayName || r.username}</span>
                          <span>{new Date(r.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                        <p className="text-white/80">{r.content}</p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Reply Input */}
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="text"
                    placeholder="Reply to thread..."
                    value={replyText}
                    onChange={e => setReplyText(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleAddReply(ann.id)}
                    className="flex-1 px-3 py-1.5 rounded-xl glass border border-white/10 text-xs text-white focus:outline-none focus:border-cyan"
                  />
                  <button aria-label="Send" title="Send"
                    onClick={() => handleAddReply(ann.id)}
                    className="p-2 rounded-xl bg-cyan/20 text-cyan hover:bg-cyan/30"
                  >
                    <FiSend size={12} />
                  </button>
                </div>
              </motion.div>
            )}
          </div>
        );
      })}

      {/* New Pin Creation Form */}
      {newCommentPos && (
        <div
          style={{ left: `${newCommentPos.x}%`, top: `${newCommentPos.y}%` }}
          className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-auto z-50"
          onClick={e => e.stopPropagation()}
        >
          <div className="w-6 h-6 rounded-full bg-pink-500 animate-ping absolute inset-0 -m-0.5 opacity-50" />
          <div className="w-5 h-5 rounded-full bg-pink-500 text-white font-bold text-[11px] flex items-center justify-center shadow-lg" />

          <motion.div
            initial={{ opacity: 0, scale: 0.9, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="absolute left-1/2 top-7 -translate-x-1/2 w-64 glass-strong rounded-2xl p-3.5 border border-pink-500/40 shadow-2xl space-y-2.5"
          >
            <div className="flex justify-between items-center text-xs font-semibold text-white">
              <span>Drop Pinpoint Comment</span>
              <button aria-label="Close" title="Close" onClick={() => setNewCommentPos(null)} className="text-fg-subtle hover:text-white">
                <FiX size={14} />
              </button>
            </div>
            <textarea
              rows={2}
              autoFocus
              placeholder="Leave feedback at this exact point..."
              value={newCommentText}
              onChange={e => setNewCommentText(e.target.value)}
              className="w-full p-2.5 rounded-xl glass border border-white/10 text-xs text-white focus:outline-none focus:border-pink-500"
            />
            <div className="flex justify-end gap-1.5">
              <button
                onClick={() => setNewCommentPos(null)}
                className="px-2.5 py-1 text-[11px] text-fg-subtle hover:text-white"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateAnnotation}
                className="px-3 py-1 rounded-xl bg-cyan hover:bg-cyan/85 text-space font-semibold text-[11px] shadow-md"
              >
                Post Pin
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
