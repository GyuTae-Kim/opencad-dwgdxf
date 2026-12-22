// @vitest-environment jsdom
/** 750차(docs/CHANGELOG.md 750차 절): COUNT 창의 줄을 키보드로, 데이터 추출을 모든 배치까지, 추출 표의 글은 식이 되지 않음, 머리말 $ANGBASE의 DXF 단위 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerCountCommands } from '../../src/app/count';
import { registerDataExtractCommands } from '../../src/app/dataextract';
import type { CadDocument, Entity, TableEntity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { unitSettings } from '../../src/core/units';
import { tableFromEntity } from '../../src/edit/table/entity';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { makeHarness } from '../cmds2/harness';
import { addBlock, circle, insert } from '../util2/helpers';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

/** 모형에 BOLT 둘, 배치에 BOLT 하나 */
function bolts(name = 'BOLT') {
  const h = makeHarness((doc) => {
    let n = 0xa00;
    addBlock(doc, () => (n++).toString(16).toUpperCase(), name, [circle('A01', 0, 0, 1)]);
    addBlock(doc, () => (n++).toString(16).toUpperCase(), '*Paper_Space', []);
  });
  const refs = [h.add(insert('', name, 0, 0)), h.add(insert('', name, 10, 0))];
  const paper = h.doc.blocks.get(PAPER_SPACE)!;
  paper.entities.push({ ...insert('F01', name, 5, 5), owner: paper.recordHandle } as Entity);
  registerCountCommands(h.app);
  registerDataExtractCommands(h.app);
  return { h, refs };
}
const footer = (label?: string) => [...document.querySelectorAll<HTMLButtonElement>('.dialog footer button')].find((b) => (label ? b.textContent === label : b.classList.contains('primary')))!;

describe('COUNT 창', () => {
  it('블록 이름은 단추라 초점을 받고, 누르면(Enter·Space도 click) 그 참조를 고른다', async () => {
    const { h, refs } = bolts();
    const zoom = vi.fn();
    const chosen = vi.fn();
    Object.assign(h.app.view, { zoomRect: zoom });
    Object.assign(h.app, { setSelection: chosen });
    const run = h.run('COUNT', []);
    await vi.waitFor(() => expect(document.querySelector('.count-table')).not.toBeNull());
    const b = document.querySelector<HTMLButtonElement>('.count-table tbody button')!;
    expect(b.textContent).toBe('BOLT');
    b.focus();
    expect(document.activeElement).toBe(b);
    b.click();
    expect([...chosen.mock.calls[0]![0]].sort()).toEqual(refs.map((e) => e.handle).sort());
    expect(zoom).toHaveBeenCalledTimes(1);
    footer().click();
    await run;
  });
});

describe('데이터 추출', () => {
  const extract = async (scope: string, name?: string) => {
    const { h } = bolts(name);
    const run = h.run('DATAEXTRACTION', ['0,0']);
    await vi.waitFor(() => expect(document.querySelector('.dialog select[aria-label="데이터 원본"]')).not.toBeNull());
    (document.querySelector('.dialog select[aria-label="데이터 원본"]') as HTMLSelectElement).value = scope;
    footer().click();
    await run;
    const t = h.doc.blocks.get(MODEL_SPACE)!.entities.find((e): e is TableEntity => e.type === 'ACAD_TABLE')!;
    return { t, doc: h.doc, texts: t.cells!.map((c) => c.text).filter(Boolean) };
  };
  it('지금 공간은 2개, 모형과 모든 배치는 3개', async () => {
    expect((await extract('space')).texts).toEqual(['데이터 추출', '개수', '이름', '2', 'BOLT']);
    document.body.replaceChildren();
    expect((await extract('drawing')).texts).toEqual(['데이터 추출', '개수', '이름', '3', 'BOLT']);
  });
  it('등호로 시작하는 블록 이름은 표에서 식이 되지 않는다', async () => {
    const { t, doc, texts } = await extract('space', '=A1+B1');
    expect(texts).toContain('=A1+B1');
    expect(tableFromEntity(t, doc)!.data.cells.map((c) => Object.keys(c)).flat()).not.toContain('formula');
  });
});

describe('머리말 $ANGBASE', () => {
  const angbase = (dxf: Uint8Array) => /\$ANGBASE\s+50\s+(\S+)/.exec(new TextDecoder().decode(dxf))![1];
  it('DXF에는 도로 쓰고 라디안으로 읽는다(그룹 코드 표 50~58 — DXF는 도). DWG는 그대로', () => {
    const doc = createNewDocument('metric');
    doc.header.set('$ANGBASE', Math.PI / 2);
    for (const version of ['AC1009', 'AC1015', 'AC1032'] as const) {
      const out = writeDxf(doc, { version }).data;
      expect(Number(angbase(out)), version).toBe(90);
      expect(unitSettings(readDxf(out)).angbase, version).toBeCloseTo(Math.PI / 2, 12);
    }
    expect(unitSettings(readDwg(writeDwg(doc, { version: 'AC1032' }).data)).angbase).toBeCloseTo(Math.PI / 2, 12);
  });
  it('값이 없거나 0이면 0', () => {
    const doc: CadDocument = createNewDocument('metric');
    doc.header.delete('$ANGBASE');
    expect(Number(angbase(writeDxf(doc, { version: 'AC1032' }).data))).toBe(0);
  });
});
