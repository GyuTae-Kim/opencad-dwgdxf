/**
 * 475차: 옵션 목록 없는 물음에 키워드가 덧붙어 번역이 깨지는 꼴(474차가 배열 파일에서 찾은 것)을 명령 전체에서 막는다.
 * - App.promptOf는 키워드가 있는데 물음 글에 「[」가 없으면 「 [키워드(K)/…]:」를 물음 끝(기본값 뒤)에 덧붙인다. 그러면 명령행 앞 조각
 *   「… <기본값> [」·기록 줄·휴대폰 카드 통째가 사전 열쇠와 맞지 않아 영어·독일어·일본어·중국어 화면에 한국어 물음이 남는다.
 * - 475차 셈(진행 기록 — 형을 지운 구문 나무로 ctx.getPoint·getEntity와 그것을 감싼 도우미를 고정점까지 따라감): 어김 셋 —
 *   STRETCH 「객체 선택:」 + 선택 방식 다섯, PEDIT 「폴리선으로 변환하겠습니까? <Y>」 + 예/아니오, UNDO 뒤(B) 「이것은 모든 것을 명령 취소합니다. 확인? <Y>:」 + 예/아니오.
 *   셋을 474차 꼴(「… 또는 [옵션] <기본값>:」 — AutoCAD 차례)로 고치고 사전 넷에 통째 열쇠(명령행 앞 조각 + 옵션 번역 — 286차 규칙)를 더했다.
 * - 정적 가드(474차 배열 askNumber 가드를 넓힘): src/app 전체의 ctx.getPoint·getEntity 글 물음 가운데 늘 비지 않는 키워드를 받는 것,
 *   그리고 키워드를 늘 더하는 도우미(자동으로 찾음)를 부르는 글 물음은 「[」를 품는다(새 어김 0).
 * - 진짜 앱(영어·독일어): STRETCH·PEDIT·UNDO 뒤(B)를 친 대답으로 돌려 물음 줄·기록 줄·휴대폰 카드에 한글 0.
 * - 477차: 475차 가드가 보지 않던 꼴 셋으로 넓힘 — ① 물음 글과 키워드가 조건 글로 함께 갈리는 자리(「pts.length < 2 ? '…:' : '… [U]:'」 ↔
 *   「pts.length >= 2 ? [U] : []」 — 같은 조건이면 같은 쪽끼리, 뒤집은 조건이면 엇갈려 짝짓고, 서로 다른 조건이면 모든 짝), ② 소문자 지역 변수 키워드
 *   (「keywords: kws」 — 부르는 자리 앞의 가장 가까운 const·let 값으로 풂, 조건 값은 두 쪽 모두 비지 않을 때만), ③ 「../」 경로로 가져온 도우미
 *   (가져오기 경로를 부르는 파일 자리에서 풀어 정의 파일과 견줌 — 전에는 같은 폴더 「./파일」만). 새 어김 0.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { posix } from 'node:path';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { CommandLine } from '../src/app/commandline';
import { installFileGuard } from '../src/app/fileguard';
import { installLocalization } from '../src/app/i18n';
import { registerModifyCommands } from '../src/app/modify';
import { registerPeditCommands } from '../src/app/modify2-pedit';
import { registerUndoCommand } from '../src/app/undocmd';
import { MobileView } from '../src/app/ui/mobileview';
import { MODEL_SPACE, entityDefaults, type CadDocument, type Entity } from '../src/core/model';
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
const squash = (s: string): string => s.replace(/\s/g, '');
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${lang}.json`, import.meta.url), 'utf8'));
const dict = Object.fromEntries(ALL.map((l) => [l, load(l)])) as Record<(typeof ALL)[number], Record<string, string>>;

/** 고친 물음 셋(물음 글 · 옛 사전 열쇠 · 진짜 앱에서 친 대답) */
const STRETCH_Q = '객체 선택 또는 [윈도우(W)/걸침(C)/상자(BOX)/윈도우 폴리곤(WP)/걸침 폴리곤(CP)]:';
const PEDIT_Q = '폴리선으로 변환하겠습니까? [예(Y)/아니오(N)] <Y>:';
const UNDO_Q = '이것은 모든 것을 명령 취소합니다. 확인? [예(Y)/아니오(N)] <Y>:';
const FIXED = [
  { q: STRETCH_Q, old: null, file: 'editcmds2-stretch.ts', answer: 'W' },
  { q: PEDIT_Q, old: '폴리선으로 변환하겠습니까? <Y>', file: 'modify2-pedit.ts', answer: 'N' },
  { q: UNDO_Q, old: '이것은 모든 것을 명령 취소합니다. 확인? <Y>:', file: 'undocmd.ts', answer: 'N' },
] as const;

// ---------------------------------------------------------------- 정적 가드: 소스 글 훑기(글·템플릿·주석을 건너뛰는 괄호 짝)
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
/** s[open]이 「(」 → 짝 괄호까지 맨 위 쉼표로 나눈 인자 글과 닫는 자리. angles면 형 인자 「<…>」 안 쉼표도 건너뜀(매개변수 목록) */
const split = (s: string, open: number, angles = false): { parts: string[]; close: number } => {
  const parts: string[] = [];
  let start = open + 1;
  let d = 0;
  for (let i = open + 1; i < s.length; i++) {
    const c = s[i]!;
    if (c === "'" || c === '"') i = skipString(s, i);
    else if (c === '`') i = skipTemplate(s, i);
    else if (c === '/' && s[i + 1] === '/') i = lineEnd(s, i);
    else if (c === '/' && s[i + 1] === '*') i = commentEnd(s, i);
    else if ('([{'.includes(c) || (angles && c === '<')) d++;
    else if (angles && c === '>' && s[i - 1] !== '=') d--;
    else if (')]}'.includes(c)) {
      if (d === 0) {
        if (s.slice(start, i).trim()) parts.push(s.slice(start, i));
        return { parts, close: i };
      }
      d--;
    } else if (c === ',' && d === 0) {
      parts.push(s.slice(start, i));
      start = i + 1;
    }
  }
  return { parts, close: s.length };
};
/** 인자가 글 하나(따옴표·템플릿)면 그 안 글(템플릿의 ${…}은 그대로), 아니면 null */
const literal = (a: string): string | null => {
  const t = a.trim();
  if ((t[0] === "'" || t[0] === '"' || t[0] === '`') && (t[0] === '`' ? skipTemplate(t, 0) : skipString(t, 0)) === t.length - 1) return t.slice(1, -1);
  return null;
};
/** 템플릿 식 조각을 뺀 글(옵션 목록 「[」를 찾을 때) */
const strip = (t: string): string => t.replace(/\$\{[^}]*\}/g, '');
/** 객체 글 { … }의 맨 위 속성 값 글(줄임 꼴 「keywords,」면 그 이름) */
const prop = (obj: string | undefined, name: string): string | undefined => {
  const t = (obj ?? '').trim();
  if (t[0] !== '{') return undefined;
  for (const p of split(`(${t.slice(1, t.lastIndexOf('}'))})`, 0).parts) {
    const m = /^\s*(\w+)\s*(:?)/.exec(p);
    if (m?.[1] === name) return m[2] ? p.slice(m[0].length) : name;
  }
  return undefined;
};
/** 글 s 안 「const 이름 = …」의 값 글(맨 위 「;」·줄 끝까지). before가 있으면 그 자리 앞의 가장 가까운 선언(477차 — 부르는 자리의 지역 변수) */
const constIn = (s: string, name: string, before?: number): string | undefined => {
  const all = [...s.matchAll(new RegExp(`\\b(?:const|let)\\s+${name}\\b(?:\\s*:[^=;\\n]+)?\\s*=\\s*`, 'g'))];
  const m = before === undefined ? all[0] : all.filter((x) => x.index! < before).at(-1);
  if (!m) return undefined;
  const from = m.index! + m[0].length;
  let i = from;
  for (let d = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "'" || c === '"') i = skipString(s, i);
    else if (c === '`') i = skipTemplate(s, i);
    else if ('([{'.includes(c)) d++;
    else if (')]}'.includes(c)) {
      if (d === 0) break;
      d--;
    } else if ((c === ';' || c === '\n') && d === 0) break;
  }
  return s.slice(from, i);
};
/**
 * 맨 위 조건 식 「시험 ? 참 : 거짓」을 나눔(글·괄호 안과 「?.」·「??」은 건너뜀, 안쪽 조건 식은 짝 셈). 조건 식이 아니면 null(477차)
 */
const ternary = (t: string): { test: string; yes: string; no: string } | null => {
  let q = -1;
  for (let i = 0, d = 0, nest = 0; i < t.length; i++) {
    const c = t[i]!;
    if (c === "'" || c === '"') i = skipString(t, i);
    else if (c === '`') i = skipTemplate(t, i);
    else if ('([{'.includes(c)) d++;
    else if (')]}'.includes(c)) d--;
    else if (d === 0 && c === '?' && t[i + 1] !== '.' && t[i + 1] !== '?' && t[i - 1] !== '?') {
      if (q < 0) q = i;
      else nest++;
    } else if (d === 0 && c === ':' && q >= 0) {
      if (nest) nest--;
      else return { test: t.slice(0, q).trim(), yes: t.slice(q + 1, i).trim(), no: t.slice(i + 1).trim() };
    }
  }
  return null;
};
/** 조건 하나(시험 글 · 참 쪽인지) */
type Cond = readonly [string, boolean];
/** 식의 갈래: 맨 위 조건 식을 펼쳐 갈래마다 지나온 조건과 끝 식(477차 — 물음 글·키워드 식이 조건으로 갈리는 자리) */
const branches = (e: string, conds: readonly Cond[] = [], depth = 0): { conds: readonly Cond[]; expr: string }[] => {
  const t = ternary(e);
  if (!t || depth > 4) return [{ conds, expr: e.trim() }];
  return [...branches(t.yes, [...conds, [t.test, true]], depth + 1), ...branches(t.no, [...conds, [t.test, false]], depth + 1)];
};
/** 빈칸·바깥 괄호를 뗀 조건 글 */
const normCond = (t: string): string => {
  let s = t.replace(/\s+/g, '');
  while (s.startsWith('(') && s.endsWith(')') && split(s, 0).close === s.length - 1) s = s.slice(1, -1);
  return s;
};
const FLIP: Readonly<Record<string, string>> = { '<': '>=', '>=': '<', '>': '<=', '<=': '>', '===': '!==', '!==': '===', '==': '!=', '!=': '==' };
/** 뒤집은 조건 글(「!x」 ↔ 「x」, 「a < b」 ↔ 「a >= b」 — 비교 하나뿐일 때, 그 밖은 「!(…)」) */
const notCond = (t: string): string => {
  const s = normCond(t);
  if (s.startsWith('!') && !s.startsWith('!=')) return normCond(s.slice(1));
  const m = /^([^<>=!&|?]+)(===|!==|>=|<=|==|!=|<|>)([^<>=!&|?]+)$/.exec(s);
  return m ? `${m[1]}${FLIP[m[2]!]}${m[3]}` : /^[\w.$]+$/.test(s) ? `!${s}` : `!(${s})`;
};
/** 맨 위(괄호·글 밖) op(「&&」·「||」)로 나눈 조각 */
const splitTop = (s: string, op: string): string[] => {
  const out: string[] = [];
  let from = 0;
  for (let i = 0, d = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c === "'" || c === '"') i = skipString(s, i);
    else if (c === '`') i = skipTemplate(s, i);
    else if ('([{'.includes(c)) d++;
    else if (')]}'.includes(c)) d--;
    else if (d === 0 && s.startsWith(op, i)) {
      out.push(s.slice(from, i));
      from = i + op.length;
      i += op.length - 1;
    }
  }
  return [...out, s.slice(from)];
};
/** 조건 하나를 함께 서야 하는 낱 조건들로(「!x」 → x 뒤집음, 거짓인 「a || b」 → 거짓 a·거짓 b, 참인 「a && b」 → 참 a·참 b) */
const lits = ([t, p]: Cond, depth = 0): Cond[] => {
  const s = normCond(t);
  if (depth > 6) return [[s, p]];
  if (/^!(?!=)/.test(s) && (/^![\w.$]+$/.test(s) || split(s.slice(1), 0).close === s.length - 2)) return lits([s.slice(1), !p], depth + 1);
  const parts = splitTop(s, p ? '&&' : '||');
  return parts.length > 1 ? parts.flatMap((x) => lits([x, p], depth + 1)) : [[s, p]];
};
/** 두 갈래의 조건이 함께 설 수 없는지(낱 조건끼리 — 같은 조건의 다른 쪽·뒤집은 조건의 같은 쪽) */
const contradicts = (a: readonly Cond[], b: readonly Cond[]): boolean => {
  const [la, lb] = [a.flatMap((c) => lits(c)), b.flatMap((c) => lits(c))];
  return la.some(([ta, pa]) => lb.some(([tb, pb]) => (ta === tb && pa !== pb) || ((notCond(ta) === tb || notCond(tb) === ta) && pa === pb)));
};
/**
 * 물음 글 식의 갈래(477차): 맨 위 조건 식에 더해, 템플릿 안 「${c ? '…' : '…'}」(글 갈래만인 조건 식)도 펼쳐 그 조건을 단다
 * (INSERT 축척 「${uniform ? '축척 비율 지정' : '… [구석(C)/XYZ(XYZ)]'} <…>:」 ↔ 「keywords: uniform ? [] : […]」)
 */
const promptBranches = (arg: string): { conds: readonly Cond[]; expr: string }[] =>
  branches(arg).flatMap((b) => {
    const t = b.expr;
    if (t[0] !== '`' || skipTemplate(t, 0) !== t.length - 1) return [b];
    let alts: { conds: readonly Cond[]; body: string }[] = [{ conds: b.conds, body: '' }];
    let from = 1;
    for (let i = 1; i < t.length - 1; i++) {
      if (t[i] === '\\') i++;
      else if (t[i] === '$' && t[i + 1] === '{') {
        const end = skipBraces(t, i + 1);
        const e = t.slice(i + 2, end);
        const inner = ternary(e) ? branches(e).map((x) => ({ conds: x.conds, text: literal(x.expr) ?? `\${${x.expr}}` })) : [{ conds: [] as readonly Cond[], text: `\${${e}}` }];
        const lead = t.slice(from, i);
        alts = alts.flatMap((a) => inner.map((x) => ({ conds: [...a.conds, ...x.conds], body: a.body + lead + x.text }))).slice(0, 32);
        i = end;
        from = end + 1;
      }
    }
    return alts.map((a) => ({ conds: a.conds, expr: `\`${a.body}${t.slice(from, -1)}\`` }));
  });
/** 파일 f(src/app 기준 경로)가 가져온 이름 → 「정의 파일#원래 이름」(「./」·「../」 경로를 f 자리에서 풂 — 477차) */
const IMPORTS = new Map<string, Map<string, string>>();
const importsOf = (f: string, src: string): Map<string, string> => {
  let out = IMPORTS.get(f);
  if (out) return out;
  out = new Map();
  for (const m of src.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*'(\.[^']*)'/g)) {
    const file = `${posix.normalize(posix.join(posix.dirname(f), m[2]!))}.ts`;
    for (const part of m[1]!.split(',')) {
      const n = /^\s*(?:type\s+)?(\w+)(?:\s+as\s+(\w+))?\s*$/.exec(part);
      if (n) out.set(n[2] ?? n[1]!, `${file}#${n[1]}`);
    }
  }
  IMPORTS.set(f, out);
  return out;
};
const labelsOf = (t: string): string[] => [...t.matchAll(/label:\s*'([^']*)'/g)].map((m) => m[1]!);
/**
 * 키워드 목록 식이 늘 비지 않는지: 배열 글에 펼침(...)이 아닌 낱 항목이 있거나 대문자 상수(모듈 키워드 표).
 * 조건 식(「c ? [X] : []」)·펼침뿐인 배열은 비지 않는다고 볼 수 없어 셈 밖(475차 셈의 짝 갈래 — 진행 기록). local이면 소문자 이름도 그 글 안 const로 푼다
 * (477차: before가 있으면 그 자리 앞의 가장 가까운 const·let — 부르는 자리의 지역 변수; 풀린 값이 조건 식이면 두 쪽 모두 비지 않을 때만)
 */
const certain = (v: string | undefined, scope: string, local: boolean, depth = 0, before?: number): { yes: boolean; labels: string[] } => {
  const t = (v ?? '').trim();
  if (!t || depth > 3) return { yes: false, labels: [] };
  if (/^[A-Z][A-Z0-9_]*$/.test(t)) return { yes: true, labels: labelsOf(constIn(scope, t) ?? '') };
  if (/^[a-z]\w*$/.test(t)) return local ? certain(constIn(scope, t, before), scope, local, depth + 1, before) : { yes: false, labels: [] };
  const tn = depth > 0 ? ternary(t) : null;
  if (tn) {
    const [a, b] = [certain(tn.yes, scope, local, depth + 1, before), certain(tn.no, scope, local, depth + 1, before)];
    return { yes: a.yes && b.yes, labels: a.labels.filter((l) => b.labels.includes(l)) };
  }
  if (t[0] !== '[' || t.at(-1) !== ']') return { yes: false, labels: [] };
  return { yes: split(`(${t.slice(1, -1)})`, 0).parts.some((x) => !x.trim().startsWith('...')), labels: labelsOf(t) };
};
/** 글 안의 ${f(…)}가 같은 파일의 옵션 목록 틀(「const f = (…) => `[…`」 — dimsmart tail)이면 옵션 목록으로 본다 */
const hasOpts = (q: string, src: string): boolean => {
  const fns = new Set([...src.matchAll(/const (\w+) = \([^)]*\) => `\[/g)].map((m) => m[1]!));
  return strip(q.replace(/\$\{(\w+)\(/g, (all, n: string) => (fns.has(n) ? `[${all}` : all))).includes('[');
};
/** 매개변수 「)」 뒤 함수 몸(화살표 식 몸이면 그 줄) — 반환 형의 「{ … }」는 건너뜀 */
const bodyAfter = (s: string, close: number): string => {
  for (let a = 0, j = close + 1; j < s.length; j++) {
    const c = s[j];
    if (c === '<') a++;
    else if (c === '>' && s[j - 1] !== '=') a--;
    else if (c === '=' && s[j + 1] === '>' && a <= 0) {
      const k = j + 2 + s.slice(j + 2).search(/\S/);
      return s[k] === '{' ? s.slice(k, skipBraces(s, k) + 1) : s.slice(k, lineEnd(s, k));
    } else if (c === '{' && a <= 0) {
      if (/[:|&,]$/.test(s.slice(0, j).trimEnd())) {
        j = skipBraces(s, j);
        continue;
      }
      return s.slice(j, skipBraces(s, j) + 1);
    } else if (c === ';' && a <= 0) return '';
  }
  return '';
};

/** 물음을 묻는 것: ctx.getPoint·getEntity(멤버 부름 — f 없음) 또는 그것을 감싼 도우미(이름 부름 — 정의 파일과 「./파일」에서 가져온 파일) */
interface Asker {
  f: string | null;
  name: string;
  /** 물음 글 인자 자리 */
  at: number;
  /** 이것이 묻는 물음 틀({P} = 넘겨받은 물음 글) */
  tpl: string;
  /** 키워드를 늘 더함 */
  always: boolean;
  /** 키워드를 넘겨받는 인자 자리(prop이면 그 객체의 속성) */
  kw: { at: number; prop?: string } | null;
}
const SINKS: Asker[] = [
  { f: null, name: 'getPoint', at: 0, tpl: '{P}', always: false, kw: { at: 1, prop: 'keywords' } },
  { f: null, name: 'getEntity', at: 0, tpl: '{P}', always: false, kw: { at: 1 } },
];
/**
 * text(파일 src의 일부일 수 있음) 안에서 a를 부르는 자리(여는 괄호). 도우미는 정의 파일 안이거나, 가져오기 경로(「./」·「../」·하위 폴더)를
 * 부르는 파일 자리에서 풀어 정의 파일과 같을 때(477차 — 전에는 같은 폴더 「./파일 이름」만 보아 「../」로 가져온 도우미를 놓침). 「as」로 바꾼 이름도 그 이름으로
 */
const callsOf = (a: Asker, f: string, src: string, text = src): number[] => {
  if (a.f === null) return text.includes(`${a.name}(`) ? [...text.matchAll(new RegExp(`\\.${a.name}\\(`, 'g'))].map((m) => m.index! + m[0].length - 1) : [];
  const local = f === a.f ? a.name : [...importsOf(f, src)].find(([, from]) => from === `${a.f}#${a.name}`)?.[0];
  if (!local || !text.includes(`${local}(`)) return [];
  return [...text.matchAll(new RegExp(`(?<![\\w.])${local}\\(`, 'g'))].filter((m) => !/(?:function|const)\s+$/.test(text.slice(Math.max(0, m.index! - 12), m.index))).map((m) => m.index! + m[0].length - 1);
};
/** 부르는 자리의 키워드 식(getPoint는 옵션 객체의 keywords) */
const kwExpr = (a: Asker, args: string[]): string | undefined => (a.kw ? (a.kw.prop ? prop(args[a.kw.at], a.kw.prop) : args[a.kw.at]) : undefined);

/** 함수 하나가 물음 도우미인지: 몸 안에서 매개변수 물음 글(또는 그것을 끼운 템플릿)로 아는 것을 부르고, 그 틀에 옵션 목록이 없으며, 키워드를 늘 주거나 매개변수에서 넘김 */
function discover(f: string, src: string, name: string, ps: string[], body: string, known: readonly Asker[]): Asker | null {
  for (const a of known)
    for (const at of callsOf(a, f, src, body)) {
      const args = split(body, at).parts;
      const first = (args[a.at] ?? '').trim();
      const lit = literal(first);
      const hit = ps.includes(first) ? first : ps.find((p) => p && lit?.includes(`\${${p}}`));
      if (!hit) continue;
      const tpl = a.tpl.replace('{P}', hit === first ? '{P}' : lit!.replace(`\${${hit}}`, '{P}'));
      if (strip(tpl).includes('[')) continue;
      const base = { f, name, at: ps.indexOf(hit), tpl };
      const e = kwExpr(a, args);
      if (a.always || certain(e, body, true).yes) return { ...base, always: true, kw: null };
      const raw = (e ?? '').trim().replace(/\s*\?\?\s*\[\s*\]$/, '');
      const mem = /^(\w+)\.(\w+)$/.exec(raw);
      if (ps.includes(raw)) return { ...base, always: false, kw: { at: ps.indexOf(raw) } };
      if (mem && ps.includes(mem[1]!)) return { ...base, always: false, kw: { at: ps.indexOf(mem[1]!), prop: mem[2]! } };
      const opts = (args[a.kw?.at ?? -1] ?? '').trim();
      if (e === undefined && a.kw?.prop && ps.includes(opts)) return { ...base, always: false, kw: { at: ps.indexOf(opts), prop: a.kw.prop } };
    }
  return null;
}
/** 물음 도우미 표(고정점까지 — 도우미를 감싼 도우미: askColor → askWord → getPoint) */
const ASKERS: Asker[] = [...SINKS];
for (let round = 0, grew = true; grew && round < 5; round++) {
  grew = false;
  for (const { f, src } of FILES)
    for (const m of src.matchAll(/(?:function\s+(\w+)\s*|const\s+(\w+)\s*=\s*(?:async\s*)?)\(/g)) {
      const name = m[1] ?? m[2]!;
      if (ASKERS.some((x) => x.f === f && x.name === name)) continue;
      const { parts, close } = split(src, m.index! + m[0].length - 1, true);
      const found = discover(
        f,
        src,
        name,
        parts.map((p) => /^\s*(?:\.\.\.)?(\w+)/.exec(p)?.[1] ?? ''),
        bodyAfter(src, close),
        ASKERS,
      );
      if (found) {
        ASKERS.push(found);
        grew = true;
      }
    }
}
/** 넓힌 꼴(477차)마다 본 자리 수: 조건으로 갈린 물음·키워드 짝 · 소문자 지역 변수 키워드 · 정의 폴더 밖에서 가져와 부른 도우미 */
interface Seen {
  paired: number;
  local: number;
  away: number;
  /** 조건 짝을 본 파일 */
  pairedIn: Set<string>;
}
/** askers를 부르는 글 물음 가운데 키워드가 늘 붙는데 옵션 목록이 없는 자리(키워드가 모두 <기본값>인 꼴 빼고)와 본 수 */
const violations = (askers: readonly Asker[]): { bad: string[]; checked: number; seen: Seen } => {
  const bad: string[] = [];
  let checked = 0;
  const seen: Seen = { paired: 0, local: 0, away: 0, pairedIn: new Set() };
  for (const a of askers)
    for (const { f, src } of FILES)
      for (const at of callsOf(a, f, src)) {
        const args = split(src, at).parts;
        // 477차: 물음 글·키워드 식을 조건 갈래로 펼쳐 함께 설 수 있는 짝마다(같은 조건 — 같은 쪽끼리, 뒤집은 조건 — 엇갈려, 다른 조건 — 모든 짝)
        const ks = a.always ? [{ conds: [] as readonly Cond[], expr: '' }] : branches(kwExpr(a, args) ?? '');
        for (const p of promptBranches(args[a.at] ?? '')) {
          const q = literal(p.expr);
          if (q === null) continue;
          for (const kb of ks) {
            if (contradicts(p.conds, kb.conds)) continue;
            const k = a.always ? { yes: true, labels: [] } : certain(kb.expr, src, true, 0, at);
            if (!k.yes) continue;
            checked++;
            if (p.conds.length || kb.conds.length) {
              seen.paired++;
              seen.pairedIn.add(f);
            }
            if (/^[a-z]\w*$/.test(kb.expr)) seen.local++;
            if (a.f !== null && posix.dirname(f) !== posix.dirname(a.f)) seen.away++;
            const text = a.tpl.replace('{P}', q);
            if (hasOpts(text, src) || (k.labels.length && k.labels.every((l) => text.includes(`<${l}>`)))) continue;
            bad.push(`${f}:${src.slice(0, at).split('\n').length} ${a.name}(${q})${p.conds.length || kb.conds.length ? ` — 조건 ${[...p.conds, ...kb.conds].map(([t, y]) => `${y ? '' : '!'}(${t})`).join(' · ')}` : ''}`);
          }
        }
      }
  return { bad, checked, seen };
};

describe('키워드가 덧붙는 물음 — 옵션 목록 없는 글 물음 0(475차, 474차 꼴을 명령 전체에서)', () => {
  it('ctx.getPoint·getEntity 글 물음이 늘 비지 않는 키워드를 받으면 물음 글에 옵션 목록 「[」가 있다(키워드가 모두 <기본값>인 꼴 빼고)', () => {
    const { bad, checked } = violations(SINKS);
    expect(bad, `App.promptOf가 키워드를 끝에 덧붙이는 물음 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
    // 시험 전제: 훑기가 글 물음 + 늘 붙는 키워드 자리를 넉넉히 찾는다(475차 216 — 셈 꼴이 깨지면 0으로 떨어짐)
    expect(checked).toBeGreaterThan(200);
  });

  it('키워드를 더하거나 넘겨받는 도우미(자동으로 찾음 — 배열 askNumber·PEDIT askConvert·askColor → askWord 등)를 부르는 글 물음도 「[」를 품는다', () => {
    const wrappers = ASKERS.filter((a) => a.f !== null);
    const names = wrappers.map((w) => `${w.f} ${w.name}`);
    expect(names).toEqual(expect.arrayContaining(['assocarray-core.ts askNumber', 'arraypath.ts askValue', 'modify2-pedit.ts askConvert', 'modify.ts askMove', 'dashcmds-ask.ts askWord', 'dashcmds-insert.ts askColor']));
    const { bad, checked } = violations(wrappers);
    expect(bad, `도우미가 키워드를 붙이는데 옵션 목록 없는 물음 ${bad.length}\n${bad.join('\n')}\n도우미 ${names.length}: ${names.join(', ')}`).toEqual([]);
    expect(checked).toBeGreaterThan(25);
  });

  it('477차 넓힌 꼴 셋이 셈에 든다 — 조건으로 함께 갈린 물음·키워드 짝, 소문자 지역 변수 키워드, 「../」로 가져온 도우미 풀기', () => {
    const vs = violations(SINKS);
    const vw = violations(ASKERS.filter((a) => a.f !== null));
    const [s, w] = [vs.seen, vw.seen];
    const got = `글 물음 ${vs.checked} · 도우미 ${vw.checked} · 조건 짝 ${s.paired + w.paired} · 지역 변수 ${s.local + w.local} · 정의 폴더 밖 ${s.away + w.away}`;
    // 477차 셈: 글 물음 216 → 320 · 도우미 25 → 154(조건 갈래마다 셈) · 조건 짝 170 · 지역 변수 34 · 정의 폴더 밖 0(셈 꼴이 깨지면 떨어짐)
    expect(vs.checked, got).toBeGreaterThan(300);
    expect(vw.checked, got).toBeGreaterThan(140);
    expect(s.paired + w.paired, got).toBeGreaterThan(150);
    expect(s.local + w.local, got).toBeGreaterThan(30);
    // 짝 꼴 셋이 실제로 짝지어 견줘짐: 뒤집은 조건(REVCLOUD 「pts.length < 2」 ↔ 「>= 2」)·드모르간(SKETCH 「first || !pen」 ↔ 「pen」)·템플릿 안 조건(INSERT 축척 「${uniform ? …}」)
    for (const f of ['modify2.ts', 'sketch.ts', 'blockinsert.ts']) expect(s.pairedIn.has(f), `${f} — ${got}`).toBe(true);
    // 「../」 가져오기 풀기: 하위 폴더 파일이 「../파일」로 가져온 이름이 정의 파일로 풀린다(지금은 도우미 부름 0 — 새 코드가 들이면 셈에 듦)
    const te = FILES.find((x) => x.f === 'textedit/commands.ts')!;
    expect(importsOf(te.f, te.src).get('parseReal')).toBe('dashcmds-ask.ts#parseReal');
  });

  it('고친 셋은 사전 넷에 통째 열쇠 — 값은 명령행 앞 조각 + 옵션 번역(286차 규칙), 쓰지 않게 된 옛 열쇠는 없다', () => {
    for (const { q, old, file } of FIXED) {
      expect(readFileSync(new URL(file, SRC), 'utf8').includes(`'${q}'`), `${file}에 물음 ${q}`).toBe(true);
      const m = /^(.*?\[)(.*?)(\].*)$/.exec(q)!;
      for (const l of ALL) {
        const d = dict[l];
        const pieces = [m[1]!, ...m[2]!.split('/')];
        for (const p of pieces) expect(d[p] !== undefined && !HANGUL.test(d[p]!), `${l}: ${p}`).toBe(true);
        // 기본값 없는 「…]:」의 중국어 끝은 전각 쌍점(사전 다수 꼴 — i18n-symbol335)
        const tail = m[3] === ']:' && l === 'zh-CN' ? ']：' : m[3]!;
        expect(d[q], `${l}: ${q}`).toBe(`${d[m[1]!]}${m[2]!.split('/').map((o) => d[o]).join('/')}${tail}`);
        if (old) expect(d[old], `${l}: ${old}`).toBeUndefined();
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

/** 선 둘(STRETCH로 늘일 것 · PEDIT로 고를 것) */
const LINES = { stretch: 'L475A', pedit: 'L475B' } as const;
function addLines(doc: CadDocument): void {
  const ms = doc.blocks.get(MODEL_SPACE)!;
  Object.values(LINES).forEach((handle, i) => {
    const e = { ...entityDefaults(), handle, owner: ms.recordHandle, layer: '0', type: 'LINE', start: { x: 0, y: 10 * i, z: 0 }, end: { x: 5, y: 10 * i, z: 0 } } as unknown as Entity;
    ms.entities.push(e);
    doc.entityIndex.set(handle, e);
  });
}

/** 진짜 App·진짜 명령행(물음 줄·기록 줄)·휴대폰 보기 카드·번역층을 한 언어로 띄운다(arraywords474 꼴) */
async function open(lang: Lang) {
  const dom = stubDom(lang);
  const h = makeApp(addLines);
  registerModifyCommands(h.app);
  registerPeditCommands(h.app);
  registerUndoCommand(h.app);
  // 가짜 엔진에는 고르기 장면이 없다 — STRETCH 윈도우(W)는 늘 늘일 선을 돌려주는 고르기로(물음 길만 본다)
  const pick = new Proxy({} as Record<string, unknown>, { get: (_, k) => (k === 'then' ? undefined : k === 'select' ? () => [LINES.stretch] : k === 'pick' ? () => null : () => []) });
  (h.app as unknown as { picker: () => unknown }).picker = () => pick;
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
  /** 지나며 본 물음 줄·카드(물음 본문 · 키워드·<기본값> 단추) */
  const seen: string[] = [];
  /** 물음마다 한국어 원문 → 보인 물음 줄 */
  const prompts = new Map<string, string>();
  const look = async () => {
    await settle();
    await quiet(root);
    const shown = root.querySelector('.cmd-prompt')?.textContent ?? '';
    if (typed.prompt) prompts.set(typed.prompt, shown);
    seen.push(shown, mv.card.querySelector('.mv-prompt')?.textContent ?? '', ...[...mv.card.querySelectorAll('.mv-acts .mv-chip')].map((c) => c.textContent ?? ''));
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
  return { h, typed, seen, prompts, look, history };
}
type Session = Awaited<ReturnType<typeof open>>;

/** 명령 하나: (먼저 고른 것) → 대답을 차례로 치고('' = Enter), 끝나지 않으면 Enter 몇 번 */
async function command(s: Session, cmd: string, select: string[], answers: readonly string[], fails: string[]): Promise<void> {
  s.h.app.setSelection(select, 'replace');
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

describe('고친 셋을 진짜 앱에서 — 영어·독일어 물음 줄·기록 줄·휴대폰 카드(475차)', () => {
  for (const l of LANGS)
    it(`${l}: STRETCH 객체 선택·PEDIT 폴리선 변환·UNDO 뒤(B) 확인 물음에 한글 0`, async () => {
      const s = await open(l);
      const fails: string[] = [];
      // STRETCH: 객체 선택(윈도우 W → 두 구석) → Enter → 기준점·두 번째 점
      await command(s, 'STRETCH', [], ['W', '-1,-1', '6,1', '', '0,0', '1,0'], fails);
      // PEDIT: 먼저 고른 선 → 「선택된 객체가 폴리선이 아님」 → 변환 물음 아니오(N) → 폴리선 선택 물음 Enter
      await command(s, 'PEDIT', [LINES.pedit], ['N'], fails);
      // UNDO 뒤(B): 표식이 없으면 모두 되돌리는지 묻는다 → 아니오(N)
      await command(s, 'UNDO', [], ['B', 'N'], fails);

      const history = s.history();
      const left = [...s.seen, ...history].filter((t) => HANGUL.test(t));
      expect(fails, fails.join('\n')).toEqual([]);
      expect(left, `${l} 한글이 남은 글 ${left.length}\n${left.join('\n')}`).toEqual([]);
      const d = dict[l];
      for (const { q, answer } of FIXED) {
        // 물음 줄(앞 조각·옵션·뒤 조각을 마디마다 옮김)은 통째 열쇠 값과 같은 글, 기록 줄은 통째 값 + 친 대답
        const shown = s.prompts.get(q);
        expect(shown === undefined ? `물음이 보이지 않음: ${[...s.prompts.keys()].filter((k) => k.startsWith(q.slice(0, 6))).join(' | ')}` : squash(shown), `${l} ${q}`).toBe(squash(d[q] ?? q));
        expect(
          history.some((t) => squash(t) === squash(`${d[q]} ${answer}`)),
          `${l} 기록 줄 ${d[q]} ${answer}`,
        ).toBe(true);
      }
    });
});
