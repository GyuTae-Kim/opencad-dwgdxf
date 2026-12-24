// @vitest-environment jsdom
/**
 * 778차: 개수 표와 데이터 추출 표의 셀 글은 여러 줄 문자의 서식으로 읽힌다. 이름 · 속성 값 · 제목에 든 중괄호와 역슬래시가 서식이 되지 않고
 * 보이는 글이 원래 글과 같은지, 여러 줄 속성은 서식 코드를 뺀 글인지 본다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerCountCommands } from '../../src/app/count';
import { registerDataExtractCommands } from '../../src/app/dataextract';
import { type AttribEntity, type Entity, MODEL_SPACE, type TableEntity } from '../../src/core/model';
import { extractData, toCsv } from '../../src/edit/extract';
import { mtextPlainLines } from '../../src/io/mtextplain';
import { type Harness, makeHarness } from '../cmds2/harness';
import { circle } from '../edit/make';
import { addBlock, insert } from '../util2/helpers';

afterEach(() => document.body.replaceChildren());

const NAME = '문{A}';
const MARK = 'D\\C1;{2}';
const attrib = (tag: string, text: string, mtext?: string): AttribEntity => ({ type: 'ATTRIB', tag, text, ...(mtext ? { mtext: { text: mtext } } : {}) }) as unknown as AttribEntity;
function plan(): Harness {
  const h = makeHarness();
  const nh = () => h.st.session.newHandle();
  addBlock(h.doc, nh, NAME, [{ ...circle(0, 0, 1), handle: nh() } as Entity]);
  h.add(insert('', NAME, 0, 0, { attribs: [attrib('MARK', MARK), attrib('NOTE', '', '{\\C1;첫 줄}\\P둘째 \\{b\\}')] }));
  registerCountCommands(h.app);
  registerDataExtractCommands(h.app);
  return h;
}
/** 표에 보이는 글(서식을 읽은 뒤) */
const shown = (h: Harness): string[] => {
  const t = h.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'ACAD_TABLE') as unknown as TableEntity & { data?: { cells: { text: string }[] } };
  return (t.data?.cells ?? (t.cells as { text: string }[])).map((c) => mtextPlainLines(c.text).join('\n')).filter(Boolean);
};

describe('이름과 속성 값을 셀에 그대로', () => {
  it('개수 표: 블록 이름의 중괄호가 보인다', async () => {
    const h = plan();
    await h.run('COUNTTABLE', ['', '0,0']);
    expect(shown(h)).toEqual(['개수', '항목', '개수', NAME, '1']);
  });
  it('데이터 추출 표: 제목 · 이름 · 속성 값의 중괄호와 역슬래시, 여러 줄 속성은 서식을 뺀 두 줄', async () => {
    const h = plan();
    const run = h.run('DATAEXTRACTION', ['0,0']);
    await vi.waitFor(() => expect(document.querySelector('.dialog footer button.primary')).not.toBeNull());
    document.querySelector<HTMLInputElement>('.dialog input[aria-label="표 제목"]')!.value = '표 {1}';
    document.querySelector<HTMLButtonElement>('.dialog footer button.primary')!.click();
    await run;
    const cells = shown(h);
    expect([cells[0], cells.includes(NAME), cells.includes(MARK), cells.includes('첫 줄\n둘째 {b}')]).toEqual(['표 {1}', true, true, true]);
  });
  it('CSV의 여러 줄 속성에도 서식 코드가 남지 않는다', () => {
    const h = plan();
    const r = extractData(h.doc, h.doc.blocks.get(MODEL_SPACE)!.entities, { blocksOnly: true, attributes: true, layer: false, combine: false });
    expect(r.rows).toEqual([[NAME, MARK, '첫 줄\n둘째 {b}']]);
    expect(toCsv(r)).toContain(`${NAME},${MARK},"첫 줄\n둘째 {b}"`);
  });
});
