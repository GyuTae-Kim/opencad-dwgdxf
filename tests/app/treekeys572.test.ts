// @vitest-environment jsdom
/**
 * 572차: 디자인센터 나무(role=tree)를 키보드로 — W3C APG 나무 꼴(WCAG 2.1.1 키보드·4.1.2 이름·역할·값).
 * 전에는 나무 줄(도면 줄 treeitem level 1·종류 줄 level 2)에 tabindex도 키 처리도 없이 click만 있어, 키보드만 쓰는 사람은 나무에 닿지 못해
 * 종류(도면층·블록·문자 스타일…)를 고를 수 없었고, 고른 종류 줄은 class on만이라 화면 읽기가 고른 종류를 몰랐다.
 * 가) 로빙 tabindex — 나무에 Tab 한 자리(고른 종류 줄만 0, 나머지 -1 — 나무 상자는 tabindex 없음)·고른 종류 줄 aria-selected true·다른 종류 줄 false·
 *     도면 줄은 붙이지 않음(누르면 펼침만 바꾸고 고름이 없는 줄)
 * 나) ↑↓ 보이는 줄 사이(끝에서 돌지 않음)·Home/End·→ 닫힌 도면 줄 펼침/펼친 줄은 첫 종류 줄로·← 종류 줄은 도면 줄로/펼친 도면 줄은 접음 —
 *     초점과 Tab 자리가 함께 옮겨 감. Alt·Ctrl·⌘·Shift와 함께면 넘김(tabKeyTarget·387차 꼴)
 * 다) Enter·Space — 종류 줄은 누름과 같게 고름(내용이 그 종류로)·도면 줄은 펼침 바꿈. 다시 그린 뒤 초점은 같은 줄(preventScroll — 570차 꼴)·
 *     나무 줄 Enter는 창 keydown(고른 항목 넣기)으로 올라가지 않음(탭 줄 260차 꼴)·Esc는 그대로 창을 닫음
 * 화면·명령행·엔진·글꼴은 가짜(571차 selstate571 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { tableKey } from '../../src/core/model';
import { registerDesignCenterCommands } from '../../src/app/designcenter';
import { DEF_KIND_LABEL } from '../../src/edit/layertools/clone';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 디자인센터 미리보기 캔버스 — jsdom에는 getContext가 없어(알림을 찍고 null) 처음부터 null(dcvalues562 꼴) */
const undo: (() => void)[] = [];
beforeAll(() => {
  const proto = HTMLCanvasElement.prototype;
  const had = Object.getOwnPropertyDescriptor(proto, 'getContext');
  Object.defineProperty(proto, 'getContext', { configurable: true, writable: true, value: () => null });
  undo.push(() => (had ? Object.defineProperty(proto, 'getContext', had) : Reflect.deleteProperty(proto, 'getContext')));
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

/** 도면층 0 말고 셋을 더 둔 새 도면(도면층 종류를 고른 뒤 내용을 셀 줄) */
const NAMES = ['A', 'B', 'C'];
function app() {
  const h = makeApp((doc) => {
    const base = doc.layers.get('0')!;
    for (const n of NAMES) doc.layers.set(tableKey(n), { ...base, name: n });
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

const items = () => [...document.querySelectorAll<HTMLElement>('.dc-tree [role="treeitem"]')];
const isDoc = (r: Element) => r.getAttribute('aria-level') === '1';
const kindRow = (label: string) => items().find((r) => !isDoc(r) && r.firstElementChild?.textContent === label);
const name = (r: Element | null | undefined): string => {
  if (!r) return '없음';
  if (!r.closest('.dc-tree')) return r === document.body ? 'body' : r.tagName.toLowerCase();
  return isDoc(r) ? `도면 줄(펼침 ${r.getAttribute('aria-expanded')})` : `「${r.firstElementChild?.textContent}」 줄`;
};
const contentNames = () => [...document.querySelectorAll('.dc-content [role="option"] [translate="no"]')].map((e) => e.textContent ?? '');
/** 키 — 실제 키보드처럼 지금 초점 요소가 받는다(at을 주면 그 요소에서 난 키). 돌려준 값 false = 기본 동작을 막음 */
const key = (k: string, mods: KeyboardEventInit = {}, at: Element | null = document.activeElement) =>
  at?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...mods }));

/** 한 걸음: Tab 한 자리(tabIndex 0인 나무 줄이 정확히 하나 — want면 그 줄, 나무 상자는 tabindex 없음)·aria-selected(종류 줄은 class on과 같은 true/false, 도면 줄은 없음) */
function state(fails: string[], step: string, want?: Element): void {
  const stops = items().filter((r) => r.tabIndex === 0);
  if (stops.length !== 1) fails.push(`${step}: Tab 한 자리(tabIndex 0인 나무 줄) ${stops.length}개 — ${stops.map(name).join(' ') || '없음'}(바람 1)`);
  else if (want && stops[0] !== want) fails.push(`${step}: Tab 자리 ${name(stops[0])}(바람 ${name(want)})`);
  const tree = document.querySelector('.dc-tree');
  if (tree?.hasAttribute('tabindex')) fails.push(`${step}: 나무 상자 tabindex ${tree.getAttribute('tabindex')}(바람 없음 — 줄이 Tab 자리)`);
  const bad = items().filter((r) => r.getAttribute('aria-selected') !== (isDoc(r) ? null : r.classList.contains('on') ? 'true' : 'false'));
  if (bad.length) fails.push(`${step}: aria-selected가 바람과 다른 줄 ${bad.length}/${items().length} — ${bad.map((r) => `${name(r)}=${r.getAttribute('aria-selected')}`).join(' ')}`);
}
/** 초점이 바람 줄인지 */
function at(fails: string[], step: string, want: Element | undefined): void {
  if (!want) fails.push(`${step}: 바람 줄 없음(시험 전제)`);
  else if (document.activeElement !== want) fails.push(`${step}: 초점 ${name(document.activeElement)}(바람 ${name(want)})`);
}
/** 디자인센터를 열고 첫 도면 줄이 펼쳐져 그 종류 줄이 보일 때까지 */
async function open(kind: string): Promise<void> {
  const h = app();
  void h.app.run('ADCENTER');
  await vi.waitFor(() => expect(document.querySelector('.dc-tree [role="treeitem"]'), '디자인센터 나무(시험 전제)').not.toBeNull());
  if (items()[0]?.getAttribute('aria-expanded') !== 'true') items()[0]?.click();
  await vi.waitFor(() => expect(kindRow(kind), `나무 「${kind}」 종류 줄(시험 전제)`).toBeTruthy());
}

describe('가)·나) 디자인센터 나무 — Tab 한 자리·고른 종류 줄 aria-selected·화살표 옮김(572차)', () => {
  it('처음 Tab 자리는 고른 종류 줄 하나·고른 종류 줄만 aria-selected true(도면 줄 없음)·↑↓·Home/End·→←가 APG 나무 꼴로 초점과 Tab 자리를 옮김', async () => {
    await open(DEF_KIND_LABEL.block);
    const fails: string[] = [];
    const tree = document.querySelector('.dc-tree');
    if (tree?.getAttribute('role') !== 'tree') fails.push(`나무 역할 ${tree?.getAttribute('role')}(시험 전제 — tree)`);
    const picked = items().filter((r) => r.classList.contains('on'));
    if (picked.length !== 1 || picked[0] !== kindRow(DEF_KIND_LABEL.block)) fails.push(`고른 종류 줄(class on) ${picked.map(name).join(' ') || '없음'}(시험 전제 — 처음은 「${DEF_KIND_LABEL.block}」)`);
    const n = items().length;
    const s = items().indexOf(kindRow(DEF_KIND_LABEL.block)!);
    if (n < 4 || s < 1 || s > n - 2) fails.push(`나무 줄 ${n}·「${DEF_KIND_LABEL.block}」 자리 ${s}(시험 전제 — 도면 줄 밑 종류 줄 여럿, 고른 줄 아래에 줄이 있음)`);
    state(fails, '처음 그림', kindRow(DEF_KIND_LABEL.block));
    kindRow(DEF_KIND_LABEL.block)?.focus();
    at(fails, 'Tab으로 나무에 들어옴(고른 종류 줄에 초점)', items()[s]);
    key('ArrowDown');
    at(fails, '↓', items()[s + 1]);
    state(fails, '↓ 뒤', items()[s + 1]);
    key('ArrowUp');
    at(fails, '↑', items()[s]);
    key('End');
    at(fails, 'End', items()[n - 1]);
    key('ArrowDown');
    at(fails, '끝에서 ↓(돌지 않음)', items()[n - 1]);
    key('Home');
    at(fails, 'Home', items()[0]);
    state(fails, 'Home 뒤', items()[0]);
    key('ArrowUp');
    at(fails, '처음에서 ↑(돌지 않음)', items()[0]);
    key('ArrowRight');
    at(fails, '펼친 도면 줄에서 →(첫 종류 줄로)', items()[1]);
    key('ArrowRight');
    at(fails, '종류 줄에서 →(그대로)', items()[1]);
    key('ArrowLeft');
    at(fails, '종류 줄에서 ←(도면 줄로)', items()[0]);
    key('ArrowLeft');
    if (items()[0]?.getAttribute('aria-expanded') !== 'false' || items().length !== 1) fails.push(`펼친 도면 줄에서 ←: 펼침 ${items()[0]?.getAttribute('aria-expanded')}·줄 ${items().length}(바람 false·1 — 접음)`);
    at(fails, '접은 뒤 초점(다시 그린 도면 줄)', items()[0]);
    state(fails, '접은 뒤', items()[0]);
    key('ArrowLeft');
    at(fails, '닫힌 도면 줄에서 ←(그대로)', items()[0]);
    key('ArrowRight');
    if (items()[0]?.getAttribute('aria-expanded') !== 'true' || items().length !== n) fails.push(`닫힌 도면 줄에서 →: 펼침 ${items()[0]?.getAttribute('aria-expanded')}·줄 ${items().length}(바람 true·${n} — 펼침)`);
    at(fails, '펼친 뒤 초점(다시 그린 도면 줄)', items()[0]);
    // 수정 키와 함께면 넘김(Alt+← 브라우저 뒤로 등 — tabKeyTarget·387차 꼴)
    key('ArrowDown', { altKey: true });
    key('ArrowDown', { shiftKey: true });
    at(fails, 'Alt+↓·Shift+↓(넘김)', items()[0]);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

describe('다) 디자인센터 나무 — Enter·Space로 고름·펼침, 다시 그린 뒤 같은 줄 초점, 창 Enter·Esc(572차)', () => {
  it('종류 줄 Enter·Space는 누름과 같게 고르고, 도면 줄 Enter·Space는 펼침을 바꾸며, 초점은 다시 그린 같은 줄(preventScroll) — 나무 줄 Enter는 창으로 올라가지 않고 Esc는 창을 닫음', async () => {
    await open(DEF_KIND_LABEL.layer);
    const fails: string[] = [];
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    cleanups.push(() => focus.mockRestore());
    // 키보드로 「도면층」 종류 줄까지: Tab 자리 → Home → ↓
    items().find((r) => r.tabIndex === 0)?.focus();
    key('Home');
    const li = items().indexOf(kindRow(DEF_KIND_LABEL.layer)!);
    for (let i = 0; i < li; i++) key('ArrowDown');
    at(fails, `Home 뒤 ↓ ${li}번(「${DEF_KIND_LABEL.layer}」 줄)`, kindRow(DEF_KIND_LABEL.layer));
    focus.mockClear();
    const enterKept = key('Enter');
    const got = contentNames();
    if (!NAMES.every((x) => got.includes(x))) fails.push(`종류 줄 Enter: 내용 ${got.join(',') || '없음'}(바람 도면층 ${NAMES.join('·')} 포함 — 「${DEF_KIND_LABEL.layer}」 고름)`);
    if (!kindRow(DEF_KIND_LABEL.layer)?.classList.contains('on')) fails.push(`종류 줄 Enter: 고른 줄 ${items().filter((r) => r.classList.contains('on')).map(name).join(' ') || '없음'}(바람 「${DEF_KIND_LABEL.layer}」)`);
    if (enterKept !== false) fails.push('종류 줄 Enter: 기본 동작을 막지 않음');
    state(fails, '종류 줄 Enter 뒤', kindRow(DEF_KIND_LABEL.layer));
    at(fails, '종류 줄 Enter 뒤 초점(다시 그린 같은 줄)', kindRow(DEF_KIND_LABEL.layer));
    const last = focus.mock.calls.at(-1)?.[0];
    if (last?.preventScroll !== true) fails.push(`다시 그린 뒤 돌려준 focus 인자 ${JSON.stringify(last ?? null)}(바람 { preventScroll: true } — 같은 자리라 스크롤하지 않음, 570차 꼴)`);
    // 내용에서 A를 고른 채(창 Enter = 고른 항목 넣기가 살아 있는 때) 도면 줄에서 Enter
    const rowA = [...document.querySelectorAll<HTMLElement>('.dc-content [role="option"]')].find((r) => r.querySelector('[translate="no"]')?.textContent === 'A');
    rowA?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
    const panel = document.querySelector<HTMLElement>('.dc-panel')!;
    let reached = 0;
    const seen = (ev: KeyboardEvent) => {
      if (ev.key === 'Enter') reached++;
    };
    panel.addEventListener('keydown', seen);
    items()[0]?.focus();
    key('Enter', {}, items()[0]!);
    if (reached) fails.push(`나무 줄 Enter가 창 keydown까지 올라감 ${reached}번(바람 0 — 창 Enter는 고른 항목 넣기라 나무 Enter와 겹침)`);
    if (items()[0]?.getAttribute('aria-expanded') !== 'false') fails.push(`도면 줄 Enter: 펼침 ${items()[0]?.getAttribute('aria-expanded')}(바람 false — 누름과 같게 접음)`);
    at(fails, '도면 줄 Enter 뒤 초점(다시 그린 같은 줄)', items()[0]);
    const spaceKept = key(' ');
    if (items()[0]?.getAttribute('aria-expanded') !== 'true') fails.push(`도면 줄 Space: 펼침 ${items()[0]?.getAttribute('aria-expanded')}(바람 true — 누름과 같게 펼침)`);
    if (spaceKept !== false) fails.push('도면 줄 Space: 기본 동작(굴림)을 막지 않음');
    at(fails, '도면 줄 Space 뒤 초점(다시 그린 같은 줄)', items()[0]);
    // 종류 줄 Space: 「선종류」 줄까지 ↓ 뒤 Space
    const ti = items().indexOf(kindRow(DEF_KIND_LABEL.linetype)!);
    for (let i = 0; i < ti; i++) key('ArrowDown');
    key(' ');
    if (!kindRow(DEF_KIND_LABEL.linetype)?.classList.contains('on')) fails.push(`종류 줄 Space: 고른 줄 ${items().filter((r) => r.classList.contains('on')).map(name).join(' ') || '없음'}(바람 「${DEF_KIND_LABEL.linetype}」)`);
    state(fails, '종류 줄 Space 뒤', kindRow(DEF_KIND_LABEL.linetype));
    at(fails, '종류 줄 Space 뒤 초점(다시 그린 같은 줄)', kindRow(DEF_KIND_LABEL.linetype));
    panel.removeEventListener('keydown', seen);
    // Esc는 나무가 받지 않는다 — 창이 닫힌다(그대로)
    key('Escape', {}, items()[0]!);
    if (document.querySelector('.dc-panel')) fails.push('나무 줄 Esc: 창이 닫히지 않음(바람 닫힘 — Esc는 나무가 받지 않고 창으로)');
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});
