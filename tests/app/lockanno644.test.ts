// @vitest-environment jsdom
/**
 * 644차: 잠긴 도면층의 객체를 바꾸는 남은 편집 길(643차 다음 후보).
 * AutoCAD는 잠긴 도면층의 객체를 편집 명령에서 빼고(「N개가 잠긴 도면층에 있습니다」) 바꾸지 않는다(도면층 잠금 도움말 —
 * 잠긴 도면층의 객체는 수정할 수 없다; 643차 근거 그대로). 이 앱의 편집 명령은 `ctx.getSelection` 뒤에 `unlockedOnly`(app/layers.ts)로 거른다.
 * - 셈(주석 축척 명령): -OBJECTSCALE(추가·삭제)·AIOBJECTSCALEADD·AIOBJECTSCALEREMOVE·ANNORESET·ANNOUPDATE(app/annoscale.ts)는
 *   고른 객체를 거르지 않고 축척 표현·위치·주석 표지를 바꾼다(코드 셈 — 이 시험이 진짜 App으로 셈).
 * - 대조(이미 거름): Delete 키(고른 객체 → ERASE)·그립 끌기(GRIPEDIT 신축 — modify.ts가 핫 그립과 고른 객체를 거름).
 * 셈 틀은 643차 `lockedit643.test.ts`(진짜 App — 명령행에 치고 고르기 요청에 핸들로 답함).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, Layer, TextEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { registerModifyCommands } from '../../src/app/modify';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { envFor } from '../../src/app/annoscale-core';
import { annoState, makeAnnotative, withAnnotativeFlag } from '../../src/edit/annoscale';
import { addScales } from '../../src/edit/annoscale/edit';
import type { EditOp } from '../../src/edit/session';
import { line } from '../edit/make';
import { text } from '../annoscale/helpers';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

const LOCKED_NOTE = '잠긴 도면층의 객체 1개는 뺐습니다.';

/** 도면층 L(locked면 잠금)을 더한다. 현재 도면층은 0 */
function layerL(h: RealApp, locked: boolean): void {
  const layer: Layer = { ...structuredClone(h.doc.layers.get('0')!), name: 'L', handle: h.st.session.newHandle(), locked };
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: 'L', before: null, after: layer }] });
}

/** 모형 공간에 객체를 도면층 L로 더하고 핸들을 돌려준다 */
function addOnL(h: RealApp, e: Entity): string {
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  e.layer = 'L';
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  return e.handle;
}

/** 편집 결과를 확정(작업 + 객체 바뀜) */
function put(h: RealApp, before: Entity, r: { entity: Entity; ops: EditOp[] }): void {
  const ops: EditOp[] = [...r.ops];
  if (r.entity !== before) ops.push({ kind: 'modify', block: MODEL_SPACE, before, after: r.entity });
  h.st.session.commit({ label: 'TEST', ops });
}

interface Opts {
  locked: boolean;
  /** 주석 문자의 축척(첫째가 지금 표현). 없으면 주석 스타일 Anno의 주석 아닌 문자(ANNOUPDATE) */
  scales?: string[];
  /** 축척을 다 단 뒤 문자만 옮겨(다른 축척 표현은 옛 자리) ANNORESET이 바꿀 것이 있게 */
  moved?: boolean;
}

/** 잠긴(또는 풀린) 도면층 L 위 문자 하나 — 주석 축척 명령의 셈 */
function setupText(o: Opts): { h: RealApp; hd: string } {
  const h = makeApp((doc) => {
    const std = doc.textStyles.get('STANDARD')!;
    doc.textStyles.set('ANNO', { ...std, name: 'Anno', handle: 'FFF644', height: 0, xdata: withAnnotativeFlag(undefined, true) });
  });
  registerCommands(h.app);
  layerL(h, o.locked);
  // 차림은 주석 축척 명령(과 그 확정 고리 — installAnnoHooks)을 등록하기 전에: 고리는 주석 스타일 문자를 더할 때 주석으로 만들고
  // 옮길 때 다른 축척 표현도 함께 옮겨, 「주석 아닌 Anno 문자」·「옛 자리에 남은 1:2 표현」(파일에서 읽은 도면 꼴)을 지을 수 없다
  const hd = addOnL(h, text(0, 0, 2.5, o.scales ? 'Standard' : 'Anno'));
  if (o.scales) {
    let cur = h.doc.entityIndex.get(hd)!;
    put(h, cur, makeAnnotative(envFor(h.st), cur, o.scales[0]!));
    if (o.scales.length > 1) {
      cur = h.doc.entityIndex.get(hd)!;
      put(h, cur, addScales(envFor(h.st), cur, o.scales.slice(1)));
    }
    if (o.moved) {
      cur = h.doc.entityIndex.get(hd)!;
      put(h, cur, { entity: { ...(cur as TextEntity), insert: { x: 30, y: 0, z: 0 } }, ops: [] });
    }
  }
  registerAnnoScaleCommands(h.app);
  return { h, hd };
}

/** 잠긴(또는 풀린) 도면층 L 위 선 하나(0,0 → 100,0) — 대조 */
function setupLine(locked: boolean): { h: RealApp; hd: string } {
  const h = makeApp();
  registerCommands(h.app);
  registerDrawCommands(h.app);
  registerModifyCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  layerL(h, locked);
  return { h, hd: addOnL(h, line(0, 0, 100, 0)) };
}

/** 고르기 요청에 그 객체의 핸들로 답하는 단계 */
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

/** 객체와 그 주석 상태(축척 표현 레코드)의 글 — 바뀜 셈 */
function snap(h: RealApp, hd: string): string {
  const e = h.doc.entityIndex.get(hd);
  return JSON.stringify({ e, s: e ? annoState(h.doc, e) : null });
}

interface Case {
  name: string;
  /** 이 셈의 도면 */
  make(locked: boolean): { h: RealApp; hd: string };
  /** 진짜 App에서 그 편집 길 */
  run(h: RealApp, hd: string): Promise<void>;
}

const cmdCase = (name: string, cmd: string, steps: Step[], o: Omit<Opts, 'locked'>): Case => ({
  name,
  make: (locked) => setupText({ ...o, locked }),
  run: (h, hd) => feed(h, hd, cmd, steps),
});

/** 잠금을 거르지 않던 주석 축척 명령(고침) */
const CASES: Case[] = [
  cmdCase('-OBJECTSCALE 추가(A) 1:2', '-OBJECTSCALE', [SEL, 'A', '1:2', ''], { scales: ['1:1'] }),
  cmdCase('-OBJECTSCALE 삭제(D) 1:2', '-OBJECTSCALE', [SEL, 'D', '1:2', ''], { scales: ['1:1', '1:2'] }),
  cmdCase('AIOBJECTSCALEADD', 'AIOBJECTSCALEADD', [SEL], { scales: ['1:2'] }),
  cmdCase('AIOBJECTSCALEREMOVE', 'AIOBJECTSCALEREMOVE', [SEL], { scales: ['1:1', '1:2'] }),
  cmdCase('ANNORESET', 'ANNORESET', [SEL], { scales: ['1:1', '1:2'], moved: true }),
  cmdCase('ANNOUPDATE', 'ANNOUPDATE', [SEL], {}),
];

/** 이미 거르는 편집 길(대조) — Delete 키·그립 끌기 */
const GUARDS: Case[] = [
  {
    name: 'Delete 키(고른 선 → ERASE)',
    make: setupLine,
    async run(h, hd) {
      h.st.selection.add(hd);
      const ev = new KeyboardEvent('keydown', { key: 'Delete', code: 'Delete', bubbles: true, cancelable: true });
      (h.app as unknown as { onKey(ev: KeyboardEvent): void }).onKey(ev);
      await settle();
    },
  },
  {
    name: 'GRIPEDIT 신축(고른 선의 시작 그립)',
    make: setupLine,
    async run(h, hd) {
      h.st.selection.add(hd);
      const at = { x: 0, y: 0 };
      (h.app as unknown as { hotGrip: unknown }).hotGrip = { point: at, items: [{ handle: hd, id: 'start', point: at }] };
      void h.app.run('GRIPEDIT');
      await settle();
      if (h.app.pendingInput) {
        h.app.submitInput('0,50');
        await settle();
      }
    },
  },
];

async function count(c: Case, locked: boolean): Promise<{ changed: boolean; pending: boolean; out: string[] }> {
  const { h, hd } = c.make(locked);
  const before = snap(h, hd);
  await c.run(h, hd);
  const r = { changed: snap(h, hd) !== before, pending: !!h.app.pendingInput, out: h.out().slice(-3) };
  console.log(`644 ${c.name} ${locked ? '잠김' : '풀림'}: ${JSON.stringify(r)}`);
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

describe('644차: 잠긴 도면층의 주석 문자 — 주석 축척 명령이 빼고 바꾸지 않음', () => {
  it.each(CASES)('$name', lockedKept);
});

describe('644차: 같은 셈 — 이미 거르는 편집 길(대조)', () => {
  it.each(GUARDS)('$name 잠김', lockedKept);
});

describe('644차: 잠기지 않은 도면층은 그대로 바꿈(가드)', () => {
  it.each([...CASES, ...GUARDS])('$name 풀림', unlockedChanged);
});
