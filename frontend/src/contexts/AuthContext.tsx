import { createContext, useContext, useState, useEffect, ReactNode, useCallback } from 'react';
import { User } from '../types';
import { authApi } from '../services/api';
import { setAccessToken, setCurrentUser, getAccessToken, getCurrentUser, clearAuth } from '../services/tokenStore';
import { claimLocalData, wipeLocalData, localDataOwner } from '../services/localData';
import { syncNow, getSyncStatus } from '../services/sync';
import { syncPushSubscription, unsubscribePushOnLogout } from '../services/push';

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
  // Offline data (IndexedDB/OPFS caches) must belong to the signed-in account before
  // anything reads or syncs it; isAuthenticated stays false until then.
  const [localReady, setLocalReady] = useState(false);

  /** Store a session and make the browser's offline data belong to this user. */
  const applySession = useCallback(async (newToken: string, newUser: User) => {
    const previousOwner = localDataOwner();
    setAccessToken(newToken);
    setCurrentUser(newUser);
    const wiped = await claimLocalData(newUser.id);
    if (wiped && previousOwner && previousOwner !== newUser.id && localReady) {
      // Another account's data may still be in memory (workers, React state): start clean.
      window.location.replace('/');
      return;
    }
    setToken(newToken);
    setUser(newUser);
    setLocalReady(true);
  }, [localReady]);

  // Keep this device's push subscription registered for whoever is signed in.
  const userId = user?.id;
  useEffect(() => {
    if (userId && navigator.onLine) void syncPushSubscription();
  }, [userId]);

  useEffect(() => {
    const restore = async () => {
      // 1. Check cached session from persistent tokenStore immediately
      const cachedToken = getAccessToken();
      const cachedUser = getCurrentUser();
      if (cachedToken && cachedUser) {
        await claimLocalData(cachedUser.id);
        setToken(cachedToken);
        setUser(cachedUser);
        setLocalReady(true);
      }

      // 2. If online, verify and update token in background
      if (navigator.onLine) {
        try {
          const res = await authApi.refresh();
          if (cachedUser && cachedUser.id !== res.user.id) {
            // The server session belongs to a different account than the cached one.
            setAccessToken(res.token);
            setCurrentUser(res.user);
            await claimLocalData(res.user.id);
            window.location.replace('/');
            return;
          }
          setAccessToken(res.token);
          setCurrentUser(res.user);
          await claimLocalData(res.user.id);
          setToken(res.token);
          setUser(res.user);
          setLocalReady(true);
        } catch (err: any) {
          const status = err.response?.status;
          if (status === 401 || status === 403) {
            clearAuth();
            await wipeLocalData();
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
    await applySession(res.token, res.user);
  }, [applySession]);

  const verifyLogin2FA = useCallback(async (totpCode?: string, backupCode?: string) => {
    if (!pending2FA) throw new Error('No pending 2FA login');
    const res = await authApi.login(pending2FA.username, pending2FA.password, totpCode, backupCode);
    setPending2FA(null);
    await applySession(res.token, res.user);
  }, [pending2FA, applySession]);

  const cancel2FA = useCallback(() => {
    setPending2FA(null);
  }, []);

  const passkeyLogin = useCallback((newToken: string, newUser: User) => {
    void applySession(newToken, newUser);
  }, [applySession]);

  const register = useCallback(async (username: string, email: string, password: string) => {
    const res = await authApi.register(username, email, password);
    await applySession(res.token, res.user);
  }, [applySession]);

  const logout = useCallback(() => {
    void (async () => {
      // Push any offline changes first (best effort, bounded), then end the
      // session and remove this account's offline data from the browser.
      try {
        const st = getSyncStatus();
        if (navigator.onLine && (st.pendingMutations > 0 || st.pendingUploads > 0)) {
          await Promise.race([syncNow({ force: true }), new Promise(r => setTimeout(r, 8000))]);
        }
      } catch {}
      // Stop this browser receiving the account's notifications after sign-out.
      await unsubscribePushOnLogout();
      await authApi.logout().catch(() => {});
      clearAuth();
      setLocalReady(false);
      setToken(null);
      setUser(null);
      await wipeLocalData();
      // Full reload: drops in-memory caches, workers and React state of this account.
      window.location.replace('/login');
    })();
  }, []);

  const refreshUser = useCallback(async () => {
    const me = await authApi.me();
    setCurrentUser(me);
    setUser(me);
  }, []);

  return (
    <AuthContext.Provider value={{ user, token, loading, login, passkeyLogin, register, logout, refreshUser, isAuthenticated: !!token && localReady, isAdmin: user?.isAdmin ?? false, pending2FA, verifyLogin2FA, cancel2FA }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
