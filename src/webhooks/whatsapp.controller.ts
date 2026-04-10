import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  Req,
  HttpCode,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WhatsappService } from './whatsapp.service';
import { WebhookSignatureGuard } from './webhook.guard';

@Controller('webhook/whatsapp')
export class WhatsappController {
  constructor(
    private readonly whatsappService: WhatsappService,
    private readonly config: ConfigService,
  ) {}

  /**
   * GET /webhook/whatsapp
   * Verificación inicial del webhook por Meta.
   * Meta envía hub.challenge y espera que lo devolvamos exactamente.
   */
  @Get()
  verifyWebhook(
    @Query('hub.mode') mode: string,
    @Query('hub.verify_token') token: string,
    @Query('hub.challenge') challenge: string,
  ): string {
    if (mode === 'subscribe' && token === this.config.get('WEBHOOK_VERIFY_TOKEN')) {
      return challenge;
    }
    return 'Verification failed';
  }

  /**
   * POST /webhook/whatsapp
   * Recibe mensajes entrantes de Meta (WhatsApp Business API).
   * Protegido por WebhookSignatureGuard (HMAC SHA256).
   */
  @Post()
  @HttpCode(200)
  @UseGuards(WebhookSignatureGuard)
  async receiveWebhook(@Body() payload: any): Promise<{ status: string }> {
    // Procesar en background — respondemos 200 de inmediato para Meta
    this.whatsappService.processWebhook(payload).catch((err) => {
      console.error('[WhatsApp Webhook] Error processing:', err);
    });
    return { status: 'ok' };
  }
}
