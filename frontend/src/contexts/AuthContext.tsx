import { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react';
import { User } from '../types';
import { authApi } from '../services/api';
import { setAccessToken, setCurrentUser, getAccessToken, getCurrentUser, clearAuth } from '../services/tokenStore';

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<void>;
  passkeyLogin: (token: string, user: User) => void;
  register: (username: string, email: string, password: string) => Promise<void>;
  logout: () => void;
  refreshUser: () => Promise<void>;
  isAuthenticated: boolean;
  isAdmin: boolean;
  pending2FA: { tempToken: string; username: string; password: string } | null;
  verifyLogin2FA: (totpCode?: string, backupCode?: string) => Promise<void>;
  cancel2FA: () => void;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(() => getCurrentUser());
  const [token, setToken] = useState<string | null>(() => getAccessToken());
  const [loading, setLoading] = useState(true);
  const [pending2FA, setPending2FA] = useState<{ tempToken: string; username: string; password: string } | null>(null);

  useEffect(() => {
    const restore = async () => {
      // 1. Check cached session from persistent tokenStore immediately
      const cachedToken = getAccessToken();
      const cachedUser = getCurrentUser();
      if (cachedToken && cachedUser) {
        setToken(cachedToken);
        setUser(cachedUser);
      }

      // 2. If online, verify and update token in background
      if (navigator.onLine) {
        try {
          const res = await authApi.refresh();
          setAccessToken(res.token);
          setCurrentUser(res.user);
          setToken(res.token);
          setUser(res.user);
        } catch (err: any) {
          const status = err.response?.status;
          if (status === 401 || status === 403) {
            clearAuth();
            setToken(null);
            setUser(null);
          } else {
            // Keep cached session if request failed due to network error
            if (cachedToken && cachedUser) {
              setToken(cachedToken);
              setUser(cachedUser);
            }
          }
        }
      }

      setLoading(false);
    };

    restore();

    // 3. Silently sync session whenever device comes back online
    const handleOnline = async () => {
      const current = getAccessToken();
      if (current) {
        try {
          const res = await authApi.refresh();
          setAccessToken(res.token);
          setCurrentUser(res.user);
          setToken(res.token);
          setUser(res.user);
        } catch {}
      }
    };

    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const res = await authApi.login(username, password);
    if (res.require2FA) {
      setPending2FA({ tempToken: res.tempToken!, username, password });
      throw new Error('2FA required');
    }
    setAccessToken(res.token);
    setCurrentUser(res.user);
    setToken(res.token);
    setUser(res.user);
  }, []);

  const verifyLogin2FA = useCallback(async (totpCode?: string, backupCode?: string) => {
    if (!pending2FA) throw new Error('No pending 2FA login');
    const res = await authApi.login(pending2FA.username, pending2FA.password, totpCode, backupCode);
    setAccessToken(res.token);
    setCurrentUser(res.user);
    setToken(res.token);
    setUser(res.user);
    setPending2FA(null);
  }, [pending2FA]);

  const cancel2FA = useCallback(() => {
    setPending2FA(null);
  }, []);

  const passkeyLogin = useCallback((token: string, user: User) => {
    setAccessToken(token);
    setCurrentUser(user);
    setToken(token);
    setUser(user);
  }, []);

  const register = useCallback(async (username: string, email: string, password: string) => {
    const res = await authApi.register(username, email, password);
    setAccessToken(res.token);
    setCurrentUser(res.user);
    setToken(res.token);
    setUser(res.user);
  }, []);

  const logout = useCallback(() => {
    authApi.logout().catch(() => {});
    clearAuth();
    setToken(null);
    setUser(null);
    // Private files and API responses cached by the service worker must not
    // outlive the session (shared devices, or reading them after logout).
    if (typeof caches !== 'undefined') {
      for (const name of ['uploads', 'api-files', 'api-share', 'api-misc']) {
        caches.delete(name).catch(() => {});
      }
    }
  }, []);

  const refreshUser = useCallback(async () => {
    const me = await authApi.me();
    setCurrentUser(me);
    setUser(me);
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, loading, login, passkeyLogin, register, logout, refreshUser, isAuthenticated: !!token, isAdmin: user?.isAdmin ?? false, pending2FA, verifyLogin2FA, cancel2FA }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
