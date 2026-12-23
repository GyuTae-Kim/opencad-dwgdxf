/**
 * 766차: 도면 비교가 같은 그림을 「차이」라 하던 둘. 돌출 방향 (0, 0, −1)로 적은 폴리선(X · 볼록 · 고도의 부호가 반대, 폭과 무늬의 차례는 그대로)과,
 * 기준점이 선을 따라 옮겨진 무한선. 폴리선은 그려 본 선 · 폭의 모서리 · 고도와, 무한선은 손셈과 견준다
 */
import { describe, expect, it } from 'vitest';
import { expandDisplayList } from '../../src/app/pick';
import type { CadDocument, Entity, LwVertex } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { finalizeDocument } from '../../src/core/finalize';
import { packLw } from '../../src/core/lwpoly';
import { compareDrawings } from '../../src/edit/compare/match';
import { type CompareOptions, DEFAULT_OPTIONS, PROP_THICKNESS } from '../../src/edit/compare/signature';
import { writeDwg, readDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { Doc, P, insert, line } from './make';

const te = new TextEngine(null);
const DOWN = P(0, 0, -1);
const DASHED = { name: 'DASHED', handle: 'D1', flags: 0, description: '', patternLength: 3, elements: [2, -1].map((length) => ({ length, flags: 0, scale: 1, rotation: 0, offset: { x: 0, y: 0 } })) };

function docOf(e: Entity[], start = 0x100): Doc {
  const d = new Doc(start);
  d.doc.linetypes.set('DASHED', structuredClone(DASHED));
  for (const x of e) d.add(structuredClone(x));
  return d;
}
const differs = (a: CadDocument, b: CadDocument, opt: CompareOptions = DEFAULT_OPTIONS): boolean => {
  const r = compareDrawings(a, b, opt);
  return r.onlyCurrent.length + r.onlyCompare.length > 0;
};
/** 어느 쪽을 현재 도면으로 두어도 같은 답 */
function same(x: Entity[], y: Entity[], opt?: CompareOptions): boolean {
  const [a, b] = [docOf(x).doc, docOf(y, 0x900).doc];
  const r = !differs(a, b, opt);
  expect(!differs(b, a, opt)).toBe(r);
  return r;
}

type V = Partial<LwVertex> & { x: number; y: number };
const poly = (vs: V[], over: object = {}): Entity => ({ type: 'LWPOLYLINE', ...entityDefaults(), layer: '0', ...packLw(vs.map((v) => ({ bulge: 0, startWidth: 0, endWidth: 0, ...v }))), closed: true, plinegen: false, constantWidth: 0, elevation: 0, ...over }) as Entity;
const flip = (vs: V[]): V[] => vs.map((v) => ({ ...v, x: -v.x, bulge: -(v.bulge ?? 0) }));
const SHAPE: V[] = [{ x: 3, y: 1, bulge: 0.4 }, { x: 12, y: 2, startWidth: 1, endWidth: 3 }, { x: 10, y: 9, bulge: -0.2 }];

describe('돌출 방향 (0, 0, −1)로 적은 폴리선', () => {
  it('X · 볼록 · 고도의 부호를 뒤집어 적은 것은 같고, 하나라도 빠지면 다르다', () => {
    const x = [poly(SHAPE, { elevation: 5 })];
    const y = (vs: V[], over: object = {}) => [poly(vs, { elevation: -5, extrusion: DOWN, ...over })];
    expect(same(x, y(flip(SHAPE)))).toBe(true);
    expect(same(x, y([...flip(SHAPE).slice(1), flip(SHAPE)[0]!]))).toBe(true);
    expect(same(x, y(flip(SHAPE), { elevation: 5 }))).toBe(false);
    expect(same(x, y(SHAPE))).toBe(false);
    expect(same(x, y(SHAPE.map((v) => ({ ...v, x: -v.x }))))).toBe(false);
    expect(same(x, y(flip(SHAPE).map((v) => ({ ...v, startWidth: v.endWidth, endWidth: v.startWidth }))))).toBe(false);
  });

  it('둘 다 두께가 있으면 뻗는 쪽이 반대라 다르다. 한쪽에만 있으면 두께를 견줄 때만', () => {
    const y = (over: object = {}) => [poly(flip(SHAPE), { extrusion: DOWN, ...over })];
    expect(same([poly(SHAPE, { thickness: 4 })], y({ thickness: 4 }))).toBe(false);
    expect(same([poly(SHAPE, { thickness: 4 })], y())).toBe(true);
    expect(same([poly(SHAPE, { thickness: 4 })], y(), { ...DEFAULT_OPTIONS, props: PROP_THICKNESS })).toBe(false);
  });

  it('블록 안에서도, 옛 2D 폴리선으로도, 저장했다 열어도 같다', () => {
    const [a, b] = [docOf([]), docOf([], 0x900)];
    a.block('P', [poly(SHAPE)]);
    b.block('P', [poly(flip(SHAPE), { extrusion: DOWN })]);
    for (const d of [a, b]) d.add(insert('P', 5, 5));
    for (const d of [a, b]) finalizeDocument(d.doc);
    expect(differs(a.doc, b.doc)).toBe(false);
    expect(differs(a.doc, readDxf(writeDxf(b.doc, { version: 'AC1009' }).data))).toBe(false);
    expect(differs(a.doc, readDxf(writeDxf(b.doc, { version: 'AC1032' }).data))).toBe(false);
    expect(differs(a.doc, readDwg(writeDwg(b.doc, { version: 'AC1032' }).data))).toBe(false);
  });

  it('그려 본 선과 폭이 같으면 같고, 다르면 다르다(무작위)', () => {
    let seed = 766;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const drawn = (e: Entity): string => {
      const g = expandDisplayList(buildSpace(docOf([e]).doc, MODEL_SPACE, { text: te }).list);
      const at = (x: number, y: number) => `${Math.round(x * 50) / 50 + 0},${Math.round(y * 50) / 50 + 0}`;
      const segs = Array.from({ length: g.segs.length / 4 }, (_, i) => [at(g.segs[i * 4]!, g.segs[i * 4 + 1]!), at(g.segs[i * 4 + 2]!, g.segs[i * 4 + 3]!)].sort().join(' '));
      const tris = Array.from({ length: (g.tris?.length ?? 0) / 2 }, (_, i) => at(g.tris![i * 2]!, g.tris![i * 2 + 1]!));
      const z = (e as { elevation: number }).elevation * (e.extrusion?.z ?? 1);
      return JSON.stringify([z + 0, segs.sort(), [...new Set(tris)].sort()]);
    };
    const bad: string[] = [];
    const seen = { same: 0, diff: 0 };
    for (let k = 0; k < 240; k++) {
      const vs: V[] = Array.from({ length: 3 + Math.floor(rnd() * 3) }, () => ({ x: Math.round(rnd() * 80) + 1, y: Math.round(rnd() * 80), bulge: rnd() < 0.4 ? 0.3 + rnd() / 2 : 0, ...(rnd() < 0.3 ? { startWidth: 2, endWidth: 5 } : {}) }));
      const over = { closed: rnd() < 0.5, linetype: rnd() < 0.5 ? 'DASHED' : 'Continuous', plinegen: rnd() < 0.5, elevation: rnd() < 0.5 ? 0 : 7 };
      const keep = () => rnd() < 0.88;
      const [fx, fb, fz, fw] = [keep(), keep(), keep(), keep()];
      const ws = vs.map((v) => ({ ...v, x: fx ? -v.x : v.x, bulge: fb ? -(v.bulge ?? 0) : v.bulge, ...(fw ? {} : { startWidth: v.endWidth, endWidth: v.startWidth }) }));
      const [x, y] = [poly(vs, over), poly(ws, { ...over, elevation: fz ? -over.elevation : over.elevation, extrusion: DOWN })];
      const want = drawn(x) === drawn(y);
      seen[want ? 'same' : 'diff']++;
      if (same([x], [y]) !== want) bad.push(`${want} ${JSON.stringify([vs, over, fx, fb, fz, fw])}`);
    }
    expect(bad.slice(0, 3)).toEqual([]);
    expect(Math.min(seen.same, seen.diff)).toBeGreaterThan(50);
  });
});

describe('기준점이 다른 무한선', () => {
  const xl = (base: [number, number, number?], dir: [number, number, number?], over: object = {}): Entity => ({ type: 'XLINE', ...entityDefaults(), layer: '0', base: P(...base), direction: P(...dir), ...over }) as Entity;

  it('선을 따라 옮긴 것은 같고, 비켜난 것 · 기울기가 다른 것 · 높이가 다른 것은 다르다', () => {
    expect(same([xl([3, 4], [0.6, 0.8])], [xl([9, 12], [0.6, 0.8])])).toBe(true);
    expect(same([xl([3, 4], [0.6, 0.8])], [xl([9, 12], [-0.6, -0.8])])).toBe(true);
    expect(same([xl([3, 4], [0.6, 0.8])], [xl([9, 12.01], [0.6, 0.8])])).toBe(false);
    expect(same([xl([3, 4], [0.6, 0.8])], [xl([3, 4], [0.8, 0.6])])).toBe(false);
    expect(same([xl([3, 4], [0.6, 0.8])], [xl([9, 12, 1], [0.6, 0.8])])).toBe(false);
    // 측량 좌표
    expect(same([xl([512345.678, 4123456.789], [0.6, 0.8])], [xl([512345.678 + 600, 4123456.789 + 800], [0.6, 0.8])])).toBe(true);
    expect(same([xl([512345.678, 4123456.789], [0.6, 0.8])], [xl([512345.678 + 600, 4123456.789 + 800.001], [0.6, 0.8])])).toBe(false);
  });

  it('점선은 무늬가 기준점에서 시작하므로 적은 그대로 본다. 반직선도 그대로 본다', () => {
    const lt = { linetype: 'DASHED' };
    expect(same([xl([3, 4], [0.6, 0.8], lt)], [xl([9, 12], [0.6, 0.8], lt)])).toBe(false);
    expect(same([xl([3, 4], [0.6, 0.8], lt)], [xl([3, 4], [0.6, 0.8], lt)])).toBe(true);
    expect(same([xl([3, 4], [0.6, 0.8], { type: 'RAY' })], [xl([9, 12], [0.6, 0.8], { type: 'RAY' })])).toBe(false);
  });

  it('여럿이 겹쳐 있으면 하나씩만 맞고, 짝 없는 것은 어느 쪽에만 있는지 알린다', () => {
    const a = docOf([xl([0, 0], [1, 0]), xl([5, 0], [1, 0]), line(0, 0, 1, 1), xl([0, 3], [1, 0])]);
    const b = docOf([line(0, 0, 1, 1), xl([9, 0], [-1, 0])], 0x900);
    const r = compareDrawings(a.doc, b.doc, DEFAULT_OPTIONS);
    expect([r.common, r.onlyCurrent.length, r.onlyCompare.length]).toEqual([2, 2, 0]);
    expect(r.onlyCurrent).toContain(a.model[3]!.handle);
  });

  it('한 점을 지나는 여러 선에서도 손셈과 같다(무작위)', () => {
    let seed = 7660;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const int = (n: number) => Math.floor(rnd() * n);
    const dirs: [number, number][] = [[1, 0], [0, 1], [0.6, 0.8], [0.8, 0.6], [-0.6, 0.8], [Math.SQRT1_2, Math.SQRT1_2]];
    let common = 0;
    for (let k = 0; k < 60; k++) {
      // 선 = 방향과, 원점에서 비켜난 정수(대개 0: 모두 한 점을 지난다)
      const make = () => {
        const list: Entity[] = [];
        const ids: string[] = [];
        for (let i = 0; i < 12; i++) {
          const [d, off, t, s] = [int(dirs.length), rnd() < 0.6 ? 0 : 1 + int(2), int(200) - 100, rnd() < 0.5 ? 1 : -1];
          const [dx, dy] = dirs[d]!;
          list.push(xl([t * dx - off * dy, t * dy + off * dx], [s * dx, s * dy]));
          ids.push(`${d}/${off}`);
        }
        return { list, ids };
      };
      const [a, b] = [make(), make()];
      const left = [...b.ids];
      let want = 0;
      for (const id of a.ids) {
        const j = left.indexOf(id);
        if (j < 0) continue;
        left.splice(j, 1);
        want++;
      }
      common += want;
      const r = compareDrawings(docOf(a.list).doc, docOf(b.list, 0x900).doc, DEFAULT_OPTIONS);
      expect([r.common, r.onlyCurrent.length, r.onlyCompare.length]).toEqual([want, 12 - want, 12 - want]);
    }
    expect(common).toBeGreaterThan(200);
  });
});
