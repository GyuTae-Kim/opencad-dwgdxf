// @vitest-environment jsdom
/**
 * 709차 — 리드가 고른 708차 다음 후보 둘: 도면층 팔레트·-LAYER의 명령 취소 단위.
 * ① 도면층 팔레트(모드 없는 창): Autodesk 「UNDOCTL (System Variable)」 값 32 「Layer property operations are grouped as a single action」
 *    (처음 값 53 — 켜짐)·「UNDO (Command)」 조정 Layer — 잇따른 팔레트 도면층 작업은 U 한 단계. 전에는 누를 때마다 한 단계였고
 *    UNDO 조정 도면층(L) 설정도 쓰이지 않았다. 가드: 사이에 명령이 끼면 따로 · 도면층(L) 「아니오」면 하나씩 · 보기 모드 켬끔은 편집 화면 항목에 합치지 않음.
 * ② -LAYER 한 번(옵션 여럿)은 U 한 단계(707차 원칙 — 명령 하나 = 명령 취소 한 단계). 가드: -LAYER 두 번이면 U 한 번은 뒤 명령만.
 * 진짜 App(makeApp)·진짜 도면층 팔레트(Palette), 화면·명령행·엔진·글꼴·메뉴·색 고르기는 가짜. 시계는 읽지 않는다(vi.waitFor).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument } from '../../src/core/model';
import { registerDrawCommands } from '../../src/app/draw';
import { registerDashLayerCommand } from '../../src/app/layercmd';
import { registerUndoCommand } from '../../src/app/undocmd';
import { pickColor } from '../../src/app/ui/colorpick';
import { type MenuItem, showMenu } from '../../src/app/ui/dom';
import { Palette } from '../../src/app/ui/palettes';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));
vi.mock('../../src/app/ui/colorpick', async (orig) => ({ ...(await orig<object>()), pickColor: vi.fn() }));

afterEach(async () => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  await settle();
});

type H = RealApp & { pal: Palette };

/** 조건을 마감(3초) 안에서 기다림 — 시험 파일은 시계를 읽지 않음(vi.waitFor) */
async function until(cond: () => boolean, what: string): Promise<void> {
  await vi.waitFor(() => expect(cond(), what).toBe(true), { timeout: 3000, interval: 5 });
}

/** 명령 하나를 돌리고 끝날 때까지(U·REDO) */
async function cmd(h: RealApp, name: string): Promise<void> {
  void h.app.run(name);
  await until(() => !h.app.busyCommand, `${name} 끝남`);
  await settle();
}

/** 명령을 띄우고 입력을 차례로 친 뒤 끝날 때까지(634차 feed 꼴 — 명령이 먼저 끝나면 남은 입력은 치지 않는다) */
async function feed(h: RealApp, name: string, inputs: string[]): Promise<void> {
  void h.app.run(name);
  await settle();
  for (const t of inputs) {
    if (!h.app.pendingInput) break;
    h.app.submitInput(t);
    await settle();
  }
  await until(() => !h.app.busyCommand, `${name} 끝남`);
  await settle();
}

/** 키 차례를 고정한 값(634·637·707·708차 셈 틀 그대로) */
function canon(v: unknown, seen: WeakSet<object>): unknown {
  if (v instanceof Map) return { $map: [...v.entries()].map(([k, x]) => [canon(k, seen), canon(x, seen)]) };
  if (v instanceof Set) return { $set: [...v].map((x) => canon(x, seen)) };
  if (ArrayBuffer.isView(v)) return { $bytes: Array.from(v as unknown as ArrayLike<number>) };
  if (v && typeof v === 'object') {
    if (seen.has(v)) return '$cycle';
    seen.add(v);
    let out: unknown;
    if (Array.isArray(v)) out = v.map((x) => canon(x, seen));
    else {
      const o: Record<string, unknown> = {};
      for (const k of Object.keys(v).sort()) {
        const x = (v as Record<string, unknown>)[k];
        if (x !== undefined && typeof x !== 'function') o[k] = canon(x, seen);
      }
      out = o;
    }
    seen.delete(v);
    return out;
  }
  return v;
}
const j = (v: unknown) => JSON.stringify(canon(v, new WeakSet()));

/** 도면 칸 → 값 글(707·708차 셈 틀 그대로 — $HANDSEED 뺌) */
function snap(doc: CadDocument): Map<string, string> {
  const m = new Map<string, string>();
  const tables: [string, Map<string, unknown>][] = [
    ['layer', doc.layers],
    ['ltype', doc.linetypes],
    ['style', doc.textStyles],
    ['dimstyle', doc.dimStyles],
    ['view', doc.views],
    ['ucs', doc.ucs],
    ['appid', doc.appIds],
    ['blockrec', doc.blockRecords],
  ];
  for (const [n, t] of tables) for (const [k, v] of t) m.set(`${n}:${k}`, j(v));
  m.set('vports', j(doc.vports));
  for (const [k, b] of doc.blocks) m.set(`block:${k}`, j({ ...b, entities: b.entities.map((e) => e.handle) }));
  for (const [k, o] of doc.objects) m.set(`object:${k}`, j(o));
  for (const [k, v] of doc.header) if (k !== '$HANDSEED') m.set(`header:${k}`, j(v));
  m.set('layouts', j(doc.layouts));
  m.set('tableHeads', j(doc.tableHeads ?? null));
  m.set('index', j([...doc.entityIndex.keys()].sort()));
  for (const [hd, e] of doc.entityIndex) m.set(`entity:${hd}`, j(e));
  return m;
}

function diff(a: Map<string, string>, b: Map<string, string>): string[] {
  return [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)).sort();
}

/** 도면층 0(현재)·A·B(색 7), 진짜 도면층 팔레트를 앱의 refreshPalette에 잇는다(셸처럼 — 246차 틀) */
function setup(): H {
  // jsdom에는 캔버스 그리기가 없다(미리보기는 그리지 않고 넘어간다)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.mocked(pickColor).mockImplementation(async (c) => ({ ...c, aci: 1 }));
  vi.mocked(showMenu).mockClear();
  const h = makeApp((doc) => {
    const base = doc.layers.get('0')!;
    for (const n of ['A', 'B']) doc.layers.set(n, { ...structuredClone(base), name: n, handle: `${n}0`, color: { ...base.color, aci: 7 } });
  });
  registerDrawCommands(h.app);
  registerDashLayerCommand(h.app);
  registerUndoCommand(h.app);
  const root = document.createElement('div');
  document.body.append(root);
  const pal = new Palette(h.app, root);
  h.app.ui.refreshPalette = () => pal.refresh();
  pal.open('layers');
  return { ...h, pal };
}

/** 그 도면층의 행 — 셸처럼 도면이 바뀐 뒤 팔레트를 다시 그리고(makeApp은 확정 뒤 refreshPalette를 부르지 않음) 새 요소에서 찾는다 */
function row(h: H, name: string): HTMLTableRowElement {
  h.pal.refresh();
  const tr = [...h.pal.el.querySelectorAll('tbody tr')].find((x) => x.querySelector('td.layer-name')?.textContent === name);
  expect(tr, `${name} 행`).toBeTruthy();
  return tr as HTMLTableRowElement;
}

/** 행의 켜기(off)·동결(frozen)·잠금(locked) 단추 */
async function toggle(h: H, name: string, act: 'off' | 'frozen' | 'locked'): Promise<void> {
  (row(h, name).querySelector(`button[data-act="${act}"]`) as HTMLButtonElement).click();
  await settle();
}

/** 행 문맥 메뉴(오른쪽 클릭)의 그 항목 */
async function menu(h: H, name: string, label: string): Promise<void> {
  vi.mocked(showMenu).mockClear();
  row(h, name).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
  const items = vi.mocked(showMenu).mock.calls.at(-1)![2] as MenuItem[];
  const item = items.find((x) => x.label === label);
  expect(item?.run, label).toBeTruthy();
  item!.run!();
  await settle();
}

/** 도면층 막대의 글 단추(「모두 켜기」·「동결 해제」) */
async function barButton(h: H, text: string): Promise<void> {
  const b = [...h.pal.el.querySelectorAll<HTMLButtonElement>('.layer-bar button.btn')].find((x) => x.textContent === text);
  expect(b, text).toBeTruthy();
  b!.click();
  await settle();
}

/** 묶음 뒤 U 한 번·REDO 한 번 — 묶음 전·뒤와 다른 도면 칸 */
async function undoRedo(h: H, before: Map<string, string>): Promise<{ changed: number; undo: string[]; redo: string[] }> {
  const after = snap(h.doc);
  await cmd(h, 'U');
  const undone = snap(h.doc);
  await cmd(h, 'REDO');
  const redone = snap(h.doc);
  return { changed: diff(before, after).length, undo: diff(before, undone), redo: diff(after, redone) };
}

describe('① 도면층 팔레트 — 잇따른 도면층 작업은 U 한 단계(709차)', () => {
  it('ㄱ 켜기(A)·잠금(B)·색(A) — U 한 번이면 셋 모두 앞으로, REDO면 모두 뒤로', async () => {
    const h = setup();
    const before = snap(h.doc);
    await toggle(h, 'A', 'off');
    await toggle(h, 'B', 'locked');
    (row(h, 'A').children[4]!.querySelector('button') as HTMLButtonElement).click();
    await until(() => h.doc.layers.get('A')!.color.aci === 1, 'A 색 1');
    await settle();
    expect([h.doc.layers.get('A')!.off, h.doc.layers.get('B')!.locked]).toEqual([true, true]);
    const r = await undoRedo(h, before);
    expect(r.changed).toBeGreaterThan(0);
    expect({ undo: r.undo, redo: r.redo }).toEqual({ undo: [], redo: [] });
  });

  it('ㄴ 끄기·새 도면층·이름 바꾸기·행 두 번 눌러 현재로·「모두 켜기」 — U 한 번이면 모두 앞으로(새 도면층 없음·현재 도면층 그대로)', async () => {
    const h = setup();
    const before = snap(h.doc);
    await toggle(h, 'A', 'off');
    (h.pal.el.querySelector('.layer-bar button.icon-btn') as HTMLButtonElement).click();
    await settle();
    const input = h.pal.el.querySelector('input.cell-input') as HTMLInputElement | null;
    expect(input, '새 도면층 이름 칸').toBeTruthy();
    input!.value = 'N709';
    input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settle();
    expect(h.doc.layers.has('N709')).toBe(true);
    row(h, 'N709').lastElementChild!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await settle();
    expect(h.doc.header.get('$CLAYER')).toBe('N709');
    await barButton(h, '모두 켜기');
    expect(h.doc.layers.get('A')!.off).toBe(false);
    const r = await undoRedo(h, before);
    expect(r.changed).toBeGreaterThan(0);
    expect({ undo: r.undo, redo: r.redo }).toEqual({ undo: [], redo: [] });
  });

  it('ㄷ 문맥 메뉴 「이 도면층만 켜기」(A)·「도면층 지우기」(B) — U 한 번이면 모두 앞으로', async () => {
    const h = setup();
    const before = snap(h.doc);
    await menu(h, 'A', '이 도면층만 켜기');
    expect(h.doc.layers.get('B')!.off).toBe(true);
    await menu(h, 'B', '도면층 지우기');
    expect(h.doc.layers.has('B')).toBe(false);
    const r = await undoRedo(h, before);
    expect(r.changed).toBeGreaterThan(0);
    expect({ undo: r.undo, redo: r.redo }).toEqual({ undo: [], redo: [] });
  });

  it('ㄹ 가드: 사이에 명령(-LAYER)이 끼면 U 한 번은 뒤 팔레트 작업만 — 두 번째 U가 그 명령', async () => {
    const h = setup();
    await toggle(h, 'A', 'off');
    await feed(h, '-LAYER', ['N', 'X709', '']);
    expect(h.doc.layers.has('X709')).toBe(true);
    const mid = snap(h.doc);
    await toggle(h, 'B', 'locked');
    expect(h.doc.layers.get('B')!.locked).toBe(true);
    await cmd(h, 'U');
    expect(diff(mid, snap(h.doc))).toEqual([]);
    await cmd(h, 'U');
    expect([h.doc.layers.has('X709'), h.doc.layers.get('A')!.off]).toEqual([false, true]);
  });

  it('ㅁ 가드: UNDO 조정 도면층(L) 「아니오」면 팔레트 작업도 하나씩', async () => {
    const h = setup();
    await feed(h, 'UNDO', ['C', 'L', 'N']);
    await toggle(h, 'A', 'off');
    const mid = snap(h.doc);
    await toggle(h, 'B', 'locked');
    await cmd(h, 'U');
    expect(diff(mid, snap(h.doc))).toEqual([]);
    expect(h.doc.layers.get('A')!.off).toBe(true);
  });

  it('ㅂ 가드: 보기 모드에서 켠 것·끈 것은 편집 화면 팔레트 작업 항목에 합치지 않음(보기 모드 바닥 — 251차)', async () => {
    const h = setup();
    await toggle(h, 'A', 'off');
    const top1 = h.st.session.undoTop();
    h.app.setViewOnly(true);
    await settle();
    await toggle(h, 'B', 'off');
    expect(h.doc.layers.get('B')!.off).toBe(true);
    const top2 = h.st.session.undoTop();
    expect(top2 === top1).toBe(false);
    expect(top1!.ops.length).toBe(1);
    h.app.setViewOnly(false);
    await settle();
  });
});

describe('② -LAYER 한 번은 U 한 단계(709차)', () => {
  it('ㄱ 새로(N)·색(C)·현재(S)·끄기(OFF)·이름 바꾸기(R) — U 한 번이면 모두 앞으로, REDO면 모두 뒤로', async () => {
    const h = setup();
    const before = snap(h.doc);
    await feed(h, '-LAYER', ['N', 'A709', 'C', '1', 'A709', 'S', 'A709', 'OFF', 'A', 'R', 'A709', 'B709', '']);
    expect([h.doc.layers.has('A709'), h.doc.layers.has('B709'), h.doc.layers.get('A')!.off]).toEqual([false, true, true]);
    const r = await undoRedo(h, before);
    expect(r.changed).toBeGreaterThan(0);
    expect({ undo: r.undo, redo: r.redo }).toEqual({ undo: [], redo: [] });
  });

  it('ㄴ 가드: -LAYER 두 번(뒤는 옵션 하나) — U 한 번은 뒤 명령만', async () => {
    const h = setup();
    await feed(h, '-LAYER', ['N', 'D709', '']);
    const mid = snap(h.doc);
    await feed(h, '-LAYER', ['C', '3', 'D709', '']);
    expect(h.doc.layers.get('D709')!.color.aci).toBe(3);
    await cmd(h, 'U');
    expect(diff(mid, snap(h.doc))).toEqual([]);
  });
});
