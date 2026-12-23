/**
 * 768차: 번역 화면 시험이 쓰는 오르기 도우미(tests/fast-closest.ts)가 jsdom의 closest와 같은 답을 내는지.
 * 도우미는 요소의 이름(태그 · 클래스 · 속성)이 표에 있을 때만 선택자를 확인하므로, 이름을 잘못 뽑으면 말없이 놓친다. 선택자의 꼴마다 모든 요소에서 견준다.
 */
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fastClosest } from './fast-closest';
const { JSDOM } = createRequire(import.meta.url)('jsdom');

/** 번역층의 SKIP 그대로 */
const SKIP = readFileSync(new URL('../src/app/i18n.ts', import.meta.url), 'utf8').match(/const SKIP = '([^']+)'/)![1]!;
const HTML = `<!doctype html><body class="app">
  <div class="docname wide"><b>이름</b><span title="a, b">쉼표</span></div>
  <div translate="no"><i>그대로</i></div><div translate="yes"><i>옮김</i></div>
  <div class="boot-recent-list"><button><em>최근</em></button></div><button><em>밖</em></button>
  <div contenteditable="false"><u>1</u></div><div contenteditable="true"><u>2</u></div><div contenteditable><u>3</u></div>
  <section data-i18n-skip><p class="cmd-input x">명령</p></section><pre><code>글</code></pre>
  <svg viewBox="0 0 1 1"><g class="Layer-Name"><text>그림</text></g></svg>
  <label><input type="TEXT"><textarea></textarea><select><option>1</option></select></label>
  <article class="a:b 한글"><h2 lang="KO">제목</h2><font><font>번역</font></font></article>
  <ul><li class="on"><a href="#x">가</a></li><li><a>나</a></li></ul></body>`;
const SELECTORS = [
  SKIP,
  '[translate="no"], [data-i18n-skip]',
  'div', 'li', '*', '.on', '.layer-name', '.Layer-Name', '[title]', '[title="a, b"]', '[type="text"]', '[LANG]', 'text', 'svg text',
  'ul > li', 'ul>li.on', 'li + li', 'section ~ pre code', '.boot-recent-list button', 'button:not(.boot-recent-list button)',
  ':not(div, body, html)', 'div:not([translate])', '[contenteditable]:not([contenteditable="false"])', ':is(pre, .on) > *', 'li:first-child',
  '.a\\:b', '.한글', '[class~="wide"]', '[class^="doc"], a[href]', 'body.app',
];

describe('오르기 도우미는 jsdom의 closest와 같다(768차)', () => {
  const doc = new JSDOM(HTML).window;
  const all = Array.from(doc.document.querySelectorAll('*')) as Element[];
  const want = new Map(SELECTORS.map((s) => [s, all.map((e) => e.closest(s))]));
  fastClosest(doc.Element.prototype);

  it.each(SELECTORS)('%s', (s) => {
    const got = all.map((e) => e.closest(s));
    expect(got.map((e, i) => e === want.get(s)![i])).toEqual(all.map(() => true));
    // 맞는 요소와 맞지 않는 요소가 모두 있어야 견준 것이다(*은 모두 맞고, 대소문자가 다른 클래스는 하나도 맞지 않는다)
    if (s !== '*') expect(got.some((e) => !e)).toBe(true);
    if (s !== '.layer-name') expect(got.some((e) => e)).toBe(true);
  });
  it('잘못된 선택자는 부를 때마다 SyntaxError', () => {
    for (let i = 0; i < 2; i++) expect(() => all[0]!.closest('div[')).toThrow();
  });
});
