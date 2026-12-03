// @vitest-environment jsdom
/**
 * 420차: 단축키 도움말과 실제 동작 일치 감사(NC 295·SKP 310·STEP 308차와 같은 주제). 표는 docs/CHANGELOG.md 420차 절.
 * 키 글이 적힌 곳(도움말 창 F1 조작 표·응용프로그램 메뉴 kbd·빠른 막대·제목 막대·상태 막대 풍선 글·리본 풍선 글·오른쪽 클릭 메뉴 kbd·대화 상자 풍선 글·kbd)마다
 * 그 키를 실제 앱(진짜 startEditor — keyrepeat384 꼴)에 보내 적힌 일이 일어나는지, 거꾸로 앱이 받는 키(app.ts onKey·keys.ts 표·util2 Ctrl+Shift+A·도면 탭 Delete — 소스 글)가
 * 도움말 창에 다 있는지 본다. 어긴 것은 목록 전체를 메시지로 낸다.
 * 가) 적혔는데 하지 않거나 다른 일을 하는 키: 표준 구성 대화 상자 풍선 글 「표준 파일 추가(F3)」·「표준 파일 제거(Del)」 — 그 상자에 F3·Delete를 받는 곳이 없다
 *     (앱 키 처리는 상자 안 키를 넘기고, F3은 브라우저 찾기가 뜬다 — 420차가 풍선 글에서 키를 뺌).
 * 나) 일을 하는데 도움말 창에 없는 키: F7·F9, Ctrl+G·B·L·F·U·H·I·K·0·8·J·M·\·Shift+Z·Shift+A·2, Delete·Backspace(고른 객체 지우기)·도면 탭 Delete(그 도면 닫기)
 *     — 420차가 표에 더함(키 동작은 그대로).
 * 다) 맥: 앱 키는 ⌘·Ctrl 둘 다 받아 표의 「Ctrl」이 맞다(맥 ⌘로도 같은 일 — 아래 시험이 둘 다 보냄). 글 편집기는 맥에서 ⌘만 받는데 기호 메뉴의
 *     「줄 바꿈하지 않는 공백 Ctrl+Shift+Space」만 맥에서도 Ctrl이었다(420차가 맥은 ⌘로).
 * 라) 자판 배치: 독일어 QWERTZ(Z·Y 자리 바뀜)·프랑스어 AZERTY(A·Q, Z·W 자리 바뀜, 숫자 줄 기호)·한글 두벌식에서도 표의 글자 키가 같은 일(377차 shortcutKey — 통과 확인).
 * 마) 같은 키를 다른 이름으로: 대화 상자 메뉴 kbd 「Del」 ↔ 오른쪽 클릭 메뉴 kbd 「Delete」(420차가 「Delete」로).
 * 진짜 시작 길·가짜 화면·글꼴·엔진(견본 DXF를 읽고 장면은 짓지 않음). 키가 부르는 일(명령·켜고 끄기·도면 돌기·닫기)은 가짜로 받아 적기만 한다(도면·설정은 그대로).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { idleMenu } from '../../src/app/ctxmenu';
import { DocState } from '../../src/app/docstate';
import type { ContextMenuItem } from '../../src/app/hooks';
import { pickstyle, setPickstyle } from '../../src/app/util2-select';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 최대화한 뷰포트 흉내(Ctrl+R — 「최대화한 뷰포트에서 다음 뷰포트로」의 조건) */
const vp = vi.hoisted(() => ({ max: false }));
vi.mock('../../src/app/viewtools-vpmax', async (orig) => {
  const m = await orig<typeof import('../../src/app/viewtools-vpmax')>();
  return { ...m, maximized: (st: Parameters<typeof m.maximized>[0]) => (vp.max && st ? { kind: 'tiles' as const, layout: '', vp: '' } : m.maximized(st)) };
});
vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
      return noop;
    }
  },
}));
vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0 }) };
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    async save(): Promise<never> {
      throw new Error('save');
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: SampleEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn() }));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

let frameSeq = 0;
const frames = new Map<number, FrameRequestCallback>();
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.size; i++) {
    const list = [...frames.values()];
    frames.clear();
    for (const f of list) f(0);
  }
}
async function quiet(): Promise<void> {
  await settle();
  flushFrames();
  await settle();
}

const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

let app: App;
const historyLines = () => app.cmd.historyText().split('\n');
const firstHandle = () => [...app.active!.doc.entityIndex.keys()][0]!;
function blurAll(): void {
  (document.activeElement as HTMLElement | null)?.blur?.();
}

// ---------------------------------------------------------------------------
// 키 글 → KeyboardEvent
// ---------------------------------------------------------------------------

/** 표에 적힌 키 하나(꾸밈 키+…+키). 이 꼴이 아니면 마우스·손가락 줄(휠·클릭·끌기) */
const KEY = /^(?:(?:Ctrl|Shift|Alt)\+)*(?:F\d{1,2}|[A-Z0-9]|\\|Esc|Enter|Space|Delete|Backspace|Tab|PgUp|PgDn)$/;
const MOD_ORDER = ['Ctrl', 'Shift', 'Alt'];
/** 꾸밈 키 차례를 맞춘 이름(Shift+Ctrl+L → Ctrl+Shift+L) */
function norm(token: string): string {
  const parts = token === '\\' ? ['\\'] : token.endsWith('+\\') ? [...token.slice(0, -2).split('+'), '\\'] : token.split('+');
  const base = parts.pop()!;
  return [...parts.sort((a, b) => MOD_ORDER.indexOf(a) - MOD_ORDER.indexOf(b)), base].join('+');
}

/**
 * 키 칸 → 자리마다 같은 일을 하는 키들. 「F3(Ctrl+F)」는 한 자리에 둘, 「Ctrl+PgUp/PgDn」은 Ctrl+PgUp·Ctrl+PgDn. 키가 아닌 조각이 있으면 null(마우스 줄)
 */
function expandCell(cell: string): string[][] | null {
  const out: string[][] = [];
  for (const raw of cell.split(' · ')) {
    const alias = /^(.+?)\((.+)\)$/.exec(raw);
    const heads = alias ? [alias[1]!, alias[2]!] : [raw];
    const keys: string[] = [];
    for (const h of heads) {
      const [first, ...rest] = h.split('/');
      const prefix = /^((?:(?:Ctrl|Shift|Alt)\+)*)/.exec(first!)![1]!;
      keys.push(first!, ...rest.map((r) => (KEY.test(r) && /\+/.test(r) ? r : prefix + r)));
    }
    if (!keys.every((k) => KEY.test(k))) return null;
    out.push(keys.map(norm));
  }
  return out;
}

type Layout = 'us' | 'de' | 'fr' | 'ko';
/** 두벌식 자모(물리 키 KeyA~KeyZ) */
const JAMO: Record<string, string> = { A: 'ㅁ', B: 'ㅠ', C: 'ㅊ', D: 'ㅇ', E: 'ㄷ', F: 'ㄹ', G: 'ㅎ', H: 'ㅗ', I: 'ㅑ', J: 'ㅓ', K: 'ㅏ', L: 'ㅣ', M: 'ㅡ', N: 'ㅜ', O: 'ㅐ', P: 'ㅔ', Q: 'ㅂ', R: 'ㄱ', S: 'ㄴ', T: 'ㅅ', U: 'ㅕ', V: 'ㅍ', W: 'ㅈ', X: 'ㅌ', Y: 'ㅛ', Z: 'ㅋ' };
/** AZERTY 숫자 줄(Shift 없이 적힌 글자) */
const AZERTY_DIGITS = ['à', '&', 'é', '"', "'", '(', '-', 'è', '_', 'ç'];
const NAMED: Record<string, [string, string]> = {
  Esc: ['Escape', 'Escape'],
  Enter: ['Enter', 'Enter'],
  Space: [' ', 'Space'],
  Delete: ['Delete', 'Delete'],
  Backspace: ['Backspace', 'Backspace'],
  Tab: ['Tab', 'Tab'],
  PgUp: ['PageUp', 'PageUp'],
  PgDn: ['PageDown', 'PageDown'],
  '\\': ['\\', 'Backslash'],
};
/** 글자 키가 그 자판에서 놓인 물리 자리(QWERTZ Y·Z, AZERTY A·Q·Z·W·M) */
function letterCode(l: string, lay: Layout): string {
  if (lay === 'de' && (l === 'Y' || l === 'Z')) return `Key${l === 'Y' ? 'Z' : 'Y'}`;
  if (lay === 'fr') {
    const swap: Record<string, string> = { A: 'KeyQ', Q: 'KeyA', Z: 'KeyW', W: 'KeyZ', M: 'Semicolon' };
    if (swap[l]) return swap[l]!;
  }
  return `Key${l}`;
}
/** 키 글 → keydown init. mac: Ctrl을 ⌘(metaKey)로 */
function init(token: string, mac: boolean, lay: Layout = 'us'): KeyboardEventInit {
  const t = norm(token);
  const parts = t === '\\' ? ['\\'] : t.endsWith('+\\') ? [...t.slice(0, -2).split('+'), '\\'] : t.split('+');
  const base = parts.pop()!;
  const ctrl = parts.includes('Ctrl');
  const shift = parts.includes('Shift');
  const mods = { ctrlKey: ctrl && !mac, metaKey: ctrl && mac, shiftKey: shift, altKey: parts.includes('Alt') };
  if (/^F\d+$/.test(base)) return { key: base, code: base, ...mods };
  if (NAMED[base]) return { key: NAMED[base]![0], code: NAMED[base]![1], ...mods };
  if (/^\d$/.test(base)) return { key: lay === 'fr' ? AZERTY_DIGITS[Number(base)]! : base, code: `Digit${base}`, ...mods };
  const key = lay === 'ko' ? JAMO[base]! : shift ? base : base.toLowerCase();
  return { key, code: letterCode(base, lay), ...mods };
}
function kev(i: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...i });
}

// ---------------------------------------------------------------------------
// 일어난 일 받아 적기
// ---------------------------------------------------------------------------

const tokens: string[] = [];
/** 새 명령행 줄 → 일 이름(켜고 끄기는 가짜라 줄을 남기지 않는다) */
function printed(line: string): string {
  if (/^<등각평면 /.test(line)) return 'iso';
  if (/^<그룹 (켜기|끄기)>$/.test(line)) return 'group';
  return `print:${line}`;
}
/** 앞에 할 일: 고른 객체 하나·명령행 빔·초점 없음. 돌려주는 것: 일어난 일(겹침 없이 차례대로)과 기본 동작을 막았는지 */
async function effect(act: () => void | boolean): Promise<{ got: string[]; prevented: boolean }> {
  blurAll();
  app.setSelection([firstHandle()]);
  app.cmd.input.value = '';
  await quiet();
  tokens.length = 0;
  const h0 = historyLines().length;
  const hidden0 = app.cmd.el.hidden;
  const pick0 = pickstyle();
  const r = act();
  await quiet();
  const got = [...tokens, ...historyLines().slice(h0).filter((l) => l).map(printed)];
  if (app.cmd.el.hidden !== hidden0) got.push('cmdline');
  if (!app.active!.selection.size) got.push('sel:0');
  app.cmd.el.hidden = hidden0;
  setPickstyle(pick0);
  return { got: [...new Set(got.map((g) => (g.startsWith('layout:') ? 'layout' : g)))], prevented: r === true };
}
async function pressKey(i: KeyboardEventInit, target: EventTarget = document.body) {
  return effect(() => {
    const e = kev(i);
    target.dispatchEvent(e);
    return e.defaultPrevented;
  });
}

// ---------------------------------------------------------------------------
// 앱 세우기
// ---------------------------------------------------------------------------

/** 도움말 창(F1) 조작 표 [키 칸, 값 칸] — 실제 앱이 연 상자에서 읽는다 */
let helpRows: [string, string][] = [];

beforeAll(async () => {
  // 나눠 받는 모듈을 미리(공용 규칙 5번): 보기 모드 안내·참조·글꼴, Ctrl+H 그룹 고르기
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/util2-select')]);
  process.on('unhandledRejection', onRejection);
  window.addEventListener('error', onError);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(globalThis, 'ResizeObserver', class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  });
  patch(globalThis, 'matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  expect(await app.openFile('keys.dxf', b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, 'sample')).toBeTruthy();
  await quiet();
  // 도움말 창은 진짜 HELP로 열어 읽고 Esc로 닫는다
  await app.run('HELP');
  await quiet();
  const back = [...document.querySelectorAll<HTMLElement>('.dialog-back')].pop()!;
  helpRows = [...back.querySelector('table.grid')!.querySelectorAll('tr')].map((tr) => {
    const td = tr.querySelectorAll('td');
    return [td[0]!.textContent ?? '', td[1]!.textContent ?? ''];
  });
  back.querySelector('.dialog')!.dispatchEvent(kev({ key: 'Escape' }));
  await quiet();
  expect(document.querySelector('.dialog-back')).toBeNull();
  // 키가 부르는 일은 받아 적기만(도면·설정은 그대로)
  const a = app as unknown as Record<string, unknown>;
  (a as { lastCommand: string | null }).lastCommand = 'LINE';
  vi.spyOn(app, 'run').mockImplementation(async (name: string) => {
    tokens.push(`run:${name.toUpperCase()}`);
    return undefined as never;
  });
  for (const [m, t] of [
    ['toggleOsnap', 'osnap'],
    ['toggleGrid', 'grid'],
    ['toggleSnap', 'snap'],
    ['toggleOrtho', 'ortho'],
    ['togglePolar', 'polar'],
    ['toggleOtrack', 'otrack'],
    ['toggleDyn', 'dyn'],
    ['cycleCoords', 'coords'],
  ] as const)
    vi.spyOn(app, m).mockImplementation(() => void tokens.push(t));
  vi.spyOn(app.cmd, 'toggleHistory').mockImplementation(() => void tokens.push('history'));
  vi.spyOn(app, 'cycleDoc').mockImplementation((d: number) => void tokens.push(`doc:${d}`));
  vi.spyOn(app, 'cycleLayout').mockImplementation((d: number) => void tokens.push(`layout:${d}`));
  vi.spyOn(app, 'close').mockImplementation(async () => (tokens.push('close'), false));
  // 빠른 막대 「열기」·상태 막대 「특성 팔레트」는 명령 없이 셸이 바로 연다 — 명령 OPEN·PROPERTIES와 같은 일로 적는다
  const shell = app.ui as unknown as { pickFiles(): void; openPalette(tab: string): void };
  vi.spyOn(shell, 'pickFiles').mockImplementation(() => void tokens.push('run:OPEN'));
  vi.spyOn(shell, 'openPalette').mockImplementation((tab: string) => void tokens.push(tab === 'props' ? 'run:PROPERTIES' : `palette:${tab}`));
});

afterAll(async () => {
  vi.restoreAllMocks();
  vp.max = false;
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  for (const u of undo.reverse()) u();
  expect(unhandled).toEqual([]);
});

// ---------------------------------------------------------------------------
// 표의 값 → 그 키가 해야 할 일
// ---------------------------------------------------------------------------

/** 도면 탭 Delete를 함께 적은 Delete 줄 값(420차) */
const DEL_VALUE = '고른 객체 지우기(도면 탭에서는 Delete가 그 도면 닫기 — 저장하지 않은 변경이 있으면 묻는다)';
const MEANS: Record<string, string> = {
  도움말: 'run:HELP',
  '명령 기록 펼치기': 'history',
  '객체 스냅': 'osnap',
  직교: 'ortho',
  '극좌표 추적': 'polar',
  '객체 스냅 추적': 'otrack',
  '동적 입력': 'dyn',
  격자: 'grid',
  스냅: 'snap',
  '새 도면': 'run:NEW',
  열기: 'run:OPEN',
  저장: 'run:QSAVE',
  '다른 이름으로 저장': 'run:SAVEAS',
  '명령 취소': 'run:U',
  복구: 'run:REDO',
  복사: 'run:COPYCLIP',
  잘라내기: 'run:CUTCLIP',
  붙여넣기: 'run:PASTECLIP',
  '기준점을 사용하여 복사': 'run:COPYBASE',
  '블록으로 붙여넣기': 'run:PASTEBLOCK',
  '등각평면 전환(등각투영 제도가 켜졌을 때)': 'iso',
  '도면층 상태 관리자': 'run:LAYERSTATE',
  '최대화한 뷰포트에서 다음 뷰포트로': 'run:VPMAXNEXT',
  특성: 'run:PROPERTIES',
  '모두 선택': 'run:SELECTALL',
  플롯: 'run:PLOT',
  '명령행 숨기기': 'cmdline',
  '다음 도면': 'doc:1',
  '배치 전환': 'layout',
  '명령 취소, 선택 해제': 'sel:0',
  '입력 마침, 빈 입력이면 직전 명령 반복': 'run:LINE',
  디자인센터: 'run:ADCENTER',
  '빠른 계산기': 'run:QUICKCALC',
  '전체 화면': 'run:CLEANSCREENON',
  '하이퍼링크 삽입': 'run:HYPERLINK',
  '좌표 표시 방식': 'coords',
  '그룹 선택 켜기·끄기': 'group',
  [DEL_VALUE]: 'run:ERASE',
};

/** 도움말 표의 키 줄: [키, 해야 할 일, 적힌 줄] */
function helpKeys(): { keys: [string, string, string][]; unknown: string[] } {
  const keys: [string, string, string][] = [];
  const unknown: string[] = [];
  for (const [cell, value] of helpRows) {
    const pos = expandCell(cell);
    if (!pos) continue;
    const vals = value.split(' · ');
    pos.forEach((alts, i) => {
      const v = vals.length === pos.length ? vals[i]! : value;
      const want = MEANS[v];
      if (!want) unknown.push(`${cell} → 「${v}」`);
      for (const k of alts) keys.push([k, want ?? '?', cell]);
    });
  }
  return { keys, unknown };
}

// ---------------------------------------------------------------------------
// 가)·다)·라) 도움말 창의 키는 적힌 일을 한다
// ---------------------------------------------------------------------------

describe('가)·다)·라) 도움말 창(F1) 조작 표의 키는 실제 앱에서 적힌 일을 한다', () => {
  it('표의 키 줄마다 Windows(Ctrl)·macOS(⌘)로 보내면 그 값의 일 하나만 일어나고 기본 동작을 막는다', async () => {
    const { keys, unknown } = helpKeys();
    expect(unknown, '뜻을 모르는 값(MEANS에 더한다)').toEqual([]);
    expect(keys.length, '키 줄을 찾지 못함').toBeGreaterThan(30);
    vp.max = true;
    const bad: string[] = [];
    try {
      for (const [k, want] of keys)
        for (const mac of [false, true]) {
          if (mac && !k.includes('Ctrl')) continue;
          const r = await pressKey(init(k, mac));
          if (r.got.join(',') !== want || !r.prevented) bad.push(`${k}${mac ? '(⌘)' : ''}: 표 「${want}」 ↔ 실제 「${r.got.join(',') || '없음'}」${r.prevented ? '' : ' 기본 동작 그대로'}`);
        }
    } finally {
      vp.max = false;
    }
    expect(bad).toEqual([]);
  });

  it('Ctrl+R은 표에 적힌 조건(최대화한 뷰포트)이 아니면 아무 일도 하지 않고 브라우저 새로 고침을 막지 않는다', async () => {
    expect(helpRows.find(([k]) => k === 'Ctrl+R')?.[1]).toContain('최대화한 뷰포트');
    const r = await pressKey(init('Ctrl+R', false));
    expect([r.got, r.prevented]).toEqual([[], false]);
  });

  it('라) 독일어 QWERTZ·프랑스어 AZERTY·한글 두벌식 자판에서도 표의 Ctrl+글자·숫자 키가 같은 일(적힌 글자 먼저, 한글은 같은 자리 — 377차)', async () => {
    const { keys } = helpKeys();
    vp.max = true;
    const bad: string[] = [];
    let n = 0;
    try {
      for (const [k, want] of keys) {
        if (!/^Ctrl\+(?:Shift\+)?[A-Z0-9]$/.test(k)) continue;
        for (const lay of ['de', 'fr', 'ko'] as const) {
          if (lay !== 'fr' && /\d$/.test(k)) continue;
          n++;
          const i = init(k, false, lay);
          const r = await pressKey(i);
          if (r.got.join(',') !== want) bad.push(`${lay} ${k}(key ${i.key}, code ${i.code}): 표 「${want}」 ↔ 실제 「${r.got.join(',') || '없음'}」`);
        }
      }
    } finally {
      vp.max = false;
    }
    expect(n).toBeGreaterThan(40);
    expect(bad).toEqual([]);
  });

  it('도면 탭에 초점을 두고 Delete를 누르면 그 도면을 닫는다(표의 Delete 줄 값에 적힘 — 420차)', async () => {
    expect(helpRows.some(([k, v]) => k.split(' · ').includes('Delete') && v.includes('도면 탭'))).toBe(true);
    const tab = [...document.querySelectorAll<HTMLElement>('.filetab-open')][1]!;
    const r = await effect(() => {
      tab.focus();
      const e = kev({ key: 'Delete', code: 'Delete' });
      tab.dispatchEvent(e);
      return e.defaultPrevented;
    });
    expect([r.got.filter((g) => g !== 'sel:0'), r.prevented]).toEqual([['close'], true]);
  });
});

// ---------------------------------------------------------------------------
// 가) 풍선 글·메뉴 kbd의 키는 그 단추·항목과 같은 일을 한다
// ---------------------------------------------------------------------------

/** 풍선 글 괄호 안 조각(「저장 (Ctrl+S)」·「(LAS, Shift+Ctrl+L)」·「(E, Delete)」) */
const parens = (title: string) => [...title.matchAll(/\(([^()]*)\)/g)].flatMap((m) => m[1]!.split(/, | · /));
/** 누르는 키(꾸밈 키 조합·기능 키·이름 있는 키). 글자 하나(「선 (L)」)는 명령행 별칭이라 뺀다 — 아래 별칭 시험 */
function keysInTitle(title: string): string[] {
  return parens(title)
    .filter((s) => KEY.test(s) && (s.includes('+') || /^F\d/.test(s) || !!NAMED[s]))
    .map(norm);
}

describe('가) 메뉴 kbd·단추 풍선 글의 키는 그 항목·단추를 누른 것과 같은 일을 한다(Windows Ctrl)', () => {
  it('응용프로그램 메뉴·빠른 막대·제목 막대·상태 막대·오른쪽 클릭 메뉴', async () => {
    const bad: string[] = [];
    let n = 0;
    const same = async (where: string, key: string, click: () => void) => {
      n++;
      const a = await effect(click);
      const b = await pressKey(init(key, false));
      if (a.got.join(',') !== b.got.join(',') || !a.got.length) bad.push(`${where} [${key}]: 누름 「${a.got.join(',') || '없음'}」 ↔ 키 「${b.got.join(',') || '없음'}」`);
    };
    // 응용프로그램 메뉴(kbd) — 열 때마다 새 메뉴
    const appBtn = document.querySelector<HTMLButtonElement>('.app-button')!;
    const menuItems = () => {
      appBtn.click();
      return [...document.querySelectorAll<HTMLButtonElement>('.menu button[role="menuitem"]')];
    };
    const labelled = menuItems()
      .map((b, i) => [i, b.querySelector('kbd')?.textContent ?? '', b.textContent ?? ''] as const)
      .filter(([, k]) => KEY.test(k));
    document.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    (document.querySelector('.menu') as HTMLElement | null)?.dispatchEvent(kev({ key: 'Escape' }));
    await quiet();
    expect(labelled.length, '응용프로그램 메뉴 kbd').toBeGreaterThanOrEqual(6);
    for (const [i, k, label] of labelled) await same(`응용프로그램 메뉴 「${label}」`, norm(k), () => void menuItems()[i]!.click());
    // 빠른 막대·제목 막대·상태 막대 단추(풍선 글 괄호 안 키). 좌표 칸은 누르기가 점을 물을 때만이라(풍선 글에 그 조건) 뺀다 — Ctrl+I는 도움말 표 시험이 본다
    const buttons = [...document.querySelectorAll<HTMLElement>('.qat button[title], .title-right button[title], .statusbar button[title]')];
    let bars = 0;
    for (const b of buttons)
      for (const k of keysInTitle(b.title)) {
        bars++;
        await same(`단추 「${b.title}」`, k, () => b.click());
      }
    expect(bars, '막대 단추 풍선 글 키').toBeGreaterThanOrEqual(14);
    // 오른쪽 클릭 메뉴(편집 모드 — 고른 것 있음·기본 모드)의 kbd
    const flat = (xs: ContextMenuItem[]): ContextMenuItem[] => xs.flatMap((x) => [x, ...flat(x.items ?? [])]);
    app.setSelection([firstHandle()]);
    const edit = flat(idleMenu(app, { x: 0, y: 0 }, []).items);
    app.setSelection([]);
    const idle = flat(idleMenu(app, { x: 0, y: 0 }, []).items);
    let menus = 0;
    for (const [mode, list] of [
      ['편집', edit],
      ['기본', idle],
    ] as const)
      for (const it of list)
        if (it.kbd && KEY.test(it.kbd) && it.run) {
          menus++;
          await same(`오른쪽 클릭(${mode}) 「${it.label}」`, norm(it.kbd), () => it.run!());
        }
    expect(menus, '오른쪽 클릭 메뉴 kbd').toBeGreaterThanOrEqual(12);
    expect(n).toBeGreaterThan(30);
    expect(bad).toEqual([]);
  });

  it('리본 단추 풍선 글의 키는 그 단추의 명령을 돌고, 괄호 안 명령행 별칭은 그 명령이다(소스 글 — 리본 정의). 그룹 선택(PICKSTYLE)만 단추는 값을 묻고 키는 켜고 끈다(보고 둔 것)', async () => {
    const shell = read('src/app/ui/shell.ts');
    // 한 단추 안에서 cmd 다음의 tip(여러 줄 단추는 tip 뒤에 펼침 menu가 온다 — 다른 cmd·tip을 건너지 않는다)
    const tips = [...shell.matchAll(/cmd: '([^']+)',((?:(?!cmd: |tip: )[\s\S]){0,300})tip: '([^']*)'/g)].map((m) => [m[1]!.split(' ')[0]!, m[3]!] as const);
    expect(tips.length, '리본 풍선 글').toBeGreaterThan(150);
    const bad: string[] = [];
    let n = 0;
    let aliases = 0;
    const name = (c: string) => app.findCommand(c)?.name ?? `(없는 명령 ${c})`;
    for (const [cmd, tip] of tips) {
      for (const a of parens(tip).filter((s) => /^[A-Z][A-Z0-9]*$/.test(s))) {
        aliases++;
        // 펼침 단추 「배열 (AR)」: AR = ARRAY(유형을 묻고 기본이 직사각형) — 단추의 ARRAYRECT와 같은 묶음(이름이 그 명령으로 시작)
        if (name(a) !== name(cmd) && !name(cmd).startsWith(name(a))) bad.push(`리본 ${cmd} 「${tip}」 별칭 ${a}: ${name(a)}`);
      }
      for (const k of keysInTitle(tip)) {
        n++;
        const want = cmd === 'PICKSTYLE' ? 'group' : `run:${name(cmd)}`;
        const r = await pressKey(init(k, false));
        if (r.got.join(',') !== want) bad.push(`리본 ${cmd} 「${tip}」 [${k}]: 「${want}」 ↔ 「${r.got.join(',') || '없음'}」`);
      }
    }
    expect(n).toBeGreaterThanOrEqual(5);
    expect(aliases).toBeGreaterThan(100);
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 가) 대화 상자·편집기 안 키 글은 그 파일이 그 키를 받는다(소스 글)
// ---------------------------------------------------------------------------

/** 앱 키(그리기 영역)를 알리는 글이 있는 파일 — 키는 app.ts onKey가 받는다(아래 「앱이 받는 키」에 있어야 함) */
const APP_LEVEL = new Set(['ui/shell.ts', 'ctxmenu.ts', 'drafting.ts']);
/** 그 파일에서 키를 받는 꼴 */
function handles(src: string, key: string, file: string): boolean {
  const base = key.split('+').pop()!;
  if (/^F\d+$/.test(base)) return new RegExp(String.raw`(?:===|case) '${base}'`).test(src);
  if (base === 'Delete') return /=== 'Delete'/.test(src);
  if (base === 'Enter') return /=== 'Enter'/.test(src);
  if (base === 'Esc') return /=== 'Escape'/.test(src);
  // 글 편집기의 모두 고르기·잘라내기·복사·붙여넣기는 편집 가능 칸의 브라우저 기본 동작
  if (file === 'textedit/editor.ts' && /^[AXCV]$/.test(base)) return true;
  return new RegExp(String.raw`k === '${base.toLowerCase()}'`).test(src);
}

function appFiles(dir = 'src/app', out: [string, string][] = []): [string, string][] {
  for (const f of (readdirSync(join(ROOT, dir), { recursive: true }) as string[]).filter((x) => x.endsWith('.ts')).sort()) out.push([f.replace(/\\/g, '/'), read(`${dir}/${f}`)]);
  return out;
}

/** 파일의 키 글: [키, 적힌 글] */
function keyLabels(src: string): [string, string][] {
  const out: [string, string][] = [];
  const name = (s: string) => (s === 'Del' ? 'Delete' : s);
  for (const m of src.matchAll(/kbd: '([^']+)'/g)) {
    const k = name(m[1]!);
    if (KEY.test(k)) out.push([norm(k), m[0]]);
  }
  for (const m of src.matchAll(/kbd: isMac \? '⌘(\w+)' : 'Ctrl\+(\w+)'/g)) out.push([`Ctrl+${m[2]!}`, m[0]]);
  for (const m of src.matchAll(/'[^'\n]*?\((F\d{1,2}|Del|Delete|Esc|Enter)\)[^'\n]*'/g)) out.push([name(m[1]!), m[0]]);
  for (const m of src.matchAll(/\(\$\{isMac \? '⌘' : 'Ctrl\+'\}(\w+)\)/g)) out.push([`Ctrl+${m[1]!}`, m[0]]);
  return out;
}

// ---------------------------------------------------------------------------
// 나) 앱이 받는 키(소스 글)는 모두 도움말 창에 있다
// ---------------------------------------------------------------------------

/** app.ts onKey·keys.ts 표·util2 Ctrl+Shift+A — 앱 전역 키 */
function appKeys(): Set<string> {
  const app = read('src/app/app.ts');
  const body = app.slice(app.indexOf('private onKey(ev: KeyboardEvent): void {'), app.indexOf('toggleOsnap(): void {'));
  const shiftAt = body.indexOf('if (mod && ev.shiftKey && !ev.altKey) {');
  const ctrlAt = body.indexOf('if (mod && !ev.shiftKey && !ev.altKey) {');
  const restAt = body.indexOf('if (typing && !inCmd) return;');
  expect([shiftAt, ctrlAt, restAt].every((x) => x > 0), 'onKey 갈래를 찾지 못함').toBe(true);
  const out = new Set<string>();
  for (const m of body.matchAll(/case '(F\d+)':/g)) out.add(m[1]!);
  for (const m of body.slice(shiftAt, ctrlAt).matchAll(/k === '(\w)'/g)) out.add(`Ctrl+Shift+${m[1]!.toUpperCase()}`);
  const ctrl = body.slice(ctrlAt, restAt);
  for (const m of ctrl.matchAll(/k === '(\w)'/g)) out.add(`Ctrl+${m[1]!.toUpperCase()}`);
  if (ctrl.includes("k === 'tab'")) out.add('Ctrl+Tab');
  if (ctrl.includes("'PageDown'")) out.add('Ctrl+PgDn');
  if (ctrl.includes("'PageUp'")) out.add('Ctrl+PgUp');
  const names: Record<string, string> = { Escape: 'Esc', Enter: 'Enter', Delete: 'Delete', Backspace: 'Backspace', ' ': 'Space' };
  for (const m of body.slice(restAt).matchAll(/ev\.key === '(Escape|Enter|Delete|Backspace| )'/g)) out.add(names[m[1]!]!);
  const keys = read('src/app/keys.ts');
  const map = keys.slice(keys.indexOf('const MAP'), keys.indexOf('};', keys.indexOf('const MAP')));
  for (const m of map.matchAll(/^\s+'?([^'\s:]+?)'?: \{/gm)) out.add(norm(`Ctrl+${m[1] === '\\\\' ? '\\' : m[1]!.toUpperCase()}`));
  const u2 = /!ev\.shiftKey \|\| ev\.altKey \|\| shortcutKey\(ev\) !== '(\w)'/.exec(read('src/app/util2.ts'));
  if (u2) out.add(`Ctrl+Shift+${u2[1]!.toUpperCase()}`);
  return out;
}

describe('나) 앱이 받는 키는 모두 도움말 창에 있고, 표의 키는 모두 앱이 받는다(소스 글 ↔ 실제 표)', () => {
  it('app.ts onKey·keys.ts 표·util2(Ctrl+Shift+A)의 키, 도면 탭 Delete 닫기', () => {
    const handled = appKeys();
    expect(handled.size, '앱 키를 찾지 못함').toBeGreaterThan(40);
    const listed = new Set<string>();
    for (const [cell] of helpRows) for (const alts of expandCell(cell) ?? []) for (const k of alts) listed.add(k);
    const missing = [...handled].filter((k) => !listed.has(k)).sort();
    const extra = [...listed].filter((k) => !handled.has(k)).sort();
    // 도면 탭 Delete(shell.ts tabKeys — 그 도면 닫기)
    if (/k\.key === 'Delete' && close/.test(read('src/app/ui/shell.ts')) && !helpRows.some(([k, v]) => k.split(' · ').includes('Delete') && v.includes('도면 탭'))) missing.push('도면 탭 Delete(그 도면 닫기)');
    expect({ missing, extra }).toEqual({ missing: [], extra: [] });
  });

  it('가) 대화 상자·편집기의 키 글(kbd·풍선 글 괄호)은 그 파일이 그 키를 받고, 앱 키를 알리는 글은 앱이 받는 키다', () => {
    const handled = appKeys();
    const bad: string[] = [];
    let n = 0;
    for (const [f, src] of appFiles())
      for (const [k, at] of keyLabels(src)) {
        n++;
        if (APP_LEVEL.has(f) ? !handled.has(k) && k !== 'Esc' && k !== 'Enter' : !(at.startsWith('kbd') && k === 'Esc') && !handles(src, k, f)) bad.push(`${f} ${k} — ${at}`);
      }
    expect(n, '키 글을 찾지 못함').toBeGreaterThan(30);
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 마) 같은 키는 한 이름으로
// ---------------------------------------------------------------------------

describe('마) 같은 언어(한국어) 화면 안에서 같은 키를 다른 이름으로 부르지 않는다(kbd·풍선 글·도움말 표)', () => {
  it('Delete ↔ Del, Esc ↔ Escape, PgUp ↔ PageUp 꼴이 섞이지 않는다', () => {
    const CANON: Record<string, string> = { Del: 'Delete', Delete: 'Delete', Esc: 'Esc', Escape: 'Esc', PgUp: 'PgUp', PageUp: 'PgUp', PgDn: 'PgDn', PageDown: 'PgDn', Space: 'Space', Spacebar: 'Space' };
    const seen = new Map<string, Set<string>>();
    const add = (word: string, where: string) => {
      const c = CANON[word];
      if (!c) return;
      if (!seen.has(c)) seen.set(c, new Set());
      seen.get(c)!.add(`${word}@${where}`);
    };
    for (const [f, src] of appFiles()) {
      for (const m of src.matchAll(/kbd: '([^']+)'/g)) for (const w of m[1]!.split(/[+/]/)) add(w, f);
      for (const m of src.matchAll(/\((?:[^()']*[ ,])?(Del|Delete|Esc|Escape|PgUp|PageUp|PgDn|PageDown)\)/g)) add(m[1]!, f);
    }
    for (const [cell] of helpRows) for (const w of cell.split(/ · |[+/()]/)) add(w, 'F1 표');
    const mixed = [...seen].filter(([, s]) => new Set([...s].map((x) => x.split('@')[0])).size > 1).map(([c, s]) => `${c}: ${[...s].sort().join(', ')}`);
    expect(mixed).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 다) 맥 — 글 편집기 기호 메뉴(맨 끝: 모듈을 맥 흉내로 다시 읽는다)
// ---------------------------------------------------------------------------

describe('다) 글 편집기 기호 메뉴의 줄 바꿈하지 않는 공백 키는 그 편집기가 받는 꾸밈 키로 적힌다', () => {
  it('Windows·Linux는 Ctrl+Shift+Space, macOS는 ⌘(편집기 키 처리가 맥에서 metaKey만 — isMac)', async () => {
    const nb = (s: { label: string; ch: string }[]) => s.find((x) => x.ch === ' ')!.label;
    const win = await import('../../src/app/textedit/editor');
    expect(nb(win.SYMBOLS)).toContain('Ctrl+Shift+Space');
    // 편집기 키 처리는 맥에서 ⌘만 받는다(같은 isMac) — 이 줄이 바뀌면 기대도 다시 본다
    expect(read('src/app/textedit/editor.ts')).toContain('const mod = isMac ? ev.metaKey : ev.ctrlKey;');
    Object.defineProperty(navigator, 'platform', { value: 'MacIntel', configurable: true });
    vi.resetModules();
    try {
      const mac = await import('../../src/app/textedit/editor');
      expect(mac.SYMBOLS).not.toBe(win.SYMBOLS);
      expect(nb(mac.SYMBOLS), '맥은 ⌘').toContain('⌘');
      expect(nb(mac.SYMBOLS), '맥에서 Ctrl은 받지 않는다').not.toContain('Ctrl');
    } finally {
      Reflect.deleteProperty(navigator, 'platform');
    }
    expect(navigator.platform).not.toBe('MacIntel');
  });
});
