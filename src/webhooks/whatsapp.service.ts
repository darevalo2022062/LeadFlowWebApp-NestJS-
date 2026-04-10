import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { LeadClassifierService } from '../ai/lead-classifier.service';

interface WhatsAppWebhookPayload {
  object: string;
  entry: Array<{
    id: string;
    changes: Array<{
      value: {
        messaging_product: string;
        metadata: { display_phone_number: string; phone_number_id: string };
        contacts?: Array<{ profile: { name: string }; wa_id: string }>;
        messages?: Array<{
          from: string;
          id: string;
          timestamp: string;
          type: string;
          text?: { body: string };
          referral?: {
            source_id: string;
            headline: string;
            body: string;
            ctwa_clid: string;
            source_type: string;
          };
        }>;
        statuses?: Array<{
          id: string;
          recipient_id: string;
          status: string;
          timestamp: string;
          pricing?: { pricing_model: string; category: string };
        }>;
      };
      field: string;
    }>;
  }>;
}

@Injectable()
export class WhatsappService {
  private readonly logger = new Logger(WhatsappService.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly classifier: LeadClassifierService,
  ) {}

  async processWebhook(payload: WhatsAppWebhookPayload): Promise<void> {
    if (payload.object !== 'whatsapp_business_account') return;

    for (const entry of payload.entry) {
      for (const change of entry.changes) {
        if (change.field !== 'messages') continue;

        const value = change.value;

        // Procesar mensajes entrantes (leads)
        if (value.messages) {
          for (const message of value.messages) {
            await this.handleIncomingMessage(message, value);
          }
        }

        // Procesar status de mensajes (para calcular tiempo de respuesta)
        if (value.statuses) {
          for (const status of value.statuses) {
            await this.handleMessageStatus(status, value);
          }
        }
      }
    }
  }

  private async handleIncomingMessage(
    message: NonNullable<WhatsAppWebhookPayload['entry'][0]['changes'][0]['value']['messages']>[0],
    value: WhatsAppWebhookPayload['entry'][0]['changes'][0]['value'],
  ): Promise<void> {
    const phoneNumberId = value.metadata.phone_number_id;
    const contact = value.contacts?.[0];

    const phone = message.from;
    const name = contact?.profile?.name || null;
    const firstMessage = message.text?.body || null;
    const receivedAt = new Date(parseInt(message.timestamp) * 1000).toISOString();

    // Extraer datos de referral (origen del anuncio)
    const referral = message.referral;
    const adHeadline = referral?.headline || 'Directo';
    const adSourceId = referral?.source_id || null;
    const ctwaClid = referral?.ctwa_clid || null;

    // Buscar el cliente por wa_phone_number_id
    const { data: client, error: clientError } = await this.supabase.db
      .from('clients')
      .select('id, plan')
      .eq('wa_phone_number_id', phoneNumberId)
      .eq('status', 'active')
      .single();

    if (clientError || !client) {
      this.logger.warn(
        `No client found for phone_number_id: ${phoneNumberId}`,
      );
      return;
    }

    // Clasificar el lead con IA (solo si hay mensaje)
    let priority: string | null = null;
    let aiReason: string | null = null;

    if (firstMessage) {
      try {
        const classification = await this.classifier.classify(firstMessage);
        priority = classification.priority;
        aiReason = classification.reason;
      } catch (err) {
        this.logger.warn(`AI classification failed: ${err}`);
      }
    }

    // UPSERT del lead — evita duplicados por (client_id, phone, ctwa_clid)
    const { error: upsertError } = await this.supabase.db
      .from('leads')
      .upsert(
        {
          client_id: client.id,
          name,
          phone,
          first_message: firstMessage,
          received_at: receivedAt,
          ad_headline: adHeadline,
          ad_source_id: adSourceId,
          ctwa_clid: ctwaClid,
          priority,
          ai_reason: aiReason,
          status: 'new',
        },
        {
          onConflict: 'client_id,phone,ctwa_clid',
          ignoreDuplicates: true, // si ya existe, no sobrescribir
        },
      );

    if (upsertError) {
      this.logger.error(`Failed to upsert lead: ${upsertError.message}`);
    } else {
      this.logger.log(
        `Lead saved: ${name || phone} | ${adHeadline} | priority: ${priority || 'pending'}`,
      );
    }
  }

  private async handleMessageStatus(
    status: NonNullable<WhatsAppWebhookPayload['entry'][0]['changes'][0]['value']['statuses']>[0],
    value: WhatsAppWebhookPayload['entry'][0]['changes'][0]['value'],
  ): Promise<void> {
    // Detectar primer mensaje saliente del negocio (para calcular tiempo de respuesta)
    // Meta marca los mensajes de servicio con pricing_model=CBP y category=service/utility
    if (status.status !== 'sent') return;

    const phoneNumberId = value.metadata.phone_number_id;
    const recipientPhone = status.recipient_id;
    const firstReplyAt = new Date(
      parseInt(status.timestamp) * 1000,
    ).toISOString();

    // Obtener client_id por phone_number_id
    const { data: clientRow } = await this.supabase.db
      .from('clients')
      .select('id')
      .eq('wa_phone_number_id', phoneNumberId)
      .single();

    if (!clientRow) return;

    // Actualizar first_reply_at solo si aún no está establecido
    const { error } = await this.supabase.db
      .from('leads')
      .update({ first_reply_at: firstReplyAt })
      .is('first_reply_at', null)
      .eq('phone', recipientPhone)
      .eq('client_id', clientRow.id);

    if (error) {
      this.logger.warn(`Could not update first_reply_at: ${error.message}`);
    }
  }
}
