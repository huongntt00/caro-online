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

  const ROOK_PST = [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [5, 10, 10, 10, 10, 10, 10, 5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [-5, 0, 0, 0, 0, 0, 0, -5],
    [0, 0, 0, 5, 5, 0, 0, 0],
  ];

  const QUEEN_PST = [
    [-20, -10, -10, -5, -5, -10, -10, -20],
    [-10, 0, 0, 0, 0, 0, 0, -10],
    [-10, 0, 5, 5, 5, 5, 0, -10],
    [-5, 0, 5, 5, 5, 5, 0, -5],
    [0, 0, 5, 5, 5, 5, 0, -5],
    [-10, 5, 5, 5, 5, 5, 0, -10],
    [-10, 0, 5, 0, 0, 0, 0, -10],
    [-20, -10, -10, -5, -5, -10, -10, -20],
  ];

  const KING_MID_PST = [
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-30, -40, -40, -50, -50, -40, -40, -30],
    [-20, -30, -30, -40, -40, -30, -30, -20],
    [-10, -20, -20, -20, -20, -20, -20, -10],
    [20, 20, 0, 0, 0, 0, 20, 20],
    [20, 30, 10, 0, 0, 10, 30, 20],
  ];

  function pstBonus(type, r, c, color) {
    const rr = color === 'w' ? r : 7 - r;
    if (type === 'P') return PAWN_PST[rr][c];
    if (type === 'N') return KNIGHT_PST[rr][c];
    if (type === 'B') return BISHOP_PST[rr][c];
    if (type === 'R') return ROOK_PST[rr][c];
    if (type === 'Q') return QUEEN_PST[rr][c];
    if (type === 'K') return KING_MID_PST[rr][c];
    return 0;
  }

  function evaluate(board, aiColor) {
    let score = 0;
    let wBishops = 0;
    let bBishops = 0;
    for (let r = 0; r < CH.SIZE; r++) {
      for (let c = 0; c < CH.SIZE; c++) {
        const p = board[r][c];
        if (!p) continue;
        const color = p[0];
        const type = p[1];
        if (type === 'B') {
          if (color === 'w') wBishops++;
          else bBishops++;
        }
        const v = VAL[type] + pstBonus(type, r, c, color);
        if (color === aiColor) score += v;
        else score -= v;
      }
    }
    // Bishop pair bonus
    if (wBishops >= 2) score += aiColor === 'w' ? 30 : -30;
    if (bBishops >= 2) score += aiColor === 'b' ? 30 : -30;
    return score;
  }

  function orderMoves(moves) {
    return moves.sort((a, b) => {
      const ca = a.captured ? VAL[a.captured[1]] * 10 - VAL[a.piece[1]] : 0;
      const cb = b.captured ? VAL[b.captured[1]] * 10 - VAL[b.piece[1]] : 0;
      return cb - ca;
    });
  }

  function stateHash(st, maximizing) {
    let s = maximizing ? '1' : '0';
    for (let r = 0; r < CH.SIZE; r++) {
      for (let c = 0; c < CH.SIZE; c++) {
        s += st.board[r][c] || '..';
      }
    }
    return s;
  }

  function quiesce(st, alpha, beta, maximizing, aiColor, qDepth, ctx) {
    if (ctx.deadline && performance.now() > ctx.deadline) {
      ctx.aborted = true;
      return 0;
    }
    const standPat = evaluate(st.board, aiColor);
    if (qDepth <= 0) return standPat;

    if (maximizing) {
      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;
    } else {
      if (standPat <= alpha) return alpha;
      if (standPat < beta) beta = standPat;
    }

    const turn = maximizing ? aiColor : CH.opponentOf(aiColor);
    const captures = CH.getAllLegalMoves(st, turn).filter((m) => m.captured);
    if (captures.length === 0) return standPat;
    orderMoves(captures);

    for (const m of captures) {
      const { nextState } = CH.applyMoveToState(st, m.fromRow, m.fromCol, m.toRow, m.toCol);
      const val = quiesce(nextState, alpha, beta, !maximizing, aiColor, qDepth - 1, ctx);
      if (ctx.aborted) return 0;
      if (maximizing) {
        if (val >= beta) return beta;
        if (val > alpha) alpha = val;
      } else {
        if (val <= alpha) return alpha;
        if (val < beta) beta = val;
      }
    }
    return maximizing ? alpha : beta;
  }

  function minimax(st, depth, alpha, beta, maximizing, aiColor, ctx) {
    if (ctx && ctx.deadline && performance.now() > ctx.deadline) {
      ctx.aborted = true;
      return 0;
    }

    const ttKey = ctx && ctx.tt ? `${stateHash(st, maximizing)}|${depth}` : null;
    if (ttKey && ctx.tt.has(ttKey)) return ctx.tt.get(ttKey);

    const turn = maximizing ? aiColor : CH.opponentOf(aiColor);
    const moves = CH.getAllLegalMoves(st, turn);

    if (moves.length === 0) {
      if (CH.isInCheck(st.board, turn)) {
        return maximizing ? -90000 - depth * 100 : 90000 + depth * 100;
      }
      return 0;
    }

    if (depth === 0) {
      return ctx && ctx.useQuiesce
        ? quiesce(st, alpha, beta, maximizing, aiColor, 3, ctx)
        : evaluate(st.board, aiColor);
    }

    orderMoves(moves);

    let best = maximizing ? -Infinity : Infinity;
    for (const m of moves) {
      const { nextState } = CH.applyMoveToState(st, m.fromRow, m.fromCol, m.toRow, m.toCol);
      const v = minimax(nextState, depth - 1, alpha, beta, !maximizing, aiColor, ctx);
      if (ctx && ctx.aborted) return 0;

      if (maximizing) {
        if (v > best) best = v;
        if (v > alpha) alpha = v;
      } else {
        if (v < best) best = v;
        if (v < beta) beta = v;
      }
      if (beta <= alpha) break;
    }

    if (ttKey && ctx.tt.size < 35000) ctx.tt.set(ttKey, best);
    return best;
  }

  // Grandmaster Chess Opening Book (e4, d4, Sicilian, French, Ruy Lopez, Queen's Gambit)
  function pickChessBookMove(st, aiColor, legalMoves) {
    const b = st.board;
    let totalPieces = 0;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) if (b[r][c]) totalPieces++;
    }
    if (totalPieces < 32) return null;

    const findMove = (fr, fc, tr, tc) =>
      legalMoves.find((m) => m.fromRow === fr && m.fromCol === fc && m.toRow === tr && m.toCol === tc);

    // Move 1 for White (all pawns on rank 2)
    if (aiColor === 'w' && b[6][4] === 'wP' && b[6][3] === 'wP' && b[4][4] === null && b[4][3] === null) {
      const choices = [findMove(6, 4, 4, 4), findMove(6, 3, 4, 3)].filter(Boolean);
      if (choices.length) return choices[Math.floor(Math.random() * choices.length)];
    }
    // Move 1 for Black vs 1.e4 -> Sicilian (c5) or e5
    if (aiColor === 'b' && b[4][4] === 'wP' && b[1][2] === 'bP' && b[1][4] === 'bP') {
      const choices = [findMove(1, 2, 3, 2), findMove(1, 4, 3, 4)].filter(Boolean);
      if (choices.length) return choices[Math.floor(Math.random() * choices.length)];
    }
    // Move 1 for Black vs 1.d4 -> Nf6 or d5
    if (aiColor === 'b' && b[4][3] === 'wP' && b[0][6] === 'bN' && b[1][3] === 'bP') {
      const choices = [findMove(0, 6, 2, 5), findMove(1, 3, 3, 3)].filter(Boolean);
      if (choices.length) return choices[Math.floor(Math.random() * choices.length)];
    }
    return null;
  }

  function computeBestMove(st, aiColor, difficulty = 'medium') {
    const moves = CH.getAllLegalMoves(st, aiColor);
    if (moves.length === 0) return null;
    orderMoves(moves);

    if (difficulty === 'master' || difficulty === 'god') {
      const isGod = difficulty === 'god';
      if (isGod) {
        const book = pickChessBookMove(st, aiColor, moves);
        if (book) return book;
      }

      const deadline = performance.now() + (isGod ? 1900 : 750);
      const maxDepth = isGod ? 6 : 4;
      const tt = new Map();
      let bestMove = moves[0];

      for (let depth = 2; depth <= maxDepth; depth++) {
        const ctx = { deadline, aborted: false, tt, useQuiesce: true };
        let iterBest = moves[0];
        let iterVal = -Infinity;
        let alpha = -Infinity;

        for (const m of moves) {
          const { nextState } = CH.applyMoveToState(st, m.fromRow, m.fromCol, m.toRow, m.toCol);
          const val = minimax(nextState, depth - 1, alpha, Infinity, false, aiColor, ctx);
          if (ctx.aborted) break;
          if (val > iterVal) {
            iterVal = val;
            iterBest = m;
          }
          if (val > alpha) alpha = val;
          if (val >= 85000) break;
        }

        if (!ctx.aborted) {
          bestMove = iterBest;
          const idx = moves.indexOf(iterBest);
          if (idx > 0) {
            moves.splice(idx, 1);
            moves.unshift(iterBest);
          }
          if (iterVal >= 85000) break;
        } else {
          break;
        }
      }
      return bestMove;
    }

    const depth = difficulty === 'hard' ? 2 : difficulty === 'medium' ? 1 : 0;
    const scored = [];
    let alpha = -Infinity;

    for (const m of moves) {
      const { nextState } = CH.applyMoveToState(st, m.fromRow, m.fromCol, m.toRow, m.toCol);
      const val =
        depth === 0
          ? evaluate(nextState.board, aiColor) + (Math.random() * 50 - 25)
          : minimax(nextState, depth, alpha, Infinity, false, aiColor, null);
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
