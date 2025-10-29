import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface CalcRequest {
  sessionId: string;
  calculation: 'sharpe_ratio' | 'var' | 'beta' | 'correlation' | 'volatility' | 'max_drawdown' | 'cagr' | 'sortino_ratio' | 'information_ratio';
  params: Record<string, any>;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('No authorization header');

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error('Unauthorized');

    const request = await req.json() as CalcRequest;
    const { sessionId, calculation, params } = request;

    console.log('MCP Real-Time Calc:', { sessionId, calculation });

    let result: any;

    switch (calculation) {
      case 'sharpe_ratio':
        result = calculateSharpeRatio(params.returns, params.riskFreeRate || 0.02);
        break;
      case 'var':
        result = calculateVaR(params.returns, params.confidenceLevel || 0.95);
        break;
      case 'beta':
        result = calculateBeta(params.assetReturns, params.marketReturns);
        break;
      case 'correlation':
        result = calculateCorrelation(params.series1, params.series2);
        break;
      case 'volatility':
        result = calculateVolatility(params.returns, params.annualize || true);
        break;
      case 'max_drawdown':
        result = calculateMaxDrawdown(params.values);
        break;
      case 'cagr':
        result = calculateCAGR(params.startValue, params.endValue, params.years);
        break;
      case 'sortino_ratio':
        result = calculateSortinoRatio(params.returns, params.targetReturn || 0, params.riskFreeRate || 0.02);
        break;
      case 'information_ratio':
        result = calculateInformationRatio(params.portfolioReturns, params.benchmarkReturns);
        break;
      default:
        throw new Error(`Unsupported calculation: ${calculation}`);
    }

    const executionTime = Date.now() - startTime;

    // Log execution
    await logExecution(supabase, sessionId, 'real_time_calc', calculation, params, result, executionTime, 'success');

    return new Response(JSON.stringify({
      success: true,
      calculation,
      result,
      executionTimeMs: executionTime
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    console.error('MCP Real-Time Calc error:', error);

    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

// Financial Calculation Functions

function calculateSharpeRatio(returns: number[], riskFreeRate: number): number {
  if (!returns || returns.length === 0) return 0;

  const meanReturn = mean(returns);
  const stdDev = standardDeviation(returns);
  const annualizedReturn = meanReturn * 252; // Assuming daily returns
  const annualizedVolatility = stdDev * Math.sqrt(252);

  // Guard against division by zero
  if (annualizedVolatility === 0) return 0;

  return (annualizedReturn - riskFreeRate) / annualizedVolatility;
}

function calculateVaR(returns: number[], confidenceLevel: number): { var: number, cvar: number } {
  if (!returns || returns.length === 0) return { var: 0, cvar: 0 };

  const sortedReturns = [...returns].sort((a, b) => a - b);
  const index = Math.floor((1 - confidenceLevel) * sortedReturns.length);

  // Guard against invalid index
  if (index < 0 || index >= sortedReturns.length) {
    return { var: sortedReturns[0] || 0, cvar: sortedReturns[0] || 0 };
  }

  const varValue = sortedReturns[index];

  // Conditional VaR (CVaR) - average of returns worse than VaR
  const tailReturns = sortedReturns.slice(0, index);
  const cvarValue = tailReturns.length > 0 ? mean(tailReturns) : varValue;

  return { var: varValue, cvar: cvarValue };
}

function calculateBeta(assetReturns: number[], marketReturns: number[]): { beta: number, alpha: number, rSquared: number } {
  if (!assetReturns || assetReturns.length === 0 || !marketReturns || marketReturns.length === 0) {
    return { beta: 0, alpha: 0, rSquared: 0 };
  }

  const covariance = calculateCovariance(assetReturns, marketReturns);
  const marketVariance = variance(marketReturns);

  // Guard against division by zero
  if (marketVariance === 0) {
    return { beta: 0, alpha: mean(assetReturns), rSquared: 0 };
  }

  const beta = covariance / marketVariance;

  const assetMean = mean(assetReturns);
  const marketMean = mean(marketReturns);
  const alpha = assetMean - beta * marketMean;

  const correlation = calculateCorrelation(assetReturns, marketReturns);
  const rSquared = correlation * correlation;

  return { beta, alpha, rSquared };
}

function calculateCorrelation(series1: number[], series2: number[]): number {
  if (!series1 || series1.length === 0 || !series2 || series2.length === 0) return 0;

  const covariance = calculateCovariance(series1, series2);
  const std1 = standardDeviation(series1);
  const std2 = standardDeviation(series2);

  // Guard against division by zero
  if (std1 === 0 || std2 === 0) return 0;

  return covariance / (std1 * std2);
}

function calculateVolatility(returns: number[], annualize: boolean): number {
  if (!returns || returns.length === 0) return 0;

  const stdDev = standardDeviation(returns);
  return annualize ? stdDev * Math.sqrt(252) : stdDev;
}

function calculateMaxDrawdown(values: number[]): { maxDrawdown: number, peakIndex: number, troughIndex: number } {
  if (!values || values.length === 0) {
    return { maxDrawdown: 0, peakIndex: 0, troughIndex: 0 };
  }

  let maxDrawdown = 0;
  let peak = values[0];
  let peakIndex = 0;
  let troughIndex = 0;

  for (let i = 1; i < values.length; i++) {
    if (values[i] > peak) {
      peak = values[i];
      peakIndex = i;
    }

    // Guard against division by zero
    if (peak === 0) continue;

    const drawdown = (peak - values[i]) / peak;
    if (drawdown > maxDrawdown) {
      maxDrawdown = drawdown;
      troughIndex = i;
    }
  }

  return { maxDrawdown, peakIndex, troughIndex };
}

function calculateCAGR(startValue: number, endValue: number, years: number): number {
  // Guard against division by zero and invalid inputs
  if (startValue === 0 || years === 0) return 0;
  if (startValue < 0 || endValue < 0 || years < 0) return 0;

  return Math.pow(endValue / startValue, 1 / years) - 1;
}

function calculateSortinoRatio(returns: number[], targetReturn: number, riskFreeRate: number): number {
  if (!returns || returns.length === 0) return 0;

  const meanReturn = mean(returns);
  const downside = returns.filter(r => r < targetReturn);

  // Guard against no downside returns
  if (downside.length === 0) return 0;

  const downsideDeviation = Math.sqrt(mean(downside.map(r => Math.pow(r - targetReturn, 2))));
  const annualizedReturn = meanReturn * 252;
  const annualizedDownsideDev = downsideDeviation * Math.sqrt(252);

  // Guard against division by zero
  if (annualizedDownsideDev === 0) return 0;

  return (annualizedReturn - riskFreeRate) / annualizedDownsideDev;
}

function calculateInformationRatio(portfolioReturns: number[], benchmarkReturns: number[]): number {
  if (!portfolioReturns || portfolioReturns.length === 0 || !benchmarkReturns || benchmarkReturns.length === 0) {
    return 0;
  }

  if (portfolioReturns.length !== benchmarkReturns.length) {
    return 0;
  }

  const excessReturns = portfolioReturns.map((r, i) => r - benchmarkReturns[i]);
  const meanExcess = mean(excessReturns);
  const trackingError = standardDeviation(excessReturns);

  // Guard against division by zero
  if (trackingError === 0) return 0;

  return (meanExcess * 252) / (trackingError * Math.sqrt(252));
}

// Statistical Helper Functions

function mean(values: number[]): number {
  if (!values || values.length === 0) return 0;
  return values.reduce((sum, val) => sum + val, 0) / values.length;
}

function variance(values: number[]): number {
  if (!values || values.length === 0) return 0;
  const avg = mean(values);
  const squaredDiffs = values.map(val => Math.pow(val - avg, 2));
  return mean(squaredDiffs);
}

function standardDeviation(values: number[]): number {
  if (!values || values.length === 0) return 0;
  return Math.sqrt(variance(values));
}

function calculateCovariance(series1: number[], series2: number[]): number {
  if (!series1 || series1.length === 0 || !series2 || series2.length === 0) return 0;
  if (series1.length !== series2.length) return 0;

  const mean1 = mean(series1);
  const mean2 = mean(series2);
  const products = series1.map((val, i) => (val - mean1) * (series2[i] - mean2));
  return mean(products);
}

// Logging Utility

async function logExecution(
  supabase: any,
  sessionId: string,
  mcpServer: string,
  toolName: string,
  inputParams: any,
  outputResult: any,
  executionTimeMs: number,
  status: string,
  errorMessage?: string
): Promise<void> {
  try {
    await supabase
      .from('mcp_execution_logs')
      .insert({
        session_id: sessionId,
        mcp_server: mcpServer,
        tool_name: toolName,
        input_params: inputParams,
        output_result: outputResult,
        execution_time_ms: executionTimeMs,
        status,
        error_message: errorMessage
      });
  } catch (error) {
    console.error('Error logging execution:', error);
  }
}
