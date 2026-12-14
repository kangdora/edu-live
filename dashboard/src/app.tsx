import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { ClassState, InstructorMessage, Role } from './types.ts';
import { Connection, type ConnStatus } from './connection.ts';
import { DashContext, type Dash, type ToastKind } from './ctx.ts';
import { clearSession, saveSession, takeSessionFromHash, type Session } from './session.ts';
import { closeRoom, errorText } from './api.ts';
import { handQueue, indexCourse, isStuck } from './model.ts';
import { ROLE_LABEL } from './format.ts';
import { useNow } from './ticker.ts';
import { syncClock } from './clock.ts';
import { cls } from './components/common.tsx';
import { SignIn } from './components/SignIn.tsx';
import { Board, Legend, type BoardOrder } from './components/Board.tsx';
import { HandQueue } from './components/HandQueue.tsx';
import { Reactions, Signals } from './components/Signals.tsx';
import { Controls } from './components/Controls.tsx';
import { AiPanel } from './components/AiPanel.tsx';
import { StudentPanel } from './components/StudentPanel.tsx';
import { CodeViewer } from './components/CodeViewer.tsx';

export function App({ initial }: { initial: Session | null }) {
  const [session, setSession] = useState(initial);
  const [notice, setNotice] = useState<string | null>(null);
  // A sign-in link (#room=…&token=…) opened in a tab that already shows the dashboard arrives as a hash change,
  // not a page load: take it the same way (store it, strip the token from the URL) and switch to that room.
  useEffect(() => {
    const on = () => {
      const s = takeSessionFromHash();
      if (s) {
        setNotice(null);
        setSession(s);
      }
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  if (!session) {
    return <SignIn notice={notice} onSignedIn={(s) => { saveSession(s); setNotice(null); setSession(s); }} />;
  }
  return (
    <Dashboard
      key={session.token}
      session={session}
      onLeave={(message) => { clearSession(); setNotice(message); setSession(null); }}
    />
  );
}

// ---- tabs (kept in location.hash so a reload stays on the same tab) ----

const TABS = [
  { id: 'board', label: '현황' },
  { id: 'control', label: '수업 제어' },
  { id: 'ai', label: 'AI' },
  { id: 'signals', label: '과제 신호' },
] as const;
type TabId = (typeof TABS)[number]['id'];

function tabFromHash(): TabId {
  const h = location.hash.replace(/^#/, '');
  return TABS.find((t) => t.id === h)?.id ?? 'board';
}

function useTab(): [TabId, (t: TabId) => void] {
  const [tab, setTab] = useState<TabId>(tabFromHash);
  useEffect(() => {
    const on = () => setTab(tabFromHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return [tab, (t) => {
    history.replaceState(history.state, '', `${location.pathname}${location.search}#${t}`);
    setTab(t);
  }];
}

// ---- toasts ----

interface Toast {
  id: number;
  text: string;
  kind: ToastKind;
}

function Toasts({ list, dismiss }: { list: Toast[]; dismiss(id: number): void }) {
  return (
    <div class="toasts" role="status" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} class={cls('toast', t.kind === 'error' && 'toast-error')}>
          <span>{t.text}</span>
          <button type="button" class="toast-x" aria-label="알림 닫기" onClick={() => dismiss(t.id)}>×</button>
        </div>
      ))}
    </div>
  );
}

// ---- connection status ----

function ConnPill({ status, onRetry }: { status: ConnStatus; onRetry(): void }) {
  const now = useNow();
  switch (status.kind) {
    case 'open':
      return <span class="conn conn-ok"><span class="dot on" />연결됨</span>;
    case 'connecting':
      return <span class="conn conn-wait"><span class="dot wait" />연결 중…</span>;
    case 'waiting': {
      const s = Math.max(0, Math.ceil((status.retryAt - now) / 1000));
      return (
        <span class="conn conn-bad">
          <span class="dot off" />끊김 · {s}초 뒤 다시 연결
          <button type="button" class="link-btn light" onClick={onRetry}>지금 연결</button>
        </span>
      );
    }
    case 'stopped':
      return <span class="conn conn-bad"><span class="dot off" />연결 안 됨</span>;
  }
}

function rejectText(reason: string): string {
  switch (reason) {
    case 'room_closed': return '수업이 닫혔어요.';
    case 'room_not_found': return '방을 찾을 수 없습니다. 방 코드를 확인하세요.';
    case 'token': return '토큰이 만료되었거나 방이 닫혔습니다. 확장에서 대시보드를 다시 열거나, 복구 코드나 초대 코드로 들어오세요.';
    default: return `서버가 이 토큰을 받지 않았습니다 (${reason}). 복구 코드나 초대 코드로 다시 들어오세요.`;
  }
}

/** The server's English reasons for a refused instructor message, in Korean where we know them. */
function serverErrorText(reason: string): string {
  if (reason === 'text too long') return '글이 너무 길어서 서버가 보내지 않았습니다.';
  if (reason === 'target required') return '받을 학생이 없어서 보내지 않았습니다.';
  return `서버가 요청을 처리하지 못했습니다 (${reason || '이유 없음'}).`;
}

// ---- the dashboard ----

function Dashboard({ session: given, onLeave }: { session: Session; onLeave(message: string | null): void }) {
  const [status, setStatus] = useState<ConnStatus>({ kind: 'connecting' });
  const [role, setRole] = useState<Role | null>(null);
  // The token decides the room; auth.ok's code wins over the one typed in or passed in the URL fragment.
  const [room, setRoom] = useState(given.room);
  const session = useMemo(() => ({ room, token: given.token }), [room, given.token]);
  const [state, setState] = useState<ClassState | null>(null);
  const [tab, setTab] = useTab();
  const [order, setOrder] = useState<BoardOrder>('help');
  const [studentId, setStudentId] = useState<string | null>(null);
  const [codeFor, setCodeFor] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  /** room.closed arrived (or our own close succeeded): no reconnecting, the token is gone */
  const [ended, setEnded] = useState(false);
  const conn = useRef<Connection | null>(null);
  const toastSeq = useRef(0);
  const leave = useRef(onLeave);
  leave.current = onLeave;

  const dismiss = useCallback((id: number) => setToasts((l) => l.filter((t) => t.id !== id)), []);
  const toast = useCallback((text: string, kind: ToastKind = 'ok') => {
    const id = ++toastSeq.current;
    setToasts((l) => [...l.slice(-3), { id, text, kind }]);
    setTimeout(() => dismiss(id), kind === 'error' ? 8000 : 4000);
  }, [dismiss]);

  useEffect(() => {
    const c = new Connection(session.token, {
      status: setStatus,
      state: (s) => {
        syncClock(s.serverTime);
        setState(s);
      },
      authed: (r, code) => {
        setRole(r);
        if (code && code !== given.room) {
          setRoom(code);
          saveSession({ room: code, token: given.token });
        }
      },
      rejected: (reason) => leave.current(rejectText(reason)),
      roomClosed: () => {
        clearSession();
        setEnded(true);
      },
      other: (msg) => {
        if (msg.type === 'error') toast(serverErrorText(typeof msg.reason === 'string' ? msg.reason : ''), 'error');
      },
    });
    conn.current = c;
    c.start();
    return () => {
      conn.current = null;
      c.stop();
    };
  }, [given.token]);

  // A state that already says closed counts as room.closed: stop before the socket drops and we try to reconnect.
  useEffect(() => {
    if (state?.room.closed && !ended) {
      conn.current?.stop();
      clearSession();
      setEnded(true);
    }
  }, [state?.room.closed, ended]);

  const closed = ended || !!state?.room.closed;
  const connected = status.kind === 'open' && !closed;
  const send = useCallback((msg: Exclude<InstructorMessage, { type: 'auth' }>) => {
    if (conn.current?.send(msg)) return true;
    toast('서버와 연결되어 있지 않아 보내지 못했습니다.', 'error');
    return false;
  }, [toast]);

  const index = useMemo(() => indexCourse(state?.course ?? { title: '', language: '', lessons: [] }), [state?.course]);
  const closeStudent = useCallback(() => setStudentId(null), []);
  const closeCode = useCallback(() => setCodeFor(null), []);

  const hands = state ? handQueue(state.students).length : 0;
  const stuck = state ? state.students.filter(isStuck).length : 0;
  const online = state ? state.students.filter((s) => s.online).length : 0;

  useEffect(() => {
    const base = state ? `${state.room.title || state.room.code} · edu-live 대시보드` : 'edu-live 강사 대시보드';
    document.title = hands > 0 ? `(손 ${hands}) ${base}` : base;
  }, [hands, state?.room.title, state?.room.code]);

  const signOut = () => {
    if (ended || confirm('이 탭에서 나갈까요? 다시 들어오려면 확장에서 대시보드를 열거나 복구 코드·초대 코드가 필요합니다.')) onLeave(null);
  };

  const close = async () => {
    if (!state) return;
    const ok = confirm(`"${state.room.title}" 방(${state.room.code})을 닫을까요?\n\n닫으면 학생과 강사의 연결이 모두 끊기고 다시 열 수 없습니다. 수업 신호 CSV는 닫기 전에 내려받으세요.`);
    if (!ok) return;
    try {
      await closeRoom(session);
      // The server also sends room.closed and drops the socket; either way we end up here.
      conn.current?.stop();
      clearSession();
      setEnded(true);
    } catch (e) {
      toast(errorText(e), 'error');
    }
  };

  if (!state) {
    return (
      <div class="app">
        <header class="top">
          <div class="brand">edu-live <span>강사 대시보드</span></div>
          <div class="spacer" />
          {ended ? <span class="conn conn-bad"><span class="dot off" />수업 닫힘</span> : <ConnPill status={status} onRetry={() => conn.current?.retryNow()} />}
          <button type="button" class="link-btn light" onClick={() => onLeave(null)}>나가기</button>
        </header>
        <main class="loading">
          <p>{ended ? '수업이 닫혔어요.' : `방 ${session.room}의 수업 정보를 받는 중…`}</p>
        </main>
      </div>
    );
  }

  const dash: Dash = {
    session, role, state, index, connected, send, toast,
    openStudent: setStudentId,
    openCode: setCodeFor,
  };

  return (
    <DashContext.Provider value={dash}>
      <div class={cls('app', !connected && 'stale')}>
        <header class="top">
          <div class="brand">edu-live <span>강사 대시보드</span></div>
          <div class="room-info">
            <div class="room-title" title={state.room.title}>{state.room.title || '(제목 없음)'}</div>
            <div class="room-sub" title={`${state.course.title} · ${state.room.courseId} ${state.room.courseVersion}`}>
              {state.course.title} · {state.room.courseId} {state.room.courseVersion}
            </div>
          </div>
          <div class="room-code" title="학생이 입장할 때 넣는 방 코드">
            <span>방 코드</span>
            <strong>{state.room.code}</strong>
          </div>
          <div class="spacer" />
          {closed
            ? <span class="conn conn-bad"><span class="dot off" />수업 닫힘</span>
            : <ConnPill status={status} onRetry={() => conn.current?.retryNow()} />}
          {role && <span class="role">{ROLE_LABEL[role]}</span>}
          {role === 'owner' && !closed && <button type="button" class="link-btn light danger" onClick={() => void close()}>방 닫기</button>}
          <button type="button" class="link-btn light" onClick={signOut}>나가기</button>
        </header>

        <nav class="tabs" aria-label="화면">
          {TABS.map((t) => (
            <button key={t.id} type="button" class={cls('tab', tab === t.id && 'on')} aria-current={tab === t.id ? 'page' : undefined} onClick={() => setTab(t.id)}>
              {t.label}
              {t.id === 'board' && hands > 0 && <span class="tab-badge" title="손든 학생">손 {hands}</span>}
            </button>
          ))}
          <div class="spacer" />
          <div class="tab-stats" aria-label="요약">
            <span>접속 <strong>{online}</strong>/{state.students.length}명</span>
            <span class={cls(hands > 0 && 'hot')}>손 <strong>{hands}</strong></span>
            <span class={cls(stuck > 0 && 'bad')}>막힘 <strong>{stuck}</strong></span>
          </div>
        </nav>

        {closed && (
          <div class="banner banner-warn stale-banner closed-banner" role="alert">
            <strong>수업이 닫혔어요.</strong> 학생과 강사의 연결이 모두 끊겼고, 아래는 닫히기 직전의 상태입니다.
            <button type="button" class="btn small" onClick={() => onLeave(null)}>처음 화면으로</button>
          </div>
        )}
        {!closed && !connected && (
          <p class="banner banner-error stale-banner" role="alert">
            서버와 연결이 끊겼습니다. 화면의 정보가 최신이 아닐 수 있고, 다시 연결될 때까지 학생에게 보낼 수 없습니다.
          </p>
        )}

        <main class={cls('main', tab === 'board' && 'main-board')}>
          {tab === 'board' && (
            <div class="overview">
              <section class="panel board-panel" aria-labelledby="board-title">
                <div class="panel-head">
                  <h2 id="board-title">상황판</h2>
                  <div class="segmented small" role="radiogroup" aria-label="정렬">
                    <label class={cls(order === 'help' && 'on')}>
                      <input type="radio" name="order" checked={order === 'help'} onChange={() => setOrder('help')} />도움 필요한 순
                    </label>
                    <label class={cls(order === 'seat' && 'on')}>
                      <input type="radio" name="order" checked={order === 'seat'} onChange={() => setOrder('seat')} />좌석 순
                    </label>
                  </div>
                </div>
                <Legend />
                <Board order={order} />
              </section>
              <aside class="side">
                <HandQueue />
                <Reactions />
              </aside>
            </div>
          )}
          {tab === 'control' && <Controls />}
          {tab === 'ai' && <AiPanel />}
          {tab === 'signals' && <Signals />}
        </main>

        {studentId && <StudentPanel studentId={studentId} onClose={closeStudent} />}
        {codeFor && <CodeViewer key={codeFor} studentId={codeFor} onClose={closeCode} />}
        <Toasts list={toasts} dismiss={dismiss} />
      </div>
    </DashContext.Provider>
  );
}
