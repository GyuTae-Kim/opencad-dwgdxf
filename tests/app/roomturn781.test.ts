// @vitest-environment jsdom
/**
 * 781차: 통째로 돌아간 새 판에서 앞 목록의 방을 따라가는 규칙(roomturn.ts). 답은 칸으로 지은 평면도의 치수에서 바로 내고, 새 판은 시험이 손수 돌려 그린다.
 * 앱은 고르기와 장면의 범위만 있는 가짜다. 판에 적히는 글까지 이은 시험은 roompast779.test.ts
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { type CadDocument, type Entity, MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { unitSettings } from '../../src/core/units';
import { type RoomList, Rooms } from '../../src/app/roomcmd';
import { ROOMS_KEY, keptLists } from '../../src/app/roomkeep';
import { type Offer, findKept } from '../../src/app/roomrecall';
import { H, pickerOf, put } from './nestmodel';

beforeEach(() => localStorage.clear());

type P = { x: number; y: number };
/** 앞 도면의 점을 새 판의 자리로: 거울(x를 뒤집음) → 돌림(도) → 크기 → 옮김 */
interface Way {
  deg?: number;
  flip?: boolean;
  s?: number;
  x?: number;
  y?: number;
  /** 이름 글은 돌리지 않고 바로 세워 둔다(글의 왼쪽 아래가 따라간다) */
  up?: boolean;
  units?: number;
}
const RIGHT: Record<number, [number, number]> = { 0: [1, 0], 90: [0, 1], 180: [-1, 0], [-90]: [0, -1] };
const go = ({ deg = 0, flip = false, s = 1, x = 0, y = 0 }: Way) => {
  const [c, n] = RIGHT[deg] ?? [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
  return (p: P): P => ((u) => ({ x: (u * c - p.y * n) * s + x, y: (u * n + p.y * c) * s + y }))(flip ? -p.x : p.x);
};
/** 방: 왼쪽 아래와 오른쪽 위, 이름. 이웃한 방은 벽을 겹쳐 그린다. 꺾인 방은 점을 이어 적는다 */
type Cell = readonly [name: string, ...at: number[]];
const base = (type: string) => ({ ...entityDefaults(), type, layer: '0', handle: H() });
function draw(cells: readonly Cell[], way: Way = {}, doc = createNewDocument('metric')): CadDocument {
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
function desk(doc: CadDocument, saveName: string, insunits = 4): { rooms: Rooms; l: RoomList; looks: () => number } {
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
const m2 = (a: number): string => (a / 1e6).toFixed(4);
/** 방마다 이름 곁을 눌러 재고 간직한다 */
async function measure(cells: readonly Cell[]): Promise<void> {
  const { rooms, l } = desk(draw(cells), '평면도.dwg');
  for (const [, x, y] of cells) {
    const p = { x: x! + 200, y: y! + 700 };
    rooms.add(l, { space: MODEL_SPACE, vp: '', p, px: 20, view: [p.x - 9000, p.y - 7000, p.x + 9000, p.y + 7000], to: (q: P) => q } as never);
  }
  await rooms.fresh(l);
  rooms.keep(l);
  expect(keptLists()[0]!.rooms.length).toBe(cells.length);
}
interface Next {
  found: Offer;
  rooms: Rooms;
  l: RoomList;
  /** 이름 · 판정 · 앞 넓이 · 지금 넓이 */
  rows: string[];
  /** 찾는 동안 잰 횟수 */
  looks: number;
}
/** 새 판을 열어 앞 목록을 찾고, 물으면 쓴다고 한다. keep이 아니면 이 브라우저의 기록은 앞 판의 것만 둔다. also = 다르게 옮겨 함께 그릴 방들 */
async function next(cells: readonly Cell[], way: Way, keep = false, also?: [readonly Cell[], Way]): Promise<Next> {
  const kept = localStorage.getItem(ROOMS_KEY)!;
  const { rooms, l, looks } = desk(also ? draw(...also, draw(cells, way)) : draw(cells, way), '평면도_v2.dwg', way.units);
  const found = (await findKept(rooms, l))!;
  const n = looks();
  await rooms.adopt(l, found);
  if (!keep) localStorage.setItem(ROOMS_KEY, kept);
  const k = (way.s ?? 1) ** 2;
  return { found, rooms, l, looks: n, rows: rooms.pastRows(l).map((r) => [r.name, r.verdict, r.was === null ? '-' : m2(r.was / k), r.now === null ? '-' : m2(r.now / k)].join('|')) };
}
/** 돌린 각과 묻는 까닭, 따라가지 않은 까닭 */
const how = ({ found: { to, why, lost } }: Next): unknown[] => [to.r === undefined ? null : Number(to.r.toFixed(6)), why, lost ?? null];
const same = (cells: readonly Cell[], area: (c: Cell) => number): string[] => cells.map((c) => `${c[0]}|same|${m2(area(c))}|${m2(area(c))}`);
const box = ([, a, b, c, d]: Cell): number => (c! - a!) * (d! - b!);

/** 이름도 크기도 다른 집 */
const HOUSE: Cell[] = [['거실', 0, 0, 6000, 4000], ['침실', 6000, 0, 10000, 4000], ['주방', 0, 4000, 5000, 7000], ['욕실', 5000, 4000, 7000, 7000], ['드레스룸', 7000, 4000, 10000, 7000]];
/** 복도를 사이에 둔 같은 병실 n쌍. 가운데에 두고 180° 돌리면 저와 겹친다 */
const ward = (n: number, name = (i: number, up: boolean): string => (i < 0 && !up ? '' : '병실')): Cell[] => Array.from({ length: n }, (_, i): Cell[] => [[name(i, false), i * 4000, 0, i * 4000 + 4000, 6000], [name(i, true), i * 4000, 8400, i * 4000 + 4000, 14400]]).flat();

describe('통째로 돌아간 새 판', () => {
  const WAYS: Record<string, Way> = {
    '반시계로 90°': { deg: 90 },
    '시계로 90° 돌리고 옮김': { deg: -90, x: 81000, y: -33000 },
    '180° 돌리고 옮김, 이름은 바로 세움': { deg: 180, x: 512345.678, y: 1234.567, up: true },
    '진북에 맞춰 12.37° 기울이고 이름은 바로 세움': { deg: 12.37, x: 512345.678, y: 190000, up: true },
    '1.5°만 기울임': { deg: 1.5 },
    '시계로 33.3° 돌리고 미터로 바꿈': { deg: -33.3, s: 0.001, units: 6, x: 400 },
    '반시계로 90° 돌리고 인치로 바꿈': { deg: 90, s: 1 / 25.4, units: 1, x: 1234.5 },
  };
  for (const [what, way] of Object.entries(WAYS))
    it(`${what}: 묻지 않고 돌려 견줘 방 다섯이 모두 제 값과 같다`, async () => {
      await measure(HOUSE);
      const s = await next(HOUSE, way);
      expect([how(s), s.rows]).toEqual([[way.deg, null, null], same(HOUSE, box)]);
      // 90°의 배수는 셈의 끝자리까지 꼭 맞는 각이다
      if (way.deg! % 90 === 0) expect(s.found.to.r).toBe(way.deg);
    });

  it('새로 적은 다른 이름이 골라져도, 앞 이름이 그 방에 있으면 그대로인 방으로 센다', async () => {
    const cells = HOUSE.slice(0, 2);
    await measure(cells);
    // 방의 가운데에 더 가까운 이름이 새로 적혔다
    const s = await next([...cells, ['응접실 겸 식당', 1000, 1000, 1000, 1000, 1000, 1000]], { deg: 90 });
    expect(how(s)).toEqual([90, null, null]);
  });

  it('이름이 없어도 도면의 범위가 90° 돌아 맞으면 따라간다. 네모가 아닌 방도 제 모양으로 견준다', async () => {
    // ㄴ자 방 24 + 6 = 30 m²와 그 품에 든 방
    const cells: Cell[] = [['', 0, 0, 8000, 0, 8000, 3000, 3000, 3000, 3000, 5000, 0, 5000], ['', 3000, 3000, 8000, 5000], ['', 0, 5000, 3500, 9000], ['', 3500, 5000, 8000, 9000]];
    await measure(cells);
    const s = await next(cells, { deg: 90, x: 1234 });
    expect([how(s), s.rows]).toEqual([[90, null, null], ['|same|30.0000|30.0000', '|same|10.0000|10.0000', '|same|14.0000|14.0000', '|same|18.0000|18.0000']]);
  });

  it('기울인 방도 앞 도면의 축으로 돌려 놓고 견준다: 벽을 옮긴 두 방만 달라졌고, 넓이가 같아도 비킨 방은 같다고 하지 않는다', async () => {
    await measure(HOUSE);
    // 욕실을 1 m 왼쪽으로: 넓이와 둘레는 그대로고 주방은 좁아지고 드레스룸은 넓어진다
    const moved = HOUSE.map((c): Cell => (c[0] === '주방' ? ['주방', 0, 4000, 4000, 7000] : c[0] === '욕실' ? ['욕실', 4000, 4000, 6000, 7000] : c[0] === '드레스룸' ? ['드레스룸', 6000, 4000, 10000, 7000] : c));
    const s = await next([...moved, ['현관', 10000, 0, 12000, 4000]], { deg: 27, x: -9000 });
    // 다섯 가운데 둘만 그대로면 돌린 것인지 확실하지 않다
    expect(how(s)[0]).toBeNull();
    const t = await next(HOUSE.map((c): Cell => (c[0] === '주방' ? ['주방', 0, 4000, 4500, 7000] : c[0] === '욕실' ? ['욕실', 4500, 4000, 7000, 7000] : c)), { deg: 27, x: -9000 });
    expect([how(t), t.rows]).toEqual([[27, null, null], ['거실|same|24.0000|24.0000', '침실|same|16.0000|16.0000', '주방|changed|15.0000|13.5000', '욕실|changed|6.0000|7.5000', '드레스룸|same|9.0000|9.0000']]);
  });

  it('돌려 견준 목록을 간직했다가 다시 열어도 같은 각으로 견준 값이다', async () => {
    await measure(HOUSE);
    await next(HOUSE, { deg: 90 }, true);
    const kept = localStorage.getItem(ROOMS_KEY)!;
    const again = await next(HOUSE, { deg: 90 }, true);
    expect([again.found.rec.past?.to.r, again.found.to.r, again.l.past?.to.r, again.rows, localStorage.getItem(ROOMS_KEY) === kept]).toEqual([90, undefined, 90, same(HOUSE, box), true]);
  });
});

describe('어느 각인지 알 수 없는 새 판', () => {
  for (const deg of [90, 17])
    it(`같은 병실이 마주 놓인 평면을 ${deg}° 돌리고 이름을 바로 세웠으면 두 각이 똑같이 맞아 따라가지 않고 그렇다고 말한다. 이름도 함께 돌았으면 그 각이다`, async () => {
      await measure(ward(4));
      const s = await next(ward(4), { deg, up: true });
      expect([how(s), s.rows.filter((r) => r.includes('|same|'))]).toEqual([[null, 'name', 'vague'], []]);
      const t = await next(ward(4), { deg });
      expect([how(t), t.rows, t.l.rooms.every((r, i) => r.inside(go({ deg })({ x: ward(4)[i]![1]! + 2000, y: ward(4)[i]![2]! + 3000 })))]).toEqual([[deg, null, null], same(ward(4), box), true]);
    });
  it('바둑판처럼 놓인 같은 방에서 이름이 구석에 적혀, 더 돌린 각으로는 이름의 자리가 맞지 않아도 두 각이 맞는 것을 안다', async () => {
    const grid = Array.from({ length: 12 }, (_, k): Cell => ((i, j) => ['객실', i * 4000, j * 5000, i * 4000 + 4000, j * 5000 + 5000])(k % 4, Math.floor(k / 4)));
    await measure(grid);
    expect(how(await next(grid, { deg: 17, up: true }))).toEqual([null, 'name', 'vague']);
    expect(how(await next(grid, { deg: 17 }))).toEqual([17, null, null]);
  });
  it('이름 하나가 다르면 빠짐없이 맞는 각이 하나라 따라간다. 그 한 방의 이름까지 바뀌었으면 다시 알 수 없다', async () => {
    const cells = ward(4, (i, up) => (i === 0 && up ? '간호사실' : '병실'));
    await measure(cells);
    const s = await next(cells, { deg: 90, up: true });
    expect([how(s), new Set(s.rows.map((r) => r.split('|')[1]))]).toEqual([[90, null, null], new Set(['same'])]);
    const t = await next(ward(4, (i, up) => (i === 1 && !up ? '상담실' : '병실')), { deg: 90, up: true });
    expect(how(t)).toEqual([null, 'name', 'vague']);
  });
  it('똑같은 방 둘뿐이면 돌린 각을 정하지 않는다. 방 하나도 그렇다', async () => {
    const two: Cell[] = [['객실', 0, 0, 4000, 6000], ['객실', 4000, 0, 8000, 6000]];
    await measure(two);
    expect(how(await next(two, { deg: 90, up: true }))).toEqual([null, 'twin', 'vague']);
    localStorage.clear();
    await measure([HOUSE[0]!]);
    expect(how(await next([HOUSE[0]!], { deg: 90 }))).toEqual([null, 'part', null]);
  });
  it('크기가 다른 방 둘은 둘 다 맞으면 따라간다', async () => {
    await measure(HOUSE.slice(0, 2));
    const s = await next(HOUSE.slice(0, 2), { deg: -90 });
    expect([how(s), s.rows]).toEqual([[-90, null, null], same(HOUSE.slice(0, 2), box)]);
  });
});

describe('돌아간 판이 아닌 것', () => {
  it('거울로 뒤집힌 판은 돌리지 않은 것도 돌린 것도 따라가지 않고, 뒤집혔다고 말한다', async () => {
    await measure(HOUSE);
    const seen = [];
    for (const deg of [0, 90, 20]) seen.push(how(await next(HOUSE, { deg, flip: true })));
    expect(seen).toEqual([[null, 'name', 'flip'], [null, 'name', 'flip'], [null, 'name', 'flip']]);
  });
  it('한 줄로 놓인 방 셋만 180° 돌린 것처럼 맞고 아래 줄이 어긋나면 돌린 판이 아니다. 방이 모두 한 줄이면 뒤집은 것과 돌린 것이 같다', async () => {
    const row: Cell[] = [['거실', 0, 0, 6000, 4000], ['침실', 6000, 0, 9000, 4000], ['주방', 9000, 0, 14000, 4000]];
    await measure([...row, ['현관', 0, -3000, 4000, 0]]);
    expect(how(await next([...row, ['현관', 0, -3000, 4000, 0]], { flip: true }))).toEqual([null, 'name', 'flip']);
    localStorage.clear();
    await measure(row);
    const s = await next(row, { flip: true });
    expect([how(s), s.rows]).toEqual([[180, null, null], same(row, box)]);
  });
  it('그대로인 방 셋이 한 줄뿐이면 이름 글까지 함께 돌았을 때만 따라간다', async () => {
    const plan = (x: number): Cell[] => [['거실', 0, 0, 6000, 4000], ['침실', 6000, 0, 9000, 4000], ['주방', 9000, 0, 14000, 4000], ['현관', 0, -3000, x, 0], ['창고', x, -3000, 9000, 0]];
    await measure(plan(4000));
    const s = await next(plan(4600), { deg: 90 });
    expect([how(s), s.rows.map((r) => r.split('|')[1])]).toEqual([[90, null, null], ['same', 'same', 'same', 'changed', 'changed']]);
    expect(how(await next(plan(4600), { deg: 90, up: true }))).toEqual([null, 'name', null]);
  });
  it('방의 크기와 이름이 모두 다른 도면은 전처럼 이름만 맞는다고 묻고 다른 말을 하지 않는다', async () => {
    await measure(HOUSE);
    const s = await next([['회의실', 0, 0, 4300, 3400], ['창고', 4300, 0, 10000, 3400], ['탕비실', 0, 3400, 5000, 7000], ['복도', 5000, 3400, 10000, 7000]], {});
    expect(how(s)).toEqual([null, 'name', null]);
  });
  it('돌리지 않은 판에서 이름 글만 여기저기 비켜 적혔으면 전처럼 묻는다: 조금 돈 판이라고 하지 않는다', async () => {
    await measure(HOUSE);
    const nudge = [[900, 0], [0, 900], [1500, 1100], [0, 1500], [1200, 300]];
    const s = await next(HOUSE.flatMap(([name, a, b, c, d], i): Cell[] => [['', a!, b!, c!, d!], [name, a! + nudge[i]![0]!, b! + nudge[i]![1]!, a! + nudge[i]![0]!, b! + nudge[i]![1]!]]), {});
    expect(how(s)).toEqual([null, 'name', null]);
  });
  it('이름 글은 거울로 뒤집은 자리에 있어도 방의 크기가 다르면 뒤집혔다고 하지 않는다', async () => {
    await measure(HOUSE);
    expect(how(await next(HOUSE.map(([name, a, b, c, d]): Cell => [name, a!, b!, c! - 700, d!]), { flip: true }))).toEqual([null, 'name', null]);
  });
  it('구석의 방이 바뀌어 그 이름이 비켜났어도 나머지 이름으로 각을 찾는다', async () => {
    await measure(HOUSE);
    // 드레스룸과 거실의 이름이 벽을 따라 옮겨졌다
    const s = await next(HOUSE.map((c): Cell => (c[0] === '드레스룸' ? ['드레스룸', 8800, 5500, 12000, 7000] : c[0] === '거실' ? ['거실', 2500, 2000, 6000, 4000] : c)), { deg: -90 });
    expect([how(s), s.rows.filter((r) => r.includes('|same|')).map((r) => r.split('|')[0])]).toEqual([[-90, null, null], ['침실', '주방', '욕실']]);
  });
  it('돌린 자리에 맞는 방이 셋이어도 방의 절반이 안 되면 따라가지 않는다', async () => {
    const more = (w: number): Cell[] => [...HOUSE.slice(0, 3), ...['가', '나', '다', '라'].map((n, i): Cell => [n, i * 3000, 9000, i * 3000 + 3000 - w, 12000])];
    await measure(more(0));
    expect(how(await next(more(400), { deg: 90 }))).toEqual([null, 'name', null]);
  });
  it('한 동은 그대로이고 옆 동만 돌려 놓은 배치는 전처럼 묻는다: 그대로인 동까지 돌려 견주지 않는다', async () => {
    const wing: Cell[] = [['가', 40000, 0, 43000, 4000], ['나', 43000, 0, 47000, 4000], ['다', 40000, 4000, 45000, 7000], ['라', 45000, 4000, 47000, 7000]];
    await measure([...HOUSE.slice(0, 3), ...wing]);
    expect(how(await next(HOUSE.slice(0, 3), {}, false, [wing, { deg: 90, x: 50000, y: -20000 }]))).toEqual([null, 'name', null]);
  });
  it('돌리지 않은 판에서 방의 절반이 그대로면 돌아갔는지 보지 않는다', async () => {
    await measure(ward(4));
    // 병실 하나가 넓어지고 하나가 좁아졌다
    const s = await next(ward(4).map((c): Cell => (c[1] === 0 ? [c[0], 0, c[2]!, 4500, c[4]!] : c[1] === 4000 ? [c[0], 4500, c[2]!, 8000, c[4]!] : c)), {});
    expect([how(s), s.rows.map((r) => r.split('|')[1])]).toEqual([[null, null, null], ['changed', 'changed', 'changed', 'changed', 'same', 'same', 'same', 'same']]);
    // 제자리와 옮긴 자리의 어림을 재는 40번뿐이다
    expect(s.looks).toBeLessThanOrEqual(40);
  });
});

it('방이 네 배가 되어도 각을 찾느라 재는 방은 늘지 않는다', async () => {
  const many = (n: number): Cell[] => Array.from({ length: n * n }, (_, k): Cell => ((i, j) => [`${k + 100}호 회의`, i * 4000, j * 5000, i * 4000 + 4000, j * 5000 + 5000])(k % n, Math.floor(k / n)));
  const looks: number[] = [];
  for (const n of [4, 8]) {
    localStorage.clear();
    await measure(many(n));
    const s = await next(many(n), { deg: 90 });
    expect(how(s)).toEqual([90, null, null]);
    looks.push(s.looks);
  }
  expect(looks[1]!).toBeLessThanOrEqual(looks[0]! * 1.2);
});
