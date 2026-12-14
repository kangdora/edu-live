// 손들기 대기열 (v0.2 7): oldest first, with the question, waiting time, reply / view code / resolve.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Student } from '../types.ts';
import { useDash } from '../ctx.ts';
import { handQueue, taskName } from '../model.ts';
import { seatText } from '../format.ts';
import { addSent } from '../sentlog.ts';
import { Empty, Seat, WaitTime } from './common.tsx';

export function ReplyForm({ student, onSent, onCancel }: { student: Student; onSent(text: string): void; onCancel(): void }) {
  const { send, connected, toast, state, session } = useDash();
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.focus(), []);
  const submit = (e: Event) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    if (send({ type: 'send', target: { students: [student.id] }, cmd: { type: 'cmd.hand.reply', payload: { text: t } } })) {
      addSent(session.room, { what: '답장', to: `${seatText(student.seat)}번 · ${student.name}`, text: t });
      toast(`${student.name} 학생에게 답장을 보냈습니다.`);
      onSent(t);
    }
  };
  return (
    <form class="reply-form" onSubmit={submit}>
      <textarea
        value={text}
        maxLength={500}
        rows={2}
        placeholder={state.course.language === 'vi' ? '짧은 답장 (학생은 베트남어로 읽습니다)' : '짧은 답장'}
        aria-label={`${student.name} 학생에게 보낼 답장`}
        onInput={(e) => setText(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit(e);
          if (e.key === 'Escape') onCancel();
        }}
        ref={box}
      />
      <div class="form-row">
        <button type="submit" class="btn primary" disabled={!connected || text.trim() === ''}>보내기</button>
        <button type="button" class="btn" onClick={onCancel}>취소</button>
        {!student.online && <span class="warn-text">오프라인이라 받지 못할 수 있습니다</span>}
      </div>
    </form>
  );
}

/** The last hand reply any instructor sent this student (state.students[].lastReply). */
export function LastReply({ text }: { text: string | null }) {
  if (!text) return null;
  return <p class="replied"><span class="replied-label">마지막 답장</span>{text}</p>;
}

function HandItem({ s }: { s: Student }) {
  const { index, send, connected, toast, openCode, openStudent } = useDash();
  const hand = s.hand!;
  const [replying, setReplying] = useState(false);
  const [resolving, setResolving] = useState(false);

  useEffect(() => {
    if (!resolving) return;
    // The state push removes the hand; if it does not come, let the instructor try again.
    const t = setTimeout(() => setResolving(false), 5000);
    return () => clearTimeout(t);
  }, [resolving]);

  const resolve = () => {
    if (send({ type: 'hand.resolve', studentId: s.id })) {
      setResolving(true);
      toast(`${s.name} 학생의 손들기를 해결로 바꿨습니다.`);
    }
  };

  const task = taskName(index, hand.taskId ?? s.currentTask);
  return (
    <li class="hand-item">
      <div class="hand-top">
        <Seat seat={s.seat} size="lg" />
        <div class="hand-who">
          <div class="hand-name">
            <button type="button" class="name" onClick={() => openStudent(s.id)}>{s.name}</button>
            {!s.online && <span class="tag tag-off">오프라인</span>}
          </div>
          <div class="muted ellipsis" title={task}>{task || '과제 정보 없음'}</div>
        </div>
        <div class="hand-wait" title="기다린 시간">
          <WaitTime since={hand.raisedAt} />
        </div>
      </div>
      {hand.text ? <p class="question">{hand.text}</p> : <p class="question none">질문 없이 손을 들었습니다.</p>}
      <LastReply text={s.lastReply} />
      {replying
        ? <ReplyForm student={s} onSent={() => setReplying(false)} onCancel={() => setReplying(false)} />
        : (
          <div class="actions">
            <button type="button" class="btn" disabled={!connected} onClick={() => setReplying(true)}>답장</button>
            <button type="button" class="btn" onClick={() => openCode(s.id)}>코드 보기</button>
            <button type="button" class="btn primary" disabled={!connected || resolving} onClick={resolve}>
              {resolving ? '처리 중…' : '해결'}
            </button>
          </div>
        )}
    </li>
  );
}

export function HandQueue() {
  const { state } = useDash();
  const queue = handQueue(state.students);
  return (
    <section class="panel hands" aria-labelledby="hands-title">
      <div class="panel-head">
        <h2 id="hands-title">손들기 대기열</h2>
        <span class={queue.length ? 'count count-hot' : 'count'}>{queue.length}</span>
      </div>
      {queue.length === 0
        ? <Empty>손든 학생이 없습니다.</Empty>
        : <ol class="hand-list">{queue.map((s) => <HandItem key={`${s.id}:${s.hand!.raisedAt}`} s={s} />)}</ol>}
    </section>
  );
}
