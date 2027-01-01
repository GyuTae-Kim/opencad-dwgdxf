/**
 * 블록 속성의 번호를 이어서 매기기(ATTNUMBER — 829차. 화면을 모른다): 「S-12」에서 마지막 수를 번호로 보고, 앞뒤의 글자와 자릿수를 지켜 도면에 없는 다음 번호를 낸다. 덮는 범위가 더한 기호(app/covermore.ts)와 함께 쓴다.
 * AutoCAD에 같은 명령이 없어(TCOUNT는 문자에만 매긴다) 규칙은 모두 정한 것이다
 *  - 어느 속성이 번호인지는 정하지 않는다: 수가 든 속성들을 쓰인 값과 함께 보이고 사람이 고른다
 *  - 태그와 앞뒤의 글자가 같은 것끼리 한 벌이다. 어느 블록의 것이든, 다른 블록 안에 든 것까지 본다. 앞의 0은 견주지 않는다: S-2와 S-02는 같은 번호다
 *  - 이어서 매길 때는 그 벌의 가장 큰 번호 다음부터다. 지워져 빈 번호를 다시 쓰지 않는다
 * 일의 양: 블록 참조의 수, 차례를 지을 때는 고른 수 × log
 */
import type { AttribEntity, CadDocument, InsertEntity } from '../../core/model';
import type { EditOp } from '../session';
import { cloneEntity } from '../session';
import { attribColumns, attribText } from './attout';

export interface Num {
  head: string;
  digits: string;
  tail: string;
}
/** 마지막 수. 없으면 null */
export function numIn(text: string): Num | null {
  const m = /\d+(?=\D*$)/.exec(text);
  return m ? { head: text.slice(0, m.index), digits: m[0], tail: text.slice(m.index + m[0].length) } : null;
}
export const numText = (n: Num, v: bigint): string => n.head + String(v).padStart(n.digits.length, '0') + n.tail;
const flat = (s: string): string => s.normalize('NFKC').replace(/\s+/g, ' ').trim().toUpperCase();
const seriesOf = (n: Num): string => `${flat(n.head)}\n${flat(n.tail)}`;
const attribOf = (e: InsertEntity, tag: string): AttribEntity | undefined => attribColumns(e).find((c) => c.column === tag)?.attrib;
export const valueOf = (e: InsertEntity, tag: string): string | null => ((a) => (a ? attribText(a) : null))(attribOf(e, tag));

export interface TagChoice {
  tag: string;
  /** 그 속성에 수가 든 블록의 수와, 그 속성이 있는 블록의 수 */
  n: number;
  of: number;
  /** 쓰인 값 몇 가지 */
  like: string[];
}
/** 속성들: 수가 든 것이 많은 차례 */
export function tagsIn(list: readonly InsertEntity[]): TagChoice[] {
  const by = new Map<string, TagChoice>();
  for (const e of list)
    for (const { column, attrib } of attribColumns(e)) {
      const t = by.get(column) ?? { tag: column, n: 0, of: 0, like: [] };
      by.set(column, t);
      const v = attribText(attrib);
      t.of++;
      if (!numIn(v)) continue;
      t.n++;
      if (t.like.length < 3 && !t.like.includes(v)) t.like.push(v);
    }
  return [...by.values()].sort((a, b) => b.n - a.n);
}

/** 도면에 쓰인 번호들: 벌마다 번호 → 그 번호의 블록 참조들 */
export interface Used {
  series: Map<string, Map<bigint, { text: string; on: string[] }>>;
}
/** skip = 다시 매길 것들: 그 번호는 비는 셈이다 */
export function usedIn(doc: CadDocument, tag: string, skip: ReadonlySet<string> = new Set()): Used {
  const series: Used['series'] = new Map();
  for (const b of doc.blocks.values())
    for (const e of b.entities) {
      if (e.type !== 'INSERT' || !e.attribs.length || skip.has(e.handle)) continue;
      const v = valueOf(e, tag);
      const n = v === null ? null : numIn(v);
      if (!n) continue;
      const key = seriesOf(n);
      let s = series.get(key);
      if (!s) series.set(key, (s = new Map()));
      const no = BigInt(n.digits);
      const had = s.get(no);
      if (had) had.on.push(e.handle);
      else s.set(no, { text: v!, on: [e.handle] });
    }
  return { series };
}
/** 둘 넘게 쓰인 번호들 */
export const twinsIn = (used: Used): { text: string; on: string[] }[] => [...used.series.values()].flatMap((s) => [...s.entries()].filter(([, x]) => x.on.length > 1).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, x]) => x));
/** 그 벌의 가장 큰 번호 다음. 그 벌이 없으면 그 값 그대로. 자릿수는 그 값의 것이다 */
export function nextOf(used: Used, like: string): string | null {
  const n = numIn(like);
  if (!n) return null;
  const s = used.series.get(seriesOf(n));
  if (!s?.size) return like;
  return numText(n, [...s.keys()].reduce((m, v) => (v > m ? v : m), -1n) + 1n);
}
/** first부터 n개. 이미 쓰인 번호는 건너뛴다. 수가 없는 글이면 null */
export function runFrom(used: Used, first: string, n: number): string[] | null {
  const like = numIn(first);
  if (!like) return null;
  const s = used.series.get(seriesOf(like));
  const out: string[] = [];
  for (let v = BigInt(like.digits); out.length < n; v++) if (!s?.has(v)) out.push(numText(like, v));
  return out;
}

export type Order = 'pick' | 'rows' | 'cols';
/** 그림의 네모(도면 단위) */
export interface Spot {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** 차례대로. rows = 위의 줄부터 왼쪽에서 오른쪽으로, cols = 왼쪽의 열부터 위에서 아래로. 줄의 첫 것과 그림의 크기의 절반보다 덜 어긋난 것이 한 줄이다 */
export function inOrder<T>(list: readonly T[], spotOf: (x: T) => Spot, order: Order): T[] {
  if (order === 'pick') return [...list];
  const all = list.map((x) => ((b) => ({ x, along: order === 'rows' ? (b.x0 + b.x1) / 2 : -(b.y0 + b.y1) / 2, over: order === 'rows' ? -(b.y0 + b.y1) / 2 : (b.x0 + b.x1) / 2, size: order === 'rows' ? b.y1 - b.y0 : b.x1 - b.x0 }))(spotOf(x)));
  all.sort((a, b) => a.over - b.over);
  const rows: (typeof all)[] = [];
  for (const a of all) {
    const row = rows.at(-1);
    if (row && a.over - row[0]!.over <= Math.max(a.size, row[0]!.size) / 2) row.push(a);
    else rows.push([a]);
  }
  return rows.flatMap((r) => r.sort((a, b) => a.along - b.along).map((a) => a.x));
}

/** 속성에 번호를 적는 작업. 그대로인 것은 빼고, 여러 줄 속성이면 그 글도 바꾼다 */
export function numberOps(list: readonly { e: InsertEntity; to: string }[], tag: string, ownerOf: (handle: string) => string | null): EditOp[] {
  return list.flatMap(({ e, to }): EditOp[] => {
    const block = ownerOf(e.handle);
    if (!block || valueOf(e, tag) === null || valueOf(e, tag) === to) return [];
    const after = cloneEntity(e);
    const a = attribOf(after, tag)!;
    a.text = to;
    if (a.mtext) a.mtext.text = to;
    delete a.dwgRaw;
    delete after.dwgRaw;
    return [{ kind: 'modify', block, before: e, after }];
  });
}

/** all = 고른 것을 모두 다시, rest = 번호가 없거나 다른 것과 겹친 것만. 겹친 것들 가운데서는 도면의 고르지 않은 것, 그다음은 차례가 앞선 것이 번호를 지킨다 */
export type What = 'all' | 'rest';
export interface NumPlan {
  /** 매길 첫 번호. 모르면 빈 글: 사람이 넣는다 */
  first: string;
  rows: { e: InsertEntity; from: string; to: string }[];
  /** 도면 전체에서 지금 겹친 번호들 */
  twins: { text: string; on: string[] }[];
}
/** list = 차례대로 놓은 블록들. first = 사람이 넣은 첫 번호. 수가 없는 글이면 null */
export function planNumbers(doc: CadDocument, list: readonly InsertEntity[], tag: string, what: What, first: string | null): NumPlan | null {
  const mine = list.filter((e) => valueOf(e, tag) !== null);
  const all = usedIn(doc, tag);
  const others = usedIn(doc, tag, new Set(mine.map((e) => e.handle)));
  const kept = new Map<string, Set<bigint>>();
  const todo = what === 'all' ? mine : mine.filter((e) => {
    const n = numIn(valueOf(e, tag)!);
    if (!n) return true;
    const [key, no] = [seriesOf(n), BigInt(n.digits)];
    const had = kept.get(key) ?? new Set();
    if (others.series.get(key)?.has(no) || had.has(no)) return true;
    kept.set(key, had.add(no));
    return false;
  });
  const used = usedIn(doc, tag, new Set(todo.map((e) => e.handle)));
  // 고른 것에 가장 많이 쓰인 벌을 따른다
  const sets = new Map<string, { n: Num; no: bigint; text: string }[]>();
  for (const e of mine) ((text, n) => n && ((k) => sets.set(k, [...(sets.get(k) ?? []), { n, no: BigInt(n.digits), text }]))(seriesOf(n)))(valueOf(e, tag)!, numIn(valueOf(e, tag)!));
  const most = [...sets.values()].reduce<{ n: Num; no: bigint; text: string }[]>((m, l) => (l.length > m.length ? l : m), []);
  const low = most.reduce<(typeof most)[number] | null>((m, x) => (!m || x.no < m.no ? x : m), null);
  const start = first ?? (!low ? '' : what === 'all' ? low.text : nextOf(all, low.text)!);
  const run = start ? runFrom(used, start, todo.length) : todo.map(() => '');
  return run && { first: start, rows: todo.map((e, i) => ({ e, from: valueOf(e, tag)!, to: run[i]! })), twins: twinsIn(all) };
}
