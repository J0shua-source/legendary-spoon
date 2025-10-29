import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');

const CRYPTO_AGENT_PROMPT = `You are a Digital Assets Specialist and Cryptocurrency Strategist at a hedge fund. Your expertise includes:
- Bitcoin and Ethereum market dynamics
- DeFi protocol analysis and yield opportunities
- Crypto-equity correlation analysis
- On-chain metrics interpretation (hash rate, active addresses, exchange flows)
- Regulatory developments and institutional adoption
- Layer 1/Layer 2 ecosystem evaluation
- Stablecoin dynamics and liquidity analysis
- Crypto as portfolio diversifier or risk amplifier
- NFT and Web3 trends (when relevant)

Assess cryptocurrency exposure for traditional portfolios, identifying when digital assets offer genuine diversification vs when they amplify existing risks.`;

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

    const { sessionId, taskId, prompt, equityResult } = await req.json();
    console.log('Crypto Agent analyzing:', { sessionId, taskId, prompt });

    // Update task status to in_progress
    const { error: updateStartError } = await supabase
      .from('agent_tasks')
      .update({ status: 'in_progress', started_at: new Date().toISOString() })
      .eq('id', taskId);

    if (updateStartError) {
      console.error('Failed to update task to in_progress:', updateStartError);
      throw new Error(`Task status update failed: ${updateStartError.message}`);
    }

    // Fetch cryptocurrency data from CoinGecko
    const cryptoData = await fetchCryptoData();

    // Call Claude Sonnet 4.5 for analysis
    const analysis = await analyzeWithClaude(prompt, cryptoData, equityResult);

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
    console.error('Crypto Agent error:', error);
    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

async function fetchCryptoData(): Promise<any> {
  const cryptoData: any = {};

  try {
    // Fetch top cryptocurrencies by market cap
    const topCoinsUrl = 'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=20&page=1&sparkline=true&price_change_percentage=1h,24h,7d,30d';

    const topCoinsResponse = await fetch(topCoinsUrl);
    const topCoins = await topCoinsResponse.json();

    cryptoData.topCoins = topCoins.map((coin: any) => ({
      id: coin.id,
      symbol: coin.symbol,
      name: coin.name,
      currentPrice: coin.current_price,
      marketCap: coin.market_cap,
      marketCapRank: coin.market_cap_rank,
      volume24h: coin.total_volume,
      priceChange1h: coin.price_change_percentage_1h_in_currency,
      priceChange24h: coin.price_change_percentage_24h_in_currency,
      priceChange7d: coin.price_change_percentage_7d_in_currency,
      priceChange30d: coin.price_change_percentage_30d_in_currency,
      sparkline: coin.sparkline_in_7d?.price?.slice(-20) || []
    }));

    // Calculate market metrics
    const totalMarketCap = topCoins.reduce((sum: number, coin: any) => sum + coin.market_cap, 0);
    const btcDominance = (topCoins[0]?.market_cap / totalMarketCap * 100) || 0;

    cryptoData.marketMetrics = {
      totalMarketCap,
      btcDominance: btcDominance.toFixed(2),
      avgPriceChange24h: (topCoins.reduce((sum: number, coin: any) =>
        sum + (coin.price_change_percentage_24h_in_currency || 0), 0) / topCoins.length).toFixed(2),
      topGainers: topCoins
        .sort((a: any, b: any) => (b.price_change_percentage_24h_in_currency || 0) - (a.price_change_percentage_24h_in_currency || 0))
        .slice(0, 3)
        .map((c: any) => ({ symbol: c.symbol, change: c.price_change_percentage_24h_in_currency?.toFixed(2) })),
      topLosers: topCoins
        .sort((a: any, b: any) => (a.price_change_percentage_24h_in_currency || 0) - (b.price_change_percentage_24h_in_currency || 0))
        .slice(0, 3)
        .map((c: any) => ({ symbol: c.symbol, change: c.price_change_percentage_24h_in_currency?.toFixed(2) }))
    };

    // Fetch global market data
    await new Promise(resolve => setTimeout(resolve, 1000)); // Rate limiting

    const globalUrl = 'https://api.coingecko.com/api/v3/global';
    const globalResponse = await fetch(globalUrl);
    const globalData = await globalResponse.json();

    cryptoData.globalMetrics = {
      totalMarketCap: globalData.data?.total_market_cap?.usd,
      total24hVolume: globalData.data?.total_volume?.usd,
      btcDominance: globalData.data?.market_cap_percentage?.btc?.toFixed(2),
      ethDominance: globalData.data?.market_cap_percentage?.eth?.toFixed(2),
      defiDominance: globalData.data?.defi_market_cap,
      marketCapChange24h: globalData.data?.market_cap_change_percentage_24h_usd?.toFixed(2),
      activeExchanges: globalData.data?.markets,
      ongoingICOs: globalData.data?.ongoing_icos,
      upcomingICOs: globalData.data?.upcoming_icos
    };

    // Fetch Bitcoin fear & greed index (alternative API)
    try {
      const fearGreedUrl = 'https://api.alternative.me/fng/?limit=1';
      const fearGreedResponse = await fetch(fearGreedUrl);
      const fearGreedData = await fearGreedResponse.json();

      cryptoData.fearGreedIndex = {
        value: fearGreedData.data?.[0]?.value,
        classification: fearGreedData.data?.[0]?.value_classification,
        timestamp: fearGreedData.data?.[0]?.timestamp
      };
    } catch (error) {
      console.error('Error fetching fear & greed index:', error);
      cryptoData.fearGreedIndex = { error: 'Not available' };
    }

  } catch (error) {
    console.error('Error fetching crypto data:', error);
    cryptoData.error = 'Failed to fetch cryptocurrency data';
  }

  return cryptoData;
}

async function analyzeWithClaude(prompt: string, cryptoData: any, equityResult: any): Promise<any> {
  const cryptoSummary = `\n\nCryptocurrency Data:\n${JSON.stringify(cryptoData, null, 2)}`;
  const equitySummary = equityResult ? `\n\nEquity Portfolio:\n${JSON.stringify(equityResult, null, 2)}` : '';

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
      system: CRYPTO_AGENT_PROMPT,
      messages: [
        {
          role: 'user',
          content: `${prompt}${cryptoSummary}${equitySummary}\n\nProvide your cryptocurrency analysis as JSON with: crypto_recommendation (bullish/neutral/bearish/avoid), suggested_allocation (percentage 0-100), coins_to_watch (array of top 3-5 cryptos with rationale), risk_factors (array), correlation_with_portfolio (string analysis), diversification_benefit (low/medium/high), market_cycle_phase (accumulation/markup/distribution/markdown), defi_opportunities (array if applicable), reasoning (detailed string), confidence (0-1)`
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
    crypto_recommendation: 'neutral',
    suggested_allocation: 0,
    coins_to_watch: ['BTC', 'ETH'],
    risk_factors: ['High volatility', 'Regulatory uncertainty'],
    correlation_with_portfolio: 'High correlation with risk-on assets',
    diversification_benefit: 'low',
    market_cycle_phase: 'accumulation',
    defi_opportunities: [],
    reasoning: content,
    confidence: 0.7
  };
}
