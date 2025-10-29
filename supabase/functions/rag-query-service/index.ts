import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const OPENAI_API_KEY = Deno.env.get('OPENAI_API_KEY');

interface RAGQueryRequest {
  query: string;
  agentType?: string;
  documentType?: string;
  topK?: number;
  matchThreshold?: number;
}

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

    const {
      query,
      agentType,
      documentType,
      topK = 5,
      matchThreshold = 0.7
    } = await req.json() as RAGQueryRequest;

    console.log('RAG Query Service:', { query, agentType, documentType, topK });

    // Generate embedding for the query using OpenAI
    const queryEmbedding = await generateEmbedding(query);

    // Search shared RAG documents
    const sharedResults = await searchSharedDocuments(
      supabase,
      queryEmbedding,
      matchThreshold,
      topK,
      documentType
    );

    // Search agent-specific knowledge if agentType is provided
    let agentResults: any[] = [];
    if (agentType) {
      agentResults = await searchAgentKnowledge(
        supabase,
        queryEmbedding,
        agentType,
        matchThreshold,
        topK
      );
    }

    const response = {
      success: true,
      query,
      agentType,
      sharedDocuments: sharedResults,
      agentKnowledge: agentResults,
      totalResults: sharedResults.length + agentResults.length
    };

    return new Response(JSON.stringify(response), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error: any) {
    console.error('RAG Query Service error:', error);
    return new Response(JSON.stringify({ error: error?.message || 'Unknown error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});

async function generateEmbedding(text: string): Promise<number[]> {
  try {
    const response = await fetch('https://api.openai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        input: text,
        model: 'text-embedding-3-small'
      })
    });

    if (!response.ok) {
      throw new Error(`OpenAI API error: ${response.statusText}`);
    }

    const data = await response.json();
    return data.data[0].embedding;
  } catch (error) {
    console.error('Error generating embedding:', error);
    throw error;
  }
}

async function searchSharedDocuments(
  supabase: any,
  queryEmbedding: number[],
  matchThreshold: number,
  matchCount: number,
  documentType?: string
): Promise<any[]> {
  try {
    const { data, error } = await supabase.rpc('search_rag_documents', {
      query_embedding: queryEmbedding,
      match_threshold: matchThreshold,
      match_count: matchCount,
      filter_document_type: documentType || null
    });

    if (error) {
      console.error('Error searching RAG documents:', error);
      return [];
    }

    return data || [];
  } catch (error) {
    console.error('Error in searchSharedDocuments:', error);
    return [];
  }
}

async function searchAgentKnowledge(
  supabase: any,
  queryEmbedding: number[],
  agentType: string,
  matchThreshold: number,
  matchCount: number
): Promise<any[]> {
  try {
    const { data, error } = await supabase.rpc('search_agent_knowledge', {
      query_embedding: queryEmbedding,
      filter_agent_type: agentType,
      match_threshold: matchThreshold,
      match_count: matchCount
    });

    if (error) {
      console.error('Error searching agent knowledge:', error);
      return [];
    }

    return data || [];
  } catch (error) {
    console.error('Error in searchAgentKnowledge:', error);
    return [];
  }
}
