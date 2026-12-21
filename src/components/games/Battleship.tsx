import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Anchor, Crosshair, Eye, EyeOff, Home, Radio, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RematchBanner } from "@/components/RematchBanner";
import { cn } from "@/lib/utils";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";
import { useDuoSession, type DuoSession, type MoveEvent } from "@/hooks/useDuoSession";
import {
  answerFor,
  createBattleshipEngine,
  type BattleshipState,
  type BattleshipTally,
  type Placement,
} from "@/lib/engines/battleship";
import { canCommit, commitFleet, newSalt, verdictOn, type Verdict } from "@/lib/engines/commit";
import { otherSeat, type Seat } from "@/lib/engines/types";
import { BoardGrid } from "./battleship/BoardGrid";
import { FleetSetup } from "./battleship/FleetSetup";
import { FleetStatus } from "./battleship/FleetStatus";
import { useBattleshipAudio } from "./battleship/audio";
import {
  attackGrid,
  defenseGrid,
  describeShot,
  enemyShipRows,
  fleetGrid,
  ownShipRows,
  shotStats,
} from "./battleship/utils";

interface BattleshipProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: (data: unknown) => void;
  /** `usePeer().attach`: the other player's moves and rematch messages. */
  attach?: (handler: (data: unknown) => void) => () => void;
  /** Index sets this when the players gave up on the link and chose to carry on on this device. */
  gaveUpOnline?: boolean;
}

type Sounds = ReturnType<typeof useBattleshipAudio>;
type Session = DuoSession<BattleshipState, BattleshipTally>;

const VERDICT_COPY: Record<Verdict, string> = {
  waiting: "Waiting for them to show their fleet…",
  fair: "Fair game: their fleet is the one they locked in, and every answer fit it.",
  fleet_changed: "The fleet they showed is not the one they locked in before the first shot. Don't trust this result.",
  answers_false: "Some of their answers did not fit the fleet they showed. Don't trust this result.",
};

/**
 * A Battleship round cannot move from the network to one device: the other player's fleet is on their
 * device and nowhere else. So a game is online or on one device from the moment it opens, and a dropped
 * link does not change that: the round waits, with everything on screen, for the link to come back.
 * Carrying on here is a new game, which Index starts under a new key (and says why with `gaveUpOnline`).
 */
export function Battleship({ isOnline = false, isHost = true, gaveUpOnline = false, ...rest }: BattleshipProps) {
  const [online] = useState(isOnline);
  return <BattleshipGame online={online} linkUp={isOnline} isHost={isHost} replacedOnline={gaveUpOnline} {...rest} />;
}

interface GameProps extends Omit<BattleshipProps, "isOnline" | "gaveUpOnline"> {
  online: boolean;
  /** Whether the link to the other player is up right now. */
  linkUp: boolean;
  replacedOnline: boolean;
}

function BattleshipGame({ online, linkUp, replacedOnline, onBack, isHost = true, sendData, attach }: GameProps) {
  const sounds = useBattleshipAudio();
  useAmbientMusic(true, "tense");
  const engine = useMemo(() => createBattleshipEngine({ local: !online }), [online]);

  // Sound only. The rules, the answers and the win are the engine's.
  const heard = useRef<BattleshipState["last"]>(null);
  const { playFire, playPing, playHit, playSunk, playSplash, playWin, playLose } = sounds;
  const onMove = useCallback(
    ({ state, mySeat, source }: MoveEvent<BattleshipState>) => {
      const { last, outcome } = state;
      // A commitment or a fleet reveal leaves the latest shot as it was: nothing new to hear.
      if (last === heard.current) return;
      heard.current = last;
      if (last === null) return;
      if (last.kind === "fire") {
        (source === "local" ? playFire : playPing)();
        return;
      }
      if (last.result === "sunk") playSunk();
      else if (last.result === "hit") playHit();
      else playSplash();
      if (outcome.kind === "win") (mySeat === null || outcome.seat === mySeat ? playWin : playLose)();
    },
    [playFire, playPing, playHit, playSunk, playSplash, playWin, playLose],
  );

  const session = useDuoSession<BattleshipState, BattleshipTally>({
    engine,
    isOnline: online,
    isHost,
    sendData,
    attach,
    onMove,
  });

  // Each round starts with nothing placed, nothing locked in and nothing revealed.
  return (
    <Round
      key={session.round}
      session={session}
      online={online}
      linked={!online || linkUp}
      replacedOnline={replacedOnline}
      sounds={sounds}
      onBack={onBack}
    />
  );
}

interface RoundProps {
  session: Session;
  online: boolean;
  /** Moves can reach the other player: always on one device, and online only while the link is up. */
  linked: boolean;
  replacedOnline: boolean;
  sounds: Sounds;
  onBack: () => void;
}

interface Fleets {
  1: Placement[] | null;
  2: Placement[] | null;
}

function Round({ session, online, linked, replacedOnline, sounds, onBack }: RoundProps) {
  const { state, scores, mySeat, play } = session;
  const { playClick, playError } = sounds;

  // What only this device knows. Online that is this player's fleet and salt; on one device it is both fleets.
  const [fleet, setFleet] = useState<Placement[] | null>(null);
  const [salt, setSalt] = useState<string | null>(null);
  const [locking, setLocking] = useState(false);
  const [lockFailed, setLockFailed] = useState(false);
  const [fleets, setFleets] = useState<Fleets>({ 1: null, 2: null });
  // The player the device is to be handed to. While it is set, nothing of the game is on screen.
  const [cover, setCover] = useState<Seat | null>(null);

  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // Read after hashing a fleet, which can outlast the link.
  const linkedNow = useRef(linked);
  useEffect(() => {
    linkedNow.current = linked;
  }, [linked]);

  const { outcome, pending } = state;
  const over = outcome.kind !== "playing";
  const winner = outcome.kind === "win" ? outcome.seat : null;
  const them: Seat | null = mySeat === null ? null : otherSeat(mySeat);

  // ---- Online: answering the other player's shots, and showing the fleet once the round is over ----

  // Both wait for the link: a move played while it is down would change this device and never reach the other.
  useEffect(() => {
    if (!online || !linked || mySeat === null || pending === null || pending.by === mySeat || fleet === null) return;
    // The shot is at this player's fleet, which is only on this device: this device says what it did.
    play(answerFor(fleet, state.shots[pending.by], pending.row, pending.col));
  }, [online, linked, mySeat, pending, fleet, play, state.shots]);

  const myReveal = mySeat === null ? null : state.reveals[mySeat];
  useEffect(() => {
    if (!online || !linked || mySeat === null || !over || fleet === null || salt === null || myReveal !== null) return;
    play({ kind: "reveal", fleet, salt });
  }, [online, linked, mySeat, over, fleet, salt, myReveal, play]);

  const theirReveal = them === null ? null : state.reveals[them];
  const theirCommit = them === null ? null : state.commits[them];
  // What their reveal says about them, worked out once they have shown a fleet. Until then they are "waiting".
  const [checked, setChecked] = useState<Verdict | null>(null);
  useEffect(() => {
    if (theirReveal === null) return;
    let current = true;
    verdictOn(theirCommit, theirReveal).then(
      (v) => {
        if (current) setChecked(v);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [theirCommit, theirReveal]);
  const verdict: Verdict = theirReveal === null ? "waiting" : (checked ?? "waiting");

  // ---- Setup ----

  const lockIn = async (placed: Placement[]) => {
    setLocking(true);
    setLockFailed(false);
    try {
      const chosen = newSalt();
      const commit = await commitFleet(placed, chosen);
      if (!alive.current) return;
      if (!linkedNow.current) throw new Error("link_down");
      setFleet(placed);
      setSalt(chosen);
      const result = play({ kind: "ready", commit });
      if ("reason" in result) throw new Error(result.reason);
      playClick();
    } catch {
      if (alive.current) setLockFailed(true);
    } finally {
      if (alive.current) setLocking(false);
    }
  };

  const finishLocalSetup = (seat: Seat, placed: Placement[]) => {
    setFleets((f) => ({ ...f, [seat]: placed }));
    // Player 2 places next; once both fleets are down, whoever shoots first gets the device.
    setCover(seat === 1 ? 2 : state.turn);
  };

  // ---- Battle ----

  const viewer: Seat = mySeat ?? winner ?? state.turn;
  const foe = otherSeat(viewer);
  const canFire = !over && state.phase === "battle" && state.pending === null && session.canMove && linked && (online || cover === null);

  const fire = (row: number, col: number) => {
    if (!canFire) return;
    const earlier = state.shots[viewer];
    const result = play({ kind: "fire", row, col });
    if ("reason" in result) {
      playError();
      return;
    }
    if (online) return;
    // On one device the other fleet is here too, so the other player's answer is given at once.
    const targets = fleets[foe];
    if (targets === null) return;
    const answered = play(answerFor(targets, earlier, row, col));
    if (!("reason" in answered) && answered.outcome.kind === "playing") setCover(answered.state.turn);
  };

  const restart = () => {
    if (!linked) return;
    playClick();
    session.requestRematch();
  };

  // ---- Screens ----

  const localSetupSeat: Seat | null = online ? null : fleets[1] === null ? 1 : fleets[2] === null ? 2 : null;

  if (!online && cover !== null) {
    // Said to the player who gets the device: what the other player's shot did to their fleet.
    return <Handoff seat={cover} note={describeShot(state.last, cover)} onReady={() => setCover(null)} />;
  }

  const name = (seat: Seat) => (online ? (seat === mySeat ? "You" : "Opponent") : `Player ${seat}`);
  const myFleet = online ? fleet : fleets[viewer];
  const opponentFleet = online ? (state.reveals[foe]?.fleet ?? null) : over ? fleets[foe] : null;
  const last = state.last;
  const flash = describeShot(last, viewer);

  let headline: string;
  if (over) headline = winner === viewer ? "Victory — enemy fleet destroyed" : "Defeat — your fleet is destroyed";
  else if (online && state.phase === "setup") headline = state.commits[mySeat as Seat] === null ? "Place your fleet" : "Fleet locked in. Waiting for the other player…";
  else if (online) headline = pending !== null ? (pending.by === mySeat ? "Waiting for their answer…" : "Checking their shot…") : canFire ? "Your turn — fire" : "Opponent's turn…";
  else headline = `Player ${state.turn} — fire`;
  if (over && !online) headline = `Player ${winner} wins!`;

  const showStage = online && state.phase === "setup" ? "online-setup" : localSetupSeat !== null ? "local-setup" : "battle";
  const hasShots = state.shots[1].length + state.shots[2].length > 0;

  return (
    <div className="min-h-[100svh] flex flex-col">
      <header className="flex items-center justify-between px-3 py-2.5 sm:px-5 sm:py-3 border-b border-[hsl(190_40%_22%/0.6)] bg-[hsl(215_60%_5%/0.85)] backdrop-blur sticky top-0 z-20">
        <Button
          variant="ghost"
          size="icon"
          onClick={onBack}
          aria-label="Back to games"
          className="text-[hsl(190_60%_75%)] hover:bg-[hsl(190_40%_20%)]"
        >
          <Home className="w-5 h-5" />
        </Button>
        <div className="flex items-center gap-2 text-[hsl(180_100%_70%)]">
          <Radio className="w-4 h-4" aria-hidden="true" />
          <h1 className="font-mono uppercase tracking-[0.25em] text-sm sm:text-base">
            Battleship
            <span className="hidden sm:inline text-[hsl(190_50%_55%)]"> · War Room</span>
          </h1>
        </div>
        {showStage === "online-setup" ? (
          <div className="w-9" />
        ) : (
          <Button
            variant="ghost"
            size="icon"
            onClick={restart}
            aria-label="Restart"
            className="text-[hsl(190_60%_75%)] hover:bg-[hsl(190_40%_20%)]"
          >
            <RotateCcw className="w-5 h-5" />
          </Button>
        )}
      </header>

      <div className="px-3 sm:px-5 pt-3 space-y-2">
        {replacedOnline && !hasShots && (
          <p className="text-xs font-mono text-[hsl(48_90%_75%)]">
            The online game cannot carry on without the other player, so this is a new Pass &amp; Play game.
          </p>
        )}
        <div className="rounded-md border border-[hsl(190_40%_25%/0.6)] bg-[hsl(215_60%_8%/0.75)] px-3 py-2 backdrop-blur">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {showStage === "battle" && !over && (
                <Crosshair
                  aria-hidden="true"
                  className={cn("w-4 h-4 flex-shrink-0", canFire ? "text-[hsl(48_95%_60%)] animate-pulse" : "text-[hsl(190_30%_50%)]")}
                />
              )}
              {/* Once the round is over the result card carries the headline; this line is still announced. */}
              <p role="status" className={cn("text-sm font-mono tracking-wide truncate", over && "sr-only")}>
                {showStage === "local-setup" ? `Player ${localSetupSeat} — place your fleet` : headline}
              </p>
            </div>
            {flash && showStage === "battle" && !over && (
              <p key={`${last?.kind}-${last?.row}-${last?.col}`} className="text-xs font-mono uppercase tracking-widest text-[hsl(48_95%_60%)] animate-bs-flash whitespace-nowrap">
                {flash}
              </p>
            )}
          </div>
          <p className="mt-1 text-[10px] font-mono uppercase tracking-widest text-[hsl(190_50%_70%)]" aria-label="Score">
            {name(1)} {scores[1]} · {name(2)} {scores[2]}
          </p>
        </div>
      </div>

      {showStage === "online-setup" &&
        (state.commits[mySeat as Seat] === null ? (
          <>
            <FleetSetup
              title="Your fleet"
              doneLabel="Lock in fleet"
              busy={locking}
              blocked={canCommit() ? null : "Online Battleship needs a secure page (https) to lock your fleet in before the first shot. Open Playdeck over https, or play Pass & Play."}
              onDone={lockIn}
              onClick={playClick}
              onError={playError}
            />
            {lockFailed && (
              <p role="alert" className="px-3 sm:px-5 pb-4 mx-auto w-full max-w-5xl text-sm text-[hsl(0_80%_75%)]">
                Could not lock in the fleet. Try again.
              </p>
            )}
          </>
        ) : (
          <div className="flex-1 px-3 sm:px-5 pt-3 pb-4 mx-auto w-full max-w-md">
            <BoardGrid grid={fleetGrid(fleet ?? [])} showShips variant="defense" label="Your fleet (locked in)" />
          </div>
        ))}

      {showStage === "local-setup" && localSetupSeat !== null && (
        <FleetSetup
          key={localSetupSeat}
          title={`Player ${localSetupSeat}'s fleet`}
          doneLabel="Done"
          onDone={(placed) => finishLocalSetup(localSetupSeat, placed)}
          onClick={playClick}
          onError={playError}
        />
      )}

      {showStage === "battle" && (
        <div className="flex-1 px-3 sm:px-5 pt-3 pb-4 mx-auto w-full max-w-6xl">
          {over && (
            <ResultCard
              online={online}
              won={winner === viewer}
              title={headline}
              viewerName={name(viewer)}
              stats={shotStats(state.shots[viewer])}
              sunk={state.sunk[viewer].length}
              verdict={online ? verdict : null}
              rematch={session.rematch}
              onBack={onBack}
              onRestart={restart}
              onAccept={session.requestRematch}
              onDecline={session.declineRematch}
              onDismiss={session.dismissRematch}
            />
          )}
          <div className="grid lg:grid-cols-[1fr,360px] gap-3 lg:gap-5 items-start">
            <div className="space-y-3">
              <div className="mx-auto w-full max-w-[min(640px,100%)]">
                <BoardGrid
                  grid={attackGrid(state.shots[viewer], state.sunk[viewer], opponentFleet)}
                  showShips={opponentFleet !== null}
                  variant="attack"
                  onCellClick={canFire ? fire : undefined}
                  lastShot={last && last.by === viewer ? [last.row, last.col] : null}
                  label={online ? "Enemy waters" : `Player ${viewer}'s shots`}
                  crosshair
                  active={canFire}
                />
              </div>
              <div className="lg:hidden mx-auto w-full max-w-[min(420px,100%)] opacity-90">
                <BoardGrid
                  grid={defenseGrid(myFleet ?? [], state.shots[foe], state.sunk[foe])}
                  showShips
                  variant="defense"
                  lastShot={last && last.by !== viewer ? [last.row, last.col] : null}
                  label="Your fleet"
                />
              </div>
            </div>
            <div className="space-y-3">
              <div className="hidden lg:block">
                <BoardGrid
                  grid={defenseGrid(myFleet ?? [], state.shots[foe], state.sunk[foe])}
                  showShips
                  variant="defense"
                  lastShot={last && last.by !== viewer ? [last.row, last.col] : null}
                  label="Your fleet"
                />
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-1 gap-2">
                <FleetStatus rows={ownShipRows(myFleet ?? [], state.shots[foe], state.sunk[foe])} title="Your fleet" />
                <FleetStatus rows={enemyShipRows(state.sunk[viewer])} title="Enemy fleet" />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Handoff({ seat, note, onReady }: { seat: Seat; note: string | null; onReady: () => void }) {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
      <div className="w-20 h-20 rounded-full border-2 border-[hsl(180_100%_60%)] flex items-center justify-center mb-6 animate-pulse">
        <EyeOff className="w-10 h-10 text-[hsl(180_100%_60%)]" aria-hidden="true" />
      </div>
      <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[hsl(190_60%_70%)] mb-2">Handoff</p>
      <h2 className="font-mono text-2xl tracking-wider mb-2">Pass the device to Player {seat}</h2>
      {note && <p className="font-mono text-sm text-[hsl(48_95%_70%)] mb-2">{note}</p>}
      <p className="text-sm text-[hsl(190_40%_70%)] mb-8">Don't peek at the screen</p>
      <Button onClick={onReady} size="lg" className="gap-2 font-mono uppercase tracking-widest">
        <Eye className="w-5 h-5" aria-hidden="true" /> I'm ready
      </Button>
    </main>
  );
}

interface ResultCardProps {
  online: boolean;
  won: boolean;
  title: string;
  viewerName: string;
  stats: ReturnType<typeof shotStats>;
  sunk: number;
  verdict: Verdict | null;
  rematch: Session["rematch"];
  onBack: () => void;
  onRestart: () => void;
  onAccept: () => void;
  onDecline: () => void;
  onDismiss: () => void;
}

function ResultCard({ online, won, title, viewerName, stats, sunk, verdict, rematch, onBack, onRestart, onAccept, onDecline, onDismiss }: ResultCardProps) {
  return (
    <section aria-label="Result" className="mb-4 rounded-md border border-[hsl(190_40%_25%/0.6)] bg-[hsl(215_60%_8%/0.75)] p-4 text-center space-y-4">
      <div
        className={cn(
          "mx-auto w-16 h-16 rounded-full flex items-center justify-center border-2",
          won
            ? "border-[hsl(48_95%_60%)] shadow-[0_0_40px_hsl(48_95%_60%/0.5)] bg-[hsl(48_50%_15%)]"
            : "border-[hsl(0_70%_55%)] shadow-[0_0_40px_hsl(0_70%_55%/0.4)] bg-[hsl(0_40%_15%)]",
        )}
      >
        <Anchor className={cn("w-8 h-8", won ? "text-[hsl(48_95%_70%)]" : "text-[hsl(0_70%_75%)]")} aria-hidden="true" />
      </div>
      <h2 className="font-mono text-xl tracking-wider">{title}</h2>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-xl mx-auto" aria-label={`${viewerName} stats`}>
        <StatBox label="Shots" value={stats.shots} />
        <StatBox label="Accuracy" value={`${stats.accuracy}%`} />
        <StatBox label="Ships sunk" value={sunk} />
        <StatBox label="Best streak" value={stats.longestStreak} />
      </div>
      {verdict !== null && (
        <p role="status" className={cn("text-sm", verdict === "fleet_changed" || verdict === "answers_false" ? "text-[hsl(0_80%_75%)]" : "text-[hsl(190_40%_75%)]")}>
          {VERDICT_COPY[verdict]}
        </p>
      )}
      {online && <RematchBanner rematch={rematch} onAccept={onAccept} onDecline={onDecline} onDismiss={onDismiss} />}
      <div className="flex justify-center gap-3">
        <Button variant="outline" onClick={onBack} className="gap-2 font-mono uppercase tracking-widest">
          <Home className="w-4 h-4" aria-hidden="true" /> Home
        </Button>
        {rematch === "none" && (
          <Button onClick={onRestart} className="gap-2 font-mono uppercase tracking-widest">
            {online ? "Ask for a rematch" : "Play Again"}
          </Button>
        )}
      </div>
    </section>
  );
}

function StatBox({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-md border border-[hsl(190_40%_25%)] bg-[hsl(215_60%_8%)] p-3">
      <p className="text-[9px] font-mono uppercase tracking-[0.2em] text-[hsl(190_50%_65%)] mb-1">{label}</p>
      <p className="text-xl font-mono text-[hsl(180_100%_75%)]">{value}</p>
    </div>
  );
}
