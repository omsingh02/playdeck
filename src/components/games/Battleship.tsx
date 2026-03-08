import { useState, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Home, RotateCw, Check, Eye, EyeOff } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";

// Ship definitions
const SHIPS = [
  { name: "Carrier", size: 5 },
  { name: "Battleship", size: 4 },
  { name: "Cruiser", size: 3 },
  { name: "Submarine", size: 3 },
  { name: "Destroyer", size: 2 },
] as const;

type CellState = "empty" | "ship" | "hit" | "miss" | "sunk";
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

export function Battleship({ onBack, isOnline = false, isHost = false, sendData, lastMessage }: BattleshipProps) {
  const { playMove, playWin, playLose, playError, playClick } = useGameEffects();

  // Player grids: own ships + enemy attacks on us
  const [myGrid, setMyGrid] = useState<CellState[][]>(createEmptyGrid());
  const [enemyGrid, setEnemyGrid] = useState<CellState[][]>(createEmptyGrid());

  // For local mode: opponent's hidden grid
  const [opponentGrid, setOpponentGrid] = useState<CellState[][]>(createEmptyGrid());
  const [opponentAttackGrid, setOpponentAttackGrid] = useState<CellState[][]>(createEmptyGrid());

  // Setup state
  const [phase, setPhase] = useState<Phase>("setup");
  const [placedShips, setPlacedShips] = useState<ShipPlacement[]>([]);
  const [currentShipIndex, setCurrentShipIndex] = useState(0);
  const [orientation, setOrientation] = useState<Orientation>("horizontal");
  const [hoverCells, setHoverCells] = useState<[number, number][]>([]);

  // Battle state
  const [isMyTurn, setIsMyTurn] = useState(true);
  const [currentPlayer, setCurrentPlayer] = useState<1 | 2>(1); // local mode
  const [setupPlayer, setSetupPlayer] = useState<1 | 2>(1); // local setup tracking
  const [message, setMessage] = useState("Place your ships!");
  const [gameOver, setGameOver] = useState(false);

  // Online state
  const [opponentReady, setOpponentReady] = useState(false);
  const [myShipsForOnline, setMyShipsForOnline] = useState<ShipPlacement[]>([]);
  const [opponentShips, setOpponentShips] = useState<ShipPlacement[]>([]);

  // Check if all ships of a player are sunk
  const allShipsSunk = useCallback((grid: CellState[][]): boolean => {
    return !grid.some((row) => row.some((cell) => cell === "ship"));
  }, []);

  // Handle online messages
  useEffect(() => {
    if (!isOnline || !lastMessage || typeof lastMessage !== "object") return;
    const msg = lastMessage as Record<string, unknown>;

    if (msg.type === "ready") {
      setOpponentReady(true);
      setOpponentShips(msg.ships as ShipPlacement[]);
      // Build opponent grid from their ships
      let grid = createEmptyGrid();
      (msg.ships as ShipPlacement[]).forEach((ship) => {
        grid = placeShipOnGrid(grid, ship.row, ship.col, ship.size, ship.orientation);
      });
      setOpponentGrid(grid);

      if (phase === "battle") {
        setMessage(isMyTurn ? "Your turn — fire!" : "Waiting for opponent...");
      }
    }

    if (msg.type === "fire") {
      const { row, col } = msg as { row: number; col: number };
      setMyGrid((prev) => {
        const newGrid = prev.map((r) => [...r]);
        const wasShip = newGrid[row][col] === "ship";
        newGrid[row][col] = wasShip ? "hit" : "miss";

        // Check if a ship was sunk
        let sunkShip: string | null = null;
        if (wasShip) {
          for (const ship of myShipsForOnline) {
            const cells = getShipCells(ship.row, ship.col, ship.size, ship.orientation);
            const allHit = cells.every(([r, c]) => {
              if (r === row && c === col) return true;
              return newGrid[r][c] === "hit" || newGrid[r][c] === "sunk";
            });
            if (allHit) {
              sunkShip = ship.name;
              cells.forEach(([r, c]) => {
                newGrid[r][c] = "sunk";
              });
            }
          }
        }

        sendData?.({
          type: "result",
          row,
          col,
          hit: wasShip,
          sunk: sunkShip,
          allSunk: allShipsSunk(newGrid),
        });

        if (wasShip) playError();
        return newGrid;
      });
      setIsMyTurn(true);
      setMessage("Your turn — fire!");
    }

    if (msg.type === "result") {
      const { row, col, hit, sunk, allSunk } = msg as {
        row: number; col: number; hit: boolean; sunk: string | null; allSunk: boolean;
      };
      setEnemyGrid((prev) => {
        const newGrid = prev.map((r) => [...r]);
        if (sunk) {
          // Mark all cells of sunk ship
          const ship = opponentShips.find((s) => s.name === sunk);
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

      if (hit) playMove();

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

    if (msg.type === "reset") {
      resetGame();
    }
  }, [lastMessage]);

  // Transition to battle when both players ready (online)
  useEffect(() => {
    if (isOnline && phase === "setup" && placedShips.length === SHIPS.length && opponentReady) {
      setPhase("battle");
      setIsMyTurn(isHost);
      setMessage(isHost ? "Your turn — fire!" : "Waiting for opponent...");
    }
  }, [isOnline, phase, placedShips.length, opponentReady, isHost]);

  const handleSetupClick = (row: number, col: number) => {
    if (phase !== "setup") return;

    const localCurrentShipIndex = currentShipIndex;
    if (localCurrentShipIndex >= SHIPS.length) return;

    const ship = SHIPS[localCurrentShipIndex];
    if (!canPlaceShip(isOnline ? myGrid : (setupPlayer === 1 ? myGrid : opponentGrid), row, col, ship.size, orientation)) {
      playError();
      return;
    }

    playClick();

    const placement: ShipPlacement = { name: ship.name, size: ship.size, row, col, orientation };

    if (isOnline) {
      setMyGrid((prev) => placeShipOnGrid(prev, row, col, ship.size, orientation));
      const newPlaced = [...placedShips, placement];
      setPlacedShips(newPlaced);
      setCurrentShipIndex(localCurrentShipIndex + 1);

      if (newPlaced.length === SHIPS.length) {
        setMyShipsForOnline(newPlaced);
        sendData?.({ type: "ready", ships: newPlaced });
        if (opponentReady) {
          setPhase("battle");
          setIsMyTurn(isHost);
          setMessage(isHost ? "Your turn — fire!" : "Waiting for opponent...");
        } else {
          setMessage("Waiting for opponent to place ships...");
        }
      } else {
        setMessage(`Place your ${SHIPS[localCurrentShipIndex + 1].name} (${SHIPS[localCurrentShipIndex + 1].size})`);
      }
    } else {
      // Local mode
      if (setupPlayer === 1) {
        setMyGrid((prev) => placeShipOnGrid(prev, row, col, ship.size, orientation));
        const newPlaced = [...placedShips, placement];
        setPlacedShips(newPlaced);
        setCurrentShipIndex(localCurrentShipIndex + 1);

        if (newPlaced.length === SHIPS.length) {
          setPhase("passing");
          setMessage("Pass the device to Player 2");
          setMyShipsForOnline(newPlaced); // store P1 ships
        } else {
          setMessage(`P1: Place ${SHIPS[localCurrentShipIndex + 1].name} (${SHIPS[localCurrentShipIndex + 1].size})`);
        }
      } else {
        setOpponentGrid((prev) => placeShipOnGrid(prev, row, col, ship.size, orientation));
        const newPlaced = [...placedShips, placement];
        setPlacedShips(newPlaced);
        setCurrentShipIndex(localCurrentShipIndex + 1);

        if (newPlaced.length === SHIPS.length) {
          setOpponentShips(newPlaced);
          setPhase("battle");
          setCurrentPlayer(1);
          setIsMyTurn(true);
          setMessage("Player 1's turn — fire!");
        } else {
          setMessage(`P2: Place ${SHIPS[localCurrentShipIndex + 1].name} (${SHIPS[localCurrentShipIndex + 1].size})`);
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
      // Between turns
      setPhase("battle");
      setMessage(`Player ${currentPlayer}'s turn — fire!`);
    }
  };

  const handleBattleClick = (row: number, col: number) => {
    if (phase !== "battle" || gameOver) return;

    if (isOnline) {
      if (!isMyTurn) return;
      if (enemyGrid[row][col] !== "empty") {
        playError();
        return;
      }
      sendData?.({ type: "fire", row, col });
      playMove();
    } else {
      // Local mode
      const targetGrid = currentPlayer === 1 ? opponentGrid : myGrid;
      const attackGrid = currentPlayer === 1 ? enemyGrid : opponentAttackGrid;

      if (attackGrid[row][col] !== "empty") {
        playError();
        return;
      }

      playMove();
      const wasShip = targetGrid[row][col] === "ship";
      const newTargetGrid = targetGrid.map((r) => [...r]);
      const newAttackGrid = attackGrid.map((r) => [...r]);

      let sunkShip: string | null = null;
      if (wasShip) {
        newTargetGrid[row][col] = "hit";
        newAttackGrid[row][col] = "hit";

        // Check sunk
        const ships = currentPlayer === 1 ? opponentShips : myShipsForOnline;
        for (const ship of ships) {
          const cells = getShipCells(ship.row, ship.col, ship.size, ship.orientation);
          const allHit = cells.every(([r, c]) => newTargetGrid[r][c] === "hit" || newTargetGrid[r][c] === "sunk");
          if (allHit) {
            sunkShip = ship.name;
            cells.forEach(([r, c]) => {
              newTargetGrid[r][c] = "sunk";
              newAttackGrid[r][c] = "sunk";
            });
          }
        }
      } else {
        newTargetGrid[row][col] = "miss";
        newAttackGrid[row][col] = "miss";
      }

      if (currentPlayer === 1) {
        setOpponentGrid(newTargetGrid);
        setEnemyGrid(newAttackGrid);
      } else {
        setMyGrid(newTargetGrid);
        setOpponentAttackGrid(newAttackGrid);
      }

      if (allShipsSunk(newTargetGrid)) {
        setPhase("gameover");
        setMessage(`Player ${currentPlayer} wins! 🎉`);
        setGameOver(true);
        playWin();
        return;
      }

      // Switch turns with passing screen
      const nextPlayer = currentPlayer === 1 ? 2 : 1;
      setCurrentPlayer(nextPlayer as 1 | 2);
      setPhase("passing");
      setMessage(`Pass the device to Player ${nextPlayer}`);
    }
  };

  const resetGame = () => {
    setMyGrid(createEmptyGrid());
    setEnemyGrid(createEmptyGrid());
    setOpponentGrid(createEmptyGrid());
    setOpponentAttackGrid(createEmptyGrid());
    setPhase("setup");
    setPlacedShips([]);
    setCurrentShipIndex(0);
    setOrientation("horizontal");
    setIsMyTurn(true);
    setCurrentPlayer(1);
    setSetupPlayer(1);
    setGameOver(false);
    setOpponentReady(false);
    setMyShipsForOnline([]);
    setOpponentShips([]);
    setMessage("Place your ships!");
  };

  const handleHover = (row: number, col: number) => {
    if (phase !== "setup" || currentShipIndex >= SHIPS.length) {
      setHoverCells([]);
      return;
    }
    const ship = SHIPS[currentShipIndex];
    const cells = getShipCells(row, col, ship.size, orientation);
    const grid = isOnline ? myGrid : (setupPlayer === 1 ? myGrid : opponentGrid);
    const valid = canPlaceShip(grid, row, col, ship.size, orientation);
    setHoverCells(valid ? cells : []);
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
      <p className="text-[10px] text-muted-foreground mb-1 font-semibold uppercase tracking-widest">{label}</p>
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
  );

  // Passing screen
  if (phase === "passing") {
    return (
      <div className="min-h-screen bg-hero-gradient flex flex-col items-center justify-center p-6">
        <EyeOff className="w-16 h-16 text-primary mb-6 animate-pulse" />
        <h2 className="font-display font-bold text-2xl mb-2">{message}</h2>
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
      <div className="min-h-screen bg-hero-gradient flex flex-col items-center justify-center p-6">
        <h2 className="font-display font-bold text-3xl mb-2 text-glow">{message}</h2>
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

  const setupGrid = isOnline ? myGrid : (setupPlayer === 1 ? myGrid : opponentGrid);
  const currentShip = currentShipIndex < SHIPS.length ? SHIPS[currentShipIndex] : null;

  return (
    <div className="min-h-screen bg-hero-gradient flex flex-col">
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
        <div className="bg-card border border-border rounded-xl px-4 py-2.5 text-center">
          <p className="text-sm font-medium">{message}</p>
        </div>
      </div>

      {/* Setup phase */}
      {phase === "setup" && (
        <div className="flex-1 px-4 pb-4 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            {currentShip && (
              <p className="text-sm text-muted-foreground">
                {currentShip.name} ({currentShip.size} cells) —{" "}
                <span className="text-foreground">{orientation}</span>
              </p>
            )}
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
                    "text-xs px-2.5 py-1 rounded-full border",
                    placed
                      ? "bg-primary/20 border-primary/40 text-primary"
                      : i === currentShipIndex
                        ? "bg-accent/20 border-accent/40 text-accent"
                        : "bg-muted/20 border-border text-muted-foreground"
                  )}
                >
                  {ship.name}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Battle phase — side by side on desktop, stacked compact on mobile */}
      {phase === "battle" && (
        <div className="flex-1 px-4 pb-4 flex flex-col md:flex-row gap-3 overflow-hidden">
          {/* Attack grid — primary focus */}
          <div className="flex-1 min-w-0">
            {renderGrid(
              isOnline ? enemyGrid : (currentPlayer === 1 ? enemyGrid : opponentAttackGrid),
              handleBattleClick,
              false,
              "🎯 Enemy Waters"
            )}
          </div>

          {/* Own grid — smaller reference */}
          <div className="flex-1 min-w-0 opacity-80">
            {renderGrid(
              isOnline ? myGrid : (currentPlayer === 1 ? myGrid : opponentGrid),
              () => {},
              true,
              "🚢 Your Fleet",
              true
            )}
          </div>
        </div>
      )}
    </div>
  );
}
