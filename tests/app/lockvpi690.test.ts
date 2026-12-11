// @vitest-environment jsdom
/**
 * 690차: 잠긴 도면층의 뷰포트·치수 구속 남은 길(사용자 지시 12-11 「근거는 찾아서 해결하고 멈추지말고 계속 차수 진행해」 —
 * 685차 결정 거리 ① · 660차 ⓐⓑⓒ).
 * 근거:
 * - LAYVPI 도움말 「Freezes selected layers in all layout viewports except the current viewport.」·「This command automates the process
 *   of using VP Freeze in the Layer Properties Manager.」 — 잠금 문장 없음. VP 동결 목록은 뷰포트 객체가 쥔다(VPLAYER와 같음) →
 *   660차 원칙(뷰포트 객체를 바꾸는 길이면 잠긴 도면층 뷰포트는 뺌 — `unlockedOnly` 한 곳).
 * - 잠금은 뷰포트 객체 자신의 도면층으로 본다(Autodesk 포럼 「if pspace vport is on a locked layer, then you cannot display lock the
 *   vport」) — 동결할 대상 도면층의 잠금은 보지 않는다(VP 동결은 그 도면층의 객체를 바꾸지 않음).
 * - 치수 구속(DIMCONSTRAINT)은 기하 구속과 같은 잠금 셈으로 잠긴 선을 움직이지 않는 객체로 본다(더할 때·편집 뒤 다시 풀 때).
 *   691차: 잠긴 선은 구속 고르기에서 빠진다(리드 결정 12-11 — lockconstrain691) — 치수 구속 셋의 잠김 꼴 기대를 그 동작으로 바꿈
 *   (ROTATE는 풀린 채 건 구속을 잠근 뒤 셈).
 * 꼴:
 * - 틀림(고침): LAYVPI와 도면층 특성 관리자의 VP 동결(필터 문맥 메뉴 「뷰포트 — 동결·동결 해제」)이 잠긴 도면층 뷰포트의 동결 목록을 바꿨다.
 * - 같음(가드): 잠기지 않은 뷰포트 / 지금 뷰포트만 잠김(LAYVPI는 다른 뷰포트만 바꿈) / 잠긴 대상 도면층 / 치수 구속 셋(각도·선형 객체·ROTATE).
 * 셈 틀: 660차 `lockrest660`(진짜 App — 고르기 요청에 핸들로 답함·배치로 옮김), ROTATE는 `annocopypaths656` 꼴.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, Layer, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { registerConstraintCommands } from '../../src/app/constraints';
import { applyFilterAction, saveLayerFilter } from '../../src/app/layerfilter-core';
import { registerModifyCommands } from '../../src/app/modify';
import { layoutViewports } from '../../src/app/scene';
import { registerViewportCommands } from '../../src/app/vpcmds';
import { readStore } from '../../src/edit/constraint/store';
import { userRef } from '../../src/edit/layerfilter/match';
import { line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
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
  registerModifyCommands(h.app);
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

/** 객체의 도면층만 바꿈(시험 준비) */
function setLayer(h: RealApp, key: string, hd: string, layer: string): void {
  const e = h.doc.entityIndex.get(hd)!;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'modify', block: key, before: e, after: { ...e, layer } }] });
}

/** 객체의 모양·도면층(반응자·확장 사전처럼 참조가 붙이는 칸은 셈 밖) */
const geom = (h: RealApp, hd: string): string => JSON.stringify(h.doc.entityIndex.get(hd) ?? null, (k, v) => (/reactor|xdict/i.test(k) ? undefined : v));

/** 첫 배치로 옮김 — 가짜 엔진은 배치 장면을 짓지 않으므로 모형 장면을 그 자리에 둠(lockrest660 꼴 — 시험 준비, 셈 밖) */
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

async function feed(h: RealApp, hs: string[], cmd: string, steps: Step[], arg?: string): Promise<void> {
  void h.app.run(cmd, arg);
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

interface VpiCount {
  otherChanged: boolean;
  curChanged: boolean;
  otherFrozen: string[];
  pending: boolean;
  out: string[];
}

/**
 * 배치에 뷰포트 둘을 두고 한 뷰포트 안(MSPACE)에서 LAYVPI — `lockedVp`가 'other'면 다른 뷰포트, 'cur'면 지금 뷰포트를 도면층 L로,
 * 고른 객체는 도면층 `objLayer`
 */
async function countLayvpi(locked: boolean, lockedVp: 'other' | 'cur' | 'none', objLayer: string): Promise<VpiCount> {
  const h = makeLockApp(locked);
  const obj = addOn(h, MODEL_SPACE, line(10, 10, 50, 50), objLayer);
  const key = await toLayout(h);
  const st = h.st;
  if (vpsOf(h).length < 1) await feed(h, [], 'MVIEW', ['0,0', '100,100']);
  if (vpsOf(h).length < 2) await feed(h, [], 'MVIEW', ['120,0', '220,100']);
  expect(vpsOf(h).length, '배치의 뷰포트 둘(시험 전제)').toBe(2);
  await feed(h, [], 'MSPACE', []);
  const cur = st.msVp?.handle;
  expect(cur, '뷰포트 안(시험 전제)').toBeTruthy();
  const other = vpsOf(h).find((v) => v.handle !== cur)!.handle;
  if (lockedVp !== 'none') setLayer(h, key, lockedVp === 'other' ? other : cur!, 'L');
  const snap = (hd: string): string => JSON.stringify(h.doc.entityIndex.get(hd));
  const o0 = snap(other);
  const c0 = snap(cur!);
  await feed(h, [obj], 'LAYVPI', [SEL]);
  const r: VpiCount = {
    otherChanged: snap(other) !== o0,
    curChanged: snap(cur!) !== c0,
    otherFrozen: (h.doc.entityIndex.get(other) as ViewportEntity).frozenLayers.map(tableKey),
    pending: !!h.app.pendingInput,
    out: h.out().slice(-6),
  };
  console.log(`690 LAYVPI ${locked ? '잠김' : '풀림'} 뷰포트=${lockedVp} 객체=${objLayer}: ${JSON.stringify(r)}`);
  return r;
}

describe('690차: LAYVPI — 잠긴 도면층의 다른 뷰포트는 동결 목록을 바꾸지 않음(VPLAYER와 같은 거르기)', () => {
  it('다른 뷰포트가 잠긴 도면층 — 빼고 알림', async () => {
    const r = await countLayvpi(true, 'other', '0');
    expect(r.pending).toBe(false);
    expect(r.otherChanged).toBe(false);
    expect(r.curChanged).toBe(false);
    expect(r.out.join('\n')).toContain(LOCKED_NOTE);
  });

  it('잠기지 않은 도면층이면 다른 뷰포트에서 동결(가드)', async () => {
    const r = await countLayvpi(false, 'other', '0');
    expect(r.pending).toBe(false);
    expect(r.otherChanged).toBe(true);
    expect(r.otherFrozen).toContain('0');
    expect(r.out.join('\n')).not.toContain(LOCKED_NOTE);
  });

  it('지금 뷰포트만 잠긴 도면층 — 바꾸는 것은 다른 뷰포트뿐이라 그대로 동결(가드)', async () => {
    const r = await countLayvpi(true, 'cur', '0');
    expect(r.pending).toBe(false);
    expect(r.otherChanged).toBe(true);
    expect(r.curChanged).toBe(false);
    expect(r.out.join('\n')).not.toContain(LOCKED_NOTE);
  });

  it('동결할 대상 도면층이 잠김 — 뷰포트는 풀린 도면층이라 그대로 동결(잠금은 뷰포트 도면층으로 봄 — 가드)', async () => {
    const r = await countLayvpi(true, 'none', 'L');
    expect(r.pending).toBe(false);
    expect(r.otherChanged).toBe(true);
    expect(r.otherFrozen).toContain('L');
    expect(r.out.join('\n')).not.toContain(LOCKED_NOTE);
  });
});

/** 지금 뷰포트(도면층 L) 안에서 도면층 특성 관리자 필터 문맥 메뉴 「뷰포트 — 동결·동결 해제」(`applyFilterAction`) */
async function countVpFreeze(locked: boolean, action: 'vpfreeze' | 'vpthaw'): Promise<{ n: number; changed: boolean; out: string[] }> {
  const h = makeLockApp(locked);
  const key = await toLayout(h);
  const st = h.st;
  if (!vpsOf(h).length) await feed(h, [], 'MVIEW', ['0,0', '100,100']);
  const v0 = vpsOf(h)[0]!;
  // 동결 해제 셈은 F690을 이미 동결한 뷰포트에서 시작
  st.session.commit({ label: 'TEST', ops: [{ kind: 'modify', block: key, before: v0, after: { ...v0, layer: 'L', frozenLayers: action === 'vpthaw' ? ['F690'] : [] } }] });
  await feed(h, [], 'MSPACE', []);
  expect(st.msVp?.handle, '뷰포트 안(시험 전제)').toBe(v0.handle);
  saveLayerFilter(h.app, { name: 'G690', kind: 'group', parent: null, rows: [], layers: ['F690'] });
  const before = JSON.stringify(h.doc.entityIndex.get(v0.handle));
  const n = applyFilterAction(h.app, userRef('G690'), action);
  await settle();
  const r = { n, changed: JSON.stringify(h.doc.entityIndex.get(v0.handle)) !== before, out: h.out().slice(-6) };
  console.log(`690 VP 동결 칸 ${action} ${locked ? '잠김' : '풀림'}: ${JSON.stringify(r)}`);
  return r;
}

describe('690차: 도면층 특성 관리자 VP 동결(필터 문맥 메뉴) — 지금 뷰포트가 잠긴 도면층이면 바꾸지 않음', () => {
  it.each(['vpfreeze', 'vpthaw'] as const)('%s 잠김 — 빼고 알림', async (action) => {
    const r = await countVpFreeze(true, action);
    expect(r.n).toBe(0);
    expect(r.changed).toBe(false);
    expect(r.out.join('\n')).toContain(LOCKED_NOTE);
  });

  it.each(['vpfreeze', 'vpthaw'] as const)('%s 풀림 — 그대로 바꿈(가드)', async (action) => {
    const r = await countVpFreeze(false, action);
    expect(r.n).toBe(1);
    expect(r.changed).toBe(true);
    expect(r.out.join('\n')).not.toContain(LOCKED_NOTE);
  });
});

/**
 * 각도 치수 구속: 보통 선 먼저·도면층 L 선 뒤(뒤에 고른 객체가 맞춰 움직이는 차례).
 * 691차: 잠긴 도면층 선은 구속 고르기에서 빠지고 다시 물으므로(lockconstrain691) 잠김 꼴은 그 물음을 Enter로 끝낸다.
 */
async function angleDc(locked: boolean): Promise<{ h: RealApp; hd: string; other: string; g: string; g2: string }> {
  const h = makeLockApp(locked);
  const hd = addOn(h, MODEL_SPACE, line(0, 0, 10, 0), 'L');
  const other = addOn(h, MODEL_SPACE, line(0, 5, 10, 10), '0');
  const g = geom(h, hd);
  const g2 = geom(h, other);
  await feed(h, [], 'DIMCONSTRAINT', ['AN', { ent: other, at: [5, 7.5] }, { ent: hd, at: [5, 0] }, ...(locked ? [''] : ['20,20', '45'])]);
  return { h, hd, other, g, g2 };
}

describe('690차: 치수 구속(DIMCONSTRAINT)도 잠긴 선을 움직이지 않음 — 기하 구속과 같은 잠금 셈(가드; 691차부터 잠긴 선은 고르기에서 빠짐)', () => {
  it('각도(AN) 45° 잠김 — 잠긴 선은 고르기에서 빠져 구속 0·두 선 그대로(691차 — 전에는 구속 1·보통 선이 맞춰 돎)', async () => {
    const { h, hd, other, g, g2 } = await angleDc(true);
    const r = { pending: !!h.app.pendingInput, lockedMoved: geom(h, hd) !== g, otherMoved: geom(h, other) !== g2, n: readStore(h.doc).constraints.length, out: h.out().slice(-6) };
    console.log(`690 DIMCONSTRAINT AN 잠김: ${JSON.stringify(r)}`);
    expect(r.pending).toBe(false);
    expect(r.lockedMoved).toBe(false);
    expect(r.otherMoved).toBe(false);
    expect(r.n).toBe(0);
    expect(r.out.join('\n')).toContain(LOCKED_NOTE);
  });

  it('각도(AN) 45° 풀림 — 구속을 더하고 어느 선이든 맞춰 움직임(대조)', async () => {
    const { h, hd, other, g, g2 } = await angleDc(false);
    const r = { pending: !!h.app.pendingInput, lMoved: geom(h, hd) !== g, otherMoved: geom(h, other) !== g2, n: readStore(h.doc).constraints.length };
    console.log(`690 DIMCONSTRAINT AN 풀림: ${JSON.stringify(r)}`);
    expect(r.pending).toBe(false);
    expect(r.lMoved || r.otherMoved).toBe(true);
    expect(r.n).toBe(1);
  });

  it.each([true, false])('선형(LI) 객체(O) — 선 하나의 길이를 20으로(잠김 %s: 잠긴 선은 그대로·과도 구속이면 「치수 구속조건 만들지 않음」)', async (locked) => {
    const h = makeLockApp(locked);
    const hd = addOn(h, MODEL_SPACE, line(0, 0, 10, 0), 'L');
    const g = geom(h, hd);
    // 691차: 잠긴 선은 고르기에서 빠지고 다시 물음 — 잠김 꼴은 Enter로 끝냄(전에는 받아 과도 구속 대화 상자 길로 감)
    await feed(h, [], 'DIMCONSTRAINT', ['LI', 'O', { ent: hd, at: [5, 0] }, ...(locked ? [''] : ['5,5', '20'])]);
    const no = [...document.querySelectorAll('button')].find((b) => b.textContent === '치수 구속조건 만들지 않음');
    if (no) {
      no.click();
      await settle();
    }
    const r = { dialog: !!no, pending: !!h.app.pendingInput, moved: geom(h, hd) !== g, n: readStore(h.doc).constraints.length, out: h.out().slice(-6) };
    console.log(`690 DIMCONSTRAINT LI O ${locked ? '잠김' : '풀림'}: ${JSON.stringify(r)}`);
    expect(r.pending).toBe(false);
    expect(r.moved).toBe(!locked);
    expect(r.n).toBe(locked ? 0 : 1);
    if (locked) expect(r.out.join('\n')).toContain(LOCKED_NOTE);
  });

  it('편집 뒤 다시 풀기(ROTATE) — 각도 구속으로 이은 잠긴 선은 따라 돌지 않음', async () => {
    // 691차: 잠긴 동안에는 구속을 못 거므로 풀린 채 건 뒤 도면층 L을 잠금(잠그기 전에 건 구속을 다시 푸는 셈 — `lockedInStore` 그대로)
    const { h, hd, other } = await angleDc(false);
    expect(readStore(h.doc).constraints.length, '각도 구속(시험 전제)').toBe(1);
    const lay = h.doc.layers.get('L')!;
    h.st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: 'L', before: lay, after: { ...lay, locked: true } }] });
    const g = geom(h, hd);
    await feed(h, [other], 'ROTATE', [SEL, '0,5', '10']);
    const r = { pending: !!h.app.pendingInput, lockedMoved: geom(h, hd) !== g, out: h.out().slice(-6) };
    console.log(`690 ROTATE 잠김: ${JSON.stringify(r)}`);
    expect(r.pending).toBe(false);
    expect(r.lockedMoved).toBe(false);
  });
});
