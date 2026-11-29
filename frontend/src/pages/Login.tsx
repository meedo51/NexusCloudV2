import { useState, useEffect } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { FiKey } from 'react-icons/fi';
import { useAuth } from '../contexts/AuthContext';
import { authenticateWithPasskey, getWebAuthnConfig, passkeysSupported, passkeyAutofillSupported, cancelPasskeyPrompt, isPasskeyCancel, passkeyErrorMessage } from '../services/webauthn';
import toast from 'react-hot-toast';

export default function Login() {
  const { login, passkeyLogin, isAuthenticated, pending2FA, verifyLogin2FA, cancel2FA } = useAuth();
  const [searchParams] = useSearchParams();
  const redirect = searchParams.get('redirect') || '/';
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [backupCode, setBackupCode] = useState('');
  const [passkeySupported, setPasskeySupported] = useState(false);

  useEffect(() => {
    getWebAuthnConfig().then(c => setPasskeySupported(c.enabled && passkeysSupported())).catch(() => setPasskeySupported(false));
  }, []);

  // Offer saved passkeys in the username field's autofill list (where the browser supports it).
  useEffect(() => {
    if (!passkeySupported || isAuthenticated || pending2FA) return;
    let active = true;
    passkeyAutofillSupported().then(ok => {
      if (!ok || !active) return;
      authenticateWithPasskey({ autofill: true })
        .then(res => { if (active) { passkeyLogin(res.token, res.user); toast.success('Welcome back!'); } })
        .catch(err => { if (active && !isPasskeyCancel(err)) toast.error(passkeyErrorMessage(err, 'Passkey sign-in failed')); });
    });
    return () => { active = false; cancelPasskeyPrompt(); };
  }, [passkeySupported, isAuthenticated, pending2FA, passkeyLogin]);

  if (isAuthenticated) return <Navigate to={redirect} replace />;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || !password) {
      toast.error('Please fill in all fields');
      return;
    }
    setLoading(true);
    try {
      await login(username, password);
      toast.success('Welcome back!');
    } catch (err: any) {
      // "2FA required" is not an error: the code form appears (pending2FA is set in context).
      if (err?.message !== '2FA required') {
        toast.error(err?.response?.data?.error || (navigator.onLine ? 'Sign-in failed. Please try again.' : 'You are offline.'));
      }
    }
    setLoading(false);
  };

  const handle2FASubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      if (backupCode) {
        await verifyLogin2FA(undefined, backupCode);
      } else {
        await verifyLogin2FA(totpCode);
      }
      toast.success('Welcome back!');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Invalid 2FA code');
    }
    setLoading(false);
  };

  // No username needed: the browser lists the passkeys it has for this site.
  const handlePasskey = async () => {
    setLoading(true);
    try {
      const res = await authenticateWithPasskey();
      passkeyLogin(res.token, res.user);
      toast.success('Welcome back!');
    } catch (err: any) {
      if (!isPasskeyCancel(err)) toast.error(passkeyErrorMessage(err, 'Passkey sign-in failed. Try again or use your password.'));
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4">
      <div className="gradient-mesh" />
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="glass-strong rounded-3xl p-8 w-full max-w-sm"
      >
        <div className="mb-4">
          <Link
            to="/home"
            className="text-xs text-fg-subtle hover:text-cyan transition-colors inline-flex items-center gap-1.5"
          >
            ← Back to NexusCloud Home
          </Link>
        </div>

        {!pending2FA ? (
          <>
            <div className="text-center mb-6">
              <h1 className="text-3xl font-bold mb-1">
                <span className="text-gradient">NexusCloud</span>
              </h1>
              <p className="text-cyan text-xs font-semibold uppercase tracking-wider mb-2">Local-First Cloud Workspace</p>
              <p className="text-fg-subtle text-xs">Sign in to your sovereign storage & Google Drive sync peer</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-username" className="text-xs text-fg-subtle block mb-1.5">Username</label>
                <input
                  id="login-username"
                  name="username"
                  autoComplete="username webauthn"
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
                  placeholder="Enter username"
                />
              </div>
              <div>
                <label htmlFor="login-password" className="text-xs text-fg-subtle block mb-1.5">Password</label>
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
                  placeholder="Enter password"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan to-cyan/80 text-space font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {loading ? 'Signing in...' : 'Sign In'}
              </button>

              {passkeySupported && (
                <button
                  type="button"
                  onClick={handlePasskey}
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl glass hover:bg-white/5 text-white text-sm font-medium transition disabled:opacity-50"
                >
                  <FiKey size={16} />
                  Sign in with passkey
                </button>
              )}
            </form>
          </>
        ) : (
          <>
            <div className="text-center mb-8">
              <h1 className="text-3xl font-bold mb-2">
                <span className="text-gradient">NexusCloud</span>
              </h1>
              <p className="text-fg-subtle text-sm">Two-factor authentication required</p>
            </div>

            <form onSubmit={handle2FASubmit} className="space-y-4">
              <div>
                <label className="text-xs text-fg-subtle block mb-1.5">Authentication Code</label>
                <input
                  value={totpCode}
                  onChange={e => setTotpCode(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors text-center tracking-widest"
                  placeholder="000000"
                  maxLength={6}
                  disabled={!!backupCode}
                />
              </div>

              <div className="flex items-center gap-2">
                <div className="flex-1 h-px bg-white/10" />
                <span className="text-xs text-fg-subtle">or</span>
                <div className="flex-1 h-px bg-white/10" />
              </div>

              <div>
                <label className="text-xs text-fg-subtle block mb-1.5">Backup Code</label>
                <input
                  value={backupCode}
                  onChange={e => setBackupCode(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
                  placeholder="Enter backup code"
                  disabled={!!totpCode}
                />
              </div>

              <button
                type="submit"
                disabled={loading || (!totpCode && !backupCode)}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan to-cyan/80 text-space font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {loading ? 'Verifying...' : 'Verify'}
              </button>

              <button
                type="button"
                onClick={cancel2FA}
                className="w-full py-2 rounded-xl text-fg-subtle hover:text-white text-sm transition-colors"
              >
                Cancel
              </button>
            </form>
          </>
        )}

        {!pending2FA && (
          <>
            <p className="text-center text-sm text-fg-subtle mt-6">
              Don't have an account?{' '}
              <Link to="/register" className="text-cyan hover:underline">Create one</Link>
            </p>
            <div className="flex items-center justify-center gap-4 mt-6 text-xs text-fg-subtle">
              <Link to="/privacy" className="hover:text-fg-muted transition-colors">Privacy Policy</Link>
              <span>•</span>
              <Link to="/terms" className="hover:text-fg-muted transition-colors">Terms of Service</Link>
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
}
