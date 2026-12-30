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
    let redCannonsCol4 = 0;
    let blackCannonsCol4 = 0;
    let redAttackUnits = 0;
    let blackAttackUnits = 0;

    for (let r = 0; r < XQ.ROWS; r++) {
      for (let c = 0; c < XQ.COLS; c++) {
        const p = board[r][c];
        if (!p) continue;
        const color = p[0];
        const type = p[1];
        let val = PIECE_VALUES[type] + positionalScore(type, r, c, color);

        // Aggressive tactical bonuses (Pháo Đầu, Ngọa Tào Mã, Quá Hà Xa)
        if (color === 'r') {
          if (type === 'C' && c === 4 && r >= 2) {
            val += 46;
            redCannonsCol4++;
          }
          if (type === 'H' && ((r === 2 && (c === 3 || c === 5)) || (r === 1 && (c === 2 || c === 6)))) {
            val += 85; // Ngọa Tào Mã!
          }
          if (type === 'R' && r <= 3) {
            val += 42 + (c >= 3 && c <= 5 ? 24 : 0);
          }
          if ((type === 'R' || type === 'C' || type === 'H') && r <= 4 && c >= 2 && c <= 6) {
            redAttackUnits++;
          }
        } else {
          if (type === 'C' && c === 4 && r <= 7) {
            val += 46;
            blackCannonsCol4++;
          }
          if (type === 'H' && ((r === 7 && (c === 3 || c === 5)) || (r === 8 && (c === 2 || c === 6)))) {
            val += 85;
          }
          if (type === 'R' && r >= 6) {
            val += 42 + (c >= 3 && c <= 5 ? 24 : 0);
          }
          if ((type === 'R' || type === 'C' || type === 'H') && r >= 5 && c >= 2 && c <= 6) {
            blackAttackUnits++;
          }
        }

        if (color === aiColor) score += val;
        else score -= val;
      }
    }

    // Trùng Pháo (Double Cannon on center file) & coordinated palace attack bonus
    const redBonus = (redCannonsCol4 >= 2 ? 95 : 0) + (redAttackUnits >= 3 ? redAttackUnits * 22 : 0);
    const blackBonus = (blackCannonsCol4 >= 2 ? 95 : 0) + (blackAttackUnits >= 3 ? blackAttackUnits * 22 : 0);
    score += aiColor === 'r' ? redBonus - blackBonus : blackBonus - redBonus;

    return score;
  }

  function orderMoves(moves, board, turnColor) {
    const opp = turnColor ? XQ.opponentOf(turnColor) : null;
    return moves.sort((a, b) => {
      let scoreA = a.captured ? PIECE_VALUES[a.captured[1]] * 10 - PIECE_VALUES[a.piece[1]] : 0;
      let scoreB = b.captured ? PIECE_VALUES[b.captured[1]] * 10 - PIECE_VALUES[b.piece[1]] : 0;
      // Prioritize center-file cannons & deep attacking moves
      if (a.piece[1] === 'C' && a.toCol === 4) scoreA += 35;
      if (b.piece[1] === 'C' && b.toCol === 4) scoreB += 35;
      if (a.piece[1] === 'R' && (a.piece[0] === 'r' ? a.toRow <= 3 : a.toRow >= 6)) scoreA += 30;
      if (b.piece[1] === 'R' && (b.piece[0] === 'r' ? b.toRow <= 3 : b.toRow >= 6)) scoreB += 30;
      if (a.piece[1] === 'H' && (a.piece[0] === 'r' ? a.toRow <= 2 : a.toRow >= 7)) scoreA += 40;
      if (b.piece[1] === 'H' && (b.piece[0] === 'r' ? b.toRow <= 2 : b.toRow >= 7)) scoreB += 40;
      return scoreB - scoreA;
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

  // Immediate Mate-in-1 detector so AI never misses a fast kill
  function findImmediateMate(board, aiColor, legalMoves) {
    const opp = XQ.opponentOf(aiColor);
    for (const m of legalMoves) {
      board[m.toRow][m.toCol] = m.piece;
      board[m.fromRow][m.fromCol] = null;
      const oppMoves = XQ.getAllLegalMoves(board, opp);
      board[m.fromRow][m.fromCol] = m.piece;
      board[m.toRow][m.toCol] = m.captured;
      if (oppMoves.length === 0) return m;
    }
    return null;
  }

  // Check if making move `m` allows opponent to immediately win big material on the destination square
  function isMoveTacticallySafe(board, m, aiColor) {
    const opp = XQ.opponentOf(aiColor);
    board[m.toRow][m.toCol] = m.piece;
    board[m.fromRow][m.fromCol] = null;
    const oppMoves = XQ.getAllLegalMoves(board, opp);
    let maxLoss = 0;
    for (const om of oppMoves) {
      if (om.toRow === m.toRow && om.toCol === m.toCol) {
        const gain = PIECE_VALUES[m.piece[1]] - (m.captured ? PIECE_VALUES[m.captured[1]] : 0);
        if (gain > maxLoss) maxLoss = gain;
      }
    }
    board[m.fromRow][m.fromCol] = m.piece;
    board[m.toRow][m.toCol] = m.captured;
    return maxLoss <= 120;
  }

  // Aggressive Red-First Opening Trap & Blitz Book (Pháo Đầu, Trùng Pháo, Quá Hà Xa, Trung Binh)
  function pickOpeningBookMove(board, aiColor, legalMoves, difficulty) {
    if (difficulty === 'easy') return null;

    // Never use opening book if currently in check
    if (XQ.isInCheck(board, aiColor)) return null;

    // Count remaining pieces — opening blitz applies while >= 29 pieces remain
    let count = 0;
    for (let r = 0; r < XQ.ROWS; r++) {
      for (let c = 0; c < XQ.COLS; c++) if (board[r][c]) count++;
    }
    if (count < 29) return null;

    const findMove = (fr, fc, tr, tc) =>
      legalMoves.find((m) => m.fromRow === fr && m.fromCol === fc && m.toRow === tr && m.toCol === tc) || null;

    if (aiColor === 'r') {
      // 1. Move 1: ALWAYS open with Pháo Đầu (P2-5) to immediately threaten Black's center & set traps!
      const isInitialRed =
        board[7][7] === 'rC' && board[7][1] === 'rC' && board[9][7] === 'rH' && board[9][1] === 'rH';
      if (isInitialRed) {
        const m = findMove(7, 7, 7, 4);
        if (m) return m;
      }

      // 2. TRAP A: Undefended Center Pawn Strike (P5.4!) -> sets up Trùng Pháo fast mate!
      if (board[7][4] === 'rC' && board[3][4] === 'bP') {
        const strike = findMove(7, 4, 3, 4);
        const blackLeftHDefends = board[2][2] === 'bH' && !board[2][3];
        const blackRightHDefends = board[2][6] === 'bH' && !board[2][5];
        if (strike && !blackLeftHDefends && !blackRightHDefends && isMoveTacticallySafe(board, strike, 'r')) {
          return strike;
        }
      }

      // 3. TRAP B: Follow-up Trùng Pháo (P8-5) right behind the central Cannon!
      if (board[3][4] === 'rC' && board[7][1] === 'rC' && !board[7][4]) {
        const doubleCannon = findMove(7, 1, 7, 4);
        if (doubleCannon && isMoveTacticallySafe(board, doubleCannon, 'r')) {
          return doubleCannon;
        }
      }

      // 4. Master Blitz Sequence (M2.3 -> X1-2 -> X2.6 Quá Hà Xa -> M8.7 -> B5.1 -> X9-8)
      const blitzPlan = [
        [9, 7, 7, 6], // M2.3 (mở đường Xe phải & giữ Tốt đầu)
        [9, 8, 9, 7], // X1-2 (Trực Xa ra nhanh)
        [9, 7, 3, 7], // X2.6 (Quá Hà Xa ép sân & ghim Mã/Pháo Đen)
        [9, 1, 7, 2], // M8.7 (Chính Mã cánh trái)
        [6, 4, 5, 4], // B5.1 (Trung Binh đột phá lộ giữa)
        [9, 0, 9, 1], // X9-8 (xuất nốt Xe trái tổng tấn công)
      ];
      for (const [fr, fc, tr, tc] of blitzPlan) {
        const m = findMove(fr, fc, tr, tc);
        if (m && isMoveTacticallySafe(board, m, 'r')) {
          return m;
        }
      }
      return null;
    }

    // Black defense opening book when AI plays Black
    if (count === 32 && board[0][7] === 'bH' && board[0][1] === 'bH') {
      const blackPrefs = [
        [0, 7, 2, 6], // Bình Phong Mã (H8+7)
        [0, 1, 2, 2], // Bình Phong Mã (H2+3)
        [2, 7, 2, 4], // Thuận Pháo (C8=5)
      ];
      for (const [fr, fc, tr, tc] of blackPrefs) {
        const m = findMove(fr, fc, tr, tc);
        if (m) return m;
      }
    }
    return null;
  }

  function computeBestMove(board, aiColor, difficulty = 'medium') {
    const moves = XQ.getAllLegalMoves(board, aiColor);
    if (moves.length === 0) return null;
    orderMoves(moves, board, aiColor);

    // 1. Always take an instant Checkmate (Mate-in-1) on every level except Easy!
    if (difficulty !== 'easy') {
      const mate1 = findImmediateMate(board, aiColor, moves);
      if (mate1) return mate1;
    }

    // 2. Smart Aggressive Red-First Opening Trap & Blitz Book
    const bookMove = pickOpeningBookMove(board, aiColor, moves, difficulty);
    if (bookMove) return bookMove;

    if (difficulty === 'hard' || difficulty === 'master' || difficulty === 'god') {
      const isGod = difficulty === 'god';
      const isMaster = difficulty === 'master';
      const deadline = performance.now() + (isGod ? 2100 : isMaster ? 900 : 420);
      const maxDepth = isGod ? 6 : isMaster ? 4 : 3;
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

    const depth = difficulty === 'medium' ? 1 : 0;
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
