import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const ALPHA_VANTAGE_API_KEY = Deno.env.get('ALPHA_VANTAGE_API_KEY');

const RISK_MGMT_PROMPT = `You are the Chief Risk Officer at a hedge fund. Your responsibilities include:
- Value at Risk (VaR) calculations and stress testing
- Correlation analysis across holdings
- Position sizing recommendations
- Drawdown monitoring and risk limits
- Scenario analysis (market crashes, volatility spikes)
- Regulatory compliance and risk reporting
- Portfolio concentration risk assessment

You have veto power on high-risk proposals. Be conservative but not overly restrictive.`;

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

    const { sessionId, taskId, prompt, equityData, strategyData } = await req.json();
    console.log('Risk Management Agent assessing:', { sessionId, taskId, prompt });

    // Update task status
    const { error: updateStartError } = await supabase
      .from('agent_tasks')
      .update({ status: 'in_progress', started_at: new Date().toISOString() })
      .eq('id', taskId);

    if (updateStartError) {
      console.error('Failed to update task to in_progress:', updateStartError);
      throw new Error(`Task status update failed: ${updateStartError.message}`);
    }

    // Fetch market volatility data
    let volatilityData = {};
    if (equityData?.suggested_tickers) {
      volatilityData = await fetchVolatilityMetrics(equityData.suggested_tickers.slice(0, 3));
    }

    // Perform risk analysis with Claude
    const riskAnalysis = await analyzeRiskWithClaude(prompt, equityData, strategyData, volatilityData);

    // Update task with results
    const { error: updateCompleteError } = await supabase
      .from('agent_tasks')
      .update({
        status: 'completed',
        output_data: riskAnalysis,
        reasoning: riskAnalysis.reasoning,
        confidence_score: riskAnalysis.confidence,
        completed_at: new Date().toISOString()
      })
      .eq('id', taskId);

    if (updateCompleteError) {
      console.error('Failed to update task to completed:', updateCompleteError);
      // Don't throw here since analysis succeeded - just log the error
    }

    return new Response(JSON.stringify({ success: true, riskAnalysis }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    console.error('Risk Management Agent error:', error);
    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

async function fetchVolatilityMetrics(tickers: string[]): Promise<any> {
  const volatilityData: any = {};

  for (const ticker of tickers) {
    try {
      // Fetch weekly time series for volatility calculation
      const url = `https://www.alphavantage.co/query?function=TIME_SERIES_WEEKLY&symbol=${ticker}&apikey=${ALPHA_VANTAGE_API_KEY}`;
      const response = await fetch(url);
      
      if (response.ok) {
        const data = await response.json();
        const timeSeries = data['Weekly Time Series'] || {};
        const prices = Object.values(timeSeries).map((d: any) => parseFloat(d['4. close'])).slice(0, 52);
        
        if (prices.length > 1) {
          // Calculate simple volatility metrics
          const returns = prices.slice(1).map((price, i) => 
            Math.log(price / prices[i])
          );
          
          const avgReturn = returns.reduce((a, b) => a + b, 0) / returns.length;
          const variance = returns.reduce((sum, r) => sum + Math.pow(r - avgReturn, 2), 0) / returns.length;
          const volatility = Math.sqrt(variance) * Math.sqrt(52); // Annualized
          
          volatilityData[ticker] = {
            annualized_volatility: volatility,
            avg_return: avgReturn,
            price_range_52w: {
              high: Math.max(...prices),
              low: Math.min(...prices)
            }
          };
        }
      }

      await new Promise(resolve => setTimeout(resolve, 300));
    } catch (error) {
      console.error(`Error fetching volatility for ${ticker}:`, error);
    }
  }

  return volatilityData;
}

async function analyzeRiskWithClaude(
  prompt: string, 
  equityData: any, 
  strategyData: any, 
  volatilityData: any
): Promise<any> {
  const context = `
Equity Research Analysis:
${JSON.stringify(equityData, null, 2)}

Strategy Details:
${JSON.stringify(strategyData, null, 2)}

Volatility Metrics:
${JSON.stringify(volatilityData, null, 2)}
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
      system: RISK_MGMT_PROMPT,
      messages: [
        {
          role: 'user',
          content: `${prompt}\n\n${context}\n\nPerform comprehensive risk analysis and provide:
1. Overall risk level (low/medium/high/critical)
2. Specific concerns and risk factors
3. Position sizing recommendations
4. VaR estimation
5. Stress test scenarios
6. Mitigation strategies

Return as JSON with: risk_level, concerns (array), reasoning (string), confidence (0-1), var_estimate, position_limits (object), recommendations (array)`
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
    console.warn('Failed to parse JSON, using structured response');
  }

  // Extract risk level from text
  const riskLevel = content.toLowerCase().includes('high risk') || content.toLowerCase().includes('critical') 
    ? 'high' 
    : content.toLowerCase().includes('medium') 
    ? 'medium' 
    : 'low';

  return {
    risk_level: riskLevel,
    concerns: ['Volatility analysis needed', 'Position sizing recommendations'],
    reasoning: content,
    confidence: 0.75,
    var_estimate: '5-10% at 95% confidence',
    position_limits: { max_position_size: '5%', max_sector_exposure: '25%' },
    recommendations: ['Diversify across sectors', 'Monitor volatility', 'Set stop losses']
  };
}
