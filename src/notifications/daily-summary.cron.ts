import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SupabaseService } from '../supabase/supabase.service';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class DailySummaryCron {
  private readonly logger = new Logger(DailySummaryCron.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService,
  ) {}

  /**
   * F-08: Resumen diario a las 7pm.
   * Envía WhatsApp al cliente desde el número de la agencia.
   * El cliente nunca tiene que preguntar cómo va el día.
   */
  @Cron('0 19 * * *')
  async sendDailySummary(): Promise<void> {
    this.logger.log('Sending daily summaries...');

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

    const { data: clients } = await this.supabase.db
      .from('clients')
      .select('id, business_name, whatsapp_notify')
      .eq('status', 'active')
      .not('whatsapp_notify', 'is', null);

    if (!clients) return;

    for (const client of clients) {
      try {
        await this.sendSummaryToClient(client, today, startOfMonth);
      } catch (err) {
        this.logger.error(`Daily summary failed for ${client.business_name}: ${err}`);
      }
    }
  }

  private async sendSummaryToClient(
    client: { id: string; business_name: string; whatsapp_notify: string },
    today: Date,
    startOfMonth: Date,
  ): Promise<void> {
    // Leads de hoy
    const { count: todayLeads } = await this.supabase.db
      .from('leads')
      .select('*', { count: 'exact', head: true })
      .eq('client_id', client.id)
      .gte('received_at', today.toISOString());

    // Sin responder (status = new) de hoy
    const { count: unanswered } = await this.supabase.db
      .from('leads')
      .select('*', { count: 'exact', head: true })
      .eq('client_id', client.id)
      .eq('status', 'new')
      .gte('received_at', today.toISOString());

    // Acumulado del mes
    const { count: monthLeads } = await this.supabase.db
      .from('leads')
      .select('*', { count: 'exact', head: true })
      .eq('client_id', client.id)
      .gte('received_at', startOfMonth.toISOString());

    // Mejor anuncio del día
    const { data: bestAd } = await this.supabase.db
      .from('leads')
      .select('ad_headline')
      .eq('client_id', client.id)
      .neq('ad_headline', 'Directo')
      .gte('received_at', today.toISOString())
      .not('ad_headline', 'is', null);

    const bestAdName = this.getMostFrequent(
      bestAd?.map((l) => l.ad_headline) || [],
    );

    const message = this.formatMessage({
      todayLeads: todayLeads || 0,
      unanswered: unanswered || 0,
      bestAdName,
      monthLeads: monthLeads || 0,
    });

    // TODO Fase 5: enviar por WhatsApp Cloud API desde número de la agencia
    // Por ahora, log para debugging
    this.logger.log(
      `[DAILY-${client.business_name}] ${message.replace(/\n/g, ' | ')}`,
    );

    // this.whatsappSender.send(client.whatsapp_notify, message);
  }

  private formatMessage(data: {
    todayLeads: number;
    unanswered: number;
    bestAdName: string | null;
    monthLeads: number;
  }): string {
    const lines = [
      `📊 *Resumen del día — LeadFlow*`,
      ``,
      `Hoy: *${data.todayLeads} leads* nuevos`,
      `Sin responder: *${data.unanswered}*`,
      data.bestAdName ? `Mejor anuncio: _${data.bestAdName}_` : null,
      `Mes acumulado: *${data.monthLeads} leads*`,
      ``,
      `Ver tu portal: ${this.config.get('FRONTEND_URL')}/dashboard`,
    ]
      .filter(Boolean)
      .join('\n');

    return lines;
  }

  private getMostFrequent(arr: string[]): string | null {
    if (!arr.length) return null;
    const freq = arr.reduce<Record<string, number>>((acc, val) => {
      acc[val] = (acc[val] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(freq).sort((a, b) => b[1] - a[1])[0][0];
  }
}
