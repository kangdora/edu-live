// Loads a course pack (course-author skill, references/format.md). Desktop only: reads with Node fs.
import * as fs from 'fs';
import * as path from 'path';
import YAML from 'yaml';

export type Kind = 'theory' | 'closed' | 'open' | 'choice';

export interface HintRule {
  failing?: string[];
  error?: string;
  l1: string;
  l2: string;
  l3?: { file: string; at: string; code: string };
}

export interface TestDef {
  id: string;
  title: string;
}

export interface Item {
  /** `<lesson-dir>/<item-dir>`, unique in the course */
  id: string;
  lesson: Lesson;
  dir: string;
  abs: string;
  kind: Kind;
  title: string;
  taskMd: string;
  /** position in the whole course */
  index: number;
  // exercises
  entry?: string;
  files?: string[];
  carry?: boolean;
  timeoutMs?: number;
  testsSrc?: string;
  tests?: TestDef[];
  hints?: HintRule[];
  /** previous exercise in course order (prev(t)) */
  prev?: Item;
  // choice
  question?: string;
  options?: string[];
  answer?: number[];
  multiple?: boolean;
  explain?: string;
}

export interface Lesson {
  dir: string;
  title: string;
  goals: string[];
  items: Item[];
}

export interface Course {
  root: string;
  id: string;
  version: string;
  title: string;
  language: string;
  checksBetweenLevels: number;
  lessons: Lesson[];
  items: Item[];
}

export interface LoadResult {
  course?: Course;
  issues: string[];
}

// Same pattern as check_pack.py: test('id', 'title', ...
const TEST_DEF = /\btest\(\s*(['"])([^'"]+)\1\s*,\s*(['"])((?:(?!\3).)+)\3/g;

export function extractTests(src: string): TestDef[] {
  return [...src.matchAll(TEST_DEF)].map((m) => ({ id: m[2]!, title: m[4]! }));
}

function readText(p: string): string | undefined {
  try {
    return fs.readFileSync(p, 'utf8');
  } catch {
    return undefined;
  }
}

function readYaml<T>(p: string, issues: string[]): T | undefined {
  const text = readText(p);
  if (text === undefined) {
    issues.push(`missing ${p}`);
    return undefined;
  }
  try {
    return YAML.parse(text) as T;
  } catch (e) {
    issues.push(`${p}: ${(e as Error).message}`);
    return undefined;
  }
}

export function loadCourse(root: string): LoadResult {
  const issues: string[] = [];
  const c = readYaml<Record<string, any>>(path.join(root, 'course.yaml'), issues);
  if (!c) return { issues };
  const course: Course = {
    root,
    id: String(c.id ?? ''),
    version: String(c.version ?? ''),
    title: String(c.title ?? ''),
    language: String(c.language ?? 'vi'),
    checksBetweenLevels: Number(c.gate?.checks_between_levels ?? 1),
    lessons: [],
    items: [],
  };
  let prevExercise: Item | undefined;
  for (const lessonDir of (c.lessons ?? []) as string[]) {
    const l = readYaml<Record<string, any>>(path.join(root, lessonDir, 'lesson.yaml'), issues);
    if (!l) continue;
    const lesson: Lesson = { dir: lessonDir, title: String(l.title ?? lessonDir), goals: l.goals ?? [], items: [] };
    for (const itemDir of (l.items ?? []) as string[]) {
      const abs = path.join(root, lessonDir, itemDir);
      const t = readYaml<Record<string, any>>(path.join(abs, 'task.yaml'), issues);
      if (!t) continue;
      const item: Item = {
        id: `${lessonDir}/${itemDir}`,
        lesson,
        dir: itemDir,
        abs,
        kind: t.kind,
        title: String(t.title ?? itemDir),
        taskMd: readText(path.join(abs, 'task.md')) ?? '',
        index: course.items.length,
      };
      if (item.kind === 'closed' || item.kind === 'open') {
        item.entry = t.entry;
        item.files = t.files ?? [];
        item.carry = t.carry === 'previous';
        item.timeoutMs = Number(t.timeout_ms ?? 3000);
        item.testsSrc = readText(path.join(abs, 'tests.js')) ?? '';
        item.tests = extractTests(item.testsSrc);
        const rules = readYaml<any[]>(path.join(abs, 'hints.yaml'), issues) ?? [];
        item.hints = rules.map((r) => ({
          failing: r.when?.failing,
          error: r.when?.error,
          l1: String(r.l1 ?? ''),
          l2: String(r.l2 ?? ''),
          l3: r.l3,
        }));
        item.prev = prevExercise;
        prevExercise = item;
      } else if (item.kind === 'choice') {
        item.question = t.question;
        item.options = t.options ?? [];
        item.answer = Array.isArray(t.answer) ? t.answer : [t.answer];
        item.multiple = !!t.multiple;
        item.explain = t.explain;
      }
      lesson.items.push(item);
      course.items.push(item);
    }
    course.lessons.push(lesson);
  }
  return { course, issues };
}

/** Finds the course pack: setting, then workspace root, then one or two levels below. */
export function findCourseRoots(workspace: string, setting: string): string[] {
  if (setting) {
    const p = path.isAbsolute(setting) ? setting : path.join(workspace, setting);
    return fs.existsSync(path.join(p, 'course.yaml')) ? [p] : [];
  }
  if (fs.existsSync(path.join(workspace, 'course.yaml'))) return [workspace];
  const found: string[] = [];
  const scan = (dir: string, depth: number) => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'node_modules' || e.name === 'work') continue;
      const p = path.join(dir, e.name);
      if (fs.existsSync(path.join(p, 'course.yaml'))) found.push(p);
      else if (depth > 1) scan(p, depth - 1);
    }
  };
  scan(workspace, 2);
  return found;
}
