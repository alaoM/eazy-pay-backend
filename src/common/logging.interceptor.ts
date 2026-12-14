import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  Logger,
} from '@nestjs/common';
import { Observable, throwError } from 'rxjs';
import { tap, catchError } from 'rxjs/operators';

@Injectable()
export class LoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  private sanitize(obj: any): any {
    if (!obj || typeof obj !== 'object') return obj;
    if (Array.isArray(obj)) return obj.map((item) => this.sanitize(item));

    const clean: Record<string, any> = {};
    for (const [key, value] of Object.entries(obj)) {
      if (['password', 'newPassword', 'passwordHash'].includes(key)) {
        clean[key] = '***';
      } else if (typeof value === 'string' && value.length > 120) {
        clean[key] = `${value.slice(0, 60)}... (${value.length} chars)`;
      } else if (value && typeof value === 'object') {
        clean[key] = this.sanitize(value);
      } else {
        clean[key] = value;
      }
    }
    return clean;
  }

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const { method, originalUrl, body, query, ip } = req;
    const startTime = Date.now();

    const bodyPreview =
      body && Object.keys(body).length > 0
        ? ` | Body: ${JSON.stringify(this.sanitize(body))}`
        : '';
    const queryPreview =
      query && Object.keys(query).length > 0
        ? ` | Query: ${JSON.stringify(query)}`
        : '';

    this.logger.log(`➡️  [REQ] ${method} ${originalUrl} (${ip})${queryPreview}${bodyPreview}`);

    return next.handle().pipe(
      tap((data) => {
        const ms = Date.now() - startTime;
        const statusCode = res?.statusCode || 200;
        const resPreview =
          data !== undefined
            ? ` | Res: ${JSON.stringify(this.sanitize(data)).slice(0, 300)}`
            : '';
        this.logger.log(`✅ [RES] ${method} ${originalUrl} ${statusCode} (${ms}ms)${resPreview}`);
      }),
      catchError((err) => {
        const ms = Date.now() - startTime;
        const statusCode = err?.status || err?.getStatus?.() || 500;
        const message = err?.response?.message || err?.message || 'Unknown error';
        this.logger.error(
          `❌ [ERR] ${method} ${originalUrl} ${statusCode} (${ms}ms) | ${
            Array.isArray(message) ? message.join(', ') : message
          }`,
        );
        return throwError(() => err);
      }),
    );
  }
}
