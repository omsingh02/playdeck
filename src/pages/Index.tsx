import { useState } from "react";
import { GameCard } from "@/components/GameCard";
import { GameLobby } from "@/components/GameLobby";
import { TicTacToe } from "@/components/games/TicTacToe";
import { Battleship } from "@/components/games/Battleship";
import { ConnectFour } from "@/components/games/ConnectFour";
import { Reversi } from "@/components/games/Reversi";
import { Checkers } from "@/components/games/Checkers";
import { Minesweeper } from "@/components/games/Minesweeper";
import { Snake } from "@/components/games/Snake";
import { SimonSays } from "@/components/games/SimonSays";
import { WhackAMole } from "@/components/games/WhackAMole";
import { DotsAndBoxes } from "@/components/games/DotsAndBoxes";
import { Grid3X3, Crosshair, Circle, Disc, Gamepad2, Zap, Crown, Bomb, Worm, Brain, Target, Grid2X2 } from "lucide-react";
import { SettingsDrawer } from "@/components/SettingsDrawer";
import { usePeer } from "@/hooks/usePeer";

type GameType = "lobby" | "tictactoe" | "battleship" | "connectfour" | "reversi" | "checkers" | "minesweeper" | "snake" | "simon" | "whackamole" | "dotsandboxes";
type GameMode = "select" | "lobby" | "local" | "online";

const SINGLE_PLAYER_GAMES: GameType[] = ["minesweeper", "snake", "simon", "whackamole"];

const GAME_NAMES: Record<GameType, string> = {
  lobby: "",
  tictactoe: "Tic Tac Toe",
  battleship: "Battleship",
  connectfour: "Connect Four",
  reversi: "Reversi",
  checkers: "Checkers",
  minesweeper: "Minesweeper",
  snake: "Snake",
  simon: "Simon Says",
  whackamole: "Whack-a-Mole",
  dotsandboxes: "Dots & Boxes",
};

const Index = () => {
  const [currentGame, setCurrentGame] = useState<GameType>("lobby");
  const [gameMode, setGameMode] = useState<GameMode>("select");

  const peer = usePeer((data) => {
    if (data && typeof data === "object" && "type" in data) {
      const msg = data as { type: string };
      if (msg.type === "start") {
        setGameMode("online");
      }
    }
  });

  const handleSelectGame = (game: GameType) => {
    setCurrentGame(game);
    if (SINGLE_PLAYER_GAMES.includes(game)) {
      setGameMode("local");
    } else {
      setGameMode("lobby");
    }
  };

  const handleBack = () => {
    peer.disconnect();
    setCurrentGame("lobby");
    setGameMode("select");
  };

  const renderGame = () => {
    const isOnline = gameMode === "online";
    const commonProps = {
      onBack: handleBack,
      isOnline,
      isHost: peer.isHost,
      sendData: isOnline ? peer.sendData : undefined,
      lastMessage: peer.lastMessage,
    };

    switch (currentGame) {
      case "tictactoe": return <TicTacToe {...commonProps} />;
      case "connectfour": return <ConnectFour {...commonProps} />;
      case "battleship": return <Battleship {...commonProps} />;
      case "reversi": return <Reversi {...commonProps} />;
      case "checkers": return <Checkers {...commonProps} />;
      case "dotsandboxes": return <DotsAndBoxes {...commonProps} />;
      case "minesweeper": return <Minesweeper onBack={handleBack} />;
      case "snake": return <Snake onBack={handleBack} />;
      case "simon": return <SimonSays onBack={handleBack} />;
      case "whackamole": return <WhackAMole onBack={handleBack} />;
      default: return null;
    }
  };

  if (gameMode === "lobby" && currentGame !== "lobby") {
    return (
      <GameLobby
        gameName={GAME_NAMES[currentGame]}
        onBack={handleBack}
        onLocalPlay={() => setGameMode("local")}
        onGameStart={() => setGameMode("online")}
        peerId={peer.peerId}
        status={peer.status}
        isHost={peer.isHost}
        hostGame={peer.hostGame}
        joinGame={peer.joinGame}
        sendData={peer.sendData}
        disconnect={peer.disconnect}
      />
    );
  }

  if (gameMode === "local" || gameMode === "online") {
    return renderGame();
  }

  return (
    <div className="min-h-screen bg-hero-gradient bg-dot-grid relative overflow-hidden">
      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] rounded-full bg-primary/5 blur-[100px] pointer-events-none" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[40%] h-[40%] rounded-full bg-accent/5 blur-[100px] pointer-events-none" />

      <header className="relative z-10 p-6 pt-10">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-game-gradient border border-primary/30 flex items-center justify-center animate-float">
              <Gamepad2 className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h1 className="font-display font-bold text-2xl text-glow">Party Games</h1>
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <Zap className="w-3 h-3 text-primary" />
                Peer-to-peer multiplayer
              </p>
            </div>
          </div>
          <SettingsDrawer />
        </div>
      </header>

      <main className="relative z-10 px-4 pb-8 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground/70 px-1 mb-1">
          Choose a game
        </p>
        {[
          { id: "tictactoe" as GameType, title: "Tic Tac Toe", desc: "Classic X's and O's", icon: <Grid3X3 className="w-6 h-6" />, players: "2 Players", color: "primary" as const },
          { id: "connectfour" as GameType, title: "Connect Four", desc: "Drop discs to connect", icon: <Circle className="w-6 h-6" />, players: "2 Players", color: "accent" as const },
          { id: "battleship" as GameType, title: "Battleship", desc: "Sink the enemy fleet", icon: <Crosshair className="w-6 h-6" />, players: "2 Players", color: "primary" as const },
          { id: "reversi" as GameType, title: "Reversi", desc: "Flip & conquer the board", icon: <Disc className="w-6 h-6" />, players: "2 Players", color: "accent" as const },
          { id: "checkers" as GameType, title: "Checkers", desc: "Jump & king your way to victory", icon: <Crown className="w-6 h-6" />, players: "2 Players", color: "primary" as const },
          { id: "dotsandboxes" as GameType, title: "Dots & Boxes", desc: "Connect dots, claim boxes", icon: <Grid2X2 className="w-6 h-6" />, players: "2 Players", color: "accent" as const },
          { id: "minesweeper" as GameType, title: "Minesweeper", desc: "Clear the minefield", icon: <Bomb className="w-6 h-6" />, players: "1 Player", color: "primary" as const },
          { id: "snake" as GameType, title: "Snake", desc: "Eat, grow, don't crash", icon: <Worm className="w-6 h-6" />, players: "1 Player", color: "accent" as const },
          { id: "simon" as GameType, title: "Simon Says", desc: "Test your memory", icon: <Brain className="w-6 h-6" />, players: "1 Player", color: "primary" as const },
          { id: "whackamole" as GameType, title: "Whack-a-Mole", desc: "Tap the moles!", icon: <Target className="w-6 h-6" />, players: "1 Player", color: "accent" as const },
        ].map((game, i) => (
          <div key={game.id} className={`animate-slide-in-bottom stagger-${Math.min(i + 1, 4)}`}>
            <GameCard
              title={game.title}
              description={game.desc}
              icon={game.icon}
              players={game.players}
              onClick={() => handleSelectGame(game.id)}
              accentColor={game.color}
            />
          </div>
        ))}
      </main>

      <footer className="fixed bottom-0 left-0 right-0 p-4 text-center z-10">
        <p className="text-[10px] text-muted-foreground/40 font-mono tracking-wider">
          P2P • NO SERVER • ZERO LATENCY
        </p>
      </footer>
    </div>
  );
};

export default Index;
