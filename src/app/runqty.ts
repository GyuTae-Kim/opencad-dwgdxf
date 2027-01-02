/**
 * 배관 · 배선 수량(RUNQTY — 804차)의 차례: 셀 도면층을 고르고, 선을 따라가 계통과 굵기마다의 길이 · 이음쇠 · 기호의 수를 구역마다 모으고, 표와 파일로 낸다. 셈은 edit/runs, 판은 runqty-ui.ts.
 * 도면층마다의 물량표(LAYERQTY — 783차)는 그린 선의 길이를 그대로 더하고, 여러 도면 수량(QTYSET — 794차)은 여러 파일의 블록과 도면층을 센다. 여기서는 이어진 선을 길로 읽는다: 굵기가 갈래마다
 * 다르고, 겹치거나 두 줄로 그리거나 건너뛴 자리가 있어도 길은 하나다. AutoCAD에 같은 명령이 없어 모두 정한 것이다
 *  - 모형의 보이는 것만 본다. 범례 안의 것은 뺀다. 도면은 표를 넣을 때만 바뀐다
 *  - 계통은 도면층이다. 한 도면층에 색이나 선종류를 달리해 그렸으면 그것으로도 나눈다(805차)
 *  - 짐작한 굵기의 길이와, 굵기를 모르는 길이를 따로 적는다. 세지 않은 도면층도 말한다
 *  - 고르기는 파일마다 이 브라우저에 간직한다
 */
import type { Entity, Vec2 } from '../core/model';
import { MODEL_SPACE, tableKey } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { layerColorText } from '../edit/layercmd';
import { lwVertices } from '../core/lwpoly';
import type { ExtractResult } from '../edit/extract';
import { legendsIn } from '../edit/legend';
import type { Ink } from '../edit/plandim/axes';
import { fixed } from '../edit/points/frame';
import { type Alike, type Shape, findAlike } from '../edit/runs/alike';
import { type Edge, type Fit, type FitKind, type RunOpt, type RunRead, readRuns, sizedLayers } from '../edit/runs/net';
import { isRebarOwn } from '../edit/rebar/mark';
import { kindOf } from '../edit/sewer/mark';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { type LateThing, lateLists } from './drawnlate';
import { sheetWord } from './drawntext';
import type { Rect } from './endless';
import { fileGet, filePut } from './filekeep';
import { uiText } from './i18n-text';
import { nameOrder } from './nameorder';
import { type Found, gather } from './pointgather';
import { inkOf } from './planink';
import { textsIn } from './roomtext';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';

const KEY = 'opencad.runqty.v1';
/** 기호가 이만큼(mm) 안의 선에 놓였으면 그 길의 것이다 */
const ON = 300;
/** 색의 열쇠(색 번호나 r,g,b)를 화면의 글로 */
const toneText = (x: string): string => ((l) => layerColorText(l.length > 1 ? { aci: 7, rgb: (l[0]! << 16) | (l[1]! << 8) | l[2]! } : { aci: l[0]! }, uiText))(x.split(',').map(Number));
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];
/** 관로 종단도(812차)가 넣은 맨홀 · 번호 · 화살표 · 종단도는 관이 아니다. 관로의 선과 곁의 굵기는 읽는다 */
const drawnSewer = (e: Entity): boolean => !!e.xdata && ((k) => !!k && k !== 'way' && k !== 'pipe')(kindOf(e));

export interface Zone {
  name: string;
  rect: Rect;
}
/** 고른 꼴과 같은 기호들 */
export interface Drawn {
  name: string;
  /** 고른 객체들의 핸들 */
  from: string[];
}
export const BYS = ['layer', 'color', 'ltype', 'both'] as const;
export type By = (typeof BYS)[number];
export interface RunCfg {
  /** 셀 도면층. null이면 굵기의 글이 붙은 것 */
  layers: string[] | null;
  gap: number;
  fold: RunOpt['fold'];
  /** 셀 도면층에 그린 지시선(806차) */
  leads: NonNullable<RunOpt['leads']>;
  /** 도면층 안에서 색 · 선종류로도 나누는지(805차) */
  by: By;
  /** 관과 전선에 더할 할증(%) */
  waste: number;
  fits: boolean;
  /** 세지 않을 블록들 */
  off: string[];
  /** 오르내리는 기호의 높이(m), 블록이나 고른 꼴의 이름마다 */
  rise: Record<string, number>;
  zones: Zone[];
  drawn: Drawn[];
  /** 단위가 없는 도면의 단위 하나(mm). 0이면 모른다 */
  mm: number;
  /** 견줄 앞의 값: 줄의 열쇠 → 수량 */
  was: Record<string, number> | null;
}

export type RowKind = 'run' | 'wire' | 'rise' | 'fit' | 'symbol';
export interface RunRow {
  key: string;
  kind: RowKind;
  /** 구역의 이름. 나누지 않았으면 빈 글 */
  zone: string;
  /** 계통의 이름: 도면층과, 글에 붙은 이름 */
  sys: string;
  /** 이음쇠의 갈래와 각 · 갈래의 수, 기호의 이름 */
  fit?: { kind: FitKind; n: number };
  name: string;
  size: string;
  /** m 또는 개 */
  sum: number;
  /** 그 가운데 굵기를 짐작한 것 */
  guess: number;
  /** 그 가운데 두 줄로 그린 관 하나를 두 번 센 것일 수 있는 것(805차) */
  twin: number;
  /** 도면에서 빛날 선과 자리 */
  lines: { pts: readonly Vec2[] }[];
  spots: Vec2[];
  on: ReadonlySet<string>;
  /** 줄이 온 자리마다의 양: 구역마다 나눌 때 쓴다(832차) */
  bits?: { pts?: readonly Vec2[]; at?: Vec2; v: number }[];
}
export interface Mark {
  name: string;
  drawn: boolean;
  at: Vec2;
  on: string[];
}

const longOf = (pts: readonly Vec2[]): number => pts.reduce((n, p, i) => (i ? n + Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y) : 0), 0);
const ORDER: RowKind[] = ['run', 'rise', 'wire', 'fit', 'symbol'];
/** 줄의 차례: 갈래 · 계통 · 항목 · 규격 */
export const byKind = (names: (a: string, b: string) => number) => (a: Pick<RunRow, 'kind' | 'sys' | 'fit' | 'name' | 'size'>, b: Pick<RunRow, 'kind' | 'sys' | 'fit' | 'name' | 'size'>): number =>
  ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || names(a.sys, b.sys) || names(a.fit?.kind ?? '', b.fit?.kind ?? '') || (a.fit?.n ?? 0) - (b.fit?.n ?? 0) || names(a.name, b.name) || names(a.size, b.size);

const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const plus = (v: unknown, or: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : or);
const nums = (v: unknown): Record<string, number> => Object.fromEntries(Object.entries(obj(v)).filter((x): x is [string, number] => typeof x[1] === 'number' && Number.isFinite(x[1])));

export class RunQty {
  cfg: RunCfg;
  /** 이 도면에서 고른 것이 있었는지 */
  readonly own: boolean;
  /** 도면 단위 하나의 mm. 모르면 null */
  mm: number | null = null;
  read: RunRead | null = null;
  rows: RunRow[] = [];
  /** 놓인 기호들: 블록과, 고른 꼴과 같은 것 */
  marks: Mark[] = [];
  /** 도면층마다의 선의 길이(m). 긴 것부터 */
  layers: { key: string; long: number; on: boolean }[] = [];
  /** 굵기가 적힌 선이 있는데 세지 않는 도면층(810차): 모르고 지나치면 계통이 통째로 빠진다 */
  missed: string[] = [];
  /** 셀 도면층 안의 색과 선종류의 수: 나눌 것이 있는지 말한다 */
  looks = { color: 0, ltype: 0 };
  /** 범례로 보고 뺀 것이 있는지 */
  legends = 0;
  private ink: Ink | null = null;
  private legend: (h: string) => boolean = () => false;
  private gen = -1;
  private table: string | null = null;

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const kept = fileGet(KEY, st);
    const v = obj(kept);
    this.own = !!kept;
    this.cfg = {
      layers: Array.isArray(v.layers) ? strings(v.layers) : null,
      gap: plus(v.gap, 600),
      fold: v.fold === 'all' || v.fold === 'bare' || v.fold === 'no' ? v.fold : 'auto',
      leads: v.leads === 'all' || v.leads === 'no' ? v.leads : 'auto',
      by: BYS.find((x) => x === v.by) ?? 'layer',
      waste: plus(v.waste, 0),
      fits: v.fits !== false,
      off: strings(v.off),
      rise: nums(v.rise),
      zones: (Array.isArray(v.zones) ? v.zones : []).flatMap((z): Zone[] => ((o) => (typeof o.name === 'string' && Array.isArray(o.rect) && o.rect.length === 4 && o.rect.every(Number.isFinite) ? [{ name: o.name, rect: o.rect as unknown as Rect }] : []))(obj(z))),
      drawn: (Array.isArray(v.drawn) ? v.drawn : []).flatMap((d): Drawn[] => ((o) => (typeof o.name === 'string' ? [{ name: o.name, from: strings(o.from) }] : []))(obj(d))),
      mm: plus(v.mm, 0),
      was: v.was ? nums(v.was) : null,
    };
  }

  /** 이 도면에서 고른 것이 없으면 다른 도면의 고르기를 따른다(806차). 이 브라우저에 간직하지 않는다. 그 이름의 도면층이 하나도 없으면 짐작한다 */
  follow(cfg: Partial<RunCfg>): void {
    if (this.own) return;
    const layers = cfg.layers?.filter((k) => this.st.doc.layers.has(k)) ?? [];
    Object.assign(this.cfg, cfg, { layers: layers.length ? layers : null });
  }

  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  /** 셀 것을 바꾸지 않고 도면을 고쳤다 */
  settle(): void {
    this.gen = this.st.gen;
  }
  layerName = (key: string): string => this.st.layers.get(key)?.name ?? this.st.doc.layers.get(key)?.name ?? key;
  /** 계통의 이름: 도면층과, 나누었으면 색과 선종류 */
  sysName(sys: string): string {
    const [layer, ...look] = sys.split('\n') as [string, ...string[]];
    const { doc } = this.st;
    return [this.layerName(layer), ...look.map((x) => (/^\d+(?:,\d+,\d+)?$/.test(x) ? toneText(x) : x === 'CONTINUOUS' ? 'Continuous' : (doc.linetypes.get(x)?.name ?? x)))].join(' · ');
  }
  /** 그 선의 계통. 셀 도면층의 것이 아니면 null */
  private sysOf(on: ReadonlySet<string>): (x: { layer: string; look?: string }) => string | null {
    const { by } = this.cfg;
    return ({ layer, look }) => {
      if (!on.has(layer)) return null;
      const [c, t] = (look ?? '7\nCONTINUOUS').split('\n');
      return [layer, ...(by === 'color' || by === 'both' ? [c] : []), ...(by === 'ltype' || by === 'both' ? [t] : [])].join('\n');
    };
  }

  /** 도면을 읽고 센다. 모형의 그림이 없으면 거짓 */
  load(): boolean {
    const { app, st } = this;
    const { doc } = st;
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker) return false;
    this.gen = st.gen;
    this.mm = INSUNITS_NAMES[unitSettings(doc).insunits]?.mm ?? (this.cfg.mm || null);
    const tops = doc.blocks.get(MODEL_SPACE)?.entities ?? [];
    const legend = legendsIn(doc, tops, true);
    const out = new Set(tops.filter((e) => legend.has(e)).map((e) => e.handle));
    this.legends = out.size;
    this.legend = (h) => out.has(h);
    this.ink = inkOf(doc, picker, EVERY, this.mm ?? 1, (e) => out.has(e.handle) || e.type === 'ACAD_TABLE' || drawnSewer(e) || isRebarOwn(e), true);
    this.placed = gather(st, picker, tops, { kinds: new Set(['block'] as const), inner: true }, (e) => out.has(e.handle));
    this.shapes = null;
    return this.count();
  }
  /** 마지막에 선을 읽은 법 */
  private how: { ink: Ink; key: string } | null = null;
  private placed: Found[] = [];
  private shapes: Shape[] | null = null;

  set(to: Partial<RunCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    if ('mm' in to) this.load();
    else this.count();
  }

  private count(): boolean {
    const { ink, cfg } = this;
    if (!ink) return false;
    const long = new Map<string, number>();
    for (const s of ink.strokes) long.set(s.layer, (long.get(s.layer) ?? 0) + (Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) * ink.mm) / 1000);
    const sized = sizedLayers(ink);
    const said = cfg.layers ? new Set(cfg.layers) : sized.on;
    this.missed = [...sized.on, ...sized.doubt].filter((l) => !said.has(l));
    this.layers = [...long].map(([key, l]) => ({ key, long: l, on: said.has(key) })).sort((a, b) => b.long - a.long);
    // 할증이나 기호만 바꿨으면 선을 다시 읽지 않는다
    const seen = [new Map<string, Set<string>>(), new Map<string, Set<string>>()];
    for (const s of [...ink.strokes, ...ink.bends]) if (said.has(s.layer) && s.look) s.look.split('\n').forEach((v, i) => ((m) => (m ? void m.add(v) : void seen[i]!.set(s.layer, new Set([v]))))(seen[i]!.get(s.layer)));
    const [color, ltype] = seen.map((m) => [...m.values()].reduce((n, x) => Math.max(n, x.size), 0));
    this.looks = { color: color!, ltype: ltype! };
    const key = JSON.stringify([[...said].sort(), cfg.gap, cfg.fold, cfg.leads, cfg.by]);
    if (this.how?.ink !== ink || this.how.key !== key) this.read = readRuns(ink, this.sysOf(said), { gap: cfg.gap, fold: cfg.fold, leads: cfg.leads });
    this.how = { ink, key };
    this.marks = [
      ...this.placed.map((f): Mark => ({ name: f.block, drawn: false, at: { x: f.x, y: f.y }, on: [f.src.split(/[/#]/)[0]!] })),
      ...cfg.drawn.flatMap((d) => this.alike(d.from).map((a): Mark => ({ name: d.name, drawn: true, at: a.at, on: a.on }))),
      // 외부 참조의 자리는 기호가 아니다
    ].filter((m) => !m.name.startsWith('*') && (m.drawn || !((this.st.doc.blocks.get(tableKey(m.name))?.flags ?? 0) & 12)));
    this.sum();
    return true;
  }

  /** 고른 객체들과 같은 꼴. 범례 안의 것은 뺀다 */
  alike(handles: readonly string[]): Alike[] {
    this.shapes ??= this.shapesOf();
    return findAlike(this.shapes, new Set(handles)).filter((a) => !a.on.some((h) => this.legend(h)));
  }
  /** 맨 위의 동그라미 · 호 · 선 · 폴리선 · 글 */
  private shapesOf(): Shape[] {
    const { st, app } = this;
    const picker = app.pickerFor(st, MODEL_SPACE)!;
    const out: Shape[] = [];
    const arc = (on: string, c: Vec2, r: number, a0: number, a1: number): void => void out.push({ on, k: 'a', c, r, p: { x: c.x + r * Math.cos(a0), y: c.y + r * Math.sin(a0) }, q: { x: c.x + r * Math.cos(a1), y: c.y + r * Math.sin(a1) } });
    for (const h of picker.touching([EVERY])) {
      const e = picker.entity(h);
      if (e?.type === 'CIRCLE') out.push({ on: h, k: 'c', c: { x: e.center.x, y: e.center.y }, r: e.radius });
      else if (e?.type === 'ARC') arc(h, { x: e.center.x, y: e.center.y }, e.radius, e.startAngle, e.endAngle);
      else if (e?.type === 'LINE') out.push({ on: h, k: 'l', p: { x: e.start.x, y: e.start.y }, q: { x: e.end.x, y: e.end.y } });
      else if (e?.type === 'LWPOLYLINE') {
        const v = lwVertices(e);
        for (let i = 0; i < v.length - (e.closed ? 0 : 1); i++) {
          const [a, b] = [v[i]!, v[(i + 1) % v.length]!];
          if (!a.bulge) {
            out.push({ on: h, k: 'l', p: { x: a.x, y: a.y }, q: { x: b.x, y: b.y } });
            continue;
          }
          const [d, t] = [Math.hypot(b.x - a.x, b.y - a.y), (1 - a.bulge * a.bulge) / (4 * a.bulge)];
          const c = { x: (a.x + b.x) / 2 - (b.y - a.y) * t, y: (a.y + b.y) / 2 + (b.x - a.x) * t };
          out.push({ on: h, k: 'a', c, r: (d * (1 + a.bulge * a.bulge)) / (4 * Math.abs(a.bulge)), p: { x: a.x, y: a.y }, q: { x: b.x, y: b.y } });
        }
      }
    }
    for (const t of textsIn(st.doc, picker, { minX: EVERY[0], minY: EVERY[1], maxX: EVERY[2], maxY: EVERY[3] })) if (st.doc.entityIndex.get(t.top)?.type !== 'INSERT') out.push({ on: t.top, k: 't', c: { x: t.c.x, y: t.c.y }, text: t.lines.join('\n').trim(), h: t.h });
    return out;
  }

  // --- 모으기 -------------------------------------------------------------------------

  /** 구역마다 계통 · 굵기의 줄로. 구역의 금에 걸친 선은 안에 든 만큼만 */
  private sum(): void {
    const { read, cfg, ink } = this;
    if (!read || !ink) return;
    const rows = new Map<string, RunRow>();
    const row = (kind: RowKind, zone: string, sys: string, name: string, size: string, fit?: RunRow['fit']): RunRow => {
      const key = [kind, zone, sys, name, size, fit ? `${fit.kind}${fit.n}` : ''].join('\n');
      let r = rows.get(key);
      if (!r) rows.set(key, (r = { key, kind, zone, sys, name, size, sum: 0, guess: 0, twin: 0, lines: [], spots: [], on: new Set(), bits: [], ...(fit ? { fit } : {}) }));
      return r;
    };
    const mark = (r: RunRow, on: Iterable<string>): void => {
      for (const h of on) (r.on as Set<string>).add(h);
    };
    const zones: (Zone | null)[] = cfg.zones.length ? cfg.zones : [null];
    const sysOf = (key: string, name: string): string => [this.sysName(key), name].filter(Boolean).join(' · ');
    const held = (z: Zone | null, p: Vec2): boolean => !z || (p.x >= z.rect[0] && p.x < z.rect[2] && p.y >= z.rect[1] && p.y < z.rect[3]);
    for (const z of zones) {
      const zone = z?.name ?? '';
      for (const e of read.edges) {
        const part = z ? inside(e, z.rect) : { len: e.len, lines: [e.pts] };
        if (!(part.len > 0)) continue;
        const sys = sysOf(e.sys, e.size?.name ?? '');
        const add = (r: RunRow, m: number): void => {
          r.sum += m;
          if (e.how === 'guess') r.guess += m;
          for (const pts of part.lines) {
            r.lines.push({ pts });
            r.bits!.push({ pts, v: (m * longOf(pts)) / (part.lines.reduce((n, l) => n + longOf(l), 0) || 1) });
          }
          mark(r, e.on);
        };
        add(row('run', zone, sys, '', e.size?.key ?? ''), part.len / 1000);
        if (e.size && e.size.wires > 1) add(row('wire', zone, sys, '', e.size.key), (part.len / 1000) * e.size.wires);
      }
      for (const t of read.twins) {
        const part = z ? inside(t, z.rect).len : t.len;
        if (part > 0) row('run', zone, sysOf(t.sys, ''), '', '').twin += part / 1000;
      }
      if (cfg.fits)
        for (const f of read.fits) {
          if (!held(z, f.at)) continue;
          const r = row('fit', zone, sysOf(f.sys, f.name), '', fitSize(f), { kind: f.kind, n: f.n });
          r.sum++;
          if (!f.sure) r.guess++;
          r.bits!.push({ at: f.at, v: 1 });
          r.spots.push(f.at);
          mark(r, f.on);
        }
      for (const m of this.marks) {
        if (cfg.off.includes(m.name) || !held(z, m.at)) continue;
        const r = row('symbol', zone, '', m.name, '');
        r.sum++;
        r.bits!.push({ at: m.at, v: 1 });
        r.spots.push(m.at);
        mark(r, m.on);
        const tall = cfg.rise[m.name] ?? 0;
        if (!(tall > 0)) continue;
        const e = this.edgeAt(m.at);
        const up = row('rise', zone, e ? sysOf(e.sys, e.size?.name ?? '') : '', '', e?.size?.key ?? '');
        up.sum += tall;
        if (e?.how === 'guess') up.guess += tall;
        up.bits!.push({ at: m.at, v: tall });
        up.spots.push(m.at);
        mark(up, m.on);
        if (e?.size && e.size.wires > 1) {
          const w = row('wire', zone, sysOf(e.sys, e.size.name), '', e.size.key);
          w.sum += tall * e.size.wires;
          w.bits!.push({ at: m.at, v: tall * e.size.wires });
          if (e.how === 'guess') w.guess += tall * e.size.wires;
        }
      }
    }
    const rest = byKind(nameOrder);
    const at = new Map(cfg.zones.map((x, i) => [x.name, i]));
    this.rows = [...rows.values()].sort((a, b) => (at.get(a.zone) ?? 0) - (at.get(b.zone) ?? 0) || rest(a, b));
  }
  /** 그 자리에 가장 가까운 선. 멀면 없다 */
  private edgeAt(p: Vec2): Edge | null {
    let best: { e: Edge; d: number } | null = null;
    for (const e of this.read?.edges ?? [])
      e.pts.slice(1).forEach((q, i) => {
        const a = e.pts[i]!;
        const [dx, dy] = [q.x - a.x, q.y - a.y];
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        const d = Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
        // 굵기를 아는 것을 먼저
        const s = d + (e.size ? 0 : 1e-6 * Math.max(1, d));
        if (d * this.ink!.mm <= ON && (!best || s < best.d)) best = { e, d: s };
      });
    return (best as { e: Edge } | null)?.e ?? null;
  }
  /** 기호의 이름마다의 수: 고르는 칸에 쓴다 */
  names(): { name: string; n: number; drawn: boolean }[] {
    const by = new Map<string, { name: string; n: number; drawn: boolean }>();
    for (const d of this.cfg.drawn) by.set(d.name, { name: d.name, n: 0, drawn: true });
    for (const m of this.marks) ((r) => (r ? void r.n++ : void by.set(m.name, { name: m.name, n: 1, drawn: m.drawn })))(by.get(m.name));
    return [...by.values()].sort((a, b) => nameOrder(a.name, b.name));
  }
  /** 할증을 더한 값: 관과 전선에만 */
  withWaste = (r: RunRow): number => (r.kind === 'fit' || r.kind === 'symbol' ? r.sum : r.sum * (1 + this.cfg.waste / 100));

  // --- 앞의 값 ------------------------------------------------------------------------

  /** 지금 값을 견줄 값으로 간직한다. 있으면 지운다 */
  keep(): void {
    this.set({ was: this.cfg.was ? null : Object.fromEntries(this.rows.map((r) => [r.key, r.sum])) });
  }
  /** 앞의 값과 달라진 만큼. 같으면 0 */
  change(r: RunRow): number {
    const d = this.cfg.was ? r.sum - (this.cfg.was[r.key] ?? 0) : 0;
    return Math.abs(d) < 0.005 ? 0 : d;
  }
  /** 앞에는 있었으나 지금은 없는 줄들 */
  lost(): { key: string; was: number }[] {
    const now = new Set(this.rows.map((r) => r.key));
    return Object.entries(this.cfg.was ?? {}).flatMap(([key, was]) => (now.has(key) || was < 0.005 ? [] : [{ key, was }]));
  }

  // --- 표와 파일 ----------------------------------------------------------------------

  /** 줄들을 글로: 첫 줄이 머리글 */
  sheet(word: (ko: string) => string): string[][] {
    const { cfg } = this;
    const zones = cfg.zones.length > 0;
    const long = (r: RunRow): boolean => r.kind !== 'fit' && r.kind !== 'symbol';
    const n = (r: RunRow, v: number): string => (long(r) ? fixed(v, 2) : String(v));
    const guess = this.rows.some((r) => r.guess > 0);
    const twin = this.rows.some((r) => r.twin > 0.005);
    const waste = cfg.waste > 0;
    const cols = [...(zones ? [word('구역')] : []), word('계통'), word('항목'), word('규격'), word('단위'), word('수량'), ...(guess ? [word('굵기를 짐작한 것')] : []), ...(twin ? [word('두 배로 셌을 수 있는 것')] : []), ...(waste ? [`${word('할증 뒤')} (${cfg.waste}%)`] : []), ...(cfg.was ? [word('앞의 값과의 차')] : [])];
    return [
      cols,
      ...this.rows.map((r) => [...(zones ? [r.zone] : []), r.sys, itemOf(r, word), r.size || (r.kind === 'fit' || r.kind === 'symbol' ? '' : word('굵기 모름')), long(r) ? 'm' : word('개'), n(r, r.sum), ...(guess ? [r.guess ? n(r, r.guess) : ''] : []), ...(twin ? [r.twin > 0.005 ? n(r, r.twin) : ''] : []), ...(waste ? [n(r, this.withWaste(r))] : []), ...(cfg.was ? [((d) => (d ? (d > 0 ? '+' : '') + n(r, d) : ''))(this.change(r))] : [])]),
    ];
  }
  csv(word: (ko: string) => string): ExtractResult {
    const [columns, ...rows] = this.sheet(word) as [string[], ...string[][]];
    return { columns, rows };
  }
  private words = (): Promise<(ko: string) => string> => sheetWord(this.app, (w) => void (TABLE_WORDS.forEach(w), this.sheet(w)));
  private texts(word: (ko: string) => string): string[][] {
    const s = this.sheet(word);
    return [s[0]!.map((_, i) => (i ? '' : word('배관 · 배선 수량'))), ...s];
  }
  /** 자리를 물어 표를 넣는다 */
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (this.mm ? 250 / this.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'RUNQTY', h, async (picked) => {
      if (picked && this.late) this.load();
      return app.active === st && !ctx.signal?.aborted && this.rows.length ? this.texts(word) : null;
    });
    // 표를 넣은 것은 셀 것을 바꾸지 않는다
    if (handle) [this.table, this.gen] = [handle, st.gen];
    return !!handle;
  }
  /** 넣은 표가 지금과 다른지. 이 창에서 넣은 것만 안다 */
  async tableLate(): Promise<boolean> {
    const t = placedTable(this.st.doc, this.table ?? undefined);
    if (!t) return false;
    const word = await this.words();
    return tableDiffers(this.st.doc, t, () => this.texts(word));
  }
  async refit(ctx: CommandContext): Promise<boolean> {
    const { app, st } = this;
    const word = await this.words();
    const t = placedTable(st.doc, this.table ?? undefined);
    const ops = t && app.active === st ? refitOps(app, st, t, this.texts(word)) : [];
    if (ops.length) st.session.commit({ label: 'RUNQTY', ops, group: ctx.group });
    this.gen = st.gen;
    return ops.length > 0;
  }
}

const TABLE_WORDS = ['배관 · 배선 수량', '구역', '계통', '항목', '규격', '단위', '수량', '굵기를 짐작한 것', '두 배로 셌을 수 있는 것', '할증 뒤', '앞의 값과의 차', '굵기 모름', '개', '관 · 선로', '수직', '전선', '엘보', '티', '와이', '크로스', '여러 갈래', '줄임'];
const FITS: Record<FitKind, string> = { elbow: '엘보', tee: '티', wye: '와이', cross: '크로스', many: '여러 갈래', reducer: '줄임' };
/** 줄의 항목을 글로 */
export function itemOf(r: Pick<RunRow, 'kind' | 'fit' | 'name'>, word: (ko: string) => string): string {
  if (r.fit) return word(FITS[r.fit.kind]) + (r.fit.kind === 'elbow' ? ` ${r.fit.n}\u00b0` : r.fit.kind === 'many' ? ` ${r.fit.n}` : '');
  return r.kind === 'symbol' ? r.name : word(r.kind === 'run' ? '관 · 선로' : r.kind === 'rise' ? '수직' : '전선');
}
/** 이음쇠의 굵기: 모두 같으면 하나로, 다르면 곧은 쪽부터 */
function fitSize({ sizes, kind }: Fit): string {
  if (sizes.every((s) => s === sizes[0])) return sizes[0]!;
  // 줄임은 큰 쪽을 앞에
  const big = (s: string): number => Number(/\d+(?:\.\d+)?/.exec(s)?.[0] ?? 0);
  const l = kind === 'reducer' || kind === 'tee' || kind === 'cross' ? [...sizes.slice(0, 2).sort((a, b) => big(b) - big(a)), ...sizes.slice(2).sort((a, b) => big(b) - big(a))] : [...sizes].sort((a, b) => big(b) - big(a));
  return l.map((s) => s || '?').join(' \u00d7 ');
}
/** 네모 안에 든 길이(mm)와 토막들 */
function inside(e: Pick<Edge, 'pts' | 'len'>, [x0, y0, x1, y1]: Rect): { len: number; lines: Vec2[][] } {
  let all = 0;
  let own = 0;
  const lines: Vec2[][] = [];
  e.pts.slice(1).forEach((b, i) => {
    const a = e.pts[i]!;
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const l = Math.hypot(dx, dy);
    all += l;
    let [t0, t1] = [0, 1];
    for (const [p, d, lo, hi] of [[a.x, dx, x0, x1], [a.y, dy, y0, y1]] as const) {
      if (!d) {
        if (p < lo || p >= hi) t1 = -1;
        continue;
      }
      const [m, n] = [(lo - p) / d, (hi - p) / d];
      [t0, t1] = [Math.max(t0, Math.min(m, n)), Math.min(t1, Math.max(m, n))];
    }
    if (t1 <= t0) return;
    own += l * (t1 - t0);
    lines.push([t0, t1].map((t) => ({ x: a.x + dx * t, y: a.y + dy * t })));
  });
  return { len: all ? (e.len * own) / all : 0, lines };
}

const sets = new WeakMap<DocState, RunQty>();
/** 이 도면에서 배관이나 배선을 센 적이 있는지(818차 — bill.ts) */
export const knownRuns = (st: DocState): boolean => sets.has(st) || fileGet(KEY, st) !== undefined;
export function runsOf(app: App, st: DocState): RunQty {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new RunQty(app, st)));
  if (s.late) s.load();
  return s;
}
lateLists.add(async (app, st): Promise<LateThing[]> => {
  const s = sets.get(st);
  if (!s) return [];
  await app.ensureScene(st, MODEL_SPACE);
  if (s.late) s.load();
  return (await s.tableLate()) ? [{ text: uiText('도면과 다른 배관 · 배선 수량표'), fix: (ctx) => s.refit(ctx) }] : [];
});
