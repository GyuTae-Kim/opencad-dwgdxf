// @vitest-environment jsdom
/**
 * 691차: 잠긴 도면층 객체에 구속 더하기·도면층 상태 복원의 잠긴 뷰포트(리드 결정 12-11 — 사용자 12-10 「오토캐드와 같은 방향으로 가라」).
 * 근거:
 * - Autodesk 포럼 「Dimensioning off of a locked layer」 — AutoCAD 오류 「Object is on a locked layer and cannot be constrained」,
 *   「you can't constrain two objects if one of them is on a locked layer」(검색 요지 — 원문은 사이트가 막음). 그래서 기하 구속·자동 구속·
 *   치수 구속의 고르기에서 잠긴 도면층 객체는 빼고 알린다(다른 편집 명령과 같은 `unlockedOnly` 알림 — 새 원문 0). 이미 걸린 구속을
 *   다시 풀 때 잠긴 객체를 움직이지 않는 셈(660·690차 `lockedInStore`)은 그대로다.
 * - 도면층 상태 복원(Layer States Manager 「Layers that should be turned off or frozen in the layout viewport are set to VP Freeze」)은
 *   지금 뷰포트 객체의 VP 동결 목록을 바꾸는 길 — 잠긴 뷰포트 문장이 없어 결정(12-11 — 원칙: 뷰포트 객체를 바꾸는 길이면 잠긴 도면층
 *   뷰포트는 뺌 — 659·660·690차와 같음). 도면층 표는 그대로 복원한다.
 * 꼴:
 * - 틀림(고침): GCHORIZONTAL·GCPARALLEL(첫째·둘째)·GCSMOOTH 둘째 곡선·GCCOINCIDENT 점·AUTOCONSTRAIN·GCCOINCIDENT 자동(A)·
 *   DIMCONSTRAINT 선형 객체(O)가 잠긴 도면층 객체에 구속을 더함 / 도면층 상태 복원이 잠긴 지금 뷰포트의 VP 동결을 바꿈.
 * - 같음(가드): 잠기지 않은 객체·뷰포트(대조) / 바꿀 VP 동결이 없으면 잠긴 뷰포트여도 알리지 않음.
 * 셈 틀: 690차 `lockvpi690`(진짜 App — 고르기 요청에 핸들로 답함·배치로 옮김).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, Layer, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { registerConstraintCommands } from '../../src/app/constraints';
import { restoreLayerState } from '../../src/app/layerstate-core';
import { layoutViewports } from '../../src/app/scene';
import { registerViewportCommands } from '../../src/app/vpcmds';
import { readStore } from '../../src/edit/constraint/store';
import { captureLayerState } from '../../src/edit/layerstate/store';
import { line, spline } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const LOCKED_NOTE = '잠긴 도면층의 객체 1개는 뺐습니다.';

/** 고르기 요청(select)에 준비한 핸들로 답함 */
const SEL = { sel: true } as const;
/** 객체 하나 고르기 요청(entity)에 그 핸들·누른 자리로 답함 */
interface Pick {
  ent: string;
  at: [number, number];
}
type Step = string | typeof SEL | Pick;

/** 도면층 L(locked면 잠금)과 VP 동결에 쓸 도면층 F690(풀림)을 만든 진짜 App */
function makeLockApp(locked: boolean): RealApp {
  const h = makeApp();
  registerViewportCommands(h.app);
  registerConstraintCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const base = h.doc.layers.get('0')!;
  const mk = (name: string, lk: boolean): Layer => ({ ...structuredClone(base), name, handle: h.st.session.newHandle(), locked: lk });
  h.st.session.commit({
    label: 'TEST',
    ops: [
      { kind: 'layer', key: 'L', before: null, after: mk('L', locked) },
      { kind: 'layer', key: 'F690', before: null, after: mk('F690', false) },
    ],
  });
  return h;
}

/** 객체 하나를 그 블록(공간)·도면층에 더함 */
function addOn(h: RealApp, key: string, e: Entity, layer: string): string {
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(key)!.recordHandle;
  e.layer = layer;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: key, entity: e }] });
  return e.handle;
}

/** 객체의 모양·도면층(반응자·확장 사전처럼 참조가 붙이는 칸은 셈 밖) */
const geom = (h: RealApp, hd: string): string => JSON.stringify(h.doc.entityIndex.get(hd) ?? null, (k, v) => (/reactor|xdict/i.test(k) ? undefined : v));

/** 도면층 L에 `hdEnt`, 도면층 0에 `others`를 둔 App과 처음 모양 */
function setup(locked: boolean, hdEnt: Entity, others: Entity[] = []): { h: RealApp; hd: string; os: string[]; before: Map<string, string> } {
  const h = makeLockApp(locked);
  const hd = addOn(h, MODEL_SPACE, hdEnt, 'L');
  const os = others.map((e) => addOn(h, MODEL_SPACE, e, '0'));
  return { h, hd, os, before: new Map([hd, ...os].map((x) => [x, geom(h, x)])) };
}

const reqKind = (h: RealApp): string | null => (h.app as unknown as { request: { kind: string } | null }).request?.kind ?? null;

async function feed(h: RealApp, hs: string[], cmd: string, steps: Step[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) break;
    if (typeof s === 'string') h.app.submitInput(s);
    else {
      const req = (h.app as unknown as { request: { kind: string; resolve(r: unknown): void } | null }).request;
      if ('ent' in s) {
        expect(req?.kind).toBe('entity');
        req!.resolve({ handle: s.ent, point: { x: s.at[0], y: s.at[1] } });
      } else {
        expect(req?.kind).toBe('select');
        req!.resolve({ handles: hs });
      }
    }
    await settle();
  }
}

interface Count {
  /** 걸음을 다 준 뒤에도 남은 물음(잠긴 객체를 빼고 다시 물었으면 그 고르기 꼴) */
  reask: string | null;
  pending: boolean;
  n: number;
  /** 잠긴 객체를 거는 구속 수 */
  lockedRefs: number;
  lockedMoved: boolean;
  othersMoved: boolean;
  note: boolean;
  out: string[];
}

/** 남은 물음을 Enter로 닫고(다시 물은 고르기 — 셋까지) 셈 */
async function finish(h: RealApp, hd: string, os: string[], before: Map<string, string>, tag: string): Promise<Count> {
  const reask = h.app.pendingInput ? reqKind(h) : null;
  for (let i = 0; i < 3 && h.app.pendingInput; i++) {
    h.app.submitInput('');
    await settle();
  }
  const cons = readStore(h.doc).constraints;
  const r: Count = {
    reask,
    pending: !!h.app.pendingInput,
    n: cons.length,
    lockedRefs: cons.filter((c) => c.refs.some((x) => x.h === hd)).length,
    lockedMoved: geom(h, hd) !== before.get(hd),
    othersMoved: os.some((o) => geom(h, o) !== before.get(o)),
    note: h.out().join('\n').includes(LOCKED_NOTE),
    out: h.out().slice(-6),
  };
  console.log(`691 ${tag}: ${JSON.stringify(r)}`);
  return r;
}

/** 잠긴 꼴의 공통 기대: 다시 묻고·끝에 닫힘·잠긴 객체에 구속 0·모양 그대로·알림 */
function expectRefused(r: Count, reask: string | null): void {
  expect(r.reask).toBe(reask);
  expect(r.pending).toBe(false);
  expect(r.lockedRefs).toBe(0);
  expect(r.lockedMoved).toBe(false);
  expect(r.note).toBe(true);
}

/**
 * 가짜 엔진은 장면을 짓지 않아 고르기 후보가 없음 — 후보 목록만 줌(구속점 셈은 진짜 `pickPoint`). 강조 모양(`geometry`)은 없음으로
 * (App의 `geometryOf`가 이미 null을 받음)
 */
function stubPicker(h: RealApp, hs: string[]): void {
  vi.spyOn(h.app, 'picker').mockReturnValue({ candidates: () => hs.map((handle) => ({ handle })), geometry: () => null } as never);
}

describe('691차: 기하 구속 — 잠긴 도면층 객체는 고르기에서 빼고 다시 물음(AutoCAD 「Object is on a locked layer and cannot be constrained」)', () => {
  it('GCHORIZONTAL 객체 하나가 잠김 — 구속 0·모양 그대로', async () => {
    const { h, hd, os, before } = setup(true, line(0, 0, 10, 1));
    await feed(h, [], 'GCHORIZONTAL', [{ ent: hd, at: [5, 0.5] }]);
    const r = await finish(h, hd, os, before, 'GCHORIZONTAL 잠김');
    expectRefused(r, 'entity');
    expect(r.n).toBe(0);
  });

  it('GCHORIZONTAL 풀림 — 수평 구속을 더하고 선이 수평이 됨(대조)', async () => {
    const { h, hd, os, before } = setup(false, line(0, 0, 10, 1));
    await feed(h, [], 'GCHORIZONTAL', [{ ent: hd, at: [5, 0.5] }]);
    const r = await finish(h, hd, os, before, 'GCHORIZONTAL 풀림');
    expect(r.reask).toBe(null);
    expect(r.n).toBe(1);
    expect(r.lockedMoved).toBe(true);
    expect(r.note).toBe(false);
  });

  it('GCPARALLEL 둘째로 고른 선이 잠김 — 구속 0·두 선 그대로', async () => {
    const { h, hd, os, before } = setup(true, line(0, 0, 10, 0), [line(0, 10, 10, 13)]);
    await feed(h, [], 'GCPARALLEL', [{ ent: os[0]!, at: [5, 11.5] }, { ent: hd, at: [5, 0] }]);
    const r = await finish(h, hd, os, before, 'GCPARALLEL 둘째 잠김');
    expectRefused(r, 'entity');
    expect(r.n).toBe(0);
    expect(r.othersMoved).toBe(false);
  });

  it('GCPARALLEL 첫째로 고른 선이 잠김 — 다시 물은 첫째 고르기에 보통 선이 들어감', async () => {
    const { h, hd, os, before } = setup(true, line(0, 0, 10, 0), [line(0, 10, 10, 13)]);
    await feed(h, [], 'GCPARALLEL', [{ ent: hd, at: [5, 0] }, { ent: os[0]!, at: [5, 11.5] }]);
    const r = await finish(h, hd, os, before, 'GCPARALLEL 첫째 잠김');
    expectRefused(r, 'entity');
    expect(r.n).toBe(0);
  });

  it('GCPARALLEL 풀림 — 구속 1(대조)', async () => {
    const { h, hd, os, before } = setup(false, line(0, 0, 10, 0), [line(0, 10, 10, 13)]);
    await feed(h, [], 'GCPARALLEL', [{ ent: os[0]!, at: [5, 11.5] }, { ent: hd, at: [5, 0] }]);
    const r = await finish(h, hd, os, before, 'GCPARALLEL 풀림');
    expect(r.reask).toBe(null);
    expect(r.n).toBe(1);
    expect(r.lockedMoved || r.othersMoved).toBe(true);
    expect(r.note).toBe(false);
  });

  it('GCSMOOTH 둘째 곡선(객체 하나 고르기를 직접 부르는 길)이 잠김 — 구속 0', async () => {
    const { h, hd, os, before } = setup(true, line(15, 0, 25, 0), [spline([[0, 0], [5, 5], [10, 5], [15, 0]])]);
    await feed(h, [], 'GCSMOOTH', [{ ent: os[0]!, at: [14, 1] }, { ent: hd, at: [20, 0] }]);
    const r = await finish(h, hd, os, before, 'GCSMOOTH 잠김');
    expectRefused(r, 'entity');
    expect(r.n).toBe(0);
  });

  it('GCSMOOTH 풀림 — 구속 1(대조)', async () => {
    const { h, hd, os, before } = setup(false, line(15, 0, 25, 0), [spline([[0, 0], [5, 5], [10, 5], [15, 0]])]);
    await feed(h, [], 'GCSMOOTH', [{ ent: os[0]!, at: [14, 1] }, { ent: hd, at: [20, 0] }]);
    const r = await finish(h, hd, os, before, 'GCSMOOTH 풀림');
    expect(r.reask).toBe(null);
    expect(r.n).toBe(1);
    expect(r.note).toBe(false);
  });

  it('GCCOINCIDENT 점 고르기 — 누른 자리에서 가장 가까운 구속점이 잠긴 선 — 구속 0', async () => {
    const { h, hd, os, before } = setup(true, line(0, 0, 10, 0), [line(10.001, 0.001, 20, 5)]);
    stubPicker(h, [hd, ...os]);
    await feed(h, [], 'GCCOINCIDENT', ['0,0']);
    const r = await finish(h, hd, os, before, 'GCCOINCIDENT 점 잠김');
    expectRefused(r, 'point');
    expect(r.n).toBe(0);
  });

  it('GCCOINCIDENT 점 풀림 — 일치 구속 1(대조)', async () => {
    const { h, hd, os, before } = setup(false, line(0, 0, 10, 0), [line(10.001, 0.001, 20, 5)]);
    stubPicker(h, [hd, ...os]);
    await feed(h, [], 'GCCOINCIDENT', ['0,0', '10.001,0.001']);
    const r = await finish(h, hd, os, before, 'GCCOINCIDENT 점 풀림');
    expect(r.reask).toBe(null);
    expect(r.n).toBe(1);
    expect(r.note).toBe(false);
  });
});

describe('691차: 자동 구속 — 고른 모음의 잠긴 도면층 객체는 빼고 알림(남은 객체끼리만)', () => {
  const lines = (): [Entity, Entity[]] => [line(0, 0, 10, 0), [line(10.001, 0.001, 20, 5), line(20.001, 5.001, 30, 12)]];

  it('AUTOCONSTRAIN 잠김 섞임 — 잠긴 선을 거는 구속 0', async () => {
    const [a, b] = lines();
    const { h, hd, os, before } = setup(true, a, b);
    await feed(h, [hd, ...os], 'AUTOCONSTRAIN', [SEL]);
    const r = await finish(h, hd, os, before, 'AUTOCONSTRAIN 잠김');
    expectRefused(r, null);
    expect(r.out.join('\n')).toMatch(/\d+개의 구속조건을 \d+개의 객체에 적용함/);
  });

  it('AUTOCONSTRAIN 풀림 — 끝이 맞닿은 선을 거는 구속이 생김(대조)', async () => {
    const [a, b] = lines();
    const { h, hd, os, before } = setup(false, a, b);
    await feed(h, [hd, ...os], 'AUTOCONSTRAIN', [SEL]);
    const r = await finish(h, hd, os, before, 'AUTOCONSTRAIN 풀림');
    expect(r.reask).toBe(null);
    expect(r.lockedRefs).toBeGreaterThan(0);
    expect(r.note).toBe(false);
  });

  it('GCCOINCIDENT 자동 구속(A) 잠김 섞임 — 잠긴 선을 거는 일치 구속 0', async () => {
    const [a, b] = lines();
    const { h, hd, os, before } = setup(true, a, b.slice(0, 1));
    await feed(h, [hd, ...os], 'GCCOINCIDENT', ['A', SEL]);
    const r = await finish(h, hd, os, before, 'GCCOINCIDENT A 잠김');
    expectRefused(r, null);
  });

  it('GCCOINCIDENT 자동 구속(A) 풀림 — 일치 구속이 생김(대조)', async () => {
    const [a, b] = lines();
    const { h, hd, os, before } = setup(false, a, b.slice(0, 1));
    await feed(h, [hd, ...os], 'GCCOINCIDENT', ['A', SEL]);
    const r = await finish(h, hd, os, before, 'GCCOINCIDENT A 풀림');
    expect(r.lockedRefs).toBeGreaterThan(0);
    expect(r.note).toBe(false);
  });
});

describe('691차: 치수 구속 — 잠긴 선은 고르기에서 빠짐', () => {
  it('DIMCONSTRAINT 선형(LI) 객체(O) 잠김 — 다시 묻고 구속 0·길이 그대로', async () => {
    const { h, hd, os, before } = setup(true, line(0, 0, 10, 0));
    await feed(h, [], 'DIMCONSTRAINT', ['LI', 'O', { ent: hd, at: [5, 0] }]);
    const r = await finish(h, hd, os, before, 'DIMCONSTRAINT LI O 잠김');
    expectRefused(r, 'entity');
    expect(r.n).toBe(0);
  });

  it('DIMCONSTRAINT 선형(LI) 객체(O) 풀림 — 길이 20으로 구속(대조)', async () => {
    const { h, hd, os, before } = setup(false, line(0, 0, 10, 0));
    await feed(h, [], 'DIMCONSTRAINT', ['LI', 'O', { ent: hd, at: [5, 0] }, '5,5', '20']);
    const r = await finish(h, hd, os, before, 'DIMCONSTRAINT LI O 풀림');
    expect(r.reask).toBe(null);
    expect(r.n).toBe(1);
    expect(r.lockedMoved).toBe(true);
    expect(r.note).toBe(false);
  });
});

/** 첫 배치로 옮김 — 가짜 엔진은 배치 장면을 짓지 않으므로 모형 장면을 그 자리에 둠(lockvpi690 꼴 — 시험 준비, 셈 밖) */
async function toLayout(h: RealApp): Promise<string> {
  const st = h.st;
  const lay = st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).sort((x, y) => x.tabOrder - y.tabOrder)[0];
  expect(lay, '배치(시험 전제)').toBeTruthy();
  const key = tableKey(lay!.blockName);
  if (!st.scenes.has(MODEL_SPACE)) st.scenes.set(MODEL_SPACE, { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
  if (!st.scenes.has(key)) st.scenes.set(key, st.scenes.get(MODEL_SPACE)!);
  await h.app.setSpace(lay!.blockName);
  expect(st.onLayout, '배치로 옮김(시험 전제)').toBe(true);
  return key;
}

const vpsOf = (h: RealApp): ViewportEntity[] => layoutViewports(h.st.doc, h.st.layoutFor(h.st.displaySpace)!) as ViewportEntity[];

/**
 * 지금 뷰포트(도면층 L) 안에서 도면층 상태 복원 — 상태는 F690을 VP 동결로 잡고(`vpFrozen` 비우면 VP 동결 없음),
 * 잡은 뒤 F690을 꺼 둠(도면층 표 복원은 뷰포트와 상관없이 됨 — 대조)
 */
async function restoreVp(locked: boolean, vpFrozen: string[]): Promise<{ vpChanged: boolean; frozen: string[]; f690On: boolean; note: boolean; out: string[] }> {
  const h = makeLockApp(locked);
  const key = await toLayout(h);
  const st = h.st;
  if (!vpsOf(h).length) await feed(h, [], 'MVIEW', ['0,0', '100,100']);
  const v0 = vpsOf(h)[0]!;
  st.session.commit({ label: 'TEST', ops: [{ kind: 'modify', block: key, before: v0, after: { ...v0, layer: 'L', frozenLayers: [] } }] });
  await feed(h, [], 'MSPACE', []);
  expect(st.msVp?.handle, '뷰포트 안(시험 전제)').toBe(v0.handle);
  const state = captureLayerState(h.doc, { name: 'S691', paperSpace: true, vpFrozen: new Set(vpFrozen.map(tableKey)) });
  const f = h.doc.layers.get('F690')!;
  st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: 'F690', before: f, after: { ...f, off: true } }] });
  const before = JSON.stringify(h.doc.entityIndex.get(v0.handle));
  restoreLayerState(h.app, (t) => h.app.cmd.print(t), state);
  await settle();
  const vp = h.doc.entityIndex.get(v0.handle) as ViewportEntity;
  const r = {
    vpChanged: JSON.stringify(vp) !== before,
    frozen: vp.frozenLayers.map(tableKey),
    f690On: !h.doc.layers.get('F690')!.off,
    note: h.out().join('\n').includes(LOCKED_NOTE),
    out: h.out().slice(-6),
  };
  console.log(`691 도면층 상태 복원 ${locked ? '잠김' : '풀림'} VP 동결=${vpFrozen.join(',')}: ${JSON.stringify(r)}`);
  return r;
}

describe('691차: 도면층 상태 복원 — 지금 뷰포트가 잠긴 도면층이면 VP 동결은 빼고 도면층 표만 복원(결정 12-11 — 원칙)', () => {
  it('잠김 — 뷰포트 동결 목록 그대로·알림, 꺼 둔 F690은 다시 켜짐', async () => {
    const r = await restoreVp(true, ['F690']);
    expect(r.vpChanged).toBe(false);
    expect(r.frozen).not.toContain('F690');
    expect(r.f690On).toBe(true);
    expect(r.note).toBe(true);
  });

  it('풀림 — 뷰포트에서 F690을 VP 동결(대조)', async () => {
    const r = await restoreVp(false, ['F690']);
    expect(r.vpChanged).toBe(true);
    expect(r.frozen).toContain('F690');
    expect(r.f690On).toBe(true);
    expect(r.note).toBe(false);
  });

  it('잠김이어도 바꿀 VP 동결이 없으면 알리지 않음(가드)', async () => {
    const r = await restoreVp(true, []);
    expect(r.vpChanged).toBe(false);
    expect(r.f690On).toBe(true);
    expect(r.note).toBe(false);
  });
});
