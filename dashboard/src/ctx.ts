import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { ClassState, InstructorMessage, Role } from './types.ts';
import type { CourseIndex } from './model.ts';
import type { Session } from './session.ts';

export type ToastKind = 'ok' | 'error';

export interface Dash {
  session: Session;
  role: Role | null;
  state: ClassState;
  index: CourseIndex;
  /** authenticated and the socket is open */
  connected: boolean;
  /** false (and a toast) when not connected */
  send(msg: Exclude<InstructorMessage, { type: 'auth' }>): boolean;
  toast(text: string, kind?: ToastKind): void;
  openStudent(id: string): void;
  openCode(id: string): void;
}

export const DashContext = createContext<Dash | null>(null);

export function useDash(): Dash {
  const d = useContext(DashContext);
  if (!d) throw new Error('DashContext missing');
  return d;
}
