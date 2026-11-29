import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiX, FiLink, FiCopy, FiLock, FiClock, FiEye, FiDownload, FiUpload, FiMaximize2, FiRefreshCw, FiExternalLink, FiCheck, FiShare } from 'react-icons/fi';
import { nexusUrlApi } from '../services/api';
import * as offline from '../services/offlineOps';
import toast from 'react-hot-toast';
import QRCodeModal from './QRCodeModal';

interface ShareDialogProps {
  fileId: string;
  fileName: string;
  isFolder?: boolean;
  onClose: () => void;
}

const permissions = [
  { value: 'view', label: 'View Only', icon: FiEye, desc: 'Recipients can view the folder contents' },
  { value: 'download', label: 'View & Download', icon: FiDownload, desc: 'Recipients can view and download files' },
  { value: 'upload', label: 'View, Download & Upload', icon: FiUpload, desc: 'Recipients can view, download, and upload files' },
];

export default function ShareDialog({ fileId, fileName, isFolder = false, onClose }: ShareDialogProps) {
  const [password, setPassword] = useState('');
  const [expiresIn, setExpiresIn] = useState(7);
  const [neverExpire, setNeverExpire] = useState(false);
  const [permission, setPermission] = useState(isFolder ? 'view' : 'download');
  const [shareUrl, setShareUrl] = useState('');
  const [shortenedUrl, setShortenedUrl] = useState('');
  const [showOriginal, setShowOriginal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [shortenEnabled, setShortenEnabled] = useState(false);
  const [shortenLoading, setShortenLoading] = useState(false);
  const [shortenError, setShortenError] = useState<string | null>(null);
  const [showQR, setShowQR] = useState(false);
  const [shareToken, setShareToken] = useState('');
  const [queuedForSync, setQueuedForSync] = useState(false);

  // Enterprise & White-Label Customization
  const [showEnterprise, setShowEnterprise] = useState(false);
  const [customTitle, setCustomTitle] = useState('');
  const [customLogo, setCustomLogo] = useState('');
  const [customTheme, setCustomTheme] = useState('cyan');
  const [maxDownloads, setMaxDownloads] = useState<number>(0);
  const [watermarkEnabled, setWatermarkEnabled] = useState(false);

  const canUpload = permission === 'upload';
  const displayUrl = shortenedUrl && !showOriginal ? shortenedUrl : shareUrl;
  const isShortened = Boolean(shortenedUrl);

  const shortenWithNexusUrl = async (longUrl: string) => {
    setShortenLoading(true);
    setShortenError(null);
    try {
      const result = await nexusUrlApi.shorten(longUrl);
      if (result.success && result.data?.short_url) {
        setShortenedUrl(result.data.short_url);
        setShowOriginal(false);
        toast.success('Shortened with s2u.me!');
      } else {
        const msg = result.error?.message || 'Failed to shorten URL';
        setShortenError(msg);
        toast.error(msg);
      }
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || err.message || 'Failed to shorten URL';
      setShortenError(msg);
      toast.error(msg);
    }
    setShortenLoading(false);
  };

  const generateLink = async () => {
    setLoading(true);
    setShortenError(null);
    try {
      const res = await offline.createShare(fileId, {
        password: password || undefined,
        expiresInDays: neverExpire ? null : expiresIn,
        neverExpire,
        expiresAt: neverExpire ? null : undefined,
        permission,
        allowUpload: canUpload,
        customTitle: customTitle.trim() || undefined,
        customLogo: customLogo.trim() || undefined,
        customTheme: customTheme || undefined,
        maxDownloads: maxDownloads > 0 ? maxDownloads : undefined,
        watermarkEnabled,
      }) as { token?: string } | null;

      if (!res) {
        setShareUrl('');
        setQueuedForSync(true);
        toast.success('Share queued for sync');
      } else {
        const url = `${window.location.origin}/s/${res.token}`;
        setShareUrl(url);
        setShareToken(res.token || '');
        toast.success('Share link created!');

        if (shortenEnabled) {
          await shortenWithNexusUrl(url);
        }
      }
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to create share link');
    }
    setLoading(false);
  };

  const copyLink = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(displayUrl).then(() => {
        toast.success('Link copied to clipboard!');
      }).catch(() => fallbackCopy());
    } else {
      fallbackCopy();
    }
  };

  const fallbackCopy = () => {
    const textarea = document.createElement('textarea');
    textarea.value = displayUrl;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    toast.success('Link copied to clipboard!');
  };

  const openShortenedLink = () => {
    if (shortenedUrl) {
      window.open(shortenedUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.9, opacity: 0, y: 20 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.9, opacity: 0, y: 20 }}
          onClick={e => e.stopPropagation()}
          className="glass-strong rounded-2xl p-6 w-full max-w-md"
        >
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold">Share {isFolder ? 'Folder' : 'File'}</h3>
            <button aria-label="Close" title="Close" onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/5 text-fg-subtle">
              <FiX size={18} />
            </button>
          </div>

          <p className="text-sm text-fg-muted mb-4 truncate">{fileName}</p>

          {queuedForSync && (
            <div className="space-y-3">
              <div className="flex items-center gap-3 p-3 rounded-xl bg-cyan/10 text-cyan text-sm">
                <FiCheck size={18} className="flex-shrink-0" />
                <span>Share link will be created automatically once you&apos;re back online.</span>
              </div>
              <button onClick={onClose} className="w-full py-2.5 rounded-xl glass hover:bg-white/5 transition-colors text-sm">
                Done
              </button>
            </div>
          )}

          {shareUrl ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 p-3 rounded-xl bg-white/5">
                <FiLink className="text-cyan flex-shrink-0" size={16} />
                <input
                  readOnly
                  value={displayUrl}
                  className="bg-transparent text-sm flex-1 outline-none truncate"
                />
                <button onClick={copyLink} className="p-1.5 rounded-lg hover:bg-white/5 text-cyan" title="Copy link">
                  <FiCopy size={16} />
                </button>
                {'share' in navigator && (
                  <button
                    onClick={() => navigator.share({ title: fileName, url: displayUrl }).catch(() => {})}
                    className="p-1.5 rounded-lg hover:bg-white/5 text-cyan"
                    title="Share via device"
                  >
                    <FiShare size={16} />
                  </button>
                )}
                <button onClick={() => setShowQR(true)} className="p-1.5 rounded-lg hover:bg-white/5 text-purple" title="Show QR code">
                  <FiMaximize2 size={16} />
                </button>
                {isShortened && (
                  <button onClick={openShortenedLink} className="p-1.5 rounded-lg hover:bg-white/5 text-green-400" title="Open shortened link">
                    <FiExternalLink size={16} />
                  </button>
                )}
              </div>

              {isShortened && (
                <div className="flex items-center justify-between">
                  <button
                    onClick={() => setShowOriginal(!showOriginal)}
                    className="text-xs text-cyan hover:text-cyan/80 transition-colors"
                  >
                    {showOriginal ? 'Show shortened link' : 'Show original link'}
                  </button>
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-cyan/10 text-cyan">
                    Shortened with s2u.me
                  </span>
                </div>
              )}

              {shortenError && (
                <div className="text-xs text-red-400 bg-red-500/10 p-2 rounded-lg flex items-start gap-2">
                  <FiX size={14} className="flex-shrink-0 mt-0.5" />
                  <span>{shortenError}</span>
                </div>
              )}

              {shortenEnabled && !isShortened && !shortenError && (
                <div className="flex items-center gap-2 text-xs text-fg-subtle">
                  <motion.div
                    animate={{ rotate: 360 }}
                    transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                  >
                    <FiRefreshCw size={12} />
                  </motion.div>
                  <span>Shortening with s2u.me...</span>
                </div>
              )}

              <div className="flex items-center gap-2 text-xs text-fg-subtle">
                <FiClock size={12} />
                <span>{neverExpire ? 'Permanent (Never expires)' : `Expires in ${expiresIn} day(s)`}</span>
                {password && (
                  <>
                    <FiLock size={12} className="ml-2" />
                    <span>Password protected</span>
                  </>
                )}
                {isFolder && (
                  <span className="ml-2 px-1.5 py-0.5 rounded bg-cyan/10 text-cyan text-[11px]">
                    {permissions.find(p => p.value === permission)?.label}
                  </span>
                )}
              </div>
              <button onClick={onClose} className="w-full py-2.5 rounded-xl glass hover:bg-white/5 transition-colors text-sm">
                Done
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs text-fg-subtle flex items-center">
                    <FiClock className="inline mr-1" size={12} />
                    Expiration
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={neverExpire}
                      onChange={e => setNeverExpire(e.target.checked)}
                      className="sr-only"
                    />
                    <div className={`w-8 h-4 rounded-full transition-colors relative ${neverExpire ? 'bg-cyan' : 'bg-white/10'}`}>
                      <div className={`w-3 h-3 rounded-full bg-snow absolute top-0.5 transition-transform ${neverExpire ? 'left-4' : 'left-0.5'}`} />
                    </div>
                    <span className="text-xs text-fg-muted font-medium">Never Expire</span>
                  </label>
                </div>

                {neverExpire ? (
                  <div className="w-full px-3 py-2 rounded-xl bg-cyan/10 border border-cyan/20 text-cyan text-xs flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-medium">
                      <span className="text-sm font-bold leading-none">∞</span> Permanent Link
                    </span>
                    <span className="text-[11px] text-cyan/70">Never expires</span>
                  </div>
                ) : (
                  <div>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={expiresIn}
                      onChange={e => setExpiresIn(parseInt(e.target.value) || 7)}
                      placeholder="Expires in (days)"
                      className="w-full px-3 py-2 rounded-xl glass text-sm text-white outline-none"
                    />
                    <span className="text-[11px] text-fg-subtle block mt-1">Number of days before link expires automatically</span>
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs text-fg-subtle block mb-1.5">
                  <FiLock className="inline mr-1" size={12} />
                  Password (optional)
                </label>
                <input
                  type="text"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="Leave empty for no password"
                  className="w-full px-3 py-2 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none"
                />
              </div>

              {isFolder && (
                <div>
                  <label className="text-xs text-fg-subtle block mb-1.5">Access Permission</label>
                  <div className="space-y-1.5">
                    {permissions.map(p => (
                      <button
                        key={p.value}
                        onClick={() => setPermission(p.value)}
                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all ${
                          permission === p.value
                            ? 'glass text-cyan'
                            : 'text-fg-subtle hover:text-white hover:bg-white/5'
                        }`}
                      >
                        <p.icon size={16} />
                        <div className="text-left">
                          <p className="text-sm font-medium">{p.label}</p>
                          <p className="text-xs text-fg-subtle">{p.desc}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Enterprise & White-Label Options */}
              <div className="border border-white/5 rounded-2xl p-3 bg-white/[0.02]">
                <button
                  type="button"
                  onClick={() => setShowEnterprise(!showEnterprise)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-fg-muted hover:text-cyan transition-colors"
                >
                  <span className="flex items-center gap-1.5">
                    🏢 Enterprise White-Label & Security Options
                  </span>
                  <span>{showEnterprise ? '−' : '+'}</span>
                </button>

                {showEnterprise && (
                  <div className="mt-3 space-y-3 pt-3 border-t border-white/5">
                    <div>
                      <label className="text-[11px] text-fg-subtle block mb-1">Custom Brand Title / Company Name</label>
                      <input
                        type="text"
                        placeholder="e.g. Acme Corp Client Portal"
                        value={customTitle}
                        onChange={e => setCustomTitle(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-xl glass text-xs text-white placeholder-fg-subtle outline-none"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] text-fg-subtle block mb-1">Brand Logo Image URL</label>
                      <input
                        type="text"
                        placeholder="https://example.com/logo.png"
                        value={customLogo}
                        onChange={e => setCustomLogo(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-xl glass text-xs text-white placeholder-fg-subtle outline-none"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[11px] text-fg-subtle block mb-1">Color Theme</label>
                        <select
                          value={customTheme}
                          onChange={e => setCustomTheme(e.target.value)}
                          className="w-full px-2 py-1.5 rounded-xl glass text-xs text-white outline-none bg-slate-900"
                        >
                          <option value="cyan">Nexus Cyan</option>
                          <option value="emerald">Emerald Green</option>
                          <option value="purple">Royal Purple</option>
                          <option value="amber">Amber Gold</option>
                          <option value="crimson">Crimson Red</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[11px] text-fg-subtle block mb-1">Max Downloads (0=unlimited)</label>
                        <input
                          type="number"
                          min={0}
                          max={1000}
                          value={maxDownloads}
                          onChange={e => setMaxDownloads(parseInt(e.target.value) || 0)}
                          className="w-full px-3 py-1.5 rounded-xl glass text-xs text-white outline-none"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer pt-1">
                      <input
                        type="checkbox"
                        checked={watermarkEnabled}
                        onChange={e => setWatermarkEnabled(e.target.checked)}
                        className="w-3.5 h-3.5 rounded border-white/20 text-cyan bg-white/5"
                      />
                      <span className="text-xs text-fg-muted">Enable Confidential Watermark Banner</span>
                    </label>
                  </div>
                )}
              </div>

              <label className={`flex items-center gap-3 p-3 rounded-xl glass transition-colors ${offline.isOnline() ? 'cursor-pointer hover:bg-white/5' : 'opacity-40 cursor-not-allowed'}`}>
                <input
                  type="checkbox"
                  checked={shortenEnabled}
                  disabled={!offline.isOnline()}
                  onChange={e => setShortenEnabled(e.target.checked)}
                  className="w-4 h-4 rounded border-white/20 text-cyan focus:ring-cyan bg-white/5 disabled:opacity-50"
                />
                <div className="flex-1">
                  <p className="text-sm font-medium text-white">Shorten with s2u.me</p>
                  <p className="text-xs text-fg-subtle">Create a shorter share link using NexusURL</p>
                </div>
                <FiLink className="text-cyan" size={16} />
              </label>

              <button
                onClick={generateLink}
                disabled={loading}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan to-cyan/80 text-space font-semibold text-sm hover:opacity-90 transition-opacity disabled:opacity-50"
              >
                {loading ? 'Creating...' : shortenEnabled ? 'Generate & Shorten Link' : 'Generate Share Link'}
              </button>
            </div>
          )}
        </motion.div>
      </motion.div>

      <QRCodeModal
        isOpen={showQR}
        onClose={() => setShowQR(false)}
        url={displayUrl}
        title={fileName}
        subtitle={neverExpire ? 'Permanent (Never expires)' : `Expires in ${expiresIn} day(s)`}
        type="share"
        meta={{
          expiresAt: neverExpire ? null : new Date(Date.now() + expiresIn * 86400000).toISOString(),
          passwordProtected: !!password,
          permission,
        }}
      />
    </AnimatePresence>
  );
}
