// Pure functions over the class state: course index, who needs help first, normalising what the server sends.
// No DOM here, so test/model.test.mjs can run it in Node.
import type {
  AiLogEntry, ClassState, Course, CourseItem, Hand, Lesson, ReactionKind, Room, Student, TaskState, TaskStatus, TestFailures, Titled,
} from './types.ts';
import { AI_MODES, REACTIONS } from './types.ts';

// ---- course outline ----

export interface ItemInfo {
  id: string;
  title: string;
  kind: string;
  lessonId: string;
  lessonTitle: string;
  /** 1-based position of the lesson in the course */
  lessonNo: number;
  /** 1-based position of the item in its lesson */
  itemNo: number;
  /** "2-3": lesson 2, item 3 */
  label: string;
  /** closed or open: has tests and hints */
  practice: boolean;
  /** section ID → title (task.md `##` headings) */
  sections: Map<string, string>;
  /** test ID → title */
  tests: Map<string, string>;
}

export interface LessonInfo {
  id: string;
  title: string;
  no: number;
  items: ItemInfo[];
}

export interface CourseIndex {
  lessons: LessonInfo[];
  all: ItemInfo[];
  byId: Map<string, ItemInfo>;
}

export function isPracticeKind(kind: string): boolean {
  return kind === 'closed' || kind === 'open';
}

export function indexCourse(course: Course): CourseIndex {
  const byId = new Map<string, ItemInfo>();
  const all: ItemInfo[] = [];
  const lessons = course.lessons.map((lesson, li): LessonInfo => {
    const items = lesson.items.map((item, ii): ItemInfo => {
      const info: ItemInfo = {
        id: item.id, title: item.title, kind: item.kind,
        lessonId: lesson.id, lessonTitle: lesson.title, lessonNo: li + 1, itemNo: ii + 1,
        label: `${li + 1}-${ii + 1}`, practice: isPracticeKind(item.kind),
        sections: new Map(item.sections.map((s) => [s.id, s.title])),
        tests: new Map(item.tests.map((t) => [t.id, t.title])),
      };
      byId.set(item.id, info);
      all.push(info);
      return info;
    });
    return { id: lesson.id, title: lesson.title, no: li + 1, items };
  });
  return { lessons, all, byId };
}

/** "1-2 Tên quán của bạn", or the raw ID when the course outline does not have it. */
export function taskName(index: CourseIndex, taskId: string | null | undefined): string {
  if (!taskId) return '';
  const info = index.byId.get(taskId);
  return info ? `${info.label} ${info.title}` : taskId;
}

/** A section's title; without one, its ID with the dashes read as spaces ("thẻ-là-gì" → "thẻ là gì"). */
export function sectionTitle(index: CourseIndex, taskId: string, sectionId: string): string {
  return index.byId.get(taskId)?.sections.get(sectionId) || sectionId.replace(/-/g, ' ');
}

/** A test's title, or its ID when the outline has none. */
export function testTitle(index: CourseIndex, taskId: string, testId: string): string {
  return index.byId.get(taskId)?.tests.get(testId) || testId;
}

// ---- who needs help ----

/**
 * How far the server's clock is ahead of this laptop's: serverTime minus the moment the state arrived. Adding it to
 * Date.now() gives "now" on the server's clock, so waiting times do not depend on the laptop's clock. 0 without one.
 */
export function clockOffset(serverTime: string | null | undefined, receivedAt: number): number {
  const t = timeOf(serverTime);
  return Number.isFinite(t) ? t - receivedAt : 0;
}

/**
 * Milliseconds for an ISO-8601 timestamp, NaN if missing or unreadable. Java's Instant.toString() can write up to
 * nine fractional digits; some engines only take three, so extra digits are cut before a second try.
 */
export function timeOf(iso: string | null | undefined): number {
  if (!iso) return Number.NaN;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? Date.parse(iso.replace(/(\.\d{3})\d+/, '$1')) : t;
}

/** Tasks the student is stuck on (same test failed 3 times in a row) and has not passed since. */
export function stuckTaskIds(student: Student): string[] {
  return Object.entries(student.tasks)
    .filter(([, t]) => t.stuck && t.status !== 'passed')
    .map(([id]) => id);
}

export function isStuck(student: Student): boolean {
  return stuckTaskIds(student).length > 0;
}

const seatCollator = new Intl.Collator('ko', { numeric: true, sensitivity: 'base' });

/** Seat numbers compare as numbers ("3" < "12"); empty seats go last. */
export function compareSeat(a: string | null | undefined, b: string | null | undefined): number {
  const sa = (a ?? '').trim();
  const sb = (b ?? '').trim();
  if (!sa || !sb) return sa ? -1 : sb ? 1 : 0;
  return seatCollator.compare(sa, sb);
}

function bySeat(a: Student, b: Student): number {
  return compareSeat(a.seat, b.seat) || seatCollator.compare(a.name, b.name) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function raisedAt(hand: Hand): number {
  const t = timeOf(hand.raisedAt);
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

/** 0 = hand raised, 1 = stuck, 2 = everyone else. */
export function helpGroup(student: Student): 0 | 1 | 2 {
  if (student.hand) return 0;
  return isStuck(student) ? 1 : 2;
}

/** The board order (v0.2 7): raised hands first, oldest first; then stuck students; then seat number. */
export function sortForHelp(students: readonly Student[]): Student[] {
  return [...students].sort((a, b) => {
    const ga = helpGroup(a);
    const gb = helpGroup(b);
    if (ga !== gb) return ga - gb;
    if (ga === 0 && a.hand && b.hand) {
      const d = raisedAt(a.hand) - raisedAt(b.hand);
      if (d !== 0 && !Number.isNaN(d)) return d;
    }
    return bySeat(a, b);
  });
}

export function sortBySeat(students: readonly Student[]): Student[] {
  return [...students].sort(bySeat);
}

/** Raised hands, oldest first. */
export function handQueue(students: readonly Student[]): Student[] {
  return students.filter((s) => s.hand).sort((a, b) => {
    const d = raisedAt(a.hand!) - raisedAt(b.hand!);
    return d !== 0 && !Number.isNaN(d) ? d : bySeat(a, b);
  });
}

/** Students whose latest check of `taskId` still fails `testId`. */
export function studentsFailing(students: readonly Student[], taskId: string, testId: string): Student[] {
  return sortBySeat(students.filter((s) => {
    const t = s.tasks[taskId];
    return t !== undefined && t.status !== 'passed' && t.failing.includes(testId);
  }));
}

// ---- AI log summary (v0.2 5.11) ----

export interface AiTaskStats {
  taskId: string;
  total: number;
  failed: number;
  /** "hint 1", "hint 2", "error", ... -> count */
  byKind: Map<string, number>;
}

export function aiKindKey(entry: Pick<AiLogEntry, 'mode' | 'level'>): string {
  return entry.mode === 'hint' && entry.level ? `hint ${entry.level}` : entry.mode;
}

export function aiStatsByTask(log: readonly AiLogEntry[]): Map<string, AiTaskStats> {
  const out = new Map<string, AiTaskStats>();
  for (const e of log) {
    let s = out.get(e.taskId);
    if (!s) out.set(e.taskId, s = { taskId: e.taskId, total: 0, failed: 0, byKind: new Map() });
    s.total++;
    if (!e.ok) s.failed++;
    const key = aiKindKey(e);
    s.byKind.set(key, (s.byKind.get(key) ?? 0) + 1);
  }
  return out;
}

// ---- normalising the state message ----
// The server is new and written in parallel; a missing field must not blank the whole dashboard.

type Obj = Record<string, unknown>;

function obj(v: unknown): Obj {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {};
}
function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : fallback;
}
function strOrNull(v: unknown): string | null {
  return typeof v === 'string' && v !== '' ? v : null;
}
function num(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}
function bool(v: unknown, fallback = false): boolean {
  return typeof v === 'boolean' ? v : fallback;
}
function strings(v: unknown): string[] {
  return arr(v).filter((x): x is string => typeof x === 'string');
}

const STATUSES: readonly TaskStatus[] = ['new', 'passed', 'failed', 'done'];

function normTask(v: unknown): TaskState {
  const t = obj(v);
  const status = STATUSES.includes(t.status as TaskStatus) ? (t.status as TaskStatus) : 'new';
  return {
    status,
    attempts: num(t.attempts),
    failing: strings(t.failing),
    hintLevel: num(t.hintLevel),
    hard: num(t.hard),
    stuck: bool(t.stuck),
    updatedAt: strOrNull(t.updatedAt),
  };
}

function normHand(v: unknown): Hand | null {
  if (v === null || typeof v !== 'object') return null;
  const h = obj(v);
  return { raisedAt: str(h.raisedAt), taskId: strOrNull(h.taskId), text: strOrNull(h.text) };
}

function normStudent(v: unknown): Student | null {
  const s = obj(v);
  const id = str(s.id);
  if (!id) return null;
  const tasks: Record<string, TaskState> = {};
  for (const [taskId, t] of Object.entries(obj(s.tasks))) tasks[taskId] = normTask(t);
  return {
    id,
    name: str(s.name, id),
    seat: str(s.seat),
    online: bool(s.online),
    currentTask: strOrNull(s.currentTask),
    lastSeen: strOrNull(s.lastSeen),
    hand: normHand(s.hand),
    lastReply: strOrNull(s.lastReply),
    tasks,
  };
}

/** [{ id, title }] with the ID as the title when the title is missing. */
function titled(v: unknown): Titled[] {
  return arr(v)
    .map((x) => obj(x))
    .filter((x) => str(x.id) !== '')
    .map((x) => ({ id: str(x.id), title: str(x.title) || str(x.id) }));
}

function normCourse(v: unknown): Course {
  const c = obj(v);
  const lessons: Lesson[] = arr(c.lessons).map((l) => {
    const lo = obj(l);
    const items: CourseItem[] = arr(lo.items)
      .map((i) => obj(i))
      .filter((i) => str(i.id) !== '')
      .map((i) => ({
        id: str(i.id), title: str(i.title, str(i.id)), kind: str(i.kind, 'closed'),
        sections: titled(i.sections), tests: titled(i.tests),
      }));
    return { id: str(lo.id), title: str(lo.title, str(lo.id)), items };
  });
  return { title: str(c.title), language: str(c.language), lessons };
}

function normRoom(v: unknown): Room {
  const r = obj(v);
  const modes = obj(r.aiModes);
  const aiModes = Object.fromEntries(AI_MODES.map((m) => [m, bool(modes[m])])) as Room['aiModes'];
  return {
    code: str(r.code),
    title: str(r.title),
    courseId: str(r.courseId),
    courseVersion: str(r.courseVersion),
    aiEnabled: bool(r.aiEnabled),
    aiModes,
    closed: bool(r.closed),
  };
}

function normAiEntry(v: unknown): AiLogEntry {
  const e = obj(v);
  return {
    at: str(e.at),
    studentId: str(e.studentId),
    name: str(e.name),
    taskId: str(e.taskId),
    mode: str(e.mode),
    level: typeof e.level === 'number' ? e.level : null,
    ok: bool(e.ok),
    note: strOrNull(e.note),
    text: strOrNull(e.text),
    followupQuestion: strOrNull(e.followupQuestion),
    summaryKo: strOrNull(e.summaryKo),
    validatorFailures: strings(e.validatorFailures),
    question: strOrNull(e.question),
    sectionId: strOrNull(e.sectionId),
  };
}

function countMap(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(obj(v))) if (typeof n === 'number') out[k] = n;
  return out;
}

export function normalizeState(raw: unknown): ClassState {
  const s = obj(raw);
  const reactionsIn = obj(s.reactions);
  const reactions = Object.fromEntries(REACTIONS.map((k) => [k, num(reactionsIn[k])])) as Record<ReactionKind, number>;
  const hard: ClassState['hard'] = {};
  for (const [taskId, sections] of Object.entries(obj(s.hard))) hard[taskId] = countMap(sections);
  const failures: ClassState['failures'] = {};
  for (const [taskId, tests] of Object.entries(obj(s.failures))) {
    const per: Record<string, TestFailures> = {};
    for (const [testId, f] of Object.entries(obj(tests))) {
      const fo = obj(f);
      per[testId] = { fails: num(fo.fails), students: num(fo.students) };
    }
    failures[taskId] = per;
  }
  const usage = obj(s.aiUsage);
  return {
    serverTime: strOrNull(s.serverTime),
    room: normRoom(s.room),
    course: normCourse(s.course),
    students: arr(s.students).map(normStudent).filter((x): x is Student => x !== null),
    reactions,
    hard,
    failures,
    aiLog: arr(s.aiLog).map(normAiEntry),
    aiUsage: { today: num(usage.today), limit: num(usage.limit) },
  };
}
