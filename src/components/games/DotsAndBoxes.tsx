import { useState, useCallback, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Home, RotateCcw } from "lucide-react";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";

interface DotsAndBoxesProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: <T>(data: T) => void;
  lastMessage?: unknown;
}

const GRID = 5; // 5x5 dots = 4x4 boxes
const TOTAL_BOXES = (GRID - 1) * (GRID - 1);

// Lines: horizontal lines = GRID * (GRID-1), vertical lines = (GRID-1) * GRID
// h[row][col]: line between dot(row,col) and dot(row,col+1)
// v[row][col]: line between dot(row,col) and dot(row+1,col)

type LineType = "h" | "v";
interface Line { type: LineType; row: number; col: number; }

function lineKey(l: Line) { return `${l.type}-${l.row}-${l.col}`; }

export function DotsAndBoxes({ onBack, isOnline, isHost, sendData, lastMessage }: DotsAndBoxesProps) {
  useAmbientMusic(true, "strategic");

  const [lines, setLines] = useState<Set<string>>(new Set());
  const [boxes, setBoxes] = useState<Map<string, 1 | 2>>(new Map());
  const [currentPlayer, setCurrentPlayer] = useState<1 | 2>(1);
  const [scores, setScores] = useState<[number, number]>([0, 0]);
  const [gameOver, setGameOver] = useState(false);

  const myPlayer: 1 | 2 = isOnline ? (isHost ? 1 : 2) : currentPlayer;
  const isMyTurn = !isOnline || myPlayer === currentPlayer;

  const checkBoxes = useCallback((newLines: Set<string>, line: Line): number => {
    let completed = 0;
    const adjacentBoxes: { row: number; col: number }[] = [];

    if (line.type === "h") {
      // Box above: row-1, col
      if (line.row > 0) adjacentBoxes.push({ row: line.row - 1, col: line.col });
      // Box below: row, col
      if (line.row < GRID - 1) adjacentBoxes.push({ row: line.row, col: line.col });
    } else {
      // Box left: row, col-1
      if (line.col > 0) adjacentBoxes.push({ row: line.row, col: line.col - 1 });
      // Box right: row, col
      if (line.col < GRID - 1) adjacentBoxes.push({ row: line.row, col: line.col });
    }

    adjacentBoxes.forEach(({ row, col }) => {
      if (row < 0 || row >= GRID - 1 || col < 0 || col >= GRID - 1) return;
      const top = lineKey({ type: "h", row, col });
      const bottom = lineKey({ type: "h", row: row + 1, col });
      const left = lineKey({ type: "v", row, col });
      const right = lineKey({ type: "v", row, col: col + 1 });

      if (newLines.has(top) && newLines.has(bottom) && newLines.has(left) && newLines.has(right)) {
        const bk = `${row}-${col}`;
        if (!boxes.has(bk)) {
          completed++;
          setBoxes((prev) => new Map(prev).set(bk, currentPlayer));
        }
      }
    });

    return completed;
  }, [boxes, currentPlayer]);

  const placeLine = useCallback((line: Line, fromNetwork = false) => {
    const key = lineKey(line);
    if (lines.has(key)) return;
    if (!fromNetwork && !isMyTurn) return;

    const newLines = new Set(lines);
    newLines.add(key);
    setLines(newLines);

    const completed = checkBoxes(newLines, line);
    const newScores: [number, number] = [...scores];
    newScores[currentPlayer - 1] += completed;
    setScores(newScores);

    if (newScores[0] + newScores[1] >= TOTAL_BOXES) {
      setGameOver(true);
    } else if (completed === 0) {
      setCurrentPlayer(currentPlayer === 1 ? 2 : 1);
    }
    // If completed > 0, same player goes again

    if (!fromNetwork && isOnline && sendData) {
      sendData({ type: "move", line });
    }
  }, [lines, isMyTurn, checkBoxes, scores, currentPlayer, isOnline, sendData]);

  // Handle online messages
  useEffect(() => {
    if (!lastMessage || !isOnline) return;
    const msg = lastMessage as { type: string; line?: Line };
    if (msg.type === "move" && msg.line) {
      placeLine(msg.line, true);
    }
    if (msg.type === "reset") {
      resetGame();
    }
  }, [lastMessage]);

  const resetGame = () => {
    setLines(new Set());
    setBoxes(new Map());
    setCurrentPlayer(1);
    setScores([0, 0]);
    setGameOver(false);
  };

  const handleReset = () => {
    resetGame();
    if (isOnline && sendData) sendData({ type: "reset" });
  };

  // Render helpers
  const renderHLine = (row: number, col: number) => {
    const key = lineKey({ type: "h", row, col });
    const placed = lines.has(key);
    return (
      <button
        key={`h-${row}-${col}`}
        onClick={() => placeLine({ type: "h", row, col })}
        disabled={placed || gameOver || !isMyTurn}
        className={`
          w-12 h-2 rounded-full transition-all
          ${placed ? "bg-primary" : "bg-border hover:bg-primary/50 cursor-pointer"}
          ${!placed && !gameOver && isMyTurn ? "hover:scale-y-150" : ""}
        `}
      />
    );
  };

  const renderVLine = (row: number, col: number) => {
    const key = lineKey({ type: "v", row, col });
    const placed = lines.has(key);
    return (
      <button
        key={`v-${row}-${col}`}
        onClick={() => placeLine({ type: "v", row, col })}
        disabled={placed || gameOver || !isMyTurn}
        className={`
          w-2 h-12 rounded-full transition-all
          ${placed ? "bg-primary" : "bg-border hover:bg-primary/50 cursor-pointer"}
          ${!placed && !gameOver && isMyTurn ? "hover:scale-x-150" : ""}
        `}
      />
    );
  };

  const renderBox = (row: number, col: number) => {
    const owner = boxes.get(`${row}-${col}`);
    return (
      <div
        key={`box-${row}-${col}`}
        className={`
          w-12 h-12 rounded-sm transition-colors flex items-center justify-center text-xs font-bold
          ${owner === 1 ? "bg-primary/30 text-primary" : ""}
          ${owner === 2 ? "bg-accent/30 text-accent" : ""}
          ${!owner ? "bg-transparent" : ""}
        `}
      >
        {owner ? `P${owner}` : ""}
      </div>
    );
  };

  const p1Label = isOnline ? (isHost ? "You" : "Opponent") : "P1";
  const p2Label = isOnline ? (isHost ? "Opponent" : "You") : "P2";
  const winner = gameOver ? (scores[0] > scores[1] ? p1Label : scores[1] > scores[0] ? p2Label : "Tie") : null;

  return (
    <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col">
      <header className="flex items-center justify-between p-4">
        <Button variant="ghost" size="icon" onClick={onBack}>
          <Home className="w-5 h-5" />
        </Button>
        <div className="flex gap-6">
          <div className={`text-center ${currentPlayer === 1 && !gameOver ? "opacity-100" : "opacity-50"}`}>
            <p className="text-xs text-muted-foreground">{p1Label}</p>
            <p className="font-display font-bold text-lg text-primary">{scores[0]}</p>
          </div>
          <div className={`text-center ${currentPlayer === 2 && !gameOver ? "opacity-100" : "opacity-50"}`}>
            <p className="text-xs text-muted-foreground">{p2Label}</p>
            <p className="font-display font-bold text-lg text-accent">{scores[1]}</p>
          </div>
        </div>
        <Button variant="ghost" size="icon" onClick={handleReset}>
          <RotateCcw className="w-5 h-5" />
        </Button>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-4 gap-4">
        {gameOver && (
          <div className="text-center animate-fade-in-up mb-2">
            <h2 className="font-display text-2xl font-bold">
              {winner === "Tie" ? "It's a tie!" : `${winner} wins!`}
            </h2>
          </div>
        )}

        {!gameOver && (
          <p className="text-sm text-muted-foreground">
            {isMyTurn ? "Your turn" : `${currentPlayer === 1 ? p1Label : p2Label}'s turn`}
          </p>
        )}

        {/* Board */}
        <div className="flex flex-col items-center gap-0">
          {Array.from({ length: GRID }).map((_, row) => (
            <div key={`row-${row}`}>
              {/* Dot row + horizontal lines */}
              <div className="flex items-center gap-0">
                {Array.from({ length: GRID }).map((_, col) => (
                  <div key={`dr-${row}-${col}`} className="flex items-center">
                    <div className="w-3 h-3 rounded-full bg-foreground/70" />
                    {col < GRID - 1 && renderHLine(row, col)}
                  </div>
                ))}
              </div>
              {/* Vertical lines + boxes row */}
              {row < GRID - 1 && (
                <div className="flex items-center gap-0">
                  {Array.from({ length: GRID }).map((_, col) => (
                    <div key={`vr-${row}-${col}`} className="flex items-center">
                      {renderVLine(row, col)}
                      {col < GRID - 1 && renderBox(row, col)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
