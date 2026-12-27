/**
 * 방 면적표의 「마감재마다 더하기」(816차): 실내재료마감표를 읽어 바닥 · 걸레받이 · 벽 · 천장의 재료마다 넓이와 길이를 더한다. 읽기와 더하기는 edit/finish/schedule.ts, 방마다의 양은 마감 물량(787차)과 같은 값이다.
 * 표가 다른 도면에 있으면 그 도면을 열고 고른다. 표에 없는 방과 이름이 같은 방 둘은 더하지 않고 말한다. 도면은 바꾸지 않는다
 */
import { MODEL_SPACE } from '../core/model';
import { SheetInk } from '../edit/batch/titleplane';
import { toCsv } from '../edit/extract';
import { type FinishRow, type Miss, type Place, type RoomQty, type StuffSums, readFinishes, sumStuff } from '../edit/finish/schedule';
import { fixed } from '../edit/points/frame';
import type { DocState } from './docstate';
import { baseName, download } from './export';
import { uiFill, uiText } from './i18n-text';
import { resultDialog } from './mgr-ui';
import type { RoomList, Rooms } from './roomcmd';
import { waysIn } from './roomfinish';
import { areaTexts, lengthTexts, toM, toM2 } from './rooms';
import { textsIn } from './roomtext';
import { h } from './ui/dom';

const PLACE: Record<Place, string> = { floor: '바닥재', base: '걸레받이', wall: '벽', ceiling: '천장' };
const MISS: Record<Miss, string> = {
  none: '마감표에 없는 방',
  twins: '이름이 같은 방이 둘 넘게 있어 어느 것인지 모르는 방',
  both: '마감표에 같은 이름이나 번호가 둘이고 마감재가 다른 방',
  clash: '방의 번호와 이름이 마감표의 다른 줄인 방',
};
/** 도면의 마감표. 모형부터 배치까지 처음 나온 공간의 것 */
export function finishesIn(st: DocState): FinishRow[] {
  for (const [space, b] of [...st.doc.blocks].sort(([a], [z]) => +(z === MODEL_SPACE) - +(a === MODEL_SPACE))) {
    if (!/^\*(MODEL|PAPER)_SPACE/i.test(space) || !b.entities.length) continue;
    const ink = new SheetInk(st.doc, space, new Map());
    const got = ink.words.length ? readFinishes(ink.words, ink.segments()) : [];
    if (got.length) return got;
  }
  return [];
}
/** 방마다의 양: 바닥과 천장은 넓이, 걸레받이는 길이, 벽은 문과 창을 뺀 넓이 */
export function roomQty(rooms: Rooms, l: RoomList): RoomQty[] {
  const picker = rooms.app.pickerFor(l.st, l.space);
  const rows = rooms.rows(l);
  return rows.map((row) => {
    const r = l.rooms[row.no - 1]!;
    const words = picker && r.state === 'ok' ? textsIn(l.st.doc, picker, r.box).filter((t) => r.inside(t.c)).flatMap((t) => t.lines) : [];
    return { no: row.no, name: row.name, words, of: { floor: row.a, ceiling: row.a, base: row.fin?.skirt ?? null, wall: row.fin?.wall ?? null }, loose: !!r.walls && (r.walls.odd.length > 0 || waysIn(r.walls, 'unsure').length > 0) };
  });
}

/** 화면과 파일의 줄 */
function linesOf(s: StuffSums, l: RoomList, rooms: Rooms): { place: string; name: string; text: string; value: string; unit: string; of: string; more: string }[] {
  const u = rooms.units(l);
  return s.rows.map((r) => {
    const flat = r.place === 'base';
    const v = flat ? toM(r.sum, u) : toM2(r.sum, u);
    const some = r.rooms.length > 0;
    return {
      place: uiText(PLACE[r.place]), name: r.name,
      text: some ? (r.dark.length ? '≥ ' : '') + (flat ? lengthTexts(r.sum, u) : areaTexts(r.sum, u))[0]! : '?',
      value: some ? fixed(v ?? r.sum, 3) : '', unit: v === null ? (u.abbr ? u.abbr + (flat ? '' : '²') : '') : flat ? 'm' : 'm²',
      of: r.rooms.join(', '),
      more: [...(r.dark.length ? [`${uiText('높이가 없거나 문과 창을 찾지 못해 넣지 못한 방')}: ${r.dark.join(', ')}`] : []), ...(r.loose.length ? [`${uiText('확실하지 않은 방')}: ${r.loose.join(', ')}`] : [])].join(' / '),
    };
  });
}

/** 판의 단추가 부른다 */
export async function stuffDialog(rooms: Rooms, l: RoomList): Promise<void> {
  const { app } = rooms;
  await rooms.fresh(l);
  if (app.active !== l.st) return;
  const others = app.docs.filter((d) => d !== l.st);
  const list = roomQty(rooms, l);
  let from = l.st;
  let table = finishesIn(from);
  // 이 도면에 없으면 열린 다른 도면에서 찾는다
  if (!table.length) for (const d of others) if ((table = finishesIn(d)).length) { from = d; break; }
  if (!table.length) from = l.st;
  let share = false;
  let sums: StuffSums = sumStuff(list, table, share);
  const body = h('div', { class: 'rm-stuff' });
  const again = (): void => {
    sums = sumStuff(list, table, share);
    const p = (text: string, bad = false): HTMLElement => h('p', bad ? { class: 'rm-bad' } : {}, h('span', { translate: 'no' }, text));
    const names = (x: readonly { no: number; name: string }[]): string => x.map((r) => `${r.no} ${r.name}`.trim()).join(', ');
    const lines = linesOf(sums, l, rooms);
    const missed = (Object.keys(MISS) as Miss[]).flatMap((why) => ((x) => (x.length ? [p(`${uiText(MISS[why])} ${x.length}: ${names(x)}`, true)] : []))(sums.missed.filter((m) => m.why === why)));
    const blank = [false, true].flatMap((two) => ((x) => (x.length ? [p(`${uiText(two ? '마감표의 마감재 칸이 둘이라 고르지 못한 자리' : '마감표에 마감재를 적지 않은 자리')} ${x.length}: ${x.map((b) => `${`${b.no} ${b.name}`.trim()} ${uiText(PLACE[b.place])}`).join(', ')}`, two)] : []))(sums.blank.filter((b) => b.two === two)));
    body.replaceChildren(
      table.length ? p(uiFill('마감표에서 방 {0}곳을 읽었습니다.', String(table.length))) : p(uiText('마감표를 찾지 못했습니다. 실명이나 실번호와 바닥 · 벽 · 천장의 칸이 있는 표가 다른 도면에 있으면, 그 도면을 열고 고르십시오.'), true),
      ...(sums.missed.length ? [p(uiText('까닭을 적은 방은 더하지 않았습니다.'))] : []),
      ...missed,
      ...blank,
      ...(lines.length
        ? [h('div', { class: 'mgr-list' }, h('table', {}, h('thead', {}, h('tr', {}, ...['부위', '마감재', '양', '방의 번호'].map((c) => h('th', { scope: 'col' }, c)))), h('tbody', {}, ...lines.map((x) => h('tr', { translate: 'no' }, h('td', {}, x.place), h('td', {}, x.name), h('td', {}, x.text), h('td', {}, x.of, ...(x.more ? [h('small', {}, ` ${x.more}`)] : [])))))))]
        : []),
      h('p', {}, '걸레받이와 벽은 마감 물량과 같은 값입니다. 마감재의 이름은 마감표에 적힌 글 그대로이고, 띄어쓰기와 대소문자만 다른 것은 하나로 봅니다. 할증은 넣지 않았습니다.'),
    );
  };
  const file = h('select', { 'aria-label': '마감표가 든 도면' }, ...[l.st, ...others].map((d, i) => h('option', { value: String(i), ...(i ? { translate: 'no' } : {}) }, i ? d.saveName : '이 도면'))) as HTMLSelectElement;
  file.value = String([l.st, ...others].indexOf(from));
  file.addEventListener('change', () => {
    from = [l.st, ...others][file.selectedIndex]!;
    table = finishesIn(from);
    again();
  });
  const twin = h('input', { type: 'checkbox' }) as HTMLInputElement;
  twin.addEventListener('change', () => ((share = twin.checked), again()));
  again();
  await resultDialog('마감재마다 더하기', h('div', { class: 'rm-stuff' }, ...(others.length ? [h('label', { class: 'rm-from' }, h('span', {}, '마감표가 든 도면'), file)] : []), h('label', { class: 'rm-check' }, twin, h('span', {}, '이름이 같은 방에는 같은 마감재를 씀')), body), {
    submit: () => true,
    ok: '닫기',
    cancel: null,
    width: 640,
    extra: [{ label: 'CSV 저장', run: () => download(new Blob([toCsv(stuffSheet(sums, l, rooms))], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_마감재마다.csv', baseName(l.st.saveName))) }],
  });
}
export function stuffSheet(s: StuffSums, l: RoomList, rooms: Rooms): { columns: string[]; rows: string[][] } {
  return {
    columns: ['부위', '마감재', '양', '단위', '방의 번호', '비고'].map(uiText),
    rows: [
      ...linesOf(s, l, rooms).map((x) => [x.place, x.name, x.value, x.unit, x.of, x.more]),
      ...s.missed.map((m) => ['', '', '', '', `${m.no} ${m.name}`.trim(), uiText(MISS[m.why])]),
      ...s.blank.map((b) => [uiText(PLACE[b.place]), '', '', '', `${b.no} ${b.name}`.trim(), uiText(b.two ? '마감표의 마감재 칸이 둘이라 고르지 못한 자리' : '마감표에 마감재를 적지 않은 자리')]),
    ],
  };
}
