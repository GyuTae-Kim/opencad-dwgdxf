/**
 * 492차: 물음 밖(상자 이름표·aria-label·메뉴·명령행 결과 줄) 템플릿에 한국어 이름 표 값을 끼우는 꼴(리드가 정함 — 491차가 남긴 몫, 먼저 실제 표시 길로 셈).
 * - 셈(docs/CHANGELOG.md 492차 절, .runtime 셈 도구 formname --shown): 491차가 「샘」으로 본 물음 밖 머리 자리 16을 그 글이 화면에 닿는 실제 길로 옮겨 봤다 —
 *   번역층(src/app/i18n.ts value: 기록 밖 요소는 fileGuard 지킴 다음 translate(글) 통째 — 틀 {0}에 잡은 값은 옮기지 않는다)·명령행 기록 줄(translateTail).
 *   남는 자리 13(보이는 것 6: OVERKILL 「무시: 색상」 → 「Ignored: 색상」, STANDARDS 「도면층 표준」, CHECKSTANDARDS 문제 글 둘,
 *   특성 창 「배열(직사각형)」, XBIND 「결합됨: 블록 2개.」 · 화면 읽개 7: STANDARDS 확인 칸 aria-label, TABLESTYLE 셀 칸 aria-label 여섯).
 *   DESIGNCENTER 메뉴 「{0} 추가(A)」·자동 구속 설정 「{0} 적용」(닿는 값 아홉 — 표의 고정·부드럽게·대칭은 자동 구속 종류 밖)은 값마다 통째 열쇠라 0,
 *   ETRANSMIT 보고서 글은 내려받는 파일(화면 밖 — 480차 결정 거리)이라 뒀다가 741차에 화면 언어로 옮겨 끼웠다(i18n-output741).
 * - 고침: 표 값을 uiText로 화면 언어에 옮겨 끼운다(사전 바꿈 0 — 틀 열쇠 「무시: {0}」·「{0} 표준」·「배열({0})」·「결합됨: {0}.」·「{0} {1}개」와
 *   문제 글 틀은 네 사전에 있다). 한국어 화면은 글자 하나 안 바뀐다(uiText는 ko에서 그대로).
 * - 가드(491차 askname491을 물음 밖 머리 자리로 넓힘): 물음 밖 머리 자리에 날 이름 표 값은 KNOWN(통째 열쇠·닿지 않는 값·화면 밖 — 까닭과 함께)에만.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { guardedTranslate, installFileGuard, translateTail } from '../src/app/fileguard';
import { ft } from '../src/app/filetext';
import { installLocalization } from '../src/app/i18n';
import { registerModify2Commands } from '../src/app/modify2';
import { h as el } from '../src/app/ui/dom';
import { AUTO_DEFAULTS } from '../src/edit/constraint/auto';
import { GEO_LABEL } from '../src/edit/constraint/types';
import { registerCatalog, translate } from '../site/i18n-core.mjs';
import { makeHarness } from './cmds2/harness';
import { runWith } from './drawmod/ctx';
import { line } from './edit/make';
const { JSDOM } = createRequire(import.meta.url)('jsdom');

type FormField = { key: string; label: string };
const forms: { title: string; fields: FormField[] }[] = [];
vi.mock('../src/app/ui/dom', async (orig) => ({
  ...(await orig<object>()),
  form: vi.fn(async (title: string, fields: FormField[]) => {
    forms.push({ title, fields });
    return null;
  }),
}));

let dispose: (() => void) | undefined;
afterEach(() => {
  dispose?.();
  dispose = undefined;
  forms.length = 0;
  vi.unstubAllGlobals();
});

const LANGS = ['en', 'de'] as const;
type Lang = (typeof LANGS)[number];
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${lang}.json`, import.meta.url), 'utf8'));
for (const l of ['en', 'de', 'ja', 'zh-CN']) registerCatalog(l, load(l));

/** 번역층 길(src/app/i18n.ts value — 기록 밖 요소: 도면 글 표시가 있으면 지켜 옮기고, 없으면 글 통째 translate) */
const dom = (t: string, l: Lang): string => guardedTranslate(t, l) ?? translate(t, l);
/** 명령행 기록 줄 길(fileguard 기록 갈래 — 통째 번역 + translateTail) */
const log = (t: string, l: Lang): string => {
  const tr = (s: string): string => guardedTranslate(s, l) ?? translate(s, l);
  return translateTail(t, tr(t), tr, l);
};

// ---------------------------------------------------------------- 훑개(491차 askname491과 같은 꼴 — 템플릿 글과 ${…} 자리)
interface Tpl {
  start: number;
  lits: string[];
  slots: string[];
}
function templates(text: string): Tpl[] {
  const out: Tpl[] = [];
  const n = text.length;
  let i = 0;
  const prev = (): [string, string] => {
    let j = i - 1;
    while (j >= 0 && /\s/.test(text[j]!)) j--;
    const c = j < 0 ? '' : text[j]!;
    let w = '';
    while (j >= 0 && /\w/.test(text[j]!)) w = text[j--]! + w;
    return [c, w];
  };
  const skipString = (q: string): void => {
    i++;
    while (i < n && text[i] !== q && text[i] !== '\n') i += text[i] === '\\' ? 2 : 1;
    i++;
  };
  const skipRegex = (): void => {
    i++;
    let cls = false;
    while (i < n && text[i] !== '\n') {
      const c = text[i];
      if (c === '\\') {
        i += 2;
        continue;
      }
      if (c === '[') cls = true;
      else if (c === ']') cls = false;
      else if (c === '/' && !cls) break;
      i++;
    }
    i++;
    while (/[a-z]/.test(text[i] ?? '')) i++;
  };
  const scanTemplate = (): void => {
    const t: Tpl = { start: i, lits: [], slots: [] };
    i++;
    let lit = '';
    while (i < n) {
      const c = text[i]!;
      if (c === '\\') {
        lit += text.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (c === '`') {
        i++;
        break;
      }
      if (c === '$' && text[i + 1] === '{') {
        t.lits.push(lit);
        lit = '';
        i += 2;
        const s = i;
        scanCode('}');
        t.slots.push(text.slice(s, i));
        i++;
        continue;
      }
      lit += c;
      i++;
    }
    t.lits.push(lit);
    out.push(t);
  };
  const scanCode = (close: string | null): void => {
    let depth = 0;
    while (i < n) {
      const c = text[i]!;
      if (c === '/' && text[i + 1] === '/') {
        while (i < n && text[i] !== '\n') i++;
        continue;
      }
      if (c === '/' && text[i + 1] === '*') {
        const e = text.indexOf('*/', i + 2);
        i = e < 0 ? n : e + 2;
        continue;
      }
      if (c === '/') {
        const [p, w] = prev();
        if (p === '' || '(,=:[!&|?{};+-*%<>~^'.includes(p) || ['return', 'typeof', 'case', 'of', 'in'].includes(w)) {
          skipRegex();
          continue;
        }
      }
      if (c === "'" || c === '"') {
        skipString(c);
        continue;
      }
      if (c === '`') {
        scanTemplate();
        continue;
      }
      if (c === '{' || c === '(' || c === '[') depth++;
      else if (c === '}' || c === ')' || c === ']') {
        if (depth === 0 && c === close) return;
        depth--;
      }
      i++;
    }
  };
  scanCode(null);
  return out;
}
function blockEnd(text: string, open: number): number {
  const pairs: Record<string, string> = { '{': '}', '[': ']', '(': ')' };
  const stack: string[] = [];
  for (let i = open; i < text.length; i++) {
    const c = text[i]!;
    if (c === "'" || c === '"' || c === '`') {
      for (i++; i < text.length && text[i] !== c; i++) if (text[i] === '\\') i++;
      continue;
    }
    if (pairs[c]) stack.push(pairs[c]!);
    else if (c === stack[stack.length - 1]) {
      stack.pop();
      if (!stack.length) return i + 1;
    }
  }
  return text.length;
}
const strings = (s: string): string[] => [...s.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)].map((m) => m[1] ?? m[2]!);
const dropUi = (s: string): string => {
  let out = s;
  for (let m = /\b(?:uiText|uiTextGuarded|translate)\(/.exec(out); m; m = /\b(?:uiText|uiTextGuarded|translate)\(/.exec(out))
    out = out.slice(0, m.index) + 'W' + out.slice(blockEnd(out, m.index + m[0].length - 1));
  return out;
};
/** `uiText(식)` 한 겹이면 그 식(492차 — 옮겨 끼운 자리도 모아 값으로 실제 번역을 본다) */
const unwrapUi = (s: string): string | null => /^\s*uiText\(([\s\S]*)\)\s*;?\s*$/.exec(s)?.[1] ?? null;
const lineOf = (text: string, pos: number): number => text.slice(0, pos).split('\n').length;

type Pos = '옵션' | '기본값' | '머리';
interface NameSlot {
  file: string;
  line: number;
  expr: string;
  values: string[];
  /** uiText로 옮겨 끼움 */
  wrapped: boolean;
  pos: Pos;
  prompt: boolean;
  template: string;
  /** 템플릿 안 자리 차례({n}의 n) */
  slot: number;
}
const PROMPT_HEAD =
  /(?:\.(?:getPoint|getEntity|getSelection|getDistance|getAngle|getString|getKeyword|getCorner)|\b(?:ask\w*|choose|yesNo|editPage))\(\s*(?:(?:ctx|c|context|this\.ctx)\s*,\s*)?[^;\n()`]*$|(?:const|let)\s+\w*(?:prompt|Prompt|ask|Ask)\w*\s*(?::[^=\n]+)?=\s*[^;\n`]*$/;

/** 491차 nameSlots에 uiText 한 겹으로 옮겨 끼운 자리(wrapped)를 더한 것 — 표·가져오기·변수 따라가기는 같다 */
function nameSlots(files: Readonly<Record<string, string>>): NameSlot[] {
  const tables: Record<string, Map<string, string[]>> = {};
  const imports: Record<string, Map<string, string>> = {};
  for (const [f, text] of Object.entries(files)) {
    const own = new Map<string, string[]>();
    for (const m of text.matchAll(/(?:^|\n)\s*(?:export\s+)?(?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=;\n]+(?:=>[^=;\n]+)?)?=\s*(?:Object\.freeze\(|new Map(?:<[^>]*>)?\()?\s*([{[])/g)) {
      const open = m.index! + m[0].length - 1;
      const body = text.slice(open, blockEnd(text, open));
      const ko = strings(dropUi(body)).filter((s) => HANGUL.test(s));
      if (ko.length >= 2 && ko.length * 2 >= strings(body).length && !/=>|function\b/.test(body.slice(0, 400))) own.set(m[1]!, ko);
    }
    tables[f] = own;
    const dir = f.includes('/') ? f.slice(0, f.lastIndexOf('/') + 1) : '';
    const map = new Map<string, string>();
    for (const m of text.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*'(\.{1,2}\/[^']+)'/g)) {
      const parts: string[] = [];
      for (const p of `${dir}${m[2]}`.split('/')) {
        if (p === '..') parts.pop();
        else if (p && p !== '.') parts.push(p);
      }
      for (const n of m[1]!.split(',')) {
        const name = n.trim().replace(/^type\s+/, '').split(/\s+as\s+/);
        if (name[0]) map.set((name[1] ?? name[0]).trim(), `${parts.join('/')}.ts`);
      }
    }
    imports[f] = map;
  }
  const tableOf = (f: string, name: string): string[] | undefined => tables[f]!.get(name) ?? tables[imports[f]!.get(name) ?? '']?.get(name);
  const refIn = (f: string, s: string): string[] | null => {
    for (const m of dropUi(s).matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)(?=\s*(?:\[|\.|\?\.|$))/g)) {
      const v = tableOf(f, m[1]!);
      if (v) return v;
    }
    return null;
  };
  const out: NameSlot[] = [];
  for (const [f, text] of Object.entries(files)) {
    if (!f.startsWith('app/')) continue;
    for (const t of templates(text)) {
      if (!HANGUL.test(t.lits.join(''))) continue;
      const prompt = PROMPT_HEAD.test(text.slice(Math.max(0, t.start - 200), t.start));
      t.slots.forEach((raw, k) => {
        const inner = unwrapUi(raw);
        let wrapped = inner !== null;
        const expr = inner ?? raw;
        if (/^\s*(?:uiText|uiTextGuarded|translate)\(/.test(expr)) return;
        let hit = refIn(f, expr);
        const v = /^\s*([A-Za-z_$][\w$]*)(?:!?(?:\.[\w$]+|\[[^\]]*\]))*!?\s*$/.exec(expr);
        if (!hit && v) {
          const base = v[1]!.replace(/\$/g, '\\$');
          const before = text.slice(Math.max(0, t.start - 4000), t.start);
          const defs = [
            ...before.matchAll(new RegExp(`(?:const|let)\\s+${base}\\s*(?::[^=;\\n]+)?=\\s*([^;\\n]+)`, 'g')),
            ...before.matchAll(new RegExp(`for\\s*\\(\\s*const\\s+(?:${base}|\\[[^\\]]*\\b${base}\\b[^\\]]*\\])\\s+of\\s+([^)\\n]+)\\)`, 'g')),
            ...before.matchAll(new RegExp(`([A-Za-z_$][\\w$.\\[\\]]*)\\.(?:map|forEach|find|filter|some|flatMap)\\(\\s*\\(?\\s*(?:${base}|\\[[^\\]]*\\b${base}\\b[^\\]]*\\])\\s*[,):]`, 'g')),
          ].sort((a, b) => a.index! - b.index!);
          const d = defs[defs.length - 1]?.[1];
          if (d) {
            const dw = unwrapUi(d);
            if (dw !== null) wrapped = true;
            hit = refIn(f, dw ?? d);
          }
        }
        if (!hit) return;
        const pre = t.lits.slice(0, k + 1).join('\u0001');
        const open = (pre.match(/\[/g) ?? []).length - (pre.match(/\]/g) ?? []).length;
        const all = t.lits.join('\u0001');
        const pos: Pos = open > 0 ? '옵션' : pre.lastIndexOf('<') > pre.lastIndexOf('>') && /\[[^\]]*\]/.test(all) ? '기본값' : '머리';
        const template = t.lits
          .map((l, j) => (j ? `{${j - 1}}` : '') + l)
          .join('')
          .replace(/\s+/g, ' ');
        out.push({ file: f, line: lineOf(text, t.start), expr: raw.trim(), values: hit, wrapped, pos, prompt, template, slot: k });
      });
    }
  }
  return out;
}

const SRC = new URL('../src/', import.meta.url);
const walk = (dir: URL, pre = ''): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(new URL(`${d.name}/`, dir), `${pre}${d.name}/`) : d.name.endsWith('.ts') ? [`${pre}${d.name}`] : []));
const ALL: Record<string, string> = Object.fromEntries(walk(SRC).map((f) => [f, readFileSync(new URL(f, SRC), 'utf8')]));
const key = (f: string, t: string): string => `${f} | ${t}`;
/** 끼운 자리 하나를 값 v로, 다른 자리는 '1'로 채운 글 */
const fill = (s: NameSlot, v: string): string => s.template.replace(/\{(\d+)\}/g, (_m, n: string) => (Number(n) === s.slot ? v : '1'));

/**
 * 고친 자리(492차): 표 값을 uiText로 옮겨 끼움. render는 화면에 나오는 글(값은 이미 화면 언어 — tr은 그 언어 translate), path는 실제 길
 */
const FIXED: readonly { file: string; template: string; count?: number; path: 'dom' | 'log'; render: (v: string, tr: (s: string) => string) => string }[] = [
  { file: 'app/modify2.ts', template: '무시: {0}', path: 'dom', render: (v) => `무시: ${v}` },
  { file: 'app/cadstandards.ts', template: '{0} 표준', count: 2, path: 'dom', render: (v) => `${v} 표준` },
  { file: 'app/cadstandards.ts', template: '{0} "{1}"의 이름이 표준이 아닙니다(표준 파일에 없는 이름).', path: 'dom', render: (v) => `${v} "${ft('A-WALL')}"의 이름이 표준이 아닙니다(표준 파일에 없는 이름).` },
  { file: 'app/cadstandards.ts', template: '{0} "{1}"의 특성이 표준이 아닙니다.', path: 'dom', render: (v) => `${v} "${ft('A-WALL')}"의 특성이 표준이 아닙니다.` },
  { file: 'app/assocarray-ui.ts', template: '배열({0})', path: 'dom', render: (v) => `배열(${v})` },
  { file: 'app/blkcmds-xref.ts', template: '{0} {1}개', path: 'log', render: (v, tr) => `결합됨: ${tr(`${v} 2개`)}.` },
  ...['문자 스타일', '문자 높이', '정렬', '문자 색상', '채우기 색상', '테두리 색상'].map((w) => ({ file: 'app/tablecmds.ts', template: `{0} ${w}`, path: 'dom' as const, render: (v: string) => `${v} ${w}` })),
];

/**
 * 물음 밖 머리 자리에 날 이름 표 값을 끼운 채 두는 자리(492차 셈 — 실제 길로 값마다 옮겨 한글 0, 또는 까닭). check: 값마다(다른 자리는 '1') 번역층 길로 한글 0을 본다
 */
const KNOWN: readonly { file: string; template: string; why: string; check: boolean; values?: (all: string[]) => string[] }[] = [
  { file: 'app/assocarray.ts', template: '유형 = {0} 연관 = {1}', why: '-ARRAYEDIT 명령행 — 값마다 통째 열쇠', check: true },
  { file: 'app/blkcmds-xref.ts', template: '종속 {0} "{1}"을(를) 찾을 수 없습니다.', why: '-XBIND 명령행 — 값마다 통째 열쇠', check: true },
  {
    file: 'app/constraints.ts',
    template: '{0} 적용',
    why: '자동 구속 설정 상자 이름표 — 닿는 값은 AUTO_DEFAULTS.types 아홉(고정·부드럽게·대칭은 자동 구속 종류 밖), 값마다 통째 열쇠(307차 i18n-constraint307)',
    check: true,
    values: () => AUTO_DEFAULTS.types.map((t) => GEO_LABEL[t]),
  },
  {
    file: 'app/dashcmds-tables.ts',
    template: '{0} 소거는 이 웹 버전에서 지원하지 않습니다(재료·플롯 스타일·형태·비주얼 스타일·고립된 데이터는 이 앱이 만들거나 고치지 않습니다).',
    why: '-PURGE 명령행 — 닿는 값은 이 앱이 만들지 않는 다섯뿐(다른 값은 위에서 소거로 감), 값마다 통째 열쇠',
    check: true,
    values: (all) => all.filter((v) => ['재료', '플롯 스타일', '형태', '비주얼 스타일', '고립된 데이터'].includes(v)),
  },
  { file: 'app/dashcmds-tables.ts', template: ' 높이: {0} 폭 비율: {1} 기울기 각도: {2} 생성: {3}', why: '-STYLE ? 명령행 — 생성 갈래 값마다 통째 열쇠', check: true },
  { file: 'app/designcenter.ts', template: '{0} 추가(A)', why: 'DESIGNCENTER 오른쪽 단추 메뉴 — 값마다 통째 열쇠(블록은 다른 글)', check: true, values: (all) => all.filter((v) => v !== '블록') },
  { file: 'app/designcenter.ts', template: '{0}이(가) 없습니다.', why: 'DESIGNCENTER 목록 빈 줄 — 값마다 통째 열쇠', check: true },
  { file: 'app/designcenter.ts', template: '{0} — {1} {2}개', why: 'DESIGNCENTER 줄 — 값마다 통째 열쇠', check: true },
  { file: 'app/designcenter.ts', template: '{0} {1}개가 추가되었습니다({2}).', why: '명령행 — 값마다 통째 열쇠', check: true },
  { file: 'app/designcenter.ts', template: '{0} {1}을(를) 가져올 수 없습니다.', why: '명령행 — 값마다 통째 열쇠', check: true },
  { file: 'app/draw.ts', template: '현재 설정: 메서드=맞춤 매듭={0}', why: 'SPLINE 상태 줄 — 값마다 통째 열쇠', check: true },
  { file: 'app/express-text.ts', template: '문자 {0}개를 {1}(으)로 가렸습니다.', why: 'TEXTMASK 결과 — 값마다 통째 열쇠', check: true },
  { file: 'app/layerstate-cmd.ts', template: '{0}할', why: '-LAYERSTATE 물음 조각(뒤에 이어 붙는 물음 — 478차 통째 물음 열쇠, askwhole478·askname491이 봄)', check: false },
  { file: 'app/modify2-pedit.ts', template: '결합 유형 = {0}', why: 'PEDIT 명령행 — 값마다 통째 열쇠', check: true },
  {
    file: 'app/saveloss.ts',
    template: '2D 도면 그림에 쓰지 않는 객체 {0}개는 저장하지 못했습니다({1}). 도면 그림은 그대로입니다.',
    why: '저장 뒤 「참고:」 줄 — 이름마다 tr(save.ts가 uiText를 넘김 — i18n-front337 TR_CALLERS)로 옮긴 뒤 잇는다. 네 언어 한글 0은 그 시험이 봄(746차)',
    check: false,
  },
  { file: 'app/sketch.ts', template: '유형 = {0} 증분 = {1} 공차 = {2}', why: 'SKETCH 명령행 — 값마다 통째 열쇠', check: true },
  { file: 'app/sketch.ts', template: '{0} {1}개가 기록되었습니다.', why: 'SKETCH 명령행 — 값마다 통째 열쇠', check: true },
  { file: 'app/tablecmds.ts', template: '{0} 문자 높이는 0보다 커야 합니다.', why: 'TABLESTYLE 확인 글 — 값마다 통째 열쇠', check: true },
  { file: 'app/tablecmds.ts', template: '{0} 문자 색상: ByBlock·ByLayer 또는 1~255', why: 'TABLESTYLE 확인 글 — 값마다 통째 열쇠', check: true },
  { file: 'app/tablecmds.ts', template: '{0} 채우기 색상: 비우면 없음, 또는 1~255', why: 'TABLESTYLE 확인 글 — 값마다 통째 열쇠', check: true },
  { file: 'app/tablecmds.ts', template: '{0} 테두리 색상: ByBlock·ByLayer 또는 1~255', why: 'TABLESTYLE 확인 글 — 값마다 통째 열쇠', check: true },
  { file: 'app/viewtools-iso.ts', template: '등각평면 {0}', why: 'ISODRAFT 기본값·옵션 이름 — 값마다 통째 열쇠(491차)', check: true },
];

describe('물음 밖 템플릿의 한국어 이름 표 값(492차)', () => {
  const all = nameSlots(ALL);
  const outside = all.filter((s) => !s.prompt && s.pos === '머리');

  it('고친 자리: 표 값을 uiText로 옮겨 끼웠고, 값마다 영어·독일어 실제 길(번역층·명령행)에 한글 0', () => {
    const left: string[] = [];
    for (const f of FIXED) {
      const got = outside.filter((s) => s.file === f.file && s.template === f.template);
      const raw = got.filter((s) => !s.wrapped);
      if (raw.length) left.push(`${f.file} ${f.template}: 날 표 값 ${raw.map((s) => `${s.line}행 \${${s.expr}}`).join(', ')}`);
      if (got.length !== (f.count ?? 1)) left.push(`${f.file} ${f.template}: 자리 ${got.length}(기대 ${f.count ?? 1})`);
      for (const s of got.filter((x) => x.wrapped))
        for (const l of LANGS) {
          const tr = (x: string): string => translate(x, l);
          for (const v of s.values) {
            const shown = (f.path === 'dom' ? dom : log)(f.render(tr(v), tr), l);
            if (HANGUL.test(shown)) left.push(`${l} ${f.file}:${s.line} ${JSON.stringify(f.render(tr(v), tr))} → ${JSON.stringify(shown)}`);
          }
        }
    }
    expect(left, `남은 것 ${left.length}\n${left.join('\n')}`).toEqual([]);
  });

  it('가드: 물음 밖 머리 자리에 날 이름 표 값은 KNOWN에만 — 새 자리는 uiText로 옮겨 끼운다', () => {
    const listed = new Set(KNOWN.map((k) => key(k.file, k.template)));
    const raw = outside.filter((s) => !s.wrapped);
    const bad = raw.filter((s) => !listed.has(key(s.file, s.template))).map((s) => `${s.file}:${s.line} \${${s.expr}} — ${s.template}`);
    const found = new Set(raw.map((s) => key(s.file, s.template)));
    const stale = [...listed].filter((k) => !found.has(k));
    expect(bad, `날 이름 표 값을 끼운 물음 밖 머리 자리 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
    expect(stale, `없어진 KNOWN 자리 ${stale.length} — 표에서 뺀다\n${stale.join('\n')}`).toEqual([]);
  });

  it('KNOWN 자리: 닿는 값마다 영어·독일어 번역층 길에 한글 0(통째 열쇠가 사전에서 빠지면 잡힘)', () => {
    const left: string[] = [];
    for (const k of KNOWN.filter((x) => x.check)) {
      const ss = outside.filter((s) => !s.wrapped && s.file === k.file && s.template === k.template);
      for (const s of ss) {
        const values = (k.values ?? ((a: string[]) => a))(s.values);
        if (!values.length) left.push(`${k.file} ${k.template}: 값 없음`);
        for (const v of values)
          for (const l of LANGS) {
            const text = fill(s, v);
            if (HANGUL.test(dom(text, l))) left.push(`${l} ${k.file}:${s.line} ${JSON.stringify(text)} → ${JSON.stringify(dom(text, l))}`);
          }
      }
    }
    expect(left, `한글이 남은 글 ${left.length}\n${left.join('\n')}`).toEqual([]);
  });

  it('가드 자체: 날 표 값 자리(491차 셈의 OVERKILL 꼴)는 잡고 uiText로 옮긴 자리는 넘긴다 — 날 꼴은 실제로 영어에 한국어를 남긴다', () => {
    const fake = nameSlots({
      'app/x.ts': [
        "const P: [string, string][] = [['color', '색상'], ['layer', '도면층']];",
        'const a = P.map(([k, label]) => ({ key: `ig_${k}`, label: `무시: ${label}` }));',
        'const b = P.map(([k, label]) => ({ key: `ig_${k}`, label: `무시: ${uiText(label)}` }));',
        "const KIND: Record<string, string> = { data: '데이터', title: '제목' };",
        "const c = (k: string) => h('select', { 'aria-label': `${KIND[k]} 정렬` });",
        "const d = (k: string) => h('select', { 'aria-label': `${uiText(KIND[k]!)} 정렬` });",
      ].join('\n'),
    }).filter((s) => !s.prompt && s.pos === '머리');
    expect(fake.map((s) => `${s.wrapped ? '옮김' : '날'} ${s.template}`).sort()).toEqual(['날 {0} 정렬', '날 무시: {0}', '옮김 {0} 정렬', '옮김 무시: {0}'].sort());
    expect(dom('무시: 색상', 'en')).toMatch(HANGUL);
    expect(dom(`무시: ${translate('색상', 'en')}`, 'en')).not.toMatch(HANGUL);
  });
});

// ---------------------------------------------------------------- 실제 앱: OVERKILL 상자 칸을 번역층에 붙여 봄
async function setup(lang: string) {
  const d = new JSDOM(`<!doctype html><html><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"></header></div></body></html>`, { url: `https://gyutae-kim.github.io/opencad-dwgdxf/${lang === 'ko' ? '' : `${lang}/`}` });
  for (const name of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLInputElement', 'HTMLAnchorElement', 'MutationObserver', 'location', 'history', 'localStorage', 'CustomEvent'])
    vi.stubGlobal(name, (d.window as unknown as Record<string, unknown>)[name]);
  const h = makeHarness();
  const a = h.add(line(0, 0, 10, 0));
  registerModify2Commands(h.app);
  installFileGuard({ docs: [{ doc: h.doc }] });
  return { h, handle: a.handle };
}

describe('OVERKILL 상자 확인 칸 이름표 「무시: …」(492차 — 실제 앱)', () => {
  const PROPS = ['색상', '도면층', '선종류', '선종류 축척', '선가중치', '두께', '투명도', '플롯 스타일', '재료'];
  for (const lang of ['ko', 'en', 'de'] as const)
    it(`${lang}: 이름표 글 마디·aria-label이 화면 언어(한국어는 그대로)`, async () => {
      const { h, handle } = await setup(lang);
      await runWith(h, 'OVERKILL', [{ sel: [handle] }]);
      const fields = forms.at(-1)!.fields.filter((f) => f.key.startsWith('ig_'));
      expect(fields.length).toBe(PROPS.length);
      // form()이 확인 칸을 짓는 꼴(ui/dom.ts form과 같다 — 이름표 span + aria-label 단 확인 칸)
      const root = document.getElementById('app')!;
      root.append(...fields.map((f) => el('label', { class: 'form-row check' }, el('span', {}, f.label), el('input', { type: 'checkbox', 'aria-label': f.label }))));
      dispose = await installLocalization(root);
      const spans = [...root.querySelectorAll('.form-row span')].map((x) => x.textContent!);
      const arias = [...root.querySelectorAll('.form-row input')].map((x) => x.getAttribute('aria-label')!);
      if (lang === 'ko') {
        expect(spans).toEqual(PROPS.map((p) => `무시: ${p}`));
        expect(arias).toEqual(spans);
        return;
      }
      expect(spans.filter((s) => HANGUL.test(s)), spans.join(' | ')).toEqual([]);
      expect(arias.filter((s) => HANGUL.test(s)), arias.join(' | ')).toEqual([]);
      expect(spans).toEqual(PROPS.map((p) => translate(`무시: ${translate(p, lang)}`, lang)));
    });
});
