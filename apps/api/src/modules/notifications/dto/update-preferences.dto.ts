import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsString,
  ValidateNested,
} from 'class-validator';

export const NOTIFICATION_PREFERENCE_CHANNELS = ['in_app', 'email', 'slack'] as const;
export type NotificationPreferenceChannel = (typeof NOTIFICATION_PREFERENCE_CHANNELS)[number];

export class NotificationPreferenceItemDto {
  @ApiProperty({ example: 'finding.created.high' })
  @IsString()
  @IsNotEmpty()
  eventKey: string;

  @ApiProperty({ example: ['in_app', 'email'], isArray: true })
  @IsArray()
  @IsIn(NOTIFICATION_PREFERENCE_CHANNELS, { each: true })
  channels: NotificationPreferenceChannel[];

  @ApiProperty({ example: true })
  @IsBoolean()
  isEnabled: boolean;
}

export class UpdatePreferencesDto {
  @ApiProperty({ type: [NotificationPreferenceItemDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => NotificationPreferenceItemDto)
  preferences: NotificationPreferenceItemDto[];
}
