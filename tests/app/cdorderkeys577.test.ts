// @vitest-environment jsdom
/**
 * 577차: CDORDER(색상별 그리기 순서) 상자의 색 순서 목록(role=listbox, 하나 고르기)을 키보드로 — 576차 스타일 목록 꼴
 * (W3C APG listbox: 고름이 초점을 따름 — WCAG 2.1.1 키보드·4.1.2).
 * 전에는 목록에 tabindex도 키 처리도 없고 줄은 누름만이라(576차 셈) 키보드만 쓰는 사람은 Tab으로 「위로」·「아래로」 단추에 닿아도
 * 옮길 색을 바꿀 수 없어 상자를 연 때 고른 첫 색만 옮길 수 있었다.
 * 가) 목록이 Tab으로 초점을 받음(tabindex 0)·고른 줄이 활성(aria-activedescendant = 목록 안 option의 id — 줄마다 있고 겹치지 않고 빈칸 없음)·
 *     ↑↓·Home/End가 고름을 옮김(끝에서 돌지 않음)·기본 동작(굴림)을 막음·보이게 스크롤(block nearest)·누름도 활성·
 *     「아래로」·「위로」로 옮겨 다시 그려도 활성 항목이 옮겨진 색을 가리킴(색마다 같은 id)·
 *     Alt/Ctrl/⌘+화살표는 새 단축키가 아님(순서·고름 그대로 — 결정 거리)·키보드로 고른 색의 순서가 확인 뒤 명령 결과에 그대로
 * 화면·명령행·엔진·글꼴은 가짜(576차 stylelistkeys576 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MODEL_SPACE, type Entity } from '../../src/core/model';
import { colorKeyLabel } from '../../src/edit/express/cdorder';
import { registerExpressDrawCommands } from '../../src/app/express-draw';
import { line } from '../edit/make';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** scrollIntoView(jsdom에 없어 부른 요소·인자를 적는 가짜 — stylelistkeys576 꼴) */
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

/** 시험이 끝난 뒤 명령·상자를 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});

const TITLE = 'CDORDER - 색상별 그리기 순서';
const backs = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')];
const rowsOf = (L: Element) => [...L.querySelectorAll<HTMLElement>('[role="option"]')];
/** 줄 이름: 앞 번호(「1. 」)를 뺀 색 이름 */
const nameOf = (r: Element | null | undefined): string => (r?.textContent ?? '').replace(/^\d+\.\s*/, '') || '없음';
const rowOf = (L: Element, n: string) => rowsOf(L).find((r) => nameOf(r) === n);
/** 키 — 실제 키보드처럼 지금 초점 요소가 받는다. 돌려준 값 false = 기본 동작을 막음 */
const key = (k: string, mods: KeyboardEventInit = {}) =>
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...mods }));
/** ACI 색 이름(목록 줄·결과 줄과 같은 글 — colorKeyLabel, 한국어 화면) */
const N = (aci: number) => colorKeyLabel(`aci:${aci}`);

/** 한 걸음: 활성 항목(aria-activedescendant가 가리키는 목록 안 option)과 고른 줄(aria-selected true)이 모두 want(고름이 초점을 따름)·줄 id */
function state(fails: string[], step: string, L: HTMLElement, want: string): void {
  const id = L.getAttribute('aria-activedescendant');
  const el = id ? document.getElementById(id) : null;
  const got = id === null ? null : el && L.contains(el) && el.getAttribute('role') === 'option' ? nameOf(el) : `가리킨 option 없음(id ${id})`;
  if (got !== want) fails.push(`${step}: 활성 항목(aria-activedescendant) ${got ?? '없음'}(바람 ${want})`);
  const sel = rowsOf(L).filter((r) => r.getAttribute('aria-selected') === 'true').map(nameOf);
  if (sel.join(',') !== want) fails.push(`${step}: 고른 줄 ${sel.join(',') || '없음'}(바람 ${want})`);
  const ids = rowsOf(L).map((r) => r.id);
  if (ids.some((x) => !x || /\s/.test(x)) || new Set(ids).size !== ids.length) fails.push(`${step}: 줄 id ${ids.map((x) => x || '(없음)').join(',')}(바람 모두 있고 겹치지 않고 빈칸 없음)`);
}
const scrolled = (L: HTMLElement, n: string) => scrolls.some((s) => s.el === rowOf(L, n) && (s.arg as ScrollIntoViewOptions | undefined)?.block === 'nearest');

describe('가) CDORDER 색 순서 목록 — 하나 고르기 키보드(577차)', () => {
  it('Tab으로 초점·고른 줄이 활성·↑↓·Home/End가 고름을 옮김·스크롤·누름·위로/아래로 뒤에도 같은 색을 가리킴·새 단축키 없음·키보드로 고른 순서가 결과에', async () => {
    const h = makeApp();
    registerExpressDrawCommands(h.app);
    cleanups.push(() => {
      h.app.cmd.watchers.clear();
      h.app.cancel(true);
      for (const b of document.querySelectorAll('.dialog-back')) b.remove();
    });
    // 색이 다른 선 넷(빨강 1·노랑 2·초록 3·파랑 5)을 모두 골라 둔 채 명령(고름이 먼저 있으면 그것을 쓴다 — structure428 꼴)
    const owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
    const handles = [1, 2, 3, 5].map((aci, i) => {
      const n = { ...line(0, i, 10, i), color: { aci }, handle: h.st.session.newHandle(), owner } as Entity;
      h.st.session.commit({ label: 'T', ops: [{ kind: 'add', block: MODEL_SPACE, entity: n }] });
      return n.handle;
    });
    h.app.setSelection(handles, 'replace');
    void h.app.run('CDORDER');
    const { back, L } = await vi.waitFor(() => {
      const b = backs().at(-1);
      const list = b?.querySelector(`.dialog[aria-label="${TITLE}"]`) ? b.querySelector<HTMLElement>('[role="listbox"]') : null;
      expect(!!list && rowsOf(list).length === 4, 'CDORDER 색 목록 4줄(시험 전제)').toBe(true);
      return { back: b!, L: list! };
    });
    const fails: string[] = [];
    const names = () => rowsOf(L).map(nameOf).join(',');
    const start = [N(1), N(2), N(3), N(5)].join(',');
    if (names() !== start) fails.push(`목록 ${names()}(시험 전제 — ${start})`);
    if (L.tabIndex !== 0) fails.push(`목록 tabIndex ${L.tabIndex}(바람 0 — Tab으로 닿음)`);
    L.focus();
    if (document.activeElement !== L) fails.push(`목록에 초점을 줄 수 없음(지금 초점 ${document.activeElement?.tagName ?? '없음'})`);
    state(fails, 'Tab으로 들어옴(첫 색을 고른 채)', L, N(1));
    scrolls.length = 0;
    const downKept = key('ArrowDown');
    state(fails, '↓', L, N(2));
    if (downKept !== false) fails.push('↓: 기본 동작(굴림)을 막지 않음');
    if (!scrolled(L, N(2))) fails.push(`↓: 고른 줄을 보이게 스크롤하지 않음(바람 scrollIntoView({ block: 'nearest' }) — 부름 ${scrolls.length})`);
    key('End');
    state(fails, 'End', L, N(5));
    key('ArrowDown');
    state(fails, '끝에서 ↓(돌지 않음)', L, N(5));
    key('Home');
    state(fails, 'Home', L, N(1));
    key('ArrowUp');
    state(fails, '처음에서 ↑(돌지 않음)', L, N(1));
    rowOf(L, N(3))?.click();
    state(fails, `마우스 누름 「${N(3)}」(누른 줄이 활성)`, L, N(3));
    // 순서 옮기기 새 단축키는 없다(결정 거리 — 단추가 기본): Alt/Ctrl/⌘+↓는 순서도 고름도 그대로
    for (const mods of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      L.focus();
      key('ArrowDown', mods);
      const m = Object.keys(mods)[0]!.replace('Key', '');
      if (names() !== start) fails.push(`${m}+↓: 순서 ${names()}(바람 그대로 ${start} — 새 단축키 없음)`);
      state(fails, `${m}+↓(고름 그대로)`, L, N(3));
    }
    // 키보드로 고른 색을 단추로 옮김: ↑로 노랑을 골라 「아래로」 — 활성 항목은 옮겨진 노랑 줄(같은 id)을 가리킨다
    L.focus();
    key('ArrowUp');
    state(fails, '↑(노랑)', L, N(2));
    const idY = rowOf(L, N(2))?.id ?? '';
    const btn = (t: string) => [...back.querySelectorAll('button')].find((b) => b.textContent === t);
    scrolls.length = 0;
    btn('아래로')?.click();
    const moved = [N(1), N(3), N(2), N(5)].join(',');
    if (names() !== moved) fails.push(`「아래로」 뒤 순서 ${names()}(바람 ${moved})`);
    state(fails, '「아래로」 뒤(옮겨진 노랑)', L, N(2));
    if (!idY || rowOf(L, N(2))?.id !== idY) fails.push(`「아래로」로 다시 그림: 노랑 id ${idY || '없음'} → ${rowOf(L, N(2))?.id || '없음'}(바람 같음)`);
    if (!scrolled(L, N(2))) fails.push(`「아래로」: 옮겨진 줄을 보이게 스크롤하지 않음(부름 ${scrolls.length})`);
    // 다시 목록에서 ↓(파랑)·「위로」 세 번 → 파랑이 맨 위
    L.focus();
    key('ArrowDown');
    state(fails, '「아래로」 뒤 ↓(파랑)', L, N(5));
    btn('위로')?.click();
    btn('위로')?.click();
    btn('위로')?.click();
    const top = [N(5), N(1), N(3), N(2)].join(',');
    if (names() !== top) fails.push(`「위로」 세 번 뒤 순서 ${names()}(바람 ${top})`);
    state(fails, '「위로」 세 번 뒤(파랑이 맨 위)', L, N(5));
    // 확인: 명령 결과 줄의 색 순서가 키보드로 바꾼 순서
    btn('확인')?.click();
    const out = await vi
      .waitFor(() => {
        const l = h.out().find((x) => x.includes('색상 순서('));
        expect(l, '결과 줄').toBeTruthy();
        return l!;
      })
      .catch(() => '없음');
    const want = `색상 순서(${[N(5), N(1), N(3), N(2)].join(' > ')})`;
    if (!out.includes(want)) fails.push(`결과 줄 「${out}」(바람 ${want} — 키보드로 바꾼 순서)`);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});
