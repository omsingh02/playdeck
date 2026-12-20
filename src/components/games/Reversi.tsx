import { useState, useCallback, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RotateCcw, Home, Trophy } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";
import { toast } from "@/hooks/use-toast";

type Player = 1 | 2;
type Cell = Player | null;
type Board = Cell[][];

const SIZE = 8;
const DIRECTIONS = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1],           [0, 1],
  [1, -1],  [1, 0],  [1, 1],
];

interface GameMessage {
  type: "move" | "reset" | "start";
  row?: number;
  col?: number;
  player?: Player;
}

interface ReversiProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: <T>(data: T) => void;
  lastMessage?: unknown;
}

function createInitialBoard(): Board {
  const board: Board = Array(SIZE).fill(null).map(() => Array(SIZE).fill(null));
  board[3][3] = 2;
  board[3][4] = 1;
  board[4][3] = 1;
  board[4][4] = 2;
  return board;
}

function getFlippedDiscs(board: Board, row: number, col: number, player: Player): [number, number][] {
  if (board[row][col] !== null) return [];
  const opponent: Player = player === 1 ? 2 : 1;
  const allFlipped: [number, number][] = [];

  for (const [dr, dc] of DIRECTIONS) {
    const flipped: [number, number][] = [];
    let r = row + dr;
    let c = col + dc;
    while (r >= 0 && r < SIZE && c >= 0 && c < SIZE && board[r][c] === opponent) {
      flipped.push([r, c]);
      r += dr;
      c += dc;
    }
    if (flipped.length > 0 && r >= 0 && r < SIZE && c >= 0 && c < SIZE && board[r][c] === player) {
      allFlipped.push(...flipped);
    }
  }
  return allFlipped;
}

function getValidMoves(board: Board, player: Player): [number, number][] {
  const moves: [number, number][] = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (getFlippedDiscs(board, r, c, player).length > 0) {
        moves.push([r, c]);
      }
    }
  }
  return moves;
}

function countDiscs(board: Board): { 1: number; 2: number } {
  let p1 = 0, p2 = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell === 1) p1++;
      else if (cell === 2) p2++;
    }
  }
  return { 1: p1, 2: p2 };
}

export function Reversi({ onBack, isOnline = false, isHost = true, sendData, lastMessage }: ReversiProps) {
  const [board, setBoard] = useState<Board>(createInitialBoard);
  const [currentPlayer, setCurrentPlayer] = useState<Player>(1);
  const [gameOver, setGameOver] = useState(false);
  const [lastFlipped, setLastFlipped] = useState<Set<string>>(new Set());
  const [scores, setScores] = useState({ 1: 0, 2: 0, draws: 0 });
  const { playMove, playWin, playLose, playDraw, playClick } = useGameEffects();
  useAmbientMusic(true, "strategic");
  const boardRef = useRef(board);
  const currentPlayerRef = useRef(currentPlayer);
  const gameOverRef = useRef(gameOver);
  boardRef.current = board;
  currentPlayerRef.current = currentPlayer;
  gameOverRef.current = gameOver;

  const myPlayer: Player = isOnline ? (isHost ? 1 : 2) : currentPlayer;
  const isMyTurn = !isOnline || currentPlayer === myPlayer;

  const discCount = countDiscs(board);
  const validMoves = gameOver ? [] : getValidMoves(board, currentPlayer);

  const applyMove = useCallback((b: Board, row: number, col: number, player: Player) => {
    const flipped = getFlippedDiscs(b, row, col, player);
    if (flipped.length === 0) return null;
    const newBoard = b.map(r => [...r]);
    newBoard[row][col] = player;
    for (const [fr, fc] of flipped) {
      newBoard[fr][fc] = player;
    }
    return { newBoard, flipped };
  }, []);

  const checkGameEnd = useCallback((b: Board, nextPlayer: Player): { ended: boolean; skipped: boolean; actualNext: Player } => {
    const nextMoves = getValidMoves(b, nextPlayer);
    if (nextMoves.length > 0) return { ended: false, skipped: false, actualNext: nextPlayer };

    const otherPlayer: Player = nextPlayer === 1 ? 2 : 1;
    const otherMoves = getValidMoves(b, otherPlayer);
    if (otherMoves.length > 0) return { ended: false, skipped: true, actualNext: otherPlayer };

    return { ended: true, skipped: false, actualNext: nextPlayer };
  }, []);

  const finalizeGame = useCallback((b: Board) => {
    const count = countDiscs(b);
    setGameOver(true);
    if (count[1] > count[2]) {
      setScores(s => ({ ...s, 1: s[1] + 1 }));
      if (isOnline) { if (myPlayer === 1) playWin(); else playLose(); } else playWin();
    } else if (count[2] > count[1]) {
      setScores(s => ({ ...s, 2: s[2] + 1 }));
      if (isOnline) { if (myPlayer === 2) playWin(); else playLose(); } else playWin();
    } else {
      setScores(s => ({ ...s, draws: s.draws + 1 }));
      playDraw();
    }
  }, [isOnline, myPlayer, playWin, playLose, playDraw]);

  const processMove = useCallback((row: number, col: number, player: Player, fromNetwork = false) => {
    const b = boardRef.current;
    const result = applyMove(b, row, col, player);
    if (!result) return;

    const { newBoard, flipped } = result;
    setBoard(newBoard);
    setLastFlipped(new Set(flipped.map(([r, c]) => `${r},${c}`)));
    boardRef.current = newBoard;
    playMove();

    if (!fromNetwork && isOnline && sendData) {
      sendData({ type: "move", row, col, player });
    }

    const nextPlayer: Player = player === 1 ? 2 : 1;
    const { ended, skipped, actualNext } = checkGameEnd(newBoard, nextPlayer);

    if (ended) {
      finalizeGame(newBoard);
    } else if (skipped) {
      toast({ title: `Player ${nextPlayer} has no moves — skipped!`, duration: 2000 });
      setCurrentPlayer(actualNext);
      currentPlayerRef.current = actualNext;
    } else {
      setCurrentPlayer(actualNext);
      currentPlayerRef.current = actualNext;
    }
  }, [applyMove, checkGameEnd, finalizeGame, isOnline, sendData, playMove]);

  // Handle network messages
  useEffect(() => {
    if (!isOnline || !lastMessage) return;
    const msg = lastMessage as GameMessage;
    if (msg.type === "move" && msg.row !== undefined && msg.col !== undefined && msg.player) {
      processMove(msg.row, msg.col, msg.player, true);
    } else if (msg.type === "reset") {
      setBoard(createInitialBoard());
      setCurrentPlayer(1);
      setGameOver(false);
      setLastFlipped(new Set());
    }
  }, [lastMessage, isOnline, processMove]);

  const handleCellClick = (row: number, col: number) => {
    if (gameOver || (isOnline && !isMyTurn)) return;
    if (!validMoves.some(([r, c]) => r === row && c === col)) return;
    processMove(row, col, currentPlayer);
  };

  const resetGame = () => {
    playClick();
    setBoard(createInitialBoard());
    setCurrentPlayer(1);
    setGameOver(false);
    setLastFlipped(new Set());
    if (isOnline && sendData) sendData({ type: "reset" });
  };

  const isValidMove = (row: number, col: number) =>
    !gameOver && isMyTurn && validMoves.some(([r, c]) => r === row && c === col);

  const winner = gameOver ? (discCount[1] > discCount[2] ? 1 : discCount[2] > discCount[1] ? 2 : null) : null;

  return (
    <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between p-4">
        <Button variant="ghost" size="icon" onClick={onBack}>
          <Home className="w-5 h-5" />
        </Button>
        <h1 className="font-display font-bold text-xl">Reversi</h1>
        <Button variant="ghost" size="icon" onClick={resetGame}>
          <RotateCcw className="w-5 h-5" />
        </Button>
      </header>

      {/* Score Tracker */}
      <div className="flex items-center justify-center gap-4 px-4 mb-2">
        <div className={cn(
          "flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-medium",
          "bg-primary/10 border-primary/30 text-primary"
        )}>
          <span className="w-3 h-3 rounded-full bg-primary" />
          <span>{scores[1]}</span>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-border text-sm text-muted-foreground">
          <Trophy className="w-3.5 h-3.5" />
          <span>{scores.draws}</span>
        </div>
        <div className={cn(
          "flex items-center gap-2 px-3 py-1.5 rounded-lg border text-sm font-medium",
          "bg-accent/10 border-accent/30 text-accent"
        )}>
          <span className="w-3 h-3 rounded-full bg-accent" />
          <span>{scores[2]}</span>
        </div>
      </div>

      {/* Disc Count */}
      <div className="flex items-center justify-center gap-6 text-sm text-muted-foreground mb-1">
        <span className="flex items-center gap-1.5">
          <span className="w-4 h-4 rounded-full bg-primary border border-primary/50" />
          {discCount[1]}
        </span>
        <span className="text-muted-foreground/40">vs</span>
        <span className="flex items-center gap-1.5">
          <span className="w-4 h-4 rounded-full bg-accent border border-accent/50" />
          {discCount[2]}
        </span>
      </div>

      {/* Online indicator */}
      {isOnline && (
        <div className="text-center mb-1">
          <span className={cn(
            "text-xs px-3 py-1 rounded-full inline-flex items-center gap-1.5",
            isHost ? "bg-primary/20 text-primary" : "bg-accent/20 text-accent"
          )}>
            <span className="relative flex h-1.5 w-1.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-current opacity-75" />
              <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-current" />
            </span>
            You are Player {myPlayer}
          </span>
        </div>
      )}

      {/* Game Status */}
      <div className="text-center py-3">
        {gameOver ? (
          <p className="text-2xl font-display font-bold animate-bounce-in">
            {winner ? (
              <span className={cn(winner === 1 ? "text-primary text-glow" : "text-accent text-glow-accent")}>
                {isOnline ? (winner === myPlayer ? "You win! 🎉" : "You lose!") : `Player ${winner} wins!`}
              </span>
            ) : (
              <span className="text-muted-foreground">It's a draw!</span>
            )}
          </p>
        ) : (
          <p className="text-lg text-muted-foreground">
            {isOnline ? (
              isMyTurn ? (
                <span className={cn("font-bold", myPlayer === 1 ? "text-primary" : "text-accent")}>Your turn</span>
              ) : (
                <span className="animate-pulse">Opponent's turn...</span>
              )
            ) : (
              <>
                <span className={cn("font-bold", currentPlayer === 1 ? "text-primary" : "text-accent")}>
                  Player {currentPlayer}
                </span>'s turn
              </>
            )}
          </p>
        )}
      </div>

      {/* Board */}
      <div className="flex-1 flex items-start justify-center px-4">
        <div className="bg-card rounded-2xl p-3 border border-border grid-glow">
          <div className="grid grid-cols-8 gap-1">
            {Array(SIZE).fill(null).map((_, row) =>
              Array(SIZE).fill(null).map((_, col) => {
                const cell = board[row][col];
                const valid = isValidMove(row, col);
                const flipped = lastFlipped.has(`${row},${col}`);

                return (
                  <button
                    key={`${row}-${col}`}
                    onClick={() => handleCellClick(row, col)}
                    className={cn(
                      "w-9 h-9 sm:w-10 sm:h-10 rounded-sm transition-all duration-200",
                      "bg-secondary/60 border border-border/50",
                      valid && "cursor-pointer hover:bg-secondary",
                      !valid && "cursor-default"
                    )}
                  >
                    {cell !== null ? (
                      <div className={cn(
                        "w-7 h-7 sm:w-8 sm:h-8 rounded-full mx-auto transition-all duration-300",
                        cell === 1 ? "bg-primary shadow-[0_0_8px_hsl(var(--primary)/0.4)]" : "bg-accent shadow-[0_0_8px_hsl(var(--accent)/0.4)]",
                        flipped && "animate-scale-in"
                      )} />
                    ) : valid ? (
                      <div className={cn(
                        "w-2.5 h-2.5 rounded-full mx-auto opacity-40",
                        currentPlayer === 1 ? "bg-primary" : "bg-accent"
                      )} />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Play Again */}
      {gameOver && (
        <div className="p-6 animate-slide-up">
          <Button onClick={resetGame} className="w-full" size="lg">
            Play Again
          </Button>
        </div>
      )}
    </div>
  );
}
