(function (root) {
  const CH = root.ChessLogic;

  const VAL = { K: 20000, Q: 900, R: 500, B: 330, N: 320, P: 100 };

  const PAWN_PST = [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [50, 50, 50, 50, 50, 50, 50, 50],
    [10, 10, 20, 30, 30, 20, 10, 10],
    [5, 5, 10, 25, 25, 10, 5, 5],
    [0, 0, 0, 20, 20, 0, 0, 0],
    [5, -5, -10, 0, 0, -10, -5, 5],
    [5, 10, 10, -20, -20, 10, 10, 5],
    [0, 0, 0, 0, 0, 0, 0, 0],
  ];

  const KNIGHT_PST = [
    [-50, -40, -30, -30, -30, -30, -40, -50],
    [-40, -20, 0, 0, 0, 0, -20, -40],
    [-30, 0, 10, 15, 15, 10, 0, -30],
    [-30, 5, 15, 20, 20, 15, 5, -30],
    [-30, 0, 15, 20, 20, 15, 0, -30],
    [-30, 5, 10, 15, 15, 10, 5, -30],
    [-40, -20, 0, 5, 5, 0, -20, -40],
    [-50, -40, -30, -30, -30, -30, -40, -50],
  ];

  const BISHOP_PST = [
    [-20, -10, -10, -10, -10, -10, -10, -20],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 5, 10, 10, 5, 0, -10],
    [-10, 5, 5, 10, 10, 5, 5, -10],
    [-10, 0, 10, 10, 10, 10, 0, -10],
    [-10, 10, 10, 10, 10, 10, 10, -10],
    [-10, 5, 0, 0, 0, 0, 5, -10],
    [-20, -10, -10, -10, -10, -10, -10, -20],
  ];

  function pstBonus(type, r, c, color) {
    const rr = color === 'w' ? r : 7 - r;
    if (type === 'P') return PAWN_PST[rr][c];
    if (type === 'N') return KNIGHT_PST[rr][c];
    if (type === 'B') return BISHOP_PST[rr][c];
    if (type === 'Q' || type === 'R') return rr >= 1 && rr <= 6 && c >= 2 && c <= 5 ? 8 : 0;
    return 0;
  }

  function evaluate(board, aiColor) {
    let score = 0;
    for (let r = 0; r < CH.SIZE; r++) {
      for (let c = 0; c < CH.SIZE; c++) {
        const p = board[r][c];
        if (!p) continue;
        const color = p[0];
        const type = p[1];
        const v = VAL[type] + pstBonus(type, r, c, color);
        if (color === aiColor) score += v;
        else score -= v;
      }
    }
    return score;
  }

  function orderMoves(moves) {
    return moves.sort((a, b) => {
      const ca = a.captured ? VAL[a.captured[1]] * 10 - VAL[a.piece[1]] : 0;
      const cb = b.captured ? VAL[b.captured[1]] * 10 - VAL[b.piece[1]] : 0;
      return cb - ca;
    });
  }

  function minimax(st, depth, alpha, beta, maximizing, aiColor) {
    const turn = maximizing ? aiColor : CH.opponentOf(aiColor);
    const moves = CH.getAllLegalMoves(st, turn);

    if (moves.length === 0) {
      if (CH.isInCheck(st.board, turn)) {
        return maximizing ? -90000 - depth * 100 : 90000 + depth * 100;
      }
      return 0; // Stalemate
    }

    if (depth === 0) return evaluate(st.board, aiColor);

    orderMoves(moves);

    if (maximizing) {
      let best = -Infinity;
      for (const m of moves) {
        const { nextState } = CH.applyMoveToState(st, m.fromRow, m.fromCol, m.toRow, m.toCol);
        const v = minimax(nextState, depth - 1, alpha, beta, false, aiColor);
        if (v > best) best = v;
        if (v > alpha) alpha = v;
        if (beta <= alpha) break;
      }
      return best;
    } else {
      let best = Infinity;
      for (const m of moves) {
        const { nextState } = CH.applyMoveToState(st, m.fromRow, m.fromCol, m.toRow, m.toCol);
        const v = minimax(nextState, depth - 1, alpha, beta, true, aiColor);
        if (v < best) best = v;
        if (v < beta) beta = v;
        if (beta <= alpha) break;
      }
      return best;
    }
  }

  function computeBestMove(st, aiColor, difficulty = 'medium') {
    const moves = CH.getAllLegalMoves(st, aiColor);
    if (moves.length === 0) return null;
    orderMoves(moves);

    const depth = difficulty === 'hard' ? 2 : difficulty === 'medium' ? 1 : 0;
    const scored = [];
    let alpha = -Infinity;

    for (const m of moves) {
      const { nextState } = CH.applyMoveToState(st, m.fromRow, m.fromCol, m.toRow, m.toCol);
      const val =
        depth === 0
          ? evaluate(nextState.board, aiColor) + (Math.random() * 50 - 25)
          : minimax(nextState, depth, alpha, Infinity, false, aiColor);
      scored.push({ move: m, val });
      if (val > alpha) alpha = val;
    }

    scored.sort((a, b) => b.val - a.val);

    if (difficulty === 'easy') {
      const pool = scored.slice(0, Math.min(5, scored.length));
      return pool[Math.floor(Math.random() * pool.length)].move;
    }
    if (difficulty === 'medium') {
      const top = scored[0].val;
      const pool = scored.filter((s) => s.val >= top - 15).slice(0, 3);
      return pool[Math.floor(Math.random() * pool.length)].move;
    }
    return scored[0].move;
  }

  root.ChessAI = { computeBestMove };
})(window);
