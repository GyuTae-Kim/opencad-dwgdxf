// @vitest-environment jsdom
/**
 * 637차: 아직 안 센 명령의 명령 → U → REDO(634차 셈 틀 — `undoredo634.test.ts`의 도면 칸 견줌, 636차 객체 고르기 꼴).
 * - 틀림(고침): MVSETUP 옵션(O) → 도면층(L)에 없는 이름을 치면 `createLayer`가 묶음 번호 없이 따로 확정해,
 *   같은 명령에서 뒤에 작성(C)·제목 블록(T)으로 확정하면 U 한 번이 뒤 단계만 되돌리고 새 도면층은 남았다 — 이제 명령 묶음 번호로 확정.
 * - 같음(가드): MVSETUP 도면층(L)만·있는 도면층 뒤 작성(C), -HATCH 객체 선택(S), MATCHPROP 대상 고르기 두 번.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, Layer } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { registerDrawCommands } from '../../src/app/draw';
import { registerEditCommands } from '../../src/app/editcmds';
import { registerDashHatchCommands } from '../../src/app/dashcmds-hatch';
import { registerFileLayoutCommands } from '../../src/app/filecmds-layout';
import { circle, line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

/** 키 차례를 고정한 값(634차 셈 틀 그대로) */
function canon(v: unknown, seen: WeakSet<object>): unknown {
  if (v instanceof Map) return { $map: [...v.entries()].map(([k, x]) => [canon(k, seen), canon(x, seen)]) };
  if (v instanceof Set) return { $set: [...v].map((x) => canon(x, seen)) };
  if (ArrayBuffer.isView(v)) return { $bytes: Array.from(v as unknown as ArrayLike<number>) };
  if (v && typeof v === 'object') {
    if (seen.has(v)) return '$cycle';
    seen.add(v);
    let out: unknown;
    if (Array.isArray(v)) out = v.map((x) => canon(x, seen));
    else {
      const o: Record<string, unknown> = {};
      for (const k of Object.keys(v).sort()) {
        const x = (v as Record<string, unknown>)[k];
        if (x !== undefined && typeof x !== 'function') o[k] = canon(x, seen);
      }
      out = o;
    }
    seen.delete(v);
    return out;
  }
  return v;
}
const j = (v: unknown) => JSON.stringify(canon(v, new WeakSet()));

/** 도면 칸 → 값 글(634차 셈 틀 그대로 — $HANDSEED 뺌) */
function snap(doc: CadDocument): Map<string, string> {
  const m = new Map<string, string>();
  const tables: [string, Map<string, unknown>][] = [
    ['layer', doc.layers],
    ['ltype', doc.linetypes],
    ['style', doc.textStyles],
    ['dimstyle', doc.dimStyles],
    ['view', doc.views],
    ['ucs', doc.ucs],
    ['appid', doc.appIds],
    ['blockrec', doc.blockRecords],
  ];
  for (const [n, t] of tables) for (const [k, v] of t) m.set(`${n}:${k}`, j(v));
  m.set('vports', j(doc.vports));
  for (const [k, b] of doc.blocks) m.set(`block:${k}`, j({ ...b, entities: b.entities.map((e) => e.handle) }));
  for (const [k, o] of doc.objects) m.set(`object:${k}`, j(o));
  for (const [k, v] of doc.header) if (k !== '$HANDSEED') m.set(`header:${k}`, j(v));
  m.set('layouts', j(doc.layouts));
  m.set('tableHeads', j(doc.tableHeads ?? null));
  m.set('index', j([...doc.entityIndex.keys()].sort()));
  for (const [hd, e] of doc.entityIndex) m.set(`entity:${hd}`, j(e));
  return m;
}

function diff(a: Map<string, string>, b: Map<string, string>): string[] {
  return [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)).sort();
}

function setup(): RealApp {
  const h = makeApp();
  registerDrawCommands(h.app);
  registerEditCommands(h.app);
  registerDashHatchCommands(h.app);
  registerFileLayoutCommands(h.app, (c) => h.app.register(c));
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return h;
}

/** 모형 공간에 객체를 넣는다(고르지 않음) */
function put(h: RealApp, e: Entity): string {
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  return e.handle;
}

/** 도면층 0을 본뜬 도면층을 더한다(시험 준비) */
function addLayer(h: RealApp, name: string): void {
  const layer: Layer = { ...structuredClone(h.doc.layers.get('0')!), name, handle: h.st.session.newHandle() };
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: tableKey(name), before: null, after: layer }] });
}

/**
 * 첫 배치로 옮긴다. 가짜 엔진은 배치 장면을 짓지 않으므로 모형 장면을 그 자리에 둬 `setSpace`가 짓기를 건너뛰게 한다(시험 준비 — 셈 밖)
 */
async function toLayout(h: RealApp): Promise<string[]> {
  const lay = h.st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).sort((a, b) => a.tabOrder - b.tabOrder)[0];
  expect(lay, '배치(시험 전제)').toBeTruthy();
  const key = tableKey(lay!.blockName);
  if (!h.st.scenes.has(key)) h.st.scenes.set(key, h.st.scenes.get(MODEL_SPACE)!);
  await h.app.setSpace(lay!.blockName);
  expect(h.st.onLayout, '배치로 옮김(시험 전제)').toBe(true);
  return [];
}

/** 글은 명령행, { pick }은 객체 요청에 그 핸들로, { sel }은 고르기 요청에 그 핸들 목록으로 답함 */
type Step = string | { pick: string } | { sel: string[] };

async function feed(h: RealApp, cmd: string, steps: Step[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) break;
    if (typeof s === 'string') h.app.submitInput(s);
    else {
      const req = (h.app as unknown as { request: { kind: string; resolve(r: unknown): void } | null }).request;
      if ('pick' in s) {
        expect(req?.kind).toBe('entity');
        req!.resolve({ handle: s.pick, point: { x: 0, y: 0, z: 0 } });
      } else {
        expect(req?.kind).toBe('select');
        req!.resolve({ handles: s.sel });
      }
    }
    await settle();
  }
}

interface Case {
  name: string;
  cmd: string;
  /** 준비 — 뒤 입력이 쓸 핸들을 돌려준다 */
  prep: (h: RealApp) => Promise<string[]>;
  steps: (picks: string[]) => Step[];
  /** 명령이 바꿔야 하는 칸 */
  touched: string[];
}

const CASES: Case[] = [
  {
    name: 'MVSETUP 옵션 도면층(L) 새 이름 → 작성(C) 단일 뷰포트',
    cmd: 'MVSETUP',
    prep: toLayout,
    steps: () => ['O', 'L', 'MC637', '', 'C', '', '1', '10,10', '100,80', ''],
    touched: ['layer:MC637'],
  },
  {
    name: 'MVSETUP 옵션 도면층(L) 새 이름 → 제목 블록(T) ISO 첫째',
    cmd: 'MVSETUP',
    prep: toLayout,
    steps: () => ['O', 'L', 'MT637', '', 'T', '', '1', ''],
    touched: ['layer:MT637'],
  },
];

const GUARDS: Case[] = [
  { name: 'MVSETUP 옵션 도면층(L) 새 이름만', cmd: 'MVSETUP', prep: toLayout, steps: () => ['O', 'L', 'ML637', '', ''], touched: ['layer:ML637'] },
  {
    name: 'MVSETUP 옵션 도면층(L) 있는 이름 → 작성(C) 단일 뷰포트',
    cmd: 'MVSETUP',
    prep: async (h) => {
      addLayer(h, 'EX637');
      return toLayout(h);
    },
    steps: () => ['O', 'L', 'EX637', '', 'C', '', '1', '10,10', '100,80', ''],
    touched: [],
  },
  {
    name: '-HATCH 객체 선택(S) 원',
    cmd: '-HATCH',
    prep: async (h) => [put(h, circle(50, 50, 20))],
    steps: ([c]) => ['S', { sel: [c!] }, ''],
    touched: [],
  },
  {
    name: 'MATCHPROP 대상 고르기 두 번',
    cmd: 'MATCHPROP',
    prep: async (h) => {
      const src = line(0, 0, 100, 0);
      src.color = { aci: 1 };
      return [put(h, src), put(h, line(0, 10, 100, 10)), put(h, line(0, 20, 100, 20))];
    },
    steps: ([s, a, b]) => [{ pick: s! }, { sel: [a!] }, { sel: [b!] }, { sel: [] }],
    touched: [],
  },
];

async function check(c: Case): Promise<void> {
  const h = setup();
  const picks = await c.prep(h);
  const before = snap(h.doc);
  await feed(h, c.cmd, c.steps(picks));
  expect(h.app.pendingInput, '명령이 끝남').toBeFalsy();
  const after = snap(h.doc);
  const changed = diff(before, after);
  await feed(h, 'U', []);
  const undone = snap(h.doc);
  await feed(h, 'REDO', []);
  const redone = snap(h.doc);
  const r = { changed: changed.length, undo: diff(before, undone), redo: diff(after, redone), out: h.out().slice(-3) };
  console.log(`637 ${c.name}: ${JSON.stringify(r)}`);
  expect(changed.length).toBeGreaterThan(0);
  expect(changed).toEqual(expect.arrayContaining(c.touched));
  expect(r.undo).toEqual([]);
  expect(r.redo).toEqual([]);
}

describe('637차: MVSETUP 옵션 도면층(L)이 만든 도면층 — U 한 번이 명령 전체를 되돌림', () => {
  it.each(CASES)('$name', check);
});

describe('637차: 같은 셈 — 도면층 하나만 만든 MVSETUP·있는 도면층·-HATCH·MATCHPROP', () => {
  it.each(GUARDS)('$name', check);
});
