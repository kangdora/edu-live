#!/usr/bin/env node
/*
 * Run an edu-live course pack's tests (references/format.md, references/tests.md).
 *
 * Usage:  node run_tests.js <course-dir> [<lesson-dir>/<item-dir>] [--browser[=<path>]]
 * Needs:  yaml, plus jsdom for the default engine
 *         (npm i jsdom yaml in a temp folder, then set NODE_PATH to its node_modules)
 *
 * Checks I2 (solution passes), I3 (start fails), I6 (mistakes with `apply` pick their own rule).
 *
 * Engines
 *   jsdom (default)  Image loading is emulated (an <img> whose src names a file in `files` is loaded,
 *                    anything else is broken). A test that calls css() or rect(), or touches
 *                    getComputedStyle / getBoundingClientRect, is reported as SKIP.
 *   --browser        Runs every case in a headless Chrome or Edge: real style, layout and image
 *                    loading, nothing is skipped. Finds the browser by itself; --browser=<path> or
 *                    the EDU_BROWSER environment variable names it.
 *
 * Both engines use the same runner API (makeApi below). This is a stand-in until
 * `edu-live validate` exists; it is not the real runner.
 */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { pathToFileURL } = require('url');

let YAML;
try { YAML = require('yaml'); } catch (e) {
  console.error('Needs yaml (and jsdom for the default engine): npm i jsdom yaml (in a temp folder), then set NODE_PATH to its node_modules');
  process.exit(2);
}

const TEST_TIMEOUT_MS = 1000;
const MIME = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
// Tests that reach the style or layout engine without css()/rect() are caught by their source.
const DIRECT_LAYOUT = /getComputedStyle|getBoundingClientRect/;

function readYaml(p) { return YAML.parse(fs.readFileSync(p, 'utf8')); }

// ---- document assembly (stand-in for the runner's buildDocument) ----
function buildDocument(files, entry) {
  let html = files[entry] ? files[entry].toString('utf8') : '';
  html = html.replace(/<link\b[^>]*rel=["']?stylesheet["']?[^>]*>/gi, (tag) => {
    const m = tag.match(/href=["']([^"']+)["']/i);
    const f = m && files[m[1].replace(/^\.\//, '')];
    return f ? `<style>${f.toString('utf8')}</style>` : tag;
  });
  html = html.replace(/<script\b([^>]*)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (tag, a, src, b) => {
    const f = files[src.replace(/^\.\//, '')];
    return f ? `<script${a}${b}>${f.toString('utf8')}\n</script>` : tag;
  });
  html = html.replace(/(<img\b[^>]*\bsrc=["'])([^"']+)(["'])/gi, (all, pre, src, post) => {
    const name = src.replace(/^\.\//, '');
    const f = files[name];
    const mime = MIME[path.extname(name).toLowerCase()];
    return f && mime ? `${pre}data:${mime};base64,${f.toString('base64')}${post}` : all;
  });
  return html;
}

function readFiles(dir, names) {
  const out = {};
  for (const n of names) {
    const p = path.join(dir, n);
    if (fs.existsSync(p)) out[n] = fs.readFileSync(p);
  }
  return out;
}

// ---- the runner API (tests.md 2) ----
// Must stay self-contained: browser mode ships this function's source into the page.
// styleGate, when given, is called before css()/rect() touch the style engine (jsdom uses it to skip).
function makeApi(win, doc, logs, styleGate) {
  const COLORS = { transparent: [0, 0, 0, 0], black: [0, 0, 0, 1], white: [255, 255, 255, 1], red: [255, 0, 0, 1],
    green: [0, 128, 0, 1], blue: [0, 0, 255, 1], brown: [165, 42, 42, 1], gray: [128, 128, 128, 1], grey: [128, 128, 128, 1],
    orange: [255, 165, 0, 1], yellow: [255, 255, 0, 1], purple: [128, 0, 128, 1], pink: [255, 192, 203, 1] };
  // A color as [r, g, b, a], or null when it is missing or not a color.
  const toRgba = (c) => {
    if (c == null) return null;
    c = String(c).trim().toLowerCase();
    if (COLORS[c]) return COLORS[c];
    let m = c.match(/^#([0-9a-f]{3})$/);
    if (m) return m[1].split('').map((h) => parseInt(h + h, 16)).concat(1);
    m = c.match(/^#([0-9a-f]{6})$/);
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).concat(1);
    m = c.match(/^rgba?\(([^)]+)\)$/);
    if (m) {
      const p = m[1].split(/[\s,/]+/).filter(Boolean).map(parseFloat);
      if (p.length < 3 || p.some(isNaN)) return null;
      return [Math.round(p[0]), Math.round(p[1]), Math.round(p[2]), p.length > 3 ? Math.round(p[3] * 1000) / 1000 : 1];
    }
    return null;
  };
  const queue = [];
  const el = (s) => (typeof s === 'string' ? doc.querySelector(s) : s);
  const api = {
    test: (id, title, fn) => queue.push({ id, title, fn }),
    expect: (actual) => {
      const make = (neg) => {
        const check = (ok, msg) => { if (Boolean(ok) === neg) throw new Error((neg ? 'not ' : '') + msg); };
        return {
          toBe: (v) => check(Object.is(actual, v), `${JSON.stringify(actual)} toBe ${JSON.stringify(v)}`),
          toEqual: (v) => check(JSON.stringify(actual) === JSON.stringify(v), `toEqual ${JSON.stringify(v)}`),
          toBeTruthy: () => check(!!actual, 'toBeTruthy'),
          toBeFalsy: () => check(!actual, 'toBeFalsy'),
          toContain: (v) => check(actual != null && actual.includes(v), `toContain ${JSON.stringify(v)}`),
          toMatch: (re) => check(new RegExp(re).test(String(actual)), `toMatch ${re}`),
          toBeGreaterThan: (v) => check(actual > v, `${actual} > ${v}`),
          toBeLessThan: (v) => check(actual < v, `${actual} < ${v}`),
          toHaveLength: (n) => check(actual != null && actual.length === n, `length ${n}`),
          // A missing value (no element, not a color) fails with and without .not.
          toBeColor: (c) => {
            const a = toRgba(actual);
            const b = toRgba(c);
            if (!b) throw new Error(`toBeColor: unknown expected color ${JSON.stringify(c)}`);
            if (!a) throw new Error(`toBeColor: no color (actual ${JSON.stringify(actual)})`);
            check(a.join() === b.join(), `color ${c} (actual ${actual})`);
          },
        };
      };
      return Object.assign(make(false), { not: make(true) });
    },
    $: (s) => doc.querySelector(s),
    $$: (s) => Array.from(doc.querySelectorAll(s)),
    exists: (s) => !!doc.querySelector(s),
    count: (s) => doc.querySelectorAll(s).length,
    text: (s) => { const e = doc.querySelector(s); return e ? e.textContent : ''; },
    attr: (s, n) => { const e = doc.querySelector(s); return e ? e.getAttribute(n) : null; },
    css: (s, p) => { if (styleGate) styleGate(); const e = el(s); return e ? win.getComputedStyle(e).getPropertyValue(p) : null; },
    rect: (s) => {
      if (styleGate) styleGate();
      const e = el(s);
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    },
    click: (s) => { const e = el(s); if (!e) throw new Error(`click: ${s} not found`); e.click(); },
    input: (s, v) => { const e = el(s); if (!e) throw new Error(`input: ${s} not found`); e.value = v; e.dispatchEvent(new win.Event('input', { bubbles: true })); },
    waitFor: async (pred, timeout = 800) => {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) {
        try { if (pred()) return; } catch (e) { if (e && e.skipStyle) throw e; /* else keep waiting */ }
        await new Promise((r) => setTimeout(r, 20));
      }
      throw new Error('timeout');
    },
    fn: (name) => { try { const v = win.eval(name); return typeof v === 'function' ? v : undefined; } catch (_) { return undefined; } },
    logs: () => logs.slice(),
  };
  return { api, queue };
}

// Runs the queued tests one by one. Status: pass, fail, timeout, skip.
// Self-contained for the same reason as makeApi.
async function runQueue(queue, timeoutMs, isSkipped) {
  const results = [];
  for (const t of queue) {
    let status = 'pass';
    let message;
    try {
      await Promise.race([
        Promise.resolve().then(() => t.fn()),
        new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error('timeout'), { isTimeout: true })), timeoutMs)),
      ]);
    } catch (e) {
      status = e && e.isTimeout ? 'timeout' : 'fail';
      message = e && e.message;
    }
    if (isSkipped(t)) { status = 'skip'; message = undefined; }
    results.push({ id: t.id, status, message });
  }
  return results;
}

// ---- engine: jsdom ----
async function runJsdom(cases) {
  let JSDOM, VirtualConsole;
  try { ({ JSDOM, VirtualConsole } = require('jsdom')); } catch (e) {
    console.error('The jsdom engine needs jsdom: npm i jsdom yaml (in a temp folder), then set NODE_PATH to its node_modules. Or use --browser.');
    process.exit(2);
  }
  const out = [];
  for (const c of cases) {
    const logs = [];
    const errors = [];
    const vc = new VirtualConsole();
    for (const level of ['log', 'info', 'warn', 'error']) vc.on(level, (...args) => logs.push({ level, text: args.map(String).join(' ') }));
    vc.on('jsdomError', (e) => errors.push(String((e && (e.detail && e.detail.message)) || (e && e.message) || e)));
    const emulateImages = (w) => {
      const loaded = (img) => (img.getAttribute('src') || '').startsWith('data:');
      Object.defineProperty(w.HTMLImageElement.prototype, 'complete', { configurable: true, get() { return true; } });
      Object.defineProperty(w.HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get() { return loaded(this) ? 1 : 0; } });
      Object.defineProperty(w.HTMLImageElement.prototype, 'naturalHeight', { configurable: true, get() { return loaded(this) ? 1 : 0; } });
    };
    const dom = new JSDOM(c.html, { runScripts: 'dangerously', virtualConsole: vc, pretendToBeVisual: true, beforeParse: emulateImages });
    await new Promise((r) => setTimeout(r, 30));
    let styleUsed = false;
    const gate = () => { styleUsed = true; throw Object.assign(new Error('needs a real browser'), { skipStyle: true }); };
    const { api, queue } = makeApi(dom.window, dom.window.document, logs, gate);
    try {
      // eslint-disable-next-line no-new-func
      new Function(...Object.keys(api), c.tests)(...Object.values(api));
      const results = await runQueue(queue, TEST_TIMEOUT_MS, (t) => {
        const skipped = styleUsed || DIRECT_LAYOUT.test(t.fn.toString());
        styleUsed = false;
        return skipped;
      });
      out.push({ results, errors });
    } catch (e) {
      out.push({ results: [], errors: errors.concat(`tests.js: ${e.message}`) });
    }
    dom.window.close();
  }
  return out;
}

// ---- engine: headless Chrome / Edge ----
function findBrowser(explicit) {
  if (explicit) return explicit;
  if (process.env.EDU_BROWSER) return process.env.EDU_BROWSER;
  const env = process.env;
  const candidates = process.platform === 'win32'
    ? [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean).flatMap((base) => [
      path.join(base, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(base, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    ])
    : process.platform === 'darwin'
      ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium']
      : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

// Runs inside the harness page. Loads each case into an iframe, runs its tests, writes base64 JSON into #out.
async function browserMain(CASES, makeApi, runQueue, timeoutMs) {
  const out = [];
  for (const c of CASES) {
    const f = document.createElement('iframe');
    f.style.cssText = 'width:800px;height:600px;border:0';
    document.body.appendChild(f);
    const w = f.contentWindow;
    const d = f.contentDocument;
    d.open(); // erases handlers, so capture errors and console after it
    const logs = [];
    const errors = [];
    w.onerror = (msg, src, line, col, err) => { errors.push(String((err && err.message) || msg)); };
    for (const level of ['log', 'info', 'warn', 'error']) w.console[level] = (...a) => logs.push({ level, text: a.map(String).join(' ') });
    d.write(c.html);
    d.close();
    await new Promise((r) => {
      if (d.readyState === 'complete') r();
      else { w.addEventListener('load', () => r(), { once: true }); setTimeout(r, 2000); }
    });
    await new Promise((r) => setTimeout(r, 30));
    const { api, queue } = makeApi(w, d, logs, null);
    try {
      // eslint-disable-next-line no-new-func
      new Function(...Object.keys(api), c.tests)(...Object.values(api));
      out.push({ results: await runQueue(queue, timeoutMs, () => false), errors });
    } catch (e) {
      out.push({ results: [], errors: errors.concat(`tests.js: ${e.message}`) });
    }
    f.remove();
  }
  const json = JSON.stringify(out);
  document.getElementById('out').textContent = btoa(unescape(encodeURIComponent(json)));
}

function runBrowser(cases, bin) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'edu-live-tests-'));
  const harness = path.join(tmp, 'harness.html');
  const data = JSON.stringify(cases.map((c) => ({ html: c.html, tests: c.tests }))).replace(/</g, '\\u003c');
  fs.writeFileSync(harness, `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>harness</title></head><body>
<pre id="out"></pre>
<script>
const CASES = ${data};
${makeApi.toString()}
${runQueue.toString()}
${browserMain.toString()}
browserMain(CASES, makeApi, runQueue, ${TEST_TIMEOUT_MS});
</script>
</body></html>`);
  const args = ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    `--user-data-dir=${path.join(tmp, 'profile')}`, '--virtual-time-budget=600000', '--dump-dom', pathToFileURL(harness).href];
  const r = spawnSync(bin, args, { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 300000 });
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* the profile may still be locked */ }
  const m = (r.stdout || '').match(/<pre id="out">([A-Za-z0-9+/=]+)<\/pre>/);
  if (!m) {
    console.error(`The browser returned no result (${bin}).`);
    if (r.error) console.error(String(r.error));
    if (r.stderr) console.error(r.stderr.split('\n').slice(-5).join('\n'));
    process.exit(2);
  }
  return JSON.parse(Buffer.from(m[1], 'base64').toString('utf8'));
}

// ---- format.md 13: rule selection ----
function selectRule(rules, run) {
  if (run.errors.length) {
    for (let i = 0; i < rules.length; i++) {
      const pat = rules[i].when && rules[i].when.error;
      if (pat && run.errors.some((m) => new RegExp(pat).test(m))) return { index: i, uncertain: false };
    }
  }
  let uncertain = false;
  for (const r of run.results) {
    if (r.status === 'skip') { uncertain = true; continue; }
    if (r.status !== 'pass') {
      const i = rules.findIndex((x) => x.when && (x.when.failing || []).includes(r.id));
      return { index: i, uncertain };
    }
  }
  return { index: -1, uncertain };
}

function fmt(run) {
  return run.results.map((r) => `${{ pass: 'v', fail: 'x', timeout: 't', skip: '-' }[r.status]} ${r.id}`).join('  ')
    + (run.errors.length ? `  [error: ${run.errors[0].slice(0, 60)}]` : '');
}

// ---- collect every case first, run them with one engine, then report per item ----
function collectCases(root, itemId, task, report) {
  const dir = path.join(root, itemId);
  const files = task.files || [];
  const tests = fs.readFileSync(path.join(dir, 'tests.js'), 'utf8');
  const rules = YAML.parse(fs.readFileSync(path.join(dir, 'hints.yaml'), 'utf8')) || [];
  const cases = [];
  const add = (kind, fileSet, extra) => cases.push(Object.assign({ itemId, kind, html: buildDocument(fileSet, task.entry), tests }, extra));
  add('start', readFiles(path.join(dir, 'start'), files));
  add('solution', readFiles(path.join(dir, 'solution'), files));
  for (let i = 0; i < rules.length; i++) {
    for (const [j, m] of (rules[i].mistakes || []).entries()) {
      if (typeof m !== 'object' || !m.apply) continue;
      const solFiles = readFiles(path.join(dir, 'solution'), files);
      let ok = true;
      for (const e of m.apply) {
        const cur = solFiles[e.file] && solFiles[e.file].toString('utf8');
        if (cur == null || !cur.includes(e.find)) { report('ERROR', 'I6', itemId, `hints[${i}].mistakes[${j}]: find not found: ${JSON.stringify(e.find)}`); ok = false; break; }
        solFiles[e.file] = Buffer.from(cur.replace(e.find, e.replace || ''), 'utf8');
      }
      if (ok) add('mistake', solFiles, { rule: i, label: `hints[${i}].mistakes[${j}] "${String(m.text).slice(0, 40)}"` });
    }
  }
  return { itemId, rules, cases };
}

function reportItem(item, runs, report, browserHint) {
  const { itemId, rules, cases } = item;
  const byKind = (k) => cases.map((c, i) => [c, runs[i]]).filter(([c]) => c.kind === k);
  const [[, start]] = byKind('start');
  const [[, sol]] = byKind('solution');
  console.log(`\n${itemId}`);
  console.log(`  start     ${fmt(start)}`);
  console.log(`  solution  ${fmt(sol)}`);

  const skipped = (run) => run.results.filter((r) => r.status === 'skip').length;
  const solBad = sol.results.filter((r) => r.status === 'fail' || r.status === 'timeout');
  if (solBad.length || sol.errors.length || !sol.results.length) {
    report('ERROR', 'I2', itemId, `solution fails: ${solBad.map((r) => `${r.id} (${r.message})`).join(', ')} ${sol.errors.join('; ')}`);
  } else if (skipped(sol)) {
    report('SKIP', 'I2', itemId, `solution passes the tests that ran; ${skipped(sol)} skipped${browserHint}`);
  } else report('OK', 'I2', itemId, 'solution passes');

  if (start.results.some((r) => r.status === 'fail' || r.status === 'timeout') || start.errors.length) report('OK', 'I3', itemId, 'start fails at least one test');
  else if (skipped(start)) report('SKIP', 'I3', itemId, `no failing test among the tests that ran${browserHint}`);
  else report('ERROR', 'I3', itemId, 'start passes every test');

  for (const [c, run] of byKind('mistake')) {
    const sel = selectRule(rules, run);
    console.log(`  mistake   ${fmt(run)}   <- ${c.label}`);
    if (sel.index === c.rule) report('OK', 'I6', itemId, `${c.label} -> picks its own rule`);
    else if (sel.index === -1 && sel.uncertain) report('SKIP', 'I6', itemId, `${c.label}: only skipped tests could catch it${browserHint}`);
    else if (sel.index === -1) report('ERROR', 'I6', itemId, `${c.label}: no test fails (mistake is not caught)`);
    else report(sel.uncertain ? 'WARN' : 'ERROR', 'I6', itemId, `${c.label}: picks hints[${sel.index}] instead${sel.uncertain ? ' (a skipped test comes first)' : ''}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const flags = args.filter((a) => a.startsWith('--'));
  const [root, only] = args.filter((a) => !a.startsWith('--'));
  if (!root) { console.error('usage: node run_tests.js <course-dir> [<lesson-dir>/<item-dir>] [--browser[=<path>]]'); process.exit(2); }
  const browserFlag = flags.find((f) => f === '--browser' || f.startsWith('--browser='));
  let bin = null;
  if (browserFlag) {
    bin = findBrowser(browserFlag.includes('=') ? browserFlag.slice('--browser='.length) : null);
    if (!bin) { console.error('No Chrome or Edge found. Pass --browser=<path> or set EDU_BROWSER.'); process.exit(2); }
  }
  console.log(`engine: ${bin ? `browser (${bin})` : 'jsdom'}`);

  const course = readYaml(path.join(root, 'course.yaml'));
  const findings = [];
  const report = (level, inv, where, msg) => findings.push({ level, inv, where, msg });
  const items = [];
  for (const lessonDir of course.lessons || []) {
    const lesson = readYaml(path.join(root, lessonDir, 'lesson.yaml'));
    for (const id of lesson.items || []) {
      const itemId = `${lessonDir}/${id}`;
      if (only && only !== itemId) continue;
      const task = readYaml(path.join(root, itemId, 'task.yaml'));
      if (task.kind !== 'closed' && task.kind !== 'open') continue;
      try { items.push(collectCases(root, itemId, task, report)); } catch (e) { report('ERROR', 'run', itemId, e.message); }
    }
  }
  const all = items.flatMap((it) => it.cases);
  const runs = bin ? runBrowser(all, bin) : await runJsdom(all);
  let k = 0;
  for (const it of items) {
    reportItem(it, runs.slice(k, k + it.cases.length), report, bin ? '' : ' (rerun with --browser)');
    k += it.cases.length;
  }

  console.log('');
  const order = { ERROR: 0, WARN: 1, SKIP: 2, OK: 3 };
  findings.sort((a, b) => order[a.level] - order[b.level]);
  for (const f of findings) console.log(`${f.level.padEnd(5)} ${f.inv.padEnd(4)} ${f.where}: ${f.msg}`);
  const n = (l) => findings.filter((f) => f.level === l).length;
  console.log(`\n${n('ERROR')} error(s), ${n('WARN')} warning(s), ${n('SKIP')} skipped, ${n('OK')} ok`);
  process.exit(n('ERROR') ? 1 : 0);
}

main();
