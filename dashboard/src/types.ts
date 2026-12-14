// Shapes from protocol/README.md (M2). The instructor side: 2.3 (what we send) and 2.4 (the state the server pushes).

export type Role = 'owner' | 'instructor';
export type TaskStatus = 'new' | 'passed' | 'failed' | 'done';
export type AiMode = 'hint' | 'error' | 'reexplain' | 'concept' | 'review';
export type ReactionKind = 'lost' | 'done' | 'too_fast' | 'too_slow';

export const AI_MODES: readonly AiMode[] = ['hint', 'error', 'reexplain', 'concept', 'review'];
export const REACTIONS: readonly ReactionKind[] = ['lost', 'done', 'too_fast', 'too_slow'];

/** A `##` section of task.md, or a test of tests.js: the ID the events use and the title people read. */
export interface Titled {
  id: string;
  title: string;
}

export interface CourseItem {
  id: string;
  title: string;
  /** theory | closed | open | choice (course pack format 6) */
  kind: string;
  sections: Titled[];
  tests: Titled[];
}

export interface Lesson {
  id: string;
  title: string;
  items: CourseItem[];
}

export interface Course {
  title: string;
  language: string;
  lessons: Lesson[];
}

export interface Room {
  code: string;
  title: string;
  courseId: string;
  courseVersion: string;
  aiEnabled: boolean;
  aiModes: Record<AiMode, boolean>;
  closed: boolean;
}

export interface Hand {
  raisedAt: string;
  taskId: string | null;
  text: string | null;
}

export interface TaskState {
  status: TaskStatus;
  attempts: number;
  failing: string[];
  hintLevel: number;
  hard: number;
  stuck: boolean;
  updatedAt: string | null;
}

export interface Student {
  id: string;
  name: string;
  seat: string;
  online: boolean;
  currentTask: string | null;
  lastSeen: string | null;
  hand: Hand | null;
  /** the last hand reply an instructor sent this student (not cleared when a new hand goes up) */
  lastReply: string | null;
  tasks: Record<string, TaskState>;
}

export interface TestFailures {
  fails: number;
  students: number;
}

export interface AiLogEntry {
  at: string;
  studentId: string;
  name: string;
  taskId: string;
  mode: string;
  level: number | null;
  ok: boolean;
  note: string | null;
  text: string | null;
  followupQuestion: string | null;
  summaryKo: string | null;
  validatorFailures: string[];
  /** concept only: what the student asked */
  question: string | null;
  /** reexplain only: the section the student found hard */
  sectionId: string | null;
}

export interface ClassState {
  /** the server's clock when it built this state; waiting times are measured against it */
  serverTime: string | null;
  room: Room;
  course: Course;
  students: Student[];
  reactions: Record<ReactionKind, number>;
  /** taskId -> sectionId -> "어려워요" count */
  hard: Record<string, Record<string, number>>;
  /** taskId -> testId -> counts */
  failures: Record<string, Record<string, TestFailures>>;
  /** newest first, at most 100 */
  aiLog: AiLogEntry[];
  aiUsage: { today: number; limit: number };
}

export interface SnapshotFile {
  path: string;
  content: string;
}

export interface CodeSnapshot {
  taskId: string;
  files: SnapshotFile[];
  /** check | hand | request */
  reason: string;
  at: string;
}

// ---- WebSocket messages ----

/** 2.2: a command the server forwards to students. */
export type StudentCommand =
  | { type: 'cmd.announce'; payload: { text: string } }
  | { type: 'cmd.hint.push'; payload: { taskId?: string; text: string } }
  | { type: 'cmd.unlock'; payload: { taskId: string; levels: number[] } }
  | { type: 'cmd.hand.reply'; payload: { text: string } }
  | { type: 'cmd.snapshot.request'; payload: { taskId: string } }
  | { type: 'cmd.follow'; payload: { taskId: string } };

export type Target = { all: true } | { students: string[] };

/** 2 and 2.3: what the dashboard sends. */
export type InstructorMessage =
  | { type: 'auth'; token: string }
  | { type: 'send'; target: Target; cmd: StudentCommand }
  | { type: 'hand.resolve'; studentId: string }
  | { type: 'ai.modes'; enabled: Record<AiMode, boolean> };
