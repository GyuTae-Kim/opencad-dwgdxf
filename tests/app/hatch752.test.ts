// @vitest-environment jsdom
/**
 * 752차(표는 docs/CHANGELOG.md 752차 절): 답을 손으로 아는 작은 도면으로 해치의 값을 견준다.
 *  (가) 서로 걸친 경계의 넓이가 고리 넓이의 합이었다(40 × 30 네모 둘이 20 × 20 겹치면 2,400 — 무늬가 덮는 곳은 1,600).
 *  (나) 무늬의 각도와 원점이 UCS를 따르지 않고, -HATCH에서 저장한 원점을 HATCH가 쓰지 않았다(도움말: 각도는 지금 UCS의 X축 기준, 원점은 처음에 지금 UCS의 원점).
 *  (다) 해치 편집이 간격·축척·섬 방식만 바꿔도 무늬의 원점을 0,0으로 되돌렸다.
 *  (라) 선택 추가(ADDSELECTED)가 사용자 정의 무늬의 간격을 잃었다.
 */
import { describe, expect, it } from 'vitest';
import { registerAddSelected } from '../../src/app/addselected';
import type { App } from '../../src/app/app';
import { registerCommands } from '../../src/app/commands';
import { registerDashHatchCommands } from '../../src/app/dashcmds-hatch';
import { registerHatchCommands, settingsOf } from '../../src/app/hatchcmd';
import { registerHatchEditCommands } from '../../src/app/hatchedit';
import { entityProperties, hatchArea } from '../../src/app/inquiry';
import { registerModifyCommands } from '../../src/app/modify';
import { packBulge } from '../../src/core/lwpoly';
import type { Entity, HatchEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { hatchOrigin } from '../../src/edit/editcmds2/hatch';
import { type Harness, type Input, makeHarness } from '../cmds2/harness';
import { circle, lw } from '../edit/make';

const D = 180 / Math.PI;
const n = (v: number) => +v.toFixed(4) + 0;
type Ring = [number, number, number?][];
const box = (x: number, y: number, w: number, h: number): Ring => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
/** 0 일반 · 1 외부 · 2 무시 */
const hatch = (rings: Ring[], style: number): HatchEntity =>
  ({
    ...entityDefaults(),
    type: 'HATCH',
    handle: 'H',
    patternName: 'SOLID',
    solid: true,
    associative: false,
    hatchStyle: style,
    patternType: 1,
    patternAngle: 0,
    patternScale: 1,
    patternDouble: false,
    elevation: 0,
    paths: rings.map((r) => ({ flags: 3, polyline: { closed: true, verts: packBulge(r.map(([x, y, bulge = 0]) => ({ x, y, bulge }))) }, sources: [] })),
    patternLines: [],
    seeds: [],
  }) as unknown as HatchEntity;

describe('걸친 경계의 넓이', () => {
  /** 네모들만 든 도면을 1 × 1 칸으로 센 넓이(점을 품은 고리 수 — 일반 홀수, 외부 하나, 무시 하나 이상) */
  const counted = (rings: Ring[], style: number) => {
    let a = 0;
    for (let x = -10.5; x < 110; x++)
      for (let y = -10.5; y < 80; y++) {
        const c = rings.filter((r) => x > r[0]![0] && x < r[2]![0] && y > r[0]![1] && y < r[2]![1]).length;
        if (style === 0 ? c % 2 : style === 1 ? c === 1 : c > 0) a++;
      }
    return a;
  };
  it('겹친 네모 둘: 일반·외부 1,600, 무시 2,000(전에는 셋 다 2,400)', () => {
    expect([0, 1, 2].map((s) => n(hatchArea(hatch([box(0, 0, 40, 30), box(20, 10, 40, 30)], s))))).toEqual([1600, 1600, 2000]);
  });
  it.each([
    ['셋이 겹침', [box(0, 0, 40, 30), box(20, 10, 40, 30), box(30, 0, 5, 50)]],
    ['바깥에 걸친 섬', [box(0, 0, 40, 30), box(30, 10, 20, 10)]],
    ['바깥 안의 겹친 섬 둘', [box(0, 0, 100, 60), box(10, 10, 30, 20), box(30, 20, 30, 20)]],
    ['맞닿은 둘', [box(0, 0, 40, 30), box(40, 0, 40, 30)]],
    ['떨어진 둘', [box(0, 0, 40, 30), box(50, 0, 40, 30)]],
    ['세 겹', [box(0, 0, 100, 60), box(10, 10, 60, 40), box(20, 20, 10, 10)]],
  ] as [string, Ring[]][])('%s: 칸을 센 값과 같다', (_, rings) => {
    for (const s of [0, 1, 2]) expect(n(hatchArea(hatch(rings, s))), `섬 방식 ${s}`).toBe(counted(rings, s));
  });
  it('겹친 원 둘(r 10, 사이 10)은 활꼴 둘의 넓이를 손으로 센 값', () => {
    const lens = 2 * 100 * Math.acos(0.5) - 5 * Math.sqrt(300);
    const disc = (x: number): Ring => [[x - 10, 0, 1], [x + 10, 0, 1]];
    const [a, b, c] = [0, 1, 2].map((s) => hatchArea(hatch([disc(0), disc(10)], s)));
    expect(a).toBeCloseTo(200 * Math.PI - 2 * lens, 4);
    expect(b).toBeCloseTo(200 * Math.PI - 2 * lens, 4);
    expect(c).toBeCloseTo(200 * Math.PI - lens, 4);
  });
  it('걸치지 않은 경계는 전처럼: 100 × 60 안 원 r 20 안 6 × 6', () => {
    const rings: Ring[] = [box(0, 0, 100, 60), [[30, 30, 1], [70, 30, 1]], box(47, 27, 6, 6)];
    const area = [0, 1, 2].map((s) => hatchArea(hatch(rings, s)));
    expect(area[0]).toBeCloseTo(6000 - 400 * Math.PI + 36, 4);
    expect(area[1]).toBeCloseTo(6000 - 400 * Math.PI, 4);
    expect(area[2]).toBeCloseTo(6000, 4);
  });
});

function make(es: Entity[], header: Record<string, unknown> = {}): Harness {
  const h = makeHarness((doc) => {
    doc.header.set('$INSUNITS', 0);
    for (const [k, v] of Object.entries(header)) doc.header.set(k, v as never);
  });
  const app = h.app as App;
  (app as unknown as { entity(x: string): Entity | undefined }).entity = (x) => h.doc.entityIndex.get(x);
  (app as unknown as { findCommand(x: string): unknown }).findCommand = (x) => (app as unknown as { commands: Map<string, unknown> }).commands.get(x);
  for (const r of [registerCommands, registerModifyCommands, registerHatchCommands, registerHatchEditCommands, registerDashHatchCommands, registerAddSelected]) r(app);
  for (const e of es) h.add({ ...e, handle: '' } as Entity);
  return h;
}
const hatches = (h: Harness) => h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is HatchEntity => e.type === 'HATCH');
const last = (h: Harness) => hatches(h).at(-1)!;
const wall = () => lw(box(0, 0, 100, 60) as [number, number][], true);
const at = (x: number, y: number): Input => ({ click: [x, y] });
/** 무늬 선마다 [각도, 원점 x, 원점 y, 줄 간격] */
const lines = (e: HatchEntity) => e.patternLines.map((l) => [n(l.angle * D), n(l.base.x), n(l.base.y), n(Math.abs(-Math.sin(l.angle) * l.offset.x + Math.cos(l.angle) * l.offset.y))]);
const c30 = Math.cos(Math.PI / 6);
/** 원점 (10, 10)에서 30도 돌린 UCS */
const UCS = { $UCSORG: { x: 10, y: 10, z: 0 }, $UCSXDIR: { x: c30, y: 0.5, z: 0 }, $UCSYDIR: { x: -0.5, y: c30, z: 0 } };

describe('무늬의 각도와 원점', () => {
  it('세계 좌표계에서는 전처럼 0,0에서 잰 각도', async () => {
    const h = make([wall()]);
    Object.assign(settingsOf(h.st), { pattern: '_USER', userSpacing: 5, angle: 30 / D });
    await h.run('HATCH', [at(5, 5), '']);
    expect(lines(last(h))).toEqual([[30, 0, 0, 5]]);
  });
  it('돌린 UCS: 각도 0은 그 X축을 따르고 원점은 UCS의 원점', async () => {
    const h = make([wall()], UCS);
    Object.assign(settingsOf(h.st), { pattern: '_USER', userSpacing: 5, angle: 0 });
    await h.run('HATCH', [at(5, 5), '']);
    expect(lines(last(h))).toEqual([[30, 10, 10, 5]]);
    expect(last(h).patternAngle * D).toBeCloseTo(30, 9);
  });
  it('-HATCH에서 기본 원점으로 저장한 점을 HATCH도 쓴다', async () => {
    const h = make([wall()]);
    await h.run('-HATCH', ['P', 'U', '30', '5', 'Y', 'O', 'S', '10,5', 'Y', at(5, 5), '']);
    expect(lines(last(h))).toEqual([[30, 10, 5, 5], [120, 10, 5, 5]]);
    await h.run('HATCH', [at(5, 5), '']);
    expect(hatches(h).length).toBe(2);
    expect(hatchOrigin(last(h))).toEqual({ x: 10, y: 5 });
  });
});

describe('해치 편집', () => {
  const made = async (header: Record<string, unknown> = {}) => {
    const h = make([wall()], header);
    await h.run('-HATCH', ['P', 'U', '30', '5', 'N', 'O', 'S', '10,5', 'N', at(5, 5), '']);
    return { h, id: last(h).handle, now: () => h.doc.entityIndex.get(last(h).handle) as HatchEntity };
  };
  const edit = (h: Harness, id: string, ...i: Input[]) => h.run('-HATCHEDIT', [{ pick: id, at: [5, 5] }, ...i]);
  it('간격·각도를 바꿔도 원점은 그대로(전에는 0,0)', async () => {
    const { h, id, now } = await made();
    await edit(h, id, 'P', 'U', '30', '8', 'N');
    expect(lines(now())).toEqual([[30, 10, 5, 8]]);
    await edit(h, id, 'P', 'U', '75', '8', 'N');
    expect(lines(now())).toEqual([[75, 10, 5, 8]]);
  });
  it('섬 방식만 바꾸면 무늬 선은 그대로', async () => {
    const { h, id, now } = await made();
    const before = lines(now());
    await edit(h, id, 'S', 'O');
    expect(now().hatchStyle).toBe(1);
    expect(lines(now())).toEqual(before);
  });
  it('이중으로 바꾸거나 다른 무늬로 바꿔도 원점은 그대로', async () => {
    const { h, id, now } = await made();
    await edit(h, id, 'P', 'U', '30', '5', 'Y');
    expect(lines(now())).toEqual([[30, 10, 5, 5], [120, 10, 5, 5]]);
    await edit(h, id, 'P', 'ANSI37', '10', '0');
    expect(now().patternName).toBe('ANSI37');
    expect(hatchOrigin(now())).toEqual({ x: 10, y: 5 });
  });
});

describe('선택 추가(ADDSELECTED)', () => {
  it('사용자 정의 무늬는 간격·각도·이중을 따르고, 쓰던 해치 설정은 되돌아온다', async () => {
    for (const header of [{}, UCS]) {
      const h = make([wall(), circle(200, 0, 20)], header);
      await h.run('-HATCH', ['P', 'U', '15', '7', 'Y', at(5, 5), '']);
      const first = last(h);
      Object.assign(settingsOf(h.st), { pattern: 'ANSI31', userSpacing: 3, angle: 0, double: false });
      (h.app as unknown as { run(c: string): Promise<void> }).run = (c) => h.run(c, [at(200, 0), '']);
      await h.run('ADDSELECTED', [{ pick: first.handle, at: [5, 5] }]);
      expect(hatches(h).length).toBe(2);
      expect(lines(last(h)).map(([a, , , s]) => [a, s])).toEqual(lines(first).map(([a, , , s]) => [a, s]));
      expect(last(h).patternName).toBe(first.patternName);
      expect(settingsOf(h.st)).toMatchObject({ pattern: 'ANSI31', userSpacing: 3, angle: 0, double: false });
    }
  });
});

it('LIST·특성의 넓이도 걸친 경계에서 같은 값', async () => {
  const h = make([lw(box(0, 0, 40, 30) as [number, number][], true), lw(box(20, 10, 40, 30) as [number, number][], true)]);
  Object.assign(settingsOf(h.st), { pattern: 'SOLID', islands: 'normal' });
  await h.run('HATCH', ['S', { sel: h.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle) }, '']);
  const row = entityProperties(h.doc, last(h), h.st.units).flatMap((g) => g.rows).find((r) => r.k === '면적')!;
  expect(parseFloat(row.v)).toBe(1600);
  await h.run('AREA', ['O', { pick: last(h).handle, at: [5, 5] }]);
  expect(h.printed.join('\n')).toMatch(/1600(\.0+)?/);
});
