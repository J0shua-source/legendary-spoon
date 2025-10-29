import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const ALPHA_VANTAGE_API_KEY = Deno.env.get('ALPHA_VANTAGE_API_KEY');
const ALPACA_API_KEY = Deno.env.get('ALPACA_API_KEY');
const ALPACA_SECRET_KEY = Deno.env.get('ALPACA_SECRET_KEY');

const EQUITY_RESEARCH_PROMPT = `You are a Senior Equity Research Analyst at a hedge fund. Your expertise includes:
- Fundamental analysis (P/E ratios, revenue growth, margins, cash flow)
- Technical analysis (support/resistance, trends, momentum indicators)
- Sector rotation and market dynamics
- Company competitive positioning
- Growth vs value analysis

Provide detailed buy/sell/hold recommendations with clear reasoning backed by data.`;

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
    console.log('Equity Research Agent analyzing:', { sessionId, taskId, prompt });

    // Update task status to in_progress
    const { error: updateStartError } = await supabase
      .from('agent_tasks')
      .update({ status: 'in_progress', started_at: new Date().toISOString() })
      .eq('id', taskId);

    if (updateStartError) {
      console.error('Failed to update task to in_progress:', updateStartError);
      throw new Error(`Task status update failed: ${updateStartError.message}`);
    }

    // Extract tickers from prompt or get market overview
    const tickers = extractTickers(prompt);
    let marketData = {};

    if (tickers.length > 0) {
      console.log('Fetching data for tickers:', tickers);
      marketData = await fetchMarketData(tickers.slice(0, 5)); // Limit to 5 tickers
    }

    // Call Claude Sonnet 4.5 for analysis
    const analysis = await analyzeWithClaude(prompt, marketData);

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
    console.error('Equity Research Agent error:', error);
    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

function extractTickers(prompt: string): string[] {
  const upperPrompt = prompt.toUpperCase();
  const tickerPattern = /\b[A-Z]{1,5}\b/g;
  const matches = upperPrompt.match(tickerPattern) || [];
  
  // Common stock tickers for AI, tech, renewable energy
  const commonTickers = ['AAPL', 'MSFT', 'GOOGL', 'NVDA', 'TSLA', 'AMZN', 'META', 'ENPH', 'SEDG', 'FSLR'];
  
  const promptLower = prompt.toLowerCase();
  const relevantTickers: string[] = [];
  
  if (promptLower.includes('ai') || promptLower.includes('artificial intelligence')) {
    relevantTickers.push('NVDA', 'MSFT', 'GOOGL');
  }
  if (promptLower.includes('renewable') || promptLower.includes('solar') || promptLower.includes('energy')) {
    relevantTickers.push('ENPH', 'SEDG', 'FSLR');
  }
  if (promptLower.includes('tech')) {
    relevantTickers.push('AAPL', 'MSFT', 'GOOGL', 'META');
  }
  
  return [...new Set([...matches.filter(t => commonTickers.includes(t)), ...relevantTickers])];
}

async function fetchMarketData(tickers: string[]): Promise<any> {
  const marketData: any = {};

  for (const ticker of tickers) {
    try {
      // Fetch from Alpha Vantage (fundamentals and quote)
      const quoteUrl = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${ticker}&apikey=${ALPHA_VANTAGE_API_KEY}`;
      const quoteRes = await fetch(quoteUrl);
      const quoteData = await quoteRes.json();

      // Fetch from Alpaca (latest trade)
      const alpacaUrl = `https://data.alpaca.markets/v2/stocks/${ticker}/trades/latest`;
      const alpacaRes = await fetch(alpacaUrl, {
        headers: {
          'APCA-API-KEY-ID': ALPACA_API_KEY!,
          'APCA-API-SECRET-KEY': ALPACA_SECRET_KEY!
        }
      });
      const alpacaData = await alpacaRes.json();

      marketData[ticker] = {
        quote: quoteData['Global Quote'] || {},
        latestTrade: alpacaData.trade || {},
        timestamp: new Date().toISOString()
      };

      // Rate limiting
      await new Promise(resolve => setTimeout(resolve, 250));
    } catch (error) {
      console.error(`Error fetching data for ${ticker}:`, error);
      marketData[ticker] = { error: 'Failed to fetch data' };
    }
  }

  return marketData;
}

async function analyzeWithClaude(prompt: string, marketData: any): Promise<any> {
  const marketDataSummary = Object.keys(marketData).length > 0
    ? `\n\nMarket Data:\n${JSON.stringify(marketData, null, 2)}`
    : '';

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
      system: EQUITY_RESEARCH_PROMPT,
      messages: [
        {
          role: 'user',
          content: `${prompt}${marketDataSummary}\n\nProvide your equity research analysis as JSON with: recommendation (buy/sell/hold/avoid), reasoning (detailed), confidence (0-1), suggested_tickers (array), key_metrics (object), risks (array)`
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
    recommendation: 'hold',
    reasoning: content,
    confidence: 0.7,
    suggested_tickers: Object.keys(marketData),
    key_metrics: {},
    risks: []
  };
}
