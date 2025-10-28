import { Card } from "@/components/ui/card";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

interface ScenarioAnalysisChartProps {
  data: {
    crisis2008: number;
    covid: number;
    rateHike: number;
    recession: number;
    expansion: number;
  };
}

export const ScenarioAnalysisChart = ({ data }: ScenarioAnalysisChartProps) => {
  const chartData = [
    { scenario: '2008 Crisis', return: data.crisis2008 },
    { scenario: 'COVID-19', return: data.covid },
    { scenario: 'Rate Hike', return: data.rateHike },
    { scenario: 'Recession', return: data.recession },
    { scenario: 'Expansion', return: data.expansion },
  ];

  return (
    <Card className="p-6 bg-card border-border">
      <h3 className="text-sm font-semibold mb-4 text-foreground">Scenario Analysis</h3>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis
            dataKey="scenario"
            stroke="hsl(var(--muted-foreground))"
            tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
            angle={-15}
            textAnchor="end"
            height={80}
          />
          <YAxis
            stroke="hsl(var(--muted-foreground))"
            tick={{ fill: 'hsl(var(--muted-foreground))', fontSize: 11 }}
            label={{ value: 'Expected Return (%)', angle: -90, position: 'insideLeft', fontSize: 11 }}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: 'hsl(var(--card))',
              border: '1px solid hsl(var(--border))',
              fontSize: 12,
            }}
          />
          <Bar dataKey="return" fill="hsl(var(--foreground))" />
        </BarChart>
      </ResponsiveContainer>
    </Card>
  );
};
