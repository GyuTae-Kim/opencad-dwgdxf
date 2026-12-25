// @vitest-environment jsdom
/** 794차: 여러 도면 수량 창(QTYSET)과 도면 목록표(SHEETLIST) — 넣고, 읽고, 규칙을 바꾸고, 칸을 눌러 그 자리로 가고, 도면에 표로 넣어 새 이름으로 저장하는지 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { EngineError } from '../../src/app/engine';
import { qtySet } from '../../src/app/qtyset-ui';
import { readTakeoff } from '../../src/edit/takeoff';

const docs = vi.hoisted(() => new Map<string, unknown>());
const laid = vi.hoisted(() => ({ texts: null as string[][] | null, saved: [] as string[] }));
vi.mock('../../src/app/engine', async (orig) => ({
  ...(await orig<object>()),
  EngineClient: class {
    cancel = (): boolean => true;
    async takeoff(name: string) {
      if (name === '깨짐.dwg') throw new EngineError('dwg.encrypted', '');
      return readTakeoff(docs.get(name) as CadDocument);
    }
  },
}));
vi.mock('../../src/app/sheettable', () => ({
  middleTextHeight: () => 0,
  placeTable: async (_a: unknown, _s: unknown, _c: unknown, _l: string, _h: number, now: (p: boolean) => Promise<string[][] | null>) => {
    laid.texts = await now(true);
    return 'AB';
  },
}));
vi.mock('../../src/app/save', () => ({ quickSave: async (_a: unknown, _c: unknown, st: { saveName: string }) => void laid.saved.push(st.saveName) }));

const pt = (x: number, y: number) => ({ x, y, z: 0 });
/** 문 n개와 창 하나, 표제란 하나가 든 도면 */
function drawing(n: number, no: string): CadDocument {
  const doc = createNewDocument('metric');
  doc.header.set('$INSUNITS', 4);
  let k = 0xb00;
  const full = (e: object) => ({ ...entityDefaults(), layer: '0', ...e, handle: (k++).toString(16).toUpperCase() });
  const add = (space: string, e: object): void => {
    const x = full(e) as never as { handle: string };
    doc.blocks.get(space)!.entities.push(x as never);
    doc.entityIndex.set(x.handle, x as never);
  };
  const put = (block: string, x: number, attribs: Record<string, string> = {}) => ({ type: 'INSERT', block, insert: pt(x, 0), scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: Object.entries(attribs).map(([tag, text]) => full({ type: 'ATTRIB', tag, text, attFlags: 0, insert: pt(0, 0), height: 3, rotation: 0, style: 'Standard', halign: 0, valign: 0, widthFactor: 1, oblique: 0, generation: 0 })) });
  for (const name of ['문', '창', '도곽']) doc.blocks.set(name, { name, handle: `B${name}`, recordHandle: `R${name}`, basePoint: pt(0, 0), flags: 0, entities: [full({ type: 'LINE', start: pt(0, 0), end: pt(900, 0) })] } as never);
  for (let i = 0; i < n; i++) add(MODEL_SPACE, put('문', i * 2000, { TYPE: i ? '일반문' : '방화문' }));
  add(MODEL_SPACE, put('창', 0));
  add(PAPER_SPACE, put('도곽', 0, { DWG_NO: no, TITLE: `${no} 평면도` }));
  return doc;
}
const box = (): HTMLElement => document.querySelector('.qs')!;
const button = (name: string, within: Element = box()): HTMLButtonElement => [...within.querySelectorAll('button')].find((b) => b.textContent === name)!;
const rows = (): string[] => [...box().querySelectorAll('.qs-table tr')].map((r) => [...r.children].map((c) => c.textContent).join(' | '));
const flip = (label: string): void => {
  const input = [...box().querySelectorAll('label')].find((l) => l.textContent!.startsWith(label))!.querySelector('input')!;
  input.checked = !input.checked;
  input.dispatchEvent(new Event('change'));
};
const pick = (label: string, value: string): void => {
  const s = [...box().querySelectorAll('label')].find((l) => l.firstElementChild!.textContent === label)!.querySelector('select')!;
  s.value = value;
  s.dispatchEvent(new Event('change'));
};
const put = (names: string[]): void => {
  const input = box().querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { configurable: true, value: names.map((n, i) => Object.assign(new File(['1'], n), { arrayBuffer: async () => new Uint8Array([i]).buffer })) });
  input.dispatchEvent(new Event('change'));
};
afterEach(() => document.body.replaceChildren());

describe('여러 도면 수량 창(794차)', () => {
  it('세고, 규칙을 바꾸면 다시 읽지 않고 따르고, 칸을 누르면 그 도면에서 고르고, 도면에 넣은 표는 새 이름으로 저장한다', async () => {
    docs.set('1층.dwg', drawing(3, 'A-102'));
    docs.set('2층.dwg', drawing(2, 'A-101'));
    const state = (name: string) => {
      const doc = docs.get(name) as CadDocument;
      return { name, saveName: name, space: PAPER_SPACE, doc };
    };
    const tabs: ReturnType<typeof state>[] = [];
    const app = {
      docs: tabs, active: null as ReturnType<typeof state> | null, viewOnly: false, cmd: { print: vi.fn() }, view: { zoomRect: vi.fn() }, setSelection: vi.fn(),
      openFile: vi.fn(async (name: string) => {
        tabs.push((app.active = state(name)));
        return app.active;
      }),
      activate: vi.fn(), setSpace: vi.fn(async (s: string) => void (app.active!.space = s)), run: vi.fn(async (name: string, arg: string) => qtySet(app as never, ctx as never, name === 'QTYSET' ? 'qty' : 'list', arg)),
    };
    const ctx = { print: vi.fn() };
    await qtySet(app as never, ctx as never, 'qty');
    expect([button('도면 읽기').disabled, button('CSV로 저장').disabled, box().querySelector<HTMLElement>('.qs-scroll')!.hidden]).toEqual([true, true, true]);
    put(['1층.dwg', '2층.dwg', '깨짐.dwg', '메모.txt']);
    await vi.waitFor(() => expect(box().querySelector('[role=status]')!.textContent).toBe('도면 3개를 넣었습니다. 도면이 아닌 파일 1개는 뺐습니다.'));
    button('도면 읽기').click();
    await vi.waitFor(() => expect(box().querySelector('[role=status]')!.textContent).toBe('도면 2개를 읽었습니다. · 못 읽음 1'));
    expect(rows()).toEqual(['이름 | 1층 | 2층 | 합계', '블록 | ', '문 | 3 | 2 | 5', '창 | 1 | 1 | 2']);
    expect([...box().querySelectorAll('.qs-notes li')].map((l) => l.textContent)).toEqual(['넣지 않은 것 — 배치에 그린 것: 블록 2', '읽지 못해 세지 않은 도면: 깨짐.dwg']);
    expect(box().querySelector('[data-state=failed] .bt-state')!.textContent).toBe('암호가 걸린 DWG 파일은 열 수 없습니다.');
    flip('TYPE');
    flip('도면층의 길이');
    expect(rows()).toEqual(['이름 | 1층mm | 2층mm | 합계', '블록 | ', '문 · TYPE=방화문 | 1 | 1 | 2', '문 · TYPE=일반문 | 2 | 1 | 3', '창 | 1 | 1 | 2', '도면층의 길이 (m) | ', '0 | 3.60 | 2.70 | 6.30']);
    // 배율은 0보다 큰 수만
    const scale = box().querySelector<HTMLInputElement>('[aria-label=배율]')!;
    for (const [v, want] of [['0', '3.60'], ['10', '36.00']] as const) {
      scale.value = v;
      scale.dispatchEvent(new Event('change'));
      expect(rows().at(-1)).toContain(want);
    }
    expect(rows()[0]).toBe('이름 | 1층mm ×10 | 2층mm | 합계');

    // 칸을 누르면 모형으로 가서 일반문 둘을 고른다
    button('2').click();
    await vi.waitFor(() => expect(app.cmd.print).toHaveBeenCalled());
    // 도면의 이름은 글의 방향을 가르는 표시로 감싼다
    expect(app.cmd.print.mock.lastCall![0].replace(/[\u2068\u2069]/g, '')).toBe('블록 문 · TYPE=일반문 · 객체 2개를 골랐습니다.');
    const doors = (docs.get('1층.dwg') as CadDocument).blocks.get(MODEL_SPACE)!.entities.slice(1, 3).map((e) => e.handle);
    expect([app.setSelection.mock.calls, app.setSpace.mock.calls, document.querySelector('.qs')]).toEqual([[[doors]], [[MODEL_SPACE]], null]);

    // 닫았다 열어도 결과가 남는다. 목록표는 번호의 차례다
    await qtySet(app as never, ctx as never, 'list');
    expect(rows()).toEqual(['도면 번호 | 도면 이름 | 파일', 'A-101 | A-101 평면도 | 2층.dwg · Layout1', 'A-102 | A-102 평면도 | 1층.dwg · Layout1']);
    // 옆으로 굴려 둔 채 표를 바꾸면 처음 자리로 돌아간다
    const scroll = Object.assign(box().querySelector('.qs-scroll')!, { scrollTo: vi.fn() });
    pick('표', 'qty');
    pick('표', 'list');
    expect(scroll.scrollTo.mock.calls).toEqual([[{ left: 0, top: 0 }], [{ left: 0, top: 0 }]]);
    pick('표를 넣을 도면', '2');
    button('도면에 표로 넣기…').click();
    await vi.waitFor(() => expect(laid.saved).toEqual(['2층_도면목록.dwg']));
    expect(laid.texts).toEqual([['도면 목록표', ''], ['도면 번호', '도면 이름'], ['A-101', 'A-101 평면도'], ['A-102', 'A-102 평면도']]);
    // 표를 넣을 때는 새로 연다: 고치던 탭에 넣지 않는다
    expect([app.openFile.mock.calls.map((c) => c[0]), app.active!.space]).toEqual([['1층.dwg', '2층.dwg'], tableKey(PAPER_SPACE)]);
  });
});
