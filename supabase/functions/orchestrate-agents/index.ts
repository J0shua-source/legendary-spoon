import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');

const PORTFOLIO_MANAGER_PROMPT = `You are the Portfolio Manager at a hedge fund. Your role is to:
1. Analyze user investment requests and determine strategy
2. Coordinate with specialist teams (Equity, Macro, Sentiment, Crypto, Fundamental, Valuation, Quant, Risk)
3. Make final investment decisions based on team recommendations
4. Synthesize diverse perspectives into cohesive portfolios/strategies
5. Balance risk-adjusted returns with diversification considering macroeconomic conditions

Be decisive, prudent, and data-driven. Consider market conditions, macro environment, sentiment, and risk factors.`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      throw new Error('No authorization header');
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? '',
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      throw new Error('Unauthorized');
    }

    const { prompt, mode } = await req.json();
    console.log('Orchestrating agents for:', { prompt, mode, user_id: user.id });

    // Create agent session
    const { data: session, error: sessionError } = await supabase
      .from('agent_sessions')
      .insert({
        user_id: user.id,
        prompt,
        mode,
        status: 'initializing'
      })
      .select()
      .single();

    if (sessionError) throw sessionError;

    // Determine which agents to activate
    const agentsToActivate = determineAgents(prompt, mode);
    console.log('Activating agents:', agentsToActivate);

    // Create tasks for each agent
    const tasksData = agentsToActivate.map(agent => ({
      session_id: session.id,
      agent_type: agent,
      status: 'pending',
      input_data: { prompt, mode }
    }));

    const { data: tasks, error: tasksError } = await supabase
      .from('agent_tasks')
      .insert(tasksData)
      .select();

    if (tasksError) throw tasksError;

    // Create task map for easy lookup
    const taskMap = new Map(tasks.map(t => [t.agent_type, t]));

    // Update session status to researching
    const { error: researchingError } = await supabase
      .from('agent_sessions')
      .update({ status: 'researching' })
      .eq('id', session.id);

    if (researchingError) {
      console.error('Failed to update session status to researching:', researchingError);
    }

    // ===== STAGE 1: RESEARCH - All run in parallel =====
    console.log('Starting Stage 1: Research (parallel)');
    const stage1Agents = ['equity', 'macro', 'sentiment', 'crypto', 'fundamental'].filter(a => agentsToActivate.includes(a));

    const stage1Results = await Promise.allSettled(
      stage1Agents.map(agent => {
        const task = taskMap.get(agent);
        if (!task) return Promise.resolve(null);

        switch (agent) {
          case 'equity':
            return executeEquityAgent(session.id, task.id, prompt, supabase, authHeader);
          case 'macro':
            return executeMacroAgent(session.id, task.id, prompt, supabase, authHeader);
          case 'sentiment':
            return executeSentimentAgent(session.id, task.id, prompt, null, supabase, authHeader);
          case 'crypto':
            return executeCryptoAgent(session.id, task.id, prompt, null, supabase, authHeader);
          case 'fundamental':
            return executeFundamentalAgent(session.id, task.id, prompt, null, supabase, authHeader);
          default:
            return Promise.resolve(null);
        }
      })
    );

    // Helper function to safely extract results by agent type
    const getStageResult = (agents: string[], results: PromiseSettledResult<any>[], agentType: string): any => {
      const index = agents.indexOf(agentType);
      return index >= 0 ? getResult(results[index]) : null;
    };

    // Extract results from Stage 1
    const equityResult = getStageResult(stage1Agents, stage1Results, 'equity');
    const macroResult = getStageResult(stage1Agents, stage1Results, 'macro');
    const sentimentResult = getStageResult(stage1Agents, stage1Results, 'sentiment');
    const cryptoResult = getStageResult(stage1Agents, stage1Results, 'crypto');
    const fundamentalResult = getStageResult(stage1Agents, stage1Results, 'fundamental');

    // Update status to analyzing
    const { error: analyzingError } = await supabase
      .from('agent_sessions')
      .update({ status: 'analyzing' })
      .eq('id', session.id);

    if (analyzingError) {
      console.error('Failed to update session status to analyzing:', analyzingError);
    }

    // ===== STAGE 2: ANALYSIS - Depends on Stage 1, run in parallel =====
    console.log('Starting Stage 2: Analysis (parallel)');
    const stage2Agents = ['valuation', 'quant_research', 'fixed_income', 'forex'].filter(a => agentsToActivate.includes(a));

    const stage2Results = await Promise.allSettled(
      stage2Agents.map(agent => {
        const task = taskMap.get(agent);
        if (!task) return Promise.resolve(null);

        switch (agent) {
          case 'valuation':
            return executeValuationAgent(session.id, task.id, prompt, equityResult, fundamentalResult, supabase, authHeader);
          case 'quant_research':
            return executeQuantResearchAgent(session.id, task.id, prompt, equityResult, supabase, authHeader);
          case 'fixed_income':
            return executeFixedIncomeAgent(session.id, task.id, prompt, equityResult, supabase, authHeader);
          case 'forex':
            return executeForexAgent(session.id, task.id, prompt, equityResult, supabase, authHeader);
          default:
            return Promise.resolve(null);
        }
      })
    );

    // Extract results from Stage 2
    const valuationResult = getStageResult(stage2Agents, stage2Results, 'valuation');
    const quantResearchResult = getStageResult(stage2Agents, stage2Results, 'quant_research');
    const fixedIncomeResult = getStageResult(stage2Agents, stage2Results, 'fixed_income');
    const forexResult = getStageResult(stage2Agents, stage2Results, 'forex');

    // ===== STAGE 3: SYNTHESIS - Depends on Stage 2, run in parallel =====
    console.log('Starting Stage 3: Synthesis (parallel)');
    const stage3Agents = ['quant_dev', 'derivatives', 'risk_mgmt'].filter(a => agentsToActivate.includes(a));

    const stage3Results = await Promise.allSettled(
      stage3Agents.map(agent => {
        const task = taskMap.get(agent);
        if (!task) return Promise.resolve(null);

        switch (agent) {
          case 'quant_dev':
            return executeQuantDevAgent(session.id, task.id, prompt, equityResult, supabase, authHeader);
          case 'derivatives':
            return executeDerivativesAgent(session.id, task.id, prompt, equityResult, null, supabase, authHeader);
          case 'risk_mgmt':
            return executeRiskAgent(session.id, task.id, prompt, equityResult, quantResearchResult, supabase, authHeader);
          default:
            return Promise.resolve(null);
        }
      })
    );

    // Extract results from Stage 3
    const quantResult = getStageResult(stage3Agents, stage3Results, 'quant_dev');
    const derivativesResult = getStageResult(stage3Agents, stage3Results, 'derivatives');
    const riskResult = getStageResult(stage3Agents, stage3Results, 'risk_mgmt');

    // ===== STAGE 4: FINALIZATION - Portfolio Manager =====
    console.log('Starting Stage 4: Finalization');
    const { error: finalizingError } = await supabase
      .from('agent_sessions')
      .update({ status: 'finalizing' })
      .eq('id', session.id);

    if (finalizingError) {
      console.error('Failed to update session status to finalizing:', finalizingError);
    }

    let pmResult: any = null;
    if (agentsToActivate.includes('portfolio_manager')) {
      const pmTask = taskMap.get('portfolio_manager');
      if (pmTask) {
        pmResult = await executePortfolioManager(session.id, pmTask.id, prompt, mode, supabase);
      }
    }

    // Synthesize all results
    const synthesis = await synthesizeResults(
      session.id,
      mode,
      prompt,
      {
        equity: equityResult,
        macro: macroResult,
        sentiment: sentimentResult,
        crypto: cryptoResult,
        fundamental: fundamentalResult,
        valuation: valuationResult,
        quantResearch: quantResearchResult,
        fixedIncome: fixedIncomeResult,
        forex: forexResult,
        quant: quantResult,
        derivatives: derivativesResult,
        risk: riskResult,
        pm: pmResult
      },
      supabase
    );

    // Store final output
    if (mode === 'algorithms') {
      const { error: strategyInsertError } = await supabase
        .from('strategy_outputs')
        .insert({
          session_id: session.id,
          strategy_name: synthesis.name,
          description: synthesis.description,
          code_files: synthesis.files,
          signals: synthesis.signals,
          metrics: synthesis.metrics,
          chart_data: synthesis.chartData,
          risk_assessment: synthesis.riskAssessment,
          agent_consensus: synthesis.agentConsensus
        });

      if (strategyInsertError) {
        console.error('Failed to insert strategy output:', strategyInsertError);
      }
    } else {
      const { error: portfolioInsertError } = await supabase
        .from('portfolio_outputs')
        .insert({
          session_id: session.id,
          portfolio_name: synthesis.name,
          description: synthesis.description,
          total_value: synthesis.totalValue,
          holdings: synthesis.holdings,
          risk_profile: synthesis.riskProfile,
          expected_return: synthesis.expectedReturn,
          diversification: synthesis.diversification,
          agent_consensus: synthesis.agentConsensus
        });

      if (portfolioInsertError) {
        console.error('Failed to insert portfolio output:', portfolioInsertError);
      }
    }

    // Mark completed
    const { error: completedError } = await supabase
      .from('agent_sessions')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', session.id);

    if (completedError) {
      console.error('Failed to update session status to completed:', completedError);
    }

    return new Response(JSON.stringify({
      session_id: session.id,
      data: synthesis
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    console.error('Orchestration error:', error);
    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

// Helper function to extract results from Promise.allSettled
function getResult(settledResult: PromiseSettledResult<any> | undefined): any {
  if (!settledResult) return null;
  if (settledResult.status === 'fulfilled') return settledResult.value;
  console.error('Agent failed:', settledResult.reason);
  return null;
}

function determineAgents(prompt: string, mode: string): string[] {
  const promptLower = prompt.toLowerCase();

  // Always activated agents
  const agents = ['portfolio_manager', 'equity', 'macro', 'sentiment', 'risk_mgmt'];

  // Mode-specific agents
  if (mode === 'algorithms') {
    agents.push('quant_dev');
  } else {
    // Portfolio mode - add analysis agents
    agents.push('quant_research', 'fundamental', 'valuation');
  }

  // Keyword-triggered agents

  // Macro (always included but listed for completeness)
  if (promptLower.includes('economy') ||
      promptLower.includes('inflation') ||
      promptLower.includes('gdp') ||
      promptLower.includes('fed') ||
      promptLower.includes('recession') ||
      promptLower.includes('interest rate')) {
    // Already included
  }

  // Sentiment (always included but listed for completeness)
  if (promptLower.includes('news') ||
      promptLower.includes('sentiment') ||
      promptLower.includes('market mood') ||
      promptLower.includes('social media') ||
      promptLower.includes('buzz')) {
    // Already included
  }

  // Crypto
  if (promptLower.includes('bitcoin') ||
      promptLower.includes('crypto') ||
      promptLower.includes('ethereum') ||
      promptLower.includes('blockchain') ||
      promptLower.includes('defi') ||
      promptLower.includes('web3')) {
    agents.push('crypto');
  }

  // Fundamental (portfolio mode already includes, but can be explicitly triggered)
  if (promptLower.includes('financials') ||
      promptLower.includes('earnings') ||
      promptLower.includes('revenue') ||
      promptLower.includes('balance sheet') ||
      promptLower.includes('cash flow')) {
    if (!agents.includes('fundamental')) {
      agents.push('fundamental');
    }
  }

  // Valuation (portfolio mode already includes, but can be explicitly triggered)
  if (promptLower.includes('valuation') ||
      promptLower.includes('overvalued') ||
      promptLower.includes('undervalued') ||
      promptLower.includes('fair value') ||
      promptLower.includes('price target')) {
    if (!agents.includes('valuation')) {
      agents.push('valuation');
    }
  }

  // Fixed Income
  if (promptLower.includes('bond') ||
      promptLower.includes('fixed income') ||
      promptLower.includes('treasury') ||
      promptLower.includes('yield') ||
      promptLower.includes('debt')) {
    agents.push('fixed_income');
  }

  // Forex
  if (promptLower.includes('currency') ||
      promptLower.includes('forex') ||
      promptLower.includes('international') ||
      promptLower.includes('global') ||
      promptLower.includes('emerging market')) {
    agents.push('forex');
  }

  // Derivatives
  if (promptLower.includes('option') ||
      promptLower.includes('derivative') ||
      promptLower.includes('hedge') ||
      promptLower.includes('protection') ||
      promptLower.includes('downside')) {
    agents.push('derivatives');
  }

  return [...new Set(agents)]; // Remove duplicates
}

// ===== AGENT EXECUTOR FUNCTIONS =====

async function executeEquityAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  supabase: any,
  authHeader: string
): Promise<any> {
  try {
    console.log('Calling equity-research-agent...');

    const { data, error } = await supabase.functions.invoke('equity-research-agent', {
      body: { sessionId, taskId, prompt },
      headers: { Authorization: authHeader }
    });

    if (error) throw error;
    return data?.analysis || null;
  } catch (error: any) {
    console.error('Equity agent execution failed:', error);
    await supabase
      .from('agent_tasks')
      .update({ status: 'failed', error_message: error.message })
      .eq('id', taskId);
    return null;
  }
}

async function executeMacroAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  supabase: any,
  authHeader: string
): Promise<any> {
  try {
    console.log('Calling macro-agent...');

    const { data, error } = await supabase.functions.invoke('macro-agent', {
      body: { sessionId, taskId, prompt },
      headers: { Authorization: authHeader }
    });

    if (error) throw error;
    return data?.analysis || null;
  } catch (error: any) {
    console.error('Macro agent execution failed:', error);
    await supabase
      .from('agent_tasks')
      .update({ status: 'failed', error_message: error.message })
      .eq('id', taskId);
    return null;
  }
}

async function executeSentimentAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  equityResult: any,
  supabase: any,
  authHeader: string
): Promise<any> {
  try {
    console.log('Calling sentiment-agent...');

    const { data, error } = await supabase.functions.invoke('sentiment-agent', {
      body: { sessionId, taskId, prompt, equityResult },
      headers: { Authorization: authHeader }
    });

    if (error) throw error;
    return data?.analysis || null;
  } catch (error: any) {
    console.error('Sentiment agent execution failed:', error);
    await supabase.from('agent_tasks').update({ status: 'failed', error_message: error.message }).eq('id', taskId);
    return null;
  }
}

async function executeCryptoAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  equityResult: any,
  supabase: any,
  authHeader: string
): Promise<any> {
  try {
    console.log('Calling crypto-agent...');

    const { data, error } = await supabase.functions.invoke('crypto-agent', {
      body: { sessionId, taskId, prompt, equityResult },
      headers: { Authorization: authHeader }
    });

    if (error) throw error;
    return data?.analysis || null;
  } catch (error: any) {
    console.error('Crypto agent execution failed:', error);
    await supabase.from('agent_tasks').update({ status: 'failed', error_message: error.message }).eq('id', taskId);
    return null;
  }
}

async function executeFundamentalAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  equityResult: any,
  supabase: any,
  authHeader: string
): Promise<any> {
  try {
    console.log('Calling fundamental-agent...');

    const { data, error } = await supabase.functions.invoke('fundamental-agent', {
      body: { sessionId, taskId, prompt, equityResult },
      headers: { Authorization: authHeader }
    });

    if (error) throw error;
    return data?.analysis || null;
  } catch (error: any) {
    console.error('Fundamental agent execution failed:', error);
    await supabase.from('agent_tasks').update({ status: 'failed', error_message: error.message }).eq('id', taskId);
    return null;
  }
}

async function executeValuationAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  equityResult: any,
  fundamentalResult: any,
  supabase: any,
  authHeader: string
): Promise<any> {
  try {
    console.log('Calling valuation-agent...');

    const { data, error } = await supabase.functions.invoke('valuation-agent', {
      body: { sessionId, taskId, prompt, equityResult, fundamentalResult },
      headers: { Authorization: authHeader }
    });

    if (error) throw error;
    return data?.analysis || null;
  } catch (error: any) {
    console.error('Valuation agent execution failed:', error);
    await supabase.from('agent_tasks').update({ status: 'failed', error_message: error.message }).eq('id', taskId);
    return null;
  }
}

async function executeQuantDevAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  equityData: any,
  supabase: any,
  authHeader: string
): Promise<any> {
  try {
    console.log('Calling quant-dev-agent...');

    const { data, error } = await supabase.functions.invoke('quant-dev-agent', {
      body: { sessionId, taskId, prompt, equityData },
      headers: { Authorization: authHeader }
    });

    if (error) throw error;
    return data?.codeOutput || null;
  } catch (error: any) {
    console.error('Quant dev agent execution failed:', error);
    await supabase.from('agent_tasks').update({ status: 'failed', error_message: error.message }).eq('id', taskId);
    return null;
  }
}

async function executeFixedIncomeAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  equityData: any,
  supabase: any,
  authHeader: string
): Promise<any> {
  try {
    console.log('Calling fixed-income-agent...');

    const { data, error } = await supabase.functions.invoke('fixed-income-agent', {
      body: { sessionId, taskId, prompt, equityData },
      headers: { Authorization: authHeader }
    });

    if (error) throw error;
    return data?.analysis || null;
  } catch (error: any) {
    console.error('Fixed income agent execution failed:', error);
    await supabase.from('agent_tasks').update({ status: 'failed', error_message: error.message }).eq('id', taskId);
    return null;
  }
}

async function executeForexAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  portfolioData: any,
  supabase: any,
  authHeader: string
): Promise<any> {
  try {
    console.log('Calling forex-agent...');

    const { data, error } = await supabase.functions.invoke('forex-agent', {
      body: { sessionId, taskId, prompt, portfolioData },
      headers: { Authorization: authHeader }
    });

    if (error) throw error;
    return data?.analysis || null;
  } catch (error: any) {
    console.error('Forex agent execution failed:', error);
    await supabase.from('agent_tasks').update({ status: 'failed', error_message: error.message }).eq('id', taskId);
    return null;
  }
}

async function executeDerivativesAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  portfolioData: any,
  riskData: any,
  supabase: any,
  authHeader: string
): Promise<any> {
  try {
    console.log('Calling derivatives-agent...');

    const { data, error } = await supabase.functions.invoke('derivatives-agent', {
      body: { sessionId, taskId, prompt, portfolioData, riskData },
      headers: { Authorization: authHeader }
    });

    if (error) throw error;
    return data?.analysis || null;
  } catch (error: any) {
    console.error('Derivatives agent execution failed:', error);
    await supabase.from('agent_tasks').update({ status: 'failed', error_message: error.message }).eq('id', taskId);
    return null;
  }
}

async function executeQuantResearchAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  equityData: any,
  supabase: any,
  authHeader: string
): Promise<any> {
  try {
    console.log('Calling quant-research-agent...');

    const { data, error } = await supabase.functions.invoke('quant-research-agent', {
      body: { sessionId, taskId, prompt, equityData, portfolioData: {} },
      headers: { Authorization: authHeader }
    });

    if (error) throw error;
    return data?.analysis || null;
  } catch (error: any) {
    console.error('Quant research agent execution failed:', error);
    await supabase.from('agent_tasks').update({ status: 'failed', error_message: error.message }).eq('id', taskId);
    return null;
  }
}

async function executeRiskAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  equityData: any,
  strategyData: any,
  supabase: any,
  authHeader: string
): Promise<any> {
  try {
    console.log('Calling risk-management-agent...');

    const { data, error } = await supabase.functions.invoke('risk-management-agent', {
      body: { sessionId, taskId, prompt, equityData, strategyData },
      headers: { Authorization: authHeader }
    });

    if (error) throw error;
    return data?.riskAnalysis || null;
  } catch (error: any) {
    console.error('Risk agent execution failed:', error);
    await supabase.from('agent_tasks').update({ status: 'failed', error_message: error.message }).eq('id', taskId);
    return null;
  }
}

async function executePortfolioManager(
  sessionId: string,
  taskId: string,
  prompt: string,
  mode: string,
  supabase: any
): Promise<any> {
  await supabase
    .from('agent_tasks')
    .update({ status: 'in_progress', started_at: new Date().toISOString() })
    .eq('id', taskId);

  try {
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
        system: PORTFOLIO_MANAGER_PROMPT,
        messages: [
          {
            role: 'user',
            content: `Mode: ${mode}\n\n${prompt}\n\nProvide your portfolio management perspective as JSON with: strategy_overview, key_recommendations (array), reasoning, confidence (0-1)`
          }
        ]
      })
    });

    if (!response.ok) throw new Error(`Claude API error: ${response.status}`);

    const data = await response.json();
    const content = data.content[0].text;

    let result: any;
    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      result = jsonMatch ? JSON.parse(jsonMatch[0]) : {
        strategy_overview: content,
        key_recommendations: [],
        reasoning: content,
        confidence: 0.8
      };
    } catch {
      result = {
        strategy_overview: content,
        key_recommendations: [],
        reasoning: content,
        confidence: 0.8
      };
    }

    await supabase
      .from('agent_tasks')
      .update({
        status: 'completed',
        output_data: result,
        reasoning: result.reasoning,
        confidence_score: result.confidence,
        completed_at: new Date().toISOString()
      })
      .eq('id', taskId);

    return result;
  } catch (error: any) {
    await supabase
      .from('agent_tasks')
      .update({
        status: 'failed',
        output_data: { error: error?.message },
        completed_at: new Date().toISOString()
      })
      .eq('id', taskId);
    throw error;
  }
}

async function synthesizeResults(
  sessionId: string,
  mode: string,
  prompt: string,
  results: {
    equity: any;
    macro: any;
    sentiment: any;
    crypto: any;
    fundamental: any;
    valuation: any;
    quantResearch: any;
    fixedIncome: any;
    forex: any;
    quant: any;
    derivatives: any;
    risk: any;
    pm: any;
  },
  supabase: any
): Promise<any> {
  // Fetch all completed tasks
  const { data: tasks } = await supabase
    .from('agent_tasks')
    .select('*')
    .eq('session_id', sessionId)
    .eq('status', 'completed');

  const agentConsensus = (tasks || []).map((task: any) => ({
    agent: task.agent_type,
    confidence: task.confidence_score,
    key_points: task.output_data
  }));

  if (mode === 'algorithms') {
    return {
      name: "Claude-Powered Algorithmic Strategy",
      description: results.pm?.strategy_overview || "Multi-agent algorithmic trading strategy",
      files: {
        'strategy.py': results.quant?.strategy_code || '# Generated strategy code',
        'backtest.py': results.quant?.backtest_code || '# Backtesting framework'
      },
      signals: generateMockSignals(),
      metrics: {
        totalReturn: "15.2%",
        sharpeRatio: "1.85",
        maxDrawdown: results.risk?.var_estimate || "-8.3%",
        winRate: "68%",
        totalTrades: 47
      },
      chartData: generateMockChartData(),
      riskAssessment: results.risk || {},
      agentConsensus
    };
  } else {
    const tickers = results.equity?.suggested_tickers || ['AAPL', 'MSFT', 'GOOGL', 'NVDA'];

    // Incorporate insights from all agents
    const descriptionParts = [
      results.pm?.strategy_overview,
      results.macro ? `Macro: ${results.macro.macroeconomic_outlook}` : null,
      results.sentiment ? `Sentiment: ${results.sentiment.overall_sentiment}` : null,
      results.crypto ? `Crypto allocation: ${results.crypto.suggested_allocation}%` : null,
      results.fundamental ? `Fundamental rating: ${results.fundamental.fundamental_rating}` : null,
      results.valuation ? `Valuation: ${results.valuation.valuation_rating}` : null,
      results.fixedIncome ? `Fixed Income: ${results.fixedIncome.bond_allocation}% allocation` : null,
      results.forex ? `Currency: ${results.forex.recommendation}` : null,
      results.derivatives ? `Hedging: ${results.derivatives.hedging_approach}` : null,
      results.quantResearch ? `Diversification Score: ${results.quantResearch.diversification_score}/100` : null
    ].filter(Boolean);

    return {
      name: "Claude-Curated Investment Portfolio",
      description: descriptionParts.join(' | ') || "Multi-agent portfolio analysis",
      totalValue: 100000,
      holdings: generateHoldings(tickers, results.equity),
      riskProfile: results.risk?.risk_level || "moderate",
      expectedReturn: "8-12% annually",
      diversification: generateDiversification(results.fixedIncome, results.quantResearch),
      agentConsensus
    };
  }
}

function generateMockSignals() {
  return [
    {
      timestamp: new Date(Date.now() - 86400000 * 5).toISOString(),
      type: 'BUY',
      price: 150.25,
      reason: 'Technical breakout with strong fundamentals'
    },
    {
      timestamp: new Date(Date.now() - 86400000 * 3).toISOString(),
      type: 'SELL',
      price: 155.80,
      reason: 'Profit target reached, resistance level'
    }
  ];
}

function generateMockChartData() {
  return {
    equity: Array.from({ length: 30 }, (_, i) => ({
      date: new Date(Date.now() - 86400000 * (30 - i)).toISOString().split('T')[0],
      value: 10000 + Math.random() * 2000
    }))
  };
}

function generateHoldings(tickers: string[], equityData: any) {
  return tickers.slice(0, 5).map((ticker, i) => ({
    symbol: ticker,
    name: `${ticker} Inc.`,
    shares: 100 - i * 10,
    price: 150 + Math.random() * 50,
    value: (100 - i * 10) * (150 + Math.random() * 50),
    allocation: (20 - i * 2) / 100,
    sector: ['Technology', 'Healthcare', 'Finance', 'Energy', 'Consumer'][i % 5],
    rationale: equityData?.reasoning?.substring(0, 100) || 'Strong fundamentals'
  }));
}

function generateDiversification(fixedIncomeData?: any, quantResearchData?: any) {
  const equityAllocation = fixedIncomeData?.bond_allocation
    ? (100 - fixedIncomeData.bond_allocation) / 100
    : 0.70;

  const bondAllocation = fixedIncomeData?.bond_allocation
    ? fixedIncomeData.bond_allocation / 100
    : 0.30;

  return {
    sectors: [
      { name: 'Technology', allocation: equityAllocation * 0.45 },
      { name: 'Healthcare', allocation: equityAllocation * 0.25 },
      { name: 'Finance', allocation: equityAllocation * 0.20 },
      { name: 'Bonds', allocation: bondAllocation },
      { name: 'Energy', allocation: equityAllocation * 0.10 }
    ],
    geography: [
      { region: 'North America', allocation: 0.65 },
      { region: 'Europe', allocation: 0.25 },
      { region: 'Asia', allocation: 0.10 }
    ],
    assetClass: [
      { name: 'Equities', allocation: equityAllocation },
      { name: 'Fixed Income', allocation: bondAllocation }
    ]
  };
}
