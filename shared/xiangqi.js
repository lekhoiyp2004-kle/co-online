(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.Xiangqi = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ROWS = 10;
  const COLS = 9;

  function inBounds(r, c) {
    return Number.isInteger(r) && Number.isInteger(c) && r >= 0 && r < ROWS && c >= 0 && c < COLS;
  }

  function inPalace(r, c, color) {
    if (c < 3 || c > 5) return false;
    return color === 'r' ? r >= 7 && r <= 9 : r >= 0 && r <= 2;
  }

  function onOwnSide(r, color) {
    return color === 'r' ? r >= 5 : r <= 4;
  }

  function createInitialBoard() {
    const b = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    const backRank = ['r', 'h', 'e', 'a', 'k', 'a', 'e', 'h', 'r'];

    for (let c = 0; c < COLS; c++) {
      b[0][c] = { color: 'b', type: backRank[c] };
      b[9][c] = { color: 'r', type: backRank[c] };
    }

    b[2][1] = { color: 'b', type: 'c' };
    b[2][7] = { color: 'b', type: 'c' };
    b[7][1] = { color: 'r', type: 'c' };
    b[7][7] = { color: 'r', type: 'c' };

    for (let c = 0; c < COLS; c += 2) {
      b[3][c] = { color: 'b', type: 'p' };
      b[6][c] = { color: 'r', type: 'p' };
    }
    return b;
  }

  function cloneBoard(board) {
    return board.map((row) => row.map((cell) => (cell ? { color: cell.color, type: cell.type } : null)));
  }

  class XiangqiGame {
    /**
     * Create a Xiangqi game instance from an optional serialized state.
     * @param {object} [state]
     */
    constructor(state) {
      if (state) {
        this.board = cloneBoard(state.board);
        this.turn = state.turn === 'b' ? 'b' : 'r';
        this.history = Array.isArray(state.history) ? state.history.map((m) => ({ ...m })) : [];
      } else {
        this.reset();
      }
    }

    reset() {
      this.board = createInitialBoard();
      this.turn = 'r';
      this.history = [];
    }

    get(r, c) {
      return inBounds(r, c) ? this.board[r][c] : null;
    }

    _findGeneral(color) {
      for (let r = 0; r < ROWS; r++) {
        for (let c = 3; c <= 5; c++) {
          const p = this.board[r][c];
          if (p && p.color === color && p.type === 'k') {
            return [r, c];
          }
        }
      }
      return null;
    }

    /**
     * Check if both generals face each other on an open file (flying general rule).
     */
    generalsFacing() {
      const redK = this._findGeneral('r');
      const blackK = this._findGeneral('b');
      if (!redK || !blackK || redK[1] !== blackK[1]) return false;
      const col = redK[1];
      const start = Math.min(redK[0], blackK[0]) + 1;
      const end = Math.max(redK[0], blackK[0]);
      for (let r = start; r < end; r++) {
        if (this.board[r][col] !== null) return false;
      }
      return true;
    }

    _pseudoMovesForPiece(r, c) {
      const p = this.board[r][c];
      if (!p) return [];
      const { color, type } = p;
      const targets = [];

      const pushIfValid = (tr, tc) => {
        if (!inBounds(tr, tc)) return;
        const dest = this.board[tr][tc];
        if (!dest || dest.color !== color) {
          targets.push([tr, tc]);
        }
      };

      if (type === 'k') {
        const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        for (const [dr, dc] of dirs) {
          const tr = r + dr;
          const tc = c + dc;
          if (inPalace(tr, tc, color)) pushIfValid(tr, tc);
        }
      } else if (type === 'a') {
        const dirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
        for (const [dr, dc] of dirs) {
          const tr = r + dr;
          const tc = c + dc;
          if (inPalace(tr, tc, color)) pushIfValid(tr, tc);
        }
      } else if (type === 'e') {
        const dirs = [[-2, -2], [-2, 2], [2, -2], [2, 2]];
        for (const [dr, dc] of dirs) {
          const tr = r + dr;
          const tc = c + dc;
          const er = r + dr / 2;
          const ec = c + dc / 2;
          if (inBounds(tr, tc) && onOwnSide(tr, color) && this.board[er][ec] === null) {
            pushIfValid(tr, tc);
          }
        }
      } else if (type === 'h') {
        const steps = [
          [-2, -1, -1, 0], [-2, 1, -1, 0],
          [2, -1, 1, 0], [2, 1, 1, 0],
          [-1, -2, 0, -1], [1, -2, 0, -1],
          [-1, 2, 0, 1], [1, 2, 0, 1],
        ];
        for (const [dr, dc, lr, lc] of steps) {
          const legR = r + lr;
          const legC = c + lc;
          if (inBounds(legR, legC) && this.board[legR][legC] === null) {
            pushIfValid(r + dr, c + dc);
          }
        }
      } else if (type === 'r') {
        const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        for (const [dr, dc] of dirs) {
          let tr = r + dr;
          let tc = c + dc;
          while (inBounds(tr, tc)) {
            const dest = this.board[tr][tc];
            if (!dest) {
              targets.push([tr, tc]);
            } else {
              if (dest.color !== color) targets.push([tr, tc]);
              break;
            }
            tr += dr;
            tc += dc;
          }
        }
      } else if (type === 'c') {
        const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
        for (const [dr, dc] of dirs) {
          let tr = r + dr;
          let tc = c + dc;
          let jumped = false;
          while (inBounds(tr, tc)) {
            const dest = this.board[tr][tc];
            if (!jumped) {
              if (!dest) {
                targets.push([tr, tc]);
              } else {
                jumped = true;
              }
            } else if (dest) {
              if (dest.color !== color) targets.push([tr, tc]);
              break;
            }
            tr += dr;
            tc += dc;
          }
        }
      } else if (type === 'p') {
        const forward = color === 'r' ? -1 : 1;
        pushIfValid(r + forward, c);
        if (!onOwnSide(r, color)) {
          pushIfValid(r, c - 1);
          pushIfValid(r, c + 1);
        }
      }

      return targets;
    }

    inCheck(color) {
      const kPos = this._findGeneral(color);
      if (!kPos) return true;
      if (this.generalsFacing()) return true;
      const opp = color === 'r' ? 'b' : 'r';
      const [kr, kc] = kPos;

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const p = this.board[r][c];
          if (!p || p.color !== opp) continue;
          const moves = this._pseudoMovesForPiece(r, c);
          for (const [tr, tc] of moves) {
            if (tr === kr && tc === kc) return true;
          }
        }
      }
      return false;
    }

    legalMoves(fromRow, fromCol) {
      const moves = [];
      const addForSquare = (r, c) => {
        const p = this.board[r][c];
        if (!p || p.color !== this.turn) return;
        const pseudo = this._pseudoMovesForPiece(r, c);
        for (const [tr, tc] of pseudo) {
          const captured = this.board[tr][tc];
          this.board[tr][tc] = p;
          this.board[r][c] = null;
          const illegal = this.inCheck(p.color);
          this.board[r][c] = p;
          this.board[tr][tc] = captured;
          if (!illegal) {
            moves.push({ from: [r, c], to: [tr, tc], captured: captured ? { ...captured } : null });
          }
        }
      };

      if (fromRow !== undefined && fromCol !== undefined) {
        if (inBounds(fromRow, fromCol)) addForSquare(fromRow, fromCol);
      } else {
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            addForSquare(r, c);
          }
        }
      }
      return moves;
    }

    move(req) {
      if (!req || !Array.isArray(req.from) || !Array.isArray(req.to)) return null;
      if (req.from.length !== 2 || req.to.length !== 2) return null;
      const [fr, fc] = req.from;
      const [tr, tc] = req.to;
      if (!inBounds(fr, fc) || !inBounds(tr, tc)) return null;

      const legal = this.legalMoves(fr, fc);
      const match = legal.find((m) => m.to[0] === tr && m.to[1] === tc);
      if (!match) return null;

      const piece = this.board[fr][fc];
      const captured = this.board[tr][tc];
      this.board[tr][tc] = piece;
      this.board[fr][fc] = null;

      const record = {
        from: [fr, fc],
        to: [tr, tc],
        piece: { ...piece },
        captured: captured ? { ...captured } : null,
      };
      this.history.push(record);
      this.turn = this.turn === 'r' ? 'b' : 'r';
      return record;
    }

    isGameOver() {
      const moves = this.legalMoves();
      if (moves.length === 0) {
        return {
          over: true,
          winner: this.turn === 'r' ? 'b' : 'r',
          reason: this.inCheck(this.turn) ? 'checkmate' : 'stalemate',
        };
      }
      return { over: false, winner: null, reason: null };
    }

    toJSON() {
      return {
        board: cloneBoard(this.board),
        turn: this.turn,
        history: this.history.map((m) => ({ ...m })),
      };
    }

    static fromJSON(data) {
      return new XiangqiGame(data);
    }
  }

  return {
    ROWS,
    COLS,
    inBounds,
    XiangqiGame,
  };
});
