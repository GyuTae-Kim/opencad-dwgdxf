/**
 * 360차: 입력 칸 이름표·안내(WCAG 3.3.2 Labels or Instructions — STEP 247·SKP 250차와 같은 일).
 * 사용자가 값을 넣는 칸마다 보이는 이름표나 안내가 있어야 한다(placeholder만이면 넣는 순간 사라진다 — 리드가 적어 둔 기준).
 * (1) 명령행: 물음 글(.cmd-prompt — 「점 지정 또는 [윈도우(W)/…]:」)이 입력 칸의 보이는 이름표 겸 안내다. 전에는 입력 칸 이름이 늘 「명령 입력」이고
 *     물음 글에 잇는 속성이 없었다 — 이제 입력 칸의 aria-describedby가 물음 글을 가리킨다(이름 「명령 입력」은 그대로, 빈 물음이면 설명도 빈다).
 * (2) 보이는 이름표가 div 줄 안 글이라 칸에 이름이 없던 대화 상자 줄(선종류 관리자 셋·RENAME 기존 이름·QSELECT 다섯)을 label로 감싸
 *     보이는 글이 접근 이름이 된다(줄 모양은 그대로 — .form-row는 요소와 상관없이 grid). form() 길(부르는 곳 76)도 같은 꼴을 지킨다.
 * (3) 소스 셈: 칸을 만드는 자리(리드 grep 꼴)·placeholder 자리 수를 파일마다 고정하고(표 밖 새 자리면 실패), 360차에 보고 둔 placeholder만 칸을 목록으로 둔다.
 *     placeholder 글을 바로 단 칸(h(…, { placeholder: '…' }))은 같은 줄에 aria-label이 있어야 한다(자리 글이 유일한 이름이 되지 않게).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeMenu, form } from '../../src/app/ui/dom';
import { makeApp, settle } from '../polish/real-app';
const { JSDOM } = createRequire(import.meta.url)('jsdom');

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 대화 상자는 진짜(칸과 이름표를 본다), 토스트만 가짜
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));

afterEach(async () => {
  closeMenu();
  await settle();
  vi.unstubAllGlobals();
});

const stubDom = () => {
  const dom = new JSDOM('<!doctype html><html lang="ko"><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"></header><div id="cmd"></div></div></body></html>', {
    url: 'https://gyutae-kim.github.io/opencad-dwgdxf/',
  });
  const w = dom.window as unknown as Record<string, unknown>;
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

const press = (el: Element, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const closeAll = async () => {
  for (const d of [...document.querySelectorAll<HTMLElement>('.dialog')].reverse()) press(d, 'Escape');
  await settle();
};
const dialogNamed = (title: string): HTMLElement => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => d.getAttribute('aria-label') === title)!;

/** 접근 이름 어림(이 시험의 칸 꼴만): aria-labelledby → aria-label → 감싼 label 글(칸 빼고) → placeholder → title */
const nameOf = (el: HTMLElement): string => {
  const by = el.getAttribute('aria-labelledby');
  if (by) return by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ').trim();
  const al = el.getAttribute('aria-label');
  if (al) return al;
  const lab = el.closest('label');
  if (lab) {
    const c = lab.cloneNode(true) as HTMLElement;
    for (const x of c.querySelectorAll('input, select, textarea, datalist')) x.remove();
    const t = (c.textContent ?? '').trim();
    if (t) return t;
  }
  return el.getAttribute('placeholder') || el.getAttribute('title') || '';
};
/** 보이는 이름표 글(span)이 든 줄의 칸: 그 칸의 접근 이름이 보이는 글에서 온다 */
const rowField = (box: HTMLElement, label: string): { row: HTMLElement; field: HTMLElement; name: string } => {
  const span = [...box.querySelectorAll<HTMLElement>('.form-row > span')].find((s) => s.textContent === label);
  expect(span, label).toBeTruthy();
  const row = span!.parentElement!;
  const field = row.querySelector<HTMLElement>('input, select, textarea')!;
  expect(field, label).toBeTruthy();
  return { row, field, name: nameOf(field) };
};

describe('입력 칸의 보이는 이름표·안내가 칸에 이어진다(WCAG 3.3.2 — 360차)', () => {
  it('명령행: 입력 칸의 aria-describedby가 물음 글을 가리키고 이름은 「명령 입력」 그대로, 빈 물음이면 물음 글이 숨고 설명도 빈다', async () => {
    stubDom();
    // 이 파일은 다른 시험을 위해 명령행을 가짜로 바꿔 끼우므로 진짜 명령행을 따로 받는다
    const { CommandLine } = await vi.importActual<typeof import('../../src/app/commandline')>('../../src/app/commandline');
    const cmd = new CommandLine(document.getElementById('cmd')!, { submit() {}, cancel() {}, suggest: () => [], keyword() {}, repeat() {} });
    const input = document.querySelector<HTMLInputElement>('.cmd-input')!;
    const prompt = document.querySelector<HTMLElement>('.cmd-prompt')!;
    expect(prompt.id).not.toBe('');
    expect(input.getAttribute('aria-describedby')).toBe(prompt.id);
    cmd.setPrompt('첫 번째 점 지정 또는 [윈도우(W)/이전(P)]:');
    const described = document.getElementById(input.getAttribute('aria-describedby')!)!;
    expect(described).toBe(prompt);
    expect([described.hidden, described.textContent]).toEqual([false, '첫 번째 점 지정 또는 [윈도우(W)/이전(P)]:']);
    expect(nameOf(input)).toBe('명령 입력');
    // 빈 물음(명령을 기다릴 때): 물음 글이 숨고 비며 자리 글 「명령 입력」(360차에 보고 둔 것 — 「명령:」 물음을 늘 두면 줄 모양이 바뀜)
    cmd.setPrompt('');
    expect([prompt.hidden, prompt.textContent, input.placeholder, input.getAttribute('aria-describedby')]).toEqual([true, '', '명령 입력', prompt.id]);
    // 명령행이 둘이어도 물음 글 id는 겹치지 않는다
    const host2 = document.createElement('div');
    document.body.append(host2);
    new CommandLine(host2, { submit() {}, cancel() {}, suggest: () => [], keyword() {}, repeat() {} });
    expect(host2.querySelector('.cmd-prompt')!.id).not.toBe(prompt.id);
    expect(host2.querySelector('.cmd-input')!.getAttribute('aria-describedby')).toBe(host2.querySelector('.cmd-prompt')!.id);
  });

  it('선종류 관리자: 현재 선종류·전역 축척·현재 객체 축척 칸의 이름이 줄의 보이는 글이다', async () => {
    stubDom();
    const h = makeApp();
    const { registerTableCommands } = await import('../../src/app/tables');
    registerTableCommands(h.app);
    void h.app.run('LINETYPE');
    await settle();
    const box = dialogNamed('선종류 관리자');
    expect(box).toBeTruthy();
    for (const label of ['현재 선종류', '전역 축척(LTSCALE)', '현재 객체 축척']) {
      const { row, field, name } = rowField(box, label);
      expect([row.tagName, field.closest('label') === row, name], label).toEqual(['LABEL', true, label]);
    }
    await closeAll();
  });

  it('RENAME: 기존 이름 칸의 이름이 보이는 「기존 이름(O):」이다(전에는 자리 글 「기존 이름(* ? 와일드카드)」뿐)', async () => {
    stubDom();
    const h = makeApp();
    const { registerUtil2MiscCommands } = await import('../../src/app/util2-misc');
    registerUtil2MiscCommands(h.app);
    void h.app.run('RENAME');
    await settle();
    const box = dialogNamed('이름 바꾸기');
    expect(box).toBeTruthy();
    const { row, field, name } = rowField(box, '기존 이름(O):');
    expect([row.tagName, field.getAttribute('placeholder'), name]).toEqual(['LABEL', '기존 이름(* ? 와일드카드)', '기존 이름(O):']);
    await closeAll();
  });

  it('QSELECT: 적용 위치·객체 유형·특성·연산자·값 칸의 이름이 줄의 보이는 글이다(전에는 고르기 넷이 이름 없음, 값은 자리 글뿐)', async () => {
    stubDom();
    const h = makeApp();
    const { registerUtil2SelectCommands } = await import('../../src/app/util2-select');
    registerUtil2SelectCommands(h.app);
    void h.app.run('QSELECT');
    await settle();
    const box = dialogNamed('신속 선택');
    expect(box).toBeTruthy();
    for (const label of ['적용 위치', '객체 유형', '특성', '연산자', '값']) {
      const { row, field, name } = rowField(box, label);
      expect([row.tagName, field.closest('label') === row, name], label).toEqual(['LABEL', true, label]);
    }
    await closeAll();
  });

  it('form() 길: 칸마다 감싼 label의 보이는 글이 이름이고, 꼴 예시 자리 글은 이름이 되지 않는다', async () => {
    stubDom();
    const asked = form('시험 상자', [
      { key: 'url', label: '파일 또는 웹 페이지 이름', type: 'text', value: '', placeholder: 'https://…' },
      { key: 'n', label: '개수', type: 'number', value: 1 },
      { key: 'k', label: '종류', type: 'select', value: 'a', options: [{ value: 'a', label: '가' }] },
      { key: 'c', label: '켜기', type: 'check', value: false },
    ]);
    const box = [...document.querySelectorAll<HTMLElement>('.dialog')].pop()!;
    for (const label of ['파일 또는 웹 페이지 이름', '개수', '종류', '켜기']) {
      const { row, field, name } = rowField(box, label);
      expect([row.tagName, field.closest('label') === row, name], label).toEqual(['LABEL', true, label]);
    }
    press(box, 'Escape');
    expect(await asked).toBeNull();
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
const count = (re: RegExp, only?: (f: string) => boolean): Record<string, number> => {
  const got: Record<string, number> = {};
  for (const [f, s] of sources()) {
    if (only && !only(f)) continue;
    const n = s.split('\n').filter((l) => re.test(l)).length;
    if (n) got[f] = n;
  }
  return got;
};

/** 칸을 만드는 줄(리드 grep 꼴 — 셈 밖 파일 고르기·선택자 줄·주석·MTEXT 본문도 그대로 센다; 360차 progress 표 1·2가 자리마다 판정) */
const FIELD = /h\('(input|select|textarea)'|createElement\('(input|select|textarea)'\)|contenteditable/;
const FIELDS: Record<string, number> = {
  'app/annoscale-palette.ts': 2,
  'app/annoscale-ui.ts': 1,
  'app/annot2-leader.ts': 1,
  'app/annot2-misc.ts': 3,
  'app/arctext.ts': 3,
  'app/assocarray-ui.ts': 2,
  'app/autosave.ts': 1,
  // 790차 다섯: 파일 고르기(숨김 — 단추가 연다), 줄 고르기(이름 = 파일 이름), 규칙 칸과 켜고 끄는 네모(보이는 label이 감쌈), 고르기(aria-label)
  'app/batch-ui.ts': 5,
  // 791차 셋: 파일 고르기(숨김 — 단추가 연다), 거르기 · 차례 고르기와 짝 고르기(aria-label). 796차 하나: 해치 · 특성의 네모(보이는 label이 감쌈)
  'app/compareset-ui.ts': 4,
  // 793차 셋: 파일 고르기(숨김 — 단추가 연다), 점검할 갈래의 네모와 고르기(보이는 label이 감쌈). 799차 넷: 줄마다의 고르는 네모(aria-label), 잠긴 도면층 · 갈래째 고르기의 네모와 옮길 도면층 · 글꼴 고르기(보이는 label이 감쌈)
  'app/checkset-ui.ts': 7,
  // 795차 여섯: 파일 고르기(숨김 — 단추가 연다), 보낼 도면 고르기(이름 = 파일 이름), 새 이름과 규칙(aria-label), 켜고 끄는 네모(보이는 label이 감쌈) · 고르기(aria-label)
  'app/sendset-ui.ts': 6,
  // 797차 둘: 도면 고르기(보이는 label이 감쌈 — 번호와 이름), 용지 · 색 · 파일 형식(보이는 label이 감싸고 aria-label도 같은 글)
  'app/modelsheets-ui.ts': 2,
  // 798차 넷: 고르기들과 나누는 방향, 용도 · 층, 도면층(모두 보이는 label이 감싸거나 aria-label)
  // 821차 +3: 대지의 넓이, 연면적에 넣을 층의 네모 칸, 도면층을 나눌지 — 보이는 글을 품은 label 안
  'app/basis-ui.ts': 7,
  // 794차 일곱: 파일 고르기(숨김 — 단추가 연다), 도면 고르기(이름 = 파일 이름), 단위와 배율(aria-label), 켜고 끄는 네모 · 고르기 · 글 칸(보이는 label이 감쌈)
  'app/qtyset-ui.ts': 8,
  // 792차 열: 파일 고르기 둘(숨김 — 단추가 연다), 줄 고르기 둘(이름 = 파일 · 배치 이름), 표의 칸(aria-label = 태그), 블록 · 바꿀 곳 · 켜고 끄는 네모와 채울 속성 · 값(보이는 label이 감쌈)
  // 796차 둘: 칸을 찍을 도면(보이는 label이 감쌈), 자리표 파일 고르기(숨김 — 단추가 연다)
  // 801차 아홉: 배치 한꺼번에 만들기의 고르기 일곱과 글 칸을 만드는 함수와 네모 — 모두 보이는 label이 감싸거나 aria-label이 있다
  'app/layoutset-ui.ts': 9,
  // 800차: 두 말 도면 — 파일 고르기 셋은 숨긴 칸이고, 나머지는 label이나 aria-labelledby · aria-label로 이름이 있다
  'app/wordset-ui.ts': 11, // 807차 +1: 용어집 파일을 고르는 숨은 칸(「용어집 들이기…」가 부른다). 801차 +1: 원문을 자리마다 나누는 칸(보이는 label)
  'app/titleset-ui.ts': 12,
  // 796차 둘: 칸 고르기(보이는 label), 그 칸의 글 고르기(aria-label = 칸의 이름)
  'app/titlepick-ui.ts': 2,
  'app/blkcmds-palette.ts': 3,
  'app/blkcmds-xref.ts': 1,
  'app/cadstandards.ts': 2,
  'app/commandline.ts': 1,
  // 797차 하나: 비교할 공간(aria-label)
  'app/compare-ui.ts': 10,
  'app/comparelist-panel.ts': 1,
  'app/constraints.ts': 3,
  'app/copytolayer.ts': 1,
  'app/ctblib.ts': 1,
  'app/dimstyle.ts': 7,
  'app/drawingfiles.ts': 1,
  'app/dynblock.ts': 2,
  'app/editcmds2-image.ts': 1,
  'app/editcmds2-qp.ts': 4,
  'app/express-draw.ts': 1,
  'app/fieldcmds.ts': 6,
  'app/filecmds-layout.ts': 4,
  'app/i18n.ts': 3,
  'app/layerfilter-ui.ts': 9,
  // 783차: 범위와 단위 고르기(aria-label)
  'app/layerqty-panel.ts': 2,
  'app/layerstate-ui.ts': 5,
  'app/laytrans.ts': 1,
  'app/laywalk.ts': 2,
  'app/mgr-ui.ts': 5,
  'app/mlinecmds.ts': 5,
  'app/options.ts': 1,
  'app/pdfimport.ts': 1,
  'app/polar-addlist.ts': 1,
  'app/refedit-ui.ts': 5,
  'app/refs.ts': 1,
  // 777차: 방 이름(aria-label, 자리 글 「이름 없음」은 이름이 아니다). 779차: 앞 목록 고르기(aria-label)
  'app/roompanel.ts': 2,
  // 802차: 평면 치수 — 고르기와 거리와 켜는 칸은 감싼 label, 표의 칸은 aria-label(쪽 · 줄)
  'app/plandim-ui.ts': 3,
  // 803차: 점 번호 — 고르기와 글과 켜는 칸은 감싼 label, 목록의 칸은 aria-label(그 점의 번호), 숨긴 파일 칸은 단추가 부른다
  'app/pointset-ui.ts': 5,
  // 804차: 배관 · 배선 수량 — 고르기와 수의 칸은 감싼 label이나 aria-label(기호의 높이), 켜는 칸은 감싼 label, 이름의 칸은 aria-label
  'app/runqty-ui.ts': 4,
  // 808차: 개정 표시의 그림 — 배치 고르기(aria-label). 기호 세기 — 켜는 칸은 감싼 label이나 aria-label(그 기호의 이름), 단위는 감싼 label, 이름의 칸은 aria-label
  'app/revisepic.ts': 1,
  // 809차 하나 더: 바꿀 블록 고르기(aria-label). 부호와 일람표 — 켜는 칸은 감싼 label, 열 고르기와 같은 층의 수는 aria-label(표나 도면의 이름을 든다)
  'app/symbolcount-ui.ts': 4,
  // 810차: 주차 구획 — 고르는 칸과 수와 글은 감싼 label이나 aria-label(그 종류나 구역의 이름), 켜는 칸은 감싼 label
  'app/parking-ui.ts': 5,
  // 811차: 계단 — 고르는 칸과 수와 이름과 켜는 칸은 모두 감싼 label
  'app/stairs-ui.ts': 5,
  // 812차: 관로 — 고르는 칸과 수와 기울기와 번호는 모두 감싼 label
  'app/sewer-ui.ts': 4,
  // 813차: 철근 — 고르는 칸과 수와 글은 모두 감싼 label
  'app/rebar-ui.ts': 3,
  // 815차: 보 · 기둥 물량 — 고르는 칸과 수는 모두 감싼 label
  'app/frame-ui.ts': 2,
  'app/steel-ui.ts': 4,
  // 816차: 벽 물량 — 고르는 칸 · 수 · 이름 · 도면층은 모두 감싼 label. 마감재마다 더하기의 도면과 같은 이름도
  'app/wallqty-ui.ts': 5,
  // 818차: 물량 내역서 — 고르는 칸 · 수 · 글 · 체크는 모두 감싼 label, 공종의 이름 · 단가표 · 파일은 aria-label
  'app/bill-ui.ts': 7,
  // 833차: 두 판의 물량 견주기 — 고르는 칸과 수는 모두 감싼 label
  'app/billdiff-ui.ts': 2,
  // 834차: 평면에서 IFC 만들기 — 고르는 칸 · 수 · 이름 · 체크는 모두 감싼 label. 835차 +1: 바닥을 뚫을 데의 체크도
  'app/bim-ui.ts': 5,
  // 819차: 방의 전개도 — 고르는 칸 · 수 · 체크는 모두 감싼 label
  'app/elev-ui.ts': 4,
  // 820차: 타일 나누기 — 위와 같다
  'app/tile-ui.ts': 3,
  // 822차: 전기 회로 — 위와 같다
  'app/circuit-ui.ts': 5,
  // 823차: 조도 계산 — 위와 같다
  'app/light-ui.ts': 5,
  // 824차: 판의 고르기 · 수 · 켜고 끄기 · 볼 것의 이름. 모두 곁의 글이 이름이고, 기호마다의 거리 칸은 aria-label
  'app/cover-ui.ts': 4,
  // 817차: 기초 · 슬래브 물량 — 고르는 칸 · 수 · 도면층은 모두 감싼 label
  'app/slab-ui.ts': 3,
  // 827차: 지붕 물량 — 고르는 칸 · 수와 물매의 글 · 켜고 끄기 · 도면층은 모두 감싼 label
  'app/roof-ui.ts': 4,
  // 828차: 포장 · 경계석 물량 — 고르는 칸 · 수와 이름의 글 · 켜고 끄기 · 도면층은 모두 감싼 label. 면마다의 자재는 aria-label
  'app/pave-ui.ts': 4,
  // 829차: 방수 · 단열 · 미장 물량 — 위와 같다. 벽과 문 · 창마다의 칸은 aria-label. 속성 번호의 창은 모두 감싼 label
  'app/coat-ui.ts': 4,
  // 830차: 천장 나누기 — 위와 같다. 기구의 크기 칸은 aria-label
  'app/ceil-ui.ts': 5,
  'app/attseq.ts': 3,
  'app/roomstuff-ui.ts': 2,
  'app/checkcross-ui.ts': 3,
  // 805차: 지반 — 고르기와 수와 켜는 칸은 감싼 label, 파일 칸은 숨기고 단추가 연다
  'app/terrain-ui.ts': 4,
  // 806차: 개정 표시 — 글과 수와 고르기와 켜는 칸은 감싼 label, 구름을 빼는 네모는 감싼 label(그 구름의 말), 도면마다의 내용은 aria-label
  'app/reviseset-ui.ts': 8,
  // 787차: 높이 칸 — 셋은 감싼 label, 줄마다의 것은 aria-label
  // 817차: 창호표에서 읽기(체크)와 창호표가 든 도면 — 모두 감싼 label
  'app/roomfin-ui.ts': 3,
  // 778차: 벽과 틈 설정 — 단위·막을 틈·안쪽 도형·끊긴 선·도면층마다 하나는 감싼 label, 도면층 찾기는 aria-label
  'app/roomset.ts': 7,
  'app/shxfonts.ts': 1,
  'app/tablecell-palette.ts': 4,
  'app/tablecmds.ts': 4,
  'app/tables.ts': 4,
  'app/textedit/dom.ts': 1,
  'app/textedit/editor.ts': 7,
  'app/textedit/palette.ts': 6,
  'app/textedit/styledlg.ts': 12,
  'app/transmit.ts': 4,
  'app/ui/colorpick.ts': 2,
  'app/ui/dom.ts': 5,
  'app/ui/mobileview.ts': 1,
  'app/ui/palettes.ts': 9,
  'app/ui/shell.ts': 5,
  'app/util2-select.ts': 2,
  'app/util2-ui.ts': 3,
  'app/xcompare.ts': 1,
};
/** placeholder 줄(src/app — 칸에 다는 자리 20 + 번역층 속성 목록 2·형 정의 1·함수 머리 1) */
const PLACEHOLDERS: Record<string, number> = {
  'app/aliasedit.ts': 1,
  // 798차: 용도와 층의 보기(이름은 aria-label과 보이는 label)
  'app/basis-ui.ts': 1,
  'app/blkcmds-palette.ts': 1,
  'app/commandline.ts': 3,
  'app/editcmds2-qp.ts': 1,
  'app/hyperlink.ts': 1,
  'app/i18n.ts': 2,
  'app/layerfilter-ui.ts': 2,
  // 803차: 글자 높이의 짐작한 값(감싼 label), 실제 좌표의 축(aria-label), 점의 설명(aria-label)
  'app/pointset-ui.ts': 3,
  // 810차: 비워 두면 쓰일 값(머리글 · 이어서 매기기 · 글자 높이)과 크기의 이름을 붙일 칸 — 모두 label이나 aria-label이 있다
  'app/parking-ui.ts': 3,
  // 811차: 비워 두면 쓰일 값(셈한 챌판의 수 · 디딤판 · 첫 구간의 몫 · 글자 높이) — 감싼 label이 있다
  'app/stairs-ui.ts': 2,
  // 819차: 비운 칸에 흐리게 보이는 함께 쓰는 높이 — 칸의 이름은 label이다
  'app/elev-ui.ts': 1,
  // 820차: 비웠을 때의 높이(0 · 천장)와 여유 — 위와 같다
  'app/tile-ui.ts': 1,
  // 822차: 비웠을 때의 역률(1)과 오르내리는 길이와 예비의 수(0) — 위와 같다
  'app/circuit-ui.ts': 1,
  // 823차: 비웠을 때 쓰는 값(함께 쓰는 값 · 배광 파일에 적힌 값 · 사이의 절반 · 확산) — 위와 같다
  'app/light-ui.ts': 1,
  'app/cover-ui.ts': 2,
  // 827차: 비워 두면 쓰일 값(함께 쓰는 물매와 처마 높이)과 물매를 적는 보기 — 감싼 label이 있다
  'app/roof-ui.ts': 1,
  // 828차: 이름을 비워 두면 쓰일 이름 — 감싼 label이 있다
  'app/pave-ui.ts': 1,
  // 829차: 비워 두면 쓰일 높이와 이름 — 감싼 label이나 aria-label이 있다
  'app/coat-ui.ts': 1,
  // 830차: 비워 두면 쓰일 그림의 크기와 이름과 0 — 감싼 label이나 aria-label이 있다
  'app/steel-ui.ts': 1,
  'app/ceil-ui.ts': 1,
  // 812차: 비워 두면 쓰일 값(셈한 관 바닥 · 지반에서 읽은 높이 · 정하지 않은 구간의 기울기) — 감싼 label이 있다
  'app/sewer-ui.ts': 2,
  // 813차: 비워 두면 쓰일 값(표의 단위 무게 · 이음 길이를 모름 · 글자 높이) — 감싼 label이 있다
  'app/rebar-ui.ts': 2,
  // 804차: 기호의 높이(aria-label)
  'app/runqty-ui.ts': 1,
  // 806차: 비우면 무엇이 되는지(다음 번호 · 쓰던 블록 · 저절로 · 모두의 내용)
  'app/reviseset-ui.ts': 5,
  'app/laytrans.ts': 1,
  'app/laywalk.ts': 1,
  // 801차: 더 끌 도면층의 보기(이름은 보이는 label)
  'app/layoutset-ui.ts': 1,
  // 787차: 줄마다의 천장 높이 칸에 목록의 높이를 자리 글로(이름은 aria-label)
  'app/roomfin-ui.ts': 1,
  'app/roompanel.ts': 1,
  'app/roomset.ts': 2,
  'app/sysvars.ts': 1,
  'app/tablecell-palette.ts': 1,
  'app/textedit/palette.ts': 2,
  'app/ui/dom.ts': 2,
  'app/ui/palettes.ts': 3,
  'app/util2-ui.ts': 2,
};
/** util2-ui textInput(값, 자리 글)의 둘째 인자 */
const HINT = /textInput\('[^']*',\s*'/;
const HINTS: Record<string, number> = { 'app/util2-misc.ts': 4, 'app/util2-select.ts': 3 };
/**
 * 360차에 보고 둔 placeholder만 칸(보이는 이름표를 더하면 칸 배치가 바뀌어 고치지 않음 — progress 표 2 C2·P1~P10).
 * 고치면 여기서 빼고 표를 고친다. 줄은 앞뒤 빈칸까지 그대로(QSELECT·FILTER의 값 칸은 들여쓰기로 가른다)
 */
const PLACEHOLDER_ONLY: [string, string][] = [
  ['app/commandline.ts', "    this.input.placeholder = '명령 입력';"],
  ['app/aliasedit.ts', "  search.placeholder = '별칭 또는 명령 검색';"],
  ['app/sysvars.ts', "  search.placeholder = '이름 또는 설명 검색';"],
  ['app/blkcmds-palette.ts', "    this.filter = h('input', { type: 'search', placeholder: '이름 필터(* ? 사용 가능)', 'aria-label': '블록 이름 필터' }) as HTMLInputElement;"],
  // 445차: 도면층 찾기 칸에 autocapitalize·autocorrect off(화면 자판 첫 글자 대문자·자동 고침 끔)를 더함 — 이름은 그대로 aria-label
  ['app/ui/palettes.ts', "    const search = h('input', { class: 'search', placeholder: '도면층 이름 찾기', value: this.layerFilter, 'aria-label': '도면층 찾기', autocapitalize: 'off', autocorrect: 'off' });"],
  // 393차: 두 칸에 autocapitalize off(화면 자판 첫 글자 대문자 끔)를, 445차: autocorrect off(자동 고침 끔)를 더함 — 이름은 그대로 aria-label
  ['app/textedit/palette.ts', "  const find = h('input', { class: 'search', placeholder: '찾을 문자 (Enter)', 'aria-label': '찾을 문자', autocapitalize: 'off', autocorrect: 'off', 'data-field': 'find-query' }) as HTMLInputElement;"],
  ['app/textedit/palette.ts', "  const rep = h('input', { class: 'search', placeholder: '대치할 문자', 'aria-label': '대치할 문자', autocapitalize: 'off', autocorrect: 'off', style: 'margin-top:4px', 'data-field': 'find-replace' }) as HTMLInputElement;"],
  ['app/util2-misc.ts', "      const input = textInput('', '식 입력 — 예: (12+3)*2, sin(30), 25mm+1in, dist([0,0],[3,4])');"],
  ['app/util2-misc.ts', "      const varName = textInput('', '변수 이름');"],
  ['app/util2-select.ts', "  const valueIn = textInput('', '값');"],
];

describe('입력 칸·placeholder 자리 표(360차 — 표 밖 새 자리면 실패)', () => {
  it('칸을 만드는 자리(379줄·98파일)와 placeholder 자리(59줄)·textInput 자리 글(7)이 파일마다 360차 표와 같고, 보고 둔 placeholder만 칸이 그대로 있다', () => {
    const all = sources();
    // 눈멀지 않음: src를 읽었다
    expect(all.length).toBeGreaterThan(300);
    const fields = count(FIELD);
    expect(Object.values(fields).reduce((x, y) => x + y, 0)).toBe(379);
    expect(fields).toEqual(FIELDS);
    const ph = count(/placeholder/, (f) => f.startsWith('app/'));
    expect(Object.values(ph).reduce((x, y) => x + y, 0)).toBe(59);
    expect(ph).toEqual(PLACEHOLDERS);
    expect(count(HINT)).toEqual(HINTS);
    const src = new Map(all);
    for (const [f, line] of PLACEHOLDER_ONLY) expect(src.get(f)!.split('\n'), `${f}: ${line.trim()}`).toContain(line);
  });

  it('자리 글을 바로 단 칸(h(…, { placeholder: \'…\' }))은 같은 줄에 aria-label이 있다 — 자리 글이 유일한 이름이 되지 않게', () => {
    const bad: string[] = [];
    let seen = 0;
    for (const [f, s] of sources()) {
      for (const l of s.split('\n')) {
        // form() 칸 정의(hyperlink 'https://…' 등)는 form이 이름표·aria-label을 단다 — 칸을 바로 만드는 줄만
        if (!/h\('(input|textarea)'/.test(l) || !/placeholder: '[^']+'/.test(l)) continue;
        seen++;
        if (!l.includes("'aria-label'")) bad.push(`${f}: ${l.trim()}`);
      }
    }
    expect(seen).toBeGreaterThanOrEqual(6);
    expect(bad).toEqual([]);
  });
});
