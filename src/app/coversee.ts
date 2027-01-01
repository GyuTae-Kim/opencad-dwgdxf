/**
 * 카메라에 보이는 데의 값과 차례(COVERAGE — 825차). 셈은 edit/cover/sight.ts, 방과 기호는 cover.ts
 *  - 보는 쪽은 블록의 축(돌림 · 거울 · 배율 · 담은 블록의 돌림까지)에, 사람이 넣은 「그림에서 보는 쪽」을 얹은 것이다. 동적 블록 안에서 돌린 그림과 돌려도 같은 모양의 기호는 축이 쪽을 말하지 않으므로, 그 기호마다 사람이 넣을 때까지 셈에 넣지 않는다
 *  - 기호 하나의 보는 쪽을 고치면 그 블록의 축에서 잰 각으로 둔다: 블록을 돌리면 함께 돈다. 축을 믿지 못하는 기호는 모양이 달라지면 다시 묻는다
 *  - 각 · 거리 · 높이는 사람이 넣은 것만 쓴다. 하나라도 비었으면 셈하지 않는다
 */
import type { Vec2 } from '../core/model';
import { type EyeSet, type See } from '../edit/cover/mark';
import { type Eye, type Gaze, alongLine, sees } from '../edit/cover/sight';
import { type Space, cellAt } from '../edit/cover/space';
import { far, sub, unit } from '../edit/runs/plane';
import type { Device } from './devices';

const DEG = Math.PI / 180;
/** high = 다는 높이가 보려는 높이보다 낮음, flat = 높이에서 셈하는데 가로로 보는 각이 180°부터 */
export type EyeLack = 'face' | 'fov' | 'near' | 'up' | 'low' | 'down' | 'tall' | 'high' | 'flat';
/** 그 종류의 값: 따로 넣지 않은 것은 함께 쓰는 값 */
export const eyeSet = ({ kinds, ...own }: See, kind: string): EyeSet => ({ ...own, ...kinds[kind] });

/** 그 종류에서 비었거나 셈할 수 없는 값들. faced = 보는 쪽을 물을 기호가 있는지 */
export function eyeLacks(see: See, kind: string, faced: boolean): EyeLack[] {
  const v = eyeSet(see, kind);
  const need: EyeLack[] = [...(faced ? ['face' as const] : []), 'fov', ...(see.by === 'near' ? ['near' as const] : (['up', 'low', 'down', 'tall'] as const))];
  const out = need.filter((k) => v[k as keyof EyeSet] === null);
  if (see.by === 'tilt') {
    if (v.up !== null && v.low !== null && v.up <= v.low) out.push('high');
    if (v.fov !== null && v.fov >= 180) out.push('flat');
  }
  return out;
}

/** 축을 믿지 못하는 기호의 그때 모양: 옮겨도 같고, 돌리거나 바꾸면 달라진다 */
export const shapeSig = (d: Pick<Device, 'hull' | 'at'>): string => d.hull.slice(0, 12).map((p) => `${Math.round((p.x - d.at.x) / 10)},${Math.round((p.y - d.at.y) / 10)}`).join(' ');
/** 그림에서 a(도)인 쪽이 도면에서 가리키는 각(라디안) */
const turnedBy = (d: Pick<Device, 'axes'>, a: number): number => {
  const [u, v] = d.axes ?? [{ x: 1, y: 0 }, { x: 0, y: 1 }];
  const [c, s] = [Math.cos(a * DEG), Math.sin(a * DEG)];
  return Math.atan2(c * u.y + s * v.y, c * u.x + s * v.x);
};
/** 도면에서 t(라디안)인 쪽이 그림에서는 몇 도인지 */
function localOf(d: Pick<Device, 'axes'>, t: number): number {
  const [u, v] = d.axes ?? [{ x: 1, y: 0 }, { x: 0, y: 1 }];
  const k = u.x * v.y - u.y * v.x;
  const [x, y] = [Math.cos(t), Math.sin(t)];
  return k ? Math.atan2((u.x * y - u.y * x) / k, (x * v.y - y * v.x) / k) / DEG : t / DEG;
}
/** 그 기호가 보는 쪽(도면의 라디안). 모르면 null */
export function lookOf(see: See, d: Device): number | null {
  const own = see.turned.find((t) => t.k === d.key);
  if (own && (!own.sig || own.sig === shapeSig(d))) return turnedBy(d, own.a);
  const { face } = eyeSet(see, d.kind);
  return d.turned || !d.axes || face === null ? null : turnedBy(d, face);
}
/** 그 기호가 도면에서 deg(도)인 쪽을 본다고 정한다. null이면 정한 것을 버린다 */
export function aim(see: See, d: Device, deg: number | null): See['turned'] {
  const rest = see.turned.filter((t) => t.k !== d.key);
  return deg === null ? rest : [...rest, { k: d.key, a: Math.round(localOf(d, deg * DEG) * 1e6) / 1e6, sig: d.turned || !d.axes ? shapeSig(d) : '' }];
}
/** 도(0 ~ 360) */
export const degOf = (t: number): number => ((d) => (d > 359.9999 ? 0 : d))((((t / DEG) % 360) + 360) % 360);

/** 눈의 꼴. 값은 모두 있어야 한다(eyeLacks) */
export function eyeOf(see: See, kind: string, p: Vec2, dir: number, metres: number): Eye {
  const v = eyeSet(see, kind);
  return { p, dir, fov: v.fov! * DEG, r: metres * 1000, near: see.by === 'near' ? v.near! * 1000 : null, tilt: see.by === 'tilt' ? { h: (v.up! - v.low!) * 1000, down: v.down! * DEG, tall: v.tall! * DEG } : null };
}

/** 문이나 고른 선 하나에서 보이는 길이(mm) */
export interface Watch {
  long: number;
  seen: number;
  /** 둘 넘게 보는 길이 */
  twice: number;
}
export type Part = 'all' | 'part' | 'none';
/** 끝의 2 mm는 귀에 걸린 것이다 */
export const partOf = (w: Watch): Part => (w.seen >= w.long - 2 ? 'all' : w.seen > 2 ? 'part' : 'none');
/** 벽의 면에 놓인 줄은 이만큼 떨어진 데에서 본다(mm) */
const OFF = 10;
/**
 * 줄들에서 보이는 길이. space가 없으면 a에서 b로 가는 왼쪽에서(방의 문) 본다. 있으면(고른 선) 두 쪽이 다 빈 데인 데는 그 줄에서, 벽의 면에 놓인 데는 방 쪽에서 본다
 */
export function watch(eyes: readonly (Gaze | null)[], list: readonly (readonly [Vec2, Vec2])[], space: Space | null = null): Watch {
  const out: Watch = { long: 0, seen: 0, twice: 0 };
  for (const [a, b] of list) {
    const u = unit(sub(b, a));
    const at = (s: number, k: number): Vec2 => ({ x: a.x + u.x * s - u.y * k, y: a.y + u.y * s + u.x * k });
    const long = far(a, b);
    const row = (k: number): { s0: number; s1: number; by: number[] }[] => alongLine(eyes, at(0, k), at(long, k));
    const rows = new Map((space ? [OFF, -OFF, 0] : [OFF]).map((k) => [k, row(k)]));
    const cuts = [...new Set([...rows.values()].flatMap((r) => r.flatMap((x) => [x.s0, x.s1])))].sort((p, q) => p - q);
    out.long += long;
    for (let i = 1; i < cuts.length; i++) {
      const m = (cuts[i - 1]! + cuts[i]!) / 2;
      const free = space ? [OFF, -OFF].filter((k) => cellAt(space, at(m, k)) >= 0) : [OFF];
      const n = free.length ? (rows.get(free.length > 1 ? 0 : free[0]!)!.find((x) => m > x.s0 && m < x.s1)?.by.length ?? 0) : 0;
      if (n) out.seen += cuts[i]! - cuts[i - 1]!;
      if (n > 1) out.twice += cuts[i]! - cuts[i - 1]!;
    }
  }
  return out;
}
/** 줄들에서 아직 보이지 않는 점들(827차 — 먼저 볼 줄을 고른 점으로): 10 cm마다, 재는 자리는 watch와 같다. w = 맡는 길이(mm) */
export function unseen(eyes: readonly (Gaze | null)[], list: readonly (readonly [Vec2, Vec2])[], space: Space | null = null): { p: Vec2; w: number }[] {
  return list.flatMap(([a, b]) => {
    const [u, long] = [unit(sub(b, a)), far(a, b)];
    const n = Math.max(1, Math.ceil(long / 100));
    return Array.from({ length: n + 1 }, (_, i) => Math.min(long - Math.min(2, long / 4), Math.max(Math.min(2, long / 4), (long * i) / n))).flatMap((s) => {
      const at = (k: number): Vec2 => ({ x: a.x + u.x * s - u.y * k, y: a.y + u.y * s + u.x * k });
      const free = space ? [OFF, -OFF].filter((k) => cellAt(space, at(k)) >= 0) : [OFF];
      const p = free.length ? at(free.length > 1 ? 0 : free[0]!) : null;
      return p && !eyes.some((g) => g && sees(g, p, true)) ? [{ p, w: long / (n + 1) }] : [];
    });
  });
}
/** 줄의 어느 곁이라도 빈 데인지 */
export const inSpace = (s: Space, list: readonly (readonly [Vec2, Vec2])[]): boolean => list.some(([a, b]) => ((u) => [OFF, -OFF].some((k) => cellAt(s, { x: (a.x + b.x) / 2 - u.y * k, y: (a.y + b.y) / 2 + u.x * k }) >= 0))(unit(sub(b, a))));
