/**
 * 빠른 측정(MEASUREGEOM의 Quick — 776차)의 명령과 그림. 셈은 quickmeasure.ts에 있다.
 *
 * Autodesk 도움말 MEASUREGEOM(우리말 요약): 커서가 객체 사이와 위를 움직이는 동안 치수 · 거리 · 각도를 보인다. 꼭 90도인 각은 주황 네모로 표시한다.
 * 객체로 둘러싼 자리 안을 누르면 초록으로 칠하고 넓이와 둘레를 명령행과 툴팁에 보인다. 시프트를 누르고 누르면 여러 자리를 더하고, 고른 자리를 다시
 * 누르면 뺀다. 섬의 둘레도 셈에 든다. 고른 자리는 커서를 조금 움직이면 지워진다.
 * 도움말에 없어 정한 것: 화면에 보이는 것만 잰다. 커서가 객체에 올라가면 그 객체만, 아니면 사이 거리만 띄운다. 배치에서는 종이의 객체가 먼저이고,
 * 커서 자리를 덮는 뷰포트가 하나면 그 너머를 모형의 값으로 잰다. 손가락은 이어 누르면 더하고, 고른 자리를 다시 누르면 뺀다. Enter · Esc · 종료로 끝난다
 */
import { MODEL_SPACE } from '../core/model';
import type { Piece } from '../edit/geom/curve';
import { flattenPiece, pieceSize } from '../edit/geom/curve';
import type { App, CommandContext, PointResult } from './app';
import { uiText } from './i18n-text';
import { type MeasureFormat, type MeasureResult, areaResult, totalAreaResult } from './measure-result';
import type { Box } from './overlay-place';
import type { NearWork } from './neargeom';
import type { Picker } from './pick';
import { type Corner, type Gap, type Held, Placed, QuickLook, type Region, type Scope, ringOf, within } from './quickmeasure';
import { type ViewportXf, viewportXf } from './scene';
import { currentUcs } from './ucs';
import type { Pt, QuickPaint } from './view';
import { layoutXfs, modelToPaperVp, paperToModelVp, throughViewport, viewportCovers } from './vpsnap';

/** 커서가 이만큼(픽셀) 움직이면 고른 자리를 지운다 */
const AWAY = 8;

/** 커서 자리에서 잰 것. 자리는 모두 화면에 그리는 공간(배치면 종이)의 좌표이고 값은 잰 도면의 것이다 */
interface Seen {
  held: Held | null;
  gaps: Gap[];
  /** 잰 도면의 점 → 그리는 공간의 점 */
  to: (q: Pt) => Pt;
  /** 그리는 공간의 1픽셀이 잰 도면에서 갖는 길이 */
  px: number;
}

interface Picked {
  region: Region;
  /** 누른 자리(잰 도면) */
  seed: Pt;
  to: (q: Pt) => Pt;
  /** 그리는 공간의 고리들 */
  rings: Pt[][];
}

/** 자리 하나를 재는 데 드는 것 */
export interface Aim {
  look: QuickLook;
  /** 잴 도면에서 누른 자리 */
  p: Pt;
  to: (q: Pt) => Pt;
  px: number;
  /** 잴 도면의 공간과, 너머로 보거나 들어가 있는 뷰포트의 핸들(없으면 빈 글) */
  space: string;
  vp: string;
  /** 잴 도면에서 화면에 보이는 네모 */
  view: Scope['view'];
}

const same = (q: Pt): Pt => q;

/** 커서 자리에서 재는 도면들. 배치의 종이 공간이면 종이의 것이 먼저, 그다음 뷰포트 하나로 보이는 모형. far = 화면 밖의 자리(좌표로 적은 점)도 */
export function aimsAt(app: App, kept: Placed, p: Pt, touch: boolean, work?: NearWork, far = false): Aim[] {
  const st = app.active;
  if (!st) return [];
  const { view } = app;
  const px = view.pixelSize();
  const tol = view.overlay.pickbox * px * (touch ? 3 : 1);
  const [x0, y0, x1, y1] = view.visibleWorld();
  if (!far && !(p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1)) return [];
  const turn = currentUcs(st).angle;
  const base = { doc: st.doc, gen: st.gen, ...(work ? { work } : {}) };
  const flat: Pick<Scope, 'view' | 'px' | 'tol' | 'ax'> = { view: [x0, y0, x1, y1], px, tol, ax: { x: Math.cos(turn), y: Math.sin(turn) } };
  const out: Aim[] = [];
  const own = app.picker();
  if (own) {
    const vp = st.msViewportEntity;
    const inside = vp && viewportXf(st.doc, vp);
    out.push({ look: new QuickLook({ ...base, ...flat, picker: own, ...(inside ? { shows: (q) => viewportCovers(inside, modelToPaperVp(inside, q)) } : {}) }, kept), p, to: same, px, space: st.space, vp: st.msVp?.handle ?? '', view: flat.view });
  }
  if (st.isModel || st.msVp) return out;
  const vxs = layoutXfs(st.doc, st.layoutFor(st.displaySpace)).filter((v) => v.k > 0 && viewportCovers(v, p));
  const model = vxs.length === 1 ? app.pickerFor(st, MODEL_SPACE) : null;
  if (model) out.push(beyond(vxs[0]!, throughViewport(vxs[0]!, model, st.layers), kept, base, flat, p));
  return out;
}

/** 뷰포트 너머의 모형 */
function beyond(vx: ViewportXf, picker: Picker, kept: Placed, base: Pick<Scope, 'doc' | 'gen' | 'work'>, flat: Pick<Scope, 'view' | 'px' | 'tol' | 'ax'>, p: Pt): Aim {
  const [x0, y0, x1, y1] = flat.view;
  const { center: c, width: w, height: h } = vx.vp;
  const [a0, b0, a1, b1] = [Math.max(x0, c.x - w / 2), Math.max(y0, c.y - h / 2), Math.min(x1, c.x + w / 2), Math.min(y1, c.y + h / 2)];
  const at = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(([x, y]) => paperToModelVp(vx, { x: x!, y: y! }));
  const [xs, ys] = [at.map((q) => q.x), at.map((q) => q.y)];
  const [cos, sin] = [Math.cos(vx.twist), Math.sin(vx.twist)];
  const scope: Scope = {
    ...base,
    picker,
    view: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
    px: flat.px / vx.k,
    tol: flat.tol / vx.k,
    ax: { x: cos * flat.ax.x - sin * flat.ax.y, y: sin * flat.ax.x + cos * flat.ax.y },
    shows: (q) => {
      const s = modelToPaperVp(vx, q);
      return s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1 && viewportCovers(vx, s);
    },
  };
  return { look: new QuickLook(scope, kept), p: paperToModelVp(vx, p), to: (q) => modelToPaperVp(vx, q), px: scope.px, space: MODEL_SPACE, vp: vx.vp.handle, view: scope.view };
}

/** 안쪽을 누른 자리에 덧붙일 말(778차): 방 면적표가 같은 자리를 다른 값으로 재 두었으면 그 까닭 */
export const insideNotes = new Set<(app: App, aim: Aim, region: Region | null) => string | null>();

export class QuickMeasure {
  private readonly kept = new Placed();
  private seen: Seen | null = null;
  /** 손가락으로 누른 자리에서 잰 것이라 커서가 없어도 남긴다 */
  private stay = false;
  private picked: Picked[] = [];
  private key = '';
  private at: Pt | null = null;
  /** 지난번에 본 상자와 조각의 수(시험이 본다) */
  work: NearWork = { boxes: 0, pieces: 0 };

  constructor(
    private readonly app: App,
    private readonly fmt: () => MeasureFormat,
  ) {}

  /** 커서 자리에서 잰다 */
  private measure(aims: readonly Aim[]): Seen | null {
    for (const { look, p, to, px } of aims) {
      const held = look.held(p);
      if (held) return { held, gaps: [], to, px };
    }
    const last = aims.at(-1);
    return last ? { held: null, gaps: last.look.gaps(last.p), to: last.to, px: last.px } : null;
  }

  private show(): void {
    const o = this.app.view.overlay;
    o.quick = this.seen || this.picked.length ? (q) => paint(q, this.stay || q.cursor ? this.seen : null, this.picked, this.fmt()) : null;
    this.app.view.requestOverlay();
  }

  move(p: Pt, { shift, touch }: { shift: boolean; touch: boolean }): void {
    this.work.boxes = this.work.pieces = 0;
    this.stay = false;
    this.seen = this.measure(aimsAt(this.app, this.kept, p, touch, this.work));
    // 도움말: 고른 자리는 커서를 조금 움직이면 지워진다. 더 고르는 동안(시프트)과 손가락으로 겨누는 동안에는 둔다
    if (this.at && !shift && !touch && Math.hypot(p.x - this.at.x, p.y - this.at.y) > AWAY * this.app.view.pixelSize()) this.drop();
    this.show();
  }

  private drop(): void {
    this.picked = [];
    this.at = null;
  }

  press(r: Extract<PointResult, { point: Pt }>, ctx: CommandContext): void {
    const { point: p, touch = false } = r;
    const aims = aimsAt(this.app, this.kept, p, touch, this.work);
    this.seen = this.measure(aims);
    this.stay = touch;
    const more = touch || !!r.shift;
    const fmt = this.fmt();
    // 줄마다 따로 적고 같은 값을 단다: 결과 카드가 한 덩어리로 묶는다
    const say = (l: Line): void => l.text.forEach((t) => ctx.print(t, 'res', l.card));
    const aim = aims.at(-1);
    if (this.seen?.held) {
      if (!more) this.drop();
      const l = heldLine(this.seen.held, fmt);
      if (l) say(l);
      else ctx.print('구성선과 광선은 끝이 없어 길이가 없습니다.', 'err');
    } else if (aim) this.pressInside(aim, p, more, say, ctx);
    this.show();
  }

  private pressInside(aim: Aim, p: Pt, more: boolean, say: (l: Line) => void, ctx: CommandContext): void {
    const fmt = this.fmt();
    // 뷰포트나 도면이 다르면 넓이를 더하지 않는다
    const key = `${this.app.active!.docId} ${aim.space} ${aim.vp}`;
    if (!more || key !== this.key) this.drop();
    this.key = key;
    const was = this.picked.findIndex((k) => within(k.region, aim.p, aim.px / 4));
    if (was >= 0) {
      this.picked.splice(was, 1);
      this.at = p;
      if (this.picked.length) say(totalLine(this.picked, fmt));
      else ctx.print('고른 자리를 모두 뺐습니다.', 'res');
      return;
    }
    let cut = false;
    const region = aim.look.region(aim.p, () => (cut = true));
    if (region) {
      this.picked.push({ region, seed: aim.p, to: aim.to, rings: region.loops.map((l) => ringOf(l, aim.px / 4).map(aim.to)) });
      this.at = p;
      const m = areaResult(fmt, region.a, region.per);
      if (this.picked.length === 1) say({ text: [areaText(region, fmt)], card: m });
      else {
        const total = totalLine(this.picked, fmt, region);
        say({ text: [areaText(region, fmt)], card: total.card });
        say(total);
      }
      this.also(aim, region, ctx);
      return;
    }
    if (!more) this.drop();
    const l = this.seen && gapLine(this.seen.gaps, fmt);
    if (cut) ctx.print('이 자리의 둘레에 객체가 너무 많아 닫힌 경계를 찾지 못했습니다. 확대한 뒤 다시 누르십시오.', 'err');
    else if (!l) ctx.print('화면 안에 이 자리를 둘러싼 닫힌 경계나 이 자리를 사이에 둔 두 선이 없습니다.', 'err');
    if (l) say(l);
    this.also(aim, null, ctx);
  }

  private also(aim: Aim, region: Region | null, ctx: CommandContext): void {
    for (const f of insideNotes) {
      const t = f(this.app, aim, region);
      if (t) ctx.print(t);
    }
  }
}

interface Line {
  text: string[];
  card: MeasureResult;
}

const long = (f: MeasureFormat, v: number): string => f.length(v) + f.unit;
const areaText = ({ a, per }: Pick<Region, 'a' | 'per'>, f: MeasureFormat): string => `면적 = ${f.area(a)},  둘레 = ${f.length(per)}`;

/** 올라간 객체의 값. 구성선과 광선은 null */
function heldLine({ length, r, sweep, corners }: Held, f: MeasureFormat): Line | null {
  if (length === null) return null;
  const angles = corners.map((c) => ({ k: '각도', v: f.angle(c.angle) }));
  if (r === undefined) return { text: [`길이 = ${long(f, length)}`], card: { kind: 'distance', label: '길이', value: long(f, length), details: angles } };
  if (sweep === undefined) return { text: [`반지름 = ${long(f, r)}`, `지름 = ${long(f, r * 2)}`], card: { kind: 'radius', label: '반지름', value: long(f, r), details: [{ k: '지름', v: long(f, r * 2) }, { k: '둘레', v: long(f, length) }] } };
  return { text: [`반지름 = ${long(f, r)},  길이 = ${long(f, length)},  각도 = ${f.angle(sweep)}`], card: { kind: 'radius', label: '반지름', value: long(f, r), details: [{ k: '길이', v: long(f, length) }, { k: '호의 각도', v: f.angle(sweep) }] } };
}

const GAP: Record<Gap['kind'], string> = { x: '가로', y: '세로', slant: '수직 거리' };

/** 두 선 사이의 거리들. 하나도 없으면 null */
function gapLine(gaps: readonly Gap[], f: MeasureFormat): Line | null {
  const [first, ...rest] = gaps.map((g) => ({ k: GAP[g.kind], v: long(f, g.d) }));
  if (!first) return null;
  const text = gaps.map((g) => (g.kind === 'x' ? `가로 = ${long(f, g.d)}` : g.kind === 'y' ? `세로 = ${long(f, g.d)}` : `수직 거리 = ${long(f, g.d)}`));
  return { text, card: { kind: 'distance', label: first.k, value: first.v, details: rest } };
}

function totalLine(picked: readonly Picked[], f: MeasureFormat, last?: Region): Line {
  const [a, per] = [picked.reduce((s, k) => s + k.region.a, 0), picked.reduce((s, k) => s + k.region.per, 0)];
  const card = totalAreaResult(f, a, last?.a ?? null, last?.per ?? null);
  card.details.unshift({ k: '총 둘레', v: long(f, per) });
  return { text: [`총 면적 = ${f.area(a)},  총 둘레 = ${f.length(per)}`], card };
}

/**
 * MEASUREGEOM의 빠른 측정. 다음에 할 옵션을 고르면 그 키워드, 끝내면 null
 */
export async function quickMeasure(app: App, ctx: CommandContext, prompt: string, keywords: { key: string; label: string }[], fmt: () => MeasureFormat): Promise<string | null> {
  const q = new QuickMeasure(app, fmt);
  const o = app.view.overlay;
  // 이 조각을 받는 사이에 그만두고 다른 명령을 시작했으면 그 명령의 그림을 지우지 않는다(getPoint가 바로 취소로 끝난다)
  if (!ctx.signal?.aborted) [o.marks, o.rubber, o.ghost] = [[], [], []];
  try {
    for (;;) {
      const r = await ctx.getPoint(prompt, { keywords, free: (p, by) => q.move(p, by) });
      if ('keyword' in r) return r.keyword;
      if ('enter' in r) return null;
      if ('point' in r) q.press(r, ctx);
    }
  } finally {
    o.quick = null;
    app.view.requestOverlay();
  }
}

// ---------------------------------------------------------------------------
// 그림
// ---------------------------------------------------------------------------

const FONT = '12px ui-monospace, Menlo, monospace';
const ROW = 15;
const PAD = 4;

interface Tag {
  rows: string[];
  at: Pt;
  /** 글이 비킬 방향(길이 1) */
  off: Pt;
  tone: 'gap' | 'held' | 'area';
  /** 자리를 바꿔 볼 다른 점들 */
  more?: Pt[];
}

const TONE: Record<Tag['tone'], string> = { gap: '#ffd166', held: '#9cc7ff', area: '#7fe0a6' };
const hits = (a: Box, b: Box): boolean => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0.5 && Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0) > 0.5;

/** 점들을 이은 선에서 네모 안에 보이는 부분의 1/2 · 1/4 · 3/4 자리와 그 자리의 방향 */
function seenAt(pts: readonly Pt[], { x0, y0, x1, y1 }: Box): { p: Pt; u: Pt }[] {
  const parts: { a: Pt; b: Pt; l: number }[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [a, b] = [pts[i]!, pts[i + 1]!];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    let [t0, t1] = [0, 1];
    for (const [p, q] of [[-dx, a.x - x0], [dx, x1 - a.x], [-dy, a.y - y0], [dy, y1 - a.y]] as const) {
      if (p === 0) {
        if (q < 0) t1 = -1;
      } else if (p < 0) t0 = Math.max(t0, q / p);
      else t1 = Math.min(t1, q / p);
    }
    if (t1 > t0) parts.push({ a: { x: a.x + dx * t0, y: a.y + dy * t0 }, b: { x: a.x + dx * t1, y: a.y + dy * t1 }, l: Math.hypot(dx, dy) * (t1 - t0) });
  }
  const all = parts.reduce((s, q) => s + q.l, 0);
  return [0.5, 0.25, 0.75, 0.1, 0.9].flatMap((f) => {
    let left = all * f;
    for (const { a, b, l } of parts) {
      if (left <= l && l > 0) return [{ p: { x: a.x + ((b.x - a.x) * left) / l, y: a.y + ((b.y - a.y) * left) / l }, u: { x: (b.x - a.x) / l, y: (b.y - a.y) / l } }];
      left -= l;
    }
    return [];
  });
}

/** 그리는 공간의 꺾은선(조각마다 한 번만 편다) */
const drawn = new WeakMap<Piece, { px: number; pts: Pt[] }>();
function lineOf(pc: Piece, px: number, to: (q: Pt) => Pt): Pt[] {
  let k = drawn.get(pc);
  if (k?.px !== px) drawn.set(pc, (k = { px, pts: flattenPiece(pc, Math.max(px / 4, pieceSize(pc) * 1e-5)).map(to) }));
  return k.pts;
}

/** 구성선과 광선은 화면을 가로지르는 만큼만 */
function shownLine(pc: Piece, px: number, to: (q: Pt) => Pt, W: QuickPaint['W'], area: Box): Pt[] {
  if (pc.k !== 'line' || (!pc.inf0 && !pc.inf1)) return lineOf(pc, px, to).map((q) => W(q.x, q.y));
  const [a, b] = [pc.a, pc.b].map((q) => to(q)).map((q) => W(q.x, q.y)) as [Pt, Pt];
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const u = { x: (b.x - a.x) / l, y: (b.y - a.y) / l };
  const mid = { x: (area.x0 + area.x1) / 2, y: (area.y0 + area.y1) / 2 };
  const t = (mid.x - a.x) * u.x + (mid.y - a.y) * u.y;
  const r = area.x1 - area.x0 + area.y1 - area.y0;
  return [pc.inf0 ? t - r : Math.max(0, t - r), pc.inf1 ? t + r : Math.min(l, t + r)].map((s) => ({ x: a.x + u.x * s, y: a.y + u.y * s }));
}

function paint({ g, W, dark, area, avoid, cursor }: QuickPaint, seen: Seen | null, picked: readonly Picked[], f: MeasureFormat): void {
  const tags: Tag[] = [];
  g.save();
  for (const [i, { rings, seed, to, region }] of picked.entries()) {
    g.beginPath();
    for (const r of rings) {
      for (const [k, q] of r.entries()) {
        const s = W(q.x, q.y);
        if (k) g.lineTo(s.x, s.y);
        else g.moveTo(s.x, s.y);
      }
      g.closePath();
    }
    g.fillStyle = dark ? 'rgba(60,200,120,0.28)' : 'rgba(20,150,70,0.22)';
    g.fill('evenodd');
    g.strokeStyle = dark ? '#3fcf85' : '#12803f';
    g.lineWidth = 1.5;
    g.stroke();
    const at = to(seed);
    const rows = [`면적 = ${areaResult(f, region.a, null).value}`, `둘레 = ${long(f, region.per)}`];
    if (picked.length > 1 && i === picked.length - 1) {
      const { value, details } = totalLine(picked, f).card;
      rows.push(`총 면적 = ${value}`, `총 둘레 = ${details[0]!.v}`);
    }
    tags.unshift({ rows, at: W(at.x, at.y), off: { x: 0, y: -1 }, tone: 'area' });
  }
  if (seen) {
    const { held, gaps, to, px } = seen;
    const S = (q: Pt): Pt => {
      const s = to(q);
      return W(s.x, s.y);
    };
    for (const { kind, a, b, d } of gaps) {
      const [p, q] = [S(a), S(b)];
      stroke(g, [p, q], dark ? '#ffd166' : '#b06f00', 1.2);
      ends(g, p, q);
      const mids = seenAt([p, q], area);
      const [m] = mids;
      if (m) tags.push({ rows: [long(f, d)], at: m.p, off: kind === 'x' ? { x: 0, y: -1 } : { x: Math.abs(m.u.y), y: m.u.y > 0 ? -m.u.x : m.u.x }, tone: 'gap', more: mids.slice(1).map((k) => k.p) });
    }
    if (held) {
      const pts = shownLine(held.pc, px, to, W, area);
      stroke(g, pts, dark ? '#4c9bff' : '#1d63d8', 2.6);
      const mids = seenAt(pts, area);
      const [m] = mids;
      if (m && held.length !== null) {
        const rows = held.r === undefined ? [`길이 = ${long(f, held.length)}`] : held.sweep === undefined ? [`반지름 = ${long(f, held.r)}`, `지름 = ${long(f, held.r * 2)}`] : [`반지름 = ${long(f, held.r)}`, `길이 = ${long(f, held.length)}`, `각도 = ${f.angle(held.sweep)}`];
        tags.push({ rows, at: m.p, off: { x: m.u.y, y: -m.u.x }, tone: 'held', more: mids.slice(1).map((k) => k.p) });
      }
      for (const c of held.corners) corner(g, c, S, dark, f, tags);
    }
  }
  g.font = FONT;
  const put: Box[] = [];
  // 넓이가 먼저, 그다음 길이와 사이 거리, 각도. 자리가 없으면 나중 것을 뺀다
  for (const t of tags) {
    const rows = t.rows.map((r) => uiText(r));
    const w = Math.ceil(Math.max(...rows.map((r) => g.measureText(r).width))) + PAD * 2;
    const h = rows.length * ROW + PAD;
    const box = place(t, w, h, area, avoid, put, cursor);
    if (!box) continue;
    put.push(box);
    g.fillStyle = 'rgba(24,29,36,0.92)';
    g.fillRect(box.x0, box.y0, w, h);
    g.strokeStyle = TONE[t.tone];
    g.lineWidth = 1;
    g.strokeRect(box.x0 + 0.5, box.y0 + 0.5, w - 1, h - 1);
    g.fillStyle = TONE[t.tone];
    rows.forEach((r, i) => g.fillText(r, box.x0 + PAD, box.y0 + ROW * (i + 1) - 2));
  }
  g.restore();
}

/** 글 상자의 자리: 선에서 양쪽으로 비킨 자리, 선을 따라 옮긴 자리, 둘레를 돌며 멀어지는 자리 가운데 처음 빈 곳. 없으면 null */
export function place({ at, off, more = [] }: Pick<Tag, 'at' | 'off' | 'more'>, w: number, h: number, area: Box, avoid: readonly Box[], put: readonly Box[], cursor: Pt | null): Box | null {
  const spot = (c: Pt): Box => ({ x0: Math.round(c.x - w / 2), y0: Math.round(c.y - h / 2), x1: Math.round(c.x - w / 2) + w, y1: Math.round(c.y - h / 2) + h });
  const free = (b: Box): boolean => b.x0 >= area.x0 + 2 && b.y0 >= area.y0 + 2 && b.x1 <= area.x1 - 2 && b.y1 <= area.y1 - 2 && !avoid.some((k) => hits(b, k)) && !put.some((k) => hits(b, k));
  // 상자의 가운데를 선에서 상자 반만큼 떼어 놓는다
  const gap = (u: Pt): number => (Math.abs(u.x) * w + Math.abs(u.y) * h) / 2 + 6;
  for (const q of [at, ...more])
    for (const s of [1, -1]) {
      const d = gap(off) * s;
      const b = spot({ x: q.x + off.x * d, y: q.y + off.y * d });
      if (free(b)) return b;
    }
  const from = cursor ?? at;
  for (let r = 1; r <= 5; r++)
    for (const c of [at, from])
      for (let k = 0; k < 8; k++) {
        const u = { x: Math.cos((k * Math.PI) / 4), y: -Math.sin((k * Math.PI) / 4) };
        const b = spot({ x: c.x + u.x * (gap(u) + r * 14), y: c.y + u.y * (gap(u) + r * 14) });
        if (free(b)) return b;
      }
  return null;
}

function stroke(g: CanvasRenderingContext2D, pts: readonly Pt[], color: string, width: number): void {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.beginPath();
  for (const [i, p] of pts.entries()) {
    if (i) g.lineTo(p.x, p.y);
    else g.moveTo(p.x, p.y);
  }
  g.stroke();
}

/** 사이 거리의 양 끝: 선에 닿는 짧은 가로대 */
function ends(g: CanvasRenderingContext2D, a: Pt, b: Pt): void {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const n = { x: (-(b.y - a.y) / l) * 5, y: ((b.x - a.x) / l) * 5 };
  g.beginPath();
  for (const p of [a, b]) {
    g.moveTo(p.x - n.x, p.y - n.y);
    g.lineTo(p.x + n.x, p.y + n.y);
  }
  g.stroke();
}

/** 모서리의 각: 꼭 90도면 주황 네모, 아니면 작은 호와 각도 */
function corner(g: CanvasRenderingContext2D, { at, a, b, angle, right }: Corner, S: (q: Pt) => Pt, dark: boolean, f: MeasureFormat, tags: Tag[]): void {
  const o = S(at);
  const dir = (u: Pt): Pt => {
    const q = S({ x: at.x + u.x, y: at.y + u.y });
    const l = Math.hypot(q.x - o.x, q.y - o.y) || 1;
    return { x: (q.x - o.x) / l, y: (q.y - o.y) / l };
  };
  const [u, v] = [dir(a), dir(b)];
  if (right) {
    const r = 11;
    const at4 = [o, { x: o.x + u.x * r, y: o.y + u.y * r }, { x: o.x + (u.x + v.x) * r, y: o.y + (u.y + v.y) * r }, { x: o.x + v.x * r, y: o.y + v.y * r }];
    stroke(g, [...at4, o], dark ? '#ff9a3c' : '#c65200', 1.6);
    g.fillStyle = dark ? 'rgba(255,154,60,0.35)' : 'rgba(198,82,0,0.3)';
    g.fill();
    return;
  }
  const from = Math.atan2(u.y, u.x);
  const turn = Math.atan2(u.x * v.y - u.y * v.x, u.x * v.x + u.y * v.y);
  const r = 24;
  const n = 16;
  stroke(g, Array.from({ length: n + 1 }, (_, i) => ({ x: o.x + r * Math.cos(from + (turn * i) / n), y: o.y + r * Math.sin(from + (turn * i) / n) })), dark ? '#ffd166' : '#b06f00', 1.4);
  const m = { x: Math.cos(from + turn / 2), y: Math.sin(from + turn / 2) };
  tags.push({ rows: [f.angle(angle)], at: { x: o.x + m.x * r, y: o.y + m.y * r }, off: m, tone: 'gap' });
}
