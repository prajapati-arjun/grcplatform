import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'crypto';

interface EncryptedPayload {
  encryptedData: string;
  iv: string;
  authTag: string;
  keyVersion: number;
}

interface AwsCredentials {
  type: 'assume_role';
  roleArn: string;
  externalId?: string;
}

interface AwsAccessKeyCredentials {
  type: 'access_key';
  accessKeyId: string;
  secretAccessKey: string;
  /** Required for temporary STS keys (Access Key ID prefix ASIA…). */
  sessionToken?: string;
}

interface AzureServicePrincipalCredentials {
  type: 'service_principal';
  tenantId: string;
  clientId: string;
  clientSecret: string;
  subscriptionId: string;
}

interface GcpServiceAccountCredentials {
  type: 'service_account';
  projectId: string;
  serviceAccountKey: Record<string, unknown>;
}

interface OciApiKeyCredentials {
  type: 'api_key';
  tenancyOcid: string;
  userOcid: string;
  fingerprint: string;
  privateKey: string;
  region: string;
}

interface OracleDbCredentials {
  type: 'wallet' | 'basic';
  host?: string;
  port?: number;
  serviceName?: string;
  username: string;
  password: string;
  walletPath?: string;
  useTls?: boolean;
}

export type ConnectorCredentials =
  | AwsCredentials
  | AwsAccessKeyCredentials
  | AzureServicePrincipalCredentials
  | GcpServiceAccountCredentials
  | OciApiKeyCredentials
  | OracleDbCredentials;

/**
 * Salt used by scrypt to derive the AES key from the master string.
 *
 * This is NOT a password-hashing salt — the master key is already 32
 * bytes of random material, so a unique-per-encryption salt buys
 * nothing. The fixed value acts as an HKDF-style domain-separation tag
 * so the same master string, if (incorrectly) reused across services,
 * still yields a service-specific derived key. DO NOT change it during
 * a key rotation — that would invalidate every existing ciphertext.
 */
const VAULT_DERIVATION_SALT = 'secureline-grc-vault';

/**
 * Env vars consulted at boot, in version-number order. Add the next
 * one when you do the next rotation:
 *   APP_ENCRYPTION_KEY     → v1
 *   APP_ENCRYPTION_KEY_V2  → v2
 *   APP_ENCRYPTION_KEY_V3  → v3
 *   ...
 *
 * `encrypt()` always writes under `currentKeyVersion`, defined as the
 * highest version with a key set. `decrypt()` dispatches on the
 * `keyVersion` baked into the payload, so older rows continue to
 * decode even after a newer key is added.
 */
const KEY_ENV_VARS: ReadonlyArray<{ version: number; envVar: string }> = [
  { version: 1, envVar: 'APP_ENCRYPTION_KEY' },
  { version: 2, envVar: 'APP_ENCRYPTION_KEY_V2' },
  { version: 3, envVar: 'APP_ENCRYPTION_KEY_V3' },
];

@Injectable()
export class CredentialVaultService {
  private readonly logger = new Logger(CredentialVaultService.name);
  private readonly algorithm = 'aes-256-gcm';
  private readonly keys: ReadonlyMap<number, Buffer>;
  private readonly currentKeyVersion: number;

  constructor(private readonly configService: ConfigService) {
    const derived = new Map<number, Buffer>();

    for (const { version, envVar } of KEY_ENV_VARS) {
      const raw = this.configService.get<string>(envVar);
      if (raw && raw.length > 0) {
        derived.set(version, scryptSync(raw, VAULT_DERIVATION_SALT, 32));
      }
    }

    if (derived.size === 0) {
      // Match the original behaviour of getOrThrow: hard-fail at boot
      // so a misconfigured prod restart doesn't silently start
      // accepting writes it can never decrypt later.
      throw new Error(
        'CredentialVaultService: no encryption keys configured. Set at least one of: ' +
          KEY_ENV_VARS.map((k) => k.envVar).join(', '),
      );
    }

    this.keys = derived;
    // Highest configured version becomes the write target. New rows
    // are stamped with this version; older rows continue to decrypt
    // against their own version's key until the rotation script
    // re-encrypts them.
    this.currentKeyVersion = Math.max(...derived.keys());

    if (derived.size > 1) {
      this.logger.log(
        `CredentialVaultService: ${derived.size} key versions loaded; writes use v${this.currentKeyVersion}. ` +
          'Run the rotation script to migrate any rows still on older versions.',
      );
    }
  }

  encrypt(credentials: ConnectorCredentials): EncryptedPayload {
    const iv = randomBytes(16);
    const cipher = createCipheriv(this.algorithm, this.keyFor(this.currentKeyVersion), iv);

    const plaintext = JSON.stringify(credentials);
    let encrypted = cipher.update(plaintext, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    const authTag = cipher.getAuthTag();

    return {
      encryptedData: encrypted,
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
      keyVersion: this.currentKeyVersion,
    };
  }

  decrypt(payload: EncryptedPayload): ConnectorCredentials {
    // Payloads written before this multi-version refactor lacked a
    // `keyVersion` field. Treat missing/zero as v1 — that's what every
    // pre-refactor row was implicitly stamped with.
    const version = payload.keyVersion && payload.keyVersion > 0 ? payload.keyVersion : 1;

    const iv = Buffer.from(payload.iv, 'hex');
    const authTag = Buffer.from(payload.authTag, 'hex');
    const decipher = createDecipheriv(this.algorithm, this.keyFor(version), iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(payload.encryptedData, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return JSON.parse(decrypted) as ConnectorCredentials;
  }

  /**
   * Resolves a derived key for the given version, throwing a clear
   * error if the env var for that version is missing. Surfaces the
   * "rotation incomplete" condition — a row was written under v1 but
   * v1 has been retired without first re-encrypting that row.
   */
  private keyFor(version: number): Buffer {
    const key = this.keys.get(version);
    if (!key) {
      throw new Error(
        `CredentialVaultService: no key configured for keyVersion=${version}. ` +
          'A row is encrypted under this version but the corresponding env var is unset. ' +
          'Either restore the retired key or re-encrypt the row before retiring it.',
      );
    }
    return key;
  }

  /**
   * Exposed for ops tooling (rotation script + unit tests). Not used
   * in business logic — services should not branch on key version.
   */
  getCurrentKeyVersion(): number {
    return this.currentKeyVersion;
  }

  /**
   * Validates credential shape based on type before encryption
   */
  validate(credentials: ConnectorCredentials): string[] {
    const errors: string[] = [];

    switch (credentials.type) {
      case 'assume_role':
        if (!credentials.roleArn?.startsWith('arn:aws:iam::'))
          errors.push('roleArn must be a valid AWS IAM ARN');
        break;
      case 'access_key':
        if (!credentials.accessKeyId || credentials.accessKeyId.length < 16)
          errors.push('accessKeyId is required and must be at least 16 characters');
        if (!credentials.secretAccessKey || credentials.secretAccessKey.length < 20)
          errors.push('secretAccessKey is required');
        if (credentials.accessKeyId.startsWith('ASIA')) {
          if (!credentials.sessionToken || credentials.sessionToken.trim().length < 20) {
            errors.push(
              'sessionToken is required for temporary security credentials (Access Key IDs starting with ASIA)',
            );
          }
        }
        break;
      case 'service_principal':
        if (!credentials.tenantId) errors.push('tenantId is required');
        if (!credentials.clientId) errors.push('clientId is required');
        if (!credentials.clientSecret) errors.push('clientSecret is required');
        if (!credentials.subscriptionId) errors.push('subscriptionId is required');
        break;
      case 'service_account':
        if (!credentials.projectId) errors.push('projectId is required');
        if (!credentials.serviceAccountKey || typeof credentials.serviceAccountKey !== 'object') {
          errors.push('serviceAccountKey is required');
        }
        break;
      case 'api_key':
        if (!credentials.tenancyOcid?.startsWith('ocid1.tenancy.'))
          errors.push('tenancyOcid must be a valid OCI tenancy OCID');
        if (!credentials.userOcid?.startsWith('ocid1.user.'))
          errors.push('userOcid must be a valid OCI user OCID');
        if (!credentials.fingerprint)
          errors.push('fingerprint is required');
        if (!credentials.privateKey)
          errors.push('privateKey is required');
        break;
      case 'wallet':
      case 'basic':
        if (!credentials.username) errors.push('username is required');
        if (!credentials.password) errors.push('password is required');
        if (credentials.type === 'basic' && !credentials.host) errors.push('host is required for basic connection');
        break;
      default:
        errors.push(`Unknown credential type`);
    }
    return errors;
  }
}
