// @vitest-environment jsdom
/**
 * 636차: 한 명령이 고르기마다 묶음 번호(`ctx.group`) 없이 따로 확정하면 U가 마지막 것만 되돌린다(634차 -VIEW 삭제 꼴).
 * 셈 틀은 634차 `undoredo634.test.ts`(명령 → U → REDO, 도면 칸 견줌)를 가져다 쓴다.
 * - 틀림(고침): LAYOFF·LAYFRZ·LAYLCK·LAYULK가 `for (;;)` 고리에서 고른 도면층마다 `patchLayers`로 따로 확정해,
 *   한 명령에서 도면층 둘을 끄거나(동결·잠금·잠금 해제) U를 치면 뒤 도면층만 되돌아갔다 — 이제 명령 묶음 번호로 확정.
 * - 같음(가드): 고르기 하나, -RENAME 도면층(이미 묶음 번호).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Layer } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { registerLayerToolCommands } from '../../src/app/laytools';
import { registerUtil2MiscCommands } from '../../src/app/util2-misc';
import { line } from '../edit/make';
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

/** 도면층 A·B와 그 위 선 하나씩(고르기 0 = A, 1 = B). locked면 둘 다 잠근 채로 */
function setup(locked: boolean): { h: RealApp; picks: string[] } {
  const h = makeApp();
  registerCommands(h.app);
  registerDrawCommands(h.app);
  registerLayerToolCommands(h.app);
  registerUtil2MiscCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const base = h.doc.layers.get('0')!;
  const picks: string[] = [];
  for (const [i, name] of ['A', 'B'].entries()) {
    const layer: Layer = { ...structuredClone(base), name, handle: h.st.session.newHandle(), locked };
    h.st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: name, before: null, after: layer }] });
    const e = line(0, i * 10, 100, i * 10);
    e.handle = h.st.session.newHandle();
    e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
    e.layer = name;
    h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
    picks.push(e.handle);
  }
  return { h, picks };
}

type Step = string | { pick: number };

/** 명령을 띄우고 차례로 친다 — 글은 명령행, { pick }은 객체 요청에 그 선의 핸들로 답함 */
async function feed(h: RealApp, picks: string[], cmd: string, steps: Step[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) break;
    if (typeof s === 'string') h.app.submitInput(s);
    else {
      const req = (h.app as unknown as { request: { kind: string; resolve(r: unknown): void } | null }).request;
      expect(req?.kind).toBe('entity');
      req!.resolve({ handle: picks[s.pick]!, point: { x: 50, y: s.pick * 10, z: 0 } });
    }
    await settle();
  }
}

interface Case {
  name: string;
  cmd: string;
  steps: Step[];
  locked?: boolean;
  /** 명령이 바꿔야 하는 칸(고른 도면층 모두) */
  touched: string[];
}

const CASES: Case[] = [
  { name: 'LAYOFF 도면층 둘', cmd: 'LAYOFF', steps: [{ pick: 0 }, { pick: 1 }, ''], touched: ['layer:A', 'layer:B'] },
  { name: 'LAYFRZ 도면층 둘', cmd: 'LAYFRZ', steps: [{ pick: 0 }, { pick: 1 }, ''], touched: ['layer:A', 'layer:B'] },
  { name: 'LAYLCK 도면층 둘', cmd: 'LAYLCK', steps: [{ pick: 0 }, { pick: 1 }, ''], touched: ['layer:A', 'layer:B'] },
  { name: 'LAYULK 도면층 둘', cmd: 'LAYULK', steps: [{ pick: 0 }, { pick: 1 }, ''], locked: true, touched: ['layer:A', 'layer:B'] },
];

const GUARDS: Case[] = [
  { name: 'LAYOFF 도면층 하나', cmd: 'LAYOFF', steps: [{ pick: 0 }, ''], touched: ['layer:A'] },
  { name: 'LAYLCK 도면층 하나', cmd: 'LAYLCK', steps: [{ pick: 1 }, ''], touched: ['layer:B'] },
  { name: '-RENAME 도면층(LA)', cmd: '-RENAME', steps: ['LA', 'A', 'A2'], touched: ['layer:A', 'layer:A2'] },
];

async function check(c: Case): Promise<void> {
  const { h, picks } = setup(!!c.locked);
  const before = snap(h.doc);
  await feed(h, picks, c.cmd, c.steps);
  expect(h.app.pendingInput).toBeFalsy();
  const after = snap(h.doc);
  const changed = diff(before, after);
  await feed(h, picks, 'U', []);
  const undone = snap(h.doc);
  await feed(h, picks, 'REDO', []);
  const redone = snap(h.doc);
  const r = { changed, undo: diff(before, undone), redo: diff(after, redone), out: h.out().slice(-3) };
  console.log(`636 ${c.name}: ${JSON.stringify(r)}`);
  expect(changed).toEqual(expect.arrayContaining(c.touched));
  expect(r.undo).toEqual([]);
  expect(r.redo).toEqual([]);
}

describe('636차: 고르기마다 확정하는 도면층 도구 — U 한 번이 명령 전체를 되돌림', () => {
  it.each(CASES)('$name', check);
});

describe('636차: 같은 셈 — 고르기 하나·이미 묶음 번호인 명령', () => {
  it.each(GUARDS)('$name', check);
});
