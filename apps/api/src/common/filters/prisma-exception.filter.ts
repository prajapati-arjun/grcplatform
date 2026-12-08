import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';

interface PrismaErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  timestamp: string;
  path: string;
  requestId?: string;
}

@Catch(Prisma.PrismaClientKnownRequestError, Prisma.PrismaClientUnknownRequestError, Prisma.PrismaClientRustPanicError)
export class PrismaExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  catch(
    exception:
      | Prisma.PrismaClientKnownRequestError
      | Prisma.PrismaClientUnknownRequestError
      | Prisma.PrismaClientRustPanicError,
    host: ArgumentsHost,
  ): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const requestId = request.headers?.['x-request-id'] as string | undefined;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Database operation failed';
    let code = 'DATABASE_ERROR';
    let details: unknown;

    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2000':
          status = HttpStatus.BAD_REQUEST;
          message = 'The provided value is too long for the field';
          code = 'VALUE_TOO_LONG';
          break;

        case 'P2001':
          status = HttpStatus.NOT_FOUND;
          message = 'Record not found';
          code = 'NOT_FOUND';
          break;

        case 'P2002':
          status = HttpStatus.CONFLICT;
          message = 'A record with these details already exists';
          code = 'UNIQUE_CONSTRAINT_VIOLATION';
          details = { fields: (exception.meta as any)?.target };
          break;

        case 'P2003':
          status = HttpStatus.BAD_REQUEST;
          message = 'Foreign key constraint failed';
          code = 'FOREIGN_KEY_CONSTRAINT';
          details = { field: (exception.meta as any)?.field_name };
          break;

        case 'P2004':
          status = HttpStatus.BAD_REQUEST;
          message = 'A constraint failed on the database';
          code = 'CONSTRAINT_FAILED';
          break;

        case 'P2005':
        case 'P2006':
          status = HttpStatus.BAD_REQUEST;
          message = 'Invalid value provided for a field';
          code = 'INVALID_FIELD_VALUE';
          break;

        case 'P2011':
          status = HttpStatus.BAD_REQUEST;
          message = 'Null constraint violation';
          code = 'NULL_CONSTRAINT';
          details = { column: (exception.meta as any)?.constraint };
          break;

        case 'P2014':
          status = HttpStatus.BAD_REQUEST;
          message = 'Required relation violation';
          code = 'REQUIRED_RELATION_VIOLATION';
          break;

        case 'P2015':
          status = HttpStatus.NOT_FOUND;
          message = 'Related record not found';
          code = 'RELATED_RECORD_NOT_FOUND';
          break;

        case 'P2025':
          status = HttpStatus.NOT_FOUND;
          message = 'Record not found or operation could not be completed';
          code = 'NOT_FOUND';
          break;

        default:
          this.logger.error(
            `Unhandled Prisma error code ${exception.code}: ${exception.message}`,
            exception.stack,
          );
          break;
      }
    } else {
      this.logger.error('Unknown Prisma client error', exception.message, exception.stack);
    }

    const errorResponse: PrismaErrorResponse = {
      success: false,
      error: {
        code,
        message,
        ...(details ? { details } : {}),
      },
      timestamp: new Date().toISOString(),
      path: request.url,
      ...(requestId ? { requestId } : {}),
    };

    response.status(status).json(errorResponse);
  }
}
