#!/usr/bin/env node
// Mock edu-live class server for working on the instructor dashboard without the Spring server.
// It follows protocol/README.md for the instructor side only.
//
//   node mock/server.mjs           mock/state.json (3 students), timestamps moved to "now"
//   node mock/server.mjs --class   the sample plus 17 made-up students, to see the board at class size
//   MOCK_CLOCK_SKEW_SEC=3600 …     the "server" clock runs an hour ahead of this PC; waiting times must not change
//
// mock/state.json is the dashboard's own copy of protocol/samples/state.json, with a section ID that exists in the
// outline and two more AI log entries (reexplain with sectionId, concept with question).
//
// What it serves (port MOCK_PORT, default 8787):
//   /dashboard/...       the built dashboard from server/src/main/resources/static/dashboard/, as Spring would
//   /api/v1/...          stubs of the REST rows the dashboard uses
//   /ws/instructor       { type: "auth", token } → auth.ok + state; every instructor message is logged
// `npm run dev` (Vite, port 5173) proxies /api and /ws here.
//
// Sign in with room K7PQ2M and recovery code MOCK-RECOVERY (owner), or invite code MOCK-INVITE (co-instructor).
// Tokens are never printed; the log shows "<token>" instead.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const PORT = Number(process.env.MOCK_PORT || 8787);
const CLASS = process.argv.includes('--class');
const STATIC_DIR = path.join(repo, 'server/src/main/resources/static/dashboard');
const SAMPLE = path.join(here, 'state.json');
const SKEW_MS = Number(process.env.MOCK_CLOCK_SKEW_SEC || 0) * 1000;

/** The mock server's clock: this PC's clock plus MOCK_CLOCK_SKEW_SEC. Every timestamp the mock sends uses it. */
const serverNow = () => Date.now() + SKEW_MS;
const isoAt = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');

const RECOVERY_CODE = 'MOCK-RECOVERY';
const INVITE_CODE = 'MOCK-INVITE';

/** token → { role, name } */
const tokens = new Map([['mock-owner-token', { role: 'owner', name: 'owner' }]]);
let inviteCode = INVITE_CODE;

// ---------- state ----------

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;

function walk(v, fn) {
  if (Array.isArray(v)) return v.map((x) => walk(x, fn));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, fn)]));
  return fn(v);
}

/**
 * Moves every timestamp so the sample's serverTime becomes "now" on the mock's clock (or, without one, the newest
 * timestamp becomes 20 seconds ago). Waiting times then look like a live class.
 */
function rebase(state) {
  let anchor = Date.parse(state.serverTime ?? '');
  if (Number.isNaN(anchor)) {
    anchor = 0;
    walk(state, (v) => { if (typeof v === 'string' && ISO.test(v)) anchor = Math.max(anchor, Date.parse(v) + 20_000); return v; });
  }
  const shift = serverNow() - anchor;
  return walk(state, (v) => (typeof v === 'string' && ISO.test(v) ? isoAt(Date.parse(v) + shift) : v));
}

const sample = JSON.parse(fs.readFileSync(SAMPLE, 'utf8'));
let state = rebase(sample.state);
for (const s of state.students) s.lastReply ??= null;
if (CLASS) state = addClass(state);

/** studentId → { taskId, files, reason, at } */
const snapshots = new Map();
snapshots.set('s_a1b2c3', {
  taskId: '01-first-page/02-cafe-name',
  reason: 'hand',
  at: state.students.find((s) => s.id === 's_a1b2c3')?.hand?.raisedAt ?? isoAt(serverNow()),
  files: [
    {
      path: 'index.html',
      content: [
        '<!DOCTYPE html>',
        '<html lang="vi">',
        '<head>',
        '  <meta charset="UTF-8">',
        '  <title>Quán Cà Phê Phố Cổ</title>',
        '  <link rel="stylesheet" href="style.css">',
        '</head>',
        '<body>',
        '  <h1>Quán Cà Phê Phố Cổ</h1>',
        '  Cà phê trứng ngon nhất phố cổ.',
        '  <script src="script.js"></script>',
        '</body>',
        '</html>',
        '',
      ].join('\n'),
    },
    { path: 'style.css', content: 'body {\n  font-family: sans-serif;\n  margin: 24px;\n}\n\nh1 {\n  color: #6b3e26;\n}\n' },
    { path: 'script.js', content: "console.log('Xin chào!');\ndocument.title = document.title + ' ☕';\n" },
  ],
});

// ---------- a made-up class (--class) ----------

function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addClass(base) {
  const rand = rng(20261214);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const items = base.course.lessons.flatMap((l) => l.items);
  // Test and section IDs come from the outline (protocol 2.4: items carry sections and tests).
  const testIds = (item) => (item.tests ?? []).map((t) => t.id);
  const sectionIds = (item) => (item.sections ?? []).map((x) => x.id).filter((id) => id !== 'tóm-tắt');
  const names = ['Dũng', 'Giang', 'Hà', 'Hải', 'Hạnh', 'Hiếu', 'Hoa', 'Huy', 'Khánh', 'Lan', 'Linh', 'Long', 'Mai', 'Minh', 'Ngọc', 'Phúc', 'Quân', 'Thảo', 'Trang', 'Vy'];
  const questions = ['Ảnh của em không hiện ra', 'Thẻ title đặt ở đâu ạ?', 'Em bấm Kiểm tra mà vẫn sai', null];
  const now = serverNow();
  const iso = (msAgo) => isoAt(now - msAgo);
  const used = new Set(base.students.map((s) => s.seat));
  const seats = Array.from({ length: 20 }, (_, i) => String(i + 1)).filter((s) => !used.has(s));
  const students = [...base.students];
  const hard = structuredClone(base.hard);
  const failures = structuredClone(base.failures);
  let hands = 0;

  seats.forEach((seat, n) => {
    const id = `s_mock${String(n).padStart(2, '0')}`;
    const online = rand() > 0.12;
    const progress = Math.min(items.length - 1, Math.floor(rand() * 9) + 2);
    const tasks = {};
    for (let i = 0; i <= progress; i++) {
      const item = items[i];
      const practice = item.kind === 'closed' || item.kind === 'open';
      const last = i === progress;
      const t = { status: 'new', attempts: 0, failing: [], hintLevel: 0, hard: 0, stuck: false, updatedAt: iso((progress - i + 1) * 120_000) };
      if (!practice) {
        t.status = last && rand() < 0.5 ? 'new' : 'done';
        if (sectionIds(item).length > 0 && rand() < 0.3) {
          t.hard = 1 + Math.floor(rand() * 2);
          const sec = pick(sectionIds(item));
          hard[item.id] ??= {};
          hard[item.id][sec] = (hard[item.id][sec] ?? 0) + t.hard;
        }
      } else if (!last) {
        t.status = 'passed';
        t.attempts = 1 + Math.floor(rand() * 3);
        t.hintLevel = rand() < 0.35 ? 1 + Math.floor(rand() * 2) : 0;
      } else {
        t.status = rand() < 0.25 ? 'new' : 'failed';
        if (t.status === 'failed') {
          t.attempts = 1 + Math.floor(rand() * 5);
          t.failing = [pick(testIds(item).length ? testIds(item) : ['unknown_test'])];
          t.hintLevel = Math.min(3, Math.floor(rand() * (t.attempts + 1)) % 4);
          t.stuck = t.attempts >= 3 && rand() < 0.6;
          for (const test of t.failing) {
            failures[item.id] ??= {};
            const f = (failures[item.id][test] ??= { fails: 0, students: 0 });
            f.fails += t.attempts;
            f.students += 1;
          }
        }
      }
      tasks[item.id] = t;
    }
    const current = online ? items[progress].id : null;
    let hand = null;
    if (online && hands < 2 && rand() < 0.25) {
      hands++;
      hand = { raisedAt: iso(30_000 + Math.floor(rand() * 200_000)), taskId: current, text: pick(questions) };
    }
    students.push({
      id, name: names[n % names.length], seat, online, currentTask: current,
      lastSeen: iso(online ? Math.floor(rand() * 25_000) : 600_000 + Math.floor(rand() * 1_200_000)), hand,
      lastReply: hand && rand() < 0.5 ? 'Chờ một chút nhé.' : null, tasks,
    });
  });

  // Includes an answer that passed on the second try and one the validator rejected (it leaks the answer).
  const extraLog = students.slice(3, 9).map((s, i) => {
    const taskId = s.currentTask ?? items[1].id;
    const ok = i % 3 !== 2;
    return {
      at: iso(60_000 * (i + 2)), studentId: s.id, name: s.name, taskId, mode: i % 2 ? 'hint' : 'reexplain', level: i % 2 ? 1 : null, ok,
      question: null, sectionId: i % 2 ? null : (sectionIds(items.find((x) => x.id === taskId) ?? {})[0] ?? null),
      note: i % 2 ? 'Em không biết sai ở đâu' : null,
      text: ok ? 'Hãy xem lại phần kết quả mong đợi và so sánh với trang của em.' : 'Em hãy viết <p>Cà phê trứng</p> ngay dưới thẻ h1.',
      followupQuestion: ok && i % 2 ? 'Trang của em đang khác ở chỗ nào?' : null,
      summaryKo: ok ? '기대 결과와 비교해 보라고만 함' : 'p 태그와 정답 줄을 그대로 줌',
      validatorFailures: ok ? (i === 1 ? ['l1_tag'] : []) : ['l1_tag', 'solution_line'],
    };
  });
  return {
    ...base,
    students,
    hard,
    failures,
    reactions: { lost: 4, done: 6, too_fast: 3, too_slow: 1 },
    aiLog: [...base.aiLog, ...extraLog].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
    aiUsage: { today: 47, limit: 600 },
  };
}

// ---------- logging ----------

function log(...args) {
  const t = new Date().toTimeString().slice(0, 8);
  console.log(`[${t}]`, ...args);
}

/** The message as logged: the auth token is replaced, so tokens never end up in the log. */
function redactToken(msg) {
  return msg && typeof msg === 'object' && 'token' in msg ? { ...msg, token: '<token>' } : msg;
}

// ---------- WebSocket /ws/instructor ----------

const wss = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
const sockets = new Set();

/** The state message, stamped with the mock's clock (protocol 2.4 serverTime). */
function stateMessage() {
  return JSON.stringify({ type: 'state', state: { ...state, serverTime: isoAt(serverNow()) } });
}

function broadcastState() {
  const data = stateMessage();
  for (const ws of sockets) if (ws.authed) ws.send(data);
}

function student(id) {
  return state.students.find((s) => s.id === id);
}

function handleInstructor(ws, msg) {
  switch (msg.type) {
    case 'send': {
      const cmd = msg.cmd ?? {};
      const target = msg.target?.all ? 'all' : (msg.target?.students ?? []).join(',');
      log(`  → students ${target}: ${cmd.type}`, JSON.stringify(cmd.payload ?? {}));
      if (cmd.type === 'cmd.hand.reply') {
        for (const id of msg.target?.students ?? []) {
          const s = student(id);
          if (s) s.lastReply = String(cmd.payload?.text ?? '');
        }
        broadcastState();
      }
      if (cmd.type === 'cmd.snapshot.request') {
        // Pretend the student's extension answers with a snapshot a second later.
        for (const id of msg.target?.students ?? []) {
          setTimeout(() => {
            const s = student(id);
            if (!s) return;
            const taskId = cmd.payload?.taskId ?? s.currentTask;
            snapshots.set(id, {
              taskId, reason: 'request', at: isoAt(serverNow()),
              files: [{ path: 'index.html', content: `<!DOCTYPE html>\n<html lang="vi">\n<head>\n  <meta charset="UTF-8">\n  <title>Quán của ${s.name}</title>\n</head>\n<body>\n  <h1>Quán của ${s.name}</h1>\n  <p>Chào mừng!</p>\n</body>\n</html>\n` }],
            });
            log(`  ← snapshot.code from ${id} (reason request)`);
          }, 1000);
        }
      }
      break;
    }
    case 'hand.resolve': {
      const s = student(msg.studentId);
      if (s?.hand) {
        s.hand = null;
        log(`  → ${msg.studentId}: cmd.hand.resolved`);
        broadcastState();
      }
      break;
    }
    case 'ai.modes': {
      for (const [m, on] of Object.entries(msg.enabled ?? {})) if (m in state.room.aiModes) state.room.aiModes[m] = !!on;
      log('  → all students: cmd.ai.modes', JSON.stringify(state.room.aiModes));
      broadcastState();
      break;
    }
    default:
      log('  (unknown instructor message type)');
  }
}

wss.on('connection', (ws) => {
  sockets.add(ws);
  ws.authed = false;
  const timer = setTimeout(() => { if (!ws.authed) ws.close(4001, 'auth timeout'); }, 5000);
  ws.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(String(data)); } catch { log('ws ← (not JSON)'); return; }
    log('ws ←', JSON.stringify(redactToken(msg)));
    if (!ws.authed) {
      const who = msg.type === 'auth' ? tokens.get(msg.token) : undefined;
      // Like the real server: one reason for every refused token (closing a room kills its tokens).
      if (!who || state.room.closed) { ws.send(JSON.stringify({ type: 'auth.error', reason: 'token' })); ws.close(1008, 'bad token'); return; }
      ws.authed = true;
      clearTimeout(timer);
      ws.send(JSON.stringify({ type: 'auth.ok', role: who.role, room: state.room.code }));
      ws.send(stateMessage());
      log(`ws   ${who.role} "${who.name}" signed in`);
      return;
    }
    handleInstructor(ws, msg);
  });
  ws.on('close', () => { sockets.delete(ws); clearTimeout(timer); });
});

// ---------- HTTP ----------

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.ico': 'image/x-icon', '.png': 'image/png' };

function send(res, status, body, headers = {}) {
  const isJson = body !== undefined && typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(status, { 'Cache-Control': 'no-store', ...(isJson ? { 'Content-Type': 'application/json; charset=utf-8' } : {}), ...headers });
  res.end(isJson ? JSON.stringify(body) : body);
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const c of req) {
    size += c.length;
    if (size > 64 * 1024) throw new Error('too big');
    chunks.push(c);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
}

function bearer(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization ?? '');
  return m ? tokens.get(m[1]) : undefined;
}

function serveStatic(req, res, pathname) {
  if (!fs.existsSync(STATIC_DIR)) {
    send(res, 404, 'Dashboard not built yet. Run `npm run build` in dashboard/, or use `npm run dev` (port 5173).', { 'Content-Type': 'text/plain; charset=utf-8' });
    return;
  }
  if (pathname === '/dashboard') { send(res, 301, '', { Location: '/dashboard/' }); return; }
  const rel = decodeURIComponent(pathname.slice('/dashboard/'.length)) || 'index.html';
  const file = path.resolve(STATIC_DIR, rel);
  if (!file.startsWith(STATIC_DIR + path.sep)) { send(res, 403, 'forbidden'); return; }
  const target = fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(STATIC_DIR, 'index.html');
  send(res, 200, fs.readFileSync(target), { 'Content-Type': TYPES[path.extname(target)] ?? 'application/octet-stream' });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const p = url.pathname;
  if (req.method === 'GET' && (p === '/dashboard' || p.startsWith('/dashboard/'))) return serveStatic(req, res, p);
  if (req.method === 'GET' && p === '/') return send(res, 302, '', { Location: '/dashboard/' });
  if (!p.startsWith('/api/')) return send(res, 404, { reason: 'not_found' });

  log(`http ${req.method} ${p}`);
  if (req.method === 'GET' && p === '/api/v1/health') return send(res, 200, { ok: true, ai: true, policy: 'passcode' });

  const m = /^\/api\/v1\/rooms\/([^/]+)(\/.*)?$/.exec(p);
  if (!m) return send(res, 404, { reason: 'not_found' });
  const code = decodeURIComponent(m[1]);
  const rest = m[2] ?? '';
  if (code !== state.room.code) return send(res, 404, { reason: 'room_not_found' });

  try {
    if (req.method === 'POST' && rest === '/recover') {
      const body = await readJson(req);
      if (state.room.closed) return send(res, 410, { reason: 'room_closed' });
      if (body.recoveryCode !== RECOVERY_CODE) return send(res, 401, { reason: 'recovery' });
      const token = `mock-owner-${crypto.randomBytes(8).toString('hex')}`;
      tokens.set(token, { role: 'owner', name: 'owner' });
      return send(res, 200, { ownerToken: token });
    }
    if (req.method === 'POST' && rest === '/instructors') {
      const body = await readJson(req);
      if (state.room.closed) return send(res, 410, { reason: 'room_closed' });
      if (body.inviteCode !== inviteCode) return send(res, 401, { reason: 'invite' });
      const token = `mock-instructor-${crypto.randomBytes(8).toString('hex')}`;
      tokens.set(token, { role: 'instructor', name: String(body.name ?? '').slice(0, 40) });
      return send(res, 200, { token });
    }

    const who = bearer(req);
    if (!who || state.room.closed) return send(res, 401, { reason: 'unauthorized' });

    if (req.method === 'POST' && rest === '/invite') {
      if (who.role !== 'owner') return send(res, 403, { reason: 'forbidden' });
      inviteCode = `MOCK-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      log(`     new invite code ${inviteCode}`);
      return send(res, 200, { instructorInviteCode: inviteCode });
    }
    if (req.method === 'POST' && rest === '/close') {
      if (who.role !== 'owner') return send(res, 403, { reason: 'forbidden' });
      state.room.closed = true;
      for (const ws of sockets) {
        if (ws.authed) ws.send(JSON.stringify({ type: 'room.closed' }));
        ws.close(1000, 'room closed');
      }
      log('     room closed: room.closed sent, sockets closed');
      return send(res, 204, '');
    }
    if (req.method === 'GET' && rest === '/signals.csv') {
      return send(res, 200, signalsCsv(), {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="signals-${state.room.code}.csv"`,
      });
    }
    const sm = /^\/students\/([^/]+)\/code$/.exec(rest);
    if (req.method === 'GET' && sm) {
      const snap = snapshots.get(decodeURIComponent(sm[1]));
      return snap ? send(res, 200, snap) : send(res, 404, { reason: 'no_snapshot' });
    }
  } catch (e) {
    return send(res, 400, { reason: 'bad_request', detail: String(e.message ?? e) });
  }
  return send(res, 404, { reason: 'not_found' });
});

/** Same columns as the extension's signals CSV: course,version,item,target,signal,value */
function signalsCsv() {
  const { courseId, courseVersion } = state.room;
  const rows = [['course', 'version', 'item', 'target', 'signal', 'value']];
  for (const [item, secs] of Object.entries(state.hard)) for (const [sec, n] of Object.entries(secs)) rows.push([courseId, courseVersion, item, sec, 'hard', n]);
  for (const [item, ts] of Object.entries(state.failures)) for (const [test, f] of Object.entries(ts)) rows.push([courseId, courseVersion, item, test, 'test_fail_students', f.students]);
  const q = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return '﻿' + rows.map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
}

server.on('upgrade', (req, socket, head) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  if (pathname !== '/ws/instructor') { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

server.listen(PORT, () => {
  log(`edu-live mock server on http://localhost:${PORT}  (${CLASS ? `${state.students.length} students` : 'sample state'}${SKEW_MS ? `, clock ${SKEW_MS / 1000}s ahead` : ''})`);
  log(`  dashboard: http://localhost:${PORT}/dashboard/  (built files)   or  npm run dev → http://localhost:5173/dashboard/`);
  log(`  sign in:   room ${state.room.code}, recovery code ${RECOVERY_CODE}  |  co-instructor invite code ${INVITE_CODE}`);
});
