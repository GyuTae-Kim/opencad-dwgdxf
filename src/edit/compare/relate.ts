/**
 * 도면 비교의 바뀐 것 목록(785차): 앞 도면의 객체 하나와 뒤 도면의 객체 하나 사이에 무엇이 바뀌었는지. 짝을 고르는 일은 changes.ts가 한다.
 *
 * 앞 객체를 앱의 MOVE · ROTATE · SCALE · MIRROR와 같은 셈(transformEntity)으로 옮겨 본 뒤, COMPARE와 같은 서명으로 같은지 본다. 그래서 「옮겨졌을 뿐」이라고 한 것은
 * 옮겨 놓으면 COMPARE도 같다고 하는 것이다. 옮겨도 다르면 글 · 유형처럼 자리와 상관없는 칸을 뒤 객체의 것으로 바꿔 다시 본다.
 */
import type { CadDocument, DimensionEntity, Entity, InsertEntity, Vec2 } from '../../core/model';
import { tableKey } from '../../core/model';
import { dimDisplayText, plainText } from '../../app/inquiry';
import { type Affine, affAngle, affApply, affIsIdentity, normAngle } from '../geom/math';
import { gripPoints } from '../geom/grips';
import { planProj } from '../geom/ocs';
import { shapeLength, trueShape } from '../geom/placed';
import { entityBounds, insertionPoint } from '../geom/query';
import { transformEntity } from '../geom/transform';
import { ToleranceGrid } from './grid';
import type { DrawingComparer } from './match';
import { PROP_COLOR, PROP_LAYER, PROP_LINETYPE, PROP_LINEWEIGHT, PROP_LTSCALE, PROP_THICKNESS, PROP_TRANSPARENCY, type Signature, near, nearSignature, normText, plainBlockName } from './signature';

/** 바뀐 것의 갈래 */
export type ChangeKind = 'move' | 'turn' | 'shape' | 'text' | 'dim' | 'attr' | 'block' | 'prop' | 'order' | 'add' | 'del';

/** 값 하나. 글은 도면의 글이라 옮기지 않는다. 도면층처럼 앱이 짓는 값은 앱이 이름을 붙인다 */
export type Value = string | { len: number } | { ang: number } | { num: number } | { color: { aci: number; rgb?: number } } | { weight: number } | { clear: number } | null;

/** 바뀐 점 하나: 이름과 앞뒤의 값(둘 다 없으면 이름만). own = 이름이 도면의 글(속성의 태그) */
export interface Detail {
  kind: ChangeKind;
  label: string;
  own?: boolean;
  from?: Value;
  to?: Value;
}

/** 옮긴 법. dx · dy · dz는 그 객체의 대표점이 간 만큼 */
export interface Motion {
  m: Affine;
  dx: number;
  dy: number;
  dz: number;
  /** 도는 각(라디안, −π ~ π). 거울이면 비춘 축의 각 */
  angle: number;
  scale: number;
  mirror: boolean;
}

/** 객체의 자리와 방향 */
export interface Frame {
  /** 대표점: 그리는 차례가 달라도 같은 자리 */
  at: Vec2;
  z: number;
  /** 제 방향(라디안). 방향이 없으면 null */
  ang: number | null;
  /** 대표점에서 가장 먼 점까지 */
  size: number;
  /** 모양을 정하는 점들(가운데 그립은 뺀다) */
  verts: Vec2[];
}

/** 짝이 될 수 있는 종류: 2D 폴리선은 옛 형식으로 저장하면 다른 종류로 적힌다(서명도 둘을 같게 본다) */
export const family = (e: Entity): string => (e.type === 'POLYLINE' && e.kind === '2d' ? 'LWPOLYLINE' : e.type);

/** 점들의 가운데가 대표점인 종류: 시작점이 달라도 같다 */
const MEAN = new Set<Entity['type']>(['LINE', 'LWPOLYLINE', 'POLYLINE', 'SPLINE', 'HATCH', 'MPOLYGON', 'SOLID', 'TRACE', '3DFACE', 'MLINE', 'LEADER', 'MULTILEADER', 'MESH']);

export function frameOf(e: Entity, doc: CadDocument): Frame {
  const grips = gripPoints(e.type === 'HATCH' && e.associative ? { ...e, associative: false } : e, doc);
  const verts: Vec2[] = [];
  let mid: Vec2 | null = null;
  for (const g of grips) {
    if (g.kind === 'mid' && e.type !== 'XLINE') mid = g.point;
    else if (g.kind !== 'cen' && g.kind !== 'qua' && g.id !== 'textMid' && !(e.type === 'INSERT' && g.id !== 'ins')) verts.push(g.point);
  }
  let at: Vec2 | undefined;
  if (MEAN.has(e.type)) {
    let x = 0;
    let y = 0;
    for (const p of verts) {
      x += p.x / verts.length;
      y += p.y / verts.length;
    }
    if (verts.length) at = { x, y };
  }
  at ??= grips.find((g) => g.kind === 'cen')?.point ?? (e.type === 'DIMENSION' ? verts[0] : (insertionPoint(e) ?? undefined));
  let size = 0;
  if (!at) {
    // ACIS 형상처럼 그립이 없는 종류는 상자로 본다
    const b = entityBounds(e, doc);
    at = b ? { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 } : { x: 0, y: 0 };
    if (b) size = Math.hypot(b.maxX - b.minX, b.maxY - b.minY) / 2;
  }
  for (const p of verts) size = Math.max(size, Math.hypot(p.x - at.x, p.y - at.y));
  if (e.type === 'CIRCLE' || e.type === 'ARC') size = e.radius;
  else if (e.type === 'ELLIPSE') size = Math.hypot(e.majorAxis.x, e.majorAxis.y);
  return { at, z: heightOf(e), ang: directionOf(e, at, size, verts, mid), size, verts };
}

function directionOf(e: Entity, at: Vec2, size: number, verts: readonly Vec2[], mid: Vec2 | null): number | null {
  const to = (p: Vec2 | undefined): number | null => (p && (p.x !== at.x || p.y !== at.y) ? Math.atan2(p.y - at.y, p.x - at.x) : null);
  switch (e.type) {
    case 'POINT':
    case 'CIRCLE':
      return null;
    case 'ARC':
      return to(mid ?? undefined);
    case 'LINE':
      return Math.atan2(e.end.y - e.start.y, e.end.x - e.start.x);
    case 'ELLIPSE':
      return Math.atan2(e.majorAxis.y, e.majorAxis.x);
    case 'INSERT':
      // 거울에 비춘 블록은 X 축척이 음수라 제 X축이 반대쪽을 본다
      return affAngle(planProj(e.extrusion, 0), e.rotation + (e.scale.x < 0 ? Math.PI : 0));
    case 'TEXT':
    case 'ATTRIB':
    case 'ATTDEF':
    case 'SHAPE':
      return affAngle(planProj(e.extrusion, 0), e.rotation);
    case 'MTEXT':
      return e.direction ? Math.atan2(e.direction.y, e.direction.x) : e.rotation;
    case 'TOLERANCE':
    case 'ACAD_TABLE':
    case 'XLINE':
    case 'RAY':
      return Math.atan2(e.direction.y, e.direction.x);
    case 'IMAGE':
    case 'WIPEOUT':
      return Math.atan2(e.uVector.y, e.uVector.x);
    case 'PDFUNDERLAY':
    case 'DWFUNDERLAY':
    case 'DGNUNDERLAY':
      return e.rotation;
    default:
      // 가장 먼 점의 쪽. 같은 거리면(네모) 앞엣것이라 끝자리가 달라도 같은 점을 고른다
      return size > 0 ? to(verts.find((p) => Math.hypot(p.x - at.x, p.y - at.y) >= size * (1 - 1e-6))) : null;
  }
}

/** 대표 높이(Z) */
function heightOf(e: Entity): number {
  const flip = e.extrusion && e.extrusion.z < 0 ? -1 : 1;
  switch (e.type) {
    case 'LINE':
      return (e.start.z + e.end.z) / 2;
    case 'POINT':
      return e.position.z;
    case 'CIRCLE':
    case 'ARC':
      return flip * e.center.z;
    case 'ELLIPSE':
      return e.center.z;
    case 'LWPOLYLINE':
    case 'HATCH':
    case 'MPOLYGON':
      return flip * (e.elevation ?? 0);
    case 'TEXT':
    case 'ATTDEF':
    case 'ATTRIB':
    case 'INSERT':
      return flip * (e.insert.z ?? 0);
    case 'MTEXT':
      return e.insert.z ?? 0;
    case 'DIMENSION':
      return e.defPoint.z;
    default:
      return 0;
  }
}

/** b의 자리와 방향을 a의 것에 맞추는 옮김. turn = 도는 각(거울이면 축의 각의 두 배) */
function motion(b: Frame, a: Frame, turn: number, scale = 1, mirror = false): Motion {
  const c = Math.cos(turn) * scale;
  const s = Math.sin(turn) * scale;
  const L = mirror ? [c, s, s, -c] : [c, s, -s, c];
  const m: Affine = [L[0]!, L[1]!, L[2]!, L[3]!, a.at.x - (L[0]! * b.at.x + L[2]! * b.at.y), a.at.y - (L[1]! * b.at.x + L[3]! * b.at.y)];
  const angle = mirror ? normAngle(turn / 2) % Math.PI : signed(turn);
  return { m, dx: a.at.x - b.at.x, dy: a.at.y - b.at.y, dz: a.z - b.z, angle, scale, mirror };
}

/** −π < 각 ≤ π. 끝자리만 남은 0은 0으로 */
export function signed(rad: number): number {
  let r = normAngle(rad);
  if (r > Math.PI) r -= 2 * Math.PI;
  return Math.abs(r) < 1e-12 ? 0 : r;
}

export const isStill = (t: Motion, tol: number): boolean => isShift(t) && Math.abs(t.dx) <= tol && Math.abs(t.dy) <= tol && Math.abs(t.dz) <= tol;
export const isShift = (t: Motion): boolean => !t.mirror && t.scale === 1 && t.angle === 0;

/** 자리와 상관없는 칸: 이름과 값의 꼴. 이름이 없는 것은 「그 밖의 값」이다 */
type Field = readonly [key: string, label?: string, how?: 'len' | 'ang' | 'num' | 'name' | 'size'];
export const REST = '그 밖의 값';
const TEXTS: readonly Field[] = [['height', '문자 높이', 'len'], ['style', '문자 스타일', 'name'], ['widthFactor', '폭 비율', 'num'], ['oblique', '기울기 각도', 'ang'], ['generation']];
const HATCHES: readonly Field[] = [['patternName', '무늬', 'name'], ['patternScale', '무늬 축척', 'num'], ['patternAngle', '무늬 각도', 'ang'], ['patternLines'], ['solid'], ['patternType'], ['patternDouble'], ['hatchStyle'], ['gradient'], ['fillColor']];
const PICTURES: readonly Field[] = [['clipping'], ['clipBoundaryType'], ['clipInverted'], ['displayFlags'], ['brightness', '밝기', 'num'], ['contrast', '대비', 'num'], ['fade', '흐리기', 'num'], ['clipBoundary']];
const FIELDS: Partial<Record<Entity['type'], readonly Field[]>> = {
  CIRCLE: [['radius', '반지름', 'size']],
  ARC: [['radius', '반지름', 'size']],
  LWPOLYLINE: [['constantWidth', '폭', 'len'], ['widths'], ['plinegen']],
  TEXT: TEXTS,
  ATTDEF: [...TEXTS, ['tag', '태그', 'name'], ['prompt', '프롬프트', 'name'], ['attFlags'], ['mtext']],
  MTEXT: [['height', '문자 높이', 'len'], ['style', '문자 스타일', 'name'], ['width', '문자 폭', 'len'], ['attachment'], ['drawingDirection'], ['lineSpacingStyle'], ['lineSpacingFactor'], ['backgroundFlags'], ['backgroundColor'], ['backgroundScale'], ['columns']],
  DIMENSION: [['dimStyle', '치수 스타일', 'name'], ['overrides'], ['attachment'], ['lineSpacingStyle'], ['lineSpacingFactor'], ['leaderLength'], ['textRotation'], ['dimType'], ['textMid']],
  LEADER: [['dimStyle', '치수 스타일', 'name'], ['arrowHead'], ['pathType'], ['creation'], ['textHeight'], ['textWidth']],
  TOLERANCE: [['dimStyle', '치수 스타일', 'name'], ['overrides']],
  INSERT: [['scale', '축척', 'size'], ['columnCount'], ['rowCount'], ['columnSpacing'], ['rowSpacing']],
  HATCH: HATCHES,
  MPOLYGON: HATCHES,
  IMAGE: PICTURES,
  WIPEOUT: PICTURES,
  ACAD_TABLE: [['tableStyle', '테이블 스타일', 'name'], ['rowHeights'], ['columnWidths']],
};

type Loose = Record<string, unknown>;
const get = (e: Entity, k: string): unknown => (e as unknown as Loose)[k];

function sameValue(x: unknown, y: unknown, tol: number): boolean {
  if (typeof x === 'number' && typeof y === 'number') return near(x, y, tol);
  if (typeof x === 'string' && typeof y === 'string') return x.toUpperCase() === y.toUpperCase();
  if (x && y && typeof x === 'object' && typeof y === 'object') {
    const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
    for (const k of keys) if (!sameValue((x as Loose)[k], (y as Loose)[k], tol)) return false;
    return true;
  }
  return x === y || (!x && !y);
}

/** 객체에 적힌 글: 서식째. 글이 없는 종류는 null */
export function rawText(e: Entity): string | null {
  switch (e.type) {
    case 'TEXT':
    case 'ATTDEF':
    case 'MTEXT':
    case 'TOLERANCE':
      return normText(e.text);
    case 'MULTILEADER':
      return e.context.text ? normText(e.context.text.text) : null;
    case 'ACAD_TABLE':
      return e.cells ? e.cells.map((c) => normText(c.text)).join('\t') : null;
    default:
      return null;
  }
}

const readable = (e: Entity, raw: string): string => (e.type === 'MTEXT' || e.type === 'MULTILEADER' || e.type === 'ACAD_TABLE' ? plainText(raw) : e.type === 'TEXT' || e.type === 'ATTDEF' ? plainText(raw.replace(/[\\{}]/g, '\\$&')) : raw);

/** 뒤 객체의 글과 유형을 입힌 앞 객체. 자리와 모양은 앞 객체(옮긴 것)의 것 그대로다 */
function dressed(t: Entity, a: Entity): Entity {
  const out = { ...t } as unknown as Loose;
  const from = a as unknown as Loose;
  for (const [k] of FIELDS[a.type] ?? []) out[k] = from[k];
  if (a.type === 'MULTILEADER' && t.type === 'MULTILEADER') {
    if (a.context.text && t.context.text) out.context = { ...t.context, text: { ...t.context.text, text: a.context.text.text } };
  } else if (a.type === 'INSERT' && t.type === 'INSERT') {
    out.block = a.block;
    // 속성은 describe가 태그마다 견준다
    out.attribs = a.attribs;
  } else if ('text' in a) out.text = a.text;
  else if (a.type === 'ACAD_TABLE' && t.type === 'ACAD_TABLE' && a.cells?.length === t.cells?.length) out.cells = a.cells;
  return out as unknown as Entity;
}

/** 자리만 다른지(whole), 글 · 유형까지 바꿔 끼우면 같은지(form), 모양이 다른지(null) */
export type Fit = 'whole' | 'form' | null;
export interface Link {
  t: Motion;
  fit: Fit;
}

/** 객체를 그만큼 옮긴 것(앱의 MOVE · ROTATE · SCALE · MIRROR와 같은 셈). 옮길 수 없는 종류면 null */
export function movedBy(b: Entity, t: Motion, doc: CadDocument): Entity | null {
  if (affIsIdentity(t.m, 0) && !t.dz) return b;
  // 치수와 표의 그림 블록은 견주지 않으므로 옮기지 않는다
  const src = 'block' in b && b.type !== 'INSERT' ? ({ ...b, block: '' } as Entity) : b;
  const r = transformEntity(src, t.m, doc, { dz: t.dz, deferDimBlocks: true });
  return r.replace?.[0] ?? r.add?.[0] ?? null;
}

export class Relater {
  constructor(
    readonly before: CadDocument,
    readonly after: CadDocument,
    /** 특성을 빼고 견주는 비교(앞 = 첫 도면) */
    readonly shapes: DrawingComparer,
    /** COMPARE의 설정 그대로 견주는 비교 */
    readonly full: DrawingComparer,
    /** 좌표를 견주는 허용 오차: 두 도면의 반올림이 겹친 만큼 넉넉히 */
    readonly tol: number,
  ) {}

  /** t로 옮긴 앞 객체. 옮길 수 없는 종류(ACIS 형상)면 null */
  moved(b: Entity, t: Motion): Entity | null {
    return movedBy(b, t, this.before);
  }

  private sameAs(t: Entity, a: Entity): boolean {
    const x = this.shapes.signature(0, tidy(t));
    const y = this.shapes.signature(1, tidy(a));
    return sameKey(x, y) && nearSignature(x, y, this.tol);
  }

  /** 그 옮김으로 맞는지 */
  fitAt(b: Entity, a: Entity, t: Motion, dress = true): Fit {
    const m = this.moved(b, t);
    if (!m || family(m) !== family(a)) return null;
    if (this.sameAs(m, a)) return 'whole';
    return dress && this.sameAs(dressed(m, a), a) ? 'form' : null;
  }

  /** 앞 객체를 어떻게 옮기면 뒤 객체가 되는지. 옮기기 · 돌리기 · 거울 · 크기 바꾸기의 차례로 본다 */
  relate(b: Entity, fb: Frame, a: Entity, fa: Frame): Link {
    // 블록은 놓인 법만 먼저 본다. 거울에 비춘 블록의 속성 글은 읽을 수 있게 따로 놓인다
    if (b.type === 'INSERT' && a.type === 'INSERT' && (b.attribs.length || a.attribs.length)) {
      const { t, fit } = this.relate({ ...b, attribs: [] }, fb, { ...a, attribs: [] }, fa);
      return { t, fit: fit === 'whole' ? this.fitAt(b, a, t) : fit };
    }
    const shift = motion(fb, fa, 0);
    // 제자리에서 끝자리만 다르면 옮긴 것이 아니다
    const still = isStill(shift, this.tol) ? { ...shift, m: [1, 0, 0, 1, 0, 0] as Affine, dx: 0, dy: 0, dz: 0 } : null;
    const move = still ?? shift;
    const first = this.fitAt(b, a, move);
    if (first === 'whole') return { t: move, fit: first };
    const turns: Motion[] = [];
    if (fb.ang !== null && fa.ang !== null) {
      const turn = signed(fa.ang - fb.ang);
      const rigid = Math.abs(turn) > 1e-9 ? motion(fb, fa, turn) : null;
      if (rigid) turns.push(rigid);
      // 글은 거울에 비춰도 읽을 수 있게 두므로 돌거나 옮긴 것과 가를 수 없다
      if (b.type !== 'LINE' && rawText(b) === null) turns.push(motion(fb, fa, fa.ang + fb.ang, 1, true));
      // 크기만 따로 적는 종류(글자 · 블록 · 원 · 호)는 칸으로 견준다
      const grow = fb.size > 0 && fa.size > 0 ? fa.size / fb.size : 1;
      if ((MEAN.has(b.type) || b.type === 'ELLIPSE') && b.type !== 'LINE' && Math.abs(grow - 1) > 1e-6) turns.push(motion(fb, fa, Math.abs(turn) > 1e-6 ? turn : 0, grow));
      for (const t of turns) if (this.fitAt(b, a, t, false) === 'whole') return { t, fit: 'whole' };
      if (first) return { t: move, fit: first };
      if (rigid && this.fitAt(b, a, rigid) === 'form') return { t: rigid, fit: 'form' };
    }
    return { t: move, fit: first };
  }

  /** 제 크기의 변화까지 넣은 옮김. 함께 커진 묶음을 찾을 때 쓴다. 크기가 그대로면 null */
  grown(b: Entity, fb: Frame, a: Entity, fa: Frame): Motion | null {
    const own = (e: Entity, f: Frame): number => (e.type === 'INSERT' ? Math.abs(e.scale.x) : 'height' in e && typeof e.height === 'number' ? e.height : e.type === 'MULTILEADER' ? e.context.scale : f.size);
    const grow = own(a, fa) / own(b, fb);
    if (!(grow > 0) || !Number.isFinite(grow) || Math.abs(grow - 1) < 1e-6) return null;
    const turn = fb.ang === null || fa.ang === null ? 0 : signed(fa.ang - fb.ang);
    return motion(fb, fa, Math.abs(turn) > 1e-9 ? turn : 0, grow);
  }

  /** 바뀐 점들. t로 옮긴 앞 객체와 뒤 객체를 견준다 */
  describe(b: Entity, a: Entity, { t, fit }: Link): Detail[] {
    const out: Detail[] = [];
    const { opt } = this.full;
    const m = (fit ? this.moved(b, t) : null) ?? b;
    if (fit && !isStill(t, 0)) out.push({ kind: isShift(t) ? 'move' : 'turn', label: '' });
    const [tb, ta] = [rawText(b), rawText(a)];
    if (tb !== null && ta !== null && tb !== ta && (opt.text || b.type === 'MULTILEADER' || b.type === 'TOLERANCE')) this.texts(out, b, a, tb, ta);
    if (b.type === 'DIMENSION' && a.type === 'DIMENSION') this.value(out, b, a);
    if (b.type === 'INSERT' && a.type === 'INSERT') this.inserted(out, b, m as InsertEntity, a);
    let rest = false;
    if (fit === 'form') {
      for (const [k, label, how] of FIELDS[a.type] ?? []) {
        const [x, y] = [get(m, k), get(a, k)];
        if (sameValue(x, y, this.tol)) continue;
        if (!label) rest = true;
        else out.push({ kind: how === 'size' ? 'turn' : 'prop', label, from: valueOf(x, how), to: valueOf(y, how) });
      }
    }
    if (!fit) this.measured(out, b, a);
    this.props(out, b, a);
    if (rest || !out.length) out.push({ kind: 'prop', label: REST });
    return out;
  }

  private texts(out: Detail[], b: Entity, a: Entity, tb: string, ta: string): void {
    const [from, to] = [readable(b, tb), readable(a, ta)];
    if (from === to) out.push({ kind: 'prop', label: '글의 서식' });
    else if (b.type === 'ACAD_TABLE' && a.type === 'ACAD_TABLE' && b.cells?.length === a.cells?.length)
      a.cells!.forEach((c, i) => {
        const [x, y] = [plainText(b.cells![i]!.text), plainText(c.text)];
        if (x !== y) out.push({ kind: 'text', label: '글', from: x, to: y });
      });
    else out.push({ kind: 'text', label: '글', from, to });
  }

  private value(out: Detail[], b: DimensionEntity, a: DimensionEntity): void {
    const x = dimDisplayText(this.before, b);
    const y = dimDisplayText(this.after, a);
    const [from, to] = this.full.opt.text ? [x.text, y.text] : [x.formatted, y.formatted];
    if (from !== to) out.push({ kind: 'dim', label: '치수 값', from, to });
    else if (this.full.opt.text && normText(b.text) !== normText(a.text) && (b.text || '<>') !== (a.text || '<>')) out.push({ kind: 'prop', label: '치수 문자' });
  }

  private inserted(out: Detail[], b: InsertEntity, m: InsertEntity, a: InsertEntity): void {
    const anon = (n: string): boolean => n.startsWith('*');
    if (this.full.opt.text) {
      const seen = new Map<string, number>();
      const tag = (x: { tag: string }, n: Map<string, number>): string => {
        const k = x.tag.toUpperCase();
        n.set(k, (n.get(k) ?? 0) + 1);
        return `${k}\n${n.get(k)}`;
      };
      // 함께 옮긴 자리와 다르면 속성만 따로 옮긴 것이다
      let strayed = false;
      const was = new Map(b.attribs.map((x, i) => [tag(x, seen), { ...x, spot: insertionPoint(m.attribs[i]!)! }]));
      seen.clear();
      for (const x of a.attribs) {
        const k = tag(x, seen);
        const old = was.get(k);
        was.delete(k);
        const [from, to] = [old ? plainText(normText(old.mtext?.text ?? old.text)) : null, plainText(normText(x.mtext?.text ?? x.text))];
        if (from !== to) out.push({ kind: 'attr', label: x.tag, own: true, from, to });
        else if (old && (!sameValue(old.spot, insertionPoint(x), this.tol) || !sameValue(m.attribs[0]!.height, a.attribs[0]!.height, this.tol))) strayed = true;
      }
      if (strayed) out.push({ kind: 'prop', label: '속성의 자리나 크기' });
      for (const x of was.values()) out.push({ kind: 'attr', label: x.tag, own: true, from: plainText(normText(x.mtext?.text ?? x.text)), to: null });
    }
    if (!(anon(a.block) && anon(b.block)) && plainBlockName(tableKey(a.block)) !== plainBlockName(tableKey(b.block))) out.push({ kind: 'block', label: '블록', from: b.block, to: a.block });
    else if (!this.full.blockEqual(tableKey(b.block), tableKey(a.block))) out.push({ kind: 'block', label: '블록 내용' });
  }

  /** 모양이 달라진 것: 잴 수 있으면 앞뒤의 크기를 적는다 */
  private measured(out: Detail[], b: Entity, a: Entity): void {
    // 늘인 치수는 값이 말한다
    if (b.type === 'DIMENSION' && out.some((d) => d.kind === 'dim')) return;
    const size = (e: Entity): number | null => {
      if (e.type === 'INSERT' || e.type === 'DIMENSION') return null;
      const s = trueShape(e);
      const n = s ? shapeLength(s) : NaN;
      return Number.isFinite(n) ? n : null;
    };
    const [x, y] = [size(b), size(a)];
    if (x !== null && y !== null && !near(x, y, this.tol * 10)) out.push({ kind: 'shape', label: '길이', from: { len: x }, to: { len: y } });
    else out.push({ kind: 'shape', label: '' });
  }

  private props(out: Detail[], b: Entity, a: Entity): void {
    const { props } = this.full.opt;
    if (!props) return;
    const [lb, la] = [this.before.layers.get(tableKey(b.layer)), this.after.layers.get(tableKey(a.layer))];
    const add = (label: string, from: Value, to: Value): void => void out.push({ kind: 'prop', label, from, to });
    const up = (s: string | undefined): string => (s ?? '').toUpperCase();
    if (props & PROP_LAYER && up(b.layer) !== up(a.layer)) add('도면층', b.layer, a.layer);
    if (props & PROP_COLOR) {
      const by = (e: Entity, l: typeof lb) => (e.color.aci === 256 && e.color.rgb === undefined ? (l?.color ?? e.color) : e.color);
      const [x, y] = [by(b, lb), by(a, la)];
      if (b.color.aci !== a.color.aci || b.color.rgb !== a.color.rgb) add('색상', { color: b.color }, { color: a.color });
      else if (x.aci !== y.aci || x.rgb !== y.rgb) add('도면층의 색상', { color: x }, { color: y });
    }
    if (props & PROP_LINETYPE) {
      const [x, y] = [b.linetype || 'ByLayer', a.linetype || 'ByLayer'];
      if (up(x) !== up(y)) add('선종류', x, y);
      else if (up(x) === 'BYLAYER' && up(lb?.linetype) !== up(la?.linetype)) add('도면층의 선종류', lb?.linetype ?? '', la?.linetype ?? '');
    }
    if (props & PROP_LTSCALE && !near(b.ltscale ?? 1, a.ltscale ?? 1, this.tol)) add('선종류 축척', { num: b.ltscale ?? 1 }, { num: a.ltscale ?? 1 });
    if (props & PROP_LINEWEIGHT) {
      if (b.lineweight !== a.lineweight) add('선가중치', { weight: b.lineweight }, { weight: a.lineweight });
      else if (b.lineweight === -1 && lb && la && lb.lineweight !== la.lineweight) add('도면층의 선가중치', { weight: lb.lineweight }, { weight: la.lineweight });
    }
    if (props & PROP_THICKNESS && !near(b.thickness ?? 0, a.thickness ?? 0, this.tol)) add('두께', { len: b.thickness ?? 0 }, { len: a.thickness ?? 0 });
    if (props & PROP_TRANSPARENCY) {
      if (b.transparency !== a.transparency) add('투명도', { clear: b.transparency }, { clear: a.transparency });
      else if (b.transparency === -1 && lb && la && lb.transparency !== la.transparency) add('도면층의 투명도', { clear: lb.transparency }, { clear: la.transparency });
    }
  }
}

/** 치수의 종류마다 쓰는 정의점(dimPoints와 같다). 파일은 쓰지 않는 점을 적지 않아 (0, 0)으로 읽히는데, 옮기면 그 점도 따라간다 */
const USED: Readonly<Record<number, readonly string[]>> = { 0: ['defPoint2', 'defPoint3'], 1: ['defPoint2', 'defPoint3'], 2: ['defPoint2', 'defPoint3', 'defPoint4', 'defPoint5'], 3: ['defPoint4'], 4: ['defPoint4'], 5: ['defPoint2', 'defPoint3', 'defPoint4'], 6: ['defPoint2', 'defPoint3'] };
const POINTS = ['defPoint2', 'defPoint3', 'defPoint4', 'defPoint5'] as const;
export function tidy(e: Entity): Entity {
  if (e.type !== 'DIMENSION') return e;
  const used = e.subtype === 'ARC_DIMENSION' ? USED[5]! : (USED[e.dimType & 7] ?? POINTS);
  const out = { ...e };
  for (const k of POINTS) if (!used.includes(k)) out[k] = { x: 0, y: 0, z: 0 };
  return out;
}

export const sameKey = (x: Signature, y: Signature): boolean => x.key === y.key;

function valueOf(v: unknown, how: Field[2]): Value {
  if (how === 'size' && v && typeof v === 'object') {
    const s = v as { x: number; y: number; z: number };
    const n = (q: number): string => String(+q.toFixed(4));
    return s.x === s.y && s.y === s.z ? n(s.x) : `${n(s.x)}, ${n(s.y)}, ${n(s.z)}`;
  }
  if (typeof v === 'number') return how === 'ang' ? { ang: v } : how === 'num' ? { num: v } : { len: v };
  return v === undefined || v === null ? '' : String(v);
}

/** 두 객체가 함께 지나는 점의 수(점마다 한 번). 일의 양은 두 객체의 점의 수의 합 */
export function sharedPoints(b: Frame, a: Frame, tol: number): number {
  const spots = new Spots<number>(tol, scaleOf([...a.verts, ...b.verts]));
  a.verts.forEach((p, i) => spots.add('', p, i));
  const used = new Set<number>();
  for (const p of b.verts)
    for (const i of spots.near('', p))
      if (!used.has(i)) {
        used.add(i);
        break;
      }
  return used.size;
}

const scaleOf = (l: readonly Vec2[]): number => l.reduce((m, p) => Math.max(m, Math.abs(p.x), Math.abs(p.y)), 0);

/** 자리로 찾는 표: 열쇠가 같고 허용 오차 안에 있는 것들. 두 자리는 두 축에서 저마다 tol 안이면 같다 */
export class Spots<T> {
  private readonly grid: ToleranceGrid;
  private readonly cells = new Map<string, { p: Vec2; v: T }[]>();
  constructor(
    private readonly tol: number,
    scale: number,
  ) {
    this.grid = new ToleranceGrid(tol, scale);
  }

  add(key: string, p: Vec2, v: T): void {
    const k = `${key}\n${this.grid.cellOf(p.x)},${this.grid.cellOf(p.y)}`;
    const l = this.cells.get(k);
    if (l) l.push({ p, v });
    else this.cells.set(k, [{ p, v }]);
  }

  near(key: string, p: Vec2): T[] {
    const out: T[] = [];
    for (const x of this.grid.cellsNear(p.x))
      for (const y of this.grid.cellsNear(p.y)) for (const s of this.cells.get(`${key}\n${x},${y}`) ?? []) if (near(s.p.x, p.x, this.tol) && near(s.p.y, p.y, this.tol)) out.push(s.v);
    return out;
  }
}

/** 옮긴 자리 */
export const at = (t: Motion, p: Vec2): Vec2 => affApply(t.m, p);
