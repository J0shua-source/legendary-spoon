-- Phase 4: Multi-Agent Enhancement with RAG and MCP
-- Adds 5 new agents (macro, sentiment, crypto, fundamental, valuation)
-- Implements RAG system with pgvector
-- Adds caching and MCP execution tracking

-- 1. Enable pgvector extension for RAG embeddings
CREATE EXTENSION IF NOT EXISTS vector;

-- 2. Modify agent_tasks to include new agent types
ALTER TABLE public.agent_tasks
DROP CONSTRAINT IF EXISTS agent_tasks_agent_type_check;

ALTER TABLE public.agent_tasks
ADD CONSTRAINT agent_tasks_agent_type_check
CHECK (agent_type IN (
  'equity',
  'fixed_income',
  'forex',
  'derivatives',
  'quant_dev',
  'quant_research',
  'risk_mgmt',
  'portfolio_manager',
  'macro',
  'sentiment',
  'crypto',
  'fundamental',
  'valuation'
));

-- 3. Shared RAG documents table for financial research
CREATE TABLE public.rag_documents (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  document_type TEXT NOT NULL CHECK (document_type IN ('research_paper', 'earnings_report', 'sec_filing', 'analyst_report', 'market_commentary')),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  embedding vector(1536), -- OpenAI text-embedding-3-small dimension
  metadata JSONB, -- { ticker, sector, date, source, author, etc }
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- 4. Agent-specific knowledge base
CREATE TABLE public.rag_agent_knowledge (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  agent_type TEXT NOT NULL CHECK (agent_type IN (
    'macro', 'sentiment', 'crypto', 'fundamental', 'valuation',
    'equity', 'fixed_income', 'forex', 'derivatives', 'quant_dev',
    'quant_research', 'risk_mgmt', 'portfolio_manager'
  )),
  knowledge_type TEXT NOT NULL CHECK (knowledge_type IN ('domain_expertise', 'historical_pattern', 'methodology', 'benchmark')),
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  embedding vector(1536),
  metadata JSONB,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- 5. Session-level cache for API responses
CREATE TABLE public.session_cache (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES public.agent_sessions ON DELETE CASCADE,
  cache_key TEXT NOT NULL, -- e.g., 'alpha_vantage:AAPL:quote' or 'fred:GDP'
  data JSONB NOT NULL,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- 6. MCP execution logs for tracking tool calls
CREATE TABLE public.mcp_execution_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES public.agent_sessions ON DELETE CASCADE,
  agent_type TEXT,
  mcp_server TEXT NOT NULL CHECK (mcp_server IN ('database_query', 'python_execution', 'external_data', 'real_time_calc')),
  tool_name TEXT NOT NULL,
  input_params JSONB,
  output_result JSONB,
  execution_time_ms INTEGER,
  status TEXT NOT NULL CHECK (status IN ('success', 'failed')),
  error_message TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- 7. Create indexes for performance
CREATE INDEX idx_rag_documents_document_type ON public.rag_documents(document_type);
CREATE INDEX idx_rag_documents_embedding ON public.rag_documents USING ivfflat (embedding vector_cosine_ops) WITH (lists = 100);
CREATE INDEX idx_rag_documents_metadata ON public.rag_documents USING gin(metadata);

CREATE INDEX idx_rag_agent_knowledge_agent_type ON public.rag_agent_knowledge(agent_type);
CREATE INDEX idx_rag_agent_knowledge_knowledge_type ON public.rag_agent_knowledge(knowledge_type);
CREATE INDEX idx_rag_agent_knowledge_embedding ON public.rag_agent_knowledge USING ivfflat (embedding vector_cosine_ops) WITH (lists = 50);

CREATE INDEX idx_session_cache_session_id ON public.session_cache(session_id);
CREATE INDEX idx_session_cache_cache_key ON public.session_cache(cache_key);
CREATE INDEX idx_session_cache_expires_at ON public.session_cache(expires_at);
CREATE UNIQUE INDEX idx_session_cache_unique_key ON public.session_cache(session_id, cache_key);

CREATE INDEX idx_mcp_execution_logs_session_id ON public.mcp_execution_logs(session_id);
CREATE INDEX idx_mcp_execution_logs_mcp_server ON public.mcp_execution_logs(mcp_server);
CREATE INDEX idx_mcp_execution_logs_tool_name ON public.mcp_execution_logs(tool_name);

-- 8. Enable Row Level Security
ALTER TABLE public.rag_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rag_agent_knowledge ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mcp_execution_logs ENABLE ROW LEVEL SECURITY;

-- 9. RLS Policies for RAG documents (public read, admin write)
CREATE POLICY "Anyone can view RAG documents"
ON public.rag_documents FOR SELECT
USING (true);

CREATE POLICY "Service role can insert RAG documents"
ON public.rag_documents FOR INSERT
WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "Service role can update RAG documents"
ON public.rag_documents FOR UPDATE
USING (auth.role() = 'service_role');

-- 10. RLS Policies for agent knowledge (public read, admin write)
CREATE POLICY "Anyone can view agent knowledge"
ON public.rag_agent_knowledge FOR SELECT
USING (true);

CREATE POLICY "Service role can insert agent knowledge"
ON public.rag_agent_knowledge FOR INSERT
WITH CHECK (auth.role() = 'service_role');

CREATE POLICY "Service role can update agent knowledge"
ON public.rag_agent_knowledge FOR UPDATE
USING (auth.role() = 'service_role');

-- 11. RLS Policies for session cache (users can only access their own session caches)
CREATE POLICY "Users can view cache from their sessions"
ON public.session_cache FOR SELECT
USING (EXISTS (
  SELECT 1 FROM public.agent_sessions
  WHERE agent_sessions.id = session_cache.session_id
  AND agent_sessions.user_id = auth.uid()
));

CREATE POLICY "Users can insert cache for their sessions"
ON public.session_cache FOR INSERT
WITH CHECK (EXISTS (
  SELECT 1 FROM public.agent_sessions
  WHERE agent_sessions.id = session_cache.session_id
  AND agent_sessions.user_id = auth.uid()
));

CREATE POLICY "Service role can manage all caches"
ON public.session_cache FOR ALL
USING (auth.role() = 'service_role');

-- 12. RLS Policies for MCP execution logs
CREATE POLICY "Users can view MCP logs from their sessions"
ON public.mcp_execution_logs FOR SELECT
USING (EXISTS (
  SELECT 1 FROM public.agent_sessions
  WHERE agent_sessions.id = mcp_execution_logs.session_id
  AND agent_sessions.user_id = auth.uid()
));

CREATE POLICY "Service role can manage all MCP logs"
ON public.mcp_execution_logs FOR ALL
USING (auth.role() = 'service_role');

-- 13. Enable realtime for new tables
ALTER PUBLICATION supabase_realtime ADD TABLE public.session_cache;
ALTER PUBLICATION supabase_realtime ADD TABLE public.mcp_execution_logs;

-- 14. Create function to automatically clean expired cache entries
CREATE OR REPLACE FUNCTION public.clean_expired_cache()
RETURNS void AS $$
BEGIN
  DELETE FROM public.session_cache
  WHERE expires_at < now();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 15. Create function for vector similarity search
CREATE OR REPLACE FUNCTION public.search_rag_documents(
  query_embedding vector(1536),
  match_threshold float,
  match_count int,
  filter_document_type text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  document_type text,
  title text,
  content text,
  metadata jsonb,
  similarity float
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    rag_documents.id,
    rag_documents.document_type,
    rag_documents.title,
    rag_documents.content,
    rag_documents.metadata,
    1 - (rag_documents.embedding <=> query_embedding) AS similarity
  FROM public.rag_documents
  WHERE
    (filter_document_type IS NULL OR rag_documents.document_type = filter_document_type)
    AND 1 - (rag_documents.embedding <=> query_embedding) > match_threshold
  ORDER BY rag_documents.embedding <=> query_embedding
  LIMIT match_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 16. Create function for agent-specific knowledge search
CREATE OR REPLACE FUNCTION public.search_agent_knowledge(
  query_embedding vector(1536),
  filter_agent_type text,
  match_threshold float,
  match_count int
)
RETURNS TABLE (
  id uuid,
  agent_type text,
  knowledge_type text,
  title text,
  content text,
  metadata jsonb,
  similarity float
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    rag_agent_knowledge.id,
    rag_agent_knowledge.agent_type,
    rag_agent_knowledge.knowledge_type,
    rag_agent_knowledge.title,
    rag_agent_knowledge.content,
    rag_agent_knowledge.metadata,
    1 - (rag_agent_knowledge.embedding <=> query_embedding) AS similarity
  FROM public.rag_agent_knowledge
  WHERE
    rag_agent_knowledge.agent_type = filter_agent_type
    AND 1 - (rag_agent_knowledge.embedding <=> query_embedding) > match_threshold
  ORDER BY rag_agent_knowledge.embedding <=> query_embedding
  LIMIT match_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- 17. Grant execute permissions on functions
GRANT EXECUTE ON FUNCTION public.clean_expired_cache() TO service_role;
GRANT EXECUTE ON FUNCTION public.search_rag_documents(vector, float, int, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.search_agent_knowledge(vector, text, float, int) TO authenticated, service_role;
