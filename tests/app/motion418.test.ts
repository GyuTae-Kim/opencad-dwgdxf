// @vitest-environment jsdom
/**
 * 418차: 움직임 줄이기 설정 견딤 감사(SKP 309·STEP 306·NC 296차와 같은 주제). 표는 docs/CHANGELOG.md 418차 절.
 * 전정 장애·멀미가 있는 사용자는 운영 체제 「동작 줄이기」를 켠다(prefers-reduced-motion: reduce — WCAG 2.3.3).
 * 가) 앱 CSS(src/styles.css·index.html 인라인·src 안 CSS 글)의 전환·애니메이션은 모두 맨 위 단계 동작 줄이기 덩이(*, ::before, ::after —
 *     transition-duration·animation-duration 0s !important)가 덮고, 덩이 밖에 그것을 이기는 !important 전환·애니메이션·smooth 굴림이 없다
 *     (418차가 고침 — 전에는 덩이가 없어 여는 중 진행 막대가 미끄러지며 늘고 시작 화면 놓기 칸 강조가 0.15초 번졌다).
 * 나) 스크립트 움직임: 확대 범위·창·이전 보기·가운데·배율·이동·명명된 보기(보기 링크)·찾기 결과·휠·트랙패드 핀치·손가락 끌기와 뗌·두 손가락 벌리기와 뗌이
 *     모두 한 번에 끝 자리로 가고, 그리기 요청은 한 번, 그 프레임은 다음 프레임을 요청하지 않는다(보간·관성 0 — 진짜 CadView).
 *     src에 behavior: 'smooth'·.animate( 0, requestAnimationFrame 자리는 표(한 번 그리기·그리기 일 나눔·따라가기)와 같다.
 * 다) 연 채 운영 체제 설정을 바꿔도(matchMedia change) 앱·화면은 동작 줄이기 질의에 듣개를 걸지 않는다(새 듣개 0 — CSS 미디어 질의가 바로 따른다).
 * 라) 도면을 연 뒤 가만히 두면 스스로 도는 프레임이 없다(깜박임·스스로 움직임 0).
 * 마) 켜지 않은 사용자의 움직임은 그대로: 덩이 밖 전환 값(0.15s)이 표와 같고, 보기 바꾸는 길의 끝 자리·프레임 셈이 켠 때와 같다.
 * 진짜 시작 길(src/editor.ts startEditor — zoominput392 꼴), 가짜 화면·글꼴·엔진. 보기 바꾸는 길은 진짜 CadView(vi.importActual — inputswitch391 꼴).
 * 시험마다 어긴 것을 모두 모아 한 번에 낸다. 파일 끝에 가짜(matchMedia·requestAnimationFrame·scrollIntoView 등)를 원래 서술자로 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { startEditor } from '../../src/editor';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

/** 그리기 틀(GL) 대신 아무것도 하지 않는 것(보기 바꾸는 길 시험의 진짜 CadView만 쓴다) */
const gl = vi.hoisted(() => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return { noop };
});
vi.mock('../../src/render/webgl', async (orig) => ({
  ...(await orig<object>()),
  GLRenderer: class {
    constructor() {
      return new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => gl.noop) });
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
  // 워커 대신 DXF 읽기로 문서를 돌려준다(zoominput392 꼴)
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
// 가) CSS 글 — 전환·애니메이션과 동작 줄이기 덩이
// ---------------------------------------------------------------------------

/** 움직임 속성(전환·애니메이션·굴림 꼴) */
const MOTION = /^(?:transition(?:-[a-z-]+)?|animation(?:-[a-z-]+)?|scroll-behavior)$/;
const REDUCE_MEDIA = /^@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)$/;

type Decl = { where: string; at: string[]; sel: string; prop: string; value: string };
/** CSS 글에서 움직임 속성 선언을 모은다(주석은 같은 길이 빈칸으로 지워 줄 번호를 지킨다) */
function motionDecls(file: string, text: string, lineBase = 0): Decl[] {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
  const lineAt = (k: number) => lineBase + css.slice(0, k).split('\n').length;
  const out: Decl[] = [];
  const stack: string[] = [];
  let start = 0;
  for (let k = 0; k < css.length; k++) {
    const c = css[k];
    if (c === '{') {
      stack.push(css.slice(start, k).trim().replace(/\s+/g, ' '));
      start = k + 1;
    } else if (c === '}') {
      const head = stack.pop() ?? '';
      if (!head.startsWith('@')) {
        let off = start;
        for (const part of css.slice(start, k).split(';')) {
          const i = part.indexOf(':');
          const prop = i > 0 ? part.slice(0, i).trim().toLowerCase() : '';
          if (MOTION.test(prop)) out.push({ where: `${file}:${lineAt(off + part.search(/\S/))}`, at: [...stack], sel: head, prop, value: part.slice(i + 1).trim().replace(/\s+/g, ' ') });
          off += part.length + 1;
        }
      }
      start = k + 1;
    }
  }
  return out;
}

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
function srcFiles(dir = 'src'): string[] {
  return (readdirSync(join(ROOT, dir), { recursive: true }) as string[])
    .filter((f) => f.endsWith('.ts'))
    .map((f) => `${dir}/${f.split('\\').join('/')}`)
    .sort();
}

/** 0s·0ms·0.01ms까지(사실상 바로) + !important */
function instantImportant(v: string | undefined): boolean {
  const m = /^(\d*\.?\d+)(m?s)\s*!important$/.exec((v ?? '').trim());
  return !!m && Number(m[1]) * (m[2] === 's' ? 1000 : 1) <= 0.01;
}

/**
 * 동작 줄이기 덩이 밖 전환·애니메이션 표(마 — 켜지 않은 사용자의 움직임은 이 값 그대로). 새 전환을 더하면 뜻(꾸밈·알림·진행)과
 * 동작 줄이기에서 어떻게 보이는지(덩이가 바로 끝냄 — 진행 표시는 움직이지 않는 꼴로 남는지)를 판단해 여기에 더한다.
 */
const KNOWN: Record<string, string> = {
  'src/styles.css .dropzone | transition: border-color 0.15s, background 0.15s': '꾸밈 — 시작 화면 놓기 칸 끌기·가리킴 강조(색만 바뀜). 동작 줄이기에서는 색이 바로 바뀐다',
  'src/styles.css .bar > div | transition: width 0.15s': '진행 — 여는 중 진행 막대(shell.ts busyBar). 동작 줄이기에서는 미끄러지지 않고 단계로 바로 채운다(진행 표시는 남는다)',
  'src/styles.css .bar > .unknown | animation: busy-slide 1.2s ease-in-out infinite alternate':
    '진행 — 얼마나 걸릴지 모르는 동안(714차) 오가는 조각. 동작 줄이기에서는 규칙째 빠져(no-preference 덩이 안) 멈춘 막대와 단계 글만',
};

describe('가·마) CSS 전환·애니메이션 — 동작 줄이기 덩이', () => {
  it('앱 CSS의 전환·애니메이션을 맨 위 단계 동작 줄이기 덩이가 모두 덮고, 덩이 밖 !important·smooth 굴림이 없으며, 켜지 않은 사용자의 값은 표 그대로', () => {
    const bad: string[] = [];
    const css = read('src/styles.css');
    const decls = motionDecls('src/styles.css', css);
    // index.html 인라인 style(소개 글)
    const html = read('index.html');
    for (const m of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) decls.push(...motionDecls('index.html', m[1]!, html.slice(0, m.index! + m[0].indexOf('>') + 1).split('\n').length - 1));
    // src 안 CSS 글(TS 글로 넣는 style — 글 편집기 등): 움직임 속성은 덩이가 덮지만 !important면 이긴다
    for (const f of srcFiles()) {
      const t = read(f);
      for (const m of t.matchAll(/(?:transition|animation)(?:-[a-z-]+)?\s*:[^;'"`}]*|@keyframes|scroll-behavior\s*:[^;'"`}]*/g)) {
        const line = t.slice(0, m.index).split('\n').length;
        decls.push({ where: `${f}:${line}`, at: [], sel: '(TS 글)', prop: m[0].split(':')[0]!.trim(), value: (m[0].split(':')[1] ?? '').trim() });
      }
    }
    const inReduce = (d: Decl) => d.at.some((a) => REDUCE_MEDIA.test(a));
    // 덮는 덩이: 맨 위 단계(@media 하나만 감쌈)의 *, ::before, ::after
    const cover = decls.filter((d) => d.where.startsWith('src/styles.css') && d.at.length === 1 && REDUCE_MEDIA.test(d.at[0]!));
    const sels = (d: Decl) => d.sel.split(',').map((s) => s.trim().replace(/^::?/, '::'));
    const universal = cover.filter((d) => ['*', '::before', '::after'].every((s) => sels(d).includes(s)));
    const get = (p: string) => universal.find((d) => d.prop === p)?.value;
    const covered = instantImportant(get('transition-duration')) && instantImportant(get('animation-duration'));
    if (!covered)
      bad.push(
        `동작 줄이기 덩이 없음 — 맨 위 단계 @media (prefers-reduced-motion: reduce) { *, ::before, ::after { transition-duration: 0s !important; animation-duration: 0s !important } }` +
          `(지금 transition-duration ${get('transition-duration') ?? '없음'}, animation-duration ${get('animation-duration') ?? '없음'})`,
      );
    const outside = decls.filter((d) => !inReduce(d));
    for (const d of outside) {
      const show = `${d.where} ${d.at.length ? `${d.at.join(' » ')} » ` : ''}${d.sel} { ${d.prop}: ${d.value} }`;
      if (/!important/.test(d.value)) bad.push(`${show} — 덩이 밖 !important 움직임이 동작 줄이기 덩이를 이김`);
      else if (d.prop === 'scroll-behavior') {
        if (/smooth/.test(d.value)) bad.push(`${show} — smooth 굴림(동작 줄이기 덩이에 scroll-behavior: auto !important를 더하거나 덩이 안에서만)`);
      } else if (!covered) bad.push(`${show} — 동작 줄이기에서도 움직임`);
    }
    // 마) 켜지 않은 사용자: 덩이 밖 전환·애니메이션이 표와 같다(값 그대로 — 고침은 덩이 안에서만)
    const keys = outside.filter((d) => d.prop !== 'scroll-behavior').map((d) => `${d.where.split(':')[0]} ${d.sel} | ${d.prop}: ${d.value}`);
    for (const k of keys) if (!(k in KNOWN)) bad.push(`표에 없는 전환·애니메이션 「${k}」 — 뜻(꾸밈·알림·진행)과 동작 줄이기에서 보이는 꼴을 판단해 KNOWN 표에`);
    for (const k of Object.keys(KNOWN)) if (!keys.includes(k)) bad.push(`표의 「${k}」가 CSS에 없음(켜지 않은 사용자의 움직임이 바뀜 — 고침은 덩이 안에서만)`);
    // 덩이는 움직임 속성만(색·크기·자리를 바꾸지 않는다 — 켜지 않은 사용자·도면 그리기 그대로)
    const blockBody = [...css.matchAll(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{([\s\S]*?)\}\s*\}/g)].map((m) => m[1]!);
    for (const b of blockBody)
      for (const p of b.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([a-z-]+)\s*:[^;{}]*;?/g)) if (!MOTION.test(p[1]!) && !/^(?:before|after)$/.test(p[1]!)) bad.push(`동작 줄이기 덩이에 움직임 밖 속성 ${p[1]}`);
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) src 글 — smooth·Web Animations·requestAnimationFrame 자리 표
// ---------------------------------------------------------------------------

/**
 * requestAnimationFrame 부름 자리(typeof 검사 뺌) — 418차 표. 여러 프레임에 걸친 화면 움직임은 0이다.
 * 새 자리를 더하면 한 번 그리기인지·여러 프레임에 걸친 움직임인지 판단하고, 움직임이면 동작 줄이기에서 한 번에 끝 자리로 가게 한 뒤 여기에 더한다.
 */
const RAF: Record<string, [number, string]> = {
  'src/app/view.ts': [2, '그리기·덧그림 요청 — 한 번 그리기(dirty 깃발)'],
  'src/app/viewlink-app.ts': [2, '보기 링크 — 배치가 끝난 뒤 한 번 적용(두 프레임 기다림)'],
  'src/app/blkcmds-palette.ts': [2, '블록 팔레트 미리보기 — 그리기 일 나눔(12개씩), 움직임 아님'],
  'src/app/ui/mobileview.ts': [1, '보기 단추 이름 맞춤 — 한 번'],
  'src/app/textedit/editor.ts': [1, '글 편집기 — 사용자의 확대·이동(앱 보기 바뀜) 뒤 다음 틀에 한 번 칸 자리를 맞춤(바뀔 때만 — 422차 전에는 열린 동안 틀마다 고리), 스스로 움직이지 않음'],
  'src/app/ui/layout.ts': [1, '화면 자판 높이 맞춤 — 한 번'],
  'src/app/ui/shell.ts': [1, '상태 막대 넘침 맞춤 — 한 번'],
  'src/app/refedit-ui.ts': [1, '참조 편집 미리보기 — 한 번 그리기'],
};

describe('나) 스크립트 움직임 자리(src 글)', () => {
  it("behavior: 'smooth'·.animate( 0, requestAnimationFrame 자리가 표와 같다", () => {
    const bad: string[] = [];
    const seen: Record<string, number> = {};
    for (const f of srcFiles()) {
      const t = read(f);
      t.split('\n').forEach((line, i) => {
        if (/behavior\s*:\s*['"`]smooth/.test(line)) bad.push(`${f}:${i + 1} smooth 굴림 — 동작 줄이기에서도 움직임(즉시 굴림으로)`);
        if (/\.animate\(/.test(line)) bad.push(`${f}:${i + 1} Web Animations(.animate) — 동작 줄이기를 보지 않음`);
      });
      const n = [...t.matchAll(/(?<!typeof )requestAnimationFrame\(/g)].length;
      if (n) seen[f] = n;
    }
    for (const [f, n] of Object.entries(seen)) if (RAF[f]?.[0] !== n) bad.push(`${f}: requestAnimationFrame ${n}자리(표 ${RAF[f]?.[0] ?? 0}) — 한 번 그리기인지 여러 프레임 움직임인지 판단해 RAF 표에`);
    for (const f of Object.keys(RAF)) if (!seen[f]) bad.push(`${f}: 표에 있는데 requestAnimationFrame이 없음`);
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
/** 이 파일이 끝날 때까지 바꿔 둔다(끝에 원래 서술자로) */
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

let frameSeq = 0;
const frames = new Map<number, FrameRequestCallback>();
/** 지금 걸린 프레임을 한 번 돌린다(그 사이 새로 건 프레임은 다음 번) */
function flushOnce(): void {
  const list = [...frames.values()];
  frames.clear();
  for (const f of list) f(0);
}
function flushFrames(): void {
  for (let i = 0; i < 10 && frames.size; i++) flushOnce();
}
async function quiet(): Promise<void> {
  await settle();
  flushFrames();
  await settle();
}

/** 운영 체제 설정 가짜: 동작 줄이기는 mq.reduce, 다른 질의는 맞지 않음. 질의마다 change 듣개를 센다 */
const mq = { reduce: true };
type MqFn = (e: { matches: boolean; media: string }) => void;
const mqListeners = new Map<string, Set<MqFn>>();
function mediaMatches(media: string): boolean {
  if (/prefers-reduced-motion\s*:\s*reduce/.test(media)) return mq.reduce;
  if (/prefers-reduced-motion\s*:\s*no-preference/.test(media)) return !mq.reduce;
  return false;
}
function fakeMatchMedia(media: string) {
  const set = mqListeners.get(media) ?? new Set<MqFn>();
  mqListeners.set(media, set);
  return {
    media,
    get matches() {
      return mediaMatches(media);
    },
    onchange: null,
    addEventListener: (t: string, fn: MqFn) => void (t === 'change' && set.add(fn)),
    removeEventListener: (t: string, fn: MqFn) => void (t === 'change' && set.delete(fn)),
    addListener: (fn: MqFn) => void set.add(fn),
    removeListener: (fn: MqFn) => void set.delete(fn),
    dispatchEvent: () => true,
  };
}
/** 연 채 운영 체제 설정을 바꾼다(그 질의의 change 듣개를 모두 부른다) */
function flipReduce(on: boolean): void {
  mq.reduce = on;
  for (const [media, set] of mqListeners) if (/prefers-reduced-motion/.test(media)) for (const fn of [...set]) fn({ matches: mediaMatches(media), media });
}
const reduceListeners = () => [...mqListeners].filter(([m]) => /prefers-reduced-motion/.test(m)).reduce((n, [, s]) => n + s.size, 0);

const scrolls: string[] = [];
const unhandled: unknown[] = [];
const onRejection = (e: unknown) => void unhandled.push(e);
const onError = (e: ErrorEvent) => void unhandled.push(e.error ?? e.message);

let app: App;

beforeAll(async () => {
  // 여는 길이 기다리지 않고 나눠 받는 모듈을 미리 받아 둔다(공용 규칙 5번 — zoominput392 꼴)
  await Promise.all([import('../../src/app/refs'), import('../../src/app/shxfonts')]);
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
  patch(globalThis, 'matchMedia', fakeMatchMedia);
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  patch(Element.prototype, 'setPointerCapture', () => {});
  patch(Element.prototype, 'releasePointerCapture', () => {});
  patch(Element.prototype, 'hasPointerCapture', () => false);
  patch(Element.prototype, 'scrollIntoView', function (this: Element, o?: boolean | ScrollIntoViewOptions) {
    scrolls.push(typeof o === 'object' && o ? String(o.behavior ?? 'auto') : 'auto');
  });
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  const root = document.body.appendChild(document.createElement('div'));
  root.id = 'app';
  startEditor(root);
  app = (window as unknown as { opencad: App }).opencad;
  await quiet();
});

afterAll(async () => {
  app.cancel(true);
  for (const d of [...app.docs]) await app.close(d, true);
  await quiet();
  document.body.replaceChildren();
  history.replaceState(null, '', '/');
  for (const f of undo.splice(0).reverse()) f();
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
  window.removeEventListener('error', onError);
  expect(unhandled).toEqual([]);
});

// ---------------------------------------------------------------------------
// 다·라) 실제 앱 — 연 채 설정 바꿈, 가만히 둔 도면
// ---------------------------------------------------------------------------

describe('다·라) 실제 앱(동작 줄이기 켬)', () => {
  it('도면을 열고 가만히 두면 스스로 도는 프레임 0, 연 채 설정을 바꿔도 동작 줄이기 질의 듣개 0·프레임 요청 0·오류 0, smooth 굴림 0', async () => {
    const bad: string[] = [];
    mq.reduce = true;
    const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
    expect(await app.openFile('motion.dxf', b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer, 'sample')).toBeTruthy();
    await quiet();
    // 라) 가만히 둔 동안 스스로 다시 거는 프레임(깜박임·스스로 움직임)
    for (let i = 0; i < 30 && frames.size; i++) flushOnce();
    if (frames.size) bad.push(`가만히 둔 도면에서 프레임이 30번 넘게 이어짐(스스로 움직임·깜박임) — ${frames.size}개 남음`);
    // 다) 연 채 운영 체제 설정을 바꾼다: 켬 → 끔 → 켬
    for (const on of [false, true]) {
      const before = frameSeq;
      flipReduce(on);
      await quiet();
      if (frameSeq !== before) bad.push(`설정 바꿈(${on ? '켬' : '끔'})에 프레임 ${frameSeq - before}개를 요청`);
    }
    if (reduceListeners()) bad.push(`동작 줄이기 질의 change 듣개 ${reduceListeners()}개(새 듣개 0 — CSS 미디어 질의가 따른다)`);
    const smooth = scrolls.filter((s) => s === 'smooth');
    if (smooth.length) bad.push(`smooth 굴림 ${smooth.length}번`);
    expect(bad).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나·마) 보기 바꾸는 길 — 진짜 CadView
// ---------------------------------------------------------------------------

type View = InstanceType<typeof import('../../src/app/view').CadView>;
type Cam = { cx: number; cy: number; scale: number };
const CAM0: Cam = { cx: 100, cy: 50, scale: 2 };
async function makeView(): Promise<View> {
  const { CadView } = await vi.importActual<typeof import('../../src/app/view')>('../../src/app/view');
  const host = document.body.appendChild(document.createElement('div'));
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => gl.noop) as never;
  let v: View;
  try {
    v = new CadView(host);
  } finally {
    HTMLCanvasElement.prototype.getContext = get;
  }
  Object.defineProperty(v.el, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => ({}) }),
  });
  v.resize();
  const st = new DocState(1, createNewDocument('metric'), 't.dxf', 0, 0);
  st.cameras.set(MODEL_SPACE, { ...CAM0 });
  v.setState(st);
  return v;
}
function wheel(v: View, init: WheelEventInit): void {
  v.el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: 600, clientY: 150, ...init }));
}
/** 포인터 사건(jsdom — MouseEvent에 pointerId·pointerType, inputswitch391 꼴) */
function ptr(v: View, type: string, id: number, x: number, y: number, buttons = 1): void {
  const ev = new MouseEvent(type, { clientX: x, clientY: y, button: 0, buttons, bubbles: true, cancelable: true });
  Object.defineProperty(ev, 'pointerId', { value: id });
  Object.defineProperty(ev, 'pointerType', { value: 'touch' });
  v.el.dispatchEvent(ev);
}

/** 보기 바꾸는 길: 이름 → [준비(재지 않음), 부름] */
const PATHS: [string, ((v: View) => void) | null, (v: View) => void][] = [
  ['ZOOM 범위(zoomExtents)', null, (v) => v.zoomExtents()],
  ['ZOOM 창(zoomRect)', null, (v) => v.zoomRect(0, 0, 400, 300)],
  ['ZOOM 이전(zoomPrevious)', (v) => v.zoomRect(10, 10, 20, 20), (v) => void v.zoomPrevious()],
  ['ZOOM 가운데(zoomCenterAt)', null, (v) => v.zoomCenterAt(30, 40, 120)],
  ['ZOOM 2X(zoomCenter)', null, (v) => v.zoomCenter(2)],
  ['PAN 두 점(panWorld)', null, (v) => v.panWorld(25, -10)],
  ['명명된 보기·보기 링크(setViewCamera)', null, (v) => void v.setViewCamera({ cx: -5, cy: 7, scale: 0.5 })],
  ['찾기 결과로(centerOn)', null, (v) => v.centerOn(60, 70, 10)],
  ['휠 한 칸', null, (v) => wheel(v, { deltaY: -100 })],
  ['트랙패드 핀치(Ctrl+휠)', null, (v) => wheel(v, { deltaY: -8, ctrlKey: true })],
  [
    '손가락 끌기 뒤 뗌(관성 0)',
    null,
    (v) => {
      ptr(v, 'pointerdown', 5, 100, 100);
      ptr(v, 'pointermove', 5, 160, 130);
      ptr(v, 'pointermove', 5, 260, 180);
      ptr(v, 'pointerup', 5, 260, 180, 0);
    },
  ],
  [
    '두 손가락 벌리기 뒤 뗌(관성 0)',
    null,
    (v) => {
      ptr(v, 'pointerdown', 5, 300, 300);
      ptr(v, 'pointerdown', 6, 500, 300);
      ptr(v, 'pointermove', 6, 600, 300);
      ptr(v, 'pointerup', 6, 600, 300, 0);
      ptr(v, 'pointerup', 5, 300, 300, 0);
    },
  ],
];

describe('나·마) 보기 바꾸는 길(진짜 CadView)', () => {
  it('동작 줄이기를 켜든 끄든(연 채 바꿈 포함) 한 번에 끝 자리 — 그리기 요청 한 번, 그 프레임 뒤 프레임·카메라 움직임 0, 끝 자리는 두 설정에서 같다', async () => {
    const bad: string[] = [];
    const ends: Record<string, string> = {};
    for (const on of [true, false, true]) {
      flipReduce(on);
      const v = await makeView();
      for (const [name, prep, run] of PATHS) {
        const label = `${name}(동작 줄이기 ${on ? '켬' : '끔'})`;
        v.setViewCamera({ ...CAM0 });
        prep?.(v);
        flushFrames();
        if (frames.size) bad.push(`${label}: 준비 뒤 프레임이 그치지 않음`);
        const n0 = frameSeq;
        run(v);
        const asked = frameSeq - n0;
        const end = { ...v.camera() };
        const n1 = frameSeq;
        flushOnce();
        const again = frameSeq - n1;
        const after = { ...v.camera() };
        if (asked > 1) bad.push(`${label}: 그리기 요청 ${asked}번(여러 프레임)`);
        if (again) bad.push(`${label}: 그린 프레임이 다음 프레임 ${again}개를 요청(여러 프레임에 걸친 움직임)`);
        if (JSON.stringify(after) !== JSON.stringify(end)) bad.push(`${label}: 프레임 뒤 카메라가 더 움직임 ${JSON.stringify(end)} → ${JSON.stringify(after)}(보간·관성)`);
        if (!Number.isFinite(end.scale) || !(end.scale > 0)) bad.push(`${label}: 카메라 ${JSON.stringify(end)}`);
        const key = JSON.stringify(end);
        if (name in ends && ends[name] !== key) bad.push(`${name}: 끝 자리가 설정마다 다름 ${ends[name]} ↔ ${key}`);
        ends[name] ??= key;
        flushFrames();
      }
      v.setState(null);
      v.el.parentElement?.remove();
      flushFrames();
    }
    // 바뀐 끝 자리가 실제로 있었다(시험 전제 — 길이 카메라를 옮긴다)
    const moved = PATHS.filter(([name]) => ends[name] !== JSON.stringify(CAM0)).length;
    expect(moved, `카메라를 옮긴 길 ${moved}/${PATHS.length}`).toBeGreaterThanOrEqual(PATHS.length - 1);
    if (reduceListeners()) bad.push(`동작 줄이기 질의 change 듣개 ${reduceListeners()}개(새 듣개 0)`);
    expect(bad).toEqual([]);
  });
});
