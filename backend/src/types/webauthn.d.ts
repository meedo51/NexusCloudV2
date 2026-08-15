declare module '@simplewebauthn/server' {
  export interface PublicKeyCredentialCreationOptionsJSON {
    challenge: string;
    rp: { name: string; id: string };
    user: { id: string; name: string; displayName: string };
    pubKeyCredParams: { type: 'public-key'; alg: number }[];
    timeout?: number;
    attestation?: string;
    excludeCredentials?: { id: string; type: 'public-key'; transports?: string[] }[];
    authenticatorSelection?: Record<string, unknown>;
    extensions?: Record<string, unknown>;
  }

  export interface RegistrationResponseJSON {
    id: string;
    rawId: string;
    response: {
      clientDataJSON: string;
      attestationObject?: string;
      transports?: string[];
    };
    clientExtensionResults?: Record<string, unknown>;
    type?: 'public-key';
  }

  export interface AuthenticationResponseJSON {
    id: string;
    rawId: string;
    response: {
      clientDataJSON: string;
      authenticatorData: string;
      signature: string;
      userHandle?: string;
    };
    clientExtensionResults?: Record<string, unknown>;
    type?: 'public-key';
  }

  export interface VerifiedRegistrationResponse {
    verified: boolean;
    registrationInfo?: {
      credentialID: Uint8Array;
      credentialPublicKey: Uint8Array;
      counter: number;
    };
  }

  export interface VerifiedAuthenticationResponse {
    verified: boolean;
    authenticationInfo?: {
      newCounter: number;
    };
  }

  export function generateRegistrationOptions(opts: {
    rpName: string;
    rpID: string;
    userID: string;
    userName: string;
    userDisplayName?: string;
    challenge?: string;
    timeout?: number;
    attestationType?: string;
    excludeCredentials?: { id: string; type: 'public-key'; transports?: string[] }[];
    authenticatorSelection?: Record<string, unknown>;
    extensions?: Record<string, unknown>;
  }): Promise<PublicKeyCredentialCreationOptionsJSON>;

  export function verifyRegistrationResponse(opts: {
    response: RegistrationResponseJSON;
    expectedChallenge: string;
    expectedOrigin: string;
    expectedRPID: string;
    requireUserVerification?: boolean;
  }): Promise<VerifiedRegistrationResponse>;

  export function generateAuthenticationOptions(opts: {
    rpID: string;
    allowCredentials?: { id: string; type: 'public-key'; transports?: string[] }[];
    timeout?: number;
    userVerification?: string;
    challenge?: string;
    extensions?: Record<string, unknown>;
  }): Promise<any>;

  export function verifyAuthenticationResponse(opts: {
    response: AuthenticationResponseJSON;
    expectedChallenge: string;
    expectedOrigin: string;
    expectedRPID: string;
    authenticator: {
      credentialID: Uint8Array;
      credentialPublicKey: Uint8Array;
      counter: number;
      transports?: string[];
    };
    requireUserVerification?: boolean;
  }): Promise<VerifiedAuthenticationResponse>;
}
