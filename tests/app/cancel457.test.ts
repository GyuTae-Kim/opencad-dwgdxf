// @vitest-environment jsdom
/**
 * 457차 (A) 긴 작업 취소 감사(NC 335·STEP 346·SKP 349차와 같은 주제). 표는 docs/CHANGELOG.md 457차 절.
 * DWG 명령 안의 긴 일(엔진 워커·PDF 만들기)은 Esc·다른 명령 시작·탭 바꿈이 명령 취소 신호(CommandContext.signal — 366차)를 끊는다. 엔진 워커는
 * 열린 도면 모두를 쥐어 끝낼 수 없으니 그 일은 끝까지 돌고, 명령이 늦게 온 결과를 버려야 한다. 고치기 전에는 다음 넷이 「*취소*」 뒤에도 결과를 냈다:
 *  - PLOT(PDF): 쪽·PDF를 만든 뒤 내려받기와 완료 글
 *  - ETRANSMIT: 도면을 쓰고 zip을 묶은 뒤 내려받기와 완료 글
 *  - COMPARE(파일에서): 비교 도면을 읽은 뒤 앞 비교를 닫고 「도면 비교 중…」 막을 다시 띄운 다음에야 버림
 *  - IMPORT(DWG·DXF → 블록): 읽은 뒤 블록 정의를 도면에 확정
 * 가) 정적 표: 멈추는 길 셈(리드 셈 — 끊는 꼴 17줄·src/app Esc 29줄)과 명령 취소 신호를 보는 자리(파일마다). 새 긴 일·멈추는 길이 생기면 표를 고치며 판정한다.
 * 나) 진짜 App(가짜 화면·명령행·글꼴, 손으로 끝내는 엔진·PDF 만들기) — 일마다 시작 → 끝나기 전에 멈춤(Esc·다른 명령) → 늦게 끝남:
 *     ① 결과 버림(내려받기·도면 바뀜·비교 설치 0) ② 멈춘 뒤 바쁨 막이 다시 뜨지 않고 마지막은 걷힘 ③ 앞 상태 그대로(앞 비교·명령 취소 맨 위)
 *     ④ 읽은 비교 도면의 워커 문서는 닫음 ⑤ 「*취소*」 한 번 이하·완료 글 0. 대조: 멈추지 않으면 결과를 낸다.
 * 셈 밖: 도면 열기(멈추는 길 없음 — 결정 거리), 코어(워커 안). 가짜(내려받기·PDF·파일 고르기·비교 도구 막대)와 붙인 마디는 파일 끝에 되돌린다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { activeCompare, closeCompare, registerCompareCommands } from '../../src/app/compare';
import { CompareSession } from '../../src/app/compare-session';
import { DocState } from '../../src/app/docstate';
import { download, pdfDocument } from '../../src/app/export';
import { registerFileExportCommands } from '../../src/app/filecmds-export';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerPlotCommands } from '../../src/app/plot';
import { registerTransmitCommands } from '../../src/app/transmit';
import { type CadDocument, type Entity, MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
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
// 내려받기·PDF 만들기는 시험이 센다. 모형 플롯 쪽은 장면으로 그리니 빈 쪽(용지만 — print388 꼴)
vi.mock('../../src/app/export', async (orig) => ({
  ...(await orig<object>()),
  download: vi.fn(),
  pdfDocument: vi.fn(),
  modelPage: () => ({ width: 420, height: 297, layers: [], background: 0xffffff, lwScale: 1 }),
}));
vi.mock('../../src/app/drawingfiles', async (orig) => ({ ...(await orig<object>()), pickFiles: async () => (ctl.file ? [ctl.file] : []) }));
// 비교 도구 막대는 빈 칸(셸이 없는 시험 앱 — latecallbacks366 꼴), 비교할 도면은 「찾아보기」로 고른 파일
vi.mock('../../src/app/compare-ui', async (orig) => ({
  ...(await orig<object>()),
  CompareToolbar: class {
    update(): void {}
    setVisible(): void {}
    dispose(): void {}
  },
  chooseDrawing: async () => 'browse',
  pickDrawingFile: async () => ctl.file,
}));

const ROOT = process.cwd();
const rel = (f: string) => relative(ROOT, f).split('\\').join('/');

// ---------------------------------------------------------------------------
// 도우미
// ---------------------------------------------------------------------------

/** 손으로 여는 기다림(늦게 끝나는 워커·PDF 만들기) */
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

/** 모형 공간에 선 하나가 든 도면(IMPORT가 블록으로 옮길 것) */
function lineDoc(): CadDocument {
  const d = createNewDocument('metric');
  const ms = d.blocks.get(MODEL_SPACE)!;
  const e = { ...entityDefaults(), type: 'LINE', handle: 'A457', owner: ms.recordHandle, start: { x: 0, y: 0, z: 0 }, end: { x: 10, y: 0, z: 0 } } as unknown as Entity;
  ms.entities.push(e);
  d.entityIndex.set(e.handle, e);
  return d;
}

/** 워커가 돌려준 것처럼(열기 결과) */
const opened = (docId: number, doc: CadDocument) => ({ docId, doc, readMs: 0, model: { ms: 0, list: { minX: 0, minY: 0, maxX: 10, maxY: 10, entities: [] } } });

type App457 = RealApp & { busy: (string | null)[] };

/** 진짜 App(가짜 화면·명령행·엔진·글꼴) — 바쁨 막 글을 모으고, 「다른 명령」으로 쓸 빈 명령을 둔다 */
function realApp(): App457 {
  const h = makeApp();
  const busy: (string | null)[] = [];
  h.app.ui.setBusy = (t: string | null) => void busy.push(t);
  h.app.register({ name: 'NOOP457', title: '빈 명령', run: async () => undefined });
  return { ...h, busy };
}

/** 멈추는 길: Esc(명령행·도면 Esc가 부르는 App.cancel)·다른 명령 시작(App.run이 앞 명령을 끊음) */
const STOPS: [string, (h: App457) => Promise<unknown> | void][] = [
  ['Esc', (h) => h.app.cancel()],
  ['다른 명령 시작', (h) => h.app.run('NOOP457')],
];

/** 멈춘 뒤 공통 판정(②·⑤): 바쁨 막을 다시 띄우지 않고 마지막은 걷힘, 「*취소*」 한 번 이하, 완료 글 0 */
function afterStop(h: App457, busyAt: number, outAt: number, done: RegExp): string[] {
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

const dialogOf = (re: RegExp) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => re.test(d.getAttribute('aria-label') ?? '')) ?? null;
const buttonIn = (root: ParentNode, label: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => (b.textContent ?? '').trim() === label) ?? null;

beforeAll(async () => {
  // 명령이 기다리는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/compare-session'), import('../../src/app/drawingfiles')]);
});

afterEach(() => {
  ctl.file = null;
  closeCompare();
  vi.clearAllMocks();
  localStorage.removeItem('opencad.etransmit');
  document.body.replaceChildren();
});

afterAll(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// 가) 정적 표
// ---------------------------------------------------------------------------

/** 끊는 꼴(리드 셈과 같은 글): 워커 끝냄·받기 끊개·끊김 확인·끊기 */
const PRIMS = /terminate\(|AbortController|signal\.aborted|\.abort\(/;
/**
 * 명령 취소 신호를 보는 자리(파일마다) — 366차 비교 둘·449차 PDF 셋·457차 PLOT 넷·ETRANSMIT·COMPARE 파일 읽기·IMPORT
 * + 469차(tests/app/cancel469): PUBLISH 둘·미리보기 하나(plot)·-PLOT 둘·PSETUPIN 읽기(dashcmds-plot)·-WBLOCK·WBLOCK·스냅샷(compare)·
 *   XCOMPARE start 맨 앞·LAYOUT T·SA(layoutcmds-file)·-LAYERSTATE 불러오기
 * + 471차(tests/app/lateexport471): PNGOUT·JPGOUT·BMPOUT 하나·SVGOUT 하나(editor)·WMFOUT 쪽 뒤(filecmds-export)·PASTESPEC 클립보드·그림 뒤(blkcmds-misc)
 */
const SIGNAL_TABLE: Record<string, number> = {
  // 798차: 면적 산출 근거 — 방을 다시 재는 사이 그만두었거나 다른 도면으로 갔으면 창을 열지 않고, 표의 자리를 묻는 사이면 넣지 않는다
  // 822차 +1: 대지의 둘레를 고르다 그만두면 앞의 넓이로 둔다
  'src/app/basis-ui.ts': 3,
  'src/app/basis.ts': 1,
  'src/app/blkcmds-misc.ts': 2,
  'src/app/blkcmds-xref.ts': 1,
  // 785차 +1: 바뀐 것 목록의 조각을 받는 사이
  'src/app/compare.ts': 5,
  // 804차 하나: 도면과 달라진 표가 있는지 보는 사이 그만두었으면 내지 않는다
  'src/app/dashcmds-plot.ts': 3,
  'src/app/editcmds2-image.ts': 1,
  // 794차: 여러 도면 수량의 표를 넣는 길 — 도면 글꼴로 그릴 수 있는 말을 고르는 사이와 자리를 묻는 사이
  'src/app/qtyset-ui.ts': 2,
  'src/app/filecmds-export.ts': 2,
  'src/app/layerstate-cmd.ts': 1,
  'src/app/layoutcmds-file.ts': 2,
  'src/app/pdfimport.ts': 1,
  // 716차 7 → 5(-PLOT 2 → 1): 쪽·PDF를 만드는 사이의 멈춤은 withPlotProgress가 걸음마다 보고 null을 돌려준다 — 남은 것은 끝난 뒤 한 번씩(PLOT 셋·PUBLISH·미리보기)
  // 804차 둘: 플롯과 게시 — 도면과 달라진 것을 묻는 사이 그만두었으면 내지 않는다
  'src/app/plot.ts': 7,
  // 776차: 빠른 측정의 조각을 받은 뒤 — 그만두었으면 뒤에 시작한 명령의 덧그림을 지우지 않는다
  'src/app/quickcmd.ts': 1,
  // 777차: 방 면적표 — 조각을 받거나 방을 다시 재는 사이 그만두었거나 다른 도면으로 갔으면 판을 열지 않고 표·글자·CSV를 만들지 않는다
  'src/app/roomcmd.ts': 1,
  // 803차: 도면을 준비하거나 점과 객체를 묻는 사이 그만두었으면 점을 넣지 않는다. 표의 자리를 묻다 그만두었으면 넣지 않는다
  'src/app/pointset-ui.ts': 3,
  'src/app/pointset.ts': 1,
  // 804차: 인쇄하기 전의 물음 — 묻거나 맞추는 사이 그만두었으면 내지 않는다
  'src/app/drawnlate.ts': 3,
  // 804차: 도면을 준비하거나 구역과 기호를 묻는 사이 그만두었으면 넣지 않는다. 표의 자리를 묻다 그만두었으면 넣지 않는다
  'src/app/runqty-ui.ts': 3,
  'src/app/runqty.ts': 1,
  // 808차: 기호 세기 — 도면을 준비하거나 기호와 구역을 묻는 사이 그만두었으면 넣지 않는다(모은 표의 것은 811차에 manyfiles-ui.ts로)
  'src/app/symbolcount-ui.ts': 1,
  'src/app/symbolcount.ts': 1,
  // 810차: 주차 구획 — 도면을 준비하거나 점과 쪽을 묻는 사이, 자리를 채우는 사이(쉬는 자리마다), 표의 자리를 묻는 사이 그만두었으면 놓거나 넣지 않는다
  'src/app/parking-ui.ts': 1,
  'src/app/parking.ts': 1,
  // 811차: 계단 — 도면을 준비하거나 점을 묻는 사이, 도면에 적을 말을 정하는 사이, 표의 자리를 묻는 사이 그만두었으면 넣거나 고치지 않는다
  'src/app/stairs-ui.ts': 1,
  'src/app/stairs.ts': 3,
  // 812차: 관로 — 도면을 준비하거나 선과 점을 묻는 사이, 도면에 적을 말을 정하는 사이, 표의 자리를 묻는 사이 그만두었으면 넣거나 고치지 않는다
  'src/app/sewer-ui.ts': 1,
  'src/app/sewer-draw.ts': 4,
  // 813차: 철근 — 도면을 준비하거나 선과 점을 묻는 사이, 도면에 적을 말을 정하는 사이 그만두었으면 넣거나 고치지 않는다
  'src/app/rebar-ui.ts': 1,
  'src/app/rebar-draw.ts': 2,
  // 815차: 보 · 기둥 물량 — 도면을 준비하거나 네모의 두 구석을 묻는 사이, 표의 자리를 묻는 사이 그만두었으면 바꾸거나 넣지 않는다
  'src/app/frame-ui.ts': 3,
  'src/app/frame.ts': 1,
  // 831차: 철골 물량 — 위와 같다
  'src/app/steel-ui.ts': 2,
  'src/app/steel.ts': 1,
  // 816차: 벽 물량 — 위와 같다
  'src/app/wallqty-ui.ts': 2,
  'src/app/wallqty.ts': 1,
  // 818차: 물량 내역서 — 도면을 준비하거나 표의 자리를 묻거나 다시 모으는 사이 그만두었으면 열거나 넣거나 고치지 않는다
  // 832차 +2: 구역의 둘레를 고르거나 점으로 찍는 사이 그만두었으면 넣지 않는다
  'src/app/bill-ui.ts': 3,
  // 833차 1: 견준 그림을 넣기 전에 기다리는 사이 그만두었거나 다른 도면으로 갔으면 넣지 않는다
  'src/app/billdiff-ui.ts': 1,
  // 834차 3: 모형의 그림을 받거나 점을 찍는 사이 그만두었거나 다른 도면으로 갔으면 아무것도 바꾸지 않는다
  // 835차 +3: 여러 층의 도면을 읽는 동안, 뚫을 방과 구멍을 찍는 동안 그만두었거나 다른 도면으로 갔으면 아무것도 바꾸지 않는다
  'src/app/bim-ui.ts': 6,
  'src/app/bill.ts': 2,
  // 819차: 방의 전개도 — 도면을 준비하거나 방과 자리를 묻거나 도면 글꼴의 말을 정하는 사이 그만두었거나 다른 도면으로 갔으면 열거나 넣거나 맞추지 않는다
  'src/app/elev-ui.ts': 1,
  'src/app/elev.ts': 2,
  // 820차: 타일 나누기 — 위와 같다. 면의 점이나 표의 자리를 묻는 사이
  'src/app/tile-ui.ts': 1,
  'src/app/tile.ts': 2,
  // 822차: 전기 회로 — 위와 같다. 분전반의 그림이나 묶을 기구를 고르거나 표의 자리를 묻는 사이
  'src/app/circuit-ui.ts': 1,
  'src/app/circuit.ts': 2,
  // 823차: 조도 계산 — 위와 같다. 방의 둘레를 고르거나 표의 자리를 묻는 사이
  'src/app/light-ui.ts': 1,
  'src/app/light.ts': 2,
  // 824차: 덮는 범위 — 위와 같다. 방의 둘레나 기호를 고르거나 표의 자리를 묻는 사이
  'src/app/cover-ui.ts': 1,
  'src/app/cover.ts': 2,
  // 817차: 기초 · 슬래브 물량 — 위와 같다
  'src/app/slab-ui.ts': 2,
  'src/app/slab.ts': 1,
  // 827차: 지붕 물량 — 위와 같다. 지붕의 선이나 표의 자리를 묻는 사이
  'src/app/roof-ui.ts': 2,
  'src/app/roof.ts': 1,
  // 828차: 포장 · 경계석 물량 — 위와 같다. 포장의 선이나 표의 자리를 묻는 사이
  'src/app/pave-ui.ts': 2,
  'src/app/pave.ts': 1,
  // 829차: 방수 · 단열 · 미장 물량의 표의 자리와, 번호를 매길 블록을 묻고 창을 연 사이 — 위와 같다
  'src/app/coat-ui.ts': 1,
  'src/app/coat.ts': 1,
  'src/app/attseq.ts': 2,
  // 830차: 천장 나누기의 표의 자리와 시작점을 묻는 사이, 넣은 것을 맞추기 전 — 위와 같다
  'src/app/ceil-ui.ts': 1,
  'src/app/ceil.ts': 3,
  // 806차: 모은 표의 자리를 묻는 사이 그만두었으면 넣지 않는다(811차에 배관 · 기호 · 주차의 것을 하나로). 합칠 구름을 고르는 사이도 같다
  'src/app/manyfiles-ui.ts': 1,
  'src/app/reviseset-ui.ts': 1,
  // 805차: 지반 — 모형을 준비하거나 자리와 객체를 묻는 사이, 표의 말을 정하는 사이 그만두었으면 넣지 않는다
  'src/app/terrain-ui.ts': 2,
  'src/app/terrain-draw.ts': 1,
  'src/app/terrain-put.ts': 2,
  // 802차: 평면을 두르다 그만두었으면 판을 열지 않는다
  'src/app/plandim-ui.ts': 1,
  // 783차: 도면층 물량표 — 조각을 받거나 그림을 기다리거나 세는 사이 그만두었거나 다른 도면으로 갔으면 판을 열지 않고 글·CSV를 남기지 않는다(세는 일은 판이 이어서 마친다)
  // 784차 +1: 표를 넣을 자리를 묻거나 도면 글꼴을 받는 사이에도 같다. 표를 만들지 않는다
  'src/app/layerqty.ts': 3,
  // 784차: 표를 넣기 전에 글꼴 조각을 받는 사이 — 그만두었거나 다른 도면으로 갔으면 자리를 묻지 않는다(방 면적표와 물량표)
  'src/app/sheettable.ts': 1,
  // 785차: 도면 비교의 바뀐 것 목록 — 조각을 받거나 짝을 찾는 사이 그만두었거나 비교를 닫았으면 판을 열지 않고 글·CSV를 남기지 않는다(찾는 일은 판이 이어서 한다)
  'src/app/comparelist.ts': 1,
  // 786차: 도면에 넣는 표와 번호 — 자리를 묻고 찾는 사이 그만두었으면 넣지 않는다
  'src/app/comparemarks.ts': 3,
  'src/app/transmit.ts': 1,
  'src/app/util2-blocks.ts': 1,
  'src/app/wblockcmd.ts': 1,
  'src/app/xcompare.ts': 2,
  'src/editor.ts': 2,
};

describe('457차 가) 멈추는 길 표(정적)', () => {
  // 745차 20 → 21: app.ts 명령 끝의 고른 것 풀기(deselect)가 다른 명령에 끊겼는지 봄 — 멈추는 길이 아니라 끝난 뒤 판정
  // 765차 21 → 22: app/pdfsnaps.ts 쪽 하나를 다 읽은 워커를 끄는 줄 — 멈추는 길이 아니라 끝난 뒤 정리(읽는 동안 화면을 막지 않고, 결과는 파일에 매달려 다른 도면도 쓴다)
  it('끊는 꼴 22줄·src/app Esc 58줄(834차 IFC 판 1과 833차 두 판의 물량 견주기 판 1과 831차 철골 판 1과 830차 천장 판 1과 829차 방수 판 1과 828차 포장 판 1과 827차 지붕 판 1과 824차 덮는 범위 판 1과 823차 조도 계산 판 1과 822차 전기 회로 판 1과 820차 타일 나누기 판 1과 819차 전개도 판 1과 818차 물량 내역서 판 1과 817차 기초 · 슬래브 판 1과 816차 벽 판 1과 815차 보 · 기둥 판 1과 813차 철근 판 1과 812차 관로 판 1과 811차 계단 판 1과 810차 주차 구획 판 1과 808차 기호 세기 판 1과 805차 지반 판 1과 804차 배관 · 배선 수량 판 1과 803차 점 번호 판 1과 802차 평면 치수 판 1과 785차 비교의 바뀐 것 목록 판 1을 더함. 리드 셈 29 + 459차 browserKey 1 − 747차 하나로 모은 guardKeys 1 + 777차 방 면적표 판 1 + 783차 도면층 물량표 판 1)이 그대로이고, 명령 취소 신호를 보는 자리가 표와 같다', () => {
    const fails: string[] = [];
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) => {
        const p = join(d, n);
        return statSync(p).isDirectory() ? walk(p) : /\.ts$/.test(n) ? [p] : [];
      });
    let prims = 0;
    let esc = 0;
    const seen: Record<string, number> = {};
    for (const f of walk(join(ROOT, 'src'))) {
      const text = readFileSync(f, 'utf8');
      const lines = text.split('\n');
      prims += lines.filter((l) => PRIMS.test(l)).length;
      if (rel(f).startsWith('src/app/')) esc += lines.filter((l) => l.includes(`'Escape'`)).length;
      const n = text.split('ctx.signal?.aborted').length - 1;
      if (n) seen[rel(f)] = n;
    }
    // +2(19): 도구 쪽 공통 몸(src/convert/tool.ts — DWG 버전 변환·PDF 변환 쪽이 함께 씀, 버전 변환 쪽 page.ts에서 옮김) 사건 듣개를 한 번에 떼는 AbortController·abort() — 긴 일을 멈추는 길이 아니다(변환은 비우기·다시 변환이 늦은 결과를 버린다 — queue.ts)
    // +1(20): 674차 app/engine.ts EngineClient.cancel의 worker.terminate() — 도구 쪽 「목록 비우기」·다시 처리가 돌던 엔진 변환·열기를 멈추는 길
    // (워커는 일 하나만 멈출 메시지가 없어 워커를 끔 — 기다리는 요청이 있을 때만, 다음 요청이 새 워커. 위 +2의 「늦은 결과를 버린다」는 그대로이고 이제 돌던 일도 멈춘다)
    if (prims !== 22) fails.push(`끊는 꼴 ${prims}줄(표 22) — 새 긴 일·멈추는 길이면 판정해 표에`);
    // 459차 +1: keys.ts browserKey의 Shift+Esc 판정 줄 — 브라우저 작업 관리자로 넘기는 것(멈추는 길 아님)
    // 777차 +1: roompanel.ts — 고치던 이름을 되돌리고, 그다음은 도는 명령을 app.cancel()로 끝낸다(명령이 없으면 판을 닫음)
    // 783차 +1: layerqty-panel.ts — 판을 닫는다(긴 일을 멈추지 않는다: 세는 일은 나눠 돌고 판이 닫혀 있으면 보이지 않는다)
    // 785차 +1: comparelist-panel.ts — 판을 닫는다(긴 일을 멈추지 않는다: 짝을 찾는 일은 나눠 돌고, 비교를 닫거나 다시 비교하면 스스로 그만둔다)
    // 798차 +1: basis-ui.ts — 선을 긋는 중의 Esc는 긋기만 그만둔다(긴 일을 멈추지 않는다: PDF 만들기는 「멈추기」 단추가 멈춘다)
    // 802차 +1: plandim-ui.ts — 판을 닫는다(긴 일을 멈추지 않는다: 평면을 읽는 일은 한 번에 끝난다)
    // 803차 +1: pointset-ui.ts — 판을 닫는다(긴 일을 멈추지 않는다: 점을 모으고 넣는 일은 한 번에 끝난다)
    // 804차 +1: runqty-ui.ts — 판을 닫는다(세는 일은 한 번에 끝난다)
    // 805차 +1: terrain-ui.ts — 판을 닫는다(셈은 한 번에 끝난다)
    // 808차 +1: symbolcount-ui.ts — 판을 닫으며 찾던 것을 멈춘다(「멈추기」 단추와 같은 길 — SymbolCount.stop)
    // 810차 +1: parking-ui.ts — 판을 닫으면 채우던 것도 그친다(쉬는 자리에서 판을 본다)
    // 811차 +1: stairs-ui.ts — 판만 닫는다(오래 도는 일이 없다)
    // 812차 +1: sewer-ui.ts — 판만 닫는다(오래 도는 일이 없다)
    // 813차 +1: rebar-ui.ts — 판만 닫는다(오래 도는 일이 없다)
    // 815차 +1: frame-ui.ts — 판만 닫는다(오래 도는 일이 없다)
    // 816차 +1: wallqty-ui.ts — 위와 같다
    // 817차 +1: slab-ui.ts — 위와 같다
    // 818차 +1: bill-ui.ts — 판만 닫는다. 모으는 일은 끝까지 돌고 닫힌 판에는 그리지 않는다
    // 819차 +1: elev-ui.ts, 820차 +1: tile-ui.ts, 822차 +1: circuit-ui.ts, 823차 +1: light-ui.ts, 824차 +1: cover-ui.ts, 827차 +1: roof-ui.ts, 828차 +1: pave-ui.ts, 829차 +1: coat-ui.ts, 830차 +1: ceil-ui.ts, 831차 +1: steel-ui.ts, 833차 +1: billdiff-ui.ts, 834차 +1: bim-ui.ts — 판만 닫는다
    if (esc !== 58) fails.push(`src/app Esc ${esc}줄(표 58) — 새 Esc 길이면 긴 일을 멈추는지 판정해 표에`);
    for (const [f, n] of Object.entries(seen)) if (SIGNAL_TABLE[f] !== n) fails.push(`${f}: 신호 확인 ${n}(표 ${SIGNAL_TABLE[f] ?? '없음'})`);
    for (const f of Object.keys(SIGNAL_TABLE)) if (!(f in seen)) fails.push(`표의 ${f}에 신호 확인이 없음`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 일마다 멈춤 — PLOT(PDF)
// ---------------------------------------------------------------------------

describe('457차 나) PLOT(PDF) — PDF를 만드는 사이 멈추면 내려받지 않는다', () => {
  /** PLOT 상자에서 확인 → PDF 만들기에서 붙잡힘 */
  async function plotToPdf(h: App457): Promise<{ run: Promise<void>; pdf: ReturnType<typeof gate<Blob>> }> {
    const pdf = gate<Blob>();
    vi.mocked(pdfDocument).mockImplementation(() => pdf.wait);
    // 모형 장면은 있는 것으로(가짜 엔진은 그리지 않는다)
    h.app.ensureScene = async () => undefined;
    registerPlotCommands(h.app);
    const run = h.app.run('PLOT');
    await vi.waitFor(() => expect(dialogOf(/^플롯$/), '플롯 상자').not.toBeNull());
    buttonIn(dialogOf(/^플롯$/)!, '확인')!.click();
    await vi.waitFor(() => expect(pdfDocument).toHaveBeenCalled());
    return { run, pdf };
  }

  it('대조: 멈추지 않으면 PDF를 내려받고 완료 글', async () => {
    const h = realApp();
    const { run, pdf } = await plotToPdf(h);
    pdf.open(new Blob(['%PDF']));
    await run;
    expect(vi.mocked(download).mock.calls.map((c) => c[1])).toEqual(['t.pdf']);
    expect(h.out()).toContain('PDF 1쪽을 저장했습니다.');
  });

  it.each(STOPS)('%s — 늦게 끝난 PDF를 내려받지 않고 완료 글 0', async (_, stop) => {
    const h = realApp();
    const { run, pdf } = await plotToPdf(h);
    const busyAt = h.busy.length;
    const outAt = h.out().length;
    await stop(h);
    pdf.open(new Blob(['%PDF']));
    await run;
    await settle();
    const fails = afterStop(h, busyAt, outAt, /쪽을 저장했습니다/);
    if (vi.mocked(download).mock.calls.length) fails.push(`① 멈춘 뒤 내려받기 ${vi.mocked(download).mock.calls.length}`);
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) ETRANSMIT
// ---------------------------------------------------------------------------

describe('457차 나) ETRANSMIT — 도면을 쓰는 사이 멈추면 zip을 내려받지 않는다', () => {
  async function transmitting(h: App457): Promise<{ run: Promise<void>; save: ReturnType<typeof gate<{ data: Uint8Array; warnings: never[]; ms: number }>> }> {
    const save = gate<{ data: Uint8Array; warnings: never[]; ms: number }>();
    const saveFn = vi.fn(() => save.wait);
    Object.assign(h.engine, { save: saveFn, adopt: vi.fn(async () => opened(99, createNewDocument('metric'))) });
    registerTransmitCommands(h.app);
    const run = h.app.run('ETRANSMIT');
    await vi.waitFor(() => expect(document.querySelector('.et-dlg'), '전송 상자').not.toBeNull());
    buttonIn(document.querySelector('.et-dlg')!.closest('.dialog') ?? document.body, '확인')!.click();
    await vi.waitFor(() => expect(saveFn).toHaveBeenCalled());
    return { run, save };
  }

  it('대조: 멈추지 않으면 zip을 내려받고 완료 글', async () => {
    const h = realApp();
    const { run, save } = await transmitting(h);
    save.open({ data: new Uint8Array([1, 2, 3]), warnings: [], ms: 0 });
    await run;
    expect(vi.mocked(download).mock.calls.map((c) => c[1])).toEqual(['t.zip']);
    expect(h.out().some((l) => l.includes('만들었습니다(파일'))).toBe(true);
    expect(h.busy.at(-1)).toBeNull();
  });

  it.each(STOPS)('%s — 늦게 끝난 패키지를 내려받지 않고 완료 글 0·바쁨 막 걷힘', async (_, stop) => {
    const h = realApp();
    const { run, save } = await transmitting(h);
    const busyAt = h.busy.length;
    const outAt = h.out().length;
    await stop(h);
    save.open({ data: new Uint8Array([1, 2, 3]), warnings: [], ms: 0 });
    await run;
    await settle();
    const fails = afterStop(h, busyAt, outAt, /만들었습니다\(파일/);
    if (vi.mocked(download).mock.calls.length) fails.push(`① 멈춘 뒤 내려받기 ${vi.mocked(download).mock.calls.length}`);
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) COMPARE(파일에서)
// ---------------------------------------------------------------------------

const RESULT = { onlyCurrent: [], onlyCompare: [], common: 0, filtered: { current: 0, compare: 0 }, sameLineage: false };

describe('457차 나) COMPARE(파일에서) — 비교 도면을 읽는 사이 멈추면 앞 비교·바쁨 막을 건드리지 않고 워커 문서를 닫는다', () => {
  beforeEach(() => {
    // 비교 계산·그리기는 셈 밖(가짜 화면) — 설치·닫기만 센다(latecallbacks366 꼴)
    vi.spyOn(CompareSession.prototype, 'compare').mockImplementation(function (this: CompareSession) {
      this.result = RESULT as never;
      return RESULT as never;
    });
    vi.spyOn(CompareSession.prototype, 'install').mockImplementation(() => {});
  });

  /** 열린 둘째 도면과 비교해 둔 뒤(앞 비교), 파일에서 고른 도면으로 다시 비교 — 읽기에서 붙잡힘 */
  async function comparing(h: App457): Promise<{ run: Promise<void>; read: ReturnType<typeof gate<ReturnType<typeof opened>>>; prev: CompareSession; closeDoc: ReturnType<typeof vi.fn> }> {
    registerCompareCommands(h.app);
    const doc = createNewDocument('metric');
    const st2 = new DocState(2, doc, 'u.dwg', 0, 0);
    st2.session = new EditSession(doc, () => {});
    bindCommitHooks(h.app, st2);
    h.app.docs.push(st2);
    await h.app.run('-COMPARE', 'u.dwg');
    const prev = activeCompare()!;
    expect(prev, '앞 비교(시험 전제)').not.toBeNull();
    const read = gate<ReturnType<typeof opened>>();
    const openFn = vi.fn(() => read.wait);
    const closeDoc = vi.fn();
    Object.assign(h.engine, { open: openFn, closeDoc });
    ctl.file = drawingFile('c457.dwg');
    const run = h.app.run('COMPARE');
    await vi.waitFor(() => expect(openFn).toHaveBeenCalled());
    return { run, read, prev, closeDoc };
  }

  it('대조: 멈추지 않으면 고른 파일과의 비교로 바뀐다', async () => {
    const h = realApp();
    const { run, read, prev } = await comparing(h);
    read.open(opened(457, createNewDocument('metric')));
    await run;
    expect(activeCompare()).not.toBe(prev);
    expect(activeCompare()?.src.name).toBe('c457.dwg');
  });

  it.each(STOPS)('%s — 앞 비교 그대로·바쁨 막 다시 안 뜸·읽은 워커 문서 닫음', async (_, stop) => {
    const h = realApp();
    const { run, read, prev, closeDoc } = await comparing(h);
    const busyAt = h.busy.length;
    const outAt = h.out().length;
    await stop(h);
    read.open(opened(457, createNewDocument('metric')));
    await run;
    await settle();
    const fails = afterStop(h, busyAt, outAt, /비교했습니다/);
    if (activeCompare() !== prev) fails.push(`③ 앞 비교가 바뀜(지금 ${activeCompare()?.src.name ?? '없음'})`);
    if (!closeDoc.mock.calls.some((c) => c[0] === 457)) fails.push('④ 읽은 비교 도면의 워커 문서를 닫지 않음');
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) IMPORT
// ---------------------------------------------------------------------------

describe('457차 나) IMPORT(도면 → 블록) — 읽는 사이 멈추면 블록을 넣지 않는다', () => {
  async function importing(h: App457): Promise<{ run: Promise<void>; read: ReturnType<typeof gate<ReturnType<typeof opened>>> }> {
    const read = gate<ReturnType<typeof opened>>();
    const openFn = vi.fn(() => read.wait);
    Object.assign(h.engine, { open: openFn, closeDoc: vi.fn() });
    registerFileExportCommands(h.app, (c) => h.app.register(c));
    ctl.file = drawingFile('b457.dwg');
    const run = h.app.run('IMPORT');
    await vi.waitFor(() => expect(openFn).toHaveBeenCalled());
    return { run, read };
  }

  it('대조: 멈추지 않으면 블록 B457을 만든다(명령 취소 한 단계)', async () => {
    const h = realApp();
    const { run, read } = await importing(h);
    read.open(opened(458, lineDoc()));
    await run;
    expect(h.doc.blocks.has(tableKey('b457'))).toBe(true);
    expect(h.st.session.undoTop()?.label).toBe('IMPORT');
  });

  it.each(STOPS)('%s — 늦게 읽힌 도면으로 블록을 만들지 않고 도면·명령 취소 맨 위 그대로', async (_, stop) => {
    const h = realApp();
    const top = h.st.session.undoTop();
    const { run, read } = await importing(h);
    const busyAt = h.busy.length;
    const outAt = h.out().length;
    await stop(h);
    read.open(opened(458, lineDoc()));
    await run;
    await settle();
    const fails = afterStop(h, busyAt, outAt, /블록 .*(만들었습니다|재정의했습니다)/);
    if (h.doc.blocks.has(tableKey('b457'))) fails.push('① 멈춘 뒤 블록 B457을 만듦');
    if (h.st.session.undoTop() !== top) fails.push(`③ 명령 취소 맨 위가 바뀜(${h.st.session.undoTop()?.label})`);
    expect(fails).toEqual([]);
  });
});
