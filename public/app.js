(function () {
  const { BOARD_SIZE, createBoard, toCoordLabel, checkWin, isBoardFull } = window.CaroLogic;
  const AI = window.CaroAI;
  const SFX = window.CaroAudio;

  // Star points (hoshi) on a 15x15 board
  const HOSHI_KEYS = new Set(['3,3', '3,11', '7,7', '11,3', '11,11']);

  // Socket.IO connection
  const socket = typeof io === 'function' ? io({ autoConnect: true }) : null;

  // App state
  const state = {
    mode: null, // 'online' | 'ai' | 'local'
    mySymbol: 'X',
    roomCode: null,
    rule: 'block2',
    aiDifficulty: 'medium',
    aiThinking: false,
    turnLimit: 0,
    timeLeft: 0,
    status: 'waiting', // 'waiting' | 'playing' | 'finished'
    turn: 'X',
    board: createBoard(BOARD_SIZE),
    moves: [],
    winner: null,
    winLine: [],
    winReason: null,
    players: {
      X: { name: 'Người chơi X', score: 0 },
      O: { name: 'Người chơi O', score: 0 },
    },
    rematchVotes: [],
    pendingUndo: null,
    quickMatching: false,
  };

  // DOM references
  const els = {
    brandHome: document.getElementById('brandHome'),
    connectionDot: document.getElementById('connectionDot'),
    connectionText: document.getElementById('connectionText'),
    onlineCountPill: document.getElementById('onlineCountPill'),
    btnRules: document.getElementById('btnRules'),
    btnSound: document.getElementById('btnSound'),
    soundLabel: document.getElementById('soundLabel'),
    rulesDialog: document.getElementById('rulesDialog'),
    btnCloseRules: document.getElementById('btnCloseRules'),

    lobbyView: document.getElementById('lobbyView'),
    arenaView: document.getElementById('arenaView'),

    playerNameInput: document.getElementById('playerNameInput'),
    quickRuleSelect: document.getElementById('quickRuleSelect'),
    btnQuickMatch: document.getElementById('btnQuickMatch'),
    quickMatchStatus: document.getElementById('quickMatchStatus'),
    btnCancelQuick: document.getElementById('btnCancelQuick'),

    joinRoomForm: document.getElementById('joinRoomForm'),
    joinCodeInput: document.getElementById('joinCodeInput'),
    joinError: document.getElementById('joinError'),

    createRuleSelect: document.getElementById('createRuleSelect'),
    createTimerSelect: document.getElementById('createTimerSelect'),
    createPublicCheck: document.getElementById('createPublicCheck'),
    btnCreateRoom: document.getElementById('btnCreateRoom'),

    publicRoomsList: document.getElementById('publicRoomsList'),
    publicRoomCount: document.getElementById('publicRoomCount'),

    aiDifficultySelect: document.getElementById('aiDifficultySelect'),
    aiRuleSelect: document.getElementById('aiRuleSelect'),
    aiSideSelect: document.getElementById('aiSideSelect'),
    btnStartAI: document.getElementById('btnStartAI'),

    localRuleSelect: document.getElementById('localRuleSelect'),
    btnStartLocal: document.getElementById('btnStartLocal'),

    cardPlayerX: document.getElementById('cardPlayerX'),
    cardPlayerO: document.getElementById('cardPlayerO'),
    namePlayerX: document.getElementById('namePlayerX'),
    namePlayerO: document.getElementById('namePlayerO'),
    rolePlayerX: document.getElementById('rolePlayerX'),
    rolePlayerO: document.getElementById('rolePlayerO'),
    scorePlayerX: document.getElementById('scorePlayerX'),
    scorePlayerO: document.getElementById('scorePlayerO'),
    turnStatusText: document.getElementById('turnStatusText'),
    turnTimerPill: document.getElementById('turnTimerPill'),

    undoBanner: document.getElementById('undoBanner'),
    undoBannerText: document.getElementById('undoBannerText'),
    btnAcceptUndo: document.getElementById('btnAcceptUndo'),
    btnDeclineUndo: document.getElementById('btnDeclineUndo'),

    resultBanner: document.getElementById('resultBanner'),
    resultTitle: document.getElementById('resultTitle'),
    resultSubtitle: document.getElementById('resultSubtitle'),
    btnRematchBanner: document.getElementById('btnRematchBanner'),
    btnLeaveBanner: document.getElementById('btnLeaveBanner'),

    coordTop: document.getElementById('coordTop'),
    coordLeft: document.getElementById('coordLeft'),
    caroBoard: document.getElementById('caroBoard'),

    modeBadgeLabel: document.getElementById('modeBadgeLabel'),
    arenaRuleTag: document.getElementById('arenaRuleTag'),
    roomCodeRow: document.getElementById('roomCodeRow'),
    arenaRoomCode: document.getElementById('arenaRoomCode'),
    btnCopyCode: document.getElementById('btnCopyCode'),
    btnCopyLink: document.getElementById('btnCopyLink'),
    waitingHint: document.getElementById('waitingHint'),

    btnUndo: document.getElementById('btnUndo'),
    btnSurrender: document.getElementById('btnSurrender'),
    btnNewMatch: document.getElementById('btnNewMatch'),
    btnBackLobby: document.getElementById('btnBackLobby'),

    tabChat: document.getElementById('tabChat'),
    tabHistory: document.getElementById('tabHistory'),
    moveCountBadge: document.getElementById('moveCountBadge'),
    chatPanel: document.getElementById('chatPanel'),
    chatMessages: document.getElementById('chatMessages'),
    quickPhrases: document.getElementById('quickPhrases'),
    chatForm: document.getElementById('chatForm'),
    chatInput: document.getElementById('chatInput'),
    historyPanel: document.getElementById('historyPanel'),
    historyList: document.getElementById('historyList'),

    toast: document.getElementById('toast'),
  };

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.add('hidden');
    }, 2600);
  }

  function getPlayerName() {
    const val = els.playerNameInput.value.trim();
    return val || 'Kỳ thủ';
  }

  function loadSavedName() {
    const saved = localStorage.getItem('caro_player_name');
    if (saved) {
      els.playerNameInput.value = saved;
    } else {
      els.playerNameInput.value = `Kỳ thủ ${Math.floor(100 + Math.random() * 900)}`;
    }
  }

  // Build static board DOM once
  const cellNodes = [];
  function initBoardDOM() {
    els.coordTop.innerHTML = '';
    els.coordLeft.innerHTML = '';
    els.caroBoard.innerHTML = '';

    for (let i = 0; i < BOARD_SIZE; i++) {
      const colSpan = document.createElement('span');
      colSpan.textContent = String.fromCharCode(65 + i);
      els.coordTop.appendChild(colSpan);

      const rowSpan = document.createElement('span');
      rowSpan.textContent = String(BOARD_SIZE - i);
      els.coordLeft.appendChild(rowSpan);
    }

    for (let r = 0; r < BOARD_SIZE; r++) {
      cellNodes[r] = [];
      for (let c = 0; c < BOARD_SIZE; c++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cell';
        if (HOSHI_KEYS.has(`${r},${c}`)) btn.classList.add('hoshi');
        btn.dataset.row = r;
        btn.dataset.col = c;
        btn.setAttribute('aria-label', `Ô ${toCoordLabel(r, c)}`);
        btn.addEventListener('click', () => handleCellClick(r, c));
        els.caroBoard.appendChild(btn);
        cellNodes[r][c] = btn;
      }
    }
  }

  function createStoneSVG(symbol) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 36 36');
    svg.setAttribute('class', 'stone');
    svg.setAttribute('aria-hidden', 'true');

    if (symbol === 'X') {
      const line1 = document.createElementNS(ns, 'line');
      line1.setAttribute('x1', '8');
      line1.setAttribute('y1', '8');
      line1.setAttribute('x2', '28');
      line1.setAttribute('y2', '28');
      line1.setAttribute('stroke', '#e03c2f');
      line1.setAttribute('stroke-width', '4.4');
      line1.setAttribute('stroke-linecap', 'round');

      const line2 = document.createElementNS(ns, 'line');
      line2.setAttribute('x1', '28');
      line2.setAttribute('y1', '8');
      line2.setAttribute('x2', '8');
      line2.setAttribute('y2', '28');
      line2.setAttribute('stroke', '#e03c2f');
      line2.setAttribute('stroke-width', '4.4');
      line2.setAttribute('stroke-linecap', 'round');

      svg.appendChild(line1);
      svg.appendChild(line2);
    } else {
      const circle = document.createElementNS(ns, 'circle');
      circle.setAttribute('cx', '18');
      circle.setAttribute('cy', '18');
      circle.setAttribute('r', '10.5');
      circle.setAttribute('fill', 'none');
      circle.setAttribute('stroke', '#1d6fe2');
      circle.setAttribute('stroke-width', '4.2');
      svg.appendChild(circle);
    }
    return svg;
  }

  function canLocalUserMove() {
    if (state.status !== 'playing') return false;
    if (state.mode === 'online') {
      return state.turn === state.mySymbol;
    }
    if (state.mode === 'ai') {
      return state.turn === state.mySymbol && !state.aiThinking;
    }
    if (state.mode === 'local') {
      return true;
    }
    return false;
  }

  function renderBoard() {
    const winSet = new Set(state.winLine.map(([r, c]) => `${r},${c}`));
    const lastMove = state.moves.length > 0 ? state.moves[state.moves.length - 1] : null;
    const playableNow = canLocalUserMove();
    const hoverClass = state.turn === 'X' ? 'hover-x' : 'hover-o';

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const cell = cellNodes[r][c];
        const val = state.board[r][c];
        const prevVal = cell.dataset.piece || '';

        if (val !== prevVal) {
          cell.innerHTML = '';
          if (val) {
            cell.appendChild(createStoneSVG(val));
          }
          cell.dataset.piece = val || '';
        }

        cell.classList.toggle('last-move', Boolean(lastMove && lastMove.row === r && lastMove.col === c));
        cell.classList.toggle('win-cell', winSet.has(`${r},${c}`));

        const isPlayable = playableNow && val === null;
        cell.classList.toggle('playable', isPlayable);
        cell.classList.toggle('disabled', !isPlayable);
        cell.classList.toggle('hover-x', isPlayable && hoverClass === 'hover-x');
        cell.classList.toggle('hover-o', isPlayable && hoverClass === 'hover-o');
      }
    }
  }

  function renderHUD() {
    const pX = state.players.X;
    const pO = state.players.O;

    els.namePlayerX.textContent = pX ? pX.name : 'Đang chờ...';
    els.namePlayerO.textContent = pO ? pO.name : 'Đang chờ đối thủ...';
    els.scorePlayerX.textContent = pX ? pX.score : 0;
    els.scorePlayerO.textContent = pO ? pO.score : 0;

    if (state.mode === 'online') {
      els.rolePlayerX.textContent = state.mySymbol === 'X' ? 'Bạn (Đi trước)' : 'Đối thủ';
      els.rolePlayerO.textContent = state.mySymbol === 'O' ? 'Bạn (Đi sau)' : 'Đối thủ';
    } else if (state.mode === 'ai') {
      els.rolePlayerX.textContent = state.mySymbol === 'X' ? 'Bạn' : `AI (${difficultyLabel(state.aiDifficulty)})`;
      els.rolePlayerO.textContent = state.mySymbol === 'O' ? 'Bạn' : `AI (${difficultyLabel(state.aiDifficulty)})`;
    } else {
      els.rolePlayerX.textContent = 'Đi trước';
      els.rolePlayerO.textContent = 'Đi sau';
    }

    els.cardPlayerX.classList.toggle('active-turn', state.status === 'playing' && state.turn === 'X');
    els.cardPlayerO.classList.toggle('active-turn', state.status === 'playing' && state.turn === 'O');

    if (state.status === 'waiting') {
      els.turnStatusText.textContent = 'Chờ đối thủ vào phòng';
    } else if (state.status === 'finished') {
      els.turnStatusText.textContent = 'Ván đấu kết thúc';
    } else if (state.mode === 'ai' && state.aiThinking) {
      els.turnStatusText.textContent = 'AI đang suy nghĩ...';
    } else if (state.mode === 'online' || state.mode === 'ai') {
      els.turnStatusText.textContent = state.turn === state.mySymbol ? 'Lượt của bạn' : 'Lượt đối thủ';
    } else {
      els.turnStatusText.textContent = `Lượt quân ${state.turn}`;
    }

    // Timer display
    if (state.mode === 'online' && state.turnLimit > 0 && state.status === 'playing') {
      els.turnTimerPill.classList.remove('hidden');
      els.turnTimerPill.textContent = `${state.timeLeft}s`;
      els.turnTimerPill.classList.toggle('warning', state.timeLeft <= 7);
    } else {
      els.turnTimerPill.classList.add('hidden');
    }

    // Room / Mode sidebar header
    els.arenaRuleTag.textContent = state.rule === 'block2' ? 'Chặn 2 đầu' : 'Tự do';
    if (state.mode === 'online') {
      els.modeBadgeLabel.textContent = 'PHÒNG ONLINE';
      els.roomCodeRow.classList.remove('hidden');
      els.arenaRoomCode.textContent = state.roomCode || '------';
      els.waitingHint.classList.toggle('hidden', state.status !== 'waiting');
    } else if (state.mode === 'ai') {
      els.modeBadgeLabel.textContent = `ĐẤU VỚI AI • ${difficultyLabel(state.aiDifficulty).toUpperCase()}`;
      els.roomCodeRow.classList.add('hidden');
      els.waitingHint.classList.add('hidden');
    } else {
      els.modeBadgeLabel.textContent = '2 NGƯỜI TẠI CHỖ';
      els.roomCodeRow.classList.add('hidden');
      els.waitingHint.classList.add('hidden');
    }

    // Undo Banner (Online)
    if (state.mode === 'online' && state.pendingUndo && state.pendingUndo.from !== state.mySymbol) {
      els.undoBannerText.textContent = `${state.pendingUndo.name} xin đi lại 1 nước.`;
      els.undoBanner.classList.remove('hidden');
    } else {
      els.undoBanner.classList.add('hidden');
    }

    // Result Banner
    if (state.status === 'finished') {
      els.resultBanner.classList.remove('hidden');
      if (state.winner === 'DRAW') {
        els.resultTitle.textContent = 'Hòa cờ!';
        els.resultSubtitle.textContent = 'Bàn cờ đã kín nước đi.';
      } else {
        const winPlayer = state.players[state.winner];
        const winName = winPlayer ? winPlayer.name : `Quân ${state.winner}`;
        els.resultTitle.textContent = `${winName} (${state.winner}) chiến thắng!`;
        els.resultSubtitle.textContent = reasonText(state.winReason);
      }

      if (state.mode === 'online') {
        const hasBoth = Boolean(state.players.X && state.players.O);
        const iVoted = state.rematchVotes.includes(state.mySymbol);
        els.btnRematchBanner.disabled = !hasBoth || iVoted;
        els.btnRematchBanner.textContent = !hasBoth
          ? 'Đối thủ đã rời'
          : iVoted
            ? `Chờ đối thủ (${state.rematchVotes.length}/2)`
            : state.rematchVotes.length === 1
              ? 'Đồng ý chơi lại (1/2)'
              : 'Chơi lại';
      } else {
        els.btnRematchBanner.disabled = false;
        els.btnRematchBanner.textContent = 'Chơi ván mới';
      }
    } else {
      els.resultBanner.classList.add('hidden');
    }

    // Sidebar action buttons state
    const lastMove = state.moves[state.moves.length - 1];
    if (state.mode === 'online') {
      const canAskUndo =
        state.status === 'playing' &&
        Boolean(lastMove) &&
        lastMove.player === state.mySymbol &&
        !state.pendingUndo;
      els.btnUndo.disabled = !canAskUndo;
      els.btnUndo.textContent = state.pendingUndo ? 'Đang chờ...' : 'Xin đi lại';
      els.btnSurrender.disabled = state.status !== 'playing';
      els.btnNewMatch.disabled = state.status !== 'finished' || !state.players.X || !state.players.O;
      els.btnNewMatch.textContent = state.rematchVotes.includes(state.mySymbol) ? 'Đã gửi...' : 'Chơi lại';
    } else {
      els.btnUndo.disabled = state.moves.length === 0 || state.status !== 'playing' || state.aiThinking;
      els.btnUndo.textContent = 'Đi lại';
      els.btnSurrender.disabled = state.status !== 'playing';
      els.btnNewMatch.disabled = false;
      els.btnNewMatch.textContent = 'Ván mới';
    }

    renderHistory();
  }

  function renderHistory() {
    els.moveCountBadge.textContent = String(state.moves.length);
    if (state.moves.length === 0) {
      els.historyList.innerHTML = '<div class="empty-state" style="grid-column:1/-1">Chưa có nước đi nào.</div>';
      return;
    }
    const frag = document.createDocumentFragment();
    state.moves.forEach((m, idx) => {
      const div = document.createElement('div');
      div.className = 'history-item mono';
      div.innerHTML = `<span class="muted">#${idx + 1}</span><span class="sym-${m.player}">${m.player}</span><span>${toCoordLabel(m.row, m.col)}</span>`;
      frag.appendChild(div);
    });
    els.historyList.innerHTML = '';
    els.historyList.appendChild(frag);
    els.historyPanel.scrollTop = els.historyPanel.scrollHeight;
  }

  function difficultyLabel(diff) {
    if (diff === 'easy') return 'Dễ';
    if (diff === 'hard') return 'Khó';
    return 'Trung bình';
  }

  function reasonText(reason) {
    switch (reason) {
      case 'five':
        return 'Đạt đủ 5 quân liên tiếp hợp lệ.';
      case 'timeout':
        return 'Đối thủ hết thời gian suy nghĩ.';
      case 'surrender':
        return 'Đối thủ đã đầu hàng.';
      case 'disconnect':
        return 'Đối thủ đã thoát khỏi phòng.';
      case 'draw':
        return 'Bàn cờ đã đầy.';
      default:
        return '';
    }
  }

  function appendChatMessage({ sender, symbol, text, system }) {
    const div = document.createElement('div');
    if (system) {
      div.className = 'chat-msg system';
      div.textContent = text;
    } else {
      div.className = 'chat-msg';
      const senderSpan = document.createElement('span');
      senderSpan.className = `chat-sender sym-${symbol}`;
      senderSpan.textContent = `${sender}:`;
      const bodySpan = document.createElement('span');
      bodySpan.textContent = text;
      div.appendChild(senderSpan);
      div.appendChild(bodySpan);
    }
    els.chatMessages.appendChild(div);
    els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  }

  function switchToArena(mode) {
    state.mode = mode;
    els.lobbyView.classList.add('hidden');
    els.arenaView.classList.remove('hidden');

    // Toggle chat availability
    const isOnline = mode === 'online';
    els.chatInput.disabled = !isOnline;
    els.chatInput.placeholder = isOnline
      ? 'Nhắn tin với đối thủ...'
      : 'Trò chuyện chỉ khả dụng ở chế độ Online';
    els.quickPhrases.classList.toggle('hidden', !isOnline);

    if (!isOnline) {
      setActiveTab('history');
    } else {
      setActiveTab('chat');
    }
  }

  function switchToLobby() {
    if (state.mode === 'online' && socket && state.roomCode) {
      socket.emit('leaveRoom');
    }
    state.mode = null;
    state.roomCode = null;
    state.aiThinking = false;
    els.arenaView.classList.add('hidden');
    els.lobbyView.classList.remove('hidden');

    // Clean ?room= param from URL
    if (window.location.search.includes('room=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    }
  }

  function setActiveTab(tab) {
    const isChat = tab === 'chat';
    els.tabChat.classList.toggle('active', isChat);
    els.tabChat.setAttribute('aria-selected', String(isChat));
    els.tabHistory.classList.toggle('active', !isChat);
    els.tabHistory.setAttribute('aria-selected', String(!isChat));
    els.chatPanel.classList.toggle('hidden', !isChat);
    els.historyPanel.classList.toggle('hidden', isChat);
  }

  // ===== MOVE HANDLING =====
  function handleCellClick(row, col) {
    if (!canLocalUserMove()) return;
    if (state.board[row][col] !== null) return;

    if (state.mode === 'online') {
      socket.emit('makeMove', { row, col });
      return;
    }

    // Local or AI move
    applyOfflineMove(row, col, state.turn);

    if (state.mode === 'ai' && state.status === 'playing' && state.turn !== state.mySymbol) {
      triggerAIMove();
    }
  }

  function applyOfflineMove(row, col, symbol) {
    state.board[row][col] = symbol;
    state.moves.push({ row, col, player: symbol });
    SFX.playStone(symbol === 'X');

    const res = checkWin(state.board, row, col, symbol, state.rule);
    if (res.win) {
      state.status = 'finished';
      state.winner = symbol;
      state.winLine = res.line;
      state.winReason = 'five';
      state.players[symbol].score += 1;
      if (state.mode === 'ai' && symbol !== state.mySymbol) {
        SFX.playLose();
      } else {
        SFX.playWin();
      }
      renderBoard();
      renderHUD();
      return;
    }

    if (isBoardFull(state.board)) {
      state.status = 'finished';
      state.winner = 'DRAW';
      state.winLine = [];
      state.winReason = 'draw';
      renderBoard();
      renderHUD();
      return;
    }

    state.turn = symbol === 'X' ? 'O' : 'X';
    renderBoard();
    renderHUD();
  }

  function triggerAIMove() {
    state.aiThinking = true;
    renderBoard();
    renderHUD();

    const aiSymbol = state.mySymbol === 'X' ? 'O' : 'X';
    setTimeout(() => {
      if (state.mode !== 'ai' || state.status !== 'playing') {
        state.aiThinking = false;
        return;
      }
      const move = AI.computeBestMove(state.board, aiSymbol, state.aiDifficulty, state.rule);
      state.aiThinking = false;
      if (move) {
        applyOfflineMove(move.row, move.col, aiSymbol);
      }
    }, 240);
  }

  function startAIGame() {
    const name = getPlayerName();
    state.rule = els.aiRuleSelect.value;
    state.aiDifficulty = els.aiDifficultySelect.value;
    state.mySymbol = els.aiSideSelect.value;
    state.players = {
      X: { name: state.mySymbol === 'X' ? name : 'Máy (AI)', score: 0 },
      O: { name: state.mySymbol === 'O' ? name : 'Máy (AI)', score: 0 },
    };
    resetOfflineBoard();
    els.chatMessages.innerHTML = '';
    switchToArena('ai');
    renderBoard();
    renderHUD();

    if (state.mySymbol === 'O') {
      triggerAIMove();
    }
  }

  function startLocalGame() {
    state.rule = els.localRuleSelect.value;
    state.mySymbol = 'X';
    state.players = {
      X: { name: 'Người chơi X', score: 0 },
      O: { name: 'Người chơi O', score: 0 },
    };
    resetOfflineBoard();
    els.chatMessages.innerHTML = '';
    switchToArena('local');
    renderBoard();
    renderHUD();
  }

  function resetOfflineBoard() {
    state.board = createBoard(BOARD_SIZE);
    state.moves = [];
    state.turn = 'X';
    state.status = 'playing';
    state.winner = null;
    state.winLine = [];
    state.winReason = null;
    state.aiThinking = false;
  }

  // ===== ONLINE SYNC =====
  function applyServerRoomState(room, isInitial = false) {
    const prevMoveCount = state.moves.length;
    const prevStatus = state.status;

    state.roomCode = room.code;
    state.rule = room.rule;
    state.turnLimit = room.turnLimit;
    state.timeLeft = room.timeLeft;
    state.status = room.status;
    state.turn = room.turn;
    state.board = room.board;
    state.moves = room.moves;
    state.winner = room.winner;
    state.winLine = room.winLine || [];
    state.winReason = room.winReason;
    state.players = room.players;
    state.rematchVotes = room.rematchVotes || [];
    state.pendingUndo = room.pendingUndo || null;

    if (!isInitial) {
      if (state.moves.length > prevMoveCount) {
        const last = state.moves[state.moves.length - 1];
        SFX.playStone(last.player === 'X');
      }
      if (prevStatus !== 'finished' && state.status === 'finished') {
        if (state.winner === state.mySymbol) SFX.playWin();
        else if (state.winner && state.winner !== 'DRAW') SFX.playLose();
      }
    }

    renderBoard();
    renderHUD();
  }

  function renderPublicRooms(list) {
    els.publicRoomCount.textContent = `${list.length} phòng`;
    if (!list || list.length === 0) {
      els.publicRoomsList.innerHTML =
        '<div class="empty-state">Chưa có phòng công khai nào. Hãy tạo phòng mới để mời đối thủ!</div>';
      return;
    }
    const frag = document.createDocumentFragment();
    list.forEach((r) => {
      const row = document.createElement('div');
      row.className = 'room-row';
      const ruleText = r.rule === 'block2' ? 'Chặn 2 đầu' : 'Tự do';
      const timeText = r.turnLimit > 0 ? `${r.turnLimit}s/lượt` : 'Không giới hạn';
      row.innerHTML = `
        <div class="room-row-info">
          <span class="room-row-title">${escapeHtml(r.hostName)} <span class="mono muted">#${r.code}</span></span>
          <span class="room-row-meta">${ruleText} · ${timeText}</span>
        </div>
        <button type="button" class="btn btn-primary btn-sm">Vào ngay</button>
      `;
      row.querySelector('button').addEventListener('click', () => joinRoomByCode(r.code));
      frag.appendChild(row);
    });
    els.publicRoomsList.innerHTML = '';
    els.publicRoomsList.appendChild(frag);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function joinRoomByCode(code) {
    if (!socket || !socket.connected) {
      showToast('Chưa kết nối được tới máy chủ Online.');
      return;
    }
    els.joinError.classList.add('hidden');
    socket.emit('joinRoom', { code, name: getPlayerName() }, (res) => {
      if (!res || !res.ok) {
        els.joinError.textContent = res?.error || 'Không thể vào phòng.';
        els.joinError.classList.remove('hidden');
        return;
      }
      state.mySymbol = res.symbol;
      els.chatMessages.innerHTML = '';
      switchToArena('online');
      applyServerRoomState(res.room, true);
      updateUrlRoomParam(res.code);
    });
  }

  function updateUrlRoomParam(code) {
    const url = new URL(window.location.href);
    url.searchParams.set('room', code);
    window.history.replaceState({}, '', url.toString());
  }

  // ===== SOCKET EVENTS =====
  if (socket) {
    socket.on('connect', () => {
      els.connectionDot.className = 'status-dot online';
      els.connectionText.textContent = 'Đã kết nối';

      // Auto-join if URL has ?room=CODE
      const params = new URLSearchParams(window.location.search);
      const urlRoom = params.get('room');
      if (urlRoom && !state.mode) {
        joinRoomByCode(urlRoom);
      }
    });

    socket.on('disconnect', () => {
      els.connectionDot.className = 'status-dot offline';
      els.connectionText.textContent = 'Mất kết nối';
    });

    socket.on('serverStats', ({ online }) => {
      els.onlineCountPill.textContent = `${online} người trực tuyến`;
    });

    socket.on('publicRooms', (list) => {
      renderPublicRooms(list);
    });

    socket.on('roomState', (room) => {
      if (state.mode === 'online') {
        applyServerRoomState(room, false);
      }
    });

    socket.on('roleUpdated', ({ symbol }) => {
      state.mySymbol = symbol;
      renderHUD();
    });

    socket.on('timerTick', ({ timeLeft }) => {
      if (state.mode === 'online') {
        state.timeLeft = timeLeft;
        els.turnTimerPill.textContent = `${timeLeft}s`;
        els.turnTimerPill.classList.toggle('warning', timeLeft <= 7);
      }
    });

    socket.on('quickMatchFound', ({ code, symbol, room }) => {
      state.quickMatching = false;
      els.quickMatchStatus.classList.add('hidden');
      els.btnQuickMatch.disabled = false;
      state.mySymbol = symbol;
      els.chatMessages.innerHTML = '';
      switchToArena('online');
      applyServerRoomState(room, true);
      updateUrlRoomParam(code);
      showToast('Đã tìm thấy đối thủ! Trận đấu bắt đầu.');
    });

    socket.on('chatMessage', (msg) => {
      appendChatMessage(msg);
      if (msg.symbol !== state.mySymbol) {
        SFX.playChat();
      }
    });

    socket.on('systemMessage', ({ text }) => {
      appendChatMessage({ system: true, text });
    });
  }

  // ===== UI EVENT LISTENERS =====
  els.playerNameInput.addEventListener('input', () => {
    localStorage.setItem('caro_player_name', els.playerNameInput.value.trim());
  });

  els.brandHome.addEventListener('click', () => {
    if (state.mode) switchToLobby();
  });

  els.btnRules.addEventListener('click', () => {
    if (typeof els.rulesDialog.showModal === 'function') {
      els.rulesDialog.showModal();
    }
  });

  els.btnCloseRules.addEventListener('click', () => {
    els.rulesDialog.close();
  });

  els.rulesDialog.addEventListener('click', (e) => {
    if (e.target === els.rulesDialog) els.rulesDialog.close();
  });

  els.btnSound.addEventListener('click', () => {
    const nextMuted = !SFX.isMuted();
    SFX.setMuted(nextMuted);
    els.btnSound.setAttribute('aria-pressed', String(nextMuted));
    els.soundLabel.textContent = nextMuted ? 'Âm thanh: Tắt' : 'Âm thanh: Bật';
  });

  els.btnCreateRoom.addEventListener('click', () => {
    if (!socket || !socket.connected) {
      showToast('Chưa kết nối được tới máy chủ Online.');
      return;
    }
    socket.emit(
      'createRoom',
      {
        name: getPlayerName(),
        rule: els.createRuleSelect.value,
        turnLimit: Number(els.createTimerSelect.value),
        isPublic: els.createPublicCheck.checked,
      },
      (res) => {
        if (!res || !res.ok) {
          showToast('Không thể tạo phòng.');
          return;
        }
        state.mySymbol = res.symbol;
        els.chatMessages.innerHTML = '';
        switchToArena('online');
        applyServerRoomState(res.room, true);
        updateUrlRoomParam(res.code);
        appendChatMessage({
          system: true,
          text: `Đã tạo phòng ${res.code}. Gửi mã hoặc link mời cho bạn bè để bắt đầu.`,
        });
      }
    );
  });

  els.joinRoomForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = els.joinCodeInput.value.trim().toUpperCase();
    if (code.length < 4) {
      els.joinError.textContent = 'Vui lòng nhập mã phòng hợp lệ.';
      els.joinError.classList.remove('hidden');
      return;
    }
    joinRoomByCode(code);
  });

  els.btnQuickMatch.addEventListener('click', () => {
    if (!socket || !socket.connected) {
      showToast('Chưa kết nối được tới máy chủ Online.');
      return;
    }
    state.quickMatching = true;
    els.btnQuickMatch.disabled = true;
    els.quickMatchStatus.classList.remove('hidden');
    socket.emit('quickMatch', {
      name: getPlayerName(),
      rule: els.quickRuleSelect.value,
    });
  });

  els.btnCancelQuick.addEventListener('click', () => {
    state.quickMatching = false;
    els.btnQuickMatch.disabled = false;
    els.quickMatchStatus.classList.add('hidden');
    if (socket) socket.emit('cancelQuickMatch');
  });

  els.btnStartAI.addEventListener('click', startAIGame);
  els.btnStartLocal.addEventListener('click', startLocalGame);

  // Arena controls
  els.btnCopyCode.addEventListener('click', () => {
    if (!state.roomCode) return;
    navigator.clipboard.writeText(state.roomCode).then(() => {
      showToast(`Đã sao chép mã phòng: ${state.roomCode}`);
    });
  });

  els.btnCopyLink.addEventListener('click', () => {
    if (!state.roomCode) return;
    const url = `${window.location.origin}/?room=${state.roomCode}`;
    navigator.clipboard.writeText(url).then(() => {
      showToast('Đã sao chép link mời vào bộ nhớ tạm!');
    });
  });

  els.btnUndo.addEventListener('click', () => {
    if (state.mode === 'online') {
      socket.emit('requestUndo');
      showToast('Đã gửi yêu cầu đi lại cho đối thủ.');
      return;
    }

    if (state.status !== 'playing' || state.moves.length === 0 || state.aiThinking) return;

    if (state.mode === 'ai') {
      // Undo both AI move and player's previous move
      const steps = state.moves.length >= 2 ? 2 : 1;
      for (let i = 0; i < steps; i++) {
        const last = state.moves.pop();
        if (last) state.board[last.row][last.col] = null;
      }
      state.turn = state.mySymbol;
    } else {
      const last = state.moves.pop();
      if (last) {
        state.board[last.row][last.col] = null;
        state.turn = last.player;
      }
    }
    renderBoard();
    renderHUD();
  });

  els.btnAcceptUndo.addEventListener('click', () => {
    socket.emit('respondUndo', { accept: true });
  });

  els.btnDeclineUndo.addEventListener('click', () => {
    socket.emit('respondUndo', { accept: false });
  });

  els.btnSurrender.addEventListener('click', () => {
    if (state.status !== 'playing') return;
    if (state.mode === 'online') {
      socket.emit('surrender');
    } else {
      const loser = state.mode === 'ai' ? state.mySymbol : state.turn;
      const winner = loser === 'X' ? 'O' : 'X';
      state.status = 'finished';
      state.winner = winner;
      state.winReason = 'surrender';
      state.players[winner].score += 1;
      SFX.playLose();
      renderBoard();
      renderHUD();
    }
  });

  function triggerNewMatch() {
    if (state.mode === 'online') {
      socket.emit('requestRematch');
      return;
    }
    resetOfflineBoard();
    renderBoard();
    renderHUD();
    if (state.mode === 'ai' && state.mySymbol === 'O') {
      triggerAIMove();
    }
  }

  els.btnNewMatch.addEventListener('click', triggerNewMatch);
  els.btnRematchBanner.addEventListener('click', triggerNewMatch);
  els.btnBackLobby.addEventListener('click', switchToLobby);
  els.btnLeaveBanner.addEventListener('click', switchToLobby);

  els.tabChat.addEventListener('click', () => setActiveTab('chat'));
  els.tabHistory.addEventListener('click', () => setActiveTab('history'));

  els.chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (state.mode !== 'online' || !socket) return;
    const text = els.chatInput.value.trim();
    if (!text) return;
    socket.emit('chatMessage', { text });
    els.chatInput.value = '';
  });

  els.quickPhrases.addEventListener('click', (e) => {
    const btn = e.target.closest('.phrase-chip');
    if (!btn || state.mode !== 'online' || !socket) return;
    socket.emit('chatMessage', { text: btn.dataset.text });
  });

  // Initialize
  loadSavedName();
  initBoardDOM();
})();
