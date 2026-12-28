(function () {
  const { BOARD_SIZE, createBoard, toCoordLabel, checkWin, isBoardFull } = window.CaroLogic;
  const XQ = window.XiangqiLogic;
  const CaroAI = window.CaroAI;
  const XiangqiAI = window.XiangqiAI;
  const SFX = window.CaroAudio;

  const HOSHI_KEYS = new Set(['3,3', '3,11', '7,7', '11,3', '11,11']);
  const socket = typeof io === 'function' ? io({ autoConnect: true }) : null;

  const state = {
    lobbyGame: 'caro', // 'caro' | 'xiangqi'
    gameType: 'caro', // active arena gameType
    mode: null, // 'online' | 'ai' | 'local'
    mySymbol: 'X',
    roomCode: null,
    rule: 'block2',
    aiDifficulty: 'medium',
    aiThinking: false,
    turnLimit: 0,
    timeLeft: 0,
    status: 'waiting',
    turn: 'X',
    board: createBoard(BOARD_SIZE),
    moves: [],
    winner: null,
    winLine: [],
    winReason: null,
    captured: { r: [], b: [] },
    inCheck: null,
    xqSelected: null, // [r, c]
    xqLegalTargets: [], // [[r, c], ...]
    xqAiPicked: null, // [r, c] highlighted briefly before AI slides
    xqAnimating: false,
    players: {
      X: { name: 'Người chơi X', score: 0 },
      O: { name: 'Người chơi O', score: 0 },
    },
    rematchVotes: [],
    pendingUndo: null,
    quickMatching: false,
  };

  function sideKeys(gt = state.gameType) {
    return gt === 'xiangqi' ? ['r', 'b'] : ['X', 'O'];
  }

  function sideLabel(sym, gt = state.gameType) {
    if (gt === 'xiangqi') return sym === 'r' ? 'Đỏ' : 'Đen';
    return sym;
  }

  // DOM references
  const els = {
    brandHome: document.getElementById('brandHome'),
    switchCaro: document.getElementById('switchCaro'),
    switchXiangqi: document.getElementById('switchXiangqi'),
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
    lobbyHeadline: document.getElementById('lobbyHeadline'),
    lobbySubhead: document.getElementById('lobbySubhead'),
    onlinePanelTitle: document.getElementById('onlinePanelTitle'),
    quickMatchDesc: document.getElementById('quickMatchDesc'),
    createRoomTitle: document.getElementById('createRoomTitle'),
    createRuleGroup: document.getElementById('createRuleGroup'),
    aiRuleGroup: document.getElementById('aiRuleGroup'),
    localRuleGroup: document.getElementById('localRuleGroup'),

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

    cardPlayer1: document.getElementById('cardPlayer1'),
    cardPlayer2: document.getElementById('cardPlayer2'),
    badgePlayer1: document.getElementById('badgePlayer1'),
    badgePlayer2: document.getElementById('badgePlayer2'),
    namePlayer1: document.getElementById('namePlayer1'),
    namePlayer2: document.getElementById('namePlayer2'),
    rolePlayer1: document.getElementById('rolePlayer1'),
    rolePlayer2: document.getElementById('rolePlayer2'),
    scorePlayer1: document.getElementById('scorePlayer1'),
    scorePlayer2: document.getElementById('scorePlayer2'),
    turnStatusText: document.getElementById('turnStatusText'),
    checkBadge: document.getElementById('checkBadge'),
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

    caroStage: document.getElementById('caroStage'),
    coordTop: document.getElementById('coordTop'),
    coordLeft: document.getElementById('coordLeft'),
    caroBoard: document.getElementById('caroBoard'),

    xiangqiStage: document.getElementById('xiangqiStage'),
    xqBoardInner: document.getElementById('xqBoardInner'),
    xqSvgGrid: document.getElementById('xqSvgGrid'),
    xqGrid: document.getElementById('xqGrid'),
    capturedByRed: document.getElementById('capturedByRed'),
    capturedByBlack: document.getElementById('capturedByBlack'),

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

  // ===== LOBBY GAME SWITCHER =====
  function setLobbyGame(gt) {
    state.lobbyGame = gt;
    const isXQ = gt === 'xiangqi';

    els.switchCaro.classList.toggle('active', !isXQ);
    els.switchXiangqi.classList.toggle('active', isXQ);

    if (isXQ) {
      els.lobbyHeadline.textContent = 'Đấu Cờ Tướng trực tuyến chuẩn luật với bạn bè hoặc cùng AI';
      els.lobbySubhead.textContent =
        'Đầy đủ luật cản chân Mã, cản mắt Tượng, Pháo có ngòi, lộ mặt Tướng — tạo phòng gửi link chơi ngay.';
      els.onlinePanelTitle.textContent = 'Chơi Cờ Tướng Trực Tuyến';
      els.quickMatchDesc.textContent = 'Tự động tìm kỳ thủ Cờ Tướng đang chờ.';
      els.createRoomTitle.textContent = 'Tạo phòng Cờ Tướng mới';
      els.quickRuleSelect.classList.add('hidden');
      els.createRuleGroup.classList.add('hidden');
      els.aiRuleGroup.classList.add('hidden');
      els.localRuleGroup.classList.add('hidden');
      els.createTimerSelect.value = '60';
      els.aiSideSelect.options[0].text = 'Quân Đỏ — 帥 (Đi trước)';
      els.aiSideSelect.options[1].text = 'Quân Đen — 將 (Đi sau)';
    } else {
      els.lobbyHeadline.textContent = 'Đấu Cờ Caro 15×15 trực tuyến với bạn bè hoặc thử sức cùng AI';
      els.lobbySubhead.textContent =
        'Tạo phòng gửi link trong 1 giây, ghép trận ngẫu nhiên, hỗ trợ luật chặn 2 đầu chuẩn Việt Nam.';
      els.onlinePanelTitle.textContent = 'Chơi Cờ Caro Trực Tuyến';
      els.quickMatchDesc.textContent = 'Tự động tìm đối thủ đang chờ theo luật bạn chọn.';
      els.createRoomTitle.textContent = 'Tạo phòng Cờ Caro mới';
      els.quickRuleSelect.classList.remove('hidden');
      els.createRuleGroup.classList.remove('hidden');
      els.aiRuleGroup.classList.remove('hidden');
      els.localRuleGroup.classList.remove('hidden');
      els.createTimerSelect.value = '30';
      els.aiSideSelect.options[0].text = 'Quân X (Đi trước)';
      els.aiSideSelect.options[1].text = 'Quân O (Đi sau)';
    }
  }

  // ===== CARO BOARD DOM =====
  const caroCellNodes = [];
  function initCaroBoardDOM() {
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
      caroCellNodes[r] = [];
      for (let c = 0; c < BOARD_SIZE; c++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'cell';
        if (HOSHI_KEYS.has(`${r},${c}`)) btn.classList.add('hoshi');
        btn.setAttribute('aria-label', `Ô ${toCoordLabel(r, c)}`);
        btn.addEventListener('click', () => handleCaroCellClick(r, c));
        els.caroBoard.appendChild(btn);
        caroCellNodes[r][c] = btn;
      }
    }
  }

  // ===== XIANGQI BOARD SVG & DOM =====
  const xqCellNodes = [];
  function initXiangqiBoardDOM() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = els.xqSvgGrid;
    svg.innerHTML = '';

    const line = (x1, y1, x2, y2, width = 2.2) => {
      const l = document.createElementNS(ns, 'line');
      l.setAttribute('x1', x1);
      l.setAttribute('y1', y1);
      l.setAttribute('x2', x2);
      l.setAttribute('y2', y2);
      l.setAttribute('stroke', '#5c3c1e');
      l.setAttribute('stroke-width', width);
      svg.appendChild(l);
    };

    // Outer double border around intersections (50..850, 50..950)
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', '38');
    rect.setAttribute('y', '38');
    rect.setAttribute('width', '824');
    rect.setAttribute('height', '924');
    rect.setAttribute('fill', 'none');
    rect.setAttribute('stroke', '#5c3c1e');
    rect.setAttribute('stroke-width', '3.5');
    svg.appendChild(rect);

    // Horizontal lines (10 rows: y = 50 + r*100)
    for (let r = 0; r < 10; r++) {
      line(50, 50 + r * 100, 850, 50 + r * 100);
    }

    // Vertical lines (9 cols: x = 50 + c*100), interrupted by river for cols 1..7
    for (let c = 0; c < 9; c++) {
      const x = 50 + c * 100;
      if (c === 0 || c === 8) {
        line(x, 50, x, 950);
      } else {
        line(x, 50, x, 450);
        line(x, 550, x, 950);
      }
    }

    // Palace diagonals (top: rows 0..2, cols 3..5; bottom: rows 7..9, cols 3..5)
    line(350, 50, 550, 250);
    line(550, 50, 350, 250);
    line(350, 750, 550, 950);
    line(550, 750, 350, 950);

    // River labels: 楚河 / 漢界
    const makeText = (txt, x, y) => {
      const t = document.createElementNS(ns, 'text');
      t.setAttribute('x', x);
      t.setAttribute('y', y);
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('dominant-baseline', 'central');
      t.setAttribute('fill', '#6e4722');
      t.setAttribute('font-size', '44');
      t.setAttribute('font-family', "'Noto Serif TC', serif");
      t.setAttribute('font-weight', '700');
      t.setAttribute('opacity', '0.75');
      t.textContent = txt;
      svg.appendChild(t);
    };
    makeText('楚  河', 240, 500);
    makeText('漢  界', 660, 500);

    // Cannon & Pawn position crosshairs
    const markers = [
      [2, 1], [2, 7], [7, 1], [7, 7],
      [3, 0], [3, 2], [3, 4], [3, 6], [3, 8],
      [6, 0], [6, 2], [6, 4], [6, 6], [6, 8],
    ];
    markers.forEach(([r, c]) => {
      const cx = 50 + c * 100;
      const cy = 50 + r * 100;
      const d = 8;
      const len = 14;
      const drawCorner = (sx, sy) => {
        const p = document.createElementNS(ns, 'path');
        p.setAttribute(
          'd',
          `M ${cx + sx * (d + len)} ${cy + sy * d} L ${cx + sx * d} ${cy + sy * d} L ${cx + sx * d} ${cy + sy * (d + len)}`
        );
        p.setAttribute('fill', 'none');
        p.setAttribute('stroke', '#5c3c1e');
        p.setAttribute('stroke-width', '2');
        svg.appendChild(p);
      };
      if (c > 0) {
        drawCorner(-1, -1);
        drawCorner(-1, 1);
      }
      if (c < 8) {
        drawCorner(1, -1);
        drawCorner(1, 1);
      }
    });

    // Interactive 9x10 grid cells
    els.xqGrid.innerHTML = '';
    for (let vr = 0; vr < XQ.ROWS; vr++) {
      xqCellNodes[vr] = [];
      for (let vc = 0; vc < XQ.COLS; vc++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'xq-cell';
        btn.addEventListener('click', () => {
          const [br, bc] = viewToBoardCoord(vr, vc);
          handleXiangqiCellClick(br, bc);
        });
        els.xqGrid.appendChild(btn);
        xqCellNodes[vr][vc] = btn;
      }
    }
  }

  function isXiangqiFlipped() {
    return (
      state.gameType === 'xiangqi' &&
      (state.mode === 'online' || state.mode === 'ai') &&
      state.mySymbol === 'b'
    );
  }

  function viewToBoardCoord(vr, vc) {
    return isXiangqiFlipped() ? [XQ.ROWS - 1 - vr, XQ.COLS - 1 - vc] : [vr, vc];
  }

  function boardToViewCoord(br, bc) {
    return isXiangqiFlipped() ? [XQ.ROWS - 1 - br, XQ.COLS - 1 - bc] : [br, bc];
  }

  function animateXiangqiSlide(piece, fromRow, fromCol, toRow, toCol, durationMs, onDone) {
    if (!els.xqBoardInner || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onDone();
      return;
    }

    const [fvr, fvc] = boardToViewCoord(fromRow, fromCol);
    const [tvr, tvc] = boardToViewCoord(toRow, toCol);
    const cellW = els.xqBoardInner.clientWidth / XQ.COLS;
    const cellH = els.xqBoardInner.clientHeight / XQ.ROWS;
    if (!cellW || !cellH) {
      onDone();
      return;
    }

    // Hide source piece while flying
    const srcCell = xqCellNodes[fvr]?.[fvc];
    const srcPieceEl = srcCell ? srcCell.querySelector('.xq-piece') : null;
    if (srcPieceEl) srcPieceEl.style.visibility = 'hidden';

    const info = XQ.PIECE_LABELS[piece];
    const colorCls = piece[0] === 'r' ? 'red' : 'black';
    const flyer = document.createElement('div');
    flyer.className = 'xq-moving-piece';
    flyer.style.width = `${cellW}px`;
    flyer.style.height = `${cellH}px`;
    flyer.style.left = '0';
    flyer.style.top = '0';
    flyer.style.transitionDuration = `${durationMs}ms`;
    flyer.style.transform = `translate3d(${fvc * cellW}px, ${fvr * cellH}px, 0)`;
    flyer.innerHTML = `<div class="xq-piece ${colorCls}"><span class="xq-piece-han">${info.han}</span><span class="xq-piece-vi">${info.vi}</span></div>`;

    els.xqBoardInner.appendChild(flyer);
    // Force layout flush before transitioning
    flyer.getBoundingClientRect();
    flyer.style.transform = `translate3d(${tvc * cellW}px, ${tvr * cellH}px, 0)`;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      flyer.remove();
      onDone();
    };
    flyer.addEventListener('transitionend', finish, { once: true });
    setTimeout(finish, durationMs + 60);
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
    if (state.status !== 'playing' || state.xqAnimating) return false;
    if (state.mode === 'online') return state.turn === state.mySymbol;
    if (state.mode === 'ai') return state.turn === state.mySymbol && !state.aiThinking;
    if (state.mode === 'local') return true;
    return false;
  }

  function renderBoard() {
    if (state.gameType === 'xiangqi') {
      renderXiangqiBoard();
    } else {
      renderCaroBoard();
    }
  }

  function renderCaroBoard() {
    const winSet = new Set(state.winLine.map(([r, c]) => `${r},${c}`));
    const lastMove = state.moves.length > 0 ? state.moves[state.moves.length - 1] : null;
    const playableNow = canLocalUserMove();
    const hoverClass = state.turn === 'X' ? 'hover-x' : 'hover-o';

    for (let r = 0; r < BOARD_SIZE; r++) {
      for (let c = 0; c < BOARD_SIZE; c++) {
        const cell = caroCellNodes[r][c];
        const val = state.board[r][c];
        const prevVal = cell.dataset.piece || '';

        if (val !== prevVal) {
          cell.innerHTML = '';
          if (val) cell.appendChild(createStoneSVG(val));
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

  function renderXiangqiBoard() {
    const lastMove = state.moves.length > 0 ? state.moves[state.moves.length - 1] : null;
    const legalSet = new Set(state.xqLegalTargets.map(([r, c]) => `${r},${c}`));
    const selKey = state.xqSelected ? `${state.xqSelected[0]},${state.xqSelected[1]}` : null;
    const pickedKey = state.xqAiPicked ? `${state.xqAiPicked[0]},${state.xqAiPicked[1]}` : null;

    for (let vr = 0; vr < XQ.ROWS; vr++) {
      for (let vc = 0; vc < XQ.COLS; vc++) {
        const [r, c] = viewToBoardCoord(vr, vc);
        const cell = xqCellNodes[vr][vc];
        const piece = state.board[r][c];
        const key = `${r},${c}`;

        cell.innerHTML = '';
        if (piece) {
          const info = XQ.PIECE_LABELS[piece];
          const colorCls = piece[0] === 'r' ? 'red' : 'black';
          const disc = document.createElement('div');
          disc.className = `xq-piece ${colorCls}`;
          disc.innerHTML = `<span class="xq-piece-han">${info.han}</span><span class="xq-piece-vi">${info.vi}</span>`;
          cell.appendChild(disc);
        }

        const isLegal = legalSet.has(key);
        cell.classList.toggle('selected', selKey === key);
        cell.classList.toggle('ai-picked', pickedKey === key);
        cell.classList.toggle('legal-move', isLegal && !piece);
        cell.classList.toggle('legal-capture', isLegal && Boolean(piece));
        cell.classList.toggle(
          'last-from',
          Boolean(lastMove && lastMove.fromRow === r && lastMove.fromCol === c)
        );
        cell.classList.toggle(
          'last-to',
          Boolean(lastMove && lastMove.toRow === r && lastMove.toCol === c)
        );
        cell.classList.toggle(
          'in-check',
          Boolean(state.inCheck && piece === state.inCheck + 'K')
        );
      }
    }

    // Render captured pieces
    const renderCap = (container, list) => {
      container.innerHTML = '';
      if (!list || list.length === 0) {
        container.innerHTML = '<span class="muted small">—</span>';
        return;
      }
      list.forEach((p) => {
        const info = XQ.PIECE_LABELS[p];
        const chip = document.createElement('span');
        chip.className = `captured-chip ${p[0] === 'r' ? 'red' : 'black'}`;
        chip.title = info.vi;
        chip.textContent = info.han;
        container.appendChild(chip);
      });
    };
    renderCap(els.capturedByRed, state.captured.r);
    renderCap(els.capturedByBlack, state.captured.b);
  }

  function renderHUD() {
    const [first, second] = sideKeys();
    const isXQ = state.gameType === 'xiangqi';
    const p1 = state.players[first];
    const p2 = state.players[second];

    els.badgePlayer1.textContent = isXQ ? '帥' : 'X';
    els.badgePlayer2.textContent = isXQ ? '將' : 'O';
    els.badgePlayer1.className = `piece-badge ${isXQ ? 'piece-xq-red' : 'piece-x'}`;
    els.badgePlayer2.className = `piece-badge ${isXQ ? 'piece-xq-black' : 'piece-o'}`;

    els.namePlayer1.textContent = p1 ? p1.name : 'Đang chờ...';
    els.namePlayer2.textContent = p2 ? p2.name : 'Đang chờ đối thủ...';
    els.scorePlayer1.textContent = p1 ? p1.score : 0;
    els.scorePlayer2.textContent = p2 ? p2.score : 0;

    if (state.mode === 'online') {
      els.rolePlayer1.textContent = state.mySymbol === first ? 'Bạn (Đi trước)' : 'Đối thủ';
      els.rolePlayer2.textContent = state.mySymbol === second ? 'Bạn (Đi sau)' : 'Đối thủ';
    } else if (state.mode === 'ai') {
      els.rolePlayer1.textContent =
        state.mySymbol === first ? 'Bạn' : `AI (${difficultyLabel(state.aiDifficulty)})`;
      els.rolePlayer2.textContent =
        state.mySymbol === second ? 'Bạn' : `AI (${difficultyLabel(state.aiDifficulty)})`;
    } else {
      els.rolePlayer1.textContent = isXQ ? 'Quân Đỏ (Đi trước)' : 'Đi trước';
      els.rolePlayer2.textContent = isXQ ? 'Quân Đen (Đi sau)' : 'Đi sau';
    }

    els.cardPlayer1.classList.toggle('active-turn', state.status === 'playing' && state.turn === first);
    els.cardPlayer2.classList.toggle('active-turn', state.status === 'playing' && state.turn === second);

    if (state.status === 'waiting') {
      els.turnStatusText.textContent = 'Chờ đối thủ vào phòng';
    } else if (state.status === 'finished') {
      els.turnStatusText.textContent = 'Ván đấu kết thúc';
    } else if (state.mode === 'ai' && state.aiThinking) {
      els.turnStatusText.textContent = 'AI đang suy nghĩ...';
    } else if (state.mode === 'online' || state.mode === 'ai') {
      els.turnStatusText.textContent = state.turn === state.mySymbol ? 'Lượt của bạn' : 'Lượt đối thủ';
    } else {
      els.turnStatusText.textContent = `Lượt bên ${sideLabel(state.turn)}`;
    }

    // Check warning badge (Xiangqi)
    els.checkBadge.classList.toggle(
      'hidden',
      !(isXQ && state.status === 'playing' && state.inCheck)
    );

    // Timer display
    if (state.mode === 'online' && state.turnLimit > 0 && state.status === 'playing') {
      els.turnTimerPill.classList.remove('hidden');
      els.turnTimerPill.textContent = `${state.timeLeft}s`;
      els.turnTimerPill.classList.toggle('warning', state.timeLeft <= 10);
    } else {
      els.turnTimerPill.classList.add('hidden');
    }

    // Sidebar header
    const gameTitle = isXQ ? 'CỜ TƯỚNG' : 'CỜ CARO';
    els.arenaRuleTag.textContent = isXQ
      ? 'Luật chuẩn'
      : state.rule === 'block2'
        ? 'Chặn 2 đầu'
        : 'Tự do';

    if (state.mode === 'online') {
      els.modeBadgeLabel.textContent = `${gameTitle} • ONLINE`;
      els.roomCodeRow.classList.remove('hidden');
      els.arenaRoomCode.textContent = state.roomCode || '------';
      els.waitingHint.classList.toggle('hidden', state.status !== 'waiting');
    } else if (state.mode === 'ai') {
      els.modeBadgeLabel.textContent = `${gameTitle} • AI ${difficultyLabel(state.aiDifficulty).toUpperCase()}`;
      els.roomCodeRow.classList.add('hidden');
      els.waitingHint.classList.add('hidden');
    } else {
      els.modeBadgeLabel.textContent = `${gameTitle} • 2 NGƯỜI`;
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
        const winName = winPlayer ? winPlayer.name : `Bên ${sideLabel(state.winner)}`;
        els.resultTitle.textContent = `${winName} (${sideLabel(state.winner)}) chiến thắng!`;
        els.resultSubtitle.textContent = reasonText(state.winReason);
      }

      if (state.mode === 'online') {
        const hasBoth = Boolean(state.players[first] && state.players[second]);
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

    // Sidebar action buttons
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
      els.btnNewMatch.disabled = state.status !== 'finished' || !p1 || !p2;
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
    const isXQ = state.gameType === 'xiangqi';
    els.historyList.classList.toggle('single-col', isXQ);

    if (state.moves.length === 0) {
      els.historyList.innerHTML =
        '<div class="empty-state" style="grid-column:1/-1">Chưa có nước đi nào.</div>';
      return;
    }

    const frag = document.createDocumentFragment();
    state.moves.forEach((m, idx) => {
      const div = document.createElement('div');
      div.className = 'history-item mono';
      if (isXQ) {
        const text =
          m.notation ||
          XQ.formatMoveNotation(m.piece, m.fromRow, m.fromCol, m.toRow, m.toCol, m.captured);
        div.innerHTML = `<span class="muted">#${idx + 1}</span><span class="sym-${m.player}">${sideLabel(m.player, 'xiangqi')}</span><span>${text}</span>`;
      } else {
        div.innerHTML = `<span class="muted">#${idx + 1}</span><span class="sym-${m.player}">${m.player}</span><span>${toCoordLabel(m.row, m.col)}</span>`;
      }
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
      case 'checkmate':
        return 'Chiếu bí Tướng đối phương!';
      case 'stalemate':
        return 'Đối phương hết nước đi hợp lệ.';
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

  function switchToArena(mode, gameType) {
    state.mode = mode;
    state.gameType = gameType;
    state.xqSelected = null;
    state.xqLegalTargets = [];

    els.lobbyView.classList.add('hidden');
    els.arenaView.classList.remove('hidden');

    const isXQ = gameType === 'xiangqi';
    els.caroStage.classList.toggle('hidden', isXQ);
    els.xiangqiStage.classList.toggle('hidden', !isXQ);

    const isOnline = mode === 'online';
    els.chatInput.disabled = !isOnline;
    els.chatInput.placeholder = isOnline
      ? 'Nhắn tin với đối thủ...'
      : 'Trò chuyện chỉ khả dụng ở chế độ Online';
    els.quickPhrases.classList.toggle('hidden', !isOnline);

    setActiveTab(isOnline ? 'chat' : 'history');
  }

  function switchToLobby() {
    if (state.mode === 'online' && socket && state.roomCode) {
      socket.emit('leaveRoom');
    }
    state.mode = null;
    state.roomCode = null;
    state.aiThinking = false;
    state.xqSelected = null;
    state.xqLegalTargets = [];
    state.xqAiPicked = null;
    state.xqAnimating = false;
    els.arenaView.classList.add('hidden');
    els.lobbyView.classList.remove('hidden');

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

  // ===== CARO MOVE HANDLING =====
  function handleCaroCellClick(row, col) {
    if (state.gameType !== 'caro') return;
    if (!canLocalUserMove()) return;
    if (state.board[row][col] !== null) return;

    if (state.mode === 'online') {
      socket.emit('makeMove', { row, col });
      return;
    }

    applyOfflineCaroMove(row, col, state.turn);
    if (state.mode === 'ai' && state.status === 'playing' && state.turn !== state.mySymbol) {
      triggerAIMove();
    }
  }

  function applyOfflineCaroMove(row, col, symbol) {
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
      if (state.mode === 'ai' && symbol !== state.mySymbol) SFX.playLose();
      else SFX.playWin();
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

  // ===== XIANGQI MOVE HANDLING =====
  function handleXiangqiCellClick(r, c) {
    if (state.gameType !== 'xiangqi') return;
    if (!canLocalUserMove()) return;

    const clickedPiece = state.board[r][c];
    const activeColor = state.turn;

    // Select own piece
    if (clickedPiece && clickedPiece[0] === activeColor) {
      if (state.xqSelected && state.xqSelected[0] === r && state.xqSelected[1] === c) {
        state.xqSelected = null;
        state.xqLegalTargets = [];
      } else {
        state.xqSelected = [r, c];
        state.xqLegalTargets = XQ.getLegalMoves(state.board, r, c);
      }
      renderXiangqiBoard();
      return;
    }

    // Attempt to move selected piece to (r, c)
    if (state.xqSelected) {
      const [fr, fc] = state.xqSelected;
      const isLegal = state.xqLegalTargets.some(([tr, tc]) => tr === r && tc === c);
      if (!isLegal) {
        state.xqSelected = null;
        state.xqLegalTargets = [];
        renderXiangqiBoard();
        return;
      }

      state.xqSelected = null;
      state.xqLegalTargets = [];

      if (state.mode === 'online') {
        socket.emit('makeMove', { fromRow: fr, fromCol: fc, toRow: r, toCol: c });
        renderXiangqiBoard();
        return;
      }

      applyOfflineXiangqiMove(fr, fc, r, c, activeColor);
      if (state.mode === 'ai' && state.status === 'playing' && state.turn !== state.mySymbol) {
        triggerAIMove();
      }
    }
  }

  function applyOfflineXiangqiMove(fromRow, fromCol, toRow, toCol, color) {
    const piece = state.board[fromRow][fromCol];
    const captured = state.board[toRow][toCol];
    state.board[toRow][toCol] = piece;
    state.board[fromRow][fromCol] = null;
    if (captured) {
      state.captured[color].push(captured);
    }

    state.moves.push({
      fromRow,
      fromCol,
      toRow,
      toCol,
      piece,
      captured,
      player: color,
      notation: XQ.formatMoveNotation(piece, fromRow, fromCol, toRow, toCol, captured),
    });

    const nextColor = XQ.opponentOf(color);
    const oppInCheck = XQ.isInCheck(state.board, nextColor);
    state.inCheck = oppInCheck ? nextColor : null;

    if (!XQ.hasAnyLegalMove(state.board, nextColor)) {
      state.status = 'finished';
      state.winner = color;
      state.winReason = oppInCheck ? 'checkmate' : 'stalemate';
      state.players[color].score += 1;
      if (state.mode === 'ai' && color !== state.mySymbol) SFX.playLose();
      else SFX.playWin();
      renderBoard();
      renderHUD();
      return;
    }

    if (oppInCheck) SFX.playCheck();
    else if (captured) SFX.playCapture();
    else SFX.playStone(color === 'r');

    state.turn = nextColor;
    renderBoard();
    renderHUD();
  }

  // ===== AI MOVE =====
  function triggerAIMove() {
    state.aiThinking = true;
    renderBoard();
    renderHUD();

    const [first, second] = sideKeys();
    const aiSymbol = state.mySymbol === first ? second : first;
    const thinkDelay = state.gameType === 'xiangqi' ? 600 : 260;

    setTimeout(() => {
      if (state.mode !== 'ai' || state.status !== 'playing') {
        state.aiThinking = false;
        return;
      }
      if (state.gameType === 'xiangqi') {
        const move = XiangqiAI.computeBestMove(state.board, aiSymbol, state.aiDifficulty);
        if (!move) {
          state.aiThinking = false;
          renderHUD();
          return;
        }
        // Step 1: Highlight the piece AI is about to move so the player's eye catches it
        state.xqAiPicked = [move.fromRow, move.fromCol];
        state.xqAnimating = true;
        renderXiangqiBoard();

        setTimeout(() => {
          if (state.mode !== 'ai' || state.status !== 'playing') {
            state.xqAiPicked = null;
            state.xqAnimating = false;
            state.aiThinking = false;
            return;
          }
          // Step 2: Smoothly glide the piece from origin to destination
          const piece = state.board[move.fromRow][move.fromCol];
          state.xqAiPicked = null;
          animateXiangqiSlide(piece, move.fromRow, move.fromCol, move.toRow, move.toCol, 420, () => {
            state.xqAnimating = false;
            state.aiThinking = false;
            if (state.mode === 'ai' && state.status === 'playing') {
              applyOfflineXiangqiMove(move.fromRow, move.fromCol, move.toRow, move.toCol, aiSymbol);
            }
          });
        }, 340);
      } else {
        const move = CaroAI.computeBestMove(state.board, aiSymbol, state.aiDifficulty, state.rule);
        state.aiThinking = false;
        if (move) {
          applyOfflineCaroMove(move.row, move.col, aiSymbol);
        }
      }
    }, thinkDelay);
  }

  function resetOfflineBoard() {
    const [first] = sideKeys();
    state.board =
      state.gameType === 'xiangqi' ? XQ.createInitialBoard() : createBoard(BOARD_SIZE);
    state.moves = [];
    state.turn = first;
    state.status = 'playing';
    state.winner = null;
    state.winLine = [];
    state.winReason = null;
    state.captured = { r: [], b: [] };
    state.inCheck = null;
    state.xqSelected = null;
    state.xqLegalTargets = [];
    state.xqAiPicked = null;
    state.xqAnimating = false;
    state.aiThinking = false;
  }

  function startAIGame() {
    const gt = state.lobbyGame;
    const [first, second] = sideKeys(gt);
    const name = getPlayerName();
    state.gameType = gt;
    state.rule = gt === 'xiangqi' ? 'standard' : els.aiRuleSelect.value;
    state.aiDifficulty = els.aiDifficultySelect.value;
    state.mySymbol = els.aiSideSelect.value === 'second' ? second : first;
    state.players = {
      [first]: { name: state.mySymbol === first ? name : 'Máy (AI)', score: 0 },
      [second]: { name: state.mySymbol === second ? name : 'Máy (AI)', score: 0 },
    };
    resetOfflineBoard();
    els.chatMessages.innerHTML = '';
    switchToArena('ai', gt);
    renderBoard();
    renderHUD();

    if (state.mySymbol === second) {
      triggerAIMove();
    }
  }

  function startLocalGame() {
    const gt = state.lobbyGame;
    const [first, second] = sideKeys(gt);
    state.gameType = gt;
    state.rule = gt === 'xiangqi' ? 'standard' : els.localRuleSelect.value;
    state.mySymbol = first;
    state.players = {
      [first]: { name: gt === 'xiangqi' ? 'Bên Đỏ' : 'Người chơi X', score: 0 },
      [second]: { name: gt === 'xiangqi' ? 'Bên Đen' : 'Người chơi O', score: 0 },
    };
    resetOfflineBoard();
    els.chatMessages.innerHTML = '';
    switchToArena('local', gt);
    renderBoard();
    renderHUD();
  }

  // ===== ONLINE SYNC =====
  function applyServerRoomState(room, isInitial = false) {
    const prevMoveCount = state.moves.length;
    const prevStatus = state.status;

    state.gameType = room.gameType || 'caro';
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
    state.captured = room.captured || { r: [], b: [] };
    state.inCheck = room.inCheck || null;
    state.players = room.players;
    state.rematchVotes = room.rematchVotes || [];
    state.pendingUndo = room.pendingUndo || null;
    state.xqSelected = null;
    state.xqLegalTargets = [];

    if (!isInitial) {
      if (state.moves.length > prevMoveCount) {
        const last = state.moves[state.moves.length - 1];
        if (state.gameType === 'xiangqi') {
          if (state.inCheck) SFX.playCheck();
          else if (last.captured) SFX.playCapture();
          else SFX.playStone(last.player === 'r');
        } else {
          SFX.playStone(last.player === 'X');
        }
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
      const isXQ = r.gameType === 'xiangqi';
      const row = document.createElement('div');
      row.className = 'room-row';
      const gameTag = `<span class="game-tag ${isXQ ? 'xiangqi' : 'caro'}">${isXQ ? 'Cờ Tướng' : 'Cờ Caro'}</span>`;
      const ruleText = isXQ ? 'Luật chuẩn' : r.rule === 'block2' ? 'Chặn 2 đầu' : 'Tự do';
      const timeText = r.turnLimit > 0 ? `${r.turnLimit}s/lượt` : 'Không giới hạn';
      row.innerHTML = `
        <div class="room-row-info">
          <span class="room-row-title">${gameTag} ${escapeHtml(r.hostName)} <span class="mono muted">#${r.code}</span></span>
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
      switchToArena('online', res.gameType || 'caro');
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
      renderBoard();
      renderHUD();
    });

    socket.on('timerTick', ({ timeLeft }) => {
      if (state.mode === 'online') {
        state.timeLeft = timeLeft;
        els.turnTimerPill.textContent = `${timeLeft}s`;
        els.turnTimerPill.classList.toggle('warning', timeLeft <= 10);
      }
    });

    socket.on('quickMatchFound', ({ code, symbol, gameType, room }) => {
      state.quickMatching = false;
      els.quickMatchStatus.classList.add('hidden');
      els.btnQuickMatch.disabled = false;
      state.mySymbol = symbol;
      els.chatMessages.innerHTML = '';
      switchToArena('online', gameType || 'caro');
      applyServerRoomState(room, true);
      updateUrlRoomParam(code);
      showToast('Đã tìm thấy đối thủ! Trận đấu bắt đầu.');
    });

    socket.on('chatMessage', (msg) => {
      appendChatMessage(msg);
      if (msg.symbol !== state.mySymbol) SFX.playChat();
    });

    socket.on('systemMessage', ({ text }) => {
      appendChatMessage({ system: true, text });
    });
  }

  // ===== UI EVENT LISTENERS =====
  els.switchCaro.addEventListener('click', () => {
    if (state.mode) switchToLobby();
    setLobbyGame('caro');
  });

  els.switchXiangqi.addEventListener('click', () => {
    if (state.mode) switchToLobby();
    setLobbyGame('xiangqi');
  });

  els.playerNameInput.addEventListener('input', () => {
    localStorage.setItem('caro_player_name', els.playerNameInput.value.trim());
  });

  els.brandHome.addEventListener('click', () => {
    if (state.mode) switchToLobby();
  });

  els.btnRules.addEventListener('click', () => {
    if (typeof els.rulesDialog.showModal === 'function') els.rulesDialog.showModal();
  });

  els.btnCloseRules.addEventListener('click', () => els.rulesDialog.close());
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
    const gt = state.lobbyGame;
    socket.emit(
      'createRoom',
      {
        gameType: gt,
        name: getPlayerName(),
        rule: gt === 'xiangqi' ? 'standard' : els.createRuleSelect.value,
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
        switchToArena('online', res.gameType || gt);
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
      gameType: state.lobbyGame,
      name: getPlayerName(),
      rule: state.lobbyGame === 'xiangqi' ? 'standard' : els.quickRuleSelect.value,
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

    const steps = state.mode === 'ai' ? (state.moves.length >= 2 ? 2 : 1) : 1;
    for (let i = 0; i < steps; i++) {
      const last = state.moves.pop();
      if (!last) break;
      if (state.gameType === 'xiangqi') {
        state.board[last.fromRow][last.fromCol] = last.piece;
        state.board[last.toRow][last.toCol] = last.captured || null;
        if (last.captured) state.captured[last.player].pop();
        state.turn = last.player;
      } else {
        state.board[last.row][last.col] = null;
        state.turn = last.player;
      }
    }
    if (state.mode === 'ai') state.turn = state.mySymbol;
    if (state.gameType === 'xiangqi') {
      state.inCheck = XQ.isInCheck(state.board, state.turn) ? state.turn : null;
      state.xqSelected = null;
      state.xqLegalTargets = [];
    }
    renderBoard();
    renderHUD();
  });

  els.btnAcceptUndo.addEventListener('click', () => socket.emit('respondUndo', { accept: true }));
  els.btnDeclineUndo.addEventListener('click', () => socket.emit('respondUndo', { accept: false }));

  els.btnSurrender.addEventListener('click', () => {
    if (state.status !== 'playing') return;
    if (state.mode === 'online') {
      socket.emit('surrender');
    } else {
      const [first, second] = sideKeys();
      const loser = state.mode === 'ai' ? state.mySymbol : state.turn;
      const winner = loser === first ? second : first;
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
    const [, second] = sideKeys();
    if (state.mode === 'ai' && state.mySymbol === second) {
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
  initCaroBoardDOM();
  initXiangqiBoardDOM();
  setLobbyGame('caro');
})();
