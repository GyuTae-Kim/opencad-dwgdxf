// @vitest-environment jsdom
/**
 * 784차: 도면층 물량표가 일부만 겹친 선을 알리고 골라 주는 것과, 표를 도면에 넣고 도면이 바뀐 뒤 맞추는 것. 앱은 화면 · 엔진만 가짜다. 값은 그린 치수에서 손으로 셈한 것이다(밀리미터)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, TableEntity } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { lateThings } from '../../src/app/drawnlate';
import { quantitiesOf } from '../../src/app/layerqty';
import * as qty from '../../src/edit/overlaps';
import { readTable } from '../../src/edit/table/read';
import { type Home, bytesOf, define, edit, insert, line, open, press, put, run, word } from './roomplan';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

const layer = (d: CadDocument, name: string): void => void d.layers.set(tableKey(name), { ...d.layers.get('0')!, name, handle: `L${name}` });
/** 배관: 0 ~ 5 m와 4 ~ 7 m의 선(1 m가 겹침), 밸브 안의 0.5 m는 6.8 ~ 7.3 m라 0.2 m가 겹침. 벽: 3 m의 선 둘이 꼭 같은 자리 */
const draw = (d: CadDocument): void => {
  layer(d, '배관');
  layer(d, '벽');
  define(d, '밸브', [line(0, 0, 500, 0)]);
  put(d, MODEL_SPACE, line(0, 0, 5000, 0, '배관'), line(7000, 0, 4000, 0, '배관'), { ...insert('밸브', 6800, 0), layer: '배관' }, line(0, 9000, 3000, 9000, '벽'), line(0, 9000, 3000, 9000, '벽'), word('평면도', 0, 20000, 300));
};
let h: Home;
beforeEach(async () => {
  h = await open(draw);
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const panel = (): HTMLElement => document.querySelector('.lq-panel')!;
const button = (label: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => label === (b.textContent || b.getAttribute('aria-label')))!;
const model = (): Entity[] => h.doc.blocks.get(MODEL_SPACE)!.entities;
const chosen = (): number[] => [...h.st.selection].map((x) => model().findIndex((e) => e.handle === x)).sort();
const counted = (): Promise<void> => quantitiesOf(h.app).fresh(quantitiesOf(h.app).current!);

describe('일부만 겹친 선', () => {
  it('곳과 길이를 판과 명령행이 말하고, 겹친 선과 그것을 담은 참조를 모두 고른다. 꼭 같은 것은 따로 고른다', async () => {
    const out = await run(h, 'LAYERQTY');
    expect(panel().querySelector('.lq-twin')!.textContent).toBe('두 번 든 것: 겹친 선 1개(3.00 m) · 일부만 겹친 선 2곳(1.20 m) 겹친 것 고르기 일부만 겹친 것 고르기');
    expect([...panel().querySelectorAll('.why')].map((e) => e.textContent)).toEqual(['일부만 겹친 선 2곳(1.20 m)', '겹친 선 1개(3.00 m)']);
    expect(out.filter((t) => /두 번 들었습니다/.test(t))).toEqual(['같은 자리에 두 번 그린 것이 있어 값에 두 번 들었습니다. 겹친 선 1개(3.00 m)', '한 줄 위에서 일부만 겹친 선이 있어 겹친 길이가 두 번 들었습니다. 일부만 겹친 선 2곳(1.20 m)']);
    button('일부만 겹친 것 고르기').click();
    const parts = chosen();
    button('겹친 것 고르기').click();
    expect([parts, chosen()]).toEqual([[0, 1, 2], [4]]);
    // 값에서 빼지 않는다
    expect(panel().querySelector('tbody td b')!.textContent).toBe('8.50 m');
  });
  it('CSV의 비고에도 적고, 겹친 것이 없어지면 줄이 사라진다', async () => {
    await run(h, 'LAYERQTY', 'C');
    const rows = new TextDecoder().decode((await bytesOf(h.files[0]!.blob)).slice(3)).split('\r\n');
    expect(rows.filter((r) => r.includes('일부만 겹친 선 2곳(1.20 m)')).map((r) => r.split(',').slice(0, 2).join())).toEqual(['도면층,배관', '합계,']);
    await edit(h, [{ kind: 'remove', block: MODEL_SPACE, entity: model()[1]!, index: 1 }]);
    await counted();
    expect(panel().querySelector('.lq-twin')!.textContent).toBe('두 번 든 것: 겹친 선 1개(3.00 m) 겹친 것 고르기');
  });
  it('메모리가 모자라 찾지 못했으면 그렇다고 하고 나머지는 센다', async () => {
    vi.spyOn(qty.Overlaps.prototype, 'add').mockImplementation(() => {
      throw new RangeError('Array buffer allocation failed');
    });
    const out = await run(h, 'LAYERQTY');
    expect([out.at(-1), panel().querySelector('.lq-twin')!.textContent!.includes('일부만'), panel().querySelector('tbody td b')!.textContent]).toEqual(['메모리가 모자라 일부만 겹친 선은 찾지 못했습니다.', false, '8.50 m']);
  });
});

describe('도면에 넣는 표', () => {
  const cells = (e: Entity): string[] => {
    const { data } = readTable(e as TableEntity, h.doc)!;
    return Array.from({ length: data.rows }, (_, r) => data.cells.slice(r * data.cols, (r + 1) * data.cols).map((c) => c.text).join('|'));
  };
  const placed = (): Entity => model().find((e) => e.type === 'ACAD_TABLE')!;
  const insertAt = async (x: number, y: number): Promise<string[]> => {
    button('표 넣기').click();
    await vi.waitFor(() => expect(h.app.pendingInput).toBeTruthy());
    const out = await press(h, { x, y });
    await vi.waitFor(() => expect(h.app.busyCommand).toBeFalsy());
    return out;
  };
  const FIRST = ['도면층 물량표||||', '도면층|길이 (m)|면적 (m²)|블록|비고', '배관|8.50||1|블록 안 0.50 m / 일부만 겹친 선 2곳(1.20 m)', '벽|6.00|||겹친 선 1개(3.00 m)', '합계|14.50||1|블록 안 0.50 m / 겹친 선 1개(3.00 m) / 일부만 겹친 선 2곳(1.20 m)'];

  it('판에 보이는 값을 도면의 글자 크기로 넣고, 한 번에 되돌린다', async () => {
    await run(h, 'LAYERQTY');
    expect((await insertAt(30000, 0)).at(-1)).toBe('도면층 2개의 물량표를 넣었습니다.');
    const e = placed() as TableEntity;
    expect(cells(e)).toEqual(FIRST);
    expect([e.insert.x, e.insert.y, readTable(e, h.doc)!.data.cells[5]!.height]).toEqual([30000, 0, 300]);
    h.st.session.undo();
    expect(placed()).toBeUndefined();
  });
  it('고른 객체만 센 표에서 눌러도 범위를 바꾸지 않고, 적을 것이 없으면 비고의 열이 없다', async () => {
    h.app.setSelection([model()[0]!.handle]);
    await run(h, 'LAYERQTY');
    h.app.setSelection([model()[3]!.handle]);
    await insertAt(30000, 0);
    expect(cells(placed())).toEqual(['도면층 물량표|||', '도면층|길이 (m)|면적 (m²)|블록', '배관|5.00||', '합계|5.00||']);
  });
  it('도면이 바뀌면 넣은 표가 다르다고 알리고, 눌러서 맞춘다', async () => {
    await run(h, 'LAYERQTY');
    await insertAt(30000, 0);
    await counted();
    const late = [...panel().querySelectorAll<HTMLElement>('.lq-twin')].at(-1)!;
    const was = late.hidden;
    const said = async (): Promise<string[]> => (await lateThings(h.app, h.st)).map((t) => t.text);
    const none = await said();
    await edit(h, [{ kind: 'remove', block: MODEL_SPACE, entity: model()[4]!, index: 4 }]);
    // 인쇄하기 전에도 말한다(804차)
    expect([none, await said()]).toEqual([[], ['도면과 다른 도면층 물량표']]);
    await counted();
    expect([was, late.hidden]).toEqual([true, false]);
    button('지금 목록에 맞추기').click();
    await vi.waitFor(() => expect(cells(placed())[3]).toBe('벽|3.00|||'));
    await counted();
    expect([late.hidden, cells(placed()).at(-1)]).toEqual([true, '합계|11.50||1|블록 안 0.50 m / 일부만 겹친 선 2곳(1.20 m)']);
  });
  it('명령으로 T를 주면 세고 나서 자리를 묻고, 묻는 동안 바뀐 도면의 값으로 넣는다', async () => {
    void h.app.run('LAYERQTY', 'T');
    await vi.waitFor(() => expect(h.app.pendingInput).toBeTruthy());
    await edit(h, [{ kind: 'add', block: MODEL_SPACE, entity: line(0, 500, 1000, 500, '벽') }]);
    await press(h, { x: 0, y: -9000 });
    await vi.waitFor(() => expect(placed()).toBeTruthy());
    expect(cells(placed())[3]).toBe('벽|7.00|||겹친 선 1개(3.00 m)');
  });
});
