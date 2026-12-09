/**
 * DWG 버전 변환 쪽의 번역: 쪽 HTML(dwg-version-converter/index.html)의 정적 글(제목·안내·버전 표·자주 묻는 질문)과 화면 코드(src/convert)의 글이
 * 네 사전에서 한국어 없이 옮겨진다.
 * - 정적 글은 공용 번역기(localizeHtml — 언어 쪽을 만드는 것)가 글 마디·속성마다 빈칸을 모은 글을 열쇠로 옮긴다(i18n-static321과 같은 방법).
 *   도구 쪽 언어 쪽은 opencad-site-kit 「도구 쪽」 설정이 들어오면 만든다 — 그 전에 열쇠가 다 있어야 한다.
 * - 제목(<title>)은 번역층(app/i18n.ts)이 화면 언어로 옮긴다.
 * - 화면 코드의 한국어 글(따옴표·틀 글)은 ${…} 자리에 값을 넣어 옮겼을 때 한국어가 남지 않는다(틀 열쇠 「…{0}…」로 잡힌다).
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { localizeHtml } from 'opencad-site-kit/i18n/localization-plugin';
// 사전 넷은 site/i18n.mjs가 넣는다(빌드·시험용 — 앱은 그 언어 쪽에서만 받는다)
import { translate } from '../../site/i18n.mjs';
import { site } from '../../tools/site.mjs';

const { JSDOM } = createRequire(import.meta.url)('jsdom');
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const HANGUL = /[가-힣]/;
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const load = (lang: string): Record<string, string> => JSON.parse(read(`site/locales/${lang}.json`));
const HTML = read('dwg-version-converter/index.html');

/** body의 한글 글 마디와 번역기가 옮기는 속성 값(script 밖) */
function koreanMessages(html: string): string[] {
  const body = new JSDOM(html).window.document.body;
  body.querySelectorAll('script, [data-static-languages]').forEach((el: Element) => el.remove());
  const out: string[] = [];
  const walk = body.ownerDocument.createTreeWalker(body, 4 /* SHOW_TEXT */);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = normalize(n.nodeValue ?? '');
    if (HANGUL.test(t)) out.push(t);
  }
  body.querySelectorAll('*').forEach((el: Element) => {
    for (const a of ['alt', 'title', 'aria-label', 'placeholder']) {
      const v = el.getAttribute(a);
      if (v && HANGUL.test(v)) out.push(normalize(v));
    }
  });
  return out;
}

/**
 * TypeScript 글의 따옴표·틀 글(주석 밖). 틀의 ${…} 자리(안에 든 틀 글까지)는 값 「7」로 바꾸고, 자리 안의 틀·따옴표 글도 따로 모은다
 */
function stringsOf(code: string): string[] {
  const out: string[] = [];
  let i = 0;
  const quoted = (q: string): string => {
    let t = '';
    for (i++; i < code.length && code[i] !== q; i++) t += code[i] === '\\' ? code[++i] : code[i];
    i++;
    return t;
  };
  /** 틀 글 하나(여는 ` 자리에서) — 자리 안 식은 scan으로 읽는다 */
  const template = (): string => {
    let t = '';
    for (i++; i < code.length && code[i] !== '`'; i++) {
      if (code[i] === '\\') t += code[++i];
      else if (code[i] === '$' && code[i + 1] === '{') {
        i += 2;
        scan('}');
        t += '7';
      } else t += code[i];
    }
    i++;
    return t;
  };
  /** 식을 읽는다(end 글자에서 멈춤 — 짝 맞춘 괄호 밖) */
  function scan(end?: string): void {
    let depth = 0;
    while (i < code.length) {
      const c = code[i]!;
      if (c === '/' && code[i + 1] === '/') i = code.indexOf('\n', i) < 0 ? code.length : code.indexOf('\n', i);
      else if (c === '/' && code[i + 1] === '*') i = code.indexOf('*/', i) + 2;
      else if (c === "'" || c === '"') out.push(quoted(c));
      else if (c === '`') out.push(template());
      else {
        if (c === '{') depth++;
        else if (c === '}' && depth-- === 0 && end === '}') return;
        i++;
      }
    }
  }
  scan();
  return out;
}

describe('DWG 버전 변환 쪽 번역', () => {
  const messages = koreanMessages(HTML);
  const title = normalize(new JSDOM(HTML).window.document.title);

  it('정적 글 마디·속성과 제목은 빈칸을 모은 글 그대로 네 사전의 열쇠다(틀·조각 나누기에 기대지 않는다)', () => {
    // 안내 글이 다 들어 있다(제목·소개·형식 고르기·버전 표·자주 묻는 질문 여덟·끝 줄)
    expect(messages.length).toBeGreaterThan(50);
    for (const m of ['DWG 버전 변환', '저장할 형식', 'AutoCAD 버전과 DWG 형식', '자주 묻는 질문', '현재 위치', '사이트 이동']) expect(messages).toContain(m);
    const missing = LANGS.flatMap((l) => [title, ...messages].filter((m) => !load(l)[m]).map((m) => `${l}: ${m}`));
    expect(missing).toEqual([]);
  });

  it('공용 번역기로 옮긴 다른 언어 쪽 body에 한국어가 남지 않는다(언어 고르기 줄 밖), 제목도', () => {
    for (const l of LANGS) {
      const body = new JSDOM(localizeHtml(HTML, l, site)).window.document.body;
      body.querySelectorAll('script, noscript, [data-static-languages]').forEach((el: Element) => el.remove());
      const left = [body.textContent ?? '', ...[...body.querySelectorAll('[aria-label]')].map((el: Element) => el.getAttribute('aria-label') ?? '')].join('\n').split('\n').filter((line) => HANGUL.test(line));
      expect(left, l).toEqual([]);
      expect(translate(title, l), l).not.toMatch(HANGUL);
    }
  });

  it('화면 코드(src/convert)의 한국어 글은 값을 끼워 옮겨도 한국어가 남지 않는다', () => {
    const literals = ['src/convert/page.ts', 'src/convert/rules.ts', 'src/convert/queue.ts', 'src/convert/main.ts'].flatMap((f) => stringsOf(read(f))).filter((t) => HANGUL.test(t));
    expect(literals.length).toBeGreaterThan(20);
    const left = LANGS.flatMap((l) => literals.filter((s) => HANGUL.test(translate(s, l))).map((s) => `${l}: ${s}`));
    expect(left).toEqual([]);
  });
});
