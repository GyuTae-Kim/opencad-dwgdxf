// @vitest-environment jsdom
/**
 * 571차: 고른 상태를 클래스로만 나타내던 두 자리 — 화면 읽기에 알리는 상태 속성을 클래스와 함께(WCAG 4.1.2 이름·역할·값).
 * 가) 디자인센터 내용 목록(role=listbox, aria-multiselectable=true)의 항목(role=option)은 고른 항목에 class sel만 붙고 aria-selected가 없어
 *     화면 읽기가 무엇을 골랐는지 몰랐다. 그릴 때(renderContent)와 고름이 바뀔 때(click — 그냥·Ctrl 더함·Shift 범위·Ctrl 풂) 모두
 *     sel과 같은 aria-selected(고른 것 true·안 고른 것 false — ARIA listbox 여러 개 고르기 꼴).
 * 나) 색 고르기 격자(단추 「색상 n」)는 고른 색을 class on으로만 보였다 — 이 저장소 토글 단추 꼴(상태 막대 405차·휴대폰 재기 254차:
 *     on과 aria-pressed를 함께)대로 aria-pressed를 on과 같게. 위 「고른 색」 글(colorText)은 이미 고른 색을 글로 보여 그대로.
 * 화면·명령행·엔진·글꼴은 가짜(562차 dcvalues562 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { tableKey } from '../../src/core/model';
import { registerDesignCenterCommands } from '../../src/app/designcenter';
import { pickColor } from '../../src/app/ui/colorpick';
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

/** 도면층 0 말고 셋을 더 둔 새 도면(여러 개 고르기·범위를 셀 줄) */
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

const rows = () => [...document.querySelectorAll<HTMLElement>('.dc-content [role="option"]')];
const nameOf = (r: HTMLElement) => r.querySelector('[translate="no"]')?.textContent ?? '';
const row = (n: string) => rows().find((r) => nameOf(r) === n)!;
/** 왼쪽 누름(내용 줄은 mousedown으로 고른다 — 409차) */
const press = (r: HTMLElement, mods: { ctrlKey?: boolean; shiftKey?: boolean } = {}) =>
  r.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0, ...mods }));

/** 한 걸음: 고른 줄(class sel)이 바람과 같은지(시험 전제)와, 모든 항목의 aria-selected가 sel과 같은 true/false인지 */
function check(fails: string[], step: string, want: Set<string>): void {
  const sel = rows().filter((r) => r.classList.contains('sel')).map(nameOf);
  const wantList = rows().map(nameOf).filter((n) => want.has(n));
  if (sel.join(',') !== wantList.join(',')) fails.push(`${step}: 고른 줄(class sel) ${sel.join(',') || '없음'}(시험 전제 — 바람 ${wantList.join(',') || '없음'})`);
  const off = rows().filter((r) => r.getAttribute('aria-selected') !== (r.classList.contains('sel') ? 'true' : 'false'));
  if (off.length) {
    const shown = off.map((r) => `${nameOf(r)}=${r.getAttribute('aria-selected')}(sel ${r.classList.contains('sel')})`).join(' ');
    fails.push(`${step}: aria-selected가 class sel과 다른 항목 ${off.length}/${rows().length} — ${shown}`);
  }
}

describe('가) 디자인센터 내용 목록 — 고른 항목의 aria-selected(571차)', () => {
  it('처음 그림·그냥 누름·Ctrl 더함·Shift 범위·Ctrl 풂·다시 그림 모두 aria-selected가 class sel과 같음(true/false)', async () => {
    const h = app();
    void h.app.run('ADCENTER');
    await vi.waitFor(() => expect(document.querySelector('.dc-tree .n'), '디자인센터(시험 전제)').not.toBeNull());
    const docNode = () => document.querySelector<HTMLElement>('.dc-tree .n:not(.k)');
    if (docNode()?.getAttribute('aria-expanded') !== 'true') docNode()?.click();
    const kind = await vi.waitFor(() => {
      const k = [...document.querySelectorAll<HTMLElement>('.dc-tree .n.k')].find((n) => n.firstElementChild?.textContent === DEF_KIND_LABEL.layer);
      expect(k, `디자인센터 「${DEF_KIND_LABEL.layer}」 종류 줄(시험 전제)`).toBeTruthy();
      return k!;
    });
    kind.click();
    await vi.waitFor(() => expect(NAMES.every((n) => rows().some((r) => nameOf(r) === n)), `도면층 줄 ${NAMES.join('·')}(시험 전제)`).toBe(true));
    const fails: string[] = [];
    const list = document.querySelector('.dc-content');
    if (list?.getAttribute('role') !== 'listbox' || list.getAttribute('aria-multiselectable') !== 'true') {
      fails.push(`내용 목록 역할 ${list?.getAttribute('role')}·여러 개 ${list?.getAttribute('aria-multiselectable')}(시험 전제 — listbox·true)`);
    }
    check(fails, '처음 그림', new Set());
    press(row('A'));
    check(fails, '그냥 누름 A', new Set(['A']));
    press(row('C'), { ctrlKey: true });
    check(fails, 'Ctrl 누름 C(더함)', new Set(['A', 'C']));
    const names = rows().map(nameOf);
    const [lo, hi] = [names.indexOf('A'), names.indexOf('C')].sort((a, b) => a - b);
    const range = new Set(names.slice(lo, hi + 1));
    press(row('A'), { shiftKey: true });
    check(fails, 'Shift 누름 A(C부터 범위)', range);
    if (!range.has('B')) fails.push(`범위 ${[...range].join(',')}에 B 없음(시험 전제 — 줄 차례 ${names.join(',')})`);
    press(row('B'), { ctrlKey: true });
    range.delete('B');
    check(fails, 'Ctrl 누름 B(풂)', range);
    // 다시 그림: 도면 줄을 접으면 나무와 내용을 다시 그린다(고름은 그대로 — renderContent 길)
    const before = rows()[0];
    docNode()?.click();
    await vi.waitFor(() => expect(rows()[0], '도면 줄 접기 뒤 내용 다시 그림(시험 전제)').not.toBe(before));
    check(fails, '다시 그림(도면 줄 접기)', range);
    expect(fails).toEqual([]);
  });
});

describe('나) 색 고르기 격자 — 고른 색 단추의 aria-pressed(571차)', () => {
  it('처음(색 1)·격자 누름·색인 번호 칸·ByLayer(고른 격자 색 없음)·다시 누름 모두 aria-pressed가 class on과 같음 — 고른 색 글·확인 값은 그대로', async () => {
    cleanups.push(dropDialogs);
    const p = pickColor({ aci: 1 }, { allowBy: true });
    const d = await vi.waitFor(() => {
      const back = [...document.querySelectorAll<HTMLElement>('.dialog-back')].at(-1);
      expect(back?.querySelector('.aci-grid'), '색 선택 대화 상자(시험 전제)').toBeTruthy();
      return back!;
    });
    const cells = () => [...d.querySelectorAll<HTMLButtonElement>('.aci-grid button')];
    const cell = (aci: number) => cells().find((c) => c.dataset.aci === String(aci))!;
    const button = (label: string) => [...d.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === label);
    const fails: string[] = [];
    const check = (step: string, want: number | null) => {
      const on = cells().filter((c) => c.classList.contains('on')).map((c) => c.dataset.aci);
      if (on.join(',') !== (want === null ? '' : String(want))) fails.push(`${step}: 고른 격자 색(class on) ${on.join(',') || '없음'}(시험 전제 — 바람 ${want ?? '없음'})`);
      const off = cells().filter((c) => c.getAttribute('aria-pressed') !== (c.classList.contains('on') ? 'true' : 'false'));
      if (off.length) {
        const shown = off.slice(0, 3).map((c) => `${c.getAttribute('aria-label')}=${c.getAttribute('aria-pressed')}(on ${c.classList.contains('on')})`).join(' ');
        fails.push(`${step}: aria-pressed가 class on과 다른 단추 ${off.length}/${cells().length} — 앞 셋 ${shown}`);
      }
    };
    check('처음(색 1)', 1);
    cell(5).click();
    check('격자 누름 색상 5', 5);
    const aci = d.querySelector<HTMLInputElement>('input[aria-label="색인 번호"]')!;
    aci.value = '200';
    aci.dispatchEvent(new Event('change', { bubbles: true }));
    check('색인 번호 칸 200', 200);
    const byLayer = button('ByLayer');
    if (!byLayer) fails.push('ByLayer 단추 없음(시험 전제)');
    byLayer?.click();
    check('ByLayer(고른 격자 색 없음)', null);
    cell(7).click();
    check('격자 누름 색상 7', 7);
    // 위 「고른 색」 글은 그대로(이미 고른 색을 글로 보임 — 571차는 바꾸지 않음)
    if (!d.querySelector('[aria-labelledby="cp-picked"] b')?.textContent) fails.push('고른 색 글 없음(시험 전제)');
    const ok = button('확인');
    if (!ok) fails.push('확인 단추 없음(시험 전제)');
    ok?.click();
    const got = ok ? await p : null;
    if (got?.aci !== 7) fails.push(`확인 뒤 고른 색 ${got?.aci}(바람 7)`);
    expect(fails).toEqual([]);
  });
});
