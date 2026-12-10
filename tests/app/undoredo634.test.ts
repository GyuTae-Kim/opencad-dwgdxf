// @vitest-environment jsdom
/**
 * 634차: 진짜 명령 한 번 → 되돌리기(U) 한 번이 도면을 명령 전과 똑같이 되돌리는지, 다시 실행(REDO)이 명령 뒤와 똑같은지.
 * 견주는 칸: 표 여덟(도면층·선 종류·문자·치수 스타일·뷰·UCS·appId·블록 기록)·뷰포트·블록 정의(객체 핸들 차례 — 공간 블록의 객체 차례)·
 * 사전·객체·머리말($HANDSEED 뺌 — 핸들 쓰임은 늘어도 됨)·배치·표 머리·객체 색인(`entityIndex` 핸들 집합과 객체마다).
 * - 틀림(고침): -VIEW 삭제(D)에 이름 둘(「V1,V2」)을 치면 이름마다 따로 확정돼 U가 V2만 되돌리고 V1은 지운 채였다(viewcmds.ts `remove` — 이제 명령 묶음 번호).
 * - 결정 거리(셈만): -LAYER 한 명령 안 옵션 둘 — U가 뒤 옵션만 되돌린다(`undoLeft`).
 * - 같음(가드): 나머지 꼴 모두 U 뒤 명령 전과, REDO 뒤 명령 뒤와 같다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { registerDrawCommands } from '../../src/app/draw';
import { registerDashLayerCommand } from '../../src/app/layercmd';
import { registerDashTableCommands } from '../../src/app/dashcmds-tables';
import { registerDimCommands } from '../../src/app/dimcmds';
import { registerModifyCommands } from '../../src/app/modify';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { registerLayoutCommands } from '../../src/app/layoutcmds';
import { registerViewCommands } from '../../src/app/viewcmds';
import { registerUcsCommands } from '../../src/app/ucs';
import { registerMLineCommands } from '../../src/app/mlinecmds';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { registerEditCommands } from '../../src/app/editcmds';
import { registerLayerStateCommands } from '../../src/app/layerstate';
import { withAnnotativeFlag } from '../../src/edit/annoscale';
import { line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

function setup(): RealApp {
  const h = makeApp();
  registerDrawCommands(h.app);
  registerDashLayerCommand(h.app);
  registerDashTableCommands(h.app);
  registerDimCommands(h.app);
  registerModifyCommands(h.app);
  registerUtil2SelectCommands(h.app);
  registerLayoutCommands(h.app);
  registerViewCommands(h.app);
  registerUcsCommands(h.app);
  registerMLineCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return h;
}

/** 모형 공간에 객체를 넣고 미리 고른다 */
function put(h: RealApp, e: Entity): string {
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  h.st.selection.add(e.handle);
  return e.handle;
}

/** 명령을 띄우고 입력을 차례로 친다 — 명령이 먼저 끝나면 남은 입력은 치지 않는다 */
async function feed(h: RealApp, cmd: string, inputs: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const t of inputs) {
    if (!h.app.pendingInput) break;
    h.app.submitInput(t);
    await settle();
  }
}

/** 키 차례를 고정한 값(undefined 칸 뺌, Map·Set·바이트 배열 풂, 되돌아 가리키면 표시만) */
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

/** 도면 칸 → 값 글 */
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

/** 두 도면 칸에서 값이 다른 칸 이름 */
function diff(a: Map<string, string>, b: Map<string, string>): string[] {
  return [...new Set([...a.keys(), ...b.keys()])].filter((k) => a.get(k) !== b.get(k)).sort();
}

interface Case {
  name: string;
  cmd: string;
  inputs: string[];
  prep?: (h: RealApp) => Promise<void>;
  /** U 뒤 명령 전과 다른 칸(결정 거리로 둔 꼴만 — 그 밖은 늘 없음) */
  undoLeft?: string[];
}

const modelDims = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'DIMENSION');

const CASES: Case[] = [
  { name: '-LAYER 새로(N)', cmd: '-LAYER', inputs: ['N', 'L634', ''] },
  { name: '-LAYER 만들기(M)', cmd: '-LAYER', inputs: ['M', 'M634', ''] },
  { name: '-LAYER 이름바꾸기(R)', cmd: '-LAYER', inputs: ['R', 'R1', 'R2', ''], prep: (h) => feed(h, '-LAYER', ['N', 'R1', '']) },
  { name: '-STYLE 새 문자 스타일', cmd: '-STYLE', inputs: ['S634', '', '', '', '', '', '', '', ''] },
  { name: '-LINETYPE 로드(L)', cmd: '-LINETYPE', inputs: ['L', 'DASHED', '', ''] },
  { name: '-DIMSTYLE 저장(S)', cmd: '-DIMSTYLE', inputs: ['S', 'D634'] },
  { name: '-PURGE 모두(A)', cmd: '-PURGE', inputs: ['A', '*', 'N'], prep: (h) => feed(h, '-LAYER', ['N', 'P634', '']) },
  { name: 'DIMLINEAR', cmd: 'DIMLINEAR', inputs: ['0,0', '100,0', '50,20'] },
  {
    name: 'EXPLODE(치수)',
    cmd: 'EXPLODE',
    inputs: [''],
    prep: async (h) => {
      await feed(h, 'DIMLINEAR', ['0,0', '100,0', '50,20']);
      h.st.selection.clear();
      h.st.selection.add(modelDims(h)[0]!.handle);
    },
  },
  {
    name: 'PASTECLIP',
    cmd: 'PASTECLIP',
    inputs: ['200,0'],
    prep: async (h) => {
      put(h, line(0, 0, 10, 0));
      await feed(h, 'COPYCLIP', []);
      h.st.selection.clear();
    },
  },
  {
    name: 'GROUP(미리 고름)',
    cmd: 'GROUP',
    inputs: [''],
    prep: async (h) => {
      put(h, line(0, 0, 10, 0));
    },
  },
  { name: 'LAYOUT 신규(N)', cmd: 'LAYOUT', inputs: ['N', 'X634'] },
  { name: 'LAYOUT 이름바꾸기(R)', cmd: 'LAYOUT', inputs: ['R', 'Layout1', 'R634'] },
  { name: '-VIEW 저장(S)', cmd: '-VIEW', inputs: ['S', 'V634'] },
  { name: 'UCS 이름(NA) 저장(S)', cmd: 'UCS', inputs: ['NA', 'S', 'U634'], prep: (h) => feed(h, 'UCS', ['10,10', '']) },
  { name: 'MLINE', cmd: 'MLINE', inputs: ['0,0', '100,0', ''] },
];

const DOT = '_DOT';
/** 611차 꼴: 정의점 도면층 없는 도면에 화살촉 `_DOT` 치수 스타일(annotative면 주석)을 지금 스타일로 */
function dotStyle(h: RealApp, annotative: boolean): void {
  h.doc.layers.delete('DEFPOINTS');
  h.doc.dimStyles.set('DOT634', { name: 'Dot634', handle: 'FFF634', flags: 0, vars: { DIMASZ: 2.5, DIMTXT: 2.5, DIMSCALE: 1, DIMBLK: DOT }, xdata: annotative ? withAnnotativeFlag(undefined, true) : undefined });
  h.doc.header.set('$DIMSTYLE', 'Dot634');
}

const CASES2: Case[] = [
  // 결정 거리(634차 셈): -LAYER는 「한 옵션 = 명령 취소 한 단계」(layercmd.ts 주석)라 U가 뒤 옵션만 되돌리고 새로(N)로 만든 도면층이 남는다.
  // AutoCAD 도움말이 명령 안 옵션의 명령 취소 단위를 따로 적지 않아 고치지 않고 지금 꼴을 센다(바꾸면 이 기대도 함께)
  { name: '-LAYER 새로(N) 뒤 색(C) — 한 명령 두 옵션', cmd: '-LAYER', inputs: ['N', 'A634', 'C', '1', 'A634', ''], undoLeft: ['layer:A634'] },
  { name: '-LAYER 새로(N) 뒤 현재(S) — 한 명령 두 옵션', cmd: '-LAYER', inputs: ['N', 'B634', 'S', 'B634', ''], undoLeft: ['layer:B634'] },
  { name: '-LAYER 새로(N) 뒤 이름바꾸기(R) — 한 명령 두 옵션', cmd: '-LAYER', inputs: ['N', 'C634', 'R', 'C634', 'D634', ''], undoLeft: ['layer:C634'] },
  {
    name: '-VIEW 삭제(D) 이름 둘 — 한 옵션',
    cmd: '-VIEW',
    inputs: ['D', 'V1,V2'],
    prep: async (h) => {
      await feed(h, '-VIEW', ['S', 'V1']);
      await feed(h, '-VIEW', ['S', 'V2']);
    },
  },
  { name: 'DIMLINEAR(_DOT 스타일, 정의점 도면층 없음)', cmd: 'DIMLINEAR', inputs: ['0,0', '100,0', '50,20'], prep: async (h) => dotStyle(h, false) },
  { name: 'DIMLINEAR(주석 _DOT 스타일, 정의점 도면층 없음)', cmd: 'DIMLINEAR', inputs: ['0,0', '100,0', '50,20'], prep: async (h) => dotStyle(h, true) },
  {
    name: 'ERASE(가운데 객체)',
    cmd: 'ERASE',
    inputs: [''],
    prep: async (h) => {
      put(h, line(0, 0, 10, 0));
      const b = put(h, line(0, 5, 10, 5));
      put(h, line(0, 10, 10, 10));
      h.st.selection.clear();
      h.st.selection.add(b);
    },
  },
  {
    name: 'DRAWORDER 맨 앞(F)',
    cmd: 'DRAWORDER',
    inputs: ['F'],
    prep: async (h) => {
      const a = put(h, line(0, 0, 10, 0));
      put(h, line(0, 5, 10, 5));
      h.st.selection.clear();
      h.st.selection.add(a);
    },
  },
  {
    name: '-PURGE 모두(A) — 지운 치수의 화살촉 블록·치수 스타일',
    cmd: '-PURGE',
    inputs: ['A', '*', 'N'],
    prep: async (h) => {
      dotStyle(h, false);
      await feed(h, 'DIMLINEAR', ['0,0', '100,0', '50,20']);
      h.st.selection.clear();
      h.st.selection.add(modelDims(h)[0]!.handle);
      await feed(h, 'ERASE', ['']);
    },
  },
  {
    name: 'PASTECLIP(치수)',
    cmd: 'PASTECLIP',
    inputs: ['200,0'],
    prep: async (h) => {
      await feed(h, 'DIMLINEAR', ['0,0', '100,0', '50,20']);
      h.st.selection.clear();
      h.st.selection.add(modelDims(h)[0]!.handle);
      await feed(h, 'COPYCLIP', []);
      h.st.selection.clear();
    },
  },
  { name: '-LAYERSTATE 저장(S)', cmd: '-LAYERSTATE', inputs: ['S', 'LS634', '', '', ''] },
];

async function check(c: Case): Promise<void> {
  const h = setup();
  registerAnnoScaleCommands(h.app);
  registerEditCommands(h.app);
  registerLayerStateCommands(h.app);
  await c.prep?.(h);
  const before = snap(h.doc);
  await feed(h, c.cmd, c.inputs);
  const after = snap(h.doc);
  const changed = diff(before, after);
  await feed(h, 'U', []);
  const undone = snap(h.doc);
  await feed(h, 'REDO', []);
  const redone = snap(h.doc);
  const r = { changed: changed.length, undo: diff(before, undone), redo: diff(after, redone), out: h.out().slice(-3) };
  console.log(`634 ${c.name}: ${JSON.stringify(r)}`);
  expect(changed.length).toBeGreaterThan(0);
  expect(r.undo).toEqual(c.undoLeft ?? []);
  expect(r.redo).toEqual([]);
}

describe('634차: 명령 → U → REDO가 도면을 명령 전·뒤와 같게', () => {
  it.each(CASES)('$name', check);
});

describe('634차: 같은 셈 — 정의를 만들거나 지우는 길·한 명령 여러 단계', () => {
  it.each(CASES2)('$name', check);
});
