/**
 * 785차: 도면 비교의 바뀐 것 목록(edit/compare/changes.ts). 답은 만든 쪽이 안다.
 * - 옮겨짐 · 돌아감 · 글 · 치수 값 · 속성 · 블록 · 도면층 · 새로 생김 · 지워짐을 앞 → 뒤로 말한다. COMPARE가 남긴 객체는 꼭 한 번씩 든다.
 * - 핸들이 새로 매겨진 파일에서 이웃한 객체를 짝으로 말하지 않는다. 정할 수 없으면 짝짓지 않는다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, DimensionEntity, Entity, InsertEntity, LineEntity, PolylineEntity, TextEntity } from '../../src/core/model';
import { setPolyVertices } from '../../src/core/polyverts';
import { type Change, listChanges } from '../../src/edit/compare/changes';
import { DrawingComparer, compareDrawings } from '../../src/edit/compare/match';
import { type CompareOptions, DEFAULT_OPTIONS, PROP_COLOR, PROP_LAYER } from '../../src/edit/compare/signature';
import { type Affine, affRotate, affTranslate } from '../../src/edit/geom/math';
import { transformEntity } from '../../src/edit/geom/transform';
import { readDxf } from '../../src/io/dxf/reader';
import { Doc, circle, deg, insert, line, lw, text } from './make';
import { type Numbers, blocks, dim, door, edited } from './changeplan';

/** 목록과, COMPARE가 남긴 것이 꼭 한 줄에 한 번씩 들었는지 */
async function counted(before: CadDocument, after: CadDocument, options: Partial<CompareOptions> = {}): Promise<{ list: Change[]; once: boolean }> {
  const o = { ...DEFAULT_OPTIONS, ...options };
  const r = compareDrawings(after, before, o);
  const list = await listChanges({ before, after, onlyBefore: r.onlyCompare, onlyAfter: r.onlyCurrent, renamed: r.renamed.map(([a, b]) => [b, a] as const), options: o });
  const same = (side: 'before' | 'after', only: string[]): boolean => list.flatMap((c) => (c[side] ? [c[side].handle] : [])).sort().join() === [...only].sort().join();
  return { list, once: same('before', r.onlyCompare) && same('after', r.onlyCurrent) };
}
async function changes(before: CadDocument, after: CadDocument, options: Partial<CompareOptions> = {}): Promise<Change[]> {
  const { list, once } = await counted(before, after, options);
  expect(once).toBe(true);
  return list;
}
const move = (d: Doc, e: Entity, m: Affine): Entity => {
  const i = d.model.findIndex((x) => x.handle === e.handle);
  const n = { ...transformEntity(d.model[i]!, m, d.doc).replace![0]!, handle: e.handle } as Entity;
  d.model[i] = n;
  d.doc.entityIndex.set(e.handle, n);
  return n;
};
const of = (d: Doc, e: Entity): Entity => d.model.find((x) => x.handle === e.handle)!;
const drop = (d: Doc, e: Entity): void => {
  d.model.splice(d.model.findIndex((x) => x.handle === e.handle), 1);
  d.doc.entityIndex.delete(e.handle);
};
/** 앞에서부터 새로 매긴 번호 */
const renumber = (d: Doc): void => {
  d.doc.entityIndex.clear();
  d.model.forEach((e, i) => d.doc.entityIndex.set((e.handle = (0x500 + i).toString(16).toUpperCase()), e));
};
const word = (c: Change): string => `${c.kinds.join('+')} ${(c.after ?? c.before)!.type}${c.motion ? ` ${+c.motion.dx.toFixed(3)},${+c.motion.dy.toFixed(3)}` : ''}`;
const said = (c: Change): unknown[] => c.details.filter((d) => d.label).map((d) => [d.label, d.from, d.to]);

/** 벽 넷과 이름과 의자 셋이 있는 방 */
function room(): { d: Doc; walls: Entity[]; name: Entity; chairs: InsertEntity[] } {
  const d = new Doc();
  blocks(d);
  const walls = [line(0, 0, 400, 0), line(400, 0, 400, 310), line(400, 310, 0, 310), line(0, 310, 0, 0)].map((e) => d.add(e));
  const name = d.add(text(200, 150, '거실'));
  const chairs = [30, 90, 150].map((x) => d.add(insert('CHAIR', x, 40)));
  d.add(text(200, 100, '12.4'));
  return { d, walls, name, chairs };
}

afterEach(() => void vi.restoreAllMocks());

describe('바뀐 것의 갈래', () => {
  it('함께 옮긴 것은 한 묶음이고, 옮기면서 글이 바뀐 것도 그 묶음에 든다', async () => {
    const { d, walls, name, chairs } = room();
    const a = d.clone();
    for (const e of [walls[0]!, chairs[0]!, name]) move(a, e, affTranslate(120, -30));
    (of(a, name) as TextEntity).text = '서재';
    const l = await changes(d.doc, a.doc);
    expect(l.map(word).sort()).toEqual(['move INSERT 120,-30', 'move LINE 120,-30', 'text+move TEXT 120,-30']);
    expect(new Set(l.map((c) => c.bunch)).size).toBe(1);
    expect(l[0]!.bunch).toBeGreaterThanOrEqual(0);
    expect(said(l.find((c) => c.after!.type === 'TEXT')!)).toEqual([['글', '거실', '서재']]);
  });

  it('돌리기 · 거울 · 커지기를 가려 말하고, 함께 돈 원도 묶음에 든다', async () => {
    const d = new Doc();
    blocks(d);
    const [desk, chair, c, big, still] = [d.add(insert('DESK', 100, 100)), d.add(insert('CHAIR', 300, 100)), d.add(circle(250, 250, 15)), d.add(circle(900, 0, 20)), d.add(insert('DESK', 900, 500))];
    d.add(line(0, 0, 7, 0));
    const a = d.clone();
    for (const e of [desk, c]) move(a, e, affRotate(deg(90), { x: 0, y: 0 }));
    move(a, chair, [-1, 0, 0, 1, 1000, 0]);
    Object.assign(of(a, big), { radius: 35 });
    Object.assign(of(a, still), { scale: { x: 2, y: 2, z: 2 } });
    const l = await changes(d.doc, a.doc);
    const at = (e: Entity): Change => l.find((x) => x.after!.handle === e.handle)!;
    expect([at(desk), at(c)].map((x) => [x.kinds, +((x.motion!.angle * 180) / Math.PI).toFixed(6), x.bunch])).toEqual([[['turn'], 90, at(desk).bunch], [['turn'], 90, at(desk).bunch]]);
    expect([at(chair).kinds, at(chair).motion!.mirror]).toEqual([['turn'], true]);
    expect([at(big).kinds, said(at(big))]).toEqual([['turn'], [['반지름', { len: 20 }, { len: 35 }]]]);
    expect([at(still).kinds, said(at(still))]).toEqual([['turn'], [['축척', '1', '2']]]);
  });

  it('치수 값 · 속성 · 늘인 선 · 블록 내용을 앞 → 뒤로 말한다', async () => {
    const d = new Doc();
    blocks(d);
    const [m, dr, w, c1, c2] = [d.add(dim(0, 0, 3000, 0, -50)), d.add(door(50, 0, 'D1', '900')), d.add(line(0, 500, 3000, 500)), d.add(insert('CHAIR', 0, 900)), d.add(insert('CHAIR', 99, 900, 45))];
    d.add(line(0, 0, 7, 0));
    const a = d.clone();
    Object.assign(of(a, m) as DimensionEntity, { defPoint3: { x: 3500, y: 0, z: 0 }, defPoint: { x: 3500, y: -50, z: 0 } });
    (of(a, dr) as InsertEntity).attribs[1]!.text = '1000';
    (of(a, w) as LineEntity).end = { x: 3500, y: 500, z: 0 };
    a.doc.blocks.get('CHAIR')!.entities.pop();
    const l = await changes(d.doc, a.doc);
    const at = (e: Entity): Change => l.find((x) => x.after!.handle === e.handle)!;
    expect([at(m).kinds, (said(at(m))[0] as string[]).map((s) => s.replace(/\.0+$/, ''))]).toEqual([['dim'], ['치수 값', '3000', '3500']]);
    expect([at(dr).kinds, said(at(dr))]).toEqual([['attr'], [['SIZE', '900', '1000']]]);
    expect([at(w).kinds, said(at(w))]).toEqual([['shape'], [['길이', { len: 3000 }, { len: 3500 }]]]);
    expect([c1, c2].map((e) => [at(e).kinds, said(at(e))])).toEqual([[['block'], [['블록 내용', undefined, undefined]]], [['block'], [['블록 내용', undefined, undefined]]]]);
  });

  it('특성은 비교 설정에서 켠 것만 말한다', async () => {
    const { d, walls } = room();
    const a = d.clone();
    of(a, walls[0]!).layer = 'A';
    move(a, walls[1]!, affTranslate(0, 9)).layer = 'B';
    a.doc.layers.get('0')!.color = { aci: 1 };
    expect((await changes(d.doc, a.doc)).map((c) => [word(c), said(c)])).toEqual([['move LINE 0,9', []]]);
    const l = await changes(d.doc, a.doc, { props: PROP_LAYER });
    expect(l.map((c) => [word(c), said(c)]).sort()).toEqual([['move+prop LINE 0,9', [['도면층', '0', 'B']]], ['prop LINE', [['도면층', '0', 'A']]]]);
    const colors = await changes(d.doc, a.doc, { props: PROP_COLOR });
    expect(colors.filter((c) => c.after!.layer === '0').every((c) => c.details[0]!.label === '도면층의 색상')).toBe(true);
  });
});

describe('짝짓기', () => {
  it('핸들이 그대로면 똑같은 의자가 저마다 다르게 옮겨져도 짝을 안다', async () => {
    const { d, chairs } = room();
    const a = d.clone();
    move(a, chairs[0]!, affTranslate(0, 200));
    move(a, chairs[2]!, affTranslate(-60, 100));
    const l = await changes(d.doc, a.doc);
    expect(l.map((c) => [c.before!.handle === c.after!.handle, word(c)])).toEqual([[true, 'move INSERT 0,200'], [true, 'move INSERT -60,100']]);
  });

  it('핸들이 없으면 똑같은 것이 남아 있는 의자와 멀리 옮긴 짧은 글은 짝짓지 않는다', async () => {
    const { d, chairs, name } = room();
    const a = d.clone();
    move(a, chairs[0]!, affTranslate(0, 200));
    move(a, name, affTranslate(900, 0));
    d.doc.handlesMade = a.doc.handlesMade = true;
    expect((await changes(d.doc, a.doc)).map(word).sort()).toEqual(['add INSERT', 'add TEXT', 'del INSERT', 'del TEXT']);
  });

  it('앞에서부터 새로 매긴 번호가 한 칸 밀려도 이웃한 의자를 짝이라 하지 않는다', async () => {
    const { d, walls, chairs } = room();
    const a = d.clone();
    // 벽 하나가 빠져 뒤의 번호가 모두 밀리고, 의자 줄이 함께 옮겨졌다
    drop(a, walls[0]!);
    for (const c of chairs) move(a, c, affTranslate(1000, 25));
    renumber(d);
    renumber(a);
    const l = await changes(d.doc, a.doc);
    expect(l.map(word).sort()).toEqual(['del LINE', ...Array(3).fill('move INSERT 1000,25')]);
  });

  it('통째로 옮기고 번호도 밀린 도면에서도 모두 한 번에 옮겨졌다고 말한다', async () => {
    const { d, walls } = room();
    const a = d.clone();
    drop(a, walls[0]!);
    for (const e of [...a.model]) move(a, e, affTranslate(5000, -7));
    renumber(d);
    renumber(a);
    const l = await changes(d.doc, a.doc);
    expect(l.filter((c) => c.before && c.after).map((c) => [+c.motion!.dx.toFixed(6), +c.motion!.dy.toFixed(6)])).toEqual(a.model.map(() => [5000, -7]));
    expect(l.filter((c) => !c.after).map(word)).toEqual(['del LINE']);
  });

  it('통째로 옮긴 도면에서 하나가 끼고 하나가 빠져 그 사이의 의자만 번호가 밀려도, 저마다 다르게 옮겨졌다고 하지 않는다', async () => {
    const d = new Doc();
    blocks(d);
    for (let i = 0; i < 5; i++) d.add(line(0, i * 100, 311 + i * 7, i * 100));
    const chairs = [30, 90, 150, 210].map((x) => d.add(insert('CHAIR', x, 40)));
    for (let i = 5; i < 9; i++) d.add(line(0, i * 100, 311 + i * 7, i * 100));
    const a = d.clone();
    // 의자 앞에 새 글이 끼고 마지막 의자가 빠졌다
    drop(a, chairs[3]!);
    a.add(text(9, 9, '새 글'));
    a.model.splice(5, 0, a.model.pop()!);
    for (const e of [...a.model]) if (e.type !== 'TEXT') move(a, e, affTranslate(5000, -7));
    renumber(d);
    renumber(a);
    const l = await changes(d.doc, a.doc);
    expect(new Set(l.filter((c) => c.before && c.after).map((c) => `${+c.motion!.dx.toFixed(6)},${+c.motion!.dy.toFixed(6)}`))).toEqual(new Set(['5000,-7']));
    expect(l.filter((c) => !c.before || !c.after).map(word).sort()).toEqual(['add TEXT', 'del INSERT']);
  });

  it('지운 번호를 딴 객체가 다시 쓰면 짝이 아니다', async () => {
    const { d, walls } = room();
    const a = d.clone();
    drop(a, walls[0]!);
    a.add(line(2000, 900, 2100, 1500), walls[0]!.handle);
    expect((await changes(d.doc, a.doc)).map(word).sort()).toEqual(['add LINE', 'del LINE']);
  });

  it('한 줄이 한 칸씩 밀린 의자는 첫째가 끝으로 갔다고 하지 않는다', async () => {
    const { d, chairs } = room();
    const a = d.clone();
    for (const c of chairs) move(a, c, affTranslate(60, 0));
    expect((await changes(d.doc, a.doc)).map(word).sort()).toEqual(['add INSERT', 'del INSERT']);
  });

  it('핸들 없이 짧은 글은 가까이 옮겼을 때만 짝이다: 「방」을 지우고 먼 데에 새로 쓴 것을 옮겼다고 하지 않는다', async () => {
    const one = async (s: string, by: number): Promise<string[]> => {
      const d = new Doc();
      const e = d.add(text(0, 0, s));
      const a = d.clone();
      move(a, e, affTranslate(by, 0));
      d.doc.handlesMade = a.doc.handlesMade = true;
      return (await changes(d.doc, a.doc)).map((c) => c.kinds[0]!).sort();
    };
    expect([await one('방', 40), await one('방', 1400), await one('18.9', 1400), await one('가구 배치 참고', 1400)]).toEqual([['move'], ['add', 'del'], ['add', 'del'], ['move']]);
  });
  it('핸들 없이 흔한 선은 둘이 같은 만큼 움직였을 때만 짝이다', async () => {
    const lines = async (m: Affine, n: number): Promise<string[]> => {
      const d = new Doc();
      const l = [321, 457].slice(0, n).map((w, i) => d.add(line(0, i * 90, w, i * 90)));
      const a = d.clone();
      for (const e of l) move(a, e, m);
      d.doc.handlesMade = a.doc.handlesMade = true;
      return (await changes(d.doc, a.doc)).map((c) => (c.motion ? `${c.kinds[0]} ${Math.round((c.motion.angle * 180) / Math.PI)}` : c.kinds[0]!)).sort();
    };
    expect(await lines(affTranslate(5000, 0), 1)).toEqual(['add', 'del']);
    expect(await lines(affTranslate(5000, 0), 2)).toEqual(['move 0', 'move 0']);
    expect(await lines(affRotate(deg(90), { x: 9000, y: 0 }), 2)).toEqual(['turn 90', 'turn 90']);
  });

  it('두 묶음의 옮김이 모두 맞는 의자와, 사이에 같은 의자가 놓인 자리로 간 의자는 두고 말하지 않는다', async () => {
    const d = new Doc();
    blocks(d);
    const [one, two] = [d.add(text(0, 0, '첫째 방 배치 참고')), d.add(text(0, 900, '둘째 방 배치 참고'))];
    const row = [30, 90, 150].map((x) => d.add(insert('CHAIR', x, 40)));
    const desk = [d.add(insert('DESK', 0, 3000)), d.add(insert('DESK', 100, 3000))];
    const a = d.clone();
    // 의자 줄은 한 칸씩 밀렸고(첫째가 180 간 것처럼 보인다), 책상 둘은 저마다 다른 묶음을 따라가 자리가 엇갈렸다
    for (const e of [one]) move(a, e, affTranslate(180, 0));
    for (const e of [two]) move(a, e, affTranslate(80, 0));
    for (const e of row) move(a, e, affTranslate(60, 0));
    move(a, desk[0]!, affTranslate(180, 0));
    move(a, desk[1]!, affTranslate(180, 0));
    a.add(insert('DESK', 80, 3000));
    d.doc.handlesMade = a.doc.handlesMade = true;
    expect((await changes(d.doc, a.doc)).map(word).sort()).toEqual(['add INSERT', 'add INSERT', 'add INSERT', 'add INSERT', 'del INSERT', 'del INSERT', 'del INSERT', 'move TEXT 180,0', 'move TEXT 80,0'].sort());
  });

  it('핸들 없이 두 치수가 함께 늘어 하나의 새 값이 다른 것의 옛 값과 같아도 저마다 제자리에서 늘어난 것이다. 선도 같다(835차)', async () => {
    const [b, a] = [new Doc(), new Doc()];
    for (const [d, more] of [[b, 0], [a, 100]] as const)
      [dim(0, 0, 5300 + more, 0, -900), dim(9000, 0, 14400 + more, 0, -900), line(0, 3000, 5300 + more, 3000), line(9000, 3000, 14400 + more, 3000), text(0, 9000, '도면'), circle(500, 9000, 120)].forEach((e, i) => d.add(e, more ? (0x900 + 3 * i).toString(16).toUpperCase() : undefined));
    expect((await changes(b.doc, a.doc)).map((c) => `${c.before?.type} ${c.kinds.join('+')}`).sort()).toEqual(['DIMENSION dim', 'DIMENSION dim', 'LINE shape', 'LINE shape']);
  });
  it('핸들 없이도 자리가 그대로인 글과 한 끝이 그대로인 선은 짝이고, 이어 그린 선은 아니다', async () => {
    const { d, name, walls } = room();
    const long = d.add(line(0, 900, 300, 900));
    const a = d.clone();
    (of(a, name) as TextEntity).text = '서재';
    (of(a, walls[2]!) as LineEntity).end = { x: 50, y: 310, z: 0 };
    drop(a, long);
    a.add(line(300, 900, 700, 900));
    d.doc.handlesMade = a.doc.handlesMade = true;
    expect((await changes(d.doc, a.doc)).map(word).sort()).toEqual(['add LINE', 'del LINE', 'shape LINE', 'text TEXT']);
  });

  it('옛 형식으로 저장해 종류가 바뀐 폴리선도 짝이고, 폭만 다른 이름 없는 문은 짝이 아니다', async () => {
    const pts = [[0, 0], [50, 0], [50, 30], [0, 30]] as [number, number][];
    const d = new Doc();
    const p = d.add(lw(pts, true));
    d.add(line(0, 0, 7, 0));
    const a = d.clone();
    drop(a, p);
    const verts = pts.map(([x, y]) => ({ location: { x: x + 500, y, z: 0 }, bulge: 0, startWidth: 0, endWidth: 0, flags: 0 }));
    const old = { ...line(0, 0, 0, 0), type: 'POLYLINE', kind: '2d', flags: 1, elevation: 0, defaultStartWidth: 0, defaultEndWidth: 0, mCount: 0, nCount: 0, smoothType: 0 } as unknown as PolylineEntity;
    setPolyVertices(old, verts);
    a.add(old, p.handle);
    expect((await changes(d.doc, a.doc)).map(word)).toEqual(['move POLYLINE 500,0']);

    const doors = async (w: number): Promise<string[]> => {
      const [x, y] = [new Doc(), new Doc()];
      x.block('*U1', [line(0, 0, 800, 0)]);
      y.block('*U2', [line(0, 0, w, 0)]);
      x.add(insert('*U1', 0, 0));
      y.add(insert('*U2', 4000, 0));
      x.doc.handlesMade = true;
      return (await changes(x.doc, y.doc)).map(word).sort();
    };
    expect([await doors(800), await doors(900)]).toEqual([['move INSERT 4000,0'], ['add INSERT', 'del INSERT']]);
  });

  it('한 자리에 글이 수없이 모여 있어도 서로 하나씩 견주지 않는다', async () => {
    const [a, b] = [new Doc(), new Doc()];
    for (let i = 0; i < 100; i++) {
      a.add(text(5, 5, `앞 ${i}`));
      b.add(text(5, 5, `뒤 ${i}`));
    }
    a.doc.handlesMade = true;
    const seen = vi.spyOn(DrawingComparer.prototype, 'signature');
    const l = await changes(a.doc, b.doc);
    expect([l.length, l.some((c) => c.before && c.after)]).toEqual([200, false]);
    expect(seen.mock.calls.length).toBeLessThan(200 * 12);
  });

  it('파일에 핸들이 없으면 그렇다고 적는다', () => {
    const file = (handle: string): string => ['0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', ...(handle ? ['5', handle] : []), '8', '0', '10', '0', '20', '0', '11', '5', '21', '0', '0', 'ENDSEC', '0', 'EOF', ''].join('\n');
    const read = (s: string): boolean => !!readDxf(new TextEncoder().encode(s)).handlesMade;
    expect([read(file('')), read(file('2A'))]).toEqual([true, false]);
  });

  it('쓰지 않는 정의점은 치수를 옮긴 것과 상관없다', async () => {
    const d = new Doc();
    const m = d.add(dim(0, 0, 500, 0, -50)) as DimensionEntity;
    d.add(lw([[0, 0], [9, 0], [9, 9]]));
    const a = d.clone();
    // 파일은 쓰지 않는 점을 적지 않아 옮긴 뒤에도 (0, 0)이다
    Object.assign(move(a, m, affTranslate(100, 20)), { defPoint4: { x: 0, y: 0, z: 0 }, defPoint5: { x: 0, y: 0, z: 0 } });
    expect((await changes(d.doc, a.doc)).map(word)).toEqual(['move DIMENSION 100,20']);
  });

  it.each<[Numbers, number]>([['keep', 0.95], ['dense', 0.85], ['mix', 0.7]])('무작위로 고친 평면도(번호 %s)에서 틀린 짝이 없다', async (numbers, least) => {
    const wrong: string[] = [];
    let [right, all] = [0, 0];
    for (let seed = 1; seed <= 24; seed++) {
      const t = edited(seed, numbers);
      const { list: l, once } = await counted(t.before, t.after);
      if (!once) wrong.push(`${seed}: 빠지거나 두 번 든 것`);
      const free = new Set(l.flatMap((c) => (c.before ? [c.before] : [])));
      for (const c of l) {
        if (!c.after) continue;
        const was = t.was.get(c.after);
        if (c.before && c.before !== was) wrong.push(`${seed}: ${c.before.type} ${c.before.handle} → ${c.after.handle}`);
        if (was && free.has(was)) all++;
        if (was && c.before === was) right++;
      }
    }
    expect(wrong).toEqual([]);
    expect(right / all).toBeGreaterThan(least);
  });
});
