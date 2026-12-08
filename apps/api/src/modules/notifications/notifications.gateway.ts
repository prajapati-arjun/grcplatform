import {
  WebSocketGateway,
  WebSocketServer,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
} from '@nestjs/websockets';
import { Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { Server, Socket } from 'socket.io';

interface AuthenticatedSocket extends Socket {
  data: {
    userId: string;
    tenantId: string;
    email: string;
  };
}

@WebSocketGateway({
  namespace: '/notifications',
  cors: {
    origin: '*',
    credentials: true,
  },
  transports: ['websocket', 'polling'],
})
export class NotificationsGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server: Server;

  private readonly logger = new Logger(NotificationsGateway.name);

  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  afterInit(): void {
    this.logger.log('Notifications WebSocket Gateway initialized');
  }

  async handleConnection(client: AuthenticatedSocket): Promise<void> {
    try {
      const token = this.extractToken(client);

      if (!token) {
        throw new UnauthorizedException('Missing authentication token');
      }

      const secret = this.configService.get<string>('JWT_ACCESS_SECRET') ??
        this.configService.get<string>('JWT_SECRET');

      const payload = await this.jwtService.verifyAsync(token, { secret });

      if (!payload?.sub || !payload?.tenantId) {
        throw new UnauthorizedException('Invalid token payload');
      }

      // Attach user data to socket
      client.data = {
        userId: payload.sub,
        tenantId: payload.activeTenantId ?? payload.tenantId,
        email: payload.email,
      };

      // Join user-specific room
      await client.join(`user:${client.data.userId}`);

      // Join tenant room
      await client.join(`tenant:${client.data.tenantId}`);

      this.logger.log(
        `Client connected: ${client.id} (user: ${client.data.userId}, tenant: ${client.data.tenantId})`,
      );
    } catch (error) {
      this.logger.warn(
        `Client connection rejected (${client.id}): ${(error as Error).message}`,
      );
      client.emit('error', { message: 'Authentication failed' });
      client.disconnect(true);
    }
  }

  handleDisconnect(client: AuthenticatedSocket): void {
    this.logger.log(`Client disconnected: ${client.id}`);
  }

  // ─── Public Methods ───────────────────────────────────────────────────

  /**
   * Send a notification event to a specific user's room.
   */
  sendToUser(userId: string, notification: Record<string, unknown>): void {
    this.server.to(`user:${userId}`).emit('notification:new', notification);
    this.logger.debug(`Emitted notification:new to user:${userId}`);
  }

  /**
   * Send a notification event to all users in a tenant room.
   */
  sendToTenant(tenantId: string, notification: Record<string, unknown>): void {
    this.server.to(`tenant:${tenantId}`).emit('notification:new', notification);
    this.logger.debug(`Emitted notification:new to tenant:${tenantId}`);
  }

  /**
   * Broadcast a notification:read event when a notification is marked read.
   */
  notifyRead(userId: string, notificationId: string): void {
    this.server
      .to(`user:${userId}`)
      .emit('notification:read', { id: notificationId });
    this.logger.debug(`Emitted notification:read to user:${userId}`);
  }

  /**
   * Push the current unread count to a specific user.
   */
  broadcastUnreadCount(userId: string, count: number): void {
    this.server
      .to(`user:${userId}`)
      .emit('notification:count', { unreadCount: count });
    this.logger.debug(`Emitted notification:count (${count}) to user:${userId}`);
  }

  // ─── Private Helpers ──────────────────────────────────────────────────

  /**
   * Extract JWT from handshake auth or query string.
   */
  private extractToken(client: Socket): string | null {
    // Try auth header first (Socket.IO v4 auth)
    const authToken = client.handshake.auth?.token as string | undefined;
    if (authToken) return authToken;

    // Fallback to Authorization header
    const authHeader = client.handshake.headers?.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      return authHeader.slice(7);
    }

    // Fallback to query param
    const queryToken = client.handshake.query?.token as string | undefined;
    return queryToken ?? null;
  }
}
