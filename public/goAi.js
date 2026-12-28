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

  function computeBestMove(board, aiColor, difficulty = 'medium', prevHash = null) {
    const size = board.length;
    const opp = GO.opponentOf(aiColor);
    const candidates = [];

    const starCoords =
      size === 9
        ? new Set(['2,2', '2,6', '4,4', '6,2', '6,6'])
        : new Set(['3,3', '3,9', '6,6', '9,3', '9,9']);

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (board[r][c] !== null) continue;
        if (isOwnEye(board, r, c, aiColor)) continue;

        const res = GO.tryPlayMove(board, r, c, aiColor, prevHash);
        if (!res.ok) continue;

        let score = 0;

        // 1. Capture bonus
        if (res.capturedStones.length > 0) {
          score += 120 + res.capturedStones.length * 45;
        }

        // 2. Own resulting liberties
        const ownGrp = GO.getGroup(res.board, r, c);
        if (ownGrp.liberties.size === 1) {
          score -= 80; // Avoid self-atari unless capturing
        } else {
          score += Math.min(ownGrp.liberties.size, 5) * 6;
        }

        // 3. Check neighbors before move: save own atari / put opponent in atari
        for (const [dr, dc] of GO.DIRS) {
          const nr = r + dr;
          const nc = c + dc;
          if (!GO.inBounds(nr, nc, size)) continue;
          const v = board[nr][nc];
          if (v === aiColor) {
            const oldGrp = GO.getGroup(board, nr, nc);
            if (oldGrp.liberties.size === 1 && ownGrp.liberties.size >= 2) {
              score += 85 + oldGrp.stones.length * 20; // Save group in atari
            } else {
              score += 8; // Solid connection
            }
          } else if (v === opp) {
            const newOppGrp = res.board[nr][nc] ? GO.getGroup(res.board, nr, nc) : null;
            if (newOppGrp && newOppGrp.liberties.size === 1) {
              score += 55 + newOppGrp.stones.length * 14; // Put opponent in atari
            } else if (newOppGrp && newOppGrp.liberties.size === 2) {
              score += 18;
            }
          }
        }

        // 4. Opening star points & distance from edge
        if (starCoords.has(`${r},${c}`)) score += 22;
        const edgeDist = Math.min(r, c, size - 1 - r, size - 1 - c);
        if (edgeDist === 0) score -= 12;
        else if (edgeDist === 2 || edgeDist === 3) score += 10;

        // 5. Hard mode slight territory lookahead
        if (difficulty === 'hard') {
          const area = GO.computeAreaScore(res.board);
          const diff = aiColor === 'b' ? area.black - area.white : area.white - area.black;
          score += diff * 1.4;
        }

        score += Math.random() * (difficulty === 'easy' ? 35 : difficulty === 'medium' ? 12 : 4);
        candidates.push({ row: r, col: c, score });
      }
    }

    if (candidates.length === 0) return { pass: true };
    candidates.sort((a, b) => b.score - a.score);

    // Pass if only terrible moves remain
    if (candidates[0].score < -25) return { pass: true };

    if (difficulty === 'easy') {
      const pool = candidates.slice(0, Math.min(5, candidates.length));
      return pool[Math.floor(Math.random() * pool.length)];
    }
    return candidates[0];
  }

  root.GoAI = { computeBestMove };
})(window);
