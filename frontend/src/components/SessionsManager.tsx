import { useCallback, useEffect, useState } from 'react';
import { FiMonitor, FiSmartphone, FiLogOut } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { authApi, AuthSession } from '../services/api';

function describeDevice(ua: string | null): { label: string; mobile: boolean } {
  const s = ua || '';
  const mobile = /Android|iPhone|iPad|Mobile/i.test(s);
  const os = /Windows/i.test(s) ? 'Windows' : /Android/i.test(s) ? 'Android' : /iPhone|iPad|iOS/i.test(s) ? 'iOS'
    : /Mac OS X|Macintosh/i.test(s) ? 'macOS' : /Linux/i.test(s) ? 'Linux' : '';
  const browser = /Edg\//i.test(s) ? 'Edge' : /OPR\//i.test(s) ? 'Opera' : /Chrome\//i.test(s) ? 'Chrome'
    : /Firefox\//i.test(s) ? 'Firefox' : /Safari\//i.test(s) ? 'Safari' : '';
  const label = [browser, os].filter(Boolean).join(' on ') || (s ? s.slice(0, 40) : 'Unknown device');
  return { label, mobile };
}

const when = (d: string) => new Date(d).toLocaleString();

/** Lists the signed-in devices (server-side sessions) and lets the user sign them out. */
export function SessionsManager() {
  const [sessions, setSessions] = useState<AuthSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setSessions(await authApi.listSessions()); }
    catch { toast.error('Failed to load sessions'); }
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const revoke = async (id: string) => {
    setBusy(id);
    try { await authApi.revokeSession(id); toast.success('Device signed out'); await load(); }
    catch { toast.error('Failed to sign out device'); }
    setBusy(null);
  };

  const revokeOthers = async () => {
    setBusy('others');
    try { const r = await authApi.revokeOtherSessions(); toast.success(r.message); await load(); }
    catch { toast.error('Failed to sign out other devices'); }
    setBusy(null);
  };

  const others = sessions.filter(s => !s.current).length;

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div>
          <p className="text-white text-sm font-medium">Devices &amp; sessions</p>
          <p className="text-xs text-fg-subtle mt-0.5">Where your account is signed in</p>
        </div>
        {others > 0 && (
          <button onClick={revokeOthers} disabled={busy === 'others'}
            className="px-3 py-1.5 rounded-xl text-xs bg-coral/20 text-coral hover:bg-coral/30 transition disabled:opacity-50">
            Sign out other devices
          </button>
        )}
      </div>
      {loading ? (
        <p className="text-xs text-fg-subtle">Loading…</p>
      ) : (
        <ul className="space-y-2">
          {sessions.map(s => {
            const d = describeDevice(s.userAgent);
            const Icon = d.mobile ? FiSmartphone : FiMonitor;
            return (
              <li key={s.id} className="flex items-center justify-between p-3 rounded-xl bg-white/5">
                <div className="flex items-center gap-3 min-w-0">
                  <Icon className="text-fg-subtle shrink-0" size={16} />
                  <div className="min-w-0">
                    <p className="text-sm text-white truncate">
                      {d.label}
                      {s.current && <span className="ml-2 text-[11px] px-1.5 py-0.5 rounded bg-cyan/20 text-cyan">This device</span>}
                    </p>
                    <p className="text-xs text-fg-subtle truncate">
                      {s.ipAddress ? `${s.ipAddress.replace(/^::ffff:/, '')} · ` : ''}last active {when(s.lastUsedAt)}
                    </p>
                  </div>
                </div>
                {!s.current && (
                  <button onClick={() => revoke(s.id)} disabled={busy === s.id} title="Sign out this device"
                    className="p-2 rounded-lg text-fg-subtle hover:text-coral hover:bg-white/10 transition disabled:opacity-50">
                    <FiLogOut size={14} />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
