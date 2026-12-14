// REST calls the dashboard makes (protocol 1). Same origin as the page; the token goes in the Authorization header,
// never in the URL.
import type { CodeSnapshot, SnapshotFile } from './types.ts';
import type { Session } from './session.ts';

export class ApiError extends Error {
  readonly status: number;
  readonly reason: string;

  constructor(status: number, reason: string, detail?: string) {
    super(detail ? `${reason}: ${detail}` : reason);
    this.status = status;
    this.reason = reason;
  }
}

const BASE = '/api/v1';

function roomPath(code: string): string {
  return `${BASE}/rooms/${encodeURIComponent(code)}`;
}

async function call(path: string, init: { method?: string; token?: string; body?: unknown; accept?: string } = {}): Promise<Response> {
  const headers: Record<string, string> = { Accept: init.accept ?? 'application/json' };
  if (init.token) headers.Authorization = `Bearer ${init.token}`;
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  let res: Response;
  try {
    res = await fetch(path, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: 'no-store',
      credentials: 'omit',
    });
  } catch {
    throw new ApiError(0, 'network');
  }
  if (!res.ok) {
    let reason = `http_${res.status}`;
    let detail: string | undefined;
    try {
      const body = (await res.json()) as { reason?: unknown; detail?: unknown };
      if (typeof body.reason === 'string') reason = body.reason;
      if (typeof body.detail === 'string') detail = body.detail;
    } catch {
      // not JSON
    }
    throw new ApiError(res.status, reason, detail);
  }
  return res;
}

async function json<T>(res: Response): Promise<T> {
  try {
    return (await res.json()) as T;
  } catch {
    throw new ApiError(res.status, 'bad_response');
  }
}

/** POST /rooms/{code}/recover → a new owner token. */
export async function recoverOwner(code: string, recoveryCode: string): Promise<string> {
  const body = await json<{ ownerToken?: unknown }>(await call(`${roomPath(code)}/recover`, { method: 'POST', body: { recoveryCode } }));
  if (typeof body.ownerToken !== 'string' || !body.ownerToken) throw new ApiError(200, 'bad_response');
  return body.ownerToken;
}

/** POST /rooms/{code}/instructors → a co-instructor token. */
export async function joinAsInstructor(code: string, inviteCode: string, name: string): Promise<string> {
  const body = await json<{ token?: unknown }>(await call(`${roomPath(code)}/instructors`, { method: 'POST', body: { inviteCode, name } }));
  if (typeof body.token !== 'string' || !body.token) throw new ApiError(200, 'bad_response');
  return body.token;
}

/** GET /rooms/{code}/students/{id}/code → the latest snapshot, or null when there is none yet (404). */
export async function fetchCode(session: Session, studentId: string): Promise<CodeSnapshot | null> {
  let res: Response;
  try {
    res = await call(`${roomPath(session.room)}/students/${encodeURIComponent(studentId)}/code`, { token: session.token });
  } catch (e) {
    if (e instanceof ApiError && e.status === 404 && e.reason !== 'room_not_found') return null;
    throw e;
  }
  const body = await json<Partial<CodeSnapshot>>(res);
  const files: SnapshotFile[] = Array.isArray(body.files)
    ? body.files.filter((f): f is SnapshotFile => !!f && typeof f.path === 'string' && typeof f.content === 'string')
    : [];
  return {
    taskId: typeof body.taskId === 'string' ? body.taskId : '',
    files,
    reason: typeof body.reason === 'string' ? body.reason : '',
    at: typeof body.at === 'string' ? body.at : '',
  };
}

/** GET /rooms/{code}/signals.csv, saved as a file through a temporary object URL. */
export async function downloadSignals(session: Session): Promise<string> {
  const res = await call(`${roomPath(session.room)}/signals.csv`, { token: session.token, accept: 'text/csv' });
  const blob = await res.blob();
  const fromHeader = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(res.headers.get('Content-Disposition') ?? '')?.[1];
  const d = new Date();
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  let filename = `edu-live-signals-${session.room}-${date}.csv`;
  if (fromHeader) {
    try {
      filename = decodeURIComponent(fromHeader).replace(/[\\/:*?"<>|]/g, '_');
    } catch {
      // keep the default name
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return filename;
}

/** POST /rooms/{code}/invite (owner) → a new co-instructor invite code; the old one stops working. */
export async function newInviteCode(session: Session): Promise<string> {
  const body = await json<{ instructorInviteCode?: unknown }>(await call(`${roomPath(session.room)}/invite`, { method: 'POST', token: session.token }));
  if (typeof body.instructorInviteCode !== 'string') throw new ApiError(200, 'bad_response');
  return body.instructorInviteCode;
}

/** POST /rooms/{code}/close (owner) → 204. */
export async function closeRoom(session: Session): Promise<void> {
  await call(`${roomPath(session.room)}/close`, { method: 'POST', token: session.token });
}

/** A Korean sentence for an error from any of the calls above. */
export function errorText(e: unknown): string {
  if (!(e instanceof ApiError)) return '알 수 없는 오류가 났습니다.';
  switch (e.reason) {
    case 'network': return '서버에 연결할 수 없습니다. 네트워크와 서버 주소를 확인하세요.';
    case 'room_not_found': return '방을 찾을 수 없습니다. 방 코드를 확인하세요.';
    case 'room_closed': return '이미 닫힌 방입니다.';
    case 'rate': return '요청이 너무 많습니다. 잠시 뒤에 다시 해 보세요.';
    case 'bad_response': return '서버 응답을 읽을 수 없습니다.';
    case 'recovery': return '복구 코드가 맞지 않습니다.';
    case 'invite': return '초대 코드가 맞지 않습니다. 방장이 새 코드를 만들었다면 새 코드로 들어오세요.';
    case 'unauthorized': return '토큰이 만료되었거나 방이 닫혔습니다. 다시 들어와 주세요.';
    case 'forbidden': return '이 작업을 할 권한이 없습니다. (방장만 할 수 있는 작업이거나 다른 방입니다)';
  }
  if (e.status === 401) return '코드나 토큰이 맞지 않습니다.';
  if (e.status === 403) return '이 작업을 할 권한이 없습니다. (방장만 할 수 있는 작업일 수 있습니다)';
  if (e.status === 404) return '찾을 수 없습니다.';
  return `요청이 실패했습니다. (${e.status} ${e.reason})`;
}
