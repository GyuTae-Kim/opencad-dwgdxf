// @vitest-environment jsdom
/**
 * AutoCAD 명령어 사전 쪽(autocad-commands/index.html + 빌드가 채우는 표 — tools/commands-page.mjs, 자료 site/commands/commands.json).
 *  가) 쪽 DOM: 명령마다 줄 하나(id = 명령 이름 — #TRIM으로 바로 간다), 자주 쓰는 단축키 표의 쪽 안 링크, 써 보기 링크는 써 보기 가능한 명령에만
 *      ../?sample&cmd=이름 꼴로, 분류 목록·찾기 칸(스크립트가 켤 때까지 숨김)·알림 글
 *  나) 찾기 칸(src/commands/search.ts): 이름·단축키는 앞부터, 하는 일은 두 글자부터 — 맞는 줄이 없는 분류는 숨기고 상태 칸에 찾은 수, 쪽 안 링크는 #이름으로
 *  다) 번역: 정적 글 마디·속성과 쪽 사이트 정보는 네 사전에 있고(수·명령 이름을 끼우는 틀 셋 빼고 통째 열쇠), 공용 빌드 번역기로 옮긴 다른 언어 쪽에
 *      한국어가 남지 않으며 쪽 안 링크는 그 쪽 언어 주소 + #이름, 써 보기 링크는 앱의 그 언어 주소(검색 글 그대로)로 간다
 *  라) 사실: 휴대폰 안내가 적은 명령은 보기 모드가 여는 명령 가운데 써 보기 가능한 것과 같고, 써 보기 안내는 금지 갈래를 말한다
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { localizeHtml } from 'opencad-site-kit/i18n/localization-plugin';
import { translate } from '../../site/i18n.mjs';
import { site } from '../../tools/site.mjs';
import { renderCommandPage } from '../../tools/commands-page.mjs';
import { localAnchors, mountSearch, rowMatches } from '../../src/commands/search';
import { VIEW_COMMANDS } from '../../src/app/ui/mobileview';
import type { CommandData } from './catalog';

const { JSDOM } = createRequire(import.meta.url)('jsdom');
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const DATA: CommandData = JSON.parse(read('site/commands/commands.json'));
const TEMPLATE = read('autocad-commands/index.html');
const HTML = renderCommandPage(TEMPLATE, DATA);
const PAGE = site.pages.find((p) => p.path === 'autocad-commands/')!;
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const HANGUL = /[가-힣]/;
const normalize = (s: string) => s.replace(/\s+/g, ' ').trim();
const load = (lang: string): Record<string, string> => JSON.parse(read(`site/locales/${lang}.json`));
const all = DATA.categories.flatMap((c) => c.commands);
const tryable = new Set(all.filter((c) => c.try).map((c) => c.name));
/** 쪽 HTML의 body(스크립트 뺌) */
const body = (html: string): HTMLElement => {
  const b = new JSDOM(html).window.document.body as HTMLElement;
  b.querySelectorAll('script, [data-static-languages]').forEach((el: Element) => el.remove());
  return b;
};

describe('가) 쪽 DOM', () => {
  const doc = body(HTML).ownerDocument as Document;

  it('빌드 자리 셋을 모두 채웠고, 명령마다 줄 하나(id = 명령 이름, 겹침 없음)', () => {
    expect(TEMPLATE.match(/<!-- autocad-commands:(?:count|top|list) -->/g)).toHaveLength(3);
    expect(HTML).not.toContain('<!-- autocad-commands:');
    const rows = [...doc.querySelectorAll<HTMLTableRowElement>('.ac-cat tbody tr')];
    expect(rows.map((r) => r.id)).toEqual(all.map((c) => c.name));
    expect(new Set(rows.map((r) => r.id)).size).toBe(DATA.count);
    for (const id of ['TRIM', 'LINE', '-LAYER', '3DFACE', 'DIMLINEAR']) expect(doc.getElementById(id)?.querySelector('th code')?.textContent, id).toBe(id);
    // 줄: 명령 · 단축키(kbd) · 하는 일(+덧붙임) · 써 보기
    const trim = doc.getElementById('TRIM') as HTMLTableRowElement;
    expect([...trim.querySelectorAll('kbd')].map((k) => k.textContent)).toEqual(['TR']);
    expect(trim.cells[2]!.textContent).toBe('자르기');
    expect(doc.getElementById('EXPLODE')!.querySelector('.ac-note')?.textContent).toBe('3D 솔리드·바디는 분해하지 않습니다.');
    expect(doc.querySelector('.cv-lead')!.textContent).toContain(`명령 ${DATA.count}개`);
  });

  it('써 보기 링크는 써 보기 가능한 명령 줄에만 ../?sample&cmd=이름으로, 이름(aria-label)에 명령 이름', () => {
    const fails: string[] = [];
    for (const tr of doc.querySelectorAll<HTMLTableRowElement>('.ac-cat tbody tr')) {
      const a = tr.querySelector<HTMLAnchorElement>('a.ac-try');
      if (tryable.has(tr.id) !== !!a) fails.push(`${tr.id}: 써 보기 ${tryable.has(tr.id)} · 링크 ${!!a}`);
      if (a && a.getAttribute('href') !== `../?sample&cmd=${encodeURIComponent(tr.id)}`) fails.push(`${tr.id}: ${a.getAttribute('href')}`);
      if (a && (a.getAttribute('aria-label') !== `${tr.id} 써 보기` || a.textContent !== '써 보기')) fails.push(`${tr.id}: 이름 ${a.getAttribute('aria-label')}`);
    }
    expect(fails).toEqual([]);
    expect(doc.querySelectorAll('.ac-cat a.ac-try')).toHaveLength(DATA.tryCount);
    // 써 보기가 없는 분류는 그 칸을 두지 않고 안내 한 줄
    for (const c of DATA.categories.filter((x) => !x.commands.some((y) => y.try))) {
      const s = doc.getElementById(`cat-${c.id}`)!;
      expect(s.querySelectorAll('thead th'), c.id).toHaveLength(3);
      expect(s.querySelector('.ac-hint'), c.id).not.toBeNull();
    }
  });

  it('자주 쓰는 단축키 표 30줄: 단축키 → 쪽 안 링크 ./#명령(그 줄이 있다) · 하는 일 · 써 보기', () => {
    const rows = [...doc.querySelectorAll<HTMLTableRowElement>('.ac-top tbody tr')];
    expect(rows).toHaveLength(30);
    rows.forEach((tr, i) => {
      const { alias, name } = DATA.top[i]!;
      expect(tr.querySelector('th kbd')?.textContent).toBe(alias);
      expect(tr.querySelector('td a')?.getAttribute('href')).toBe(`./#${name}`);
      expect(doc.getElementById(name), name).not.toBeNull();
      expect(tr.querySelector('a.ac-try')?.getAttribute('href')).toBe(`../?sample&cmd=${name}`);
    });
    expect(doc.querySelector('.ac-top')!.getAttribute('aria-labelledby')).toBe('ac-top-title');
  });

  it('분류 목록은 분류마다 ./#cat-갈래 링크(그 절이 있다), 절마다 제목과 표 이름이 이어진다', () => {
    const links = [...doc.querySelectorAll<HTMLAnchorElement>('.ac-cats a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(DATA.categories.map((c) => `./#cat-${c.id}`));
    for (const c of DATA.categories) {
      const s = doc.getElementById(`cat-${c.id}`)!;
      const h = doc.getElementById(`cat-${c.id}-title`)!;
      expect(s.getAttribute('aria-labelledby')).toBe(h.id);
      expect(s.querySelector('table')!.getAttribute('aria-labelledby')).toBe(h.id);
      expect(h.textContent).toBe(`${c.title} ${c.commands.length}`);
    }
  });

  it('찾기 칸: 숨긴 채 이름표·입력·상태 칸(role=status)과 알림 글 둘이 있다(스크립트가 켠다)', () => {
    const box = doc.getElementById('ac-search')!;
    expect(box.hidden).toBe(true);
    expect(box.getAttribute('role')).toBe('search');
    expect(doc.querySelector('label[for="ac-q"]')?.textContent).toBe('명령 찾기');
    expect(doc.getElementById('ac-q')!.getAttribute('type')).toBe('search');
    expect(doc.getElementById('ac-count')!.getAttribute('role')).toBe('status');
    expect(doc.getElementById('ac-msg-found')!.textContent).toBe('찾은 명령 {0}개');
    expect(doc.getElementById('ac-msg-none')!.hidden).toBe(true);
    // 광고 자리 하나 — 자주 쓰는 단축키 절 뒤, 분류표 절 앞
    const ad = doc.querySelectorAll('#cv-ad');
    expect(ad).toHaveLength(1);
    expect(ad[0]!.previousElementSibling?.querySelector('#ac-top-title')).not.toBeNull();
    expect(ad[0]!.nextElementSibling?.querySelector('#ac-search')).not.toBeNull();
  });

  it('끝 줄: 도면 편집기 열기(../)·두 변환 쪽·도구 목록', () => {
    const hrefs = [...doc.querySelectorAll('footer a')].map((a) => a.getAttribute('href'));
    expect(hrefs).toContain('../');
    for (const p of ['dwg-version-converter/', 'dwg-pdf-converter/']) expect(hrefs).toContain(`https://gyutae-kim.github.io/opencad-dwgdxf/${p}`);
  });
});

describe('나) 찾기 칸', () => {
  it('줄 맞추기: 이름·단축키는 앞부터(대소문자 무시), 하는 일은 두 글자부터', () => {
    const row = { keys: ['TRIM', 'TR'], text: '자르기' };
    expect(rowMatches(row, '')).toBe(true);
    expect(rowMatches(row, 'tr')).toBe(true);
    expect(rowMatches(row, 'TRI')).toBe(true);
    expect(rowMatches(row, 'rim')).toBe(false);
    expect(rowMatches(row, '자르')).toBe(true);
    expect(rowMatches(row, '자')).toBe(false);
    expect(rowMatches({ keys: ['COPY', 'CO', 'CP'], text: 'copy' }, 'c')).toBe(true);
    expect(rowMatches({ keys: ['LINE', 'L'], text: 'line' }, 'c')).toBe(false);
  });

  it('입력하면 맞는 줄만, 맞는 줄이 없는 분류는 숨기고 상태 칸에 찾은 수 · 없으면 알림 · 지우면 모두', () => {
    const doc = new JSDOM(HTML).window.document as Document;
    const root = doc.getElementById('app')!;
    mountSearch(root);
    const input = doc.getElementById('ac-q') as HTMLInputElement;
    const status = doc.getElementById('ac-count')!;
    const shown = () => [...doc.querySelectorAll<HTMLTableRowElement>('.ac-cat tbody tr')].filter((tr) => !tr.hidden).map((tr) => tr.id);
    const type = (v: string) => {
      input.value = v;
      input.dispatchEvent(new doc.defaultView!.Event('input'));
    };
    expect(doc.getElementById('ac-search')!.hidden).toBe(false);
    type('tr');
    expect(shown()).toContain('TRIM');
    expect(shown()).not.toContain('LINE');
    expect(status.textContent).toBe(`찾은 명령 ${shown().length}개`);
    expect(doc.getElementById('cat-draw')!.hidden).toBe(!shown().some((n) => DATA.categories[0]!.commands.some((c) => c.name === n)));
    type('자르기');
    expect(shown()).toContain('TRIM');
    type('zzzz');
    expect(shown()).toEqual([]);
    expect(status.textContent).toBe('찾는 명령이 없습니다. 다른 이름이나 낱말로 찾아 보세요.');
    expect([...doc.querySelectorAll<HTMLElement>('.ac-cat')].every((s) => s.hidden)).toBe(true);
    type('');
    expect(shown()).toHaveLength(DATA.count);
    expect(status.textContent).toBe('');
  });

  it('쪽 안 링크: 지금 쪽과 같은 쪽을 가리키면 #이름만 남긴다(검색 글·index.html을 지킨다), 다른 쪽은 그대로', () => {
    const doc = new JSDOM(HTML, { url: 'https://gyutae-kim.github.io/opencad-dwgdxf/autocad-commands/index.html?utm_source=x' }).window.document as Document;
    localAnchors(doc, new URL(doc.URL));
    expect(doc.querySelector('.ac-top td a')!.getAttribute('href')).toBe(`#${DATA.top[0]!.name}`);
    expect(doc.querySelector('.ac-cats a')!.getAttribute('href')).toBe('#cat-draw');
    expect(doc.querySelector('a.ac-try')!.getAttribute('href')).toBe('../?sample&cmd=LINE');
  });
});

describe('다) 번역', () => {
  /** body의 한국어 글 마디·번역기가 옮기는 속성 */
  const messages = (() => {
    const b = body(HTML);
    const out = new Set<string>();
    const walk = b.ownerDocument.createTreeWalker(b, 4);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = normalize(n.nodeValue ?? '');
      if (HANGUL.test(t)) out.add(t);
    }
    b.querySelectorAll('*').forEach((el: Element) => {
      for (const a of ['alt', 'title', 'aria-label', 'placeholder']) {
        const v = el.getAttribute(a);
        if (v && HANGUL.test(v)) out.add(normalize(v));
      }
    });
    return [...out];
  })();
  const own = JSON.parse(read('site/pages/autocad-commands.json'));
  const metaTexts = [PAGE.name, ...JSON.stringify(own).match(/"(?:[^"\\]|\\.)*"/g)!.map((q) => JSON.parse(q) as string)].filter((t) => HANGUL.test(t));

  it('정적 글 마디·속성·쪽 사이트 정보는 네 사전의 통째 열쇠다(수를 끼운 소개·「이름 써 보기」 이름은 틀 열쇠 {0})', () => {
    expect(messages.length).toBeGreaterThan(300);
    const lead = normalize(TEMPLATE.match(/<p class="cv-lead">([\s\S]*?)<\/p>/)![1]!.replace('<!-- autocad-commands:count -->', '{0}'));
    const templates = (m: string) => (/^\S+ 써 보기$/.test(m) ? '{0} 써 보기' : m.includes(`명령 ${DATA.count}개`) ? lead : m);
    const missing = LANGS.flatMap((l) => {
      const d = load(l);
      return [...new Set([...messages, ...metaTexts].map(templates))].filter((m) => !d[m]).map((m) => `${l}: ${m}`);
    });
    expect(missing).toEqual([]);
    expect(Object.keys(own).sort()).toEqual(['application', 'description', 'title']);
    expect(own.title).toMatch(/AutoCAD 명령어·단축키 사전.*캐드 단축키 모음/);
    expect(own.application.applicationCategory).toBe('ReferenceApplication');
    expect(PAGE.name).toBe('AutoCAD 명령어 사전');
    expect(PAGE.url).toBe('https://gyutae-kim.github.io/opencad-dwgdxf/autocad-commands/');
  });

  it('공용 번역기로 옮긴 다른 언어 쪽: 한국어가 남지 않고, 쪽 안 링크는 그 쪽 언어 주소 + #이름, 써 보기·편집기 링크는 앱의 그 언어 주소', () => {
    const built = HTML.replace('<!-- site-metadata -->', `<!-- localized-metadata:start -->${site.renderMetadata('ko', PAGE)}<!-- localized-metadata:end -->`);
    for (const l of LANGS) {
      const doc = new JSDOM(localizeHtml(built, l, site, PAGE)).window.document as Document;
      const app = `https://gyutae-kim.github.io/opencad-dwgdxf/${l}/`;
      expect(doc.querySelector('.ac-top td a')!.getAttribute('href'), l).toBe(`${PAGE.url}${l}/#${DATA.top[0]!.name}`);
      expect(doc.querySelector('.ac-cats a')!.getAttribute('href'), l).toBe(`${PAGE.url}${l}/#cat-draw`);
      const tries = [...doc.querySelectorAll('.ac-cat a.ac-try')].map((a) => a.getAttribute('href'));
      expect(tries.length, l).toBe(DATA.tryCount);
      expect(tries.every((h) => h!.startsWith(`${app}?sample&cmd=`)), l).toBe(true);
      expect(doc.getElementById('TRIM')!.querySelector('a.ac-try')!.getAttribute('aria-label'), l).toBe(translate('{0} 써 보기', l).replace('{0}', 'TRIM'));
      expect([...doc.querySelectorAll('a')].filter((a) => a.getAttribute('href') === app).length, l).toBe((TEMPLATE.match(/href="\.\.\/"/g) ?? []).length);
      const b = doc.body;
      b.querySelectorAll('script, [data-static-languages]').forEach((el: Element) => el.remove());
      const attrs = [...b.querySelectorAll('[aria-label], [placeholder], [title]')].flatMap((el) => ['aria-label', 'placeholder', 'title'].map((a) => el.getAttribute(a) ?? ''));
      const left = [b.textContent ?? '', ...attrs].join('\n').split('\n').filter((line) => HANGUL.test(line));
      expect(left, l).toEqual([]);
      expect(doc.title, l).not.toMatch(HANGUL);
      expect(doc.querySelector('meta[name="description"]')!.getAttribute('content'), l).not.toMatch(HANGUL);
      expect(doc.querySelector('link[rel="canonical"]')!.getAttribute('href'), l).toBe(`${PAGE.url}${l}/`);
      const ld = JSON.parse(doc.querySelector('script[type="application/ld+json"]')!.textContent!);
      expect(JSON.stringify(ld), l).not.toMatch(HANGUL);
      expect(ld['@graph'][0]['@type'], l).toBe('WebApplication');
    }
  });
});

describe('라) 사실', () => {
  it('휴대폰 안내의 명령은 보기 모드가 여는 명령 가운데 써 보기 가능한 것과 같다(src/app/trycmd.ts)', () => {
    const line = TEMPLATE.match(/휴대폰의 보기 모드에서는[^<]*\(([A-Z·]+)\)/)![1]!.split('·').sort();
    expect(line).toEqual([...VIEW_COMMANDS].filter((n) => tryable.has(n)).sort());
  });
});
