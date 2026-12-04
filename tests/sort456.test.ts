/**
 * 456차 (A) 목록 정렬·이름 비교 감사 — 재발 막기(소스 글·비교 함수만 — 앱을 세우지 않는다).
 * 가) nameOrder(src/app/nameorder.ts): 다섯 화면 언어에서 숫자는 수로(「T2 < t3 < T10」·「Part9 < Part10 < part11」), 대소문자·악센트는
 *     같은 글자 다음(「a < B < é」), 한글은 가나다 — 글자 무리 차례는 한국어 화면만 한글이 라틴 앞. 화면 언어가 비면(Node·워커) 한국어.
 *     실행 환경 지역(LANG·LC_ALL)을 읽지 않는다 — 456차에 로컬 기본과 C.UTF-8로 한 번씩 돌려 같음을 봤다(progress).
 * 나) 고친 넷(도면층 판·블록 팔레트·삽입 대화 상자·BEDIT 목록)은 nameOrder로 세운다(고치기 전: 한국어 고정 글자 차례 셋 — 「Layer10」이
 *     「Layer9」 앞, BEDIT는 지역 인자 없음 — 환경 지역에 따라 한글·라틴 차례가 갈림).
 * 다) src의 지역 인자 없는 localeCompare 부름(실행 환경 지역을 따름)은 표와 같다 — 영문 고정 셋은 셈 밖, 나머지는 다음 차수.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screenLanguage } from '../src/app/i18n';
import { nameOrder } from '../src/app/nameorder';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rel = (f: string): string => relative(ROOT, f).split('\\').join('/');
const read = (f: string): string => readFileSync(join(ROOT, f), 'utf8');
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
  });

const LANGS = ['ko', 'en', 'de', 'ja', 'zh-CN'] as const;
/** 화면 언어가 l인 동안 이름들을 nameOrder로 세운다(번역층이 정하는 칸 — datetext.ts screenLocale이 먼저 읽는다) */
const sorted = (l: string, names: readonly string[]): string[] => {
  screenLanguage.value = l;
  try {
    return [...names].sort(nameOrder);
  } finally {
    screenLanguage.value = '';
  }
};

afterEach(() => {
  screenLanguage.value = '';
});

describe('456차 (A) 사람에게 보이는 이름 목록의 차례', () => {
  it('가) nameOrder — 다섯 화면 언어에서 숫자는 수로, 대소문자·악센트는 같은 글자 다음, 한글은 가나다(한국어 화면만 한글이 라틴 앞)', () => {
    const fails: string[] = [];
    const want = (l: string, names: readonly string[], exp: readonly string[]) => {
      const got = sorted(l, names);
      if (got.join(' < ') !== exp.join(' < ')) fails.push(`${l || '(빈 언어)'}: ${got.join(' < ')} — 기대 ${exp.join(' < ')}`);
    };
    for (const l of LANGS) {
      want(l, ['T10', 't3', 'T2'], ['T2', 't3', 'T10']);
      want(l, ['part11', 'Part10', 'Part9'], ['Part9', 'Part10', 'part11']);
      want(l, ['Layer10', 'Layer9', 'layer11', 'Layer1'], ['Layer1', 'Layer9', 'Layer10', 'layer11']);
      want(l, ['é', 'B', 'a'], ['a', 'B', 'é']);
      want(l, ['나', '가'], ['가', '나']);
      const first = sorted(l, ['a', '가'])[0];
      if (first !== (l === 'ko' ? '가' : 'a')) fails.push(`${l}: 글자 무리 첫째 「${first}」 — 한국어 화면만 한글 먼저`);
    }
    want('', ['Layer10', 'Layer9', 'a', '가'], ['가', 'a', 'Layer9', 'Layer10']);
    want('xx-invalid-!', ['B2', 'B10', 'b1'], ['b1', 'B2', 'B10']);
    // 문서 뿌리 없는 가짜 document(polish 시험 꼴 — html lang을 못 읽음)도 한국어로 세운다(456차 끝 묶음이 BEDIT 처음 값에서 잡음)
    vi.stubGlobal('document', { title: '' });
    try {
      want('', ['Layer10', 'a', '가'], ['가', 'a', 'Layer10']);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('나) 고친 넷 — 도면층 판·블록 팔레트·삽입 대화 상자·BEDIT 목록은 nameOrder로 세운다', () => {
    /** [파일, 문 첫머리(그 문의 끝 `;` 줄까지 본다), 목록] */
    const FIXED: readonly (readonly [string, string, string])[] = [
      ['src/app/ui/palettes.ts', 'const rows = [...st.doc.layers.entries()]', '도면층 판'],
      ['src/app/blkcmds-palette.ts', 'function blockNames(', '블록 팔레트(지금 도면·라이브러리 탭)'],
      ['src/app/blockinsert.ts', 'function insertable(', '삽입 대화 상자 이름 고르기·처음 값'],
      ['src/app/blocks.ts', 'const editable = [...st.doc.blocks.values()]', 'BEDIT 블록 고르기·처음 값'],
    ];
    const fails: string[] = [];
    for (const [file, head, what] of FIXED) {
      const src = read(file);
      const at = src.indexOf(head);
      if (at < 0) {
        fails.push(`${file}: 「${head}」 없음(${what})`);
        continue;
      }
      const stmt = src.slice(at, src.indexOf(';\n', at) + 1);
      if (!/\.sort\([^;]*nameOrder/.test(stmt) || /localeCompare/.test(stmt)) fails.push(`${file} ${what}: ${stmt.replace(/\s+/g, ' ').slice(0, 220)}`);
      if (!/^import \{ nameOrder \} from '(?:\.\.?\/)+nameorder';$/m.test(src)) fails.push(`${file}: nameOrder 가져오기 없음`);
    }
    expect(fails, fails.join('\n')).toEqual([]);
  });

  it('다) src의 지역 인자 없는 localeCompare 부름은 표와 같다(영문 고정 셋 — 셈 밖, 그 밖은 다음 차수)', () => {
    const EN = '영문 고정 목록(명령·별칭·시스템 변수 이름) — 셈 밖';
    const NEXT = '사람에게 보이는 이름 — 다음 차수(nameOrder로)';
    const TABLE: Readonly<Record<string, readonly [number, string]>> = {
      'src/editor.ts': [1, EN],
      'src/app/aliasedit.ts': [1, EN],
      'src/app/sysvars.ts': [1, EN],
      'src/app/vports.ts': [1, NEXT],
      'src/app/transmit.ts': [3, `${NEXT}(전송 보고서 글·외부 참조)`],
      'src/app/refs.ts': [2, NEXT],
      'src/app/annot2-leader.ts': [1, NEXT],
      'src/app/propedit.ts': [1, NEXT],
      'src/app/arctext.ts': [1, NEXT],
      'src/app/dashcmds-insert.ts': [1, NEXT],
      'src/app/ucs.ts': [1, NEXT],
      'src/app/ctblib.ts': [1, NEXT],
      'src/app/dimstyle.ts': [2, NEXT],
      'src/app/textedit/styledlg.ts': [1, NEXT],
      'src/edit/filecmds/pstyles.ts': [1, NEXT],
    };
    /** 둘째 인자(지역)가 없는 부름: 괄호 안에 쉼표가 없다(한 겹 괄호까지) */
    const BARE = /\.localeCompare\([^,()]*(?:\([^()]*\))?[^,()]*\)/g;
    const got: Record<string, number> = {};
    for (const f of walk(join(ROOT, 'src'))) {
      const n = (readFileSync(f, 'utf8').match(BARE) ?? []).length;
      if (n) got[rel(f)] = n;
    }
    const fails: string[] = [];
    for (const [f, n] of Object.entries(got)) if (TABLE[f]?.[0] !== n) fails.push(`${f}: ${n}부름(표 ${TABLE[f]?.[0] ?? '없음'}) — 사람에게 보이는 이름이면 nameOrder로, 영문 고정이면 표에 판정`);
    for (const f of Object.keys(TABLE)) if (!got[f]) fails.push(`표의 ${f}: 부름 0 — 표에서 뺀다`);
    expect(fails, fails.join('\n')).toEqual([]);
  });
});
