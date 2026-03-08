import { useState, useEffect, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { Home, RotateCw, Eye, EyeOff, Ship, Anchor } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";

// Ship definitions
const SHIPS = [
  { name: "Carrier", size: 5 },
  { name: "Battleship", size: 4 },
  { name: "Cruiser", size: 3 },
  { name: "Submarine", size: 3 },
  { name: "Destroyer", size: 2 },
] as const;

type CellState = "empty" | "ship" | "hit" | "miss" | "sunk" | "pending";
type Phase = "setup" | "battle" | "passing" | "gameover";
type Orientation = "horizontal" | "vertical";

interface ShipPlacement {
  name: string;
  size: number;
  row: number;
  col: number;
  orientation: Orientation;
}

interface BattleshipProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: (data: unknown) => void;
  lastMessage?: unknown;
}

const createEmptyGrid = (): CellState[][] =>
  Array.from({ length: 10 }, () => Array(10).fill("empty"));

const getShipCells = (row: number, col: number, size: number, orientation: Orientation): [number, number][] => {
  const cells: [number, number][] = [];
  for (let i = 0; i < size; i++) {
    const r = orientation === "vertical" ? row + i : row;
    const c = orientation === "horizontal" ? col + i : col;
    cells.push([r, c]);
  }
  return cells;
};

const canPlaceShip = (
  grid: CellState[][],
  row: number,
  col: number,
  size: number,
  orientation: Orientation
): boolean => {
  const cells = getShipCells(row, col, size, orientation);
  return cells.every(([r, c]) => r >= 0 && r < 10 && c >= 0 && c < 10 && grid[r][c] === "empty");
};

const placeShipOnGrid = (
  grid: CellState[][],
  row: number,
  col: number,
  size: number,
  orientation: Orientation
): CellState[][] => {
  const newGrid = grid.map((r) => [...r]);
  const cells = getShipCells(row, col, size, orientation);
  cells.forEach(([r, c]) => {
    newGrid[r][c] = "ship";
  });
  return newGrid;
};

const allShipsSunk = (grid: CellState[][]): boolean => {
  return !grid.some((row) => row.some((cell) => cell === "ship"));
};

const ROW_LABELS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];
const COL_LABELS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"];

export function Battleship({ onBack, isOnline = false, isHost = false, sendData, lastMessage }: BattleshipProps) {
  const { playMove, playWin, playLose, playError, playClick } = useGameEffects();
  useAmbientMusic(true, "tense");

  const [myGrid, setMyGrid] = useState<CellState[][]>(createEmptyGrid());
  const [enemyGrid, setEnemyGrid] = useState<CellState[][]>(createEmptyGrid());
  const [localP2Grid, setLocalP2Grid] = useState<CellState[][]>(createEmptyGrid());
  const [localP2AttackGrid, setLocalP2AttackGrid] = useState<CellState[][]>(createEmptyGrid());
  const [onlineOpponentGrid, setOnlineOpponentGrid] = useState<CellState[][]>(createEmptyGrid());

  const [phase, setPhase] = useState<Phase>("setup");
  const [placedShips, setPlacedShips] = useState<ShipPlacement[]>([]);
  const [currentShipIndex, setCurrentShipIndex] = useState(0);
  const [orientation, setOrientation] = useState<Orientation>("horizontal");
  const [hoverCells, setHoverCells] = useState<[number, number][]>([]);

  const [isMyTurn, setIsMyTurn] = useState(true);
  const [currentPlayer, setCurrentPlayer] = useState<1 | 2>(1);
  const [setupPlayer, setSetupPlayer] = useState<1 | 2>(1);
  const [message, setMessage] = useState("Place your ships!");
  const [statusFlash, setStatusFlash] = useState<string | null>(null);
  const [gameOver, setGameOver] = useState(false);

  const [opponentReady, setOpponentReady] = useState(false);
  const [myShips, setMyShips] = useState<ShipPlacement[]>([]);
  const [opponentShips, setOpponentShips] = useState<ShipPlacement[]>([]);

  const myGridRef = useRef(myGrid);
  const myShipsRef = useRef(myShips);
  const opponentShipsRef = useRef(opponentShips);
  const phaseRef = useRef(phase);

  useEffect(() => { myGridRef.current = myGrid; }, [myGrid]);
  useEffect(() => { myShipsRef.current = myShips; }, [myShips]);
  useEffect(() => { opponentShipsRef.current = opponentShips; }, [opponentShips]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);

  const flash = useCallback((text: string) => {
    setStatusFlash(text);
    setTimeout(() => setStatusFlash(null), 1200);
  }, []);

  // Check if a ship is sunk based on grid state
  const isShipSunk = useCallback((ship: ShipPlacement, grid: CellState[][]): boolean => {
    const cells = getShipCells(ship.row, ship.col, ship.size, ship.orientation);
    return cells.every(([r, c]) => grid[r][c] === "hit" || grid[r][c] === "sunk");
  }, []);

  useEffect(() => {
    if (!isOnline || !lastMessage || typeof lastMessage !== "object") return;
    const msg = lastMessage as Record<string, unknown>;

    if (msg.type === "ready") {
      setOpponentReady(true);
      const ships = msg.ships as ShipPlacement[];
      setOpponentShips(ships);
      opponentShipsRef.current = ships;
      let grid = createEmptyGrid();
      ships.forEach((ship) => {
        grid = placeShipOnGrid(grid, ship.row, ship.col, ship.size, ship.orientation);
      });
      setOnlineOpponentGrid(grid);
    }

    if (msg.type === "fire") {
      const { row, col } = msg as { row: number; col: number };
      const currentGrid = myGridRef.current.map((r) => [...r]);
      const wasShip = currentGrid[row][col] === "ship";
      currentGrid[row][col] = wasShip ? "hit" : "miss";

      let sunkShip: string | null = null;
      if (wasShip) {
        for (const ship of myShipsRef.current) {
          const cells = getShipCells(ship.row, ship.col, ship.size, ship.orientation);
          const allHit = cells.every(([r, c]) => {
            if (r === row && c === col) return true;
            return currentGrid[r][c] === "hit" || currentGrid[r][c] === "sunk";
          });
          if (allHit) {
            sunkShip = ship.name;
            cells.forEach(([r, c]) => { currentGrid[r][c] = "sunk"; });
          }
        }
      }

      const iAllSunk = allShipsSunk(currentGrid);
      setMyGrid(currentGrid);
      myGridRef.current = currentGrid;

      sendData?.({ type: "result", row, col, hit: wasShip, sunk: sunkShip, allSunk: iAllSunk });

      if (wasShip) {
        playError();
        flash(sunkShip ? `💀 Your ${sunkShip} was sunk!` : "💥 You were hit!");
      } else {
        flash("🌊 They missed!");
      }

      if (iAllSunk) {
        setPhase("gameover");
        setMessage("You lose! 💀");
        setGameOver(true);
        playLose();
      } else {
        setIsMyTurn(true);
        setMessage("Your turn — fire!");
      }
    }

    if (msg.type === "result") {
      const { row, col, hit, sunk, allSunk } = msg as {
        row: number; col: number; hit: boolean; sunk: string | null; allSunk: boolean;
      };
      setEnemyGrid((prev) => {
        const newGrid = prev.map((r) => [...r]);
        if (sunk) {
          const ship = opponentShipsRef.current.find((s) => s.name === sunk);
          if (ship) {
            getShipCells(ship.row, ship.col, ship.size, ship.orientation).forEach(([r, c]) => {
              newGrid[r][c] = "sunk";
            });
          }
        } else {
          newGrid[row][col] = hit ? "hit" : "miss";
        }
        return newGrid;
      });
      if (hit) {
        playMove();
        flash(sunk ? `🔥 You sunk their ${sunk}!` : "🎯 Hit!");
      } else {
        flash("🌊 Miss!");
      }
      if (allSunk) {
        setPhase("gameover");
        setMessage("You win! 🎉");
        setGameOver(true);
        playWin();
      } else {
        setIsMyTurn(false);
        setMessage("Waiting for opponent...");
      }
    }

    if (msg.type === "reset") { resetGame(); }
  }, [lastMessage]);

  useEffect(() => {
    if (isOnline && phase === "setup" && placedShips.length === SHIPS.length && opponentReady) {
      setPhase("battle");
      setIsMyTurn(isHost);
      setMessage(isHost ? "Your turn — fire!" : "Waiting for opponent...");
    }
  }, [isOnline, phase, placedShips.length, opponentReady, isHost]);

  const handleSetupClick = (row: number, col: number) => {
    if (phase !== "setup") return;
    if (currentShipIndex >= SHIPS.length) return;

    const ship = SHIPS[currentShipIndex];
    const grid = isOnline ? myGrid : (setupPlayer === 1 ? myGrid : localP2Grid);
    if (!canPlaceShip(grid, row, col, ship.size, orientation)) {
      playError();
      return;
    }

    playClick();
    const placement: ShipPlacement = { name: ship.name, size: ship.size, row, col, orientation };
    const nextIndex = currentShipIndex + 1;

    if (isOnline) {
      setMyGrid((prev) => placeShipOnGrid(prev, row, col, ship.size, orientation));
      const newPlaced = [...placedShips, placement];
      setPlacedShips(newPlaced);
      setCurrentShipIndex(nextIndex);
      if (newPlaced.length === SHIPS.length) {
        setMyShips(newPlaced);
        myShipsRef.current = newPlaced;
        sendData?.({ type: "ready", ships: newPlaced });
        if (opponentReady) {
          setPhase("battle");
          setIsMyTurn(isHost);
          setMessage(isHost ? "Your turn — fire!" : "Waiting for opponent...");
        } else {
          setMessage("Waiting for opponent to place ships...");
        }
      } else {
        setMessage(`Place your ${SHIPS[nextIndex].name} (${SHIPS[nextIndex].size})`);
      }
    } else {
      if (setupPlayer === 1) {
        setMyGrid((prev) => placeShipOnGrid(prev, row, col, ship.size, orientation));
        const newPlaced = [...placedShips, placement];
        setPlacedShips(newPlaced);
        setCurrentShipIndex(nextIndex);
        if (newPlaced.length === SHIPS.length) {
          setPhase("passing");
          setMessage("Pass the device to Player 2");
          setMyShips(newPlaced);
        } else {
          setMessage(`P1: Place ${SHIPS[nextIndex].name} (${SHIPS[nextIndex].size})`);
        }
      } else {
        setLocalP2Grid((prev) => placeShipOnGrid(prev, row, col, ship.size, orientation));
        const newPlaced = [...placedShips, placement];
        setPlacedShips(newPlaced);
        setCurrentShipIndex(nextIndex);
        if (newPlaced.length === SHIPS.length) {
          setOpponentShips(newPlaced);
          opponentShipsRef.current = newPlaced;
          setPhase("battle");
          setCurrentPlayer(1);
          setIsMyTurn(true);
          setMessage("Player 1's turn — fire!");
        } else {
          setMessage(`P2: Place ${SHIPS[nextIndex].name} (${SHIPS[nextIndex].size})`);
        }
      }
    }
  };

  const handlePassingDone = () => {
    if (setupPlayer === 1) {
      setSetupPlayer(2);
      setCurrentShipIndex(0);
      setPlacedShips([]);
      setOrientation("horizontal");
      setPhase("setup");
      setMessage(`P2: Place ${SHIPS[0].name} (${SHIPS[0].size})`);
    } else {
      setPhase("battle");
      setMessage(`Player ${currentPlayer}'s turn — fire!`);
    }
  };

  const handleBattleClick = (row: number, col: number) => {
    if (phase !== "battle" || gameOver) return;
    if (isOnline) {
      if (!isMyTurn) return;
      if (enemyGrid[row][col] !== "empty") { playError(); return; }
      setEnemyGrid((prev) => {
        const newGrid = prev.map((r) => [...r]);
        newGrid[row][col] = "pending";
        return newGrid;
      });
      sendData?.({ type: "fire", row, col });
      playMove();
    } else {
      const targetGrid = currentPlayer === 1 ? localP2Grid : myGrid;
      const attackGrid = currentPlayer === 1 ? enemyGrid : localP2AttackGrid;
      if (attackGrid[row][col] !== "empty") { playError(); return; }
      playMove();
      const wasShip = targetGrid[row][col] === "ship";
      const newTargetGrid = targetGrid.map((r) => [...r]);
      const newAttackGrid = attackGrid.map((r) => [...r]);
      let sunkShip: string | null = null;
      if (wasShip) {
        newTargetGrid[row][col] = "hit";
        newAttackGrid[row][col] = "hit";
        const ships = currentPlayer === 1 ? opponentShips : myShips;
        for (const ship of ships) {
          const cells = getShipCells(ship.row, ship.col, ship.size, ship.orientation);
          const allHit = cells.every(([r, c]) => newTargetGrid[r][c] === "hit" || newTargetGrid[r][c] === "sunk");
          if (allHit) {
            sunkShip = ship.name;
            cells.forEach(([r, c]) => { newTargetGrid[r][c] = "sunk"; newAttackGrid[r][c] = "sunk"; });
          }
        }
        flash(sunkShip ? `🔥 ${sunkShip} sunk!` : "🎯 Hit!");
      } else {
        newTargetGrid[row][col] = "miss";
        newAttackGrid[row][col] = "miss";
        flash("🌊 Miss!");
      }
      if (currentPlayer === 1) {
        setLocalP2Grid(newTargetGrid);
        setEnemyGrid(newAttackGrid);
      } else {
        setMyGrid(newTargetGrid);
        setLocalP2AttackGrid(newAttackGrid);
      }
      if (allShipsSunk(newTargetGrid)) {
        setPhase("gameover");
        setMessage(`Player ${currentPlayer} wins! 🎉`);
        setGameOver(true);
        playWin();
        return;
      }
      const nextPlayer = currentPlayer === 1 ? 2 : 1;
      setCurrentPlayer(nextPlayer as 1 | 2);
      setPhase("passing");
      setMessage(`Pass the device to Player ${nextPlayer}`);
    }
  };

  const resetGame = () => {
    setMyGrid(createEmptyGrid());
    setEnemyGrid(createEmptyGrid());
    setLocalP2Grid(createEmptyGrid());
    setLocalP2AttackGrid(createEmptyGrid());
    setOnlineOpponentGrid(createEmptyGrid());
    setPhase("setup");
    setPlacedShips([]);
    setCurrentShipIndex(0);
    setOrientation("horizontal");
    setIsMyTurn(true);
    setCurrentPlayer(1);
    setSetupPlayer(1);
    setGameOver(false);
    setOpponentReady(false);
    setMyShips([]);
    setOpponentShips([]);
    setMessage("Place your ships!");
    setStatusFlash(null);
  };

  const handleHover = (row: number, col: number) => {
    if (phase !== "setup" || currentShipIndex >= SHIPS.length) {
      setHoverCells([]);
      return;
    }
    const ship = SHIPS[currentShipIndex];
    const grid = isOnline ? myGrid : (setupPlayer === 1 ? myGrid : localP2Grid);
    const valid = canPlaceShip(grid, row, col, ship.size, orientation);
    setHoverCells(valid ? getShipCells(row, col, ship.size, orientation) : []);
  };

  const renderCell = (
    cellState: CellState,
    row: number,
    col: number,
    onClick: (r: number, c: number) => void,
    isHovered: boolean,
    showShips: boolean
  ) => {
    const base = "w-full aspect-square rounded-[3px] transition-all duration-150 border relative";
    let cellClass = "border-border/20 bg-secondary/40";
    let inner: React.ReactNode = null;

    if (isHovered) {
      cellClass = "border-primary bg-primary/30 shadow-[0_0_6px_hsl(var(--primary)/0.4)]";
    } else if (cellState === "pending") {
      cellClass = "border-accent/50 bg-accent/20";
      inner = <span className="absolute inset-0 flex items-center justify-center"><span className="w-[30%] h-[30%] rounded-full bg-accent animate-pulse" /></span>;
    } else if (cellState === "sunk") {
      cellClass = "border-destructive bg-destructive/50 shadow-[inset_0_0_8px_hsl(var(--destructive)/0.5)]";
      inner = <span className="absolute inset-0 flex items-center justify-center text-destructive-foreground font-bold text-[0.5rem] leading-none">✕</span>;
    } else if (cellState === "hit") {
      cellClass = "border-destructive/70 bg-destructive/30";
      inner = <span className="absolute inset-0 flex items-center justify-center"><span className="w-[40%] h-[40%] rounded-full bg-destructive animate-pulse" /></span>;
    } else if (cellState === "miss") {
      cellClass = "border-muted-foreground/20 bg-muted/30";
      inner = <span className="absolute inset-0 flex items-center justify-center"><span className="w-[25%] h-[25%] rounded-full bg-muted-foreground/40" /></span>;
    } else if (cellState === "ship" && showShips) {
      cellClass = "border-primary/40 bg-primary/20";
      inner = <span className="absolute inset-[15%] rounded-[2px] bg-primary/30" />;
    }

    return (
      <button
        key={`${row}-${col}`}
        className={cn(base, cellClass, "hover:brightness-125 active:scale-95")}
        onClick={() => onClick(row, col)}
        onMouseEnter={() => phase === "setup" && handleHover(row, col)}
      >
        {inner}
      </button>
    );
  };

  const renderGrid = (
    grid: CellState[][],
    onClick: (r: number, c: number) => void,
    showShips: boolean,
    label: string,
    compact = false
  ) => (
    <div className="w-full">
      <p className="text-[10px] text-muted-foreground mb-1.5 font-semibold uppercase tracking-widest">{label}</p>
      <div className="flex">
        {/* Row labels */}
        <div className="flex flex-col mr-0.5" style={{ marginTop: compact ? "12px" : "14px" }}>
          {ROW_LABELS.map((l) => (
            <div key={l} className={cn("grid-label", compact ? "h-[calc((100%-0px)/10)]" : "h-[calc((100%-0px)/10)]")} style={{ height: compact ? undefined : undefined, flex: 1 }}>
              {l}
            </div>
          ))}
        </div>
        <div className="flex-1">
          {/* Column labels */}
          <div className="grid gap-0.5 mb-0.5" style={{ gridTemplateColumns: "repeat(10, 1fr)" }}>
            {COL_LABELS.map((l) => (
              <div key={l} className="grid-label">{l}</div>
            ))}
          </div>
          {/* Grid */}
          <div
            className={cn("grid", compact ? "gap-[1px]" : "gap-0.5")}
            style={{ gridTemplateColumns: "repeat(10, 1fr)" }}
            onMouseLeave={() => setHoverCells([])}
          >
            {grid.map((row, r) =>
              row.map((cell, c) => {
                const isHovered = hoverCells.some(([hr, hc]) => hr === r && hc === c);
                return renderCell(cell, r, c, onClick, isHovered, showShips);
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );

  // Ship health tracker component
  const renderShipHealth = (ships: ShipPlacement[], grid: CellState[][], title: string) => (
    <div className="space-y-1.5">
      <p className="text-[9px] font-semibold uppercase tracking-widest text-muted-foreground">{title}</p>
      {ships.map((ship) => {
        const sunk = isShipSunk(ship, grid);
        const cells = getShipCells(ship.row, ship.col, ship.size, ship.orientation);
        const hitCount = cells.filter(([r, c]) => grid[r][c] === "hit" || grid[r][c] === "sunk").length;
        return (
          <div key={ship.name} className={cn(
            "flex items-center gap-2 text-[10px] px-2 py-1 rounded-md border transition-all",
            sunk 
              ? "bg-destructive/10 border-destructive/30 text-destructive line-through opacity-60" 
              : hitCount > 0
                ? "bg-accent/10 border-accent/30 text-accent"
                : "bg-card border-border text-muted-foreground"
          )}>
            <Ship className="w-3 h-3 flex-shrink-0" />
            <span className="flex-1 font-medium">{ship.name}</span>
            <div className="flex gap-0.5">
              {Array.from({ length: ship.size }).map((_, i) => (
                <div key={i} className={cn(
                  "w-1.5 h-1.5 rounded-full",
                  i < hitCount 
                    ? sunk ? "bg-destructive" : "bg-accent" 
                    : "bg-muted-foreground/30"
                )} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );

  // Passing screen
  if (phase === "passing") {
    return (
      <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col items-center justify-center p-6">
        <EyeOff className="w-16 h-16 text-primary mb-6 animate-pulse" />
        <h2 className="font-display font-bold text-2xl mb-2 animate-fade-in-up">{message}</h2>
        <p className="text-muted-foreground mb-8">Don't peek! 👀</p>
        <Button onClick={handlePassingDone} size="lg" className="gap-2">
          <Eye className="w-5 h-5" /> I'm ready
        </Button>
      </div>
    );
  }

  // Game over screen
  if (phase === "gameover") {
    return (
      <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col items-center justify-center p-6">
        <Anchor className="w-16 h-16 text-primary mb-4 animate-bounce-in" />
        <h2 className="font-display font-bold text-3xl mb-2 text-glow animate-bounce-in">{message}</h2>
        <p className="text-muted-foreground mb-8">All ships destroyed!</p>
        <div className="flex gap-3">
          <Button variant="outline" onClick={onBack} className="gap-2">
            <Home className="w-4 h-4" /> Home
          </Button>
          <Button
            onClick={() => {
              if (isOnline) sendData?.({ type: "reset" });
              resetGame();
            }}
            className="gap-2"
          >
            <RotateCw className="w-4 h-4" /> Rematch
          </Button>
        </div>
      </div>
    );
  }

  const setupGrid = isOnline ? myGrid : (setupPlayer === 1 ? myGrid : localP2Grid);
  const currentShip = currentShipIndex < SHIPS.length ? SHIPS[currentShipIndex] : null;
  const setupProgress = (currentShipIndex / SHIPS.length) * 100;

  return (
    <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between p-4">
        <Button variant="ghost" size="icon" onClick={onBack}>
          <Home className="w-5 h-5" />
        </Button>
        <h1 className="font-display font-bold text-xl">Battleship</h1>
        <div className="w-10" />
      </header>

      {/* Status */}
      <div className="px-4 mb-3">
        <div className="bg-card/80 backdrop-blur-sm border border-border rounded-xl px-4 py-2.5 text-center">
          <p className="text-sm font-medium">{message}</p>
          {statusFlash && (
            <p className="text-xs font-bold text-primary mt-1 animate-status-flash">{statusFlash}</p>
          )}
        </div>
      </div>

      {/* Setup phase */}
      {phase === "setup" && (
        <div className="flex-1 px-4 pb-4 flex flex-col gap-4 animate-fade-in-up">
          {/* Setup progress bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{currentShipIndex}/{SHIPS.length} ships placed</span>
              {currentShip && (
                <span className="text-foreground font-medium">
                  {currentShip.name} ({currentShip.size}) — {orientation}
                </span>
              )}
            </div>
            <Progress value={setupProgress} className="h-1.5" />
          </div>

          <div className="flex items-center justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setOrientation((o) => (o === "horizontal" ? "vertical" : "horizontal"));
                playClick();
              }}
              className="gap-1.5"
            >
              <RotateCw className="w-3.5 h-3.5" /> Rotate
            </Button>
          </div>

          {renderGrid(setupGrid, handleSetupClick, true, isOnline ? "Your Board" : `Player ${setupPlayer}'s Board`)}

          {/* Ship list */}
          <div className="flex flex-wrap gap-2">
            {SHIPS.map((ship, i) => {
              const placed = i < currentShipIndex;
              return (
                <div
                  key={ship.name}
                  className={cn(
                    "text-xs px-2.5 py-1 rounded-full border transition-all",
                    placed
                      ? "bg-primary/20 border-primary/40 text-primary"
                      : i === currentShipIndex
                        ? "bg-accent/20 border-accent/40 text-accent animate-pulse"
                        : "bg-muted/20 border-border text-muted-foreground"
                  )}
                >
                  {placed ? "✓ " : ""}{ship.name}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Battle phase */}
      {phase === "battle" && (
        <div className="flex-1 px-4 pb-4 flex flex-col gap-3 overflow-hidden">
          <div className="flex flex-col md:flex-row gap-3 flex-1">
            <div className="flex-1 min-w-0">
              {renderGrid(
                isOnline ? enemyGrid : (currentPlayer === 1 ? enemyGrid : localP2AttackGrid),
                handleBattleClick,
                false,
                "🎯 Enemy Waters"
              )}
            </div>
            <div className="flex-1 min-w-0 opacity-80">
              {renderGrid(
                isOnline ? myGrid : (currentPlayer === 1 ? myGrid : localP2Grid),
                () => {},
                true,
                "🚢 Your Fleet",
                true
              )}
            </div>
          </div>

          {/* Ship health trackers */}
          <div className="grid grid-cols-2 gap-3">
            {myShips.length > 0 && renderShipHealth(myShips, myGrid, "Your Fleet")}
            {opponentShips.length > 0 && renderShipHealth(
              opponentShips, 
              isOnline ? enemyGrid : (currentPlayer === 1 ? localP2Grid : myGrid),
              "Enemy Fleet"
            )}
          </div>
        </div>
      )}
    </div>
  );
}
