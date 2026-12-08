import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsString,
  IsNotEmpty,
  IsEnum,
  IsOptional,
  IsObject,
  MaxLength,
} from 'class-validator';

export enum ChannelType {
  IN_APP = 'IN_APP',
  EMAIL = 'EMAIL',
  SLACK = 'SLACK',
  WEBHOOK = 'WEBHOOK',
  TEAMS = 'TEAMS',
}

export class CreateChannelDto {
  @ApiProperty({
    description: 'Channel type',
    enum: ChannelType,
    example: ChannelType.SLACK,
  })
  @IsEnum(ChannelType)
  @IsNotEmpty()
  channelType: ChannelType;

  @ApiProperty({
    description: 'Human-readable channel name',
    example: 'Security Team Slack',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @ApiPropertyOptional({
    description: 'Channel-specific configuration (JSON)',
    example: { webhookUrl: 'https://hooks.slack.com/services/...' },
  })
  @IsOptional()
  @IsObject()
  config?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: 'Whether this channel is enabled',
    example: true,
    default: true,
  })
  @IsOptional()
  isEnabled?: boolean;
}
