(function (root) {
  const XQ = root.XiangqiLogic;

  const PIECE_VALUES = {
    K: 10000,
    R: 900,
    C: 460,
    H: 410,
    E: 210,
    A: 210,
    P: 100,
  };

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
    [4, 0, 8, 6, 12, 6, 8, 0, 4],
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

  function boardHash(board, maximizing) {
    let s = maximizing ? '1' : '0';
    for (let r = 0; r < XQ.ROWS; r++) {
      for (let c = 0; c < XQ.COLS; c++) {
        s += board[r][c] || '..';
      }
    }
    return s;
  }

  // Quiescence search: resolve tactical captures at leaf nodes so Master AI doesn't blunder into recaptures
  function quiesce(board, alpha, beta, maximizing, aiColor, qDepth, ctx) {
    if (ctx.deadline && performance.now() > ctx.deadline) {
      ctx.aborted = true;
      return 0;
    }
    const standPat = evaluateBoard(board, aiColor);
    if (qDepth <= 0) return standPat;

    if (maximizing) {
      if (standPat >= beta) return beta;
      if (standPat > alpha) alpha = standPat;
    } else {
      if (standPat <= alpha) return alpha;
      if (standPat < beta) beta = standPat;
    }

    const turnColor = maximizing ? aiColor : XQ.opponentOf(aiColor);
    const captures = XQ.getAllLegalMoves(board, turnColor).filter((m) => m.captured);
    if (captures.length === 0) return standPat;
    orderMoves(captures);

    if (maximizing) {
      for (const m of captures) {
        board[m.toRow][m.toCol] = m.piece;
        board[m.fromRow][m.fromCol] = null;
        const val = quiesce(board, alpha, beta, false, aiColor, qDepth - 1, ctx);
        board[m.fromRow][m.fromCol] = m.piece;
        board[m.toRow][m.toCol] = m.captured;
        if (ctx.aborted) return 0;
        if (val >= beta) return beta;
        if (val > alpha) alpha = val;
      }
      return alpha;
    } else {
      for (const m of captures) {
        board[m.toRow][m.toCol] = m.piece;
        board[m.fromRow][m.fromCol] = null;
        const val = quiesce(board, alpha, beta, true, aiColor, qDepth - 1, ctx);
        board[m.fromRow][m.fromCol] = m.piece;
        board[m.toRow][m.toCol] = m.captured;
        if (ctx.aborted) return 0;
        if (val <= alpha) return alpha;
        if (val < beta) beta = val;
      }
      return beta;
    }
  }

  function minimax(board, depth, alpha, beta, maximizing, aiColor, ctx) {
    if (ctx && ctx.deadline && performance.now() > ctx.deadline) {
      ctx.aborted = true;
      return 0;
    }

    const ttKey = ctx && ctx.tt ? `${boardHash(board, maximizing)}|${depth}` : null;
    if (ttKey && ctx.tt.has(ttKey)) return ctx.tt.get(ttKey);

    const turnColor = maximizing ? aiColor : XQ.opponentOf(aiColor);
    const moves = XQ.getAllLegalMoves(board, turnColor);

    if (moves.length === 0) {
      return maximizing ? -90000 - depth * 100 : 90000 + depth * 100;
    }

    if (depth === 0) {
      return ctx && ctx.useQuiesce
        ? quiesce(board, alpha, beta, maximizing, aiColor, 3, ctx)
        : evaluateBoard(board, aiColor);
    }

    orderMoves(moves);

    let best = maximizing ? -Infinity : Infinity;
    for (const m of moves) {
      board[m.toRow][m.toCol] = m.piece;
      board[m.fromRow][m.fromCol] = null;
      const val = minimax(board, depth - 1, alpha, beta, !maximizing, aiColor, ctx);
      board[m.fromRow][m.fromCol] = m.piece;
      board[m.toRow][m.toCol] = m.captured;
      if (ctx && ctx.aborted) return 0;

      if (maximizing) {
        if (val > best) best = val;
        if (val > alpha) alpha = val;
      } else {
        if (val < best) best = val;
        if (val < beta) beta = val;
      }
      if (beta <= alpha) break;
    }

    if (ttKey && ctx.tt.size < 35000) ctx.tt.set(ttKey, best);
    return best;
  }

  // Classic Xiangqi Opening Book (Pháo Đầu, Bình Phong Mã, Phi Tượng)
  function pickOpeningBookMove(board, aiColor, legalMoves) {
    // Count total pieces — only use book in early opening (all 32 pieces intact)
    let count = 0;
    for (let r = 0; r < XQ.ROWS; r++) {
      for (let c = 0; c < XQ.COLS; c++) if (board[r][c]) count++;
    }
    if (count < 32) return null;

    const preferred =
      aiColor === 'r'
        ? [
            [7, 7, 7, 4], // Pháo đầu (C2=5)
            [7, 1, 7, 4], // Pháo đầu (C8=5)
            [9, 7, 7, 6], // Khởi Mã (H2+3)
            [9, 2, 7, 4], // Phi Tượng (E7+5)
          ]
        : [
            [0, 7, 2, 6], // Bình Phong Mã (H8+7)
            [0, 1, 2, 2], // Bình Phong Mã (H2+3)
            [2, 7, 2, 4], // Thuận Pháo (C8=5)
            [2, 1, 2, 4], // Pháo Đầu (C2=5)
          ];

    // Check if our side hasn't moved any major piece yet
    const validBook = preferred
      .map(([fr, fc, tr, tc]) =>
        legalMoves.find((m) => m.fromRow === fr && m.fromCol === fc && m.toRow === tr && m.toCol === tc)
      )
      .filter(Boolean);

    // Only apply on first 1-2 moves (when both cannons or both horses still on home squares)
    const homeRow = aiColor === 'r' ? 9 : 0;
    const bothHorsesHome = board[homeRow][1] === aiColor + 'H' && board[homeRow][7] === aiColor + 'H';
    if (bothHorsesHome && validBook.length > 0) {
      return validBook[Math.floor(Math.random() * Math.min(2, validBook.length))];
    }
    return null;
  }

  function computeBestMove(board, aiColor, difficulty = 'medium') {
    const moves = XQ.getAllLegalMoves(board, aiColor);
    if (moves.length === 0) return null;
    orderMoves(moves);

    if (difficulty === 'master' || difficulty === 'god') {
      const isGod = difficulty === 'god';
      if (isGod) {
        const bookMove = pickOpeningBookMove(board, aiColor, moves);
        if (bookMove) return bookMove;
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
          board[m.toRow][m.toCol] = m.piece;
          board[m.fromRow][m.fromCol] = null;
          const val = minimax(board, depth - 1, alpha, Infinity, false, aiColor, ctx);
          board[m.fromRow][m.fromCol] = m.piece;
          board[m.toRow][m.toCol] = m.captured;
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
      board[m.toRow][m.toCol] = m.piece;
      board[m.fromRow][m.fromCol] = null;
      const val =
        depth === 0
          ? evaluateBoard(board, aiColor) + (Math.random() * 40 - 20)
          : minimax(board, depth, alpha, Infinity, false, aiColor, null);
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

  root.XiangqiAI = { computeBestMove };
})(window);
