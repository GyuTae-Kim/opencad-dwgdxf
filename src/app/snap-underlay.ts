/**
 * PDF 밑그림의 선에 거는 객체 스냅(765차 — AutoCAD PDFOSNAP). 쪽에서 읽어 둔 조각(edit/pdfsnap.ts)에서 커서 둘레의 것만 꺼내
 * 밑그림의 변환(배율 · 회전 · 거울 · 담은 블록 · 기운 평면)으로 옮긴 뒤, 도면 객체의 조각과 같은 길로 셈한다(snap.ts).
 *
 * 보이는 것에만 잡힌다: 밑그림의 자르기(반전 포함)와 쪽의 네모, 담은 블록 · 외부 참조의 XCLIP, 끈 PDF 도면층(쪽의 열쇠가 다르다),
 * 숨긴 밑그림과 끄거나 동결한 도면층을 따른다. 정의점은 지역 좌표에서 셈해 옮기므로 찌그러진 원의 중심 · 사분점도 제자리다.
 * 잡은 점에는 객체 핸들을 달지 않는다: 그 선은 도면의 객체가 아니라, 치수가 밑그림을 따라가는 연관을 만들 수 없다.
 */
import { SNAP_EXPAND_LIMIT } from '../core/limits';
import type { CadDocument, InsertEntity, UnderlayEntity } from '../core/model';
import { tableKey } from '../core/model';
import { type Piece, flattenPiece, pieceAt, pieceBox, pieceNearest, pieceSize } from '../edit/geom/curve';
import { piecePeriodic } from '../edit/geom/tangent';
import { END_START, END_STOP, type PdfSnapGeo, pdfPiecesIn, pieceAtIndex } from '../edit/pdfsnap';
import { xclipShows } from '../edit/xclip';
import { type Mat, identity, multiply, rotationZ, scaling, translation, withOcs } from '../geom/matrix';
import { pdfUnderlayKey } from '../render/build';
import { pointInPolygon } from '../render/displaylist';
import { type Cells, type Extent, type Shows, bothShow, eachNear, latticeOf, showsAt } from './minsert';
import { type LayersNow, type PdfSnaps, type Picker, seenLayer } from './pick';
import { type EntityPiece, affinePiece, seenOn } from './snap-app';
import { blockMatrix, sheetsOf } from './snap-block';
import { type NearPiece, gap } from './snap-exact';
import type { Pt, SnapKind } from './view';

/** 커서 둘레의 PDF 선 하나 */
export interface UnderlayPiece extends NearPiece {
  /** 보이는 정의점(끝점 · 중간점 · 중심 · 사분점) */
  points: { x: number; y: number; z?: number; kind: SnapKind }[];
  /** 커서가 테두리 위(조준창 안의 보이는 자리)인지 */
  rim: boolean;
}

const TAU = Math.PI * 2;

/** 다중 삽입의 첫 칸에 든 밑그림 */
interface Sheet {
  doc: CadDocument;
  e: UnderlayEntity;
  m: Mat;
  shows: Shows | undefined;
  flat: boolean;
  extent: Extent;
}

/** 밑그림의 지역 좌표 → 담은 좌표 m */
const placed = (e: UnderlayEntity, m: Mat): Mat => multiply(withOcs(m, e.extrusion), multiply(translation(e.insert.x, e.insert.y, e.insert.z), multiply(rotationZ(e.rotation), scaling(e.scale.x || 1, e.scale.y || 1, 1))));

/** 한 밑그림에서 한 번에 다루는 조각. 촘촘하면 둘레를 좁혀 커서에 가까운 것부터 */
const LIMIT = 200;

/** 밑그림의 자르기 경계(지역 좌표). 그리기(render/build.ts underlay)와 같게: 점 둘이면 네모, 쓰지 못하는 경계는 없는 것 */
function clipOf(e: UnderlayEntity): number[] | null {
  let c = e.clipBoundary.flatMap((p) => [p.x, p.y]);
  if (c.length === 4) c = [c[0]!, c[1]!, c[2]!, c[1]!, c[2]!, c[3]!, c[0]!, c[3]!];
  return e.flags & 1 && c.length >= 6 && c.every(Number.isFinite) ? c : null;
}

/** 조각의 두 번째 미분의 크기(위에서 누른 값). 매개변수 폭 dt의 현은 곡선에서 이 값 × dt² / 8 안에 있다 */
function bendOf(pc: Piece): number {
  if (pc.k === 'line') return 0;
  if (pc.k === 'arc') return pc.r * pc.sw * pc.sw;
  if (pc.k === 'ell') return Math.hypot(pc.u.x, pc.u.y, pc.v.x, pc.v.y) * pc.dt * pc.dt;
  const [a, b, c, d] = pc.n.ctrl as Pt[] as [Pt, Pt, Pt, Pt];
  return 6 * Math.max(Math.hypot(a.x - 2 * b.x + c.x, a.y - 2 * b.y + c.y), Math.hypot(b.x - 2 * c.x + d.x, b.y - 2 * c.y + d.y));
}

/** 점 p에서 reach 안을 지나는 현들의 매개변수 구간. 굽은 곳은 필요한 만큼만 잘게 나눈다 */
function chordsNear(pc: Piece, p: Pt, reach: number): [number, number][] {
  if (pc.k === 'line') return [[0, 1]];
  const out: [number, number][] = [];
  if (pc.k === 'nurbs' && (pc.n.ctrl.length !== 4 || pc.n.degree !== 3 || pc.n.weights)) {
    // 밑그림의 3차 베지에가 아닌 도면의 스플라인(772차): 꺾은선으로
    const pts = flattenPiece(pc, Math.max(reach * 0.05, pieceSize(pc) * 1e-6));
    for (let i = 1; i < pts.length; i++) if (gap(p.x, p.y, pts[i - 1]!.x, pts[i - 1]!.y, pts[i]!.x, pts[i]!.y) <= reach * 1.1) out.push([pts[i - 1]!.t, pts[i]!.t]);
    return out;
  }
  const bend = bendOf(pc);
  const go = (a: number, b: number, left: number): void => {
    const A = pieceAt(pc, a);
    const B = pieceAt(pc, b);
    const sag = (bend * (b - a) ** 2) / 8;
    if (gap(p.x, p.y, A.x, A.y, B.x, B.y) > reach + sag) return;
    if (sag <= reach * 0.1 || !left) {
      out.push([a, b]);
      return;
    }
    go(a, (a + b) / 2, left - 1);
    go((a + b) / 2, b, left - 1);
  };
  for (let i = 0; i < 8; i++) go(i / 8, (i + 1) / 8, 40);
  return out;
}

/**
 * 조각의 보이는 자리 가운데 p에 가장 가까운 점(reach 안). 가장 가까운 점이 잘렸으면 보이는 토막의 끝까지(773차 — 도면 객체의 근처점도 쓴다. 전에는
 * 화면의 꺾은선에서 찾아, 잘린 곡선의 끝에서 조준창의 16%까지 어긋났다)
 */
export function nearestShown(A: Pick<EntityPiece, 'pc' | 'shows'>, p: Pt, reach: number): Pt | null {
  const { p: q, t: at } = pieceNearest(A.pc, p);
  if (seenOn(A, q)) return q;
  let best: Pt | null = null;
  let bt = 0;
  let step = 0;
  let bd = reach;
  const seen = (t: number): boolean => seenOn(A, pieceAt(A.pc, t));
  const take = (t: number, w: number): void => {
    const c = pieceAt(A.pc, t);
    const d = Math.hypot(c.x - p.x, c.y - p.y);
    if (d <= bd) {
      bd = d;
      best = c;
      bt = t;
      step = w;
    }
  };
  for (const [from, to] of chordsNear(A.pc, p, reach)) {
    let [a, b] = [from, to];
    if (A.pc.k === 'line') {
      // 선은 조준창에 든 토막만 본다
      const len = Math.hypot(A.pc.b.x - A.pc.a.x, A.pc.b.y - A.pc.a.y);
      const half = Math.sqrt(Math.max(0, reach * reach - (q.x - p.x) ** 2 - (q.y - p.y) ** 2)) / len;
      [a, b] = [A.pc.inf0 ? at - half : Math.max(0, at - half), A.pc.inf1 ? at + half : Math.min(1, at + half)];
    }
    const n = 32;
    const w = (b - a) / n;
    for (let i = 0; i < n; i++) {
      let [u, v] = [a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n];
      const [su, sv] = [seen(u), seen(v)];
      if (su) take(u, w);
      if (sv) take(v, w);
      if (su === sv) continue;
      for (let k = 0; k < 50; k++) {
        const m = (u + v) / 2;
        if (seen(m) === su) u = m;
        else v = m;
      }
      take(su ? u : v, w);
    }
  }
  // 토막의 가운데에서 가장 가까우면 표본 사이를 좁힌다
  const { pc } = A;
  const [lo, hi] = pc.k === 'line' ? [!pc.inf0, !pc.inf1] : [!piecePeriodic(pc), !piecePeriodic(pc)];
  for (let k = 0; best && k < 40; k++) {
    step /= 2;
    for (const t of [bt - step, bt + step]) if (!(lo && t < 0) && !(hi && t > 1) && seen(t)) take(t, step);
  }
  return best;
}

/** 후보 객체 handles에 든 PDF 밑그림의 선 가운데 커서 p 둘레(aperture 안)에 보이는 것. 그 현은 segs에 더한다(교차점 셈 — snap-exact.ts crossings) */
export function underlayPieces(doc: CadDocument, picker: Picker, handles: readonly string[], p: Pt, aperture: number, segs: number[]): UnderlayPiece[] {
  const snaps = picker.underlays?.();
  const out: UnderlayPiece[] = [];
  if (!snaps) return out;
  let left = SNAP_EXPAND_LIMIT;

  const page = (d: CadDocument, e: UnderlayEntity, m: Mat, within: Shows | undefined, flat: boolean): void => {
    if (!(e.flags & 2)) return;
    const got: PdfSnaps | null = snaps(pdfUnderlayKey(d, e));
    if (!got) return;
    const M = placed(e, m);
    const [a, c, b, dd, x0, y0] = [M[0]!, M[1]!, M[4]!, M[5]!, M[3]!, M[7]!];
    const det = a * dd - b * c;
    // 옆에서 본 밑그림
    if (!(Math.abs(det) > 1e-12 * Math.max(a * a + b * b, c * c + dd * dd))) return;
    const local = (x: number, y: number): Pt => ({ x: (dd * (x - x0) - c * (y - y0)) / det, y: (a * (y - y0) - b * (x - x0)) / det });
    const [w, h] = got.size;
    const pad = 1e-6 * Math.max(w, h);
    const clip = clipOf(e);
    const inverted = (e.flags & 16) !== 0;
    const shows: Shows = (x, y) => {
      const q = local(x, y);
      if (q.x < -pad || q.y < -pad || q.x > w + pad || q.y > h + pad) return false;
      return (!clip || pointInPolygon(q.x, q.y, clip) !== inverted) && (!within || within(x, y));
    };
    const z = flat
      ? undefined
      : (q: Pt): number => {
          const l = local(q.x, q.y);
          return M[8]! * l.x + M[9]! * l.y + M[11]!;
        };
    take(got.geo, [a, b, c, dd, x0, y0], local(p.x, p.y), [Math.hypot(dd, c) / Math.abs(det), Math.hypot(a, b) / Math.abs(det)], shows, z);
  };

  /** A = 지역 → 도면, q = 지역 좌표의 커서, half = 반지름 1인 원을 덮는 지역 네모의 반 */
  const take = (geo: PdfSnapGeo, A: readonly number[], q: Pt, half: readonly [number, number], shows: Shows, z: UnderlayPiece['z']): void => {
    const at = (i: number): Piece => affinePiece(pieceAtIndex(geo, i), A);
    /** 조각이 r 안에 있거나, 원의 중심이 r 안에 있는지 */
    const near = (i: number, r: number): boolean => {
      const pc = at(i);
      return ('c' in pc && Math.hypot(pc.c.x - p.x, pc.c.y - p.y) <= r) || pieceNearest(pc, p).d <= r;
    };
    let ids: number[] = [];
    for (let r = aperture, k = 0; k < 24; k++, r /= 2) {
      const [hx, hy] = [half[0] * r, half[1] * r];
      const hit = pdfPiecesIn(geo, [q.x - hx, q.y - hy, q.x + hx, q.y + hy], LIMIT, (i) => near(i, r));
      if (hit.ids.length) ids = hit.ids;
      if (!hit.full) break;
    }
    for (const i of ids) {
      const own = pieceAtIndex(geo, i);
      const pc = affinePiece(own, A);
      const u: UnderlayPiece = { pc, handle: '', segs: [], ts: [], sag: 0, shows, box: pieceBox(pc), points: [], rim: false, ...(z ? { z } : {}) };
      const bend = bendOf(pc);
      for (const [t0, t1] of chordsNear(pc, p, aperture)) {
        const [s, e] = [pieceAt(pc, t0), pieceAt(pc, t1)];
        u.segs.push(segs.length / 4);
        u.ts.push((t0 + t1) / 2);
        u.sag = Math.max(u.sag, (bend * (t1 - t0) ** 2) / 8);
        segs.push(s.x, s.y, e.x, e.y);
      }
      /** 지역 좌표의 점을 옮겨 보이면 넣는다 */
      const put = (l: Pt, kind: SnapKind): void => {
        const v = { x: A[0]! * l.x + A[2]! * l.y + A[4]!, y: A[1]! * l.x + A[3]! * l.y + A[5]! };
        if (!shows(v.x, v.y)) return;
        const h = z?.(v);
        u.points.push({ ...v, kind, ...(h !== undefined ? { z: h } : {}) });
      };
      if (geo.ends[i]! & END_START) put(pieceAt(own, 0), 'end');
      if (geo.ends[i]! & END_STOP) put(pieceAt(own, 1), 'end');
      if (own.k === 'line') put(pieceAt(own, 0.5), 'mid');
      else if (own.k !== 'nurbs') {
        // 중심과 사분점(밑그림의 축을 따른다 — 블록 안의 원과 같다)
        const [t0, sweep] = own.k === 'arc' ? [own.a0, own.sw] : [own.t0, own.dt];
        if (Math.abs(sweep) < TAU - 1e-9) put(pieceAt(own, 0.5), 'mid');
        put(own.c, 'cen');
        for (let k = 0; k < 4; k++) {
          const turn = ((k * TAU) / 4 - t0) * Math.sign(sweep);
          const rel = turn - TAU * Math.floor(turn / TAU);
          if (rel <= Math.abs(sweep) + 1e-9) put(pieceAt(own, Math.min(1, rel / Math.abs(sweep))), 'qua');
        }
        const n = pieceNearest(pc, p);
        u.rim = n.d <= aperture && shows(n.p.x, n.p.y);
      }
      out.push(u);
    }
  };

  const block = (d: CadDocument, e: InsertEntity, m: Mat, depth: number, holder: string, layers: LayersNow, within: Shows | undefined, flat: boolean, into?: { items: Sheet[]; cells: Cells<Sheet>[] }): void => {
    const b = d.blocks.get(tableKey(e.block));
    if (depth >= 3 || !b) return;
    let bm: Mat | null = null;
    let shows = within;
    const grid = latticeOf(e, withOcs(m, e.extrusion));
    // 다중 삽입 안의 것은 모아 두고 커서 둘레에 오는 칸만 본다(766차)
    const to = grid ? { items: [], cells: [] } : into;
    // 밑그림에 이르는 것만 본다(773차 — 전에는 객체를 모두 훑었고, 400개를 넘는 블록의 밑그림에는 잡히지 않았다)
    for (const i of sheetsOf(d, b)) {
      const c = b.entities[i]!;
      if (--left < 0) return;
      if (c.type !== 'PDFUNDERLAY' && c.type !== 'INSERT') continue;
      const layer = seenLayer(c, holder, layers);
      if (layer === null) continue;
      if (!bm) {
        bm = blockMatrix(e, withOcs(m, e.extrusion), b);
        const own = xclipShows(d, e, m);
        shows = grid ? (own ?? undefined) : bothShow(within, own);
      }
      if (c.type === 'INSERT') block(d, c, bm, depth + 1, layer, layers, shows, flat, to);
      else if (to) sheet(d, c, bm, shows, flat, to.items);
      else page(d, c, bm, shows, flat);
    }
    if (!grid || !to || !(to.items.length || to.cells.length)) return;
    const cells: Cells<Sheet> = { grid, items: to.items, inner: to.cells, ...(within ? { shows: within } : {}) };
    if (into) into.cells.push(cells);
    else
      eachNear([cells], p, aperture, (x) => x.extent, (x, by, outer) => page(x.doc, x.e, multiply(translation(by.x, by.y, by.z), x.m), showsAt(x.shows, by, outer), x.flat));
  };

  /** 그려진 쪽이면 그 네모와 함께 담는다 */
  const sheet = (d: CadDocument, e: UnderlayEntity, m: Mat, shows: Shows | undefined, flat: boolean, items: Sheet[]): void => {
    const got = e.flags & 2 ? snaps(pdfUnderlayKey(d, e)) : null;
    if (!got) return;
    const M = placed(e, m);
    const [w, h] = got.size;
    const xs = [M[3]!, M[0]! * w + M[3]!, M[1]! * h + M[3]!, M[0]! * w + M[1]! * h + M[3]!];
    const ys = [M[7]!, M[4]! * w + M[7]!, M[5]! * h + M[7]!, M[4]! * w + M[5]! * h + M[7]!];
    items.push({ doc: d, e, m, shows, flat, extent: { box: { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) } } });
  };

  const top = identity();
  const r = [p.x - aperture, p.y - aperture, p.x + aperture, p.y + aperture] as const;
  for (const handle of handles) {
    const e = picker.entity(handle);
    if (e?.type === 'PDFUNDERLAY') page(doc, e, top, undefined, false);
    else if (e?.type === 'INSERT') {
      block(doc, e, top, 0, tableKey(e.layer), picker.layers, undefined, false);
      for (const x of picker.xrefs?.parts(handle, r) ?? []) {
        if (!x.pictured) continue;
        if (x.e.type === 'PDFUNDERLAY') page(x.doc, x.e, x.m, x.shows, x.flat);
        else if (x.e.type === 'INSERT') block(x.doc, x.e, x.m, 1, tableKey(x.e.layer), x.layers, x.shows, x.flat);
      }
    }
  }
  return out;
}
