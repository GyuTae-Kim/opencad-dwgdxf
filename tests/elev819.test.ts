/** 819차: 방의 전개도(ROOMELEV) — 방 안에서 바라본 벽마다의 폭 · 문과 창의 자리 · 모서리 줄, 높이, 그림, 넣고 맞추기. 답은 손셈이다 */
import { describe, expect, it } from 'vitest';
import { type ElevRoom, Elevs, lateElevs } from '../src/app/elev';
import { filePut } from '../src/app/filekeep';
import { type Entity, MODEL_SPACE } from '../src/core/model';
import { type ElevSpec, drawElev } from '../src/edit/elev/draw';
import { type ElevCfg, FIRST, elevMark, readElevMark, sameSpec } from '../src/edit/elev/mark';
import { sizesIn } from '../src/edit/finish/openings';
import { transformEntity } from '../src/edit/geom/transform';
import { PlanDoc, ctx, planApp } from './plansheet';

const HIGH: Partial<ElevCfg> = { tall: 2400, door: 2100, window: 1200, sill: 900 };
function open(draw: (d: PlanDoc) => void, cfg: Partial<ElevCfg> = HIGH) {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  draw(d);
  const { st, app } = planApp(d);
  const e = new Elevs(app, st);
  e.set(cfg);
  return { d, st, app, e };
}
/** 벽마다 「글자 폭 (모서리 줄) 문과 창」 */
const walls = (r: ElevRoom | undefined): string[] => r?.walls.map((w) => [`${w.letter} ${Math.round(w.w)}`, ...(w.steps.length ? [`(${w.steps.map((s) => Math.round(s.x)).join()})`] : []), ...w.opens.map((o) => `${o.kind} ${Math.round(o.x0)}-${Math.round(o.x1)}`)].join(' ')) ?? [];
const named = (e: Elevs, name: string): ElevRoom | undefined => e.rooms.find((r) => r.name === name);
/** 안쪽이 4,000 × 3,000이고 벽이 200인 방 하나. 아래 벽에 문(왼쪽 구석에서 door부터 900), 위 벽에 창(1,000 ~ 2,500) */
function one(d: PlanDoc, door = 500, wide = 4000): string[] {
  const at = d.layer('벽체');
  return [
    ...at.path([door, 0], [0, 0], [0, 3000], [1000, 3000], [1000, 3200], [-200, 3200], [-200, -200], [door, -200], [door, 0]),
    ...at.path([door + 900, 0], [wide, 0], [wide, 3000], [2500, 3000], [2500, 3200], [wide + 200, 3200], [wide + 200, -200], [door + 900, -200], [door + 900, 0]),
    ...((w) => [3000, 3080, 3120, 3200].map((y) => w.line(1000, y, 2500, y)))(d.layer('창')),
    ...((w) => [w.line(door, 0, door, 900), w.arc(door, 0, 900, 0, 90)])(d.layer('문')),
  ];
}

describe('바라본 벽', () => {
  it('꺾어 도는 폭 1.2 m 복도는 귀에 문이 바로 붙어도 한 방이다(821차)', () => {
    const { e } = open((d) => {
      d.layer('벽체');
      d.rect([-200, -200, 6200, 5200]);
      d.path([4000, 1200], [6000, 1200], [6000, 0], [0, 0], [0, 5000], [3000, 5000], [3000, 1200], [3100, 1200], [3100, 5000], [6000, 5000], [6000, 1300], [4000, 1300], [4000, 1200]);
      d.layer('문');
      d.line(4000, 1300, 4000, 2200);
      d.arc(4000, 1300, 900, 90, 180);
      d.text('복도', 1500, 2500, { h: 250 });
      d.text('안방', 4600, 3500, { h: 250 });
    });
    expect([walls(named(e, '복도')), walls(named(e, '안방')), e.rooms.length]).toEqual([['A 3000', 'B 3800', 'C 3000 door 100-1000', 'D 1200', 'E 6000', 'F 5000'], ['A 2900', 'B 3700', 'C 2900 door 2000-2900', 'D 3700'], 2]);
  });
  it('왼쪽과 오른쪽: 칸막이의 문은 두 방에서 서로 거울이고, 옆방의 창은 이 방의 벽에 없다', () => {
    const { e } = open((d) => (d.house(), d.text('거실', 2000, 3000, { h: 250 }), d.text('안방', 6200, 2000, { h: 250 })));
    // 남쪽 벽을 보면 왼쪽이 동쪽이다: 창 2,000 ~ 3,500은 4,950에서 1,450 ~ 2,950. 칸막이는 북쪽의 100 두꺼운 벽 끝에서 한 번 꺾인다
    expect(walls(named(e, '거실'))).toEqual(['A 4600', 'B 5600 (2000) open 4700-5600', 'C 4750 window 1450-2950', 'D 5600']);
    expect(walls(named(e, '안방'))).toEqual(['A 2750 unsure 750-1950', 'B 3600', 'C 2750 door 900-1800', 'D 3600 open 0-900']);
  });
  it('다른 벽과 0.17\u00b0 어긋난 벽의 창은 그 벽의 방향에서 한 번만 읽는다(825차)', () => {
    // 오른쪽 벽은 곧고, 왼쪽 벽은 9,000에 27 기운다. 창 둘(1,000 ~ 1,800 · 3,000 ~ 3,750)
    const x = (y: number): number => (-27 * y) / 9000;
    const { e } = open((d) => {
      d.layer('벽체');
      d.path([x(1000), 1000], [0, 0], [6000, 0], [6000, 9000], [x(9000), 9000], [x(3750), 3750], [x(3750) - 200, 3750], [x(9200) - 200, 9200], [6200, 9200], [6200, -200], [-200, -200], [x(1000) - 200, 1000], [x(1000), 1000]);
      d.path([x(1800), 1800], [x(3000), 3000], [x(3000) - 200, 3000], [x(1800) - 200, 1800], [x(1800), 1800]);
      d.layer('창');
      for (const [a, b] of [[1000, 1800], [3000, 3750]]) for (const t of [0, 80, 120, 200]) d.line(x(a!) - t, a!, x(b!) - t, b!);
      d.text('거실', 3000, 4500, { h: 250 });
    });
    // 전에는 창마다 「모르는 것」이 하나씩 더 있고, 벽의 면이 5 mm 밀려 모서리 줄이 생겼다
    expect(walls(named(e, '거실'))).toEqual(['A 6027', 'B 9000', 'C 6000', 'D 9000 window 1000-1800 window 3000-3750']);
  });
  it('0.11\u00b0 기운 긴 벽의 끝에 있는 창에 없는 모서리 줄을 긋지 않는다(831차)', () => {
    const x = (y: number, o = 0): number => 5000 + o + 0.0019 * y;
    const { e } = open((d) => {
      d.layer('벽체');
      d.path([0, 0], [x(0), 0], [x(6000), 6000], [x(6000, 200), 6000], [x(-200, 200), -200], [-200, -200], [-200, 7800], [x(7800, 200), 7800], [x(6900, 200), 6900], [x(6900), 6900], [x(7600), 7600], [0, 7600], [0, 0]);
      d.layer('창');
      for (const t of [0, 80, 120, 200]) d.line(x(6000, t), 6000, x(6900, t), 6900);
      d.text('거실', 2500, 2500, { h: 250 });
    });
    expect(walls(named(e, '거실'))).toEqual(['A 5014', 'B 7600 window 700-1600', 'C 5000', 'D 7600']);
  });
  it('거울로 뒤집어 돌려 삽입한 블록 안의 방도 그 자리에서 바라본 것이다', () => {
    const flip = (rotation: number): string[] => walls(open((d) => void d.block('세대', () => one(d))({ scale: { x: -1, y: 1, z: 1 }, rotation })).e.rooms[0]);
    // 뒤집으면 문은 동쪽 끝에서 500: 남쪽을 보면 왼쪽 끝에서 500이다. 창은 왼쪽(서)에서 1,500
    expect(flip(0)).toEqual(['A 4000 window 1500-3000', 'B 3000', 'C 4000 door 500-1400', 'D 3000']);
    // 반 바퀴 돌리면 문이 있던 벽이 북쪽이다
    expect(flip(Math.PI)).toEqual(['A 4000 door 500-1400', 'B 3000', 'C 4000 window 1500-3000', 'D 3000']);
    expect(walls(open((d) => one(d)).e.rooms[0])).toEqual(['A 4000 window 1000-2500', 'B 3000', 'C 4000 door 2600-3500', 'D 3000']);
  });
  it('ㄱ자 방은 여섯이고, 튀어나온 기둥은 벽을 나누지 않는다. 귀의 기둥은 두 벽에 다 보인다', () => {
    const ell = open((d) => (d.layer('벽체'), d.path([0, 0], [6000, 0], [6000, 2000], [3000, 2000], [3000, 5000], [0, 5000], [0, 0]), d.path([-200, -200], [6200, -200], [6200, 2200], [3200, 2200], [3200, 5200], [-200, 5200], [-200, -200])));
    expect(walls(ell.e.rooms[0])).toEqual(['A 3000', 'B 3000', 'C 3000', 'D 2000', 'E 6000', 'F 5000']);
    // 위 벽 가운데의 기둥은 300, 오른쪽 위 귀의 기둥은 400 × 300 나온다
    const cols = open((d) => (one(d, 500), d.layer('기둥'), d.rect([2900, 2700, 3300, 3200]), d.rect([3600, 2700, 4200, 3200])));
    expect(walls(cols.e.rooms[0])).toEqual(['A 4000 (2900,3300,3600) window 1000-2500', 'B 3000 (300)', 'C 4000 door 2600-3500', 'D 3000']);
    // 오른쪽이 반지름 1,500의 반원인 방: 굽은 벽이 매끈하게 이어져도 따로 하나다
    const round = open((d) => (d.layer('벽체'), d.path([4000, 0], [0, 0], [0, 3000], [4000, 3000]), d.path([4000, -200], [-200, -200], [-200, 3200], [4000, 3200]), d.arc(4000, 1500, 1500, -90, 90), d.arc(4000, 1500, 1700, -90, 90)));
    expect(round.e.rooms[0]!.walls.map((w) => ([Math.round(w.w), w.wall.bent]))).toEqual([[4000, false], [4712, true], [4000, false], [3000, false]]);
    // 굽은 벽에 뚫린 창(820차): 폭은 벽을 따라 잰다. −30° ~ 20°는 위에서 70° ~ 120°다. 전에는 창이 없고 벽이 둘로 갈렸다
    const bow = open((d) => {
      d.layer('벽체');
      d.path([4000, 0], [0, 0], [0, 3000], [4000, 3000]);
      d.path([4000, -200], [-200, -200], [-200, 3200], [4000, 3200]);
      for (const r of [1500, 1700]) (d.arc(4000, 1500, r, -90, -30), d.arc(4000, 1500, r, 20, 90));
      for (const a of [-30, 20].map((x) => (x * Math.PI) / 180)) d.line(4000 + 1500 * Math.cos(a), 1500 + 1500 * Math.sin(a), 4000 + 1700 * Math.cos(a), 1500 + 1700 * Math.sin(a));
      d.layer('창');
      for (const r of [1580, 1620]) d.arc(4000, 1500, r, -30, 20);
    });
    expect(walls(bow.e.rooms[0])).toEqual(['A 4000', 'B 4712 window 1833-3142', 'C 4000', 'D 3000']);
    // 깊이를 0으로 두면 기둥의 면이 저마다 벽이다
    expect((cols.e.set({ deep: 0 }), cols.e.rooms[0]!.walls.length)).toBeGreaterThan(8);
  });
  it('좁은 복도에서 마주 본 벽까지의 기둥은 트인 데가 아니고, 창 옆의 짧은 벽과 구석 사이의 트인 데는 닫힌다', () => {
    const hall = open((d) => (d.layer('벽체'), d.rect([0, 0, 6000, 1200]), d.rect([-200, -200, 6200, 1400]), d.layer('기둥'), d.rect([2800, 1100, 3200, 1400])));
    expect(hall.e.rooms.map(walls)).toEqual([['A 6000 (2800,3200)', 'B 1200', 'C 6000', 'D 1200']]);
    const gap = open((d) => (d.layer('벽체'), d.path([3000, 3000], [0, 3000], [0, 0], [3000, 0], [3000, 200]), d.path([3000, 1900], [3200, 1900], [3200, 1200], [3000, 1200], [3000, 1900]), d.path([3000, 200], [3200, 200], [3200, -200], [-200, -200], [-200, 3200], [3200, 3200], [3200, 3000], [3000, 3000]), d.layer('창'), [3000, 3080, 3120, 3200].forEach((x) => d.line(x, 200, x, 1200))));
    // 오른쪽 벽: 구석에서 1,100 트이고, 벽 700, 창 1,000
    expect(gap.e.rooms.map((r) => walls(r)[1])).toEqual(['B 3000 open 0-1100 window 1800-2800']);
  });
});

describe('높이와 그림', () => {
  const spec: ElevSpec = { name: '거실', tall: 2400, skirt: 100, mould: 60, scale: 50, dims: true, said: true, stuff: { wall: '벽지', base: 'MDF', ceiling: '석고보드' }, walls: [{ letter: 'A', w: 4000, steps: [{ x: 3500, k: 'out', d: 300 }], opens: [{ x0: 500, x1: 1400, kind: 'door', z0: 0, z1: 2100, mark: 'SD1' }, { x0: 2000, x1: 3200, kind: 'window', z0: 900, z1: null, mark: '' }] }] };
  it('걸레받이는 문에서 끊기고 창 밑에서는 이어지며, 높이를 모르는 창은 그리지 않고 ?로 적는다', () => {
    const p = drawElev(spec, { base: '걸레받이', mould: '몰딩', ceiling: '천장', wall: '벽' });
    const at = (y: number): number[][] => p.lines.filter((l) => l.on === 'base' && l.a.y === y).map((l) => [l.a.x, l.b.x]);
    expect([p.boxes.map((b) => [b.on, b.x0, b.y0, b.x1, b.y1]), at(100), at(2340), p.lines.filter((l) => l.on === 'edge').length]).toEqual([[['wall', 0, 0, 4000, 2400], ['door', 500, 0, 1400, 2100]], [[0, 500], [1400, 4000]], [[0, 4000]], 1]);
    // 벽지는 문과 창 사이 600에 들고, 나머지는 제목 밑에
    expect(p.words.map((w) => [w.text, w.at.x])).toEqual([['SD1', 950], ['?', 2600], ['벽지', 3600], ['거실 A  1/50', 0], ['걸레받이 MDF H100 / 몰딩 H60 / 천장 석고보드', 0]]);
    expect([p.flats.map((r) => r.at), p.uprights.map((r) => r.at)]).toEqual([[[0, 500, 1400, 2000, 3200, 3500, 4000], [0, 4000]], [[0, 2100, 2400], [0, 2400]]]);
  });
  it('펼쳐 이으면 벽이 왼쪽부터 붙고, 천장보다 높은 문은 천장까지만 그린다', () => {
    const p = drawElev({ ...spec, walls: [...spec.walls, { letter: 'B', w: 3000, steps: [], opens: [{ x0: 0, x1: 900, kind: 'open', z0: 0, z1: 2600, mark: '' }] }] }, { base: '', mould: '', ceiling: '', wall: '' });
    expect([p.boxes.find((b) => b.on === 'edge'), p.flats.at(-1)!.at, p.flats[1]!.at, p.words.filter((w) => w.at.y > 2400).map((w) => [w.text, w.at.x]), p.uprights[0]!.at, p.words.filter((w) => /^(?:H|FL)/.test(w.text)).map((w) => w.text)]).toEqual([{ on: 'edge', x0: 4000, y0: 0, x1: 4900, y1: 2400 }, [0, 7000], [0, 4000, 7000], [['A', 2000], ['B', 5500]], [0, 2100, 2400], ['H2100', 'H2600']]);
  });
  it('창대의 높이를 창호표에서 읽고, 창대만 다른 두 줄은 높이만 쓴다. 파일에 적은 값은 그대로 돌아온다', () => {
    const read = (...rows: string[][]) => [...sizesIn([{ heads: ['부호', '크기', '창대높이'].map((text, i) => ({ text, role: i ? null : 'mark' })), rows: rows.map((r) => r.map((text) => ({ text }))) }] as never, false)];
    expect(read(['AW1', '1500x1200', 'FL+900'], ['SD1', '900x2100', '-'], ['AW2', '1.5x1.2', '0.9'])).toEqual([['AW1', { w: 1500, h: 1200, sill: 900 }], ['SD1', { w: 900, h: 2100 }], ['AW2', { w: 1500, h: 1200, sill: 900 }]]);
    expect(read(['AW1', '1500x1200', '900'], ['AW1', '1500x1200', '600'])).toEqual([['AW1', { w: 1500, h: 1200 }]]);
    const m = { id: 'x', view: 'wall' as const, at: { x: 1.5, y: -2 }, i: 2, of: 4, pose: { p: { x: 3, y: 4 }, look: { x: 0, y: 1 } }, spec, signs: [], sum: 12.25, cfg: { ...FIRST, given: Array.from({ length: 900 }, (_, i): [string, number, number] => [`AW${i}`, 1500, 1200]) } };
    const back = readElevMark({ xdata: [elevMark(m)] } as never)!;
    // 한도를 넘는 다른 도면의 창호표는 뺀다
    expect([sameSpec(back.spec!, spec), back.at, back.i, back.of, back.pose, back.cfg!.given.length, back.cfg!.scale, sameSpec({ ...spec, tall: 2401 }, spec)]).toEqual([true, m.at, 2, 4, m.pose, 0, 50, false]);
  });
  it('방만의 천장 높이와 개구부만의 높이가 먼저이고, 모르는 것은 비운다', () => {
    const { e } = open((d) => one(d), { tall: null, door: 2100 });
    const r = (): ElevRoom => e.rooms[0]!;
    expect([r().tall, e.layout(r()).length, e.blanks(r()).map((x) => x.o.kind)]).toEqual([null, 0, ['window']]);
    e.setTall(r(), 2300);
    e.setHigh(r().walls[0]!.opens[0]!, { h: 1000 });
    e.setHigh(r().walls[0]!.opens[0]!, { sill: 0 });
    const [w, door] = [r().walls[0]!.opens[0]!, r().walls[2]!.opens[0]!];
    expect([r().tall, r().own, [w.z0, w.z1, w.from], [door.z0, door.z1, door.from], e.blanks(r()).length]).toEqual([2300, true, [0, 1000, 'own'], [0, 2100, 'typed'], 0]);
  });
});

describe('넣고 맞추기', () => {
  const views = (e: Elevs): string[] => e.nexts().map((x) => `${x.m.view === 'sign' ? '표시' : x.m.spec!.walls[0]!.letter}${x.late ? '!' : ''}`);
  it('문을 옮기면 그 벽만 옛것이고, 맞추면 자리와 덧그린 것은 그대로다. 명령 취소 한 번으로 모두 지워진다', async () => {
    let own: string[] = [];
    const { d, st, app, e } = open((x) => (own = one(x)));
    const home = (): number => st.doc.blocks.get(MODEL_SPACE)!.entities.length;
    const before = home();
    expect([await e.put([e.rooms[0]!], { x: 20000, y: 0 }, ctx()), views(e), home() - before]).toEqual([4, ['A', 'B', 'C', 'D', '표시'], 5]);
    // 넣은 전개도와 방향 표시를 벽과 방으로 읽지 않는다
    expect([e.rooms.length, walls(e.rooms[0])[2]]).toEqual([1, 'C 4000 door 2600-3500']);
    st.session.undo();
    expect(home()).toBe(before);
    st.session.redo();
    const mine = d.layer('0').line(20100, 100, 20900, 900);
    st.session.commit({ label: 'X', ops: own.map((h) => st.doc.blocks.get(MODEL_SPACE)!.entities.findIndex((x) => x.handle === h)).sort((a, b) => b - a).map((index) => ({ kind: 'remove', block: MODEL_SPACE, entity: st.doc.blocks.get(MODEL_SPACE)!.entities[index]!, index })) });
    own = one(d, 800);
    e.load();
    expect([views(e), lateElevs(app, st).map((t) => t.text)]).toEqual([['A', 'B', 'C!', 'D', '표시'], ['평면과 다른 전개도 1개']]);
    const spots = (): string => e.placed.map((p) => `${p.e.handle} ${p.e.insert.x}`).join();
    const was = spots();
    expect([await e.refit(ctx()), views(e), spots() === was, e.placed[2]!.m.spec!.walls[0]!.opens.map((o) => o.x0), st.doc.entityIndex.has(mine), lateElevs(app, st)]).toEqual([1, ['A', 'B', 'C', 'D', '표시'], true, [2300], true, []]);
    // 사람이 블록 안을 고친 것은 묻지 않고 바꾸지 않는다
    const key = e.placed[0]!.e.block.toUpperCase();
    const def = st.doc.blocks.get(key)!;
    st.session.commit({ label: 'B', ops: [{ kind: 'blockDef', key, before: def, after: { ...def, entities: def.entities.slice(1) } }] });
    e.set({ tall: 2500 });
    expect([await e.refit(ctx()), e.kept.hand, views(e)]).toEqual([3, 1, ['A!', 'B', 'C', 'D', '표시']]);
    expect([await e.refit(ctx(), true), views(e).some((v) => v.endsWith('!'))]).toEqual([1, false]);
  });
  /** 평면만 옮기거나 돌린다. 넣은 것은 그대로 */
  const shift = (st: ReturnType<typeof open>['st'], m: number[], left: (e: Entity) => boolean = (e) => e.type !== 'INSERT'): void => st.session.commit({ label: 'M', ops: st.doc.blocks.get(MODEL_SPACE)!.entities.filter(left).map((e) => ({ kind: 'modify' as const, block: MODEL_SPACE, before: e, after: { ...transformEntity(e, m as never, st.doc).replace![0]!, handle: e.handle } as Entity })) });
  it('평면을 옮기고 돌려도 벽들의 꼴로 제 방을 찾는다(820차): 그림과 글자는 그대로이고 방향 표시만 따라간다. 방만의 높이도 따라간다', async () => {
    const { st, app, e } = open((d) => one(d));
    e.setTall(e.rooms[0]!, 2300);
    await e.put(e.rooms, { x: 20000, y: 0 }, ctx());
    const sign = () => e.placed.find((p) => p.m.view === 'sign')!;
    /** A의 동그라미가 놓인 데 */
    const spot = () => ((s) => ({ x: s.e.insert.x + s.m.signs[0]!.at.x, y: s.e.insert.y + s.m.signs[0]!.at.y }))(sign());
    const [spec, at] = [JSON.stringify(e.placed.map((p) => p.m.spec)), spot()];
    // 90° 돌려 (30000, 5000)으로: 창이 있던 위 벽이 왼쪽 벽이 되었다
    shift(st, [0, 1, -1, 0, 30000, 5000]);
    e.load();
    expect([e.lost().length, e.asks().length, e.away, views(e), e.rooms[0]!.tall, walls(e.rooms[0])[0], lateElevs(app, st).length]).toEqual([0, 0, 5, ['A', 'B', 'C', 'D', '표시!'], 2300, 'A 4000 window 1000-2500', 1]);
    expect([await e.refit(ctx()), e.kept.still, views(e), e.away, JSON.stringify(e.placed.map((p) => p.m.spec)) === spec]).toEqual([1, 4, ['A', 'B', 'C', 'D', '표시'], 0, true]);
    // (x, y) → (30000 − y, 5000 + x). A의 화살은 왼쪽을 본다
    expect([Math.round(spot().x + at.y), Math.round(spot().y - at.x), Math.round(sign().m.signs[0]!.look.x), e.rooms[0]!.tall]).toEqual([30000, 5000, -1, 2300]);
  });
  it('같은 꼴의 방이 둘이면 짐작하지 않고 묻고, 제자리에서 고친 방은 똑같은 다른 방으로 건너가지 않는다', async () => {
    const twins = (d: PlanDoc): string[] => {
      const own = one(d);
      d.at = { ...d.at, x: 6000 };
      one(d);
      d.at = { ...d.at, x: 0 };
      return own;
    };
    const { st, e } = open(twins, { ...HIGH, sign: false });
    await e.put([e.rooms[1]!], { x: 20000, y: 0 }, ctx());
    shift(st, [1, 0, 0, 1, 40000, 0]);
    e.load();
    const [ask] = e.asks();
    expect([ask?.rooms.map((r) => r.no), e.lost().length, views(e)]).toEqual([[1, 2], 0, ['A', 'B', 'C', 'D']]);
    e.choose(ask!.id, e.rooms[1]!);
    expect([e.asks().length, e.held.get(ask!.id)!.room, await e.refit(ctx()), e.away]).toEqual([0, 1, 0, 0]);
    // 표시가 제자리에 있으면 그 방을 고친 것이다: 첫 방의 문을 옮긴다
    let own: string[] = [];
    const two = open((d) => void (own = twins(d)));
    await two.e.put([two.e.rooms[0]!], { x: 20000, y: 0 }, ctx());
    const list = two.st.doc.blocks.get(MODEL_SPACE)!.entities;
    two.st.session.commit({ label: 'X', ops: list.map((x, index) => ({ kind: 'remove' as const, block: MODEL_SPACE, entity: x, index })).filter((o) => own.includes(o.entity.handle)).reverse() });
    one(two.d, 800);
    two.e.load();
    expect([two.e.asks().length, views(two.e)]).toEqual([0, ['A', 'B', 'C!', 'D', '표시']]);
  });
  it('펼쳐 이은 것은 하나이고, 이 브라우저에 값이 없어도 도면에 적힌 높이로 견준다', async () => {
    const { st, app, e } = open((d) => one(d), { ...HIGH, mode: 'strip', sign: false });
    await e.put(e.rooms, { x: 20000, y: 0 }, ctx());
    filePut('opencad.elev.v1', st, null);
    const again = new Elevs(app, st);
    again.load();
    expect([again.cfg.tall, again.cfg.mode, again.nexts().map((x) => [x.m.view, x.late, x.m.spec!.walls.length])]).toEqual([2400, 'strip', [['strip', false, 4]]]);
  });
});
