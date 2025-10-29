import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const FMP_API_KEY = Deno.env.get('FMP_API_KEY');
const ALPHA_VANTAGE_API_KEY = Deno.env.get('ALPHA_VANTAGE_API_KEY');

const VALUATION_AGENT_PROMPT = `You are a Valuation Specialist and Equity Analyst at a hedge fund. Your expertise includes:
- Relative valuation (P/E, P/B, P/S, EV/EBITDA, PEG ratios)
- Discounted cash flow (DCF) modeling and intrinsic value estimation
- Comparable company analysis and peer benchmarking
- Sum-of-the-parts (SOTP) valuation for conglomerates
- Analyst rating interpretation and consensus analysis
- Price target methodology and revision trends
- Value vs growth framework assessment
- Margin of safety calculation and risk-adjusted returns
- Catalyst identification for valuation re-rating

Determine if stocks are overvalued, fairly valued, or undervalued relative to fundamentals, peers, and market conditions. Identify compelling risk-reward opportunities.`;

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

    const { sessionId, taskId, prompt, equityResult, fundamentalResult } = await req.json();
    console.log('Valuation Agent analyzing:', { sessionId, taskId, prompt });

    // Update task status to in_progress
    const { error: updateStartError } = await supabase
      .from('agent_tasks')
      .update({ status: 'in_progress', started_at: new Date().toISOString() })
      .eq('id', taskId);

    if (updateStartError) {
      console.error('Failed to update task to in_progress:', updateStartError);
      throw new Error(`Task status update failed: ${updateStartError.message}`);
    }

    // Extract tickers
    const tickers = extractTickers(prompt, equityResult);

    // Fetch valuation data
    const valuationData = await fetchValuationData(tickers);

    // Call Claude Sonnet 4.5 for analysis
    const analysis = await analyzeWithClaude(prompt, valuationData, equityResult, fundamentalResult);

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
    console.error('Valuation Agent error:', error);
    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

function extractTickers(prompt: string, equityResult: any): string[] {
  if (equityResult?.suggested_tickers && Array.isArray(equityResult.suggested_tickers)) {
    return equityResult.suggested_tickers.slice(0, 3);
  }

  const upperPrompt = prompt.toUpperCase();
  const tickerPattern = /\b[A-Z]{1,5}\b/g;
  const matches = upperPrompt.match(tickerPattern) || [];

  const commonTickers = ['AAPL', 'MSFT', 'GOOGL', 'NVDA', 'TSLA', 'AMZN', 'META'];
  return matches.filter(t => commonTickers.includes(t)).slice(0, 3);
}

async function fetchValuationData(tickers: string[]): Promise<any> {
  const valuationData: any = {};

  for (const ticker of tickers) {
    try {
      valuationData[ticker] = {};

      // Fetch ratios from FMP
      const ratiosUrl = `https://financialmodelingprep.com/api/v3/ratios/${ticker}?limit=5&apikey=${FMP_API_KEY}`;
      const ratiosRes = await fetch(ratiosUrl);
      const ratios = await ratiosRes.json();

      if (ratios && ratios.length > 0) {
        const latest = ratios[0];
        valuationData[ticker].ratios = {
          peRatio: latest.priceEarningsRatio,
          pegRatio: latest.priceEarningsToGrowthRatio,
          pbRatio: latest.priceToBookRatio,
          psRatio: latest.priceToSalesRatio,
          evToEbitda: latest.enterpriseValueOverEBITDA,
          debtToEquity: latest.debtEquityRatio,
          currentRatio: latest.currentRatio,
          quickRatio: latest.quickRatio,
          roe: latest.returnOnEquity,
          roa: latest.returnOnAssets,
          roic: latest.returnOnCapitalEmployed
        };
      }

      await new Promise(resolve => setTimeout(resolve, 250));

      // Fetch analyst ratings from FMP
      const ratingsUrl = `https://financialmodelingprep.com/api/v3/rating/${ticker}?apikey=${FMP_API_KEY}`;
      const ratingsRes = await fetch(ratingsUrl);
      const ratings = await ratingsRes.json();

      if (ratings && ratings.length > 0) {
        valuationData[ticker].analystRatings = {
          rating: ratings[0].rating,
          score: ratings[0].ratingScore,
          recommendation: ratings[0].ratingRecommendation,
          detailedRating: {
            dcfScore: ratings[0].ratingDetailsDCFScore,
            roeScore: ratings[0].ratingDetailsROEScore,
            roaScore: ratings[0].ratingDetailsROAScore,
            deScore: ratings[0].ratingDetailsDEScore,
            peScore: ratings[0].ratingDetailsPEScore,
            pbScore: ratings[0].ratingDetailsPBScore
          }
        };
      }

      await new Promise(resolve => setTimeout(resolve, 250));

      // Fetch price target consensus from FMP
      const targetUrl = `https://financialmodelingprep.com/api/v4/price-target-consensus?symbol=${ticker}&apikey=${FMP_API_KEY}`;
      const targetRes = await fetch(targetUrl);
      const targets = await targetRes.json();

      if (targets && targets.length > 0) {
        valuationData[ticker].priceTarget = {
          targetHigh: targets[0].targetHigh,
          targetLow: targets[0].targetLow,
          targetConsensus: targets[0].targetConsensus,
          targetMedian: targets[0].targetMedian,
          analystCount: targets[0].numberOfAnalysts
        };
      }

      await new Promise(resolve => setTimeout(resolve, 250));

      // Fetch DCF from FMP
      const dcfUrl = `https://financialmodelingprep.com/api/v3/discounted-cash-flow/${ticker}?apikey=${FMP_API_KEY}`;
      const dcfRes = await fetch(dcfUrl);
      const dcf = await dcfRes.json();

      if (dcf && dcf.length > 0 && dcf[0]) {
        valuationData[ticker].dcf = {
          intrinsicValue: dcf[0].dcf || null,
          currentPrice: dcf[0]['Stock Price'] || null,
          date: dcf[0].date || null
        };

        // Calculate upside/downside with proper null checks
        const intrinsic = dcf[0].dcf;
        const stockPrice = dcf[0]['Stock Price'];
        if (intrinsic && stockPrice && stockPrice !== 0) {
          const upside = ((intrinsic - stockPrice) / stockPrice * 100).toFixed(2);
          valuationData[ticker].dcf.upsidePotential = upside;
        }
      }

      await new Promise(resolve => setTimeout(resolve, 250));

      // Get current quote from Alpha Vantage for comparison
      const quoteUrl = `https://www.alphavantage.co/query?function=GLOBAL_QUOTE&symbol=${ticker}&apikey=${ALPHA_VANTAGE_API_KEY}`;
      const quoteRes = await fetch(quoteUrl);
      const quoteData = await quoteRes.json();

      if (quoteData['Global Quote']) {
        valuationData[ticker].currentPrice = {
          price: quoteData['Global Quote']['05. price'],
          change: quoteData['Global Quote']['09. change'],
          changePercent: quoteData['Global Quote']['10. change percent']
        };
      }

      await new Promise(resolve => setTimeout(resolve, 300));

    } catch (error) {
      console.error(`Error fetching valuation data for ${ticker}:`, error);
      valuationData[ticker] = { error: 'Failed to fetch valuation data' };
    }
  }

  return valuationData;
}

async function analyzeWithClaude(prompt: string, valuationData: any, equityResult: any, fundamentalResult: any): Promise<any> {
  const valuationSummary = `\n\nValuation Data:\n${JSON.stringify(valuationData, null, 2)}`;
  const equitySummary = equityResult ? `\n\nEquity Research:\n${JSON.stringify(equityResult, null, 2)}` : '';
  const fundamentalSummary = fundamentalResult ? `\n\nFundamental Analysis:\n${JSON.stringify(fundamentalResult, null, 2)}` : '';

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
      system: VALUATION_AGENT_PROMPT,
      messages: [
        {
          role: 'user',
          content: `${prompt}${valuationSummary}${equitySummary}${fundamentalSummary}\n\nProvide your valuation analysis as JSON with: valuation_rating (significantly_undervalued/undervalued/fairly_valued/overvalued/significantly_overvalued), fair_value_estimate (number), upside_potential (percentage), margin_of_safety (percentage), valuation_metrics (object with key ratios analysis), peer_comparison (string), analyst_consensus (summary of analyst ratings), price_target_analysis (string), catalysts_for_rerating (array), risks_to_valuation (array), reasoning (detailed string), confidence (0-1)`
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
    valuation_rating: 'fairly_valued',
    fair_value_estimate: 0,
    upside_potential: 0,
    margin_of_safety: 0,
    valuation_metrics: {},
    peer_comparison: 'Analysis not available',
    analyst_consensus: 'Mixed ratings',
    price_target_analysis: 'Target not available',
    catalysts_for_rerating: [],
    risks_to_valuation: [],
    reasoning: content,
    confidence: 0.7
  };
}
