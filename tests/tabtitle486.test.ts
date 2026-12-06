/**
 * 486차: 도면 탭 풍선 글(여는 단추 title — 화면 읽기 프로그램의 설명)의 「· 저장하지 않은 변경 있음」이 영어·독일어 화면에 한국어로 남던 것(480차가 남긴 번역 몫 — 다시 셈).
 * - 까닭: shell.ts가 title을 「{이름} ({크기}) · 저장하지 않은 변경 있음」 한 글로 만든다. 번역층(i18n.ts value — 도면 글 지킴 먼저, 없으면 translate)은 통째·틀 열쇠로만
 *   옮기는데, 사전에는 조각 열쇠 「· 저장하지 않은 변경 있음」만 있고 틀 열쇠가 없어(닫기 단추의 「{0} 닫기」는 있음) 고친 도면마다 글 전체가 한국어 그대로였다.
 * - 고침(사전만 — 코드 바꿈 0): 틀 열쇠 「{0} · 저장하지 않은 변경 있음」을 네 사전에(값 = 있는 조각 열쇠 값 앞에 {0}). 한국어 화면은 글자 하나 바뀌지 않는다.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { guardedTranslate } from '../src/app/fileguard';
import { ft } from '../src/app/filetext';
import { registerCatalog, translate } from '../site/i18n-core.mjs';

const KEY = '{0} · 저장하지 않은 변경 있음';
const FRAG = '· 저장하지 않은 변경 있음';
const HANGUL = /[가-힣]/;
const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${lang}.json`, import.meta.url), 'utf8'));
const dict = Object.fromEntries(LANGS.map((l) => [l, load(l)])) as Record<(typeof LANGS)[number], Record<string, string>>;
for (const l of LANGS) registerCatalog(l, dict[l]);

/** 속성 글(i18n.ts value — 도면 글 지킴 먼저, 없으면 translate) */
const dom = (s: string, l: string): string => guardedTranslate(s, l) ?? translate(s, l);
/** shell.ts 탭 여는 단추 title과 같은 꼴(이름·크기·고침 — 아래 소스 글 시험이 같은 꼴임을 고정) */
const title = (name: string, size: string | undefined, dirty: boolean): string => `${ft(name)}${size ? ` (${size})` : ''}${dirty ? ' · 저장하지 않은 변경 있음' : ''}`;
const UNSAVED: Record<'en' | 'de', RegExp> = { en: /unsaved changes/, de: /nicht gespeicherte Änderungen/ };

describe('도면 탭 풍선 글의 저장 안 된 변경(486차)', () => {
  it('shell.ts 탭 title은 이름·크기·고침 조각을 한 글로 잇는다(이 시험의 title과 같은 꼴 — 한국어 원문 그대로)', () => {
    const src = readFileSync(new URL('../src/app/ui/shell.ts', import.meta.url), 'utf8');
    expect(src).toContain("`${ft(d.saveName)}${d.size ? ` (${formatBytes(d.size)})` : ''}${dirty ? ' · 저장하지 않은 변경 있음' : ''}`");
  });

  it('네 사전에 틀 열쇠가 있고 값은 있는 조각 열쇠 값 앞에 {0}(한글 0)', () => {
    for (const l of LANGS) {
      const v = dict[l][KEY];
      expect(v, l).toBe(`{0}${l === 'ja' ? '' : ' '}${dict[l][FRAG]}`);
      expect(v, l).not.toMatch(HANGUL);
    }
  });

  it('영어·독일어 화면: 고친 도면 탭 풍선 글에 한글 0(이름은 그대로)', () => {
    for (const l of ['en', 'de'] as const)
      for (const [name, size] of [['plan.dwg', '1.2 KB'], ['plan.dwg', undefined], ['평면도 A.dxf', '512 B']] as const) {
        const out = dom(title(name, size, true), l);
        const rest = out.replace(name, '');
        expect(out, `${l} ${name}`).toContain(name);
        if (size) expect(out, `${l} ${name}`).toContain(`(${size})`);
        expect(rest, `${l} ${out}`).not.toMatch(HANGUL);
        expect(rest, `${l} ${out}`).toMatch(UNSAVED[l]);
      }
  });

  it('고침 없는 탭 풍선 글은 그대로(이름·크기)', () => {
    for (const l of ['en', 'de'] as const) expect(dom(title('plan.dwg', '1.2 KB', false), l).replace(/[\u2068\u2069]/g, '')).toBe('plan.dwg (1.2 KB)');
  });
});
