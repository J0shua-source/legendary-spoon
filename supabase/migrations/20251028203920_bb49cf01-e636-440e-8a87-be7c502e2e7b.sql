-- Multi-agent hedge fund system tables

-- Agent sessions track overall workflow
CREATE TABLE public.agent_sessions (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users,
  prompt TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('algorithms', 'portfolios')),
  status TEXT NOT NULL DEFAULT 'initializing' CHECK (status IN ('initializing', 'researching', 'analyzing', 'finalizing', 'completed', 'failed')),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  completed_at TIMESTAMP WITH TIME ZONE
);

-- Individual agent tasks
CREATE TABLE public.agent_tasks (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES public.agent_sessions ON DELETE CASCADE,
  agent_type TEXT NOT NULL CHECK (agent_type IN ('equity', 'fixed_income', 'forex', 'derivatives', 'quant_dev', 'quant_research', 'risk_mgmt', 'portfolio_manager')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'completed', 'failed')),
  input_data JSONB,
  output_data JSONB,
  reasoning TEXT,
  confidence_score DECIMAL(3,2) CHECK (confidence_score >= 0 AND confidence_score <= 1),
  started_at TIMESTAMP WITH TIME ZONE,
  completed_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Inter-agent communication
CREATE TABLE public.agent_communications (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES public.agent_sessions ON DELETE CASCADE,
  from_agent TEXT NOT NULL,
  to_agent TEXT NOT NULL,
  message_type TEXT CHECK (message_type IN ('query', 'recommendation', 'concern', 'approval')),
  content JSONB,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Final strategy outputs
CREATE TABLE public.strategy_outputs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES public.agent_sessions ON DELETE CASCADE,
  strategy_name TEXT,
  description TEXT,
  code_files JSONB,
  signals JSONB,
  metrics JSONB,
  chart_data JSONB,
  risk_assessment JSONB,
  agent_consensus JSONB,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Final portfolio outputs
CREATE TABLE public.portfolio_outputs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES public.agent_sessions ON DELETE CASCADE,
  portfolio_name TEXT,
  description TEXT,
  total_value DECIMAL,
  holdings JSONB,
  risk_profile TEXT,
  expected_return TEXT,
  diversification JSONB,
  agent_consensus JSONB,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Agent performance tracking
CREATE TABLE public.agent_performance (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  agent_type TEXT NOT NULL,
  session_id UUID REFERENCES public.agent_sessions,
  accuracy_score DECIMAL(3,2) CHECK (accuracy_score >= 0 AND accuracy_score <= 1),
  user_feedback INTEGER CHECK (user_feedback BETWEEN 1 AND 5),
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable Row Level Security
ALTER TABLE public.agent_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_communications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.strategy_outputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portfolio_outputs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_performance ENABLE ROW LEVEL SECURITY;

-- RLS Policies for agent_sessions
CREATE POLICY "Users can view their own sessions" 
ON public.agent_sessions FOR SELECT 
USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own sessions" 
ON public.agent_sessions FOR INSERT 
WITH CHECK (auth.uid() = user_id);

-- RLS Policies for agent_tasks
CREATE POLICY "Users can view tasks from their sessions" 
ON public.agent_tasks FOR SELECT 
USING (EXISTS (
  SELECT 1 FROM public.agent_sessions 
  WHERE agent_sessions.id = agent_tasks.session_id 
  AND agent_sessions.user_id = auth.uid()
));

CREATE POLICY "Users can insert tasks for their sessions" 
ON public.agent_tasks FOR INSERT 
WITH CHECK (EXISTS (
  SELECT 1 FROM public.agent_sessions 
  WHERE agent_sessions.id = agent_tasks.session_id 
  AND agent_sessions.user_id = auth.uid()
));

CREATE POLICY "Users can update tasks from their sessions" 
ON public.agent_tasks FOR UPDATE 
USING (EXISTS (
  SELECT 1 FROM public.agent_sessions 
  WHERE agent_sessions.id = agent_tasks.session_id 
  AND agent_sessions.user_id = auth.uid()
));

-- RLS Policies for agent_communications
CREATE POLICY "Users can view communications from their sessions" 
ON public.agent_communications FOR SELECT 
USING (EXISTS (
  SELECT 1 FROM public.agent_sessions 
  WHERE agent_sessions.id = agent_communications.session_id 
  AND agent_sessions.user_id = auth.uid()
));

CREATE POLICY "Users can insert communications for their sessions" 
ON public.agent_communications FOR INSERT 
WITH CHECK (EXISTS (
  SELECT 1 FROM public.agent_sessions 
  WHERE agent_sessions.id = agent_communications.session_id 
  AND agent_sessions.user_id = auth.uid()
));

-- RLS Policies for strategy_outputs
CREATE POLICY "Users can view their own strategy outputs" 
ON public.strategy_outputs FOR SELECT 
USING (EXISTS (
  SELECT 1 FROM public.agent_sessions 
  WHERE agent_sessions.id = strategy_outputs.session_id 
  AND agent_sessions.user_id = auth.uid()
));

CREATE POLICY "Users can create strategy outputs for their sessions" 
ON public.strategy_outputs FOR INSERT 
WITH CHECK (EXISTS (
  SELECT 1 FROM public.agent_sessions 
  WHERE agent_sessions.id = strategy_outputs.session_id 
  AND agent_sessions.user_id = auth.uid()
));

-- RLS Policies for portfolio_outputs
CREATE POLICY "Users can view their own portfolio outputs" 
ON public.portfolio_outputs FOR SELECT 
USING (EXISTS (
  SELECT 1 FROM public.agent_sessions 
  WHERE agent_sessions.id = portfolio_outputs.session_id 
  AND agent_sessions.user_id = auth.uid()
));

CREATE POLICY "Users can create portfolio outputs for their sessions" 
ON public.portfolio_outputs FOR INSERT 
WITH CHECK (EXISTS (
  SELECT 1 FROM public.agent_sessions 
  WHERE agent_sessions.id = portfolio_outputs.session_id 
  AND agent_sessions.user_id = auth.uid()
));

-- RLS Policies for agent_performance
CREATE POLICY "Users can view performance from their sessions" 
ON public.agent_performance FOR SELECT 
USING (EXISTS (
  SELECT 1 FROM public.agent_sessions 
  WHERE agent_sessions.id = agent_performance.session_id 
  AND agent_sessions.user_id = auth.uid()
));

CREATE POLICY "Users can insert performance for their sessions" 
ON public.agent_performance FOR INSERT 
WITH CHECK (EXISTS (
  SELECT 1 FROM public.agent_sessions 
  WHERE agent_sessions.id = agent_performance.session_id 
  AND agent_sessions.user_id = auth.uid()
));

-- Create indexes for better performance
CREATE INDEX idx_agent_sessions_user_id ON public.agent_sessions(user_id);
CREATE INDEX idx_agent_tasks_session_id ON public.agent_tasks(session_id);
CREATE INDEX idx_agent_tasks_status ON public.agent_tasks(status);
CREATE INDEX idx_agent_communications_session_id ON public.agent_communications(session_id);
CREATE INDEX idx_strategy_outputs_session_id ON public.strategy_outputs(session_id);
CREATE INDEX idx_portfolio_outputs_session_id ON public.portfolio_outputs(session_id);
CREATE INDEX idx_agent_performance_session_id ON public.agent_performance(session_id);

-- Enable realtime for agent updates
ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_sessions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_tasks;
ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_communications;