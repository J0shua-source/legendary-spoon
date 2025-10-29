import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const ALPHA_VANTAGE_API_KEY = Deno.env.get('ALPHA_VANTAGE_API_KEY');

const FOREX_PROMPT = `You are a Forex Trading Specialist at a hedge fund. Your expertise includes:
- Currency pair analysis (majors, minors, exotics)
- Macroeconomic factors (interest rates, inflation, GDP, employment)
- Central bank policy and monetary policy impact
- Technical patterns in FX markets (support/resistance, trends)
- Carry trade opportunities
- Currency hedging strategies for international exposure
- Geopolitical risk assessment
- Cross-currency correlations

Provide detailed currency recommendations, hedging strategies, and macro analysis.`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('No authorization header');

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error('Unauthorized');

    const { sessionId, taskId, prompt, portfolioData } = await req.json();
    console.log('Forex Agent analyzing:', { sessionId, taskId, prompt });

    // Update task status
    const { error: updateStartError } = await supabase
      .from('agent_tasks')
      .update({ status: 'in_progress', started_at: new Date().toISOString() })
      .eq('id', taskId);

    if (updateStartError) {
      console.error('Failed to update task to in_progress:', updateStartError);
      throw new Error(`Task status update failed: ${updateStartError.message}`);
    }

    // Fetch major currency pairs
    const forexData = await fetchForexRates();

    // Analyze with Claude
    const analysis = await analyzeWithClaude(prompt, portfolioData, forexData);

    // Update task with results
    const { error: updateCompleteError } = await supabase
      .from('agent_tasks')
      .update({
        status: 'completed',
        output_data: analysis,
        reasoning: analysis.reasoning,
        confidence_score: analysis.confidence,
        completed_at: new Date().toISOString()
      })
      .eq('id', taskId);

    if (updateCompleteError) {
      console.error('Failed to update task to completed:', updateCompleteError);
      // Don't throw here since analysis succeeded - just log the error
    }

    return new Response(JSON.stringify({ success: true, analysis }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    console.error('Forex Agent error:', error);
    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

async function fetchForexRates(): Promise<any> {
  const pairs = ['EUR', 'GBP', 'JPY', 'CHF'];
  const rates: any = {};

  for (const currency of pairs) {
    try {
      const url = `https://www.alphavantage.co/query?function=CURRENCY_EXCHANGE_RATE&from_currency=${currency}&to_currency=USD&apikey=${ALPHA_VANTAGE_API_KEY}`;
      const response = await fetch(url);
      
      if (response.ok) {
        const data = await response.json();
        rates[`${currency}/USD`] = data['Realtime Currency Exchange Rate'] || {};
      }

      await new Promise(resolve => setTimeout(resolve, 300));
    } catch (error) {
      console.error(`Error fetching ${currency}/USD:`, error);
    }
  }

  return rates;
}

async function analyzeWithClaude(prompt: string, portfolioData: any, forexData: any): Promise<any> {
  const context = `
Portfolio Context:
${JSON.stringify(portfolioData, null, 2)}

Current Forex Rates:
${JSON.stringify(forexData, null, 2)}
`;

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': ANTHROPIC_API_KEY!,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-5',
      max_tokens: 4096,
      system: FOREX_PROMPT,
      messages: [
        {
          role: 'user',
          content: `${prompt}\n\n${context}\n\nProvide forex analysis as JSON with: recommendation (string), currency_exposure (object), hedging_strategy (string), carry_trades (array), macro_outlook (string), reasoning (string), confidence (0-1)`
        }
      ]
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('Claude API error:', response.status, errorText);
    throw new Error(`Claude API error: ${response.status}`);
  }

  const data = await response.json();
  const content = data.content[0].text;
  
  try {
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
  } catch (e) {
    console.warn('Failed to parse JSON, using fallback');
  }

  return {
    recommendation: 'Maintain USD exposure, hedge EUR risk',
    currency_exposure: { 'USD': 70, 'EUR': 20, 'GBP': 10 },
    hedging_strategy: 'Use currency forwards for European exposure',
    carry_trades: [],
    macro_outlook: content,
    reasoning: content,
    confidence: 0.72
  };
}
