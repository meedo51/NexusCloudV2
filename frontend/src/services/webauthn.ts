import { startRegistration, startAuthentication, browserSupportsWebAuthn, browserSupportsWebAuthnAutofill, WebAuthnAbortService } from '@simplewebauthn/browser';
import api from './api';

export interface Passkey {
  id: string;
  name: string;
  synced: boolean;
  createdAt: string;
  lastUsedAt: string | null;
}

export const passkeysSupported = () => typeof window !== 'undefined' && browserSupportsWebAuthn();
export const passkeyAutofillSupported = () => browserSupportsWebAuthnAutofill().catch(() => false);

/** Cancelled by the user, timed out, or replaced by another passkey prompt: not an error to show. */
export function isPasskeyCancel(err: any): boolean {
  const name = err?.name || err?.cause?.name;
  return name === 'NotAllowedError' || name === 'AbortError' || err?.code === 'ERROR_CEREMONY_ABORTED';
}

/** Friendly message for anything else. */
export function passkeyErrorMessage(err: any, fallback: string): string {
  if (err?.response?.data?.error) return err.response.data.error;
  const name = err?.name || err?.cause?.name;
  if (name === 'InvalidStateError' || err?.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') return 'This device already has a passkey for your account.';
  if (name === 'SecurityError') return 'Passkeys are not available on this address.';
  if (name === 'NotSupportedError') return 'This device cannot create a passkey.';
  return fallback;
}

export async function registerPasskey(): Promise<{ deviceName: string }> {
  const { options, challengeId } = await api.post('/webauthn/register-options').then(r => r.data);
  const response = await startRegistration({ optionsJSON: options });
  return api.post('/webauthn/register', { challengeId, response }).then(r => r.data);
}

export async function listPasskeys(): Promise<Passkey[]> {
  return api.get('/webauthn/credentials').then(r => r.data);
}

export async function renamePasskey(id: string, name: string): Promise<void> {
  await api.patch(`/webauthn/credentials/${encodeURIComponent(id)}`, { name });
}

export async function removePasskey(id: string): Promise<void> {
  await api.delete(`/webauthn/credentials/${encodeURIComponent(id)}`);
}

/**
 * Sign in with a passkey. No username needed: the browser shows the passkeys it has
 * for this site. With `autofill`, the prompt appears in the username field's suggestions.
 */
export async function authenticateWithPasskey(opts: { autofill?: boolean } = {}): Promise<{ token: string; user: any }> {
  const { options, challengeId } = await api.post('/webauthn/auth-options').then(r => r.data);
  const response = await startAuthentication({ optionsJSON: options, useBrowserAutofill: Boolean(opts.autofill) });
  return api.post('/webauthn/authenticate', { challengeId, response }).then(r => r.data);
}

export function cancelPasskeyPrompt(): void {
  WebAuthnAbortService.cancelCeremony();
}

export async function getWebAuthnConfig(): Promise<{ enabled: boolean; rpId: string }> {
  return api.get('/webauthn/config').then(r => r.data);
}
