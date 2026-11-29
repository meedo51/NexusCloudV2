import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { FiDownload, FiX } from 'react-icons/fi';
import { usePWA } from '../contexts/PWAContext';
import { useAuth } from '../contexts/AuthContext';
import { Button, IconButton } from './ui';

const DISMISS_KEY = 'nexuscloud_install_dismissed_at';
const DISMISS_FOR_MS = 30 * 24 * 60 * 60 * 1000;
const SHOW_AFTER_MS = 45 * 1000;

function recentlyDismissed(): boolean {
  try { return Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < DISMISS_FOR_MS; } catch { return false; }
}

/**
 * "Install the app" suggestion: only for signed-in users, only after they have
 * used the app for a while, and "Not now" is remembered for 30 days.
 */
export default function InstallPrompt() {
  const { canInstall, promptInstall } = usePWA();
  const { isAuthenticated } = useAuth();
  const [ready, setReady] = useState(false);
  const [dismissed, setDismissed] = useState(recentlyDismissed);

  useEffect(() => {
    if (!isAuthenticated || !canInstall || dismissed) return;
    const t = setTimeout(() => setReady(true), SHOW_AFTER_MS);
    return () => clearTimeout(t);
  }, [isAuthenticated, canInstall, dismissed]);

  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch {}
  };

  const show = isAuthenticated && canInstall && ready && !dismissed;

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          role="dialog"
          aria-label="Install NexusCloud"
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 40 }}
          className="fixed bottom-20 md:bottom-6 inset-x-4 md:inset-x-auto md:right-6 z-[60] md:max-w-sm glass-strong rounded-2xl border border-line-strong shadow-2xl p-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-cyan/15 text-cyan flex items-center justify-center shrink-0">
              <FiDownload size={18} aria-hidden />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-white">Install NexusCloud</p>
              <p className="text-sm text-fg-muted mt-0.5">Open it like an app and keep working offline.</p>
              <div className="flex items-center gap-2 mt-3">
                <Button size="sm" variant="primary" onClick={promptInstall}>Install</Button>
                <Button size="sm" variant="ghost" onClick={dismiss}>Not now</Button>
              </div>
            </div>
            <IconButton size="sm" label="Dismiss" icon={<FiX size={16} />} onClick={dismiss} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
