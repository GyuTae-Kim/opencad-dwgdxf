/**
 * 필드 평가: 필드 코드가 든 서식 문자(템플릿)를 값 문자로 바꾼다.
 * 평가하지 못한 필드는 AutoCAD처럼 ####, 값이 비어 있으면 ----로 보인다.
 */
import type { CadDocument, Entity, Vec3 } from '../../core/model';
import { hatchArea, plainText } from '../../app/inquiry';
import { drawingProps } from '../../io/dwgprops';
import { blockDisplayName } from '../extract';
import { entityPath } from '../geom/path';
import { laidRegion, shapeArea, shapeLength, trueShape } from '../geom/placed';
import { massPropsOfGroups, regionGroups } from '../geom/massprop';
import { pathEnd, pathStart } from '../geom/curve';
import { turnUp } from '../geom/math';
import { ocsToWcs } from '../geom/ocs';
import { type FieldPart, objectHandleOf, objectPropertyOf, splitFields } from './code';
import { formatAngleValue, formatDate, formatFileName, formatNumber, formatPoint, knownFormat, textCase, type NumberFormatContext } from './format';

export interface FieldContext {
  doc: CadDocument;
  /** 도면 파일 이름(경로가 있으면 경로 포함) */
  fileName: string;
  fileSize?: number;
  now: Date;
  /** 객체 찾기(없으면 doc.entityIndex) */
  entity?: (handle: string) => Entity | undefined;
}

export const FIELD_ERROR = '####';
export const FIELD_EMPTY = '----';

/** 율리우스 날짜(현지 시각으로 저장된 값) → 현지 Date */
export function julianToLocal(jd: number): Date | null {
  if (!(Number.isFinite(jd) && jd > 0)) return null;
  const u = new Date(Math.round((jd - 2440587.5) * 86400000));
  return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds());
}

/** 도면의 단위·정밀도(숫자 형식의 기본값) */
export function numberContext(doc: CadDocument): NumberFormatContext {
  const n = (k: string, d: number) => {
    const v = doc.header.get(k);
    return typeof v === 'number' && Number.isFinite(v) ? v : d;
  };
  return { luprec: n('$LUPREC', 4), lunits: n('$LUNITS', 2), aunits: n('$AUNITS', 0), auprec: n('$AUPREC', 0) };
}

/** 도면 특성(DWGPROPS) 필드 이름 → 값의 자리 */
const DOC_PROPS = {
  AUTHOR: 'author',
  TITLE: 'title',
  SUBJECT: 'subject',
  KEYWORDS: 'keywords',
  COMMENTS: 'comments',
  LASTSAVEDBY: 'lastSavedBy',
  REVISIONNUMBER: 'revisionNumber',
  HYPERLINKBASE: 'hyperlinkBase',
} as const;
const CUSTOM = 'CUSTOMDP.';

/**
 * 도면 특성 필드의 값(그런 필드가 아니면 undefined, 값이 없으면 빈 글). DWGPROPS 명령·DWG 요약 정보와 같은 자리에서 읽는다 — 749차: 전에는 머리말 변수($TITLE …)만
 * 보아, DWGPROPS가 그 변수를 지우고 자기 레코드에 쓴 도면과 DWG에서 연 도면의 제목·작성자 필드가 늘 「----」였다
 */
function docPropValue(doc: CadDocument, name: string): string | undefined {
  const key = name.toUpperCase();
  if (key.startsWith(CUSTOM)) return drawingProps(doc).custom.find(([n]) => n.toUpperCase() === key.slice(CUSTOM.length))?.[1] ?? '';
  const k = DOC_PROPS[key as keyof typeof DOC_PROPS];
  return k ? drawingProps(doc)[k] : undefined;
}

export type ObjectValue = { num: number; kind: 'length' | 'area' | 'angle' | 'sweep' } | { pt: Vec3 } | { str: string };

const ocsPoint = (e: Entity, p: Vec3): ObjectValue => ({ pt: ocsToWcs(p, e.extrusion) });

/** 객체 특성 값(숫자·좌표·글, 모르면 null). 이름은 AutoCAD ActiveX 특성 이름과 이 앱 대화 상자의 이름. doc은 동적 블록의 본래 이름에 쓴다 */
export function objectProperty(e: Entity, prop: string, doc?: CadDocument): ObjectValue | null {
  const p = prop.toLowerCase();
  const path = entityPath(e);
  // 영역은 모서리의 정확한 곡선으로(AREA와 같다 — 774차)
  if (e.type === 'REGION' && (p === 'area' || p === 'perimeter')) {
    const mp = massPropsOfGroups(regionGroups(laidRegion(e)));
    return mp && (p === 'area' ? { num: Math.abs(mp.area), kind: 'area' } : { num: mp.perimeter, kind: 'length' });
  }
  switch (p) {
    case 'length':
    case 'arclength':
    case 'perimeter': {
      if (e.type === 'CIRCLE') return { num: 2 * Math.PI * e.radius, kind: 'length' };
      // 놓인 평면에서 잰 길이(774차 — 전에는 기운 평면의 호·타원·폴리선이 위에서 본 길이라 LIST·특성 칸과 달랐다)
      const s = trueShape(e);
      return s && { num: shapeLength(s), kind: 'length' };
    }
    case 'circumference':
      return e.type === 'CIRCLE' ? { num: 2 * Math.PI * e.radius, kind: 'length' } : null;
    case 'area': {
      if (e.type === 'CIRCLE') return { num: Math.PI * e.radius * e.radius, kind: 'area' };
      if (e.type === 'HATCH' || e.type === 'MPOLYGON') return { num: hatchArea(e), kind: 'area' };
      // 선에는 면적이 없다(749차 — 전에는 필드 상자가 선의 첫 특성으로 면적 0.00을 보였다)
      // 747차: AREA와 같은 곡선 넓이(전에는 꺾은선으로 펴서 재어 호·타원이 든 객체의 넓이 필드가 특성 칸·AREA보다 작았다). 774차: 놓인 평면에서 잰다
      const s = trueShape(e);
      const a = s && shapeArea(s);
      return a === null ? null : { num: a, kind: 'area' };
    }
    case 'radius':
      return e.type === 'CIRCLE' || e.type === 'ARC' ? { num: e.radius, kind: 'length' } : null;
    case 'diameter':
      return e.type === 'CIRCLE' || e.type === 'ARC' ? { num: e.radius * 2, kind: 'length' } : null;
    case 'angle':
    case 'totalangle': {
      // LIST와 같이 0도에서 한 바퀴까지(749차 — 전에는 아래로 향한 선이 −45°)
      if (e.type === 'LINE') {
        const a = Math.atan2(e.end.y - e.start.y, e.end.x - e.start.x);
        return { num: a < 0 ? a + 2 * Math.PI : a, kind: 'angle' };
      }
      return e.type === 'ARC' ? { num: turnUp(e.endAngle - e.startAngle), kind: 'sweep' } : null;
    }
    case 'center':
      return e.type === 'CIRCLE' || e.type === 'ARC' ? ocsPoint(e, e.center) : e.type === 'ELLIPSE' ? { pt: e.center } : null;
    case 'startpoint':
    case 'endpoint': {
      const end = p === 'endpoint';
      if (e.type === 'LINE') return { pt: end ? e.end : e.start };
      if (e.type !== 'ARC' && e.type !== 'ELLIPSE') return null;
      if (!path || path.closed) return null;
      const q = end ? pathEnd(path) : pathStart(path);
      return { pt: { x: q.x, y: q.y, z: path.z } };
    }
    case 'insertionpoint':
    case 'position':
      if (e.type === 'MTEXT') return { pt: e.insert };
      return e.type === 'INSERT' || e.type === 'TEXT' || e.type === 'ATTRIB' || e.type === 'ATTDEF' ? ocsPoint(e, e.insert) : null;
    case 'coordinates':
      return e.type === 'POINT' ? { pt: e.position } : null;
    case 'rotation':
      return 'rotation' in e && typeof e.rotation === 'number' ? { num: e.rotation, kind: 'angle' } : null;
    case 'height':
      return 'height' in e && typeof e.height === 'number' ? { num: e.height, kind: 'length' } : null;
    case 'layer':
      return { str: e.layer };
    case 'linetype':
      return { str: e.linetype };
    case 'textstring':
    case 'contents':
      if (!('text' in e) || typeof e.text !== 'string') return null;
      // 서식 코드가 아니라 보이는 글(749차 — 전에는 여러 줄 문자의 「{\fArial|b1;펌프}\P2대」가 코드째 필드 값이 되었다)
      return { str: plainText(e.text).replace(/\n/g, ' ') };
    case 'name':
    case 'effectivename':
      // 동적 블록 참조는 익명 표현 블록(*U7)이 아니라 정의 이름(특성 칸·개수와 같다)
      return e.type === 'INSERT' ? { str: doc ? blockDisplayName(doc, e) : e.block } : null;
    default:
      return null;
  }
}

/**
 * 날짜 및 시간 갈래의 Date 필드(`%<\AcVar Date …>%`). AutoCAD FIELDEVAL 도움말 Note — 이 필드는 UPDATEFIELD로만 고치고 FIELDEVAL 자동 갱신
 * (열기·저장·플롯·eTransmit·재생성)은 고치지 않는다(702차). 시스템 변수 갈래의 DATE는 소문자 이름(`date` — FIELD 대화상자 시스템 변수 길)이라 빼고 그대로 고친다
 */
export function isDateTimeField(f: FieldPart): boolean {
  const name = f.body.trim();
  return f.evaluator === 'AcVar' && name.toUpperCase() === 'DATE' && name !== name.toLowerCase();
}

/**
 * 자동 갱신이 지난 값 그대로 둘 Date 필드의 지금 보이는 글(필드 차례 → 글 — `shownValues`). Date 필드가 없으면 빈 Map,
 * 지금 글에서 값을 되찾지 못하면 null(그 글은 고치지 않음). 749차: 날짜 바로 뒤에 다른 필드가 붙은 글은 날짜를 빈 글로 되찾아, 저장·재생성할 때 날짜가 사라졌다
 */
export function heldDateValues(template: string, shown: string): Map<number, string> | null {
  const dates = new Set<number>();
  splitFields(template)
    .filter((p) => p.kind === 'field')
    .forEach((p, i) => isDateTimeField(p) && dates.add(i));
  if (!dates.size) return new Map();
  const all = shownValues(template, shown);
  return all && new Map([...all].filter(([i]) => dates.has(i)));
}

const KNOWN_VARS = new Set(['DATE', 'CREATEDATE', 'SAVEDATE', 'FILENAME', 'FILESIZE']);

/**
 * 이 앱이 셈하는 필드인지(749차). AutoCAD가 만든 필드 가운데 모르는 것(시트 세트·플롯 정보·수식·모르는 형식 코드·모르는 특성)은 false — 「####」로 덮지 않고
 * 지금 보이는 값을 둔다. 가리키는 객체가 지워진 것은 true(값은 「####」 — AutoCAD와 같다)
 */
export function canEvaluate(f: FieldPart, ctx: FieldContext): boolean {
  if (f.evaluator === 'AcVar') {
    const key = f.body.trim().toUpperCase();
    if (!knownFormat(f.format, key === 'DATE' || key === 'CREATEDATE' || key === 'SAVEDATE')) return false;
    if (KNOWN_VARS.has(key)) return true;
    return docPropValue(ctx.doc, f.body.trim()) !== undefined ||ctx.doc.header.has(`$${key}`);
  }
  if (f.evaluator === 'AcObjProp') {
    const h = objectHandleOf(f.body);
    const prop = objectPropertyOf(f.body);
    if (!h || !prop || !knownFormat(f.format, false)) return false;
    const e = ctx.entity ? ctx.entity(h) : ctx.doc.entityIndex.get(h);
    if (!e) return !ctx.doc.objects.has(h);
    const v = objectProperty(e, prop, ctx.doc);
    // 면적에 피트-인치 꼴(%lu3~5)을 준 코드의 뜻은 근거를 찾지 못했다
    return !!v && !('kind' in v && v.kind === 'area' && /%lu[345]/.test(f.format));
  }
  return f.evaluator === 'AcDiesel' && evaluateField(f, ctx) !== null;
}

/**
 * 지금 보이는 글에서 필드마다의 값(필드 차례 → 글). 템플릿의 글 조각을 앞에서부터 찾아 그 사이를 필드 값으로 본다(필드 값은 가장 짧게 — 마지막 글 조각은 끝에 붙음).
 * 템플릿 꼴과 맞지 않거나, 사이에 글이 없이 붙은 필드가 있어 어디서 갈리는지 알 수 없으면 null
 */
export function shownValues(template: string, shown: string): Map<number, string> | null {
  const parts = splitFields(template);
  const out = new Map<number, string>();
  let pos = 0;
  for (let k = 0; k < parts.length; k++) {
    const p = parts[k]!;
    if (p.kind !== 'field') {
      if (!shown.startsWith(p.text, pos)) return null;
      pos += p.text.length;
      continue;
    }
    const next = parts[k + 1];
    if (next?.kind === 'field') return null;
    const end = !next ? shown.length : k + 2 === parts.length ? (shown.endsWith(next.text) ? shown.length - next.text.length : -1) : shown.indexOf(next.text, pos);
    if (end < pos) return null;
    out.set(out.size, shown.slice(pos, end));
    pos = end;
  }
  return pos === shown.length ? out : null;
}

/** 필드 하나의 값(평가하지 못하면 null) */
export function evaluateField(f: FieldPart, ctx: FieldContext): string | null {
  const doc = ctx.doc;
  const nc = numberContext(doc);
  if (f.evaluator === 'AcVar') {
    const name = f.body.trim();
    const key = name.toUpperCase();
    switch (key) {
      case 'DATE':
        return formatDate(ctx.now, f.format);
      case 'CREATEDATE': {
        const d = julianToLocal(Number(doc.header.get('$TDCREATE')));
        return d ? formatDate(d, f.format) : FIELD_EMPTY;
      }
      case 'SAVEDATE': {
        const d = julianToLocal(Number(doc.header.get('$TDUPDATE')));
        return d ? formatDate(d, f.format) : FIELD_EMPTY;
      }
      case 'FILENAME':
        return formatFileName(ctx.fileName, f.format);
      case 'FILESIZE':
        return ctx.fileSize !== undefined ? `${formatNumber(ctx.fileSize / 1024, '%lu2%pr0%th', nc)} KB` : FIELD_EMPTY;
    }
    const dp = docPropValue(doc, name);
    if (dp !== undefined) return dp ? textCase(dp, f.format) : FIELD_EMPTY;
    // 시스템 변수
    const v = doc.header.get(`$${key}`);
    if (v === undefined) return null;
    if (typeof v === 'number') return formatNumber(v, f.format, nc);
    if (typeof v === 'string') return textCase(v, f.format);
    return `${formatNumber(v.x, f.format, nc)}, ${formatNumber(v.y, f.format, nc)}`;
  }
  if (f.evaluator === 'AcObjProp') {
    const h = objectHandleOf(f.body);
    const prop = objectPropertyOf(f.body);
    if (!h || !prop) return null;
    const e = ctx.entity ? ctx.entity(h) : doc.entityIndex.get(h);
    if (!e) return null;
    const v = objectProperty(e, prop, doc);
    if (!v) return null;
    if ('str' in v) return textCase(v.str, f.format);
    if ('pt' in v) return formatPoint(v.pt, f.format, nc);
    if (v.kind === 'angle' || v.kind === 'sweep') return formatAngleValue(v.num, f.format, nc, v.kind === 'sweep');
    return formatNumber(v.num, f.format, nc, v.kind);
  }
  if (f.evaluator === 'AcDiesel') {
    const m = /^\$\(\s*getvar\s*,\s*([\w$]+)\s*\)$/i.exec(f.body.trim());
    if (!m) return null;
    const v = doc.header.get(`$${m[1]!.replace(/^\$/, '').toUpperCase()}`);
    if (v === undefined) return null;
    return typeof v === 'object' ? `${v.x},${v.y}` : String(v);
  }
  return null;
}

/** 여러 줄 문자 서식 문자로 쓸 값(\ { } 를 이스케이프) */
export function escapeMText(s: string): string {
  return s.replace(/[\\{}]/g, (c) => '\\' + c);
}

export interface EvaluateResult {
  text: string;
  fields: number;
  errors: number;
}

/** 템플릿의 필드를 모두 값으로 바꾼다 */
export function evaluateTemplate(
  template: string,
  ctx: FieldContext,
  opt: { mtext?: boolean; /** 다시 계산하지 않고 그대로 둘 필드(필드 차례 → 지금 보이는 글 — `heldDateValues`) */ held?: ReadonlyMap<number, string> } = {},
): EvaluateResult {
  let text = '';
  let fields = 0;
  let errors = 0;
  for (const p of splitFields(template)) {
    if (p.kind === 'text') {
      text += p.text;
      continue;
    }
    const kept = opt.held?.get(fields);
    fields++;
    if (kept !== undefined) {
      text += kept;
      continue;
    }
    let v: string | null = null;
    try {
      v = evaluateField(p, ctx);
    } catch {
      v = null;
    }
    if (v === null) {
      errors++;
      v = FIELD_ERROR;
    }
    text += opt.mtext ? escapeMText(v) : v;
  }
  return { text, fields, errors };
}
