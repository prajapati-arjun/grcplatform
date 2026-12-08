import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

@Global()
@Module({
  providers: [
    {
      provide: REDIS_CLIENT,
      inject: [ConfigService],
      useFactory: (configService: ConfigService): Redis => {
        const host = configService.get<string>('redis.host', 'localhost');
        const port = configService.get<number>('redis.port', 6379);
        const password = configService.get<string | undefined>('redis.password');
        const db = configService.get<number>('redis.db', 0);
        const tls = configService.get<boolean>('redis.tls', false);
        const keyPrefix = configService.get<string>('redis.keyPrefix', 'grc:');

        const client = new Redis({
          host,
          port,
          password: password || undefined,
          db,
          tls: tls ? {} : undefined,
          keyPrefix,
          retryStrategy(times: number): number | null {
            if (times > 10) return null;
            return Math.min(times * 100, 3000);
          },
          reconnectOnError(err: Error): boolean {
            return err.message.includes('READONLY');
          },
          enableOfflineQueue: false,
          connectTimeout: 5000,
          lazyConnect: false,
        });

        client.on('error', (err: Error) => {
          // Log but don't crash — app should be resilient to Redis failures
          console.error(`[Redis] Connection error: ${err.message}`);
        });

        client.on('connect', () => {
          console.log(`[Redis] Connected to ${host}:${port}`);
        });

        return client;
      },
    },
  ],
  exports: [REDIS_CLIENT],
})
export class RedisModule {}
