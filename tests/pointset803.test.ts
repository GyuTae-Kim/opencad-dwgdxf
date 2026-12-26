/** 803차: 점 번호와 좌표표(POINTSET)의 셈 — 좌표의 틀과 방위각, 번호의 차례, 경계의 넓이, 파일 읽기와 짝짓기, 도면에 넣고 다시 맞추기. 답은 손으로 적는다 */
import { beforeEach, describe, expect, it } from 'vitest';
import { commitResults } from '../src/app/modify';
import { latePoints } from '../src/app/pointbook';
import { type How, PointSet } from '../src/app/pointset';
import type { Entity, InsertEntity, LeaderEntity, LwPolylineEntity, MTextEntity } from '../src/core/model';
import { packLw } from '../src/core/lwpoly';
import { borderOf } from '../src/edit/points/border';
import { columnsOf, commaText, matched, readRows, rowsOf, twistOf } from '../src/edit/points/files';
import { readFacts } from '../src/edit/check/facts';
import { azimuth, dms, fixed, quadrant, readAngle } from '../src/edit/points/frame';
import { nextNumber, ordered } from '../src/edit/points/names';
import { placeNumbers } from '../src/edit/points/place';
import { readTable } from '../src/edit/table/read';
import { readXlsx, writeXlsx } from '../src/edit/util/xlsx';
import { parseCsv } from '../src/app/titleset';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

beforeEach(() => {
  const kept = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear(), key: () => null, length: 0 } });
});

const say = (s: string): string => s;
const pts = (l: number[][]) => l.map(([x, y]) => ({ x: x!, y: y! }));

class Site extends PlanDoc {
  poly(l: number[][], more: object = {}): string {
    return this.add({ type: 'LWPOLYLINE', ...packLw(l.map(([x, y, bulge = 0]) => ({ x: x!, y: y!, bulge, startWidth: 0, endWidth: 0 }))), closed: true, plinegen: false, constantWidth: 0, elevation: 0, ...more });
  }
  circle = (x: number, y: number, z = 0): string => this.add({ type: 'CIRCLE', center: { x, y, z }, radius: 150 });
}
function open(d: Site, how: Partial<How> = {}) {
  const { st, app } = planApp(d);
  Object.assign(app, { fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  const set = new PointSet(app, st);
  set.set({ how });
  const labels = (): MTextEntity[] => d.doc.blocks.get('*MODEL_SPACE')!.entities.filter((e): e is MTextEntity => e.type === 'MTEXT');
  /** 그 번호의 지시선의 끝 */
  const tip = (e: MTextEntity): number[] => [...(d.doc.entityIndex.get(e.reactors![0]!) as LeaderEntity).verts.slice(0, 2)];
  /** 자리를 (0, 0)으로 답하고 표를 넣는다 */
  const table = async (key: string): Promise<void> => void (await set.insertTable({ ...ctx(), getPoint: async () => ({ point: { x: 0, y: 0 } }) } as never, key));
  const cells = (): string[][] => {
    const e = d.doc.blocks.get('*MODEL_SPACE')!.entities.find((x) => x.type === 'ACAD_TABLE')!;
    const { data } = readTable(e as never, d.doc)!;
    return Array.from({ length: data.rows }, (_, r) => data.cells.slice(r * data.cols, (r + 1) * data.cols).map((c) => c.text));
  };
  const change = (h: string, f: (e: Entity) => Entity): void => void commitResults(app, ctx(), [{ replace: [f(structuredClone(d.doc.entityIndex.get(h)!))] }], 'EDIT', { quiet: true });
  return { st, app, set, labels, tip, table, cells, change };
}

describe('좌표와 방위각', () => {
  it('반올림은 0에서 먼 쪽으로 하고, 방위각은 북에서 시계 방향으로 재어 초를 분으로 올리고, 경계의 넓이는 적은 좌표로 셈한다', () => {
    expect([1.0005, -1.0005, -0.0004, 1.005, 500000.12345].map((v) => fixed(v, 3))).toEqual(['1.001', '-1.001', '0.000', '1.005', '500000.123']);
    // 먼 좌표에서 기준점을 빼며 끝자리가 흔들려도 다섯은 올린다: 540,011.345 − 540,000 = 11.344999999971…
    expect([540011.345 - 540000, 11.345, 11.3449].map((v) => fixed(v, 2))).toEqual(['11.35', '11.35', '11.34']);
    expect(pts([[0, 1], [1, 0], [0, -1], [-1, 0], [1, 1], [-1e-9, 1], [Math.sin(Math.PI / 6 - 1e-7), Math.cos(Math.PI / 6 - 1e-7)]]).map((d) => dms(azimuth(d)))).toEqual(['0°00\'00"', '90°00\'00"', '180°00\'00"', '270°00\'00"', '45°00\'00"', '0°00\'00"', '30°00\'00"']);
    expect(['12°30\'00"', '12d30\'', '-0.5', '12°60\'', '북'].map((s) => ((a) => a && +((a * 180) / Math.PI).toFixed(9))(readAngle(s)))).toEqual([12.5, 12.5, -0.5, null, null]);
    // 10 × 10의 위 변이 바깥으로 부푼 반원: 100 + 12.5π. 시계로 그려도 같고, 안으로 파이면 뺀다
    const round = (l: number[][]) => borderOf(l.map(([x, y, bulge = 0]) => ({ p: { x: 200000 + x!, y: 500000 + y! }, bulge })), 3);
    const [out, back, dent] = [round([[0, 0], [10, 0], [10, 10, 1], [0, 10]]), round([[0, 10, -1], [10, 10], [10, 0], [0, 0]]), round([[0, 0], [10, 0], [10, 10, -1], [0, 10]])];
    expect([out, back, dent].map((b) => [fixed(b.area, 4), fixed(b.real, 4), fixed(b.length, 3), fixed(b.miss, 3)])).toEqual([['139.2699', '139.2699', '45.708', '0.000'], ['139.2699', '139.2699', '45.708', '0.000'], ['60.7301', '60.7301', '45.708', '0.000']]);
    expect([out.sides[2]!.arc!.left, dent.sides[2]!.arc!.left, dms(out.sides[2]!.sec!), +out.sides[2]!.arc!.r.toFixed(9)]).toEqual([false, true, '270°00\'00"', 5]);
    // 1 cm까지 적으면 넓이도 그 좌표의 것이다: (3.34 × 3.33) ÷ 2
    const rough = round([[0, 0], [3.336, 0], [0, 3.334]]);
    expect([rough.crossed, round([[0, 0], [10, 10], [10, 0], [0, 10]]).crossed]).toEqual([false, true]);
    expect(borderOf([[0, 0], [3.336, 0], [0, 3.334]].map(([x, y]) => ({ p: { x: x!, y: y! }, bulge: 0 })), 2).area).toBe(5.5611);
  });

  it('줄마다 매길 때 몇 mm 어긋난 점은 한 줄로 보고, 있는 번호는 건너뛴다', () => {
    const grid = pts([[0, 0], [6000, 4], [12000, -3], [0, 8000], [6000, 7996], [12000, 8001]]);
    expect([ordered(grid, 'rows'), ordered(grid, 'cols'), ordered(grid, 'pick')]).toEqual([[3, 4, 5, 0, 1, 2], [3, 0, 4, 1, 5, 2], [0, 1, 2, 3, 4, 5]]);
    expect(ordered(grid.map((p) => ({ x: -p.y, y: p.x })), 'rows', Math.PI / 2)).toEqual([3, 4, 5, 0, 1, 2]);
    expect(['P', 'B', ''].map((p) => nextNumber(p, ['P01', 'p 12', 'P-3', 'B7', '40', 'PA9'], 1))).toEqual([13, 8, 41]);
  });

  it('글은 서로 겹치지 않고 다른 점과 지시선도 덮지 않는다', () => {
    const list = Array.from({ length: 49 }, (_, i) => ({ p: { x: (i % 7) * 300, y: Math.floor(i / 7) * 300 }, w: 700 }));
    const spots = placeNumbers(list, 250, list.map((x) => x.p));
    const hit = spots.flatMap((a, i) => [...spots.slice(i + 1).filter((b) => a.box.x0 < b.box.x1 && b.box.x0 < a.box.x1 && a.box.y0 < b.box.y1 && b.box.y0 < a.box.y1), ...list.filter(({ p }) => p.x > a.box.x0 && p.x < a.box.x1 && p.y > a.box.y0 && p.y < a.box.y1)]);
    expect(hit).toEqual([]);
  });
});

describe('파일', () => {
  const cols = columnsOf('PNEZD')!;
  const read = (t: string) => readRows(parseCsv(t), cols);
  const brief = (t: string) => read(t).rows.map((r) => [r.no, r.p.y, r.p.x, r.z, r.note]);

  it('고른 차례로 내고, 머리글이 있으면 그 이름을 따라 읽고, 쉼표 소수점과 빈칸으로 나눈 것도 읽는다', async () => {
    const list = [{ no: '001', p: { x: 200.5, y: 100 }, z: 3, note: '말뚝, "북"' }, { no: '1-2', p: { x: -1, y: 2 }, z: null, note: '=A1' }];
    expect(commaText(rowsOf(list, cols, 3), false)).toBe('001,100.000,200.500,3.000,"말뚝, ""북"""\r\n1-2,2.000,-1.000,,=A1\r\n');
    const head = { P: '번호', N: 'N (m)', E: 'E (m)', Z: 'Z (m)', D: '설명' };
    const sheet = commaText(rowsOf(list, columnsOf('DENP')!, 3, head), true);
    expect(sheet.split('\r\n').slice(0, 1)).toEqual(['\ufeff설명,E (m),N (m),번호']);
    expect(brief(sheet)).toEqual([['001', 100, 200.5, null, '말뚝, "북"'], ['1-2', 2, -1, null, "'=A1"]]);
    expect(brief('P1 100.1 200.2 3.3 iron pin\n')).toEqual([['P1', 100.1, 200.2, 3.3, 'iron pin']]);
    expect(brief('No;Rechtswert;Hochwert\n1;1234,567;22,100\n')).toEqual([['1', 22.1, 1234.567, null, '']]);
    expect([brief('현장,가\n점번호,X(m),Y(m)\nA,"1,234.5",2\n합계,,\n'), read('현장,가\n점번호,X(m),Y(m)\nA,"1,234.5",2\n합계,,\n').bad]).toEqual([[['A', 2, 1234.5, null, '']], [4]]);
    // 엑셀의 좌표는 셈할 수 있는 수이고 번호는 글이다
    const book = new Blob([(await writeXlsx(rowsOf(list, cols, 3, head), [], '좌표', { cols: new Set([1, 2, 3]), places: 3 })) as BlobPart]);
    expect(await readXlsx(book)).toEqual([['번호', 'N (m)', 'E (m)', 'Z (m)', '설명'], ['001', '100.000', '200.500', '3.000', '말뚝, "북"'], ['1-2', '2.000', '-1.000', '', '=A1']]);
  });

  it('번호로 짝짓고 앞의 0과 이음표는 하나뿐일 때만 봐준다. N과 E를 바꿨거나 단위가 다르면 안다', () => {
    const row = (no: string, y: number, x: number) => ({ no, p: { x, y }, z: null, note: '' });
    const mine = [row('P01', 500, 200), row('P02', 510, 205), row('P03', 520, 230), row('B-1', 1, 1), row('B1', 2, 2)];
    const got = [row('p 01', 500.004, 200.003), row('P-2', 510, 205), row('P9', 0, 0), row('P01', 9, 9), row('B01', 1, 1)];
    const m = matched(mine, got);
    expect([m.pairs.map((p) => [mine[p.i]!.no, +p.dist.toFixed(6), p.loose]), m.strange.map((r) => r.no), m.missing.map((i) => mine[i]!.no), m.twice]).toEqual([[['P01', 0.005, false], ['P02', 0, true]], ['P9', 'B01'], ['P03', 'B-1', 'B1'], ['P01']]);
    const turn = (f: (r: { y: number; x: number }) => [number, number]) => twistOf(mine.slice(0, 3), mine.slice(0, 3).map((r) => row(r.no, ...f({ y: r.p.y + 0.002, x: r.p.x }))));
    expect([turn(({ x, y }) => [y, x]), turn(({ x, y }) => [x, y]), turn(({ x, y }) => [y * 1000, x * 1000])]).toEqual([null, { swap: true, k: 1 }, { swap: false, k: 0.001 }]);
  });
});

describe('도면', () => {
  /** 6 m × 4 m 간격의 기둥 여섯(하나는 두 번 그림)과 대지 */
  const site = (): { d: Site; lot: string; posts: string[] } => {
    const d = new Site();
    const posts = [[0, 4000], [6000, 4000], [12000, 4000], [0, 0], [6000, 0], [12000, 0], [6000, 0.4]].map(([x, y]) => d.circle(x!, y!, 100));
    const lot = d.poly([[-3000, -3000], [15000, -3000], [15000, 7000, 0.5], [-3000, 7000]]);
    return { d, lot, posts };
  };

  it('객체의 점에 줄마다 번호를 달아 지시선과 표로 넣고, 한 번에 되돌린다. 번호와 표는 객체를 따라 다시 맞춘다', async () => {
    const { d, posts } = site();
    const { st, set, labels, tip, table, cells, change } = open(d, { ne: true });
    expect(set.addFrom(posts)).toEqual({ added: 6, same: 1 });
    expect(set.rows().map((r) => [r.no, ...set.pair(r.p)])).toEqual([['P01', '4.000', '0.000'], ['P02', '4.000', '6.000'], ['P03', '4.000', '12.000'], ['P04', '0.000', '0.000'], ['P05', '0.000', '6.000'], ['P06', '0.000', '12.000']]);
    const before = d.doc.blocks.get('*MODEL_SPACE')!.entities.length;
    expect(await set.put(ctx())).toEqual({ fresh: 6, fixed: 0, gone: 0, tables: 0, held: 0 });
    expect([labels().map((e) => [e.text, tip(e)[0]]), set.pending, labels()[0]!.layer]).toEqual([[['P01', 0], ['P02', 6000], ['P03', 12000], ['P04', 0], ['P05', 6000], ['P06', 12000]], { fresh: 0, moved: 0, edited: 0, gone: 0 }, '점번호']);
    st.session.undo();
    set.load();
    // 되돌리면 도면은 처음 그대로이고, 점은 아직 넣지 않은 것으로 목록에 남는다
    expect([d.doc.blocks.get('*MODEL_SPACE')!.entities.length, set.pins.map((x) => `${x.no} ${x.state}`)]).toEqual([before, ['P01 new', 'P02 new', 'P03 new', 'P04 new', 'P05 new', 'P06 new']]);
    st.session.redo();
    set.load();
    expect(set.pins.map((x) => `${x.no} ${x.state}`)).toEqual(['P01 put', 'P02 put', 'P03 put', 'P04 put', 'P05 put', 'P06 put']);
    await table('points');
    expect(cells().slice(0, 3)).toEqual([['좌표표 - 표준좌표(WCS)', '', ''], ['번호', 'N (m)', 'E (m)'], ['P01', '4.000', '0.000']]);
    // 기둥 하나를 옮기고 하나를 지웠다. 번호 하나는 도면에서 고쳤고, 하나는 글을 끌어 놓았다
    const kept = labels()[3]!.insert;
    change(posts[3]!, (e) => ({ ...e, center: { x: 500, y: 0, z: 100 } }) as Entity);
    st.session.commit({ label: 'E', ops: [{ kind: 'remove', block: '*MODEL_SPACE', entity: d.doc.entityIndex.get(posts[2]!)!, index: d.doc.blocks.get('*MODEL_SPACE')!.entities.findIndex((e) => e.handle === posts[2]) }] });
    change(labels()[0]!.handle, (e) => ({ ...e, text: 'BM' }) as Entity);
    expect(set.late).toBe(true);
    set.load();
    expect([set.pending, set.pins.map((x) => `${x.no} ${x.state}`), await set.lateTables()]).toEqual([{ fresh: 0, moved: 1, edited: 0, gone: 1 }, ['BM put', 'P02 put', 'P03 gone', 'P04 moved', 'P05 put', 'P06 put'], 1]);
    expect(await set.put(ctx())).toEqual({ fresh: 0, fixed: 1, gone: 1, tables: 1, held: 0 });
    expect([cells().slice(2), labels()[2]!.insert.x - kept.x, tip(labels()[2]!), await set.lateTables()]).toEqual([[['BM', '4.000', '0.000'], ['P02', '4.000', '6.000'], ['P04', '0.000', '0.500'], ['P05', '0.000', '6.000'], ['P06', '0.000', '12.000']], 500, [500, 0], 0]);
  });

  it('대지의 귀를 그린 차례로 매기면 변마다의 거리와 방위각, 호와 넓이를 낸다. 귀를 더하면 있던 귀의 번호는 그대로다', async () => {
    const { d, lot } = site();
    const { set, change } = open(d);
    set.set({ cfg: { order: 'pick', prefix: 'B', digits: 1 } });
    set.addFrom([lot]);
    await set.put(ctx());
    const [one] = set.lots;
    // 위 변은 볼록 값 0.5의 호: 현 18, 반지름 11.25, 활꼴 = r²/2 (θ − sin θ), θ = 4 atan 0.5
    const a = 4 * Math.atan(0.5);
    expect(set.lotRows(one!, say)).toEqual([
      ['변', '거리 (m)', '방위각', '반지름 (m)', '호의 길이 (m)'],
      ['B1 - B2', '18.000', '90°00\'00"', '', ''],
      ['B2 - B3', '10.000', '0°00\'00"', '', ''],
      ['B3 - B4', '18.000', '270°00\'00"', '11.250', fixed(11.25 * a, 3)],
      ['B4 - B1', '10.000', '180°00\'00"', '', ''],
      ['넓이', `${fixed(180 + (11.25 ** 2 / 2) * (a - Math.sin(a)), 3)} m²`, '', '', ''],
      ['둘레', `${fixed(38 + 11.25 * a, 3)} m`, '', '', ''],
      ['닫힘의 차', '0.000 m', '', '', ''],
    ]);
    change(lot, (e) => ({ ...e, ...packLw([[-3000, -3000], [6000, -5000], [15000, -3000], [15000, 7000], [-3000, 7000]].map(([x, y]) => ({ x: x!, y: y!, bulge: 0, startWidth: 0, endWidth: 0 }))) }) as LwPolylineEntity);
    set.load();
    expect([set.pins.map((x) => `${x.no} ${x.state} ${x.p.x}`), set.lots.length]).toEqual([['B1 put -3000', 'B2 put 15000', 'B3 put 15000', 'B4 put -3000'], 0]);
    expect([set.addFrom([lot]), set.lots.length, set.pins.at(-1)!.no]).toEqual([{ added: 1, same: 4 }, 1, 'B5']);
  });

  it('경계의 첫 귀와 도는 방향을 고르면 변과 호가 그 차례로 나오고, 번호를 다시 매겨도 그 귀에서 시작한다. 방위 꼴의 각은 북이나 남에서 잰다(804차)', async () => {
    expect([0, 1, 162020, 324000, 324001, 485999, 648000, 648001, 971999, 972000, 1295999].map(quadrant)).toEqual(['N', 'N 0°00\'01" E', 'N 45°00\'20" E', 'E', 'S 89°59\'59" E', 'S 45°00\'01" E', 'S', 'S 0°00\'01" W', 'S 89°59\'59" W', 'W', 'N 0°00\'01" W']);
    const { d, lot } = site();
    const { set, cells, table } = open(d, { quad: true });
    set.set({ cfg: { order: 'pick', prefix: 'B', digits: 1 } });
    set.addFrom([lot]);
    await set.put(ctx());
    const sides = (): string[] => set.lotRows(set.lots[0]!, say).slice(1, 5).map((r) => r.slice(0, 4).join(' ').trim());
    expect([sides(), set.lots[0]!.cw]).toEqual([['B1 - B2 18.000 E', 'B2 - B3 10.000 N', 'B3 - B4 18.000 W 11.250', 'B4 - B1 10.000 S'], false]);
    const { area, length } = set.lots[0]!.border;
    set.turn(set.lots[0]!, { first: set.pins[2]! });
    expect(sides()).toEqual(['B3 - B4 18.000 W 11.250', 'B4 - B1 10.000 S', 'B1 - B2 18.000 E', 'B2 - B3 10.000 N']);
    set.turn(set.lots[0]!, { cw: true });
    expect([sides(), set.lots[0]!.cw]).toEqual([['B3 - B2 10.000 S', 'B2 - B1 18.000 W', 'B1 - B4 10.000 N', 'B4 - B3 18.000 E 11.250'], true]);
    // 거꾸로 돌아도 넓이와 둘레는 같다
    expect([set.lots[0]!.border.area - area, set.lots[0]!.border.length - length, set.lots[0]!.border.sides[3]!.arc!.left].map((v) => (typeof v === 'number' ? +v.toFixed(9) : v))).toEqual([0, 0, true]);
    set.renumberLot(set.lots[0]!);
    expect([sides().map((r) => r.slice(0, 7)), set.pending.edited]).toEqual([['B1 - B2', 'B2 - B3', 'B3 - B4', 'B4 - B1'], 2]);
    await set.put(ctx());
    await table(`lot:${set.lots[0]!.key}`);
    expect(cells().slice(0, 3)).toEqual([['경계 B1 - B4', '', '', '', ''], ['변', '거리 (m)', '방위', '반지름 (m)', '호의 길이 (m)'], ['B1 - B2', '10.000', 'S', '', '']]);
    // 앞글자를 바꿔 모두 다시 매겨도 고른 귀는 그 점이다. 다른 컴퓨터에서 열면 표에 적힌 차례를 따른다
    localStorage.clear();
    const again = new PointSet(planApp(d).app, planApp(d).st);
    expect([again.how.quad, again.lots[0]!.pins.map((x) => x.p.x), again.lots[0]!.cw]).toEqual([true, [15000, 15000, -3000, -3000], true]);
    again.set({ cfg: { prefix: 'Q', digits: 1 } });
    again.renumber();
    expect(again.lots[0]!.pins[0]!.p).toMatchObject({ x: 15000, y: 7000 });
  });

  it('도면을 고친 뒤 맞추지 않은 번호와 표를 도면만 보고 안다. 층을 끈 것과 머리글의 말이 다른 것은 아니고, 배치를 보면서도 맞춘다(804차)', async () => {
    const { d, lot, posts } = site();
    const { st, app, set, table, change, labels } = open(d, { ne: true });
    set.addFrom(posts);
    // 번호를 넣기 전의 표: 도면만 보고는 어느 점인지 모르니 말하지 않는다
    await table('points');
    const late = (): number[] => ((l) => [l.labels.length, l.tables.length])(latePoints(st));
    expect(late()).toEqual([0, 0]);
    set.addFrom([lot]);
    await set.put(ctx());
    await table(`lot:${set.lots[0]!.key}`);
    expect(late()).toEqual([0, 0]);
    // 판에서 자릿수만 바꾸면 도면의 표는 제 법으로 맞다
    set.set({ how: { places: 1 } });
    expect([late(), await set.lateTables()]).toEqual([[0, 0], 2]);
    set.set({ how: { places: 3 } });
    // 층을 껐다고 점이 없어진 것이 아니다
    const zero = d.doc.layers.get('0')!;
    d.doc.layers.set('0', { ...zero, off: true });
    st.gen++;
    set.load();
    expect([set.pending.gone, late()]).toEqual([0, [0, 0]]);
    d.doc.layers.set('0', zero);
    change(posts[3]!, (e) => ({ ...e, center: { x: 500, y: 0, z: 0 } }) as Entity);
    expect([late(), readFacts(d.doc).late.map((f) => [f.what, f.handles.length, f.place])]).toEqual([[1, 1], [['labels', 1, ''], ['table', 1, '']]]);
    change(lot, (e) => ({ ...e, ...packLw([[-3000, -3000], [15000, -3000], [15000, 9000], [-3000, 7000]].map(([x, y]) => ({ x: x!, y: y!, bulge: 0, startWidth: 0, endWidth: 0 }))) }) as LwPolylineEntity);
    expect(late()).toEqual([2, 2]);
    // 배치를 보고 있어도 맞춘다. 아직 넣지 않은 점은 목록에 남는다
    set.addPoint({ x: 1, y: 1 }, 0);
    Object.assign(st, { space: '*PAPER_SPACE' });
    expect([await set.put(ctx(), true), late(), set.pending.fresh]).toEqual([{ fresh: 0, fixed: 2, gone: 0, tables: 2, held: 0 }, [0, 0], 1]);
    // 번호가 든 층을 끄면 나가지 않으니 말하지 않는다
    change(posts[3]!, (e) => ({ ...e, center: { x: 900, y: 0, z: 0 } }) as Entity);
    d.doc.layers.set('점번호', { ...d.doc.layers.get('점번호')!, off: true });
    expect([late(), labels().length, app.active]).toEqual([[0, 1], 10, st]);
  });

  it('잰 좌표를 점 객체로 넣고, 같은 파일을 다시 넣으면 앞의 것을 바꾼다. 도면에 없는 번호의 점에만 번호가 달린다(804차)', () => {
    const { d, posts } = site();
    const { st, set, labels, change } = open(d, { base: 'point', a: { x: 0, y: 0 }, A: { x: 200, y: 500 }, z: true, rise: 10 });
    change(posts[0]!, (e) => ({ ...e, center: { ...(e as unknown as { center: object }).center, z: 1000 } }) as Entity);
    set.addFrom(posts.slice(0, 2));
    const row = (no: string, x: number, y: number, z: number | null) => ({ no, p: { x, y }, z, note: '' });
    const shots = (): number[][] => d.doc.blocks.get('*MODEL_SPACE')!.entities.flatMap((e) => (e.type === 'POINT' ? [[e.position.x, e.position.y, e.position.z].map(Math.round)] : []));
    set.take('잰것.csv', [row('P01', 200.02, 500, null), row('P02', 206, 500.01, 11.5), row('BM', 210, 510, 10)], []);
    expect([set.putShots(ctx()), shots(), labels().map((e) => e.text), d.doc.header.get('$PDMODE')]).toEqual([{ put: 3, was: 0, held: 0, faint: false }, [[20, 0, 1000], [6000, 10, 1500], [10000, 10000, 0]], ['BM'], 3]);
    // 잰 점은 번호를 달 점이 아니다
    set.set({ cfg: { kinds: ['node'] } });
    expect([set.pins.length, set.choices().layers]).toEqual([2, []]);
    set.take('잰것.csv', [row('P01', 200.03, 500, null)], []);
    expect([set.putShots(ctx()), shots(), labels().length, d.doc.blocks.get('*MODEL_SPACE')!.entities.filter((e) => e.type === 'LEADER').length]).toEqual([{ put: 1, was: 3, held: 0, faint: false }, [[30, 0, 1000]], 0, 0]);
    set.take('둘째 날.csv', [row('P02', 206, 500, 10)], []);
    expect([set.putShots(ctx()).was, shots().length]).toEqual([0, 2]);
    st.session.undo();
    expect(shots()).toEqual([[30, 0, 1000]]);
  });

  it('두 점에 맞추면 돌리고 옮기되 늘이지 않고 남는 차를 말하고, 기준점과 북쪽으로도 같은 좌표가 나온다. 잰 좌표는 표에 적은 좌표와 견준다', () => {
    const { d, posts } = site();
    const { set } = open(d, { ne: true });
    set.addFrom(posts.slice(0, 6));
    // 도면의 오른쪽이 실제의 북쪽. 실제 거리가 0.03 길다
    set.set({ how: { base: 'two', a: { x: 0, y: 0 }, b: { x: 12000, y: 0 }, A: { x: 200000, y: 500000 }, B: { x: 200000, y: 500012.03 } } });
    expect([fixed(set.fit!.gap, 3), set.rows().map((r) => set.pair(r.p).join())]).toEqual(['0.030', ['500000.000,199996.000', '500006.000,199996.000', '500012.000,199996.000', '500000.000,200000.000', '500006.000,200000.000', '500012.000,200000.000']]);
    const two = JSON.stringify(set.rows().map((r) => set.pair(r.p)));
    // 도면의 위쪽은 실제의 서쪽(270°)이다
    set.set({ how: { base: 'point', north: '270' } });
    expect(JSON.stringify(set.rows().map((r) => set.pair(r.p)))).toBe(two);
    set.set({ how: { base: 'two', A: null } });
    expect([set.frame, set.rows()]).toEqual([null, []]);
    set.set({ how: { base: 'point', A: { x: 200000, y: 500000 } } });
    const g = set.take('잰것.csv', [{ no: 'p1', p: { x: 199996.02, y: 500000 }, z: null, note: '' }, { no: 'P06', p: { x: 200000.003, y: 500012.004 }, z: null, note: '' }], []);
    expect([g.pairs.map((p) => [g.missing.length, fixed(p.dist, 3), set.over(p)]), set.gapRows(say)]).toEqual([[[4, '0.020', true], [4, '0.005', false]], [['번호', 'dN (m)', 'dE (m)', '거리 (m)', '한계를 넘음'], ['P01', '0.000', '0.020', '0.020', 'X'], ['P06', '0.004', '0.003', '0.005', '']]]);
  });

  it('돌리고 뒤집어 놓은 블록과 그 안의 점, 다중 삽입의 칸, 꺼진 도면층', () => {
    const d = new Site();
    const pile = d.block('말뚝', () => void d.circle(100, 0));
    d.layer('끔', { off: true });
    d.layer('0');
    d.at = { x: 1000, y: 2000, s: 1, turn: Math.PI / 2 };
    const a = pile({ columnCount: 2, columnSpacing: 3000 });
    d.at = { x: 0, y: 0, s: 1, turn: 0 };
    const b = pile({ scale: { x: -1, y: 1, z: 1 } } as Partial<InsertEntity>);
    pile({ insert: { x: 9, y: 9, z: 0 }, layer: '끔' });
    const { set } = open(d, { unit: 0, places: 0 });
    set.set({ cfg: { order: 'pick' } });
    set.addFrom([a, b]);
    expect(set.pins.map((x) => [x.p.x, x.p.y, x.note].map((v) => (typeof v === 'number' ? Math.round(v) : v)))).toEqual([[1000, 2000, '말뚝'], [1000, 5000, '말뚝'], [0, 0, '말뚝']]);
    set.set({ cfg: { kinds: ['center'], inner: true } });
    expect([set.choices(), set.addBy('layer', '0')]).toEqual([{ layers: [['0', 3]], blocks: [] }, { added: 3, same: 0 }]);
    expect(set.pins.slice(3).map((x) => [x.p.x, x.p.y].map(Math.round))).toEqual([[1000, 2100], [1000, 5100], [-100, 0]]);
  });
});
