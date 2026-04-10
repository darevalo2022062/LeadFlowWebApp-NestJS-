import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

/**
 * Guard que verifica la firma HMAC SHA256 de Meta en cada webhook POST.
 * Meta firma el body con el APP_SECRET usando el header X-Hub-Signature-256.
 * Si la firma no coincide, rechazamos con 401.
 */
@Injectable()
export class WebhookSignatureGuard implements CanActivate {
  constructor(private config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const signature = req.headers['x-hub-signature-256'] as string;

    if (!signature) {
      throw new UnauthorizedException('Missing webhook signature');
    }

    const rawBody: Buffer = req.rawBody;
    if (!rawBody) {
      throw new UnauthorizedException('No raw body available for signature check');
    }

    const appSecret = this.config.getOrThrow('META_APP_SECRET');
    const expected =
      'sha256=' +
      crypto.createHmac('sha256', appSecret).update(rawBody).digest('hex');

    // timingSafeEqual previene timing attacks
    try {
      if (
        !crypto.timingSafeEqual(
          Buffer.from(signature),
          Buffer.from(expected),
        )
      ) {
        throw new UnauthorizedException('Invalid webhook signature');
      }
    } catch {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    return true;
  }
}
