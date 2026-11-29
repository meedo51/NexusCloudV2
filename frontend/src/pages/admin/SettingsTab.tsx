import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiUsers, FiFile, FiHardDrive, FiActivity, FiFileText, FiSearch, FiPlus, FiEdit2, FiTrash2, FiX, FiChevronLeft, FiChevronRight, FiRefreshCw, FiServer, FiDatabase, FiCpu, FiClock, FiMonitor, FiCheckCircle, FiAlertCircle, FiSave, FiUserCheck, FiUserX, FiArrowUp, FiArrowDown, FiFolder, FiSliders } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { adminApi } from '../../services/api';
import { UserPublic, FileItem, SystemHealth, AdminSettings, ActivityLogEntry, AdminStats } from '../../types';
import { formatBytes, formatDate, formatDateTime, formatUptime, PIE_COLORS, Pagination, DeleteConfirmModal, containerVariants, itemVariants } from './shared';

export default function SettingsTab() {
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const loadSettings = useCallback(async () => {
    setSettingsLoading(true);
    try {
      const data = await adminApi.settings();
      setSettings(data);
    } catch {
      toast.error('Failed to load settings');
    }
    setSettingsLoading(false);
  }, []);
  useEffect(() => { loadSettings(); }, [loadSettings]);
  const handleSaveSettings = async () => {
    if (!settings) return;
    setSettingsSaving(true);
    try {
      const res = await adminApi.updateSettings({
        CORS_ORIGIN: settings.CORS_ORIGIN,
        MAX_FILE_SIZE: settings.MAX_FILE_SIZE,
        MAX_FILE_VERSIONS: settings.MAX_FILE_VERSIONS,
        ENABLE_2FA: settings.ENABLE_2FA,
        ENABLE_WEBDAV: settings.ENABLE_WEBDAV,
        ENABLE_FULLTEXT_SEARCH: settings.ENABLE_FULLTEXT_SEARCH,
      });
      toast.success(res.message);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to save settings');
    }
    setSettingsSaving(false);
  };

  return (
    <>
          <motion.div key="settings" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-6 max-w-2xl">
            {settingsLoading ? (
              <div className="glass-card rounded-2xl p-6 space-y-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="space-y-2">
                    <div className="h-4 rounded shimmer w-1/4" />
                    <div className="h-10 rounded-xl shimmer w-full" />
                  </div>
                ))}
              </div>
            ) : settings ? (
              <>
                <div className="glass-card rounded-2xl p-6 space-y-5">
                  <h3 className="text-lg font-semibold text-white">General Settings</h3>
                  <div className="space-y-4">
                    <div>
                      <label className="block text-sm text-fg-muted mb-1.5">CORS Origin</label>
                      <input
                        value={settings.CORS_ORIGIN}
                        onChange={e => setSettings({ ...settings, CORS_ORIGIN: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-sm text-fg-muted mb-1.5">Max File Size (bytes)</label>
                      <input
                        type="number"
                        value={settings.MAX_FILE_SIZE}
                        onChange={e => setSettings({ ...settings, MAX_FILE_SIZE: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
                      />
                    </div>
                    <div>
                      <label className="block text-sm text-fg-muted mb-1.5">Max File Versions</label>
                      <input
                        type="number"
                        value={settings.MAX_FILE_VERSIONS}
                        onChange={e => setSettings({ ...settings, MAX_FILE_VERSIONS: e.target.value })}
                        className="w-full px-3 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
                      />
                    </div>
                  </div>
                </div>

                <div className="glass-card rounded-2xl p-6 space-y-5">
                  <h3 className="text-lg font-semibold text-white">Feature Toggles</h3>
                  <div className="space-y-4">
                    {[
                      { key: 'ENABLE_2FA', label: 'Enable Two-Factor Authentication' },
                      { key: 'ENABLE_WEBDAV', label: 'Enable WebDAV' },
                      { key: 'ENABLE_FULLTEXT_SEARCH', label: 'Enable Full-Text Search' },
                    ].map(feature => (
                      <div key={feature.key} className="flex items-center justify-between">
                        <span className="text-sm text-fg">{feature.label}</span>
                        <button
                          onClick={() => setSettings({
                            ...settings,
                            [feature.key]: settings[feature.key as keyof typeof settings] === 'true' ? 'false' : 'true',
                          })}
                          className={`w-12 h-6 rounded-full transition-colors relative ${
                            settings[feature.key as keyof typeof settings] === 'true' ? 'bg-cyan' : 'bg-white/10'
                          }`}
                        >
                          <div className={`w-5 h-5 bg-snow rounded-full absolute top-0.5 transition-all shadow ${
                            settings[feature.key as keyof typeof settings] === 'true' ? 'left-[26px]' : 'left-0.5'
                          }`} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="glass-card rounded-2xl p-6 space-y-3">
                  <h3 className="text-lg font-semibold text-white">System Info</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="glass rounded-xl p-4">
                      <div className="text-xs text-fg-subtle mb-1">Node Version</div>
                      <div className="text-sm text-white font-medium">{settings.nodeVersion || '—'}</div>
                    </div>
                    <div className="glass rounded-xl p-4">
                      <div className="text-xs text-fg-subtle mb-1">Platform</div>
                      <div className="text-sm text-white font-medium">{settings.platform || '—'}</div>
                    </div>
                    <div className="glass rounded-xl p-4">
                      <div className="text-xs text-fg-subtle mb-1">Uptime</div>
                      <div className="text-sm text-white font-medium">{formatUptime(settings.uptime || 0)}</div>
                    </div>
                  </div>
                </div>

                <button
                  onClick={handleSaveSettings}
                  disabled={settingsSaving}
                  className="px-6 py-2.5 rounded-xl bg-cyan hover:bg-cyan/85 text-space font-semibold text-sm flex items-center gap-2 disabled:opacity-50"
                >
                  <FiSave size={16} />
                  {settingsSaving ? 'Saving...' : 'Save Settings'}
                </button>
              </>
            ) : null}
          </motion.div>

    </>
  );
}
