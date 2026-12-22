// @vitest-environment jsdom
/**
 * 758차: 블록과 속성의 남은 값(표는 docs/CHANGELOG.md 758차 절) — MINSERT의 단위 · 음수 간격 · 회전, WBLOCK의 단위와 기준점, BASE, ATTSYNC, EATTEDIT,
 * 속성의 종류(상수 · 보이지 않음 · 미리 설정), DXF · DWG 왕복. 값은 모두 손으로 셌다. 754차가 잰 값(INSERT 단위 비율 · 축마다 다른 축척)은 blockvalue754
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerBlkMiscCommands } from '../../src/app/blkcmds-misc';
import { registerBlockCommands } from '../../src/app/blocks';
import { registerDashInsertCommands } from '../../src/app/dashcmds-insert';
import { registerUtil2BlockCommands } from '../../src/app/util2-blocks';
import type { AttribEntity, CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { boundsOf } from '../../src/edit/geom/query';
import { syncAllOps } from '../../src/edit/util/blockutil';
import { buildWblockDocument } from '../../src/edit/util/wblock';
import { readDwg } from '../../src/io/dwg';
import { writeDwg } from '../../src/io/dwg/writer';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { buildSpace } from '../../src/render/build';
import { SEG_STRIDE } from '../../src/render/displaylist';
import { TextEngine } from '../../src/text/layout';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

const D = Math.PI / 180;
const n = (v: number) => +v.toFixed(6) + 0;
const P = (x: number, y: number) => ({ x, y, z: 0 });

beforeEach(() => {
  // jsdom에는 캔버스가 없다(블록 미리보기는 그리지 않고 넘어간다)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => null);
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const attdef = (tag: string, o: Partial<AttribEntity> = {}): Entity =>
  ({ ...entityDefaults(), type: 'ATTDEF', handle: '', insert: P(1, 2), height: 1, text: tag.toLowerCase(), rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0, tag, prompt: `${tag}?`, attFlags: 0, ...o }) as unknown as Entity;
const line = (x0: number, y0: number, x1: number, y1: number): Entity => ({ ...entityDefaults(), type: 'LINE', handle: '', start: P(x0, y0), end: P(x1, y1) }) as unknown as Entity;

function setup(o: { units?: number; block?: number; base?: [number, number]; ents?: Entity[] } = {}) {
  const h = makeApp((d) => d.header.set('$INSUNITS', o.units ?? 4));
  for (const f of [registerBlockCommands, registerUtil2BlockCommands, registerDashInsertCommands, registerBlkMiscCommands]) f(h.app);
  const s = h.st.session;
  const recordHandle = s.newHandle();
  const entities = (o.ents ?? [line(0, 0, 2, 0)]).map((e) => ({ ...e, handle: s.newHandle(), owner: recordHandle }) as Entity);
  h.doc.blocks.set('U', { name: 'U', handle: s.newHandle(), recordHandle, basePoint: P(...(o.base ?? [0, 0])), flags: 0, entities });
  h.doc.blockRecords.set('U', { name: 'U', handle: recordHandle, flags: 0, insertUnits: o.block ?? 4, explodable: true, scalable: true });
  const asked: string[] = [];
  h.cmd.watchers.add({ prompt: (t: string) => asked.push(t.replace(/[⁨⁩]/g, '')) });
  const run = async (name: string, inputs: string[] = []) => {
    void h.app.run(name);
    await settle();
    for (const t of inputs) {
      h.app.submitInput(t);
      await settle();
    }
  };
  return { ...h, run, asked, all: () => h.doc.blocks.get(MODEL_SPACE)!.entities, last: () => h.doc.blocks.get(MODEL_SPACE)!.entities.at(-1) as InsertEntity };
}
/** 모형에 그린 선분(소수 셋째) */
function drawn(doc: CadDocument): number[][] {
  const { list } = buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) });
  return list.chunks.flatMap((c) => {
    const S = new Float32Array(c.segs);
    return Array.from({ length: c.segCount }, (_, i) => [0, 1, 2, 3].map((k) => Math.round((S[i * SEG_STRIDE + k]! + (k % 2 ? c.oy : c.ox)) * 1000) / 1000 + 0));
  });
}
const trips = (doc: CadDocument): [string, CadDocument][] => [
  ['DXF R12', readDxf(writeDxf(doc, { version: 'AC1009' }).data)],
  ['DXF 2018', readDxf(writeDxf(doc, { version: 'AC1032' }).data)],
  ['DWG 2000', readDwg(writeDwg(doc, { version: 'AC1015' }).data)],
  ['DWG 2018', readDwg(writeDwg(doc, { version: 'AC1032' }).data)],
];

describe('MINSERT', () => {
  it.each([[6, 4, 1000], [4, 6, 0.001], [1, 4, 25.4], [4, 4, 1], [0, 4, 1]])('블록 단위 %i를 도면 단위 %i에: 길이 2가 2 × %d, 간격은 도면 단위 그대로', async (block, units, f) => {
    const h = setup({ block, units });
    // 삽입점, X 축척 1, Y = X, 회전 0, 2행 2열, 행 간격 30, 열 간격 50
    await h.run('MINSERT', ['U', '100,200', '', '', '', '2', '2', '30', '50']);
    const e = h.last();
    expect([n(e.scale.x), n(e.scale.y), n(e.scale.z), e.rowSpacing, e.columnSpacing]).toEqual([n(f), n(f), n(f), 30, 50]);
    expect(h.out().some((t) => t.startsWith('단위: '))).toBe(f !== 1);
    // 같은 값으로 -INSERT한 것과 같은 크기
    await h.run('-INSERT', ['U', '0,0', '', '', '']);
    expect(h.last().scale).toEqual(e.scale);
  });

  it('회전 90, 2행 3열, 음수 행 간격 −5와 열 간격 4: 칸마다 (100 + 5r, 200 + 4c)에서 위로 2', async () => {
    const h = setup();
    await h.run('MINSERT', ['U', '100,200', '', '', '90', '2', '3', '-5', '4']);
    const want = [0, 1].flatMap((r) => [0, 1, 2].map((c) => [100 + 5 * r, 200 + 4 * c, 100 + 5 * r, 202 + 4 * c]));
    const sort = (a: number[][]) => a.map(String).sort();
    expect(sort(drawn(h.doc))).toEqual(sort(want));
    const b = boundsOf([h.last()], h.doc)!;
    expect([b.minX, b.minY, b.maxX, b.maxY].map(n)).toEqual([100, 200, 105, 210]);
    for (const [name, d] of trips(h.doc)) expect(sort(drawn(d)), name).toEqual(sort(want));
  });

  it('축척(S)을 먼저 주면 1이어도 다시 묻지 않고 Z는 |S|(-INSERT도 같다)', async () => {
    const h = setup();
    await h.run('MINSERT', ['U', 'S', '1', '10,20', '', '', '']);
    expect(h.last().scale).toEqual({ x: 1, y: 1, z: 1 });
    await h.run('MINSERT', ['U', 'S', '-2', '10,20', '', '', '']);
    expect(h.last().scale).toEqual({ x: -2, y: -2, z: 2 });
    await h.run('-INSERT', ['U', 'S', '-2', '10,20', '']);
    expect(h.last().scale).toEqual({ x: -2, y: -2, z: 2 });
    expect(h.all()).toHaveLength(3);
    expect(h.asked.filter((t) => t.startsWith('X 축척 비율 입력'))).toEqual([]);
  });
});

describe('WBLOCK · BASE', () => {
  it('블록: 기준점 (10, 20)이 원점, 단위는 블록의 단위(m), 삽입 기준점 0 — 왕복해도 같고 mm 도면에 넣으면 1000배', () => {
    const h = setup({ block: 6, base: [10, 20], ents: [line(10, 20, 13, 24)] });
    h.doc.header.set('$INSBASE', P(7, 7));
    const { doc } = buildWblockDocument(h.doc, { kind: 'block', name: 'U' });
    for (const [name, d] of [['그대로', doc] as [string, CadDocument], ...trips(doc)]) {
      expect(drawn(d), name).toEqual([[0, 0, 3, 4]]);
      expect(d.header.get('$INSBASE'), name).toMatchObject({ x: 0, y: 0 });
      // R12에는 단위 변수의 자리가 없다
      if (name !== 'DXF R12') expect(d.header.get('$INSUNITS'), name).toBe(6);
    }
  });

  it('객체: 고른 점이 원점, 단위는 준 값이고 크기는 그대로', () => {
    const h = setup();
    const e = { ...line(100, 50, 103, 54), handle: h.st.session.newHandle() } as Entity;
    h.st.session.commit({ label: 'T', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
    const { doc } = buildWblockDocument(h.doc, { kind: 'objects', handles: [e.handle], base: P(100, 50) }, { insUnits: 1 });
    expect(drawn(doc)).toEqual([[0, 0, 3, 4]]);
    expect(doc.header.get('$INSUNITS')).toBe(1);
  });

  it('BASE로 정한 기준점은 파일에 남는다', async () => {
    const h = setup();
    await h.run('BASE', ['12.5,-3']);
    for (const [name, d] of trips(h.doc)) expect(d.header.get('$INSBASE'), name).toMatchObject({ x: 12.5, y: -3 });
  });
});

describe('ATTSYNC', () => {
  const look = (a: AttribEntity) => [a.tag, a.text, n(a.insert.x), n(a.insert.y), n(a.height), n(a.rotation / D)];

  it('자리 · 높이 · 회전 · 차례를 바꾼 정의대로, 적은 값은 그대로, 뺀 태그는 없어지고 새 태그는 기본값(축척 2 · 회전 90)', async () => {
    const h = setup({ ents: [attdef('A'), attdef('B', { insert: P(1, 0) }), attdef('C')] });
    // 삽입점 (100, 50), 축척 2, 회전 90, 값 셋
    await h.run('-INSERT', ['U', 'S', '2', '100,50', '90', 'v1', 'v2', 'v3']);
    expect(h.last().attribs.map(look)).toEqual([['A', 'v1', 96, 52, 2, 90], ['B', 'v2', 100, 52, 2, 90], ['C', 'v3', 96, 52, 2, 90]]);
    const def = h.doc.blocks.get('U')!;
    const [a, b] = def.entities as AttribEntity[];
    def.entities = [{ ...b!, insert: P(3, 1), height: 2.5, rotation: 30 * D }, a!, { ...attdef('N'), handle: h.st.session.newHandle() } as Entity];
    const was = h.last().attribs.map((x) => x.handle);
    h.st.session.commit({ label: 'ATTSYNC', ops: syncAllOps(h.doc, 'U', () => h.st.session.newHandle()).ops });
    // B: (3, 1) × 2를 90° 돌려 (−2, 6)
    expect(h.last().attribs.map(look)).toEqual([['B', 'v2', 98, 56, 5, 120], ['A', 'v1', 96, 52, 2, 90], ['N', 'n', 96, 52, 2, 90]]);
    expect(h.last().attribs.slice(0, 2).map((x) => x.handle)).toEqual([was[1], was[0]]);
    for (const [name, d] of trips(h.doc)) expect((d.blocks.get(MODEL_SPACE)!.entities.at(-1) as InsertEntity).attribs.map(look), name).toEqual(h.last().attribs.map(look));
  });

  it('태그가 같은 속성 둘은 차례대로 자기 값과 핸들을 지킨다', async () => {
    const h = setup({ ents: [attdef('X'), attdef('X', { insert: P(1, 5) })] });
    await h.run('-INSERT', ['U', 'S', '1', '0,0', '0', '하나', '둘']);
    const e = h.last();
    e.attribs[0]!.text = '하나';
    e.attribs[1]!.text = '둘';
    const def = h.doc.blocks.get('U')!;
    def.entities = def.entities.map((d) => ({ ...d, height: 3 }) as Entity);
    h.st.session.commit({ label: 'ATTSYNC', ops: syncAllOps(h.doc, 'U', () => h.st.session.newHandle()).ops });
    expect(h.last().attribs.map((a) => [a.text, a.height, a.insert.y, a.handle])).toEqual([['하나', 3, 2, e.attribs[0]!.handle], ['둘', 3, 5, e.attribs[1]!.handle]]);
  });

  it('여러 줄 속성: 축척 X 2 · Y 3이면 글 상자의 폭 40이 80, 높이는 세 배', async () => {
    const mtext = { ...entityDefaults(), type: 'MTEXT', handle: '', insert: P(1, 2), height: 1, width: 40, attachment: 1, drawingDirection: 1, text: 'm', style: 'Standard', rotation: 0, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 };
    const h = setup({ ents: [attdef('M', { mtext: mtext as never })] });
    await h.run('-INSERT', ['U', 'X', '2', 'Y', '3', '10,10', '0', '글']);
    expect(h.last().attribs[0]!.mtext).toMatchObject({ width: 80, height: 3, insert: { x: 12, y: 16 }, text: '글' });
    expect(syncAllOps(h.doc, 'U', () => 'Z').ops).toEqual([]);
  });
});

describe('속성의 종류', () => {
  it('상수와 미리 설정은 묻지 않고, 상수는 참조에 달지 않고 정의에서, 보이지 않음은 ATTMODE 1에서 그리지 않는다', async () => {
    const h = setup({ ents: [attdef('ASK'), attdef('CONST', { attFlags: 2, insert: P(1, 5), text: 'III' }), attdef('PRE', { attFlags: 8, insert: P(1, 8), text: 'II' }), attdef('HID', { attFlags: 1, insert: P(1, 11), text: 'I' })] });
    await h.run('-INSERT', ['U', 'S', '1', '0,0', '0', '값', '숨은 값']);
    expect(h.asked.filter((t) => /^(ASK|CONST|PRE|HID)\?/.test(t)).map((t) => t.split('?')[0])).toEqual(['ASK', 'HID']);
    expect(h.last().attribs.map((a) => [a.tag, a.text, a.attFlags])).toEqual([['ASK', '값', 0], ['PRE', 'II', 8], ['HID', '숨은 값', 1]]);
    // 그린 글이 차지한 Y의 칸(1칸 = 3): 값 2 · 상수 5 · 미리 설정 8, 숨은 11은 ATTMODE 2에서만
    const top = (mode: number) => {
      h.doc.header.set('$ATTMODE', mode);
      const box = buildSpace(h.doc, MODEL_SPACE, { text: new TextEngine(null) }).list.entities[0];
      return box && Number.isFinite(box.maxY) ? Math.floor(box.maxY / 3) : null;
    };
    expect([top(1), top(2), top(0)]).toEqual([3, 4, null]);
    for (const [name, d] of trips(h.doc)) expect((d.blocks.get('U')!.entities as AttribEntity[]).map((a) => [a.tag, a.attFlags & 11]), name).toEqual([['ASK', 0], ['CONST', 2], ['PRE', 8], ['HID', 1]]);
  });
});

describe('EATTEDIT', () => {
  const dlg = () => document.querySelector('.dialog') as HTMLElement;
  const field = (aria: string) => dlg().querySelector(`[aria-label="${aria}"]`) as HTMLInputElement;
  async function edit(h: ReturnType<typeof setup>, set: Record<string, string>) {
    const e = h.last();
    const { editAttributes } = await import('../../src/app/blocks');
    const done = editAttributes(h.app, null, e.handle);
    await vi.waitFor(() => expect(dlg()?.getAttribute('aria-label') ?? '').toMatch(/^향상된 속성 편집기/), { timeout: 10_000, interval: 5 });
    for (const [k, v] of Object.entries(set)) field(k).value = v;
    (dlg().querySelector('footer .btn.primary') as HTMLButtonElement).click();
    await done;
    return h.last().attribs[0]!;
  }

  it('자리맞춤 오른쪽 · 폭 비율 0.8 · 기울기 15가 그 속성에만, 자리는 삽입점 그대로 — 왕복해도 같다', async () => {
    const h = setup({ ents: [attdef('A'), attdef('B')] });
    await h.run('-INSERT', ['U', 'S', '2', '100,50', '90', 'v1', 'v2']);
    const look = (a: AttribEntity) => [a.halign, a.valign, n(a.widthFactor), n(a.oblique / D), n(a.height), n(a.rotation / D), a.halign ? n(a.alignPoint!.x) : n(a.insert.x), a.halign ? n(a.alignPoint!.y) : n(a.insert.y), a.text];
    expect(look(await edit(h, { 자리맞추기: 'R', '폭 비율': '0.8', '기울기 각도': '15' }))).toEqual([2, 0, 0.8, 15, 2, 90, 96, 52, 'v1']);
    expect(look(h.last().attribs[1]!)).toEqual([0, 0, 1, 0, 2, 90, 96, 52, 'v2']);
    for (const [name, d] of trips(h.doc)) expect((d.blocks.get(MODEL_SPACE)!.entities.at(-1) as InsertEntity).attribs.map(look), name).toEqual(h.last().attribs.map(look));
  });

  it('값만 바꾸면 높이와 각도는 비트까지 그대로, 아무것도 바꾸지 않으면 확정하지 않는다', async () => {
    const h = setup({ ents: [attdef('A', { height: 0.123456789, rotation: 0.1234567891 })] });
    await h.run('-INSERT', ['U', 'S', '1', '0,0', '0', '가']);
    const depth = h.st.session.depth;
    const before = structuredClone(h.last().attribs[0]!);
    await edit(h, {});
    expect(h.last().attribs[0]).toEqual(before);
    expect(h.st.session.depth).toBe(depth);
    const a = await edit(h, { 값: '바뀐 값' });
    expect([a.text, a.height, a.rotation]).toEqual(['바뀐 값', 0.123456789, 0.1234567891]);
  });

  it('여러 줄 속성의 자리맞춤과 회전도 글 상자에', async () => {
    const mtext = { ...entityDefaults(), type: 'MTEXT', handle: '', insert: P(1, 2), height: 1, width: 40, attachment: 1, drawingDirection: 1, text: 'm', style: 'Standard', rotation: 0, direction: { x: 1, y: 0, z: 0 }, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 };
    const h = setup({ ents: [attdef('M', { valign: 3, alignPoint: P(1, 2), mtext: mtext as never })] });
    await h.run('-INSERT', ['U', 'S', '1', '0,0', '0', '글']);
    h.last().attribs[0]!.mtext!.direction = { x: 1, y: 0, z: 0 };
    const a = await edit(h, { 자리맞추기: 'BR', 회전: '30' });
    expect([a.mtext!.attachment, n(a.mtext!.rotation / D), a.mtext!.direction]).toEqual([9, 30, undefined]);
    expect((await edit(h, { 자리맞추기: 'MC' })).mtext!.attachment).toBe(5);
  });
});
