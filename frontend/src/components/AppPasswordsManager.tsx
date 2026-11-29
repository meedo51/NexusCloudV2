import React, { useState, useEffect } from 'react';
import { FiKey, FiTrash2, FiCopy, FiCheck, FiPlus, FiAlertCircle, FiClock, FiShield } from 'react-icons/fi';
import { appPasswordsApi } from '../services/api';
import { AppPassword } from '../types';

interface AppPasswordsManagerProps {
  className?: string;
  showTitle?: boolean;
}

export const AppPasswordsManager: React.FC<AppPasswordsManagerProps> = ({
  className = '',
  showTitle = true,
}) => {
  const [passwords, setPasswords] = useState<AppPassword[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Creation state
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [label, setLabel] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  // Plaintext display modal state (only displayed once!)
  const [newGeneratedToken, setNewGeneratedToken] = useState<string | null>(null);
  const [copied, setCopied] = useState<boolean>(false);

  // Revocation state
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);

  const fetchPasswords = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await appPasswordsApi.list();
      setPasswords(data || []);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to load app passwords');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPasswords();
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;

    try {
      setSubmitting(true);
      setError(null);

      // Generate cryptographically secure token using the Web Crypto API
      const randomBytes = new Uint8Array(24);
      window.crypto.getRandomValues(randomBytes);
      const generatedToken = 'nc_asp_' + Array.from(randomBytes, byte => byte.toString(16).padStart(2, '0')).join('');

      await appPasswordsApi.create({
        label: label.trim(),
        token: generatedToken,
      });

      // Display plaintext string to the user exactly once
      setNewGeneratedToken(generatedToken);
      setLabel('');
      setIsCreating(false);
      setCopied(false);

      // Refresh list
      await fetchPasswords();
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to create app password');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = () => {
    if (!newGeneratedToken) return;
    navigator.clipboard.writeText(newGeneratedToken);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleRevoke = async (id: string) => {
    try {
      setRevokingId(id);
      setError(null);
      await appPasswordsApi.revoke(id);
      setPasswords(prev => prev.filter(p => p.id !== id));
      setConfirmRevokeId(null);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Failed to revoke app password');
    } finally {
      setRevokingId(null);
    }
  };

  const formatDate = (isoString: string | null) => {
    if (!isoString) return 'Never used';
    const date = new Date(isoString);
    return date.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  return (
    <div className={`space-y-4 ${className}`}>
      {showTitle && (
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <FiKey className="text-cyan text-lg" />
            <h3 className="text-lg font-semibold text-white">App-Specific Passwords</h3>
          </div>
          {!isCreating && !newGeneratedToken && (
            <button
              onClick={() => setIsCreating(true)}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-cyan/15 hover:bg-cyan/25 text-cyan border border-cyan/30 text-xs rounded-xl font-medium transition"
            >
              <FiPlus size={14} />
              <span>Generate New Password</span>
            </button>
          )}
        </div>
      )}

      <p className="text-xs text-fg-subtle leading-relaxed">
        App-Specific Passwords allow third-party clients (such as WebDAV, davfs2, Cyberduck, or Windows Network Drive) to authenticate securely. When Two-Factor Authentication (2FA) is enabled on your account, WebDAV requires an App-Specific Password.
      </p>

      {error && (
        <div className="flex items-center space-x-2 p-3 bg-red-500/15 border border-red-500/30 rounded-xl text-red-300 text-xs">
          <FiAlertCircle className="flex-shrink-0" size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Generated Token Modal / Banner */}
      {newGeneratedToken && (
        <div className="p-4 bg-cyan/10 border border-cyan/30 rounded-2xl space-y-3">
          <div className="flex items-center space-x-2 text-cyan font-semibold text-sm">
            <FiShield size={16} />
            <span>New App-Specific Password Generated</span>
          </div>
          <p className="text-xs text-fg-muted">
            Please copy this password now. For your security, <strong className="text-white">it will never be displayed again</strong>.
          </p>
          <div className="flex items-center space-x-2">
            <code className="flex-1 bg-black/40 border border-white/10 px-3 py-2 rounded-xl text-cyan font-mono text-sm break-all select-all">
              {newGeneratedToken}
            </code>
            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center space-x-1.5 px-3.5 py-2 bg-cyan text-space font-medium rounded-xl hover:bg-cyan/90 transition text-xs flex-shrink-0"
            >
              {copied ? <FiCheck size={14} /> : <FiCopy size={14} />}
              <span>{copied ? 'Copied!' : 'Copy'}</span>
            </button>
          </div>
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => setNewGeneratedToken(null)}
              className="px-4 py-1.5 bg-white/10 hover:bg-white/15 text-white text-xs font-medium rounded-xl transition"
            >
              Done & Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Generate Form */}
      {isCreating && !newGeneratedToken && (
        <form onSubmit={handleGenerate} className="p-4 bg-white/5 border border-white/10 rounded-2xl space-y-3">
          <div className="font-medium text-sm text-white">Generate App Password</div>
          <div>
            <label className="block text-xs text-fg-muted mb-1">
              Device or Application Label
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Ubuntu davfs2, Cyberduck macOS, Windows Network Drive"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="w-full bg-dark/60 border border-white/15 rounded-xl px-3 py-2 text-sm text-white placeholder-fg-subtle focus:outline-none focus:border-cyan"
            />
          </div>
          <div className="flex justify-end space-x-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setIsCreating(false);
                setLabel('');
              }}
              className="px-3.5 py-1.5 bg-white/5 hover:bg-white/10 text-fg-muted text-xs rounded-xl transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !label.trim()}
              className="px-4 py-1.5 bg-cyan text-space font-medium text-xs rounded-xl hover:bg-cyan/90 transition disabled:opacity-50"
            >
              {submitting ? 'Generating...' : 'Generate Password'}
            </button>
          </div>
        </form>
      )}

      {/* Passwords List */}
      <div className="space-y-2">
        {loading ? (
          <div className="text-center py-6 text-fg-subtle text-xs">Loading app-specific passwords...</div>
        ) : passwords.length === 0 ? (
          <div className="text-center py-6 border border-white/10 border-dashed rounded-2xl p-6 text-fg-subtle text-xs">
            No app-specific passwords created yet.
          </div>
        ) : (
          passwords.map((asp) => (
            <div
              key={asp.id}
              className="flex items-center justify-between p-3.5 bg-white/5 hover:bg-white/[0.07] border border-white/10 rounded-xl transition"
            >
              <div className="space-y-1">
                <div className="flex items-center space-x-2">
                  <FiKey className="text-cyan/80 text-xs flex-shrink-0" />
                  <span className="text-white text-sm font-medium">{asp.label}</span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-fg-subtle">
                  <span className="flex items-center space-x-1">
                    <FiClock size={11} />
                    <span>Created: {formatDate(asp.createdAt)}</span>
                  </span>
                  <span>•</span>
                  <span>Last used: {formatDate(asp.lastUsedAt)}</span>
                </div>
              </div>

              <div>
                {confirmRevokeId === asp.id ? (
                  <div className="flex items-center space-x-1.5">
                    <button
                      type="button"
                      onClick={() => handleRevoke(asp.id)}
                      disabled={revokingId === asp.id}
                      className="px-2.5 py-1 bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/30 text-xs rounded-lg transition"
                    >
                      {revokingId === asp.id ? 'Revoking...' : 'Confirm'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRevokeId(null)}
                      className="px-2 py-1 text-fg-subtle hover:text-white text-xs rounded-lg transition"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmRevokeId(asp.id)}
                    className="flex items-center space-x-1 text-fg-subtle hover:text-red-400 p-1.5 rounded-lg hover:bg-red-500/10 transition text-xs"
                    title="Revoke access"
                  >
                    <FiTrash2 size={14} />
                    <span className="hidden sm:inline">Revoke</span>
                  </button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default AppPasswordsManager;

