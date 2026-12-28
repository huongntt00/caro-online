(function (root) {
  const { DIRECTIONS, inBounds, checkWin } = root.CaroLogic;

  function patternScore(count, openEnds, isBlock2Rule) {
    if (count >= 5) {
      if (isBlock2Rule && openEnds === 0) return 0;
      return 1000000;
    }
    if (openEnds === 0) return 0;
    if (count === 4) return openEnds === 2 ? 120000 : 15000;
    if (count === 3) return openEnds === 2 ? 8500 : 800;
    if (count === 2) return openEnds === 2 ? 350 : 45;
    if (count === 1) return openEnds === 2 ? 14 : 3;
    return 0;
  }

  // Evaluate placing `player` at (row, col), including 1-gap broken-4 / broken-3 threats (e.g. X_XXX, XX_XX)
  function evaluatePoint(board, row, col, player, rule, includeGaps = false) {
    const size = board.length;
    const opponent = player === 'X' ? 'O' : 'X';
    const isBlock2 = rule === 'block2';
    let total = 0;
    let openThrees = 0;
    let fours = 0;

    for (const [dr, dc] of DIRECTIONS) {
      let count = 1;
      let openEnds = 0;

      // Forward contiguous
      let r = row + dr;
      let c = col + dc;
      while (inBounds(r, c, size) && board[r][c] === player) {
        count++;
        r += dr;
        c += dc;
      }
      const fEmpty = inBounds(r, c, size) && board[r][c] === null;
      const fOpp = inBounds(r, c, size) && board[r][c] === opponent;
      if (fEmpty) openEnds++;

      // Forward 1-gap extension (e.g. XX_X)
      let fGapCount = 0;
      let fGapOpen = false;
      if (includeGaps && fEmpty) {
        let r2 = r + dr;
        let c2 = c + dc;
        while (inBounds(r2, c2, size) && board[r2][c2] === player) {
          fGapCount++;
          r2 += dr;
          c2 += dc;
        }
        fGapOpen = inBounds(r2, c2, size) && board[r2][c2] === null;
      }

      // Backward contiguous
      r = row - dr;
      c = col - dc;
      while (inBounds(r, c, size) && board[r][c] === player) {
        count++;
        r -= dr;
        c -= dc;
      }
      const bEmpty = inBounds(r, c, size) && board[r][c] === null;
      const bOpp = inBounds(r, c, size) && board[r][c] === opponent;
      if (bEmpty) openEnds++;

      // Backward 1-gap extension
      let bGapCount = 0;
      let bGapOpen = false;
      if (includeGaps && bEmpty) {
        let r2 = r - dr;
        let c2 = c - dc;
        while (inBounds(r2, c2, size) && board[r2][c2] === player) {
          bGapCount++;
          r2 -= dr;
          c2 -= dc;
        }
        bGapOpen = inBounds(r2, c2, size) && board[r2][c2] === null;
      }

      if (count >= 5) {
        if (!isBlock2 || !(fOpp && bOpp)) return 1000000;
      }

      if (count === 4 && openEnds >= 1) fours++;
      if (count === 3 && openEnds === 2) openThrees++;
      total += patternScore(count, openEnds, isBlock2);

      // Broken-4 / Broken-3 tactical bonus
      if (includeGaps) {
        if (fGapCount > 0) {
          const span = count + fGapCount;
          if (span >= 4) {
            fours++;
            total += fGapOpen && bEmpty ? 16000 : 11000;
          } else if (span === 3 && fGapOpen && bEmpty) {
            openThrees++;
            total += 5500;
          }
        }
        if (bGapCount > 0) {
          const span = count + bGapCount;
          if (span >= 4) {
            fours++;
            total += bGapOpen && fEmpty ? 16000 : 11000;
          } else if (span === 3 && bGapOpen && fEmpty) {
            openThrees++;
            total += 5500;
          }
        }
      }
    }

    if (fours >= 2) total += 110000;
    else if (fours >= 1 && openThrees >= 1) total += 75000;
    else if (openThrees >= 2) total += 35000;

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

  function scoreCandidates(board, candidates, aiSymbol, rule, defenseWeight = 1.08, includeGaps = false) {
    const oppSymbol = aiSymbol === 'X' ? 'O' : 'X';
    return candidates
      .map(([r, c]) => {
        const atk = evaluatePoint(board, r, c, aiSymbol, rule, includeGaps);
        const def = evaluatePoint(board, r, c, oppSymbol, rule, includeGaps);
        return { r, c, atk, def, score: atk + def * defenseWeight };
      })
      .sort((a, b) => b.score - a.score);
  }

  function evaluateBoard(board, aiSymbol, rule, includeGaps = false) {
    const oppSymbol = aiSymbol === 'X' ? 'O' : 'X';
    const candidates = getCandidateMoves(board, 1);
    let aiSum = 0;
    let oppSum = 0;
    let bestAi = 0;
    let bestOpp = 0;
    for (const [r, c] of candidates) {
      const a = evaluatePoint(board, r, c, aiSymbol, rule, includeGaps);
      const o = evaluatePoint(board, r, c, oppSymbol, rule, includeGaps);
      if (a > bestAi) bestAi = a;
      if (o > bestOpp) bestOpp = o;
      if (a >= 3500) aiSum += a * 0.25;
      if (o >= 3500) oppSum += o * 0.28;
    }
    return bestAi + aiSum - (bestOpp * 1.08 + oppSum);
  }

  function boardKey(board) {
    let s = '';
    for (let r = 0; r < board.length; r++) {
      for (let c = 0; c < board[r].length; c++) {
        s += board[r][c] || '.';
      }
    }
    return s;
  }

  function minimax(board, depth, alpha, beta, maximizing, aiSymbol, oppSymbol, rule, opts) {
    if (opts.deadline && performance.now() > opts.deadline) {
      opts.aborted = true;
      return 0;
    }

    const ttKey = opts.tt ? `${boardKey(board)}|${maximizing ? 1 : 0}|${depth}` : null;
    if (ttKey && opts.tt.has(ttKey)) return opts.tt.get(ttKey);

    if (depth === 0) {
      return evaluateBoard(board, aiSymbol, rule, opts.includeGaps);
    }

    const currentPlayer = maximizing ? aiSymbol : oppSymbol;
    const candidates = getCandidateMoves(board, 2);
    if (candidates.length === 0) return 0;

    const ranked = scoreCandidates(board, candidates, currentPlayer, rule, 1.02, opts.includeGaps).slice(
      0,
      opts.branchWidth
    );

    if (maximizing) {
      let maxEval = -Infinity;
      for (const move of ranked) {
        board[move.r][move.c] = aiSymbol;
        if (checkWin(board, move.r, move.c, aiSymbol, rule).win) {
          board[move.r][move.c] = null;
          return 900000 + depth * 1000;
        }
        const val = minimax(board, depth - 1, alpha, beta, false, aiSymbol, oppSymbol, rule, opts);
        board[move.r][move.c] = null;
        if (opts.aborted) return 0;
        if (val > maxEval) maxEval = val;
        if (val > alpha) alpha = val;
        if (beta <= alpha) break;
      }
      if (ttKey && opts.tt.size < 40000) opts.tt.set(ttKey, maxEval);
      return maxEval;
    } else {
      let minEval = Infinity;
      for (const move of ranked) {
        board[move.r][move.c] = oppSymbol;
        if (checkWin(board, move.r, move.c, oppSymbol, rule).win) {
          board[move.r][move.c] = null;
          return -900000 - depth * 1000;
        }
        const val = minimax(board, depth - 1, alpha, beta, true, aiSymbol, oppSymbol, rule, opts);
        board[move.r][move.c] = null;
        if (opts.aborted) return 0;
        if (val < minEval) minEval = val;
        if (val < beta) beta = val;
        if (beta <= alpha) break;
      }
      if (ttKey && opts.tt.size < 40000) opts.tt.set(ttKey, minEval);
      return minEval;
    }
  }

  // VCF (Victory by Continuous Four) solver: finds forced winning sequences up to 14 plies!
  function solveVCF(board, attacker, defender, rule, depth, deadline) {
    if (depth <= 0 || performance.now() > deadline) return null;
    const candidates = getCandidateMoves(board, 2);
    const forcingMoves = [];

    for (const [r, c] of candidates) {
      const atkScore = evaluatePoint(board, r, c, attacker, rule, true);
      if (atkScore >= 1000000) return { row: r, col: c }; // Immediate 5!
      if (atkScore >= 100000) return { row: r, col: c }; // Unstoppable open-4!
      if (atkScore >= 11000) forcingMoves.push({ r, c, atkScore }); // Closed-4 / broken-4
    }

    forcingMoves.sort((a, b) => b.atkScore - a.atkScore);
    for (const m of forcingMoves.slice(0, 6)) {
      if (performance.now() > deadline) return null;
      board[m.r][m.c] = attacker;

      // Find defender's forced reply (blocking attacker's immediate 5)
      const defCands = getCandidateMoves(board, 2);
      const mustBlocks = [];
      let defWinsNow = false;
      for (const [dr, dc] of defCands) {
        if (evaluatePoint(board, dr, dc, defender, rule, false) >= 1000000) {
          defWinsNow = true;
          break;
        }
        if (evaluatePoint(board, dr, dc, attacker, rule, false) >= 1000000) {
          mustBlocks.push([dr, dc]);
        }
      }

      if (!defWinsNow) {
        if (mustBlocks.length >= 2) {
          // Double-4: defender cannot block both!
          board[m.r][m.c] = null;
          return { row: m.r, col: m.c };
        }
        if (mustBlocks.length === 1) {
          const [br, bc] = mustBlocks[0];
          board[br][bc] = defender;
          const nextWin = solveVCF(board, attacker, defender, rule, depth - 2, deadline);
          board[br][bc] = null;
          if (nextWin) {
            board[m.r][m.c] = null;
            return { row: m.r, col: m.c };
          }
        }
      }

      board[m.r][m.c] = null;
    }
    return null;
  }

  function computeBestMove(board, aiSymbol, difficulty = 'medium', rule = 'block2') {
    const oppSymbol = aiSymbol === 'X' ? 'O' : 'X';
    const candidates = getCandidateMoves(board, 2);
    if (candidates.length === 0) return null;
    if (candidates.length === 1) return { row: candidates[0][0], col: candidates[0][1] };

    const isGod = difficulty === 'god';
    const isMaster = difficulty === 'master' || isGod;
    const ranked = scoreCandidates(board, candidates, aiSymbol, rule, isGod ? 1.15 : isMaster ? 1.12 : 1.08, isMaster);

    // 1. Immediate win
    for (const m of ranked) {
      if (m.atk >= 1000000) return { row: m.r, col: m.c };
    }
    // 2. Immediate must-block (opponent 4)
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
      const bestScore = ranked[0].score;
      const topPool = ranked.filter((m) => m.score >= bestScore * 0.92).slice(0, 3);
      const pick = topPool[Math.floor(Math.random() * topPool.length)];
      return { row: pick.r, col: pick.c };
    }

    // Immediate unstoppable open-4 or double-threat shortcut
    for (const m of ranked) {
      if (m.atk >= 100000) return { row: m.r, col: m.c };
    }
    if (isMaster) {
      for (const m of ranked) {
        if (m.def >= 100000) return { row: m.r, col: m.c };
      }
    }

    // GOD MODE: Run 12-ply VCF forced-win solver before general search!
    if (isGod) {
      const vcfWin = solveVCF(board, aiSymbol, oppSymbol, rule, 12, performance.now() + 450);
      if (vcfWin) return vcfWin;
    }

    if (difficulty === 'hard') {
      const topCandidates = ranked.slice(0, 10);
      const opts = { branchWidth: 8, includeGaps: false, tt: null, deadline: 0, aborted: false };
      let bestMove = topCandidates[0];
      let bestVal = -Infinity;
      for (const move of topCandidates) {
        board[move.r][move.c] = aiSymbol;
        const val = minimax(board, 2, -Infinity, Infinity, false, aiSymbol, oppSymbol, rule, opts);
        board[move.r][move.c] = null;
        const combined = val + move.score * 0.001;
        if (combined > bestVal) {
          bestVal = combined;
          bestMove = move;
        }
      }
      return { row: bestMove.r, col: bestMove.c };
    }

    // MASTER / GOD LEVEL: Iterative Deepening with Transposition Table
    const timeBudget = isGod ? 1500 : 650;
    const maxDepth = isGod ? 6 : 4;
    const deadline = performance.now() + timeBudget;
    const tt = new Map();
    const rootCandidates = ranked.slice(0, isGod ? 16 : 14);
    let bestOverall = rootCandidates[0];

    for (let depth = 2; depth <= maxDepth; depth++) {
      const opts = { branchWidth: depth >= 4 ? 9 : 12, includeGaps: true, tt, deadline, aborted: false };
      let iterBest = rootCandidates[0];
      let iterBestVal = -Infinity;
      let alpha = -Infinity;

      for (const move of rootCandidates) {
        board[move.r][move.c] = aiSymbol;
        const val = minimax(board, depth - 1, alpha, Infinity, false, aiSymbol, oppSymbol, rule, opts);
        board[move.r][move.c] = null;
        if (opts.aborted) break;
        const combined = val + move.score * 0.001;
        if (combined > iterBestVal) {
          iterBestVal = combined;
          iterBest = move;
        }
        if (val > alpha) alpha = val;
        if (val >= 850000) break; // Forced win found
      }

      if (!opts.aborted) {
        bestOverall = iterBest;
        // Put best move first for next deeper iteration (PV move ordering)
        const idx = rootCandidates.indexOf(iterBest);
        if (idx > 0) {
          rootCandidates.splice(idx, 1);
          rootCandidates.unshift(iterBest);
        }
        if (iterBestVal >= 850000) break;
      } else {
        break;
      }
    }

    return { row: bestOverall.r, col: bestOverall.c };
  }

  root.CaroAI = { computeBestMove };
})(window);
