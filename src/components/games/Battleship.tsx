import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Home,
  RotateCw,
  Eye,
  EyeOff,
  Anchor,
  Shuffle,
  Undo2,
  Crosshair,
  Radio,
} from "lucide-react";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";

import {
  SHIPS,
  type CellState,
  type Orientation,
  type Phase,
  type ShipPlacement,
} from "./battleship/types";
import {
  createEmptyGrid,
  getShipCells,
  canPlaceShip,
  placeShipOnGrid,
  allShipsSunk,
  randomFleet,
} from "./battleship/utils";
import { BoardGrid } from "./battleship/BoardGrid";
import { FleetStatus } from "./battleship/FleetStatus";
import { useBattleshipAudio } from "./battleship/audio";

interface BattleshipProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: (data: unknown) => void;
  lastMessage?: unknown;
}

interface Stats {
  shots: number;
  hits: number;
  sunk: number;
  longestStreak: number;
}

const newStats = (): Stats => ({ shots: 0, hits: 0, sunk: 0, longestStreak: 0 });

export function Battleship({
  onBack,
  isOnline = false,
  isHost = false,
  sendData,
  lastMessage,
}: BattleshipProps) {
  const audio = useBattleshipAudio();
  useAmbientMusic(true, "tense");

  // Boards
  const [myGrid, setMyGrid] = useState<CellState[][]>(createEmptyGrid());
  const [enemyGrid, setEnemyGrid] = useState<CellState[][]>(createEmptyGrid());
  const [localP2Grid, setLocalP2Grid] = useState<CellState[][]>(createEmptyGrid());
  const [localP2AttackGrid, setLocalP2AttackGrid] = useState<CellState[][]>(createEmptyGrid());

  // Phase
  const [phase, setPhase] = useState<Phase>("setup");
  const [placedShips, setPlacedShips] = useState<ShipPlacement[]>([]);
  const [currentShipIndex, setCurrentShipIndex] = useState(0);
  const [orientation, setOrientation] = useState<Orientation>("horizontal");

  // Turn state
  const [isMyTurn, setIsMyTurn] = useState(true);
  const [currentPlayer, setCurrentPlayer] = useState<1 | 2>(1);
  const [setupPlayer, setSetupPlayer] = useState<1 | 2>(1);
  const [message, setMessage] = useState("Place your ships");
  const [statusFlash, setStatusFlash] = useState<string | null>(null);

  // Online
  const [opponentReady, setOpponentReady] = useState(false);
  const [myShips, setMyShips] = useState<ShipPlacement[]>([]);
  const [opponentShips, setOpponentShips] = useState<ShipPlacement[]>([]);

  // UI
  const [hoverCells, setHoverCells] = useState<[number, number][]>([]);
  const [hoverInvalid, setHoverInvalid] = useState(false);
  const [lastShot, setLastShot] = useState<[number, number] | null>(null);
  const [stats, setStats] = useState<Stats>(newStats());
  const streakRef = useRef(0);

  // Refs for online handlers
  const myGridRef = useRef(myGrid);
  const myShipsRef = useRef(myShips);
  const opponentShipsRef = useRef(opponentShips);
  useEffect(() => { myGridRef.current = myGrid; }, [myGrid]);
  useEffect(() => { myShipsRef.current = myShips; }, [myShips]);
  useEffect(() => { opponentShipsRef.current = opponentShips; }, [opponentShips]);

  const flash = useCallback((text: string) => {
    setStatusFlash(text);
    setTimeout(() => setStatusFlash((cur) => (cur === text ? null : cur)), 1400);
  }, []);

  // Online message handler
  useEffect(() => {
    if (!isOnline || !lastMessage || typeof lastMessage !== "object") return;
    const msg = lastMessage as Record<string, unknown>;

    if (msg.type === "ready") {
      setOpponentReady(true);
      setOpponentShips(msg.ships as ShipPlacement[]);
    }

    if (msg.type === "fire") {
      const { row, col } = msg as { row: number; col: number };
      const current = myGridRef.current.map((r) => [...r]);
      const wasShip = current[row][col] === "ship";
      current[row][col] = wasShip ? "hit" : "miss";

      let sunkShip: string | null = null;
      if (wasShip) {
        for (const ship of myShipsRef.current) {
          const cells = getShipCells(ship.row, ship.col, ship.size, ship.orientation);
          const allHit = cells.every(([r, c]) => {
            if (r === row && c === col) return true;
            return current[r][c] === "hit" || current[r][c] === "sunk";
          });
          if (allHit) {
            sunkShip = ship.name;
            cells.forEach(([r, c]) => { current[r][c] = "sunk"; });
          }
        }
      }
      const iAllSunk = allShipsSunk(current);
      setMyGrid(current);
      myGridRef.current = current;
      setLastShot([row, col]);
      sendData?.({ type: "result", row, col, hit: wasShip, sunk: sunkShip, allSunk: iAllSunk });

      if (wasShip) {
        if (sunkShip) { audio.playSunk(); flash(`Your ${sunkShip} was sunk`); }
        else { audio.playHit(); flash("You were hit!"); }
      } else {
        audio.playSplash();
        flash("They missed");
      }

      if (iAllSunk) {
        setPhase("gameover");
        setMessage("Defeat — your fleet is destroyed");
        audio.playLose();
      } else {
        setIsMyTurn(true);
        setMessage("Your turn — fire");
      }
    }

    if (msg.type === "result") {
      const { row, col, hit, sunk, allSunk } = msg as {
        row: number; col: number; hit: boolean; sunk: string | null; allSunk: boolean;
      };
      setEnemyGrid((prev) => {
        const next = prev.map((r) => [...r]);
        if (sunk) {
          const ship = opponentShipsRef.current.find((s) => s.name === sunk);
          if (ship) {
            getShipCells(ship.row, ship.col, ship.size, ship.orientation).forEach(([r, c]) => {
              next[r][c] = "sunk";
            });
          }
        } else {
          next[row][col] = hit ? "hit" : "miss";
        }
        return next;
      });
      setStats((s) => {
        const hits = s.hits + (hit ? 1 : 0);
        streakRef.current = hit ? streakRef.current + 1 : 0;
        return {
          shots: s.shots + 1,
          hits,
          sunk: s.sunk + (sunk ? 1 : 0),
          longestStreak: Math.max(s.longestStreak, streakRef.current),
        };
      });
      if (hit) {
        if (sunk) { audio.playSunk(); flash(`Sunk their ${sunk}!`); }
        else { audio.playHit(); flash("Direct hit"); }
      } else {
        audio.playSplash();
        flash("Miss");
      }
      if (allSunk) {
        setPhase("gameover");
        setMessage("Victory — enemy fleet destroyed");
        audio.playWin();
      } else {
        setIsMyTurn(false);
        setMessage("Opponent's turn...");
      }
    }

    if (msg.type === "reset") resetGame();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastMessage]);

  // Transition to battle once both sides are ready (online)
  useEffect(() => {
    if (isOnline && phase === "setup" && placedShips.length === SHIPS.length && opponentReady) {
      setPhase("battle");
      setIsMyTurn(isHost);
      setMessage(isHost ? "Your turn — fire" : "Opponent's turn...");
    }
  }, [isOnline, phase, placedShips.length, opponentReady, isHost]);

  // Keyboard: R rotates during setup
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phase === "setup" && (e.key === "r" || e.key === "R")) {
        setOrientation((o) => (o === "horizontal" ? "vertical" : "horizontal"));
        audio.playClick();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, audio]);

  // ---- Setup actions ----
  const activeSetupGrid: CellState[][] = isOnline ? myGrid : setupPlayer === 1 ? myGrid : localP2Grid;
  const currentShip = currentShipIndex < SHIPS.length ? SHIPS[currentShipIndex] : null;

  const commitSetup = (
    ships: ShipPlacement[],
    grid: CellState[][]
  ) => {
    if (isOnline) {
      setMyGrid(grid);
      setMyShips(ships);
      setPlacedShips(ships);
      setCurrentShipIndex(ships.length);
      if (ships.length === SHIPS.length) {
        sendData?.({ type: "ready", ships });
        setMessage(opponentReady ? "Both fleets deployed..." : "Awaiting opponent's fleet...");
      }
    } else if (setupPlayer === 1) {
      setMyGrid(grid);
      setMyShips(ships);
      setPlacedShips(ships);
      setCurrentShipIndex(ships.length);
      if (ships.length === SHIPS.length) {
        setPhase("passing");
        setMessage("Pass the device to Player 2");
      }
    } else {
      setLocalP2Grid(grid);
      setOpponentShips(ships);
      setPlacedShips(ships);
      setCurrentShipIndex(ships.length);
      if (ships.length === SHIPS.length) {
        setPhase("battle");
        setCurrentPlayer(1);
        setIsMyTurn(true);
        setMessage("Player 1 — fire");
      }
    }
  };

  const handleSetupClick = (row: number, col: number) => {
    if (phase !== "setup" || row < 0 || !currentShip) return;
    if (!canPlaceShip(activeSetupGrid, row, col, currentShip.size, orientation)) {
      audio.playError();
      return;
    }
    audio.playClick();
    const placement: ShipPlacement = {
      name: currentShip.name,
      size: currentShip.size,
      row,
      col,
      orientation,
    };
    const nextShips = [...placedShips, placement];
    const nextGrid = placeShipOnGrid(activeSetupGrid, row, col, currentShip.size, orientation);
    commitSetup(nextShips, nextGrid);
    setHoverCells([]);
    if (nextShips.length < SHIPS.length) {
      const next = SHIPS[nextShips.length];
      setMessage(`Place your ${next.name} (${next.size})`);
    }
  };

  const handleSetupHover = (row: number, col: number) => {
    if (phase !== "setup" || row < 0 || !currentShip) {
      setHoverCells([]);
      return;
    }
    const cells = getShipCells(row, col, currentShip.size, orientation);
    setHoverCells(cells);
    setHoverInvalid(!canPlaceShip(activeSetupGrid, row, col, currentShip.size, orientation));
  };

  const handleRandomFleet = () => {
    const { grid, ships } = randomFleet();
    commitSetup(ships, grid);
    audio.playClick();
    if (ships.length < SHIPS.length) {
      const next = SHIPS[ships.length];
      setMessage(`Place your ${next.name} (${next.size})`);
    }
  };

  const handleUndo = () => {
    if (placedShips.length === 0) return;
    const removed = placedShips[placedShips.length - 1];
    const cells = getShipCells(removed.row, removed.col, removed.size, removed.orientation);
    const newGrid = activeSetupGrid.map((r) => [...r]);
    cells.forEach(([r, c]) => { newGrid[r][c] = "empty"; });
    const ships = placedShips.slice(0, -1);
    if (isOnline || setupPlayer === 1) setMyGrid(newGrid);
    else setLocalP2Grid(newGrid);
    setPlacedShips(ships);
    setMyShips(setupPlayer === 1 || isOnline ? ships : myShips);
    setCurrentShipIndex(ships.length);
    setMessage(`Place your ${SHIPS[ships.length].name} (${SHIPS[ships.length].size})`);
    audio.playClick();
  };

  const handlePassingDone = () => {
    if (setupPlayer === 1) {
      setSetupPlayer(2);
      setCurrentShipIndex(0);
      setPlacedShips([]);
      setOrientation("horizontal");
      setPhase("setup");
      setMessage(`Player 2 — place your ${SHIPS[0].name} (${SHIPS[0].size})`);
    } else {
      setPhase("battle");
      setMessage(`Player ${currentPlayer} — fire`);
    }
  };

  // ---- Battle actions ----
  const handleBattleClick = (row: number, col: number) => {
    if (phase !== "battle" || row < 0) return;
    if (isOnline) {
      if (!isMyTurn) return;
      if (enemyGrid[row][col] !== "empty") { audio.playError(); return; }
      audio.playFire();
      setEnemyGrid((prev) => {
        const next = prev.map((r) => [...r]);
        next[row][col] = "pending";
        return next;
      });
      sendData?.({ type: "fire", row, col });
      return;
    }
    // Local pass & play
    const targetGrid = currentPlayer === 1 ? localP2Grid : myGrid;
    const attackGrid = currentPlayer === 1 ? enemyGrid : localP2AttackGrid;
    if (attackGrid[row][col] !== "empty") { audio.playError(); return; }
    audio.playFire();
    const wasShip = targetGrid[row][col] === "ship";
    const newTarget = targetGrid.map((r) => [...r]);
    const newAttack = attackGrid.map((r) => [...r]);
    let sunkShip: string | null = null;
    if (wasShip) {
      newTarget[row][col] = "hit";
      newAttack[row][col] = "hit";
      const ships = currentPlayer === 1 ? opponentShips : myShips;
      for (const ship of ships) {
        const cells = getShipCells(ship.row, ship.col, ship.size, ship.orientation);
        const allHit = cells.every(([r, c]) => newTarget[r][c] === "hit" || newTarget[r][c] === "sunk");
        if (allHit) {
          sunkShip = ship.name;
          cells.forEach(([r, c]) => { newTarget[r][c] = "sunk"; newAttack[r][c] = "sunk"; });
        }
      }
    } else {
      newTarget[row][col] = "miss";
      newAttack[row][col] = "miss";
    }
    setLastShot([row, col]);

    if (wasShip) {
      if (sunkShip) { audio.playSunk(); flash(`${sunkShip} sunk!`); }
      else { audio.playHit(); flash("Direct hit"); }
    } else {
      audio.playSplash();
      flash("Miss");
    }

    if (currentPlayer === 1) {
      setLocalP2Grid(newTarget);
      setEnemyGrid(newAttack);
    } else {
      setMyGrid(newTarget);
      setLocalP2AttackGrid(newAttack);
    }
    if (allShipsSunk(newTarget)) {
      setPhase("gameover");
      setMessage(`Player ${currentPlayer} wins!`);
      audio.playWin();
      return;
    }
    const next = currentPlayer === 1 ? 2 : 1;
    setCurrentPlayer(next as 1 | 2);
    setPhase("passing");
    setMessage(`Pass the device to Player ${next}`);
  };

  const resetGame = () => {
    setMyGrid(createEmptyGrid());
    setEnemyGrid(createEmptyGrid());
    setLocalP2Grid(createEmptyGrid());
    setLocalP2AttackGrid(createEmptyGrid());
    setPhase("setup");
    setPlacedShips([]);
    setCurrentShipIndex(0);
    setOrientation("horizontal");
    setIsMyTurn(true);
    setCurrentPlayer(1);
    setSetupPlayer(1);
    setOpponentReady(false);
    setMyShips([]);
    setOpponentShips([]);
    setMessage("Place your ships");
    setStatusFlash(null);
    setLastShot(null);
    setStats(newStats());
    streakRef.current = 0;
  };

  // ---- Passing screen ----
  if (phase === "passing") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <div className="w-20 h-20 rounded-full border-2 border-[hsl(180_100%_60%)] flex items-center justify-center mb-6 animate-pulse">
          <EyeOff className="w-10 h-10 text-[hsl(180_100%_60%)]" />
        </div>
        <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[hsl(190_60%_70%)] mb-2">
          Handoff
        </p>
        <h2 className="font-mono text-2xl tracking-wider mb-2">{message}</h2>
        <p className="text-sm text-[hsl(190_40%_70%)] mb-8">Don't peek at the screen</p>
        <Button onClick={handlePassingDone} size="lg" className="gap-2 font-mono uppercase tracking-widest">
          <Eye className="w-5 h-5" /> I'm ready
        </Button>
      </div>
    );
  }

  // ---- Game over ----
  if (phase === "gameover") {
    const accuracy = stats.shots > 0 ? Math.round((stats.hits / stats.shots) * 100) : 0;
    const won = message.toLowerCase().includes("victory") || message.toLowerCase().includes("wins");
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <div className={cn(
          "w-24 h-24 rounded-full flex items-center justify-center mb-6 border-2",
          won
            ? "border-[hsl(48_95%_60%)] shadow-[0_0_40px_hsl(48_95%_60%/0.5)] bg-[hsl(48_50%_15%)]"
            : "border-[hsl(0_70%_55%)] shadow-[0_0_40px_hsl(0_70%_55%/0.4)] bg-[hsl(0_40%_15%)]"
        )}>
          <Anchor className={cn("w-12 h-12", won ? "text-[hsl(48_95%_70%)]" : "text-[hsl(0_70%_75%)]")} />
        </div>
        <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[hsl(190_60%_70%)] mb-2">
          Mission complete
        </p>
        <h2 className="font-mono text-2xl tracking-wider mb-6">{message}</h2>
        {isOnline && (
          <div className="grid grid-cols-2 gap-3 mb-8 max-w-md w-full">
            <StatBox label="Shots" value={stats.shots} />
            <StatBox label="Accuracy" value={`${accuracy}%`} />
            <StatBox label="Ships sunk" value={stats.sunk} />
            <StatBox label="Best streak" value={stats.longestStreak} />
          </div>
        )}
        <div className="flex gap-3">
          <Button variant="outline" onClick={onBack} className="gap-2 font-mono uppercase tracking-widest">
            <Home className="w-4 h-4" /> Home
          </Button>
          <Button
            onClick={() => {
              if (isOnline) sendData?.({ type: "reset" });
              resetGame();
            }}
            className="gap-2 font-mono uppercase tracking-widest"
          >
            <RotateCw className="w-4 h-4" /> Rematch
          </Button>
        </div>
      </div>
    );
  }

  // ---- Active gameplay ----
  const progressSegments = Array.from({ length: SHIPS.length }, (_, i) => i < currentShipIndex);

  const attackGrid = isOnline ? enemyGrid : currentPlayer === 1 ? enemyGrid : localP2AttackGrid;
  const defenseGrid = isOnline ? myGrid : currentPlayer === 1 ? myGrid : localP2Grid;
  const showingMyShips = isOnline ? myShips : currentPlayer === 1 ? myShips : opponentShips;
  const showingTheirShips = isOnline
    ? opponentShips
    : currentPlayer === 1
      ? opponentShips
      : myShips;
  const theirGridForHealth = isOnline
    ? enemyGrid
    : currentPlayer === 1
      ? localP2Grid
      : myGrid;

  return (
    <div className="min-h-[100svh] flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between px-3 py-2.5 sm:px-5 sm:py-3 border-b border-[hsl(190_40%_22%/0.6)] bg-[hsl(215_60%_5%/0.85)] backdrop-blur sticky top-0 z-20">
        <Button
          variant="ghost"
          size="icon"
          onClick={onBack}
          aria-label="Back to lobby"
          className="text-[hsl(190_60%_75%)] hover:bg-[hsl(190_40%_20%)]"
        >
          <Home className="w-5 h-5" />
        </Button>
        <div className="flex items-center gap-2 text-[hsl(180_100%_70%)]">
          <Radio className="w-4 h-4" />
          <h1 className="font-mono uppercase tracking-[0.25em] text-sm sm:text-base">
            Battleship
            <span className="hidden sm:inline text-[hsl(190_50%_55%)]"> · War Room</span>
          </h1>
        </div>
        <div className="w-9" />
      </header>

      {/* Status bar */}
      <div className="px-3 sm:px-5 pt-3">
        <div className="rounded-md border border-[hsl(190_40%_25%/0.6)] bg-[hsl(215_60%_8%/0.75)] px-3 py-2 backdrop-blur">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              {phase === "battle" && (
                <Crosshair className={cn(
                  "w-4 h-4 flex-shrink-0",
                  (isOnline ? isMyTurn : true)
                    ? "text-[hsl(48_95%_60%)] animate-pulse"
                    : "text-[hsl(190_30%_50%)]"
                )} />
              )}
              <p className="text-sm font-mono tracking-wide truncate">{message}</p>
            </div>
            {statusFlash && (
              <p className="text-xs font-mono uppercase tracking-widest text-[hsl(48_95%_60%)] animate-bs-flash whitespace-nowrap">
                {statusFlash}
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Setup */}
      {phase === "setup" && (
        <div className="flex-1 px-3 sm:px-5 pt-3 pb-4 mx-auto w-full max-w-5xl">
          <div className="flex items-center justify-between mb-3 gap-3">
            <div className="flex gap-1 flex-1">
              {progressSegments.map((done, i) => (
                <div
                  key={i}
                  className={cn(
                    "h-1 flex-1 rounded-full transition-all",
                    done
                      ? "bg-[hsl(180_100%_60%)] shadow-[0_0_6px_hsl(180_100%_60%)]"
                      : i === currentShipIndex
                      ? "bg-[hsl(48_95%_60%)]"
                      : "bg-[hsl(190_30%_25%)]"
                  )}
                />
              ))}
            </div>
            <span className="text-[10px] font-mono uppercase tracking-widest text-[hsl(190_50%_70%)]">
              {currentShipIndex}/{SHIPS.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 mb-3">
            <Button
              size="sm"
              variant="outline"
              onClick={() => { setOrientation((o) => (o === "horizontal" ? "vertical" : "horizontal")); audio.playClick(); }}
              className="gap-1.5 font-mono uppercase tracking-widest text-xs h-8"
            >
              <RotateCw className="w-3.5 h-3.5" />
              {orientation === "horizontal" ? "Horiz" : "Vert"}
              <kbd className="hidden sm:inline ml-1 text-[9px] opacity-60">R</kbd>
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={handleRandomFleet}
              className="gap-1.5 font-mono uppercase tracking-widest text-xs h-8"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Random
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={placedShips.length === 0}
              onClick={handleUndo}
              className="gap-1.5 font-mono uppercase tracking-widest text-xs h-8"
            >
              <Undo2 className="w-3.5 h-3.5" />
              Undo
            </Button>
            {currentShip && (
              <div className="ml-auto text-[10px] font-mono uppercase tracking-widest text-[hsl(190_60%_75%)]">
                {currentShip.name} · {currentShip.size}
              </div>
            )}
          </div>

          <div className="grid lg:grid-cols-[1fr,260px] gap-4 items-start">
            <div className="max-w-[min(560px,100%)] mx-auto w-full">
              <BoardGrid
                grid={activeSetupGrid}
                showShips
                variant="defense"
                onCellClick={handleSetupClick}
                onCellHover={handleSetupHover}
                hoverPreview={hoverCells}
                hoverInvalid={hoverInvalid}
                label={isOnline ? "Your fleet" : `Player ${setupPlayer}'s fleet`}
                active
              />
            </div>
            <div className="hidden lg:block">
              <div className="rounded-md border border-[hsl(190_40%_25%/0.6)] bg-[hsl(215_60%_8%/0.7)] p-3">
                <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[hsl(190_60%_75%)] mb-2">Fleet roster</p>
                <div className="space-y-1.5">
                  {SHIPS.map((s, i) => (
                    <div
                      key={s.name}
                      className={cn(
                        "flex items-center justify-between text-xs font-mono px-2 py-1.5 rounded border",
                        i < currentShipIndex
                          ? "bg-[hsl(180_60%_15%/0.6)] border-[hsl(180_70%_45%)] text-[hsl(180_70%_80%)]"
                          : i === currentShipIndex
                          ? "bg-[hsl(48_50%_15%/0.6)] border-[hsl(48_90%_55%)] text-[hsl(48_90%_80%)]"
                          : "bg-[hsl(215_50%_10%)] border-[hsl(190_30%_25%)] text-[hsl(190_40%_60%)]"
                      )}
                    >
                      <span className="uppercase tracking-wider">{s.name}</span>
                      <span>{"▮".repeat(s.size)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Battle */}
      {phase === "battle" && (
        <div className="flex-1 px-3 sm:px-5 pt-3 pb-4 mx-auto w-full max-w-6xl">
          <div className="grid lg:grid-cols-[1fr,360px] gap-3 lg:gap-5 items-start">
            <div className="space-y-3">
              <div className="mx-auto w-full max-w-[min(640px,100%)]">
                <BoardGrid
                  grid={attackGrid}
                  showShips={false}
                  variant="attack"
                  onCellClick={(isOnline ? isMyTurn : true) ? handleBattleClick : undefined}
                  lastShot={lastShot}
                  label="Enemy waters"
                  crosshair
                  active={isOnline ? isMyTurn : true}
                />
              </div>
              {/* Mobile: defense board compact below */}
              <div className="lg:hidden mx-auto w-full max-w-[min(420px,100%)] opacity-90">
                <BoardGrid
                  grid={defenseGrid}
                  showShips
                  variant="defense"
                  label="Your fleet"
                />
              </div>
            </div>
            <div className="space-y-3">
              <div className="hidden lg:block">
                <BoardGrid
                  grid={defenseGrid}
                  showShips
                  variant="defense"
                  label="Your fleet"
                />
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-1 gap-2">
                <FleetStatus ships={showingMyShips} grid={defenseGrid} title="Your fleet" />
                <FleetStatus ships={showingTheirShips} grid={theirGridForHealth} title="Enemy fleet" />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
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
