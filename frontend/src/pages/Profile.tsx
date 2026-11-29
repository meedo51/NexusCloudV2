import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import {
  FiUser, FiMail, FiLock, FiSave, FiAtSign, FiEye, FiEyeOff,
  FiHardDrive, FiAlertTriangle, FiShield, FiServer, FiBell,
  FiKey,
} from 'react-icons/fi';
import { authApi, filesApi } from '../services/api';
import { setAccessToken } from '../services/tokenStore';
import { useAuth } from '../contexts/AuthContext';
import { QuotaInfo } from '../types';
import { formatBytes } from '../components/QuotaMeter';
import PushNotificationsCard from '../components/PushNotificationsCard';
import PasskeysCard from '../components/PasskeysCard';
import { AppPasswordsManager } from '../components/AppPasswordsManager';
import { SessionsManager } from '../components/SessionsManager';
import ThemeSwitcher from '../components/ThemeSwitcher';
import OfflineStorageNote from '../components/OfflineStorageNote';
import toast from 'react-hot-toast';

const formatSize = formatBytes;

function Profile() {
  const { user, isAdmin, refreshUser } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [username, setUsername] = useState(user?.username || '');
  const [email, setEmail] = useState(user?.email || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [quota, setQuota] = useState<QuotaInfo | null>(null);

  useEffect(() => {
    filesApi.getQuota().then(setQuota).catch(() => {});
  }, []);

  const handleProfileSave = async () => {
    setSaving(true);
    try {
      await authApi.updateProfile({ username, email, displayName });
      await refreshUser();
      toast.success('Profile updated');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to update profile');
    }
    setSaving(false);
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword) {
      toast.error('Fill in both password fields');
      return;
    }
    if (newPassword.length < 8) {
      toast.error('New password must be at least 8 characters');
      return;
    }
    setSaving(true);
    try {
      const res = await authApi.changePassword(currentPassword, newPassword);
      setAccessToken(res.token);
      setCurrentPassword('');
      setNewPassword('');
      toast.success('Password changed');
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to change password');
    }
    setSaving(false);
  };

  const quotaPercent = quota?.percent ?? 0;
  const quotaColor = quotaPercent > 90 ? 'bg-coral' : quotaPercent > 70 ? 'text-yellow' : 'bg-cyan';

  return (
    <div className="max-w-3xl mx-auto w-full space-y-6">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-bold text-white leading-tight flex items-center gap-2">Profile</h1>
        <p className="text-sm text-fg-subtle">Manage your account settings</p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="glass rounded-2xl p-6"
      >
        <div className="flex items-center gap-4 mb-6 pb-4 border-b border-white/5">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-cyan to-coral flex items-center justify-center text-xl font-bold">
            {(displayName || username)?.charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-semibold">{displayName || username}</h3>
              {isAdmin && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-cyan/20 text-cyan text-[11px] font-medium">
                  <FiShield size={9} /> Admin
                </span>
              )}
            </div>
            <p className="text-sm text-fg-subtle">{email}</p>
          </div>
        </div>

        {quota && (
          <div className="mb-6 p-4 rounded-xl bg-white/5">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <FiHardDrive size={14} className="text-cyan" />
                <span className="text-sm font-medium">Storage</span>
              </div>
              <span className="text-xs text-fg-subtle">
                {formatSize(quota.used)} / {formatSize(quota.quota)}
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/5 overflow-hidden">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(quotaPercent, 100)}%` }}
                className={`h-full rounded-full ${quotaColor}`}
              />
            </div>
            {quotaPercent > 90 && (
              <p className="flex items-center gap-1 text-xs text-coral mt-1">
                <FiAlertTriangle size={12} /> Storage almost full
              </p>
            )}
            {quotaPercent <= 90 && (
              <p className="text-xs text-fg-subtle mt-1">{quota.remaining > 0 ? `${formatSize(quota.remaining)} remaining` : 'Full'}</p>
            )}
          </div>
        )}

        <div className="space-y-4">
          <div>
            <label className="text-xs text-fg-subtle block mb-1.5">
              <FiUser className="inline mr-1.5" size={12} />
              Display Name
            </label>
            <input
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              placeholder="Your display name"
              className="w-full px-3 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
            />
          </div>

          <div>
            <label className="text-xs text-fg-subtle block mb-1.5">
              <FiAtSign className="inline mr-1.5" size={12} />
              Username
            </label>
            <input
              value={username}
              onChange={e => setUsername(e.target.value)}
              placeholder="Username"
              className="w-full px-3 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
            />
          </div>

          <div>
            <label className="text-xs text-fg-subtle block mb-1.5">
              <FiMail className="inline mr-1.5" size={12} />
              Email
            </label>
            <input
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="email@example.com"
              className="w-full px-3 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
            />
          </div>

          <button
            onClick={handleProfileSave}
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan hover:bg-cyan/85 text-space text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            <FiSave size={14} />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </motion.div>

      <section className="glass rounded-2xl p-6" aria-labelledby="appearance-title">
        <h3 id="appearance-title" className="text-lg font-semibold mb-1">Appearance</h3>
        <p className="text-sm text-fg-subtle mb-4">Choose light or dark, or follow your device setting. Editors and media players always stay dark.</p>
        <ThemeSwitcher className="max-w-sm" />
      </section>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="glass rounded-2xl p-6"
      >
        <h3 className="text-lg font-semibold mb-1">
          <FiLock className="inline mr-2" size={16} />
          Change Password
        </h3>
        <p className="text-sm text-fg-subtle mb-5">Update your account password</p>

        <form onSubmit={handlePasswordChange} className="space-y-4">
          <div>
            <label className="text-xs text-fg-subtle block mb-1.5">Current Password</label>
            <input
              type={showPassword ? 'text' : 'password'}
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              placeholder="Current password"
              className="w-full px-3 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
            />
          </div>

          <div>
            <label className="text-xs text-fg-subtle block mb-1.5">New Password</label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
                placeholder="New password (min 8 chars)"
                className="w-full px-3 py-2.5 pr-10 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-fg-subtle hover:text-white"
              >
                {showPassword ? <FiEyeOff size={16} /> : <FiEye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-coral hover:bg-coral/85 text-snow text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
          >
            <FiLock size={14} />
            {saving ? 'Updating...' : 'Change Password'}
          </button>
        </form>
      </motion.div>

      <PushNotificationsCard />

      <PasskeysCard />

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="glass rounded-2xl p-6"
      >
        <h3 className="text-lg font-semibold mb-4">
          <FiShield className="inline mr-2" size={16} />
          Security
        </h3>
        <div className="space-y-3">
          <div className="flex items-center justify-between p-3 rounded-xl bg-white/5">
            <div>
              <p className="text-white text-sm font-medium">Two-Factor Authentication</p>
              <p className="text-xs text-fg-subtle mt-0.5">
                {user?.two_factor_enabled ? 'Enabled' : 'Not configured'}
              </p>
            </div>
            <button onClick={() => navigate('/2fa')}
              className={`px-3 py-1.5 rounded-xl text-xs transition ${user?.two_factor_enabled ? 'bg-cyan/20 text-cyan hover:bg-cyan/30' : 'bg-white/10 text-fg-muted hover:bg-white/20'}`}>
              {user?.two_factor_enabled ? 'Manage' : 'Setup'}
            </button>
          </div>

          <div className="border-t border-white/10 pt-4 mt-4">
            <AppPasswordsManager />
          </div>

          <div className="border-t border-white/10 pt-4 mt-4">
            <SessionsManager />
          </div>

          <div className="border-t border-white/10 pt-4 mt-4">
            <OfflineStorageNote />
          </div>
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35 }}
        className="glass rounded-2xl p-6"
      >
        <h3 className="text-lg font-semibold mb-4">
          <FiServer className="inline mr-2" size={16} />
          Connections
        </h3>
        <div className="flex items-center justify-between p-3 rounded-xl bg-white/5">
          <div>
            <p className="text-white text-sm font-medium">WebDAV</p>
            <p className="text-xs text-fg-subtle mt-0.5">Access files via WebDAV clients</p>
          </div>
          <button onClick={() => navigate('/webdav')} className="px-3 py-1.5 bg-white/10 text-fg-muted rounded-xl text-xs hover:bg-white/20 transition">
            Configure
          </button>
        </div>
      </motion.div>
    </div>
  );
}

export default Profile;
