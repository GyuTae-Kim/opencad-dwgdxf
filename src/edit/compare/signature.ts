/**
 * 도면 비교의 객체 서명: 정확히 같아야 하는 값(종류·이름·문자·플래그)은 열쇠 글로, 허용 오차 안에서 같으면 되는
 * 값(좌표·길이)은 숫자 목록으로, 각도는 따로(도 단위, 원 위에서 360 = 0) 모은다.
 *
 * 같은 모양이면 읽은 형식(DXF·DWG)과 상관없이 같은 서명이 나오도록 다음을 맞춘다.
 * - 없는 돌출 방향은 (0, 0, 1), 없는 두께는 0, 이름은 대문자.
 * - 선(LINE)은 두 끝점을 어느 차례로든, 폴리선과 해치 경계 고리는 시작점과 방향이 달라도 맞춰 본다(762차 — loops.ts).
 * - 2D 폴리선(POLYLINE)은 곡선 맞춤이 없으면 경량 폴리선과 같은 서명(R12로 저장하면 이 꼴로 바뀐다), 조정점 없이 맞춤점만 있는
 *   스플라인은 저장할 때와 같은 셈으로 조정점을 채운다.
 * - 원·호·타원·무한선은 돌출 방향(0, 0, −1)이나 축의 부호만 뒤집어 적은 것도 같은 그림이면 같다(763차 — sameTurned). 두께가 있거나 점선이면
 *   뻗는 쪽과 무늬의 시작점이 달라지므로 적은 그대로 본다. 폴리선도 같다(766차 — 점선이어도 무늬가 같은 정점에서 시작한다).
 * - 글자·솔리드·꽉 찬 해치의 돌출 방향이 아래면 위로 돌려 적은 값으로 서명한다(776차 — turnsUp). 블록 참조도 같다(777차): 돌려 적으면 X 배율이
 *   반대 부호가 되고, X·Y 배율이 모두 음수인 것은 반 바퀴 돌린 것과 같은 그림이라 Y 배율이 늘 양수가 되게 맞춘다.
 * - 무한선은 기준점이 선을 따라 옮겨진 것도 같다(766차 — sameLine). 점선은 무늬가 기준점에서 시작하므로 적은 그대로 본다.
 * - 핸들·소유자·반응자·확장 사전·원본 바이트처럼 파일마다 다른 값은 넣지 않는다.
 */
import type { CadDocument, Entity, HatchEdge, HatchPath, SplineEntity, Vec2, Vec3 } from '../../core/model';
import { tableKey } from '../../core/model';
import { bulgeVertices, lwVertices } from '../../core/lwpoly';
import { ccwSweep } from '../../geom/curves';
import { polyVertices } from '../../core/polyverts';
import { hatchEdges } from '../../core/hatchedges';
import { type Rows, sameRows } from './hatchrows';
import { leaderVertices, splineCtrl, splineFit } from '../../core/flat3';
import { fillFitControl, splineKnotParam } from '../../io/dwg/splineflags';
import { LOOP_STRIDE, type Loop, near, nearLoop } from './loops';
import { isChangeMark } from './marks';
import { pairUp } from './grid';

export { near } from './loops';

/** COMPAREPROPS 비트 */
export const PROP_COLOR = 1;
export const PROP_LAYER = 2;
export const PROP_LINETYPE = 4;
export const PROP_LTSCALE = 8;
export const PROP_LINEWEIGHT = 16;
export const PROP_THICKNESS = 32;
export const PROP_TRANSPARENCY = 64;

export interface CompareOptions {
  /** 허용 오차 자릿수(COMPARETOLERANCE 0–14): 허용 오차 = 10^-n */
  tolerance: number;
  /** 문자 객체 비교(COMPARETEXT) */
  text: boolean;
  /** 해치 비교(COMPAREHATCH) */
  hatch: boolean;
  /** 비교할 특성 비트(COMPAREPROPS) */
  props: number;
  /**
   * 비교에서 뺄 도면층(현재 도면에서 끄거나 동결한 것 — AutoCAD 도움말 「About Comparing Differences Between Drawings」).
   * 주지 않으면 compareDrawings가 두 도면의 도면층 표에서 셈한다(외부 참조 비교는 호스트 도면의 상태로 준다)
   */
  hiddenLayer?: (layer: string) => boolean;
}

export const DEFAULT_OPTIONS: CompareOptions = { tolerance: 6, text: true, hatch: false, props: 0 };

export interface Signature {
  /** 정확히 같아야 하는 값 */
  key: string;
  /** 허용 오차 안에서 같으면 되는 값 */
  nums: number[];
  /** 각도(도, 0 ≤ a < 360) */
  angs: number[];
  /** 블록 참조가 쓰는 블록 이름(대문자): 정의 내용도 같아야 같다 */
  block: string | null;
  /** 공간 해시에 쓰는 대표점(시작점·방향이 달라도 같은 자리)과 크기(반지름처럼 같은 자리의 객체를 가르는 값) */
  ax: number;
  ay: number;
  az: number;
  /** nums의 앞 여섯이 두 끝점이라 거꾸로 맞춰도 같다(LINE) */
  flip: boolean;
  /** 시작점과 방향이 달라도 같은 정점 줄·고리(폴리선, 해치 폴리선 경계) */
  loop: Loop | null;
  /** 차례가 달라도 같은 딸린 서명(해치 경계들) */
  subs: Signature[] | null;
  /** 뒤집어 적어도 같은 그림인 종류(nums·angs의 자리는 entitySignature가 넣은 차례) */
  turn: Turn | null;
  /** 두께가 있거나 점선: 뒤집으면 뻗는 쪽·무늬의 시작점이 다르다 */
  fixed: boolean;
  /** 아래로 적은 것을 위로 돌려 서명했다(turnsUp) */
  down: boolean;
  /** 무늬 해치의 줄들: 한쪽만 아래로 적은 것이면 각도 대신 이것을 견준다(782차) */
  rows: Rows | null;
}

type Turn = 'circle' | 'arc' | 'ellipse' | 'ellipsearc' | 'xline' | 'poly';

/** 문자 객체(COMPARETEXT가 0이면 비교하지 않는다) */
export function isTextEntity(e: Entity): boolean {
  return e.type === 'TEXT' || e.type === 'MTEXT' || e.type === 'ATTDEF';
}

/** 해치(COMPAREHATCH가 0이면 비교하지 않는다) */
export function isHatchEntity(e: Entity): boolean {
  return e.type === 'HATCH' || e.type === 'MPOLYGON';
}

/** 끄거나 동결한 도면층이라 비교하지 않는 객체인지. 블록 안(nested)의 도면층 0은 블록 참조의 도면층을 따르므로 보지 않는다 */
export function onHiddenLayer(e: Entity, opt: CompareOptions, nested = false): boolean {
  return !!opt.hiddenLayer && !(nested && e.layer === '0') && opt.hiddenLayer(e.layer);
}

/** 비교 대상인지(필터로 뺀 객체는 차이 없음으로 둔다). 바뀐 것 목록이 도면에 넣은 표와 번호는 견주지 않는다(786차) */
export function isCompared(e: Entity, opt: CompareOptions, nested = false): boolean {
  if (!nested && isChangeMark(e)) return false;
  if (!opt.text && isTextEntity(e)) return false;
  if (!opt.hatch && isHatchEntity(e)) return false;
  return !onHiddenLayer(e, opt, nested);
}

const DEG = 180 / Math.PI;
const SEP = '\u0001';

/** 각도(라디안) → 0 ≤ 도 < 360 */
export function normDeg(rad: number): number {
  let d = (rad * DEG) % 360;
  if (d < 0) d += 360;
  return d === 360 ? 0 : d;
}

class Builder {
  readonly parts: string[];
  readonly nums: number[] = [];
  readonly angs: number[] = [];
  block: string | null = null;
  ax = NaN;
  ay = NaN;
  az = 0;
  flip = false;
  loop: Loop | null = null;
  subs: Signature[] | null = null;
  turn: Turn | null = null;
  fixed = false;
  down = false;
  rows: Rows | null = null;

  constructor(type: string) {
    this.parts = [type];
  }

  k(...v: (string | number | boolean | undefined)[]): void {
    for (const x of v) this.parts.push(x === undefined ? '' : typeof x === 'boolean' ? (x ? '1' : '0') : String(x));
  }

  n(...v: (number | undefined)[]): void {
    for (const x of v) this.nums.push(x ?? 0);
  }

  /** n(...v)와 같다 — 매듭·가중치처럼 정점 수를 따르는 배열은 펼쳐 넘기지 않는다(110차) */
  nAll(v: readonly (number | undefined)[]): void {
    for (const x of v) this.nums.push(x ?? 0);
  }

  p(v: Vec3 | Vec2 | undefined, z = true): void {
    if (!v) {
      this.nums.push(0, 0);
      if (z) this.nums.push(0);
      return;
    }
    this.nums.push(v.x, v.y);
    if (z) this.nums.push((v as Vec3).z ?? 0);
  }

  a(...rad: (number | undefined)[]): void {
    for (const r of rad) this.angs.push(normDeg(r ?? 0));
  }

  anchor(x: number, y: number): void {
    if (Number.isNaN(this.ax)) {
      this.ax = x;
      this.ay = y;
    }
  }

  finish(): Signature {
    if (Number.isNaN(this.ax)) {
      this.ax = this.nums[0] ?? 0;
      this.ay = this.nums[1] ?? 0;
    }
    return { key: this.parts.join(SEP), nums: this.nums, angs: this.angs, block: this.block, ax: this.ax, ay: this.ay, az: this.az, flip: this.flip, loop: this.loop, subs: this.subs, turn: this.turn, fixed: this.fixed, down: this.down, rows: this.rows };
  }

  /** 정점 줄·고리: 대표점은 상자의 왼쪽 아래(시작점과 방향이 달라도 같다). down = 돌출이 아래라 X가 반대인 좌표 */
  ring(closed: boolean, v: number[], down = false): void {
    this.loop = { closed, v };
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    for (let i = 0; i < v.length; i += LOOP_STRIDE) {
      const x = down ? -v[i]! : v[i]!;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (v[i + 1]! < y0) y0 = v[i + 1]!;
    }
    if (v.length) {
      this.anchor(x0, y0);
      this.az = x1;
    }
  }
}

const Z: Vec3 = { x: 0, y: 0, z: 1 };

function colorKey(c: { aci: number; rgb?: number } | undefined): string {
  if (!c) return 'a256';
  return c.rgb !== undefined ? `r${c.rgb & 0xffffff}` : `a${c.aci}`;
}

const up = (s: string | undefined) => (s ?? '').toUpperCase();

/**
 * 문자 내용: \U+XXXX 이스케이프(옛 DXF 코드 페이지로 저장한 글자)를 글자로, DXF의 캐럿 표기(^J 줄바꿈, ^I 탭,
 * ^M, "^ " = ^)를 제어 문자로 바꾼다(같은 문자를 DXF·DWG로 저장한 것이 같게).
 */
export function normText(t: string | undefined): string {
  if (!t) return '';
  let out = t;
  if (out.indexOf('\\U+') >= 0 || out.indexOf('\\u+') >= 0) out = out.replace(/\\[Uu]\+([0-9A-Fa-f]{4})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
  if (out.indexOf('^') >= 0) out = out.replace(/\^([JIM ])/g, (_, c: string) => (c === 'J' ? '\n' : c === 'I' ? '\t' : c === 'M' ? '\r' : '^'));
  return out;
}

/** 비교 가져오기(COMPAREIMPORT)가 같은 이름의 다른 블록에 붙이는 앞머리(`_$0$_이름`). 뗀 이름이 같고 내용이 같으면 같은 블록이다 */
export function plainBlockName(name: string): string {
  return name.replace(/^_\$\d+\$_(?=.)/, '');
}

/** 해치 경계 하나. sx = −1이면 X를 뒤집은 값(도는 방향도 반대) */
function hatchPath(p: HatchPath, sx: 1 | -1): Signature {
  const s = new Builder('P');
  s.k(p.flags & ~0x100);
  if (p.polyline) {
    const v: number[] = [];
    for (const q of bulgeVertices(p.polyline.verts)) v.push(sx * q.x, q.y, sx * (q.bulge ?? 0), 0, 0);
    s.k(p.polyline.closed, v.length);
    s.ring(true, v);
  }
  for (const e of hatchEdges(p)) hatchEdge(s, e, sx);
  return s.finish();
}

/** 조정점 없이 맞춤점만 있는 스플라인(앱에서 그린 것, 다른 프로그램의 DXF)에 저장할 때와 같은 조정점·매듭을 채운 사본 */
function withControl(e: SplineEntity): SplineEntity {
  if (e.controlVerts.length || !e.fitVerts.length) return e;
  const c = { ...e };
  fillFitControl(c, splineKnotParam(e.flags));
  return c;
}

function hatchEdge(s: Builder, e: HatchEdge, sx: 1 | -1): void {
  s.k(e.type);
  const p = (v: Vec2, sign = 1) => s.n(sign * sx * v.x, sign * v.y);
  /** 도는 방향과 두 각(늘 반시계 차례). 한 바퀴를 도는 원은 어디서 어느 쪽으로 돌아도 같다 */
  const turn = (q: { ccw: boolean; startAngle: number; endAngle: number }, whole: boolean, half: number) => {
    s.k(whole ? 'O' : q.ccw === sx > 0);
    if (whole) s.a(0, 0);
    else if (sx > 0) s.a(q.startAngle, q.endAngle);
    else s.a(half - q.endAngle, half - q.startAngle);
  };
  switch (e.type) {
    case 'line':
      p(e.start);
      p(e.end);
      break;
    case 'arc':
      turn(e, round(e), Math.PI);
      p(e.center);
      s.n(e.radius);
      break;
    case 'ellipse': {
      // 각은 긴 축에서 잰다. 온 타원은 긴 축의 부호가 반대여도 같다
      const whole = round(e);
      const { x, y } = e.majorAxis;
      turn(e, whole, 0);
      p(e.center);
      p(e.majorAxis, whole && (Math.abs(x) > 1e-9 * Math.abs(y) ? sx * x : y) < 0 ? -1 : 1);
      s.n(e.ratio);
      break;
    }
    case 'spline':
      s.k(e.degree, e.rational, e.periodic, e.knots.length, e.controlPoints.length, e.fitPoints?.length ?? 0);
      s.nAll(e.knots);
      for (const c of e.controlPoints) p(c);
      if (e.weights) s.nAll(e.weights);
      for (const f of e.fitPoints ?? []) p(f);
      break;
  }
}

/** 한 바퀴를 도는 해치 경계인지 */
const round = (e: { startAngle: number; endAngle: number }) => 2 * Math.PI - ccwSweep(e.startAngle, e.endAngle) < 1e-6;

/** 핸들이나 파일마다 다른 값을 담는 키(일반 경로에서 뺀다) */
const SKIP_KEYS = new Set([
  'type',
  'handle',
  'owner',
  'layer',
  'linetype',
  'color',
  'lineweight',
  'ltscale',
  'transparency',
  'invisible',
  'paperSpace',
  'extrusion',
  'thickness',
  'xdata',
  'xdict',
  'reactors',
  'plotStyle',
  'material',
  'hyperlink',
  'dwgRaw',
  'rawVersion',
  'imageDef',
  'imageDefReactor',
  'definition',
  'annotation',
  'block',
  'sources',
  'pixelSize',
  'seedPoints',
  'clipBoundary',
]);

/** 원본 태그 중 핸들을 담는 그룹 코드 */
function handleCode(c: number): boolean {
  return c === 5 || c === 105 || (c >= 320 && c <= 369) || (c >= 390 && c <= 399) || c === 480 || c === 481 || c === 1005;
}

function hashBytes(b: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) {
    h ^= b[i]!;
    h = Math.imul(h, 0x01000193);
  }
  return `${b.length}:${(h >>> 0).toString(16)}`;
}

const isAngleKey = (k: string) => /angle|rotation|oblique|param$|twist/i.test(k);

/** 일반 경로: 값을 이름 순서로 훑는다(드문 종류용) */
function walk(s: Builder, v: unknown, key: string, opt: CompareOptions, depth: number): void {
  if (v === undefined || v === null || depth > 8) return;
  if (typeof v === 'number') {
    if (isAngleKey(key)) s.a(v);
    else s.n(v);
    return;
  }
  if (typeof v === 'string') {
    if (!opt.text && /^(text|contents?|textString)$/i.test(key)) return;
    s.k(normText(v));
    return;
  }
  if (typeof v === 'boolean') {
    s.k(v);
    return;
  }
  if (v instanceof Uint8Array) {
    s.k(hashBytes(v));
    return;
  }
  // 평탄 좌표(Float64Array)는 수 배열과 같게
  if (Array.isArray(v) || v instanceof Float64Array) {
    s.k(`[${v.length}`);
    for (const x of v) walk(s, x, key, opt, depth + 1);
    return;
  }
  if (typeof v === 'object') {
    // 색(CadColor)은 특성: COMPAREPROPS 색상 비트가 켜졌을 때만
    if ('aci' in (v as object)) {
      if (opt.props & PROP_COLOR) s.k(colorKey(v as { aci: number; rgb?: number }));
      return;
    }
    const keys = Object.keys(v as object).sort();
    for (const k of keys) {
      if (depth === 0 && SKIP_KEYS.has(k)) continue;
      // props = 다중 지시선 문자의 DXF 쓰기용 값(모델에 없는 그룹 코드): 거쳐 온 판에 따라 있고 없다
      if (/handle$/i.test(k) || k === 'props') continue;
      const x = (v as Record<string, unknown>)[k];
      if (k === 'raw' && Array.isArray(x)) {
        // 원본 태그(ACIS 등): 핸들 코드는 빼고 값만
        for (const t of x as { code: number; value: string | number }[]) if (!handleCode(t.code)) s.k(t.code, t.value);
        continue;
      }
      if (x === undefined) continue;
      s.k(k);
      walk(s, x, k, opt, depth + 1);
    }
  }
}

/**
 * 객체의 서명. doc은 이미지 정의 같은 참조 객체의 이름과 도면층의 값을 찾는 데 쓴다.
 * top은 블록 안이 아닌 객체: ByLayer 특성이면 그 도면층의 값도 넣는다(도움말은 「중첩 블록 안의 ByBlock·ByLayer 특성 바뀜은 찾지 못한다」고만 적는다).
 */
export function entitySignature(e: Entity, opt: CompareOptions, doc?: CadDocument, top = false): Signature {
  const s = new Builder(e.type);
  const sx = (s.down = turnsUp(e, doc)) ? -1 : 1;
  /** 객체 좌표의 점: 위로 돌려 적으면 X와 Z가 반대다 */
  const at = (v: Vec3) => s.n(sx * v.x, v.y, sx * (v.z ?? 0));
  switch (e.type) {
    case 'LINE': {
      // 어느 끝에서 그렸든 같은 선: 대표점은 가운데, 맞춰 볼 때 두 차례를 다 본다
      s.anchor((e.start.x + e.end.x) / 2, (e.start.y + e.end.y) / 2);
      s.flip = true;
      s.p(e.start);
      s.p(e.end);
      break;
    }
    case 'POINT':
      s.anchor(e.position.x, e.position.y);
      s.p(e.position);
      s.a(e.angle);
      break;
    case 'CIRCLE':
      s.anchor(downward(e.extrusion) ? -e.center.x : e.center.x, e.center.y);
      s.az = e.radius;
      s.turn = 'circle';
      s.p(e.center);
      s.n(e.radius);
      break;
    case 'ARC':
      s.anchor(downward(e.extrusion) ? -e.center.x : e.center.x, e.center.y);
      s.az = e.radius;
      s.turn = 'arc';
      s.p(e.center);
      s.n(e.radius);
      s.a(e.startAngle, e.endAngle);
      break;
    case 'ELLIPSE':
      s.anchor(e.center.x, e.center.y);
      s.turn = Math.abs(Math.abs(e.endParam - e.startParam) - 2 * Math.PI) < 1e-9 || e.endParam === e.startParam ? 'ellipse' : 'ellipsearc';
      s.p(e.center);
      s.p(e.majorAxis);
      s.n(e.ratio);
      s.a(e.startParam, e.endParam);
      break;
    case 'LWPOLYLINE': {
      // 폭은 그리는 값으로(정점 폭이 0이면 일정 폭)
      const cw = e.constantWidth ?? 0;
      const v: number[] = [];
      for (const q of lwVertices(e)) v.push(q.x, q.y, q.bulge ?? 0, q.startWidth || cw, q.endWidth || cw);
      s.k(e.closed, e.plinegen, v.length);
      s.ring(e.closed, v, downward(e.extrusion));
      s.turn = 'poly';
      s.n(e.elevation ?? 0);
      break;
    }
    case 'POLYLINE': {
      const ev = polyVertices(e);
      if (e.kind === '2d' && !e.smoothType && !(e.flags & 6) && ev.every((q) => !(q.flags & 25))) {
        const v: number[] = [];
        for (const q of ev) v.push(q.location.x, q.location.y, q.bulge ?? 0, q.startWidth ?? 0, q.endWidth ?? 0);
        const closed = (e.flags & 1) !== 0;
        s.parts[0] = 'LWPOLYLINE';
        s.k(closed, (e.flags & 128) !== 0, v.length);
        s.ring(closed, v, downward(e.extrusion));
        s.turn = 'poly';
        s.n(e.elevation ?? 0);
        break;
      }
      const v0 = ev[0];
      if (v0) s.anchor(v0.location.x, v0.location.y);
      s.k(e.kind, e.flags & 0xff, ev.length, e.mCount, e.nCount, e.smoothType);
      for (const v of ev) {
        s.k(v.flags & 0xff, v.faceIndices?.join(','));
        s.p(v.location);
        s.n(v.bulge ?? 0, v.startWidth ?? 0, v.endWidth ?? 0);
      }
      s.n(e.elevation ?? 0, e.defaultStartWidth ?? 0, e.defaultEndWidth ?? 0);
      break;
    }
    case 'SPLINE': {
      const knots = withControl(e);
      const ctrl = splineCtrl(knots);
      const fit = splineFit(e);
      const p0 = ctrl[0] ?? fit[0];
      if (p0) s.anchor(p0.x, p0.y);
      s.k(e.flags & 0x1f, e.degree, knots.knots.length, ctrl.length, fit.length, !!e.weights, !!e.startTangent, !!e.endTangent);
      for (const c of ctrl) s.p(c);
      s.nAll(knots.knots);
      if (e.weights) s.nAll(e.weights);
      for (const f of fit) s.p(f);
      if (e.startTangent) s.p(e.startTangent);
      if (e.endTangent) s.p(e.endTangent);
      if (e.helix) walk(s, e.helix, 'helix', opt, 1);
      break;
    }
    case 'XLINE':
    case 'RAY':
      s.anchor(e.base.x, e.base.y);
      if (e.type === 'XLINE') s.turn = 'xline';
      s.p(e.base);
      s.p(e.direction);
      break;
    case 'TEXT':
    case 'ATTRIB':
    case 'ATTDEF': {
      // 정렬한 문자는 정렬점이 위치를 정한다(삽입점은 그로부터 계산된 값)
      const h = e.halign;
      const v = e.valign;
      const left = h === 0 && v === 0;
      const both = h === 3 || h === 5;
      const pos = left || both || !e.alignPoint ? e.insert : e.alignPoint;
      s.anchor(sx * pos.x, pos.y);
      at(pos);
      if (both) at(e.alignPoint ?? e.insert);
      // 아래에서 본 글은 거꾸로 쓴 글(비트 2)과 같다
      s.k(normText(e.text), up(e.style), s.down ? e.generation ^ 2 : e.generation, h, v);
      s.n(e.height, e.widthFactor);
      s.a(sx * e.rotation, e.oblique);
      if (e.type !== 'TEXT') {
        const a = e as Extract<Entity, { tag: string }>;
        s.k(up(a.tag), normText(a.prompt), a.attFlags, normText(a.mtext?.text));
      }
      break;
    }
    case 'MTEXT': {
      s.anchor(e.insert.x, e.insert.y);
      s.p(e.insert);
      s.k(normText(e.text), up(e.style), e.attachment, e.drawingDirection, e.lineSpacingStyle, e.backgroundFlags, colorKey(e.backgroundColor), e.columns ? JSON.stringify(e.columns) : '');
      s.n(e.height, e.width, e.lineSpacingFactor, e.backgroundScale);
      s.a(e.direction ? Math.atan2(e.direction.y, e.direction.x) : e.rotation);
      break;
    }
    case 'INSERT': {
      const name = tableKey(e.block);
      // 익명 블록(동적 블록 표현 *U 등)은 이름이 파일마다 달라 내용으로만 비교한다
      s.k(name.startsWith('*') ? name.slice(0, 2) : plainBlockName(name), e.columnCount, e.rowCount);
      s.block = name;
      s.anchor(sx * e.insert.x, e.insert.y);
      at(e.insert);
      // 배율은 여섯 수 가운데 뒤 셋이다(match.ts가 Z 배율의 부호를 본다)
      const half = e.scale.y < 0 ? -1 : 1;
      s.n(half * sx * e.scale.x, half * e.scale.y, sx * e.scale.z);
      s.a(sx * e.rotation + (half < 0 ? Math.PI : 0));
      // 줄과 칸의 간격은 배율과 상관없이 돌리기만 한다
      if (e.columnCount > 1) s.n(half * sx * e.columnSpacing);
      if (e.rowCount > 1) s.n(half * e.rowSpacing);
      if (opt.text) {
        s.k(e.attribs.length);
        for (const a of e.attribs) {
          // 속성은 제 돌출 방향을 따른다. 아래로 적은 글은 거꾸로 쓴 글이다
          const down = turnsUp(a, doc);
          const ax = down ? -1 : 1;
          s.k(up(a.tag), normText(a.text), a.attFlags & 1, up(a.style), a.halign, a.valign, normText(a.mtext?.text), (down ? a.generation ^ 2 : a.generation) & 2);
          const pos = (a.halign === 0 && a.valign === 0) || !a.alignPoint ? a.insert : a.alignPoint;
          s.n(ax * pos.x, pos.y, ax * (pos.z ?? 0));
          s.n(a.height, a.widthFactor);
          s.a(ax * a.rotation);
        }
      }
      break;
    }
    case 'DIMENSION': {
      s.anchor(e.defPoint.x, e.defPoint.y);
      s.k(e.subtype, (e.dimType & 0x0f) | (e.dimType & 0x40), up(e.dimStyle), e.attachment, e.lineSpacingStyle);
      // 「<>」만 적은 글은 비워 둔 것과 같다(잰 값)
      if (opt.text) s.k(e.text === '<>' ? '' : normText(e.text));
      if (e.overrides) {
        const ks = Object.keys(e.overrides).sort((a, b) => Number(a) - Number(b));
        // 핸들 재지정(화살표 블록 등 340번대)은 파일마다 달라 뺀다
        for (const k of ks) {
          if (handleCode(Number(k))) continue;
          const v = e.overrides[Number(k)];
          s.k(k);
          if (typeof v === 'number') s.n(v);
          else s.k(String(v));
        }
      }
      s.p(e.defPoint);
      // 문자 위치는 사용자가 옮겼을 때(70 비트 128)만: 아니면 치수 스타일로 계산된 값이라 그리는 프로그램마다 조금 다르다
      if (e.dimType & 128) s.p(e.textMid);
      s.p(e.defPoint2);
      s.p(e.defPoint3);
      s.p(e.defPoint4);
      s.p(e.defPoint5);
      s.n(e.leaderLength, e.lineSpacingFactor);
      s.a(e.rotation, e.obliqueAngle, e.textRotation);
      if (e.arc) {
        s.k(e.arc.partial);
        s.p(e.arc.center);
        s.p(e.arc.start);
        s.p(e.arc.end);
        s.a(e.arc.startAngle, e.arc.endAngle);
      }
      break;
    }
    case 'LEADER': {
      const lv = leaderVertices(e);
      const v0 = lv[0];
      if (v0) s.anchor(v0.x, v0.y);
      s.k(up(e.dimStyle), e.arrowHead, e.pathType, e.creation, e.hooklineDirection, e.hookline, lv.length);
      for (const v of lv) s.p(v);
      s.n(e.textHeight, e.textWidth);
      break;
    }
    case 'HATCH':
    case 'MPOLYGON': {
      // 경계의 차례가 달라도 같은 해치: 대표점은 경계 대표점들의 왼쪽 아래
      const subs = e.paths.map((p) => hatchPath(p, sx));
      let qx = Infinity;
      let qy = Infinity;
      for (const q of subs) {
        qx = Math.min(qx, q.ax);
        qy = Math.min(qy, q.ay);
      }
      if (subs.length) s.anchor(qx, qy);
      s.subs = subs;
      s.k(up(e.patternName), e.solid, e.hatchStyle, e.patternType, e.patternDouble, e.paths.length);
      if (e.gradient?.enabled) {
        const g = e.gradient;
        s.k(up(g.name), g.singleColor, colorKey(g.color1), colorKey(g.color2));
        s.n(g.tint, g.shift);
        s.a(g.angle);
      }
      if (e.fillColor) s.k(colorKey(e.fillColor));
      if (!e.solid) {
        s.n(e.patternScale);
        s.a(e.patternAngle);
        if (e.patternType === 2) s.k(e.patternLines.length);
        if (!e.gradient?.enabled && e.patternLines.length) s.rows = { lines: e.patternLines, sx };
      }
      s.n(sx * (e.elevation ?? 0));
      break;
    }
    case 'SOLID':
    case 'TRACE':
    case '3DFACE':
      s.anchor(sx * e.points[0].x, e.points[0].y);
      s.k(e.invisibleEdges);
      for (const p of e.points) at(p);
      break;
    case 'IMAGE':
    case 'WIPEOUT': {
      s.anchor(e.insert.x, e.insert.y);
      const def = e.imageDef && doc ? doc.objects.get(e.imageDef) : undefined;
      s.k(def && 'fileName' in def ? up((def as { fileName: string }).fileName.replace(/^.*[\\/]/, '')) : '', e.clipping, e.clipBoundaryType, e.clipInverted, e.displayFlags & 0x0f, e.brightness, e.contrast, e.fade, e.clipBoundary.length);
      s.p(e.insert);
      s.p(e.uVector);
      s.p(e.vVector);
      s.p(e.imageSize, false);
      for (const c of e.clipBoundary) s.p(c, false);
      break;
    }
    case 'PDFUNDERLAY':
    case 'DWFUNDERLAY':
    case 'DGNUNDERLAY': {
      s.anchor(e.insert.x, e.insert.y);
      const def = e.definition && doc ? doc.objects.get(e.definition) : undefined;
      s.k(def && 'fileName' in def ? up(String((def as { fileName: string }).fileName).replace(/^.*[\\/]/, '')) : '', def && 'name' in def ? String((def as { name: string }).name) : '', e.flags, e.contrast, e.fade, e.clipBoundary.length);
      s.p(e.insert);
      s.p(e.scale);
      s.a(e.rotation);
      for (const c of e.clipBoundary) s.p(c, false);
      break;
    }
    case 'ACAD_TABLE': {
      s.anchor(e.insert.x, e.insert.y);
      s.k(e.rows, e.columns, up(e.tableStyle));
      if (opt.text) for (const c of e.cells ?? []) s.k(normText(c.text));
      s.p(e.insert);
      s.p(e.direction);
      s.p(e.scale);
      s.a(e.rotation);
      s.nAll(e.rowHeights);
      s.nAll(e.columnWidths);
      break;
    }
    default:
      walk(s, e, '', opt, 0);
  }
  // 공통 특성: 보이기와 돌출 방향은 늘, 나머지는 COMPAREPROPS 비트대로
  s.k(e.invisible ? 1 : 0);
  const { x, y, z } = e.extrusion ?? Z;
  s.n(sx * x, sx * y, sx * z);
  // 폴리선은 뒤집어 적어도 정점의 차례가 그대로라 무늬가 같은 정점에서 시작한다
  if (s.down || STANDING.has(e.type)) s.fixed = !!e.thickness;
  if (s.turn) s.fixed = !!e.thickness || (s.turn !== 'poly' && dashed(e, doc));
  const pr = opt.props;
  const L = pr && top ? doc?.layers.get(tableKey(e.layer)) : undefined;
  if (pr & PROP_COLOR) {
    s.k(colorKey(e.color));
    if (L && e.color.aci === 256 && e.color.rgb === undefined) s.k(colorKey(L.color));
  }
  if (pr & PROP_LAYER) s.k(up(e.layer));
  if (pr & PROP_LINETYPE) {
    const lt = up(e.linetype || 'BYLAYER');
    s.k(lt);
    if (L && lt === 'BYLAYER') s.k(up(L.linetype));
  }
  if (pr & PROP_LTSCALE) s.n(e.ltscale ?? 1);
  if (pr & PROP_LINEWEIGHT) {
    s.k(e.lineweight);
    if (L && e.lineweight === -1) s.k(L.lineweight);
  }
  if (pr & PROP_THICKNESS) s.n(e.thickness ?? 0);
  if (pr & PROP_TRANSPARENCY) {
    s.k(e.transparency);
    if (L && e.transparency === -1) s.k(L.transparency);
  }
  return s.finish();
}

/** 두 각도(도)가 원 위에서 허용 오차 안인지 */
export function nearAngle(a: number, b: number, tol: number): boolean {
  let d = Math.abs(a - b) % 360;
  if (d > 180) d = 360 - d;
  return d <= tol + 1e-12;
}

/** 돌출 방향이 아래(0, 0, −1) 언저리인지: 이때 객체 좌표의 X는 도면 좌표의 −X다(임의 축 알고리즘의 1/64 갈림) */
function downward(v: Vec3 | undefined): boolean {
  return !!v && v.z < 0 && Math.abs(v.x) < 1 / 64 && Math.abs(v.y) < 1 / 64;
}

/** 뒤집어 적은 것을 위로 돌려 견주는 종류(776차). 좌표가 돌출 방향을 따르는 것 가운데 turn이 맡지 않은 것 */
const STANDING = new Set<Entity['type']>(['TEXT', 'ATTRIB', 'ATTDEF', 'SOLID', 'TRACE', 'HATCH', 'MPOLYGON']);

/**
 * 돌출 방향이 아래인 것을 위로 돌려 적어도 같은 그림인지(776차): 돌출 방향과 객체 좌표의 X·Z가 반대가 되고 글은 거꾸로 쓴 글이 된다. 무늬 해치는 무늬가
 * 거울에 비친 꼴이라 줄까지 견준다(782차 — hatchrows.ts). 줄이 적히지 않은 무늬와 그라데이션은 적은 그대로, 세로 글꼴도 거꾸로 쓸 수 없어 적은 그대로 본다. 두 점 사이에 맞춘 글은 시작하는 점이 회전에 달려(alignedRun) 바뀌지
 * 않을 때만 돌린다
 */
function turnsUp(e: Entity, doc: CadDocument | undefined): boolean {
  if (!downward(e.extrusion)) return false;
  switch (e.type) {
    case 'SOLID':
    case 'TRACE':
    case 'INSERT':
      return true;
    case 'HATCH':
    case 'MPOLYGON':
      return (e.solid || e.patternLines.length > 0) && !e.gradient?.enabled;
    case 'TEXT':
    case 'ATTRIB':
    case 'ATTDEF':
      if ((doc?.textStyles.get(tableKey(e.style))?.flags ?? 0) & 4 || ('mtext' in e && e.mtext)) return false;
      if (e.halign !== 3 && e.halign !== 5) return true;
      return Math.cos(Math.atan2((e.alignPoint ?? e.insert).y - e.insert.y, (e.alignPoint ?? e.insert).x - e.insert.x) - e.rotation) < 0 === !!(e.generation & 2);
    default:
      return false;
  }
}

/**
 * 도면 좌표의 Z = 0 평면 위에만 그리는 객체인지(777차). 이런 것만 든 블록은 Z 배율의 부호가 그림에 드러나지 않는다. 모르는 종류는 아니라고 본다.
 * nested는 안쪽 블록 참조의 블록도 그런지 답한다
 */
export function onGround(e: Entity, nested: (block: string) => boolean): boolean {
  const zero = (...l: (Vec3 | undefined)[]) => l.every((v) => !v?.z);
  if (e.thickness || (e.extrusion && (e.extrusion.x || e.extrusion.y))) return false;
  switch (e.type) {
    case 'LINE':
      return zero(e.start, e.end);
    case 'POINT':
      return zero(e.position);
    case 'CIRCLE':
    case 'ARC':
      return zero(e.center);
    case 'ELLIPSE':
      return zero(e.center, e.majorAxis);
    case 'LWPOLYLINE':
      return !e.elevation;
    case 'POLYLINE':
      return !e.elevation && polyVertices(e).every((q) => !q.location.z);
    case 'SPLINE':
      return splineCtrl(e).every((q) => !q.z) && splineFit(e).every((q) => !q.z) && zero(e.startTangent, e.endTangent);
    case 'TEXT':
    case 'ATTDEF':
    case 'ATTRIB':
    case 'MTEXT':
      return zero(e.insert);
    case 'SOLID':
    case 'TRACE':
    case '3DFACE':
      return zero(...e.points);
    case 'HATCH':
    case 'MPOLYGON':
      return !e.elevation;
    case 'INSERT':
      return zero(e.insert) && e.attribs.every((a) => onGround(a, nested)) && nested(tableKey(e.block));
    default:
      return false;
  }
}

/** 점선인지: 제 선종류, 도면층을 따르면 그 도면층의 것. 블록 안에서 삽입한 객체를 따르는 것(ByBlock)은 알 수 없어 이어진 선으로 본다 */
function dashed(e: Entity, doc: CadDocument | undefined): boolean {
  let lt = up(e.linetype || 'BYLAYER');
  if (lt === 'BYLAYER') lt = up(doc?.layers.get(tableKey(e.layer))?.linetype);
  return !(lt === '' || lt === 'BYBLOCK' || lt === 'BYLAYER' || lt === 'CONTINUOUS');
}

/**
 * b를 뒤집어 적으면 a와 같은지(763차). 다른 프로그램은 같은 원·호를 돌출 방향(0, 0, −1)으로, 온 타원의 긴 축과 무한선의 방향을 반대 부호로 적기도 한다.
 * 둘 다 두께가 있거나 점선이면 뒤집은 쪽은 다른 그림이라 보지 않는다.
 */
function sameTurned(a: Signature, b: Signature, tol: number): boolean {
  if (!a.turn || a.turn !== b.turn || (a.fixed && b.fixed) || a.nums.length !== b.nums.length) return false;
  const x = a.nums;
  const y = b.nums;
  /** 앞 n개는 b의 값에 sign(+·−)을 곱해, 나머지(특성)는 그대로 견준다 */
  const fits = (sign: string) => {
    for (let i = 0; i < x.length; i++) if (!near(x[i]!, sign[i] === '-' ? -y[i]! : y[i]!, tol)) return false;
    return true;
  };
  const angs = (s: number, e: number) => nearAngle(a.angs[0]!, s, tol) && nearAngle(a.angs[1]!, e, tol);
  const flat = (i: number) => Math.abs(y[i]!) < 1e-9 && Math.abs(y[i + 1]!) < 1e-9;
  const [s, e] = b.angs as [number, number];
  switch (a.turn) {
    // [중심 xyz, 반지름, 돌출 xyz]: 돌출을 뒤집으면 객체 좌표의 X·Z가 반대다
    case 'circle':
      return flat(4) && fits('-+-+++-');
    case 'arc':
      return flat(4) && fits('-+-+++-') && angs(180 - e, 180 - s);
    // [중심 xyz, 긴 축 xyz, 비율, 돌출 xyz](도면 좌표): 긴 축의 부호 · 돌출 방향 · 둘 다
    case 'ellipse':
      return ['+++---++++', '+++++++---', '+++---+---', ''].some(fits);
    case 'ellipsearc':
      return (fits('+++---+') && angs(s + 180, e + 180)) || (fits('+++++++---') && angs(-e, -s)) || (fits('+++---+---') && angs(180 - e, 180 - s));
    // [기준점 xyz, 방향 xyz, 돌출 xyz]
    case 'xline':
      return fits('+++---');
    // [고도, 돌출 xyz]와 정점 줄: 정점의 X가 반대이니 볼록도 반대로 휜다. 폭은 그대로다(766차)
    case 'poly':
      return flat(1) && fits('----') && !!a.loop && !!b.loop && nearLoop(a.loop, mirrored(b.loop), tol);
  }
}

/** X를 뒤집은 정점 줄 */
function mirrored(l: Loop): Loop {
  return { closed: l.closed, v: l.v.map((x, i) => (i % LOOP_STRIDE === 0 || i % LOOP_STRIDE === 2 ? -x : x)) };
}

/** 무한선의 짝을 기준점과 상관없이 찾는 자리: 원점에서 내린 수선의 발과, 방향의 앞뒤가 달라도 같은 값. 점선은 무늬가 기준점에서 시작하므로 null */
export function lineAnchor(s: Signature): { key: string; ax: number; ay: number; az: number } | null {
  if (s.turn !== 'xline' || s.fixed) return null;
  const [x, y, z, dx, dy, dz] = s.nums as [number, number, number, number, number, number];
  const d2 = dx * dx + dy * dy + dz * dz;
  if (!(d2 > 0) || !Number.isFinite(d2)) return null;
  const t = (x * dx + y * dy + z * dz) / d2;
  return { key: s.key, ax: x - t * dx, ay: y - t * dy, az: (2 * dx * dy) / d2 };
}

/** 기준점이 달라도 같은 무한선인지(766차): 방향이 나란하고, 서로의 기준점이 상대 선 위에 있다 */
export function sameLine(a: Signature, b: Signature, tol: number): boolean {
  const x = a.nums;
  const y = b.nums;
  if (x.length !== y.length) return false;
  const dir = (sign: number) => [3, 4, 5].every((i) => near(x[i]!, sign * y[i]!, tol));
  if (!dir(1) && !dir(-1)) return false;
  for (let i = 6; i < x.length; i++) if (!near(x[i]!, y[i]!, tol)) return false;
  const v = [0, 1, 2].map((i) => y[i]! - x[i]!);
  const size = Math.max(...[...x.slice(0, 3), ...y.slice(0, 3)].map(Math.abs));
  // 기준점의 좌표가 크면 그만큼 반올림도 크다
  const slack = tol + 16 * Number.EPSILON * size;
  return [x, y].every((s) => {
    const [dx, dy, dz] = [s[3]!, s[4]!, s[5]!];
    const cross = [v[1]! * dz - v[2]! * dy, v[2]! * dx - v[0]! * dz, v[0]! * dy - v[1]! * dx];
    return Math.hypot(cross[0]!, cross[1]!, cross[2]!) <= slack * Math.hypot(dx, dy, dz);
  });
}

/** 열쇠가 같은 두 서명의 숫자·각도·정점 줄·딸린 서명이 허용 오차 안에서 맞는지(블록 내용은 따로) */
export function nearSignature(a: Signature, b: Signature, tol: number): boolean {
  return nearAsIs(a, b, tol) || sameTurned(a, b, tol);
}

function nearAsIs(a: Signature, b: Signature, tol: number): boolean {
  // 두께가 있으면 위와 아래로 적은 것이 서로 다른 쪽으로 뻗는다
  if (a.down !== b.down && a.fixed && b.fixed) return false;
  if (!nearNums(a, b, tol) || a.angs.length !== b.angs.length) return false;
  if (a.down !== b.down && a.rows && b.rows) {
    if (!sameRows(a.rows, b.rows, tol)) return false;
  } else for (let i = 0; i < a.angs.length; i++) if (!nearAngle(a.angs[i]!, b.angs[i]!, tol)) return false;
  if (a.loop || b.loop) if (!a.loop || !b.loop || !nearLoop(a.loop, b.loop, tol)) return false;
  if (a.subs || b.subs) {
    if (!a.subs || !b.subs || a.subs.length !== b.subs.length) return false;
    const pair = pairUp(a.subs, b.subs, tol, (x, y) => nearSignature(x, y, tol));
    for (const j of pair) if (j < 0) return false;
  }
  return true;
}

function nearNums(a: Signature, b: Signature, tol: number): boolean {
  const x = a.nums;
  const y = b.nums;
  if (x.length !== y.length) return false;
  let i = 0;
  if (a.flip && b.flip) {
    // 두 끝점(각 세 수)을 그대로 또는 바꿔서
    const at = (o: number) => near(x[0]!, y[o]!, tol) && near(x[1]!, y[o + 1]!, tol) && near(x[2]!, y[o + 2]!, tol) && near(x[3]!, y[3 - o]!, tol) && near(x[4]!, y[4 - o]!, tol) && near(x[5]!, y[5 - o]!, tol);
    if (!at(0) && !at(3)) return false;
    i = 6;
  }
  for (; i < x.length; i++) if (!near(x[i]!, y[i]!, tol)) return false;
  return true;
}
