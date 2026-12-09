// @vitest-environment jsdom
/**
 * 587차: 여러 줄(MLINE)을 분해하면 끊기·마구리·연결부·스타일 고르기가 그림과 다르던 꼴.
 * - 그리기(build.ts `mline` 2667~2693줄): 스타일은 핸들로 먼저 찾고 없으면 이름으로(2669 — 이름 지도는 244~247줄, 같은 이름은 뒤 객체),
 *   그림은 `mlineDrawing`(edit/mline/draw.ts — 요소 선(끊기 반영)·마구리(거리 차례 바깥 두 요소, 객체 플래그 4·8이면 그 끝 없음, 사각·바깥 호·안쪽 호)·
 *   연결부)을 정점 0의 Z에 그린다. 요소 선 색은 2686줄 규칙(BYLAYER·BYBLOCK이면 객체 색), 마구리·연결부는 객체 색.
 * - 분해(explode.ts `explodeMLine`)는 정점마다 요소 첫 매개변수만 이은 선(끊기 무시)과 요소 번호 첫·끝 사각 마구리만 냈고
 *   (객체 플래그 4·8·호 마구리·연결부 무시), 스타일은 핸들이나 이름이 맞는 마지막 객체였다.
 * - 세는 길: 586차 시험(tolgap586) 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), registerModifyCommands로 EXPLODE를 등록하고 다중선을
 *   미리 고른 뒤(PICKFIRST) 분해해 새로 생긴 객체를 견준다. 그리기 쪽은 build.ts와 같은 스타일 고르기로 `mlineDrawing`을 불러 얻은 선분과,
 *   분해 전 문서를 실제로 지은 장면(buildSpace)에서 그 객체의 범위·선분 수. 분해 쪽 ARC는 그리기 반원과 같은 16조각 선분으로 나눠 견준다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ArcEntity, CadColor, CadDocument, Entity, LineEntity, MLineEntity, MLineStyleObject, Vec2, Vec3 } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { mlineDrawing } from '../../src/edit/mline/draw';
import { cutAll, mlineGeometry } from '../../src/edit/mline/geom';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

/** draw.ts `mlineDrawing`의 기본 반원 조각 수(arcSteps) */
const ARC_STEPS = 16;

/** 다중선 스타일 — 요소(거리, ACI)·스타일 플래그(70) */
function style(handle: string, name: string, flags: number, els: [number, number][]): MLineStyleObject {
  return {
    type: 'MLINESTYLE',
    handle,
    owner: '0',
    name,
    flags,
    description: '',
    fillColor: { aci: 256 },
    startAngle: Math.PI / 2,
    endAngle: Math.PI / 2,
    elements: els.map(([offset, aci]) => ({ offset, color: { aci }, linetype: 'BYLAYER' })),
  } as MLineStyleObject;
}

/** 모형 공간 다중선(MLINE 명령과 같은 정점 짓기 — 자리맞추기 0, 축척 1) */
function mline(handle: string, st: MLineStyleObject, points: Vec2[], closed = false, z = 0): MLineEntity {
  return { ...entityDefaults(), type: 'MLINE', handle, ...mlineGeometry({ points, closed, style: st, scale: 1, justification: 1, z }) } as MLineEntity;
}

function put(doc: CadDocument, e: Entity): void {
  doc.blocks.get(MODEL_SPACE)!.entities.push(e);
  doc.entityIndex.set(e.handle, e);
}

/** 진짜 App — 주어진 다중선 스타일들과 다중선 */
function setup(styles: MLineStyleObject[], ents: MLineEntity[]): RealApp {
  const h = makeApp((doc) => {
    for (const s of styles) doc.objects.set(s.handle, s);
    for (const e of ents) put(doc, e);
  });
  registerModifyCommands(h.app);
  return h;
}

const ms = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities;

/** 그 다중선만 고르고 EXPLODE — 모형 공간에 새로 생긴 객체(명령마다 고름을 먼저 비움) */
async function explode(h: RealApp, handle: string): Promise<Entity[]> {
  const before = new Set(ms(h).map((e) => e.handle));
  const n = h.out().length;
  h.st.selection.clear();
  h.st.selection.add(handle);
  await h.app.run('EXPLODE');
  expect(h.out().slice(n).join('\n')).toMatch(/1개를 분해해 객체 [1-9]\d*개를 만들었습니다/);
  expect(h.doc.entityIndex.has(handle)).toBe(false);
  return ms(h).filter((e) => !before.has(e.handle));
}

const r6 = (v: number) => (Math.round(v * 1e6) / 1e6).toString();
const pt = (p: { x: number; y: number; z?: number }) => `${r6(p.x)},${r6(p.y)},${r6(p.z ?? 0)}`;
/** 끝점 차례와 상관없는 선분 글 */
const seg = (a: Vec3, b: Vec3) => {
  const [p, q] = [pt(a), pt(b)].sort();
  return `${p} ~ ${q}`;
};

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** 그림 — build.ts 2669줄과 같은 스타일 고르기로 `mlineDrawing`을 부른 선분(정점 0의 Z, 색 꼬리표)과 실제 장면의 그 객체 범위·선분 수 */
function drawn(h: RealApp, e: MLineEntity): { segs: string[]; box: Box; segCount: number } {
  let byHandle: MLineStyleObject | undefined;
  let byName: MLineStyleObject | undefined;
  for (const o of h.doc.objects.values())
    if (o.type === 'MLINESTYLE') {
      const s = o as MLineStyleObject;
      if (s.handle === e.styleHandle) byHandle = s;
      if (tableKey(s.name) === tableKey(e.styleName)) byName = s;
    }
  const st = (e.styleHandle && byHandle) || byName;
  const d = mlineDrawing(e, st ?? null);
  const z = e.vertices[0]!.position.z;
  const segs: string[] = [];
  const add = (pl: readonly Vec2[], c: CadColor) => {
    for (let i = 0; i + 1 < pl.length; i++) segs.push(`${seg({ ...pl[i]!, z }, { ...pl[i + 1]!, z })} c${c.aci}`);
  };
  d.elements.forEach((pls, k) => {
    const se = st?.elements[k];
    const c = !se || ((se.color.aci === 256 || se.color.aci === 0) && se.color.rgb === undefined) ? e.color : se.color;
    for (const pl of pls) add(pl, c);
  });
  for (const pl of [...d.caps, ...d.joints]) add(pl, e.color);
  const scene = buildSpace(h.doc, MODEL_SPACE, { text: new TextEngine(null) });
  const b = scene.list.entities.find((x) => x.handle === e.handle);
  expect(b, `그림 범위 ${e.handle}`).toBeTruthy();
  return { segs: segs.sort(), box: b!, segCount: b!.seg?.[1] ?? 0 };
}

/** 분해 결과 — LINE 선분과 ARC를 16조각으로 나눈 선분(색 꼬리표)·그 밖의 꼴 */
function exploded(es: Entity[]): { segs: string[]; box: Box; arcs: number; other: string[] } {
  const segs: string[] = [];
  const pts: Vec3[] = [];
  let arcs = 0;
  for (const x of es) {
    if (x.type === 'LINE') {
      const l = x as LineEntity;
      segs.push(`${seg(l.start, l.end)} c${l.color.aci}`);
      pts.push(l.start, l.end);
    } else if (x.type === 'ARC') {
      const a = x as ArcEntity;
      let sw = a.endAngle - a.startAngle;
      if (sw <= 0) sw += 2 * Math.PI;
      const p = Array.from({ length: ARC_STEPS + 1 }, (_, i) => {
        const t = a.startAngle + (sw * i) / ARC_STEPS;
        return { x: a.center.x + a.radius * Math.cos(t), y: a.center.y + a.radius * Math.sin(t), z: a.center.z };
      });
      for (let i = 0; i < ARC_STEPS; i++) segs.push(`${seg(p[i]!, p[i + 1]!)} c${a.color.aci}`);
      pts.push(...p);
      arcs++;
    }
  }
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return {
    segs: segs.sort(),
    box: { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) },
    arcs,
    other: es.filter((x) => x.type !== 'LINE' && x.type !== 'ARC').map((x) => x.type),
  };
}

/** 분해 결과가 그림과 같은지 — 선분(색 꼬리표 포함)·실제 장면의 범위와 선분 수 */
function same(got: ReturnType<typeof exploded>, want: ReturnType<typeof drawn>): void {
  expect(got.other).toEqual([]);
  expect(got.segs).toEqual(want.segs);
  expect(got.segs.length).toBe(want.segCount);
  for (const k of ['minX', 'minY', 'maxX', 'maxY'] as const) expect(got.box[k], k).toBeCloseTo(want.box[k], 5);
}

const P = (x: number, y: number) => ({ x, y });

describe('587차: 여러 줄(MLINE) 분해 — 그리기와 같은 끊기·마구리·연결부·스타일', () => {
  it('대조 — 끊기·마구리·연결부 없는 두 요소(정점 셋): 그림과 같음', async () => {
    const s = style('M71', 'STD2', 0, [[0.5, 256], [-0.5, 256]]);
    const h = setup([s], [mline('L1', s, [P(0, 0), P(10, 0), P(10, 6)])]);
    const want = drawn(h, h.doc.entityIndex.get('L1') as MLineEntity);
    expect(want.segs).toHaveLength(4);
    same(exploded(await explode(h, 'L1')), want);
  });

  it('끊기(MLEDIT 전체 자르기, 고도 2): 그림의 틈이 분해 뒤에도 남음', async () => {
    const s = style('M71', 'STD2', 0, [[0.5, 256], [-0.5, 256]]);
    const e = cutAll(mline('L2', s, [P(0, 0), P(10, 0), P(10, 6)], false, 2), P(3, 0), P(6, 0));
    const h = setup([s], [e]);
    const want = drawn(h, h.doc.entityIndex.get('L2') as MLineEntity);
    // 요소마다 첫 선분이 둘(0~3·6~끝)로 나뉘고 둘째 선분이 이어짐 — 3 × 2
    expect(want.segs).toHaveLength(6);
    same(exploded(await explode(h, 'L2')), want);
  });

  it('시작 마구리 끄기(객체 플래그 4) — 요소 셋·사각 마구리 스타일: 끝 마구리만, 요소 색 그대로', async () => {
    const s = style('M72', 'CAPS', 16 | 256, [[1, 1], [0, 256], [-1, 3]]);
    const e = mline('L3', s, [P(0, 0), P(10, 0)]);
    e.flags |= 4;
    const h = setup([s], [e]);
    const want = drawn(h, h.doc.entityIndex.get('L3') as MLineEntity);
    expect(want.segs).toHaveLength(4);
    same(exploded(await explode(h, 'L3')), want);
  });

  it('바깥·안쪽 호 마구리(요소 넷, 정점 셋): 반원이 호(ARC) 넷으로 — 그림과 같음', async () => {
    const s = style('M73', 'ARCS', 32 | 64 | 512 | 1024, [[1.5, 256], [0.5, 256], [-0.5, 256], [-1.5, 256]]);
    const h = setup([s], [mline('L4', s, [P(0, 0), P(10, 0), P(10, 8)])]);
    const want = drawn(h, h.doc.entityIndex.get('L4') as MLineEntity);
    // 요소 선 4 × 2 + 끝마다 바깥 반원·안쪽 반원 둘 × 16
    expect(want.segs).toHaveLength(8 + 4 * ARC_STEPS);
    const got = exploded(await explode(h, 'L4'));
    expect(got.arcs).toBe(4);
    same(got, want);
  });

  it('연결부(스타일 플래그 2) — 열린 정점 셋·닫힌 정점 넷: 그림과 같음', async () => {
    const s = style('M74', 'JOINTS', 2, [[0.5, 256], [-0.5, 256]]);
    const h = setup([s], [mline('L5', s, [P(0, 0), P(10, 0), P(10, 8)]), mline('L6', s, [P(20, 0), P(30, 0), P(30, 8), P(20, 8)], true)]);
    const open = drawn(h, h.doc.entityIndex.get('L5') as MLineEntity);
    const closed = drawn(h, h.doc.entityIndex.get('L6') as MLineEntity);
    expect(open.segs).toHaveLength(4 + 1);
    expect(closed.segs).toHaveLength(8 + 4);
    same(exploded(await explode(h, 'L5')), open);
    same(exploded(await explode(h, 'L6')), closed);
  });

  it('스타일 고르기 — 핸들은 마구리 스타일, 이름은 뒤에 있는 다른 스타일: 그리기처럼 핸들이 먼저', async () => {
    const picked = style('M75', 'PICKED', 16 | 256, [[0.5, 256], [-0.5, 256]]);
    const other = style('M76', 'OTHER', 0, [[0.5, 256], [-0.5, 256]]);
    const e = { ...mline('L7', picked, [P(0, 0), P(10, 0)]), styleName: 'OTHER' };
    const h = setup([picked, other], [e]);
    const want = drawn(h, h.doc.entityIndex.get('L7') as MLineEntity);
    expect(want.segs).toHaveLength(2 + 2);
    same(exploded(await explode(h, 'L7')), want);
  });

  it('대조 — 세운 평면(돌출 방향 (0, −1, 0))의 다중선: 요소 선의 3D 점이 옛 분해 그대로', async () => {
    const s = style('M71', 'STD2', 0, [[0.5, 256], [-0.5, 256]]);
    const v = (x: number) => ({
      position: { x, y: 0, z: 0 },
      direction: { x: 1, y: 0, z: 0 },
      miter: { x: 0, y: 0, z: 1 },
      elements: [
        { params: [0.5, 0], fillParams: [] },
        { params: [-0.5, 0], fillParams: [] },
      ],
    });
    const e = {
      ...entityDefaults(),
      type: 'MLINE',
      handle: 'L8',
      styleName: 'STD2',
      styleHandle: 'M71',
      scale: 1,
      justification: 1,
      flags: 1,
      startPoint: { x: 0, y: 0, z: 0 },
      normal: { x: 0, y: -1, z: 0 },
      elementCount: 2,
      vertices: [v(0), v(10)],
    } as MLineEntity;
    const h = setup([s], [e]);
    const got = exploded(await explode(h, 'L8'));
    expect(got.other).toEqual([]);
    expect(got.segs).toEqual([`${seg({ x: 0, y: 0, z: 0.5 }, { x: 10, y: 0, z: 0.5 })} c256`, `${seg({ x: 0, y: 0, z: -0.5 }, { x: 10, y: 0, z: -0.5 })} c256`].sort());
  });
});
