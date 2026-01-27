import { cn } from "@/lib/utils";

interface GameCardProps {
  title: string;
  description: string;
  icon: React.ReactNode;
  players: string;
  onClick: () => void;
  accentColor?: "primary" | "accent";
}

export function GameCard({ 
  title, 
  description, 
  icon, 
  players, 
  onClick,
  accentColor = "primary" 
}: GameCardProps) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full p-5 rounded-2xl bg-card border border-border",
        "hover:border-primary/50 transition-all duration-300",
        "flex items-center gap-4 text-left group",
        "active:scale-[0.98]",
        accentColor === "primary" ? "hover:box-glow" : "hover:box-glow-accent"
      )}
    >
      <div 
        className={cn(
          "w-14 h-14 rounded-xl flex items-center justify-center",
          "bg-game-gradient border",
          accentColor === "primary" 
            ? "border-primary/30 text-primary" 
            : "border-accent/30 text-accent",
          "group-hover:animate-float"
        )}
      >
        {icon}
      </div>
      <div className="flex-1 min-w-0">
        <h3 className="font-display font-semibold text-lg text-foreground mb-0.5">
          {title}
        </h3>
        <p className="text-sm text-muted-foreground truncate">{description}</p>
      </div>
      <div 
        className={cn(
          "text-xs font-medium px-2.5 py-1 rounded-full",
          accentColor === "primary" 
            ? "bg-primary/10 text-primary" 
            : "bg-accent/10 text-accent"
        )}
      >
        {players}
      </div>
    </button>
  );
}
