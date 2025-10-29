import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, CheckCircle2, XCircle, Clock, ArrowLeft } from "lucide-react";

interface AgentTask {
  id: string;
  agent_type: string;
  status: string;
  confidence_score: number | null;
  reasoning: string | null;
  output_data: any;
  created_at: string;
  completed_at: string | null;
}

interface AgentSession {
  id: string;
  prompt: string;
  mode: string;
  status: string;
  created_at: string;
  completed_at: string | null;
}

const AGENT_NAMES: Record<string, string> = {
  portfolio_manager: "Portfolio Manager",
  equity: "Equity Research",
  macro: "Macroeconomic Analysis",
  sentiment: "Market Sentiment",
  crypto: "Cryptocurrency",
  fundamental: "Fundamental Analysis",
  valuation: "Valuation",
  fixed_income: "Fixed Income",
  forex: "Forex",
  derivatives: "Derivatives",
  quant_dev: "Quant Developer",
  quant_research: "Quant Researcher",
  risk_mgmt: "Risk Management"
};

const AGENT_COLORS: Record<string, string> = {
  portfolio_manager: "bg-primary",
  equity: "bg-blue-500",
  macro: "bg-indigo-500",
  sentiment: "bg-cyan-500",
  crypto: "bg-amber-500",
  fundamental: "bg-emerald-500",
  valuation: "bg-teal-500",
  fixed_income: "bg-green-500",
  forex: "bg-yellow-500",
  derivatives: "bg-purple-500",
  quant_dev: "bg-orange-500",
  quant_research: "bg-pink-500",
  risk_mgmt: "bg-red-500"
};

const AgentDashboard = () => {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const [session, setSession] = useState<AgentSession | null>(null);
  const [tasks, setTasks] = useState<AgentTask[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!sessionId) return;

    const fetchData = async () => {
      const { data: sessionData } = await supabase
        .from('agent_sessions')
        .select('*')
        .eq('id', sessionId)
        .single();

      const { data: tasksData } = await supabase
        .from('agent_tasks')
        .select('*')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: true });

      setSession(sessionData);
      setTasks(tasksData || []);
      setLoading(false);
    };

    fetchData();

    // Subscribe to real-time updates
    const channel = supabase
      .channel(`agent-session-${sessionId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'agent_tasks',
          filter: `session_id=eq.${sessionId}`
        },
        (payload) => {
          console.log('Task update:', payload);
          fetchData();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'agent_sessions',
          filter: `id=eq.${sessionId}`
        },
        (payload) => {
          console.log('Session update:', payload);
          fetchData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [sessionId]);

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'completed':
        return <CheckCircle2 className="h-5 w-5 text-green-500" />;
      case 'failed':
        return <XCircle className="h-5 w-5 text-red-500" />;
      case 'in_progress':
        return <Loader2 className="h-5 w-5 animate-spin text-primary" />;
      default:
        return <Clock className="h-5 w-5 text-muted-foreground" />;
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
      completed: "default",
      failed: "destructive",
      in_progress: "secondary",
      pending: "outline"
    };
    return <Badge variant={variants[status] || "outline"}>{status}</Badge>;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card sticky top-0 z-50">
        <div className="container mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Agent Dashboard</h1>
              <p className="text-sm text-muted-foreground">Multi-agent system workflow</p>
            </div>
            <Button variant="outline" onClick={() => navigate("/")}>
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-6 py-8">
        {session && (
          <Card className="p-6 mb-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold">Session Overview</h2>
              {getStatusBadge(session.status)}
            </div>
            <div className="space-y-2">
              <p className="text-sm text-muted-foreground">
                <span className="font-medium">Mode:</span> {session.mode}
              </p>
              <p className="text-sm text-muted-foreground">
                <span className="font-medium">Prompt:</span> {session.prompt}
              </p>
              <p className="text-sm text-muted-foreground">
                <span className="font-medium">Created:</span>{" "}
                {new Date(session.created_at).toLocaleString()}
              </p>
            </div>
          </Card>
        )}

        <div className="grid gap-4">
          {tasks.map((task) => (
            <Card key={task.id} className="p-6">
              <div className="flex items-start gap-4">
                <div className={`p-3 rounded-full ${AGENT_COLORS[task.agent_type]}`}>
                  {getStatusIcon(task.status)}
                </div>
                <div className="flex-1">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-bold text-lg">
                      {AGENT_NAMES[task.agent_type] || task.agent_type}
                    </h3>
                    {getStatusBadge(task.status)}
                  </div>
                  
                  {task.confidence_score && (
                    <p className="text-sm text-muted-foreground mb-2">
                      Confidence: {(task.confidence_score * 100).toFixed(0)}%
                    </p>
                  )}

                  {task.reasoning && (
                    <div className="bg-muted p-3 rounded-md mb-3">
                      <p className="text-sm font-medium mb-1">Reasoning:</p>
                      <p className="text-sm">{task.reasoning}</p>
                    </div>
                  )}

                  {task.output_data && task.status === 'completed' && (
                    <details className="bg-card border border-border rounded-md">
                      <summary className="p-3 cursor-pointer text-sm font-medium">
                        View Output Data
                      </summary>
                      <pre className="p-3 text-xs overflow-auto max-h-96">
                        {JSON.stringify(task.output_data, null, 2)}
                      </pre>
                    </details>
                  )}

                  <p className="text-xs text-muted-foreground mt-2">
                    {task.completed_at
                      ? `Completed: ${new Date(task.completed_at).toLocaleString()}`
                      : `Started: ${new Date(task.created_at).toLocaleString()}`}
                  </p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </main>
    </div>
  );
};

export default AgentDashboard;
