/**
 * 761차: PDFIMPORT가 낸 객체의 값을 손셈과 견준다. 내용 흐름을 손으로 적은 작은 PDF를 진짜 pdf.js(legacy 빌드)로 읽고
 * 앱의 extractPdfPage · pdfToEntities를 그대로 지난다. 축척 1의 미터법 도면이라 1포인트 = 25.4/72 mm다.
 * 근거: Autodesk 「Import PDF Dialog Box」(AutoCAD LT 2023) · 「About Importing PDF Files」(AutoCAD LT 2025), ISO 32000의 그래픽 상태 · 글 · 선택 내용.
 */
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ArcEntity, CadDocument, CircleEntity, EllipseEntity, Entity, HatchEntity, LineEntity, LwPolylineEntity, SplineEntity, TextEntity } from '../../src/core/model';
import { splineCtrl } from '../../src/core/flat3';
import { lwVertices } from '../../src/core/lwpoly';
import { extractPdfPage } from '../../src/app/pdfvector';
import { type PdfImportOptions, pdfToEntities } from '../../src/edit/pdfimport';
import { fillRings } from '../../src/edit/pdfgeom';
import { type Tile, repeatTile } from '../../src/edit/pdftile';
import { hatchLoops, triangulateLoops } from '../../src/render/hatch';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { DocState } from '../../src/app/docstate';
import { EditSession } from '../../src/edit/session';
import { PT_PER_MM, modelPage, pdfDocument } from '../../src/app/export';
import { arc, circle as circleEntity, line, lw, newDoc } from '../hatch/helpers';
import { createHatch } from '../../src/edit/hatch/create';

vi.mock('pdfjs-dist', async () => await import('pdfjs-dist/legacy/build/pdf.mjs' as string));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: pathToFileURL(createRequire(import.meta.url).resolve('pdfjs-dist/legacy/build/pdf.worker.mjs')).href }));

const MM = 25.4 / 72;

interface Pdf {
  media?: string;
  /** 쪽 사전에 더할 것(/Rotate 90 등) */
  page?: string;
  resources?: string;
  /** 5번부터의 객체(흐름은 [사전, 내용]) */
  objects?: (string | [string, string])[];
  /** 카탈로그에 더할 것(/OCProperties …) */
  catalog?: string;
}

/** 압축하지 않은 PDF: 1 카탈로그 · 2 쪽 목록 · 3 쪽 · 4 내용 · 5부터 넘겨받은 객체 */
function pdfFile(content: string, o: Pdf = {}): Uint8Array {
  const bodies: string[] = [
    `<< /Type /Catalog /Pages 2 0 R ${o.catalog ?? ''} >>`,
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox ${o.media ?? '[0 0 400 300]'} ${o.page ?? ''} /Contents 4 0 R /Resources << ${o.resources ?? ''} >> >>`,
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    ...(o.objects ?? []).map((b) => (typeof b === 'string' ? b : `<< ${b[0]} /Length ${b[1].length} >>\nstream\n${b[1]}\nendstream`)),
  ];
  let out = '%PDF-1.7\n';
  const at: number[] = [];
  bodies.forEach((b, i) => {
    at.push(out.length);
    out += `${i + 1} 0 obj\n${b}\nendobj\n`;
  });
  const x = out.length;
  out += `xref\n0 ${bodies.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${bodies.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(out, 'latin1'));
}

const OPT: PdfImportOptions = { scale: MM, insert: { x: 0, y: 0 }, rotation: 0, geometry: true, fills: true, text: true, lineweights: true, pdfLayers: true, currentLayer: '0' };

async function read(data: Uint8Array, opt: Partial<PdfImportOptions> = {}, doc: CadDocument = newDoc()) {
  const { page } = await extractPdfPage(data, 1);
  return { doc, page, ...pdfToEntities(doc, page, { ...OPT, ...opt }) };
}
const go = async (content: string, o: Pdf = {}, opt: Partial<PdfImportOptions> = {}) => await read(pdfFile(content, o), opt);
const types = (r: { entities: Entity[] }) => r.entities.map((e) => e.type);
const only = <T extends Entity>(r: { entities: Entity[] }, type: T['type']): T => {
  expect(types(r)).toEqual([type]);
  return r.entities[0] as T;
};
/** 선·폴리선의 꼭짓점을 PDF 단위로 */
const pts = (e: Entity): number[][] => {
  const k = (v: number) => Math.round((v / MM) * 1e3) / 1e3 + 0;
  if (e.type === 'LINE') return [e.start, e.end].map((p) => [k(p.x), k(p.y)]);
  return lwVertices(e as LwPolylineEntity).map((v) => [k(v.x), k(v.y)]);
};
const near = (a: number[][], b: number[][], tol = 2e-3) => {
  expect(a.length, JSON.stringify(a)).toBe(b.length);
  a.forEach((p, i) => p.forEach((v, j) => expect(Math.abs(v - b[i]![j]!), `${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`).toBeLessThanOrEqual(tol)));
};
/** 해치가 칠하는 넓이(PDF 단위²) */
const filled = (e: Entity): number => {
  const t = triangulateLoops(hatchLoops(e as HatchEntity, 1e-4));
  let s = 0;
  for (let i = 0; i + 5 < t.length; i += 6) s += Math.abs((t[i + 2]! - t[i]!) * (t[i + 5]! - t[i + 1]!) - (t[i + 4]! - t[i]!) * (t[i + 3]! - t[i + 1]!)) / 2;
  return s / (MM * MM);
};
/** 원을 베지어 넷으로(kappa) */
const circle = (cx: number, cy: number, rx: number, ry = rx, k = 0.5522847498) =>
  `${cx + rx} ${cy} m ${cx + rx} ${cy + k * ry} ${cx + k * rx} ${cy + ry} ${cx} ${cy + ry} c ${cx - k * rx} ${cy + ry} ${cx - rx} ${cy + k * ry} ${cx - rx} ${cy} c ${cx - rx} ${cy - k * ry} ${cx - k * rx} ${cy - ry} ${cx} ${cy - ry} c ${cx + k * rx} ${cy - ry} ${cx + rx} ${cy - k * ry} ${cx + rx} ${cy} c h`;

const FONT = '/Font << /F1 << /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >> >>';

beforeAll(() => {
  vi.stubGlobal('document', { baseURI: pathToFileURL(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')).href });
});
afterAll(() => {
  vi.unstubAllGlobals();
});

describe('761 PDFIMPORT: 자리와 크기', () => {
  it('축척 1에서 1포인트 = 25.4/72 mm, 축척 · 회전 · 삽입점', async () => {
    const data = pdfFile('72 72 m 144 108 l S');
    const a = only<LineEntity>(await read(data), 'LINE');
    expect([a.start.x, a.start.y, a.end.x, a.end.y].map((v) => +v.toFixed(6))).toEqual([25.4, 25.4, 50.8, 38.1]);
    const b = only<LineEntity>(await read(data, { scale: MM * 50, unit: MM, rotation: Math.PI / 2, insert: { x: 1000, y: 2000 } }), 'LINE');
    expect([b.start.x, b.start.y, b.end.x, b.end.y].map((v) => +v.toFixed(4))).toEqual([-270, 3270, -905, 4540]);
    // 선가중치는 종이의 굵기다: 1포인트 = 0.353 mm, 가져오는 축척을 곱하지 않는다
    expect([a.lineweight, b.lineweight]).toEqual([35, 35]);
  });
  it.each([
    [0, [[30, 20], [130, 70]], 400, 300],
    [90, [[20, 370], [70, 270]], 300, 400],
    [180, [[370, 280], [270, 230]], 400, 300],
    [270, [[280, 30], [230, 130]], 300, 400],
  ])('쪽의 /Rotate %d', async (rot, want, w, h) => {
    const r = await go('30 20 m 130 70 l S', { page: `/Rotate ${rot}` });
    near(pts(r.entities[0]!), want as number[][]);
    expect([r.page.width, r.page.height]).toEqual([w, h]);
  });
  it('시작이 0이 아닌 상자와 /CropBox, /UserUnit', async () => {
    const r = await go('150 260 m 250 260 l S', { media: '[100 200 500 500]' });
    near(pts(r.entities[0]!), [[50, 60], [150, 60]]);
    const c = await go('150 260 m 250 260 l S 120 230 m 180 230 l S', { media: '[100 200 500 500]', page: '/CropBox [140 240 400 400] /Rotate 90' });
    // 자른 상자 밖의 선은 보이지 않는다
    expect(c.entities.length).toBe(1);
    near(pts(c.entities[0]!), [[20, 250], [20, 150]]);
    const u = await go('2 w 30 20 m 130 70 l S', { page: '/UserUnit 2' });
    near(pts(u.entities[0]!), [[60, 40], [260, 140]]);
    expect(u.entities[0]!.lineweight).toBe(140);
  });
  it('겹겹의 cm(축척 · 거울 · 기울임)과 q Q', async () => {
    const r = await go('q 2 0 0 2 10 20 cm q -1 0 0 1 50 0 cm 1 0 0.5 1 0 0 cm 10 10 m 20 30 l S Q 5 5 m 6 7 l S Q 1 1 m 2 3 l S');
    // (10,10) → 기울임 (15,10) → 거울 (35,10) → 2배 + (10,20) = (80,40)
    near(pts(r.entities[0]!), [[80, 40], [40, 80]]);
    near(pts(r.entities[1]!), [[20, 30], [22, 34]]);
    near(pts(r.entities[2]!), [[1, 1], [2, 3]]);
  });
  it('폼: /Matrix와 cm이 겹치고 /BBox 밖은 잘린다', async () => {
    const r = await go('q 2 0 0 2 100 50 cm /X1 Do Q', { resources: '/XObject << /X1 5 0 R >>', objects: [['/Type /XObject /Subtype /Form /BBox [0 0 30 30] /Matrix [1 0 0 1 5 5]', '-10 10 m 50 10 l S 40 40 m 50 50 l S']] });
    // 폼 (0,10)–(30,10) → 행렬 (5,15)–(35,15) → 2배 + (100,50)
    expect(types(r)).toEqual(['LINE']);
    near(pts(r.entities[0]!), [[110, 80], [170, 80]]);
  });
});

describe('761 PDFIMPORT: 모양', () => {
  it('네모 · 닫힌 경로 · h 없이 시작으로 돌아온 경로는 닫힌 폴리선', async () => {
    const r = await go('10 20 100 50 re S 0 0 m 10 0 l 10 10 l h S 20 0 m 30 0 l 30 10 l 20 0 l S');
    expect(types(r)).toEqual(['LWPOLYLINE', 'LWPOLYLINE', 'LWPOLYLINE']);
    expect(r.entities.map((e) => (e as LwPolylineEntity).closed)).toEqual([true, true, true]);
    near(pts(r.entities[0]!), [[10, 20], [110, 20], [110, 70], [10, 70]]);
    near(pts(r.entities[2]!), [[20, 0], [30, 0], [30, 10]]);
  });
  it('닫은 뒤 m 없이 이어진 선은 시작점에서 새로 시작한다', async () => {
    const r = await go('10 10 m 50 10 l 50 50 l h 0 100 l S', {}, { join: false });
    near(pts(r.entities.at(-1)!), [[10, 10], [0, 100]]);
  });
  it.each([
    ['kappa 0.5523', 0.5522847498],
    ['kappa 0.5519', 0.551915],
  ])('베지어 넷으로 그린 원은 CIRCLE(%s)', async (_n, k) => {
    const e = only<CircleEntity>(await go(`${circle(120, 80, 60, 60, k)} S`), 'CIRCLE');
    expect(Math.abs(e.center.x / MM - 120)).toBeLessThan(1e-3);
    expect(Math.abs(e.center.y / MM - 80)).toBeLessThan(1e-3);
    expect(Math.abs(e.radius / MM - 60)).toBeLessThan(1e-3);
  });
  it('소수 둘째 자리로 반올림한 원 · 거울과 90°로 돌린 원', async () => {
    const c2 = circle(120.37, 80.91, 17.77).replace(/-?\d+\.\d+/g, (v) => Number(v).toFixed(2));
    const e = only<CircleEntity>(await go(`${c2} S`), 'CIRCLE');
    expect(Math.hypot(e.center.x / MM - 120.37, e.center.y / MM - 80.91)).toBeLessThan(0.01);
    expect(Math.abs(e.radius / MM - 17.77)).toBeLessThan(0.01);
    const m = only<CircleEntity>(await go(`q 0 -2 -2 0 300 280 cm ${circle(50, 60, 20)} S Q`), 'CIRCLE');
    expect([m.center.x, m.center.y, m.radius].map((v) => +(v / MM).toFixed(2))).toEqual([180, 180, 40]);
  });
  it('원이 아닌 것은 원이 되지 않는다', async () => {
    // 가로세로가 1% 다른 타원, 한 축척만 늘인 원, 초타원
    const a = only<EllipseEntity>(await go(`${circle(120, 80, 60, 59.4)} S`), 'ELLIPSE');
    expect(a.ratio).toBeCloseTo(0.99, 4);
    const b = only<EllipseEntity>(await go(`q 1.5 0 0.5 1 0 0 cm ${circle(100, 80, 40)} S Q`), 'ELLIPSE');
    // [1.5 0.5; 0 1]의 특잇값: √((3.5 ± √(3.5² − 4 × 2.25)) / 2)
    const q = (s: number) => Math.sqrt((3.5 + s * Math.sqrt(3.5 ** 2 - 9)) / 2);
    expect(Math.hypot(b.majorAxis.x, b.majorAxis.y) / MM).toBeCloseTo(40 * q(1), 2);
    expect(b.ratio).toBeCloseTo(q(-1) / q(1), 4);
    expect([b.center.x / MM, b.center.y / MM].map((v) => +v.toFixed(2))).toEqual([190, 80]);
    expect(types(await go(`${circle(120, 80, 60, 60, 0.7)} S`))).toEqual(['SPLINE']);
  });
  it('원이 아닌 베지어는 같은 조절점의 SPLINE, 곧은 베지어는 LINE', async () => {
    const e = only<SplineEntity>(await go('0 0 m 10 20 30 20 40 0 c S'), 'SPLINE');
    near(splineCtrl(e).map((p) => [p.x / MM, p.y / MM]), [[0, 0], [10, 20], [30, 20], [40, 0]]);
    near(pts(only<LineEntity>(await go('0 0 m 10 10 20 20 30 30 c S'), 'LINE')), [[0, 0], [30, 30]]);
  });
  it('호와 직선이 이어지면 볼록도 있는 폴리선, 호 하나면 ARC', async () => {
    const k = 0.5522847498 * 10;
    const slot = `20 20 m 60 20 l ${60 + k} 20 70 ${30 - k} 70 30 c 70 ${30 + k} ${60 + k} 40 60 40 c 20 40 l`;
    const r = await go(`${slot} S`);
    const p = only<LwPolylineEntity>(r, 'LWPOLYLINE');
    const vs = lwVertices(p);
    near(vs.map((v) => [v.x / MM, v.y / MM, v.bulge]), [[20, 20, 0], [60, 20, 1], [60, 40, 0], [20, 40, 0]], 1e-3);
    const off = await go(`${slot} S`, {}, { join: false });
    expect(types(off)).toEqual(['LINE', 'ARC', 'LINE']);
    const a = off.entities[1] as ArcEntity;
    expect([a.center.x / MM, a.center.y / MM, a.radius / MM, (a.startAngle * 180) / Math.PI, (a.endAngle * 180) / Math.PI].map((v) => +v.toFixed(2))).toEqual([60, 30, 10, 270, 90]);
    // 시계 방향으로 그린 호도 같은 호(시작과 끝만 바뀐다)
    const cw = only<ArcEntity>(await go(`60 40 m ${60 + k} 40 70 ${30 + k} 70 30 c S`), 'ARC');
    expect([(cw.startAngle * 180) / Math.PI, (cw.endAngle * 180) / Math.PI].map((v) => +v.toFixed(2) % 360)).toEqual([0, 90]);
  });
  it('잘게 나눈 원 · 호는 되살리고, 다각형과 물결은 그대로 둔다', async () => {
    const poly = (n: number, r: number, cx = 150, cy = 150, a0 = 0, sweep = 2 * Math.PI) => Array.from({ length: n + 1 }, (_, i) => [cx + r * Math.cos(a0 + (sweep * i) / n), cy + r * Math.sin(a0 + (sweep * i) / n)].map((v) => v.toFixed(2)).join(' '));
    // 이 앱의 PDF처럼 선분마다 따로 적은 경로
    const segs = (p: string[]) => p.slice(1).map((q, i) => `${p[i]} m ${q} l`).join('\n');
    const c = only<CircleEntity>(await go(`${segs(poly(72, 50))} S`), 'CIRCLE');
    expect(Math.hypot(c.center.x / MM - 150, c.center.y / MM - 150)).toBeLessThan(5e-3);
    expect(Math.abs(c.radius / MM - 50)).toBeLessThan(5e-3);
    const a = only<ArcEntity>(await go(`${segs(poly(18, 50, 150, 150, 0.3, Math.PI / 2))} S`), 'ARC');
    expect(Math.abs(a.radius / MM - 50)).toBeLessThan(0.02);
    expect([a.startAngle, a.endAngle].map((v) => +v.toFixed(2))).toEqual([0.3, 1.87]);
    for (const n of [6, 8, 12, 24]) expect(lwVertices(only<LwPolylineEntity>(await go(`${segs(poly(n, 60))} S`), 'LWPOLYLINE')).length, `${n}각형`).toBe(n);
    const wave = Array.from({ length: 40 }, (_, i) => `${i * 5} ${(100 + 8 * Math.sin(i / 3)).toFixed(2)}`);
    const w = await go(`${wave[0]} m ${wave.slice(1).join(' l ')} l S`);
    // 물결의 꼭짓점은 모두 남는다(호로 묶더라도 꼭짓점에서 0.02 PDF 단위 안)
    const e = only<LwPolylineEntity>(w, 'LWPOLYLINE');
    near([pts(e)[0]!, pts(e).at(-1)!], [[0, 100], [195, 100 + 8 * Math.sin(13)]], 0.01);
  });
  it('폭 0은 가장 가는 선(0.00), 변환이 늘린 폭, 2.11 mm보다 굵은 선은 폭 있는 폴리선', async () => {
    const r = await go('0 w 0 0 m 10 0 l S q 2 0 0 2 0 0 cm 0.5 w 0 10 m 10 10 l S Q 10 w 0 50 m 10 50 l S');
    expect(r.entities.map((e) => e.lineweight).slice(0, 2)).toEqual([0, 35]);
    expect((r.entities[2] as LwPolylineEntity).constantWidth / MM).toBeCloseTo(10, 6);
    expect((await go('0 w 0 0 m 10 0 l S', {}, { lineweights: false })).entities[0]!.lineweight).toBe(-1);
  });
  it('점선은 같은 길이의 선종류로', async () => {
    const r = await go('[6 3] 0 d 0 0 m 100 0 l S [6 3] 0 d 0 10 m 100 10 l S [4] 0 d 0 20 m 100 20 l S [] 0 d 0 30 m 100 30 l S');
    expect(r.entities.map((e) => e.linetype)).toEqual(['PDF_Import', 'PDF_Import', 'PDF_Import2', 'ByLayer']);
    near(r.linetypes.map((l) => l.dashes.map((d) => d / MM)), [[6, -3], [4, -4]]);
    // 50배로 가져와도 무늬는 하나, 선종류 축척이 50 / LTSCALE
    const doc = newDoc();
    doc.header.set('$LTSCALE', 10);
    const b = await read(pdfFile('[6 3] 0 d 0 0 m 100 0 l S'), { scale: MM * 50, unit: MM }, doc);
    near([b.linetypes[0]!.dashes.map((d) => d / MM)], [[6, -3]]);
    expect(b.entities[0]!.ltscale).toBeCloseTo(5, 9);
  });
  it('한 줄로 늘어선 대시의 추정은 켰을 때만', async () => {
    const dash = (y: number, list: number[][]) => list.map(([a, b]) => `${a} ${y} m ${b} ${y} l`).join(' ');
    const src = `${dash(10, [[0, 5], [8, 14], [17, 23], [26, 32], [35, 38]])} S ${dash(50, [[0, 5], [20, 60], [63, 64]])} S`;
    expect((await go(src)).entities.length).toBe(8);
    const r = await go(src, {}, { infer: true });
    expect(r.entities.map((e) => e.linetype)).toEqual(['PDF_Import', 'ByLayer', 'ByLayer', 'ByLayer']);
    near(pts(r.entities[0]!), [[0, 10], [38, 10]]);
    near(r.linetypes.map((l) => l.dashes.map((d) => d / MM)), [[6, -3]]);
  });
  it('대시의 추정은 되풀이가 깨지는 자리에서 끊는다(같은 줄에 이어 그린 다른 점선 · 실선은 따로)', async () => {
    // 틈의 차례대로 놓는다: 선 · 틈 · 선 · 틈 …
    const row = (list: number[]) => {
      let x = 0;
      const o: string[] = [];
      list.forEach((v, i) => {
        if (i % 2 === 0) o.push(`${x} 10 m ${x + v} 10 l`);
        x += v;
      });
      return `${o.join(' ')} S`;
    };
    const read1 = async (list: number[]) => {
      const r = await go(row(list), {}, { infer: true });
      return r.entities.map((e) => [...pts(e).map((p) => p[0]), e.linetype === 'ByLayer' ? '실선' : r.linetypes.find((l) => l.name === e.linetype)!.dashes.map((v) => Math.round((v / MM) * 100) / 100).join(' ')]);
    };
    expect(await read1([3, 1, 3, 1, 3, 20, 3, 1, 3, 1, 3])).toEqual([
      [0, 11, '3 -1'],
      [31, 42, '3 -1'],
    ]);
    expect(await read1([3, 1, 3, 1, 3, 1, 30])).toEqual([
      [0, 11, '3 -1'],
      [12, 42, '실선'],
    ]);
    expect(await read1([10, 1, 1, 1, 10, 1, 1, 1, 10])).toEqual([[0, 36, '10 -1 1 -1']]);
    // 긴 선 · 짧은 선 · 긴 선은 되풀이가 아니다
    expect(await read1([10, 1, 1, 1, 10])).toEqual([
      [0, 10, '실선'],
      [11, 12, '실선'],
      [13, 23, '실선'],
    ]);
  });
});

describe('761 PDFIMPORT: 채움과 자르기', () => {
  it('감김 규칙과 짝홀 규칙의 구멍', async () => {
    const big = '0 0 m 100 0 l 100 100 l 0 100 l h';
    const same = '30 30 m 70 30 l 70 70 l 30 70 l h';
    const back = '30 30 m 30 70 l 70 70 l 70 30 l h';
    const area = async (s: string) => (await go(`0 0 1 rg ${s}`)).entities.reduce((a, e) => a + filled(e), 0);
    expect(await area(`${big} ${same} f`)).toBeCloseTo(10000, 1);
    expect(await area(`${big} ${back} f`)).toBeCloseTo(8400, 1);
    expect(await area(`${big} ${same} f*`)).toBeCloseTo(8400, 1);
    // 걸친 두 네모(겹친 곳 400): 감김 규칙은 겹친 곳도 칠하고, 짝홀 규칙은 비운다. 반대 방향으로 걸치면 감김 규칙도 비운다
    const two = '0 0 60 60 re 40 40 60 60 re';
    expect(await area(`${two} f`)).toBeCloseTo(6800, 1);
    expect(await area(`${two} f*`)).toBeCloseTo(6400, 1);
    expect(await area('0 0 60 60 re 40 40 m 40 100 l 100 100 l 100 40 l h f')).toBeCloseTo(6400, 1);
    // 스스로 걸친 별: 가운데 오각형은 감김 수가 2다
    const star = [0, 2, 4, 1, 3].map((i) => [100 + 80 * Math.sin((i * 2 * Math.PI) / 5), 100 + 80 * Math.cos((i * 2 * Math.PI) / 5)]);
    const path = `${star.map((q, i) => `${q.map((v) => v.toFixed(4)).join(' ')} ${i ? 'l' : 'm'}`).join(' ')} h`;
    // 별 끝까지 R, 오목한 꼭짓점까지 r = R · cos72° / cos36°: 별의 넓이 5Rr·sin36°, 가운데 오각형 (5/2)r²·sin72°
    const d = Math.PI / 180;
    const inner = (80 * Math.cos(72 * d)) / Math.cos(36 * d);
    const whole = 5 * 80 * inner * Math.sin(36 * d);
    expect(await area(`${path} f`)).toBeCloseTo(whole, 0);
    expect(await area(`${path} f*`)).toBeCloseTo(whole - 2.5 * inner ** 2 * Math.sin(72 * d), 0);
  });
  it('원 채움은 볼록도 있는 경계, 색 · 투명도 · 흰색', async () => {
    const r = await go(`1 0 0 rg ${circle(100, 100, 30)} f /G1 gs 0 1 0 rg 0 0 10 10 re f 1 g 0 0 400 300 re f 20 20 10 10 re f`, { resources: '/ExtGState << /G1 << /ca 0.2 /CA 0.5 >> >>' });
    expect(types(r)).toEqual(['HATCH', 'HATCH']);
    expect(filled(r.entities[0]!)).toBeCloseTo(Math.PI * 900, 0);
    expect((r.entities[0] as HatchEntity).paths[0]!.polyline!.verts.length).toBe(6);
    expect(r.entities.map((e) => [e.color.rgb, e.transparency])).toEqual([
      [0xff0000, 128],
      [0x00ff00, 51],
    ]);
    // 쪽 바탕은 세지 않고, 가운데의 흰 네모만 뺀 것으로 센다
    expect(r.skipped.white).toBe(1);
  });
  it('자르기 경로 밖의 것은 나오지 않고 걸친 것은 경계에서 끊긴다', async () => {
    const r = await go('q 50 50 100 100 re W n 0 100 m 200 100 l S 0 10 m 200 10 l S 0 0 1 rg 100 100 200 200 re f 50 50 100 100 re S Q 0 10 m 200 10 l S');
    expect(types(r)).toEqual(['LINE', 'HATCH', 'LWPOLYLINE', 'LINE']);
    near(pts(r.entities[0]!), [[50, 100], [150, 100]]);
    expect(filled(r.entities[1]!)).toBeCloseTo(2500, 1);
    // 자르기 경계 위의 선은 남는다
    near(pts(r.entities[2]!), [[50, 50], [150, 50], [150, 150], [50, 150]]);
    near(pts(r.entities[3]!), [[0, 10], [200, 10]]);
  });
  it('원으로 자르기: 원 · 베지어 · 채움이 경계에서 끊긴다', async () => {
    const r = await go(`q ${circle(100, 100, 50)} W n 0 100 m 200 100 l S ${circle(150, 100, 50)} S 0 0 1 rg 100 0 200 200 re f Q`);
    expect(types(r)).toEqual(['LINE', 'ARC', 'HATCH']);
    near(pts(r.entities[0]!), [[50, 100], [150, 100]], 0.02);
    const a = r.entities[1] as ArcEntity;
    // 반지름이 같은 두 원이 (125, 100 ± 43.30)에서 만난다: 120°에서 240°까지
    expect([a.startAngle, a.endAngle].map((v) => (v * 180) / Math.PI).map((v) => Math.round(v * 10) / 10)).toEqual([120, 240]);
    expect(filled(r.entities[2]!)).toBeCloseTo((Math.PI * 2500) / 2, -1);
  });
  it('짝홀 규칙의 자르기(고리 모양)와 겹친 자르기', async () => {
    const r = await go('q 0 0 100 100 re 40 40 20 20 re W* n 20 0 60 200 re W n 0 50 m 200 50 l S 0 0 1 rg 0 0 100 100 re f Q', {}, { join: false });
    expect(types(r)).toEqual(['LINE', 'LINE', 'HATCH']);
    near(pts(r.entities[0]!), [[20, 50], [40, 50]]);
    near(pts(r.entities[1]!), [[60, 50], [80, 50]]);
    expect(filled(r.entities[2]!)).toBeCloseTo(6000 - 400, 1);
  });
  it('같은 점이 잇달아 적힌 고리도 셈한다', () => {
    const area = (list: number[][]) => list.reduce((sum, l) => sum + l.reduce((t, v, i) => t + (i % 2 ? 0 : v * l[(i + 3) % l.length]! - l[(i + 2) % l.length]! * l[i + 1]!), 0) / 2, 0);
    // 나비 모양(두 세모 넓이 25씩)과, 그 가로지르는 변의 상자 안에 되풀이된 점
    const bow = [0, 0, 10, 10, 10, 0, 0, 10];
    const twice = [0, 0, 10, 10, 10, 10, 10, 0, 0, 10, 0, 10];
    expect(fillRings([bow], false).map((l) => Math.abs(area([l])))).toEqual([25, 25]);
    expect(fillRings([twice], false).map((l) => Math.abs(area([l])))).toEqual([25, 25]);
    expect(() => fillRings([[40, 40, 100, 90, 30, 80, 40, 30, 30, 90, 40, 30, 40, 30]], false)).not.toThrow();
  });
  it('삼각형으로 나눠 칠한 고리 모양은 윤곽으로, 삼각형 구멍은 그대로', async () => {
    // 이 앱의 PDF가 구멍 있는 네모를 적는 꼴: 방향이 섞인 삼각형 여덟
    const o = [[0, 0], [90, 0], [90, 90], [0, 90]];
    const i = [[30, 30], [60, 30], [60, 60], [30, 60]];
    const t: number[][][] = [];
    for (let k = 0; k < 4; k++) t.push([o[k]!, o[(k + 1) % 4]!, i[k]!], k & 1 ? [i[k]!, o[(k + 1) % 4]!, i[(k + 1) % 4]!] : [o[(k + 1) % 4]!, i[k]!, i[(k + 1) % 4]!]);
    const r = await go(`0 0 1 rg ${t.map(([a, b, c]) => `${a!.join(' ')} m ${b!.join(' ')} l ${c!.join(' ')} l h`).join(' ')} f`);
    const h = only<HatchEntity>(r, 'HATCH');
    expect(h.paths.map((p) => p.polyline!.verts.length / 3)).toEqual([4, 4]);
    expect(filled(h)).toBeCloseTo(8100 - 900, 1);
    const hole = only<HatchEntity>(await go('0 0 1 rg 0 0 m 90 0 l 0 90 l h 10 10 m 10 40 l 40 10 l h f'), 'HATCH');
    expect(filled(hole)).toBeCloseTo(4050 - 450, 1);
  });
});

describe('761 PDFIMPORT: 색과 도면층', () => {
  it('회색 · RGB · CMYK, 검정은 색 7, 흰 선은 흰색', async () => {
    const r = await go('0.5 G 0 0 m 9 0 l S 1 0 0 RG 0 1 m 9 1 l S 0 1 0 0 K 0 2 m 9 2 l S 0 0 0 1 K 0 3 m 9 3 l S 1 G 0 4 m 9 4 l S 0 G 0 5 m 9 5 l S');
    const c = r.entities.map((e) => e.color);
    expect(c[0]!.rgb).toBe(0x808080);
    expect(c[1]!.rgb).toBe(0xff0000);
    // 자홍: 빨강이 가장 크고 초록이 가장 작다(값은 해석기의 CMYK 바꿈)
    expect((c[2]!.rgb! >> 16) - ((c[2]!.rgb! >> 8) & 255)).toBeGreaterThan(150);
    expect(c[3]).toEqual({ aci: 7 });
    expect(c[4]!.rgb).toBe(0xffffff);
    expect(c[5]).toEqual({ aci: 7 });
  });
  const OCG: Pdf = {
    catalog: '/OCProperties << /OCGs [5 0 R 6 0 R] /D << /Order [5 0 R 6 0 R] /OFF [6 0 R] >> >>',
    resources: '/Properties << /MC0 5 0 R /MC1 6 0 R >>',
    objects: ['<< /Type /OCG /Name (Wall) >>', '<< /Type /OCG /Name (Hidden/x) >>'],
  };
  it('PDF 도면층은 PDF_이름으로, 꺼진 도면층의 것은 빼고 센다', async () => {
    const src = '/OC /MC0 BDC 0 0 m 10 0 l S EMC /OC /MC1 BDC 0 5 m 10 5 l S 0 6 m 10 6 l S EMC 0 9 m 10 9 l S';
    const r = await go(src, OCG, { pdfLayers: false, ocgLayers: true });
    expect(r.entities.map((e) => e.layer)).toEqual(['PDF_Wall', 'PDF_Geometry']);
    expect(r.skipped.off).toBe(2);
    expect((await go(src, OCG)).entities.map((e) => e.layer)).toEqual(['PDF_Geometry', 'PDF_Geometry']);
    expect((await go(src, OCG, { pdfLayers: false, currentLayer: 'A' })).entities.map((e) => e.layer)).toEqual(['A', 'A']);
  });
  it('이미지 · 무늬 채우기 · 음영은 세고, 가림막 묶음의 내용은 그리지 않는다', async () => {
    const r = await go('q 100 0 0 50 10 10 cm /I1 Do Q /Pattern cs /P1 scn 0 0 10 10 re f 0 0 1 rg /S1 sh /G1 gs 0 20 10 10 re f', {
      resources: '/XObject << /I1 5 0 R >> /Pattern << /P1 6 0 R >> /Shading << /S1 << /ShadingType 2 /ColorSpace /DeviceRGB /Coords [0 0 1 0] /Function << /FunctionType 2 /Domain [0 1] /C0 [1 0 0] /C1 [0 0 1] /N 1 >> >> >> /ExtGState << /G1 << /SMask << /Type /Mask /S /Luminosity /G 7 0 R >> >> >>',
      objects: [
        ['/Type /XObject /Subtype /Image /Width 1 /Height 1 /BitsPerComponent 8 /ColorSpace /DeviceRGB', 'abc'],
        ['/Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 5 5] /XStep 5 /YStep 5 /Resources << >>', '0 0 m 5 5 l S 1 1 2 2 re f'],
        ['/Type /XObject /Subtype /Form /BBox [0 0 400 300] /Group << /S /Transparency /CS /DeviceGray >>', '1 g 0 0 200 200 re f 0 0 m 9 9 l S'],
      ],
    });
    expect(types(r)).toEqual(['HATCH']);
    expect([r.skipped.images, r.skipped.patterns]).toEqual([1, 2]);
  });
});

describe('761 PDFIMPORT: 글', () => {
  it('자리 · 대문자 높이 · 색 · 글꼴', async () => {
    const r = await go('BT /F1 20 Tf 1 0 0 rg 50 60 Td (Wall) Tj ET', { resources: FONT });
    const t = only<TextEntity>(r, 'TEXT');
    expect(t.text).toBe('Wall');
    expect([t.insert.x / MM, t.insert.y / MM].map((v) => +v.toFixed(4))).toEqual([50, 60]);
    // TEXT의 높이는 대문자 높이다: Arial 1467/2048 em
    expect(t.height / MM).toBeCloseTo((20 * 1467) / 2048, 4);
    expect(t.color.rgb).toBe(0xff0000);
    expect(t.style).toBe('PDF_Arial');
    expect(r.styles).toEqual([{ name: 'PDF_Arial', font: { family: 'Arial', bold: false, italic: false } }]);
  });
  it('Tm의 축척 · 회전 · 기울임 · 거울, Tz, Ts, cm', async () => {
    const at = async (s: string) => only<TextEntity>(await go(s, { resources: FONT }), 'TEXT');
    const cap = 1467 / 2048;
    const a = await at('BT /F1 1 Tf 12 0 0 12 10 20 Tm (A) Tj ET');
    expect([a.height / MM / cap, a.widthFactor]).toEqual([expect.closeTo(12, 4), 1]);
    const b = await at('q 0 2 -2 0 100 100 cm BT /F1 10 Tf 5 3 Td (A) Tj ET Q');
    expect([b.insert.x / MM, b.insert.y / MM, b.rotation, b.height / MM / cap].map((v) => +v.toFixed(3))).toEqual([94, 110, 1.571, 20]);
    const c = await at('BT /F1 1 Tf 18 0 0 12 10 20 Tm (A) Tj ET');
    expect([c.height / MM / cap, c.widthFactor]).toEqual([expect.closeTo(12, 4), expect.closeTo(1.5, 5)]);
    const d = await at('BT /F1 10 Tf 80 Tz 4 Ts 10 20 Td (A) Tj ET');
    expect([d.widthFactor, d.insert.y / MM]).toEqual([expect.closeTo(0.8, 5), expect.closeTo(24, 4)]);
    const e = await at('BT /F1 10 Tf 1 0 0.26794919 1 10 20 Tm (A) Tj ET');
    expect([(e.oblique * 180) / Math.PI, e.height / MM / cap]).toEqual([expect.closeTo(15, 3), expect.closeTo(10, 4)]);
    const f = await at('q 1 0 0 -1 0 300 cm BT /F1 10 Tf 10 20 Td (A) Tj ET Q');
    expect([f.generation, f.rotation, f.insert.y / MM]).toEqual([4, 0, expect.closeTo(280, 4)]);
  });
  it('줄 묶음: 짧은 커닝은 붙이고, 낱말 틈은 빈칸, 큰 틈과 다른 줄은 나눈다', async () => {
    const r = await go('BT /F1 10 Tf 12 TL 10 50 Td [(W) 40 (all) -300 (A) -3000 (B)] TJ T* (next) Tj ET BT /F1 10 Tf 10 90 Td (one ) Tj ( two) Tj ET', { resources: FONT });
    expect(r.entities.map((e) => (e as TextEntity).text)).toEqual(['Wall A', 'B', 'next', 'one  two']);
    // Helvetica 폭: W 944, a 556, l 222, A 667
    const x = r.entities.map((e) => (e as TextEntity).insert.x / MM);
    expect(x[1]).toBeCloseTo(10 + (944 - 40 + 556 + 222 * 2 + 300 + 667 + 3000) / 100, 3);
    expect((r.entities[2] as TextEntity).insert.y / MM).toBeCloseTo(38, 4);
  });
  it('글자 간격은 폭 비율로 옮긴다', async () => {
    const t = only<TextEntity>(await go('BT /F1 10 Tf 1 Tc 10 50 Td (AAAA) Tj ET', { resources: FONT }), 'TEXT');
    expect(t.text).toBe('AAAA');
    // 네 글자 26.68 + 사이 셋 3
    expect(t.widthFactor).toBeCloseTo((26.68 + 3) / 26.68, 4);
  });
  it('보이지 않는 글(방식 3)은 세고, 켜면 가져온다. %%는 제어 글자가 되지 않는다', async () => {
    const src = 'BT /F1 10 Tf 3 Tr 10 50 Td (OCR) Tj 0 Tr 0 20 Td (5%%c) Tj ET';
    const r = await go(src, { resources: FONT });
    expect(r.entities.map((e) => (e as TextEntity).text)).toEqual(['5%%%%%%c']);
    expect(r.skipped.invisible).toBe(1);
    expect((await go(src, { resources: FONT }, { hidden: true })).entities.length).toBe(2);
  });
  const CID = (extra: string): Pdf => ({
    resources: `/Font << /F1 << /Type /Font /Subtype /Type0 /BaseFont /ABCDEF+MalgunGothic /Encoding /Identity-H /DescendantFonts [<< /Type /Font /Subtype /CIDFontType2 /BaseFont /ABCDEF+MalgunGothic /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /DW 1000 /FontDescriptor << /Type /FontDescriptor /FontName /ABCDEF+MalgunGothic /Flags 4 /FontBBox [0 -200 1000 900] /ItalicAngle 0 /Ascent 900 /Descent -200 /CapHeight 733 /StemV 80 >> >>] ${extra} >> >>`,
    objects: [['', '/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CMapName /X def /CMapType 2 def 1 begincodespacerange <0000> <FFFF> endcodespacerange 2 beginbfchar <0001> <BCBD> <0002> <CCB4> endbfchar endcmap end end']],
  });
  it('한글: ToUnicode가 있으면 글, 없으면 넣지 않고 센다', async () => {
    const r = await go('BT /F1 10 Tf 10 50 Td <00010002> Tj ET', CID('/ToUnicode 5 0 R'));
    const t = only<TextEntity>(r, 'TEXT');
    expect([t.text, t.style, t.height / MM]).toEqual(['벽체', 'PDF_맑은 고딕', expect.closeTo(7.33, 4)]);
    const n = await go('BT /F1 10 Tf 10 50 Td <00410042> Tj ET', CID(''));
    expect(types(n)).toEqual([]);
    expect(n.skipped.unreadable).toBe(1);
  });
});

describe('761 PDFIMPORT: 이 앱이 만든 PDF를 되가져오기', () => {
  /** 도면(210 × 297 용지 크기 × n)을 1:n으로 PDF에 쓰고 축척 n으로 되가져온다 */
  async function trip(n: number, list: Entity[], opt: Partial<PdfImportOptions> = {}) {
    const doc = createNewDocument('metric');
    const ms = doc.blocks.get(MODEL_SPACE)!;
    for (const e of list) ms.entities.push(e);
    const st = new DocState(1, doc, 't.dwg', 0, 0);
    st.session = new EditSession(doc, () => {});
    const sc = buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) });
    st.addScene({ upload: () => ({}), dispose: () => {} } as never, { list: sc.list, styles: sc.styles.specs, layers: sc.layers, layerIndex: [...sc.layerIndex], warnings: sc.warnings, ms: 0 }, MODEL_SPACE);
    const page = modelPage(st, [0, 0, 210 * n, 297 * n], 210 * PT_PER_MM, 297 * PT_PER_MM, PT_PER_MM / n, PT_PER_MM, { lineweights: true })!;
    const data = new Uint8Array(await (await pdfDocument([page], 't')).arrayBuffer());
    return await read(data, { scale: MM * n, unit: MM, ...opt });
  }
  it.each([1, 50])('1:%d — 선 · 원 · 호 · 볼록도 폴리선 · 해치', async (n) => {
    const h = createHatch(newDoc(), [[0, 0, 40, 40], [10, 10, 25, 20]].map(([x0, y0, x1, y1]) => ({ flags: 3, polyline: { closed: true, verts: [x0!, y0!, 0, x1!, y0!, 0, x1!, y1!, 0, x0!, y1!, 0].map((v, i) => (i % 3 === 2 ? 0 : (v + 120) * n)) } })) as never, { pattern: 'SOLID' });
    h.handle = 'F0';
    const r = await trip(n, [
      line(10.123 * n, 20.456 * n, 110.789 * n, 45.321 * n),
      circleEntity(60.3 * n, 90.7 * n, 25.4 * n),
      arc(150 * n, 60 * n, 20 * n, 30, 200),
      lw([[20 * n, 200 * n], [80 * n, 200 * n, 1], [80 * n, 230 * n], [20 * n, 230 * n]], true),
      h,
    ]);
    expect(types(r)).toEqual(['LINE', 'CIRCLE', 'ARC', 'LWPOLYLINE', 'HATCH']);
    const [l, c, a, p, f] = r.entities as [LineEntity, CircleEntity, ArcEntity, LwPolylineEntity, HatchEntity];
    // 좌표는 소수 둘째 자리 포인트(반 자리 = 0.0018 mm)로 적히므로 종이에서 0.0025 mm 안, 1:50이면 도면에서 0.125 안
    const same = (got: number[], want: number[]) => got.forEach((v, i) => expect(Math.abs(v / n - want[i]!), `${got} ≠ ${want}`).toBeLessThan(0.0025));
    same([l.start.x, l.start.y, l.end.x, l.end.y], [10.123, 20.456, 110.789, 45.321]);
    same([c.center.x, c.center.y, c.radius], [60.3, 90.7, 25.4]);
    same([a.center.x, a.center.y, a.radius], [150, 60, 20]);
    expect([a.startAngle, a.endAngle].map((v) => +((v * 180) / Math.PI).toFixed(1))).toEqual([30, 200]);
    const vs = lwVertices(p);
    same(vs.flatMap((v) => [v.x, v.y]), [20, 200, 80, 200, 80, 230, 20, 230]);
    expect(vs.map((v) => +v.bulge.toFixed(3))).toEqual([0, 1, 0, 0]);
    expect(p.closed).toBe(true);
    // 삼각형으로 나뉘어 적힌 해치가 구멍 있는 고리 둘로 돌아온다
    expect(f.paths.map((q) => q.polyline!.verts.length / 3).sort()).toEqual([4, 4]);
    expect((filled(f) * MM * MM) / (n * n)).toBeCloseTo(1600 - 150, 0);
    // 선가중치는 종이의 굵기 그대로
    expect([l, c, a, p].map((e) => e.lineweight)).toEqual([25, 25, 25, 25]);
  });
  it('축척과 자리를 바꿔도 원은 원으로 돌아온다(좌표 반올림에 답이 갈리지 않는다)', async () => {
    const list: Entity[] = [];
    // 반지름 1 ~ 60 mm, 자리는 소수 자리가 고루 흩어지게
    for (let i = 0; i < 30; i++) list.push(circleEntity(70 + ((i * 37.137) % 70), 70 + ((i * 53.719) % 150), 1 + i * 2.03));
    for (const n of [1, 7, 50]) {
      const r = await trip(n, list.map((e) => circleEntity((e as CircleEntity).center.x * n, (e as CircleEntity).center.y * n, (e as CircleEntity).radius * n)));
      expect(types(r), `1:${n}`).toEqual(list.map(() => 'CIRCLE'));
      r.entities.forEach((e, i) => expect(Math.abs((e as CircleEntity).radius / n - (list[i] as CircleEntity).radius)).toBeLessThan(0.003));
    }
  });
  it('검색용 숨은 글은 켜면 같은 자리 · 높이의 문자로', async () => {
    const t = { ...line(0, 0, 0, 0), type: 'TEXT', insert: { x: 1000, y: 2000, z: 0 }, height: 250, text: 'Hall 12', rotation: 0.5, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 } as unknown as Entity;
    const r = await trip(50, [t], { hidden: true, geometry: false, fills: false });
    const got = only<TextEntity>(r, 'TEXT');
    expect([got.text, got.color.aci, got.widthFactor]).toEqual(['Hall 12', 7, 1]);
    expect([got.insert.x, got.insert.y, got.height].map((v, i) => Math.abs(v - [1000, 2000, 250][i]!) < 0.125)).toEqual([true, true, true]);
    expect(got.rotation).toBeCloseTo(0.5, 4);
  });
});

describe('763 PDFIMPORT: 선만으로 된 무늬 타일은 선으로 되풀이한다', () => {
  const tile = (body: string, o: { box?: string; step?: string; more?: string; paint?: number } = {}): [string, string] => {
    const [x, y] = (o.step ?? '5 5').split(' ');
    return [`/Type /Pattern /PatternType 1 /PaintType ${o.paint ?? 1} /TilingType 1 /BBox [${o.box ?? '0 0 5 5'}] /XStep ${x} /YStep ${y} /Resources << >> ${o.more ?? ''}`, body];
  };
  const fill = async (content: string, t: [string, string], more: Pdf = {}) =>
    await go(content, { resources: '/Pattern << /P1 5 0 R >> /ColorSpace << /U [/Pattern /DeviceRGB] >> /XObject << /X1 6 0 R >>', objects: [t, ...(more.objects ?? [])], ...(more.page ? { page: more.page } : {}) });
  /** 끝점(왼쪽부터) · 자리 차례로 */
  const lines = (r: { entities: Entity[] }) =>
    r.entities
      .map((e) => pts(e).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]!))
      .sort((a, b) => a[0]![0]! - b[0]![0]! || a[0]![1]! - b[0]![1]!)
      .flat();

  it('칸마다 토막 나지 않은 온 선이 칠한 자리로 잘려 나온다', async () => {
    const r = await fill('/Pattern cs /P1 scn 10 20 20 10 re f', tile('2 w 1 0 0 RG 0 0 m 5 5 l S'));
    expect(new Set(types(r))).toEqual(new Set(['LINE']));
    // y = x + 5k 가운데 네모 [10, 30] × [20, 30]을 지나는 것(귀퉁이만 스치는 것 빼고)
    near(lines(r), [[10, 20], [20, 30], [10, 25], [15, 30], [15, 20], [25, 30], [20, 20], [30, 30], [25, 20], [30, 25]]);
    expect(r.entities.every((e) => e.color.rgb === 0xff0000 && e.lineweight === 70)).toBe(true);
    expect(r.skipped.patterns).toBe(0);
  });

  it('무늬 행렬 · 음의 간격 · 색 없는 타일 · 상자로 자른 선', async () => {
    // 행렬은 쪽의 처음 좌표에 기댄다(cm을 따르지 않는다). 선은 타일 상자 밖까지 그어도 상자에서 잘린다
    const r = await fill('q 1 0 0 1 100 0 cm /U cs 0 0 1 /P1 scn 0 0 20 30 re f Q', tile('q 0 0 5 10 re W n 0.5 w -3 5 m 9 5 l S Q', { box: '0 0 5 10', step: '-5 10', paint: 2, more: '/Matrix [2 0 0 1 0 2]' }));
    near(lines(r), [[100, 7], [120, 7], [100, 17], [120, 17], [100, 27], [120, 27]]);
    expect(r.entities.every((e) => e.color.rgb === 0x0000ff)).toBe(true);
    // 간격이 상자보다 크면 그만큼 빈다
    const gap = await fill('/Pattern cs /P1 scn 0 0 24 4 re f', tile('0 2 m 5 2 l S', { step: '10 10' }));
    near(lines(gap), [[0, 2], [5, 2], [10, 2], [15, 2], [20, 2], [24, 2]]);
  });

  it('구멍이 있는 자리 · 자르기 경로 · 폼의 좌표 · 테두리', async () => {
    const h = tile('0 2 m 5 2 l S');
    // 짝홀: 가운데 네모는 비고, 밖의 자르기가 오른쪽을 자른다
    const r = await fill('0 0 25 10 re W n /Pattern cs /P1 scn 0 0 30 5 re 10 0 10 5 re f*', h);
    near(lines(r), [[0, 2], [10, 2], [20, 2], [25, 2]]);
    // 폼 안의 무늬는 폼의 좌표에 기댄다
    const f = await fill('q 1 0 0 1 100 50 cm /X1 Do Q', h, { objects: [['/Type /XObject /Subtype /Form /BBox [0 0 50 50] /Matrix [2 0 0 2 0 0] /Resources << /Pattern << /P1 5 0 R >> >>', '/Pattern cs /P1 scn 0 0 10 5 re f']] });
    near(lines(f), [[100, 54], [120, 54]]);
    // 칠하고 긋기: 테두리는 그대로
    const b = await fill('/Pattern cs /P1 scn 0 0 10 5 re B', h);
    expect(types(b)).toEqual(['LINE', 'LWPOLYLINE']);
    expect(b.skipped.patterns).toBe(0);
  });

  it('선만이 아닌 타일 · 너무 촘촘한 타일은 전처럼 세기만 한다', async () => {
    for (const body of ['0 0 m 5 5 l S 1 1 2 2 re f', '0 0 m 1 4 4 1 5 5 c S', '[1 1] 0 d 0 0 m 5 5 l S', '0 0 3 3 re W n 0 0 m 5 5 l S']) {
      const r = await fill('/Pattern cs /P1 scn 0 0 20 20 re f', tile(body));
      expect([body, r.entities.length, r.skipped.patterns]).toEqual([body, 0, 1]);
    }
    const fine = await fill('/Pattern cs /P1 scn 0 0 200 200 re f', tile('0 0 m 0.01 0.01 l S', { box: '0 0 0.01 0.01', step: '0.01 0.01' }));
    expect([fine.entities.length, fine.skipped.patterns]).toEqual([0, 1]);
    // 무늬로 긋는 선은 아직 세기만 한다
    const s = await fill('/Pattern CS /P1 SCN 0 0 m 20 20 l S', tile('0 0 m 5 5 l S'));
    expect([s.entities.length, s.skipped.patterns]).toEqual([0, 1]);
  });

  it('칸마다 놓은 모형과 같다(무작위 타일)', () => {
    let seed = 763;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let n = 0; n < 60; n++) {
      const g = () => Math.floor(rnd() * 5) * 2;
      const t: Tile = {
        m: rnd() < 0.5 ? [1, 0, 0, 1, 3, 4] : [0.6, 0.8, -0.8, 0.6, 1, 2],
        bbox: [0, 0, 8, 8],
        xstep: rnd() < 0.7 ? 8 : 11,
        ystep: 8,
        lines: Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => ({ x0: g(), y0: g(), x1: g(), y1: g(), rgb: 0, width: 1, alpha: 1, cap: 0 })).filter((l) => l.x0 !== l.x1 || l.y0 !== l.y1),
      };
      const box = [0, 0, 40, 30];
      const got = repeatTile(t, box, 1e6)!.runs.flatMap((r) => r.subpaths.map((p) => [p.x0, p.y0, p.segs[0]!.x, p.segs[0]!.y] as const));
      const off = (x: number, y: number, l: readonly [number, number, number, number]) => {
        const [dx, dy] = [l[2] - l[0], l[3] - l[1]];
        const k = Math.max(0, Math.min(1, ((x - l[0]) * dx + (y - l[1]) * dy) / (dx * dx + dy * dy)));
        return Math.hypot(x - l[0] - k * dx, y - l[1] - k * dy);
      };
      const at = (x: number, y: number): [number, number] => [t.m[0] * x + t.m[2] * y + t.m[4], t.m[1] * x + t.m[3] * y + t.m[5]];
      const placed: [number, number, number, number][] = [];
      for (let i = -12; i <= 12; i++) for (let j = -12; j <= 12; j++) for (const l of t.lines) placed.push([...at(l.x0 + i * t.xstep, l.y0 + j * t.ystep), ...at(l.x1 + i * t.xstep, l.y1 + j * t.ystep)]);
      // 자리 안의 모든 칸 선이 결과 위에 있고, 결과는 칸 선 위에만 있다
      let miss = 0;
      const inside = (x: number, y: number) => x >= 0 && x <= 40 && y >= 0 && y <= 30;
      for (const p of placed) for (const k of [0.1, 0.5, 0.9]) {
        const [x, y] = [p[0] + (p[2] - p[0]) * k, p[1] + (p[3] - p[1]) * k];
        if (inside(x, y) && !got.some((l) => off(x, y, l) < 1e-6)) miss++;
      }
      for (const l of got) for (let k = 0.05; k < 1; k += 0.1) {
        const [x, y] = [l[0] + (l[2] - l[0]) * k, l[1] + (l[3] - l[1]) * k];
        if (inside(x, y) && !placed.some((q) => off(x, y, q) < 1e-6)) miss++;
      }
      // 같은 직선 위에서 닿는 토막이 남지 않는다
      const ends = got.flatMap((l, i) => got.map((q, j) => i !== j && Math.hypot(l[2] - q[0], l[3] - q[1]) < 1e-6 && Math.abs((l[2] - l[0]) * (q[3] - q[1]) - (l[3] - l[1]) * (q[2] - q[0])) < 1e-6)).filter(Boolean).length;
      expect([n, miss, ends]).toEqual([n, 0, 0]);
    }
  });

  it('가져온 무늬선을 PDF로 내보내 되가져와도 같은 선이다', async () => {
    const r = await fill('/Pattern cs /P1 scn 10 20 60 40 re f', tile('0 0 m 5 5 l S', { step: '20 20', box: '0 0 20 20' }));
    const doc = createNewDocument('metric');
    for (const e of r.entities) doc.blocks.get(MODEL_SPACE)!.entities.push(e);
    const st = new DocState(1, doc, 't.dwg', 0, 0);
    st.session = new EditSession(doc, () => {});
    const sc = buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) });
    st.addScene({ upload: () => ({}), dispose: () => {} } as never, { list: sc.list, styles: sc.styles.specs, layers: sc.layers, layerIndex: [...sc.layerIndex], warnings: sc.warnings, ms: 0 }, MODEL_SPACE);
    const page = modelPage(st, [0, 0, 210, 297], 210 * PT_PER_MM, 297 * PT_PER_MM, PT_PER_MM, PT_PER_MM, { lineweights: true })!;
    const back = await read(new Uint8Array(await (await pdfDocument([page], 't')).arrayBuffer()), { scale: MM, unit: MM });
    expect(r.entities.length).toBeGreaterThan(4);
    near(lines(back), lines(r), 0.02);
  });
});
