// End-to-end check of class mode against a running server (not part of `npm test`):
//   E2E_SERVER=http://localhost:8090 E2E_PASSCODE=... npm run test:e2e
// Uses the extension's own class code (src/class.ts, src/zip.ts) the way the controller does: upload the full pack,
// open a room, join as a student, send events, watch the dashboard state, ask the tutor, get commands, close.
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as path from 'path';
import WebSocket from 'ws';
import { api, ClassConnection, wsUrl, type MementoLike, type ServerMessage } from '../src/class';
import { zip } from '../src/zip';

const SERVER = process.env.E2E_SERVER ?? 'http://localhost:8090';
const PASSCODE = process.env.E2E_PASSCODE ?? '';
const COURSE = path.resolve(__dirname, '../../../courses/web-basics');
const TASK = '01-first-page/02-cafe-name';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until<T>(what: string, f: () => T | undefined, ms = 10_000): Promise<T> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = f();
    if (v) return v;
    await sleep(100);
  }
  throw new Error(`timed out waiting for ${what}`);
}

function zipCourse(root: string, id: string): Buffer {
  const entries: { name: string; data: Buffer }[] = [];
  const walk = (dir: string, rel: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const abs = path.join(dir, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(abs, r);
      else entries.push({ name: `${id}/${r}`, data: fs.readFileSync(abs) });
    }
  };
  walk(root, '');
  return zip(entries);
}

async function main(): Promise<void> {
  const health = await api(SERVER, 'GET', '/api/v1/health');
  assert.equal(health.status, 200, 'server is up');
  const aiOn = health.json.ai === true;
  console.log(`health: policy=${String(health.json.policy)} ai=${aiOn}`);

  // instructor: pack and room (what eduLive.createClass does)
  const has = await api(SERVER, 'GET', '/api/v1/packs/web-basics/0.3.1');
  if (has.status === 404) {
    const form = new FormData();
    form.append('passcode', PASSCODE);
    form.append('pack', new Blob([zipCourse(COURSE, 'web-basics')], { type: 'application/zip' }), 'web-basics.zip');
    const up = await api(SERVER, 'POST', '/api/v1/packs', form, undefined, 60_000);
    assert.ok(up.status === 201 || up.status === 200, `pack upload: ${up.status} ${JSON.stringify(up.json)}`);
  }
  const room = await api(SERVER, 'POST', '/api/v1/rooms', { title: 'E2E', courseId: 'web-basics', courseVersion: '0.3.1', ownerName: '강사', passcode: PASSCODE });
  assert.equal(room.status, 201, `room: ${JSON.stringify(room.json)}`);
  const code = String(room.json.code);
  const owner = String(room.json.ownerToken);
  console.log(`room ${code}`);

  // student (what eduLive.joinClass does)
  const joined = await api(SERVER, 'POST', `/api/v1/rooms/${code}/join`, { displayName: 'E2E An', seat: '9', clientVersion: '0.1.0', courseId: 'web-basics', courseVersion: '0.3.1' });
  assert.equal(joined.status, 200);
  const store = new Map<string, unknown>();
  const memento: MementoLike = { get: <T>(k: string) => store.get(k) as T | undefined, update: async (k, v) => void store.set(k, v) };
  const received: ServerMessage[] = [];
  const conn = new ClassConnection(memento, '0.1.0', () => undefined, (m) => received.push(m), () => undefined, () => TASK);
  conn.start({ server: SERVER, room: code, token: String(joined.json.token), studentId: String(joined.json.studentId), name: 'E2E An', seat: '9' });
  await until('online', () => conn.state === 'online');
  assert.equal(conn.aiModes.hint, true, 'ai modes arrive on connect');
  conn.send('task.opened', { taskId: TASK });
  conn.send('check.completed', { taskId: TASK, attempt: 1, passed: false, results: [{ id: 'has_one_h1', status: 'pass' }, { id: 'has_p', status: 'fail' }], runtimeErrors: [] });
  conn.send('snapshot.code', { taskId: TASK, reason: 'check', files: [{ path: 'index.html', content: '<h1>Quán Mây</h1>\nCà phê ngon' }] });
  await until('acks', () => conn.pending === 0 || undefined);
  console.log('events acked');

  // dashboard socket
  const states: Record<string, unknown>[] = [];
  const t = new WebSocket(wsUrl(SERVER, '/ws/instructor'));
  t.on('open', () => t.send(JSON.stringify({ type: 'auth', token: owner })));
  t.on('message', (d) => {
    const m = JSON.parse(String(d)) as { type: string; state?: Record<string, unknown> };
    if (m.type === 'state' && m.state) states.push(m.state);
  });
  const st = await until('dashboard state', () => states.find((s) => {
    const students = s.students as { tasks: Record<string, { status: string }> }[];
    return students?.[0]?.tasks?.[TASK]?.status === 'failed';
  }));
  console.log(`dashboard sees ${(st.students as unknown[]).length} student(s), task failed`);

  // tutor
  const body = (level: number) => ({
    requestId: crypto.randomUUID(), taskId: TASK, mode: 'hint', level, note: null,
    files: [{ path: 'index.html', content: '<!DOCTYPE html>\n<html lang="vi">\n<head>\n  <meta charset="UTF-8">\n  <title>Quán cà phê</title>\n</head>\n<body>\n  <h1>Quán Mây</h1>\n  Cà phê ngon nhất phố.\n</body>\n</html>\n' }],
    check: { failing: ['has_p'], errors: [] }, console: [],
  });
  const tok = String(joined.json.token);
  const l2early = await api(SERVER, 'POST', '/api/v1/tutor', body(2), tok);
  assert.equal(l2early.status, aiOn ? 409 : 503, 'level 2 before level 1');
  const l1 = await api(SERVER, 'POST', '/api/v1/tutor', body(1), tok, 40_000);
  if (aiOn) {
    assert.equal(l1.status, 200, `tutor L1: ${l1.status} ${JSON.stringify(l1.json)}`);
    console.log(`AI L1: ${String(l1.json.text)}\n   follow-up: ${String(l1.json.followupQuestion)}`);
    const l2 = await api(SERVER, 'POST', '/api/v1/tutor', body(2), tok, 40_000);
    console.log(`AI L2 (${l2.status}): ${String(l2.json.text ?? JSON.stringify(l2.json))}`);
    assert.ok(l2.status === 200 || l2.status === 422 || l2.status === 429, 'level 2 answered, rejected by validation, or rate limited');
  } else {
    assert.equal(l1.status, 503, 'no AI credentials: ai_off');
    console.log('AI off on this server: tutor answered 503 ai_off (the extension shows the static hint)');
  }

  // instructor commands reach the student
  t.send(JSON.stringify({ type: 'send', target: { all: true }, cmd: { type: 'cmd.announce', payload: { text: 'Nghỉ 5 phút' } } }));
  await until('announcement', () => received.find((m) => m.type === 'cmd.announce'));
  t.send(JSON.stringify({ type: 'ai.modes', enabled: { hint: false } }));
  await until('modes', () => (conn.aiModes.hint === false ? true : undefined));
  console.log('announcement and AI switch arrived');

  // close
  const closed = await api(SERVER, 'POST', `/api/v1/rooms/${code}/close`, {}, owner);
  assert.equal(closed.status, 204);
  await until('room.closed', () => received.find((m) => m.type === 'room.closed'));
  conn.stop();
  t.close();
  console.log('room closed: student told, done');
}

main().then(() => {
  console.log('E2E OK');
  process.exit(0);
}, (e: unknown) => {
  console.error('E2E FAILED:', e);
  process.exit(1);
});
