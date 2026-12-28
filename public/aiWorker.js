self.window = self;
importScripts(
  '/shared/gameLogic.js',
  '/shared/xiangqiLogic.js',
  '/shared/chessLogic.js',
  '/shared/goLogic.js',
  '/ai.js?v=3',
  '/xiangqiAi.js?v=3',
  '/chessAi.js?v=3',
  '/goAi.js?v=3'
);

self.onmessage = function (e) {
  const { reqId, gameType, board, chessMeta, aiSymbol, difficulty, rule, goPrevHash } = e.data || {};
  let move = null;
  try {
    if (gameType === 'caro') {
      move = self.CaroAI.computeBestMove(board, aiSymbol, difficulty, rule);
    } else if (gameType === 'xiangqi') {
      move = self.XiangqiAI.computeBestMove(board, aiSymbol, difficulty);
    } else if (gameType === 'chess') {
      move = self.ChessAI.computeBestMove({ board, ...(chessMeta || {}) }, aiSymbol, difficulty);
    } else if (gameType === 'go') {
      move = self.GoAI.computeBestMove(board, aiSymbol, difficulty, goPrevHash);
    }
  } catch (err) {
    self.postMessage({ reqId, error: err.message });
    return;
  }
  self.postMessage({ reqId, move });
};
