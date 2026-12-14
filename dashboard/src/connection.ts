// WebSocket /ws/instructor (protocol 2): the first message is { type: "auth", token }, then the server pushes the
// whole state. Reconnects with exponential backoff until the server rejects the token.
import type { ClassState, InstructorMessage, Role } from './types.ts';
import { normalizeState } from './model.ts';

export type ConnStatus =
  | { kind: 'connecting' }
  | { kind: 'open' }
  | { kind: 'waiting'; retryAt: number }
  | { kind: 'stopped' };

export interface ConnHandlers {
  status(s: ConnStatus): void;
  authed(role: Role, room: string): void;
  state(s: ClassState): void;
  /** The server refused the token (expired, room closed …). We stop reconnecting. */
  rejected(reason: string): void;
  /** { type: "room.closed" }: the owner closed the room or it timed out. Tokens are dead; we stop reconnecting. */
  roomClosed(): void;
  /** A message type the protocol does not define for instructors, e.g. an error report. */
  other?(msg: Record<string, unknown>): void;
}

const MAX_DELAY_MS = 15_000;

export function socketUrl(loc: Location = location): string {
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}/ws/instructor`;
}

export class Connection {
  private ws: WebSocket | null = null;
  private authedOk = false;
  private stopped = false;
  private failures = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private readonly token: string;
  private readonly on: ConnHandlers;
  private readonly wake = () => {
    if (!this.stopped && this.ws === null) this.connectNow();
  };
  private readonly onVisible = () => {
    if (document.visibilityState === 'visible') this.wake();
  };

  constructor(token: string, handlers: ConnHandlers) {
    this.token = token;
    this.on = handlers;
  }

  start(): void {
    window.addEventListener('online', this.wake);
    document.addEventListener('visibilitychange', this.onVisible);
    this.connectNow();
  }

  stop(): void {
    window.removeEventListener('online', this.wake);
    document.removeEventListener('visibilitychange', this.onVisible);
    this.halt();
  }

  /** Skips the backoff wait. */
  retryNow(): void {
    this.wake();
  }

  get ready(): boolean {
    return this.authedOk && this.ws?.readyState === WebSocket.OPEN;
  }

  send(msg: Exclude<InstructorMessage, { type: 'auth' }>): boolean {
    if (!this.ready) return false;
    this.ws!.send(JSON.stringify(msg));
    return true;
  }

  private connectNow(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.authedOk = false;
    this.on.status({ kind: 'connecting' });
    let ws: WebSocket;
    try {
      ws = new WebSocket(socketUrl());
    } catch {
      this.scheduleRetry();
      return;
    }
    this.ws = ws;
    ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', token: this.token } satisfies InstructorMessage));
    ws.onmessage = (ev) => this.handle(ev.data);
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.authedOk = false;
      if (!this.stopped) this.scheduleRetry();
    };
  }

  private handle(data: unknown): void {
    if (typeof data !== 'string') return;
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(data) as Record<string, unknown>;
    } catch {
      return;
    }
    switch (msg.type) {
      case 'auth.ok': {
        this.authedOk = true;
        this.failures = 0;
        const role: Role = msg.role === 'owner' ? 'owner' : 'instructor';
        this.on.status({ kind: 'open' });
        this.on.authed(role, typeof msg.room === 'string' ? msg.room : '');
        break;
      }
      case 'auth.error':
        this.halt();
        this.on.rejected(typeof msg.reason === 'string' ? msg.reason : 'unknown');
        break;
      case 'room.closed':
        this.halt();
        this.on.roomClosed();
        break;
      case 'state':
        this.on.state(normalizeState(msg.state));
        break;
      default:
        this.on.other?.(msg);
    }
  }

  /** Stops for good: closes the socket without the reconnect that onclose would schedule. */
  private halt(): void {
    this.stopped = true;
    this.authedOk = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onclose = null;
      ws.close(1000);
    }
    this.on.status({ kind: 'stopped' });
  }

  private scheduleRetry(): void {
    // 1 s, 2 s, 4 s, 8 s, then every 15 s, each ±20 % so several instructors do not reconnect in step.
    const base = Math.min(MAX_DELAY_MS, 1000 * 2 ** this.failures);
    const delay = Math.round(base * (0.8 + Math.random() * 0.4));
    this.failures++;
    this.on.status({ kind: 'waiting', retryAt: Date.now() + delay });
    this.timer = setTimeout(() => this.connectNow(), delay);
  }
}
