/**
 * 776차: 돌출 방향을 (0, 0, −1)로 적은 글자 · 솔리드 · 꽉 찬 해치도 위로 적은 것과 같은 그림이면 비교가 차이로 세지 않는다. 같은 그림인지는 앱이 그린
 * 글자 획 · 면 · 고도로 정한다. 같은 원을 다른 곳에서 돌기 시작한 해치 경계도 같다
 */
import { describe, expect, it } from 'vitest';
import { expandDisplayList } from '../../src/app/pick';
import type { CadDocument, Entity, HatchEdge, HatchPatternLine } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { packEdges } from '../../src/core/hatchedges';
import { packBulge } from '../../src/core/lwpoly';
import { compareDrawings } from '../../src/edit/compare/match';
import { type CompareOptions, DEFAULT_OPTIONS, PROP_THICKNESS } from '../../src/edit/compare/signature';
import { findPattern, patternLines } from '../../src/edit/hatch';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { Doc, P } from './make';

const te = new TextEngine(null);
const DOWN = P(0, 0, -1);
const OPT: CompareOptions = { ...DEFAULT_OPTIONS, hatch: true };
const { PI } = Math;

function docOf(e: Entity[], start = 0x100): CadDocument {
  const d = new Doc(start);
  for (const x of e) d.add(structuredClone(x));
  return d.doc;
}
const differs = (a: CadDocument, b: CadDocument, opt = OPT): boolean => {
  const r = compareDrawings(a, b, opt);
  return r.onlyCurrent.length + r.onlyCompare.length > 0;
};
/** 어느 쪽을 현재 도면으로 두어도 같은 답 */
function same(x: Entity, y: Entity, opt?: CompareOptions): boolean {
  const [a, b] = [docOf([x]), docOf([y], 0x900)];
  const r = !differs(a, b, opt);
  expect(!differs(b, a, opt)).toBe(r);
  return r;
}
const own = (type: string, over: object): Entity => ({ type, ...entityDefaults(), layer: '0', ...over }) as unknown as Entity;
const text = (x: number, y: number, over: object = {}): Entity => own('TEXT', { insert: P(x, y, 3), text: 'Ag1', height: 4, rotation: 0.3, widthFactor: 1.2, oblique: 0.2, generation: 0, halign: 0, valign: 0, style: 'Standard', ...over });
const solid = (pts: [number, number][], z = 0, over: object = {}): Entity => own('SOLID', { invisibleEdges: 0, points: pts.map(([x, y]) => P(x, y, z)), ...over });
const hatch = (paths: object[], over: object = {}): Entity => own('HATCH', { paths: paths.map((p) => ({ flags: 1, ...p })), patternName: 'SOLID', solid: true, associative: false, hatchStyle: 0, patternType: 1, patternAngle: 0, patternScale: 1, patternDouble: false, patternLines: [], seedPoints: [], elevation: 0, ...over });
type Q = [number, number, number?];
const ring = (vs: Q[]) => ({ flags: 2, polyline: { closed: true, hasBulge: true, verts: packBulge(vs.map(([x, y, bulge = 0]) => ({ x, y, bulge }))) } });
const edges = (...l: object[]) => ({ edgeData: packEdges(l as HatchEdge[]) });
const arc = (x: number, y: number, radius: number, startAngle: number, endAngle: number, ccw = true) => ({ type: 'arc', center: { x, y }, radius, startAngle, endAngle, ccw });
const ell = (x: number, y: number, mx: number, my: number, startAngle: number, endAngle: number, ccw = true) => ({ type: 'ellipse', center: { x, y }, majorAxis: { x: mx, y: my }, ratio: 0.4, startAngle, endAngle, ccw });
const seg = (a: Q, b: Q) => ({ type: 'line', start: { x: a[0], y: a[1] }, end: { x: b[0], y: b[1] } });

describe('돌출 방향 (0, 0, −1)로 적은 글자', () => {
  it('같은 그림일 때만 같다: X · 높이 · 회전의 부호와 거꾸로 쓰기를 하나씩 틀리게 적어 그린 것과 견준다', () => {
    /** 그린 획(차례와 상관없이)과 놓인 높이 */
    const drawn = (e: Entity): string => {
      const g = expandDisplayList(buildSpace(docOf([e]), MODEL_SPACE, { text: te }).list);
      const at = (i: number) => `${Math.round(g.segs[i]! * 100) / 100 + 0},${Math.round(g.segs[i + 1]! * 100) / 100 + 0}`;
      const segs = Array.from({ length: g.segs.length / 4 }, (_, i) => [at(i * 4), at(i * 4 + 2)].sort().join(' '));
      const z = (e as { insert: { z: number } }).insert.z * (e.extrusion?.z ?? 1);
      return `${segs.length > 5 && segs.sort().join(';')}|${z}`;
    };
    const bad: string[] = [];
    const seen = { same: 0, diff: 0 };
    const ALIGN = [[0, 0], [1, 0], [2, 3], [4, 0], [0, 2], [3, 0], [5, 0]] as const;
    for (const [halign, valign] of ALIGN)
      for (const generation of [0, 2, 4]) {
        for (let miss = 0; miss < 5; miss++) {
          const put = (sx: number, sz: number, r: number, gen: number, over: object = {}) => {
            const [a, b] = [P(sx * 20, 8, sz * 3), P(sx * 41, 15, sz * 3)];
            return text(0, 0, { insert: a, ...(halign || valign ? { alignPoint: b } : {}), rotation: r * 0.3, generation: gen, halign, valign, ...over });
          };
          const x = put(1, 1, 1, generation);
          const y = put(miss === 1 ? 1 : -1, miss === 2 ? 1 : -1, miss === 3 ? 1 : -1, miss === 4 ? generation : generation ^ 2, { extrusion: DOWN });
          const want = drawn(x) === drawn(y);
          seen[want ? 'same' : 'diff']++;
          // 맞춘 글은 회전을 적은 값과 상관없이 두 점을 따라 그리지만, 비교는 적은 회전도 본다(전부터)
          const looser = want && miss === 3;
          if (!looser && same(x, y) !== want) bad.push(`${want} 정렬 ${halign},${valign} 거꾸로 ${generation} 틀린 것 ${miss}`);
        }
      }
    expect(bad).toEqual([]);
    expect([seen.same >= 19, seen.diff >= 60]).toEqual([true, true]);
  });

  it('세로 글꼴은 거꾸로 쓸 수 없어 적은 그대로 본다', () => {
    const [a, b] = [docOf([text(9, 5, { generation: 2 })]), docOf([text(-9, 5, { insert: P(-9, 5, -3), rotation: -0.3, extrusion: DOWN })], 0x900)];
    expect(differs(a, b)).toBe(false);
    for (const d of [a, b]) d.textStyles.set('STANDARD', { name: 'Standard', handle: '11', flags: 4, height: 0, widthFactor: 1, oblique: 0, generation: 0, lastHeight: 2.5, font: 'txt.shx', bigFont: '' });
    expect(differs(a, b)).toBe(true);
    expect(differs(b, b)).toBe(false);
  });
});

describe('돌출 방향 (0, 0, −1)로 적은 면', () => {
  const S: [number, number][] = [[2, 1], [9, 2], [3, 8], [10, 9]];
  const flip = (l: [number, number][]) => l.map(([x, y]): [number, number] => [-x, y]);

  it('솔리드는 X와 높이의 부호가 반대면 같다. 둘 다 두께가 있으면 뻗는 쪽이 달라 다르다', () => {
    const y = (z: number, over: object = {}) => solid(flip(S), z, { extrusion: DOWN, ...over });
    expect([same(solid(S, 5), y(-5)), same(solid(S, 5), y(5)), same(solid(S, 5), solid(S, -5, { extrusion: DOWN }))]).toEqual([true, false, false]);
    expect([same(solid(S, 5, { thickness: 2 }), y(-5, { thickness: 2 })), same(solid(S, 5, { thickness: 2 }), y(-5)), same(y(-5, { thickness: 2 }), y(-5, { thickness: 2 }))]).toEqual([false, true, true]);
    expect(same(solid(S, 5, { thickness: 2 }), y(-5), { ...OPT, props: PROP_THICKNESS })).toBe(false);
    // 적은 꼴이 같은 것 · 조금 기운 것도 전처럼
    expect([same(y(-5), y(-5)), same(y(-5), y(-5, { extrusion: P(0.001, 0, -1) })), same(solid(S, 5), y(-5, { extrusion: P(0.001, 0, -1) }))]).toEqual([true, false, false]);
  });

  it('꽉 찬 해치는 경계의 꼴마다(폴리선 · 선과 호 · 타원 · 스플라인) 뒤집어 적은 것과 같고, 경계가 다르면 다르다', () => {
    const spl = (s: number) => ({ type: 'spline', degree: 2, rational: false, periodic: false, knots: [0, 0, 0, 1, 1, 1], controlPoints: [{ x: 0, y: 0 }, { x: s * 5, y: 9 }, { x: s * 10, y: 0 }] });
    const PAIRS: Record<string, [object, object, object]> = {
      폴리선: [ring([[0, 0, 0.5], [10, 0], [8, 7]]), ring([[0, 0, -0.5], [-10, 0], [-8, 7]]), ring([[0, 0, 0.5], [-10, 0], [-8, 7]])],
      '선과 호': [edges(seg([5, 0], [0, 0]), arc(0, 0, 5, 0, PI / 2), seg([0, 0], [0, 5])), edges(seg([-5, 0], [0, 0]), arc(0, 0, 5, PI / 2, PI, false), seg([0, 0], [0, 5])), edges(seg([-5, 0], [0, 0]), arc(0, 0, 5, 0, PI / 2, false), seg([0, 0], [0, 5]))],
      원: [edges(arc(7, 3, 4, 0, 2 * PI)), edges(arc(-7, 3, 4, 0, 2 * PI)), edges(arc(7, 3, 4, 0, 2 * PI))],
      '온 타원': [edges(ell(7, 3, 6, 1, 0, 2 * PI)), edges(ell(-7, 3, 6, -1, 0, 2 * PI)), edges(ell(-7, 3, 6, 1, 0, 2 * PI))],
      '타원 호': [edges(ell(7, 3, 6, 1, 0.4, 2)), edges(ell(-7, 3, -6, 1, -2, -0.4, false)), edges(ell(-7, 3, -6, 1, 0.4, 2, false))],
      스플라인: [edges(spl(1), seg([10, 0], [0, 0])), edges(spl(-1), seg([-10, 0], [0, 0])), edges(spl(1), seg([-10, 0], [0, 0]))],
    };
    const bad = Object.entries(PAIRS).flatMap(([name, [a, b, c]]) => {
      const x = hatch([a], { elevation: 2 });
      const down = (p: object, over: object = {}) => hatch([p], { elevation: -2, extrusion: DOWN, ...over });
      const got = [same(x, down(b)), same(x, down(c)), same(x, down(b, { elevation: 2 })), same(down(b), down(b))];
      return got.join() === 'true,false,false,true' ? [] : [`${name} ${got}`];
    });
    expect(bad).toEqual([]);
  });

  it('줄이 적히지 않은 무늬와 그라데이션은 거울에 비친 꼴이라 적은 그대로 본다', () => {
    const [a, b] = [ring([[0, 0], [10, 0], [8, 7]]), ring([[0, 0], [-10, 0], [-8, 7]])];
    const lines = { patternName: 'ANSI31', solid: false };
    const fade = { gradient: { enabled: true, name: 'LINEAR', angle: 0.5, shift: 0, tint: 0, singleColor: false, color1: { aci: 1 }, color2: { aci: 5 } } };
    for (const over of [lines, fade]) expect([same(hatch([a], over), hatch([b], { ...over, extrusion: DOWN })), same(hatch([b], { ...over, extrusion: DOWN }), hatch([b], { ...over, extrusion: DOWN }))]).toEqual([false, true]);
  });

  it('무늬 해치는 도면에 긋는 줄이 같을 때만 같다: 줄을 하나씩 틀리게 적어 그린 것과 견준다(782차)', () => {
    const [a, b] = [ring([[3, 2], [47, 5], [40, 38], [9, 31]]), ring([[-3, 2], [-47, 5], [-40, 38], [-9, 31]])];
    const drawn = (e: Entity): string => {
      const g = expandDisplayList(buildSpace(docOf([e]), MODEL_SPACE, { text: te }).list);
      const at = (i: number) => `${Math.round(g.segs[i]! * 100) / 100 + 0},${Math.round(g.segs[i + 1]! * 100) / 100 + 0}`;
      return [...new Set(Array.from({ length: g.segs.length / 4 }, (_, i) => [at(i * 4), at(i * 4 + 2)].sort().join(' ')))].sort().join(';');
    };
    const flip = (l: HatchPatternLine): HatchPatternLine => ({ angle: PI - l.angle, base: { x: -l.base.x, y: l.base.y }, offset: { x: -l.offset.x, y: l.offset.y }, dashes: l.dashes });
    const WAYS: Record<string, (l: HatchPatternLine) => HatchPatternLine> = {
      뒤집음: flip,
      '옮김을 거꾸로': (l) => ((f) => ({ ...f, offset: { x: -f.offset.x, y: -f.offset.y } }))(flip(l)),
      '세 줄 옆에서 시작': (l) => ((f) => ({ ...f, base: { x: f.base.x + 3 * f.offset.x, y: f.base.y + 3 * f.offset.y } }))(flip(l)),
      // 토막을 끝에서부터 거꾸로 적는다. 빈틈으로 시작하면 다음 토막이 맨 앞에 오게 돌린다
      '반대쪽으로 그음': (l) => {
        const f = flip(l);
        const r = [...f.dashes].reverse();
        const k = Math.max(0, r.findIndex((d) => d >= 0));
        const far = r.slice(k).reduce((n, d) => n + Math.abs(d), 0);
        return { ...f, angle: f.angle + PI, base: { x: f.base.x + Math.cos(f.angle) * far, y: f.base.y + Math.sin(f.angle) * far }, dashes: [...r.slice(k), ...r.slice(0, k)] };
      },
      '적은 그대로': (l) => l,
      '줄을 따라 비킴': (l) => ((f) => ({ ...f, base: { x: f.base.x + Math.cos(f.angle) * 0.9, y: f.base.y + Math.sin(f.angle) * 0.9 } }))(flip(l)),
      '시작점을 비킴': (l) => ((f) => ({ ...f, base: { x: f.base.x + 0.31, y: f.base.y + 0.17 } }))(flip(l)),
      '간격이 다름': (l) => ((f) => ({ ...f, offset: { x: f.offset.x * 1.02, y: f.offset.y * 1.02 } }))(flip(l)),
    };
    const got: string[] = [];
    for (const name of ['ANSI31', 'ANSI33', 'AR-CONC', 'HONEY']) {
      const lines = patternLines(findPattern(name)!, 3, 0.6, false, { origin: { x: 1.7, y: -2.9 } });
      const over = { patternName: name, solid: false, patternAngle: 0.6, patternScale: 3 };
      const x = hatch([a], { ...over, patternLines: lines });
      for (const [how, make] of Object.entries(WAYS)) {
        const y = hatch([b], { ...over, patternLines: lines.map(make), extrusion: DOWN });
        const want = drawn(x) === drawn(y);
        got.push(`${how} ${want}${same(x, y) === want ? '' : ' 어긋남'}`);
        if (how === '뒤집음') expect([same(y, y), same(x, hatch([b], { ...over, patternLines: lines.map(make).slice(1), extrusion: DOWN }))]).toEqual([true, false]);
      }
    }
    expect([...new Set(got)]).toEqual(['뒤집음 true', '옮김을 거꾸로 true', '세 줄 옆에서 시작 true', '반대쪽으로 그음 true', '적은 그대로 false', '줄을 따라 비킴 true', '시작점을 비킴 false', '간격이 다름 false', '줄을 따라 비킴 false']);
  });

  it('한 바퀴를 도는 경계는 시작하는 자리와 도는 방향이 달라도 같고, 다 돌지 않으면 다르다', () => {
    const x = hatch([edges(arc(7, 3, 4, 0, 2 * PI))]);
    expect([same(x, hatch([edges(arc(7, 3, 4, 1, 1 + 2 * PI))])), same(x, hatch([edges(arc(7, 3, 4, 0, 2 * PI, false))])), same(x, hatch([edges(arc(7, 3, 4, 0, 6))]))]).toEqual([true, true, false]);
    expect([same(hatch([edges(ell(7, 3, 6, 1, 0, 2 * PI))]), hatch([edges(ell(7, 3, -6, -1, 0, 2 * PI))])), same(hatch([edges(ell(7, 3, 0, 6, 0, 2 * PI))]), hatch([edges(ell(7, 3, 1e-16, -6, 0, 2 * PI))]))]).toEqual([true, true]);
  });

  it('DXF와 DWG로 저장했다 열어도 같다', () => {
    const up = [text(20, 8, { generation: 2 }), solid(S, 5), hatch([edges(arc(7, 3, 4, 0, 2 * PI))]), hatch([ring([[30, 0, 0.5], [40, 0], [38, 7]])])];
    const down = [text(0, 0, { insert: P(-20, 8, -3), rotation: -0.3, extrusion: DOWN }), solid(flip(S), -5, { extrusion: DOWN }), hatch([edges(arc(-7, 3, 4, 0, 2 * PI))], { extrusion: DOWN }), hatch([ring([[-30, 0, -0.5], [-40, 0], [-38, 7]])], { extrusion: DOWN })];
    const [a, b] = [docOf(up), docOf(down, 0x900)];
    const left = (d: CadDocument) => compareDrawings(a, d, OPT).onlyCompare.map((h) => d.entityIndex.get(h)!);
    expect([left(b), left(readDxf(writeDxf(b, { version: 'AC1032' }).data)), left(readDwg(writeDwg(b, { version: 'AC1032' }).data))]).toEqual([[], [], []]);
  });
});
