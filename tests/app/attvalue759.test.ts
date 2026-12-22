// @vitest-environment jsdom
/**
 * 759차: 향상된 속성 편집기의 정렬 · 맞춤(두 점), 옛 판 파일에 쓴 한글 속성을 다시 열 때. 표는 docs/CHANGELOG.md 759차 절
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerBlockCommands } from '../../src/app/blocks';
import { registerDashInsertCommands } from '../../src/app/dashcmds-insert';
import type { AttribEntity, CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { textFrame } from '../../src/edit/geom/textjust';
import { readDwg } from '../../src/io/dwg';
import { writeDwg } from '../../src/io/dwg/writer';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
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

function setup(o: { ents: Entity[] }) {
  const h = makeApp((d) => d.header.set('$INSUNITS', 4));
  for (const f of [registerBlockCommands, registerDashInsertCommands]) f(h.app);
  const s = h.st.session;
  const recordHandle = s.newHandle();
  const entities = o.ents.map((e) => ({ ...e, handle: s.newHandle(), owner: recordHandle }) as Entity);
  h.doc.blocks.set('U', { name: 'U', handle: s.newHandle(), recordHandle, basePoint: P(0, 0), flags: 0, entities });
  h.doc.blockRecords.set('U', { name: 'U', handle: recordHandle, flags: 0, insertUnits: 4, explodable: true, scalable: true });
  const run = async (name: string, inputs: string[] = []) => {
    void h.app.run(name);
    await settle();
    for (const t of inputs) {
      h.app.submitInput(t);
      await settle();
    }
  };
  return { ...h, run, last: () => h.doc.blocks.get(MODEL_SPACE)!.entities.at(-1) as InsertEntity };
}
const trips = (doc: CadDocument): [string, CadDocument][] => [
  ['DXF R12', readDxf(writeDxf(doc, { version: 'AC1009' }).data)],
  ['DXF 2018', readDxf(writeDxf(doc, { version: 'AC1032' }).data)],
  ['DWG 2000', readDwg(writeDwg(doc, { version: 'AC1015' }).data)],
  ['DWG 2018', readDwg(writeDwg(doc, { version: 'AC1032' }).data)],
];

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

  /** 그린 글자 상자의 [왼쪽 아래, 오른쪽 아래] (왼쪽 기준선에서 잰 폭) */
  const run = (h: ReturnType<typeof setup>, a: AttribEntity) => {
    const f = textFrame(a, h.doc);
    return [f.o.x, f.o.y, f.o.x + f.h * f.wf * f.W * Math.cos(f.rot), f.o.y + f.h * f.wf * f.W * Math.sin(f.rot)].map(n);
  };

  it('759차 자리맞춤을 정렬 · 맞춤으로 바꾸면 지금 글줄의 두 끝이 두 점이 되고, 다시 가운데로 바꿔도 글은 제자리 — 왕복해도 같다', async () => {
    for (const key of ['A', 'F']) {
      const h = setup({ ents: [attdef('A')] });
      await h.run('-INSERT', ['U', 'S', '2', '100,50', '90', 'WIDE']);
      const at = run(h, h.last().attribs[0]!);
      // (1, 2)를 두 배 하고 90° 돌려 (100, 50)에
      expect(at.slice(0, 2)).toEqual([96, 52]);
      expect(at[3]! - at[1]!).toBeGreaterThan(2);
      const a = await edit(h, { 자리맞추기: key });
      expect([a.halign, a.valign, n(a.insert.x), n(a.insert.y), n(a.alignPoint!.x), n(a.alignPoint!.y)], key).toEqual([key === 'A' ? 3 : 5, 0, ...at]);
      expect([n(a.height), n(a.widthFactor), n(a.rotation / D)], key).toEqual([2, 1, 90]);
      expect(run(h, a), key).toEqual(at);
      for (const [name, d] of trips(h.doc)) {
        const b = (d.blocks.get(MODEL_SPACE)!.entities.at(-1) as InsertEntity).attribs[0]!;
        expect([b.halign, b.insert, b.alignPoint].map((v) => JSON.stringify(v, (_, x) => (typeof x === 'number' ? n(x) : x))), `${key} ${name}`).toEqual([a.halign, a.insert, a.alignPoint].map((v) => JSON.stringify(v, (_, x) => (typeof x === 'number' ? n(x) : x))));
      }
      // 글을 두 배로 늘리면 두 점은 그대로고 크기(정렬)나 폭(맞춤)이 준다
      const long = await edit(h, { 값: 'WIDEWIDE' });
      expect(run(h, long), key).toEqual(at);
      const f = textFrame(long, h.doc);
      expect(f[key === 'A' ? 'h' : 'wf'], key).toBeLessThan(key === 'A' ? 1.2 : 0.6);
      const c = await edit(h, { 자리맞추기: 'C' });
      expect([c.halign, n(c.alignPoint!.x), n(c.alignPoint!.y)], key).toEqual([1, 96, n((at[1]! + at[3]!) / 2)]);
      expect(run(h, c), key).toEqual(at);
    }
  });
});

describe('759차 옛 판에 쓴 속성', () => {
  it('값 · 물음 · 기본값이 다시 열어도 그 글 그대로(DXF R12 · 2000 · 2004, DWG 2000), 다시 쓴 바이트도 같다. 문자 내용은 파일 글 그대로', () => {
    const text = { ...entityDefaults(), type: 'TEXT', handle: '', insert: P(0, 0), height: 1, text: '거실', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 } as unknown as Entity;
    const h = setup({ ents: [attdef('이름', { text: '기본ก', prompt: '물음ก' }), text] });
    const ins = { ...entityDefaults(), type: 'INSERT', handle: h.st.session.newHandle(), owner: h.doc.blocks.get(MODEL_SPACE)!.recordHandle, block: 'U', insert: P(0, 0), scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0 } as unknown as InsertEntity;
    ins.attribs = [{ ...attdef('이름', { text: '값ก' }), type: 'ATTRIB', handle: h.st.session.newHandle(), prompt: undefined } as unknown as AttribEntity];
    h.doc.blocks.get(MODEL_SPACE)!.entities.push(ins);
    const got = (d: CadDocument) => {
      const def = d.blocks.get('U')!.entities as AttribEntity[];
      const a = (d.blocks.get(MODEL_SPACE)!.entities.at(-1) as InsertEntity).attribs[0]!;
      return [a.tag, a.text, def[0]!.tag, def[0]!.text, def[0]!.prompt];
    };
    for (const version of ['AC1009', 'AC1015', 'AC1018', 'AC1032'] as const) {
      const once = writeDxf(h.doc, { version }).data;
      const d = readDxf(once);
      expect(got(d), version).toEqual(['이름', '값ก', '이름', '기본ก', '물음ก']);
      if (version !== 'AC1032') expect((d.blocks.get('U')!.entities[1] as unknown as { text: string }).text, version).toBe('\\U+AC70\\U+C2E4');
      const attr = (b: Uint8Array) => new TextDecoder().decode(b).split(/\r?\n/).filter((l) => l.includes('\\U+'));
      expect(attr(writeDxf(d, { version }).data), version).toEqual(attr(once));
    }
    expect(got(readDwg(writeDwg(h.doc, { version: 'AC1015' }).data))).toEqual(['이름', '값ก', '이름', '기본ก', '물음ก']);
  });
});
