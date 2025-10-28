import { Card } from "@/components/ui/card";

interface CorrelationMatrixChartProps {
  data: number[][];
  labels: string[];
}

export const CorrelationMatrixChart = ({ data, labels }: CorrelationMatrixChartProps) => {
  const getColor = (value: number) => {
    const intensity = Math.abs(value);
    if (value >= 0) {
      return `rgba(0, 0, 0, ${intensity})`;
    } else {
      return `rgba(128, 128, 128, ${intensity})`;
    }
  };

  return (
    <Card className="p-6 bg-card border-border">
      <h3 className="text-sm font-semibold mb-4 text-foreground">Correlation Matrix</h3>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="border border-border p-2 text-xs"></th>
              {labels.map((label, i) => (
                <th key={i} className="border border-border p-2 text-xs font-semibold text-foreground">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row, i) => (
              <tr key={i}>
                <th className="border border-border p-2 text-xs font-semibold text-foreground">
                  {labels[i]}
                </th>
                {row.map((value, j) => (
                  <td
                    key={j}
                    className="border border-border p-2 text-xs text-center"
                    style={{ backgroundColor: getColor(value) }}
                  >
                    <span className={value < 0 ? 'text-white' : 'text-foreground'}>
                      {value.toFixed(2)}
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
};
