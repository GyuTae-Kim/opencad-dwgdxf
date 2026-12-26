/**
 * 선이 없는 표(여러 도면 점검 CHECKSET — 810차): 글의 줄과 칸만 맞춰 적은 일람표와 도면 목록을 읽는다. 가로줄만 그은 표도 여기서 읽는다. 정한 것이다
 *  - 머리글 = 한 줄에 놓인 글 가운데 표의 머리글로 아는 말이 둘 넘게 있는 줄. 같은 머리글이 되풀이되면 거기서부터 다른 표다
 *  - 줄 = 머리글 아래로 이어진 글의 줄. 사이가 앞 줄들의 두 배 가까이 벌어지거나, 여러 칸에 걸친 글을 만나면 그친다
 *  - 칸 = 왼쪽 끝이나 가운데나 오른쪽 끝을 맞춘 글들. 머리글과는 맞춤이 다를 수 있어, 칸들을 왼쪽부터 머리글에 차례로 짝짓는다
 * 일의 양: 머리글의 줄마다 그 아래 글들. 글끼리 견주는 것은 한 표 안에서만이다
 */
import { pushAll } from '../../core/arrays';
import type { Plane, Rect } from '../batch/titleplane';
import { type HeadRole, headRole, marksIn } from './crosswords';

type Seat = Plane['sets'][number];
export interface OpenTable {
  heads: { text: string; role: HeadRole | null }[];
  /** 줄마다 머리글의 차례대로, 그 칸의 글들. 앞의 것이 위다 */
  rows: Seat[][][];
  rect: Rect;
}

/** 한 줄로 볼 높이의 차(글자 높이의 배): 가운데로 맞춘 칸과 밑줄에 맞춘 칸은 반 글자쯤 어긋난다 */
const LEVEL = 0.75;

interface Piece {
  s: Seat;
  l: number;
  r: number;
  c: number;
  row: number;
}
const pieceOf = (s: Seat, row = 0): Piece => ({ s, l: s.x + s.w.left, r: s.x + s.w.left + s.w.w, c: s.x + s.w.left + s.w.w / 2, row });
const gap = (a: { l: number; r: number }, b: { l: number; r: number }): number => Math.max(0, a.l - b.r, b.l - a.r);

/** 머리글 seat가 든 선 없는 표. 표가 아니면 null */
export function openTable(plane: Plane, seat: Seat): OpenTable | null {
  const { h } = seat.w;
  const line = plane.within([-Infinity, seat.y - LEVEL * h, Infinity, seat.y + LEVEL * h]).filter((s) => s.q === 0 && s.w.text.length <= 40 && !s.w.text.includes('\n')).map((s) => pieceOf(s)).sort((a, b) => a.l - b.l);
  const at = line.findIndex((p) => p.s === seat);
  const own = headRole(seat.w.text);
  if (at < 0) return null;
  // 머리글의 줄: 너무 떨어진 글에서 끊는다
  let [from, to] = [at, at + 1];
  while (from > 0 && gap(line[from - 1]!, line[from]!) < 45 * h) from--;
  while (to < line.length && gap(line[to - 1]!, line[to]!) < 45 * h) to++;
  // 옆으로 나눠 이어 적은 표: 같은 머리글이 되풀이되면 첫 표에서 그 머리글이 놓인 차례만큼 앞에서 저마다 시작한다
  const same = line.flatMap((p, i) => (i >= from && i < to && p.s.w.text === seat.w.text ? [i] : []));
  if (same.length > 1) {
    const [lead, k] = [same[0]! - from, same.indexOf(at)];
    [from, to] = [at - lead, k + 1 < same.length ? same[k + 1]! - lead : to];
  }
  let heads = line.slice(from, to);
  // 양 끝의 머리글이 아닌 글은 곁의 다른 글이다
  while (heads.length && !headRole(heads[0]!.s.w.text, true)) heads = heads.slice(1);
  while (heads.length && !headRole(heads.at(-1)!.s.w.text, true)) heads = heads.slice(0, -1);
  if (heads.filter((p) => headRole(p.s.w.text)).length < 2 || !heads.some((p) => p.s === seat)) return null;

  // --- 줄 -------------------------------------------------------------------------
  const [x0, x1] = [heads[0]!.l, heads.at(-1)!.r];
  const reach = Math.max(8 * h, heads.slice(1).reduce((m, p, i) => Math.max(m, p.c - heads[i]!.c), 0));
  const next = to < line.length ? line[to]!.l : Infinity;
  const before = from > 0 ? line[from - 1]!.r : -Infinity;
  const below = plane
    .within([Math.max(before, x0 - reach) - 4 * h, -Infinity, Math.min(next, x1 + reach) + 4 * h, seat.y - 1.1 * LEVEL * h])
    .filter((s) => s.q === 0)
    .map((s) => pieceOf(s))
    .filter((p) => p.r > Math.max(before, x0 - reach) && p.l < Math.min(next, x1 + reach))
    .sort((a, b) => b.s.y - a.s.y);
  const rows: Piece[][] = [];
  let [y, step] = [seat.y, 0];
  for (let i = 0; i < below.length; ) {
    const top = below[i]!.s.y;
    const row: Piece[] = [];
    for (; i < below.length && top - below[i]!.s.y < LEVEL * h; i++) row.push(below[i]!);
    if (y - top > (step ? Math.max(1.9 * step, 2.6 * h) : 7 * h)) break;
    // 여러 칸에 걸친 글은 표 아래의 설명이다. 다시 머리글이 나오면 다른 표다
    if (row.some((p) => heads.filter((q) => p.l < q.c && p.r > q.c).length > 1 && p.r - p.l > 12 * h) || row.filter((p) => headRole(p.s.w.text)).length > 1) break;
    if (rows.length) step = step ? Math.min(step, y - top) : y - top;
    for (const p of row) p.row = rows.length;
    rows.push(row);
    y = top;
  }
  if (!rows.length) return null;

  // --- 칸 -------------------------------------------------------------------------
  const all = rows.flat();
  const root = all.map((_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i]!)));
  for (const k of ['l', 'c', 'r'] as const) {
    const order = all.map((_, i) => i).sort((a, b) => all[a]![k] - all[b]![k]);
    for (let i = 1; i < order.length; i++) if (all[order[i]!]![k] - all[order[i - 1]!]![k] <= 0.25 * h) root[find(order[i]!)] = find(order[i - 1]!);
  }
  interface Col {
    l: number;
    r: number;
    c: number;
    list: Piece[];
  }
  const cols = new Map<number, Col>();
  all.forEach((p, i) => {
    const c = cols.get(find(i));
    if (!c) return void cols.set(find(i), { l: p.l, r: p.r, c: p.c, list: [p] });
    [c.l, c.r] = [Math.min(c.l, p.l), Math.max(c.r, p.r)];
    c.c = (c.l + c.r) / 2;
    c.list.push(p);
  });
  // 맞춤이 어긋난 글: 겹치고 한 줄에 함께 놓이지 않은 묶음과 한 칸이다
  const list = [...cols.values()].sort((a, b) => b.list.length - a.list.length);
  const merged: Col[] = [];
  for (const c of list) {
    const lines = new Set(c.list.map((p) => p.row));
    const to = merged.filter((m) => gap(m, c) === 0 && !m.list.some((p) => lines.has(p.row))).sort((a, b) => Math.abs(a.c - c.c) - Math.abs(b.c - c.c))[0];
    if (!to) merged.push(c);
    else {
      [to.l, to.r] = [Math.min(to.l, c.l), Math.max(to.r, c.r)];
      pushAll(to.list, c.list);
    }
  }
  merged.sort((a, b) => a.c - b.c);
  // 왼쪽부터 차례로 짝짓는다: 떨어진 만큼과 맞춤이 어긋난 만큼이 값이고, 짝이 없는 묶음에도 값이 든다
  const cost = (c: Col, p: Piece): number => 3 * gap(c, p) + Math.min(Math.abs(c.l - p.l), Math.abs(c.c - p.c), Math.abs(c.r - p.r));
  const drop = 30 * h;
  const best: { v: number; pick: number }[][] = [];
  for (let i = 0; i <= merged.length; i++)
    best.push(Array.from({ length: heads.length + 1 }, (_, j) => (i ? { v: Infinity, pick: 0 } : { v: 0, pick: j ? 2 : 0 })));
  for (let i = 1; i <= merged.length; i++)
    for (let j = 0; j <= heads.length; j++) {
      const ways = [{ v: best[i - 1]![j]!.v + drop, pick: 1 }, ...(j ? [{ v: best[i]![j - 1]!.v, pick: 2 }, { v: best[i - 1]![j - 1]!.v + cost(merged[i - 1]!, heads[j - 1]!), pick: 3 }] : [])];
      best[i]![j] = ways.reduce((m, w) => (w.v < m.v ? w : m));
    }
  const of = new Map<number, Col>();
  for (let [i, j] = [merged.length, heads.length]; i > 0; ) {
    const { pick } = best[i]![j]!;
    if (pick === 3) of.set(--j, merged[--i]!);
    else if (pick === 2) j--;
    else i--;
  }
  const key = heads.findIndex((p) => p.s === seat);
  const keys = of.get(key)?.list ?? [];
  // 부호나 도면 번호가 둘은 있어야 표다. 줄이 하나뿐인 표는 개수나 이름의 칸까지 있어야 한다
  const named = keys.filter((p) => (own === 'number' ? /\d/.test(p.s.w.text) : marksIn(p.s.w.text).length));
  if (!named.length || (named.length < 2 && heads.filter((p) => ['mark', 'count', 'total', 'name', 'number'].includes(headRole(p.s.w.text) ?? '')).length < 2) || 2 * named.length < keys.length) return null;
  // 부호의 글이 없는 줄은 앞 줄을 이어 적은 것이다
  const kept = new Set(keys.map((p) => p.row));
  const out: Seat[][][] = [];
  const line2 = new Map<number, number>();
  for (let r = 0; r < rows.length; r++) {
    if (kept.has(r)) out.push(heads.map(() => []));
    if (out.length) line2.set(r, out.length - 1);
  }
  for (const [j, c] of of) for (const p of c.list.sort((a, b) => a.row - b.row || a.l - b.l)) ((i) => i !== undefined && out[i]![j]!.push(p.s))(line2.get(p.row));
  const used = [...heads, ...[...of.values()].flatMap((c) => c.list)];
  const rect = used.reduce<Rect>((m, p) => [Math.min(m[0], p.l), Math.min(m[1], p.s.y), Math.max(m[2], p.r), Math.max(m[3], p.s.y)], [Infinity, Infinity, -Infinity, -Infinity]);
  return { heads: heads.map((p) => ({ text: p.s.w.text.trim(), role: headRole(p.s.w.text) })), rows: out, rect: [rect[0] - 0.5 * h, rect[1] - h, rect[2] + 0.5 * h, rect[3] + h] };
}
