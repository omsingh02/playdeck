import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConnectionNotice } from "@/components/ConnectionNotice";
import { cn } from "@/lib/utils";
import { Copy, Check, Loader2, Wifi, WifiOff, ArrowLeft, Share2, AlertCircle } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import type { ConnectionStatus } from "@/hooks/usePeer";
import { useFeedback } from "@/lib/feedback/useFeedback";
import type { ConnectionError } from "@/lib/net/errors";
import { normalizeRoomCode } from "@/lib/net/roomCode";

interface GameLobbyProps {
  gameName: string;
  onGameStart: () => void;
  onBack: () => void;
  onLocalPlay: () => void;
  peerId: string | null;
  status: ConnectionStatus;
  /** Why the last attempt failed, until the next attempt or a disconnect. */
  lastError: ConnectionError | null;
  isHost: boolean;
  hostGame: () => void;
  joinGame: (code: string) => void;
  sendData: (data: unknown) => void;
  disconnect: () => void;
}

export function GameLobby({
  gameName,
  onGameStart,
  onBack,
  onLocalPlay,
  peerId,
  status,
  lastError,
  isHost,
  hostGame,
  joinGame,
  sendData,
  disconnect,
}: GameLobbyProps) {
  const [joinCode, setJoinCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [mode, setMode] = useState<"select" | "host" | "join">("select");
  const prevStatusRef = useRef<ConnectionStatus>(status);
  const { vibrate: haptic } = useFeedback();

  useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status;
    if (prev !== "connected" && status === "connected") haptic([12, 40, 12]);
  }, [status, haptic]);

  // Drops any half-open connection first, so the error is cleared and the
  // matchmaking server is not left holding a room nobody will play in.
  const playHere = () => {
    disconnect();
    onLocalPlay();
  };

  const handleHost = () => {
    haptic(6);
    setMode("host");
    hostGame();
  };

  const handleJoin = () => {
    if (joinCode.length !== 4) return;
    haptic(6);
    joinGame(joinCode);
  };

  const copyCode = async () => {
    if (!peerId) return;
    haptic(8);
    const link = window.location.href;
    const shareText = `Join my ${gameName} game on Playdeck — code: ${peerId}`;
    try {
      if (typeof navigator !== "undefined" && "share" in navigator) {
        await navigator.share({ title: `${gameName} invite`, text: shareText, url: link });
        return;
      }
    } catch { /* user cancelled or share failed — fall through to clipboard */ }
    try {
      await navigator.clipboard.writeText(`${shareText} ${link}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "Copy failed", description: "Long-press the code to copy it manually." });
    }
  };

  const startGame = () => {
    haptic(10);
    sendData({ type: "start" });
    onGameStart();
  };

  const screen = "min-h-[100dvh] flex flex-col";
  const safePad = { paddingTop: "max(env(safe-area-inset-top), 1rem)" };

  // -------- Connected --------
  if (status === "connected" || status === "reconnecting") {
    const reconnecting = status === "reconnecting";
    return (
      <div className={screen}>
        <Header onBack={() => { disconnect(); }} label="Leave room" />
        <div className="flex-1 flex items-center justify-center px-6 pb-8">
          <div className="w-full max-w-sm space-y-7 text-center animate-slide-in-bottom">
            <div className={cn(
              "w-20 h-20 mx-auto rounded-3xl border flex items-center justify-center transition-colors",
              reconnecting
                ? "bg-destructive/15 border-destructive/40"
                : "bg-primary/15 border-primary/40 box-glow"
            )}>
              {reconnecting
                ? <Loader2 className="w-9 h-9 text-destructive animate-spin" />
                : <Wifi className="w-9 h-9 text-primary" />}
            </div>
            <div>
              <h2 className="font-display text-2xl font-bold mb-1.5">
                {reconnecting ? "Reconnecting…" : "Connected"}
              </h2>
              <p className="text-sm text-muted-foreground">
                {reconnecting
                  ? "Hang tight — trying to restore the link."
                  : isHost ? "Your friend just joined." : "You're in the room."}
              </p>
            </div>

            {!reconnecting && (
              <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-primary" />
                </span>
                Live · peer-to-peer
              </div>
            )}

            {isHost ? (
              <Button onClick={startGame} className="w-full min-h-14 text-base" size="lg" disabled={reconnecting}>
                Start Game
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground animate-pulse">
                {reconnecting ? "Waiting on the host…" : "Waiting for host to start…"}
              </p>
            )}

            <Button variant="ghost" onClick={disconnect} className="min-h-12">
              Disconnect
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // -------- Host: the room could not be created --------
  if (mode === "host" && status === "disconnected" && lastError) {
    return (
      <div className={screen}>
        <Header onBack={() => { disconnect(); setMode("select"); }} label="Back" />
        <div className="flex-1 flex items-center justify-center px-6 pb-8">
          <div className="w-full max-w-sm space-y-4 animate-slide-in-bottom">
            <ConnectionNotice error={lastError} onPlayHere={playHere} />
            <Button onClick={handleHost} className="w-full min-h-14 text-base" size="lg">
              Try again
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // -------- Host: code displayed --------
  if (mode === "host" && status === "hosting") {
    return (
      <div className={screen}>
        <Header onBack={() => { disconnect(); setMode("select"); }} label="Cancel" />
        <div className="flex-1 flex items-center justify-center px-5 pb-8">
          <div className="w-full max-w-sm space-y-7 text-center animate-slide-in-bottom">
            <div>
              <h2 className="font-display text-2xl font-bold mb-1.5">Share this code</h2>
              <p className="text-sm text-muted-foreground">
                Tap to {typeof navigator !== "undefined" && "share" in navigator ? "share" : "copy"} the invite. Your friend opens the link, taps Join and enters the code.
              </p>
            </div>

            <button
              onClick={copyCode}
              aria-label={`Share game code ${peerId ?? "loading"}`}
              className="w-full flex items-center justify-center gap-3 rounded-2xl p-2 -m-2 active:scale-[0.98] transition-transform"
              style={{ touchAction: "manipulation", WebkitTapHighlightColor: "transparent" }}
            >
              <div className="flex gap-2">
                {(peerId || "____").split("").map((char, i) => (
                  <div
                    key={i}
                    className={cn(
                      "w-[clamp(48px,14vw,60px)] h-[clamp(56px,16vw,68px)] rounded-xl border-2 border-primary/50 bg-card",
                      "flex items-center justify-center font-display text-3xl font-bold text-primary tabular-nums",
                      "transition-all duration-200 box-glow animate-fade-in-up"
                    )}
                    style={{ animationDelay: `${i * 80}ms` }}
                  >
                    {char}
                  </div>
                ))}
              </div>
              <div className="ml-1 shrink-0">
                {copied ? <Check className="w-5 h-5 text-success" /> : (
                  typeof navigator !== "undefined" && "share" in navigator
                    ? <Share2 className="w-5 h-5 text-muted-foreground" />
                    : <Copy className="w-5 h-5 text-muted-foreground" />
                )}
              </div>
            </button>

            {lastError && <ConnectionNotice error={lastError} />}

            <div className="flex items-center gap-2 justify-center text-muted-foreground">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-accent opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-accent" />
              </span>
              <span className="text-sm">Waiting for player…</span>
            </div>

            <Button
              variant="ghost"
              onClick={() => { disconnect(); setMode("select"); }}
              className="min-h-12"
            >
              Cancel
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // -------- Host: still spinning up (connecting → hosting) --------
  if (mode === "host" && status === "connecting") {
    return <ConnectingScreen label="Creating room…" onCancel={() => { disconnect(); setMode("select"); }} />;
  }

  // -------- Join --------
  if (mode === "join") {
    const connecting = status === "connecting";
    return (
      <div className={screen}>
        <Header onBack={() => { disconnect(); setMode("select"); setJoinCode(""); }} label="Back" />
        <div className="flex-1 flex items-center justify-center px-6 pb-8">
          <div className="w-full max-w-sm space-y-6 animate-slide-in-bottom">
            <div className="text-center">
              <h2 className="font-display text-2xl font-bold mb-1.5">Enter the code</h2>
              <p className="text-sm text-muted-foreground">Four characters from your friend.</p>
            </div>

            <Input
              value={joinCode}
              onChange={(e) => setJoinCode(normalizeRoomCode(e.target.value))}
              placeholder="ABCD"
              inputMode="text"
              autoCapitalize="characters"
              autoCorrect="off"
              autoComplete="one-time-code"
              spellCheck={false}
              autoFocus
              disabled={connecting}
              aria-label="Game code"
              className="text-center text-3xl font-display font-bold tracking-[0.4em] h-16 uppercase"
              maxLength={4}
              onKeyDown={(e) => { if (e.key === "Enter") handleJoin(); }}
            />

            {lastError && !connecting && <ConnectionNotice error={lastError} onPlayHere={playHere} />}

            <Button
              onClick={handleJoin}
              disabled={joinCode.length !== 4 || connecting}
              className="w-full min-h-14 text-base"
              size="lg"
            >
              {connecting ? (<><Loader2 className="w-5 h-5 animate-spin mr-2" />Connecting…</>) : "Join Game"}
            </Button>

            <p className="text-xs text-muted-foreground text-center flex items-center justify-center gap-1.5">
              <AlertCircle className="w-3 h-3" />
              Codes are case-insensitive. No 0, O, 1 or I.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // -------- Select --------
  return (
    <div className={screen}>
      <header className="flex items-center px-3 pb-2" style={safePad}>
        <Button
          variant="ghost"
          size="icon"
          onClick={onBack}
          aria-label="Back to game list"
          className="min-h-11 min-w-11"
        >
          <ArrowLeft className="w-5 h-5" />
        </Button>
      </header>

      <div className="flex-1 flex flex-col items-center justify-center px-6 pb-10">
        <div className="w-full max-w-sm space-y-5 animate-slide-in-bottom">
          <div className="text-center mb-6">
            <h2 className="font-display text-3xl font-bold text-glow mb-1.5">{gameName}</h2>
            <p className="text-sm text-muted-foreground">How do you want to play?</p>
          </div>

          <Button onClick={handleHost} variant="game" className="w-full h-20 text-lg justify-start px-5" disabled={status === "connecting"}>
            <div className="flex flex-col items-start text-left">
              <span className="font-display font-bold">Host Game</span>
              <span className="text-xs text-muted-foreground font-normal mt-0.5">Create a room & invite a friend</span>
            </div>
          </Button>

          <Button onClick={() => setMode("join")} variant="game" className="w-full h-20 text-lg justify-start px-5">
            <div className="flex flex-col items-start text-left">
              <span className="font-display font-bold">Join Game</span>
              <span className="text-xs text-muted-foreground font-normal mt-0.5">Enter a friend's code</span>
            </div>
          </Button>

          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-border" /></div>
            <div className="relative flex justify-center text-xs tracking-[0.2em] uppercase">
              <span className="bg-background px-3 text-muted-foreground">or</span>
            </div>
          </div>

          <Button onClick={playHere} variant="outline" className="w-full h-14">
            <WifiOff className="w-5 h-5 mr-2" />
            Pass &amp; Play (Offline)
          </Button>
        </div>
      </div>
    </div>
  );
}

function Header({ onBack, label }: { onBack: () => void; label: string }) {
  return (
    <header
      className="flex items-center px-3 pb-2"
      style={{ paddingTop: "max(env(safe-area-inset-top), 1rem)" }}
    >
      <Button
        variant="ghost"
        size="icon"
        onClick={onBack}
        aria-label={label}
        className="min-h-11 min-w-11"
      >
        <ArrowLeft className="w-5 h-5" />
      </Button>
    </header>
  );
}

function ConnectingScreen({ label, onCancel }: { label: string; onCancel: () => void }) {
  return (
    <div className="min-h-[100dvh] flex flex-col">
      <Header onBack={onCancel} label="Cancel" />
      <div className="flex-1 flex items-center justify-center px-6 pb-8">
        <div className="text-center space-y-5 animate-slide-in-bottom">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-primary/10 border border-primary/30 flex items-center justify-center">
            <Loader2 className="w-7 h-7 text-primary animate-spin" />
          </div>
          <p className="text-sm text-muted-foreground">{label}</p>
          <Button variant="ghost" onClick={onCancel} className="min-h-12">Cancel</Button>
        </div>
      </div>
    </div>
  );
}
