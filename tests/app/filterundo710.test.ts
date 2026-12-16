// @vitest-environment jsdom
/**
 * 710차 — 리드가 고른 709차 다음 후보 하나 + 700차 셈 다음 열린 항목 둘.
 * ① 도면층 팔레트의 필터 작업(필터 메뉴 가시성·잠금, 그룹 필터에 추가·제거, 이름 바꾸기, 삭제)은 도면 바꿈(도면층·LAYER 표 확장 사전 —
 *    명령 취소에 듦)이라 709차 팔레트 도면층 작업과 같은 단위: Autodesk 「UNDOCTL (System Variable)」 값 32 「Layer property operations
 *    are grouped as a single action」·「UNDO (Command)」 조정 Layer. 전에는 필터 작업마다 따로 한 단계였다(709차 `layerDialogStep`을 지나지 않음).
 *    가드: 필터 고르기·필터 반전·트리 접기는 보기 상태(명령 취소 대상 아님) · 사이에 명령이 끼면 따로 · UNDO 조정 도면층(L) 「아니오」면 하나씩.
 * ② 700차 셈 다음 열린 항목 둘(가드): ㄱ LAYOUT 복사(C)·삭제(D)는 U 한 단계(634차 다음 후보 ①의 남은 것) ·
 *    ㄴ GATTE 「속성 선택 또는 속성 이름 입력」에 친 좌표 꼴 글은 점(633차 결정 거리 — AutoLISP 「About Arbitrary Keyboard Input」
 *    「control bits and keywords are honored first」: 점과 글을 함께 받는 물음은 점 풀이가 먼저), 그 밖 글은 태그 이름.
 * 진짜 App(makeApp)·진짜 도면층 팔레트(Palette), 화면·명령행·엔진·글꼴·메뉴는 가짜. 시계는 읽지 않는다(vi.waitFor).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerDrawCommands } from '../../src/app/draw';
import { registerDashLayerCommand } from '../../src/app/layercmd';
import { registerUndoCommand } from '../../src/app/undocmd';
import { registerLayoutCommands } from '../../src/app/layoutcmds';
import { registerExpressSelectCommands } from '../../src/app/express-select';
import { saveLayerFilter } from '../../src/app/layerfilter-core';
import { listLayerFilters } from '../../src/edit/layerfilter/store';
import { type MenuItem, showMenu } from '../../src/app/ui/dom';
import { Palette } from '../../src/app/ui/palettes';
import { text } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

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

/** 키 차례를 고정한 값(634·637·707·708·709차 셈 틀 그대로) */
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

/** 도면 칸 → 값 글(709차 셈 틀 그대로 — $HANDSEED 뺌) */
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

/** 묶음 뒤 U 한 번·REDO 한 번 — 묶음 전·뒤와 다른 도면 칸 */
async function undoRedo(h: RealApp, before: Map<string, string>): Promise<{ changed: number; undo: string[]; redo: string[] }> {
  const after = snap(h.doc);
  await cmd(h, 'U');
  const undone = snap(h.doc);
  await cmd(h, 'REDO');
  const redone = snap(h.doc);
  return { changed: diff(before, after).length, undo: diff(before, undone), redo: diff(after, redone) };
}

/** 도면층 0(현재)·A·B, 그룹 필터 G710(B)·F710(빈) — 준비 확정 뒤 진짜 도면층 팔레트를 앱의 refreshPalette에 잇는다(709차 틀) */
function setup(): H {
  // jsdom에는 캔버스 그리기가 없다(미리보기는 그리지 않고 넘어간다)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.mocked(showMenu).mockClear();
  const h = makeApp((doc) => {
    const base = doc.layers.get('0')!;
    for (const n of ['A', 'B']) doc.layers.set(n, { ...structuredClone(base), name: n, handle: `${n}0` });
  });
  registerDrawCommands(h.app);
  registerDashLayerCommand(h.app);
  registerUndoCommand(h.app);
  expect(saveLayerFilter(h.app, { name: 'G710', kind: 'group', parent: null, rows: [], layers: ['B'] })).toBe(null);
  expect(saveLayerFilter(h.app, { name: 'F710', kind: 'group', parent: null, rows: [], layers: [] })).toBe(null);
  const root = document.createElement('div');
  document.body.append(root);
  const pal = new Palette(h.app, root);
  h.app.ui.refreshPalette = () => pal.refresh();
  pal.open('layers');
  return { ...h, pal };
}

/** 그 도면층의 행 — 팔레트를 다시 그린 뒤 찾는다(709차 틀) */
function row(h: H, name: string): HTMLTableRowElement {
  h.pal.refresh();
  const tr = [...h.pal.el.querySelectorAll('tbody tr')].find((x) => x.querySelector('td.layer-name')?.textContent === name);
  expect(tr, `${name} 행`).toBeTruthy();
  return tr as HTMLTableRowElement;
}

/** 필터 트리의 그 노드 */
function node(h: H, name: string): HTMLElement {
  h.pal.refresh();
  const n = [...h.pal.el.querySelectorAll<HTMLElement>('.lf-tree .lf-node')].find((x) => x.querySelector('.lbl')?.textContent === name);
  expect(n, `${name} 노드`).toBeTruthy();
  return n!;
}

/** 행의 켜기(off)·잠금(locked) 단추 */
async function toggle(h: H, name: string, act: 'off' | 'locked'): Promise<void> {
  (row(h, name).querySelector(`button[data-act="${act}"]`) as HTMLButtonElement).click();
  await settle();
}

/** 요소에 오른쪽 클릭 → 가짜 showMenu가 받은 항목 가운데 글이 맞는 것을 누름 */
async function menu(el: Element, what: (label: string) => boolean, name: string): Promise<void> {
  vi.mocked(showMenu).mockClear();
  el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 20, clientY: 20 }));
  const call = vi.mocked(showMenu).mock.calls.at(-1);
  expect(call, `${name} 메뉴`).toBeTruthy();
  const item = (call![2] as MenuItem[]).find((x) => typeof x.label === 'string' && what(x.label));
  expect(item?.run, name).toBeTruthy();
  item!.run!();
  await settle();
}

/** 필터 메뉴 「이름 바꾸기」 → 트리 이름 칸에 새 이름 + Enter */
async function renameFilter(h: H, from: string, to: string): Promise<void> {
  await menu(node(h, from), (l) => l === '이름 바꾸기', '이름 바꾸기');
  const input = document.querySelector('.lf-tree .lf-node.sel .lbl input') as HTMLInputElement | null;
  expect(input, '새 필터 이름 칸').toBeTruthy();
  input!.value = to;
  input!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  await settle();
}

const filterNames = (h: RealApp) => listLayerFilters(h.doc).map((f) => f.name).sort();
const layer = (h: RealApp, n: string) => h.doc.layers.get(tableKey(n));

describe('① 도면층 팔레트의 필터 작업 — 팔레트 도면층 작업과 잇따르면 U 한 단계(710차)', () => {
  it('ㄱ 행 끄기(A)·필터 메뉴 G710 「잠금」·「끄기」 — U 한 번이면 모두 앞으로, REDO면 모두 뒤로', async () => {
    const h = setup();
    const before = snap(h.doc);
    await toggle(h, 'A', 'off');
    await menu(node(h, 'G710'), (l) => l === '잠금', '필터 잠금');
    await menu(node(h, 'G710'), (l) => l === '끄기', '필터 끄기');
    expect([layer(h, 'A')!.off, layer(h, 'B')!.locked, layer(h, 'B')!.off]).toEqual([true, true, true]);
    const r = await undoRedo(h, before);
    expect(r.changed).toBeGreaterThan(0);
    expect({ undo: r.undo, redo: r.redo }).toEqual({ undo: [], redo: [] });
  });

  it('ㄴ 행 메뉴 「그룹 필터에 추가」(A → G710)·이름 바꾸기(G710 → H710)·F710 삭제 — U 한 번이면 모두 앞으로', async () => {
    const h = setup();
    const before = snap(h.doc);
    await menu(row(h, 'A'), (l) => l.includes('G710'), '그룹 필터에 추가');
    expect(listLayerFilters(h.doc).find((f) => f.name === 'G710')?.layers.slice().sort()).toEqual(['A', 'B']);
    await renameFilter(h, 'G710', 'H710');
    await menu(node(h, 'F710'), (l) => l === '삭제', '필터 삭제');
    expect(filterNames(h)).toEqual(['H710']);
    const r = await undoRedo(h, before);
    expect(r.changed).toBeGreaterThan(0);
    expect({ undo: r.undo, redo: r.redo }).toEqual({ undo: [], redo: [] });
  });

  it('ㄷ 행 잠금(B)·트리에서 G710 고름·행 메뉴 「그룹 필터에서 제거」(B) — U 한 번이면 모두 앞으로', async () => {
    const h = setup();
    const before = snap(h.doc);
    await toggle(h, 'B', 'locked');
    node(h, 'G710').click();
    await settle();
    await menu(row(h, 'B'), (l) => l === '그룹 필터에서 제거', '그룹 필터에서 제거');
    expect(listLayerFilters(h.doc).find((f) => f.name === 'G710')?.layers).toEqual([]);
    const r = await undoRedo(h, before);
    expect(r.changed).toBeGreaterThan(0);
    expect({ undo: r.undo, redo: r.redo }).toEqual({ undo: [], redo: [] });
  });

  it('ㄹ 가드: 필터 고르기·필터 반전·트리 접기는 보기 상태 — 도면 칸·맨 위 명령 취소 항목 그대로(명령 취소 대상 아님)', async () => {
    const h = setup();
    const before = snap(h.doc);
    const top = h.st.session.undoTop();
    node(h, 'G710').click();
    await settle();
    const inv = h.pal.el.querySelector('.lf-foot input[type="checkbox"]') as HTMLInputElement;
    inv.checked = true;
    inv.dispatchEvent(new Event('change'));
    await settle();
    const tw = [...h.pal.el.querySelectorAll<HTMLElement>('.lf-tree .lf-node .tw')].find((x) => x.textContent === '▾');
    expect(tw, '접을 노드').toBeTruthy();
    tw!.click();
    await settle();
    h.pal.refresh();
    expect((h.pal.el.querySelector('.lf-foot input[type="checkbox"]') as HTMLInputElement).checked).toBe(true);
    expect(diff(before, snap(h.doc))).toEqual([]);
    expect(h.st.session.undoTop() === top).toBe(true);
  });

  it('ㅁ 가드: 사이에 명령(-LAYER)이 끼면 U 한 번은 뒤 필터 작업만 — 두 번째 U가 그 명령', async () => {
    const h = setup();
    await menu(node(h, 'G710'), (l) => l === '끄기', '필터 끄기');
    await feed(h, '-LAYER', ['N', 'X710', '']);
    expect(h.doc.layers.has('X710')).toBe(true);
    const mid = snap(h.doc);
    await menu(node(h, 'G710'), (l) => l === '잠금', '필터 잠금');
    expect(layer(h, 'B')!.locked).toBe(true);
    await cmd(h, 'U');
    expect(diff(mid, snap(h.doc))).toEqual([]);
    await cmd(h, 'U');
    expect([h.doc.layers.has('X710'), layer(h, 'B')!.off]).toEqual([false, true]);
  });

  it('ㅂ 가드: UNDO 조정 도면층(L) 「아니오」면 필터 작업도 하나씩', async () => {
    const h = setup();
    await feed(h, 'UNDO', ['C', 'L', 'N']);
    await toggle(h, 'A', 'off');
    const mid = snap(h.doc);
    await menu(node(h, 'G710'), (l) => l === '잠금', '필터 잠금');
    await cmd(h, 'U');
    expect(diff(mid, snap(h.doc))).toEqual([]);
    expect(layer(h, 'A')!.off).toBe(true);
  });
});

/** 모형 공간에 객체를 넣는다(문서를 만들 때 — 538차 꼴) */
function put(doc: CadDocument, e: Entity): void {
  const ms = doc.blocks.get(MODEL_SPACE)!;
  const x = { ...e, owner: ms.recordHandle } as Entity;
  ms.entities.push(x);
  doc.entityIndex.set(x.handle, x);
}

describe('② 700차 셈 다음 열린 항목 둘 — 가드(710차)', () => {
  it('ㄱ LAYOUT 복사(C) — U 한 번이면 명령 전, REDO면 명령 뒤(634차 다음 후보 ①)', async () => {
    const h = makeApp();
    registerDrawCommands(h.app);
    registerLayoutCommands(h.app);
    const before = snap(h.doc);
    await feed(h, 'LAYOUT', ['C', 'Layout1', 'C710']);
    expect(h.doc.layouts.some((l) => l.name === 'C710')).toBe(true);
    const r = await undoRedo(h, before);
    expect(r.changed).toBeGreaterThan(0);
    expect({ undo: r.undo, redo: r.redo }).toEqual({ undo: [], redo: [] });
  });

  it('ㄱ LAYOUT 삭제(D — 지금 공간이 아닌 배치, 상자 「삭제」) — U 한 번이면 명령 전, REDO면 명령 뒤(634차 다음 후보 ①)', async () => {
    const h = makeApp();
    registerDrawCommands(h.app);
    registerLayoutCommands(h.app);
    await feed(h, 'LAYOUT', ['N', 'X710']);
    expect(h.doc.layouts.some((l) => l.name === 'X710')).toBe(true);
    const before = snap(h.doc);
    void h.app.run('LAYOUT');
    await settle();
    for (const t of ['D', 'Layout1']) {
      h.app.submitInput(t);
      await settle();
    }
    const ok = [...document.querySelectorAll<HTMLButtonElement>('.dialog footer button')].find((b) => b.textContent === '삭제');
    expect(ok, '「삭제」 단추').toBeTruthy();
    ok!.click();
    await until(() => !h.app.busyCommand, 'LAYOUT 끝남');
    await settle();
    expect(h.doc.layouts.some((l) => l.name === 'Layout1')).toBe(false);
    const r = await undoRedo(h, before);
    expect(r.changed).toBeGreaterThan(0);
    expect({ undo: r.undo, redo: r.redo }).toEqual({ undo: [], redo: [] });
  });

  it('ㄴ GATTE 「속성 선택 또는 속성 이름 입력」 — 친 「900,900」은 같은 이름 태그가 있어도 점(그 자리 속성 없음 → 다시 물음), 「PRICE」는 태그 이름', async () => {
    const tags = ['PRICE', '900,900'];
    const h = makeApp((doc) => {
      const defs = tags.map((tag, i) => text(0, -5 * i, '0', 2.5, 0, { type: 'ATTDEF', handle: `F1${i + 3}`, owner: 'F12', tag, prompt: tag, attFlags: 0 }));
      const def: BlockDef = { name: 'TB', handle: 'F10', recordHandle: 'F12', basePoint: { x: 0, y: 0, z: 0 }, flags: 2, entities: defs };
      doc.blocks.set(tableKey('TB'), def);
      doc.blockRecords.set(tableKey('TB'), { name: 'TB', handle: 'F12', flags: 2, insertUnits: 0, explodable: true, scalable: true });
      const atts = tags.map((tag, i) => text(0, -5 * i, '0', 2.5, 0, { type: 'ATTRIB', handle: `F2${i + 1}`, owner: 'F20', tag, attFlags: 0 }));
      put(doc, {
        ...entityDefaults(),
        handle: 'F20',
        type: 'INSERT',
        block: 'TB',
        insert: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        rotation: 0,
        columnCount: 1,
        rowCount: 1,
        columnSpacing: 0,
        rowSpacing: 0,
        attribs: atts,
      } as InsertEntity);
    });
    registerExpressSelectCommands(h.app);
    h.app.osnapOn = false;
    h.app.polarOn = false;
    h.app.otrackOn = false;
    h.app.dynOn = false;
    void h.app.run('GATTE');
    await settle();
    for (const t of ['B', 'TB']) {
      h.app.submitInput(t);
      await settle();
    }
    expect(h.app.pendingInput, '속성 물음').toBeTruthy();
    h.app.submitInput('900,900');
    await settle();
    expect(h.out().some((l) => l.includes('그 자리에 이 블록의 속성이 없습니다.'))).toBe(true);
    expect(h.app.pendingInput, '다시 물음').toBeTruthy();
    for (const t of ['PRICE', 'V710', '']) {
      h.app.submitInput(t);
      await settle();
    }
    await until(() => !h.app.busyCommand, 'GATTE 끝남');
    expect((h.doc.entityIndex.get('F20') as InsertEntity).attribs.map((a) => a.text)).toEqual(['V710', '0']);
  });
});
