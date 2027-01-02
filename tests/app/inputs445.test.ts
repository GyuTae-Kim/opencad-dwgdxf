// @vitest-environment jsdom
/**
 * 445차: 입력 칸 꼴 감사(WCAG 1.3.5 입력 목적 — AA, 휴대폰 자판 꼴은 쓰기 편함·운동 장애 판단 거리; NC 323·STEP 334·SKP 337차와 같은 주제).
 * 표는 docs/CHANGELOG.md 445차 절. 손 떨림·한 손으로 쓰는 사람은 휴대폰 자판의 첫 글자 대문자·자동 고침이 친 값을 바꾸면 다시 고치느라 힘이 든다
 * (iOS는 spellcheck=false여도 자동 고침이 남는다 — 낱말 꼴 명령·별칭·이름이 사전 낱말로 바뀐다).
 *  가) 명령행(진짜 CommandLine): 명령·별칭·물음 글을 친 그대로 — 자동 대문자·자동 고침·자동 완성 끔, spellcheck false, 글 자판.
 *  나) 공용 칸 함수: 대화 상자 form(글·숫자 — 숫자 자판은 288차 꼴, 여러 줄은 사람 글이라 기본), 관리 창 textIn·numIn·areaIn, 익스프레스 textInput.
 *  다) 지시문이 짚은 창: 찾기·대치, 도면층 탭 찾기·제자리 이름, 시스템 변수 창 검색·값, 필드 날짜 형식(대소문자가 뜻), 색 고르기 색인 번호(정수 numeric),
 *      치수 스타일 머리말·꼬리말(「mm」 — 대소문자가 뜻).
 *  라) 1.3.5: 사용자 자신에 관한 정보를 받는 칸(플롯 스탬프 로그인 이름)은 알맞은 autocomplete 토큰, 연 창의 다른 자판 칸에는 개인 정보 토큰이 없다.
 *  마) 소스 표: 자판 칸 자리 수, 자동 대문자를 끈 자리마다 자동 고침도 끔(393차처럼 한쪽만 남지 않게), autocomplete·inputmode 토큰 표,
 *      spellcheck만 끈 자리의 까닭, 판단 거리로 둔 자리(이름·거르개·양수 칸·특성 팔레트 갈래)가 표 그대로.
 * 어긴 것 목록 전체를 메시지로 낸다. 파일 끝에 대화 상자·팔레트를 떼고 명령을 거둔다(앱 시계는 setupFiles가 파일 끝에 비운다 — 공용 규칙 18·19번).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { registerDimStyleCommands } from '../../src/app/dimstyle';
import { fieldDialog } from '../../src/app/fieldcmds';
import { registerPlotStampCommand } from '../../src/app/filecmds-stamp';
import { areaIn, numIn, textIn } from '../../src/app/mgr-ui';
import { registerSysvarCommands } from '../../src/app/sysvars';
import { findPanel, newFindState } from '../../src/app/textedit/palette';
import { pickColor } from '../../src/app/ui/colorpick';
import { form } from '../../src/app/ui/dom';
import { Palette } from '../../src/app/ui/palettes';
import { textInput } from '../../src/app/util2-ui';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

const ROOT = process.cwd();

// ---------------------------------------------------------------------------
// 표
// ---------------------------------------------------------------------------

type Attrs = Record<string, string | null>;
/** 친 그대로 쓰는 글(명령·이름·찾기·코드·식): 자동 대문자·자동 고침 끔 */
const CODE: Attrs = { autocapitalize: 'off', autocorrect: 'off' };
/** 사람 글(여러 줄 설명·메모): 기본 그대로(자동 대문자·고침이 맞을 수 있다) */
const PROSE: Attrs = { autocapitalize: null, autocorrect: null };
/** 사용자 자신에 관한 정보를 받는 칸(이름 → autocomplete 토큰 — WCAG 1.3.5) */
const USER_INFO: Record<string, string> = { '로그인 이름(직접 입력)': 'username' };
/** 사용자 정보로 보이는 이름표 낱말(표 밖이면 실패 — 「하이퍼링크 주소」 같은 URL 칸은 사용자 정보가 아님) */
const PERSONAL = /로그인|이메일|전화|우편|회사|조직|성명/;
/** 자판이 없는 칸(속성 해당 없음) */
const NO_KEYBOARD = new Set(['checkbox', 'radio', 'file', 'color', 'range']);

/** 자동 대문자·자동 고침을 끈 자리(파일마다 — 둘은 늘 같은 수) */
const OFF_SITES: Record<string, number> = {
  // 803차: 점의 번호 · 설명 · 앞글자 · 좌표 · 도면층(표와 파일에 적은 그대로)
  'app/pointset-ui.ts': 1,
  // 804차: 구역과 그린 기호의 이름(표에 적은 그대로), 틈 · 할증 · 높이의 수
  'app/runqty-ui.ts': 2,
  // 818차: 붙여 넣는 단가표, 단가표와 맞추는 품명 · 규격과 공종의 이름 · 돈의 단위(적은 그대로)
  'app/bill-ui.ts': 2,
  // 819차: 천장 · 문 · 창 · 창대의 높이
  'app/elev-ui.ts': 1,
  // 820차: 타일의 크기 · 줄눈 · 두께 · 높이 · 톱날 · 여유
  'app/tile-ui.ts': 1,
  // 822차: 용량 · 전압 · 저항 · 한도의 수와, 분전반의 이름 · 회로 번호 · 번호의 앞말
  'app/circuit-ui.ts': 2,
  // 823차: 밝기 · 광속 · 높이 · 비율의 수와, 붙여 넣는 조명률 표
  'app/light-ui.ts': 3,
  // 824차: 거리와 넓이의 수와, 볼 것의 이름
  'app/cover-ui.ts': 2,
  // 808차: 기호와 구역의 이름(표에 적은 그대로)
  'app/symbolcount-ui.ts': 1,
  // 810차: 주차 구획의 크기와 폭 · 각 · 번호의 수, 종류 · 층 · 구역의 이름(표에 적은 그대로)
  'app/parking-ui.ts': 2,
  // 811차: 계단의 층고와 크기의 수, 계단의 이름(표에 적은 그대로). 812차: 층마다의 층고(수 여럿)
  'app/stairs-ui.ts': 3,
  // 812차: 관로의 수, 단위를 함께 적는 기울기(5‰ · 1:200), 맨홀의 번호(도면에 적은 그대로)
  'app/sewer-ui.ts': 3,
  // 813차: 철근의 수와, 번호 · 부재의 이름 · 「3000 + 4500」처럼 잇는 범위(도면에 적은 그대로)
  'app/rebar-ui.ts': 2,
  // 815차: 층고 · 두께 · 층 · 피복 · 지름의 배의 수(한 자리에서 만든다)
  'app/frame-ui.ts': 1,
  'app/steel-ui.ts': 1,
  // 816차: 높이 · 층 · 장수 · 보드와 스터드의 수(한 자리에서 만든다). 종류의 이름은 자유 글이라 자판을 정하지 않고 자동 고침만 끈다
  'app/wallqty-ui.ts': 2,
  // 817차: 버림콘크리트 · 피복 · 정착의 수(한 자리에서 만든다)
  'app/slab-ui.ts': 1,
  // 827차: 처마 높이 · 크기 · 겹침 · 버림의 수와, 물매의 글(4/10 · 22°), 자재의 이름
  'app/roof-ui.ts': 1,
  // 834차: 높이의 수와 층의 이름
  'app/bim-ui.ts': 2,
  // 828차: 한 장과 한 개의 크기 · 줄눈 · 켜 · 버림의 수와, 자재와 경계석과 켜의 이름
  'app/pave-ui.ts': 1,
  // 829차: 켜와 두께와 드는 양과 높이의 수와 바르는 것의 이름과 단위, 속성의 첫 번호
  'app/coat-ui.ts': 1,
  // 830차: 판의 크기와 거리의 수와 천장재의 이름
  'app/ceil-ui.ts': 1,
  'app/attseq.ts': 1,
  // 805차: 지반의 높이 · 간격 · 기울기 · 축척 · 폭의 수(한 자리에서 만든다)
  'app/terrain-ui.ts': 1,
  // 806차: 개정 표시의 번호 · 내용 · 사람 · 블록(한 자리에서 만든다)과 도면마다의 내용 — 도면에 그대로 적는 글
  'app/reviseset-ui.ts': 2,
  // 798차: 면적 산출 근거의 용도 · 층과 도면층 이름(표와 도면에 적은 그대로)
  // 821차 +1: 대지의 넓이
  'app/basis-ui.ts': 3,
  // 790차: 여러 도면 바꾸기의 찾을 문자 · 블록 이름 · 태그 · 새 값(도면에 친 그대로)
  'app/batch-ui.ts': 1,
  // 792차: 표제란 고치기의 표의 칸, 채울 값과 찾을 문자(도면에 친 그대로)
  'app/titleset-ui.ts': 2,
  // 801차: 배치 한꺼번에 만들기의 자리 이름 · 도면층 · 글의 꼴 · 번호 · 배치 이름(적은 그대로 도면에 들어간다 — 칸을 만드는 함수 하나)
  'app/layoutset-ui.ts': 1,
  // 800차: 두 말 도면의 옮긴 글(표시와 도면의 글 그대로), 용어집의 이름과 사이의 글
  'app/wordset-ui.ts': 3,
  // 795차: 보낼 묶음의 새 이름과 이름의 규칙(파일 이름이 된다 — 적은 그대로)
  'app/sendset-ui.ts': 2,
  // 794차: 여러 도면 수량의 찾을 문자와 이름 거르기(도면에 적힌 그대로)
  'app/qtyset-ui.ts': 1,
  'app/commandline.ts': 1,
  'app/dimstyle.ts': 1,
  'app/fieldcmds.ts': 1,
  'app/mgr-ui.ts': 1,
  // 777차: 방의 이름(EPS·PD 같은 줄임말을 고치거나 첫 글자를 바꾸지 않게)
  'app/roompanel.ts': 1,
  // 778차: 도면층 찾기(이름 그대로)
  'app/roomset.ts': 1,
  'app/textedit/palette.ts': 2,
  'app/ui/dom.ts': 1,
  'app/ui/palettes.ts': 2,
  'app/util2-ui.ts': 1,
};
/** 글로 적은 autocomplete 토큰(파일마다) — 새 개인 정보 토큰이면 표와 USER_INFO를 함께 고친다 */
const AUTOCOMPLETE: Record<string, string[]> = {
  'app/commandline.ts': ['off'],
  'app/filecmds-stamp.ts': ['username'],
  'app/polar-addlist.ts': ['off'],
  // 794차: 여러 도면 수량의 배율과 글 칸(도면마다 다른 값)
  'app/qtyset-ui.ts': ['off', 'off'],
};
/** inputmode 토큰(파일마다 — 288차 꼴: 양수 decimal, 정수 numeric, 음수 칸은 두지 않음) */
const INPUTMODE: Record<string, string[]> = {
  'app/arctext.ts': ['decimal'],
  'app/dimstyle.ts': ['decimal'],
  // 809차: 같은 층의 수
  'app/checkcross-ui.ts': ['numeric'],
  'app/parking-ui.ts': ['numeric', 'decimal'],
  'app/stairs-ui.ts': ['numeric', 'decimal'],
  'app/sewer-ui.ts': ['decimal'],
  'app/rebar-ui.ts': ['decimal'],
  'app/frame-ui.ts': ['decimal'],
  'app/steel-ui.ts': [],
  'app/wallqty-ui.ts': ['decimal'],
  'app/slab-ui.ts': ['decimal'],
  // 827차: 수의 칸은 decimal, 물매와 이름의 칸은 text — 부르는 쪽이 준다
  'app/roof-ui.ts': [],
  // 828차: 수의 칸은 decimal, 이름의 칸은 text — 부르는 쪽이 준다
  'app/pave-ui.ts': [],
  // 829차: 수의 칸은 decimal, 이름과 단위의 칸은 text — 부르는 쪽이 준다. 속성의 첫 번호는 글자가 든다
  'app/coat-ui.ts': [],
  // 830차: 수의 칸은 decimal, 이름의 칸은 text — 부르는 쪽이 준다
  'app/ceil-ui.ts': [],
  'app/attseq.ts': [],
  // 818차: 단가와 할증
  'app/bill-ui.ts': ['decimal'],
  // 833차: 같은 자리로 보는 거리와 옮길 거리
  'app/billdiff-ui.ts': ['decimal'],
  // 834차: 높이의 수(바닥의 높이는 빼기가 들어 글 자판 — 부르는 쪽이 준다)와 층의 이름
  'app/bim-ui.ts': [],
  // 819차: 전개도의 높이
  'app/elev-ui.ts': ['decimal'],
  // 821차: 대지의 넓이의 수
  'app/basis-ui.ts': ['decimal'],
  // 820차: 타일의 수
  'app/tile-ui.ts': ['decimal'],
  // 822차: 용량 · 전압 · 저항 · 한도의 수
  'app/circuit-ui.ts': ['decimal'],
  // 823차: 밝기 · 광속 · 높이 · 비율의 수
  'app/light-ui.ts': ['decimal'],
  // 824차: 거리와 넓이의 수
  'app/cover-ui.ts': ['decimal'],
  'app/layerstate-ui.ts': ['numeric'],
  'app/mgr-ui.ts': ['decimal'],
  // 794차: 도면의 배율(양수)
  'app/qtyset-ui.ts': ['decimal'],
  // 787차: 천장 · 문 · 창의 높이(양수)
  'app/roomfin-ui.ts': ['decimal'],
  'app/roomset.ts': ['decimal'],
  // 802차: 치수 줄의 거리(용지의 mm, 양수)
  'app/plandim-ui.ts': ['decimal'],
  // 803차: 자릿수 · 시작 번호 · 허용 차와 실제 좌표(음수도 있다: 숫자 자판에 빼기가 없는 기기에서는 글 자판으로 바꿔 친다)
  'app/pointset-ui.ts': ['decimal', 'decimal', 'decimal'],
  // 804차: 틈 · 할증 · 기호의 높이
  'app/runqty-ui.ts': ['decimal'],
  // 805차: 지반의 수
  'app/terrain-ui.ts': ['decimal'],
  // 806차: 묶는 거리 · 여유 · 호 · 글자 · 축척
  'app/reviseset-ui.ts': ['decimal'],
  'app/textedit/editor.ts': ['decimal', 'decimal'],
  'app/textedit/styledlg.ts': ['decimal', 'decimal'],
  'app/ui/colorpick.ts': ['numeric'],
  'app/ui/dom.ts': ['decimal'],
};
/** spellcheck만 끄고 자동 고침은 두는 자리(까닭) */
const SPELL_KEEP: Record<string, string> = {
  'app/textedit/editor.ts': '도면 문자(사람 글) — 밑줄만 끔, 자동 대문자·고침은 사람 글에 맞을 수 있다',
  'app/polar-addlist.ts': '각도 단위 꼴 글(도분초·측량 N45dE) — 낱말이 아니다',
};
/** 판단 거리로 둔 자판 칸(파일 · 줄 조각 · 까닭) — 고치면 표에서 빼고 OFF_SITES·INPUTMODE를 고친다 */
const JUDGE: [string, string, string][] = [
  ['app/layerfilter-ui.ts', "h('input', { value: name, 'aria-label': '새 필터 이름' })", '이름 — 표 이름은 대문자 열쇠로 찾아 대소문자를 가리지 않음(393차), 같은 꼴 13자리를 공용 함수로 모으며'],
  ['app/layerfilter-ui.ts', "'aria-label': '필터 이름', style: 'width:260px'", '같은 까닭'],
  ['app/layerfilter-ui.ts', "'aria-label': label, list, title: col.kind", '와일드카드 열 — 같은 까닭'],
  ['app/layerfilter-ui.ts', "placeholder: '도면층 이름 찾기(와일드카드)', 'aria-label': '도면층 찾기'", '같은 까닭'],
  ['app/laytrans.ts', "'aria-label': '선택 필터'", '같은 까닭'],
  ['app/laywalk.ts', "'aria-label': '필터' })", '같은 까닭'],
  ['app/copytolayer.ts', "'aria-label': '대상 도면층'", '같은 까닭'],
  ['app/blkcmds-palette.ts', "'aria-label': '블록 이름 필터'", '같은 까닭(type=search)'],
  ['app/constraints.ts', "'aria-label': '식', value: r.expr", '같은 까닭'],
  ['app/tables.ts', "const lts = h('input', { value: String(st.doc.header.get('$LTSCALE') ?? 1) })", '양수 칸 decimal 없음 — 숫자는 글 자판으로도 친 그대로'],
  ['app/tablecmds.ts', "const el = h('input', { type: 'text', 'aria-label': label, style: FIELD_CSS });", '같은 함수가 설명·색·여백·높이를 함께 만듦'],
  ['app/mlinecmds.ts', "const i = h('input', { type: 'text', 'aria-label': label, style: `${IN_CSS};width:${w}`, disabled: limited });", '같은 함수가 각도(양수)·간격띄우기(음수)·색을 함께'],
  ['app/filecmds-layout.ts', "const el = h('input', { type: 'text' }) as HTMLInputElement;", '같은 함수가 배치 이름·행·열·간격을 함께'],
  ['app/annot2-misc.ts', "h('input', { type: 'text', 'aria-label': label, style: `width:${width}px`, oninput", '공차 값·데이텀 글자'],
  ['app/ui/palettes.ts', "const el = h('input', { 'data-field': id, 'aria-label': aria, placeholder: varies ? '*여러 개*' : '', readonly: !!f.readonly })", '특성 팔레트 — 도면 단위 꼴 숫자(건축·분수·도분초)와 글을 같은 칸 길로'],
  ['app/editcmds2-qp.ts', "h('input', { type: 'text', style: base, 'aria-label': aria", '빠른 특성 — 같은 까닭'],
];

// ---------------------------------------------------------------------------
// 도우미
// ---------------------------------------------------------------------------

/** 연 창에서 본 자판 칸(라) 1.3.5가 모두 훑는다) */
const seen: { where: string; el: HTMLInputElement | HTMLTextAreaElement }[] = [];
const keyboard = (el: Element): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !NO_KEYBOARD.has(el.type));
function collect(where: string, box: ParentNode | null | undefined): void {
  for (const el of box?.querySelectorAll('input, textarea') ?? []) if (keyboard(el)) seen.push({ where, el });
}
function want(bad: string[], where: string, el: Element | null | undefined, attrs: Attrs): void {
  if (!el) {
    bad.push(`${where}: 칸 없음(시험 전제)`);
    return;
  }
  if (keyboard(el)) seen.push({ where, el });
  for (const [k, v] of Object.entries(attrs)) {
    const got = el.getAttribute(k);
    if (got !== v) bad.push(`${where}: ${k}=${got}(${v}이어야)`);
  }
}
const dlgOf = (pick: (title: string) => boolean) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => pick(d.getAttribute('aria-label') ?? ''));
/** 상자 아래 단추 누르기 */
function press(d: HTMLElement, label: string): void {
  const b = [...d.querySelectorAll<HTMLButtonElement>('footer button')].find((x) => x.textContent === label);
  if (!b) throw new Error(`${d.getAttribute('aria-label')}: 「${label}」 단추 없음`);
  b.click();
}
const input = (box: ParentNode, name: string) => box.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`);
const report = (bad: string[]) => `어긴 것 ${bad.length}: ${bad.join(' / ')}`;

/** src/app 아래 .ts — [app/…, 글] */
function sources(): [string, string][] {
  const dir = join(ROOT, 'src/app');
  return (readdirSync(dir, { recursive: true }) as string[])
    .filter((f) => f.endsWith('.ts'))
    .map((f) => [`app/${f.split('\\').join('/')}`, readFileSync(join(dir, f), 'utf8')] as [string, string])
    .sort(([a], [b]) => (a < b ? -1 : 1));
}
/** 주석 줄을 뺀 코드 줄 */
const codeLines = (s: string) => s.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

let h: RealApp;
let root: HTMLDivElement;
let pal: Palette;
const extra: RealApp[] = [];
const getContext = HTMLCanvasElement.prototype.getContext;

beforeAll(async () => {
  // jsdom에는 캔버스 그리기가 없다(미리보기는 그리지 않고 넘어간다)
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  h = makeApp();
  registerSysvarCommands(h.app);
  root = document.body.appendChild(document.createElement('div'));
  pal = new Palette(h.app, root);
  await settle();
});

afterAll(async () => {
  for (const d of [...document.querySelectorAll<HTMLElement>('.dialog-back')]) d.remove();
  for (const a of [h, ...extra]) a?.app.cancel(true);
  await settle();
  root?.remove();
  document.body.replaceChildren();
  HTMLCanvasElement.prototype.getContext = getContext;
});

// ---------------------------------------------------------------------------
// 시험
// ---------------------------------------------------------------------------

describe('445차 입력 칸 꼴(WCAG 1.3.5·휴대폰 자판)', () => {
  it('가) 명령행(진짜 CommandLine) — 자동 대문자·자동 고침·자동 완성 끔, spellcheck false, 글 자판(inputmode 없음)', async () => {
    const bad: string[] = [];
    const { CommandLine } = await vi.importActual<typeof import('../../src/app/commandline')>('../../src/app/commandline');
    const box = document.body.appendChild(document.createElement('div'));
    const cl = new CommandLine(box, {} as never);
    want(bad, '명령행', cl.input, { ...CODE, autocomplete: 'off', inputmode: null, type: null });
    if (cl.input.spellcheck !== false) bad.push(`명령행: spellcheck=${String(cl.input.spellcheck)}(false이어야)`);
    box.remove();
    expect(bad, report(bad)).toEqual([]);
  });

  it('나) 공용 칸 함수 — form 글·숫자(양수 decimal·음수 글 자판)·여러 줄(사람 글 기본), 관리 창 textIn·numIn·areaIn, 익스프레스 textInput', async () => {
    const bad: string[] = [];
    const p = form('입력 칸 시험', [
      { key: 't', label: '파일 이름', type: 'text', value: '' },
      { key: 'n', label: '문자 높이', type: 'number', value: 2.5 },
      { key: 's', label: '회전 각도', type: 'number', value: 0, signed: true },
      { key: 'a', label: '설명', type: 'textarea', value: '' },
    ]);
    const d = dlgOf((t) => t === '입력 칸 시험');
    if (!d) bad.push('form 상자 없음(시험 전제)');
    else {
      want(bad, 'form 글', input(d, '파일 이름'), { ...CODE, inputmode: null, autocomplete: null });
      want(bad, 'form 양수', input(d, '문자 높이'), { ...CODE, inputmode: 'decimal' });
      want(bad, 'form 음수(signed)', input(d, '회전 각도'), { ...CODE, inputmode: null });
      want(bad, 'form 여러 줄', d.querySelector('textarea[aria-label="설명"]'), PROSE);
      press(d, '취소');
    }
    expect(await p).toBeNull();
    want(bad, '관리 창 textIn', textIn('mm', '값'), { ...CODE, inputmode: null });
    want(bad, '관리 창 numIn 양수', numIn(1, '높이'), { inputmode: 'decimal' });
    want(bad, '관리 창 numIn 음수', numIn(-1, 'X', true), { inputmode: null });
    want(bad, '관리 창 areaIn', areaIn('', '설명'), PROSE);
    want(bad, '익스프레스 textInput', textInput('', '새 이름'), { ...CODE, inputmode: null });
    expect(bad, report(bad)).toEqual([]);
  });

  it('다) 찾기·대치, 도면층 탭 찾기·제자리 이름, 시스템 변수 창 검색·값, 필드 날짜 형식, 색 고르기 색인 번호, 치수 스타일 머리말·꼬리말', async () => {
    const bad: string[] = [];
    // 찾기·대치(문자 팔레트)
    const panel = findPanel(h.app, newFindState());
    want(bad, '찾을 문자', panel.querySelector('[data-field="find-query"]'), CODE);
    want(bad, '대치할 문자', panel.querySelector('[data-field="find-replace"]'), CODE);
    // 도면층 탭: 찾기 칸, 이름을 두 번 누른 제자리 이름 칸
    pal.open('layers');
    await settle();
    want(bad, '도면층 찾기', pal.el.querySelector('input[aria-label="도면층 찾기"]'), CODE);
    const cell = pal.el.querySelector<HTMLElement>('td.layer-name');
    if (!cell) bad.push('도면층 이름 칸 없음(시험 전제)');
    else {
      cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      const ren = pal.el.querySelector<HTMLInputElement>('input.cell-input');
      want(bad, '새 도면층 이름', ren, CODE);
      ren?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    }
    await settle();
    // 시스템 변수 창(값 칸이 DIMPOST 「mm」 꼴 글 변수를 받는다)
    const sv = h.app.run('SYSVDLG');
    await vi.waitFor(() => expect(dlgOf((t) => t === '시스템 변수')).toBeTruthy(), { timeout: 5000 });
    const svd = dlgOf((t) => t === '시스템 변수')!;
    want(bad, '시스템 변수 검색', input(svd, '검색'), CODE);
    want(bad, '시스템 변수 값', input(svd, '값'), CODE);
    collect('시스템 변수 창', svd);
    press(svd, '닫기');
    await sv;
    // 필드 날짜 형식(yyyy-MM-dd — M 월·m 분)
    const fp = fieldDialog(h.app);
    const names = document.querySelector<HTMLSelectElement>('select[aria-label="필드 이름"]');
    if (!names) bad.push('필드 상자 없음(시험 전제)');
    else {
      names.value = 'Date';
      names.dispatchEvent(new Event('change'));
      const fd = names.closest<HTMLElement>('.dialog')!;
      want(bad, '필드 날짜 형식', input(fd, '날짜 형식'), { ...CODE, inputmode: null });
      collect('필드 상자', fd);
      press(fd, '취소');
    }
    expect(await fp).toBeNull();
    // 색 고르기 색인 번호(정수 1~255)
    void pickColor({ aci: 1 });
    const aci = input(document, '색인 번호');
    want(bad, '색 고르기 색인 번호', aci, { inputmode: 'numeric' });
    const cd = aci?.closest<HTMLElement>('.dialog');
    if (cd) {
      collect('색 고르기', cd);
      press(cd, '취소');
    }
    await settle();
    // 치수 스타일 수정 창(새 앱 — 명령이 상자를 쥔 채 남지 않게 파일 끝에 거둔다)
    const d3 = makeApp();
    extra.push(d3);
    registerDimStyleCommands(d3.app);
    void d3.app.run('DIMSTYLE');
    await settle();
    const edit = [...document.querySelectorAll<HTMLButtonElement>('.dialog button')].find((b) => b.textContent === '수정...');
    if (!edit) bad.push('치수 스타일 관리자 수정 단추 없음(시험 전제)');
    else {
      edit.click();
      await settle();
      const dlg = dlgOf((t) => t.startsWith('치수 스타일 수정'));
      if (!dlg) bad.push('치수 스타일 수정 창 없음(시험 전제)');
      else {
        const tab = (t: string) => ([...dlg.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((b) => b.textContent === t) as HTMLButtonElement).click();
        tab('1차 단위');
        want(bad, '치수 스타일 머리말·꼬리말', input(dlg, '머리말·꼬리말(<>가 값 자리)'), CODE);
        want(bad, '치수 스타일 반올림(양수)', input(dlg, '반올림'), { ...CODE, inputmode: 'decimal' });
        collect('치수 스타일 1차 단위', dlg);
        tab('대체 단위');
        want(bad, '치수 스타일 대체 단위 머리말·꼬리말', input(dlg, '대체 단위 머리말·꼬리말([]가 값 자리)'), CODE);
        press(dlg, '취소');
        await settle();
      }
    }
    expect(bad, report(bad)).toEqual([]);
  });

  it('라) 1.3.5 — 플롯 스탬프 로그인 이름(사용자 자신의 정보)은 autocomplete=username, 연 창의 다른 자판 칸에는 개인 정보 토큰이 없다', async () => {
    const bad: string[] = [];
    const s = makeApp();
    extra.push(s);
    registerPlotStampCommand(s.app, (c) => s.app.register(c));
    const run = s.app.run('PLOTSTAMP');
    await vi.waitFor(() => expect(dlgOf((t) => t === '플롯 스탬프')).toBeTruthy(), { timeout: 5000 });
    const d = dlgOf((t) => t === '플롯 스탬프')!;
    want(bad, '플롯 스탬프 로그인 이름', input(d, '로그인 이름(직접 입력)'), { ...CODE, autocomplete: 'username' });
    collect('플롯 스탬프', d);
    press(d, '취소');
    await run;
    let users = 0;
    // 같은 칸을 want·collect가 둘 다 담을 수 있다 — 칸마다 한 번
    const uniq = new Map(seen.map(({ where, el }) => [el, where] as const));
    for (const [el, where] of uniq) {
      const name = el.getAttribute('aria-label') ?? '';
      const ac = el.getAttribute('autocomplete');
      const tok = USER_INFO[name];
      if (tok) {
        users++;
        if (ac !== tok) bad.push(`${where} 「${name}」: autocomplete=${ac}(${tok}이어야 — 사용자 정보 칸)`);
      } else {
        if (PERSONAL.test(name)) bad.push(`${where} 「${name}」: 사용자 정보로 보이는 칸이 표 밖 — USER_INFO에 알맞은 토큰과 함께 더한다`);
        if (ac !== null && ac !== 'off') bad.push(`${where} 「${name}」: 사용자 정보가 아닌 칸에 autocomplete=${ac}`);
      }
    }
    if (uniq.size < 20) bad.push(`본 자판 칸 ${uniq.size}(20 이상이어야 — 시험 전제)`);
    if (users < 1) bad.push('사용자 정보 칸을 보지 못함(시험 전제)');
    expect(bad, report(bad)).toEqual([]);
  });

  it('마) 소스 표 — 자판 칸 자리 118(834차 세울 높이의 수와 층의 이름, 833차 두 판을 견줄 때의 거리, 831차 철골의 무게와 높이 차의 수와 물매와 규격의 글, 830차 판의 크기와 천장재의 이름, 829차 바르는 것의 수와 이름, 속성의 첫 번호, 828차 포장의 크기와 줄눈과 켜의 수와 이름, 827차 지붕의 처마 높이와 크기의 수와 물매의 글, 826차 선을 그을 밝기들, 824차 덮는 거리와 넓이의 수와 볼 것의 이름, 823차 조도 계산의 수와 붙여 넣는 조명률 표, 822차 전기 회로의 수와 이름, 821차 대지의 넓이, 820차 타일의 크기와 줄눈의 수, 819차 전개도의 높이의 수, 818차 단가와 할증의 수와 품명 · 규격의 글과 붙여 넣는 단가표, 817차 버림콘크리트와 피복의 수, 816차 벽의 높이와 장수의 수와 종류의 이름, 815차 층고와 피복의 수, 813차 철근의 수와 이름, 812차 관로의 수와 기울기와 번호와 층마다의 층고, 811차 계단의 수와 이름, 810차 주차 구획의 수와 이름, 809차 같은 층의 수, 808차 기호와 구역의 이름, 806차 개정 표시의 번호 · 날짜 · 내용과 종이의 mm · 도면마다의 내용, 805차 지반의 수, 804차 구역과 기호의 이름 · 틈과 할증과 높이, 803차 점의 번호와 좌표의 글 칸, 802차 치수 줄의 거리, 801차 배치 한꺼번에 만들기의 글 칸, 800차 두 말 도면의 옮긴 글 · 용어집의 이름 · 사이의 글, 798차 근거의 용도 · 층과 도면층, 777차 방 이름, 778차 막을 틈·도면층 찾기, 787차 높이, 790차 여러 도면 바꾸기의 규칙, 792차 표제란 표의 칸 둘과 채울 값 · 찾을 문자, 794차 여러 도면 수량의 배율과 글 칸, 795차 보낼 묶음의 새 이름과 규칙)·자판 없는 칸 78(778차 켜고 끄는 네모 셋, 790차 파일 고르기·줄 고르기·켜고 끄는 네모, 791차 여러 도면 비교의 파일 고르기, 792차 표제란 고치기의 파일 고르기 둘과 고르는 네모 다섯, 793차 여러 도면 점검의 파일 고르기와 갈래의 네모, 794차 여러 도면 수량의 파일 고르기 · 도면 고르기 · 켜고 끄는 네모, 799차 여러 도면 점검의 고르는 네모 셋과 수량 규칙의 파일 고르기), 자동 대문자를 끈 자리마다 자동 고침도 끔, autocomplete·inputmode 토큰, spellcheck 까닭, 판단 거리 자리', () => {
    const bad: string[] = [];
    const all = sources();
    // 눈멀지 않음: src/app을 읽었다(238파일 — 445차)
    expect(all.length).toBeGreaterThan(200);
    // 칸 만드는 자리(h('input'·textarea·명령행 createElement·contenteditable)를 자판 있음·없음으로
    let keys = 0;
    let none = 0;
    const per = (re: RegExp, tok?: RegExp) => {
      const out: Record<string, string[] | number> = {};
      for (const [f, s] of all)
        for (const l of codeLines(s)) {
          if (!re.test(l)) continue;
          if (tok) out[f] = [...((out[f] as string[]) ?? []), ...[...l.matchAll(tok)].map((m) => m[1]!)];
          else out[f] = ((out[f] as number) ?? 0) + 1;
        }
      return out;
    };
    for (const [, s] of all)
      for (const l of codeLines(s)) {
        if (/h\('input'/.test(l)) {
          const type = /type: '(\w+)'/.exec(l)?.[1] ?? 'text';
          if (NO_KEYBOARD.has(type)) none++;
          else keys++;
        }
        if (/h\('textarea'|createElement\('input'\)|contenteditable: 'true'/.test(l)) keys++;
      }
    if (keys !== 118 || none !== 137) bad.push(`자판 칸 ${keys}(118)·자판 없는 칸 ${none}(137) — 새 칸이면 값 갈래를 정해 표(CHANGELOG 445차)·OFF_SITES·INPUTMODE를 고친다`);
    // 속성 값 자리: 객체 열쇠(`이름: 값`)·속성 대입(`.이름 = 값`)·setAttribute('이름', 값) — 쉼표 꼴은 따옴표 닫힌 이름 바로 뒤만
    // (form 칸 줄의 `autocomplete: f.autocomplete, 'aria-label'`처럼 부른 쪽이 넘기는 값은 토큰이 아니다)
    const cap = per(/autocapitalize(?:'\s*,|\s*:)\s*'off'/);
    const cor = per(/autocorrect(?:'\s*,|\s*:)\s*'off'/);
    expect({ autocapitalize: cap, autocorrect: cor }, '자동 대문자·자동 고침을 끈 자리').toEqual({ autocapitalize: OFF_SITES, autocorrect: OFF_SITES });
    expect(per(/autocomplete(?:'\s*,|\s*[:=])\s*'/, /autocomplete(?:'\s*,|\s*[:=])\s*'([\w-]+)'/g), 'autocomplete 토큰').toEqual(AUTOCOMPLETE);
    expect(per(/inputmode(?:'\s*,|\s*:)/, /'(decimal|numeric|none|tel|email|url|search)'/g), 'inputmode 토큰').toEqual(INPUTMODE);
    // spellcheck만 끈 자리: 자동 고침도 끄거나(OFF_SITES) 까닭 표에
    const spell = Object.keys(per(/spellcheck(?:'\s*,|\s*[:=])\s*'?false/));
    for (const f of spell) if (!OFF_SITES[f] && !(f in SPELL_KEEP)) bad.push(`${f}: spellcheck만 끔 — iOS 자동 고침은 남는다(autocorrect off 또는 SPELL_KEEP에 까닭)`);
    for (const f of Object.keys(SPELL_KEEP)) if (!spell.includes(f)) bad.push(`SPELL_KEEP ${f}: spellcheck false가 없음 — 표가 낡음`);
    // 판단 거리 자리: 그대로 있고 아직 자동 고침을 끄지 않음(고쳤으면 표에서 뺀다)
    const src = new Map(all);
    for (const [f, frag, why] of JUDGE) {
      const line = (src.get(f) ?? '').split('\n').find((l) => l.includes(frag));
      if (!line) bad.push(`${f}: 「${frag}」 없음(${why}) — 표를 고친다`);
      else if (/autocorrect/.test(line)) bad.push(`${f}: 「${frag}」를 고쳤다 — JUDGE에서 빼고 OFF_SITES를 고친다`);
    }
    expect(bad, report(bad)).toEqual([]);
  });
});
