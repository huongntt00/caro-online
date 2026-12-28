(function (root) {
  const XQ = root.XiangqiLogic;

  const PIECE_VALUES = {
    K: 10000,
    R: 900,
    C: 450,
    H: 400,
    E: 200,
    A: 200,
    P: 100,
  };

  // Positional bonuses (from Red's perspective: row 0 is enemy back rank, row 9 is own back rank)
  const PAWN_BONUS = [
    [9, 9, 9, 11, 13, 11, 9, 9, 9],
    [19, 24, 34, 42, 44, 42, 34, 24, 19],
    [19, 24, 32, 37, 37, 37, 32, 24, 19],
    [19, 23, 27, 29, 30, 29, 27, 23, 19],
    [14, 18, 20, 27, 29, 27, 20, 18, 14],
    [7, 0, 13, 0, 16, 0, 13, 0, 7],
    [7, 0, 7, 0, 15, 0, 7, 0, 7],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0],
  ];

  const HORSE_BONUS = [
    [4, 8, 16, 12, 4, 12, 16, 8, 4],
    [4, 10, 28, 16, 8, 16, 28, 10, 4],
    [12, 14, 16, 20, 18, 20, 16, 14, 12],
    [8, 24, 18, 24, 20, 24, 18, 24, 8],
    [6, 16, 14, 18, 16, 18, 14, 16, 6],
    [4, 12, 16, 14, 12, 14, 16, 12, 4],
    [2, 6, 8, 6, 10, 6, 8, 6, 2],
    [4, 2, 8, 8, 4, 8, 8, 2, 4],
    [0, 2, 4, 4, -2, 4, 4, 2, 0],
    [0, -4, 0, 0, 0, 0, 0, -4, 0],
  ];

  const CANNON_BONUS = [
    [6, 4, 0, -10, -12, -10, 0, 4, 6],
    [2, 2, 0, -4, -14, -4, 0, 2, 2],
    [2, 2, 0, -10, -8, -10, 0, 2, 2],
    [0, 0, -2, 4, 10, 4, -2, 0, 0],
    [0, 0, 0, 2, 8, 2, 0, 0, 0],
    [-2, 0, 4, 2, 6, 2, 4, 0, -2],
    [0, 0, 0, 2, 4, 2, 0, 0, 0],
    [4, 0, 8, 6, 10, 6, 8, 0, 4],
    [0, 2, 4, 6, 6, 6, 4, 2, 0],
    [0, 0, 2, 6, 6, 6, 2, 0, 0],
  ];

  const ROOK_BONUS = [
    [14, 14, 12, 18, 16, 18, 12, 14, 14],
    [16, 20, 18, 24, 26, 24, 18, 20, 16],
    [12, 12, 12, 18, 18, 18, 12, 12, 12],
    [12, 18, 16, 22, 22, 22, 16, 18, 12],
    [12, 14, 12, 18, 18, 18, 12, 14, 12],
    [12, 16, 14, 20, 20, 20, 14, 16, 12],
    [6, 10, 8, 14, 14, 14, 8, 10, 6],
    [4, 8, 6, 14, 12, 14, 6, 8, 4],
    [8, 4, 8, 16, 8, 16, 8, 4, 8],
    [-2, 10, 6, 14, 12, 14, 6, 10, -2],
  ];

  function positionalScore(type, r, c, color) {
    const rr = color === 'r' ? r : 9 - r;
    if (type === 'P') return PAWN_BONUS[rr][c];
    if (type === 'H') return HORSE_BONUS[rr][c];
    if (type === 'C') return CANNON_BONUS[rr][c];
    if (type === 'R') return ROOK_BONUS[rr][c];
    return 0;
  }

  function evaluateBoard(board, aiColor) {
    let score = 0;
    for (let r = 0; r < XQ.ROWS; r++) {
      for (let c = 0; c < XQ.COLS; c++) {
        const p = board[r][c];
        if (!p) continue;
        const color = p[0];
        const type = p[1];
        const val = PIECE_VALUES[type] + positionalScore(type, r, c, color);
        if (color === aiColor) score += val;
        else score -= val;
      }
    }
    return score;
  }

  function orderMoves(moves) {
    return moves.sort((a, b) => {
      const capA = a.captured ? PIECE_VALUES[a.captured[1]] * 10 - PIECE_VALUES[a.piece[1]] : 0;
      const capB = b.captured ? PIECE_VALUES[b.captured[1]] * 10 - PIECE_VALUES[b.piece[1]] : 0;
      return capB - capA;
    });
  }

  function minimax(board, depth, alpha, beta, maximizing, aiColor) {
    const turnColor = maximizing ? aiColor : XQ.opponentOf(aiColor);
    const moves = XQ.getAllLegalMoves(board, turnColor);

    if (moves.length === 0) {
      // Checkmate or stalemate = loss for side to move
      return maximizing ? -90000 - depth * 100 : 90000 + depth * 100;
    }

    if (depth === 0) {
      return evaluateBoard(board, aiColor);
    }

    orderMoves(moves);

    if (maximizing) {
      let best = -Infinity;
      for (const m of moves) {
        board[m.toRow][m.toCol] = m.piece;
        board[m.fromRow][m.fromCol] = null;
        const val = minimax(board, depth - 1, alpha, beta, false, aiColor);
        board[m.fromRow][m.fromCol] = m.piece;
        board[m.toRow][m.toCol] = m.captured;
        if (val > best) best = val;
        if (val > alpha) alpha = val;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const m of moves) {
        board[m.toRow][m.toCol] = m.piece;
        board[m.fromRow][m.fromCol] = null;
        const val = minimax(board, depth - 1, alpha, beta, true, aiColor);
        board[m.fromRow][m.fromCol] = m.piece;
        board[m.toRow][m.toCol] = m.captured;
        if (val < best) best = val;
        if (val < beta) beta = val;
        if (beta <= alpha) break;
      }
      return best;
    }
  }

  function computeBestMove(board, aiColor, difficulty = 'medium') {
    const moves = XQ.getAllLegalMoves(board, aiColor);
    if (moves.length === 0) return null;

    orderMoves(moves);
    const depth = difficulty === 'hard' ? 2 : difficulty === 'medium' ? 1 : 0;

    const scored = [];
    let alpha = -Infinity;
    const beta = Infinity;

    for (const m of moves) {
      board[m.toRow][m.toCol] = m.piece;
      board[m.fromRow][m.fromCol] = null;
      const val =
        depth === 0
          ? evaluateBoard(board, aiColor) + (Math.random() * 40 - 20)
          : minimax(board, depth, alpha, beta, false, aiColor);
      board[m.fromRow][m.fromCol] = m.piece;
      board[m.toRow][m.toCol] = m.captured;

      scored.push({ move: m, val });
      if (val > alpha) alpha = val;
    }

    scored.sort((a, b) => b.val - a.val);

    if (difficulty === 'easy') {
      const pool = scored.slice(0, Math.min(5, scored.length));
      return pool[Math.floor(Math.random() * pool.length)].move;
    }
    if (difficulty === 'medium') {
      const bestVal = scored[0].val;
      const nearBest = scored.filter((s) => s.val >= bestVal - 15).slice(0, 3);
      return nearBest[Math.floor(Math.random() * nearBest.length)].move;
    }
    return scored[0].move;
  }

  root.XiangqiAI = {
    computeBestMove,
  };
})(window);
