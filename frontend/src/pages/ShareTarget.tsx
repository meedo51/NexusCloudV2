import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { FiLink, FiX, FiArrowRight } from 'react-icons/fi';
import { useAuth } from '../contexts/AuthContext';
import LoadingScreen from '../components/LoadingScreen';
import toast from 'react-hot-toast';

export default function ShareTarget() {
  const { isAuthenticated, loading } = useAuth();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setTitle(params.get('title') || '');
    setText(params.get('text') || '');
    setUrl(params.get('url') || '');
    if (!params.get('url') && params.get('text')) {
      const match = params.get('text')!.match(/https?:\/\/[^\s]+/);
      if (match) setUrl(match[0]);
    }
  }, []);

  if (loading) return <LoadingScreen />;
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-space px-6">
        <div className="text-center">
          <p className="text-xl font-bold text-white mb-2">Share into NexusCloud</p>
          <p className="text-sm text-white/50 mb-6">You need to sign in to save shared content.</p>
          <button
            onClick={() => navigate(`/login?redirect=${encodeURIComponent('/share-target')}`)}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-cyan to-cyan/80 text-space font-semibold text-sm hover:opacity-90 transition-opacity"
          >
            Sign in
          </button>
        </div>
      </div>
    );
  }

  const hasContent = Boolean(title || text || url || notes);

  const saveLink = async () => {
    const target = url || (text && text.match(/https?:\/\/[^\s]+/)?.[0]) || '';
    if (!target) {
      toast.error('No URL to save');
      return;
    }
    const name = (title || (text && text.replace(/\s+/g, ' ').trim().slice(0, 60)) || 'Shared link').replace(/[\/\\:*?"<>|]/g, '') || 'Shared link';
    try {
      toast.success('Link saved to your dashboard');
      navigate(`/?action=newfile&title=${encodeURIComponent(name)}&content=${encodeURIComponent(`${target}${notes ? `\n\n${notes}` : ''}`)}`);
    } catch (err) {
      toast.error('Failed to save link');
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-space px-6">
      <div className="gradient-mesh fixed inset-0 pointer-events-none" />
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative w-full max-w-md glass-strong rounded-2xl border border-white/10 p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan to-coral flex items-center justify-center">
              <FiLink size={18} className="text-space" />
            </div>
            <h1 className="text-lg font-bold text-white">Save to NexusCloud</h1>
          </div>
          <button
            onClick={() => navigate('/')}
            className="text-white/40 hover:text-white transition-colors"
            aria-label="Cancel"
          >
            <FiX size={18} />
          </button>
        </div>

        {title && <p className="text-sm font-medium text-white">{title}</p>}
        {text && text !== url && <p className="text-sm text-white/60 break-words">{text}</p>}
        {url && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-cyan break-all">
            <FiLink size={14} className="flex-shrink-0" />
            <span className="truncate">{url}</span>
          </div>
        )}

        <textarea
          value={notes}
          onChange={e => setNotes(e.target.value)}
          placeholder="Add notes (optional)"
          className="w-full h-20 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-sm text-white outline-none focus:border-cyan/50 placeholder:text-white/30 resize-none"
        />

        <div className="flex items-center gap-3">
          <button
            onClick={saveLink}
            disabled={!hasContent}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan to-cyan/80 text-space font-semibold text-sm hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            Save link <FiArrowRight size={14} />
          </button>
          <button
            onClick={() => navigate('/?action=upload')}
            className="px-4 py-2.5 rounded-xl glass text-sm text-white/70 hover:bg-white/5 transition-colors"
          >
            Upload a file instead
          </button>
        </div>
      </motion.div>
    </div>
  );
}
