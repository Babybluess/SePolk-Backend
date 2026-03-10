/**
 * Logging Interceptor
 * Logs all incoming requests and their response times.
 */
import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Request } from 'express';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest<Request>();
    const { method, url, ip } = request;
    const requestId = request.headers['x-request-id'] || 'N/A';
    const start = Date.now();

    return next.handle().pipe(
      tap({
        next: () => {
          const responseTime = Date.now() - start;
          const statusCode = context.switchToHttp().getResponse().statusCode;
          this.logger.log(
            `${method} ${url} ${statusCode} ${responseTime}ms — IP: ${ip} ReqID: ${requestId}`,
          );
        },
        error: (error) => {
          const responseTime = Date.now() - start;
          this.logger.error(
            `${method} ${url} ERROR ${responseTime}ms — ${error.message}`,
          );
        },
      }),
    );
  }
}
