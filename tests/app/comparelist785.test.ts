// @vitest-environment jsdom
/**
 * 785차: 비교 막대의 「목록」이 여는 바뀐 것 목록(COMPARELIST) — 답을 아는 작은 도면 둘. 비교 셈과 짝짓기와 판은 진짜, 그림 짓기만 빈 칸.
 * - 줄의 글 · 갈래 거르기 · 묶음 펴기 · 키보드 · 누르면 그 자리로 · CSV · 앞뒤 바꾸기 · 고치면 따라가기 · 보이는 줄만 그리기 · 비교를 닫으면 함께 닫히기
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { activeCompare, closeCompare, compareWith, registerCompareCommands } from '../../src/app/compare';
import { wordsFor } from '../../src/app/compareset';
import { diffDrawings } from '../../src/edit/compare/diff';
import { CompareSession } from '../../src/app/compare-session';
import { bindCommitHooks } from '../../src/app/hooks';
import * as exporter from '../../src/app/export';
import { EditSession } from '../../src/edit/session';
import { Doc, insert, line, text } from '../compare/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;

let marked: { cur: unknown; cmp: unknown }[][] = [];
beforeEach(() => {
  localStorage.clear();
  marked = [];
  const proto = CompareSession.prototype as unknown as Record<string, (...a: never[]) => void>;
  for (const m of ['disposeEdited', 'buildCurScene', 'buildCloudScene', 'buildCmpScene', 'buildMarkScene', 'install']) vi.spyOn(proto, m).mockImplementation(() => {});
  const real = CompareSession.prototype.mark;
  vi.spyOn(CompareSession.prototype, 'mark').mockImplementation(function (this: CompareSession, ...a) {
    marked.push(a[0]);
    real.apply(this, a);
  });
});
afterEach(() => {
  closeCompare();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** 두 도면이 함께 쓰는 핸들로: 뒤 도면(now)은 벽과 문이 함께 옮겨지고, 이름이 바뀌고, 선 하나가 없어지고 하나가 생겼다 */
function fill(doc: CadDocument, now: boolean, many = 0): void {
  const mk = new Doc(0x4000);
  mk.block('DOOR', [line(0, 0, 90, 0)]);
  doc.blocks.set('DOOR', mk.doc.blocks.get('DOOR')!);
  doc.blockRecords.set('DOOR', mk.doc.blockRecords.get('DOOR')!);
  const by = now ? 1200 : 0;
  const list: [string, Entity][] = [
    ['5001', line(0, by, 3000, by)],
    ['5002', insert('DOOR', 500, by)],
    ['5003', text(100, 5000, now ? '=서재' : '안방')],
    ['5004', line(0, 8000, 9, 8000)],
    now ? ['5006', line(7000, 0, 7000, 777)] : ['5005', line(6000, 0, 6500, 40)],
    ...Array.from({ length: now ? many : 0 }, (_, i) => [(0x6000 + i).toString(16).toUpperCase(), line(i, 9000, i, 9000 + (i % 7) + 1)] as [string, Entity]),
  ];
  const s = new EditSession(doc, () => {});
  for (const [h, e] of list) Object.assign(e, { handle: h, owner: doc.blocks.get(MODEL_SPACE)!.recordHandle });
  s.commit({ label: 'ADD785', ops: list.map(([, entity]) => ({ kind: 'add' as const, block: MODEL_SPACE, entity })) });
}

async function setup(many = 0): Promise<{ h: RealApp; dst: DocState }> {
  const h = makeApp((doc) => fill(doc, false));
  registerCompareCommands(h.app);
  const doc = createNewDocument('metric');
  fill(doc, true, many);
  const dst = new DocState(2, doc, 'new.dwg', 0, 0);
  dst.session = new EditSession(doc, () => {});
  bindCommitHooks(h.app, dst);
  h.app.docs.push(dst);
  h.app.activate(dst);
  // 가짜 화면에는 판을 붙일 칸이 없다
  const el = document.createElement('div');
  document.body.append(el);
  Object.assign(h.app.view, { el, worldToScreen: (x: number, y: number) => ({ x, y: -y }) });
  await h.app.run('-COMPARE', 't.dwg');
  await settle();
  return { h, dst };
}
const panel = (): HTMLElement => document.querySelector('.cl-panel')!;
const bar = (): HTMLButtonElement => [...document.querySelectorAll<HTMLButtonElement>('.cmp-bar button')].find((b) => b.textContent === '목록')!;
const rows = (): string[] => [...panel().querySelectorAll('.cl-row')].map((r) => [...r.querySelectorAll('p>span')].map((s) => s.textContent).join(' | '));
const pick = (): HTMLSelectElement => panel().querySelector('select')!;
const key = (k: string): void => void panel().querySelector('.cl-list')!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
const ALL = ['글이 바뀜 문자 | 글 안방 → =서재', '2개가 함께 옮겨짐 선 1 · 블록 참조 1 | ↑ 1200 (Y 1200)', '새로 생김 선 | 도면층 0', '지워짐 선 | 도면층 0'];

async function open(many = 0) {
  const t = await setup(many);
  bar().click();
  await vi.waitFor(() => expect(rows().length).toBeGreaterThan(3));
  return t;
}

describe('785차: 비교의 차이를 한 줄씩', () => {
  it('막대의 단추가 판을 열고, 묶고, 거르고, 편다. 누르면 앞뒤 둘을 두르고 그 자리로 간다', async () => {
    const { h } = await open();
    expect([...rows()].sort()).toEqual([...ALL].sort());
    expect(bar().getAttribute('aria-expanded')).toBe('true');
    expect(panel().querySelector('.cl-way')!.textContent).toContain('앞 도면 t.dwg → 뒤 도면 new.dwg');
    expect([...pick().options].map((o) => o.textContent)).toEqual(['모두 5개', '글이 바뀜 1', '옮겨짐 2', '새로 생김 1', '지워짐 1']);
    pick().value = 'move';
    pick().dispatchEvent(new Event('change'));
    expect(rows()).toEqual([ALL[1]]);
    key('ArrowRight');
    expect(rows()).toEqual([ALL[1], '옮겨짐 선 | ↑ 1200 (Y 1200)', '옮겨짐 블록 참조 DOOR | ↑ 1200 (Y 1200)']);
    key('ArrowDown');
    expect(panel().querySelector('.cl-list')!.getAttribute('aria-activedescendant')).toBe('cl-row-1');
    const zoom = vi.spyOn(h.app.view, 'zoomRect');
    marked = [];
    key('Enter');
    await vi.waitFor(() => expect(zoom).toHaveBeenCalledTimes(1));
    expect(marked).toEqual([[{ cur: { minX: 0, minY: 1200, maxX: 3000, maxY: 1200 }, cmp: { minX: 0, minY: 0, maxX: 3000, maxY: 0 } }]]);
    expect(panel().querySelector('.cl-more')!.textContent).toBe('옮겨짐 선 · ↑ 1200 (Y 1200)');
    bar().click();
    expect([panel().hidden, bar().getAttribute('aria-expanded')]).toEqual([true, 'false']);
  });

  it('CSV에 앞뒤 값과 옮긴 만큼을 적고, 수식처럼 보이는 글을 막는다', async () => {
    const saved: Blob[] = [];
    vi.spyOn(exporter, 'download').mockImplementation((b) => void saved.push(b as Blob));
    await open();
    panel().querySelector<HTMLButtonElement>('.csv')!.click();
    const text = await new Promise<string>((ok) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.readAsText(saved[0]!);
    });
    const lines = text.split('\r\n');
    const cells = (k: string): string[] => lines.find((l) => l.includes(k))!.split(',');
    expect(lines.length).toBe(8);
    expect(cells('글이 바뀜').slice(4, 7)).toEqual(['글', '안방', "'=서재"]);
    const moved = cells('블록 참조');
    expect([moved[1], ...moved.slice(7, 12), moved[14], moved[15]]).toEqual(['1', '0', '1200', '0', '0', '1', '5002', '5002']);
    expect(lines[6]).toContain('바뀜 3 / 새로 생김 1 / 지워짐 1');
  });

  it('앞뒤를 바꾸면 말이 모두 거꾸로다. 나중에 저장한 쪽이 처음부터 뒤 도면이다', async () => {
    const { h, dst } = await open();
    panel().querySelector<HTMLButtonElement>('[aria-label="앞뒤 바꾸기"]')!.click();
    await vi.waitFor(() => expect(rows()).toContain('글이 바뀜 문자 | 글 =서재 → 안방'));
    expect(rows()).toContain('2개가 함께 옮겨짐 선 1 · 블록 참조 1 | ↓ 1200 (Y -1200)');
    closeCompare();
    expect(document.querySelector('.cl-panel')).toBeNull();
    dst.doc.header.set('$TDUUPDATE', 2461000);
    h.app.docs[0]!.doc.header.set('$TDUUPDATE', 2461001);
    await h.app.run('-COMPARE', 't.dwg');
    await settle();
    bar().click();
    await vi.waitFor(() => expect(rows().length).toBeGreaterThan(3));
    expect(panel().querySelector('.cl-way')!.textContent).toContain('앞 도면 new.dwg → 뒤 도면 t.dwg');
  });

  it('도면을 고쳐 다시 비교하면 목록도 따라가고, 같은 것은 목록에 없다', async () => {
    const { dst } = await open();
    const e = dst.doc.entityIndex.get('5003') as TextEntity;
    dst.session.commit({ label: 'EDIT785', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, text: '안방' } }] });
    await activeCompare()!.recompare();
    await vi.waitFor(() => expect(rows().length).toBe(3));
    expect([...rows()].sort()).toEqual([...ALL.slice(1)].sort());
    const { result } = activeCompare()!;
    expect([result!.onlyCurrent.length, result!.onlyCompare.length]).toEqual([3, 3]);
  });

  it('여러 도면 비교에서 열면 넣은 묶음대로 앞뒤를 정하고, 목록의 줄이 그 표와 같다. 함께 옮겨지며 글이 바뀐 것은 제 줄로 선다(791차)', async () => {
    const h = makeApp((doc) => fill(doc, true));
    registerCompareCommands(h.app);
    const el = document.createElement('div');
    document.body.append(el);
    const zoom = vi.fn();
    Object.assign(h.app.view, { el, worldToScreen: (x: number, y: number) => ({ x, y: -y }), zoomRect: zoom });
    const st = h.app.docs[0]!;
    const old = createNewDocument('metric');
    fill(old, false);
    const moved = [...st.doc.blocks.get(MODEL_SPACE)!.entities].find((e) => e.handle === '5003') as TextEntity;
    st.session.commit({ label: 'EDIT791', ops: [{ kind: 'modify', block: MODEL_SPACE, before: moved, after: { ...moved, insert: { ...moved.insert, y: moved.insert.y + 1200 } } }] });
    // 앞 묶음의 파일이 더 나중에 저장되었다
    old.header.set('$TDUUPDATE', 2461001);
    st.doc.header.set('$TDUUPDATE', 2461000);
    const list = { minX: 0, minY: 0, maxX: 7000, maxY: 8000, entities: [] };
    Object.assign(h.app.engine, { open: async () => ({ docId: 9, doc: old, readMs: 0, model: { list } }), closeDoc: () => {} });
    await compareWith(h.app, st, { name: 'old.dwg', size: 1, arrayBuffer: async () => new ArrayBuffer(1) });
    await vi.waitFor(() => expect(rows().length).toBeGreaterThan(3));
    expect(panel().querySelector('.cl-way')!.textContent).toContain('앞 도면 old.dwg → 뒤 도면');
    expect([...rows()].sort()).toEqual(['글과 자리가 바뀜 문자 | ↑ 1200 (Y 1200) · 글 안방 → =서재', ...ALL.slice(1)].sort());
    expect(zoom).toHaveBeenCalledTimes(1);
    const d = await diffDrawings(old, st.doc, { tolerance: 6, text: true, hatch: false, props: 0 });
    const w = wordsFor(d);
    expect(d.spaces[0]!.rows.map((r) => `${Object.values(w.title(r)).join(' ')} | ${w.about(r)}`).sort()).toEqual([...rows()].sort());
  });

  it('여러 도면 비교에서 배치만 바뀐 도면을 열면 그 배치를 견주고, 막대에서 모형으로 바꾼다', async () => {
    const paper = (doc: CadDocument, now: boolean): string => {
      const l = doc.layouts.find((x) => tableKey(x.blockName) !== MODEL_SPACE)!;
      l.name = 'A1 배치';
      const block = tableKey(l.blockName);
      const view = (at: number, height: number, viewHeight: number) => ({ ...entityDefaults(), type: 'VIEWPORT', status: 2, flags: 0, center: { x: at, y: 100, z: 0 }, width: 200, height, viewHeight, viewCenter: { x: 3000, y: 2000 }, snapBase: { x: 0, y: 0 }, snapSpacing: { x: 10, y: 10 }, gridSpacing: { x: 10, y: 10 }, viewDirection: { x: 0, y: 0, z: 1 }, viewTarget: { x: 0, y: 0, z: 0 }, lensLength: 50, frontClip: 0, backClip: 0, snapAngle: 0, twistAngle: 0, circleSides: 100, frozenLayers: [], renderMode: 0, ucsPerViewport: false });
      const list = [{ ...view(0, 200, 200), id: 1, handle: '7001' }, { ...view(120, 160, now ? 8000 : 16000), id: 2, handle: '7002' }, { ...text(300, 20, now ? 'REV B' : 'REV A'), handle: '7003' }, { ...line(280, 10, 400, 10), handle: '7004' }] as unknown as Entity[];
      new EditSession(doc, () => {}).commit({ label: 'P797', ops: list.map((entity) => ({ kind: 'add' as const, block, entity: { ...entity, owner: doc.blocks.get(block)!.recordHandle } as Entity })) });
      return block;
    };
    vi.spyOn(CompareSession.prototype as never as { buildNoteScene(): void }, 'buildNoteScene').mockImplementation(() => {});
    const h = makeApp((doc) => (fill(doc, false), void paper(doc, true)));
    registerCompareCommands(h.app);
    const el = document.createElement('div');
    document.body.append(el);
    Object.assign(h.app.view, { el, worldToScreen: (x: number, y: number) => ({ x, y: -y }), zoomRect: () => {} });
    const old = createNewDocument('metric');
    fill(old, false);
    const block = paper(old, false);
    const list = { minX: 0, minY: 0, maxX: 420, maxY: 297, entities: [] };
    const built: string[] = [];
    Object.assign(h.app.engine, { open: async () => ({ docId: 9, doc: old, readMs: 0, model: { list } }), closeDoc: () => {}, build: async (_: number, space: string) => (built.push(space), { list, layers: [], layerIndex: [] }) });
    // 바뀐 것이 구름을 두른 자리: 글과, 틀은 그대로이고 축척만 바뀐 뷰포트
    vi.spyOn(h.app, 'ensureScene').mockResolvedValue(undefined);
    await compareWith(h.app, h.st, { name: 'old.dwg', size: 1, arrayBuffer: async () => new ArrayBuffer(1) }, false, { spaces: [{ name: 'A1 배치', places: 2 }, { name: '', places: 3 }], whole: null });
    await vi.waitFor(() => expect(rows()).toHaveLength(2));
    const s = activeCompare()!;
    expect([h.st.space, built.includes(block), [...rows()].sort(), s.sets.length, s.clouds.length]).toEqual([block, true, ['글이 바뀜 문자 | 글 REV A → REV B', '특성이 바뀜 뷰포트 | 축척 1:100 → 1:50'], 2, 2]);
    // 가져오기는 모형을 견줄 때만 한다. 번호와 표는 견주는 배치에 넣는다
    await h.app.run('COMPAREIMPORT');
    expect(h.out().at(-1)).toBe('배치를 비교하는 동안에는 쓸 수 없습니다. 막대에서 모형을 고르십시오.');
    await h.app.run('COMPARELIST', 'N');
    expect(h.st.doc.blocks.get(block)!.entities.filter((e) => e.type === 'INSERT')).toHaveLength(2);
    const spaces = document.querySelector<HTMLSelectElement>('.cmp-bar select')!;
    expect([...spaces.options].map((o) => o.textContent)).toEqual(['배치 A1 배치 · 바뀐 곳 2', '모형 · 바뀐 곳 3']);
    spaces.selectedIndex = 1;
    spaces.dispatchEvent(new Event('change'));
    await vi.waitFor(() => expect([h.st.space, s.busy, s.result!.onlyCurrent]).toEqual([MODEL_SPACE, false, []]));
  });

  it('줄이 많아도 보이는 만큼만 그리고 끝까지 간다', async () => {
    await open(400);
    const n = Number(/\d+/.exec(pick().options[0]!.textContent!)![0]);
    expect(n).toBe(405);
    expect(panel().querySelectorAll('.cl-row').length).toBeLessThan(20);
    key('End');
    const last = panel().querySelector('.cl-row.at')!;
    expect([last.getAttribute('aria-posinset'), last.getAttribute('aria-setsize')]).toEqual(['404', '404']);
  });
});
