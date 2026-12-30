(function () {
  const { BOARD_SIZE, createBoard, toCoordLabel, checkWin, isBoardFull } = window.CaroLogic;
  const XQ = window.XiangqiLogic;
  const CH = window.ChessLogic;
  const GO = window.GoLogic;

  const CaroAI = window.CaroAI;
  const XiangqiAI = window.XiangqiAI;
  const ChessAI = window.ChessAI;
  const GoAI = window.GoAI;
  const SFX = window.CaroAudio;

  const HOSHI_KEYS = new Set(['3,3', '3,11', '7,7', '11,3', '11,11']);

  // Persistent per-browser identity so multiple tabs in the same browser share the exact same nickname
  function getOrCreateClientId() {
    let id = localStorage.getItem('congtua_client_id_v1');
    if (!id) {
      id =
        (typeof crypto !== 'undefined' && crypto.randomUUID && crypto.randomUUID()) ||
        `ct_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('congtua_client_id_v1', id);
    }
    return id;
  }

  const MY_CLIENT_ID = getOrCreateClientId();
  const savedProfile = (() => {
    try {
      return JSON.parse(localStorage.getItem('congtua_profile_v1') || 'null');
    } catch (_e) {
      return null;
    }
  })();

  const AUTH_TOKEN_KEY = 'congtua_auth_token_v1';
  let authToken = localStorage.getItem(AUTH_TOKEN_KEY) || '';
  let activeIdentityId = MY_CLIENT_ID;
  let loggedInIdentifier = null;

  const socket =
    typeof io === 'function'
      ? io({
          autoConnect: true,
          auth: {
            token: authToken,
            clientId: MY_CLIENT_ID,
            preferredName: savedProfile?.name || '',
            preferredAnimal: savedProfile?.animal || '',
          },
        })
      : null;

  const state = {
    lobbyGame: 'caro', // 'caro' | 'xiangqi' | 'chess' | 'go'
    gameType: 'caro',
    mode: null, // 'online' | 'ai' | 'local'
    mySymbol: 'X',
    roomCode: null,
    rule: 'block2',
    boardSize: 9, // for Go (9 or 13)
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
    captured: { X: [], O: [] },
    inCheck: null,
    chessMeta: null,
    goCaptures: { b: 0, w: 0 },
    goPrevHash: null,
    goPassCount: 0,
    goScore: null,
    selected: null, // [r, c] for Xiangqi / Chess
    legalTargets: [], // [[r, c], ...]
    aiPicked: null, // [r, c] brief highlight before AI slides
    animating: false,
    players: {
      X: { name: 'Người chơi X', score: 0 },
      O: { name: 'Người chơi O', score: 0 },
    },
    myPlayerName: 'Kỳ thủ',
    myAnimal: '🐾',
    rematchVotes: [],
    pendingUndo: null,
    quickMatching: false,
  };

  function sideKeys(gt = state.gameType) {
    if (gt === 'xiangqi') return ['r', 'b'];
    if (gt === 'chess') return ['w', 'b'];
    if (gt === 'go') return ['b', 'w'];
    return ['X', 'O'];
  }

  function sideLabel(sym, gt = state.gameType) {
    if (gt === 'xiangqi') return sym === 'r' ? 'Đỏ' : 'Đen';
    if (gt === 'chess') return sym === 'w' ? 'Trắng' : 'Đen';
    if (gt === 'go') return sym === 'b' ? 'Đen' : 'Trắng';
    return sym;
  }

  function gameDisplayName(gt) {
    if (gt === 'xiangqi') return 'Cờ Tướng';
    if (gt === 'chess') return 'Cờ Vua';
    if (gt === 'go') return 'Cờ Vây';
    return 'Cờ Caro';
  }

  const els = {
    brandHome: document.getElementById('brandHome'),
    switchBtns: Array.from(document.querySelectorAll('.switcher-btn')),
    brainTabBtns: Array.from(document.querySelectorAll('.brain-tab-btn')),
    connectionDot: document.getElementById('connectionDot'),
    connectionText: document.getElementById('connectionText'),
    onlineCountPill: document.getElementById('onlineCountPill'),
    btnRules: document.getElementById('btnRules'),
    btnSound: document.getElementById('btnSound'),
    soundLabel: document.getElementById('soundLabel'),
    btnAuth: document.getElementById('btnAuth'),
    authDialog: document.getElementById('authDialog'),
    btnCloseAuth: document.getElementById('btnCloseAuth'),
    authGuestPane: document.getElementById('authGuestPane'),
    authLoggedInPane: document.getElementById('authLoggedInPane'),
    tabAuthLogin: document.getElementById('tabAuthLogin'),
    tabAuthRegister: document.getElementById('tabAuthRegister'),
    authForm: document.getElementById('authForm'),
    authIdentifierInput: document.getElementById('authIdentifierInput'),
    authPasswordInput: document.getElementById('authPasswordInput'),
    authError: document.getElementById('authError'),
    btnAuthSubmit: document.getElementById('btnAuthSubmit'),
    authAccountIdentifier: document.getElementById('authAccountIdentifier'),
    btnLogout: document.getElementById('btnLogout'),
    rulesDialog: document.getElementById('rulesDialog'),
    btnCloseRules: document.getElementById('btnCloseRules'),

    lobbyView: document.getElementById('lobbyView'),
    eggView: document.getElementById('eggView'),
    kingdomView: document.getElementById('kingdomView'),
    arenaView: document.getElementById('arenaView'),
    lobbyHeadline: document.getElementById('lobbyHeadline'),
    lobbySubhead: document.getElementById('lobbySubhead'),
    onlinePanelTitle: document.getElementById('onlinePanelTitle'),
    quickMatchDesc: document.getElementById('quickMatchDesc'),
    createRoomTitle: document.getElementById('createRoomTitle'),
    createRuleGroup: document.getElementById('createRuleGroup'),
    createGoSizeGroup: document.getElementById('createGoSizeGroup'),
    aiRuleGroup: document.getElementById('aiRuleGroup'),
    aiGoSizeGroup: document.getElementById('aiGoSizeGroup'),
    localRuleGroup: document.getElementById('localRuleGroup'),
    localGoSizeGroup: document.getElementById('localGoSizeGroup'),

    userAnimalIcon: document.getElementById('userAnimalIcon'),
    userDisplayName: document.getElementById('userDisplayName'),
    quickRuleSelect: document.getElementById('quickRuleSelect'),
    quickGoSizeSelect: document.getElementById('quickGoSizeSelect'),
    btnQuickMatch: document.getElementById('btnQuickMatch'),
    quickMatchStatus: document.getElementById('quickMatchStatus'),
    btnCancelQuick: document.getElementById('btnCancelQuick'),

    joinRoomForm: document.getElementById('joinRoomForm'),
    joinCodeInput: document.getElementById('joinCodeInput'),
    joinError: document.getElementById('joinError'),

    createRuleSelect: document.getElementById('createRuleSelect'),
    createGoSizeSelect: document.getElementById('createGoSizeSelect'),
    createTimerSelect: document.getElementById('createTimerSelect'),
    createPublicCheck: document.getElementById('createPublicCheck'),
    btnCreateRoom: document.getElementById('btnCreateRoom'),

    publicRoomsList: document.getElementById('publicRoomsList'),
    publicRoomCount: document.getElementById('publicRoomCount'),

    aiDifficultySelect: document.getElementById('aiDifficultySelect'),
    aiRuleSelect: document.getElementById('aiRuleSelect'),
    aiGoSizeSelect: document.getElementById('aiGoSizeSelect'),
    aiSideSelect: document.getElementById('aiSideSelect'),
    btnStartAI: document.getElementById('btnStartAI'),

    localRuleSelect: document.getElementById('localRuleSelect'),
    localGoSizeSelect: document.getElementById('localGoSizeSelect'),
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

    chessStage: document.getElementById('chessStage'),
    chessBoardInner: document.getElementById('chessBoardInner'),
    chessGrid: document.getElementById('chessGrid'),
    chessCapturedByWhite: document.getElementById('chessCapturedByWhite'),
    chessCapturedByBlack: document.getElementById('chessCapturedByBlack'),

    goStage: document.getElementById('goStage'),
    goBoardInner: document.getElementById('goBoardInner'),
    goSvgGrid: document.getElementById('goSvgGrid'),
    goGrid: document.getElementById('goGrid'),
    goCapBlack: document.getElementById('goCapBlack'),
    goCapWhite: document.getElementById('goCapWhite'),

    modeBadgeLabel: document.getElementById('modeBadgeLabel'),
    arenaRuleTag: document.getElementById('arenaRuleTag'),
    aiCoachCard: document.getElementById('aiCoachCard'),
    aiCoachTag: document.getElementById('aiCoachTag'),
    aiCoachLatest: document.getElementById('aiCoachLatest'),
    aiCoachLog: document.getElementById('aiCoachLog'),
    roomCodeRow: document.getElementById('roomCodeRow'),
    arenaRoomCode: document.getElementById('arenaRoomCode'),
    btnCopyCode: document.getElementById('btnCopyCode'),
    btnCopyLink: document.getElementById('btnCopyLink'),
    waitingHint: document.getElementById('waitingHint'),

    btnGoPass: document.getElementById('btnGoPass'),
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
    toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2600);
  }

  function getPlayerName() {
    return state.myPlayerName || 'Kỳ thủ';
  }

  function loadSavedName() {
    if (els.userDisplayName) els.userDisplayName.textContent = 'Đang lấy tên...';
  }

  // ===== LOBBY GAME SWITCHER =====
  const BRAIN_GAMES = new Set(['caro', 'xiangqi', 'chess', 'go']);
  let lastBrainGame = 'caro';

  function setLobbyGame(gt) {
    if (gt === 'brain') gt = lastBrainGame;
    if (BRAIN_GAMES.has(gt)) lastBrainGame = gt;

    state.lobbyGame = gt;
    const isBrain = BRAIN_GAMES.has(gt);
    els.switchBtns.forEach((b) => {
      const target = b.dataset.game;
      b.classList.toggle('active', target === 'brain' ? isBrain : target === gt);
    });
    if (els.brainTabBtns) {
      els.brainTabBtns.forEach((b) => b.classList.toggle('active', b.dataset.game === gt));
    }

    const isEgg = gt === 'egg';
    const isKingdom = gt === 'kingdom';
    els.eggView.classList.toggle('hidden', !isEgg);
    if (els.kingdomView) els.kingdomView.classList.toggle('hidden', !isKingdom);
    els.lobbyView.classList.toggle('hidden', isEgg || isKingdom);
    if (isEgg) {
      if (window.EggGame) window.EggGame.renderAll();
      return;
    }
    if (isKingdom) {
      if (window.KingdomGame) window.KingdomGame.refresh();
      return;
    }

    const isCaro = gt === 'caro';
    const isGo = gt === 'go';

    els.quickRuleSelect.classList.toggle('hidden', !isCaro);
    els.quickGoSizeSelect.classList.toggle('hidden', !isGo);
    els.createRuleGroup.classList.toggle('hidden', !isCaro);
    els.createGoSizeGroup.classList.toggle('hidden', !isGo);
    els.aiRuleGroup.classList.toggle('hidden', !isCaro);
    els.aiGoSizeGroup.classList.toggle('hidden', !isGo);
    els.localRuleGroup.classList.toggle('hidden', !isCaro);
    els.localGoSizeGroup.classList.toggle('hidden', !isGo);

    if (gt === 'caro') {
      els.lobbyHeadline.textContent = 'Đấu Cờ Caro 15×15 trực tuyến với bạn bè hoặc thử sức cùng AI';
      els.lobbySubhead.textContent =
        'Tạo phòng gửi link trong 1 giây, ghép trận ngẫu nhiên, hỗ trợ luật chặn 2 đầu chuẩn Việt Nam.';
      els.onlinePanelTitle.textContent = 'Chơi Cờ Caro Trực Tuyến';
      els.quickMatchDesc.textContent = 'Tự động tìm đối thủ đang chờ theo luật bạn chọn.';
      els.createRoomTitle.textContent = 'Tạo phòng Cờ Caro mới';
      els.createTimerSelect.value = '30';
      els.aiSideSelect.options[0].text = 'Quân X (Đi trước)';
      els.aiSideSelect.options[1].text = 'Quân O (Đi sau)';
    } else if (gt === 'xiangqi') {
      els.lobbyHeadline.textContent = 'Đấu Cờ Tướng trực tuyến chuẩn luật với bạn bè hoặc cùng AI';
      els.lobbySubhead.textContent =
        'Đầy đủ luật cản chân Mã, cản mắt Tượng, Pháo có ngòi, lộ mặt Tướng — tạo phòng gửi link chơi ngay.';
      els.onlinePanelTitle.textContent = 'Chơi Cờ Tướng Trực Tuyến';
      els.quickMatchDesc.textContent = 'Tự động tìm kỳ thủ Cờ Tướng đang chờ.';
      els.createRoomTitle.textContent = 'Tạo phòng Cờ Tướng mới';
      els.createTimerSelect.value = '60';
      els.aiSideSelect.options[0].text = 'Quân Đỏ — 帥 (Đi trước)';
      els.aiSideSelect.options[1].text = 'Quân Đen — 將 (Đi sau)';
    } else if (gt === 'chess') {
      els.lobbyHeadline.textContent = 'Đấu Cờ Vua 8×8 chuẩn quốc tế trực tuyến hoặc cùng AI';
      els.lobbySubhead.textContent =
        'Hỗ trợ đầy đủ Nhập thành, bắt Tốt qua đường (En Passant), phong Hậu, chiếu hết & hòa Pat.';
      els.onlinePanelTitle.textContent = 'Chơi Cờ Vua Trực Tuyến';
      els.quickMatchDesc.textContent = 'Tự động ghép cặp với kỳ thủ Cờ Vua đang chờ.';
      els.createRoomTitle.textContent = 'Tạo phòng Cờ Vua mới';
      els.createTimerSelect.value = '60';
      els.aiSideSelect.options[0].text = 'Quân Trắng — ♔ (Đi trước)';
      els.aiSideSelect.options[1].text = 'Quân Đen — ♚ (Đi sau)';
    } else if (gt === 'go') {
      els.lobbyHeadline.textContent = 'Đấu Cờ Vây (Go) trực tuyến bàn 9×9 & 13×13 hoặc luyện với AI';
      els.lobbySubhead.textContent =
        'Đầy đủ luật tính khí, ăn quân, cấm tự sát, luật Ko (cướp cờ) và tự động tính điểm lãnh thổ + Komi 6.5.';
      els.onlinePanelTitle.textContent = 'Chơi Cờ Vây Trực Tuyến';
      els.quickMatchDesc.textContent = 'Chọn kích thước bàn để ghép trận Cờ Vây ngẫu nhiên.';
      els.createRoomTitle.textContent = 'Tạo phòng Cờ Vây mới';
      els.createTimerSelect.value = '60';
      els.aiSideSelect.options[0].text = 'Quân Đen (Đi trước)';
      els.aiSideSelect.options[1].text = 'Quân Trắng (+6.5 Komi)';
    }
  }

  // ===== 1. CARO BOARD DOM =====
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

  // ===== 2. XIANGQI BOARD DOM =====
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

    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', '38');
    rect.setAttribute('y', '38');
    rect.setAttribute('width', '824');
    rect.setAttribute('height', '924');
    rect.setAttribute('fill', 'none');
    rect.setAttribute('stroke', '#5c3c1e');
    rect.setAttribute('stroke-width', '3.5');
    svg.appendChild(rect);

    for (let r = 0; r < 10; r++) line(50, 50 + r * 100, 850, 50 + r * 100);
    for (let c = 0; c < 9; c++) {
      const x = 50 + c * 100;
      if (c === 0 || c === 8) line(x, 50, x, 950);
      else {
        line(x, 50, x, 450);
        line(x, 550, x, 950);
      }
    }

    line(350, 50, 550, 250);
    line(550, 50, 350, 250);
    line(350, 750, 550, 950);
    line(550, 750, 350, 950);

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

    els.xqGrid.innerHTML = '';
    for (let vr = 0; vr < XQ.ROWS; vr++) {
      xqCellNodes[vr] = [];
      for (let vc = 0; vc < XQ.COLS; vc++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'xq-cell';
        btn.addEventListener('click', () => {
          const [br, bc] = xqViewToBoard(vr, vc);
          handleXiangqiCellClick(br, bc);
        });
        els.xqGrid.appendChild(btn);
        xqCellNodes[vr][vc] = btn;
      }
    }
  }

  // ===== 3. CHESS BOARD DOM =====
  const chessCellNodes = [];
  function initChessBoardDOM() {
    els.chessGrid.innerHTML = '';
    for (let vr = 0; vr < CH.SIZE; vr++) {
      chessCellNodes[vr] = [];
      for (let vc = 0; vc < CH.SIZE; vc++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `chess-cell ${(vr + vc) % 2 === 0 ? 'light' : 'dark'}`;
        btn.addEventListener('click', () => {
          const [br, bc] = chessViewToBoard(vr, vc);
          handleChessCellClick(br, bc);
        });
        els.chessGrid.appendChild(btn);
        chessCellNodes[vr][vc] = btn;
      }
    }
  }

  // ===== 4. GO BOARD DOM (Dynamic 9x9 or 13x13) =====
  let goCellNodes = [];
  let builtGoSize = 0;
  function ensureGoBoardDOM(size) {
    if (builtGoSize === size) return;
    builtGoSize = size;

    const ns = 'http://www.w3.org/2000/svg';
    const svg = els.goSvgGrid;
    const dim = size * 100;
    svg.setAttribute('viewBox', `0 0 ${dim} ${dim}`);
    svg.innerHTML = '';

    const line = (x1, y1, x2, y2, width = 2.4) => {
      const l = document.createElementNS(ns, 'line');
      l.setAttribute('x1', x1);
      l.setAttribute('y1', y1);
      l.setAttribute('x2', x2);
      l.setAttribute('y2', y2);
      l.setAttribute('stroke', '#5c3c1e');
      l.setAttribute('stroke-width', width);
      svg.appendChild(l);
    };

    const start = 50;
    const end = dim - 50;
    for (let i = 0; i < size; i++) {
      const pos = 50 + i * 100;
      const w = i === 0 || i === size - 1 ? 3.2 : 2.2;
      line(start, pos, end, pos, w);
      line(pos, start, pos, end, w);
    }

    // Star points (hoshi)
    const stars =
      size === 9
        ? [[2, 2], [2, 6], [4, 4], [6, 2], [6, 6]]
        : [[3, 3], [3, 9], [6, 6], [9, 3], [9, 9]];
    stars.forEach(([r, c]) => {
      const dot = document.createElementNS(ns, 'circle');
      dot.setAttribute('cx', 50 + c * 100);
      dot.setAttribute('cy', 50 + r * 100);
      dot.setAttribute('r', size === 9 ? '8' : '9');
      dot.setAttribute('fill', '#4b3117');
      svg.appendChild(dot);
    });

    els.goGrid.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    els.goGrid.style.gridTemplateRows = `repeat(${size}, 1fr)`;
    els.goGrid.innerHTML = '';
    goCellNodes = [];

    for (let r = 0; r < size; r++) {
      goCellNodes[r] = [];
      for (let c = 0; c < size; c++) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'go-cell';
        btn.setAttribute('aria-label', `Cờ Vây ${GO.toCoordLabel(r, c, size)}`);
        btn.addEventListener('click', () => handleGoCellClick(r, c));
        els.goGrid.appendChild(btn);
        goCellNodes[r][c] = btn;
      }
    }
  }

  // ===== COORDINATE FLIPPING & SLIDE ANIMATIONS =====
  function isFlipped() {
    return (
      (state.gameType === 'xiangqi' || state.gameType === 'chess') &&
      (state.mode === 'online' || state.mode === 'ai') &&
      state.mySymbol === 'b'
    );
  }

  function xqViewToBoard(vr, vc) {
    return isFlipped() ? [XQ.ROWS - 1 - vr, XQ.COLS - 1 - vc] : [vr, vc];
  }
  function xqBoardToView(br, bc) {
    return isFlipped() ? [XQ.ROWS - 1 - br, XQ.COLS - 1 - bc] : [br, bc];
  }
  function chessViewToBoard(vr, vc) {
    return isFlipped() ? [CH.SIZE - 1 - vr, CH.SIZE - 1 - vc] : [vr, vc];
  }
  function chessBoardToView(br, bc) {
    return isFlipped() ? [CH.SIZE - 1 - br, CH.SIZE - 1 - bc] : [br, bc];
  }

  function animateBoardSlide(container, rows, cols, fromView, toView, srcCell, innerHtml, clsName, durationMs, onDone) {
    if (!container || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onDone();
      return;
    }
    const cellW = container.clientWidth / cols;
    const cellH = container.clientHeight / rows;
    if (!cellW || !cellH) {
      onDone();
      return;
    }

    const srcChild = srcCell ? srcCell.querySelector('.xq-piece, .chess-piece-img') : null;
    if (srcChild) srcChild.style.visibility = 'hidden';

    const flyer = document.createElement('div');
    flyer.className = clsName;
    flyer.style.width = `${cellW}px`;
    flyer.style.height = `${cellH}px`;
    flyer.style.left = '0';
    flyer.style.top = '0';
    flyer.style.transitionDuration = `${durationMs}ms`;
    flyer.style.transform = `translate3d(${fromView[1] * cellW}px, ${fromView[0] * cellH}px, 0)`;
    flyer.innerHTML = innerHtml;

    container.appendChild(flyer);
    flyer.getBoundingClientRect();
    flyer.style.transform = `translate3d(${toView[1] * cellW}px, ${toView[0] * cellH}px, 0)`;

    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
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
      const l1 = document.createElementNS(ns, 'line');
      l1.setAttribute('x1', '8'); l1.setAttribute('y1', '8');
      l1.setAttribute('x2', '28'); l1.setAttribute('y2', '28');
      l1.setAttribute('stroke', '#e03c2f'); l1.setAttribute('stroke-width', '4.4');
      l1.setAttribute('stroke-linecap', 'round');
      const l2 = document.createElementNS(ns, 'line');
      l2.setAttribute('x1', '28'); l2.setAttribute('y1', '8');
      l2.setAttribute('x2', '8'); l2.setAttribute('y2', '28');
      l2.setAttribute('stroke', '#e03c2f'); l2.setAttribute('stroke-width', '4.4');
      l2.setAttribute('stroke-linecap', 'round');
      svg.appendChild(l1);
      svg.appendChild(l2);
    } else {
      const c = document.createElementNS(ns, 'circle');
      c.setAttribute('cx', '18'); c.setAttribute('cy', '18'); c.setAttribute('r', '10.5');
      c.setAttribute('fill', 'none'); c.setAttribute('stroke', '#1d6fe2'); c.setAttribute('stroke-width', '4.2');
      svg.appendChild(c);
    }
    return svg;
  }

  function canLocalUserMove() {
    if (state.status !== 'playing' || state.animating) return false;
    if (state.mode === 'online') return state.turn === state.mySymbol;
    if (state.mode === 'ai') return state.turn === state.mySymbol && !state.aiThinking;
    if (state.mode === 'local') return true;
    return false;
  }

  // ===== RENDERING =====
  function renderBoard() {
    if (state.gameType === 'xiangqi') renderXiangqiBoard();
    else if (state.gameType === 'chess') renderChessBoard();
    else if (state.gameType === 'go') renderGoBoard();
    else renderCaroBoard();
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
    const legalSet = new Set(state.legalTargets.map(([r, c]) => `${r},${c}`));
    const selKey = state.selected ? `${state.selected[0]},${state.selected[1]}` : null;
    const pickedKey = state.aiPicked ? `${state.aiPicked[0]},${state.aiPicked[1]}` : null;

    for (let vr = 0; vr < XQ.ROWS; vr++) {
      for (let vc = 0; vc < XQ.COLS; vc++) {
        const [r, c] = xqViewToBoard(vr, vc);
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
        cell.classList.toggle('last-from', Boolean(lastMove && lastMove.fromRow === r && lastMove.fromCol === c));
        cell.classList.toggle('last-to', Boolean(lastMove && lastMove.toRow === r && lastMove.toCol === c));
        cell.classList.toggle('in-check', Boolean(state.inCheck && piece === state.inCheck + 'K'));
      }
    }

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

  function renderChessBoard() {
    const lastMove = state.moves.length > 0 ? state.moves[state.moves.length - 1] : null;
    const legalSet = new Set(state.legalTargets.map(([r, c]) => `${r},${c}`));
    const selKey = state.selected ? `${state.selected[0]},${state.selected[1]}` : null;
    const pickedKey = state.aiPicked ? `${state.aiPicked[0]},${state.aiPicked[1]}` : null;

    for (let vr = 0; vr < CH.SIZE; vr++) {
      for (let vc = 0; vc < CH.SIZE; vc++) {
        const [r, c] = chessViewToBoard(vr, vc);
        const cell = chessCellNodes[vr][vc];
        const piece = state.board[r][c];
        const key = `${r},${c}`;

        cell.innerHTML = '';
        if (vc === 0) {
          const rk = document.createElement('span');
          rk.className = 'chess-coord rank';
          rk.textContent = String(8 - r);
          cell.appendChild(rk);
        }
        if (vr === 7) {
          const fl = document.createElement('span');
          fl.className = 'chess-coord file';
          fl.textContent = String.fromCharCode(97 + c);
          cell.appendChild(fl);
        }

        if (piece) {
          const info = CH.PIECE_INFO[piece];
          const img = document.createElement('img');
          img.className = 'chess-piece-img';
          img.src = `/assets/chess/${piece}.png?v=3`;
          img.alt = info ? info.vi : piece;
          img.draggable = false;
          cell.appendChild(img);
        }

        const isLegal = legalSet.has(key);
        cell.classList.toggle('selected', selKey === key);
        cell.classList.toggle('ai-picked', pickedKey === key);
        cell.classList.toggle('legal-move', isLegal && !piece);
        cell.classList.toggle('legal-capture', isLegal && Boolean(piece));
        cell.classList.toggle('last-from', Boolean(lastMove && lastMove.fromRow === r && lastMove.fromCol === c));
        cell.classList.toggle('last-to', Boolean(lastMove && lastMove.toRow === r && lastMove.toCol === c));
        cell.classList.toggle('in-check', Boolean(state.inCheck && piece === state.inCheck + 'K'));
      }
    }

    const renderCap = (container, list) => {
      container.innerHTML = '';
      if (!list || list.length === 0) {
        container.innerHTML = '<span class="muted small">—</span>';
        return;
      }
      list.forEach((p) => {
        const img = document.createElement('img');
        img.className = 'chess-cap-img';
        img.src = `/assets/chess/${p}.png?v=3`;
        img.alt = CH.PIECE_INFO[p]?.vi || p;
        img.draggable = false;
        container.appendChild(img);
      });
    };
    renderCap(els.chessCapturedByWhite, state.captured.w);
    renderCap(els.chessCapturedByBlack, state.captured.b);
  }

  function renderGoBoard() {
    const size = state.board.length;
    ensureGoBoardDOM(size);
    const lastMove = state.moves.length > 0 ? state.moves[state.moves.length - 1] : null;
    const playableNow = canLocalUserMove();
    const hoverCls = state.turn === 'b' ? 'hover-b' : 'hover-w';

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = goCellNodes[r][c];
        const val = state.board[r][c];
        const prevVal = cell.dataset.piece || '';

        if (val !== prevVal) {
          cell.innerHTML = '';
          if (val) {
            const stone = document.createElement('div');
            stone.className = `go-stone ${val === 'b' ? 'black' : 'white'}`;
            cell.appendChild(stone);
          }
          cell.dataset.piece = val || '';
        }

        const isLast = Boolean(lastMove && !lastMove.pass && lastMove.row === r && lastMove.col === c);
        cell.classList.toggle('last-move', isLast);
        const isPlayable = playableNow && val === null;
        cell.classList.toggle('playable', isPlayable);
        cell.classList.toggle('hover-b', isPlayable && hoverCls === 'hover-b');
        cell.classList.toggle('hover-w', isPlayable && hoverCls === 'hover-w');
      }
    }

    els.goCapBlack.textContent = String(state.goCaptures?.b || 0);
    els.goCapWhite.textContent = String(state.goCaptures?.w || 0);
  }

  function renderHUD() {
    const gt = state.gameType;
    const [first, second] = sideKeys(gt);
    const p1 = state.players[first];
    const p2 = state.players[second];

    if (gt === 'xiangqi') {
      els.badgePlayer1.textContent = '帥';
      els.badgePlayer2.textContent = '將';
      els.badgePlayer1.className = 'piece-badge piece-xq-red';
      els.badgePlayer2.className = 'piece-badge piece-xq-black';
    } else if (gt === 'chess') {
      els.badgePlayer1.textContent = '♔';
      els.badgePlayer2.textContent = '♚';
      els.badgePlayer1.className = 'piece-badge piece-chess-white';
      els.badgePlayer2.className = 'piece-badge piece-chess-black';
    } else if (gt === 'go') {
      els.badgePlayer1.textContent = 'Đen';
      els.badgePlayer2.textContent = 'Trắng';
      els.badgePlayer1.className = 'piece-badge piece-go-black';
      els.badgePlayer2.className = 'piece-badge piece-go-white';
    } else {
      els.badgePlayer1.textContent = 'X';
      els.badgePlayer2.textContent = 'O';
      els.badgePlayer1.className = 'piece-badge piece-x';
      els.badgePlayer2.className = 'piece-badge piece-o';
    }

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
      els.rolePlayer1.textContent = `${sideLabel(first)} (Đi trước)`;
      els.rolePlayer2.textContent = `${sideLabel(second)} (Đi sau)`;
    }

    els.cardPlayer1.classList.toggle('active-turn', state.status === 'playing' && state.turn === first);
    els.cardPlayer2.classList.toggle('active-turn', state.status === 'playing' && state.turn === second);

    if (state.status === 'waiting') els.turnStatusText.textContent = 'Chờ đối thủ vào phòng';
    else if (state.status === 'finished') els.turnStatusText.textContent = 'Ván đấu kết thúc';
    else if (state.mode === 'ai' && state.aiThinking) els.turnStatusText.textContent = 'AI đang suy nghĩ...';
    else if (state.mode === 'online' || state.mode === 'ai') {
      els.turnStatusText.textContent = state.turn === state.mySymbol ? 'Lượt của bạn' : 'Lượt đối thủ';
    } else {
      els.turnStatusText.textContent = `Lượt bên ${sideLabel(state.turn)}`;
    }

    // Check badge (Xiangqi / Chess)
    const showCheck =
      (gt === 'xiangqi' || gt === 'chess') && state.status === 'playing' && Boolean(state.inCheck);
    els.checkBadge.classList.toggle('hidden', !showCheck);
    if (showCheck) els.checkBadge.textContent = gt === 'xiangqi' ? 'CHIẾU TƯỚNG!' : 'CHIẾU VUA!';

    // Timer
    if (state.mode === 'online' && state.turnLimit > 0 && state.status === 'playing') {
      els.turnTimerPill.classList.remove('hidden');
      els.turnTimerPill.textContent = `${state.timeLeft}s`;
      els.turnTimerPill.classList.toggle('warning', state.timeLeft <= 10);
    } else {
      els.turnTimerPill.classList.add('hidden');
    }

    // Sidebar header
    const gTitle = gameDisplayName(gt).toUpperCase();
    els.arenaRuleTag.textContent =
      gt === 'caro'
        ? state.rule === 'block2'
          ? 'Chặn 2 đầu'
          : 'Tự do'
        : gt === 'go'
          ? `Bàn ${state.boardSize}×${state.boardSize}`
          : 'Luật chuẩn';

    if (state.mode === 'online') {
      els.modeBadgeLabel.textContent = `${gTitle} • ONLINE`;
      els.roomCodeRow.classList.remove('hidden');
      els.arenaRoomCode.textContent = state.roomCode || '------';
      els.waitingHint.classList.toggle('hidden', state.status !== 'waiting');
    } else if (state.mode === 'ai') {
      els.modeBadgeLabel.textContent = `${gTitle} • AI ${difficultyLabel(state.aiDifficulty).toUpperCase()}`;
      els.roomCodeRow.classList.add('hidden');
      els.waitingHint.classList.add('hidden');
    } else {
      els.modeBadgeLabel.textContent = `${gTitle} • 2 NGƯỜI`;
      els.roomCodeRow.classList.add('hidden');
      els.waitingHint.classList.add('hidden');
    }

    // Go Pass button
    els.btnGoPass.classList.toggle('hidden', gt !== 'go');
    els.btnGoPass.disabled = !canLocalUserMove();

    // Undo Banner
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
        els.resultSubtitle.textContent = reasonText(state.winReason);
      } else {
        const winPlayer = state.players[state.winner];
        const winName = winPlayer ? winPlayer.name : `Bên ${sideLabel(state.winner)}`;
        els.resultTitle.textContent = `${winName} (${sideLabel(state.winner)}) chiến thắng!`;
        els.resultSubtitle.textContent = reasonText(state.winReason);
      }

      if (state.mode === 'online') {
        const hasBoth = Boolean(p1 && p2);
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

    // Sidebar actions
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
      els.btnUndo.disabled =
        state.moves.length === 0 || state.status !== 'playing' || state.aiThinking || state.animating;
      els.btnUndo.textContent = 'Đi lại';
      els.btnSurrender.disabled = state.status !== 'playing';
      els.btnNewMatch.disabled = false;
      els.btnNewMatch.textContent = 'Ván mới';
    }

    renderHistory();
  }

  function renderHistory() {
    els.moveCountBadge.textContent = String(state.moves.length);
    const singleCol = state.gameType === 'xiangqi' || state.gameType === 'chess';
    els.historyList.classList.toggle('single-col', singleCol);

    if (state.moves.length === 0) {
      els.historyList.innerHTML =
        '<div class="empty-state" style="grid-column:1/-1">Chưa có nước đi nào.</div>';
      return;
    }

    const frag = document.createDocumentFragment();
    state.moves.forEach((m, idx) => {
      const div = document.createElement('div');
      div.className = 'history-item mono';
      const label = sideLabel(m.player, state.gameType);
      const coord =
        m.notation ||
        (state.gameType === 'caro'
          ? toCoordLabel(m.row, m.col)
          : state.gameType === 'go'
            ? m.pass
              ? 'Pass'
              : GO.toCoordLabel(m.row, m.col, state.boardSize)
            : '');
      div.innerHTML = `<span class="muted">#${idx + 1}</span><span class="sym-${m.player}">${label}</span><span>${coord}</span>`;
      frag.appendChild(div);
    });
    els.historyList.innerHTML = '';
    els.historyList.appendChild(frag);
    els.historyPanel.scrollTop = els.historyPanel.scrollHeight;
  }

  function difficultyLabel(diff) {
    if (diff === 'easy') return 'Dễ';
    if (diff === 'hard') return 'Khó';
    if (diff === 'master') return 'Đại Kiện Tướng';
    if (diff === 'god') return 'Thần Thánh';
    return 'Trung bình';
  }

  function reasonText(reason) {
    switch (reason) {
      case 'five':
        return 'Đạt đủ 5 quân liên tiếp hợp lệ.';
      case 'checkmate':
        return state.gameType === 'chess' ? 'Chiếu hết Vua đối phương!' : 'Chiếu bí Tướng đối phương!';
      case 'stalemate':
        return 'Đối phương hết nước đi hợp lệ.';
      case 'draw_stalemate':
        return 'Hòa Pat — hết nước đi nhưng không bị chiếu.';
      case 'draw_material':
        return 'Hòa cờ — không đủ quân để chiếu hết.';
      case 'go_score':
        if (state.goScore) {
          return `Tính điểm: Đen ${state.goScore.black} — Trắng ${state.goScore.white} (gồm +6.5 Komi).`;
        }
        return 'Cả 2 bên đã bỏ lượt, phân thắng bại theo điểm lãnh thổ.';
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
    state.selected = null;
    state.legalTargets = [];
    state.aiPicked = null;
    state.animating = false;

    els.lobbyView.classList.add('hidden');
    els.eggView.classList.add('hidden');
    if (els.kingdomView) els.kingdomView.classList.add('hidden');
    els.arenaView.classList.remove('hidden');

    els.caroStage.classList.toggle('hidden', gameType !== 'caro');
    els.xiangqiStage.classList.toggle('hidden', gameType !== 'xiangqi');
    els.chessStage.classList.toggle('hidden', gameType !== 'chess');
    els.goStage.classList.toggle('hidden', gameType !== 'go');

    const isOnline = mode === 'online';
    if (els.aiCoachCard) {
      els.aiCoachCard.classList.toggle('hidden', mode !== 'ai');
      if (mode === 'ai') resetAICoach();
    }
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
    state.selected = null;
    state.legalTargets = [];
    state.aiPicked = null;
    state.animating = false;
    els.arenaView.classList.add('hidden');
    if (state.lobbyGame === 'egg') {
      els.eggView.classList.remove('hidden');
      if (els.kingdomView) els.kingdomView.classList.add('hidden');
      els.lobbyView.classList.add('hidden');
    } else if (state.lobbyGame === 'kingdom') {
      els.eggView.classList.add('hidden');
      if (els.kingdomView) els.kingdomView.classList.remove('hidden');
      els.lobbyView.classList.add('hidden');
      if (window.KingdomGame) window.KingdomGame.refresh();
    } else {
      els.eggView.classList.add('hidden');
      if (els.kingdomView) els.kingdomView.classList.add('hidden');
      els.lobbyView.classList.remove('hidden');
    }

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

  // ===== 1. CARO HANDLER =====
  function handleCaroCellClick(row, col) {
    if (state.gameType !== 'caro' || !canLocalUserMove() || state.board[row][col] !== null) return;
    if (state.mode === 'online') {
      socket.emit('makeMove', { row, col });
      return;
    }
    applyOfflineCaroMove(row, col, state.turn);
    if (state.mode === 'ai' && state.status === 'playing' && state.turn !== state.mySymbol) triggerAIMove();
  }

  function settleMatchCoins(winner) {
    if (!window.EggGame || !winner || winner === 'DRAW') return;
    if (state.mode !== 'online' && state.mode !== 'ai') return;
    if (winner === state.mySymbol) {
      window.EggGame.rewardGameWin(50);
      if (window.KingdomGame) window.KingdomGame.awardBoardWin();
      showToast('Chiến thắng! +50 Xu, +25 Công Trạng & +10 Uy Danh!');
    } else {
      window.EggGame.penalizeGameLoss(50);
      showToast('Thua cuộc! Bị trừ 50 Xu.');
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
      settleMatchCoins(symbol);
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

  // ===== 2. XIANGQI HANDLER =====
  function handleXiangqiCellClick(r, c) {
    if (state.gameType !== 'xiangqi' || !canLocalUserMove()) return;
    const clickedPiece = state.board[r][c];
    const activeColor = state.turn;

    if (clickedPiece && clickedPiece[0] === activeColor) {
      if (state.selected && state.selected[0] === r && state.selected[1] === c) {
        state.selected = null;
        state.legalTargets = [];
      } else {
        state.selected = [r, c];
        state.legalTargets = XQ.getLegalMoves(state.board, r, c);
      }
      renderXiangqiBoard();
      return;
    }

    if (state.selected) {
      const [fr, fc] = state.selected;
      const isLegal = state.legalTargets.some(([tr, tc]) => tr === r && tc === c);
      state.selected = null;
      state.legalTargets = [];
      if (!isLegal) {
        renderXiangqiBoard();
        return;
      }
      if (state.mode === 'online') {
        socket.emit('makeMove', { fromRow: fr, fromCol: fc, toRow: r, toCol: c });
        renderXiangqiBoard();
        return;
      }
      applyOfflineXiangqiMove(fr, fc, r, c, activeColor);
      if (state.mode === 'ai' && state.status === 'playing' && state.turn !== state.mySymbol) triggerAIMove();
    }
  }

  function applyOfflineXiangqiMove(fromRow, fromCol, toRow, toCol, color) {
    const piece = state.board[fromRow][fromCol];
    const captured = state.board[toRow][toCol];
    state.board[toRow][toCol] = piece;
    state.board[fromRow][fromCol] = null;
    if (captured) state.captured[color].push(captured);

    state.moves.push({
      fromRow, fromCol, toRow, toCol, piece, captured, player: color,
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
      settleMatchCoins(color);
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

  // ===== 3. CHESS HANDLER =====
  function handleChessCellClick(r, c) {
    if (state.gameType !== 'chess' || !canLocalUserMove()) return;
    const clickedPiece = state.board[r][c];
    const activeColor = state.turn;
    const st = { board: state.board, ...state.chessMeta };

    if (clickedPiece && clickedPiece[0] === activeColor) {
      if (state.selected && state.selected[0] === r && state.selected[1] === c) {
        state.selected = null;
        state.legalTargets = [];
      } else {
        state.selected = [r, c];
        state.legalTargets = CH.getLegalMoves(st, r, c);
      }
      renderChessBoard();
      return;
    }

    if (state.selected) {
      const [fr, fc] = state.selected;
      const isLegal = state.legalTargets.some(([tr, tc]) => tr === r && tc === c);
      state.selected = null;
      state.legalTargets = [];
      if (!isLegal) {
        renderChessBoard();
        return;
      }
      if (state.mode === 'online') {
        socket.emit('makeMove', { fromRow: fr, fromCol: fc, toRow: r, toCol: c });
        renderChessBoard();
        return;
      }
      applyOfflineChessMove(fr, fc, r, c, activeColor);
      if (state.mode === 'ai' && state.status === 'playing' && state.turn !== state.mySymbol) triggerAIMove();
    }
  }

  function applyOfflineChessMove(fromRow, fromCol, toRow, toCol, color) {
    const curSt = { board: state.board, ...state.chessMeta };
    const prevSnapshot = CH.cloneState(curSt);
    const res = CH.applyMoveToState(curSt, fromRow, fromCol, toRow, toCol);

    state.board = res.nextState.board;
    state.chessMeta = { castling: res.nextState.castling, enPassant: res.nextState.enPassant };
    if (res.captured) state.captured[color].push(res.captured);

    state.moves.push({
      fromRow, fromCol, toRow, toCol,
      piece: res.piece,
      captured: res.captured,
      player: color,
      prevSnapshot,
      notation: CH.formatNotation(
        res.piece, fromRow, fromCol, toRow, toCol, res.captured, res.isCastle, res.promoted
      ),
    });

    const nextColor = CH.opponentOf(color);
    const nextSt = { board: state.board, ...state.chessMeta };
    const oppInCheck = CH.isInCheck(state.board, nextColor);
    state.inCheck = oppInCheck ? nextColor : null;

    if (!CH.hasAnyLegalMove(nextSt, nextColor)) {
      state.status = 'finished';
      if (oppInCheck) {
        state.winner = color;
        state.winReason = 'checkmate';
        state.players[color].score += 1;
        if (state.mode === 'ai' && color !== state.mySymbol) SFX.playLose();
        else SFX.playWin();
        settleMatchCoins(color);
      } else {
        state.winner = 'DRAW';
        state.winReason = 'draw_stalemate';
      }
      renderBoard();
      renderHUD();
      return;
    }

    if (CH.isInsufficientMaterial(state.board)) {
      state.status = 'finished';
      state.winner = 'DRAW';
      state.winReason = 'draw_material';
      renderBoard();
      renderHUD();
      return;
    }

    if (oppInCheck) SFX.playCheck();
    else if (res.captured) SFX.playCapture();
    else SFX.playStone(color === 'w');

    state.turn = nextColor;
    renderBoard();
    renderHUD();
  }

  // ===== 4. GO HANDLER =====
  function handleGoCellClick(row, col) {
    if (state.gameType !== 'go' || !canLocalUserMove()) return;
    if (state.mode === 'online') {
      const check = GO.tryPlayMove(state.board, row, col, state.mySymbol, state.goPrevHash);
      if (!check.ok) {
        if (check.reason === 'ko') showToast('Vi phạm luật Ko (cướp cờ) — không được đi lặp lại ngay!');
        else if (check.reason === 'suicide') showToast('Nước đi tự sát không hợp lệ!');
        return;
      }
      socket.emit('makeMove', { row, col });
      return;
    }

    const ok = applyOfflineGoMove(row, col, state.turn);
    if (ok && state.mode === 'ai' && state.status === 'playing' && state.turn !== state.mySymbol) {
      triggerAIMove();
    }
  }

  function applyOfflineGoMove(row, col, color) {
    const curHash = GO.boardHash(state.board);
    const res = GO.tryPlayMove(state.board, row, col, color, state.goPrevHash);
    if (!res.ok) {
      if (res.reason === 'ko') showToast('Vi phạm luật Ko (cướp cờ)!');
      else if (res.reason === 'suicide') showToast('Nước đi tự sát không hợp lệ!');
      return false;
    }

    const prevBoard = GO.cloneBoard(state.board);
    const prevGoPrevHash = state.goPrevHash;
    const prevPassCount = state.goPassCount;

    state.board = res.board;
    state.goPrevHash = curHash;
    state.goPassCount = 0;
    state.goCaptures[color] += res.capturedStones.length;
    state.moves.push({
      row, col, player: color,
      capturedCount: res.capturedStones.length,
      prevBoard, prevGoPrevHash, prevPassCount,
      notation: GO.toCoordLabel(row, col, state.boardSize),
    });

    if (res.capturedStones.length > 0) SFX.playCapture();
    else SFX.playStone(color === 'b');

    state.turn = GO.opponentOf(color);
    renderBoard();
    renderHUD();
    return true;
  }

  function applyOfflineGoPass(color) {
    const prevBoard = GO.cloneBoard(state.board);
    const prevGoPrevHash = state.goPrevHash;
    const prevPassCount = state.goPassCount;

    state.goPassCount += 1;
    state.goPrevHash = null;
    state.moves.push({
      pass: true, player: color, capturedCount: 0,
      prevBoard, prevGoPrevHash, prevPassCount,
      notation: 'Bỏ lượt',
    });

    if (state.goPassCount >= 2) {
      const score = GO.computeAreaScore(state.board);
      state.goScore = score;
      state.status = 'finished';
      state.winner = score.winner;
      state.winReason = 'go_score';
      state.players[score.winner].score += 1;
      if (state.mode === 'ai' && score.winner !== state.mySymbol) SFX.playLose();
      else SFX.playWin();
      settleMatchCoins(score.winner);
      renderBoard();
      renderHUD();
      return;
    }

    showToast(`${sideLabel(color, 'go')} đã bỏ lượt (Pass).`);
    state.turn = GO.opponentOf(color);
    renderBoard();
    renderHUD();
  }

  // ===== AI MOVE DISPATCHER (Background Web Worker for Master / God so UI stays 60fps!) =====
  let aiWorker = null;
  let aiReqCounter = 0;

  function computeAIMoveAsync(payload) {
    const useWorker =
      (payload.difficulty === 'master' || payload.difficulty === 'god') &&
      typeof Worker === 'function';

    if (useWorker) {
      try {
        if (!aiWorker) aiWorker = new Worker('/aiWorker.js?v=3');
        return new Promise((resolve) => {
          const reqId = ++aiReqCounter;
          const handler = (e) => {
            if (!e.data || e.data.reqId !== reqId) return;
            aiWorker.removeEventListener('message', handler);
            resolve(e.data.move || null);
          };
          aiWorker.addEventListener('message', handler);
          aiWorker.postMessage({ reqId, ...payload });
        });
      } catch (_e) {
        // Fallback to main thread below
      }
    }

    return Promise.resolve().then(() => {
      if (payload.gameType === 'xiangqi') {
        return XiangqiAI.computeBestMove(payload.board, payload.aiSymbol, payload.difficulty);
      }
      if (payload.gameType === 'chess') {
        return ChessAI.computeBestMove(
          { board: payload.board, ...(payload.chessMeta || {}) },
          payload.aiSymbol,
          payload.difficulty
        );
      }
      if (payload.gameType === 'go') {
        return GoAI.computeBestMove(payload.board, payload.aiSymbol, payload.difficulty, payload.goPrevHash);
      }
      return CaroAI.computeBestMove(payload.board, payload.aiSymbol, payload.difficulty, payload.rule);
    });
  }

  // ===== AI MOVE EXPLANATION / COACH =====
  function resetAICoach() {
    if (els.aiCoachTag) els.aiCoachTag.textContent = 'Học chiến thuật';
    if (els.aiCoachLatest) {
      els.aiCoachLatest.innerHTML =
        'Mỗi khi AI đi quân, hệ thống sẽ giải thích <strong>ý đồ chiến thuật</strong> và <strong>mẹo hóa giải</strong> ngay tại đây!';
    }
    if (els.aiCoachLog) els.aiCoachLog.innerHTML = '';
  }

  function explainXiangqiAIMove(move, boardBefore, aiSymbol) {
    const piece = boardBefore[move.fromRow]?.[move.fromCol];
    const captured = boardBefore[move.toRow]?.[move.toCol];
    const pInfo = XQ.PIECE_LABELS[piece] || { vi: 'Quân' };
    const capInfo = captured ? XQ.PIECE_LABELS[captured] : null;
    const notation =
      typeof XQ.formatMoveNotation === 'function'
        ? XQ.formatMoveNotation(piece, move.fromRow, move.fromCol, move.toRow, move.toCol, captured)
        : `${pInfo.vi}`;
    const type = piece ? piece[1] : '';
    const isRed = aiSymbol === 'r';
    const opp = XQ.opponentOf(aiSymbol);

    // Check post-move status (state.board already updated)
    const isCheckmate = state.status === 'finished' && state.winner === aiSymbol;
    const givesCheck = Boolean(state.inCheck === opp);
    const wasInCheck = XQ.isInCheck(boardBefore, aiSymbol);

    let tag = notation;
    let title = `${pInfo.vi} đi ${notation}`;
    let reason = 'Cải thiện vị trí quân, mở rộng tầm kiểm soát và chuẩn bị phối hợp tấn công.';
    let tip = 'Hãy giữ vững trục giữa và nhanh chóng xuất Xe – Mã phản công.';

    if (isCheckmate) {
      tag = '💀 TUYỆT SÁT';
      title = `${notation} — Chiếu bí tuyệt sát!`;
      reason = 'Tướng của bạn đã hết sạch đường chạy và không có quân che chắn hợp lệ.';
      tip = 'Lần sau hãy giữ Sĩ/Tượng bảo vệ mặt Tướng và tránh để Xe/Pháo đối phương áp sát đáy cung.';
    } else if (type === 'C' && move.toCol === 4 && (move.fromRow === 7 || move.fromRow === 2) && move.fromCol !== 4) {
      // Check if another friendly cannon is already on col 4 -> Trùng Pháo!
      let otherCannonCol4 = false;
      for (let r = 0; r < XQ.ROWS; r++) {
        if (r !== move.toRow && state.board[r][4] === aiSymbol + 'C') otherCannonCol4 = true;
      }
      if (otherCannonCol4) {
        tag = '🔥 BẪY TRÙNG PHÁO';
        title = `${notation} — Lập thế Trùng Pháo (Pháo lồng)!`;
        reason = 'AI xếp 2 Pháo cùng trục giữa nhắm thẳng Tướng để khóa chết Sĩ và tạo đòn chiếu bí cực nhanh.';
        tip = 'Cảnh giác! Hãy nhảy Mã giữ trung lộ, lên Sĩ/Tượng đúng lúc hoặc đưa Xe/Pháo chắn ngang trục giữa.';
      } else {
        tag = '🎯 PHÁO ĐẦU';
        title = `${notation} — Khai cuộc Pháo Đầu công trung lộ!`;
        reason = 'Đóng Pháo vào lộ 5 nhắm thẳng Tốt đầu và Tướng, ép đối phương phải phòng thủ ngay từ nước đầu.';
        tip = 'Nên nhảy Mã (Bình Phong Mã) để giữ Tốt đầu, tuyệt đối không bỏ trống lộ 5!';
      }
    } else if (type === 'C' && move.toCol === 4 && captured && captured[1] === 'P') {
      tag = '⚡ CHÉM TỐT ĐẦU';
      title = `${notation} — Pháo ăn Tốt giữa chiếu Tướng!`;
      reason = 'Bạn để hở Tốt đầu không có Mã bảo vệ nên AI lập tức chém vào trung lộ, vừa lời quân vừa ép Tướng mất thế.';
      tip = 'Lên Sĩ hoặc Tượng cẩn thận (tránh để Sĩ làm ngòi cho Pháo AI chiếu bí nước sau!).';
    } else if (type === 'H' && ((isRed && ((move.toRow === 2 && (move.toCol === 3 || move.toCol === 5)) || (move.toRow === 1 && (move.toCol === 2 || move.toCol === 6)))) || (!isRed && ((move.toRow === 7 && (move.toCol === 3 || move.toCol === 5)) || (move.toRow === 8 && (move.toCol === 2 || move.toCol === 6)))))) {
      tag = '🐴 NGỌA TÀO MÃ';
      title = `${notation} — Nhảy Mã Ngọa Tào áp sát cung Tướng!`;
      reason = 'Vị trí tử huyệt sát góc cung Tướng, đe dọa chiếu bí liên hoàn kết hợp cùng Xe hoặc Pháo.';
      tip = 'Tìm cách đuổi hoặc đổi ngay con Mã này trước khi Xe/Pháo AI lao vào phối hợp!';
    } else if (type === 'R' && ((isRed && move.toRow <= 3 && move.fromRow > 3) || (!isRed && move.toRow >= 6 && move.fromRow < 6))) {
      tag = '⚔️ QUÁ HÀ XA';
      title = `${notation} — Xe sang sông đè sân!`;
      reason = 'Đưa Xe qua hà chiếm tuyến trọng yếu để ghim Mã/Pháo và gây áp lực trực diện lên hàng thủ.';
      tip = 'Dùng Pháo hoặc Xe đối đầu để tranh đường ngang, tránh để Xe AI tự do ăn Tốt hoặc khóa Mã.';
    } else if (type === 'R' && ((isRed && move.fromRow === 9 && move.toRow === 9) || (!isRed && move.fromRow === 0 && move.toRow === 0))) {
      tag = '♜ TRỰC XA';
      title = `${notation} — Xuất Xe ra lộ thông thoáng`;
      reason = 'Đưa quân mạnh nhất (Xe) vào cuộc chiến thật sớm để giành thế chủ động.';
      tip = 'Bạn cũng nên nhanh chóng đưa Xe của mình ra lộ mở để không bị lép vế.';
    } else if (type === 'H' && ((isRed && move.fromRow === 9 && move.toRow === 7) || (!isRed && move.fromRow === 0 && move.toRow === 2))) {
      tag = '🐴 CHÍNH MÃ';
      title = `${notation} — Nhảy Mã bảo vệ trung lộ & mở đường Xe`;
      reason = 'Vừa bảo vệ Tốt đầu khỏi Pháo Đầu, vừa nhường góc cho Xe xuất trận ngay nước sau.';
      tip = 'Nhớ kiểm soát chân Mã (không để quân đối phương cản chân Mã của bạn).';
    } else if (type === 'P' && move.toCol === 4) {
      tag = '⬆️ TRUNG BINH';
      title = `${notation} — Đẩy Tốt giữa đột phá`;
      reason = 'Mở thông trục giữa cho Pháo Đầu và Mã lao lên tấn công trực diện vào cung Tướng.';
      tip = 'Củng cố trung lộ bằng Mã hoặc Tượng để chặn mũi nhọn này.';
    } else if (givesCheck) {
      tag = '⚠️ CHIẾU TƯỚNG';
      title = `${notation} — Chiếu Tướng ép nhịp!`;
      reason = 'Buộc bạn phải ưu tiên cứu Tướng, giúp AI giữ quyền chủ động và có thể tạo thế chiếu bí liên hoàn.';
      tip = 'Kiểm tra kỹ xem có thể ăn quân chiếu hoặc che chắn bằng quân có bảo vệ hay không.';
    } else if (wasInCheck) {
      tag = '🛡️ THOÁT CHIẾU';
      title = `${notation} — Hóa giải nước chiếu`;
      reason = 'AI ưu tiên giải vây cho Tướng an toàn trước khi tổ chức phản công.';
      tip = 'Tiếp tục duy trì sức ép nếu các quân tấn công của bạn vẫn đang phối hợp tốt!';
    } else if (capInfo) {
      tag = `💥 ĂN ${capInfo.vi.toUpperCase()}`;
      title = `${notation} — Ăn quân ${capInfo.vi}!`;
      reason = `AI chớp thời cơ ăn quân ${capInfo.vi} để gia tăng lợi thế chất quân trên bàn cờ.`;
      tip = 'Kiểm tra xem bạn có thể ăn lại quân AI hoặc phản công vào điểm yếu khác không.';
    }

    return { tag, title, reason, tip };
  }

  function recordAICoachExplanation(gameType, move, boardBefore, aiSymbol) {
    if (state.mode !== 'ai' || !els.aiCoachLatest) return;
    let info = null;

    if (gameType === 'xiangqi') {
      info = explainXiangqiAIMove(move, boardBefore, aiSymbol);
    } else if (gameType === 'chess') {
      const piece = boardBefore[move.fromRow]?.[move.fromCol];
      const cap = boardBefore[move.toRow]?.[move.toCol];
      const pName = CH.PIECE_INFO[piece]?.vi || 'Quân';
      const cName = cap ? CH.PIECE_INFO[cap]?.vi : null;
      const isMate = state.status === 'finished' && state.winner === aiSymbol;
      info = {
        tag: isMate ? '💀 CHIẾU HẾT' : state.inCheck ? '⚠️ CHIẾU VUA' : cName ? `💥 ĂN ${cName.toUpperCase()}` : '♟️ PHÁT TRIỂN',
        title: `${pName} đi ${String.fromCharCode(97 + move.toCol)}${8 - move.toRow}`,
        reason: isMate
          ? 'AI hoàn tất đòn chiếu hết — Vua của bạn không còn ô thoát!'
          : state.inCheck
            ? 'Chiếu Vua để ép nhịp và mở đường cho các quân nặng áp sát.'
            : cName
              ? `Ăn quân ${cName} để giành ưu thế vật chất.`
              : 'Kiểm soát trung tâm và mở đường cho Tượng, Xe, Hậu tham chiến.',
        tip: 'Chú ý bảo vệ Vua (nhập thành sớm) và kiểm soát 4 ô trung tâm d4, d5, e4, e5.',
      };
    } else if (gameType === 'caro') {
      const coord = toCoordLabel(move.row, move.col);
      info = {
        tag: state.winner === aiSymbol ? '🏆 5 QUÂN' : `⭕ Ô ${coord}`,
        title: `Đánh vào ô ${coord}`,
        reason:
          state.winner === aiSymbol
            ? 'AI hoàn thành chuỗi 5 quân liên tiếp giành chiến thắng!'
            : 'Vừa chặn mũi tấn công của bạn vừa mở rộng chuỗi 3–4 quân hai đầu thoáng.',
        tip: 'Hãy ưu tiên chặn ngay các hàng 3 thoáng 2 đầu trước khi AI tạo thế nước đôi (4×3)!',
      };
    } else if (gameType === 'go') {
      info = {
        tag: move?.pass ? '⏭️ BỎ LƯỢT' : '⚫ ĐI QUÂN',
        title: move?.pass ? 'AI chọn Bỏ lượt (Pass)' : `Đặt quân tại (${move.row + 1}, ${move.col + 1})`,
        reason: move?.pass
          ? 'AI đánh giá bàn cờ đã định hình lãnh thổ, sẵn sàng tính điểm.'
          : 'Mở rộng đất, bảo vệ khí cho đám quân hoặc đe dọa vây bắt quân yếu.',
        tip: 'Luôn để ý số khí của đám quân để tránh bị vây ăn (Atari)!',
      };
    }

    if (!info) return;
    if (els.aiCoachTag) els.aiCoachTag.textContent = info.tag;
    els.aiCoachLatest.innerHTML = `
      <div class="ai-coach-title">${escapeHtml(info.title)}</div>
      <div class="ai-coach-reason">${escapeHtml(info.reason)}</div>
      <div class="ai-coach-tip">💡 <em>${escapeHtml(info.tip)}</em></div>
    `;
    if (els.aiCoachLog) {
      const item = document.createElement('div');
      item.className = 'ai-coach-log-item';
      item.innerHTML = `<span class="mono ai-coach-step">#${state.moves.length}</span> <strong>${escapeHtml(info.tag)}</strong> — ${escapeHtml(info.reason)}`;
      els.aiCoachLog.prepend(item);
      while (els.aiCoachLog.children.length > 8) {
        els.aiCoachLog.lastElementChild.remove();
      }
    }
  }

  function triggerAIMove() {
    state.aiThinking = true;
    renderBoard();
    renderHUD();

    const [first, second] = sideKeys();
    const aiSymbol = state.mySymbol === first ? second : first;
    const thinkDelay = state.gameType === 'caro' ? 220 : 420;
    const expectedGameType = state.gameType;
    const expectedMoveCount = state.moves.length;

    setTimeout(() => {
      if (state.mode !== 'ai' || state.status !== 'playing') {
        state.aiThinking = false;
        return;
      }

      const boardCopy = state.board.map((r) => r.slice());
      computeAIMoveAsync({
        gameType: state.gameType,
        board: boardCopy,
        chessMeta: state.chessMeta,
        aiSymbol,
        difficulty: state.aiDifficulty,
        rule: state.rule,
        goPrevHash: state.goPrevHash,
      }).then((move) => {
        if (
          state.mode !== 'ai' ||
          state.status !== 'playing' ||
          state.gameType !== expectedGameType ||
          state.moves.length !== expectedMoveCount
        ) {
          state.aiThinking = false;
          return;
        }

        if (state.gameType === 'xiangqi') {
          if (!move) {
            state.aiThinking = false;
            renderHUD();
            return;
          }
          state.aiPicked = [move.fromRow, move.fromCol];
          state.animating = true;
          renderXiangqiBoard();

          setTimeout(() => {
            if (state.mode !== 'ai' || state.status !== 'playing') {
              state.aiPicked = null;
              state.animating = false;
              state.aiThinking = false;
              return;
            }
            const piece = state.board[move.fromRow][move.fromCol];
            const info = XQ.PIECE_LABELS[piece];
            const colorCls = piece[0] === 'r' ? 'red' : 'black';
            const fView = xqBoardToView(move.fromRow, move.fromCol);
            const tView = xqBoardToView(move.toRow, move.toCol);
            state.aiPicked = null;
            animateBoardSlide(
              els.xqBoardInner,
              XQ.ROWS,
              XQ.COLS,
              fView,
              tView,
              xqCellNodes[fView[0]]?.[fView[1]],
              `<div class="xq-piece ${colorCls}"><span class="xq-piece-han">${info.han}</span><span class="xq-piece-vi">${info.vi}</span></div>`,
              'xq-moving-piece',
              420,
              () => {
                state.animating = false;
                state.aiThinking = false;
                if (state.mode === 'ai' && state.status === 'playing') {
                  const snapBefore = state.board.map((r) => r.slice());
                  applyOfflineXiangqiMove(move.fromRow, move.fromCol, move.toRow, move.toCol, aiSymbol);
                  recordAICoachExplanation('xiangqi', move, snapBefore, aiSymbol);
                }
              }
            );
          }, 300);
          return;
        }

        if (state.gameType === 'chess') {
          if (!move) {
            state.aiThinking = false;
            renderHUD();
            return;
          }
          state.aiPicked = [move.fromRow, move.fromCol];
          state.animating = true;
          renderChessBoard();

          setTimeout(() => {
            if (state.mode !== 'ai' || state.status !== 'playing') {
              state.aiPicked = null;
              state.animating = false;
              state.aiThinking = false;
              return;
            }
            const piece = state.board[move.fromRow][move.fromCol];
            const info = CH.PIECE_INFO[piece];
            const fView = chessBoardToView(move.fromRow, move.fromCol);
            const tView = chessBoardToView(move.toRow, move.toCol);
            state.aiPicked = null;
            animateBoardSlide(
              els.chessBoardInner,
              CH.SIZE,
              CH.SIZE,
              fView,
              tView,
              chessCellNodes[fView[0]]?.[fView[1]],
              `<img class="chess-piece-img" src="/assets/chess/${piece}.png?v=3" alt="${info?.vi || piece}" draggable="false" />`,
              'chess-moving-piece',
              400,
              () => {
                state.animating = false;
                state.aiThinking = false;
                if (state.mode === 'ai' && state.status === 'playing') {
                  const snapBefore = state.board.map((r) => r.slice());
                  applyOfflineChessMove(move.fromRow, move.fromCol, move.toRow, move.toCol, aiSymbol);
                  recordAICoachExplanation('chess', move, snapBefore, aiSymbol);
                }
              }
            );
          }, 280);
          return;
        }

        if (state.gameType === 'go') {
          state.aiThinking = false;
          const snapBefore = state.board.map((r) => r.slice());
          if (!move || move.pass) applyOfflineGoPass(aiSymbol);
          else applyOfflineGoMove(move.row, move.col, aiSymbol);
          recordAICoachExplanation('go', move || { pass: true }, snapBefore, aiSymbol);
          return;
        }

        // Caro
        state.aiThinking = false;
        if (move) {
          const snapBefore = state.board.map((r) => r.slice());
          applyOfflineCaroMove(move.row, move.col, aiSymbol);
          recordAICoachExplanation('caro', move, snapBefore, aiSymbol);
        }
      });
    }, thinkDelay);
  }

  // ===== OFFLINE STARTERS =====
  function resetOfflineBoard() {
    const gt = state.gameType;
    const [first, second] = sideKeys(gt);
    state.moves = [];
    state.turn = first;
    state.status = 'playing';
    state.winner = null;
    state.winLine = [];
    state.winReason = null;
    state.captured = { [first]: [], [second]: [] };
    state.inCheck = null;
    state.chessMeta = null;
    state.goCaptures = { b: 0, w: 0 };
    state.goPrevHash = null;
    state.goPassCount = 0;
    state.goScore = null;
    state.selected = null;
    state.legalTargets = [];
    state.aiPicked = null;
    state.animating = false;
    state.aiThinking = false;

    if (gt === 'xiangqi') {
      state.board = XQ.createInitialBoard();
    } else if (gt === 'chess') {
      const init = CH.createInitialState();
      state.board = init.board;
      state.chessMeta = { castling: init.castling, enPassant: init.enPassant };
    } else if (gt === 'go') {
      state.board = GO.createBoard(state.boardSize);
    } else {
      state.board = createBoard(BOARD_SIZE);
    }
  }

  function startAIGame() {
    const gt = state.lobbyGame;
    const [first, second] = sideKeys(gt);
    const name = getPlayerName();
    state.gameType = gt;
    state.rule = gt === 'caro' ? els.aiRuleSelect.value : 'standard';
    if (gt === 'go') state.boardSize = Number(els.aiGoSizeSelect.value) === 13 ? 13 : 9;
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

    if (state.mySymbol === second) triggerAIMove();
  }

  function startLocalGame() {
    const gt = state.lobbyGame;
    const [first, second] = sideKeys(gt);
    state.gameType = gt;
    state.rule = gt === 'caro' ? els.localRuleSelect.value : 'standard';
    if (gt === 'go') state.boardSize = Number(els.localGoSizeSelect.value) === 13 ? 13 : 9;
    state.mySymbol = first;
    state.players = {
      [first]: { name: `Bên ${sideLabel(first, gt)}`, score: 0 },
      [second]: { name: `Bên ${sideLabel(second, gt)}`, score: 0 },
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
    state.boardSize = room.boardSize || 9;
    state.turnLimit = room.turnLimit;
    state.timeLeft = room.timeLeft;
    state.status = room.status;
    state.turn = room.turn;
    state.board = room.board;
    state.moves = room.moves;
    state.winner = room.winner;
    state.winLine = room.winLine || [];
    state.winReason = room.winReason;
    state.captured = room.captured || {};
    state.inCheck = room.inCheck || null;
    state.chessMeta = room.chessMeta || null;
    state.goCaptures = room.goCaptures || { b: 0, w: 0 };
    state.goPrevHash = room.goPrevHash || null;
    state.goPassCount = room.goPassCount || 0;
    state.goScore = room.goScore || null;
    state.players = room.players;
    state.rematchVotes = room.rematchVotes || [];
    state.pendingUndo = room.pendingUndo || null;
    state.selected = null;
    state.legalTargets = [];

    if (!isInitial) {
      if (state.moves.length > prevMoveCount) {
        const last = state.moves[state.moves.length - 1];
        if (state.gameType === 'xiangqi' || state.gameType === 'chess') {
          if (state.inCheck) SFX.playCheck();
          else if (last.captured) SFX.playCapture();
          else SFX.playStone(last.player === sideKeys()[0]);
        } else if (state.gameType === 'go') {
          if (last.capturedCount > 0) SFX.playCapture();
          else if (!last.pass) SFX.playStone(last.player === 'b');
        } else {
          SFX.playStone(last.player === 'X');
        }
      }
      if (prevStatus !== 'finished' && state.status === 'finished') {
        if (state.winner === state.mySymbol) SFX.playWin();
        else if (state.winner && state.winner !== 'DRAW') SFX.playLose();
        settleMatchCoins(state.winner);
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
      const gt = r.gameType || 'caro';
      const row = document.createElement('div');
      row.className = 'room-row';
      const gameTag = `<span class="game-tag ${gt}">${gameDisplayName(gt)}</span>`;
      const metaDetail =
        gt === 'caro'
          ? r.rule === 'block2'
            ? 'Chặn 2 đầu'
            : 'Tự do'
          : gt === 'go'
            ? `Bàn ${r.boardSize || 9}×${r.boardSize || 9}`
            : 'Luật chuẩn';
      const timeText = r.turnLimit > 0 ? `${r.turnLimit}s/lượt` : 'Không giới hạn';
      row.innerHTML = `
        <div class="room-row-info">
          <span class="room-row-title">${gameTag} ${escapeHtml(r.hostName)} <span class="mono muted">#${r.code}</span></span>
          <span class="room-row-meta">${metaDetail} · ${timeText}</span>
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
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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
      const urlRoom = new URLSearchParams(window.location.search).get('room');
      if (urlRoom && !state.mode) joinRoomByCode(urlRoom);
    });
    socket.on('disconnect', () => {
      els.connectionDot.className = 'status-dot offline';
      els.connectionText.textContent = 'Mất kết nối';
    });
    socket.on('serverStats', ({ online }) => {
      els.onlineCountPill.textContent = `${online} người trực tuyến`;
    });
    socket.on('visitorAssigned', (v) => {
      if (v && v.name) {
        activeIdentityId = v.clientId || MY_CLIENT_ID;
        state.myPlayerName = v.name;
        state.myAnimal = v.animal || '🐾';
        if (els.userDisplayName) els.userDisplayName.textContent = v.name;
        if (els.userAnimalIcon) els.userAnimalIcon.textContent = state.myAnimal;
        if (v.accountId && v.identifier) {
          loggedInIdentifier = v.identifier;
          updateAuthUI();
          if (v.eggData && window.EggGame) {
            window.EggGame.loadFromAccount(v.eggData);
          }
        } else if (!authToken) {
          loggedInIdentifier = null;
          updateAuthUI();
        }
        try {
          localStorage.setItem(
            'congtua_profile_v1',
            JSON.stringify({ name: v.name, animal: state.myAnimal })
          );
        } catch (_e) {}
      }
    });
    socket.on('accountDataSync', (eggData) => {
      if (window.EggGame && eggData) {
        window.EggGame.loadFromAccount(eggData);
      }
    });
    socket.on('visitorsUpdate', (list) => {
      if (window.BgRoamers) {
        window.BgRoamers.syncVisitors(list, activeIdentityId);
      }
    });
    socket.on('rarePetsUpdate', (pets) => {
      if (window.BgRoamers) {
        window.BgRoamers.syncRarePets(pets);
      }
    });
    socket.on('globalAnnouncement', ({ text }) => {
      if (text) showToast(text);
    });
    socket.on('publicRooms', (list) => renderPublicRooms(list));
    socket.on('roomState', (room) => {
      if (state.mode === 'online') applyServerRoomState(room, false);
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
    socket.on('systemMessage', ({ text }) => appendChatMessage({ system: true, text }));
  }

  // ===== UI LISTENERS =====
  els.switchBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (state.mode) switchToLobby();
      setLobbyGame(btn.dataset.game);
    });
  });

  if (els.brainTabBtns) {
    els.brainTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.mode) switchToLobby();
        setLobbyGame(btn.dataset.game);
      });
    });
  }

  // Name is server-assigned and read-only in top-right badge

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
        rule: gt === 'caro' ? els.createRuleSelect.value : 'standard',
        boardSize: gt === 'go' ? Number(els.createGoSizeSelect.value) : null,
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
      rule: state.lobbyGame === 'caro' ? els.quickRuleSelect.value : 'standard',
      boardSize: state.lobbyGame === 'go' ? Number(els.quickGoSizeSelect.value) : null,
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

  els.btnGoPass.addEventListener('click', () => {
    if (state.gameType !== 'go' || !canLocalUserMove()) return;
    if (state.mode === 'online') {
      socket.emit('passTurn');
      return;
    }
    applyOfflineGoPass(state.turn);
    if (state.mode === 'ai' && state.status === 'playing' && state.turn !== state.mySymbol) {
      triggerAIMove();
    }
  });

  els.btnUndo.addEventListener('click', () => {
    if (state.mode === 'online') {
      socket.emit('requestUndo');
      showToast('Đã gửi yêu cầu đi lại cho đối thủ.');
      return;
    }
    if (state.status !== 'playing' || state.moves.length === 0 || state.aiThinking || state.animating) return;

    const steps = state.mode === 'ai' ? (state.moves.length >= 2 ? 2 : 1) : 1;
    for (let i = 0; i < steps; i++) {
      const last = state.moves.pop();
      if (!last) break;
      if (state.gameType === 'xiangqi') {
        state.board[last.fromRow][last.fromCol] = last.piece;
        state.board[last.toRow][last.toCol] = last.captured || null;
        if (last.captured) state.captured[last.player].pop();
      } else if (state.gameType === 'chess') {
        state.board = last.prevSnapshot.board;
        state.chessMeta = {
          castling: last.prevSnapshot.castling,
          enPassant: last.prevSnapshot.enPassant,
        };
        if (last.captured) state.captured[last.player].pop();
      } else if (state.gameType === 'go') {
        state.board = last.prevBoard;
        state.goPrevHash = last.prevGoPrevHash;
        state.goPassCount = last.prevPassCount;
        state.goCaptures[last.player] -= last.capturedCount || 0;
      } else {
        state.board[last.row][last.col] = null;
      }
      state.turn = last.player;
    }
    if (state.mode === 'ai') state.turn = state.mySymbol;
    if (state.gameType === 'xiangqi') {
      state.inCheck = XQ.isInCheck(state.board, state.turn) ? state.turn : null;
    } else if (state.gameType === 'chess') {
      state.inCheck = CH.isInCheck(state.board, state.turn) ? state.turn : null;
    }
    state.selected = null;
    state.legalTargets = [];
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
      settleMatchCoins(winner);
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
    if (state.mode === 'ai' && state.mySymbol === second) triggerAIMove();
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

  // ===== ACCOUNT AUTH (EMAIL / PHONE) =====
  let authMode = 'login'; // 'login' | 'register'

  function updateAuthUI() {
    const isLoggedIn = Boolean(loggedInIdentifier);
    if (els.btnAuth) {
      els.btnAuth.textContent = isLoggedIn ? 'Tài khoản' : 'Đăng nhập';
    }
    if (els.authGuestPane) els.authGuestPane.classList.toggle('hidden', isLoggedIn);
    if (els.authLoggedInPane) els.authLoggedInPane.classList.toggle('hidden', !isLoggedIn);
    if (els.authAccountIdentifier) {
      els.authAccountIdentifier.textContent = loggedInIdentifier || '';
    }
  }

  function setAuthTab(mode) {
    authMode = mode;
    const isLogin = mode === 'login';
    els.tabAuthLogin.classList.toggle('active', isLogin);
    els.tabAuthLogin.setAttribute('aria-selected', String(isLogin));
    els.tabAuthRegister.classList.toggle('active', !isLogin);
    els.tabAuthRegister.setAttribute('aria-selected', String(!isLogin));
    els.btnAuthSubmit.textContent = isLogin ? 'Đăng nhập' : 'Đăng ký tài khoản';
    els.authError.classList.add('hidden');
  }

  function reconnectWithToken(newToken) {
    authToken = newToken || '';
    if (authToken) localStorage.setItem(AUTH_TOKEN_KEY, authToken);
    else localStorage.removeItem(AUTH_TOKEN_KEY);

    if (socket) {
      socket.auth = {
        token: authToken,
        clientId: MY_CLIENT_ID,
        preferredName: state.myPlayerName || '',
        preferredAnimal: state.myAnimal || '',
      };
      socket.disconnect();
      socket.connect();
    }
  }

  if (els.btnAuth) {
    els.btnAuth.addEventListener('click', () => {
      updateAuthUI();
      if (els.authError) els.authError.classList.add('hidden');
      if (els.authDialog && typeof els.authDialog.showModal === 'function') {
        els.authDialog.showModal();
      }
    });
  }
  if (els.btnCloseAuth) els.btnCloseAuth.addEventListener('click', () => els.authDialog.close());
  if (els.authDialog) {
    els.authDialog.addEventListener('click', (e) => {
      if (e.target === els.authDialog) els.authDialog.close();
    });
  }
  if (els.tabAuthLogin) els.tabAuthLogin.addEventListener('click', () => setAuthTab('login'));
  if (els.tabAuthRegister) els.tabAuthRegister.addEventListener('click', () => setAuthTab('register'));

  if (els.authForm) {
    els.authForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      els.authError.classList.add('hidden');
      const identifier = els.authIdentifierInput.value.trim();
      const password = els.authPasswordInput.value;

      const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const body =
        authMode === 'register'
          ? {
              identifier,
              password,
              currentName: state.myPlayerName,
              currentAnimal: state.myAnimal,
              currentEggData: window.EggGame ? window.EggGame.getSaveData() : null,
            }
          : { identifier, password };

      els.btnAuthSubmit.disabled = true;
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          els.authError.textContent = data.error || 'Có lỗi xảy ra, vui lòng thử lại.';
          els.authError.classList.remove('hidden');
          return;
        }
        loggedInIdentifier = data.user.identifier;
        if (data.user.eggData && window.EggGame) {
          window.EggGame.loadFromAccount(data.user.eggData);
        }
        reconnectWithToken(data.token);
        updateAuthUI();
        els.authPasswordInput.value = '';
        els.authDialog.close();
        showToast(
          authMode === 'register'
            ? `Đăng ký thành công! Đã lưu tài khoản ${data.user.identifier}.`
            : `Chào mừng ${data.user.name} quay trở lại!`
        );
      } catch (_err) {
        els.authError.textContent = 'Không kết nối được tới máy chủ.';
        els.authError.classList.remove('hidden');
      } finally {
        els.btnAuthSubmit.disabled = false;
      }
    });
  }

  if (els.btnLogout) {
    els.btnLogout.addEventListener('click', () => {
      loggedInIdentifier = null;
      reconnectWithToken('');
      updateAuthUI();
      els.authDialog.close();
      showToast('Đã đăng xuất khỏi tài khoản.');
    });
  }

  // ===== PWA SERVICE WORKER & INSTALL PROMPT =====
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }

  let deferredInstallPrompt = null;
  const btnInstallPwa = document.getElementById('btnInstallPwa');
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  const isIos = /iphone|ipad|ipod/i.test(window.navigator.userAgent);

  if (btnInstallPwa && !isStandalone) {
    if (isIos) {
      btnInstallPwa.classList.remove('hidden');
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      btnInstallPwa.classList.remove('hidden');
    });
    btnInstallPwa.addEventListener('click', async () => {
      if (deferredInstallPrompt) {
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        if (choice && choice.outcome === 'accepted') {
          btnInstallPwa.classList.add('hidden');
          showToast('Đã cài đặt CôngTúaOnline ra màn hình chính!');
        }
      } else if (isIos) {
        showToast('Trên iPhone: bấm nút Chia sẻ (↑) ở thanh dưới → chọn "Thêm vào MH chính".');
      }
    });
    window.addEventListener('appinstalled', () => {
      btnInstallPwa.classList.add('hidden');
    });
  }

  // Initialize
  loadSavedName();
  initCaroBoardDOM();
  initXiangqiBoardDOM();
  initChessBoardDOM();
  if (window.EggGame) {
    window.EggGame.init({ socket, showToast });
  }
  if (window.KingdomGame) {
    window.KingdomGame.init({
      socket,
      showToast,
      adjustCoins: (delta) => (window.EggGame ? window.EggGame.adjustCoins(delta) : 0),
      getCoins: () => (window.EggGame ? window.EggGame.getSaveData()?.coins || 0 : 0),
      onDuelStart: ({ code, symbol, gameType, seatName, room }) => {
        state.mySymbol = symbol;
        state.roomCode = code;
        els.chatMessages.innerHTML = '';
        switchToArena('online', gameType || 'caro');
        applyServerRoomState(room, true);
        showToast(`⚔️ Lôi Đài tranh chức ${seatName} bắt đầu!`);
      },
    });
  }
  setLobbyGame('caro');
})();
