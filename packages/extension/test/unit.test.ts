// Unit tests for the parts that do not need VS Code. Run with `npm test` (bundled by scripts/test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'path';
import { extractTests, loadCourse } from '../src/course';
import { buildWork } from '../src/document';
import { levelStates, selectRule } from '../src/hints';
import { guardLoops } from '../src/loopguard';
import { renderTask, sectionId } from '../src/markdown';
import type { CheckResult, ItemProgress } from '../src/progress';

const COURSES = path.resolve(__dirname, '../../../courses');
const RUNNER = '/*runner*/var __eduLive={init(){},register(){}};';

test('loads both course packs in order, linking each exercise to the previous one', () => {
  for (const id of ['web-basics', 'web-basics-ko']) {
    const { course, issues } = loadCourse(path.join(COURSES, id));
    assert.deepEqual(issues, []);
    assert.ok(course && course.items.length > 0);
    const exercises = course.items.filter((i) => i.files);
    exercises.forEach((ex, i) => assert.equal(ex.prev, exercises[i - 1]));
    for (const ex of exercises) assert.ok(ex.tests!.length >= 2, `${ex.id} has tests`);
  }
});

test('extractTests reads ids and titles in order', () => {
  assert.deepEqual(extractTests("test('a', 'First', () => {});\ntest(\"b\", \"Second\", async () => {})"), [
    { id: 'a', title: 'First' }, { id: 'b', title: 'Second' },
  ]);
});

const check = (results: [string, string][], errors: string[] = []): CheckResult =>
  ({ results: results.map(([id, status]) => ({ id, status: status as 'pass' })), errors, logs: [], missingRefs: [], at: 0 });

test('selectRule: runtime error rule first, then the first failing test in tests.js order (format.md 13)', () => {
  const rules = [
    { failing: ['b'], l1: '', l2: '' },
    { failing: ['a'], l1: '', l2: '' },
    { error: 'is not defined', l1: '', l2: '' },
  ];
  assert.equal(selectRule(rules, check([['a', 'fail'], ['b', 'fail']]), ['a', 'b']), 1);
  assert.equal(selectRule(rules, check([['a', 'pass'], ['b', 'timeout']]), ['a', 'b']), 0);
  assert.equal(selectRule(rules, check([['a', 'fail']], ['x is not defined']), ['a', 'b']), 2);
  assert.equal(selectRule(rules, check([['a', 'pass'], ['b', 'pass']]), ['a', 'b']), -1);
});

test('levelStates: L1 after one check, each next level after another check (v0.2 5.4)', () => {
  const { course } = loadCourse(path.join(COURSES, 'web-basics-ko'));
  const item = course!.items.find((i) => i.files)!;
  const p = (over: Partial<ItemProgress>): ItemProgress => ({ status: 'failed', attempts: 1, checksSinceHint: 1, hints: [], ...over });
  const states = (q: ItemProgress) => levelStates(item, q, 1).map((l) => l.state);
  assert.deepEqual(states(p({ status: 'new', attempts: 0, checksSinceHint: 0 })), ['locked', 'locked', 'locked']);
  assert.deepEqual(states(p({})), ['open', 'locked', 'locked']);
  assert.deepEqual(states(p({ hints: [{ level: 1, rule: 0, at: 0 }], checksSinceHint: 0 })), ['shown', 'locked', 'locked']);
  assert.deepEqual(states(p({ hints: [{ level: 1, rule: 0, at: 0 }], checksSinceHint: 1 })), ['shown', 'open', 'locked']);
  assert.deepEqual(states(p({ status: 'passed' })), ['locked', 'locked', 'locked']);
});

test('guardLoops instruments every loop kind, keeps labels and line count, leaves bad syntax alone', () => {
  const src = 'a: for (;;) { while (x) y(); }\nif (z) do q(); while (r)\nfor (const k of o) for (const j in k) f();\n';
  const g = guardLoops(src);
  assert.ok(g.instrumented);
  assert.equal(g.code.split('\n').length, src.split('\n').length);
  assert.equal((g.code.match(/__eduLive\.g\(/g) ?? []).length, 5);
  assert.match(g.code, /\{__eduLive\.e\(\d+\);a: for/);
  assert.equal(guardLoops('let = ;').instrumented, false);
});

test('buildWork inlines css, scripts and images, reports missing files, guards loops', () => {
  const files = new Map<string, Buffer>([
    ['index.html', Buffer.from('<!DOCTYPE html><html><head><link rel="stylesheet" href="style.css"></head><body><img src="images/a.svg"><img src="nope.png"><script src="app.js"></script></body></html>')],
    ['style.css', Buffer.from('h1{color:red}')],
    ['app.js', Buffer.from('while (true) {}')],
    ['images/a.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')],
  ]);
  const b = buildWork(files, 'index.html', RUNNER, { runId: 'r', mode: 'check' }, "test('t', 'T', () => {})");
  assert.match(b.html, /<style>h1\{color:red\}<\/style>/);
  assert.match(b.html, /src="data:image\/svg\+xml;base64,/);
  assert.deepEqual(b.missingRefs, ['nope.png']);
  assert.match(b.html, /__eduLive\.g\(0,1\)/);
  assert.ok(b.html.indexOf('/*runner*/') < b.html.indexOf('__eduLive.g('), 'runner comes before student code');
  assert.match(b.html, /^<!DOCTYPE html>/, 'nothing pushed in front of the doctype');
});

test('renderTask: preview blocks, callouts in both languages, section ids', () => {
  for (const id of ['web-basics', 'web-basics-ko']) {
    const { course } = loadCourse(path.join(COURSES, id));
    const theory = course!.items[0]!;
    const r = renderTask(theory, RUNNER, 'p');
    assert.ok(r.previews.length >= 2, `${id}: preview blocks`);
    assert.match(r.html, /<blockquote class="callout note">/);
    assert.match(r.html, /<h2 class="section" data-section="[^"]+">/);
    assert.doesNotMatch(r.html, /\*\*/, `${id}: no unrendered bold markers`);
  }
  assert.equal(sectionId('Thử quên thẻ đóng'), 'thử-quên-thẻ-đóng');
  assert.equal(sectionId('닫는 태그를 빠뜨려 보면'), '닫는-태그를-빠뜨려-보면');
  assert.equal(sectionId('Tags &amp; <code>p</code>!'.replace(/<[^>]+>/g, '')), 'tags-p');
});
