/**
 * 478차: 통째 물음 자체가 영어·독일어 화면에 한국어로 남던 것(명령행 물음 줄·기록 줄·휴대폰 카드·커서 옆 안내가 모두 같은 번역을 쓴다).
 * - 477차 셈(커서 옆 안내 꼴)이 남긴 약 18곳을 478차 셈(.runtime 셈 — 통째 꼴, 도우미 안 조건 갈래를 부르는 자리 인자로 가르고 뒤집힌 조건 키워드 짝·
 *   늘 있는 기본값을 거짓 갈래로 뺌)으로 다시 세니 진짜 어김은 넷: -LAYERSTATE 편집의 도면층 이름 리스트 물음(inState가 「켜기할」·「색상 30에 대한」을
 *   끼움 — 열쇠는 틀 「{0} 도면층의 이름 리스트 입력:」뿐이라 끼운 한국어가 남음)·VPLAYER 동결/동결 해제/재설정(틀 「{0} 도면층 이름 입력 또는 <…>:」)·
 *   SSX 필터 값 물음(틀 「>>추가할 {0} 입력{1}/…」 — 끼운 이름·「(지금 …)」이 남음)·PEDIT 폭(W)(기본값 없는 물음에 도우미가 쌍점을 붙임 — 본문 열쇠만 있었음).
 *   477차 목록의 -LAYER 일곱·ARRAY 그립·PLINE 호 둘은 부르는 자리가 넘기지 않는 갈래였다(진짜 물음은 이미 옮겨짐).
 * - 고침: 사전 넷에 통째 열쇠(끼우는 낱말마다 · 수·이름이 드는 것은 틀). 코드 바꿈 0.
 * - 가드(앞 가드가 못 잡은 까닭: askprompt475는 키워드가 덧붙는 물음만, asktip477은 통째가 이미 한국어를 남기는 물음을 건너뜀 — 둘 다 끼운 낱말을 「1」로 봐
 *   틀에 맞았다): (1) 쌍점을 도우미가 붙이는 기본값 없는 물음, (2) 조건으로 낱말을 고르는 템플릿 물음의 갈래, (3) 표로 끼우는 SSX 이름 — 영어·독일어 한글 0.
 * - 진짜 명령(cmds2 하네스): -LAYERSTATE 편집 옵션 열둘·SSX 색상 두 꼴·PEDIT 폭의 물음을 영어·독일어 통째·커서 옆 안내로 — 한글 0.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerExpressSelectCommands } from '../src/app/express-select';
import { guardedTranslate, translateTail, uiTextGuarded } from '../src/app/fileguard';
import { registerLayerStateCommands } from '../src/app/layerstate';
import { registerPeditCommands } from '../src/app/modify2-pedit';
import { SSX_LABEL } from '../src/edit/express/ssx';
import { registerCatalog, translate } from '../site/i18n-core.mjs';
import { makeHarness } from './cmds2/harness';
import { perCommandGroups } from './drawmod/groups';
import { lw } from './edit/make';

const LANGS = ['en', 'de'] as const;
type Lang = (typeof LANGS)[number];
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${lang}.json`, import.meta.url), 'utf8'));
for (const l of ['en', 'de', 'ja', 'zh-CN']) registerCatalog(l, load(l));

// 화면 언어(location — uiTextGuarded가 읽음)는 시험 안 도우미가 걸고 시험마다 되돌린다(isolation462)
afterEach(() => vi.unstubAllGlobals());
const inLanguage = (l: Lang): void => {
  vi.stubGlobal('location', { href: `https://gyutae-kim.github.io/opencad-dwgdxf/${l}/` });
};
/** 명령행 물음 줄·기록 줄·휴대폰 카드의 통째 번역(fileguard 번역층 길) */
const whole = (q: string, l: Lang): string => {
  const tr = (s: string): string => guardedTranslate(s, l) ?? translate(s, l);
  return translateTail(q, tr(q), tr, l);
};
/** 영어·독일어 통째 번역에 한글이 남는 물음(「언어: 물음 → 번역」) */
const leftovers = (qs: Iterable<string>): string[] => {
  const out: string[] = [];
  for (const l of LANGS) for (const q of qs) if (HANGUL.test(whole(q, l))) out.push(`${l}: ${JSON.stringify(q)} → ${JSON.stringify(whole(q, l))}`);
  return out;
};
const unmark = (s: string): string => s.replace(new RegExp(`[${String.fromCharCode(0x2068)}${String.fromCharCode(0x2069)}]`, 'g'), '');

// ---------------------------------------------------------------- 소스 글 훑기(asktip477 꼴 — 글·템플릿·주석을 건너뜀)
const SRC = new URL('../src/app/', import.meta.url);
const walk = (dir: URL, pre = ''): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(`${e.name}/`, dir), `${pre}${e.name}/`) : e.name.endsWith('.ts') ? [`${pre}${e.name}`] : []));
const FILES = walk(SRC).map((f) => ({ f, src: readFileSync(new URL(f, SRC), 'utf8') }));

const skipString = (s: string, i: number): number => {
  const q = s[i];
  for (i++; i < s.length; i++) {
    if (s[i] === '\\') i++;
    else if (s[i] === q || s[i] === '\n') return i;
  }
  return i;
};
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
/** 파일 글 안의 템플릿 글(여는 자리 · 역따옴표까지 원문) */
const templates = (s: string): { at: number; raw: string }[] => {
  const out: { at: number; raw: string }[] = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '/' && s[i + 1] === '/') i = lineEnd(s, i);
    else if (c === '/' && s[i + 1] === '*') i = commentEnd(s, i);
    else if (c === "'" || c === '"') i = skipString(s, i);
    else if (c === '`') {
      const end = skipTemplate(s, i);
      out.push({ at: i, raw: s.slice(i, end + 1) });
      i = end;
    }
  }
  return out;
};
const cook = (s: string): string =>
  s.replace(/\\(?:u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|([\s\S]))/g, (_m, a?: string, b?: string, c?: string, ch?: string) => {
    const hex = a ?? b ?? c;
    if (hex) return String.fromCodePoint(parseInt(hex, 16));
    return ch === 'n' ? '\n' : ch === 't' ? '\t' : (ch ?? '');
  });
const Q = String.raw`'((?:[^'\\\n]|\\.)*)'`;
/** 조건 식의 고른 글 갈래(「c ? 'a' : d ? 'b' : 'c'」 — 시험 식은 따옴표 글을 품어도 되고, 고른 값은 모두 따옴표 글) — 그 꼴이 아니면 null */
const choices = (e: string): string[] | null => {
  const last = new RegExp(`^\\s*${Q}\\s*$`).exec(e);
  if (last) return [cook(last[1]!)];
  const m = new RegExp(`^\\s*(?:[^?'"\`]|${Q})+?\\?\\s*${Q}\\s*:([\\s\\S]+)$`).exec(e);
  if (!m) return null;
  const rest = choices(m[3]!);
  return rest && [cook(m[2]!), ...rest];
};
/** 템플릿 원문 → 식이 모두 조건 낱말 고르기면 보일 글 갈래(64까지), 아니면 null */
const choiceAlternatives = (raw: string): string[] | null => {
  const body = raw.slice(1, -1);
  let alts = [''];
  let run = '';
  let n = 0;
  for (let i = 0; i < body.length; i++) {
    if (body[i] === '\\') {
      run += body.slice(i, i + 2);
      i++;
    } else if (body[i] === '$' && body[i + 1] === '{') {
      const end = skipBraces(body, i + 1);
      const xs = choices(body.slice(i + 2, end));
      if (!xs) return null;
      const t = cook(run);
      alts = alts.flatMap((a) => xs.map((x) => a + t + x)).slice(0, 64);
      run = '';
      n++;
      i = end;
    } else run += body[i];
  }
  const t = cook(run);
  return n ? alts.map((a) => a + t) : null;
};

/** (2) 조건으로 낱말을 고르는 템플릿 물음(한글·쌍점 끝) → 자리들 */
const CHOICE_PROMPTS = new Map<string, string[]>();
/** (1) 쌍점을 도우미가 붙이는 기본값 없는 물음: getDistance·askLength(ctx, 글, 기준점) · askNumber(modify2-util — ctx, 글, null) → 「글:」 */
const HELPER_PROMPTS = new Map<string, string[]>();
const HELPER = new RegExp(`\\b(?:getDistance|askLength)\\(ctx, ${Q}, [^,()]+\\)|\\baskNumber\\(ctx, ${Q}, null\\b`, 'g');
for (const { f, src } of FILES) {
  const line = (at: number): string => `${f}:${src.slice(0, at).split('\n').length}`;
  for (const { at, raw } of templates(src))
    for (const alt of choiceAlternatives(raw) ?? []) {
      const q = unmark(alt).trimEnd();
      if (HANGUL.test(q) && /[:：]$/.test(q)) CHOICE_PROMPTS.set(q, [...(CHOICE_PROMPTS.get(q) ?? []), line(at)]);
    }
  for (const m of src.matchAll(HELPER)) {
    const q = `${cook(m[1] ?? m[2]!)}:`;
    HELPER_PROMPTS.set(q, [...(HELPER_PROMPTS.get(q) ?? []), line(m.index)]);
  }
}

describe('통째 물음이 영어·독일어로 한국어 없이 — 정적 가드(478차)', () => {
  it('쌍점을 도우미가 붙이는 기본값 없는 물음(getDistance·askLength 인자 셋, askNumber 기본값 null)의 「글:」', () => {
    const bad = leftovers(HELPER_PROMPTS.keys());
    expect(bad, `한글이 남는 물음 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
    // 시험 전제: 훑기가 그런 자리를 찾는다(PEDIT 폭 — 478차 어김 자리 포함)
    expect(HELPER_PROMPTS.size, [...HELPER_PROMPTS.keys()].join(' | ')).toBeGreaterThanOrEqual(8);
    expect(HELPER_PROMPTS.has('모든 세그먼트에 대한 새 폭 지정:')).toBe(true);
  });

  it('조건으로 낱말을 고르는 템플릿 물음(${c ? "…" : "…"})의 갈래마다', () => {
    const bad = leftovers(CHOICE_PROMPTS.keys());
    expect(bad, `한글이 남는 갈래 ${bad.length}\n${bad.slice(0, 40).join('\n')}`).toEqual([]);
    // 시험 전제: VPLAYER 세 갈래를 포함해 넉넉히 찾는다(478차 셈 94 갈래)
    for (const w of ['동결할', '동결 해제할', '재설정할']) expect(CHOICE_PROMPTS.has(`${w} 도면층 이름 입력 또는 <객체를 선택하여 도면층 선택>:`), w).toBe(true);
    expect(CHOICE_PROMPTS.size).toBeGreaterThan(80);
  });

  it('SSX 필터 값 물음 — 표(SSX_LABEL)로 끼우는 이름마다, 지금 값이 있을 때와 없을 때', () => {
    const now = `(지금 ${String.fromCharCode(0x2068)}A${String.fromCharCode(0x2069)})`;
    const qs = Object.values(SSX_LABEL).flatMap((n) => [`>>추가할 ${n} 입력/<Enter = 필터에서 빼기>:`, `>>추가할 ${n} 입력${now}/<Enter = 필터에서 빼기>:`]);
    expect(qs).toHaveLength(16);
    const bad = leftovers(qs);
    expect(bad, `한글이 남는 물음 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------- 진짜 명령(cmds2 하네스 — 명령이 낸 물음 그대로)
/** 하네스가 모은 물음 → 영어·독일어 통째와 커서 옆 안내(끝 쌍점을 자른 꼴 — uiTextGuarded)에 남은 한글 */
const shownLeft = (qs: string[]): string[] => {
  const out = leftovers(qs);
  for (const l of LANGS) {
    inLanguage(l);
    for (const q of qs) {
      const tip = q.replace(/\[.*$/, '').replace(/:\s*$/, '');
      if (HANGUL.test(uiTextGuarded(tip))) out.push(`${l} 안내: ${JSON.stringify(tip)} → ${JSON.stringify(uiTextGuarded(tip))}`);
    }
  }
  return out;
};

describe('진짜 명령의 물음을 영어·독일어로(478차)', () => {
  it('-LAYERSTATE 편집: 옵션 열둘(켜기·끄기·동결·동결해제·잠금·잠금해제·플롯·색상·선종류·선가중치·투명도·제거)의 도면층 이름 리스트 물음', async () => {
    const h = makeHarness();
    registerLayerStateCommands(h.app);
    await h.run('-LAYERSTATE', ['S', 'E1', '', '']);
    await h.run('-LAYERSTATE', ['E', 'E1', 'ON', '', 'OFF', '', 'F', '', 'T', '', 'LO', '', 'U', '', 'P', '', '', 'C', '30', '', 'L', '', '', 'LW', '0.25', '', 'TR', '50', '', 'R', '', '', '']);
    const qs = h.prompts.filter((p) => p.endsWith('도면층의 이름 리스트 입력:'));
    expect(qs).toEqual([
      '켜기할 도면층의 이름 리스트 입력:',
      '끄기할 도면층의 이름 리스트 입력:',
      '동결할 도면층의 이름 리스트 입력:',
      '동결해제할 도면층의 이름 리스트 입력:',
      '잠금할 도면층의 이름 리스트 입력:',
      '잠금해제할 도면층의 이름 리스트 입력:',
      '이 플롯 기본 설정에 대한 도면층의 이름 리스트 입력:',
      '색상 30에 대한 도면층의 이름 리스트 입력:',
      '선종류 "Continuous"에 대한 도면층의 이름 리스트 입력:',
      '선가중치 0.25mm에 대한 도면층의 이름 리스트 입력:',
      '투명도 50%에 대한 도면층의 이름 리스트 입력:',
      '상태에서 제거할 도면층의 이름 리스트 입력:',
    ]);
    const bad = shownLeft(qs);
    expect(bad, `한글이 남은 물음 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });

  it('SSX 색상 필터 값 물음(지금 값 없음 · 있음)과 PEDIT 폭(W)', async () => {
    const h = perCommandGroups(makeHarness());
    registerExpressSelectCommands(h.app);
    registerPeditCommands(h.app);
    await h.run('SSX', ['', 'C', '1', 'C', '', '']);
    const pl = h.add({ ...lw([[0, 0], [10, 0], [10, 10]]), handle: '' });
    await h.run('PEDIT', [{ pick: pl.handle, at: [5, 0] }, 'W', '1', '']);
    const qs = h.prompts.filter((p) => p.startsWith('>>추가할') || p.startsWith('모든 세그먼트'));
    expect(qs).toEqual(['>>추가할 색상 입력/<Enter = 필터에서 빼기>:', '>>추가할 색상 입력(지금 1)/<Enter = 필터에서 빼기>:', '모든 세그먼트에 대한 새 폭 지정:']);
    const bad = shownLeft(qs);
    expect(bad, `한글이 남은 물음 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });
});
