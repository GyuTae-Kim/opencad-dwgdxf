/**
 * 「파일로 쓰고 다시 읽어도 같은 도면」 시험의 공용 틀(715차): 모델 칸마다 기본이 아닌 값을 넣은 합성 도면과, 두 문서의 칸을 하나하나 견주는 함수.
 * 다른 왕복 시험(tests/dwg/writer.test.ts·tests/dxf/writer.roundtrip.test.ts)은 도형의 요약·도형 칸을 견주고 값이 대부분 기본값이라,
 * 머리말 변수·표 레코드·배치·객체 칸과 기본이 아닌 값은 여기서 본다.
 */
import { packBulge, packLw } from '../../src/core/lwpoly';
import { pack3 } from '../../src/core/flat3';
import { packEdges } from '../../src/core/hatchedges';
import { packMesh } from '../../src/core/meshdata';
import { packPoly } from '../../src/core/polyverts';
import { DIM_VAR_DEFAULTS } from '../../src/core/dimvars';
import type { AttribEntity, BlockDef, CadDocument, CadObject, DictionaryObject, Entity, GroupObject, HeaderValue, InsertEntity, Layout, MTextEntity, TableEntity, TextEntity, XData } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { decodeCadEscapes } from '../../src/core/codepage';
import { finalizeDocument } from '../../src/core/finalize';
import { createNewDocument } from '../../src/core/newdoc';
import { type Overrides, applyOverrides } from '../../src/edit/annot/override';
import { readHyperlink, withHyperlink } from '../../src/edit/hyperlink';
import { dictVarOps, readDictVar } from '../../src/edit/annoscale';
import { DEFAULT_HEADER, HEADER_VARS } from '../../src/io/dxf/headervars';
import { writeDxf } from '../../src/io/dxf/writer';
import { EditSession, applyOps } from '../../src/edit/session';
import { LOCK_CONTENT, LOCK_FORMAT, type TableData, createTable, mergeCells, setAlign, setFill, setLock, setText, setTextColor, setTextHeight, setTextStyle } from '../../src/edit/table/model';
import { type TableStyle, defaultTableStyle } from '../../src/edit/table/style';
import { addTableOps, saveTableStyleOps } from '../../src/edit/table/ops';
import { tableFromEntity } from '../../src/edit/table/entity';
import { varField } from '../../src/edit/field/code';
import { applyTemplate, fieldTemplate } from '../../src/edit/field/store';
import { dynProperties, dynSetOps } from '../../src/edit/dynblock';
import { dynFixture, loadDyn } from '../dynblock/fixture';

const p = (x: number, y: number, z = 0) => ({ x, y, z });

/** 문서마다 다르거나 쓰기가 정하는 변수(파일 판·핸들 씨앗·시각 …)와 값이 이름·핸들인 변수 — 아래에서 따로 넣거나 견주지 않는다 */
export const HEADER_SKIP = new Set(['$ACADVER', '$ACADMAINTVER', '$DWGCODEPAGE', '$HANDSEED', '$REQUIREDVERSIONS', '$FINGERPRINTGUID', '$VERSIONGUID', '$CMATERIAL', '$INTERFEREOBJVS', '$INTERFEREVPVS', '$HANDLING']);

const NAMES: Record<string, string> = {
  $TEXTSTYLE: '기울임',
  $CLAYER: '벽',
  $CELTYPE: 'GASLINE',
  $DIMSTYLE: '내치수',
  $DIMTXSTY: '기울임',
  $DIMBLK: 'ARW',
  $DIMBLK1: 'ARW1',
  $DIMBLK2: 'ARW2',
  $DIMLDRBLK: 'ARW1',
  $DIMLTYPE: 'GASLINE',
  $DIMLTEX1: 'GASLINE',
  $DIMLTEX2: 'DASHED',
  $CMLSTYLE: '벽선',
  $UCSBASE: '기준',
  $UCSNAME: '기준',
  $PUCSNAME: '기준',
  $PUCSBASE: '기준',
  $UCSORTHOREF: '기준',
  $PUCSORTHOREF: '기준',
};

/** 머리말 변수마다 기본이 아닌 값(참조서 범위 안) */
export function headerSample(name: string, code: number, dims: number, i: number): HeaderValue | undefined {
  if (HEADER_SKIP.has(name)) return undefined;
  if (NAMES[name]) return NAMES[name]!;
  if (/UCS[XY]DIR$/.test(name)) return /XDIR$/.test(name) ? p(0, 1) : p(-1, 0);
  if (dims === 2) return { x: i + 0.5, y: i * 2 + 0.25 };
  if (dims === 3) return p(i + 0.5, i * 2 + 0.25, i / 4);
  if (name.startsWith('$TD')) return name === '$TDINDWG' || name === '$TDUSRTIMER' ? 12.25 : 2460000.5 + i / 8;
  const d = DEFAULT_HEADER[name];
  if (code === 1 || code === 2 || code === 3 || code === 6 || code === 7 || code === 8) return name === '$DIMPOST' ? '<>㎜' : name === '$DIMAPOST' ? '[]in' : `값${i}`;
  if (code === 40 || code === 50) return (typeof d === 'number' ? d : 0) + 1.25 + i / 64;
  const FIX: Record<string, number> = {
    $CECOLOR: 3, $CELWEIGHT: 35, $CEPSNTYPE: 1, $DIMLWD: 25, $DIMLWE: 18, $ANGDIR: 1, $PDMODE: 34, $LUNITS: 4, $LUPREC: 3, $AUNITS: 2, $AUPREC: 5, $INSUNITS: 6, $MEASUREMENT: 0, $TREEDEPTH: 3010,
    $DIMCLRD: 1, $DIMCLRE: 2, $DIMCLRT: 3, $DIMDSEP: 46, $TIMEZONE: 9000, $DIMZIN: 12, $DIMTZIN: 4, $DIMALTZ: 8, $DIMALTTZ: 4, $SPLINETYPE: 5, $SURFTYPE: 5, $OBSCOLOR: 4, $INTERSECTIONCOLOR: 5, $INTERFERECOLOR: 6,
    $DIMTFILL: 2, $DIMTFILLCLR: 4, $SORTENTS: 96, $DIMUPT: 1, $JOINSTYLE: 1, $ENDCAPS: 2, $DIMASSOC: 1, $MAXACTVP: 48, $SHADEDGE: 1, $SHADEDIF: 60, $DIMLUNIT: 4, $DIMALTU: 4, $DIMAUNIT: 1, $XCLIPFRAME: 1, $DWFFRAME: 1, $DGNFRAME: 1,
    $TILEMODE: 0, $LOFTPARAM: 3,
  };
  if (name in FIX) return FIX[name]!;
  return d === 0 ? 1 : d === 1 ? 0 : typeof d === 'number' ? d + 1 : 1;
}

/** 치수 변수마다 기본이 아닌 값 */
export function dimSample(k: string, i: number): number | string {
  const n = NAMES[`$${k}`];
  if (n) return n;
  const def = HEADER_VARS.find(([x]) => x === `$${k}`);
  const v = def ? headerSample(def[0], def[1], def[2], i) : undefined;
  if (typeof v === 'number' || typeof v === 'string') return v;
  const d = DIM_VAR_DEFAULTS[k];
  return typeof d === 'string' ? `값${i}` : (d ?? 0) + 1 + i / 64;
}

const EVEN_DIM = new Set(['DIMALTMZF', 'DIMALTMZS', 'DIMMZF', 'DIMMZS', 'DIMUNIT', 'DIMFIT']);

/** 치수 재지정: 앱처럼 값과 DSTYLE 확장 자료를 함께 */
const overridden = <T extends object>(e: T, ov: Overrides): T => applyOverrides(e as T & { overrides?: Overrides; xdata?: XData[] }, ov);

export interface FullDoc {
  doc: CadDocument;
  /** 핸들 → 사람이 읽는 이름(차이 글에 쓴다) */
  label: Map<string, string>;
}

/** 모든 칸에 기본이 아닌 값을 넣은 도면 */
export function fullDocument(): FullDoc {
  const doc = createNewDocument('metric');
  const label = new Map<string, string>();
  let seq = 0x9000;
  const h = (name = ''): string => {
    const x = (seq++).toString(16).toUpperCase();
    if (name) label.set(x, name);
    return x;
  };
  const root = doc.objects.get(doc.rootDictionary!) as DictionaryObject;
  const obj = (o: object): void => {
    const x = o as CadObject;
    doc.objects.set(x.handle, x);
  };
  const dictOf = (name: string): DictionaryObject => {
    const d = root.entries.get(name);
    if (d) return doc.objects.get(d) as DictionaryObject;
    const nh = h(name);
    root.entries.set(name, nh);
    const o: DictionaryObject = { type: 'DICTIONARY', handle: nh, owner: root.handle, reactors: [root.handle], entries: new Map(), hardOwner: false, cloning: 1 };
    obj(o);
    return o;
  };

  // --- 표
  doc.appIds.set('MYAPP', { name: 'MYAPP', handle: h(), flags: 0 });
  const xdata = [{ app: 'MYAPP', items: [{ code: 1000, value: '한글 값' }, { code: 1070, value: 7 }, { code: 1071, value: 70000 }, { code: 1040, value: 1.5 }, { code: 1010, value: p(1, 2, 3) }, { code: 1003, value: '벽' }, { code: 1005, value: '10' }] }];
  const italic = h();
  doc.textStyles.set('기울임', { name: '기울임', handle: italic, flags: 0, height: 3.5, widthFactor: 0.8, oblique: 0.25, generation: 2, lastHeight: 7, font: 'romans.shx', bigFont: 'whgtxt.shx', xdata });
  doc.textStyles.set('굴림', { name: '굴림', handle: h(), flags: 0, height: 0, widthFactor: 1.2, oblique: 0, generation: 4, lastHeight: 2.5, font: 'gulim.ttc', bigFont: '', fontFamily: '굴림', fontFlags: 0x3000000 | 34, xdata: [{ app: 'ACAD', items: [{ code: 1000, value: '굴림' }, { code: 1071, value: 0x3000000 | 34 }] }] });
  const shapeStyle = h();
  doc.textStyles.set(`*SHAPE:${shapeStyle}`, { name: '', handle: shapeStyle, flags: 1, height: 0, widthFactor: 1, oblique: 0, generation: 0, lastHeight: 0.2, font: 'ltypeshp.shx', bigFont: '' });
  const dash = (length: number, extra: object = {}) => ({ length, flags: 0, scale: 1, rotation: 0, offset: { x: 0, y: 0 }, ...extra });
  doc.linetypes.set('DASHED', { name: 'DASHED', handle: h(), flags: 0, description: '__ __ __', patternLength: 0.75, elements: [dash(0.5), dash(-0.25)] });
  doc.linetypes.set('GASLINE', { name: 'GASLINE', handle: h(), flags: 0, description: '가스 ----GAS----', patternLength: 0.95, elements: [dash(0.5), dash(-0.2, { flags: 2, text: 'GAS', styleHandle: italic, scale: 0.1, rotation: 0.1, offset: { x: -0.1, y: -0.05 } }), dash(-0.25)], xdata });
  doc.linetypes.set('FENCE', { name: 'FENCE', handle: h(), flags: 0, description: '울타리 ----0-----', patternLength: 1.45, elements: [dash(0.25), dash(-0.1, { flags: 5, shapeNumber: 132, styleHandle: shapeStyle, scale: 0.1, rotation: 0.2, offset: { x: -0.1, y: 0.02 } }), dash(-0.1), dash(1), dash(0)] });
  doc.layers.set('벽', { name: '벽', handle: h(), flags: 0, color: { aci: 1 }, off: false, frozen: false, locked: false, linetype: 'DASHED', lineweight: 50, plot: true, transparency: 128, description: '벽 도면층', xdata });
  doc.layers.set('트루', { name: '트루', handle: h(), flags: 4, color: { aci: 170, rgb: 0x3366cc }, off: true, frozen: false, locked: true, linetype: 'Continuous', lineweight: 0, plot: false, transparency: 255 });
  doc.layers.set('색상표', { name: '색상표', handle: h(), flags: 1, color: { aci: 10, rgb: 0xef3340, name: 'PANTONE+ Solid Coated$PANTONE Red 032 C' }, off: false, frozen: true, locked: false, linetype: 'GASLINE', lineweight: 211, plot: true, transparency: 25 });
  const arrow = (name: string): void => {
    const rec = h(name);
    const b: BlockDef = { name, handle: h(), recordHandle: rec, basePoint: p(0, 0), flags: 0, layer: '0', endHandle: h(), entities: [{ ...entityDefaults(), type: 'LINE', handle: h(), owner: rec, start: p(0, 0), end: p(-1, 0) } as Entity] };
    doc.blocks.set(tableKey(name), b);
    doc.blockRecords.set(tableKey(name), { name, handle: rec, flags: 0, insertUnits: 0, explodable: true, scalable: false });
  };
  for (const n of ['ARW', 'ARW1', 'ARW2']) arrow(n);
  const vars: Record<string, number | string> = {};
  Object.keys(DIM_VAR_DEFAULTS).forEach((k, i) => {
    if (!EVEN_DIM.has(k)) vars[k] = dimSample(k, i);
  });
  doc.dimStyles.set('내치수', { name: '내치수', handle: h(), flags: 0, vars, xdata });
  Object.assign(doc.vports[0]!, { center: { x: 11, y: 12 }, snapBase: { x: 1, y: 2 }, snapSpacing: { x: 3, y: 4 }, gridSpacing: { x: 5, y: 6 }, viewDirection: p(1, 1, 1), viewTarget: p(7, 8, 9), height: 123, aspect: 1.5, lensLength: 35, twist: 0.5, snapStyle: 1, snapIsoPair: 2 });
  doc.views.set('상세', { name: '상세', handle: h(), flags: 0, center: { x: 10, y: 20 }, width: 30, height: 40, viewDirection: p(0, 0, 1), viewTarget: p(1, 2, 3), twist: 0.25, renderMode: 2, projection: { viewMode: 6, lensLength: 35, frontClip: 5, backClip: -5 }, xdata });
  doc.ucs.set('기준', { name: '기준', handle: h(), flags: 0, origin: p(5, 6, 7), xAxis: p(0, 1), yAxis: p(-1, 0), elevation: 2.5, xdata });

  // --- 블록
  const blkRec = h('문');
  const text = { height: 2.5, rotation: 0.1, widthFactor: 0.9, oblique: 0.15, style: '기울임', generation: 2 };
  const attdef = { ...entityDefaults(), type: 'ATTDEF', handle: h('속성 정의'), owner: blkRec, ...text, insert: p(1, 2), alignPoint: p(3, 4), text: '기본값', halign: 1, valign: 2, tag: '번호', prompt: '번호를 입력', attFlags: 4, lockPosition: true } as AttribEntity;
  // 여러 줄 속성(R2018 끼운 MTEXT — 옛 판은 ACAD_MLATT 기록, io/mlattr-write.ts). 끼운 MTEXT의 공통 칸은 속성과 같다(읽을 때 속성의 칸을 쓴다)
  const multiline = (type: 'ATTDEF' | 'ATTRIB', handle: string, owner: string, value: string, extra: object = {}): AttribEntity => {
    const base = { ...entityDefaults(), handle, owner, layer: '벽', color: { aci: 3 } };
    const mtext = { ...base, owner: undefined, type: 'MTEXT', insert: p(5, 6), height: 2.5, width: 30, rectHeight: 0, attachment: 1, drawingDirection: 5, text: value, style: '기울임', direction: p(0, 1), rotation: 0, lineSpacingStyle: 2, lineSpacingFactor: 1.25, backgroundFlags: 1 | 16, backgroundColor: { aci: 170, rgb: 0x3366cc }, backgroundScale: 1.25 } as unknown as MTextEntity;
    return { ...base, type, insert: p(5, 3.5), alignPoint: p(5, 6), height: 2.5, text: '', rotation: Math.PI / 2, widthFactor: 1, oblique: 0, style: '기울임', generation: 0, halign: 0, valign: 3, tag: '메모', attFlags: 0, mtext, ...extra } as AttribEntity;
  };
  const mlattdef = multiline('ATTDEF', h('여러 줄 속성 정의'), blkRec, '첫 줄\\P둘째 줄', { prompt: '메모를 입력', lockPosition: true });
  const blk: BlockDef = {
    name: '문',
    handle: h(),
    recordHandle: blkRec,
    basePoint: p(1, 2, 3),
    flags: 2,
    layer: '벽',
    endHandle: h(),
    description: '문짝 블록',
    entities: [{ ...entityDefaults(), type: 'LINE', handle: h('블록 안 선'), owner: blkRec, layer: '벽', color: { aci: 0 }, linetype: 'ByBlock', lineweight: -2, transparency: -2, start: p(0, 0), end: p(10, 0) } as Entity, attdef, mlattdef],
  };
  doc.blocks.set(tableKey(blk.name), blk);
  doc.blockRecords.set(tableKey(blk.name), { name: blk.name, handle: blkRec, flags: 0, insertUnits: 4, explodable: false, scalable: true, xdata });

  // --- 객체
  const mlDict = dictOf('ACAD_MLINESTYLE');
  const mls = h('벽선');
  mlDict.entries.set('벽선', mls);
  obj({ type: 'MLINESTYLE', handle: mls, owner: mlDict.handle, reactors: [mlDict.handle], name: '벽선', flags: 1 | 2 | 16 | 1024, description: '벽 여러 줄', fillColor: { aci: 30 }, startAngle: 1, endAngle: 2, elements: [{ offset: 1, color: { aci: 1 }, linetype: 'DASHED' }, { offset: 0, color: { aci: 170, rgb: 0x3366cc }, linetype: 'BYLAYER' }, { offset: -1.5, color: { aci: 0 }, linetype: 'BYBLOCK' }] });
  const mldDict = dictOf('ACAD_MLEADERSTYLE');
  const mld = h('내지시선');
  mldDict.entries.set('내지시선', mld);
  obj({
    type: 'MLEADERSTYLE', handle: mld, owner: mldDict.handle, reactors: [mldDict.handle], name: '내지시선', contentType: 1, leaderLineType: 2, leaderLineColor: { aci: 1 }, leaderLineWeight: 25, landing: false, doglegLength: 3, arrowHeadHandle: doc.blockRecords.get('ARW')!.handle,
    arrowSize: 5, textStyleHandle: italic, textHeight: 6, textColor: { aci: 3 }, landingGap: 1.5, scale: 2, blockHandle: blkRec,
  });
  const scDict = dictOf('ACAD_SCALELIST');
  const scale = h('축척 1:75');
  scDict.entries.set('X1', scale);
  obj({ type: 'SCALE', handle: scale, owner: scDict.handle, reactors: [scDict.handle], name: '1:75', paperUnits: 1, drawingUnits: 75, unitScale: false });
  const imgDict = dictOf('ACAD_IMAGE_DICT');
  const imgDef = h('이미지 정의');
  imgDict.entries.set('photo', imgDef);
  obj({ type: 'IMAGEDEF', handle: imgDef, owner: imgDict.handle, reactors: [imgDict.handle], fileName: '사진/photo.png', imageSize: { x: 640, y: 480 }, pixelSize: { x: 0.25, y: 0.5 }, loaded: true, resolutionUnits: 2 });
  const pdfDict = dictOf('ACAD_PDFDEFINITIONS');
  const pdfDef = h('PDF 정의');
  pdfDict.entries.set('도면 - 2', pdfDef);
  obj({ type: 'PDFDEFINITION', handle: pdfDef, owner: pdfDict.handle, reactors: [pdfDict.handle], fileName: '도면.pdf', name: '2' });
  const user = dictOf('MYDICT');
  user.cloning = 2;
  user.hardOwner = true;
  const rec = h('XRECORD');
  user.entries.set('자료', rec);
  obj({ type: 'XRECORD', handle: rec, owner: user.handle, reactors: [user.handle], cloning: 3, data: [{ code: 1, value: '글 값' }, { code: 40, value: 2.25 }, { code: 70, value: 12 }, { code: 90, value: 70000 }, { code: 290, value: 1 }, { code: 10, value: 1 }, { code: 20, value: 2 }, { code: 30, value: 3 }, { code: 330, value: blkRec }] });

  // --- 도형
  const entH: string[] = [];
  const ms = doc.blocks.get(MODEL_SPACE)!;
  const ps = doc.blocks.get(PAPER_SPACE)!;
  const common = { layer: '벽', linetype: 'GASLINE', color: { aci: 170, rgb: 0x123456 }, lineweight: 35, ltscale: 2.5, transparency: 128 };
  const add = (name: string, e: object, to = ms): string => {
    const x = { ...entityDefaults(), ...common, handle: h(name), owner: to.recordHandle, ...e } as Entity;
    if (x.type === 'INSERT') for (const a of x.attribs) a.owner = x.handle;
    to.entities.push(x);
    entH.push(x.handle);
    return x.handle;
  };
  const ext = p(0, 0, -1);
  // 특성 꼴(선 하나에 한 가지씩)
  const ln = { type: 'LINE', start: p(0, 0, 1), end: p(100, 50, 2) };
  add('선(모두)', { ...ln, thickness: 3, extrusion: p(0, 1, 0), xdata: withHyperlink(xdata, { url: 'https://example.com/가', description: '설명', location: '도면 1' }), hyperlink: { url: 'https://example.com/가', description: '설명', location: '도면 1' } });
  add('선(ByBlock)', { ...ln, color: { aci: 0 }, linetype: 'ByBlock', lineweight: -2, transparency: -2 });
  add('선(ByLayer)', { ...ln, color: { aci: 256 }, linetype: 'ByLayer', lineweight: -1, transparency: -1, ltscale: 1, invisible: true });
  add('선(색상표·0%)', { ...ln, color: { aci: 10, rgb: 0xef3340, name: 'PANTONE+ Solid Coated$PANTONE Red 032 C' }, lineweight: -3, transparency: 255 });
  add('선(90%)', { ...ln, color: { aci: 7 }, lineweight: 0, transparency: 25 });
  add('점', { type: 'POINT', position: p(1, 2, 3), angle: 0.5, thickness: 2, extrusion: ext });
  add('원', { type: 'CIRCLE', center: p(10, 10, 4), radius: 7.5, thickness: 2, extrusion: ext });
  add('호', { type: 'ARC', center: p(30, 10, 4), radius: 5, startAngle: 5, endAngle: 2.5, thickness: -1, extrusion: ext });
  add('타원', { type: 'ELLIPSE', center: p(50, 10, 1), majorAxis: p(10, 3, 0), ratio: 0.4, startParam: 0.5, endParam: 4, extrusion: ext });
  add('폴리선(폭·볼록)', { type: 'LWPOLYLINE', ...packLw([{ x: 0, y: 0, bulge: 0.3, startWidth: 0, endWidth: 1 }, { x: 10, y: 0, bulge: -0.5, startWidth: 1, endWidth: 2 }, { x: 10, y: 10, bulge: 0, startWidth: 0.5, endWidth: 0.5 }]), closed: true, plinegen: true, constantWidth: 0, elevation: 3, thickness: 1, extrusion: ext });
  add('폴리선(고른 폭)', { type: 'LWPOLYLINE', ...packLw([{ x: 0, y: 0, bulge: 0, startWidth: 0, endWidth: 0 }, { x: 10, y: 0, bulge: 0, startWidth: 0, endWidth: 0 }]), closed: false, plinegen: false, constantWidth: 0.75, elevation: 0 });
  const poly = { type: 'POLYLINE', flags: 0, defaultStartWidth: 0, defaultEndWidth: 0, mCount: 0, nCount: 0, mDensity: 0, nDensity: 0, smoothType: 0, elevation: 0 };
  const pv = (x: number, y: number, z = 0, flags = 0, extra: object = {}) => ({ location: p(x, y, z), bulge: 0, startWidth: 0, endWidth: 0, flags, ...extra });
  add('2D 폴리선', { ...poly, kind: '2d', flags: 1 | 128, elevation: 2, defaultStartWidth: 0.5, defaultEndWidth: 0.25, thickness: 1.5, extrusion: ext, ...packPoly([pv(0, 0, 2, 0, { bulge: 0.4, startWidth: 0.5, endWidth: 0.1 }), pv(5, 1, 2), pv(10, 0, 2, 0, { startWidth: 0.2, endWidth: 0.3 })]) });
  add('2D 폴리선(곡선 맞춤)', { ...poly, kind: '2d', flags: 2, ...packPoly([pv(0, 0, 0, 2, { tangent: 0.5, bulge: 0.2 }), pv(5, 1, 0, 1, { bulge: 0.1 }), pv(10, 0, 0, 2, { tangent: 1.5 })]) });
  add('3D 폴리선', { ...poly, kind: '3d', flags: 8 | 1, ...packPoly([pv(0, 30, 1, 32), pv(10, 35, 2, 32), pv(20, 30, 3, 32)]) });
  add('폴리곤 메시', { ...poly, kind: 'mesh', flags: 16 | 1 | 32, mCount: 2, nCount: 2, smoothType: 0, ...packPoly([pv(0, 0, 0, 64), pv(0, 1, 0, 64), pv(1, 0, 1, 64), pv(1, 1, 1, 64)]) });
  add('폴리페이스', { ...poly, kind: 'polyface', flags: 64, mCount: 3, nCount: 1, ...packPoly([pv(0, 0, 0, 192), pv(1, 0, 0, 192), pv(0, 1, 0, 192), pv(0, 0, 0, 128, { faceIndices: [1, -2, 3] })]) });
  add('스플라인(유리)', { type: 'SPLINE', flags: 4 | 8, degree: 2, knots: [0, 0, 0, 1, 1, 1], controlVerts: pack3([p(0, 0), p(10, 20), p(20, 0)]), weights: [1, 0.5, 1], fitVerts: new Float64Array(0), knotTolerance: 1e-7, controlTolerance: 1e-6, fitTolerance: 1e-5, normal: p(0, 0, 1) });
  add('스플라인(맞춤점)', { type: 'SPLINE', flags: 1024 | 32 | 8, degree: 3, knots: [], controlVerts: new Float64Array(0), fitVerts: pack3([p(0, 0), p(5, 5), p(10, 0)]), startTangent: p(1, 1), endTangent: p(1, -1), knotTolerance: 1e-7, controlTolerance: 1e-7, fitTolerance: 1e-10, normal: p(0, 0, 1) });
  add('나선', { type: 'SPLINE', flags: 0, degree: 3, knots: [0, 0, 0, 0, 1, 1, 1, 1], controlVerts: pack3([p(10, 0, 0), p(10, 10, 1), p(-10, 10, 2), p(-10, 0, 3)]), fitVerts: new Float64Array(0), knotTolerance: 1e-7, controlTolerance: 1e-7, fitTolerance: 1e-10, helix: { axisBase: p(0, 0), start: p(10, 0), axis: p(0, 0, 1), radius: 8, turns: 0.5, turnHeight: 6, ccw: false, constrain: 2 } });
  add('구성선', { type: 'XLINE', base: p(1, 2, 3), direction: p(0.6, 0.8) });
  add('반직선', { type: 'RAY', base: p(1, 2, 3), direction: p(0, -1) });
  add('문자', { type: 'TEXT', ...text, insert: p(0, -10, 2), alignPoint: p(20, -15, 2), text: '가운데 ABC %%c10', halign: 1, valign: 3, thickness: 1, extrusion: ext });
  add('문자(맞춤)', { type: 'TEXT', ...text, insert: p(0, -25), alignPoint: p(40, -25), text: 'Fit', halign: 5, valign: 0 });
  add('여러 줄 문자', { type: 'MTEXT', insert: p(0, -40, 1), height: 2.5, width: 80, rectHeight: 30, attachment: 5, drawingDirection: 5, text: '긴 글 \\P둘째 {\\fArial|b1;굵게}', style: '기울임', direction: p(0, 1), rotation: 0, lineSpacingStyle: 2, lineSpacingFactor: 1.5, backgroundFlags: 1 | 16, backgroundColor: { aci: 170, rgb: 0x3366cc }, backgroundScale: 1.25 });
  add('여러 줄 문자(단)', { type: 'MTEXT', insert: p(0, -90), height: 2.5, width: 80, rectHeight: 30, attachment: 1, drawingDirection: 1, text: '한 줄\\P두 줄\\P세 줄\\P네 줄', style: 'Standard', direction: p(1, 0), rotation: 0, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5, columns: { type: 1, count: 2, width: 35, gutter: 10, autoHeight: false, flowReversed: false, heights: [] } });
  add('2D 솔리드', { type: 'SOLID', points: [p(0, 0, 2), p(5, 0, 2), p(0, 5, 2), p(5, 5, 2)], invisibleEdges: 0, thickness: 1, extrusion: ext });
  add('TRACE', { type: 'TRACE', points: [p(10, 0), p(15, 0), p(10, 5), p(15, 5)], invisibleEdges: 0, thickness: 2 });
  add('3D 면', { type: '3DFACE', points: [p(0, 0, 1), p(5, 0, 1), p(5, 5, 2), p(0, 5, 3)], invisibleEdges: 5 });
  add('블록 참조(속성)', { type: 'INSERT', block: '문', insert: p(30, 30, 1), scale: p(2, -3, 4), rotation: 0.5, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, extrusion: ext, attribs: [{ ...attdef, ...common, type: 'ATTRIB', prompt: undefined, handle: h('속성'), text: 'D-12', attFlags: 1 }, multiline('ATTRIB', h('여러 줄 속성'), '', '값 한 줄\\P값 두 줄', { lockPosition: true })] });
  add('블록 배열', { type: 'INSERT', block: '문', insert: p(60, 30), scale: p(1, 1, 1), rotation: 0.25, columnCount: 3, rowCount: 2, columnSpacing: 15, rowSpacing: 10, attribs: [] });
  // 치수 그림 블록(그림은 이 시험이 보지 않는다 — 선 하나)
  let dimNo = 0;
  const drawn = (): { block: string } => {
    const name = `*D${++dimNo}`;
    const rec = h(name);
    doc.blocks.set(name, { name, handle: h(), recordHandle: rec, basePoint: p(0, 0), flags: 1, layer: '0', endHandle: h(), entities: [{ ...entityDefaults(), type: 'LINE', handle: h(`${name} 선`), owner: rec, start: p(0, 0), end: p(1, 0) } as Entity] });
    doc.blockRecords.set(name, { name, handle: rec, flags: 0, insertUnits: 0, explodable: true, scalable: false });
    return { block: name };
  };
  const blockH = (n: string): string => doc.blockRecords.get(n)!.handle;
  const ltypeH = (n: string): string => doc.linetypes.get(n)!.handle;
  const dimOver: Overrides = { 140: 3.5, 178: 1, 41: 4, 3: '<>X', 344: blockH('ARW1'), 347: ltypeH('GASLINE'), 371: 30 };
  // 718차: R2007·R2010에 생긴 변수의 재지정(문자 채우기·색, 고정 길이 보조선, 꺾기 각도, 호 기호, 선종류, 문자 방향)
  const newOver: Overrides = { 49: 2.5, 50: 0.5, 69: 2, 70: 5, 90: 1, 290: 1, 294: 1, 345: ltypeH('GASLINE'), 346: ltypeH('DASHED') };
  const dim = { type: 'DIMENSION', dimStyle: '내치수', textMid: p(50, 75), defPoint: p(0, 0), defPoint2: p(0, 0), defPoint3: p(0, 0), defPoint4: p(0, 0), defPoint5: p(0, 0), text: '<>±0.1', measurement: 100, rotation: 0, obliqueAngle: 0, textRotation: 0.3, horizontalDirection: 0.2, attachment: 2, leaderLength: 0, lineSpacingStyle: 2, lineSpacingFactor: 1.25 };
  add('치수(회전)', overridden({ ...dim, ...drawn(), dimType: 32 | 128, defPoint: p(100, 80), defPoint2: p(0, 70), defPoint3: p(100, 70), rotation: 0.1, obliqueAngle: 1.2, flipArrow1: true }, dimOver));
  add('치수(정렬)', overridden({ ...dim, ...drawn(), dimType: 33, defPoint: p(100, 85), defPoint2: p(0, 70), defPoint3: p(100, 70), flipArrow2: true }, newOver));
  add('치수(각도)', { ...dim, ...drawn(), dimType: 34, defPoint: p(10, 10), defPoint2: p(0, 0), defPoint3: p(10, 0), defPoint4: p(0, 10), defPoint5: p(7, 7), measurement: 0.5, flipArrow1: true, flipArrow2: true });
  add('치수(3점 각도)', { ...dim, ...drawn(), dimType: 37, defPoint: p(7, 7), defPoint2: p(10, 0), defPoint3: p(0, 10), defPoint4: p(0, 0), measurement: 0.5 });
  add('치수(지름)', { ...dim, ...drawn(), dimType: 35, defPoint: p(0, 0), defPoint4: p(10, 0), leaderLength: 2, measurement: 10 });
  add('치수(반지름)', { ...dim, ...drawn(), dimType: 36, defPoint: p(50, 50), defPoint4: p(60, 50), leaderLength: 3, measurement: 10 });
  add('치수(세로좌표)', { ...dim, ...drawn(), dimType: 38 | 64, defPoint: p(0, 0), defPoint2: p(5, 5), defPoint3: p(15, 20), measurement: 5 });
  add('치수(호 길이)', { ...dim, ...drawn(), subtype: 'ARC_DIMENSION', dimType: 37, defPoint: p(80, 65), defPoint2: p(90, 50), defPoint3: p(80, 60), defPoint4: p(80, 50), measurement: 15.7, arc: { center: p(80, 50), start: p(90, 50), end: p(80, 60), startAngle: 0, endAngle: Math.PI / 2, partial: false }, flipArrow2: true });
  add('치수(꺾기 반지름)', { ...dim, ...drawn(), subtype: 'LARGE_RADIAL_DIMENSION', dimType: 36, defPoint: p(0, 0), defPoint2: p(5, 5), defPoint3: p(6, 6), defPoint4: p(10, 0), leaderLength: 0.7, measurement: 10 });
  const note = add('지시선 주석', { type: 'MTEXT', insert: p(22, 12), height: 2.5, width: 0, attachment: 1, drawingDirection: 1, text: '주석', style: 'Standard', direction: p(1, 0), rotation: 0, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 });
  const lead = add('지시선', overridden({ type: 'LEADER', dimStyle: '내치수', verts: pack3([p(0, 0), p(10, 10), p(20, 10)]), arrowHead: false, pathType: 1, creation: 0, hooklineDirection: 1, hookline: false, textHeight: 2.5, textWidth: 8, annotation: note, normal: p(0, 0, 1), horizontalDirection: p(1, 0), blockOffset: p(0, 0), annotationOffset: p(1, 2) }, { 41: 4, 341: blockH('ARW2') }));
  (ms.entities.find((e) => e.handle === note) as Entity).reactors = [lead];
  add('공차', overridden({ type: 'TOLERANCE', dimStyle: '내치수', insert: p(0, 250, 1), text: '{\\Fgdt;j}%%v0.1%%v', direction: p(0, 1) }, { 140: 3.5 }));
  const mleader = {
    type: 'MULTILEADER', styleHandle: mld, leaderLineType: 2, leaderLineColor: { aci: 1 }, leaderLineTypeHandle: doc.linetypes.get('DASHED')!.handle, leaderLineWeight: 25, landing: false, dogleg: true, doglegLength: 6, arrowHeadHandle: doc.blockRecords.get('ARW')!.handle, arrowSize: 5,
    contentType: 2, textStyleHandle: italic, textColor: { aci: 3 }, textFrame: true, blockColor: { aci: 0 }, blockScale: p(1, 1, 1), blockRotation: 0, blockConnection: 0, scale: 2,
  };
  const ctx = {
    scale: 2, contentBase: p(40, 110), textHeight: 4, arrowSize: 5, landingGap: 1.5, basePoint: p(40, 110), baseDirection: p(1, 0), baseVertical: p(0, 1), normal: p(0, 0, 1),
    leaders: [
      { lastLeaderPoint: p(38, 110), doglegVector: p(1, 0), doglegLength: 6, hasLastPoint: true, hasDogleg: true, index: 0, attachmentDirection: 0, lines: [{ vertices: [p(20, 90), p(25, 95)], index: 0, color: { aci: 5 }, breaks: [{ start: p(21, 91), end: p(22, 92) }] }, { vertices: [p(20, 80)], index: 1 }] },
    ],
  };
  add('다중 지시선(문자)', { ...mleader, context: { ...ctx, text: { text: '지시선 {\\C1;문자}', location: p(46, 112), direction: p(1, 0), normal: p(0, 0, 1), rotation: 0, width: 30, height: 4, lineSpacingFactor: 1.5, lineSpacingStyle: 2, color: { aci: 3 }, attachment: 2, flowDirection: 1, styleHandle: italic, backgroundFill: true, backgroundColor: { aci: 170, rgb: 0x3366cc }, backgroundScale: 1.25 } } });
  add('다중 지시선(블록)', {
    ...mleader, contentType: 1, blockHandle: blkRec, blockColor: { aci: 4 }, blockScale: p(2, 2, 2), blockRotation: 0.5, blockConnection: 1,
    context: { ...ctx, block: { blockHandle: blkRec, location: p(50, 110), normal: p(0, 0, 1), scale: p(2, 2, 2), rotation: 0.5, color: { aci: 4 }, matrix: [2, 0, 0, 50, 0, 2, 0, 110, 0, 0, 2, 0, 0, 0, 0, 1] } },
    blockAttributes: [{ attdefHandle: attdef.handle, index: 1, width: 3, text: '속성 값' }],
  });
  const hb = { type: 'HATCH', patternType: 1, patternAngle: 0, patternScale: 1, patternDouble: false, elevation: 2, pixelSize: 0, seedPoints: [{ x: 1, y: 1 }], associative: false, hatchStyle: 0, patternLines: [], extrusion: ext };
  const sq = (x: number, y: number, s: number) => packBulge([{ x, y, bulge: 0 }, { x: x + s, y, bulge: 0.4 }, { x: x + s, y: y + s, bulge: 0 }, { x, y: y + s, bulge: 0 }]);
  const border = add('해치 경계', { type: 'CIRCLE', center: p(200, 0), radius: 10 });
  const assoc = add('해치(무늬·구멍·연관)', {
    ...hb, patternName: 'ANSI37', solid: false, patternType: 1, patternAngle: 0.5, patternScale: 2, patternDouble: true, associative: true, hatchStyle: 1,
    patternLines: [{ angle: 0.5, base: { x: 1, y: 2 }, offset: { x: -2.2, y: 2.2 }, dashes: [1, -0.5, 0, -0.5] }],
    paths: [
      { flags: 1 | 16, edgeData: packEdges([{ type: 'arc', center: { x: 200, y: 0 }, radius: 10, startAngle: 0, endAngle: Math.PI * 2, ccw: true }]), sources: [border] },
      { flags: 16, edgeData: packEdges([{ type: 'line', start: { x: 195, y: 0 }, end: { x: 205, y: 0 } }, { type: 'ellipse', center: { x: 200, y: 0 }, majorAxis: { x: 5, y: 0 }, ratio: 0.5, startAngle: 0, endAngle: Math.PI, ccw: true }]) },
      { flags: 0, edgeData: packEdges([{ type: 'spline', degree: 3, rational: true, periodic: false, knots: [0, 0, 0, 0, 1, 1, 1, 1], controlPoints: [{ x: 30, y: 0 }, { x: 35, y: 5 }, { x: 40, y: -5 }, { x: 45, y: 0 }], weights: [1, 2, 2, 1] }, { type: 'line', start: { x: 45, y: 0 }, end: { x: 30, y: 0 } }]) },
    ],
  });
  (ms.entities.find((e) => e.handle === border) as Entity).reactors = [assoc];
  add('해치(단색)', { ...hb, patternName: 'SOLID', solid: true, paths: [{ flags: 3, polyline: { closed: true, verts: sq(0, 0, 10) } }] });
  add('해치(사용자)', { ...hb, patternName: 'USER', solid: false, patternType: 0, patternAngle: 0.25, patternScale: 3, patternDouble: true, patternLines: [{ angle: 0.25, base: { x: 0, y: 0 }, offset: { x: 0, y: 3 }, dashes: [] }, { angle: 0.25 + Math.PI / 2, base: { x: 0, y: 0 }, offset: { x: 3, y: 0 }, dashes: [] }], paths: [{ flags: 3, polyline: { closed: true, verts: sq(0, 0, 10) } }] });
  add('해치(그라데이션)', { ...hb, patternName: 'SOLID', solid: true, gradient: { enabled: true, name: 'SPHERICAL', color1: { aci: 5, rgb: 0x0000ff }, color2: { aci: 2, rgb: 0xffff00 }, singleColor: true, tint: 0.3, angle: 0.5, shift: 1 }, paths: [{ flags: 3, polyline: { closed: true, verts: sq(50, 0, 10) } }] });
  // 719차: 두 색 그라데이션·섬 감지 무시(75 = 2)
  add('해치(두 색·섬 무시)', { ...hb, patternName: 'SOLID', solid: true, hatchStyle: 2, gradient: { enabled: true, name: 'CYLINDER', color1: { aci: 1 }, color2: { aci: 170, rgb: 0x3366cc }, singleColor: false, tint: 0, angle: 1, shift: 0 }, paths: [{ flags: 3, polyline: { closed: true, verts: sq(70, 0, 10) } }, { flags: 2, polyline: { closed: true, verts: sq(72, 2, 4) } }] });
  add('MPOLYGON', { ...hb, type: 'MPOLYGON', patternName: 'ANSI31', solid: false, patternScale: 2, seedPoints: [], pixelSize: 0, fillColor: { aci: 4 }, patternLines: [{ angle: 0.7, base: { x: 0, y: 0 }, offset: { x: -2, y: 2 }, dashes: [] }], paths: [{ flags: 2, polyline: { closed: true, verts: sq(50, 0, 10) } }] });
  const img = { insert: p(200, 0, 1), uVector: p(0.1, 0.02), vVector: p(-0.02, 0.1), imageSize: { x: 640, y: 480 }, displayFlags: 1 | 2 | 4 | 8, clipping: true, brightness: 40, contrast: 60, fade: 10, clipBoundaryType: 2, clipBoundary: [{ x: 10, y: 10 }, { x: 600, y: 20 }, { x: 300, y: 400 }, { x: 10, y: 10 }], clipInverted: true };
  add('이미지', { type: 'IMAGE', ...img, imageDef: imgDef });
  add('마스크', { type: 'WIPEOUT', ...img, clipInverted: undefined, displayFlags: 7, insert: p(300, 0), uVector: p(10, 0), vVector: p(0, 10), imageSize: { x: 1, y: 1 }, brightness: 50, contrast: 50, fade: 0, clipBoundary: [{ x: -0.5, y: -0.5 }, { x: 0.5, y: -0.5 }, { x: 0, y: 0.5 }, { x: -0.5, y: -0.5 }] });
  add('PDF 언더레이', { type: 'PDFUNDERLAY', definition: pdfDef, insert: p(10, 20, 1), scale: p(2, 2, 2), rotation: 0.5, flags: 1 | 2 | 8, contrast: 80, fade: 20, clipBoundary: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }] });
  add('여러 줄', {
    type: 'MLINE', styleName: '벽선', styleHandle: mls, scale: -2, justification: 2, flags: 1 | 2 | 4 | 8, startPoint: p(0, 200, 1), normal: p(0, 0, 1), elementCount: 3,
    vertices: [0, 50].map((x) => ({ position: p(x, 200, 1), direction: p(1, 0), miter: p(0, 1), elements: [{ params: [2, 0], fillParams: [0, 5] }, { params: [1, 0, 3, 4], fillParams: [] }, { params: [-1, 0], fillParams: [] }] })),
  });
  add('쉐이프', { type: 'SHAPE', insert: p(1, 2, 3), size: 4, name: 'CIRC1', shapeNumber: 133, styleHandle: shapeStyle, rotation: 0.5, widthFactor: 0.9, oblique: 0.2, thickness: 1, extrusion: ext });
  add('메시', { type: 'MESH', ...packMesh([p(0, 0), p(1, 0), p(1, 1), p(0, 1), p(0.5, 0.5, 1)], [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]], [[0, 1], [1, 2]]), subdivision: 2 });
  add('원호 문자', { type: 'ARCALIGNEDTEXT', text: '호 문자', center: p(0, 0), radius: 20, startAngle: 0.5, endAngle: 2.5, style: '기울임', font: 'romans.shx', bigFont: 'whgtxt.shx', height: 3, widthFactor: 0.8, charSpacing: 0.5, offset: 1, leftOffset: 0.2, rightOffset: 0.3, alignment: 2, position: 2, direction: 2, reversed: true, bold: true, italic: true, underline: true });
  // 배치: 용지·뷰포트
  const clip = add('뷰포트 경계', { type: 'CIRCLE', center: p(100, 100), radius: 40 }, ps);
  add('용지 뷰포트', { type: 'VIEWPORT', center: p(210, 148), width: 400, height: 280, status: 1, id: 1, viewCenter: { x: 210, y: 148 }, snapBase: { x: 0, y: 0 }, snapSpacing: { x: 10, y: 10 }, gridSpacing: { x: 10, y: 10 }, viewDirection: p(0, 0, 1), viewTarget: p(0, 0), lensLength: 50, frontClip: 0, backClip: 0, viewHeight: 280, snapAngle: 0, twistAngle: 0, circleSides: 1000, flags: 0x8020, frozenLayers: [], renderMode: 0, ucsPerViewport: true, ucsOrigin: p(0, 0), ucsXAxis: p(1, 0), ucsYAxis: p(0, 1) }, ps);
  add('뷰포트', {
    type: 'VIEWPORT', center: p(100, 100), width: 80, height: 80, status: 2, id: 2, viewCenter: { x: 5, y: 6 }, snapBase: { x: 1, y: 2 }, snapSpacing: { x: 3, y: 4 }, gridSpacing: { x: 5, y: 6 }, viewDirection: p(0, 0, 1), viewTarget: p(7, 8, 9), lensLength: 35, frontClip: 1, backClip: -1, viewHeight: 200, snapAngle: 0.25, twistAngle: 0.5,
    circleSides: 500, flags: 0x8000 | 0x4000 | 0x10000 | 0x20, clipBoundary: clip, frozenLayers: ['트루'], styleSheet: 'monochrome.ctb', renderMode: 1, ucsPerViewport: true, ucsOrigin: p(1, 2, 3), ucsXAxis: p(0, 1), ucsYAxis: p(-1, 0), shadePlotMode: 2,
  }, ps);
  (ps.entities.find((e) => e.handle === clip) as Entity).reactors = [ps.entities[ps.entities.length - 1]!.handle];
  // 719차: 배치의 마지막으로 활성화된 뷰포트(331)
  const lastVp = ps.entities[ps.entities.length - 1]!.handle;

  // 그룹·정렬
  const gDict = dictOf('ACAD_GROUP');
  const grp = h('그룹');
  gDict.entries.set('묶음1', grp);
  obj({ type: 'GROUP', handle: grp, owner: gDict.handle, reactors: [gDict.handle], description: '선 묶음', unnamed: false, selectable: false, entities: [entH[0]!, entH[1]!] });

  // 배치 설정
  const plot = (l: Layout, i: number): void => {
    Object.assign(l, { flags: 1 | 2, limitsMin: { x: -10 - i, y: -20 }, limitsMax: { x: 500 + i, y: 300 }, insertionBase: p(1, 2, 3), extMin: p(-1, -2, -3), extMax: p(400, 280, 3), elevation: 4, ucsOrigin: p(9, 8, 7), ucsXAxis: p(0, 1), ucsYAxis: p(-1, 0) });
    l.plot = {
      pageSetupName: '내 설정', printerName: 'DWG To PDF.pc3', paperName: 'ISO_A1_(841.00_x_594.00_MM)', paperWidth: 841, paperHeight: 594, margins: [5.5, 6.5, 7.5, 8.5], plotOrigin: { x: 1.5, y: 2.5 }, windowMin: { x: 10, y: 20 }, windowMax: { x: 30, y: 45 }, scaleNumerator: 1, scaleDenominator: 75,
      flags: (i ? 688 : 1712) | 4, paperUnits: 1, rotation: 1, plotType: 4, plotViewName: '상세', styleSheet: 'monochrome.ctb', standardScaleType: 0, shadePlotMode: 2, shadePlotResolution: 5, shadePlotDpi: 600,
    };
  };
  doc.layouts.forEach(plot);
  doc.layouts.find((l) => l.blockRecord === ps.recordHandle)!.viewport = lastVp;
  const psDict = dictOf('ACAD_PLOTSETTINGS');
  const pset = h('페이지 설정');
  psDict.entries.set('A1 인쇄', pset);
  obj({ type: 'PLOTSETTINGS', handle: pset, owner: psDict.handle, reactors: [psDict.handle], plot: { ...doc.layouts[1]!.plot, pageSetupName: 'A1 인쇄' } });

  // --- 머리말
  HEADER_VARS.forEach(([name, code, dims], i) => {
    const v = headerSample(name, code, dims, i);
    if (v !== undefined) doc.header.set(name, v);
  });
  // R12 머리말에만 있는 변수(새 도면 기본값 표에 함께 있다)는 R2000+ 파일에 자리가 없다
  for (const k of ['$DRAGMODE', '$COORDS', '$ATTREQ', '$ATTDIA', '$OSMODE', '$BLIPMODE', '$HANDLING']) doc.header.delete(k);
  doc.header.set('$HANDSEED', (seq + 0x100).toString(16).toUpperCase());
  doc.classes = [];
  finalizeDocument(doc);
  return { doc, label };
}

// ---------------------------------------------------------------------------
// 견주기
// ---------------------------------------------------------------------------

export interface Cell {
  /** 무엇의 어느 칸(예: 「치수(회전).overrides.41」) */
  path: string;
  want: string;
  got: string;
}

const show = (v: unknown): string => {
  if (v instanceof Map) return `Map(${v.size})`;
  if (ArrayBuffer.isView(v)) return `[${[...(v as Float64Array)].slice(0, 12).join(',')}]`;
  return v === undefined ? '없음' : (JSON.stringify(v, (_, x: unknown) => (x instanceof Map ? Object.fromEntries(x) : x)) ?? String(v)).slice(0, 110);
};
const empty = (v: unknown): boolean => v === undefined || v === null || v === false || v === 0 || v === '' || (Array.isArray(v) && !v.length) || (ArrayBuffer.isView(v) && !v.byteLength);

export function diffValue(want: unknown, got: unknown, path: string, out: Cell[], skip: (path: string) => boolean = () => false): void {
  if (skip(path)) return;
  if (typeof want === 'number' && typeof got === 'number') {
    if (Math.abs(want - got) > 1e-9 * Math.max(1, Math.abs(want)) && !(Number.isNaN(want) && Number.isNaN(got))) out.push({ path, want: show(want), got: show(got) });
    return;
  }
  if (empty(want) && empty(got)) return;
  if (want instanceof Map) want = Object.fromEntries(want);
  if (got instanceof Map) got = Object.fromEntries(got);
  if (ArrayBuffer.isView(want)) want = [...(want as Float64Array)];
  if (ArrayBuffer.isView(got)) got = [...(got as Float64Array)];
  if (Array.isArray(want) && Array.isArray(got)) {
    if (want.length !== got.length) out.push({ path: `${path}.length`, want: show(want), got: show(got) });
    else want.forEach((x, i) => diffValue(x, (got as unknown[])[i], `${path}[${i}]`, out, skip));
    return;
  }
  if (want && got && typeof want === 'object' && typeof got === 'object') {
    const a = want as Record<string, unknown>;
    const b = got as Record<string, unknown>;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diffValue(a[k], b[k], path ? `${path}.${k}` : k, out, skip);
    return;
  }
  if (typeof want === 'string' && typeof got === 'string' && want === got) return;
  if (want !== got) out.push({ path, want: show(want), got: show(got) });
}

// ---------------------------------------------------------------------------
// 쓰고 읽은 문서와 견주기
// ---------------------------------------------------------------------------

export interface Fmt {
  ext: 'dwg' | 'dxf';
  ver: number;
}

/** 견줄 때 맞추는 표기 차이(뜻이 같은 것): DXF R2004 이하 문자 내용의 \U+XXXX(리더가 그대로 두고 그릴 때 푼다), DWG 확장 자료 1003의 도면층 핸들, 선종류 ByLayer·ByBlock의 대소문자, 트루컬러·색상표 색의 가까운 색 번호 */
function plainOf(v: unknown, layerName: (h: string) => string | undefined): unknown {
  if (typeof v === 'string') return decodeCadEscapes(v);
  if (Array.isArray(v)) return v.map((x) => plainOf(x, layerName));
  if (v instanceof Map) return new Map([...v].map(([k, x]) => [k, plainOf(x, layerName)]));
  if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
  const o = v as Record<string, unknown>;
  if (o.code === 1003) return { code: 1003, value: layerName(String(o.value)) ?? decodeCadEscapes(String(o.value)) };
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(o)) {
    if (k === 'dwgRaw' || (k === 'raw' && o.type !== 'XRECORD')) continue;
    if (k === 'aci' && o.rgb !== undefined) continue;
    out[k] = k === 'linetype' && typeof x === 'string' && /^by(layer|block)$/i.test(x) ? x.toUpperCase() : plainOf(x, layerName);
  }
  return out;
}

/** 쓴 문서(want)와 다시 읽은 문서(got)의 모든 칸 차이 — 도형·객체는 핸들로 맞춘다 */
export function compareDocuments(want: FullDoc, got: CadDocument): Cell[] {
  const { doc, label } = want;
  const out: Cell[] = [];
  const names = new Map([...got.layers.values()].map((l) => [l.handle, l.name]));
  const norm = (v: unknown, back: boolean): unknown => plainOf(v, (h) => (back && got.format === 'dwg' ? names.get(h) : undefined));
  const cmp = (a: unknown, b: unknown, path: string): void => diffValue(norm(a, false), norm(b, true), path, out);
  for (const k of ['layers', 'linetypes', 'textStyles', 'dimStyles', 'vports', 'views', 'ucs', 'blockRecords'] as const) cmp(doc[k], got[k], k);
  for (const [k, v] of doc.header) cmp(v, got.header.get(k), `머리말.${k}`);
  cmp(doc.layouts, got.layouts, '배치');
  for (const [key, b] of doc.blocks) {
    const g = got.blocks.get(key);
    const at = `블록 ${b.name}`;
    if (!g) {
      out.push({ path: at, want: '있음', got: '없음' });
      continue;
    }
    cmp({ ...b, entities: undefined }, { ...g, entities: undefined }, at);
    const byH = new Map(g.entities.map((e) => [e.handle, e]));
    for (const e of b.entities) {
      const x = byH.get(e.handle);
      const name = label.get(e.handle) ?? `${e.type}:${e.handle}`;
      if (!x || x.type !== e.type) out.push({ path: name, want: e.type, got: x?.type ?? '없음' });
      else cmp(e, x, name);
    }
    const order = b.entities.map((e) => e.handle).filter((x) => byH.has(x));
    const back = g.entities.map((e) => e.handle).filter((x) => order.includes(x));
    if (order.join() !== back.join()) out.push({ path: `${at}.그리는 차례`, want: show(order), got: show(back) });
  }
  for (const o of doc.objects.values()) {
    const g = got.objects.get(o.handle);
    const name = `객체 ${label.get(o.handle) ?? `${o.type}:${o.handle}`}`;
    if (!g) out.push({ path: name, want: o.type, got: '없음' });
    else cmp(o, g, name);
  }
  return out;
}

// ---------------------------------------------------------------------------
// 719차: 모델 칸 대신 앱이 읽어 보이는 값으로 견주는 개체 — 표·테이블 스타일·필드·동적 블록
// (표의 셀 서식은 확장 자료·원본 태그, 동적 블록은 정의 객체의 원본 태그, 필드는 확장 자료에 있어 칸을 견주면 뜻이 아니라 꼴을 본다)
// ---------------------------------------------------------------------------

/** 표 하나(한글 이름의 테이블 스타일·셀마다 재지정)와 필드 문자 둘(여러 줄·한 줄)을 넣은 도면 */
export function tableFieldDocument() {
  const doc = createNewDocument('metric');
  const s = new EditSession(doc, () => {});
  const nh = (): string => s.newHandle();
  doc.textStyles.set('기울임', { name: '기울임', handle: nh(), flags: 0, height: 0, widthFactor: 0.8, oblique: 0, generation: 0, lastHeight: 2.5, font: 'romans.shx', bigFont: '' });
  const style = defaultTableStyle(true, '공정표');
  Object.assign(style, { description: '공정 일정 표', hMargin: 1, vMargin: 0.75 });
  Object.assign(style.cells.title, { fill: { aci: 4 }, height: 7 });
  Object.assign(style.cells.header, { textStyle: '기울임', fill: { aci: 8 }, borderColor: { aci: 5 } });
  Object.assign(style.cells.data, { align: 4, color: { aci: 3 } });
  const saved = saveTableStyleOps(doc, nh, style);
  s.commit({ label: 'TABLESTYLE', ops: saved.ops });
  let t = createTable({ cols: 3, colWidth: 40, dataRows: 3, rowLines: 1, first: 'title', second: 'header' }, style);
  t = setText(t, 0, 0, '공정 일정');
  t = setText(t, 1, 0, '항목');
  t = setText(t, 2, 1, '가나다');
  t = mergeCells(t, 3, 1, 4, 2)!;
  t = setText(t, 3, 1, '병합된 셀');
  t = setAlign(t, 2, 2, 2, 2, 9);
  t = setFill(t, 2, 0, 2, 0, { aci: 1 });
  t = setFill(t, 1, 1, 1, 1, null);
  t = setTextHeight(t, 2, 1, 2, 1, 6);
  t = setTextColor(t, 4, 0, 4, 0, { aci: 30, rgb: 0x123456 });
  t = setTextStyle(t, 3, 0, 3, 0, '기울임');
  t = setLock(t, 2, 2, 2, 2, LOCK_CONTENT | LOCK_FORMAT);
  const added = addTableOps(doc, nh, { space: MODEL_SPACE, data: t, style, styleHandle: saved.handle, insert: p(10, 100), props: entityDefaults() });
  s.commit({ label: 'TABLE', ops: added.ops });
  const ctx = { doc, fileName: '도면/평면.dwg', now: new Date(2026, 0, 2) };
  const mtextTemplate = `파일: ${varField('Filename', '%fn2')} 날짜: ${varField('Date', 'yyyy-MM-dd')}`;
  const textTemplate = `작성: ${varField('Date', 'yyyy.MM.dd')}`;
  const mt = { ...entityDefaults(), type: 'MTEXT', handle: nh(), insert: p(0, -20), height: 2.5, width: 0, attachment: 1, drawingDirection: 1, text: '', style: 'Standard', rotation: 0, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 } as MTextEntity;
  const tx = { ...entityDefaults(), type: 'TEXT', handle: nh(), insert: p(0, -40), alignPoint: p(0, -40), height: 2.5, rotation: 0, widthFactor: 1, oblique: 0, style: '기울임', generation: 0, halign: 0, valign: 0, text: '' } as TextEntity;
  s.commit({ label: 'FIELD', ops: [applyTemplate(mt, mtextTemplate, ctx), applyTemplate(tx, textTemplate, ctx)].map((entity) => ({ kind: 'add' as const, block: MODEL_SPACE, entity })) });
  return { doc, table: t, style, mtextTemplate, textTemplate };
}

/** 앱이 읽는 표(정의·스타일)와 필드 템플릿 — 표가 아니면(블록 참조로 바꿔 쓴 판) 표 자리에 객체 종류 */
export function readTableField(doc: CadDocument): { table: TableData | string; style?: TableStyle; mtext: string | null; text: string | null } {
  const ms = doc.blocks.get(MODEL_SPACE)!.entities;
  const te = ms.find((e): e is TableEntity => e.type === 'ACAD_TABLE');
  const rt = te ? tableFromEntity(te, doc) : null;
  const field = (type: string): string | null => {
    const e = ms.find((x) => x.type === type && fieldTemplate(x as TextEntity) !== null);
    return e ? fieldTemplate(e as TextEntity) : null;
  };
  return { table: rt?.data ?? (te ? 'ACAD_TABLE(읽지 못함)' : (ms.find((e) => e.type === 'INSERT')?.type ?? '없음')), style: rt?.style, mtext: field('MTEXT'), text: field('TEXT') };
}

/** 동적 블록 시험 도면(tests/dynblock/fixture.ts — 매개변수 이름이 한글)에 한글 가시성 상태를 두고, 참조 하나의 폭·상태를 바꾼 것 */
export function dynamicDocument() {
  const f = dynFixture();
  const doc = loadDyn(f.text.replaceAll('\nBoth\n', '\n둘 다\n'));
  let n = 0x9000;
  const insA = doc.entityIndex.get(f.h.insA!) as InsertEntity;
  applyOps(doc, dynSetOps(doc, insA, [{ key: '폭', value: 20 }, { key: '모양', value: '둘 다' }], () => (n++).toString(16).toUpperCase()).ops);
  return { doc, refs: { insA: f.h.insA!, insB: f.h.insB!, insC: f.h.insC! } };
}

/** 참조마다 특성 팔레트의 동적 특성 행(이름·값) */
export function readDynamic(doc: CadDocument, refs: Record<string, string>): Record<string, [string, unknown][] | string> {
  const out: Record<string, [string, unknown][] | string> = {};
  for (const [k, h] of Object.entries(refs)) {
    const e = doc.entityIndex.get(h);
    const rows = e?.type === 'INSERT' ? dynProperties(doc, e) : null;
    out[k] = rows ? rows.map((r): [string, unknown] => [r.label, r.value]) : e ? '동적 블록 아님' : '없음';
  }
  return out;
}

// ---------------------------------------------------------------------------
// 723차: 한글이 이름 밖에만 있는 도면 — R2007 전 DWG는 모든 문자열이 한 코드 페이지라 쓰기가 그것을 고를 때 모든 문자열을 보아야 한다
// (위 fullDocument는 이름마다 한글이 있어 늘 ANSI_949를 골라 이 결함이 보이지 않았다)
// ---------------------------------------------------------------------------

/**
 * 이름은 모두 ASCII(새 도면 — ANSI_1252)이고 한글이 이름 밖의 문자열에만 있는 도면과 그 선의 핸들.
 * tail은 그 글마다 덧붙이는 글(724차 — 한글과 태국 글자처럼 한 코드 페이지에 다 들지 않는 글: R2007 전 DWG는 남는 글자를 \U+XXXX로 쓴다)
 */
export function outsideNamesDocument(tail = ''): { doc: CadDocument; line: string } {
  const t = (s: string): string => s + tail;
  const doc = createNewDocument('metric');
  let seq = 0x9000;
  const nh = (): string => (seq++).toString(16).toUpperCase();
  applyOps(doc, dictVarOps(doc, 'DIMLAYER', t('치수'), nh));
  const root = doc.objects.get(doc.rootDictionary!) as DictionaryObject;
  const ms = doc.blocks.get(MODEL_SPACE)!;
  doc.appIds.set('MYAPP', { name: 'MYAPP', handle: nh(), flags: 0 });
  const line = { ...entityDefaults(), type: 'LINE', handle: nh(), owner: ms.recordHandle, start: p(0, 0), end: p(10, 0) } as Entity;
  line.xdata = withHyperlink([{ app: 'MYAPP', items: [{ code: 1000, value: t('한글 값') }, { code: 1070, value: 7 }] }], { url: 'https://example.com/a', description: t('설명 글'), location: '' });
  ms.entities.push(line);
  doc.entityIndex.set(line.handle, line);
  const groups = doc.objects.get(root.entries.get('ACAD_GROUP')!) as DictionaryObject;
  const grp = nh();
  groups.entries.set(t('창문'), grp);
  doc.objects.set(grp, { type: 'GROUP', handle: grp, owner: groups.handle, reactors: [groups.handle], description: t('창 묶음'), unnamed: false, selectable: true, entities: [line.handle] } as GroupObject);
  const user = nh();
  root.entries.set('MYDICT', user);
  const rec = nh();
  doc.objects.set(user, { type: 'DICTIONARY', handle: user, owner: root.handle, reactors: [root.handle], entries: new Map([[t('자료'), rec]]), hardOwner: false, cloning: 1 } as DictionaryObject);
  doc.objects.set(rec, { type: 'XRECORD', handle: rec, owner: user, reactors: [user], cloning: 1, data: [{ code: 1, value: 'a' }] } as CadObject);
  const dash = (length: number) => ({ length, flags: 0, scale: 1, rotation: 0, offset: { x: 0, y: 0 } });
  doc.linetypes.set('DASHED', { name: 'DASHED', handle: nh(), flags: 0, description: t('파선 __ __'), patternLength: 0.75, elements: [dash(0.5), dash(-0.25)] });
  const blkRec = nh();
  doc.blocks.set('DOOR', { name: 'DOOR', handle: nh(), recordHandle: blkRec, basePoint: p(0, 0), flags: 0, layer: '0', endHandle: nh(), description: t('문짝 블록'), entities: [{ ...entityDefaults(), type: 'LINE', handle: nh(), owner: blkRec, start: p(0, 0), end: p(1, 0) } as Entity] });
  doc.blockRecords.set('DOOR', { name: 'DOOR', handle: blkRec, flags: 0, insertUnits: 0, explodable: true, scalable: false });
  doc.header.set('$PROJECTNAME', t('사업 이름'));
  doc.header.set('$DIMPOST', t('<>㎜'));
  const ds = doc.dimStyles.get(tableKey(String(doc.header.get('$DIMSTYLE'))))!;
  ds.vars = { ...ds.vars, DIMPOST: t('<>㎜') };
  doc.layouts[1]!.plot = { ...doc.layouts[1]!.plot!, pageSetupName: t('내 설정') };
  return { doc, line: line.handle };
}

/** outsideNamesDocument의 한글 자리마다 다시 읽은 값 */
export function readOutsideNames(doc: CadDocument, line: string): Record<string, unknown> {
  const root = doc.objects.get(doc.rootDictionary ?? '') as DictionaryObject | undefined;
  const dict = (name: string): DictionaryObject | undefined => doc.objects.get(root?.entries.get(name) ?? '') as DictionaryObject | undefined;
  const e = doc.entityIndex.get(line);
  return {
    '도면 변수(DIMLAYER)': readDictVar(doc, 'DIMLAYER'),
    '그룹 이름': [...(dict('ACAD_GROUP')?.entries.keys() ?? [])],
    '그룹 설명': [...doc.objects.values()].filter((o) => o.type === 'GROUP').map((o) => (o as GroupObject).description),
    '사전 항목 이름': [...(dict('MYDICT')?.entries.keys() ?? [])],
    '확장 자료': e?.xdata?.find((x) => x.app === 'MYAPP')?.items[0]?.value,
    '하이퍼링크 설명': e ? readHyperlink(e)?.description : '선 없음',
    '선종류 설명': doc.linetypes.get('DASHED')?.description,
    '블록 설명': doc.blocks.get('DOOR')?.description,
    $PROJECTNAME: doc.header.get('$PROJECTNAME'),
    $DIMPOST: doc.header.get('$DIMPOST'),
    '치수 스타일 DIMPOST': doc.dimStyles.get(tableKey(String(doc.header.get('$DIMSTYLE'))))?.vars.DIMPOST,
    '페이지 설정 이름': doc.layouts[1]?.plot?.pageSetupName,
  };
}

/** 문서의 모든 문자열 가운데 \U+XXXX가 남은 것(경로: 값) */
export function escapedStrings(doc: CadDocument): string[] {
  const out: string[] = [];
  const walk = (v: unknown, at: string): void => {
    if (typeof v === 'string') {
      if (/\\U\+[0-9A-Fa-f]{4}/.test(v)) out.push(`${at}: ${v}`);
    } else if (v instanceof Map) for (const [k, x] of v) {
      walk(k, `${at}.<키>`);
      walk(x, `${at}.${String(k)}`);
    }
    else if (v && typeof v === 'object' && !ArrayBuffer.isView(v)) for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`);
  };
  for (const k of ['header', 'layers', 'linetypes', 'textStyles', 'dimStyles', 'appIds', 'blockRecords', 'layouts', 'blocks', 'objects'] as const) walk(doc[k], k);
  return out;
}

/** 727차: 옛 판 DXF에 AutoCAD가 그 판보다 새 종류와 함께 쓰는 프록시 그림(공통 칸 92·310 — DXF 참조서 「Common Group Codes for Entities」)의 본뜬 바이트 */
export const PROXY_GFX = 'DEADBEEF01020304';
const NEWER = /^(MULTILEADER|ACAD_TABLE|HELIX|MESH|PDFUNDERLAY|DWFUNDERLAY|DGNUNDERLAY|ARC_DIMENSION|LARGE_RADIAL_DIMENSION)$/;

/**
 * AutoCAD가 쓴 꼴의 옛 판(ver) DXF(727차): 도면을 그 종류가 다 있는 R2010 DXF로 쓰고 판 표시($ACADVER)를 ver로 바꾼 뒤, 그 판보다 새 종류마다
 * AcDbEntity 뒤에 프록시 그림(92·310)을 붙인다 — AutoCAD는 그 종류를 옛 판에도 그대로 쓰고 그림을 함께 쓴다(725차 근거). 그 판에 있는 종류에도 붙지만
 * 리더는 그 판보다 새 종류의 것만 남긴다
 */
export function autocadOldDxf(doc: CadDocument, ver: number): Uint8Array {
  const lines = new TextDecoder().decode(writeDxf(doc, { version: 'AC1024' }).data).split(/\r?\n/);
  const out: string[] = [];
  let type = '';
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const c = lines[i]!.trim();
    const v = lines[i + 1]!;
    if (c === '0') type = v.trim();
    out.push(lines[i]!, c === '1' && out[out.length - 1] === '$ACADVER' ? `AC${ver}` : v);
    if (c === '100' && v.trim() === 'AcDbEntity' && NEWER.test(type)) out.push(' 92', String(PROXY_GFX.length / 2), '310', PROXY_GFX);
  }
  return new TextEncoder().encode(out.join('\n') + '\n');
}
