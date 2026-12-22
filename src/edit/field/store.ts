/**
 * 필드 보관: 문자 객체의 내용(text)은 평가한 값이고, 필드 코드가 든 템플릿은 확장 자료 OPENCAD_FIELD에 둔다.
 * AutoCAD는 FIELD 객체(확장 사전)를 쓰지만 이 모델에는 그 구조가 없어, 다른 프로그램에서는 마지막 값이 일반 문자로 보인다.
 */
import type { AttribEntity, CadDocument, Entity, MTextEntity, TextEntity, XData, XDataItem } from '../../core/model';
import { FIELD_EMPTY, type FieldContext, canEvaluate, escapeMText, evaluateField, evaluateTemplate, heldDateValues, shownValues } from './evaluate';
import { type FieldPart, countFields, splitFields } from './code';
import { decodeCadEscapes } from '../../core/codepage';
import { fieldCodesOf } from '../../io/fields';

export const FIELD_APP = 'OPENCAD_FIELD';
const CHUNK = 80;

function chunk(s: string): string[] {
  const cps = Array.from(s);
  const parts: string[] = [];
  for (let i = 0; i < cps.length; i += CHUNK) parts.push(cps.slice(i, i + CHUNK).join(''));
  return parts;
}

/** 템플릿과 마지막으로 평가한 값(객체 내용이 이 값과 다르면 다른 명령이 문자를 고친 것) */
export function encodeFieldXData(template: string, value?: string): XData {
  const parts = chunk(template);
  const items: XDataItem[] = [{ code: 1000, value: 'OPENCAD_FIELD 1' }, { code: 1071, value: parts.length }];
  for (const p of parts) items.push({ code: 1000, value: p });
  if (value !== undefined) {
    const vs = chunk(value);
    items.push({ code: 1071, value: vs.length });
    for (const p of vs) items.push({ code: 1000, value: p });
  }
  return { app: FIELD_APP, items };
}

export interface StoredField {
  template: string;
  value?: string;
}

export function decodeFieldRecord(x: XData | undefined): StoredField | null {
  if (!x || x.app.toUpperCase() !== FIELD_APP) return null;
  const it = x.items;
  if (it[0]?.value !== 'OPENCAD_FIELD 1') return null;
  let i = 1;
  const read = (): string | undefined => {
    // 조각 수는 1071로 쓰지만 R12 DXF에는 1071이 없어 쓰기가 1070으로 바꾼다(dxf/wentities.ts — 719차: 전에는 R12로 저장하면 필드가 일반 문자가 되었다)
    if (it[i]?.code !== 1071 && it[i]?.code !== 1070) return undefined;
    const n = Number(it[i++]?.value) || 0;
    let s = '';
    for (let k = 0; k < n; k++) s += String(it[i++]?.value ?? '');
    return decodeCadEscapes(s);
  };
  const template = read();
  if (template === undefined) return null;
  const value = read();
  return value === undefined ? { template } : { template, value };
}

export function decodeFieldXData(x: XData | undefined): string | null {
  return decodeFieldRecord(x)?.template ?? null;
}

/** 필드를 담을 수 있는 문자 객체 */
export type FieldHost = TextEntity | MTextEntity | AttribEntity;

export function isFieldHost(e: Entity | undefined): e is FieldHost {
  return !!e && (e.type === 'TEXT' || e.type === 'MTEXT' || e.type === 'ATTRIB' || e.type === 'ATTDEF');
}

function record(e: { xdata?: XData[] }): StoredField | null {
  return decodeFieldRecord(e.xdata?.find((x) => x.app.toUpperCase() === FIELD_APP));
}

export function fieldTemplate(e: { xdata?: XData[] }): string | null {
  return record(e)?.template ?? null;
}

/** 다른 명령(문자 편집 등)이 내용을 바꿔 템플릿이 맞지 않는지 */
export function isFieldStale(e: { xdata?: XData[]; text?: string }): boolean {
  const r = record(e);
  if (!r || r.value === undefined || typeof e.text !== 'string') return false;
  return decodeCadEscapes(e.text) !== r.value;
}

/** 템플릿을 붙인(null이면 뗀) 확장 자료 목록 */
export function withFieldTemplate(xdata: XData[] | undefined, template: string | null, value?: string): XData[] | undefined {
  const rest = (xdata ?? []).filter((x) => x.app.toUpperCase() !== FIELD_APP);
  if (template && countFields(template) > 0) rest.push(encodeFieldXData(template, value));
  return rest.length ? rest : undefined;
}

/** 필드 수(템플릿이 없으면 0) */
export function fieldCount(e: { xdata?: XData[] }): number {
  const t = fieldTemplate(e);
  return t ? countFields(t) : 0;
}

export interface UpdateResult<T> {
  entity: T;
  /** 찾은 필드 수 */
  fields: number;
  /** 값이 바뀌어 객체를 고쳤는지 */
  changed: boolean;
  /** 내용이 바뀌어 필드를 떼어 낸 문자 수 */
  stale: number;
  /** 이 앱이 셈하지 못해 지금 값을 그대로 둔 필드 수(749차 — 찾은 필드 수에 든다) */
  kept: number;
}

/**
 * AutoCAD가 만든 필드(확장 사전 ACAD_FIELD)의 템플릿과 필드마다의 지금 값. 문자가 AutoCAD의 마지막 값과 다르면(그 뒤에 손으로 고침) shown이 null —
 * 고친 글을 필드 값으로 덮지 않는다
 */
function acadField(doc: CadDocument, e: FieldHost): { template: string; shown: Map<number, string> | null } | null {
  const f = fieldCodesOf(doc, e);
  if (!f) return null;
  const text = decodeCadEscapes(e.text);
  let i = 0;
  const built = splitFields(f.template)
    .map((p) => (p.kind === 'text' ? p.text : e.type === 'MTEXT' ? escapeMText(f.values[i++] ?? '') : (f.values[i++] ?? '')))
    .join('');
  if (built === text && f.values.every((v) => v !== undefined)) return { template: f.template, shown: new Map(f.values.map((v, k) => [k, e.type === 'MTEXT' ? escapeMText(v!) : v!])) };
  return { template: f.template, shown: f.value === text ? shownValues(f.template, text) : null };
}

/** AutoCAD가 적어 둔 값을 그대로 둘 필드: 이 앱은 요일·달 이름을 한국어로만 쓰므로 다른 언어로 적힌 날짜, 이 파일에서 읽지 못한 도면 특성(빈 값으로 덮지 않게) */
function keepAcad(f: FieldPart, shown: string | undefined, ctx: FieldContext): boolean {
  if (!shown || shown === FIELD_EMPTY) return false;
  if (/ddd|MMM|t/.test(f.format) && /Date$/i.test(f.body.trim())) return !/[가-힣]/.test(shown);
  const v = evaluateField(f, ctx);
  // 좌표 형식(%pt)은 공개 문서에 없어, 보이는 성분 수가 이 앱의 풀이와 다르면 AutoCAD 값을 둔다
  return v === FIELD_EMPTY || (/%pt\d/.test(f.format) && v?.split(',').length !== shown.split(',').length);
}

/**
 * 문자 객체 하나의 필드를 다시 평가한다(블록 참조는 속성마다). 다른 명령이 내용을 바꾼 문자는 필드를 뗀다.
 * auto: FIELDEVAL 자동 갱신(열기·저장·플롯·재생성) — 날짜 및 시간 Date 필드는 지금 보이는 값 그대로(702차 — FIELDEVAL 도움말 Note: Date 필드는
 * UPDATEFIELD로만 고침). 지금 글에서 그 값을 되찾지 못하면 그 글은 고치지 않는다
 */
export function updateEntityFields<T extends Entity>(e: T, ctx: FieldContext, opt: { auto?: boolean } = {}): UpdateResult<T> {
  if (e.type === 'INSERT') {
    let fields = 0;
    let changed = false;
    let stale = 0;
    let kept = 0;
    const attribs = e.attribs.map((a) => {
      const r = updateEntityFields(a as unknown as Entity, ctx, opt);
      fields += r.fields;
      stale += r.stale;
      kept += r.kept;
      changed ||= r.changed;
      return r.entity as unknown as AttribEntity;
    });
    return { entity: changed ? ({ ...e, attribs } as T) : e, fields, changed, stale, kept };
  }
  const same = (fields = 0, kept = 0): UpdateResult<T> => ({ entity: e, fields, changed: false, stale: 0, kept });
  if (!isFieldHost(e)) return same();
  const own = fieldTemplate(e);
  // AutoCAD가 만든 필드는 UPDATEFIELD로 고른 때만 셈한다(749차 결정 — 저장·재생성이 남의 도면의 글을 말없이 바꾸지 않게). 한 번 고친 글은 이 앱의 기록이 붙는다
  const acad = own || opt.auto ? null : acadField(ctx.doc, e);
  const tpl = own ?? acad?.template;
  if (!tpl) return same();
  if (own && isFieldStale(e)) return { entity: { ...e, xdata: withFieldTemplate(e.xdata, null) } as T, fields: 0, changed: true, stale: 1, kept: 0 };
  const fields = splitFields(tpl).filter((p): p is FieldPart => p.kind === 'field');
  const now = decodeCadEscapes(e.text);
  let shown = acad ? acad.shown : undefined;
  if (acad && !shown) return same(fields.length, fields.length);
  const held = opt.auto ? heldDateValues(tpl, now) : new Map<number, string>();
  if (held === null) return same();
  // 이 앱이 셈하지 못하는 필드는 「####」로 덮지 않고 지금 값을 둔다(749차)
  let kept = 0;
  for (const [i, f] of fields.entries()) {
    if (held.has(i) || (canEvaluate(f, ctx) && !(acad && keepAcad(f, shown?.get(i), ctx)))) continue;
    if (shown === undefined) shown = shownValues(tpl, now);
    const v = shown?.get(i);
    if (v === undefined) return same(fields.length, fields.length);
    held.set(i, v);
    kept++;
  }
  const r = evaluateTemplate(tpl, ctx, { mtext: e.type === 'MTEXT', held });
  if (r.text === now) return same(r.fields, kept);
  return { entity: { ...e, text: r.text, xdata: withFieldTemplate(e.xdata, tpl, decodeCadEscapes(r.text)) } as T, fields: r.fields, changed: true, stale: 0, kept };
}

/** 템플릿으로 새 내용과 확장 자료를 만든다 */
export function applyTemplate<T extends FieldHost>(e: T, template: string, ctx: FieldContext): T {
  const r = evaluateTemplate(template, ctx, { mtext: e.type === 'MTEXT' });
  return { ...e, text: r.text, xdata: withFieldTemplate(e.xdata, template, decodeCadEscapes(r.text)) };
}
