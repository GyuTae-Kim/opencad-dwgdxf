/**
 * 765차: PDF 밑그림의 선에 거는 객체 스냅(PDFOSNAP). 아는 선을 손으로 적은 작은 PDF를 진짜 pdf.js로 읽고, 장면을 실제로 지어(buildSpace)
 * 진짜 Picker로 findSnaps를 부른다. 기대 값은 이 파일의 따로 적은 행렬 셈(임의 축 알고리즘 · 배율 · 회전 · 삽입)과 점 판정으로 낸다.
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { extractPdfPage } from '../../src/app/pdfvector';
import { Picker } from '../../src/app/pick';
import { type SnapPoint, findSnaps } from '../../src/app/snap';
import type { SnapKind } from '../../src/app/view';
import type { CadDocument, Entity, UnderlayEntity, Vec3 } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { type PdfSnapGeo, pdfPiecesIn, pdfSnapGeo } from '../../src/edit/pdfsnap';
import type { PdfPageData } from '../../src/edit/pdfimport';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { add as addTo, defineBlock, line, newDoc } from '../hatch/helpers';
import { pdfCircle, pdfFile } from './pdffile';

vi.mock('pdfjs-dist', async () => await import('pdfjs-dist/legacy/build/pdf.mjs' as string));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: pathToFileURL(createRequire(import.meta.url).resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')).href }));

type P2 = [number, number];
const D = Math.PI / 180;
const K = 0.5522847498;

/**
 * 400 × 300 포인트의 쪽. 선 둘은 (112, 86)에서 만나고, 가로선 y = 104는 반지름 40인 원과 (250 ± 32, 104)에서 만난다(24 · 32 · 40)
 */
const SHEET = [
  '40 50 m 160 110 l S',
  '40 110 m 160 70 l S',
  `${pdfCircle(250, 80, 40)} S`,
  '200 104 m 300 104 l S',
  `${pdfCircle(250, 200, 60, 25)} S`,
  `130 200 m 130 ${200 + 50 * K} ${80 + 50 * K} 250 80 250 c S`,
].join('\n');

const geoOf = async (data: Uint8Array, hidden?: Set<string>): Promise<PdfSnapGeo> => pdfSnapGeo((await extractPdfPage(data, 1, { strokes: true, base: 'https://a.test/', ...(hidden ? { hidden } : {}) })).page);

beforeAll(() => {
  vi.stubGlobal('document', { baseURI: pathToFileURL(`${process.cwd()}/public/`).href });
  return () => vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// 따로 적은 셈
// ---------------------------------------------------------------------------

/** 3 × 4 변환 [행마다 x y z 이동] */
type T = number[][];
const mul = (a: T, b: T): T => a.map((r) => [0, 1, 2, 3].map((j) => r[0]! * b[0]![j]! + r[1]! * b[1]![j]! + r[2]! * b[2]![j]! + (j === 3 ? r[3]! : 0)));
const ID: T = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0]];
const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
const unit = (a: number[]) => a.map((v) => v / Math.hypot(...a));
/** 임의 축 알고리즘(DXF 참고서) */
function ocs(n: Vec3 | undefined): T {
  if (!n) return ID;
  const N = unit([n.x, n.y, n.z]);
  const X = unit(Math.abs(N[0]!) < 1 / 64 && Math.abs(N[1]!) < 1 / 64 ? cross([0, 1, 0], N) : cross([0, 0, 1], N));
  const Y = unit(cross(N, X));
  return [0, 1, 2].map((i) => [X[i]!, Y[i]!, N[i]!, 0]);
}
interface Put {
  insert: Vec3;
  scale: Vec3;
  rotation: number;
  extrusion?: Vec3;
}
/** 돌출 · 삽입 · 회전 · 배율. from = 블록의 기준점 */
function place(p: Put, from: P2 = [0, 0]): T {
  const [c, s] = [Math.cos(p.rotation), Math.sin(p.rotation)];
  const { x, y, z } = p.scale;
  const own: T = [[c * x, -s * y, 0, p.insert.x], [s * x, c * y, 0, p.insert.y], [0, 0, z, p.insert.z]];
  return mul(mul(ocs(p.extrusion), own), [[1, 0, 0, -from[0]], [0, 1, 0, -from[1]], [0, 0, 1, 0]]);
}
/** 쪽의 포인트 좌표 → 도면 */
const at = (m: T, [x, y]: P2): Vec3 => {
  const [px, py, pz] = m.map((r) => (r[0]! * x + r[1]! * y) / 72 + r[3]!) as [number, number, number];
  return { x: px, y: py, z: pz };
};
function insideOf([x, y]: P2, poly: readonly P2[]): boolean {
  let n = 0;
  poly.forEach(([x0, y0], i) => {
    const [x1, y1] = poly[(i + 1) % poly.length]!;
    if (y0 > y !== y1 > y && x < x0 + ((y - y0) * (x1 - x0)) / (y1 - y0)) n++;
  });
  return n % 2 === 1;
}
const toEdge = ([x, y]: P2, poly: readonly P2[]) =>
  Math.min(
    ...poly.map(([x0, y0], i) => {
      const [x1, y1] = poly[(i + 1) % poly.length]!;
      const [dx, dy] = [x1 - x0, y1 - y0];
      const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(x - x0 - t * dx, y - y0 - t * dy);
    }),
  );
/** 씨앗으로 정한 난수 */
function rng(seed: number) {
  let s = seed >>> 0;
  const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  return { r, of: (a: number, b: number) => a + (b - a) * r(), one: (p: number) => r() < p, sign: () => (r() < 0.5 ? -1 : 1) };
}

// ---------------------------------------------------------------------------
// 장면
// ---------------------------------------------------------------------------

const KEY = 'pdf:sheet.pdf#1';
const SIZE = [400 / 72, 300 / 72] as const;

function underlay(o: Partial<UnderlayEntity> = {}): UnderlayEntity {
  return { ...entityDefaults(), handle: '', type: 'PDFUNDERLAY', definition: 'D1', insert: { x: 0, y: 0, z: 0 }, scale: { x: 72, y: 72, z: 72 }, rotation: 0, flags: 2, contrast: 100, fade: 0, clipBoundary: [], ...o };
}
function drawing(): CadDocument {
  const doc = newDoc();
  doc.objects.set('D1', { type: 'PDFDEFINITION', handle: 'D1', fileName: 'Sheet.pdf', name: '1' } as never);
  // 테두리의 선은 이 시험이 볼 것이 아니다
  doc.header.set('$PDFFRAME', 0);
  return doc;
}
/** 모형 공간에 넣는다(핸들도 붙인다) */
let next = 0;
const add = (doc: CadDocument, ...list: Entity[]) => addTo(doc, ...list.map((e) => ({ ...e, handle: `H${(next++).toString(16)}` })));
function pickerOf(doc: CadDocument): Picker {
  const text = new TextEngine(null);
  const pdfPages = new Map([[KEY, SIZE]]);
  return new Picker(doc, buildSpace(doc, MODEL_SPACE, { text, pdfPages }).list.entities, text, MODEL_SPACE, pdfPages);
}
type Snap = (kinds: SnapKind | SnapKind[], p: { x: number; y: number }, aperture: number, base?: { x: number; y: number }) => SnapPoint[];
function snapper(doc: CadDocument, geo: PdfSnapGeo | null): Snap {
  const pk = pickerOf(doc);
  pk.underlays = () => (key) => (geo && key === KEY ? { geo, size: SIZE } : null);
  return (k, p, aperture, base) => findSnaps(doc, pk, p, aperture, new Set(Array.isArray(k) ? k : [k]), base);
}

/** 쪽에 적은 것에서 손으로 센 점(포인트). curve = 베지에로 적은 원이라 원으로 되돌릴 때의 어긋남을 본다 */
const FEATURES: [SnapKind, P2, boolean][] = [
  ...([[40, 50], [160, 110], [40, 110], [160, 70], [200, 104], [300, 104]] as P2[]).map((p) => ['end', p, false] as [SnapKind, P2, boolean]),
  ...([[100, 80], [100, 90], [250, 104]] as P2[]).map((p) => ['mid', p, false] as [SnapKind, P2, boolean]),
  ['int', [112, 86], false],
  ['end', [130, 200], true],
  ['end', [80, 250], true],
  ['mid', [80 + 50 * Math.SQRT1_2, 200 + 50 * Math.SQRT1_2], true],
  ...([[250, 80], [250, 200], [80, 200]] as P2[]).map((p) => ['cen', p, true] as [SnapKind, P2, boolean]),
  ...([[290, 80], [250, 120], [210, 80], [250, 40], [310, 200], [250, 225], [190, 200], [250, 175]] as P2[]).map((p) => ['qua', p, true] as [SnapKind, P2, boolean]),
  ['int', [218, 104], true],
  ['int', [282, 104], true],
];

describe('765 PDF 밑그림의 객체 스냅', () => {
  let geo: PdfSnapGeo;
  beforeAll(async () => {
    geo = await geoOf(pdfFile(SHEET));
  });

  it('쪽의 선만 조각이 된다: 선 넷 · 원 하나 · 호 하나 · 타원 하나. 글 · 채움 · 무늬는 빠진다', async () => {
    const kinds = (g: PdfSnapGeo) => [...g.kind].sort();
    expect(kinds(geo)).toEqual([0, 0, 0, 1, 1, 2]);
    const more = await geoOf(pdfFile('10 10 50 50 re f\n0 0 m 30 0 l S\nBT /F1 12 Tf 20 20 Td (AB) Tj ET', { resources: '/Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> >>' }));
    expect([...more.kind]).toEqual([0]);
  });

  it('배율 · 회전 · 거울 · 기운 평면 · 블록 · 자르기를 섞어 손셈과 견준다', () => {
    const g = rng(765);
    let compared = 0;
    let hidden = 0;
    const bad: string[] = [];
    for (let i = 0; i < 160; i++) {
      const put = (): Put => {
        const sx = g.of(0.3, 4) * g.sign();
        const plane = g.r();
        return {
          insert: { x: g.of(-500, 500), y: g.of(-500, 500), z: g.one(0.5) ? g.of(-20, 20) : 0 },
          scale: { x: sx, y: (g.one(0.6) ? Math.abs(sx) : g.of(0.3, 4)) * g.sign(), z: 1 },
          rotation: g.one(0.3) ? 90 * D * Math.floor(g.of(0, 4)) : g.of(0, 2 * Math.PI),
          ...(plane < 0.5 ? {} : { extrusion: plane < 0.75 ? { x: 0, y: 0, z: -1 } : { x: g.of(-0.6, 0.6), y: g.of(-0.6, 0.6), z: g.sign() } }),
        };
      };
      // 자르기: 없음 · 점 둘(네모) · 별 모양 다각형, 켬과 끔, 반전
      const mode = Math.floor(g.of(0, 3));
      const c: P2 = [g.of(100, 300), g.of(80, 220)];
      const n = Math.floor(g.of(5, 9));
      const poly: P2[] =
        mode === 1
          ? [[c[0] - g.of(30, 150), c[1] - g.of(30, 110)], [c[0] + g.of(30, 150), c[1] + g.of(30, 110)]]
          : Array.from({ length: n }, (_, k): P2 => [c[0] + g.of(40, 190) * Math.cos((k / n) * 2 * Math.PI), c[1] + g.of(40, 140) * Math.sin((k / n) * 2 * Math.PI)]);
      const on = g.one(0.85);
      const inverted = g.one(0.5);
      const own = put();
      const e = underlay({ ...own, ...(mode ? { clipBoundary: poly.map(([x, y]) => ({ x: x / 72, y: y / 72 })) } : {}), flags: 2 | (on ? 1 : 0) | (inverted ? 16 : 0) });
      const edge: P2[] = mode === 1 ? [poly[0]!, [poly[1]![0], poly[0]![1]], poly[1]!, [poly[0]![0], poly[1]![1]]] : poly;
      const cut = mode > 0 && on;
      const shown = (p: P2) => !cut || insideOf(p, edge) !== inverted;
      const doc = drawing();
      let m = place(own);
      if (g.one(0.5)) {
        const outer = put();
        const base: P2 = [g.of(-5, 5), g.of(-5, 5)];
        defineBlock(doc, 'B', [{ ...e, handle: 'U1' }], { x: base[0], y: base[1], z: 0 });
        add(doc, { ...entityDefaults(), handle: '', type: 'INSERT', block: 'B', ...outer, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] } as Entity);
        m = mul(place(outer, base), m);
      } else add(doc, e);
      const [a, b, cc, d] = [m[0]![0]!, m[0]![1]!, m[1]![0]!, m[1]![1]!];
      const big = Math.sqrt((a * a + b * b + cc * cc + d * d + Math.sqrt((a * a + b * b - cc * cc - d * d) ** 2 + 4 * (a * cc + b * d) ** 2)) / 2);
      const small = Math.abs(a * d - b * cc) / big;
      // 거의 옆에서 본 평면은 뺀다
      if (small < 0.02 * big) continue;
      const ap = (3 / 72) * small;
      const snap = snapper(doc, geo);
      const check = (what: string, got: SnapPoint[], want: Vec3 | null, tol: number) => {
        compared++;
        if (!want) hidden++;
        const s = got[0];
        const ok = want ? !!s && Math.hypot(s.x - want.x, s.y - want.y) <= tol && s.z !== undefined && Math.abs(s.z - want.z) <= 20 * tol && s.handle === undefined : !s;
        if (!ok) bad.push(`${i} ${what}: ${JSON.stringify(s)} ≠ ${JSON.stringify(want)}`);
      };
      const off = (r: number) => {
        const t = g.of(0, 2 * Math.PI);
        return { x: r * Math.cos(t), y: r * Math.sin(t) };
      };
      const by = (p: { x: number; y: number }, o: { x: number; y: number }) => ({ x: p.x + o.x, y: p.y + o.y });
      for (const [kind, p, curve] of FEATURES) {
        if (cut && toEdge(p, edge) < 1.5) continue;
        const w = at(m, p);
        check(`${kind} ${p.join()}`, snap(kind, by(w, off(ap * 0.5)), ap), shown(p) ? w : null, ((curve ? 0.02 : 1e-4) / 72) * big);
      }
      // 원의 테두리 위에 커서를 두면 중심
      const t = g.of(0, 2 * Math.PI);
      const rim: P2 = [250 + 40 * Math.cos(t), 80 + 40 * Math.sin(t)];
      if (!cut || Math.min(toEdge(rim, edge), toEdge([250, 80], edge)) > 3) check('rim', snap('cen', at(m, rim), ap), shown(rim) && shown([250, 80]) ? at(m, [250, 80]) : null, (0.02 / 72) * big);
      // 근처점 · 수직: 옮긴 선에서 따로 셈한다. 잘린 자리면 보이는 토막에서 가장 가까운 점
      const [A, B] = [at(m, [200, 104]), at(m, [300, 104])];
      const len = Math.hypot(B.x - A.x, B.y - A.y);
      const [ux, uy] = [(B.x - A.x) / len, (B.y - A.y) / len];
      const s0 = g.of(0.12, 0.88);
      const foot: P2 = [200 + 100 * s0, 104];
      const F = at(m, foot);
      if (Math.abs(foot[0] - 218) < 5 || Math.abs(foot[0] - 282) < 5) continue;
      const cur = { x: F.x - uy * ap * 0.4, y: F.y + ux * ap * 0.4 };
      if (!cut || toEdge(foot, edge) > 0.5) {
        check('per', snap('per', cur, ap, { x: F.x + uy * 7 * big, y: F.y - ux * 7 * big }), shown(foot) ? F : null, (1e-4 / 72) * big);
        let best: Vec3 | null = null;
        let bd = ap * 0.999;
        const N = shown(foot) ? 0 : 4000;
        if (!N) best = F;
        for (let k = 0; k <= N && N; k++) {
          const q: P2 = [foot[0] + ((k / N) * 2 - 1) * ((ap / len) * 100), 104];
          if (q[0] < 200 || q[0] > 300 || !shown(q)) continue;
          const w = at(m, q);
          const dist = Math.hypot(w.x - cur.x, w.y - cur.y);
          if (dist < bd) {
            bd = dist;
            best = w;
          }
        }
        const got = snap('nea', cur, ap);
        // 보이는 토막이 조준창의 끝에 겨우 걸린 것은 가르지 않는다
        if (best ? bd < ap * 0.95 || !N : !got.length || Math.hypot(got[0]!.x - cur.x, got[0]!.y - cur.y) < ap * 0.95) check('nea', got, best, N ? (ap * 2.5) / N + (1e-3 / 72) * big : (1e-4 / 72) * big);
      }
    }
    expect(bad.slice(0, 8)).toEqual([]);
    expect(compared).toBeGreaterThan(3000);
    expect(hidden).toBeGreaterThan(700);
  });

  it('접점: 기준점에서 그은 선이 원과 타원에 닿는 자리', () => {
    const doc = drawing();
    add(doc, underlay());
    const snap = snapper(doc, geo);
    // 원 (250, 80) 반지름 40, 기준점까지 50 → 접점까지 30, 중심에서 접점 쪽 각의 cos = 4/5
    const q = snap('tan', { x: 250 + 32, y: 80 + 24 }, 3, { x: 300, y: 80 })[0]!;
    expect([q.x, q.y].map((v) => Math.round(v * 100) / 100)).toEqual([282, 104]);
    // 타원 (250, 200) 60 × 25, 기준점 (370, 200): 닿는 자리의 x = 60²/120 = 30
    const r = snap('tan', { x: 280, y: 200 + 25 * Math.sqrt(0.75) }, 3, { x: 370, y: 200 })[0]!;
    expect(Math.abs(r.x - 280)).toBeLessThan(0.02);
    expect(Math.abs(r.y - 200 - 25 * Math.sqrt(0.75))).toBeLessThan(0.02);
  });

  it('기준점이 아직 없으면 커서에 가까운 곡선의 자리가 그 곡선을 지니고 나온다. 선은 묻는 명령에서만(772차)', () => {
    const doc = drawing();
    add(doc, underlay());
    const pk = pickerOf(doc);
    pk.underlays = () => (key) => (geo && key === KEY ? { geo, size: SIZE } : null);
    const late = (x: number, y: number, more = {}) => findSnaps(doc, pk, { x, y }, 3, new Set<SnapKind>(['tan']), null, { deferTan: true, ...more }).map((s) => [Math.round(s.x), Math.round(s.y), !!s.deferred, s.piece?.k]);
    expect(late(250 + 33, 80 + 24.75)).toEqual([[282, 104, true, 'arc']]);
    expect(late(100, 81)).toEqual([]);
    expect(late(100, 81, { deferTanLines: true })).toEqual([[100, 80, true, 'line']]);
    expect(findSnaps(doc, pk, { x: 283, y: 104.75 }, 3, new Set<SnapKind>(['tan']), null)).toEqual([]);
  });

  it('도면 객체와도 만나고, 같은 자리면 도면 객체의 점이 이긴다', () => {
    const doc = drawing();
    add(doc, underlay());
    const [, same] = add(doc, line(70, 0, 70, 300), line(40, 50, 0, 20)) as [Entity, Entity];
    const snap = snapper(doc, geo);
    // x = 70에서 첫 선의 y = 50 + 30 / 2, 도면의 선은 고도 0
    const x = snap('int', { x: 71, y: 66 }, 3)[0]!;
    expect([x.x, x.y, x.z, x.handle].map((v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v))).toEqual([70, 65, 0, undefined]);
    expect(snap('end', { x: 41, y: 51 }, 3).map((s) => s.handle)).toEqual([same.handle]);
    // 도면의 선 위의 근처점은 그 선의 고도로
    expect(snap('nea', { x: 70.5, y: 200 }, 3).map((s) => [s.x, s.y, s.z])).toEqual([[70, 200, 0]]);
  });

  it('숨긴 밑그림 · 그려지지 않은 쪽 · 끈 스냅이면 아무것도 없다', () => {
    const p = { x: 41, y: 51 };
    const of = (o: Partial<UnderlayEntity>, g: PdfSnapGeo | null) => {
      const doc = drawing();
      add(doc, underlay(o));
      return snapper(doc, g)(['end', 'nea'], p, 3).length;
    };
    expect([of({}, geo) > 0, of({ flags: 0 }, geo), of({}, null)]).toEqual([true, 0, 0]);
  });

  it('테두리는 화면에 보이는 것만: $PDFFRAME 0이면 자르기 경계에도 스냅이 없고, 켜 두면 자르지 않은 쪽의 테두리에도 있다', () => {
    const of = (frame: number, o: Partial<UnderlayEntity>, p: { x: number; y: number }) => {
      const doc = drawing();
      doc.header.set('$PDFFRAME', frame);
      add(doc, underlay(o));
      return snapper(doc, geo)('nea', p, 3).map((s) => [Math.round(s.x * 1e3) / 1e3, Math.round(s.y * 1e3) / 1e3]);
    };
    const clip = { flags: 3, clipBoundary: [{ x: 0.25, y: 0.25 }, { x: 5, y: 4 }] };
    expect([of(0, clip, { x: 19, y: 150 }), of(1, clip, { x: 19, y: 150 }), of(0, {}, { x: 1, y: 150 }), of(1, {}, { x: 1, y: 150 })]).toEqual([[], [[18, 150]], [], [[0, 150]]]);
  });

  // 766차: 숨긴 테두리도 눌러 고른다(AutoCAD FRAMESELECTION의 처음 값 1. 765차는 고르지 않게 했다)
  it('자르지 않은 밑그림도 테두리를 눌러 고른다(전에는 자르기 경계가 있는 것만 골라졌다). $PDFFRAME 0으로 숨긴 테두리도 같다', () => {
    const pick = (frame: number, o: Partial<UnderlayEntity>, x: number) => {
      const doc = drawing();
      doc.header.set('$PDFFRAME', frame);
      add(doc, underlay(o));
      return pickerOf(doc).pick(x, 150, 2) !== null;
    };
    const clip = { flags: 3, clipBoundary: [{ x: 0.25, y: 0.25 }, { x: 5, y: 4 }] };
    expect([pick(1, {}, 1), pick(1, clip, 19), pick(1, clip, 1), pick(0, {}, 1), pick(0, clip, 19), pick(0, clip, 1)]).toEqual([true, true, false, true, true, false]);
  });

  it('쪽 밖으로 나간 선에는 보이는 데까지만 잡힌다', async () => {
    const g = await geoOf(pdfFile('-50 50 m 50 50 l S\n60 60 m 500 60 l S'));
    const doc = drawing();
    add(doc, underlay());
    const snap = snapper(doc, g);
    expect(snap('end', { x: -50, y: 50 }, 3)).toEqual([]);
    expect(snap('nea', { x: 410, y: 60 }, 3)).toEqual([]);
    // 조준창에 쪽의 끝이 걸리면 그 끝(x = 400)까지
    const s = snap('nea', { x: 401, y: 61 }, 3)[0]!;
    expect(Math.abs(s.x - 400)).toBeLessThan(1e-3);
    expect(s.y).toBeCloseTo(60, 6);
  });

  it('쪽 안의 자르기로 잘린 끝은 보이는 끝점이다', async () => {
    const g = await geoOf(pdfFile('q 0 0 100 300 re W n 20 40 m 180 120 l S Q'));
    const doc = drawing();
    add(doc, underlay());
    const s = snapper(doc, g)('end', { x: 101, y: 81 }, 3)[0]!;
    expect([Math.round(s.x * 1e3) / 1e3, Math.round(s.y * 1e3) / 1e3]).toEqual([100, 80]);
  });

  it('끈 PDF 도면층의 선은 읽지 않는다', async () => {
    const data = pdfFile('/OC /A BDC 0 0 m 10 0 l S EMC\n/OC /B BDC 0 50 m 90 50 l S EMC', {
      resources: '/Properties << /A 5 0 R /B 6 0 R >>',
      objects: ['<< /Type /OCG /Name (Wall) >>', '<< /Type /OCG /Name (Door) >>'],
      catalog: '/OCProperties << /OCGs [5 0 R 6 0 R] /D << /Order [5 0 R 6 0 R] /OFF [6 0 R] >> >>',
    });
    const ends = (g: PdfSnapGeo) => [...g.num].map((v) => Math.round(v * 72));
    // PDF 기본은 Door가 꺼짐. 끈 것을 적으면 나머지는 모두 켜진다(밑그림을 그리는 것과 같다)
    expect(ends(await geoOf(data))).toEqual([0, 0, 10, 0]);
    expect(ends(await geoOf(data, new Set(['5R'])))).toEqual([0, 50, 90, 50]);
    expect((await geoOf(data, new Set())).kind.length).toBe(2);
  });

  it('매끈하게 이어진 곡선의 이음매는 끝점이 아니고, 선과 만나는 자리는 끝점이다', async () => {
    const g = await geoOf(pdfFile('10 10 m 40 80 80 80 110 40 c 140 0 180 20 200 90 c 250 90 l S'));
    const doc = drawing();
    add(doc, underlay());
    const snap = snapper(doc, g);
    expect(snap('end', { x: 110, y: 40 }, 3)).toEqual([]);
    for (const [x, y] of [[10, 10], [200, 90], [250, 90]] as P2[]) expect(snap('end', { x, y }, 3).length).toBe(1);
    // 꺾여 만나면 끝점이다(닫힌 고리의 이음매, 조종점이 이음매에 겹친 것도)
    for (const [path, want] of [
      ['10 10 m 40 80 80 80 110 40 c 140 80 180 80 200 90 c S', 1],
      ['10 10 m 40 80 80 80 110 40 c 110 40 180 80 200 90 c S', 1],
      ['10 10 m 40 80 110 40 110 40 c 140 -40 180 80 200 90 c S', 1],
      ['110 40 m 140 80 180 80 200 90 c 150 150 60 90 110 40 c h S', 1],
      ['110 40 m 140 0 180 20 200 90 c 190 150 80 80 110 40 c h S', 0],
    ] as [string, number][]) {
      const d = drawing();
      add(d, underlay());
      expect([path, snapper(d, await geoOf(pdfFile(path)))('end', { x: 110, y: 40 }, 3).length]).toEqual([path, want]);
    }
    // 이음매는 근처점 · 곡선 위의 점으로만
    const s = snap('nea', { x: 110.5, y: 40.5 }, 3)[0]!;
    expect(Math.hypot(s.x - 110, s.y - 40)).toBeLessThan(1);
  });

  it.each([['반시계', 50], ['시계', -50]] as [string, number][])('자르기로 잘린 원(%s 방향으로 그림)은 그리기 시작점을 지나도 호 하나다', async (_, ry) => {
    // 원 (100, 100) 반지름 50을 x ≥ 110만 남긴다: 끝은 (110, 100 ± √2400), 가운데는 그리기 시작점과 같은 (150, 100)
    const doc = drawing();
    add(doc, underlay());
    const snap = snapper(doc, await geoOf(pdfFile(`q 110 20 200 200 re W n ${pdfCircle(100, 100, 50, ry)} S Q`)));
    const at = (kind: SnapKind, x: number, y: number) => snap(kind, { x, y }, 3).map((s) => [s.x, s.y].map((v) => Math.round(v * 100) / 100));
    const h = Math.round(Math.sqrt(2400) * 100) / 100;
    expect([at('end', 110, 100 + h), at('end', 110, 100 - h), at('end', 150, 100)]).toEqual([[[110, 100 + h]], [[110, 100 - h]], []]);
    // 반쪽마다의 가운데(± acos(0.2) / 2)에는 없다
    const [x, y] = [100 + 50 * Math.sqrt(0.6), 50 * Math.sqrt(0.4)];
    expect([at('mid', 150, 100), at('mid', x, 100 + y), at('mid', x, 100 - y)]).toEqual([[[150, 100]], [], []]);
  });
});

describe('765 둘레의 조각만 꺼내기', () => {
  /** 선 n개의 쪽 */
  const page = (n: number, f: (i: number) => [number, number, number, number]): PdfPageData => ({
    originX: 0,
    originY: 0,
    width: 7200,
    height: 7200,
    shapes: Array.from({ length: n }, (_, i) => {
      const [x0, y0, x, y] = f(i);
      return { stroke: true, fill: false, strokeRgb: 0, fillRgb: 0, width: 1, subpaths: [{ x0, y0, segs: [{ k: 'L' as const, x, y }], closed: false }] };
    }),
    texts: [],
    skipped: { images: 0, patterns: 0, unreadable: 0, invisible: 0, off: 0, white: 0 },
  });

  it.each([0, 1, 16, 17, 3000])('선 %i개: 모두 훑어 찾은 것과 같고, 보는 상자는 조금이다', (n) => {
    const g = rng(n + 1);
    const list = Array.from({ length: n }, (): [number, number, number, number] => {
      const [x, y] = [g.of(0, 7200), g.of(0, 7200)];
      return [x, y, x + g.of(-60, 60), y + g.of(-60, 60)];
    });
    const geo = pdfSnapGeo(page(n, (i) => list[i]!));
    expect(geo.kind.length).toBe(n);
    let most = 0;
    for (let k = 0; k < 100; k++) {
      const [x, y, r] = [g.of(0, 100), g.of(0, 100), g.of(0.1, 2)];
      const box = [x - r, y - r, x + r, y + r] as const;
      const hit = pdfPiecesIn(geo, box, Infinity);
      const all = list.flatMap(([a, b, c, d], i) => (Math.min(a, c) / 72 <= box[2] && Math.max(a, c) / 72 >= box[0] && Math.min(b, d) / 72 <= box[3] && Math.max(b, d) / 72 >= box[1] ? [i] : []));
      expect(hit.ids.sort((p, q) => p - q)).toEqual(all);
      most = Math.max(most, hit.seen);
    }
    if (n === 3000) expect(most).toBeLessThan(500);
  });

  it('한 자리에 선이 몰려도 가까운 것부터 잡는다', () => {
    // 0.2포인트마다 세로선 3,000개. 조준창에 수백 개가 든다
    const geo = pdfSnapGeo(page(3000, (i) => [100 + i * 0.2, 100, 100 + i * 0.2, 200]));
    const doc = drawing();
    add(doc, underlay());
    const s = snapper(doc, geo)('nea', { x: 300.07, y: 150 }, 100)[0]!;
    expect(s.x).toBeCloseTo(300, 4);
  });
});
