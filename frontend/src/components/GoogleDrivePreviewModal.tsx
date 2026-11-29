/**
 * Google Drive Native Preview & Live Editor Modal
 * High-performance streaming media player, document viewer, and in-app code/text editor.
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiX,
  FiDownload,
  FiExternalLink,
  FiSave,
  FiEdit3,
  FiEye,
  FiRefreshCw,
  FiFileText,
  FiCode,
  FiShare2,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import { googleDriveApi, GoogleDriveItem } from '../services/googleDriveApi';
import { getStoredGoogleToken } from '../services/googleAuth';

interface GoogleDrivePreviewModalProps {
  item: GoogleDriveItem | null;
  isOpen: boolean;
  onClose: () => void;
  onShare?: (item: GoogleDriveItem) => void;
}

export default function GoogleDrivePreviewModal({
  item,
  isOpen,
  onClose,
  onShare,
}: GoogleDrivePreviewModalProps) {
  const [content, setContent] = useState<string>('');
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [mediaBlobUrl, setMediaBlobUrl] = useState<string | null>(null);

  const isGoogleDoc = item?.mimeType?.includes('application/vnd.google-apps');
  const isImage = item?.mimeType?.startsWith('image/');
  const isVideo = item?.mimeType?.startsWith('video/');
  const isAudio = item?.mimeType?.startsWith('audio/');
  const isPdf = item?.mimeType === 'application/pdf';
  const isTextOrCode =
    !isGoogleDoc &&
    (item?.mimeType?.startsWith('text/') ||
      item?.mimeType?.includes('json') ||
      item?.mimeType?.includes('javascript') ||
      item?.mimeType?.includes('typescript') ||
      item?.mimeType?.includes('xml') ||
      item?.name?.endsWith('.md') ||
      item?.name?.endsWith('.ts') ||
      item?.name?.endsWith('.tsx') ||
      item?.name?.endsWith('.js') ||
      item?.name?.endsWith('.py') ||
      item?.name?.endsWith('.css') ||
      item?.name?.endsWith('.html') ||
      item?.name?.endsWith('.env'));

  useEffect(() => {
    if (isOpen && item) {
      setIsEditing(false);
      setContent('');
      if (mediaBlobUrl) {
        URL.revokeObjectURL(mediaBlobUrl);
        setMediaBlobUrl(null);
      }

      if (isTextOrCode) {
        loadTextContent();
      } else if (!isGoogleDoc && (isImage || isVideo || isAudio || isPdf)) {
        loadMediaBlob();
      }
    }

    return () => {
      if (mediaBlobUrl) {
        URL.revokeObjectURL(mediaBlobUrl);
      }
    };
  }, [isOpen, item]);

  const loadTextContent = async () => {
    if (!item) return;
    setLoading(true);
    try {
      const text = await googleDriveApi.getFileContent(item.id, item.mimeType);
      setContent(text);
    } catch (err: any) {
      toast.error('Failed to load text content');
    } finally {
      setLoading(false);
    }
  };

  const loadMediaBlob = async () => {
    if (!item || isGoogleDoc) return;
    setLoading(true);
    try {
      const token = getStoredGoogleToken();
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${item.id}?alt=media`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Failed to fetch media stream');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setMediaBlobUrl(url);
    } catch (err: any) {
      console.error('Media load error:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveText = async () => {
    if (!item) return;
    setSaving(true);
    try {
      await googleDriveApi.saveFileContent(item.id, content, item.mimeType || 'text/plain');
      toast.success('Saved to Google Drive');
      setIsEditing(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen || !item) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.95 }}
          className="glass-strong border border-white/10 rounded-3xl w-full max-w-5xl h-[88vh] overflow-hidden shadow-2xl flex flex-col"
        >
          {/* Header */}
          <div className="p-4 px-6 border-b border-white/5 flex items-center justify-between bg-white/[0.02]">
            <div className="flex items-center gap-3 overflow-hidden">
              <div className="w-8 h-8 rounded-xl bg-cyan/20 flex items-center justify-center text-cyan shrink-0">
                {isTextOrCode ? <FiCode size={16} /> : <FiFileText size={16} />}
              </div>
              <div className="overflow-hidden">
                <h3 className="font-bold text-sm text-white truncate">{item.name}</h3>
                <p className="text-[11px] text-fg-subtle">{item.mimeType}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {isTextOrCode && (
                <>
                  {isEditing ? (
                    <button
                      onClick={handleSaveText}
                      disabled={saving}
                      className="px-3.5 py-1.5 rounded-xl bg-cyan text-space font-semibold text-xs hover:bg-cyan/90 transition-all flex items-center gap-1.5 shadow-sm"
                    >
                      {saving ? <FiRefreshCw className="animate-spin" size={13} /> : <FiSave size={13} />}
                      Save
                    </button>
                  ) : (
                    <button
                      onClick={() => setIsEditing(true)}
                      className="px-3 py-1.5 rounded-xl glass hover:bg-white/10 text-cyan text-xs font-semibold flex items-center gap-1.5 transition-all"
                    >
                      <FiEdit3 size={13} /> Edit
                    </button>
                  )}
                </>
              )}

              {onShare && (
                <button
                  onClick={() => onShare(item)}
                  className="p-2 rounded-xl glass hover:bg-white/10 text-white/60 hover:text-white transition-colors"
                  title="Share"
                >
                  <FiShare2 size={16} />
                </button>
              )}

              {item.webViewLink && (
                <a
                  href={item.webViewLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-2 rounded-xl glass hover:bg-white/10 text-white/60 hover:text-white transition-colors"
                  title="Open in Google Drive"
                >
                  <FiExternalLink size={16} />
                </a>
              )}

              <button aria-label="Close" title="Close"
                onClick={onClose}
                className="p-2 rounded-xl glass hover:bg-white/10 text-white/60 hover:text-white transition-colors"
              >
                <FiX size={18} />
              </button>
            </div>
          </div>

          {/* Content Body */}
          <div className="flex-1 overflow-hidden bg-black/40 relative flex items-center justify-center">
            {loading ? (
              <div className="flex flex-col items-center justify-center text-fg-subtle text-xs gap-2">
                <FiRefreshCw className="animate-spin text-cyan" size={24} />
                Loading preview...
              </div>
            ) : isGoogleDoc ? (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
                <div className="w-16 h-16 rounded-3xl bg-blue-500/20 flex items-center justify-center text-3xl text-blue-400">
                  <FiFileText />
                </div>
                <div className="space-y-1">
                  <h4 className="font-semibold text-white text-base">{item.name}</h4>
                  <p className="text-xs text-fg-subtle max-w-sm">
                    This is a native Google Document. You can collaborate and edit directly on Google Docs.
                  </p>
                </div>
                {item.webViewLink && (
                  <a
                    href={item.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-5 py-2.5 rounded-2xl bg-cyan text-space font-semibold text-xs hover:bg-cyan/90 transition-all flex items-center gap-2 shadow-lg shadow-cyan/10"
                  >
                    <FiExternalLink size={14} /> Open in Google Docs
                  </a>
                )}
              </div>
            ) : isTextOrCode ? (
              <div className="w-full h-full flex flex-col">
                <textarea
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  readOnly={!isEditing}
                  spellCheck={false}
                  placeholder="Empty file..."
                  className={`w-full h-full p-6 font-mono text-xs text-white/90 bg-space/60 outline-none resize-none custom-scrollbar leading-relaxed ${
                    isEditing ? 'border-2 border-cyan/40 focus:border-cyan' : ''
                  }`}
                />
              </div>
            ) : isImage && mediaBlobUrl ? (
              <div className="w-full h-full flex items-center justify-center p-6">
                <img
                  src={mediaBlobUrl}
                  alt={item.name}
                  className="max-w-full max-h-full object-contain rounded-2xl shadow-2xl"
                />
              </div>
            ) : isVideo && mediaBlobUrl ? (
              <div className="w-full h-full flex items-center justify-center p-6">
                <video
                  src={mediaBlobUrl}
                  controls
                  autoPlay
                  className="max-w-full max-h-full rounded-2xl shadow-2xl bg-black"
                />
              </div>
            ) : isAudio && mediaBlobUrl ? (
              <div className="w-full h-full flex flex-col items-center justify-center p-8 space-y-6">
                <div className="w-24 h-24 rounded-full bg-cyan/20 flex items-center justify-center text-4xl text-cyan animate-pulse">
                  🎵
                </div>
                <h4 className="font-semibold text-white text-sm">{item.name}</h4>
                <audio src={mediaBlobUrl} controls autoPlay className="w-full max-w-md" />
              </div>
            ) : isPdf && mediaBlobUrl ? (
              <iframe src={mediaBlobUrl} className="w-full h-full border-0" title={item.name} />
            ) : (
              <div className="flex flex-col items-center justify-center text-center p-8 space-y-4">
                <p className="text-xs text-fg-subtle">No in-app preview available for this format.</p>
                {item.webViewLink && (
                  <a
                    href={item.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 rounded-xl glass hover:bg-white/10 text-cyan text-xs font-semibold flex items-center gap-1.5"
                  >
                    <FiExternalLink size={13} /> View on Google Drive
                  </a>
                )}
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
