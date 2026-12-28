const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const {
  BOARD_SIZE,
  createBoard,
  inBounds,
  checkWin,
  isBoardFull,
} = require('./shared/gameLogic');
const XQ = require('./shared/xiangqiLogic');

const PORT = process.env.PORT || 3000;
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

app.use(express.static(path.join(__dirname, 'public')));
app.use('/shared', express.static(path.join(__dirname, 'shared')));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    rooms: rooms.size,
    onlinePlayers: io.engine.clientsCount,
  });
});

// In-memory room store & quick-match queue
const rooms = new Map();
let quickMatchQueue = [];

function sideKeysFor(gameType) {
  return gameType === 'xiangqi' ? ['r', 'b'] : ['X', 'O'];
}

function otherSide(gameType, symbol) {
  const [first, second] = sideKeysFor(gameType);
  return symbol === first ? second : first;
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function sanitizeName(name, fallback = 'Người chơi') {
  const cleaned = String(name || '')
    .trim()
    .replace(/[<>]/g, '')
    .slice(0, 20);
  return cleaned || fallback;
}

function sanitizeChat(text) {
  return String(text || '')
    .trim()
    .slice(0, 240);
}

function clearRoomTimer(room) {
  if (room.timerHandle) {
    clearInterval(room.timerHandle);
    room.timerHandle = null;
  }
}

function initGameBoardState(room) {
  const [first] = sideKeysFor(room.gameType);
  room.board =
    room.gameType === 'xiangqi' ? XQ.createInitialBoard() : createBoard(BOARD_SIZE);
  room.moves = [];
  room.turn = first;
  room.winner = null;
  room.winLine = [];
  room.winReason = null;
  room.pendingUndo = null;
  room.rematchVotes.clear();
  room.captured = { r: [], b: [] };
  room.inCheck = null;
}

function serializeRoom(room) {
  const [first, second] = sideKeysFor(room.gameType);
  const serializePlayer = (p) => (p ? { id: p.id, name: p.name, score: p.score } : null);
  return {
    code: room.code,
    gameType: room.gameType,
    rule: room.rule,
    turnLimit: room.turnLimit,
    isPublic: room.isPublic,
    status: room.status, // 'waiting' | 'playing' | 'finished'
    turn: room.turn,
    timeLeft: room.timeLeft,
    board: room.board,
    moves: room.moves,
    winner: room.winner,
    winLine: room.winLine,
    winReason: room.winReason,
    captured: room.captured,
    inCheck: room.inCheck,
    players: {
      [first]: serializePlayer(room.players[first]),
      [second]: serializePlayer(room.players[second]),
    },
    rematchVotes: Array.from(room.rematchVotes),
    pendingUndo: room.pendingUndo,
  };
}

function broadcastPublicRooms() {
  const list = [];
  for (const room of rooms.values()) {
    const [first, second] = sideKeysFor(room.gameType);
    if (room.isPublic && room.status === 'waiting' && room.players[first] && !room.players[second]) {
      list.push({
        code: room.code,
        gameType: room.gameType,
        hostName: room.players[first].name,
        rule: room.rule,
        turnLimit: room.turnLimit,
        createdAt: room.createdAt,
      });
    }
  }
  list.sort((a, b) => b.createdAt - a.createdAt);
  io.emit('publicRooms', list.slice(0, 16));
}

function broadcastStats() {
  io.emit('serverStats', {
    online: io.engine.clientsCount,
    activeRooms: rooms.size,
  });
}

function startTurnTimer(room) {
  clearRoomTimer(room);
  if (!room.turnLimit || room.turnLimit <= 0 || room.status !== 'playing') {
    room.timeLeft = 0;
    return;
  }
  room.timeLeft = room.turnLimit;
  io.to(room.code).emit('timerTick', { timeLeft: room.timeLeft, turn: room.turn });

  room.timerHandle = setInterval(() => {
    if (room.status !== 'playing') {
      clearRoomTimer(room);
      return;
    }
    room.timeLeft -= 1;
    io.to(room.code).emit('timerTick', { timeLeft: room.timeLeft, turn: room.turn });

    if (room.timeLeft <= 0) {
      clearRoomTimer(room);
      const winnerSymbol = otherSide(room.gameType, room.turn);
      finishGame(room, winnerSymbol, [], 'timeout');
    }
  }, 1000);
}

function finishGame(room, winner, winLine, reason) {
  clearRoomTimer(room);
  room.status = 'finished';
  room.winner = winner;
  room.winLine = winLine || [];
  room.winReason = reason;
  room.pendingUndo = null;
  room.rematchVotes.clear();

  if (winner && winner !== 'DRAW' && room.players[winner]) {
    room.players[winner].score += 1;
  }

  io.to(room.code).emit('roomState', serializeRoom(room));
}

function removeFromQueue(socketId) {
  quickMatchQueue = quickMatchQueue.filter((item) => item.socketId !== socketId);
}

function leaveCurrentRoom(socket) {
  const code = socket.data.roomCode;
  if (!code) return;
  const room = rooms.get(code);
  socket.leave(code);
  socket.data.roomCode = null;
  socket.data.symbol = null;

  if (!room) return;

  const [first, second] = sideKeysFor(room.gameType);
  let leftSymbol = null;
  let leftName = 'Đối thủ';
  if (room.players[first] && room.players[first].id === socket.id) {
    leftSymbol = first;
    leftName = room.players[first].name;
    room.players[first] = null;
  } else if (room.players[second] && room.players[second].id === socket.id) {
    leftSymbol = second;
    leftName = room.players[second].name;
    room.players[second] = null;
  }

  if (!room.players[first] && !room.players[second]) {
    clearRoomTimer(room);
    rooms.delete(code);
    broadcastPublicRooms();
    broadcastStats();
    return;
  }

  if (room.status === 'playing' && leftSymbol) {
    const winnerSymbol = otherSide(room.gameType, leftSymbol);
    finishGame(room, winnerSymbol, [], 'disconnect');
  } else {
    clearRoomTimer(room);
    room.status = 'waiting';
    room.rematchVotes.clear();
    room.pendingUndo = null;
    if (!room.players[first] && room.players[second]) {
      room.players[first] = room.players[second];
      room.players[second] = null;
      const remainingSocket = io.sockets.sockets.get(room.players[first].id);
      if (remainingSocket) {
        remainingSocket.data.symbol = first;
        remainingSocket.emit('roleUpdated', { symbol: first });
      }
    }
    io.to(room.code).emit('roomState', serializeRoom(room));
  }

  io.to(room.code).emit('systemMessage', {
    text: `${leftName} đã rời phòng.`,
    ts: Date.now(),
  });
  broadcastPublicRooms();
  broadcastStats();
}

io.on('connection', (socket) => {
  broadcastStats();
  broadcastPublicRooms();

  socket.on('createRoom', (payload = {}, ack) => {
    leaveCurrentRoom(socket);
    removeFromQueue(socket.id);

    const gameType = payload.gameType === 'xiangqi' ? 'xiangqi' : 'caro';
    const [first, second] = sideKeysFor(gameType);
    const name = sanitizeName(payload.name, 'Người chơi 1');
    const rule = gameType === 'xiangqi' ? 'standard' : payload.rule === 'freestyle' ? 'freestyle' : 'block2';
    const allowedLimits = [0, 15, 30, 60, 120, 300];
    const defaultLimit = gameType === 'xiangqi' ? 60 : 30;
    const turnLimit = allowedLimits.includes(Number(payload.turnLimit))
      ? Number(payload.turnLimit)
      : defaultLimit;
    const isPublic = payload.isPublic !== false;

    const code = generateRoomCode();
    const room = {
      code,
      gameType,
      rule,
      turnLimit,
      isPublic,
      status: 'waiting',
      turn: first,
      timeLeft: turnLimit,
      board: null,
      moves: [],
      winner: null,
      winLine: [],
      winReason: null,
      captured: { r: [], b: [] },
      inCheck: null,
      players: {
        [first]: { id: socket.id, name, score: 0 },
        [second]: null,
      },
      rematchVotes: new Set(),
      pendingUndo: null,
      timerHandle: null,
      createdAt: Date.now(),
    };
    initGameBoardState(room);

    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;
    socket.data.symbol = first;

    if (typeof ack === 'function') {
      ack({ ok: true, code, symbol: first, gameType, room: serializeRoom(room) });
    }
    broadcastPublicRooms();
    broadcastStats();
  });

  socket.on('joinRoom', (payload = {}, ack) => {
    const code = String(payload.code || '')
      .trim()
      .toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Không tìm thấy phòng với mã này.' });
      return;
    }

    const [first, second] = sideKeysFor(room.gameType);
    if (room.players[first] && room.players[second]) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Phòng này đã đủ 2 người chơi.' });
      return;
    }

    leaveCurrentRoom(socket);
    removeFromQueue(socket.id);

    const name = sanitizeName(payload.name, 'Người chơi 2');
    const symbol = !room.players[first] ? first : second;
    room.players[symbol] = { id: socket.id, name, score: 0 };

    socket.join(code);
    socket.data.roomCode = code;
    socket.data.symbol = symbol;

    initGameBoardState(room);
    room.status = 'playing';

    if (typeof ack === 'function') {
      ack({ ok: true, code, symbol, gameType: room.gameType, room: serializeRoom(room) });
    }

    io.to(code).emit('roomState', serializeRoom(room));
    io.to(code).emit('systemMessage', {
      text: `${name} đã tham gia phòng. Trận đấu bắt đầu!`,
      ts: Date.now(),
    });
    startTurnTimer(room);
    broadcastPublicRooms();
    broadcastStats();
  });

  socket.on('quickMatch', (payload = {}, ack) => {
    leaveCurrentRoom(socket);
    removeFromQueue(socket.id);

    const gameType = payload.gameType === 'xiangqi' ? 'xiangqi' : 'caro';
    const name = sanitizeName(payload.name, 'Kỳ thủ');
    const rule = gameType === 'xiangqi' ? 'standard' : payload.rule === 'freestyle' ? 'freestyle' : 'block2';

    const matchIndex = quickMatchQueue.findIndex(
      (entry) =>
        entry.gameType === gameType &&
        entry.rule === rule &&
        io.sockets.sockets.has(entry.socketId)
    );

    if (matchIndex !== -1) {
      const opponent = quickMatchQueue.splice(matchIndex, 1)[0];
      const oppSocket = io.sockets.sockets.get(opponent.socketId);
      if (oppSocket) {
        const [first, second] = sideKeysFor(gameType);
        const turnLimit = gameType === 'xiangqi' ? 60 : 30;
        const code = generateRoomCode();
        const room = {
          code,
          gameType,
          rule,
          turnLimit,
          isPublic: false,
          status: 'playing',
          turn: first,
          timeLeft: turnLimit,
          board: null,
          moves: [],
          winner: null,
          winLine: [],
          winReason: null,
          captured: { r: [], b: [] },
          inCheck: null,
          players: {
            [first]: { id: oppSocket.id, name: opponent.name, score: 0 },
            [second]: { id: socket.id, name, score: 0 },
          },
          rematchVotes: new Set(),
          pendingUndo: null,
          timerHandle: null,
          createdAt: Date.now(),
        };
        initGameBoardState(room);

        rooms.set(code, room);
        oppSocket.join(code);
        oppSocket.data.roomCode = code;
        oppSocket.data.symbol = first;

        socket.join(code);
        socket.data.roomCode = code;
        socket.data.symbol = second;

        const state = serializeRoom(room);
        oppSocket.emit('quickMatchFound', { code, symbol: first, gameType, room: state });
        socket.emit('quickMatchFound', { code, symbol: second, gameType, room: state });
        const label1 = gameType === 'xiangqi' ? 'Đỏ' : 'X';
        const label2 = gameType === 'xiangqi' ? 'Đen' : 'O';
        io.to(code).emit('systemMessage', {
          text: `Đã ghép trận: ${opponent.name} (${label1}) vs ${name} (${label2}).`,
          ts: Date.now(),
        });
        startTurnTimer(room);
        broadcastStats();

        if (typeof ack === 'function') ack({ ok: true, matched: true });
        return;
      }
    }

    quickMatchQueue.push({ socketId: socket.id, name, gameType, rule, ts: Date.now() });
    if (typeof ack === 'function') ack({ ok: true, matched: false });
  });

  socket.on('cancelQuickMatch', () => {
    removeFromQueue(socket.id);
  });

  socket.on('makeMove', (payload = {}) => {
    const code = socket.data.roomCode;
    const symbol = socket.data.symbol;
    if (!code || !symbol) return;

    const room = rooms.get(code);
    if (!room || room.status !== 'playing') return;
    if (room.turn !== symbol) return;

    if (room.gameType === 'caro') {
      const { row, col } = payload;
      if (!Number.isInteger(row) || !Number.isInteger(col)) return;
      if (!inBounds(row, col, BOARD_SIZE)) return;
      if (room.board[row][col] !== null) return;

      room.board[row][col] = symbol;
      room.moves.push({ row, col, player: symbol });
      room.pendingUndo = null;

      const winCheck = checkWin(room.board, row, col, symbol, room.rule);
      if (winCheck.win) {
        finishGame(room, symbol, winCheck.line, 'five');
        return;
      }

      if (isBoardFull(room.board)) {
        finishGame(room, 'DRAW', [], 'draw');
        return;
      }

      room.turn = otherSide('caro', symbol);
      io.to(code).emit('roomState', serializeRoom(room));
      startTurnTimer(room);
      return;
    }

    // Xiangqi move
    const { fromRow, fromCol, toRow, toCol } = payload;
    if (
      !Number.isInteger(fromRow) ||
      !Number.isInteger(fromCol) ||
      !Number.isInteger(toRow) ||
      !Number.isInteger(toCol)
    ) {
      return;
    }
    if (!XQ.isValidMove(room.board, fromRow, fromCol, toRow, toCol, symbol)) return;

    const piece = room.board[fromRow][fromCol];
    const captured = room.board[toRow][toCol];
    room.board[toRow][toCol] = piece;
    room.board[fromRow][fromCol] = null;
    if (captured) {
      room.captured[symbol].push(captured);
    }

    room.moves.push({
      fromRow,
      fromCol,
      toRow,
      toCol,
      piece,
      captured,
      player: symbol,
      notation: XQ.formatMoveNotation(piece, fromRow, fromCol, toRow, toCol, captured),
    });
    room.pendingUndo = null;

    const nextColor = otherSide('xiangqi', symbol);
    const oppInCheck = XQ.isInCheck(room.board, nextColor);
    room.inCheck = oppInCheck ? nextColor : null;

    if (!XQ.hasAnyLegalMove(room.board, nextColor)) {
      finishGame(room, symbol, [], oppInCheck ? 'checkmate' : 'stalemate');
      return;
    }

    room.turn = nextColor;
    io.to(code).emit('roomState', serializeRoom(room));
    startTurnTimer(room);
  });

  socket.on('requestUndo', () => {
    const code = socket.data.roomCode;
    const symbol = socket.data.symbol;
    if (!code || !symbol) return;
    const room = rooms.get(code);
    if (!room || room.status !== 'playing' || room.moves.length === 0) return;

    const lastMove = room.moves[room.moves.length - 1];
    if (lastMove.player !== symbol) return;
    if (room.pendingUndo) return;

    room.pendingUndo = { from: symbol, name: room.players[symbol]?.name || symbol };
    io.to(code).emit('roomState', serializeRoom(room));
  });

  socket.on('respondUndo', ({ accept } = {}) => {
    const code = socket.data.roomCode;
    const symbol = socket.data.symbol;
    if (!code || !symbol) return;
    const room = rooms.get(code);
    if (!room || room.status !== 'playing' || !room.pendingUndo) return;
    if (room.pendingUndo.from === symbol) return;

    const requesterName = room.pendingUndo.name;
    room.pendingUndo = null;

    if (accept && room.moves.length > 0) {
      const popped = room.moves.pop();
      if (room.gameType === 'caro') {
        room.board[popped.row][popped.col] = null;
      } else {
        room.board[popped.fromRow][popped.fromCol] = popped.piece;
        room.board[popped.toRow][popped.toCol] = popped.captured || null;
        if (popped.captured) {
          room.captured[popped.player].pop();
        }
        room.inCheck = XQ.isInCheck(room.board, popped.player) ? popped.player : null;
      }
      room.turn = popped.player;
      io.to(code).emit('systemMessage', {
        text: `Đã chấp nhận cho ${requesterName} đi lại 1 nước.`,
        ts: Date.now(),
      });
      io.to(code).emit('roomState', serializeRoom(room));
      startTurnTimer(room);
    } else {
      io.to(code).emit('systemMessage', {
        text: `Yêu cầu đi lại của ${requesterName} bị từ chối.`,
        ts: Date.now(),
      });
      io.to(code).emit('roomState', serializeRoom(room));
    }
  });

  socket.on('surrender', () => {
    const code = socket.data.roomCode;
    const symbol = socket.data.symbol;
    if (!code || !symbol) return;
    const room = rooms.get(code);
    if (!room || room.status !== 'playing') return;

    const winnerSymbol = otherSide(room.gameType, symbol);
    finishGame(room, winnerSymbol, [], 'surrender');
  });

  socket.on('requestRematch', () => {
    const code = socket.data.roomCode;
    const symbol = socket.data.symbol;
    if (!code || !symbol) return;
    const room = rooms.get(code);
    if (!room || room.status !== 'finished') return;

    const [first, second] = sideKeysFor(room.gameType);
    if (!room.players[first] || !room.players[second]) return;

    room.rematchVotes.add(symbol);

    if (room.rematchVotes.size >= 2) {
      const prevFirst = room.players[first];
      const prevSecond = room.players[second];
      room.players[first] = prevSecond;
      room.players[second] = prevFirst;

      const sockFirst = io.sockets.sockets.get(room.players[first].id);
      const sockSecond = io.sockets.sockets.get(room.players[second].id);
      if (sockFirst) {
        sockFirst.data.symbol = first;
        sockFirst.emit('roleUpdated', { symbol: first });
      }
      if (sockSecond) {
        sockSecond.data.symbol = second;
        sockSecond.emit('roleUpdated', { symbol: second });
      }

      initGameBoardState(room);
      room.status = 'playing';

      const firstLabel = room.gameType === 'xiangqi' ? 'Đỏ' : 'X';
      io.to(code).emit('systemMessage', {
        text: `Ván mới bắt đầu! ${room.players[first].name} đi trước (${firstLabel}).`,
        ts: Date.now(),
      });
      io.to(code).emit('roomState', serializeRoom(room));
      startTurnTimer(room);
    } else {
      io.to(code).emit('roomState', serializeRoom(room));
    }
  });

  socket.on('chatMessage', ({ text } = {}) => {
    const code = socket.data.roomCode;
    const symbol = socket.data.symbol;
    if (!code || !symbol) return;
    const room = rooms.get(code);
    if (!room) return;

    const cleaned = sanitizeChat(text);
    if (!cleaned) return;

    const senderName = room.players[symbol]?.name || symbol;
    io.to(code).emit('chatMessage', {
      sender: senderName,
      symbol,
      text: cleaned,
      ts: Date.now(),
    });
  });

  socket.on('leaveRoom', () => {
    leaveCurrentRoom(socket);
  });

  socket.on('disconnect', () => {
    removeFromQueue(socket.id);
    leaveCurrentRoom(socket);
    broadcastStats();
  });
});

server.listen(PORT, () => {
  console.log(`Caro & Co Tuong Online server running at http://localhost:${PORT}`);
});
