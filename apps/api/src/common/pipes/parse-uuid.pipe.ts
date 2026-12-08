import { PipeTransform, Injectable, BadRequestException } from '@nestjs/common';
import { validate as isUuid } from 'uuid';

@Injectable()
export class ParseUuidPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!value) {
      throw new BadRequestException('UUID parameter is required');
    }

    if (!isUuid(value)) {
      throw new BadRequestException(
        `Validation failed: "${value}" is not a valid UUID (v4 format expected)`,
      );
    }

    return value.toLowerCase();
  }
}
