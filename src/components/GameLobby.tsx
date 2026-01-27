import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Copy, Check, Loader2, Wifi, WifiOff, Home } from "lucide-react";
import { usePeer } from "@/hooks/usePeer";

interface GameLobbyProps {
  gameName: string;
  onGameStart: (isHost: boolean, sendData: <T>(data: T) => void, lastMessage: unknown) => void;
  onBack: () => void;
  onLocalPlay: () => void;
}

export function GameLobby({ gameName, onGameStart, onBack, onLocalPlay }: GameLobbyProps) {
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<"select" | "host" | "join">("select");

  const { peerId, status, isHost, hostGame, joinGame, sendData, disconnect, lastMessage } = usePeer(
    (data) => {
      // Handle initial connection confirmation
      if (data && typeof data === "object" && "type" in data && (data as { type: string }).type === "start") {
        onGameStart(isHost, sendData, lastMessage);
      }
    }
  );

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
    onGameStart(isHost, sendData, lastMessage);
  };

  // Connected - ready to start
  if (status === "connected") {
    return (
      <div className="min-h-screen bg-hero-gradient flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6 text-center animate-scale-in">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-primary/20 border border-primary/50 flex items-center justify-center box-glow">
            <Wifi className="w-8 h-8 text-primary" />
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold text-glow mb-2">Connected!</h2>
            <p className="text-muted-foreground">
              {isHost ? "Player joined your game" : "You joined the game"}
            </p>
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
      <div className="min-h-screen bg-hero-gradient flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6 text-center">
          <h2 className="font-display text-2xl font-bold">Share Code</h2>
          <p className="text-muted-foreground">
            Give this code to your friend
          </p>
          
          <button
            onClick={copyCode}
            className={cn(
              "w-full py-6 rounded-2xl bg-card border-2 border-primary/50",
              "flex items-center justify-center gap-3",
              "transition-all duration-200 hover:border-primary box-glow"
            )}
          >
            <span className="font-display text-4xl font-bold tracking-[0.3em] text-primary">
              {peerId}
            </span>
            {copied ? (
              <Check className="w-6 h-6 text-green-500" />
            ) : (
              <Copy className="w-6 h-6 text-muted-foreground" />
            )}
          </button>

          <div className="flex items-center gap-2 justify-center text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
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
      <div className="min-h-screen bg-hero-gradient flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6">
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
    <div className="min-h-screen bg-hero-gradient flex flex-col">
      <header className="flex items-center p-4">
        <Button variant="ghost" size="icon" onClick={onBack}>
          <Home className="w-5 h-5" />
        </Button>
      </header>

      <div className="flex-1 flex flex-col items-center justify-center p-6">
        <div className="w-full max-w-sm space-y-6">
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
