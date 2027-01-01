/**
 * 블록이 아닌 기호 세기(SYMBOLCOUNT — 808차)의 차례: 기호 하나를 두르면 같은 모양을 모형에서 모두 찾아 방 · 도면층마다 세고, 비슷하지만 다른 것은 까닭과 함께 따로 보인다. 찾는 셈은
 * edit/symbol, 판은 symbolcount-ui.ts, 여러 도면은 symbolset.ts, 블록으로 바꾸기는 symbolblock.ts.
 * COUNT와 데이터 추출은 블록만, 도면층 물량표는 선의 길이를, SELECTSIMILAR는 종류와 특성이 같은 객체 하나하나를 고른다: 풀린 기호는 세지 못한다. 배관 · 배선 수량(RUNQTY)의 「같은 기호 세기」는
 * 이어진 선에 놓인 것을 길이와 함께 세는 데 쓰고, 꼭 같은 객체만 찾는다.
 * AutoCAD의 BSEARCH는 같은 모양을 찾아 블록으로 바꾸는 명령이고, 도움말에는 세거나 나누는 말도, 무엇을 같다고 보는지도 없다. 규칙은 모두 정한 것이다
 *  - 보이는 것만 본다. 범례 안의 것은 보기라 세지 않는다. 블록과 이은 외부 참조 안의 것은 센다
 *  - 기호는 모양과 이름으로 이 브라우저에 간직해 다른 도면에서도 찾는다. 크기는 mm로 적어 도면의 단위가 달라도 같다
 *  - 비슷한 것을 세기로 하거나 찾은 것을 빼면 그 자리로 기억한다. 도면은 표를 넣거나 블록으로 바꿀 때만 바뀐다
 *  - 방: 두른 구역, 없으면 이 창에서 연 방 면적표의 방, 그것도 없으면 벽을 읽어 짐작한 방(planrooms.ts — 809차)
 *  - 잘게 나눈 폴리선으로 그린 동그라미와 호는 동그라미와 호다(edit/symbol/chords.ts — 809차)
 */
import type { CadDocument, Vec2 } from '../core/model';
import { MODEL_SPACE } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import type { ExtractResult } from '../edit/extract';
import { legendsIn } from '../edit/legend';
import { isLayoutBlock } from '../edit/session';
import type { Ink } from '../edit/plandim/axes';
import { type FindOpt, FIRST_FIND, type Finder, type Hit, type Symbol, WHYS, type Why, finderIn, finderOf, findSymbols, placer, symbolOf } from '../edit/symbol/find';
import { chordRuns } from '../edit/symbol/chords';
import { type Mark, TAU, far, middleOf, topsOf, turn } from '../edit/symbol/ink';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { type LateThing, lateLists } from './drawnlate';
import { sheetWord } from './drawntext';
import type { Rect } from './endless';
import { fileGet, filePut } from './filekeep';
import { uiText } from './i18n-text';
import { inkOf } from './planink';
import type { PlanRoomAt } from './planrooms';
import { prefJson, prefSet } from './prefstore';
import { openedRooms } from './roomcmd';
import { newUid, sliced } from './roomkeep';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';

const [KEY, SHELF] = ['opencad.symbolcount.v1', 'opencad.symbols.v1'];
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];

/** 간직한 기호 하나. 모양은 가운데가 원점이고, mm가 참이면 mm로, 아니면 그린 도면의 단위로 */
export interface Kept {
  id: string;
  name: string;
  mm: boolean;
  marks: Mark[];
  opt: FindOpt;
}
export interface Zone {
  name: string;
  rect: Rect;
}
interface Own {
  /** 이 도면에서 세는 기호들 */
  use: string[];
  /** 비슷하지만 세기로 한 것과, 찾았지만 빼기로 한 것의 자리 */
  yes: Record<string, [number, number][]>;
  no: Record<string, [number, number][]>;
  zones: Zone[];
  room: boolean;
  layer: boolean;
  /** 단위가 없는 도면의 단위 하나(mm). 0이면 모른다 */
  mm: number;
}
/** 도면에서 찾은 기호 하나의 결과 */
export interface Seen {
  kept: Kept;
  sym: Symbol;
  /** 세는 것. 앞의 것은 꼭 같은 것, 뒤에 세기로 한 비슷한 것 */
  hits: Hit[];
  near: Hit[];
  /** 빼기로 한 것 */
  out: Hit[];
  /** 범례 안의 것과, 겹쳐 그린 것의 수 */
  legend: number;
  twins: number;
}
/** 표의 줄 하나 */
export interface Row {
  id: string;
  name: string;
  zone: string;
  layer: string;
  hits: Hit[];
}

const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const pts = (v: unknown): [number, number][] => (Array.isArray(v) ? v.filter((p): p is [number, number] => Array.isArray(p) && p.length === 2 && p.every((x) => typeof x === 'number' && Number.isFinite(x))) : []);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 파일이나 이 브라우저에서 읽은 기호. 꼴이 다르면 null */
export function readKept(v: unknown): Kept | null {
  const o = obj(v);
  if (typeof o.name !== 'string' || !o.name.trim() || !Array.isArray(o.marks)) return null;
  const p = (q: unknown): Vec2 | null => ((x) => (num(x.x) && num(x.y) ? { x: x.x, y: x.y } : null))(obj(q));
  const marks = o.marks.flatMap((x): Mark[] => {
    const m = obj(x);
    const base = { on: [], layer: String(m.layer ?? ''), look: String(m.look ?? '') };
    const [a, b, c] = [p(m.a), p(m.b), p(m.c)];
    if (m.k === 'l' && a && b) return [{ ...base, k: 'l', a, b, ...(m.soft ? { soft: true as const } : {}) }];
    if (m.k === 'a' && c && num(m.r) && m.r > 0 && num(m.a0) && num(m.sw) && m.sw > 0) return [{ ...base, k: 'a', c, r: m.r, a0: m.a0, sw: Math.min(m.sw, TAU) }];
    if (m.k === 't' && c && num(m.h) && typeof m.text === 'string') return [{ ...base, k: 't', c, h: m.h, text: m.text, ...(num(m.dir) ? { dir: m.dir } : {}) }];
    const ring = m.k === 'f' && Array.isArray(m.ring) ? m.ring.flatMap((q) => p(q) ?? []) : [];
    return ring.length > 2 ? [{ ...base, k: 'f', ring, ...middleOf(ring), pat: String(m.pat ?? 'SOLID') }] : [];
  });
  const opt = obj(o.opt);
  const yes = (k: keyof FindOpt): boolean => (typeof opt[k] === 'boolean' ? (opt[k] as boolean) : FIRST_FIND[k]);
  return symbolOf(marks) ? { id: typeof o.id === 'string' && o.id ? o.id : newUid(), name: o.name.trim().slice(0, 120), mm: o.mm !== false, marks, opt: { flip: yes('flip'), scale: yes('scale'), layer: yes('layer'), look: yes('look') } } : null;
}

/** 옮기고 크기를 바꾼 조각들 */
const moved = (marks: readonly Mark[], o: Vec2, k: number): Mark[] => {
  const at = (p: Vec2): Vec2 => ({ x: (p.x - o.x) * k, y: (p.y - o.y) * k });
  return marks.map((m): Mark => (m.k === 'l' ? { ...m, a: at(m.a), b: at(m.b) } : m.k === 'a' ? { ...m, c: at(m.c), r: m.r * k } : m.k === 't' ? { ...m, c: at(m.c), h: m.h * k } : { ...m, c: at(m.c), area: m.area * k * k, ring: m.ring.map(at) }));
};

/** 평면의 선 · 호 · 글 · 채운 자리를 찾을 꼴로 */
export function marksOf(ink: Ink): Mark[] {
  const runs = chordRuns(ink.strokes);
  const gone = new Set(runs.flatMap((r) => r.of));
  const out: Mark[] = ink.strokes.flatMap((s, i): Mark[] => (gone.has(i) ? [] : [{ k: 'l', a: s.a, b: s.b, on: s.on ?? [], layer: s.layer, look: s.look ?? '' }]));
  for (const { of, c, r, a0, sw } of runs) {
    const s = ink.strokes[of[0]!]!;
    const tops = [...new Set(of.flatMap((i) => ink.strokes[i]!.on?.[0] ?? []))];
    out.push({ k: 'a', c, r, a0, sw, n: of.length, on: s.on ?? [], ...(tops.length > 1 ? { tops } : {}), layer: s.layer, look: s.look ?? '' });
  }
  for (const b of ink.bends) {
    const base = { on: b.on ?? [], layer: b.layer, look: b.look ?? '' };
    const round = b.r > 0 && b.pts.every((p) => Math.abs(far(p, b.c) - b.r) <= 2e-3 * b.r);
    if (!round) {
      b.pts.slice(1).forEach((p, i) => out.push({ ...base, k: 'l', a: b.pts[i]!, b: p, soft: true }));
      continue;
    }
    const at = (p: Vec2): number => Math.atan2(p.y - b.c.y, p.x - b.c.x);
    if (b.full) {
      out.push({ ...base, k: 'a', c: b.c, r: b.r, a0: 0, sw: TAU });
      continue;
    }
    const [s, e, m] = [at(b.a), at(b.b), at(b.pts[b.pts.length >> 1]!)];
    const ccw = b.pts.length > 2 ? turn(m - s) <= turn(e - s) : turn(e - s) < Math.PI;
    out.push({ ...base, k: 'a', c: b.c, r: b.r, a0: turn(ccw ? s : e), sw: turn(ccw ? e - s : s - e) });
  }
  for (const l of ink.labels) if (!l.tips) out.push({ k: 't', c: l.c, h: l.h, text: (l.lines ?? [l.text]).join('\n').trim(), ...(l.corners.length > 1 ? { dir: Math.atan2(l.corners[1]!.y - l.corners[0]!.y, l.corners[1]!.x - l.corners[0]!.x) } : {}), on: l.top ? [l.top] : [], layer: '', look: '' });
  for (const f of ink.fills) ((q) => q.area > 0 && out.push({ k: 'f', ring: f.ring, ...q, pat: (f.pat ?? '').toUpperCase(), on: f.on ?? [], layer: f.layer, look: '' }))(middleOf(f.ring));
  return out;
}

/** 이 브라우저에 간직한 기호들 */
export const shelf = (): Kept[] => ((v) => (Array.isArray(v) ? v.flatMap((x) => readKept(x) ?? []) : []))(obj(prefJson(SHELF)).symbols);
const putShelf = (symbols: readonly Kept[]): boolean => prefSet(SHELF, JSON.stringify({ symbols }));

export class SymbolCount {
  /** 간직한 기호들 */
  all: Kept[] = shelf();
  own: Own;
  /** 도면 단위 하나의 mm. 모르면 null */
  mm: number | null = null;
  marks: Mark[] = [];
  seen: Seen[] = [];
  /** 찾는 중이면 진행(0 ~ 1) */
  busy: number | null = null;
  /** 사용자가 멈춰, 찾지 않은 것이 있다 */
  halted = false;
  onStep?: () => void;
  private readonly found = new Map<string, { key: string; hits: Hit[]; near: Hit[] }>();
  private readonly finders = new Map<number, Finder>();
  private legend: (h: string) => boolean = () => false;
  private ink: Ink | null = null;
  /** 방 면적표를 열지 않았을 때 벽을 읽어 짐작한 방과, 벽으로 본 도면층 */
  private plan: { rooms: PlanRoomAt[]; walls: string[] } | null = null;
  private gen = -1;
  private stops = 0;
  private table: string | null = null;

  constructor(
    readonly app: App,
    readonly st: DocState,
    /** 이 도면에 간직하지 않는다(다른 도면을 셀 때) */
    private readonly bare?: Partial<Own>,
  ) {
    const v = bare ? {} : obj(fileGet(KEY, st));
    const spots = (x: unknown): Record<string, [number, number][]> => Object.fromEntries(Object.entries(obj(x)).map(([k, l]) => [k, pts(l)]));
    this.own = {
      use: Array.isArray(v.use) ? v.use.filter((x): x is string => typeof x === 'string') : [],
      yes: spots(v.yes),
      no: spots(v.no),
      zones: (Array.isArray(v.zones) ? v.zones : []).flatMap((z): Zone[] => ((o) => (typeof o.name === 'string' && Array.isArray(o.rect) && o.rect.length === 4 && o.rect.every(num) ? [{ name: o.name, rect: o.rect as unknown as Rect }] : []))(obj(z))),
      room: v.room !== false,
      layer: v.layer === true,
      mm: num(v.mm) && v.mm > 0 ? v.mm : 0,
      ...bare,
    };
  }

  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  settle(): void {
    this.gen = this.st.gen;
  }
  private put(): void {
    if (!this.bare) filePut(KEY, this.st, this.own);
  }
  layerName = (key: string): string => this.st.layers.get(key)?.name ?? this.st.doc.layers.get(key)?.name ?? key;
  used = (): Kept[] => this.own.use.flatMap((id) => this.all.find((k) => k.id === id) ?? []);

  /** 도면을 읽는다. 모형의 그림이 없으면 거짓 */
  private read(): boolean {
    const { app, st } = this;
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker) return false;
    const { doc } = st;
    this.mm = INSUNITS_NAMES[unitSettings(doc).insunits]?.mm ?? (this.own.mm || null);
    const tops = doc.blocks.get(MODEL_SPACE)?.entities ?? [];
    const legend = legendsIn(doc, tops, true);
    const out = new Set(tops.filter((e) => legend.has(e)).map((e) => e.handle));
    this.legend = (h) => out.has(h);
    this.ink = inkOf(doc, picker, EVERY, this.mm ?? 1, (e) => e.type === 'ACAD_TABLE', true);
    this.marks = marksOf(this.ink);
    this.plan = null;
    this.gen = st.gen;
    this.found.clear();
    this.finders.clear();
    return true;
  }
  /** 이 도면의 단위로 놓은 기호 */
  sized(k: Kept): Symbol {
    return symbolOf(moved(k.marks, { x: 0, y: 0 }, k.mm && this.mm ? 1 / this.mm : 1))!;
  }

  /** 읽고 찾는다. 이미 찾은 것은 두고, 멈추면 거짓 */
  async run(): Promise<boolean> {
    const mine = ++this.stops;
    this.halted = false;
    const live = (): boolean => mine === this.stops;
    if (this.late && !this.read()) return false;
    const list = this.used();
    this.busy = 0;
    const pause = sliced(() => this.onStep?.());
    const rest = async (): Promise<void> => {
      await pause();
      if (!live()) throw new Stopped();
    };
    try {
      for (const [i, k] of list.entries()) {
        const sym = this.sized(k);
        const key = JSON.stringify([k.opt, this.mm, k.marks.length, sym.r]);
        if (this.found.get(k.id)?.key === key) continue;
        // 칸의 크기는 기호에 맞춘다: 크기가 비슷한 기호끼리 나눠 쓴다
        const size = Math.round(Math.log2(sym.r));
        let f = this.finders.get(size);
        if (!f) this.finders.set(size, (f = await finderIn(this.marks, sym.r, rest)));
        const got = await findSymbols(f, sym, k.opt, rest, (done) => (this.busy = (i + done) / list.length));
        this.found.set(k.id, { key, ...got });
      }
    } catch (e) {
      if (e instanceof Stopped) return false;
      throw e;
    } finally {
      if (live()) this.busy = null;
    }
    await this.guessRooms();
    if (!live()) return false;
    this.sort();
    return true;
  }
  stop(): void {
    this.stops++;
    this.halted ||= this.busy !== null;
    this.busy = null;
  }

  /** 찾은 것을 세는 것 · 비슷한 것 · 뺀 것으로 가른다 */
  private sort(): void {
    this.seen = this.used().flatMap((kept): Seen[] => {
      const got = this.found.get(kept.id);
      if (!got) return [];
      const sym = this.sized(kept);
      const at = (l: readonly [number, number][] | undefined, h: Hit): boolean => !!l?.some(([x, y]) => Math.hypot(x - h.to.x, y - h.to.y) <= 0.3 * sym.r * h.s);
      const inLegend = (h: Hit): boolean => h.marks.some((i) => this.legend(this.marks[i]!.on[0] ?? ''));
      const [yes, no] = [this.own.yes[kept.id], this.own.no[kept.id]];
      const all = got.hits.filter((h) => !inLegend(h));
      const near = got.near.filter((h) => !inLegend(h));
      const hits = [...all.filter((h) => !at(no, h)), ...near.filter((h) => at(yes, h))];
      return [{ kept, sym, hits, near: near.filter((h) => !at(yes, h)), out: all.filter((h) => at(no, h)), legend: got.hits.length - all.length, twins: hits.reduce((n, h) => n + h.twins, 0) }];
    });
  }

  // --- 기호 ---------------------------------------------------------------------------

  /** 고른 객체들로 기호를 하나 더한다. 간직한 것 가운데 같은 모양이 있으면 그것을 쓴다. 기호가 될 수 없으면 null. long = 배선으로 보고 뺀 긴 선의 수 */
  async add(handles: readonly string[], name: string): Promise<{ kept: Kept; long: number; had: boolean } | null> {
    if (this.late && !this.read()) return null;
    const own = new Set(handles);
    const list = this.marks.filter((m) => topsOf(m).some((h) => own.has(h)));
    const { kept: marks, long } = withoutRuns(list);
    const sym = symbolOf(marks);
    if (!sym) return null;
    for (const k of this.all) {
      const own = this.sized(k);
      // 가운데를 상자로 정해, 돌려 놓으면 반지름이 조금 다르다
      if (Math.abs(own.r - sym.r) > 0.3 * sym.r || own.texts.length !== sym.texts.length) continue;
      const same = await findSymbols(finderOf(marks, sym.r), own, { ...FIRST_FIND, flip: k.opt.flip });
      if (!same.hits.length) continue;
      this.use(k.id, true);
      return { kept: k, long, had: true };
    }
    const kept: Kept = { id: newUid(), name: this.freeName(this.nameNear(sym) || name), mm: this.mm !== null, marks: moved(marks, sym.from, this.mm ?? 1).map((m): Mark => (m.k === 'a' ? { k: 'a', c: m.c, r: m.r, a0: m.a0, sw: m.sw, layer: m.layer, look: m.look, on: [] } : { ...m, on: [] })), opt: { ...FIRST_FIND } };
    this.all = [...this.all, kept];
    putShelf(this.all);
    this.own.use = [...this.own.use, kept.id];
    this.put();
    return { kept, long, had: false };
  }
  private freeName(name: string, id = ''): string {
    const taken = (n: string): boolean => this.all.some((k) => k.id !== id && k.name === n);
    let [out, n] = [name, 2];
    while (taken(out)) out = `${name} (${n++})`;
    return out;
  }
  /** 범례에서 고른 것이면 오른쪽에 적힌 이름 */
  private nameNear(sym: Symbol): string {
    const inside = sym.marks.some((m) => this.legend(m.on[0] ?? ''));
    return inside ? this.nameAt(sym, sym.from, 1) : '';
  }
  private nameAt(sym: Symbol, p: Vec2, s: number): string {
    const r = sym.r * s;
    let best: { d: number; text: string } | null = null;
    for (const m of this.marks) {
      if (m.k !== 't' || !m.text || !this.legend(m.on[0] ?? '') || sym.texts.some((t) => t.text === m.text) || Math.abs(m.c.y - p.y) > Math.max(0.6 * r, m.h)) continue;
      const d = m.c.x - p.x;
      // 글의 가운데까지의 거리라, 글의 폭만큼은 더 멀다
      if (d > 0.5 * r && d < 12 * r + 0.6 * m.h * m.text.length && (!best || d < best.d)) best = { d, text: m.text.split('\n')[0]!.trim() };
    }
    return best?.text ?? '';
  }
  /** 범례에 이 기호의 보기가 있으면 거기 적힌 이름 */
  legendName(id: string): string {
    const got = this.found.get(id);
    const kept = this.all.find((k) => k.id === id);
    if (!got || !kept) return '';
    const sym = this.sized(kept);
    for (const h of got.hits) if (h.marks.some((i) => this.legend(this.marks[i]!.on[0] ?? ''))) return this.nameAt(sym, h.to, h.s);
    return '';
  }
  change(id: string, to: Partial<Pick<Kept, 'name' | 'opt'>>): void {
    this.all = this.all.map((k) => (k.id === id ? { ...k, ...to } : k));
    putShelf(this.all);
    this.sort();
  }
  rename(id: string, name: string): boolean {
    if (!name.trim() || this.all.some((k) => k.id !== id && k.name === name.trim())) return false;
    this.change(id, { name: name.trim() });
    return true;
  }
  /** 이 도면에서 세거나 그만 센다 */
  use(id: string, on: boolean): void {
    this.own.use = on ? [...this.own.use.filter((x) => x !== id), id] : this.own.use.filter((x) => x !== id);
    this.put();
    this.sort();
  }
  /** 간직한 것을 지운다 */
  drop(id: string): void {
    this.all = this.all.filter((k) => k.id !== id);
    putShelf(this.all);
    this.use(id, false);
  }
  /** 파일의 기호를 더한다. 이름과 모양이 같은 것은 두지 않는다. 더한 수와 읽지 못한 수 */
  take(v: unknown): { added: number; same: number; bad: number } {
    const list = obj(v).symbols;
    const out = { added: 0, same: 0, bad: 0 };
    for (const x of Array.isArray(list) ? list : []) {
      const k = readKept(x);
      if (!k) out.bad++;
      else if (this.all.some((o) => o.name === k.name && JSON.stringify(o.marks) === JSON.stringify(k.marks))) out.same++;
      else {
        out.added++;
        this.all = [...this.all, { ...k, id: newUid(), name: this.freeName(k.name) }];
      }
    }
    if (out.added) putShelf(this.all);
    return out;
  }
  file = (): string => JSON.stringify({ kind: 'opencad-symbols', version: 1, symbols: this.all });

  // --- 고르기 --------------------------------------------------------------------------

  set(to: Partial<Pick<Own, 'zones' | 'room' | 'layer' | 'mm'>>): void {
    Object.assign(this.own, to);
    this.put();
    if ('mm' in to) this.gen = -1;
  }
  /** 비슷한 것을 세거나(count) 찾은 것을 뺀다. 도로 하면 처음대로 */
  decide(id: string, list: readonly Hit[], count: boolean): void {
    const { yes, no } = this.own;
    const r = this.seen.find((s) => s.kept.id === id)?.sym.r ?? 0;
    const off = (l: [number, number][] = []): [number, number][] => l.filter(([x, y]) => !list.some((h) => Math.hypot(x - h.to.x, y - h.to.y) <= 0.3 * r * h.s));
    const spots = (l: readonly Hit[]): [number, number][] => l.map((h) => [h.to.x, h.to.y]);
    yes[id] = [...off(yes[id]), ...(count ? spots(list.filter((h) => h.why.length)) : [])];
    no[id] = [...off(no[id]), ...(count ? [] : spots(list.filter((h) => !h.why.length)))];
    this.put();
    this.sort();
  }

  // --- 모으기 --------------------------------------------------------------------------

  /** 나눌 자리들: 두른 구역이 있으면 그것, 없으면 이 창에서 연 방 면적표의 방, 그것도 없으면 벽을 읽어 짐작한 방 */
  zones(): { name: string; box: Rect; has: (p: Vec2) => boolean }[] {
    if (!this.own.room) return [];
    if (this.own.zones.length) return this.own.zones.map(({ name, rect: [x0, y0, x1, y1] }) => ({ name, box: [x0, y0, x1, y1] as Rect, has: (p) => p.x >= x0 && p.x < x1 && p.y >= y0 && p.y < y1 }));
    const l = openedRooms(this.app, this.st)?.list;
    if (l && l.space !== MODEL_SPACE) return [];
    const list = l ? l.rooms.map((r) => ({ name: r.name, ok: r.state === 'ok', box: [r.box.minX, r.box.minY, r.box.maxX, r.box.maxY] as Rect, has: r.inside })) : (this.plan?.rooms ?? []).map((r) => ({ ...r, ok: true }));
    const names = list.map((r) => r.name || uiText('이름 없음'));
    return list.flatMap(({ ok, box, has }, i) => (ok ? [{ name: names.filter((n) => n === names[i]).length > 1 ? `${names[i]} (${i + 1})` : names[i]!, box, has }] : []));
  }
  /** 도면이 바뀐 뒤의 방을 다시 잰다 */
  async rooms(): Promise<void> {
    const o = openedRooms(this.app, this.st);
    if (o && this.own.room && !this.own.zones.length) await o.rooms.fresh(o.list);
  }
  /** 연 방 면적표도 두른 구역도 없으면 벽을 읽어 방을 짐작한다 */
  private async guessRooms(): Promise<void> {
    if (!this.own.room || this.own.zones.length || this.plan || !this.ink || openedRooms(this.app, this.st)) return;
    const { ink } = this;
    const { planRooms } = await import('./planrooms');
    const words = new Set(this.used().flatMap((k) => k.marks.flatMap((m) => (m.k === 't' ? [m.text.replace(/\n/g, ' ')] : []))));
    if (ink === this.ink) this.plan = planRooms(ink, this.mm !== null, unitSettings(this.st.doc).measurement !== 0, words);
  }
  /** 방을 짐작했으면 벽으로 본 도면층의 이름들 */
  get guessedWalls(): string[] {
    return this.plan?.rooms.length && this.own.room && !this.own.zones.length && !openedRooms(this.app, this.st) ? this.plan.walls.map(this.layerName) : [];
  }
  /** 기호의 선이 가장 많이 든 자리의 이름. 벽에 붙은 기호는 가운데가 벽 속이다. 아무 데도 들지 않으면 빈 글 */
  private zoneOf(sym: Symbol, h: Hit, zones: ReturnType<SymbolCount['zones']>): string {
    const { p } = placer(sym, h);
    const at = [...sym.samples.map((s) => p(s.p)), ...sym.texts.map((t) => p(t.c)), ...sym.fills.map((t) => p(t.c))];
    let best = { n: 0, name: '' };
    const r = sym.r * h.s;
    for (const z of zones) {
      if (h.to.x + r < z.box[0] || h.to.x - r > z.box[2] || h.to.y + r < z.box[1] || h.to.y - r > z.box[3]) continue;
      const n = at.reduce((k, q) => k + (z.has(q) ? 1 : 0), 0);
      if (n > best.n) best = { n, name: z.name };
    }
    return best.name;
  }
  rows(): Row[] {
    const zones = this.zones();
    return this.seen.flatMap(({ kept, sym, hits }) => {
      const by = new Map<string, Row>();
      for (const h of hits) {
        const [zone, layer] = [zones.length ? this.zoneOf(sym, h, zones) : '', this.own.layer ? h.layer : ''];
        const key = `${zone}\n${layer}`;
        const had = by.get(key);
        if (had) had.hits.push(h);
        else by.set(key, { id: kept.id, name: kept.name, zone, layer, hits: [h] });
      }
      const at = new Map(zones.map((z, i) => [z.name, i]));
      const list = [...by.values()].sort((a, b) => (at.get(a.zone) ?? Infinity) - (at.get(b.zone) ?? Infinity) || (this.layerName(a.layer) < this.layerName(b.layer) ? -1 : 1));
      return list.length ? list : [{ id: kept.id, name: kept.name, zone: '', layer: '', hits: [] }];
    });
  }

  // --- 표와 파일 ------------------------------------------------------------------------

  /** 줄들을 글로: 첫 줄이 머리글, 기호가 여러 줄이면 합계의 줄이 붙는다 */
  sheet(word: (ko: string) => string): string[][] {
    const rows = this.rows();
    const [zone, layer] = [this.zones().length > 0, this.own.layer];
    const line = (name: string, z: string, l: string, n: number): string[] => [name, ...(zone ? [z] : []), ...(layer ? [l] : []), String(n)];
    return [
      [word('기호'), ...(zone ? [word(this.own.zones.length ? '구역' : '방')] : []), ...(layer ? [word('도면층')] : []), word('개수')],
      ...this.seen.flatMap(({ kept }) => {
        const own = rows.filter((r) => r.id === kept.id);
        return [...own.map((r) => line(r.name, r.hits.length ? r.zone || word(this.own.zones.length ? '구역 밖' : '방 밖') : '', r.hits.length ? this.layerName(r.layer) : '', r.hits.length)), ...(own.length > 1 ? [line(kept.name, word('합계'), '', own.reduce((n, r) => n + r.hits.length, 0))] : [])];
      }),
    ];
  }
  csv(word: (ko: string) => string): ExtractResult {
    const [columns, ...rows] = this.sheet(word) as [string[], ...string[][]];
    return { columns, rows };
  }
  private words = (): Promise<(ko: string) => string> => sheetWord(this.app, (w) => void (TABLE_WORDS.forEach(w), this.sheet(w)));
  private texts(word: (ko: string) => string): string[][] {
    const s = this.sheet(word);
    return [s[0]!.map((_, i) => (i ? '' : word('기호 수량'))), ...s];
  }
  /** 자리를 물어 표를 넣는다 */
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (this.mm ? 250 / this.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'SYMBOLCOUNT', h, async (picked) => {
      if (picked && this.late) await this.run();
      return app.active === st && !ctx.signal?.aborted && this.seen.length ? this.texts(word) : null;
    });
    // 표를 넣은 것은 셀 것을 바꾸지 않는다
    if (handle) [this.table, this.gen] = [handle, st.gen];
    return !!handle;
  }
  /** 이 창에서 넣은 표가 도면에 있는지 */
  get placed(): boolean {
    return !!placedTable(this.st.doc, this.table ?? undefined);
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
    if (this.late) await this.run();
    const word = await this.words();
    const t = placedTable(st.doc, this.table ?? undefined);
    const ops = t && app.active === st ? refitOps(app, st, t, this.texts(word)) : [];
    if (ops.length) st.session.commit({ label: 'SYMBOLCOUNT', ops, group: ctx.group });
    this.gen = st.gen;
    return ops.length > 0;
  }
}
class Stopped extends Error {}
const TABLE_WORDS = ['기호 수량', '기호', '구역', '방', '도면층', '개수', '합계', '방 밖', '구역 밖'];

/** 고른 것 가운데 나머지보다 훨씬 긴 선은 기호에 닿은 배선이나 벽이다 */
function withoutRuns(list: readonly Mark[]): { kept: Mark[]; long: number } {
  const len = (m: Mark): number => (m.k === 'l' && !m.soft ? far(m.a, m.b) : 0);
  const rest = [...list].sort((a, b) => len(a) - len(b));
  for (let i = rest.length - 1; i > 0 && len(rest[i]!) > 0; i--) {
    const sym = symbolOf(rest.slice(0, i));
    if (!sym || len(rest[i]!) <= 6 * sym.r) return { kept: rest.slice(0, i + 1), long: rest.length - i - 1 };
  }
  return { kept: [...list], long: 0 };
}

/** 비슷한 것들을 까닭이 같은 것끼리. 많은 것부터 */
export function groupsOf(near: readonly Hit[]): { why: Why[]; said: string; hits: Hit[] }[] {
  const by = new Map<string, { why: Why[]; said: string; hits: Hit[] }>();
  for (const h of near) ((k) => ((g) => (g ? void g.hits.push(h) : void by.set(k, { why: h.why, said: h.said, hits: [h] })))(by.get(k)))(`${WHYS.filter((w) => h.why.includes(w)).join()}\n${h.said}`);
  return [...by.values()].sort((a, b) => b.hits.length - a.hits.length);
}

/** 글만 다른 것 */
export const textOnly = (h: Hit): boolean => h.why.length === 1 && h.why[0] === 'text';
/** 글을 속성으로 바꾸면 함께 바꿀, 글만 다른 것들(810차) */
export const lettered = (seen: Pick<Seen, 'hits' | 'near'>): Hit[] => [...seen.hits, ...seen.near].filter(textOnly);

/** 골라 넣을 수 있는 블록의 이름들: 배치 · 이름 없는 것 · 외부 참조는 뺀다 */
export const blockNames = (doc: CadDocument): string[] => [...doc.blocks].flatMap(([k, b]) => (isLayoutBlock(k) || b.name.startsWith('*') || k.includes('|') || b.flags & 20 || !b.entities.length ? [] : [b.name])).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

const counts = new WeakMap<DocState, SymbolCount>();
/** 세는 기호와 더하고 뺀 것의 글(824차): 이것으로 읽은 기호가 옛것인지 안다 */
export const symbolsKept = (st: DocState): string => JSON.stringify(fileGet(KEY, st) ?? null);
export function symbolsOf(app: App, st: DocState): SymbolCount {
  let s = counts.get(st);
  if (!s) counts.set(st, (s = new SymbolCount(app, st)));
  return s;
}
lateLists.add(async (app, st): Promise<LateThing[]> => {
  const s = counts.get(st);
  if (!s?.placed) return [];
  await app.ensureScene(st, MODEL_SPACE);
  if (s.late) await s.run();
  return (await s.tableLate()) ? [{ text: uiText('도면과 다른 기호 수량표'), fix: (ctx) => s.refit(ctx) }] : [];
});
