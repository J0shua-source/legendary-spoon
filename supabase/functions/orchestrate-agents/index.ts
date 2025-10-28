import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

// Portfolio Manager system prompt
const PORTFOLIO_MANAGER_PROMPT = `You are the Portfolio Manager at a hedge fund. Your role is to:
1. Analyze user investment requests and determine strategy
2. Coordinate with specialist teams (Equity, Fixed Income, Derivatives, Quant, Risk)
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

    // Determine which agents to activate based on prompt and mode
    const agentsToActivate = determineAgents(prompt, mode);
    
    console.log('Activating agents:', agentsToActivate);

    // Create tasks for each agent
    const tasks = agentsToActivate.map(agent => ({
      session_id: session.id,
      agent_type: agent,
      status: 'pending',
      input_data: { prompt, mode }
    }));

    const { error: tasksError } = await supabase
      .from('agent_tasks')
      .insert(tasks);

    if (tasksError) throw tasksError;

    // Update session status to researching
    await supabase
      .from('agent_sessions')
      .update({ status: 'researching' })
      .eq('id', session.id);

    // Execute agents in parallel
    const agentResults = await Promise.allSettled(
      agentsToActivate.map(agent => executeAgent(agent, session.id, prompt, mode, supabase))
    );

    console.log('Agent results:', agentResults);

    // Update session to analyzing
    await supabase
      .from('agent_sessions')
      .update({ status: 'analyzing' })
      .eq('id', session.id);

    // Synthesize results from all agents
    const synthesis = await synthesizeResults(session.id, mode, prompt, supabase);

    // Update session to finalizing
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

    // Mark session as completed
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
  const agents = ['portfolio_manager']; // Always include PM

  if (mode === 'algorithms') {
    agents.push('quant_dev', 'risk_mgmt');
    
    if (promptLower.includes('equity') || promptLower.includes('stock')) {
      agents.push('equity');
    }
  } else {
    // Portfolio mode
    agents.push('equity', 'risk_mgmt');
    
    if (promptLower.includes('bond') || promptLower.includes('fixed income')) {
      agents.push('fixed_income');
    }
    if (promptLower.includes('option') || promptLower.includes('hedge')) {
      agents.push('derivatives');
    }
    if (promptLower.includes('currency') || promptLower.includes('forex')) {
      agents.push('forex');
    }
  }

  return [...new Set(agents)]; // Remove duplicates
}

async function executeAgent(
  agentType: string, 
  sessionId: string, 
  prompt: string, 
  mode: string,
  supabase: any
): Promise<any> {
  const startTime = new Date().toISOString();
  
  // Update task status to in_progress
  const { data: task } = await supabase
    .from('agent_tasks')
    .update({ status: 'in_progress', started_at: startTime })
    .eq('session_id', sessionId)
    .eq('agent_type', agentType)
    .select()
    .single();

  try {
    let result;
    
    // Call specific agent function
    switch(agentType) {
      case 'equity':
        result = await callEquityAgent(prompt);
        break;
      case 'quant_dev':
        result = await callQuantDevAgent(prompt);
        break;
      case 'risk_mgmt':
        result = await callRiskMgmtAgent(prompt);
        break;
      case 'portfolio_manager':
        result = await callPortfolioManager(prompt, mode);
        break;
      default:
        result = { recommendation: 'No implementation yet', confidence: 0.5 };
    }

    // Update task with results
    await supabase
      .from('agent_tasks')
      .update({
        status: 'completed',
        output_data: result,
        reasoning: result.reasoning || '',
        confidence_score: result.confidence || 0.8,
        completed_at: new Date().toISOString()
      })
      .eq('id', task.id);

    return result;
  } catch (error: any) {
    console.error(`Agent ${agentType} error:`, error);
    
    await supabase
      .from('agent_tasks')
      .update({
        status: 'failed',
        output_data: { error: error?.message || 'Unknown error' },
        completed_at: new Date().toISOString()
      })
      .eq('id', task.id);

    throw error;
  }
}

async function callEquityAgent(prompt: string): Promise<any> {
  const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${Deno.env.get('LOVABLE_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash',
      messages: [
        { 
          role: 'system', 
          content: `You are an Equity Research Analyst. Analyze stocks using fundamental and technical analysis. 
          Provide buy/sell/hold recommendations with reasoning. Focus on P/E ratios, growth, competitive positioning.` 
        },
        { role: 'user', content: prompt }
      ],
      tools: [{
        type: "function",
        function: {
          name: "submit_equity_analysis",
          parameters: {
            type: "object",
            properties: {
              recommendation: { type: "string" },
              reasoning: { type: "string" },
              confidence: { type: "number" },
              suggested_tickers: { type: "array", items: { type: "string" } }
            },
            required: ["recommendation", "reasoning", "confidence"]
          }
        }
      }],
      tool_choice: { type: "function", function: { name: "submit_equity_analysis" } }
    })
  });

  const data = await response.json();
  const toolCall = data.choices[0].message.tool_calls[0];
  return JSON.parse(toolCall.function.arguments);
}

async function callQuantDevAgent(prompt: string): Promise<any> {
  const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${Deno.env.get('LOVABLE_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash',
      messages: [
        { 
          role: 'system', 
          content: `You are a Quant Developer. Convert trading strategies into Python code with backtesting.
          Generate clean, efficient code with proper risk management and performance metrics.` 
        },
        { role: 'user', content: prompt }
      ],
      tools: [{
        type: "function",
        function: {
          name: "submit_code",
          parameters: {
            type: "object",
            properties: {
              strategy_code: { type: "string" },
              reasoning: { type: "string" },
              confidence: { type: "number" }
            },
            required: ["strategy_code", "reasoning", "confidence"]
          }
        }
      }],
      tool_choice: { type: "function", function: { name: "submit_code" } }
    })
  });

  const data = await response.json();
  const toolCall = data.choices[0].message.tool_calls[0];
  return JSON.parse(toolCall.function.arguments);
}

async function callRiskMgmtAgent(prompt: string): Promise<any> {
  const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${Deno.env.get('LOVABLE_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash',
      messages: [
        { 
          role: 'system', 
          content: `You are a Risk Manager. Identify potential risks, calculate VaR, assess correlation risks,
          perform stress tests. You can veto high-risk proposals.` 
        },
        { role: 'user', content: prompt }
      ],
      tools: [{
        type: "function",
        function: {
          name: "submit_risk_analysis",
          parameters: {
            type: "object",
            properties: {
              risk_level: { type: "string", enum: ["low", "medium", "high", "critical"] },
              concerns: { type: "array", items: { type: "string" } },
              reasoning: { type: "string" },
              confidence: { type: "number" }
            },
            required: ["risk_level", "concerns", "reasoning", "confidence"]
          }
        }
      }],
      tool_choice: { type: "function", function: { name: "submit_risk_analysis" } }
    })
  });

  const data = await response.json();
  const toolCall = data.choices[0].message.tool_calls[0];
  return JSON.parse(toolCall.function.arguments);
}

async function callPortfolioManager(prompt: string, mode: string): Promise<any> {
  const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${Deno.env.get('LOVABLE_API_KEY')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash',
      messages: [
        { role: 'system', content: PORTFOLIO_MANAGER_PROMPT },
        { role: 'user', content: `Mode: ${mode}\n\n${prompt}` }
      ],
      tools: [{
        type: "function",
        function: {
          name: "submit_pm_analysis",
          parameters: {
            type: "object",
            properties: {
              strategy_overview: { type: "string" },
              key_recommendations: { type: "array", items: { type: "string" } },
              reasoning: { type: "string" },
              confidence: { type: "number" }
            },
            required: ["strategy_overview", "key_recommendations", "reasoning", "confidence"]
          }
        }
      }],
      tool_choice: { type: "function", function: { name: "submit_pm_analysis" } }
    })
  });

  const data = await response.json();
  const toolCall = data.choices[0].message.tool_calls[0];
  return JSON.parse(toolCall.function.arguments);
}

async function synthesizeResults(sessionId: string, mode: string, prompt: string, supabase: any): Promise<any> {
  // Fetch all completed agent tasks
  const { data: tasks } = await supabase
    .from('agent_tasks')
    .select('*')
    .eq('session_id', sessionId)
    .eq('status', 'completed');

  console.log('Synthesizing from tasks:', tasks);

  // Extract agent outputs
  const agentOutputs = tasks.map((task: any) => ({
    agent: task.agent_type,
    output: task.output_data,
    confidence: task.confidence_score
  }));

  if (mode === 'algorithms') {
    return synthesizeAlgorithm(agentOutputs, prompt);
  } else {
    return synthesizePortfolio(agentOutputs, prompt);
  }
}

function synthesizeAlgorithm(agentOutputs: any[], prompt: string): any {
  const quantDev = agentOutputs.find(a => a.agent === 'quant_dev');
  const riskMgmt = agentOutputs.find(a => a.agent === 'risk_mgmt');
  const pm = agentOutputs.find(a => a.agent === 'portfolio_manager');

  const strategyCode = quantDev?.output?.strategy_code || '# Strategy code placeholder';
  
  return {
    name: "AI-Generated Strategy",
    description: pm?.output?.strategy_overview || "Algorithmic trading strategy based on your requirements",
    files: {
      'strategy.py': strategyCode
    },
    signals: generateMockSignals(),
    metrics: generateMockMetrics(riskMgmt?.output),
    chartData: generateMockChartData(),
    riskAssessment: riskMgmt?.output || {},
    agentConsensus: agentOutputs
  };
}

function synthesizePortfolio(agentOutputs: any[], prompt: string): any {
  const equity = agentOutputs.find(a => a.agent === 'equity');
  const riskMgmt = agentOutputs.find(a => a.agent === 'risk_mgmt');
  const pm = agentOutputs.find(a => a.agent === 'portfolio_manager');

  const tickers = equity?.output?.suggested_tickers || ['AAPL', 'MSFT', 'GOOGL'];
  
  return {
    name: "AI-Curated Portfolio",
    description: pm?.output?.strategy_overview || "Portfolio based on multi-agent analysis",
    totalValue: 100000,
    holdings: generateMockHoldings(tickers),
    riskProfile: riskMgmt?.output?.risk_level || "moderate",
    expectedReturn: "8-12% annually",
    diversification: generateMockDiversification(),
    agentConsensus: agentOutputs
  };
}

function generateMockSignals() {
  return [
    {
      timestamp: new Date(Date.now() - 86400000 * 5).toISOString(),
      type: 'BUY',
      price: 150.25,
      reason: 'RSI oversold, momentum reversal'
    },
    {
      timestamp: new Date(Date.now() - 86400000 * 3).toISOString(),
      type: 'SELL',
      price: 155.80,
      reason: 'Resistance level reached'
    }
  ];
}

function generateMockMetrics(riskData?: any) {
  return {
    totalReturn: "15.2%",
    sharpeRatio: "1.85",
    maxDrawdown: "-8.3%",
    winRate: riskData?.risk_level === 'high' ? "52%" : "68%",
    totalTrades: 47
  };
}

function generateMockChartData() {
  return {
    equity: Array.from({ length: 30 }, (_, i) => ({
      date: new Date(Date.now() - 86400000 * (30 - i)).toISOString().split('T')[0],
      value: 10000 + Math.random() * 2000
    }))
  };
}

function generateMockHoldings(tickers: string[]) {
  return tickers.slice(0, 5).map((ticker, i) => ({
    symbol: ticker,
    name: `${ticker} Inc.`,
    shares: 100 - i * 10,
    price: 150 + Math.random() * 50,
    value: (100 - i * 10) * (150 + Math.random() * 50),
    allocation: (20 - i * 2) / 100,
    sector: ['Technology', 'Healthcare', 'Finance', 'Energy', 'Consumer'][i % 5]
  }));
}

function generateMockDiversification() {
  return {
    sectors: [
      { name: 'Technology', allocation: 0.40 },
      { name: 'Healthcare', allocation: 0.25 },
      { name: 'Finance', allocation: 0.20 },
      { name: 'Energy', allocation: 0.15 }
    ],
    geography: [
      { region: 'North America', allocation: 0.60 },
      { region: 'Europe', allocation: 0.25 },
      { region: 'Asia', allocation: 0.15 }
    ]
  };
}
