import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const ALPHA_VANTAGE_API_KEY = Deno.env.get('ALPHA_VANTAGE_API_KEY');

const FIXED_INCOME_PROMPT = `You are a Fixed Income Specialist at a hedge fund. Your expertise includes:
- Bond valuation and yield curve analysis
- Credit risk assessment (investment grade vs high yield)
- Duration and convexity calculations
- Government vs corporate bond analysis
- Interest rate sensitivity and monetary policy impact
- Municipal bonds and tax considerations
- Fixed income portfolio construction
- Credit spread analysis

Provide detailed recommendations on bond allocation, duration strategy, and credit quality mix.`;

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

    const { sessionId, taskId, prompt, equityData } = await req.json();
    console.log('Fixed Income Agent analyzing:', { sessionId, taskId, prompt });

    // Update task status
    const { error: updateStartError } = await supabase
      .from('agent_tasks')
      .update({ status: 'in_progress', started_at: new Date().toISOString() })
      .eq('id', taskId);

    if (updateStartError) {
      console.error('Failed to update task to in_progress:', updateStartError);
      throw new Error(`Task status update failed: ${updateStartError.message}`);
    }

    // Fetch treasury yields
    const treasuryData = await fetchTreasuryYields();

    // Analyze with Claude
    const analysis = await analyzeWithClaude(prompt, equityData, treasuryData);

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
    console.error('Fixed Income Agent error:', error);
    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

async function fetchTreasuryYields(): Promise<any> {
  try {
    // Fetch 10-year treasury yield
    const url = `https://www.alphavantage.co/query?function=TREASURY_YIELD&interval=daily&maturity=10year&apikey=${ALPHA_VANTAGE_API_KEY}`;
    const response = await fetch(url);
    
    if (response.ok) {
      const data = await response.json();
      return data.data?.slice(0, 5) || [];
    }
  } catch (error) {
    console.error('Error fetching treasury yields:', error);
  }
  
  return [];
}

async function analyzeWithClaude(prompt: string, equityData: any, treasuryData: any): Promise<any> {
  const context = `
Equity Portfolio Context:
${JSON.stringify(equityData, null, 2)}

Recent Treasury Yields:
${JSON.stringify(treasuryData, null, 2)}
`;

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
      system: FIXED_INCOME_PROMPT,
      messages: [
        {
          role: 'user',
          content: `${prompt}\n\n${context}\n\nProvide fixed income analysis as JSON with: recommendation (string), bond_allocation (percentage), duration_strategy (short/medium/long), credit_quality_mix (object), reasoning (string), confidence (0-1), suggested_bonds (array)`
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
  
  try {
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0]);
    }
  } catch (e) {
    console.warn('Failed to parse JSON, using fallback');
  }

  return {
    recommendation: 'Balanced bond allocation',
    bond_allocation: 30,
    duration_strategy: 'medium',
    credit_quality_mix: { 'investment_grade': 70, 'high_yield': 30 },
    reasoning: content,
    confidence: 0.75,
    suggested_bonds: ['AGG', 'BND', 'TLT']
  };
}
