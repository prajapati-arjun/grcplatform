/**
 * Unit tests — CredentialVaultService multi-version key support.
 *
 * The single-version mode (only APP_ENCRYPTION_KEY set) is the
 * launch-day behaviour and must remain byte-compatible: a payload
 * encrypted before this refactor must still decrypt afterwards.
 *
 * Multi-version mode (V1 + V2 set) is the rotation path:
 *   • encrypt() writes under the highest version (V2)
 *   • decrypt() handles both V1 and V2 payloads transparently
 *   • once V1 is retired (env var unset), V1 payloads MUST fail to
 *     decrypt with a clear error — a silent fallback would hide the
 *     fact that the rotation script never re-encrypted those rows.
 */
import { CredentialVaultService } from './credential-vault.service';
import type { ConnectorCredentials } from './credential-vault.service';
import { ConfigService } from '@nestjs/config';

const SAMPLE_CREDENTIAL: ConnectorCredentials = {
  type: 'access_key',
  accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
};

function buildConfig(overrides: Record<string, string | undefined>): ConfigService {
  return {
    get: jest.fn((key: string) => overrides[key]),
    getOrThrow: jest.fn((key: string) => {
      const v = overrides[key];
      if (v === undefined) throw new Error(`missing ${key}`);
      return v;
    }),
  } as unknown as ConfigService;
}

describe('CredentialVaultService — multi-version keys', () => {
  // ───────────────────────────────────────────────────────────────
  // Boot guards
  // ───────────────────────────────────────────────────────────────

  describe('constructor', () => {
    it('throws when no encryption key env var is set', () => {
      expect(() => new CredentialVaultService(buildConfig({}))).toThrow(
        /no encryption keys configured/,
      );
    });

    it('boots with only APP_ENCRYPTION_KEY (single-version mode, pre-rotation)', () => {
      const svc = new CredentialVaultService(
        buildConfig({ APP_ENCRYPTION_KEY: 'master-key-v1' }),
      );
      expect(svc.getCurrentKeyVersion()).toBe(1);
    });

    it('boots with only APP_ENCRYPTION_KEY_V2 (post-retire, V1 already pruned)', () => {
      const svc = new CredentialVaultService(
        buildConfig({ APP_ENCRYPTION_KEY_V2: 'master-key-v2' }),
      );
      expect(svc.getCurrentKeyVersion()).toBe(2);
    });

    it('picks the highest version when multiple keys are set (rotation in flight)', () => {
      const svc = new CredentialVaultService(
        buildConfig({
          APP_ENCRYPTION_KEY: 'master-key-v1',
          APP_ENCRYPTION_KEY_V2: 'master-key-v2',
        }),
      );
      expect(svc.getCurrentKeyVersion()).toBe(2);
    });
  });

  // ───────────────────────────────────────────────────────────────
  // Round-trip in single-version mode (launch-day behaviour)
  // ───────────────────────────────────────────────────────────────

  describe('round-trip', () => {
    it('encrypts and decrypts under V1 when only V1 is set', () => {
      const svc = new CredentialVaultService(
        buildConfig({ APP_ENCRYPTION_KEY: 'master-key-v1' }),
      );
      const payload = svc.encrypt(SAMPLE_CREDENTIAL);
      expect(payload.keyVersion).toBe(1);
      expect(svc.decrypt(payload)).toEqual(SAMPLE_CREDENTIAL);
    });

    it('encrypts and decrypts under V2 when only V2 is set', () => {
      const svc = new CredentialVaultService(
        buildConfig({ APP_ENCRYPTION_KEY_V2: 'master-key-v2' }),
      );
      const payload = svc.encrypt(SAMPLE_CREDENTIAL);
      expect(payload.keyVersion).toBe(2);
      expect(svc.decrypt(payload)).toEqual(SAMPLE_CREDENTIAL);
    });

    it('treats payloads missing keyVersion as V1 (legacy pre-refactor rows)', () => {
      const svc = new CredentialVaultService(
        buildConfig({ APP_ENCRYPTION_KEY: 'master-key-v1' }),
      );
      const payload = svc.encrypt(SAMPLE_CREDENTIAL);
      // Simulate a row written before the multi-version refactor.
      const legacyPayload = { ...payload };
      delete (legacyPayload as { keyVersion?: number }).keyVersion;
      expect(svc.decrypt(legacyPayload as typeof payload)).toEqual(SAMPLE_CREDENTIAL);
    });
  });

  // ───────────────────────────────────────────────────────────────
  // Rotation flow — the actual reason this refactor exists
  // ───────────────────────────────────────────────────────────────

  describe('rotation in flight (V1 + V2 both set)', () => {
    const config = buildConfig({
      APP_ENCRYPTION_KEY: 'master-key-v1',
      APP_ENCRYPTION_KEY_V2: 'master-key-v2',
    });

    it('encrypt() stamps new rows with V2 (the higher version)', () => {
      const svc = new CredentialVaultService(config);
      const payload = svc.encrypt(SAMPLE_CREDENTIAL);
      expect(payload.keyVersion).toBe(2);
    });

    it('decrypt() still handles V1 payloads written before the rotation', () => {
      // Step 1 — write under V1 only (pre-rotation)
      const v1Only = new CredentialVaultService(
        buildConfig({ APP_ENCRYPTION_KEY: 'master-key-v1' }),
      );
      const v1Payload = v1Only.encrypt(SAMPLE_CREDENTIAL);
      expect(v1Payload.keyVersion).toBe(1);

      // Step 2 — operator adds V2; existing V1 row must still decrypt
      const dual = new CredentialVaultService(config);
      expect(dual.decrypt(v1Payload)).toEqual(SAMPLE_CREDENTIAL);
    });

    it('decrypt() handles V2 payloads written after V2 was added', () => {
      const svc = new CredentialVaultService(config);
      const v2Payload = svc.encrypt(SAMPLE_CREDENTIAL);
      expect(v2Payload.keyVersion).toBe(2);
      expect(svc.decrypt(v2Payload)).toEqual(SAMPLE_CREDENTIAL);
    });
  });

  // ───────────────────────────────────────────────────────────────
  // Retirement — once V1 is unset, V1 rows MUST fail loudly
  // ───────────────────────────────────────────────────────────────

  describe('after V1 retirement', () => {
    it('throws a clear error when asked to decrypt a V1 row but only V2 is configured', () => {
      const dualSvc = new CredentialVaultService(
        buildConfig({
          APP_ENCRYPTION_KEY: 'master-key-v1',
          APP_ENCRYPTION_KEY_V2: 'master-key-v2',
        }),
      );
      const v1Payload = (() => {
        const v1Only = new CredentialVaultService(
          buildConfig({ APP_ENCRYPTION_KEY: 'master-key-v1' }),
        );
        return v1Only.encrypt(SAMPLE_CREDENTIAL);
      })();
      // sanity — dual mode still decrypts it
      expect(dualSvc.decrypt(v1Payload)).toEqual(SAMPLE_CREDENTIAL);

      // Now retire V1 (env var removed). Same row, V2-only service.
      const v2Only = new CredentialVaultService(
        buildConfig({ APP_ENCRYPTION_KEY_V2: 'master-key-v2' }),
      );
      expect(() => v2Only.decrypt(v1Payload)).toThrow(
        /no key configured for keyVersion=1/,
      );
    });
  });

  // ───────────────────────────────────────────────────────────────
  // Tamper resistance — AES-GCM should still reject bit-flips
  // ───────────────────────────────────────────────────────────────

  describe('tamper resistance', () => {
    it('rejects a payload whose authTag has been modified', () => {
      const svc = new CredentialVaultService(
        buildConfig({ APP_ENCRYPTION_KEY: 'master-key-v1' }),
      );
      const payload = svc.encrypt(SAMPLE_CREDENTIAL);
      const tampered = {
        ...payload,
        // Flip the last hex char of the auth tag.
        authTag: payload.authTag.slice(0, -1) + (payload.authTag.slice(-1) === '0' ? '1' : '0'),
      };
      expect(() => svc.decrypt(tampered)).toThrow();
    });

    it('rejects a payload whose ciphertext has been modified', () => {
      const svc = new CredentialVaultService(
        buildConfig({ APP_ENCRYPTION_KEY: 'master-key-v1' }),
      );
      const payload = svc.encrypt(SAMPLE_CREDENTIAL);
      const tampered = {
        ...payload,
        encryptedData:
          payload.encryptedData.slice(0, -2) +
          (payload.encryptedData.slice(-2) === 'aa' ? 'bb' : 'aa'),
      };
      expect(() => svc.decrypt(tampered)).toThrow();
    });
  });
});
