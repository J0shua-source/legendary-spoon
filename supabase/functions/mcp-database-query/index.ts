import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

interface QueryRequest {
  sessionId: string;
  queryType: 'agent_history' | 'strategy_performance' | 'portfolio_returns' | 'agent_consensus' | 'session_analytics';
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

    const request = await req.json() as QueryRequest;
    const { sessionId, queryType, params } = request;

    console.log('MCP Database Query:', { sessionId, queryType, params });

    let result: any;

    switch (queryType) {
      case 'agent_history':
        result = await queryAgentHistory(supabase, user.id, params);
        break;
      case 'strategy_performance':
        result = await queryStrategyPerformance(supabase, user.id, params);
        break;
      case 'portfolio_returns':
        result = await queryPortfolioReturns(supabase, user.id, params);
        break;
      case 'agent_consensus':
        result = await queryAgentConsensus(supabase, sessionId, params);
        break;
      case 'session_analytics':
        result = await querySessionAnalytics(supabase, user.id, params);
        break;
      default:
        throw new Error(`Unsupported query type: ${queryType}`);
    }

    const executionTime = Date.now() - startTime;

    // Log execution
    await logExecution(supabase, sessionId, 'database_query', queryType, params, { rowCount: result?.length || 0 }, executionTime, 'success');

    return new Response(JSON.stringify({
      success: true,
      queryType,
      data: result,
      executionTimeMs: executionTime
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    console.error('MCP Database Query error:', error);

    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

// Query Functions

async function queryAgentHistory(supabase: any, userId: string, params: any): Promise<any> {
  const { agentType, limit = 50, mode } = params;

  let query = supabase
    .from('agent_tasks')
    .select(`
      id,
      agent_type,
      status,
      output_data,
      reasoning,
      confidence_score,
      completed_at,
      agent_sessions!inner (
        id,
        user_id,
        prompt,
        mode,
        created_at
      )
    `)
    .eq('agent_sessions.user_id', userId)
    .eq('status', 'completed')
    .order('completed_at', { ascending: false })
    .limit(limit);

  if (agentType) {
    query = query.eq('agent_type', agentType);
  }

  if (mode) {
    query = query.eq('agent_sessions.mode', mode);
  }

  const { data, error } = await query;

  if (error) throw error;

  return data;
}

async function queryStrategyPerformance(supabase: any, userId: string, params: any): Promise<any> {
  const { limit = 20, sortBy = 'created_at' } = params;

  const { data, error } = await supabase
    .from('strategy_outputs')
    .select(`
      id,
      strategy_name,
      description,
      metrics,
      risk_assessment,
      agent_consensus,
      created_at,
      agent_sessions!inner (
        user_id,
        prompt,
        created_at
      )
    `)
    .eq('agent_sessions.user_id', userId)
    .order(sortBy, { ascending: false })
    .limit(limit);

  if (error) throw error;

  // Calculate aggregate stats
  const strategies = data || [];
  const aggregate = {
    totalStrategies: strategies.length,
    avgSharpeRatio: calculateAvgMetric(strategies, 'sharpeRatio'),
    avgMaxDrawdown: calculateAvgMetric(strategies, 'maxDrawdown'),
    avgWinRate: calculateAvgMetric(strategies, 'winRate'),
    strategies
  };

  return aggregate;
}

async function queryPortfolioReturns(supabase: any, userId: string, params: any): Promise<any> {
  const { limit = 20, minValue } = params;

  let query = supabase
    .from('portfolio_outputs')
    .select(`
      id,
      portfolio_name,
      description,
      total_value,
      holdings,
      risk_profile,
      expected_return,
      diversification,
      agent_consensus,
      created_at,
      agent_sessions!inner (
        user_id,
        prompt
      )
    `)
    .eq('agent_sessions.user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (minValue) {
    query = query.gte('total_value', minValue);
  }

  const { data, error } = await query;

  if (error) throw error;

  return data;
}

async function queryAgentConsensus(supabase: any, sessionId: string, params: any): Promise<any> {
  const { minConfidence = 0 } = params;

  const { data, error } = await supabase
    .from('agent_tasks')
    .select('agent_type, output_data, reasoning, confidence_score, completed_at')
    .eq('session_id', sessionId)
    .eq('status', 'completed')
    .gte('confidence_score', minConfidence)
    .order('confidence_score', { ascending: false });

  if (error) throw error;

  // Calculate consensus metrics
  const tasks = data || [];
  const consensus = {
    totalAgents: tasks.length,
    avgConfidence: tasks.reduce((sum, t) => sum + (t.confidence_score || 0), 0) / tasks.length,
    highConfidenceCount: tasks.filter(t => (t.confidence_score || 0) >= 0.8).length,
    agents: tasks
  };

  return consensus;
}

async function querySessionAnalytics(supabase: any, userId: string, params: any): Promise<any> {
  const { days = 30 } = params;
  const sinceDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const { data: sessions, error: sessionsError } = await supabase
    .from('agent_sessions')
    .select('id, mode, status, created_at, completed_at')
    .eq('user_id', userId)
    .gte('created_at', sinceDate);

  if (sessionsError) throw sessionsError;

  const { data: tasks, error: tasksError } = await supabase
    .from('agent_tasks')
    .select('session_id, agent_type, status, confidence_score')
    .in('session_id', sessions?.map(s => s.id) || []);

  if (tasksError) throw tasksError;

  // Calculate analytics
  const completedSessions = sessions?.filter(s => s.status === 'completed') || [];
  const avgExecutionTime = completedSessions.reduce((sum, s) => {
    const start = new Date(s.created_at).getTime();
    const end = new Date(s.completed_at).getTime();
    return sum + (end - start);
  }, 0) / (completedSessions.length || 1);

  const agentStats: Record<string, any> = {};
  tasks?.forEach(task => {
    if (!agentStats[task.agent_type]) {
      agentStats[task.agent_type] = {
        total: 0,
        completed: 0,
        failed: 0,
        avgConfidence: 0,
        confidenceSum: 0,
        confidenceCount: 0
      };
    }
    agentStats[task.agent_type].total++;
    if (task.status === 'completed') agentStats[task.agent_type].completed++;
    if (task.status === 'failed') agentStats[task.agent_type].failed++;
    if (task.confidence_score) {
      agentStats[task.agent_type].confidenceSum += task.confidence_score;
      agentStats[task.agent_type].confidenceCount++;
    }
  });

  Object.keys(agentStats).forEach(key => {
    if (agentStats[key].confidenceCount > 0) {
      agentStats[key].avgConfidence = agentStats[key].confidenceSum / agentStats[key].confidenceCount;
    }
  });

  return {
    totalSessions: sessions?.length || 0,
    completedSessions: completedSessions.length,
    avgExecutionTimeMs: avgExecutionTime,
    agentStats
  };
}

// Helper Functions

function calculateAvgMetric(strategies: any[], metricName: string): number {
  const values = strategies
    .map(s => s.metrics?.[metricName])
    .filter(v => v !== null && v !== undefined);

  if (values.length === 0) return 0;

  return values.reduce((sum, val) => sum + val, 0) / values.length;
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
