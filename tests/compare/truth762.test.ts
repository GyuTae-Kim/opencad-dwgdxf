/**
 * 762차: 도면 비교(COMPARE)가 바뀜 · 더함 · 뺌을 옳게 가르는지 — 답을 아는 작은 도면 짝.
 *
 * - 같다고 해야 하는 것: 저장 형식 · 핸들만 다른 파일, 닫힌 폴리선의 시작점과 방향, 해치 경계의 시작점과 차례, 거의 수직인 선의 끝점 차례,
 *   무명 블록 이름, 외부 참조 경로의 표기, 현재 도면에서 끄거나 동결한 도면층(AutoCAD 도움말 「About Comparing Differences Between Drawings」).
 * - 다르다고 해야 하는 것: 겉모습이 비슷한 진짜 차이(볼록 부호, 정점 차례, 폭, 수, 재정의된 블록, 특성, Z …).
 * - 고리 맞추기와 격자 짝짓기는 모든 자리를 다 보는 모형과 무작위 입력으로 견준다.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CadDocument, Entity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { packBulge, packLw } from '../../src/core/lwpoly';
import { pack3 } from '../../src/core/flat3';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { compareDrawings, layoutEntityCount } from '../../src/edit/compare/match';
import { type CompareOptions, DEFAULT_OPTIONS, PROP_COLOR, PROP_LINETYPE } from '../../src/edit/compare/signature';
import { LOOP_STRIDE, type Loop, near, nearLoop } from '../../src/edit/compare/loops';
import { pairUp } from '../../src/edit/compare/grid';
import { sameXrefPath } from '../../src/edit/compare/xrefpath';
import { changeSets } from '../../src/edit/compare/sets';
import { buildSnapshot, importNaming } from '../../src/edit/compare/transfer';
import { copyDependencies } from '../../src/app/pastedeps';
import { applyOps } from '../../src/edit/session';
import { finalizeDocument } from '../../src/core/finalize';
import { createNewDocument } from '../../src/core/newdoc';
import { stable, syntheticDocument } from '../dwg/writer-fixtures';
import { ocsMatrix } from '../../src/geom/matrix';
import { Doc, P, arc, circle, hatch, insert, line, lw, text } from './make';

const SAME = 'same';
const DIFF = 'diff';
const GEOM: CompareOptions = { ...DEFAULT_OPTIONS, hatch: true };
const NO_CLOUDS = { clouds: [], colors: { current: '82', compare: '1', common: '253', cloud: 30 } };

function verdict(a: CadDocument, b: CadDocument, opt: CompareOptions = GEOM): string {
  const r = compareDrawings(a, b, opt);
  return r.onlyCurrent.length + r.onlyCompare.length ? DIFF : SAME;
}

/** DXF 글의 핸들을 모두 k만큼 민다(다른 프로그램이 핸들을 새로 매겨 저장한 꼴) */
function shiftHandles(dxf: string, k: number): string {
  const L = dxf.split(/\r?\n/);
  for (let i = 0; i + 1 < L.length; i += 2) {
    const c = Number(L[i]);
    const seed = i >= 2 && L[i - 1] === '$HANDSEED';
    if (c === 5 || c === 105 || (c >= 320 && c <= 369) || (c >= 390 && c <= 399) || c === 480 || c === 481 || c === 1005 || seed) {
      const v = L[i + 1]!.trim();
      if (/^[0-9A-Fa-f]+$/.test(v) && v !== '0') L[i + 1] = (parseInt(v, 16) + k).toString(16).toUpperCase();
    }
  }
  return L.join('\r\n');
}

const dxfText = (doc: CadDocument): string => {
  const d = writeDxf(doc, { version: 'AC1032' }).data as unknown;
  return typeof d === 'string' ? d : new TextDecoder().decode(d as Uint8Array);
};

describe('형식과 핸들만 다른 파일은 차이 없음', () => {
  const src = stable(syntheticDocument());
  const base = readDwg(writeDwg(src, { version: 'AC1032' }).data);

  it('연 도면(맞춤점만 있는 스플라인)과 저장한 DWG 다섯 판 · DXF 네 판', () => {
    const out: string[] = [];
    if (verdict(base, src) !== SAME) out.push('원본');
    for (const v of ['AC1015', 'AC1018', 'AC1024', 'AC1027', 'AC1032'] as const) if (verdict(base, readDwg(writeDwg(src, { version: v }).data)) !== SAME) out.push(`DWG ${v}`);
    for (const v of ['AC1015', 'AC1018', 'AC1021', 'AC1032'] as const) if (verdict(base, readDxf(writeDxf(src, { version: v }).data)) !== SAME) out.push(`DXF ${v}`);
    expect(out).toEqual([]);
  });

  it('핸들을 모두 새로 매긴 파일: 핸들로는 하나도 맞지 않아도 모두 차이 없음', () => {
    const r = compareDrawings(base, readDxf(new TextEncoder().encode(shiftHandles(dxfText(src), 0x5000))), { ...GEOM, props: 127 });
    expect([r.byHandle, r.onlyCurrent, r.onlyCompare]).toEqual([0, [], []]);
    expect(r.common).toBe(26);
  });

  it('다중 지시선은 거쳐 온 판이 달라도(R2010 ↔ R2018) 차이 없음', () => {
    const smp = readDxf(new Uint8Array(readFileSync('public/samples/opencad-sample.dxf')));
    const d18 = readDwg(writeDwg(smp, { version: 'AC1032' }).data);
    expect(smp.blocks.get(MODEL_SPACE)!.entities.some((e) => e.type === 'MULTILEADER')).toBe(true);
    expect(verdict(d18, readDwg(writeDwg(smp, { version: 'AC1024' }).data), { ...GEOM, props: 127 })).toBe(SAME);
  });

  it('R12로 저장하면 옛 2D 폴리선으로 바뀌는 경량 폴리선', () => {
    const a = new Doc();
    a.add(lwv([{ x: 0, y: 0, bulge: 0.5 }, { x: 10, y: 0, startWidth: 1, endWidth: 2 }, { x: 10, y: 5 }]));
    const b = readDxf(writeDxf(a.doc, { version: 'AC1009' }).data);
    expect(b.blocks.get(MODEL_SPACE)!.entities[0]!.type).toBe('POLYLINE');
    expect(verdict(a.doc, b)).toBe(SAME);
  });
});

type V = { x: number; y: number; bulge?: number; startWidth?: number; endWidth?: number };
function lwv(vs: V[], closed = true, extra: object = {}): Entity {
  return { ...lw([[0, 0]], closed), ...packLw(vs.map((v) => ({ bulge: 0, startWidth: 0, endWidth: 0, ...v }))), ...extra } as Entity;
}
const sq: [number, number][] = [
  [0, 0],
  [10, 0],
  [10, 5],
  [0, 5],
];
const sqv = sq.map(([x, y]) => ({ x, y }));
const xref = (d: Doc, path: string) => {
  d.block('R', []);
  const bl = d.doc.blocks.get('R')!;
  bl.flags = 4;
  bl.xrefPath = path;
  d.add(insert('R', 0, 0));
};
const anyOf = (type: Entity['type']): Entity => structuredClone(syntheticDocument().blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === type)!);
const dimOf = () => anyOf('DIMENSION');
const O = 512345.678;

type Case = [string, string, (a: Doc, b: Doc) => void, Partial<CompareOptions>?];
const CASES: Case[] = [
  // 같다고 해야 하는 것
  ['닫힌 폴리선의 시작점', SAME, (a, b) => (a.add(lw(sq, true)), b.add(lw([...sq.slice(2), ...sq.slice(0, 2)], true)))],
  ['닫힌 폴리선의 방향', SAME, (a, b) => (a.add(lw(sq, true)), b.add(lw([...sq].reverse(), true)))],
  ['볼록이 있는 닫힌 폴리선의 방향', SAME, (a, b) => (a.add(lwv([{ x: 0, y: 0, bulge: 0.5 }, { x: 10, y: 0 }, { x: 10, y: 5, bulge: -0.2 }])), b.add(lwv([{ x: 10, y: 5 }, { x: 10, y: 0, bulge: -0.5 }, { x: 0, y: 0, bulge: 0.2 }])))],
  ['좁아지는 폭이 있는 닫힌 폴리선의 방향', SAME, (a, b) => (a.add(lwv([{ x: 0, y: 0, startWidth: 1, endWidth: 3 }, { x: 10, y: 0 }, { x: 10, y: 5 }])), b.add(lwv([{ x: 10, y: 5 }, { x: 10, y: 0, startWidth: 3, endWidth: 1 }, { x: 0, y: 0 }])))],
  ['열린 폴리선의 방향', SAME, (a, b) => (a.add(lw(sq)), b.add(lw([...sq].reverse())))],
  ['일정 폭과 정점마다 적은 같은 폭', SAME, (a, b) => (a.add(lwv(sqv, true, { constantWidth: 2 })), b.add(lwv(sqv.map((v) => ({ ...v, startWidth: 2, endWidth: 2 })))))],
  ['해치 경계의 시작점과 방향', SAME, (a, b) => (a.add(hatch(0, 0, 10, 5)), b.add({ ...hatch(0, 0, 10, 5), paths: [{ flags: 3, polyline: { closed: true, verts: packBulge([...sqv.slice(1), sqv[0]!].reverse().map((v) => ({ ...v, bulge: 0 }))) } }] }))],
  ['해치 경계의 차례', SAME, (a, b) => {
    const p = hatch(0, 0, 10, 5).paths[0]!;
    const q = hatch(2, 1, 2, 2).paths[0]!;
    a.add({ ...hatch(0, 0, 1, 1), paths: [p, q] });
    b.add({ ...hatch(0, 0, 1, 1), paths: [structuredClone(q), structuredClone(p)] });
  }],
  ['거의 수직인 선(허용 오차 언저리에서 끝점 차례가 바뀐다)', SAME, (a, b) => (a.add(line(0, 10, 0.9e-6, 0)), b.add(line(0, 10, 1.1e-6, 0)))],
  ['측량 좌표의 거의 수직인 선', SAME, (a, b) => (a.add(line(O, O + 10, O + 9e-7, O)), b.add(line(O, O + 10, O + 1.1e-6, O)))],
  ['측량 좌표의 허용 오차 바로 안', SAME, (a, b) => (a.add(circle(O, O, 1)), b.add(circle(O + 9.9e-7, O, 1)))],
  ['객체 차례', SAME, (a, b) => {
    for (const r of [1, 2, 3]) a.add(circle(0, 0, r));
    for (const r of [3, 1, 2]) b.add(circle(0, 0, r));
  }],
  ['잰 값만 적은 치수 글(<>)과 빈 글', SAME, (a, b) => {
    a.add(dimOf());
    b.add({ ...dimOf(), text: '<>' } as Entity);
  }],
  ['다시 셈한 치수 블록(*D의 이름과 그림)', SAME, (a, b) => {
    a.block('*D1', [line(0, 0, 9, 0)]);
    b.block('*D7', [line(0, 0, 4, 0), line(5, 0, 9, 0)]);
    a.add({ ...dimOf(), block: '*D1' } as Entity);
    b.add({ ...dimOf(), block: '*D7' } as Entity);
  }],
  ['무명 블록의 이름', SAME, (a, b) => {
    a.block('*U3', [circle(0, 0, 1)]);
    b.block('*U9', [circle(0, 0, 1)]);
    a.add(insert('*U3', 1, 1));
    b.add(insert('*U9', 1, 1));
  }],
  ['가져오면서 이름이 바뀐 같은 블록', SAME, (a, b) => {
    a.block('_$0$_P', [circle(0, 0, 1)]);
    b.block('P', [circle(0, 0, 1)]);
    a.add(insert('_$0$_P', 1, 1));
    b.add(insert('P', 1, 1));
  }],
  ['외부 참조 경로의 표기', SAME, (a, b) => (xref(a, 'ref\\plan.dwg'), xref(b, '.\\REF/plan.dwg'))],
  ['현재 도면에서 동결한 도면층의 차이', SAME, (a, b) => {
    a.doc.layers.get('A')!.frozen = true;
    a.add(line(0, 0, 5, 0, 'A'));
    b.add(line(0, 0, 6, 0, 'A'));
  }],
  ['현재 도면에서 끈 도면층의 차이', SAME, (a, b) => {
    a.doc.layers.get('A')!.off = true;
    a.add(line(0, 0, 5, 0, 'A'));
    b.add(line(0, 0, 6, 0, 'A'));
  }],
  ['블록 속 동결한 도면층의 차이', SAME, (a, b) => {
    a.doc.layers.get('A')!.frozen = true;
    a.block('P', [circle(0, 0, 1), line(0, 0, 5, 0, 'A')]);
    b.block('P', [circle(0, 0, 1), line(0, 0, 6, 0, 'A')]);
    a.add(insert('P', 1, 1));
    b.add(insert('P', 1, 1));
  }],
  ['색만 다름(COMPAREPROPS 0)', SAME, (a, b) => (a.add(circle(0, 0, 1)), b.add({ ...circle(0, 0, 1), color: { aci: 3 } } as Entity))],

  // 다르다고 해야 하는 것(위와 겉모습이 비슷한 진짜 차이)
  ['측량 좌표의 허용 오차 바로 밖', DIFF, (a, b) => (a.add(circle(O, O, 1)), b.add(circle(O + 2e-6, O, 1)))],
  ['볼록의 부호', DIFF, (a, b) => (a.add(lwv([{ x: 0, y: 0, bulge: 0.5 }, { x: 10, y: 0 }, { x: 10, y: 5 }])), b.add(lwv([{ x: 0, y: 0, bulge: -0.5 }, { x: 10, y: 0 }, { x: 10, y: 5 }])))],
  ['방향을 뒤집었는데 볼록은 그대로', DIFF, (a, b) => (a.add(lwv([{ x: 0, y: 0, bulge: 0.5 }, { x: 10, y: 0 }, { x: 10, y: 5 }])), b.add(lwv([{ x: 10, y: 5 }, { x: 10, y: 0, bulge: 0.5 }, { x: 0, y: 0 }])))],
  ['열림과 닫힘', DIFF, (a, b) => (a.add(lw(sq)), b.add(lw(sq, true)))],
  ['열린 폴리선에서 돌린 시작점(빠진 변이 다르다)', DIFF, (a, b) => (a.add(lw(sq)), b.add(lw([...sq.slice(1), sq[0]!])))],
  ['같은 정점을 다른 차례로 이은 고리', DIFF, (a, b) => (a.add(lw(sq, true)), b.add(lw([sq[0]!, sq[2]!, sq[1]!, sq[3]!], true)))],
  ['정점 하나를 옮긴 고리(상자는 같다)', DIFF, (a, b) => (a.add(lw([[0, 0], [10, 0], [10, 5], [4, 3], [0, 5]], true)), b.add(lw([[0, 0], [10, 0], [10, 5], [4, 3.1], [0, 5]], true)))],
  ['폭', DIFF, (a, b) => (a.add(lwv(sqv, true, { constantWidth: 2 })), b.add(lwv(sqv)))],
  ['옛 2D 폴리선의 곡선 맞춤', DIFF, (a, b) => {
    const p = structuredClone(syntheticDocument().blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'POLYLINE' && e.kind === '2d')!);
    a.add(p);
    b.add({ ...structuredClone(p), smoothType: 5, flags: 5 } as Entity);
  }],
  ['맞춤점 스플라인의 점 하나', DIFF, (a, b) => {
    const sp = (y: number) => ({ ...line(0, 0, 1, 1), type: 'SPLINE', flags: 8, degree: 3, knots: [], controlVerts: new Float64Array(0), fitVerts: pack3([P(0, 0), P(5, y), P(10, 0)]), knotTolerance: 0, controlTolerance: 0, fitTolerance: 0 }) as unknown as Entity;
    a.add(sp(5));
    b.add(sp(5.01));
  }],
  ['해치 무늬', DIFF, (a, b) => (a.add(hatch(0, 0, 10, 5)), b.add(hatch(0, 0, 10, 5, 'ANSI32')))],
  ['해치 경계', DIFF, (a, b) => (a.add(hatch(0, 0, 10, 5)), b.add(hatch(0, 0, 10, 5.1)))],
  ['해치의 섬 하나', DIFF, (a, b) => {
    const p = () => hatch(0, 0, 10, 5).paths[0]!;
    a.add({ ...hatch(0, 0, 1, 1), paths: [p(), hatch(2, 1, 2, 2).paths[0]!] });
    b.add({ ...hatch(0, 0, 1, 1), paths: [p(), hatch(6, 1, 2, 2).paths[0]!] });
  }],
  ['문자의 글', DIFF, (a, b) => (a.add(text(0, 0, 'A')), b.add(text(0, 0, 'B')))],
  ['여러 줄 문자의 글', DIFF, (a, b) => (a.add(anyOf('MTEXT')), b.add({ ...anyOf('MTEXT'), text: '바뀜' } as Entity))],
  ['속성 값', DIFF, (a, b) => {
    const e = (v: string) => ({ ...insert('P', 1, 1), attribs: [{ ...text(1, 1, v), type: 'ATTRIB', tag: 'T', flags: 0 }] }) as unknown as Entity;
    for (const d of [a, b]) d.block('P', [circle(0, 0, 1)]);
    a.add(e('1'));
    b.add(e('2'));
  }],
  ['치수의 재는 점', DIFF, (a, b) => (a.add(dimOf()), b.add({ ...dimOf(), defPoint2: P(-3, 0.5) } as Entity))],
  ['치수 글의 재지정', DIFF, (a, b) => (a.add(dimOf()), b.add({ ...dimOf(), text: '<> TYP' } as Entity))],
  ['Z', DIFF, (a, b) => (a.add(circle(0, 0, 1)), b.add({ ...circle(0, 0, 1), center: P(0, 0, 3) } as Entity))],
  ['겹친 셋에서 하나를 지움', DIFF, (a, b) => {
    for (let i = 0; i < 3; i++) a.add(line(0, 0, 5, 0));
    for (let i = 0; i < 2; i++) b.add(line(5, 0, 0, 0));
  }],
  ['뒤집은 블록', DIFF, (a, b) => {
    for (const d of [a, b]) d.block('P', [line(0, 0, 3, 1)]);
    a.add(insert('P', 1, 1));
    b.add({ ...insert('P', 1, 1), scale: P(-1, 1, 1) });
  }],
  ['두 겹 안에서 재정의된 블록', DIFF, (a, b) => {
    a.block('Q', [line(0, 0, 1, 0)]);
    b.block('Q', [line(0, 0, 1.5, 0)]);
    for (const d of [a, b]) {
      d.block('P', [insert('Q', 0, 0)]);
      d.add(insert('P', 1, 1));
    }
  }],
  ['상태가 다른 동적 블록(무명 블록의 내용)', DIFF, (a, b) => {
    a.block('*U3', [circle(0, 0, 1)]);
    b.block('*U3', [circle(0, 0, 2)]);
    a.add(insert('*U3', 1, 1));
    b.add(insert('*U3', 1, 1));
  }],
  ['다른 파일을 가리키는 외부 참조', DIFF, (a, b) => (xref(a, 'A\\plan.dwg'), xref(b, 'B\\plan.dwg'))],
  ['비교 도면에서만 동결한 도면층의 차이', DIFF, (a, b) => {
    b.doc.layers.get('A')!.frozen = true;
    a.add(line(0, 0, 5, 0, 'A'));
    b.add(line(0, 0, 6, 0, 'A'));
  }],
  ['동결한 도면층 0 위가 아닌 블록 속 도면층 0의 차이', DIFF, (a, b) => {
    a.doc.layers.get('0')!.frozen = true;
    a.block('P', [line(0, 0, 5, 0)]);
    b.block('P', [line(0, 0, 6, 0)]);
    a.add({ ...insert('P', 1, 1), layer: 'A' });
    b.add({ ...insert('P', 1, 1), layer: 'A' });
  }],
  ['색(COMPAREPROPS 색상)', DIFF, (a, b) => (a.add(circle(0, 0, 1)), b.add({ ...circle(0, 0, 1), color: { aci: 3 } } as Entity)), { props: PROP_COLOR }],
  ['ByLayer 객체의 도면층 색(COMPAREPROPS 색상)', DIFF, (a, b) => {
    b.doc.layers.get('A')!.color = { aci: 1 };
    a.add(line(0, 0, 5, 0, 'A'));
    b.add(line(0, 0, 5, 0, 'A'));
  }, { props: PROP_COLOR }],
  ['ByLayer 객체의 도면층 선종류(COMPAREPROPS 선종류)', DIFF, (a, b) => {
    b.doc.layers.get('A')!.linetype = 'HIDDEN';
    a.add(line(0, 0, 5, 0, 'A'));
    b.add(line(0, 0, 5, 0, 'A'));
  }, { props: PROP_LINETYPE }],
];

describe('답을 아는 도면 짝', () => {
  for (const [name, want, make, o] of CASES)
    it(`${want === SAME ? '차이 없음' : '차이'}: ${name}`, () => {
      const a = new Doc();
      const b = new Doc(0x900);
      make(a, b);
      expect(verdict(a.doc, b.doc, { ...GEOM, ...o })).toBe(want);
    });

  it('현재 도면에서 끈 도면층의 객체는 거른 수가 아니라 따로 센다. 현재 도면에 없는 도면층은 비교 도면의 상태로', () => {
    const a = new Doc();
    const b = new Doc(0x900);
    a.doc.layers.get('A')!.off = true;
    b.doc.layers.set('NEW', { ...b.doc.layers.get('B')!, name: 'New', frozen: true });
    a.add(line(0, 0, 5, 0, 'A'));
    a.add(line(0, 1, 5, 1));
    b.add(line(0, 1, 5, 1));
    b.add(line(0, 2, 5, 2, 'New'));
    const r = compareDrawings(a.doc, b.doc, DEFAULT_OPTIONS);
    expect([r.onlyCurrent.length, r.onlyCompare.length, r.common, r.hidden, r.filtered]).toEqual([0, 0, 1, 2, { current: 0, compare: 0 }]);
  });
});

describe('외부 참조 경로', () => {
  it('구분자 · 앞의 .\\ · 대소문자 · 절대와 상대', () => {
    const t: [string, string, boolean][] = [
      ['ref.dwg', '.\\REF.DWG', true],
      ['C:\\work\\ref\\plan.dwg', '..\\ref\\plan.dwg', true],
      ['C:/work/ref/plan.dwg', 'C:\\work\\ref\\plan.dwg', true],
      ['C:\\work\\ref\\plan.dwg', 'other\\plan.dwg', false],
      ['C:\\work\\plan.dwg', 'D:\\work\\plan.dwg', false],
      ['a\\plan.dwg', 'plan.dwg', false],
      ['', 'plan.dwg', false],
      ['C:\\plan.dwg', '..', false],
    ];
    expect(t.map(([a, b]) => [sameXrefPath(a, b), sameXrefPath(b, a)])).toEqual(t.map(([, , w]) => [w, w]));
  });
});

/** 되풀이할 수 있는 난수 */
function random(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

/** 모든 시작점과 두 방향을 다 보는 모형 */
function bruteLoop(a: Loop, b: Loop, tol: number): boolean {
  const S = LOOP_STRIDE;
  const n = a.v.length / S;
  if (a.closed !== b.closed || a.v.length !== b.v.length) return false;
  const rows = (l: Loop) => Array.from({ length: n }, (_, i) => l.v.slice(i * S, i * S + S));
  const A = rows(a);
  const back = (r: number[][]) => r.map((_, i) => {
    const p = r[n - 1 - i]!;
    const q = r[(2 * n - 2 - i) % n]!;
    return [p[0]!, p[1]!, -q[2]!, q[4]!, q[3]!];
  });
  const eq = (R: number[][]) => A.every((p, i) => p.every((v, c) => (c > 1 && !a.closed && i === n - 1) || near(v, R[i]![c]!, tol)));
  for (const R of [rows(b), back(rows(b))]) for (let o = 0; o < (a.closed ? Math.max(1, n) : 1); o++) if (eq([...R.slice(o), ...R.slice(0, o)])) return true;
  return false;
}

describe('고리 맞추기와 격자 짝짓기를 모형과 견준다', () => {
  it('무작위 고리 800짝(같은 점이 잇달아 든 것 · 길이 0인 변 · 되풀이되는 꼴 포함)', () => {
    const rnd = random(762);
    const pick = <T>(l: readonly T[]): T => l[Math.min(l.length - 1, Math.floor(rnd() * l.length))]!;
    let yes = 0;
    const wrong: string[] = [];
    for (let t = 0; t < 800; t++) {
      const n = Math.floor(rnd() * 8);
      const closed = rnd() < 0.7;
      const rows = Array.from({ length: n }, () => [pick([0, 1]), pick([0, 1]), pick([0, 0, 0.5, -0.5]), pick([0, 0, 1]), pick([0, 0, 2])]);
      if (rnd() < 0.3 && n > 1) for (let i = 1; i < n; i++) rows[i] = [...rows[i % 2]!];
      let R = rows.map((r) => [...r]);
      if (rnd() < 0.5 && n) {
        R = R.map((_, i) => {
          const p = rows[n - 1 - i]!;
          const q = rows[(2 * n - 2 - i) % n]!;
          return [p[0]!, p[1]!, -q[2]!, q[4]!, q[3]!];
        });
      }
      const o = closed && n ? Math.floor(rnd() * n) : 0;
      R = [...R.slice(o), ...R.slice(0, o)];
      if (rnd() < 0.5 && n) R[Math.floor(rnd() * n)]![Math.floor(rnd() * 5)]! += pick([0.5e-6, 3e-6, 1]);
      const a: Loop = { closed, v: rows.flat() };
      const b: Loop = { closed, v: R.flat() };
      const want = bruteLoop(a, b, 1e-6);
      if (want) yes++;
      if (nearLoop(a, b, 1e-6) !== want || nearLoop(b, a, 1e-6) !== bruteLoop(b, a, 1e-6)) wrong.push(JSON.stringify([a, b]));
    }
    expect(wrong).toEqual([]);
    // 두 갈래가 다 나온 견줌이어야 한다
    expect(yes).toBeGreaterThan(200);
    expect(yes).toBeLessThan(700);
  });

  it('무작위 점 짝짓기 200판: 허용 오차 안의 짝을 칸 경계에서도 놓치지 않는다', () => {
    const rnd = random(20261223);
    const tol = 1e-6;
    for (let t = 0; t < 200; t++) {
      const off = t % 2 ? 0 : 5e5;
      const a = Array.from({ length: 12 }, (_, i) => ({ key: i % 3 ? 'A' : 'B', ax: off + Math.floor(rnd() * 4) * 64e-6, ay: off + i * 64e-6, az: 1 }));
      const b = a.map((p) => ({ ...p, ax: p.ax + (rnd() * 2 - 1) * tol, ay: p.ay + (rnd() * 2 - 1) * tol, az: p.az + (rnd() * 2 - 1) * tol })).reverse();
      const pair = pairUp(a, b, tol, (x, y) => near(x.ax, y.ax, tol) && near(x.ay, y.ay, tol) && near(x.az, y.az, tol));
      expect([...pair]).toEqual(a.map((_, i) => 11 - i));
    }
  });

  it('한 점에 놓인 무명 블록과 동심원은 저마다 하나만 견준다(객체 수의 제곱이 아니다)', () => {
    const n = 60;
    const a = Array.from({ length: n }, (_, i) => ({ key: 'CIRCLE', ax: 0, ay: 0, az: i + 1 }));
    let calls = 0;
    pairUp(a, [...a].reverse(), 1e-6, (x, y) => (calls++, x.az === y.az));
    expect(calls).toBe(n);
  });
});

describe('변경 세트의 차례', () => {
  const box = (x: number, y: number) => ({ minX: x, minY: y - 1, maxX: x + 1, maxY: y });
  const ext = { minX: 0, minY: 0, maxX: 256, maxY: 256 };

  it('조금씩 내려가는 세트들도 위 줄부터, 줄 안에서는 왼쪽부터 — 들어온 차례와 상관없다', () => {
    const list = [box(100, 100), box(50, 99.4), box(10, 98.8), box(200, 100.2), box(5, 40), box(150, 40.3)];
    const order = (idx: number[]) => changeSets(idx.map((i) => list[i]!), ext, 0.5).map((s) => idx[s.items[0]!]!);
    const want = [1, 0, 3, 2, 4, 5];
    expect(order([0, 1, 2, 3, 4, 5])).toEqual(want);
    expect(order([5, 2, 3, 0, 4, 1])).toEqual(want);
    expect(order([4, 3, 1, 5, 2, 0])).toEqual(want);
  });
});

describe('비교 도면의 블록 들이기', () => {
  /** 비교 도면에만 있는 객체를 현재 도면에 들인다(COMPAREIMPORT의 셈) */
  function importAll(a: Doc, b: Doc): string[] {
    const r = compareDrawings(a.doc, b.doc, GEOM);
    const list = r.onlyCompare.map((h) => structuredClone(b.doc.entityIndex.get(h)!));
    const naming = importNaming(b.doc, a.doc);
    applyOps(a.doc, copyDependencies(b.doc, a.doc, list, '1E', () => a.h(), naming));
    for (const e of list) a.add(e);
    finalizeDocument(a.doc);
    return [...naming.renamed.values()];
  }
  const endX = (d: CadDocument, k: string) => {
    const e = d.blocks.get(tableKey(k))!.entities[0]!;
    return e.type === 'LINE' ? e.end.x : NaN;
  };

  it('같은 이름의 다른 블록은 _$0$_이름으로 — 겹친 블록까지, 다시 비교하면 비교 도면에만 있는 것이 없다', () => {
    const a = new Doc();
    const b = new Doc(0x900);
    a.block('Leg', [line(0, 0, 1, 0)]);
    b.block('Leg', [line(0, 0, 2, 0)]);
    for (const d of [a, b]) {
      d.block('Same', [circle(0, 0, 1)]);
      d.block('chair', [insert('Leg', 0, 0), insert('Same', 0, 0)]);
      d.add(insert('chair', 5, 5));
    }
    b.add(insert('Same', 9, 9));
    expect(importAll(a, b).sort()).toEqual(['_$0$_Leg', '_$0$_chair']);
    const got = a.model.filter((e) => e.type === 'INSERT').map((e) => (e.type === 'INSERT' ? e.block : ''));
    expect(got).toEqual(['chair', '_$0$_chair', 'Same']);
    expect([endX(a.doc, 'Leg'), endX(a.doc, '_$0$_Leg')]).toEqual([1, 2]);
    expect(a.doc.blocks.get('_$0$_CHAIR')!.entities.map((e) => (e.type === 'INSERT' ? e.block : ''))).toEqual(['_$0$_Leg', 'Same']);
    const r = compareDrawings(a.doc, b.doc, GEOM);
    expect([r.onlyCurrent.length, r.onlyCompare.length]).toEqual([1, 0]);
  });

  it('앞서 들인 것이 같으면 다시 쓰고, 다르면 번호를 올린다. 비교 도면이 쓰는 이름은 비운다', () => {
    const src = new Doc(0x900);
    src.block('P', [line(0, 0, 2, 0)]);
    const name = (blocks: [string, number][], own: [string, number][] = []) => {
      const d = new Doc();
      for (const [n, x] of blocks) d.block(n, [line(0, 0, x, 0)]);
      const s = own.length ? src.clone() : src;
      for (const [n, x] of own) s.block(n, [line(0, 0, x, 0)]);
      return importNaming(s.doc, d.doc).rename('block', 'p');
    };
    expect(name([])).toBe('p');
    expect(name([['P', 2]])).toBe('p');
    expect(name([['P', 1]])).toBe('_$0$_P');
    expect(name([['P', 1], ['_$0$_P', 2]])).toBe('_$0$_P');
    expect(name([['P', 1], ['_$0$_P', 3]])).toBe('_$1$_P');
    expect(name([['P', 1]], [['_$0$_P', 7]])).toBe('_$1$_P');
  });

  it('비교 도면의 이름에 이미 앞머리가 있으면 겹치지 않고 번호만 올린다 — 다시 비교하면 같은 블록이다', () => {
    const a = new Doc();
    const b = new Doc(0x900);
    for (const [d, k] of [
      [a, 0],
      [b, 10],
    ] as const) {
      d.block('P', [line(0, 0, k + 1, 0)]);
      d.block('_$0$_P', [line(0, 0, k + 2, 0)]);
      d.add(insert('P', 5, 5));
      d.add(insert('_$0$_P', 9, 5));
    }
    expect(importAll(a, b).sort()).toEqual(['_$1$_P', '_$2$_P']);
    expect(['P', '_$0$_P', '_$1$_P', '_$2$_P'].map((k) => endX(a.doc, k))).toEqual([1, 2, 11, 12]);
    expect(compareDrawings(a.doc, b.doc, GEOM).onlyCompare).toEqual([]);
  });

  it('스냅샷: 재정의된 블록은 두 모양이 다 남고, 동결한 도면층의 객체는 그 도면층에 그대로', () => {
    const a = new Doc();
    const b = new Doc(0x900);
    a.block('P', [line(0, 0, 1, 0)]);
    b.block('P', [line(0, 0, 2, 0)]);
    for (const d of [a, b]) d.add(insert('P', 5, 5));
    a.doc.layers.get('A')!.frozen = true;
    a.add(line(0, 0, 9, 9, 'A'));
    const r = compareDrawings(a.doc, b.doc, GEOM);
    const { doc, counts } = buildSnapshot({ current: a.doc, compare: b.doc, onlyCurrent: r.onlyCurrent, onlyCompare: r.onlyCompare, ...NO_CLOUDS });
    const ms = doc.blocks.get(MODEL_SPACE)!.entities;
    expect(ms.map((e) => (e.type === 'INSERT' ? endX(doc, e.block) : e.layer))).toEqual([1, 'A', 2]);
    expect(counts).toEqual({ current: 1, common: 0, compare: 1, clouds: 0 });
  });
});

describe('763차: 돌출 방향 · 축의 부호만 뒤집어 적은 것은 그림으로 가른다', () => {
  const PI = Math.PI;
  const DOWN = P(0, 0, -1);
  const ell = (m: [number, number], s = 0, e = 2 * PI, extrusion?: typeof DOWN): Entity => ({ type: 'ELLIPSE', ...entityDefaults(), layer: '0', center: P(3, 4), majorAxis: P(m[0], m[1]), ratio: 0.5, startParam: s, endParam: e, ...(extrusion ? { extrusion } : {}) });
  const xline = (type: 'XLINE' | 'RAY', x: number, y: number): Entity => ({ type, ...entityDefaults(), layer: '0', base: P(3, 4), direction: P(x, y) });
  const put = (e: Entity, over: object): Entity => Object.assign(e, over);
  const pair = (x: Entity, y: Entity, opt = GEOM, prep: (d: Doc) => void = () => {}) => {
    const a = new Doc();
    const b = new Doc(0x900);
    for (const [d, e] of [
      [a, x],
      [b, y],
    ] as const) {
      prep(d);
      d.add(structuredClone(e));
    }
    const r = verdict(a.doc, b.doc, opt);
    // 어느 쪽을 현재 도면으로 두어도 같다
    expect(verdict(b.doc, a.doc, opt)).toBe(r);
    return r;
  };

  it('원 · 호 · 온 타원 · 타원 호 · 무한선', () => {
    expect(pair(circle(3, 4, 2), put(circle(-3, 4, 2), { extrusion: DOWN }))).toBe(SAME);
    expect(pair(arc(3, 4, 2, 20, 100), put(arc(-3, 4, 2, 80, 160), { extrusion: DOWN }))).toBe(SAME);
    expect(pair(ell([5, 1]), ell([-5, -1]))).toBe(SAME);
    expect(pair(ell([5, 1]), ell([5, 1], 0, 2 * PI, DOWN))).toBe(SAME);
    expect(pair(ell([5, 1]), ell([5, 1], PI, 3 * PI))).toBe(SAME);
    expect(pair(ell([5, 1], 0.2, 1), ell([-5, -1], 0.2 + PI, 1 + PI))).toBe(SAME);
    expect(pair(ell([5, 1], 0.2, 1), ell([5, 1], 2 * PI - 1, 2 * PI - 0.2, DOWN))).toBe(SAME);
    expect(pair(xline('XLINE', 0.6, 0.8), xline('XLINE', -0.6, -0.8))).toBe(SAME);
  });

  it('다른 그림은 다르다', () => {
    // 돌출만 뒤집히면 X가 반대인 자리다. 반직선은 뻗는 쪽이 하나뿐이다
    expect(pair(circle(3, 4, 2), put(circle(3, 4, 2), { extrusion: DOWN }))).toBe(DIFF);
    expect(pair(put(circle(3, 4, 2), {}), put({ ...circle(-3, 4, 2), center: P(-3, 4, 1) } as Entity, { extrusion: DOWN }))).toBe(DIFF);
    expect(pair(arc(3, 4, 2, 20, 100), put(arc(-3, 4, 2, 20, 100), { extrusion: DOWN }))).toBe(DIFF);
    expect(pair(ell([5, 1], 0.2, 1), ell([-5, -1], 0.2, 1))).toBe(DIFF);
    expect(pair(ell([5, 1], 0.2, 1), ell([5, 1], 0.2, 1, DOWN))).toBe(DIFF);
    expect(pair(xline('RAY', 0.6, 0.8), xline('RAY', -0.6, -0.8))).toBe(DIFF);
    expect(pair(xline('XLINE', 0.6, 0.8), xline('XLINE', -0.6, 0.8))).toBe(DIFF);
  });

  it('두께 · 점선은 뻗는 쪽과 무늬의 시작점이 달라 다르다. 한쪽만 점선이면 선종류를 견줄 때만', () => {
    const flip = (over: object) => put(circle(-3, 4, 2), { extrusion: DOWN, ...over });
    const at = (over: object) => put(circle(3, 4, 2), over);
    expect(pair(at({ thickness: 5 }), flip({ thickness: 5 }))).toBe(DIFF);
    expect(pair(at({ linetype: 'DASHED' }), flip({ linetype: 'DASHED' }))).toBe(DIFF);
    const layer = (d: Doc) => (d.doc.layers.get('A')!.linetype = 'DASHED');
    expect(pair(at({ layer: 'A' }), flip({ layer: 'A' }), GEOM, layer)).toBe(DIFF);
    expect(pair(at({ layer: 'A' }), flip({ layer: 'A' }))).toBe(SAME);
    expect(pair(at({ linetype: 'DASHED' }), flip({}))).toBe(SAME);
    expect(pair(at({ linetype: 'DASHED' }), flip({}), { ...GEOM, props: PROP_LINETYPE })).toBe(DIFF);
    expect(pair(at({ color: { aci: 1 } }), flip({ color: { aci: 1 } }), { ...GEOM, props: 127 })).toBe(SAME);
    expect(pair(at({ color: { aci: 1 } }), flip({ color: { aci: 2 } }), { ...GEOM, props: PROP_COLOR })).toBe(DIFF);
  });

  it('블록 안에서도 같고, 여럿이 한 자리에 있어도 하나씩만 맞는다', () => {
    const a = new Doc();
    const b = new Doc(0x900);
    a.block('P', [circle(3, 4, 2)]);
    b.block('P', [put(circle(-3, 4, 2), { extrusion: DOWN })]);
    for (const d of [a, b]) d.add(insert('P', 5, 5));
    expect(verdict(a.doc, b.doc)).toBe(SAME);
    for (const e of [circle(3, 4, 2), put(circle(-3, 4, 2), { extrusion: DOWN }), circle(3, 4, 2)]) a.add(e);
    for (const e of [put(circle(-3, 4, 2), { extrusion: DOWN }), circle(3, 4, 2)]) b.add(e);
    const r = compareDrawings(a.doc, b.doc, GEOM);
    expect([r.common, r.onlyCurrent.length, r.onlyCompare.length]).toEqual([3, 1, 0]);
  });

  it('찍은 점을 견주는 모형과 같다(무작위)', () => {
    let seed = 763;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const pick = <T,>(l: readonly T[]): T => l[Math.floor(rnd() * l.length)]!;
    // 곡선을 고르게 나눈 점들(도면 좌표). 뒤집어 적어도 같은 곡선이면 같은 점들이다
    const points = (e: Entity): [number, number, number][] => {
      const out: [number, number, number][] = [];
      if (e.type !== 'ARC' && e.type !== 'ELLIPSE') throw new Error(e.type);
      const [s0, e0] = e.type === 'ARC' ? [e.startAngle, e.endAngle] : [e.startParam, e.endParam];
      // 온 타원은 어디서 시작해도 같은 점들이 나오게 0부터
      const full = Math.abs(e0 - s0) > 2 * PI - 1e-6;
      const span = full ? 2 * PI : (((e0 - s0) % (2 * PI)) + 2 * PI) % (2 * PI);
      const n = e.extrusion ?? P(0, 0, 1);
      for (let i = 0; i <= 12; i++) {
        const t = (full ? 0 : s0) + (span * i) / 12;
        const [c, s] = [Math.cos(t), Math.sin(t)];
        if (e.type === 'ELLIPSE') {
          const m = e.majorAxis;
          out.push([e.center.x + c * m.x - s * n.z * m.y * e.ratio, e.center.y + c * m.y + s * n.z * m.x * e.ratio, e.center.z]);
        } else {
          const M = ocsMatrix(e.extrusion);
          const [x, y, z] = [e.center.x + e.radius * c, e.center.y + e.radius * s, e.center.z];
          out.push(M ? [n.z < 0 ? -x : x, y, n.z < 0 ? -z : z] : [x, y, z]);
        }
      }
      return out;
    };
    const covers = (p: number[][], q: number[][]) => p.every((u) => q.some((v) => Math.hypot(u[0]! - v[0]!, u[1]! - v[1]!, u[2]! - v[2]!) < 1e-7));
    const bad: string[] = [];
    const seen = { same: 0, diff: 0 };
    for (let k = 0; k < 400; k++) {
      const s = pick([0, 0.3, 1, 2]);
      const e = s + pick([0.5, 1.5, PI, 2 * PI]);
      const isArc = rnd() < 0.5 && e - s < 6;
      const x: Entity = isArc ? { ...arc(3, 4, 2, 0, 0), startAngle: s, endAngle: e } as Entity : ell([5, pick([0, 1])], s, e);
      const y = structuredClone(x);
      // 뒤집기 가운데 몇 가지만 해서 맞는 것과 어긋난 것을 섞는다
      const swap = () => {
        const [a0, a1] = y.type === 'ARC' ? [PI - y.endAngle, PI - y.startAngle] : y.type === 'ELLIPSE' ? [-y.endParam, -y.startParam] : [0, 0];
        if (y.type === 'ARC') Object.assign(y, { startAngle: a0, endAngle: a1 });
        else Object.assign(y, { startParam: a0, endParam: a1 });
      };
      if (rnd() < 0.7) y.extrusion = DOWN;
      if (y.extrusion ? rnd() < 0.8 : rnd() < 0.2) swap();
      if (y.type === 'ARC' && (y.extrusion ? rnd() < 0.8 : rnd() < 0.2)) y.center.x *= -1;
      if (y.type === 'ELLIPSE' && rnd() < 0.5) {
        y.majorAxis = P(-y.majorAxis.x, -y.majorAxis.y);
        if (rnd() < 0.7) Object.assign(y, { startParam: y.startParam + PI, endParam: y.endParam + PI });
      }
      const [p, q] = [points(x), points(y)];
      const want = covers(p, q) && covers(q, p) ? SAME : DIFF;
      seen[want]++;
      if (pair(x, y) !== want) bad.push(`${want} ${JSON.stringify([x, y])}`);
    }
    expect(bad.slice(0, 3)).toEqual([]);
    expect(Math.min(seen.same, seen.diff)).toBeGreaterThan(80);
  });

  it('DXF · DWG로 저장해 다시 읽어도 뒤집어 적은 것끼리 같다', () => {
    const a = new Doc();
    const b = new Doc(0x900);
    for (const e of [circle(3, 4, 2), arc(3, 4, 2, 20, 100), ell([5, 1])]) a.add(e);
    for (const e of [put(circle(-3, 4, 2), { extrusion: DOWN }), put(arc(-3, 4, 2, 80, 160), { extrusion: DOWN }), ell([-5, -1])]) b.add(e);
    for (const d of [a, b]) finalizeDocument(d.doc);
    expect(verdict(a.doc, readDxf(writeDxf(b.doc, { version: 'AC1032' }).data))).toBe(SAME);
    expect(verdict(a.doc, readDwg(writeDwg(b.doc, { version: 'AC1032' }).data))).toBe(SAME);
  });
});

describe('763차: 배치', () => {
  it('배치에 놓인 객체 수를 센다(모형 · 뷰포트 빼고)', () => {
    const doc = createNewDocument('metric');
    const layouts = doc.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE);
    expect(layouts.length).toBeGreaterThan(0);
    doc.blocks.get(MODEL_SPACE)!.entities.push(line(0, 0, 1, 1));
    expect(layoutEntityCount(doc)).toBe(0);
    layouts.forEach((l, i) => doc.blocks.get(tableKey(l.blockName))!.entities.push(line(0, 0, i, 1), { ...line(0, 0, 1, 1), type: 'VIEWPORT' } as Entity));
    expect(layoutEntityCount(doc)).toBe(layouts.length);
  });
});
