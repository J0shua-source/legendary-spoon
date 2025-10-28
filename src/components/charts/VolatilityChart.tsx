import { Card } from "@/components/ui/card";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";

interface VolatilityChartProps {
  data: Array<{
    date: string;
    realized: number;
    implied?: number;
  }>;
}

export const VolatilityChart = ({ data }: VolatilityChartProps) => {
  return (
    <Card className="p-6 bg-card border-border">
      <h3 className="text-sm font-semibold mb-4 text-foreground">Volatility Analysis</h3>
      <ResponsiveContainer width="100%" height={300}>
        <LineChart data={data}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis
            dataKey="date"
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
          <Line
            type="monotone"
            dataKey="realized"
            stroke="hsl(var(--foreground))"
            strokeWidth={2}
            dot={false}
            name="Realized Vol"
          />
          {data[0]?.implied !== undefined && (
            <Line
              type="monotone"
              dataKey="implied"
              stroke="hsl(var(--muted-foreground))"
              strokeWidth={1}
              strokeDasharray="5 5"
              dot={false}
              name="Implied Vol"
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </Card>
  );
};
