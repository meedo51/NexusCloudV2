/**
 * Google Identity Services (GIS) OAuth2 Token Manager
 * Handles user authorization, token persistence, and token lifecycle for Google Drive API.
 */

import { db } from './db';

const CLIENT_ID_KEY = 'nexuscloud_google_client_id';
const DEFAULT_CLIENT_ID = (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID || '';
const DRIVE_SCOPES = 'https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly';
const STORAGE_KEY = 'nexuscloud_gdrive_token';
const EXPIRY_KEY = 'nexuscloud_gdrive_token_expires_at';

let dynamicClientId: string | null = null;
let fetchClientIdPromise: Promise<string> | null = null;

export async function fetchGoogleClientId(): Promise<string> {
  if (dynamicClientId && dynamicClientId.trim()) return dynamicClientId.trim();
  if (fetchClientIdPromise) return fetchClientIdPromise;

  fetchClientIdPromise = (async (): Promise<string> => {
    try {
      const res = await fetch('/api/auth/google/config');
      if (res.ok) {
        const data = await res.json();
        if (data?.clientId && typeof data.clientId === 'string' && data.clientId.trim()) {
          const cid = data.clientId.trim();
          dynamicClientId = cid;
          return cid;
        }
      }
    } catch {}
    return getGoogleClientId();
  })().finally(() => {
    fetchClientIdPromise = null;
  });

  return await fetchClientIdPromise;
}

export function getGoogleClientId(): string {
  if (dynamicClientId && dynamicClientId.trim()) {
    return dynamicClientId.trim();
  }

  const envId = (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID;
  if (envId && envId.trim()) return envId.trim();

  if (typeof window !== 'undefined') {
    try {
      const stored = localStorage.getItem(CLIENT_ID_KEY);
      if (stored && stored.trim()) return stored.trim();
    } catch {}
  }
  return DEFAULT_CLIENT_ID;
}

export function setGoogleClientId(clientId: string): void {
  tokenClient = null;
  dynamicClientId = clientId ? clientId.trim() : null;
  if (typeof window !== 'undefined') {
    try {
      if (clientId && clientId.trim()) {
        localStorage.setItem(CLIENT_ID_KEY, clientId.trim());
        db.settings.put({ key: 'google_client_id', value: clientId.trim() });
      } else {
        localStorage.removeItem(CLIENT_ID_KEY);
        db.settings.delete('google_client_id');
      }
    } catch {}
  }
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  scope: string;
  token_type: string;
}

let tokenClient: any = null;
let scriptLoadingPromise: Promise<void> | null = null;

/**
 * Load Google Identity Services script if not already loaded
 */
function loadGoogleScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if ((window as any).google?.accounts?.oauth2) return Promise.resolve();

  if (scriptLoadingPromise) return scriptLoadingPromise;

  scriptLoadingPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[src="https://accounts.google.com/gsi/client"]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', (err) => reject(err));
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = (err) => reject(err);
    document.head.appendChild(script);
  });

  return scriptLoadingPromise;
}

/**
 * Initialize GIS Token Client
 */
async function initTokenClient(): Promise<any> {
  let clientId = await fetchGoogleClientId();
  if (!clientId) {
    clientId = getGoogleClientId();
  }
  if (!clientId) {
    throw new Error('Google OAuth Client ID is not configured on the server. Please set GOOGLE_CLIENT_ID in your .env file.');
  }

  await loadGoogleScript();
  const google = (window as any).google;
  if (!google?.accounts?.oauth2) {
    throw new Error('Google Identity Services SDK is unavailable');
  }

  if (!tokenClient) {
    tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPES,
      callback: () => {}, // overridden per request
    });
  }

  return tokenClient;
}

/**
 * Get current stored Google token if valid and unexpired
 */
export function getStoredGoogleToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const token = localStorage.getItem(STORAGE_KEY);
    const expiresAt = Number(localStorage.getItem(EXPIRY_KEY) || '0');
    // Buffer by 60 seconds
    if (token && expiresAt > Date.now() + 60000) {
      return token;
    }
  } catch {}
  return null;
}

/**
 * Save Google token with expiration
 */
export function saveGoogleToken(token: string, expiresInSeconds: number): void {
  const expiresAt = Date.now() + (expiresInSeconds * 1000);
  try {
    localStorage.setItem(STORAGE_KEY, token);
    localStorage.setItem(EXPIRY_KEY, String(expiresAt));
    db.settings.put({ key: 'gdrive_token', value: token });
    db.settings.put({ key: 'gdrive_token_expires_at', value: expiresAt });
  } catch {}
}

/**
 * Clear stored Google tokens
 */
export function clearGoogleToken(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(EXPIRY_KEY);
    db.settings.delete('gdrive_token');
    db.settings.delete('gdrive_token_expires_at');
  } catch {}
}

/**
 * Request a fresh Google OAuth2 Access Token via popup prompt
 */
export async function requestGoogleAccessToken(promptConsent = false): Promise<string> {
  const stored = getStoredGoogleToken();
  if (stored && !promptConsent) {
    return stored;
  }

  const client = await initTokenClient();

  return new Promise((resolve, reject) => {
    client.callback = (resp: any) => {
      if (resp.error) {
        reject(new Error(resp.error_description || resp.error || 'Google Authorization failed'));
        return;
      }
      if (resp.access_token) {
        const expiresIn = resp.expires_in ? Number(resp.expires_in) : 3599;
        saveGoogleToken(resp.access_token, expiresIn);
        resolve(resp.access_token);
      } else {
        reject(new Error('No access token returned from Google'));
      }
    };

    client.requestAccessToken({ prompt: promptConsent ? 'consent' : '' });
  });
}

/**
 * Check if Google Drive is currently authorized
 */
export function isGoogleDriveConnected(): boolean {
  return Boolean(getStoredGoogleToken());
}

/**
 * Revoke Google Access Token
 */
export async function revokeGoogleAccessToken(): Promise<void> {
  const token = getStoredGoogleToken();
  if (token && (window as any).google?.accounts?.oauth2?.revoke) {
    try {
      await new Promise<void>((resolve) => {
        (window as any).google.accounts.oauth2.revoke(token, () => resolve());
      });
    } catch {}
  }
  clearGoogleToken();
}
