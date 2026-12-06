/**
 * 476차: 휴대폰 카드의 단추 글(옵션 단추 「예(Y)」·<기본값> 단추 「실시간」)이 사전에 통째 열쇠가 없어 영어·독일어·일본어·중국어 화면에 한국어로 남던 것.
 * - 카드(mobileview.ts renderPrompt)는 물음을 promptParts로 나눠 옵션 단추(「[…]」 조각 하나씩)와 <기본값> 단추(끝 「<…>:」 안 글 — 옵션 이름과 같으면
 *   그 옵션 단추를 앞세우고 따로 두지 않음)를 그리고, 번역층은 단추 글을 통째 열쇠로 찾는다. 열쇠가 없으면 틀(「{0} 사용」·「{0} 적용」·「객체 {0}」)에 걸려
 *   「X 축척 비율 uses」처럼 반쯤 옮기거나 한국어 그대로 두었다(475차는 MOVE·COPY 「첫 번째 점을 변위로 사용」 하나를 고쳤다).
 * - 476차 셈(진행 기록 — 형을 지운 구문 나무로 ctx.getPoint·getEntity·getSelection과 그것을 감싼 도우미 97을 따라가 부르는 자리 갈래 1916의 단추 글 791):
 *   옵션 단추 어김 0, <기본값> 단추 14가 네 언어 모두 한글을 남김(ZOOM 실시간·INSERT 「X 축척 비율 사용」·3DFACE·DIM 도면층 「"현재 사용"」 등 부르는 자리 22)
 *   → 사전 넷에 단추 글 통째 열쇠 14(값 = 그 언어 물음 통째 값의 <> 안 글 — 명령행 물음과 같은 낱말).
 * - 정적 가드: src/app의 글 물음(「:」으로 끝나는 글·템플릿 — 템플릿 식 안 따옴표 글은 갈래로 펼침)의 옵션 단추·<기본값> 단추 글이 네 사전 번역층으로 한글 0.
 * - 진짜 앱(영어·독일어): ZOOM·3DFACE·DIM 도면층(L)을 돌려 카드 물음·단추·물음 줄·기록 줄에 한글 0.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CommandLine } from '../src/app/commandline';
import { registerCommands } from '../src/app/commands';
import { registerDimSmartCommand } from '../src/app/dimsmart';
import { registerDraw3dCommands } from '../src/app/draw3d';
import { installFileGuard } from '../src/app/fileguard';
import { installLocalization } from '../src/app/i18n';
import { MobileView } from '../src/app/ui/mobileview';
import { registerCatalog, translate } from '../site/i18n-core.mjs';
import { makeApp, settle } from './polish/real-app';
const { JSDOM } = createRequire(import.meta.url)('jsdom');

vi.mock('../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('./polish/fakes')).FakeView }));
vi.mock('../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('./direct/fakes')).DirectCommandLine, RealCommandLine: (await orig<{ CommandLine: unknown }>()).CommandLine }));
vi.mock('../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('./polish/fakes')).FakeEngine }));
vi.mock('../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('./polish/fakes')).FakeFonts }));
vi.mock('../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

const LANGS = ['en', 'de'] as const;
type Lang = (typeof LANGS)[number];
const ALL = ['en', 'de', 'ja', 'zh-CN'] as const;
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${lang}.json`, import.meta.url), 'utf8'));
const dict = Object.fromEntries(ALL.map((l) => [l, load(l)])) as Record<(typeof ALL)[number], Record<string, string>>;
for (const l of ALL) registerCatalog(l, dict[l]);

/** 고친 <기본값> 단추 14(단추 글 · 값을 뽑는 물음 — 그 언어 물음 통째 번역의 <> 안 글) */
const FIXED: readonly (readonly [string, string])[] = [
  ['경로 곡선의 끝', '기준점 지정 또는 [키 점(K)] <경로 곡선의 끝>:'],
  // INSERT·-INSERT·지시선 Y·Z 축척 여덟 자리 — 일본어 물음 통째 값이 셋으로 갈려(を使用·の使用·尺度比) 「입력」 물음(네 자리) 꼴로
  ['X 축척 비율 사용', 'Y 축척 비율 입력 <X 축척 비율 사용>:'],
  ['실시간', '윈도우 구석 지정, 축척 비율(nX 또는 nXP) 입력, 또는 [전체(A)/중심(C)/범위(E)/이전(P)/윈도우(W)/객체(O)/축척(S)] <실시간>:'],
  ['찾아보기', '비교할 도면 이름 입력 <찾아보기>:'],
  ['해치 적용', '새 경계의 시작점 지정 또는 <해치 적용>:'],
  ['변경 없음', '새 문자 위치 지정 <변경 없음>:'],
  ['치수 선택', '치수 스타일 이름 입력, [?] 또는 <치수 선택>:'],
  ['"현재 사용"', '도면층 이름 입력 또는 도면층 이름을 지정할 객체 선택 또는 [현재 사용(.)] <"현재 사용">:'],
  ['세 개의 측면을 가진 면 작성', '네 번째 점 지정 또는 [보이지 않음(I)] <세 개의 측면을 가진 면 작성>:'],
  ['Enter = 필터에서 빼기', '>>추가할 블록 이름 입력/<Enter = 필터에서 빼기>:'],
  ['가장 읽기 쉬운 방향', '새 절대 회전 각도 <가장 읽기 쉬운 방향>:'],
  ['전체 공간', '객체 선택 <전체 공간>:'],
  ['객체를 선택하여 도면층 선택', '동결할 도면층 이름 입력 또는 <객체를 선택하여 도면층 선택>:'],
  ['객체 선택 지정', '기존 블록 이름 입력 또는 [= (블록=출력 파일)/* (전체 도면)] <객체 선택 지정>:'],
];

// ---------------------------------------------------------------- 정적 가드: 소스 글 훑기(475차 askprompt475 꼴 — 글·템플릿·주석을 건너뜀)
const SRC = new URL('../src/app/', import.meta.url);
const walk = (dir: URL, pre = ''): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(`${e.name}/`, dir), `${pre}${e.name}/`) : e.name.endsWith('.ts') ? [`${pre}${e.name}`] : []));
const FILES = walk(SRC).map((f) => ({ f, src: readFileSync(new URL(f, SRC), 'utf8') }));

/** s[i]가 따옴표 → 닫는 따옴표 자리 */
const skipString = (s: string, i: number): number => {
  const q = s[i];
  for (i++; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === q || s[i] === '\n') return i;
  }
  return i;
};
/** s[i]가 「{」 → 짝 「}」 자리 */
const skipBraces = (s: string, i: number): number => {
  for (let d = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'" || c === '"') i = skipString(s, i);
    else if (c === '`') i = skipTemplate(s, i);
    else if (c === '{') d++;
    else if (c === '}' && --d === 0) return i;
  }
  return i;
};
/** s[i]가 「`」 → 닫는 「`」 자리 */
function skipTemplate(s: string, i: number): number {
  for (i++; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === '`') return i;
    else if (s[i] === '$' && s[i + 1] === '{') i = skipBraces(s, i + 1);
  }
  return i;
}
const lineEnd = (s: string, i: number): number => (s.indexOf('\n', i) < 0 ? s.length : s.indexOf('\n', i));
const commentEnd = (s: string, i: number): number => (s.indexOf('*/', i) < 0 ? s.length : s.indexOf('*/', i) + 1);

/** 파일 글 안의 글·템플릿(여는 자리 · 따옴표까지 원문) */
const literals = (s: string): { at: number; raw: string }[] => {
  const out: { at: number; raw: string }[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '/' && s[i + 1] === '/') i = lineEnd(s, i);
    else if (c === '/' && s[i + 1] === '*') i = commentEnd(s, i);
    else if (c === "'" || c === '"' || c === '`') {
      const end = c === '`' ? skipTemplate(s, i) : skipString(s, i);
      out.push({ at: i, raw: s.slice(i, end + 1) });
      i = end;
    }
  }
  return out;
};
/** 알 수 없는 값(수·도면 글·코드가 만든 낱말) 자리 — 이것이 든 단추 글은 셈 밖 */
const DYN = '\u0000';
/** 글 조각의 이스케이프를 푼다(코드 점 「u{…}」·네 자리 「u…」·「x…」·줄바꿈·따옴표·역빗금 — 「주석」 + 낱말 잇기 U+2060 + 「(A)」 꼴이 한 글이 되게) */
const cook = (s: string): string =>
  s.replace(/\\(?:u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|([\s\S]))/g, (_m, a?: string, b?: string, c?: string, ch?: string) => {
    const hex = a ?? b ?? c;
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    return ch === 'n' ? '\n' : ch === 't' ? '\t' : (ch ?? '');
  });
/** 템플릿 식 하나 → 끼울 글 갈래(식 안 따옴표 글 + 알 수 없는 값) */
const exprAlts = (e: string): string[] => [...new Set([...[...e.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)].map((m) => cook(m[1] ?? m[2]!)), DYN])];
/** 글 원문 → 보일 글 갈래(템플릿 식은 펼침, 64 갈래까지) */
const alternatives = (raw: string): string[] => {
  const body = raw.slice(1, -1);
  if (raw[0] !== '`') return [cook(body)];
  let alts = [''];
  let run = '';
  const flush = (): void => {
    const t = cook(run);
    alts = alts.map((a) => a + t);
    run = '';
  };
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '\\') {
      run += body.slice(i, i + 2);
      i++;
    } else if (body[i] === '$' && body[i + 1] === '{') {
      flush();
      const end = skipBraces(body, i + 1);
      const xs = exprAlts(body.slice(i + 2, end));
      alts = alts.flatMap((a) => xs.map((x) => a + x)).slice(0, 64);
      i = end;
    } else run += body[i];
  }
  flush();
  return alts;
};
const unmark = (s: string): string => s.replace(/[\u2068\u2069]/g, '');
/** 카드 단추 글(mobileview.ts promptParts 꼴): 첫 「[…]」의 옵션 하나씩 + 끝 「<…>:」 안 글(옵션 이름과 같으면 따로 두지 않음) */
const chipsOf = (q: string): string[] => {
  const kw = /\[(.*?)\]/.exec(q);
  const labels = kw ? kw[1]!.split('/').map((p) => p.trim()).filter(Boolean) : [];
  const d = /<([^<>]+)>\s*[:：]\s*$/.exec(q)?.[1]?.trim();
  return [...labels, ...(d && !labels.includes(d) ? [d] : [])];
};

/** src/app 글 물음(「:」으로 끝나고 한글이 든 글 갈래)의 카드 단추 글 → 자리들 */
const CHIPS = new Map<string, string[]>();
for (const { f, src } of FILES)
  for (const { at, raw } of literals(src))
    for (const alt of alternatives(raw)) {
      const q = unmark(alt).trimEnd();
      if (!HANGUL.test(q) || !/[:：]$/.test(q)) continue;
      for (const c of chipsOf(q)) {
        if (!HANGUL.test(c) || c.includes(DYN)) continue;
        const where = `${f}:${src.slice(0, at).split('\n').length}`;
        CHIPS.set(c, [...(CHIPS.get(c) ?? []), where]);
      }
    }

describe('휴대폰 카드 단추 글 — 네 사전 번역층으로 한글 0(476차, 475차 「첫 번째 점을 변위로 사용」 꼴을 명령 전체에서)', () => {
  it('src/app 글 물음의 옵션 단추·<기본값> 단추 글을 번역층(틀 포함)으로 옮기면 네 언어 모두 한글이 남지 않는다', () => {
    const bad: string[] = [];
    for (const [chip, where] of CHIPS)
      for (const l of ALL) {
        const out = translate(chip, l);
        if (HANGUL.test(out)) bad.push(`${l}: ${chip} → ${out} · ${[...new Set(where)].slice(0, 3).join(', ')}`);
      }
    expect(bad, `한글이 남는 단추 글 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
    // 시험 전제: 훑기가 한글 든 단추 글을 넉넉히 찾는다(476차 — 셈 꼴이 깨지면 0으로 떨어짐), 475차가 고친 MOVE·COPY 단추도 그 안에
    expect(CHIPS.size, `한글 든 단추 글 ${CHIPS.size}`).toBeGreaterThan(300);
    expect(CHIPS.has('첫 번째 점을 변위로 사용')).toBe(true);
  });

  it('고친 14는 사전 넷에 통째 열쇠 — 값은 그 언어 물음 통째 번역의 <> 안 글(명령행 물음과 같은 낱말)', () => {
    for (const [chip, q] of FIXED) {
      expect(CHIPS.has(chip), `src/app에 단추 ${chip}`).toBe(true);
      for (const l of ALL) {
        const whole = translate(q, l);
        const inner = [...whole.matchAll(/<([^<>]+)>/g)].at(-1)?.[1]?.trim();
        expect(dict[l][chip] !== undefined && !HANGUL.test(dict[l][chip]!), `${l}: ${chip}`).toBe(true);
        expect(dict[l][chip], `${l}: ${chip} ↔ ${whole}`).toBe(inner);
      }
    }
  });
});

// ---------------------------------------------------------------- 진짜 앱(영어·독일어)

// 기다리지 않는 동적 가져오기를 미리 받아 둔다(공용 규칙 5번 — 휴대폰 카드의 안내·명령의 필드 고치기)
beforeAll(async () => {
  await Promise.all([import('../src/app/refs'), import('../src/app/shxfonts'), import('../src/app/fieldcmds')]);
});

const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of closers.splice(0).reverse()) await c();
  vi.unstubAllGlobals();
});

function stubDom(lang: Lang): { window: { close(): void } } {
  const dom = new JSDOM('<!doctype html><html lang="ko"><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"></header><div id="cmd"></div></div></body></html>', {
    url: `https://gyutae-kim.github.io/opencad-dwgdxf/${lang}/`,
  });
  const w = dom.window as unknown as Record<string, unknown>;
  for (const name of ['window', 'document', 'Node', 'NodeFilter', 'Element', 'HTMLElement', 'HTMLButtonElement', 'HTMLInputElement', 'HTMLAnchorElement', 'MouseEvent', 'KeyboardEvent', 'MutationObserver', 'location', 'history', 'localStorage', 'CustomEvent'])
    vi.stubGlobal(name, w[name]);
  vi.stubGlobal('getComputedStyle', (el: Element, pseudo?: string) => dom.window.getComputedStyle(el, pseudo));
  vi.stubGlobal('matchMedia', (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  return dom;
}

/** el이 타이머 두 바퀴 잇달아 조용할 때까지(번역층·카드가 다시 그리기를 마침 — 마감 2초, 공용 규칙 13번; 타이머 한 바퀴는 settle — sleeps458 예산) */
const quiet = async (el: Node): Promise<void> => {
  let seen = 0;
  const mo = new MutationObserver(() => {
    seen++;
  });
  mo.observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
  const end = Date.now() + 2000;
  for (let calm = 0; calm < 2 && Date.now() < end; ) {
    const before = seen;
    await settle();
    calm = seen === before ? calm + 1 : 0;
  }
  mo.disconnect();
};

/** 진짜 App·진짜 명령행(물음 줄·기록 줄)·휴대폰 보기 카드·번역층을 한 언어로 띄운다(askprompt475 꼴) */
async function open(lang: Lang) {
  const dom = stubDom(lang);
  const h = makeApp();
  registerCommands(h.app);
  registerDraw3dCommands(h.app);
  registerDimSmartCommand(h.app);
  const { RealCommandLine } = (await import('../src/app/commandline')) as unknown as { RealCommandLine: typeof CommandLine };
  const root = document.getElementById('app')!;
  const line = new RealCommandLine(document.getElementById('cmd')!, { submit() {}, cancel() {}, suggest: () => [], keyword() {}, repeat() {} });
  h.app.cmd.watchers.add({ prompt: (t) => line.setPrompt(t), print: (t, cls) => line.print(t, cls) });
  const mv = new MobileView(h.app, { openPalette() {}, closePalette() {}, modeChanged() {} }, root);
  root.append(mv.bar, mv.card);
  installFileGuard({ docs: h.app.docs });
  const off = await installLocalization(root);
  mv.apply(true);
  await settle();
  const typed = h.app.cmd as unknown as { type(t: string): void; prompt: string };
  /** 지나며 본 물음 줄·카드 물음 */
  const seen: string[] = [];
  /** 지나며 본 카드 단추(한국어 물음 → 보인 단추 글) */
  const chips = new Map<string, string[]>();
  const look = async () => {
    await settle();
    await quiet(root);
    const shown = [...mv.card.querySelectorAll('.mv-acts .mv-chip')].map((c) => c.textContent ?? '');
    if (typed.prompt) chips.set(typed.prompt, shown);
    seen.push(root.querySelector('.cmd-prompt')?.textContent ?? '', mv.card.querySelector('.mv-prompt')?.textContent ?? '', ...shown);
  };
  closers.push(async () => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    await settle();
    off();
    vi.unstubAllGlobals();
    dom.window.close();
  });
  const history = () => [...root.querySelectorAll('.cmd-history > div')].map((d) => d.textContent ?? '');
  return { h, typed, seen, chips, look, history };
}
type Session = Awaited<ReturnType<typeof open>>;

/** 명령 하나: 대답을 차례로 치고('' = Enter), 끝나지 않으면 Enter 몇 번 */
async function command(s: Session, cmd: string, answers: readonly string[], fails: string[]): Promise<void> {
  void s.h.app.run(cmd);
  await s.look();
  for (const t of answers) {
    s.typed.type(t);
    await s.look();
  }
  for (let i = 0; s.h.app.busyCommand && i < 5; i++) {
    s.typed.type('');
    await s.look();
  }
  if (s.h.app.busyCommand) fails.push(`${cmd}: 끝나지 않음 — ${s.typed.prompt}`);
}

/** 진짜 앱에서 볼 <기본값> 단추(물음 · 단추 글) */
const SHOWN = [
  ['실시간', FIXED[2]![1]],
  ['세 개의 측면을 가진 면 작성', FIXED[8]![1]],
  ['"현재 사용"', FIXED[7]![1]],
] as const;

describe('고친 단추를 진짜 앱에서 — 영어·독일어 휴대폰 카드·물음 줄·기록 줄(476차)', () => {
  for (const l of LANGS)
    it(`${l}: ZOOM 실시간·3DFACE 넷째 점·DIM 도면층(L)의 카드 단추에 한글 0`, async () => {
      const s = await open(l);
      const fails: string[] = [];
      // ZOOM: <실시간>(Enter)
      await command(s, 'ZOOM', [''], fails);
      // 3DFACE: 세 점 → 넷째 점 물음 <세 개의 측면을 가진 면 작성>(Enter) → 셋째 점 물음 <종료>(Enter)
      await command(s, '3DFACE', ['0,0', '10,0', '10,10', '', ''], fails);
      // DIM: 도면층(L) → <"현재 사용">(Enter — 그대로) → 첫 물음 Enter
      await command(s, 'DIM', ['L', '', ''], fails);

      const left = [...s.seen, ...s.history()].filter((t) => HANGUL.test(t));
      expect(fails, fails.join('\n')).toEqual([]);
      expect(left, `${l} 한글이 남은 글 ${left.length}\n${left.join('\n')}`).toEqual([]);
      const d = dict[l];
      for (const [chip, q] of SHOWN) {
        // <기본값> 단추는 Enter 단추(카드 끝) — 사전 단추 값과 같은 글
        const shown = s.chips.get(q);
        expect(shown === undefined ? `물음이 보이지 않음: ${[...s.chips.keys()].join(' | ')}` : shown.at(-1), `${l} ${q}`).toBe(d[chip] ?? chip);
      }
    });
});
