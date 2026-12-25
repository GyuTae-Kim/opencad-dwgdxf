// @vitest-environment jsdom
/**
 * 779차: 방 목록의 기록(이름 · 한도 · 모르는 꼴)과, 새 판에서 방의 자리를 찾는 규칙. 답은 칸으로 지은 평면도의 치수에서 바로 낸다.
 * 앱은 고르기와 장면의 범위만 있는 가짜다. 앱까지 이은 시험은 roompast779.test.ts
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type CadDocument, type Entity, MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { packLw } from '../../src/core/lwpoly';
import { createNewDocument } from '../../src/core/newdoc';
import { unitSettings } from '../../src/core/units';
import { type RoomList, Rooms } from '../../src/app/roomcmd';
import { KEEP_LIMIT, type KeptList, ROOMS_KEY, dropList, keptLists, kinFile, putList, stem } from '../../src/app/roomkeep';
import { noFinish } from '../../src/app/roomfinish';
import { type Offer, findKept } from '../../src/app/roomrecall';
import { plainRule } from '../../src/app/roomrule';
import { H, pickerOf, put } from './nestmodel';

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('파일 이름의 판 표시', () => {
  it('판 번호 · 날짜 · 사본 표시만 빼고, 동 · 층 · 도면 번호는 남긴다', () => {
    const table: Record<string, string> = {
      '평면도.dwg': '평면도', '평면도_v2.dwg': '평면도', '평면도-R3.dxf': '평면도', '평면도 rev 4.dwg': '평면도', '평면도 Rev.B.dwg': '평면도', '평면도_ver1.2.dwg': '평면도', '평면도 (2).dwg': '평면도', '평면도_20261224.dwg': '평면도', '261224 평면도.dwg': '평면도',
      '평면도 2026-12-24.dwg': '평면도', '평면도_최종_수정2.dwg': '평면도', '평면도 - 복사본.dwg': '평면도', '101동 평면도.dwg': '101동 평면도', '102동 평면도.dwg': '102동 평면도', 'A-101.dwg': 'a 101', 'A-102.dwg': 'a 102', '평면도 1층.dwg': '평면도 1층',
      '평면도 3.dwg': '평면도 3', '2차 평면도.dwg': '2차 평면도', '123456.dwg': '123456', '20261224.dwg': '', 'v2.dwg': '', '최종.dwg': '',
    };
    expect(Object.fromEntries(Object.keys(table).map((k) => [k, stem(k)]))).toEqual(table);
    expect([kinFile('평면도.dwg', '평면도_v2.dxf'), kinFile('101동 평면도.dwg', '102동 평면도.dwg'), kinFile('v2.dwg', 'v3.dwg'), kinFile('V2.dwg', 'v2.dwg')]).toEqual([true, false, false, true]);
  });
});

const kept = (id: string, time: number, name = `${id}.dwg`, fill = 0): KeptList => ({
  id, name, time, mark: '', space: MODEL_SPACE, layout: '', ins: 4, unit: null, rule: plainRule(), bounds: null, table: null, past: null, finish: noFinish(),
  rooms: [{ uid: `${id}-1`, name: '가'.repeat(fill), typed: true, isle: null, sure: false, loose: false, vp: null, drawn: '', text: null, seed: { x: 1, y: 2 }, spots: [], ok: true, raw: 5, isles: { n: 0, a: 0 }, full: 9, rim: 9, box: { minX: 0, minY: 0, maxX: 2, maxY: 2.5 }, note: null, tall: null, said: [] }],
});
const stored = (): { lists: Record<string, unknown>[] } => JSON.parse(localStorage.getItem(ROOMS_KEY)!) as never;

describe('기록의 한도와 모르는 꼴', () => {
  it('한도를 넘으면 오래된 도면의 기록부터 버리고, 지금 적는 것은 가장 오래된 것이어도 남긴다', () => {
    const third = Math.floor(KEEP_LIMIT / 3);
    for (const [id, time] of [['a', 3], ['b', 1], ['c', 2]] as const) expect(putList(kept(id, time, undefined, third), new Set()).kept).toBe(true);
    expect(keptLists().map((l) => l.id)).toEqual(['a', 'c']);
    putList(kept('d', 0, undefined, third), new Set());
    expect(keptLists().map((l) => l.id)).toEqual(['a', 'd']);
  });
  it('이 앱보다 새 판이 적은 기록과 칸은 쓰지 않되 지우지도 않는다. 한 줄이라도 읽지 못하면 그 목록을 쓰지 않는다', () => {
    putList(kept('a', 1), new Set());
    const [a] = stored().lists;
    const odd = { ...a, id: 'odd', rooms: [...(a!.rooms as object[]), { uid: 'x', shape: '새 꼴' }] };
    localStorage.setItem(ROOMS_KEY, JSON.stringify({ lists: [a, odd, { id: 'new', what: 7 }, 'text'], next: 5 }));
    expect(keptLists().map((l) => l.id)).toEqual(['a']);
    putList(kept('b', 2), new Set());
    dropList('a');
    expect([stored().lists.map((l) => l.id ?? l), (stored() as unknown as { next: number }).next]).toEqual([['odd', 'new', 'text', 'b'], 5]);
    for (const bad of ['{', '[]', '7', 'null', '{"lists":3}']) {
      localStorage.setItem(ROOMS_KEY, bad);
      expect(keptLists()).toEqual([]);
    }
  });
});

// --- 칸으로 지은 평면도 ---------------------------------------------------------

type P = { x: number; y: number };
interface Grid {
  xs: number[];
  ys: number[];
  /** 칸마다의 이름(열마다 아래에서 위로) */
  names?: string[][];
  /** 없는 벽: 'v1.0' = 1번 세로줄의 0번째 칸, 'h0.1' = 0번 열의 1번 가로줄 */
  none?: string[];
  /** 가운데가 열린 벽 */
  gap?: string[];
  /** 더 그은 선(x0, y0, x1, y1)과 네모(x0, y0, x1, y1) */
  lines?: number[][];
  boxes?: number[][];
}
const seg = (a: P, b: P): Entity => ({ ...entityDefaults(), type: 'LINE', layer: '0', handle: H(), start: { ...a, z: 0 }, end: { ...b, z: 0 } }) as unknown as Entity;
const word = (text: string, p: P): Entity => ({ ...entityDefaults(), type: 'TEXT', layer: '0', handle: H(), text, insert: { ...p, z: 0 }, height: 120, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 }) as unknown as Entity;
const rect = ([x0, y0, x1, y1]: number[]): Entity => ({ ...entityDefaults(), type: 'LWPOLYLINE', layer: '0', handle: H(), ...packLw([[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x: x!, y: y!, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true, plinegen: false, constantWidth: 0, elevation: 0 }) as unknown as Entity;
/** 벽과 이름을 그린다. 이름은 칸의 왼쪽 위에 있어 벽을 따라 옮겨진다 */
function draw({ xs, ys, names = [], none = [], gap = [], lines = [], boxes = [] }: Grid, dx = 0, dy = 0): CadDocument {
  const doc = createNewDocument('metric');
  const at = (x: number, y: number): P => ({ x: x + dx, y: y + dy });
  const wall = (key: string, x0: number, y0: number, x1: number, y1: number): void => {
    if (none.includes(key)) return;
    if (!gap.includes(key)) return put(doc, seg(at(x0, y0), at(x1, y1)));
    const mix = (k: number): P => at(x0 + (x1 - x0) * k, y0 + (y1 - y0) * k);
    put(doc, seg(mix(0), mix(0.3)), seg(mix(0.7), mix(1)));
  };
  for (let i = 0; i < xs.length; i++) for (let j = 0; j < ys.length - 1; j++) wall(`v${i}.${j}`, xs[i]!, ys[j]!, xs[i]!, ys[j + 1]!);
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length; j++) wall(`h${i}.${j}`, xs[i]!, ys[j]!, xs[i + 1]!, ys[j]!);
  names.forEach((col, i) => col.forEach((n, j) => n && put(doc, word(n, at(xs[i]! + 200, ys[j + 1]! - 400)))));
  for (const [x0, y0, x1, y1] of lines as [number, number, number, number][]) put(doc, seg(at(x0, y0), at(x1, y1)));
  for (const b of boxes) put(doc, rect([b[0]! + dx, b[1]! + dy, b[2]! + dx, b[3]! + dy]));
  return doc;
}
/** 도면 하나의 목록. 앞서 연 것과는 이 브라우저의 기록으로만 이어진다 */
function desk(doc: CadDocument, saveName: string): { rooms: Rooms; l: RoomList } {
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const e of doc.blocks.get(MODEL_SPACE)!.entities as unknown as { type: string; start: P; end: P }[])
    for (const q of e.type === 'LINE' ? [e.start, e.end] : []) Object.assign(b, { minX: Math.min(b.minX, q.x), minY: Math.min(b.minY, q.y), maxX: Math.max(b.maxX, q.x), maxY: Math.max(b.maxY, q.y) });
  Object.assign(doc, { format: 'dwg' });
  const st = { doc, saveName, docId: 1, gen: 0, layerVersion: 0, units: { ...unitSettings(doc), insunits: 4 }, space: MODEL_SPACE, displaySpace: MODEL_SPACE, scenes: new Map([[MODEL_SPACE, { bounds: b, source: {} }]]), edits: new Map(), layers: new Map(), session: { dirty: false, depth: 0 }, layoutFor: () => undefined };
  const pk = pickerOf(doc);
  const app = { active: st, edited: new Set(), activated: new Set(), docs: [], view: { requestOverlay() {} }, pickerFor: () => pk, ensureScene: async () => {} };
  const rooms = new Rooms(app as never);
  const l = rooms.list(st as never);
  l.looked = true;
  return { rooms, l };
}
/** 방들을 누르고 간직한다 */
async function measure(g: Grid, at: P[], name = '평면도.dwg'): Promise<void> {
  const { rooms, l } = desk(draw(g), name);
  for (const p of at) rooms.add(l, { space: MODEL_SPACE, vp: '', p, px: 20, view: [p.x - 9000, p.y - 7000, p.x + 9000, p.y + 7000], to: (q: P) => q } as never);
  await rooms.fresh(l);
  rooms.keep(l);
  expect([l.rooms.length, keptLists()[0]!.rooms.length]).toEqual([at.length, at.length]);
}
const m2 = (a: number): string => (a / 1e6).toFixed(4);
interface Seen { found: Offer; rooms: Rooms; l: RoomList; rows: string[] }
/** 새 판을 열어 앞 목록을 찾고, 물으면 쓴다고 한다. 줄: 이름 · 판정 · 앞 넓이 · 지금 넓이 */
async function next(g: Grid, dx = 0, dy = 0): Promise<Seen> {
  const { rooms, l } = desk(draw(g, dx, dy), '평면도_v2.dwg');
  const found = (await findKept(rooms, l))!;
  await rooms.adopt(l, found);
  return { found, rooms, l, rows: rooms.pastRows(l).map((r) => [r.name, r.verdict, r.was === null ? '-' : m2(r.was), r.now === null ? '-' : m2(r.now)].join('|')) };
}
const toOf = ({ found: { to, why } }: Seen): unknown[] => [to.s, Math.round(to.x), Math.round(to.y), why];

describe('새 판에서 방의 자리 찾기', () => {
  it('누른 자리와 이름 글 위로 벽을 그어 나눈 방: 한쪽을 재고, 남은 쪽의 자리는 벽에서 떨어져 있다', async () => {
    const g: Grid = { xs: [0, 3400, 7000], ys: [0, 5200] };
    await measure(g, [{ x: 1700, y: 1000 }, { x: 5000, y: 1000 }]);
    const { x } = keptLists()[0]!.rooms[0]!.seed;
    // 다시 잴 자리(방의 가장 깊은 곳)를 꼭 지나는 벽과, 머리카락만큼 비켜 지나는 벽
    const first = localStorage.getItem(ROOMS_KEY)!;
    for (const wall of [x, x + 0.5]) {
      localStorage.setItem(ROOMS_KEY, first);
      const s = await next({ ...g, lines: [[wall, 0, wall, 5200]] });
      const { a, seed, rest, inside } = s.l.rooms[0]!;
      expect([[wall * 5200, (3400 - wall) * 5200].some((v) => Math.abs(a - v) < 1), s.rows[0]!.split('|')[1], s.rows[1]]).toEqual([true, 'changed', '|same|18.7200|18.7200']);
      expect([seed, rest!].map((p) => p.x > 100 && p.x < 3300 && Math.abs(p.x - wall) > 100)).toEqual([true, true]);
      expect(inside(rest!)).toBe(false);
    }
  });
  it('벽에서 떨어진 자리로 옮기다 이름이 여럿인 방의 이름을 바꾸지 않는다', async () => {
    const g: Grid = { xs: [0, 4000, 8000], ys: [0, 3000], names: [['거실'], ['침실']], none: ['v1.0'] };
    await measure(g, [{ x: 1700, y: 1000 }]);
    const { x, y } = keptLists()[0]!.rooms[0]!.seed;
    // 다시 잴 자리 바로 옆에 가구가 붙는다. 방의 가장 깊은 곳은 「침실」에 가깝다
    const s = await next({ ...g, boxes: [[x + 5, y - 200, x + 505, y + 200]] });
    expect(s.rows).toEqual(['거실|changed|24.0000|23.8000']);
  });
  it('작은 방의 문을 열어 긴 복도와 이어졌으면 닫히지 않은 것이 아니라 넓어진 것이다', async () => {
    const g: Grid = { xs: [0, 1500, 26000], ys: [0, 1600, 3000], names: [['드레스룸', '욕실'], ['팬트리', '복도']] };
    await measure(g, [{ x: 700, y: 700 }, { x: 700, y: 2200 }]);
    const s = await next({ ...g, gap: ['v1.1'] });
    // 1.5 × 1.4 m가 26 × 1.4 m가 된다
    expect(s.rows).toEqual(['드레스룸|same|2.4000|2.4000', expect.stringMatching(/^(욕실|복도)\|(changed|other)\|2\.1000\|36\.4000$/)]);
  });
  it('방 안에 들어선 가구 속을 재지 않는다: 이어진 넓은 자리가 그 방이다', async () => {
    const g: Grid = { xs: [0, 1500, 34000], ys: [0, 7500, 9000] };
    await measure(g, [{ x: 700, y: 1000 }, { x: 700, y: 8000 }]);
    const { seed } = keptLists()[0]!.rooms[0]!;
    const s = await next({ ...g, gap: ['v1.0'], boxes: [[seed.x - 500, seed.y - 500, seed.x + 500, seed.y + 500]] });
    expect([m2(s.l.rooms[0]!.a), s.rows[1]]).toEqual([m2(34000 * 7500 - 1000 * 1000), '|same|2.2500|2.2500']);
  });
  it('연 방에는 가구만 닫혀 있어도 닫히지 않은 것이다', async () => {
    const g: Grid = { xs: [0, 9000], ys: [0, 5000], names: [['거실']] };
    await measure(g, [{ x: 700, y: 1000 }]);
    const { seed } = keptLists()[0]!.rooms[0]!;
    const s = await next({ ...g, gap: ['v1.0'], boxes: [[seed.x - 500, seed.y - 500, seed.x + 500, seed.y + 500]] });
    expect(s.rows).toEqual(['거실|gone|45.0000|-']);
  });
  it('작은 방을 열었는데 큰 가구가 흩어진 점의 절반을 넘게 덮어도, 가구를 그 방으로 재지 않는다', async () => {
    const g: Grid = { xs: [0, 1200], ys: [0, 1940] };
    await measure(g, [{ x: 100, y: 100 }]);
    const table = [200, 200, 700, 1200];
    const covered = [keptLists()[0]!.rooms[0]!.seed, ...keptLists()[0]!.rooms[0]!.spots].filter((p) => p.x > table[0]! && p.x < table[2]! && p.y > table[1]! && p.y < table[3]!).length;
    expect([covered > 3, (await next({ ...g, gap: ['v1.0'], boxes: [table] })).rows]).toEqual([true, ['|gone|2.3280|-']]);
  });
  it('벽을 없애 큰 방에 합친 작은 방은, 구석이 따로 나뉘어 열렸어도 닫히지 않은 것이 아니라 그 큰 방과 한 자리다', async () => {
    const [xs, ys] = [[0, 1400, 9000], [0, 700, 3000]];
    await measure({ xs, ys, names: [['', '안방'], ['', '회의실']], none: ['h0.1', 'h1.1'] }, [{ x: 700, y: 1500 }, { x: 5000, y: 1500 }]);
    const s = await next({ xs, ys, names: [['', ''], ['', '회의실']], none: ['h1.1', 'v1.1'], gap: ['v0.0'] });
    expect(s.rows).toEqual(['회의실|merged|4.2000|-', '회의실|changed|22.8000|26.0200']);
  });
  it('방을 나눠 이름이 든 작은 쪽만 닫혔고 나머지가 열렸으면, 닫힌 쪽이 그 방이다', async () => {
    const g: Grid = { xs: [0, 16000], ys: [0, 3400], names: [['침실']] };
    await measure(g, [{ x: 8000, y: 1700 }]);
    expect((await next({ ...g, gap: ['v1.0'], lines: [[1600, 0, 1600, 3400]] })).rows).toEqual(['침실|changed|54.4000|5.4400']);
  });
  it('방이 열리고 벽이 옮겨져 이름이 같은 옆방에 걸쳤으면, 그 옆방이 목록에 없어도 옆방이 아니라 닫히지 않은 것이다', async () => {
    const [xs, names, none] = [[0, 30000, 34000], [['침실', '침실'], ['', '거실']], ['h1.1']];
    await measure({ xs, ys: [0, 1570, 2800], names, none }, [{ x: 8000, y: 700 }, { x: 32000, y: 700 }]);
    expect((await next({ xs, ys: [0, 1100, 2800], names, none, gap: ['h0.0'] })).rows).toEqual(['침실|gone|47.1000|-', '거실|same|11.2000|11.2000']);
  });
  it('꺾인 방이 열리고 벽이 옮겨져 품고 있던 옆방에 걸쳤으면, 옆방의 줄과 한 자리라고 하지 않는다', async () => {
    const [ys, names, none] = [[0, 1390, 2790, 5220], [['', '', '욕실'], ['', '', '침실']], ['v1.1', 'h1.2']];
    await measure({ xs: [0, 1220, 2470], ys, names, none }, [{ x: 600, y: 2000 }, { x: 600, y: 4000 }]);
    const s = await next({ xs: [0, 1520, 2470], ys, names, none, gap: ['v0.1'] });
    // 2.47 × 1.4 + 1.25 × 2.43
    expect(s.rows).toEqual(['침실|gone|6.4955|-', '욕실|changed|2.9646|3.6936']);
  });
  it('같은 이름이 이어진 곳에서 벽이 옮겨지고 이름이 바뀌었으면, 걸친 옆방이 아니라 제자리의 방을 잰다', async () => {
    const [ys, xs] = [[0, 4250], [0, 9000, 10210, 13940]];
    await measure({ xs, ys, names: [['객실'], ['객실'], ['객실']] }, [{ x: 3000, y: 1000 }, { x: 9500, y: 1000 }, { x: 12000, y: 1000 }]);
    const s = await next({ xs: [0, 9000, 11010, 13940], ys, names: [['객실'], ['객실'], ['팬트리']] });
    expect(s.rows).toEqual(['객실|same|38.2500|38.2500', '객실|changed|5.1425|8.5425', '팬트리|other|15.8525|12.4525']);
  });
  it('방을 나눠 이름이 작은 쪽에 남았으면 그쪽이 그 방이다', async () => {
    const g: Grid = { xs: [0, 16000, 20000], ys: [0, 3400], names: [['침실'], ['거실']] };
    await measure(g, [{ x: 8000, y: 1700 }, { x: 18000, y: 1700 }]);
    const s = await next({ ...g, lines: [[1600, 0, 1600, 3400]] });
    expect([s.rows, s.rooms.split(s.l, s.l.rooms[0]!)]).toEqual([['침실|changed|54.4000|5.4400', '거실|same|13.6000|13.6000'], true]);
  });
  it('바깥벽과 안벽이 같은 만큼 옮겨져 한 방이 모양 그대로 옮겨졌어도 도면이 옮겨졌다고 하지 않는다', async () => {
    const names = [['102호', '101호', '안방'], ['회의실', '침실 1', '침실']];
    const xs = [1650, 2980, 26320];
    await measure({ xs, ys: [930, 3860, 5080, 7730], names, none: ['h0.1'] }, [{ x: 2300, y: 3000 }, { x: 2300, y: 6500 }, { x: 9000, y: 2000 }, { x: 9000, y: 4500 }]);
    const s = await next({ xs, ys: [1030, 3860, 5180, 7730], names, none: ['h0.1'] });
    expect([toOf(s), s.l.sames, s.rows.map((r) => r.split('|')[1])]).toEqual([[1, 0, 0, null], null, ['changed', 'changed', 'changed', 'changed']]);
    // 넓이는 같고 자리만 다르다
    expect(s.rows[0]!.split('|').slice(2)).toEqual(['5.5195', '5.5195']);
  });
  it('이름 글과 벽 몇 줄만 함께 옮겨진 판은 옮겨진 도면으로 여기지 않고 묻는다', async () => {
    const [xs, names] = [[-2090, -610, 910, 5720, 45130], [0, 1, 2, 3].map(() => ['객실', '객실', '객실'])];
    const none = ['h0.1', 'h2.2', 'h3.1'];
    await measure({ xs, ys: [10, 2830, 7350, 11740], names, none }, [[-1300, 900], [-1300, 9000], [100, 900], [100, 5000], [100, 9000], [3000, 900], [3000, 5000], [9000, 900], [9000, 9000]].map(([x, y]) => ({ x: x!, y: y! })));
    const s = await next({ xs, ys: [10, 2030, 7250, 10940], names, none });
    expect(s.found.why).not.toBeNull();
  });
  it('도면을 옮기고 벽 셋을 거의 함께 옮겼으면, 벽을 따라간 이름 셋보다 꼭 맞는 방 하나를 믿는다', async () => {
    const [ys, names] = [[0, 3000], [['거실'], ['침실'], ['주방'], ['욕실'], ['현관']]];
    await measure({ xs: [0, 4000, 9000, 13000, 18000, 20000], ys, names }, [2000, 6000, 11000, 15000, 19000].map((x) => ({ x, y: 1000 })));
    const s = await next({ xs: [-500, 4290, 9300, 13310, 18000, 20000], ys, names, lines: [[-90000, 0, -89000, 0], [90000, 9000, 91000, 9000]] }, 16810, 49000);
    expect([toOf(s), s.rows.map((r) => r.split('|')[1])]).toEqual([[1, 16810, 49000, 'name'], ['changed', 'changed', 'changed', 'changed', 'same']]);
  });
  it('도면을 옮기고 바깥벽 하나를 더 옮겨 이름과 범위가 함께 비켜나도, 모양이 같은 방에 맞춰 옮긴 만큼을 찾는다', async () => {
    const [ys, names] = [[0, 3000], [['거실'], ['침실'], ['주방'], ['욕실']]];
    await measure({ xs: [0, 4000, 8000, 12000, 16000], ys, names }, [2000, 6000, 10000, 14000].map((x) => ({ x, y: 1000 })));
    // 도면 틀은 그대로라 범위로는 알 수 없고, 뒤의 두 이름은 벽을 따라 60과 110 더 옮겨져 네 이름이 옮겨진 만큼의 가운뎃값은 60 어긋난다.
    // 모양이 그대로인 방은 거실뿐이다
    const s = await next({ xs: [0, 4000, 8060, 12110, 16200], ys, names, lines: [[-90000, 0, -89000, 0], [90000, 9000, 91000, 9000]] }, 16810, 49000);
    expect([toOf(s), s.rows.map((r) => r.split('|')[1])]).toEqual([[1, 16810, 49000, 'part'], ['same', 'changed', 'changed', 'changed']]);
  });
  it('전에 닫히지 않던 줄이 새 판에서 닫히면 앞 값 없이 그렇다고 적는다', async () => {
    const g: Grid = { xs: [0, 4000, 9000], ys: [0, 3000], names: [['거실'], ['침실']] };
    await measure(g, [{ x: 2000, y: 1000 }, { x: 6000, y: 1000 }]);
    // 둘째 판에서 침실의 바깥벽을 열고 간직한다
    const open = await next({ ...g, gap: ['v2.0'] });
    expect(open.rows).toEqual(['거실|same|12.0000|12.0000', '침실|gone|15.0000|-']);
    const shut = desk(draw(g), '평면도_v3.dwg');
    const found = (await findKept(shut.rooms, shut.l))!;
    await shut.rooms.adopt(shut.l, found);
    expect([found.rec.name, shut.rooms.pastRows(shut.l).map((r) => `${r.name}|${r.verdict}|${r.was}|${m2(r.now!)}`)]).toEqual(['평면도_v2.dwg', ['거실|same|12000000|12.0000', '침실|back|null|15.0000']]);
  });
});

describe('앞 목록을 재는 사이의 고침', () => {
  const G: Grid = { xs: [0, 3000, 7000, 12000], ys: [0, 4000], names: [['침실'], ['거실'], ['주방']] };
  const AT = [{ x: 1500, y: 1000 }, { x: 5000, y: 1000 }, { x: 9000, y: 1000 }];
  /** 줄 하나를 잴 때마다 쉬게 해, 첫 줄을 잰 다음 도면이나 판을 만진 것처럼 고친다 */
  async function amid(change: (rooms: Rooms, l: RoomList) => unknown): Promise<{ l: RoomList }> {
    await measure(G, AT);
    const { rooms, l } = desk(draw(G), '평면도.dwg');
    const found = (await findKept(rooms, l))!;
    // 판에서 묻는 동안에는 빈 목록을 이미 재어 두었다
    await rooms.fresh(l);
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (t += 100));
    const job = rooms.adopt(l, found);
    await vi.waitFor(() => expect(l.rooms).toHaveLength(3));
    const more = change(rooms, l);
    await job;
    await more;
    await rooms.fresh(l);
    return { l };
  }
  it('줄을 지우면 남은 줄이 제 앞 값을 지킨다', async () => {
    const { l } = await amid((rooms, q) => rooms.remove(q, q.rooms[0]!.id));
    expect([l.rooms.map((r) => `${r.name}|${m2(r.a)}`), l.past, l.sames?.name]).toEqual([['거실|16.0000', '주방|20.0000'], null, '평면도.dwg']);
    expect(keptLists()[0]!.rooms.map((r) => r.name)).toEqual(['거실', '주방']);
  });
  it('모두 지우면 빈 목록이고 이 브라우저의 기록도 비운다', async () => {
    const { l } = await amid((rooms, q) => rooms.clear(q));
    expect([l.rooms, l.past, l.sames, keptLists().map((k) => k.rooms.length)]).toEqual([[], null, null, [0]]);
  });
  it('고친 이름이 남는다', async () => {
    const { l } = await amid((rooms, q) => rooms.rename(q, q.rooms[2]!.id, '부엌'));
    expect(l.rooms.map((r) => [r.name, r.typed])).toEqual([['침실', false], ['거실', false], ['부엌', true]]);
    expect(keptLists()[0]!.rooms.map((r) => r.name)).toEqual(['침실', '거실', '부엌']);
  });
  it('누른 방은 앞 목록을 다 잰 다음에 더한다: 이미 있는 방이면 그 줄이다', async () => {
    const { l } = await amid(async (rooms, q) => {
      await rooms.fresh(q);
      const p = AT[1]!;
      expect(rooms.add(q, { space: MODEL_SPACE, vp: '', p, px: 20, view: [p.x - 9000, p.y - 7000, p.x + 9000, p.y + 7000], to: (z: P) => z } as never)).toMatchObject({ old: true });
    });
    expect(l.rooms.map((r) => r.state)).toEqual(['ok', 'ok', 'ok']);
  });
});

/** 명령 하나: 찍은 줄과 그만두기 */
function command(): { ctx: never; said: string[]; stop: () => void } {
  const [said, c] = [[] as string[], new AbortController()];
  return { ctx: { signal: c.signal, print: (t: string) => said.push(t) } as never, said, stop: () => c.abort() };
}
/** 도면을 막 연 목록: 아직 앞 목록을 찾지 않았다 */
function shut(g: Grid, name = '평면도.dwg', mark = ''): { rooms: Rooms; l: RoomList; ensure: ReturnType<typeof vi.fn> } {
  const doc = draw(g);
  if (mark) doc.header.set('$FINGERPRINTGUID', mark as never);
  const d = desk(doc, name);
  d.l.looked = false;
  const ensure = vi.fn(async () => {});
  Object.assign(d.rooms.app, { ensureScene: ensure });
  return { ...d, ensure };
}
const press = async (rooms: Rooms, l: RoomList, at: P[]): Promise<void> => {
  for (const p of at) rooms.add(l, { space: MODEL_SPACE, vp: '', p, px: 20, view: [p.x - 9000, p.y - 7000, p.x + 9000, p.y + 7000], to: (q: P) => q } as never);
  await rooms.fresh(l);
  rooms.keep(l);
};

describe('찾는 사이에 그만둔 명령', () => {
  const G: Grid = { xs: [0, 6000, 10000], ys: [0, 4000, 7000], names: [['거실', '주방'], ['침실', '욕실']] };
  const AT = [{ x: 3000, y: 1500 }, { x: 8000, y: 1500 }, { x: 3000, y: 5000 }, { x: 8000, y: 5000 }];
  const NAMES = ['거실', '침실', '주방', '욕실'];

  it('다시 부르면 그때 찾는다. 그 뒤 누른 방도 같은 기록에 남아, 다음에 열어도 방 넷이다', async () => {
    await measure(G, AT);
    const { rooms, l } = shut(G);
    const [a, b] = [command(), command()];
    const first = rooms.recall(l, a.ctx);
    a.stop();
    await first;
    expect([l.rooms.length, l.looked, a.said]).toEqual([0, false, []]);
    await rooms.recall(l, b.ctx);
    expect([l.rooms.map((r) => r.name), b.said.length]).toEqual([NAMES, 2]);
    await press(rooms, l, [AT[0]!]);
    expect(keptLists().map((k) => k.rooms.length)).toEqual([4]);
    const d = shut(G);
    await d.rooms.recall(d.l, command().ctx);
    expect(d.l.rooms.map((r) => r.name)).toEqual(NAMES);
  });

  it('찾기가 끝나기 전에 다시 부르면 하던 찾기를 이어 기다린다. 산 명령만 결과를 한 번 적는다', async () => {
    await measure(G, AT);
    const { rooms, l, ensure } = shut(G);
    const [a, b] = [command(), command()];
    const first = rooms.recall(l, a.ctx);
    a.stop();
    await rooms.recall(l, b.ctx);
    await first;
    expect([l.rooms.map((r) => r.name), a.said, b.said.length, ensure.mock.calls.length]).toEqual([NAMES, [], 2, 1]);
  });

  it('그 사이 도면을 고쳤으면 새로 찾는다', async () => {
    await measure(G, AT);
    const { rooms, l, ensure } = shut(G);
    const a = command();
    const first = rooms.recall(l, a.ctx);
    a.stop();
    l.st.gen++;
    await rooms.recall(l, command().ctx);
    await first;
    expect([l.rooms.length, ensure.mock.calls.length, l.seeking]).toEqual([4, 2, null]);
  });

  it('쓸지 물을 목록도 잃지 않는다. 다른 도면으로 갔다 와도 같다', async () => {
    await measure(G, AT);
    const { rooms, l } = shut({ xs: [0, 5000, 9000], ys: [0, 3000, 8000], names: [['회의실', '창고'], ['탕비실', '복도']] });
    const first = rooms.recall(l, command().ctx);
    Object.assign(rooms.app, { active: null });
    await first;
    expect([l.offer, l.looked]).toEqual([null, false]);
    Object.assign(rooms.app, { active: l.st });
    const b = command();
    await rooms.recall(l, b.ctx);
    expect([l.offer?.why, b.said]).toEqual(['name', ['이 도면에 쓸 만한 앞 목록이 있습니다. 판에서 쓸지 고르십시오.']]);
  });

  it('다시 재는 도중에 그만두면 끝까지 재어 목록에 남기고, 다시 불러도 기록과 줄이 늘지 않는다', async () => {
    await measure(G, AT);
    const was = localStorage.getItem(ROOMS_KEY);
    const { rooms, l } = shut(G);
    await rooms.fresh(l);
    let t = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => (t += 100));
    const a = command();
    const first = rooms.recall(l, a.ctx);
    await vi.waitFor(() => expect(l.rooms).toHaveLength(4));
    a.stop();
    await rooms.recall(l, command().ctx);
    await rooms.fresh(l);
    expect(l.rooms.map((r) => `${r.name}|${r.state}`)).toEqual(NAMES.map((n) => `${n}|ok`));
    await first;
    expect([l.rooms.length, l.sames?.name, localStorage.getItem(ROOMS_KEY) === was]).toEqual([4, '평면도.dwg', true]);
  });

  it('찾는 사이 판에서 직접 고른 목록이 먼저고, 그 목록도 기록에 남는다', async () => {
    await measure(G, AT, '딴 이름.dwg');
    const { rooms, l } = shut(G);
    const first = rooms.recall(l, command().ctx);
    expect(await rooms.take(l, keptLists()[0]!)).toBe(true);
    await first;
    expect([l.rooms.length, l.past?.name, keptLists().map((k) => k.name).sort()]).toEqual([4, '딴 이름.dwg', ['딴 이름.dwg', '평면도.dwg']]);
  });
});

describe('파일 이름이 같은 도면이 여럿', () => {
  /** 현장 i의 평면도: 크기와 방 이름이 모두 다르다 */
  const site = (i: number): Grid => ({ xs: [0, 5000 + 700 * i, 11000 + 900 * i], ys: [0, 3500 + 400 * i, 8000 + 500 * i], names: [[`가${i}`, `나${i}`], [`다${i}`, `라${i}`]] });
  const AT = [{ x: 2000, y: 1500 }, { x: 9500, y: 1500 }, { x: 2000, y: 7000 }, { x: 9500, y: 7000 }];
  /** 도면마다 재고 닫는다. 나중에 잰 것이 새 기록이다 */
  async function visit(g: Grid, at: P[], name = '평면도.dwg', mark = ''): Promise<{ rooms: Rooms; l: RoomList }> {
    const d = shut(g, name, mark);
    d.l.looked = true;
    await press(d.rooms, d.l, at);
    const v = JSON.parse(localStorage.getItem(ROOMS_KEY)!) as { lists: { time: number }[] };
    v.lists.forEach((k, i) => (k.time = 1000 + i));
    localStorage.setItem(ROOMS_KEY, JSON.stringify(v));
    return d;
  }
  const seek = async (g: Grid, name = '평면도.dwg', mark = ''): Promise<{ rooms: Rooms; l: RoomList; found: Offer | null }> => {
    const d = shut(g, name, mark);
    return { ...d, found: await findKept(d.rooms, d.l) };
  };
  const brief = (f: Offer | null): unknown[] => [f?.why, f?.own, f?.rec.rooms.map((r) => r.name).join()];

  it('여섯 도면을 차례로 재고 다시 열면 모두 묻지 않고 제 목록을 쓴다', async () => {
    const all = [0, 1, 2, 3, 4, 5];
    for (const i of all) await visit(site(i), AT);
    const seen = [];
    for (const i of all) seen.push(brief((await seek(site(i))).found));
    expect(seen).toEqual(all.map((i) => [null, true, `가${i},다${i},나${i},라${i}`]));
  });

  it('새 판도 앞 판의 이름이 같은 여섯 가운데 제 앞 판을 찾고, 통째로 옮긴 도면도 찾는다', async () => {
    for (const i of [0, 1, 2, 3, 4, 5]) await visit(site(i), AT);
    expect(brief((await seek(site(0), '평면도_v2.dwg')).found)).toEqual([null, false, '가0,다0,나0,라0']);
    const { rooms, l } = desk(draw(site(0), 51234, -20000), '평면도.dwg');
    const f = (await findKept(rooms, l))!;
    expect([...brief(f), f.to.x, f.to.y]).toEqual([null, true, '가0,다0,나0,라0', 51234, -20000]);
  });

  it('같은 평형의 현장 여섯이 방 하나만 다르면, 바뀌지 않은 도면은 많이 비슷한 새 목록이 아니라 모두 맞는 제 목록이다', async () => {
    const flat = (i: number): Grid => ({ xs: [0, 6000, 10000], ys: [0, 4000, 7000], names: [['거실', '주방'], ['침실', '욕실']], boxes: [[7000, 1000, 7300 + 100 * i, 1500]] });
    const at = [{ x: 3000, y: 1500 }, { x: 9000, y: 3000 }, { x: 3000, y: 5000 }, { x: 8000, y: 5000 }];
    for (const i of [0, 1, 2, 3, 4, 5]) await visit(flat(i), at);
    const seen = [];
    for (const i of [0, 1, 2, 3, 4, 5]) seen.push((await seek(flat(i))).found!.rec.rooms[1]!.raw / 1e6);
    expect(seen.map((a) => a.toFixed(2))).toEqual(['15.85', '15.80', '15.75', '15.70', '15.65', '15.60']);
  });

  it('도면의 지문이 같은 목록이 먼저다: 고친 도면은 우연히 모두 맞는 다른 도면이 아니라 제 앞 값과 견준다', async () => {
    const G: Grid = { xs: [0, 6000, 10000], ys: [0, 4000, 7000], names: [['거실', '주방'], ['침실', '욕실']] };
    const at = [{ x: 3000, y: 1500 }, { x: 8000, y: 1500 }, { x: 3000, y: 5000 }, { x: 8000, y: 5000 }];
    await visit({ ...G, xs: [0, 6500, 10000] }, at, '평면도.dwg', 'MINE');
    await visit(G, at, '평면도.dwg', 'OTHER');
    const { found } = await seek(G, '평면도.dwg', 'MINE');
    expect([found!.why, found!.rec.mark, m2(found!.rec.rooms[0]!.raw)]).toEqual([null, 'MINE', '26.0000']);
  });

  for (const [what, mark] of [['지문 없는 도면', ''], ['한 템플릿에서 나와 지문이 같은 도면', 'SAME']] as const)
    it(`${what}: 이름이 같은 다른 도면에서 목록을 모두 지웠어도 제 목록을 찾고, 지운 도면은 비슷한 도면이 있어도 비어 있다`, async () => {
      await visit(site(0), AT, '평면도.dxf', mark);
      // 지울 도면과 방 셋이 같은 다른 현장
      const near = { ...site(5), boxes: [[1000, 1000, 1500, 1500]] };
      await visit(near, AT, '평면도.dxf', mark);
      const { rooms, l } = await visit(site(5), AT, '평면도.dxf', mark);
      rooms.clear(l);
      await rooms.fresh(l);
      rooms.keep(l);
      expect(keptLists().map((k) => k.rooms.length).sort()).toEqual([0, 4, 4]);
      expect(brief((await seek(site(0), '평면도.dxf', mark)).found)).toEqual([null, true, '가0,다0,나0,라0']);
      expect(brief((await seek(site(5), '평면도.dxf', mark)).found)).toEqual([null, true, '']);
    });

  it('지문이 다른 같은 평형의 현장을 재도 먼저 잰 현장의 기록을 덮지 않는다. 지문만 새로 붙은 같은 도면은 기록 하나를 이어 쓴다', async () => {
    const flat = (w: number): Grid => ({ xs: [0, 6000, 10000], ys: [0, 4000, 7000], names: [['거실', '주방'], ['침실', '욕실']], boxes: [[7000, 1000, 7000 + w, 1500]] });
    const at = [{ x: 3000, y: 1500 }, { x: 9000, y: 3000 }, { x: 3000, y: 5000 }, { x: 8000, y: 5000 }];
    await visit(flat(300), at, '평면도.dwg', 'ONE');
    const two = await seek(flat(500), '평면도.dwg', 'TWO');
    expect([two.found!.why, two.found!.own]).toEqual([null, false]);
    await two.rooms.adopt(two.l, two.found!);
    expect(keptLists().map((k) => `${k.mark} ${m2(k.rooms[1]!.raw)}`).sort()).toEqual(['ONE 15.8500', 'TWO 15.7500']);
    const again = await seek(flat(300), '평면도.dwg', 'NEW');
    expect([again.found!.own, again.found!.rec.mark]).toEqual([true, 'ONE']);
  });

  it('이름만 같은 다른 도면의 목록을 쓴다고 해도 그 도면의 기록은 그대로 남는다', async () => {
    await visit(site(0), AT);
    const { rooms, l, found } = await seek(site(5));
    expect(found!.why).toBe('name');
    await rooms.adopt(l, found!);
    expect(keptLists().map((k) => k.rooms.length)).toEqual([4, 4]);
    expect(brief((await seek(site(0))).found)).toEqual([null, true, '가0,다0,나0,라0']);
  });
});
