import {
  generateRegistrationOptions as genRegOpts,
  verifyRegistrationResponse,
  generateAuthenticationOptions as genAuthOpts,
  verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import { prepare } from '../database';
import { generateToken } from '../middleware/auth';
import { User, UserPublic } from '../types';

const RP_NAME = process.env.WEBAUTHN_RP_NAME || 'NexusCloud';
const RP_ID = process.env.WEBAUTHN_RP_ID || 'cloud.s2u.me';
const EXPECTED_ORIGIN = process.env.WEBAUTHN_ORIGIN || `https://${RP_ID}`;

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

export function isPasskeyEnabled(): boolean {
  return Boolean(RP_ID && EXPECTED_ORIGIN);
}

export async function generateRegistrationOptions(userId: string, username: string): Promise<any> {
  const existing = await prepare('SELECT credentialID FROM webauthn_credentials WHERE userId = $?').all(userId) as any[];
  const excludeCredentials = existing.map(r => ({
    id: r.credentialid,
    type: 'public-key' as const,
  }));
  const options = await genRegOpts({
    rpName: RP_NAME,
    rpID: RP_ID,
    userID: Buffer.from(userId, 'utf-8').toString('base64url'),
    userName: username,
    timeout: 60000,
    attestationType: 'none',
    excludeCredentials,
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'preferred',
      authenticatorAttachment: 'platform',
    },
  });
  await prepare('INSERT INTO webauthn_challenges (userId, challenge, expiresAt) VALUES ($?, $?, NOW() + INTERVAL \'5 minutes\')').run(userId, options.challenge);
  return options;
}

export async function verifyRegistration(userId: string, response: any): Promise<{ verified: boolean }> {
  const row = await prepare('SELECT challenge FROM webauthn_challenges WHERE userId = $? ORDER BY expiresAt DESC LIMIT 1').get(userId) as any;
  if (!row) throw new Error('Challenge not found');
  const verification = await verifyRegistrationResponse({
    response,
    expectedChallenge: row.challenge,
    expectedOrigin: EXPECTED_ORIGIN,
    expectedRPID: RP_ID,
    requireUserVerification: false,
  });
  if (!verification.verified || !verification.registrationInfo) throw new Error('Registration verification failed');
  const info = verification.registrationInfo;
  await prepare('INSERT INTO webauthn_credentials (userId, credentialID, publicKey, counter, transports, deviceName) VALUES ($?, $?, $?, $?, $?, $?)')
    .run(userId, Buffer.from(info.credentialID).toString('base64url'), Buffer.from(info.credentialPublicKey).toString('base64url'), info.counter, JSON.stringify(response.response?.transports || []), 'Passkey');
  await prepare('DELETE FROM webauthn_challenges WHERE userId = $?').run(userId);
  return { verified: true };
}

export async function getCredentials(userId: string): Promise<any[]> {
  return await prepare('SELECT id, credentialID, deviceName, createdAt FROM webauthn_credentials WHERE userId = $? ORDER BY createdAt DESC').all(userId) as any[];
}

export async function deleteCredential(userId: string, credentialId: string): Promise<void> {
  await prepare('DELETE FROM webauthn_credentials WHERE userId = $? AND credentialID = $?').run(userId, credentialId);
}

export async function generateAuthenticationOptions(username: string): Promise<any> {
  const user = await prepare('SELECT * FROM users WHERE username = $?').get(username) as User | undefined;
  if (!user) throw new Error('User not found');
  const credentials = await prepare('SELECT credentialID FROM webauthn_credentials WHERE userId = $?').all(user.id) as any[];
  const options = await genAuthOpts({
    rpID: RP_ID,
    allowCredentials: credentials.map(r => ({ id: r.credentialid, type: 'public-key' as const })),
    timeout: 60000,
    userVerification: 'preferred',
  });
  await prepare('INSERT INTO webauthn_challenges (userId, username, challenge, expiresAt) VALUES ($?, $?, $?, NOW() + INTERVAL \'5 minutes\')').run(user.id, username, options.challenge);
  return options;
}

export async function verifyAuthentication(response: any): Promise<{ token: string; user: UserPublic }> {
  const credentialID = response.id;
  const cred = await prepare('SELECT * FROM webauthn_credentials WHERE credentialID = $?').get(credentialID) as any;
  if (!cred) throw new Error('Credential not found');
  const user = await prepare('SELECT * FROM users WHERE id = $?').get(cred.userid) as User | undefined;
  if (!user) throw new Error('User not found');
  const challengeRow = await prepare('SELECT challenge FROM webauthn_challenges WHERE userId = $? ORDER BY expiresAt DESC LIMIT 1').get(user.id) as any;
  if (!challengeRow) throw new Error('Challenge not found');
  const verification = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challengeRow.challenge,
    expectedOrigin: EXPECTED_ORIGIN,
    expectedRPID: RP_ID,
    authenticator: {
      credentialID: Buffer.from(cred.credentialid, 'base64url'),
      credentialPublicKey: Buffer.from(cred.publickey, 'base64url'),
      counter: Number(cred.counter),
    },
    requireUserVerification: false,
  });
  if (!verification.verified) throw new Error('Authentication verification failed');
  await prepare('UPDATE webauthn_credentials SET counter = $? WHERE credentialID = $?').run(verification.authenticationInfo?.newCounter ?? cred.counter, credentialID);
  await prepare('DELETE FROM webauthn_challenges WHERE userId = $?').run(user.id);
  const token = generateToken({ userId: user.id, username: user.username, isAdmin: user.isAdmin });
  return { token, user: toPublic(user) };
}
