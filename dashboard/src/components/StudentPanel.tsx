// 학생 상세: one student's hand, tasks, AI log (v0.2 5.11) and the actions for that student.
import { useEffect, useRef, useState } from 'preact/hooks';
import { useDash } from '../ctx.ts';
import { taskName, testTitle, timeOf } from '../model.ts';
import { agoText, kindLabel, STATUS_LABEL } from '../format.ts';
import { serverNow } from '../clock.ts';
import { cls, Seat, WaitTime } from './common.tsx';
import { LastReply, ReplyForm } from './HandQueue.tsx';
import { HintForm, UnlockForm } from './Controls.tsx';
import { AiEntry } from './AiPanel.tsx';

export function StudentPanel({ studentId, onClose }: { studentId: string; onClose(): void }) {
  const { state, index, send, connected, toast, openCode } = useDash();
  const s = state.students.find((x) => x.id === studentId);
  const [replying, setReplying] = useState(false);
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setReplying(false);
    closeBtn.current?.focus();
  }, [studentId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // A modal dialog (code viewer) on top handles Escape itself.
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!s) {
    return (
      <aside class="drawer" aria-label="학생 상세">
        <div class="drawer-head">
          <h2>학생 정보가 없습니다</h2>
          <button type="button" class="btn" ref={closeBtn} onClick={onClose}>닫기</button>
        </div>
        <p class="empty">이 학생은 더 이상 방 목록에 없습니다.</p>
      </aside>
    );
  }

  const known = index.all.filter((i) => s.tasks[i.id]);
  const unknown = Object.keys(s.tasks).filter((id) => !index.byId.has(id));
  const log = state.aiLog.filter((e) => e.studentId === s.id);
  const resolve = () => {
    if (send({ type: 'hand.resolve', studentId: s.id })) toast(`${s.name} 학생의 손들기를 해결로 바꿨습니다.`);
  };

  return (
    <aside class="drawer" aria-labelledby="drawer-title">
      <div class="drawer-head">
        <Seat seat={s.seat} size="lg" />
        <div class="drawer-who">
          <h2 id="drawer-title">{s.name}</h2>
          <div class="muted">
            <span class={cls('dot', s.online ? 'on' : 'off')} />
            {s.online ? '접속 중' : '오프라인'}
            {s.lastSeen && ` · 마지막 신호 ${agoText(serverNow() - timeOf(s.lastSeen))}`}
          </div>
        </div>
        <button type="button" class="btn" ref={closeBtn} onClick={onClose}>닫기</button>
      </div>

      <div class="drawer-body">
        <p class="now-line"><span class="muted">지금</span> {s.currentTask ? taskName(index, s.currentTask) : '과제를 열지 않음'}</p>

        {s.hand && (
          <div class="hand-box">
            <div class="hand-box-head">
              <strong>손들었음</strong>
              <span class="muted">{taskName(index, s.hand.taskId)}</span>
              <span class="hand-wait"><WaitTime since={s.hand.raisedAt} /></span>
            </div>
            {s.hand.text ? <p class="question">{s.hand.text}</p> : <p class="question none">질문 없이 손을 들었습니다.</p>}
            <LastReply text={s.lastReply} />
            {replying
              ? <ReplyForm student={s} onSent={() => setReplying(false)} onCancel={() => setReplying(false)} />
              : (
                <div class="actions">
                  <button type="button" class="btn" disabled={!connected} onClick={() => setReplying(true)}>답장</button>
                  <button type="button" class="btn primary" disabled={!connected} onClick={resolve}>해결</button>
                </div>
              )}
          </div>
        )}

        <div class="actions">
          <button type="button" class="btn" onClick={() => openCode(s.id)}>코드 보기</button>
        </div>

        <h3>과제</h3>
        {known.length === 0 && unknown.length === 0
          ? <p class="muted">아직 기록이 없습니다.</p>
          : (
            <div class="table-scroll">
              <table class="stats task-table">
                <thead>
                  <tr>
                    <th scope="col">항목</th>
                    <th scope="col">상태</th>
                    <th scope="col" class="num">채점</th>
                    <th scope="col">실패 테스트</th>
                    <th scope="col" class="num">힌트</th>
                    <th scope="col" class="num">어려워요</th>
                  </tr>
                </thead>
                <tbody>
                  {[...known.map((i) => i.id), ...unknown].map((id) => {
                    const t = s.tasks[id]!;
                    const info = index.byId.get(id);
                    const stuck = t.stuck && t.status !== 'passed';
                    return (
                      <tr key={id} class={cls(stuck && 'stuck-row')}>
                        <th scope="row" class="ellipsis" title={`${taskName(index, id)}${info ? ` (${kindLabel(info.kind)})` : ''}`}>{taskName(index, id)}</th>
                        <td><span class={cls('status', `st-${t.status}`, stuck && 'stuck')}>{stuck ? '막힘' : STATUS_LABEL[t.status]}</span></td>
                        <td class="num">{t.attempts || ''}</td>
                        <td class="small-text">
                          {t.status !== 'passed' && t.failing.map((f) => <div key={f} title={`테스트 ID: ${f}`}>{testTitle(index, id, f)}</div>)}
                        </td>
                        <td class="num">{t.hintLevel ? `${t.hintLevel}단계` : ''}</td>
                        <td class="num">{t.hard || ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

        <div class="drawer-forms">
          <HintForm key={`hint-${s.id}`} student={s} />
          <UnlockForm key={`unlock-${s.id}`} student={s} />
        </div>

        <h3>AI 기록 <span class="muted small-text">{log.length}건</span></h3>
        {log.length === 0
          ? <p class="muted">이 학생의 AI 기록이 없습니다.</p>
          : <ol class="ai-list">{log.map((e, i) => <AiEntry key={`${e.at}-${i}`} e={e} showStudent={false} />)}</ol>}
      </div>
    </aside>
  );
}
