// @vitest-environment jsdom
/**
 * 573차: 디자인센터 내용 목록(role=listbox, aria-multiselectable=true)을 키보드로 — W3C APG 여러 개 고르기 listbox 꼴(WCAG 2.1.1 키보드·4.1.2).
 * 전에는 목록이 Tab으로 초점을 받아도(tabindex 0) 화살표·Space·aria-activedescendant가 없어, 키보드만 쓰는 사람은 항목을 하나도 고를 수 없었고
 * 창 Enter(고른 항목 넣기)도 쓸 수 없었다(572차 셈).
 * 가) 활성 항목(aria-activedescendant = 목록 안 option의 id — polar-addlist 꼴, 빈칸 없는 id): 초점이 오면 첫 항목·↑↓·Home/End는 활성만 옮김
 *     (끝에서 돌지 않음, 고름 그대로)·보이게 스크롤(block nearest)·활성 표시(class act + outline 규칙)·줄 꼴 목록의 ←→는 넘김·Enter는 창까지 올라감(넣기 그대로)
 * 나) Space = 활성 항목 고름 바꿈(Ctrl+누름과 같음)·Shift+↓↑ = anchor부터 범위(Shift+누름과 같음)·Ctrl/⌘+A 모두(한글 자판 같은 자리 키 — 377차 shortcutKey)·
 *     마우스 누름은 그 항목을 활성으로·다시 그려도 같은 이름이면 같은 id로 활성 그대로·종류가 바뀌어 그 이름이 없으면 지움
 * 다) 블록 격자: ←→도 앞뒤 한 칸(항목이 가로로 이어지는 차례 — ↑↓와 같음)·Shift+→ 범위
 * 화면·명령행·엔진·글꼴은 가짜(571차 selstate571·572차 treekeys572 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BlockDef, LineEntity } from '../../src/core/model';
import { entityDefaults, tableKey } from '../../src/core/model';
import { registerDesignCenterCommands } from '../../src/app/designcenter';
import { DEF_KIND_LABEL } from '../../src/edit/layertools/clone';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 디자인센터 미리보기 캔버스 — jsdom에는 getContext가 없어(알림을 찍고 null) 처음부터 null(dcvalues562 꼴). scrollIntoView도 없어 부른 요소·인자를 적는 가짜 */
const undo: (() => void)[] = [];
const scrolls: { el: Element; arg: unknown }[] = [];
beforeAll(() => {
  const proto = HTMLCanvasElement.prototype;
  const had = Object.getOwnPropertyDescriptor(proto, 'getContext');
  Object.defineProperty(proto, 'getContext', { configurable: true, writable: true, value: () => null });
  undo.push(() => (had ? Object.defineProperty(proto, 'getContext', had) : Reflect.deleteProperty(proto, 'getContext')));
  const ep = Element.prototype;
  const hadScroll = Object.getOwnPropertyDescriptor(ep, 'scrollIntoView');
  Object.defineProperty(ep, 'scrollIntoView', {
    configurable: true,
    writable: true,
    value(this: Element, arg?: unknown) {
      scrolls.push({ el: this, arg });
    },
  });
  undo.push(() => (hadScroll ? Object.defineProperty(ep, 'scrollIntoView', hadScroll) : Reflect.deleteProperty(ep, 'scrollIntoView')));
});
afterAll(() => {
  for (const f of undo.splice(0)) f();
});

/** 시험이 끝난 뒤 명령·상자·디자인센터를 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});
const dropDialogs = () => {
  for (const b of document.querySelectorAll('.dialog-back')) b.remove();
};

/** 도면층 0 말고 넷(빈칸 든 이름 하나 — id에 빈칸이 들면 IDREF가 갈림)·블록 셋(선 하나씩 — basepoint560 꼴)을 둔 새 도면 */
const LAYERS = ['A', 'B', 'C', 'D E'];
const BLOCKS = ['K1', 'K2', 'K3'];
const P = (x: number, y: number) => ({ x, y, z: 0 });
function app() {
  const h = makeApp((doc) => {
    const base = doc.layers.get('0')!;
    for (const n of LAYERS) doc.layers.set(tableKey(n), { ...base, name: n });
    for (const name of BLOCKS) {
      const rec = `${name}R`;
      const line = { ...entityDefaults(), type: 'LINE', handle: `${name}L`, owner: rec, start: P(0, 0), end: P(5, 2) } as LineEntity;
      const def: BlockDef = { name, handle: `${name}1`, recordHandle: rec, basePoint: P(0, 0), flags: 0, entities: [line] };
      doc.blocks.set(tableKey(name), def);
      doc.blockRecords.set(tableKey(name), { name, handle: `${name}T`, flags: 0, insertUnits: 0, explodable: true, scalable: true });
    }
  });
  registerDesignCenterCommands(h.app);
  cleanups.push(() => {
    void h.app.run('ADCCLOSE');
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    dropDialogs();
  });
  return h;
}

const list = () => document.querySelector<HTMLElement>('.dc-content')!;
const rows = () => [...document.querySelectorAll<HTMLElement>('.dc-content [role="option"]')];
const nameOf = (r: Element | null | undefined): string => r?.querySelector('[translate="no"]')?.textContent ?? '없음';
const row = (n: string) => rows().find((r) => nameOf(r) === n);
const docNode = () => document.querySelector<HTMLElement>('.dc-tree .n:not(.k)');
const kindNode = (label: string) => [...document.querySelectorAll<HTMLElement>('.dc-tree .n.k')].find((n) => n.firstElementChild?.textContent === label);
/** 왼쪽 누름(내용 줄은 mousedown으로 고른다 — 409차) */
const press = (r: HTMLElement | undefined, mods: { ctrlKey?: boolean; shiftKey?: boolean } = {}) =>
  r?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, ...mods }));
/** 키 — 실제 키보드처럼 지금 초점 요소가 받는다. 돌려준 값 false = 기본 동작을 막음 */
const key = (k: string, mods: KeyboardEventInit = {}) =>
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...mods }));

/** 한 걸음: 활성 항목(aria-activedescendant가 가리키는 목록 안 option·빈칸 없는 id·class act 하나)이 want인지, 고른 항목(aria-selected true — class sel과 같음)이 sel인지 */
function state(fails: string[], step: string, want: string | null, sel: string[]): void {
  const id = list().getAttribute('aria-activedescendant');
  const el = id ? document.getElementById(id) : null;
  const got = id === null ? null : el && list().contains(el) && el.getAttribute('role') === 'option' ? nameOf(el) : `가리킨 option 없음(id ${id})`;
  if (got !== want) fails.push(`${step}: 활성 항목(aria-activedescendant) ${got ?? '없음'}(바람 ${want ?? '없음'})`);
  if (id !== null && /\s/.test(id)) fails.push(`${step}: 활성 항목 id에 빈칸 「${id}」(IDREF는 빈칸으로 나뉨)`);
  const shown = rows().filter((r) => r.classList.contains('act')).map(nameOf);
  if (shown.join(',') !== (want ?? '')) fails.push(`${step}: 활성 표시(class act) ${shown.join(',') || '없음'}(바람 ${want ?? '없음'})`);
  const picked = rows().filter((r) => r.getAttribute('aria-selected') === 'true').map(nameOf);
  if (picked.join(',') !== sel.join(',')) fails.push(`${step}: 고른 항목 ${picked.join(',') || '없음'}(바람 ${sel.join(',') || '없음'})`);
  const off = rows().filter((r) => r.classList.contains('sel') !== (r.getAttribute('aria-selected') === 'true'));
  if (off.length) fails.push(`${step}: class sel과 aria-selected가 다른 항목 ${off.map(nameOf).join(',')}`);
}

/** 디자인센터를 열고 첫 도면 줄을 펼쳐 kind 종류를 고른 뒤 그 항목이 보일 때까지 */
async function open(kind: string, want: string[]): Promise<void> {
  const h = app();
  void h.app.run('ADCENTER');
  await vi.waitFor(() => expect(docNode(), '디자인센터 나무(시험 전제)').not.toBeNull());
  if (docNode()?.getAttribute('aria-expanded') !== 'true') docNode()?.click();
  const k = await vi.waitFor(() => {
    const n = kindNode(kind);
    expect(n, `나무 「${kind}」 종류 줄(시험 전제)`).toBeTruthy();
    return n!;
  });
  if (!k.classList.contains('on')) k.click();
  await vi.waitFor(() => expect(want.every((n) => row(n)), `내용 ${want.join('·')}(시험 전제)`).toBe(true));
}

describe('가)·나) 디자인센터 내용 목록 — 활성 항목·화살표·Space·Shift 범위·Ctrl+A(573차)', () => {
  it('초점이 오면 첫 항목이 활성(aria-activedescendant)·↑↓·Home/End는 활성만·Space 바꿈·Shift+↓↑ 범위·Ctrl/⌘+A 모두·누름도 활성·다시 그려도 같은 id·종류 바뀌면 지움', async () => {
    await open(DEF_KIND_LABEL.layer, LAYERS);
    const fails: string[] = [];
    const L = list();
    if (L.getAttribute('role') !== 'listbox' || L.getAttribute('aria-multiselectable') !== 'true' || L.tabIndex !== 0) {
      fails.push(`내용 목록 역할 ${L.getAttribute('role')}·여러 개 ${L.getAttribute('aria-multiselectable')}·tabIndex ${L.tabIndex}(시험 전제 — listbox·true·0)`);
    }
    if (L.classList.contains('rows') !== true) fails.push('도면층 내용이 줄 꼴(class rows)이 아님(시험 전제)');
    const names = rows().map(nameOf);
    if (names.length < 5 || !LAYERS.every((n) => names.includes(n))) fails.push(`내용 ${names.join(',')}(시험 전제 — 0·${LAYERS.join('·')})`);
    const last = names.at(-1)!;
    const panel = document.querySelector<HTMLElement>('.dc-panel')!;
    let reached = 0;
    panel.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') reached++;
    });
    // ADCENTER는 열 때 목록에 초점을 준다(그때 블록 종류) — 도면층 종류로 바꾸며 활성이 지워졌으니 한 번 나갔다 Tab으로 다시 들어옴
    L.blur();
    L.focus();
    if (document.activeElement !== L) fails.push(`목록 초점 ${document.activeElement?.className}(시험 전제 — 목록)`);
    state(fails, 'Tab으로 들어옴(고른 것 없음 — 첫 항목)', names[0]!, []);
    key('Enter');
    if (reached !== 1) fails.push(`목록 Enter가 창 keydown까지 ${reached}번(바람 1 — 고른 항목 넣기는 창이 받음, 그대로)`);
    scrolls.length = 0;
    const downKept = key('ArrowDown');
    state(fails, '↓', names[1]!, []);
    if (downKept !== false) fails.push('↓: 기본 동작(굴림)을 막지 않음');
    if (!scrolls.some((s) => s.el === row(names[1]!) && (s.arg as ScrollIntoViewOptions | undefined)?.block === 'nearest')) {
      fails.push(`↓: 활성 항목을 보이게 스크롤하지 않음(바람 scrollIntoView({ block: 'nearest' }) — 부름 ${scrolls.length})`);
    }
    key('ArrowUp');
    state(fails, '↑', names[0]!, []);
    key('ArrowUp');
    state(fails, '처음에서 ↑(돌지 않음)', names[0]!, []);
    key('End');
    state(fails, 'End', last, []);
    key('ArrowDown');
    state(fails, '끝에서 ↓(돌지 않음)', last, []);
    key('Home');
    state(fails, 'Home', names[0]!, []);
    const rightKept = key('ArrowRight');
    state(fails, '줄 꼴 목록에서 →(넘김)', names[0]!, []);
    if (rightKept === false) fails.push('줄 꼴 목록 →: 기본 동작을 막음(바람 넘김 — 줄 꼴은 위아래 한 줄)');
    const spaceKept = key(' ');
    state(fails, 'Space(첫 항목 고름)', names[0]!, [names[0]!]);
    if (spaceKept !== false) fails.push('Space: 기본 동작(굴림)을 막지 않음');
    key('ArrowDown');
    key(' ');
    state(fails, '↓ 뒤 Space(더함 — Ctrl+누름과 같음)', names[1]!, [names[0]!, names[1]!]);
    key(' ');
    state(fails, '다시 Space(풂)', names[1]!, [names[0]!]);
    key('ArrowDown', { shiftKey: true });
    state(fails, 'Shift+↓(anchor 둘째부터 셋째까지 — Shift+누름과 같음)', names[2]!, [names[1]!, names[2]!]);
    key('ArrowDown', { shiftKey: true });
    state(fails, 'Shift+↓ 한 번 더(범위 넓힘)', names[3]!, [names[1]!, names[2]!, names[3]!]);
    key('ArrowUp', { shiftKey: true });
    state(fails, 'Shift+↑(범위 좁힘)', names[2]!, [names[1]!, names[2]!]);
    const allKept = key('a', { ctrlKey: true });
    state(fails, 'Ctrl+A(모두)', names[2]!, names);
    if (allKept !== false) fails.push('Ctrl+A: 기본 동작(쪽 글 모두 고름)을 막지 않음');
    press(row('D E'));
    state(fails, '마우스 누름 「D E」(그 항목만 고르고 활성으로)', 'D E', ['D E']);
    key('ㅁ', { code: 'KeyA', metaKey: true });
    state(fails, '⌘+A 한글 자판(같은 자리 키 — 모두)', 'D E', names);
    // 다시 그림: 도면 줄을 접으면 나무와 내용을 다시 그린다(고름·활성은 그대로 — 같은 이름이면 같은 id)
    const idBefore = row('D E')?.id ?? '';
    const before = rows()[0];
    docNode()?.click();
    await vi.waitFor(() => expect(rows()[0], '도면 줄 접기 뒤 내용 다시 그림(시험 전제)').not.toBe(before));
    state(fails, '다시 그림(도면 줄 접기)', 'D E', names);
    if (!idBefore || row('D E')?.id !== idBefore) fails.push(`다시 그림: 「D E」 id ${idBefore || '없음'} → ${row('D E')?.id || '없음'}(바람 같음)`);
    // 종류 바뀜: 선종류에는 「D E」가 없다 — 활성 지움(고름은 종류를 고를 때 비움 — 그대로)
    docNode()?.click();
    const lt = await vi.waitFor(() => {
      const n = kindNode(DEF_KIND_LABEL.linetype);
      expect(n, `나무 「${DEF_KIND_LABEL.linetype}」 종류 줄(시험 전제)`).toBeTruthy();
      return n!;
    });
    lt.click();
    await vi.waitFor(() => expect(row('D E'), '선종류로 바뀐 내용(시험 전제)').toBeUndefined());
    state(fails, '종류 바뀜(선종류 — 「D E」 없음)', null, []);
    // 활성이 없는 채 초점이 목록에 있으면 ↓는 첫 항목부터(고른 것이 없으니 첫 항목)
    key('ArrowDown');
    state(fails, '활성 없을 때 ↓(첫 항목)', nameOf(rows()[0]), []);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

describe('다) 디자인센터 블록 격자 — ←→도 앞뒤 한 칸(573차)', () => {
  it('블록 격자에서는 ←→가 ↑↓처럼 활성을 앞뒤 한 칸(끝에서 돌지 않음)·Shift+→는 범위 — 활성 표시 규칙은 outline(강제 색에서도 보임)', async () => {
    await open(DEF_KIND_LABEL.block, BLOCKS);
    const fails: string[] = [];
    const L = list();
    if (L.classList.contains('rows')) fails.push('블록 내용이 줄 꼴(class rows)(시험 전제 — 격자)');
    const names = rows().map(nameOf);
    if (names.length < 3 || !BLOCKS.every((n) => names.includes(n))) fails.push(`내용 ${names.join(',')}(시험 전제 — ${BLOCKS.join('·')})`);
    const last = names.at(-1)!;
    L.focus();
    state(fails, 'Tab으로 들어옴', names[0]!, []);
    const rightKept = key('ArrowRight');
    state(fails, '→', names[1]!, []);
    if (rightKept !== false) fails.push('격자 →: 기본 동작을 막지 않음');
    key('End');
    key('ArrowRight');
    state(fails, '끝에서 →(돌지 않음)', last, []);
    key('ArrowLeft');
    key('ArrowLeft');
    state(fails, '← 두 번', names[last === names[2] ? 0 : names.length - 3]!, []);
    key('Home');
    key('ArrowRight', { shiftKey: true });
    state(fails, 'Home 뒤 Shift+→(첫째부터 둘째까지)', names[1]!, [names[0]!, names[1]!]);
    key('ArrowUp');
    state(fails, '↑(활성만 — 고름 그대로)', names[0]!, [names[0]!, names[1]!]);
    const css = document.getElementById('dc-style')?.textContent ?? '';
    if (!/\.dc-content:focus \.act\{outline:/.test(css)) fails.push('활성 표시 규칙 「.dc-content:focus .act{outline:…}」 없음(바람 — 배경을 지우는 강제 색 모드에서도 남는 outline)');
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});
