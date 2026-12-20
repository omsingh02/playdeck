import { useState, useCallback, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { RotateCcw, Home, Trophy, Crown } from "lucide-react";
import { useGameEffects } from "@/hooks/useGameEffects";
import { useAmbientMusic } from "@/hooks/useAmbientMusic";

type Player = 1 | 2;
type Piece = { player: Player; king: boolean } | null;
type Board = Piece[][];

const SIZE = 8;

interface GameMessage {
  type: "move" | "reset" | "start";
  from?: [number, number];
  to?: [number, number];
}

interface CheckersProps {
  onBack: () => void;
  isOnline?: boolean;
  isHost?: boolean;
  sendData?: <T>(data: T) => void;
  lastMessage?: unknown;
}

function createInitialBoard(): Board {
  const board: Board = Array(SIZE).fill(null).map(() => Array(SIZE).fill(null));
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < SIZE; c++) {
      if ((r + c) % 2 === 1) board[r][c] = { player: 2, king: false };
    }
  }
  for (let r = 5; r < 8; r++) {
    for (let c = 0; c < SIZE; c++) {
      if ((r + c) % 2 === 1) board[r][c] = { player: 1, king: false };
    }
  }
  return board;
}

function getJumps(board: Board, r: number, c: number, piece: NonNullable<Piece>): [number, number][] {
  const dirs = piece.king
    ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
    : piece.player === 1
      ? [[-1, -1], [-1, 1]]
      : [[1, -1], [1, 1]];
  const jumps: [number, number][] = [];
  for (const [dr, dc] of dirs) {
    const mr = r + dr, mc = c + dc;
    const jr = r + dr * 2, jc = c + dc * 2;
    if (jr >= 0 && jr < SIZE && jc >= 0 && jc < SIZE
      && board[mr][mc] && board[mr][mc]!.player !== piece.player
      && !board[jr][jc]) {
      jumps.push([jr, jc]);
    }
  }
  return jumps;
}

function getMoves(board: Board, r: number, c: number, piece: NonNullable<Piece>): [number, number][] {
  const dirs = piece.king
    ? [[-1, -1], [-1, 1], [1, -1], [1, 1]]
    : piece.player === 1
      ? [[-1, -1], [-1, 1]]
      : [[1, -1], [1, 1]];
  const moves: [number, number][] = [];
  for (const [dr, dc] of dirs) {
    const nr = r + dr, nc = c + dc;
    if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && !board[nr][nc]) {
      moves.push([nr, nc]);
    }
  }
  return moves;
}

function playerHasJumps(board: Board, player: Player): boolean {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const p = board[r][c];
      if (p && p.player === player && getJumps(board, r, c, p).length > 0) return true;
    }
  }
  return false;
}

function getAllValidMoves(board: Board, player: Player): { from: [number, number]; to: [number, number] }[] {
  const hasJumps = playerHasJumps(board, player);
  const result: { from: [number, number]; to: [number, number] }[] = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const p = board[r][c];
      if (!p || p.player !== player) continue;
      const targets = hasJumps ? getJumps(board, r, c, p) : getMoves(board, r, c, p);
      for (const t of targets) result.push({ from: [r, c], to: t });
    }
  }
  return result;
}

function countPieces(board: Board): { 1: number; 2: number } {
  let p1 = 0, p2 = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell?.player === 1) p1++;
      else if (cell?.player === 2) p2++;
    }
  }
  return { 1: p1, 2: p2 };
}

export function Checkers({ onBack, isOnline = false, isHost = true, sendData, lastMessage }: CheckersProps) {
  const [board, setBoard] = useState<Board>(createInitialBoard);
  const [currentPlayer, setCurrentPlayer] = useState<Player>(1);
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [gameOver, setGameOver] = useState(false);
  const [winner, setWinner] = useState<Player | null>(null);
  const [scores, setScores] = useState({ 1: 0, 2: 0, draws: 0 });
  const { playMove, playWin, playLose, playClick } = useGameEffects();
  useAmbientMusic(true, "strategic");
  const boardRef = useRef(board);
  const currentPlayerRef = useRef(currentPlayer);
  const gameOverRef = useRef(gameOver);
  boardRef.current = board;
  currentPlayerRef.current = currentPlayer;
  gameOverRef.current = gameOver;

  const myPlayer: Player = isOnline ? (isHost ? 1 : 2) : currentPlayer;
  const isMyTurn = !isOnline || currentPlayer === myPlayer;

  const hasJumps = playerHasJumps(board, currentPlayer);

  const getValidTargets = useCallback((r: number, c: number): [number, number][] => {
    const p = boardRef.current[r][c];
    if (!p || p.player !== currentPlayerRef.current) return [];
    return hasJumps ? getJumps(boardRef.current, r, c, p) : getMoves(boardRef.current, r, c, p);
  }, [hasJumps]);

  const executeMove = useCallback((fromR: number, fromC: number, toR: number, toC: number, b: Board, player: Player) => {
    const newBoard = b.map(row => row.map(c => c ? { ...c } : null));
    const piece = { ...newBoard[fromR][fromC]! };
    newBoard[fromR][fromC] = null;

    // Check if jump
    const isJump = Math.abs(toR - fromR) === 2;
    if (isJump) {
      const midR = (fromR + toR) / 2;
      const midC = (fromC + toC) / 2;
      newBoard[midR][midC] = null;
    }

    // King promotion
    if ((player === 1 && toR === 0) || (player === 2 && toR === 7)) {
      piece.king = true;
    }
    newBoard[toR][toC] = piece;

    // Check for multi-jump
    if (isJump) {
      const furtherJumps = getJumps(newBoard, toR, toC, piece);
      if (furtherJumps.length > 0) {
        return { newBoard, multiJump: true, jumpFrom: [toR, toC] as [number, number] };
      }
    }

    return { newBoard, multiJump: false, jumpFrom: null };
  }, []);

  const finishTurn = useCallback((newBoard: Board, player: Player) => {
    const nextPlayer: Player = player === 1 ? 2 : 1;
    const nextMoves = getAllValidMoves(newBoard, nextPlayer);
    
    if (nextMoves.length === 0) {
      setGameOver(true);
      setWinner(player);
      setScores(s => ({ ...s, [player]: s[player as keyof typeof s] as number + 1 }));
      playWin();
    } else {
      setCurrentPlayer(nextPlayer);
    }
    setBoard(newBoard);
    setSelected(null);
  }, [playWin]);

  const handleCellClick = useCallback((r: number, c: number) => {
    if (gameOverRef.current || !isMyTurn) return;
    const b = boardRef.current;
    const player = currentPlayerRef.current;

    // If a piece is selected and we click a valid target
    if (selected) {
      const targets = getValidTargets(selected[0], selected[1]);
      const isValid = targets.some(([tr, tc]) => tr === r && tc === c);
      if (isValid) {
        const result = executeMove(selected[0], selected[1], r, c, b, player);
        playMove();

        if (isOnline && sendData) {
          sendData({ type: "move", from: selected, to: [r, c] });
        }

        if (result.multiJump) {
          setBoard(result.newBoard);
          setSelected(result.jumpFrom);
        } else {
          finishTurn(result.newBoard, player);
        }
        return;
      }
    }

    // Select a piece
    const p = b[r][c];
    if (p && p.player === player) {
      const targets = getValidTargets(r, c);
      if (targets.length > 0) {
        setSelected([r, c]);
        playClick();
      }
    }
  }, [selected, isMyTurn, getValidTargets, executeMove, finishTurn, playMove, playClick, isOnline, sendData]);

  // Online message handling
  useEffect(() => {
    if (!isOnline || !lastMessage) return;
    const msg = lastMessage as GameMessage;
    if (msg.type === "move" && msg.from && msg.to) {
      const b = boardRef.current;
      const player = currentPlayerRef.current;
      const result = executeMove(msg.from[0], msg.from[1], msg.to[0], msg.to[1], b, player);
      playMove();
      if (result.multiJump) {
        setBoard(result.newBoard);
        // Opponent continues multi-jump — wait for next move
      } else {
        finishTurn(result.newBoard, player);
      }
    }
    if (msg.type === "reset") {
      resetGame();
    }
    // Intentional: handle each received message once. The handlers above are
    // recreated every render, so listing them would replay the same message.
    // Replaced by the transport message queue (phase 003) and a pure engine
    // (phase 006).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastMessage]);

  const resetGame = () => {
    setBoard(createInitialBoard());
    setCurrentPlayer(1);
    setSelected(null);
    setGameOver(false);
    setWinner(null);
  };

  const handleReset = () => {
    resetGame();
    if (isOnline && sendData) sendData({ type: "reset" });
  };

  const validTargets = selected ? getValidTargets(selected[0], selected[1]) : [];
  const pieces = countPieces(board);
  const playerColors = { 1: "Player 1 (Red)", 2: "Player 2 (Black)" };

  return (
    <div className="min-h-screen bg-hero-gradient bg-dot-grid flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4 animate-fade-in-up">
        {/* Header */}
        <div className="flex items-center justify-between">
          <Button variant="ghost" size="icon" onClick={onBack}>
            <Home className="w-5 h-5" />
          </Button>
          <h2 className="font-display text-xl font-bold text-glow">Checkers</h2>
          <Button variant="ghost" size="icon" onClick={handleReset}>
            <RotateCcw className="w-5 h-5" />
          </Button>
        </div>

        {/* Scores */}
        <div className="flex items-center justify-between px-2">
          <div className="flex items-center gap-2">
            <div className="w-4 h-4 rounded-full bg-destructive border border-destructive/50" />
            <span className="text-sm font-medium">{pieces[1]} pcs</span>
            <Trophy className="w-3 h-3 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">{scores[1]}</span>
          </div>
          <div className={cn(
            "px-3 py-1 rounded-full text-xs font-medium",
            currentPlayer === 1 ? "bg-destructive/20 text-destructive" : "bg-foreground/20 text-foreground"
          )}>
            {gameOver ? (winner ? `${winner === 1 ? "Red" : "Black"} wins!` : "Draw") : `${currentPlayer === 1 ? "Red" : "Black"}'s turn`}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">{scores[2]}</span>
            <Trophy className="w-3 h-3 text-muted-foreground" />
            <span className="text-sm font-medium">{pieces[2]} pcs</span>
            <div className="w-4 h-4 rounded-full bg-foreground border border-foreground/50" />
          </div>
        </div>

        {/* Board */}
        <div className="aspect-square w-full rounded-xl overflow-hidden border border-border box-glow">
          <div className="grid grid-cols-8 w-full h-full">
            {board.map((row, r) =>
              row.map((cell, c) => {
                const isDark = (r + c) % 2 === 1;
                const isSelected = selected && selected[0] === r && selected[1] === c;
                const isTarget = validTargets.some(([tr, tc]) => tr === r && tc === c);

                return (
                  <button
                    key={`${r}-${c}`}
                    onClick={() => handleCellClick(r, c)}
                    className={cn(
                      "aspect-square flex items-center justify-center relative transition-colors",
                      isDark ? "bg-secondary" : "bg-card",
                      isSelected && "ring-2 ring-primary ring-inset",
                      isTarget && "bg-primary/20",
                    )}
                  >
                    {cell && (
                      <div className={cn(
                        "w-[75%] h-[75%] rounded-full border-2 flex items-center justify-center transition-transform",
                        cell.player === 1
                          ? "bg-destructive border-destructive/70 shadow-lg shadow-destructive/30"
                          : "bg-foreground border-foreground/70 shadow-lg shadow-foreground/20",
                        isSelected && "scale-110"
                      )}>
                        {cell.king && (
                          <Crown className={cn(
                            "w-3 h-3",
                            cell.player === 1 ? "text-destructive-foreground" : "text-background"
                          )} />
                        )}
                      </div>
                    )}
                    {isTarget && !cell && (
                      <div className="w-3 h-3 rounded-full bg-primary/50 animate-pulse" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Game Over */}
        {gameOver && (
          <div className="text-center space-y-2 animate-fade-in-up">
            <p className="text-lg font-display font-bold text-glow">
              {winner ? `${winner === 1 ? "Red" : "Black"} Wins!` : "Draw!"}
            </p>
            <Button onClick={handleReset} className="w-full">Play Again</Button>
          </div>
        )}
      </div>
    </div>
  );
}
