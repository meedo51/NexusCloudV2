import { startRegistration, startAuthentication } from '@simplewebauthn/browser';
import api from './api';

export async function registerPasskey(): Promise<void> {
  const options = await api.post('/webauthn/register-options').then(r => r.data);
  const attestation = await startRegistration({ optionsJSON: options });
  await api.post('/webauthn/register', attestation);
}

export async function listPasskeys(): Promise<any[]> {
  return api.get('/webauthn/credentials').then(r => r.data);
}

export async function removePasskey(id: string): Promise<void> {
  await api.delete(`/webauthn/credentials/${id}`);
}

export async function authenticateWithPasskey(username: string): Promise<{ token: string; user: any }> {
  const options = await api.post('/webauthn/auth-options', { username }).then(r => r.data);
  const assertion = await startAuthentication({ optionsJSON: options });
  return api.post('/webauthn/authenticate', assertion).then(r => r.data);
}

export async function getWebAuthnConfig(): Promise<{ enabled: boolean; rpId: string }> {
  return api.get('/webauthn/config').then(r => r.data);
}
