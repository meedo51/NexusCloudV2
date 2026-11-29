import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { FiHardDrive, FiDownload, FiPlus, FiTrash2, FiClock, FiCheckCircle } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { backupApi } from '../services/api';
import { SystemBackup } from '../types';

export default function BackupsPage() {
  const [backups, setBackups] = useState<SystemBackup[]>([]);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadBackups();
  }, []);

  const loadBackups = async () => {
    setLoading(true);
    try {
      const list = await backupApi.list();
      setBackups(list);
    } catch {
      toast.error('Failed to load backups');
    }
    setLoading(false);
  };

  const handleCreateSnapshot = async () => {
    setCreating(true);
    try {
      const snap = await backupApi.createSnapshot('manual');
      setBackups(prev => [snap, ...prev]);
      toast.success('Backup snapshot created successfully');
    } catch {
      toast.error('Failed to create snapshot');
    }
    setCreating(false);
  };

  const handleDeleteBackup = async (id: string) => {
    try {
      await backupApi.delete(id);
      setBackups(prev => prev.filter(b => b.id !== id));
      toast.success('Backup deleted');
    } catch {
      toast.error('Failed to delete backup');
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-5">
        <div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-cyan via-purple-400 to-pink-400 bg-clip-text text-transparent flex items-center gap-2">
            <FiHardDrive /> System Backups & Disaster Recovery
          </h1>
          <p className="text-white/40 text-sm mt-1">Generate point-in-time PostgreSQL database snapshots and archive dumps</p>
        </div>

        <button
          onClick={handleCreateSnapshot}
          disabled={creating}
          className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan to-blue-500 text-black font-semibold text-xs shadow-lg shadow-cyan/20 hover:scale-105 disabled:opacity-50 transition-all flex items-center gap-2"
        >
          <FiPlus size={16} /> {creating ? 'Creating Snapshot...' : 'Create Snapshot'}
        </button>
      </div>

      <div className="glass-strong rounded-3xl p-6 border border-white/5 space-y-4">
        <h3 className="font-bold text-sm text-white flex items-center gap-2">
          <FiClock className="text-cyan" /> Available Snapshot Points ({backups.length})
        </h3>

        <div className="overflow-x-auto rounded-2xl border border-white/5 bg-black/40">
          <table className="w-full text-left text-xs font-mono text-white/80">
            <thead className="bg-white/5 text-white/40 text-[10px]">
              <tr>
                <th className="p-3.5">Filename</th>
                <th className="p-3.5">Type</th>
                <th className="p-3.5">Size</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5">Created At</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {backups.map(b => (
                <tr key={b.id} className="hover:bg-white/5">
                  <td className="p-3.5 font-bold text-cyan">{b.filename}</td>
                  <td className="p-3.5 capitalize text-white/60">{b.type}</td>
                  <td className="p-3.5">{(b.size / 1024).toFixed(1)} KB</td>
                  <td className="p-3.5">
                    <span className="text-emerald-400 flex items-center gap-1 font-semibold">
                      <FiCheckCircle size={12} /> {b.status}
                    </span>
                  </td>
                  <td className="p-3.5 text-white/40">{new Date(b.createdAt).toLocaleString()}</td>
                  <td className="p-3.5 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <a
                        href={`/api/backup/${b.id}/download`}
                        download
                        className="p-1.5 rounded-lg glass text-cyan hover:bg-cyan/20"
                        title="Download SQL"
                      >
                        <FiDownload size={14} />
                      </a>
                      <button
                        onClick={() => handleDeleteBackup(b.id)}
                        className="p-1.5 rounded-lg text-red-400 hover:text-red-300"
                        title="Delete"
                      >
                        <FiTrash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {backups.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-white/30">
                    No snapshots generated yet. Click "Create Snapshot" to back up your database.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
