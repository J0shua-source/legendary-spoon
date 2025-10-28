import { Card } from "@/components/ui/card";

interface RiskMetricsCardProps {
  data: {
    sharpe: number;
    sortino: number;
    calmar: number;
    information: number;
  };
}

export const RiskMetricsCard = ({ data }: RiskMetricsCardProps) => {
  return (
    <Card className="p-6 bg-card border-border">
      <h3 className="text-sm font-semibold mb-4 text-foreground">Risk-Adjusted Metrics</h3>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <p className="text-xs text-muted-foreground mb-1">Sharpe Ratio</p>
          <p className="text-2xl font-bold text-foreground">{data.sharpe.toFixed(2)}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-1">Sortino Ratio</p>
          <p className="text-2xl font-bold text-foreground">{data.sortino.toFixed(2)}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-1">Calmar Ratio</p>
          <p className="text-2xl font-bold text-foreground">{data.calmar.toFixed(2)}</p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-1">Information Ratio</p>
          <p className="text-2xl font-bold text-foreground">{data.information.toFixed(2)}</p>
        </div>
      </div>
    </Card>
  );
};
