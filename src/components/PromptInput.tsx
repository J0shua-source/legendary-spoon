import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

interface PromptInputProps {
  onSubmit: (prompt: string) => void;
  isLoading: boolean;
  mode: 'algorithms' | 'portfolios';
}

export const PromptInput = ({ onSubmit, isLoading, mode }: PromptInputProps) => {
  const [prompt, setPrompt] = useState("");

  const placeholders = {
    algorithms: "Describe your algorithmic trading strategy... e.g., 'Create a momentum strategy using RSI and moving average crossovers with proper risk management'",
    portfolios: "Describe your investment theme... e.g., 'Build a portfolio focused on renewable energy companies with strong fundamentals in Europe and North America'"
  };

  const handleSubmit = () => {
    if (prompt.trim() && !isLoading) {
      onSubmit(prompt);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="w-full max-w-3xl mx-auto">
      <div className="flex gap-3">
        <Textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholders[mode]}
          className="min-h-[100px] resize-none bg-card border-border text-foreground placeholder:text-muted-foreground"
          disabled={isLoading}
        />
        <Button
          onClick={handleSubmit}
          disabled={!prompt.trim() || isLoading}
          className="bg-primary hover:bg-primary/90 px-8"
        >
          {isLoading ? 'Processing...' : 'Generate'}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground mt-3">
        Press Enter to generate • Shift + Enter for new line
      </p>
    </div>
  );
};
