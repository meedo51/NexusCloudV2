import type { Editor } from '@tiptap/react';
import { motion } from 'framer-motion';
import { FiType, FiAlignLeft, FiClock, FiUsers, FiWifi, FiWifiOff } from 'react-icons/fi';

interface StatusBarProps {
  editor: Editor | null;
  version?: number;
  whitePage?: boolean;
  collabStatus?: 'synced' | 'connecting' | 'offline';
  connectedUsers?: number;
}

export default function StatusBar({ editor, version, whitePage, collabStatus = 'offline', connectedUsers = 1 }: StatusBarProps) {
  if (!editor) return null;

  const wordCount = editor.storage.characterCount?.words?.() || 0;
  const charCount = editor.storage.characterCount?.characters?.() || 0;
  const isDark = !whitePage;

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`fixed bottom-0 left-0 right-0 px-4 py-1.5 flex items-center justify-between text-xs border-t ${
        isDark
          ? 'glass-strong border-white/5 text-fg-subtle'
          : 'bg-gray-100 border-gray-200 text-gray-500'
      }`}
    >
      <div className="flex items-center gap-4">
        <span className="flex items-center gap-1.5">
          <FiType size={12} />
          {wordCount} words
        </span>
        <span className="flex items-center gap-1.5">
          <FiAlignLeft size={12} />
          {charCount} characters
        </span>
        <span className="flex items-center gap-1.5">
          <FiClock size={12} />
          Auto-save enabled
        </span>
        <span className="flex items-center gap-1.5 border-l border-white/10 pl-3">
          {collabStatus === 'synced' ? (
            <>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="text-emerald-400 font-medium">Yjs Synced</span>
            </>
          ) : collabStatus === 'connecting' ? (
            <>
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
              <span className="text-amber-400 font-medium">Yjs Connecting...</span>
            </>
          ) : (
            <>
              <span className="w-2 h-2 rounded-full bg-cyan/50" />
              <span className="text-cyan/70 font-medium">IndexedDB Vectors (Offline)</span>
            </>
          )}
        </span>
      </div>
      <div className="flex items-center gap-4">
        {connectedUsers > 1 && (
          <span className="flex items-center gap-1 text-cyan font-medium">
            <FiUsers size={12} />
            {connectedUsers} active
          </span>
        )}
        <span className={isDark ? 'text-fg-subtle' : 'text-gray-400'}>v{version || 1}</span>
      </div>
    </motion.div>
  );
}
