import { Card } from "@/components/ui/card";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";

interface WinLossAnalysisChartProps {
  data: Array<{
    period: string;
    wins: number;
    losses: number;
    avgWin: number;
    avgLoss: number;
  }>;
}

export const WinLossAnalysisChart = ({ data }: WinLossAnalysisChartProps) => {
  return (
    <Card className="p-6 bg-card border-border">
      <h3 className="text-sm font-semibold mb-4 text-foreground">Win/Loss Analysis by Period</h3>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis
            dataKey="period"
            stroke="hsl(var(--muted-foreground))"
            tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
          />
          <YAxis
            stroke="hsl(var(--muted-foreground))"
            tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: 'hsl(var(--card))',
              border: '1px solid hsl(var(--border))',
              fontSize: 12,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="wins" fill="hsl(var(--foreground))" name="Winning Trades" />
          <Bar dataKey="losses" fill="hsl(var(--muted-foreground))" name="Losing Trades" />
        </BarChart>
      </ResponsiveContainer>
    </Card>
  );
};
