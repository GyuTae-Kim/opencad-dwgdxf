/** 메인 스레드 ↔ 엔진 워커 메시지 */
import type { CadDocument } from '../core/model';
import type { DisplayList, PackedBoxes } from '../render/displaylist';
import type { LayerState, StyleSpec } from '../render/styles';
import type { WireOp } from './editwire';
import type { DocPart } from './doctransfer';
import type { Encoded } from './codec';
import type { PartialScene } from '../render/build';
import type { XrefDress } from '../render/xrefdress';
import type { SavedTab } from '../io/savedtab';
import type { DrawingChange, DrawingEdits, Refusal } from '../edit/batch/job';
import type { TitleSheet } from '../edit/batch/titles';
import type { SheetView, TitleMap } from '../edit/batch/drawntitle';
import type { HandFrame, ModelSheets } from '../edit/batch/modelsheets';
import type { SheetFit } from '../edit/batch/sheetpaper';
import type { PackJob, PackNeeds, PackReport } from '../edit/batch/pack';
import type { ReviseJob, ReviseReport } from '../edit/revise/job';
import type { DrawingDiff } from '../edit/compare/diff';
import type { DiffSheet } from '../edit/compare/diffsheet';
import type { PaperTable } from '../edit/util/papertable';
import type { DrawingFacts } from '../edit/check/facts';
import type { FixLine } from '../edit/check/looks';
import type { WordLine, WordSheet } from '../edit/batch/words';
import type { CheckSheet, SheetMarks } from '../edit/check/sheet';
import type { QtyFacts } from '../edit/takeoff';

/** 정밀하게 다시 그리기: 곡선 정밀도(도면 단위)와 그 자리 [x0, y0, x1, y1] */
export interface FineBuild {
  tolerance: number;
  focus: [number, number, number, number];
}

export type ToWorker =
  | { type: 'init'; fontBase: string }
  /** view: 그림 영역 크기(CSS 픽셀) — 점진 빌드의 첫 화면을 정한다 */
  /** edits: 읽은 문서의 글을 바꾼 뒤 장면을 만든다(여러 도면을 바꾸며 PDF도 만들 때 — 790차) */
  | ({ type: 'open'; id: number; name: string; data: ArrayBuffer; view?: { width: number; height: number }; edits?: DrawingEdits } & Maps)
  /**
   * ltFactor: 선종류 배율(PSLTSCALE), annoScale·annoAllVisible: 주석 축척 표현(배치 뷰포트의 모형 장면).
   * fine: 출력 쪽에 나오는 자리(focus)만 tolerance까지 나눠 그린다(758차 — app/finepage.ts).
   * dress: 다른 도면에 부착한 참조로 그릴 때 입힐 선종류(763차 — app/xreflt.ts)
   */
  | { type: 'build'; id: number; docId: number; space: string; ltFactor?: number; annoScale?: string | null; annoAllVisible?: boolean; fine?: FineBuild; dress?: XrefDress }
  /** 메인에서 적용한 편집을 워커 문서에도 적용한다(응답 없음, 전송 형식은 editwire.ts) */
  | { type: 'edit'; docId: number; ops: WireOp[] }
  /** 큰 편집(작업 ENCODE_MIN_OPS개 이상)은 묶음 부호화해 버퍼를 옮긴다(editwire.ts encodeWire) */
  | { type: 'editEncoded'; docId: number; enc: Encoded }
  | { type: 'close'; docId: number }
  /** 워커가 편집을 적용하지 못했을 때(editFailed) 메인 문서로 바꾼다 */
  | { type: 'replace'; docId: number; doc: CadDocument }
  /** 메인에서 만든 문서(새 도면)를 받아 장면을 만든다 */
  | { type: 'adopt'; id: number; name: string; doc: CadDocument }
  /** 파일이 연결된 래스터 이미지 열쇠(장면에 이미지 그리기를 넣는다) */
  | { type: 'images'; keys: string[]; pdfPages?: [string, number, number][] }
  | { type: 'hide'; docId: number; handles: string[] }
  /** 사용자가 불러온 SHX 글꼴(문자 그리기에 쓴다). clear면 먼저 모두 지운다 */
  | { type: 'shx'; files: { name: string; data: ArrayBuffer }[]; clear?: boolean }
  /** 워커 문서를 파일로 쓴다. tab: 지금 보는 탭(713차 — 주면 $TILEMODE와 활성 배치를 그 탭으로) */
  | { type: 'save'; id: number; docId: number; format: SaveFormat; version: string; binary?: boolean; tab?: SavedTab }
  /**
   * 파일을 읽어 바로 다른 형식·버전으로 쓴다(DWG 버전 변환 쪽 — src/convert). 장면을 만들지 않고 문서를 메인에 보내거나 워커에 남기지 않는다
   * (열기는 장면·문서 보내기에 읽기보다 큰 시간·메모리를 쓴다). 결과는 converted, 실패는 error(읽기는 엔진 오류 코드, 쓰기는 'write')
   */
  | { type: 'convert'; id: number; name: string; data: ArrayBuffer; format: SaveFormat; version: string; binary?: boolean }
  /**
   * 여러 도면을 한꺼번에 바꾸기(790차): 파일을 읽어 글을 바꾸고 쓴다. target이 null이면 쓰지 않고 바뀔 글만 답하고, 'same'이면 읽은 형식으로 쓴다.
   * 'same'인데 바뀐 글이 없으면 쓰지 않는다. 문서는 워커에 남기지 않는다. 결과는 batched, 실패는 convert와 같다.
   * sure(792차)면 쓴 파일을 다시 읽어 고친 것 말고는 처음 파일과 같을 때만 낸다. 아니면 data 없이 까닭(refused)을 답한다. target은 'same'이거나 null이다
   */
  | ({ type: 'batch'; id: number; name: string; data: ArrayBuffer; edits: DrawingEdits | null; target: BatchTarget | null; sure?: boolean } & Maps)
  /**
   * 파일 하나에서 속성이 든 블록 참조와 글로 적은 표제란을 줄로 읽는다(여러 도면 표제란 고치기 — 792차 · 796차). 결과는 titled. view를 주면 그 차례(TitleSheet.sheets)의 도면을
   * 칸을 찍을 수 있게 펼쳐 답한다. refs를 주면 그 참조들에 든 틀까지 보고 읽는다(800차). maps는 사람이 칸을 찍어 둔 자리표들이고, 표제란을 읽는 다른 요청도 같다
   */
  | ({ type: 'titles'; id: number; name: string; data: ArrayBuffer; view?: number; refs?: PackFiles } & Maps)
  /**
   * 두 파일을 견준다(여러 도면 비교 — 791차). 비교 설정은 뒤 도면의 것이고 props만 이 브라우저의 COMPAREPROPS다. sheet를 주면 바뀐 공간마다 종이에 놓을 그림을
   * 지어 sheets로, 아니면 바뀐 것만 셈해 diffed로 답한다. 문서는 워커에 남기지 않는다. 실패는 error이고, 앞서 온 progress의 단계(before · after)가 어느 파일인지 말한다
   */
  | ({ type: 'diff'; id: number; before: DrawingFile; after: DrawingFile; sheet?: SheetSpec } & DiffWhat)
  /**
   * 파일 하나에서 내보내기 전에 볼 것들을 읽는다(여러 도면 점검 — 793차). 결과는 checked이고, 고쳐도 낼 수 없는 도면이면 까닭(refused)이 함께 간다. marks를 주면 그 공간들에 구름과 번호를 놓은 그림을 지어 marked로 답한다.
   * 문서는 워커에 남기지 않는다
   */
  | ({ type: 'check'; id: number; name: string; data: ArrayBuffer; marks?: SheetMarks[]; sheet?: SheetSpec } & Maps)
  /**
   * 뒤 도면에 개정을 표시한다(806차): 앞 도면과 견주어 달라진 자리에 구름과 번호를 달고, 개정 표에 줄을 넣는다. dry면 쓰지 않고 무엇을 할지만 답한다. names = 도면에 적는 이름들을 화면 언어로.
   * 쓴 파일은 다시 읽어, 한 것 말고는 처음 파일과 같을 때만 낸다. 결과는 revised. 두 도면의 refs는 이은 외부 참조다: 참조 안에서 바뀐 것도 두른다
   */
  | ({ type: 'revise'; id: number; before: DrawingFile; after: DrawingFile; job: ReviseJob; dry: boolean; /** 구름이 놓인 데의 그림도(808차) */ see?: boolean; names: Record<string, string> } & Maps)
  /** 파일 하나에서 옮길 글을 뽑는다(두 말 도면 — 800차). 결과는 worded. 문서는 워커에 남기지 않는다 */
  | { type: 'words'; id: number; name: string; data: ArrayBuffer }
  /** 파일 하나에 든 것의 수량을 읽는다(여러 도면 수량 — 794차). 결과는 tallied. 문서는 워커에 남기지 않는다 */
  | ({ type: 'takeoff'; id: number; name: string; data: ArrayBuffer } & Maps)
  /** 파일 하나를 보낼 때 드는 것(참조 · 그림 · 글꼴 · 표제란)을 읽는다(보낼 묶음 만들기 — 795차). 결과는 needed */
  | ({ type: 'needs'; id: number; name: string; data: ArrayBuffer } & Maps)
  /**
   * 보낼 도면 하나를 만든다(795차): 참조를 묶고 · 쓰지 않는 것을 지우고 · 경로를 바꾸어 쓴 뒤, 다시 읽어 처음 도면과 참조 파일들에 견준다. 다르면 data 없이 까닭을 답한다.
   * flat을 주면 PDF로 그릴 사본(참조를 모두 묶고 그림의 경로를 바꾼 R2018)도 함께 준다. target이 null이면 그 사본만 만든다. 결과는 packed
   */
  | { type: 'pack'; id: number; name: string; data: ArrayBuffer; refs: PackFiles; job: PackJob; target: BatchTarget | null; flat?: PackJob }
  /**
   * 열린 도면의 모형에 든 도면들을 테두리로 찾는다(797차). refs는 이은 외부 참조다. 결과는 modelsheets. 도면을 고치면 찾은 것을 잊는다: 그 뒤의 요청은 'stale'로 실패한다
   */
  | ({ type: 'modelsheets'; id: number; docId: number; refs?: LinkedRefs; hand?: HandFrame[] } & Maps)
  /** 집은 테두리와 같은 틀이 놓인 다른 자리들(798차). 결과는 sheetlike */
  | { type: 'sheetlike'; id: number; docId: number; frame: HandFrame }
  /** 고른 도면들(찾은 것의 차례)에 드는 것의 수. 결과는 sheetparts */
  | { type: 'sheetparts'; id: number; docId: number; picked: number[] }
  /** 고른 도면들 가운데 n번째를 새 파일로 쓴다. fit = 그 도면의 용지와 축척. 다시 읽어 처음의 그 자리와 같을 때만 낸다. 결과는 sheetcut */
  | { type: 'sheetcut'; id: number; docId: number; picked: number[]; n: number; fit: SheetFit; target: BatchTarget }
  /** 고른 도면마다 배치를 더한 새 파일. fits = 도면마다의 용지와 축척. 결과는 sheetcut */
  | { type: 'sheetlayouts'; id: number; docId: number; picked: number[]; names: string[]; fits: SheetFit[]; target: BatchTarget }
  /** 글로 된 표를 종이 쪽들에 놓은 장면(paper)을 그린다 */
  | { type: 'paper'; id: number; table: PaperTable };

/** 이은 외부 참조들: 워커 문서의 번호들과, 어느 도면(0 = 열린 도면, 1부터 참조 도면)의 어느 블록이 그 가운데 몇째(1부터)인지 */
export interface LinkedRefs {
  docs: number[];
  links: { host: number; key: string; ref: number }[];
}

/** 도면마다 드는 것의 수(797차). over = 테두리 밖으로 나간 것, shared = 다른 도면에도 든 것 */
export interface SheetParts {
  sheets: { n: number; over: number; shared: number }[];
  /** 어느 도면에도 들지 않은 것과, 파일이 없어 어디에 그려지는지 모르는 외부 참조 */
  outside: number;
  blind: number;
}

/** 나눈 파일 하나나, 배치를 더한 파일의 결과 */
export interface SheetFile {
  source: BatchReport['source'];
  wrote: BatchReport['wrote'];
  warnings: WriteWarning[];
  /** 옮기지 못한 객체의 수(나누기) */
  skipped: number;
  /** 모형의 페이지 설정에 용지와 축척을 적었는지(나누기). 돌려 놓은 도면과 옛 판의 파일에는 적지 못한다 */
  setup?: boolean;
  /** 더한 배치의 이름과, 선종류의 간격이 달라 보일 수 있는지(배치로 만들기) */
  names?: string[];
  dashes?: boolean;
  /** 다시 읽으니 달라 내지 않았다: 다른 곳들과, 그림이 다른 도면층과 색의 수 */
  refused?: Refusal & { picture?: number };
}

/** 참조 도면들과, 어느 도면(0 = 보낼 도면, 1부터 참조 도면)의 어느 블록이 그 가운데 몇째(1부터)인지 */
export interface PackFiles {
  files: DrawingFile[];
  links: { host: number; key: string; ref: number }[];
}

export interface DrawingFile {
  name: string;
  data: ArrayBuffer;
  /** 틀이 든 외부 참조들(두 도면을 견줄 때 모형의 테두리를 찾는 데만 쓴다 — 800차) */
  refs?: PackFiles;
}
/** 글로 적은 표제란의 자리표들 */
export interface Maps {
  maps?: readonly TitleMap[];
}
export interface DiffWhat {
  /** 견줄 특성(COMPAREPROPS) */
  props: number;
  /** 도면에 정한 것(COMPAREHATCH)과 상관없이 해치도 본다 */
  hatch?: boolean;
}
/** 그림을 놓을 자리(mm)와 번호 글자의 높이(mm) */
export interface SheetSpec {
  area: { w: number; h: number };
  tag: number;
}

export type BatchTarget = 'same' | { format: SaveFormat; version: string; binary?: boolean };

/** 도면 하나를 바꾼 결과 */
export interface BatchReport {
  source: { format: SaveFormat; version: string; binary: boolean };
  /** 쓴 형식. 쓰지 않았으면 null */
  wrote: { format: SaveFormat; version: string; binary?: boolean } | null;
  changes: DrawingChange[];
  /** 부착된 외부 참조의 이름. 그 안의 글은 바꾸지 않는다 */
  xrefs: string[];
  /** 읽으며 난 경고 */
  read: WriteWarning[];
  warnings: WriteWarning[];
  /** 내지 않은 까닭(sure일 때) */
  refused?: Refusal;
  /** 점검에서 고친 것들(edits.fix) */
  fixed?: FixLine[];
  /** 넣거나 넣지 않은 옮긴 글들(edits.words) */
  words?: WordLine[];
}

/** 도면 하나에서 읽은 표제란. refused = 고쳐도 낼 수 없는 도면 */
export interface TitleReport extends TitleSheet {
  source: BatchReport['source'];
  refused?: Refusal;
}

/** 도면 하나에서 뽑은 글. refused = 넣어도 낼 수 없는 도면 */
export interface WordReport extends WordSheet {
  source: BatchReport['source'];
  refused?: Refusal;
}

export type SaveFormat = 'dxf' | 'dwg';

/** 쓰기 경고(저장 전 확인·변환 결과가 빠지는 종류를 보인다 — app/saveloss.ts) */
export interface WriteWarning {
  code: string;
  message: string;
  count?: number;
  detail?: Record<string, unknown>;
}

export interface PreviewView {
  rect: [number, number, number, number];
  margin: number;
}

export interface SceneMessage {
  list: DisplayList;
  /** 워커가 보낼 때 객체 상자(list.entities)를 형식 배열로 묶은 것. 메인(engine.ts)이 받자마자 list.entities로 푼다 */
  boxes?: PackedBoxes;
  styles: StyleSpec[];
  layers: LayerState[];
  layerIndex: [string, number][];
  /** chars는 font.missing일 때 네모로 그린 글자들 */
  warnings: { code: string; count: number; chars?: string[] }[];
  ms: number;
  /** 주석 객체 수 */
  annotative?: number;
}

export type FromWorker =
  | { type: 'progress'; id: number; stage: 'read' | 'fonts' | 'build' | 'document' | 'write' | 'before' | 'after' | 'compare'; fraction: number }
  /**
   * 문서(장면 뒤에 온다). streamed가 있으면 doc은 그 블록들의 객체를 뺀 껍데기이고, 뒤따르는 docpart로 채운다([블록 열쇠, 객체 수]).
   * objects가 있으면 비도형 객체를 부호화한 것이고 doc.objects에는 남긴 배치 객체만 든다(doctransfer.ts receiveDocument가 합친다 — 129차)
   */
  | { type: 'document'; id: number; docId: number; doc: CadDocument; readMs: number; streamed: [string, number][]; objects?: Encoded }
  | { type: 'docpart'; id: number; part: DocPart }
  | { type: 'scene'; id: number; docId: number; space: string; scene: SceneMessage }
  /** 점진 빌드의 미리 보기 조각(모형 공간). view: 첫 화면(맞춰 보일 사각형과 여백), 대표점이 없으면 null */
  | { type: 'partial'; id: number; part: PartialScene; view: PreviewView | null }
  | { type: 'saved'; id: number; data: ArrayBuffer; warnings: WriteWarning[]; ms: number }
  /** 변환 결과: 쓴 바이트·쓰기 경고·읽고 쓴 시간과 읽은 파일의 형식·버전 */
  | { type: 'converted'; id: number; data: ArrayBuffer; warnings: WriteWarning[]; ms: number; source: { format: SaveFormat; version: string; binary: boolean } }
  /** 여러 도면 바꾸기의 결과. data는 쓴 바이트(쓰지 않았으면 null) */
  | { type: 'batched'; id: number; data: ArrayBuffer | null; report: BatchReport }
  | { type: 'titled'; id: number; titles: TitleReport | SheetView | null }
  | { type: 'diffed'; id: number; diff: DrawingDiff }
  | { type: 'sheets'; id: number; sheets: DiffSheet[] }
  | { type: 'revised'; id: number; data: ArrayBuffer | null; report: ReviseReport }
  | { type: 'checked'; id: number; facts: DrawingFacts & { refused?: Refusal; source?: BatchReport['source'] } }
  | { type: 'marked'; id: number; sheets: CheckSheet[] }
  | { type: 'tallied'; id: number; facts: QtyFacts }
  | { type: 'worded'; id: number; words: WordReport }
  | { type: 'needed'; id: number; needs: PackNeeds }
  | { type: 'packed'; id: number; data: ArrayBuffer | null; flat: ArrayBuffer | null; report: PackReport }
  | { type: 'paper'; id: number; scene: SceneMessage; pages: number }
  | { type: 'modelsheets'; id: number; found: ModelSheets }
  | { type: 'sheetlike'; id: number; frames: HandFrame[] }
  | { type: 'sheetparts'; id: number; parts: SheetParts }
  | { type: 'sheetcut'; id: number; data: ArrayBuffer | null; report: SheetFile }
  | { type: 'error'; id: number; code: string; message: string }
  /** 편집을 적용하지 못했다(그 문서는 메인이 replace로 다시 보낼 때까지 편집·저장을 받지 않는다 — 80차) */
  | { type: 'editFailed'; docId: number; message: string };
