/**
 * JwtStrategy — passport-jwt integration.
 *
 * B6 note
 * ───────
 * The previous `validate()` did an extra `prisma.user.findFirst`
 * that selected `isActive`, `deletedAt`, `role`, and `tenantId` —
 * none of which exist on the `User` table. Every authenticated
 * request therefore crashed with a Prisma "unknown field" error
 * before reaching any controller. That lookup is removed: the
 * JWT signature has already been verified by passport-jwt before
 * `validate()` runs, so returning the payload unchanged is the
 * correct short-term contract.
 *
 * When the Keycloak/JWKS migration (B4) lands, token validation
 * will move to the Keycloak strategy and this file will either
 * adopt RS256/JWKS or be retired entirely. Until then, do NOT add
 * a DB round-trip here — the user table does not carry the columns
 * this strategy used to read.
 */

import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { JwtPayload } from '../interfaces/jwt-payload.interface';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(private readonly configService: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('jwt.secret'),
      algorithms: ['HS256'],
    });
  }

  async validate(payload: JwtPayload): Promise<JwtPayload & { id: string; activeTenantId: string; tenantIds: string[] }> {
    if (payload.type !== 'access') {
      throw new UnauthorizedException('Invalid token type');
    }
    // Normalise the payload so `request.user` satisfies `CurrentUserPayload`.
    // The JWT stores the user id in `sub` per RFC 7519, but our decorators
    // and controllers read `.id`. Mirroring sub → id (and falling back on
    // tenantId for activeTenantId when the token omits it) keeps the
    // decorator contract honest without a DB round-trip — which would be
    // unnecessary since the signature is already verified above.
    return {
      ...payload,
      id: payload.sub,
      activeTenantId: payload.activeTenantId ?? payload.tenantId,
      tenantIds: payload.tenantIds ?? [payload.tenantId],
    };
  }
}
