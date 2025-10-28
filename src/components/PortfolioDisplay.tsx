import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { EfficientFrontierChart } from "./charts/EfficientFrontierChart";
import { FactorExposureChart } from "./charts/FactorExposureChart";
import { RollingBetaChart } from "./charts/RollingBetaChart";
import { ScenarioAnalysisChart } from "./charts/ScenarioAnalysisChart";
import { CorrelationMatrixChart } from "./charts/CorrelationMatrixChart";

interface Holding {
  ticker: string;
  companyName: string;
  price: number;
  allocation: number;
  sector: string;
  rationale: string;
}

interface ChartData {
  efficientFrontier?: Array<{ risk: number; return: number; label: string }>;
  correlationMatrix?: number[][];
  factorExposure?: { value: number; growth: number; momentum: number; quality: number; size: number };
  rollingBeta?: Array<{ date: string; beta: number }>;
  scenarioAnalysis?: { crisis2008: number; covid: number; rateHike: number; recession: number; expansion: number };
}

interface Portfolio {
  portfolioName: string;
  description: string;
  totalValue: number;
  holdings: Holding[];
  riskProfile: string;
  expectedReturn: string;
  diversification: {
    sectors: Record<string, number>;
    geography: Record<string, number>;
  };
  chartData?: ChartData;
}

interface PortfolioDisplayProps {
  portfolio: Portfolio;
}

const SECTOR_COLORS = [
  "hsl(0, 0%, 0%)",
  "hsl(0, 0%, 20%)",
  "hsl(0, 0%, 40%)",
  "hsl(0, 0%, 60%)",
  "hsl(0, 0%, 80%)",
  "hsl(0, 0%, 90%)",
  "hsl(0, 0%, 95%)",
];

export const PortfolioDisplay = ({ portfolio }: PortfolioDisplayProps) => {
  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
    }).format(value);
  };

  const sectorData = Object.entries(portfolio.diversification.sectors).map(([sector, value], index) => ({
    name: sector,
    value: value,
    color: SECTOR_COLORS[index % SECTOR_COLORS.length]
  }));

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <Card className="p-6 bg-card border-border">
        <div className="flex items-start justify-between mb-4">
          <div>
            <h2 className="text-2xl font-bold text-foreground mb-2">
              {portfolio.portfolioName}
            </h2>
            <p className="text-muted-foreground">{portfolio.description}</p>
          </div>
          <Badge variant="outline">
            {portfolio.riskProfile}
          </Badge>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-6 mt-6 pt-6 border-t border-border">
          <div>
            <p className="text-xs text-muted-foreground mb-1">Portfolio Value</p>
            <p className="text-2xl font-bold text-foreground">
              {formatCurrency(portfolio.totalValue)}
            </p>
          </div>

          <div>
            <p className="text-xs text-muted-foreground mb-1">Expected Return</p>
            <p className="text-2xl font-bold text-foreground">
              {portfolio.expectedReturn}
            </p>
          </div>

          <div>
            <p className="text-xs text-muted-foreground mb-1">Holdings</p>
            <p className="text-2xl font-bold text-foreground">
              {portfolio.holdings.length}
            </p>
          </div>
        </div>
      </Card>

      {/* Holdings List */}
      <Card className="bg-card border-border">
        <div className="p-4 border-b border-border">
          <h3 className="text-sm font-semibold text-foreground">Portfolio Holdings</h3>
        </div>
        <ScrollArea className="h-[500px]">
          <div className="p-4 space-y-3">
            {portfolio.holdings.map((holding, index) => {
              const positionValue = (portfolio.totalValue * holding.allocation) / 100;
              const shares = Math.floor(positionValue / holding.price);

              return (
                <div
                  key={index}
                  className="p-4 bg-secondary border border-border"
                >
                  <div className="flex items-start justify-between mb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-foreground text-lg">
                          {holding.ticker}
                        </h4>
                        <Badge variant="outline" className="text-xs">
                          {holding.sector}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground mt-1">
                        {holding.companyName}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-bold text-foreground">
                        {holding.allocation.toFixed(1)}%
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 mb-3 text-sm">
                    <div>
                      <p className="text-muted-foreground text-xs">Price</p>
                      <p className="font-semibold text-foreground">
                        {formatCurrency(holding.price)}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground text-xs">Shares</p>
                      <p className="font-semibold text-foreground">{shares}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground text-xs">Value</p>
                      <p className="font-semibold text-foreground">
                        {formatCurrency(positionValue)}
                      </p>
                    </div>
                  </div>

                  <p className="text-xs text-muted-foreground border-t border-border pt-2">
                    {holding.rationale}
                  </p>
                </div>
              );
            })}
          </div>
        </ScrollArea>
      </Card>

      {/* Institutional-Grade Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {portfolio.chartData?.efficientFrontier && portfolio.chartData.efficientFrontier.length > 0 && (
          <EfficientFrontierChart data={portfolio.chartData.efficientFrontier} />
        )}

        {portfolio.chartData?.factorExposure && (
          <FactorExposureChart data={portfolio.chartData.factorExposure} />
        )}

        {portfolio.chartData?.rollingBeta && portfolio.chartData.rollingBeta.length > 0 && (
          <RollingBetaChart data={portfolio.chartData.rollingBeta} />
        )}

        {portfolio.chartData?.scenarioAnalysis && (
          <ScenarioAnalysisChart data={portfolio.chartData.scenarioAnalysis} />
        )}

        {portfolio.chartData?.correlationMatrix && portfolio.chartData.correlationMatrix.length > 0 && (
          <CorrelationMatrixChart
            data={portfolio.chartData.correlationMatrix}
            labels={portfolio.holdings.slice(0, portfolio.chartData.correlationMatrix.length).map(h => h.ticker)}
          />
        )}

        {/* Sector Allocation */}
        <Card className="p-6 bg-card border-border">
          <h3 className="text-sm font-semibold mb-4 text-foreground">Sector Allocation</h3>
          <ResponsiveContainer width="100%" height={300}>
            <PieChart>
              <Pie
                data={sectorData}
                cx="50%"
                cy="50%"
                labelLine={false}
                label={({ name, percent }) => `${name}: ${(percent * 100).toFixed(0)}%`}
                outerRadius={80}
                fill="#8884d8"
                dataKey="value"
              >
                {sectorData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </Card>

        {/* Geographic Allocation */}
        <Card className="p-6 bg-card border-border">
          <h3 className="text-sm font-semibold text-foreground mb-4">
            Geographic Allocation
          </h3>
          <div className="space-y-3">
            {Object.entries(portfolio.diversification.geography).map(([region, percent]) => (
              <div key={region}>
                <div className="flex justify-between mb-1">
                  <span className="text-sm text-foreground">{region}</span>
                  <span className="text-sm font-semibold text-foreground">{percent}%</span>
                </div>
                <div className="w-full bg-secondary h-2">
                  <div
                    className="bg-foreground h-2"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
};
