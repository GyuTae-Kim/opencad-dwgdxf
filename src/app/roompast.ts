/**
 * 방 면적표의 앞 목록과 지금 목록을 견주는 셈(779차): 앞 도면의 자리를 지금 도면의 자리로 옮기기, 줄마다의 판정, 앞뒤 넓이의 CSV. 화면과 앱을 모른다.
 * AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다.
 *
 * 줄마다의 판정은 자리의 모양(넓이 · 둘레 · 안쪽 도형 · 놓인 네모)과 도면에 적힌 이름으로 한다.
 *  - 같음: 모양이 같고 이름도 같다. 도면에서 이름 글만 없어졌으면 앞 이름을 두고 그렇다고 적는다
 *  - 이름이 달라짐: 모양은 같은데 도면의 이름이 다르다. 이름은 지금 도면의 것을 쓴다
 *  - 달라짐: 이름이 같고 자리가 겹치는데 모양이 다르다. 양쪽에 이름이 없으면 네모가 절반 넘게 겹칠 때만
 *  - 재는 법이 달라짐: 앞에는 마구리 없는 벽 끝을 막지 않고 쟀고(779차까지), 지금도 막지 않고 재면 앞과 같다. 도면은 그대로인데 벽 속을 빼 넓이가 준 것이다
 *  - 다른 방으로 보임: 그 밖의 닫힌 자리. 앞 값과 지금 값을 견주지 않고 따로 적는다. 사용자가 같은 방이라고 하면 「달라짐」이 된다
 *
 * 돌린 판(781차)은 지금 방을 앞 도면의 축으로 돌려 놓고 네모를 견준다. 비스듬히 돌린 방의 네모는 앞 네모를 돌린 것과 다르기 때문이다
 */
import type { ExtractResult } from '../edit/extract';
import { type Box, emptyBox, growBox } from '../edit/geom/math';
import type { KeptRoom, Shift } from './roomkeep';
import { type RoomUnits, exact, toM2 } from './rooms';
import type { Pt } from './view';

/** 도(반시계)의 cos과 sin. 90°의 배수는 꼭 맞는 수 */
export const turnOf = (deg: number): readonly [number, number] => (deg % 90 ? [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)] : ([[1, 0], [0, 1], [-1, 0], [0, -1]] as const)[(deg / 90) & 3]!);

export function shiftPt({ s, x, y, r }: Shift, p: Pt): Pt {
  if (!r) return { x: p.x * s + x, y: p.y * s + y };
  const [c, n] = turnOf(r);
  return { x: (p.x * c - p.y * n) * s + x, y: (p.x * n + p.y * c) * s + y };
}
/** 옮긴 네모. 돌렸으면 돌린 네모를 두른 네모 */
export function shiftBox(t: Shift, b: Box): Box {
  if (!t.r) return { minX: b.minX * t.s + t.x, minY: b.minY * t.s + t.y, maxX: b.maxX * t.s + t.x, maxY: b.maxY * t.s + t.y };
  const out = emptyBox();
  for (const [x, y] of [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]] as const) {
    const q = shiftPt(t, { x, y });
    growBox(out, q.x, q.y);
  }
  return out;
}

/** 견주는 이름: 전각과 반각 · 빈칸 · 대소문자를 가리지 않는다 */
export const nameKey = (s: string): string => s.normalize('NFKC').replace(/\s+/g, '').toLowerCase();

/** 지금 재어 본 자리 */
export interface NowRoom {
  raw: number;
  isles: { n: number; a: number };
  full: number;
  /** 바깥 고리를 꼭 맞게 두른 네모 */
  cover: Box;
  /** 바깥 고리를 -deg도 돌려 두른 네모: deg도 돌린 판에서 앞 도면의 축으로 본 것 */
  turned: (deg: number) => Box;
  /** 경계의 조각 수: 좌표를 반올림한 판에서 둘레가 어긋날 수 있는 만큼을 잰다 */
  bends: number;
  /** 도면에 적힌 이름 */
  drawn: string;
}

export const shapeOf = ({ a, loops, isles, per }: { a: number; per: number; isles: number; loops: readonly (readonly unknown[])[] }, cover: Box, turned: NowRoom['turned']): Omit<NowRoom, 'drawn'> => ({ raw: a, isles: { n: loops.length - 1, a: isles }, full: per, cover, turned, bends: loops.reduce((n, l) => n + l.length, 0) });

/** 앞 방의 네모와 지금 방의 네모를 한 축에 놓은 것: 돌린 판이면 앞 도면의 축 */
export function facing(was: Box, now: Pick<NowRoom, 'cover' | 'turned'>, t: Shift): [Box, Box] {
  if (!t.r) return [shiftBox(t, was), now.cover];
  return [shiftBox({ s: t.s, ...shiftPt({ s: 1, x: 0, y: 0, r: -t.r }, t) }, was), now.turned(t.r)];
}

const near = (a: number, b: number, k: number, more = 0): boolean => Math.abs(a - b) <= k * Math.max(Math.abs(a), Math.abs(b)) + more;
const sideOf = (b: Box): number => Math.max(b.maxX - b.minX, b.maxY - b.minY);

/** 좌표를 눈금 e로 반올림해 적은 판의 여유. 방의 크기에 견주어 하찮은 만큼까지만 믿는다 */
const looseOf = (e: number, raw: number): number => Math.min(e, 2.5e-4 * Math.sqrt(raw));

/** 놓인 자리와 방향은 보지 않고 넓이 · 둘레 · 안쪽 도형이 같은지. s = 앞 도면의 1이 지금 얼마인지, e = 기울인 판의 여유(Shift) */
export function sameSize(was: KeptRoom, now: Omit<NowRoom, 'drawn'>, s: number, e = 0): boolean {
  const k = s * s;
  const d = looseOf(e, now.raw);
  return (
    was.isles.n === now.isles.n &&
    // 점마다 눈금의 반까지 비킨다: 넓이는 둘레를 따라, 둘레는 변의 수를 따라 서로 지우며 쌓인다
    near(was.raw * k, now.raw, 1e-6, 0.5 * d * now.full) &&
    near(was.full * s, now.full, 1e-6, 1.5 * d * Math.sqrt(now.bends)) &&
    Math.abs(was.isles.a * k - now.isles.a) <= 1e-6 * now.raw + 0.5 * d * now.full
  );
}

/** 옮긴 자리에 같은 모양이 있는지. 네모는 크기의 1/4000까지(타원과 스플라인의 네모는 꺾은선으로 어림한 것이다) */
export function sameShape(was: KeptRoom, now: Omit<NowRoom, 'drawn'>, t: Shift): boolean {
  if (!sameSize(was, now, t.s, t.e)) return false;
  const [b, c] = facing(was.box, now, t);
  const slack = 2.5e-4 * sideOf(c) + 1e-11 * Math.max(Math.abs(c.maxX), Math.abs(c.maxY), Math.abs(c.minX), Math.abs(c.minY)) + 2 * looseOf(t.e ?? 0, now.raw);
  return [b.minX - c.minX, b.minY - c.minY, b.maxX - c.maxX, b.maxY - c.maxY].every((d) => Math.abs(d) <= slack);
}

/** 목록의 방들이 든 네모 */
export function planOf(rooms: readonly { box: Box }[]): Box {
  const b = emptyBox();
  for (const { box: q } of rooms) {
    growBox(b, q.minX, q.minY);
    growBox(b, q.maxX, q.maxY);
  }
  return b;
}

/** 두 네모가 겹친 만큼: 합친 넓이에 견줘, 그리고 작은 쪽에 견줘 */
export function overlap(a: Box, b: Box): { union: number; small: number } {
  const w = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const h = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  if (!(w > 0 && h > 0)) return { union: 0, small: 0 };
  const [p, q] = [a, b].map((r) => (r.maxX - r.minX) * (r.maxY - r.minY)) as [number, number];
  return { union: (w * h) / (p + q - w * h), small: (w * h) / Math.min(p, q) };
}

/**
 * same 같음, rule 재는 법이 달라짐, changed 달라짐, renamed 이름이 달라짐, other 다른 방으로 보임, gone 닫히지 않음, vague 벽 끝을 알 수 없어 재지 않음, merged 다른 줄과 한 자리,
 * back 앞에는 재지 못한 줄, fresh 앞 목록에 없던 줄
 */
export type Verdict = 'same' | 'rule' | 'changed' | 'renamed' | 'other' | 'gone' | 'vague' | 'merged' | 'back' | 'fresh';
/** 화면과 CSV에 적는 말 */
export const VERDICTS: Record<Verdict, string> = { same: '같음', rule: '재는 법이 달라짐', changed: '달라짐', renamed: '이름이 달라짐', other: '다른 방으로 보임', gone: '닫히지 않음', vague: '벽 끝을 알 수 없음', merged: '다른 줄과 한 자리', back: '앞에는 재지 못함', fresh: '앞 목록에 없음' };

/** 닫힌 자리 하나의 판정. scale = 앞 도면 단위 1이 지금 도면 단위로 얼마인지(두 도면의 단위에서) */
export function judge(was: KeptRoom, now: NowRoom, t: Shift, scale: number, sure: boolean): 'same' | 'changed' | 'renamed' | 'other' {
  const [a, b] = [nameKey(was.drawn), nameKey(now.drawn)];
  // 고친 이름이 도면에 적혔어도 같은 이름이다
  const named = a === b || (was.typed && nameKey(was.name) === b);
  if (sameShape(was, now, t)) {
    // 그림의 크기와 단위가 어긋나게 바뀌었으면 방의 크기가 달라진 것이다
    if (!near(scale, t.s, 1e-6)) return named || !b || sure ? 'changed' : 'other';
    return named || !b ? 'same' : 'renamed';
  }
  if (sure) return 'changed';
  const { union, small } = overlap(...facing(was.box, now, t));
  if (!named) return 'other';
  return union >= 0.5 || (b !== '' && small >= 0.9) ? 'changed' : 'other';
}

/** 견준 표의 한 줄. was · now는 도면의 지금 단위로 옮긴 넓이. 견줄 값이 없으면 null */
export interface PastRow {
  no: number;
  name: string;
  wasName: string;
  verdict: Verdict;
  was: number | null;
  now: number | null;
  /** 다른 줄과 한 자리인데 그 줄이 견준 줄이다: 앞 값을 합계에 넣는다 */
  joined: boolean;
  note: string;
}

const COMPARED: ReadonlySet<Verdict> = new Set(['same', 'rule', 'changed', 'renamed']);
const comparedRow = (r: PastRow): boolean => COMPARED.has(r.verdict) || r.joined;

/** 견준 방들의 앞 합과 지금 합, 견주지 못한 방들의 앞 합과 지금 합. 적은 글이 아니라 셈한 값을 더한다 */
export function pastTotals(rows: readonly PastRow[]): Record<'both' | 'rest', { n: number; was: number; now: number }> {
  const sum = (list: readonly PastRow[]) => list.reduce((s, r) => ({ n: s.n + 1, was: s.was + (r.was ?? 0), now: s.now + (r.now ?? 0) }), { n: 0, was: 0, now: 0 });
  return { both: sum(rows.filter(comparedRow)), rest: sum(rows.filter((r) => !comparedRow(r))) };
}

/** 앞뒤 넓이의 CSV: 순번 · 이름 · 앞 이름 · 앞 면적 · 지금 면적 · 차이 · 차이(%) · 판정 · 비고. 끝은 합계, 견주지 않은 방이 있으면 따로 한 줄 */
export function pastSheet(rows: readonly PastRow[], u: RoomUnits, word: (ko: string) => string): ExtractResult {
  const unit = u.mm === null ? u.abbr && `${u.abbr}²` : 'm²';
  const head = (ko: string): string => word(ko) + (unit ? ` (${unit})` : '');
  const area = (a: number | null): string => (a === null ? '' : exact(toM2(a, u) ?? a));
  const diff = (was: number | null, now: number | null): string[] => (was === null || now === null ? ['', ''] : [area(now - was), was > 0 ? exact(((now - was) / was) * 100) : '']);
  const { both, rest } = pastTotals(rows);
  return {
    columns: [word('순번'), word('이름'), word('앞 이름'), head('앞 면적'), head('지금 면적'), head('차이'), `${word('차이')} (%)`, word('판정'), word('비고')],
    rows: [
      ...rows.map((r) => [String(r.no), r.name, r.wasName, area(r.was), area(r.now), ...(COMPARED.has(r.verdict) ? diff(r.was, r.now) : ['', '']), word(VERDICTS[r.verdict]), r.note]),
      ['', word('합계'), '', area(both.was), area(both.now), ...diff(both.was, both.now), '', ''],
      ...(rest.n ? [['', word('견주지 않은 방'), '', area(rest.was), area(rest.now), '', '', '', '']] : []),
    ],
  };
}
