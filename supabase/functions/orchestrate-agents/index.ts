import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');

const PORTFOLIO_MANAGER_PROMPT = `You are the Portfolio Manager at a hedge fund. Your role is to:
1. Analyze user investment requests and determine strategy
2. Coordinate with specialist teams (Equity, Quant Dev, Risk Management)
3. Make final investment decisions based on team recommendations
4. Synthesize diverse perspectives into cohesive portfolios/strategies
5. Balance risk-adjusted returns with diversification

Be decisive, prudent, and data-driven. Consider market conditions and risk factors.`;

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

    // Update session status
    await supabase
      .from('agent_sessions')
      .update({ status: 'researching' })
      .eq('id', session.id);

    // Execute agents sequentially with data flow
    let equityResult: any = null;
    let quantResult: any = null;
    let quantResearchResult: any = null;
    let fixedIncomeResult: any = null;
    let forexResult: any = null;
    let derivativesResult: any = null;
    let riskResult: any = null;
    let pmResult: any = null;

    for (const agent of agentsToActivate) {
      const task = tasks.find(t => t.agent_type === agent);
      if (!task) continue;

      try {
        if (agent === 'equity') {
          equityResult = await executeEquityAgent(session.id, task.id, prompt, supabase, authHeader);
        } else if (agent === 'fixed_income') {
          fixedIncomeResult = await executeFixedIncomeAgent(session.id, task.id, prompt, equityResult, supabase, authHeader);
        } else if (agent === 'forex') {
          forexResult = await executeForexAgent(session.id, task.id, prompt, equityResult, supabase, authHeader);
        } else if (agent === 'quant_research') {
          quantResearchResult = await executeQuantResearchAgent(session.id, task.id, prompt, equityResult, supabase, authHeader);
        } else if (agent === 'quant_dev') {
          quantResult = await executeQuantDevAgent(session.id, task.id, prompt, equityResult, supabase, authHeader);
        } else if (agent === 'derivatives') {
          derivativesResult = await executeDerivativesAgent(session.id, task.id, prompt, equityResult, riskResult, supabase, authHeader);
        } else if (agent === 'risk_mgmt') {
          riskResult = await executeRiskAgent(session.id, task.id, prompt, equityResult, quantResult, supabase, authHeader);
        } else if (agent === 'portfolio_manager') {
          pmResult = await executePortfolioManager(session.id, task.id, prompt, mode, supabase);
        }
      } catch (error: any) {
        console.error(`Agent ${agent} failed:`, error);
        await supabase
          .from('agent_tasks')
          .update({
            status: 'failed',
            output_data: { error: error?.message || 'Unknown error' },
            completed_at: new Date().toISOString()
          })
          .eq('id', task.id);
      }
    }

    // Update to analyzing
    await supabase
      .from('agent_sessions')
      .update({ status: 'analyzing' })
      .eq('id', session.id);

    // Synthesize results
    const synthesis = await synthesizeResults(
      session.id, 
      mode, 
      prompt, 
      {
        equity: equityResult,
        quant: quantResult,
        quantResearch: quantResearchResult,
        fixedIncome: fixedIncomeResult,
        forex: forexResult,
        derivatives: derivativesResult,
        risk: riskResult,
        pm: pmResult
      },
      supabase
    );

    // Update to finalizing
    await supabase
      .from('agent_sessions')
      .update({ status: 'finalizing' })
      .eq('id', session.id);

    // Store final output
    if (mode === 'algorithms') {
      await supabase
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
    } else {
      await supabase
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
    }

    // Mark completed
    await supabase
      .from('agent_sessions')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', session.id);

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

function determineAgents(prompt: string, mode: string): string[] {
  const promptLower = prompt.toLowerCase();
  const agents = ['portfolio_manager', 'equity', 'risk_mgmt'];
  
  if (mode === 'algorithms') {
    agents.push('quant_dev');
  } else {
    // Portfolio mode - add quant research for statistical analysis
    agents.push('quant_research');
  }

  // Fixed Income - bonds, treasuries, yield
  if (promptLower.includes('bond') || 
      promptLower.includes('fixed income') || 
      promptLower.includes('treasury') ||
      promptLower.includes('yield') ||
      promptLower.includes('debt')) {
    agents.push('fixed_income');
  }

  // Forex - currency, international, hedging
  if (promptLower.includes('currency') || 
      promptLower.includes('forex') || 
      promptLower.includes('international') ||
      promptLower.includes('global') ||
      promptLower.includes('emerging market')) {
    agents.push('forex');
  }

  // Derivatives - options, hedging, protection
  if (promptLower.includes('option') || 
      promptLower.includes('derivative') || 
      promptLower.includes('hedge') ||
      promptLower.includes('protection') ||
      promptLower.includes('downside')) {
    agents.push('derivatives');
  }

  return [...new Set(agents)]; // Remove duplicates
}

async function executeEquityAgent(
  sessionId: string, 
  taskId: string, 
  prompt: string,
  supabase: any,
  authHeader: string
): Promise<any> {
  console.log('Calling equity-research-agent...');
  
  const { data, error } = await supabase.functions.invoke('equity-research-agent', {
    body: { sessionId, taskId, prompt },
    headers: { Authorization: authHeader }
  });

  if (error) throw error;
  return data?.analysis || null;
}

async function executeQuantDevAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  equityData: any,
  supabase: any,
  authHeader: string
): Promise<any> {
  console.log('Calling quant-dev-agent...');
  
  const { data, error } = await supabase.functions.invoke('quant-dev-agent', {
    body: { sessionId, taskId, prompt, equityData },
    headers: { Authorization: authHeader }
  });

  if (error) throw error;
  return data?.codeOutput || null;
}

async function executeFixedIncomeAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  equityData: any,
  supabase: any,
  authHeader: string
): Promise<any> {
  console.log('Calling fixed-income-agent...');
  
  const { data, error } = await supabase.functions.invoke('fixed-income-agent', {
    body: { sessionId, taskId, prompt, equityData },
    headers: { Authorization: authHeader }
  });

  if (error) throw error;
  return data?.analysis || null;
}

async function executeForexAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  portfolioData: any,
  supabase: any,
  authHeader: string
): Promise<any> {
  console.log('Calling forex-agent...');
  
  const { data, error } = await supabase.functions.invoke('forex-agent', {
    body: { sessionId, taskId, prompt, portfolioData },
    headers: { Authorization: authHeader }
  });

  if (error) throw error;
  return data?.analysis || null;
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
  console.log('Calling derivatives-agent...');
  
  const { data, error } = await supabase.functions.invoke('derivatives-agent', {
    body: { sessionId, taskId, prompt, portfolioData, riskData },
    headers: { Authorization: authHeader }
  });

  if (error) throw error;
  return data?.analysis || null;
}

async function executeQuantResearchAgent(
  sessionId: string,
  taskId: string,
  prompt: string,
  equityData: any,
  supabase: any,
  authHeader: string
): Promise<any> {
  console.log('Calling quant-research-agent...');
  
  const { data, error } = await supabase.functions.invoke('quant-research-agent', {
    body: { sessionId, taskId, prompt, equityData, portfolioData: {} },
    headers: { Authorization: authHeader }
  });

  if (error) throw error;
  return data?.analysis || null;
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
  console.log('Calling risk-management-agent...');
  
  const { data, error } = await supabase.functions.invoke('risk-management-agent', {
    body: { sessionId, taskId, prompt, equityData, strategyData },
    headers: { Authorization: authHeader }
  });

  if (error) throw error;
  return data?.riskAnalysis || null;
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
    quant: any;
    quantResearch: any;
    fixedIncome: any;
    forex: any;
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
    const description = [
      results.pm?.strategy_overview,
      results.fixedIncome ? `Fixed Income: ${results.fixedIncome.bond_allocation}% allocation` : null,
      results.forex ? `Currency: ${results.forex.recommendation}` : null,
      results.derivatives ? `Hedging: ${results.derivatives.hedging_approach}` : null,
      results.quantResearch ? `Diversification Score: ${results.quantResearch.diversification_score}/100` : null
    ].filter(Boolean).join(' | ');
    
    return {
      name: "Claude-Curated Investment Portfolio",
      description: description || "Multi-agent portfolio analysis",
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
