import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { SupabaseService } from '../supabase/supabase.service';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class WeeklyReportCron {
  private readonly logger = new Logger(WeeklyReportCron.name);

  constructor(
    private readonly supabase: SupabaseService,
    private readonly config: ConfigService,
  ) {}

  /**
   * F-09: Reporte semanal automático todos los lunes a las 8am.
   * Sin intervención manual de David.
   */
  @Cron('0 8 * * 1')
  async sendWeeklyReport(): Promise<void> {
    this.logger.log('Generating weekly reports...');

    const now = new Date();
    const weekEnd = new Date(now);
    weekEnd.setDate(now.getDate() - 1); // domingo anterior
    const weekStart = new Date(weekEnd);
    weekStart.setDate(weekEnd.getDate() - 6); // lunes anterior

    const { data: clients } = await this.supabase.db
      .from('clients')
      .select('id, business_name, whatsapp_notify')
      .eq('status', 'active')
      .not('whatsapp_notify', 'is', null);

    if (!clients) return;

    for (const client of clients) {
      try {
        await this.sendWeeklyToClient(client, weekStart, weekEnd);
      } catch (err) {
        this.logger.error(`Weekly report failed for ${client.business_name}: ${err}`);
      }
    }
  }

  private async sendWeeklyToClient(
    client: { id: string; business_name: string; whatsapp_notify: string },
    weekStart: Date,
    weekEnd: Date,
  ): Promise<void> {
    const { count: weekLeads } = await this.supabase.db
      .from('leads')
      .select('*', { count: 'exact', head: true })
      .eq('client_id', client.id)
      .gte('received_at', weekStart.toISOString())
      .lte('received_at', weekEnd.toISOString());

    const { count: weekSold } = await this.supabase.db
      .from('leads')
      .select('*', { count: 'exact', head: true })
      .eq('client_id', client.id)
      .eq('status', 'sold')
      .gte('received_at', weekStart.toISOString())
      .lte('received_at', weekEnd.toISOString());

    const leads = weekLeads || 0;
    const sold = weekSold || 0;
    const convRate = leads > 0 ? Math.round((sold / leads) * 100) : 0;

    const dateLabel = `${this.formatDate(weekStart)} - ${this.formatDate(weekEnd)}`;

    const message = [
      `📈 *Tu reporte semanal — LeadFlow*`,
      `_${dateLabel}_`,
      ``,
      `• Leads: *${leads}*`,
      `• Vendidos: *${sold}*`,
      `• Conversión: *${convRate}%*`,
      ``,
      `Ver detalle completo:`,
      `${this.config.get('FRONTEND_URL')}/dashboard`,
    ].join('\n');

    // TODO Fase 5: enviar por WhatsApp Cloud API
    this.logger.log(
      `[WEEKLY-${client.business_name}] ${leads} leads | ${sold} sold | ${convRate}%`,
    );

    // this.whatsappSender.send(client.whatsapp_notify, message);
  }

  private formatDate(date: Date): string {
    return date.toLocaleDateString('es-GT', { day: 'numeric', month: 'short' });
  }
}
