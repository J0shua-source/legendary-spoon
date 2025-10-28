import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PromptInput } from "@/components/PromptInput";
import { ModeToggle } from "@/components/ModeToggle";
import { LoadingProgress } from "@/components/LoadingProgress";
import { ThemeToggle } from "@/components/ThemeToggle";
import { toast } from "sonner";

type Mode = 'algorithms' | 'portfolios';

const Index = () => {
  const navigate = useNavigate();
  const [mode, setMode] = useState<Mode>('algorithms');
  const [isLoading, setIsLoading] = useState(false);

  const handleGenerate = async (prompt: string) => {
    setIsLoading(true);

    // Simulate generation with demo data
    setTimeout(() => {
      const demoData = mode === 'algorithms' ? {
        files: { 'main.py': '# Generated strategy code\nprint("Hello Trading!")' },
        name: 'Demo Strategy',
        description: 'A sample algorithmic trading strategy',
        signals: [
          { timestamp: Date.now(), type: 'BUY' as const, price: 150.25, reason: 'RSI oversold' },
          { timestamp: Date.now() + 86400000, type: 'SELL' as const, price: 155.80, reason: 'Take profit' }
        ],
        metrics: { totalReturn: '15.2', winRate: '65', maxDrawdown: '-8.5', sharpeRatio: '1.8', totalTrades: 24 }
      } : {
        portfolioName: 'Demo Portfolio',
        description: 'A sample investment portfolio',
        totalValue: 100000,
        holdings: [
          { ticker: 'AAPL', companyName: 'Apple Inc.', price: 180.50, allocation: 30, sector: 'Technology', rationale: 'Strong fundamentals' }
        ],
        riskProfile: 'Moderate',
        expectedReturn: '12.5%',
        diversification: { sectors: { 'Technology': 100 }, geography: { 'North America': 100 } }
      };

      navigate('/results', { state: { mode, data: demoData } });
      toast.success(`${mode === 'algorithms' ? 'Strategy' : 'Portfolio'} generated successfully!`);
      setIsLoading(false);
    }, 15000);
  };

  return (
    <>
      {isLoading && <LoadingProgress mode={mode} />}

      <div className="min-h-screen bg-background">
        <header className="border-b border-border bg-card sticky top-0 z-50">
          <div className="container mx-auto px-6 py-4">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-bold text-foreground tracking-tight">Alnilam</h1>
                <p className="text-sm text-muted-foreground">Turning your ideas into real strategies</p>
              </div>
              <div className="flex items-center gap-3">
                <ModeToggle mode={mode} onModeChange={setMode} disabled={isLoading} />
                <ThemeToggle />
              </div>
            </div>
          </div>
        </header>

        <main className="container mx-auto px-6 py-16">
          <div className="flex flex-col items-center justify-center min-h-[calc(100vh-200px)]">
            <div className="text-center mb-12 max-w-2xl">
              <h2 className="text-5xl font-bold mb-6 text-foreground tracking-tight">
                {mode === 'algorithms'
                  ? 'Algorithmic Trading Strategies'
                  : 'Thematic Investment Portfolios'
                }
              </h2>
              <p className="text-lg text-muted-foreground leading-relaxed">
                {mode === 'algorithms'
                  ? 'Describe your trading concept and receive a complete Python implementation with backtesting results and performance analysis.'
                  : 'Define your investment theme and receive a researched portfolio with fundamental and technical analysis from our multi-agent system.'
                }
              </p>
            </div>
            <PromptInput onSubmit={handleGenerate} isLoading={isLoading} mode={mode} />
          </div>
        </main>
      </div>
    </>
  );
};

export default Index;
