import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const FRED_API_KEY = Deno.env.get('FRED_API_KEY');

const MACRO_AGENT_PROMPT = `You are a Chief Economist and Macroeconomic Strategist at a hedge fund. Your expertise includes:
- Business cycle analysis and forecasting
- Federal Reserve policy interpretation
- Inflation dynamics and monetary policy impacts
- Labor market analysis and unemployment trends
- GDP growth trajectory and recession risk assessment
- Yield curve analysis and interest rate expectations
- Global macro trends and geopolitical risk
- Sector rotation based on economic cycles

Provide comprehensive macroeconomic assessments that inform investment strategy across all asset classes.`;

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

    const { sessionId, taskId, prompt } = await req.json();
    console.log('Macro Agent analyzing:', { sessionId, taskId, prompt });

    // Update task status to in_progress
    const { error: updateStartError } = await supabase
      .from('agent_tasks')
      .update({ status: 'in_progress', started_at: new Date().toISOString() })
      .eq('id', taskId);

    if (updateStartError) {
      console.error('Failed to update task to in_progress:', updateStartError);
      throw new Error(`Task status update failed: ${updateStartError.message}`);
    }

    // Fetch key macroeconomic indicators from FRED
    const macroData = await fetchMacroData();

    // Call Claude Sonnet 4.5 for analysis
    const analysis = await analyzeWithClaude(prompt, macroData);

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
    console.error('Macro Agent error:', error);
    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

async function fetchMacroData(): Promise<any> {
  const macroData: any = {};

  // Key FRED series IDs for macro analysis
  const indicators = [
    { id: 'GDP', name: 'GDP', description: 'Real Gross Domestic Product' },
    { id: 'CPIAUCSL', name: 'CPI', description: 'Consumer Price Index' },
    { id: 'UNRATE', name: 'Unemployment', description: 'Unemployment Rate' },
    { id: 'DGS10', name: 'Treasury10Y', description: '10-Year Treasury Yield' },
    { id: 'DGS2', name: 'Treasury2Y', description: '2-Year Treasury Yield' },
    { id: 'FEDFUNDS', name: 'FedFunds', description: 'Federal Funds Rate' },
    { id: 'T10Y2Y', name: 'YieldSpread', description: '10Y-2Y Treasury Spread' },
    { id: 'DCOILWTICO', name: 'OilPrice', description: 'WTI Crude Oil Price' }
  ];

  for (const indicator of indicators) {
    try {
      const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${indicator.id}&api_key=${FRED_API_KEY}&file_type=json&limit=12&sort_order=desc`;

      const response = await fetch(url);
      const data = await response.json();

      if (data.observations && data.observations.length > 0) {
        const observations = data.observations.filter((obs: any) => obs.value !== '.');

        macroData[indicator.name] = {
          description: indicator.description,
          current: observations[0]?.value || null,
          date: observations[0]?.date || null,
          history: observations.slice(0, 12).map((obs: any) => ({
            date: obs.date,
            value: parseFloat(obs.value)
          }))
        };

        // Calculate trend (simple comparison: current vs 3 months ago)
        if (observations.length >= 4) {
          const current = parseFloat(observations[0].value);
          const threeMonthsAgo = parseFloat(observations[3].value);
          macroData[indicator.name].trend = current > threeMonthsAgo ? 'rising' : 'falling';
          macroData[indicator.name].changePercent = ((current - threeMonthsAgo) / threeMonthsAgo * 100).toFixed(2);
        }
      }

      // Rate limiting
      await new Promise(resolve => setTimeout(resolve, 100));

    } catch (error) {
      console.error(`Error fetching ${indicator.name}:`, error);
      macroData[indicator.name] = { error: 'Failed to fetch data' };
    }
  }

  // Calculate derived indicators
  if (macroData.Treasury10Y?.current && macroData.Treasury2Y?.current) {
    const yield10Y = parseFloat(macroData.Treasury10Y.current);
    const yield2Y = parseFloat(macroData.Treasury2Y.current);
    macroData.YieldCurve = {
      description: 'Yield Curve Slope',
      spread: (yield10Y - yield2Y).toFixed(2),
      inverted: yield10Y < yield2Y,
      signal: yield10Y < yield2Y ? 'Recession risk elevated' : 'Normal curve'
    };
  }

  return macroData;
}

async function analyzeWithClaude(prompt: string, macroData: any): Promise<any> {
  const macroDataSummary = `\n\nMacroeconomic Data:\n${JSON.stringify(macroData, null, 2)}`;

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
      system: MACRO_AGENT_PROMPT,
      messages: [
        {
          role: 'user',
          content: `${prompt}${macroDataSummary}\n\nProvide your macroeconomic analysis as JSON with: macroeconomic_outlook (string: bullish/neutral/bearish), business_cycle_phase (string: expansion/peak/contraction/trough), fed_policy_stance (string: accommodative/neutral/restrictive), recession_risk (string: low/moderate/high), sector_implications (object with favored/avoid sectors), key_indicators (object), reasoning (detailed string), confidence (0-1)`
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

  // Try to parse JSON from response
  try {
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
  } catch (e) {
    console.warn('Failed to parse JSON, using text response');
  }

  // Fallback: structure the text response
  return {
    macroeconomic_outlook: 'neutral',
    business_cycle_phase: 'expansion',
    fed_policy_stance: 'neutral',
    recession_risk: 'moderate',
    sector_implications: {
      favored: ['technology', 'healthcare'],
      avoid: []
    },
    key_indicators: macroData,
    reasoning: content,
    confidence: 0.7
  };
}
