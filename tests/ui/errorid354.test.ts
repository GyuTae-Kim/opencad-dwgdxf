/**
 * 354차: 입력 오류 알림(WCAG 3.3.1 Error Identification·3.3.3 Error Suggestion — STEP 242차와 같은 일).
 * 사용자가 값을 넣는 칸에 받을 수 없는 값을 넣으면 (1) 오류가 글로 알려지고(색·모양만이 아니라), (2) 그 칸에 이어지며(aria-invalid·aria-describedby),
 * (3) 고칠 길이 알려지면 제안된다(허용 범위·꼴 — 리드가 적어 둔 기준).
 * (1) 입력 대화 상자(ui/dom.ts form — 부르는 곳 69): 숫자 칸에 글을 넣고 Enter → 오류 글(role=alert 「{이름}: 숫자를 입력하십시오.」 — 이름표는 화면 언어, 342차)이
 *     그 칸의 aria-describedby가 되고 그 칸에 aria-invalid="true"·초점. 값 칸(글·수·여러 줄)이 하나뿐인 상자는 확인 글(validate)도 그 칸에 잇고,
 *     값 칸이 여럿인 상자는 validate가 어느 칸인지 돌려주지 않아 잇지 않는다(354차에 보고 둔 것 — 지금을 지킴).
 * (2) 치수 스타일 수정 대화 상자(dimstyle.ts — 7탭 숫자 칸): 전에는 숫자가 아니면 빨간 테두리만(색만) — 이제 칸 줄 아래 오류 글(role=alert, 같은 틀)이
 *     그 칸에 이어지고, 맞는 값을 넣으면 글과 표시가 떨어진다.
 *     (1)(2)는 진짜 번역층(installLocalization — 언어별 주소)으로 한국어·영어·독일어 화면에서 실제 사건(Enter·누르기·change)으로 본다.
 *     화면·명령행·엔진·글꼴·토스트는 가짜(labelinname353 꼴).
 * (3) src에서 값을 받는 칸을 만드는 자리(입력 칸·여러 줄 칸 — 확인 칸·라디오·파일·색·범위는 받을 수 없는 값이 없어 뺌, 고르기 상자는 목록 값만이라 뺌) 수를
 *     파일마다 고정한다 — 새 자리가 생기면 그 칸의 받을 수 없는 값 처리((1)(2)(3))를 보고 이 표의 수를 고친다(351~353차 「표 밖 새 자리」 꼴).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { installLocalization } from '../../src/app/i18n';
import { closeMenu, form } from '../../src/app/ui/dom';
import { translate } from '../../site/i18n.mjs';
import { makeApp, settle } from '../polish/real-app';
const { JSDOM } = createRequire(import.meta.url)('jsdom');

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 대화 상자는 진짜(칸과 오류 글을 본다), 토스트만 가짜
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));

const LANGS = [
  ['ko', ''],
  ['en', 'en/'],
  ['de', 'de/'],
] as const;
type Lang = (typeof LANGS)[number][0];

let dispose: (() => void) | undefined;
afterEach(async () => {
  closeMenu();
  await settle();
  dispose?.();
  dispose = undefined;
  vi.unstubAllGlobals();
});

const stubDom = (path: string) => {
  const dom = new JSDOM('<!doctype html><html lang="ko"><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"></header></div></body></html>', {
    url: `https://gyutae-kim.github.io/opencad-dwgdxf/${path}`,
  });
  const w = dom.window as unknown as Record<string, unknown>;
  // 치수 미리 보기 캔버스는 jsdom에 그리기가 없다(칸만 본다)
  (dom.window.HTMLCanvasElement.prototype as unknown as { getContext: () => null }).getContext = () => null;
  for (const name of ['window', 'document', 'Node', 'NodeFilter', 'Element', 'HTMLElement', 'HTMLButtonElement', 'HTMLInputElement', 'HTMLSelectElement', 'HTMLTextAreaElement', 'HTMLAnchorElement', 'MouseEvent', 'KeyboardEvent', 'MutationObserver', 'location', 'history', 'localStorage', 'CustomEvent'])
    vi.stubGlobal(name, w[name]);
  vi.stubGlobal('getComputedStyle', (el: Element, pseudo?: string) => dom.window.getComputedStyle(el, pseudo));
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  return dom;
};

/** 화면 언어 글(한국어 화면은 원문 그대로) */
const ui = (s: string, l: Lang): string => (l === 'ko' ? s : translate(s, l));
/** 틀 「{0}: 숫자를 입력하십시오.」를 그 언어로 채운 오류 글 — 이름표도 화면 언어(342차) */
const numberError = (label: string, l: Lang): string => ui('{0}: 숫자를 입력하십시오.', l).replace('{0}', ui(label, l));
const press = (el: Element, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
/** 칸에 이어진 오류: aria-invalid, aria-describedby가 가리키는 글의 role과 글 */
const linked = (el: HTMLElement) => {
  const id = el.getAttribute('aria-describedby');
  const note = id ? document.getElementById(id) : null;
  return { invalid: el.getAttribute('aria-invalid'), role: note?.getAttribute('role') ?? null, text: note?.textContent ?? '' };
};
const lastDialog = (): HTMLElement => [...document.querySelectorAll<HTMLElement>('.dialog')].pop()!;
const okButton = (d: HTMLElement) => d.querySelector<HTMLButtonElement>('footer .btn.primary')!;

describe('입력 오류가 글로 알려지고 그 칸에 이어지며 고칠 길을 제안한다(WCAG 3.3.1·3.3.3 — 354차)', () => {
  it.each(LANGS)('%s: 입력 대화 상자(form) — 숫자 칸에 글을 넣고 Enter·값 칸 하나뿐인 상자의 확인 글은 그 칸에 잇는다, 값 칸 여럿인 상자의 확인 글은 잇지 않는다', async (lang, path) => {
    stubDom(path);
    dispose = await installLocalization(document.getElementById('app')!);
    await vi.waitFor(() => expect(document.documentElement.lang).toBe(lang), { timeout: 3000 });

    // (가) 숫자 칸 둘 + 글 칸: 둘째 숫자 칸에 글을 넣고 그 칸에서 Enter
    const asked = form('시험 상자', [
      { key: 'w', label: '폭', type: 'number', value: 1 },
      { key: 'h', label: '높이', type: 'number', value: 1 },
      { key: 'n', label: '설명', type: 'text', value: 'x' },
    ]);
    const box = lastDialog();
    const [w, hgt, n] = [...box.querySelectorAll<HTMLInputElement>('input')] as [HTMLInputElement, HTMLInputElement, HTMLInputElement];
    // 연 뒤 첫 칸 초점(form의 setTimeout)을 먼저 기다린다 — 그 뒤 초점이 옮겨 가는지를 본다
    await vi.waitFor(() => expect(document.activeElement).toBe(w), { timeout: 3000 });
    hgt.value = 'abc';
    press(hgt, 'Enter');
    const err = box.querySelector<HTMLElement>('.form-error')!;
    await vi.waitFor(() => expect(err.textContent).toBe(numberError('높이', lang)), { timeout: 3000 });
    // (1) 글이 바로 읽히는 알림 · (3) 고칠 길(숫자) — 틀 그대로 화면 언어로
    expect(err.getAttribute('role')).toBe('alert');
    // (2) 그 칸에 잇는다: aria-invalid·aria-describedby → 오류 글, 초점은 그 칸으로(다른 칸은 그대로)
    expect(linked(hgt)).toEqual({ invalid: 'true', role: 'alert', text: numberError('높이', lang) });
    expect(document.activeElement).toBe(hgt);
    expect([w.getAttribute('aria-invalid'), w.hasAttribute('aria-describedby'), n.getAttribute('aria-invalid'), n.hasAttribute('aria-describedby')]).toEqual([null, false, null, false]);
    // 고치면 받는다
    hgt.value = '2.5';
    press(hgt, 'Enter');
    expect(await asked).toEqual({ w: 1, h: 2.5, n: 'x' });

    // (나) 값 칸(글)이 하나뿐인 상자(확인 칸은 셈 밖): 확인 글(validate)은 그 칸의 것
    const named = form(
      '이름 상자',
      [
        { key: 'name', label: '새 이름', type: 'text', value: '' },
        { key: 'keep', label: '덮어쓰기', type: 'check', value: false },
      ],
      { validate: (x) => (String(x.name).trim() ? null : '파일 이름을 입력하십시오.') },
    );
    const box2 = lastDialog();
    const name = box2.querySelector<HTMLInputElement>('input:not([type="checkbox"])')!;
    const keep = box2.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    await vi.waitFor(() => expect(document.activeElement).toBe(name), { timeout: 3000 });
    keep.focus();
    okButton(box2).click();
    const err2 = box2.querySelector<HTMLElement>('.form-error')!;
    await vi.waitFor(() => expect(err2.textContent).toBe(ui('파일 이름을 입력하십시오.', lang)), { timeout: 3000 });
    expect(linked(name)).toEqual({ invalid: 'true', role: 'alert', text: ui('파일 이름을 입력하십시오.', lang) });
    expect(document.activeElement).toBe(name);
    expect(keep.hasAttribute('aria-invalid')).toBe(false);
    name.value = 'A';
    okButton(box2).click();
    expect(await named).toEqual({ name: 'A', keep: false });

    // (다) 값 칸이 여럿인 상자: 확인 글(칸 이름이 글에 듦)은 보이고 바로 읽히되, 어느 칸인지 모르므로 칸에 잇지 않는다(354차에 보고 둔 것)
    const two = form(
      '둘 상자',
      [
        { key: 'a', label: '축척', type: 'number', value: 0 },
        { key: 'b', label: '간격', type: 'number', value: 1 },
      ],
      { validate: (x) => (Number(x.a) > 0 && Number(x.b) > 0 ? null : '축척·간격은 0보다 커야 합니다.') },
    );
    const box3 = lastDialog();
    const [a, b] = [...box3.querySelectorAll<HTMLInputElement>('input')] as [HTMLInputElement, HTMLInputElement];
    await vi.waitFor(() => expect(document.activeElement).toBe(a), { timeout: 3000 });
    okButton(box3).click();
    const err3 = box3.querySelector<HTMLElement>('.form-error')!;
    await vi.waitFor(() => expect(err3.textContent).toBe(ui('축척·간격은 0보다 커야 합니다.', lang)), { timeout: 3000 });
    expect(err3.getAttribute('role')).toBe('alert');
    expect([a.hasAttribute('aria-invalid'), b.hasAttribute('aria-invalid')]).toEqual([false, false]);
    press(box3, 'Escape');
    expect(await two).toBeNull();
  });

  it.each(LANGS)('%s: 치수 스타일 수정 — 숫자 칸에 글을 넣으면 색만이 아니라 칸 줄 아래 오류 글(role=alert)이 그 칸에 이어지고, 맞는 값이면 떨어진다', async (lang, path) => {
    const dom = stubDom(path);
    const h = makeApp();
    const { registerDimStyleCommands } = await import('../../src/app/dimstyle');
    registerDimStyleCommands(h.app);
    void h.app.run('DIMSTYLE');
    await settle();
    ([...document.querySelectorAll<HTMLButtonElement>('.dialog button')].find((x) => x.textContent === '수정...') as HTMLButtonElement).click();
    await settle();
    const dlg = [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => d.getAttribute('aria-label')?.startsWith('치수 스타일 수정'))!;
    ([...dlg.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((x) => x.textContent === '기호 및 화살표') as HTMLButtonElement).click();
    const size = dlg.querySelector<HTMLInputElement>('input[aria-label="화살표 크기"]')!;
    const row = size.closest('label');
    expect(row).toBeTruthy();
    dispose = await installLocalization(document.getElementById('app')!);
    await vi.waitFor(() => expect(document.documentElement.lang).toBe(lang), { timeout: 3000 });

    size.value = 'abc';
    size.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    // (1) 글(색만이 아님 — 바로 읽히는 알림) · (2) 그 칸에 잇는다 · (3) 고칠 길(숫자) — 화면 언어 틀
    await vi.waitFor(() => expect(linked(size).text).toBe(numberError('화살표 크기', lang)), { timeout: 3000 });
    expect(linked(size)).toEqual({ invalid: 'true', role: 'alert', text: numberError('화살표 크기', lang) });
    const note = document.getElementById(size.getAttribute('aria-describedby')!)!;
    expect(note.closest('label')).toBe(row);
    // 맞는 값이면 글과 표시가 떨어진다
    size.value = '3';
    size.dispatchEvent(new dom.window.Event('change', { bubbles: true }));
    expect([size.getAttribute('aria-invalid'), size.hasAttribute('aria-describedby'), note.isConnected]).toEqual([null, false, false]);
    // 끝: 위 상자부터 Esc로 닫는다
    for (const d of [...document.querySelectorAll<HTMLElement>('.dialog')].reverse()) press(d, 'Escape');
    await settle();
  });
});

const SRC = new URL('../../src/', import.meta.url);
/** src 아래 .ts 파일(경로는 src/ 뒤) */
const sources = (dir = SRC, out: [string, string][] = []): [string, string][] => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) sources(new URL(`${e.name}/`, dir), out);
    else if (e.name.endsWith('.ts')) {
      const u = new URL(e.name, dir);
      out.push([fileURLToPath(u).split('/src/').pop()!, readFileSync(u, 'utf8')]);
    }
  }
  return out;
};
/** 값을 받는 칸을 만드는 줄: 입력 칸·여러 줄 칸 */
const FIELD_SITE = /h\('input'|h\('textarea'|createElement\('(?:input|textarea)'\)/;
/** 받을 수 없는 값이 없는 칸(확인 칸·라디오·파일·색·범위) */
const NOT_VALUE = /type: '(?:checkbox|radio|file|color|range)'/;
/** 354차 표(칸마다 받을 수 없는 값 처리를 본 자리) — 파일마다 자리 수 */
const SITES: Record<string, number> = {
  'app/annot2-misc.ts': 1,
  // 798차: 근거의 용도 · 층(어떤 글도 받음)과 도면층(쓸 수 없는 이름이면 처음 이름으로 넣는다)
  // 821차 +1: 대지의 넓이 — 읽지 못하면 앞의 값으로 되돌리고 창의 알림 글로 말한다
  'app/basis-ui.ts': 3,
  'app/arctext.ts': 1,
  'app/assocarray-ui.ts': 1,
  // 790차: 여러 도면 바꾸기의 규칙 칸 — 어떤 글이든 받는다(빈 규칙은 하지 않는다)
  'app/batch-ui.ts': 1,
  // 792차: 표제란 고치기의 표의 칸, 채울 값과 찾을 문자 — 어떤 글이든 받는다(숫자가 없는 첫 번호는 오류 줄로 말한다)
  // 801차: 배치 한꺼번에 만들기의 글 칸(만드는 함수 하나) — 쓸 수 없는 글자는 배치 이름에서 바꾸고, 없는 도면층은 줄 아래에 말한다
  'app/layoutset-ui.ts': 1,
  // 800차: 두 말 도면의 옮긴 글(표시가 깨지면 aria-invalid와 aria-describedby로 잇는다)과 용어집의 이름 · 사이의 글(틀린 값이 없다)
  'app/wordset-ui.ts': 3,
  'app/titleset-ui.ts': 2,
  // 795차: 보낼 묶음의 새 이름과 이름의 규칙 — 어떤 글이든 받고, 파일 이름에 쓸 수 없는 글자는 바꾼다. 겹치면 창의 오류 줄이 말한다
  'app/sendset-ui.ts': 2,
  // 794차: 여러 도면 수량의 배율(0보다 큰 수가 아니면 오류 줄로 말하고 앞 값으로 되돌린다)과 찾을 문자 · 이름 거르기(어떤 글이든 받는다)
  'app/qtyset-ui.ts': 2,
  'app/blkcmds-palette.ts': 1,
  'app/commandline.ts': 1,
  'app/compare-ui.ts': 1,
  'app/constraints.ts': 3,
  'app/copytolayer.ts': 1,
  'app/dimstyle.ts': 1,
  'app/dynblock.ts': 1,
  'app/editcmds2-qp.ts': 1,
  'app/fieldcmds.ts': 1,
  'app/filecmds-layout.ts': 1,
  'app/layerfilter-ui.ts': 6,
  'app/layerstate-ui.ts': 1,
  'app/laytrans.ts': 1,
  'app/laywalk.ts': 1,
  'app/mgr-ui.ts': 3,
  'app/mlinecmds.ts': 2,
  'app/polar-addlist.ts': 1,
  // 777차: 방 이름 — 어떤 글도 받아 틀린 값이 없다(비우면 도면의 글로)
  'app/roompanel.ts': 1,
  // 802차: 줄의 거리 — 틀린 수면 앞의 값으로 되돌리고 판의 상태 글로 말한다
  'app/plandim-ui.ts': 1,
  // 803차: 점의 번호 · 좌표 · 자릿수 — 틀린 값이면 앞의 값으로 되돌리고 판의 상태 글로 말한다
  'app/pointset-ui.ts': 1,
  // 804차: 틈 · 할증 · 높이와 이름 — 틀린 값이면 앞의 값으로 되돌리고 판의 상태 글로 말한다
  'app/runqty-ui.ts': 2,
  // 808차: 기호와 구역의 이름 — 비었거나 이미 있으면 앞의 이름으로 되돌리고 판의 상태 글로 말한다
  'app/symbolcount-ui.ts': 1,
  // 810차: 주차 구획의 수와 이름 — 틀리면 앞의 값으로 되돌리고 판의 상태 글로 말한다
  'app/parking-ui.ts': 2,
  // 811차: 계단의 수와 이름 — 틀리면 앞의 값으로 되돌리고 판의 상태 글로 말한다
  'app/stairs-ui.ts': 3,
  // 812차: 관로의 수와 기울기와 번호 — 위와 같다
  'app/sewer-ui.ts': 3,
  // 813차: 철근의 수와 이름과 범위 — 위와 같다
  'app/rebar-ui.ts': 2,
  // 815차: 층고와 피복과 배수의 수 — 위와 같다
  'app/frame-ui.ts': 1,
  'app/steel-ui.ts': 1,
  // 816차: 벽의 높이와 장수의 수(위와 같다), 종류의 이름(틀린 값이 없다)
  'app/wallqty-ui.ts': 2,
  // 818차: 단가와 할증 · 품명과 규격 · 단가표 — 읽지 못하면 앞의 값으로 되돌리거나 그대로 두고 판의 알림 줄에 까닭과 읽지 못한 줄을 말한다
  'app/bill-ui.ts': 3,
  // 833차: 같은 자리로 보는 거리와 옮길 거리 — 읽지 못하면 앞의 값으로 되돌리고 판의 알림 줄에 까닭을 말한다
  'app/billdiff-ui.ts': 1,
  // 834차: 세울 높이의 수와 층의 이름 — 위와 같다. 이름은 틀릴 수 없다
  'app/bim-ui.ts': 2,
  // 819차: 높이 — 읽지 못하면 앞의 값으로 되돌리고 판의 알림 줄에 까닭을 말한다
  'app/elev-ui.ts': 1,
  // 820차: 타일의 크기 · 줄눈 · 높이 · 톱날 · 여유 — 위와 같다
  'app/tile-ui.ts': 1,
  // 822차: 전기 회로의 수와 이름 — 위와 같다
  'app/circuit-ui.ts': 2,
  // 823차: 조도 계산의 수와 조명률 표 — 위와 같다
  'app/light-ui.ts': 3,
  'app/cover-ui.ts': 2,
  // 817차: 버림콘크리트 · 피복 · 정착의 수 — 읽지 못하면 앞의 값으로 되돌리고 판의 알림 줄에 한계를 말한다
  'app/slab-ui.ts': 1,
  // 827차: 처마 높이 · 크기의 수와 물매의 글 — 읽지 못하면 앞의 값으로 되돌리고 판의 알림 줄에 말한다
  'app/roof-ui.ts': 1,
  // 828차: 포장과 경계석의 크기의 수 — 위와 같다
  'app/pave-ui.ts': 1,
  // 829차: 켜와 두께와 높이의 수 — 위와 같다. 속성의 첫 번호는 창의 확인에서 오류 글을 보인다
  'app/coat-ui.ts': 1,
  // 830차: 판의 크기와 거리의 수 — 위와 같다
  'app/ceil-ui.ts': 1,
  'app/attseq.ts': 1,
  // 809차: 같은 층의 수 — 1 ~ 99가 아니면 앞의 값으로 되돌리고 창의 알림 글로 말한다
  'app/checkcross-ui.ts': 1,
  // 805차: 지반의 수 — 틀린 값이면 앞의 값으로 되돌리고 판의 상태 글로 말한다
  'app/terrain-ui.ts': 1,
  // 806차: 개정 표시의 글과 종이의 mm(틀린 값이면 앞의 값으로 되돌리고 창의 상태 글로 말한다), 날짜(지우면 오늘), 도면마다의 내용
  'app/reviseset-ui.ts': 4,
  // 787차: 높이 칸(틀린 값이면 aria-invalid와 까닭 글을 잇는다)
  'app/roomfin-ui.ts': 1,
  // 778차: 막을 틈(틀린 수면 칸 아래 글과 aria-invalid)·도면층 찾기(어떤 글도 받음)
  'app/roomset.ts': 2,
  'app/tablecell-palette.ts': 1,
  'app/tablecmds.ts': 2,
  'app/tables.ts': 2,
  'app/textedit/editor.ts': 2,
  'app/textedit/palette.ts': 3,
  'app/textedit/styledlg.ts': 3,
  'app/transmit.ts': 1,
  'app/ui/colorpick.ts': 1,
  'app/ui/dom.ts': 2,
  'app/ui/palettes.ts': 4,
  'app/util2-ui.ts': 1,
};

describe('값을 받는 칸 자리 표(354차 — 표 밖 새 자리면 실패)', () => {
  it('src에서 값을 받는 칸을 만드는 자리 수가 파일마다 354차 표와 같고, 고친 두 길(form·치수 스타일)은 틀린 칸에 오류 글을 잇는다', () => {
    const got: Record<string, number> = {};
    const all = sources();
    for (const [f, s] of all) {
      const n = s.split('\n').filter((l) => FIELD_SITE.test(l) && !NOT_VALUE.test(l)).length;
      if (n) got[f] = n;
    }
    // 눈멀지 않음: src를 읽었고 자리가 많다
    expect(all.length).toBeGreaterThan(300);
    expect(Object.values(got).reduce((x, y) => x + y, 0)).toBe(116);
    expect(got).toEqual(SITES);
    const src = new Map(all);
    for (const f of ['app/ui/dom.ts', 'app/dimstyle.ts']) {
      expect(src.get(f), f).toContain("setAttribute('aria-invalid', 'true')");
      expect(src.get(f), f).toContain("removeAttribute('aria-invalid')");
    }
  });
});
