// @vitest-environment jsdom
/**
 * 449차 (A) 겹친 비동기 일 견딤 감사(경쟁 상태 — NC 327·SKP 341·STEP 338차와 같은 주제). 표는 docs/CHANGELOG.md 449차 절.
 * 사용자가 한 일이 끝나기 전에 다음 일을 해도 늦게 끝난 앞 일이 뒤 일의 결과를 덮거나, 그만둔 일의 상자를 다시 띄우거나,
 * 앞 문서·끈 워커의 결과·오류를 뒤 문서에 섞지 않는지를 차례를 뒤집어(손으로 끝내는 가짜 워커·PDF 해석기·다시 그리기) 센다.
 *  가) 정적 표: 기다림 줄 119(36파일 — 주석 줄 밖, 파일 주소로 열기가 둘·공유용 HTML이 하나·위챗 띠가 하나·저장할 때의 탭으로 열기(713차)가 둘·공유 받은 큰 파일 기록 지우기(733차)가 둘·PDF 밑그림의 스냅 읽기(765차)가 셋·빠른 측정 조각 받기(776차)가 하나 더함)과 막는 꼴 자리. 새 기다림이 생기면 표를 고치며 판정한다
 *  나) ⑥⑦ 끈 워커의 늦은 오류 사건 둘·늦은 메시지 셋 — 진짜 App + 진짜 EngineClient + 가짜 Worker: 새 워커로 여는 도면 B가 실패하지 않고 알림 0
 *  다) ① 겹친 열기 — 뒤 열기가 먼저 끝나고 앞 열기가 늦게 끝나도 두 도면 모두 제 탭(덮지 않음), 바쁨 막은 마지막 열기가 걷는다
 *  라) ③ PDF 해석기 조각을 기다리는 명령 셋(PDFIMPORT·PDFATTACH·PDFLAYERS) — Esc로 그만둔 뒤 늦은 상자 0·초점 그대로(대조: 그만두지 않으면 상자)
 *  마) 전체 보기 — 다시 그리기를 기다리는 사이 다른 도면 탭을 고르면 그 도면의 화면은 그대로(대조: 그대로면 전체 보기)
 *  바) ④ 언어 메뉴 — 사전을 받는 동안 메뉴 단추가 꺼져 둘째 고르기가 없다(site-kit)
 * ② 주소 열기 「취소」는 tests/app/openlink413, ⑤ 두 번 누름은 tests/ui/doubletap405가 고정한다.
 * 가짜(Worker 전역·콘솔·장면 올리기)와 붙인 마디는 파일 끝에 되돌린다.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createLanguageMenu } from 'opencad-site-kit/i18n/language-menu';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { registerBlkXrefCommands } from '../../src/app/blkcmds-xref';
import { DocState } from '../../src/app/docstate';
import { registerEditCmds2Image } from '../../src/app/editcmds2-image';
import type { EngineClient } from '../../src/app/engine';
import { presetPdfImportFile, registerPdfImportCommands } from '../../src/app/pdfimport';
import { linkPdfFiles } from '../../src/app/refs';
import type { CadDocument } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { EditSession } from '../../src/edit/session';
import type { FromWorker, ToWorker } from '../../src/worker/protocol';
import { makeApp, settle, type RealApp } from '../polish/real-app';

/** PDF 해석기(조각·PDF 읽기)를 시험이 붙잡는다 — hold가 있으면 그것이 풀릴 때까지, calls는 닿은 수 */
const ctl = vi.hoisted(() => ({
  file: null as File | null,
  hold: null as Promise<void> | null,
  calls: 0,
  layers: [{ id: 'L1', name: 'A', visible: true }],
}));

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/loadpreview', () => ({ LoadPreview: class { empty = true; add() {} dispose() {} } }));
vi.mock('../../src/app/blkcmds-io', async (orig) => ({ ...(await orig<object>()), pickOneFile: async () => ctl.file }));
vi.mock('../../src/app/pdfraster', () => ({
  openPdf: async () => {
    ctl.calls++;
    await ctl.hold;
    return { pdf: { numPages: 1, getPage: async () => ({ getViewport: () => ({ width: 100, height: 100 }) }) }, close: async () => {} };
  },
  pdfLayers: async () => ctl.layers,
  rasterPage: async () => null,
}));
vi.mock('../../src/app/pdfvector', () => ({
  pdfPageCount: async () => {
    ctl.calls++;
    await ctl.hold;
    return 1;
  },
  extractPdfPage: async () => {
    throw new Error('extractPdfPage');
  },
}));

const ROOT = process.cwd();
const SELF = 'tests/app/race449.test.ts';

// ---------------------------------------------------------------------------
// 가짜 워커·기록
// ---------------------------------------------------------------------------

class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onmessageerror: ((ev: MessageEvent) => void) | null = null;
  posted: ToWorker[] = [];
  terminated = false;
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(m: ToWorker) {
    this.posted.push(m);
  }
  terminate() {
    this.terminated = true;
  }
  /** 워커가 보낸 것처럼 */
  send(m: FromWorker) {
    this.onmessage!({ data: m } as MessageEvent<FromWorker>);
  }
  idsOf(type: 'open'): number[] {
    return this.posted.filter((m) => m.type === type).map((m) => (m as { id: number }).id);
  }
}
const pendingOf = (c: EngineClient) => (c as unknown as { pending: Map<number, unknown> }).pending;
const scene = (id: number, docId: number): FromWorker => ({ type: 'scene', id, docId, space: '*Model_Space', scene: { ms: 0 } as never });
const docMsg = (id: number, docId: number, doc: CadDocument = createNewDocument('metric')): FromWorker => ({ type: 'document', id, docId, doc, readMs: 0, streamed: [] });

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const toasts = () => document.querySelectorAll('.toast').length;
const dialogs = () => document.querySelectorAll('.dialog-back').length;
/** 떠 있는 상자를 「취소」로 닫고(기다리던 명령이 끝나게) 남은 바탕을 뗀다 */
async function closeDialogs(): Promise<void> {
  for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('.dialog-back button'))) if (b.textContent === '취소') b.click();
  await settle();
  for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
  await settle();
}
const pdfFile = (name: string): File => {
  const f = new File(['%PDF-1.4'], name);
  Object.defineProperty(f, 'arrayBuffer', { configurable: true, value: async () => new TextEncoder().encode('%PDF-1.4').buffer });
  return f;
};

/** 진짜 App(가짜 화면·명령행·글꼴) + 진짜 EngineClient(가짜 Worker). 바쁨 막 글을 모은다 */
function realApp(): RealApp & { busy: (string | null)[] } {
  vi.stubGlobal('Worker', FakeWorker);
  const h = makeApp();
  const busy: (string | null)[] = [];
  h.app.ui.setBusy = (t: string | null) => void busy.push(t);
  return { ...h, busy };
}

beforeAll(async () => {
  // 명령이 기다리는 나눠 받는 모듈(가짜)을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/pdfraster'), import('../../src/app/pdfvector')]);
  process.on('unhandledRejection', onRejection);
  // 가짜 화면에는 GL이 없다 — 장면은 짓지 않는다(reentry372 꼴)
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  // 다시 맞추기·실패 길이 남기는 콘솔 글은 조용히
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(async () => {
  ctl.hold = null;
  ctl.file = null;
  await closeDialogs();
  vi.unstubAllGlobals();
  FakeWorker.made = [];
});

afterAll(() => {
  for (const t of Array.from(document.querySelectorAll('.toast'))) t.remove();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
});

// ---------------------------------------------------------------------------
// 가) 정적 표
// ---------------------------------------------------------------------------

/** 기다림 꼴(작은따옴표 grep과 같은 글): 동적 가져오기·this 기다림·받기·워커 메시지·오류 사건·then */
const WAIT = /await import\(|await this\.|fetch\(|postMessage|onmessage|onerror|\.then\(/;
/** 파일마다 기다림 줄 수(주석 줄 밖) — 449차 표 */
const WAIT_TABLE: Record<string, number> = {
  // 713차 둘(openSavedTab): 여는 막이 덮은 동안 배치를 그리고, 그사이 다른 도면이 지금 도면이 되면 setSpace가 버려 그 도면은 모형 탭 그대로 — 닫았으면 연 뒤 고리도 돌지 않음
  'src/app/app.ts': 20,
  'src/app/autosave.ts': 3,
  'src/app/blkcmds-xref.ts': 1,
  // 776차 하나(MEASUREGEOM의 빠른 측정 조각): 받는 사이 그만두면 첫 물음이 바로 취소로 끝나고, 뒤에 시작한 명령의 덧그림은 그대로 둔다
  // 777차 하나(ROOMAREAS의 조각): 받는 사이 그만두거나 도면을 닫거나 바꿨으면 판을 열지 않는다(아래 막는 꼴)
  // 783차 하나(LAYERQTY의 조각): 위와 같다
  // 798차 하나(AREABASIS의 조각): 받은 뒤 앞에 있는 도면으로 연다. 방을 다시 재는 사이 그만두었거나 다른 도면으로 갔으면 창을 열지 않는다(아래 막는 꼴)
  // 802차 하나(PLANDIM의 조각): 평면을 두르는 사이 그만두거나 다른 도면으로 갔으면 판을 열지 않고, 넣기는 판에 보인 도면이 앞에 있고 그대로일 때만 한다
  // 803차 하나(POINTSET의 조각): 위와 같다. 점과 객체를 묻는 사이 다른 도면으로 갔으면 넣지 않는다
  // 804차 하나(RUNQTY의 조각): 위와 같다
  // 805차 하나(TERRAIN의 조각): 위와 같다. 점과 객체를 묻는 사이 다른 도면으로 갔으면 고르거나 넣지 않는다
  // 808차 하나(SYMBOLCOUNT의 조각): 위와 같다. 기호를 찾는 사이 다른 도면의 판으로 바꿨으면 그리지 않는다(아래 막는 꼴)
  // 810차 하나(PARKING의 조각): 위와 같다
  // 811차 하나(STAIR의 조각): 위와 같다
  // 812차 하나(SEWER의 조각): 위와 같다
  // 813차 하나(REBAR의 조각): 위와 같다
  // 815차 하나(FRAMEQTY의 조각): 위와 같다
  // 816차 하나(WALLQTY의 조각): 위와 같다
  // 834차 하나(IFCEXPORT의 조각), 831차 하나(STEELQTY의 조각), 830차 하나(CEILLAYOUT의 조각), 829차 하나(COATQTY의 조각), 828차 하나(PAVEQTY의 조각), 827차 하나(ROOFQTY의 조각), 824차 하나(COVERAGE의 조각), 823차 하나(ROOMLIGHT의 조각), 822차 하나(CIRCUITS의 조각), 820차 하나(TILELAYOUT의 조각), 819차 하나(ROOMELEV의 조각), 818차 하나(BILLQTY의 조각), 817차 하나(SLABQTY의 조각): 위와 같다
  'src/app/commands.ts': 30,
  // 805차 셋: 모형의 그림을 받는 사이 다른 도면으로 갔으면 판을 열지 않고, 파일을 읽는 사이 판을 닫거나 바꿨으면 쓰지 않는다(아래 막는 꼴)
  'src/app/terrain-ui.ts': 3,
  // 805차 하나: 도면에 적을 말을 정하는 사이 다른 도면으로 갔으면 넣지 않는다(아래 막는 꼴)
  'src/app/terrain-draw.ts': 1,
  // 803차: 잰 좌표의 파일을 읽는 사이 판을 닫거나 다른 도면의 판으로 바꿨으면 쓰지 않는다
  'src/app/pointset-ui.ts': 1,
  // 803차 셋: 표의 말을 정하는 사이 — 다른 도면으로 갔으면 넣지 않는다(아래 막는 꼴). 자리를 찍은 뒤에는 도면을 다시 읽는다
  'src/app/pointset.ts': 3,
  // 804차 넷: 모형의 그림과 조각을 받는 사이 — 읽기만 하고, 물은 뒤에는 명령 취소 신호를 본다
  // 805차 하나 더(지반의 조각): 위와 같다
  // 812차 하나: 관로의 조각을 받는 사이 — 인쇄하려는 도면(st)을 그대로 본다
  // 813차 하나: 철근의 조각을 받는 사이 — 위와 같다
  // 819차 +1: elev.ts 조각 — 도면은 읽기만 하고, 맞추기는 앞에 있는 도면에서만 한다
  // 820차 +1: tile.ts 조각 — 위와 같다
  // 822차 +1: circuit.ts 조각, 823차 +1: light.ts 조각, 824차 +1: cover.ts 조각 — 위와 같다
  'src/app/drawnlate.ts': 13,
  // 819차 elev: 도면 글꼴로 그릴 말을 정하는 사이 다른 도면으로 갔으면 넣거나 맞추지 않고, 도면이 바뀌었으면 다시 읽는다(아래 막는 꼴)
  'src/app/elev.ts': 2,
  // 820차 tile: 표의 말을 정하는 사이 — 표를 넣는 길은 자리를 찍은 뒤 다시 읽고, 맞추는 길은 다른 도면으로 갔으면 그만둔다(아래 막는 꼴). 옛것인지 묻는 길은 읽기만 한다
  'src/app/tile.ts': 3,
  // 820차 tile-ui: 넣은 표를 견주는 사이 판이 다른 도면으로 갔으면 그리지 않는다(아래 막는 꼴). 파일은 그때의 줄들로 만든다
  'src/app/tile-ui.ts': 2,
  // 822차 circuit: 기호를 찾고 표의 말을 정하는 사이 — 읽는 길은 다시 받은 그림으로 읽고, 표를 넣는 길은 자리를 찍은 뒤 다시 읽고, 맞추는 길은 다른 도면으로 갔으면 그만둔다(아래 막는 꼴). 옛것인지 묻는 길은 읽기만 한다
  'src/app/circuit.ts': 5,
  // 822차 circuit-ui: 도면을 다시 읽거나 넣은 표를 견주는 사이 판이 다른 도면으로 갔으면 그리지 않는다(아래 막는 꼴). 파일은 그때의 줄들로 만든다
  'src/app/circuit-ui.ts': 3,
  // 823차 light: 기호를 찾고 표의 말을 정하고 고른 둘레로 다시 읽는 사이 — 위의 circuit과 같다(아래 막는 꼴)
  // 등으로 볼지 바꾸면(light) 방을 다시 읽음: load는 기호를 찾은 뒤 그때의 cfg로 한 번에 읽어 겹쳐 불러도 마지막 것이 남고, 판은 그사이 도면이 바뀌었는지 봄(823 검토)
  'src/app/light.ts': 8,
  // 823차 light-ui: 다시 읽거나 배광 파일을 읽는 사이 판이 다른 도면으로 갔으면 그리지 않는다(아래 막는 꼴). 파일은 그때의 줄들로 만든다
  // 826차 +1: 같은 밝기의 선을 넣고 다시 읽는 사이 판이 다른 도면으로 갔으면 그리지 않는다
  'src/app/light-ui.ts': 5,
  // 824차 cover: 위의 light와 같다. 기호를 고르거나 둘레를 더하면 다시 읽고(kind · pick), load는 기호를 찾은 뒤 그때의 cfg로 한 번에 읽어 겹쳐 불러도 마지막 것이 남는다
  'src/app/cover.ts': 8,
  // 824차 cover-ui: 다시 읽는 사이 판이 다른 도면으로 갔으면 그리지 않는다(아래 막는 꼴)
  // 826차 +1: 더할 자리를 찾는 동안 화면을 쉬게 한다(아래 막는 꼴)
  'src/app/cover-ui.ts': 5,
  // 804차 둘: 모형의 그림을 받는 사이 다른 도면으로 갔으면 판을 열지 않는다(아래 막는 꼴). 파일을 만드는 것은 그때의 줄들로 한다
  'src/app/runqty-ui.ts': 2,
  // 806차 하나: 모은 표의 자리를 묻는 사이 다른 도면으로 갔거나 그만두었으면 넣지 않는다
  'src/app/runset-ui.ts': 1,
  // 808차 여섯: 모형의 그림을 받거나 기호를 찾거나 블록으로 바꾸는 조각을 받는 사이 — 다른 도면으로 갔으면 판을 열지 않고, 다른 판이면 그리지 않는다(아래 막는 꼴)
  // 809차: 있는 블록을 고른 뒤 기호와 견주는 것 하나 — 그 사이 판이 바뀌었으면 버린다
  'src/app/symbolcount-ui.ts': 7,
  // 808차 다섯: 표의 말을 정하고 다시 찾는 사이 — 자리를 찍은 뒤 다른 도면이면 넣지 않는다(아래 막는 꼴)
  // 809차: 벽을 읽어 방을 짐작하는 조각 받기와 그것을 기다리는 것 — 그 사이 도면을 다시 읽었거나 멈췄으면 버린다
  'src/app/symbolcount.ts': 7,
  // 808차 둘: 여러 도면을 세는 차례 — 멈춘 뒤에 온 결과는 적지 않는다(아래 막는 꼴. 811차에 배관 · 기호 · 주차 구획의 것을 하나로)
  'src/app/manyfiles.ts': 2,
  // 811차 하나: 모은 표를 넣기 전에 다시 세는 사이 — 자리를 찍은 뒤 다른 도면이면 넣지 않는다(manyfiles-ui.ts)
  'src/app/parkset-ui.ts': 1,
  // 814차 하나: 위와 같다(여러 도면의 철근 일람표)
  'src/app/rebarset-ui.ts': 1,
  // 811차 둘: 모형의 그림을 받는 사이 다른 도면으로 갔으면 판을 열지 않는다(아래 막는 꼴)
  'src/app/stairs-ui.ts': 2,
  // 811차 셋: 도면에 적을 말을 정하는 사이 다른 도면으로 갔거나 그만두었으면 넣거나 고치지 않는다(아래 막는 꼴)
  'src/app/stairs.ts': 3,
  // 812차 넷: 모형의 그림을 받는 사이 다른 도면으로 갔으면 판을 열지 않고, 도면과 맞는지 보는 사이 판이나 도면이 바뀌었으면 그리지 않는다(아래 막는 꼴)
  'src/app/sewer-ui.ts': 4,
  // 812차 여섯: 도면에 적을 말을 정하는 사이 다른 도면으로 갔거나 그만두었으면 넣거나 고치지 않는다(아래 막는 꼴)
  // 813차 하나: 간격마다 맨홀을 넣을 때 — 고치는 길(apply)을 그대로 지난다
  'src/app/sewer-draw.ts': 7,
  // 813차 셋: 모형의 그림을 받는 사이 다른 도면으로 갔으면 판을 열지 않고, 도면과 맞는지 보는 사이 판이나 도면이 바뀌었으면 그리지 않는다(아래 막는 꼴)
  'src/app/rebar-ui.ts': 3,
  // 813차 넷: 도면에 적을 말을 정하는 사이 다른 도면으로 갔거나 그만두었으면 넣거나 고치지 않는다(아래 막는 꼴)
  'src/app/rebar-draw.ts': 4,
  // 815차 둘: 모형의 그림을 받는 사이 다른 도면으로 갔으면 판을 열지 않는다. 표를 견주는 사이 판이 다른 도면으로 갔으면 그리지 않는다(아래 막는 꼴)
  'src/app/frame-ui.ts': 4,
  // 815차 셋: 표의 말을 정하는 사이 — 자리를 찍은 뒤에는 도면을 다시 읽고, 다른 도면이면 넣지 않는다(아래 막는 꼴)
  'src/app/frame.ts': 3,
  // 816차 셋과 셋: 보 · 기둥 물량과 같다. 여러 도면을 세는 사이의 것은 표를 넣는 자리(putMany)가 막는다
  'src/app/wallqty-ui.ts': 2,
  'src/app/wallqty.ts': 3,
  'src/app/wallset-ui.ts': 1,
  // 818차 +2: frame-ui.ts — 칸마다의 두께를 읽는 slab.ts 조각을 받는 사이 도면이나 판이 바뀌었으면 그만둔다(app.active !== st, this.set === set)
  // 818차 bill-ui: 다시 모은 뒤 판이 그대로일 때만 그리고(아래 막는 꼴), 읽은 파일도 그 판일 때만 견준다. bill: 도면마다 모으는 사이 닫힌 도면이 있으면 버리고, 자리를 찍은 뒤 다른 도면이면 넣지 않는다
  // 832차 +4: 구역의 둘레를 고르거나 찍는 사이 다른 도면으로 갔으면 넣지 않고(app.active === st), 그림을 기다리는 사이 도면이 닫혔으면 그만둔다(app.docs.includes). 구역을 넣은 뒤의 둘은 판을 열거나 다시 모으는 것이라 위가 막는다
  'src/app/bill-ui.ts': 7,
  // 833차 billdiff-ui: 세는 사이 고르기를 바꾸거나 다른 것과 견주기로 했으면 끝난 뒤 한 번 더 세고 그 판일 때만 그린다. 하나는 엑셀 파일을 짓는 것. billdiff: 세는 사이 도면이 바뀌거나 닫혔으면 버린다(아래 막는 꼴)
  'src/app/billdiff-ui.ts': 2,
  // 835차: 평면에서 IFC 만들기 — 층을 더하고 그 층의 도면을 읽는 사이 판이 다른 건물의 것이 되었으면 그만두고, 저장하려다 덜 읽은 층이 있으면 읽은 뒤 그 판일 때만 저장한다. bimhouse: 층마다의 모형의 그림을 차례로 받는 것이고, 받은 뒤 그때의 도면으로 읽는다
  'src/app/bim-ui.ts': 2,
  'src/app/bimhouse.ts': 1,
  'src/app/billdiff.ts': 2,
  'src/app/bill.ts': 5,
  // 817차 셋과 셋: 벽 물량과 같다
  'src/app/slab-ui.ts': 2,
  'src/app/slab.ts': 3,
  // 827차 roof · roof-ui: 위의 slab과 같다. 표의 자리를 찍거나 넣은 표를 견주는 사이 다른 도면이나 판으로 갔으면 그만둔다(아래 막는 꼴)
  'src/app/roof-ui.ts': 2,
  'src/app/roof.ts': 3,
  // 828차 pave · pave-ui: 위의 roof와 같다
  'src/app/pave-ui.ts': 2,
  'src/app/pave.ts': 3,
  // 829차 coat · coat-ui: 위의 pave와 같다. blkcmds-att: ATTNUMBER의 조각을 받는 사이 — 명령이 도는 동안이라 다른 명령이 끼지 않는다
  'src/app/coat-ui.ts': 2,
  'src/app/coat.ts': 3,
  'src/app/blkcmds-att.ts': 1,
  // 831차 steel · steel-ui: 위의 frame과 같다. 표의 자리를 찍거나 넣은 표를 견주는 사이 다른 도면이나 판으로 갔으면 그만둔다(아래 막는 꼴)
  'src/app/steel-ui.ts': 2,
  'src/app/steel.ts': 3,
  // 830차 ceil · ceil-ui: 위의 coat와 같다. 기호를 세며 읽는 사이 또 부르면 하나만 돌고, 그 사이 도면이 바뀌었으면 다시 읽는다. 그리기 전에 다른 도면으로 갔으면 그만둔다(아래 막는 꼴)
  'src/app/ceil-ui.ts': 3,
  'src/app/ceil.ts': 9,
  'src/app/slabset-ui.ts': 1,
  // 816차 하나: 「마감재마다 더하기」의 조각을 받는 사이 — 받은 뒤 지금 도면의 목록으로 연다. 방을 다시 재는 사이 다른 도면으로 갔으면 열지 않는다(아래 막는 꼴)
  'src/app/roomfin-ui.ts': 1,
  // 810차 넷: 모형의 그림을 받는 사이, 자리를 채우며 쉬는 사이 — 다른 도면으로 갔거나 판을 닫았거나 도면이 바뀌었으면 그친다(아래 막는 꼴)
  'src/app/parking-ui.ts': 4,
  // 810차 셋: 표의 말을 정하는 사이 — 자리를 찍은 뒤 다른 도면이면 넣지 않는다(아래 막는 꼴)
  'src/app/parking.ts': 3,
  // 804차 셋: 표의 말을 정하는 사이 — 자리를 찍은 뒤에는 도면을 다시 읽고, 다른 도면이면 넣지 않는다(아래 막는 꼴)
  'src/app/runqty.ts': 3,
  // 798차: 근거의 PDF 조각(창이 열려 있는 동안 — 멈추면 내지 않는다). 다섯은 방 다시 재기와 넣은 표의 말 — 그 사이 도면을 닫거나 바꿨으면 넣지 않는다(아래 막는 꼴)
  'src/app/basis-ui.ts': 1,
  'src/app/basis.ts': 5,
  // 785차 하나(COMPARELIST의 조각): 받는 사이 그만두었거나 비교를 닫았거나 다시 시작했으면 판을 열지 않는다(아래 막는 꼴)
  'src/app/compare.ts': 1,
  // 797차 셋: 비교 도면의 배치 그리기, 다른 공간을 견주기 전의 준비와 탭 옮기기 — 그 사이 비교를 닫았으면 셈하지 않는다(아래 막는 꼴)
  'src/app/compare-session.ts': 3,
  // 785차: 짝을 찾는 일을 함께 기다린다. 그사이 다시 비교했거나 앞뒤를 바꿨으면 처음부터, 비교를 닫았으면 그만둔다(아래 막는 꼴)
  // 786차 하나(넣은 표의 말을 정하는 글꼴 조각): 닫은 비교의 판은 그리지 않는다
  'src/app/comparelist.ts': 2,
  // 786차: 도면에 넣는 표와 번호 — 글꼴 조각 · 번호 놓을 자리를 기다리는 동안은 명령이 돌고 있어 다시 비교하지 않는다. 기다린 뒤 닫힘 · 다른 도면 · 바뀐 도면을 본다
  'src/app/comparemarks.ts': 5,
  'src/app/ctxmenu.ts': 1,
  'src/app/dragmove.ts': 2,
  'src/app/editcmds2-image.ts': 1,
  // 784차 +1: 새로 쓴 글자의 글꼴 조각을 받는 동안. 그사이 고친 것까지 지금의 덧그림을 다시 짓고, 도면을 닫았으면 그만둔다(아래 막는 꼴)
  'src/app/edits.ts': 2,
  // 790차: 명령이 창을 받는 동안 하나 — 창은 도면과 상관없어 그사이 무엇을 해도 된다. 여섯은 파일을 차례로 읽고 바꾸는 길 — 멈추거나 목록을 비우면 횟수(stops)가 달라져
  // 늦은 결과를 버린다(아래 막는 꼴, tests/batch790). 열린 도면은 보지도 고치지도 않는다
  // 791차 +1: 여러 도면 비교의 창도 같다. 견주는 길 하나는 멈춘 횟수로 늦은 결과를 버리고(아래 막는 꼴), 창의 하나는 넣은 파일을 읽는 동안 — 그사이 일이 시작되었으면 넣지 않는다
  // 792차 +1: 표제란 고치기의 창도 같다. 넷은 도면을 차례로 읽고 찾고 쓰는 길과 글꼴 받기 — 멈추거나 목록을 비우면 횟수(stops)가 달라져 늦은 결과를 버린다(아래 막는 꼴)
  // 793차 +1: 여러 도면 점검의 창도 같다. 둘은 도면을 차례로 읽는 길과 표준 도면 하나를 읽는 길 — 멈추면 횟수(stops)가 달라져 늦은 결과를 버린다(아래 막는 꼴).
  // 창의 둘은 넣은 파일을 읽는 동안(그사이 일이 시작되었으면 넣지 않는다)과 그 자리로 가며 공간을 바꾸는 동안(다른 도면이나 공간이면 고르지 않는다 — 아래 막는 꼴)
  // 794차 +2: 여러 도면 수량과 도면 목록표의 창도 같다. 하나는 도면을 차례로 읽는 길 — 멈추면 횟수(stops)가 달라져 늦은 결과를 버린다(아래 막는 꼴). 표를 넣는 길은 창의 다른 막는 꼴 둘이 지킨다
  // 795차 +1: 보낼 묶음의 창도 같다. 여덟은 도면을 차례로 읽고 만드는 길과 늦게 받는 조각 — 멈추거나 목록을 비우면 횟수(stops)가 달라져 늦은 결과를 버린다(아래 막는 꼴).
  // 창의 하나는 보관한 글꼴(읽으면 넣을 뿐), sendpdf의 하나는 PDF 밑그림을 그리는 조각 — 만드는 길 안에서 기다린다
  // 797차 하나: 모형에 든 도면(조각을 받는 사이 탭을 바꾸면 그때 앞에 있는 도면으로 연다)
  // 800차 +1: 두 말 도면의 창도 같다. 참조에 든 틀을 다시 읽는 길(throughrefs 둘과, 부르는 수량 · 점검 · 보낼 묶음 하나씩, 비교 다섯)은 부른 쪽의 멈춘 횟수(live)를 기다림마다 보고,
  // 읽지 못하면 도면만 보고 읽은 것이 남는다. 두 말 도면의 넷은 차례로 읽고 보고 쓰는 길과 글꼴 받기 — 멈추거나 비우면 늦은 결과를 버린다(아래 막는 꼴)
  'src/app/throughrefs.ts': 2,
  // 801차: 두 말 도면 +2는 열린 도면을 다시 읽고 적는 길(막는 꼴은 같다). 열린 도면을 넣는 길은 livefile로 옮겼다: 조각과 글꼴을 받는 사이 닫은 도면에는 하지 않는다(아래 막는 꼴).
  // batch +1은 배치 한꺼번에 만들기의 창(조각을 받는 사이 탭을 바꾸면 그때 앞에 있는 도면으로 연다)
  'src/app/livefile.ts': 3,
  'src/app/wordset.ts': 6,
  // 806차 하나(REVISIONSET의 조각): 아래와 같다
  'src/app/batch.ts': 11,
  'src/app/sendset.ts': 9,
  'src/app/sendset-ui.ts': 1,
  'src/app/sendpdf.ts': 1,
  'src/app/qtyset.ts': 2,
  // 799차 넷: 고치기의 읽기 · 고치기 · 다시 점검 — 저마다 멈췄는지(live) 보고, 열린 도면은 고치기 직전에 달라졌는지 본다(stale). 고치는 셈(edit/check/fix.ts)도 고칠 것이 아직 있는지 다시 본다
  'src/app/checkset.ts': 6,
  // 799차 둘: 고치는 조각(받는 사이 닫은 도면은 고치지 않음)과 고친 것의 PDF(도는 동안 단추를 끔)
  // 809차: 엑셀로 내는 것 하나 — 다 지은 글을 내려받을 뿐이다
  'src/app/checkset-ui.ts': 4,
  // 796차 하나: 자리표가 바뀌어 다시 읽은 뒤 없어진 칸의 고침만 버린다 — 읽는 동안 고칠 수 없고(칸이 잠김), 멈추면 읽은 도면의 것만 본다
  'src/app/titleset.ts': 5,
  // 797차 하나: 도면 번호 읽기 — 멈춘 뒤에 온 것은 버린다(아래 막는 꼴)
  'src/app/compareset.ts': 7,
  // 806차 하나: 개정 표시 창의 조각 — 받은 뒤 창을 열기만 한다
  'src/app/compareset-ui.ts': 2,
  // 806차 둘: 짝마다 읽고 두르는 사이 — 멈춘 뒤에 온 결과는 줄에 적지 않는다(아래 막는 꼴)
  'src/app/reviseset.ts': 2,
  // 802차 일곱: PDF에 그릴 참조를 묶는다 — 멈추면 다음 참조를 읽거나 새 워커에 묶기를 보내지 않는다. 멈춰서 읽지 못한 참조는 다음에 다시 읽는다
  'src/app/batchrun.ts': 13,
  // 791차 +1: 견준 그림의 답을 목록으로 바꾸기만 한다(두 파일이 똑같으면 빈 목록)
  'src/app/engine.ts': 6,
  'src/app/express-draw.ts': 1,
  'src/app/filecmds.ts': 1,
  'src/app/fontstore.ts': 4,
  'src/app/laytrans.ts': 1,
  'src/app/lisp.ts': 4,
  'src/app/modify.ts': 1,
  'src/app/mtextcols-grips.ts': 1,
  'src/app/pdfimport.ts': 1,
  // 765차: PDF 밑그림의 스냅 자료 읽기(워커에 맡기는 말·답·오류). 읽는 사이 다른 도면으로 가거나 같은 이름의 파일을 다시 이을 수 있다 — 결과는 파일 바이트에 매단
  // 자리에만 적혀 옛 파일의 늦은 결과가 새 파일에 섞이지 않고, 도면을 닫았으면 아무도 찾지 않는다(아래 막는 꼴)
  'src/app/pdfsnaps.ts': 3,
  // 804차 둘: 인쇄하기 전의 물음의 조각 — 받고 묻는 사이 그만두었으면 내지 않는다(명령 취소 신호)
  'src/app/plot.ts': 5,
  'src/app/dashcmds-plot.ts': 1,
  'src/app/transmit.ts': 1,
  'src/app/psltscale.ts': 1,
  'src/app/pwa-app.ts': 5,
  'src/app/recent.ts': 8,
  'src/app/refs.ts': 1,
  // 777차: 방을 다시 재다가 화면을 그릴 틈(12 ms마다). 그사이 도면이 또 바뀌면 처음부터 다시 재고, 그만두었거나 다른 도면으로 갔으면 아무것도 만들지 않는다(아래 막는 꼴)
  // 779차 여섯: 간직한 목록을 대어 보고 다시 재는 길. 대어 보는 사이 그만두었거나 다른 도면으로 갔거나 방을 눌렀으면 쓰지 않고, 재는 사이 모두 지웠으면 그만둔다.
  // 재는 사이 지운 줄·고친 이름은 그대로고 누른 방은 다 잰 다음에 더한다(아래 막는 꼴, tests/app/roomkeep779).
  // 그 하나는 여러 명령이 함께 기다리는 찾기: 그만두고 다시 부르면 이어 기다리고, 그사이 도면을 고쳤으면 새로 찾으며, 늦게 끝난 옛 찾기는 새 찾기의 자리를 비우지 않는다
  // 804차 둘: 인쇄하기 전에 다시 재기 — 재는 사이 도면이 바뀌면 fresh가 다시 재고, 못 잰 방이 있으면 말하지 않는다
  // 833차 하나: 두 판의 물량을 견주려고 다른 고르기로 재는 목록. 판에도 기록에도 남지 않는 목록이라 그사이 무엇을 해도 건드리지 않는다
  'src/app/roomcmd.ts': 10,
  'src/app/roompanel.ts': 1,
  // 784차: 표를 넣을 자리를 찍은 뒤 다시 셀 때. 그사이 도면이 또 바뀌면 다시 세고, 그만두었거나 다른 도면으로 갔으면 표를 만들지 않는다(아래 막는 꼴)
  // 804차 둘: 인쇄하기 전에 다시 세기 — 위와 같다
  'src/app/layerqty.ts': 3,
  // 781차: 몇 도 돌아간 판인지 찾으며 방을 재다가 화면을 그릴 틈. 간직한 목록을 대어 보는 길(roomcmd.ts recall) 안이라 그사이 그만두었거나 도면을 고쳤으면 그쪽이 버린다
  'src/app/roomturn.ts': 3,
  // 782차: 평면이 저마다 움직였는지 찾으며 방을 재다가 화면을 그릴 틈. 대어 보는 길에서는 781차와 같고, 다시 재는 길(roomrecall.ts bring)에서는 그사이 모두 지웠거나
  // 도면을 닫았으면 찾은 묶음을 쓰지 않는다(아래 막는 꼴)
  'src/app/roomparts.ts': 13,
  'src/app/save.ts': 2,
  // 공유용 HTML로 저장: 누를 때 공유 모듈 받기(받는 동안 도면을 바꾸거나 닫을 수 있다 — 대상 도면·이름은 그 앞에 정하고 상자 뒤 도면이 아직 있는지 본다, 아래 막는 꼴)
  'src/app/sharehtml.ts': 1,
  'src/app/startup.ts': 1,
  'src/app/tables.ts': 1,
  'src/app/textedit/commands.ts': 2,
  'src/app/textedit/editor.ts': 6,
  'src/app/textedit/entity.ts': 6,
  'src/app/textedit/styledlg.ts': 2,
  // 파일 주소로 열기: 시작 주소 확인 창 뒤 받기(openStartUrl — 확인 창은 모달, 시작 길의 다른 열기와 겹쳐도 도면마다 제 탭 — 373 겹친 열기 막음),
  // 「주소로 열기」 상자 뒤 받기(askUrl — 하나만, 아래 막는 꼴)
  // 위챗 띠: 위챗일 때만 모듈을 나눠 받는다 — 받는 동안 언어를 바꾸면 늦은 띠가 남지 않게 차례 번호(아래 막는 꼴)
  // 733차 둘: 공유 받은 큰 파일의 최근 문서 기록 지우기(readRecent — 바이트를 읽은 뒤·읽지 못했을 때). 같은 기록의 거듭 열기는 openRecent가 한 일로 묶고(372),
  // 지우는 사이 다른 도면을 열어도 이 도면은 제 탭으로 열린다(373 겹친 열기 막음) — 파일 고르기의 바이트 읽기 기다림과 같은 꼴
  'src/app/ui/shell.ts': 22,
  'src/app/viewlink-app.ts': 1,
  'src/app/xcompare.ts': 1,
  // 써 보기 주소(?sample&cmd=): 예제 도면을 받는 동안 사용자가 다른 도면을 열거나 명령을 시작할 수 있다 — 예제가 앞에 있고 도는 명령이 없을 때만 시작(app/trycmd.ts 막는 꼴)
  // 804차 둘: 화면 그림을 낸 다음 도면과 달라진 것을 말한다. 뒤에 하는 일이 없다
  'src/editor.ts': 3,
  'src/main.ts': 1,
};
/** 사이에 다른 일을 할 수 있는 자리의 막는 꼴(파일·꼴·뜻) — 지우면 그 자리 판정을 다시 한다 */
const GUARDS: [string, RegExp, string][] = [
  ['src/app/app.ts', /if \(this\.openPreview !== preview\) return;/, '겹친 열기 — 미리 보기 주인(373)'],
  ['src/app/app.ts', /if \(--this\.openCount === 0\)/, '겹친 열기 — 마지막 열기가 막을 걷음(373)'],
  ['src/app/app.ts', /seq !== this\.spaceSeq \|\| this\.active !== st/, '공간 바꾸기 차례 번호(372)'],
  ['src/app/app.ts', /if \(!this\.docs\.includes\(st\)\) throw new CancelError\(\);/, '그리는 사이 닫은 도면(373)'],
  ['src/app/app.ts', /if \(this\.active === st\) this\.view\.zoomExtents\(\);/, '전체 보기 — 기다린 도면일 때만(449)'],
  ['src/app/pdfimport.ts', /if \(ctx\.signal\?\.aborted\) return;/, 'PDFIMPORT — 그만둔 뒤 상자 없음(449)'],
  ['src/app/blkcmds-xref.ts', /if \(ctx\.signal\?\.aborted\) return;/, 'PDFATTACH — 그만둔 뒤 상자 없음(449)'],
  ['src/app/editcmds2-image.ts', /if \(ctx\.signal\?\.aborted\) return;/, 'PDFLAYERS — 그만둔 뒤 상자 없음(449)'],
  ['src/app/roomcmd.ts', /return !!ctx\.signal\?\.aborted \|\| this\.app\.active !== l\.st;/, '방 면적표 — 그만두었거나 다른 도면이면 만들지 않음(777)'],
  ['src/app/roomcmd.ts', /if \(\(await pause\(\)\) && this\.keyOf\(l\) !== key\) return;/, '방 면적표 — 재는 사이 바뀐 도면은 다시 잼(777)'],
  ['src/app/pointset.ts', /if \(app\.active !== st \|\| \(!fixOnly && st\.space !== MODEL_SPACE\)\) return none;/, '점 번호 — 표의 말을 정하는 사이 다른 도면이나 배치로 갔으면 넣지 않음(803)'],
  ['src/app/pointset-ui.ts', /if \(this\.set !== set\) return;\n {6}const read/, '점 번호 — 잰 좌표의 파일을 읽는 사이 닫은 판에는 쓰지 않음(803)'],
  ['src/app/terrain-ui.ts', /if \(app\.active !== st \|\| ctx\.signal\?\.aborted\) return;/, '지반 — 모형을 받는 사이 다른 도면으로 갔으면 판을 열지 않음(805)'],
  ['src/app/terrain-ui.ts', /if \(this\.t !== t \|\| this\.app\.active !== t\.st\) return;\n {6}const read/, '지반 — 측량 파일을 읽는 사이 닫은 판에는 쓰지 않음(805)'],
  ['src/app/terrain-draw.ts', /if \(app\.active !== st \|\| ctx\.signal\?\.aborted\) return none;/, '지반 — 도면에 적을 말을 정하는 사이 다른 도면으로 갔으면 넣지 않음(805)'],
  ['src/app/runqty-ui.ts', /if \(app\.active !== st \|\| ctx\.signal\?\.aborted\) return;/, '배관 · 배선 수량 — 모형을 받는 사이 다른 도면으로 갔으면 판을 열지 않음(804)'],
  ['src/app/runqty.ts', /return app\.active === st && !ctx\.signal\?\.aborted && this\.rows\.length \? this\.texts\(word\) : null;/, '배관 · 배선 수량 — 자리를 묻는 사이 다른 도면으로 갔으면 표를 넣지 않음(804)'],
  ['src/app/symbolcount-ui.ts', /if \(!live\(\)\) return;/, '기호 세기 — 모형을 받는 사이 다른 도면으로 갔으면 판을 열지 않음(808)'],
  ['src/app/symbolcount-ui.ts', /const done = await going;\n {4}if \(this\.set !== set\) return false;/, '기호 세기 — 찾는 사이 닫거나 다른 도면의 판으로 바꿨으면 그리지 않음(808)'],
  ['src/app/symbolcount-ui.ts', /const fit = await fitBlock\(set\.st\.doc, seen\.sym, to\);\n {8}if \(this\.set !== set\) return;/, '기호 세기 — 블록을 견주는 사이 판이 바뀌었으면 버림(809)'],
  ['src/app/symbolcount.ts', /if \(ink === this\.ink\) this\.plan = planRooms/, '기호 세기 — 조각을 받는 사이 도면을 다시 읽었으면 방을 두지 않음(809)'],
  ['src/app/symbolcount.ts', /await this\.guessRooms\(\);\n {4}if \(!live\(\)\) return false;/, '기호 세기 — 방을 읽는 사이 멈췄으면 그리지 않음(809)'],
  ['src/app/symbolcount.ts', /return app\.active === st && !ctx\.signal\?\.aborted && this\.seen\.length \? this\.texts\(word\) : null;/, '기호 세기 — 자리를 묻는 사이 다른 도면으로 갔으면 표를 넣지 않음(808)'],
  ['src/app/parking-ui.ts', /if \(!live\(\)\) return;/, '주차 구획 — 모형을 받는 사이 다른 도면으로 갔으면 판을 열지 않음(810)'],
  ['src/app/parking-ui.ts', /if \(!live\(\) \|\| this\.set !== set \|\| set\.st\.gen !== gen\) throw new Halted\(\);/, '주차 구획 — 채우는 사이 다른 도면으로 갔거나 판을 닫았거나 도면을 고쳤으면 그침(810)'],
  ['src/app/parking.ts', /return app\.active === st && !ctx\.signal\?\.aborted && this\.stalls\.length \? this\.texts\(word\) : null;/, '주차 구획 — 자리를 묻는 사이 다른 도면으로 갔으면 표를 넣지 않음(810)'],
  ['src/app/manyfiles.ts', /if \(!live\(\)\) return;/, '여러 도면의 배관 · 기호 · 주차 구획 — 멈춘 뒤에 온 결과는 적지 않음(808 · 811)'],
  ['src/app/stairs-ui.ts', /if \(!live\(\)\) return;/, '계단 — 모형을 받는 사이 다른 도면으로 갔으면 판을 열지 않음(811)'],
  ['src/app/sewer-ui.ts', /if \(this\.set !== set \|\| set\.st\.gen !== gen/, '관로 — 견주는 사이 판이나 도면이 바뀌었으면 그리지 않음(812)'],
  ['src/app/sewer-draw.ts', /if \(app\.active !== st \|\| ctx\.signal\?\.aborted\) return \(this\.s\.load\(\), null\);/, '관로 — 말을 정하는 사이 그만두었으면 고친 값을 버림(812)'],
  ['src/app/rebar-ui.ts', /if \(this\.set !== set \|\| set\.st\.gen !== gen/, '철근 — 견주는 사이 판이나 도면이 바뀌었으면 그리지 않음(813)'],
  ['src/app/steel-ui.ts', /if \(this\.set !== set \|\| late === this\.old\) return;/, '철골 — 견주는 사이 판이 다른 도면으로 갔으면 그리지 않음(831)'],
  ['src/app/steel.ts', /return app\.active === st && !ctx\.signal\?\.aborted && this\.rows\.length/, '철골 — 자리를 찍은 뒤 다른 도면이면 넣지 않음(831)'],
  ['src/app/frame-ui.ts', /if \(this\.set !== set \|\| late === this\.old\) return;/, '보 · 기둥 — 견주는 사이 판이 다른 도면으로 갔으면 그리지 않음(815)'],
  ['src/app/bim-ui.ts', /if \(!set \|\| app\.active !== st \|\| ctx\.signal\?\.aborted\) return;\n {2}if \(!what\) return panel\.show\(house\);/, '평면에서 IFC 만들기 — 모형의 그림을 받거나 여러 층의 도면을 읽는 사이 다른 도면으로 갔으면 판을 열지 않음(834 · 835)'],
  ['src/app/billdiff-ui.ts', /if \(this\.d === d && !this\.due\) this\.render\(\);\n {8}\} while \(this\.due\);/, '두 판의 물량 견주기 — 세는 사이 판이 닫히거나 고르기가 바뀌었으면 그리지 않고 다시 셈(833)'],
  ['src/app/billdiff.ts', /if \(gens\[0\] !== was\.gen \|\| gens\[1\] !== now\.gen \|\| !app\.docs\.includes\(was\) \|\| !app\.docs\.includes\(now\)\) return false;/, '두 판의 물량 견주기 — 세는 사이 바뀌거나 닫힌 도면의 답은 버림(833)'],
  ['src/app/bill-ui.ts', /if \(this\.set === set && ok\) this\.render\(\);/, '물량 내역서 — 모으는 사이 판이 닫히거나 다른 도면으로 갔으면 그리지 않음(818)'],
  ['src/app/tile.ts', /if \(app\.active !== st \|\| ctx\.signal\?\.aborted\) return 0;/, '타일 나누기 — 말을 정하는 사이 다른 도면으로 갔으면 맞추지 않음(820)'],
  ['src/app/tile-ui.ts', /if \(this\.set !== set \|\| this\.old === late\) return;/, '타일 나누기 — 견주는 사이 판이 다른 도면으로 갔으면 그리지 않음(820)'],
  ['src/app/circuit.ts', /if \(app\.active !== st \|\| ctx\.signal\?\.aborted\) return 0;/, '전기 회로 — 말을 정하는 사이 다른 도면으로 갔으면 맞추지 않음(822)'],
  ['src/app/circuit-ui.ts', /if \(this\.set !== set \|\| this\.old === n > 0\) return;/, '전기 회로 — 견주는 사이 판이 다른 도면으로 갔으면 그리지 않음(822)'],
  ['src/app/light.ts', /if \(app\.active !== st \|\| ctx\.signal\?\.aborted\) return 0;/, '조도 계산 — 말을 정하는 사이 다른 도면으로 갔으면 맞추지 않음(823)'],
  ['src/app/light-ui.ts', /if \(this\.set !== set\) return;\n    if \('bad' in got\)/, '조도 계산 — 배광 파일을 읽는 사이 판이 다른 도면으로 갔으면 쓰지 않음(823)'],
  ['src/app/cover.ts', /if \(app\.active !== st \|\| ctx\.signal\?\.aborted\) return 0;/, '덮는 범위 — 말을 정하는 사이 다른 도면으로 갔으면 맞추지 않음(824)'],
  ['src/app/cover-ui.ts', /if \(keys\.length\) await set\.kind\(keys, true\);\n    if \(this\.set !== set\) return;/, '덮는 범위 — 고른 기호로 다시 읽는 사이 판이 다른 도면으로 갔으면 그리지 않음(824)'],
  ['src/app/cover-ui.ts', /if \(no !== this\.turnNo \|\| this\.set !== set\) return;/, '덮는 범위 — 더할 자리를 찾는 사이 멈추거나 새로 찾거나 판이 다른 도면으로 갔으면 답을 쓰지 않음(826)'],
  ['src/app/elev.ts', /if \(app\.active !== st \|\| ctx\.signal\?\.aborted\) return 0;/, '방의 전개도 — 말을 정하는 사이 다른 도면으로 갔으면 넣거나 맞추지 않음(819)'],
  ['src/app/bill.ts', /if \(docs\.some\(\(d\) => !app\.docs\.includes\(d\)\)\) return false;/, '물량 내역서 — 모으는 사이 도면이 닫혔으면 버림(818)'],
  ['src/app/slab-ui.ts', /if \(this\.set !== set \|\| late === this\.old\) return;/, '기초 · 슬래브 — 견주는 사이 판이 다른 도면으로 갔으면 그리지 않음(817)'],
  ['src/app/roof-ui.ts', /if \(this\.set !== set \|\| late === this\.old\) return;/, '지붕 물량 — 견주는 사이 판이 다른 도면으로 갔으면 그리지 않음(827)'],
  ['src/app/roof.ts', /return app\.active === st && !ctx\.signal\?\.aborted && this\.roofs\.length/, '지붕 물량 — 자리를 찍은 뒤 다른 도면이면 넣지 않음(827)'],
  ['src/app/pave-ui.ts', /if \(this\.set !== set \|\| late === this\.old\) return;/, '포장 물량 — 견주는 사이 판이 다른 도면으로 갔으면 그리지 않음(828)'],
  ['src/app/pave.ts', /return app\.active === st && !ctx\.signal\?\.aborted && this\.sums\(\)\.length/, '포장 물량 — 자리를 찍은 뒤 다른 도면이면 넣지 않음(828)'],
  ['src/app/coat-ui.ts', /if \(this\.set !== set \|\| late === this\.old\) return;/, '방수 물량 — 견주는 사이 판이 다른 도면으로 갔으면 그리지 않음(829)'],
  ['src/app/ceil-ui.ts', /if \(this\.set !== set \|\| \(lines === this\.old\.lines && table === this\.old\.table\)\) return;/, '천장 나누기 — 견주는 사이 판이 다른 도면으로 갔으면 그리지 않음(830)'],
  ['src/app/ceil.ts', /if \(this\.app\.active !== this\.st \|\| ctx\.signal\?\.aborted\) return 0;/, '천장 나누기 — 읽는 사이 다른 도면이면 긋지 않음(830)'],
  ['src/app/coat.ts', /return app\.active === st && !ctx\.signal\?\.aborted && this\.ready/, '방수 물량 — 자리를 찍은 뒤 다른 도면이면 넣지 않음(829)'],
  ['src/app/attseq.ts', /if \(!got \|\| app\.active !== st \|\| ctx\.signal\?\.aborted\) return;/, '속성 번호 — 창이 열린 사이 다른 도면이면 적지 않음(829)'],
  ['src/app/slab.ts', /return app\.active === st && !ctx\.signal\?\.aborted && this\.rows\.length/, '기초 · 슬래브 — 자리를 찍은 뒤 다른 도면이면 넣지 않음(817)'],
  ['src/app/wallqty-ui.ts', /if \(this\.set !== set \|\| late === this\.old\) return;/, '벽 — 견주는 사이 판이 다른 도면으로 갔으면 그리지 않음(816)'],
  ['src/app/wallqty.ts', /return app\.active === st && !ctx\.signal\?\.aborted && this\.rows\.length/, '벽 — 자리를 찍은 뒤 다른 도면이면 넣지 않음(816)'],
  ['src/app/roomstuff-ui.ts', /if \(app\.active !== l\.st\) return;/, '재료마다 더하기 — 다시 재는 사이 다른 도면으로 갔으면 열지 않음(816)'],
  ['src/app/frame.ts', /return app\.active === st && !ctx\.signal\?\.aborted && this\.rows\.length/, '보 · 기둥 — 자리를 찍은 뒤 다른 도면이면 넣지 않음(815)'],
  ['src/app/rebar-draw.ts', /if \(app\.active !== st \|\| ctx\.signal\?\.aborted \|\| this\.s\.late\) return \(this\.s\.load\(\), null\);/, '철근 — 말을 정하는 사이 그만두었거나 도면이 바뀌었으면 고친 값을 버림(813)'],
  ['src/app/stairs.ts', /if \(app\.active !== st \|\| ctx\.signal\?\.aborted\) return false;/, '계단 — 말을 정하는 사이 다른 도면으로 갔으면 넣지 않음(811)'],
  ['src/app/basis-ui.ts', /await b\.load\(\);\n {2}\}\n {2}if \(app\.active !== st \|\| ctx\.signal\?\.aborted\) return;/, '근거를 낼 방을 다시 재는 사이 그만두었거나 다른 도면으로 갔으면 창을 열지 않음(798)'],
  ['src/app/basis.ts', /if \(app\.active !== st\) return \{ n: 0/, '표의 말을 정하는 사이 닫은 도면에는 근거를 넣지 않음(798)'],
  ['src/app/compare-session.ts', /if \(this\.closed\) return;\n {6}\[this\.current/, '비교할 공간 바꾸기 — 준비하는 사이 닫은 비교는 셈하지 않음(797)'],
  ['src/app/compareset.ts', /const live = \(\): boolean => mine === this\.stops;/, '여러 도면 비교 — 멈춘 뒤에 온 결과는 줄에 적지 않음(791)'],
  ['src/app/wordset.ts', /const live = \(\): boolean => mine === this\.stops;/, '두 말 도면 — 멈춘 뒤에 온 결과는 줄에 적지 않음(800)'],
  ['src/app/titleset.ts', /const live = \(\): boolean => mine === this\.stops;/, '표제란 고치기 — 멈춘 뒤에 온 결과는 줄에 적지 않음(792)'],
  ['src/app/reviseset.ts', /const live = \(\): boolean => mine === this\.stops;/, '개정 표시 — 멈춘 뒤에 온 결과는 줄에 적지 않음(806)'],
  ['src/app/checkset.ts', /const live = \(\): boolean => mine === this\.stops;/, '여러 도면 점검 — 멈춘 뒤에 온 결과는 줄에 적지 않음(793)'],
  ['src/app/sendset.ts', /const live = \(\): boolean => mine === this\.stops;/, '보낼 묶음 — 멈춘 뒤에 온 결과는 줄에 적지 않음(795)'],
  ['src/app/qtyset.ts', /const live = \(\): boolean => mine === this\.stops;/, '여러 도면 수량 — 멈춘 뒤에 온 결과는 줄에 적지 않음(794)'],
  ['src/app/qtyset-ui.ts', /if \(app\.active !== st \|\| st\.space !== most\.space\) return;/, '여러 도면 수량 — 공간을 바꾸는 사이 다른 도면으로 갔으면 고르지 않음(794)'],
  ['src/app/qtyset-ui.ts', /if \(app\.active !== st \|\| ctx\.signal\?\.aborted\) return;/, '여러 도면 수량 — 표를 넣으려다 그만두었거나 다른 도면이면 넣지 않음(794)'],
  ['src/app/checkset-ui.ts', /if \(app\.active !== st \|\| st\.space !== spot\.space\) return;/, '여러 도면 점검 — 공간을 바꾸는 사이 다른 도면으로 갔으면 고르지 않음(793)'],
  ['src/app/livefile.ts', /return open\(\) \? fixChecks\(/, '여러 도면 점검 — 고치는 조각을 받는 사이 닫은 도면은 고치지 않음(799)'],
  ['src/app/livefile.ts', /return open\(\) \? putWords\(/, '두 말 도면 — 글꼴을 받는 사이 닫은 도면에는 적지 않음(801)'],
  ['src/app/wordset.ts', /if \(this\.stale\(f\) && /, '두 말 도면 — 읽은 뒤 고친 열린 도면은 다시 읽고 적음(801)'],
  ['src/app/checkset.ts', /if \(this\.stale\(f\)\) \{/, '여러 도면 점검 — 점검한 뒤 고친 열린 도면은 다시 보고 고침(799)'],
  ['src/app/batchrun.ts', /const live = \(\): boolean => mine === this\.stops;/, '여러 도면 바꾸기 — 멈춘 뒤에 온 결과는 줄에 적지 않음(790)'],
  ['src/app/layerqty.ts', /if \(\(await pause\(\)\) && \(this\.keyOf\(t\) !== key \|\| t\.space !== space \|\| !app\.docs\.includes\(st\)\)\) throw new Moved\(\);/, '도면층 물량표 — 세는 사이 바뀐 도면은 다시 셈, 닫았으면 그만둠(783)'],
  ['src/app/layerqty.ts', /if \(ctx\.signal\?\.aborted \|\| app\.active !== st\) return;/, '도면층 물량표 — 기다리는 사이 그만두었거나 다른 도면이면 판을 열지 않음(783)'],
  ['src/app/layerqty.ts', /return app\.active === st && !ctx\.signal\?\.aborted && t\.sums\?\.layers\.length \? this\.sheet\(t, word\) : null;/, '도면층 물량표 — 자리를 묻는 사이 그만두었거나 다른 도면이면 표를 만들지 않음(784)'],
  ['src/app/compare.ts', /if \(ctx\.signal\?\.aborted \|\| s\.closed\) return;/, '비교의 바뀐 것 목록 — 조각을 받는 사이 닫은 비교에는 열지 않음(785)'],
  ['src/app/comparemarks.ts', /if \(ctx\.signal\?\.aborted \|\| s\.closed \|\| app\.active !== s\.st\) return;/, '바뀐 것 표와 번호 — 자리를 찾는 사이 비교를 닫았거나 다른 도면이면 넣지 않음(786)'],
  ['src/app/comparemarks.ts', /if \(st\.gen !== gen && !s\.closed\) return this\.numberOps\(only\);/, '바뀐 것 번호 — 자리를 찾는 사이 도면이 바뀌었으면 처음부터(786)'],
  ['src/app/comparelist.ts', /if \(\(await pause\(\)\) && \(s\.closed \|\| s\.result !== r \|\| this\.flip !== flip\)\) throw new Moved\(\);/, '비교의 바뀐 것 목록 — 찾는 사이 다시 비교했거나 앞뒤를 바꿨으면 처음부터, 닫았으면 그만둠(785)'],
  ['src/app/edits.ts', /if \(!app\.docs\.includes\(st\)\) return;\n\s+for \(const \[space, ed\] of st\.edits\)/, '새 글자의 글꼴 조각 — 받는 사이 닫은 도면은 그리지 않음(784)'],
  ['src/app/roomcmd.ts', /if \(l\.looked \|\| this\.gone\(l, ctx\)\) return;/, '방 면적표 — 앞 목록을 찾는 사이 그만두었거나 판에서 직접 고름(779)'],
  ['src/app/roomcmd.ts', /if \(l\.seeking\?\.key === key\) return l\.seeking\.job;/, '방 면적표 — 같은 도면을 찾는 중이면 함께 기다림(779)'],
  ['src/app/roomcmd.ts', /if \(l\.seeking === mine\) l\.seeking = null;/, '방 면적표 — 늦게 끝난 옛 찾기는 새 찾기를 지우지 않음(779)'],
  ['src/app/roomcmd.ts', /if \(!q \|\| this\.app\.active !== l\.st\) return false;/, '방 면적표 — 고른 목록을 대어 보는 사이 다른 도면으로 감(779)'],
  ['src/app/roomrecall.ts', /if \(l\.past !== past \|\| !st\.scenes\.get\(space\)\) return false;/, '방 면적표 — 앞 목록을 재는 사이 모두 지움(779)'],
  ['src/app/pdfsnaps.ts', /j\.into\.set\(j\.key, geo\);/, 'PDF 밑그림의 스냅 — 결과는 읽힌 파일의 바이트에 매단 자리에만(765)'],
  ['src/app/ui/shell.ts', /if \(this\.sampleJob === job\) this\.sampleJob = null;/, '예제 도면 함께 기다림(372)'],
  ['src/app/ui/shell.ts', /if \(seq !== this\.recentSeq\) return;/, '최근 목록 차례 번호(372)'],
  ['src/app/ui/shell.ts', /signal: stop\.signal/, '주소 열기 취소(413)'],
  ['src/app/ui/shell.ts', /if \(seq !== this\.weChatSeq\) return;/, '위챗 띠 — 마지막으로 부른 것만(언어를 거듭 바꿈)'],
  ['src/app/ui/shell.ts', /if \(this\.urlJob === job\) this\.urlJob = null;/, '「주소로 열기」 함께 기다림 — 확인한 Enter가 단추를 다시 눌러도 상자 하나(파일 주소로 열기)'],
  ['src/app/sharehtml.ts', /if \(answer !== 'save' \|\| !app\.docs\.includes\(st\)\) return '';/, '공유용 HTML — 상자 뒤 도면이 아직 있을 때만'],
  ['src/app/xcompare.ts', /if \(!this\.closed\)/, '참조 비교 닫힘 확인'],
  ['src/app/psltscale.ts', /!app\.docs\.includes\(st\) \|\| st\.scenes\.get\(MODEL_SPACE\) !== base/, '변형 장면 — 문서 같음'],
  ['src/app/viewlink-app.ts', /if \(app\.active !== st\)/, '보기 링크 — 문서 같음'],
  ['src/app/startup.ts', /disposed \? undefined : load\(\)/, '편집기 조각 — 거둔 뒤 버림'],
  ['src/app/pwa-app.ts', /if \(!done && offer === mine\)/, '새 판 알림 — 지금 알림만(412)'],
  ['src/app/trycmd.ts', /app\.active\?\.name !== SAMPLE_NAME \|\| app\.busyCommand/, '써 보기 — 예제가 앞에 있고 도는 명령이 없을 때만'],
  ['node_modules/opencad-site-kit/i18n/language-menu.ts', /trigger\.disabled = true;/, '언어 메뉴 — 고르는 동안 단추 끔(site-kit)'],
];

describe('449차 가) 겹치는 일 표(정적)', () => {
  it('기다림 줄 463(120파일)이 표와 같고, 막는 꼴 자리가 모두 있으며, 엔진 워커는 메시지·오류 둘 다 워커 같음 확인', () => {
    const fails: string[] = [];
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) => {
        const p = join(d, n);
        return statSync(p).isDirectory() ? walk(p) : /\.ts$/.test(n) ? [p] : [];
      });
    const files = [...walk(join(ROOT, 'src/app')), join(ROOT, 'src/main.ts'), join(ROOT, 'src/editor.ts')];
    const seen: Record<string, number> = {};
    let total = 0;
    for (const f of files) {
      const n = readFileSync(f, 'utf8')
        .split('\n')
        .filter((l) => !/^\s*(\*|\/\/)/.test(l) && WAIT.test(l)).length;
      if (!n) continue;
      seen[relative(ROOT, f).split('\\').join('/')] = n;
      total += n;
    }
    for (const [f, n] of Object.entries(seen)) if (WAIT_TABLE[f] !== n) fails.push(`${f}: 기다림 줄 ${n}(표 ${WAIT_TABLE[f] ?? '없음'}) — 새 자리면 사이에 다른 일을 할 수 있는지 판정해 표에`);
    for (const f of Object.keys(WAIT_TABLE)) if (!(f in seen)) fails.push(`표의 ${f}에 기다림 줄이 없음 — 표에서 뺀다`);
    if (total !== 463 || Object.keys(seen).length !== 120) fails.push(`합 ${total}줄·${Object.keys(seen).length}파일(표 463·120)`);
    for (const [f, re, what] of GUARDS) if (!re.test(readFileSync(join(ROOT, f), 'utf8'))) fails.push(`${f}: 막는 꼴 없음 — ${what}`);
    const engine = readFileSync(join(ROOT, 'src/app/engine.ts'), 'utf8');
    const same = engine.split('if (this.worker !== worker) return;').length - 1;
    if (same !== 2) fails.push(`engine.ts 워커 같음 확인 ${same}(바람 2 — onmessage·onWorkerError 머리)`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) ⑥⑦ 끈 워커의 늦은 사건
// ---------------------------------------------------------------------------

describe('449차 나) 끈 워커의 늦은 오류 사건·메시지(⑥⑦)', () => {
  it('글 없는 오류로 끈 워커 A의 늦은 onmessageerror·onerror와 늦은 메시지 셋(id 0 worker 오류·끝낸 열기의 문서·편집 실패)이 새 워커로 여는 도면 B를 실패시키거나 다른 도면을 건드리지 않는다', async () => {
    const h = realApp();
    const engine = h.app.engine as unknown as EngineClient;
    const fails: string[] = [];
    const a = h.app.openFile('a449.dxf', new ArrayBuffer(8));
    const wa = FakeWorker.made.at(-1)!;
    const ia = wa.idsOf('open')[0]!;
    // 스크립트를 받지 못함(글 없는 오류) — A는 실패, 그 워커는 끈다
    wa.onerror!(new Event('error'));
    if ((await a) !== null) fails.push('전제: A 열기가 실패해야');
    if (!wa.terminated) fails.push('전제: 글 없는 오류의 워커는 끔');
    await settle();
    const shown = toasts();
    const b = h.app.openFile('b449.dxf', new ArrayBuffer(8));
    const wb = FakeWorker.made.at(-1)!;
    if (wb === wa) fails.push('전제: B는 새 워커로');
    // ⑦ 끈 워커의 늦은 오류 사건 둘
    wa.onmessageerror!(new MessageEvent('messageerror'));
    wa.onerror!(new ErrorEvent('error', { message: 'Uncaught Error: late' }));
    // ⑥ 끈 워커의 늦은 메시지 셋
    wa.send({ type: 'error', id: 0, code: 'worker', message: 'messageerror' });
    wa.send(docMsg(ia, 1));
    wa.send({ type: 'editFailed', docId: h.st.docId, message: 'late' });
    await settle();
    if (pendingOf(engine).size !== 1) fails.push(`B 열기가 기다림에서 빠짐(기다림 ${pendingOf(engine).size} — 늦은 사건이 새 워커의 요청을 끝냄)`);
    if (FakeWorker.made.length !== 2) fails.push(`워커 ${FakeWorker.made.length}개(늦은 메시지가 워커를 새로 띄움)`);
    const stray = wb.posted.filter((m) => m.type !== 'init' && m.type !== 'open').map((m) => m.type);
    if (stray.length) fails.push(`새 워커에 보낸 것: ${stray.join('·')}(끈 워커의 늦은 문서·편집 실패가 새 워커의 도면을 닫거나 다시 맞춤)`);
    if (toasts() !== shown) fails.push(`알림 ${toasts() - shown}개 더 뜸(B 위 오류·다시 맞춤 알림)`);
    // B는 제 워커의 답으로 열린다
    const ib = wb.idsOf('open')[0]!;
    wb.send(scene(ib, 1));
    wb.send(docMsg(ib, 1));
    const st = await b;
    if (!st || st.name !== 'b449.dxf' || !h.app.docs.includes(st)) fails.push('B 탭이 열리지 않음');
    if (unhandled.length) fails.push(`잡히지 않은 거부 ${unhandled.length}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 다) ① 겹친 열기
// ---------------------------------------------------------------------------

describe('449차 다) 겹친 열기(①)', () => {
  it('A 열기 → B 열기 → B 끝 → A 끝: 두 도면 모두 제 탭(덮지 않음), 바쁨 막은 A가 끝날 때까지 남고 마지막에 걷힘, 알림 0', async () => {
    const h = realApp();
    const fails: string[] = [];
    const n = h.app.docs.length;
    const shown = toasts();
    const a = h.app.openFile('a449.dxf', new ArrayBuffer(8));
    const b = h.app.openFile('b449.dxf', new ArrayBuffer(8));
    const w = FakeWorker.made.at(-1)!;
    const [ia, ib] = w.idsOf('open');
    const docA = createNewDocument('metric');
    const docB = createNewDocument('metric');
    w.send(scene(ib!, 2));
    w.send(docMsg(ib!, 2, docB));
    const sb = await b;
    if (h.busy.at(-1) === null) fails.push('B가 끝났을 때 바쁨 막을 걷음(A가 아직 여는 중)');
    w.send(scene(ia!, 1));
    w.send(docMsg(ia!, 1, docA));
    const sa = await a;
    await settle();
    if (!sa || !sb) fails.push('열기 결과가 비었음');
    else {
      if (sa.doc !== docA || sb.doc !== docB) fails.push('도면이 서로 섞임');
      if (!h.app.docs.includes(sb)) fails.push('늦게 끝난 A가 B 탭을 덮음');
      if (h.app.docs.length !== n + 2) fails.push(`탭 ${h.app.docs.length - n}개 더함(바람 2)`);
    }
    if (h.busy.at(-1) !== null) fails.push('마지막에 바쁨 막이 남음');
    if (toasts() !== shown) fails.push('알림이 뜸');
    if (unhandled.length) fails.push(`잡히지 않은 거부 ${unhandled.length}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) ③ PDF 해석기를 기다리는 명령 셋
// ---------------------------------------------------------------------------

describe('449차 라) PDF 해석기 조각을 기다리는 사이 그만두기(③)', () => {
  let h: RealApp;
  beforeAll(async () => {
    h = makeApp();
    registerPdfImportCommands(h.app);
    registerBlkXrefCommands(h.app);
    registerEditCmds2Image(h.app);
    // PDFLAYERS가 쓸 이은 PDF(정의를 넣기 전에 이어 그리기가 돌지 않게)와 그 언더레이
    await linkPdfFiles(h.app, [pdfFile('plan449.pdf')]);
    h.st.doc.objects.set('F449', { type: 'PDFDEFINITION', handle: 'F449', fileName: 'plan449.pdf', name: '1' } as never);
    const under = { type: 'PDFUNDERLAY', handle: 'U449', layer: '0', definition: 'F449', insert: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, flags: 0, contrast: 50, fade: 0, clipBoundary: [] };
    h.st.doc.entityIndex.set('U449', under as never);
  });

  const prep: Record<string, () => void> = {
    PDFIMPORT: () => presetPdfImportFile(pdfFile('import449.pdf')),
    PDFATTACH: () => void (ctl.file = pdfFile('attach449.pdf')),
    PDFLAYERS: () => {
      h.st.selection.clear();
      h.st.selection.add('U449');
    },
  };
  /** 명령을 PDF 해석기 기다림까지 보내고, cancel이면 Esc처럼 그만둔 뒤 풀어 준다 */
  async function attempt(name: string, cancel: boolean): Promise<{ dialogs: number; focus: boolean }> {
    let release: () => void = () => {};
    ctl.hold = new Promise<void>((r) => (release = r));
    ctl.calls = 0;
    prep[name]!();
    const keep = document.body.appendChild(document.createElement('input'));
    keep.focus();
    const run = h.app.run(name);
    await vi.waitFor(
      () => {
        if (ctl.calls < 1) throw new Error(`${name}: PDF 해석기 기다림에 닿지 않음`);
      },
      { timeout: 4000, interval: 5 },
    );
    if (cancel) h.app.cancel();
    release();
    await settle();
    await settle();
    const r = { dialogs: dialogs(), focus: document.activeElement === keep };
    await closeDialogs();
    await run;
    keep.remove();
    return r;
  }

  it('Esc로 그만둔 뒤 해석기가 끝나도 상자를 띄우지 않고 초점을 옮기지 않는다 — PDFIMPORT·PDFATTACH·PDFLAYERS', async () => {
    const fails: string[] = [];
    for (const name of Object.keys(prep)) {
      const r = await attempt(name, true);
      if (r.dialogs) fails.push(`${name}: 그만둔 뒤 상자 ${r.dialogs}개가 늦게 뜸`);
      if (!r.focus) fails.push(`${name}: 그만둔 뒤 초점이 옮겨 감`);
    }
    if (unhandled.length) fails.push(`잡히지 않은 거부 ${unhandled.length}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('대조: 그만두지 않으면 해석기가 끝난 뒤 그 상자가 뜬다(시험이 상자까지 닿는다)', async () => {
    const fails: string[] = [];
    for (const name of Object.keys(prep)) {
      const r = await attempt(name, false);
      if (r.dialogs !== 1) fails.push(`${name}: 상자 ${r.dialogs}개(바람 1)`);
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 마) 전체 보기 — 기다리는 사이 다른 도면
// ---------------------------------------------------------------------------

describe('449차 마) 전체 보기와 도면 바꾸기', () => {
  it('다시 그리기를 기다리는 사이 다른 도면 탭을 고르면 그 도면의 화면은 그대로(대조: 그대로면 전체 보기 한 번)', async () => {
    const h = makeApp();
    const doc2 = createNewDocument('metric');
    const st2 = new DocState(2, doc2, 'u449.dwg', 0, 0);
    st2.session = new EditSession(doc2, () => {});
    h.app.docs.push(st2);
    const fit = vi.spyOn(h.view, 'zoomExtents');
    let release: () => void = () => {};
    const flush = vi.spyOn(h.app.edits, 'flush').mockImplementation(() => new Promise<void>((r) => (release = r)));
    const fails: string[] = [];
    const moved = h.app.zoomToExtents();
    h.app.activate(st2);
    release();
    await moved;
    if (fit.mock.calls.length) fails.push(`앞 도면의 전체 보기가 고른 도면 화면을 바꿈(${fit.mock.calls.length}번)`);
    const still = h.app.zoomToExtents();
    release();
    await still;
    if (fit.mock.calls.length !== 1) fails.push(`대조: 그대로면 전체 보기 ${fit.mock.calls.length}번(바람 1)`);
    flush.mockRestore();
    fit.mockRestore();
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 바) ④ 언어 메뉴
// ---------------------------------------------------------------------------

describe('449차 바) 언어 둘 빠르게(④)', () => {
  it('사전을 받는 동안 메뉴 단추가 꺼져 둘째 언어를 고를 수 없고, 받고 나면 다시 켜진다(site-kit)', async () => {
    const chosen: string[] = [];
    let release: () => void = () => {};
    const options = [
      { code: 'ko', label: '한국어' },
      { code: 'en', label: 'English' },
      { code: 'ja', label: '日本語' },
    ];
    const m = createLanguageMenu(options, 'ko', (code) => {
      chosen.push(code);
      return new Promise<void>((r) => (release = r));
    });
    document.body.append(m.element);
    const trigger = m.element.querySelector('button')!;
    const menu = document.getElementById(trigger.getAttribute('aria-controls')!)!;
    const item = (code: string) => menu.querySelector<HTMLButtonElement>(`[data-language="${code}"]`)!;
    const fails: string[] = [];
    trigger.click();
    item('en').click();
    if (!trigger.disabled) fails.push('사전을 받는 동안 단추가 켜져 있음');
    trigger.click();
    if (!menu.hidden) fails.push('받는 동안 메뉴가 다시 열림');
    release();
    await settle();
    if (trigger.disabled) fails.push('받은 뒤에도 단추가 꺼짐');
    if (chosen.join() !== 'en') fails.push(`고른 언어 ${chosen.join()}`);
    m.dispose();
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

void SELF;
