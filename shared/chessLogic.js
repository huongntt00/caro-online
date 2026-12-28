(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ChessLogic = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const SIZE = 8;

  const PIECE_INFO = {
    wK: { glyph: '♔', vi: 'Vua' },
    wQ: { glyph: '♕', vi: 'Hậu' },
    wR: { glyph: '♖', vi: 'Xe' },
    wB: { glyph: '♗', vi: 'Tượng' },
    wN: { glyph: '♘', vi: 'Mã' },
    wP: { glyph: '♙', vi: 'Tốt' },
    bK: { glyph: '♚', vi: 'Vua' },
    bQ: { glyph: '♛', vi: 'Hậu' },
    bR: { glyph: '♜', vi: 'Xe' },
    bB: { glyph: '♝', vi: 'Tượng' },
    bN: { glyph: '♞', vi: 'Mã' },
    bP: { glyph: '♟', vi: 'Tốt' },
  };

  function createInitialState() {
    const board = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
    board[0] = ['bR', 'bN', 'bB', 'bQ', 'bK', 'bB', 'bN', 'bR'];
    board[1] = Array(SIZE).fill('bP');
    board[6] = Array(SIZE).fill('wP');
    board[7] = ['wR', 'wN', 'wB', 'wQ', 'wK', 'wB', 'wN', 'wR'];
    return {
      board,
      castling: { wK: true, wQ: true, bK: true, bQ: true },
      enPassant: null, // [r, c] target square or null
    };
  }

  function cloneState(st) {
    return {
      board: st.board.map((row) => row.slice()),
      castling: { ...st.castling },
      enPassant: st.enPassant ? [st.enPassant[0], st.enPassant[1]] : null,
    };
  }

  function inBounds(r, c) {
    return r >= 0 && r < SIZE && c >= 0 && c < SIZE;
  }

  function opponentOf(color) {
    return color === 'w' ? 'b' : 'w';
  }

  function findKing(board, color) {
    const target = color + 'K';
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (board[r][c] === target) return [r, c];
      }
    }
    return null;
  }

  function isSquareAttacked(board, r, c, byColor) {
    // Pawn attacks
    const pawnRow = byColor === 'w' ? r + 1 : r - 1;
    if (inBounds(pawnRow, c - 1) && board[pawnRow][c - 1] === byColor + 'P') return true;
    if (inBounds(pawnRow, c + 1) && board[pawnRow][c + 1] === byColor + 'P') return true;

    // Knight attacks
    const knightDirs = [
      [-2, -1], [-2, 1], [-1, -2], [-1, 2],
      [1, -2], [1, 2], [2, -1], [2, 1],
    ];
    for (const [dr, dc] of knightDirs) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc) && board[nr][nc] === byColor + 'N') return true;
    }

    // King attacks
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (inBounds(nr, nc) && board[nr][nc] === byColor + 'K') return true;
      }
    }

    // Rook / Queen orthogonal
    const ortho = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dr, dc] of ortho) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const p = board[nr][nc];
        if (p) {
          if (p === byColor + 'R' || p === byColor + 'Q') return true;
          break;
        }
        nr += dr;
        nc += dc;
      }
    }

    // Bishop / Queen diagonal
    const diag = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
    for (const [dr, dc] of diag) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const p = board[nr][nc];
        if (p) {
          if (p === byColor + 'B' || p === byColor + 'Q') return true;
          break;
        }
        nr += dr;
        nc += dc;
      }
    }

    return false;
  }

  function isInCheck(board, color) {
    const k = findKing(board, color);
    if (!k) return true;
    return isSquareAttacked(board, k[0], k[1], opponentOf(color));
  }

  function getPseudoMoves(st, r, c) {
    const { board, castling, enPassant } = st;
    const piece = board[r][c];
    if (!piece) return [];
    const color = piece[0];
    const type = piece[1];
    const opp = opponentOf(color);
    const moves = [];

    if (type === 'P') {
      const dir = color === 'w' ? -1 : 1;
      const startRow = color === 'w' ? 6 : 1;
      const r1 = r + dir;
      if (inBounds(r1, c) && !board[r1][c]) {
        moves.push([r1, c]);
        const r2 = r + 2 * dir;
        if (r === startRow && !board[r2][c]) {
          moves.push([r2, c]);
        }
      }
      for (const dc of [-1, 1]) {
        const nc = c + dc;
        if (!inBounds(r1, nc)) continue;
        const target = board[r1][nc];
        if (target && target[0] === opp) {
          moves.push([r1, nc]);
        } else if (enPassant && enPassant[0] === r1 && enPassant[1] === nc) {
          moves.push([r1, nc]);
        }
      }
    } else if (type === 'N') {
      const dirs = [
        [-2, -1], [-2, 1], [-1, -2], [-1, 2],
        [1, -2], [1, 2], [2, -1], [2, 1],
      ];
      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (inBounds(nr, nc) && (!board[nr][nc] || board[nr][nc][0] === opp)) {
          moves.push([nr, nc]);
        }
      }
    } else if (type === 'B' || type === 'R' || type === 'Q') {
      const dirs = [];
      if (type === 'R' || type === 'Q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
      if (type === 'B' || type === 'Q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
      for (const [dr, dc] of dirs) {
        let nr = r + dr;
        let nc = c + dc;
        while (inBounds(nr, nc)) {
          const p = board[nr][nc];
          if (!p) {
            moves.push([nr, nc]);
          } else {
            if (p[0] === opp) moves.push([nr, nc]);
            break;
          }
          nr += dr;
          nc += dc;
        }
      }
    } else if (type === 'K') {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (inBounds(nr, nc) && (!board[nr][nc] || board[nr][nc][0] === opp)) {
            moves.push([nr, nc]);
          }
        }
      }
      // Castling
      const homeRow = color === 'w' ? 7 : 0;
      if (r === homeRow && c === 4 && !isSquareAttacked(board, homeRow, 4, opp)) {
        // Kingside
        if (
          castling[color + 'K'] &&
          board[homeRow][7] === color + 'R' &&
          !board[homeRow][5] &&
          !board[homeRow][6] &&
          !isSquareAttacked(board, homeRow, 5, opp) &&
          !isSquareAttacked(board, homeRow, 6, opp)
        ) {
          moves.push([homeRow, 6]);
        }
        // Queenside
        if (
          castling[color + 'Q'] &&
          board[homeRow][0] === color + 'R' &&
          !board[homeRow][1] &&
          !board[homeRow][2] &&
          !board[homeRow][3] &&
          !isSquareAttacked(board, homeRow, 3, opp) &&
          !isSquareAttacked(board, homeRow, 2, opp)
        ) {
          moves.push([homeRow, 2]);
        }
      }
    }

    return moves;
  }

  function applyMoveToState(st, fromRow, fromCol, toRow, toCol) {
    const next = cloneState(st);
    const { board, castling } = next;
    const piece = board[fromRow][fromCol];
    const color = piece[0];
    const type = piece[1];
    let captured = board[toRow][toCol];
    let isEnPassant = false;
    let isCastle = null;
    let promoted = false;

    // En passant capture
    if (
      type === 'P' &&
      st.enPassant &&
      toRow === st.enPassant[0] &&
      toCol === st.enPassant[1] &&
      !captured
    ) {
      isEnPassant = true;
      const capRow = color === 'w' ? toRow + 1 : toRow - 1;
      captured = board[capRow][toCol];
      board[capRow][toCol] = null;
    }

    // Move piece
    board[toRow][toCol] = piece;
    board[fromRow][fromCol] = null;

    // Castling rook move
    if (type === 'K' && Math.abs(toCol - fromCol) === 2) {
      if (toCol === 6) {
        board[fromRow][5] = board[fromRow][7];
        board[fromRow][7] = null;
        isCastle = 'K';
      } else if (toCol === 2) {
        board[fromRow][3] = board[fromRow][0];
        board[fromRow][0] = null;
        isCastle = 'Q';
      }
    }

    // Pawn promotion (auto Queen)
    if (type === 'P' && (toRow === 0 || toRow === 7)) {
      board[toRow][toCol] = color + 'Q';
      promoted = true;
    }

    // Update enPassant target
    if (type === 'P' && Math.abs(toRow - fromRow) === 2) {
      next.enPassant = [(fromRow + toRow) / 2, fromCol];
    } else {
      next.enPassant = null;
    }

    // Update castling rights
    if (piece === 'wK') {
      castling.wK = false;
      castling.wQ = false;
    } else if (piece === 'bK') {
      castling.bK = false;
      castling.bQ = false;
    }
    if (fromRow === 7 && fromCol === 0) castling.wQ = false;
    if (fromRow === 7 && fromCol === 7) castling.wK = false;
    if (fromRow === 0 && fromCol === 0) castling.bQ = false;
    if (fromRow === 0 && fromCol === 7) castling.bK = false;
    if (toRow === 7 && toCol === 0) castling.wQ = false;
    if (toRow === 7 && toCol === 7) castling.wK = false;
    if (toRow === 0 && toCol === 0) castling.bQ = false;
    if (toRow === 0 && toCol === 7) castling.bK = false;

    return { nextState: next, piece, captured, isEnPassant, isCastle, promoted };
  }

  function getLegalMoves(st, r, c) {
    const piece = st.board[r][c];
    if (!piece) return [];
    const color = piece[0];
    const pseudo = getPseudoMoves(st, r, c);
    const legal = [];
    for (const [nr, nc] of pseudo) {
      const { nextState } = applyMoveToState(st, r, c, nr, nc);
      if (!isInCheck(nextState.board, color)) {
        legal.push([nr, nc]);
      }
    }
    return legal;
  }

  function getAllLegalMoves(st, color) {
    const all = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const p = st.board[r][c];
        if (p && p[0] === color) {
          const targets = getLegalMoves(st, r, c);
          for (const [tr, tc] of targets) {
            all.push({ fromRow: r, fromCol: c, toRow: tr, toCol: tc, piece: p, captured: st.board[tr][tc] });
          }
        }
      }
    }
    return all;
  }

  function hasAnyLegalMove(st, color) {
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const p = st.board[r][c];
        if (p && p[0] === color && getLegalMoves(st, r, c).length > 0) return true;
      }
    }
    return false;
  }

  function isValidMove(st, fromRow, fromCol, toRow, toCol, color) {
    if (!inBounds(fromRow, fromCol) || !inBounds(toRow, toCol)) return false;
    const p = st.board[fromRow][fromCol];
    if (!p || p[0] !== color) return false;
    return getLegalMoves(st, fromRow, fromCol).some(([r, c]) => r === toRow && c === toCol);
  }

  function isInsufficientMaterial(board) {
    const pieces = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const p = board[r][c];
        if (p && p[1] !== 'K') pieces.push(p);
      }
    }
    if (pieces.length === 0) return true;
    if (pieces.length === 1 && (pieces[0][1] === 'N' || pieces[0][1] === 'B')) return true;
    return false;
  }

  function formatNotation(piece, fromRow, fromCol, toRow, toCol, captured, isCastle, promoted) {
    if (isCastle === 'K') return 'O-O';
    if (isCastle === 'Q') return 'O-O-O';
    const sq = (r, c) => String.fromCharCode(97 + c) + String(8 - r);
    const info = PIECE_INFO[piece] || { vi: piece };
    const promo = promoted ? '=Hậu' : '';
    return `${info.vi} ${sq(fromRow, fromCol)}${captured ? '×' : '→'}${sq(toRow, toCol)}${promo}`;
  }

  return {
    SIZE,
    PIECE_INFO,
    createInitialState,
    cloneState,
    inBounds,
    opponentOf,
    isInCheck,
    getLegalMoves,
    getAllLegalMoves,
    hasAnyLegalMove,
    isValidMove,
    applyMoveToState,
    isInsufficientMaterial,
    formatNotation,
  };
});
