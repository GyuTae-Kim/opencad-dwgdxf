// @vitest-environment jsdom
/**
 * 659차: 잠긴 도면층의 남은 길을 AutoCAD 원칙대로(사용자 결정 12-10 「오토캐드와 같은 방향으로」 — 657차 결정 거리 ②·④).
 * 근거(도면층 잠금 도움말): 「When a layer is locked, none of the objects on that layer can be modified until you unlock the layer.」
 * 그리고 조회 명령(LIST 등)은 잠겨도 된다 — 객체를 바꾸는 길은 거르고, 바꾸지 않는 길(조회)은 받는다.
 * - 틀림(고침): MVIEW 끄기(OFF)·뷰 잠금(L)과 VPLAYER 동결의 뷰포트 선택(S)이 잠긴 도면층 뷰포트를 바꾸고,
 *   TEXTTOFRONT·HATCHTOBACK이 잠긴 도면층 문자·해치의 그리기 순서를 바꿨다 — 이제 `unlockedOnly`(app/layers.ts)로 거른다.
 * - 같음(대조): DRAWORDER(이미 거름)·VPLAYER ?(조회 — 잠긴 도면층 뷰포트도 나열).
 * - 같음(가드): 잠기지 않은 도면층이면 모든 꼴이 바꾼다.
 * 셈 틀: 646차 `lockedit646`(진짜 App — 고르기 요청에 핸들로 답함·배치로 옮김).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, HatchEntity, Layer } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerEditCommands } from '../../src/app/editcmds';
import { layoutViewports } from '../../src/app/scene';
import { registerViewportCommands } from '../../src/app/vpcmds';
import { drawOrder } from '../../src/edit/draworder';
import { line, text } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  document.body.replaceChildren();
});

const LOCKED_NOTE = '잠긴 도면층의 객체 1개는 뺐습니다.';

/** 고르기 요청(select)에 그 객체 핸들로 답함 */
const SEL = { sel: true } as const;
type Step = string | typeof SEL;

const hatch = (): HatchEntity =>
  ({
    ...entityDefaults(),
    type: 'HATCH',
    handle: '',
    patternName: 'SOLID',
    solid: true,
    associative: false,
    hatchStyle: 0,
    patternType: 1,
    patternAngle: 0,
    patternScale: 1,
    patternDouble: false,
    elevation: 0,
    paths: [],
    patternLines: [],
    pixelSize: 0,
    seedPoints: [],
  }) as HatchEntity;

/** 도면층 L(locked면 잠금)을 만든 진짜 App */
function makeLockApp(locked: boolean): RealApp {
  const h = makeApp();
  registerEditCommands(h.app);
  registerViewportCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  // 시험의 가짜 글꼴로는 배치하지 못한다: 문자 범위만 대략(lockedit646 꼴)
  h.app.text.layoutMText = ((p: { height: number; text: string }) => ({ glyphs: [], lines: [], minX: 0, minY: -p.height, maxX: p.text.length * p.height, maxY: 0 })) as never;
  const base = h.doc.layers.get('0')!;
  const layer: Layer = { ...structuredClone(base), name: 'L', handle: h.st.session.newHandle(), locked };
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: 'L', before: null, after: layer }] });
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

/** 첫 배치로 옮김 — 가짜 엔진은 배치 장면을 짓지 않으므로 모형 장면을 그 자리에 둠(lockedit646 toLayout 꼴 — 시험 준비, 셈 밖) */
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

async function feed(h: RealApp, hd: string, cmd: string, steps: Step[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) break;
    if (typeof s === 'string') h.app.submitInput(s);
    else {
      const req = (h.app as unknown as { request: { kind: string; resolve(r: unknown): void } | null }).request;
      expect(req?.kind).toBe('select');
      req!.resolve({ handles: [hd] });
    }
    await settle();
  }
}

interface Case {
  name: string;
  cmd: string;
  steps: Step[];
}

interface Count {
  changed: boolean;
  pending: boolean;
  out: string[];
}

/** 배치의 뷰포트 하나를 도면층 L로 옮기고 명령을 돌림 — 그 뷰포트 객체가 바뀌었는지 */
async function countVp(c: Case, locked: boolean): Promise<Count> {
  const h = makeLockApp(locked);
  const key = await toLayout(h);
  const st = h.st;
  if (!layoutViewports(st.doc, st.layoutFor(st.displaySpace)!).length) await feed(h, '', 'MVIEW', ['0,0', '100,100']);
  const vps = layoutViewports(st.doc, st.layoutFor(st.displaySpace)!);
  expect(vps.length, '배치의 뷰포트 하나(시험 전제)').toBe(1);
  const v0 = vps[0]!;
  st.session.commit({ label: 'TEST', ops: [{ kind: 'modify', block: key, before: v0, after: { ...v0, layer: 'L' } }] });
  const hd = v0.handle;
  const before = JSON.stringify(h.doc.entityIndex.get(hd));
  expect(before, '뷰포트가 도면층 L(시험 전제)').toContain('"layer":"L"');
  await feed(h, hd, c.cmd, c.steps);
  const r = { changed: JSON.stringify(h.doc.entityIndex.get(hd)) !== before, pending: !!h.app.pendingInput, out: h.out().slice(-8) };
  console.log(`659 ${c.name} ${locked ? '잠김' : '풀림'}: ${JSON.stringify(r)}`);
  return r;
}

interface OrderCase extends Case {
  /** 모형 공간에 객체를 놓고 도면층 L 객체 핸들을 돌려줌 */
  build(h: RealApp): string;
}

/** 모형 공간 그리기 순서(보이는 차례 — 그리기 순서 표 포함)가 바뀌었는지 */
async function countOrder(c: OrderCase, locked: boolean): Promise<Count> {
  const h = makeLockApp(locked);
  const hd = c.build(h);
  const order = (): string => drawOrder(h.doc, MODEL_SPACE).map((e) => e.handle).join(',');
  const before = order();
  await feed(h, hd, c.cmd, c.steps);
  const r = { changed: order() !== before, pending: !!h.app.pendingInput, out: h.out().slice(-8) };
  console.log(`659 ${c.name} ${locked ? '잠김' : '풀림'}: ${JSON.stringify(r)}`);
  return r;
}

/** 잠긴 도면층 문자 뒤에 도면층 0 선(문자가 뒤 — 맨 앞으로 옮길 거리가 있음) */
const textBehindLine = (h: RealApp): string => {
  const hd = addOn(h, MODEL_SPACE, text(0, 0, 'abc'), 'L');
  addOn(h, MODEL_SPACE, line(0, 0, 10, 0), '0');
  return hd;
};

/** 도면층 0 선 뒤에 잠긴 도면층 해치(해치가 앞 — 맨 뒤로 옮길 거리가 있음) */
const hatchOverLine = (h: RealApp): string => {
  addOn(h, MODEL_SPACE, line(0, 0, 10, 0), '0');
  return addOn(h, MODEL_SPACE, hatch(), 'L');
};

/** 잠금을 거르지 않던 뷰포트 길(고침) */
const VP_CASES: Case[] = [
  { name: 'MVIEW 끄기(OFF)', cmd: 'MVIEW', steps: ['OFF', SEL] },
  { name: 'MVIEW 뷰 잠금 켜기(L)', cmd: 'MVIEW', steps: ['L', 'ON', SEL] },
  { name: 'VPLAYER 동결(F) 뷰포트 선택(S)', cmd: 'VPLAYER', steps: ['F', '0', 'S', SEL, ''] },
];

/** 잠금을 거르지 않던 그리기 순서 길(고침) */
const ORDER_CASES: OrderCase[] = [
  { name: 'TEXTTOFRONT', cmd: 'TEXTTOFRONT', steps: [], build: textBehindLine },
  { name: 'HATCHTOBACK', cmd: 'HATCHTOBACK', steps: [], build: hatchOverLine },
];

/** 이미 거르는 그리기 순서 길(대조) */
const ORDER_GUARDS: OrderCase[] = [{ name: 'DRAWORDER 맨 앞으로(F)', cmd: 'DRAWORDER', steps: [SEL, 'F'], build: textBehindLine }];

async function lockedKept(r: Count): Promise<void> {
  expect(r.pending).toBe(false);
  expect(r.changed).toBe(false);
  expect(r.out.join('\n')).toContain(LOCKED_NOTE);
}

function unlockedChanged(r: Count): void {
  expect(r.pending).toBe(false);
  expect(r.changed).toBe(true);
}

describe('659차: 잠긴 도면층 뷰포트 — MVIEW 켜기·끄기·뷰 잠금·VPLAYER 선택(S)이 빼고 바꾸지 않음', () => {
  it.each(VP_CASES)('$name', async (c) => lockedKept(await countVp(c, true)));
});

describe('659차: 잠긴 도면층 문자·해치 — TEXTTOFRONT·HATCHTOBACK이 빼고 그리기 순서를 바꾸지 않음', () => {
  it.each(ORDER_CASES)('$name', async (c) => lockedKept(await countOrder(c, true)));
});

describe('659차: 같은 셈 — 이미 거르는 DRAWORDER(대조)', () => {
  it.each(ORDER_GUARDS)('$name 잠김', async (c) => lockedKept(await countOrder(c, true)));
});

describe('659차: 조회는 잠겨도 받음 — VPLAYER ? 뷰포트 선택(S)(대조)', () => {
  it.each([true, false])('잠김 %s', async (locked) => {
    const r = await countVp({ name: 'VPLAYER ? 선택(S)', cmd: 'VPLAYER', steps: ['?', 'S', SEL, ''] }, locked);
    expect(r.pending).toBe(false);
    expect(r.changed).toBe(false);
    expect(r.out.join('\n')).toMatch(/뷰포트 \d+: 동결된 도면층 없음/);
    expect(r.out.join('\n')).not.toContain(LOCKED_NOTE);
  });
});

describe('659차: 잠기지 않은 도면층이면 그대로 바꿈(가드)', () => {
  it.each(VP_CASES)('$name 풀림', async (c) => unlockedChanged(await countVp(c, false)));
  it.each([...ORDER_CASES, ...ORDER_GUARDS])('$name 풀림', async (c) => unlockedChanged(await countOrder(c, false)));
});
