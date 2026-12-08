import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: Record<string, unknown>;
  timestamp: string;
  requestId?: string;
}

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<T, ApiResponse<T>> {
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<ApiResponse<T>> {
    const request = context.switchToHttp().getRequest();
    const requestId = request.headers?.['x-request-id'] as string | undefined;

    return next.handle().pipe(
      map((data) => {
        // If the handler already returned a wrapped response, pass it through
        if (data && typeof data === 'object' && 'success' in data && 'data' in data) {
          return data as unknown as ApiResponse<T>;
        }

        // If the handler returned a paginated response with { data, meta }, unwrap
        if (data && typeof data === 'object' && 'data' in data && 'meta' in data) {
          const { data: innerData, meta, ...rest } = data as any;
          return {
            success: true,
            data: innerData,
            meta: { ...meta, ...rest },
            timestamp: new Date().toISOString(),
            requestId,
          };
        }

        return {
          success: true,
          data,
          timestamp: new Date().toISOString(),
          requestId,
        };
      }),
    );
  }
}
