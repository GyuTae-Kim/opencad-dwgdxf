/**
 * XCLIP 자르기 경계 만들기·바꾸기·지우기(UI 없음).
 * AutoCAD와 같은 구조: 블록 참조의 확장 사전 → ACAD_FILTER 사전 → SPATIAL 항목의 SPATIAL_FILTER.
 * 경계는 자를 때의 WCS 점(원점 0, 법선 Z, 클립 변환 = 단위)이고, 블록 참조 변환의 역행렬로 블록 좌표에 묶는다.
 */
import type { CadDocument, DictionaryObject, InsertEntity, SpatialFilterObject, Vec2, Vec3 } from '../core/model';
import { tableKey } from '../core/model';
import { type Mat, apply, multiply, ocsMatrix, rotationZ, scaling, translation } from '../geom/matrix';
import { keyhole, keyholeInner } from './geom/keyhole';
import { pointInPolygon } from './geom/selpoly';
import type { EditOp } from './session';

const I12 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

function isDict(o: unknown): o is DictionaryObject {
  const t = (o as { type?: string } | undefined)?.type;
  return t === 'DICTIONARY' || t === 'ACDBDICTIONARYWDFLT';
}

function entry(d: DictionaryObject | null, k: string): string | undefined {
  if (!d) return undefined;
  for (const [n, h] of d.entries) if (n.toUpperCase() === k) return h;
  return undefined;
}

/** 블록 참조 → (확장 사전, ACAD_FILTER 사전, SPATIAL_FILTER) */
export function xclipParts(doc: CadDocument, e: InsertEntity): { xdict: DictionaryObject | null; filters: DictionaryObject | null; filter: SpatialFilterObject | null } {
  const xo = e.xdict ? doc.objects.get(e.xdict) : undefined;
  const xdict = isDict(xo) ? xo : null;
  const fh = entry(xdict, 'ACAD_FILTER');
  const fo = fh ? doc.objects.get(fh) : undefined;
  const filters = isDict(fo) ? fo : null;
  const sh = entry(filters, 'SPATIAL');
  const so = sh ? doc.objects.get(sh) : undefined;
  return { xdict, filters, filter: so?.type === 'SPATIAL_FILTER' ? (so as SpatialFilterObject) : null };
}

/** 블록 좌표 → WCS 변환의 역행렬(4×3, 행 우선) */
export function inverseInsertTransform(doc: CadDocument, e: InsertEntity): number[] {
  const bp = doc.blocks.get(tableKey(e.block))?.basePoint ?? { x: 0, y: 0, z: 0 };
  const sx = e.scale.x || 1;
  const sy = e.scale.y || 1;
  const sz = e.scale.z || 1;
  const c = Math.cos(-e.rotation);
  const s = Math.sin(-e.rotation);
  // p_block = S⁻¹ · R(−rot) · (OCS⁻¹ · p − ins) + bp
  const tx = -e.insert.x;
  const ty = -e.insert.y;
  const tz = -e.insert.z;
  const inv = [c / sx, -s / sx, 0, (c * tx - s * ty) / sx + bp.x, s / sy, c / sy, 0, (s * tx + c * ty) / sy + bp.y, 0, 0, 1 / sz, tz / sz + bp.z];
  // 760차: 돌출이 −Z인(거울에 비친) 참조의 삽입점·회전은 OCS 값이다 — 전에는 WCS로 읽어 경계가 X로 뒤집힌 자리에 걸렸다. OCS의 역은 전치
  const o = ocsMatrix(e.extrusion);
  return o ? [...multiply(inv as unknown as Mat, new Float64Array([o[0]!, o[4]!, o[8]!, 0, o[1]!, o[5]!, o[9]!, 0, o[2]!, o[6]!, o[10]!, 0]))] : inv;
}

/** 블록 좌표 → WCS 변환(블록 참조 하나) */
export function insertToWorld(doc: CadDocument, e: InsertEntity): Mat {
  const bp = doc.blocks.get(tableKey(e.block))?.basePoint ?? { x: 0, y: 0, z: 0 };
  const local = multiply(translation(e.insert.x, e.insert.y, e.insert.z), multiply(rotationZ(e.rotation), multiply(scaling(e.scale.x || 1, e.scale.y || 1, e.scale.z || 1), translation(-bp.x, -bp.y, -bp.z))));
  const o = ocsMatrix(e.extrusion);
  return o ? multiply(o, local) : local;
}

/**
 * 필터에 적힌 경계의 꼭짓점(필터의 좌표)과 반전 여부. 점 둘은 네모의 두 구석이고, 반전한 경계는 그림을 두르는 네모까지 한 다각형으로 적힌다
 * (keyhole.ts — 763차). 화면은 그 네모 밖도 보인다: 자른 뒤에 참조 도면이 커져도 가려지지 않는다
 */
export function filterBoundary(f: SpatialFilterObject): { pts: Vec2[]; inverted: boolean } {
  const b = f.boundary;
  if (b.length === 2) {
    const [p, q] = b as [Vec2, Vec2];
    return { pts: [p, { x: q.x, y: p.y }, q, { x: p.x, y: q.y }], inverted: !!f.inverted };
  }
  const hole = b.length < 9 ? null : keyholeInner(b.flatMap((p) => [p.x, p.y]));
  return hole ? { pts: pointsOf(hole), inverted: !f.inverted } : { pts: b, inverted: !!f.inverted };
}

const pointsOf = (p: readonly number[]): Vec2[] => Array.from({ length: p.length >> 1 }, (_, i) => ({ x: p[i * 2]!, y: p[i * 2 + 1]! }));

/**
 * 자르기 경계를 새로 둔다(있으면 바꾼다). boundary는 WCS 점(직사각형은 두 구석도 됨).
 * around를 주면 자르기 반전(경계 안쪽을 가린다): 블록 참조의 그림을 두르는 WCS 점들 [x, y, …]
 */
export function setXclipOps(doc: CadDocument, e: InsertEntity, block: string, boundary: Vec2[], newHandle: () => string, around?: readonly number[]): EditOp[] {
  const ops: EditOp[] = [];
  const parts = xclipParts(doc, e);
  let xdict = parts.xdict;
  let ins = e;
  if (!xdict) {
    xdict = { type: 'DICTIONARY', handle: newHandle(), owner: e.handle, entries: new Map(), hardOwner: false, cloning: 1 };
    ins = { ...e, xdict: xdict.handle };
    ops.push({ kind: 'modify', block, before: e, after: ins });
  }
  let filters = parts.filters;
  if (!filters) {
    filters = { type: 'DICTIONARY', handle: newHandle(), owner: xdict.handle, reactors: [xdict.handle], entries: new Map(), hardOwner: false, cloning: 1 };
    const entries = new Map(xdict.entries);
    entries.set('ACAD_FILTER', filters.handle);
    ops.push({ kind: 'object', key: xdict.handle, before: parts.xdict, after: { ...xdict, entries } });
    ops.push({ kind: 'object', key: filters.handle, before: null, after: filters });
  }
  const sf: SpatialFilterObject = {
    type: 'SPATIAL_FILTER',
    handle: parts.filter?.handle ?? newHandle(),
    owner: filters.handle,
    reactors: [filters.handle],
    // 반전: 넉넉히 두른다 — 다른 프로그램은 두른 네모 밖을 가린다
    boundary: around ? pointsOf(keyhole(boundary.flatMap((p) => [p.x, p.y]), around, 10)) : boundary.map((p) => ({ x: p.x, y: p.y })),
    normal: { x: 0, y: 0, z: 1 },
    origin: { x: 0, y: 0, z: 0 },
    displayBoundary: true,
    inverseBlockTransform: inverseInsertTransform(doc, ins),
    clipTransform: [...I12],
  };
  if (!parts.filter) {
    const entries = new Map(filters.entries);
    entries.set('SPATIAL', sf.handle);
    ops.push({ kind: 'object', key: filters.handle, before: parts.filters ? filters : null, after: { ...filters, entries } });
  }
  ops.push({ kind: 'object', key: sf.handle, before: parts.filter, after: sf });
  // 같은 키의 object 작업은 마지막 것만 남게 합친다(새로 만든 사전에 항목을 더할 때)
  const merged = new Map<string, EditOp>();
  const out: EditOp[] = [];
  for (const op of ops) {
    if (op.kind === 'object') {
      const prev = merged.get(op.key);
      if (prev && prev.kind === 'object') {
        merged.set(op.key, { ...op, before: prev.before });
        continue;
      }
      merged.set(op.key, op);
    } else out.push(op);
  }
  return [...out, ...merged.values(), ...dropNotes(doc, parts.filter)];
}

/** 필터에 딸린 사전과 기록(다른 프로그램이 적은 옛 경계 — 반전하기 전 것 등)을 지운다: 새 경계와 맞지 않는다 */
function dropNotes(doc: CadDocument, f: SpatialFilterObject | null): EditOp[] {
  const seen = new Set<string>();
  const ops: EditOp[] = [];
  const drop = (h: string | undefined) => {
    const o = h && !seen.has(h) ? doc.objects.get(h) : undefined;
    if (!o) return;
    seen.add(h!);
    ops.push({ kind: 'object', key: h!, before: o, after: null });
    if (isDict(o)) for (const x of o.entries.values()) drop(x);
  };
  drop(f?.xdict);
  return ops;
}

/** 자르기 켜기·끄기(SPATIAL_FILTER 71) */
export function enableXclipOps(doc: CadDocument, e: InsertEntity, on: boolean): EditOp[] {
  const f = xclipParts(doc, e).filter;
  if (!f || f.displayBoundary === on) return [];
  const after = { ...f, displayBoundary: on };
  delete after.dwgRaw;
  return [{ kind: 'object', key: f.handle, before: f, after }];
}

/** 자르기 경계 지우기(SPATIAL 항목과 필터 객체) */
export function removeXclipOps(doc: CadDocument, e: InsertEntity): EditOp[] {
  const { filters, filter } = xclipParts(doc, e);
  if (!filters || !filter) return [];
  const entries = new Map([...filters.entries].filter(([k]) => k.toUpperCase() !== 'SPATIAL'));
  return [
    { kind: 'object', key: filters.handle, before: filters, after: { ...filters, entries } },
    { kind: 'object', key: filter.handle, before: filter, after: null },
    ...dropNotes(doc, filter),
  ];
}

/**
 * 다른 도면으로 옮기는 블록 참조의 자르기(확장 사전과 필터)의 새 사본. 경계는 블록 좌표에 묶여 있어 그대로 맞다.
 * owner = 새 블록 참조의 핸들. 자르기가 없으면 null
 */
export function copyXclip(doc: CadDocument, e: InsertEntity, owner: string, newHandle: () => string): { xdict: string; ops: EditOp[] } | null {
  const { filter } = e.xdict ? xclipParts(doc, e) : { filter: null };
  if (!filter) return null;
  const [xdict, filters, handle] = [newHandle(), newHandle(), newHandle()];
  const dict = (h: string, own: string, name: string, item: string): DictionaryObject => ({ type: 'DICTIONARY', handle: h, owner: own, entries: new Map([[name, item]]), hardOwner: false, cloning: 1 });
  const sf: SpatialFilterObject = { ...structuredClone(filter), handle, owner: filters, reactors: [filters] };
  delete sf.xdict;
  delete sf.dwgRaw;
  const objects = [dict(xdict, owner, 'ACAD_FILTER', filters), { ...dict(filters, xdict, 'SPATIAL', handle), reactors: [xdict] }, sf];
  return { xdict, ops: objects.map((after) => ({ kind: 'object', key: after.handle, before: null, after })) };
}

/** 필터의 내용(핸들과 주인은 뺀다) */
function clipOf(f: SpatialFilterObject | null): Partial<SpatialFilterObject> | null {
  if (!f) return null;
  const c: Partial<SpatialFilterObject> = structuredClone(f);
  for (const k of ['handle', 'owner', 'reactors', 'xdict', 'dwgRaw'] as const) delete c[k];
  return c;
}

/**
 * from(src 도면)에 걸린 자르기를 e(doc)에 그대로 둔다: 없으면 지우고, 같으면 아무것도 하지 않는다. 경계는 블록 좌표에 묶여 있어 두 참조의 자리가 달라도 맞다
 * (767차 — 참조 편집의 저장). 돌려준 e가 확장 사전을 새로 가질 수 있다
 */
export function syncXclip<T extends InsertEntity>(doc: CadDocument, e: T, src: CadDocument, from: InsertEntity, newHandle: () => string): { e: T; ops: EditOp[] } {
  const now = xclipParts(src, from);
  // 지운 자르기는 빈 ACAD_FILTER를 남긴다. 그 사전도 없으면 자르기를 건 적이 없다
  if (!now.filters) return { e, ops: [] };
  const want = clipOf(now.filter);
  if (JSON.stringify(want) === JSON.stringify(clipOf(xclipParts(doc, e).filter))) return { e, ops: [] };
  if (!want) return { e, ops: removeXclipOps(doc, e) };
  let out = e;
  const ops: EditOp[] = [];
  for (const op of setXclipOps(doc, e, '', [], newHandle)) {
    if (op.kind === 'modify') out = op.after as T;
    else if (op.kind === 'object' && op.after?.type === 'SPATIAL_FILTER') ops.push({ ...op, after: { ...op.after, ...want } as SpatialFilterObject });
    else ops.push(op);
  }
  return { e: out, ops };
}

/** 지금의 자르기 경계(WCS). 블록 참조가 옮겨졌으면 따라간 자리. 블록 안의 참조는 담은 블록의 변환 m을 준다 */
export function xclipBoundaryWorld(doc: CadDocument, e: InsertEntity, m?: Mat): Vec2[] | null {
  return xclipBoundary3(doc, e, m)?.map(({ x, y }) => ({ x, y })) ?? null;
}

/** xclipBoundaryWorld를 높이까지 */
export function xclipBoundary3(doc: CadDocument, e: InsertEntity, m?: Mat): Vec3[] | null {
  const f = xclipParts(doc, e).filter;
  if (!f) return null;
  const { pts } = filterBoundary(f);
  const ap = (M: number[], p: { x: number; y: number; z: number }) => (M.length >= 12 ? apply(M as unknown as Mat, p.x, p.y, p.z) : p);
  // 경계 → (클립 변환) → 블록 좌표 → 지금 블록 참조 변환
  const plane = ocsMatrix(f.normal);
  const own = insertToWorld(doc, e);
  const M = m ? multiply(m, own) : own;
  return pts.map((p) => {
    const q = plane ? apply(plane, p.x, p.y, 0) : { x: p.x, y: p.y, z: 0 };
    const b = ap(f.inverseBlockTransform, ap(f.clipTransform, { x: q.x + f.origin.x, y: q.y + f.origin.y, z: q.z + f.origin.z }));
    return apply(M, b.x, b.y, b.z);
  });
}

/** 블록 참조의 자르기 경계 안에 점이 보이는지 가리는 함수(자르기가 없거나 꺼져 있으면 null). 블록 안의 참조는 담은 블록의 변환 m을 준다 */
export function xclipShows(doc: CadDocument, e: InsertEntity, m?: Mat): ((x: number, y: number) => boolean) | null {
  const f = e.xdict ? xclipParts(doc, e).filter : null;
  // 766차: 높이까지 옮긴다(전에는 담은 블록의 변환에 높이를 0으로 주어, 기운 참조가 겹치면 경계가 그려진 자리에서 벗어났다)
  const poly = f?.displayBoundary ? xclipBoundaryWorld(doc, e, m) : null;
  if (!poly || poly.length < 3) return null;
  const { inverted } = filterBoundary(f!);
  // 773차: 경계로 치는 거리는 좌표가 아니라 경계의 크기에서(전에는 측량 좌표에서 0.004 — 자르기에 잘린 곡선의 끝이 그만큼 벗어나 잡혔다). 좌표의 끝자리만큼은 봐준다
  const { x: ox, y: oy } = poly[0]!;
  const near = poly.map((p) => ({ x: p.x - ox, y: p.y - oy }));
  const slack = 2 ** -48 * Math.max(Math.abs(ox), Math.abs(oy));
  return (x, y) => pointInPolygon(x - ox, y - oy, near, slack) !== inverted;
}
