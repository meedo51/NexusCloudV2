import { useState } from 'react';
import { webdavApi } from '../services/api';
import { WebDAVInfo } from '../types';
import { AppPasswordsManager } from '../components/AppPasswordsManager';

export default function WebDAVSettings() {
  const [info, setInfo] = useState<WebDAVInfo | null>(null);
  const [loading, setLoading] = useState(false);

  const loadInfo = async () => {
    setLoading(true);
    try {
      const data = await webdavApi.info();
      if (!data || typeof data !== 'object' || !data.instructions) {
        throw new Error('Invalid response');
      }
      setInfo(data);
    } catch {}
    setLoading(false);
  };

  return (
    <div className="max-w-3xl mx-auto w-full space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white leading-tight flex items-center gap-2">WebDAV Access</h1>
        <p className="text-fg-subtle mt-1">Mount your NexusCloud as a network drive</p>
      </div>

      {!info ? (
        <button onClick={loadInfo} disabled={loading} className="px-6 py-2.5 bg-cyan text-space font-medium rounded-xl hover:bg-cyan/90 transition disabled:opacity-50">
          {loading ? 'Loading...' : 'Show Connection Info'}
        </button>
      ) : (
        <div className="space-y-4">
          <div className="glass p-6 rounded-2xl space-y-3">
            <h2 className="text-lg font-semibold text-white">Connection Details</h2>
            <div className="space-y-2">
              <div>
                <label className="text-xs text-fg-subtle">Server URL</label>
                <code className="block text-cyan bg-white/5 px-3 py-2 rounded-lg mt-1 break-all select-all">{info.url}</code>
              </div>
              <div>
                <label className="text-xs text-fg-subtle">Username</label>
                <p className="text-white bg-white/5 px-3 py-2 rounded-lg mt-1">{info.username} (use your email)</p>
              </div>
              <div>
                <label className="text-xs text-fg-subtle">Password</label>
                <p className="text-fg-muted bg-white/5 px-3 py-2 rounded-lg mt-1">
                  NexusCloud password (or App-Specific Password if 2FA is enabled)
                </p>
              </div>
            </div>
          </div>

          <div className="glass p-6 rounded-2xl space-y-3">
            <h2 className="text-lg font-semibold text-white">Mount Instructions</h2>
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-medium text-cyan mb-1">Windows</h3>
                <p className="text-sm text-fg-muted">{info.instructions?.windows || ''}</p>
              </div>
              <div>
                <h3 className="text-sm font-medium text-cyan mb-1">macOS</h3>
                <p className="text-sm text-fg-muted">{info.instructions?.mac || ''}</p>
              </div>
              <div>
                <h3 className="text-sm font-medium text-cyan mb-1">Linux</h3>
                <p className="text-sm text-fg-muted">{info.instructions?.linux || ''}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* App Passwords Manager */}
      <div className="glass p-6 rounded-2xl">
        <AppPasswordsManager />
      </div>
    </div>
  );
}
