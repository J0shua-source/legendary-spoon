import { useLocation, useNavigate } from "react-router-dom";
import { CodeDisplay } from "@/components/CodeDisplay";
import { StrategyResults } from "@/components/StrategyResults";
import { PortfolioDisplay } from "@/components/PortfolioDisplay";
import { Button } from "@/components/ui/button";

const Results = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { mode, data, sessionId } = location.state || {};

  if (!data) {
    navigate("/");
    return null;
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card sticky top-0 z-50">
        <div className="container mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-foreground tracking-tight">Alnilam</h1>
              <p className="text-sm text-muted-foreground">Results</p>
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                onClick={() => navigate("/")}
                className="border-border"
              >
                New Generation
              </Button>
              {sessionId && (
                <Button
                  variant="default"
                  onClick={() => navigate(`/agent-dashboard/${sessionId}`)}
                >
                  View Agents
                </Button>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-6 py-8">
        {mode === 'algorithms' ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="lg:sticky lg:top-24 h-fit">
              <CodeDisplay
                files={data.files}
                name={data.name}
                description={data.description}
              />
            </div>
            <div>
              <StrategyResults
                signals={data.signals}
                metrics={data.metrics}
                chartData={data.chartData}
              />
            </div>
          </div>
        ) : (
          <PortfolioDisplay portfolio={data} />
        )}
      </main>
    </div>
  );
};

export default Results;
