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
import { Grid3X3, Crosshair, Circle, Disc, Gamepad2, Zap, Crown, Bomb, Worm } from "lucide-react";
import { SettingsDrawer } from "@/components/SettingsDrawer";
import { usePeer } from "@/hooks/usePeer";

type GameType = "lobby" | "tictactoe" | "battleship" | "connectfour" | "reversi" | "checkers" | "minesweeper" | "snake";
type GameMode = "select" | "lobby" | "local" | "online";

const SINGLE_PLAYER_GAMES: GameType[] = ["minesweeper", "snake"];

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

  const handleLocalPlay = () => {
    setGameMode("local");
  };

  const handleOnlineStart = () => {
    setGameMode("online");
  };

  const handleBack = () => {
    peer.disconnect();
    setCurrentGame("lobby");
    setGameMode("select");
  };

  const renderGame = () => {
    const isOnline = gameMode === "online";

    if (currentGame === "tictactoe") {
      return (
        <TicTacToe 
          onBack={handleBack} 
          isOnline={isOnline}
          isHost={peer.isHost}
          sendData={isOnline ? peer.sendData : undefined}
          lastMessage={peer.lastMessage}
        />
      );
    }

    if (currentGame === "connectfour") {
      return (
        <ConnectFour 
          onBack={handleBack}
          isOnline={isOnline}
          isHost={peer.isHost}
          sendData={isOnline ? peer.sendData : undefined}
          lastMessage={peer.lastMessage}
        />
      );
    }

    if (currentGame === "battleship") {
      return (
        <Battleship
          onBack={handleBack}
          isOnline={isOnline}
          isHost={peer.isHost}
          sendData={isOnline ? peer.sendData : undefined}
          lastMessage={peer.lastMessage}
        />
      );
    }

    if (currentGame === "reversi") {
      return (
        <Reversi
          onBack={handleBack}
          isOnline={isOnline}
          isHost={peer.isHost}
          sendData={isOnline ? peer.sendData : undefined}
          lastMessage={peer.lastMessage}
        />
      );
    }

    if (currentGame === "checkers") {
      return (
        <Checkers
          onBack={handleBack}
          isOnline={isOnline}
          isHost={peer.isHost}
          sendData={isOnline ? peer.sendData : undefined}
          lastMessage={peer.lastMessage}
        />
      );
    }

    if (currentGame === "minesweeper") {
      return <Minesweeper onBack={handleBack} />;
    }

    if (currentGame === "snake") {
      return <Snake onBack={handleBack} />;
    }

    return null;
  };

  if (gameMode === "lobby" && currentGame !== "lobby") {
    const gameNames: Record<GameType, string> = {
      lobby: "",
      tictactoe: "Tic Tac Toe",
      battleship: "Battleship",
      connectfour: "Connect Four",
      reversi: "Reversi",
      checkers: "Checkers",
      minesweeper: "Minesweeper",
      snake: "Snake",
    };

    return (
      <GameLobby
        gameName={gameNames[currentGame]}
        onBack={handleBack}
        onLocalPlay={handleLocalPlay}
        onGameStart={handleOnlineStart}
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

  // Main lobby
  return (
    <div className="min-h-screen bg-hero-gradient bg-dot-grid relative overflow-hidden">
      {/* Ambient glow orbs */}
      <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] rounded-full bg-primary/5 blur-[100px] pointer-events-none" />
      <div className="absolute bottom-[-20%] right-[-10%] w-[40%] h-[40%] rounded-full bg-accent/5 blur-[100px] pointer-events-none" />

      {/* Header */}
      <header className="relative z-10 p-6 pt-10">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-game-gradient border border-primary/30 flex items-center justify-center animate-float">
              <Gamepad2 className="w-5 h-5 text-primary" />
            </div>
            <div>
              <h1 className="font-display font-bold text-2xl text-glow">
                Party Games
              </h1>
              <p className="text-xs text-muted-foreground flex items-center gap-1">
                <Zap className="w-3 h-3 text-primary" />
                Peer-to-peer multiplayer
              </p>
            </div>
          </div>
          <SettingsDrawer />
        </div>
      </header>

      {/* Games List */}
      <main className="relative z-10 px-4 pb-8 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground/70 px-1 mb-1">
          Choose a game
        </p>
        <div className="animate-slide-in-bottom stagger-1">
          <GameCard
            title="Tic Tac Toe"
            description="Classic X's and O's"
            icon={<Grid3X3 className="w-6 h-6" />}
            players="2 Players"
            onClick={() => handleSelectGame("tictactoe")}
            accentColor="primary"
          />
        </div>
        
        <div className="animate-slide-in-bottom stagger-2">
          <GameCard
            title="Connect Four"
            description="Drop discs to connect"
            icon={<Circle className="w-6 h-6" />}
            players="2 Players"
            onClick={() => handleSelectGame("connectfour")}
            accentColor="accent"
          />
        </div>

        <div className="animate-slide-in-bottom stagger-3">
          <GameCard
            title="Battleship"
            description="Sink the enemy fleet"
            icon={<Crosshair className="w-6 h-6" />}
            players="2 Players"
            onClick={() => handleSelectGame("battleship")}
            accentColor="primary"
          />
        </div>

        <div className="animate-slide-in-bottom stagger-4">
          <GameCard
            title="Reversi"
            description="Flip & conquer the board"
            icon={<Disc className="w-6 h-6" />}
            players="2 Players"
            onClick={() => handleSelectGame("reversi")}
            accentColor="accent"
          />
        </div>

        <div className="animate-slide-in-bottom stagger-4">
          <GameCard
            title="Checkers"
            description="Jump & king your way to victory"
            icon={<Crown className="w-6 h-6" />}
            players="2 Players"
            onClick={() => handleSelectGame("checkers")}
            accentColor="primary"
          />
        </div>

        <div className="animate-slide-in-bottom stagger-4">
          <GameCard
            title="Minesweeper"
            description="Clear the minefield"
            icon={<Bomb className="w-6 h-6" />}
            players="1 Player"
            onClick={() => handleSelectGame("minesweeper")}
            accentColor="accent"
          />
        </div>

        <div className="animate-slide-in-bottom stagger-4">
          <GameCard
            title="Snake"
            description="Eat, grow, don't crash"
            icon={<Worm className="w-6 h-6" />}
            players="1 Player"
            onClick={() => handleSelectGame("snake")}
            accentColor="primary"
          />
        </div>
      </main>

      {/* Footer */}
      <footer className="fixed bottom-0 left-0 right-0 p-4 text-center z-10">
        <p className="text-[10px] text-muted-foreground/40 font-mono tracking-wider">
          P2P • NO SERVER • ZERO LATENCY
        </p>
      </footer>
    </div>
  );
};

export default Index;
