import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { FiHardDrive } from 'react-icons/fi';
import { filesApi } from '../services/api';
import type { QuotaInfo } from '../types';

export function formatBytes(input: number | string | null | undefined): string {
  // The API returns large integers as strings (PostgreSQL BIGINT): always coerce.
  const n = Number(input) || 0;
  if (n <= 0) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${u[i]}`;
}

/** Account storage (server quota): the single storage meter shown in the app. */
export default function QuotaMeter() {
  const [q, setQ] = useState<QuotaInfo | null>(null);
  const location = useLocation();

  useEffect(() => {
    let alive = true;
    filesApi.getQuota().then((r: QuotaInfo) => { if (alive) setQ(r); }).catch(() => {});
    return () => { alive = false; };
  }, [location.pathname]);

  if (!q) return null;
  const used = Number(q.used) || 0;
  const quota = Number(q.quota) || 0;
  const pct = Math.min(100, Math.max(0, quota ? (used / quota) * 100 : 0));
  const warn = pct >= 90;
  return (
    <div className="space-y-2" aria-label="Storage used">
      <div className="flex items-center justify-between text-xs">
        <span className="flex items-center gap-1.5 text-fg-muted font-medium">
          <FiHardDrive size={13} className={warn ? 'text-amber-400' : 'text-cyan'} /> Storage
        </span>
        <span className={warn ? 'text-amber-300 font-semibold' : 'text-fg-subtle'}>{Math.round(pct)}%</span>
      </div>
      <div className="h-1.5 w-full bg-white/10 rounded-full overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <div className={`h-full rounded-full ${warn ? 'bg-amber-400' : 'bg-cyan'}`} style={{ width: `${Math.max(2, pct)}%` }} />
      </div>
      <p className="text-xs text-fg-subtle">{formatBytes(used)} of {formatBytes(quota)} used</p>
    </div>
  );
}
