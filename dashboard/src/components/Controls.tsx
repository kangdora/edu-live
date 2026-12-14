// 수업 제어 (DESIGN 16-4): announcement, hint to one student, unlock hint levels, follow-me.
import { useState } from 'preact/hooks';
import type { Student } from '../types.ts';
import { useDash } from '../ctx.ts';
import { errorText, newInviteCode } from '../api.ts';
import { addSent, useSent } from '../sentlog.ts';
import { clockText, seatText } from '../format.ts';
import { taskName } from '../model.ts';
import { LevelPicker, StudentSelect, TaskSelect } from './common.tsx';

function studentLabel(s: Student): string {
  return `${seatText(s.seat)}번 · ${s.name}`;
}

function practiceOrEmpty(index: ReturnType<typeof useDash>['index'], taskId: string | null): string {
  return taskId && index.byId.get(taskId)?.practice ? taskId : '';
}

export function AnnounceForm() {
  const { send, connected, toast, session } = useDash();
  const [text, setText] = useState('');
  const submit = (e: Event) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    if (send({ type: 'send', target: { all: true }, cmd: { type: 'cmd.announce', payload: { text: t } } })) {
      addSent(session.room, { what: '공지', to: '모두', text: t });
      toast('모든 학생에게 공지를 보냈습니다.');
      setText('');
    }
  };
  return (
    <form class="card" onSubmit={submit}>
      <h3>공지 (모두에게)</h3>
      <p class="muted">학생 패널 맨 위에 뜹니다. 학생들은 베트남어로 읽으니 짧고 쉬운 문장으로 쓰세요.</p>
      <textarea value={text} rows={3} maxLength={500} aria-label="공지 내용" placeholder="예: 10분 쉬고 3번 과제부터 합니다."
        onInput={(e) => setText(e.currentTarget.value)} />
      <div class="form-row">
        <button type="submit" class="btn primary" disabled={!connected || !text.trim()}>모두에게 보내기</button>
      </div>
    </form>
  );
}

export function HintForm({ student }: { student?: Student }) {
  const { state, index, send, connected, toast, session } = useDash();
  const [studentId, setStudentId] = useState(student?.id ?? '');
  const target = student ?? state.students.find((s) => s.id === studentId);
  const [taskId, setTaskId] = useState(() => practiceOrEmpty(index, target?.currentTask ?? null));
  const [text, setText] = useState('');

  const pickStudent = (id: string) => {
    setStudentId(id);
    setTaskId(practiceOrEmpty(index, state.students.find((s) => s.id === id)?.currentTask ?? null));
  };

  const submit = (e: Event) => {
    e.preventDefault();
    const t = text.trim();
    if (!t || !target) return;
    const payload = taskId ? { taskId, text: t } : { text: t };
    if (send({ type: 'send', target: { students: [target.id] }, cmd: { type: 'cmd.hint.push', payload } })) {
      addSent(session.room, { what: '힌트', to: studentLabel(target), text: taskId ? `[${taskName(index, taskId)}] ${t}` : t });
      toast(`${target.name} 학생에게 힌트를 보냈습니다.`);
      setText('');
    }
  };
  const idp = student ? `hint-${student.id}` : 'hint-any';
  return (
    <form class="card" onSubmit={submit}>
      <h3>힌트 보내기{student ? '' : ' (한 학생)'}</h3>
      {!student && (
        <label class="field">
          <span>학생</span>
          <StudentSelect value={studentId} onChange={pickStudent} />
        </label>
      )}
      <label class="field" for={`${idp}-task`}>
        <span>과제</span>
        <TaskSelect id={`${idp}-task`} value={taskId} onChange={setTaskId} filter={(i) => i.practice} noneLabel="과제를 정하지 않음" />
      </label>
      <textarea value={text} rows={3} maxLength={1000} aria-label="힌트 내용" placeholder="학생에게 보낼 힌트"
        onInput={(e) => setText(e.currentTarget.value)} />
      <div class="form-row">
        <button type="submit" class="btn primary" disabled={!connected || !target || !text.trim()}>힌트 보내기</button>
        {target && !target.online && <span class="warn-text">오프라인이라 받지 못할 수 있습니다</span>}
      </div>
    </form>
  );
}

export function UnlockForm({ student }: { student?: Student }) {
  const { state, index, send, connected, toast, session } = useDash();
  const [who, setWho] = useState(student?.id ?? '*');
  const target = student ?? (who === '*' ? undefined : state.students.find((s) => s.id === who));
  const [taskId, setTaskId] = useState(() => (student ? practiceOrEmpty(index, student.currentTask) || '*' : '*'));
  const [level, setLevel] = useState(1);

  const all = !student && who === '*';
  const submit = (e: Event) => {
    e.preventDefault();
    const levels = [1, 2, 3].slice(0, level);
    if (!all && !target) return;
    const ok = send({
      type: 'send',
      target: all ? { all: true } : { students: [target!.id] },
      cmd: { type: 'cmd.unlock', payload: { taskId, levels } },
    });
    if (ok) {
      const to = all ? '모두' : studentLabel(target!);
      const what = `${taskId === '*' ? '모든 과제' : taskName(index, taskId)}: 힌트 ${level}단계까지`;
      addSent(session.room, { what: '해금', to, text: what });
      toast(`${all ? '모든 학생' : `${target!.name} 학생`}에게 ${what} 풀었습니다.`);
    }
  };
  const idp = student ? `unlock-${student.id}` : 'unlock-any';
  return (
    <form class="card" onSubmit={submit}>
      <h3>힌트 단계 풀기</h3>
      <p class="muted">채점 횟수 조건 없이 그 단계까지 바로 볼 수 있게 합니다.</p>
      {!student && (
        <label class="field">
          <span>대상</span>
          <StudentSelect value={who} onChange={setWho} allLabel="모든 학생" />
        </label>
      )}
      <label class="field" for={`${idp}-task`}>
        <span>과제</span>
        <TaskSelect id={`${idp}-task`} value={taskId} onChange={setTaskId} filter={(i) => i.practice} allLabel="모든 과제" />
      </label>
      <LevelPicker value={level} onChange={setLevel} name={`${idp}-level`} />
      <div class="form-row">
        <button type="submit" class="btn primary" disabled={!connected || (!all && !target)}>풀기</button>
      </div>
    </form>
  );
}

function FollowForm() {
  const { state, index, send, connected, toast, session } = useDash();
  const [taskId, setTaskId] = useState('');
  const submit = (e: Event) => {
    e.preventDefault();
    if (!taskId) return;
    const name = taskName(index, taskId);
    if (!confirm(`모든 학생의 화면에서 "${name}"을(를) 엽니다. 보낼까요?`)) return;
    if (send({ type: 'send', target: { all: true }, cmd: { type: 'cmd.follow', payload: { taskId } } })) {
      addSent(session.room, { what: '따라오기', to: '모두', text: name });
      toast(`모든 학생에게 "${name}"을(를) 열게 했습니다.`);
    }
  };
  const online = state.students.filter((s) => s.online).length;
  return (
    <form class="card" onSubmit={submit}>
      <h3>따라오기 (follow-me)</h3>
      <p class="muted">모든 학생의 VS Code에서 고른 항목을 엽니다. 지금 접속한 학생 {online}명.</p>
      <label class="field" for="follow-task">
        <span>항목</span>
        <TaskSelect id="follow-task" value={taskId} onChange={setTaskId} noneLabel="항목을 고르세요" />
      </label>
      <div class="form-row">
        <button type="submit" class="btn primary" disabled={!connected || !taskId}>모두 이 항목으로</button>
      </div>
    </form>
  );
}

function InviteCard() {
  const { session, toast } = useDash();
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const make = async () => {
    if (!confirm('새 초대 코드를 만들면 이전 초대 코드는 더 쓸 수 없습니다. 만들까요?')) return;
    setBusy(true);
    try {
      setCode(await newInviteCode(session));
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="card">
      <h3>공동 강사 초대</h3>
      <p class="muted">공동 강사는 대시보드 첫 화면에서 방 코드, 초대 코드, 이름을 넣고 들어옵니다.</p>
      {code && <p class="invite-code">초대 코드 <strong>{code}</strong></p>}
      <div class="form-row">
        <button type="button" class="btn" disabled={busy} onClick={() => void make()}>{busy ? '만드는 중…' : '새 초대 코드 만들기'}</button>
      </div>
    </div>
  );
}

function SentLog() {
  const { session } = useDash();
  const list = useSent(session.room);
  return (
    <div class="card sent-card">
      <h3>이 화면에서 보낸 것</h3>
      {list.length === 0
        ? <p class="muted">아직 보낸 것이 없습니다.</p>
        : (
          <ul class="sent-list">
            {list.map((s, i) => (
              <li key={i}>
                <span class="sent-meta">{clockText(new Date(s.at).toISOString())} · {s.what} → {s.to}</span>
                <span class="sent-text">{s.text}</span>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

export function Controls() {
  const { role } = useDash();
  return (
    <div class="page">
      <div class="card-grid">
        <AnnounceForm />
        <HintForm />
        <UnlockForm />
        <FollowForm />
        {role === 'owner' && <InviteCard />}
        <SentLog />
      </div>
    </div>
  );
}
