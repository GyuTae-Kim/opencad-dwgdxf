/**
 * 도면에 놓인 기구들: 블록과, 기호 세기에서 두른 기호(전기 회로 822차에서 옮김 — 조도 계산 823차와 함께 쓴다). 어느 것이 기구인지는 부르는 쪽이 정한다
 *  - 이보다 큰 블록(HUGE)은 기구가 아니라 도면의 조각이다: 안에 든 블록을 본다
 *  - 작은 블록 안에 든 블록과 기호는 따로 낸다(823차): 책상 속의 콘센트처럼 속에 든 기구를 하나씩 셀지는 openUp이 정한 대로다
 */
import { MODEL_SPACE, type Vec2, tableKey } from '../core/model';
import { hullOf } from '../edit/circuit/net';
import { isElevMark, isTileMark } from '../edit/elev/name';
import type { Ink } from '../edit/plandim/axes';
import { far, sub } from '../edit/runs/plane';
import { ownMarks, placer, sameTurned } from '../edit/symbol/find';
import type { DocState } from './docstate';
import type { Picker } from './pick';
import { gather } from './pointgather';
import type { SymbolCount } from './symbolcount';

/** 이보다 큰 블록은 기구가 아니라 도면의 조각이다: 안에 든 블록을 본다(mm) */
export const HUGE = 3000;
/** 이름이 등인 것 */
export const LIGHT = /등(?:$|[^가-힣])|조명|LIGHT|LAMP|LED|LUMIN|DOWN.?L|다운라이트|FL\d|照明|灯|LEUCHTE/i;

/** 도면에 놓인 기구 하나 */
export interface Device {
  /** 핸들로 지은 이름표. 옮겨도 같다 */
  key: string;
  kind: string;
  /** mm, 가까운 데로 옮긴 자리 */
  at: Vec2;
  hull: Vec2[];
  tops: string[];
  layer: string;
  /** 제 x축과 y축이 도면에서 가리키는 쪽. 길이 1이 도면에서 몇 배인지까지. 모르면 없다 */
  axes?: [Vec2, Vec2];
  /** 축이 그림의 방향을 말하지 않는다(825차): 동적 블록 안에서 돌았거나, 돌려도 같은 모양의 기호 */
  turned?: true;
  /** 속을 연 블록에서 나왔으면 그 블록(823차) */
  inside?: Device;
}
export interface Devices {
  /** 하나로 센 블록들과, 블록 밖에 선으로 그린 기호들 */
  list: Device[];
  /** 작은 블록마다 그 바로 안의 블록과 기호들 */
  nest: Map<string, Device[]>;
  names: Map<string, string>;
  /** 그 길의 선이 기구의 것인지 */
  own: (on: readonly string[] | null | undefined) => boolean;
}
const wide = (d: Pick<Device, 'hull'>): number => ((b) => Math.hypot(b[2]! - b[0]!, b[3]! - b[1]!))(d.hull.reduce((b, p) => [Math.min(b[0]!, p.x), Math.min(b[1]!, p.y), Math.max(b[2]!, p.x), Math.max(b[3]!, p.y)], [Infinity, Infinity, -Infinity, -Infinity]));
const areaOf = (h: readonly Vec2[]): number => Math.abs(h.reduce((n, p, i) => ((q) => n + p.x * q.y - p.y * q.x)(h[(i + 1) % h.length]!), 0)) / 2;

/** to = 도면의 자리를 mm로. legend = 범례에 든 객체. sym = 찾기를 마친 기호 세기 */
export function devicesIn(st: DocState, picker: Picker, ink: Ink, legend: ReadonlySet<string>, sym: SymbolCount | null, to: (p: Vec2) => Vec2): Devices {
  const { doc } = st;
  const tops = doc.blocks.get(MODEL_SPACE)?.entities ?? [];
  const found = gather(st, picker, tops, { kinds: new Set(['block'] as const), inner: true }, (e) => legend.has(e.handle) || isElevMark(e) || isTileMark(e)).filter((f) => !f.block.startsWith('*') && !((doc.blocks.get(tableKey(f.block))?.flags ?? 0) & 12));
  // 여러 벌 삽입의 칸은 안에 든 것의 길에 적히는 꼴로
  const keyOf = (src: string): string => src.replace(/#(\d+)$/, (_, n: string) => (Number(n) ? `@${Number(n) >> 16},${Number(n) & 65535}` : ''));
  const pts = new Map<string, Vec2[]>(found.map((f) => [keyOf(f.src), []]));
  const put = (on: readonly string[] | null | undefined, list: readonly Vec2[]): void => {
    for (let i = 1; on && i < on.length; i++) pts.get(on.slice(0, i).join('/'))?.push(...list);
  };
  for (const s of ink.strokes) put(s.on, [s.a, s.b].map(to));
  for (const b of ink.bends) put(b.on, b.pts.map(to));
  for (const f of ink.fills) put(f.on, f.ring.map(to));
  const like = new Map<string, { hull: Vec2[]; at: Vec2 }>();
  const blocks = found.map((f): Device => {
    const key = keyOf(f.src);
    const at = to(f);
    const hull = hullOf(pts.get(key)!);
    if (hull.length > 1 && !like.has(f.block)) like.set(f.block, { hull, at });
    return { key, kind: `b:${f.block}`, at, hull, tops: [key.split(/[/@]/)[0]!], layer: f.layer, ...(f.axes ? { axes: f.axes } : {}), ...(f.turned ? { turned: f.turned } : {}) };
  });
  // 여러 벌 삽입의 칸과 외부 참조 안의 것은 선마다의 길이 없다: 같은 블록의 둘레를 옮겨 쓴다
  for (const d of blocks) if (d.hull.length < 2) ((x) => (d.hull = x ? x.hull.map((p) => ({ x: p.x - x.at.x + d.at.x, y: p.y - x.at.y + d.at.y })) : [d.at]))(like.get(d.kind.slice(2)));
  /** 그 블록을 담은 가장 가까운 블록 */
  const upOf = (key: string): string | null => {
    for (let i = key.lastIndexOf('/'); i > 0; i = key.lastIndexOf('/', i - 1)) if (pts.has(key.slice(0, i))) return key.slice(0, i);
    return null;
  };
  const parents = new Set(blocks.flatMap((d) => upOf(d.key) ?? []));
  const open = new Set(blocks.filter((d) => parents.has(d.key) && wide(d) > HUGE).map((d) => d.key));
  const free = (d: Device): boolean => {
    for (let up = upOf(d.key); up; up = upOf(up)) if (!open.has(up)) return false;
    return true;
  };
  // 도면의 테두리처럼 큰 블록은 기구가 아니고, 그 안의 선은 배선일 수 있다
  const small = blocks.filter((d) => !open.has(d.key) && wide(d) <= HUGE && free(d));
  const inside = new Set(small.map((d) => d.key));
  const byKey = new Map(blocks.map((d) => [d.key, d]));
  const nest = new Map<string, Device[]>();
  const into = (up: string, d: Device): void => void ((l) => (l ? l.push(d) : nest.set(up, [d])))(nest.get(up));
  for (const d of blocks) if (!inside.has(d.key) && !open.has(d.key)) ((up) => up && !open.has(up) && into(up, d))(upOf(d.key));
  const within = (on: readonly string[]): boolean => on.some((_, i) => i > 0 && inside.has(on.slice(0, i).join('/')));
  // --- 블록이 아닌 기호 --------------------------------------------------------------------
  const drawn = new Set<string>();
  const signs = (sym?.seen ?? []).flatMap(({ kept, sym: s, hits }) => ((turned) => hits.flatMap((h): Device[] => {
    const own = ownMarks(sym!.marks, s, h).map((i) => sym!.marks[i]!);
    const p = placer(s, h);
    const hs = own.flatMap((m) => m.on[0] ?? []).sort();
    const held = own.find((m) => within(m.on));
    const [o, u, v] = [p.p(s.from), p.p({ x: s.from.x + 1, y: s.from.y }), p.p({ x: s.from.x, y: s.from.y + 1 })];
    const d: Device = { key: `s:${kept.id}:${held ? held.on.join('/') : (hs[0] ?? `${h.to.x},${h.to.y}`)}`, kind: `s:${kept.id}`, at: to(h.to), hull: hullOf(s.hull.map((q) => to(p.p(q)))), tops: [...new Set(hs)], layer: h.layer, axes: [sub(u, o), sub(v, o)], ...(turned ? { turned } : {}) };
    // 같은 모양을 블록으로도 넣었으면 그것은 블록으로 센다. 더 큰 블록에 그려 넣은 것이면 속의 기구다(823차)
    if (held) {
      const box = byKey.get(upOf(held.on.join('/')) ?? '');
      if (box && areaOf(d.hull) < 0.5 * areaOf(box.hull)) into(box.key, d);
      return [];
    }
    for (const m of own) for (const top of m.k === 'a' && m.tops ? m.tops : [m.on.join('/')]) drawn.add(top);
    return [d];
  }))(sameTurned(s) || undefined));
  return {
    list: [...small, ...signs], nest,
    names: new Map([...blocks.map((d) => [d.kind, d.kind.slice(2)] as const), ...(sym?.seen ?? []).map((s) => [`s:${s.kept.id}`, s.kept.name] as const)]),
    own: (on) => !!on && (drawn.has(on.join('/')) || drawn.has(on[0]!) || within(on)),
  };
}

/** 속을 열 종류의 블록을 그 안의 것들로 바꾼 목록과, 연 블록들. 속의 블록도 열 종류면 그 속까지 */
export function openUp({ list, nest }: Pick<Devices, 'list' | 'nest'>, opens: (d: Device) => boolean): { list: Device[]; outer: { d: Device; holds: Device[] }[] } {
  const outer: { d: Device; holds: Device[] }[] = [];
  const spread = (d: Device, top: Device | null): Device[] => {
    const kids = nest.get(d.key);
    if (!kids?.length || !opens(d)) return [top ? { ...d, inside: top } : d];
    const holds = kids.flatMap((k) => spread(k, top ?? d));
    if (!top) outer.push({ d, holds });
    return holds;
  };
  return { list: list.flatMap((d) => spread(d, null)), outer };
}
/** 그 블록 안에 든 것들의 종류. 속의 속까지 */
export function kindsIn({ nest }: Pick<Devices, 'nest'>, d: Device): Set<string> {
  const out = new Set<string>();
  const walk = (key: string): void => (nest.get(key) ?? []).forEach((k) => (out.add(k.kind), walk(k.key)));
  walk(d.key);
  return out;
}
/** 둘레의 가운데: 제 축으로 잰 네모의 가운데라, 돌려 놓아도 같은 데다 */
export function centreOf(d: Pick<Device, 'at' | 'hull' | 'axes'>): Vec2 {
  if (d.hull.length < 2) return d.at;
  const u = d.axes && far(d.axes[0], { x: 0, y: 0 }) > 0 ? ((l) => ({ x: d.axes![0].x / l, y: d.axes![0].y / l }))(Math.hypot(d.axes[0].x, d.axes[0].y)) : { x: 1, y: 0 };
  const b = d.hull.reduce((m, p) => ((s, t) => [Math.min(m[0]!, s), Math.min(m[1]!, t), Math.max(m[2]!, s), Math.max(m[3]!, t)])(p.x * u.x + p.y * u.y, p.y * u.x - p.x * u.y), [Infinity, Infinity, -Infinity, -Infinity]);
  const [s, t] = [(b[0]! + b[2]!) / 2, (b[1]! + b[3]!) / 2];
  return { x: s * u.x - t * u.y, y: s * u.y + t * u.x };
}
