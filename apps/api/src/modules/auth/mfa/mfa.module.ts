import { Module } from '@nestjs/common';
import { MfaService } from './mfa.service';
import { MfaController } from './mfa.controller';
import { CredentialVaultModule } from '../../../common/services/credential-vault.module';

/**
 * MFA module.
 *
 * Imports CredentialVaultModule so MfaService can encrypt/decrypt the
 * stored TOTP secret using the same AES-256-GCM vault that handles
 * cloud-connector credentials.
 *
 * Exports MfaService so AuthService (in the parent AuthModule) can
 * call `verifyForLogin(userId, code)` from the 2-step login flow
 * without re-implementing TOTP verification.
 */
@Module({
  imports: [CredentialVaultModule],
  controllers: [MfaController],
  providers: [MfaService],
  exports: [MfaService],
})
export class MfaModule {}
