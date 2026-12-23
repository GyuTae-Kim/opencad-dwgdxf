/**
 * 도구 쪽(DWG 버전 변환·DWG PDF 변환)의 번역: 쪽 HTML(dwg-version-converter/index.html·dwg-pdf-converter/index.html)의 정적 글(제목·안내·표·자주 묻는 질문)과
 * 화면 코드(src/convert)의 글이 네 사전에서 한국어 없이 옮겨진다. 앱 뿌리 시작 화면의 「도구」 줄은 언어 쪽마다 그 언어 도구 주소로 간다.
 * - 정적 글은 공용 번역기(localizeHtml — 빌드가 도구 쪽 언어 쪽 dist/<쪽>/<언어>/index.html을 만드는 것)가 글 마디·속성마다
 *   빈칸을 모은 글을 열쇠로 옮긴다(i18n-static321과 같은 방법). check:i18n은 빌드 뒤에만 보므로 빌드 없이 먼저 본다.
 * - 도구 쪽 사이트 정보(site/pages/<쪽>.json — 제목·설명·구조화 자료의 글)는 언어 쪽 머리 정보와 번역층이 사전으로 옮긴다.
 * - 화면 코드의 한국어 글(따옴표·틀 글)은 ${…} 자리에 값을 넣어 옮겼을 때 한국어가 남지 않는다(틀 열쇠 「…{0}…」로 잡힌다).
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { localizeHtml } from 'opencad-site-kit/i18n/localization-plugin';
import { OPENCAD_ANALYTICS, OPENCAD_SITE } from 'opencad-site-kit/presets/opencad';
// 사전 넷은 site/i18n.mjs가 넣는다(빌드·시험용 — 앱은 그 언어 쪽에서만 받는다)
import { translate } from '../../site/i18n.mjs';
import { site } from '../../tools/site.mjs';

/** 도구 쪽마다: 쪽 경로·검색어 확인(제목)·안내 글 몇 개·정적 글 마디 수 하한(안내 쪽은 도구 화면이 없어 짧다) */
const PAGES = [
  { path: 'dwg-version-converter/', title: /DWG 버전 변환.*AutoCAD 하위 버전 저장/, must: ['DWG 버전 변환', '저장할 형식', 'AutoCAD 버전과 DWG 형식', '자주 묻는 질문', '현재 위치', '사이트 이동'], min: 50 },
  { path: 'dwg-pdf-converter/', title: /DWG PDF 변환.*캐드 도면을 PDF로/, must: ['DWG PDF 변환', '출력 범위', '흑백 PDF', '글꼴(SHX·TrueType)', '외부 참조·이미지가 PDF에 없을 때', '자주 묻는 질문'], min: 50 },
  // 위챗으로 받은 CAD 파일 여는 법(유입 늘리기 ⑤ — 정적 안내 쪽)
  { path: 'wechat/', title: /위챗으로 받은 CAD 파일 열기.*DWG·DXF·STEP/, must: ['위챗으로 받은 CAD 파일 열기', '컴퓨터 위챗에서 받은 파일', '휴대폰 위챗에서 받은 파일', '파일 형식별 OpenCAD 앱', '자주 묻는 질문', '현재 위치', '사이트 이동'], min: 40 },
] as const;

const { JSDOM } = createRequire(import.meta.url)('jsdom');
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const HANGUL = /[가-힣]/;
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const load = (lang: string): Record<string, string> => JSON.parse(read(`site/locales/${lang}.json`));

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

describe.each(PAGES)('도구 쪽 번역: $path', ({ path, title, must, min }) => {
  const PAGE = site.pages.find((p) => p.path === path)!;
  const HTML = read(`${path}index.html`);
  const messages = koreanMessages(HTML);
  /** 도구 쪽 사이트 정보의 한국어 글(제목·설명·이동 경로 끝·구조화 자료 — 앱에서 이어받은 것 포함) */
  const own = JSON.parse(read(`site/pages/${path.replace(/\/$/, '')}.json`));
  const metaTexts = [PAGE.metadata.title, PAGE.metadata.description, PAGE.name, ...JSON.stringify(PAGE.metadata).match(/"(?:[^"\\]|\\.)*"/g)!.map((q) => JSON.parse(q) as string)].filter((t) => HANGUL.test(t));

  it('정적 글 마디·속성과 도구 쪽 사이트 정보의 글은 빈칸을 모은 글 그대로 네 사전의 열쇠다(틀·조각 나누기에 기대지 않는다)', () => {
    // 안내 글이 다 들어 있다(제목·소개·설정 고르기·안내·자주 묻는 질문·끝 줄)
    expect(messages.length).toBeGreaterThan(min);
    for (const m of must) expect(messages).toContain(m);
    // 검색어가 제목에, 쪽이 바꾼 열쇠는 제목·설명·구조화 자료(공유 그림·작성자는 앱 것)
    expect(PAGE.metadata.title).toMatch(title);
    expect(Object.keys(own).sort()).toEqual(['application', 'description', 'title']);
    expect(PAGE.url).toBe(`https://gyutae-kim.github.io/opencad-dwgdxf/${path}`);
    expect(metaTexts.length).toBeGreaterThan(8);
    const missing = LANGS.flatMap((l) => {
      const words = load(l);
      return [...messages, ...metaTexts].filter((m) => !words[normalize(m)]).map((m) => `${l}: ${m}`);
    });
    expect(missing).toEqual([]);
  });

  it('공용 번역기로 옮긴 다른 언어 쪽 body에 한국어가 남지 않는다(언어 고르기 줄 밖), 머리 정보(제목·설명·구조화 자료)도 그 언어·그 쪽 주소', () => {
    const built = HTML.replace('<!-- site-metadata -->', `<!-- localized-metadata:start -->${site.renderMetadata('ko', PAGE)}<!-- localized-metadata:end -->`);
    for (const l of LANGS) {
      const doc = new JSDOM(localizeHtml(built, l, site, PAGE)).window.document;
      // 언어 고르기 줄(main 첫머리)은 도구 쪽 언어 주소로
      expect([...doc.querySelectorAll('main > [data-static-languages] a')].map((a) => a.getAttribute('href')), l).toEqual(['ko', 'en', 'ja', 'zh-CN', 'de'].map((c) => (c === 'ko' ? PAGE.url : `${PAGE.url}${c}/`)));
      // 쪽 HTML의 상대 링크 「../」(머리줄 앱 이름·「도면 편집기 열기」 — 앱 뿌리)는 앱의 그 언어 주소로 — 사이트 뿌리(포트폴리오)로 나가지 않는다(site-kit #33)
      const appLinks = [...doc.querySelectorAll('a')].map((a) => a.getAttribute('href')).filter((h) => h === `https://gyutae-kim.github.io/opencad-dwgdxf/${l}/`);
      expect(appLinks.length, l).toBe((HTML.match(/href="\.\.\/"/g) ?? []).length);
      // 다른 도구 쪽(다른 변환 쪽·AutoCAD 명령어 사전)으로 가는 끝 줄 링크(절대 주소)도 그 언어 쪽으로
      for (const other of site.pages.map((p) => p.path).filter((p) => p !== path))
        expect(doc.querySelector(`footer a[href*="/${other}"]`)?.getAttribute('href'), `${l} ${other}`).toBe(`https://gyutae-kim.github.io/opencad-dwgdxf/${other}${l}/`);
      const body = doc.body;
      body.querySelectorAll('script, noscript, [data-static-languages]').forEach((el: Element) => el.remove());
      const left = [body.textContent ?? '', ...[...body.querySelectorAll('[aria-label]')].map((el: Element) => el.getAttribute('aria-label') ?? '')].join('\n').split('\n').filter((line) => HANGUL.test(line));
      expect(left, l).toEqual([]);
      expect(doc.title, l).not.toMatch(HANGUL);
      expect(doc.querySelector('meta[name="description"]')!.getAttribute('content'), l).not.toMatch(HANGUL);
      expect(doc.querySelector('link[rel="canonical"]')!.getAttribute('href'), l).toBe(`${PAGE.url}${l}/`);
      expect(doc.querySelector('script[type="application/ld+json"]')!.textContent, l).not.toMatch(HANGUL);
    }
  });
});

describe('공용 설정(opencad-site-kit 프리셋)과 도구 쪽 목록', () => {
  it('도구 쪽마다 방문 통계 쪽(주소·제목 「OpenCAD | 쪽 이름」 — 앱 dwgdxf로 세고 page_location은 그 쪽 언어 주소)과 앱 번역층의 주소 규칙 뿌리가 있다', () => {
    const roots = site.pages.map((p) => new URL(p.url).pathname);
    expect(roots).toEqual(['/opencad-dwgdxf/dwg-version-converter/', '/opencad-dwgdxf/dwg-pdf-converter/', '/opencad-dwgdxf/autocad-commands/', '/opencad-dwgdxf/wechat/']);
    expect(OPENCAD_ANALYTICS.apps.dwgdxf!.pages).toEqual(site.pages.map((p) => ({ path: new URL(p.url).pathname, title: `OpenCAD | ${p.name}` })));
    for (const r of roots) expect(OPENCAD_SITE.routes.apps, r).toContain(r);
    // 쪽 이름 「DWG PDF 변환」·「AutoCAD 명령어 사전」 — 이동 경로 끝·방문 통계 제목이 같은 이름
    expect(site.pages.find((p) => p.path === 'dwg-pdf-converter/')!.name).toBe('DWG PDF 변환');
    expect(site.pages.find((p) => p.path === 'autocad-commands/')!.name).toBe('AutoCAD 명령어 사전');
    expect(site.pages.find((p) => p.path === 'wechat/')!.name).toBe('위챗 파일 열기');
  });
});

describe('도구 쪽 화면 코드·시작 화면 도구 줄 번역', () => {
  it('화면 코드(src/convert)의 한국어 글은 값을 끼워 옮겨도 한국어가 남지 않는다', () => {
    const files = ['page.ts', 'rules.ts', 'queue.ts', 'main.ts', 'tool.ts', 'pdf-page.ts', 'pdf-rules.ts', 'pdf-make.ts', 'pdf-main.ts'].map((f) => `src/convert/${f}`);
    const literals = files.flatMap((f) => stringsOf(read(f))).filter((t) => HANGUL.test(t));
    expect(literals.length).toBeGreaterThan(30);
    const left = LANGS.flatMap((l) => literals.filter((s) => HANGUL.test(translate(s, l))).map((s) => `${l}: ${s}`));
    expect(left).toEqual([]);
  });

  it('앱 뿌리 시작 화면(index.html 안내 #viewer-guide)의 「도구」 줄: 도구 쪽 넷(두 변환·AutoCAD 명령어 사전·위챗 파일 열기) 링크가 언어 쪽마다 그 언어 도구 주소로, 이름은 네 언어로', () => {
    const html = read('index.html');
    const built = html.replace('<!-- site-metadata -->', `<!-- localized-metadata:start -->${site.renderMetadata('ko')}<!-- localized-metadata:end -->`);
    for (const l of ['ko', ...LANGS]) {
      const doc = new JSDOM(localizeHtml(built, l, site)).window.document;
      const nav = doc.querySelector('#viewer-guide nav[aria-label]:last-of-type')!;
      const links = [...nav.querySelectorAll('a')].map((a: Element) => [a.textContent, a.getAttribute('href')]);
      expect(links.map(([, href]) => href), l).toEqual(site.pages.map((p) => `https://gyutae-kim.github.io/opencad-dwgdxf/${p.path}${l === 'ko' ? '' : `${l}/`}`));
      if (l !== 'ko') {
        expect(links.map(([t]) => t).join(' ') + nav.textContent + nav.getAttribute('aria-label'), l).not.toMatch(HANGUL);
      }
    }
  });
});
