// @vitest-environment jsdom
/**
 * 586차: 공차(TOLERANCE)를 분해하면 틀·여백·글 자리가 그림과 다르던 꼴(585차 셈 — 틀 여백).
 * - 그리기(build.ts TOLERANCE 1322~1343줄): h = DIMTXT × DIMSCALE, gap = DIMGAP × DIMSCALE로 `toleranceLayout`(edit/annot/tolerance.ts 315줄)을
 *   불러 칸마다 틀(높이 2h, 값 칸 너비 max(2h, 글 너비 + 2 × max(gap, h/4))), GDT 기호는 선, 글은 칸 안 가운데(왼쪽 가운데 기준)에 그린다.
 * - 분해(explode.ts `explodeTolerance`)는 글 전체를 두른 상자 하나(여백 h × 0.5 — DIMGAP을 보지 않음)와 칸을 ' | '로 이은 MTEXT 하나였다.
 * - 세는 길: 585차 시험(tolstyle585) 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), registerModifyCommands로 EXPLODE를 등록하고
 *   공차를 미리 고른 뒤(PICKFIRST) 분해해 새로 생긴 객체를 견준다. 그리기 쪽은 분해 전 같은 문서를 `buildSpace`(TextEngine(null) —
 *   분해가 글 너비를 재는 엔진과 같음)로 지어 그 공차의 객체 범위·선분 수를 읽고, 틀 선분·글 자리는 그리기와 같은 도우미를
 *   build.ts와 같은 값으로 불러 얻는다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, LineEntity, MTextEntity, ToleranceEntity, Vec3 } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { drawnDimVars } from '../../src/app/inquiry';
import { registerModifyCommands } from '../../src/app/modify';
import { toleranceLayout } from '../../src/edit/annot/tolerance';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

/** 치수 스타일 — 글 높이 2.5·축척 1에 주어진 값을 덮음 */
function addStyle(doc: CadDocument, name: string, vars: Record<string, number>, n: number): void {
  doc.dimStyles.set(tableKey(name), { name, handle: `D86${n}`, flags: 0, vars: { DIMTXT: 2.5, DIMSCALE: 1, ...vars } });
}

function put(doc: CadDocument, e: Entity): void {
  doc.blocks.get(MODEL_SPACE)!.entities.push(e);
  doc.entityIndex.set(e.handle, e);
}

/** 모형 공간의 공차 — 삽입점 (20,5) */
function tol(handle: string, dimStyle: string, text: string, direction: Vec3 = { x: 1, y: 0, z: 0 }): ToleranceEntity {
  return { ...entityDefaults(), type: 'TOLERANCE', handle, dimStyle, insert: { x: 20, y: 5, z: 0 }, text, direction } as ToleranceEntity;
}

/** 진짜 App — 주어진 치수 스타일들(이름 → 값)과 공차 */
function setup(styles: Record<string, Record<string, number>>, tols: ToleranceEntity[]): RealApp {
  const h = makeApp((doc) => {
    let n = 0;
    for (const [name, vars] of Object.entries(styles)) addStyle(doc, name, vars, ++n);
    for (const t of tols) put(doc, t);
  });
  registerModifyCommands(h.app);
  return h;
}

const ms = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities;

/** 그 공차만 고르고 EXPLODE — 모형 공간에 새로 생긴 객체(명령마다 고름을 먼저 비움) */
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

/**
 * 그림 — build.ts 1322~1343줄과 같은 값으로 같은 도우미를 부른 틀 선분(닫힌 획은 닫는 선분까지 — DisplayListBuilder.polyline 꼴)·글 자리,
 * 그리고 분해 전 문서를 실제로 지은 장면에서 그 공차의 범위·선분 수
 */
function drawn(h: RealApp, e: ToleranceEntity): { segs: string[]; texts: string[]; box: Box; segCount: number } {
  const doc = h.doc;
  const dv = drawnDimVars(doc, { dimStyle: e.dimStyle });
  const sc = Number(dv.DIMSCALE) || 1;
  const th = Number(dv.DIMTXT) * sc;
  const gap = Number(dv.DIMGAP) * sc;
  const style = doc.textStyles.get(tableKey(String(dv.DIMTXSTY || 'Standard')));
  const eng = new TextEngine(null);
  const tl = toleranceLayout(e.text, th, gap, (t) => {
    const l = eng.layoutMText({ text: t, height: th, width: 0, attachment: 4, lineSpacingStyle: 1, lineSpacingFactor: 1, style });
    const w = l.maxX - l.minX;
    return Number.isFinite(w) ? w : t.length * th * 0.7;
  });
  const ang = Math.atan2(e.direction.y, e.direction.x);
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const W = (x: number, y: number): Vec3 => ({ x: e.insert.x + c * x - s * y, y: e.insert.y + s * x + c * y, z: e.insert.z });
  const segs: string[] = [];
  for (const st of tl.strokes) {
    const p = st.pts.map((q) => W(q.x, q.y));
    for (let i = 0; i + 1 < p.length; i++) segs.push(seg(p[i]!, p[i + 1]!));
    if (st.closed && p.length > 2) segs.push(seg(p[p.length - 1]!, p[0]!));
  }
  const texts = tl.texts.map((t) => `${t.text} @ ${pt(W(t.x, t.y))} a4`);
  const scene = buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) });
  const b = scene.list.entities.find((x) => x.handle === e.handle);
  expect(b, `그림 범위 ${e.handle}`).toBeTruthy();
  return { segs: segs.sort(), texts: texts.sort(), box: b!, segCount: b!.seg?.[1] ?? 0 };
}

/** 분해 결과 — LINE 선분·MTEXT 글 자리(글 @ 삽입점 a맞춤)·그 밖의 꼴 */
function exploded(es: Entity[]): { segs: string[]; texts: string[]; box: Box; lines: number; other: string[] } {
  const lines = es.filter((x): x is LineEntity => x.type === 'LINE');
  const texts = es.filter((x): x is MTextEntity => x.type === 'MTEXT');
  const xs = lines.flatMap((l) => [l.start.x, l.end.x]);
  const ys = lines.flatMap((l) => [l.start.y, l.end.y]);
  return {
    segs: lines.map((l) => seg(l.start, l.end)).sort(),
    texts: texts.map((t) => `${t.text} @ ${pt(t.insert)} a${t.attachment}`).sort(),
    box: { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) },
    lines: lines.length,
    other: es.filter((x) => x.type !== 'LINE' && x.type !== 'MTEXT').map((x) => x.type),
  };
}

/** 분해 결과가 그림과 같은지 — 틀 선분·글 자리·실제 장면의 범위와 선분 수 */
function same(got: ReturnType<typeof exploded>, want: ReturnType<typeof drawn>): void {
  expect(got.other).toEqual([]);
  expect(got.segs).toEqual(want.segs);
  expect(got.texts).toEqual(want.texts);
  expect(got.lines).toBe(want.segCount);
  for (const k of ['minX', 'minY', 'maxX', 'maxY'] as const) expect(got.box[k], k).toBeCloseTo(want.box[k], 5);
}

const ONE_ROW = '{\\Fgdt;j}%%v0.1%%vA';

describe('586차: 공차 분해 — 그리기와 같은 틀(DIMGAP 여백)·칸·글 자리', () => {
  it('DIMGAP 0.625 ≠ 글 높이 2.5 × 0.5: 분해한 틀 선분·글 자리·범위가 그림과 같음', async () => {
    const h = setup({ STANDARD: { DIMGAP: 0.625 } }, [tol('T1', 'STANDARD', ONE_ROW)]);
    const want = drawn(h, h.doc.entityIndex.get('T1') as ToleranceEntity);
    same(exploded(await explode(h, 'T1')), want);
  });

  it('대조 — DIMGAP 1.25 = 글 높이 × 0.5: 그림과 같음', async () => {
    const h = setup({ STANDARD: { DIMGAP: 1.25 } }, [tol('T1', 'STANDARD', ONE_ROW)]);
    const want = drawn(h, h.doc.entityIndex.get('T1') as ToleranceEntity);
    same(exploded(await explode(h, 'T1')), want);
  });

  it('여러 줄 — 두 줄 + 투영 공차 영역 높이 + 데이텀 식별자, 위쪽 방향(90°), DIMSCALE 2: 그림과 같음', async () => {
    const text = '{\\Fgdt;j}%%v{\\Fgdt;n}0.05{\\Fgdt;m}%%vA%%vB{\\Fgdt;m}\n{\\Fgdt;f}%%v0.02\n10{\\Fgdt;p}\nC';
    const h = setup({ STANDARD: { DIMGAP: 0.625, DIMSCALE: 2 } }, [tol('T1', 'STANDARD', text, { x: 0, y: 1, z: 0 })]);
    const want = drawn(h, h.doc.entityIndex.get('T1') as ToleranceEntity);
    expect(want.texts.length).toBeGreaterThan(3);
    same(exploded(await explode(h, 'T1')), want);
  });

  it('DIMGAP 음수(−0.5)·0: 그리기처럼 여백 = 글 높이 / 4 — 그림과 같음', async () => {
    const h = setup({ NEG: { DIMGAP: -0.5 }, ZERO: { DIMGAP: 0 } }, [tol('T1', 'NEG', ONE_ROW), tol('T2', 'ZERO', ONE_ROW)]);
    const neg = drawn(h, h.doc.entityIndex.get('T1') as ToleranceEntity);
    const zero = drawn(h, h.doc.entityIndex.get('T2') as ToleranceEntity);
    expect(neg.segs).toEqual(zero.segs);
    same(exploded(await explode(h, 'T1')), neg);
    same(exploded(await explode(h, 'T2')), zero);
  });
});
