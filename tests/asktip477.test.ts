/**
 * 477차: 커서 옆 안내(동적 입력 툴팁)가 영어·독일어 화면에 한국어로 남던 것.
 * - 앱은 물음에서 「[」부터 끝과 끝 쌍점을 잘라(고르기 물음은 끝 쌍점만 — app.ts requestPoint·requestEntity·relabelPrompt·applyOverride·onMove·
 *   requestSelection, AutoCAD 동적 프롬프트 꼴) 커서 옆에 두고, view.ts가 uiTextGuarded로 옮겨 캔버스에 그린다(화면 번역층이 보지 않음).
 *   사전에는 명령행 앞 조각(「… [」)·통째(「…:」) 열쇠만 있어 잘린 글(「다음 점 지정 또는 」·「주석 객체 선택」·「도넛의 중심 지정 <종료>」)은 열쇠가 없었고,
 *   translateTail도 쌍점이 잘린 기본값 꼬리(「<0.5000>」)를 알아보지 못했다.
 * - 477차 셈(진행 기록 — 476차 구문 나무 셈을 넓힘, 부르는 자리 갈래 1916의 안내 글 1175): 통째는 영어·독일어 한글 0인데 안내만 한글이 남는 것 710
 *   (+ 코드 조각 든 것 263) → fileguard.ts uiTextGuarded: 그대로 옮겨 한국어가 남으면 잘라 낸 끝(「 [」·「[」·「:」)을 되붙여 옮기고 번역 끝의 그 끝을 다시 자름
 *   (사전 바꿈 0 — 명령행 앞 조각·통째 열쇠를 그대로 씀).
 * - 계산 가드: src/app의 글 물음(「:」으로 끝나고 한글이 든 글 갈래)마다 통째가 한국어 없이 옮겨지면 두 안내 꼴(점·객체 물음 · 고르기 물음)도 한국어 없이.
 * - 진짜 앱: LINE·CIRCLE·DONUT을 돌려 앱이 둔 안내 글을 영어·독일어 화면(uiTextGuarded — 주소의 언어)으로 옮기면 한글 0.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerDrawCommands } from '../src/app/draw';
import { guardedTranslate, translateTail, uiTextGuarded } from '../src/app/fileguard';
import { registerCatalog, translate } from '../site/i18n-core.mjs';
import { browserGlobals } from './polish/fakes';
import { makeApp, settle } from './polish/real-app';

vi.mock('../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('./polish/fakes')).FakeView }));
vi.mock('../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('./direct/fakes')).DirectCommandLine }));
vi.mock('../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('./polish/fakes')).FakeEngine }));
vi.mock('../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('./polish/fakes')).FakeFonts }));

const LANGS = ['en', 'de'] as const;
type Lang = (typeof LANGS)[number];
const ALL = ['en', 'de', 'ja', 'zh-CN'] as const;
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${lang}.json`, import.meta.url), 'utf8'));
const dict = Object.fromEntries(ALL.map((l) => [l, load(l)])) as Record<(typeof ALL)[number], Record<string, string>>;
for (const l of ALL) registerCatalog(l, dict[l]);

// 화면 언어(location)는 시험마다 걸고 시험마다 되돌린다(isolation462)
beforeEach(() => {
  const g = browserGlobals();
  vi.stubGlobal('window', g.window);
  vi.stubGlobal('document', g.document);
});
afterEach(() => vi.unstubAllGlobals());

/** 화면 언어(uiTextGuarded는 주소의 언어로 옮긴다) */
const inLanguage = (l: Lang): void => {
  vi.stubGlobal('location', { href: `https://gyutae-kim.github.io/opencad-dwgdxf/${l}/` });
};
/** app.ts의 커서 옆 안내 글: 점·객체 물음은 「[」부터 끝과 끝 쌍점을, 고르기 물음은 끝 쌍점만 자름 */
const tipOfPoint = (q: string): string => q.replace(/\[.*$/, '').replace(/:\s*$/, '');
const tipOfSelect = (q: string): string => q.replace(/:\s*$/, '');

// ---------------------------------------------------------------- 계산 가드: 소스 글 훑기(476차 askcard476 꼴 — 글·템플릿·주석을 건너뜀)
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
/** 알 수 없는 값(수·도면 글·코드가 만든 낱말)은 수 하나로(기본값 「<1>」 꼴 — 사전 틀 {n}이 받는 자리) */
const DYN = '1';
/** 글 조각의 이스케이프를 푼다(코드 점 「u{…}」·네 자리 「u…」·「x…」·줄바꿈·따옴표·역빗금) */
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

/** src/app 글 물음(「:」으로 끝나고 한글이 든 글 갈래) → 자리들 */
const PROMPTS = new Map<string, string[]>();
for (const { f, src } of FILES)
  for (const { at, raw } of literals(src))
    for (const alt of alternatives(raw)) {
      const q = unmark(alt).trimEnd();
      if (!HANGUL.test(q) || !/[:：]$/.test(q)) continue;
      PROMPTS.set(q, [...(PROMPTS.get(q) ?? []), `${f}:${src.slice(0, at).split('\n').length}`]);
    }

describe('커서 옆 안내 — 잘린 물음도 통째처럼 옮김(477차)', () => {
  it('src/app 글 물음의 통째가 영어·독일어로 한국어 없이 옮겨지면, 앱이 잘라 둔 안내 글(점·객체 · 고르기 꼴)도 uiTextGuarded로 한국어 없이', () => {
    const bad: string[] = [];
    let checked = 0;
    for (const l of LANGS) {
      inLanguage(l);
      const tr = (s: string): string => guardedTranslate(s, l) ?? translate(s, l);
      for (const [q, where] of PROMPTS) {
        if (HANGUL.test(translateTail(q, tr(q), tr, l))) continue;
        for (const tip of new Set([tipOfPoint(q), tipOfSelect(q)])) {
          if (!HANGUL.test(tip)) continue;
          checked++;
          const out = uiTextGuarded(tip);
          if (HANGUL.test(out)) bad.push(`${l}: ${JSON.stringify(tip)} → ${JSON.stringify(out)} · ${[...new Set(where)].slice(0, 2).join(', ')}`);
        }
      }
    }
    // 목록 견줌(toEqual) 대신 수로 — 어김이 많을 때 출력이 커지지 않게(앞 40만 메시지에)
    expect(bad.length, `커서 옆 안내에 한글이 남는 것 ${bad.length}\n${bad.slice(0, 40).join('\n')}`).toBe(0);
    // 시험 전제: 훑기가 글 물음을 넉넉히 찾는다(셈 꼴이 깨지면 0으로 떨어짐)
    expect(checked, `견준 안내 글 ${checked}`).toBeGreaterThan(3000);
  });

  it('이미 한국어 없이 옮겨지던 안내는 그대로, 되붙여 옮긴 글은 앞 조각·통째 열쇠 번역에서 붙인 끝만 뗀 글', () => {
    for (const l of LANGS) {
      inLanguage(l);
      const d = dict[l];
      // 그대로: 사전에 잘린 꼴 열쇠가 있는 것(「첫 번째 점 지정」)
      expect(uiTextGuarded('첫 번째 점 지정')).toBe(d['첫 번째 점 지정']);
      // 「[」부터 자른 꼴 → 앞 조각 열쇠 「… [」의 번역에서 「[」를 뗌
      expect(uiTextGuarded('다음 점 지정 또는 ')).toBe(d['다음 점 지정 또는 [']!.replace(/\s*\[$/, ''));
      // 끝 쌍점만 자른 꼴(기본값이 한국어 낱말) → 통째 열쇠의 번역에서 쌍점을 뗌
      expect(uiTextGuarded('도넛의 중심 지정 <종료>')).toBe(d['도넛의 중심 지정 <종료>:']!.replace(/\s*[:：]$/, ''));
      // 수 기본값 꼬리(「<0.5000>」) → 본문 열쇠 + 꼬리(translateTail)에서 쌍점을 뗌
      expect(uiTextGuarded('도넛의 내부 지름 지정 <0.5000>')).toBe(`${d['도넛의 내부 지름 지정']} <0.5000>`);
    }
  });
});

// ---------------------------------------------------------------- 진짜 앱
describe('진짜 앱 — LINE·CIRCLE·DONUT의 커서 옆 안내를 영어·독일어 화면으로(477차)', () => {
  it('앱이 물음마다 둔 안내 글(잘린 꼴)이 uiTextGuarded로 한글 0', async () => {
    const h = makeApp();
    registerDrawCommands(h.app);
    h.app.osnapOn = false;
    const typed = h.app.cmd as unknown as { type(t: string): void };
    const tips: string[] = [];
    const look = async (): Promise<void> => {
      await settle();
      tips.push(h.view.overlay.tip ?? '');
    };
    void h.app.run('LINE');
    await look();
    typed.type('0,0');
    await look();
    h.app.cancel(true);
    await settle();
    void h.app.run('CIRCLE');
    await look();
    h.app.cancel(true);
    await settle();
    void h.app.run('DONUT');
    await look();
    typed.type('');
    await look();
    typed.type('');
    await look();
    h.app.cancel(true);
    await settle();
    // 앱이 둔 안내 글: 「[」부터·끝 쌍점을 자른 한국어 물음
    expect(tips.length).toBe(6);
    expect(tips[1]!.trim()).toBe('다음 점 지정 또는');
    expect(tips[2]!.startsWith('원에 대한 중심점 지정 또는')).toBe(true);
    expect(tips[3]!.startsWith('도넛의 내부 지름 지정 <')).toBe(true);
    expect(tips[5]).toBe('도넛의 중심 지정 <종료>');
    for (const t of tips) expect(HANGUL.test(t) && !/[[:]/.test(t), t).toBe(true);
    for (const l of LANGS) {
      inLanguage(l);
      const shown = tips.map((t) => uiTextGuarded(t));
      const left = shown.filter((s) => HANGUL.test(s));
      expect(left, `${l} 한글이 남은 안내 ${left.length}\n${left.join('\n')}`).toEqual([]);
    }
  });
});
