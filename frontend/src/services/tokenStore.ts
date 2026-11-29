import { User } from '../types';
import { db } from './db';

let accessToken: string | null = null;
let currentUser: User | null = null;

const TOKEN_KEY = 'nexuscloud_auth_token';
const USER_KEY = 'nexuscloud_auth_user';

export function setAccessToken(token: string | null): void {
  accessToken = token;
  if (typeof window !== 'undefined') {
    if (token) {
      try { localStorage.setItem(TOKEN_KEY, token); } catch {}
      try { db.settings.put({ key: 'auth_token', value: token }); } catch {}
    } else {
      try { localStorage.removeItem(TOKEN_KEY); } catch {}
      try { db.settings.delete('auth_token'); } catch {}
    }
  }
}

export function getAccessToken(): string | null {
  if (!accessToken && typeof window !== 'undefined') {
    try {
      accessToken = localStorage.getItem(TOKEN_KEY);
    } catch {}
  }
  return accessToken;
}

export function setCurrentUser(user: User | null): void {
  currentUser = user;
  if (typeof window !== 'undefined') {
    if (user) {
      try { localStorage.setItem(USER_KEY, JSON.stringify(user)); } catch {}
    } else {
      try { localStorage.removeItem(USER_KEY); } catch {}
    }
  }
}

export function getCurrentUser(): User | null {
  if (!currentUser && typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(USER_KEY);
      if (raw) currentUser = JSON.parse(raw);
    } catch {}
  }
  return currentUser;
}

export function clearAuth(): void {
  accessToken = null;
  currentUser = null;
  if (typeof window !== 'undefined') {
    try {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
      localStorage.removeItem('token');
      localStorage.removeItem('user');
    } catch {}
  }
}

export const CSRF_COOKIE_NAME = 'nexuscloud_csrf';

export function getCsrfToken(): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie.split(';').map(s => s.trim()).find(c => c.startsWith(`${CSRF_COOKIE_NAME}=`));
  return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : '';
}
