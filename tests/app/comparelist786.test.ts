// @vitest-environment jsdom
/**
 * 786차: 바뀐 것 목록을 외부 참조 비교(XCOMPARE)에서도 열고, 도면에 표와 번호로 남긴다. 앱은 화면 · 엔진만 가짜다. 값은 그린 치수에서 손으로 셈한 것이다(밀리미터)
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, InsertEntity, LwPolylineEntity, TableEntity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { activeCompare, closeCompare, registerCompareCommands } from '../../src/app/compare';
import { DocState } from '../../src/app/docstate';
import { bindCommitHooks } from '../../src/app/hooks';
import { linkXrefFiles } from '../../src/app/refs';
import { CompareNumbers } from '../../src/app/comparenumbers';
import { activeXCompare, closeXCompare, registerXCompareCommands } from '../../src/app/xcompare';
import type { Callout } from '../../src/edit/compare/callouts';
import { MARK_APP } from '../../src/edit/compare/marks';
import { EditSession } from '../../src/edit/session';
import { readTable } from '../../src/edit/table/read';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type Home, bytesOf, define, insert, line, newDoc, open, press, put, renderer, run, word, xrefBlock } from './roomplan';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
HTMLCanvasElement.prototype.getContext = (() => null) as never;

/** 앞 도면과 뒤 도면(now): 벽과 문이 함께 1200 올라가고, 이름이 바뀌고, 작은 선 하나가 없어지고 하나가 생겼다. 핸들은 두 도면이 함께 쓴다 */
const plan = (now: boolean) => (d: CadDocument): void => {
  // 나중에 저장한 쪽이 뒤 도면이다
  d.header.set('$TDUUPDATE', now ? 2461001 : 2461000);
  const by = now ? 1200 : 0;
  define(d, 'DOOR', [line(0, 0, 900, 0)]);
  const list: [string, Entity][] = [
    ['5001', line(0, by, 3000, by)],
    ['5002', insert('DOOR', 500, by)],
    ['5003', word(now ? '서재' : '안방', 100, 9000, 300)],
    ['5004', line(0, 16000, 900, 16000)],
    // 바뀌지 않은 선: 이름의 오른쪽 위를 지난다(788차)
    ['5007', line(600, 9700, 2600, 9700)],
    now ? ['5006', line(20000, 0, 20000, 777)] : ['5005', line(12000, 0, 12500, 40)],
  ];
  put(d, MODEL_SPACE, ...list.map(([handle, e]) => Object.assign(e, { handle })));
};
const WHOLE = ['글이 바뀜 문자 | 글 안방 → 서재', '2개가 함께 옮겨짐 선 1 · 블록 참조 1 | ↑ 1200 (Y 1200)', '새로 생김 선 | 도면층 0', '지워짐 선 | 도면층 0'];

const sceneOf = (doc: CadDocument) => {
  const s = buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) });
  return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 };
};

let h: Home;
afterEach(() => {
  closeCompare();
  closeXCompare();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  localStorage.clear();
});
const panel = (): HTMLElement => document.querySelector('.cl-panel')!;
const button = (label: string): HTMLButtonElement => [...document.querySelectorAll<HTMLButtonElement>('.cl-panel button, .cmp-bar button')].find((b) => label === (b.textContent || b.getAttribute('aria-label')))!;
const rows = (): string[] => [...panel().querySelectorAll('.cl-row')].map((r) => [...r.querySelectorAll('p>span')].map((s) => s.textContent).join(' | '));
const numbers = (): string[] => [...panel().querySelectorAll('.cl-no')].map((r) => r.textContent!);
const late = (): string => (panel().querySelector<HTMLElement>('.cl-late')!.hidden ? '' : panel().querySelector('.cl-late span')!.textContent!);
const model = (): Entity[] => h.doc.blocks.get(MODEL_SPACE)!.entities;
const tables = (): string[][] => model().filter((e) => e.type === 'ACAD_TABLE').map((e) => cells(e as TableEntity));
const cells = (e: TableEntity): string[] => {
  const { data } = readTable(e, h.doc)!;
  return Array.from({ length: data.rows }, (_, r) => data.cells.slice(r * data.cols, (r + 1) * data.cols).map((c) => c.text).join('|'));
};
const tags = (): InsertEntity[] => model().filter((e): e is InsertEntity => e.type === 'INSERT' && e.block === '비교-번호');
const clouds = (): Entity[] => model().filter((e) => e.type === 'LWPOLYLINE' && !!e.xdata?.some((x) => x.app === MARK_APP));
const idle = (): Promise<void> => vi.waitFor(() => expect(h.app.busyCommand).toBeFalsy());
const insertAt = async (x: number, y: number): Promise<string[]> => {
  button('표 넣기').click();
  await vi.waitFor(() => expect(h.app.pendingInput).toBeTruthy());
  const from = h.out().length;
  await press(h, { x, y });
  await idle();
  return h.out().slice(from);
};
const click = async (label: string): Promise<void> => {
  button(label).click();
  await idle();
};
const PUT = '바뀐 자리에 번호와 구름 넣기';
/** 화면에 띄운 번호의 글(788차). 도면의 1000이 k픽셀이다 */
/** 번호를 놓는 데 걸린 시간은 시험이 정한다: 시계를 볼 때마다 step만큼 간다. 진짜 시계로는 느린 기계에서 번호가 감춰진다 */
const clock = { now: 0, step: 0 };
type P = { x: number; y: number };
/** 마지막으로 그린 번호들의 가운데(화면) */
const spots = new Map<string, P>();
const onScreen = (k = 20, at = { x: 0, y: 0 }, { cursor = null, y0 = 0, y1 = 800 }: { cursor?: P | null; y0?: number; y1?: number } = {}): string[] => {
  const said: string[] = [];
  spots.clear();
  const g = new Proxy({ measureText: (t: string) => ({ width: t.length * 6 }), fillText: (t: string, x: number, y: number) => void (said.push(t), spots.set(t, { x, y })) } as Record<string, unknown>, { get: (o, key) => o[key as string] ?? (() => {}), set: () => true });
  const view = h.app.view;
  const half = { x: (600 / k) * 1000, y: (400 / k) * 1000 };
  vi.spyOn(view, 'visibleWorld').mockReturnValue([at.x - half.x, at.y - half.y, at.x + half.x, at.y + half.y]);
  vi.spyOn(view, 'pixelSize').mockReturnValue(1000 / k);
  const time = vi.spyOn(performance, 'now').mockImplementation(() => (clock.now += clock.step));
  view.overlay.changes?.({ g: g as unknown as CanvasRenderingContext2D, W: (x, y) => ({ x: 600 + ((x - at.x) * k) / 1000, y: 400 - ((y - at.y) * k) / 1000 }), dark: true, area: { x0: 0, y0, x1: 1200, y1 }, avoid: cursor ? [{ x0: cursor.x - 60, y0: cursor.y - 2, x1: cursor.x + 60, y1: cursor.y + 2 }] : [], covers: [], cursor });
  time.mockRestore();
  return said.sort();
};
const DROP = '바뀐 자리의 번호와 구름 지우기';

describe('786차: 도면 비교의 목록을 도면에 남긴다', () => {
  const again = async (): Promise<void> => {
    await activeCompare()!.recompare();
    await vi.waitFor(() => expect(panel().querySelector('.cl-sum')!.textContent).toBe(''));
  };
  beforeEach(async () => {
    h = await open(plan(true));
    registerCompareCommands(h.app);
    const other = newDoc(plan(false));
    const st = new DocState(2, other, 'old.dwg', 0, 0);
    st.session = new EditSession(other, () => {});
    bindCommitHooks(h.app, st);
    h.app.docs.push(st);
    await run(h, '-COMPARE', 'old.dwg');
    button('목록').click();
    await vi.waitFor(() => expect(rows().length).toBeGreaterThan(3));
    await idle();
  });

  it('표의 줄과 번호가 목록 · CSV와 같고, 넣은 표는 다음 비교에 들지 않는다. 바뀌면 알리고 한 번에 맞춘다', async () => {
    const list = rows();
    expect([[...list].sort(), numbers()]).toEqual([[...WHOLE].sort(), ['1', '2', '3', '4']]);
    expect((await insertAt(30000, 0)).at(-1)).toBe('바뀐 것 4줄의 표를 넣었습니다.');
    const about = (r: string, i: number): string => {
      const [kind] = Object.entries({ '글이 바뀜': 0, '2개가 함께 옮겨짐': 0, '새로 생김': 0, 지워짐: 0 }).find(([k]) => r.startsWith(k))!;
      const [name, sub] = r.slice(kind.length + 1).split(' | ');
      return [i + 1, kind, name, sub].join('|');
    };
    expect(tables()).toEqual([['바뀐 것 목록 (old.dwg → t.dwg)|||', '번호|바뀐 것|객체|내용', ...list.map(about)]]);
    await click('CSV 저장');
    const csv = new TextDecoder().decode((await bytesOf(h.files[0]!.blob)).slice(3)).split('\r\n').slice(1, -1).map((r) => r.split(','));
    const moved = list.findIndex((r) => r.includes('함께')) + 1;
    expect(csv.filter((r) => r[2] === '옮겨짐').map((r) => r[0])).toEqual([String(moved), String(moved)]);
    await again();
    expect([rows(), late(), panel().querySelector('.cl-notes')!.textContent!.includes('표 · 번호 · 구름 1개는 견주지 않았습니다')]).toEqual([list, '', true]);
    const e = h.doc.entityIndex.get('5003') as TextEntity;
    h.st.session.commit({ label: 'EDIT', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, text: '안방' } }] });
    await again();
    expect(late()).toBe('도면에 넣은 표가 지금 목록과 다릅니다.');
    await click('지금 목록에 맞추기');
    expect([tables()[0]!.length, tables()[0]!.some((r) => r.includes('서재')), late()]).toEqual([5, false, '']);
    h.st.session.undo();
    expect(tables()[0]!.length).toBe(6);
  });

  it('번호는 고를 때만 넣는다. 구름마다 줄의 번호가 있고, 같은 단추로 지우고, 비교를 닫았다 다시 해도 알아본다', async () => {
    expect([tags().length, clouds().length]).toEqual([0, 0]);
    await click(PUT);
    // 벽과 문은 한 구름에 들어 한 번호다. 있던 자리는 다른 구름이라 거기에도 같은 번호가 붙는다
    const moved = numbers()[rows().findIndex((r) => r.includes('함께'))]!;
    const said = (): string[] => tags().map((t) => t.attribs[0]!.text).sort();
    expect([said(), clouds().length, clouds()[0]!.layer, h.doc.layers.get('비교-구름형 리비전')!.color.aci]).toEqual([['1', '2', '3', '4', moved].sort(), 5, '비교-구름형 리비전', 30]);
    // 이름이 바뀐 줄의 번호는 그 글자 곁이다
    const no = numbers()[rows().findIndex((r) => r.startsWith('글이'))]!;
    const at = tags().find((t) => t.attribs[0]!.text === no)!.insert;
    expect([Math.abs(at.x - 400) < 1500, Math.abs(at.y - 9150) < 1500]).toEqual([true, true]);
    closeCompare();
    await run(h, '-COMPARE', 'old.dwg');
    button('목록').click();
    await vi.waitFor(() => expect(rows().length).toBe(4));
    await idle();
    expect([late(), !!button(DROP), h.out().some((t) => t.includes('구름 10개는 견주지 않았습니다'))]).toEqual(['', true, true]);
    // 비켜 놓은 번호와 지운 번호는 다르다고 하지 않는다. 바뀐 것이 달라지면 다르다고 한다
    const [t0, t1] = tags() as [InsertEntity, InsertEntity];
    h.st.session.commit({ label: 'M', ops: [{ kind: 'modify', block: MODEL_SPACE, before: t0, after: { ...t0, insert: { x: -9000, y: 0, z: 0 } } }, { kind: 'remove', block: MODEL_SPACE, entity: t1, index: model().indexOf(t1) }] });
    await again();
    const kept = late();
    put(h.doc, MODEL_SPACE, Object.assign(line(-9000, 9000, -9000, 12000), { handle: '7001' }));
    await again();
    expect([kept, late()]).toEqual(['', '도면에 넣은 번호가 지금 목록과 다릅니다.']);
    await click('지금 목록에 맞추기');
    expect([said(), late()]).toEqual([['1', '2', '3', '4', '5', numbers()[rows().findIndex((r) => r.includes('함께'))]!].sort(), '']);
    await click(DROP);
    expect([tags().length, clouds().length]).toEqual([0, 0]);
    h.st.session.undo();
    expect([tags().length, clouds().length]).toEqual([6, 6]);
  });

  it('멀리 놓은 표가 도면의 범위를 키워도 구름과 번호는 그대로다. 구성선은 기준점 곁에 적고, 다른 비교의 번호와 잠긴 도면층은 말해 준다', async () => {
    put(h.doc, MODEL_SPACE, Object.assign({ ...(line(0, 0, 1, 0) as object), type: 'XLINE', base: { x: 0, y: 4000, z: 0 }, direction: { x: 1, y: 0, z: 0 } } as unknown as Entity, { handle: '7002' }));
    await again();
    await insertAt(4e6, 0);
    const from = h.out().length;
    await click(PUT);
    expect(h.out().slice(from).at(-1)).toBe('번호 6개를 넣었습니다.');
    // 저장하고 다시 연 것처럼 표와 번호가 든 장면으로 견준다
    h.st.addScene(renderer, sceneOf(h.doc) as never, MODEL_SPACE);
    await again();
    expect([activeCompare()!.sets.length, late()]).toEqual([6, '']);
    const layer = h.doc.layers.get('비교-구름형 리비전')!;
    layer.locked = true;
    await click(DROP);
    expect([tags().length, h.out().at(-1)]).toEqual([6, '잠긴 도면층의 객체 12개는 뺐습니다.']);
    layer.locked = false;
    // 다른 도면과 견주면 앞의 번호는 그 비교의 것이 아니다
    closeCompare();
    Object.assign(h.app.docs[1]!, { name: 'older.dwg' });
    await run(h, '-COMPARE', 'older.dwg');
    button('목록').click();
    await vi.waitFor(() => expect(rows().length).toBe(5));
    await idle();
    await click(PUT);
    expect([tags().length, h.out().includes('다른 비교에서 넣은 번호 6개가 도면에 남아 있습니다.')]).toEqual([12, true]);
  });

  it('거르고 있으면 그 갈래만 넣고 제목에 적는다. 번호는 거르기 전의 것이다', async () => {
    const no = numbers()[rows().findIndex((r) => r.includes('함께'))]!;
    const pick = panel().querySelector('select')!;
    pick.value = 'move';
    pick.dispatchEvent(new Event('change'));
    await insertAt(30000, 0);
    await click(PUT);
    expect([tables(), tags().map((t) => t.attribs[0]!.text)]).toEqual([[['바뀐 것 목록 · 옮겨짐 (old.dwg → t.dwg)|||', '번호|바뀐 것|객체|내용', `${no}|2개가 함께 옮겨짐|선 1 · 블록 참조 1|↑ 1200 (Y 1200)`]], [no, no]]);
    // 판에서 거르기를 풀어도 넣은 것은 그 갈래의 것으로 본다
    pick.value = '';
    pick.dispatchEvent(new Event('change'));
    expect(late()).toBe('');
  });
});

describe('788차: 비교 화면에 띄우는 번호', () => {
  beforeEach(async () => {
    h = await open(plan(true));
    registerCompareCommands(h.app);
    const other = newDoc(plan(false));
    const st = new DocState(2, other, 'old.dwg', 0, 0);
    st.session = new EditSession(other, () => {});
    bindCommitHooks(h.app, st);
    h.app.docs.push(st);
    await run(h, '-COMPARE', 'old.dwg');
    button('목록').click();
    await vi.waitFor(() => expect(rows().length).toBeGreaterThan(3));
    await idle();
  });
  it('목록이 열린 동안 줄마다 보이고 도면은 그대로다. 거르면 그 갈래만, 도면에 번호를 넣거나 판을 닫으면 없다', async () => {
    const moved = numbers()[rows().findIndex((r) => r.includes('함께'))]!;
    const count = model().length;
    // 옮겨진 것이 있던 자리는 다른 구름이라 거기에도 붙는다
    expect([[...new Set(onScreen())], onScreen().filter((t) => t === moved).length, model().length]).toEqual([['1', '2', '3', '4'], 2, count]);
    // 빈 자리를 보면 없다
    expect(onScreen(20, { x: 900000, y: 0 })).toEqual([]);
    const pick = panel().querySelector('select')!;
    pick.value = 'move';
    pick.dispatchEvent(new Event('change'));
    expect(onScreen()).toEqual([moved, moved]);
    pick.value = '';
    pick.dispatchEvent(new Event('change'));
    button('화면에 번호 보이기').click();
    const off = onScreen();
    button('화면에 번호 보이기').click();
    expect([off, onScreen().length]).toEqual([[], 5]);
    // 탭을 바꿨다 돌아오면 덧그림이 새것이다
    h.app.view.overlay.changes = null;
    activeCompare()!.onTick!();
    expect(onScreen().length).toBe(5);
    await click(PUT);
    expect([onScreen(), button('화면에 번호 보이기').disabled]).toEqual([[], true]);
    await click(DROP);
    expect(onScreen().length).toBe(5);
    button('닫기').click();
    expect([onScreen(), h.app.view.overlay.changes]).toEqual([[], null]);
  });
  it('자리가 없어 적지 않은 번호가 몇인지 목록 위에 말하고, 한 번 나온 줄은 번호를 감출 때까지 남는다(789차)', () => {
    const aside = panel().querySelector<HTMLElement>('.cl-aside')!;
    const said = (y0?: number, y1?: number): string | null => (onScreen(20, undefined, { y0, y1 }), aside.hidden ? null : aside.textContent);
    // 옮겨진 것이 있던 자리와 지워진 선(화면의 y 400)만 드는 높이 10픽셀의 틈에는 번호(18픽셀)가 들지 않는다
    const all = [said(), said(395, 405), said()];
    button('화면에 번호 보이기').click();
    expect([...all, said()]).toEqual([null, '번호 2개는 자리가 없어 숨김 — 확대하면 나옵니다', '화면에 보이는 번호를 모두 적었습니다.', null]);
  });
  it('번호를 누르면 목록의 그 줄을 고르고 화면은 그대로다. 십자선을 비켜 달아나지 않고, 명령이 점을 묻는 동안에는 그 점이다(789차)', async () => {
    const zoom = vi.spyOn(h.app.view, 'zoomRect');
    const tap = (s: P, more = {}): void => h.view.events.click!({ x: 0, y: 1200 }, s, { pointerType: 'mouse', shiftKey: false, ctrlKey: false, metaKey: false, ...more });
    const chosen = (): (string | null)[] => [...panel().querySelectorAll('.cl-row.on .cl-no')].map((r) => r.textContent);
    onScreen();
    const at = new Map(spots);
    const no = numbers()[rows().findIndex((r) => r.startsWith('글이'))]!;
    const [p, other] = [at.get(no)!, [...at.keys()].find((k) => k !== no)!];
    onScreen(20, undefined, { cursor: p });
    expect(spots).toEqual(at);
    tap(p);
    expect([chosen(), document.activeElement?.className, h.st.selection.size, zoom.mock.calls.length]).toEqual([[no], 'cl-list', 0, 0]);
    // 두 번 누른 것은 한 번 누른 것과 같다
    tap(p);
    h.view.events.dblclick!({ x: 0, y: 1200 }, p);
    expect([chosen(), h.st.selection.size, h.app.busyCommand]).toEqual([[no], 0, null]);
    // 손가락은 13픽셀 떨어져도 닿는다. 번호 바깥은 도면이다(0, 1200에 옮겨진 선이 있다)
    onScreen();
    const q = spots.get(other)!;
    tap({ x: q.x, y: q.y - 20 }, { pointerType: 'touch' });
    expect([chosen(), h.st.selection.size]).toEqual([[other], 0]);
    tap({ x: 5, y: 5 });
    expect(h.st.selection.size).toBe(1);
    // 이어서 그 줄을 누르면 그 자리로 간다
    panel().querySelector<HTMLElement>('.cl-row.on')!.click();
    await vi.waitFor(() => expect(zoom).toHaveBeenCalledTimes(1));
    button('표 넣기').click();
    await vi.waitFor(() => expect(h.app.pendingInput).toBeTruthy());
    onScreen();
    tap(spots.get(no)!);
    await idle();
    expect([chosen(), tables().length]).toEqual([[other], 1]);
  });
  it('묶은 번호를 이어 누르면 고른 번호의 다음 줄로 가고, 끝이면 처음으로 돌아온다(789차)', () => {
    // 고른 번호는 묶음에서 빠져 따로 보인다
    const l = { app: h.app, s: activeCompare(), changes: [1], marks: {}, picked: null as number | null, panel: { goTo: (n: number) => (l.picked = n) } };
    const c = new CompareNumbers(l as never);
    const went = [[12, 13, 14], [13, 14], [12, 14], [12, 13]].map((nos, i) => {
      vi.spyOn(performance, 'now').mockReturnValue(1000 * i);
      c.last = { list: [{ nos, box: { minX: 0, minY: 0, maxX: 50, maxY: 18 } } as Callout], aside: [] };
      return c.hit({ x: 9, y: 9 }, false, true) && l.picked;
    });
    expect(went).toEqual([12, 13, 14, 12]);
  });
  it('놓는 데 오래 걸리는 도면은 움직이는 동안 감추고, 멈춘 뒤에 다시 그려 놓는다', () => {
    const later: [() => void, number][] = [];
    const wait = vi.spyOn(window, 'setTimeout').mockImplementation(((f: () => void, ms: number) => void later.push([f, ms])) as unknown as typeof window.setTimeout);
    clock.step = 20;
    try {
      // 가만히 보는 동안은 다시 놓지 않으므로 그대로다
      expect([onScreen().length, onScreen().length, later.length]).toEqual([5, 5, 0]);
      expect([onScreen(20, { x: 100, y: 0 }), onScreen(20, { x: 200, y: 0 })]).toEqual([[], []]);
      const drawn = vi.spyOn(h.app.view, 'requestOverlay').mockImplementation(() => {});
      const [f, ms] = later.at(-1)!;
      f();
      expect(drawn).toHaveBeenCalledTimes(1);
      clock.now += ms;
      expect(onScreen(20, { x: 200, y: 0 }).length).toBe(5);
    } finally {
      clock.step = 0;
      wait.mockRestore();
    }
  });
});

describe('786차: 외부 참조 비교의 목록', () => {
  const S = (x: number, y: number, more: Partial<InsertEntity>) => insert('P', x, y, more);
  beforeEach(async () => {
    // 1층은 90° 돌려서, 2층은 두 배로 놓았다
    h = await open((d) => {
      xrefBlock(d);
      put(d, MODEL_SPACE, S(100000, 0, { rotation: Math.PI / 2 }), S(200000, 0, { scale: { x: 2, y: 2, z: 2 } }));
    }, { x: newDoc(plan(false)) });
    registerCompareCommands(h.app);
    registerXCompareCommands(h.app);
    const now = newDoc(plan(true));
    const old = h.app.engine.open.bind(h.app.engine);
    Object.assign(h.app.engine, { open: async (...a: never[]) => ({ ...(await (old as (...x: never[]) => Promise<object>)(...a)), docId: 51, doc: now }) });
    await linkXrefFiles(h.app, [{ name: 'p.dxf', arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File]);
    await run(h, 'XCOMPARE');
    await vi.waitFor(() => expect(activeXCompare()).toBeTruthy());
    button('목록').click();
    await vi.waitFor(() => expect(rows().length).toBeGreaterThan(3));
    await idle();
  });

  it('바로 열어 비교한 것과 같은 줄이고, 누를 때마다 놓인 자리를 차례로 간다. 닫으면 함께 닫힌다', async () => {
    expect([...rows()].sort()).toEqual([...WHOLE].sort());
    expect(panel().querySelector('.cl-way')!.textContent).toBe('앞 도면 p.dxf (이전 버전) → 뒤 도면 p.dxf (현재 버전)');
    expect(panel().querySelector<HTMLElement>('.cl-turned')!.hidden).toBe(false);
    const zoom = vi.spyOn(h.app.view, 'zoomRect');
    const went = (): number[] => {
      const [x0, y0, x1, y1] = zoom.mock.calls.at(-1)!;
      return [(x0 + x1) / 2, (y0 + y1) / 2].map((v) => Math.round(v / 2000) * 2000);
    };
    const i = rows().findIndex((r) => r.startsWith('새로'));
    const press1 = (): void => (panel().querySelectorAll('.cl-row')[i] as HTMLElement).click();
    press1();
    await vi.waitFor(() => expect(zoom).toHaveBeenCalledTimes(1));
    const first = went();
    press1();
    await vi.waitFor(() => expect(zoom).toHaveBeenCalledTimes(2));
    // 새 선은 (20000, 0 ~ 777): 90° 돌면 (100000 − 389, 20000), 두 배면 (240000, 777)
    expect([first, went()]).toEqual([[100000, 20000], [240000, 0]]);
    closeXCompare();
    expect(document.querySelector('.cl-panel')).toBeNull();
  });

  it('누르고 있는 동안 앞 도면의 것만 보이고, 떼면 도로 둘 다 보인다. 앞뒤를 바꾸면 다른 쪽이다(788차)', async () => {
    const shown = (): unknown[] => h.app.view.modelExtras!(h.st).map((x) => (x as { gpu: unknown }).gpu);
    const eye = button('누르고 있는 동안 앞 도면만 보기');
    const both = shown();
    const press2 = (t: string, more = {}): boolean => eye.dispatchEvent(Object.assign(new Event(t, { bubbles: true }), { button: 0, pointerId: 1, ...more }));
    press2('pointerdown');
    const [old, none] = [shown(), onScreen()];
    press2('pointerup');
    expect([both.length - old.length, old.every((x) => both.includes(x)), none, eye.getAttribute('aria-pressed'), shown()]).toEqual([1, true, [], 'false', both]);
    button('⇄').click();
    await vi.waitFor(() => expect(panel().querySelector('.cl-sum')!.textContent).toBe(''));
    eye.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    const now = shown();
    eye.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));
    expect([now.length, both.filter((x) => !old.includes(x) || !now.includes(x)).length, shown()]).toEqual([old.length, 2, both]);
  });

  it('넣은 번호는 참조 안의 빈 곳에 놓여 바뀌지 않은 선도, 다른 바뀐 것도 가리지 않는다(788차)', async () => {
    await click(PUT);
    const no = numbers()[rows().findIndex((r) => r.startsWith('글이'))]!;
    // 바뀌지 않은 선(600 ~ 2600, 9700)은 90° 돌면 x 90300에서 y 600 ~ 2600, 두 배면 y 19400에서 x 201200 ~ 205200이다
    const over = tags().filter((t) => t.attribs[0]!.text === no).filter(({ insert: { x, y }, scale: { x: k } }) => {
      const [x0, x1, y0, y1] = [x - 1.55 * k, x + 1.55 * k, y - 0.8 * k, y + 1.885 * k];
      return (x0 < 90300 && x1 > 90300 && y0 < 2600 && y1 > 600) || (y0 < 19400 && y1 > 19400 && x0 < 205200 && x1 > 201200);
    });
    expect([tags().filter((t) => t.attribs[0]!.text === no).length, over.length]).toEqual([2, 0]);
  });

  it('표와 번호는 참조를 넣은 도면에 들어간다. 참조를 옮기면 번호가 어긋났다고 알리고 맞춘다', async () => {
    await insertAt(0, 50000);
    await click(PUT);
    expect(tables()[0]![0]).toBe('바뀐 것 목록 · 길이와 방향은 참조 도면의 것 (p.dxf (이전 버전) → p.dxf (현재 버전))|||');
    // 줄마다 놓인 자리 둘. 두 배로 놓은 자리에서는 2400을 옮겨져 있던 자리가 다른 구름이다
    const moved = numbers()[rows().findIndex((r) => r.includes('함께'))]!;
    expect(tags().map((t) => t.attribs[0]!.text).sort()).toEqual(['1', '1', '2', '2', '3', '3', '4', '4', moved].sort());
    // 참조의 글자(300)가 놓인 크기로 적는다. 첫 자리는 한 배다
    expect([tags()[0]!.scale.x, readTable(model().find((e) => e.type === 'ACAD_TABLE') as TableEntity, h.doc)!.data.cells[4]!.height]).toEqual([300, 300]);
    expect(clouds().every((c) => (c as LwPolylineEntity).closed)).toBe(true);
    const e = model().find((x) => x.type === 'INSERT' && x.block === 'P') as InsertEntity;
    h.st.session.commit({ label: 'MOVE', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, insert: { x: 140000, y: 0, z: 0 } } }] });
    await run(h, 'COMPARELIST');
    expect(late()).toBe('도면에 넣은 번호가 지금 목록과 다릅니다.');
    await click('지금 목록에 맞추기');
    expect([late(), tags().length, tags().filter((t) => t.insert.x > 110000 && t.insert.x < 145000).length]).toEqual(['', 9, 4]);
  });
});
