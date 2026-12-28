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

function serializeRoom(room) {
  return {
    code: room.code,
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
    players: {
      X: room.players.X
        ? { id: room.players.X.id, name: room.players.X.name, score: room.players.X.score }
        : null,
      O: room.players.O
        ? { id: room.players.O.id, name: room.players.O.name, score: room.players.O.score }
        : null,
    },
    rematchVotes: Array.from(room.rematchVotes),
    pendingUndo: room.pendingUndo,
  };
}

function broadcastPublicRooms() {
  const list = [];
  for (const room of rooms.values()) {
    if (room.isPublic && room.status === 'waiting' && room.players.X && !room.players.O) {
      list.push({
        code: room.code,
        hostName: room.players.X.name,
        rule: room.rule,
        turnLimit: room.turnLimit,
        createdAt: room.createdAt,
      });
    }
  }
  list.sort((a, b) => b.createdAt - a.createdAt);
  io.emit('publicRooms', list.slice(0, 12));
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
      const winnerSymbol = room.turn === 'X' ? 'O' : 'X';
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

  if (winner === 'X' && room.players.X) {
    room.players.X.score += 1;
  } else if (winner === 'O' && room.players.O) {
    room.players.O.score += 1;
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

  let leftSymbol = null;
  let leftName = 'Đối thủ';
  if (room.players.X && room.players.X.id === socket.id) {
    leftSymbol = 'X';
    leftName = room.players.X.name;
    room.players.X = null;
  } else if (room.players.O && room.players.O.id === socket.id) {
    leftSymbol = 'O';
    leftName = room.players.O.name;
    room.players.O = null;
  }

  // If no players remain, delete the room
  if (!room.players.X && !room.players.O) {
    clearRoomTimer(room);
    rooms.delete(code);
    broadcastPublicRooms();
    broadcastStats();
    return;
  }

  // If the game was playing, the remaining player wins by disconnect
  if (room.status === 'playing' && leftSymbol) {
    const winnerSymbol = leftSymbol === 'X' ? 'O' : 'X';
    finishGame(room, winnerSymbol, [], 'disconnect');
  } else {
    clearRoomTimer(room);
    room.status = 'waiting';
    room.rematchVotes.clear();
    room.pendingUndo = null;
    // Promote O to X if X left while waiting
    if (!room.players.X && room.players.O) {
      room.players.X = room.players.O;
      room.players.O = null;
      const remainingSocket = io.sockets.sockets.get(room.players.X.id);
      if (remainingSocket) {
        remainingSocket.data.symbol = 'X';
        remainingSocket.emit('roleUpdated', { symbol: 'X' });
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
  socket.emit('publicRooms', []);
  broadcastPublicRooms();

  socket.on('createRoom', (payload = {}, ack) => {
    leaveCurrentRoom(socket);
    removeFromQueue(socket.id);

    const name = sanitizeName(payload.name, 'Người chơi 1');
    const rule = payload.rule === 'freestyle' ? 'freestyle' : 'block2';
    const allowedLimits = [0, 15, 30, 60];
    const turnLimit = allowedLimits.includes(Number(payload.turnLimit))
      ? Number(payload.turnLimit)
      : 30;
    const isPublic = payload.isPublic !== false;

    const code = generateRoomCode();
    const room = {
      code,
      rule,
      turnLimit,
      isPublic,
      status: 'waiting',
      turn: 'X',
      timeLeft: turnLimit,
      board: createBoard(BOARD_SIZE),
      moves: [],
      winner: null,
      winLine: [],
      winReason: null,
      players: {
        X: { id: socket.id, name, score: 0 },
        O: null,
      },
      rematchVotes: new Set(),
      pendingUndo: null,
      timerHandle: null,
      createdAt: Date.now(),
    };

    rooms.set(code, room);
    socket.join(code);
    socket.data.roomCode = code;
    socket.data.symbol = 'X';

    if (typeof ack === 'function') {
      ack({ ok: true, code, symbol: 'X', room: serializeRoom(room) });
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
    if (room.players.X && room.players.O) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Phòng này đã đủ 2 người chơi.' });
      return;
    }

    leaveCurrentRoom(socket);
    removeFromQueue(socket.id);

    const name = sanitizeName(payload.name, 'Người chơi 2');
    const symbol = !room.players.X ? 'X' : 'O';
    room.players[symbol] = { id: socket.id, name, score: 0 };

    socket.join(code);
    socket.data.roomCode = code;
    socket.data.symbol = symbol;

    // Reset board if joining after a finished/abandoned match
    room.board = createBoard(BOARD_SIZE);
    room.moves = [];
    room.turn = 'X';
    room.winner = null;
    room.winLine = [];
    room.winReason = null;
    room.pendingUndo = null;
    room.rematchVotes.clear();
    room.status = 'playing';

    if (typeof ack === 'function') {
      ack({ ok: true, code, symbol, room: serializeRoom(room) });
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

    const name = sanitizeName(payload.name, 'Kỳ thủ');
    const rule = payload.rule === 'freestyle' ? 'freestyle' : 'block2';

    // Find an opponent waiting with the same rule
    const matchIndex = quickMatchQueue.findIndex(
      (entry) => entry.rule === rule && io.sockets.sockets.has(entry.socketId)
    );

    if (matchIndex !== -1) {
      const opponent = quickMatchQueue.splice(matchIndex, 1)[0];
      const oppSocket = io.sockets.sockets.get(opponent.socketId);
      if (oppSocket) {
        const code = generateRoomCode();
        const room = {
          code,
          rule,
          turnLimit: 30,
          isPublic: false,
          status: 'playing',
          turn: 'X',
          timeLeft: 30,
          board: createBoard(BOARD_SIZE),
          moves: [],
          winner: null,
          winLine: [],
          winReason: null,
          players: {
            X: { id: oppSocket.id, name: opponent.name, score: 0 },
            O: { id: socket.id, name, score: 0 },
          },
          rematchVotes: new Set(),
          pendingUndo: null,
          timerHandle: null,
          createdAt: Date.now(),
        };

        rooms.set(code, room);
        oppSocket.join(code);
        oppSocket.data.roomCode = code;
        oppSocket.data.symbol = 'X';

        socket.join(code);
        socket.data.roomCode = code;
        socket.data.symbol = 'O';

        const state = serializeRoom(room);
        oppSocket.emit('quickMatchFound', { code, symbol: 'X', room: state });
        socket.emit('quickMatchFound', { code, symbol: 'O', room: state });
        io.to(code).emit('systemMessage', {
          text: `Đã ghép trận: ${opponent.name} (X) vs ${name} (O).`,
          ts: Date.now(),
        });
        startTurnTimer(room);
        broadcastStats();

        if (typeof ack === 'function') ack({ ok: true, matched: true });
        return;
      }
    }

    quickMatchQueue.push({ socketId: socket.id, name, rule, ts: Date.now() });
    if (typeof ack === 'function') ack({ ok: true, matched: false });
  });

  socket.on('cancelQuickMatch', () => {
    removeFromQueue(socket.id);
  });

  socket.on('makeMove', ({ row, col } = {}) => {
    const code = socket.data.roomCode;
    const symbol = socket.data.symbol;
    if (!code || !symbol) return;

    const room = rooms.get(code);
    if (!room || room.status !== 'playing') return;
    if (room.turn !== symbol) return;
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

    room.turn = symbol === 'X' ? 'O' : 'X';
    io.to(code).emit('roomState', serializeRoom(room));
    startTurnTimer(room);
  });

  socket.on('requestUndo', () => {
    const code = socket.data.roomCode;
    const symbol = socket.data.symbol;
    if (!code || !symbol) return;
    const room = rooms.get(code);
    if (!room || room.status !== 'playing' || room.moves.length === 0) return;

    // Only allow requesting undo if you made the last move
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
    if (room.pendingUndo.from === symbol) return; // Only opponent can respond

    const requesterName = room.pendingUndo.name;
    room.pendingUndo = null;

    if (accept && room.moves.length > 0) {
      const popped = room.moves.pop();
      room.board[popped.row][popped.col] = null;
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

    const winnerSymbol = symbol === 'X' ? 'O' : 'X';
    finishGame(room, winnerSymbol, [], 'surrender');
  });

  socket.on('requestRematch', () => {
    const code = socket.data.roomCode;
    const symbol = socket.data.symbol;
    if (!code || !symbol) return;
    const room = rooms.get(code);
    if (!room || room.status !== 'finished') return;
    if (!room.players.X || !room.players.O) return;

    room.rematchVotes.add(symbol);

    if (room.rematchVotes.size >= 2) {
      // Swap X and O so the other player goes first
      const prevX = room.players.X;
      const prevO = room.players.O;
      room.players.X = prevO;
      room.players.O = prevX;

      const sockX = io.sockets.sockets.get(room.players.X.id);
      const sockO = io.sockets.sockets.get(room.players.O.id);
      if (sockX) {
        sockX.data.symbol = 'X';
        sockX.emit('roleUpdated', { symbol: 'X' });
      }
      if (sockO) {
        sockO.data.symbol = 'O';
        sockO.emit('roleUpdated', { symbol: 'O' });
      }

      room.board = createBoard(BOARD_SIZE);
      room.moves = [];
      room.turn = 'X';
      room.winner = null;
      room.winLine = [];
      room.winReason = null;
      room.pendingUndo = null;
      room.rematchVotes.clear();
      room.status = 'playing';

      io.to(code).emit('systemMessage', {
        text: `Ván mới bắt đầu! ${room.players.X.name} đi trước (X).`,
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
  console.log(`Caro Online server running at http://localhost:${PORT}`);
});
