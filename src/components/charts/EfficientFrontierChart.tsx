import { Card } from "@/components/ui/card";
import { ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from "recharts";

interface EfficientFrontierChartProps {
  data: Array<{
    risk: number;
    return: number;
    label: string;
  }>;
}

export const EfficientFrontierChart = ({ data }: EfficientFrontierChartProps) => {
  return (
    <Card className="p-6 bg-card border-border">
      <h3 className="text-sm font-semibold mb-4 text-foreground">Efficient Frontier</h3>
      <ResponsiveContainer width="100%" height={300}>
        <ScatterChart>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis
            dataKey="risk"
            name="Risk"
            stroke="hsl(var(--muted-foreground))"
            tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
            label={{ value: 'Risk (%)', position: 'insideBottom', offset: -5, fontSize: 11 }}
          />
          <YAxis
            dataKey="return"
            name="Return"
            stroke="hsl(var(--muted-foreground))"
            tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
            label={{ value: 'Return (%)', angle: -90, position: 'insideLeft', fontSize: 11 }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: 'hsl(var(--card))',
              border: '1px solid hsl(var(--border))',
              fontSize: 12,
            }}
          />
          <Scatter data={data} fill="hsl(var(--foreground))">
            {data.map((entry, index) => (
              <Cell
                key={`cell-${index}`}
                fill={entry.label === 'Current' ? 'hsl(var(--primary))' : 'hsl(var(--foreground))'}
              />
            ))}
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>
    </Card>
  );
};
