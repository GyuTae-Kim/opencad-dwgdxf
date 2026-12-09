// @vitest-environment jsdom
/**
 * 429차: 중복 입력 감사(WCAG 3.3.7 — NC 307·STEP 318·SKP 321차와 같은 주제). 표는 docs/CHANGELOG.md 429차 절.
 * 손 떨림·인지 부담·화면 낭독기 사용자에게 같은 값을 다시 치는 일은 크게 힘들고 틀리기 쉽다 — 같은 흐름 안에서 앞서 넣은 값은 자동으로 채우거나 고를 수 있어야 한다.
 * (A) 진짜 시작 길(src/editor.ts startEditor — structure428 꼴)로:
 *  가) 명령을 다시 부르면 앞 값이 기본(OFFSET 「<7>」), 다른 도면은 그 도면 값(일부러 비움 — 도면마다), 탭을 오가 돌아오면 다시 앞 값.
 *      찾기·바꾸기 글·도면층 이름 찾기는 팔레트 탭 바꿈·닫고 열기·도면 바꿈·언어 바꿈(languagechange)에 남고, 명령행에 치던 글도 언어 바꿈에 남는다.
 *  나) 받지 않은 글은 남는다: 명령행은 기록(↑)으로 다시 고르고, 특성 팔레트·표 셀 팔레트 칸은 오류 줄 뒤에도 친 글 그대로(Esc는 도면 값 — 취소),
 *      치수 스타일 수정 상자는 탭을 오가도 친 글·오류 알림이 남는다. 동적 블록·연관 배열·빠른 특성 칸은 소스 글 표(되돌림은 Esc 갈래에만).
 * (B) 뒤에서 도는 도구 설치(lighthouse·playwright-cli — nohup)에 한 번 한도·한 번 다시 하기(NC #351 꼴 재발 막기)가 있고, 가짜 timeout으로 그 셸을 돌린다.
 * 어긴 것 목록 전체를 메시지로 낸다. 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { tableCellSelection } from '../../src/app/tablecell';
import { closeMenu } from '../../src/app/ui/dom';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { createTable } from '../../src/edit/table/model';
import { addTableOps, saveTableStyleOps } from '../../src/edit/table/ops';
import { defaultTableStyle } from '../../src/edit/table/style';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 그리기 틀(GL) 대신 아무것도 하지 않는 것 */
const gl = vi.hoisted(() => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return { noop };
});

vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      return gl.noop;
    }
  },
}));
vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  class OpenView extends FakeView {
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    aiming = false;
    setLoadPreview(): void {}
    zoomCenter(): void {}
    panWorld(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(structure428 꼴)
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: read(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    async adopt(_name: string, doc: unknown) {
      return { docId: ++docId, doc, readMs: 0, model: { ms: 0 } };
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
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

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

let app: App;
const sample = (() => {
  const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
const press = (el: EventTarget, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const backs = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')];
async function closeDialogs(): Promise<void> {
  for (let i = 0; i < 5 && backs().length; i++) {
    for (const b of backs().reverse()) press(b, 'Escape');
    await quiet();
  }
}
/** 대화 상자가 하나 더 뜰 때까지(시간으로 — 공용 규칙 13번) */
async function opened(was: number, label: string): Promise<HTMLElement> {
  await vi.waitFor(() => expect(backs().length, `${label} 대화 상자(시험 전제)`).toBeGreaterThan(was), { timeout: 4000 });
  await quiet();
  return backs().pop()!;
}

beforeAll(async () => {
  // 명령·여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts'), import('../../src/app/fieldcmds'), import('../../src/app/layerstate-ui')]);
  patch(globalThis, 'fetch', vi.fn(async () => {
    throw new TypeError('Failed to fetch');
  }));
  patch(globalThis, 'indexedDB', createFakeIndexedDB().indexedDB);
  patch(HTMLCanvasElement.prototype, 'getContext', () => null);
  patch(Element.prototype, 'setPointerCapture', () => {});
  patch(Element.prototype, 'releasePointerCapture', () => {});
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
  // 시험의 가짜 글꼴로는 배치하지 못한다: 줄 수만 대략(표 행 높이 맞춤 — structure428 꼴)
  patch(app.text, 'layoutMText', (p: { height: number; text: string }) => {
    const lines = p.text.split('\\P').length;
    return { glyphs: [], lines: [], minX: 0, minY: -p.height - (lines - 1) * p.height * (5 / 3), maxX: p.text.length * p.height, maxY: 0 };
  });
  await quiet();
});

afterAll(async () => {
  if (app) {
    closeMenu();
    await closeDialogs();
    app.cancel(true);
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  frames.clear();
  vi.restoreAllMocks();
  for (const u of undo.reverse()) u();
});

// ---------------------------------------------------------------------------
// (A) 실제 앱
// ---------------------------------------------------------------------------

/** 명령행에 글을 치고 Enter(빈 글이면 Enter만) */
async function type(text: string): Promise<void> {
  app.cmd.input.value = text;
  press(app.cmd.input, 'Enter');
  await quiet();
}
async function esc(): Promise<void> {
  press(app.cmd.input, 'Escape');
  await quiet();
}
/** 명령을 부르고 첫 물음을 돌려준다 */
async function start(name: string): Promise<string> {
  void app.run(name);
  await quiet();
  return app.cmd.prompt;
}
const field = (sel: string) => document.querySelector<HTMLInputElement>(sel);
/** 칸에 글을 넣고 사건 하나(input·change) */
function put(el: HTMLInputElement, text: string, type: 'input' | 'change'): void {
  el.value = text;
  el.dispatchEvent(new Event(type, { bubbles: true }));
}
const languageChange = () => document.getElementById('app')!.dispatchEvent(new CustomEvent('languagechange', { detail: 'ko' }));

describe('429차 중복 입력(실제 앱)', () => {
  it('가)·나) 앞 값은 다시 부르거나 탭·팔레트·언어를 바꿔도 남고, 받지 않은 글은 칸에 남는다', async () => {
    const fails: string[] = [];
    const st1 = await app.openFile('re429a.dxf', sample.slice(0), 'sample');
    expect(st1, '견본 도면(시험 전제)').toBeTruthy();
    await quiet();

    // 가) OFFSET 거리: 다시 부르면 <앞 값>
    const p0 = await start('OFFSET');
    expect(p0, 'OFFSET 첫 물음(시험 전제)').toContain('간격띄우기 거리 지정');
    await type('7');
    await esc();
    const p1 = await start('OFFSET');
    if (!p1.includes('<7')) fails.push(`OFFSET 다시 부름: 앞 거리 7이 기본이 아님 — ${p1}`);
    // 나) 받지 않은 거리(0)는 같은 물음이 다시 뜨고, 친 글은 명령행 기록(↑)으로 다시 고른다
    await type('0');
    if (!app.cmd.prompt.includes('간격띄우기 거리 지정')) fails.push(`OFFSET 0 거절 뒤 물음: ${app.cmd.prompt}`);
    press(app.cmd.input, 'ArrowUp');
    if (app.cmd.input.value !== '0') fails.push(`명령행 ↑: 받지 않은 글 0을 다시 고르지 못함 — 「${app.cmd.input.value}」`);
    app.cmd.input.value = '';
    await esc();
    // 라) 다른 도면은 그 도면 값(일부러 비움), 탭을 돌아오면 앞 값
    const st2 = await app.openFile('re429b.dxf', sample.slice(0), 'sample');
    await quiet();
    const p2 = await start('OFFSET');
    if (!p2.includes('<통과점>')) fails.push(`다른 도면 OFFSET: 처음 값이 아님 — ${p2}`);
    await esc();
    app.activate(st1);
    await quiet();
    const p3 = await start('OFFSET');
    if (!p3.includes('<7')) fails.push(`도면 탭을 오가 돌아온 OFFSET: 앞 거리 7이 기본이 아님 — ${p3}`);
    await esc();

    // 가) 명령행에 치던 글은 언어 바꿈에 남는다
    app.cmd.input.value = 'LIN';
    languageChange();
    await quiet();
    if (app.cmd.input.value !== 'LIN') fails.push(`언어 바꿈 뒤 명령행 글: 「${app.cmd.input.value}」`);
    app.cmd.input.value = '';

    // 가) 찾기 글: 팔레트 탭 바꿈·닫고 열기·언어 바꿈·도면 바꿈에 남는다
    const findBox = () => field('input[data-field="find-query"]');
    app.ui.openPalette('find');
    await quiet();
    expect(findBox(), '찾기 칸(시험 전제)').not.toBeNull();
    put(findBox()!, 'OpenCAD', 'input');
    const findKept = async (when: string) => {
      app.ui.openPalette('find');
      await quiet();
      if (findBox()?.value !== 'OpenCAD') fails.push(`찾기 글 — ${when}: 「${findBox()?.value}」`);
    };
    app.ui.openPalette('props');
    await quiet();
    await findKept('특성 탭을 갔다 옴');
    document.querySelector<HTMLButtonElement>('.palette button[aria-label="팔레트 닫기"]')?.click();
    await quiet();
    await findKept('팔레트를 닫고 다시 엶');
    languageChange();
    await quiet();
    await findKept('언어 바꿈');
    app.activate(st2);
    await quiet();
    await findKept('다른 도면 탭');
    app.activate(st1);
    await quiet();

    // 가) 도면층 이름 찾기: 탭을 갔다 와도 남는다
    const layerBox = () => field('.palette input[aria-label="도면층 찾기"]');
    app.ui.openPalette('layers');
    await quiet();
    expect(layerBox(), '도면층 찾기 칸(시험 전제)').not.toBeNull();
    put(layerBox()!, '0', 'input');
    await quiet();
    app.ui.openPalette('props');
    await quiet();
    app.ui.openPalette('layers');
    await quiet();
    if (layerBox()?.value !== '0') fails.push(`도면층 찾기 — 탭을 갔다 옴: 「${layerBox()?.value}」`);
    put(layerBox()!, '', 'input');
    await quiet();

    // 나) 특성 팔레트 칸: 받지 않은 글은 오류 줄 뒤에도 남고 도면 값은 그대로, Esc는 도면 값
    const line = [...st1!.doc.entityIndex.values()].find((e) => e.type === 'LINE');
    expect(line, '견본 도면의 선(시험 전제)').toBeTruthy();
    app.setSelection([line!.handle]);
    app.ui.openPalette('props');
    await quiet();
    const lts = () => field('[data-field="pf-선종류 축척"]');
    expect(lts(), '선종류 축척 칸(시험 전제)').not.toBeNull();
    const ltsWas = lts()!.value;
    const ltscale = line!.ltscale;
    put(lts()!, 'abc', 'change');
    await quiet();
    if (lts()?.value !== 'abc') fails.push(`특성 팔레트 「선종류 축척」 abc 거절 뒤 칸: 「${lts()?.value}」(친 글이 남아야)`);
    if (st1!.doc.entityIndex.get(line!.handle)?.ltscale !== ltscale) fails.push('특성 팔레트 거절한 글이 도면에 걸림');
    press(lts()!, 'Escape');
    if (lts()?.value !== ltsWas) fails.push(`특성 팔레트 Esc: 도면 값 「${ltsWas}」로 돌아가지 않음 — 「${lts()?.value}」`);
    app.setSelection([]);
    await quiet();

    // 나) 표 셀 팔레트 행 높이: 받지 않은 글이 남는다(견본에 표가 없어 넣는다 — structure428 꼴)
    const nh = () => st1!.session.newHandle();
    const ts = defaultTableStyle(true, 'T429');
    const saved = saveTableStyleOps(st1!.doc, nh, ts);
    st1!.session.commit({ label: 'TABLESTYLE', ops: saved.ops });
    const t = createTable({ cols: 3, colWidth: 40, dataRows: 2, rowLines: 1, first: 'title', second: 'header' }, ts);
    const added = addTableOps(st1!.doc, nh, { space: MODEL_SPACE, data: t, style: ts, styleHandle: saved.handle, insert: { x: 10, y: 100, z: 0 }, props: { ...entityDefaults() } });
    st1!.session.commit({ label: 'TABLE', ops: added.ops });
    expect(tableCellSelection(app)?.select(added.table.handle, { r: 2, c: 0 })).toBe(true);
    app.ui.openPalette('props');
    await quiet();
    const rowH = () => field('[data-field="pf-cell-행 높이"]');
    expect(rowH(), '표 셀 행 높이 칸(시험 전제)').not.toBeNull();
    put(rowH()!, '-1', 'change');
    await quiet();
    if (rowH()?.value !== '-1') fails.push(`표 셀 「행 높이」 -1 거절 뒤 칸: 「${rowH()?.value}」(친 글이 남아야)`);
    tableCellSelection(app)?.clear();
    app.ui.openPalette('layers');
    await quiet();

    // 나) 치수 스타일 수정 상자: 받지 않은 글·알림이 탭을 오가도 남는다
    let was = backs().length;
    void app.run('DIMSTYLE');
    await opened(was, '치수 스타일 관리자');
    was = backs().length;
    [...document.querySelectorAll<HTMLButtonElement>('.dialog button')].find((b) => b.textContent === '수정...')?.click();
    const dlg = (await opened(was, '치수 스타일 수정')).querySelector<HTMLElement>('.dialog')!;
    const tab = (name: string) => [...dlg.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((b) => b.textContent === name)?.click();
    const dli = () => dlg.querySelector<HTMLInputElement>('input[aria-label="기준선 간격"]');
    expect(dli(), '기준선 간격 칸(시험 전제)').not.toBeNull();
    put(dli()!, 'abc', 'change');
    if (dli()?.getAttribute('aria-invalid') !== 'true') fails.push('치수 스타일 「기준선 간격」 abc: aria-invalid 없음(시험 전제)');
    tab('기호 및 화살표');
    await quiet();
    tab('선');
    await quiet();
    const back = dli();
    const note = back?.getAttribute('aria-describedby') ? dlg.querySelector(`#${back.getAttribute('aria-describedby')}`)?.textContent : null;
    if (back?.value !== 'abc') fails.push(`치수 스타일 탭을 오간 뒤 「기준선 간격」: 「${back?.value}」(친 글이 남아야)`);
    if (back?.getAttribute('aria-invalid') !== 'true' || note !== '기준선 간격: 숫자를 입력하십시오.') fails.push(`치수 스타일 탭을 오간 뒤 오류 알림: aria-invalid ${back?.getAttribute('aria-invalid')} · 「${note}」`);
    // 맞는 값을 넣으면 알림·기억이 함께 사라진다
    put(dli()!, '4', 'change');
    tab('기호 및 화살표');
    await quiet();
    tab('선');
    await quiet();
    if (dli()?.value !== '4' || dli()?.hasAttribute('aria-invalid')) fails.push(`치수 스타일 맞는 값 뒤 탭 오감: 「${dli()?.value}」 aria-invalid ${dli()?.getAttribute('aria-invalid')}`);
    await closeDialogs();

    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('나) 소스 글 표: 팔레트·빠른 특성 칸 다섯 파일은 받지 않은 글을 기억한 값으로 되돌리지 않는다(되돌림은 Esc 갈래에만)', () => {
    const fails: string[] = [];
    const FILES = ['src/app/ui/palettes.ts', 'src/app/tablecell-palette.ts', 'src/app/dynblock.ts', 'src/app/assocarray-ui.ts', 'src/app/editcmds2-qp.ts'];
    /** 칸 글을 그린 때 값(orig·show·formatValue)으로 놓는 줄 — 칸을 만들 때(바로 앞 두 줄에 h('input'))와 Esc 갈래에서만 된다 */
    const BACK = /\.value = (?:orig|show|varies \? '' : formatValue\(f, value)/;
    let esc = 0;
    for (const f of FILES) {
      const lines = readFileSync(join(process.cwd(), f), 'utf8').split('\n');
      lines.forEach((l, i) => {
        if (!BACK.test(l)) return;
        const before = lines.slice(Math.max(0, i - 2), i);
        if (before.some((p) => p.includes("'Escape'"))) esc++;
        else if (!before.some((p) => p.includes("h('input'"))) fails.push(`${f}:${i + 1} 받지 않은 글을 되돌림: ${l.trim()}`);
      });
    }
    // 눈멀지 않음: Esc 되돌림 다섯은 그대로 있다
    expect(esc, 'Esc 갈래 되돌림(다섯 — 시험 전제)').toBe(5);
    expect(fails, fails.join('\n')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// (B) 뒤 도구 설치 한도·다시 하기
// ---------------------------------------------------------------------------

/**
 * 뒤에서 도는 도구 설치(429차 — NC 307차 꼴): NC #351 validate-mobile(실행 47129596732)은 뒤 lighthouse 설치가 망에서 멈춰 기다림 단계 10분 한도로 끊겼다.
 * 설치 한 번 75초 한도(최근 다섯 실행 가장 긴 설치 12초 × 6 → 5초 단위)·한 번 다시 하기, 끝 값(124 = 시간 넘김)을 audit.rc·기록에 남겨 기다림 단계가 실패로 알린다
 */
const LIMIT = 75;
const LOOP_HEAD = `for n in 1 2; do timeout -k 5 ${LIMIT} npm install --prefix "$RUNNER_TEMP/mobile-audit" --no-package-lock --no-audit --no-fund `;
const LOOP_TAIL = `; rc=$?; [ "$rc" = 0 ] && break; echo "install attempt $n: exit $rc (124 = timed out after ${LIMIT} s)"; done; echo $rc > "$RUNNER_TEMP/bg/audit.rc"`;
/** 뒤 설치 줄(워크플로·작업·꾸러미) — 이 셋이 전부 */
const INSTALLS: [string, string, string][] = [
  ['mobile-validation.yml', 'validate-mobile', 'lighthouse@13.5.0'],
  ['mobile-validation.yml', 'browser-check', '@playwright/cli@0.1.25'],
  ['deploy.yml', 'baseline-reports', 'lighthouse@13.5.0'],
];

describe('뒤 도구 설치 한도·다시 하기(429차)', () => {
  const dir = join(process.cwd(), '.github/workflows');
  const jobLines = (file: string, job: string) => {
    const lines = readFileSync(join(dir, file), 'utf8').split('\n');
    const start = lines.findIndex((l) => new RegExp(`^ {2}${job}:\\s*$`).test(l));
    const end = lines.findIndex((l, i) => i > start && /^ {2}[\w-]+:\s*$/.test(l));
    return lines.slice(start + 1, end < 0 ? undefined : end);
  };
  const installLine = (job: string[]) => job.find((l) => /^ {10}nohup sh -c '.*"\$RUNNER_TEMP\/mobile-audit"/.test(l))?.trim() ?? '';
  /** 줄의 sh -c 몸(작은따옴표 안) */
  const bodyOf = (l: string) => /^nohup sh -c '(.*)' > "\$RUNNER_TEMP\/bg\/audit\.log" 2>&1 &$/.exec(l)?.[1] ?? '';

  it('설치 줄 셋 모두 한 번 75초 한도·한 번 다시 하기·끝 값을 audit.rc에 남기고, 고정 판 그대로, 가장 나쁜 때도 기다림 단계 한도 안', () => {
    const fails: string[] = [];
    let all = 0;
    for (const f of readdirSync(dir).filter((x) => /\.ya?ml$/.test(x))) {
      const text = readFileSync(join(dir, f), 'utf8');
      all += text.split('\n').filter((l) => /npm install --prefix "\$RUNNER_TEMP\/mobile-audit"/.test(l)).length;
      for (const l of text.split('\n')) if (/npm install --prefix "\$RUNNER_TEMP\/mobile-audit"/.test(l) && !l.includes(`timeout -k 5 ${LIMIT} npm install`)) fails.push(`${f}: 한도 없는 뒤 설치 — ${l.trim()}`);
    }
    if (all !== INSTALLS.length) fails.push(`뒤 설치 줄 ${all}개(표 ${INSTALLS.length})`);
    for (const [f, job, pkg] of INSTALLS) {
      const lines = jobLines(f, job);
      const l = installLine(lines);
      const body = bodyOf(l);
      if (body !== `${LOOP_HEAD}${pkg}${LOOP_TAIL}`) fails.push(`${f} ${job}: 설치 줄 꼴이 다름 — ${l}`);
      if (!lines.some((x) => x.includes('NC #351') && x.includes('47129596732'))) fails.push(`${f} ${job}: 근거 주석(NC #351 — 실행 47129596732) 없음`);
      const wait = lines.findIndex((x) => /^ {6}- name: Wait for .*tools/.test(x));
      const lim = Number(/^ {8}timeout-minutes:\s*(\d+)/.exec(lines.slice(wait + 1, wait + 4).find((x) => /^ {8}timeout-minutes:/.test(x)) ?? '')?.[1] ?? 0);
      if (!(2 * (LIMIT + 5) < lim * 60)) fails.push(`${f} ${job}: 기다림 단계 ${lim}분 — 두 번 설치 가장 나쁜 때 ${2 * (LIMIT + 5)}초보다 좁음`);
      const waitText = lines.slice(wait, wait + 12).join('\n');
      if (!waitText.includes('[ "$(cat "$RUNNER_TEMP/bg/audit.rc")" = 0 ]')) fails.push(`${f} ${job}: 기다림 단계가 audit.rc 끝 값을 보지 않음`);
    }
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('가짜 timeout으로 설치 셸을 돌린다: 처음 되면 한 번, 시간 넘김(124) 뒤 되면 두 번·까닭 한 줄·끝 값 0, 두 번 다 넘기면 끝 값 124', () => {
    const fails: string[] = [];
    const tmp = mkdtempSync(join(tmpdir(), 'install429-'));
    try {
      const bin = join(tmp, 'bin');
      mkdirSync(bin);
      // 가짜 timeout: 받은 인자를 적고, 부른 차례의 끝 값(FAKE_RCS)을 돌려준다 — npm은 부르지 않는다
      writeFileSync(join(bin, 'timeout'), ['#!/bin/sh', 'echo "$*" >> "$FAKE_ARGS"', 'n=$(cat "$FAKE_N" 2>/dev/null || echo 0)', 'n=$((n + 1))', 'echo "$n" > "$FAKE_N"', 'i=0', 'for r in $FAKE_RCS; do', '  i=$((i + 1))', '  if [ "$i" = "$n" ]; then exit "$r"; fi', 'done', 'exit 0', ''].join('\n'));
      chmodSync(join(bin, 'timeout'), 0o755);
      // 가짜 npm: 셸이 timeout 없이 npm을 바로 부르면 망 설치 대신 99로 끝난다(시험이 진짜 설치를 돌리지 않게 — 429차 고치기 전 첫 실행이 진짜 설치를 네 번 돌렸다)
      writeFileSync(join(bin, 'npm'), ['#!/bin/sh', 'echo "$*" >> "$FAKE_ARGS.npm"', 'exit 99', ''].join('\n'));
      chmodSync(join(bin, 'npm'), 0o755);
      const body = bodyOf(installLine(jobLines('mobile-validation.yml', 'validate-mobile')));
      expect(body, '설치 줄(시험 전제)').not.toBe('');
      expect(body, '설치 줄이 timeout을 거쳐 npm을 부른다(시험 전제)').toContain(`timeout -k 5 ${LIMIT} npm install`);
      // 셸 상한(569차 — tests/provenmerge465·workflow-node24-400과 같은 꼴): 멈춘 셸만 잡는 몫. 가짜 timeout이라 셸 안 쉼이 없어 따로 돌리면 짧은데,
      // 같은 꼴 셸 시험이 568차 끝 묶음(가져오기 합 598 s)에서 20 s 상한에 끊겨 「끝 값 null」로만 실패했다 — 상한을 넉넉히 하고, 끊기거나 못 띄우면 그 까닭으로
      // 곧 실패한다. `it` 상한(vite.config.ts testTimeout 120 s)보다 작게: 동기 몸이라 vitest 시계는 몸이 끝난 뒤에야 세므로 이 상한이 먼저 끊고 까닭을 남긴다.
      const SHELL_LIMIT_MS = 60_000;
      const stepShell = (args: string[], options: { cwd?: string; env: NodeJS.ProcessEnv }) => {
        const r = spawnSync('sh', args, { ...options, encoding: 'utf8', timeout: SHELL_LIMIT_MS });
        if (r.error || r.signal) {
          const code = (r.error as NodeJS.ErrnoException | undefined)?.code;
          const why =
            code === 'ETIMEDOUT'
              ? `시간 초과 — ${SHELL_LIMIT_MS} ms 상한 안에 끝나지 않아 끊음(신호 ${r.signal ?? '없음'})`
              : r.error
                ? `셸을 띄우지 못함(${code ?? r.error.message})`
                : `신호 ${r.signal}로 끝남`;
          throw new Error(`설치 셸 ${why} — 그때까지 출력 「${`${r.stdout ?? ''}${r.stderr ?? ''}`.slice(0, 300)}」`);
        }
        return r;
      };
      const run = (label: string, rcs: string) => {
        const work = join(tmp, label);
        mkdirSync(join(work, 'bg'), { recursive: true });
        const r = stepShell(['-c', body], {
          env: { PATH: `${bin}:${process.env.PATH ?? ''}`, RUNNER_TEMP: work, FAKE_ARGS: join(work, 'args'), FAKE_N: join(work, 'n'), FAKE_RCS: rcs },
        });
        const read = (p: string) => {
          try {
            return readFileSync(p, 'utf8');
          } catch {
            return '';
          }
        };
        if (read(join(work, 'args.npm'))) fails.push(`${label}: npm을 timeout 없이 바로 부름`);
        return { status: r.status, out: `${r.stdout}${r.stderr}`, rc: read(join(work, 'bg', 'audit.rc')).trim(), calls: read(join(work, 'args')).trim().split('\n').filter(Boolean) };
      };
      const ok = run('ok', '0');
      if (ok.rc !== '0' || ok.calls.length !== 1 || ok.out.includes('install attempt')) fails.push(`처음 됨: rc ${ok.rc} · 부름 ${ok.calls.length} · ${ok.out}`);
      if (ok.calls[0] !== `-k 5 ${LIMIT} npm install --prefix ${join(tmp, 'ok')}/mobile-audit --no-package-lock --no-audit --no-fund lighthouse@13.5.0`) fails.push(`timeout 인자: ${ok.calls[0]}`);
      const again = run('again', '124 0');
      if (again.rc !== '0' || again.calls.length !== 2 || !again.out.includes(`install attempt 1: exit 124 (124 = timed out after ${LIMIT} s)`)) fails.push(`다시 해서 됨: rc ${again.rc} · 부름 ${again.calls.length} · ${again.out}`);
      const fail = run('fail', '124 124');
      if (fail.rc !== '124' || fail.calls.length !== 2 || !fail.out.includes('install attempt 2: exit 124')) fails.push(`두 번 넘김: rc ${fail.rc} · 부름 ${fail.calls.length} · ${fail.out}`);
      const other = run('other', '1 1');
      if (other.rc !== '1' || other.calls.length !== 2) fails.push(`다른 실패: rc ${other.rc} · 부름 ${other.calls.length}`);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
    expect(fails, fails.join('\n')).toEqual([]);
  });
});
