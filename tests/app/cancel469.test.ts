// @vitest-environment jsdom
/**
 * 469차 (A) 457차가 남긴 「멈춘 뒤 상태 어김」(docs/ROADMAP.md 457차 (1)) — 표는 docs/CHANGELOG.md 469차 절.
 * 명령 안 긴 일(워커 읽기·쓰기·장면·PDF 만들기)이 끝나기 전에 Esc·다른 명령으로 그만두면(CommandContext.signal — 366차) 늦게 온 결과를 버린다.
 * 엔진 워커는 열린 도면 모두를 쥐어 끝낼 수 없으니 일은 끝까지 돌고 명령이 결과만 버린다(457차 꼴). 고치기 전에는 다음이 「*취소*」 뒤에도 결과를 냈다:
 *  - PUBLISH·-PLOT: PDF 내려받기와 완료 글 / PREVIEW(PLOT 장치 「미리보기」도 같은 함수): 미리보기 상자
 *  - WBLOCK·-WBLOCK: 블록 파일 내려받기(객체 원본이면 도면에서 지우기까지) / LAYOUT SA: 배치 템플릿 내려받기
 *  - COMPAREEXPORT: 스냅샷 탭 / PSETUPIN: 가져오기 상자·글 / LAYOUT T: 배치가 하나면 곧바로 넣음 / -LAYERSTATE 불러오기: 상태를 넣음
 *  - XCOMPARE: 바뀐 파일을 다시 읽는 사이 그만두어도 start가 앞 비교(도면 비교·외부 참조 비교)를 닫은 뒤에야 신호를 봄
 * 가) 일마다 진짜 App(가짜 화면·명령행·엔진·글꼴, 손으로 끝내는 워커·장면·PDF): 대조(멈추지 않으면 결과를 냄) + Esc·다른 명령 —
 *     ① 결과 0 ② 멈춘 뒤 바쁨 막을 다시 띄우지 않고 마지막은 걷힘 ③ 스냅샷은 받은 워커 문서를 닫음 ⑤ 「*취소*」 한 번 이하·완료 글 0
 * 나) XCOMPARE는 짜임이 커(외부 참조 연결·다시 읽기) 소스 글로(366차 latecallbacks366 꼴): start 맨 앞이 신호 확인(닫기보다 앞)
 * 셈 밖: 저장·참조 저장·XOPEN·NEW 템플릿(457차 판단 둠), 디자인센터 「열기」(명령 밖 — 멈추는 길 없음), LAYERSTATE 관리자 「가져오기」(상자 안 — 다음 차수).
 * 가짜(내려받기·PDF·파일 고르기·비교 도구 막대·개체 주소)와 붙인 마디는 파일 끝에 되돌린다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { activeCompare, closeCompare, registerCompareCommands } from '../../src/app/compare';
import { CompareSession } from '../../src/app/compare-session';
import { registerDashPlotCommands } from '../../src/app/dashcmds-plot';
import { DocState } from '../../src/app/docstate';
import { download, pdfDocument } from '../../src/app/export';
import { bindCommitHooks } from '../../src/app/hooks';
import { runLayerStateOptions } from '../../src/app/layerstate-cmd';
import { layoutSaveAs, layoutTemplate } from '../../src/app/layoutcmds-file';
import { registerPlotCommands } from '../../src/app/plot';
import { registerUtil2BlockCommands } from '../../src/app/util2-blocks';
import { registerDashWblockCommand } from '../../src/app/wblockcmd';
import { createNewDocument } from '../../src/core/newdoc';
import { EditSession } from '../../src/edit/session';
import { type RealApp, makeApp, settle } from '../polish/real-app';

/** 명령이 고를 파일(파일 고르기 창 대신) */
const ctl = vi.hoisted(() => ({ file: null as File | null }));

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
// 내려받기·PDF 만들기는 시험이 센다. 모형·배치 쪽은 빈 쪽(용지만 — cancel457·print388 꼴)
vi.mock('../../src/app/export', async (orig) => ({
  ...(await orig<object>()),
  download: vi.fn(),
  pdfDocument: vi.fn(),
  modelPage: () => ({ width: 420, height: 297, layers: [], background: 0xffffff, lwScale: 1 }),
  layoutPage: () => ({ width: 420, height: 297, layers: [], background: 0xffffff, lwScale: 1 }),
}));
vi.mock('../../src/app/drawingfiles', async (orig) => ({ ...(await orig<object>()), pickFiles: async () => (ctl.file ? [ctl.file] : []) }));
// 비교 도구 막대는 빈 칸(셸이 없는 시험 앱 — cancel457 꼴)
vi.mock('../../src/app/compare-ui', async (orig) => ({
  ...(await orig<object>()),
  CompareToolbar: class {
    update(): void {}
    setVisible(): void {}
    dispose(): void {}
  },
}));

// ---------------------------------------------------------------------------
// 도우미
// ---------------------------------------------------------------------------

/** 손으로 여는 기다림(늦게 끝나는 워커·장면·PDF 만들기) */
function gate<T>(): { wait: Promise<T>; open: (v: T) => void } {
  let open!: (v: T) => void;
  const wait = new Promise<T>((r) => (open = r));
  return { wait, open };
}

/** 고를 도면 파일(jsdom File에 arrayBuffer — race449 꼴) */
function drawingFile(name: string): File {
  const f = new File(['0'], name);
  Object.defineProperty(f, 'arrayBuffer', { configurable: true, value: async () => new ArrayBuffer(4) });
  return f;
}

/** 워커가 돌려준 것처럼(열기·받아들이기 결과) */
const opened = (docId: number) => ({ docId, doc: createNewDocument('metric'), readMs: 0, model: { ms: 0, list: { minX: 0, minY: 0, maxX: 10, maxY: 10, entities: [] } } });
/** 워커 저장 결과 */
const SAVED = { data: new Uint8Array([1, 2, 3]), warnings: [] as never[], ms: 0 };

type App469 = RealApp & { busy: (string | null)[] };

/** 진짜 App(가짜 화면·명령행·엔진·글꼴) — 바쁨 막 글을 모으고, 장면은 바로 끝나며, 「다른 명령」으로 쓸 빈 명령을 둔다 */
function realApp(): App469 {
  const h = makeApp();
  const busy: (string | null)[] = [];
  h.app.ui.setBusy = (t: string | null) => void busy.push(t);
  h.app.ensureScene = async () => undefined;
  h.app.register({ name: 'NOOP469', title: '빈 명령', run: async () => undefined });
  return { ...h, busy };
}

/** 그 물음이 뜨면(입력 요청이 있고 글이 맞으면) 답한다 */
async function answer(h: App469, re: RegExp, text: string): Promise<void> {
  await vi.waitFor(() => {
    expect(h.app.pendingInput, `${re} 물음`).toBeTruthy();
    expect(h.cmd.prompt, `출력 끝: ${h.out().slice(-4).join(' / ')}`).toMatch(re);
  });
  h.app.submitInput(text);
}

/** 장면 그리기를 붙잡는다(PUBLISH·PREVIEW의 쪽 그리기) */
function holdScene(h: App469): { called: () => boolean; finish: () => void } {
  const g = gate<void>();
  let n = 0;
  h.app.ensureScene = async () => {
    n++;
    await g.wait;
  };
  return { called: () => n > 0, finish: () => g.open() };
}

const dialogOf = (re: RegExp) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => re.test(d.getAttribute('aria-label') ?? '')) ?? null;
const buttonIn = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === label) ?? null;
const downloads = () => vi.mocked(download).mock.calls.map((c) => String(c[1]));

/** 열린 둘째 도면과 비교해 둔다(COMPAREEXPORT 전제 — cancel457 꼴) */
async function withCompare(h: App469): Promise<void> {
  vi.spyOn(CompareSession.prototype, 'compare').mockImplementation(function (this: CompareSession) {
    const r = { onlyCurrent: [], onlyCompare: [], common: 0, filtered: { current: 0, compare: 0 }, sameLineage: false };
    this.result = r as never;
    return r as never;
  });
  vi.spyOn(CompareSession.prototype, 'install').mockImplementation(() => {});
  registerCompareCommands(h.app);
  const doc = createNewDocument('metric');
  const st2 = new DocState(2, doc, 'u469.dwg', 0, 0);
  st2.session = new EditSession(doc, () => {});
  bindCommitHooks(h.app, st2);
  h.app.docs.push(st2);
  await h.app.run('-COMPARE', 'u469.dwg');
  expect(activeCompare(), '앞 비교(시험 전제)').not.toBeNull();
}

/** 일을 시작해 붙잡힌 곳까지: run(명령), finish(늦게 끝냄), result(낸 결과 — 대조는 있음·멈춤은 0), extra(멈춘 뒤 더 볼 것), after(대조 뒤 명령을 끝내는 답) */
interface Held {
  run: Promise<void>;
  finish: () => void;
  result: () => string[];
  extra?: () => string[];
  after?: () => Promise<void>;
}

/** 일마다: [이름, 시작, 완료 글] */
const CASES: [string, (h: App469) => Promise<Held>, RegExp][] = [
  [
    'PUBLISH — 배치 장면 그리기',
    async (h) => {
      vi.mocked(pdfDocument).mockImplementation(async () => new Blob(['%PDF']));
      const scene = holdScene(h);
      registerPlotCommands(h.app);
      const run = h.app.run('PUBLISH');
      await vi.waitFor(() => expect(dialogOf(/^게시$/), '게시 상자').not.toBeNull());
      buttonIn(dialogOf(/^게시$/)!, '게시(P)')!.click();
      await vi.waitFor(() => expect(scene.called()).toBe(true));
      return { run, finish: scene.finish, result: () => [...vi.mocked(pdfDocument).mock.calls.map(() => 'PDF 만들기'), ...downloads()] };
    },
    /PDF 하나로 저장했습니다/,
  ],
  [
    'PUBLISH — PDF 만들기',
    async (h) => {
      const pdf = gate<Blob>();
      vi.mocked(pdfDocument).mockImplementation(() => pdf.wait);
      registerPlotCommands(h.app);
      const run = h.app.run('PUBLISH');
      await vi.waitFor(() => expect(dialogOf(/^게시$/), '게시 상자').not.toBeNull());
      buttonIn(dialogOf(/^게시$/)!, '게시(P)')!.click();
      await vi.waitFor(() => expect(pdfDocument).toHaveBeenCalled());
      return { run, finish: () => pdf.open(new Blob(['%PDF'])), result: downloads };
    },
    /PDF 하나로 저장했습니다/,
  ],
  [
    'PREVIEW — 쪽 그리기',
    async (h) => {
      const scene = holdScene(h);
      registerPlotCommands(h.app);
      const run = h.app.run('PREVIEW');
      await vi.waitFor(() => expect(scene.called()).toBe(true));
      return { run, finish: scene.finish, result: () => (dialogOf(/^플롯 미리보기/) ? ['미리보기 상자'] : []) };
    },
    /미리 볼 내용이 없습니다/,
  ],
  [
    '-PLOT — PDF 만들기',
    async (h) => {
      const pdf = gate<Blob>();
      vi.mocked(pdfDocument).mockImplementation(() => pdf.wait);
      registerDashPlotCommands(h.app);
      const run = h.app.run('-PLOT');
      await answer(h, /^상세한/, 'N');
      await answer(h, /^배치 이름/, '모형');
      await answer(h, /^페이지 설정 이름/, '');
      // 새 도면 모형 탭의 페이지 설정 장치는 「없음」(none_device) — PDF 장치를 고른다
      await answer(h, /^출력 장치/, 'DWG To PDF.pc3');
      await answer(h, /^파일 이름/, '');
      await answer(h, /^페이지 설정에 대한/, 'N');
      await answer(h, /^플롯을 진행/, 'Y');
      await vi.waitFor(() => expect(pdfDocument).toHaveBeenCalled());
      return { run, finish: () => pdf.open(new Blob(['%PDF'])), result: downloads };
    },
    /플롯했습니다/,
  ],
  [
    '-WBLOCK — 블록 파일 쓰기(전체 도면)',
    async (h) => {
      const save = gate<typeof SAVED>();
      const saveFn = vi.fn(() => save.wait);
      Object.assign(h.engine, { adopt: vi.fn(async () => opened(469)), save: saveFn });
      registerDashWblockCommand(h.app);
      const run = h.app.run('-WBLOCK');
      await answer(h, /^파일 이름/, 'f469');
      await answer(h, /^기존 블록 이름/, '*');
      await vi.waitFor(() => expect(saveFn).toHaveBeenCalled());
      return { run, finish: () => save.open(SAVED), result: downloads };
    },
    /썼습니다/,
  ],
  [
    'WBLOCK — 블록 파일 쓰기(전체 도면)',
    async (h) => {
      const save = gate<typeof SAVED>();
      const saveFn = vi.fn(() => save.wait);
      Object.assign(h.engine, { adopt: vi.fn(async () => opened(469)), save: saveFn });
      registerUtil2BlockCommands(h.app);
      const run = h.app.run('WBLOCK');
      await vi.waitFor(() => expect(dialogOf(/^블록 쓰기$/), '블록 쓰기 상자').not.toBeNull());
      const dlg = dialogOf(/^블록 쓰기$/)!;
      dlg.querySelector<HTMLSelectElement>('select[aria-label="원본"]')!.value = 'all';
      buttonIn(dlg, '확인')!.click();
      await vi.waitFor(() => expect(saveFn).toHaveBeenCalled());
      return { run, finish: () => save.open(SAVED), result: downloads };
    },
    /썼습니다/,
  ],
  [
    'LAYOUT SA — 배치 템플릿 쓰기',
    async (h) => {
      const save = gate<typeof SAVED>();
      const saveFn = vi.fn(() => save.wait);
      Object.assign(h.engine, { adopt: vi.fn(async () => opened(469)), save: saveFn });
      h.app.register({ name: 'LSA469', title: '배치를 템플릿으로', run: (ctx) => layoutSaveAs(h.app, ctx, 'Layout1') });
      const run = h.app.run('LSA469');
      await answer(h, /^템플릿에 저장할 배치/, '');
      await vi.waitFor(() => expect(dialogOf(/^도면 파일 작성$/), '도면 파일 작성 상자').not.toBeNull());
      buttonIn(dialogOf(/^도면 파일 작성$/)!, '저장')!.click();
      await vi.waitFor(() => expect(saveFn).toHaveBeenCalled());
      return { run, finish: () => save.open(SAVED), result: downloads };
    },
    /저장했습니다/,
  ],
  [
    'COMPAREEXPORT — 스냅샷 도면 받아들이기',
    async (h) => {
      await withCompare(h);
      const adopt = gate<ReturnType<typeof opened>>();
      const adoptFn = vi.fn(() => adopt.wait);
      const closeDoc = vi.fn();
      Object.assign(h.engine, { adopt: adoptFn, closeDoc });
      const added: string[] = [];
      vi.spyOn(h.app, 'addDocument').mockImplementation(((_res: unknown, name: string) => (added.push(name), h.st)) as never);
      const run = h.app.run('COMPAREEXPORT');
      await vi.waitFor(() => expect(adoptFn).toHaveBeenCalled());
      return {
        run,
        finish: () => adopt.open(opened(469)),
        result: () => added,
        extra: () => (closeDoc.mock.calls.some((c) => c[0] === 469) ? [] : ['③ 받은 스냅샷 워커 문서를 닫지 않음']),
      };
    },
    /스냅샷 .*열었습니다/,
  ],
  [
    'PSETUPIN — 다른 도면 읽기',
    async (h) => {
      const read = gate<ReturnType<typeof opened>>();
      const openFn = vi.fn(() => read.wait);
      Object.assign(h.engine, { open: openFn, closeDoc: vi.fn() });
      registerDashPlotCommands(h.app);
      ctl.file = drawingFile('p469.dwg');
      const run = h.app.run('PSETUPIN');
      await vi.waitFor(() => expect(openFn).toHaveBeenCalled());
      return { run, finish: () => read.open(opened(469)), result: () => h.out().filter((l) => /p469\.dwg에 가져올/.test(l)) };
    },
    /가져올 사용자 정의 페이지 설정이 없습니다|가져왔습니다/,
  ],
  [
    'LAYOUT T — 템플릿 읽기(배치 하나면 곧바로 넣음)',
    async (h) => {
      const read = gate<ReturnType<typeof opened>>();
      const openFn = vi.fn(() => read.wait);
      Object.assign(h.engine, { open: openFn, closeDoc: vi.fn() });
      h.app.register({ name: 'LT469', title: '배치 템플릿', run: (ctx) => layoutTemplate(h.app, ctx) });
      ctl.file = drawingFile('l469.dwt');
      const top = h.st.session.undoTop();
      const run = h.app.run('LT469');
      await vi.waitFor(() => expect(openFn).toHaveBeenCalled());
      return { run, finish: () => read.open(opened(469)), result: () => (h.st.session.undoTop() !== top ? [`명령 취소 맨 위 ${h.st.session.undoTop()?.label}`] : []) };
    },
    /가져왔습니다/,
  ],
  [
    '-LAYERSTATE 불러오기 — 다른 도면 읽기',
    async (h) => {
      const read = gate<ReturnType<typeof opened>>();
      const openFn = vi.fn(() => read.wait);
      Object.assign(h.engine, { open: openFn, closeDoc: vi.fn() });
      h.app.register({ name: 'LS469', title: '도면층 상태', run: (ctx) => runLayerStateOptions(h.app, ctx) });
      ctl.file = drawingFile('s469.dwg');
      const run = h.app.run('LS469');
      await answer(h, /^옵션입력/, 'I');
      await vi.waitFor(() => expect(openFn).toHaveBeenCalled());
      return {
        run,
        finish: () => read.open(opened(469)),
        result: () => h.out().filter((l) => /s469\.dwg에 가져올/.test(l)),
        // 대조: 읽은 뒤 다시 묻는 옵션을 Enter로 끝낸다
        after: () => answer(h, /^옵션입력/, ''),
      };
    },
    /가져올 도면층 상태가 없습니다|가져왔습니다/,
  ],
];

/** 멈추는 길: Esc(명령행·도면 Esc가 부르는 App.cancel)·다른 명령 시작(App.run이 앞 명령을 끊음) */
const STOPS: [string, (h: App469) => Promise<unknown> | void][] = [
  ['Esc', (h) => h.app.cancel()],
  ['다른 명령 시작', (h) => h.app.run('NOOP469')],
];

/** 멈춘 뒤 공통 판정(②·⑤): 바쁨 막을 다시 띄우지 않고 마지막은 걷힘, 「*취소*」 한 번 이하, 완료 글 0 */
function afterStop(h: App469, busyAt: number, outAt: number, done: RegExp): string[] {
  const fails: string[] = [];
  const raised = h.busy.slice(busyAt).filter((t) => t !== null);
  if (raised.length) fails.push(`② 멈춘 뒤 바쁨 막을 다시 띄움: ${raised.join(' / ')}`);
  if (h.busy.length && h.busy.at(-1) !== null) fails.push(`② 바쁨 막이 남음: ${h.busy.at(-1)}`);
  const out = h.out().slice(outAt);
  const cancels = out.filter((l) => l === '*취소*').length;
  if (cancels > 1) fails.push(`⑤ 「*취소*」 ${cancels}번`);
  const late = out.filter((l) => done.test(l));
  if (late.length) fails.push(`⑤ 멈춘 뒤 완료 글: ${late.join(' / ')}`);
  return fails;
}

/** 개체 주소(미리보기 상자의 쪽 그림 — jsdom에 없음)를 붙였다 파일 끝에 되돌린다 */
const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

beforeAll(async () => {
  patch(URL, 'createObjectURL', () => 'blob:cancel469');
  patch(URL, 'revokeObjectURL', () => {});
  // 명령이 기다리는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/compare-session'), import('../../src/app/drawingfiles'), import('../../src/app/fieldcmds')]);
});

afterEach(() => {
  ctl.file = null;
  closeCompare();
  vi.clearAllMocks();
  document.body.replaceChildren();
});

afterAll(() => {
  vi.restoreAllMocks();
  for (const f of undo.splice(0).reverse()) f();
});

// ---------------------------------------------------------------------------
// 가) 일마다 멈춤
// ---------------------------------------------------------------------------

describe('469차 가) 멈춘 뒤 늦게 끝난 일의 결과를 버린다', () => {
  describe.each(CASES)('%s', (_, start, done) => {
    it('대조: 멈추지 않으면 결과를 낸다', async () => {
      const h = realApp();
      const held = await start(h);
      held.finish();
      await held.after?.();
      await held.run;
      await settle();
      expect(held.result().length, `결과 없음 — 출력: ${h.out().join(' / ')}`).toBeGreaterThan(0);
      expect(h.out().some((l) => done.test(l)) || held.result().length > 0).toBe(true);
    });

    it.each(STOPS)('%s — 늦게 끝난 일의 결과 0·완료 글 0·바쁨 막 걷힘', async (_s, stop) => {
      const h = realApp();
      const held = await start(h);
      const busyAt = h.busy.length;
      const outAt = h.out().length;
      await stop(h);
      held.finish();
      await held.run;
      await settle();
      const fails = afterStop(h, busyAt, outAt, done);
      const got = held.result();
      if (got.length) fails.push(`① 멈춘 뒤 결과: ${got.join(' / ')}`);
      fails.push(...(held.extra?.() ?? []));
      expect(fails).toEqual([]);
    });
  });
});

// ---------------------------------------------------------------------------
// 나) XCOMPARE — 소스 글
// ---------------------------------------------------------------------------

describe('469차 나) XCOMPARE — 바뀐 파일을 다시 읽는 사이 그만두면 앞 비교를 닫지 않는다', () => {
  it('start 맨 앞이 취소 신호 확인이고 외부 참조 비교·도면 비교 닫기보다 앞(366차 30ms 틈 확인은 그대로)', () => {
    const src = readFileSync(join(process.cwd(), 'src/app/xcompare.ts'), 'utf8');
    const body = src.slice(src.indexOf('async function start('), src.indexOf('/** XCOMPARE */'));
    const at = (s: string) => body.indexOf(s);
    const first = at('if (ctx.signal?.aborted) return;');
    expect(first, 'start 안 신호 확인').toBeGreaterThan(0);
    expect(first).toBeLessThan(at('closeXCompare();'));
    expect(first).toBeLessThan(at('closeCompare();'));
    // 366차 30ms 틈 뒤 확인(블록 꼴 「{」)도 그대로 — 자리 차례는 tests/ui/latecallbacks366이 본다
    expect(at('if (ctx.signal?.aborted) {')).toBeGreaterThan(first);
  });
});
