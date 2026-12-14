// The server's clock as seen from this laptop (protocol 2.4 serverTime). Every state resets the offset, so waiting
// times are (serverTime - raisedAt) plus the time that passed here since that state arrived.
import { clockOffset } from './model.ts';

let offset = 0;

/** Call when a state arrives. */
export function syncClock(serverTime: string | null, receivedAt: number = Date.now()): void {
  offset = clockOffset(serverTime, receivedAt);
}

/** "Now" on the server's clock, in milliseconds. */
export function serverNow(localNow: number = Date.now()): number {
  return localNow + offset;
}
