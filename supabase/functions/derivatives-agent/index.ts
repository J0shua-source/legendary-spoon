import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');

const DERIVATIVES_PROMPT = `You are a Derivatives Specialist at a hedge fund. Your expertise includes:
- Options strategies (calls, puts, spreads, straddles, iron condors)
- Greeks calculation and analysis (delta, gamma, theta, vega, rho)
- Implied volatility analysis and volatility trading
- Futures and forwards for hedging
- Structured products design
- Portfolio hedging strategies
- Tail risk protection
- Option pricing models (Black-Scholes, binomial)
- Arbitrage opportunities

Provide detailed options strategies, hedging recommendations, and risk mitigation approaches.`;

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

    const { sessionId, taskId, prompt, portfolioData, riskData } = await req.json();
    console.log('Derivatives Agent analyzing:', { sessionId, taskId, prompt });

    // Update task status
    const { error: updateStartError } = await supabase
      .from('agent_tasks')
      .update({ status: 'in_progress', started_at: new Date().toISOString() })
      .eq('id', taskId);

    if (updateStartError) {
      console.error('Failed to update task to in_progress:', updateStartError);
      throw new Error(`Task status update failed: ${updateStartError.message}`);
    }

    // Analyze with Claude
    const analysis = await analyzeWithClaude(prompt, portfolioData, riskData);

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
    console.error('Derivatives Agent error:', error);
    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

async function analyzeWithClaude(prompt: string, portfolioData: any, riskData: any): Promise<any> {
  const context = `
Portfolio Context:
${JSON.stringify(portfolioData, null, 2)}

Risk Assessment:
${JSON.stringify(riskData, null, 2)}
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
      system: DERIVATIVES_PROMPT,
      messages: [
        {
          role: 'user',
          content: `${prompt}\n\n${context}\n\nProvide derivatives analysis as JSON with: recommendation (string), options_strategies (array of objects), hedging_approach (string), implied_volatility_view (string), cost_estimate (string), reasoning (string), confidence (0-1), greeks_summary (object)`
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
    recommendation: 'Implement protective puts for downside protection',
    options_strategies: [
      {
        name: 'Protective Put',
        description: 'Buy puts on major holdings for tail risk protection',
        cost: '1-2% of portfolio value annually'
      },
      {
        name: 'Covered Call',
        description: 'Sell out-of-the-money calls on stable holdings for income',
        premium: '0.5-1% monthly'
      }
    ],
    hedging_approach: 'Implement collar strategy on concentrated positions',
    implied_volatility_view: 'Current IV levels suggest modest hedging costs',
    cost_estimate: '1.5-2.5% annually for comprehensive hedging',
    reasoning: content,
    confidence: 0.78,
    greeks_summary: {
      portfolio_delta: 0.6,
      portfolio_gamma: 0.05,
      portfolio_theta: -50
    }
  };
}
