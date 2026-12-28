(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GoLogic = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const DEFAULT_SIZE = 9;
  const KOMI = 6.5;
  const DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];

  function createBoard(size = DEFAULT_SIZE) {
    return Array.from({ length: size }, () => Array(size).fill(null));
  }

  function cloneBoard(board) {
    return board.map((r) => r.slice());
  }

  function inBounds(r, c, size) {
    return r >= 0 && r < size && c >= 0 && c < size;
  }

  function opponentOf(color) {
    return color === 'b' ? 'w' : 'b';
  }

  function boardHash(board) {
    return board.map((row) => row.map((v) => v || '.').join('')).join('/');
  }

  function getGroup(board, r, c) {
    const size = board.length;
    const color = board[r][c];
    if (!color) return { stones: [], liberties: new Set() };

    const visited = new Set([`${r},${c}`]);
    const queue = [[r, c]];
    const stones = [[r, c]];
    const liberties = new Set();

    while (queue.length > 0) {
      const [cr, cc] = queue.shift();
      for (const [dr, dc] of DIRS) {
        const nr = cr + dr;
        const nc = cc + dc;
        if (!inBounds(nr, nc, size)) continue;
        const key = `${nr},${nc}`;
        const val = board[nr][nc];
        if (val === null) {
          liberties.add(key);
        } else if (val === color && !visited.has(key)) {
          visited.add(key);
          stones.push([nr, nc]);
          queue.push([nr, nc]);
        }
      }
    }

    return { stones, liberties };
  }

  /**
   * Attempt to place a stone at (row, col) for `color` ('b' or 'w').
   * Checks occupancy, captures, suicide, and Ko rule against `prevHash`.
   */
  function tryPlayMove(board, row, col, color, prevHash = null) {
    const size = board.length;
    if (!inBounds(row, col, size) || board[row][col] !== null) {
      return { ok: false, reason: 'occupied' };
    }

    const next = cloneBoard(board);
    next[row][col] = color;
    const opp = opponentOf(color);
    const capturedStones = [];
    const checkedOpp = new Set();

    // Check adjacent opponent groups for capture
    for (const [dr, dc] of DIRS) {
      const nr = row + dr;
      const nc = col + dc;
      if (!inBounds(nr, nc, size) || next[nr][nc] !== opp) continue;
      const key = `${nr},${nc}`;
      if (checkedOpp.has(key)) continue;
      const grp = getGroup(next, nr, nc);
      grp.stones.forEach(([sr, sc]) => checkedOpp.add(`${sr},${sc}`));
      if (grp.liberties.size === 0) {
        for (const [sr, sc] of grp.stones) {
          next[sr][sc] = null;
          capturedStones.push([sr, sc]);
        }
      }
    }

    // Suicide check
    const ownGroup = getGroup(next, row, col);
    if (ownGroup.liberties.size === 0) {
      return { ok: false, reason: 'suicide' };
    }

    // Ko check
    const nextHash = boardHash(next);
    if (prevHash && nextHash === prevHash) {
      return { ok: false, reason: 'ko' };
    }

    return {
      ok: true,
      board: next,
      capturedStones,
      hash: nextHash,
    };
  }

  /**
   * Chinese Area Scoring: Stones on board + Surrounded empty territory + Komi (6.5 for White)
   */
  function computeAreaScore(board, komi = KOMI) {
    const size = board.length;
    let black = 0;
    let white = komi;
    const visited = new Set();

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const v = board[r][c];
        if (v === 'b') {
          black += 1;
          continue;
        }
        if (v === 'w') {
          white += 1;
          continue;
        }
        const key = `${r},${c}`;
        if (visited.has(key)) continue;

        // Flood-fill empty region
        const region = [[r, c]];
        const queue = [[r, c]];
        visited.add(key);
        const borders = new Set();

        while (queue.length > 0) {
          const [cr, cc] = queue.shift();
          for (const [dr, dc] of DIRS) {
            const nr = cr + dr;
            const nc = cc + dc;
            if (!inBounds(nr, nc, size)) continue;
            const nv = board[nr][nc];
            if (nv === null) {
              const nk = `${nr},${nc}`;
              if (!visited.has(nk)) {
                visited.add(nk);
                region.push([nr, nc]);
                queue.push([nr, nc]);
              }
            } else {
              borders.add(nv);
            }
          }
        }

        if (borders.size === 1) {
          if (borders.has('b')) black += region.length;
          else if (borders.has('w')) white += region.length;
        }
      }
    }

    const winner = black > white ? 'b' : 'w';
    return { black, white, winner };
  }

  function toCoordLabel(r, c, size = DEFAULT_SIZE) {
    // Standard Go skips 'I'
    const letters = 'ABCDEFGHJKLMNOPQRST';
    return `${letters[c]}${size - r}`;
  }

  return {
    DEFAULT_SIZE,
    KOMI,
    DIRS,
    createBoard,
    cloneBoard,
    inBounds,
    opponentOf,
    boardHash,
    getGroup,
    tryPlayMove,
    computeAreaScore,
    toCoordLabel,
  };
});
