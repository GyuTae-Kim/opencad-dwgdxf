/// <reference lib="webworker" />
/**
 * 엔진 워커: 파일 해석과 장면 만들기를 화면과 다른 스레드에서 한다.
 * 프리즘 서비스에서는 서버 엔진이 하던 일을 브라우저 안에서 한다.
 */
import type { CadDocument } from '../core/model';
import { CadReadError } from '../core/errors';
import { readCadFile } from '../io/index';
import { type PartialScene, type PartialView, SceneBuilder, buildSpace } from '../render/build';
import { planPreview } from '../render/preview';
import { type XrefDress, dressed } from '../render/xrefdress';
import { packBoxes, transferables } from '../render/displaylist';
import { OutlineLibrary } from '../text/fonts';
import { TextEngine } from '../text/layout';
import { ShxLibrary } from '../text/shx';
import { collectTextUsage } from '../text/collect';
import type { BatchReport, DrawingFile, FineBuild, FromWorker, LinkedRefs, PackFiles, PreviewView, SaveFormat, SceneMessage, SheetFile, TitleReport, ToWorker, WriteWarning } from './protocol';
import type { PackRefs } from '../edit/batch/pack';
import type { SheetWork } from '../edit/batch/sheetwork';
import type { SheetSide, SheetSides } from '../edit/compare/diff';
import type { TitleMap } from '../edit/batch/drawntitle';
import type { Done } from '../edit/batch/check';
import type { DrawingChange, DrawingEdits, Refusal } from '../edit/batch/job';
import type { WordJob } from '../edit/batch/words';
import type { FixJob, FixLine } from '../edit/check/looks';
import { sameFormatAs } from '../io/sameformat';
import { type EditOp, EditSession, applyOps } from '../edit/session';
import type { ReviseReport } from '../edit/revise/job';
import { noteRemovedDims, withoutErasedDimBlocks } from '../edit/dim/savedrop';
import { withSavedTab } from '../io/savedtab';
import { decodeWire, unpackOps } from './editwire';
import { encodedTransfer, releaseEncoded } from './codec';
import { sendDocument } from './doctransfer';

declare const self: DedicatedWorkerGlobalScope;

let lib: OutlineLibrary | null = null;
const shx = new ShxLibrary();
let text: TextEngine = new TextEngine(null);
text.shx = shx;
const docs = new Map<number, CadDocument>();
let nextDoc = 1;

function post(msg: FromWorker, transfer: Transferable[] = []): void {
  self.postMessage(msg, transfer);
}

/** 파일이 연결된 래스터 이미지 */
let imageKeys: ReadonlySet<string> = new Set();
let pdfPages: ReadonlyMap<string, readonly [number, number]> = new Map();
/** 문서별로 숨긴 최상위 객체 */
const hiddenByDoc = new Map<number, ReadonlySet<string>>();
/**
 * 편집을 적용하지 못한 문서(80차). 메인이 replace로 다시 보낼 때까지 편집을 버리고 저장을 거절한다 —
 * 78차 결함처럼 반쯤 적용된 문서로 다시 그리거나 저장하면 화면·파일이 메인 문서와 어긋난다
 */
const outOfSync = new Set<number>();
/** 문서별로 이번 세션에 지운 치수의 *D 블록 열쇠와 치수 핸들(114·115차 — 저장할 때 아무도 쓰지 않는 블록과 지운 치수가 소유한 객체를 뺀다, edit/dim/savedrop.ts) */
const erasedDims = new Map<number, { blocks: Set<string>; dims: Set<string> }>();
/** 문서별로 모형에서 찾은 도면들(797차). 도면을 고치면 잊는다 */
const sheetWorks = new Map<number, SheetWork>();
const OUT_OF_SYNC = '도면 처리 모듈의 문서를 다시 맞추는 중입니다. 잠시 뒤 다시 저장하십시오.';

function makeScene(
  doc: CadDocument,
  space: string,
  ltFactor?: number,
  docId?: number,
  anno?: { annoScale?: string | null; annoAllVisible?: boolean },
  onProgress?: (fraction: number) => void,
  partial?: { view: PartialView; post: (part: PartialScene) => void },
  fine?: FineBuild,
  dress?: XrefDress,
): SceneMessage {
  const t0 = performance.now();
  const s = buildSpace(dress ? dressed(doc, dress) : doc, space, {
    text,
    images: imageKeys,
    pdfPages,
    ltFactor,
    hidden: docId !== undefined ? hiddenByDoc.get(docId) : undefined,
    annoScale: anno?.annoScale,
    annoAllVisible: anno?.annoAllVisible,
    onProgress,
    packBoxes: true,
    onPartial: partial?.post,
    partialView: partial?.view,
    byBlock: dress?.block,
    // 촘촘해서 성기게 그린 해치도 그 자리에서는 원래 간격으로(깊이 확대와 같다)
    ...(fine && { ...fine, hatchRegion: fine.focus }),
  });
  return packed(s, t0);
}

/** 워커에 남기지 않는 도면의 장면(견준 도면을 종이에 놓을 때 — 791차) */
function drawSpace(doc: CadDocument, space: string, hidden?: ReadonlySet<string>, tolerance?: number): SceneMessage {
  const t0 = performance.now();
  return packed(buildSpace(doc, space, { text, hidden, tolerance, packBoxes: true }), t0);
}

/** 그린 장면을 보낼 꼴로 */
function packed(s: ReturnType<typeof buildSpace>, t0: number): SceneMessage {
  // 객체 상자는 형식 배열로 만들어 옮긴다(상자 객체를 만들지 않는다 — 메인에서 engine.ts가 푼다)
  const boxes = s.list.packed ?? packBoxes(s.list.entities);
  s.list.packed = undefined;
  s.list.entities = [];
  // 이 장면을 짓다 네모로 그린 글자들
  const chars = Array.from(text.boxed, (c) => String.fromCodePoint(c));
  text.boxed.clear();
  return {
    list: s.list,
    boxes,
    styles: s.styles.specs,
    layers: s.layers,
    layerIndex: [...s.layerIndex.entries()],
    warnings: chars.length ? [...s.warnings, { code: 'font.missing', count: chars.length, chars }] : s.warnings,
    ms: performance.now() - t0,
    annotative: s.annotative ?? 0,
  };
}

/**
 * 문서를 메인으로 보낸다(장면 뒤에 — 장면이 먼저 보이게). 큰 블록의 객체는 묶음으로 부호화해 따로 보낸다(doctransfer).
 */
function postDocument(id: number, docId: number, doc: CadDocument, readMs: number): void {
  sendDocument(
    doc,
    (d, streamed, objects) => post({ type: 'document', id, docId, doc: d, readMs, streamed, objects }, objects ? encodedTransfer(objects) : []),
    (part, transfer) => post({ type: 'docpart', id, part }, transfer),
    (f) => post({ type: 'progress', id, stage: 'document', fraction: f }),
  );
}

/** 연 뒤에 새로 쓴 글자의 글꼴 조각을 받는다(784차 — 전에는 열 때 있던 글자의 조각만 받아, 한글이 없던 도면에 쓴 한글이 「?」로 그려졌다). 받지 못하면 대체 글꼴로 그린다 */
async function newFonts(doc: CadDocument): Promise<void> {
  const { needsOutline, codes, latin } = collectTextUsage(doc);
  if (!lib || !needsOutline || lib.ready(codes, latin)) return;
  await Promise.all([lib.require(codes), lib.requireLatin(latin)]).catch(() => undefined);
}

/** 장면 메시지에서 옮길 버퍼(표시 목록 + 묶은 상자) */
function sceneTransfer(scene: SceneMessage): Transferable[] {
  const t: Transferable[] = transferables(scene.list);
  if (scene.boxes) t.push(scene.boxes.bounds.buffer as ArrayBuffer, scene.boxes.ranges.buffer as ArrayBuffer, scene.boxes.glyphs.buffer as ArrayBuffer);
  return t;
}

self.onmessage = async (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  // 열기·받기가 만든 문서 — 장면·문서를 다 보내기 전에 실패하면 catch가 목록에서 지운다(368차: 메인은 그 docId를 모르거나 오류로 버려 닫지 못하고,
  // 큰 도면이면 수백 MB가 탭을 닫을 때까지 남았다). 문서를 다 보낸 뒤에는 끝 진행 알림(수·글)만 남아 던질 줄이 없다
  let made: number | undefined;
  // 고치거나 숨기거나 닫은 도면에서 찾아 둔 것은 맞지 않는다
  if ('docId' in msg && /^(?:edit|editEncoded|replace|close|hide)$/.test(msg.type)) sheetWorks.delete(msg.docId);
  try {
    switch (msg.type) {
      case 'init':
        lib = new OutlineLibrary(msg.fontBase);
        text = new TextEngine(lib);
        text.shx = shx;
        break;
      case 'images':
        imageKeys = new Set(msg.keys);
        pdfPages = new Map((msg.pdfPages ?? []).map(([k, w, h]) => [k, [w, h] as const]));
        break;
      case 'shx':
        if (msg.clear) shx.clear();
        for (const f of msg.files) shx.add(f.name, new Uint8Array(f.data));
        break;
      case 'open': {
        const t0 = performance.now();
        let bytes: Uint8Array | null = new Uint8Array(msg.data);
        // 파일 버퍼는 읽은 뒤 바로 놓아 준다(큰 파일이 장면 만드는 동안 메모리에 남지 않게)
        (msg as { data: ArrayBuffer | null }).data = null;
        const doc = readCadFile(bytes, msg.name, {
          onProgress: (f) => post({ type: 'progress', id: msg.id, stage: 'read', fraction: f }),
        });
        bytes = null;
        const readMs = performance.now() - t0;
        if (msg.edits) await editTexts(doc, msg.edits, false, msg.maps);
        const docId = nextDoc++;
        docs.set(docId, doc);
        made = docId;
        const usage = collectTextUsage(doc);
        if (usage.needsOutline && lib) {
          post({ type: 'progress', id: msg.id, stage: 'fonts', fraction: 0 });
          try {
            await Promise.all([lib.require(usage.codes), lib.requireLatin(usage.latin)]);
          } catch (e) {
            doc.warnings.push({ code: 'font.unavailable', message: '글꼴을 받지 못해 일부 문자를 대체 글꼴로 그립니다.' });
            void e;
          }
        }
        post({ type: 'progress', id: msg.id, stage: 'build', fraction: 0 });
        // 점진 빌드: 첫 화면에 보이는 객체를 먼저(도면 일부만 보일 때), 이어서 만드는 동안 조각을 보낸다
        const id = msg.id;
        // view가 없으면(비교·외부 참조처럼 화면에 바로 보이지 않는 열기) 조각을 만들지 않는다
        const v = msg.view;
        const aspect = v && v.height > 0 ? v.width / v.height : 0;
        const plan = v ? planPreview(doc, '*Model_Space', aspect > 0.1 && aspect < 10 ? aspect : undefined) : null;
        const view: PreviewView | null = plan ? { rect: plan.rect, margin: plan.margin } : null;
        // 조각 원점은 첫 화면 가운데, 화면 밖(넉넉히)과 너무 작은 것은 조각에서 뺀다(미리 보기는 움직이지 않는다)
        let pv: PartialView = { origin: [0, 0] };
        if (plan && v) {
          const [x0, y0, x1, y1] = plan.visible;
          const w = x1 - x0;
          const h = y1 - y0;
          pv = { origin: [(x0 + x1) / 2, (y0 + y1) / 2], rect: [x0 - w * 0.5, y0 - h * 0.5, x1 + w * 0.5, y1 + h * 0.5], pxPerUnit: w > 0 ? v.width / w : 0 };
        }
        const postPartial = (part: PartialScene) => post({ type: 'partial', id, part, view }, transferables(part.list));
        if (plan?.only) {
          try {
            postPartial(new SceneBuilder(doc, { text, images: imageKeys, pdfPages }).buildPreview('*Model_Space', plan.only, pv));
          } catch {
            /* 미리 보기는 건너뛴다 */
          }
        }
        const scene = makeScene(doc, '*Model_Space', undefined, undefined, undefined, (f) => post({ type: 'progress', id, stage: 'build', fraction: f }), v ? { view: pv, post: postPartial } : undefined);
        post({ type: 'scene', id: msg.id, docId, space: '*Model_Space', scene }, sceneTransfer(scene));
        postDocument(msg.id, docId, doc, readMs);
        break;
      }
      case 'edit':
      case 'editEncoded': {
        const doc = docs.get(msg.docId);
        if (!doc || outOfSync.has(msg.docId)) break;
        try {
          const wire = msg.type === 'edit' ? msg.ops : decodeWire(msg.enc);
          // 다 푼 묶음의 버퍼를 바로 놓아 준다(97차 — 메인의 DocAssembler와 같다. 바꾼 객체의 형식 배열은 제 버퍼로 복사돼 있다).
          // 그대로 두면 큰 편집(연관 도면 MOVE 약 23MiB)마다 다음 큰 GC까지 바깥 메모리로 남아 GC를 앞당긴다
          if (msg.type === 'editEncoded') releaseEncoded(msg.enc);
          const ops = unpackOps(wire);
          let erased = erasedDims.get(msg.docId);
          if (!erased) erasedDims.set(msg.docId, (erased = { blocks: new Set(), dims: new Set() }));
          noteRemovedDims(doc, ops, erased.blocks, erased.dims);
          applyOps(doc, ops);
        } catch (e) {
          // 반쯤 적용된 문서로 장면을 그리거나 저장하지 않게, 메인이 문서를 다시 보낼 때까지 이 문서의 편집·저장을 받지 않는다
          outOfSync.add(msg.docId);
          post({ type: 'editFailed', docId: msg.docId, message: e instanceof Error ? e.message : String(e) });
        }
        break;
      }
      case 'replace':
        if (docs.has(msg.docId)) docs.set(msg.docId, msg.doc);
        outOfSync.delete(msg.docId);
        erasedDims.delete(msg.docId);
        break;
      case 'close':
        docs.delete(msg.docId);
        hiddenByDoc.delete(msg.docId);
        outOfSync.delete(msg.docId);
        erasedDims.delete(msg.docId);
        break;
      case 'hide':
        if (msg.handles.length) hiddenByDoc.set(msg.docId, new Set(msg.handles));
        else hiddenByDoc.delete(msg.docId);
        break;
      case 'adopt': {
        const doc = msg.doc;
        const docId = nextDoc++;
        docs.set(docId, doc);
        made = docId;
        const usage = collectTextUsage(doc);
        if (usage.needsOutline && lib) {
          try {
            await Promise.all([lib.require(usage.codes), lib.requireLatin(usage.latin)]);
          } catch {
            /* 대체 글꼴로 그린다 */
          }
        }
        const scene = makeScene(doc, '*Model_Space');
        post({ type: 'scene', id: msg.id, docId, space: '*Model_Space', scene }, sceneTransfer(scene));
        postDocument(msg.id, docId, doc, 0);
        break;
      }
      case 'save': {
        const doc = docs.get(msg.docId);
        if (!doc) throw new Error('문서가 없습니다');
        if (outOfSync.has(msg.docId)) {
          post({ type: 'error', id: msg.id, code: 'out_of_sync', message: OUT_OF_SYNC });
          break;
        }
        const t0 = performance.now();
        const erased = erasedDims.get(msg.docId);
        const out = erased ? withoutErasedDimBlocks(doc, erased.blocks, erased.dims) : doc;
        const r = await writeFile(msg.tab ? withSavedTab(out, msg.tab) : out, msg.format, msg.version, msg.binary);
        post({ type: 'saved', id: msg.id, data: r.data, warnings: r.warnings, ms: performance.now() - t0 }, [r.data]);
        break;
      }
      case 'convert': {
        // 열기(open)와 같은 읽기, 저장(save)과 같은 쓰기 — 장면·문서 보내기 없이. 문서는 이 갈래 안에서만 쥔다(docs 목록에 넣지 않는다)
        const t0 = performance.now();
        let bytes: Uint8Array | null = new Uint8Array(msg.data);
        (msg as { data: ArrayBuffer | null }).data = null;
        const doc = readCadFile(bytes, msg.name, {
          onProgress: (f) => post({ type: 'progress', id: msg.id, stage: 'read', fraction: f }),
        });
        bytes = null;
        await columnFonts(doc, msg.version);
        post({ type: 'progress', id: msg.id, stage: 'write', fraction: 0 });
        let r: { data: ArrayBuffer; warnings: WriteWarning[] };
        try {
          r = await writeFile(doc, msg.format, msg.version, msg.binary);
        } catch (e) {
          // 읽기는 됐고 쓰기에서 멈춤: 읽기 오류(파일 문제)와 다른 안내를 보이게 코드를 나눈다(메모리 실패는 메인이 'memory'로 — app/engine.ts)
          post({ type: 'error', id: msg.id, code: 'write', message: e instanceof Error ? e.message : String(e) });
          break;
        }
        const source = { format: doc.format === 'dxf' ? 'dxf' : 'dwg', version: doc.version, binary: !!doc.binary } as const;
        post({ type: 'converted', id: msg.id, data: r.data, warnings: r.warnings, ms: performance.now() - t0, source }, [r.data]);
        break;
      }
      case 'batch': {
        const bytes = new Uint8Array(msg.data);
        (msg as { data: ArrayBuffer | null }).data = null;
        const { id } = msg;
        const doc = readCadFile(bytes, msg.name, { onProgress: (f) => post({ type: 'progress', id, stage: 'read', fraction: f }) });
        const source = sourceOf(doc);
        const read = plainWarnings(doc.warnings);
        const sure = msg.sure ? await sureOf(doc) : null;
        const fix = msg.edits?.fix && !sure?.refused ? await fixChecked(doc, msg.edits) : null;
        const said = msg.edits?.words && !sure?.refused ? await sayWords(doc, msg.edits.words) : null;
        const changes = fix ? fix.changes : said ? said.changes : msg.edits ? await editTexts(doc, msg.edits, !msg.target, msg.maps) : [];
        const xrefs = [...doc.blocks.values()].filter((b) => b.flags & 4).map((b) => b.name);
        const report = (wrote: BatchReport['wrote'], warnings: WriteWarning[], refused?: Refusal): BatchReport => ({ source, wrote, changes, xrefs, read, warnings, ...(refused ? { refused } : {}), ...(fix ? { fixed: fix.lines } : {}), ...(said ? { words: said.lines } : {}) });
        if (!msg.target || sure?.refused || (msg.target === 'same' && !changes.some((c) => !c.why) && !(fix && !fix.idle) && !said?.did.adds.length)) {
          post({ type: 'batched', id, data: null, report: report(null, [], sure?.refused) });
          break;
        }
        const to = msg.target === 'same' ? sameFormatAs(source)! : msg.target;
        await columnFonts(doc, to.version);
        post({ type: 'progress', id, stage: 'write', fraction: 0 });
        try {
          const r = await writeFile(doc, to.format, to.version, to.binary);
          const refused = sure && (await sure.check(bytes, r, msg.name, changes, id, fix ?? (said ? { words: said.did } : undefined)));
          if (refused) post({ type: 'batched', id, data: null, report: report(null, r.warnings, refused) });
          else post({ type: 'batched', id, data: r.data, report: report(to, r.warnings) }, [r.data]);
        } catch (e) {
          post({ type: 'error', id, code: 'write', message: e instanceof Error ? e.message : String(e) });
        }
        break;
      }
      case 'titles': {
        const { id } = msg;
        const doc = readCadFile(new Uint8Array(msg.data), msg.name, { onProgress: (f) => post({ type: 'progress', id, stage: 'read', fraction: f }) });
        const { readTitles } = await import('../edit/batch/titles');
        const { readDrawn } = await import('../edit/batch/drawntitle');
        const { refused } = await sureOf(doc);
        const { behind, boundView, titlesThrough } = await import('../edit/batch/through');
        const report = (): TitleReport => {
          const own = readTitles(doc, msg.maps, true);
          const more = msg.refs ? { rows: titlesThrough(doc, boundView(doc, readRefs(msg.refs)), own.rows, msg.maps) } : behind(doc, own.rows);
          return { source: sourceOf(doc), ...own, ...more, ...(refused ? { refused } : {}) };
        };
        post({ type: 'titled', id, titles: msg.view === undefined ? report() : readDrawn(doc, msg.maps, true).view(msg.view) });
        break;
      }
      case 'diff': {
        const { id, before, after, props, hatch, sheet } = msg;
        if (sameBytes(before.data, after.data)) {
          post({ type: 'diffed', id, diff: { same: true, spaces: [], added: [], removed: [], unseen: false, hidden: 0, units: null } });
          break;
        }
        const old = readSide(id, 'before', before);
        const now = readSide(id, 'after', after);
        post({ type: 'progress', id, stage: 'compare', fraction: 0 });
        const { settingsFrom, compareVar, normalizeStored } = await import('../edit/compare/settings');
        const { docVar } = await import('../app/docvars');
        // 비교 설정은 하나씩 열어 견줄 때와 같다: 뒤 도면의 도면 변수, 특성만 이 브라우저의 것. 해치는 고르면 모든 도면에서 본다(796차)
        const s = settingsFrom((name) => normalizeStored(compareVar(name)!, (hatch && name === 'COMPAREHATCH' ? '1' : docVar(now, name)) ?? (name === 'COMPAREPROPS' ? String(props) : null)));
        if (!sheet) {
          const { diffDrawings } = await import('../edit/compare/diff');
          const diff = await diffDrawings(old, now, s, await sidesOf(old, now, before.refs, after.refs));
          // 틀이 참조에 있으면 도면이 여럿인지 모른다: 참조를 넣었으면 앱이 그것까지 주고 다시 묻는다
          const { framesBehind } = await import('../edit/batch/through');
          const behind = before.refs || after.refs ? null : { before: framesBehind(old), after: framesBehind(now) };
          post({ type: 'diffed', id, diff: { ...diff, ...(behind && (behind.before.veiled || behind.after.veiled) ? { behind } : {}) } });
          break;
        }
        const { diffSheets } = await import('../edit/compare/diffsheet');
        for (const doc of [old, now]) await drawingFonts(doc, '0123456789');
        const sheets = await diffSheets(old, now, { ...s, ...sheet }, drawSpace, await sidesOf(old, now, before.refs, after.refs));
        post({ type: 'sheets', id, sheets }, sheets.flatMap((x) => x.layers.flatMap((l) => sceneTransfer(l.scene))));
        break;
      }
      case 'revise': {
        const { id, before, after, job, dry, see, names, maps } = msg;
        const none = { clouds: [], skipped: {}, unseen: 0, whole: false, tables: [], behind: false, titles: [], past: { clouds: 0, tags: 0, held: 0 }, units: null };
        // 다시 읽어 견줄 바이트를 남긴다
        const bytes = new Uint8Array(after.data.slice(0));
        const same = sameBytes(before.data, after.data);
        const old = readSide(id, 'before', before);
        const now = readSide(id, 'after', after);
        const source = sourceOf(now);
        const sure = await sureOf(now);
        const report = (more: Partial<ReviseReport>): ReviseReport => ({ source, wrote: null, warnings: [], same, ...none, ...more });
        if (same || sure.refused) {
          post({ type: 'revised', id, data: null, report: report(sure.refused ? { refused: sure.refused } : {}) });
          break;
        }
        post({ type: 'progress', id, stage: 'compare', fraction: 0 });
        const { revise } = await import('../edit/revise/revise');
        const { findSheets } = await import('../edit/batch/modelsheets');
        const { docVar } = await import('../app/docvars');
        await drawingFonts(now, job.no + job.text + job.by + job.date);
        const { boundView, refsOf } = await import('../edit/batch/through');
        const views = before.refs || after.refs ? { before: before.refs ? boundView(old, readRefs(before.refs)) : old, after: after.refs ? boundView(now, readRefs(after.refs)) : now } : null;
        const sides = await sidesOf(old, now, before.refs, after.refs);
        const session = new EditSession(now, () => {});
        const ops: EditOp[] = [];
        const commit = session.commit.bind(session);
        session.commit = (tx) => {
          for (const op of tx.ops) ops.push(op);
          return commit(tx);
        };
        const tolerance = Number(docVar(now, 'COMPARETOLERANCE') ?? 6);
        const links = views ? null : { before: refsOf(old), after: refsOf(now) };
        const { changes, ...own } = await revise(old, now, job, { text, tolerance: Number.isFinite(tolerance) ? tolerance : 6, sides, sheets: findSheets(views?.after ?? now, maps).sheets, views, ...(maps ? { maps } : {}), word: (ko) => names[ko] ?? ko }, session);
        const done = { ...own, ...(links && (links.before.length || links.after.length) ? { links } : {}) };
        const to = sameFormatAs(source)!;
        if (dry || !ops.length) {
          // 구름은 화면이 얹는다: 참조를 풀어 놓은 사본에는 들지 않는다
          const pictures = see ? (await import('../edit/revise/picture')).picturesOf(views?.after ?? now, done.clouds.map((c) => c.place), drawSpace) : null;
          post({ type: 'revised', id, data: null, report: report({ ...done, ...(pictures ? { pictures } : {}) }) }, pictures ? [...new Set(pictures.flatMap((p) => p.parts.map((x) => x.lines.buffer as ArrayBuffer)))] : []);
          break;
        }
        await columnFonts(now, to.version);
        post({ type: 'progress', id, stage: 'write', fraction: 0 });
        try {
          const r = await writeFile(now, to.format, to.version, to.binary);
          const refused = await sure.check(bytes, r, after.name, changes, id, { ops });
          if (refused) post({ type: 'revised', id, data: null, report: report({ ...done, warnings: r.warnings, refused }) });
          else post({ type: 'revised', id, data: r.data, report: report({ ...done, wrote: to, warnings: r.warnings }) }, [r.data]);
        } catch (e) {
          post({ type: 'error', id, code: 'write', message: e instanceof Error ? e.message : String(e) });
        }
        break;
      }
      case 'check': {
        const { id, marks, sheet } = msg;
        const doc = readCadFile(new Uint8Array(msg.data), msg.name, { onProgress: (f) => post({ type: 'progress', id, stage: 'read', fraction: f }) });
        if (marks && sheet) {
          const { checkSheets } = await import('../edit/check/sheet');
          await drawingFonts(doc, '0123456789~ ');
          const sheets = checkSheets(doc, marks, sheet, drawSpace);
          post({ type: 'marked', id, sheets }, sheets.flatMap((x) => x.layers.flatMap((l) => sceneTransfer(l.scene))));
          break;
        }
        const { needsFonts, readFacts } = await import('../edit/check/facts');
        if (needsFonts(doc)) await drawingFonts(doc);
        const { refused } = await sureOf(doc);
        post({ type: 'checked', id, facts: { ...readFacts(doc, drawSpace, msg.maps), source: sourceOf(doc), ...(refused ? { refused } : {}) } });
        break;
      }
      case 'words': {
        const { id } = msg;
        const doc = readCadFile(new Uint8Array(msg.data), msg.name, { onProgress: (f) => post({ type: 'progress', id, stage: 'read', fraction: f }) });
        const { readWords } = await import('../edit/batch/wordput');
        const { refused } = await sureOf(doc);
        post({ type: 'worded', id, words: { ...readWords(doc), source: sourceOf(doc), ...(refused ? { refused } : {}) } });
        break;
      }
      case 'takeoff': {
        const { id } = msg;
        const doc = readCadFile(new Uint8Array(msg.data), msg.name, { onProgress: (f) => post({ type: 'progress', id, stage: 'read', fraction: f }) });
        const { readTakeoff } = await import('../edit/takeoff');
        post({ type: 'tallied', id, facts: await readTakeoff(doc, msg.maps) });
        break;
      }
      case 'needs': {
        const { id } = msg;
        const doc = readCadFile(new Uint8Array(msg.data), msg.name, { onProgress: (f) => post({ type: 'progress', id, stage: 'read', fraction: f }) });
        const { readNeeds } = await import('../edit/batch/pack');
        const { lostReading } = await import('../edit/batch/titles');
        const lost = lostReading(doc);
        post({ type: 'needed', id, needs: readNeeds(doc, sourceOf(doc), lost.length ? { why: 'lost', lost: plainWarnings(lost) } : undefined, msg.maps) });
        break;
      }
      case 'pack': {
        const { id, name, refs, job, target, flat } = msg;
        const { hasColumns, packDrawing } = await import('../edit/batch/pack');
        const at = (stage: 'read' | 'write' | 'compare', fraction: number): void => post({ type: 'progress', id, stage, fraction });
        const bytes = new Uint8Array(msg.data);
        (msg as { data: ArrayBuffer | null }).data = null;
        const files = readRefs(refs);
        const read = (): CadDocument => readCadFile(bytes, name, { onProgress: (f) => at('read', f) });
        const doc = read();
        const source = sourceOf(doc);
        const to = target === 'same' ? sameFormatAs(source)! : target;
        let done = { bound: [] as string[], skipped: 0, nested: 0, purged: {} };
        let made: { data: ArrayBuffer; warnings: WriteWarning[] } | null = null;
        let refused: Refusal | undefined;
        try {
          if (to) {
            done = packDrawing(doc, files, job);
            await columnFonts(doc, to.version);
            at('write', 0);
            made = await writeFile(doc, to.format, to.version, to.binary);
            const { saveLosses } = await import('../app/saveloss');
            const { checkPacked } = await import('../edit/batch/packcheck');
            at('compare', 0);
            // 빠지는 것이 있어도 낸다: 낮은 판을 고른 것이고, 무엇이 빠지는지 목록에 적는다. 말하지 않은 것이 달라졌으면 내지 않는다
            const r = await checkPacked(read(), files, readCadFile(new Uint8Array(made.data), `a.${to.format}`), job, made.warnings, done.purged);
            if (r.extra.length || r.other) refused = { why: 'differs', ...r };
            else if (target === 'same' && saveLosses(made.warnings).some((l) => !l.converted)) refused = { why: 'loss' };
          }
          let picture: ArrayBuffer | null = null;
          if (flat && !refused) {
            const all = read();
            packDrawing(all, files, flat);
            picture = (await writeFile(all, 'dwg', 'AC1032')).data;
          }
          const columns = to && to.version !== 'AC1032' ? [...doc.blocks.values()].reduce((n, b) => n + b.entities.filter(hasColumns).length, 0) : 0;
          const report = { ...done, columns, source, wrote: refused ? null : to, warnings: made?.warnings ?? [], ...(refused ? { refused } : {}) };
          const data = refused ? null : (made?.data ?? null);
          post({ type: 'packed', id, data, flat: picture, report }, [data, picture].filter((x) => x !== null));
        } catch (e) {
          post({ type: 'error', id, code: 'write', message: e instanceof Error ? e.message : String(e) });
        }
        break;
      }
      case 'paper': {
        const { layPaper, paperWords } = await import('../edit/util/papertable');
        await drawingFonts(paperWords(msg.table));
        const { doc, pages } = layPaper(msg.table, text);
        const scene = drawSpace(doc, '*Model_Space');
        post({ type: 'paper', id: msg.id, scene, pages }, sceneTransfer(scene));
        break;
      }
      case 'modelsheets': {
        const doc = docs.get(msg.docId);
        if (!doc) throw new Error('문서가 없습니다');
        await newFonts(doc);
        const { SheetWork } = await import('../edit/batch/sheetwork');
        const work = new SheetWork(doc, text, (d, tolerance) => drawSpace(d, '*MODEL_SPACE', undefined, tolerance), linked(msg.refs), msg.maps, msg.hand);
        // 찾는 사이 고쳤으면 두지 않는다(워커는 한 번에 하나씩 하지만 글꼴을 기다리는 동안 다른 것이 들어온다)
        if (docs.get(msg.docId) === doc) sheetWorks.set(msg.docId, work);
        post({ type: 'modelsheets', id: msg.id, found: work.found });
        break;
      }
      case 'sheetlike': {
        const work = sheetWorks.get(msg.docId);
        if (work) post({ type: 'sheetlike', id: msg.id, frames: work.like(msg.frame) });
        else post({ type: 'error', id: msg.id, code: 'stale', message: '' });
        break;
      }
      case 'sheetparts': {
        const { id, docId, picked } = msg;
        const work = sheetWorks.get(docId);
        if (!work) {
          post({ type: 'error', id, code: 'stale', message: '' });
          break;
        }
        const p = work.pieces(picked.map((i) => work.found.sheets[i]!));
        post({ type: 'sheetparts', id, parts: { sheets: p.own.map((o, i) => ({ n: o.size, over: p.over[i]!, shared: p.shared[i]! })), outside: p.outside.length, blind: p.blind.length } });
        break;
      }
      case 'sheetcut':
      case 'sheetlayouts': {
        const { id, docId, picked, target } = msg;
        const [doc, work] = [docs.get(docId), sheetWorks.get(docId)];
        if (!doc || !work) {
          post({ type: 'error', id, code: 'stale', message: '' });
          break;
        }
        const sheets = picked.map((i) => work.found.sheets[i]!);
        const source = sourceOf(doc);
        const to = target === 'same' ? (sameFormatAs(doc) ?? { format: 'dwg' as const, version: 'AC1032' }) : target;
        try {
          let out: { data: ArrayBuffer; warnings: WriteWarning[] };
          let report: SheetFile;
          const write = async (d: CadDocument) => {
            await columnFonts(d, to.version);
            return writeFile(d, to.format, to.version, to.binary);
          };
          const read = (data: ArrayBuffer): CadDocument => readCadFile(new Uint8Array(data), `a.${to.format}`);
          const { fitted } = await import('../edit/batch/sheetpaper');
          if (msg.type === 'sheetcut') {
            const cut = work.cut(sheets, msg.n, fitted(sheets[msg.n]!, msg.fit));
            out = await write(cut.doc);
            const r = await work.check(cut, read(out.data), out.warnings, sheets[msg.n]!);
            report = { source, wrote: to, warnings: out.warnings, skipped: cut.skipped, setup: r.setup, ...(r.extra.length || r.other || r.picture ? { refused: { why: 'differs', ...r } } : {}) };
          } else {
            const { addSheetLayouts, checkLayouts } = await import('../edit/batch/sheetcut');
            const all = structuredClone(doc);
            const placed = sheets.map((s, i) => fitted(s, msg.fits[i]!));
            const { names, dashes } = addSheetLayouts(all, placed, msg.names);
            out = await write(all);
            const r = await checkLayouts(doc, read(out.data), placed, names, out.warnings);
            report = { source, wrote: to, warnings: out.warnings, skipped: 0, names, dashes, ...(r.extra.length || r.other ? { refused: { why: 'differs', ...r } } : {}) };
          }
          if (report.refused) post({ type: 'sheetcut', id, data: null, report: { ...report, wrote: null } });
          else post({ type: 'sheetcut', id, data: out.data, report }, [out.data]);
        } catch (e) {
          post({ type: 'error', id, code: 'write', message: e instanceof Error ? e.message : String(e) });
        }
        break;
      }
      case 'build': {
        if (docs.has(msg.docId)) await newFonts(docs.get(msg.docId)!);
        const doc = docs.get(msg.docId);
        if (!doc) throw new Error('문서가 없습니다');
        const scene = makeScene(doc, msg.space, msg.ltFactor, msg.docId, { annoScale: msg.annoScale, annoAllVisible: msg.annoAllVisible }, undefined, undefined, msg.fine, msg.dress);
        post({ type: 'scene', id: msg.id, docId: msg.docId, space: msg.space, scene }, sceneTransfer(scene));
        break;
      }
    }
  } catch (e) {
    if (made !== undefined) docs.delete(made);
    const id = 'id' in msg ? msg.id : 0;
    if (e instanceof CadReadError) post({ type: 'error', id, code: e.code, message: e.message });
    else post({ type: 'error', id, code: 'internal', message: e instanceof Error ? e.message : String(e) });
  }
};

/**
 * 메인이 보낸 메시지를 풀지 못하면(messageerror) onmessage가 불리지 않아 그 요청이 응답 없이 남는다(367차) —
 * 어느 요청인지 모르니 id 0 오류로 알린다(메인이 기다리던 것을 모두 끝낸다 — app/engine.ts)
 */
self.onmessageerror = () => post({ type: 'error', id: 0, code: 'worker', message: 'messageerror' });

/**
 * 문서를 DXF·DWG로 쓴다(저장·변환 공용). 여러 단 MTEXT를 R2018 전 단 객체로 나눌 때 화면과 같은 글꼴로 줄을 잰다.
 * 바이트는 옮길 수 있는 제 버퍼로, 경고는 복제할 수 있는 꼴로 돌려준다
 */
async function writeFile(doc: CadDocument, format: SaveFormat, version: string, binary?: boolean): Promise<{ data: ArrayBuffer; warnings: WriteWarning[] }> {
  let r: { data: Uint8Array; warnings: { code: string; message: string; count?: number; detail?: unknown }[] };
  if (format === 'dwg') {
    const { writeDwg } = await import('../io/dwg/index');
    r = writeDwg(doc, { version: version as never, text });
  } else {
    const { writeDxf } = await import('../io/dxf/writer');
    r = writeDxf(doc, { version: version as never, binary, text });
  }
  const data = r.data.buffer.slice(r.data.byteOffset, r.data.byteOffset + r.data.byteLength) as ArrayBuffer;
  return { data, warnings: plainWarnings(r.warnings) };
}

/** 두 도면의 모형에 도면이 여럿이면 테두리마다 드는 것(797차). 한 장뿐이거나 번호를 읽지 못한 것이 반이 넘으면 모형을 통째로 견준다 */
async function sidesOf(old: CadDocument, now: CadDocument, ...refs: (PackFiles | undefined)[]): Promise<SheetSides | null> {
  const { SheetWork } = await import('../edit/batch/sheetwork');
  const find = (doc: CadDocument, own?: PackFiles) => {
    const work = new SheetWork(doc, text, (d, tolerance) => drawSpace(d, '*MODEL_SPACE', undefined, tolerance), own ? readRefs(own) : null);
    const list = work.found.sheets.filter((s) => s.sure);
    return list.length && list.filter((s) => s.number).length * 2 >= list.length ? { work, list } : null;
  };
  const after = find(now, refs[1]);
  const before = after && find(old, refs[0]);
  // 드는 것을 가리려면 모형을 그려야 한다: 도면이 여럿일 때만
  if (!before || !after || Math.max(before.list.length, after.list.length) < 2) return null;
  const side = ({ work, list }: NonNullable<ReturnType<typeof find>>): SheetSide => {
    const { own, outside } = work.pieces(list);
    return { list: list.map(({ number, name, corners }, i) => ({ number, name, corners, keep: own[i]! })), rest: new Set(outside) };
  };
  return { before: side(before), after: side(after) };
}

/** 함께 보낸 참조 도면들을 읽는다 */
const readRefs = (refs: PackFiles): PackRefs => ({ docs: refs.files.map((f) => readCadFile(new Uint8Array(f.data), f.name)), links: refs.links });

/** 이은 외부 참조의 문서들. 닫힌 것이 있으면 그것만 빼고 */
function linked(refs?: LinkedRefs) {
  if (!refs?.links.length) return null;
  const list = refs.docs.map((d) => docs.get(d));
  // 없는 문서의 자리는 빈 채로 둔다: 차례가 번호다
  return { docs: list as CadDocument[], links: refs.links.filter((l) => !!list[l.ref - 1] && (!l.host || !!list[l.host - 1])) };
}

const sourceOf = (doc: CadDocument) => ({ format: doc.format === 'dxf' ? 'dxf' : 'dwg', version: doc.version, binary: !!doc.binary }) as const;

/** 고친 것 말고는 처음 파일과 같게 낼 수 있는지(792차). 읽은 것만으로 알 수 있는 까닭과, 쓴 파일을 다시 읽어 보는 셈 */
async function sureOf(doc: CadDocument): Promise<{ refused?: Refusal; check: (first: Uint8Array, wrote: { data: ArrayBuffer; warnings: WriteWarning[] }, name: string, changes: readonly DrawingChange[], id: number, fixed?: Done) => Promise<Refusal | null> }> {
  const { lostReading, samePlace } = await import('../edit/batch/titles');
  const lost = lostReading(doc);
  return {
    ...(lost.length ? { refused: { why: 'lost', lost: plainWarnings(lost) } } : samePlace(doc) ? {} : { refused: { why: 'version' } }),
    async check(first, wrote, name, changes, id, fixed) {
      const { saveLosses } = await import('../app/saveloss');
      // 모양을 바꿔 쓴 것(R2000의 표를 그림 블록으로)은 처음 파일에서도 그랬을 수 있어, 아래에서 다시 읽어 가린다
      if (saveLosses(wrote.warnings).some((l) => !l.converted)) return { why: 'loss' };
      const { checkEdited } = await import('../edit/batch/check');
      const at = (fraction: number): void => post({ type: 'progress', id, stage: 'compare', fraction });
      const [before, after] = [readCadFile(first, name, { onProgress: (f) => at(f / 2) }), readCadFile(new Uint8Array(wrote.data), name, { onProgress: (f) => at(0.5 + f / 2) })];
      const r = await checkEdited(before, after, changes, fixed);
      return r.extra.length || r.other || r.missed.length ? { why: 'differs', ...r } : null;
    },
  };
}

const plainWarnings = (list: readonly { code: string; message: string; count?: number; detail?: unknown }[]): WriteWarning[] => list.map((w) => ({ code: w.code, message: w.message, count: w.count, detail: plainDetail(w.detail) }));

function sameBytes(a: ArrayBuffer, b: ArrayBuffer): boolean {
  if (a.byteLength !== b.byteLength) return false;
  const [x, y] = [new Uint8Array(a), new Uint8Array(b)];
  return x.every((v, i) => v === y[i]);
}

/** 견줄 도면 하나를 읽는다. 읽지 못하면 앞서 보낸 단계가 어느 쪽인지 말한다 */
function readSide(id: number, stage: 'before' | 'after', file: DrawingFile): CadDocument {
  const at = (fraction: number): void => post({ type: 'progress', id, stage, fraction });
  at(0);
  const bytes = new Uint8Array(file.data);
  (file as { data: ArrayBuffer | null }).data = null;
  return readCadFile(bytes, file.name, { onProgress: at });
}

/** 도면에 쓴 글자(와 새로 쓸 글자)의 글꼴을 받는다. 받지 못하면 대체 글꼴로 잰다(열기와 같다) */
async function drawingFonts(doc: CadDocument, more = ''): Promise<void> {
  if (!lib) return;
  const usage = collectTextUsage(doc);
  if (!usage.needsOutline && !/[^\u0000-\u00ff]/.test(more)) return;
  for (const c of more) usage.codes.add(c.codePointAt(0)!);
  await Promise.all([lib.require(usage.codes), lib.requireLatin(usage.latin)]).catch(() => undefined);
}

/** 여러 단 MTEXT를 R2018 전 단 객체로 나누거나 문자 틀을 폴리선으로 쓸 때만 글꼴로 줄을 잰다 — 편집기(열 때 도면 글꼴을 받음)에서 같은 도면을 저장한 것과 같은 파일이 나오게 */
async function columnFonts(doc: CadDocument, version: string): Promise<void> {
  if (version !== 'AC1032' && measuresText(doc)) await drawingFonts(doc);
}

/** 문서의 글을 규칙대로 바꾼다(790차). 표의 행 높이를 글꼴로 재므로 표의 글을 바꾸면 글꼴을 먼저 받는다 */
async function editTexts(doc: CadDocument, own: DrawingEdits, dry = false, maps?: readonly TitleMap[]): Promise<DrawingChange[]> {
  const { editDrawing, newLetters } = await import('../edit/batch/apply');
  // 속성 값 바꾸기의 태그는 글로 적은 표제란의 칸 이름도 가리킨다(796차)
  const edits = own.attribs.length ? (await import('../edit/batch/drawntitle')).withDrawn(doc, own, maps) : own;
  if (!dry && (edits.kinds.includes('table') || edits.cells?.some((c) => c.at.includes(',')))) await drawingFonts(doc, newLetters(edits));
  return editDrawing(doc, edits, text, dry);
}

/** 옮긴 글을 넣는다(800차). 넘치는지 재므로 글꼴을 먼저 받는다 */
async function sayWords(doc: CadDocument, job: WordJob): Promise<ReturnType<typeof import('../edit/batch/wordput').putWords>> {
  await drawingFonts(doc, [...job.pairs, ...(job.spots ?? [])].map(([, to]) => to).join(''));
  return (await import('../edit/batch/wordput')).putWords(doc, new EditSession(doc, () => {}), job, text);
}

/** 점검에서 고른 것을 고친다(799차). 치수의 글은 글 바꾸기로, 나머지는 그 뒤에 */
async function fixChecked(doc: CadDocument, edits: DrawingEdits): Promise<{ changes: DrawingChange[]; lines: FixLine[]; did: FixJob; locked: boolean; idle: boolean }> {
  const { fixChecks } = await import('../edit/check/fix');
  const { idleJob } = await import('../edit/check/looks');
  const { cells } = edits.fix!;
  // 표의 줄 높이를 다시 잰다
  if (cells.some((c) => c.at.includes(','))) await drawingFonts(doc, cells.map((c) => c.value).join(''));
  const { changes, lines, did } = fixChecks(doc, new EditSession(doc, () => {}), edits.fix!, text, { locked: edits.locked });
  return { changes, lines, did, locked: edits.locked, idle: idleJob(did) };
}

/** 단 정보나 문자 틀이 든 MTEXT(R2018 꼴 — R2018 전으로 쓰면 단 객체로 나누고 틀을 폴리선으로 쓴다, io/mtextcols.ts·mtextframe.ts)가 있는지 */
function measuresText(doc: CadDocument): boolean {
  for (const b of doc.blocks.values()) for (const e of b.entities) if (e.type === 'MTEXT' && (e.columns || e.backgroundFlags & 16)) return true;
  return false;
}

/** 경고 세부(종류 목록·개수)를 구조화 복제할 수 있는 값으로(저장 전 확인창이 빠지는 종류를 보인다) */
function plainDetail(d: unknown): Record<string, unknown> | undefined {
  if (!d || typeof d !== 'object') return undefined;
  try {
    return JSON.parse(JSON.stringify(d)) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}
