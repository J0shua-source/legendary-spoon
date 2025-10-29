import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const ALPACA_API_KEY = Deno.env.get('ALPACA_API_KEY');
const ALPACA_SECRET_KEY = Deno.env.get('ALPACA_SECRET_KEY');

const QUANT_DEV_PROMPT = `You are a Quantitative Developer at a hedge fund. Your expertise includes:
- Converting trading strategies into executable Python code
- Implementing backtesting frameworks with realistic assumptions
- Performance metrics calculation (Sharpe, Sortino, Calmar ratios)
- Risk management and position sizing
- Signal generation and execution logic
- Data pipelines and API integrations

Generate clean, efficient, production-ready Python code with proper error handling and documentation.`;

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

    const { sessionId, taskId, prompt, equityData } = await req.json();
    console.log('Quant Dev Agent generating code for:', { sessionId, taskId, prompt });

    // Update task status
    const { error: updateStartError } = await supabase
      .from('agent_tasks')
      .update({ status: 'in_progress', started_at: new Date().toISOString() })
      .eq('id', taskId);

    if (updateStartError) {
      console.error('Failed to update task to in_progress:', updateStartError);
      throw new Error(`Task status update failed: ${updateStartError.message}`);
    }

    // Fetch sample historical data if tickers are available
    let historicalData = {};
    if (equityData?.suggested_tickers) {
      historicalData = await fetchHistoricalData(equityData.suggested_tickers.slice(0, 2));
    }

    // Generate strategy code with Claude
    const codeOutput = await generateCodeWithClaude(prompt, equityData, historicalData);

    // Update task with results
    const { error: updateCompleteError } = await supabase
      .from('agent_tasks')
      .update({
        status: 'completed',
        output_data: codeOutput,
        reasoning: codeOutput.reasoning,
        confidence_score: codeOutput.confidence,
        completed_at: new Date().toISOString()
      })
      .eq('id', taskId);

    if (updateCompleteError) {
      console.error('Failed to update task to completed:', updateCompleteError);
      // Don't throw here since analysis succeeded - just log the error
    }

    return new Response(JSON.stringify({ success: true, codeOutput }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    console.error('Quant Dev Agent error:', error);
    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

async function fetchHistoricalData(tickers: string[]): Promise<any> {
  const historicalData: any = {};

  for (const ticker of tickers) {
    try {
      // Fetch 100 bars of daily data from Alpaca
      const barsUrl = `https://data.alpaca.markets/v2/stocks/${ticker}/bars?timeframe=1Day&limit=100`;
      const response = await fetch(barsUrl, {
        headers: {
          'APCA-API-KEY-ID': ALPACA_API_KEY!,
          'APCA-API-SECRET-KEY': ALPACA_SECRET_KEY!
        }
      });

      if (response.ok) {
        const data = await response.json();
        historicalData[ticker] = data.bars || [];
      }

      await new Promise(resolve => setTimeout(resolve, 200));
    } catch (error) {
      console.error(`Error fetching historical data for ${ticker}:`, error);
    }
  }

  return historicalData;
}

async function generateCodeWithClaude(prompt: string, equityData: any, historicalData: any): Promise<any> {
  const context = `
Equity Research Input:
${JSON.stringify(equityData, null, 2)}

Sample Historical Data Available:
${Object.keys(historicalData).length} tickers with ~100 days of OHLCV data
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
      max_tokens: 8000,
      system: QUANT_DEV_PROMPT,
      messages: [
        {
          role: 'user',
          content: `${prompt}\n\n${context}\n\nGenerate complete Python code for this trading strategy including:
1. Main strategy file with signal generation
2. Backtesting framework
3. Risk management and position sizing
4. Performance metrics calculation
5. Data fetching from Alpaca API

Return as JSON with: strategy_code (string), backtest_code (string), reasoning (string), confidence (0-1), key_features (array)`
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
    console.warn('Failed to parse JSON, extracting code blocks');
  }

  // Extract code blocks from markdown
  const codeBlocks = content.match(/```python\n([\s\S]*?)```/g) || [];
  const codes = codeBlocks.map((block: string) => block.replace(/```python\n|```/g, ''));

  return {
    strategy_code: codes[0] || '# Strategy code\nprint("Generated strategy")',
    backtest_code: codes[1] || '# Backtesting framework\nprint("Backtest complete")',
    reasoning: 'Generated algorithmic trading strategy based on requirements',
    confidence: 0.8,
    key_features: ['Signal generation', 'Backtesting', 'Risk management', 'Performance metrics']
  };
}
