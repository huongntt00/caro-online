(function (root) {
  const GO = root.GoLogic;

  function isOwnEye(board, r, c, color) {
    const size = board.length;
    for (const [dr, dc] of GO.DIRS) {
      const nr = r + dr;
      const nc = c + dc;
      if (GO.inBounds(nr, nc, size) && board[nr][nc] !== color) return false;
    }
    let oppDiag = 0;
    let totalDiag = 0;
    const opp = GO.opponentOf(color);
    for (const [dr, dc] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
      const nr = r + dr;
      const nc = c + dc;
      if (GO.inBounds(nr, nc, size)) {
        totalDiag++;
        if (board[nr][nc] === opp) oppDiag++;
      }
    }
    return totalDiag === 4 ? oppDiag <= 1 : oppDiag === 0;
  }

  function evaluateGoBoard(board, aiColor) {
    const opp = GO.opponentOf(aiColor);
    const size = board.length;
    const area = GO.computeAreaScore(board);
    let score = (aiColor === 'b' ? area.black - area.white : area.white - area.black) * 18;

    const visited = new Set();
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const v = board[r][c];
        if (!v) continue;
        const k = `${r},${c}`;
        if (visited.has(k)) continue;
        const grp = GO.getGroup(board, r, c);
        grp.stones.forEach(([sr, sc]) => visited.add(`${sr},${sc}`));

        const libs = grp.liberties.size;
        const stoneCount = grp.stones.length;
        let grpVal = Math.min(libs, 6) * 4;
        if (libs === 1) grpVal -= 65 + stoneCount * 24; // Severe penalty for being in atari
        else if (libs === 2) grpVal -= 14 + stoneCount * 4;

        if (v === aiColor) score += grpVal;
        else if (v === opp) score -= grpVal;
      }
    }
    return score;
  }

  function getScoredCandidates(board, color, difficulty, prevHash) {
    const size = board.length;
    const opp = GO.opponentOf(color);
    const candidates = [];

    const starCoords =
      size === 9
        ? new Set(['2,2', '2,6', '4,4', '6,2', '6,6'])
        : new Set(['3,3', '3,9', '6,6', '9,3', '9,9']);

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (board[r][c] !== null) continue;
        if (isOwnEye(board, r, c, color)) continue;

        const res = GO.tryPlayMove(board, r, c, color, prevHash);
        if (!res.ok) continue;

        let score = 0;
        if (res.capturedStones.length > 0) {
          score += 140 + res.capturedStones.length * 55;
        }

        const ownGrp = GO.getGroup(res.board, r, c);
        if (ownGrp.liberties.size === 1) score -= 90;
        else score += Math.min(ownGrp.liberties.size, 5) * 6;

        let oppAtariCount = 0;
        for (const [dr, dc] of GO.DIRS) {
          const nr = r + dr;
          const nc = c + dc;
          if (!GO.inBounds(nr, nc, size)) continue;
          const v = board[nr][nc];
          if (v === color) {
            const oldGrp = GO.getGroup(board, nr, nc);
            if (oldGrp.liberties.size === 1 && ownGrp.liberties.size >= 2) {
              score += 100 + oldGrp.stones.length * 26;
            } else {
              score += 9;
            }
          } else if (v === opp) {
            const newOppGrp = res.board[nr][nc] ? GO.getGroup(res.board, nr, nc) : null;
            if (newOppGrp && newOppGrp.liberties.size === 1) {
              oppAtariCount++;
              score += 65 + newOppGrp.stones.length * 18;
            } else if (newOppGrp && newOppGrp.liberties.size === 2) {
              score += 22;
            }
          }
        }
        // Double-atari tactical bonus
        if (oppAtariCount >= 2) score += 120;

        if (starCoords.has(`${r},${c}`)) score += 24;
        const edgeDist = Math.min(r, c, size - 1 - r, size - 1 - c);
        if (edgeDist === 0) score -= 14;
        else if (edgeDist === 2 || edgeDist === 3) score += 12;

        if (difficulty === 'hard' || difficulty === 'master') {
          const area = GO.computeAreaScore(res.board);
          const diff = color === 'b' ? area.black - area.white : area.white - area.black;
          score += diff * 1.6;
        }

        const jitter =
          difficulty === 'easy' ? 35 : difficulty === 'medium' ? 12 : difficulty === 'hard' ? 4 : 1;
        score += Math.random() * jitter;
        candidates.push({ row: r, col: c, score, nextBoard: res.board, hash: res.hash });
      }
    }

    candidates.sort((a, b) => b.score - a.score);
    return candidates;
  }

  // Fast tactical Monte Carlo playout for Go God-mode MCTS
  function runPlayout(startBoard, startColor, aiColor, maxPlies) {
    let b = GO.cloneBoard(startBoard);
    let turn = startColor;
    let prevHash = null;
    let passes = 0;
    const size = b.length;

    for (let ply = 0; ply < maxPlies && passes < 2; ply++) {
      let played = false;
      // Sample up to 14 random empty intersections, preferring non-eye legal moves
      for (let tries = 0; tries < 14; tries++) {
        const r = Math.floor(Math.random() * size);
        const c = Math.floor(Math.random() * size);
        if (b[r][c] !== null || isOwnEye(b, r, c, turn)) continue;
        const curH = GO.boardHash(b);
        const res = GO.tryPlayMove(b, r, c, turn, prevHash);
        if (res.ok) {
          b = res.board;
          prevHash = curH;
          passes = 0;
          played = true;
          break;
        }
      }
      if (!played) passes++;
      turn = GO.opponentOf(turn);
    }

    const area = GO.computeAreaScore(b);
    return area.winner === aiColor ? 1 : 0;
  }

  function computeBestMove(board, aiColor, difficulty = 'medium', prevHash = null) {
    const candidates = getScoredCandidates(board, aiColor, difficulty, prevHash);
    if (candidates.length === 0) return { pass: true };
    if (candidates[0].score < -25) return { pass: true };

    if (difficulty === 'easy') {
      const pool = candidates.slice(0, Math.min(5, candidates.length));
      return pool[Math.floor(Math.random() * pool.length)];
    }

    if (difficulty === 'god') {
      // MCTS + UCB1 over top 14 tactical candidates (1.6s budget in Web Worker)
      const deadline = performance.now() + 1600;
      const opp = GO.opponentOf(aiColor);
      const top = candidates.slice(0, 14).map((c) => ({
        cand: c,
        visits: 0,
        wins: 0,
        prior: Math.max(0.1, (c.score + 60) / 200),
      }));
      let totalVisits = 0;
      const playoutLen = board.length === 9 ? 36 : 48;

      while (performance.now() < deadline) {
        let bestNode = top[0];
        let bestUcb = -Infinity;
        for (const node of top) {
          const ucb =
            node.visits === 0
              ? 1000 + node.prior
              : node.wins / node.visits + 1.15 * Math.sqrt(Math.log(totalVisits + 1) / node.visits) + node.prior * 0.08;
          if (ucb > bestUcb) {
            bestUcb = ucb;
            bestNode = node;
          }
        }
        const win = runPlayout(bestNode.cand.nextBoard, opp, aiColor, playoutLen);
        bestNode.visits += 1;
        bestNode.wins += win;
        totalVisits += 1;
      }

      top.sort((a, b) => b.visits - a.visits || b.wins / Math.max(1, b.visits) - a.wins / Math.max(1, a.visits));
      return top[0].cand;
    }

    if (difficulty === 'master') {
      // 2-ply tactical Alpha-Beta lookahead on top 12 candidates (time-bounded 650ms)
      const deadline = performance.now() + 650;
      const opp = GO.opponentOf(aiColor);
      const curHash = GO.boardHash(board);
      const top = candidates.slice(0, 12);

      let best = top[0];
      let bestVal = -Infinity;

      for (const cand of top) {
        if (performance.now() > deadline) break;
        const oppMoves = getScoredCandidates(cand.nextBoard, opp, 'hard', curHash).slice(0, 8);
        let worstReply = Infinity;

        if (oppMoves.length === 0) {
          worstReply = evaluateGoBoard(cand.nextBoard, aiColor);
        } else {
          for (const om of oppMoves) {
            const val = evaluateGoBoard(om.nextBoard, aiColor);
            if (val < worstReply) worstReply = val;
            if (worstReply <= bestVal) break; // Alpha-beta cutoff
          }
        }

        const totalVal = worstReply + cand.score * 0.25;
        if (totalVal > bestVal) {
          bestVal = totalVal;
          best = cand;
        }
      }
      return best;
    }

    return candidates[0];
  }

  root.GoAI = { computeBestMove };
})(window);
