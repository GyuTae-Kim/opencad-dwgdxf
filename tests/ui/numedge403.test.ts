// @vitest-environment jsdom
/**
 * 403차: 숫자 칸 경계값 견딤 감사(NC 280·STEP 292차와 같은 주제). 표는 docs/CHANGELOG.md 403차 절.
 * 사용자는 명령행 물음(거리·폭·간격 — 점 대신 수를 친다)과 대화 상자 숫자 칸에 글자를 치거나 붙여 넣는다 — 빈 칸, 0·음수, 넘치는 수(1e309·400자리 수)·
 * Infinity, 0x10, 전각 숫자(１２．５ — 한국어·일본어 입력기), 독일어 화면의 쉼표 소수(1,5), 수천 자 붙여넣기.
 * 가) 넘치는 수·Infinity가 물음·칸을 지나 도면(트레이스 폭·간격띄우기 거리·스냅 간격·문자 스타일 높이·전역 선종류 축척·테이블 여백·속성 문자 높이·
 *     여러 줄 문자 높이)에 들어가면 어김 — 「0보다 큰가」만 보던 자리는 Infinity를 받았다.
 * 나) 빈 칸이 조용히 0으로 들어가면 어김(치수 스타일 칸 — Number('')가 0).
 * 다) 사람이 뜻한 값이 분명한 꼴(전각 숫자, 소수점이 쉼표인 화면 언어의 1,5)을 버리면 어김 — 명령행 쉼표는 언어와 상관없이 좌표 나눔(383차 그대로).
 * 라) 칸을 떠난 뒤 칸에 보이는 값과 앱이 쓰는 값이 다르면 어김(치수 스타일 정수·색 칸은 반올림·묶은 값을 쓰고 칸에는 친 글이 남았다).
 * 마) 아주 긴 붙여넣기가 알림 글·기록 줄·저장소에 그대로 들어가면 어김.
 * 진짜 시작 길(src/editor.ts startEditor — numinput383 꼴), 엔진은 가짜(견본 DXF를 읽는다). 시험마다 어긴 것을 모두 모아 한 번에 낸다.
 * 파일 끝에 감시(Storage.prototype.setItem·명령행 print)·바꾼 전역·화면 언어를 되돌린다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { screenLanguage } from '../../src/app/i18n';
import { TextEditor } from '../../src/app/textedit/editor';
import { form, toast } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = document.createElement('div') as never;
    glCanvas = document.createElement('canvas');
    setLoadPreview(): void {}
    renderGL(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const real = await orig<typeof import('../../src/app/engine')>();
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    async save(): Promise<never> {
      throw new Error('save');
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...real, EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

const ch = (...c: number[]) => String.fromCharCode(...c);
const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
const intervals: unknown[] = [];
const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;
let st: DocState;
let print: MockInstance;
let setItem: MockInstance;
const langBefore = screenLanguage.value;
const ISO = new RegExp(`[${ch(0x2068)}${ch(0x2069)}]`, 'g');
const errs = () => print.mock.calls.filter((c) => c[1] === 'err').map((c) => String(c[0]).replace(ISO, ''));
const printed = () => print.mock.calls.map((c) => String(c[0]));
const stored = () => setItem.mock.calls.map((c) => `${String(c[0])}=${String(c[1])}`);
const closeDialogs = () => {
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
};
const sampleBytes = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
const sample = () => sampleBytes.buffer.slice(sampleBytes.byteOffset, sampleBytes.byteOffset + sampleBytes.byteLength) as ArrayBuffer;
const prompt = () => (app as unknown as { request: { prompt?: string } | null }).request?.prompt ?? '';
/** 긴 글은 이름만(어긴 것 목록이 길어지지 않게) */
const short = (t: string) => (t.length > 12 ? `${t.slice(0, 6)}…(${t.length}자)` : JSON.stringify(t));
const LONG_NUM = '9'.repeat(400);
const PASTE_NUM = '9'.repeat(5000);
const PASTE_TEXT = 'x'.repeat(5000);

/** 명령을 시작하고 그 물음이 뜰 때까지(나눠 받는 명령 모듈도 — 마감 안 조건 기다림, 공용 규칙 13번) */
async function startCmd(cmd: string, re: RegExp): Promise<void> {
  void app.run(cmd);
  await vi.waitFor(() => expect(prompt()).toMatch(re), { timeout: 10_000, interval: 10 });
}
async function send(...ts: string[]): Promise<void> {
  for (const t of ts) {
    app.submitInput(t);
    await settle();
  }
}
async function quit(): Promise<void> {
  closeDialogs();
  app.cancel(true);
  await settle();
}
async function waitEl<T extends Element>(find: () => T | null | undefined): Promise<T> {
  let el: T | null | undefined = null;
  await vi.waitFor(
    () => {
      el = find();
      expect(el).toBeTruthy();
    },
    { timeout: 10_000, interval: 10 },
  );
  return el!;
}
const lastBack = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')].at(-1) ?? null;
const buttonIn = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === label);
/** 칸에 값을 넣고 사람이 하듯 input·change를 보낸다 */
function typeInto(el: HTMLInputElement, text: string): void {
  el.value = text;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  const si = globalThis.setInterval;
  for (const o of new Set<object>([globalThis, window])) patch(o, 'setInterval', (f: () => void, ms?: number) => (intervals.push(si(f, ms)), intervals.at(-1)));
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', () => 1);
  patch(globalThis, 'cancelAnimationFrame', () => {});
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  document.body.append(app.view.el as unknown as HTMLElement);
  await settle();
  st = (await app.openFile('opencad-sample.dxf', sample(), 'sample'))!;
  expect(st, '견본 도면 열기').toBeTruthy();
  await settle();
  print = vi.spyOn(app.cmd, 'print');
  setItem = vi.spyOn(Storage.prototype, 'setItem');
});

afterAll(async () => {
  screenLanguage.value = langBefore;
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await settle();
  document.body.replaceChildren();
  for (const id of intervals) clearInterval(id as never);
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
});

beforeEach(() => {
  print?.mockClear();
  setItem?.mockClear();
  vi.mocked(toast).mockClear();
  unhandled.length = 0;
});

afterEach(async () => {
  screenLanguage.value = langBefore;
  await quit();
  if (app) {
    app.cmd.clearInput();
    app.setSelection([]);
  }
  expect(unhandled, '잡히지 않은 예외·거부').toEqual([]);
});

describe('가) 명령행 — 넘치는 수·Infinity가 물음을 지나 도면에 들어가지 않는다', () => {
  it('수를 먼저 받는 물음(TRACE 폭·EXOFFSET 거리 — 글은 받지 않음): 1e309·-1e309·400자리 수·Infinity는 「숫자 값이 필요합니다.」 뒤 같은 물음(전에는 무한 폭·거리로 다음 물음); 보통 수는 그대로', async () => {
    const bad: string[] = [];
    const cases: [string, RegExp][] = [
      ['TRACE', /^트레이스 폭 지정/],
      ['EXOFFSET', /^간격띄우기 거리 지정/],
    ];
    for (const [cmd, re] of cases) {
      // Infinity는 before1 뒤에 더함(같은 길 — 수를 먼저 받는 물음은 글도 넘겨 Number('Infinity')가 「0 이상」을 지났다)
      for (const t of ['1e309', '-1e309', LONG_NUM, 'Infinity']) {
        print.mockClear();
        await startCmd(cmd, re);
        await send(t);
        if (!re.test(prompt())) bad.push(`${cmd} ${short(t)}: 물음이 넘어감 — ${prompt()}`);
        if (!errs().includes('숫자 값이 필요합니다.')) bad.push(`${cmd} ${short(t)}: 알림 ${JSON.stringify(errs())}`);
        if (printed().some((s) => s.includes(LONG_NUM))) bad.push(`${cmd} ${short(t)}: 기록 줄에 400자리 글`);
        await quit();
      }
      await startCmd(cmd, re);
      await send('2');
      if (re.test(prompt())) bad.push(`${cmd} 2: 보통 수를 다시 물음`);
      await quit();
    }
    expect(bad).toEqual([]);
  });

  it('SNAP 간격(글도 받는 물음 — 주 물음·종횡비 A): Infinity·1e309·0·-5는 「값은 양수이고 0이 아니어야 합니다.」이고 간격 그대로(전에는 Infinity가 그대로 들어가 스냅 점이 NaN); 보통 수는 그 간격', async () => {
    const bad: string[] = [];
    const before = { x: st.snap.x, y: st.snap.y };
    const RE = /^스냅 간격두기 지정/;
    for (const t of ['Infinity', '1e309', '0', '-5']) {
      print.mockClear();
      await startCmd('SNAP', RE);
      await send(t);
      if (st.snap.x !== before.x || st.snap.y !== before.y) bad.push(`SNAP ${t}: 간격 ${st.snap.x},${st.snap.y}`);
      if (!errs().includes('값은 양수이고 0이 아니어야 합니다.')) bad.push(`SNAP ${t}: 알림 ${JSON.stringify(errs())}`);
      st.snap.x = before.x;
      st.snap.y = before.y;
      await quit();
    }
    for (const [x, y] of [
      ['Infinity', '5'],
      ['5', '1e309'],
    ]) {
      print.mockClear();
      await startCmd('SNAP', RE);
      await send('A', x!, y!);
      if (st.snap.x !== before.x || st.snap.y !== before.y) bad.push(`SNAP A ${x},${y}: 간격 ${st.snap.x},${st.snap.y}`);
      if (!errs().includes('값은 양수이고 0이 아니어야 합니다.')) bad.push(`SNAP A ${x},${y}: 알림 ${JSON.stringify(errs())}`);
      st.snap.x = before.x;
      st.snap.y = before.y;
      await quit();
    }
    // 스타일(S) 길 — 표준(S)의 간격·종횡비, 등각투영(I)의 수직 간격(before1 뒤에 더함: 같은 Number 꼴)
    for (const seq of [
      ['S', 'S', 'Infinity'],
      ['S', 'S', 'A', '1e309', '5'],
      ['S', 'I', '1e309'],
    ]) {
      print.mockClear();
      await startCmd('SNAP', RE);
      await send(...seq);
      if (st.snap.x !== before.x || st.snap.y !== before.y) bad.push(`SNAP ${seq.join(' ')}: 간격 ${st.snap.x},${st.snap.y}`);
      if (!errs().includes('값은 양수이고 0이 아니어야 합니다.')) bad.push(`SNAP ${seq.join(' ')}: 알림 ${JSON.stringify(errs())}`);
      st.snap.x = before.x;
      st.snap.y = before.y;
      await quit();
    }
    await startCmd('SNAP', RE);
    await send('7');
    if (st.snap.x !== 7 || st.snap.y !== 7) bad.push(`SNAP 7: 간격 ${st.snap.x},${st.snap.y}`);
    st.snap.x = before.x;
    st.snap.y = before.y;
    app.toggleSnap(false);
    if (stored().some((s) => /Infinity|NaN/.test(s))) bad.push(`저장소: ${stored().filter((s) => /Infinity|NaN/.test(s)).join(' ')}`);
    expect(bad).toEqual([]);
  });
});

describe('다)·마) 대화 상자 숫자 칸(form) — 뜻이 분명한 꼴과 긴 붙여넣기', () => {
  /** 숫자 칸 하나인 상자에 글을 넣고 확인 — 돌려받은 값, 상자가 남았는지, 알림 글, aria-invalid */
  async function one(text: string, lang = '') {
    screenLanguage.value = lang;
    const p = form('시험', [{ key: 'v', label: '값', type: 'number', value: 1 }]);
    await settle();
    const back = lastBack()!;
    const input = back.querySelector<HTMLInputElement>('input')!;
    typeInto(input, text);
    buttonIn(back, '확인')!.click();
    await settle();
    const open = back.isConnected;
    const err = back.querySelector('.form-error')?.textContent ?? '';
    const inv = input.getAttribute('aria-invalid');
    if (open) back.remove();
    const r = await p;
    screenLanguage.value = langBefore;
    return { v: r ? r.v : null, open, err, inv };
  }

  it('전각 １２．５·－３은 반각과 같은 값, 소수점이 쉼표인 화면 언어(독일어)의 1,5·１，５는 1.5(전에는 모두 「값: 숫자를 입력하십시오.」); 한국어 화면의 1,5와 1.234,5는 알림 그대로(천 단위와 헷갈림)', async () => {
    const bad: string[] = [];
    const good: [string, string, number][] = [
      [ch(0xff11, 0xff12, 0xff0e, 0xff15), 'ko', 12.5],
      [ch(0xff0d, 0xff13), 'ko', -3],
      [ch(0xff15), 'ko', 5],
      ['1,5', 'de', 1.5],
      [ch(0xff11, 0xff0c, 0xff15), 'de', 1.5],
      ['-0,25', 'de', -0.25],
      [' 2.5 ', 'ko', 2.5],
      ['2.5', 'de', 2.5],
    ];
    for (const [t, lang, v] of good) {
      const r = await one(t, lang);
      if (r.open || r.v !== v) bad.push(`${lang} ${t}: ${JSON.stringify(r)}`);
    }
    for (const [t, lang] of [
      ['1,5', 'ko'],
      ['1,5', 'en'],
      ['1.234,5', 'de'],
      ['1,2,3', 'de'],
      ['0x10', 'ko'],
      ['', 'ko'],
      ['1e309', 'de'],
      ['Infinity', 'ko'],
    ]) {
      const r = await one(t!, lang);
      if (!r.open || r.err !== '값: 숫자를 입력하십시오.' || r.inv !== 'true') bad.push(`${lang} ${t}: 거르지 않음 ${JSON.stringify(r)}`);
    }
    expect(bad).toEqual([]);
  });

  it('수천 자 붙여넣기(수·글): 상자가 남고 알림 글은 짧은 틀 그대로, 저장소에 그 글을 쓰지 않는다', async () => {
    const bad: string[] = [];
    for (const t of [PASTE_NUM, PASTE_TEXT]) {
      const r = await one(t, 'ko');
      if (!r.open || r.err !== '값: 숫자를 입력하십시오.') bad.push(`${short(t)}: ${JSON.stringify({ ...r, err: short(r.err) })}`);
    }
    if (stored().some((s) => s.includes(PASTE_TEXT) || s.includes(PASTE_NUM))) bad.push('저장소에 붙여 넣은 글');
    expect(bad).toEqual([]);
  });
});

describe('나)·라) 치수 스타일 칸(DIMSTYLE 수정 — 칸을 떠날 때 바로 쓰는 칸)', () => {
  it('빈 칸·0x10은 「{칸}: 숫자를 입력하십시오.」와 aria-invalid(전에는 빈 칸을 0·0x10을 16으로 조용히 씀), 정수 칸 2.7·-2와 색 칸 300은 쓰는 값(3·0·256)을 칸에 다시 보인다(전에는 칸에 친 글이 남음), 전각 ３은 3', async () => {
    const bad: string[] = [];
    void app.run('DIMSTYLE');
    const modify = await waitEl(() => buttonIn(document, '수정...'));
    modify.click();
    const dlg = await waitEl(() => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => d.getAttribute('aria-label')?.startsWith('치수 스타일 수정')));
    const tab = (t: string) => ([...dlg.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((b) => b.textContent === t) as HTMLButtonElement).click();
    const field = (label: string) => dlg.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    tab('1차 단위');
    const dec = field('정밀도(소수 자릿수)');
    const check = (label: string, el: HTMLInputElement, text: string, want: { shown?: string; invalid: boolean }) => {
      typeInto(el, text);
      const inv = el.getAttribute('aria-invalid') === 'true';
      const note = el.getAttribute('aria-describedby') ? (dlg.querySelector(`#${el.getAttribute('aria-describedby')}`)?.textContent ?? '') : '';
      if (inv !== want.invalid) bad.push(`${label} ${JSON.stringify(text)}: aria-invalid ${inv}`);
      if (want.invalid && note !== `${label}: 숫자를 입력하십시오.`) bad.push(`${label} ${JSON.stringify(text)}: 알림 ${JSON.stringify(note)}`);
      if (want.shown !== undefined && el.value !== want.shown) bad.push(`${label} ${JSON.stringify(text)}: 칸 ${JSON.stringify(el.value)}(쓰는 값 ${want.shown})`);
    };
    check('정밀도(소수 자릿수)', dec, '', { invalid: true });
    check('정밀도(소수 자릿수)', dec, '0x10', { invalid: true });
    check('정밀도(소수 자릿수)', dec, '2.7', { shown: '3', invalid: false });
    check('정밀도(소수 자릿수)', dec, '-2', { shown: '0', invalid: false });
    check('정밀도(소수 자릿수)', dec, ch(0xff13), { shown: '3', invalid: false });
    tab('선');
    check('치수선 색상(ACI, 0 블록별·256 도면층별)', field('치수선 색상(ACI, 0 블록별·256 도면층별)'), '300', { shown: '256', invalid: false });
    expect(bad).toEqual([]);
  });
});

describe('가) 대화 상자 — Infinity가 칸을 지나 도면에 들어가지 않는다', () => {
  it('STYLE 높이·LINETYPE 전역 축척·TABLESTYLE 여백·ATTDEF 문자 높이·여러 줄 문자 편집기 문자 높이: Infinity·1e309는 받지 않는다(전에는 「0보다 큰가·0 이상인가」만 지나 무한 높이·축척·여백)', async () => {
    const bad: string[] = [];
    const finite = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

    // 문자 스타일 — 칸을 바꾸면 미리 보기, 적용하면 도면에
    void app.run('STYLE');
    const sh = await waitEl(() => lastBack()?.querySelector<HTMLInputElement>('input[aria-label="높이"]'));
    const sback = lastBack()!;
    typeInto(sh, 'Infinity');
    buttonIn(sback, '적용')!.click();
    await settle();
    for (const s of st.doc.textStyles.values()) if (!finite(s.height)) bad.push(`STYLE ${s.name}: 높이 ${s.height}`);
    if (!sback.querySelector('.form-error')?.textContent) bad.push('STYLE: 알림 글 없음');
    await quit();

    // 선종류 관리자 — 확인하면 전역 축척
    const ltsBefore = st.doc.header.get('$LTSCALE');
    void app.run('LINETYPE');
    const lts = await waitEl(() => [...document.querySelectorAll<HTMLLabelElement>('.dialog-back label')].find((l) => l.textContent?.startsWith('전역 축척(LTSCALE)'))?.querySelector('input'));
    typeInto(lts, '1e309');
    buttonIn(lastBack()!, '확인')!.click();
    await settle();
    if (st.doc.header.get('$LTSCALE') !== ltsBefore) bad.push(`LINETYPE: $LTSCALE ${String(st.doc.header.get('$LTSCALE'))}`);
    await quit();

    // 테이블 스타일 수정 — 확인하면 스타일에
    void app.run('TABLESTYLE');
    (await waitEl(() => buttonIn(document, '수정...'))).click();
    const hm = await waitEl(() => document.querySelector<HTMLInputElement>('input[aria-label="여백 수평"]'));
    const tback = hm.closest('.dialog-back')!;
    typeInto(hm, 'Infinity');
    buttonIn(tback, '확인')!.click();
    await settle();
    if (!tback.isConnected) bad.push('TABLESTYLE: 여백 Infinity로 상자가 닫힘(받음)');
    else if (tback.querySelector('.form-error')?.textContent !== '여백은 0 이상이어야 합니다.') bad.push(`TABLESTYLE: 알림 ${JSON.stringify(tback.querySelector('.form-error')?.textContent)}`);
    await quit();

    // 속성 정의 — 확인하면 삽입점 물음·도면에
    void app.run('ATTDEF');
    const ah = await waitEl(() => document.querySelector<HTMLInputElement>('.dialog-back input[aria-label="문자 높이"]'));
    const aback = ah.closest('.dialog-back')!;
    typeInto(aback.querySelector<HTMLInputElement>('input[aria-label="태그"]')!, 'T403');
    typeInto(ah, '1e309');
    buttonIn(aback, '확인')!.click();
    await settle();
    if (!aback.isConnected) bad.push(`ATTDEF: 문자 높이 1e309로 상자가 닫힘(받음) — ${prompt()}`);
    else if (aback.querySelector('.mgr-err')?.textContent !== '문자 높이는 0보다 커야 합니다.') bad.push(`ATTDEF: 알림 ${JSON.stringify(aback.querySelector('.mgr-err')?.textContent)}`);
    await quit();

    // 여러 줄 문자 편집기 도구 모음 — 칸을 떠나면 바로 쓴다
    const ed = new TextEditor(app, { mode: 'mtext', label: '시험', text: 'abc', height: 2.5, style: 'Standard' });
    const p = ed.open();
    await settle();
    const eh = document.querySelector<HTMLInputElement>('input[aria-label="문자 높이"]')!;
    for (const t of ['Infinity', '1e309']) {
      typeInto(eh, t);
      const used = (ed as unknown as { props: { height: number } }).props.height;
      if (used !== 2.5) bad.push(`MTEXT ${t}: 쓰는 높이 ${used}`);
      if (eh.value !== '2.5') bad.push(`MTEXT ${t}: 칸 ${JSON.stringify(eh.value)}`);
    }
    ed.cancel();
    await p;
    expect(bad).toEqual([]);
  });
});

describe('마) 명령행 — 아주 긴 붙여넣기', () => {
  it('CIRCLE 반지름 물음에 수·글 5000자: 같은 물음과 짧은 알림, 기록 줄·저장소에 그 글이 없다', async () => {
    const bad: string[] = [];
    for (const t of [PASTE_NUM, PASTE_TEXT]) {
      print.mockClear();
      await startCmd('CIRCLE', /^원에 대한 중심점 지정/);
      await send('0,0', t);
      if (!/^원의 반지름 지정/.test(prompt())) bad.push(`${short(t)}: 물음 ${prompt()}`);
      if (!errs().length || errs().some((s) => s.length > 80)) bad.push(`${short(t)}: 알림 ${JSON.stringify(errs().map(short))}`);
      if (printed().some((s) => s.includes(t))) bad.push(`${short(t)}: 기록 줄에 그 글`);
      await quit();
    }
    if (stored().some((s) => s.includes(PASTE_TEXT) || s.includes(PASTE_NUM))) bad.push('저장소에 붙여 넣은 글');
    expect(bad).toEqual([]);
  });
});
