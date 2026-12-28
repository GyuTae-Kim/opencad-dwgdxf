/**
 * 평면에서 말뚝을 찾는다(SLABQTY — 819차). mm로만 본다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 말뚝 = 일람표의 지름과 같은 동그라미. 부호나 그 지시선이 가리키는 것은 그 부호의 것이다
 *  - 부호가 없는 동그라미는, 말뚝이라고 말하는 도면층에 있거나 부호를 단 말뚝과 같은 도면층에 있고 그 지름의 말뚝이 일람표에 하나뿐일 때만 센다. 나머지는 자리를 말한다: 같은 지름의 기둥일 수도, 길이가 다른 말뚝일 수도 있다
 *  - 둥근 기초로 읽은 동그라미는 부르는 쪽이 뺀다
 * 일의 양: 동그라미마다 일람표의 말뚝의 수, 부호마다 그 곁의 동그라미
 */
import type { Vec2 } from '../../core/model';
import { Grid, far } from '../runs/plane';

export interface Disc {
  c: Vec2;
  r: number;
  layer: string;
  /** 도면층이 기둥이라고 말한다: 부호가 가리킬 때만 말뚝이다 */
  post?: boolean;
}
export interface PileSign {
  id: number;
  name: string;
  c: Vec2;
  h: number;
  tips: readonly Vec2[];
}
export interface PileType {
  name: string;
  dia: number;
}
export interface PileRead {
  /** sign = 부호의 차례. 부호 없이 센 것은 -1 */
  piles: { name: string; at: Disc; sign: number }[];
  /** 어느 말뚝인지 모르는 동그라미 */
  loose: Vec2[];
  bad: { sign: number; why: 'shape' | 'sizes' | 'many' | 'twin'; was: string }[];
}
/** 이름이 말뚝을 말하는지 */
export const isPileName = (n: string): boolean => /PILE|(?:^|[^A-Z])PHC(?![A-Z])|말뚝|파일|杭|桩|樁/.test(n.normalize('NFKC').toUpperCase());
const same = (d: number, dia: number): boolean => Math.abs(d - dia) <= Math.max(3, 0.01 * dia);

export function readPiles(all: readonly Disc[], signs: readonly PileSign[], types: readonly PileType[]): PileRead {
  const out: PileRead = { piles: [], loose: [], bad: [] };
  const big = types.reduce((m, t) => Math.max(m, t.dia), 0);
  const reachOf = (s: PileSign): number => (s.tips.length ? 100 : 3 * s.h + 300);
  const grid = new Grid<number>(signs.reduce((m, s) => Math.max(m, reachOf(s)), 2000) + big);
  // 두 번 그린 것은 하나다. 관의 안쪽 동그라미는 지름이 다르다
  const list: Disc[] = [];
  for (const d of all) {
    if (d.r * 2 < 100 || d.r > 2 * big || [...grid.near(d.c, d.c)].some((i) => far(list[i]!.c, d.c) < 20 && Math.abs(list[i]!.r - d.r) < 2)) continue;
    grid.put(list.push(d) - 1, d.c, d.c);
  }
  // 일람표의 지름과 같은 동그라미 속에 든 것은 그 관의 안쪽이다: 다른 말뚝의 지름과 같아도 말뚝이 아니다
  const inner = list.map((d) => [...grid.near(d.c, d.c)].some((i) => list[i]!.r > d.r + 2 && far(list[i]!.c, d.c) < 20 && types.some((t) => same(2 * list[i]!.r, t.dia))));
  const typesOf = (d: Disc): PileType[] => types.filter((t) => same(2 * d.r, t.dia));
  const owner = new Map<number, PileSign>();
  const torn = new Set<number>();
  for (const s of signs) {
    const dia = types.find((t) => t.name === s.name)!.dia;
    for (const p of s.tips.length ? s.tips : [s.c]) {
      const near = [...grid.near(p, p)].filter((i) => !inner[i]).map((i) => ({ i, d: Math.max(0, far(p, list[i]!.c) - list[i]!.r), fits: same(2 * list[i]!.r, dia) })).filter((x) => x.d <= reachOf(s)).sort((x, y) => +y.fits - +x.fits || x.d - y.d);
      const [one, two] = near;
      if (!one) out.bad.push({ sign: s.id, why: 'shape', was: '' });
      else if (!one.fits) out.bad.push({ sign: s.id, why: 'sizes', was: `\u03c6${Math.round(2 * list[one.i]!.r)}` });
      else if (two?.fits && two.d < 1.5 * one.d + 0.3 * s.h) out.bad.push({ sign: s.id, why: 'many', was: '' });
      else {
        const had = owner.get(one.i);
        if (had && had.name !== s.name) (torn.add(one.i), out.bad.push({ sign: had.id, why: 'twin', was: '' }, { sign: s.id, why: 'twin', was: '' }));
        else if (!had) owner.set(one.i, s);
      }
    }
  }
  const home = new Set([...owner.keys()].map((i) => list[i]!.layer));
  list.forEach((d, i) => {
    const s = owner.get(i);
    if (torn.has(i) || inner[i]) return;
    if (s) return void out.piles.push({ name: s.name, at: d, sign: s.id });
    const own = d.post ? [] : typesOf(d);
    if (!own.length) return;
    if (own.length === 1 && (home.has(d.layer) || isPileName(d.layer))) out.piles.push({ name: own[0]!.name, at: d, sign: -1 });
    else out.loose.push(d.c);
  });
  return out;
}
