/**
 * 744차: 대화 상자가 휴대폰 폭(390px)과 긴 낱말의 언어에서 잘리거나 화면 밖으로 나가지 않게 하는 꼴(화면 셈 표는 docs/CHANGELOG.md 744차 절).
 * jsdom은 배치를 재지 않으므로 그 꼴을 글로 본다:
 *  (가) 상자 안 줄에 바로 적은 열 폭(style의 grid-template-columns)은 px 합이 휴대폰 상자 몸 폭을 넘지 않는다 — 넘는 열은 .dlg-cols의 --cols로 주어 좁은 창에서 쌓는다
 *      (고치기 전: 치수 스타일 관리자·수정, 문자 스타일이 180~194px 넘쳐 「수정…」 단추가 화면 밖).
 *  (나) 고르기 칸은 고른 글이 넘치면 넓어지거나 아랫줄로 내려간다(styles.css·mgr-ui.ts의 field-sizing 규칙).
 *  (다) 옵션 창의 긴 고르기 항목은 휴대폰 한 줄에 들어가는 길이다(다섯 언어).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const read = (f: string) => readFileSync(join(ROOT, f), 'utf8');
const css = read('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
/** 390px 화면의 상자 몸 안쪽 폭: 바깥 여백 8 × 2, 테두리 1 × 2, 몸 여백 12 × 2 */
const BODY = 390 - 16 - 2 - 24;

/** 열 차례의 가장 작은 폭(px로 적은 것만 — fr·auto는 0, minmax는 앞 값) */
function minWidth(cols: string, gap: number): number {
  const tracks = cols.match(/minmax\([^)]*\)|repeat\([^)]*\)|\S+/g) ?? [];
  return tracks.reduce((a, t) => a + (parseFloat(/^(?:minmax\()?(\d+(?:\.\d+)?)px/.exec(t)?.[1] ?? '0') || 0), 0) + gap * (tracks.length - 1);
}

describe('744차: 대화 상자는 휴대폰 폭과 긴 낱말에서도 다 보인다', () => {
  it('(가) 바로 적은 열 폭은 휴대폰 상자 몸 폭 안이고, 넘는 열은 .dlg-cols로 쌓인다', () => {
    const files = (readdirSync(join(ROOT, 'src/app'), { recursive: true }) as string[]).filter((f) => f.endsWith('.ts'));
    const wide: string[] = [];
    let seen = 0;
    let stacked = 0;
    for (const f of files) {
      const text = read(join('src/app', f));
      for (const m of text.matchAll(/style: '([^']*grid-template-columns:([^;']+)[^']*)'/g)) {
        seen++;
        const w = minWidth(m[2]!, Number(/(?:^|;)gap:(?:\d+(?:px)? )?(\d+)px/.exec(m[1]!)?.[1] ?? 8));
        if (w > BODY) wide.push(`${f}: ${m[2]} — ${w}px`);
      }
      for (const m of text.matchAll(/class: 'dlg-cols', style: '--cols:([^;']+)/g)) if (minWidth(m[1]!, 12) > BODY) stacked++;
    }
    expect(wide).toEqual([]);
    expect(seen).toBeGreaterThan(5);
    // 치수 스타일 관리자·수정, 문자 스타일
    expect(stacked).toBe(3);
    expect(css).toMatch(/\.dlg-cols \{[^}]*grid-template-columns: var\(--cols\)/);
    expect(css).toMatch(/@media \(max-width: 759\.98px\) \{\s*\.dlg-cols \{\s*grid-template-columns: minmax\(0, 1fr\);/);
  });

  it('(나) 고르기 칸은 고른 글이 넘칠 때만 넓어지고(190px부터) 자리가 없으면 이름 아랫줄로 내려간다', () => {
    const rule = /\.form \.form-row select \{\s*(width: auto;[^}]*)\}/.exec(css)?.[1] ?? '';
    for (const d of ['min-width: 190px', 'max-width: 100%', 'justify-self: start', 'field-sizing: content']) expect(rule).toContain(d);
    expect(css).toMatch(/\.form-row:has\(> select\) \{\s*display: flex;\s*flex-wrap: wrap;/);
    const mgr = read('src/app/mgr-ui.ts');
    expect(mgr).toContain('.mgr-row:has(> select){display:flex;flex-wrap:wrap;');
    expect(mgr).toMatch(/\.mgr-row > select\{[^}]*field-sizing:content/);
    // 치수 스타일 수정 창: 이름이 한 글자 폭까지 밀리지 않는다
    expect(css).toMatch(/\.ds-row > span:first-child \{\s*flex: 1 1 130px;/);
  });

  it('(다) 옵션 창의 고르기 항목은 휴대폰 한 줄(글자 16px에 293px 안쪽 — 745차)에 들어가는 길이다', () => {
    const labels = [...read('src/app/options.ts').matchAll(/\{ value: '[^']*', label: '([^']+)' \}/g)].map((m) => m[1]!);
    expect(labels.length).toBeGreaterThan(10);
    // 글자 폭 어림(화면에서 잰 값 — 12px 글꼴): 한글·한자·가나 12.5px, 그 밖 5.6px. 손가락 기기의 칸 글자는 16px라 그 4/3
    const px = (s: string) => [...s].reduce((a, c) => a + (/[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7a3\uff01-\uff60]/.test(c) ? 12.5 : 5.6), 0) * (16 / 12);
    const long: string[] = [];
    for (const l of ['ko', 'en', 'de', 'ja', 'zh-CN']) {
      const d = l === 'ko' ? null : (JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>);
      for (const k of labels) {
        const v = d ? (d[k] ?? k) : k;
        if (px(v) > 293) long.push(`${l}: ${v} — ${Math.round(px(v))}px`);
      }
    }
    expect(long).toEqual([]);
  });
});
