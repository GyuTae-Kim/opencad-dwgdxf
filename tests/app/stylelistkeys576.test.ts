// @vitest-environment jsdom
/**
 * 576차: 치수 스타일 관리자(DIMSTYLE)·문자 스타일(STYLE) 상자의 스타일 목록(role=listbox, 하나 고르기)을 키보드로 — 575차 PickList 하나 고르기 꼴
 * (W3C APG listbox: 고름이 초점을 따름 — WCAG 2.1.1 키보드·4.1.2).
 * 전에는 목록이 Tab으로 초점을 받아도(tabindex 0) F2(이름 바꾸기)·Delete(삭제) 말고는 키 처리가 없어(575차 셈) 키보드만 쓰는 사람은 다른 스타일을 고를 수 없었고,
 * 「현재로 설정」·「수정...」·「삭제」·F2·Delete를 상자를 연 때 고른 스타일(현재 스타일)에만 쓸 수 있었다.
 * 가) 치수 스타일 관리자: 초점이 오면 고른 줄이 활성(aria-activedescendant = 목록 안 option의 id — 줄마다 있고 겹치지 않고 빈칸 없음)·
 *     ↑↓·Home/End가 고름을 옮김(끝에서 돌지 않음 — 누름과 같은 길: 설명 글이 따라감)·기본 동작(굴림)을 막음·보이게 스크롤(block nearest)·
 *     <스타일 재지정> 줄도 고름·누름도 활성·거르기로 다시 그려도 같은 이름이면 같은 id(고른 줄이 숨으면 활성 지움 — ↓는 첫 줄부터)·
 *     F2 = 키보드로 고른 스타일 이름 바꾸기·Delete = 그 스타일 삭제 물음(그대로 — 대조)
 * 나) 문자 스타일: 같은 꼴(높이 칸이 따라감)·고친 채 화살표면 누름처럼 먼저 물음(「아니오」 뒤 옮김)·F2·Delete 그대로
 * 화면·명령행·엔진·글꼴은 가짜(565차 dimscale565·575차 picklistkeys575 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { tableKey, type CadDocument } from '../../src/core/model';
import { registerDimStyleCommands } from '../../src/app/dimstyle';
import { registerTableCommands } from '../../src/app/tables';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 미리보기 캔버스(jsdom에는 getContext가 없어 처음부터 null — dimscale565 꼴)·scrollIntoView(없어 부른 요소·인자를 적는 가짜 — picklistkeys575 꼴) */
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

/** 시험이 끝난 뒤 명령·상자를 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});

function app(setup: (doc: CadDocument) => void) {
  const h = makeApp(setup);
  registerDimStyleCommands(h.app);
  registerTableCommands(h.app);
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  });
  return h;
}
type Harness = ReturnType<typeof app>;

/** 도면 글 표지(ft — 첫 강한 방향 격리 U+2068 … U+2069; 날 글자를 시험 글에 넣지 않는다) */
const FSI = String.fromCharCode(0x2068);
const PDI = String.fromCharCode(0x2069);
const OV = '<스타일 재지정>';
const backs = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')];
const rowsOf = (L: Element) => [...L.querySelectorAll<HTMLElement>('[role="option"]')];
/** 줄 이름: 도면 글 안 이름(없으면 줄 글 — <스타일 재지정>) */
const nameOf = (r: Element | null | undefined): string => {
  const t = r?.textContent ?? '';
  const a = t.indexOf(FSI);
  const b = t.indexOf(PDI, a + 1);
  return a >= 0 && b > a ? t.slice(a + 1, b) : t.trim() || '없음';
};
const rowOf = (L: Element, n: string) => rowsOf(L).find((r) => nameOf(r) === n);
/** 키 — 실제 키보드처럼 지금 초점 요소가 받는다. 돌려준 값 false = 기본 동작을 막음 */
const key = (k: string, mods: KeyboardEventInit = {}) =>
  document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...mods }));

/** 명령을 열고 그 상자의 스타일 목록(시험 전제 — 줄 min개 이상) */
async function openList(h: Harness, cmd: string, min: number): Promise<{ back: HTMLElement; L: HTMLElement }> {
  void h.app.run(cmd);
  return vi.waitFor(() => {
    const back = backs().at(-1);
    const L = back?.querySelector<HTMLElement>('[role="listbox"][aria-label="스타일"]');
    expect(!!L && rowsOf(L).length >= min, `${cmd} 스타일 목록 ${min}줄 이상(시험 전제)`).toBe(true);
    return { back: back!, L: L! };
  });
}
/** 목록 위에 뜬 둘째 상자(이름 바꾸기·물음) — 안 뜨면 null */
async function sub(main: HTMLElement, text: string): Promise<HTMLElement | null> {
  return vi
    .waitFor(() => {
      const b = backs().at(-1);
      expect(b !== main && (b?.textContent ?? '').includes(text), `「${text}」 상자`).toBe(true);
      return b!;
    })
    .catch(() => null);
}
/** 둘째 상자를 Esc로 닫고(dom.ts 막 keydown) 목록에 초점을 돌린다 */
async function shut(main: HTMLElement, b: HTMLElement, L: HTMLElement): Promise<void> {
  b.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await vi.waitFor(() => expect(backs().at(-1)).toBe(main));
  await settle();
  L.focus();
}

/** 한 걸음: 활성 항목(aria-activedescendant가 가리키는 목록 안 option)과 고른 줄(aria-selected true)이 모두 want(고름이 초점을 따름 — null이면 둘 다 없음)·줄 id */
function state(fails: string[], step: string, L: HTMLElement, want: string | null): void {
  const id = L.getAttribute('aria-activedescendant');
  const el = id ? document.getElementById(id) : null;
  const got = id === null ? null : el && L.contains(el) && el.getAttribute('role') === 'option' ? nameOf(el) : `가리킨 option 없음(id ${id})`;
  if (got !== want) fails.push(`${step}: 활성 항목(aria-activedescendant) ${got ?? '없음'}(바람 ${want ?? '없음'})`);
  const sel = rowsOf(L).filter((r) => r.getAttribute('aria-selected') === 'true').map(nameOf);
  if (sel.join(',') !== (want ?? '')) fails.push(`${step}: 고른 줄 ${sel.join(',') || '없음'}(바람 ${want ?? '없음'})`);
  const ids = rowsOf(L).map((r) => r.id);
  if (ids.some((x) => !x || /\s/.test(x)) || new Set(ids).size !== ids.length) fails.push(`${step}: 줄 id ${ids.map((x) => x || '(없음)').join(',')}(바람 모두 있고 겹치지 않고 빈칸 없음)`);
}
const scrolled = (L: HTMLElement, n: string) => scrolls.some((s) => s.el === rowOf(L, n) && (s.arg as ScrollIntoViewOptions | undefined)?.block === 'nearest');

describe('가) 치수 스타일 관리자 스타일 목록 — 하나 고르기 키보드(576차)', () => {
  it('초점이 오면 고른 줄이 활성·↑↓·Home/End가 고름을 옮김(설명이 따라감)·스크롤·<스타일 재지정> 줄·누름·거르기로 다시 그려도 같은 id·F2·Delete 그대로', async () => {
    const h = app((doc) => {
      const base = [...doc.dimStyles.values()][0]!;
      for (const n of ['A', 'B', 'C D']) doc.dimStyles.set(tableKey(n), { ...structuredClone(base), name: n, handle: '', flags: 0 });
      doc.header.set('$DIMSTYLE', 'B');
      // 머리말 DIMSCALE이 B와 달라 <스타일 재지정> 줄이 B 바로 아래에 선다(dimstyle.ts headerOverrides)
      doc.header.set('$DIMSCALE', 7);
    });
    const { back, L } = await openList(h, 'DIMSTYLE', 4);
    const fails: string[] = [];
    const names = rowsOf(L).map(nameOf);
    if (names[0] !== 'A' || names[names.indexOf('B') + 1] !== OV || !names.includes('C D')) fails.push(`목록 ${names.join(',')}(시험 전제 — 첫 줄 A·B 바로 아래 ${OV}·C D)`);
    if (L.tabIndex !== 0) fails.push(`목록 tabIndex ${L.tabIndex}(시험 전제 — 0)`);
    const last = names.at(-1)!;
    const desc = () => [...back.querySelectorAll('div')].find((d) => !d.children.length && (d.textContent ?? '').startsWith('설명: '))?.textContent ?? '없음';
    const step = (s: string, want: string) => {
      state(fails, s, L, want);
      const head = want === OV ? `설명: ${FSI}B${PDI} + ` : `설명: ${FSI}${want}${PDI}\n`;
      if (!desc().startsWith(head)) fails.push(`${s}: 설명 「${desc().split('\n')[0]}」(바람 ${want}의 설명 — 누름과 같은 길)`);
    };
    L.focus();
    step('Tab으로 들어옴(현재 스타일 B를 고른 채)', 'B');
    const idB = rowOf(L, 'B')?.id ?? '';
    scrolls.length = 0;
    const downKept = key('ArrowDown');
    step('↓(B 아래 <스타일 재지정>)', OV);
    if (downKept !== false) fails.push('↓: 기본 동작(굴림)을 막지 않음');
    if (!scrolled(L, OV)) fails.push(`↓: 고른 줄을 보이게 스크롤하지 않음(바람 scrollIntoView({ block: 'nearest' }) — 부름 ${scrolls.length})`);
    key('ArrowDown');
    step('↓(C D)', 'C D');
    key('End');
    step('End', last);
    key('ArrowDown');
    step('끝에서 ↓(돌지 않음)', last);
    key('Home');
    step('Home', 'A');
    key('ArrowUp');
    step('처음에서 ↑(돌지 않음)', 'A');
    rowOf(L, 'C D')?.click();
    step('마우스 누름 「C D」(누른 줄이 활성)', 'C D');
    key('ArrowUp');
    step('누른 뒤 ↑', OV);
    key('ArrowUp');
    step('↑ 한 번 더', 'B');
    // 거르기 「사용 중인 스타일」(현재 스타일 B와 재지정만): A를 고른 채면 고른 줄이 숨어 활성을 지우고, ↓는 첫 줄부터 — 다시 그려도 B는 같은 id
    key('Home');
    step('Home(A)', 'A');
    const filterSel = back.querySelector<HTMLSelectElement>('select[aria-label="리스트"]');
    const setFilter = (v: string) => {
      if (!filterSel) return void fails.push('거르기 칸 없음(시험 전제)');
      filterSel.value = v;
      filterSel.dispatchEvent(new Event('change', { bubbles: true }));
    };
    setFilter('used');
    if (rowsOf(L).map(nameOf).join(',') !== `B,${OV}`) fails.push(`거르기 뒤 목록 ${rowsOf(L).map(nameOf).join(',')}(시험 전제 — B·${OV})`);
    state(fails, '거르기 「사용 중인 스타일」(고른 A가 숨음 — 활성 지움)', L, null);
    key('ArrowDown');
    step('고른 줄이 안 보일 때 ↓(첫 줄)', 'B');
    if (!idB || rowOf(L, 'B')?.id !== idB) fails.push(`거르기로 다시 그림: B id ${idB || '없음'} → ${rowOf(L, 'B')?.id || '없음'}(바람 같음)`);
    setFilter('all');
    step('거르기 「모든 스타일」(B 그대로)', 'B');
    // F2·Delete(그대로): 키보드로 고른 C D에
    key('ArrowDown');
    key('ArrowDown');
    step('↓↓(C D)', 'C D');
    key('F2');
    const ren = await sub(back, '이름 바꾸기');
    if (!ren) fails.push('F2: 이름 바꾸기 상자가 열리지 않음');
    else {
      const v = ren.querySelector('input')?.value;
      if (v !== 'C D') fails.push(`F2: 이름 바꾸기 칸 「${v}」(바람 C D — 키보드로 고른 스타일)`);
      await shut(back, ren, L);
    }
    key('Delete');
    const del = await sub(back, '치수 스타일 - 삭제');
    if (!del) fails.push('Delete: 삭제 물음이 열리지 않음');
    else {
      if (!(del.textContent ?? '').includes(`${FSI}C D${PDI}`)) fails.push(`Delete: 물음 「${del.textContent}」(바람 C D — 키보드로 고른 스타일)`);
      await shut(back, del, L);
    }
    if (!h.doc.dimStyles.has(tableKey('C D'))) fails.push('Esc로 닫은 삭제 물음이 C D를 지움');
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

describe('나) 문자 스타일 상자 스타일 목록 — 하나 고르기 키보드(576차)', () => {
  it('같은 꼴(높이 칸이 따라감)·고친 채 화살표면 누름처럼 먼저 물음(「아니오」 뒤 옮김)·F2·Delete 그대로', async () => {
    const HGT: Record<string, string> = { A: '1', B: '2', 'C D': '3', Standard: '4' };
    const h = app((doc) => {
      const std = doc.textStyles.get(tableKey('Standard'))!;
      std.height = 4;
      for (const n of ['A', 'B', 'C D']) doc.textStyles.set(tableKey(n), { ...structuredClone(std), name: n, handle: '', height: Number(HGT[n]) });
      doc.header.set('$TEXTSTYLE', 'B');
    });
    const { back, L } = await openList(h, 'STYLE', 4);
    const fails: string[] = [];
    const names = rowsOf(L).map(nameOf);
    if (names.join(',') !== 'A,B,C D,Standard') fails.push(`목록 ${names.join(',')}(시험 전제 — A·B·C D·Standard)`);
    const height = () => back.querySelector<HTMLInputElement>('input[aria-label="높이"]')?.value ?? '없음';
    /** 고름(select)은 적용 안 한 변경을 묻는 async 길 — 마친 뒤 본다 */
    const step = async (s: string, want: string) => {
      await settle();
      state(fails, s, L, want);
      if (height() !== HGT[want]) fails.push(`${s}: 높이 칸 ${height()}(바람 ${want}의 ${HGT[want]} — 누름과 같은 길)`);
    };
    L.focus();
    await step('Tab으로 들어옴(현재 스타일 B를 고른 채)', 'B');
    scrolls.length = 0;
    const downKept = key('ArrowDown');
    await step('↓', 'C D');
    if (downKept !== false) fails.push('↓: 기본 동작(굴림)을 막지 않음');
    if (!scrolled(L, 'C D')) fails.push(`↓: 고른 줄을 보이게 스크롤하지 않음(바람 scrollIntoView({ block: 'nearest' }) — 부름 ${scrolls.length})`);
    key('End');
    await step('End', 'Standard');
    key('ArrowDown');
    await step('끝에서 ↓(돌지 않음)', 'Standard');
    key('Home');
    await step('Home', 'A');
    key('ArrowUp');
    await step('처음에서 ↑(돌지 않음)', 'A');
    rowOf(L, 'B')?.click();
    await step('마우스 누름 「B」', 'B');
    key('ArrowDown');
    await step('누른 뒤 ↓', 'C D');
    // 높이를 고친 채 ↑: 누름처럼 먼저 묻는다 — 「아니오」면 버리고 B로
    const hIn = back.querySelector<HTMLInputElement>('input[aria-label="높이"]');
    if (hIn) {
      hIn.value = '5';
      hIn.dispatchEvent(new Event('change', { bubbles: true }));
    }
    key('ArrowUp');
    const q = await sub(back, '변경 사항을 저장하시겠습니까?');
    if (!q) fails.push('고친 채 ↑: 적용 안 한 변경 물음이 열리지 않음(누름과 같은 길)');
    else {
      [...q.querySelectorAll('button')].find((b) => b.textContent === '아니오')?.click();
      await vi.waitFor(() => expect(backs().at(-1)).toBe(back));
      L.focus();
    }
    await step('물음에 「아니오」 뒤(B로 옮김)', 'B');
    key('F2');
    const ren = await sub(back, '이름 바꾸기');
    if (!ren) fails.push('F2: 이름 바꾸기 상자가 열리지 않음');
    else {
      const v = ren.querySelector('input')?.value;
      if (v !== 'B') fails.push(`F2: 이름 바꾸기 칸 「${v}」(바람 B — 키보드로 고른 스타일)`);
      await shut(back, ren, L);
    }
    key('ArrowDown');
    await step('↓(C D)', 'C D');
    key('Delete');
    const del = await sub(back, '문자 스타일 - 삭제');
    if (!del) fails.push('Delete: 삭제 물음이 열리지 않음');
    else {
      if (!(del.textContent ?? '').includes(`${FSI}C D${PDI}`)) fails.push(`Delete: 물음 「${del.textContent}」(바람 C D — 키보드로 고른 스타일)`);
      await shut(back, del, L);
    }
    if (!h.doc.textStyles.has(tableKey('C D'))) fails.push('Esc로 닫은 삭제 물음이 C D를 지움');
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});
