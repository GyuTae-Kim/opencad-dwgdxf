/** 830차: 천장 나누기(CEILLAYOUT) — 온 장과 자른 장, 놓는 쪽과 시작, 기구의 제자리와 끊는 틀, 몰딩, 모르는 것, 표와 내역서. 그리고 벽 읽기에서 벽과 방을 잃던 꼴들. 답은 손셈이다 */
import { beforeEach, describe, expect, it } from 'vitest';
import { partsOf } from '../src/app/bill';
import { type Ceils, NO_BARS, ceilsOf } from '../src/app/ceil';
import { coatFor } from '../src/app/coat';
import { lateThings } from '../src/app/drawnlate';
import { MODEL_SPACE, type Vec2 } from '../src/core/model';
import { fitOf, heldBy, levelled, orderM, trued } from '../src/edit/ceil/calc';
import { type Kind, cfgOf } from '../src/edit/ceil/mark';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

beforeEach(() => void globalThis.localStorage?.clear?.());

/** 안이 w × h인 방 하나. 벽 200 */
class Hall extends PlanDoc {
  constructor(w = 4000, h = 3000, unit = 4) {
    super();
    this.doc.header.set('$INSUNITS', unit);
    this.layer('벽체').rect([0, 0, w, h]);
    this.rect([-200, -200, w + 200, h + 200]);
    this.named('회의실 1', w / 2, h / 2);
  }
  named(t: string, x: number, y: number): this {
    this.layer('글').text(t, x, y, { h: 150, align: 1 });
    return this.layer('전등');
  }
  /** 가운데가 기준점인 네모 블록 */
  lamp(name: string, w: number, h: number, ...at: [number, number, number?][]): this {
    const put = this.block(name, () => void this.rect([-w / 2, -h / 2, w / 2, h / 2]));
    for (const [x, y, rotation = 0] of at) put({ insert: { x, y, z: 0 }, rotation });
    return this;
  }
  async open(to: Partial<Kind> = {}, word = '회의실'): Promise<Ceils> {
    const { st, app } = planApp(this);
    Object.assign(app, { ensureScene: async () => {}, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
    const q = await ceilsOf(app, st);
    const k = q.add('텍스', { w: 600, h: 600, g: 0, along: 'plan', sx: 'tile', sy: 'tile', least: 200, waste: 5, spare: 5, ...to });
    q.setPut(word, k.id);
    for (const f of q.fixes) q.setFix(f.key, {});
    return q;
  }
}
const sheets = (q: Ceils): unknown[] => ((s) => [s.full, s.cut, s.need, s.order])(q.sums[0]!);
const pieces = (q: Ceils): unknown[] => q.done[0]!.got.kinds.map((k) => [Math.round(k.w), Math.round(k.h), k.n]);
const fits = (q: Ceils): unknown[] => q.done[0]!.puts.map(({ name, fit, go }) => [name, fit?.state ?? '?', fit ? [Math.round(go!.x), Math.round(go!.y)].map((v) => v + 0) : null, fit?.cuts ?? null]);

describe('판 나누기', () => {
  it('판의 가운데에서 시작한 4 × 3 m: 온 장 25, 자른 장 10. 줄을 가운데에 놓으면 세로로 300이 남는다', async () => {
    const q = await new Hall().open();
    // 가로 6.67칸: 500 + 5 × 600 + 500, 세로 5칸. 둘레 14 m에 5 %를 더해 14.7
    expect([sheets(q), pieces(q), q.sums[0]!.mold, q.sums[0]!.moldOrder, q.thin(q.done[0]!)]).toEqual([[25, 10, 35, 37], [[500, 600, 10]], 14_000, 14.7, []]);
    q.edit('k1', { sx: 'joint', sy: 'joint' });
    // 가로 200 + 6 × 600 + 200, 세로 300 + 4 × 600 + 300
    expect([sheets(q), pieces(q), q.thin(q.done[0]!)!.length]).toEqual([[24, 24, 48, 51], [[600, 300, 12], [200, 600, 8], [200, 300, 4]], 0]);
    q.edit('k1', { least: 250 });
    const shift = q.better(q.done[0]!)!;
    expect([q.thin(q.done[0]!)!.length, shift.left]).toEqual([12, 0]);
    q.shift(q.rooms[0]!, { x: shift.dx, y: shift.dy });
    expect(q.thin(q.done[0]!)).toEqual([]);
  });
  it('비운 값은 지어 내지 않는다: 나누는 데 드는 것이 비면 나누지 않고, 버리는 몫과 가장 좁은 조각은 거기 딸린 것만 비운다', async () => {
    const q = await new Hall().open({ w: null, h: null, g: null, along: null, sx: null, sy: null, least: null, waste: null, spare: null });
    expect([q.done, q.sums[0]!.rooms[0]!.lacks, q.sheet((t) => t).at(-2)]).toEqual([[], ['w', 'h', 'g', 'along', 'sx', 'sy'], ['텍스', '합계', '?', '?', '?', '?', '?', '14.00', '?', '']]);
    q.edit('k1', { w: 600, h: 600, g: 0, along: 'plan', sx: 'lo', sy: 'lo' });
    expect([sheets(q), q.thin(q.done[0]!), q.better(q.done[0]!)]).toEqual([[30, 5, 35, null], null, null]);
  });
  it('왼쪽과 오른쪽, 아래와 위는 늘 도면의 것이다: 판의 가로가 위를 보아도, 세로로 긴 방의 벽이 조금 비틀려도', async () => {
    // 2,000 × 3,200에 300 × 600을 세워 깐다. 왼쪽 벽과 아래 벽에서 온 장으로: 오른쪽에 200, 위에 200이 남는다
    const where = (q: Ceils): unknown => ((d) => d.got.spots.map(({ piece, at }) => ((p) => [Math.round(piece.w), Math.round(piece.h), Math.round(p.x), Math.round(p.y)])(q.at(d.side, at!))).filter(([w]) => w === 600).length + ((s) => `${Math.min(...s.map((p) => p.x)) > 1700} ${s.length}`)(d.got.spots.filter((s) => s.piece.h < 300 && s.piece.w > 590).map((s) => q.at(d.side, s.at!))))(q.done[0]!);
    const to = { w: 600, h: 300, along: 'cross', sx: 'lo', sy: 'lo', least: 50 } as const;
    const q = await new Hall(2000, 3200).open(to);
    expect([q.done[0]!.side.up, sheets(q).slice(0, 2), where(q)]).toEqual([true, [30, 12], '5true 5']);
    for (const along of ['long', 'short'] as const)
      for (const off of [0.4, -0.4]) {
        const d = new Hall(2000, 3200);
        d.doc.blocks.get(MODEL_SPACE)!.entities.length = 0;
        d.layer('벽체').path([0, 0], [2000, 0], [2000 + off, 3200], [off, 3200], [0, 0]);
        d.rect([-200, -200, 2200, 3400]);
        d.named('회의실 1', 1000, 1600);
        const p = await d.open({ ...to, along });
        expect([along, off, p.done[0]!.side.up, sheets(p).slice(0, 2)]).toEqual([along, off, along === 'long', along === 'long' ? [30, 12] : [30, 14]]);
      }
  });
  it('벽에서 1 mm 모자라거나 남는 것은 자르지 않고, 기둥이 뚫은 칸은 자른 장이다. 둘레에 기둥이 든다', async () => {
    const d = new Hall(3001, 2399);
    d.layer('기둥').rect([1000, 900, 1400, 1300]);
    const q = await d.open({ sx: 'lo', sy: 'lo' });
    // 5 × 4칸. 기둥 400 × 400은 네 칸에 걸린다
    expect([sheets(q).slice(0, 3), q.sums[0]!.mold]).toEqual([[16, 4, 20], 2 * (3001 + 2399) + 1600]);
  });
  it('귀를 비스듬히 자른 방: 세모 조각 둘도 자른 장이고, 몰딩은 비스듬한 변을 따라간다', async () => {
    const d = new Hall();
    d.doc.blocks.get(MODEL_SPACE)!.entities.length = 0;
    d.layer('벽체').path([0, 0], [3000, 0], [3000, 1800], [1800, 3000], [0, 3000], [0, 0]);
    d.path([-200, -200], [3200, -200], [3200, 1882.843], [1882.843, 3200], [-200, 3200], [-200, -200]);
    const q = await d.named('회의실 1', 1200, 1200).open({ sx: 'lo', sy: 'lo', least: 300 });
    // 5 × 5칸에서 귀의 한 칸이 없고 두 칸이 대각선으로 잘린다. 둘레 9.6 + 1.2√2 m. 세모의 가장 좁은 데는 300√2
    expect([sheets(q).slice(0, 3), q.done[0]!.got.kinds.map((k) => [k.kind, k.n]), Math.round(q.sums[0]!.mold), q.thin(q.done[0]!)]).toEqual([[22, 2, 24], [['tri', 2]], 11_297, []]);
  });
  it('자른 나머지를 다시 쓰고, 돌려 쓰고, 등이 통째로 차지한 칸을 빼는 것은 고를 때만이다', async () => {
    const q = await new Hall().lamp('LED 등', 600, 600, [800, 900], [2000, 1500]).open();
    expect([sheets(q)[2], q.done[0]!.held]).toEqual([35, 2]);
    q.edit('k1', { less: true });
    expect(sheets(q)[2]).toBe(33);
    q.edit('k1', { less: false, reuse: true });
    // 톱날의 폭을 넣지 않으면 다시 쓰지 않은 수다. 500 × 600은 600에 둘이 들지 않는다
    expect([sheets(q)[2], q.sums[0]!.again]).toEqual([35, null]);
    q.edit('k1', { kerf: 2, sx: 'joint', sy: 'tile' });
    // 가로 200이 열 조각: 한 장에 둘씩(200 + 2 + 200)
    expect([sheets(q).slice(0, 3), q.sums[0]!.again]).toEqual([[30, 10, 35], { n: 35, least: 34 }]);
  });
});

describe('기구', () => {
  const grid = { w: 600, h: 600, g: 0, ox: 0, oy: 0, slip: [0] };
  const fit = (x: number, y: number, w: number, h: number, turn = 0, g: typeof grid = grid): unknown => ((f) => [f.state, Math.round(f.dx) + 0, Math.round(f.dy) + 0, f.cuts, f.least])(fitOf(g, { c: { x, y }, w, h, turn }));
  it('제자리는 그 폭을 담는 가장 적은 칸의 가운데이고, 속을 지나는 줄을 센다', () => {
    expect([fit(300, 300, 600, 600), fit(290, 305, 300, 300), fit(620, 300, 150, 150), fit(600, 300, 1200, 600), fit(880, 300, 1200, 600), fit(300.9, 300, 600, 600)]).toEqual([['ok', 0, 0, 0, 0], ['off', 10, -5, 0, 0], ['cut', 280, 0, 1, 0], ['ok', 0, 0, 1, 1], ['cut', -280, 0, 2, 1], ['ok', -1, 0, 0, 0]]);
    // 돌려 놓은 600 × 1200과, 950짜리 시스템 에어컨
    expect([fit(600, 300, 600, 1200, Math.PI / 2), fit(600, 600, 950, 950), fit(320, 310, 950, 950)]).toEqual([['ok', 0, 0, 1, 1], ['ok', 0, 0, 2, 2], ['cut', 280, 290, 4, 2]]);
    // 반씩 엇갈린 줄: 둘째 줄의 칸은 300부터다
    const half = { ...grid, slip: [0, 300] };
    expect([fit(600, 900, 150, 150, 0, half), fit(320, 900, 150, 150, 0, half)]).toEqual([['ok', 0, 0, 0, 0], ['cut', 280, 0, 1, 0]]);
    const loops = [[{ x: 0, y: 0 }, { x: 1700, y: 0 }, { x: 1700, y: 600 }, { x: 0, y: 600 }]];
    expect([[600, 0], [1200, 0], [600, 0.2]].map(([x, turn]) => heldBy(grid, { c: { x: x!, y: 300 }, w: 1200, h: 600, turn: turn! }, loops))).toEqual([['0,0', '1,0'], ['1,0'], []]);
  });
  it('가장 많은 기구가 칸에 맞는 시작을 찾는다. 판의 가로가 위를 보아도 오른쪽과 위로 말한다', async () => {
    for (const along of ['plan', 'cross'] as const) {
      const q = await new Hall().lamp('등', 600, 600, [700, 950], [1900, 950], [3100, 1550], [2000, 2100]).open({ along, h: 600 });
      // 셋은 칸의 가운데(500 + 600의 배수 + 300, 300 + 600의 배수)에서 오른쪽으로 −100, 위로 50 비켰다
      expect([along, q.settle(q.done[0]!)]).toEqual([along, { x: -100, y: 50, n: 3, of: 4 }]);
      q.shift(q.rooms[0]!, q.settle(q.done[0]!)!);
      expect([fits(q).filter((f) => (f as unknown[])[1] === 'ok').length, q.settle(q.done[0]!)]).toEqual([3, null]);
    }
  });
  it('도면의 등과 디퓨저를 읽어 옮길 거리를 말하고, 점뿐인 것과 긴 쪽을 모르는 것은 견주지 않는다', async () => {
    const d = new Hall().lamp('LED 등 1200', 1200, 600, [2000, 1510, Math.PI / 2], [1700, 900]).lamp('디퓨저', 300, 300, [3210, 2105]).lamp('감지기', 2, 2, [800, 2100]);
    const q = await d.open();
    expect(fits(q)).toEqual([['LED 등 1200', 'cut', [0, 290], 2], ['LED 등 1200', 'ok', [0, 0], 1], ['디퓨저', 'off', [-10, -5], 0], ['감지기', '?', null, null]]);
    // 그림이 네모인데 실제가 길쭉하면 긴 쪽을 모른다. 네모면 안다
    const key = (name: string): string => q.fixes.find((f) => f.name === name)!.key;
    q.setFix(key('디퓨저'), { l: 1200, s: 300 });
    q.setFix(key('감지기'), { l: 120 });
    expect(fits(q).slice(2)).toEqual([['디퓨저', '?', null, null], ['감지기', 'ok', [0, 0], 0]]);
    q.setFix(key('디퓨저'), { l: null, s: null });
    // 줄을 아래로 290 옮기면 첫 등과 감지기 가운데 하나만 맞는다: 지금 맞는 것(등 · 감지기)보다 많아지지 않는다
    expect(q.settle(q.done[0]!)).toBe(null);
    // 디퓨저가 제자리에 오게 줄을 옮긴다
    q.meet(q.done[0]!, q.done[0]!.puts[2]!);
    expect([fits(q)[2], q.cfg.rooms.map((r) => [r.dx, r.dy])]).toEqual([['디퓨저', 'ok', [0, 0], 0], [[10, 5]]]);
  });
});

describe('모르는 것과 내보내기', () => {
  it('방으로 읽지 못한 이름을 말하고 「≥」로 적는다. 표의 끝줄은 틀을 셈하지 않았다고 말한다', async () => {
    const d = new Hall();
    d.named('회의실 2', 9000, 1000);
    const q = await d.open();
    const sheet = q.sheet((t) => t);
    expect([q.strays.map((s) => s.name), q.sums[0]!.least, sheet.at(-2)!.slice(0, 7), sheet.at(-1)![0]]).toEqual([['회의실 2'], true, ['텍스 600\u00d7600', '합계', '\u2265 12.00', '\u2265 25', '\u2265 10', '\u2265 35', '\u2265 37'], NO_BARS]);
  });
  it('내역서에 판과 몰딩이 들고, 그린 줄눈은 방이나 등이 바뀌면 옛것이라고 말하고 맞춘다', async () => {
    const d = new Hall().lamp('디퓨저', 300, 300, [3210, 2105]);
    const q = await d.open();
    const part = (await partsOf(q.app, q.st, 0)).find((p) => p.src === 'ceil')!;
    expect([part.takes.map((t) => [t.name, t.spec, t.unit, t.qty, t.had]), part.notes]).toEqual([[['텍스', '600\u00d7600', '장', 37, 5], ['텍스 몰딩', '', 'm', 14.7, 5]], ['천장 나누기는 틀과 행거 볼트를 셈하지 않습니다. 내역서에도 없습니다.']]);
    expect([await q.draw(ctx()), q.nexts().map((x) => x.late), (await lateThings(q.app, q.st)).length]).toEqual([1, [false], 0]);
    const drawn = q.st.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'INSERT' && e.block === 'CEIL_1')!;
    const layers = new Map<string, number>();
    for (const e of q.st.doc.blocks.get('CEIL_1')!.entities) layers.set(e.layer, (layers.get(e.layer) ?? 0) + 1);
    // 줄 6 + 4, 둘레 4, 시작의 동그라미와 네거리, 비킨 디퓨저의 줄과 네거리
    expect([...layers].filter(([k]) => k !== '천장-치수')).toEqual([['천장-줄눈', 10], ['천장-몰딩', 4], ['천장-시작', 3], ['천장-기구', 3]]);
    // 디퓨저를 제자리로 옮기면 그림이 옛것이 된다
    const lamp = q.st.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'INSERT' && e.block === '디퓨저')!;
    q.st.session.commit({ label: 'MOVE', ops: [{ kind: 'modify', block: MODEL_SPACE, before: lamp, after: { ...lamp, insert: { x: 3200, y: 2100, z: 0 } } as never }] });
    expect((await lateThings(q.app, q.st)).map((t) => t.text)).toEqual(['지금과 다른 천장의 줄눈 그림 1개']);
    await q.refit(ctx());
    expect([(await lateThings(q.app, q.st)).length, q.st.doc.blocks.get('CEIL_1')!.entities.some((e) => e.layer === '천장-기구'), drawn.handle]).toEqual([0, false, q.st.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'INSERT' && e.block === 'CEIL_1')!.handle]);
    for (let i = 0; i < 3; i++) q.st.session.undo();
    expect(q.st.doc.blocks.get(MODEL_SPACE)!.entities.some((e) => e.type === 'INSERT' && e.block === 'CEIL_1')).toBe(false);
  });
  it('넣은 값은 바른 것만 읽고, 시킬 길이는 0.1 m로 올린다', () => {
    const c = cfgOf({ kinds: [{ id: 'k1', name: '텍스', w: 600, h: -1, g: 'x', sx: 'lo', along: '?', waste: 300 }, { id: 'k1' }], puts: [{ key: '창고', kind: 'k9' }, { key: '창고', kind: 'k1' }], rooms: [{ x: 1 }, { x: 1, y: 2, dx: 5, p: { x: 3, y: 4 } }], fixes: [{ key: 'b:등', l: 600 }, { key: 'b:등' }, {}] });
    expect([c.kinds.map((k) => [k.id, k.w, k.h, k.g, k.sx, k.along, k.waste]), c.puts, c.rooms.map((r) => [r.x, r.y, r.dx, r.p]), c.fixes]).toEqual([[['k1', 600, null, null, 'lo', null, null], ['k2', null, null, null, null, null, null]], [{ key: '창고', kind: 'k1' }], [[1, 2, 5, { x: 3, y: 4 }]], [{ key: 'b:등', l: 600, s: null }]]);
    expect([orderM(14_000, 0), orderM(14_001, 0), orderM(10_000, 7.5)]).toEqual([14, 14.1, 10.8]);
  });
  it('2 mm까지 어긋난 벽은 한 줄로 펴고, 굽은 벽과 짧은 변은 두고, 방향은 긴 벽에 무겁게 모은다', () => {
    const box = (pts: Vec2[], straight = true): Vec2[] => trued([{ pts, straight: () => straight }], 0, 1)[0]!.map((p) => ({ x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 }));
    const wavy = [{ x: 0, y: 0 }, { x: 4000, y: 1 }, { x: 4001, y: 3000 }, { x: 0, y: 3000 }];
    expect([box(wavy), box(wavy, false)]).toEqual([[{ x: 0, y: 0.5 }, { x: 4000.5, y: 0.5 }, { x: 4000.5, y: 3000 }, { x: 0, y: 3000 }], wavy]);
    const ring = [{ x: 0, y: 0 }, { x: 5000, y: 0 }, { x: 5000, y: 200 }, { x: 4999, y: 400 }, { x: 0, y: 400 }];
    expect([Math.abs(levelled(ring, 0)) < 2e-5, levelled(wavy.map(({ x, y }) => ({ x: Math.round(x / 10) * 10, y: Math.round(y / 10) * 10 })), 0)]).toEqual([true, 0]);
  });
});

describe('벽 읽기: 벽과 방을 잃던 꼴', () => {
  const read = (draw: (d: PlanDoc) => void): string => {
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 4);
    draw(d);
    const { st, app } = planApp(d);
    const q = coatFor(app, st);
    return `${q.rooms.map((r) => `${r.label} ${(r.faces.floor / 1e6).toFixed(2)} ${Math.round(r.faces.loops.reduce((n, l) => n + l.edges.reduce((m, e) => m + e.long, 0), 0))}`).sort().join(' / ')} | ${[...new Set(q.plan.walls!.faults.map((f) => f.why))].join()}`;
  };
  const named = (d: PlanDoc, t: string, x: number, y: number): void => void d.layer('글').text(t, x, y, { h: 150, align: 1 });
  it('두께 400인 벽의 끊기지 않은 자리에 마구리까지 창의 도면층으로 그린 창', () => {
    const at = (w: number): string => read((d) => {
      d.layer('벽체').rect([0, 0, 3000, 2400]);
      d.rect([-400, -400, 3400, 2800]);
      d.layer('창문');
      for (const y of [-280, -120]) d.line(1000, y, 1000 + w, y);
      for (const x of [1000, 1000 + w]) d.line(x, -400, x, 0);
      named(d, '창고', 1500, 1200);
    });
    expect([at(500), at(900)]).toEqual(['창고 7.20 10800 | ', '창고 7.20 10800 | ']);
  });
  it('기둥의 면에 또 그은 벽의 선이 0.5 mm쯤 엇갈려도 기둥의 속은 방이 아니다', () => {
    expect(read((d) => {
      d.layer('벽체').path([0, 0], [1000, 0.3]);
      for (const l of [[1000.4, 0, 999.7, 400.5], [1000, 400.4, 1400.3, 399.6], [1399.6, 400, 1400.4, -0.3]] as [number, number, number, number][]) d.line(...l);
      d.path([1400, 0], [3000, 0], [3000, 2400], [0, 2400], [0, 0]);
      d.path([1000, -200], [-200, -200], [-200, 2600], [3200, 2600], [3200, -200], [1400, -200]);
      d.layer('기둥').rect([1000, -200, 1400, 400]);
      named(d, '창고', 2200, 1200);
    })).toBe('창고 7.04 11600 | ');
  });
  it('반지름이 문만 한 굽은 벽을, 다른 문의 문짝에 붙은 벽 때문에 문이 도는 호로 보지 않는다', () => {
    expect(read((d) => {
      const r = 1100;
      d.layer('벽체').path([0, 2900], [0, 0], [400, 0]);
      d.path([1300, 0], [2200, 0], [2200, 2900]);
      d.path([-200, 2900], [-200, -200], [400, -200], [400, 0]);
      d.path([1300, 0], [1300, -200], [2400, -200], [2400, 2900]);
      for (const [a, b] of [[0, 75], [130, 180]] as const) for (const t of [0, 200]) d.arc(1100, 2900, r + t, a, b);
      for (const a of [75, 130]) ((c, s) => d.line(1100 + r * c, 2900 + r * s, 1100 + (r + 200) * c, 2900 + (r + 200) * s))(Math.cos((a * Math.PI) / 180), Math.sin((a * Math.PI) / 180));
      d.layer('창문');
      for (const f of [0, 70, 130, 200]) d.arc(1100, 2900, r + f, 75, 130);
      d.layer('문').line(1300, 0, 2200, 0);
      d.arc(1300, 0, 900, 0, 90);
      d.line(1300, 0, 1300, 900);
      named(d, '샤워실', 1100, 1500);
      // 2.2 × 2.9와 반지름 1.1의 반원, 둘레 2.2 + 5.8 + 1.1π
    })).toBe('샤워실 8.28 11456 | curve');
  });
  it('나온 벽의 끝에서 1.1 m 떨어져 홀로 선 둥근 기둥까지는 트인 데가 아니고, 귀에서 만난 문과 창은 저마다의 벽 두께까지다', () => {
    expect(read((d) => {
      d.layer('벽체').path([0, 0], [3800, 0], [3800, 3700], [1300, 3700], [1300, 2800], [1200, 2800], [1200, 3700], [0, 3700], [0, 0]);
      d.rect([-150, -150, 3950, 3850]);
      d.layer('기둥').add({ type: 'CIRCLE', center: { x: 1140, y: 1480, z: 0 }, radius: 200 });
      named(d, '기계실', 2600, 1500);
      // 둘레 15,000 + 2 × 900, 기둥 0.4π
    })).toBe('기계실 13.84 18057 | ');
    expect(read((d) => {
      const t = 350;
      d.layer('벽체').path([0, 0], [1200, 0], [1200, -t], [-t, -t], [-t, 3100 + t], [2200 + t, 3100 + t], [2200 + t, 2050], [2200, 2050], [2200, 3100], [0, 3100], [0, 0]);
      d.rect([2200, 800, 2200 + t, 1350]);
      d.path([1900, 0], [1900, -t], [2200 + t, -t], [2200 + t, 0], [2200, 0], [1900, 0]);
      d.layer('창문');
      for (const y of [-t, -230, -120, 0]) d.line(1200, y, 1900, y);
      for (const x of [0, 120, 230, t]) d.line(2200 + x, 1350, 2200 + x, 2050);
      d.layer('문').line(2200, 0, 1400, 0);
      d.arc(2200, 0, 800, 90, 180);
      named(d, '창고', 900, 1500);
    })).toBe('창고 6.82 10600 | ');
  });
  it('두꺼운 벽의 구석에 붙은 창과, 구석에 붙은 문과 트인 데 사이에 남은 짧은 벽', () => {
    const t = 350;
    expect(read((d) => {
      d.layer('벽체').path([0, 0], [0, 3000], [3000, 3000], [3000, 1000], [3000 + t, 1000], [3000 + t, 3000], [6350, 3000], [6350, 0], [3950, 0], [3950, -t], [6700, -t], [6700, 3350], [-t, 3350], [-t, -t], [3350, -t], [3350, 300], [3000, 300], [3000, 0], [0, 0]);
      d.layer('창문');
      for (const y of [-t, -230, -120, 0]) d.line(3350, y, 3950, y);
      d.layer('문').line(3000, 300, 2300, 300);
      d.arc(3000, 300, 700, 90, 180);
      named(d, '창고', 1500, 1500);
      named(d, '욕실', 5000, 1500);
    })).toBe('욕실 9.00 12000 / 창고 9.00 12000 | ');
    expect(read((d) => {
      d.layer('벽체');
      for (const l of [[2200, 0, 0, 0], [2200, 700, 2200, 1300], [2200, 2700, 2200, 2200], [0, 2700, 2200, 2700], [0, 2700, 0, 0], [5800, 0, 2600, 0], [5800, 3600, 5800, 0], [5800, 3600, 2600, 3600], [2600, 3600, 2600, 2200], [2600, 1300, 2600, 700], [-400, -400, 6200, -400], [-400, 3100, 2200, 3100], [2200, 3100, 2200, 4000], [6200, 4000, 2200, 4000], [6200, 4000, 6200, -400], [-400, -400, -400, 3100], [2200, 0, 2600, 0], [2200, 700, 2600, 700], [2600, 1300, 2200, 1300], [2200, 2200, 2600, 2200]] as [number, number, number, number][]) d.line(...l);
      d.layer('문').line(2200, 0, 1500, 0);
      d.arc(2200, 0, 700, 90, 180);
      named(d, '창고', 1100, 950);
      named(d, '욕실', 4000, 950);
    })).toBe('욕실 11.52 13600 / 창고 5.94 9800 | ');
  });
});
