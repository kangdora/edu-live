// 코드 보기 (DESIGN 16-3, 17): the student's latest snapshot, read-only, with a preview in a sandboxed iframe.
// Code is rendered as text; the student's HTML only ever runs inside <iframe sandbox="allow-scripts" srcdoc>.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { CodeSnapshot } from '../types.ts';
import { useDash } from '../ctx.ts';
import { fetchCode, errorText } from '../api.ts';
import { buildPreview, htmlTitle, pickEntry } from '../preview.ts';
import { taskName, timeOf } from '../model.ts';
import { agoText, clockText, seatText, snapshotReasonLabel } from '../format.ts';
import { serverNow } from '../clock.ts';
import { cls } from './common.tsx';

type Load = { kind: 'loading' } | { kind: 'none' } | { kind: 'error'; text: string } | { kind: 'ok'; snap: CodeSnapshot };

export function CodeViewer({ studentId, onClose }: { studentId: string; onClose(): void }) {
  const { session, state, index, send, connected, toast } = useDash();
  const student = state.students.find((s) => s.id === studentId);
  const dialog = useRef<HTMLDialogElement>(null);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [file, setFile] = useState<string | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [requested, setRequested] = useState(false);
  const seq = useRef(0);

  const reload = async () => {
    const mine = ++seq.current;
    setLoad({ kind: 'loading' });
    try {
      const snap = await fetchCode(session, studentId);
      if (mine !== seq.current) return;
      setLoad(snap ? { kind: 'ok', snap } : { kind: 'none' });
      if (snap) {
        setFile((f) => (f && snap.files.some((x) => x.path === f) ? f : pickEntry(snap.files)?.path ?? snap.files[0]?.path ?? null));
        setPreviewKey((k) => k + 1);
      }
    } catch (e) {
      if (mine === seq.current) setLoad({ kind: 'error', text: errorText(e) });
    }
  };

  useEffect(() => {
    dialog.current?.showModal();
    void reload();
    return () => { seq.current++; };
  }, [studentId]);

  useEffect(() => {
    if (!requested) return;
    // The extension answers cmd.snapshot.request with a snapshot.code event; give it a moment, then fetch again.
    const t = setTimeout(() => { setRequested(false); void reload(); }, 3000);
    return () => clearTimeout(t);
  }, [requested]);

  const snap = load.kind === 'ok' ? load.snap : null;
  const entry = snap ? pickEntry(snap.files) : undefined;
  const preview = useMemo(() => (snap && entry ? buildPreview(snap.files, entry) : null), [snap, entry]);
  const title = entry ? htmlTitle(entry.content) : null;
  const shown = snap?.files.find((f) => f.path === file) ?? null;
  const requestTask = student?.currentTask ?? snap?.taskId ?? null;

  const requestSnapshot = () => {
    if (!requestTask) return;
    if (send({ type: 'send', target: { students: [studentId] }, cmd: { type: 'cmd.snapshot.request', payload: { taskId: requestTask } } })) {
      toast('학생에게 최신 코드를 요청했습니다. 잠시 뒤에 다시 불러옵니다.');
      setRequested(true);
    }
  };

  const who = student ? `${seatText(student.seat)}번 · ${student.name}` : studentId;
  return (
    <dialog ref={dialog} class="modal code-modal" onClose={onClose} aria-labelledby="code-title">
      <div class="modal-head">
        <div>
          <h2 id="code-title">{who} 학생의 코드</h2>
          {snap && (
            <p class="muted">
              {taskName(index, snap.taskId) || '과제 정보 없음'} · {clockText(snap.at)}
              {Number.isFinite(timeOf(snap.at)) && ` (${agoText(serverNow() - timeOf(snap.at))})`}
              {snap.reason && ` · ${snapshotReasonLabel(snap.reason)} 올라온 코드`}
            </p>
          )}
        </div>
        <div class="modal-actions">
          <button type="button" class="btn" disabled={!connected || !requestTask || requested || !student?.online} onClick={requestSnapshot}
            title={student?.online ? '학생 확장에 지금 코드를 보내 달라고 요청합니다' : '오프라인 학생에게는 요청할 수 없습니다'}>
            {requested ? '요청함…' : '최신 코드 요청'}
          </button>
          <button type="button" class="btn" onClick={() => void reload()}>다시 불러오기</button>
          <button type="button" class="btn" onClick={() => dialog.current?.close()} autoFocus>닫기</button>
        </div>
      </div>

      {load.kind === 'loading' && <p class="empty">코드를 불러오는 중…</p>}
      {load.kind === 'error' && <p class="empty error-text">{load.text}</p>}
      {load.kind === 'none' && (
        <p class="empty">
          아직 올라온 코드가 없습니다. 학생이 채점하거나 손을 들면 코드가 올라옵니다.
          {student?.online && ' 위의 "최신 코드 요청"으로 지금 받아 볼 수도 있습니다.'}
        </p>
      )}
      {snap && snap.files.length === 0 && <p class="empty">스냅샷에 파일이 없습니다.</p>}
      {snap && snap.files.length > 0 && (
        <div class="code-body">
          <section class="code-pane" aria-label="코드 (읽기 전용)">
            <div class="file-tabs" role="tablist">
              {snap.files.map((f) => (
                <button key={f.path} type="button" role="tab" aria-selected={f.path === file} class={cls('file-tab', f.path === file && 'on')} onClick={() => setFile(f.path)}>
                  {f.path}
                </button>
              ))}
            </div>
            {shown && (
              <pre class="code" tabIndex={0} aria-label={`${shown.path} (읽기 전용)`}><code>
                {shown.content.replace(/\r\n?/g, '\n').split('\n').map((line, i) => <span key={i} class="code-line">{line}</span>)}
              </code></pre>
            )}
          </section>
          <section class="preview-pane" aria-label="결과 미리보기">
            <div class="preview-bar">
              <span class="tab-title" title="문서의 <title>">{title === null ? '(title 없음)' : title || '(빈 title)'}</span>
              <button type="button" class="btn small" onClick={() => setPreviewKey((k) => k + 1)}>다시 그리기</button>
            </div>
            {preview
              ? <iframe key={previewKey} class="preview" title="학생 결과 미리보기" sandbox="allow-scripts" referrerpolicy="no-referrer" srcdoc={preview.html} />
              : <p class="empty">HTML 파일이 없어 미리보기를 그릴 수 없습니다.</p>}
            {preview && preview.missing.length > 0 && (
              <p class="muted small-text">스냅샷에 없는 파일: {preview.missing.join(', ')} (그림 같은 파일은 미리보기에 안 보일 수 있습니다)</p>
            )}
          </section>
        </div>
      )}
    </dialog>
  );
}
