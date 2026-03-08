import { useState } from "react";
import { GameCard } from "@/components/GameCard";
import { GameLobby } from "@/components/GameLobby";
import { TicTacToe } from "@/components/games/TicTacToe";
import { Battleship } from "@/components/games/Battleship";
import { ConnectFour } from "@/components/games/ConnectFour";
import { Grid3X3, Crosshair, Circle, Gamepad2 } from "lucide-react";
import { SettingsDrawer } from "@/components/SettingsDrawer";
import { usePeer } from "@/hooks/usePeer";

type GameType = "lobby" | "tictactoe" | "battleship" | "connectfour";
type GameMode = "select" | "lobby" | "local" | "online";

const Index = () => {
  const [currentGame, setCurrentGame] = useState<GameType>("lobby");
  const [gameMode, setGameMode] = useState<GameMode>("select");

  const peer = usePeer((data) => {
    // Handle game start message from guest perspective
    if (data && typeof data === "object" && "type" in data) {
      const msg = data as { type: string };
      if (msg.type === "start") {
        setGameMode("online");
      }
    }
  });

  const handleSelectGame = (game: GameType) => {
    setCurrentGame(game);
    setGameMode("lobby");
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

  // Render game with appropriate mode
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

    return null;
  };

  // Show game lobby for connection
  if (gameMode === "lobby" && currentGame !== "lobby") {
    const gameNames: Record<GameType, string> = {
      lobby: "",
      tictactoe: "Tic Tac Toe",
      battleship: "Battleship",
      connectfour: "Connect Four",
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

  // Show active game
  if (gameMode === "local" || gameMode === "online") {
    return renderGame();
  }

  // Main lobby
  return (
    <div className="min-h-screen bg-hero-gradient">
      {/* Header */}
      <header className="p-6 pt-10">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-game-gradient border border-primary/30 flex items-center justify-center animate-float">
              <Gamepad2 className="w-5 h-5 text-primary" />
            </div>
            <h1 className="font-display font-bold text-2xl text-glow">
              Party Games
            </h1>
          </div>
          <SettingsDrawer />
        </div>
        <p className="text-muted-foreground">
          Play with friends via peer-to-peer
        </p>
      </header>

      {/* Games List */}
      <main className="px-4 pb-8 space-y-3">
        <GameCard
          title="Tic Tac Toe"
          description="Classic X's and O's"
          icon={<Grid3X3 className="w-6 h-6" />}
          players="2 Players"
          onClick={() => handleSelectGame("tictactoe")}
          accentColor="primary"
        />
        
        <GameCard
          title="Connect Four"
          description="Drop discs to connect"
          icon={<Circle className="w-6 h-6" />}
          players="2 Players"
          onClick={() => handleSelectGame("connectfour")}
          accentColor="accent"
        />

        <GameCard
          title="Battleship"
          description="Sink the enemy fleet"
          icon={<Crosshair className="w-6 h-6" />}
          players="2 Players"
          onClick={() => handleSelectGame("battleship")}
          accentColor="primary"
        />
      </main>

      {/* Footer */}
      <footer className="fixed bottom-0 left-0 right-0 p-4 text-center">
        <p className="text-xs text-muted-foreground/60">
          Peer-to-Peer • No server needed
        </p>
      </footer>
    </div>
  );
};

export default Index;
