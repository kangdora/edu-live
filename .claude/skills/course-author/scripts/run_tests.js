#!/usr/bin/env node
/*
 * Run an edu-live course pack's tests in jsdom (references/format.md, references/tests.md).
 *
 * Usage:  node run_tests.js <course-dir> [<lesson-dir>/<item-dir>]
 * Needs:  jsdom, yaml  (npm i jsdom yaml in a temp folder, then set NODE_PATH to its node_modules)
 *
 * Checks I2 (solution passes), I3 (start fails), I6 (mistakes with `apply` pick their own rule).
 * Image loading is emulated (an <img> whose src names a file in `files` is loaded, anything else is broken).
 * Tests that need computed style or layout (css(), rect(), getBoundingClientRect) are reported as SKIP.
 * This is a stand-in until `edu-live validate` exists; it is not the real runner.
 */
'use strict';
const fs = require('fs');
const path = require('path');

let JSDOM, VirtualConsole, YAML;
try {
  ({ JSDOM, VirtualConsole } = require('jsdom'));
  YAML = require('yaml');
} catch (e) {
  console.error('Needs jsdom and yaml: npm i jsdom yaml (in a temp folder), then set NODE_PATH to its node_modules');
  process.exit(2);
}

// Image loading (complete, naturalWidth) is emulated below; computed style and layout are not.
const BROWSER_ONLY = /\bcss\(|\brect\(|getBoundingClientRect/;
const MIME = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp' };
const COLORS = { black: [0, 0, 0], white: [255, 255, 255], red: [255, 0, 0], green: [0, 128, 0], blue: [0, 0, 255],
  brown: [165, 42, 42], gray: [128, 128, 128], grey: [128, 128, 128], orange: [255, 165, 0], yellow: [255, 255, 0],
  purple: [128, 0, 128], pink: [255, 192, 203] };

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

// ---- color helper for toBeColor ----
function toRgb(c) {
  if (c == null) return null;
  c = String(c).trim().toLowerCase();
  if (COLORS[c]) return COLORS[c];
  let m = c.match(/^#([0-9a-f]{3})$/);
  if (m) return m[1].split('').map((h) => parseInt(h + h, 16));
  m = c.match(/^#([0-9a-f]{6})$/);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
  m = c.match(/^rgba?\(([^)]+)\)$/);
  if (m) return m[1].split(',').slice(0, 3).map((x) => Math.round(parseFloat(x)));
  return null;
}

// ---- run one test file against one set of files ----
async function runTests(files, entry, testsSrc) {
  const logs = [];
  const errors = [];
  const vc = new VirtualConsole();
  for (const level of ['log', 'info', 'warn', 'error']) {
    vc.on(level, (...args) => logs.push({ level, text: args.map(String).join(' ') }));
  }
  vc.on('jsdomError', (e) => errors.push(String((e && (e.detail && e.detail.message)) || (e && e.message) || e)));
  // An <img> counts as loaded when buildDocument inlined it, i.e. its src pointed at a file in `files`.
  const emulateImages = (w) => {
    const loaded = (img) => (img.getAttribute('src') || '').startsWith('data:');
    Object.defineProperty(w.HTMLImageElement.prototype, 'complete', { configurable: true, get() { return true; } });
    Object.defineProperty(w.HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get() { return loaded(this) ? 1 : 0; } });
    Object.defineProperty(w.HTMLImageElement.prototype, 'naturalHeight', { configurable: true, get() { return loaded(this) ? 1 : 0; } });
  };
  const dom = new JSDOM(buildDocument(files, entry), { runScripts: 'dangerously', virtualConsole: vc, pretendToBeVisual: true, beforeParse: emulateImages });
  const win = dom.window;
  const doc = win.document;
  await new Promise((r) => setTimeout(r, 30));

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
          toBeColor: (c) => { const a = toRgb(actual), b = toRgb(c); check(a && b && a.join() === b.join(), `color ${c}`); },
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
    css: (s, p) => { const e = el(s); return e ? win.getComputedStyle(e).getPropertyValue(p) : null; },
    rect: (s) => { const e = el(s); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; },
    click: (s) => { const e = el(s); if (!e) throw new Error(`click: ${s} not found`); e.click(); },
    input: (s, v) => { const e = el(s); if (!e) throw new Error(`input: ${s} not found`); e.value = v; e.dispatchEvent(new win.Event('input', { bubbles: true })); },
    waitFor: async (pred, timeout = 800) => {
      const t0 = Date.now();
      while (Date.now() - t0 < timeout) { try { if (pred()) return; } catch (_) { /* keep waiting */ } await new Promise((r) => setTimeout(r, 20)); }
      throw new Error('timeout');
    },
    fn: (name) => { try { const v = win.eval(name); return typeof v === 'function' ? v : undefined; } catch (_) { return undefined; } },
    logs: () => logs.slice(),
  };
  // eslint-disable-next-line no-new-func
  new Function(...Object.keys(api), testsSrc)(...Object.values(api));

  const results = [];
  for (const t of queue) {
    if (BROWSER_ONLY.test(t.fn.toString())) { results.push({ id: t.id, status: 'skip' }); continue; }
    try {
      await Promise.race([Promise.resolve().then(() => t.fn()), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 1000))]);
      results.push({ id: t.id, status: 'pass' });
    } catch (e) {
      results.push({ id: t.id, status: 'fail', message: e.message });
    }
  }
  win.close();
  return { results, errors };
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
  return run.results.map((r) => `${{ pass: 'v', fail: 'x', skip: '-' }[r.status]} ${r.id}`).join('  ')
    + (run.errors.length ? `  [error: ${run.errors[0].slice(0, 60)}]` : '');
}

async function checkItem(root, itemId, task, report) {
  const dir = path.join(root, itemId);
  const files = task.files || [];
  const testsSrc = fs.readFileSync(path.join(dir, 'tests.js'), 'utf8');
  const start = await runTests(readFiles(path.join(dir, 'start'), files), task.entry, testsSrc);
  const sol = await runTests(readFiles(path.join(dir, 'solution'), files), task.entry, testsSrc);
  console.log(`\n${itemId}`);
  console.log(`  start     ${fmt(start)}`);
  console.log(`  solution  ${fmt(sol)}`);

  const solBad = sol.results.filter((r) => r.status === 'fail');
  if (solBad.length || sol.errors.length) report('ERROR', 'I2', itemId, `solution fails: ${solBad.map((r) => `${r.id} (${r.message})`).join(', ')} ${sol.errors.join('; ')}`);
  else report('OK', 'I2', itemId, 'solution passes' + (sol.results.some((r) => r.status === 'skip') ? ' (some tests skipped)' : ''));

  if (start.results.some((r) => r.status === 'fail') || start.errors.length) report('OK', 'I3', itemId, 'start fails at least one test');
  else if (start.results.some((r) => r.status === 'skip')) report('SKIP', 'I3', itemId, 'no failing test among non-skipped tests; check the skipped ones by judgment');
  else report('ERROR', 'I3', itemId, 'start passes every test');

  const rules = YAML.parse(fs.readFileSync(path.join(dir, 'hints.yaml'), 'utf8')) || [];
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
      if (!ok) continue;
      const run = await runTests(solFiles, task.entry, testsSrc);
      const sel = selectRule(rules, run);
      const label = `hints[${i}].mistakes[${j}] "${String(m.text).slice(0, 40)}"`;
      console.log(`  mistake   ${fmt(run)}   <- ${label}`);
      if (sel.index === i) report('OK', 'I6', itemId, `${label} -> picks its own rule`);
      else if (sel.index === -1 && sel.uncertain) report('SKIP', 'I6', itemId, `${label}: only skipped tests could catch it`);
      else if (sel.index === -1) report('ERROR', 'I6', itemId, `${label}: no test fails (mistake is not caught)`);
      else report(sel.uncertain ? 'WARN' : 'ERROR', 'I6', itemId, `${label}: picks hints[${sel.index}] instead${sel.uncertain ? ' (a skipped test comes first)' : ''}`);
    }
  }
}

async function main() {
  const [root, only] = process.argv.slice(2);
  if (!root) { console.error('usage: node run_tests.js <course-dir> [<lesson-dir>/<item-dir>]'); process.exit(2); }
  const course = readYaml(path.join(root, 'course.yaml'));
  const findings = [];
  const report = (level, inv, where, msg) => findings.push({ level, inv, where, msg });
  for (const lessonDir of course.lessons || []) {
    const lesson = readYaml(path.join(root, lessonDir, 'lesson.yaml'));
    for (const item of lesson.items || []) {
      const itemId = `${lessonDir}/${item}`;
      if (only && only !== itemId) continue;
      const task = readYaml(path.join(root, itemId, 'task.yaml'));
      if (task.kind !== 'closed' && task.kind !== 'open') continue;
      try { await checkItem(root, itemId, task, report); } catch (e) { report('ERROR', 'run', itemId, e.message); }
    }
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
