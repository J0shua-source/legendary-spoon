# Phase 4 Code Review - Errors Found

## Critical Errors

### 1. **Double Request Body Read in MCP External Data Server**
**File**: `supabase/functions/mcp-external-data/index.ts`
**Lines**: 42, 106
**Severity**: CRITICAL - Will cause runtime error

**Problem**:
The request body is read twice - once at line 42 and again at line 106 in the error handler:
```typescript
// Line 42
const request = await req.json() as DataRequest;

// Line 106 (in catch block)
const request = await req.json() as DataRequest; // ERROR: Body already consumed!
```

HTTP request bodies can only be read once. The second attempt will throw an error.

**Fix**:
Move the request parsing outside the try block and store it in a variable accessible to the catch block:

```typescript
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();
  let requestData: DataRequest | null = null;

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) throw new Error('No authorization header');

    requestData = await req.json() as DataRequest;
    const { sessionId, source, endpoint, params, cacheTTL = 15 } = requestData;

    // ... rest of code
  } catch (error: any) {
    console.error('MCP External Data error:', error);

    // Log failed execution using stored requestData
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
```

---

## Warnings & Potential Issues

### 2. **Missing Error Handling for Agent Task Update Failures**
**Files**: All agent files (macro-agent, sentiment-agent, crypto-agent, fundamental-agent, valuation-agent)
**Severity**: MEDIUM

**Problem**:
Agents update task status to 'in_progress' immediately but don't handle failures gracefully:
```typescript
// This could fail but isn't wrapped in try-catch
await supabase
  .from('agent_tasks')
  .update({ status: 'in_progress', started_at: new Date().toISOString() })
  .eq('id', taskId);
```

If this update fails (e.g., network issue, database constraint), the agent continues execution but the task remains in 'pending' status in the database.

**Recommendation**:
Check for errors after the update:
```typescript
const { error: updateError } = await supabase
  .from('agent_tasks')
  .update({ status: 'in_progress', started_at: new Date().toISOString() })
  .eq('id', taskId);

if (updateError) {
  console.error('Failed to update task status:', updateError);
  throw new Error('Database update failed');
}
```

---

### 3. **API Rate Limiting May Not Be Sufficient**
**Files**: macro-agent, fundamental-agent, valuation-agent
**Severity**: LOW

**Problem**:
Several agents make multiple sequential API calls with fixed delays (100-300ms), but don't account for API response time. This could lead to exceeding rate limits under certain conditions.

Example from macro-agent:
```typescript
for (const indicator of indicators) {
  try {
    const url = `...`;
    const response = await fetch(url);
    // ... process response

    // Rate limiting
    await new Promise(resolve => setTimeout(resolve, 100)); // Only 100ms delay
  } catch (error) {
    // ...
  }
}
```

8 indicators × 100ms = 800ms of artificial delays, but if each fetch takes 500ms, total time is 4.8 seconds for 8 calls, which is fine. However, Alpha Vantage limits to 5 calls/minute (free tier), so 8 calls in 4.8 seconds would violate the limit.

**Recommendation**:
Increase delays or implement exponential backoff. For FRED API (used by macro agent), there's no strict rate limit, so 100ms is fine. For Alpha Vantage (used by fundamental and valuation agents), increase to 12 seconds between calls (5 calls/min = 60s/5 = 12s).

---

### 4. **Sentiment Agent Relies on equityResult but Doesn't Validate It**
**File**: `supabase/functions/sentiment-agent/index.ts`
**Line**: 41
**Severity**: LOW

**Problem**:
```typescript
const { sessionId, taskId, prompt, equityResult } = await req.json();
```

The `equityResult` is used to extract tickers but isn't validated. If equity agent failed or returned malformed data, this could cause issues.

**Current Mitigation**:
The `extractTickers()` function has fallbacks:
```typescript
function extractTickers(prompt: string, equityResult: any): string[] {
  if (equityResult?.suggested_tickers && Array.isArray(equityResult.suggested_tickers)) {
    return equityResult.suggested_tickers.slice(0, 5);
  }
  // Fallback to prompt parsing
  // ...
}
```

This is acceptable defensive coding. No action needed.

---

### 5. **Crypto Agent Uses Alternative.me API Without Error Handling**
**File**: `supabase/functions/crypto-agent/index.ts`
**Lines**: 131-140
**Severity**: LOW

**Problem**:
The fear & greed index fetch is wrapped in try-catch, but failures are silently logged:
```typescript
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
```

This is fine - graceful degradation. The agent can still provide analysis without the fear & greed index. No action needed.

---

### 6. **MCP Real-Time Calc: Division by Zero Potential**
**File**: `supabase/functions/mcp-real-time-calc/index.ts`
**Lines**: 106, 135, 174
**Severity**: LOW

**Problem**:
Several calculations could divide by zero:
```typescript
function calculateSharpeRatio(returns: number[], riskFreeRate: number): number {
  const meanReturn = mean(returns);
  const stdDev = standardDeviation(returns);
  const annualizedReturn = meanReturn * 252;
  const annualizedVolatility = stdDev * Math.sqrt(252);
  return (annualizedReturn - riskFreeRate) / annualizedVolatility; // Could divide by 0!
}
```

If `stdDev` is 0 (all returns are identical), this returns `Infinity`.

**Recommendation**:
Add guards:
```typescript
if (annualizedVolatility === 0) return 0; // or return NaN, or throw error
return (annualizedReturn - riskFreeRate) / annualizedVolatility;
```

Similar issue in `calculateBeta`, `calculateInformationRatio`, `calculateCorrelation`, and `calculateSortinoRatio`.

---

### 7. **Valuation Agent Uses Both FMP and Alpha Vantage but Doesn't Coordinate Caching**
**File**: `supabase/functions/valuation-agent/index.ts`
**Severity**: LOW

**Problem**:
The valuation agent fetches from multiple sources (FMP for ratios, Alpha Vantage for quote) but doesn't use the MCP External Data server for caching. This means redundant API calls if multiple agents need the same data.

**Current Approach**:
Direct API calls with rate limiting:
```typescript
const ratiosUrl = `https://financialmodelingprep.com/api/v3/ratios/${ticker}?limit=5&apikey=${FMP_API_KEY}`;
const ratiosRes = await fetch(ratiosUrl);
```

**Recommendation**:
Refactor to use MCP External Data server:
```typescript
const { data: ratios } = await supabase.functions.invoke('mcp-external-data', {
  body: {
    sessionId,
    source: 'fmp',
    endpoint: `/ratios/${ticker}`,
    params: { limit: 5 },
    cacheTTL: 15
  }
});
```

This enables session-level caching. However, this requires the agents to know about MCP servers, which adds complexity. Current approach is acceptable for MVP.

---

## SQL Schema Issues

### 8. **Missing Unique Constraint on session_cache**
**File**: `supabase/migrations/20251028_phase4_agents_rag_mcp.sql`
**Line**: 61-68
**Severity**: MEDIUM

**Problem**:
The `session_cache` table doesn't have a unique constraint on `(session_id, cache_key)`, which could allow duplicate cache entries:
```sql
CREATE TABLE public.session_cache (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES public.agent_sessions ON DELETE CASCADE,
  cache_key TEXT NOT NULL,
  -- Missing: UNIQUE(session_id, cache_key)
  data JSONB NOT NULL,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
```

The MCP External Data server uses `upsert` with `onConflict: 'session_id,cache_key'`, which will fail because there's no unique constraint:
```typescript
await supabase
  .from('session_cache')
  .upsert({
    session_id: sessionId,
    cache_key: cacheKey,
    data,
    expires_at: expiresAt.toISOString()
  }, {
    onConflict: 'session_id,cache_key' // ERROR: No unique constraint exists!
  });
```

**Fix**:
Add to migration:
```sql
-- After CREATE TABLE public.session_cache
ALTER TABLE public.session_cache
ADD CONSTRAINT session_cache_unique_key UNIQUE (session_id, cache_key);
```

Or update the index creation section:
```sql
CREATE UNIQUE INDEX idx_session_cache_unique_key ON public.session_cache(session_id, cache_key);
```

---

## Documentation Issues

### 9. **Changes.md References "create session cache table" as Pending**
**File**: `/Changes.md`
**Line**: Multiple references
**Severity**: TRIVIAL

**Problem**:
The documentation says session cache creation is pending:
> 12. [pending] Create session cache table and caching utilities

But it's actually complete (in the migration file).

**Fix**:
Update Changes.md to reflect actual status.

---

## Summary

**Critical Errors**: 1
- MCP External Data: Double request body read

**High Priority**: 1
- Missing unique constraint on session_cache

**Medium Priority**: 1
- Missing error handling for task updates

**Low Priority**: 4
- API rate limiting concerns
- Division by zero in calculations
- No MCP server usage in agents (optimization opportunity)
- Sentiment agent validation (acceptable as-is)

**Total Issues**: 7 (1 critical, 1 high, 1 medium, 4 low)

---

## Recommendation

**Before deployment:**
1. Fix critical error #1 (double request body read)
2. Fix high priority error #8 (add unique constraint to session_cache)

**After deployment:**
3. Monitor API rate limits and adjust delays if needed
4. Add division-by-zero guards to MCP calculations
5. Add error checking to task status updates

**Future enhancements:**
6. Refactor agents to use MCP External Data server for caching
7. Implement exponential backoff for API retries
