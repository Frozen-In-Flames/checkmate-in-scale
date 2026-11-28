import { BoardState, Piece, PieceColor, PieceType } from './types';

export class SimpleChessEngine {
  board: BoardState;
  turn: PieceColor = 'w';
  history: Array<{ board: BoardState; moveStr: string }> = [];
  moveCount = 0;
  isGameOver = false;
  winner: PieceColor | 'draw' | null = null;

  constructor() {
    this.board = this.createInitialBoard();
  }

  createInitialBoard(): BoardState {
    const board: BoardState = Array(8).fill(null).map(() => Array(8).fill(null));
    const setupRow = (row: number, color: PieceColor) => {
      const types: PieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
      types.forEach((t, col) => {
        board[row][col] = { type: t, color, id: color + '_' + t + '_' + row + '_' + col };
      });
    };

    const setupPawns = (row: number, color: PieceColor) => {
      for (let col = 0; col < 8; col++) {
        board[row][col] = { type: 'p', color, id: color + '_p_' + row + '_' + col };
      }
    };

    setupRow(0, 'b');
    setupPawns(1, 'b');
    setupPawns(6, 'w');
    setupRow(7, 'w');

    return board;
  }

  reset() {
    this.board = this.createInitialBoard();
    this.turn = 'w';
    this.history = [];
    this.moveCount = 0;
    this.isGameOver = false;
    this.winner = null;
  }

  getValidMoves(r: number, c: number): Array<[number, number]> {
    const piece = this.board[r][c];
    if (!piece || piece.color !== this.turn || this.isGameOver) return [];

    const moves: Array<[number, number]> = [];
    const dir = piece.color === 'w' ? -1 : 1;

    const isEmpty = (row: number, col: number) =>
      row >= 0 && row < 8 && col >= 0 && col < 8 && this.board[row][col] === null;

    const isEnemy = (row: number, col: number) => {
      if (row < 0 || row >= 8 || col < 0 || col >= 8) return false;
      const target = this.board[row][col];
      return target !== null && target.color !== piece.color;
    };

    switch (piece.type) {
      case 'p': {
        if (isEmpty(r + dir, c)) {
          moves.push([r + dir, c]);
          const startRow = piece.color === 'w' ? 6 : 1;
          if (r === startRow && isEmpty(r + 2 * dir, c)) {
            moves.push([r + 2 * dir, c]);
          }
        }
        if (isEnemy(r + dir, c - 1)) moves.push([r + dir, c - 1]);
        if (isEnemy(r + dir, c + 1)) moves.push([r + dir, c + 1]);
        break;
      }
      case 'n': {
        const offsets = [
          [-2, -1], [-2, 1], [-1, -2], [-1, 2],
          [1, -2], [1, 2], [2, -1], [2, 1]
        ];
        for (const [dr, dc] of offsets) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
            if (isEmpty(nr, nc) || isEnemy(nr, nc)) {
              moves.push([nr, nc]);
            }
          }
        }
        break;
      }
      case 'b':
        this.addRayMoves(r, c, [[-1, -1], [-1, 1], [1, -1], [1, 1]], moves, piece.color);
        break;
      case 'r':
        this.addRayMoves(r, c, [[-1, 0], [1, 0], [0, -1], [0, 1]], moves, piece.color);
        break;
      case 'q':
        this.addRayMoves(r, c, [
          [-1, -1], [-1, 1], [1, -1], [1, 1],
          [-1, 0], [1, 0], [0, -1], [0, 1]
        ], moves, piece.color);
        break;
      case 'k': {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            if (dr === 0 && dc === 0) continue;
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
              if (isEmpty(nr, nc) || isEnemy(nr, nc)) {
                moves.push([nr, nc]);
              }
            }
          }
        }
        break;
      }
    }

    return moves;
  }

  private addRayMoves(r: number, c: number, dirs: number[][], moves: Array<[number, number]>, color: PieceColor) {
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (nr >= 0 && nr < 8 && nc >= 0 && nc < 8) {
        const target = this.board[nr][nc];
        if (!target) {
          moves.push([nr, nc]);
        } else {
          if (target.color !== color) {
            moves.push([nr, nc]);
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
  }

  makeMove(fromR: number, fromC: number, toR: number, toC: number) {
    const piece = this.board[fromR][fromC];
    if (!piece || piece.color !== this.turn || this.isGameOver) {
      return { success: false, piece: null, captured: null, isCheck: false, isCheckmate: false };
    }

    const validMoves = this.getValidMoves(fromR, fromC);
    const isValid = validMoves.some(([r, c]) => r === toR && c === toC);

    if (!isValid) {
      return { success: false, piece: null, captured: null, isCheck: false, isCheckmate: false };
    }

    const captured = this.board[toR][toC];
    this.board[toR][toC] = piece;
    this.board[fromR][fromC] = null;

    if (piece.type === 'p' && (toR === 0 || toR === 7)) {
      this.board[toR][toC] = { type: 'q', color: piece.color, id: piece.id + '_prom' };
    }

    this.turn = this.turn === 'w' ? 'b' : 'w';
    this.moveCount++;

    let isCheckmate = false;
    if (captured && captured.type === 'k') {
      this.isGameOver = true;
      this.winner = piece.color;
      isCheckmate = true;
    } else if (this.moveCount >= 120) {
      this.isGameOver = true;
      this.winner = 'draw';
    }

    return {
      success: true,
      piece,
      captured,
      isCheck: false,
      isCheckmate
    };
  }

  getBestAIMove(): { from: [number, number]; to: [number, number] } | null {
    const allMoves: Array<{ from: [number, number]; to: [number, number]; score: number }> = [];

    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = this.board[r][c];
        if (piece && piece.color === this.turn) {
          const moves = this.getValidMoves(r, c);
          for (const [toR, toC] of moves) {
            const target = this.board[toR][toC];
            let score = 0;
            if (target) {
              const valMap: Record<PieceType, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
              score += valMap[target.type] * 10;
            }
            const centerDist = Math.abs(3.5 - toR) + Math.abs(3.5 - toC);
            score += (8 - centerDist);
            score += Math.random() * 5;

            allMoves.push({ from: [r, c], to: [toR, toC], score });
          }
        }
      }
    }

    if (allMoves.length === 0) return null;
    allMoves.sort((a, b) => b.score - a.score);
    return allMoves[0];
  }
}
