import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ApiResponseDto<T = unknown> {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty()
  data: T;

  @ApiPropertyOptional()
  meta?: Record<string, unknown>;

  @ApiProperty({ example: '2024-01-01T00:00:00.000Z' })
  timestamp: string;

  @ApiPropertyOptional({ example: 'a1b2c3d4-e5f6-7890-abcd-ef1234567890' })
  requestId?: string;

  constructor(data: T, meta?: Record<string, unknown>, requestId?: string) {
    this.success = true;
    this.data = data;
    this.meta = meta;
    this.timestamp = new Date().toISOString();
    this.requestId = requestId;
  }

  static ok<T>(data: T, meta?: Record<string, unknown>): ApiResponseDto<T> {
    return new ApiResponseDto<T>(data, meta);
  }
}

export class ApiErrorDto {
  @ApiProperty({ example: false })
  success: boolean = false;

  @ApiProperty({
    type: 'object',
    properties: {
      code: { type: 'string', example: 'NOT_FOUND' },
      message: { type: 'string', example: 'Resource not found' },
    },
  })
  error: {
    code: string;
    message: string | string[];
    details?: unknown;
  };

  @ApiProperty({ example: '2024-01-01T00:00:00.000Z' })
  timestamp: string;

  @ApiProperty({ example: '/api/v1/controls/123' })
  path: string;
}

export class MessageResponseDto {
  @ApiProperty({ example: 'Operation completed successfully' })
  message: string;

  constructor(message: string) {
    this.message = message;
  }
}
