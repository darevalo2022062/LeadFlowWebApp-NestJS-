import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const META_API_VERSION = 'v19.0';
const META_GRAPH_URL = `https://graph.facebook.com/${META_API_VERSION}`;

// Campos permitidos — NUNCA incluir: spend, cpm, cpc, cpl, budget, roas
const ALLOWED_INSIGHT_FIELDS = [
  'campaign_name',
  'adset_name',
  'ad_name',
  'ad_id',
  'campaign_id',
  'impressions',
  'reach',
  'frequency',
  'actions',
  'clicks',
].join(',');

export interface AdInsight {
  campaign_id: string;
  campaign_name: string;
  ad_id?: string;
  ad_name?: string;
  date: string;
  impressions: number;
  reach: number;
  frequency: number;
  conversations: number; // messaging_conversation_started_7d
  link_clicks: number;
}

@Injectable()
export class MetaApiService {
  private readonly logger = new Logger(MetaApiService.name);
  private readonly systemUserToken: string;

  constructor(private config: ConfigService) {
    this.systemUserToken = this.config.getOrThrow('META_SYSTEM_USER_TOKEN');
  }

  /**
   * Obtiene insights del día anterior para una cuenta publicitaria.
   * NUNCA extrae ni guarda: spend, cpm, cpc, cpl, budget.
   */
  async getYesterdayInsights(adAccountId: string): Promise<AdInsight[]> {
    const url = `${META_GRAPH_URL}/${adAccountId}/insights`;

    const params = new URLSearchParams({
      fields: ALLOWED_INSIGHT_FIELDS,
      date_preset: 'yesterday',
      level: 'ad',
      access_token: this.systemUserToken,
    });

    const response = await fetch(`${url}?${params}`);

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Meta API error for ${adAccountId}: ${err}`);
    }

    const data = await response.json();
    const rawInsights: any[] = data.data || [];

    return rawInsights.map((raw) => {
      // Extraer SOLO conversaciones de WhatsApp — ignorar cualquier métrica de costo
      const actions: Array<{ action_type: string; value: string }> =
        raw.actions || [];

      const conversations = actions
        .filter(
          (a) =>
            a.action_type ===
            'onsite_conversion.messaging_conversation_started_7d',
        )
        .reduce((sum, a) => sum + parseInt(a.value || '0'), 0);

      const linkClicks = actions
        .filter((a) => a.action_type === 'link_click')
        .reduce((sum, a) => sum + parseInt(a.value || '0'), 0);

      return {
        campaign_id: raw.campaign_id,
        campaign_name: raw.campaign_name,
        ad_id: raw.ad_id,
        ad_name: raw.ad_name,
        date: raw.date_stop, // yesterday
        impressions: parseInt(raw.impressions || '0'),
        reach: parseInt(raw.reach || '0'),
        frequency: parseFloat(raw.frequency || '0'),
        conversations,
        link_clicks: linkClicks,
        // spend, cpm, cpc, cpl: deliberadamente ignorados
      };
    });
  }
}
