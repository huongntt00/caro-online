(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CaroLogic = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const BOARD_SIZE = 15;
  const DIRECTIONS = [
    [0, 1],  // Horizontal
    [1, 0],  // Vertical
    [1, 1],  // Diagonal down-right
    [1, -1], // Diagonal down-left
  ];

  function createBoard(size = BOARD_SIZE) {
    return Array.from({ length: size }, () => Array(size).fill(null));
  }

  function inBounds(r, c, size = BOARD_SIZE) {
    return r >= 0 && r < size && c >= 0 && c < size;
  }

  function toCoordLabel(r, c) {
    const colChar = String.fromCharCode(65 + c);
    return `${colChar}${BOARD_SIZE - r}`;
  }

  /**
   * Check if the last move at (row, col) by `player` ('X' or 'O') wins.
   * @param {Array<Array<string|null>>} board
   * @param {number} row
   * @param {number} col
   * @param {string} player
   * @param {'block2'|'freestyle'} rule
   * @returns {{ win: boolean, line: Array<[number, number]> }}
   */
  function checkWin(board, row, col, player, rule = 'block2') {
    const size = board.length;
    const opponent = player === 'X' ? 'O' : 'X';

    for (const [dr, dc] of DIRECTIONS) {
      const cells = [[row, col]];

      // Scan forward
      let r = row + dr;
      let c = col + dc;
      while (inBounds(r, c, size) && board[r][c] === player) {
        cells.push([r, c]);
        r += dr;
        c += dc;
      }
      const forwardEnd = [r, c];

      // Scan backward
      r = row - dr;
      c = col - dc;
      while (inBounds(r, c, size) && board[r][c] === player) {
        cells.unshift([r, c]);
        r -= dr;
        c -= dc;
      }
      const backwardEnd = [r, c];

      if (cells.length >= 5) {
        if (rule === 'freestyle') {
          return { win: true, line: cells };
        }

        // Vietnamese Caro rule (chặn 2 đầu):
        // If exactly 5 in a row and BOTH ends are blocked by opponent pieces, NOT a win.
        // Note: Board edge does NOT count as an opponent block, or strictly opponent pieces block.
        const blockedForward =
          inBounds(forwardEnd[0], forwardEnd[1], size) &&
          board[forwardEnd[0]][forwardEnd[1]] === opponent;
        const blockedBackward =
          inBounds(backwardEnd[0], backwardEnd[1], size) &&
          board[backwardEnd[0]][backwardEnd[1]] === opponent;

        if (!(blockedForward && blockedBackward)) {
          return { win: true, line: cells };
        }
      }
    }

    return { win: false, line: [] };
  }

  function isBoardFull(board) {
    for (let r = 0; r < board.length; r++) {
      for (let c = 0; c < board[r].length; c++) {
        if (board[r][c] === null) return false;
      }
    }
    return true;
  }

  return {
    BOARD_SIZE,
    DIRECTIONS,
    createBoard,
    inBounds,
    toCoordLabel,
    checkWin,
    isBoardFull,
  };
});
