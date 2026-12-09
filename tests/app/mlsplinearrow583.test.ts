// @vitest-environment jsdom
/**
 * 583차: 다중 지시선(MULTILEADER)의 스플라인 지시선(`leaderLineType` 2)을 분해(EXPLODE)하면 첫 화살촉이 그림과 다른 쪽을 가리키던 꼴
 * (582차 옛 지시선과 같은 꼴).
 * - 그리기(build.ts `mleader` 2226~2249줄): 꼭짓점과 마지막 지시선 점이 셋 이상이면 `interpolateFitPoints`로 지은 곡선을
 *   `nurbsPoints`(허용 오차 — 옛 지시선 2181줄과 같은 `localTol` 길, 기본 장면은 `spaceTolerance`)로 표본을 떠 그리고, 화살촉
 *   방향은 첫 표본 현(pts3[0] − pts3[1])이다.
 * - 분해(`explode.ts` `explodeMLeader`)는 첫 두 점의 현(v[0] − v[1])으로 정했다 — 첫 구간이 굽은 지시선이면 분해 뒤 화살촉이
 *   그림과 다른 쪽을 가리켰다.
 * - 허용 오차(582차 꼴): 그리기 첫 현은 곡선의 시작 접선에서 첫 표본 한 칸이 도는 각의 절반쯤 벗어나고 그 각은 표본 간격에 따라
 *   바뀐다 → 그리기 표본의 첫 두 현 사이 각 안이면 같은 방향으로 본다.
 * - 세는 길: 582차 시험(splineleader582) 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), registerModifyCommands로 EXPLODE를
 *   등록해 다중 지시선을 미리 고른 뒤(PICKFIRST) 분해하고 모형 공간에 새로 생긴 객체를 본다. 다중 지시선 짓는 꼴은 mlexplode579.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, LineEntity, MLeaderEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { interpolateFitPoints, nurbsPoints } from '../../src/geom/curves';
import { spaceTolerance } from '../../src/render/build';
import { registerModifyCommands } from '../../src/app/modify';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

const P = (x: number, y: number, z = 0) => ({ x, y, z });
const DEG = Math.PI / 180;

/** 두 방향 각의 차(−π ~ π) */
function angDiff(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

function put(doc: CadDocument, e: Entity): void {
  doc.blocks.get(MODEL_SPACE)!.entities.push(e);
  doc.entityIndex.set(e.handle, e);
}

/**
 * 모형 공간의 다중 지시선 — 지시선 하나(꼭짓점 = 마지막 점 앞까지, 마지막 지시선 점 = 마지막 점), 화살촉 크기 2.5. `arrow`는 화살촉
 * 블록 핸들, `content`는 내용 블록 핸들(mlexplode579 꼴)
 */
function mleader(handle: string, type: 0 | 1 | 2, pts: number[], opts: { arrow?: string; content?: string } = {}): MLeaderEntity {
  const all: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i + 2 < pts.length; i += 3) all.push(P(pts[i]!, pts[i + 1]!, pts[i + 2]!));
  const last = all.pop()!;
  const content = opts.content;
  return {
    ...entityDefaults(),
    type: 'MULTILEADER',
    handle,
    contentType: content ? 1 : 0,
    leaderLineType: type,
    leaderLineColor: { aci: 0 },
    leaderLineWeight: -1,
    landing: true,
    dogleg: false,
    doglegLength: 0,
    arrowSize: 2.5,
    arrowHeadHandle: opts.arrow,
    textColor: { aci: 0 },
    textFrame: false,
    blockHandle: content,
    blockColor: { aci: 0 },
    blockScale: P(1, 1, 1),
    blockRotation: 0,
    blockConnection: 0,
    scale: 1,
    context: {
      scale: 1,
      contentBase: P(0, 0),
      textHeight: 2.5,
      arrowSize: 2.5,
      landingGap: 0,
      leaders: [{ lines: [{ vertices: all }], lastLeaderPoint: last, doglegLength: 0 }],
      block: content ? { blockHandle: content, location: P(0, 0), normal: P(0, 0, 1), scale: P(1, 1, 1), rotation: 0, color: { aci: 0 } } : undefined,
      basePoint: P(0, 0),
      baseDirection: P(1, 0),
      baseVertical: P(0, 1),
      normal: P(0, 0, 1),
    },
  } as unknown as MLeaderEntity;
}

/** 진짜 App — 도면 범위 ±ext(그리기 표본 허용 오차를 정함), 블록 ARW(선 하나 — 레코드 핸들 ARWR583) */
function setup(ext: number, fill: (doc: CadDocument) => void): RealApp {
  const h = makeApp((doc) => {
    doc.header.set('$EXTMIN', P(-ext, -ext));
    doc.header.set('$EXTMAX', P(ext, ext));
    const line = { ...entityDefaults(), type: 'LINE', handle: 'ARWL583', owner: 'ARWR583', start: P(-1, -0.2), end: P(0, 0) } as LineEntity;
    doc.blocks.set(tableKey('ARW'), { name: 'ARW', handle: 'ARW1583', recordHandle: 'ARWR583', basePoint: P(0, 0), flags: 0, entities: [line] });
    doc.blockRecords.set(tableKey('ARW'), { name: 'ARW', handle: 'ARWR583', flags: 0, insertUnits: 0, explodable: true, scalable: true });
    fill(doc);
  });
  registerModifyCommands(h.app);
  return h;
}

/** 다중 지시선을 미리 고르고 EXPLODE — 모형 공간에 새로 생긴 객체 */
async function explode(h: RealApp, handle: string): Promise<Entity[]> {
  const ms = () => h.doc.blocks.get(MODEL_SPACE)!.entities;
  const before = new Set(ms().map((e) => e.handle));
  const n = h.out().length;
  h.st.selection.add(handle);
  await h.app.run('EXPLODE');
  expect(h.out().slice(n).join('\n')).toMatch(/1개를 분해해 객체 [1-9]\d*개를 만들었습니다/);
  expect(h.doc.entityIndex.has(handle)).toBe(false);
  return ms().filter((e) => !before.has(e.handle));
}

const kinds = (es: Entity[]) =>
  es
    .map((x) => x.type)
    .sort()
    .join(',');

/**
 * 그리기(build.ts `mleader` 2229~2248줄)가 정하는 화살촉 방향 — 같은 도우미로 표본을 떠 첫 현. `turn`은 스플라인 표본의 첫 두 현
 * 사이 각(표본 한 칸이 도는 각 — 허용 오차, 곧은 선이면 0)
 */
function drawn(doc: CadDocument, e: MLeaderEntity): { dir: number; turn: number } {
  const ld = e.context.leaders[0]!;
  const v = [...ld.lines[0]!.vertices];
  if (ld.lastLeaderPoint) v.push(ld.lastLeaderPoint);
  const spline = e.leaderLineType === 2 && v.length > 2;
  let p: number[];
  if (spline) {
    const s = interpolateFitPoints(v);
    p = nurbsPoints(s.degree, s.knots, s.ctrl, undefined, spaceTolerance(doc, MODEL_SPACE));
  } else p = v.flatMap((q) => [q.x, q.y, q.z]);
  const dir = Math.atan2(p[1]! - p[4]!, p[0]! - p[3]!);
  const next = spline && p.length >= 9 ? Math.atan2(p[4]! - p[7]!, p[3]! - p[6]!) : dir;
  return { dir, turn: Math.abs(angDiff(next, dir)) };
}

/** 분해가 만든 화살촉의 방향 — 블록 참조면 회전, 닫고 채운 세모(SOLID: 끝·(−1, ±S))면 끝 − 밑변 가운데 */
function arrowDir(es: Entity[]): number {
  const ins = es.find((e) => e.type === 'INSERT');
  if (ins?.type === 'INSERT') return ins.rotation;
  const s = es.find((e) => e.type === 'SOLID');
  if (s?.type !== 'SOLID') throw new Error('화살촉 없음');
  const [a, b, d] = s.points;
  return Math.atan2(a.y - (b.y + d.y) / 2, a.x - (b.x + d.x) / 2);
}

/** 첫 두 점 현(v[0] − v[1]) 방향 — 고치기 전 분해가 쓰던 것 */
const chord = (v: number[]) => Math.atan2(v[1]! - v[4]!, v[0]! - v[3]!);
/** 첫 구간이 굽은 점 셋(2차 곡선)·넷(3차 곡선) — 582차와 같은 점 */
const THREE = [0, 0, 0, 10, 10, 0, 20, 0, 0];
const FOUR = [0, 0, 0, 10, 10, 0, 20, 0, 0, 30, 10, 0];

describe('583차: 다중 지시선 스플라인 지시선 분해 — 첫 화살촉 방향이 그리기 첫 표본 방향', () => {
  it.each([
    ['점 셋', THREE],
    ['점 넷', FOUR],
  ])('%s(잔 표본 — 범위 ±20): 닫고 채운 화살촉이 그리기 첫 현과 표본 한 칸 각 안, 첫 두 점 현과는 다름', async (_n, v) => {
    const M = mleader('M1', 2, v);
    const h = setup(20, (doc) => put(doc, M));
    const d = drawn(h.doc, M);
    // 첫 구간이 굽은 꼴 — 첫 두 점 현은 그리기 첫 현과 표본 한 칸 각 넘게(5도 넘게) 다르다
    expect(Math.abs(angDiff(chord(v), d.dir))).toBeGreaterThan(Math.max(d.turn, 5 * DEG));
    const got = await explode(h, 'M1');
    expect(kinds(got)).toBe('SOLID,SPLINE');
    expect(Math.abs(angDiff(arrowDir(got), d.dir))).toBeLessThanOrEqual(d.turn + 1e-9);
  });

  it('블록 화살촉(화살촉 블록 핸들 → 사용자 블록 ARW) 점 넷: 블록 참조 회전이 그리기 첫 현과 표본 한 칸 각 안', async () => {
    const M = mleader('M1', 2, FOUR, { arrow: 'ARWR583' });
    const h = setup(20, (doc) => put(doc, M));
    const d = drawn(h.doc, M);
    expect(Math.abs(angDiff(chord(FOUR), d.dir))).toBeGreaterThan(Math.max(d.turn, 5 * DEG));
    const got = await explode(h, 'M1');
    expect(kinds(got)).toBe('INSERT,SPLINE');
    expect(Math.abs(angDiff(arrowDir(got), d.dir))).toBeLessThanOrEqual(d.turn + 1e-9);
  });

  it.each([
    ['점 셋', THREE],
    ['점 넷', FOUR],
  ])('가드 — 굵은 표본(범위 ±5만) %s: 그리기 첫 현과 표본 한 칸 각 안', async (_n, v) => {
    const M = mleader('M1', 2, v);
    const h = setup(5e4, (doc) => put(doc, M));
    const d = drawn(h.doc, M);
    const got = await explode(h, 'M1');
    expect(Math.abs(angDiff(arrowDir(got), d.dir))).toBeLessThanOrEqual(d.turn + 1e-9);
  });
});

describe('583차 대조 — 그리기가 곧은 선으로 그리거나 지시선이 없는 꼴', () => {
  it('곧은 다중 지시선(leaderLineType 1) 같은 점 셋: 첫 선분 방향 그대로', async () => {
    const M = mleader('M1', 1, THREE);
    const h = setup(20, (doc) => put(doc, M));
    const d = drawn(h.doc, M);
    expect(Math.abs(angDiff(d.dir, chord(THREE)))).toBeLessThan(1e-12);
    const got = await explode(h, 'M1');
    expect(kinds(got)).toBe('LINE,LINE,SOLID');
    expect(Math.abs(angDiff(arrowDir(got), d.dir))).toBeLessThan(1e-9);
  });

  it('점 둘인 스플라인(leaderLineType 2): 그리기도 곧은 선 — 현 방향 그대로', async () => {
    const v = [0, 0, 0, 10, 10, 0];
    const M = mleader('M1', 2, v);
    const h = setup(20, (doc) => put(doc, M));
    const got = await explode(h, 'M1');
    expect(kinds(got)).toBe('LINE,SOLID');
    expect(Math.abs(angDiff(arrowDir(got), chord(v)))).toBeLessThan(1e-9);
  });

  it('지시선 안 보임(leaderLineType 0) 점 넷: 그리기처럼 선·화살촉 없음(내용 블록 참조만)', async () => {
    const M = mleader('M1', 0, FOUR, { content: 'ARWR583' });
    const h = setup(20, (doc) => put(doc, M));
    const got = await explode(h, 'M1');
    expect(got.some((e) => e.type === 'LINE' || e.type === 'SPLINE' || e.type === 'SOLID')).toBe(false);
    expect(got.some((e) => e.type === 'INSERT')).toBe(true);
  });
});
