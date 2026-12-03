// @vitest-environment jsdom
/**
 * 442차: 위치 알림 감사(WCAG 2.4.8 Location — AAA라 판단 거리, NC 320·STEP 331차와 같은 주제). 표는 docs/CHANGELOG.md 442차 절.
 * 인지 장애·화면 낭독기·확대 사용자는 화면 한 부분만 보며 지금 자리를 잃기 쉽다 — 「지금 무엇을 보고 있는가」가 한곳에 드러나야 한다.
 * 가)·다) 실제 앱(견본 도면 — 종이 배치 둘·블록 M8_BOLT): 창 제목·도면 탭(aria-current)·배치 탭(aria-selected)·상태 막대 공간 글·뷰포트 안(MSPACE)·
 *     블록 편집기 줄·리본 탭·팔레트 탭·명령 기록(log)·물음(입력 칸 aria-describedby)·상태 단추(aria-pressed)·보기 모드 단추가 지금 자리를 접근 이름·상태로 알린다.
 * 나) 깊이: 참조 편집 띠가 바깥 참조부터 고른 단계까지 「A > B」(442차가 고침 — 전에는 고른 단계 이름 하나라 블록 안 블록을 고치는 동안 바깥 참조가
 *     화면 어디에도 없었다). 블록 편집기는 겹치지 않는다(다른 블록을 열면 앞 편집기를 닫음 — 깊이 늘 하나).
 * 마) 위치 글 원문이 사전 넷에 있다.
 * 바) CI Node 판(442차 (B) — NC 320차 꼴): .nvmrc(22) 하나, 워크플로 setup-node 일곱이 모두 같은 작업의 checkout 뒤에서 node-version-file: .nvmrc로 읽고,
 *     src·tests·tools·scripts·site·워크플로에 Node 23·24에만 있는 것을 쓰지 않는다(로컬 24 ↔ CI 22 틈).
 * 진짜 시작 길(src/editor.ts startEditor — navorder440·reentry372 꼴 가짜: 화면·엔진·글꼴). 어긴 것 목록 전체를 메시지로 낸다.
 * 파일 끝에 가짜·감싼 것을 되돌린다(공용 규칙 18·19번 — 남은 앱 시계는 setupFiles가 비운다).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { docTitle } from '../../src/app/filetext';
import * as refedit from '../../src/app/refedit';
import { RefEditBar } from '../../src/app/refedit-ui';
import { closeMenu } from '../../src/app/ui/dom';
import type { Shell } from '../../src/app/ui/shell';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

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
    override el = { title: '', addEventListener() {}, removeEventListener() {}, contains: () => false, getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }) };
    aiming = false;
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  class SampleEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: { ms: 0 } };
    }
    // 공간 그리기(배치 탭·블록 편집기)는 곧바로 끝난다 — 장면은 짓지 않는다(addScene 가짜, reentry372 꼴)
    override async build(): Promise<never> {
      return {} as never;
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
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

const ROOT = process.cwd();
const SELF = 'tests/app/location442.test.ts';
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
/** 도면 글 표시(ft — 방향 고립 두 글자)를 빼고 빈칸을 모은 글 */
const ISO = new RegExp(`[${String.fromCharCode(0x2068)}${String.fromCharCode(0x2069)}]`, 'g');
const text = (e: Element | null | undefined): string => (e?.textContent ?? '').replace(ISO, '').replace(/\s+/g, ' ').trim();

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
const shell = (): Shell => app.ui as unknown as Shell;
const q = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel);
const all = (sel: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(sel)];
const sample = (): ArrayBuffer => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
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
  await quiet();
  expect(await app.openFile('location442.dxf', sample(), 'sample'), '견본 도면 열기').toBeTruthy();
  await quiet();
});

afterAll(async () => {
  if (app) {
    closeMenu();
    app.cancel(true);
    shell().mobile?.setMode('edit');
    for (const t of [...document.querySelectorAll('.toast')]) t.remove();
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  document.getElementById('re-style')?.remove();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  frames.clear();
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

// ---------------------------------------------------------------------------
// 가)·다) 실제 앱 — 지금 자리가 접근 이름·상태로 닿는다
// ---------------------------------------------------------------------------

describe('442차 위치 알림 — 가)·다) 실제 앱', () => {
  it('창 제목·도면 탭·배치 탭·뷰포트 안·블록 편집기·리본·팔레트·명령·상태 단추·보기 모드·시작 화면이 지금 자리를 알린다', async () => {
    const fails: string[] = [];
    const st = app.active!;
    const name = st.saveName;
    const cur = () => all('.filetab-open[aria-current="true"]');
    const sel = () => all('.layouttabs [role="tab"][aria-selected="true"]');
    const space = () => all('.statusbar .status-text').map(text).filter(Boolean);
    const title = (step: string) => {
      if (document.title !== docTitle(name)) fails.push(`${step}: 창 제목 「${document.title}」(바람 ${docTitle(name)})`);
    };

    // 도면 연 화면(모형)
    title('모형');
    if (cur().length !== 1 || text(cur()[0]) !== name || cur()[0]?.id !== 'filetab-current') fails.push(`도면 탭 aria-current ${cur().map(text).join('·') || '없음'}(바람 ${name} 하나 — id filetab-current)`);
    if (q('.filetabs')?.getAttribute('aria-label') !== '열린 도면 목록') fails.push('도면 탭 줄 이름(열린 도면 목록) 없음');
    if (q('.layouttabs')?.getAttribute('role') !== 'tablist') fails.push('배치 탭 줄이 tablist가 아님');
    if (sel().length !== 1 || sel()[0]?.dataset.layout !== MODEL_SPACE || sel()[0]?.id !== 'layouttab-current') fails.push(`모형: 고른 배치 탭 ${sel().map((b) => b.dataset.layout).join('·') || '없음'}(바람 모형 하나 — id layouttab-current)`);
    if (!space().includes('모형')) fails.push(`모형: 상태 막대 ${space().join('·')}(바람 「모형」)`);
    const rib = all('.ribbon-tab[aria-selected="true"]');
    if (rib.length !== 1 || !rib[0]!.classList.contains('active')) fails.push(`리본 탭 aria-selected ${rib.length}개(바람 보이는 고른 탭 하나)`);

    // 종이 배치마다 — 고른 탭·상태 글·창 제목, 첫 배치에서 뷰포트 안(MSPACE)
    const paper = st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE);
    if (paper.length < 2) fails.push(`견본 도면의 종이 배치 ${paper.length}개(둘 — 시험 전제)`);
    let entered = false;
    for (const l of paper) {
      const key = tableKey(l.blockName);
      if (!(await app.trySetSpace(l.blockName))) {
        fails.push(`배치 ${l.name}로 바꾸지 못함(시험 전제)`);
        continue;
      }
      await quiet();
      const s = sel();
      if (s.length !== 1 || s[0]?.dataset.layout !== key || s[0]?.id !== 'layouttab-current') fails.push(`배치 ${l.name}: 고른 탭 ${s.map((b) => b.dataset.layout).join('·') || '없음'}(바람 ${key})`);
      if (!space().includes(`배치: ${l.name}`)) fails.push(`배치 ${l.name}: 상태 막대 ${space().join('·')}`);
      title(`배치 ${l.name}`);
      if (entered) continue;
      await app.run('MSPACE');
      await quiet();
      if (!st.msVp) continue;
      entered = true;
      if (!space().includes(`배치: ${l.name} · 모형 공간(뷰포트)`)) fails.push(`뷰포트 안: 상태 막대 ${space().join('·')}(바람 「배치: ${l.name} · 모형 공간(뷰포트)」)`);
      const s2 = sel();
      if (s2.length !== 1 || s2[0]?.dataset.layout !== key) fails.push(`뷰포트 안: 고른 배치 탭 ${s2.map((b) => b.dataset.layout).join('·') || '없음'}(바람 ${key} — 배치 그대로)`);
      app.exitViewport(st);
      await quiet();
      if (st.msVp || !space().includes(`배치: ${l.name}`)) fails.push(`뷰포트에서 나온 뒤: 상태 막대 ${space().join('·')}`);
    }
    if (!entered) fails.push('뷰포트 안(MSPACE)에 들어가지 못함(시험 전제)');
    await app.setSpace(MODEL_SPACE);
    await quiet();

    // 블록 편집기 — 배치 탭 자리의 이름 줄(캔버스 설명이 읽는 id)·상태 글, 창 제목은 파일 그대로. 겹치지 않는다(다른 블록을 열면 앞 편집기를 닫음)
    for (const blk of ['M8_BOLT', '_ARCHTICK']) {
      if (!(await app.openBlockEditor(blk))) {
        fails.push(`블록 편집기 ${blk}를 열지 못함(시험 전제 — 견본 블록)`);
        continue;
      }
      await quiet();
      const label = q('#layouttab-current');
      if (text(label) !== `블록 편집기: ${blk}`) fails.push(`블록 편집기 ${blk}: 이름 줄 「${text(label)}」`);
      if (q('.layouttabs')?.hasAttribute('role')) fails.push(`블록 편집기 ${blk}: 이름 줄에 tablist 남음`);
      if (!space().includes(`블록 편집기: ${blk}`)) fails.push(`블록 편집기 ${blk}: 상태 막대 ${space().join('·')}`);
      if (st.blockEdit?.name !== blk || all('.blockedit-label').length !== 1) fails.push(`블록 편집기 ${blk}: 편집기 ${st.blockEdit?.name ?? '없음'}·이름 줄 ${all('.blockedit-label').length}개(겹치지 않음 — 하나)`);
      title(`블록 편집기 ${blk}`);
    }
    await app.closeBlockEditor(true);
    await quiet();
    if (st.blockEdit || sel().length !== 1 || sel()[0]?.dataset.layout !== MODEL_SPACE) fails.push(`블록 편집기를 닫은 뒤: 편집기 ${st.blockEdit?.name ?? '없음'}·고른 탭 ${sel().map((b) => b.dataset.layout).join('·') || '없음'}`);

    // 팔레트 탭
    (shell() as unknown as { openPalette(t: string): void }).openPalette('layers');
    await quiet();
    if (all('.palette-tab[aria-selected="true"]').length !== 1) fails.push(`팔레트 탭 aria-selected ${all('.palette-tab[aria-selected="true"]').length}개(바람 하나)`);

    // 명령 진행 중 — 기록(log)의 「명령: LINE」, 물음은 입력 칸 설명
    void app.run('LINE');
    await quiet();
    const hist = q('.cmd-history');
    if (hist?.getAttribute('role') !== 'log' || !text(hist).includes('명령: LINE')) fails.push(`명령 중: 기록 ${hist?.getAttribute('role') ?? '없음'} 「${text(hist).slice(-60)}」(바람 log에 「명령: LINE」)`);
    const input = q('.cmd-input');
    const prompt = document.getElementById(input?.getAttribute('aria-describedby') ?? '');
    if (!text(prompt)) fails.push('명령 중: 물음 글이 입력 칸 설명(aria-describedby)에 없음');
    app.cancel();
    await quiet();

    // 상태 막대 켬/끔 단추
    const pressed = all('.statusbar [aria-pressed]');
    if (pressed.length < 5 || pressed.some((b) => !/^(true|false)$/.test(b.getAttribute('aria-pressed') ?? ''))) fails.push(`상태 단추 aria-pressed ${pressed.length}개(다섯 넘게 — true·false)`);

    // 휴대폰 보기 모드 — 보기 도구 띠·반대 모드 단추 이름, 도면 탭·배치 탭 그대로
    shell().mobile.setMode('view');
    await quiet();
    if (!q('#app')?.classList.contains('view-mode')) fails.push('보기 모드가 아님(시험 전제)');
    const vb = q('.viewbar');
    if (vb?.getAttribute('role') !== 'toolbar' || vb.getAttribute('aria-label') !== '보기 도구') fails.push('보기 모드: 보기 도구 띠 이름 없음');
    if (q('.mode-btn.view-only')?.getAttribute('aria-label') !== '편집 화면으로') fails.push('보기 모드: 반대 모드 단추 이름(편집 화면으로) 없음');
    if (cur().length !== 1 || sel().length !== 1) fails.push(`보기 모드: 지금 도면 탭 ${cur().length}·고른 배치 탭 ${sel().length}(바람 하나씩)`);
    shell().mobile.setMode('edit');
    await quiet();

    // 시작 화면 — 「시작」 탭이 지금 탭, 창 제목에 파일 이름 없음; 돌아오면 다시 파일
    app.activate(null);
    await quiet();
    if (cur().length !== 1 || text(cur()[0]) !== '시작') fails.push(`시작 화면: 지금 탭 ${cur().map(text).join('·') || '없음'}(바람 시작)`);
    if (document.title.includes(name)) fails.push(`시작 화면: 창 제목에 파일 이름 남음 「${document.title}」`);
    app.activate(st);
    await quiet();
    title('다시 도면');
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 깊이 — 참조 편집 띠
// ---------------------------------------------------------------------------

describe('442차 위치 알림 — 나) 깊이', () => {
  it('참조 편집 띠가 바깥 참조부터 고른 단계까지 「A > B」를 보인다(블록 안 블록·외부 참조 안 블록), 블록 편집기는 겹치지 않는다', () => {
    const fails: string[] = [];
    type Lv = { label: string; chain: readonly { def: { name: string } }[] };
    const pathOf = (refedit as unknown as Record<string, unknown>).refEditPath as ((lv: Lv) => string) | undefined;
    const lv = (label: string, ...names: string[]): Lv => ({ label, chain: names.map((n) => ({ def: { name: n } })) });
    const cases: [Lv, string][] = [
      [lv('OUTER442', 'OUTER442'), 'OUTER442'],
      [lv('INNER442', 'OUTER442', 'INNER442'), 'OUTER442 > INNER442'],
      [lv('DEEP442', 'OUTER442', 'INNER442', 'DEEP442'), 'OUTER442 > INNER442 > DEEP442'],
      [lv('XR442|B', 'XR442', 'B'), 'XR442 > XR442|B'],
    ];
    if (typeof pathOf !== 'function') fails.push('refedit.ts에 깊이 조각 함수 refEditPath 없음 — 띠는 고른 단계 이름 하나(바깥 참조가 화면 어디에도 없음)');
    else for (const [l, want] of cases) if (pathOf(l) !== want) fails.push(`${want}: 「${pathOf(l)}」`);
    // 진짜 띠(RefEditBar)에 경로를 넣어 보이는 글·toolbar 이름·번역 밖 칸
    const host = document.body.appendChild(document.createElement('div'));
    const bar = new RefEditBar({ view: { el: host } } as unknown as App, { add() {}, remove() {}, save() {}, discard() {} });
    bar.set(typeof pathOf === 'function' ? pathOf(cases[1]![0]) : 'INNER442', 3, true);
    const el = host.querySelector('.re-bar');
    if (el?.getAttribute('role') !== 'toolbar' || el.getAttribute('aria-label') !== '참조 편집') fails.push('띠 toolbar 이름(참조 편집) 없음');
    const t = host.querySelector('.re-bar .t');
    if (text(t) !== '참조 편집: OUTER442 > INNER442 · 작업 세트 3개') fails.push(`띠 글 「${text(t)}」(바람 「참조 편집: OUTER442 > INNER442 · 작업 세트 3개」)`);
    if (t?.querySelector('b')?.getAttribute('translate') !== 'no') fails.push('경로 칸이 번역 밖(translate=no)이 아님');
    bar.dispose();
    host.remove();
    // 진짜 길: 세션 띠 글은 그 경로(refreshBar), 세션 경로 게터
    const src = read('src/app/refedit.ts');
    if (!src.includes("bar.set(sess?.path ?? ''")) fails.push('refreshBar가 띠에 세션 경로(sess.path)를 넣지 않음');
    if (!/get path\(\): string \{\s*return refEditPath\(this\.level\);/.test(src)) fails.push('세션 경로 게터(get path — refEditPath(this.level)) 없음');
    // 블록 편집기는 겹치지 않는다 — 다른 블록을 열면 앞 편집기를 닫는다(깊이 늘 하나 — 빵 부스러기 줄이 필요 없다)
    if (!read('src/app/app.ts').includes('if (st.blockEdit) await this.closeBlockEditor(true);')) fails.push('블록 편집기를 열 때 앞 편집기를 닫는 줄 없음(겹치면 깊이 표시가 필요)');
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('마) 위치 글 원문이 사전 넷(en·ja·zh-CN·de)에 있다', () => {
    const fails: string[] = [];
    const KEYS = ['모형', '배치: {0}', '배치: {0} · 모형 공간(뷰포트)', '블록 편집기: {0}', '블록 편집기: {0}. 끝내려면 BCLOSE를 입력하십시오.', '참조 편집', '참조 편집:', '· 작업 세트 {0}개', '명령: {0}', '시작', '열린 도면 목록', '보기 도구', '편집 화면으로', '휴대폰 보기 모드로'];
    for (const l of ['en', 'ja', 'zh-CN', 'de']) {
      const d = JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>;
      for (const k of KEYS) if (!d[k]) fails.push(`${l}: 「${k}」 없음`);
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 바) CI Node 판(442차 (B))
// ---------------------------------------------------------------------------

describe('442차 (B) Node 판 한곳에서', () => {
  it('.nvmrc(22) 하나, 워크플로 setup-node 일곱이 모두 같은 작업의 checkout 뒤에서 node-version-file: .nvmrc로 읽는다(node-version 직접 0, checkout sparse·path 0)', () => {
    const fails: string[] = [];
    let nvmrc = '';
    try {
      nvmrc = read('.nvmrc').trim();
    } catch {
      fails.push('.nvmrc 없음');
    }
    if (nvmrc && nvmrc !== '22') fails.push(`.nvmrc 「${nvmrc}」(바람 22 — 판을 올리지 않음)`);
    const dir = join(ROOT, '.github/workflows');
    let setups = 0;
    for (const f of readdirSync(dir).filter((n) => /\.ya?ml$/.test(n)).sort()) {
      const lines = readFileSync(join(dir, f), 'utf8').split('\n');
      lines.forEach((l, i) => {
        if (/^\s*node-version:/.test(l)) fails.push(`${f}:${i + 1} node-version 직접(.nvmrc로)`);
      });
      const jobsAt = lines.findIndex((l) => /^jobs:\s*$/.test(l));
      const jobs = lines.map((l, i) => (i > jobsAt && /^ {2}[\w-]+:\s*$/.test(l) ? i : -1)).filter((i) => i >= 0);
      jobs.forEach((at, j) => {
        const where = `${f} ${lines[at]!.trim()}`;
        const body = lines.slice(at + 1, jobs[j + 1]);
        const heads = body.map((l, i) => (/^ {6}- /.test(l) ? i : -1)).filter((i) => i >= 0);
        // undefined = 이 작업에 아직 checkout 없음, null = 조건 없는 checkout
        let checkoutIf: string | null | undefined;
        heads.forEach((h, k) => {
          const t = body.slice(h, heads[k + 1]).join('\n');
          const m = /^ {6}- if: (.+)$|^ {8}if: (.+)$/m.exec(t);
          const cond = m ? (m[1] ?? m[2])!.trim() : null;
          if (/uses: actions\/checkout@/.test(t)) {
            checkoutIf = cond;
            if (/sparse-checkout|^\s+path:/m.test(t)) fails.push(`${where}: checkout에 sparse·path(.nvmrc가 뿌리에 없을 수 있음)`);
          }
          if (!/uses: actions\/setup-node@/.test(t)) return;
          setups++;
          if (checkoutIf === undefined) fails.push(`${where}: setup-node가 checkout 앞(.nvmrc를 읽지 못함)`);
          else if (checkoutIf !== cond) fails.push(`${where}: setup-node 조건 「${cond}」 ↔ checkout 조건 「${checkoutIf}」`);
          if (!/^ {10}node-version-file: \.nvmrc\s*$/m.test(t)) fails.push(`${where}: node-version-file: .nvmrc 없음`);
        });
      });
    }
    if (setups !== 7) fails.push(`setup-node ${setups}개(바람 7 — seo-check 1·mobile-validation 3·deploy 3)`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('src·tests·tools·scripts·site·워크플로에 Node 23·24에만 있는 것을 쓰지 않는다(로컬 24 ↔ CI 22 틈 — 이터레이터 도우미·type stripping·require(esm)은 22에도 있음)', () => {
    const fails: string[] = [];
    const NEWER = ['RegExp.escape', 'Float16Array', 'Error.isError', 'Promise.try', 'Math.sumPrecise', 'process.features.typescript', 'URLPattern', 'Atomics.pause', 'Uint8Array.fromBase64', 'Uint8Array.fromHex', '.toBase64(', 'DisposableStack', 'Intl.DurationFormat', 'Iterator.concat'];
    // 명시적 자원 관리(using)·정규식 수정자((?i:…)) 문법
    const SYNTAX = [/^\s*(?:await\s+)?using\s+[A-Za-z_$]/m, /\(\?[-ims]+:/];
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) => {
        if (n === 'node_modules') return [];
        const p = join(d, n);
        return statSync(p).isDirectory() ? walk(p) : /\.(ts|mts|cts|mjs|cjs|js|ya?ml|sh)$/.test(n) ? [p] : [];
      });
    let seen = 0;
    for (const top of ['src', 'tests', 'tools', 'scripts', 'site', '.github'])
      for (const f of walk(join(ROOT, top))) {
        const name = relative(ROOT, f).split('\\').join('/');
        if (name === SELF) continue;
        seen++;
        const t = readFileSync(f, 'utf8');
        for (const w of NEWER) if (t.includes(w)) fails.push(`${name}: ${w}`);
        for (const re of SYNTAX) if (re.test(t)) fails.push(`${name}: ${re.source}`);
      }
    if (seen < 500) fails.push(`훑은 파일 ${seen}개(시험 전제 — 500 넘게)`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});
