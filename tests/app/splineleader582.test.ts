// @vitest-environment jsdom
/**
 * 582차: 스플라인 옛 지시선(LEADER `pathType` 1)을 분해(EXPLODE)하면 첫 화살촉이 그림과 다른 쪽을 가리키던 꼴.
 * - 그리기(build.ts `leader` 2177~2199줄): 맞춤점이 셋 이상이면 `interpolateFitPoints`로 지은 곡선을 `nurbsPoints`(허용 오차 — 기본
 *   장면은 `spaceTolerance` = 도면 범위 대각선 × 2e-5)로 표본을 떠 그리고, 화살촉 방향은 첫 표본 현(pts3[0] − pts3[1])이다.
 * - 분해(`explode.ts` `explodeLeader`)는 첫 두 맞춤점의 현(lv[0] − lv[1])으로 정했다 — 첫 구간이 굽은 지시선이면 분해 뒤 화살촉이
 *   그림과 다른 쪽(아래 맞춤점 셋 꼴에서 18도쯤, 넷 꼴에서 28도쯤)을 가리켰다.
 * - 허용 오차(근거): 그리기 첫 현은 곡선의 시작 접선에서 첫 표본 한 칸이 도는 각의 절반쯤 벗어나고, 그 각은 표본 간격(허용 오차)에
 *   따라 바뀐다 → 그리기 표본의 첫 두 현 사이 각 안이면 같은 방향으로 본다.
 * - 세는 길: 581차 시험(leaderexplode581) 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), registerModifyCommands로 EXPLODE를
 *   등록해 지시선을 미리 고른 뒤(PICKFIRST) 분해하고 모형 공간에 새로 생긴 객체를 본다. 그리기 첫 현은 그리기와 같은 도우미로 센다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, LeaderEntity, LineEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { leaderVertices } from '../../src/core/flat3';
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

/** 모형 공간의 지시선(글 없음) */
function leader(handle: string, dimStyle: string, verts: number[], pathType: 0 | 1, arrowHead = true): LeaderEntity {
  return {
    ...entityDefaults(),
    type: 'LEADER',
    handle,
    dimStyle,
    verts: Float64Array.from(verts),
    arrowHead,
    pathType,
    creation: 3,
    hooklineDirection: 0,
    hookline: false,
    textHeight: 0,
    textWidth: 0,
  } as LeaderEntity;
}

/**
 * 진짜 App — 머리말 치수 변수(화살촉 2.5·축척 1·두 화살촉 변수 빔 = 닫고 채운 화살촉), 도면 범위 ±ext(그리기 표본 허용 오차를 정함),
 * 치수 스타일 PLAIN(빔)·BLK(DIMLDRBLK 사용자 블록 ARW), 블록 ARW(선 하나)
 */
function setup(ext: number, fill: (doc: CadDocument) => void): RealApp {
  const h = makeApp((doc) => {
    doc.header.set('$DIMASZ', 2.5);
    doc.header.set('$DIMSCALE', 1);
    doc.header.set('$DIMBLK', '');
    doc.header.set('$DIMLDRBLK', '');
    doc.header.set('$EXTMIN', P(-ext, -ext));
    doc.header.set('$EXTMAX', P(ext, ext));
    doc.dimStyles.set(tableKey('PLAIN'), { name: 'PLAIN', handle: 'D5821', flags: 0, vars: { DIMASZ: 2.5, DIMSCALE: 1, DIMBLK: '', DIMLDRBLK: '' } });
    doc.dimStyles.set(tableKey('BLK'), { name: 'BLK', handle: 'D5822', flags: 0, vars: { DIMASZ: 2.5, DIMSCALE: 1, DIMBLK: '', DIMLDRBLK: 'ARW' } });
    const line = { ...entityDefaults(), type: 'LINE', handle: 'ARWL582', owner: 'ARWR582', start: P(-1, -0.2), end: P(0, 0) } as LineEntity;
    doc.blocks.set(tableKey('ARW'), { name: 'ARW', handle: 'ARW1582', recordHandle: 'ARWR582', basePoint: P(0, 0), flags: 0, entities: [line] });
    doc.blockRecords.set(tableKey('ARW'), { name: 'ARW', handle: 'ARWR582', flags: 0, insertUnits: 0, explodable: true, scalable: true });
    fill(doc);
  });
  registerModifyCommands(h.app);
  return h;
}

/** 지시선을 미리 고르고 EXPLODE — 모형 공간에 새로 생긴 객체 */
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
 * 그리기(build.ts `leader` 2174~2196줄)가 정하는 화살촉 방향 — 같은 도우미로 표본을 떠 첫 현. `turn`은 스플라인 표본의 첫 두 현 사이
 * 각(표본 한 칸이 도는 각 — 허용 오차, 곧은 선이면 0), `seg`는 첫 현의 평면 길이(그리기는 1e-9를 넘을 때만 화살촉)
 */
function drawn(doc: CadDocument, e: LeaderEntity): { dir: number; turn: number; seg: number } {
  const nv = (e.verts.length / 3) | 0;
  const spline = e.pathType === 1 && nv > 2;
  let p: number[];
  if (spline) {
    const s = interpolateFitPoints(leaderVertices(e));
    p = nurbsPoints(s.degree, s.knots, s.ctrl, undefined, spaceTolerance(doc, MODEL_SPACE));
  } else p = Array.from(e.verts);
  const dir = Math.atan2(p[1]! - p[4]!, p[0]! - p[3]!);
  const next = spline && p.length >= 9 ? Math.atan2(p[4]! - p[7]!, p[3]! - p[6]!) : dir;
  return { dir, turn: Math.abs(angDiff(next, dir)), seg: Math.hypot(p[0]! - p[3]!, p[1]! - p[4]!) };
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

/** 맞춤점 현(lv[0] − lv[1]) 방향 — 고치기 전 분해가 쓰던 것 */
const chord = (v: number[]) => Math.atan2(v[1]! - v[4]!, v[0]! - v[3]!);
/** 첫 구간이 굽은 맞춤점 셋(2차 곡선)·넷(3차 곡선) */
const THREE = [0, 0, 0, 10, 10, 0, 20, 0, 0];
const FOUR = [0, 0, 0, 10, 10, 0, 20, 0, 0, 30, 10, 0];

describe('582차: 스플라인 지시선 분해 — 첫 화살촉 방향이 그리기 첫 표본 방향', () => {
  it.each([
    ['맞춤점 셋', THREE],
    ['맞춤점 넷', FOUR],
  ])('%s(잔 표본 — 범위 ±20): 닫고 채운 화살촉이 그리기 첫 현과 표본 한 칸 각 안, 맞춤점 현과는 다름', async (_n, v) => {
    const L = leader('L1', 'PLAIN', v, 1);
    const h = setup(20, (doc) => put(doc, L));
    const d = drawn(h.doc, L);
    // 첫 구간이 굽은 꼴 — 맞춤점 현은 그리기 첫 현과 표본 한 칸 각 넘게(5도 넘게) 다르다
    expect(Math.abs(angDiff(chord(v), d.dir))).toBeGreaterThan(Math.max(d.turn, 5 * DEG));
    const got = await explode(h, 'L1');
    expect(kinds(got)).toBe('SOLID,SPLINE');
    expect(Math.abs(angDiff(arrowDir(got), d.dir))).toBeLessThanOrEqual(d.turn + 1e-9);
  });

  it('블록 화살촉(DIMLDRBLK 사용자 블록 ARW) 맞춤점 넷: 블록 참조 회전이 그리기 첫 현과 표본 한 칸 각 안', async () => {
    const L = leader('L1', 'BLK', FOUR, 1);
    const h = setup(20, (doc) => put(doc, L));
    const d = drawn(h.doc, L);
    expect(Math.abs(angDiff(chord(FOUR), d.dir))).toBeGreaterThan(Math.max(d.turn, 5 * DEG));
    const got = await explode(h, 'L1');
    expect(kinds(got)).toBe('INSERT,SPLINE');
    expect(Math.abs(angDiff(arrowDir(got), d.dir))).toBeLessThanOrEqual(d.turn + 1e-9);
  });

  it.each([
    ['맞춤점 셋(구간마다 표본 4)', THREE],
    ['맞춤점 넷(구간마다 표본 6)', FOUR],
  ])('가드 — 굵은 표본(범위 ±5만) %s: 그리기 첫 현과 표본 한 칸 각 안', async (_n, v) => {
    const L = leader('L1', 'PLAIN', v, 1);
    const h = setup(5e4, (doc) => put(doc, L));
    const d = drawn(h.doc, L);
    const got = await explode(h, 'L1');
    expect(Math.abs(angDiff(arrowDir(got), d.dir))).toBeLessThanOrEqual(d.turn + 1e-9);
  });
});

describe('582차 대조 — 그리기가 곧은 선으로 그리는 꼴·첫 선분 0', () => {
  it('곧은 지시선(pathType 0) 같은 꼭짓점 셋: 첫 선분 방향 그대로', async () => {
    const L = leader('L1', 'PLAIN', THREE, 0);
    const h = setup(20, (doc) => put(doc, L));
    const d = drawn(h.doc, L);
    expect(Math.abs(angDiff(d.dir, chord(THREE)))).toBeLessThan(1e-12);
    const got = await explode(h, 'L1');
    expect(kinds(got)).toBe('LINE,LINE,SOLID');
    expect(Math.abs(angDiff(arrowDir(got), d.dir))).toBeLessThan(1e-9);
  });

  it('맞춤점 둘인 스플라인(pathType 1): 그리기도 곧은 선 — 현 방향 그대로', async () => {
    const v = [0, 0, 0, 10, 10, 0];
    const L = leader('L1', 'PLAIN', v, 1);
    const h = setup(20, (doc) => put(doc, L));
    const got = await explode(h, 'L1');
    expect(kinds(got)).toBe('LINE,SOLID');
    expect(Math.abs(angDiff(arrowDir(got), chord(v)))).toBeLessThan(1e-9);
  });

  it('첫 두 맞춤점이 같은 스플라인(581차 첫 선분 0 꼴): 화살촉 여부가 그리기와 같음', async () => {
    const v = [0, 0, 0, 0, 0, 0, 10, 10, 0];
    const L = leader('L1', 'PLAIN', v, 1);
    const h = setup(20, (doc) => put(doc, L));
    const d = drawn(h.doc, L);
    const got = await explode(h, 'L1');
    expect(got.some((e) => e.type === 'SOLID')).toBe(d.seg > 1e-9);
  });

  it('셈(3D) — 첫 맞춤점 현이 z로만 오르는 스플라인: 화살촉 여부·방향이 그리기와 같음', async () => {
    const v = [0, 0, 0, 0, 0, 5, 10, 10, 5];
    const L = leader('L1', 'PLAIN', v, 1);
    const h = setup(20, (doc) => put(doc, L));
    const d = drawn(h.doc, L);
    const got = await explode(h, 'L1');
    expect(got.some((e) => e.type === 'SOLID')).toBe(d.seg > 1e-9);
    if (d.seg > 1e-9) expect(Math.abs(angDiff(arrowDir(got), d.dir))).toBeLessThanOrEqual(d.turn + 1e-9);
  });
});
