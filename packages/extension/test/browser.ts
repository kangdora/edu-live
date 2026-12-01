// End-to-end check of the extension's runner in headless Chrome, on the real course packs.
// For every exercise: start/ fails, solution/ passes, and every `apply` mistake picks its own hint rule
// (format.md 13) when graded by media/runner.js inside a sandboxed srcdoc iframe, as the panel does.
// Also: task.md preview blocks report a size, and the loop guard stops `while (true) {}`.
import { spawnSync } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { pathToFileURL } from 'url';
import YAML from 'yaml';
import { loadCourse, type TestDef } from '../src/course';
import { buildWork, type Files } from '../src/document';
import { selectRule } from '../src/hints';
import { renderTask } from '../src/markdown';

const ROOT = path.resolve(__dirname, '../../..');
const RUNNER = fs.readFileSync(path.resolve(__dirname, '../media/runner.js'), 'utf8');

type Expect = { kind: 'some-fail' } | { kind: 'all-pass' } | { kind: 'rule'; rule: number } | { kind: 'block' } | { kind: 'loop' };
interface Case { label: string; doc: string; runId: string; tests: TestDef[]; timeoutMs: number; expect: Expect; rules?: any[]; order?: string[] }

function findBrowser(): string | undefined {
  if (process.env.EDU_BROWSER) return process.env.EDU_BROWSER;
  const env = process.env;
  const c = process.platform === 'win32'
    ? [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean).flatMap((b) => [
      path.join(b!, 'Google', 'Chrome', 'Application', 'chrome.exe'), path.join(b!, 'Microsoft', 'Edge', 'Application', 'msedge.exe')])
    : ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
  return c.find((p) => fs.existsSync(p));
}

const cases: Case[] = [];
let seq = 0;
const read = (dir: string, names: string[]): Files => new Map(names.map((n) => [n, fs.readFileSync(path.join(dir, ...n.split('/')))]));

for (const id of ['web-basics', 'web-basics-ko']) {
  const { course } = loadCourse(path.join(ROOT, 'courses', id));
  for (const item of course!.items) {
    const r = renderTask(item, RUNNER, `b${seq++}`);
    r.previews.forEach((p, i) => cases.push({ label: `${item.id} block ${i}`, doc: p.doc, runId: `b${seq - 1}-${i}`, tests: [], timeoutMs: 1500, expect: { kind: 'block' } }));
    if (!item.files) continue;
    const order = item.tests!.map((t) => t.id);
    const add = (label: string, files: Files, expect: Expect, rules?: any[]) => {
      const runId = `c${seq++}`;
      const doc = buildWork(files, item.entry!, RUNNER, { runId, mode: 'check', timeoutMs: item.timeoutMs, perTestMs: 1000 }, item.testsSrc).html;
      cases.push({ label: `${id}/${item.id} ${label}`, doc, runId, tests: item.tests!, timeoutMs: item.timeoutMs!, expect, rules, order });
    };
    add('start', read(path.join(item.abs, 'start'), item.files), { kind: 'some-fail' });
    add('solution', read(path.join(item.abs, 'solution'), item.files), { kind: 'all-pass' });
    const raw = YAML.parse(fs.readFileSync(path.join(item.abs, 'hints.yaml'), 'utf8')) as any[];
    const rules = raw.map((x) => ({ failing: x.when?.failing, error: x.when?.error, l1: '', l2: '' }));
    raw.forEach((rule, i) => (rule.mistakes ?? []).forEach((m: any, j: number) => {
      if (!m || !m.apply) return;
      const files = read(path.join(item.abs, 'solution'), item.files!);
      for (const e of m.apply) files.set(e.file, Buffer.from(files.get(e.file)!.toString('utf8').replace(e.find, e.replace ?? ''), 'utf8'));
      add(`mistake ${i}.${j}`, files, { kind: 'rule', rule: i }, rules);
    }));
  }
}
{
  const runId = `c${seq++}`;
  const files: Files = new Map([['index.html', Buffer.from('<!DOCTYPE html><html><body><p>x</p><script>let n = 0;\nwhile (true) { n++; }</script></body></html>')]]);
  const tests: TestDef[] = [{ id: 'still_runs', title: 'Tests still run after a stopped loop' }];
  const doc = buildWork(files, 'index.html', RUNNER, { runId, mode: 'check', timeoutMs: 3000, perTestMs: 1000 }, "test('still_runs', 'Tests still run after a stopped loop', () => { expect(text('p')).toBe('x'); });").html;
  cases.push({ label: 'loop guard: while (true) {}', doc, runId, tests, timeoutMs: 3000, expect: { kind: 'loop' } });
}

const browser = findBrowser();
if (!browser) {
  console.log('SKIP browser test: no Chrome or Edge found (set EDU_BROWSER)');
  process.exit(0);
}

// The page loads cases one at a time into sandboxed srcdoc iframes, like media/panel.js, and collects messages.
const page = `<!DOCTYPE html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-src data: blob: about:"></head><body><pre id="out"></pre>
<script>
const CASES = ${JSON.stringify(cases.map((c) => ({ doc: c.doc, runId: c.runId, timeoutMs: c.timeoutMs, block: c.expect.kind === 'block' }))).replace(/</g, '\\u003c')};
const got = {};
window.addEventListener('message', (e) => { const m = e.data; if (m && m.source === 'edu-live-runner') (got[m.runId] = got[m.runId] || []).push(m); });
(async () => {
  const out = [];
  for (const c of CASES) {
    const f = document.createElement('iframe');
    f.setAttribute('sandbox', 'allow-scripts');
    f.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:600px;opacity:0';
    f.srcdoc = c.doc;
    document.body.appendChild(f);
    const t0 = Date.now();
    while (Date.now() - t0 < c.timeoutMs + 1500) {
      const ms = got[c.runId] || [];
      if (c.block ? ms.some((m) => m.type === 'size') : ms.some((m) => m.type === 'done')) break;
      await new Promise((r) => setTimeout(r, 20));
    }
    out.push(got[c.runId] || []);
    f.remove();
  }
  document.getElementById('out').textContent = btoa(unescape(encodeURIComponent(JSON.stringify(out))));
})();
</script></body></html>`;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-live-browser-test-'));
const harness = path.join(tmp, 'harness.html');
fs.writeFileSync(harness, page);
// Sandboxed frames stay in process so headless virtual time also drives their timers.
const res = spawnSync(browser, ['--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--disable-site-isolation-trials',
  '--disable-features=IsolateOrigins,site-per-process', `--user-data-dir=${path.join(tmp, 'profile')}`, '--virtual-time-budget=600000',
  '--dump-dom', pathToFileURL(harness).href], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: 300000 });
try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* profile may be locked */ }
const m = (res.stdout || '').match(/<pre id="out">([A-Za-z0-9+/=]{8,})<\/pre>/);
if (!m) {
  console.error('browser test: the browser returned no result');
  process.exit(1);
}
const runs = JSON.parse(Buffer.from(m[1]!, 'base64').toString('utf8')) as any[][];

let failed = 0;
cases.forEach((c, i) => {
  const msgs = runs[i]!;
  const done = msgs.find((x) => x.type === 'done');
  const results: { id: string; status: string }[] = c.tests.map((t) => done?.results.find((r: any) => r.id === t.id) ?? { id: t.id, status: 'timeout' });
  const errors: string[] = done?.errors ?? [];
  let ok = false;
  let why = '';
  switch (c.expect.kind) {
    case 'block': ok = msgs.some((x) => x.type === 'size' && x.height > 0); why = 'no size'; break;
    case 'some-fail': ok = !!done && results.some((r) => r.status !== 'pass'); why = 'start passes every test'; break;
    case 'all-pass': ok = !!done && results.every((r) => r.status === 'pass') && !errors.length; why = JSON.stringify({ results, errors }); break;
    case 'rule': {
      const got = selectRule(c.rules!, { results: results as any, errors, logs: [], missingRefs: [], at: 0 }, c.order!);
      ok = got === c.expect.rule;
      why = `picked rule ${got}, expected ${c.expect.rule}`;
      break;
    }
    case 'loop': ok = !!done && results.every((r) => r.status === 'pass') && errors.some((e) => /Vòng lặp/.test(e)); why = JSON.stringify({ done: !!done, results, errors }); break;
  }
  if (!ok) { failed++; console.log(`FAIL ${c.label}: ${why}`); }
});
console.log(`browser test: ${cases.length - failed}/${cases.length} cases ok`);
process.exit(failed ? 1 : 0);
