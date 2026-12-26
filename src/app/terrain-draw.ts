/**
 * 지반의 명령(TERRAIN — 805차)이 도면에 넣는 것: 삼각망(3D 면), 등고선(고도가 든 폴리선과 높이 글), 깎고 쌓는 자리의 테두리(닫힌 폴리선 — 806차), 종단면도와 횡단면도(선과 글, 아래에 거리 · 지반고 · 계획고 · 차의 표).
 * 정한 것: 단면도의 가로는 도면의 크기 그대로이고 세로는 가로와 세로의 축척의 비만큼 늘인다. 글은 가로의 축척으로 뽑았을 때 2.5 mm이다. 글과 줄은 지금 UCS의 가로를 따른다
 */
import { packLwPoints } from '../core/lwpoly';
import type { Entity, FaceEntity, Layer, LineEntity, LwPolylineEntity, MTextEntity, TextEntity } from '../core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../core/model';
import { missingAppOps } from '../edit/editcmds2/appid';
import { GROUND_APP, type GroundKind, groundMark, isGroundMark, readGroundMark } from '../edit/ground/mark';
import { type At, type Cut, zOf } from '../edit/ground/section';
import type { P2 } from '../edit/ground/soup';
import { fixed } from '../edit/points/frame';
import type { EditOp } from '../edit/session';
import type { CommandContext } from './app';
import { sheetWord } from './drawntext';
import { uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import type { Terrain } from './terrain';
import { currentUcs } from './ucs';

/** 넣는 도면층과 색 */
const LAYERS = { mesh: ['지반-삼각망', 8], contour: ['지반-등고선', 34], major: ['지반-등고선 굵은 선', 30], section: ['지반-단면', 7], cut: ['지반-깎기', 1], fill: ['지반-쌓기', 5] } as const;
type LayerKey = keyof typeof LAYERS;
export type Drawable = 'mesh' | 'contour' | 'zone' | 'profile' | 'cross';

type Draft = { on: LayerKey; e: Partial<Entity> & { type: Entity['type'] }; anchor?: true };
/** 좋은 눈금: 1 · 2 · 5의 10배수 가운데 v보다 작지 않은 것 */
export const nice = (v: number): number => ((p) => [1, 2, 5, 10].map((m) => m * p).find((m) => m >= v * (1 - 1e-9))!)(10 ** Math.floor(Math.log10(v)));

/** 등고선의 높이 글을 놓을 자리: 굵은 선마다 every(m)에 하나쯤, 곧은 데에. 다른 글과 겹치지 않게 */
export function labelSpots(lines: readonly { pts: readonly P2[]; z: number; closed: boolean }[], h: number, width: (z: number) => number, every: number): { at: P2; turn: number; z: number }[] {
  const out: { at: P2; turn: number; z: number; r: number }[] = [];
  for (const { pts, z, closed } of [...lines].sort((a, b) => b.pts.length - a.pts.length)) {
    const line = closed ? [...pts, pts[0]!] : pts;
    const s = [0];
    for (let i = 1; i < line.length; i++) s.push(s[i - 1]! + Math.hypot(line[i]!.x - line[i - 1]!.x, line[i]!.y - line[i - 1]!.y));
    const long = s.at(-1)!;
    const w = width(z);
    if (long < 2.5 * w) continue;
    const at = (d: number): P2 => {
      let [lo, hi] = [0, line.length - 1];
      while (hi - lo > 1) ((m) => (s[m]! <= d ? (lo = m) : (hi = m)))((lo + hi) >> 1);
      const t = (d - s[lo]!) / (s[hi]! - s[lo]! || 1);
      return { x: line[lo]!.x + (line[hi]!.x - line[lo]!.x) * t, y: line[lo]!.y + (line[hi]!.y - line[lo]!.y) * t };
    };
    const n = Math.max(1, Math.round(long / every));
    for (let k = 0; k < n; k++) {
      // 제 몫의 구간에서 가장 곧은 데
      let best: { p: P2; turn: number; bend: number } | null = null;
      for (let j = 1; j < 8; j++) {
        const d = (long * (k + j / 8)) / n;
        if (d < 0.7 * w || d > long - 0.7 * w) continue;
        const [a, m, b] = [at(d - w / 2), at(d), at(d + w / 2)];
        const chord = Math.hypot(b.x - a.x, b.y - a.y);
        const bend = 1 - chord / w + Math.abs((b.x - a.x) * (m.y - a.y) - (b.y - a.y) * (m.x - a.x)) / Math.max(1e-9, chord * w);
        if (out.some((o) => Math.hypot(o.at.x - m.x, o.at.y - m.y) < o.r + w / 2 + h)) continue;
        if (!best || bend < best.bend - 1e-6) best = { p: m, turn: Math.atan2(b.y - a.y, b.x - a.x), bend };
      }
      if (best) out.push({ at: best.p, turn: best.turn, z, r: w / 2 });
    }
  }
  return out.map(({ at, turn, z }) => ({ at, turn, z }));
}

/** 글을 거꾸로 읽지 않게: 가로축에서 잰 각을 -90° ~ 90°로 */
const upright = (a: number, axis: number): number => {
  let d = a - axis;
  while (d > Math.PI / 2 + 1e-9) d -= Math.PI;
  while (d <= -Math.PI / 2 + 1e-9) d += Math.PI;
  return axis + d;
};
const usual = (l: readonly number[]): number => [...l].sort((a, b) => a - b)[l.length >> 1] ?? 0;

/** 단면도 하나의 그림: 자리는 왼쪽 위에서 오른쪽과 아래로(음수) 잰 m */
interface Chart {
  drafts: Draft[];
  w: number;
  tall: number;
}
interface ChartIn {
  title: string;
  notes: string[];
  cut: Cut;
  from: number;
  to: number;
  /** 표에 적을 자리들 */
  ticks: number[];
  hs: number;
  vs: number;
}

export class TerrainDraw {
  constructor(private readonly t: Terrain) {}
  /** 뽑았을 때 2.5 mm인 글의 높이(m) */
  private get h(): number {
    return 0.0025 * this.t.cfg.hs;
  }
  /** 등고선 글의 높이(m): 이미 도면에 있는 높이 글, 없으면 자리의 크기에서 */
  get labelHeight(): number {
    const f = this.t.facts;
    return nice(Math.max(0.05, Math.sqrt(Math.max(1, f.area)) / 120));
  }
  /** 도면의 자리로 */
  private put(on: LayerKey, e: Draft['e'], anchor?: true): Draft {
    return { on, e, ...(anchor ? { anchor } : {}) };
  }
  private line(on: LayerKey, pts: readonly P2[], closed = false, elevation = 0, color?: number): Draft {
    const verts = packLwPoints(pts);
    return this.put(on, { type: 'LWPOLYLINE', ...verts, closed, plinegen: false, constantWidth: 0, elevation, ...(color ? { color: { aci: color } } : {}) } as Partial<LwPolylineEntity> & { type: 'LWPOLYLINE' });
  }

  /** 넣을 것들. at = 단면도의 왼쪽 위 구석(도면의 자리) */
  drafts(kind: Drawable, word: (ko: string) => string, at: P2 = { x: 0, y: 0 }): Draft[] {
    const { t } = this;
    if (kind === 'mesh') {
      const { back, zk } = t;
      return t.base.flatMap((f): Draft[] =>
        f.ring.slice(2).map((_, i) => {
          const c = [f.ring[0]!, f.ring[i + 1]!, f.ring[i + 2]!].map((p) => ({ ...back(p), z: (f.z + f.a * (p.x - f.x) + f.b * (p.y - f.y)) / zk }));
          return this.put('mesh', { type: '3DFACE', points: [c[0]!, c[1]!, c[2]!, { ...c[2]! }], invisibleEdges: 0 } as Partial<FaceEntity> & { type: '3DFACE' });
        }),
      );
    }
    if (kind === 'contour') return this.contourDrafts();
    if (kind === 'zone') return t.zones().map(({ cut, ring }) => this.line(cut ? 'cut' : 'fill', ring.map(t.back), true));
    const { angle } = currentUcs(t.st);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const { k } = t;
    const place = (x: number, y: number): P2 => ({ x: at.x + (x * c - y * s) / k, y: at.y + (x * s + y * c) / k });
    const charts = kind === 'profile' ? [this.profile(word)] : this.crosses(word);
    const out: Draft[] = [];
    // 횡단면도는 왼쪽에서 오른쪽으로, 줄을 바꿔 아래로
    const gap = 8 * this.h;
    const cols = Math.max(1, Math.round(Math.sqrt((charts.length * usual(charts.map((x) => x.tall))) / Math.max(1e-9, usual(charts.map((x) => x.w))))));
    let y = 0;
    for (let i = 0; i < charts.length; i += cols) {
      const row = charts.slice(i, i + cols);
      let x = 0;
      for (const chart of row) {
        for (const d of chart.drafts) out.push(moved(d, (p) => place(p.x + x, p.y + y), angle, k));
        x += chart.w + gap;
      }
      y -= row.reduce((m, r) => Math.max(m, r.tall), 0) + gap;
    }
    if (out[0]) out[0].anchor = true;
    return out;
  }

  private contourDrafts(): Draft[] {
    const { t } = this;
    const { cfg, back, k, zk } = t;
    const digits = placesOf(cfg.step);
    const big = (n: number): boolean => cfg.major > 1 && n % cfg.major === 0;
    const out = t.lines.map((l) => this.line(big(l.k) ? 'major' : 'contour', l.pts.map(back), l.closed, l.z / zk));
    const h = this.labelHeight;
    const { angle } = currentUcs(t.st);
    const width = (z: number): number => 0.75 * h * fixed(z, digits).length;
    for (const s of labelSpots(t.lines.filter((l) => big(l.k) || cfg.major <= 1), h, width, 80 * h))
      out.push(this.put(cfg.major > 1 ? 'major' : 'contour', { type: 'MTEXT', insert: { ...back(s.at), z: s.z / zk }, height: h / k, width: 0, attachment: 5, drawingDirection: 1, text: fixed(s.z, digits), rotation: upright(s.turn, angle), lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 2, backgroundScale: 1.2 } as Partial<MTextEntity> & { type: 'MTEXT' }));
    return out;
  }

  private profile(word: (ko: string) => string): Chart {
    const { t } = this;
    const { cfg, axis, long, cross } = t;
    return this.chart(word, { title: word('종단면도'), notes: [`${word('가로')} 1:${cfg.hs}  ${word('세로')} 1:${cfg.vs}`], cut: long, from: 0, to: axis!.long, ticks: cross.map((c) => c.s), hs: cfg.hs, vs: cfg.vs });
  }
  private crosses(word: (ko: string) => string): Chart[] {
    const { cfg, cross, work } = this.t;
    const step = nice(Math.max(1.5 * this.h, (cfg.left + cfg.right) / 12));
    return cross.map((c) => {
      const own = c.plan.flatMap((r) => r.map((p) => p.s));
      const even = Array.from({ length: Math.floor(cfg.left / step) + Math.floor(cfg.right / step) + 1 }, (_, i) => (i - Math.floor(cfg.left / step)) * step);
      return this.chart(word, { title: `${word('횡단면도')} ${fixed(c.s, 2)}`, notes: work.length ? [`${word('깎기')} ${fixed(c.cut, 2)} m\u00b2  ${word('쌓기')} ${fixed(c.fill, 2)} m\u00b2`] : [], cut: c, from: -cfg.left, to: cfg.right, ticks: spaced([0, ...own, ...even, -cfg.left, cfg.right], 1.5 * this.h), hs: cfg.hs, vs: cfg.vs });
    });
  }

  /** 단면도 하나. 왼쪽 위가 (0, 0) */
  private chart(word: (ko: string) => string, { title, notes, cut, from, to, ticks, hs, vs }: ChartIn): Chart {
    const h = this.h;
    const up = hs / vs;
    const all = [...cut.ground, ...cut.plan].flat();
    const drafts: Draft[] = [];
    const [lo, hi] = all.reduce((m, p) => [Math.min(m[0]!, p.z), Math.max(m[1]!, p.z)], [Infinity, -Infinity]) as [number, number];
    const label = 14 * h;
    const w = label + (to - from) + 2 * h;
    const text = (s: string, x: number, y: number, o: { h?: number; turn?: number; halign?: number } = {}): void => void drafts.push(this.put('section', { type: 'TEXT', insert: { x, y, z: 0 }, ...(o.halign ? { alignPoint: { x, y, z: 0 } } : {}), halign: o.halign ?? 0, valign: o.halign ? 2 : 0, height: (o.h ?? 1) * h, text: s, rotation: o.turn ?? 0, widthFactor: 1, oblique: 0, generation: 0 } as Partial<TextEntity> & { type: 'TEXT' }));
    const line = (x0: number, y0: number, x1: number, y1: number, color?: number): void => void drafts.push(this.put('section', { type: 'LINE', start: { x: x0, y: y0, z: 0 }, end: { x: x1, y: y1, z: 0 }, ...(color ? { color: { aci: color } } : {}) } as Partial<LineEntity> & { type: 'LINE' }));
    text(title, 0, -1.6 * h, { h: 1.6 });
    notes.forEach((n, i) => text(n, 0, -(3.8 + 1.8 * i) * h));
    let y = -(4.6 + 1.8 * notes.length) * h;
    if (!(hi >= lo)) return (text(word('지반이 없음'), label, y), { drafts, w, tall: -y + h });
    // 눈금: 종이에서 10 mm 넘게
    const g = nice(0.01 * vs);
    const base = Math.floor(lo / g - 0.3) * g;
    const top = Math.ceil(hi / g + 0.1) * g;
    y -= (top - base) * up;
    const floor = y;
    const Y = (z: number): number => floor + (z - base) * up;
    const X = (s: number): number => label + (s - from);
    const places = placesOf(g);
    line(label, floor, label, Y(top));
    for (let i = 0; base + i * g <= top + 1e-9; i++) {
      line(label - 0.6 * h, Y(base + i * g), label, Y(base + i * g));
      // 맨 아래의 것은 표의 줄에 걸리지 않게 조금 올린다
      text(fixed(base + i * g, places), label - h, Y(base + i * g) + (i ? 0 : 0.8 * h), { halign: 2 });
    }
    const spots = ticks.map((s) => ({ s, g: zOf(cut.ground, s), p: zOf(cut.plan, s) }));
    for (const { s, g: z, p } of spots) if (z !== null || p !== null) line(X(s), floor, X(s), Y(Math.max(z ?? -Infinity, p ?? -Infinity)), 8);
    const draw = (runs: readonly At[][], color: number): void => {
      for (const r of runs) if (r.length > 1) drafts.push(this.line('section', r.map((p) => ({ x: X(p.s), y: Y(p.z) })), false, 0, color));
    };
    draw(cut.ground, 3);
    draw(cut.plan, 1);
    // 아래의 표
    const planned = cut.plan.length > 0;
    const v = (n: number | null): string => (n === null ? '' : fixed(n, 2));
    const rows: [string, (x: (typeof spots)[number]) => string][] = [
      [word('거리(m)'), (x) => fixed(x.s, 2)],
      [word('지반고'), (x) => v(x.g)],
      ...(planned ? ([[word('계획고'), (x) => v(x.p)], [word('계획고 - 지반고'), (x) => (x.p === null || x.g === null ? '' : ((d) => (Number(d) > 0 ? `+${d}` : d))(fixed(x.p - x.g, 2)))]] as [string, (x: (typeof spots)[number]) => string][]) : []),
    ];
    const cell = 7 * h;
    // 좁은 토막의 글과 왼쪽 줄에 걸리는 글은 옆으로 밀어 적는다
    const seat: number[] = [];
    for (const x of spots) seat.push(Math.max(X(x.s), (seat.at(-1) ?? label - 0.5 * h) + 1.4 * h));
    const right = Math.max(w, (seat.at(-1) ?? 0) + h);
    line(0, floor, right, floor);
    rows.forEach(([name, f], i) => {
      const at = floor - i * cell;
      line(0, at - cell, right, at - cell);
      text(name, 0.6 * h, at - cell / 2 - 0.5 * h);
      spots.forEach((x, j) => ((s) => s && text(s, seat[j]!, at - cell / 2, { turn: Math.PI / 2, halign: 1 }))(f(x)));
    });
    for (const x of [0, label, right]) line(x, floor, x, floor - rows.length * cell);
    return { drafts, w: right, tall: -floor + rows.length * cell };
  }

  // --- 도면에 --------------------------------------------------------------------------

  /** 넣거나, 앞서 넣은 것을 바꾼다. held = 앞의 것이 잠긴 도면층에 있어 두었다. 한 번에 되돌려진다 */
  async commit(kind: Drawable, ctx: CommandContext, at?: P2): Promise<{ put: number; was: number; held: boolean }> {
    const { t } = this;
    const { app, st } = t;
    const word = await this.words();
    const none = { put: 0, was: 0, held: false };
    if (app.active !== st || ctx.signal?.aborted) return none;
    if (t.late) t.load();
    const { doc, session } = st;
    const model = doc.blocks.get(MODEL_SPACE)!;
    const old = model.entities.filter((e) => isGroundMark(e) && readGroundMark(e)?.kind === kind);
    if (unlockedOnly(app, old.map((e) => e.handle)).length < old.length) return { ...none, held: true };
    const drafts = this.drafts(kind, word, at ?? this.anchor(old) ?? undefined);
    if (!drafts.length) return none;
    const ops: EditOp[] = [...missingAppOps(doc, [GROUND_APP], () => session.newHandle())];
    const names = new Map<LayerKey, string>();
    for (const key of new Set(drafts.map((d) => d.on))) {
      const name = uiText(LAYERS[key][0]);
      const had = doc.layers.get(tableKey(name));
      names.set(key, had?.name ?? name);
      if (!had) ops.push({ kind: 'layer', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), flags: 0, color: { aci: LAYERS[key][1] }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
    }
    const gone = new Set(old);
    for (let index = model.entities.length - 1; index >= 0; index--) if (gone.has(model.entities[index]!)) ops.push({ kind: 'remove', block: MODEL_SPACE, entity: model.entities[index]!, index });
    const style = ((n) => (typeof n === 'string' && doc.textStyles.has(tableKey(n)) ? n : 'Standard'))(doc.header.get('$TEXTSTYLE'));
    const sum = t.sumOf(kind);
    const made: string[] = [];
    for (const d of drafts) {
      const handle = session.newHandle();
      made.push(handle);
      // 단면도의 제목 글이 놓은 자리를 안다: 옮겨도 그 자리에서 다시 그린다
      const seat = d.anchor && at !== undefined ? at : d.anchor ? this.anchor(old) : null;
      const first = (d.e as Partial<TextEntity>).insert;
      const mark = groundMark({ kind: kind as GroundKind, sum, at: seat && first ? [first.x - seat.x, first.y - seat.y] : null });
      ops.push({ kind: 'add', block: MODEL_SPACE, entity: { ...entityDefaults(), ...(d.e.type === 'TEXT' || d.e.type === 'MTEXT' ? { style } : {}), ...d.e, handle, layer: names.get(d.on)!, xdata: [mark], ...(model.recordHandle ? { owner: model.recordHandle } : {}) } as Entity });
    }
    session.commit({ label: 'TERRAIN', ops, group: ctx.group });
    app.lastCreated = made;
    t.settle();
    return { put: drafts.length, was: old.length, held: false };
  }
  /** 앞서 넣은 단면도의 왼쪽 위 구석 */
  private anchor(old: readonly Entity[]): P2 | null {
    for (const e of old) {
      const at = e.type === 'TEXT' ? readGroundMark(e)?.at : null;
      if (at) return { x: (e as TextEntity).insert.x - at[0], y: (e as TextEntity).insert.y - at[1] };
    }
    return null;
  }
  /** 도면에 적는 말. 도면 글꼴로 그릴 수 없으면 모두 영어로 */
  words = (): Promise<(ko: string) => string> => sheetWord(this.t.app, (w) => WORDS.forEach(w));
}

/** 자리에 놓고 돌린다. m로 그린 그림의 글과 줄을 도면 단위로 */
function moved(d: Draft, place: (p: P2) => P2, angle: number, k: number): Draft {
  const e = d.e as Record<string, unknown> & { type: string };
  const v = (p: P2): P2 & { z: number } => ({ ...place(p), z: 0 });
  if (e.type === 'LINE') return { ...d, e: { ...e, start: v(e.start as P2), end: v(e.end as P2) } as unknown as Draft['e'] };
  if (e.type === 'TEXT') return { ...d, e: { ...e, insert: v(e.insert as P2), ...(e.alignPoint ? { alignPoint: v(e.alignPoint as P2) } : {}), height: (e.height as number) / k, rotation: (e.rotation as number) + angle } as unknown as Draft['e'] };
  const verts = e.verts as Float64Array;
  const pts = Array.from({ length: verts.length / 3 }, (_, i) => place({ x: verts[3 * i]!, y: verts[3 * i + 1]! }));
  return { ...d, e: { ...e, ...packLwPoints(pts) } as unknown as Draft['e'] };
}
/** 그 간격을 적는 데 드는 소수 자릿수 */
export const placesOf = (step: number): number => [0, 1, 2, 3].find((d) => Math.abs(step * 10 ** d - Math.round(step * 10 ** d)) < 1e-6) ?? 3;
/** 서로 gap보다 가까운 것은 앞의 것만 남겨 차례로 */
export function spaced(list: readonly number[], gap: number): number[] {
  const out: number[] = [];
  for (const v of list) if (out.every((o) => Math.abs(o - v) >= gap - 1e-9)) out.push(v);
  return out.sort((a, b) => a - b);
}
const WORDS = ['종단면도', '횡단면도', '가로', '세로', '깎기', '쌓기', '거리(m)', '지반고', '계획고', '계획고 - 지반고', '지반이 없음', '토공량', '항목', '단위', '삼각망', '평균 단면법', '차', '깎기(자연 상태)', '쌓기(다진 상태)', '쌓기에 드는 자연 상태의 흙', '남는 흙(자연 상태)', '모자라는 흙(자연 상태)', '남는 흙(흐트러진 상태)', '모자라는 흙(흐트러진 상태)', '깎는 넓이', '쌓는 넓이', '측점마다의 토공량', '깎는 넓이(m\u00b2)', '쌓는 넓이(m\u00b2)', '깎기(m\u00b3)', '쌓기(m\u00b3)', '깎기의 합', '쌓기의 합'];
