// @vitest-environment jsdom
/**
 * 708차 — 리드가 고른 707차 다음 후보: 스타일·관리자 대화 상자 한 번(명령 하나)은 U 한 단계.
 * 707차 원칙(Autodesk 「UNDO (Command)」: 「Reverses the effect of commands.」 — 명령 하나 = 명령 취소 한 단계)을 치수 스타일 관리자 밖의
 * 대화 상자 명령에 셈: TABLESTYLE·MLSTYLE·STYLE·UCSMAN은 상자 안 단추마다 따로 확정해 U 한 번이 마지막 단추만 되돌렸다.
 * 가드: MLEADERSTYLE(이미 명령 묶음 하나)·대조(관리자를 두 번 열면 U 한 번은 뒤 관리자만).
 * 진짜 App(makeApp), 화면·명령행·엔진·글꼴은 가짜. 시계는 읽지 않는다(vi.waitFor).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, TextStyle, UcsRecord } from '../../src/core/model';
import { tableKey } from '../../src/core/model';
import { registerAnnot2Leader } from '../../src/app/annot2-leader';
import { registerDrawCommands } from '../../src/app/draw';
import { registerMLineCommands } from '../../src/app/mlinecmds';
import { registerTableEditCommands } from '../../src/app/tablecmds';
import { registerTableCommands } from '../../src/app/tables';
import { registerUcsCommands } from '../../src/app/ucs';
import { addMLineStyleOps } from '../../src/edit/mline/ops';
import { newMLineStyle } from '../../src/edit/mline/style';
import { saveTableStyleOps } from '../../src/edit/table/ops';
import { defaultTableStyle } from '../../src/edit/table/style';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(async () => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  await settle();
});

/** 조건을 마감(3초) 안에서 기다림 — 시험 파일은 시계를 읽지 않음(vi.waitFor) */
async function until(cond: () => boolean, what: string): Promise<void> {
  await vi.waitFor(() => expect(cond(), what).toBe(true), { timeout: 3000, interval: 5 });
}

/** 명령 하나를 돌리고 끝날 때까지(U·REDO) */
async function cmd(h: RealApp, name: string): Promise<void> {
  void h.app.run(name);
  await until(() => !h.app.busyCommand, `${name} 끝남`);
  await settle();
}

/** 키 차례를 고정한 값(634·637·707차 셈 틀 그대로) */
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

/** 도면 칸 → 값 글(707차 셈 틀 그대로 — $HANDSEED 뺌) */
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
  // jsdom에는 캔버스 그리기가 없다(미리보기는 그리지 않고 넘어간다)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const h = makeApp();
  registerDrawCommands(h.app);
  registerTableEditCommands(h.app);
  registerMLineCommands(h.app);
  registerTableCommands(h.app);
  registerUcsCommands(h.app);
  registerAnnot2Leader(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return h;
}

/** 이름이 꼭 같은 상자 */
const dialogIs = (label: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => d.getAttribute('aria-label') === label);
/** 보이는 글이 꼭 같은 단추를 누름(머리 줄 ✕는 글이 없어 걸리지 않음) */
function press(root: ParentNode | undefined, label: string): void {
  const b = [...(root?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find((x) => x.textContent === label);
  expect(b, `단추 ${label}`).toBeTruthy();
  b!.click();
}
/** 상자 안 목록(select)에서 그 값을 고름 */
function pick(root: ParentNode | undefined, value: string): void {
  const list = root?.querySelector<HTMLSelectElement>('select[aria-label="스타일"]');
  expect(list, '스타일 목록').toBeTruthy();
  list!.value = value;
  list!.dispatchEvent(new Event('change'));
}

const nh = (h: RealApp) => () => h.st.session.newHandle();
const P = (x: number, y: number, z = 0) => ({ x, y, z });
const objectNamed = (doc: CadDocument, type: string, name: string) => [...doc.objects.values()].some((o) => o.type === type && tableKey(String((o as { name?: string }).name ?? '')) === tableKey(name));

/** 표 스타일 둘(B708·C708) */
function tableStyles(h: RealApp): Record<string, string> {
  const b = saveTableStyleOps(h.doc, nh(h), defaultTableStyle(true, 'B708'));
  h.st.session.commit({ label: 'TEST', ops: b.ops });
  const c = saveTableStyleOps(h.doc, nh(h), defaultTableStyle(true, 'C708'));
  h.st.session.commit({ label: 'TEST', ops: c.ops });
  return { b: b.handle, c: c.handle };
}

/** TABLESTYLE 한 번: 단계마다 B708 현재로 설정 또는 C708 삭제 → 닫기 */
async function tableStyleOnce(h: RealApp, v: Record<string, string>, steps: readonly ('current' | 'delete')[]): Promise<void> {
  void h.app.run('TABLESTYLE');
  await until(() => !!dialogIs('테이블 스타일'), 'TABLESTYLE 상자');
  for (const s of steps) {
    pick(dialogIs('테이블 스타일'), s === 'current' ? v.b! : v.c!);
    press(dialogIs('테이블 스타일'), s === 'current' ? '현재로 설정' : '삭제');
    await settle();
  }
  press(dialogIs('테이블 스타일'), '닫기');
  await until(() => !h.app.busyCommand, 'TABLESTYLE 끝남');
  await settle();
}

/** 문자 스타일 줄(role=option)을 누름 — 줄 글은 이름을 방향 고립 글자로 감싼다(ft) */
async function styleRow(name: string): Promise<void> {
  const row = [...(dialogIs('문자 스타일')?.querySelectorAll<HTMLElement>('[role=option]') ?? [])].find((r) => (r.textContent ?? '').includes(name));
  expect(row, `줄 ${name}`).toBeTruthy();
  row!.click();
  await settle();
}

/** UCS 관리자 줄(첫 칸 이름)을 누름 */
async function ucsRow(name: string): Promise<void> {
  const row = [...(dialogIs('UCS 관리자')?.querySelectorAll<HTMLElement>('tbody tr') ?? [])].find((r) => r.querySelector('td')?.textContent === name);
  expect(row, `줄 ${name}`).toBeTruthy();
  row!.click();
  await settle();
}

interface Case {
  name: string;
  /** 준비(셈 앞에 확정) — 뒤 단추가 쓸 값을 돌려준다 */
  prep: (h: RealApp) => Record<string, string>;
  /** 대화 상자 명령 한 번(열기 → 단추들 → 닫기) */
  run: (h: RealApp, v: Record<string, string>) => Promise<void>;
  /** 단추가 모두 확정됐는지(그 길을 지났는지) */
  done: (h: RealApp, changed: string[]) => boolean;
}

const MANAGERS: Case[] = [
  {
    name: 'TABLESTYLE 한 번 — B708 현재로 설정 → C708 삭제 → 닫기',
    prep: tableStyles,
    run: (h, v) => tableStyleOnce(h, v, ['current', 'delete']),
    done: (h) => h.doc.header.get('$CTABLESTYLE') === 'B708' && !objectNamed(h.doc, 'TABLESTYLE', 'C708'),
  },
  {
    name: 'MLSTYLE 한 번 — B708 현재로 설정 → C708 삭제 → 닫기',
    prep: (h) => {
      const b = addMLineStyleOps(h.doc, nh(h), newMLineStyle('B708'));
      h.st.session.commit({ label: 'TEST', ops: b.ops });
      const c = addMLineStyleOps(h.doc, nh(h), newMLineStyle('C708'));
      h.st.session.commit({ label: 'TEST', ops: c.ops });
      return { b: b.style.handle, c: c.style.handle };
    },
    run: async (h, v) => {
      void h.app.run('MLSTYLE');
      await until(() => !!dialogIs('여러 줄 스타일'), 'MLSTYLE 상자');
      pick(dialogIs('여러 줄 스타일'), v.b!);
      press(dialogIs('여러 줄 스타일'), '현재로 설정');
      await settle();
      pick(dialogIs('여러 줄 스타일'), v.c!);
      press(dialogIs('여러 줄 스타일'), '삭제');
      await settle();
      press(dialogIs('여러 줄 스타일'), '닫기');
    },
    done: (h) => tableKey(String(h.doc.header.get('$CMLSTYLE') ?? '')) === 'B708' && !objectNamed(h.doc, 'MLINESTYLE', 'C708'),
  },
  {
    name: 'STYLE 한 번 — B708 줄 → 현재로 설정 → C708 줄 → 삭제(예) → 닫기',
    prep: (h) => {
      for (const name of ['B708', 'C708']) {
        const s = { ...structuredClone(h.doc.textStyles.get('STANDARD')!), name, handle: h.st.session.newHandle() } as TextStyle;
        h.st.session.commit({ label: 'TEST', ops: [{ kind: 'textStyle', key: tableKey(name), before: null, after: s }] });
      }
      return {};
    },
    run: async (h) => {
      void h.app.run('STYLE');
      await until(() => !!dialogIs('문자 스타일'), 'STYLE 상자');
      await styleRow('B708');
      press(dialogIs('문자 스타일'), '현재로 설정');
      await settle();
      await styleRow('C708');
      press(dialogIs('문자 스타일'), '삭제');
      await until(() => !!dialogIs('문자 스타일 - 삭제'), '삭제 물음');
      press(dialogIs('문자 스타일 - 삭제'), '예');
      await settle();
      press(dialogIs('문자 스타일'), '닫기');
    },
    done: (h) => tableKey(String(h.doc.header.get('$TEXTSTYLE') ?? '')) === 'B708' && !h.doc.textStyles.has(tableKey('C708')),
  },
  {
    name: 'UCSMAN 한 번 — A708 줄 → 현재로 설정 → B708 줄 → 삭제(상자 닫힘)',
    prep: (h) => {
      for (const [name, o] of [
        ['A708', P(10, 0)],
        ['B708', P(0, 10)],
      ] as const) {
        const rec = { name, handle: h.st.session.newHandle(), flags: 0, origin: o, xAxis: P(1, 0), yAxis: P(0, 1) } as UcsRecord;
        h.st.session.commit({ label: 'TEST', ops: [{ kind: 'ucs', key: tableKey(name), before: null, after: rec }] });
      }
      return {};
    },
    run: async (h) => {
      void h.app.run('UCSMAN');
      await until(() => !!dialogIs('UCS 관리자'), 'UCSMAN 상자');
      await ucsRow('A708');
      press(dialogIs('UCS 관리자'), '현재로 설정');
      await settle();
      await ucsRow('B708');
      press(dialogIs('UCS 관리자'), '삭제');
      await settle();
    },
    done: (h, changed) => !h.doc.ucs.has(tableKey('B708')) && changed.some((k) => !k.startsWith('ucs:')),
  },
];

const GUARDS: Case[] = [
  {
    name: 'MLEADERSTYLE 한 번 — 새로 만들기(계속·확인) → 현재로 설정 → 닫기(이미 묶음 하나 — 가드)',
    prep: () => ({}),
    run: async (h) => {
      void h.app.run('MLEADERSTYLE');
      await until(() => !!dialogIs('다중 지시선 스타일 관리자'), 'MLEADERSTYLE 상자');
      press(dialogIs('다중 지시선 스타일 관리자'), '새로 만들기...');
      await until(() => !!dialogIs('새 다중 지시선 스타일 작성'), '새 스타일 상자');
      press(dialogIs('새 다중 지시선 스타일 작성'), '계속');
      await until(() => !!dialogIs('다중 지시선 스타일 수정: Standard의 복사본'), '스타일 값 상자');
      press(dialogIs('다중 지시선 스타일 수정: Standard의 복사본'), '확인');
      await until(() => objectNamed(h.doc, 'MLEADERSTYLE', 'Standard의 복사본'), '새 스타일 확정');
      press(dialogIs('다중 지시선 스타일 관리자'), '현재로 설정');
      await settle();
      press(dialogIs('다중 지시선 스타일 관리자'), '닫기');
    },
    done: (h) => h.doc.header.get('$CMLEADERSTYLE') === 'Standard의 복사본' && objectNamed(h.doc, 'MLEADERSTYLE', 'Standard의 복사본'),
  },
];

async function check(c: Case): Promise<void> {
  const h = setup();
  const v = c.prep(h);
  const before = snap(h.doc);
  await c.run(h, v);
  await until(() => !h.app.busyCommand && !document.querySelector('.dialog'), `${c.name} 끝남`);
  await settle();
  const after = snap(h.doc);
  const changed = diff(before, after);
  const done = c.done(h, changed);
  await cmd(h, 'U');
  const undo = diff(before, snap(h.doc));
  await cmd(h, 'REDO');
  const redo = diff(after, snap(h.doc));
  expect({ done, changed: changed.length > 0, undo, redo }, `${c.name}: ${h.out().slice(-4).join(' | ')}`).toEqual({ done: true, changed: true, undo: [], redo: [] });
}

describe('708차: 스타일·관리자 대화 상자 한 번(명령 하나)은 U 한 단계(AutoCAD 「UNDO」 — 707차 원칙)', () => {
  it.each(MANAGERS)('$name', check);
});

describe('708차 가드: 이미 명령 묶음 하나인 관리자·관리자 두 번', () => {
  it.each(GUARDS)('$name', check);

  it('대조: TABLESTYLE을 두 번 열면(현재로 설정 / 삭제) U 한 번은 뒤 관리자만, 두 번이면 앞 관리자까지', async () => {
    const h = setup();
    const v = tableStyles(h);
    const before = snap(h.doc);
    await tableStyleOnce(h, v, ['current']);
    const mid = snap(h.doc);
    await tableStyleOnce(h, v, ['delete']);
    const after = snap(h.doc);
    await cmd(h, 'U');
    const one = diff(mid, snap(h.doc));
    await cmd(h, 'U');
    const two = diff(before, snap(h.doc));
    expect({ midChanged: diff(before, mid).length > 0, afterChanged: diff(mid, after).length > 0, one, two }).toEqual({ midChanged: true, afterChanged: true, one: [], two: [] });
  });
});
