'use strict';
/*
 * Door alarm backend: Express + SQLite (better-sqlite3) + ntfy push notifications.
 *
 * THIET BI LA NGUON SU THAT cho trang thai (DISARMED / ARMED / ALARM). ESP32 bao ve server
 * moi khi doi trang thai, moi khi cua mo/dong, va dinh ky (heartbeat). Server ghi log, gui thong bao
 * (kem nguyen nhan + cam bien nao), canh gac mat ket noi, va cho phep dieu khien tu xa (arm/disarm)
 * bang cach gui lenh ve thiet bi trong phan hoi cua lan POST ke tiep.
 *
 * Chay (PowerShell):
 *   $env:DEVICE_KEY="chuoi-ngau-nhien-dai-cho-esp32"
 *   $env:ADMIN_KEY="chuoi-ngau-nhien-dai-cho-ban"
 *   $env:NTFY_URL="https://ntfy.sh/ten-topic-bi-mat"     # de trong = chi in ra man hinh
 *   npm.cmd install
 *   npm.cmd start
 *
 * Bien moi truong tuy chon: PORT (8000), DB_PATH (alarm.db), OFFLINE_AFTER (120 s),
 *   COMMAND_TTL (300 s), TIMEZONE (Europe/Helsinki).
 *
 * ------------------------- GIAO UOC DU LIEU TU ESP32 -------------------------
 * POST /events        Header: X-API-Key: <DEVICE_KEY>, Content-Type: application/json
 *
 *  1) Doi trang thai:
 *     {"type":"state","state":"ARMED","reason":"button", ...anh_chup}
 *       state : DISARMED | ARMED | ALARM
 *       reason: button | dark | remote | boot | door | motion | door_closed
 *               (ALARM chi dung door hoac motion; ARMED co the la door_closed = het bao dong)
 *  2) Cua mo/dong:
 *     {"type":"door","door":"opened"|"closed", ...anh_chup}
 *  3) Dinh ky:
 *     {"type":"heartbeat","state":"ARMED", ...anh_chup}
 *  Cu van duoc chap nhan: {"type":"opened"|"closed"|"heartbeat"} (ban test 9).
 *
 *  anh_chup (tat ca tuy chon): "door":"opened"|"closed", "motion":true|false, "light":0-4095,
 *            "dark":true|false, "rssi":-127..0, "uptime":giay
 *
 *  Phan hoi: {"ok":true,"state":"ARMED","armed":true,"alarm":false,"command":"arm"|"disarm"|null}
 *    command: lenh tu xa dang cho. Thiet bi thuc hien roi bao lai bang su kien state (reason "remote").
 */
const express = require('express');
const Database = require('better-sqlite3');
const crypto = require('crypto');

const PORT = parseInt(process.env.PORT || '8000', 10);
const DB_PATH = process.env.DB_PATH || 'alarm.db';
const DEVICE_KEY = process.env.DEVICE_KEY || '';
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const NTFY_URL = process.env.NTFY_URL || ''; // empty = log to console only
const OFFLINE_AFTER = parseInt(process.env.OFFLINE_AFTER || '120', 10); // seconds without contact
const COMMAND_TTL = parseInt(process.env.COMMAND_TTL || '300', 10); // seconds a remote command stays pending
const TIMEZONE = process.env.TIMEZONE || 'Europe/Helsinki';
const CHECK_EVERY = 15; // watchdog interval, seconds

if (!DEVICE_KEY || !ADMIN_KEY) {
  console.error('Set the DEVICE_KEY and ADMIN_KEY environment variables');
  process.exit(1);
}

// ---------- Constants ----------
const STATES = new Set(['DISARMED', 'ARMED', 'ALARM']);

const REASONS = {
  button: { label: 'nút bấm trên thiết bị', source: 'button' },
  dark: { label: 'cảm biến ánh sáng (trời tối)', source: 'light' },
  remote: { label: 'lệnh từ xa', source: 'remote' },
  boot: { label: 'thiết bị vừa khởi động', source: 'system' },
  door: { label: 'cảm biến cửa (reed): cửa bị mở', source: 'reed' },
  motion: { label: 'cảm biến chuyển động (PIR)', source: 'pir' },
  door_closed: { label: 'cửa đã đóng lại (cảm biến reed)', source: 'reed' },
  sync: { label: 'đồng bộ định kỳ', source: 'system' },
  unknown: { label: 'không rõ', source: 'unknown' },
};

const STATE_LABEL = {
  DISARMED: 'ĐÃ TẮT giám sát (DISARMED)',
  ARMED: 'ĐANG BẬT giám sát (ARMED)',
  ALARM: 'BÁO ĐỘNG (ALARM)',
  UNKNOWN: 'chưa rõ',
};

// ---------- Database ----------
const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.exec(`
  CREATE TABLE IF NOT EXISTS events (
    id    INTEGER PRIMARY KEY AUTOINCREMENT,
    ts    INTEGER NOT NULL,
    type  TEXT NOT NULL,
    armed INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);
  CREATE TABLE IF NOT EXISTS state (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

// Nang cap bang events cu (neu da co alarm.db tu phien ban truoc): them cac cot moi.
{
  const have = new Set(db.prepare('PRAGMA table_info(events)').all().map((c) => c.name));
  for (const col of ['state', 'reason', 'source', 'detail']) {
    if (!have.has(col)) db.exec(`ALTER TABLE events ADD COLUMN ${col} TEXT`);
  }
}

const stmts = {
  getState: db.prepare('SELECT value FROM state WHERE key = ?'),
  setState: db.prepare(
    'INSERT INTO state(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ),
  delState: db.prepare('DELETE FROM state WHERE key = ?'),
  addEvent: db.prepare(
    'INSERT INTO events(ts, type, armed, state, reason, source, detail) VALUES(?, ?, ?, ?, ?, ?, ?)'
  ),
};

const now = () => Math.floor(Date.now() / 1000);

function getState(key, def = null) {
  const row = stmts.getState.get(key);
  return row ? row.value : def;
}
function setState(key, value) {
  stmts.setState.run(key, String(value));
}
function delState(key) {
  stmts.delState.run(key);
}
const isArmedState = (s) => s === 'ARMED' || s === 'ALARM';

function addEvent(type, { state = null, reason = null, source = null, detail = null } = {}) {
  stmts.addEvent.run(
    now(),
    type,
    isArmedState(state) ? 1 : 0,
    state,
    reason,
    source,
    detail ? JSON.stringify(detail) : null
  );
}

// ---------- Formatting ----------
let timeFmt;
try {
  timeFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
} catch (e) {
  console.error(`Invalid TIMEZONE "${TIMEZONE}", falling back to UTC`);
  timeFmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}
const timeStr = () => timeFmt.format(new Date());

function doorText(d) {
  return d === 'opened' ? 'MỞ' : d === 'closed' ? 'ĐÓNG' : 'chưa rõ';
}

// Dong mo ta trang thai hien tai (doc tu DB sau khi da cap nhat).
function statusLines() {
  const lines = [];
  lines.push(`Cửa: ${doorText(getState('door', 'unknown'))}`);
  const motion = getState('motion');
  if (motion !== null) lines.push(`Chuyển động: ${motion === '1' ? 'CÓ' : 'không'}`);
  const light = getState('light');
  if (light !== null) {
    const dark = getState('dark');
    lines.push(`Ánh sáng: ${light}${dark === '1' ? ' (tối)' : dark === '0' ? ' (sáng)' : ''}`);
  }
  const rssi = getState('rssi');
  if (rssi !== null) lines.push(`Wi-Fi: ${rssi} dBm`);
  return lines;
}

// ---------- Notifications ----------
// Chu y: header HTTP (Title, Tags) chi duoc chua ky tu ASCII. Noi dung (body) co the co tieng Viet.
const asciiOnly = (s) => String(s).replace(/[^\x20-\x7e]/g, '');

async function notify(title, message, priority = 'default', tags = '') {
  console.log(`[notify] ${title}: ${message.replace(/\n/g, ' | ')}`);
  if (!NTFY_URL) return;
  const headers = { Title: asciiOnly(title), Priority: priority };
  if (tags) headers.Tags = asciiOnly(tags);
  try {
    const res = await fetch(NTFY_URL, {
      method: 'POST',
      body: message,
      headers,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) console.error(`[notify] ntfy responded with HTTP ${res.status}`);
  } catch (err) {
    console.error(`[notify] failed to send: ${err.message}`);
  }
}

function notifyStateChange(info) {
  const { prevState, newState, reason } = info;
  const r = REASONS[reason] || REASONS.unknown;
  const lines = [];
  let title;
  let priority = 'default';
  let tags;

  if (reason === 'boot') {
    title = 'Device restarted';
    lines.push('Thiết bị vừa khởi động lại (mất điện hoặc reset).');
    lines.push(`Chế độ hiện tại: ${STATE_LABEL[newState]}`);
    if (isArmedState(prevState)) priority = 'high';
    tags = 'recycle,warning';
  } else if (newState === 'ALARM') {
    title = 'ALARM!';
    priority = 'urgent';
    tags = 'rotating_light,warning';
    lines.push('BÁO ĐỘNG!');
    lines.push(`Nguyên nhân: ${r.label}`);
  } else if (prevState === 'ALARM' && newState === 'ARMED') {
    title = 'Alarm ended';
    tags = 'white_check_mark,lock';
    lines.push('Báo động đã kết thúc, thiết bị trở về chế độ ARMED.');
    lines.push(`Lý do: ${r.label}`);
  } else if (newState === 'ARMED') {
    title = 'Alarm ARMED';
    tags = 'lock';
    lines.push(`Chế độ: ${STATE_LABEL.ARMED}`);
    lines.push(`Nguyên nhân: ${r.label}`);
  } else {
    title = 'Alarm DISARMED';
    tags = 'unlock';
    lines.push(`Chế độ: ${STATE_LABEL.DISARMED}`);
    lines.push(`Nguyên nhân: ${r.label}`);
  }
  lines.push(...statusLines());
  lines.push(`Lúc ${timeStr()}`);
  notify(title, lines.join('\n'), priority, tags);
}

function notifyDoor(info) {
  const opened = info.newDoor === 'opened';
  const state = info.newState;
  const lines = [
    `Cửa vừa ${opened ? 'MỞ' : 'ĐÓNG'} (cảm biến từ reed)`,
    `Chế độ: ${STATE_LABEL[state] || STATE_LABEL.UNKNOWN}`,
    ...statusLines().filter((l) => !l.startsWith('Cửa:')),
    `Lúc ${timeStr()}`,
  ];
  const priority = opened && isArmedState(state) ? 'high' : opened ? 'default' : 'low';
  notify(opened ? 'Door OPENED' : 'Door CLOSED', lines.join('\n'), priority, opened ? 'door,warning' : 'door');
}

// ---------- Auth ----------
const sha256 = (s) => crypto.createHash('sha256').update(s).digest();

function requireKey(expected) {
  const expectedHash = sha256(expected);
  return (req, res, next) => {
    const provided = req.get('X-API-Key');
    if (!provided || !crypto.timingSafeEqual(sha256(provided), expectedHash)) {
      return res.status(401).json({ detail: 'Invalid API key' });
    }
    next();
  };
}
const requireDevice = requireKey(DEVICE_KEY);
const requireAdmin = requireKey(ADMIN_KEY);

// ---------- Remote commands ----------
function getPendingCommand() {
  const cmd = getState('pending_command');
  if (!cmd) return null;
  const ts = parseInt(getState('pending_command_ts', '0'), 10);
  if (now() - ts > COMMAND_TTL) {
    delState('pending_command');
    delState('pending_command_ts');
    return null;
  }
  return cmd;
}
function setPendingCommand(cmd) {
  setState('pending_command', cmd);
  setState('pending_command_ts', now());
}
function clearPendingCommand() {
  delState('pending_command');
  delState('pending_command_ts');
}

// ---------- Request parsing ----------
function readSnapshot(b) {
  const snap = {};
  if (b.door === 'opened' || b.door === 'closed') snap.door = b.door;
  if (typeof b.motion === 'boolean') snap.motion = b.motion;
  if (Number.isInteger(b.light) && b.light >= 0 && b.light <= 4095) snap.light = b.light;
  if (typeof b.dark === 'boolean') snap.dark = b.dark;
  if (Number.isInteger(b.rssi) && b.rssi >= -127 && b.rssi <= 0) snap.rssi = b.rssi;
  if (Number.isInteger(b.uptime) && b.uptime >= 0) snap.uptime = b.uptime;
  if (typeof b.state === 'string' && STATES.has(b.state)) snap.state = b.state;
  return snap;
}

function parseEvent(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'JSON object required' };
  }
  const snap = readSnapshot(body);
  const type = body.type;

  if (type === 'opened' || type === 'closed') {
    return { ev: { type: 'door', snap: { ...snap, door: type } } };
  }
  if (type === 'heartbeat') {
    return { ev: { type: 'heartbeat', snap } };
  }
  if (type === 'door') {
    if (body.door !== 'opened' && body.door !== 'closed') {
      return { error: 'door must be "opened" or "closed"' };
    }
    return { ev: { type: 'door', snap: { ...snap, door: body.door } } };
  }
  if (type === 'state') {
    if (typeof body.state !== 'string' || !STATES.has(body.state)) {
      return { error: 'state must be one of: DISARMED, ARMED, ALARM' };
    }
    const reason = typeof body.reason === 'string' && REASONS[body.reason] ? body.reason : 'unknown';
    return { ev: { type: 'state', state: body.state, reason, snap } };
  }
  return { error: 'type must be one of: state, door, heartbeat (or legacy opened, closed)' };
}

// ---------- Record one event (single transaction) ----------
const recordEvent = db.transaction((ev) => {
  const prevState = getState('state', 'UNKNOWN');
  const prevDoor = getState('door', 'unknown');
  const wasOnline = getState('online', '1') === '1';
  const s = ev.snap;

  setState('last_seen', now());

  let cameBack = false;
  if (!wasOnline) {
    setState('online', 1);
    addEvent('online', { state: prevState, reason: 'system', source: 'system' });
    cameBack = true;
  }

  // Anh chup cam bien
  if (s.motion !== undefined) setState('motion', s.motion ? 1 : 0);
  if (s.light !== undefined) setState('light', s.light);
  if (s.dark !== undefined) setState('dark', s.dark ? 1 : 0);
  if (s.rssi !== undefined) setState('rssi', s.rssi);
  if (s.uptime !== undefined) setState('uptime', s.uptime);

  // Cua
  let doorChanged = false;
  let newDoor = prevDoor;
  if (s.door) {
    newDoor = s.door;
    if (s.door !== prevDoor) {
      doorChanged = true;
      setState('door', s.door);
    }
  }

  // Trang thai
  let newState = prevState;
  let stateChanged = false;
  let reason = null;
  let synced = false;

  if (ev.type === 'state') {
    newState = ev.state;
    reason = ev.reason;
    stateChanged = newState !== prevState;
    setState('state', newState);
    setState('last_reason', reason);
  } else if (s.state && s.state !== prevState) {
    // heartbeat/door mang theo state khac voi server -> dong bo
    newState = s.state;
    reason = 'sync';
    stateChanged = true;
    synced = true;
    setState('state', newState);
    setState('last_reason', reason);
  }

  if (ev.type === 'state' && (stateChanged || ev.reason === 'boot')) {
    addEvent('state', {
      state: newState,
      reason,
      source: (REASONS[reason] || REASONS.unknown).source,
      detail: s,
    });
  } else if (synced) {
    addEvent('sync', { state: newState, reason: 'sync', source: 'system', detail: s });
  }

  if (doorChanged) {
    addEvent(newDoor === 'opened' ? 'door_opened' : 'door_closed', {
      state: newState,
      reason: null,
      source: 'reed',
    });
  }

  // Lenh tu xa da duoc thuc hien -> xoa
  const pending = getPendingCommand();
  if (pending === 'arm' && isArmedState(newState)) clearPendingCommand();
  if (pending === 'disarm' && newState === 'DISARMED') clearPendingCommand();

  return {
    prevState,
    newState,
    prevDoor,
    newDoor,
    stateChanged,
    doorChanged,
    reason,
    synced,
    cameBack,
    isBoot: ev.type === 'state' && ev.reason === 'boot',
    command: getPendingCommand(),
  };
});

// ---------- App ----------
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '10kb' }));

// Kiem tra server song (khong can khoa, khong tra ve du lieu nhay cam)
app.get('/health', (req, res) => res.json({ ok: true, time: now() }));

// Device endpoint
app.post('/events', requireDevice, (req, res) => {
  const parsed = parseEvent(req.body);
  if (parsed.error) return res.status(422).json({ detail: parsed.error });

  const info = recordEvent(parsed.ev);

  if (info.cameBack) {
    notify(
      'Device back online',
      `Thiết bị đã hoạt động trở lại.\nChế độ: ${STATE_LABEL[info.newState] || STATE_LABEL.UNKNOWN}\nLúc ${timeStr()}`,
      'default',
      'white_check_mark'
    );
  }
  if (parsed.ev.type === 'state' && (info.stateChanged || info.isBoot)) {
    notifyStateChange(info);
  } else if (info.synced) {
    notify(
      'State synced',
      `Server đồng bộ trạng thái từ thiết bị: ${STATE_LABEL[info.newState]}\nLúc ${timeStr()}`,
      'default',
      'arrows_counterclockwise'
    );
  }
  if (info.doorChanged && info.prevDoor !== 'unknown') {
    notifyDoor(info);
  } else if (info.doorChanged) {
    // Lan dau server biet trang thai cua: chi thong bao neu cua dang mo
    if (info.newDoor === 'opened') notifyDoor(info);
  }

  res.json({
    ok: true,
    state: info.newState,
    armed: isArmedState(info.newState),
    alarm: info.newState === 'ALARM',
    command: info.command,
  });
});

// Admin endpoints
app.get('/status', requireAdmin, (req, res) => {
  const lastSeenRaw = getState('last_seen');
  const lastSeen = lastSeenRaw ? parseInt(lastSeenRaw, 10) : null;
  const state = getState('state', 'UNKNOWN');
  const num = (k) => (getState(k) === null ? null : Number(getState(k)));
  res.json({
    state,
    armed: isArmedState(state),
    door: getState('door', 'unknown'),
    motion: getState('motion') === null ? null : getState('motion') === '1',
    light: num('light'),
    dark: getState('dark') === null ? null : getState('dark') === '1',
    rssi: num('rssi'),
    uptime: num('uptime'),
    last_reason: getState('last_reason'),
    online: getState('online', '1') === '1',
    last_seen: lastSeen,
    seconds_since_contact: lastSeen ? now() - lastSeen : null,
    pending_command: getPendingCommand(),
  });
});

app.get('/events', requireAdmin, (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 500);
  const offset = Math.max(parseInt(req.query.offset, 10) || 0, 0);
  const type = typeof req.query.type === 'string' && req.query.type ? req.query.type : null;
  const cols = 'id, ts, type, armed, state, reason, source';

  const rows = type
    ? db
        .prepare(`SELECT ${cols} FROM events WHERE type = ? ORDER BY id DESC LIMIT ? OFFSET ?`)
        .all(type, limit, offset)
    : db.prepare(`SELECT ${cols} FROM events ORDER BY id DESC LIMIT ? OFFSET ?`).all(limit, offset);

  res.json(rows);
});

// Lenh tu xa: server khong dieu khien duoc thiet bi truc tiep, ma de lenh "cho" va gui ve
// trong phan hoi cua lan POST /events ke tiep (toi da vai chuc giay, tuy chu ky heartbeat).
function handleCommand(cmd) {
  return (req, res) => {
    const state = getState('state', 'UNKNOWN');
    const already = cmd === 'arm' ? isArmedState(state) : state === 'DISARMED';
    if (already) {
      return res.json({ ok: true, queued: false, command: cmd, state, note: 'device is already in that mode' });
    }
    setPendingCommand(cmd);
    addEvent('command', { state, reason: 'remote', source: 'remote', detail: { command: cmd } });
    notify(
      cmd === 'arm' ? 'Arm command queued' : 'Disarm command queued',
      `Đã gửi lệnh ${cmd === 'arm' ? 'BẬT' : 'TẮT'} giám sát từ xa. Thiết bị sẽ nhận ở lần kết nối kế tiếp.\nLúc ${timeStr()}`,
      'low',
      cmd === 'arm' ? 'lock' : 'unlock'
    );
    res.json({
      ok: true,
      queued: true,
      command: cmd,
      state,
      door: getState('door', 'unknown'),
      warning: cmd === 'arm' && getState('door') === 'opened' ? 'door is currently open' : null,
    });
  };
}
app.post('/arm', requireAdmin, handleCommand('arm'));
app.post('/disarm', requireAdmin, handleCommand('disarm'));

// Gui thu 1 thong bao de kiem tra NTFY_URL
app.post('/test-notify', requireAdmin, (req, res) => {
  notify('Test notification', `Thông báo thử từ server báo động cửa.\nLúc ${timeStr()}`, 'default', 'bell');
  res.json({ ok: true, ntfy_configured: Boolean(NTFY_URL) });
});

// Bad JSON bodies and other errors
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ detail: 'Invalid JSON body' });
  }
  console.error(err);
  res.status(500).json({ detail: 'Internal server error' });
});

// ---------- Watchdog ----------
// Alerts if the ESP32 stops reporting (power cut, Wi-Fi jammed, tampering).
const checkOffline = db.transaction(() => {
  getPendingCommand(); // don lenh het han
  const lastSeen = getState('last_seen');
  const online = getState('online', '1') === '1';
  const state = getState('state', 'UNKNOWN');

  if (lastSeen && online && now() - parseInt(lastSeen, 10) > OFFLINE_AFTER) {
    setState('online', 0);
    addEvent('offline', { state, reason: 'system', source: 'system' });
    return { wentOffline: true, state };
  }
  return { wentOffline: false, state };
});

const watchdog = setInterval(() => {
  try {
    const { wentOffline, state } = checkOffline();
    if (wentOffline) {
      notify(
        'Device OFFLINE',
        `Mất liên lạc với thiết bị hơn ${OFFLINE_AFTER} giây (mất điện, nhiễu Wi-Fi hoặc bị phá).\n` +
          `Chế độ lần cuối: ${STATE_LABEL[state] || STATE_LABEL.UNKNOWN}\n` +
          `Cửa lần cuối: ${doorText(getState('door', 'unknown'))}\nLúc ${timeStr()}`,
        isArmedState(state) ? 'high' : 'default',
        'warning'
      );
    }
  } catch (err) {
    console.error(`[watchdog] error: ${err.message}`);
  }
}, CHECK_EVERY * 1000);

// ---------- Start / shutdown ----------
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Door alarm backend listening on port ${PORT}`);
});

function shutdown() {
  clearInterval(watchdog);
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);