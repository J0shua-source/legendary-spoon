import { useEffect, useState } from "react";
import { Progress } from "@/components/ui/progress";

interface LoadingProgressProps {
  mode: 'algorithms' | 'portfolios';
}

const algorithmStages = [
  { progress: 15, message: "Intent Analysis Agent: Parsing your trading concept and requirements..." },
  { progress: 30, message: "Strategy Architect Agent: Designing overall strategy logic and flow..." },
  { progress: 45, message: "Risk Management Agent: Implementing position sizing and risk controls..." },
  { progress: 60, message: "Quantitative Research Agent: Validating mathematical soundness and indicators..." },
  { progress: 75, message: "Code Generation Agent: Writing production-ready Python implementation..." },
  { progress: 90, message: "Validation Agent: Running backtests and performance analysis..." },
  { progress: 100, message: "Finalizing strategy and generating comprehensive results..." }
];

const portfolioStages = [
  { progress: 15, message: "Research Agent: Analyzing investment themes and market context..." },
  { progress: 30, message: "Technical Agent: Evaluating price action and momentum signals..." },
  { progress: 50, message: "Fundamental Agent: Assessing company financials and valuations..." },
  { progress: 70, message: "Risk Assessment Agent: Calculating correlations and stress scenarios..." },
  { progress: 85, message: "Portfolio Construction Agent: Optimizing allocations and diversification..." },
  { progress: 100, message: "Finalizing portfolio with comprehensive analytics..." }
];

export const LoadingProgress = ({ mode }: LoadingProgressProps) => {
  const [currentStage, setCurrentStage] = useState(0);
  const stages = mode === 'algorithms' ? algorithmStages : portfolioStages;

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentStage((prev) => {
        if (prev < stages.length - 1) {
          return prev + 1;
        }
        return prev;
      });
    }, 3000);

    return () => clearInterval(interval);
  }, [stages.length]);

  const currentProgress = stages[currentStage].progress;
  const currentMessage = stages[currentStage].message;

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
          <Progress value={currentProgress} className="h-2" />

          <div className="min-h-[60px] flex items-center justify-center">
            <p className="text-sm text-foreground text-center leading-relaxed">
              {currentMessage}
            </p>
          </div>

          <div className="text-center text-xs text-muted-foreground">
            {currentProgress}% Complete
          </div>
        </div>
      </div>
    </div>
  );
};
