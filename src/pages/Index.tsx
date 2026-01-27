import { useState } from "react";
import { GameCard } from "@/components/GameCard";
import { TicTacToe } from "@/components/games/TicTacToe";
import { Scribble } from "@/components/games/Scribble";
import { ConnectFour } from "@/components/games/ConnectFour";
import { Grid3X3, Pencil, Circle, Gamepad2 } from "lucide-react";

type GameType = "lobby" | "tictactoe" | "scribble" | "connectfour";

const Index = () => {
  const [currentGame, setCurrentGame] = useState<GameType>("lobby");

  if (currentGame === "tictactoe") {
    return <TicTacToe onBack={() => setCurrentGame("lobby")} />;
  }

  if (currentGame === "scribble") {
    return <Scribble onBack={() => setCurrentGame("lobby")} />;
  }

  if (currentGame === "connectfour") {
    return <ConnectFour onBack={() => setCurrentGame("lobby")} />;
  }

  return (
    <div className="min-h-screen bg-hero-gradient">
      {/* Header */}
      <header className="p-6 pt-10">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-10 h-10 rounded-xl bg-game-gradient border border-primary/30 flex items-center justify-center animate-float">
            <Gamepad2 className="w-5 h-5 text-primary" />
          </div>
          <h1 className="font-display font-bold text-2xl text-glow">
            Party Games
          </h1>
        </div>
        <p className="text-muted-foreground">
          Pass & Play with friends — no internet needed
        </p>
      </header>

      {/* Games List */}
      <main className="px-4 pb-8 space-y-3">
        <GameCard
          title="Tic Tac Toe"
          description="Classic X's and O's"
          icon={<Grid3X3 className="w-6 h-6" />}
          players="2 Players"
          onClick={() => setCurrentGame("tictactoe")}
          accentColor="primary"
        />
        
        <GameCard
          title="Connect Four"
          description="Drop discs to connect"
          icon={<Circle className="w-6 h-6" />}
          players="2 Players"
          onClick={() => setCurrentGame("connectfour")}
          accentColor="accent"
        />

        <GameCard
          title="Scribble"
          description="Draw & guess together"
          icon={<Pencil className="w-6 h-6" />}
          players="2+ Players"
          onClick={() => setCurrentGame("scribble")}
          accentColor="primary"
        />
      </main>

      {/* Footer */}
      <footer className="fixed bottom-0 left-0 right-0 p-4 text-center">
        <p className="text-xs text-muted-foreground/60">
          100% Offline • Pass the device to play
        </p>
      </footer>
    </div>
  );
};

export default Index;
