// What this dashboard tab has sent to students (announcements, hints, unlocks, follow-me, replies). The state the
// server pushes does not include sent commands, so we keep our own short list in sessionStorage.
import { useEffect, useState } from 'preact/hooks';

export interface SentItem {
  at: number;
  /** 공지, 힌트, 해금, 따라오기, 답장 */
  what: string;
  /** "모두" or "3번 · An" */
  to: string;
  text: string;
}

const MAX = 30;
const listeners = new Set<() => void>();

function key(room: string): string {
  return `eduLive.dashboard.sent.${room}`;
}

export function readSent(room: string): SentItem[] {
  try {
    const raw = sessionStorage.getItem(key(room));
    const list = raw ? (JSON.parse(raw) as SentItem[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function addSent(room: string, item: Omit<SentItem, 'at'>): void {
  const list = [{ ...item, at: Date.now() }, ...readSent(room)].slice(0, MAX);
  try {
    sessionStorage.setItem(key(room), JSON.stringify(list));
  } catch {
    // ignore
  }
  for (const l of listeners) l();
}

export function useSent(room: string): SentItem[] {
  const [list, setList] = useState(() => readSent(room));
  useEffect(() => {
    const l = () => setList(readSent(room));
    listeners.add(l);
    return () => { listeners.delete(l); };
  }, [room]);
  return list;
}
