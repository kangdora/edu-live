// 상황판 (DESIGN 16, v0.2 7): students as rows, course items as columns grouped by lesson.
import { useState } from 'preact/hooks';
import type { Student, TaskState } from '../types.ts';
import { useDash } from '../ctx.ts';
import { isStuck, sortBySeat, sortForHelp, taskName, timeOf, type ItemInfo, type LessonInfo } from '../model.ts';
import { agoText, kindLabel, kindShort, STATUS_LABEL } from '../format.ts';
import { serverNow } from '../clock.ts';
import { cls, Empty, Seat, WaitTime } from './common.tsx';

export type BoardOrder = 'help' | 'seat';

function collapsedKey(courseId: string): string {
  return `eduLive.dashboard.collapsed.${courseId}`;
}

function useCollapsed(courseId: string): [Set<string>, (lessonId: string) => void] {
  const [set, setSet] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem(collapsedKey(courseId));
      return new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      return new Set();
    }
  });
  const toggle = (lessonId: string) => {
    const next = new Set(set);
    if (next.has(lessonId)) next.delete(lessonId);
    else next.add(lessonId);
    setSet(next);
    try {
      localStorage.setItem(collapsedKey(courseId), JSON.stringify([...next]));
    } catch {
      // ignore
    }
  };
  return [set, toggle];
}

function describeCell(item: ItemInfo, t: TaskState | undefined, current: boolean): string {
  const parts = [`${item.label} ${item.title}`];
  const status = t?.status ?? 'new';
  parts.push(status === 'done' && item.kind !== 'theory' ? '완료' : STATUS_LABEL[status]);
  if (t) {
    if (t.stuck && status !== 'passed') parts.push('막힘');
    if (t.attempts > 0) parts.push(`채점 ${t.attempts}번`);
    if (t.failing.length > 0 && status !== 'passed') parts.push(`실패: ${t.failing.map((id) => item.tests.get(id) || id).join(', ')}`);
    if (t.hintLevel > 0) parts.push(`힌트 ${t.hintLevel}단계까지 봄`);
    if (t.hard > 0) parts.push(`어려워요 ${t.hard}번`);
  }
  if (current) parts.push('지금 보는 과제');
  return parts.join(' · ');
}

function Cell({ item, t, current, lessonStart }: { item: ItemInfo; t: TaskState | undefined; current: boolean; lessonStart: boolean }) {
  const status = t?.status ?? 'new';
  const stuck = !!t && t.stuck && status !== 'passed';
  const glyph = stuck ? '!' : status === 'passed' || status === 'done' ? '✓' : status === 'failed' ? '✗' : '';
  const label = describeCell(item, t, current);
  return (
    <td class={cls('cell', `st-${status}`, stuck && 'stuck', current && 'current', lessonStart && 'lesson-start')} title={label}>
      <span class="sr-only">{label}</span>
      <span class="glyph" aria-hidden="true">{glyph}</span>
      {t && t.hintLevel > 0 && <span class="hint-badge" aria-hidden="true">{t.hintLevel}</span>}
      {t && t.hard > 0 && <span class="hard-badge" aria-hidden="true">?{t.hard}</span>}
    </td>
  );
}

/** One column standing in for a collapsed lesson: how many of its items the student has finished. */
function SummaryCell({ lesson, s }: { lesson: LessonInfo; s: Student }) {
  let finished = 0;
  let stuck = false;
  let hard = 0;
  for (const i of lesson.items) {
    const t = s.tasks[i.id];
    if (!t) continue;
    if (t.status === 'passed' || t.status === 'done') finished++;
    if (t.stuck && t.status !== 'passed') stuck = true;
    hard += t.hard;
  }
  const label = `${lesson.no}. ${lesson.title}: ${lesson.items.length}개 중 ${finished}개 끝냄${stuck ? ' · 막힘' : ''}${hard ? ` · 어려워요 ${hard}번` : ''}`;
  return (
    <td class={cls('cell', 'summary', 'lesson-start', stuck && 'stuck', finished === lesson.items.length && 'all-done')} title={label}>
      <span class="sr-only">{label}</span>
      <span aria-hidden="true">{finished}/{lesson.items.length}</span>
    </td>
  );
}

function Row({ s, collapsed }: { s: Student; collapsed: Set<string> }) {
  const { index, openStudent } = useDash();
  const stuck = isStuck(s);
  const now = s.online
    ? s.currentTask ? taskName(index, s.currentTask) : '과제를 아직 열지 않음'
    : `오프라인 · ${s.lastSeen ? agoText(serverNow() - timeOf(s.lastSeen)) : '접속 기록 없음'}`;
  return (
    <tr class={cls('row', s.hand && 'has-hand', stuck && 'is-stuck', !s.online && 'offline')} onClick={() => openStudent(s.id)}>
      <th class="c-seat" scope="row"><Seat seat={s.seat} /></th>
      <td class="c-name">
        <div class="who">
          <span class={cls('dot', s.online ? 'on' : 'off')} title={s.online ? '접속 중' : '오프라인'} />
          <button type="button" class="name" title={s.name} onClick={(e) => { e.stopPropagation(); openStudent(s.id); }}>{s.name}</button>
          {s.hand && <span class="tag tag-hand">손 <WaitTime since={s.hand.raisedAt} /></span>}
          {stuck && <span class="tag tag-stuck">막힘</span>}
        </div>
        <div class="now" title={now}>{now}</div>
      </td>
      {index.lessons.map((l) =>
        collapsed.has(l.id)
          ? <SummaryCell key={l.id} lesson={l} s={s} />
          : l.items.map((item, i) => (
            <Cell key={item.id} item={item} t={s.tasks[item.id]} current={s.online && s.currentTask === item.id} lessonStart={i === 0} />
          )),
      )}
    </tr>
  );
}

export function Board({ order }: { order: BoardOrder }) {
  const { state, index } = useDash();
  const [collapsed, toggle] = useCollapsed(state.room.courseId);
  if (state.students.length === 0) {
    return <Empty>아직 들어온 학생이 없습니다. 학생들에게 방 코드 <strong>{state.room.code}</strong>를 알려 주세요.</Empty>;
  }
  const students = order === 'help' ? sortForHelp(state.students) : sortBySeat(state.students);
  // Item columns share the spare width (fixed layout), between 34 px and 60 px each.
  const columns = index.lessons.reduce((n, l) => n + (collapsed.has(l.id) ? 1 : l.items.length), 0);
  const fixed = 50 + 236;
  return (
    <div class="board-scroll">
      <table class="board" style={{ minWidth: `${fixed + columns * 34}px`, maxWidth: `${fixed + columns * 60}px` }}>
        <colgroup>
          <col class="col-seat" />
          <col class="col-name" />
          {Array.from({ length: columns }, (_, i) => <col key={i} />)}
        </colgroup>
        <thead>
          <tr class="lesson-row">
            <th class="c-seat" rowSpan={2} scope="col">좌석</th>
            <th class="c-name" rowSpan={2} scope="col">학생 · 지금 보는 과제</th>
            {index.lessons.map((l) => {
              const closed = collapsed.has(l.id);
              return (
                <th key={l.id} class={cls('lesson', 'lesson-start', closed && 'closed')} colSpan={closed ? 1 : l.items.length} scope="colgroup">
                  <button type="button" onClick={() => toggle(l.id)} title={`${l.no}. ${l.title} (${closed ? '펼치기' : '접기'})`} aria-expanded={!closed}>
                    <span class="chev" aria-hidden="true">{closed ? '▸' : '▾'}</span>
                    <span class="lesson-name">{closed ? `${l.no}` : `${l.no}. ${l.title}`}</span>
                  </button>
                </th>
              );
            })}
          </tr>
          <tr class="item-row">
            {index.lessons.map((l) =>
              collapsed.has(l.id)
                ? <th key={l.id} class="item lesson-start" scope="col" title="끝낸 항목 수">끝냄</th>
                : l.items.map((i, n) => (
                  <th key={i.id} class={cls('item', `k-${i.kind}`, n === 0 && 'lesson-start')} scope="col" title={`${i.label} ${i.title} (${kindLabel(i.kind)})`}>
                    <span class="no">{i.itemNo}</span>
                    <span class="k">{kindShort(i.kind)}</span>
                  </th>
                )),
            )}
          </tr>
        </thead>
        <tbody>
          {students.map((s) => <Row key={s.id} s={s} collapsed={collapsed} />)}
        </tbody>
      </table>
      {index.all.length === 0 && <Empty>강의 목차가 오지 않았습니다. 서버의 강의 팩을 확인하세요.</Empty>}
    </div>
  );
}

export function Legend() {
  return (
    <div class="legend" aria-label="상황판 기호">
      <span><i class="cell st-passed"><span class="glyph">✓</span></i>통과</span>
      <span><i class="cell st-failed"><span class="glyph">✗</span></i>실패</span>
      <span><i class="cell st-failed stuck"><span class="glyph">!</span></i>막힘 (같은 테스트 3번 연속 실패)</span>
      <span><i class="cell st-done"><span class="glyph">✓</span></i>이론 읽음</span>
      <span><i class="cell st-new current" />지금 보는 과제</span>
      <span><i class="cell st-new"><span class="hint-badge">2</span></i>본 힌트 단계</span>
      <span><i class="cell st-new"><span class="hard-badge">?1</span></i>어려워요 누른 횟수</span>
    </div>
  );
}
