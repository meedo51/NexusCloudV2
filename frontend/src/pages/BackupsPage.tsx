import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { FiHardDrive, FiDownload, FiPlus, FiTrash2, FiClock, FiCheckCircle, FiAlertTriangle, FiLoader, FiDatabase, FiPackage, FiFolder } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { backupApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { BackupEntry, DatabaseBackupSettings } from '../types';
import { Page, PageHeader, Button, Card, useConfirm } from '../components/ui';

function formatBytes(n: number): string {
  if (!n) return '—';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(i ? 1 : 0)} ${u[i]}`;
}

function StatusBadge({ b }: { b: BackupEntry }) {
  if (b.status === 'running') return <span className="text-amber-300 flex items-center gap-1 font-semibold"><FiLoader size={12} className="animate-spin" /> running</span>;
  if (b.status === 'failed') return <span className="text-red-400 flex items-center gap-1 font-semibold" title={b.error || ''}><FiAlertTriangle size={12} /> failed</span>;
  if (b.scope === 'legacy') return <span className="text-fg-subtle flex items-center gap-1" title="Created by an older version: placeholder only, not a real backup"><FiAlertTriangle size={12} /> placeholder</span>;
  return <span className="text-emerald-400 flex items-center gap-1 font-semibold"><FiCheckCircle size={12} /> completed</span>;
}

/** Download through the API with the bearer token (keeps working on all browsers). */
async function download(url: string, filename: string) {
  try {
    const blob = await backupApi.download(url);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  } catch {
    toast.error('Download failed');
  }
}

export default function BackupsPage() {
  const { isAdmin } = useAuth();
  const [exportsList, setExportsList] = useState<BackupEntry[]>([]);
  const [dbBackups, setDbBackups] = useState<BackupEntry[]>([]);
  const [settings, setSettings] = useState<DatabaseBackupSettings | null>(null);
  const [adminBlocked, setAdminBlocked] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const confirm = useConfirm();

  const load = useCallback(async () => {
    try { setExportsList(await backupApi.listExports()); } catch { toast.error('Failed to load exports'); }
    if (isAdmin) {
      try {
        const r = await backupApi.listDatabase();
        setDbBackups(r.backups); setSettings(r.settings); setAdminBlocked(null);
      } catch (err: any) {
        if (err?.response?.data?.require2FA) setAdminBlocked('Enable two-factor authentication to manage database backups.');
        else setAdminBlocked('Failed to load database backups.');
      }
    }
  }, [isAdmin]);

  useEffect(() => { load(); }, [load]);

  // Poll while something is running
  const anyRunning = [...exportsList, ...dbBackups].some(b => b.status === 'running');
  useEffect(() => {
    if (!anyRunning) return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [anyRunning, load]);

  const startExport = async () => {
    setBusy('export');
    try { await backupApi.startExport(); toast.success('Export started. This can take a few minutes for large drives.'); await load(); }
    catch (err: any) { toast.error(err?.response?.data?.error || 'Failed to start export'); }
    setBusy(null);
  };

  const startDbBackup = async () => {
    setBusy('db');
    try { await backupApi.startDatabase(); toast.success('Database backup started'); await load(); }
    catch (err: any) { toast.error(err?.response?.data?.error || 'Failed to start backup'); }
    setBusy(null);
  };

  const remove = async (b: BackupEntry) => {
    const ok = await confirm({
      title: `Delete ${b.filename}?`,
      message: b.fileId ? 'The copy saved in your drive is kept.' : 'This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      if (b.scope === 'user_export') await backupApi.deleteExport(b.id); else await backupApi.deleteDatabase(b.id);
      toast.success('Deleted'); await load();
    } catch { toast.error('Delete failed'); }
  };

  return (
    <Page>
      <PageHeader
        icon={<FiHardDrive size={20} />}
        title="Backups & export"
        subtitle={`Download a complete copy of your data${isAdmin ? ', and manage server database backups' : ''}.`}
      />

      {/* ------------- Export my data ------------- */}
      <Card className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-base text-white flex items-center gap-2"><FiPackage className="text-cyan" aria-hidden /> Export my data</h2>
            <p className="text-sm text-fg-muted mt-1">A zip with all your files (in their folders), your documents and a metadata file. It is saved to your drive when you have enough free space.</p>
          </div>
          <Button variant="primary" icon={<FiPlus size={16} />} onClick={startExport} loading={busy === 'export'}
            disabled={exportsList.some(e => e.status === 'running')} className="shrink-0">
            Export my data
          </Button>
        </div>
        <BackupTable
          rows={exportsList}
          empty="No exports yet."
          renderActions={(b) => (
            <>
              {b.fileId && <Link to="/dashboard" className="p-1.5 rounded-lg glass text-cyan hover:bg-cyan/20" title="Saved in your drive (root folder)"><FiFolder size={14} /></Link>}
              {b.downloadable && <button onClick={() => download(`/backup/exports/${b.id}/download`, b.filename)} className="p-1.5 rounded-lg glass text-cyan hover:bg-cyan/20" title="Download"><FiDownload size={14} /></button>}
              {b.status !== 'running' && <button onClick={() => remove(b)} className="p-1.5 rounded-lg text-red-400 hover:text-red-300" title={b.fileId ? 'Remove from this list (the zip stays in your drive)' : 'Delete'}><FiTrash2 size={14} /></button>}
            </>
          )}
        />
      </Card>

      {/* ------------- Database backups (admins) ------------- */}
      {isAdmin && (
        <Card className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-base text-white flex items-center gap-2"><FiDatabase className="text-cyan" aria-hidden /> Database backups <span className="text-xs text-fg-subtle font-normal">(admins)</span></h2>
              <p className="text-sm text-fg-muted mt-1">
                Full PostgreSQL dumps (pg_dump custom format), stored in {settings?.storage === 's3' ? 'Object Storage' : 'server storage'}.
                {settings && (settings.intervalHours > 0 ? ` Automatic every ${settings.intervalHours} h, keeping the latest ${settings.retention}.` : ' Automatic backups are disabled.')}
                {' '}File contents live in storage and are not part of these dumps.
              </p>
            </div>
            <Button variant="primary" icon={<FiPlus size={16} />} onClick={startDbBackup} loading={busy === 'db'}
              disabled={!!adminBlocked || settings?.running || dbBackups.some(b => b.status === 'running')} className="shrink-0">
              Back up now
            </Button>
          </div>
          {adminBlocked ? (
            <p className="text-sm text-amber-300 flex items-center gap-2"><FiAlertTriangle /> {adminBlocked} <Link to="/2fa" className="underline">Set up 2FA</Link></p>
          ) : (
            <BackupTable
              rows={dbBackups}
              empty="No database backups yet."
              renderActions={(b) => (
                <>
                  {b.downloadable && <button onClick={() => download(`/backup/database/${b.id}/download`, b.filename)} className="p-1.5 rounded-lg glass text-cyan hover:bg-cyan/20" title="Download (.dump, restore with pg_restore)"><FiDownload size={14} /></button>}
                  {b.status !== 'running' && <button onClick={() => remove(b)} className="p-1.5 rounded-lg text-red-400 hover:text-red-300" title="Delete"><FiTrash2 size={14} /></button>}
                </>
              )}
            />
          )}
        </Card>
      )}
    </Page>
  );
}

function BackupTable({ rows, empty, renderActions }: { rows: BackupEntry[]; empty: string; renderActions: (b: BackupEntry) => React.ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-white/5 bg-black/40">
      <table className="w-full text-left text-sm text-fg">
        <thead className="bg-white/5 text-fg-subtle text-xs">
          <tr>
            <th className="p-3.5">File</th>
            <th className="p-3.5">Type</th>
            <th className="p-3.5">Size</th>
            <th className="p-3.5">Status</th>
            <th className="p-3.5"><FiClock className="inline" /> Created</th>
            <th className="p-3.5 text-right">Actions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-white/5">
          {rows.map(b => (
            <tr key={b.id} className="hover:bg-white/5 align-top">
              <td className="p-3.5">
                <span className="font-bold text-cyan break-all">{b.filename}</span>
                {b.error && b.status !== 'failed' && <p className="text-[11px] text-amber-300 mt-1 font-sans">{b.error}</p>}
                {b.status === 'failed' && b.error && <p className="text-[11px] text-red-300 mt-1 font-sans break-all">{b.error}</p>}
              </td>
              <td className="p-3.5 capitalize text-white/60">{b.type}</td>
              <td className="p-3.5">{formatBytes(b.size)}</td>
              <td className="p-3.5"><StatusBadge b={b} /></td>
              <td className="p-3.5 text-fg-subtle">{new Date(b.createdAt).toLocaleString()}</td>
              <td className="p-3.5 text-right"><div className="flex items-center justify-end gap-2">{renderActions(b)}</div></td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr><td colSpan={6} className="p-6 text-center text-fg-subtle">{empty}</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
