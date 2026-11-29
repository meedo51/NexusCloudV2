import { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FiUsers, FiFile, FiHardDrive, FiActivity, FiFileText, FiSearch, FiPlus, FiEdit2, FiTrash2, FiX, FiChevronLeft, FiChevronRight, FiRefreshCw, FiServer, FiDatabase, FiCpu, FiClock, FiMonitor, FiCheckCircle, FiAlertCircle, FiSave, FiUserCheck, FiUserX, FiArrowUp, FiArrowDown, FiFolder, FiSliders } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { adminApi } from '../../services/api';
import { UserPublic, FileItem, SystemHealth, AdminSettings, ActivityLogEntry, AdminStats } from '../../types';
import { formatBytes, formatDate, formatDateTime, formatUptime, PIE_COLORS, Pagination, DeleteConfirmModal, containerVariants, itemVariants } from './shared';

export default function UsersTab() {
  const [users, setUsers] = useState<UserPublic[]>([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [usersPage, setUsersPage] = useState(1);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersSearch, setUsersSearch] = useState('');
  const [usersAdminFilter, setUsersAdminFilter] = useState(false);
  const [usersSortBy, setUsersSortBy] = useState('createdAt');
  const [usersSortOrder, setUsersSortOrder] = useState<'asc' | 'desc'>('desc');
  const [showUserModal, setShowUserModal] = useState(false);
  const [editingUser, setEditingUser] = useState<UserPublic | null>(null);
  const [userForm, setUserForm] = useState({
    username: '', email: '', displayName: '', password: '',
    storageQuotaBytes: 1073741824, isAdmin: false,
  });
  const [userFormLoading, setUserFormLoading] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{ type: 'user' | 'file' | 'document'; id: string; name: string } | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const data = await adminApi.users({
        page: usersPage, limit: 10,
        search: usersSearch || undefined,
        isAdmin: usersAdminFilter || undefined,
        sortBy: usersSortBy, sortOrder: usersSortOrder,
      });
      setUsers(data.users);
      setUsersTotal(data.total);
    } catch {
      toast.error('Failed to load users');
    }
    setUsersLoading(false);
  }, [usersPage, usersSearch, usersAdminFilter, usersSortBy, usersSortOrder]);
  useEffect(() => { loadUsers(); }, [loadUsers]);
  const handleCreateUser = async () => {
    if (!userForm.username || !userForm.email || !userForm.password) {
      toast.error('Username, email, and password are required');
      return;
    }
    setUserFormLoading(true);
    try {
      await adminApi.createUser({
        username: userForm.username,
        email: userForm.email,
        password: userForm.password,
        displayName: userForm.displayName || undefined,
        storageQuotaBytes: userForm.storageQuotaBytes,
        isAdmin: userForm.isAdmin,
      });
      toast.success('User created');
      setShowUserModal(false);
      resetUserForm();
      loadUsers();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to create user');
    }
    setUserFormLoading(false);
  };

  const handleUpdateUser = async () => {
    if (!editingUser) return;
    setUserFormLoading(true);
    try {
      await adminApi.updateUser(editingUser.id, {
        username: userForm.username || undefined,
        email: userForm.email || undefined,
        displayName: userForm.displayName || undefined,
        password: userForm.password || undefined,
        storageQuotaBytes: userForm.storageQuotaBytes,
        isAdmin: userForm.isAdmin,
      });
      toast.success('User updated');
      setShowUserModal(false);
      setEditingUser(null);
      resetUserForm();
      loadUsers();
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to update user');
    }
    setUserFormLoading(false);
  };
  const handleDeleteConfirm = async () => {
    if (!deleteConfirm) return;
    setDeleteLoading(true);
    try {
      await adminApi.deleteUser(deleteConfirm.id);
      toast.success('User deleted');
      loadUsers();
      setDeleteConfirm(null);
    } catch (err: any) {
      toast.error(err.response?.data?.error || 'Failed to delete');
    }
    setDeleteLoading(false);
  };
  const resetUserForm = () => {
    setUserForm({
      username: '', email: '', displayName: '', password: '',
      storageQuotaBytes: 1073741824, isAdmin: false,
    });
  };

  const openEditUser = (user: UserPublic) => {
    setEditingUser(user);
    setUserForm({
      username: user.username,
      email: user.email,
      displayName: user.displayName,
      password: '',
      storageQuotaBytes: user.storageQuotaBytes,
      isAdmin: user.isAdmin,
    });
    setShowUserModal(true);
  };

  const openCreateUser = () => {
    setEditingUser(null);
    resetUserForm();
    setShowUserModal(true);
  };

  const closeUserModal = () => {
    setShowUserModal(false);
    setEditingUser(null);
    resetUserForm();
  };

  return (
    <>
          <motion.div key="users" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
              <div className="flex items-center gap-3 flex-1">
                <div className="relative flex-1 max-w-xs">
                  <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle" size={16} />
                  <input
                    value={usersSearch}
                    onChange={e => { setUsersSearch(e.target.value); setUsersPage(1); }}
                    placeholder="Search users..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
                  />
                </div>
                <button
                  onClick={() => { setUsersAdminFilter(!usersAdminFilter); setUsersPage(1); }}
                  className={`px-3 py-2 rounded-xl text-xs font-medium transition-all flex items-center gap-1.5 ${
                    usersAdminFilter ? 'glass text-cyan' : 'text-fg-subtle hover:text-white hover:bg-white/5'
                  }`}
                >
                  {usersAdminFilter ? <FiUserCheck size={14} /> : <FiUserX size={14} />}
                  Admins
                </button>
                <button
                  onClick={() => {
                    setUsersSortBy('createdAt');
                    setUsersSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-medium text-fg-subtle hover:text-white hover:bg-white/5 transition-all flex items-center gap-1"
                >
                  Date {usersSortOrder === 'asc' ? <FiArrowUp size={14} /> : <FiArrowDown size={14} />}
                </button>
              </div>
              <button onClick={openCreateUser} className="px-4 py-2.5 rounded-xl bg-cyan hover:bg-cyan/85 text-space font-semibold text-sm flex items-center gap-1.5">
                <FiPlus size={16} />
                Add User
              </button>
            </div>

            {usersLoading ? (
              <div className="glass-card rounded-2xl overflow-hidden divide-y divide-white/5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="p-4 flex items-center gap-4">
                    <div className="flex-1 space-y-2">
                      <div className="h-4 rounded shimmer w-1/4" />
                      <div className="h-3 rounded shimmer w-1/3" />
                    </div>
                    <div className="h-8 w-20 rounded-xl shimmer" />
                  </div>
                ))}
              </div>
            ) : users.length === 0 ? (
              <div className="glass-card rounded-2xl p-12 text-center">
                <FiUsers className="mx-auto mb-3 text-fg-subtle" size={48} />
                <p className="text-lg font-medium text-fg-muted">No users found</p>
                <p className="text-sm text-fg-subtle mt-1">
                  {usersSearch ? 'Try a different search term' : 'Click "Add User" to create one'}
                </p>
              </div>
            ) : (
              <div className="glass-card rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-white/5 text-fg-subtle text-xs uppercase tracking-wider">
                        <th className="text-left p-4 font-medium">Username</th>
                        <th className="text-left p-4 font-medium">Email</th>
                        <th className="text-left p-4 font-medium">Display Name</th>
                        <th className="text-left p-4 font-medium">Role</th>
                        <th className="text-left p-4 font-medium">Storage</th>
                        <th className="text-left p-4 font-medium">Created</th>
                        <th className="text-right p-4 font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {users.map(user => (
                        <tr key={user.id} className="hover:bg-white/[0.02] transition-colors">
                          <td className="p-4 text-white font-medium">{user.username}</td>
                          <td className="p-4 text-fg-muted">{user.email}</td>
                          <td className="p-4 text-fg-muted">{user.displayName || '—'}</td>
                          <td className="p-4">
                            <span className={`px-2 py-0.5 rounded-lg text-xs font-medium ${
                              user.isAdmin ? 'bg-cyan/10 text-cyan' : 'bg-white/5 text-fg-subtle'
                            }`}>
                              {user.isAdmin ? 'Admin' : 'User'}
                            </span>
                          </td>
                          <td className="p-4 text-fg-muted text-xs">
                            {formatBytes(user.usedStorageBytes)} / {formatBytes(user.storageQuotaBytes)}
                          </td>
                          <td className="p-4 text-fg-subtle text-xs">{formatDate(user.createdAt)}</td>
                          <td className="p-4 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                onClick={() => openEditUser(user)}
                                className="p-2 rounded-xl hover:bg-white/5 text-fg-subtle hover:text-cyan transition-colors"
                                title="Edit user"
                              >
                                <FiEdit2 size={14} />
                              </button>
                              <button
                                onClick={() => setDeleteConfirm({ type: 'user', id: user.id, name: user.username })}
                                className="p-2 rounded-xl hover:bg-white/5 text-fg-subtle hover:text-coral transition-colors"
                                title="Delete user"
                              >
                                <FiTrash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
            <Pagination page={usersPage} total={usersTotal} limit={10} onChange={setUsersPage} />
          </motion.div>
      <AnimatePresence>
        {showUserModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
            onClick={closeUserModal}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={e => e.stopPropagation()}
              className="glass-strong rounded-2xl p-6 w-full max-w-md max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-lg font-semibold text-white">
                  {editingUser ? 'Edit User' : 'Create User'}
                </h3>
                <button aria-label="Close" title="Close" onClick={closeUserModal} className="p-1.5 rounded-lg hover:bg-white/5 text-fg-subtle">
                  <FiX size={18} />
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm text-fg-muted mb-1">Username *</label>
                  <input
                    value={userForm.username}
                    onChange={e => setUserForm({ ...userForm, username: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-sm text-fg-muted mb-1">Email *</label>
                  <input
                    type="email"
                    value={userForm.email}
                    onChange={e => setUserForm({ ...userForm, email: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-sm text-fg-muted mb-1">Display Name</label>
                  <input
                    value={userForm.displayName}
                    onChange={e => setUserForm({ ...userForm, displayName: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-sm text-fg-muted mb-1">
                    Password {editingUser && <span className="text-fg-subtle font-normal">(leave blank to keep current)</span>}
                    {!editingUser && '*'}
                  </label>
                  <input
                    type="password"
                    value={userForm.password}
                    onChange={e => setUserForm({ ...userForm, password: e.target.value })}
                    className="w-full px-3 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-sm text-fg-muted mb-1">Storage Quota (bytes)</label>
                  <input
                    type="number"
                    value={userForm.storageQuotaBytes}
                    onChange={e => setUserForm({ ...userForm, storageQuotaBytes: Number(e.target.value) })}
                    className="w-full px-3 py-2.5 rounded-xl glass text-sm text-white placeholder-fg-subtle outline-none focus:border-cyan/30 transition-colors"
                  />
                  <p className="text-xs text-fg-subtle mt-1">{formatBytes(userForm.storageQuotaBytes)}</p>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-fg">Administrator</span>
                  <button
                    onClick={() => setUserForm({ ...userForm, isAdmin: !userForm.isAdmin })}
                    className={`w-12 h-6 rounded-full transition-colors relative ${
                      userForm.isAdmin ? 'bg-cyan' : 'bg-white/10'
                    }`}
                  >
                    <div className={`w-5 h-5 bg-snow rounded-full absolute top-0.5 transition-all shadow ${
                      userForm.isAdmin ? 'left-[26px]' : 'left-0.5'
                    }`} />
                  </button>
                </div>
                <div className="flex gap-3 pt-2">
                  <button
                    onClick={editingUser ? handleUpdateUser : handleCreateUser}
                    disabled={userFormLoading}
                    className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-cyan to-cyan/80 text-space font-semibold text-sm disabled:opacity-50"
                  >
                    {userFormLoading ? 'Saving...' : editingUser ? 'Update User' : 'Create User'}
                  </button>
                  <button onClick={closeUserModal} className="px-4 py-2.5 rounded-xl glass hover:bg-white/5 text-sm">
                    Cancel
                  </button>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <AnimatePresence>
        {deleteConfirm && (
          <DeleteConfirmModal
            title={`Delete ${deleteConfirm.type}`}
            message={`Are you sure you want to delete "${deleteConfirm.name}"? This action cannot be undone.`}
            onConfirm={handleDeleteConfirm}
            onCancel={() => setDeleteConfirm(null)}
            loading={deleteLoading}
          />
        )}
      </AnimatePresence>
    </>
  );
}
