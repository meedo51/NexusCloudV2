import { useEffect } from 'react';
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
import FileEditor from './pages/FileEditor';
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
import DocumentEditorPage from './pages/DocumentEditorPage';
import DocumentsListPage from './pages/DocumentsListPage';
import StudioPage from './pages/StudioPage';
import PDFReaderPage from './pages/PDFReaderPage';
import DocumentFileEditor from './pages/DocumentFileEditor';
import AdminDashboard from './pages/AdminDashboard';
import ShareTarget from './pages/ShareTarget';
import LoadingScreen from './components/LoadingScreen';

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
      <AppShortcuts />
      <OfflineBanner />
      <InstallPrompt />
      <PWAUpdatePrompt />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/s/:token" element={<SharedFile />} />
        <Route path="/request/:token" element={<PublicUploadRequest />} />
        <Route path="/share-target" element={<ShareTarget />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="folder/:folderId" element={<Dashboard />} />
          <Route path="shares" element={<ShareManage />} />
          <Route path="profile" element={<Profile />} />
          <Route path="trash" element={<Trash />} />
          <Route path="favorites" element={<FavoritesPage />} />
          <Route path="search" element={<SearchResults />} />
          <Route path="editor" element={<FileEditor />} />
          <Route path="editor/:fileId" element={<FileEditor />} />
          <Route path="activity" element={<ActivityLogPage />} />
          <Route path="upload-requests" element={<UploadRequestPage />} />
          <Route path="2fa" element={<TwoFactorSetupPage />} />
          <Route path="workspaces" element={<WorkspaceDashboard />} />
          <Route path="workspaces/:id" element={<WorkspaceDetail />} />
          <Route path="webdav" element={<WebDAVSettings />} />
          <Route path="documents" element={<DocumentsListPage />} />
          <Route path="studio" element={<StudioPage />} />
          <Route path="admin" element={<AdminRoute><AdminDashboard /></AdminRoute>} />
          <Route path="pdf" element={<PDFReaderPage />} />
          <Route path="pdf/:fileId" element={<PDFReaderPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
        <Route path="/documents/new" element={<ProtectedRoute><DocumentEditorPage /></ProtectedRoute>} />
        <Route path="/documents/:docId" element={<ProtectedRoute><DocumentEditorPage /></ProtectedRoute>} />
        <Route path="/document-editor/:fileId" element={<ProtectedRoute><DocumentFileEditor /></ProtectedRoute>} />
      </Routes>
    </>
  );
}
