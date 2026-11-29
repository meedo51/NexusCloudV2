import { useEffect, Suspense, lazy , type ReactNode } from 'react';
import { Routes, Route, Navigate, useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import Layout from './components/Layout';
import InstallPrompt from './components/InstallPrompt';
import PWAUpdatePrompt from './components/PWAUpdatePrompt';
import OfflineBanner from './components/OfflineBanner';
import LoadingScreen from './components/LoadingScreen';
import { ConfirmProvider } from './components/ui';

// Every page is loaded on demand: the first load only contains the app shell.
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const SharedFile = lazy(() => import('./pages/SharedFile'));
const ShareManage = lazy(() => import('./pages/ShareManage'));
const Profile = lazy(() => import('./pages/Profile'));
const Trash = lazy(() => import('./pages/Trash'));
const SearchResults = lazy(() => import('./pages/SearchResults'));
const FavoritesPage = lazy(() => import('./pages/FavoritesPage'));
const ActivityLogPage = lazy(() => import('./pages/ActivityLogPage'));
const UploadRequestPage = lazy(() => import('./pages/UploadRequestPage'));
const PublicUploadRequest = lazy(() => import('./pages/PublicUploadRequest'));
const TwoFactorSetupPage = lazy(() => import('./pages/TwoFactorSetup'));
const WorkspaceDashboard = lazy(() => import('./pages/WorkspaceDashboard'));
const WorkspaceDetail = lazy(() => import('./pages/WorkspaceDetail'));
const WebDAVSettings = lazy(() => import('./pages/WebDAVSettings'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const ShareTarget = lazy(() => import('./pages/ShareTarget'));
const VaultPage = lazy(() => import('./pages/VaultPage'));
const AutomationsPage = lazy(() => import('./pages/AutomationsPage'));
const BackupsPage = lazy(() => import('./pages/BackupsPage'));
const GoogleDrivePage = lazy(() => import('./pages/GoogleDrivePage'));
const PrivacyPolicyPage = lazy(() => import('./pages/PrivacyPolicyPage'));
const TermsOfServicePage = lazy(() => import('./pages/TermsOfServicePage'));
const LandingPage = lazy(() => import('./pages/LandingPage'));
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

        // Ask once, silently. The result is shown in Profile -> Offline storage, not as a pop-up.
        await navigator.storage.persist();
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

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function AdminRoute({ children }: { children: ReactNode }) {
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

/** Studio apps (editors, media, PDF, canvas) always use the dark palette. */
function Studio({ children, full }: { children: ReactNode; full?: boolean }) {
  return <div className={`theme-dark bg-space text-fg ${full ? 'min-h-screen' : 'rounded-2xl min-h-[calc(100vh-7rem)]'}`}>{children}</div>;
}

export default function App() {
  return (
    <ConfirmProvider>
      <StoragePersistenceRequester />
      <AppShortcuts />
      <OfflineBanner />
      <InstallPrompt />
      <PWAUpdatePrompt />
      <Suspense fallback={<LoadingScreen />}>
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
            <Route path="editor" element={<ProtectedRoute><Studio><FileEditor /></Studio></ProtectedRoute>} />
            <Route path="editor/:fileId" element={<ProtectedRoute><Studio><FileEditor /></Studio></ProtectedRoute>} />
            <Route path="activity" element={<ProtectedRoute><ActivityLogPage /></ProtectedRoute>} />
            <Route path="upload-requests" element={<ProtectedRoute><UploadRequestPage /></ProtectedRoute>} />
            <Route path="2fa" element={<ProtectedRoute><TwoFactorSetupPage /></ProtectedRoute>} />
            <Route path="workspaces" element={<ProtectedRoute><WorkspaceDashboard /></ProtectedRoute>} />
            <Route path="workspaces/:id" element={<ProtectedRoute><WorkspaceDetail /></ProtectedRoute>} />
            <Route path="webdav" element={<ProtectedRoute><WebDAVSettings /></ProtectedRoute>} />
            <Route path="documents" element={<ProtectedRoute><DocumentsListPage /></ProtectedRoute>} />
            <Route path="studio" element={<ProtectedRoute><StudioPage /></ProtectedRoute>} />
            <Route path="media" element={<ProtectedRoute><Studio><MediaStudioPage /></Studio></ProtectedRoute>} />
            <Route path="media/:fileId" element={<ProtectedRoute><Studio><MediaStudioPage /></Studio></ProtectedRoute>} />
            <Route path="database" element={<ProtectedRoute><DatabasePage /></ProtectedRoute>} />
            <Route path="teams" element={<ProtectedRoute><TeamsPage /></ProtectedRoute>} />
            <Route path="canvas" element={<ProtectedRoute><Studio><CanvasPage /></Studio></ProtectedRoute>} />
            <Route path="canvas/:id" element={<ProtectedRoute><Studio><CanvasPage /></Studio></ProtectedRoute>} />
            <Route path="vault" element={<ProtectedRoute><VaultPage /></ProtectedRoute>} />
            <Route path="automations" element={<ProtectedRoute><AutomationsPage /></ProtectedRoute>} />
            <Route path="backups" element={<ProtectedRoute><BackupsPage /></ProtectedRoute>} />
            <Route path="gdrive" element={<ProtectedRoute><GoogleDrivePage /></ProtectedRoute>} />
            <Route path="gdrive/:folderId" element={<ProtectedRoute><GoogleDrivePage /></ProtectedRoute>} />
            <Route path="admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
            <Route path="pdf" element={<ProtectedRoute><Studio><PDFReaderPage /></Studio></ProtectedRoute>} />
            <Route path="pdf/:fileId" element={<ProtectedRoute><Studio><PDFReaderPage /></Studio></ProtectedRoute>} />
          </Route>
          <Route path="/documents/new" element={<ProtectedRoute><Studio full><DocumentEditorPage /></Studio></ProtectedRoute>} />
          <Route path="/documents/:docId" element={<ProtectedRoute><Studio full><DocumentEditorPage /></Studio></ProtectedRoute>} />
          <Route path="/document-editor/:fileId" element={<ProtectedRoute><Studio full><DocumentFileEditor /></Studio></ProtectedRoute>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ConfirmProvider>
  );
}
