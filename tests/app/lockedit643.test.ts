// @vitest-environment jsdom
/**
 * 643차: 잠긴 도면층의 객체를 바꾸는 편집 길.
 * AutoCAD는 잠긴 도면층의 객체를 편집 명령에서 빼고(「N개가 잠긴 도면층에 있습니다」) 바꾸지 않는다(도면층 잠금 도움말 —
 * 잠긴 도면층의 객체는 수정할 수 없다). 이 앱의 편집 명령은 `ctx.getSelection` 뒤에 `unlockedOnly`(app/layers.ts)로 거른다(MOVE 등).
 * - 틀림(고침): CHPROP·CHANGE(특성(P)·변경점)·LAYMCH·LAYCUR가 거르지 않아 잠긴 도면층 선의 색·도면층·끝점을 바꿨다.
 * - 같음(가드): 잠기지 않은 도면층의 선은 다섯 꼴 모두 바꿈 · MOVE는 이미 잠긴 선을 뺌(대조).
 * 셈 틀은 636차 `undogroup636.test.ts`(진짜 App — 명령행에 치고 고르기 요청에 핸들로 답함).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Layer } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { registerLayerToolCommands } from '../../src/app/laytools';
import { registerModifyCommands } from '../../src/app/modify';
import { registerPropCommands } from '../../src/app/propcmds';
import { line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

const LOCKED_NOTE = '잠긴 도면층의 객체 1개는 뺐습니다.';

/** 도면층 L(locked면 잠금)과 그 위 선 하나(0,0 → 100,0), 대상 도면층 B(잠기지 않음). 현재 도면층은 0 */
function setup(locked: boolean): { h: RealApp; hd: string } {
  const h = makeApp();
  registerCommands(h.app);
  registerModifyCommands(h.app);
  registerPropCommands(h.app);
  registerLayerToolCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const base = h.doc.layers.get('0')!;
  for (const [name, lk] of [
    ['L', locked],
    ['B', false],
  ] as const) {
    const layer: Layer = { ...structuredClone(base), name, handle: h.st.session.newHandle(), locked: lk };
    h.st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: name, before: null, after: layer }] });
  }
  const e = line(0, 0, 100, 0);
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  e.layer = 'L';
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  return { h, hd: e.handle };
}

/** 고르기 요청에 그 선의 핸들로 답하는 단계 */
const SEL = { sel: true } as const;
type Step = string | typeof SEL;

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

/** 잠금을 거르지 않던 편집 명령(고침) */
const CASES: Case[] = [
  { name: 'CHPROP 색상', cmd: 'CHPROP', steps: [SEL, 'C', '1', ''] },
  { name: 'CHANGE 특성(P) 색상', cmd: 'CHANGE', steps: [SEL, 'P', 'C', '1', ''] },
  { name: 'CHANGE 변경점', cmd: 'CHANGE', steps: [SEL, '150,0', ''] },
  { name: 'LAYMCH 이름(N) B', cmd: 'LAYMCH', steps: [SEL, 'N', 'B'] },
  { name: 'LAYCUR', cmd: 'LAYCUR', steps: [SEL, ''] },
];

/** 이미 거르는 명령(대조) */
const GUARDS: Case[] = [{ name: 'MOVE', cmd: 'MOVE', steps: [SEL, '0,0', '10,0'] }];

async function count(c: Case, locked: boolean): Promise<{ changed: boolean; pending: boolean; out: string[] }> {
  const { h, hd } = setup(locked);
  const before = JSON.stringify(h.doc.entityIndex.get(hd));
  await feed(h, hd, c.cmd, c.steps);
  const after = JSON.stringify(h.doc.entityIndex.get(hd));
  const r = { changed: before !== after, pending: !!h.app.pendingInput, out: h.out().slice(-3) };
  console.log(`643 ${c.name} ${locked ? '잠김' : '풀림'}: ${JSON.stringify(r)}`);
  return r;
}

async function lockedKept(c: Case): Promise<void> {
  const r = await count(c, true);
  expect(r.pending).toBe(false);
  expect(r.changed).toBe(false);
  expect(r.out.join('\n')).toContain(LOCKED_NOTE);
}

async function unlockedChanged(c: Case): Promise<void> {
  const r = await count(c, false);
  expect(r.pending).toBe(false);
  expect(r.changed).toBe(true);
}

describe('643차: 잠긴 도면층의 선 — 편집 명령이 빼고 바꾸지 않음', () => {
  it.each(CASES)('$name', lockedKept);
});

describe('643차: 같은 셈 — 이미 거르는 명령(대조)', () => {
  it.each(GUARDS)('$name 잠김', lockedKept);
});

describe('643차: 잠기지 않은 도면층의 선은 그대로 바꿈(가드)', () => {
  it.each([...CASES, ...GUARDS])('$name 풀림', unlockedChanged);
});
