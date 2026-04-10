import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { MetaApiService } from './meta-api.service';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class InsightsCron {
  private readonly logger = new Logger(InsightsCron.name);

  constructor(
    private readonly metaApi: MetaApiService,
    private readonly supabase: SupabaseService,
  ) {}

  /**
   * Corre todos los días a las 3am.
   * Ingesta insights del día anterior para cada cliente activo con cuenta de Meta.
   * NUNCA guarda: spend, cpm, cpc, cpl, budget, roas.
   */
  @Cron('0 3 * * *')
  async ingestDailyInsights(): Promise<void> {
    this.logger.log('Starting daily Meta insights ingestion...');

    // Obtener todos los clientes activos con cuenta de Meta configurada
    const { data: clients, error } = await this.supabase.db
      .from('clients')
      .select('id, business_name, meta_ad_account')
      .eq('status', 'active')
      .not('meta_ad_account', 'is', null);

    if (error || !clients) {
      this.logger.error(`Could not fetch clients: ${error?.message}`);
      return;
    }

    for (const client of clients) {
      try {
        await this.processClientInsights(client);
      } catch (err) {
        this.logger.error(
          `Insights failed for ${client.business_name}: ${err}`,
        );
      }
    }

    this.logger.log(`Insights ingestion complete for ${clients.length} clients`);
  }

  private async processClientInsights(client: {
    id: string;
    business_name: string;
    meta_ad_account: string;
  }): Promise<void> {
    const insights = await this.metaApi.getYesterdayInsights(
      client.meta_ad_account,
    );

    for (const insight of insights) {
      // Buscar o crear la campaña
      const { data: campaign } = await this.supabase.db
        .from('campaigns')
        .upsert(
          {
            client_id: client.id,
            meta_campaign_id: insight.campaign_id,
            meta_ad_account: client.meta_ad_account,
            name: insight.campaign_name,
            platform: 'meta',
            status: 'active',
          },
          { onConflict: 'meta_campaign_id' },
        )
        .select('id')
        .single();

      if (!campaign) continue;

      // UPSERT del insight diario — UNIQUE(campaign_id, date) previene duplicados
      await this.supabase.db.from('campaign_insights').upsert(
        {
          campaign_id: campaign.id,
          client_id: client.id,
          date: insight.date,
          impressions: insight.impressions,
          reach: insight.reach,
          frequency: insight.frequency,
          conversations: insight.conversations,
          link_clicks: insight.link_clicks,
          // spend, cpm, cpc, cpl: deliberadamente omitidos
        },
        { onConflict: 'campaign_id,date' },
      );
    }

    this.logger.log(
      `${client.business_name}: ${insights.length} ad insights saved`,
    );
  }
}
