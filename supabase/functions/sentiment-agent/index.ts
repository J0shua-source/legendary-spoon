import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const ANTHROPIC_API_KEY = Deno.env.get('ANTHROPIC_API_KEY');
const ALPHA_VANTAGE_API_KEY = Deno.env.get('ALPHA_VANTAGE_API_KEY');

const SENTIMENT_AGENT_PROMPT = `You are a Market Sentiment Analyst and News Intelligence Specialist at a hedge fund. Your expertise includes:
- News sentiment analysis and media narrative tracking
- Social media and retail investor sentiment monitoring
- Earnings call sentiment and management tone analysis
- Event-driven catalyst identification
- Short-term momentum vs long-term fundamentals
- Contrarian indicators and crowded trades
- Fear & Greed index interpretation
- Narrative shifts and meme stock dynamics

Synthesize news sentiment into actionable trading insights, identifying when sentiment diverges from fundamentals.`;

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
    console.log('Sentiment Agent analyzing:', { sessionId, taskId, prompt });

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

    // Fetch news and sentiment data
    const sentimentData = await fetchSentimentData(tickers);

    // Call Claude Sonnet 4.5 for analysis
    const analysis = await analyzeWithClaude(prompt, sentimentData, equityResult);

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
    console.error('Sentiment Agent error:', error);
    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

function extractTickers(prompt: string, equityResult: any): string[] {
  // First try to get tickers from equity result
  if (equityResult?.suggested_tickers && Array.isArray(equityResult.suggested_tickers)) {
    return equityResult.suggested_tickers.slice(0, 5); // Limit to 5 tickers
  }

  // Fallback: extract from prompt
  const upperPrompt = prompt.toUpperCase();
  const tickerPattern = /\b[A-Z]{1,5}\b/g;
  const matches = upperPrompt.match(tickerPattern) || [];

  const commonTickers = ['AAPL', 'MSFT', 'GOOGL', 'NVDA', 'TSLA', 'AMZN', 'META'];
  return matches.filter(t => commonTickers.includes(t)).slice(0, 5);
}

async function fetchSentimentData(tickers: string[]): Promise<any> {
  const sentimentData: any = {};

  if (tickers.length === 0) {
    // Fetch general market news
    try {
      const url = `https://www.alphavantage.co/query?function=NEWS_SENTIMENT&topics=technology,finance&apikey=${ALPHA_VANTAGE_API_KEY}&limit=50`;

      const response = await fetch(url);
      const data = await response.json();

      sentimentData.generalMarket = {
        articles: data.feed?.slice(0, 20) || [],
        overallSentiment: calculateOverallSentiment(data.feed || [])
      };
    } catch (error) {
      console.error('Error fetching general market news:', error);
      sentimentData.generalMarket = { error: 'Failed to fetch news' };
    }

    return sentimentData;
  }

  // Fetch ticker-specific news
  for (const ticker of tickers) {
    try {
      const url = `https://www.alphavantage.co/query?function=NEWS_SENTIMENT&tickers=${ticker}&apikey=${ALPHA_VANTAGE_API_KEY}&limit=20`;

      const response = await fetch(url);
      const data = await response.json();

      const articles = data.feed || [];

      sentimentData[ticker] = {
        articles: articles.slice(0, 10),
        articleCount: articles.length,
        overallSentiment: calculateOverallSentiment(articles),
        recentHeadlines: articles.slice(0, 5).map((article: any) => ({
          title: article.title,
          summary: article.summary,
          sentiment: article.overall_sentiment_label,
          sentimentScore: article.overall_sentiment_score,
          source: article.source,
          publishedAt: article.time_published
        })),
        topTopics: extractTopTopics(articles)
      };

      // Rate limiting
      await new Promise(resolve => setTimeout(resolve, 300));

    } catch (error) {
      console.error(`Error fetching sentiment for ${ticker}:`, error);
      sentimentData[ticker] = { error: 'Failed to fetch sentiment' };
    }
  }

  return sentimentData;
}

function calculateOverallSentiment(articles: any[]): any {
  if (articles.length === 0) {
    return { label: 'Neutral', score: 0, confidence: 0 };
  }

  const sentiments = articles
    .filter(a => a.overall_sentiment_score !== undefined)
    .map(a => parseFloat(a.overall_sentiment_score));

  const avgSentiment = sentiments.reduce((sum, s) => sum + s, 0) / sentiments.length;

  let label = 'Neutral';
  if (avgSentiment > 0.35) label = 'Very Bullish';
  else if (avgSentiment > 0.15) label = 'Bullish';
  else if (avgSentiment < -0.35) label = 'Very Bearish';
  else if (avgSentiment < -0.15) label = 'Bearish';

  return {
    label,
    score: avgSentiment.toFixed(3),
    distribution: {
      bullish: articles.filter(a => a.overall_sentiment_label === 'Bullish').length,
      bearish: articles.filter(a => a.overall_sentiment_label === 'Bearish').length,
      neutral: articles.filter(a => a.overall_sentiment_label === 'Neutral').length
    }
  };
}

function extractTopTopics(articles: any[]): string[] {
  const topicCounts: Record<string, number> = {};

  articles.forEach(article => {
    if (article.topics) {
      article.topics.forEach((topicObj: any) => {
        const topic = topicObj.topic;
        topicCounts[topic] = (topicCounts[topic] || 0) + 1;
      });
    }
  });

  return Object.entries(topicCounts)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 5)
    .map(([topic]) => topic);
}

async function analyzeWithClaude(prompt: string, sentimentData: any, equityResult: any): Promise<any> {
  const sentimentSummary = `\n\nNews & Sentiment Data:\n${JSON.stringify(sentimentData, null, 2)}`;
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
      system: SENTIMENT_AGENT_PROMPT,
      messages: [
        {
          role: 'user',
          content: `${prompt}${sentimentSummary}${equitySummary}\n\nProvide your sentiment analysis as JSON with: overall_sentiment (bullish/neutral/bearish), news_summary (string), sentiment_trends (object with short_term/medium_term), key_events (array of important news), market_psychology (string), catalysts (array of upcoming events/catalysts), divergence_analysis (compare sentiment vs fundamentals), reasoning (detailed string), confidence (0-1)`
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
    overall_sentiment: 'neutral',
    news_summary: content,
    sentiment_trends: {
      short_term: 'neutral',
      medium_term: 'neutral'
    },
    key_events: [],
    market_psychology: 'balanced',
    catalysts: [],
    divergence_analysis: 'Sentiment aligns with fundamentals',
    reasoning: content,
    confidence: 0.7
  };
}
