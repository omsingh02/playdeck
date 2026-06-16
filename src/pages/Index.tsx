import { useCallback, useMemo, useState, lazy, Suspense } from "react";
import { Gamepad2, Sparkles } from "lucide-react";
import { GameLobby } from "@/components/GameLobby";
import { SettingsDrawer } from "@/components/SettingsDrawer";
import { GameShell } from "@/components/GameShell";
import { HubTile } from "@/components/hub/HubTile";
import { usePeer } from "@/hooks/usePeer";
import type { GameThemeId } from "@/lib/gameThemes";

// Lazy load every game so the hub bundle stays tiny.
const TicTacToe = lazy(() => import("@/components/games/TicTacToe").then(m => ({ default: m.TicTacToe })));
const ConnectFour = lazy(() => import("@/components/games/ConnectFour").then(m => ({ default: m.ConnectFour })));
const Battleship = lazy(() => import("@/components/games/Battleship").then(m => ({ default: m.Battleship })));
const Reversi = lazy(() => import("@/components/games/Reversi").then(m => ({ default: m.Reversi })));
const Checkers = lazy(() => import("@/components/games/Checkers").then(m => ({ default: m.Checkers })));
const Minesweeper = lazy(() => import("@/components/games/Minesweeper").then(m => ({ default: m.Minesweeper })));
const Snake = lazy(() => import("@/components/games/Snake").then(m => ({ default: m.Snake })));
const SimonSays = lazy(() => import("@/components/games/SimonSays").then(m => ({ default: m.SimonSays })));
const WhackAMole = lazy(() => import("@/components/games/WhackAMole").then(m => ({ default: m.WhackAMole })));
const DotsAndBoxes = lazy(() => import("@/components/games/DotsAndBoxes").then(m => ({ default: m.DotsAndBoxes })));

type GameType = Exclude<GameThemeId, "lobby">;
type GameMode = "select" | "lobby" | "local" | "online";

const SINGLE_PLAYER_GAMES: ReadonlySet<GameType> = new Set(["minesweeper", "snake", "simon", "whackamole"]);

interface GameMeta {
  id: GameType;
  title: string;
  tagline: string;
  players: string;
  size: "sm" | "md" | "lg";
}

const GAMES: GameMeta[] = [
  { id: "battleship", title: "Battleship", tagline: "Sink the fleet", players: "2 Players", size: "lg" },
  { id: "snake", title: "Snake", tagline: "Don't crash", players: "Solo", size: "md" },
  { id: "tictactoe", title: "Tic Tac Toe", tagline: "Chalk it up", players: "2 Players", size: "sm" },
  { id: "connectfour", title: "Connect Four", tagline: "Drop & connect", players: "2 Players", size: "md" },
  { id: "simon", title: "Simon Says", tagline: "Repeat the pattern", players: "Solo", size: "lg" },
  { id: "reversi", title: "Reversi", tagline: "Flip the board", players: "2 Players", size: "sm" },
  { id: "checkers", title: "Checkers", tagline: "Crown the king", players: "2 Players", size: "md" },
  { id: "minesweeper", title: "Minesweeper", tagline: "Defuse the grid", players: "Solo", size: "sm" },
  { id: "dotsandboxes", title: "Dots & Boxes", tagline: "Claim every square", players: "2 Players", size: "md" },
  { id: "whackamole", title: "Whack-a-Mole", tagline: "Tap fast", players: "Solo", size: "sm" },
];

const Index = () => {
  const [currentGame, setCurrentGame] = useState<GameType | "lobby">("lobby");
  const [gameMode, setGameMode] = useState<GameMode>("select");

  const handlePeerMessage = useCallback((data: unknown) => {
    if (data && typeof data === "object" && "type" in data) {
      const msg = data as { type: string };
      if (msg.type === "start") setGameMode("online");
    }
  }, []);

  const peer = usePeer(handlePeerMessage);

  const handleSelectGame = useCallback((game: GameType) => {
    setCurrentGame(game);
    setGameMode(SINGLE_PLAYER_GAMES.has(game) ? "local" : "lobby");
  }, []);

  const handleBack = useCallback(() => {
    peer.disconnect();
    setCurrentGame("lobby");
    setGameMode("select");
  }, [peer]);

  const isOnline = gameMode === "online";
  const commonProps = useMemo(
    () => ({
      onBack: handleBack,
      isOnline,
      isHost: peer.isHost,
      sendData: isOnline ? peer.sendData : undefined,
      lastMessage: peer.lastMessage,
    }),
    [handleBack, isOnline, peer.isHost, peer.sendData, peer.lastMessage]
  );

  const renderGame = () => {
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

  // Lobby (before game starts)
  if (gameMode === "lobby" && currentGame !== "lobby") {
    return (
      <GameShell themeId={currentGame}>
        <GameLobby
          gameName={GAMES.find(g => g.id === currentGame)?.title ?? ""}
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
      </GameShell>
    );
  }

  // Playing
  if ((gameMode === "local" || gameMode === "online") && currentGame !== "lobby") {
    return (
      <GameShell themeId={currentGame}>
        <Suspense fallback={<LoadingScreen />}>{renderGame()}</Suspense>
      </GameShell>
    );
  }

  // Hub
  return (
    <GameShell themeId="lobby">
      <div className="min-h-screen pb-12" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <header className="px-5 pt-8 pb-6 max-w-6xl mx-auto">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-primary/40 to-accent/40 border border-white/15 flex items-center justify-center shadow-lg shadow-primary/30">
                <Gamepad2 className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="font-display font-bold text-2xl tracking-tight text-foreground">
                  Party Games
                </h1>
                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-accent" />
                  10 games · play together anywhere
                </p>
              </div>
            </div>
            <SettingsDrawer />
          </div>
        </header>

        <main className="px-4 max-w-6xl mx-auto">
          <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-muted-foreground/70 px-1 mb-3">
            Pick your arena
          </p>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 auto-rows-[160px] gap-3 md:gap-4">
            {GAMES.map((game, i) => (
              <HubTile
                key={game.id}
                id={game.id}
                title={game.title}
                tagline={game.tagline}
                players={game.players}
                size={game.size}
                index={i}
                onClick={() => handleSelectGame(game.id)}
              />
            ))}
          </div>
        </main>

        <footer className="mt-10 text-center text-[10px] text-muted-foreground/50 font-mono tracking-[0.2em]">
          P2P · NO SERVER · ZERO LATENCY
        </footer>
      </div>
    </GameShell>
  );
};

function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="w-10 h-10 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
    </div>
  );
}

export default Index;
