(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.XiangqiLogic = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const ROWS = 10;
  const COLS = 9;

  // Piece codes: rK, rA, rE, rH, rR, rC, rP (Red) | bK, bA, bE, bH, bR, bC, bP (Black)
  const PIECE_LABELS = {
    rK: { han: '帥', vi: 'Tướng' },
    rA: { han: '仕', vi: 'Sĩ' },
    rE: { han: '相', vi: 'Tượng' },
    rH: { han: '傌', vi: 'Mã' },
    rR: { han: '俥', vi: 'Xe' },
    rC: { han: '炮', vi: 'Pháo' },
    rP: { han: '兵', vi: 'Tốt' },
    bK: { han: '將', vi: 'Tướng' },
    bA: { han: '士', vi: 'Sĩ' },
    bE: { han: '象', vi: 'Tượng' },
    bH: { han: '馬', vi: 'Mã' },
    bR: { han: '車', vi: 'Xe' },
    bC: { han: '砲', vi: 'Pháo' },
    bP: { han: '卒', vi: 'Tốt' },
  };

  function createInitialBoard() {
    const b = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
    // Black (top, rows 0..4)
    b[0] = ['bR', 'bH', 'bE', 'bA', 'bK', 'bA', 'bE', 'bH', 'bR'];
    b[2][1] = 'bC';
    b[2][7] = 'bC';
    for (let c = 0; c < COLS; c += 2) b[3][c] = 'bP';

    // Red (bottom, rows 5..9)
    b[9] = ['rR', 'rH', 'rE', 'rA', 'rK', 'rA', 'rE', 'rH', 'rR'];
    b[7][1] = 'rC';
    b[7][7] = 'rC';
    for (let c = 0; c < COLS; c += 2) b[6][c] = 'rP';

    return b;
  }

  function cloneBoard(board) {
    return board.map((row) => row.slice());
  }

  function inBounds(r, c) {
    return r >= 0 && r < ROWS && c >= 0 && c < COLS;
  }

  function pieceColor(piece) {
    return piece ? piece[0] : null;
  }

  function pieceType(piece) {
    return piece ? piece[1] : null;
  }

  function opponentOf(color) {
    return color === 'r' ? 'b' : 'r';
  }

  function inPalace(r, c, color) {
    if (c < 3 || c > 5) return false;
    return color === 'r' ? r >= 7 && r <= 9 : r >= 0 && r <= 2;
  }

  function findGeneral(board, color) {
    const target = color + 'K';
    for (let r = 0; r < ROWS; r++) {
      for (let c = 3; c <= 5; c++) {
        if (board[r][c] === target) return [r, c];
      }
    }
    return null;
  }

  function generalsFacing(board) {
    const rPos = findGeneral(board, 'r');
    const bPos = findGeneral(board, 'b');
    if (!rPos || !bPos) return false;
    if (rPos[1] !== bPos[1]) return false;
    const col = rPos[1];
    for (let r = bPos[0] + 1; r < rPos[0]; r++) {
      if (board[r][col] !== null) return false;
    }
    return true;
  }

  function getPseudoMoves(board, r, c) {
    const piece = board[r][c];
    if (!piece) return [];
    const color = piece[0];
    const type = piece[1];
    const moves = [];

    const addIfValid = (nr, nc) => {
      if (!inBounds(nr, nc)) return;
      const target = board[nr][nc];
      if (!target || target[0] !== color) {
        moves.push([nr, nc]);
      }
    };

    if (type === 'K') {
      const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (inPalace(nr, nc, color)) addIfValid(nr, nc);
      }
    } else if (type === 'A') {
      const dirs = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (inPalace(nr, nc, color)) addIfValid(nr, nc);
      }
    } else if (type === 'E') {
      const dirs = [[-2, -2], [-2, 2], [2, -2], [2, 2]];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (!inBounds(nr, nc)) continue;
        // Cannot cross river
        if (color === 'r' && nr < 5) continue;
        if (color === 'b' && nr > 4) continue;
        // Elephant eye must be empty
        if (board[r + dr / 2][c + dc / 2] !== null) continue;
        addIfValid(nr, nc);
      }
    } else if (type === 'H') {
      const steps = [
        [-2, -1, -1, 0], [-2, 1, -1, 0],
        [2, -1, 1, 0], [2, 1, 1, 0],
        [-1, -2, 0, -1], [1, -2, 0, -1],
        [-1, 2, 0, 1], [1, 2, 0, 1],
      ];
      for (const [dr, dc, lr, lc] of steps) {
        const nr = r + dr;
        const nc = c + dc;
        if (!inBounds(nr, nc)) continue;
        // Horse leg must be empty
        if (board[r + lr][c + lc] !== null) continue;
        addIfValid(nr, nc);
      }
    } else if (type === 'R') {
      const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      for (const [dr, dc] of dirs) {
        let nr = r + dr;
        let nc = c + dc;
        while (inBounds(nr, nc)) {
          const target = board[nr][nc];
          if (!target) {
            moves.push([nr, nc]);
          } else {
            if (target[0] !== color) moves.push([nr, nc]);
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
    } else if (type === 'C') {
      const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
      for (const [dr, dc] of dirs) {
        let nr = r + dr;
        let nc = c + dc;
        let jumped = false;
        while (inBounds(nr, nc)) {
          const target = board[nr][nc];
          if (!jumped) {
            if (!target) {
              moves.push([nr, nc]);
            } else {
              jumped = true;
            }
          } else {
            if (target) {
              if (target[0] !== color) moves.push([nr, nc]);
              break;
            }
          }
          nr += dr;
          nc += dc;
        }
      }
    } else if (type === 'P') {
      const forward = color === 'r' ? -1 : 1;
      addIfValid(r + forward, c);
      const crossedRiver = color === 'r' ? r <= 4 : r >= 5;
      if (crossedRiver) {
        addIfValid(r, c - 1);
        addIfValid(r, c + 1);
      }
    }

    return moves;
  }

  function isInCheck(board, color) {
    if (generalsFacing(board)) return true;
    const genPos = findGeneral(board, color);
    if (!genPos) return true;
    const [gr, gc] = genPos;
    const opp = opponentOf(color);

    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const p = board[r][c];
        if (!p || p[0] !== opp) continue;
        const pm = getPseudoMoves(board, r, c);
        for (let i = 0; i < pm.length; i++) {
          if (pm[i][0] === gr && pm[i][1] === gc) return true;
        }
      }
    }
    return false;
  }

  function getLegalMoves(board, r, c) {
    const piece = board[r][c];
    if (!piece) return [];
    const color = piece[0];
    const pseudo = getPseudoMoves(board, r, c);
    const legal = [];

    for (const [nr, nc] of pseudo) {
      const captured = board[nr][nc];
      board[nr][nc] = piece;
      board[r][c] = null;
      const safe = !isInCheck(board, color);
      board[r][c] = piece;
      board[nr][nc] = captured;
      if (safe) legal.push([nr, nc]);
    }
    return legal;
  }

  function getAllLegalMoves(board, color) {
    const all = [];
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const p = board[r][c];
        if (p && p[0] === color) {
          const targets = getLegalMoves(board, r, c);
          for (const [tr, tc] of targets) {
            all.push({ fromRow: r, fromCol: c, toRow: tr, toCol: tc, piece: p, captured: board[tr][tc] });
          }
        }
      }
    }
    return all;
  }

  function hasAnyLegalMove(board, color) {
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const p = board[r][c];
        if (p && p[0] === color && getLegalMoves(board, r, c).length > 0) {
          return true;
        }
      }
    }
    return false;
  }

  function isValidMove(board, fromRow, fromCol, toRow, toCol, turnColor) {
    if (!inBounds(fromRow, fromCol) || !inBounds(toRow, toCol)) return false;
    const piece = board[fromRow][fromCol];
    if (!piece || piece[0] !== turnColor) return false;
    const legal = getLegalMoves(board, fromRow, fromCol);
    return legal.some(([r, c]) => r === toRow && c === toCol);
  }

  function formatMoveNotation(piece, fromRow, fromCol, toRow, toCol, captured) {
    const info = PIECE_LABELS[piece] || { vi: piece };
    const colChar = (c) => String.fromCharCode(65 + c);
    const fromLabel = `${colChar(fromCol)}${ROWS - fromRow}`;
    const toLabel = `${colChar(toCol)}${ROWS - toRow}`;
    return `${info.vi} ${fromLabel}${captured ? '×' : '→'}${toLabel}`;
  }

  return {
    ROWS,
    COLS,
    PIECE_LABELS,
    createInitialBoard,
    cloneBoard,
    inBounds,
    pieceColor,
    pieceType,
    opponentOf,
    findGeneral,
    isInCheck,
    getLegalMoves,
    getAllLegalMoves,
    hasAnyLegalMove,
    isValidMove,
    formatMoveNotation,
  };
});
