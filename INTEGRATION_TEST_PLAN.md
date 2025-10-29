# Integration Test Plan - Phase 4

## Test Objectives
Verify end-to-end functionality of 4-stage parallel agent execution with all 13 agents working correctly.

## Pre-Test Setup

### 1. Environment Configuration
- Copy .env.example to .env
- Add all required API keys
- Ensure FMP_API_KEY (not FMP_API) is set
- Run database migration: `supabase/migrations/20251028_phase4_agents_rag_mcp.sql`

### 2. Deployment
```bash
# Deploy all functions
supabase functions deploy

# Verify deployment
supabase functions list
```

### 3. Database Verification
```sql
-- Check agent_tasks table has new agent types
SELECT DISTINCT agent_type FROM agent_tasks;

-- Verify session_cache unique constraint
\d session_cache
```

## Test Scenarios

### Test 1: Portfolios Mode - Full Workflow
**Objective**: Verify all stages execute in parallel and produce results

**Input**:
```json
{
  "mode": "portfolios",
  "prompt": "Create a balanced portfolio with tech stocks for long-term growth"
}
```

**Expected Results**:
- Session status transitions: initializing → researching → analyzing → finalizing → completed
- Agents activated: equity, macro, sentiment, fundamental, valuation, quant_research, risk_mgmt, portfolio_manager
- Execution time: 60-100 seconds
- Stage 1 (5 agents) completes in 25-35s
- Stage 2 (2 agents) completes in 15-25s
- Stage 3 (1 agent) completes in 10-15s
- Stage 4 (1 agent) completes in 10-25s
- Portfolio output inserted into `portfolio_outputs`

**Validation**:
```sql
SELECT status, completed_at - created_at as duration
FROM agent_sessions WHERE id = 'session_id';

SELECT agent_type, status, confidence_score
FROM agent_tasks WHERE session_id = 'session_id'
ORDER BY created_at;
```

### Test 2: Algorithms Mode - Crypto Keywords
**Objective**: Verify keyword-triggered agent activation

**Input**:
```json
{
  "mode": "algorithms",
  "prompt": "Build a bitcoin momentum trading algorithm"
}
```

**Expected Results**:
- Crypto agent activated (keyword: "bitcoin")
- Agents: equity, macro, sentiment, crypto, quant_dev, risk_mgmt, portfolio_manager
- Execution time: 50-90 seconds
- Strategy output inserted into `strategy_outputs` with code files

**Validation**:
```sql
SELECT COUNT(*) FROM agent_tasks
WHERE session_id = 'session_id' AND agent_type = 'crypto';

SELECT code_files FROM strategy_outputs WHERE session_id = 'session_id';
```

### Test 3: Agent Failure Handling
**Objective**: Verify system continues with one agent failure

**Test Steps**:
1. Temporarily invalidate FRED_API_KEY
2. Submit request with macro-dependent prompt
3. Verify macro agent fails gracefully
4. Verify other agents complete successfully

**Expected Results**:
- Macro agent status: 'failed'
- Error message logged in agent_tasks
- Other agents complete normally
- Session completes with partial results

**Validation**:
```sql
SELECT agent_type, status, error_message
FROM agent_tasks WHERE session_id = 'session_id';
```

### Test 4: Real-Time Progress Tracking
**Objective**: Verify frontend receives live updates

**Test Steps**:
1. Open AgentDashboard page
2. Submit new request
3. Observe progress bar and agent cards update

**Expected Results**:
- LoadingProgress shows: 5% → 35% → 70% → 90% → 100%
- Stage messages update correctly
- Agent completion counter increments
- AgentDashboard shows real-time task status changes

### Test 5: Parallel Execution Performance
**Objective**: Verify parallel execution reduces time

**Test Method**:
```bash
# Time single session
time curl -X POST https://.../orchestrate-agents \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"mode":"portfolios","prompt":"test"}'
```

**Expected Results**:
- Total time: 60-100 seconds
- Database logs show agents started simultaneously per stage
- No sequential bottlenecks

**Validation**:
```sql
-- Check Stage 1 agents started within 1 second
SELECT agent_type, started_at
FROM agent_tasks
WHERE session_id = 'session_id'
  AND agent_type IN ('equity', 'macro', 'sentiment', 'crypto', 'fundamental')
ORDER BY started_at;
```

### Test 6: MCP Calculation Server
**Objective**: Verify financial calculations handle edge cases

**Test Inputs**:
```json
{
  "calculation": "sharpe_ratio",
  "params": {"returns": [], "riskFreeRate": 0.02}
}
```

**Expected**: Returns 0 (not Infinity or NaN)

**Test Inputs**:
```json
{
  "calculation": "cagr",
  "params": {"startValue": 0, "endValue": 1000, "years": 5}
}
```

**Expected**: Returns 0 (division by zero guard)

### Test 7: Database Error Resilience
**Objective**: Verify error logging when DB operations fail

**Test Method**:
Simulate connection error during status update

**Expected**:
- Error logged to console
- Execution continues
- Agent returns result even if status update fails

## Performance Benchmarks

### Acceptable Ranges
| Metric | Target | Acceptable | Fail |
|--------|--------|------------|------|
| Total execution | 60-100s | <120s | >120s |
| Stage 1 (5 agents) | 25-35s | <45s | >45s |
| Stage 2 (4 agents) | 15-25s | <35s | >35s |
| Stage 3 (3 agents) | 10-15s | <25s | >25s |
| Stage 4 (1 agent) | 10-25s | <35s | >35s |

### Load Testing
```bash
# Run 5 concurrent sessions
for i in {1..5}; do
  ./test-orchestrator.sh &
done
wait
```

**Expected**: All sessions complete successfully without timeouts

## Error Scenarios

### 1. Invalid API Key
- System: Graceful failure with error message
- Agent status: 'failed' with error_message populated
- Session continues with remaining agents

### 2. Rate Limit Exceeded
- Alpha Vantage 429 error handled
- Agent retries or logs error
- Does not crash entire workflow

### 3. Timeout (>25s function limit)
- Long-running agents fail gracefully
- Partial results returned
- Error logged for investigation

### 4. Missing Environment Variable
- Function logs clear error message
- Agent fails immediately
- Session continues with other agents

## Post-Test Verification

### Database State
```sql
-- All sessions should complete
SELECT COUNT(*) FROM agent_sessions WHERE status = 'completed';

-- No stuck tasks
SELECT COUNT(*) FROM agent_tasks WHERE status = 'in_progress'
  AND created_at < NOW() - INTERVAL '10 minutes';

-- Check error rate
SELECT
  SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END)::FLOAT /
  COUNT(*)::FLOAT * 100 as error_rate_percent
FROM agent_tasks;
```

### Expected Error Rate
- < 5% agent failures in normal conditions
- < 10% with intentional API key errors
- 0% critical system failures

## Test Checklist

- [ ] All API keys configured
- [ ] Database migration applied
- [ ] All functions deployed
- [ ] Test 1: Portfolios mode completes successfully
- [ ] Test 2: Algorithms mode with crypto keyword
- [ ] Test 3: Graceful failure handling verified
- [ ] Test 4: Real-time UI updates working
- [ ] Test 5: Parallel execution timing confirmed
- [ ] Test 6: Edge case calculations correct
- [ ] Test 7: Error logging verified
- [ ] Performance benchmarks met
- [ ] Load testing passed
- [ ] Database state clean

## Known Issues

### Critical
None remaining after fixes applied

### Medium
- Rate limiting may cause timeouts with multiple tickers
- Solution: Monitor Alpha Vantage usage, upgrade to premium

### Low
- Calculation functions return 0 for edge cases (by design)
- Sentiment agent logs informational only (not errors)

## Sign-Off

**Tested By**: _______________
**Date**: _______________
**Version**: Phase 4 Final
**Status**: ☐ PASS ☐ FAIL ☐ CONDITIONAL PASS

**Notes**:
