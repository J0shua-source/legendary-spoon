import { Button } from "@/components/ui/button";

interface ModeToggleProps {
  mode: 'algorithms' | 'portfolios';
  onModeChange: (mode: 'algorithms' | 'portfolios') => void;
  disabled?: boolean;
}

export const ModeToggle = ({ mode, onModeChange, disabled }: ModeToggleProps) => {
  return (
    <div className="flex items-center gap-1 p-1 bg-secondary border border-border">
      <Button
        variant={mode === 'algorithms' ? 'default' : 'ghost'}
        size="sm"
        onClick={() => onModeChange('algorithms')}
        disabled={disabled}
        className={mode === 'algorithms' ? 'bg-primary hover:bg-primary/90' : 'hover:bg-card'}
      >
        Algorithms
      </Button>

      <Button
        variant={mode === 'portfolios' ? 'default' : 'ghost'}
        size="sm"
        onClick={() => onModeChange('portfolios')}
        disabled={disabled}
        className={mode === 'portfolios' ? 'bg-primary hover:bg-primary/90' : 'hover:bg-card'}
      >
        Portfolios
      </Button>
    </div>
  );
};
