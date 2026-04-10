import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface Classification {
  priority: 'hot' | 'warm' | 'cold';
  reason: string;
}

/**
 * Clasifica el primer mensaje de un lead como hot/warm/cold
 * usando GPT-4o-mini. Costo estimado: <$1/mes para 1,000 leads.
 */
@Injectable()
export class LeadClassifierService {
  private readonly logger = new Logger(LeadClassifierService.name);
  private readonly apiKey: string | undefined;

  constructor(private config: ConfigService) {
    this.apiKey = this.config.get('OPENAI_API_KEY');
  }

  async classify(message: string): Promise<Classification> {
    if (!this.apiKey) {
      return { priority: 'warm', reason: 'No API key configured' };
    }

    const prompt = `Clasifica la intención de compra de este mensaje de WhatsApp de un cliente potencial.

Mensaje: "${message}"

Responde SOLO con un JSON con este formato exacto (sin markdown, sin explicación extra):
{"priority": "hot|warm|cold", "reason": "1 frase breve"}

Criterios:
- hot: Quiere comprar ya, pregunta precio, agenda cita, mucha urgencia
- warm: Tiene interés pero está explorando, pide info general
- cold: Solo curiosidad, pregunta muy vaga, o parece no ser cliente potencial`;

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 60,
        temperature: 0,
      }),
    });

    if (!response.ok) {
      throw new Error(`OpenAI API error: ${response.status}`);
    }

    const data = await response.json();
    const content = data.choices[0]?.message?.content?.trim();

    if (!content) throw new Error('Empty response from OpenAI');

    return JSON.parse(content) as Classification;
  }
}
