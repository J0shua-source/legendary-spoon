import { Card } from "@/components/ui/card";

interface CorrelationHeatmapProps {
  data: Record<string, number>;
}

export const CorrelationHeatmap = ({ data }: CorrelationHeatmapProps) => {
  return (
    <Card className="p-6 bg-card border-border">
      <h3 className="text-sm font-semibold mb-4 text-foreground">Asset Correlations</h3>
      <div className="space-y-2">
        {Object.entries(data).map(([asset, correlation]) => (
          <div key={asset} className="flex items-center justify-between">
            <span className="text-sm text-foreground">{asset}</span>
            <div className="flex items-center gap-2">
              <div className="w-32 h-4 bg-secondary">
                <div
                  className="h-full bg-foreground"
                  style={{ width: `${Math.abs(correlation) * 100}%` }}
                />
              </div>
              <span className="text-sm text-muted-foreground w-12 text-right">
                {correlation.toFixed(2)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
};
