// @vitest-environment jsdom
/**
 * 575차: 도면층 도구 목록(PickList — role=listbox; 도면층 탐색·변환·필터 삭제·그룹 필터·도면층 상태·CAD 표준·도면층으로 복사 상자의 목록 10곳)을
 * 키보드로 — 573차 디자인센터 내용 목록 꼴(W3C APG listbox, WCAG 2.1.1 키보드·4.1.2).
 * 전에는 목록이 Tab으로 초점을 받아도(tabindex 0) Ctrl/⌘+A 말고는 키 처리가 없어(573차 셈) 키보드만 쓰는 사람은 항목을 하나도 고를 수 없었다.
 * 가) 여러 개 고르기(진짜 도면층 탐색 LAYWALK 상자): 초점이 오면 첫 고른 항목이 활성(aria-activedescendant = 목록 안 option의 id, 빈칸 없음)·
 *     ↑↓·Home/End는 활성만(끝에서 돌지 않음, 고름 그대로)·보이게 스크롤(block nearest)·Space 바꿈(Ctrl+누름과 같음 — 화면에 보이는 도면층 수도 바뀜)·
 *     Shift+↓↑ = anchor부터 범위(Shift+누름과 같음)·Ctrl/⌘+A 모두(한글 자판 같은 자리 키 — 377차)·누름도 활성·받는 일이 없는 Enter는 넘김·
 *     필터로 다시 그려도 같은 열쇠면 같은 id로 활성 그대로·없어지면 지움·활성 표시 규칙(outline — 강제 색 모드에서도 남음)
 * 나) 하나 고르기(PickList(…, false) — 도면층으로 복사·CAD 표준 꼴): ↑↓·Home/End가 활성과 고름을 함께 옮김(APG — 고름이 초점을 따름, onChange는 고름이 바뀔 때만)·
 *     Space·Shift+↓ 범위·Ctrl+A는 고름을 넓히지 않음·Enter = 더블클릭과 같은 일(활성이 안 골라져 있으면 먼저 고르고 onActivate)
 * 다) 한 상자에 같은 열쇠의 목록 둘(도면층 변환 「변환 시작」·「변환 대상」 꼴)이어도 항목 id가 겹치지 않음
 * 화면·명령행·엔진·글꼴은 가짜(573차 listkeys573 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { tableKey } from '../../src/core/model';
import { registerLayWalkCommands } from '../../src/app/laywalk';
import { PickList } from '../../src/app/layertools-ui';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** jsdom에는 scrollIntoView가 없어 부른 요소·인자를 적는 가짜(listkeys573 꼴) */
const undo: (() => void)[] = [];
const scrolls: { el: Element; arg: unknown }[] = [];
beforeAll(() => {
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

/** 시험이 끝난 뒤 명령·상자·목록을 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});
const dropDialogs = () => {
  for (const b of document.querySelectorAll('.dialog-back')) b.remove();
};

/** 도면층 0 말고 넷(빈칸 든 이름 하나 — id에 빈칸이 들면 IDREF가 갈림)을 둔 새 도면 */
const LAYERS = ['A', 'B', 'C', 'D E'];
function app() {
  const h = makeApp((doc) => {
    const base = doc.layers.get('0')!;
    for (const n of LAYERS) doc.layers.set(tableKey(n), { ...base, name: n });
  });
  registerLayWalkCommands(h.app);
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    dropDialogs();
  });
  return h;
}

const rowsOf = (L: Element) => [...L.querySelectorAll<HTMLElement>('[role="option"]')];
const nameOf = (r: Element | null | undefined): string => r?.querySelector('[translate="no"]')?.textContent ?? '없음';
const rowOf = (L: Element, n: string) => rowsOf(L).find((r) => nameOf(r) === n);
/** 왼쪽 누름(목록 줄은 mousedown으로 고른다) */
const press = (r: HTMLElement | undefined, mods: { ctrlKey?: boolean; shiftKey?: boolean } = {}) =>
  r?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, ...mods }));
/** 키 — 실제 키보드처럼 지금 초점 요소가 받는다. 돌려준 값 false = 기본 동작을 막음 */
const key = (k: string, mods: KeyboardEventInit = {}) =>
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...mods }));

/** 지금 보는 목록(state의 기본 목록) */
let shown: HTMLElement | null = null;
/** 한 걸음: 활성 항목(aria-activedescendant가 가리키는 목록 안 option·빈칸 없는 id·class act 하나)이 want인지, 고른 항목(aria-selected true — class sel과 같음)이 sel인지 */
function state(fails: string[], step: string, want: string | null, sel: string[], L: HTMLElement = shown!): void {
  const id = L.getAttribute('aria-activedescendant');
  const el = id ? document.getElementById(id) : null;
  const got = id === null ? null : el && L.contains(el) && el.getAttribute('role') === 'option' ? nameOf(el) : `가리킨 option 없음(id ${id})`;
  if (got !== want) fails.push(`${step}: 활성 항목(aria-activedescendant) ${got ?? '없음'}(바람 ${want ?? '없음'})`);
  if (id !== null && /\s/.test(id)) fails.push(`${step}: 활성 항목 id에 빈칸 「${id}」(IDREF는 빈칸으로 나뉨)`);
  const act = rowsOf(L).filter((r) => r.classList.contains('act')).map(nameOf);
  if (act.join(',') !== (want ?? '')) fails.push(`${step}: 활성 표시(class act) ${act.join(',') || '없음'}(바람 ${want ?? '없음'})`);
  const picked = rowsOf(L).filter((r) => r.getAttribute('aria-selected') === 'true').map(nameOf);
  if (picked.join(',') !== sel.join(',')) fails.push(`${step}: 고른 항목 ${picked.join(',') || '없음'}(바람 ${sel.join(',') || '없음'})`);
  const off = rowsOf(L).filter((r) => r.classList.contains('sel') !== (r.getAttribute('aria-selected') === 'true'));
  if (off.length) fails.push(`${step}: class sel과 aria-selected가 다른 항목 ${off.map(nameOf).join(',')}`);
}

describe('가) 도면층 탐색(LAYWALK) 목록 — 여러 개 고르기 키보드(575차)', () => {
  it('초점이 오면 첫 고른 항목이 활성·↑↓·Home/End는 활성만·Space 바꿈·Shift+↓↑ 범위·Ctrl/⌘+A 모두·누름도 활성·Enter 넘김·필터로 다시 그려도 같은 id·없어지면 지움', async () => {
    const h = app();
    void h.app.run('LAYWALK');
    const L = await vi.waitFor(() => {
      const el = document.querySelector<HTMLElement>('.ltx-list');
      expect(el && rowsOf(el).length, '도면층 탐색 목록 다섯 줄(시험 전제)').toBe(5);
      return el!;
    });
    shown = L;
    const fails: string[] = [];
    if (L.getAttribute('role') !== 'listbox' || L.getAttribute('aria-multiselectable') !== 'true' || L.tabIndex !== 0) {
      fails.push(`목록 역할 ${L.getAttribute('role')}·여러 개 ${L.getAttribute('aria-multiselectable')}·tabIndex ${L.tabIndex}(시험 전제 — listbox·true·0)`);
    }
    const names = rowsOf(L).map(nameOf);
    if (names.join(',') !== ['0', ...LAYERS].join(',')) fails.push(`목록 ${names.join(',')}(시험 전제 — 0·${LAYERS.join('·')})`);
    const last = names.at(-1)!;
    const status = () => [...document.querySelectorAll('.ltx-note')].map((n) => n.textContent ?? '').find((t) => t.startsWith('도면층 ')) ?? '없음';
    // 처음 고름은 화면 도면층 상태를 따른다(laywalk 61줄 — 가짜 화면에서는 비어 있음): 필터 「*」로 모두 고른 채 시작(laywalk 70~75줄 — 필터에 맞는 도면층을 모두 고름)
    const filter = document.querySelector<HTMLInputElement>('input[aria-label="필터"]');
    if (!filter) fails.push('필터 칸 없음(시험 전제)');
    const setFilter = (v: string) => {
      if (!filter) return;
      filter.value = v;
      filter.dispatchEvent(new Event('input', { bubbles: true }));
    };
    setFilter('*');
    if (!status().includes('5개 중 5개 표시')) fails.push(`필터 「*」 뒤 상태 글 「${status()}」(시험 전제 — 5개 중 5개 표시)`);
    L.focus();
    if (document.activeElement !== L) fails.push(`목록 초점 ${document.activeElement?.className}(시험 전제 — 목록)`);
    state(fails, 'Tab으로 들어옴(모두 고름 — 첫 고른 항목)', names[0]!, names);
    const enterKept = key('Enter');
    state(fails, 'Enter(이 목록은 받는 일 없음)', names[0]!, names);
    if (enterKept === false) fails.push('Enter: 받는 일(onActivate)이 없는데 기본 동작을 막음(바람 넘김)');
    scrolls.length = 0;
    const downKept = key('ArrowDown');
    state(fails, '↓', names[1]!, names);
    if (downKept !== false) fails.push('↓: 기본 동작(굴림)을 막지 않음');
    if (!scrolls.some((s) => s.el === rowOf(L, names[1]!) && (s.arg as ScrollIntoViewOptions | undefined)?.block === 'nearest')) {
      fails.push(`↓: 활성 항목을 보이게 스크롤하지 않음(바람 scrollIntoView({ block: 'nearest' }) — 부름 ${scrolls.length})`);
    }
    key('ArrowUp');
    state(fails, '↑', names[0]!, names);
    key('ArrowUp');
    state(fails, '처음에서 ↑(돌지 않음)', names[0]!, names);
    key('End');
    state(fails, 'End', last, names);
    key('ArrowDown');
    state(fails, '끝에서 ↓(돌지 않음)', last, names);
    key('Home');
    state(fails, 'Home', names[0]!, names);
    const spaceKept = key(' ');
    state(fails, 'Space(첫 항목 풂 — Ctrl+누름과 같음)', names[0]!, names.slice(1));
    if (spaceKept !== false) fails.push('Space: 기본 동작(굴림)을 막지 않음');
    if (!status().includes('5개 중 4개 표시')) fails.push(`Space: 화면 도면층 표시가 고름을 따르지 않음(상태 글 「${status()}」 — 바람 5개 중 4개 표시)`);
    key(' ');
    state(fails, '다시 Space(고름)', names[0]!, names);
    press(rowOf(L, names[1]!));
    state(fails, `마우스 누름 「${names[1]}」(그 항목만 고르고 활성으로)`, names[1]!, [names[1]!]);
    key('ArrowDown', { shiftKey: true });
    state(fails, 'Shift+↓(anchor 둘째부터 셋째까지 — Shift+누름과 같음)', names[2]!, [names[1]!, names[2]!]);
    key('ArrowDown', { shiftKey: true });
    state(fails, 'Shift+↓ 한 번 더(범위 넓힘)', names[3]!, [names[1]!, names[2]!, names[3]!]);
    key('ArrowUp', { shiftKey: true });
    state(fails, 'Shift+↑(범위 좁힘)', names[2]!, [names[1]!, names[2]!]);
    key('ArrowDown');
    key('ArrowDown');
    key(' ');
    state(fails, '↓↓ 뒤 Space(더함)', last, [names[1]!, names[2]!, last]);
    if (!status().includes('5개 중 3개 표시')) fails.push(`↓↓ 뒤 Space: 상태 글 「${status()}」(바람 5개 중 3개 표시)`);
    const allKept = key('a', { ctrlKey: true });
    state(fails, 'Ctrl+A(모두)', last, names);
    if (allKept !== false) fails.push('Ctrl+A: 기본 동작(쪽 글 모두 고름)을 막지 않음');
    press(rowOf(L, 'D E'));
    state(fails, '마우스 누름 「D E」', 'D E', ['D E']);
    key('ㅁ', { code: 'KeyA', metaKey: true });
    state(fails, '⌘+A 한글 자판(같은 자리 키 — 모두)', 'D E', names);
    // 다시 그림: 필터를 바꾸면 목록을 새로 그리고 맞는 도면층을 모두 고른다(laywalk 70~75줄) — 활성 열쇠가 남으면 같은 id로 그대로
    const idBefore = rowOf(L, 'D E')?.id ?? '';
    const before = rowsOf(L)[0];
    setFilter('D*,A');
    if (rowsOf(L)[0] === before) fails.push('필터 뒤 목록을 다시 그리지 않음(시험 전제)');
    state(fails, '필터 「D*,A」로 다시 그림(「D E」 남음)', 'D E', ['A', 'D E']);
    if (!idBefore || rowOf(L, 'D E')?.id !== idBefore) fails.push(`다시 그림: 「D E」 id ${idBefore || '없음'} → ${rowOf(L, 'D E')?.id || '없음'}(바람 같음)`);
    setFilter('A,B');
    state(fails, '필터 「A,B」(「D E」 없어짐 — 활성 지움)', null, ['A', 'B']);
    // 활성이 없는 채 초점이 목록에 있으면 ↓는 첫 고른 항목부터
    key('ArrowDown');
    state(fails, '활성 없을 때 ↓(첫 고른 항목)', 'A', ['A', 'B']);
    const css = document.getElementById('ltx-style')?.textContent ?? '';
    if (!/\.ltx-list:focus \.it\.act\{outline:/.test(css)) fails.push('활성 표시 규칙 「.ltx-list:focus .it.act{outline:…}」 없음(바람 — 배경을 지우는 강제 색 모드에서도 남는 outline)');
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

describe('나)·다) 하나 고르기 목록과 목록 둘의 id(575차)', () => {
  /** 문서에 붙인 PickList(도면층으로 복사 상자 꼴 — 지금 도면층을 고른 채 염) */
  function pick(label: string, multi: boolean, keys: string[], sel: string[]): PickList {
    const p = new PickList(label, multi);
    p.setItems(keys.map((k) => ({ key: k, label: k })));
    p.setSelection(sel, false);
    document.body.append(p.el);
    cleanups.push(() => p.el.remove());
    return p;
  }

  it('하나 고르기: ↑↓·Home/End가 활성과 고름을 함께(onChange는 바뀔 때만)·Space·Shift·Ctrl+A는 넓히지 않음·Enter = 더블클릭(먼저 고르고 onActivate)', () => {
    const p = pick('대상 도면층', false, ['0', 'A', 'B', 'C'], ['B']);
    const L = p.el;
    shown = L;
    let changes = 0;
    const acts: string[] = [];
    p.onChange = () => changes++;
    p.onActivate = (k) => acts.push(`${k}(고름 ${p.selection().join(',') || '없음'})`);
    const fails: string[] = [];
    if (L.getAttribute('aria-multiselectable') !== 'false') fails.push(`여러 개 ${L.getAttribute('aria-multiselectable')}(시험 전제 — false)`);
    L.focus();
    state(fails, 'Tab으로 들어옴(고른 B가 활성)', 'B', ['B']);
    const downKept = key('ArrowDown');
    state(fails, '↓(고름이 활성을 따름)', 'C', ['C']);
    if (downKept !== false) fails.push('↓: 기본 동작(굴림)을 막지 않음');
    if (changes !== 1) fails.push(`↓: onChange ${changes}번(바람 1)`);
    key('ArrowDown');
    state(fails, '끝에서 ↓(돌지 않음)', 'C', ['C']);
    if (changes !== 1) fails.push(`끝에서 ↓: onChange ${changes}번(바람 1 — 고름이 그대로면 알리지 않음)`);
    key('Home');
    state(fails, 'Home', '0', ['0']);
    key(' ');
    state(fails, 'Space(하나 고르기는 바꾸지 않음)', '0', ['0']);
    key('ArrowDown', { shiftKey: true });
    state(fails, 'Shift+↓(범위 없이 다음 하나)', 'A', ['A']);
    key('a', { ctrlKey: true });
    state(fails, 'Ctrl+A(하나 고르기는 모두 고르지 않음)', 'A', ['A']);
    if (changes !== 3) fails.push(`Home·Shift+↓ 뒤 onChange ${changes}번(바람 3)`);
    const enterKept = key('Enter');
    if (acts.join(' ') !== 'A(고름 A)') fails.push(`Enter: onActivate ${acts.join(' ') || '없음'}(바람 A(고름 A) — 더블클릭과 같은 일)`);
    if (enterKept !== false) fails.push('Enter: 받은 키의 기본 동작을 막지 않음');
    // 고름이 비면(도면층으로 복사 — 입력 칸 이름이 목록에 없을 때) 활성은 남고, Enter는 더블클릭처럼 그 항목을 먼저 고른 뒤 알린다
    p.setSelection([], false);
    state(fails, '고름 비움(활성 그대로)', 'A', []);
    acts.length = 0;
    key('Enter');
    if (acts.join(' ') !== 'A(고름 A)') fails.push(`안 고른 활성에서 Enter: onActivate ${acts.join(' ') || '없음'}(바람 A(고름 A))`);
    state(fails, '안 고른 활성에서 Enter 뒤', 'A', ['A']);
    if (changes !== 4) fails.push(`안 고른 활성에서 Enter: onChange ${changes}번(바람 4 — 고름이 바뀜)`);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('한 상자에 같은 열쇠의 목록 둘(변환 시작·변환 대상 꼴): 항목마다 id가 있고 문서 안에서 겹치지 않음·여러 개 목록 Enter는 onActivate(활성)', () => {
    const keys = ['0', 'A', 'D E'];
    const from = pick('변환 시작', true, keys, []);
    const to = pick('변환 대상', true, keys, []);
    shown = to.el;
    const fails: string[] = [];
    const ids = [...rowsOf(from.el), ...rowsOf(to.el)].map((r) => r.id);
    if (ids.some((id) => !id)) fails.push(`id 없는 항목 ${ids.filter((id) => !id).length}개(바람 0)`);
    if (new Set(ids).size !== ids.length) fails.push(`겹친 id ${ids.join(',')}`);
    if (ids.some((id) => /\s/.test(id))) fails.push(`빈칸 든 id ${ids.join(',')}`);
    const acts: string[] = [];
    to.onActivate = (k) => acts.push(`${k}(고름 ${to.selection().join(',') || '없음'})`);
    to.el.focus();
    key('End');
    key('Enter');
    state(fails, '변환 대상 End 뒤 Enter(고름 그대로)', 'D E', []);
    if (acts.join(' ') !== 'D E(고름 없음)') fails.push(`여러 개 목록 Enter: onActivate ${acts.join(' ') || '없음'}(바람 D E(고름 없음) — 열쇠 하나만 옮기는 더블클릭 일, 고름은 그대로)`);
    state(fails, '변환 시작(건드리지 않음)', null, [], from.el);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});
