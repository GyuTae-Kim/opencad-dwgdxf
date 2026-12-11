// @vitest-environment jsdom
/**
 * 707차 — 리드가 고른 706차 다음 후보 둘.
 * ① 치수 스타일 관리자 한 번(DIMSTYLE 명령 하나)에서 「수정」과 「재지정」을 하면 단추마다 따로 확정해 U 한 번이 마지막 단추만 되돌렸다.
 *    Autodesk 「UNDO (Command)」: 「Reverses the effect of commands.」, Layer 「Controls whether the layer dialog operations are combined as a single
 *    undo operation.」, 「U (Command)」: 「Reverses the most recent operation.」 → 관리자 한 번 전체가 U 한 단계(명령 묶음 번호 하나).
 *    대조: 관리자를 두 번 열면 U 한 번은 뒤 관리자만, 두 번이면 앞 관리자까지.
 * ② 637차 ①의 남은 명령 — -OBJECTSCALE(주석 객체 둘)·-INSERT(속성 값 물음)·TABLE(셀 둘 편집)·MLEADER(제자리 편집기):
 *    명령 → U 한 번이면 도면 칸이 모두 앞으로, REDO면 모두 뒤로(637차 셈 틀 — 가드).
 * 진짜 App(makeApp), 화면·명령행·엔진·글꼴은 가짜. 시계는 읽지 않는다(vi.waitFor).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AttribEntity, CadDocument, DimensionEntity, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { envFor } from '../../src/app/annoscale-core';
import { registerAnnotateCommands } from '../../src/app/annotate';
import { registerDashInsertCommands } from '../../src/app/dashcmds-insert';
import { registerDimStyleCommands } from '../../src/app/dimstyle';
import { registerDrawCommands } from '../../src/app/draw';
import { registerTableEditCommands } from '../../src/app/tablecmds';
import { registerTextCommands } from '../../src/app/textedit/commands';
import { activeEditor } from '../../src/app/textedit/editor';
import { makeAnnotative } from '../../src/edit/annoscale';
import type { EditOp } from '../../src/edit/session';
import { text } from '../annoscale/helpers';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(async () => {
  activeEditor()?.cancel();
  document.body.replaceChildren();
  vi.restoreAllMocks();
  await settle();
});

/** 조건을 마감(3초) 안에서 기다림 — 시험 파일은 시계를 읽지 않음(vi.waitFor) */
async function until(cond: () => boolean, what: string): Promise<void> {
  await vi.waitFor(() => expect(cond(), what).toBe(true), { timeout: 3000, interval: 5 });
}

/** 모형 공간에 객체를 넣는다(고르지 않음) */
function put(h: RealApp, e: Entity): string {
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  return e.handle;
}

/** 명령 하나를 돌리고 끝날 때까지(U·REDO) */
async function cmd(h: RealApp, name: string): Promise<void> {
  void h.app.run(name);
  await until(() => !h.app.busyCommand, `${name} 끝남`);
  await settle();
}

// ---------------------------------------------------------------------------
// ① 치수 스타일 관리자 한 번 — U 한 단계
// ---------------------------------------------------------------------------

function setupDim(): RealApp {
  // jsdom에는 캔버스 그리기가 없다(미리보기는 그리지 않고 넘어간다)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const h = makeApp();
  registerDrawCommands(h.app);
  registerDimStyleCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return h;
}

const P = (x: number, y: number, z = 0) => ({ x, y, z });

/** 블록 없는 회전 치수(706차 꼴) */
const dim = (style: string): DimensionEntity =>
  ({
    ...entityDefaults(),
    type: 'DIMENSION',
    handle: '',
    block: '',
    dimStyle: style,
    dimType: 0,
    defPoint: P(0, 10),
    textMid: P(5, 12),
    defPoint2: P(0, 0),
    defPoint3: P(10, 0),
    defPoint4: P(0, 0),
    defPoint5: P(0, 0),
    text: '',
    measurement: 10,
    rotation: 0,
    obliqueAngle: 0,
    textRotation: 0,
    horizontalDirection: 0,
    attachment: 5,
    leaderLength: 0,
    lineSpacingStyle: 1,
    lineSpacingFactor: 1,
  }) as DimensionEntity;

const dialogOf = (label: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => d.getAttribute('aria-label')?.startsWith(label));
const press = (root: ParentNode | undefined, label: string) => [...(root?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find((b) => b.textContent === label)?.click();

/** [관리자 단추, 그 단추가 여는 상자 이름 앞부분, 1차 단위 정밀도] */
type Step707 = readonly [string, string, string];
const MODIFY: Step707 = ['수정...', '치수 스타일 수정: ', '1'];
const OVERRIDE: Step707 = ['재지정...', '현재 스타일 재지정: ', '3'];

/** 관리자 안에서 단추로 연 스타일 상자의 1차 단위 정밀도를 바꾸고 확인 */
async function precisionBy([button, prefix, value]: Step707): Promise<void> {
  press(dialogOf('치수 스타일 관리자'), button);
  await settle();
  const dlg = dialogOf(prefix);
  expect(dlg, `${prefix} 상자`).toBeTruthy();
  [...(dlg?.querySelectorAll<HTMLButtonElement>('[role=tab]') ?? [])].find((b) => b.textContent === '1차 단위')?.click();
  const f = dlg?.querySelector<HTMLInputElement>('input[aria-label="정밀도(소수 자릿수)"]');
  expect(f, '정밀도 칸').toBeTruthy();
  f!.value = value;
  f!.dispatchEvent(new Event('change'));
  press(dlg?.querySelector('footer') ?? undefined, '확인');
  await settle();
}

/** DIMSTYLE 한 번: 단추 차례대로 → 관리자 닫기 */
async function manager(h: RealApp, steps: readonly Step707[]): Promise<void> {
  void h.app.run('DIMSTYLE');
  await settle();
  for (const s of steps) await precisionBy(s);
  press(dialogOf('치수 스타일 관리자')?.querySelector('footer') ?? undefined, '닫기');
  await until(() => !h.app.busyCommand, 'DIMSTYLE 끝남');
  await settle();
}

/** 지금 스타일·머리말 정밀도·치수 블록 */
function looker(h: RealApp) {
  const cur = String(h.doc.header.get('$DIMSTYLE') ?? 'Standard');
  const d = put(h, dim(cur));
  const key = tableKey(cur);
  return () => ({ style: JSON.stringify(h.doc.dimStyles.get(key)), dec: h.doc.header.get('$DIMDEC'), block: (h.doc.entityIndex.get(d) as DimensionEntity).block });
}

describe('707차 ①: 치수 스타일 관리자 한 번(DIMSTYLE 명령 하나)은 U 한 단계(AutoCAD 「UNDO」·「U」)', () => {
  it('관리자 한 번에 「수정」·「재지정」 — U 한 번이 스타일·머리말·치수를 모두 앞으로, REDO는 모두 뒤로', async () => {
    const h = setupDim();
    const look = looker(h);
    const before = look();
    await manager(h, [MODIFY, OVERRIDE]);
    const after = look();
    await cmd(h, 'U');
    const undone = look();
    await cmd(h, 'REDO');
    const redone = look();
    expect({
      styleChanged: after.style !== before.style,
      decChanged: after.dec !== before.dec,
      regen: after.block !== before.block,
      undoStyle: undone.style === before.style,
      undoDec: undone.dec === before.dec,
      undoDim: undone.block === before.block,
      redoStyle: redone.style === after.style,
      redoDec: redone.dec === after.dec,
      redoDim: redone.block === after.block,
    }).toEqual({ styleChanged: true, decChanged: true, regen: true, undoStyle: true, undoDec: true, undoDim: true, redoStyle: true, redoDec: true, redoDim: true });
  });

  it('대조: 관리자를 두 번 열면(DIMSTYLE 둘) U 한 번은 뒤 관리자(재지정)만, 두 번이면 앞 관리자(수정)까지', async () => {
    const h = setupDim();
    const look = looker(h);
    const before = look();
    await manager(h, [MODIFY]);
    const mid = look();
    await manager(h, [OVERRIDE]);
    const after = look();
    await cmd(h, 'U');
    const one = look();
    await cmd(h, 'U');
    const two = look();
    expect({
      midChanged: mid.style !== before.style,
      afterChanged: after.dec !== mid.dec,
      oneIsMid: one.style === mid.style && one.dec === mid.dec && one.block === mid.block,
      twoIsBefore: two.style === before.style && two.dec === before.dec && two.block === before.block,
    }).toEqual({ midChanged: true, afterChanged: true, oneIsMid: true, twoIsBefore: true });
  });
});

// ---------------------------------------------------------------------------
// ② 637차 ①의 남은 명령 — 명령 → U → REDO(637차 셈 틀)
// ---------------------------------------------------------------------------

/** 키 차례를 고정한 값(634·637차 셈 틀 그대로) */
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

/** 도면 칸 → 값 글(634·637차 셈 틀 그대로 — $HANDSEED 뺌) */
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

function setupCmd(): RealApp {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const h = makeApp();
  // 시험의 가짜 글꼴로는 배치하지 못한다: 줄 수만 대략(208차 표 첫 셀 편집기 꼴)
  h.app.text.layoutMText = ((p: { height: number; text: string }) => {
    const lines = p.text.split('\\P').length;
    return { glyphs: [], lines: [], minX: 0, minY: -p.height - (lines - 1) * p.height * (5 / 3), maxX: p.text.length * p.height, maxY: 0 };
  }) as never;
  registerDrawCommands(h.app);
  registerDashInsertCommands(h.app);
  registerTableEditCommands(h.app);
  registerTextCommands(h.app);
  registerAnnotateCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return h;
}

/** 글은 명령행, { sel }은 고르기 요청에 그 핸들 목록으로 답함 */
type Step = string | { sel: string[] };

async function feed(h: RealApp, name: string, steps: Step[]): Promise<void> {
  void h.app.run(name);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) break;
    if (typeof s === 'string') h.app.submitInput(s);
    else {
      const req = (h.app as unknown as { request: { kind: string; resolve(r: unknown): void } | null }).request;
      expect(req?.kind).toBe('select');
      req!.resolve({ handles: s.sel });
    }
    await settle();
  }
}

const box = () => document.querySelector('.te-box') as HTMLElement | null;

/** 열린 제자리 편집기의 글을 바꾸고 입력 이벤트(table2 fixture28 꼴) */
function typeInto(t: string): void {
  const b = box()!;
  const span = b.querySelector('.te-r');
  if (span) span.firstChild!.nodeValue = t;
  else b.firstElementChild!.replaceChildren(document.createTextNode(t));
  b.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

const key = (k: string, opt: KeyboardEventInit = {}) => box()!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...opt }));
const dlg = () => document.querySelector('.dialog') as HTMLElement | null;
const field = <T extends HTMLElement = HTMLInputElement>(aria: string) => dlg()!.querySelector(`[aria-label="${aria}"]`) as T;
const modelOf = (doc: CadDocument, type: string) => doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === type);

interface Case {
  name: string;
  /** 준비 — 뒤 입력이 쓸 핸들을 돌려준다 */
  prep: (h: RealApp) => string[];
  run: (h: RealApp, picks: string[]) => Promise<void>;
  /** 명령이 끝까지 간 표시(그 길을 지났는지) */
  done: (h: RealApp) => boolean;
}

const CASES: Case[] = [
  {
    name: '-OBJECTSCALE 추가(A) 1:2 — 주석 문자 둘',
    prep: (h) => {
      const mk = (x: number): string => {
        const hd = put(h, text(x, 0, 2.5));
        const cur = h.doc.entityIndex.get(hd)!;
        const r = makeAnnotative(envFor(h.st), cur, '1:1');
        const ops: EditOp[] = [...r.ops];
        if (r.entity !== cur) ops.push({ kind: 'modify', block: MODEL_SPACE, before: cur, after: r.entity });
        h.st.session.commit({ label: 'TEST', ops });
        return hd;
      };
      const picks = [mk(0), mk(20)];
      // 확정 고리(installAnnoHooks)는 차림 뒤에 — lockanno644 꼴
      registerAnnoScaleCommands(h.app);
      return picks;
    },
    run: (h, picks) => feed(h, '-OBJECTSCALE', [{ sel: picks }, 'A', '1:2', '']),
    done: (h) => h.out().some((l) => l.includes('2개의 객체를 업데이트했습니다.')),
  },
  {
    name: '-INSERT 속성 값 물음(ATTREQ) — 블록 B1',
    prep: (h) => {
      const s = h.st.session;
      const ln = { ...entityDefaults(), type: 'LINE', handle: s.newHandle(), start: P(0, 0), end: P(5, 0) } as Entity;
      const att: AttribEntity = {
        ...entityDefaults(),
        type: 'ATTDEF',
        handle: s.newHandle(),
        insert: P(1, 2),
        height: 1,
        text: 'v',
        rotation: 0,
        widthFactor: 1,
        oblique: 0,
        style: 'Standard',
        generation: 0,
        halign: 0,
        valign: 0,
        tag: 'N',
        prompt: 'N?',
        attFlags: 0,
      };
      h.doc.blocks.set('B1', { name: 'B1', handle: s.newHandle(), recordHandle: s.newHandle(), basePoint: P(0, 0), flags: 2, entities: [ln, att as Entity] });
      return [];
    },
    run: (h) => feed(h, '-INSERT', ['B1', '10,20', '', '', '', 'V707']),
    done: (h) => (modelOf(h.doc, 'INSERT') as InsertEntity[]).some((e) => e.attribs.some((a) => a.text === 'V707')),
  },
  {
    name: 'TABLE 삽입점 → 첫 셀 글 → Tab → 다음 셀 글 → Ctrl+Enter',
    prep: () => [],
    run: async (h) => {
      void h.app.run('TABLE');
      await until(() => !!dlg()?.querySelector('[aria-label="삽입 동작"]'), 'TABLE 대화 상자');
      field('열').value = '2';
      field('데이터 행').value = '1';
      field<HTMLSelectElement>('삽입 동작').value = 'point';
      (dlg()!.querySelector('footer .btn.primary') as HTMLButtonElement).click();
      await settle();
      h.app.submitInput('10,20');
      await until(() => box()?.getAttribute('aria-label') === '테이블 셀 편집 — A1', '첫 셀 편집기');
      typeInto('T707');
      key('Tab');
      await until(() => !!box() && box()!.getAttribute('aria-label') !== '테이블 셀 편집 — A1', '다음 셀 편집기');
      typeInto('H707');
      key('Enter', { ctrlKey: true });
      await settle();
    },
    done: (h) => modelOf(h.doc, 'ACAD_TABLE').some((e) => j(e).includes('T707') && j(e).includes('H707')),
  },
  {
    name: 'MLEADER 화살촉 → 연결선 → 제자리 편집기 글 → Ctrl+Enter',
    prep: () => [],
    run: async (h) => {
      await feed(h, 'MLEADER', ['10,20', '30,25']);
      await until(() => !!box(), 'MLEADER 편집기');
      typeInto('N707');
      key('Enter', { ctrlKey: true });
      await settle();
    },
    done: (h) => modelOf(h.doc, 'MULTILEADER').some((e) => j(e).includes('N707')),
  },
];

async function check(c: Case): Promise<void> {
  const h = setupCmd();
  const picks = c.prep(h);
  const before = snap(h.doc);
  await c.run(h, picks);
  await until(() => !h.app.busyCommand, `${c.name} 끝남`);
  await settle();
  const done = c.done(h);
  const after = snap(h.doc);
  const changed = diff(before, after);
  await cmd(h, 'U');
  const undo = diff(before, snap(h.doc));
  await cmd(h, 'REDO');
  const redo = diff(after, snap(h.doc));
  expect({ done, changed: changed.length > 0, undo, redo }, `${c.name}: ${h.out().slice(-4).join(' | ')}`).toEqual({ done: true, changed: true, undo: [], redo: [] });
}

describe('707차 ②: 637차 ①의 남은 명령 — U 한 번이 명령 전체를 되돌리고 REDO가 모두 다시(AutoCAD 「U」 — 가드)', () => {
  it.each(CASES)('$name', check);
});
