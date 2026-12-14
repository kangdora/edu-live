// Unit tests for the DOM-free modules. Node runs the .ts sources directly (type stripping, Node 22.18+ / 23.6+).
//   npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  aiStatsByTask, clockOffset, compareSeat, handQueue, indexCourse, isStuck, normalizeState, sectionTitle, sortBySeat,
  sortForHelp, studentsFailing, taskName, testTitle, timeOf,
} from '../src/model.ts';
import { agoText, durationText, modeLabel } from '../src/format.ts';
import { buildPreview, htmlTitle, pickEntry, resolvePath } from '../src/preview.ts';
import { normalizeRoomCode, parseHash } from '../src/session.ts';

// mock/state.json is the dashboard's own copy of the protocol sample; protocol/samples/state.json only gets a shape check
// here, so the server side can keep editing it.
const read = (rel) => JSON.parse(fs.readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8'));
const sample = read('../mock/state.json');
const protocolSample = read('../../protocol/samples/state.json');

function student(id, seat, extra = {}) {
  return { id, name: id, seat, online: true, currentTask: null, lastSeen: null, hand: null, lastReply: null, tasks: {}, ...extra };
}
const task = (extra = {}) => ({ status: 'failed', attempts: 1, failing: [], hintLevel: 0, hard: 0, stuck: false, updatedAt: null, ...extra });

test('the protocol sample has the shape the dashboard reads', () => {
  assert.equal(protocolSample.type, 'state');
  const s = normalizeState(protocolSample.state);
  assert.ok(s.room.code);
  assert.ok(s.students.length > 0 && s.students.every((x) => x.id && typeof x.seat === 'string'));
  assert.ok(s.course.lessons.length > 0);
  assert.ok(Number.isFinite(timeOf(s.serverTime)));
});

test('the sample normalises without losing anything the dashboard shows', () => {
  const s = normalizeState(sample.state);
  assert.equal(s.room.code, 'K7PQ2M');
  assert.equal(s.serverTime, '2026-12-14T08:01:12Z');
  assert.equal(s.students.length, 3);
  const an = s.students.find((x) => x.id === 's_a1b2c3');
  assert.equal(an.hand.text, 'Tôi không hiểu thẻ p');
  assert.equal(an.lastReply, null);
  assert.deepEqual(an.tasks['01-first-page/02-cafe-name'].failing, ['has_p']);
  assert.equal(s.aiLog.length, 4);
  assert.deepEqual(s.aiLog.find((e) => !e.ok).validatorFailures, ['l1_tag']);
  assert.equal(s.aiLog.find((e) => e.mode === 'concept').question, 'ul và ol khác nhau thế nào?');
  assert.equal(s.aiLog.find((e) => e.mode === 'reexplain').sectionId, 'thẻ-là-gì');
  assert.equal(s.aiLog.find((e) => e.mode === 'hint').question, null);
  assert.deepEqual(s.aiUsage, { today: 4, limit: 600 });
  assert.equal(s.failures['01-first-page/02-cafe-name'].has_p.students, 1);
});

test('a partial or broken state still gives a usable shape', () => {
  const s = normalizeState({ students: [{ id: 's1', tasks: { a: { status: 'weird' } } }, { name: 'no id' }], reactions: { lost: 'x' } });
  assert.equal(s.students.length, 1);
  assert.equal(s.students[0].tasks.a.status, 'new');
  assert.deepEqual(s.students[0].tasks.a.failing, []);
  assert.equal(s.reactions.lost, 0);
  assert.deepEqual(s.course.lessons, []);
  assert.equal(s.room.aiModes.hint, false);
  assert.equal(s.serverTime, null);
  assert.deepEqual(normalizeState(null).students, []);
  const c = normalizeState({ course: { lessons: [{ id: 'l', items: [{ id: 'l/a', sections: [{ id: 's1' }, { title: 'no id' }], tests: 'x' }] }] } });
  assert.deepEqual(c.course.lessons[0].items[0].sections, [{ id: 's1', title: 's1' }]);
  assert.deepEqual(c.course.lessons[0].items[0].tests, []);
});

test('section and test titles from the outline, IDs when a title is missing', () => {
  const index = indexCourse(normalizeState(sample.state).course);
  assert.equal(sectionTitle(index, '01-first-page/01-what-is-html', 'thẻ-mở-thẻ-đóng-và-phần-tử'), 'Thẻ mở, thẻ đóng và phần tử');
  assert.equal(sectionTitle(index, '01-first-page/01-what-is-html', 'tag-la-gi'), 'tag la gi');
  assert.equal(sectionTitle(index, 'no/such-task', 'yêu-cầu'), 'yêu cầu');
  assert.equal(testTitle(index, '01-first-page/02-cafe-name', 'has_p'), 'Có một đoạn văn (p) giới thiệu quán');
  assert.equal(testTitle(index, '01-first-page/02-cafe-name', 'not_a_test'), 'not_a_test');
});

test('waiting times use the server clock: serverTime minus arrival, added to the laptop clock', () => {
  const arrived = Date.parse('2026-12-14T09:00:00Z'); // laptop clock when the state came in, an hour ahead
  const offset = clockOffset('2026-12-14T08:01:12Z', arrived);
  const raisedAt = timeOf('2026-12-14T08:00:40Z');
  assert.equal(arrived + offset - raisedAt, 32_000); // at arrival: serverTime - raisedAt
  assert.equal(arrived + 5_000 + offset - raisedAt, 37_000); // 5 s later on the laptop
  assert.equal(clockOffset(null, arrived), 0);
  assert.equal(clockOffset('garbage', arrived), 0);
});

test('board order: raised hands oldest first, then stuck students, then seat number', () => {
  const list = [
    student('rest12', '12'),
    student('rest7', '7'),
    student('stuck9', '9', { tasks: { t: task({ stuck: true }) } }),
    student('handLate', '20', { hand: { raisedAt: '2026-12-14T08:05:00Z', taskId: null, text: null } }),
    student('stuck2', '2', { tasks: { t: task({ stuck: true }) } }),
    student('handEarly', '15', { hand: { raisedAt: '2026-12-14T08:01:00Z', taskId: null, text: null } }),
    student('noSeat', ''),
    student('passedStuckFlag', '1', { tasks: { t: task({ status: 'passed', stuck: true }) } }),
  ];
  assert.deepEqual(sortForHelp(list).map((s) => s.id),
    ['handEarly', 'handLate', 'stuck2', 'stuck9', 'passedStuckFlag', 'rest7', 'rest12', 'noSeat']);
  assert.deepEqual(sortBySeat(list).map((s) => s.seat), ['1', '2', '7', '9', '12', '15', '20', '']);
  assert.deepEqual(handQueue(list).map((s) => s.id), ['handEarly', 'handLate']);
  assert.equal(isStuck(list[7]), false);
});

test('the sample puts An (hand raised) first', () => {
  const s = normalizeState(sample.state);
  assert.deepEqual(sortForHelp(s.students).map((x) => x.name), ['An', 'Bình', 'Chi']);
});

test('seats compare as numbers', () => {
  assert.ok(compareSeat('3', '12') < 0);
  assert.ok(compareSeat('A2', 'A10') < 0);
  assert.ok(compareSeat('', '1') > 0);
});

test('course index labels items by lesson and position', () => {
  const s = normalizeState(sample.state);
  const index = indexCourse(s.course);
  assert.equal(index.all.length, 12);
  assert.equal(taskName(index, '02-structure-and-images/02-tab-name'), '2-2 Tên quán trên tab');
  assert.equal(taskName(index, 'unknown/item'), 'unknown/item');
  assert.equal(index.byId.get('01-first-page/01-what-is-html').practice, false);
  assert.equal(index.byId.get('01-first-page/02-cafe-name').practice, true);
});

test('students failing a test, and AI usage per task', () => {
  const s = normalizeState(sample.state);
  assert.deepEqual(studentsFailing(s.students, '01-first-page/02-cafe-name', 'has_p').map((x) => x.name), ['An']);
  const stats = aiStatsByTask(s.aiLog).get('01-first-page/02-cafe-name');
  assert.equal(stats.total, 2);
  assert.equal(stats.failed, 1);
  assert.equal(stats.byKind.get('hint 1'), 1);
  assert.equal(stats.byKind.get('hint 2'), 1);
});

test('timestamps with nanoseconds (Java Instant) parse', () => {
  assert.equal(timeOf('2026-12-14T08:00:40.123456789Z'), Date.parse('2026-12-14T08:00:40.123Z'));
  assert.ok(Number.isNaN(timeOf(null)));
  assert.ok(Number.isNaN(timeOf('nope')));
});

test('Korean durations and labels', () => {
  assert.equal(durationText(35_000), '35초');
  assert.equal(durationText(185_000), '3분 05초');
  assert.equal(durationText(3_840_000), '1시간 4분');
  assert.equal(durationText(-5000), '0초');
  assert.equal(agoText(30_000), '방금');
  assert.equal(agoText(4 * 60_000), '4분 전');
  assert.equal(modeLabel('hint', 2), '힌트 2단계');
  assert.equal(modeLabel('reexplain', null), '다시 설명');
});

test('the URL fragment from the extension', () => {
  assert.deepEqual(parseHash('#room=k7pq2m&token=abc_-1'), { room: 'K7PQ2M', token: 'abc_-1', tab: null });
  assert.deepEqual(parseHash('#room=K7PQ2M&token=x&tab=ai'), { room: 'K7PQ2M', token: 'x', tab: 'ai' });
  assert.deepEqual(parseHash('#ai'), { room: null, token: null, tab: null });
  assert.equal(normalizeRoomCode(' k7p-q2m '), 'K7PQ2M');
});

test('preview: local CSS and JS are inlined, other references stay', () => {
  const files = [
    { path: 'index.html', content: '<html><head><title>Quán &amp; bánh</title><link rel="stylesheet" href="style.css"><link rel="stylesheet" href="https://cdn.example/x.css"></head><body><img src="cafe.jpg"><img src="logo.svg"><script src="app.js"></script></body></html>' },
    { path: 'style.css', content: 'h1 { color: red; }' },
    { path: 'app.js', content: 'const s = "</script>"; console.log(s);' },
    { path: 'logo.svg', content: '<svg xmlns="http://www.w3.org/2000/svg"/>' },
  ];
  const entry = pickEntry(files);
  assert.equal(entry.path, 'index.html');
  const { html, missing } = buildPreview(files, entry);
  assert.match(html, /<style>h1 \{ color: red; \}<\/style>/);
  assert.match(html, /href="https:\/\/cdn\.example\/x\.css"/);
  assert.match(html, /<script>const s = "<\\\/script>"; console\.log\(s\);\n<\/script>/);
  assert.match(html, /src="data:image\/svg\+xml;charset=utf-8,%3Csvg/);
  assert.deepEqual(missing, ['cafe.jpg']);
  assert.equal(htmlTitle(files[0].content), 'Quán & bánh');
});

test('preview: paths resolve from the entry file and cannot leave the snapshot', () => {
  assert.equal(resolvePath('site', 'css/a.css'), 'site/css/a.css');
  assert.equal(resolvePath('site/pages', '../a.css?v=2'), 'site/a.css');
  assert.equal(resolvePath('', '../a.css'), null);
  const files = [
    { path: 'site/index.html', content: '<link rel="stylesheet" href="css/a.css">' },
    { path: 'site/css/a.css', content: 'p{}' },
    { path: 'other.html', content: '' },
  ];
  assert.equal(pickEntry(files).path, 'site/index.html');
  assert.equal(buildPreview(files, files[0]).html, '<style>p{}</style>');
  assert.equal(htmlTitle('<p>no title</p>'), null);
});
