// @vitest-environment jsdom
/**
 * 783차: 도면층 물량표의 판 — 범위(지금 공간 · 고른 것 · 화면 · 배치의 종이), 단위, 줄을 눌러 고르기, 도면이 바뀐 뒤, 외부 참조, CSV, 키보드.
 * 앱은 화면 · 엔진만 가짜다. 값은 그린 치수에서 손으로 셈한 것이다(밀리미터)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, tableKey } from '../../src/core/model';
import { quantitiesOf } from '../../src/app/layerqty';
import { packBulge } from '../../src/core/lwpoly';
import { setXclipOps } from '../../src/edit/xclip';
import { type Home, bytesOf, define, edit, insert, line, link, newDoc, open, put, run, word, xrefBlock } from './roomplan';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

const layer = (d: CadDocument, name: string, more: object = {}): void => void d.layers.set(tableKey(name), { ...d.layers.get('0')!, name, handle: `L${name}`, ...more });
const hatch = (x: number, y: number, w: number, h: number, on: string): Entity => {
  const verts = packBulge([[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map(([a, b]) => ({ x: a!, y: b!, bulge: 0 })));
  return { ...(line(0, 0, 1, 1, on) as object), type: 'HATCH', patternName: 'SOLID', solid: true, associative: false, hatchStyle: 0, patternType: 1, patternAngle: 0, patternScale: 1, patternDouble: false, elevation: 0, patternLines: [], pixelSize: 0, seedPoints: [], paths: [{ flags: 3, polyline: { closed: true, hasBulge: false, verts } }] } as unknown as Entity;
};
/** 배관 5 m와 2 m(빨강) · 밸브 둘(안에 0.5 m) · 벽 해치 6 m² · 꺼진 도면층의 선 하나 · 글자 하나, 종이에 10 */
const draw = (d: CadDocument): void => {
  layer(d, '배관', { color: { aci: 5 } });
  layer(d, '벽', { color: { aci: 3 } });
  layer(d, '가구', { off: true });
  define(d, '밸브', [line(0, 0, 500, 0)]);
  put(d, MODEL_SPACE, line(0, 0, 5000, 0, '배관'), { ...line(0, 9000, 2000, 9000, '배관'), color: { aci: 1 } }, { ...insert('밸브', 100, 100), layer: '배관' }, { ...insert('밸브', 20000, 100), layer: '배관' }, hatch(0, 0, 3000, 2000, '벽'), line(0, 0, 9, 9, '가구'), word('글', 0, 0));
  put(d, PAPER_SPACE, line(0, 0, 10, 0, '벽'));
};
let h: Home;
beforeEach(async () => {
  h = await open(draw);
});
afterEach(() => document.body.replaceChildren());

const panel = (): HTMLElement => document.querySelector('.lq-panel')!;
/** 표의 줄들: 이름 | 길이 | 면적 | 블록 */
const table = (): string[] => [...panel().querySelectorAll('tbody tr')].map((r) => [r.querySelector('.pick')!, ...r.querySelectorAll('td')].map((c) => (c.querySelector('b') ?? c).textContent).join('|'));
const pick = (i: number): HTMLButtonElement => panel().querySelectorAll<HTMLButtonElement>('.pick')[i]!;
const button = (label: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => label === (b.textContent || b.getAttribute('aria-label')))!;
const choose = (i: number, value: string): void => {
  const s = panel().querySelectorAll('select')[i]!;
  s.value = value;
  s.dispatchEvent(new Event('change'));
};
const counted = (): Promise<void> => quantitiesOf(h.app).fresh(quantitiesOf(h.app).current!);
const chosen = (): string[] => [...h.st.selection].map((x) => h.doc.entityIndex.get(x)!).map((e) => `${e.type} ${e.layer}`);
const key = (k: string): boolean => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const FULL = ['배관|8.00 m||2개', '벽||6.00 m²|'];

describe('표', () => {
  it('도면층마다 선 길이 · 해치 면적 · 블록 개수가 한 줄이고, 뺀 것을 명령행과 판이 함께 말한다', async () => {
    const out = await run(h, 'LAYERQTY');
    expect(table()).toEqual(FULL);
    expect(out.slice(-3)).toEqual(['도면층 2개: 선 4개 8.00 m, 해치 1개 6.00 m², 블록 2개', '꺼지거나 동결된 도면층 1개의 객체 1개를 뺐습니다. 가구', '길이나 넓이를 세지 않는 객체 1개를 뺐습니다. 문자 1']);
    expect([panel().querySelector('.lq-sum')!.textContent, panel().querySelector('summary')!.textContent, panel().querySelectorAll('.lq-notes li').length]).toEqual(['합계 8.00 m · 6.00 m² · 블록 2개', '뺀 것 2가지와 셈한 법', 4]);
    expect([...panel().querySelectorAll('tbody tr:first-child .sub')].map((e) => e.textContent)).toEqual(['선 4개 · 블록 안 1.00 m', '8000 mm']);
  });
  it('펴면 색 · 선종류와 블록 이름마다의 줄이 나오고, 줄을 누르면 그 객체들이 골라진다', async () => {
    await run(h, 'LAYERQTY');
    panel().querySelector<HTMLButtonElement>('.lq-open')!.click();
    expect(table()).toEqual([FULL[0], '파란색 (5) · Continuous|6.00 m||', '빨간색 (1) · Continuous|2.00 m||', '밸브|||2개', FULL[1]]);
    const got: string[][] = [];
    for (const i of [0, 2, 3, 4]) {
      pick(i).click();
      got.push(chosen());
    }
    expect(got).toEqual([['LINE 배관', 'INSERT 배관', 'INSERT 배관', 'LINE 배관'], ['LINE 배관'], ['INSERT 배관', 'INSERT 배관'], ['HATCH 벽']]);
    expect([...panel().querySelectorAll('tbody tr')].map((r) => r.classList.contains('on'))).toEqual([false, false, false, false, true]);
    // 다시 접으면 딸린 줄만 없어진다
    panel().querySelector<HTMLButtonElement>('.lq-open')!.click();
    expect(table()).toEqual(FULL);
  });
  it('명령이 도는 동안에는 고른 것을 바꾸지 않는다', async () => {
    await run(h, 'LAYERQTY');
    void h.app.run('DIST');
    await vi.waitFor(() => expect(h.app.busyCommand).toBe('DIST'));
    pick(0).click();
    expect([chosen(), h.app.busyCommand]).toEqual([[], 'DIST']);
    h.app.cancel();
  });
  it('두 번 그린 것을 알리고, 뒤에 그린 것만 고른다', async () => {
    await edit(h, [{ kind: 'add', block: MODEL_SPACE, entity: line(5000, 0, 0, 0, '배관') }]);
    const out = await run(h, 'LAYERQTY');
    expect(out.find((t) => t.startsWith('같은 자리에'))).toBe('같은 자리에 두 번 그린 것이 있어 값에 두 번 들었습니다. 겹친 선 1개(5.00 m)');
    expect(panel().querySelector('.lq-twin')!.textContent).toContain('겹친 선 1개(5.00 m)');
    button('겹친 것 고르기').click();
    expect([...h.st.selection]).toEqual([h.doc.blocks.get(MODEL_SPACE)!.entities.at(-1)!.handle]);
  });
});

it('자르기한 참조는 온 값으로 세고, 몇 개가 그런지 말한다', async () => {
  const e = h.doc.blocks.get(MODEL_SPACE)!.entities.find((x) => x.type === 'INSERT') as InsertEntity;
  await edit(h, setXclipOps(h.doc, e, MODEL_SPACE, [{ x: 0, y: 0 }, { x: 200, y: 200 }], () => h.st.session.newHandle()));
  await run(h, 'LAYERQTY');
  expect([table(), panel().querySelector('.lq-notes')!.textContent!.includes('자르기한 참조 1개는 잘려 나간 부분까지 셌습니다.')]).toEqual([FULL, true]);
});

describe('범위와 단위', () => {
  it('고른 객체가 있으면 그것만 세고, 지금 공간 · 화면으로 바꾼다. 화면에 걸친 것은 온 값으로 세고 그렇다고 한다', async () => {
    h.app.setSelection([h.doc.blocks.get(MODEL_SPACE)!.entities[0]!.handle]);
    await run(h, 'LAYERQTY');
    const got = [table()];
    h.app.clearSelection();
    choose(0, 'space');
    await counted();
    got.push(table());
    h.view.visibleWorld = () => [-100, -100, 1000, 1000];
    choose(0, 'view');
    await counted();
    got.push(table());
    expect(got).toEqual([['배관|5.00 m||'], FULL, ['배관|5.50 m||1개', '벽||6.00 m²|']]);
    expect(panel().querySelector('.lq-notes')!.textContent).toContain('화면 밖으로 나간 객체 2개는 온 값으로 셌습니다.');
    // 고른 것이 없으면 범위가 그대로다
    choose(0, 'select');
    expect([panel().querySelectorAll('select')[0]!.value, table().length]).toEqual(['view', 2]);
  });
  it('배치 탭에서는 모형의 길이로 세고, 종이에 그린 것은 따로 고른다', async () => {
    await h.app.setSpace(PAPER_SPACE);
    await run(h, 'LAYERQTY');
    const got = [table()];
    choose(0, 'space');
    await counted();
    got.push(table());
    expect(got).toEqual([FULL, ['벽|10||']]);
    expect(panel().querySelector('.lq-notes')!.textContent).toContain('종이에 그린 길이입니다.');
  });
  it('단위를 고르면 값만 바뀌고 다시 세지 않는다', async () => {
    await run(h, 'LAYERQTY');
    const { sums } = quantitiesOf(h.app).current!;
    choose(1, '6');
    expect([table()[0], quantitiesOf(h.app).current!.sums === sums]).toEqual(['배관|8000.00 m||2개', true]);
  });
});

describe('도면이 바뀐 뒤', () => {
  it('고치거나 되돌리거나 도면층을 켜거나 객체를 숨기면 다시 센다', async () => {
    await run(h, 'LAYERQTY');
    const first = h.doc.blocks.get(MODEL_SPACE)!.entities[0]!;
    const got: string[][] = [];
    const see = async (act: () => unknown): Promise<void> => {
      await act();
      await counted();
      got.push(table());
    };
    await see(() => edit(h, [{ kind: 'remove', block: MODEL_SPACE, entity: first, index: 0 }]));
    await see(() => h.st.session.undo());
    await see(() => h.st.session.commit({ label: 'T', ops: [{ kind: 'layer', key: '가구', before: h.doc.layers.get('가구')!, after: { ...h.doc.layers.get('가구')!, off: false } }] }));
    await see(() => h.app.setHiddenObjects(h.st, [first.handle]));
    expect(got).toEqual([['배관|3.00 m||2개', FULL[1]], FULL, ['가구|0.0127 m||', ...FULL], ['가구|0.0127 m||', '배관|3.00 m||2개', FULL[1]]]);
    expect(panel().querySelector('.lq-notes')!.textContent).toContain('숨긴 객체 1개를 뺐습니다.');
  });
  it('오래 걸리는 도면에서는 저절로 세지 않고 묵은 값이라고 하며, 단추로 다시 센다', async () => {
    await run(h, 'LAYERQTY');
    quantitiesOf(h.app).current!.ms = 5000;
    await edit(h, [{ kind: 'remove', block: MODEL_SPACE, entity: h.doc.blocks.get(MODEL_SPACE)!.entities[0]!, index: 0 }]);
    const old = panel().querySelector<HTMLElement>('.lq-old')!;
    const got = [[old.hidden, table()[0]]];
    button('다시 세기').click();
    await counted();
    got.push([old.hidden, table()[0]]);
    expect(got).toEqual([[false, FULL[0]], [true, '배관|3.00 m||2개']]);
  });
  it('세는 사이 도면이 바뀌면 처음부터 다시 센다', async () => {
    const all = quantitiesOf(h.app);
    const t = all.tally(h.st);
    all.setScope(t, 'space');
    all.panel.show(t);
    // 셀 때마다 쉬는 것처럼: 첫 조각이 끝나기 전에 고친다
    const now = vi.spyOn(performance, 'now');
    let clock = 0;
    now.mockImplementation(() => (clock += 100));
    put(h.doc, MODEL_SPACE, ...Array.from({ length: 200 }, (_, i) => line(0, 20000 + i, 1000, 20000 + i, '벽')));
    const job = all.fresh(t);
    h.st.gen++;
    put(h.doc, MODEL_SPACE, line(0, 50000, 7000, 50000, '벽'));
    await job;
    now.mockRestore();
    expect([table()[1], all.stale(t)]).toEqual(['벽|207.00 m|6.00 m²|', false]);
  });
});

describe('외부 참조', () => {
  it('이은 참조의 객체는 「참조|도면층」으로, 도면층 0은 참조가 놓인 도면층으로 센다. 잇기 전에는 세지 못했다고 한다', async () => {
    document.body.replaceChildren();
    const x = newDoc((d) => {
      layer(d, 'pipe', { color: { aci: 2 } });
      define(d, 'V', [line(0, 0, 100, 0)]);
      put(d, MODEL_SPACE, line(0, 0, 3000, 0, 'pipe'), line(0, 500, 1000, 500), { ...insert('V', 0, 900), layer: 'pipe' });
    });
    h = await open((d) => {
      draw(d);
      xrefBlock(d);
      put(d, MODEL_SPACE, { ...insert('P', 0, 30000, { scale: { x: 2, y: 2, z: 2 }, rotation: 1 }), layer: '벽' });
    }, { x, later: true });
    const out = await run(h, 'LAYERQTY');
    const got = [table()];
    await link(h);
    await run(h, 'LAYERQTY');
    got.push(table());
    expect(out.at(-1)).toBe('잇지 않은 외부 참조 1개는 세지 못했습니다. P');
    expect(got).toEqual([FULL, [FULL[0], '벽|2.00 m|6.00 m²|', 'P|pipe|6.20 m||1개']]);
  });
});

describe('CSV와 키보드', () => {
  it('CSV에는 도면층 · 색과 선종류 · 블록의 줄이 갈래와 함께, 끝 줄에 합계와 뺀 것이 적힌다', async () => {
    await run(h, 'LAYERQTY', 'C');
    const { name, blob } = h.files[0]!;
    const rows = new TextDecoder().decode((await bytesOf(blob)).slice(3)).trim().split('\r\n').map((l) => l.split(','));
    expect(name).toMatch(/_도면층물량표\.csv$/);
    expect(rows[0]!.slice(0, 12)).toEqual(['구분', '도면층', '색상', '선종류', '블록', '선 개수', '선 길이 (mm)', '선 길이 (m)', '해치 개수', '해치 면적 (mm²)', '해치 면적 (m²)', '블록 개수']);
    expect(rows.slice(1, 7).map((r) => r.slice(0, 12).join('|'))).toEqual(['도면층|배관||||4|8000|8|0|0|0|2', '색 · 선종류|배관|파란색 (5)|Continuous||3|6000|6|0|0|0|', '색 · 선종류|배관|빨간색 (1)|Continuous||1|2000|2|0|0|0|', '블록|배관|||밸브|||||||2', '도면층|벽||||0|0|0|1|6000000|6|0', '색 · 선종류|벽|초록색 (3)|Continuous||0|0|0|1|6000000|6|']);
    expect(rows.at(-1)!.join(',')).toContain('꺼지거나 동결된 도면층 1개의 객체 1개를 뺐습니다. 가구');
  });
  it('화살표로 줄을 오가고 펴고 접으며, Esc는 판을 닫는다', async () => {
    await run(h, 'LAYERQTY');
    pick(0).focus();
    const at = (): string => document.activeElement!.textContent!;
    const seen = [at()];
    for (const k of ['ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowDown']) {
      key(k);
      seen.push(at());
    }
    expect(seen).toEqual(['배관', '배관', '파란색 (5) · Continuous', '배관', '배관', '벽', '벽']);
    key('Escape');
    expect(panel().hidden).toBe(true);
  });
});
