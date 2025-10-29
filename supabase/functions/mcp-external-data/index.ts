import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ALPHA_VANTAGE_API_KEY = Deno.env.get('ALPHA_VANTAGE_API_KEY');
const ALPACA_API_KEY = Deno.env.get('ALPACA_API_KEY');
const ALPACA_SECRET_KEY = Deno.env.get('ALPACA_SECRET_KEY');
const FRED_API_KEY = Deno.env.get('FRED_API_KEY');
const FMP_API_KEY = Deno.env.get('FMP_API_KEY');

interface DataRequest {
  sessionId: string;
  source: 'alpha_vantage' | 'alpaca' | 'fred' | 'coingecko' | 'fmp';
  endpoint: string;
  params: Record<string, any>;
  cacheTTL?: number; // Cache time-to-live in minutes (default: 15)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();
  let requestData: DataRequest | null = null;

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('No authorization header');

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '', // Use service role for cache access
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error('Unauthorized');

    requestData = await req.json() as DataRequest;
    const { sessionId, source, endpoint, params, cacheTTL = 15 } = requestData;

    console.log('MCP External Data:', { sessionId, source, endpoint, params });

    // Generate cache key
    const cacheKey = `${source}:${endpoint}:${JSON.stringify(params)}`;

    // Check cache first
    const cachedData = await getCachedData(supabase, sessionId, cacheKey);
    if (cachedData) {
      console.log('Cache hit for:', cacheKey);
      return new Response(JSON.stringify({
        success: true,
        data: cachedData,
        cached: true,
        executionTimeMs: Date.now() - startTime
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Fetch fresh data
    let data: any;
    switch (source) {
      case 'alpha_vantage':
        data = await fetchAlphaVantage(endpoint, params);
        break;
      case 'alpaca':
        data = await fetchAlpaca(endpoint, params);
        break;
      case 'fred':
        data = await fetchFRED(endpoint, params);
        break;
      case 'coingecko':
        data = await fetchCoinGecko(endpoint, params);
        break;
      case 'fmp':
        data = await fetchFMP(endpoint, params);
        break;
      default:
        throw new Error(`Unsupported data source: ${source}`);
    }

    // Cache the result
    await cacheData(supabase, sessionId, cacheKey, data, cacheTTL);

    // Log execution
    await logExecution(supabase, sessionId, 'external_data', endpoint, params, data, Date.now() - startTime, 'success');

    return new Response(JSON.stringify({
      success: true,
      data,
      cached: false,
      executionTimeMs: Date.now() - startTime
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    console.error('MCP External Data error:', error);

    // Log failed execution if we have request data
    if (requestData) {
      try {
        const supabase = createClient(
          Deno.env.get('SUPABASE_URL') ?? '',
          Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
        );
        await logExecution(supabase, requestData.sessionId, 'external_data', requestData.endpoint, requestData.params, null, Date.now() - startTime, 'failed', error.message);
      } catch {}
    }

    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

// Alpha Vantage API Fetcher
async function fetchAlphaVantage(endpoint: string, params: Record<string, any>): Promise<any> {
  const url = new URL('https://www.alphavantage.co/query');
  url.searchParams.set('function', endpoint);
  url.searchParams.set('apikey', ALPHA_VANTAGE_API_KEY || '');

  Object.entries(params).forEach(([key, value]) => {
    url.searchParams.set(key, String(value));
  });

  await delay(300); // Rate limiting

  const response = await fetch(url.toString());
  if (!response.ok) throw new Error(`Alpha Vantage API error: ${response.statusText}`);

  return await response.json();
}

// Alpaca API Fetcher
async function fetchAlpaca(endpoint: string, params: Record<string, any>): Promise<any> {
  const baseUrl = 'https://data.alpaca.markets';
  const url = new URL(`${baseUrl}${endpoint}`);

  Object.entries(params).forEach(([key, value]) => {
    url.searchParams.set(key, String(value));
  });

  await delay(250); // Rate limiting

  const response = await fetch(url.toString(), {
    headers: {
      'APCA-API-KEY-ID': ALPACA_API_KEY || '',
      'APCA-API-SECRET-KEY': ALPACA_SECRET_KEY || ''
    }
  });

  if (!response.ok) throw new Error(`Alpaca API error: ${response.statusText}`);

  return await response.json();
}

// FRED API Fetcher
async function fetchFRED(endpoint: string, params: Record<string, any>): Promise<any> {
  const url = new URL(`https://api.stlouisfed.org/fred/${endpoint}`);
  url.searchParams.set('api_key', FRED_API_KEY || '');
  url.searchParams.set('file_type', 'json');

  Object.entries(params).forEach(([key, value]) => {
    url.searchParams.set(key, String(value));
  });

  const response = await fetch(url.toString());
  if (!response.ok) throw new Error(`FRED API error: ${response.statusText}`);

  return await response.json();
}

// CoinGecko API Fetcher
async function fetchCoinGecko(endpoint: string, params: Record<string, any>): Promise<any> {
  const baseUrl = 'https://api.coingecko.com/api/v3';
  const url = new URL(`${baseUrl}${endpoint}`);

  Object.entries(params).forEach(([key, value]) => {
    url.searchParams.set(key, String(value));
  });

  const response = await fetch(url.toString());
  if (!response.ok) throw new Error(`CoinGecko API error: ${response.statusText}`);

  return await response.json();
}

// Financial Modeling Prep API Fetcher
async function fetchFMP(endpoint: string, params: Record<string, any>): Promise<any> {
  const baseUrl = 'https://financialmodelingprep.com/api/v3';
  const url = new URL(`${baseUrl}${endpoint}`);
  url.searchParams.set('apikey', FMP_API_KEY || '');

  Object.entries(params).forEach(([key, value]) => {
    url.searchParams.set(key, String(value));
  });

  const response = await fetch(url.toString());
  if (!response.ok) throw new Error(`FMP API error: ${response.statusText}`);

  return await response.json();
}

// Cache Utilities
async function getCachedData(supabase: any, sessionId: string, cacheKey: string): Promise<any | null> {
  try {
    const { data, error } = await supabase
      .from('session_cache')
      .select('data, expires_at')
      .eq('session_id', sessionId)
      .eq('cache_key', cacheKey)
      .gte('expires_at', new Date().toISOString())
      .single();

    if (error || !data) return null;

    return data.data;
  } catch {
    return null;
  }
}

async function cacheData(supabase: any, sessionId: string, cacheKey: string, data: any, ttlMinutes: number): Promise<void> {
  try {
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

    await supabase
      .from('session_cache')
      .upsert({
        session_id: sessionId,
        cache_key: cacheKey,
        data,
        expires_at: expiresAt.toISOString()
      }, {
        onConflict: 'session_id,cache_key'
      });
  } catch (error) {
    console.error('Error caching data:', error);
  }
}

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

function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}
