/**
 * Google Drive Permissions & Sharing Modal
 * Manage link sharing, collaborator invitations, and permission roles.
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FiX,
  FiShare2,
  FiLink,
  FiMail,
  FiUserPlus,
  FiTrash2,
  FiCheck,
  FiCopy,
  FiGlobe,
  FiLock,
  FiRefreshCw,
  FiUser,
  FiExternalLink,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import { googleDriveApi, GoogleDriveItem, GoogleDrivePermission } from '../services/googleDriveApi';

interface GoogleDriveShareDialogProps {
  file: GoogleDriveItem | null;
  isOpen: boolean;
  onClose: () => void;
}

export default function GoogleDriveShareDialog({ file, isOpen, onClose }: GoogleDriveShareDialogProps) {
  const [permissions, setPermissions] = useState<GoogleDrivePermission[]>([]);
  const [loading, setLoading] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'reader' | 'commenter' | 'writer'>('reader');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    if (isOpen && file) {
      loadPermissions();
    }
  }, [isOpen, file]);

  const loadPermissions = async () => {
    if (!file) return;
    setLoading(true);
    try {
      const perms = await googleDriveApi.getPermissions(file.id);
      setPermissions(perms);
    } catch (err: any) {
      toast.error('Failed to load permissions');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyLink = () => {
    if (!file?.webViewLink) return;
    navigator.clipboard.writeText(file.webViewLink);
    setCopiedLink(true);
    toast.success('Link copied to clipboard');
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleAddCollaborator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !inviteEmail.trim()) return;

    setIsSubmitting(true);
    try {
      await googleDriveApi.createPermission(file.id, inviteRole, 'user', inviteEmail.trim());
      toast.success(`Access granted to ${inviteEmail}`);
      setInviteEmail('');
      loadPermissions();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add collaborator');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleAnyoneWithLink = async (enable: boolean, role: 'reader' | 'writer' = 'reader') => {
    if (!file) return;
    setIsSubmitting(true);
    try {
      const existingAnyone = permissions.find((p) => p.type === 'anyone');
      if (enable) {
        if (existingAnyone) {
          await googleDriveApi.deletePermission(file.id, existingAnyone.id);
        }
        await googleDriveApi.createPermission(file.id, role, 'anyone');
        toast.success('Anyone with the link can now access');
      } else if (existingAnyone) {
        await googleDriveApi.deletePermission(file.id, existingAnyone.id);
        toast.success('Link sharing restricted to invited users');
      }
      loadPermissions();
    } catch (err: any) {
      toast.error('Failed to update link sharing');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemovePermission = async (permId: string) => {
    if (!file) return;
    try {
      await googleDriveApi.deletePermission(file.id, permId);
      toast.success('Permission removed');
      setPermissions((prev) => prev.filter((p) => p.id !== permId));
    } catch (err: any) {
      toast.error('Failed to remove permission');
    }
  };

  if (!isOpen || !file) return null;

  const anyonePermission = permissions.find((p) => p.type === 'anyone');

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-md">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          className="glass-strong border border-white/10 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col"
        >
          {/* Header */}
          <div className="p-6 border-b border-white/5 flex items-center justify-between bg-gradient-to-r from-blue-500/10 via-transparent to-cyan/10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-cyan/20 flex items-center justify-center text-cyan">
                <FiShare2 size={20} />
              </div>
              <div className="overflow-hidden">
                <h3 className="font-bold text-base text-white truncate">
                  Share "{file.name}"
                </h3>
                <p className="text-xs text-fg-subtle">Manage Google Drive access & permissions</p>
              </div>
            </div>
            <button aria-label="Close" title="Close"
              onClick={onClose}
              className="p-2 rounded-xl glass hover:bg-white/10 text-white/50 hover:text-white transition-colors"
            >
              <FiX size={18} />
            </button>
          </div>

          <div className="p-6 space-y-6 max-h-[75vh] overflow-y-auto custom-scrollbar">
            {/* Add Collaborator Form */}
            <form onSubmit={handleAddCollaborator} className="space-y-3">
              <label className="text-xs font-semibold text-white/80 block">
                Add People & Collaborators
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <FiMail className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle" size={14} />
                  <input
                    type="email"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="Enter email address..."
                    required
                    className="w-full pl-9 pr-3 py-2 rounded-xl glass text-xs text-white placeholder-white/50 outline-none focus:border-cyan/40"
                  />
                </div>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as any)}
                  className="px-3 py-2 rounded-xl glass text-xs text-white bg-space outline-none border border-white/10"
                >
                  <option value="reader">Viewer</option>
                  <option value="commenter">Commenter</option>
                  <option value="writer">Editor</option>
                </select>
                <button
                  type="submit"
                  disabled={isSubmitting || !inviteEmail.trim()}
                  className="px-4 py-2 rounded-xl bg-cyan text-space font-semibold text-xs hover:bg-cyan/90 transition-all disabled:opacity-50 flex items-center gap-1.5 shadow-sm"
                >
                  <FiUserPlus size={13} />
                  Invite
                </button>
              </div>
            </form>

            {/* General Access / Link Sharing */}
            <div className="p-4 rounded-2xl glass border border-white/5 space-y-3">
              <h4 className="text-xs font-semibold text-white/90">General Access</h4>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div
                    className={`w-8 h-8 rounded-xl flex items-center justify-center text-sm ${
                      anyonePermission ? 'bg-emerald-500/20 text-emerald-400' : 'bg-white/5 text-fg-subtle'
                    }`}
                  >
                    {anyonePermission ? <FiGlobe size={16} /> : <FiLock size={16} />}
                  </div>
                  <div>
                    <p className="text-xs font-medium text-white">
                      {anyonePermission ? 'Anyone with the link' : 'Restricted'}
                    </p>
                    <p className="text-[11px] text-fg-subtle">
                      {anyonePermission
                        ? `Anyone on the internet with the link can ${anyonePermission.role}`
                        : 'Only people with access can open with the link'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {anyonePermission ? (
                    <>
                      <select
                        value={anyonePermission.role}
                        onChange={(e) => handleToggleAnyoneWithLink(true, e.target.value as any)}
                        disabled={isSubmitting}
                        className="px-2.5 py-1.5 rounded-lg glass text-[11px] text-white bg-space border border-white/10"
                      >
                        <option value="reader">Viewer</option>
                        <option value="writer">Editor</option>
                      </select>
                      <button
                        onClick={() => handleToggleAnyoneWithLink(false)}
                        disabled={isSubmitting}
                        className="px-2.5 py-1.5 rounded-lg glass hover:bg-white/10 text-white/50 text-[11px] transition-colors"
                      >
                        Restrict
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => handleToggleAnyoneWithLink(true, 'reader')}
                      disabled={isSubmitting}
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-cyan text-xs font-semibold transition-colors"
                    >
                      Make Public
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* People with Access List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold text-white/80">
                <span>People with Access ({permissions.length})</span>
                {loading && <FiRefreshCw className="animate-spin text-cyan" size={12} />}
              </div>

              <div className="space-y-1.5 max-h-48 overflow-y-auto custom-scrollbar">
                {permissions.map((perm) => (
                  <div
                    key={perm.id}
                    className="p-2.5 rounded-xl glass flex items-center justify-between text-xs"
                  >
                    <div className="flex items-center gap-2.5 overflow-hidden">
                      {perm.photoLink ? (
                        <img src={perm.photoLink} alt="" className="w-6 h-6 rounded-full" />
                      ) : (
                        <div className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center text-[11px] text-white/60">
                          <FiUser size={12} />
                        </div>
                      )}
                      <div className="overflow-hidden">
                        <p className="font-medium text-white/90 truncate">
                          {perm.displayName || perm.emailAddress || (perm.type === 'anyone' ? 'Anyone with the link' : 'User')}
                        </p>
                        {perm.emailAddress && (
                          <p className="text-[11px] text-fg-subtle truncate">{perm.emailAddress}</p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[11px] px-2 py-0.5 rounded-md bg-white/5 text-white/60 capitalize font-medium">
                        {perm.role}
                      </span>
                      {perm.role !== 'owner' && (
                        <button
                          onClick={() => handleRemovePermission(perm.id)}
                          className="p-1.5 rounded-lg hover:bg-red-500/20 text-fg-subtle hover:text-red-400 transition-colors"
                          title="Remove Access"
                        >
                          <FiTrash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Footer with Copy Link */}
          <div className="p-4 border-t border-white/5 bg-white/[0.02] flex items-center justify-between">
            <button
              onClick={handleCopyLink}
              className="px-4 py-2 rounded-xl glass hover:bg-white/10 text-white text-xs font-semibold flex items-center gap-2 transition-all shadow-sm"
            >
              {copiedLink ? <FiCheck className="text-emerald-400" size={14} /> : <FiLink size={14} />}
              {copiedLink ? 'Link Copied' : 'Copy Link'}
            </button>
            <button
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-cyan text-space font-semibold text-xs hover:bg-cyan/90 transition-all shadow-sm"
            >
              Done
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
