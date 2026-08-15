declare module '@simplewebauthn/browser' {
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

  export interface PublicKeyCredentialRequestOptionsJSON {
    challenge: string;
    rpId?: string;
    allowCredentials?: { id: string; type: 'public-key'; transports?: string[] }[];
    timeout?: number;
    userVerification?: string;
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

  export function startRegistration(opts: { optionsJSON: PublicKeyCredentialCreationOptionsJSON }): Promise<RegistrationResponseJSON>;
  export function startAuthentication(opts: { optionsJSON: PublicKeyCredentialRequestOptionsJSON }): Promise<AuthenticationResponseJSON>;
}
