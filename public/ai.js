(function (root) {
  const { BOARD_SIZE, DIRECTIONS, inBounds, checkWin } = root.CaroLogic;

  // Score table for line patterns (length, openEnds)
  function patternScore(count, openEnds, isBlock2Rule) {
    if (count >= 5) {
      if (isBlock2Rule && openEnds === 0) return 0;
      return 1000000;
    }
    if (openEnds === 0) return 0;
    if (count === 4) {
      return openEnds === 2 ? 100000 : 12000;
    }
    if (count === 3) {
      return openEnds === 2 ? 6000 : 600;
    }
    if (count === 2) {
      return openEnds === 2 ? 300 : 40;
    }
    if (count === 1) {
      return openEnds === 2 ? 12 : 3;
    }
    return 0;
  }

  // Evaluate placing `player` at (row, col)
  function evaluatePoint(board, row, col, player, rule) {
    const size = board.length;
    const opponent = player === 'X' ? 'O' : 'X';
    const isBlock2 = rule === 'block2';
    let total = 0;
    let openThrees = 0;
    let fours = 0;

    for (const [dr, dc] of DIRECTIONS) {
      let count = 1;
      let openEnds = 0;

      // Forward
      let r = row + dr;
      let c = col + dc;
      while (inBounds(r, c, size) && board[r][c] === player) {
        count++;
        r += dr;
        c += dc;
      }
      if (inBounds(r, c, size) && board[r][c] === null) {
        openEnds++;
      } else if (!inBounds(r, c, size) && !isBlock2) {
        // Wall counts as closed end
      }

      // Backward
      r = row - dr;
      c = col - dc;
      while (inBounds(r, c, size) && board[r][c] === player) {
        count++;
        r -= dr;
        c -= dc;
      }
      if (inBounds(r, c, size) && board[r][c] === null) {
        openEnds++;
      }

      // For block2 rule: only opponent piece blocks a 5-in-a-row
      if (count >= 5 && isBlock2) {
        // Check strictly if both ends are opponent pieces
        let fr = row + dr;
        let fc = col + dc;
        while (inBounds(fr, fc, size) && board[fr][fc] === player) {
          fr += dr;
          fc += dc;
        }
        let br = row - dr;
        let bc = col - dc;
        while (inBounds(br, bc, size) && board[br][bc] === player) {
          br -= dr;
          bc -= dc;
        }
        const blkF = inBounds(fr, fc, size) && board[fr][fc] === opponent;
        const blkB = inBounds(br, bc, size) && board[br][bc] === opponent;
        if (!(blkF && blkB)) {
          return 1000000;
        }
      }

      if (count === 4 && openEnds >= 1) fours++;
      if (count === 3 && openEnds === 2) openThrees++;

      total += patternScore(count, openEnds, isBlock2);
    }

    // Fork bonuses (double-3, 4-3, double-4)
    if (fours >= 2) total += 80000;
    else if (fours >= 1 && openThrees >= 1) total += 50000;
    else if (openThrees >= 2) total += 25000;

    // Slight center preference
    const center = (size - 1) / 2;
    const dist = Math.abs(row - center) + Math.abs(col - center);
    total += Math.max(0, 14 - dist);

    return total;
  }

  function getCandidateMoves(board, radius = 2) {
    const size = board.length;
    const seen = new Set();
    const candidates = [];
    let hasStone = false;

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (board[r][c] !== null) {
          hasStone = true;
          for (let dr = -radius; dr <= radius; dr++) {
            for (let dc = -radius; dc <= radius; dc++) {
              const nr = r + dr;
              const nc = c + dc;
              if (inBounds(nr, nc, size) && board[nr][nc] === null) {
                const key = nr * size + nc;
                if (!seen.has(key)) {
                  seen.add(key);
                  candidates.push([nr, nc]);
                }
              }
            }
          }
        }
      }
    }

    if (!hasStone) {
      const mid = Math.floor(size / 2);
      return [[mid, mid]];
    }
    return candidates;
  }

  function scoreCandidates(board, candidates, aiSymbol, rule, defenseWeight = 1.08) {
    const oppSymbol = aiSymbol === 'X' ? 'O' : 'X';
    return candidates
      .map(([r, c]) => {
        const atk = evaluatePoint(board, r, c, aiSymbol, rule);
        const def = evaluatePoint(board, r, c, oppSymbol, rule);
        return { r, c, atk, def, score: atk + def * defenseWeight };
      })
      .sort((a, b) => b.score - a.score);
  }

  function evaluateBoard(board, aiSymbol, rule) {
    const oppSymbol = aiSymbol === 'X' ? 'O' : 'X';
    const candidates = getCandidateMoves(board, 1);
    let bestAi = 0;
    let bestOpp = 0;
    for (const [r, c] of candidates) {
      const a = evaluatePoint(board, r, c, aiSymbol, rule);
      const o = evaluatePoint(board, r, c, oppSymbol, rule);
      if (a > bestAi) bestAi = a;
      if (o > bestOpp) bestOpp = o;
    }
    return bestAi - bestOpp * 1.05;
  }

  function minimax(board, depth, alpha, beta, maximizing, aiSymbol, oppSymbol, rule) {
    if (depth === 0) {
      return evaluateBoard(board, aiSymbol, rule);
    }

    const currentPlayer = maximizing ? aiSymbol : oppSymbol;
    const candidates = getCandidateMoves(board, 2);
    if (candidates.length === 0) return 0;

    const ranked = scoreCandidates(board, candidates, currentPlayer, rule, 1.0).slice(0, 8);

    if (maximizing) {
      let maxEval = -Infinity;
      for (const move of ranked) {
        board[move.r][move.c] = aiSymbol;
        if (checkWin(board, move.r, move.c, aiSymbol, rule).win) {
          board[move.r][move.c] = null;
          return 900000 + depth * 1000;
        }
        const val = minimax(board, depth - 1, alpha, beta, false, aiSymbol, oppSymbol, rule);
        board[move.r][move.c] = null;
        if (val > maxEval) maxEval = val;
        if (val > alpha) alpha = val;
        if (beta <= alpha) break;
      }
      return maxEval;
    } else {
      let minEval = Infinity;
      for (const move of ranked) {
        board[move.r][move.c] = oppSymbol;
        if (checkWin(board, move.r, move.c, oppSymbol, rule).win) {
          board[move.r][move.c] = null;
          return -900000 - depth * 1000;
        }
        const val = minimax(board, depth - 1, alpha, beta, true, aiSymbol, oppSymbol, rule);
        board[move.r][move.c] = null;
        if (val < minEval) minEval = val;
        if (val < beta) beta = val;
        if (beta <= alpha) break;
      }
      return minEval;
    }
  }

  function computeBestMove(board, aiSymbol, difficulty = 'medium', rule = 'block2') {
    const oppSymbol = aiSymbol === 'X' ? 'O' : 'X';
    const candidates = getCandidateMoves(board, 2);
    if (candidates.length === 0) return null;
    if (candidates.length === 1) {
      return { row: candidates[0][0], col: candidates[0][1] };
    }

    const ranked = scoreCandidates(board, candidates, aiSymbol, rule, 1.08);

    // Immediate winning move
    for (const m of ranked) {
      if (m.atk >= 1000000) return { row: m.r, col: m.c };
    }

    // Immediate must-block move (opponent has 4)
    if (difficulty !== 'easy' || Math.random() > 0.2) {
      for (const m of ranked) {
        if (m.def >= 1000000) return { row: m.r, col: m.c };
      }
    }

    if (difficulty === 'easy') {
      const pool = ranked.slice(0, Math.min(5, ranked.length));
      const pick = pool[Math.floor(Math.random() * pool.length)];
      return { row: pick.r, col: pick.c };
    }

    if (difficulty === 'medium') {
      // Slight variety among near-equal top moves
      const bestScore = ranked[0].score;
      const topPool = ranked.filter((m) => m.score >= bestScore * 0.92).slice(0, 3);
      const pick = topPool[Math.floor(Math.random() * topPool.length)];
      return { row: pick.r, col: pick.c };
    }

    // Hard: tactical shortcut for open-4, else depth-2 minimax on top 10 candidates
    if (ranked[0].atk >= 80000) {
      return { row: ranked[0].r, col: ranked[0].c };
    }

    const topCandidates = ranked.slice(0, 10);
    let bestMove = topCandidates[0];
    let bestVal = -Infinity;

    for (const move of topCandidates) {
      board[move.r][move.c] = aiSymbol;
      const val = minimax(board, 2, -Infinity, Infinity, false, aiSymbol, oppSymbol, rule);
      board[move.r][move.c] = null;
      // Tie-break with static heuristic
      const combined = val + move.score * 0.001;
      if (combined > bestVal) {
        bestVal = combined;
        bestMove = move;
      }
    }

    return { row: bestMove.r, col: bestMove.c };
  }

  root.CaroAI = {
    computeBestMove,
  };
})(window);
