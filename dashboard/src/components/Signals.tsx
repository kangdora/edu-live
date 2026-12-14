// Reactions of the last 2 minutes, and the signals for revising the material (v0.2 6.5): "어려워요" per section,
// failures per test, the CSV download.
import { useState } from 'preact/hooks';
import { REACTIONS } from '../types.ts';
import { useDash } from '../ctx.ts';
import { downloadSignals, errorText } from '../api.ts';
import { sectionTitle, studentsFailing, taskName, testTitle, type CourseIndex } from '../model.ts';
import { REACTION_LABEL, seatText } from '../format.ts';
import { cls, Empty } from './common.tsx';

/** Task IDs in course order; IDs the outline does not know go last. */
function inCourseOrder(index: CourseIndex, ids: string[]): string[] {
  const pos = (id: string) => {
    const i = index.all.findIndex((x) => x.id === id);
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return [...ids].sort((a, b) => pos(a) - pos(b) || a.localeCompare(b));
}

export function Reactions() {
  const { state } = useDash();
  const online = state.students.filter((s) => s.online).length;
  const counts = REACTIONS.map((k) => state.reactions[k]);
  const max = Math.max(1, online, ...counts);
  return (
    <section class="panel reactions" aria-labelledby="reactions-title">
      <div class="panel-head">
        <h2 id="reactions-title">리액션</h2>
        <span class="muted small-text">최근 2분 · 접속 {online}명</span>
      </div>
      <ul class="bars">
        {REACTIONS.map((k, i) => (
          <li key={k}>
            <span class="bar-label">{REACTION_LABEL[k]}</span>
            <span class={cls('bar', `bar-${k}`)}><span style={{ width: `${(counts[i]! / max) * 100}%` }} /></span>
            <span class="bar-num">{counts[i]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function HardCard() {
  const { state, index } = useDash();
  const tasks = inCourseOrder(index, Object.keys(state.hard).filter((t) => Object.values(state.hard[t]!).some((n) => n > 0)));
  const max = Math.max(1, ...tasks.flatMap((t) => Object.values(state.hard[t]!)));
  return (
    <div class="card">
      <h3>어려워요 (절별)</h3>
      <p class="muted">학생이 설명의 절(##)마다 "어려워요"를 누른 횟수입니다. 많이 눌린 절은 다시 써야 할 설명입니다.</p>
      {tasks.length === 0 ? <Empty>아직 없습니다.</Empty> : (
        <ul class="signal-list">
          {tasks.map((t) => {
            const sections = Object.entries(state.hard[t]!).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
            return (
              <li key={t}>
                <div class="signal-task" title={taskName(index, t)}>{taskName(index, t)}</div>
                <ul class="bars">
                  {sections.map(([section, n]) => (
                    <li key={section}>
                      <span class="bar-label wrap" title={`절 ID: ${section}`}>{sectionTitle(index, t, section)}</span>
                      <span class="bar bar-hard"><span style={{ width: `${(n / max) * 100}%` }} /></span>
                      <span class="bar-num">{n}</span>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function FailingStudents({ taskId, testId }: { taskId: string; testId: string }) {
  const { state, openStudent } = useDash();
  const list = studentsFailing(state.students, taskId, testId);
  if (list.length === 0) return <p class="muted small-text">지금 이 테스트에서 실패 중인 학생은 없습니다.</p>;
  return (
    <div class="chips">
      {list.map((s) => (
        <button key={s.id} type="button" class="chip" onClick={() => openStudent(s.id)}>{seatText(s.seat)}번 · {s.name}</button>
      ))}
    </div>
  );
}

function FailuresCard() {
  const { state, index } = useDash();
  const [open, setOpen] = useState<string | null>(null);
  const total = state.students.length;
  const tasks = inCourseOrder(index, Object.keys(state.failures).filter((t) => Object.keys(state.failures[t]!).length > 0));
  return (
    <div class="card">
      <h3>실패한 테스트</h3>
      <p class="muted">테스트마다 실패한 횟수와 실패한 학생 수입니다. 막대는 방의 학생 {total}명 중 비율입니다.</p>
      {tasks.length === 0 ? <Empty>아직 없습니다.</Empty> : (
        <ul class="signal-list">
          {tasks.map((t) => {
            const tests = Object.entries(state.failures[t]!).sort((a, b) => b[1].students - a[1].students || b[1].fails - a[1].fails);
            return (
              <li key={t}>
                <div class="signal-task" title={taskName(index, t)}>{taskName(index, t)}</div>
                <ul class="bars">
                  {tests.map(([test, f]) => {
                    const key = `${t}\n${test}`;
                    return (
                      <li key={test} class="bar-block">
                        <div class="bar-line">
                          <span class="bar-label wrap" title={`테스트 ID: ${test}`}>{testTitle(index, t, test)}</span>
                          <span class="bar bar-fail"><span style={{ width: `${total ? (f.students / total) * 100 : 0}%` }} /></span>
                          <span class="bar-num wide">{f.students}명 · {f.fails}번</span>
                          <button type="button" class="btn small" aria-expanded={open === key} onClick={() => setOpen(open === key ? null : key)}>
                            {open === key ? '닫기' : '학생'}
                          </button>
                        </div>
                        {open === key && <FailingStudents taskId={t} testId={test} />}
                      </li>
                    );
                  })}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function CsvCard() {
  const { session, toast } = useDash();
  const [busy, setBusy] = useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const name = await downloadSignals(session);
      toast(`${name} 파일을 내려받았습니다.`);
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="card">
      <h3>수업 신호 CSV</h3>
      <p class="muted">
        어려워요, 힌트 단계, 테스트 실패, AI 검증 실패를 과제별로 모은 파일입니다. 수업이 끝나고 강의 자료를 고칠 때 course-author 스킬에 넘깁니다.
        확장의 신호 CSV와 열이 같습니다.
      </p>
      <div class="form-row">
        <button type="button" class="btn primary" disabled={busy} onClick={() => void download()}>{busy ? '내려받는 중…' : 'CSV 내려받기'}</button>
      </div>
    </div>
  );
}

export function Signals() {
  return (
    <div class="page">
      <div class="card-grid signals-grid">
        <HardCard />
        <FailuresCard />
        <CsvCard />
      </div>
    </div>
  );
}
