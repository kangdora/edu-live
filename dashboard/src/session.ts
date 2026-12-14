// Where the instructor token lives: this tab's sessionStorage only (DESIGN 15.2). The extension opens the dashboard
// at /dashboard/#room=CODE&token=TOKEN; the fragment never reaches the server, and we remove it as soon as we read it.

export interface Session {
  room: string;
  token: string;
}

const KEY = 'eduLive.dashboard.session';

/** Room codes are 6 characters from 23456789ABCDEFGHJKMNPQRSTUVWXYZ; accept lower case, spaces and dashes. */
export function normalizeRoomCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, '');
}

export interface HashParams {
  room: string | null;
  token: string | null;
  /** optional tab to open, e.g. #room=…&token=…&tab=ai */
  tab: string | null;
}

export function parseHash(hash: string): HashParams {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  const room = params.get('room');
  const token = params.get('token');
  return {
    room: room ? normalizeRoomCode(room) : null,
    token: token && token.trim() !== '' ? token.trim() : null,
    tab: params.get('tab'),
  };
}

export function readSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Session>;
    return typeof s.room === 'string' && typeof s.token === 'string' && s.room && s.token ? { room: s.room, token: s.token } : null;
  } catch {
    return null;
  }
}

export function saveSession(s: Session): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // Storage disabled: the session still works until the tab is closed or reloaded.
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // ignore
  }
}

/**
 * Reads #room=…&token=… if present, stores it, and rewrites the URL without the token (keeping only a tab name).
 * Runs before the first render.
 */
export function takeSessionFromHash(): Session | null {
  const hash = location.hash;
  if (!/(^#|&)(room|token)=/.test(hash)) return null;
  const { room, token, tab } = parseHash(hash);
  history.replaceState(history.state, '', location.pathname + location.search + (tab ? `#${tab}` : ''));
  if (!room || !token) return null;
  const s = { room, token };
  saveSession(s);
  return s;
}
