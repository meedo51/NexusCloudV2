import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FiDownload, FiX } from 'react-icons/fi';
import { usePWA } from '../contexts/PWAContext';

export default function InstallPrompt() {
  const { canInstall, promptInstall } = usePWA();
  const [dismissed, setDismissed] = useState(false);

  const show = canInstall && !dismissed;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 40 }}
          className="fixed bottom-20 md:bottom-6 right-4 left-4 md:left-auto md:right-6 z-[60] max-w-sm glass-strong rounded-2xl border border-cyan/20 shadow-2xl p-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-cyan to-coral flex items-center justify-center flex-shrink-0">
              <FiDownload size={18} className="text-space" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-white">Install NexusCloud</p>
              <p className="text-xs text-white/50 mt-0.5">Add to your home screen for quick access and offline-ready app.</p>
              <div className="flex items-center gap-3 mt-3">
                <button
                  onClick={promptInstall}
                  className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-cyan to-cyan/80 text-space text-xs font-semibold hover:opacity-90 transition-opacity"
                >
                  Install
                </button>
                <button
                  onClick={() => setDismissed(true)}
                  className="px-3 py-1.5 rounded-lg text-white/50 text-xs hover:text-white hover:bg-white/5 transition-colors"
                >
                  Not now
                </button>
              </div>
            </div>
            <button
              onClick={() => setDismissed(true)}
              className="text-white/40 hover:text-white transition-colors flex-shrink-0"
              aria-label="Dismiss install prompt"
            >
              <FiX size={16} />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
