import {
  TicTacToePreview,
  ConnectFourPreview,
  BattleshipPreview,
  ReversiPreview,
  CheckersPreview,
  DotsAndBoxesPreview,
  MinesweeperPreview,
  SnakePreview,
  SimonPreview,
  WhackAMolePreview,
} from "./HubPreviews";

export const PREVIEW_BY_ID = {
  tictactoe: TicTacToePreview,
  connectfour: ConnectFourPreview,
  battleship: BattleshipPreview,
  reversi: ReversiPreview,
  checkers: CheckersPreview,
  dotsandboxes: DotsAndBoxesPreview,
  minesweeper: MinesweeperPreview,
  snake: SnakePreview,
  simon: SimonPreview,
  whackamole: WhackAMolePreview,
} as const;
