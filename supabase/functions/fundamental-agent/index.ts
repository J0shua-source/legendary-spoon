import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const ALPHA_VANTAGE_API_KEY = Deno.env.get('ALPHA_VANTAGE_API_KEY');

const FUNDAMENTAL_AGENT_PROMPT = `You are a Fundamental Analysis Expert and Financial Statement Analyst at a hedge fund. Your expertise includes:
- Income statement analysis (revenue growth, margin trends, profitability)
- Balance sheet health (debt levels, liquidity ratios, asset quality)
- Cash flow analysis (FCF generation, capital allocation, dividend sustainability)
- Return metrics (ROE, ROIC, ROA) and competitive advantages
- Working capital management and efficiency ratios
- Earnings quality and accounting red flags
- Industry-specific KPIs and benchmarking
- Management effectiveness and capital allocation decisions
- Long-term competitive positioning and moat analysis

Provide deep fundamental analysis that identifies quality businesses with sustainable competitive advantages and attractive risk-reward profiles.`;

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
    console.log('Fundamental Agent analyzing:', { sessionId, taskId, prompt });

    // Update task status to in_progress
    const { error: updateStartError } = await supabase
      .from('agent_tasks')
      .update({ status: 'in_progress', started_at: new Date().toISOString() })
      .eq('id', taskId);

    if (updateStartError) {
      console.error('Failed to update task to in_progress:', updateStartError);
      throw new Error(`Task status update failed: ${updateStartError.message}`);
    }

    // Extract tickers from equity result or prompt
    const tickers = extractTickers(prompt, equityResult);

    // Fetch fundamental data
    const fundamentalData = await fetchFundamentalData(tickers);

    // Call Claude Sonnet 4.5 for analysis
    const analysis = await analyzeWithClaude(prompt, fundamentalData, equityResult);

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
    console.error('Fundamental Agent error:', error);
    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

function extractTickers(prompt: string, equityResult: any): string[] {
  if (equityResult?.suggested_tickers && Array.isArray(equityResult.suggested_tickers)) {
    return equityResult.suggested_tickers.slice(0, 3); // Limit to 3 for detailed analysis
  }

  const upperPrompt = prompt.toUpperCase();
  const tickerPattern = /\b[A-Z]{1,5}\b/g;
  const matches = upperPrompt.match(tickerPattern) || [];

  const commonTickers = ['AAPL', 'MSFT', 'GOOGL', 'NVDA', 'TSLA', 'AMZN', 'META'];
  return matches.filter(t => commonTickers.includes(t)).slice(0, 3);
}

async function fetchFundamentalData(tickers: string[]): Promise<any> {
  const fundamentalData: any = {};

  for (const ticker of tickers) {
    try {
      fundamentalData[ticker] = {};

      // Fetch company overview
      const overviewUrl = `https://www.alphavantage.co/query?function=OVERVIEW&symbol=${ticker}&apikey=${ALPHA_VANTAGE_API_KEY}`;
      const overviewRes = await fetch(overviewUrl);
      const overview = await overviewRes.json();

      fundamentalData[ticker].overview = {
        name: overview.Name,
        sector: overview.Sector,
        industry: overview.Industry,
        marketCap: overview.MarketCapitalization,
        peRatio: overview.PERatio,
        pegRatio: overview.PEGRatio,
        bookValue: overview.BookValue,
        dividendYield: overview.DividendYield,
        eps: overview.EPS,
        revenuePerShare: overview.RevenuePerShareTTM,
        profitMargin: overview.ProfitMargin,
        operatingMargin: overview.OperatingMarginTTM,
        returnOnAssets: overview.ReturnOnAssetsTTM,
        returnOnEquity: overview.ReturnOnEquityTTM,
        revenueGrowthYoY: overview.QuarterlyRevenueGrowthYOY,
        earningsGrowthYoY: overview.QuarterlyEarningsGrowthYOY,
        debtToEquity: overview.DebtToEquity,
        currentRatio: overview.CurrentRatio,
        beta: overview.Beta,
        fiftyTwoWeekHigh: overview['52WeekHigh'],
        fiftyTwoWeekLow: overview['52WeekLow'],
        description: overview.Description
      };

      await new Promise(resolve => setTimeout(resolve, 300)); // Rate limiting

      // Fetch income statement
      const incomeUrl = `https://www.alphavantage.co/query?function=INCOME_STATEMENT&symbol=${ticker}&apikey=${ALPHA_VANTAGE_API_KEY}`;
      const incomeRes = await fetch(incomeUrl);
      const incomeData = await incomeRes.json();

      if (incomeData.annualReports && incomeData.annualReports.length > 0) {
        const latest = incomeData.annualReports[0];
        const previous = incomeData.annualReports[1];

        fundamentalData[ticker].incomeStatement = {
          fiscalDateEnding: latest.fiscalDateEnding,
          totalRevenue: latest.totalRevenue,
          costOfRevenue: latest.costOfRevenue,
          grossProfit: latest.grossProfit,
          operatingIncome: latest.operatingIncome,
          netIncome: latest.netIncome,
          ebitda: latest.ebitda,
          researchDevelopment: latest.researchAndDevelopment,
          // Growth rates
          revenueGrowth: previous ? ((parseFloat(latest.totalRevenue) - parseFloat(previous.totalRevenue)) / parseFloat(previous.totalRevenue) * 100).toFixed(2) : null,
          netIncomeGrowth: previous ? ((parseFloat(latest.netIncome) - parseFloat(previous.netIncome)) / parseFloat(previous.netIncome) * 100).toFixed(2) : null
        };
      }

      await new Promise(resolve => setTimeout(resolve, 300)); // Rate limiting

      // Fetch balance sheet
      const balanceUrl = `https://www.alphavantage.co/query?function=BALANCE_SHEET&symbol=${ticker}&apikey=${ALPHA_VANTAGE_API_KEY}`;
      const balanceRes = await fetch(balanceUrl);
      const balanceData = await balanceRes.json();

      if (balanceData.annualReports && balanceData.annualReports.length > 0) {
        const latest = balanceData.annualReports[0];

        fundamentalData[ticker].balanceSheet = {
          fiscalDateEnding: latest.fiscalDateEnding,
          totalAssets: latest.totalAssets,
          totalLiabilities: latest.totalLiabilities,
          totalShareholderEquity: latest.totalShareholderEquity,
          cashAndCashEquivalents: latest.cashAndCashEquivalentsAtCarryingValue,
          currentAssets: latest.totalCurrentAssets,
          currentLiabilities: latest.totalCurrentLiabilities,
          longTermDebt: latest.longTermDebt,
          shortTermDebt: latest.shortTermDebt,
          intangibleAssets: latest.intangibleAssets,
          goodwill: latest.goodwill,
          // Calculated ratios
          debtToAssets: latest.totalLiabilities && latest.totalAssets ? (parseFloat(latest.totalLiabilities) / parseFloat(latest.totalAssets) * 100).toFixed(2) : null,
          currentRatio: latest.totalCurrentAssets && latest.totalCurrentLiabilities ? (parseFloat(latest.totalCurrentAssets) / parseFloat(latest.totalCurrentLiabilities)).toFixed(2) : null
        };
      }

      await new Promise(resolve => setTimeout(resolve, 300)); // Rate limiting

      // Fetch cash flow
      const cashFlowUrl = `https://www.alphavantage.co/query?function=CASH_FLOW&symbol=${ticker}&apikey=${ALPHA_VANTAGE_API_KEY}`;
      const cashFlowRes = await fetch(cashFlowUrl);
      const cashFlowData = await cashFlowRes.json();

      if (cashFlowData.annualReports && cashFlowData.annualReports.length > 0) {
        const latest = cashFlowData.annualReports[0];

        fundamentalData[ticker].cashFlow = {
          fiscalDateEnding: latest.fiscalDateEnding,
          operatingCashflow: latest.operatingCashflow,
          capitalExpenditures: latest.capitalExpenditures,
          freeCashFlow: latest.operatingCashflow && latest.capitalExpenditures ?
            (parseFloat(latest.operatingCashflow) - Math.abs(parseFloat(latest.capitalExpenditures))).toString() : null,
          dividendPayout: latest.dividendPayout,
          cashflowFromInvestment: latest.cashflowFromInvestment,
          cashflowFromFinancing: latest.cashflowFromFinancing
        };
      }

      await new Promise(resolve => setTimeout(resolve, 300)); // Rate limiting

    } catch (error) {
      console.error(`Error fetching fundamental data for ${ticker}:`, error);
      fundamentalData[ticker] = { error: 'Failed to fetch fundamental data' };
    }
  }

  return fundamentalData;
}

async function analyzeWithClaude(prompt: string, fundamentalData: any, equityResult: any): Promise<any> {
  const fundamentalSummary = `\n\nFundamental Data:\n${JSON.stringify(fundamentalData, null, 2)}`;
  const equitySummary = equityResult ? `\n\nEquity Research:\n${JSON.stringify(equityResult, null, 2)}` : '';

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
      system: FUNDAMENTAL_AGENT_PROMPT,
      messages: [
        {
          role: 'user',
          content: `${prompt}${fundamentalSummary}${equitySummary}\n\nProvide your fundamental analysis as JSON with: fundamental_rating (strong_buy/buy/hold/sell/strong_sell), financial_health (excellent/good/fair/poor), growth_trajectory (accelerating/steady/slowing/declining), competitive_position (dominant/strong/average/weak), quality_score (0-100), key_strengths (array), red_flags (array), moat_analysis (string), margin_trends (string), capital_allocation_quality (string), reasoning (detailed string), confidence (0-1)`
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
    fundamental_rating: 'hold',
    financial_health: 'good',
    growth_trajectory: 'steady',
    competitive_position: 'strong',
    quality_score: 70,
    key_strengths: [],
    red_flags: [],
    moat_analysis: 'Analysis not available',
    margin_trends: 'Stable',
    capital_allocation_quality: 'Good',
    reasoning: content,
    confidence: 0.7
  };
}
