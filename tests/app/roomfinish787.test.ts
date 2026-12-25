// @vitest-environment jsdom
/**
 * 787차: 방의 벽에 난 문과 창을 찾아 걸레받이와 벽면적을 셈한다. 방은 모두 안쪽 4000 × 3000이고 답은 그 치수에서 손으로 셈했다(둘레 14000).
 * 두 줄 벽은 두께 200으로 방 밖에 놓인다. 자리는 아래 벽(y = 0)에 난다
 */
import { describe, expect, it } from 'vitest';
import { type CadDocument, type Entity, MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { packLw } from '../../src/core/lwpoly';
import { createNewDocument } from '../../src/core/newdoc';
import { isWallName, saysOf } from '../../src/edit/hatch/doorways';
import type { RoomRule } from '../../src/app/roomrule';
import { H, define, insertOf, put } from './nestmodel';
import { desk } from './roomdesk';

type XY = readonly [number, number];
type Draw = Entity[];
const at = ([x, y]: XY) => ({ x, y, z: 0 });
const L = (a: XY, b: XY, layer = '0'): Entity => ({ ...entityDefaults(), type: 'LINE', handle: H(), layer, start: at(a), end: at(b) }) as unknown as Entity;
const path = (pts: readonly XY[], layer = '0', closed = true): Entity =>
  ({ ...entityDefaults(), type: 'LWPOLYLINE', handle: H(), layer, ...packLw(pts.map(([x, y]) => ({ x, y, bulge: 0, startWidth: 0, endWidth: 0 }))), closed, plinegen: false, constantWidth: 0, elevation: 0 }) as unknown as Entity;
const box = (x0: number, y0: number, x1: number, y1: number, layer = '0'): Entity => path([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], layer);
/** 가운데 c, 반지름 r, 각은 도 */
const arc = (c: XY, r: number, from: number, to: number, layer = '0', linetype?: string): Entity =>
  ({ ...entityDefaults(), type: 'ARC', handle: H(), layer, center: at(c), radius: r, startAngle: (from * Math.PI) / 180, endAngle: (to * Math.PI) / 180, thickness: 0, ...(linetype ? { linetype } : {}) }) as unknown as Entity;

/** 아래 벽의 자리들을 비운 방. 마구리까지 그린다. 두 줄 벽이면 바깥 면도 같은 데서 끊긴다 */
function room(holes: readonly XY[] = [], { thick = 200, capped = true, layer = '0' } = {}): Draw {
  const cut = (y: number, x0: number, x1: number): Draw => {
    const xs = [x0, ...holes.flat(), x1];
    return Array.from({ length: xs.length / 2 }, (_, i) => L([xs[2 * i]!, y], [xs[2 * i + 1]!, y], layer));
  };
  const side: Draw = [path([[0, 0], [0, 3000], [4000, 3000], [4000, 0]], layer, false), ...cut(0, 0, 4000)];
  if (!thick) return side;
  const t = thick;
  return [...side, path([[-t, -t], [-t, 3000 + t], [4000 + t, 3000 + t], [4000 + t, -t]], layer, false), ...cut(-t, -t, 4000 + t), ...(capped ? holes.flat().map((x) => L([x, 0], [x, -t], layer)) : [])];
}
/** 방 안으로 여는 문짝과 호. 경첩은 왼쪽 */
const inward = (x: number, r: number, layer = '0'): Draw => [L([x, 0], [x, r], layer), arc([x, 0], r, 0, 90, layer)];
/** 밖으로 여는 문. 경첩은 바깥 면(y = -200)의 왼쪽 */
const outward = (x: number, r: number, y = -200, layer = '0'): Draw => [L([x, y], [x, y - r], layer), arc([x, y], r, 270, 360, layer)];
const rows = (x0: number, x1: number, ys: readonly number[], layer = '0'): Draw => ys.map((y) => L([x0, y], [x1, y], layer));

interface Seen {
  skirt: number;
  door: number[];
  open: number[];
  window: number[];
  unsure: number[];
  loose: number;
}
/** 방 한가운데 위쪽을 눌러 찾은 것 */
function look(ents: Draw, { rule = {}, prep = () => {}, k = 1, ins = 4, p = [3000, 2500] }: { rule?: Partial<RoomRule>; prep?: (d: CadDocument) => void; k?: number; ins?: number; p?: XY } = {}) {
  const doc = createNewDocument('metric');
  prep(doc);
  put(doc, ...ents);
  const { rooms, l } = desk(doc, 'a.dwg', ins);
  l.finish.on = true;
  l.rule = { ...l.rule, ...rule };
  const q = { x: p[0] * k, y: p[1] * k };
  const got = rooms.add(l, { space: MODEL_SPACE, vp: '', p: q, px: 20 * k, view: [q.x - 9000 * k, q.y - 7000 * k, q.x + 9000 * k, q.y + 7000 * k], to: (v: XY) => v } as never);
  if (typeof got === 'string') throw new Error(got);
  return { rooms, l, r: got.room };
}
function find(ents: Draw, how: Parameters<typeof look>[1] = {}): Seen {
  const { rooms, l, r } = look(ents, how);
  const mm = (v: number): number => Math.round(v / (how?.k ?? 1));
  const of = (kind: string): number[] => r.walls!.ways.filter((w) => w.kind === kind).map((w) => mm(w.w)).sort((a, b) => a - b);
  return { skirt: mm(rooms.quantity(l, r)!.skirt), door: of('door'), open: of('open'), window: of('window'), unsure: of('unsure'), loose: r.walls!.loose.n };
}
const none: Seen = { skirt: 14000, door: [], open: [], window: [], unsure: [], loose: 0 };
/** 어긋난 것만 모아 한 번에 본다 */
function same(table: Record<string, [Draw, Partial<Seen>, Parameters<typeof look>[1]?]>): void {
  const wrong = Object.entries(table).flatMap(([name, [ents, want, how]]) => {
    const [got, all] = [JSON.stringify(find(ents, how)), JSON.stringify({ ...none, ...want })];
    return got === all ? [] : [`${name}: ${got} 이어야 할 것 ${all}`];
  });
  expect(wrong).toEqual([]);
}
const HOLE: XY = [1000, 1900];

describe('문의 폭은 걸레받이에서 빠진다', () => {
  it('문짝과 호로 그린 문: 안팎 · 문턱 · 두 짝 · 문틀 · 두꺼운 문짝', () => {
    same({
      안으로: [[...room([HOLE]), ...inward(1000, 900)], { skirt: 13100, door: [900] }],
      밖으로: [[...room([HOLE]), ...outward(1000, 900)], { skirt: 13100, door: [900] }],
      '밖으로, 문턱 두 줄': [[...room([HOLE]), ...outward(1000, 900), ...rows(...HOLE, [0, -200])], { skirt: 13100, door: [900] }],
      '두 짝': [[...room([[1000, 2600]]), ...inward(1000, 800), L([2600, 0], [2600, 800]), arc([2600, 0], 800, 90, 180)], { skirt: 12400, door: [1600] }],
      // 문틀 40씩, 문짝의 두께 40: 벽에서 벽까지는 900이고 호의 반지름은 820
      '문틀과 두꺼운 문짝': [[...room([HOLE]), box(1000, -200, 1040, 0), box(1860, -200, 1900, 0), box(1040, 0, 1080, 820), arc([1040, 0], 820, 0, 90)], { skirt: 13100, door: [900] }],
      '마구리 없는 벽 끝': [[...room([HOLE], { capped: false }), ...inward(1000, 900)], { skirt: 13100, door: [900] }],
      '한 줄 벽': [[...room([HOLE], { thick: 0 }), ...inward(1000, 900)], { skirt: 13100, door: [900] }],
      // 문짝이 옆벽에 붙었다: 문짝 뒤의 벽도 걸레받이가 있다
      '구석에 단 문': [[...room([[0, 900]], { thick: 0 }), ...inward(0, 900)], { skirt: 13100, door: [900] }],
    });
  });
  it('숨은선으로 그린 호, 가로로만 줄인 블록(타원의 호), 피트 도면', () => {
    const dash = (d: CadDocument): void => void d.linetypes.set('HIDDEN', { name: 'HIDDEN', handle: 'LT9', description: '', patternLength: 9, elements: [{ length: 6 }, { length: -3 }] } as never);
    const block = (d: CadDocument): void => define(d, 'DOOR-1000', inward(0, 1000));
    // 인치 도면: 같은 방을 통째로 25.4분의 1로 넣는다
    const [k, all] = [1 / 25.4, { s: [1 / 25.4, 1 / 25.4, 1], rot: 0, n: [0, 0, 1], cols: 1, rows: 1, dx: 0, dy: 0 } as const];
    const small = (d: CadDocument): void => define(d, 'PLAN', [...room([HOLE]), ...outward(1000, 900)]);
    same({
      숨은선: [[...room([HOLE]), L([1000, 0], [1000, 900]), arc([1000, 0], 900, 0, 90, '0', 'HIDDEN'), L([1000, 0], [1900, 0])], { skirt: 13100, door: [900] }, { prep: dash }],
      '줄인 블록': [[...room([HOLE]), insertOf('DOOR-1000', { at: [1000, 0, 0], s: [0.9, 1, 1], rot: 0, n: [0, 0, 1], cols: 1, rows: 1, dx: 0, dy: 0 })], { skirt: 13100, door: [900] }, { prep: block }],
      '인치 도면': [[insertOf('PLAN', { at: [0, 0, 0], ...all })], { skirt: 13100, door: [900] }, { prep: small, k, ins: 1 }],
    });
  });
  it('막고 잰 열린 자리: 아무것도 없으면 트인 데, 문짝만 떠 있으면 문, 벽으로 고르지 않은 도면층의 문짝도 본다', () => {
    const gap = { gap: 1000 };
    same({
      '트인 데': [room([HOLE]), { skirt: 13100, open: [900] }, { rule: gap }],
      '문짝만': [[...room([HOLE]), L([1000, 0], [1450, 779])], { skirt: 13100, door: [900] }, { rule: gap }],
      // 두 벽이 다 모서리 앞에서 끝났다: 모서리까지 이어 막은 것은 문인지 알 수 없다
      '모서리의 틈': [[path([[0, 500], [0, 3000], [4000, 3000], [4000, 0], [400, 0]], '0', false)], { unsure: [900] }, { rule: gap }],
      '벽 도면층만': [[...room([HOLE], { layer: 'WALL' }), ...inward(1000, 900, 'DOOR')], { skirt: 13100, door: [900] }, { rule: { ...gap, layers: { only: true, names: new Set(['WALL']) } } }],
    });
  });
});

describe('창은 걸레받이에 남고, 모르는 것은 빼지 않고 말한다', () => {
  it('두 면과 유리, 유리 두 줄, 마구리 없는 벽의 창, 한 줄 벽에 걸친 네모, 이름으로 아는 창', () => {
    const wide: XY = [1000, 2800];
    same({
      '네 줄': [[...room([wide]), ...rows(...wide, [0, -80, -120, -200])], { window: [1800] }],
      '유리 두 줄': [[...room([wide]), ...rows(...wide, [-80, -120])], { window: [1800] }],
      '마구리 없음': [[...room([wide], { capped: false }), ...rows(...wide, [0, -100, -200])], { window: [1800] }],
      '한 줄 벽의 네모': [[...room([wide], { thick: 0 }), box(1000, -50, 2800, 50)], { window: [1800] }],
      '창 도면층의 한 줄': [[...room([wide]), ...rows(...wide, [-100], '창')], { window: [1800] }],
    });
  });
  it('줄 하나로 막힌 자리와 어긋나 겹친 두 짝은 모른다고 하고, 이름이 있으면 그것을 따른다', () => {
    const wide: XY = [1000, 2800];
    const sashes = (layer?: string): Draw => [box(1000, -100, 1950, -60, layer), box(1850, -140, 2800, -100, layer), ...rows(...wide, [0, -200], layer)];
    same({
      '안쪽 줄만': [[...room([wide]), ...rows(...wide, [0])], { unsure: [1800] }],
      // 둘레가 유리까지 들어갔다 나온 길이가 아니라 곧은 폭을 센다
      '유리 한 줄': [[...room([wide]), ...rows(...wide, [-100])], { unsure: [1800] }],
      '두 짝': [[...room([wide]), ...sashes()], { unsure: [1800] }],
      '문 도면층의 두 짝': [[...room([wide]), ...sashes('A-DOOR')], { skirt: 12200, door: [1800] }],
      '창호 도면층의 두 짝': [[...room([wide]), ...sashes('창호')], { unsure: [1800] }],
      '문 가운데에 그은 창의 줄': [[...room([HOLE]), ...outward(1000, 900), ...rows(...HOLE, [0, -80, -120, -200])], { unsure: [900] }],
    });
  });
});

describe('문이 아닌 것은 벽 그대로다', () => {
  it('덧기둥 · 벽감 · 붙박이 가구 · 둥근 구석 · 부채꼴 · 벽 속의 마감선 · 옆방의 가구', () => {
    same({
      // 벽에서 300 나온 기둥: 양옆이 더 든다
      덧기둥: [[...room(), path([[1500, 0], [1500, 300], [1900, 300], [1900, 0]], '0', false)], { skirt: 14600 }],
      벽감: [[path([[0, 0], [0, 3000], [4000, 3000], [4000, 0], [1900, 0], [1900, -100], [1000, -100], [1000, 0]]), box(-200, -200, 4200, 3200)], { skirt: 14200 }],
      '벽에 붙은 가구': [[...room(), box(1000, 0, 2800, 600, '가구')], { skirt: 15200 }],
      // 반지름 900의 둥근 구석: 1800이 빠지고 4분의 1 원이 든다
      '둥근 구석': [[L([900, 0], [4000, 0]), path([[4000, 0], [4000, 3000], [0, 3000], [0, 900]], '0', false), arc([900, 900], 900, 180, 270)], { skirt: Math.round(14000 - 1800 + 450 * Math.PI) }],
      '구석의 부채꼴 샤워실': [[...room([], { thick: 0 }), arc([0, 0], 900, 0, 90)], { skirt: Math.round(14000 - 1800 + 450 * Math.PI) }],
      '벽 속의 마감선': [[...room(), box(-60, -60, 4060, 3060)], {}],
      '벽 너머의 가구': [[...room(), box(1000, -350, 2000, -260)], {}],
    });
  });
  it('문 곁의 폭이 같은 벽 토막과, 옆방에서 우리 벽에 나란히 열린 문짝', () => {
    same({
      // 두 문 사이의 벽도 900
      '두 문 사이': [[...room([[500, 1400], [2300, 3200]]), ...inward(500, 900), ...outward(2300, 900), ...rows(2300, 3200, [0])], { skirt: 12200, door: [900, 900] }],
      // 옆방의 문: 경첩이 왼쪽 벽의 바깥 면에서 150 떨어진 데 있고 문짝이 그 벽과 나란하다
      '나란히 열린 문짝': [[...room(), L([-350, 1000], [-350, 1900]), arc([-350, 1000], 900, 90, 180), L([-1250, 1000], [-350, 1000])], {}],
    });
  });
  it('따로 선 기둥은 이름이 기둥일 때만 넣고, 가구는 수를 말한다', () => {
    const { rooms, l, r } = look([...room(), box(2000, 1000, 2400, 1400, '기둥'), box(500, 1500, 1500, 2500, '가구'), box(3300, 500, 3700, 900)]);
    expect([rooms.quantity(l, r)!.skirt, r.walls!.loose]).toEqual([14000 + 1600, { n: 2, per: 4000 + 1600 }]);
  });
});

describe('높이와 벽면적', () => {
  const ents = [...room([HOLE, [2300, 3500]]), ...inward(1000, 900), ...rows(2300, 3500, [0, -100, -200])];
  it('드는 높이가 다 있을 때만 셈하고, 방만의 높이가 먼저이고, 문이 천장보다 높으면 천장까지만 뺀다', () => {
    const { rooms, l, r } = look(ents);
    const q = () => ((x) => [x.wall === null ? null : Math.round(x.wall), x.lack])(rooms.quantity(l, r)!);
    const out: unknown[] = [q()];
    for (const f of [{ tall: 2400 }, { door: 2100 }, { window: 1200 }, { door: 9999 }]) {
      Object.assign(l.finish, f);
      out.push(q());
    }
    r.tall = 3000;
    Object.assign(l.finish, { door: 2100 });
    out.push(q());
    // 문 900 × 2100, 창 1200 × 1200
    expect(out).toEqual([
      [null, ['tall', 'door', 'window']], [null, ['door', 'window']], [null, ['window']], [14000 * 2400 - 900 * 2100 - 1200 * 1200, []],
      [14000 * 2400 - 900 * 2400 - 1200 * 1200, []], [14000 * 3000 - 900 * 2100 - 1200 * 1200, []],
    ]);
  });
  it('끄고 있으면 문과 창을 찾지 않는다', () => {
    const { rooms, l } = look(ents);
    l.finish.on = false;
    l.rooms = [];
    const p = { x: 3000, y: 2500 };
    const got = rooms.add(l, { space: MODEL_SPACE, vp: '', p, px: 20, view: [-6000, -4500, 12000, 9500], to: (v: unknown) => v } as never) as { room: { walls: unknown; per: number } };
    expect([got.room.walls, Math.round(got.room.per)]).toEqual([null, Math.round(14000 - 900 + 900 + 450 * Math.PI)]);
  });
});

it('이름은 낱말로 떼어 읽는다', () => {
  const says = Object.fromEntries(['A-DOOR', 'D900', '문', '현관문', '창문', '창', 'A-WIN-FRAME', 'GLAZING', '창호', 'DOOR_WINDOW', '문자', '창고', '방문자', 'WINDING', 'XREF|DOOR', '门', '窗', 'ドア'].map((k) => [k, saysOf(k)]));
  expect(says).toEqual({ 'A-DOOR': 'door', D900: null, 문: 'door', 현관문: 'door', 창문: 'window', 창: 'window', 'A-WIN-FRAME': 'window', GLAZING: 'window', 창호: 'either', DOOR_WINDOW: 'either', 문자: null, 창고: null, 방문자: null, WINDING: null, 'XREF|DOOR': 'door', 门: 'door', 窗: 'window', ドア: 'door' });
  expect(['WALL', 'A-COLS', '기둥', '벽체', 'COL', 'COLOR', '벽지', '가구'].map(isWallName)).toEqual([true, true, true, true, true, false, false, false]);
  expect(tableKey('door')).toBe('DOOR');
});
