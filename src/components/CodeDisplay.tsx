import { useState } from "react";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface CodeDisplayProps {
  files: Record<string, string>;
  name: string;
  description: string;
}

const FILE_DESCRIPTIONS: Record<string, string> = {
  'config.py': 'Configuration & Parameters',
  'data_retrieval.py': 'Market Data Management',
  'indicators.py': 'Technical Indicators',
  'strategy.py': 'Core Strategy Logic',
  'backtest.py': 'Backtesting Engine',
  'visualization.py': 'Charts & Analytics',
  'main.py': 'Main Entry Point',
  'requirements.txt': 'Python Dependencies',
};

export const CodeDisplay = ({ files, name, description }: CodeDisplayProps) => {
  const fileNames = Object.keys(files);
  const [activeFile, setActiveFile] = useState(fileNames[0] || 'main.py');

  return (
    <Card className="h-full bg-card border-border">
      <div className="p-6 border-b border-border">
        <h2 className="text-xl font-semibold text-foreground mb-2">{name}</h2>
        <p className="text-sm text-muted-foreground mb-3">{description}</p>
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="text-xs">
            Python 3.8+
          </Badge>
          <Badge variant="outline" className="text-xs">
            {fileNames.length} files
          </Badge>
        </div>
      </div>

      <Tabs value={activeFile} onValueChange={setActiveFile} className="h-[calc(100%-140px)]">
        <div className="px-4 pt-4 border-b border-border">
          <ScrollArea className="w-full">
            <TabsList className="inline-flex w-max min-w-full bg-secondary">
              {fileNames.map((fileName) => (
                <TabsTrigger
                  key={fileName}
                  value={fileName}
                  className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground text-xs"
                >
                  {fileName}
                </TabsTrigger>
              ))}
            </TabsList>
          </ScrollArea>
        </div>

        <div className="h-[calc(100%-60px)]">
          {fileNames.map((fileName) => (
            <TabsContent
              key={fileName}
              value={fileName}
              className="h-full m-0 data-[state=inactive]:hidden"
            >
              <div className="p-4 border-b border-border bg-secondary">
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-medium text-foreground">{fileName}</span>
                  <span className="text-muted-foreground">•</span>
                  <span className="text-muted-foreground text-xs">
                    {FILE_DESCRIPTIONS[fileName] || 'Source File'}
                  </span>
                </div>
              </div>
              <ScrollArea className="h-[calc(100%-60px)]">
                <pre className="p-6 text-sm">
                  <code className="text-foreground font-mono leading-relaxed">
                    {files[fileName]}
                  </code>
                </pre>
              </ScrollArea>
            </TabsContent>
          ))}
        </div>
      </Tabs>
    </Card>
  );
};
