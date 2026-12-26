/** 엔진 워커 클라이언트 */
import type { CadDocument } from '../core/model';
import type { DrawingEdits } from '../edit/batch/job';
import type { ReviseJob, ReviseReport } from '../edit/revise/job';
import type { DrawingDiff } from '../edit/compare/diff';
import type { DiffSheet } from '../edit/compare/diffsheet';
import type { DrawingFacts } from '../edit/check/facts';
import type { CheckSheet, SheetMarks } from '../edit/check/sheet';
import type { QtyFacts } from '../edit/takeoff';
import type { PackJob, PackNeeds, PackReport } from '../edit/batch/pack';
import type { PaperTable } from '../edit/util/papertable';
import type { SheetView } from '../edit/batch/drawntitle';
import { keptMaps } from './titlemaps';
import type { BatchReport, BatchTarget, DiffWhat, DrawingFile, FineBuild, FromWorker, LinkedRefs, Maps, PackFiles, PreviewView, SaveFormat, SceneMessage, SheetFile, SheetParts, SheetSpec, TitleReport, ToWorker, WordReport } from '../worker/protocol';
import type { HandFrame, ModelSheets } from '../edit/batch/modelsheets';
import type { SheetFit } from '../edit/batch/sheetpaper';
import type { PartialScene } from '../render/build';
import type { XrefDress } from '../render/xrefdress';
import type { EditOp } from '../edit/session';
import type { SavedTab } from '../io/savedtab';
import { type DocAssembler, receiveDocument } from '../worker/doctransfer';
import { ENCODE_MIN_OPS, encodeWire, packOps } from '../worker/editwire';
import { type Encoded, encodedTransfer, encoderScratch, type EncoderScratch } from '../worker/codec';
import { MEMORY_TEXT, isMemoryFailure } from './openerror';

/** 다음 편집에 다시 쓰려고 쥐고 있을 부호화 작업 버퍼의 상한 */
const EDIT_SCRATCH_KEEP = 64 << 20;
/** 메시지를 풀지 못해 요청을 끝낼 때의 글(이미 있는 원문 — openerror.ts 'worker'와 같은 문장) */
const STOPPED = '도면을 읽던 작업이 멈췄습니다.';
/** 워커 스크립트를 받지 못했거나 띄울 수 없을 때의 글(이미 있는 원문 — openerror.ts 'worker_load'와 같은 문장) */
const LOAD_FAILED = '도면 처리 모듈을 불러오지 못했습니다.';

export interface OpenResult {
  docId: number;
  doc: CadDocument;
  readMs: number;
  model: SceneMessage;
}

export interface SaveResult {
  data: Uint8Array;
  warnings: { code: string; message: string; count?: number; detail?: Record<string, unknown> }[];
  ms: number;
}

/** 변환 결과(convert): 쓴 파일과 읽은 파일의 형식·버전(ms는 읽고 쓴 시간) */
export interface ConvertResult extends SaveResult {
  source: { format: SaveFormat; version: string; binary: boolean };
}

/** 여러 도면 바꾸기에서 도면 하나의 결과. 쓰지 않았으면 data가 null이다 */
export interface BatchResult {
  data: Uint8Array | null;
  report: BatchReport;
}

export class EngineError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

type Pending = {
  resolve: (v: unknown) => void;
  reject: (e: unknown) => void;
  onProgress?: (stage: string, f: number) => void;
  /** 점진 빌드의 미리 보기 조각 */
  onPartial?: (part: PartialScene, view: PreviewView | null) => void;
  /** 열기·받기: 문서(껍데기면 assembler가 묶음을 붙인다)와 장면이 모두 오면 끝난다 */
  doc?: { docId: number; doc: CadDocument; readMs: number };
  assembler?: DocAssembler;
  scene?: SceneMessage;
  /** 장면과 문서를 함께 기다리는 요청(open·adopt) */
  wantsDoc?: boolean;
  /** 열기·받기: 받은 장면·문서의 워커 문서 번호 — 끝내지 못하고 버리면 워커에 닫기를 보낸다(368차) */
  docId?: number;
};

/**
 * 열기 알림(단계·몫)이 전체에서 차지하는 몫: 읽기 0~0.6, 그리기 0.64~0.9, 문서 묶음 0.9~1. 글꼴 받기는 얼마나 걸릴지 몰라 −1
 * (모름 꼴 막대 — ui/shell.ts setBusy, 714차: 전에는 62%에 멈춰 있었다)
 */
export function openShare(stage: string, f: number): number {
  if (stage === 'read') return f * 0.6;
  if (stage === 'fonts') return -1;
  if (stage === 'build') return 0.64 + f * 0.26;
  return stage === 'document' ? 0.9 + f * 0.1 : 0.9;
}


/** 이 브라우저에 둔, 글로 적은 표제란의 자리표(titlemaps.ts) */
/** 워커로 옮길 바이트들: 두 도면과 그 참조들 */
const bytesOf = (...files: DrawingFile[]): ArrayBuffer[] => files.flatMap((f) => [f.data, ...(f.refs?.files.map((r) => r.data) ?? [])]);
const mapsNow = (): Maps => ((maps) => (maps.length ? { maps } : {}))(keptMaps());
export class EngineClient {
  private worker?: Worker;
  /** 응답을 보낸 적이 있는 워커(381차 — 스크립트를 받아 돌던 워커가 글 없이 멈추면 「불러오지 못함」이 아니라 멈춤) */
  private answered?: Worker;
  /** 큰 편집을 부호화할 작업 버퍼(편집마다 새로 만들지 않는다 — 3만 개 MOVE에 약 34MiB) */
  private editScratch?: EncoderScratch;
  private nextId = 1;
  private readonly pending = new Map<number, Pending>();
  /** 워커가 편집을 적용하지 못했다(App이 메인 문서를 replace로 다시 보낸다 — 80차) */
  onEditFailed?: (docId: number, message: string) => void;

  constructor(private readonly fontBase: string) {}

  /** 엔진 워커가 돌고 있는가 — 첫 도면은 워커 스크립트부터 받아 첫 알림이 언제 올지 모른다(714차) */
  get running(): boolean {
    return !!this.worker && this.answered === this.worker;
  }

  private post(m: ToWorker, transfer: Transferable[] = []): void {
    // The start page and its guide do not need the 2D parsing engine. Queue init
    // before the first real request; subsequent requests reuse the same worker.
    if (!this.worker) {
      let worker: Worker;
      try {
        worker = new Worker(new URL('../worker/engine.worker.ts', import.meta.url), { type: 'module' });
      } catch {
        // 워커를 띄울 수 없다(414차 — 다른 웹페이지에 넣은 틀의 sandbox(출처 null)·CSP worker-src: Chrome은 SecurityError를 던져 「파일을 열지 못했습니다: Failed to
        // construct 'Worker'…」 영어 원문과 엉뚱한 할 일이 남았다): 스크립트를 받지 못한 때(아래 onWorkerError — Firefox는 같은 막힘을 오류 사건으로 알린다)와 같은 글
        throw new EngineError('worker_load', LOAD_FAILED);
      }
      worker.onmessage = (ev: MessageEvent<FromWorker>) => {
        // 끈(글 없는 오류로 버린) 워커의 늦은 메시지는 버린다(449차 — 늦은 문서의 닫기·id 0 worker 오류·편집 실패가 새 워커의 도면과 요청에 닿았다)
        if (this.worker !== worker) return;
        this.answered = worker;
        this.onMessage(ev.data);
      };
      worker.onerror = (ev) => this.onWorkerError(worker, ev);
      worker.onmessageerror = (ev) => this.onWorkerError(worker, ev);
      worker.postMessage({ type: 'init', fontBase: this.fontBase } satisfies ToWorker);
      this.worker = worker;
    }
    this.worker.postMessage(m, transfer);
  }

  /**
   * 응답을 기다리지 않는 보내기(368차): 보내기가 던져도(복제할 수 없는 값·옮긴 버퍼의 DataCloneError, 워커를 띄우지 못함) 부른 자리로 넘기지 않는다 —
   * 편집 커밋(edits.ts onApply)·도면 닫기·글꼴 등록 한가운데서 던지면 화면 갱신·커밋 뒤 고리를 건너뛰어 반쯤 멈췄다.
   * 편집을 보내지 못하면 워커 문서가 메인과 어긋나니 워커가 편집을 적용하지 못했을 때와 같은 길(onEditFailed — App이 replace로 다시 맞춤)로,
   * 그 커밋이 다 끝난 뒤에 알린다(워커의 editFailed도 나중에 온다). replace는 여기를 거치지 않는다(못 보내면 부른 자리가 「다시 맞췄습니다」를 건너뛰게)
   */
  private send(m: ToWorker, transfer?: Transferable[]): void {
    try {
      this.post(m, transfer);
    } catch (e) {
      if (m.type !== 'edit' && m.type !== 'editEncoded') {
        console.error('OpenCAD: could not send to the drawing worker', m.type, e);
        return;
      }
      const { docId } = m;
      const message = e instanceof Error ? e.message : String(e);
      queueMicrotask(() => this.onEditFailed?.(docId, message));
    }
  }

  /**
   * 워커 오류: 기다리던 요청이 영영 끝나지 않아 "여는 중" 상자가 남지 않게 모두 실패로 끝낸다.
   * 워커 스크립트를 받지 못했으면(오프라인 등 — ErrorEvent가 아니거나 내용이 없다) 그 워커는 버리고 다음 요청에서 새로 띄운다.
   * 워커가 보낸 메시지를 풀지 못하면(messageerror — 367차) onmessage가 불리지 않아 어느 요청의 것인지 모르니 같은 길로 모두 끝내되,
   * 워커는 살아 있어(열린 도면의 문서를 쥠) 그대로 둔다
   */
  private onWorkerError(worker: Worker, ev: Event): void {
    // 이미 끈 워커의 늦은 오류 사건(onerror·onmessageerror — 둘이 함께 오면 둘째)은 버린다(449차 — NC 327차 꼴: 지금 워커가 없을 때도. 전에는 그 사이
    // 새 워커로 여는 도면의 요청까지 모두 실패로 끝내 그 도면 위에 오류 알림이 떴다)
    if (this.worker !== worker) return;
    const unreadable = ev.type === 'messageerror';
    const silent = !unreadable && (!(typeof ErrorEvent !== 'undefined' && ev instanceof ErrorEvent) || !ev.message);
    // 글 없는 오류: 한 번도 응답하지 않은 워커면 스크립트를 받지 못한 것, 응답한 적이 있으면 돌던 워커가 멈춘 것(메모리 부족 등 — 381차: 전에는 이것도
    // 「모듈을 불러오지 못했습니다 — 인터넷 연결」로 알렸다). 둘 다 그 워커는 버리고 다음 요청에서 새로 띄운다
    const loadFailed = silent && this.answered !== worker;
    const err = loadFailed ? new EngineError('worker_load', LOAD_FAILED) : new EngineError('worker', unreadable || silent ? STOPPED : (ev as ErrorEvent).message);
    this.failAll(err);
    if (silent && this.worker === worker) {
      worker.terminate();
      this.worker = undefined;
    }
  }

  /** 기다리던 요청을 모두 그 오류로 끝낸다 */
  private failAll(err: EngineError): void {
    for (const [id, p] of [...this.pending]) this.fail(id, p, err);
  }

  /**
   * 기다리던 요청을 그 오류로 끝낸다. 열기·받기가 이미 장면·문서를 받았으면(워커가 그 문서를 만들어 쥠) 그 번호로 닫는다(368차 —
   * 메인이 버린 문서가 워커 문서 목록에 남지 않게. 워커가 오류로 끝낸 것은 워커도 이미 지웠다 — 닫기는 없으면 아무것도 안 함)
   */
  private fail(id: number, p: Pending, err: unknown): void {
    this.pending.delete(id);
    if (p.docId !== undefined) this.closeDoc(p.docId);
    p.reject(err);
  }

  private onMessage(m: FromWorker): void {
    if (m.type === 'editFailed') {
      this.onEditFailed?.(m.docId, m.message);
      return;
    }
    // 워커가 받은 메시지를 풀지 못했다(id 0 — 어느 요청인지 모른다, 367차): 이 쪽 messageerror와 같은 길.
    // 다른 id 0 오류(응답 없는 갈래 — 글꼴·이미지 알림 등의 실패)는 기다리는 요청과 상관없어 그대로 버린다
    if (m.type === 'error' && m.id === 0 && m.code === 'worker') {
      this.failAll(new EngineError('worker', STOPPED));
      return;
    }
    const p = this.pending.get(m.id);
    if (!p) {
      // 먼저 끝낸 열기·받기(워커 오류·messageerror)의 늦은 문서: 워커 문서 목록에 남지 않게 그 번호로 닫는다(368차).
      // 문서는 open·adopt만 보낸다 — 늦은 장면은 그리기(build)도 보내 열린 도면의 번호일 수 있어 닫지 않는다
      if (m.type === 'document') this.closeDoc(m.docId);
      return;
    }
    switch (m.type) {
      case 'progress':
        p.onProgress?.(m.stage, m.fraction);
        break;
      case 'partial':
        p.onPartial?.(m.part, m.view);
        break;
      case 'document':
        p.doc = { docId: m.docId, doc: m.doc, readMs: m.readMs };
        p.docId = m.docId;
        try {
          p.assembler = receiveDocument(m.doc, m.streamed, m.objects) ?? undefined;
        } catch (e) {
          this.fail(m.id, p, e);
          break;
        }
        this.settle(m.id, p);
        break;
      case 'docpart':
        try {
          p.assembler?.add(m.part);
        } catch (e) {
          this.fail(m.id, p, e);
          break;
        }
        this.settle(m.id, p);
        break;
      case 'scene':
        // 워커가 묶어 보낸 객체 상자는 묶은 그대로 둔다(SpaceScene이 BoxList로 감싼다). 상자마다 객체를 만들면 메인 힙이 객체당 수백 바이트 는다
        if (p.wantsDoc) {
          p.docId = m.docId;
          p.scene = m.scene;
          p.onProgress?.('scene', 1);
          this.settle(m.id, p);
        } else {
          this.pending.delete(m.id);
          p.resolve(m.scene);
        }
        break;
      case 'saved':
        this.pending.delete(m.id);
        p.resolve({ data: new Uint8Array(m.data), warnings: m.warnings, ms: m.ms } satisfies SaveResult);
        break;
      case 'converted':
        this.pending.delete(m.id);
        p.resolve({ data: new Uint8Array(m.data), warnings: m.warnings, ms: m.ms, source: m.source } satisfies ConvertResult);
        break;
      case 'batched':
        this.pending.delete(m.id);
        p.resolve({ data: m.data && new Uint8Array(m.data), report: m.report } satisfies BatchResult);
        break;
      case 'worded':
        this.pending.delete(m.id);
        p.resolve(m.words);
        break;
      case 'titled':
        this.pending.delete(m.id);
        p.resolve(m.titles);
        break;
      case 'diffed':
        this.pending.delete(m.id);
        p.resolve(m.diff);
        break;
      case 'sheets':
        this.pending.delete(m.id);
        p.resolve(m.sheets);
        break;
      case 'revised':
        this.pending.delete(m.id);
        p.resolve({ data: m.data, report: m.report });
        break;
      case 'checked':
        this.pending.delete(m.id);
        p.resolve(m.facts);
        break;
      case 'marked':
        this.pending.delete(m.id);
        p.resolve(m.sheets);
        break;
      case 'tallied':
        this.pending.delete(m.id);
        p.resolve(m.facts);
        break;
      case 'needed':
        this.pending.delete(m.id);
        p.resolve(m.needs);
        break;
      case 'packed':
        this.pending.delete(m.id);
        p.resolve({ data: m.data, flat: m.flat, report: m.report });
        break;
      case 'paper':
        this.pending.delete(m.id);
        p.resolve({ scene: m.scene, pages: m.pages });
        break;
      case 'modelsheets':
        this.pending.delete(m.id);
        p.resolve(m.found);
        break;
      case 'sheetlike':
        this.pending.delete(m.id);
        p.resolve(m.frames);
        break;
      case 'sheetparts':
        this.pending.delete(m.id);
        p.resolve(m.parts);
        break;
      case 'sheetcut':
        this.pending.delete(m.id);
        p.resolve({ data: m.data, report: m.report });
        break;
      case 'error':
        // 워커가 잡은 메모리 실패(「Array buffer allocation failed」 등)는 영어 원문 대신 이미 있는 안내 글로(381차 — 저장·그리기·비교 열기·외부 참조 열기가 그 글을 보인다).
        // 변환의 쓰기 실패('write')도 같다
        this.fail(m.id, p, (m.code === 'internal' || m.code === 'write') && isMemoryFailure(m.message) ? new EngineError('memory', MEMORY_TEXT) : new EngineError(m.code, m.message));
        break;
    }
  }

  /** 열기·받기: 장면과 (묶음까지 다 온) 문서가 모두 있으면 끝낸다 */
  private settle(id: number, p: Pending): void {
    if (!p.scene || !p.doc || (p.assembler && !p.assembler.complete)) return;
    this.pending.delete(id);
    p.resolve({ ...p.doc, model: p.scene } satisfies OpenResult);
  }

  /**
   * 응답을 기다릴 요청을 넣고 보낸다. 보내기가 던지면(옮긴 버퍼·복제할 수 없는 값의 DataCloneError, 워커를 띄우지 못함) 그 요청을 기다림에서 빼고
   * 그 오류로 끝낸다(367차 — 전에는 약속은 거절돼도 기다림에 남아 늦은 워커 오류가 다시 끝내려 하고 콜백·문서를 쥐었다)
   */
  private request<T>(id: number, wait: Omit<Pending, 'resolve' | 'reject'>, m: ToWorker, transfer?: Transferable[]): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { ...wait, resolve: resolve as (v: unknown) => void, reject });
      try {
        this.post(m, transfer);
      } catch (e) {
        this.pending.delete(id);
        reject(e);
      }
    });
  }

  /**
   * 파일을 읽어 문서와 모형 장면을 받는다. onPartial: 장면을 만드는 동안 오는 미리 보기 조각(점진 빌드),
   * view: 그림 영역 크기(첫 화면을 정한다)
   */
  open(name: string, data: ArrayBuffer, onProgress?: (stage: string, f: number) => void, onPartial?: (part: PartialScene, view: PreviewView | null) => void, view?: { width: number; height: number }, edits?: DrawingEdits): Promise<OpenResult> {
    const id = this.nextId++;
    return this.request(id, { onProgress, onPartial, wantsDoc: true }, { type: 'open', id, name, data, view, ...(edits ? { edits, ...mapsNow() } : {}) }, [data]);
  }

  /** 메인에서 만든 문서를 워커에 넘기고 모형 장면을 받는다(워커가 돌려준 문서 사본을 쓴다) */
  adopt(name: string, doc: CadDocument): Promise<OpenResult> {
    const id = this.nextId++;
    return this.request(id, { wantsDoc: true }, { type: 'adopt', id, name, doc });
  }

  /** 파일이 연결된 래스터 이미지 열쇠를 워커에 알린다 */
  /** 숨길 최상위 객체(빈 배열이면 모두 보이기). 다음 장면부터 반영된다 */
  hide(docId: number, handles: string[]): void {
    this.send({ type: 'hide', docId, handles });
  }

  images(keys: string[], pdfPages?: ReadonlyMap<string, readonly [number, number]>): void {
    this.send({ type: 'images', keys, pdfPages: pdfPages ? [...pdfPages].map(([k, [w, h]]) => [k, w, h] as [string, number, number]) : undefined });
  }

  /**
   * SHX 글꼴을 워커 문자 엔진에도 등록한다. 원본(f.data)은 메인 글꼴 판·이 브라우저 보관이 계속 쓰니 사본을 만들어 그 사본 버퍼를 옮긴다
   * (462차 — 옮김 목록 없이 보내 사본을 또 복제해 글꼴 바이트가 순간 세 벌이었다. 파일당 16 MB·합 256 MB까지 받는다)
   */
  shx(files: { name: string; data: Uint8Array }[], clear = false): void {
    const sent = files.map((f) => ({ name: f.name, data: f.data.slice().buffer as ArrayBuffer }));
    this.send({ type: 'shx', clear, files: sent }, sent.map((f) => f.data));
  }

  /** 편집을 워커 문서에도 적용한다(지우는 객체는 핸들만 보낸다, 큰 편집은 묶음 부호화 — editwire.ts) */
  edit(docId: number, ops: EditOp[]): void {
    const wire = packOps(ops);
    let enc: Encoded | null = null;
    if (wire.length >= ENCODE_MIN_OPS) {
      const scratch = (this.editScratch ??= encoderScratch());
      enc = encodeWire(wire, scratch);
      // 아주 큰 편집(객체 수백만 개) 뒤로 커진 작업 버퍼는 쥐고 있지 않는다
      if (scratch.tags.byteLength + scratch.nums.byteLength + scratch.ints.byteLength + scratch.bins.byteLength > EDIT_SCRATCH_KEEP) this.editScratch = undefined;
    }
    if (enc) this.send({ type: 'editEncoded', docId, enc }, encodedTransfer(enc));
    else this.send({ type: 'edit', docId, ops: wire });
  }

  /** 워커 문서를 메인 문서로 바꾼다(편집을 적용하지 못했을 때) */
  replace(docId: number, doc: CadDocument): void {
    this.post({ type: 'replace', docId, doc });
  }

  closeDoc(docId: number): void {
    this.send({ type: 'close', docId });
  }

  /** 워커 문서를 DXF·DWG로 쓴다 */
  save(docId: number, format: SaveFormat, version: string, binary = false, tab?: SavedTab): Promise<SaveResult> {
    const id = this.nextId++;
    return this.request(id, {}, { type: 'save', id, docId, format, version, binary, ...(tab ? { tab } : {}) });
  }

  /**
   * 파일을 읽어 바로 다른 형식·버전으로 쓴다(DWG 버전 변환 쪽). 장면·문서를 받지 않아 열기보다 가볍고, 워커에 문서가 남지 않아 닫을 것이 없다.
   * data는 워커로 옮긴다(부른 쪽 버퍼는 빈다). onProgress: 'read'(몫)·'write'(시작)
   */
  convert(name: string, data: ArrayBuffer, target: { format: SaveFormat; version: string; binary?: boolean }, onProgress?: (stage: string, f: number) => void): Promise<ConvertResult> {
    const id = this.nextId++;
    return this.request(id, { onProgress }, { type: 'convert', id, name, data, format: target.format, version: target.version, binary: target.binary }, [data]);
  }

  /**
   * 파일 하나의 글을 바꿔 쓴다. target이 null이면 바뀔 글만 본다(790차 — protocol.ts batch). data는 워커로 옮긴다.
   * sure면 쓴 것을 다시 읽어 고친 것 말고는 처음 파일과 같을 때만 낸다(792차)
   */
  batch(name: string, data: ArrayBuffer, edits: DrawingEdits | null, target: BatchTarget | null, onProgress?: (stage: string, f: number) => void, sure = false): Promise<BatchResult> {
    const id = this.nextId++;
    return this.request(id, { onProgress }, { type: 'batch', id, name, data, edits, target, ...(sure ? { sure } : {}), ...mapsNow() }, [data]);
  }

  /** 파일 하나의 표제란(속성이 든 블록 참조와 글로 적은 것)을 읽는다(792차). refs를 주면 거기 든 틀까지 본다(800차). 바이트는 워커로 옮긴다 */
  titles(name: string, data: ArrayBuffer, onProgress?: (stage: string, f: number) => void, refs?: PackFiles): Promise<TitleReport> {
    return this.askTitles(name, data, refs ? { refs } : {}, onProgress);
  }

  /** 글로 적은 표제란의 칸을 찍을 수 있게 도면 한 장을 펼친다(796차). n = TitleReport.sheets의 차례 */
  titleSheet(name: string, data: ArrayBuffer, n: number): Promise<SheetView | null> {
    return this.askTitles(name, data, { view: n });
  }
  private askTitles<T>(name: string, data: ArrayBuffer, view: { view?: number; refs?: PackFiles }, onProgress?: (stage: string, f: number) => void): Promise<T> {
    const id = this.nextId++;
    return this.request(id, { onProgress }, { type: 'titles', id, name, data, ...view, ...mapsNow() }, [data, ...(view.refs?.files.map((f) => f.data) ?? [])]);
  }

  /** 두 파일을 견준다(791차 — protocol.ts diff). 바이트는 워커로 옮긴다. onProgress의 단계: before · after(읽기) · compare */
  diff(before: DrawingFile, after: DrawingFile, what: DiffWhat, onProgress?: (stage: string, f: number) => void): Promise<DrawingDiff> {
    const id = this.nextId++;
    return this.request(id, { onProgress }, { type: 'diff', id, before, after, ...what }, bytesOf(before, after));
  }

  /** 뒤 도면에 개정을 표시한다(806차 — protocol.ts revise). dry면 무엇을 할지만, see면 두를 자리의 그림도 */
  revise(before: DrawingFile, after: DrawingFile, job: ReviseJob, names: Record<string, string>, dry: boolean, onProgress?: (stage: string, f: number) => void, see = false): Promise<{ data: ArrayBuffer | null; report: ReviseReport }> {
    const id = this.nextId++;
    return this.request(id, { onProgress }, { type: 'revise', id, before, after, job, names, dry, ...(see ? { see } : {}), ...mapsNow() }, bytesOf(before, after));
  }

  /** 두 파일을 견주어 바뀐 공간마다 종이에 놓을 그림을 받는다. 두 파일이 똑같으면 빈 목록 */
  diffSheets(before: DrawingFile, after: DrawingFile, what: DiffWhat, sheet: SheetSpec, onProgress?: (stage: string, f: number) => void): Promise<DiffSheet[]> {
    const id = this.nextId++;
    const answer: Promise<DiffSheet[] | DrawingDiff> = this.request(id, { onProgress }, { type: 'diff', id, before, after, ...what, sheet }, bytesOf(before, after));
    return answer.then((got) => (Array.isArray(got) ? got : []));
  }

  /** 파일 하나를 점검한다(793차 — protocol.ts check). data는 워커로 옮긴다 */
  check(name: string, data: ArrayBuffer, onProgress?: (stage: string, f: number) => void): Promise<DrawingFacts> {
    const id = this.nextId++;
    return this.request(id, { onProgress }, { type: 'check', id, name, data, ...mapsNow() }, [data]);
  }

  /** 점검한 파일의 그림에 구름과 번호를 놓는다 */
  checkSheets(name: string, data: ArrayBuffer, marks: SheetMarks[], sheet: SheetSpec): Promise<CheckSheet[]> {
    const id = this.nextId++;
    return this.request(id, {}, { type: 'check', id, name, data, marks, sheet }, [data]);
  }

  /** 파일 하나에서 옮길 글을 뽑는다(800차 — protocol.ts words). data는 워커로 옮긴다 */
  words(name: string, data: ArrayBuffer, onProgress?: (stage: string, f: number) => void): Promise<WordReport> {
    const id = this.nextId++;
    return this.request(id, { onProgress }, { type: 'words', id, name, data }, [data]);
  }

  /** 파일 하나에 든 것의 수량을 읽는다(794차 — protocol.ts takeoff). data는 워커로 옮긴다 */
  takeoff(name: string, data: ArrayBuffer, onProgress?: (stage: string, f: number) => void): Promise<QtyFacts> {
    const id = this.nextId++;
    return this.request(id, { onProgress }, { type: 'takeoff', id, name, data, ...mapsNow() }, [data]);
  }

  /** 파일 하나를 보낼 때 드는 것을 읽는다(795차 — protocol.ts needs). data는 워커로 옮긴다 */
  needs(name: string, data: ArrayBuffer, onProgress?: (stage: string, f: number) => void): Promise<PackNeeds> {
    const id = this.nextId++;
    return this.request(id, { onProgress }, { type: 'needs', id, name, data, ...mapsNow() }, [data]);
  }

  /** 보낼 도면 하나를 만든다(795차 — protocol.ts pack). 바이트는 워커로 옮긴다. onProgress의 단계: read · write · compare */
  pack(file: DrawingFile, refs: PackFiles, job: PackJob, target: BatchTarget | null, flat?: PackJob, onProgress?: (stage: string, f: number) => void): Promise<{ data: ArrayBuffer | null; flat: ArrayBuffer | null; report: PackReport }> {
    const id = this.nextId++;
    return this.request(id, { onProgress }, { type: 'pack', id, ...file, refs, job, target, ...(flat ? { flat } : {}) }, [file.data, ...refs.files.map((f) => f.data)]);
  }

  /** 열린 도면의 모형에 든 도면들을 테두리로 찾는다(797차 — protocol.ts modelsheets). refs = 이은 외부 참조, hand = 사람이 집은 테두리 */
  modelSheets(docId: number, refs?: LinkedRefs, hand: HandFrame[] = []): Promise<ModelSheets> {
    const id = this.nextId++;
    return this.request(id, {}, { type: 'modelsheets', id, docId, ...(refs ? { refs } : {}), ...(hand.length ? { hand } : {}), ...mapsNow() });
  }
  /** 집은 테두리와 같은 틀이 놓인 다른 자리들. 찾은 뒤 도면을 고쳤으면 EngineError('stale') */
  sheetLike(docId: number, frame: HandFrame): Promise<HandFrame[]> {
    const id = this.nextId++;
    return this.request(id, {}, { type: 'sheetlike', id, docId, frame });
  }
  /** 고른 도면들에 드는 것의 수. 찾은 뒤 도면을 고쳤으면 EngineError('stale') */
  sheetParts(docId: number, picked: number[]): Promise<SheetParts> {
    const id = this.nextId++;
    return this.request(id, {}, { type: 'sheetparts', id, docId, picked });
  }
  /** 고른 도면들 가운데 n번째를 새 파일로 */
  sheetCut(docId: number, picked: number[], n: number, fit: SheetFit, target: BatchTarget): Promise<{ data: ArrayBuffer | null; report: SheetFile }> {
    const id = this.nextId++;
    return this.request(id, {}, { type: 'sheetcut', id, docId, picked, n, fit, target });
  }
  /** 고른 도면마다 배치를 더한 새 파일. fits = 도면마다의 용지와 축척 */
  sheetLayouts(docId: number, picked: number[], names: string[], fits: SheetFit[], target: BatchTarget): Promise<{ data: ArrayBuffer | null; report: SheetFile }> {
    const id = this.nextId++;
    return this.request(id, {}, { type: 'sheetlayouts', id, docId, picked, names, fits, target });
  }

  /** 글로 된 표를 종이 쪽들에 놓은 장면(edit/util/papertable.ts) */
  paper(table: PaperTable): Promise<{ scene: SceneMessage; pages: number }> {
    const id = this.nextId++;
    return this.request(id, {}, { type: 'paper', id, table });
  }

  /**
   * 도는 일을 멈춘다(674차 — 도구 쪽 「목록 비우기」·다시 처리): 워커는 메시지를 하나씩 끝까지 처리해 일 하나만 멈출 길이 없으니, 기다리는 요청이 있으면
   * 워커를 끄고 그 요청을 모두 끝낸다(부른 쪽은 이미 그 결과를 버렸다 — 끈 워커의 늦은 메시지는 onmessage가 버린다). 다음 요청이 새 워커를 띄운다.
   * 워커를 껐으면 참(워커에 넣어 둔 SHX 글꼴은 새 워커에 다시 넣어야 한다)
   */
  cancel(): boolean {
    const worker = this.worker;
    if (!worker || !this.pending.size) return false;
    worker.terminate();
    this.failAll(new EngineError('worker', STOPPED));
    this.worker = undefined;
    return true;
  }

  /**
   * 공간 장면을 그려 온다. anno: 주석 축척 표현(배치 뷰포트의 모형 장면, 없으면 공간에 맞게), fine: 한 자리만 정밀하게(출력 쪽),
   * dress: 다른 도면에 부착한 참조로 그릴 때 입힐 선종류(763차)
   */
  build(docId: number, space: string, ltFactor?: number, anno?: { annoScale?: string | null; annoAllVisible?: boolean }, fine?: FineBuild, dress?: XrefDress): Promise<SceneMessage> {
    const id = this.nextId++;
    return this.request(id, {}, { type: 'build', id, docId, space, ltFactor, annoScale: anno?.annoScale, annoAllVisible: anno?.annoAllVisible, fine, dress });
  }
}
