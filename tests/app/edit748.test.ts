// @vitest-environment jsdom
/**
 * 748차(표는 docs/CHANGELOG.md 748차 절): 답을 손으로 아는 작은 도면으로 편집·물음 명령의 값을 견준다.
 *  (가) 열린 폴리선의 면적이 특성 칸·LIST에 없고, 3D 폴리선의 AREA 둘레가 평면도 길이였고, MASSPROP의 원·호 값이 AREA와 끝자리가 달랐다.
 *  (나) MEASUREANGLE이 폴리선의 변을 받지 않았다.
 *  (다) DIVIDE가 닫힌 객체의 시작점을 빠뜨렸고(원 4등분이 세 점), DIVIDE·MEASURE·LENGTHEN이 기운 선·3D 폴리선을 평면도 길이로 재고 점을 시작점의 Z에 놓았다.
 *  (라) 좌표와 배열 간격이 피트-인치를 받지 않았다.
 *  (마) 대화 상자의 미리 채운 첫 칸이 골라지지 않아 친 글이 뒤에 붙었다.
 */
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { App } from '../../src/app/app';
import { registerArrayCommands } from '../../src/app/arraycmd';
import { parsePointInput } from '../../src/app/commandline';
import { registerCommands } from '../../src/app/commands';
import { entityProperties } from '../../src/app/inquiry';
import { resultDialog } from '../../src/app/mgr-ui';
import { registerModifyCommands } from '../../src/app/modify';
import { registerModify2Commands } from '../../src/app/modify2';
import { geometryFields } from '../../src/app/propedit';
import type { Entity, Vec3 } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { packPoly, polyVertices } from '../../src/core/polyverts';
import type { UnitSettings } from '../../src/core/units';
import { type Input, makeHarness } from '../cmds2/harness';
import { NEG_Z, P, arc, circle, line, lw, poly2d, spline } from '../edit/make';

const B1 = 1; // 볼록도 1 = 반원
const slot = () => lw([[0, 0], [40, 0, B1], [40, 20], [0, 20, B1]], true);
const line3 = (a: Vec3, b: Vec3): Entity => ({ ...line(0, 0, 0, 0), start: a, end: b }) as Entity;
const poly3 = (...vs: [number, number, number][]): Entity => ({ ...poly2d([]), kind: '3d', flags: 8, ...packPoly(vs.map(([x, y, z]) => ({ location: P(x, y, z), bulge: 0, startWidth: 0, endWidth: 0, flags: 32 }))) }) as Entity;

async function run(cmd: string, es: Entity[], inputs: (h: string[]) => Input[], header: Record<string, number> = {}) {
  const h = makeHarness((doc) => {
    doc.header.set('$INSUNITS', 0);
    for (const [k, v] of Object.entries(header)) doc.header.set(k, v);
  });
  const app = h.app as App;
  (app as unknown as { entity(x: string): Entity | undefined }).entity = (x) => h.doc.entityIndex.get(x);
  registerCommands(app);
  registerModifyCommands(app);
  registerModify2Commands(app);
  registerArrayCommands(app);
  const hs = es.map((e) => h.add({ ...e, handle: '' } as Entity).handle);
  await h.run(cmd, inputs(hs));
  const model = h.doc.blocks.get(MODEL_SPACE)!.entities;
  return { printed: h.printed, prompts: h.prompts, old: hs.map((x) => h.doc.entityIndex.get(x)!), added: model.filter((e) => !hs.includes(e.handle)), doc: h.doc };
}
const r4 = (v: number) => +v.toFixed(4) + 0;
const at3 = (p: Vec3) => [r4(p.x), r4(p.y), r4(p.z)];
const points = (es: Entity[]) => es.map((e) => at3((e as { position: Vec3 }).position));
const UNITS = { lunits: 2, luprec: 4, aunits: 0, auprec: 0, insunits: 0 } as UnitSettings;
const row = (e: Entity, k: string): string | undefined =>
  entityProperties(makeHarness().doc, e, UNITS)
    .flatMap((g) => g.rows)
    .find((r) => r.k === k)?.v;

describe('면적·둘레', () => {
  it('열린 폴리선도 끝점을 이은 면적을 보이고(마지막 정점의 볼록도는 빼고) 닫힌 평면 스플라인도 — 열린 스플라인·3D 폴리선은 줄이 없다', () => {
    // 30 × 20 ㄷ자 = 600, 가운데 변이 지름 20 반원이면 600 + 50π
    expect(parseFloat(row(lw([[0, 0], [30, 0], [30, 20], [0, 20]]), '면적')!)).toBeCloseTo(600, 3);
    expect(parseFloat(row(lw([[0, 0], [30, 0, B1], [30, 20], [0, 20, B1]]), '면적')!)).toBeCloseTo(600 + 50 * Math.PI, 3);
    expect(parseFloat(row(poly2d([[0, 0], [30, 0], [30, 20], [0, 20, B1]]), '면적')!)).toBeCloseTo(600, 3);
    expect(parseFloat(row(slot(), '면적')!)).toBeCloseTo(800 + 100 * Math.PI, 3);
    // 1차 스플라인 네모
    expect(parseFloat(row(spline([[0, 0], [30, 0], [30, 20], [0, 20], [0, 0]], 1, true), '면적')!)).toBeCloseTo(600, 3);
    expect(row(spline([[0, 0], [30, 0], [30, 20], [0, 20]], 1), '면적')).toBeUndefined();
    expect(row(poly3([0, 0, 0], [30, 0, 0], [30, 20, 5]), '면적')).toBeUndefined();
  });
  it('AREA의 둘레는 LIST와 같은 실제 길이 — 3D 폴리선 30 + 50 + 30 = 110(전에는 평면도 90)', async () => {
    const r = await run('AREA', [poly3([0, 0, 0], [30, 0, 0], [60, 0, 40], [60, 30, 40])], (h) => ['O', { pick: h[0]!, at: [10, 0] }]);
    expect(r.printed.join('\n')).toMatch(/둘레 = 110\.0000/);
  });
  it('MASSPROP의 원·호가 든 고리는 AREA와 같은 값(정확한 곡선) — UCS를 돌려도', async () => {
    for (const e of [circle(50, 10, 10), { ...circle(-50, 10, 10), extrusion: { ...NEG_Z } } as Entity]) {
      const t = (await run('MASSPROP', [e], (h) => [{ sel: h }, ''])).printed.join('\n').replace(/ +/g, ' ');
      expect(t).toContain('면적: 314.1593');
      expect(t).toContain('둘레: 62.8319');
      expect(t).toMatch(/경계 상자: X: 40\.0000 -- 60\.0000/);
      expect(t).toMatch(/도심: X: 50\.0000/);
      // πr⁴/4 = 7853.9816, 옮긴 축은 + A·d²
      expect(t).toContain('I: 7853.9816');
      expect(t).toContain('관성 모멘트: X: 39269.9082');
    }
    const t = (await run('MASSPROP', [slot()], (h) => [{ sel: h }, ''])).printed.join('\n').replace(/ +/g, ' ');
    expect(t).toContain(`면적: ${(800 + 100 * Math.PI).toFixed(4)}`);
    expect(t).toContain(`둘레: ${(80 + 20 * Math.PI).toFixed(4)}`);
    // 구멍(안의 원)은 그대로 뺀다
    const t2 = (await run('MASSPROP', [slot(), circle(20, 10, 5)], (h) => [{ sel: h }, ''])).printed.join('\n').replace(/ +/g, ' ');
    expect(t2).toContain(`면적: ${(800 + 75 * Math.PI).toFixed(4)}`);
  });
});

describe('MEASUREANGLE', () => {
  const angle = async (es: Entity[], picks: (h: string[]) => Input[]) => (await run('MEASUREANGLE', es, picks)).printed.at(-1)!;
  it('폴리선의 변: 같은 폴리선의 두 변·선과 섞어서·호 세그먼트', async () => {
    const p = lw([[0, 0], [30, 0], [60, 30], [60, 60, B1], [40, 60]]);
    expect(await angle([p], (h) => [{ pick: h[0]!, at: [10, 0] }, { pick: h[0]!, at: [45, 15] }])).toMatch(/^각도 = 45°? {2}\(보각 135°?\)$/);
    expect(await angle([p, line(0, 50, 10, 60)], (h) => [{ pick: h[1]!, at: [5, 55] }, { pick: h[0]!, at: [60, 45] }])).toMatch(/^각도 = 45/);
    expect(await angle([p], (h) => [{ pick: h[0]!, at: [50, 70] }])).toMatch(/^각도 = 180/);
    expect(await angle([poly3([0, 0, 0], [30, 0, 9], [30, 30, 9])], (h) => [{ pick: h[0]!, at: [10, 0] }, { pick: h[0]!, at: [30, 10] }])).toMatch(/^각도 = 90/);
  });
  it('선·호는 그대로, 둘째로 호 세그먼트·원을 고르면 알린다', async () => {
    expect(await angle([line(0, 0, 10, 0), line(0, 0, 10, 10)], (h) => [{ pick: h[0]!, at: [5, 0] }, { pick: h[1]!, at: [5, 5] }])).toMatch(/^각도 = 45/);
    expect(await angle([arc(0, 0, 10, 300, 60)], (h) => [{ pick: h[0]!, at: [10, 0] }])).toMatch(/^각도 = 120/);
    expect(await angle([line(0, 0, 10, 0), slot()], (h) => [{ pick: h[0]!, at: [5, 0] }, { pick: h[1]!, at: [50, 10] }])).toBe('선이 아닙니다.');
    expect(await angle([line(0, 0, 10, 0), circle(5, 5, 3)], (h) => [{ pick: h[0]!, at: [5, 0] }, { pick: h[1]!, at: [8, 5] }])).toBe('선이 아닙니다.');
  });
});

describe('DIVIDE·MEASURE', () => {
  it('닫힌 객체를 n등분하면 시작점부터 n개(원 0°, 닫힌 폴리선 첫 정점), 열린 객체는 n − 1개', async () => {
    const div = async (e: Entity, pick: [number, number], n: string) => points((await run('DIVIDE', [e], (h) => [{ pick: h[0]!, at: pick }, n])).added);
    const four = [[60, 10, 0], [50, 20, 0], [40, 10, 0], [50, 0, 0]];
    expect(await div(circle(50, 10, 10), [60, 10], '4')).toEqual(four);
    expect((await div({ ...circle(-50, 10, 10), extrusion: { ...NEG_Z } } as Entity, [60, 10], '4')).map(String).sort()).toEqual(four.map(String).sort());
    expect(await div(lw([[0, 0], [40, 0], [40, 40], [0, 40]], true), [20, 0], '4')).toEqual([[0, 0, 0], [40, 0, 0], [40, 40, 0], [0, 40, 0]]);
    expect(await div(line(0, 0, 40, 0), [20, 0], '4')).toEqual([[10, 0, 0], [20, 0, 0], [30, 0, 0]]);
  });
  it('기운 선·3D 폴리선은 실제 길이로 나누고 점은 곡선 위 Z에(전에는 평면도 길이·시작점의 Z)', async () => {
    const l = line3(P(0, 0, 0), P(30, 0, 40));
    expect(points((await run('DIVIDE', [l], (h) => [{ pick: h[0]!, at: [10, 0] }, '2'])).added)).toEqual([[15, 0, 20]]);
    expect(points((await run('MEASURE', [l], (h) => [{ pick: h[0]!, at: [1, 0] }, '20'])).added)).toEqual([[12, 0, 16], [24, 0, 32]]);
    // 끝에 가까이 고르면 끝에서
    expect(points((await run('MEASURE', [l], (h) => [{ pick: h[0]!, at: [29, 0] }, '20'])).added)).toEqual([[18, 0, 24], [6, 0, 8]]);
    // 수직 세그먼트(평면도 길이 0)도 길이에 든다: 10 + 20 + 10 = 40
    const p = poly3([0, 0, 0], [10, 0, 0], [10, 0, 20], [20, 0, 20]);
    expect(points((await run('DIVIDE', [p], (h) => [{ pick: h[0]!, at: [5, 0] }, '4'])).added)).toEqual([[10, 0, 0], [10, 0, 10], [10, 0, 20]]);
    // Z가 바뀌는 스플라인(1차 = 직선 0,0,0 → 30,0,40)
    const s = { ...spline([[0, 0], [30, 0]], 1), controlVerts: new Float64Array([0, 0, 0, 30, 0, 40]) } as Entity;
    expect(points((await run('DIVIDE', [s], (h) => [{ pick: h[0]!, at: [10, 0] }, '2'])).added)).toEqual([[15, 0, 20]]);
  });
});

describe('LENGTHEN', () => {
  it('기운 선·3D 폴리선: 보이는 길이와 합계·증분·동적이 실제 길이', async () => {
    const l = line3(P(0, 0, 0), P(30, 0, 40));
    const end = async (...i: Input[]) => {
      const r = await run('LENGTHEN', [l], (h) => i.map((x) => (typeof x === 'object' && 'pick' in x ? { ...x, pick: h[0]! } : x)));
      return { t: r.printed[0], p: at3((r.old[0] as { end: Vec3 }).end) };
    };
    const pick = { pick: '', at: [29, 0] as [number, number] };
    const a = await end(pick, 'T', '100', pick, '');
    expect(a.t).toBe('현재 길이: 50.0000');
    expect(a.p).toEqual([60, 0, 80]);
    expect((await end('DE', '10', pick, '')).p).toEqual([36, 0, 48]);
    expect((await end('DE', '-10', pick, '')).p).toEqual([24, 0, 32]);
    expect((await end('P', '50', pick, '')).p).toEqual([15, 0, 20]);
    expect((await end('DY', pick, '45,7', '')).p).toEqual([45, 0, 60]);
    const q = (await run('LENGTHEN', [poly3([0, 0, 0], [10, 0, 0], [40, 0, 40])], (h) => ['DE', '10', { pick: h[0]!, at: [39, 0] }, ''])).old[0]!;
    expect(row(q, '길이')).toMatch(/^70\.0000/);
  });
  it('3D 폴리선의 수직 세그먼트가 LENGTHEN·BREAK·TRIM·EXTEND 뒤에도 남는다(전에는 정점이 사라져 비스듬한 변)', async () => {
    const p = () => poly3([0, 0, 0], [10, 0, 0], [10, 0, 20], [20, 0, 20]);
    const cut = line(15, -5, 15, 5);
    const far = line(30, -5, 30, 5);
    const verts = (e: Entity) => polyVertices(e as never).map((v) => at3(v.location));
    const head = [[0, 0, 0], [10, 0, 0], [10, 0, 20]];
    const one = async (cmd: string, es: Entity[], i: (h: string[]) => Input[]) => verts((await run(cmd, es, i)).old[0]!);
    expect(await one('LENGTHEN', [p()], (h) => ['DE', '5', { pick: h[0]!, at: [19, 0] }, ''])).toEqual([...head, [25, 0, 20]]);
    expect(await one('LENGTHEN', [p()], (h) => ['T', '20', { pick: h[0]!, at: [19, 0] }, ''])).toEqual([[0, 0, 0], [10, 0, 0], [10, 0, 10]]);
    expect(await one('BREAK', [p()], (h) => [{ pick: h[0]!, at: [15, 0] }, '20,0'])).toEqual([...head, [15, 0, 20]]);
    expect(await one('TRIM', [p(), cut], (h) => ['T', { sel: [h[1]!] }, { pick: h[0]!, at: [18, 0] }, ''])).toEqual([...head, [15, 0, 20]]);
    expect(await one('EXTEND', [p(), far], (h) => ['B', { sel: [h[1]!] }, { pick: h[0]!, at: [18, 0] }, ''])).toEqual([...head, [30, 0, 20]]);
    // 끝이 수직이면 그 방향으로
    expect(await one('LENGTHEN', [poly3([0, 0, 0], [10, 0, 0], [10, 0, 20])], (h) => ['DE', '5', { pick: h[0]!, at: [10, 0] }, ''])).toEqual([[0, 0, 0], [10, 0, 0], [10, 0, 25]]);
    const l = (await run('LENGTHEN', [line3(P(5, 5, 10), P(5, 5, 0))], (h) => ['T', '30', { pick: h[0]!, at: [5, 5] }, ''])).old[0] as { start: Vec3; end: Vec3 };
    expect([at3(l.start), at3(l.end)]).toEqual([[5, 5, 10], [5, 5, -20]]);
  });
  it('사이각은 도면 각도 단위로(전에는 늘 도의 소수 넷째 자리)', async () => {
    const t = async (header: Record<string, number>) => (await run('LENGTHEN', [arc(0, 0, 10, 0, 90)], (h) => [{ pick: h[0]!, at: [10, 0] }, 'DE', '1', ''], header)).printed[0];
    expect(await t({ $AUNITS: 0, $AUPREC: 2 })).toMatch(/^현재 길이: 15\.7080, 사이각: 90\.00°?$/);
    expect(await t({ $AUNITS: 1, $AUPREC: 4 })).toBe('현재 길이: 15.7080, 사이각: 90d0\'0"');
    expect(await t({ $AUNITS: 2, $AUPREC: 0 })).toBe('현재 길이: 15.7080, 사이각: 100g');
  });
});

describe('피트-인치 입력', () => {
  it('좌표·극좌표·직접 거리', () => {
    const last = { x: 10, y: 20 };
    const p = (t: string, unit = true) => parsePointInput(t, last, { x: 3, y: 4 }, 0, {}, unit);
    expect(p(`1',6"`)).toEqual({ x: 12, y: 6 });
    expect(p(`@2'6-1/2",-1'`)).toEqual({ x: 40.5, y: 8 });
    expect(p(`@1/2,0`)).toEqual({ x: 10.5, y: 20 });
    expect(p(`5',0,1'6"`)).toEqual({ x: 60, y: 0, z: 18 });
    const q = p(`@72'8"<90`)!;
    expect([r4(q.x), r4(q.y)]).toEqual([10, 892]);
    // `<` 뒤의 '·"는 분·초
    const a = p(`@1'<45d30'`)!;
    expect(r4(Math.atan2(a.y - 20, a.x - 10) * (180 / Math.PI))).toBe(45.5);
    expect(p(`2'1"`)).toEqual({ x: 25, y: 40 });
    // 글을 받는 물음의 글 하나는 전처럼 글로 넘긴다
    expect(p(`2'1"`, false)).toBeNull();
    for (const t of [`a',b"`, `1',`, `1/0,2`, `'`, `6 1/2",0`]) expect(p(t), t).toBeNull();
    // 숫자는 전과 같다
    expect(p('5')).toEqual({ x: 13, y: 24 });
    expect(p('@5')).toBeNull();
    expect(p('#5')).toBeNull();
  });
  it('배열 간격 2\'6"(전에는 「잘못된 식입니다」)', async () => {
    const r = await run('ARRAYRECT', [circle(0, 0, 5)], (h) => [{ sel: h }, 'AS', 'N', 'COU', '2', '2', 'S', `2'6"`, `1'6-1/2"`, 'X'], { $LUNITS: 4 });
    expect(r.printed.join('\n')).not.toContain('잘못된 식');
    const c = r.added.concat(r.old).filter((e) => e?.type === 'CIRCLE').map((e) => at3((e as { center: Vec3 }).center));
    expect(c.map(String).sort()).toEqual(['0,0,0', '0,18.5,0', '30,0,0', '30,18.5,0']);
  });
});

describe('돌출 방향이 −Z인 호의 각도(748차 결정 — 그대로)', () => {
  it('중심은 화면 자리(WCS), 시작·끝 각도는 객체 좌표계(ECS)의 저장 값 — 특성 칸·LIST가 같고 넣은 값도 같은 뜻', () => {
    // 화면에서 보이는 호: 중심 (50,10), 0°~60°. 저장 값은 120°~180°
    const e = { ...arc(-50, 10, 10, 120, 180), extrusion: { ...NEG_Z } } as Entity;
    expect(row(e, '시작 각도')).toMatch(/^120/);
    expect(row(e, '끝 각도')).toMatch(/^180/);
    expect(row(e, '중심')).toMatch(/^50/);
    const f = geometryFields('ARC').find((x) => x.label === '시작 각도')!;
    expect(f.get(e)).toBe((e as { startAngle: number }).startAngle);
  });
});

describe('대화 상자의 첫 칸', () => {
  beforeAll(() => {
    document.body.replaceChildren();
  });
  afterEach(() => document.querySelectorAll('.dialog-back').forEach((x) => x.remove()));
  const open = async (el: HTMLElement) => {
    const body = document.createElement('div');
    body.append(el);
    void resultDialog('시험', body, { submit: () => 1 });
    await new Promise((r) => setTimeout(r));
  };
  it('미리 채운 글이 골라진 채 열린다 — 치면 바뀐다(여러 줄 칸·목록은 그대로)', async () => {
    const input = Object.assign(document.createElement('input'), { value: '블록1' });
    await open(input);
    expect(document.activeElement).toBe(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 3]);
    const area = Object.assign(document.createElement('textarea'), { value: '여러 줄' });
    await open(area);
    expect(document.activeElement).toBe(area);
    expect(area.selectionEnd! - area.selectionStart!).toBe(0);
  });
});
