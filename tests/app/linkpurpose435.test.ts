// @vitest-environment jsdom
/**
 * 435차: 링크 목적 감사(WCAG 2.4.4 — 3.2.5 새 창 예고는 판단 거리; NC 313·SKP 327·STEP 324차와 같은 주제). 표는 docs/CHANGELOG.md 435차 절.
 * 화면 낭독기 사용자는 링크 목록으로 쪽을 훑는다 — 글만으로 어디로 가는지 모르는 링크·이름 없는 링크는 쓸모가 없고, 말없이 새 창으로 가면 길을 잃는다.
 * 진짜 시작 길(src/editor.ts startEditor — index.html 몸통째라 시작 화면 안내 #viewer-guide도 든다)에서 상태마다 보이는(hidden·inert·aria-hidden 밖) a[href]가
 *  가) 접근 이름이 비지 않고 목적 없는 낱말(여기·자세히·더 보기·링크 등)·기호만이 아니다
 *      (435차가 고친 것: 내려받기 링크(export.ts download — 모든 저장·내보내기가 쓴다)가 누른 뒤 1초 동안 body 끝에 이름 없는 링크로 남음 → hidden),
 *  나) 같은 이름이면 같은 곳으로 간다(432차 판정 — 다른 이름·같은 곳은 지킴),
 *  다) target=_blank면 rel에 noopener(「(새 창)」 예고는 3.2.5 AAA — 사용자 결정 거리라 여기서는 rel만),
 *  마) 한글 이름·설명(title)이 네 언어 사전으로 옮겨진다(새 원문 0).
 * 상태: 첫 화면(시작 화면·안내)·정보(ABOUT)·도움말(HELP)·도면 열림·내려받기 직후·설치 앱 창(linksOutOfAppWindow — 421차).
 * 소스 글 표: src의 링크 자리(h('a'·<a ·createElement('a'))는 표 안, _blank·window.open 줄(과 다음 줄)마다 noopener — 표 밖 새 자리면 실패.
 * 어긴 것 목록 전체를 메시지로 낸다. 파일 끝에 가짜·감시를 되돌린다(공용 규칙 18·19번).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { download } from '../../src/app/export';
import { closeMenu, linksOutOfAppWindow } from '../../src/app/ui/dom';
import { startEditor } from '../../src/editor';
import { translate } from '../../site/i18n.mjs';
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
    setLoadPreview(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  const { readDxf: read } = await import('../../src/io/dxf/reader');
  let docId = 0;
  // 워커 대신 DXF 읽기로 문서를 돌려준다(names424 꼴)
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
function patch(o: object, name: string, value: unknown, list = undo): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  list.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}
const media = (match: (q: string) => boolean) => (q: string) => ({ matches: match(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });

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
const ROOT = process.cwd();
const sample = (() => {
  const b = readFileSync(join(ROOT, 'public/samples/opencad-sample.dxf'));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
})();
const press = (el: EventTarget, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

async function closeDialogs(): Promise<void> {
  for (const b of [...document.querySelectorAll<HTMLElement>('.dialog-back')].reverse()) press(b, 'Escape');
  await quiet();
}
async function ensureDoc(): Promise<void> {
  if (!app.active) {
    const st = await app.openFile('linkpurpose435.dxf', sample.slice(0), 'sample');
    expect(st, '견본 도면 열기').toBeTruthy();
    await quiet();
  }
}
/** 제목이 title인 대화 상자를 시간 안에서 기다린다(공용 규칙 13번) */
async function dialogOpen(title: string, fails: string[]): Promise<HTMLElement | null> {
  const find = () => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => d.querySelector('.dialog-title')?.textContent === title) ?? null;
  try {
    await vi.waitFor(
      () => {
        if (!find()) throw new Error(title);
      },
      { timeout: 3000, interval: 10 },
    );
  } catch {
    fails.push(`대화 상자 「${title}」가 열리지 않음`);
  }
  return find();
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
  patch(globalThis, 'matchMedia', media(() => false));
  patch(globalThis, 'requestAnimationFrame', (cb: FrameRequestCallback) => (frames.set(++frameSeq, cb), frameSeq));
  patch(globalThis, 'cancelAnimationFrame', (id: number) => void frames.delete(id));
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  history.replaceState(null, '', '/');
  // 실제 쪽 몸통(앱 준비 전 첫 화면 + 안내 #viewer-guide — Shell이 안내만 시작 화면으로 옮긴다; startup.test 꼴)
  document.body.innerHTML = readFileSync(join(ROOT, 'index.html'), 'utf8').match(/<body>([\s\S]*)<\/body>/)![1]!;
  startEditor(document.getElementById('app')!);
  app = (window as unknown as { opencad: App }).opencad;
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
// 보이는 링크의 이름·rel
// ---------------------------------------------------------------------------

/** 화면 낭독기에 보이지 않는 칸 + site-kit 언어 메뉴(셈 밖) */
const GONE = '[hidden], [inert], [aria-hidden="true"], .language-control';
/** 글만으로 가는 곳을 모르는 링크 글(낱말·기호를 빼고 소문자로 견줌) */
const VAGUE = new Set(['여기', '이곳', '여기를 누르세요', '자세히', '자세히 보기', '더 보기', '더보기', '링크', '클릭', '바로 가기', '바로가기', 'here', 'click here', 'more', 'read more', 'link', 'this']);
const HANGUL = /[가-힣]/;
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;

/** 이름 셈에 드는 글(aria-hidden 빼고, role=img·img는 그 이름) */
function textOf(n: Node): string {
  if (n.nodeType === 3) return n.textContent ?? '';
  if (!(n instanceof Element)) return '';
  if (n.getAttribute('aria-hidden') === 'true' || n.matches('script, style')) return '';
  if (n.getAttribute('role') === 'img') return n.getAttribute('aria-label') ?? '';
  if (n instanceof HTMLImageElement) return n.alt;
  return [...n.childNodes].map(textOf).join('');
}
/** 링크 접근 이름: aria-labelledby → aria-label → 글 → title */
function accName(el: Element): string {
  const by = el.getAttribute('aria-labelledby');
  if (by)
    return by
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ')
      .trim();
  return el.getAttribute('aria-label')?.trim() || textOf(el).replace(/\s+/g, ' ').trim() || (el.getAttribute('title') ?? '').trim();
}

type Seen = { where: string; name: string; title: string; href: string; target: string; rel: string };
const seen: Seen[] = [];
/** 가)다) 보이는 a[href]마다: 이름 있음·목적 없는 낱말만이 아님·새 창이면 rel noopener */
function linkFails(where: string, root: ParentNode = document): string[] {
  const out: string[] = [];
  for (const a of root.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    if (a.closest(GONE)) continue;
    const name = accName(a);
    const href = a.getAttribute('href') ?? '';
    seen.push({ where, name, title: a.title, href, target: a.target, rel: a.rel });
    const bare = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    if (!name) out.push(`${where}: 이름 없는 링크(href ${href.slice(0, 60)}${a.download ? ` · download ${a.download}` : ''})`);
    else if (!bare || VAGUE.has(bare)) out.push(`${where}: 링크 「${name}」 — 글만으로 가는 곳을 모름(${href})`);
    if (a.target === '_blank' && !a.rel.split(/\s+/).includes('noopener')) out.push(`${where}: 새 창 링크 「${name}」의 rel 「${a.rel}」에 noopener 없음`);
  }
  return out;
}

describe('링크 목적(WCAG 2.4.4 — 435차)', () => {
  it('가)나)다)마) 첫 화면·정보(ABOUT)·도움말(HELP)·도면 열림: 이름 있고 목적을 말함, 같은 이름은 같은 곳, 새 창은 noopener, 이름·설명이 네 언어로', async () => {
    const fails: string[] = [];
    seen.length = 0;
    fails.push(...linkFails('첫 화면'));
    const first = seen.length;
    for (const [cmd, title] of [
      ['ABOUT', 'OpenCAD DWG·DXF'],
      ['HELP', '도움말'],
    ] as const) {
      void app.run(cmd).catch(() => {});
      const dlg = await dialogOpen(title, fails);
      if (dlg) fails.push(...linkFails(`${cmd} 상자`, dlg));
      await closeDialogs();
    }
    await ensureDoc();
    fails.push(...linkFails('도면 열림'));
    // 나) 같은 이름 · 다른 곳
    const byName = new Map<string, Set<string>>();
    for (const s of seen) byName.set(s.name, (byName.get(s.name) ?? new Set<string>()).add(s.href));
    for (const [n, hrefs] of byName) if (hrefs.size > 1) fails.push(`같은 이름 「${n}」이 다른 곳으로: ${[...hrefs].join(' · ')}`);
    // 마) 한글 이름·설명이 네 언어로
    const texts = new Set(seen.flatMap((s) => [s.name, s.title]).filter((t) => HANGUL.test(t)));
    for (const t of texts)
      for (const lang of LANGS) {
        const r = translate(t, lang);
        if (r === t || HANGUL.test(r)) fails.push(`${lang}: 「${t}」 → 「${r}」`);
      }
    expect(fails).toEqual([]);
    // 눈멀지 않았다: 첫 화면 건너뛰기·제목 막대·끝 줄 셋·안내 다섯(사용 안내 둘·GitHub 둘·포트폴리오)·도구 줄 셋(DWG 버전 변환·DWG PDF 변환·AutoCAD 명령어 사전 — 앱 안 도구 쪽),
    // 정보 상자 저장소 주소(새 창), 도면을 열면 시작 화면이 숨어 건너뛰기·제목 막대만
    // 도구 줄 넷째(위챗 파일 열기 — 유입 늘리기 ⑤)
    expect(first, '첫 화면 링크 수').toBe(14);
    expect(seen.filter((s) => s.where === 'ABOUT 상자').map((s) => `${s.target} ${s.rel}`)).toEqual(['_blank noopener']);
    expect(seen.filter((s) => s.where === 'HELP 상자')).toEqual([]);
    expect(seen.filter((s) => s.where === '도면 열림').map((s) => s.name)).toEqual(['본문으로 건너뛰기', '← 포트폴리오']);
  });

  it('가) 내려받기 직후(모든 저장·내보내기가 쓰는 download): 이름 없는 링크가 화면 낭독기에 남지 않고, 내려받기는 그대로 눌린다', async () => {
    await ensureDoc();
    const fails: string[] = [];
    const clicked: string[] = [];
    const local: (() => void)[] = [];
    patch(URL, 'createObjectURL', () => 'blob:linkpurpose435', local);
    patch(URL, 'revokeObjectURL', () => {}, local);
    patch(
      HTMLAnchorElement.prototype,
      'click',
      function (this: HTMLAnchorElement) {
        clicked.push(this.download);
      },
      local,
    );
    // 1초 뒤 거두기(주소 풀기·링크 떼기)는 붙잡아 두었다가 확인 뒤 곧 부른다(파일 끝 시계를 남기지 않게)
    const later: (() => void)[] = [];
    const timer = globalThis.setTimeout;
    try {
      globalThis.setTimeout = ((fn: () => void) => (later.push(fn), 0)) as unknown as typeof setTimeout;
      try {
        download(new Blob(['0']), 'linkpurpose435.txt');
      } finally {
        globalThis.setTimeout = timer;
      }
      if (!document.querySelector('a[download="linkpurpose435.txt"]')) fails.push('내려받기 링크가 문서에 없음(눈멂)');
      fails.push(...linkFails('내려받기 직후'));
      for (const f of later) f();
    } finally {
      for (const u of local.reverse()) u();
    }
    expect(fails).toEqual([]);
    expect(clicked).toEqual(['linkpurpose435.txt']);
    expect(later.length).toBe(1);
    expect(document.querySelector('a[download]')).toBeNull();
  });

  it('다) 설치 앱 창(linksOutOfAppWindow — 421차): 제목 막대·시작 화면 바깥 링크가 모두 새 창이 되고 rel에 noopener', () => {
    const fails: string[] = [];
    const title = document.querySelector('.titlebar')!.cloneNode(true) as HTMLElement;
    const start = document.querySelector('.start')!.cloneNode(true) as HTMLElement;
    start.hidden = false;
    const mm = globalThis.matchMedia;
    globalThis.matchMedia = media((q) => q === '(display-mode: standalone)') as unknown as typeof matchMedia;
    try {
      linksOutOfAppWindow(title);
      linksOutOfAppWindow(start);
    } finally {
      globalThis.matchMedia = mm;
    }
    let out = 0;
    for (const box of [title, start])
      for (const a of box.querySelectorAll<HTMLAnchorElement>('a[href^="http"]')) {
        out++;
        if (a.target !== '_blank') fails.push(`설치 앱 창: 바깥 링크 「${accName(a)}」가 새 창이 아님`);
      }
    fails.push(...linkFails('설치 앱 창 제목 막대', title), ...linkFails('설치 앱 창 시작 화면', start));
    expect(fails).toEqual([]);
    // 제목 막대 하나 + 끝 줄 셋 + 안내 다섯
    expect(out).toBe(9);
  });

  it('소스 글 표: 링크 자리는 표 안, _blank·window.open 줄(과 다음 줄)마다 noopener — 표 밖 새 자리면 실패', () => {
    const files = new Map<string, string>(['index.html', 'dwg-version-converter/index.html', 'dwg-pdf-converter/index.html', 'autocad-commands/index.html', 'wechat/index.html'].map((f) => [f, readFileSync(join(ROOT, f), 'utf8')]));
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith('.ts')) files.set(relative(ROOT, p).split('\\').join('/'), readFileSync(p, 'utf8'));
      }
    };
    walk(join(ROOT, 'src'));
    /** 링크를 만드는 자리 수: editor.ts(WebGL 없음 쪽 둘·정보 상자 하나), ui/shell.ts(건너뛰기·제목 막대·끝 줄 셋), export.ts(내려받기), convert/tool.ts(도구 쪽 내려받기 — 숨은 링크, 버전 변환·PDF 변환이 함께 씀) */
    const PLACES: Record<string, number> = { 'src/app/export.ts': 1, 'src/app/ui/shell.ts': 5, 'src/convert/tool.ts': 1, 'src/editor.ts': 3 };
    const places: Record<string, number> = {};
    const fails: string[] = [];
    let blanks = 0;
    for (const [f, s] of files) {
      const lines = s.split('\n');
      lines.forEach((l, i) => {
        if (f.endsWith('.ts')) {
          const n = (l.match(/h\('a'|<a\s|createElement\('a'\)/g) ?? []).length;
          if (n) places[f] = (places[f] ?? 0) + n;
        }
        if (!/_blank|window\.open\(/.test(l)) return;
        blanks++;
        if (!`${l}\n${lines[i + 1] ?? ''}`.includes('noopener')) fails.push(`${f}:${i + 1}: 새 창 자리에 noopener 없음 — ${l.trim().slice(0, 100)}`);
      });
    }
    expect(places, '링크를 만드는 자리 표 — 새 자리는 이름·목적·새 창을 보고 표에').toEqual(PLACES);
    expect(fails).toEqual([]);
    // 눈멀지 않았다: editor 정보 상자·shell 끝 줄·dom 설치 앱 창·hyperlink window.open·index.html 안내 한 줄(둘)·도구 쪽 셋(버전 변환·PDF 변환·AutoCAD 명령어 사전)의 끝 줄 GitHub,
    // 파일 주소로 열기의 「원래 주소 열기」(openurl.ts openOriginal — 받지 못한 다른 사이트 파일을 새 창으로, noopener)
    // + 위챗 파일 열기 쪽 끝 줄 GitHub(새 창 — 다른 도구 쪽과 같은 꼴)
    expect(blanks).toBe(10);
  });
});
