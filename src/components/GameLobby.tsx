import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Copy, Check, Loader2, Wifi, WifiOff, Home } from "lucide-react";

type ConnectionStatus = "disconnected" | "connecting" | "hosting" | "connected" | "reconnecting";

interface GameLobbyProps {
  gameName: string;
  onGameStart: () => void;
  onBack: () => void;
  onLocalPlay: () => void;
  peerId: string | null;
  status: ConnectionStatus;
  isHost: boolean;
  hostGame: () => void;
  joinGame: (hostId: string) => void;
  sendData: <T>(data: T) => void;
  disconnect: () => void;
}

export function GameLobby({ 
  gameName, 
  onGameStart, 
  onBack, 
  onLocalPlay,
  peerId,
  status,
  isHost,
  hostGame,
  joinGame,
  sendData,
  disconnect,
}: GameLobbyProps) {
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<"select" | "host" | "join">("select");

  const handleHost = () => {
    setMode("host");
    hostGame();
  };

  const handleJoin = () => {
    if (joinCode.length === 4) {
      joinGame(joinCode);
    }
  };

  const copyCode = async () => {
    if (peerId) {
      await navigator.clipboard.writeText(peerId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const startGame = () => {
    sendData({ type: "start" });
    onGameStart();
  };

  // Connected - ready to start
  if (status === "connected") {
    return (
      <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6 text-center animate-fade-in-up">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-primary/20 border border-primary/50 flex items-center justify-center box-glow">
            <Wifi className="w-8 h-8 text-primary" />
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold text-glow mb-2">Connected!</h2>
            <p className="text-muted-foreground">
              {isHost ? "Player joined your game" : "You joined the game"}
            </p>
          </div>

          {/* Pulsing connection dot */}
          <div className="flex items-center justify-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-primary" />
            </span>
            <span className="text-xs text-muted-foreground">Live connection</span>
          </div>

          {isHost && (
            <Button onClick={startGame} className="w-full" size="lg">
              Start Game
            </Button>
          )}
          {!isHost && (
            <p className="text-sm text-muted-foreground animate-pulse">
              Waiting for host to start...
            </p>
          )}
          <Button variant="ghost" onClick={disconnect}>
            Disconnect
          </Button>
        </div>
      </div>
    );
  }

  // Hosting - waiting for player
  if (mode === "host" && status === "hosting") {
    return (
      <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6 text-center animate-fade-in-up">
          <h2 className="font-display text-2xl font-bold">Share Code</h2>
          <p className="text-muted-foreground">
            Give this code to your friend
          </p>
          
          {/* Monospace character boxes */}
          <button onClick={copyCode} className="w-full flex items-center justify-center gap-3">
            <div className="flex gap-2">
              {(peerId || "____").split("").map((char, i) => (
                <div
                  key={i}
                  className={cn(
                    "w-14 h-16 rounded-xl border-2 border-primary/50",
                    "bg-card flex items-center justify-center",
                    "font-display text-3xl font-bold text-primary",
                    "transition-all duration-200 hover:border-primary",
                    "box-glow animate-fade-in-up",
                  )}
                  style={{ animationDelay: `${i * 80}ms` }}
                >
                  {char}
                </div>
              ))}
            </div>
            <div className="ml-1">
              {copied ? (
                <Check className="w-5 h-5 text-success" />
              ) : (
                <Copy className="w-5 h-5 text-muted-foreground" />
              )}
            </div>
          </button>

          <div className="flex items-center gap-2 justify-center text-muted-foreground">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-accent opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-accent" />
            </span>
            <span className="text-sm">Waiting for player...</span>
          </div>

          <Button variant="ghost" onClick={() => { disconnect(); setMode("select"); }}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  // Join mode
  if (mode === "join") {
    return (
      <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6 animate-fade-in-up">
          <div className="text-center">
            <h2 className="font-display text-2xl font-bold mb-2">Join Game</h2>
            <p className="text-muted-foreground">Enter your friend's code</p>
          </div>

          <Input
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 4))}
            placeholder="ABCD"
            className="text-center text-3xl font-display font-bold tracking-[0.3em] h-16 uppercase"
            maxLength={4}
          />

          <Button
            onClick={handleJoin}
            disabled={joinCode.length !== 4 || status === "connecting"}
            className="w-full"
            size="lg"
          >
            {status === "connecting" ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin mr-2" />
                Connecting...
              </>
            ) : (
              "Join"
            )}
          </Button>

          <Button variant="ghost" onClick={() => setMode("select")} className="w-full">
            Back
          </Button>
        </div>
      </div>
    );
  }

  // Mode selection
  return (
    <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col">
      <header className="flex items-center p-4">
        <Button variant="ghost" size="icon" onClick={onBack}>
          <Home className="w-5 h-5" />
        </Button>
      </header>

      <div className="flex-1 flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6 animate-fade-in-up">
          <div className="text-center mb-8">
            <h2 className="font-display text-3xl font-bold text-glow mb-2">{gameName}</h2>
            <p className="text-muted-foreground">How do you want to play?</p>
          </div>

          <Button
            onClick={handleHost}
            variant="game"
            className="w-full h-20 text-lg"
            disabled={status === "connecting"}
          >
            <div className="flex flex-col items-start">
              <span className="font-display font-bold">Host Game</span>
              <span className="text-sm text-muted-foreground font-normal">
                Create a room & invite a friend
              </span>
            </div>
          </Button>

          <Button
            onClick={() => setMode("join")}
            variant="game"
            className="w-full h-20 text-lg"
          >
            <div className="flex flex-col items-start">
              <span className="font-display font-bold">Join Game</span>
              <span className="text-sm text-muted-foreground font-normal">
                Enter a friend's code
              </span>
            </div>
          </Button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-border" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-background px-2 text-muted-foreground">or</span>
            </div>
          </div>

          <Button
            onClick={onLocalPlay}
            variant="outline"
            className="w-full h-14"
          >
            <WifiOff className="w-5 h-5 mr-2" />
            Pass & Play (Offline)
          </Button>
        </div>
      </div>
    </div>
  );
}
