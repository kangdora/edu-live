// AI (v0.2 5.10, 5.11): per-mode switches, today's usage, per-task usage from the log, and the AI log itself.
import { useEffect, useState } from 'preact/hooks';
import type { AiLogEntry, AiMode } from '../types.ts';
import { AI_MODES } from '../types.ts';
import { useDash } from '../ctx.ts';
import { aiKindKey, aiStatsByTask, sectionTitle, taskName } from '../model.ts';
import { clockText, MODE_LABEL, modeLabel, seatText } from '../format.ts';
import { cls, Empty, StudentSelect } from './common.tsx';

const MODE_HELP: Record<AiMode, string> = {
  hint: '과제 패널 힌트 칸의 힌트 1·2단계',
  error: '채점 결과의 실행 오류 아래 "무슨 뜻이에요?"',
  reexplain: '절마다 "어려워요"를 누르면 다시 설명 (꺼도 어려워요 횟수는 계속 모입니다)',
  concept: '과제 패널 아래쪽의 "개념 묻기" 칸',
  review: '통과한 뒤 힌트 칸의 "더 좋게 만들려면?"',
};

function ModeSwitches() {
  const { state, send, connected } = useDash();
  const { aiEnabled, aiModes, closed } = state.room;
  /** switches we flipped whose new value the server has not confirmed yet */
  const [pending, setPending] = useState<Partial<Record<AiMode, boolean>>>({});

  // Drop a pending switch once a pushed state agrees with it.
  useEffect(() => {
    setPending((cur) => {
      const next = { ...cur };
      let changed = false;
      for (const m of AI_MODES) {
        if (m in next && next[m] === aiModes[m]) {
          delete next[m];
          changed = true;
        }
      }
      return changed ? next : cur;
    });
  }, [aiModes]);

  // If no state confirms it within 5 seconds, show the server's values again.
  useEffect(() => {
    if (Object.keys(pending).length === 0) return;
    const t = setTimeout(() => setPending({}), 5000);
    return () => clearTimeout(t);
  }, [pending]);

  const flip = (mode: AiMode) => {
    // Send all five so the message means the same whether the server merges or replaces.
    const enabled = { ...aiModes, ...pending } as Record<AiMode, boolean>;
    enabled[mode] = !enabled[mode];
    if (send({ type: 'ai.modes', enabled })) setPending({ ...pending, [mode]: enabled[mode] });
  };

  return (
    <div class="card">
      <h3>AI 모드</h3>
      {!aiEnabled && (
        <p class="banner banner-warn">
          이 방은 AI가 꺼져 있습니다 (서버에 Claude 키가 없거나, 누구나 만들 수 있는 방입니다). 학생에게는 강의 팩의 정적 힌트가 나갑니다.
        </p>
      )}
      <ul class="switch-list">
        {AI_MODES.map((m) => {
          const on = pending[m] ?? aiModes[m];
          return (
            <li key={m} class={cls(!aiEnabled && 'disabled')}>
              <div>
                <div class="switch-label">{MODE_LABEL[m]}</div>
                <div class="muted small-text">{MODE_HELP[m]}</div>
              </div>
              <button type="button" role="switch" aria-checked={on} aria-label={`${MODE_LABEL[m]} AI`}
                class={cls('switch', on && 'on', m in pending && 'pending')}
                disabled={!connected || !aiEnabled || closed} onClick={() => flip(m)}>
                <span class="knob" />
                <span class="switch-text">{on ? '켜짐' : '꺼짐'}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Usage() {
  const { state } = useDash();
  const { today, limit } = state.aiUsage;
  const ratio = limit > 0 ? Math.min(1, today / limit) : 0;
  return (
    <div class="card">
      <h3>오늘 사용량</h3>
      <p class="usage-number"><strong>{today}</strong> / {limit > 0 ? `${limit}회` : '제한 없음'}</p>
      <div class={cls('meter', ratio >= 0.9 ? 'meter-hot' : ratio >= 0.7 && 'meter-warm')} role="meter" aria-valuemin={0} aria-valuemax={limit || 1} aria-valuenow={today} aria-label="오늘 AI 호출 수">
        <span style={{ width: `${ratio * 100}%` }} />
      </div>
      <p class="muted small-text">방 전체의 하루 한도입니다. 다 쓰면 학생에게는 정적 힌트가 나갑니다.</p>
    </div>
  );
}

const STAT_COLUMNS: { key: string; label: string }[] = [
  { key: 'hint 1', label: '힌트 1' },
  { key: 'hint 2', label: '힌트 2' },
  { key: 'error', label: '에러' },
  { key: 'reexplain', label: '다시 설명' },
  { key: 'concept', label: '개념' },
  { key: 'review', label: '리뷰' },
];

function TaskStats() {
  const { state, index } = useDash();
  const stats = aiStatsByTask(state.aiLog);
  if (stats.size === 0) return null;
  const order = (id: string) => index.all.findIndex((i) => i.id === id);
  const rows = [...stats.values()].sort((a, b) => order(a.taskId) - order(b.taskId));
  return (
    <div class="card card-wide">
      <h3>과제별 AI 사용 <span class="muted small-text">(아래 기록 {state.aiLog.length}건 기준)</span></h3>
      <div class="table-scroll">
        <table class="stats">
          <thead>
            <tr>
              <th scope="col">과제</th>
              {STAT_COLUMNS.map((c) => <th key={c.key} scope="col" class="num">{c.label}</th>)}
              <th scope="col" class="num">검증 실패</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.taskId}>
                <th scope="row" class="ellipsis" title={taskName(index, r.taskId)}>{taskName(index, r.taskId)}</th>
                {STAT_COLUMNS.map((c) => <td key={c.key} class="num">{r.byKind.get(c.key) ?? ''}</td>)}
                <td class={cls('num', r.failed > 0 && 'bad')}>{r.failed > 0 ? `${r.failed}/${r.total}` : '0'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Validator failure codes are the server's; the two that are not about the answer's content get a Korean name. */
function failureText(codes: string[]): string {
  if (codes.length === 0) return '사유 없음';
  return codes.map((c) => (c === 'model_error' ? 'AI 호출 실패' : c === 'refusal' ? 'AI가 답을 거절함' : c)).join(', ');
}

export function AiEntry({ e, showStudent = true }: { e: AiLogEntry; showStudent?: boolean }) {
  const { state, index, openStudent } = useDash();
  const student = state.students.find((s) => s.id === e.studentId);
  const lang = state.course.language || undefined;
  return (
    <li class={cls('ai-entry', !e.ok && 'failed')}>
      <div class="ai-head">
        <span class="ai-time">{clockText(e.at)}</span>
        {showStudent && (
          <button type="button" class="name" onClick={() => openStudent(e.studentId)}>
            {student ? `${seatText(student.seat)}번 · ` : ''}{e.name || student?.name || e.studentId}
          </button>
        )}
        <span class="ai-task ellipsis" title={taskName(index, e.taskId)}>{taskName(index, e.taskId)}</span>
        <span class="tag tag-mode" title={aiKindKey(e)}>{modeLabel(e.mode, e.level)}</span>
        <span class={cls('tag', e.ok ? 'tag-ok' : 'tag-bad')}>{e.ok ? '성공' : '실패'}</span>
      </div>
      <dl class="ai-body">
        {e.summaryKo && (<><dt>요약</dt><dd class="summary">{e.summaryKo}</dd></>)}
        {!e.ok && (<><dt>실패 이유</dt><dd>{failureText(e.validatorFailures)} <span class="muted">(학생에게는 정적 힌트가 나갔습니다)</span></dd></>)}
        {e.ok && e.validatorFailures.length > 0 && (
          <><dt>첫 답 검증</dt><dd class="muted">{failureText(e.validatorFailures)} → 다시 불러서 통과</dd></>
        )}
        {e.sectionId && (<><dt>어려운 절</dt><dd lang={lang} title={`절 ID: ${e.sectionId}`}>{sectionTitle(index, e.taskId, e.sectionId)}</dd></>)}
        {e.question && (<><dt>학생 질문</dt><dd lang={lang}>{e.question}</dd></>)}
        {e.note && (<><dt>학생 메모</dt><dd lang={lang}>{e.note}</dd></>)}
        {e.text && (e.ok
          ? <><dt>답변</dt><dd lang={lang}>{e.text}</dd></>
          : <><dt>거부된 답변</dt><dd lang={lang} class="rejected">{e.text} <span class="muted">(학생에게는 안 보였습니다)</span></dd></>)}
        {e.followupQuestion && (<><dt>되묻는 질문</dt><dd lang={lang}>{e.followupQuestion}</dd></>)}
      </dl>
    </li>
  );
}

function AiLog() {
  const { state } = useDash();
  const [who, setWho] = useState('*');
  const [failedOnly, setFailedOnly] = useState(false);
  const list = state.aiLog.filter((e) => (who === '*' || e.studentId === who) && (!failedOnly || !e.ok));
  return (
    <div class="card card-wide">
      <div class="card-head">
        <h3>AI 기록 <span class="muted small-text">(최근 100건, 새것이 위)</span></h3>
        <div class="filters">
          <StudentSelect value={who} onChange={setWho} allLabel="모든 학생" label="AI 기록을 볼 학생" />
          <label class="check"><input type="checkbox" checked={failedOnly} onChange={(e) => setFailedOnly(e.currentTarget.checked)} /> 실패만</label>
        </div>
      </div>
      {list.length === 0
        ? <Empty>{state.aiLog.length === 0 ? '아직 AI 기록이 없습니다.' : '조건에 맞는 기록이 없습니다.'}</Empty>
        : <ol class="ai-list">{list.map((e, i) => <AiEntry key={`${e.at}-${e.studentId}-${i}`} e={e} />)}</ol>}
    </div>
  );
}

export function AiPanel() {
  return (
    <div class="page">
      <div class="card-grid ai-grid">
        <ModeSwitches />
        <Usage />
        <TaskStats />
        <AiLog />
      </div>
    </div>
  );
}
