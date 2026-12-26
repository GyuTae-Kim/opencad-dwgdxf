// @vitest-environment jsdom
/**
 * 453차 (A): 값 위젯 감사(WCAG 4.1.2 이름·역할·값 — A, NC 331·STEP 342·SKP 345차와 같은 주제). 표는 docs/CHANGELOG.md 453차 절.
 * 앱의 값 위젯은 도면 비교 설정 창(⚙ 설정)의 여백 막대(range 1~25 — COMPARERCMARGIN, 도면 대각선 × 값/1000)와 허용 오차 숫자 칸
 * (number 0~14 — COMPARETOLERANCE, 소수점 자릿수) 둘뿐이다. 대화 상자·특성 판·도면층 상태의 숫자 칸은 글 칸(type=text·inputmode)이라 글 그대로 읽히고,
 * 여는 중·인쇄 진행 막은 역할 없는 그림 막대 + 글(진행 막대 역할로 드러낼지는 판단 거리).
 * 실제 앱(견본 도면 둘 — -COMPARE)에서:
 *  ① 막대의 접근 값(aria-valuetext)이 옆에 보이는 값 글과 같다(453차가 고침 — 전에는 값 글이 없어 낭독기가 날 수나 백분율로 읽었다)
 *  ② 값 글은 숫자뿐(한글 0 — 다섯 언어 같음), 두 칸의 접근 이름(여백·허용 오차)은 사전 넷에 있다
 *  ③ 끌어 옮기면 aria-valuetext가 값 글과 함께 바뀌고(실제로 바뀐 속성만 센다 — 같은 값을 다시 넣은 것은 셈 밖) 놓은 뒤 다시 채운 창에서도 같다
 *  ④ 값 바뀜을 알림 영역(aria-live·status·log·alert)으로 알리지 않는다
 *  ⑤ 키(막대: 화살표·PageUp/Down·Home·End, 숫자 칸: 위·아래)로 옮기면 앱 변수가 그 값이 되고 초점이 같은 자리 칸에 남는다(453차가 고침 — 전에는 값이 바뀌면
 *     창을 통째로 다시 채우며 초점이 문서로 빠져 한 걸음 뒤 키가 더 듣지 않았다)
 * 진짜 시작 길(src/editor.ts startEditor — closeleak374 꼴 가짜: 화면·엔진·글꼴). 어긴 것 목록 전체를 메시지로 낸다.
 * 파일 끝에 비교를 닫고 변수·가짜·감싼 것을 되돌린다(공용 규칙 18·19번 — 남은 앱 시계는 setupFiles가 비운다).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { activeCompare, closeCompare } from '../../src/app/compare';
import { getCompareVar, setCompareVars } from '../../src/app/compare-vars';
import type { DocState } from '../../src/app/docstate';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 진짜 화면처럼 도면 칸에 붙는 el(비교 도구막대·설정 창이 여기 붙고 초점을 받는다)과 비교가 부르는 그리기 틀
  class PopView extends FakeView {
    glCanvas = document.createElement('canvas');
    override renderer = {
      upload: () => ({}),
      dispose(): void {},
      hideEntities(): void {},
      hideEntity(): void {},
      setImage(): void {},
      hasImage: () => false,
    };
    constructor(parent: HTMLElement) {
      super(parent);
      const el = document.createElement('div');
      el.getBoundingClientRect = () => ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0, toJSON: () => ({}) });
      parent.append(el);
      this.el = el as never;
    }
    setLoadPreview(): void {}
    renderGL(): void {}
  }
  return { ...(await orig<object>()), CadView: PopView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 빈 표시 목록의 장면(closeleak374 꼴)
  const scene = () => ({
    list: { chunks: [], glyphs: {}, entities: [], minX: 0, minY: 0, maxX: 100, maxY: 100, xlines: [], xlineHandles: [] },
    styles: [],
    layers: [],
    layerIndex: [],
    warnings: [],
    ms: 0,
  });
  class SceneEngine extends FakeEngine {
    async open(_name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readDxf(new Uint8Array(data)), readMs: 0, model: scene() };
    }
    async adopt(): Promise<never> {
      throw new Error('adopt');
    }
    override build(): Promise<never> {
      return Promise.resolve(scene()) as never;
    }
    async save(): Promise<never> {
      throw new Error('save');
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: SceneEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pwa-app', async (orig) => ({ ...(await orig<object>()), installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
const frames: FrameRequestCallback[] = [];
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.length; i++) for (const f of frames.splice(0)) f(0);
}
async function quiet(): Promise<void> {
  await settle();
  flushFrames();
  await settle();
}
const sample = (): ArrayBuffer => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};

let app: App;
let orig: { margin: string | number; tol: string | number } | null = null;
const pop = () => document.querySelector<HTMLElement>('.cmp-pop');
const slider = () => pop()?.querySelector<HTMLInputElement>('input[type="range"]') ?? null;
const spin = () => pop()?.querySelector<HTMLInputElement>('input[type="number"]') ?? null;
/** 막대 옆에 보이는 값 글 */
const shownOf = (el: HTMLInputElement | null) => el?.parentElement?.querySelector('.val')?.textContent ?? '';
const desc = (el: Element | null) =>
  !el ? '없음' : el === document.body ? '문서(body)' : `${el.tagName.toLowerCase()}${el.getAttribute('aria-label') ? ` 「${el.getAttribute('aria-label')}」` : ''}${el.isConnected ? '' : '(문서 밖)'}`;
const WIDGETS = 'input[type="range"], input[type="number"], [role="slider"], [role="spinbutton"], [role="progressbar"], [role="meter"], progress, meter';
const widgets = () =>
  [...document.querySelectorAll<HTMLElement>(WIDGETS)].map((e) => `${e.getAttribute('type') ?? e.getAttribute('role') ?? e.tagName.toLowerCase()} ${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('min')}~${e.getAttribute('max')}/${e.getAttribute('step')}`);
const LIVE = '[aria-live]:not([aria-live="off"]), [role="status"], [role="log"], [role="alert"]';
const num = (name: string) => Number(getCompareVar(name));

/** 마디마다 옛 값 → 다음 옛 값 → 지금 값 차례에서 aria-valuetext가 실제로 바뀐 번 수(같은 값을 다시 넣은 것은 셈 밖) */
function realChanges(recs: MutationRecord[]): number {
  const seq = new Map<Node, (string | null)[]>();
  for (const r of recs) seq.set(r.target, [...(seq.get(r.target) ?? []), r.oldValue]);
  let n = 0;
  for (const [t, olds] of seq) {
    const vals = [...olds, (t as Element).getAttribute('aria-valuetext')];
    for (let i = 1; i < vals.length; i++) if (vals[i] !== vals[i - 1]) n++;
  }
  return n;
}

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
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
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
  patch(globalThis, 'cancelAnimationFrame', () => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
  orig = { margin: getCompareVar('COMPARERCMARGIN'), tol: getCompareVar('COMPARETOLERANCE') };
  const A = (await app.openFile('a453.dxf', sample(), 'sample')) as DocState;
  const B = (await app.openFile('b453.dxf', sample(), 'sample')) as DocState;
  expect(A && B, '견본 도면 둘 열기').toBeTruthy();
  for (const d of [A, B, A]) app.activate(d);
  await quiet();
  await app.run('-COMPARE', 'b453.dxf');
  await quiet();
  expect(activeCompare()?.st, 'A를 B와 비교 중(시험 전제)').toBe(A);
});

afterAll(async () => {
  if (app) {
    closeCompare();
    if (orig) setCompareVars({ COMPARERCMARGIN: orig.margin, COMPARETOLERANCE: orig.tol });
    app.cancel(true);
    for (const d of [...app.docs]) await app.close(d, true);
    await quiet();
  }
  document.getElementById('cmp-style')?.remove();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  frames.length = 0;
  vi.restoreAllMocks();
  for (const u of undo.splice(0).reverse()) u();
});

// ---------------------------------------------------------------------------
// 실제 앱 — 비교 설정 창의 값 위젯
// ---------------------------------------------------------------------------

describe('453차 값 위젯 — 실제 앱(도면 비교 설정 창)', () => {
  it('표: 문서 안 값 위젯은 설정 창을 열기 전 0, 연 뒤 여백 막대(1~25/1)·허용 오차 숫자 칸(0~14/1) 둘뿐', async () => {
    expect(widgets(), '설정 창을 열기 전(도면 둘·비교 도구막대·팔레트·명령행)').toEqual([]);
    const gear = document.querySelector<HTMLButtonElement>('.cmp-bar button[title="비교 설정"]');
    expect(gear, '비교 도구막대의 ⚙ 설정 단추(시험 전제)').toBeTruthy();
    gear!.click();
    await quiet();
    expect(pop(), '비교 설정 창(시험 전제)').toBeTruthy();
    expect(widgets()).toEqual(['range 여백 1~25/1', 'number 허용 오차 0~14/1']);
  });

  it('①·②·④ 막대의 접근 값 = 보이는 값 글(숫자뿐), 접근 이름은 사전 넷에, 값 위젯·진행 막은 알림 영역 밖', () => {
    const fails: string[] = [];
    const s = slider();
    const vt = s?.getAttribute('aria-valuetext') ?? null;
    if (!s || !shownOf(s)) fails.push('① 여백 막대·값 글 없음(시험 전제)');
    else if (vt !== shownOf(s) || vt !== s.value) fails.push(`① 여백 막대 aria-valuetext 「${vt ?? '없음'}」 ≠ 보이는 값 글 「${shownOf(s)}」(값 ${s.value}) — 낭독기가 날 수·백분율로 읽는다`);
    if (vt !== null && /[가-힣]/.test(vt)) fails.push(`② 값 글에 한글 「${vt}」(숫자뿐이어야 다섯 언어 같음)`);
    if (spin()?.value !== String(num('COMPARETOLERANCE'))) fails.push(`① 허용 오차 칸 값 ${spin()?.value ?? '없음'}(바람 ${num('COMPARETOLERANCE')})`);
    for (const l of ['en', 'ja', 'zh-CN', 'de']) {
      const d = JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>;
      for (const k of ['여백', '허용 오차', '허용 오차(소수점 자릿수)', '비교 설정']) if (!d[k]) fails.push(`② ${l}: 「${k}」 없음`);
    }
    const parts: [string, Element | null | undefined][] = [
      ['여백 막대', s],
      ['값 글', s?.parentElement?.querySelector('.val')],
      ['허용 오차 칸', spin()],
      ['여는 중·인쇄 진행 막', document.querySelector('.busy-box')],
    ];
    for (const [name, el] of parts) {
      if (!el) fails.push(`④ ${name} 없음(시험 전제)`);
      else if (el.closest(LIVE)) fails.push(`④ ${name}이 알림 영역 안(${desc(el.closest(LIVE))}) — 값이 바뀔 때마다 읽힌다`);
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('③ 끌어 옮기면 aria-valuetext가 값 글과 함께 한 번씩 바뀌고, 놓은 뒤 다시 채운 창에서도 그 값', async () => {
    const fails: string[] = [];
    const s0 = slider()!;
    const mo = new MutationObserver(() => {});
    mo.observe(pop()!, { subtree: true, attributes: true, attributeFilter: ['aria-valuetext'], attributeOldValue: true });
    for (const v of [9, 13]) {
      s0.value = String(v);
      s0.dispatchEvent(new Event('input', { bubbles: true }));
      const n = realChanges(mo.takeRecords());
      if (n !== 1) fails.push(`③ 끌어 ${v}: aria-valuetext가 실제로 바뀐 번 ${n}(바람 1)`);
      const vt = s0.getAttribute('aria-valuetext');
      if (vt !== String(v) || shownOf(s0) !== String(v)) fails.push(`③ 끌어 ${v}: aria-valuetext 「${vt ?? '없음'}」·값 글 「${shownOf(s0)}」(바람 둘 다 ${v} — 낡은 값)`);
    }
    // 놓으면(change) 앱 변수가 바뀌고 비교 세션이 도구막대를 고쳐 창을 다시 채운다
    s0.dispatchEvent(new Event('change', { bubbles: true }));
    await quiet();
    mo.disconnect();
    const s1 = slider();
    if (num('COMPARERCMARGIN') !== 13) fails.push(`③ 놓은 뒤 앱 변수 ${num('COMPARERCMARGIN')}(바람 13)`);
    if (s1?.value !== '13' || s1.getAttribute('aria-valuetext') !== '13' || shownOf(s1) !== '13')
      fails.push(`③ 다시 채운 창: 막대 값 ${s1?.value ?? '없음'}·aria-valuetext 「${s1?.getAttribute('aria-valuetext') ?? '없음'}」·값 글 「${shownOf(s1)}」(바람 모두 13)`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('⑤ 키로 옮기면 앱 변수가 그 값이 되고 초점이 같은 자리 칸에 남는다(막대 여덟 키·숫자 칸 위·아래)', async () => {
    const fails: string[] = [];
    /** 브라우저가 키로 값을 옮긴 꼴 — jsdom은 키로 막대·숫자 칸을 옮기지 않아 시험이 같은 값·사건을 낸다 */
    const press = (el: HTMLInputElement, key: string, want: number) => {
      const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      el.dispatchEvent(ev);
      if (ev.defaultPrevented) fails.push(`⑤ ${el.getAttribute('aria-label')} ${key}: 앱이 키의 기본 동작(값 옮김)을 막음`);
      el.value = String(want);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const KEYS: [string, (v: number) => number][] = [
      ['ArrowRight', (v) => v + 1],
      ['ArrowUp', (v) => v + 1],
      ['PageUp', (v) => v + 5],
      ['ArrowLeft', (v) => v - 1],
      ['ArrowDown', (v) => v - 1],
      ['PageDown', (v) => v - 5],
      ['End', () => 25],
      ['Home', () => 1],
    ];
    let el = slider()!;
    el.focus();
    for (const [key, to] of KEYS) {
      const want = to(Number(el.value));
      press(el, key, want);
      await quiet();
      const now = slider();
      if (num('COMPARERCMARGIN') !== want) fails.push(`⑤ 막대 ${key}: 앱 변수 ${num('COMPARERCMARGIN')}(바람 ${want})`);
      if (document.activeElement !== now) fails.push(`⑤ 막대 ${key}: 초점이 ${desc(document.activeElement)}(바람 다시 채운 창의 여백 막대 — 다음 키가 들어야)`);
      if (now?.value !== String(want) || now.getAttribute('aria-valuetext') !== String(want)) fails.push(`⑤ 막대 ${key}: 값 ${now?.value ?? '없음'}·aria-valuetext 「${now?.getAttribute('aria-valuetext') ?? '없음'}」(바람 ${want})`);
      el = now ?? el;
      // 고치기 전 꼴에서도 다음 키를 이어 보려고 초점을 다시 둔다(어김은 위에서 이미 셈)
      if (document.activeElement !== el) el.focus();
    }
    let box = spin()!;
    box.focus();
    for (const [key, d] of [['ArrowUp', 1], ['ArrowDown', -1]] as const) {
      const want = Number(box.value) + d;
      press(box, key, want);
      // 허용 오차는 다시 비교(비교 중… 뒤 끝)를 거쳐 창을 다시 채운다
      await vi.waitFor(
        () => {
          flushFrames();
          if (activeCompare()?.busy || num('COMPARETOLERANCE') !== want) throw new Error(`다시 비교 중(앱 변수 ${num('COMPARETOLERANCE')} — 바람 ${want})`);
        },
        { timeout: 5000, interval: 10 },
      );
      await quiet();
      const now = spin();
      if (document.activeElement !== now) fails.push(`⑤ 허용 오차 ${key}: 초점이 ${desc(document.activeElement)}(바람 다시 채운 창의 허용 오차 칸)`);
      if (now?.value !== String(want)) fails.push(`⑤ 허용 오차 ${key}: 칸 값 ${now?.value ?? '없음'}(바람 ${want})`);
      box = now ?? box;
      if (document.activeElement !== box) box.focus();
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 소스 표 — 새 값 위젯이 생기면 ①~⑤를 보고 표를 고친다
// ---------------------------------------------------------------------------

describe('453차 값 위젯 — src/app 소스 표', () => {
  it('range 1·number 1(비교 설정), slider·spinbutton·progressbar·meter 역할과 aria-valuenow 0, aria-valuetext는 여백 막대 둘(만들 때·옮길 때), 대화 상자 숫자 칸은 글 칸', () => {
    const walk = (d: string): string[] =>
      readdirSync(join(ROOT, d)).flatMap((n) => {
        const p = `${d}/${n}`;
        return statSync(join(ROOT, p)).isDirectory() ? walk(p) : n.endsWith('.ts') ? [p] : [];
      });
    const SRC = walk('src/app').map((p) => [relative('.', p), read(p)] as const);
    const count = (re: RegExp) => {
      const out: Record<string, number> = {};
      for (const [f, t] of SRC) {
        const n = [...t.matchAll(re)].length;
        if (n) out[f] = n;
      }
      return out;
    };
    expect(SRC.length, 'src/app을 읽었다').toBeGreaterThan(200);
    expect(count(/type: 'range'/g), 'range 막대').toEqual({ 'src/app/compare-ui.ts': 1 });
    expect(count(/h\('input', \{ type: 'number'/g), 'number 칸').toEqual({ 'src/app/compare-ui.ts': 1 });
    expect(count(/role: '(?:slider|spinbutton|progressbar|meter)'|aria-valuenow|h\('(?:progress|meter)'/g), '값 역할·<progress>·<meter>').toEqual({
      // 790차: 여러 도면 바꾸기의 끝낸 몫 — 이름 「진행」이 있고, 백분율은 브라우저가 읽는다
      'src/app/batch-ui.ts': 1,
      // 791차: 여러 도면 비교의 끝낸 몫 — 위와 같다
      'src/app/compareset-ui.ts': 1,
      // 793차: 여러 도면 점검의 끝낸 몫 — 위와 같다
      'src/app/checkset-ui.ts': 1,
      // 795차: 보낼 묶음의 끝낸 몫 — 위와 같다
      'src/app/sendset-ui.ts': 1,
      // 797차: 모형에 든 도면의 끝낸 몫 — 위와 같다
      'src/app/modelsheets-ui.ts': 1,
      // 798차: 근거 PDF의 끝낸 몫 — 위와 같다
      'src/app/basis-ui.ts': 1,
      // 794차: 여러 도면 수량의 끝낸 몫 — 위와 같다
      'src/app/qtyset-ui.ts': 1,
      // 792차: 표제란 고치기의 끝낸 몫 — 위와 같다
      // 800차: 두 말 도면의 진행 막대(글은 상태 줄이 말한다)
      'src/app/wordset-ui.ts': 1,
      'src/app/titleset-ui.ts': 1,
      'src/app/reviseset-ui.ts': 1,
      // 808차: 기호를 찾는 동안의 끝낸 몫 — 이름 「진행」이 있다
      'src/app/symbolcount-ui.ts': 1,
      // 810차: 두른 자리를 채우는 동안의 끝낸 몫 — 이름 「진행」이 있다
      'src/app/parking-ui.ts': 1,
    });
    expect(count(/'aria-valuetext'/g), '값 글').toEqual({ 'src/app/compare-ui.ts': 2 });
    expect(read('src/app/ui/dom.ts'), '대화 상자 숫자 칸은 글 칸(inputmode decimal)').toContain("type: f.type === 'number' ? 'text' : 'text', inputmode: f.type === 'number' && !f.signed ? 'decimal' : undefined");
  });
});
