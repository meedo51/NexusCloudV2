import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider } from './contexts/AuthContext';
import { PWAProvider } from './contexts/PWAContext';
import { ThemeProvider } from './contexts/ThemeContext';
import SyncEngine from './components/SyncEngine';
import App from './App';
import './index.css'
import './styles/documentEditor.css';
import { installDialogA11y } from './services/dialogA11y';

// Keyboard + screen-reader support for every dialog (Escape, focus trap, roles).
installDialogA11y();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
      <PWAProvider>
        <AuthProvider>
          <App />
          <SyncEngine />
          <Toaster
            position="bottom-right"
            toastOptions={{
              style: {
                background: 'var(--glass-strong)',
                backdropFilter: 'blur(20px)',
                border: '1px solid var(--line-strong)',
                color: 'var(--fg)',
                borderRadius: '12px',
              },
            }}
          />
        </AuthProvider>
      </PWAProvider>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>
);
