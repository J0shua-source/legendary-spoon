import { Card } from "@/components/ui/card";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

interface FactorExposureChartProps {
  data: {
    value: number;
    growth: number;
    momentum: number;
    quality: number;
    size: number;
  };
}

export const FactorExposureChart = ({ data }: FactorExposureChartProps) => {
  const chartData = [
    { factor: 'Value', exposure: data.value },
    { factor: 'Growth', exposure: data.growth },
    { factor: 'Momentum', exposure: data.momentum },
    { factor: 'Quality', exposure: data.quality },
    { factor: 'Size', exposure: data.size },
  ];

  return (
    <Card className="p-6 bg-card border-border">
      <h3 className="text-sm font-semibold mb-4 text-foreground">Factor Exposure</h3>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis
            dataKey="factor"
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
          <Bar dataKey="exposure" fill="hsl(var(--foreground))" />
        </BarChart>
      </ResponsiveContainer>
    </Card>
  );
};
