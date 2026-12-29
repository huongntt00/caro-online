const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const { Pool } = require('pg');
const {
  BOARD_SIZE,
  createBoard,
  inBounds,
  checkWin,
  isBoardFull,
} = require('./shared/gameLogic');
const XQ = require('./shared/xiangqiLogic');
const CH = require('./shared/chessLogic');
const GO = require('./shared/goLogic');
const KD = require('./shared/kingdomData');

const PORT = process.env.PORT || 3000;
const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
});

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/shared', express.static(path.join(__dirname, 'shared')));

// ===== ACCOUNT AUTH & CLOUD SYNC (Email / Phone + Password) =====
// Supports permanent PostgreSQL via DATABASE_URL (Neon / Supabase / Render Postgres) with local JSON fallback.
const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const KINGDOM_FILE = path.join(DATA_DIR, 'kingdom.json');
const SESSION_SECRET = process.env.SESSION_SECRET || 'congtuaonline_session_secret_v1';
const DATABASE_URL = (process.env.DATABASE_URL || '').trim();

const pgPool = DATABASE_URL
  ? new Pool({
      connectionString: DATABASE_URL,
      ssl: { rejectUnauthorized: false },
    })
  : null;
let dbMode = 'file';

const usersByIdentifier = new Map(); // normalized email/phone -> user record
const usersById = new Map(); // accountId -> user record

function loadUsersFromDisk() {
  try {
    if (!fs.existsSync(USERS_FILE)) return;
    const raw = fs.readFileSync(USERS_FILE, 'utf8');
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      for (const u of arr) {
        if (u && u.accountId && u.identifier) {
          usersByIdentifier.set(u.identifier, u);
          usersById.set(u.accountId, u);
        }
      }
    }
  } catch (err) {
    console.error('Failed to load users.json:', err.message);
  }
}

function saveUsersToDisk() {
  if (pgPool && dbMode === 'postgres') return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${USERS_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(Array.from(usersById.values()), null, 2), 'utf8');
    fs.renameSync(tmp, USERS_FILE);
  } catch (err) {
    console.error('Failed to save users.json:', err.message);
  }
}

async function persistUser(user) {
  if (pgPool && dbMode === 'postgres') {
    try {
      await pgPool.query(
        `INSERT INTO users (account_id, identifier, password_hash, name, animal, egg_data, created_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
         ON CONFLICT (account_id) DO UPDATE SET
           name = EXCLUDED.name,
           animal = EXCLUDED.animal,
           egg_data = EXCLUDED.egg_data`,
        [
          user.accountId,
          user.identifier,
          user.passwordHash,
          user.name,
          user.animal,
          JSON.stringify(user.eggData || null),
          user.createdAt || Date.now(),
        ]
      );
    } catch (err) {
      console.error('PostgreSQL persistUser error:', err.message);
    }
    return;
  }
  saveUsersToDisk();
}

async function initUserStore() {
  if (!pgPool) {
    loadUsersFromDisk();
    dbMode = 'file';
    return;
  }
  try {
    await pgPool.query(`
      CREATE TABLE IF NOT EXISTS users (
        account_id TEXT PRIMARY KEY,
        identifier TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        animal TEXT NOT NULL,
        egg_data JSONB,
        created_at BIGINT NOT NULL
      )
    `);
    const res = await pgPool.query(
      'SELECT account_id, identifier, password_hash, name, animal, egg_data, created_at FROM users'
    );
    for (const row of res.rows) {
      const u = {
        accountId: row.account_id,
        identifier: row.identifier,
        passwordHash: row.password_hash,
        name: row.name,
        animal: row.animal,
        eggData: row.egg_data || null,
        createdAt: Number(row.created_at) || Date.now(),
      };
      usersByIdentifier.set(u.identifier, u);
      usersById.set(u.accountId, u);
    }
    dbMode = 'postgres';
    console.log(`PostgreSQL connected: loaded ${usersById.size} user(s).`);
  } catch (err) {
    console.error('PostgreSQL init failed, falling back to local file:', err.message);
    loadUsersFromDisk();
    dbMode = 'file';
  }
}

// ===== VƯƠNG QUỐC VÔ TRI (KINGDOM ENGINE & PERSISTENCE) =====
const kingdomState = {
  seats: {}, // seatId -> { clientId, name, animal, since, shieldedUntil }
  citizens: {}, // clientId -> { clientId, name, animal, role, merit, prestige, spouseId, spouseName, parentId, parentName, childrenIds, lastPatrolAt, lastTriviaAt, lastTributeAt, lastSalaryDate }
  chronicle: [
    {
      text: '🏯 Vương Quốc Vô Tri khai mở! Ngai vàng Hoàng Đế và 29 ghế Hoàng Tộc / Quân Thần đang chờ anh hùng tranh đoạt.',
      type: 'royal',
      ts: Date.now(),
    },
  ],
  chat: [],
  decree: null,
};

const pendingKingdomChallenges = new Map(); // challengeId -> challenge obj
const pendingMarriageProposals = new Map(); // proposalId -> proposal obj
let kingdomSaveTimer = null;

function vnTodayKey() {
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

function loadKingdomFromDisk() {
  try {
    if (!fs.existsSync(KINGDOM_FILE)) return;
    const data = JSON.parse(fs.readFileSync(KINGDOM_FILE, 'utf8'));
    if (data && typeof data === 'object') {
      if (data.seats) kingdomState.seats = data.seats;
      if (data.citizens) kingdomState.citizens = data.citizens;
      if (Array.isArray(data.chronicle) && data.chronicle.length) kingdomState.chronicle = data.chronicle;
      if (Array.isArray(data.chat)) kingdomState.chat = data.chat;
      if (data.decree !== undefined) kingdomState.decree = data.decree;
    }
  } catch (err) {
    console.error('Failed to load kingdom.json:', err.message);
  }
}

function schedulePersistKingdom() {
  if (kingdomSaveTimer) return;
  kingdomSaveTimer = setTimeout(async () => {
    kingdomSaveTimer = null;
    if (pgPool && dbMode === 'postgres') {
      try {
        await pgPool.query(
          `INSERT INTO kingdom_state (id, payload, updated_at)
           VALUES ('main', $1::jsonb, $2)
           ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = EXCLUDED.updated_at`,
          [JSON.stringify(kingdomState), Date.now()]
        );
      } catch (err) {
        console.error('PostgreSQL persistKingdom error:', err.message);
      }
      return;
    }
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const tmp = `${KINGDOM_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(kingdomState, null, 2), 'utf8');
      fs.renameSync(tmp, KINGDOM_FILE);
    } catch (err) {
      console.error('Failed to save kingdom.json:', err.message);
    }
  }, 500);
}

async function initKingdomStore() {
  if (pgPool && dbMode === 'postgres') {
    try {
      await pgPool.query(`
        CREATE TABLE IF NOT EXISTS kingdom_state (
          id TEXT PRIMARY KEY,
          payload JSONB NOT NULL,
          updated_at BIGINT NOT NULL
        )
      `);
      const res = await pgPool.query(`SELECT payload FROM kingdom_state WHERE id = 'main'`);
      if (res.rows.length > 0 && res.rows[0].payload) {
        const data = res.rows[0].payload;
        if (data.seats) kingdomState.seats = data.seats;
        if (data.citizens) kingdomState.citizens = data.citizens;
        if (Array.isArray(data.chronicle) && data.chronicle.length) kingdomState.chronicle = data.chronicle;
        if (Array.isArray(data.chat)) kingdomState.chat = data.chat;
        if (data.decree !== undefined) kingdomState.decree = data.decree;
        console.log(`Kingdom loaded from PostgreSQL (${Object.keys(kingdomState.seats).length} occupied seats).`);
        return;
      }
    } catch (err) {
      console.error('PostgreSQL initKingdomStore error:', err.message);
    }
  }
  loadKingdomFromDisk();
}

function addChronicle(text, type = 'normal') {
  kingdomState.chronicle.unshift({ text, type, ts: Date.now() });
  if (kingdomState.chronicle.length > 40) kingdomState.chronicle.length = 40;
  schedulePersistKingdom();
}

function getOrCreateCitizen(clientId, name, animal) {
  let c = kingdomState.citizens[clientId];
  if (!c) {
    c = {
      clientId,
      name: sanitizeName(name, 'Thường Dân'),
      animal: String(animal || '🐾').slice(0, 8),
      role: 'commoner',
      merit: 0,
      prestige: 0,
      spouseId: null,
      spouseName: null,
      parentId: null,
      parentName: null,
      childrenIds: [],
      lastPatrolAt: 0,
      lastTriviaAt: 0,
      lastTributeAt: 0,
      lastSalaryDate: '',
    };
    kingdomState.citizens[clientId] = c;
    schedulePersistKingdom();
  } else {
    if (name) c.name = sanitizeName(name, c.name);
    if (animal) c.animal = String(animal).slice(0, 8);
  }
  return c;
}

function getCitizenRankInfo(citizen) {
  if (!citizen) {
    return { title: 'Thường Dân', icon: '🧑‍🌾', tier: 0, dailyXu: 10, seatId: null };
  }
  const seat = KD.getSeatById(citizen.role);
  if (seat && kingdomState.seats[seat.id]?.clientId === citizen.clientId) {
    return {
      title: seat.name,
      icon: seat.icon,
      tier: seat.tier,
      dailyXu: seat.dailyXu,
      seatId: seat.id,
    };
  }
  if (citizen.spouseId) {
    const sp = kingdomState.citizens[citizen.spouseId];
    const spSeat = sp ? KD.getSeatById(sp.role) : null;
    if (spSeat && kingdomState.seats[spSeat.id]?.clientId === sp.clientId) {
      return {
        title: `Phu Nhân / Phu Quân của ${spSeat.name}`,
        icon: '💍',
        tier: Math.max(2, spSeat.tier - 1),
        dailyXu: Math.round(spSeat.dailyXu * 0.4) + 30,
        seatId: null,
      };
    }
  }
  if (citizen.parentId) {
    const pa = kingdomState.citizens[citizen.parentId];
    const paSeat = pa ? KD.getSeatById(pa.role) : null;
    if (paSeat && kingdomState.seats[paSeat.id]?.clientId === pa.clientId) {
      return {
        title: `Công Tử / Tiểu Thư phủ ${paSeat.name}`,
        icon: '🏮',
        tier: 2,
        dailyXu: 60,
        seatId: null,
      };
    }
  }
  if (citizen.role === 'soldier') {
    return { title: 'Quân Lính', icon: '🛡️', tier: 1, dailyXu: 30, seatId: null };
  }
  return { title: 'Thường Dân', icon: '🧑‍🌾', tier: 0, dailyXu: 10, seatId: null };
}

function assignSeatToCitizen(seatId, winnerClientId, reasonText) {
  const seat = KD.getSeatById(seatId);
  const winner = kingdomState.citizens[winnerClientId];
  if (!seat || !winner) return;

  // Vacate any previous seat held by winner
  for (const [sid, holder] of Object.entries(kingdomState.seats)) {
    if (holder && holder.clientId === winnerClientId && sid !== seatId) {
      delete kingdomState.seats[sid];
    }
  }

  // Demote previous holder of this seat if any
  const prevHolder = kingdomState.seats[seatId];
  if (prevHolder && prevHolder.clientId !== winnerClientId) {
    const loser = kingdomState.citizens[prevHolder.clientId];
    if (loser) {
      loser.role = 'soldier';
      loser.prestige = Math.max(0, (loser.prestige || 0) - 15);
    }
  }

  winner.role = seatId;
  kingdomState.seats[seatId] = {
    clientId: winner.clientId,
    name: winner.name,
    animal: winner.animal,
    since: Date.now(),
    shieldedUntil: Date.now() + 5 * 60 * 1000, // 5 min grace period after winning seat
  };

  if (reasonText) {
    addChronicle(reasonText, seat.group === 'royal' ? 'royal' : 'coup');
  }
  if (seat.group === 'royal') {
    io.emit('globalAnnouncement', {
      text: `👑 ${winner.animal} ${winner.name} vừa đăng cơ chức ${seat.icon} ${seat.name} trong Vương Quốc Vô Tri!`,
    });
  }
  schedulePersistKingdom();
}

function getOnlineCitizensList() {
  const list = [];
  for (const [cid, prof] of clientProfiles.entries()) {
    if (prof.sockets.size > 0) {
      const c = getOrCreateCitizen(cid, prof.name, prof.animal);
      const rank = getCitizenRankInfo(c);
      list.push({
        clientId: cid,
        name: c.name,
        animal: c.animal,
        role: c.role,
        rankTitle: rank.title,
        rankIcon: rank.icon,
        tier: rank.tier,
        spouseId: c.spouseId,
        parentId: c.parentId,
      });
    }
  }
  return list;
}

function serializeKingdomFor(clientId) {
  const onlineIds = new Set();
  for (const [cid, prof] of clientProfiles.entries()) {
    if (prof.sockets.size > 0) onlineIds.add(cid);
  }
  const seatsView = {};
  for (const seat of KD.SEATS) {
    const h = kingdomState.seats[seat.id];
    if (h) {
      const c = kingdomState.citizens[h.clientId];
      seatsView[seat.id] = {
        clientId: h.clientId,
        name: c ? c.name : h.name,
        animal: c ? c.animal : h.animal,
        since: h.since,
        shieldedUntil: h.shieldedUntil || 0,
        online: onlineIds.has(h.clientId),
        spouseName: c?.spouseName || null,
        childrenCount: Array.isArray(c?.childrenIds) ? c.childrenIds.length : 0,
      };
    }
  }
  const me = clientId && kingdomState.citizens[clientId] ? kingdomState.citizens[clientId] : null;
  const myRank = getCitizenRankInfo(me);
  const childrenNames = (me?.childrenIds || [])
    .map((cid) => kingdomState.citizens[cid]?.name)
    .filter(Boolean);

  return {
    seats: seatsView,
    chronicle: kingdomState.chronicle.slice(0, 30),
    chat: kingdomState.chat.slice(-30),
    decree: kingdomState.decree,
    onlineCitizens: getOnlineCitizensList(),
    totalCitizens: Object.keys(kingdomState.citizens).length,
    me: me
      ? {
          clientId: me.clientId,
          name: me.name,
          animal: me.animal,
          role: me.role,
          rankTitle: myRank.title,
          rankIcon: myRank.icon,
          tier: myRank.tier,
          dailyXu: myRank.dailyXu,
          merit: me.merit || 0,
          prestige: me.prestige || 0,
          spouseId: me.spouseId || null,
          spouseName: me.spouseName || null,
          parentId: me.parentId || null,
          parentName: me.parentName || null,
          childrenNames,
          claimedSalaryToday: me.lastSalaryDate === vnTodayKey(),
        }
      : null,
  };
}

function broadcastKingdomState() {
  for (const [sid, v] of onlineVisitors.entries()) {
    const sock = io.sockets.sockets.get(sid);
    if (sock) {
      sock.emit('kingdomState', serializeKingdomFor(v.clientId));
    }
  }
}

function resolveKingdomDuel(room, winnerSymbol) {
  const duel = room.kingdomDuel;
  if (!duel) return;
  const seat = KD.getSeatById(duel.seatId);
  if (!seat) return;

  if (!winnerSymbol || winnerSymbol === 'DRAW') {
    addChronicle(
      `⚖️ Trận Lôi Đài tranh chức ${seat.icon} ${seat.name} giữa ${duel.challengerName} và ${duel.defenderName} kết thúc HÒA! Đương kim giữ nguyên chức vị.`,
      'normal'
    );
    broadcastKingdomState();
    return;
  }

  const challengerWon = winnerSymbol === duel.challengerSymbol;
  const winnerClientId = challengerWon ? duel.challengerClientId : duel.defenderClientId;
  const winnerCitizen = kingdomState.citizens[winnerClientId];
  if (winnerCitizen) {
    winnerCitizen.merit = (winnerCitizen.merit || 0) + 40;
    winnerCitizen.prestige = (winnerCitizen.prestige || 0) + 25;
  }

  if (challengerWon) {
    assignSeatToCitizen(
      duel.seatId,
      duel.challengerClientId,
      `⚔️ CHẤN ĐỘNG TRIỀU ĐÌNH! ${duel.challengerName} đánh bại ${duel.defenderName} trên Lôi Đài, đoạt chức ${seat.icon} ${seat.name}!`
    );
  } else {
    const holder = kingdomState.seats[duel.seatId];
    if (holder) holder.shieldedUntil = Date.now() + 10 * 60 * 1000;
    addChronicle(
      `🛡️ ${duel.defenderName} giữ vững ngôi vị ${seat.icon} ${seat.name} sau khi đánh bại kẻ thách đấu ${duel.challengerName} trên Lôi Đài!`,
      'coup'
    );
    schedulePersistKingdom();
  }
  broadcastKingdomState();
}

function normalizeIdentifier(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (s.includes('@')) {
    const email = s.toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
  }
  let digits = s.replace(/[\s\-().]/g, '');
  if (digits.startsWith('+84')) digits = '0' + digits.slice(3);
  else if (digits.startsWith('84') && digits.length >= 10) digits = '0' + digits.slice(2);
  return /^0\d{8,10}$/.test(digits) ? digits : null;
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, key] = String(stored || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function signAuthToken(accountId) {
  const payload = Buffer.from(JSON.stringify({ accountId, iat: Date.now() })).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAuthToken(token) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (sig !== expected) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data && data.accountId ? data.accountId : null;
  } catch (_e) {
    return null;
  }
}

function publicUserPayload(u) {
  return {
    accountId: u.accountId,
    identifier: u.identifier,
    name: u.name,
    animal: u.animal,
    eggData: u.eggData || null,
  };
}

app.post('/api/auth/register', async (req, res) => {
  const { identifier, password, currentEggData, currentName, currentAnimal } = req.body || {};
  const norm = normalizeIdentifier(identifier);
  if (!norm) {
    return res.status(400).json({ ok: false, error: 'Email hoặc số điện thoại không hợp lệ.' });
  }
  if (!password || String(password).length < 6) {
    return res.status(400).json({ ok: false, error: 'Mật khẩu phải có ít nhất 6 ký tự.' });
  }
  if (usersByIdentifier.has(norm)) {
    return res.status(409).json({ ok: false, error: 'Email / SĐT này đã được đăng ký. Hãy chuyển sang tab Đăng nhập.' });
  }

  const accountId = `acc_${crypto.randomBytes(8).toString('hex')}`;
  const user = {
    accountId,
    identifier: norm,
    passwordHash: hashPassword(password),
    name: sanitizeName(currentName, '') || pickUniqueNickname(),
    animal: String(currentAnimal || '').trim() || pickCuteAnimal(),
    eggData: currentEggData && typeof currentEggData === 'object' ? currentEggData : null,
    createdAt: Date.now(),
  };

  usersByIdentifier.set(norm, user);
  usersById.set(accountId, user);
  await persistUser(user);

  return res.json({
    ok: true,
    token: signAuthToken(accountId),
    user: publicUserPayload(user),
  });
});

app.post('/api/auth/login', (req, res) => {
  const { identifier, password } = req.body || {};
  const norm = normalizeIdentifier(identifier);
  if (!norm) {
    return res.status(400).json({ ok: false, error: 'Email hoặc số điện thoại không hợp lệ.' });
  }
  const user = usersByIdentifier.get(norm);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ ok: false, error: 'Sai Email/SĐT hoặc mật khẩu.' });
  }

  return res.json({
    ok: true,
    token: signAuthToken(user.accountId),
    user: publicUserPayload(user),
  });
});

app.get('/api/auth/me', (req, res) => {
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  const accountId = verifyAuthToken(token);
  if (!accountId) return res.status(401).json({ ok: false });
  const user = usersById.get(accountId);
  if (!user) return res.status(401).json({ ok: false });
  return res.json({ ok: true, user: publicUserPayload(user) });
});

// Dynamic VietQR + SePay Webhook Top-up Store
const TOPUP_PACKAGES = {
  '10k': { amount: 10000, xu: 1000 },
  '20k': { amount: 20000, xu: 2500 },
};
const pendingTopups = new Map(); // orderCode -> { orderCode, clientId, amount, xu, status, createdAt }

function generateTopupCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  const code = `CT${suffix}`;
  return pendingTopups.has(code) ? generateTopupCode() : code;
}

function pruneOldTopups() {
  const cutoff = Date.now() - 30 * 60 * 1000;
  for (const [code, order] of pendingTopups.entries()) {
    if (order.createdAt < cutoff) pendingTopups.delete(code);
  }
}

app.post('/api/payment/webhook', (req, res) => {
  const expectedKey = (process.env.SEPAY_API_KEY || '').trim();
  if (expectedKey) {
    const authHeader = String(req.headers.authorization || '').trim();
    const altKey = String(req.headers['x-api-key'] || '').trim();
    const extracted = authHeader.replace(/^(Apikey|Bearer)\s+/i, '').trim() || altKey;
    if (extracted !== expectedKey) {
      return res.status(401).json({ success: false, message: 'Unauthorized' });
    }
  }

  const body = req.body || {};
  const transferType = String(body.transferType || 'in').toLowerCase();
  if (transferType !== 'in') {
    return res.status(200).json({ success: true, ignored: 'outgoing_transfer' });
  }

  const amount = Number(body.transferAmount || body.amount || 0);
  const rawText = `${body.code || ''} ${body.content || ''} ${body.description || ''}`.toUpperCase();
  const match = rawText.match(/(?:CT|DN)[A-Z0-9]{6}/);

  if (!match) {
    return res.status(200).json({ success: true, ignored: 'no_order_code' });
  }

  const orderCode = match[0];
  const order = pendingTopups.get(orderCode);
  if (!order) {
    return res.status(200).json({ success: true, ignored: 'order_not_found' });
  }
  if (order.status === 'paid') {
    return res.status(200).json({ success: true, alreadyPaid: true });
  }
  if (amount < order.amount) {
    return res.status(200).json({ success: true, ignored: 'insufficient_amount' });
  }

  order.status = 'paid';
  order.paidAt = Date.now();

  const prof = clientProfiles.get(order.clientId);
  if (prof) {
    for (const sid of prof.sockets) {
      const s = io.sockets.sockets.get(sid);
      if (s) {
        if (order.isDonate) {
          s.emit('donatePaid', { orderCode: order.orderCode, amount });
        } else {
          s.emit('topupPaid', {
            orderCode: order.orderCode,
            xu: order.xu,
            amount: order.amount,
          });
        }
      }
    }
  }

  return res.status(200).json({ success: true, credited: true, orderCode, xu: order.xu || 0 });
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    dbMode,
    usersCount: usersById.size,
    rooms: rooms.size,
    onlinePlayers: io.engine.clientsCount,
  });
});

const VALID_GAMES = new Set(['caro', 'xiangqi', 'chess', 'go']);
const rooms = new Map();
let quickMatchQueue = [];

const NICKNAME_POOL = [
  'CủCảiCóRâu',
  'BéHeoMấtPhanh',
  'ConMựcThấtTình',
  'QuảChuốiCóTưThù',
  'CáKhôBiếtBay',
  'CôngChúaHếtPin',
  'HoàngTửBánBún',
  'ChủTịchHộiĂnVạ',
  'TiểuThưMấtDép',
  'TổngTàiBịTáoBón',
  'ThiếuGiaBánĐồngNát',
  'MỹNhânKhôngCóTiền',
  'ĐạiCaMầmNon',
  'NgườiĐẹpNgủQuênTrongNồi',
  'CáiNồiBiếtYêu',
  'DépLàoCóHọcThức',
  'CụcSạcPhảnChủ',
  'ChiếcQuầnBiếtKhóc',
  'CâyChổiCóTươngLai',
  'CáiMuỗngPhảnĐộng',
  'BồnCầuCóTâmSự',
  'CụcXàPhòngCóThù',
  'TủLạnhKhôngCảmXúc',
  'BéBaMêBánhĐa',
  'LươnKhôBiếtDiễn',
  'BàTámVũTrụ',
  'CụcNợBiếtĐi',
  'MôngLungNhưMộtTròĐùa',
  'ChuyênGiaHúpNước',
  'ThánhĂnVụngCóBằng',
  'NgườiTốiCổNhưngCóGu',
  'BéNgáoCóTổChức',
  'SầuRiêngKhôngHạtNhưngCóNợ',
  'CụcCứtBiếtNhảyMúa',
  'PhởKhôngHànhCóLýTưởng',
  'MìChínhKhôngChínhKiến',
  'ConMuỗiCóNhânPhẩm',
  'BánhBaoBịÚp',
  'TrứngLuộcChưaTốtNghiệp',
  'ChimCútĐòiLàmĐạiBàng',
];

const ANIMAL_POOL = [
  '🐶', '🐱', '🐷', '🐔', '🐯', '🦁',
  '🐕', '🐩', '🐰', '🦊', '🐻', '🐼',
  '🦆', '🐸', '🐨', '🐹', '🐧', '🦝',
];

const onlineVisitors = new Map(); // socket.id -> { id, clientId, name, animal }
const clientProfiles = new Map(); // clientId -> { clientId, name, animal, sockets: Set, rarePet: null }

function pickUniqueNickname(preferred = '') {
  const activeNames = new Set();
  for (const v of onlineVisitors.values()) activeNames.add(v.name);
  if (preferred && !activeNames.has(preferred)) {
    return preferred;
  }
  const available = NICKNAME_POOL.filter((n) => !activeNames.has(n));
  if (available.length > 0) {
    return available[Math.floor(Math.random() * available.length)];
  }
  const base = NICKNAME_POOL[Math.floor(Math.random() * NICKNAME_POOL.length)];
  let n = 2;
  while (activeNames.has(`${base}${n}`)) n++;
  return `${base}${n}`;
}

function pickCuteAnimal(preferred = '') {
  if (preferred && ANIMAL_POOL.includes(preferred)) return preferred;
  const used = new Set(Array.from(onlineVisitors.values()).map((v) => v.animal));
  const available = ANIMAL_POOL.filter((a) => !used.has(a));
  const pool = available.length > 0 ? available : ANIMAL_POOL;
  return pool[Math.floor(Math.random() * pool.length)];
}

function broadcastVisitors() {
  // Deduplicate by clientId so multiple tabs in the same browser appear as 1 roaming avatar
  const byClient = new Map();
  for (const v of onlineVisitors.values()) {
    if (!byClient.has(v.clientId)) {
      byClient.set(v.clientId, {
        id: v.clientId,
        name: v.name,
        animal: v.animal,
      });
    }
  }
  io.emit('visitorsUpdate', Array.from(byClient.values()));
}

function broadcastRarePets() {
  const pets = [];
  for (const profile of clientProfiles.values()) {
    if (profile.sockets.size > 0 && profile.rarePet) {
      pets.push({
        id: `pet_${profile.clientId}`,
        ownerName: profile.name,
        emoji: profile.rarePet.emoji,
        petName: profile.rarePet.name,
        rarity: profile.rarePet.rarity, // 'epic' | 'legendary'
      });
    }
  }
  io.emit('rarePetsUpdate', pets);
}

function sideKeysFor(gameType) {
  if (gameType === 'xiangqi') return ['r', 'b'];
  if (gameType === 'chess') return ['w', 'b'];
  if (gameType === 'go') return ['b', 'w'];
  return ['X', 'O'];
}

function otherSide(gameType, symbol) {
  const [first, second] = sideKeysFor(gameType);
  return symbol === first ? second : first;
}

function sideDisplayName(gameType, symbol) {
  if (gameType === 'xiangqi') return symbol === 'r' ? 'Đỏ' : 'Đen';
  if (gameType === 'chess') return symbol === 'w' ? 'Trắng' : 'Đen';
  if (gameType === 'go') return symbol === 'b' ? 'Đen' : 'Trắng';
  return symbol;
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
    .slice(0, 36);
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
  const [first, second] = sideKeysFor(room.gameType);
  room.moves = [];
  room.turn = first;
  room.winner = null;
  room.winLine = [];
  room.winReason = null;
  room.pendingUndo = null;
  room.rematchVotes.clear();
  room.captured = { [first]: [], [second]: [] };
  room.inCheck = null;
  room.chessMeta = null;
  room.goCaptures = { b: 0, w: 0 };
  room.goPrevHash = null;
  room.goPassCount = 0;
  room.goScore = null;

  if (room.gameType === 'xiangqi') {
    room.board = XQ.createInitialBoard();
  } else if (room.gameType === 'chess') {
    const init = CH.createInitialState();
    room.board = init.board;
    room.chessMeta = { castling: init.castling, enPassant: init.enPassant };
  } else if (room.gameType === 'go') {
    const sz = room.boardSize === 13 ? 13 : 9;
    room.boardSize = sz;
    room.board = GO.createBoard(sz);
  } else {
    room.board = createBoard(BOARD_SIZE);
  }
}

function serializeRoom(room) {
  const [first, second] = sideKeysFor(room.gameType);
  const serializePlayer = (p) => (p ? { id: p.id, name: p.name, score: p.score } : null);
  return {
    code: room.code,
    gameType: room.gameType,
    rule: room.rule,
    boardSize: room.boardSize || null,
    turnLimit: room.turnLimit,
    isPublic: room.isPublic,
    status: room.status,
    turn: room.turn,
    timeLeft: room.timeLeft,
    board: room.board,
    moves: room.moves,
    winner: room.winner,
    winLine: room.winLine,
    winReason: room.winReason,
    captured: room.captured,
    inCheck: room.inCheck,
    chessMeta: room.chessMeta,
    goCaptures: room.goCaptures,
    goPrevHash: room.goPrevHash,
    goPassCount: room.goPassCount,
    goScore: room.goScore,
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
        boardSize: room.boardSize || null,
        turnLimit: room.turnLimit,
        createdAt: room.createdAt,
      });
    }
  }
  list.sort((a, b) => b.createdAt - a.createdAt);
  io.emit('publicRooms', list.slice(0, 20));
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

  if (room.kingdomDuel && !room.kingdomDuelResolved) {
    room.kingdomDuelResolved = true;
    resolveKingdomDuel(room, winner);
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
  const auth = socket.handshake.auth || {};
  const tokenAccountId = verifyAuthToken(auth.token);
  const authUser = tokenAccountId ? usersById.get(tokenAccountId) : null;

  const rawClientId = String(auth.clientId || '').trim().slice(0, 64);
  const clientId = authUser ? authUser.accountId : rawClientId || `anon_${socket.id}`;
  const preferredName = authUser ? authUser.name : sanitizeName(auth.preferredName, '');
  const preferredAnimal = authUser ? authUser.animal : String(auth.preferredAnimal || '').trim();

  let profile = clientProfiles.get(clientId);
  if (!profile) {
    profile = {
      clientId,
      accountId: authUser ? authUser.accountId : null,
      name: authUser ? authUser.name : pickUniqueNickname(preferredName),
      animal: authUser ? authUser.animal : pickCuteAnimal(preferredAnimal),
      sockets: new Set(),
      rarePet: null,
    };
    clientProfiles.set(clientId, profile);
  }
  profile.sockets.add(socket.id);

  const visitor = {
    id: socket.id,
    clientId,
    name: profile.name,
    animal: profile.animal,
  };
  onlineVisitors.set(socket.id, visitor);

  socket.emit('visitorAssigned', {
    id: clientId,
    clientId,
    accountId: authUser ? authUser.accountId : null,
    identifier: authUser ? authUser.identifier : null,
    name: profile.name,
    animal: profile.animal,
    eggData: authUser ? authUser.eggData : null,
  });
  broadcastVisitors();
  broadcastRarePets();
  broadcastStats();
  broadcastPublicRooms();

  socket.on('syncEggData', (eggData) => {
    if (!authUser || !eggData || typeof eggData !== 'object') return;
    authUser.eggData = eggData;
    persistUser(authUser);
    // Broadcast synced eggData to any other open browser/tab logged into the same account
    const prof = clientProfiles.get(clientId);
    if (prof) {
      for (const sid of prof.sockets) {
        if (sid !== socket.id) {
          const other = io.sockets.sockets.get(sid);
          if (other) other.emit('accountDataSync', eggData);
        }
      }
    }
  });

  socket.on('createTopupOrder', ({ pkgId } = {}, ack) => {
    pruneOldTopups();
    const pkg = TOPUP_PACKAGES[pkgId];
    if (!pkg) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Gói nạp không hợp lệ.' });
      return;
    }

    const bankId = (process.env.BANK_ID || '').trim();
    const bankAccount = (process.env.BANK_ACCOUNT || '').trim();
    const bankAccountName = (process.env.BANK_ACCOUNT_NAME || '').trim();
    const configured = Boolean(bankId && bankAccount);

    const orderCode = generateTopupCode();
    pendingTopups.set(orderCode, {
      orderCode,
      clientId,
      pkgId,
      amount: pkg.amount,
      xu: pkg.xu,
      status: 'pending',
      createdAt: Date.now(),
    });

    const qrUrl = configured
      ? `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(bankAccount)}-compact2.png?amount=${pkg.amount}&addInfo=${encodeURIComponent(orderCode)}${bankAccountName ? `&accountName=${encodeURIComponent(bankAccountName)}` : ''}`
      : '';

    if (typeof ack === 'function') {
      ack({
        ok: true,
        configured,
        orderCode,
        amount: pkg.amount,
        xu: pkg.xu,
        qrUrl,
        bankId,
        bankAccount,
        bankAccountName,
      });
    }
  });

  socket.on('createDonateOrder', ({ amount } = {}, ack) => {
    pruneOldTopups();
    const numAmount = Math.floor(Number(amount || 0));
    if (!Number.isFinite(numAmount) || numAmount < 2000 || numAmount > 50000000) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Vui lòng nhập số tiền từ 2.000đ đến 50.000.000đ.' });
      }
      return;
    }

    const bankId = (process.env.BANK_ID || '').trim();
    const bankAccount = (process.env.BANK_ACCOUNT || '').trim();
    const bankAccountName = (process.env.BANK_ACCOUNT_NAME || '').trim();
    const configured = Boolean(bankId && bankAccount);

    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 6; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
    const orderCode = `DN${suffix}`;

    pendingTopups.set(orderCode, {
      orderCode,
      clientId,
      isDonate: true,
      amount: numAmount,
      xu: 0,
      status: 'pending',
      createdAt: Date.now(),
    });

    const qrUrl = configured
      ? `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(bankAccount)}-compact2.png?amount=${numAmount}&addInfo=${encodeURIComponent(orderCode)}${bankAccountName ? `&accountName=${encodeURIComponent(bankAccountName)}` : ''}`
      : '';

    if (typeof ack === 'function') {
      ack({
        ok: true,
        configured,
        orderCode,
        amount: numAmount,
        qrUrl,
        bankId,
        bankAccount,
        bankAccountName,
      });
    }
  });

  socket.on('equipRarePet', (pet) => {
    const prof = clientProfiles.get(clientId);
    if (!prof) return;
    if (!pet) {
      prof.rarePet = null;
      broadcastRarePets();
      return;
    }
    const rarity = pet.rarity === 'legendary' ? 'legendary' : pet.rarity === 'epic' ? 'epic' : null;
    if (!rarity) return;
    prof.rarePet = {
      emoji: String(pet.emoji || '🐉').slice(0, 8),
      name: sanitizeName(pet.name, 'Thú Hiếm'),
      rarity,
    };
    broadcastRarePets();
  });

  socket.on('rarePetHatched', (pet) => {
    const prof = clientProfiles.get(clientId);
    if (!prof || !pet) return;

    const newEmoji = String(pet.emoji || prof.animal).slice(0, 8);
    const desiredName = sanitizeName(pet.title || pet.name, prof.name);

    // Ensure uniqueness against other active clients
    const otherNames = new Set();
    for (const [cid, p] of clientProfiles.entries()) {
      if (cid !== clientId && p.sockets.size > 0) otherNames.add(p.name);
    }
    let finalName = desiredName;
    if (otherNames.has(finalName)) {
      let n = 2;
      while (otherNames.has(`${desiredName}${n}`)) n++;
      finalName = `${desiredName}${n}`;
    }

    // Transform this browser's identity (name + spirit beast) across all its open tabs!
    prof.name = finalName;
    prof.animal = newEmoji;
    if (authUser) {
      authUser.name = finalName;
      authUser.animal = newEmoji;
      persistUser(authUser);
    }
    for (const sid of prof.sockets) {
      const v = onlineVisitors.get(sid);
      if (v) {
        v.name = finalName;
        v.animal = newEmoji;
      }
      const s = io.sockets.sockets.get(sid);
      if (s) {
        s.emit('visitorAssigned', {
          id: clientId,
          clientId,
          name: prof.name,
          animal: prof.animal,
        });
      }
    }

    if (pet.rarity === 'legendary' || pet.rarity === 'epic') {
      prof.rarePet = {
        emoji: newEmoji,
        name: sanitizeName(pet.name, 'Thú Hiếm'),
        rarity: pet.rarity,
      };
      if (pet.rarity === 'legendary') {
        io.emit('globalAnnouncement', {
          text: `🎉 Xuất hiện HUYỀN THOẠI ${prof.animal} ${prof.name} đang bay lượn trên CôngTúaOnline!`,
        });
      }
    }

    broadcastVisitors();
    broadcastRarePets();
  });

  socket.on('createRoom', (payload = {}, ack) => {
    leaveCurrentRoom(socket);
    removeFromQueue(socket.id);

    const gameType = VALID_GAMES.has(payload.gameType) ? payload.gameType : 'caro';
    const [first, second] = sideKeysFor(gameType);
    const assigned = onlineVisitors.get(socket.id);
    const name = assigned ? assigned.name : sanitizeName(payload.name, 'Người chơi 1');
    const rule =
      gameType === 'caro'
        ? payload.rule === 'freestyle'
          ? 'freestyle'
          : 'block2'
        : 'standard';
    const boardSize = gameType === 'go' ? (Number(payload.boardSize) === 13 ? 13 : 9) : null;
    const allowedLimits = [0, 15, 30, 60, 120, 300];
    const defaultLimit = gameType === 'caro' ? 30 : 60;
    const turnLimit = allowedLimits.includes(Number(payload.turnLimit))
      ? Number(payload.turnLimit)
      : defaultLimit;
    const isPublic = payload.isPublic !== false;

    const code = generateRoomCode();
    const room = {
      code,
      gameType,
      rule,
      boardSize,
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
      captured: {},
      inCheck: null,
      chessMeta: null,
      goCaptures: { b: 0, w: 0 },
      goPrevHash: null,
      goPassCount: 0,
      goScore: null,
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

    const assigned = onlineVisitors.get(socket.id);
    const name = assigned ? assigned.name : sanitizeName(payload.name, 'Người chơi 2');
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

    const gameType = VALID_GAMES.has(payload.gameType) ? payload.gameType : 'caro';
    const assigned = onlineVisitors.get(socket.id);
    const name = assigned ? assigned.name : sanitizeName(payload.name, 'Kỳ thủ');
    const rule =
      gameType === 'caro'
        ? payload.rule === 'freestyle'
          ? 'freestyle'
          : 'block2'
        : 'standard';
    const boardSize = gameType === 'go' ? (Number(payload.boardSize) === 13 ? 13 : 9) : null;

    const matchIndex = quickMatchQueue.findIndex(
      (entry) =>
        entry.gameType === gameType &&
        entry.rule === rule &&
        entry.boardSize === boardSize &&
        io.sockets.sockets.has(entry.socketId)
    );

    if (matchIndex !== -1) {
      const opponent = quickMatchQueue.splice(matchIndex, 1)[0];
      const oppSocket = io.sockets.sockets.get(opponent.socketId);
      if (oppSocket) {
        const [first, second] = sideKeysFor(gameType);
        const turnLimit = gameType === 'caro' ? 30 : 60;
        const code = generateRoomCode();
        const room = {
          code,
          gameType,
          rule,
          boardSize,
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
          captured: {},
          inCheck: null,
          chessMeta: null,
          goCaptures: { b: 0, w: 0 },
          goPrevHash: null,
          goPassCount: 0,
          goScore: null,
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
        io.to(code).emit('systemMessage', {
          text: `Đã ghép trận: ${opponent.name} (${sideDisplayName(gameType, first)}) vs ${name} (${sideDisplayName(gameType, second)}).`,
          ts: Date.now(),
        });
        startTurnTimer(room);
        broadcastStats();

        if (typeof ack === 'function') ack({ ok: true, matched: true });
        return;
      }
    }

    quickMatchQueue.push({ socketId: socket.id, name, gameType, rule, boardSize, ts: Date.now() });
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

    if (room.gameType === 'xiangqi') {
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
      if (captured) room.captured[symbol].push(captured);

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
      return;
    }

    if (room.gameType === 'chess') {
      const { fromRow, fromCol, toRow, toCol } = payload;
      if (
        !Number.isInteger(fromRow) ||
        !Number.isInteger(fromCol) ||
        !Number.isInteger(toRow) ||
        !Number.isInteger(toCol)
      ) {
        return;
      }
      const st = { board: room.board, ...room.chessMeta };
      if (!CH.isValidMove(st, fromRow, fromCol, toRow, toCol, symbol)) return;

      const prevSnapshot = CH.cloneState(st);
      const res = CH.applyMoveToState(st, fromRow, fromCol, toRow, toCol);
      room.board = res.nextState.board;
      room.chessMeta = {
        castling: res.nextState.castling,
        enPassant: res.nextState.enPassant,
      };
      if (res.captured) room.captured[symbol].push(res.captured);

      room.moves.push({
        fromRow,
        fromCol,
        toRow,
        toCol,
        piece: res.piece,
        captured: res.captured,
        player: symbol,
        prevSnapshot,
        notation: CH.formatNotation(
          res.piece,
          fromRow,
          fromCol,
          toRow,
          toCol,
          res.captured,
          res.isCastle,
          res.promoted
        ),
      });
      room.pendingUndo = null;

      const nextColor = otherSide('chess', symbol);
      const nextSt = { board: room.board, ...room.chessMeta };
      const oppInCheck = CH.isInCheck(room.board, nextColor);
      room.inCheck = oppInCheck ? nextColor : null;

      if (!CH.hasAnyLegalMove(nextSt, nextColor)) {
        if (oppInCheck) finishGame(room, symbol, [], 'checkmate');
        else finishGame(room, 'DRAW', [], 'draw_stalemate');
        return;
      }
      if (CH.isInsufficientMaterial(room.board)) {
        finishGame(room, 'DRAW', [], 'draw_material');
        return;
      }

      room.turn = nextColor;
      io.to(code).emit('roomState', serializeRoom(room));
      startTurnTimer(room);
      return;
    }

    if (room.gameType === 'go') {
      const { row, col } = payload;
      if (!Number.isInteger(row) || !Number.isInteger(col)) return;
      const curHash = GO.boardHash(room.board);
      const res = GO.tryPlayMove(room.board, row, col, symbol, room.goPrevHash);
      if (!res.ok) return;

      const prevBoard = GO.cloneBoard(room.board);
      const prevGoPrevHash = room.goPrevHash;
      const prevPassCount = room.goPassCount;

      room.board = res.board;
      room.goPrevHash = curHash;
      room.goPassCount = 0;
      room.goCaptures[symbol] += res.capturedStones.length;
      room.moves.push({
        row,
        col,
        player: symbol,
        capturedCount: res.capturedStones.length,
        prevBoard,
        prevGoPrevHash,
        prevPassCount,
        notation: GO.toCoordLabel(row, col, room.boardSize),
      });
      room.pendingUndo = null;

      room.turn = otherSide('go', symbol);
      io.to(code).emit('roomState', serializeRoom(room));
      startTurnTimer(room);
    }
  });

  socket.on('passTurn', () => {
    const code = socket.data.roomCode;
    const symbol = socket.data.symbol;
    if (!code || !symbol) return;
    const room = rooms.get(code);
    if (!room || room.gameType !== 'go' || room.status !== 'playing') return;
    if (room.turn !== symbol) return;

    const prevBoard = GO.cloneBoard(room.board);
    const prevGoPrevHash = room.goPrevHash;
    const prevPassCount = room.goPassCount;

    room.goPassCount += 1;
    room.goPrevHash = null;
    room.moves.push({
      pass: true,
      player: symbol,
      capturedCount: 0,
      prevBoard,
      prevGoPrevHash,
      prevPassCount,
      notation: 'Bỏ lượt',
    });
    room.pendingUndo = null;

    if (room.goPassCount >= 2) {
      const score = GO.computeAreaScore(room.board);
      room.goScore = score;
      finishGame(room, score.winner, [], 'go_score');
      return;
    }

    room.turn = otherSide('go', symbol);
    io.to(code).emit('systemMessage', {
      text: `${room.players[symbol]?.name || sideDisplayName('go', symbol)} đã bỏ lượt (Pass).`,
      ts: Date.now(),
    });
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
      } else if (room.gameType === 'xiangqi') {
        room.board[popped.fromRow][popped.fromCol] = popped.piece;
        room.board[popped.toRow][popped.toCol] = popped.captured || null;
        if (popped.captured) room.captured[popped.player].pop();
        room.inCheck = XQ.isInCheck(room.board, popped.player) ? popped.player : null;
      } else if (room.gameType === 'chess') {
        room.board = popped.prevSnapshot.board;
        room.chessMeta = {
          castling: popped.prevSnapshot.castling,
          enPassant: popped.prevSnapshot.enPassant,
        };
        if (popped.captured) room.captured[popped.player].pop();
        room.inCheck = CH.isInCheck(room.board, popped.player) ? popped.player : null;
      } else if (room.gameType === 'go') {
        room.board = popped.prevBoard;
        room.goPrevHash = popped.prevGoPrevHash;
        room.goPassCount = popped.prevPassCount;
        room.goCaptures[popped.player] -= popped.capturedCount || 0;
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

      io.to(code).emit('systemMessage', {
        text: `Ván mới bắt đầu! ${room.players[first].name} đi trước (${sideDisplayName(room.gameType, first)}).`,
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

  // ===== VƯƠNG QUỐC VÔ TRI SOCKET HANDLERS =====
  socket.on('kingdomGetState', (ack) => {
    const prof = clientProfiles.get(clientId);
    getOrCreateCitizen(clientId, prof?.name || profile.name, prof?.animal || profile.animal);
    const payload = serializeKingdomFor(clientId);
    if (typeof ack === 'function') ack({ ok: true, state: payload });
    else socket.emit('kingdomState', payload);
  });

  socket.on('kingdomDoQuest', ({ type, questionIdx, answerIdx } = {}, ack) => {
    const prof = clientProfiles.get(clientId);
    const c = getOrCreateCitizen(clientId, prof?.name || profile.name, prof?.animal || profile.animal);
    const now = Date.now();

    if (type === 'patrol') {
      const wait = Math.ceil((30000 - (now - (c.lastPatrolAt || 0))) / 1000);
      if (wait > 0) {
        if (typeof ack === 'function') ack({ ok: false, error: `Chờ ${wait} giây nữa mới đi Tuần Tra tiếp được.` });
        return;
      }
      c.lastPatrolAt = now;
      c.merit = (c.merit || 0) + 20;
      c.prestige = (c.prestige || 0) + 5;
      schedulePersistKingdom();
      broadcastKingdomState();
      if (typeof ack === 'function') ack({ ok: true, message: 'Tuần tra hoàn tất! +20 Công Trạng, +5 Uy Danh.' });
      return;
    }

    if (type === 'trivia') {
      const wait = Math.ceil((20000 - (now - (c.lastTriviaAt || 0))) / 1000);
      if (wait > 0) {
        if (typeof ack === 'function') ack({ ok: false, error: `Chờ ${wait} giây nữa mới thi Khoa Cử tiếp được.` });
        return;
      }
      const q = KD.TRIVIA_BANK[Number(questionIdx)];
      if (!q) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Câu hỏi Khoa Cử không hợp lệ.' });
        return;
      }
      c.lastTriviaAt = now;
      const correct = Number(answerIdx) === q.ans;
      if (correct) {
        c.merit = (c.merit || 0) + 30;
        c.prestige = (c.prestige || 0) + 15;
      } else {
        c.merit = (c.merit || 0) + 5;
      }
      schedulePersistKingdom();
      broadcastKingdomState();
      if (typeof ack === 'function') {
        ack({
          ok: true,
          correct,
          message: correct
            ? 'Đỗ bảng vàng Khoa Cử! +30 Công Trạng, +15 Uy Danh.'
            : 'Chưa đúng đáp án, được khích lệ +5 Công Trạng.',
        });
      }
      return;
    }

    if (type === 'tribute') {
      const wait = Math.ceil((45000 - (now - (c.lastTributeAt || 0))) / 1000);
      if (wait > 0) {
        if (typeof ack === 'function') ack({ ok: false, error: `Chờ ${wait} giây nữa mới Cống Nạp tiếp được.` });
        return;
      }
      c.lastTributeAt = now;
      c.merit = (c.merit || 0) + 45;
      c.prestige = (c.prestige || 0) + 20;
      addChronicle(`🎁 ${c.animal} ${c.name} dâng lễ Cống Nạp Ngân Khố, được triều đình khen thưởng!`, 'normal');
      schedulePersistKingdom();
      broadcastKingdomState();
      if (typeof ack === 'function') ack({ ok: true, message: 'Cống nạp thành công! +45 Công Trạng, +20 Uy Danh.' });
      return;
    }

    if (typeof ack === 'function') ack({ ok: false, error: 'Nhiệm vụ không hợp lệ.' });
  });

  socket.on('kingdomAwardMatchMerit', ({ won } = {}) => {
    const prof = clientProfiles.get(clientId);
    const c = getOrCreateCitizen(clientId, prof?.name || profile.name, prof?.animal || profile.animal);
    if (won) {
      c.merit = (c.merit || 0) + 25;
      c.prestige = (c.prestige || 0) + 10;
      schedulePersistKingdom();
      broadcastKingdomState();
    }
  });

  socket.on('kingdomClaimSalary', (ack) => {
    const prof = clientProfiles.get(clientId);
    const c = getOrCreateCitizen(clientId, prof?.name || profile.name, prof?.animal || profile.animal);
    const today = vnTodayKey();
    if (c.lastSalaryDate === today) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Hôm nay bạn đã lĩnh Bổng Lộc triều đình rồi!' });
      return;
    }
    const rank = getCitizenRankInfo(c);
    c.lastSalaryDate = today;
    schedulePersistKingdom();
    broadcastKingdomState();
    if (typeof ack === 'function') {
      ack({
        ok: true,
        xu: rank.dailyXu,
        message: `Đã lĩnh Bổng Lộc ${rank.icon} ${rank.title}: +${rank.dailyXu} Xu!`,
      });
    }
  });

  socket.on('kingdomPromoteSoldier', (ack) => {
    const prof = clientProfiles.get(clientId);
    const c = getOrCreateCitizen(clientId, prof?.name || profile.name, prof?.animal || profile.animal);
    if (c.role !== 'commoner') {
      if (typeof ack === 'function') ack({ ok: false, error: 'Bạn đã vượt qua cấp Thường Dân rồi.' });
      return;
    }
    if ((c.merit || 0) < 30 || (c.prestige || 0) < 10) {
      if (typeof ack === 'function') {
        ack({ ok: false, error: 'Cần tối thiểu 30 Công Trạng và 10 Uy Danh để nhập ngũ thành Quân Lính.' });
      }
      return;
    }
    c.role = 'soldier';
    addChronicle(`🛡️ ${c.animal} ${c.name} chính thức nhập ngũ trở thành Quân Lính Vương Quốc!`, 'normal');
    schedulePersistKingdom();
    broadcastKingdomState();
    if (typeof ack === 'function') ack({ ok: true, message: 'Chúc mừng bạn đã thăng cấp lên 🛡️ Quân Lính!' });
  });

  socket.on('kingdomClaimOrChallenge', ({ seatId, gameType } = {}, ack) => {
    const seat = KD.getSeatById(seatId);
    if (!seat) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Chức vị không tồn tại.' });
      return;
    }
    const prof = clientProfiles.get(clientId);
    const c = getOrCreateCitizen(clientId, prof?.name || profile.name, prof?.animal || profile.animal);

    if ((c.merit || 0) < seat.reqMerit || (c.prestige || 0) < seat.reqPrestige) {
      if (typeof ack === 'function') {
        ack({
          ok: false,
          error: `Chưa đủ điều kiện! Cần ${seat.reqMerit} Công Trạng và ${seat.reqPrestige} Uy Danh.`,
        });
      }
      return;
    }

    const holder = kingdomState.seats[seatId];
    if (holder && holder.clientId === clientId) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Bạn đang giữ chức vị này rồi!' });
      return;
    }

    // Case 1: Seat is vacant -> Claim immediately
    if (!holder) {
      assignSeatToCitizen(
        seatId,
        clientId,
        `🎉 ${c.animal} ${c.name} đủ Công Trạng & Uy Danh, chính thức nhậm chức ${seat.icon} ${seat.name}!`
      );
      broadcastKingdomState();
      if (typeof ack === 'function') {
        ack({ ok: true, status: 'claimed', message: `Chúc mừng bạn đã nhậm chức ${seat.icon} ${seat.name}!` });
      }
      return;
    }

    // Case 2: Seat is occupied -> check shield
    if (holder.shieldedUntil && holder.shieldedUntil > Date.now()) {
      const mins = Math.ceil((holder.shieldedUntil - Date.now()) / 60000);
      if (typeof ack === 'function') {
        ack({ ok: false, error: `Đương kim đang bật Kim Bài Miễn Chiến (còn ~${mins} phút).` });
      }
      return;
    }

    const defenderProf = clientProfiles.get(holder.clientId);
    const defenderOnline = defenderProf && defenderProf.sockets.size > 0;

    // Case 2A: Holder is offline -> Instant Soán Ngôi Vắng Mặt
    if (!defenderOnline) {
      assignSeatToCitizen(
        seatId,
        clientId,
        `⚔️ ${c.animal} ${c.name} phát động Binh Biến khi ${holder.name} vắng mặt, đoạt chức ${seat.icon} ${seat.name}!`
      );
      broadcastKingdomState();
      if (typeof ack === 'function') {
        ack({
          ok: true,
          status: 'claimed',
          message: `Đương kim đang vắng mặt — bạn đã soán ngôi thành công chức ${seat.icon} ${seat.name}!`,
        });
      }
      return;
    }

    // Case 2B: Holder is online -> Send Lôi Đài Chiến Thư!
    const validGame = VALID_GAMES.has(gameType) ? gameType : 'caro';
    const challengeId = `ch_${crypto.randomBytes(4).toString('hex')}`;
    const challenge = {
      id: challengeId,
      seatId,
      seatName: seat.name,
      seatIcon: seat.icon,
      gameType: validGame,
      challengerClientId: clientId,
      challengerSocketId: socket.id,
      challengerName: c.name,
      defenderClientId: holder.clientId,
      defenderName: holder.name,
      createdAt: Date.now(),
      timeoutHandle: setTimeout(() => {
        if (!pendingKingdomChallenges.has(challengeId)) return;
        pendingKingdomChallenges.delete(challengeId);
        assignSeatToCitizen(
          seatId,
          clientId,
          `⚔️ ${holder.name} không dám ứng chiến Chiến Thư! ${c.name} nghiễm nhiên đoạt chức ${seat.icon} ${seat.name}!`
        );
        broadcastKingdomState();
        const cSock = io.sockets.sockets.get(socket.id);
        if (cSock) {
          cSock.emit('kingdomNotice', {
            text: `${holder.name} đã bỏ cuộc trước Chiến Thư! Bạn đoạt chức ${seat.icon} ${seat.name}!`,
          });
        }
      }, 25000),
    };
    pendingKingdomChallenges.set(challengeId, challenge);

    for (const sid of defenderProf.sockets) {
      const dSock = io.sockets.sockets.get(sid);
      if (dSock) {
        dSock.emit('kingdomChallengeIncoming', {
          challengeId,
          seatId,
          seatName: seat.name,
          seatIcon: seat.icon,
          gameType: validGame,
          challengerName: c.name,
          challengerAnimal: c.animal,
        });
      }
    }

    if (typeof ack === 'function') {
      ack({
        ok: true,
        status: 'challenged',
        message: `Đã gửi Chiến Thư Lôi Đài tới ${holder.name}! Chờ ứng chiến trong 25 giây...`,
      });
    }
  });

  socket.on('kingdomRespondChallenge', ({ challengeId, accept } = {}, ack) => {
    const ch = pendingKingdomChallenges.get(challengeId);
    if (!ch || ch.defenderClientId !== clientId) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Chiến Thư đã hết hạn hoặc không tồn tại.' });
      return;
    }
    clearTimeout(ch.timeoutHandle);
    pendingKingdomChallenges.delete(challengeId);

    const cSock = io.sockets.sockets.get(ch.challengerSocketId);
    if (!accept) {
      assignSeatToCitizen(
        ch.seatId,
        ch.challengerClientId,
        `🏳️ ${ch.defenderName} từ chối ứng chiến! ${ch.challengerName} đoạt chức ${ch.seatIcon} ${ch.seatName}!`
      );
      broadcastKingdomState();
      if (cSock) {
        cSock.emit('kingdomNotice', {
          text: `${ch.defenderName} đã nhượng chức! Chúc mừng bạn nhậm chức ${ch.seatIcon} ${ch.seatName}!`,
        });
      }
      if (typeof ack === 'function') ack({ ok: true, message: `Bạn đã nhượng chức ${ch.seatName}.` });
      return;
    }

    if (!cSock) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Người thách đấu vừa rời mạng.' });
      return;
    }

    // Create live Lôi Đài Arena room and join both players!
    leaveCurrentRoom(cSock);
    leaveCurrentRoom(socket);
    removeFromQueue(cSock.id);
    removeFromQueue(socket.id);

    const [first, second] = sideKeysFor(ch.gameType);
    const code = generateRoomCode();
    const room = {
      code,
      gameType: ch.gameType,
      rule: ch.gameType === 'caro' ? 'block2' : 'standard',
      boardSize: ch.gameType === 'go' ? 9 : null,
      turnLimit: ch.gameType === 'caro' ? 30 : 60,
      isPublic: false,
      status: 'playing',
      turn: first,
      timeLeft: ch.gameType === 'caro' ? 30 : 60,
      board: null,
      moves: [],
      winner: null,
      winLine: [],
      winReason: null,
      captured: {},
      inCheck: null,
      chessMeta: null,
      goCaptures: { b: 0, w: 0 },
      goPrevHash: null,
      goPassCount: 0,
      goScore: null,
      players: {
        [first]: { id: cSock.id, name: ch.challengerName, score: 0 },
        [second]: { id: socket.id, name: ch.defenderName, score: 0 },
      },
      kingdomDuel: {
        seatId: ch.seatId,
        seatName: ch.seatName,
        challengerClientId: ch.challengerClientId,
        defenderClientId: ch.defenderClientId,
        challengerName: ch.challengerName,
        defenderName: ch.defenderName,
        challengerSymbol: first,
        defenderSymbol: second,
      },
      kingdomDuelResolved: false,
      rematchVotes: new Set(),
      pendingUndo: null,
      timerHandle: null,
      createdAt: Date.now(),
    };
    initGameBoardState(room);
    rooms.set(code, room);

    cSock.join(code);
    cSock.data.roomCode = code;
    cSock.data.symbol = first;

    socket.join(code);
    socket.data.roomCode = code;
    socket.data.symbol = second;

    const serialized = serializeRoom(room);
    cSock.emit('kingdomDuelStart', { code, symbol: first, gameType: ch.gameType, seatName: ch.seatName, room: serialized });
    socket.emit('kingdomDuelStart', { code, symbol: second, gameType: ch.gameType, seatName: ch.seatName, room: serialized });

    io.to(code).emit('systemMessage', {
      text: `⚔️ LÔI ĐÀI TRANH CHỨC ${ch.seatIcon} ${ch.seatName}! ${ch.challengerName} vs ${ch.defenderName} — Ai thắng giữ ngai!`,
      ts: Date.now(),
    });
    startTurnTimer(room);
    broadcastStats();

    if (typeof ack === 'function') ack({ ok: true, code });
  });

  socket.on('kingdomScheme', ({ type, targetSeatId } = {}, ack) => {
    const prof = clientProfiles.get(clientId);
    const c = getOrCreateCitizen(clientId, prof?.name || profile.name, prof?.animal || profile.animal);

    if (type === 'shield') {
      const seat = KD.getSeatById(c.role);
      const holder = seat ? kingdomState.seats[seat.id] : null;
      if (!holder || holder.clientId !== clientId) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Chỉ người đang giữ chức vị Hoàng Tộc / Quân Thần mới dùng được Kim Bài.' });
        return;
      }
      holder.shieldedUntil = Date.now() + 30 * 60 * 1000;
      addChronicle(`🛡️ ${c.name} (${seat.name}) kích hoạt Kim Bài Miễn Chiến trong 30 phút!`, 'normal');
      schedulePersistKingdom();
      broadcastKingdomState();
      if (typeof ack === 'function') ack({ ok: true, message: 'Đã bật Kim Bài Miễn Chiến trong 30 phút!' });
      return;
    }

    const targetSeat = KD.getSeatById(targetSeatId);
    const targetHolder = targetSeat ? kingdomState.seats[targetSeatId] : null;
    if (!targetHolder) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Ghế này đang trống, không thể dùng mưu kế.' });
      return;
    }
    if (targetHolder.clientId === clientId) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Không thể tự tung mưu kế lên chính mình.' });
      return;
    }
    const targetCitizen = kingdomState.citizens[targetHolder.clientId];
    if (!targetCitizen) return;

    if (type === 'rumor') {
      targetCitizen.prestige = Math.max(0, (targetCitizen.prestige || 0) - 20);
      addChronicle(
        `🌙 Đêm khuya có kẻ ẩn danh tung tin đồn thất thiệt về ${targetSeat.icon} ${targetSeat.name} (${targetCitizen.name}), khiến Uy Danh giảm 20!`,
        'scheme'
      );
      schedulePersistKingdom();
      broadcastKingdomState();
      if (typeof ack === 'function') ack({ ok: true, message: `Đã tung tin đồn ẩn danh! Uy Danh của ${targetCitizen.name} giảm 20.` });
      return;
    }

    if (type === 'impeach') {
      targetCitizen.merit = Math.max(0, (targetCitizen.merit || 0) - 35);
      targetCitizen.prestige = Math.max(0, (targetCitizen.prestige || 0) - 15);
      addChronicle(
        `📜 ${c.name} dâng Tấu Sớ Luận Tội ${targetSeat.icon} ${targetSeat.name} (${targetCitizen.name}) trước triều! Công Trạng -35, Uy Danh -15.`,
        'scheme'
      );
      schedulePersistKingdom();
      broadcastKingdomState();
      if (typeof ack === 'function') ack({ ok: true, message: `Đã dâng Tấu Sớ Luận Tội ${targetCitizen.name}!` });
      return;
    }

    if (typeof ack === 'function') ack({ ok: false, error: 'Mưu kế không hợp lệ.' });
  });

  socket.on('kingdomDecree', ({ text } = {}, ack) => {
    const kingHolder = kingdomState.seats.king;
    if (!kingHolder || kingHolder.clientId !== clientId) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Chỉ Hoàng Đế đương nhiệm mới được ban Thánh Chỉ!' });
      return;
    }
    const cleaned = sanitizeChat(text);
    if (!cleaned) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Nội dung Thánh Chỉ không được để trống.' });
      return;
    }
    kingdomState.decree = { text: cleaned, by: kingHolder.name, ts: Date.now() };
    addChronicle(`📜 THÁNH CHỈ HOÀNG ĐẾ (${kingHolder.name}): "${cleaned}"`, 'royal');
    io.emit('globalAnnouncement', { text: `👑 THÁNH CHỈ: "${cleaned}" — Hoàng Đế ${kingHolder.name}` });
    schedulePersistKingdom();
    broadcastKingdomState();
    if (typeof ack === 'function') ack({ ok: true, message: 'Đã ban bố Thánh Chỉ toàn vương quốc!' });
  });

  socket.on('kingdomProposeMarriage', ({ targetClientId } = {}, ack) => {
    if (!targetClientId || targetClientId === clientId) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Hãy chọn một người chơi khác đang trực tuyến.' });
      return;
    }
    const prof = clientProfiles.get(clientId);
    const me = getOrCreateCitizen(clientId, prof?.name || profile.name, prof?.animal || profile.animal);
    const target = kingdomState.citizens[targetClientId];
    const targetProf = clientProfiles.get(targetClientId);
    if (!target || !targetProf || targetProf.sockets.size === 0) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Người này hiện không trực tuyến.' });
      return;
    }
    const proposalId = `mar_${crypto.randomBytes(4).toString('hex')}`;
    pendingMarriageProposals.set(proposalId, {
      id: proposalId,
      fromClientId: clientId,
      fromName: me.name,
      toClientId: targetClientId,
      toName: target.name,
      createdAt: Date.now(),
    });
    for (const sid of targetProf.sockets) {
      const s = io.sockets.sockets.get(sid);
      if (s) {
        s.emit('kingdomMarriageIncoming', {
          proposalId,
          fromName: me.name,
          fromAnimal: me.animal,
          fromRank: getCitizenRankInfo(me).title,
        });
      }
    }
    if (typeof ack === 'function') ack({ ok: true, message: `Đã gửi sính lễ cầu hôn tới ${target.name}!` });
  });

  socket.on('kingdomRespondMarriage', ({ proposalId, accept } = {}, ack) => {
    const prop = pendingMarriageProposals.get(proposalId);
    if (!prop || prop.toClientId !== clientId) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Lời cầu hôn đã hết hạn.' });
      return;
    }
    pendingMarriageProposals.delete(proposalId);
    const from = kingdomState.citizens[prop.fromClientId];
    const to = kingdomState.citizens[prop.toClientId];
    if (!accept || !from || !to) {
      if (typeof ack === 'function') ack({ ok: true, message: 'Bạn đã khéo léo từ chối lời cầu hôn.' });
      return;
    }
    // Clear old spouses if any
    if (from.spouseId && kingdomState.citizens[from.spouseId]) {
      kingdomState.citizens[from.spouseId].spouseId = null;
      kingdomState.citizens[from.spouseId].spouseName = null;
    }
    if (to.spouseId && kingdomState.citizens[to.spouseId]) {
      kingdomState.citizens[to.spouseId].spouseId = null;
      kingdomState.citizens[to.spouseId].spouseName = null;
    }
    from.spouseId = to.clientId;
    from.spouseName = to.name;
    to.spouseId = from.clientId;
    to.spouseName = from.name;
    addChronicle(`💍 HỶ SỰ VƯƠNG QUỐC! ${from.name} và ${to.name} chính thức thành hôn kết duyên phu thê!`, 'royal');
    schedulePersistKingdom();
    broadcastKingdomState();
    if (typeof ack === 'function') ack({ ok: true, message: `Chúc mừng bạn và ${from.name} đã thành hôn!` });
  });

  socket.on('kingdomAdoptChild', ({ targetClientId } = {}, ack) => {
    const prof = clientProfiles.get(clientId);
    const me = getOrCreateCitizen(clientId, prof?.name || profile.name, prof?.animal || profile.animal);
    const myRank = getCitizenRankInfo(me);
    if (myRank.tier < 3) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Chỉ Quân Thần hoặc Hoàng Tộc mới được nhận Con Nuôi lập phủ đệ.' });
      return;
    }
    if (!targetClientId || targetClientId === clientId) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Chọn một người chơi khác.' });
      return;
    }
    const target = kingdomState.citizens[targetClientId];
    if (!target) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Không tìm thấy thần dân này.' });
      return;
    }
    if (!Array.isArray(me.childrenIds)) me.childrenIds = [];
    const maxChildren = me.role === 'tran_bac_hau' ? 3 : 2;
    if (me.childrenIds.length >= maxChildren) {
      if (typeof ack === 'function') ack({ ok: false, error: `Phủ đệ của bạn đã đủ tối đa ${maxChildren} Con Nuôi.` });
      return;
    }
    if (!me.childrenIds.includes(targetClientId)) {
      me.childrenIds.push(targetClientId);
    }
    target.parentId = me.clientId;
    target.parentName = me.name;
    addChronicle(`🏮 ${myRank.icon} ${myRank.title} (${me.name}) nhận ${target.name} làm Công Tử / Tiểu Thư trong phủ đệ!`, 'normal');
    schedulePersistKingdom();
    broadcastKingdomState();
    if (typeof ack === 'function') ack({ ok: true, message: `Đã nhận ${target.name} vào phủ đệ!` });
  });

  socket.on('kingdomChat', ({ text } = {}, ack) => {
    const cleaned = sanitizeChat(text);
    if (!cleaned) return;
    const prof = clientProfiles.get(clientId);
    const c = getOrCreateCitizen(clientId, prof?.name || profile.name, prof?.animal || profile.animal);
    const rank = getCitizenRankInfo(c);
    const msg = {
      sender: c.name,
      animal: c.animal,
      rankTitle: rank.title,
      rankIcon: rank.icon,
      tier: rank.tier,
      text: cleaned,
      ts: Date.now(),
    };
    kingdomState.chat.push(msg);
    if (kingdomState.chat.length > 40) kingdomState.chat.shift();
    schedulePersistKingdom();
    io.emit('kingdomChatMessage', msg);
    if (typeof ack === 'function') ack({ ok: true });
  });

  socket.on('leaveRoom', () => {
    leaveCurrentRoom(socket);
  });

  socket.on('disconnect', () => {
    const v = onlineVisitors.get(socket.id);
    onlineVisitors.delete(socket.id);
    if (v) {
      const prof = clientProfiles.get(v.clientId);
      if (prof) {
        prof.sockets.delete(socket.id);
        if (prof.sockets.size === 0) {
          // Keep profile briefly or clean up so name returns to pool when all tabs of this browser close
          clientProfiles.delete(v.clientId);
        }
      }
    }
    removeFromQueue(socket.id);
    leaveCurrentRoom(socket);
    broadcastVisitors();
    broadcastRarePets();
    broadcastStats();
  });
});

initUserStore()
  .then(() => initKingdomStore())
  .then(() => {
    server.listen(PORT, () => {
      console.log(`CongTuaOnline server running at http://localhost:${PORT} (dbMode=${dbMode})`);
    });
  });
