/**
 * 방 면적표의 앞 목록 시험이 함께 쓰는 것(781 · 782차): 칸으로 지은 평면도를 시험이 손수 돌리고 옮겨 그리고, 앞 도면에서 재어 간직한 목록을 새 판에서 찾는다.
 * 앱은 고르기와 장면의 범위만 있는 가짜다
 */
import { beforeEach, expect } from 'vitest';
import { type CadDocument, type Entity, MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { unitSettings } from '../../src/core/units';
import { type RoomList, Rooms } from '../../src/app/roomcmd';
import { ROOMS_KEY, keptLists } from '../../src/app/roomkeep';
import { type Offer, findKept } from '../../src/app/roomrecall';
import { H, pickerOf, put } from './nestmodel';

// 이 파일을 부르는 시험마다 이 브라우저의 기록을 비우고 시작한다
beforeEach(() => localStorage.clear());

export type P = { x: number; y: number };
/** 앞 도면의 점을 새 판의 자리로: 거울(x를 뒤집음) → 돌림(도) → 크기 → 옮김 */
export interface Way {
  deg?: number;
  flip?: boolean;
  s?: number;
  x?: number;
  y?: number;
  /** 이름 글은 돌리지 않고 바로 세워 둔다(글의 왼쪽 아래가 따라간다) */
  up?: boolean;
  units?: number;
  /** 좌표를 이 눈금으로 반올림해 적는다 */
  grain?: number;
}
export const RIGHT: Record<number, [number, number]> = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], [-90]: [0, -1] };
export const go = ({ deg = 0, flip = false, s = 1, x = 0, y = 0, grain = 0 }: Way) => {
  const near = (v: number): number => (grain ? Math.round(v / grain) * grain : v);
  const [c, n] = RIGHT[deg] ?? [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return (p: P): P => ((u) => ({ x: near((u * c - p.y * n) * s + x), y: near((u * n + p.y * c) * s + y) }))(flip ? -p.x : p.x);
};
/** 방: 왼쪽 아래와 오른쪽 위, 이름. 이웃한 방은 벽을 겹쳐 그린다. 꺾인 방은 점을 이어 적는다 */
export type Cell = readonly [name: string, ...at: number[]];
export const base = (type: string) => ({ ...entityDefaults(), type, layer: '0', handle: H() });
export function draw(cells: readonly Cell[], way: Way = {}, doc = createNewDocument('metric')): CadDocument {
  const at = go(way);
  for (const [name, ...v] of cells) {
    const pts: P[] = v.length === 4 ? [[v[0], v[1]], [v[2], v[1]], [v[2], v[3]], [v[0], v[3]]].map(([x, y]) => ({ x: x!, y: y! })) : Array.from({ length: v.length / 2 }, (_, i) => ({ x: v[2 * i]!, y: v[2 * i + 1]! }));
    pts.forEach((a, i) => put(doc, { ...base('LINE'), start: { ...at(a), z: 0 }, end: { ...at(pts[(i + 1) % pts.length]!), z: 0 } } as unknown as Entity));
    const mid = { x: v[0]! + 300, y: v[1]! + 300 };
    if (name) put(doc, { ...base('TEXT'), text: name, insert: { ...at(mid), z: 0 }, height: 200 * (way.s ?? 1), rotation: way.up ? 0 : ((way.deg ?? 0) * Math.PI) / 180, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 } as unknown as Entity);
  }
  return doc;
}
/** 도면 하나의 목록. 앞서 연 것과는 이 브라우저의 기록으로만 이어진다 */
export function desk(doc: CadDocument, saveName: string, insunits = 4): { rooms: Rooms; l: RoomList; looks: () => number } {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const e of doc.blocks.get(MODEL_SPACE)!.entities as unknown as { type: string; start: P; end: P }[])
    for (const q of e.type === 'LINE' ? [e.start, e.end] : []) Object.assign(b, { minX: Math.min(b.minX, q.x), minY: Math.min(b.minY, q.y), maxX: Math.max(b.maxX, q.x), maxY: Math.max(b.maxY, q.y) });
  Object.assign(doc, { format: 'dwg' });
  const st = { doc, saveName, docId: 1, gen: 0, layerVersion: 0, units: { ...unitSettings(doc), insunits }, space: MODEL_SPACE, displaySpace: MODEL_SPACE, scenes: new Map([[MODEL_SPACE, { bounds: b, source: {} }]]), edits: new Map(), layers: new Map(), session: { dirty: false, depth: 0 }, layoutFor: () => undefined };
  const pk = pickerOf(doc);
  const rooms = new Rooms({ active: st, edited: new Set(), activated: new Set(), docs: [], view: { requestOverlay() {} }, pickerFor: () => pk, ensureScene: async () => {} } as never);
  const l = rooms.list(st as never);
  l.looked = true;
  let n = 0;
  const { look } = rooms;
  rooms.look = (...a) => ((f) => (p, v) => (n++, f(p, v)))(look.apply(rooms, a));
  return { rooms, l, looks: () => n };
}
export const m2 = (a: number): string => (a / 1e6).toFixed(4);
/** 방마다 이름 곁을 눌러 재고 간직한다. doc = 누르지 않을 것까지 그린 도면 */
export async function measure(cells: readonly Cell[], doc = draw(cells)): Promise<void> {
  const { rooms, l } = desk(doc, '평면도.dwg');
  for (const [, x, y] of cells) {
    const p = { x: x! + 200, y: y! + 700 };
    rooms.add(l, { space: MODEL_SPACE, vp: '', p, px: 20, view: [p.x - 9000, p.y - 7000, p.x + 9000, p.y + 7000], to: (q: P) => q } as never);
  }
  await rooms.fresh(l);
  rooms.keep(l);
  expect(keptLists()[0]!.rooms.length).toBe(cells.length);
}
export interface Next {
  found: Offer;
  rooms: Rooms;
  l: RoomList;
  /** 이름 · 판정 · 앞 넓이 · 지금 넓이 */
  rows: string[];
  /** 찾는 동안 잰 횟수와, 다시 재는 것까지 모두 잰 횟수 */
  looks: number;
  total: number;
}
/** 새 판을 열어 앞 목록을 찾고, 물으면 쓴다고 한다. keep이 아니면 이 브라우저의 기록은 앞 판의 것만 둔다. also = 다르게 옮겨 함께 그릴 방들 */
export const next = (cells: readonly Cell[], way: Way, keep = false, also?: [readonly Cell[], Way]): Promise<Next> => reopen(also ? draw(...also, draw(cells, way)) : draw(cells, way), way, keep);
/** 그려 둔 새 판을 열어 앞 목록을 찾는다 */
export async function reopen(doc: CadDocument, way: Way = {}, keep = false): Promise<Next> {
  const kept = localStorage.getItem(ROOMS_KEY)!;
  const { rooms, l, looks } = desk(doc, '평면도_v2.dwg', way.units);
  const found = (await findKept(rooms, l))!;
  const n = looks();
  await rooms.adopt(l, found);
  if (!keep) localStorage.setItem(ROOMS_KEY, kept);
  const k = (way.s ?? 1) ** 2;
  return { found, rooms, l, looks: n, total: looks(), rows: rooms.pastRows(l).map((r) => [r.name, r.verdict, r.was === null ? '-' : m2(r.was / k), r.now === null ? '-' : m2(r.now / k)].join('|')) };
}
/** 돌린 각과 묻는 까닭, 따라가지 않은 까닭 */
export const how = ({ found: { to, why, lost } }: Next): unknown[] => [to.r === undefined ? null : Number(to.r.toFixed(6)), why, lost ?? null];
export const same = (cells: readonly Cell[], area: (c: Cell) => number): string[] => cells.map((c) => `${c[0]}|same|${m2(area(c))}|${m2(area(c))}`);
export const box = ([, a, b, c, d]: Cell): number => (c! - a!) * (d! - b!);

/** 이름도 크기도 다른 집 */
export const HOUSE: Cell[] = [['거실', 0, 0, 6000, 4000], ['침실', 6000, 0, 10000, 4000], ['주방', 0, 4000, 5000, 7000], ['욕실', 5000, 4000, 7000, 7000], ['드레스룸', 7000, 4000, 10000, 7000]];
/** 복도를 사이에 둔 같은 병실 n쌍. 가운데에 두고 180° 돌리면 저와 겹친다 */
export const ward = (n: number, name = (i: number, up: boolean): string => (i < 0 && !up ? '' : '병실')): Cell[] => Array.from({ length: n }, (_, i): Cell[] => [[name(i, false), i * 4000, 0, i * 4000 + 4000, 6000], [name(i, true), i * 4000, 8400, i * 4000 + 4000, 14400]]).flat();
