/**
 * 외부 참조 창(EXTERNALREFERENCES·XR): 도면이 쓰는 래스터 이미지·외부 참조(DWG)·PDF 참고와 그 상태.
 * 브라우저는 도면에 적힌 경로를 열 수 없으므로, 사용자가 고른 폴더·파일에서 같은 이름의 파일을 찾아 연결한다.
 * 파일은 서버로 보내지 않는다.
 */
import type { BlockDef, CadDocument, ImageDefObject, UnderlayDefObject } from '../core/model';
import { pushAll } from '../core/arrays';
import { MODEL_SPACE, tableKey } from '../core/model';
import { modelLtFactor } from '../edit/annoscale/vars';
import { type DisplayList, type EntityBox, GLYPH_STRIDE, SEG_STRIDE, TRI_STRIDE, type XrefDraw, clipShape } from '../render/displaylist';
import { ENDLESS, type Rect, cutEndless, endlessIn, endlessOf, moveEndless } from './endless';
import { boxesNear } from './neargeom';
import { type XrefPart, type XrefPicks, expandDisplayList } from './pick';
import type { OverlayGeom } from './view';
import { insertToWorld } from '../edit/xclip';
import { pointInPolygon } from '../edit/geom/selpoly';
import { keyhole, keyholeInner } from '../edit/geom/keyhole';
import { pdfKeyHidden, pdfPageNumber, pdfUnderlayKey, spaceTolerance } from '../render/build';
import type { BlockProps, LayerState } from '../render/styles';
import { type XrefDress, patternOf } from '../render/xrefdress';
import { dependentRecordOps } from '../edit/blkcmds/xref';
import { type EditOp, applyOps } from '../edit/session';
import { SpaceScene, affineStretch, clipFrame, layoutViewports, mapPoints, sourceRect, viewportXf } from './scene';
import { ltFactor } from './psltscale';
import { type Dressed, type LtRef, dressOf, dropXrefLt, reuploadXrefLt, setXrefLtHost, xrefAtLt, xrefLtGen, xrefLtReady } from './xreflt';
import type { App } from './app';
import type { DocState } from './docstate';
import { type MenuItem, dialog, h, showMenu, toast } from './ui/dom';
import { errText, ft } from './filetext';
import { failureLine, isChunkFailure } from './openerror';

export interface RefItem {
  kind: 'image' | 'xref' | 'pdf';
  name: string;
  /** 도면에 적힌 경로 */
  path: string;
  /** 연결에 쓰는 열쇠(파일 이름 소문자) */
  key: string;
  found: boolean;
  /** 이은 참조 도면이 쓰는 것 */
  nested?: boolean;
}

const baseKey = (p: string) => p.replace(/^.*[\\/]/, '').toLowerCase();

/** 연결한 이미지 원본(그래픽 문맥을 되찾을 때 다시 올린다). PDF 페이지는 'pdf:파일#쪽' 열쇠 */
const bitmaps = new Map<string, ImageBitmap>();
/** 연결한 PDF 파일(파일 이름 소문자 → 바이트). 나중에 연 도면이 다른 페이지를 쓰면 그때 그린다 */
const pdfData = new Map<string, Uint8Array>();

const pdfKeyOf = (u: UnderlayDefObject) => `pdf:${baseKey(u.fileName)}#${pdfPageNumber(u.name)}`;

/** 고른 파일 가운데 그때 찾는 도면이 없던 것(이름 소문자 → 파일). 나중에 이은 참조가 찾으면 그때 잇는다(767차) */
const offered = new Map<string, File>();
/** 워커에 그림 목록을 새로 보낸 차례(참조 도면을 여는 사이에 이은 그림을 안다) */
let imageGen = 0;

/** 연결한 외부 참조 파일(열쇠 = 파일 이름 소문자): 워커 문서와 모형 장면 */
export interface XrefFile {
  name: string;
  docId: number;
  doc: CadDocument;
  scene: SpaceScene;
  layers: LayerState[];
  /** 이 장면의 무늬 선에 걸린 배율(참조 도면의 LTSCALE에 곱한 값, 없으면 1) — xreflt.ts */
  lt?: number;
  /** 이 도면이 입힌 선종류(없으면 참조 도면 그대로). doc도 입힌 도면이다 — xreflt.ts */
  dress?: XrefDress;
  /** 같은 이름의 파일을 다시 이어 더는 쓰지 않는다 */
  gone?: boolean;
}
const xrefFiles = new Map<string, XrefFile>();
let xrefSerial = 0;
/** 외부 참조를 이을 때마다 오르는 수(783차) */
export const xrefStamp = (): number => xrefSerial;

/** 다른 모듈이 거는 고리(외부 참조 비교 XCOMPARE) */
export const refHooks: {
  /** 연결해 둔 참조 파일을 다른 내용으로 다시 연결했을 때(열쇠 = 파일 이름 소문자) */
  onXrefReload: ((key: string, prev: { name: string; doc: CadDocument }, next: { name: string; doc: CadDocument }) => void) | null;
  /** 외부 참조 창의 행 오른쪽 클릭 메뉴 항목 */
  rowMenu: ((item: RefItem, closeDialog: () => void) => MenuItem[]) | null;
} = { onXrefReload: null, rowMenu: null };

/** 연결한 PDF 파일의 바이트(열쇠 = 파일 이름 소문자). 연결하지 않았으면 undefined */
export function pdfFileBytes(fileKey: string): Uint8Array | undefined {
  return pdfData.get(fileKey);
}

/** 외부 참조 블록이 찾는 파일 열쇠(파일 이름 소문자) */
export function xrefFileKey(b: { name: string; xrefPath?: string }): string {
  return baseKey(b.xrefPath || `${b.name}.dwg`);
}

/** 호스트 도면의 외부 참조 블록 → 연결한 참조 파일 */
export function xrefOfDoc(doc: CadDocument, blockKey: string): XrefFile | null {
  const b = doc.blocks.get(blockKey);
  if (!b || !(b.flags & 4)) return null;
  return xrefFiles.get(baseKey(b.xrefPath || `${b.name}.dwg`)) ?? null;
}

type M6 = [number, number, number, number, number, number];

/** 목록 좌표에 놓인 외부 참조 하나(중첩 참조는 펼친다) */
export interface XrefPlacement {
  file: XrefFile;
  /** 참조 모형 → 목록 좌표 */
  m: M6;
  /**
   * XCLIP 경계들(목록 좌표): 이 참조·담은 참조·담은 블록에 건 것. 모두 겹친 곳만 보인다(760차 — 전에는 가장 바깥 것 하나).
   * 반전한 경계는 이 참조의 그림을 두르고 안쪽을 도려낸 다각형으로 넣는다(763차 — keyhole)
   */
  clips?: number[][];
  /** 목록에서 이 참조를 담은 맨 바깥 객체 */
  handle?: string;
  /** 호스트의 `참조|도면층` 상태와 뷰포트 동결을 반영한 도면층(장면 순서) */
  layers: LayerState[];
  /** 참조 도면의 모형에 바로 놓인 ByBlock 객체가 따르는, 부착한 객체의 특성(763차) */
  block?: BlockProps;
  /** 참조 도면의 도면층(표 열쇠)을 연 도면의 이름으로: `참조|도면층`, 도면층 0은 삽입 도면층(778차) */
  named?: (key: string) => string;
  /** 스타일 표 캐시 열쇠 */
  key: string;
}

const MAX_NEST = 8;

const compose = (A: readonly number[], B: readonly number[]): M6 => [
  A[0]! * B[0]! + A[2]! * B[1]!,
  A[1]! * B[0]! + A[3]! * B[1]!,
  A[0]! * B[2]! + A[2]! * B[3]!,
  A[1]! * B[2]! + A[3]! * B[3]!,
  A[0]! * B[4]! + A[2]! * B[5]! + A[4]!,
  A[1]! * B[4]! + A[3]! * B[5]! + A[5]!,
];

/**
 * 참조 파일의 도면층에 호스트 재지정(`블록이름|도면층`)과 뷰포트 동결을 입힌다. 도면층 0은 블록과 같이 삽입 도면층(inherit)을 따른다
 * (760차 — 전에는 참조 도면의 도면층 0 색 그대로라, 결합하면 색이 바뀌었다)
 */
function hostLayers(st: DocState, file: XrefFile, prefix: string, inherit: LayerState | undefined, outer: (key: string) => LayerState | undefined, vpFrozen?: ReadonlySet<string>): LayerState[] {
  return file.layers.map((l) => {
    const n = tableKey(l.name);
    if (n === '0') return inherit ?? l;
    if (n === 'DEFPOINTS') return l;
    const hk = tableKey(`${prefix}|${l.name}`);
    // 이 도면에 없으면 담은 참조가 저장해 둔 것(763차)
    const h = st.layers.get(hk) ?? outer(hk);
    let out = h ? { ...l, on: h.on, frozen: h.frozen, rgb: h.rgb, aci: h.aci, hasRgb: h.hasRgb, lineweight: h.lineweight, transparency: h.transparency, plot: h.plot } : l;
    if (vpFrozen?.has(hk)) out = { ...out, frozen: true };
    return out;
  });
}

/** 부착한 객체의 색·굵기·투명도. 도면층을 따르면 그 도면층의 것, 그 객체도 담은 것 없는 ByBlock이면 up(담은 참조의 것) */
function blockProps(x: XrefDraw, layerOf: (key: string) => LayerState | undefined, up: BlockProps): BlockProps {
  const { color, width, alpha } = x.by ?? { linetype: '' };
  const L = (n: string) => layerOf(tableKey(n)) ?? PLAIN;
  const c = !color ? up : 'layer' in color ? L(color.layer) : 'rgb' in color ? { rgb: color.rgb, aci: 7, hasRgb: true } : { rgb: 0, aci: color.aci, hasRgb: false };
  return {
    rgb: c.rgb,
    aci: c.aci,
    hasRgb: c.hasRgb,
    lineweight: width === undefined ? up.lineweight : typeof width === 'number' ? width : L(width.layer).lineweight,
    transparency: alpha === undefined ? up.transparency : typeof alpha === 'number' ? alpha : L(alpha.layer).transparency,
  };
}
const PLAIN: BlockProps = { rgb: 0, aci: 7, hasRgb: false, lineweight: -3, transparency: 255 };

/** doc에서 이름이 가리키는 선종류 */
const ltRef = (doc: CadDocument, name: string | undefined): LtRef => ({ doc, type: patternOf(doc, name) });

/**
 * 참조 file의 도면층(대문자 이름)이 따를 선종류. layer = 삽입 도면층(도면층 0 객체가 따른다), doc · hosts = wearOf.
 * 이 도면이 주지 않았으면 undefined(참조 도면의 것)
 */
export function givenLinetypes(file: CadDocument, prefix: string, layer: string | undefined, doc: CadDocument, hosts: readonly CadDocument[]): (key: string) => LtRef | undefined {
  const pre = `${tableKey(prefix)}|`;
  return (k) => {
    if (k === '0') return layer === undefined ? undefined : ltRef(doc, doc.layers.get(tableKey(layer))?.linetype);
    const hk = pre + k;
    const from = k === 'DEFPOINTS' ? undefined : hosts.find((d) => d.layers.has(hk));
    if (!from) return undefined;
    const name = from.layers.get(hk)!.linetype;
    // `참조|선종류`는 참조 도면의 것
    const own = tableKey(name).startsWith(pre) ? name.slice(pre.length) : undefined;
    return own !== undefined && file.linetypes.has(tableKey(own)) ? ltRef(file, own) : ltRef(from, name);
  };
}

/**
 * 참조에 입힐 선종류(763차 — 전에는 `참조|도면층`의 선종류를 바꿔도, 도면층 0과 ByBlock 객체를 어디에 부착해도 참조 도면의 무늬 그대로였다).
 * doc = 이 참조를 담은 도면(담은 참조면 이미 입힌 도면), hosts = `참조|도면층`을 찾을 도면들(이 도면, 담은 참조)
 */
function wearOf(key: string, file: XrefFile, prefix: string, x: XrefDraw, doc: CadDocument, hosts: readonly CadDocument[]): Dressed | null {
  return dressOf(`${key}|${x.by?.linetype ?? ''}`, file, givenLinetypes(file.doc, prefix, x.layer, doc, hosts), ltRef(doc, x.by?.linetype));
}

/**
 * 참조 도면이 다시 부르는 것이 지금 도면 자신인지(순환). 파일 이름이 같아도 지문($FINGERPRINTGUID — 다른 이름으로 저장해도 그대로)이 서로 다르면
 * 다른 폴더의 다른 도면이다
 */
function isHost(st: DocState, key: string, file: XrefFile): boolean {
  if (key !== st.name.toLowerCase() && key !== st.saveName.toLowerCase()) return false;
  const [a, b] = [st.doc, file.doc].map((d) => d.header.get('$FINGERPRINTGUID'));
  return !a || !b || a === b;
}

/** 참조 블록이 부르는 연결한 도면. 지금 도면 자신이거나 연결하지 않았으면 null(결합이 중첩 참조를 따라갈 때) */
export function xrefDocOf(st: DocState, b: BlockDef): CadDocument | null {
  const key = xrefFileKey(b);
  const file = xrefFiles.get(key);
  return file && !isHost(st, key, file) ? file.doc : null;
}

/**
 * 표시 목록의 외부 참조 인스턴스를 펼친다. visible(스타일)이 거짓인 인스턴스(동결한 도면층 등)와 자르기 경계가 서로 겹치지 않는 것은 뺀다.
 * 중첩 참조는 덮어씌우기(블록 플래그 8)가 아닐 때만, 같은 파일이나 지금 도면이 다시 나오면 멈춘다.
 * lt는 이 목록의 무늬 선에 걸린 배율(뷰포트 ltFactor, 종이 공간 1, 없으면 모형 탭의 것), ask가 거짓이면 그 배율의 장면을 새로 청하지 않는다(762차).
 */
export function xrefPlacements(st: DocState, list: Pick<DisplayList, 'xrefs'>, visible: (style: number) => boolean, vpFrozen?: ReadonlySet<string>, lt?: number, ask = true): XrefPlacement[] {
  const out: XrefPlacement[] = [];
  const vf = vpFrozen?.size ? [...vpFrozen].sort().join(',') : '';
  interface Outer {
    m: M6;
    clips?: number[][];
    holes?: number[][];
    block: BlockProps;
    handle: string;
    /** 바깥 참조들의 파일과 삽입 도면층(스타일 표 캐시 열쇠) */
    path: string;
    files: string[];
    named: (key: string) => string;
  }
  const none = () => undefined;
  const walk = (doc: CadDocument, l: Pick<DisplayList, 'xrefs'>, outer: Outer | null, vis: (style: number) => boolean, layerOf: (key: string) => LayerState | undefined) => {
    // 담은 참조가 VISRETAIN 0이면 제가 저장한 `참조|도면층`은 쓰지 않는다
    const kept = outer && doc.header.get('$VISRETAIN') !== 0;
    for (const x of l.xrefs ?? []) {
      if (!vis(x.style)) continue;
      const blk = doc.blocks.get(x.key);
      if (!blk || !(blk.flags & 4) || (outer && blk.flags & 8)) continue;
      const fk = baseKey(blk.xrefPath || `${blk.name}.dwg`);
      const file = xrefFiles.get(fk);
      if (!file || outer?.files.includes(fk) || (outer && isHost(st, fk, file))) continue;
      const m = outer ? compose(outer.m, x.m) : ([...x.m] as M6);
      const both = (o: number[][] | undefined, own: number[][] | undefined) => {
        const at = outer ? own?.map((c) => mapPoints(outer.m, c)) : own;
        return o && at ? [...o, ...at] : (at ?? o);
      };
      const clips = both(outer?.clips, x.clips);
      const holes = both(outer?.holes, x.holes);
      const f = clipFrame(clips);
      if (f && !(f[4]! > f[0]! && f[5]! > f[1]!)) continue;
      const layers = hostLayers(st, file, blk.name, x.layer === undefined ? undefined : layerOf(tableKey(x.layer)), kept ? layerOf : none, vpFrozen);
      const block = blockProps(x, layerOf, outer?.block ?? PLAIN);
      const at = `${outer ? `${outer.path}>` : ''}${fk}@${x.layer ?? ''}`;
      const wear = wearOf(`${st.docId}|${at}|${blk.name}|${st.layerVersion}`, file, blk.name, x, doc, kept ? [st.doc, doc] : [st.doc]);
      const shown = xrefAtLt(st, file, lt, ask, wear);
      const path = `${at}#${Object.values(block).join()}${shown.dress && wear ? `~${wear.id}` : ''}`;
      const key = `xref|${st.docId}|${path}|${blk.name}|${st.layerVersion}|${vf}`;
      const handle = outer?.handle ?? x.handle;
      const zero = tableKey(x.layer ?? '0');
      const onto = outer?.named(zero) ?? zero;
      const named = (k: string): string => (k === '0' ? onto : k === 'DEFPOINTS' ? k : tableKey(`${blk.name}|${k}`));
      const p: XrefPlacement = { file: shown, m, clips, handle, layers, block, named, key };
      if (holes) {
        const e = extentOf(file.scene);
        const around = e.minX <= e.maxX ? mapPoints(m, corners(e)) : [];
        p.clips = [...holes.map((h) => keyhole(h, around)), ...(clips ?? [])];
      }
      out.push(p);
      const files = [...(outer?.files ?? []), fk];
      if (files.length < MAX_NEST && file.scene.source.xrefs?.length) {
        const styles = shown.scene.styleData(layers, `${key}|vis`, false, 0xffffff, false);
        const byName = new Map(shown.layers.map((l, i) => [tableKey(l.name), layers[i]]));
        walk(shown.doc, shown.scene.source, { m, clips, holes, block, handle, path, files, named }, (sty) => styles[sty * 8 + 5]! > 0, (k) => byName.get(k));
      }
    }
  };
  walk(st.doc, list, null, visible, (k) => st.layers.get(k));
  return out;
}

/** 이 공간을 출력하기 앞서 외부 참조를 이 도면의 선종류 축척으로 마련한다(762차) */
export async function ensureXrefScenes(st: DocState, space: string): Promise<void> {
  const ask = (key: string, lt?: number) => {
    const list = st.scenes.get(key)?.source;
    if (list?.xrefs?.length) xrefPlacements(st, list, () => true, undefined, lt);
  };
  const key = tableKey(space);
  const lay = key === MODEL_SPACE ? undefined : st.layoutFor(key);
  // 겹친 참조가 따를 선종류는 담은 참조의 장면이 와야 안다(763차)
  for (let i = 0, gen = -1; i < MAX_NEST && gen !== xrefLtGen(); i++) {
    gen = xrefLtGen();
    if (lay) {
      ask(key, 1);
      for (const vp of layoutViewports(st.doc, lay)) ask(MODEL_SPACE, ltFactor(st, viewportXf(st.doc, vp)));
    } else ask(MODEL_SPACE);
    await xrefLtReady();
  }
}

/** 열린 도면이 쓰는 참조 파일의 키(중첩 포함, 연결된 것을 따라간다) */
function wantedXrefKeys(app: App): Set<string> {
  const keys = new Set<string>();
  const visit = (doc: CadDocument, depth: number) => {
    for (const b of doc.blocks.values()) {
      if (!(b.flags & 4)) continue;
      const k = baseKey(b.xrefPath || `${b.name}.dwg`);
      if (keys.has(k)) continue;
      keys.add(k);
      const f = xrefFiles.get(k);
      if (f && depth < MAX_NEST) visit(f.doc, depth + 1);
    }
  };
  for (const st of app.docs) visit(st.doc, 0);
  return keys;
}

/**
 * VISRETAIN = 0이면 호스트에 저장된 `참조|도면층` 대신 참조 파일의 것을 쓴다(연결할 때 맞춘다. 그 뒤에 바꾼 것은 다시 연결할 때까지 남는다).
 * 763차: 전에는 화면의 상태만 맞추어, 아무 도면층이나 한 번 고치면 저장된 값으로 되돌아갔고 선종류는 맞추지 않았다 — 도면의 도면층 표를 맞춘다
 */
export function syncXrefLayers(app: App, st: DocState): void {
  if (st.doc.header.get('$VISRETAIN') !== 0) return;
  const ops: EditOp[] = [];
  const put = (list: EditOp[]) => {
    applyOps(st.doc, list);
    for (const o of list) ops.push(o);
  };
  const seed = st.doc.header.get('$HANDSEED');
  const done = new Set<string>();
  const seen = new Set<string>();
  const visit = (doc: CadDocument, nested: boolean) => {
    for (const b of doc.blocks.values()) {
      if (!(b.flags & 4) || (nested && b.flags & 8)) continue;
      const file = xrefFiles.get(xrefFileKey(b));
      if (!file || seen.has(tableKey(b.name))) continue;
      seen.add(tableKey(b.name));
      put(dependentRecordOps(st.doc, b.name, file.doc, () => st.session.newHandle()));
      const own = (n: string) => (n.includes('|') ? n : `${b.name}|${n}`);
      for (const l of file.doc.layers.values()) {
        const key = tableKey(own(l.name));
        const before = st.doc.layers.get(key);
        if (!before || !key.includes('|') || done.has(key)) continue;
        done.add(key);
        const { off, frozen, lineweight, transparency, plot } = l;
        const lt = st.doc.linetypes.get(tableKey(own(l.linetype)))?.name ?? (patternOf(file.doc, l.linetype) ? before.linetype : 'Continuous');
        const after = { ...before, color: { ...l.color }, off, frozen, lineweight, transparency, plot, linetype: lt };
        if (JSON.stringify(after) !== JSON.stringify(before)) put([{ kind: 'layer', key, before, after }]);
      }
      visit(file.doc, true);
    }
  };
  visit(st.doc, false);
  if (!ops.length) return;
  const next = st.doc.header.get('$HANDSEED');
  if (next !== seed) ops.push({ kind: 'header', name: '$HANDSEED', before: seed, after: next });
  app.engine.edit(st.docId, ops);
  app.edits.syncLayers(st);
}

interface Extent {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

const NOWHERE: Readonly<Extent> = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };

const join = (a: Extent, b: Extent): Extent => ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) });

const pointsExtent = (pts: ArrayLike<number>): Extent => {
  let r: Extent = NOWHERE;
  for (let i = 0; i + 1 < pts.length; i += 2) r = join(r, { minX: pts[i]!, minY: pts[i + 1]!, maxX: pts[i]!, maxY: pts[i + 1]! });
  return r;
};

/** 외부 참조를 뺀 장면의 범위와, 외부 참조를 담은 객체마다 제 그림의 범위. 표시 목록의 상자는 참조의 삽입점까지 넣어 두었다 */
function ownExtents(sc: SpaceScene): { rest: Extent; own: Map<string, Extent> } {
  const own = new Map<string, Extent>();
  for (const x of sc.source.xrefs ?? []) {
    if (own.has(x.handle)) continue;
    const box = sc.boxOf(x.handle);
    const g = box && expandDisplayList(sc.source, box);
    own.set(x.handle, g ? join(pointsExtent(g.segs), pointsExtent(g.tris ?? [])) : NOWHERE);
  }
  let rest: Extent = NOWHERE;
  const bb = sc.entities.bounds;
  const skip = new Set([...own.keys()].map((h) => sc.entities.indexOf(h)));
  for (let i = 0; i < sc.entities.length; i++) {
    if (skip.has(i)) continue;
    const o = i * 4;
    if (bb[o]! <= bb[o + 2]!) rest = join(rest, { minX: bb[o]!, minY: bb[o + 1]!, maxX: bb[o + 2]!, maxY: bb[o + 3]! });
  }
  return { rest, own };
}

/** 참조 파일의 범위(중첩 참조의 삽입점은 빼고 — 중첩은 따로 놓는다) */
const fileExtent = new WeakMap<SpaceScene, Extent>();
function extentOf(sc: SpaceScene): Extent {
  if (!sc.source.xrefs?.length) return sc.bounds ?? NOWHERE;
  let e = fileExtent.get(sc);
  if (!e) {
    const { rest, own } = ownExtents(sc);
    fileExtent.set(sc, (e = [...own.values()].reduce(join, rest)));
  }
  return e;
}

/** 네모의 네 꼭짓점 */
const corners = (b: Extent): number[] => [b.minX, b.minY, b.maxX, b.minY, b.maxX, b.maxY, b.minX, b.maxY];

/** 참조 파일의 그림을 돌려 놓은 범위(이동 앞). 돌린 그림은 범위의 네 꼭짓점보다 좁으므로 그린 점마다 셈한다. 편집할 때마다 다시 묻는다 */
const turned = new WeakMap<SpaceScene, Map<string, Extent>>();
function turnedExtent(sc: SpaceScene, m: M6): Extent {
  let seen = turned.get(sc);
  if (!seen) turned.set(sc, (seen = new Map()));
  const key = m.slice(0, 4).join();
  let r = seen.get(key);
  if (r) return r;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const put = (x: number, y: number) => {
    const X = m[0] * x + m[2] * y;
    const Y = m[1] * x + m[3] * y;
    x0 = Math.min(x0, X);
    x1 = Math.max(x1, X);
    y0 = Math.min(y0, Y);
    y1 = Math.max(y1, Y);
  };
  const l = sc.source;
  for (const c of l.chunks) {
    for (const [buf, stride, ends] of [
      [c.segs, SEG_STRIDE, 4],
      [c.tsegs, SEG_STRIDE, 4],
      [c.tris, TRI_STRIDE, 2],
      [c.ttris, TRI_STRIDE, 2],
    ] as const) {
      const f = new Float32Array(buf);
      for (let i = 0; i + stride <= f.length; i += stride) for (let k = 0; k < ends; k += 2) put(f[i + k]! + c.ox, f[i + k + 1]! + c.oy);
    }
  }
  // 글자는 글자마다 제 상자로
  const inst = new Float32Array(l.glyphs.instances);
  for (const run of l.glyphs.runs) {
    const g = l.glyphs.glyphs[run.glyph]!;
    const n = g.kind === 0 ? 2 : 4;
    const v = (g.kind === 0 ? l.glyphs.fillVerts : l.glyphs.strokeSegs).subarray(g.first * n, (g.first + g.count) * n);
    const box = corners(pointsExtent(v));
    for (let k = run.start; v.length && k < run.start + run.count; k++) {
      const [a, b, c, d, e, e2, f, f2] = inst.subarray(k * GLYPH_STRIDE) as unknown as [number, number, number, number, number, number, number, number];
      for (let i = 0; i < 8; i += 2) put(a * box[i]! + c * box[i + 1]! + e + e2, b * box[i]! + d * box[i + 1]! + f + f2);
    }
  }
  for (const im of l.images ?? []) for (let i = 0; i + 3 < im.verts.length; i += 4) put(im.verts[i]! + im.ox, im.verts[i + 1]! + im.oy);
  seen.set(key, (r = { minX: x0, minY: y0, maxX: x1, maxY: y1 }));
  return r;
}

/** 놓인 참조가 보이는 범위(목록 좌표, 자르기 경계의 상자 안). 그릴 것이 없으면 null */
function placedExtent(p: XrefPlacement): Extent | null {
  const b = extentOf(p.file.scene);
  if (!(b.minX <= b.maxX)) return null;
  const [A, B, C, D, E, F] = p.m;
  let r = pointsExtent(mapPoints(p.m, corners(b)));
  if ((B || C) && (A || D)) {
    const t = turnedExtent(p.file.scene, p.m);
    if (t.minX <= t.maxX) r = { minX: t.minX + E, minY: t.minY + F, maxX: t.maxX + E, maxY: t.maxY + F };
  }
  const f = clipFrame(p.clips);
  const out = f ? { minX: Math.max(r.minX, f[0]!), minY: Math.max(r.minY, f[1]!), maxX: Math.min(r.maxX, f[4]!), maxY: Math.min(r.maxY, f[5]!) } : r;
  return out.minX <= out.maxX && out.minY <= out.maxY ? out : null;
}

/**
 * 연결한 외부 참조의 범위를 블록 참조의 범위와 공간 범위에 넣는다(고르기·범위 확대·창 선택·출력 범위).
 * 760차: 객체 상자는 묶은 형식의 사본이라 넣은 값이 버려져 참조를 눌러도 고를 수 없었고, 자르기를 보지 않았고, 이은 참조의 삽입점이 범위에 남아
 * 측량 좌표의 참조를 0,0에 붙이면 전체 보기가 원점까지 넓었다.
 * 장면을 새로 만들 때마다 다시 부른다.
 */
export function expandXrefBounds(app: App, st: DocState, space?: string): void {
  for (const [key, sc] of st.scenes) {
    if (space && key !== space) continue;
    const list = sc.source.xrefs;
    if (!list?.some((x) => xrefOfDoc(st.doc, x.key))) continue;
    const { rest, own } = ownExtents(sc);
    // 파일을 잇지 않은 참조는 삽입점
    for (const x of list) if (!xrefOfDoc(st.doc, x.key)) own.set(x.handle, join(own.get(x.handle)!, pointsExtent(x.m.slice(4))));
    for (const p of xrefPlacements(st, sc.source, () => true, undefined, undefined, false)) {
      const b = placedExtent(p);
      if (b) own.set(p.handle!, join(own.get(p.handle!) ?? NOWHERE, b));
    }
    let all = rest;
    for (const [h, b] of own) {
      const i = sc.entities.indexOf(h);
      if (!(b.minX <= b.maxX)) continue;
      if (i >= 0) sc.entities.setBounds(i, b);
      all = join(all, b);
    }
    if (all.minX <= all.maxX) sc.bounds = all;
    app.resetPicker(st, key);
  }
}

/** 강조할 때 참조의 그림을 통째로 펴는 조각 수: 넘으면 윤곽(범위 네모나 자르기 경계)만 보인다 */
const WHOLE_PIECES = 50000;

/** 한 번에 스냅을 볼 참조 도면의 객체 수(app/snap.ts의 후보 수와 같다) */
const SNAP_PARTS = 200;

/**
 * 이은 외부 참조를 고르기·스냅에 보인다(Picker.xrefs — 760차. 전에는 참조의 선 위를 누르거나 걸쳐도 잡히지 않고 스냅은 삽입점뿐이었다).
 * 끈 도면층과 자르기 경계 밖은 뺀다. frozen = 너머로 보는 배치 뷰포트에서 동결한 도면층(표 열쇠). 주지 않으면 들어가 있는 뷰포트의 것을 따른다
 * (774차 검토 — 전에는 뷰포트에서만 동결한 `참조|도면층`의 객체가 보이지 않는데도 잡혔다)
 */
export function xrefPicks(st: DocState, space: string, frozen?: ReadonlySet<string>): XrefPicks {
  interface Placed {
    p: XrefPlacement;
    shown: (style: number) => boolean;
    /** 보이는 끝없는 선(목록 좌표) */
    lines: number[];
  }
  interface Kept {
    list: DisplayList;
    version: number;
    ltGen: number;
    /** 뷰포트에서 동결한 도면층의 목록 */
    names: Iterable<string> | undefined;
    placed: Map<string, Placed[]>;
    whole: Map<string, OverlayGeom>;
    last: { key: string; g: OverlayGeom } | null;
  }
  /** 장면의 참조들과 편집 덧그림의 참조들 */
  const kept: { scene?: Kept; moved?: Kept } = {};
  let edited: { of: DisplayList; handles: Set<string> } | null = null;
  const of = (handle: string): Kept | undefined => {
    const sc = st.scenes.get(space);
    const ov = st.edits.get(space)?.overlay;
    if (ov?.source.xrefs && edited?.of !== ov.source) edited = { of: ov.source, handles: new Set(ov.source.xrefs.map((x) => x.handle)) };
    // 방금 옮긴 참조는 다시 그리기 전까지 덧그림에 있다
    const moved = ov?.source.xrefs && edited!.handles.has(handle) ? ov : null;
    const list = moved?.source ?? sc?.source;
    if (!sc || !list?.xrefs?.length) return undefined;
    const slot = moved ? 'moved' : 'scene';
    let k = kept[slot];
    const model = tableKey(space) === MODEL_SPACE;
    const names = frozen ?? (model && st.msVp ? st.vpFrozenNames : undefined);
    if (k?.list !== list || k.version !== st.layerVersion || k.ltGen !== xrefLtGen() || k.names !== names) {
      const placed = new Map<string, Placed[]>();
      kept[slot] = k = { list, version: st.layerVersion, ltGen: xrefLtGen(), names, placed, whole: new Map(), last: null };
      const off = new Set([...(names ?? [])].map(tableKey));
      const at = st.sceneLayerIndex(space);
      const ids = new Set([...off].flatMap((n) => at.get(n) ?? []));
      const own = moved ? moved.styleData((l) => st.layers.get(l), false, 0xffffff, false, off) : sc.styleData(st.sceneLayers(space), 'pick', false, 0xffffff, false, ids);
      for (const p of xrefPlacements(st, list, (s) => own[s * 8 + 5]! > 0, off, model ? undefined : 1, false)) {
        const styles = p.file.scene.styleData(p.layers, `${p.key}|vis`, false, 0xffffff, false);
        const at = placed.get(p.handle!);
        const shown = (s: number) => styles[s * 8 + 5]! > 0;
        const one = { p, shown, lines: moveEndless(endlessOf(p.file.scene.source, shown), p.m) };
        if (at) at.push(one);
        else placed.set(p.handle!, [one]);
      }
      // 동결해 보이지 않는 참조: 그림이 없다(파일을 잇지 않은 참조는 전처럼 삽입점의 상자)
      for (const x of list.xrefs) if (!placed.has(x.handle) && xrefOfDoc(st.doc, x.key)) placed.set(x.handle, []);
    }
    return k;
  };
  /** 네모에 닿는 참조 도면의 객체 상자 */
  const boxesIn = function* (p: XrefPlacement, r: readonly number[]): Generator<EntityBox> {
    const q = sourceRect(p.m, r);
    if (!q) return;
    for (const i of boxesNear(p.file.scene.entities, q)) yield p.file.scene.entities.at(i);
  };
  /** 끝없는 선이 네모를 지나는 참조 도면의 객체들 */
  const linedIn = (p: XrefPlacement, r: Rect, shown: (style: number) => boolean): Set<string> => {
    const { xlines: x, xlineHandles } = p.file.scene.source;
    const q = x.length ? sourceRect(p.m, r) : null;
    return new Set(q ? xlineHandles.filter((_, i) => shown(x[i * 7 + 6]!) && cutEndless(x, i * 7, q)) : []);
  };
  const crossed = (lines: readonly number[], r: Rect): boolean => {
    for (let o = 0; o < lines.length; o += ENDLESS) if (cutEndless(lines, o, r)) return true;
    return false;
  };
  const put = (p: XrefPlacement, g: OverlayGeom, out: { segs: number[]; tris: number[] }) => {
    const on = { segs: mapPoints(p.m, g.segs), tris: mapPoints(p.m, g.tris ?? []) };
    const c = p.clips?.length ? clipShape(on, p.clips) : on;
    for (const v of c.segs) out.segs.push(v);
    for (const v of c.tris) out.tris.push(v);
  };
  return {
    through: (names) => xrefPicks(st, space, names),
    shape(handle, r) {
      const k = of(handle);
      const list = k?.placed.get(handle);
      if (!k || !list) return null;
      const key = r ? `${handle}|${r.join()}` : '';
      const old = r ? (k.last?.key === key ? k.last.g : null) : k.whole.get(handle);
      if (old) return old;
      const out: OverlayGeom & { tris: number[] } = { segs: [], tris: [] };
      for (const { p, shown, lines } of list) {
        const src = p.file.scene.source;
        if (r) for (const b of boxesIn(p, r)) put(p, expandDisplayList(src, b, shown), out);
        else if (src.glyphs.instanceCount + src.chunks.reduce((n, c) => n + c.segCount + c.tsegCount + c.triCount + c.ttriCount, 0) <= WHOLE_PIECES) put(p, expandDisplayList(src, undefined, shown), out);
        else {
          const own = p.clips?.length ? p.clips[p.clips.length - 1]! : null;
          const hole = own && keyholeInner(own);
          for (const c of [own && !hole ? own : mapPoints(p.m, corners(extentOf(p.file.scene))), hole ?? []])
            for (let i = 0; i + 1 < c.length; i += 2) out.segs.push(c[i]!, c[i + 1]!, c[(i + 2) % c.length]!, c[(i + 3) % c.length]!);
        }
        // 끝없는 선(767차): 네모를 주었거나 자르기 경계가 있으면 그 안의 토막으로
        if (!lines.length) continue;
        const f = clipFrame(p.clips);
        const segs = r ? endlessIn(lines, r) : f ? endlessIn(lines, [f[0]!, f[1]!, f[4]!, f[5]!]) : null;
        if (segs) for (const v of p.clips?.length ? clipShape({ segs }, p.clips).segs : segs) out.segs.push(v);
        else out.endless = [...(out.endless ?? []), ...lines];
      }
      if (r) k.last = { key, g: out };
      else k.whole.set(handle, out);
      return out;
    },
    parts(handle, r, most = SNAP_PARTS) {
      const out: XrefPart[] = [];
      const top = st.doc.entityIndex.get(handle);
      for (const { p, shown } of of(handle)?.placed.get(handle) ?? []) {
        const [a, b, c, d, e, f] = p.m;
        const direct = top?.type === 'INSERT' && xrefOfDoc(st.doc, tableKey(top.block))?.docId === p.file.docId ? insertToWorld(st.doc, top) : null;
        const m = new Float64Array([a, c, 0, e, b, d, 0, f, 0, 0, 1, 0]);
        if (direct) for (const i of [2, 6, 8, 9, 10, 11]) m[i] = direct[i]!;
        const polys = p.clips?.map((q) => Array.from({ length: q.length >> 1 }, (_, i) => ({ x: q[i * 2]!, y: q[i * 2 + 1]! })));
        const shows = (x: number, y: number) => !polys || polys.every((q) => pointInPolygon(x, y, q));
        const at = new Map(p.file.layers.map((l, i) => [tableKey(l.name), p.layers[i]!]));
        const layers = (k: string) => at.get(k);
        const src = p.file.scene.source;
        const lined = linedIn(p, r, shown);
        const add = (h: string, drawn: (h: string) => boolean) => {
          const e = p.file.doc.entityIndex.get(h);
          const pictured = !!e && !!src.images?.some((i) => i.handle === h && shown(i.style));
          if (e && (pictured || drawn(h))) out.push({ doc: p.file.doc, e, m, shows, flat: !direct, layers, ...(p.named ? { named: p.named } : {}), pictured });
        };
        for (const box of boxesIn(p, r)) {
          if (out.length >= most) return out;
          const g = expandDisplayList(src, box, shown);
          add(box.handle, (h) => lined.delete(h) || g.segs.length > 0 || !!g.tris?.length);
        }
        for (const h of lined) {
          if (out.length >= most) return out;
          add(h, () => true);
        }
      }
      return out;
    },
    whole: (handle) =>
      (of(handle)?.placed.get(handle) ?? []).map(({ p }) => {
        const [a, b, c, d, e, f] = p.m;
        const at = new Map(p.file.layers.map((l, i) => [tableKey(l.name), p.layers[i]!]));
        return { doc: p.file.doc, m: new Float64Array([a, c, 0, e, b, d, 0, f, 0, 0, affineStretch(p.m), 0]), clipped: !!p.clips?.length, layers: at, block: p.block ?? PLAIN, named: p.named ?? ((k: string) => k) };
      }),
    curveTol() {
      let t = 0;
      for (const k of [kept.scene, kept.moved]) for (const l of k?.placed.values() ?? []) for (const { p } of l) t = Math.max(t, spaceTolerance(p.file.doc, MODEL_SPACE) * affineStretch(p.m));
      return t;
    },
    *endless(r) {
      const seen = new Set<string>();
      for (const list of [st.scenes.get(space)?.source.xrefs, st.edits.get(space)?.overlay?.source.xrefs])
        for (const { handle } of list ?? []) {
          if (seen.has(handle)) continue;
          seen.add(handle);
          if (of(handle)?.placed.get(handle)?.some(({ lines }) => (r ? crossed(lines, r) : lines.length > 0))) yield handle;
        }
    },
  };
}

/** 워커가 든 지금 내용으로 참조 도면의 장면을 다시 짓는다(참조 편집의 저장, 나중에 이은 그림) */
export async function redrawXref(app: App, file: XrefFile): Promise<void> {
  const msg = await app.engine.build(file.docId, MODEL_SPACE, 1);
  if (file.gone) return;
  const old = file.scene;
  file.scene = new SpaceScene(app.view.renderer, msg, MODEL_SPACE);
  file.layers = msg.layers;
  dropXrefLt(file, app.view.renderer);
  old.dispose(app.view.renderer);
}

/** 이은 그림(keys = 파일 이름 소문자)을 열린 도면과 그것을 쓰는 참조 도면에 그린다(767차 — 전에는 참조보다 나중에 이은 이미지가 참조 안에서 대각선으로 남았다) */
async function showImages(app: App, keys: ReadonlySet<string>): Promise<void> {
  imageGen++;
  app.engine.images([...app.imageKeys], app.pdfPages);
  for (const st of app.docs) app.edits.rebuildEverything(st);
  for (const file of [...xrefFiles.values()]) {
    if (!docRefs(app, file.doc).some((r) => r.kind !== 'xref' && keys.has(r.key))) continue;
    try {
      await redrawXref(app, file);
    } catch (e) {
      app.cmd.print(`${ft(file.name)}: 외부 참조를 열지 못했습니다(${errText(e)}).`, 'err');
    }
  }
  app.view.requestRender();
}

/** 고른 파일 중 외부 참조(DWG·DXF)를 연다. 연결한 파일 이름들. asKey면 그 참조 열쇠로(다른 이름의 파일로 다시 로드) */
export async function linkXrefFiles(app: App, files: File[], asKey?: string): Promise<string[]> {
  const out: string[] = [];
  const fresh: XrefFile[] = [];
  setXrefLtHost(app);
  for (const f of files) {
    if (!/\.(dwg|dxf)$/i.test(f.name)) continue;
    const key = asKey ?? f.name.toLowerCase();
    try {
      const data = await f.arrayBuffer();
      const drawn = imageGen;
      const res = await app.engine.open(f.name, data);
      // 참조 도면의 주석 축척은 이 도면의 선종류를 늘이지 않는다(MSLTSCALE)
      if (res.model.list.dashed && modelLtFactor(res.doc) !== 1) res.model = await app.engine.build(res.docId, MODEL_SPACE, 1);
      const old = xrefFiles.get(key);
      if (old) {
        old.gone = true;
        dropXrefLt(old, app.view.renderer);
        old.scene.dispose(app.view.renderer);
        app.engine.closeDoc(old.docId);
      }
      const file: XrefFile = { name: f.name, docId: res.docId, doc: res.doc, scene: new SpaceScene(app.view.renderer, res.model, '*MODEL_SPACE'), layers: res.model.layers };
      xrefFiles.set(key, file);
      xrefSerial++;
      out.push(f.name);
      fresh.push(file);
      // 여는 사이에 이은 그림
      if (drawn !== imageGen) await redrawXref(app, file);
      if (old) refHooks.onXrefReload?.(key, { name: old.name, doc: old.doc }, { name: f.name, doc: res.doc });
    } catch (e) {
      app.cmd.print(`${ft(f.name)}: 외부 참조를 열지 못했습니다(${errText(e)}).`, 'err');
    }
  }
  if (out.length) {
    for (const st of app.docs) {
      syncXrefLayers(app, st);
      expandXrefBounds(app, st);
    }
    app.view.requestRender();
    // 먼저 고른 파일 가운데 이 참조들이 찾는 것, 먼저 이은 PDF에서 이 참조들이 쓰는 쪽(767차)
    const next = new Set<File>();
    for (const { doc } of fresh)
      for (const { key } of docRefs(app, doc)) {
        const f = offered.get(key);
        if (f) next.add(f);
        offered.delete(key);
      }
    if (next.size) {
      await linkImageFiles(app, [...next]);
      await linkXrefFiles(app, [...next]);
      await linkPdfFiles(app, [...next]);
    }
    if (pdfData.size) await renderPdfPages(app);
    for (const f of app.edited) f();
  }
  return out;
}

/** 이 도면이 쓰는 외부 파일과, 이은 참조 도면이 다시 쓰는 것(767차 — 전에는 참조 안의 이미지 · PDF가 목록에도 찾는 이름에도 없었다). 참조가 「중첩」으로 부착한 참조는 이 도면에 그리지 않으니 뺀다 */
export function allRefs(app: App, st: DocState): RefItem[] {
  const out = docRefs(app, st.doc);
  const has = new Set(out.map((r) => `${r.kind}|${r.name}`));
  const seen = new Set<XrefFile>();
  const visit = (doc: CadDocument, depth: number) => {
    for (const b of doc.blocks.values()) {
      if (!(b.flags & 4) || (depth && b.flags & 8)) continue;
      const key = xrefFileKey(b);
      const file = xrefFiles.get(key);
      if (!file || seen.has(file) || isHost(st, key, file) || depth >= MAX_NEST) continue;
      seen.add(file);
      const over = new Set([...file.doc.blocks.values()].filter((n) => n.flags & 4 && n.flags & 8).map((n) => n.name));
      for (const r of docRefs(app, file.doc)) {
        if (has.has(`${r.kind}|${r.name}`) || (r.kind === 'xref' && over.has(r.name))) continue;
        has.add(`${r.kind}|${r.name}`);
        out.push({ ...r, nested: true });
      }
      visit(file.doc, depth + 1);
    }
  };
  visit(st.doc, 0);
  return out;
}

/** 이 도면 하나가 쓰는 외부 파일 */
export function docRefs(app: App, doc: CadDocument): RefItem[] {
  const out: RefItem[] = [];
  for (const o of doc.objects.values()) {
    if (o.type === 'IMAGEDEF') {
      const f = (o as ImageDefObject).fileName;
      const key = baseKey(f);
      if (key && !out.some((r) => r.kind === 'image' && r.key === key)) out.push({ kind: 'image', name: key, path: f, key, found: app.imageKeys.has(key) });
    } else if (o.type === 'PDFDEFINITION') {
      const u = o as UnderlayDefObject;
      const key = baseKey(u.fileName);
      const page = pdfPageNumber(u.name);
      const name = `${key}${page > 1 ? ` (${page}쪽)` : ''}`;
      if (key && !out.some((r) => r.kind === 'pdf' && r.name === name)) out.push({ kind: 'pdf', name, path: u.fileName, key, found: app.pdfPages.has(pdfKeyOf(u)) });
    }
  }
  for (const b of doc.blocks.values())
    if (b.flags & 4) {
      const key = baseKey(b.xrefPath || b.name + '.dwg');
      out.push({ kind: 'xref', name: b.name, path: b.xrefPath ?? '', key, found: b.entities.length > 0 || xrefFiles.has(key) });
    }
  return out.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
}

/** 이 브라우저가 풀어 잇는 그림 형식(linkImageFiles — 휴대폰 보기 참조 파일 고르기가 고른 파일의 형식을 가를 때도 쓴다) */
export const IMAGE_EXT = /\.(png|jpe?g|gif|bmp|webp)$/i;

/** 열린 도면들이 찾는 참조 파일 열쇠(파일 이름 소문자): 외부 참조(연결한 참조 파일이 다시 찾는 것까지)·이미지·PDF 참고 */
export function wantedRefKeys(app: App): Set<string> {
  const keys = wantedXrefKeys(app);
  for (const st of app.docs) for (const r of allRefs(app, st)) keys.add(r.key);
  return keys;
}

/**
 * 고른 파일 중 이미지를 연결한다. unsupported: 이 브라우저가 풀지 못하는 형식(TIFF·JP2·ECW·MrSID — 풀어 보지 않음),
 * failed: 받는 형식(IMAGE_EXT)인데 풀거나 잇지 못한 파일(깨진·잘린 파일 — 형식 문제가 아니다, 274차에 unsupported에서 나눔)
 */
export async function linkImageFiles(app: App, files: File[]): Promise<{ linked: string[]; unsupported: string[]; failed: string[] }> {
  const linked: string[] = [];
  const unsupported: string[] = [];
  const failed: string[] = [];
  const max = Math.min(8192, (app.view.renderer.gl.getParameter(app.view.renderer.gl.MAX_TEXTURE_SIZE) as number) || 4096);
  for (const f of files) {
    const key = f.name.toLowerCase();
    if (!IMAGE_EXT.test(f.name)) {
      if (/\.(tiff?|jp2|ecw|mrsid|sid)$/i.test(f.name)) unsupported.push(f.name);
      continue;
    }
    try {
      let bmp = await createImageBitmap(f);
      if (bmp.width > max || bmp.height > max) {
        const k = max / Math.max(bmp.width, bmp.height);
        const small = await createImageBitmap(bmp, { resizeWidth: Math.max(1, Math.round(bmp.width * k)), resizeHeight: Math.max(1, Math.round(bmp.height * k)), resizeQuality: 'high' });
        bmp.close();
        bmp = small;
      }
      bitmaps.get(key)?.close();
      bitmaps.set(key, bmp);
      pixelCache.delete(key);
      urlCache.delete(key);
      app.view.renderer.setImage(key, bmp);
      app.imageKeys.add(key);
      linked.push(f.name);
    } catch {
      failed.push(f.name);
    }
  }
  if (linked.length) await showImages(app, new Set(linked.map((n) => n.toLowerCase())));
  return { linked, unsupported, failed };
}

/** 고른 파일 중 PDF를 연결하고, 열린 도면들이 쓰는 페이지를 그린다 */
export async function linkPdfFiles(app: App, files: File[]): Promise<{ linked: string[]; failed: string[] }> {
  const linked: string[] = [];
  const failed: string[] = [];
  for (const f of files) {
    if (!/\.pdf$/i.test(f.name)) continue;
    const key = f.name.toLowerCase();
    // 읽지 못한 파일(옮김·지움 — 397차)은 읽을 수 없는 PDF로 셈하고 다음으로: 전에는 거절이 참조 관리자·휴대폰 참조 고르기 밖으로 버려져
    // 먼저 이은 이미지·외부 참조의 요약도 실패 글도 없이 끝났다
    let data: Uint8Array;
    try {
      data = new Uint8Array(await f.arrayBuffer());
    } catch {
      failed.push(key);
      continue;
    }
    pdfData.set(key, data);
    // 같은 이름을 다시 고르면 페이지를 새로 그린다
    for (const k of [...app.pdfPages.keys()]) if (k.startsWith(`pdf:${key}#`)) app.pdfPages.delete(k);
    linked.push(f.name);
  }
  if (linked.length) failed.push(...(await renderPdfPages(app)).failed);
  // failed는 파일 이름 소문자(열쇠) — 대문자 이름(Plan.PDF)도 거른다(272차: 전에는 이었다고 함께 셌다)
  return { linked: linked.filter((n) => !failed.includes(n.toLowerCase())), failed };
}

/**
 * 열린 도면들과 이은 참조 도면들이 쓰는 PDF 페이지 중 파일이 있고 아직 그리지 않은 것을 그린다. PDF 도면층을 끈 참조(PDFLAYERS — `layerOff`)는 그 참조의
 * 열쇠(끈 식별자가 붙은 것)로 따로 그린다(702차 — 전에는 파일·쪽 열쇠 하나라 한 참조에서 끈 도면층이 다른 참조·다른 도면에 번짐)
 */
export async function renderPdfPages(app: App): Promise<{ rendered: number; failed: string[] }> {
  /** 파일 열쇠 → (그림 열쇠 → 쪽) */
  const want = new Map<string, Map<string, number>>();
  const add = (u: UnderlayDefObject, key: string) => {
    const fk = baseKey(u.fileName);
    if (!pdfData.has(fk) || app.pdfPages.has(key)) return;
    let keys = want.get(fk);
    if (!keys) want.set(fk, (keys = new Map()));
    keys.set(key, pdfPageNumber(u.name));
  };
  for (const { doc } of [...app.docs, ...xrefFiles.values()]) {
    for (const o of doc.objects.values()) if (o.type === 'PDFDEFINITION') add(o as UnderlayDefObject, pdfKeyOf(o as UnderlayDefObject));
    for (const e of doc.entityIndex.values()) {
      if (e.type !== 'PDFUNDERLAY' || !e.layerOff) continue;
      const d = e.definition ? doc.objects.get(e.definition) : undefined;
      if (d?.type === 'PDFDEFINITION') add(d as UnderlayDefObject, pdfUnderlayKey(doc, e));
    }
  }
  if (!want.size) return { rendered: 0, failed: [] };
  const failed: string[] = [];
  let rendered = 0;
  const total = [...want.values()].reduce((n, keys) => n + keys.size, 0);
  let done = 0;
  // 쪽마다 걸리는 시간은 모른다 — 첫 쪽까지는 모름 꼴, 그 뒤는 그린 쪽 몫(714차 — 전에는 늘 50%)
  const show = () => app.ui.setBusy('PDF 페이지 그리는 중…', done ? done / total : -1);
  show();
  try {
    const r = await import('./pdfraster');
    const gl = app.view.renderer.gl;
    const max = Math.min(4096, (gl.getParameter(gl.MAX_TEXTURE_SIZE) as number) || 4096);
    for (const [fk, keys] of want) {
      let opened;
      try {
        opened = await r.openPdf(pdfData.get(fk)!);
      } catch (e) {
        // PDF 해석기가 워커 조각을 받지 못함(412차 — 새 판 배포 뒤 옛 탭·인터넷 끊김)은 파일 탓이 아니다: 「읽지 못한 PDF」로 세거나 이은 바이트를
        // 버리지 않고 아래 안내 한 줄로(다시 읽은 뒤 그대로 그린다)
        if (isChunkFailure(e)) throw e;
        failed.push(fk);
        pdfData.delete(fk);
        done += keys.size;
        continue;
      }
      try {
        for (const [key, n] of keys) {
          if (done) show();
          const page = await r.rasterPage(opened.pdf, n, max, pdfKeyHidden(key)).catch(() => null);
          done++;
          if (!page) continue;
          bitmaps.get(key)?.close();
          bitmaps.set(key, page.bitmap);
          pixelCache.delete(key);
          urlCache.delete(key);
          app.view.renderer.setImage(key, page.bitmap);
          app.imageKeys.add(key);
          app.pdfPages.set(key, [page.width, page.height]);
          rendered++;
        }
      } finally {
        void opened.close();
      }
    }
  } catch (e) {
    // 조각 받기 실패는 영어 원문 대신 이미 있는 안내 글 한 줄(412차 — openerror.ts failureLine)
    app.cmd.print(failureLine(e, (m) => `PDF를 그리지 못했습니다: ${m}`), 'err');
  } finally {
    app.ui.setBusy(null);
  }
  if (rendered) await showImages(app, new Set(want.keys()));
  return { rendered, failed };
}

const pixelCache = new Map<string, { w: number; h: number; rgb: Uint8Array; alpha: Uint8Array | null }>();
const urlCache = new Map<string, string>();

function canvasOf(b: ImageBitmap): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = b.width;
  c.height = b.height;
  c.getContext('2d')!.drawImage(b, 0, 0);
  return c;
}

/** 출력용 화소(RGB, 투명하면 알파). 연결하지 않은 이미지는 null */
export function imagePixels(key: string): { w: number; h: number; rgb: Uint8Array; alpha: Uint8Array | null } | null {
  const hit = pixelCache.get(key);
  if (hit) return hit;
  const b = bitmaps.get(key);
  if (!b) return null;
  const d = canvasOf(b).getContext('2d')!.getImageData(0, 0, b.width, b.height).data;
  const n = b.width * b.height;
  const rgb = new Uint8Array(n * 3);
  let alpha: Uint8Array | null = null;
  for (let i = 0; i < n; i++) {
    rgb[i * 3] = d[i * 4]!;
    rgb[i * 3 + 1] = d[i * 4 + 1]!;
    rgb[i * 3 + 2] = d[i * 4 + 2]!;
    if (d[i * 4 + 3]! < 255) {
      if (!alpha) alpha = new Uint8Array(n).fill(255);
      alpha[i] = d[i * 4 + 3]!;
    }
  }
  const out = { w: b.width, h: b.height, rgb, alpha };
  pixelCache.set(key, out);
  return out;
}

/** 열린 도면과 상관없는 그림을 출력하는 동안만 둔다(보낼 묶음의 PDF — 795차). 열쇠는 다른 그림과 겹치지 않아야 한다. bitmap이 null이면 치운다 */
export function lendImage(key: string, bitmap: ImageBitmap | null): void {
  bitmaps.get(key)?.close();
  pixelCache.delete(key);
  if (bitmap) bitmaps.set(key, bitmap);
  else bitmaps.delete(key);
}

/** SVG용 data URL(PNG) */
export function imageDataUrl(key: string): string | null {
  const hit = urlCache.get(key);
  if (hit) return hit;
  const b = bitmaps.get(key);
  if (!b) return null;
  const url = canvasOf(b).toDataURL('image/png');
  urlCache.set(key, url);
  return url;
}

/** 그래픽 문맥을 되찾으면 텍스처를 다시 올린다 */
export function reuploadImages(app: App): void {
  for (const [k, b] of bitmaps) app.view.renderer.setImage(k, b);
}

function pickFiles(folder: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', multiple: true, style: 'display:none' }) as HTMLInputElement;
    if (folder) input.setAttribute('webkitdirectory', '');
    input.addEventListener('change', () => {
      resolve([...(input.files ?? [])]);
      input.remove();
    });
    input.addEventListener('cancel', () => {
      resolve([]);
      input.remove();
    });
    document.body.append(input);
    input.click();
  });
}

/** 문서를 연 뒤: 찾지 못한 참조 안내 */
export async function noteMissingRefs(app: App, st: DocState): Promise<void> {
  syncXrefLayers(app, st);
  expandXrefBounds(app, st);
  // 이미 연결한 PDF의 다른 페이지를 이 도면이 쓰면 그린다
  if (pdfData.size) await renderPdfPages(app);
  const miss = allRefs(app, st).filter((r) => !r.found);
  if (!miss.length) return;
  const n = (k: RefItem['kind']) => miss.filter((r) => r.kind === k).length;
  const parts = [n('xref') && `외부 참조 ${n('xref')}개`, n('image') && `이미지 ${n('image')}개`, n('pdf') && `PDF 참고 ${n('pdf')}개`].filter(Boolean);
  app.cmd.print(`참고: ${parts.join(', ')}의 파일을 찾지 못했습니다. EXTERNALREFERENCES(XR)에서 파일이 있는 폴더를 고르면 표시합니다.`);
}

/**
 * 고른 파일 가운데 이 도면이 찾는 이름의 것을 잇는다. 이은 참조가 다시 찾는 외부 참조 · 이미지 · PDF도 같은 선택에서, 앞서 골랐던 파일에서도 찾는다
 * (767차 — 전에는 한 번에 고르지 않으면 참조 안의 그림을 찾지 않았다)
 */
export async function linkPicked(app: App, st: DocState, files: File[]) {
  const pool = new Map(offered);
  for (const f of files) if (/\.(dwg|dxf|pdf|tiff?|jp2|ecw|mrsid|sid)$/i.test(f.name) || IMAGE_EXT.test(f.name)) pool.set(f.name.toLowerCase(), f);
  offered.clear();
  const img = { linked: [] as string[], unsupported: [] as string[], failed: [] as string[] };
  const pdf = { linked: [] as string[], failed: [] as string[] };
  const x: string[] = [];
  for (let i = 0; i <= MAX_NEST; i++) {
    const next: File[] = [];
    for (const { key } of allRefs(app, st)) {
      const f = pool.get(key);
      if (f) next.push(f);
      pool.delete(key);
    }
    if (!next.length) break;
    const a = await linkImageFiles(app, next);
    pushAll(img.linked, a.linked);
    pushAll(img.unsupported, a.unsupported);
    pushAll(img.failed, a.failed);
    pushAll(x, await linkXrefFiles(app, next));
    const b = await linkPdfFiles(app, next);
    pushAll(pdf.linked, b.linked);
    pushAll(pdf.failed, b.failed);
  }
  for (const [k, f] of pool) offered.set(k, f);
  return { img, x, pdf };
}

export function registerRefCommands(app: App): void {
  const prevRestore = app.view.onRestore;
  app.view.onRestore = () => {
    prevRestore?.();
    reuploadImages(app);
    for (const x of xrefFiles.values()) x.scene.reupload(app.view.renderer);
    reuploadXrefLt(app.view.renderer);
  };
  app.view.xrefPlacements = (st, list, visible, vpFrozen, lt) => xrefPlacements(st, list, visible, vpFrozen, lt);
  app.register({
    name: 'EXTERNALREFERENCES',
    aliases: ['XR', 'ER', 'XREF', 'IMAGE'],
    title: '외부 참조',
    run(ctx) {
      const st = app.active!;
      const refs = allRefs(app, st);
      const kindName = { image: '래스터 이미지', xref: 'DWG 참조', pdf: 'PDF 참고' } as const;
      const body = h(
        'div',
        {},
        h('p', {}, '도면이 쓰는 외부 파일입니다. 브라우저는 도면에 적힌 경로를 열 수 없으니, 파일이 있는 폴더나 파일을 고르면 같은 이름의 파일을 찾아 연결합니다. 파일은 서버로 보내지 않습니다.'),
        refs.length
          ? h(
              'table',
              { class: 'grid' },
              h('thead', {}, h('tr', {}, h('th', {}, '참조 이름'), h('th', {}, '종류'), h('th', {}, '상태'), h('th', {}, '저장된 경로'))),
              h(
                'tbody',
                {},
                ...refs.map((r) =>
                  h(
                    'tr',
                    {
                      oncontextmenu: (ev: Event) => {
                        const items = r.nested ? [] : (refHooks.rowMenu?.(r, () => back.remove()) ?? []);
                        if (!items.length) return;
                        ev.preventDefault();
                        const m = ev as MouseEvent;
                        showMenu(m.clientX, m.clientY, items);
                        // 대화상자 위에 보이게
                        const el = document.body.lastElementChild as HTMLElement | null;
                        if (el?.classList.contains('menu')) el.style.zIndex = '80';
                      },
                    },
                    // 참조 이름·경로는 도면 글(104차 — 옮기지 않는다)
                    h('td', { translate: 'no' }, r.name),
                    h('td', {}, kindName[r.kind]),
                    h('td', { style: r.found ? '' : 'color:var(--danger)' }, r.found ? '로드됨' : '찾을 수 없음'),
                    h('td', { style: 'color:var(--text-dim);word-break:break-all', translate: 'no' }, r.path),
                  ),
                ),
              ),
            )
          : h('div', { style: 'color:var(--text-dim)' }, '이 도면은 외부 파일을 쓰지 않습니다.'),
      );
      const load = async (folder: boolean) => {
        const files = await pickFiles(folder);
        if (!files.length) return;
        const { img, x, pdf } = await linkPicked(app, st, files);
        const names = [...img.linked, ...x, ...pdf.linked];
        const n = names.length;
        ctx.print(n ? `파일 ${n}개를 연결했습니다: ${names.slice(0, 6).map(ft).join(', ')}${n > 6 ? ' …' : ''}` : '이 도면이 찾는 이름의 파일이 없습니다.', n ? undefined : 'err');
        if (pdf.failed.length) ctx.print(`참고: ${pdf.failed.slice(0, 4).map(ft).join(', ')}은(는) 읽을 수 없는 PDF입니다(암호가 걸렸거나 손상됨).`, 'err');
        // 받는 형식인데 풀지 못한 그림(깨진 파일)은 형식 참고가 아니라 연결 실패 — 휴대폰 보기·IMAGEATTACH와 같은 글(274차)
        for (const name of img.failed) ctx.print(`${ft(name)}: 이미지를 연결하지 못했습니다.`, 'err');
        if (img.unsupported.length) ctx.print(`참고: ${img.unsupported.slice(0, 4).map(ft).join(', ')}은(는) 이 브라우저가 읽을 수 없는 이미지 형식입니다(PNG·JPEG·GIF·BMP·WebP만).`);
        if (n) toast(`외부 파일 ${n}개를 연결했습니다.`, 'info', 3000);
      };
      const back = dialog('외부 참조', body, [
        { label: '파일 고르기…', run: () => void load(false) },
        { label: '폴더 고르기…', primary: true, run: () => void load(true) },
      ]);
    },
  });
}
