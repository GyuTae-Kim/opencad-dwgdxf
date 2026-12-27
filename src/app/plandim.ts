/**
 * 평면 치수 한꺼번에 넣기(PLANDIM — 802차)의 차례: 고른 평면을 읽고(edit/plandim), 넣을 치수를 정하고, 이미 있는 것과 견주고, 넣고, 다시 맞춘다. 판과 화면의 그림은 plandim-ui.ts.
 * AutoCAD의 QDIM은 고른 객체의 점들로 한 줄을 만들고, AutoCAD Architecture의 AEC 치수는 벽 객체를 스타일에 정한 줄 열까지로 잰다(도움말). 선으로 그린 벽을 읽는 것은 찾지 못했다: 규칙은 모두 정한 것이다.
 *  - 줄의 사이와 도면에서 떨어질 거리는 용지의 mm이고, 고른 축척을 곱한다. 치수는 지금 치수 스타일 · 도면층 · 주석 축척으로 만들고, 벽과 축의 객체에 잇는다(DIMASSOC 2일 때)
 *  - 같은 자리를 잰 치수가 이미 있으면 넣지 않는다. 그 줄의 나머지는 있는 치수에 줄을 맞춘다
 *  - 넣은 치수에는 표지를 단다(edit/plandim/mark.ts). 도면을 고친 뒤 다시 부르면 달라진 것만 바꾼다. 사람이 고친 치수는 그대로 두고, 그 자리에 겹쳐 넣지도 않는다
 *  - 벽에 이은 치수가 벽을 따라가 길이가 달라졌거나 글이 다른 글에 걸리면 글만 다시 놓는다(803차): 좁아져 들지 않게 된 글은 비키고, 넓어져 들게 된 글은 제자리로 돌린다. 새 치수와 같은 셈이다
 */
import type { CadDocument, DimensionEntity, Entity, Vec2 } from '../core/model';
import { MODEL_SPACE, tableKey } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { SHEET_SCALES } from '../edit/batch/sheetpaper';
import { applyOverrides } from '../edit/annot/override';
import { dimStyleAnnotative, factorOf } from '../edit/annoscale';
import { OSNAP, type PointRef, assocKeys, setDimAssocChanges, tolFor } from '../edit/dim/assoc';
import type { AssocChanges } from '../edit/dim/assoc';
import { createLinearDimension, ucsLinearRotation } from '../edit/dim/create';
import { rawDimVars, withDimVarsCache } from '../edit/dim/vars';
import { missingAppOps } from '../edit/editcmds2/appid';
import { type Axis, type Ink, axesOf, isAxisName, unitBySize } from '../edit/plandim/axes';
import { PLAN_APP, type PlanMark, type ReadMark, isPlanMark, planMark, readPlanMark } from '../edit/plandim/mark';
import { type Across, type Ends, PlanRows, ROWS, type RowKey, SIDES, type Side, type SideRows, type Spot, clutterOf, isFlat, outward, roomRows } from '../edit/plandim/rows';
import { type Round, roundsOf } from '../edit/plandim/rounds';
import { type TextSpot, laidText, meets, slideText, spreadTexts, textSpot } from '../edit/plandim/texts';
import { type Doubt, type Frame, type PlanRead, boundsOf, readPlan, toDrawing, toPlan } from '../edit/plandim/walls';
import { isBasisMark } from '../edit/basis/mark';
import { isWallName, saysOf } from '../edit/hatch/doorways';
import type { App, CommandContext } from './app';
import { scaleForSpace } from './annoscale-core';
import { namedRef } from './dimacross';
import { dimAssocMode, finishNewDimension, toOps } from './dimassoc';
import { withStyleOverrides } from './dimcmds';
import type { DocState } from './docstate';
import type { Rect } from './endless';
import { fileGet, filePut } from './filekeep';
import { unlockedOnly } from './layers';
import { commitResults } from './modify';
import { inkOf } from './planink';
import { type RoundDraft, type RoundSpot, roundDims } from './planround';
import { currentUcs } from './ucs';

const KEY = 'opencad.plandim.v1';
/** 한자리를 잰 것으로 보는 거리(mm) */
const NEAR = 1;

export interface PlanSet {
  ends: Ends;
  /** 끈 줄들: `top:open`, 방은 `room` */
  off: string[];
  /** 도면에서 첫 줄까지, 줄과 줄 사이(용지의 mm)와 그 축척의 분모 */
  first: number;
  step: number;
  denom: number;
  /** 벽으로 볼 도면층. null이면 이름과 그림으로 짐작한다 */
  walls: string[] | null;
  /** 도면에 단위가 없을 때 도면 단위 하나의 mm. null이면 크기로 짐작한다 */
  unit: number | null;
}
/** 넣을 치수 하나 */
export interface Draft {
  slot: string;
  /** 가로로 재는지(평면 좌표) */
  flat: boolean;
  spots: [Spot, Spot];
  dim: DimensionEntity;
  /** new 새로 넣는다, same 이미 있다, held 사람이 고친 치수가 그 자리에 있다 */
  state: 'new' | 'same' | 'held';
}
export interface PlanView {
  read: PlanRead;
  drafts: Draft[];
  sides: Record<Side, SideRows>;
  rooms: { name: string; at: Vec2; dims: Across[] }[];
  /** 굽은 벽의 반지름과 호 길이(807차) */
  rounds: { walls: number; list: RoundDraft[] };
  /** 앞에 넣었으나 이제 맞지 않는 치수들 */
  stale: string[];
  /** 자리는 맞지만 벽을 따라가 글을 다시 놓을 치수들: 있는 것과 글을 다시 놓은 것 */
  retext: { was: DimensionEntity; to: DimensionEntity }[];
  /** 앞에 넣은 치수의 수와, 그 가운데 사람이 고친 것 */
  marked: number;
  hands: number;
  /** 사람이 넣은 치수 가운데 지금의 벽과 맞지 않는데 새 치수의 자리에 놓인 것의 가운데. 지우지도 덮지도 않는다 */
  apart: Vec2[];
  /** 비켜 놓은 글의 수, 줄이 다른 그림에 걸리는 쪽들 */
  moved: number;
  crowded: Side[];
}
export interface LayerPick {
  key: string;
  wall: boolean;
  /** 그 도면층의 선의 길이(mm) */
  long: number;
}

const dist = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);

/** 치수 하나가 재는 것: 평면 좌표에서 본 방향 · 두 자리 · 치수선의 자리 */
interface Laid {
  d: DimensionEntity;
  flat: boolean;
  u0: number;
  u1: number;
  v: number;
  p: Vec2;
  q: Vec2;
  mark: ReadMark | null;
}

export class PlanDims {
  set: PlanSet;
  view: PlanView | null = null;
  layers: LayerPick[] = [];
  /** 도면에 단위가 없다 */
  unitless = false;
  private ink!: Ink;
  private axes: Axis[] = [];
  private gen = -1;

  constructor(
    readonly app: App,
    readonly st: DocState,
    /** 고른 네모(도면 좌표) */
    readonly rect: Rect,
    /** 평면이 놓인 공간. 배치를 보면서 모형의 것을 볼 수 있다(인쇄하기 전의 물음 — 804차) */
    readonly space: string = st.space,
  ) {
    const v = (fileGet(KEY, st) ?? {}) as Partial<PlanSet>;
    const num = (x: unknown, or: number): number => (typeof x === 'number' && x > 0 && Number.isFinite(x) ? x : or);
    this.set = {
      ends: v.ends === 'center' || v.ends === 'axis' ? v.ends : 'face',
      off: Array.isArray(v.off) ? v.off.filter((x) => typeof x === 'string') : [],
      first: num(v.first, 15),
      step: num(v.step, 10),
      denom: num(v.denom, 0),
      walls: Array.isArray(v.walls) ? v.walls.filter((x) => typeof x === 'string') : null,
      unit: num(v.unit, 0) || null,
    };
  }

  get annotative(): boolean {
    return dimStyleAnnotative(this.st.doc, this.style);
  }
  private get style(): string {
    return String(this.st.doc.header.get('$DIMSTYLE') ?? '') || 'Standard';
  }
  /** 주석 스타일이면 지금 주석 축척의 배율(도면 / 용지) */
  private annoFactor(): number | null {
    const s = this.annotative ? scaleForSpace(this.app, this.st, this.space) : undefined;
    return s ? factorOf(s) : null;
  }

  /** 도면을 읽는다. 벽을 찾지 못하면 거짓 */
  load(): boolean {
    const { st, app } = this;
    const { doc } = st;
    const picker = app.pickerFor(st, this.space);
    if (!picker) return false;
    this.gen = st.gen;
    const { insunits, measurement } = unitSettings(doc);
    const known = INSUNITS_NAMES[insunits]?.mm;
    this.unitless = !known;
    const [x0, y0, x1, y1] = this.rect;
    // 축의 이름표는 치수 줄들 너머, 고른 네모 밖에 있을 수 있다
    const more = 0.6 * Math.max(x1 - x0, y1 - y0) + (known ? 6000 / known : 0);
    const ink = inkOf(doc, picker, [x0 - more, y0 - more, x1 + more, y1 + more], known ?? 1, (e) => isBasisMark(e) || isPlanMark(e));
    const inside = (p: Vec2): boolean => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
    const own: Ink = { ...ink, strokes: ink.strokes.filter((s) => inside(s.a) && inside(s.b)), bends: ink.bends.filter((b) => inside(b.a) && inside(b.b)), fills: ink.fills.filter((f) => f.ring.every(inside)) };
    const mm = known ?? this.set.unit ?? guessUnit(own, measurement !== 0);
    this.ink = { ...own, mm };
    this.known = null;
    this.axes = axesOf({ ...ink, mm }).filter((a) => crosses(a, this.rect));
    this.layers = layersOf(this.ink);
    const picked = this.set.walls && this.layers.some((l) => this.set.walls!.includes(l.key)) ? new Set(this.set.walls) : guessWalls(this.layers, this.ink);
    for (const l of this.layers) l.wall = picked.has(l.key);
    if (!this.set.denom) this.set.denom = this.scaleNow();
    return this.build();
  }

  /** 주석 스타일의 치수를 미리 그릴 배율. 아니면 null */
  get scale(): number | null {
    return this.annoFactor();
  }
  /** 치수의 글자가 고른 축척의 용지에서 몇 mm인지 */
  get textMm(): number {
    const raw = rawDimVars(this.st.doc, { dimStyle: this.style });
    return ((Number(raw.DIMTXT) || 2.5) * (this.annoFactor() ?? (Number(raw.DIMSCALE) > 0 ? Number(raw.DIMSCALE) : 1)) * this.ink.mm) / this.set.denom;
  }
  /** 도면층의 이름(참조의 것은 `참조|도면층`) */
  layerName = (key: string): string => this.st.layers.get(key)?.name ?? this.st.doc.layers.get(key)?.name ?? key;

  /** 도면이 바뀌었는지 */
  get late(): boolean {
    return this.gen !== this.st.gen;
  }

  /** 지금 치수의 크기에 맞는 축척의 분모 */
  private scaleNow(): number {
    const { st } = this;
    const { mm } = this.ink;
    const near = (d: number): number => SHEET_SCALES.reduce((m, s) => (Math.abs(Math.log(s / d)) < Math.abs(Math.log(m / d)) ? s : m), 100);
    const anno = this.annoFactor();
    if (anno) return Math.max(1, +(anno * mm).toPrecision(6));
    const raw = rawDimVars(st.doc, { dimStyle: this.style });
    const tall = (Number(raw.DIMSCALE) > 0 ? Number(raw.DIMSCALE) : 1) * (Number(raw.DIMTXT) || 2.5) * mm;
    // 용지에서 글자가 2.5 mm쯤 되는 축척. 치수가 1:1이면 평면 도면으로 보고 1/100
    return tall > 10 ? near(tall / 2.5) : 100;
  }

  /** 고르기를 바꾸고 다시 셈한다 */
  change(to: Partial<PlanSet>): boolean {
    this.set = { ...this.set, ...to };
    filePut(KEY, this.st, this.set);
    if ('unit' in to) return this.load();
    if (to.walls) for (const l of this.layers) l.wall = to.walls.includes(l.key);
    return this.build();
  }
  isOn = (slot: string): boolean => !this.set.off.includes(slot);
  toggle = (slot: string, on: boolean): boolean => this.change({ off: on ? this.set.off.filter((x) => x !== slot) : [...new Set([...this.set.off, slot])] });

  /** 벽의 도면층이 그대로면 줄을 켜고 끌 때 평면을 다시 읽지 않는다 */
  private known: { key: string; read: PlanRead | null; rows: PlanRows | null } | null = null;
  private reading(): { read: PlanRead | null; rows: PlanRows | null } {
    const { ink } = this;
    const walls = new Set(this.layers.filter((l) => l.wall).map((l) => l.key));
    const key = [...walls].sort().join('\n');
    if (this.known?.key === key) return this.known;
    const on = new Set(this.axes.flatMap((a) => a.on.filter((x) => x !== null)));
    const read = readPlan(ink, (l) => walls.has(l), new Set(ink.strokes.filter((s) => s.on && on.has(s.on))), ![...walls].some(isWallName));
    this.known = { key, read, rows: read && new PlanRows(read, this.axes, (at) => ink.strokes[at]!) };
    return this.known;
  }

  private build(): boolean {
    const { st, set } = this;
    const { read, rows } = this.reading();
    this.view = null;
    if (!read || !rows || !read.rims.length) return false;
    const { frame } = read;
    this.view = withDimVarsCache(() => {
      const laid = this.existing(read);
      const drafts: Draft[] = [];
      const anno = this.annoFactor();
      const sides = {} as Record<Side, SideRows>;
      const chains: { side: Side; lines: Draft[][] }[] = [];
      const crowded: Side[] = [];
      const apart = new Set<Laid>();
      const gaps = `${set.first},${set.step},${+set.denom.toPrecision(6)}`;
      for (const side of SIDES) {
        const got = (sides[side] = rows.side(side, set.ends, { open: this.isOn(`${side}:open`), axis: this.isOn(`${side}:axis`), all: this.isOn(`${side}:all`) }));
        const [flat, out] = [isFlat(side), outward(side)];
        const near = laid.filter((x) => x.flat === flat && (x.v - got.base) * out > -NEAR);
        const placed: number[] = [];
        const lines: Draft[][] = [];
        for (const row of got.rows) {
          const slot = `${side}:${row.key}`;
          const pairs = row.spots.slice(1).flatMap((q, i) => (row.skip[i] ? [] : [[row.spots[i]!, q] as [Spot, Spot]]));
          const mates = pairs.map(([p, q]) => near.filter((x) => Math.abs(x.u0 - p.u) <= NEAR && Math.abs(x.u1 - q.u) <= NEAR));
          const v = this.levelOf(slot, gaps, got.base, out, near, mates, placed);
          placed.push(v);
          const made = pairs.map(([p, q], i): Draft => {
            // 우리가 넣은 것은 줄까지 맞아야 그대로다. 사람이 넣거나 고친 것은 어디에 있어도 같은 치수다
            const same = mates[i]!.some((x) => !x.mark || x.mark.hand || Math.abs(x.v - v) <= NEAR);
            const hand = near.some((x) => x.mark?.hand && x.mark.slot === slot && Math.min(x.u1, q.u) - Math.max(x.u0, p.u) > NEAR);
            // 사람이 넣은 치수가 그 줄에 놓여 있는데 끝이 다르면 포개지 않고 비워 둔다. 끝만 조금 물린 이웃 구간은 넣는다
            const theirs = same ? [] : near.filter((x) => !x.mark && Math.abs(x.v - v) <= NEAR && Math.min(x.u1, q.u) - Math.max(x.u0, p.u) > 0.2 * Math.min(x.u1 - x.u0, q.u - p.u));
            for (const x of theirs) apart.add(x);
            const u = (p.u + q.u) / 2;
            return { slot, flat, spots: [p, q], dim: this.dimOf(p.p, q.p, toDrawing(frame, flat ? { x: u, y: v } : { x: v, y: u }), frame, flat), state: same ? 'same' : hand || theirs.length ? 'held' : 'new' };
          });
          lines.push(made);
        }
        chains.push({ side, lines });
        drafts.push(...lines.flat());
        if (placed.length && this.crowds(read, side, got.base, placed)) crowded.push(side);
      }
      const inner = this.isOn('room') ? this.inside(read, laid, anno) : { list: [] as Draft[], rooms: [] };
      drafts.push(...inner.list);
      const marked = laid.filter((x) => x.mark);
      const stale = marked.filter((x) => !x.mark!.hand && (x.mark!.slot === 'room' ? this.isOn('room') : this.isOn(x.mark!.slot)) && !drafts.some((d) => this.keeps(d, x, frame)));
      // 글: 그대로 둘 치수의 글은 지금 있는 자리에 있다. 새 치수의 글만 그것을 피해 놓는다
      const gone = new Set(stale);
      const across = ucsLinearRotation(frame.angle);
      // 벽을 따라간 치수의 글은 새 글처럼 다시 놓는다. 그 밖의 것은 바뀌지 않는다
      const refit = new Map<Draft, { x: Laid; to: DimensionEntity }>();
      const texts = new Map(laid.filter((x) => !gone.has(x)).map((x) => [x, laidText(st.doc, x.d, anno, across, x.flat)]));
      // 새 글을 놓을 때와 같은 사이를 둔다: 맞닿기만 한 두 글은 한 수로 읽힌다(「1930」과 「630」)
      const hit = (x: Laid): boolean => ((own) => [...texts].some(([o, t]) => o !== x && meets(own, t, -0.3 * (x.flat ? own.v1 - own.v0 : own.u1 - own.u0))))(texts.get(x)!);
      for (const x of marked) {
        const went = !x.mark!.hand && !gone.has(x) && x.mark!.went;
        // 길이가 그대로인 채 따라간 것은 글이 다른 글에 걸릴 때만
        const d = went === 'size' || (went && hit(x)) ? drafts.find((q) => !refit.has(q) && this.keeps(q, x, frame)) : undefined;
        if (d) refit.set(d, { x, to: restored(x.d, d.dim) });
      }
      for (const [d, { to }] of refit) d.dim = to;
      const again = new Set([...refit.values()].map(({ x }) => x));
      const taken = [...texts].filter(([x]) => !again.has(x)).map(([, t]) => t);
      const fresh = new Set(drafts.filter((d) => d.state === 'new' || refit.has(d)).map((d) => d.dim));
      let moved = 0;
      for (const { side, lines } of chains) {
        // 재는 방향의 왼쪽이 위다: 세로로 재는 줄은 왼쪽 벽의 것이 바깥이 위다
        const [flat, out] = [isFlat(side), outward(side)];
        const own = flat ? [...taken] : taken.map(turned);
        const had = own.length;
        moved += spreadTexts(st.doc, lines.map((l) => l.map((d) => d.dim)), (flat ? out : -out) as 1 | -1, anno, own, (d) => fresh.has(d));
        for (const t of own.slice(had)) taken.push(flat ? t : back(t));
      }
      for (const d of inner.list) if (fresh.has(d.dim)) slideRoom(st.doc, d, anno, taken);
      const retext = [...refit.values()].flatMap(({ x, to }) => (textMoved(st.doc, x.d, to, anno) ? [{ was: x.d, to }] : []));
      moved -= [...refit.values()].filter(({ x, to }) => to.dimType & 128 && !retext.some((r) => r.was === x.d)).length;
      // 굽은 벽: 곧은 줄의 글을 모두 놓은 뒤에
      const spot = (u: number, v: number): Vec2 => ({ x: u * Math.cos(across) - v * Math.sin(across), y: u * Math.sin(across) + v * Math.cos(across) });
      const walls = this.isOn('round') ? this.roundWalls(read) : [];
      const curves = this.isOn('round') ? roundDims({ doc: st.doc, space: this.space, rounds: walls, mm: frame.mm, first: (set.first * set.denom) / frame.mm, anno, mine: (d, at) => this.ours(d) && at.every((p) => p.x >= this.rect[0] && p.x <= this.rect[2] && p.y >= this.rect[1] && p.y <= this.rect[3]), taken: [...this.ink.labels.map((l) => l.corners), ...taken.map((t) => [spot(t.u0, t.v0), spot(t.u1, t.v0), spot(t.u1, t.v1), spot(t.u0, t.v1)])] }) : { list: [], stale: [], marked: 0, hands: 0 };
      return { read, drafts, sides, rooms: inner.rooms, rounds: { walls: walls.length, list: curves.list }, stale: [...stale.map((x) => x.d.handle), ...curves.stale], retext, marked: marked.length + curves.marked, hands: marked.filter((x) => x.mark!.hand).length + curves.hands, apart: [...apart].map((x) => toDrawing(frame, x.flat ? { x: (x.u0 + x.u1) / 2, y: x.v } : { x: x.v, y: (x.u0 + x.u1) / 2 })), moved, crowded };
    });
    return true;
  }

  private roundWalls(read: PlanRead): Round[] {
    return roundsOf(read.curved, (p) => ((q) => read.rooms.some((r) => inRing(r.ring, q)))(toPlan(read.frame, p)), read.frame.mm);
  }

  /** 앞에 넣은 치수 x가 지금의 d 그대로인지 */
  private keeps(d: Draft, x: Laid, frame: Frame): boolean {
    if (d.slot !== x.mark!.slot || d.flat !== x.flat) return false;
    const [p, q] = [toPlan(frame, d.spots[0].p), toPlan(frame, d.spots[1].p)];
    const [u0, u1] = x.flat ? [p.x, q.x] : [p.y, q.y];
    if (Math.abs(u0 - x.u0) > NEAR || Math.abs(u1 - x.u1) > NEAR) return false;
    const at = toPlan(frame, d.dim.defPoint);
    if (Math.abs((x.flat ? at.y : at.x) - x.v) <= NEAR) return true;
    // 방 안의 치수는 그 방 안에 있으면 제자리다
    return d.slot === 'room' && d.state === 'same';
  }

  private dimOf(p: Vec2, q: Vec2, at: Vec2, frame: Frame, flat: boolean): DimensionEntity {
    const { doc } = this.st;
    const v = (o: Vec2): { x: number; y: number; z: number } => ({ x: o.x, y: o.y, z: 0 });
    const d = createLinearDimension(doc, v(p), v(q), v(at), { rotation: ucsLinearRotation(frame.angle + (flat ? 0 : Math.PI / 2)), ucsAngle: currentUcs(this.st).angle });
    withStyleOverrides(doc, d);
    return d;
  }

  /** 줄의 자리: 앞에 넣은 줄이나 이미 있는 치수에 맞추고, 아니면 고른 사이로. 다른 치수의 줄에 겹치지 않게 다음 칸으로 물린다 */
  private levelOf(slot: string, gaps: string, base: number, out: 1 | -1, near: readonly Laid[], mates: readonly (readonly Laid[])[], placed: readonly number[]): number {
    const { first, step, denom } = this.set;
    const most = (l: readonly number[]): number | null => {
      const n = new Map<number, number>();
      for (const v of l) n.set(Math.round(v), (n.get(Math.round(v)) ?? 0) + 1);
      const top = [...n].sort((p, q) => q[1] - p[1])[0]?.[0];
      return top === undefined ? null : l.find((v) => Math.round(v) === top)!;
    };
    const ours = most(near.filter((x) => x.mark && !x.mark.hand && x.mark.slot === slot && x.mark.gaps === gaps).map((x) => x.v));
    if (ours !== null && (ours - base) * out >= 0.4 * first * denom) return ours;
    const theirs = most(mates.flat().filter((x) => !x.mark || x.mark.hand).map((x) => x.v));
    if (theirs !== null) return theirs;
    const busy = [...near.filter((x) => !x.mark || x.mark.hand).map((x) => (x.v - base) * out), ...placed.map((v) => (v - base) * out)];
    for (let k = 0; ; k++) {
      const d = (first + k * step) * denom;
      if (!busy.some((b) => Math.abs(b - d) < 0.6 * step * denom)) return base + out * d;
    }
  }

  /** 이미 있는 것으로 볼 치수인지: 숨긴 것과, 우리가 넣지 않은 것 가운데 꺼 둔 도면층의 것은 아니다 */
  private ours(d: DimensionEntity): boolean {
    const { st } = this;
    return !d.invisible && !st.hiddenObjects?.has(d.handle) && (isPlanMark(d) || !((l) => !!l && (l.off || l.frozen))(st.doc.layers.get(tableKey(d.layer))));
  }

  /** 도면에 있는 곧은 치수들을 평면 좌표로. 이 평면을 잰 것만: 재는 점이 이 평면의 둘레 가까이에 있다 */
  private existing(read: PlanRead): Laid[] {
    const { st, set } = this;
    const { frame } = read;
    const b = boundsOf(read.rims.flat());
    const pad = (set.first + 2 * set.step) * set.denom;
    const by = (p: Vec2): boolean => p.x > b[0] - pad && p.x < b[2] + pad && p.y > b[1] - pad && p.y < b[3] + pad;
    const out: Laid[] = [];
    for (const d of st.doc.blocks.get(tableKey(this.space))?.entities ?? []) {
      if (d.type !== 'DIMENSION' || (d.dimType & 7) > 1 || d.subtype || !this.ours(d)) continue;
      const mark = readPlanMark(st.doc, d);
      const [p, q, at] = [toPlan(frame, d.defPoint2), toPlan(frame, d.defPoint3), toPlan(frame, d.defPoint)];
      if (!by(p) || !by(q)) continue;
      const turn = (d.dimType & 7) === 1 ? Math.atan2(q.y - p.y, q.x - p.x) : d.rotation - frame.angle;
      const [c, s] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
      if (Math.min(c, s) > 1e-3) continue;
      const flat = c > s;
      const [u, w] = flat ? [p.x, q.x] : [p.y, q.y];
      out.push({ d, flat, u0: Math.min(u, w), u1: Math.max(u, w), v: flat ? at.y : at.x, p, q, mark });
    }
    return out;
  }

  /** 줄들이 도면의 다른 그림(축선 말고)에 걸리는지 */
  private crowds({ frame, rims }: PlanRead, side: Side, base: number, placed: readonly number[]): boolean {
    const [flat, out] = [isFlat(side), outward(side)];
    const far = Math.max(...placed.map((v) => (v - base) * out));
    const axis = new Set(this.axes.flatMap((a) => a.on));
    const b = boundsOf(rims.flat());
    const hit = (p: Vec2): boolean => ((v, u) => v > 0.6 * this.set.first * this.set.denom && v < far && u > (flat ? b[0] : b[1]) && u < (flat ? b[2] : b[3]))(((flat ? p.y : p.x) - base) * out, flat ? p.x : p.y);
    return this.ink.strokes.some((s) => !axis.has(s.on) && !isAxisName(s.layer) && hit(toPlan(frame, { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 }))) || this.ink.labels.some((l) => hit(toPlan(frame, l.c)));
  }

  private inside(read: PlanRead, laid: readonly Laid[], anno: number | null): { list: Draft[]; rooms: PlanView['rooms'] } {
    const { st, ink } = this;
    const { frame } = read;
    const used = new Set(read.walls.map((w) => w.at));
    const axis = new Set(this.axes.flatMap((a) => a.on));
    const clutter = clutterOf(frame, ink.strokes.filter((s, i) => !used.has(i) && !axis.has(s.on)), ink.bends, ink.labels);
    // 글의 크기를 먼저 잰다: 같은 길이는 한 번만
    const sizes = new Map<number, { w: number; h: number }>();
    const sizeOf = (long: number): { w: number; h: number } => {
      const k = Math.round(long);
      let b = sizes.get(k);
      if (!b) sizes.set(k, (b = textSpot(st.doc, this.dimOf(frame.o, toDrawing(frame, { x: long, y: 0 }), toDrawing(frame, { x: long / 2, y: 100 }), frame, true), anno).box));
      return b;
    };
    const { list } = roomRows(read, clutter, Math.max(sizeOf(4000).h * frame.mm, 1), (long) => 1.1 * sizeOf(long).w * frame.mm);
    const out: Draft[] = [];
    for (const a of list) {
      const ring = boundsOf(read.rooms[a.room]!.edges);
      const [p, q] = a.spots;
      // 이 방 안에서 같은 폭을 잰 치수
      const own = laid.filter((x) => x.flat === a.flat && x.v > ring[a.flat ? 1 : 0] && x.v < ring[a.flat ? 3 : 2] && Math.min(x.u1, ring[a.flat ? 2 : 3]) - Math.max(x.u0, ring[a.flat ? 0 : 1]) > 0.5 * (x.u1 - x.u0));
      const same = own.some((x) => Math.abs(x.u0 - p.u) <= NEAR && Math.abs(x.u1 - q.u) <= NEAR);
      const hand = own.some((x) => x.mark?.hand);
      const u = (p.u + q.u) / 2;
      out.push({ slot: 'room', flat: a.flat, spots: [p, q], dim: this.dimOf(p.p, q.p, toDrawing(frame, a.flat ? { x: u, y: a.at } : { x: a.at, y: u }), frame, a.flat), state: same ? 'same' : hand ? 'held' : 'new' });
    }
    const rooms = read.rooms.map((r, i) => {
      const own = ink.labels.map((l) => ({ l, p: toPlan(frame, l.c) })).filter(({ l, p }) => /\p{L}{2}/u.test(l.text) && inRing(r.ring, p)).sort((m, n) => n.l.h - m.l.h)[0];
      const b = boundsOf(r.edges);
      return { name: own?.l.text.slice(0, 40) ?? '', at: toDrawing(frame, { x: (b[0] + b[2]) / 2, y: (b[1] + b[3]) / 2 }), dims: list.filter((a) => a.room === i) };
    });
    return { list: out, rooms };
  }

  // --- 도면에 넣기 ---------------------------------------------------------------------

  /** 넣을 것과 뺄 것이 있는지 */
  get pending(): { add: number; drop: number; text: number } {
    return { add: [...(this.view?.drafts ?? []), ...(this.view?.rounds.list ?? [])].filter((d) => d.state === 'new').length, drop: this.view?.stale.length ?? 0, text: this.view?.retext.length ?? 0 };
  }

  /** 새 치수를 넣고 맞지 않게 된 것을 빼고, 벽을 따라간 것의 글을 다시 놓는다. 한 번에 되돌려진다. held = 잠긴 도면층이라 빼거나 고치지 못한 수 */
  put(ctx: CommandContext): { added: number; dropped: number; held: number; texts: number } {
    const { app, st, view, set } = this;
    if (!view || app.active !== st) return { added: 0, dropped: 0, held: 0, texts: 0 };
    const fresh = view.drafts.filter((d) => d.state === 'new');
    const curves = view.rounds.list.flatMap((d) => (d.state === 'new' ? [{ dim: d.dim, slot: 'round', spots: d.spots }] : []));
    // 처음 값 그대로 넣었다는 것도 적어 둔다: 인쇄하기 전에 다시 볼 때 쓴다(latePlanDims). 축척은 고른 것만 간직한다
    if (fileGet(KEY, st) === undefined) filePut(KEY, st, { ...set, denom: 0 });
    const free = unlockedOnly(app, view.stale);
    const gaps = `${set.first},${set.step},${+set.denom.toPrecision(6)}`;
    const apps = missingAppOps(st.doc, [PLAN_APP], () => st.session.newHandle());
    if (apps.length && fresh.length + curves.length) st.session.commit({ label: 'PLANDIM', ops: apps, group: ctx.group });
    for (const { dim, slot } of [...fresh, ...curves]) dim.xdata = [...(dim.xdata ?? []), planMark(dim, { slot, gaps, rect: [...this.rect] as PlanMark['rect'] })];
    const texts = new Set(unlockedOnly(app, view.retext.map((r) => r.was.handle)));
    const again = view.retext.flatMap(({ was, to }): DimensionEntity[] => {
      const now = st.doc.entityIndex.get(was.handle);
      const mark = texts.has(was.handle) && now?.type === 'DIMENSION' ? readPlanMark(st.doc, now) : null;
      return mark ? [{ ...to, xdata: [...(to.xdata ?? []).filter((x) => x.app !== PLAN_APP), planMark(to, mark)] }] : [];
    });
    const done = commitResults(app, ctx, [{ add: [...fresh, ...curves].map((d) => d.dim), replace: again, remove: free }], 'PLANDIM', { quiet: true });
    if (dimAssocMode(st.doc) === 2) {
      const out: AssocChanges = { objects: [], entities: new Map() };
      const current = (h: string): Entity | undefined => out.entities.get(h) ?? st.doc.entityIndex.get(h);
      for (const { dim, refs } of [...fresh.map(({ dim, spots }) => ({ dim, refs: spots.map((s) => this.refOf(s)) })), ...curves.map(({ dim, spots }) => ({ dim, refs: spots.map((s, i) => this.curveRef(s, dim[assocKeys(dim)[i]!])) }))]) {
        const now = st.doc.entityIndex.get(dim.handle);
        if (now?.type === 'DIMENSION' && refs.some(Boolean)) setDimAssocChanges(st.doc, now, refs, { alloc: () => st.session.newHandle(), current }, out);
      }
      const ops = toOps(st, out);
      if (ops.length) st.session.commit({ label: 'PLANDIM', ops, group: ctx.group });
    }
    finishNewDimension(app, ctx, done.added, 'PLANDIM');
    this.load();
    return { added: fresh.length + curves.length, dropped: free.length, held: view.stale.length - free.length + view.retext.length - texts.size, texts: texts.size };
  }

  /** 굽은 벽의 치수가 재는 점을 벽의 호에(808차) */
  private curveRef({ at, on }: RoundSpot, p: Vec2): PointRef | null {
    if (!on) return null;
    const { doc } = this.st;
    const loose = 1e-3 / this.ink.mm;
    // 그 호의 끝이 아니라 이어 그린 자리면 호 위의 점으로 잇는다
    const r = (at === 'on' ? null : namedRef(doc, [on], at === 'end' ? OSNAP.END : OSNAP.CEN, p, loose)) ?? (at === 'center' ? null : namedRef(doc, [on], OSNAP.NEAR, p, loose));
    return r && dist(r.point, p) <= Math.max(loose, 10 * tolFor(p)) ? r : null;
  }

  /** 재는 점을 벽이나 축의 객체에 */
  private refOf(s: Spot): PointRef | null {
    const { doc } = this.st;
    const loose = 1e-3 / this.ink.mm;
    if (s.axis) {
      for (const on of s.axis.on) {
        const r = on && namedRef(doc, [on], OSNAP.NEAR, s.p, loose);
        if (r && dist(r.point, s.p) <= Math.max(loose, 10 * tolFor(s.p))) return r;
      }
      return null;
    }
    const on = s.wall === undefined ? null : this.ink.strokes[s.wall]!.on;
    if (!on) return null;
    const r = namedRef(doc, [on], OSNAP.END, s.p, loose) ?? namedRef(doc, [on], OSNAP.NEAR, s.p, loose);
    return r && dist(r.point, s.p) <= Math.max(loose, 10 * tolFor(s.p)) ? r : null;
  }
}

/** 우리가 비켜 놓은 글을 스타일의 자리로 돌린 치수. like = 같은 자리에 지금 새로 만든 것 */
function restored(d: DimensionEntity, like: DimensionEntity): DimensionEntity {
  if (!(d.dimType & 128)) return { ...d };
  const { 279: _, ...rest } = d.overrides ?? {};
  const style = like.overrides?.[279];
  const plain = applyOverrides(applyOverrides({ ...d }, null), style === undefined ? rest : { ...rest, 279: style });
  return { ...plain, dimType: d.dimType & ~128 };
}
/** 글이 놓일 자리가 지금 자리와 다른지. 돌려놓아도 같은 데면 건드리지 않는다 */
function textMoved(doc: CadDocument, was: DimensionEntity, to: DimensionEntity, k: number | null): boolean {
  if (!(was.dimType & 128) && !(to.dimType & 128)) return false;
  const [p, q] = [textSpot(doc, was, k), textSpot(doc, to, k)];
  return dist(p.mid, q.mid) > 0.02 * q.box.h;
}
/** 글의 상자는 가로로 재는 방향에서 본 것으로 모은다. 세로 치수의 방향에서 본 (u, v)는 가로에서 본 (-v, u)다 */
const turned = (t: TextSpot): TextSpot => ({ u0: t.v0, u1: t.v1, v0: -t.u1, v1: -t.u0 });
const back = (t: TextSpot): TextSpot => ({ u0: -t.v1, u1: -t.v0, v0: t.u0, v1: t.u1 });
/** 방 안의 글을 비킨다 */
function slideRoom(doc: CadDocument, { dim, flat }: Draft, k: number | null, seen: TextSpot[]): void {
  const own = flat ? [...seen] : seen.map(turned);
  slideText(doc, dim, k, own);
  const last = own.at(-1)!;
  seen.push(flat ? last : back(last));
}

export function inRing(ring: readonly Vec2[], p: Vec2): boolean {
  let on = false;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on;
  });
  return on;
}

/** 축이 고른 네모를 지나는지 */
function crosses({ a, b }: Axis, [x0, y0, x1, y1]: Rect): boolean {
  let [t0, t1] = [0, 1];
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, x0, x1], [a.y, b.y - a.y, y0, y1]] as const) {
    if (!d) {
      if (p < lo || p > hi) return false;
      continue;
    }
    const [m, n] = [(lo - p) / d, (hi - p) / d];
    [t0, t1] = [Math.max(t0, Math.min(m, n)), Math.min(t1, Math.max(m, n))];
  }
  return t1 > t0;
}

/** 단위가 없는 도면: 평면 하나의 긴 변이 15 m에 가장 가까운 단위 */
export function guessUnit(ink: Ink, metric: boolean): number {
  const b = ink.strokes.reduce((m, s) => [Math.min(m[0]!, s.a.x, s.b.x), Math.min(m[1]!, s.a.y, s.b.y), Math.max(m[2]!, s.a.x, s.b.x), Math.max(m[3]!, s.a.y, s.b.y)], [Infinity, Infinity, -Infinity, -Infinity]);
  return unitBySize(Math.max(b[2]! - b[0]!, b[3]! - b[1]!, 1e-9), 15_000, metric);
}

/** 이름이 벽 말고 다른 것도 말하는 도면층: 벽의 마감 · 무늬 · 글 · 치수 */
const OTHER = /FIN|마감|몰탈|미장|석고|단열|INSUL|PATT|HATCH|HTCH|해치|무늬|TEXT|문자|글자|ANNO|DIM|치수|仕上|饰面/;
/** 그 도면층들의 선의 길이. 긴 것이 앞이다 */
export function layersOf(ink: Ink): LayerPick[] {
  const by = new Map<string, number>();
  for (const s of ink.strokes) by.set(s.layer, (by.get(s.layer) ?? 0) + dist(s.a, s.b) * ink.mm);
  for (const f of ink.fills) if (!by.has(f.layer)) by.set(f.layer, 0);
  for (const b of ink.bends) if (!by.has(b.layer)) by.set(b.layer, 0);
  return [...by].map(([key, long]) => ({ key, long, wall: false })).sort((p, q) => q.long - p.long);
}
/** 벽의 도면층을 이름으로, 말하는 이름이 없으면 나란한 두 줄이 가장 많은 도면층으로 */
export function guessWalls(layers: readonly LayerPick[], ink: Ink): Set<string> {
  const plain = layers.filter((l) => !OTHER.test(l.key.normalize('NFKC').toUpperCase()));
  const named = plain.filter((l) => isWallName(l.key) && !saysOf(l.key));
  if (named.length) return new Set(named.map((l) => l.key));
  const pairs = new Map<string, number>();
  for (const l of plain) {
    if (isAxisName(l.key) || saysOf(l.key)) continue;
    const own = ink.strokes.filter((s) => s.layer === l.key && dist(s.a, s.b) * ink.mm > 600 && !s.dashed);
    pairs.set(l.key, facing(own, ink.mm));
  }
  const best = [...pairs].sort((p, q) => q[1] - p[1])[0];
  return new Set(best && best[1] > 0 ? [best[0]] : []);
}
/** 50 ~ 500 mm 떨어져 나란한 짝이 있는 선들의 길이 */
function facing(list: readonly Ink['strokes'][number][], mm: number): number {
  const rows = new Map<number, { v: number; u0: number; u1: number; l: number }[]>();
  for (const s of list) {
    const a = ((Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x) % Math.PI) + Math.PI) % Math.PI;
    const k = Math.round(a / 0.01) % 314;
    const [c, n] = [Math.cos(k * 0.01), Math.sin(k * 0.01)];
    const [p, q] = [s.a.x * c + s.a.y * n, s.b.x * c + s.b.y * n];
    rows.set(k, [...(rows.get(k) ?? []), { v: (s.a.y * c - s.a.x * n) * mm, u0: Math.min(p, q) * mm, u1: Math.max(p, q) * mm, l: Math.abs(p - q) * mm }]);
  }
  let sum = 0;
  for (const row of rows.values()) {
    row.sort((p, q) => p.v - q.v);
    row.forEach((r, i) => {
      for (let k = i + 1; k < row.length && row[k]!.v - r.v <= 500; k++) if (row[k]!.v - r.v >= 50 && Math.min(row[k]!.u1, r.u1) - Math.max(row[k]!.u0, r.u0) > 0.5 * Math.min(r.l, row[k]!.l)) return void (sum += r.l + row[k]!.l);
    });
  }
  return sum;
}

/** 앞에 넣은 치수가 있는 평면들의 네모 */
export function markedRects(st: DocState, space: string = st.space): Rect[] {
  const out = new Map<string, Rect>();
  for (const d of st.doc.blocks.get(tableKey(space))?.entities ?? []) {
    const m = d.type === 'DIMENSION' && isPlanMark(d) ? readPlanMark(st.doc, d) : null;
    if (m) out.set(m.rect.join(), m.rect);
  }
  return [...out.values()];
}
/** 넣은 뒤 벽과 맞지 않게 된 평면 치수의 수(804차). 모형의 것만. 이 브라우저가 그 파일의 고르기를 모르면 0: 벽의 가운데로 잰 것을 바깥 면으로 보고 다르다고 할 수 있다 */
export function latePlanDims(app: App, st: DocState): number {
  if (fileGet(KEY, st) === undefined) return 0;
  return markedRects(st, MODEL_SPACE).reduce((n, rect) => {
    const plan = new PlanDims(app, st, rect, MODEL_SPACE);
    return n + (plan.load() ? plan.view!.stale.length + plan.view!.retext.length : 0);
  }, 0);
}
export { ROWS, SIDES };
export type { Doubt, RowKey, Side };
