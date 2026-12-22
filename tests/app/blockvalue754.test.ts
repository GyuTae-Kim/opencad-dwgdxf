// @vitest-environment jsdom
/**
 * 754차: 블록과 단위의 값(표는 docs/CHANGELOG.md 754차 절). 단위가 다른 도면 사이 복사·붙여넣기, 축마다 축척이 다른 블록의 속성 글, 겹친 블록의 자리,
 * 연관 배열의 BURST. 값은 모두 손으로 셌다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerBlockCommands } from '../../src/app/blocks';
import { registerCommands } from '../../src/app/commands';
import { DocState } from '../../src/app/docstate';
import { registerDrawCommands } from '../../src/app/draw';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerModifyCommands } from '../../src/app/modify';
import { registerUtil2BlockCommands } from '../../src/app/util2-blocks';
import type { AttribEntity, BlockDef, CadDocument, CircleEntity, Entity, InsertEntity, LineEntity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { INSUNITS_NAMES } from '../../src/core/units';
import { createArrayOps } from '../../src/edit/assocarray/build';
import type { RectParams } from '../../src/edit/assocarray/types';
import { affTranslate } from '../../src/edit/geom/math';
import { allocBlockName } from '../../src/edit/geom/types';
import { explodeEntity } from '../../src/edit/geom/explode';
import { boundsOf } from '../../src/edit/geom/query';
import { insertUnitFactor } from '../../src/edit/script/dash';
import { buildAttribs, burstResults, syncedInsert } from '../../src/edit/util/blockutil';
import { INSUNITS_MM } from '../../src/edit/util/calc';
import { type Bench, addBlock, addModel, bench, circleE, insertE, lineE } from '../assocarray/fixture';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

const D = Math.PI / 180;
const n = (v: number) => +v.toFixed(6) + 0;
const all = (doc: CadDocument) => doc.blocks.get(MODEL_SPACE)!.entities;

describe('단위 비율', () => {
  it('두 표(INSERT · XATTACH)의 비율이 단위 표의 mm와 같다', () => {
    for (const [code, u] of Object.entries(INSUNITS_NAMES)) {
      if (!u.mm) continue;
      const k = Number(code);
      expect(INSUNITS_MM[k]! / u.mm, u.name).toBeCloseTo(1, 5);
      expect(insertUnitFactor(k, 4) / u.mm, u.name).toBeCloseTo(1, 5);
    }
  });
  it.each([[6, 4, 1000], [4, 6, 0.001], [1, 4, 25.4], [2, 4, 304.8], [4, 1, 1 / 25.4], [21, 4, 1200000 / 3937], [0, 4, 1], [6, 0, 1], [4, 4, 1]])('%i → %i 배율 %d', (a, b, want) => {
    expect(insertUnitFactor(a, b)).toBeCloseTo(want, 9);
  });
});

/** 도면 a(단위 from)와 b(단위 to). a에 원 (10, 20) 반지름 3과 글 */
function two(from: number, to: number) {
  const h = makeApp((d) => d.header.set('$INSUNITS', from));
  for (const f of [registerCommands, registerDrawCommands, registerModifyCommands, registerBlockCommands, registerUtil2BlockCommands]) f(h.app);
  const doc = createNewDocument('metric');
  doc.header.set('$INSUNITS', to);
  const b = new DocState(2, doc, 'b.dwg', 0, 0);
  h.app.edits.attach(b);
  bindCommitHooks(h.app, b);
  h.app.docs.push(b);
  const c = circleE(10, 20, 3);
  c.handle = h.st.session.newHandle();
  h.st.session.commit({ label: 'T', ops: [{ kind: 'add', block: MODEL_SPACE, entity: c }] });
  return { h, a: h.st, b, c };
}
async function feed(h: ReturnType<typeof two>['h'], cmd: string, inputs: string[] = []): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const t of inputs) {
    h.app.submitInput(t);
    await settle();
  }
}
const ring = (e: Entity) => [n((e as CircleEntity).center.x), n((e as CircleEntity).center.y), n((e as CircleEntity).radius)];

describe.each([['m → mm', 6, 4, 1000], ['mm → m', 4, 6, 0.001], ['인치 → mm', 1, 4, 25.4], ['같은 단위', 4, 4, 1], ['단위 없음 → mm', 0, 4, 1], ['m → 단위 없음', 6, 0, 1]])('도면 사이 복사·붙여넣기: %s', (_, from, to, f) => {
  it('PASTECLIP·PASTEORIG·PASTEBLOCK이 실제 크기를 지킨다', async () => {
    const { h, a, b, c } = two(from, to);
    a.selection.add(c.handle);
    await feed(h, 'COPYBASE', ['10,20', '']);
    h.app.activate(b);
    await settle();
    // 기준점 (10, 20)이 (100, 200)으로
    await feed(h, 'PASTECLIP', ['100,200']);
    expect(ring(all(b.doc).at(-1)!), h.out().join('\n')).toEqual([100, 200, n(3 * f)]);
    expect(h.out().some((t) => t.startsWith('단위: '))).toBe(f !== 1);
    await feed(h, 'PASTEORIG');
    expect(ring(all(b.doc).at(-1)!)).toEqual([n(10 * f), n(20 * f), n(3 * f)]);
    await feed(h, 'PASTEBLOCK', ['100,200']);
    const ins = all(b.doc).at(-1) as InsertEntity;
    expect([ins.type, n(ins.insert.x), n(ins.insert.y), n(ins.scale.x), n(ins.scale.y), n(ins.scale.z)]).toEqual(['INSERT', 100, 200, n(f), n(f), n(f)]);
    // 블록은 복사한 도면의 크기와 단위 그대로라 -INSERT로 다시 넣어도 같은 크기
    expect(b.doc.blockRecords.get(tableKey(ins.block))!.insertUnits).toBe(from);
    const box = boundsOf([ins], b.doc)!;
    expect([n(box.minX), n(box.maxX), n(box.minY), n(box.maxY)]).toEqual([n(100 - 3 * f), n(100 + 3 * f), n(200 - 3 * f), n(200 + 3 * f)]);
  });
  it('같은 도면이면 단위와 상관없이 그대로', async () => {
    const { h, a, c } = two(from, to);
    a.selection.add(c.handle);
    await feed(h, 'COPYBASE', ['10,20', '']);
    await feed(h, 'PASTECLIP', ['100,200']);
    expect(ring(all(a.doc).at(-1)!)).toEqual([100, 200, 3]);
    expect(h.out().some((t) => t.startsWith('단위: '))).toBe(false);
  });
});

/** 블록 T(기준점 (1, 1)): 속성 정의 V와 똑같은 글 하나씩. 글 자리 (3, 4), 높이 2, 폭 비율 1, 각도 rot */
function tagged(rot: number): { def: BlockDef; twin: TextEntity } {
  const base = { ...entityDefaults(), insert: { x: 3, y: 4, z: 0 }, height: 2, rotation: rot * D, widthFactor: 1, oblique: 0, style: 'STANDARD', generation: 0, halign: 0, valign: 0, text: '가' };
  const twin = { ...base, type: 'TEXT', handle: 'T1' } as unknown as TextEntity;
  const att = { ...base, type: 'ATTDEF', handle: 'A1', tag: 'V', prompt: '', attFlags: 0 } as unknown as AttribEntity;
  return { def: { name: 'T', handle: '1', recordHandle: '2', basePoint: { x: 1, y: 1, z: 0 }, flags: 2, entities: [att, twin] }, twin };
}
const look = (t: TextEntity | AttribEntity) => [n(t.insert.x), n(t.insert.y), n(t.height), n((((t.rotation / D) % 360) + 360) % 360), n(t.widthFactor), n(t.oblique / D)];

describe('블록 참조의 속성 글', () => {
  // 자리 = 삽입점 (100, 50) + R(회전)·((3−1)·sx, (4−1)·sy)
  it.each([
    ['같은 축척 2', 0, 2, 2, 0, [104, 56, 4, 0, 1, 0]],
    ['같은 축척 · 회전 90', 0, 2, 2, 90, [94, 54, 4, 90, 1, 0]],
    ['X 2 · Y 1: 높이는 그대로, 폭만 두 배', 0, 2, 1, 0, [104, 53, 2, 0, 2, 0]],
    ['X 1 · Y 3: 높이 세 배, 폭 비율 1/3', 0, 1, 3, 0, [102, 59, 6, 0, n(1 / 3), 0]],
    ['X 2 · Y 1 · 회전 90', 0, 2, 1, 90, [97, 54, 2, 90, 2, 0]],
    // 세로로 선 글: 높이는 X 축척, 폭은 Y 축척
    ['세로 글 · X 2 · Y 1', 90, 2, 1, 0, [104, 53, 4, 90, 0.5, 0]],
  ] as [string, number, number, number, number, number[]][])('%s', (_, own, sx, sy, rot, want) => {
    const { def } = tagged(own);
    const ins: InsertEntity = { ...insertE('T', 100, 50, rot * D), scale: { x: sx, y: sy, z: 1 } };
    let k = 0;
    ins.attribs = buildAttribs(def, ins, new Map([['V', '가']]), () => `H${++k}`);
    expect(look(ins.attribs[0]!)).toEqual(want);
    // 같은 블록 안의 똑같은 글과 같은 자리·크기(분해로 견줌)
    const doc = createNewDocument('metric');
    doc.blocks.set('T', { ...def, entities: def.entities.filter((e) => e.type === 'TEXT') });
    const twin = explodeEntity({ ...ins, attribs: [] }, doc).add![0] as TextEntity;
    expect(look(twin)).toEqual(want);
    // ATTSYNC 뒤에도 같다(값은 남는다)
    ins.attribs[0]!.text = '나';
    const s = syncedInsert(def, ins, () => 'Z');
    expect([look((s ?? ins).attribs[0]!), (s ?? ins).attribs[0]!.text]).toEqual([want, '나']);
  });
});

describe('겹친 블록', () => {
  it('안쪽 회전·축척과 바깥 축마다 다른 축척을 지나도 자리와 길이가 손셈과 같다', () => {
    const b: Bench = bench();
    addBlock(b, 'IN', [lineE(0, 0, 10, 0)]).basePoint = { x: 1, y: 2, z: 0 };
    addBlock(b, 'OUT', [{ ...insertE('IN', 5, 5, 90 * D, 2), scale: { x: 2, y: 2, z: 2 } }]).basePoint = { x: 1, y: 1, z: 0 };
    const ins = addModel(b, { ...insertE('OUT', 100, 100), scale: { x: 3, y: 1, z: 1 } }) as InsertEntity;
    // (0, 0) → (−1, −2)·2 = (−2, −4) → 90도 → (4, −2) → (9, 3) → ((9−1)·3 + 100, 2 + 100) = (124, 102), (10, 0) → (124, 122)
    const box = boundsOf([ins], b.doc)!;
    expect([n(box.minX), n(box.minY), n(box.maxX), n(box.maxY)]).toEqual([124, 102, 124, 122]);
    const inner = explodeEntity(ins, b.doc);
    for (const d of inner.blocks ?? []) b.doc.blocks.set(tableKey(d.name), d);
    const l = explodeEntity(inner.add![0]!, b.doc).add![0] as LineEntity;
    expect([l.start, l.end].map((p) => [n(p.x), n(p.y)])).toEqual([[124, 102], [124, 122]]);
  });
});

describe('연관 배열의 BURST', () => {
  /** 원본 하나를 가로 50 간격 2개로 배열한다 */
  function arrayOf(b: Bench, source: Entity): InsertEntity {
    const src = addModel(b, source);
    const { handle: _h, ...props } = { ...entityDefaults(), handle: '' };
    void _h;
    const params: RectParams = { kind: 'rect', base: { x: 0, y: 0 }, origin: { x: 0, y: 0 }, columns: 2, columnSpacing: 50, rows: 1, rowSpacing: 1, rowElevation: 0, levels: 1, levelSpacing: 1, axesAngle: Math.PI / 2 };
    const r = createArrayOps({ doc: b.doc, newHandle: () => b.s.newHandle(), newBlockName: () => allocBlockName(b.doc, '*U') }, { params, sources: [src], normalize: affTranslate(0, 0), insert: { x: 100, y: 100, z: 0 }, rotation: 0, props, space: MODEL_SPACE });
    if ('error' in r) throw new Error(r.error);
    b.s.commit({ label: 'ARRAYRECT', ops: r.ops });
    return b.doc.entityIndex.get(r.insert.handle) as InsertEntity;
  }
  it('항목의 이름 없는 블록까지 풀어 원본의 사본이 나온다', () => {
    const b = bench();
    const ins = arrayOf(b, circleE(1, 2, 3));
    const add = burstResults(ins, b.doc).flatMap((r) => r.add ?? []);
    expect(add.map((e) => [e.type, ...ring(e)])).toEqual([['CIRCLE', 101, 102, 3], ['CIRCLE', 151, 102, 3]]);
    expect(burstResults(ins, b.doc).flatMap((r) => r.remove ?? [])).toEqual([ins.handle]);
  });
  it('이름 있는 블록이 원본이면 그 참조는 남는다', () => {
    const b = bench();
    addBlock(b, 'DOOR', [lineE(0, 0, 10, 0)]);
    const ins = arrayOf(b, insertE('DOOR', 0, 0));
    const add = burstResults(ins, b.doc).flatMap((r) => r.add ?? []) as InsertEntity[];
    expect(add.map((e) => [e.type, e.block, n(e.insert.x)])).toEqual([['INSERT', 'DOOR', 100], ['INSERT', 'DOOR', 150]]);
  });
  it('배열이 아닌 참조는 한 단계만, 속성은 값의 글로', () => {
    const b = bench();
    const { def } = tagged(0);
    b.doc.blocks.set('T', def);
    const ins = { ...insertE('T', 100, 50), handle: 'F1' };
    ins.attribs = buildAttribs(def, ins, new Map([['V', '문-7']]), () => 'F2');
    const add = burstResults(ins, b.doc).flatMap((r) => r.add ?? []) as TextEntity[];
    expect(add.map((e) => [e.type, e.text])).toEqual(expect.arrayContaining([['TEXT', '문-7'], ['TEXT', '가']]));
    expect(add.length).toBe(2);
  });
});
