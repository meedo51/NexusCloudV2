import { useState, useEffect, useCallback, lazy, Suspense } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { FiAlertCircle } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { adminApi } from '../services/api';
import { useAuth } from '../contexts/AuthContext';
import { AdminStats } from '../types';
import { Page, PageHeader, Skeleton } from '../components/ui';
import { ADMIN_TABS } from './admin/shared';
const OverviewTab = lazy(() => import('./admin/OverviewTab'));
const UsersTab = lazy(() => import('./admin/UsersTab'));
const FilesTab = lazy(() => import('./admin/FilesTab'));
const DocumentsTab = lazy(() => import('./admin/DocumentsTab'));
const SettingsTab = lazy(() => import('./admin/SettingsTab'));
const SecurityTab = lazy(() => import('./admin/SecurityTab'));
const HealthTab = lazy(() => import('./admin/HealthTab'));
const FileTypeManager = lazy(() => import('./FileTypeManager'));

/**
 * Admin dashboard shell: header, tabs and the 2FA gate. Each tab lives in
 * pages/admin/* and loads its own data only when it is opened.
 */
export default function AdminDashboard() {
  const { isAdmin } = useAuth();
  const location = useLocation();
  const [activeTab, setActiveTab] = useState<string>(
    () => (location.state as Record<string, any> | null)?.tab || 'overview'
  );
  useEffect(() => {
    const tab = (location.state as Record<string, any> | null)?.tab;
    if (tab) setActiveTab(tab);
  }, [location.state]);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [mfaRequired, setMfaRequired] = useState(false);

  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      setStats(await adminApi.stats());
    } catch (err: any) {
      if (err?.response?.status === 403 && err?.response?.data?.require2FA) setMfaRequired(true);
      else toast.error('Failed to load stats');
    }
    setStatsLoading(false);
  }, []);
  useEffect(() => { loadStats(); }, [loadStats]);

  if (isAdmin && mfaRequired) {
    return (
      <div className="max-w-4xl mx-auto py-20 text-center">
        <FiAlertCircle className="mx-auto mb-4 text-amber-400" size={48} />
        <h2 className="text-2xl font-bold text-white mb-2">Two-factor authentication required</h2>
        <p className="text-fg-subtle mb-6">Administrator access requires 2FA on your account.</p>
        <Link to="/2fa" className="inline-block px-5 py-2.5 rounded-xl bg-cyan hover:bg-cyan/85 text-space text-sm font-semibold">
          Set up two-factor authentication
        </Link>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-4xl mx-auto py-20 text-center">
        <FiAlertCircle className="mx-auto mb-4 text-coral" size={48} />
        <h2 className="text-2xl font-bold text-white mb-2">Access Denied</h2>
        <p className="text-fg-subtle">You do not have administrator access.</p>
      </div>
    );
  }


  return (
    <Page width="wide">
      <PageHeader title="Admin" subtitle="Manage users, files and system settings." />

      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Admin sections">
        {ADMIN_TABS.map(tab => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 h-10 px-4 rounded-xl text-sm font-medium whitespace-nowrap transition-colors border ${
              activeTab === tab.id ? 'bg-cyan/10 text-cyan border-cyan/30' : 'text-fg-muted border-transparent hover:text-white hover:bg-white/5'
            }`}
          >
            <tab.icon size={16} aria-hidden />
            {tab.label}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        {activeTab === 'overview' && <OverviewTab stats={stats} statsLoading={statsLoading} />}
        {activeTab === 'users' && <UsersTab />}
        {activeTab === 'files' && <FilesTab />}
        {activeTab === 'documents' && <DocumentsTab />}
        {activeTab === 'filetypes' && <FileTypeManager />}
        {activeTab === 'settings' && <SettingsTab />}
        {activeTab === 'security' && <SecurityTab />}
        {activeTab === 'health' && <HealthTab />}
        </Suspense>
      </div>
    </Page>
  );
}
