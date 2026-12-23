// @vitest-environment jsdom
/**
 * 767차: 구성선 · 광선이 섞인 도면의 고르기와 스냅을 시험이 따로 셈한 답과 견준다. 칸 = 놓은 자리(바로 · 블록 · 겹친 블록 · 다중 삽입 · 자르기 ·
 * 반전한 자르기 · 외부 참조) × 좌표(원점 둘레 · 측량 400만대) × 평면(그대로 · 거울 · 기욺) × 각(수평 · 수직 · 비스듬 · 나란함) × 축척(고름 · 다름 · 뒤집음)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Picker } from '../../src/app/pick';
import { linkXrefFiles } from '../../src/app/refs';
import { findSnaps } from '../../src/app/snap';
import type { SnapKind } from '../../src/app/view';
import type { CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { setXclipOps } from '../../src/edit/xclip';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
afterEach(() => document.body.replaceChildren());

const text = new TextEngine(null);
const renderer = { upload: () => ({}), dispose() {}, setImage() {}, hideEntities() {}, gl: { MAX_TEXTURE_SIZE: 0x0d33, getParameter: () => 4096 } } as never;
type Pt = { x: number; y: number };
type V = readonly [number, number, number];
const P = (x: number, y: number, z = 0) => ({ x, y, z });
let seed = 1;
const roll = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
const of = (a: number, b: number): number => a + (b - a) * roll();
const pick = <T>(l: readonly T[]): T => l[Math.floor(roll() * l.length)]!;
let serial = 0xa000;
const H = () => (serial++).toString(16).toUpperCase();

// ---- 시험의 셈: 선 하나 = 점 + 방향(길이 1), 보이는 구간 [t0, t1] ----
interface Seen {
  x: number;
  y: number;
  dx: number;
  dy: number;
  t0: number;
  t1: number;
  /** 정의점: 끝점과 중간점 */
  end: Pt[];
  mid: Pt[];
}
type Move = (p: V) => V;
interface Item {
  type: 'XLINE' | 'RAY' | 'LINE';
  a: V;
  /** 방향(끝없는 선) 또는 둘째 점 */
  b: V;
}
const seen = ({ type, a, b }: Item, m: Move): Seen => {
  const p = m(a);
  // 끝없는 선은 먼 점으로 방향을 구한다: 1만큼 떨어진 점이면 측량 좌표의 한 자리(4.7e-10)가 방향에 들어 수백 떨어진 자리에서 1e-7로 커진다
  const w = type === 'LINE' ? 0 : 1e6;
  const q = m(w ? [a[0] + b[0] * w, a[1] + b[1] * w, a[2] + b[2] * w] : b);
  const l = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const at = { x: p[0], y: p[1] };
  return {
    ...at,
    dx: (q[0] - p[0]) / l,
    dy: (q[1] - p[1]) / l,
    t0: type === 'XLINE' ? -Infinity : 0,
    t1: type === 'LINE' ? l : Infinity,
    end: type === 'XLINE' ? [] : type === 'RAY' ? [at] : [at, { x: q[0], y: q[1] }],
    mid: type === 'XLINE' ? [at] : type === 'RAY' ? [] : [{ x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2 }],
  };
};
const on = (s: Seen, t: number): Pt => ({ x: s.x + s.dx * t, y: s.y + s.dy * t });
const foot = (s: Seen, p: Pt) => (p.x - s.x) * s.dx + (p.y - s.y) * s.dy;
const far = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const least = (l: readonly number[]) => l.reduce((a, b) => Math.min(a, b), Infinity);
const spread = (l: readonly number[]) => (l.length ? -least(l.map((v) => -v)) - least(l) : 0);
const gapTo = (s: Seen, p: Pt) => far(p, on(s, Math.min(s.t1, Math.max(s.t0, foot(s, p)))));
/** 볼록한 경계의 안(inv면 밖)만 남긴다 */
function cut(s: Seen, poly: readonly Pt[], inv: boolean): Seen[] {
  let [lo, hi] = [-Infinity, Infinity];
  const inside = (p: Pt) => poly.every((a, i) => { const b = poly[(i + 1) % poly.length]!; return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0; });
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length]!;
    const [ex, ey] = [b.x - a.x, b.y - a.y];
    const at = ex * (s.y - a.y) - ey * (s.x - a.x);
    const v = ex * s.dy - ey * s.dx;
    if (v > 0) lo = Math.max(lo, -at / v);
    else if (v < 0) hi = Math.min(hi, -at / v);
    else if (at < 0) hi = -Infinity;
  });
  const keep = (p: Pt) => inside(p) !== inv;
  const part = (t0: number, t1: number): Seen[] => (t1 > t0 ? [{ ...s, t0, t1, end: [], mid: [] }] : []);
  const parts = lo < hi ? (inv ? [...part(s.t0, Math.min(s.t1, lo)), ...part(Math.max(s.t0, hi), s.t1)] : part(Math.max(s.t0, lo), Math.min(s.t1, hi))) : inv ? part(s.t0, s.t1) : [];
  // 정의점은 보이는 자리의 것만(그 선이 모두 잘렸어도 점은 조각 하나에 단다)
  if (parts[0]) parts[0] = { ...parts[0], end: s.end.filter(keep), mid: s.mid.filter(keep) };
  return parts;
}
function crossing(a: Seen, b: Seen): Pt | null {
  const v = a.dx * b.dy - a.dy * b.dx;
  if (Math.abs(v) < 1e-9) return null;
  const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / v;
  const u = ((b.x - a.x) * a.dy - (b.y - a.y) * a.dx) / v;
  return t >= a.t0 && t <= a.t1 && u >= b.t0 && u <= b.t1 ? on(a, t) : null;
}
/** 네모 안에 드는 구간의 길이(지나지 않으면 음수) */
function through(s: Seen, r: readonly number[]): number {
  let [lo, hi] = [s.t0, s.t1];
  for (const [p, d, a, b] of [[s.x, s.dx, r[0]!, r[2]!], [s.y, s.dy, r[1]!, r[3]!]] as const) {
    if (Math.abs(d) < 1e-14) { if (p < a || p > b) return -1; continue; }
    lo = Math.max(lo, Math.min((a - p) / d, (b - p) / d));
    hi = Math.min(hi, Math.max((a - p) / d, (b - p) / d));
  }
  return hi - lo;
}

// ---- 자리 ----
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
interface Put {
  at: V;
  s: V;
  rot: number;
  n: V;
  cols: number;
  rows: number;
  dx: number;
  dy: number;
}
/** 칸 (i, j)의 변환: 임의 축 · 회전 · 축척(시험이 따로 적은 셈) */
function mover({ at, s, rot, n, dx, dy }: Put, i = 0, j = 0): Move {
  const ax = unit(Math.abs(n[0]) < 1 / 64 && Math.abs(n[1]) < 1 / 64 ? cross([0, 1, 0], n) : cross([0, 0, 1], n));
  const ay = unit(cross(n, ax));
  const [c, q] = [Math.cos(rot), Math.sin(rot)];
  return ([x, y, z]) => {
    const [lx, ly, lz] = [x * s[0] + i * dx, y * s[1] + j * dy, z * s[2]];
    const [ox, oy, oz] = [at[0] + c * lx - q * ly, at[1] + q * lx + c * ly, at[2] + lz];
    return [ax[0] * ox + ay[0] * oy + n[0] * oz, ax[1] * ox + ay[1] * oy + n[1] * oz, ax[2] * ox + ay[2] * oy + n[2] * oz];
  };
}
function randomPut(big: boolean, grid: boolean, flat: boolean): Put {
  const k = of(0.5, 2);
  const s: V = pick([[k, k, k], [k, k, k], [k, of(0.5, 2), 1], [-k, k, k]] as V[]);
  const w = of(0, 6.283);
  const tilt = of(0.2, 0.7);
  const n: V = flat ? [0, 0, 1] : pick([[0, 0, 1], [0, 0, 1], [0, 0, -1], [tilt * Math.cos(w), tilt * Math.sin(w), Math.sqrt(1 - tilt * tilt)]] as V[]);
  const at: V = [of(-40, 40) + (big ? 412345.678 : 0), of(-40, 40) + (big ? 4123456.789 : 0), 0];
  return { at, s, rot: pick([0, Math.PI / 2, of(0, 6.283)]), n, cols: grid ? 3 : 1, rows: grid ? 2 : 1, dx: grid ? of(5, 60) : 0, dy: grid ? of(5, 60) : 0 };
}
const insertOf = (block: string, p: Put): InsertEntity =>
  ({ ...entityDefaults(), type: 'INSERT', handle: H(), block, insert: P(...p.at), scale: P(...p.s), rotation: p.rot, extrusion: P(...p.n), columnCount: p.cols, rowCount: p.rows, columnSpacing: p.dx, rowSpacing: p.dy, attribs: [] }) as unknown as InsertEntity;
function* cellsOf(p: Put): Generator<Move> {
  for (let j = 0; j < p.rows; j++) for (let i = 0; i < p.cols; i++) yield mover(p, i, j);
}
const entity = ({ type, a, b }: Item): Entity =>
  ({ ...entityDefaults(), type, handle: H(), ...(type === 'LINE' ? { start: P(...a), end: P(...b) } : { base: P(...a), direction: P(...unit(b)) }) }) as unknown as Entity;
/** 끝없는 선 1–3개와 선 1–2개. 셋에 하나는 나란한 이웃(0.05–0.9 떨어짐)을 함께 */
function randomItems(big: boolean): Item[] {
  const o: V = big ? [401234.5, 4001234.25, 0] : [0, 0, 0];
  const at = (): V => [o[0] + of(-30, 30), o[1] + of(-30, 30), 0];
  const out: Item[] = [];
  for (let n = 1 + Math.floor(roll() * 3); n > 0; n--) {
    const a = pick([0, Math.PI / 2, Math.PI, of(0, 6.283), of(0, 6.283)]);
    const it: Item = { type: pick(['XLINE', 'RAY'] as const), a: at(), b: [Math.cos(a), Math.sin(a), 0] };
    out.push(it);
    if (roll() < 0.33) {
      const g = of(0.05, 0.9);
      const [x, y] = [it.a[0] - Math.sin(a) * g, it.a[1] + Math.cos(a) * g];
      out.push(roll() < 0.5 ? { ...it, a: [x, y, 0] } : { type: 'LINE', a: [x, y, 0], b: [x + 25 * Math.cos(a), y + 25 * Math.sin(a), 0] });
    }
  }
  for (let n = 1 + Math.floor(roll() * 2); n > 0; n--) out.push({ type: 'LINE', a: at(), b: at() });
  return out;
}

const PLACES = ['바로', '블록', '겹친 블록', '다중 삽입', '자르기', '반전한 자르기', '외부 참조'] as const;
interface Scene {
  doc: CadDocument;
  pk: Picker;
  /** 객체마다 보이는 조각 */
  parts: Map<string, Seen[]>;
  /** 숨긴 자르기 경계($XCLIPFRAME 0). 누르면 그 자리도 잡힌다(766차) */
  frame?: Seen[];
}
const listOf = (doc: CadDocument) => buildSpace(doc, MODEL_SPACE, { text });
async function make(place: (typeof PLACES)[number], big: boolean): Promise<Scene> {
  // 측량 좌표는 바로 그린 것과 참조 도면에서는 객체에, 블록에서는 삽입점에 둔다
  const inner = big && (place === '바로' || place === '외부 참조');
  const items = randomItems(inner);
  const ents = items.map(entity);
  const parts = new Map<string, Seen[]>();
  const add = (doc: CadDocument, ...list: Entity[]) => {
    for (const e of list) {
      doc.blocks.get(MODEL_SPACE)!.entities.push(e);
      doc.entityIndex.set(e.handle, e);
    }
  };
  const define = (doc: CadDocument, name: string, entities: Entity[], more: object = {}) => doc.blocks.set(tableKey(name), { name, handle: H(), recordHandle: H(), basePoint: P(0, 0), flags: 0, entities, ...more } as never);
  if (place === '외부 참조') {
    const p = randomPut(big, false, false);
    const o: V = inner ? [-401234.5 * p.s[0], -4001234.25 * p.s[1], 0] : [0, 0, 0];
    const [c, q] = [Math.cos(p.rot), Math.sin(p.rot)];
    p.at = [p.at[0] + c * o[0] - q * o[1], p.at[1] + q * o[0] + c * o[1], 0];
    const x = createNewDocument('metric');
    add(x, ...ents);
    const name = `r${serial}.dwg`;
    const ins = insertOf('X', p);
    const h = makeApp((d) => {
      define(d, 'X', [], { flags: 4, xrefPath: name });
      add(d, ins);
    });
    (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
    const msg = (d: CadDocument) => {
      const s = listOf(d);
      return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 };
    };
    Object.assign(h.app.engine, { open: async () => ({ docId: 60, doc: x, model: msg(x) }), build: async () => msg(x), images() {} });
    h.app.edits.syncLayers(h.st);
    h.st.addScene(renderer, msg(h.doc) as never, MODEL_SPACE);
    h.app.resetPicker(h.st, MODEL_SPACE);
    await linkXrefFiles(h.app, [{ name, arrayBuffer: async () => new ArrayBuffer(8) } as unknown as File]);
    parts.set(ins.handle, items.map((it) => seen(it, mover(p))));
    return { doc: h.doc, pk: h.app.pickerFor(h.st, MODEL_SPACE)!, parts };
  }
  const doc = createNewDocument('metric');
  let frame: Seen[] | undefined;
  if (place === '바로') {
    add(doc, ...ents);
    items.forEach((it, i) => parts.set(ents[i]!.handle, [seen(it, (v) => v)]));
  } else {
    const clip = place === '자르기' || place === '반전한 자르기';
    const p = randomPut(big, place === '다중 삽입', clip);
    define(doc, 'B', ents);
    let moves = [...cellsOf(p)];
    let ins = insertOf('B', p);
    if (place === '겹친 블록') {
      const q = randomPut(false, roll() < 0.5, false);
      define(doc, 'O', [insertOf('B', q)]);
      ins = insertOf('O', p);
      moves = [...cellsOf(q)].flatMap((m) => moves.map((k): Move => (v) => k(m(v))));
    }
    let list = moves.flatMap((m) => items.map((it) => seen(it, m)));
    if (clip) {
      const inv = place === '반전한 자르기';
      const c = mover(p)([0, 0, 0]);
      const [r, w, n] = [of(12, 45), of(0, 6.283), 3 + Math.floor(roll() * 3)];
      const poly = Array.from({ length: n }, (_, i) => ({ x: c[0] + r * Math.cos(w + (i / n) * 2 * Math.PI), y: c[1] + r * Math.sin(w + (i / n) * 2 * Math.PI) }));
      for (const op of setXclipOps(doc, ins, MODEL_SPACE, poly, H)) {
        if (op.kind === 'modify') ins = op.after as InsertEntity;
        else if (op.kind === 'object') doc.objects.set(op.key, (op.after!.type === 'SPATIAL_FILTER' && inv ? { ...op.after!, inverted: true } : op.after!) as never);
      }
      doc.header.set('$XCLIPFRAME', 0);
      list = list.flatMap((s) => cut(s, poly, inv));
      frame = poly.map((a, i) => seen({ type: 'LINE', a: [a.x, a.y, 0], b: [poly[(i + 1) % n]!.x, poly[(i + 1) % n]!.y, 0] }, (v) => v));
    }
    add(doc, ins);
    parts.set(ins.handle, list);
  }
  const { list } = listOf(doc);
  return { doc, pk: new Picker(doc, list.entities, text, MODEL_SPACE, undefined, undefined, list), parts, frame };
}

const KINDS: SnapKind[] = ['nea', 'end', 'mid', 'int', 'per'];
export const tally = new Map<string, number>();
export const wrong: string[] = [];
const count = (k: string) => void tally.set(k, (tally.get(k) ?? 0) + 1);

export async function run(start: number, scenes: number, cursors: number): Promise<void> {
  seed = start;
  for (let n = 0; n < scenes; n++) {
    const place = PLACES[n % PLACES.length]!;
    const big = Math.floor(n / PLACES.length) % 2 === 1;
    const { doc, pk, parts, frame } = await make(place, big);
    const all = [...parts.values()].flat();
    if (!all.length) continue;
    // 잘린 자리는 화면용 좌표(객체 크기 2^n의 256배 칸 가운데에서 잰 Float32)라 축마다 2^(n - 17)까지 어긋난다. 나머지는 제 형상에서 셈한다
    const ends = frame ? [...all, ...frame].flatMap((q) => [q.t0, q.t1].filter(Number.isFinite).map((t) => on(q, t))) : [];
    const size = Math.max(spread(ends.map((q) => q.x)), spread(ends.map((q) => q.y)));
    // 앱은 끝없는 선을 기준점과 1만큼 떨어진 점으로 적어(edit/geom/path.ts) 측량 좌표의 한 자리(4.7e-10)가 방향에 든다: 수백 떨어진 자리에서 1e-7
    const tol = Math.max(big ? 1e-6 : 1e-9, size ? Math.SQRT2 * 2 ** (Math.ceil(Math.log2(size)) - 17) : 0);
    const label = `${start}/${n} ${place}${big ? ' 측량' : ''}`;
    const report = (what: string, p: Pt, ap: number, got: unknown, want: unknown) => {
      count(`${place}${big ? ' 측량' : ''} ${what} 다름`);
      wrong.push(`${label} ${what} (${p.x}, ${p.y}) ap ${ap}: ${JSON.stringify(got)} ≠ ${JSON.stringify(want)}`);
    };
    for (let k = 0; k < cursors; k++) {
      const s = pick(all);
      const [t0, t1] = [Math.max(s.t0, -300), Math.min(s.t1, 300)];
      const ap = of(0.4, 4);
      const j = pick([0.01, ap, ap * 1.5]);
      const c = on(s, t0 < t1 ? of(t0, t1) : t0);
      const cur = { x: c.x + of(-j, j), y: c.y + of(-j, j) };
      const from = { x: cur.x + of(-30, 30), y: cur.y + of(-30, 30) };
      const near = all.filter((q) => gapTo(q, cur) <= ap + 1);
      const best: Record<string, Pt[]> = {
        nea: near.map((q) => on(q, Math.min(q.t1, Math.max(q.t0, foot(q, cur))))),
        end: all.flatMap((q) => q.end),
        mid: all.flatMap((q) => q.mid),
        int: near.flatMap((a, i) => near.slice(i + 1).flatMap((b) => crossing(a, b) ?? [])),
        per: near.flatMap((q) => (foot(q, from) >= q.t0 && foot(q, from) <= q.t1 ? [on(q, foot(q, from))] : [])),
      };
      for (const kind of KINDS) {
        const got = findSnaps(doc, pk, cur, ap, new Set([kind]), from)[0];
        const want = least(best[kind]!.map((q) => far(q, cur)));
        const d = got ? far(got, cur) : Infinity;
        // 조준창 끝에 걸린 것과, 선의 끝이나 잘린 자리에 걸린 것은 뺀다
        if (Math.min(Math.abs(want - ap), Math.abs(d - ap)) < 1e-3) { count('끝에 걸림'); continue; }
        const [a, b] = [d <= ap ? d : null, want <= ap ? want : null];
        // 자르기 경계에서 좌표 크기의 1e-9배(측량 좌표에서 0.004) 안은 경계 위로 친다(edit/geom/selpoly.ts): 그만큼 밖의 점도 맞다
        const edge = !!got && !!frame && kind === 'nea' && least(frame.map((q) => gapTo(q, got))) <= 1e-9 * Math.max(1, Math.abs(cur.x), Math.abs(cur.y)) + tol && least(near.map((q) => far(got, on(q, foot(q, got))))) <= tol;
        const ok = a === null || b === null ? a === b : Math.abs(a - b) <= tol || (a < b && edge);
        count(`${place}${big ? ' 측량' : ''} ${kind} ${b === null ? '없음' : '있음'}`);
        if (!ok) report(kind, cur, ap, got ? [got.x, got.y, d] : null, want);
      }
      const gaps = [...parts].map(([h, l]) => ({ h, d: least(l.map((q) => gapTo(q, cur))) })).sort((a, b) => a.d - b.d);
      if (Math.abs(gaps[0]!.d - ap) > 1e-3) {
        const got = pk.pick(cur.x, cur.y, ap);
        const d = gaps.find((g) => g.h === got)?.d;
        count(`${place}${big ? ' 측량' : ''} 누르기 ${gaps[0]!.d <= ap ? '있음' : '없음'}`);
        // 거리가 조준창의 1/20 안으로 같으면 위에 그린 것이 잡힌다
        const framed = !!frame && least(frame.map((q) => gapTo(q, cur))) <= ap;
        if (gaps[0]!.d <= ap ? d === undefined || d > gaps[0]!.d + ap * 0.05 : got !== null && !framed) report('누르기', cur, ap, [got, d], gaps[0]);
      }
      const box = [cur.x - of(0.5, 60), cur.y - of(0.5, 60), cur.x + of(0.5, 60), cur.y + of(0.5, 60)] as [number, number, number, number];
      for (const [h, l] of parts) {
        if (!l.length) continue;
        // 네모를 어긋남만큼 넓히고 좁혀 답이 달라지면 모서리에 스친 것이다
        // 숨긴 자르기 경계도 걸침에는 든다(766차). 다만 보이는 그림의 상자와 겹치는 창에서만(766차가 남긴 것)
        const b = pk.box(h);
        const drawn = frame && b && b.minX <= box[2] && b.maxX >= box[0] && b.minY <= box[3] && b.maxY >= box[1] ? [...l, ...frame] : l;
        const [touch, wide, thin] = [0, 2 * tol, -2 * tol].map((g) => drawn.some((q) => through(q, [box[0] - g, box[1] - g, box[2] + g, box[3] + g]) > 0));
        if (wide !== thin) { count('네모에 스침'); continue; }
        const whole = l.every((q) => Number.isFinite(q.t0) && Number.isFinite(q.t1) && [q.t0, q.t1].every((t) => { const p = on(q, t); return p.x >= box[0] && p.x <= box[2] && p.y >= box[1] && p.y <= box[3]; }));
        count(`${place}${big ? ' 측량' : ''} 걸침 ${touch ? '닿음' : '안 닿음'}`);
        if (pk.select(box, true).includes(h) !== touch) report('걸침', cur, ap, !touch, box);
        if (pk.select(box, false).includes(h) !== whole) report('창', cur, ap, !whole, box);
      }
    }
  }
}

describe('767 끝없는 선의 고르기와 스냅', () => {
  it('시험이 따로 셈한 답과 같다', async () => {
    await run(767, 140, 12);
    expect(wrong).toEqual([]);
    // 칸마다 잡힌 것이 있다
    for (const place of PLACES) for (const kind of ['nea', 'end', 'mid', 'int', 'per', '누르기']) expect(tally.get(`${place} ${kind} 있음`), `${place} ${kind}`).toBeGreaterThan(0);
  }, 30000);
});
