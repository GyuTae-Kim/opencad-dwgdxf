/**
 * 면마다의 포장 자재를 해치와 글과 선에서 읽는다(PAVEQTY — 828차). 읽은 것은 보이기만 하고, 어느 자재인지는 사람이 정한다. AutoCAD에 같은 기능이 없어 모두 정한 것이다
 *  - 해치: 무늬 · 배율 · 색 · 도면층이 같으면 같은 것이다. 단색 위에 무늬를 겹친 것은 무늬로 본다. 면을 다 덮지 않으면 모른다
 *  - 글: 면 안에 놓였거나 지시선이 가리키는 이름. 같은 해치의 면 하나에 이름이 적혔으면 나머지도 그 이름이고, 서로 다른 이름이 적혔으면 해치가 같아도 나눈다
 *  - 둘 다 없으면 그 면을 두른 선의 블록이나 도면층이다. 맨홀과 나무처럼 안에 든 도형이 대개 이것이다
 *  - 안에 홀로 든 도형까지 둘러싼 면의 해치가 그대로 덮었으면, 그 해치는 안의 것이 아니다: 맨홀 위로 무늬를 이어 그린 것이다
 *  - 한 면을 다른 해치 둘이 덮거나 다른 이름 둘이 적혔으면 겹쳐 그린 것이라 고르지 않는다
 * 일의 양: 면마다 뿌린 점 × 그 면에 걸친 해치의 변
 */
import type { Vec2 } from '../../core/model';
import { toSeg } from '../runs/plane';
import { type Area, inArea } from './net';

export interface Hatch {
  /** 바깥과 구멍의 고리들 */
  rings: Vec2[][];
  /** 같은 해치인지 견주는 글과, 사람에게 보이는 글 */
  key: string;
  say: string;
  solid: boolean;
  /** 블록 안의 것: 나무 기호의 칠처럼 면의 일부만 덮으면 자재가 아니다 */
  block: boolean;
}
export interface Word {
  p: Vec2;
  text: string;
  /** 글을 두른 네모: 해치가 글 둘레를 비운 데 */
  box: readonly Vec2[];
}
/** twin = 다른 해치 둘이나 다른 이름 둘, part = 해치가 일부만 덮음 */
export type Doubt = 'twin' | 'part';
export interface Read {
  key: string;
  /** 읽은 이름: 적힌 글이나, 무늬와 도면층 */
  say: string;
  from: 'hatch' | 'text' | 'line';
  why: Doubt | null;
}
const inRings = (rings: readonly (readonly Vec2[])[], p: Vec2): boolean => inArea({ loops: rings as Vec2[][] }, p);
type Box = [number, number, number, number];
export const boxOf = (l: readonly Vec2[]): Box => l.reduce<Box>((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
const apart = (a: Box, b: Box): boolean => a[0] > b[2] || b[0] > a[2] || a[1] > b[3] || b[1] > a[3];
export const nameKey = (s: string): string => s.normalize('NFKC').toUpperCase().replace(/\s+/g, '');

/** 면 안에 뿌린 점들: 고른 눈금과, 둘레를 따라 안쪽으로 조금 들어간 데 */
function spotsIn(a: Area): Vec2[] {
  const b = boxOf(a.loops[0]!);
  const out = [a.at];
  for (let i = 1; i < 8; i++) for (let k = 1; k < 8; k++) out.push({ x: b[0] + ((b[2] - b[0]) * i) / 8, y: b[1] + ((b[3] - b[1]) * k) / 8 });
  const inset = Math.min(a.wide / 4, 60);
  for (const l of a.loops)
    for (let i = 0, step = Math.max(1, Math.floor(l.length / 24)); i < l.length; i += step) {
      const [p, q] = [l[i]!, l[(i + 1) % l.length]!];
      const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      // 면은 고리의 왼쪽이다
      out.push({ x: (p.x + q.x) / 2 - ((q.y - p.y) / d) * inset, y: (p.y + q.y) / 2 + ((q.x - p.x) / d) * inset });
    }
  // 눈금이 꼭 변에 놓이면 어느 쪽인지 끝자리가 정한다: 변에서 조금 떨어진 점만
  const least = Math.min(a.wide / 8, 5);
  return out.filter((p, n) => inArea(a, p) && (!n || a.loops.every((l) => l.every((q, i) => toSeg(p, q, l[(i + 1) % l.length]!).d > least))));
}

/** 면마다 해치와 글에서 읽은 것. 없으면 null. 첫째(바깥)는 늘 null이다 */
export function readAreas(areas: readonly Area[], hatches: readonly Hatch[], words: readonly Word[]): (Read | null)[] {
  const boxes = areas.map((a, i): Box => (i ? boxOf(a.loops[0]!) : [0, 0, -1, -1]));
  const over = hatches.map((h) => boxOf(h.rings.flat()));
  const labels = words.map((w) => ({ w, box: boxOf(w.box) }));
  const names = areas.map((): string[] => []);
  for (const { w } of labels) {
    const k = areas.findIndex((a, i) => i > 0 && w.p.x >= boxes[i]![0] && w.p.x <= boxes[i]![2] && w.p.y >= boxes[i]![1] && w.p.y <= boxes[i]![3] && inArea(a, w.p));
    if (k > 0 && !names[k]!.some((n) => nameKey(n) === nameKey(w.text))) names[k]!.push(w.text);
  }
  const laid = areas.map((a, i): { h: Hatch; whole: boolean }[] => {
    if (!i) return [];
    const near = hatches.filter((_, k) => !apart(boxes[i]!, over[k]!));
    if (!near.length) return [];
    const texts = labels.filter((l) => l.w.box.length > 2 && !apart(l.box, boxes[i]!));
    const all = spotsIn(a);
    const free = all.filter((p) => !texts.some(({ w }) => inRings([w.box], p) || w.box.some((q, k) => toSeg(p, q, w.box[(k + 1) % w.box.length]!).d < 60)));
    const pts = free.length ? free : all;
    return near.flatMap((h) => {
      const n = pts.reduce((m, p) => m + Number(inRings(h.rings, p)), 0) / (pts.length || 1);
      return n < 0.03 || (n < 0.97 && h.block) ? [] : [{ h, whole: n >= 0.97 }];
    });
  });
  const own = [...laid];
  const comps = new Map(areas.flatMap((a, i) => a.inner.map((x) => [x.comp, i] as const)));
  for (const [i, a] of areas.entries()) {
    const up = i ? comps.get(a.comp) : undefined;
    if (up !== undefined) own[i] = laid[i]!.filter((x) => !laid[up]!.some((y) => y.h === x.h && y.whole));
  }
  // 같은 해치에 적힌 이름들
  const said = new Map<string, string[]>();
  const main = own.map((l) => {
    const some = l.filter((x) => !x.h.solid);
    return some.length ? some : l;
  });
  main.forEach((l, i) => {
    if (new Set(l.map((x) => x.h.key)).size === 1 && names[i]!.length === 1) ((had) => !had.some((n) => nameKey(n) === nameKey(names[i]![0]!)) && said.set(l[0]!.h.key, [...had, names[i]![0]!]))(said.get(l[0]!.h.key) ?? []);
  });
  return areas.map((_, i): Read | null => {
    const [l, text] = [main[i]!, names[i]!];
    if (l.length) {
      const { key, say } = l[0]!.h;
      const all = said.get(key) ?? [];
      const why: Doubt | null = l.some((x) => x.h.key !== key) ? 'twin' : l.some((x) => x.whole) ? null : 'part';
      if (why) return { key: `?${i}`, say: [...new Set(l.map((x) => x.h.say)), ...text].join(' + '), from: 'hatch', why };
      if (all.length === 1) return { key: `h:${key}`, say: all[0]!, from: 'hatch', why: null };
      return text.length === 1 && all.length ? { key: `h:${key}|${nameKey(text[0]!)}`, say: text[0]!, from: 'hatch', why: null } : { key: `h:${key}|`, say, from: 'hatch', why: null };
    }
    if (!text.length) return null;
    return text.length > 1 ? { key: `?${i}`, say: text.join(' + '), from: 'text', why: 'twin' } : { key: `t:${nameKey(text[0]!)}`, say: text[0]!, from: 'text', why: null };
  });
}
