// Class mode (M2): the connection to the class server. Events go out over WebSocket with a persisted queue that
// only forgets an event when the server acks it; commands come back (protocol/README.md 2). REST helpers for
// joining, opening a class and the AI tutor are here too. Everything still works without a server (M1).
import { randomUUID } from 'crypto';
import WebSocket from 'ws';

export interface ClassInfo {
  server: string;
  room: string;
  token: string;
  studentId: string;
  name: string;
  seat: string;
}

/** off: not in a class; connecting: first connect; online: authenticated; offline: lost, retrying. */
export type ClassState = 'off' | 'connecting' | 'online' | 'offline';

export interface Envelope {
  v: 1;
  id: string;
  type: string;
  ts: string;
  payload: Record<string, unknown>;
}

export interface ServerMessage {
  type: string;
  payload?: Record<string, unknown>;
}

export interface MementoLike {
  get<T>(key: string): T | undefined;
  update(key: string, value: unknown): Thenable<void>;
}

export const QUEUE_KEY = 'eduLive.queue.v1';
export const QUEUE_MAX = 1000;
const HEARTBEAT_MS = 30_000;
const RETRY_MAX_MS = 30_000;

export function envelope(type: string, payload: Record<string, unknown>, now = new Date()): Envelope {
  return { v: 1, id: randomUUID(), type, ts: now.toISOString(), payload };
}

/** Events not acked yet, oldest first. Over the limit, heartbeats go first, then the oldest (DESIGN.md 8.4). */
export class EventQueue {
  constructor(public items: Envelope[] = []) {}

  push(e: Envelope): void {
    this.items.push(e);
    while (this.items.length > QUEUE_MAX) {
      const hb = this.items.findIndex((x) => x.type === 'heartbeat');
      this.items.splice(hb >= 0 ? hb : 0, 1);
    }
  }

  ack(id: string): boolean {
    const i = this.items.findIndex((x) => x.id === id);
    if (i < 0) return false;
    this.items.splice(i, 1);
    return true;
  }
}

export function wsUrl(server: string, path: string): string {
  return server.replace(/\/+$/, '').replace(/^http/i, 'ws') + path;
}

export function normalizeServer(input: string): string {
  const s = input.trim().replace(/\/+$/, '');
  return /^https?:\/\//i.test(s) ? s : `http://${s}`;
}

export interface ApiResult {
  status: number;
  json: Record<string, unknown>;
}

/** JSON over HTTP. status 0 means the server could not be reached (or timed out). */
export async function api(server: string, method: string, path: string, body?: unknown, token?: string,
  timeoutMs = 15_000): Promise<ApiResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = {};
    if (body !== undefined && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(server.replace(/\/+$/, '') + path, {
      method,
      headers,
      body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let json: Record<string, unknown> = {};
    try {
      json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      json = {};
    }
    return { status: res.status, json };
  } catch {
    return { status: 0, json: { reason: 'network' } };
  } finally {
    clearTimeout(timer);
  }
}

export class ClassConnection {
  state: ClassState = 'off';
  info: ClassInfo | undefined;
  aiModes: Record<string, boolean> = {};
  private ws: WebSocket | undefined;
  private retry = 0;
  private retryTimer: NodeJS.Timeout | undefined;
  private heartbeat: NodeJS.Timeout | undefined;
  private readonly queue: EventQueue;

  constructor(
    private readonly memento: MementoLike,
    private readonly clientVersion: string,
    private readonly onChange: () => void,
    private readonly onMessage: (m: ServerMessage) => void,
    private readonly log: (s: string) => void,
    private readonly currentTask: () => string | undefined,
  ) {
    this.queue = new EventQueue(memento.get<Envelope[]>(QUEUE_KEY) ?? []);
  }

  get pending(): number {
    return this.queue.items.length;
  }

  start(info: ClassInfo): void {
    this.stop();
    this.info = info;
    this.connect();
  }

  /** Leaves the class. Unsent events of this class are dropped: they belong to a room that is gone or left. */
  stop(): void {
    clearTimeout(this.retryTimer);
    clearInterval(this.heartbeat);
    this.retryTimer = undefined;
    this.heartbeat = undefined;
    const ws = this.ws;
    this.ws = undefined;
    ws?.removeAllListeners();
    ws?.on('error', () => undefined);
    ws?.close();
    if (this.info) {
      this.queue.items = [];
      void this.memento.update(QUEUE_KEY, []);
    }
    this.info = undefined;
    this.state = 'off';
    this.aiModes = {};
    this.onChange();
  }

  /** Queues an event and sends it now if online. Without a class it is dropped (M1 needs no server). */
  send(type: string, payload: Record<string, unknown>): void {
    if (!this.info) return;
    const e = envelope(type, payload);
    this.queue.push(e);
    void this.memento.update(QUEUE_KEY, this.queue.items);
    if (this.state === 'online') this.ws?.send(JSON.stringify(e));
  }

  aiOn(mode: string): boolean {
    return this.state === 'online' && this.aiModes[mode] === true;
  }

  private connect(): void {
    const info = this.info;
    if (!info) return;
    this.state = this.retry === 0 ? 'connecting' : 'offline';
    this.onChange();
    const ws = new WebSocket(wsUrl(info.server, '/ws/student'));
    this.ws = ws;
    ws.on('open', () => ws.send(JSON.stringify({ type: 'auth', token: info.token })));
    ws.on('message', (data) => this.receive(String(data)));
    ws.on('error', (err) => this.log(`[class] ${err.message}`));
    ws.on('close', () => {
      if (this.ws !== ws) return;
      this.ws = undefined;
      clearInterval(this.heartbeat);
      if (!this.info) return;
      this.state = 'offline';
      this.onChange();
      const delay = Math.min(RETRY_MAX_MS, 1000 * 2 ** Math.min(this.retry++, 5));
      this.retryTimer = setTimeout(() => this.connect(), delay);
    });
  }

  private receive(text: string): void {
    let m: ServerMessage & { id?: string; reason?: string };
    try {
      m = JSON.parse(text) as ServerMessage & { id?: string; reason?: string };
    } catch {
      return;
    }
    switch (m.type) {
      case 'auth.ok':
        this.state = 'online';
        this.retry = 0;
        this.ws?.send(JSON.stringify(envelope('session.joined', { clientVersion: this.clientVersion })));
        for (const e of this.queue.items) this.ws?.send(JSON.stringify(e));
        clearInterval(this.heartbeat);
        this.heartbeat = setInterval(() => {
          if (this.state === 'online') this.ws?.send(JSON.stringify(envelope('heartbeat', { taskId: this.currentTask() })));
        }, HEARTBEAT_MS);
        this.onChange();
        return;
      case 'auth.error':
        this.log(`[class] auth.error ${m.reason ?? ''}`);
        this.onMessage({ type: 'room.closed' });
        return;
      case 'ack':
        if (m.id && this.queue.ack(m.id)) void this.memento.update(QUEUE_KEY, this.queue.items);
        return;
      case 'error':
        this.log(`[class] server error: ${m.reason ?? ''}`);
        return;
      case 'cmd.ai.modes':
        this.aiModes = ((m.payload?.enabled ?? {}) as Record<string, boolean>);
        this.onChange();
        return;
      default:
        this.onMessage(m);
    }
  }
}
