import { Module, forwardRef } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { NotificationsService } from './notifications.service';
import { NotificationsController } from './notifications.controller';
import { NotificationChannelsController } from './notification-channels.controller';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationChannelService } from './channels/notification-channel.service';
import { EmailChannelService } from './channels/email-channel.service';
import { EmailSuppressionService } from './channels/email-suppression.service';
import { SlackChannelService } from './channels/slack-channel.service';
import { WebhookChannelService } from './channels/webhook-channel.service';
import { TeamsChannelService } from './channels/teams-channel.service';
import { UserPreferencesService } from './user-preferences.service';
import { UserPreferencesController } from './user-preferences.controller';
import { SnsBounceController } from './webhook/sns-bounce.controller';

@Module({
  imports: [
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        secret:
          configService.get<string>('JWT_ACCESS_SECRET') ??
          configService.get<string>('JWT_SECRET'),
      }),
    }),
  ],
  controllers: [
    NotificationsController,
    NotificationChannelsController,
    UserPreferencesController,
    SnsBounceController,
  ],
  providers: [
    NotificationsService,
    NotificationsGateway,
    NotificationChannelService,
    EmailChannelService,
    EmailSuppressionService,
    SlackChannelService,
    WebhookChannelService,
    TeamsChannelService,
    UserPreferencesService,
  ],
  exports: [
    NotificationsService,
    NotificationsGateway,
    EmailSuppressionService,
    // Exported so AuthModule's SignupService can send transactional
    // email-verification messages without re-wiring the SMTP/SES stack.
    EmailChannelService,
  ],
})
export class NotificationsModule {}
