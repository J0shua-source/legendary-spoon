import { useEffect, useState } from "react";
import { Progress } from "@/components/ui/progress";
import { supabase } from "@/integrations/supabase/client";

interface LoadingProgressProps {
  mode: 'algorithms' | 'portfolios';
  sessionId?: string;
}

// Map session status to progress stages
const STATUS_STAGES: Record<string, { progress: number; stage: string }> = {
  initializing: { progress: 5, stage: "Initializing" },
  researching: { progress: 35, stage: "Research Phase" },
  analyzing: { progress: 70, stage: "Analysis Phase" },
  finalizing: { progress: 90, stage: "Finalizing" },
  completed: { progress: 100, stage: "Complete" },
  failed: { progress: 0, stage: "Failed" }
};

const STAGE_MESSAGES: Record<string, string> = {
  initializing: "Setting up multi-agent system and determining required analyses...",
  researching: "Equity, Macro, Sentiment, Crypto, and Fundamental agents analyzing markets in parallel...",
  analyzing: "Valuation, Quantitative, and Risk agents synthesizing insights...",
  finalizing: "Portfolio Manager making final investment recommendations...",
  completed: "Analysis complete! Preparing your results...",
  failed: "An error occurred during analysis. Please try again."
};

export const LoadingProgress = ({ mode, sessionId }: LoadingProgressProps) => {
  const [sessionStatus, setSessionStatus] = useState<string>('initializing');
  const [completedTasksCount, setCompletedTasksCount] = useState(0);
  const [totalTasksCount, setTotalTasksCount] = useState(0);

  useEffect(() => {
    if (!sessionId) {
      // No session ID - use legacy fake progress
      return;
    }

    const fetchData = async () => {
      // Fetch session status
      const { data: sessionData } = await supabase
        .from('agent_sessions')
        .select('status')
        .eq('id', sessionId)
        .single();

      if (sessionData) {
        setSessionStatus(sessionData.status);
      }

      // Fetch task counts
      const { data: tasksData } = await supabase
        .from('agent_tasks')
        .select('status')
        .eq('session_id', sessionId);

      if (tasksData) {
        setTotalTasksCount(tasksData.length);
        setCompletedTasksCount(tasksData.filter(t => t.status === 'completed').length);
      }
    };

    fetchData();

    // Subscribe to real-time updates
    const channel = supabase
      .channel(`loading-progress-${sessionId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'agent_sessions',
          filter: `id=eq.${sessionId}`
        },
        () => {
          fetchData();
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'agent_tasks',
          filter: `session_id=eq.${sessionId}`
        },
        () => {
          fetchData();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [sessionId]);

  const currentStageInfo = STATUS_STAGES[sessionStatus] || STATUS_STAGES.initializing;
  const currentMessage = STAGE_MESSAGES[sessionStatus] || STAGE_MESSAGES.initializing;

  // Calculate detailed progress within stage based on completed tasks
  let detailedProgress = currentStageInfo.progress;
  if (totalTasksCount > 0 && sessionStatus !== 'completed') {
    const taskProgress = (completedTasksCount / totalTasksCount) * 100;
    // Blend task progress with stage progress for smoother updates
    detailedProgress = Math.min(
      currentStageInfo.progress + (taskProgress * 0.2),
      currentStageInfo.progress + 20
    );
  }

  return (
    <div className="fixed inset-0 bg-background flex items-center justify-center z-50">
      <div className="max-w-2xl w-full px-8">
        <div className="mb-8 text-center">
          <h2 className="text-2xl font-bold mb-2 text-foreground">
            Generating {mode === 'algorithms' ? 'Strategy' : 'Portfolio'}
          </h2>
          <p className="text-sm text-muted-foreground">
            Multi-agent system analyzing your request
          </p>
        </div>

        <div className="space-y-6">
          <Progress value={detailedProgress} className="h-2" />

          <div className="min-h-[60px] flex items-center justify-center">
            <p className="text-sm text-foreground text-center leading-relaxed">
              <span className="font-semibold">{currentStageInfo.stage}:</span> {currentMessage}
            </p>
          </div>

          {totalTasksCount > 0 && (
            <div className="text-center text-xs text-muted-foreground">
              {completedTasksCount} of {totalTasksCount} agents completed • {Math.round(detailedProgress)}% Complete
            </div>
          )}

          {totalTasksCount === 0 && (
            <div className="text-center text-xs text-muted-foreground">
              {Math.round(detailedProgress)}% Complete
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
