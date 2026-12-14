// Static hints: rule selection (format.md 13) and the step gate (DESIGN v0.2 5.4). No AI in this prototype.
import type { HintRule, Item } from './course';
import type { CheckResult, ItemProgress } from './progress';
import { T } from './ui-text';

/** format.md 13: runtime error rule first, else the rule of the first failing test in tests.js order. */
export function selectRule(rules: HintRule[], check: CheckResult, testOrder: string[]): number {
  if (check.errors.length) {
    const i = rules.findIndex((r) => {
      if (!r.error) return false;
      try {
        const re = new RegExp(r.error);
        return check.errors.some((m) => re.test(m));
      } catch {
        return false;
      }
    });
    if (i >= 0) return i;
  }
  const byId = new Map(check.results.map((r) => [r.id, r]));
  for (const id of testOrder) {
    const r = byId.get(id);
    if (r && r.status !== 'pass') return rules.findIndex((x) => (x.failing ?? []).includes(id));
  }
  return -1;
}

export interface LevelState {
  level: 1 | 2 | 3;
  label: string;
  /** shown: already given; open: can be asked for; locked: reason says why */
  state: 'shown' | 'open' | 'locked';
  reason?: string;
}

/**
 * L1 after one check; L(n) after L(n-1) was shown and `checksBetweenLevels` more checks ran. Levels the
 * instructor unlocked (cmd.unlock) skip every condition (DESIGN-v0.2 5.4).
 */
export function levelStates(item: Item, p: ItemProgress, checksBetweenLevels: number, unlocked: ReadonlySet<number> = new Set()): LevelState[] {
  const shown = p.hints.length ? Math.max(...p.hints.map((h) => h.level)) : 0;
  return ([1, 2, 3] as const).map((level) => {
    const label = T.hintLevel[level - 1]!;
    if (level <= shown) return { level, label, state: 'shown' };
    if (unlocked.has(level)) return { level, label, state: 'open' };
    if (p.status === 'passed') return { level, label, state: 'locked', reason: T.hintNoneNeeded };
    if (level > shown + 1) return { level, label, state: 'locked', reason: T.hintLockedPrevious };
    if (level === 1) return p.attempts > 0 ? { level, label, state: 'open' } : { level, label, state: 'locked', reason: T.hintLockedCheckFirst };
    return p.checksSinceHint >= checksBetweenLevels
      ? { level, label, state: 'open' }
      : { level, label, state: 'locked', reason: T.hintLockedCheckAgain };
  });
}
