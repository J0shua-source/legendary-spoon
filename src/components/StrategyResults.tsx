import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { EquityCurveChart } from "./charts/EquityCurveChart";
import { ReturnsDistributionChart } from "./charts/ReturnsDistributionChart";
import { RollingMetricsChart } from "./charts/RollingMetricsChart";
import { WinLossAnalysisChart } from "./charts/WinLossAnalysisChart";
import { CorrelationHeatmap } from "./charts/CorrelationHeatmap";
import { VolatilityChart } from "./charts/VolatilityChart";
import { RiskMetricsCard } from "./charts/RiskMetricsCard";

interface Signal {
  timestamp: number;
  type: 'BUY' | 'SELL';
  price: number;
  reason: string;
}

interface Metrics {
  totalReturn: string;
  winRate: string;
  maxDrawdown: string;
  sharpeRatio: string;
  totalTrades: number;
}

interface ChartData {
  equityCurve?: Array<{ date: string; value: number; drawdown: number; benchmark: number }>;
  returnsDistribution?: Array<{ bin: string; count: number }>;
  rollingSharpe?: Array<{ date: string; sharpe: number }>;
  winLossAnalysis?: Array<{ period: string; wins: number; losses: number; avgWin: number; avgLoss: number }>;
  correlationMatrix?: Record<string, number>;
  volatility?: Array<{ date: string; realized: number; implied?: number }>;
  riskMetrics?: { sharpe: number; sortino: number; calmar: number; information: number };
}

interface StrategyResultsProps {
  signals: Signal[];
  metrics: Metrics;
  chartData?: ChartData;
}

export const StrategyResults = ({ signals, metrics, chartData }: StrategyResultsProps) => {
  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleDateString();
  };

  return (
    <div className="h-full flex flex-col gap-6 p-6">
      {/* Metrics Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-4 bg-card border-border">
          <span className="text-xs text-muted-foreground block mb-2">Total Return</span>
          <p className="text-2xl font-bold text-foreground">
            {metrics.totalReturn}%
          </p>
        </Card>

        <Card className="p-4 bg-card border-border">
          <span className="text-xs text-muted-foreground block mb-2">Win Rate</span>
          <p className="text-2xl font-bold text-foreground">{metrics.winRate}%</p>
        </Card>

        <Card className="p-4 bg-card border-border">
          <span className="text-xs text-muted-foreground block mb-2">Sharpe Ratio</span>
          <p className="text-2xl font-bold text-foreground">{metrics.sharpeRatio}</p>
        </Card>

        <Card className="p-4 bg-card border-border">
          <span className="text-xs text-muted-foreground block mb-2">Max Drawdown</span>
          <p className="text-2xl font-bold text-foreground">{metrics.maxDrawdown}%</p>
        </Card>
      </div>

      {/* Institutional-Grade Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {chartData?.equityCurve && chartData.equityCurve.length > 0 && (
          <EquityCurveChart data={chartData.equityCurve} />
        )}

        {chartData?.returnsDistribution && chartData.returnsDistribution.length > 0 && (
          <ReturnsDistributionChart data={chartData.returnsDistribution} />
        )}

        {chartData?.rollingSharpe && chartData.rollingSharpe.length > 0 && (
          <RollingMetricsChart data={chartData.rollingSharpe} />
        )}

        {chartData?.winLossAnalysis && chartData.winLossAnalysis.length > 0 && (
          <WinLossAnalysisChart data={chartData.winLossAnalysis} />
        )}

        {chartData?.correlationMatrix && Object.keys(chartData.correlationMatrix).length > 0 && (
          <CorrelationHeatmap data={chartData.correlationMatrix} />
        )}

        {chartData?.volatility && chartData.volatility.length > 0 && (
          <VolatilityChart data={chartData.volatility} />
        )}

        {chartData?.riskMetrics && (
          <RiskMetricsCard data={chartData.riskMetrics} />
        )}
      </div>

      {/* Signals List */}
      <Card className="bg-card border-border flex-1">
        <div className="p-4 border-b border-border">
          <h3 className="text-lg font-semibold text-foreground">
            Trade Signals ({metrics.totalTrades} trades)
          </h3>
        </div>
        <ScrollArea className="h-[300px]">
          <div className="p-4 space-y-3">
            {signals.map((signal, index) => (
              <div
                key={index}
                className="flex items-center justify-between p-3 rounded-lg bg-secondary border border-border"
              >
                <div className="flex items-center gap-3">
                  <Badge
                    variant={signal.type === 'BUY' ? 'default' : 'destructive'}
                    className={signal.type === 'BUY' ? 'bg-success' : ''}
                  >
                    {signal.type}
                  </Badge>
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      ${signal.price.toFixed(2)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(signal.timestamp)}
                    </p>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground max-w-[200px] text-right">
                  {signal.reason}
                </p>
              </div>
            ))}
          </div>
        </ScrollArea>
      </Card>
    </div>
  );
};
