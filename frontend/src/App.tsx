import { useEffect, Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import Layout from './components/Layout';
import InstallPrompt from './components/InstallPrompt';
import PWAUpdatePrompt from './components/PWAUpdatePrompt';
import OfflineBanner from './components/OfflineBanner';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import SharedFile from './pages/SharedFile';
import ShareManage from './pages/ShareManage';
import Profile from './pages/Profile';
import Trash from './pages/Trash';
import SearchResults from './pages/SearchResults';
import FavoritesPage from './pages/FavoritesPage';
import ActivityLogPage from './pages/ActivityLogPage';
import UploadRequestPage from './pages/UploadRequestPage';
import PublicUploadRequest from './pages/PublicUploadRequest';
import TwoFactorSetupPage from './pages/TwoFactorSetup';
import WorkspaceDashboard from './pages/WorkspaceDashboard';
import WorkspaceDetail from './pages/WorkspaceDetail';
import WebDAVSettings from './pages/WebDAVSettings';
import AdminDashboard from './pages/AdminDashboard';
import ShareTarget from './pages/ShareTarget';
import VaultPage from './pages/VaultPage';
import AutomationsPage from './pages/AutomationsPage';
import BackupsPage from './pages/BackupsPage';
import GoogleDrivePage from './pages/GoogleDrivePage';
import PrivacyPolicyPage from './pages/PrivacyPolicyPage';
import TermsOfServicePage from './pages/TermsOfServicePage';
import LandingPage from './pages/LandingPage';
import LoadingScreen from './components/LoadingScreen';
import StudioSkeleton from './components/StudioSkeleton';
import toast from 'react-hot-toast';

// Lazy-loaded Nexus Studio Hub modules
const FileEditor = lazy(() => import('./pages/FileEditor'));
const DocumentEditorPage = lazy(() => import('./pages/DocumentEditorPage'));
const DocumentsListPage = lazy(() => import('./pages/DocumentsListPage'));
const StudioPage = lazy(() => import('./pages/StudioPage'));
const PDFReaderPage = lazy(() => import('./pages/PDFReaderPage'));
const DocumentFileEditor = lazy(() => import('./pages/DocumentFileEditor'));
const MediaStudioPage = lazy(() => import('./pages/MediaStudioPage'));
const DatabasePage = lazy(() => import('./pages/DatabasePage'));
const TeamsPage = lazy(() => import('./pages/TeamsPage'));
const CanvasPage = lazy(() => import('./pages/CanvasPage'));

function StoragePersistenceRequester() {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.storage || !navigator.storage.persist) {
      return;
    }

    const checkAndRequest = async () => {
      try {
        const isPersisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
        if (isPersisted) return;

        const granted = await navigator.storage.persist();
        if (!granted) {
          toast(
            'Your offline workspace is currently residing in volatile storage and could be cleared by the OS.',
            {
              icon: '⚠️',
              duration: 8000,
              id: 'storage-volatile-warning',
            }
          );
        }
      } catch (err) {
        console.warn('[Storage] Persistence request failed:', err);
      }
    };

    checkAndRequest();
  }, []);

  return null;
}

function HomeRoute() {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!isAuthenticated) return <LandingPage />;
  return <Layout />;
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isAdmin, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function AppShortcuts() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  useEffect(() => {
    const action = searchParams.get('action');
    if (!action) return;
    if (['upload', 'new-folder'].includes(action)) {
      window.dispatchEvent(new CustomEvent('nexuscloud:action', { detail: { action } }));
    }
  }, [searchParams]);

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (detail?.action === 'profile') navigate('/profile');
      if (detail?.action === 'shares') navigate('/shares');
      if (detail?.action === 'favorites') navigate('/favorites');
    };
    window.addEventListener('nexuscloud:action', handler);
    return () => window.removeEventListener('nexuscloud:action', handler);
  }, [navigate]);

  return null;
}

export default function App() {
  return (
    <>
      <StoragePersistenceRequester />
      <AppShortcuts />
      <OfflineBanner />
      <InstallPrompt />
      <PWAUpdatePrompt />
      <Suspense fallback={<StudioSkeleton />}>
        <Routes>
          <Route path="/home" element={<LandingPage />} />
          <Route path="/about" element={<LandingPage />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/privacy" element={<PrivacyPolicyPage />} />
          <Route path="/terms" element={<TermsOfServicePage />} />
          <Route path="/s/:token" element={<SharedFile />} />
          <Route path="/request/:token" element={<PublicUploadRequest />} />
          <Route path="/share-target" element={<ShareTarget />} />
          <Route path="/" element={<HomeRoute />}>
            <Route index element={<Dashboard />} />
            <Route path="dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="folder/:folderId" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="shares" element={<ProtectedRoute><ShareManage /></ProtectedRoute>} />
            <Route path="profile" element={<ProtectedRoute><Profile /></ProtectedRoute>} />
            <Route path="trash" element={<ProtectedRoute><Trash /></ProtectedRoute>} />
            <Route path="favorites" element={<ProtectedRoute><FavoritesPage /></ProtectedRoute>} />
            <Route path="search" element={<ProtectedRoute><SearchResults /></ProtectedRoute>} />
            <Route path="editor" element={<ProtectedRoute><FileEditor /></ProtectedRoute>} />
            <Route path="editor/:fileId" element={<ProtectedRoute><FileEditor /></ProtectedRoute>} />
            <Route path="activity" element={<ProtectedRoute><ActivityLogPage /></ProtectedRoute>} />
            <Route path="upload-requests" element={<ProtectedRoute><UploadRequestPage /></ProtectedRoute>} />
            <Route path="2fa" element={<ProtectedRoute><TwoFactorSetupPage /></ProtectedRoute>} />
            <Route path="workspaces" element={<ProtectedRoute><WorkspaceDashboard /></ProtectedRoute>} />
            <Route path="workspaces/:id" element={<ProtectedRoute><WorkspaceDetail /></ProtectedRoute>} />
            <Route path="webdav" element={<ProtectedRoute><WebDAVSettings /></ProtectedRoute>} />
            <Route path="documents" element={<ProtectedRoute><DocumentsListPage /></ProtectedRoute>} />
            <Route path="studio" element={<ProtectedRoute><StudioPage /></ProtectedRoute>} />
            <Route path="media" element={<ProtectedRoute><MediaStudioPage /></ProtectedRoute>} />
            <Route path="media/:fileId" element={<ProtectedRoute><MediaStudioPage /></ProtectedRoute>} />
            <Route path="database" element={<ProtectedRoute><DatabasePage /></ProtectedRoute>} />
            <Route path="teams" element={<ProtectedRoute><TeamsPage /></ProtectedRoute>} />
            <Route path="canvas" element={<ProtectedRoute><CanvasPage /></ProtectedRoute>} />
            <Route path="canvas/:id" element={<ProtectedRoute><CanvasPage /></ProtectedRoute>} />
            <Route path="vault" element={<ProtectedRoute><VaultPage /></ProtectedRoute>} />
            <Route path="automations" element={<ProtectedRoute><AutomationsPage /></ProtectedRoute>} />
            <Route path="backups" element={<ProtectedRoute><BackupsPage /></ProtectedRoute>} />
            <Route path="gdrive" element={<ProtectedRoute><GoogleDrivePage /></ProtectedRoute>} />
            <Route path="gdrive/:folderId" element={<ProtectedRoute><GoogleDrivePage /></ProtectedRoute>} />
            <Route path="admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
            <Route path="pdf" element={<ProtectedRoute><PDFReaderPage /></ProtectedRoute>} />
            <Route path="pdf/:fileId" element={<ProtectedRoute><PDFReaderPage /></ProtectedRoute>} />
          </Route>
          <Route path="/documents/new" element={<ProtectedRoute><DocumentEditorPage /></ProtectedRoute>} />
          <Route path="/documents/:docId" element={<ProtectedRoute><DocumentEditorPage /></ProtectedRoute>} />
          <Route path="/document-editor/:fileId" element={<ProtectedRoute><DocumentFileEditor /></ProtectedRoute>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}
