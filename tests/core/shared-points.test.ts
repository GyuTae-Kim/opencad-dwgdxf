/**
 * 리더가 함께 쓰는 얼린 점(96차): 블록 참조 축척 (1, 1, 1)과 여러 줄 문자 방향 (1, 0, 0)은 객체마다 점을 만들지 않고 얼린 점 하나를 쓴다.
 * 큰 지도 도면(블록 참조 수십만 개)의 문서 힙을 줄인다. 값은 그대로이고, 편집은 언제나 새 점을 넣으므로 얼린 점을 고치지 않는다.
 * 735차: 색 번호 색(ByBlock·1~255 — 전에는 ByLayer만), 속성 없는 블록 참조의 attribs·단색 해치의 무늬 선·씨앗점 없는 해치·매듭 없는 스플라인의 빈 목록,
 * 길이 0 평탄 좌표(조정점만 있는 스플라인의 맞춤점), 스플라인·지시선 법선 Z축, 지시선 가로 방향 X축·오프셋 원점도 함께 쓴다(SKP 530차 꼴 — 함께 쓰는 빈 배열).
 * 메인으로 보낼 때 얼린 배열·형식 배열도 한 묶음 안에서 함께 쓴다(worker/codec.ts T_SHARED). 저장 바이트는 함께 쓰지 않은 깊은 사본과 같다.
 * 736차: 블록 기준점 (0, 0, 0)·실선 해치 무늬 선의 빈 대시도 함께 쓰고, 편집 결과(깊은 사본·옮기기·스플라인 편집)가 빈 맞춤점·빈 목록을 객체마다 새로 만들지 않는다.
 */
import { describe, expect, it } from 'vitest';
import type { AttribEntity, BlockDef, CadColor, CadDocument, Entity, HatchEntity, InsertEntity, LeaderEntity, MTextEntity, SplineEntity, Vec3 } from '../../src/core/model';
import { SHARED_EMPTY_LIST, SHARED_ORIGIN, SHARED_UNIT_SCALE, SHARED_X_DIRECTION, Z_AXIS, aciColor, entityDefaults, shareColor, shareUnitScale, shareXDirection } from '../../src/core/model';
import { EMPTY_F64, f64Of, newF64 } from '../../src/core/f64pool';
import { cloneData } from '../../src/core/clone';
import { generate } from '../../scripts/perf/gen-big';
import { pinHeader } from '../perf/synthetic';
import { gripMove } from '../../src/edit/geom/grips';
import { closeSpline, purgeFit } from '../../src/edit/geom/splinedit';
import { createNewDocument } from '../../src/core/newdoc';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { transformEntity } from '../../src/edit/geom/transform';
import { explodeEntity } from '../../src/edit/geom/explode';
import { affMirror, affRotate, affScale, affTranslate } from '../../src/edit/geom/math';
import { cloneEntity } from '../../src/edit/session';
import { DocAssembler, type DocPart, ownIndexes, sendDocument } from '../../src/worker/doctransfer';

const P = (x: number, y: number, z = 0): Vec3 => ({ x, y, z });

/** 블록 하나와 그 참조 여럿, 여러 줄 문자 여럿이 든 문서 */
function makeDoc(): { doc: CadDocument; unit: string[]; other: string[]; xdir: string[]; ydir: string[] } {
  const doc = createNewDocument('metric');
  let seq = 0x7d00;
  const h = () => (seq++).toString(16).toUpperCase();
  const base = () => ({ ...entityDefaults(), handle: h() });
  const rec = h();
  doc.blocks.set('B', { name: 'B', handle: h(), recordHandle: rec, basePoint: P(0, 0), flags: 0, entities: [{ ...base(), type: 'LINE', start: P(0, 0), end: P(1, 2) } as Entity], endHandle: h(), layer: '0' });
  doc.blockRecords.set('B', { name: 'B', handle: rec, flags: 0, insertUnits: 0, explodable: true, scalable: true });
  const ms = doc.blocks.get('*MODEL_SPACE')!.entities;
  const ins = (x: number, scale: Vec3): InsertEntity => ({ ...base(), type: 'INSERT', block: 'B', insert: P(x, 1), scale, rotation: 0.25, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] });
  const mt = (x: number, direction: Vec3): MTextEntity => ({
    ...base(),
    type: 'MTEXT',
    insert: P(x, 20),
    height: 2.5,
    width: 0,
    attachment: 1,
    drawingDirection: 1,
    text: '가나다',
    style: 'Standard',
    direction,
    rotation: 0,
    lineSpacingStyle: 1,
    lineSpacingFactor: 1,
    backgroundFlags: 0,
    backgroundScale: 1.5,
  });
  const unit = [ins(0, P(1, 1, 1)), ins(10, P(1, 1, 1)), ins(20, P(1, 1, 1))];
  const other = [ins(30, P(2, 2, 2)), ins(40, P(1, 1, -1)), ins(50, P(1, 0.5, 1))];
  const xdir = [mt(0, P(1, 0, 0)), mt(10, P(1, 0, 0))];
  const ydir = [mt(20, P(0, 1, 0)), mt(30, P(0.6, 0.8, 0))];
  ms.push(...unit, ...other, ...xdir, ...ydir);
  const hs = (l: Entity[]) => l.map((e) => e.handle);
  return { doc, unit: hs(unit), other: hs(other), xdir: hs(xdir), ydir: hs(ydir) };
}

const byHandle = (doc: CadDocument, handle: string) => doc.blocks.get('*MODEL_SPACE')!.entities.find((e) => e.handle === handle)!;

describe('함께 쓰는 얼린 점(96차)', () => {
  it('꼭 같은 값일 때만 얼린 점을 돌려준다', () => {
    expect(Object.isFrozen(SHARED_UNIT_SCALE)).toBe(true);
    expect(Object.isFrozen(SHARED_X_DIRECTION)).toBe(true);
    expect(shareUnitScale(P(1, 1, 1))).toBe(SHARED_UNIT_SCALE);
    for (const s of [P(1, 1, -1), P(1, 1, 1 + 1e-15), P(2, 2, 2)]) expect(shareUnitScale(s)).toBe(s);
    expect(shareXDirection(P(1, 0, 0))).toBe(SHARED_X_DIRECTION);
    // -0은 다시 쓸 때 바이트가 다를 수 있어 함께 쓰지 않는다
    for (const d of [P(1, -0, 0), P(1, 0, -0), P(0, 1, 0), P(1, 1e-17, 0)]) expect(shareXDirection(d)).toBe(d);
  });

  it('DXF·DWG를 읽으면 축척 1·방향 X는 얼린 점 하나를 함께 쓰고, 다른 값은 제 점이다', () => {
    const m = makeDoc();
    const backs: [string, CadDocument][] = [
      ['dxf2018', readDxf(writeDxf(m.doc, { version: 'AC1032' }).data)],
      ['dxf2000', readDxf(writeDxf(m.doc, { version: 'AC1015' }).data)],
      ['dwg2018', readDwg(writeDwg(m.doc, { version: 'AC1032' }).data)],
      ['dwg2000', readDwg(writeDwg(m.doc, { version: 'AC1015' }).data)],
    ];
    for (const [name, back] of backs) {
      for (const h of m.unit) expect(byHandle(back, h), name).toMatchObject({ scale: { x: 1, y: 1, z: 1 } });
      for (const h of m.unit) expect((byHandle(back, h) as InsertEntity).scale, name).toBe(SHARED_UNIT_SCALE);
      for (const h of m.other) {
        const s = (byHandle(back, h) as InsertEntity).scale;
        expect(s, name).not.toBe(SHARED_UNIT_SCALE);
        expect(s, name).toEqual((byHandle(m.doc, h) as InsertEntity).scale);
      }
      for (const h of m.xdir) expect((byHandle(back, h) as MTextEntity).direction, name).toBe(SHARED_X_DIRECTION);
      for (const h of m.ydir) {
        const d = (byHandle(back, h) as MTextEntity).direction!;
        expect(d, name).not.toBe(SHARED_X_DIRECTION);
        expect(d.x, name).toBeCloseTo((byHandle(m.doc, h) as MTextEntity).direction!.x, 12);
      }
    }
  });

  it('R12 DXF의 블록 참조도 축척 1이면 얼린 점을 쓴다', () => {
    const m = makeDoc();
    const back = readDxf(writeDxf(m.doc, { version: 'AC1009' }).data);
    for (const h of m.unit) expect((byHandle(back, h) as InsertEntity).scale).toBe(SHARED_UNIT_SCALE);
  });

  it('옮기기·돌리기·축척·대칭·분해·복제가 얼린 점을 고치지 않고 새 점을 넣는다', () => {
    const m = makeDoc();
    const doc = readDwg(writeDwg(m.doc, { version: 'AC1032' }).data);
    const ins = byHandle(doc, m.unit[0]!) as InsertEntity;
    const mt = byHandle(doc, m.xdir[0]!) as MTextEntity;
    expect(ins.scale).toBe(SHARED_UNIT_SCALE);
    for (const mat of [affTranslate(5, -3), affRotate(0.7, { x: 1, y: 2 }), affScale(2.5, 2.5, { x: 3, y: 4 }), affScale(2, 3), affMirror({ x: 0, y: 0 }, { x: 0, y: 1 })]) {
      for (const e of [ins, mt]) {
        const r = transformEntity(e, mat, doc).replace![0]!;
        expect(r).not.toBe(e);
      }
      const r = transformEntity(ins, mat, doc).replace![0] as InsertEntity;
      expect(r.scale).not.toBe(SHARED_UNIT_SCALE);
    }
    const mirrored = transformEntity(ins, affMirror({ x: 0, y: 0 }, { x: 0, y: 1 }), doc).replace![0] as InsertEntity;
    expect(Math.abs(mirrored.scale.x)).toBeCloseTo(1, 12);
    expect(explodeEntity(ins, doc).add!.length).toBe(1);
    const c = cloneEntity(ins);
    expect(c.scale).toEqual(SHARED_UNIT_SCALE);
    expect(c.scale).not.toBe(SHARED_UNIT_SCALE);
    c.scale.x = 3;
    expect(SHARED_UNIT_SCALE).toEqual({ x: 1, y: 1, z: 1 });
    expect(SHARED_X_DIRECTION).toEqual({ x: 1, y: 0, z: 0 });
    // 얼린 점을 고치려 하면 오류가 난다(조용히 다른 객체까지 바뀌지 않는다)
    expect(() => {
      (ins.scale as { x: number }).x = 2;
    }).toThrow(TypeError);
  });

  it('메인으로 보내면 한 묶음 안의 블록 참조가 점 하나(얼리지 않은 사본)를 함께 쓰고 값은 같다', () => {
    const m = makeDoc();
    const doc = readDwg(writeDwg(m.doc, { version: 'AC1032' }).data);
    let asm: DocAssembler | null = null;
    sendDocument(
      doc,
      (d, streamed) => {
        asm = new DocAssembler(structuredClone(d), structuredClone(streamed));
      },
      (p: DocPart, t) => asm!.add(structuredClone(p, { transfer: t })),
      undefined,
      { minEntities: 4, batch: 100 },
    );
    const main = asm!.doc;
    // 메인은 핸들 색인을 HandleIndex로 받는다(100차)
    const want = structuredClone(doc);
    ownIndexes(want);
    expect(main).toStrictEqual(want);
    const scales = m.unit.map((h) => (byHandle(main, h) as InsertEntity).scale);
    expect(scales[0]).toEqual({ x: 1, y: 1, z: 1 });
    expect(Object.isFrozen(scales[0])).toBe(false);
    for (const s of scales) expect(s).toBe(scales[0]);
    const dirs = m.xdir.map((h) => (byHandle(main, h) as MTextEntity).direction);
    expect(dirs[1]).toBe(dirs[0]);
  });
});

/** 정점 섞음 합성 DXF(선·폴리선·단색과 ANSI31 해치·조정점과 맞춤점 스플라인·지시선·속성 있는·없는 블록 참조, 객체 1/8은 색 번호 색) */
function mixDxf(count: number): Uint8Array {
  const parts: string[] = [];
  generate({ count, layers: 20, mix: 'verts' }, (s) => parts.push(s));
  return new Uint8Array(Buffer.from(parts.join(''), 'latin1'));
}

/** 문서의 모든 객체(블록 안·블록 참조의 속성 포함) */
function allEntities(doc: CadDocument): Entity[] {
  const out: Entity[] = [];
  for (const b of doc.blocks.values())
    for (const e of b.entities) {
      out.push(e);
      if (e.type === 'INSERT') out.push(...e.attribs);
    }
  return out;
}

/** 함께 쓰지 않는 깊은 사본(735차 전의 모양 — 객체마다 제 색·빈 배열·점, 블록마다 제 기준점). 핸들 색인은 같은 차례로 사본을 가리킨다 */
function unshared(doc: CadDocument): CadDocument {
  const map = new Map<Entity, Entity>();
  const blocks = new Map<string, (typeof doc.blocks extends Map<string, infer B> ? B : never)>();
  for (const [k, b] of doc.blocks) {
    const list = b.entities.map((e) => {
      const c = cloneData(e);
      map.set(e, c);
      if (e.type === 'INSERT' && c.type === 'INSERT') e.attribs.forEach((a, i) => map.set(a, c.attribs[i]!));
      return c;
    });
    // 블록 기준점도 제 점으로(736차 — 함께 쓰는 원점)
    blocks.set(k, { ...b, basePoint: { ...b.basePoint }, entities: list });
  }
  return { ...doc, blocks, entityIndex: new Map([...doc.entityIndex].map(([h, e]) => [h, map.get(e) ?? e])) };
}

const isXYZ = (p: Vec3 | undefined, x: number, y: number, z: number) => !!p && Object.is(p.x, x) && Object.is(p.y, y) && Object.is(p.z, z);
const sameBytes = (a: Uint8Array, b: Uint8Array) => Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0;

describe('함께 쓰는 색 번호 색·빈 목록·흔한 점(735차)', () => {
  const src = readDxf(mixDxf(2500));
  const docs: [string, CadDocument][] = [
    ['dxf2000', src],
    ['dxf2018', readDxf(writeDxf(src, { version: 'AC1032' }).data)],
    ['dwg2018', readDwg(writeDwg(src, { version: 'AC1032' }).data)],
    ['dwg2000', readDwg(writeDwg(src, { version: 'AC1015' }).data)],
  ];

  it('함께 쓰는 값은 얼렸고, 꼭 같은 값일 때만 돌려준다', () => {
    for (const v of [SHARED_EMPTY_LIST, SHARED_ORIGIN, Z_AXIS, EMPTY_F64, aciColor(0), aciColor(7), aciColor(256)]) expect(Object.isFrozen(v)).toBe(true);
    expect(aciColor(256)).toBe(aciColor(256));
    expect(aciColor(5)).toStrictEqual({ aci: 5 });
    // 0~257 밖·정수 아님·-0은 새 색
    for (const a of [-1, 258, 1.5, -0, NaN]) {
      expect(Object.isFrozen(aciColor(a))).toBe(false);
      expect(Object.is(aciColor(a).aci, a)).toBe(true);
    }
    // 트루컬러·이름 칸이 있으면(undefined 값 칸도) 받은 색 그대로
    for (const c of [{ aci: 3, rgb: 0x123456 }, { aci: 3, name: 'BOOK$RED' }, { aci: 3, rgb: undefined }] as CadColor[]) expect(shareColor(c)).toBe(c);
    expect(shareColor({ aci: 3 })).toBe(aciColor(3));
    expect(newF64(0)).toBe(EMPTY_F64);
    expect(f64Of([])).toBe(EMPTY_F64);
    expect(f64Of([1, 2])).not.toBe(EMPTY_F64);
  });

  it('DXF·DWG를 읽으면 색 번호 색·빈 목록·빈 평탄 좌표·Z축 법선·지시선 X축·원점을 함께 쓰고, 다른 값은 제 값이다', () => {
    for (const [name, doc] of docs) {
      const n = { aci: 0, attribsEmpty: 0, attribsFull: 0, solid: 0, pattern: 0, noSeed: 0, splineZ: 0, fitEmpty: 0, noKnots: 0, leaderX: 0, leaderO: 0 };
      for (const e of allEntities(doc)) {
        if (!('rgb' in e.color) && !('name' in e.color)) {
          expect(e.color, name).toBe(aciColor(e.color.aci));
          if (e.color.aci !== 256) n.aci++;
        }
        if (e.type === 'INSERT') {
          if (e.attribs.length) {
            n.attribsFull++;
            expect(Object.isFrozen(e.attribs), name).toBe(false);
          } else {
            n.attribsEmpty++;
            expect(e.attribs, name).toBe(SHARED_EMPTY_LIST);
          }
        } else if (e.type === 'HATCH') {
          if (e.patternLines.length) n.pattern++;
          else {
            n.solid++;
            expect(e.patternLines, name).toBe(SHARED_EMPTY_LIST);
          }
          if (!e.seedPoints.length) {
            n.noSeed++;
            expect(e.seedPoints, name).toBe(SHARED_EMPTY_LIST);
          }
        } else if (e.type === 'SPLINE') {
          if (isXYZ(e.normal, 0, 0, 1)) {
            n.splineZ++;
            expect(e.normal, name).toBe(Z_AXIS);
          } else if (e.normal) expect(e.normal, name).not.toBe(Z_AXIS);
          if (!e.fitVerts.length) {
            n.fitEmpty++;
            expect(e.fitVerts, name).toBe(EMPTY_F64);
          }
          if (!e.knots.length) {
            n.noKnots++;
            expect(e.knots, name).toBe(SHARED_EMPTY_LIST);
          }
        } else if (e.type === 'LEADER') {
          if (isXYZ(e.horizontalDirection, 1, 0, 0)) {
            n.leaderX++;
            expect(e.horizontalDirection, name).toBe(SHARED_X_DIRECTION);
          }
          for (const p of [e.blockOffset, e.annotationOffset])
            if (isXYZ(p, 0, 0, 0)) {
              n.leaderO++;
              expect(p, name).toBe(SHARED_ORIGIN);
            }
        }
      }
      for (const k of ['aci', 'attribsEmpty', 'attribsFull', 'solid', 'pattern', 'noSeed', 'splineZ', 'fitEmpty'] as const) expect(n[k], `${name} ${k}`).toBeGreaterThan(0);
      // DWG 지시선은 가로 방향·오프셋을 늘 가진다(합성 DXF에는 211·212가 없다). 맞춤점만 있는 DXF 스플라인은 매듭이 없다(DWG는 조정점·매듭을 채운다)
      if (name.startsWith('dwg')) expect(n.leaderX * n.leaderO, name).toBeGreaterThan(0);
      else expect(n.noKnots, name).toBeGreaterThan(0);
    }
  });

  it('트루컬러·색상표 이름 색은 함께 쓰지 않고, ByBlock·색 번호 색은 함께 쓴다', () => {
    const m = makeDoc();
    const colors: CadColor[] = [{ aci: 0 }, { aci: 1 }, { aci: 255 }, { aci: 3, rgb: 0x123456 }, { aci: 5, rgb: 0 }];
    const ms = m.doc.blocks.get('*MODEL_SPACE')!.entities;
    m.unit.forEach((h, i) => (ms.find((e) => e.handle === h)!.color = colors[i]!));
    m.other.forEach((h, i) => (ms.find((e) => e.handle === h)!.color = colors[3 + (i % 2)]!));
    for (const back of [readDxf(writeDxf(m.doc, { version: 'AC1032' }).data), readDwg(writeDwg(m.doc, { version: 'AC1032' }).data), readDwg(writeDwg(m.doc, { version: 'AC1018' }).data)]) {
      for (const [i, h] of m.unit.entries()) expect(byHandle(back, h).color).toBe(aciColor(colors[i]!.aci));
      for (const h of m.other) {
        const c = byHandle(back, h).color;
        expect(Object.isFrozen(c)).toBe(false);
        expect(c.rgb).toBeDefined();
      }
    }
  });

  it('함께 쓰는 값은 저장 바이트를 바꾸지 않는다(함께 쓰지 않은 깊은 사본과 같은 DXF·DWG — 네 판)', () => {
    for (const [name, doc] of docs.slice(1)) {
      pinHeader(doc);
      const copy = unshared(doc);
      for (const version of ['AC1032', 'AC1015'] as const) {
        expect(sameBytes(writeDxf(copy, { version }).data, writeDxf(doc, { version }).data), `${name} DXF ${version}`).toBe(true);
        expect(sameBytes(writeDwg(copy, { version }).data, writeDwg(doc, { version }).data), `${name} DWG ${version}`).toBe(true);
      }
    }
  });

  it('편집(옮기기·분해·복제·속성 그립)이 함께 쓰는 값을 고치지 않고, 고치려 하면 오류가 난다', () => {
    const doc = docs[2]![1];
    const ents = allEntities(doc);
    const ins = ents.find((e): e is InsertEntity => e.type === 'INSERT' && !e.attribs.length)!;
    const hatch = ents.find((e): e is HatchEntity => e.type === 'HATCH' && !e.patternLines.length)!;
    const spline = ents.find((e): e is SplineEntity => e.type === 'SPLINE' && e.normal === (Z_AXIS as Vec3) && !e.fitVerts.length)!;
    const leader = ents.find((e): e is LeaderEntity => e.type === 'LEADER' && e.blockOffset === SHARED_ORIGIN)!;
    const colored = ents.find((e) => e.color === aciColor(e.color.aci) && e.color.aci !== 256)!;
    for (const e of [ins, hatch, spline, leader, colored]) {
      expect(e, e?.type).toBeDefined();
      for (const mat of [affTranslate(5, -3), affRotate(0.7, { x: 1, y: 2 }), affScale(2, 3), affMirror({ x: 0, y: 0 }, { x: 0, y: 1 })]) {
        const r = transformEntity(e, mat, doc).replace![0]!;
        expect(r).not.toBe(e);
      }
      const c = cloneEntity(e);
      expect(c).toStrictEqual(structuredClone(e));
    }
    expect(explodeEntity(ins, doc).add!.length).toBeGreaterThan(0);
    // 복제한 객체의 목록은 제 배열(넣을 수 있다)
    const c = cloneEntity(ins);
    expect(c.attribs).not.toBe(SHARED_EMPTY_LIST);
    c.attribs.push({ ...ins, type: 'ATTRIB' } as unknown as AttribEntity);
    expect(gripMove(ins, 'a0', { x: 1, y: 1 }, doc).replace).toBeUndefined();
    // 함께 쓰는 값은 그대로이고, 고치려 하면 오류가 난다(조용히 다른 객체까지 바뀌지 않는다)
    expect(SHARED_EMPTY_LIST.length + EMPTY_F64.length).toBe(0);
    expect(Z_AXIS).toStrictEqual({ x: 0, y: 0, z: 1 });
    expect(SHARED_ORIGIN).toStrictEqual({ x: 0, y: 0, z: 0 });
    expect(() => ins.attribs.push(c.attribs[0]!)).toThrow(TypeError);
    expect(() => hatch.seedPoints.push({ x: 1, y: 2 })).toThrow(TypeError);
    expect(() => {
      (colored.color as { aci: number }).aci = 2;
    }).toThrow(TypeError);
    expect(() => {
      (leader.blockOffset as { x: number }).x = 2;
    }).toThrow(TypeError);
  });

  it('메인으로 보내면 한 묶음 안에서 빈 목록·빈 평탄 좌표·색을 함께 쓰고(얼리지 않은 사본) 문서는 구조화 복제와 같다', () => {
    for (const [name, doc] of [docs[0]!, docs[2]!]) {
      let asm: DocAssembler | null = null;
      sendDocument(
        doc,
        (d, streamed) => {
          asm = new DocAssembler(structuredClone(d), structuredClone(streamed));
        },
        (p: DocPart, t) => asm!.add(structuredClone(p, { transfer: t })),
        undefined,
        { minEntities: 4, batch: 400 },
      );
      const main = asm!.doc;
      const want = structuredClone(doc);
      ownIndexes(want);
      expect(main, name).toStrictEqual(want);
      const batch = main.blocks.get('*MODEL_SPACE')!.entities.slice(0, 400);
      const ins = batch.filter((e): e is InsertEntity => e.type === 'INSERT' && !e.attribs.length);
      const fit = batch.filter((e): e is SplineEntity => e.type === 'SPLINE' && !e.fitVerts.length);
      // 묶음 안에서 가장 많이 쓴 색 번호(ByLayer 말고)
      const byAci = new Map<number, Entity[]>();
      for (const e of batch) if (e.color.aci !== 256 && !('rgb' in e.color)) byAci.set(e.color.aci, [...(byAci.get(e.color.aci) ?? []), e]);
      const red = [...byAci.values()].sort((a, b) => b.length - a.length)[0] ?? [];
      for (const [list, of] of [
        [ins, (e: InsertEntity) => e.attribs],
        [fit, (e: SplineEntity) => e.fitVerts],
        [red, (e: Entity) => e.color],
      ] as [Entity[], (e: Entity) => object][]) {
        expect(list.length, name).toBeGreaterThan(1);
        for (const e of list) expect(of(e), name).toBe(of(list[0]!));
        expect(Object.isFrozen(of(list[0]!)), name).toBe(false);
      }
    }
  });
});

describe('블록 기준점·무늬 선 대시·편집 결과의 빈 값(736차)', () => {
  /** 기준점 (0, 0, 0)인 블록 B(makeDoc)와 (5, 6, 0)인 블록 C, 대시 있는 무늬 선이 하나 든 정점 섞음 합성 도면 */
  function makeDocs(): [string, CadDocument][] {
    const src = readDxf(mixDxf(1200));
    const b = src.blocks.get('*MODEL_SPACE')!;
    const rec = 'C0FFEE';
    src.blocks.set('C', { name: 'C', handle: 'C0FFEF', recordHandle: rec, basePoint: P(5, 6, 0), flags: 0, entities: [], endHandle: 'C0FFF0', layer: '0' } as BlockDef);
    src.blockRecords.set('C', { name: 'C', handle: rec, flags: 0, insertUnits: 0, explodable: true, scalable: true });
    const h = b.entities.find((e): e is HatchEntity => e.type === 'HATCH' && e.patternLines.length > 0)!;
    h.patternLines = [h.patternLines[0]!, { angle: 0, base: { x: 1, y: 2 }, offset: { x: 0, y: 3 }, dashes: [2, -1] }];
    return [
      ['dxf2018', readDxf(writeDxf(src, { version: 'AC1032' }).data)],
      ['dxf2000', readDxf(writeDxf(src, { version: 'AC1015' }).data)],
      ['dwg2018', readDwg(writeDwg(src, { version: 'AC1032' }).data)],
      ['dwg2000', readDwg(writeDwg(src, { version: 'AC1015' }).data)],
    ];
  }
  const docs = makeDocs();

  it('DXF·DWG(네 판)를 읽으면 기준점 (0, 0, 0)인 블록은 얼린 원점 하나를 함께 쓰고, 다른 기준점은 제 점이다', () => {
    for (const [name, doc] of docs) {
      let origin = 0;
      for (const b of doc.blocks.values()) {
        if (isXYZ(b.basePoint, 0, 0, 0)) {
          origin++;
          expect(b.basePoint, `${name} ${b.name}`).toBe(SHARED_ORIGIN);
        } else expect(b.basePoint, `${name} ${b.name}`).not.toBe(SHARED_ORIGIN);
      }
      // 모형·배치 공간과 합성 도면의 블록
      expect(origin, name).toBeGreaterThan(2);
      const c = doc.blocks.get('C')!.basePoint;
      expect(c, name).toStrictEqual(P(5, 6, 0));
      expect(Object.isFrozen(c), name).toBe(false);
    }
  });

  it('실선 무늬 선의 빈 대시는 함께 쓰는 얼린 빈 배열이고, 대시가 있으면 제 배열이다(네 판)', () => {
    for (const [name, doc] of docs) {
      let solidLines = 0;
      let dashed = 0;
      for (const e of allEntities(doc)) {
        if (e.type !== 'HATCH') continue;
        for (const l of e.patternLines) {
          if (l.dashes.length) {
            dashed++;
            expect(l.dashes, name).toStrictEqual([2, -1]);
            expect(Object.isFrozen(l.dashes), name).toBe(false);
          } else {
            solidLines++;
            expect(l.dashes, name).toBe(SHARED_EMPTY_LIST);
          }
        }
      }
      expect(solidLines, name).toBeGreaterThan(10);
      expect(dashed, name).toBe(1);
    }
  });

  it('함께 쓰는 블록 기준점·대시는 저장 바이트를 바꾸지 않는다(함께 쓰지 않은 깊은 사본과 같은 DXF·DWG)', () => {
    for (const [name, doc] of [docs[0]!, docs[2]!]) {
      pinHeader(doc);
      const copy = unshared(doc);
      expect(copy.blocks.get('*MODEL_SPACE')!.basePoint).not.toBe(SHARED_ORIGIN);
      for (const version of ['AC1032', 'AC1015'] as const) {
        expect(sameBytes(writeDxf(copy, { version }).data, writeDxf(doc, { version }).data), `${name} DXF ${version}`).toBe(true);
        expect(sameBytes(writeDwg(copy, { version }).data, writeDwg(doc, { version }).data), `${name} DWG ${version}`).toBe(true);
      }
    }
  });

  it('편집 결과(특성 사본·옮기기·돌리기·축척·대칭·조정점 그립·맞춤 지우기·닫기)가 빈 맞춤점·빈 목록을 함께 쓰는 값으로 남기고, 값은 같다', () => {
    const dxf = allEntities(docs[0]![1]);
    const dwgDoc = docs[2]![1];
    const dwg = allEntities(dwgDoc);
    const ctrl = dwg.find((e): e is SplineEntity => e.type === 'SPLINE' && !e.fitVerts.length && e.controlVerts.length >= 12)!;
    const fit = dwg.find((e): e is SplineEntity => e.type === 'SPLINE' && e.fitVerts.length >= 6 && e.controlVerts.length >= 6)!;
    const fitOnly = dxf.find((e): e is SplineEntity => e.type === 'SPLINE' && !e.knots.length)!;
    const solid = dwg.find((e): e is HatchEntity => e.type === 'HATCH' && !e.patternLines.length)!;
    const ansi = dwg.find((e): e is HatchEntity => e.type === 'HATCH' && e.patternLines.length === 1 && !e.patternLines[0]!.dashes.length)!;
    const bare = dwg.find((e): e is InsertEntity => e.type === 'INSERT' && !e.attribs.length)!;
    const withAtt = dwg.find((e): e is InsertEntity => e.type === 'INSERT' && e.attribs.length > 0)!;
    for (const e of [ctrl, fit, fitOnly, solid, ansi, bare, withAtt]) expect(e).toBeDefined();
    // 특성 바꾸기·복사의 깊은 사본: 빈 맞춤점(조정점만 있는 스플라인)·빈 조정점(맞춤점만 있는 DXF 스플라인)은 함께 쓰고 값은 구조화 복제와 같다
    for (const [e, empty] of [
      [ctrl, (x: SplineEntity) => x.fitVerts],
      [fitOnly, (x: SplineEntity) => x.controlVerts],
    ] as const) {
      expect(empty(e)).toBe(EMPTY_F64);
      const c = cloneEntity(e);
      expect(empty(c)).toBe(EMPTY_F64);
      expect(c).toStrictEqual(structuredClone(e));
    }
    expect(cloneEntity(fit).fitVerts).not.toBe(fit.fitVerts);
    const nonSim = affScale(2, 3);
    for (const mat of [affTranslate(5, -3), affRotate(0.7, { x: 1, y: 2 }), nonSim, affMirror({ x: 0, y: 0 }, { x: 0, y: 1 })]) {
      const one = <T extends Entity>(e: T) => transformEntity(e, mat, dwgDoc).replace![0] as T;
      const s = one(solid);
      expect([s.patternLines, s.seedPoints]).toStrictEqual([SHARED_EMPTY_LIST, SHARED_EMPTY_LIST]);
      expect(s.patternLines).toBe(SHARED_EMPTY_LIST);
      expect(s.seedPoints).toBe(SHARED_EMPTY_LIST);
      const a = one(ansi);
      expect(a.patternLines.length).toBe(1);
      expect(a.patternLines[0]!.dashes).toBe(SHARED_EMPTY_LIST);
      expect(one(bare).attribs).toBe(SHARED_EMPTY_LIST);
      const w = one(withAtt);
      expect(w.attribs.length).toBe(withAtt.attribs.length);
      expect(Object.isFrozen(w.attribs)).toBe(false);
      // 맞춤점만 있는 스플라인: 닮음 변환은 매듭 없이 함께 쓰는 빈 배열, 닮음이 아니면 조정점 정의로 바꿔 매듭이 생긴다
      const k = one(fitOnly).knots;
      if (mat === nonSim) expect(k.length).toBeGreaterThan(0);
      else expect(k).toBe(SHARED_EMPTY_LIST);
      expect(one(ctrl).fitVerts).toBe(EMPTY_F64);
    }
    // 대시가 있는 무늬 선은 옮겨도 제 배열(축척을 곱한 값)
    const dashedHatch = dwg.find((e): e is HatchEntity => e.type === 'HATCH' && e.patternLines.some((l) => l.dashes.length > 0))!;
    const moved = transformEntity(dashedHatch, affScale(2, 2), dwgDoc).replace![0] as HatchEntity;
    expect(moved.patternLines.find((l) => l.dashes.length)!.dashes).toStrictEqual([4, -2]);
    // 조정점을 옮기거나 맞춤 정의를 지우거나 닫으면 맞춤점은 함께 쓰는 빈 평탄 좌표
    expect((gripMove(ctrl, 'c1', { x: 1, y: 1 }, dwgDoc).replace![0] as SplineEntity).fitVerts).toBe(EMPTY_F64);
    expect(purgeFit(fit).fitVerts).toBe(EMPTY_F64);
    expect(closeSpline(ctrl)!.fitVerts).toBe(EMPTY_F64);
    // 원본은 그대로
    expect(fit.fitVerts.length).toBeGreaterThan(0);
    expect(SHARED_EMPTY_LIST.length + EMPTY_F64.length).toBe(0);
  });
});
