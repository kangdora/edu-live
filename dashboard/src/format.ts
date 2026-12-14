// Korean labels and time formatting. No DOM, so it runs in Node tests too.
import type { ReactionKind, Role, TaskStatus } from './types.ts';
import { timeOf } from './model.ts';

export const STATUS_LABEL: Record<TaskStatus, string> = {
  passed: '통과',
  failed: '실패',
  done: '읽음',
  new: '아직',
};

export function kindLabel(kind: string): string {
  switch (kind) {
    case 'theory': return '이론';
    case 'closed': return '실습';
    case 'open': return '자유 실습';
    case 'choice': return '객관식';
    default: return kind;
  }
}

/** Short form for the narrow board header. */
export function kindShort(kind: string): string {
  switch (kind) {
    case 'theory': return '이론';
    case 'closed': return '실습';
    case 'open': return '자유';
    case 'choice': return '객관';
    default: return kind.slice(0, 2);
  }
}

export const MODE_LABEL: Record<string, string> = {
  hint: '힌트',
  error: '에러 설명',
  reexplain: '다시 설명',
  concept: '개념 질문',
  review: '통과 후 리뷰',
};

export function modeLabel(mode: string, level?: number | null): string {
  const base = MODE_LABEL[mode] ?? mode;
  return mode === 'hint' && level ? `${base} ${level}단계` : base;
}

export const REACTION_LABEL: Record<ReactionKind, string> = {
  lost: '모르겠어요',
  done: '다 했어요',
  too_fast: '너무 빨라요',
  too_slow: '너무 느려요',
};

export const ROLE_LABEL: Record<Role, string> = {
  owner: '방장',
  instructor: '공동 강사',
};

export function snapshotReasonLabel(reason: string): string {
  switch (reason) {
    case 'check': return '채점할 때';
    case 'hand': return '손들 때';
    case 'request': return '강사가 요청해서';
    default: return reason;
  }
}

/** Waiting time: "35초", "3분 05초", "1시간 4분". Negative (clock skew) counts as 0. */
export function durationText(ms: number): string {
  if (!Number.isFinite(ms)) return '–';
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}초`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}분 ${String(s % 60).padStart(2, '0')}초`;
  return `${Math.floor(m / 60)}시간 ${m % 60}분`;
}

/** "방금", "4분 전", "2시간 전". */
export function agoText(ms: number): string {
  if (!Number.isFinite(ms)) return '–';
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return '방금';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}분 전`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}시간 전`;
  return `${Math.floor(h / 24)}일 전`;
}

/** Local wall-clock time "17:00:20" for an ISO timestamp. */
export function clockText(iso: string | null | undefined): string {
  const t = timeOf(iso);
  if (Number.isNaN(t)) return '–';
  const d = new Date(t);
  return [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
}

export function seatText(seat: string | null | undefined): string {
  const s = (seat ?? '').trim();
  return s === '' ? '–' : s;
}
