// Per-item progress, kept in workspaceState so it survives restarts.
import type * as vscode from 'vscode';

export type Status = 'new' | 'failed' | 'passed' | 'done';

export interface TestResult {
  id: string;
  status: 'pass' | 'fail' | 'error' | 'timeout';
  message?: string;
}

export interface CheckResult {
  results: TestResult[];
  errors: string[];
  logs: { level: string; text: string }[];
  missingRefs: string[];
  at: number;
}

export interface ShownHint {
  level: 1 | 2 | 3;
  rule: number;
  at: number;
  /** where the text came from (M2): the course pack's hints.yaml, the AI tutor, or the instructor */
  source?: 'static' | 'ai';
  /** AI hints keep their text; static hints are re-read from hints.yaml by rule */
  text?: string;
  followup?: string;
}

/** Other help a student got in class mode: AI answers outside the hint ladder, and instructor hints. */
export interface Extra {
  mode: 'reexplain' | 'concept' | 'review' | 'error' | 'teacher';
  text: string;
  followup?: string;
  sectionId?: string;
  question?: string;
  at: number;
}

export interface ItemProgress {
  status: Status;
  attempts: number;
  /** checks run since the last hint was shown (or since the start) */
  checksSinceHint: number;
  hints: ShownHint[];
  lastCheck?: CheckResult;
  /** choice items: last selected options */
  selected?: number[];
  /** signals for revising the material (v0.2 6.5): "hard to understand" presses per section id */
  hard?: Record<string, number>;
  /** checks in which each test did not pass, per test id */
  testFails?: Record<string, number>;
  extras?: Extra[];
}

const KEY = 'eduLive.progress.v1';

export class ProgressStore {
  private data: Record<string, ItemProgress>;
  private listeners: (() => void)[] = [];

  constructor(private readonly memento: vscode.Memento, private readonly courseId: string) {
    const all = memento.get<Record<string, Record<string, ItemProgress>>>(KEY) ?? {};
    this.data = all[courseId] ?? {};
  }

  get(itemId: string): ItemProgress {
    return this.data[itemId] ?? { status: 'new', attempts: 0, checksSinceHint: 0, hints: [] };
  }

  update(itemId: string, fn: (p: ItemProgress) => ItemProgress): ItemProgress {
    const next = fn({ ...this.get(itemId) });
    this.data[itemId] = next;
    const all = this.memento.get<Record<string, Record<string, ItemProgress>>>(KEY) ?? {};
    all[this.courseId] = this.data;
    void this.memento.update(KEY, all);
    for (const l of this.listeners) l();
    return next;
  }

  /** Forgets every item of this course (demo and instructor use). */
  clear(): void {
    this.data = {};
    const all = this.memento.get<Record<string, Record<string, ItemProgress>>>(KEY) ?? {};
    delete all[this.courseId];
    void this.memento.update(KEY, all);
    for (const l of this.listeners) l();
  }

  onChange(l: () => void): void {
    this.listeners.push(l);
  }
}
