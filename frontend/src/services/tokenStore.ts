import { User } from '../types';

let accessToken: string | null = null;
let currentUser: User | null = null;

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setCurrentUser(user: User | null): void {
  currentUser = user;
}

export function getCurrentUser(): User | null {
  return currentUser;
}

export function clearAuth(): void {
  accessToken = null;
  currentUser = null;
}

export const CSRF_COOKIE_NAME = 'nexuscloud_csrf';

export function getCsrfToken(): string {
  if (typeof document === 'undefined') return '';
  const match = document.cookie.split(';').map(s => s.trim()).find(c => c.startsWith(`${CSRF_COOKIE_NAME}=`));
  return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : '';
}
