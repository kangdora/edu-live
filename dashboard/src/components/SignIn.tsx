// First screen when there is no token: the owner recovers with the recovery code, a co-instructor joins with the
// invite code (DESIGN 15.2). Opening the dashboard from the extension skips this (#room=…&token=…).
import { useState } from 'preact/hooks';
import { errorText, joinAsInstructor, recoverOwner } from '../api.ts';
import { normalizeRoomCode, type Session } from '../session.ts';
import { cls } from './common.tsx';

type Mode = 'recover' | 'invite';

const ROOM_CODE = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{6}$/;

export function SignIn({ notice, onSignedIn }: { notice: string | null; onSignedIn(s: Session): void }) {
  const [mode, setMode] = useState<Mode>('recover');
  const [room, setRoom] = useState('');
  const [recovery, setRecovery] = useState('');
  const [invite, setInvite] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const code = normalizeRoomCode(room);
  const roomOk = ROOM_CODE.test(code);
  const ready = roomOk && (mode === 'recover' ? recovery.trim() !== '' : invite.trim() !== '' && name.trim() !== '');

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const token = mode === 'recover'
        ? await recoverOwner(code, recovery.trim())
        : await joinAsInstructor(code, invite.trim(), name.trim());
      onSignedIn({ room: code, token });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main class="signin">
      <form class="signin-card" onSubmit={submit}>
        <h1>edu-live 강사 대시보드</h1>
        <p class="muted">확장에서 방을 만들면 대시보드가 바로 열립니다. 이 화면은 그 창을 닫았거나 다른 노트북에서 들어올 때 씁니다.</p>
        {notice && <p class="banner banner-warn" role="alert">{notice}</p>}

        <div class="segmented wide" role="tablist" aria-label="들어오는 방법">
          <button type="button" role="tab" aria-selected={mode === 'recover'} class={cls(mode === 'recover' && 'on')} onClick={() => { setMode('recover'); setError(null); }}>
            방을 만든 강사 (복구 코드)
          </button>
          <button type="button" role="tab" aria-selected={mode === 'invite'} class={cls(mode === 'invite' && 'on')} onClick={() => { setMode('invite'); setError(null); }}>
            공동 강사 (초대 코드)
          </button>
        </div>

        <label class="field">
          <span>방 코드</span>
          <input value={room} onInput={(e) => setRoom(e.currentTarget.value)} maxLength={8} autoComplete="off" autoCapitalize="characters"
            spellcheck={false} placeholder="K7PQ2M" class="code-input" aria-invalid={room !== '' && !roomOk} required />
        </label>
        {room !== '' && !roomOk && <p class="field-hint error-text">방 코드는 6자입니다 (0, O, 1, I, L은 쓰지 않습니다).</p>}

        {mode === 'recover'
          ? (
            <label class="field">
              <span>복구 코드</span>
              <input value={recovery} onInput={(e) => setRecovery(e.currentTarget.value)} autoComplete="off" spellcheck={false} required />
              <span class="field-hint">방을 만들 때 한 번 보여 준 코드입니다. 새 방장 토큰을 받습니다.</span>
            </label>
          )
          : (
            <>
              <label class="field">
                <span>초대 코드</span>
                <input value={invite} onInput={(e) => setInvite(e.currentTarget.value)} autoComplete="off" spellcheck={false} required />
              </label>
              <label class="field">
                <span>내 이름</span>
                <input value={name} onInput={(e) => setName(e.currentTarget.value)} maxLength={40} autoComplete="name" required />
              </label>
            </>
          )}

        {error && <p class="banner banner-error" role="alert">{error}</p>}
        <button type="submit" class="btn primary block" disabled={!ready || busy}>{busy ? '들어가는 중…' : '들어가기'}</button>
        <p class="muted small-text">토큰은 이 브라우저 탭에만 저장되고, 탭을 닫으면 지워집니다.</p>
      </form>
    </main>
  );
}
