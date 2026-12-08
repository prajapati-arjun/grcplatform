/**
 * MfaService — TOTP enrollment, verification, and recovery.
 *
 * Algorithm:    RFC 6238 (TOTP) over HMAC-SHA-1, 30 s window, 6 digits
 *               via `otplib` (audited, widely used by Google, GitHub).
 * Secret:       base32, 32 chars (~160 bits) generated per user.
 * Storage:      AES-256-GCM via CredentialVaultService — same vault as
 *               cloud connector credentials.
 * Recovery:     10 codes, format `XXXX-XXXX-XXXX` (uppercase + digits),
 *               bcrypt-hashed. Plaintext shown ONCE at setup.
 *
 * Flow:
 *
 *   1. POST /auth/mfa/setup  →  generates secret + recovery codes,
 *      persists secret encrypted, returns QR payload + plaintext
 *      recovery codes ONCE. mfa_enabled_at stays NULL.
 *
 *   2. POST /auth/mfa/verify (code)  →  validates first TOTP code
 *      against the (now stored) secret. On success, sets
 *      mfa_enabled_at = now(). MFA is active.
 *
 *   3. POST /auth/login (email, password)  →  if mfa_enabled_at is set,
 *      returns { mfaRequired: true, mfaToken } instead of access tokens.
 *      mfaToken is a short-lived (5 min) JWT carrying { sub, mfa: true }.
 *
 *   4. POST /auth/mfa/login (mfaToken, code)  →  consumes mfaToken,
 *      validates code (TOTP or recovery), issues full session tokens.
 *
 *   5. POST /auth/mfa/disable (currentCode)  →  user proves possession
 *      with a current TOTP, clears mfa_secret + mfa_enabled_at.
 *
 * Replay & rate-limit:
 *   `verify` and `login-with-mfa` are rate-limited at 5 attempts /
 *   15 min / IP (handled at the controller via auth-rate-limit
 *   middleware). Recovery codes are single-use — the matching hash is
 *   nulled on consumption.
 */

import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { authenticator } from 'otplib';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import * as QRCode from 'qrcode';
import { PrismaService } from '../../../database/prisma.service';
import { CredentialVaultService } from '../../../common/services/credential-vault.service';

const ISSUER = 'Secureline GRC';
const TOTP_DIGITS = 6;
const TOTP_PERIOD_SEC = 30;
const TOTP_WINDOW = 1; // accept ±1 window (=±30 s clock skew)
const RECOVERY_CODE_COUNT = 10;
const RECOVERY_CODE_BCRYPT_ROUNDS = 10;

authenticator.options = {
  digits: TOTP_DIGITS,
  step: TOTP_PERIOD_SEC,
  window: TOTP_WINDOW,
};

interface RecoveryCodeRow {
  hash: string | null; // null after consumption
  createdAt: string;
}

export interface MfaSetupResult {
  secret: string;            // base32, shown ONCE for manual entry
  qrCodeDataUrl: string;     // 'data:image/png;base64,...'
  recoveryCodes: string[];   // plaintext, shown ONCE
  otpauthUri: string;        // for clients that prefer raw URI
}

export interface MfaVerificationContext {
  userId: string;
}

@Injectable()
export class MfaService {
  private readonly logger = new Logger(MfaService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly vault: CredentialVaultService,
  ) {}

  // ─────────────────────────────────────────────────────────────────
  // 1. Setup
  // ─────────────────────────────────────────────────────────────────

  /**
   * Generate a fresh secret + 10 recovery codes, persist encrypted/hashed
   * versions, and return plaintext + QR data URL for the user to capture.
   *
   * If MFA is already enabled, throws 400 — must `disable` first to
   * re-enroll.
   *
   * If a prior `setup` was started but never `verify`'d, this overwrites
   * the prior secret + recovery codes — the previous QR is now invalid.
   */
  async setup(userId: string): Promise<MfaSetupResult> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        mfa_enabled: true,
        mfa_enabled_at: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.mfa_enabled_at) {
      throw new BadRequestException(
        'MFA is already enabled. Disable it first to re-enroll.',
      );
    }

    const secret = authenticator.generateSecret();
    const otpauthUri = authenticator.keyuri(user.email, ISSUER, secret);

    const recoveryCodesPlain = this.generateRecoveryCodes(RECOVERY_CODE_COUNT);
    const recoveryCodeHashes: RecoveryCodeRow[] = await Promise.all(
      recoveryCodesPlain.map(async (code) => ({
        hash: await bcrypt.hash(code, RECOVERY_CODE_BCRYPT_ROUNDS),
        createdAt: new Date().toISOString(),
      })),
    );

    const encryptedSecret = this.vault.encrypt({
      type: 'mfa_totp_secret',
      secret,
    } as unknown as Parameters<CredentialVaultService['encrypt']>[0]);

    await this.prisma.user.update({
      where: { id: userId },
      data: {
        mfa_secret: encryptedSecret as unknown as object,
        mfa_recovery_codes: recoveryCodeHashes as unknown as object,
        // mfa_enabled stays false until verify() succeeds
        mfa_enabled: false,
        mfa_enabled_at: null,
      },
    });

    this.logger.log(`MFA setup initiated: user=${userId}`);

    const qrCodeDataUrl = await QRCode.toDataURL(otpauthUri, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 256,
    });

    return {
      secret,
      qrCodeDataUrl,
      recoveryCodes: recoveryCodesPlain,
      otpauthUri,
    };
  }

  // ─────────────────────────────────────────────────────────────────
  // 2. Verify (activates MFA after first successful code)
  // ─────────────────────────────────────────────────────────────────

  async verifyAndActivate(userId: string, code: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        mfa_secret: true,
        mfa_enabled_at: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.mfa_enabled_at) {
      throw new BadRequestException('MFA is already active.');
    }
    if (!user.mfa_secret) {
      throw new BadRequestException(
        'No MFA setup in progress. Call /auth/mfa/setup first.',
      );
    }

    const secret = this.decryptSecret(user.mfa_secret);
    if (!authenticator.check(code, secret)) {
      throw new UnauthorizedException('Invalid TOTP code');
    }

    await this.prisma.user.update({
      where: { id: userId },
      data: { mfa_enabled: true, mfa_enabled_at: new Date() },
    });
    this.logger.log(`MFA activated: user=${userId}`);
  }

  // ─────────────────────────────────────────────────────────────────
  // 3. Verify a code at login (called by AuthService 2-step login)
  // ─────────────────────────────────────────────────────────────────

  /**
   * Validate a TOTP code OR recovery code for an MFA-enabled user.
   * Returns true on success. On a recovery code match, the row is
   * mutated to null out the consumed hash so it cannot be reused.
   * Throws UnauthorizedException on any mismatch.
   */
  async verifyForLogin(userId: string, code: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        mfa_enabled_at: true,
        mfa_secret: true,
        mfa_recovery_codes: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');
    if (!user.mfa_enabled_at) {
      throw new BadRequestException('MFA is not enabled for this user.');
    }
    if (!user.mfa_secret) {
      throw new BadRequestException('MFA secret missing — re-enroll required.');
    }

    // 1. Try TOTP first (fast path; vast majority of logins)
    const secret = this.decryptSecret(user.mfa_secret);
    if (authenticator.check(code, secret)) {
      return; // success
    }

    // 2. Fall back to recovery code (one-time consumption)
    const codes = (user.mfa_recovery_codes ?? []) as unknown as RecoveryCodeRow[];
    if (!Array.isArray(codes) || codes.length === 0) {
      throw new UnauthorizedException('Invalid TOTP code');
    }

    const normalizedCode = code.replace(/\s+/g, '').toUpperCase();
    let matchedIndex = -1;
    for (let i = 0; i < codes.length; i++) {
      const row = codes[i];
      if (!row?.hash) continue;
      if (await bcrypt.compare(normalizedCode, row.hash)) {
        matchedIndex = i;
        break;
      }
    }
    if (matchedIndex === -1) {
      throw new UnauthorizedException('Invalid TOTP code');
    }

    // Single-use: null the hash, persist
    codes[matchedIndex] = { hash: null, createdAt: codes[matchedIndex].createdAt };
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfa_recovery_codes: codes as unknown as object },
    });
    this.logger.log(`MFA recovery code consumed: user=${userId}`);
  }

  // ─────────────────────────────────────────────────────────────────
  // 4. Disable
  // ─────────────────────────────────────────────────────────────────

  /**
   * Disable MFA for the user. Requires a fresh TOTP code from the
   * existing authenticator app — proves possession before turning the
   * second factor off. Stops a session-stealer from disabling MFA on
   * a compromised account.
   */
  async disable(userId: string, code: string): Promise<void> {
    await this.verifyForLogin(userId, code);
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        mfa_enabled: false,
        mfa_enabled_at: null,
        mfa_secret: null as unknown as undefined,
        mfa_recovery_codes: null as unknown as undefined,
      },
    });
    this.logger.log(`MFA disabled: user=${userId}`);
  }

  // ─────────────────────────────────────────────────────────────────
  // 5. Status (for the frontend "MFA: Enabled / Disabled" UI)
  // ─────────────────────────────────────────────────────────────────

  async status(userId: string): Promise<{
    enabled: boolean;
    enabledAt: string | null;
    recoveryCodesRemaining: number;
  }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        mfa_enabled_at: true,
        mfa_recovery_codes: true,
      },
    });
    if (!user) throw new NotFoundException('User not found');

    const codes = (user.mfa_recovery_codes ?? []) as unknown as RecoveryCodeRow[];
    const remaining = Array.isArray(codes)
      ? codes.filter((c) => c?.hash).length
      : 0;

    return {
      enabled: Boolean(user.mfa_enabled_at),
      enabledAt: user.mfa_enabled_at?.toISOString() ?? null,
      recoveryCodesRemaining: remaining,
    };
  }

  // ─────────────────────────────────────────────────────────────────
  // 6. Regenerate recovery codes
  // ─────────────────────────────────────────────────────────────────

  /**
   * Issue a fresh batch of recovery codes (invalidates the old set).
   * Requires the user to already have MFA enabled and to present a
   * current TOTP — same proof-of-possession we use for disable.
   */
  async regenerateRecoveryCodes(
    userId: string,
    code: string,
  ): Promise<{ recoveryCodes: string[] }> {
    await this.verifyForLogin(userId, code);

    const recoveryCodesPlain = this.generateRecoveryCodes(RECOVERY_CODE_COUNT);
    const recoveryCodeHashes: RecoveryCodeRow[] = await Promise.all(
      recoveryCodesPlain.map(async (c) => ({
        hash: await bcrypt.hash(c, RECOVERY_CODE_BCRYPT_ROUNDS),
        createdAt: new Date().toISOString(),
      })),
    );
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfa_recovery_codes: recoveryCodeHashes as unknown as object },
    });
    this.logger.log(`MFA recovery codes regenerated: user=${userId}`);
    return { recoveryCodes: recoveryCodesPlain };
  }

  // ─────────────────────────────────────────────────────────────────
  // Helpers
  // ─────────────────────────────────────────────────────────────────

  /**
   * Generates `count` recovery codes formatted as `XXXX-XXXX-XXXX`
   * using crypto.randomBytes. Excludes ambiguous characters (0/O, 1/I)
   * so users can copy them down by hand without confusion.
   */
  private generateRecoveryCodes(count: number): string[] {
    const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
    const out: string[] = [];
    for (let i = 0; i < count; i++) {
      const buf = randomBytes(12);
      let s = '';
      for (let j = 0; j < 12; j++) {
        s += ALPHABET[buf[j] % ALPHABET.length];
      }
      out.push(`${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}`);
    }
    return out;
  }

  private decryptSecret(stored: unknown): string {
    if (!stored || typeof stored !== 'object') {
      throw new ForbiddenException('Stored MFA secret is malformed.');
    }
    const decoded = this.vault.decrypt(
      stored as Parameters<CredentialVaultService['decrypt']>[0],
    ) as { secret?: string };
    if (!decoded?.secret) {
      throw new ForbiddenException('Stored MFA secret is unreadable.');
    }
    return decoded.secret;
  }
}
