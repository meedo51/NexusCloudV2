import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FiWifiOff, FiRefreshCw, FiCheckCircle, FiUploadCloud } from 'react-icons/fi';
import { usePWA } from '../contexts/PWAContext';
import { useSync } from '../hooks/useSync';

export default function OfflineBanner() {
  const { online, offlineReady } = usePWA();
  const { pendingCount, syncing, triggerSync } = useSync();
  const [readyToast, setReadyToast] = useState(false);

  useEffect(() => {
    if (offlineReady) {
      setReadyToast(true);
      const t = setTimeout(() => setReadyToast(false), 4000);
      return () => clearTimeout(t);
    }
  }, [offlineReady]);

  if (online && !readyToast) return null;

  return (
    <AnimatePresence>
      {online && readyToast && (
        <motion.div
          initial={{ y: -40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -40, opacity: 0 }}
          className="fixed top-0 inset-x-0 z-[70] flex items-center justify-center"
        >
          <div className="mt-3 flex items-center gap-2 px-4 py-2 rounded-full glass-strong border border-green-500/30 text-xs text-green-400 shadow-lg">
            <FiCheckCircle size={13} />
            Ready to work offline
          </div>
        </motion.div>
      )}
      {!online && (
        <motion.div
          initial={{ y: -40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -40, opacity: 0 }}
          className="fixed top-0 inset-x-0 z-[70] flex items-center justify-center px-4"
        >
          <div className="mt-3 flex items-center gap-2 px-4 py-2 rounded-full glass-strong border border-coral/30 text-xs text-coral shadow-lg">
            <FiWifiOff size={13} />
            You are offline
            {pendingCount > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded-full bg-coral/20 text-coral flex items-center gap-1">
                <FiUploadCloud size={10} />
                {pendingCount} pending
              </span>
            )}
          </div>
        </motion.div>
      )}
      {online && pendingCount > 0 && (
        <motion.button
          initial={{ y: -40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -40, opacity: 0 }}
          onClick={() => triggerSync()}
          disabled={syncing}
          className="fixed top-0 left-1/2 -translate-x-1/2 z-[70] mt-14 flex items-center gap-2 px-4 py-2 rounded-full glass-strong border border-cyan/30 text-xs text-cyan shadow-lg hover:bg-white/5 transition-colors disabled:opacity-60"
        >
          <FiRefreshCw size={12} className={syncing ? 'animate-spin' : ''} />
          {syncing ? 'Syncing...' : `${pendingCount} change${pendingCount === 1 ? '' : 's'} pending — tap to sync`}
        </motion.button>
      )}
    </AnimatePresence>
  );
}
