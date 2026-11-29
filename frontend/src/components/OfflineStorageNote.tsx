import { useEffect, useState } from 'react';
import { FiHardDrive } from 'react-icons/fi';
import { formatBytes } from './QuotaMeter';

/**
 * Calm, informational note about the browser's offline copy (replaces the old
 * "volatile storage" pop-up). Your files are always safe on the server.
 */
export default function OfflineStorageNote() {
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usage, setUsage] = useState<number | null>(null);

  useEffect(() => {
    const s = (navigator as any).storage;
    if (!s) return;
    s.persisted?.().then((p: boolean) => setPersisted(p)).catch(() => {});
    s.estimate?.().then((e: { usage?: number }) => setUsage(e.usage ?? null)).catch(() => {});
  }, []);

  if (persisted === null && usage === null) return null;
  return (
    <div className="flex items-start gap-3 p-3 rounded-xl bg-white/5 border border-line">
      <FiHardDrive size={16} className="text-cyan mt-0.5 shrink-0" aria-hidden />
      <div className="text-sm">
        <p className="text-white font-medium">Offline copy on this device{usage !== null ? `: ${formatBytes(usage)}` : ''}</p>
        <p className="text-fg-muted mt-0.5">
          {persisted
            ? 'Your browser keeps this copy until you sign out.'
            : 'Your browser may clear this copy when the device is low on space. Your files stay safe on the server and are downloaded again when needed.'}
        </p>
      </div>
    </div>
  );
}
