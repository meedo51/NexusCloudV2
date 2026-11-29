/**
 * Passkeys (WebAuthn) with @simplewebauthn/server v13.
 *
 * - Every ceremony gets its own one-time challenge row (returned as `challengeId`),
 *   which is consumed atomically and only while unexpired (5 minutes).
 * - Passkeys are discoverable, so sign-in needs no username (no account enumeration)
 *   and works from the username field's autofill.
 * - User verification (Face ID, Touch ID, Windows Hello, device PIN) is required.
 */
import {
  generateRegistrationOptions as genRegOpts,
  verifyRegistrationResponse,
  generateAuthenticationOptions as genAuthOpts,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import type { AuthenticatorTransportFuture, RegistrationResponseJSON, AuthenticationResponseJSON } from '@simplewebauthn/server';
import { prepare } from '../database';
import { User, UserPublic } from '../types';

const RP_NAME = process.env.WEBAUTHN_RP_NAME || 'NexusCloud';
const RP_ID = (process.env.WEBAUTHN_RP_ID || '').trim();
const ORIGINS = (process.env.WEBAUTHN_ORIGIN || (RP_ID ? `https://${RP_ID}` : ''))
  .split(',').map(o => o.trim().replace(/\/$/, '')).filter(Boolean);

const MAX_PASSKEYS_PER_USER = 20;
const CHALLENGE_TTL = "INTERVAL '5 minutes'";

export class PasskeyError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function isPasskeyEnabled(): boolean {
  return Boolean(RP_ID && ORIGINS.length);
}
export const passkeyRpId = RP_ID;

function toPublic(u: User): UserPublic {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    displayName: u.displayName || '',
    storageQuotaBytes: u.storageQuotaBytes || 3221225472,
    usedStorageBytes: u.usedStorageBytes || 0,
    preferredView: u.preferredView || 'grid',
    two_factor_enabled: u.two_factor_enabled || false,
    isAdmin: u.isAdmin || false,
    createdAt: u.createdAt,
  };
}

const parseTransports = (raw: unknown): AuthenticatorTransportFuture[] => {
  try { const v = JSON.parse(String(raw || '[]')); return Array.isArray(v) ? v : []; } catch { return []; }
};

/** "iPhone", "Mac · Safari", "Windows · Chrome"… from the user agent, for the passkey list. */
export function deviceNameFromUserAgent(ua = ''): string {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox'
    : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return [os, browser].filter(Boolean).join(' · ') || 'Passkey';
}

async function newChallenge(purpose: 'register' | 'login', challenge: string, userId: string | null): Promise<string> {
  // Housekeeping: expired challenges are useless.
  await prepare('DELETE FROM webauthn_challenges WHERE expiresAt < NOW()').run().catch(() => {});
  const row = await prepare(`INSERT INTO webauthn_challenges (userId, challenge, purpose, expiresAt) VALUES ($?, $?, $?, NOW() + ${CHALLENGE_TTL}) RETURNING id`)
    .get(userId, challenge, purpose) as { id: string };
  return row.id;
}

/** Use a challenge exactly once; null when unknown, expired, already used or for another purpose/user. */
async function consumeChallenge(challengeId: unknown, purpose: 'register' | 'login', userId: string | null): Promise<string | null> {
  if (typeof challengeId !== 'string' || !/^[0-9a-f-]{36}$/i.test(challengeId)) return null;
  const row = userId
    ? await prepare('DELETE FROM webauthn_challenges WHERE id = $? AND purpose = $? AND userId = $? AND expiresAt > NOW() RETURNING challenge').get(challengeId, purpose, userId)
    : await prepare('DELETE FROM webauthn_challenges WHERE id = $? AND purpose = $? AND expiresAt > NOW() RETURNING challenge').get(challengeId, purpose);
  return (row as { challenge?: string } | undefined)?.challenge || null;
}

// ---------------------------------------------------------------- registration

export async function generateRegistrationOptions(userId: string, username: string, displayName?: string) {
  if (!isPasskeyEnabled()) throw new PasskeyError('Passkeys are not configured on the server', 503);
  const existing = await prepare('SELECT credentialID, transports FROM webauthn_credentials WHERE userId = $?').all(userId) as any[];
  if (existing.length >= MAX_PASSKEYS_PER_USER) throw new PasskeyError(`You can have up to ${MAX_PASSKEYS_PER_USER} passkeys. Remove one first.`);
  const options = await genRegOpts({
    rpName: RP_NAME,
    rpID: RP_ID,
    userID: new TextEncoder().encode(userId),
    userName: username,
    userDisplayName: displayName || username,
    timeout: 120_000,
    attestationType: 'none',
    // Stops the same authenticator being registered twice for this account.
    excludeCredentials: existing.map(r => ({ id: r.credentialID, transports: parseTransports(r.transports) })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
  const challengeId = await newChallenge('register', options.challenge, userId);
  return { options, challengeId };
}

export async function verifyRegistration(userId: string, challengeId: unknown, response: RegistrationResponseJSON, userAgent = '') {
  const expectedChallenge = await consumeChallenge(challengeId, 'register', userId);
  if (!expectedChallenge) throw new PasskeyError('This request expired. Please try again.');
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response,
      expectedChallenge,
      expectedOrigin: ORIGINS,
      expectedRPID: RP_ID,
      requireUserVerification: true,
    });
  } catch (err: any) {
    throw new PasskeyError(`Passkey could not be verified: ${err?.message || 'invalid response'}`);
  }
  if (!verification.verified || !verification.registrationInfo) throw new PasskeyError('Passkey could not be verified');
  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;

  const taken = await prepare('SELECT userId FROM webauthn_credentials WHERE credentialID = $?').get(credential.id) as any;
  if (taken) throw new PasskeyError('This passkey is already registered', 409);

  const name = deviceNameFromUserAgent(userAgent);
  await prepare(`INSERT INTO webauthn_credentials (userId, credentialID, publicKey, counter, transports, deviceName, deviceType, backedUp)
                 VALUES ($?, $?, $?, $?, $?, $?, $?, $?)`)
    .run(userId, credential.id, Buffer.from(credential.publicKey).toString('base64url'), credential.counter,
      JSON.stringify(credential.transports || response.response?.transports || []), name, credentialDeviceType, credentialBackedUp);
  return { verified: true, deviceName: name };
}

// ---------------------------------------------------------------- management

export async function getCredentials(userId: string) {
  const rows = await prepare('SELECT credentialID, deviceName, deviceType, backedUp, createdAt, lastUsedAt FROM webauthn_credentials WHERE userId = $? ORDER BY createdAt DESC').all(userId) as any[];
  return rows.map(r => ({
    id: r.credentialID,
    name: r.deviceName || 'Passkey',
    synced: Boolean(r.backedUp),
    createdAt: r.createdAt,
    lastUsedAt: r.lastUsedAt || null,
  }));
}

export async function renameCredential(userId: string, credentialId: string, name: string): Promise<boolean> {
  const clean = name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 60);
  if (!clean) throw new PasskeyError('Name cannot be empty');
  const row = await prepare('UPDATE webauthn_credentials SET deviceName = $? WHERE userId = $? AND credentialID = $? RETURNING id').get(clean, userId, credentialId);
  return Boolean(row);
}

export async function deleteCredential(userId: string, credentialId: string): Promise<boolean> {
  const row = await prepare('DELETE FROM webauthn_credentials WHERE userId = $? AND credentialID = $? RETURNING id').get(userId, credentialId);
  return Boolean(row);
}

// ---------------------------------------------------------------- sign-in

export async function generateAuthenticationOptions() {
  if (!isPasskeyEnabled()) throw new PasskeyError('Passkeys are not configured on the server', 503);
  // No allowCredentials: the browser offers the passkeys it has for this site.
  const options = await genAuthOpts({ rpID: RP_ID, timeout: 120_000, userVerification: 'required' });
  const challengeId = await newChallenge('login', options.challenge, null);
  return { options, challengeId };
}

const SIGN_IN_FAILED = 'Passkey sign-in failed. Try again or use your password.';

export async function verifyAuthentication(challengeId: unknown, response: AuthenticationResponseJSON): Promise<{ user: UserPublic }> {
  const expectedChallenge = await consumeChallenge(challengeId, 'login', null);
  if (!expectedChallenge) throw new PasskeyError('This sign-in request expired. Please try again.', 401);
  if (!response || typeof response.id !== 'string') throw new PasskeyError(SIGN_IN_FAILED, 401);

  const cred = await prepare('SELECT * FROM webauthn_credentials WHERE credentialID = $?').get(response.id) as any;
  if (!cred) throw new PasskeyError('This passkey is not registered with NexusCloud. It may have been removed.', 401);
  const user = await prepare('SELECT * FROM users WHERE id = $?').get(cred.userId) as User | undefined;
  if (!user) throw new PasskeyError(SIGN_IN_FAILED, 401);

  // The passkey must belong to the account it claims (user handle = our user id).
  const handle = response.response?.userHandle;
  if (handle && Buffer.from(handle, 'base64url').toString('utf8') !== user.id) throw new PasskeyError(SIGN_IN_FAILED, 401);

  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: ORIGINS,
      expectedRPID: RP_ID,
      credential: {
        id: cred.credentialID,
        publicKey: new Uint8Array(Buffer.from(cred.publicKey, 'base64url')),
        counter: Number(cred.counter) || 0,
        transports: parseTransports(cred.transports),
      },
      requireUserVerification: true,
    });
  } catch {
    throw new PasskeyError(SIGN_IN_FAILED, 401);
  }
  if (!verification.verified) throw new PasskeyError(SIGN_IN_FAILED, 401);

  const info = verification.authenticationInfo;
  await prepare('UPDATE webauthn_credentials SET counter = $?, backedUp = $?, lastUsedAt = NOW() WHERE credentialID = $?')
    .run(info.newCounter, info.credentialBackedUp, cred.credentialID);
  return { user: toPublic(user) };
}
