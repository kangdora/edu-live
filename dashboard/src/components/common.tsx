import type { ComponentChildren } from 'preact';
import { useDash } from '../ctx.ts';
import { useNow } from '../ticker.ts';
import { serverNow } from '../clock.ts';
import { sortBySeat, timeOf, type ItemInfo } from '../model.ts';
import { durationText, seatText } from '../format.ts';

export function cls(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}

/** "3분 05초" since `since` on the server's clock, ticking every second; turns red after 3 minutes. */
export function WaitTime({ since }: { since: string }) {
  const now = useNow();
  const ms = serverNow(now) - timeOf(since);
  return <span class={cls('wait-time', ms >= 180_000 && 'long')}>{durationText(ms)}</span>;
}

export function Seat({ seat, size = 'md' }: { seat: string; size?: 'md' | 'lg' }) {
  return <span class={cls('seat', size === 'lg' && 'seat-lg')} title="좌석">{seatText(seat)}</span>;
}

export function Empty({ children }: { children: ComponentChildren }) {
  return <p class="empty">{children}</p>;
}

export function StudentSelect({ value, onChange, allLabel, id, label }: {
  value: string;
  onChange(v: string): void;
  /** adds a first option with value "*" */
  allLabel?: string;
  id?: string;
  /** accessible name when there is no <label> around it */
  label?: string;
}) {
  const { state } = useDash();
  return (
    <select id={id} value={value} aria-label={label} onChange={(e) => onChange(e.currentTarget.value)}>
      {allLabel ? <option value="*">{allLabel}</option> : <option value="" disabled>학생을 고르세요</option>}
      {sortBySeat(state.students).map((s) => (
        <option key={s.id} value={s.id}>
          {`${seatText(s.seat)}번 · ${s.name}${s.online ? '' : ' (오프라인)'}`}
        </option>
      ))}
    </select>
  );
}

export function TaskSelect({ value, onChange, filter, noneLabel, allLabel, id }: {
  value: string;
  onChange(v: string): void;
  filter?: (item: ItemInfo) => boolean;
  /** adds a first option with value "" */
  noneLabel?: string;
  /** adds a first option with value "*" */
  allLabel?: string;
  id?: string;
}) {
  const { index } = useDash();
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.currentTarget.value)}>
      {noneLabel !== undefined && <option value="">{noneLabel}</option>}
      {allLabel !== undefined && <option value="*">{allLabel}</option>}
      {index.lessons.map((l) => {
        const items = filter ? l.items.filter(filter) : l.items;
        if (items.length === 0) return null;
        return (
          <optgroup key={l.id} label={`${l.no}. ${l.title}`}>
            {items.map((i) => <option key={i.id} value={i.id}>{`${i.label} ${i.title}`}</option>)}
          </optgroup>
        );
      })}
    </select>
  );
}

/** "1단계까지 / 2단계까지 / 3단계까지" → cmd.unlock levels [1..n]. */
export function LevelPicker({ value, onChange, name }: { value: number; onChange(v: number): void; name: string }) {
  return (
    <div class="segmented" role="radiogroup" aria-label="풀어 줄 힌트 단계">
      {[1, 2, 3].map((n) => (
        <label key={n} class={cls(value === n && 'on')}>
          <input type="radio" name={name} value={n} checked={value === n} onChange={() => onChange(n)} />
          {n}단계까지
        </label>
      ))}
    </div>
  );
}
