/**
 * 철근 일람표의 그림(REBAR — 813차). 왼쪽 위가 (0, 0)이고 아래로 음수. 표(TABLE)의 칸에는 모양 그림을 그릴 수 없어 블록 하나로 그린다. 꼴은 모두 정한 것이다
 *  - 위의 표는 번호마다 한 줄, 아래의 표는 지름마다 한 줄이다. 무게는 줄마다 소수 둘째 자리로 맞춘 뒤 더한다: 표의 줄을 사람이 더해도 합계와 같다
 *  - 셈할 수 없는 칸은 「?」이고, 합계가 그것을 뺀 것이라고 적는다
 */
import type { Vec2 } from '../../core/model';
import { fixed } from '../points/frame';
import { type Shape, figureOf } from './shape';

export type SheetInk = 'line' | 'thin' | 'bar';
/** 글의 자리: 왼쪽 맞춤이면 기준선의 왼쪽 끝, 아니면 글의 가운데 */
export type SheetItem = { k: 'path'; pts: Vec2[]; ink: SheetInk; shut?: boolean } | { k: 'text'; text: string; at: Vec2; h: number; turn: number; align: 'left' | 'mid' | 'right' };
export interface Row {
  name: string;
  bar: string;
  shape: Shape | null;
  /** 그리지 않고 더한 것: 갈고리 · 정착 · 이음 */
  adds: string;
  /** 한 가닥(이음을 뺀 것, mm) */
  long: number | null;
  count: number | null;
  /** 같은 부재를 모두 센 것 */
  all: number | null;
  /** 모두의 길이(m, 이음을 든 것)와 무게(kg) */
  run: number | null;
  kg: number | null;
}
export interface Sum {
  bar: string;
  unit: number;
  run: number;
  kg: number;
  /** 정척의 수와 남는 길이(m) */
  sticks: number | null;
  left: number | null;
}
export interface SheetIn {
  title: string;
  rows: readonly Row[];
  sums: readonly Sum[];
  times: number;
  /** 정척(m). 0이면 칸이 없다 */
  stock: number;
  notes: readonly string[];
  h: number;
  word: (ko: string) => string;
}
export interface Sheet {
  items: SheetItem[];
  w: number;
  tall: number;
}
export const num = (v: number | null, places = 0): string => (v === null ? '?' : fixed(v, places));
/** 둘째 자리로 반올림. 146.265가 이진수로는 조금 작아 146.26이 되지 않게 */
export const kgOf = (v: number): number => Math.round(v * 100 + 1e-6) / 100;
/** 줄마다 둘째 자리로 맞춘 값들의 합 */
export const kgSum = (list: readonly (number | null)[]): number => Math.round(list.reduce((n: number, v) => n + (v ?? 0), 0) * 100) / 100;

const TALL = 8;
export function sheetFig({ title, rows, sums, times, stock, notes, h, word }: SheetIn): Sheet {
  const items: SheetItem[] = [];
  const text = (t: string, x: number, y: number, align: 'left' | 'mid' | 'right' = 'mid', size = 1, turn = 0): void => void (t && items.push({ k: 'text', text: t, at: { x, y }, h: size * h, turn, align }));
  const path = (ink: SheetInk, pts: Vec2[]): void => void items.push({ k: 'path', pts, ink });
  const wide = (t: string): number => ([...t].reduce((n, ch) => n + (ch.codePointAt(0)! > 0x2e7f ? 1.05 : 0.85), 0) + 1.6) * h;
  text(title, 0, -1.6 * h, 'left', 1.6);
  let y = -3 * h;
  let right = 0;
  /** 머리글과 줄들. fig가 있으면 그 칸은 그림이다 */
  const table = (head: string[], body: string[][], tall: number, fig = -1, foot?: string[]): void => {
    const all = [head, ...body, ...(foot ? [foot] : [])];
    const ws = head.map((_, i) => all.reduce((m, r) => (i === fig ? m : Math.max(m, wide(r[i]!))), i === fig ? 30 * h : 5 * h));
    const xs = ws.reduce((m, w) => [...m, m.at(-1)! + w], [0]);
    const top = y;
    const line = (at: number, ink: SheetInk): void => path(ink, [{ x: 0, y: at }, { x: xs.at(-1)!, y: at }]);
    const row = (cells: string[], size: number, i: number): void => {
      const mid = y - (size * h) / 2;
      cells.forEach((c, j) => {
        if (j === fig && i >= 0) {
          const s = rows[i]!.shape;
          const adds = rows[i]!.adds;
          const room = (size - (adds ? 1.6 : 0)) * h;
          if (!s) text('?', (xs[j]! + xs[j + 1]!) / 2, mid);
          else {
            const f = figureOf(s, ws[j]!, room, 0.8 * h);
            const at = (p: Vec2): Vec2 => ({ x: xs[j]! + p.x, y: y - room + p.y });
            for (const l of f.lines) path('bar', l.map(at));
            for (const t of f.texts) items.push({ k: 'text', text: t.text, at: at(t.at), h: 0.8 * h, turn: t.turn, align: 'mid' });
          }
          text(adds, (xs[j]! + xs[j + 1]!) / 2, y - size * h + 0.9 * h, 'mid', 0.75);
        } else text(c, (xs[j]! + xs[j + 1]!) / 2, mid);
      });
      y -= size * h;
    };
    line(y, 'line');
    row(head, 2.2, -1);
    line(y, 'line');
    body.forEach((r, i) => (row(r, tall, fig < 0 ? -1 : i), line(y, i === body.length - 1 ? 'line' : 'thin')));
    if (foot) (row(foot, 2.2, -1), line(y, 'line'));
    xs.forEach((x, i) => path(i && i < xs.length - 1 ? 'thin' : 'line', [{ x, y: top }, { x, y }]));
    right = Math.max(right, xs.at(-1)!);
  };
  const many = times > 1;
  table(
    [word('철근 번호'), word('철근 지름'), word('모양과 치수(mm)'), word('한 가닥의 길이(mm)'), many ? word('한 부재의 개수') : word('철근 개수'), ...(many ? [word('모두의 개수')] : []), word('모두의 길이(m)'), word('무게(kg)')],
    rows.map((r) => [r.name, r.bar, '', num(r.long), num(r.count), ...(many ? [num(r.all)] : []), num(r.run, 2), num(r.kg, 2)]),
    TALL,
    2,
    [word('합계'), '', '', '', '', ...(many ? [''] : []), num(rows.reduce((n, r) => n + (r.run ?? 0), 0), 2), num(kgSum(rows.map((r) => r.kg)), 2)],
  );
  if (sums.length) {
    y -= 2 * h;
    const full = stock > 0;
    table(
      [word('철근 지름'), word('단위 무게(kg/m)'), word('모두의 길이(m)'), word('무게(kg)'), ...(full ? [word('정척의 수'), word('남는 길이(m)')] : [])],
      sums.map((s) => [s.bar, String(s.unit), num(s.run, 2), num(s.kg, 2), ...(full ? [num(s.sticks), num(s.left, 2)] : [])]),
      2.2,
    );
  }
  for (const n of notes) (text(n, 0, y - 2 * h, 'left', 0.85), (y -= 1.6 * h), (right = Math.max(right, wide(n) * 0.85)));
  return { items, w: right, tall: -y + h };
}
