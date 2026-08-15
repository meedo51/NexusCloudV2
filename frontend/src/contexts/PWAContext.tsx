import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { registerSW } from 'virtual:pwa-register';

interface PWAContextValue {
  online: boolean;
  needsRefresh: boolean;
  offlineReady: boolean;
  canInstall: boolean;
  updateSW: (reloadPage?: boolean) => Promise<void>;
  promptInstall: () => void;
}

const PWAContext = createContext<PWAContextValue | null>(null);

let deferredPrompt: BeforeInstallPromptEvent | null = null;

export function PWAProvider({ children }: { children: ReactNode }) {
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [offlineReady, setOfflineReady] = useState(false);
  const [canInstall, setCanInstall] = useState(false);

  const updateSW = useCallback(async (reloadPage = true) => {
    const res = await registerSW({ immediate: true });
    if (reloadPage) res(true);
  }, []);

  useEffect(() => {
    registerSW({
      immediate: true,
      onOfflineReady: () => setOfflineReady(true),
      onNeedRefresh: () => setNeedsRefresh(true),
      onRegisteredSW: () => {},
      onRegisterError: () => {},
    });

    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      deferredPrompt = e as BeforeInstallPromptEvent;
      setCanInstall(true);
    };

    const handleAppInstalled = () => {
      deferredPrompt = null;
      setCanInstall(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const promptInstall = useCallback(() => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(choice => {
      if (choice.outcome === 'dismissed') {
        deferredPrompt = null;
      }
      setCanInstall(false);
    });
  }, []);

  return (
    <PWAContext.Provider
      value={{ online, needsRefresh, offlineReady, canInstall, updateSW, promptInstall }}
    >
      {children}
    </PWAContext.Provider>
  );
}

export function usePWA(): PWAContextValue {
  const ctx = useContext(PWAContext);
  if (!ctx) throw new Error('usePWA must be used within PWAProvider');
  return ctx;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}
