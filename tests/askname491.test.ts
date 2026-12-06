/**
 * 491차: 물음 틀 자리의 한국어 이름 표 값(리드가 정함 — 490차가 CAL 스냅 이름 하나를 고치며 찾은 꼴 전체, 먼저 셈).
 * - 셈(docs/CHANGELOG.md 491차 절): src/app 물음 글(물음 도우미에 넘기는 템플릿)의 ${…} 자리에 한국어 이름 표(값이 한글 글인 객체·배열·Map —
 *   Keyword[] 포함, src 전체의 표)의 값을 uiText 없이 끼운 자리는 셋으로 갈린다 — 옵션 목록 [ … ] 안(물음 줄처럼 조각마다 옮김 — fileguard asPrompt) ·
 *   기본값 < … > 안(같은 글에 옵션 목록이 있으면 기본값을 그 옵션의 번역으로 — fileguard defaultWord) · 머리(그 밖 — 끼운 글 통째 열쇠가 사전에
 *   있어야 옮겨짐). 490차 CAL 물음 「>> ${SNAP_NAMES[snap]} 선택:」이 머리 자리에 통째 열쇠가 없던 꼴이었다. 지금 물음 머리 자리 여섯은 닿는 값마다
 *   통째 열쇠가 있어 영어·독일어 한글 0 — 고칠 물음 0(490차가 마지막 하나), 그래서 이 시험은 가드다.
 * - 가드(490차 calsnap490의 SNAP_NAMES 가드를 모든 이름 표로): 물음 머리 자리는 아래 WHOLE 표에 있어야 하고 닿는 값마다 실제로 옮겨 한글 0이어야 한다.
 *   WHOLE에 없는 새 머리 자리는 uiText로 감싼다(물음이면 relabel도 — 341차 i18n-relabel341). 물음 밖(상자 이름표·aria-label·알림)의 같은 꼴은
 *   셈만 했다(ROADMAP 491차 줄 — 다음 차수 몫).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { guardedTranslate, translateTail, uiTextGuarded } from '../src/app/fileguard';
import { registerCatalog, translate } from '../site/i18n-core.mjs';

const LANGS = ['en', 'de'] as const;
type Lang = (typeof LANGS)[number];
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${lang}.json`, import.meta.url), 'utf8'));
for (const l of ['en', 'de', 'ja', 'zh-CN']) registerCatalog(l, load(l));

// 화면 언어(location — 커서 옆 안내 uiTextGuarded가 읽음)는 시험 안에서 걸고 시험마다 되돌린다(isolation462)
afterEach(() => vi.unstubAllGlobals());
const inLanguage = (l: Lang): void => {
  vi.stubGlobal('location', { href: `https://gyutae-kim.github.io/opencad-dwgdxf/${l}/` });
};
/** 명령행 물음 줄·기록 줄·휴대폰 카드의 통째 번역(fileguard 번역층 길) */
const whole = (q: string, l: Lang): string => {
  const tr = (s: string): string => guardedTranslate(s, l) ?? translate(s, l);
  return translateTail(q, tr(q), tr, l);
};
/** 통째 번역과 커서 옆 안내(옵션 목록·끝 쌍점을 자른 꼴)에 남은 한글 */
const leftIn = (q: string): string[] => {
  const out: string[] = [];
  for (const l of LANGS) {
    if (HANGUL.test(whole(q, l))) out.push(`${l}: ${JSON.stringify(q)} → ${JSON.stringify(whole(q, l))}`);
    inLanguage(l);
    const tip = q.replace(/\[.*$/, '').replace(/:\s*$/, '');
    if (HANGUL.test(uiTextGuarded(tip))) out.push(`${l} 안내: ${JSON.stringify(tip)} → ${JSON.stringify(uiTextGuarded(tip))}`);
    vi.unstubAllGlobals();
  }
  return out;
};

// ---------------------------------------------------------------- 훑개(템플릿 글과 ${…} 자리 — 글·주석·정규식 리터럴·겹친 템플릿 건너뜀)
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

/** 여는 괄호 자리에서 짝 닫는 괄호 뒤까지(글·템플릿 건너뜀) */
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
/** uiText(…)·uiTextGuarded(…)·translate(…) 덩이를 지운 글(옮긴 값은 이름 표 값으로 세지 않는다) */
const dropUi = (s: string): string => {
  let out = s;
  for (let m = /\b(?:uiText|uiTextGuarded|translate)\(/.exec(out); m; m = /\b(?:uiText|uiTextGuarded|translate)\(/.exec(out))
    out = out.slice(0, m.index) + 'W' + out.slice(blockEnd(out, m.index + m[0].length - 1));
  return out;
};
const lineOf = (text: string, pos: number): number => text.slice(0, pos).split('\n').length;

type Pos = '옵션' | '기본값' | '머리';
interface NameSlot {
  file: string;
  line: number;
  expr: string;
  table: string;
  values: string[];
  /** 자리 식이 표를 곧바로 품음(값이 표 값 그대로) — 아니면 변수를 한 번 따라감(값에 앞뒤 글이 붙을 수 있음) */
  direct: boolean;
  pos: Pos;
  /** 물음 글(물음 도우미에 곧바로 넘기거나 prompt·ask 이름 변수에 담는 템플릿) */
  prompt: boolean;
  /** 자리를 {n}으로 쓴 템플릿(빈칸 모음) */
  template: string;
}
/** 템플릿 바로 앞 글이 물음 도우미 부르기(ctx.getPoint(… · askWord(ctx, … · choose(ctx, …)거나 prompt·ask 이름 변수에 담는 꼴 */
const PROMPT_HEAD =
  /(?:\.(?:getPoint|getEntity|getSelection|getDistance|getAngle|getString|getKeyword|getCorner)|\b(?:ask\w*|choose|yesNo|editPage))\(\s*(?:(?:ctx|c|context|this\.ctx)\s*,\s*)?[^;\n()`]*$|(?:const|let)\s+\w*(?:prompt|Prompt|ask|Ask)\w*\s*(?::[^=\n]+)?=\s*[^;\n`]*$/;

/**
 * 파일 묶음(src 기준 경로 → 글)에서 app/ 아래 한글 든 템플릿의 한국어 이름 표 값 자리를 모은다.
 * 표: `const 이름(: 형)? = { … } | [ … ] | new Map(…)`에서 한글 글 둘 이상·글 리터럴 반 이상이 한글(uiText 덩이 빼고) — src 전체(edit/… 모듈 표를 가져와
 * 끼우는 자리 — SYM_LABEL·SSX_LABEL 꼴). 이름은 그 파일 정의나 그 파일이 가져온 모듈(상대 경로)의 정의로만 맞춘다. 자리 식이 표(`T[…]`·`T.x`)를
 * 품거나, 맨 이름·필드(`v`·`o.label`)면 앞쪽 `const|let v = …`·`for (const v of …)`·`….map((v) => …)` 한 번을 따라간다.
 */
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
  const refIn = (f: string, s: string): [string, string[]] | null => {
    // 표 이름 뒤에 [ · . · ?. 이 오거나(값 꺼냄) 글 끝(for…of·map이 도는 표 그 자체)
    for (const m of dropUi(s).matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)(?=\s*(?:\[|\.|\?\.|$))/g)) {
      const v = tableOf(f, m[1]!);
      if (v) return [m[1]!, v];
    }
    return null;
  };
  const out: NameSlot[] = [];
  for (const [f, text] of Object.entries(files)) {
    if (!f.startsWith('app/')) continue;
    for (const t of templates(text)) {
      if (!HANGUL.test(t.lits.join(''))) continue;
      const prompt = PROMPT_HEAD.test(text.slice(Math.max(0, t.start - 200), t.start));
      t.slots.forEach((expr, k) => {
        if (/^\s*(?:uiText|uiTextGuarded|translate)\(/.test(expr)) return;
        let hit = refIn(f, expr);
        const direct = !!hit;
        const v =/^\s*([A-Za-z_$][\w$]*)(?:!?(?:\.[\w$]+|\[[^\]]*\]))*!?\s*$/.exec(expr);
        if (!hit && v) {
          const base = v[1]!.replace(/\$/g, '\\$');
          const before = text.slice(Math.max(0, t.start - 4000), t.start);
          const defs = [
            ...before.matchAll(new RegExp(`(?:const|let)\\s+${base}\\s*(?::[^=;\\n]+)?=\\s*([^;\\n]+)`, 'g')),
            ...before.matchAll(new RegExp(`for\\s*\\(\\s*const\\s+(?:${base}|\\[[^\\]]*\\b${base}\\b[^\\]]*\\])\\s+of\\s+([^)\\n]+)\\)`, 'g')),
            ...before.matchAll(new RegExp(`([A-Za-z_$][\\w$.\\[\\]]*)\\.(?:map|forEach|find|filter|some|flatMap)\\(\\s*\\(?\\s*(?:${base}|\\[[^\\]]*\\b${base}\\b[^\\]]*\\])\\s*[,):]`, 'g')),
          ].sort((a, b) => a.index! - b.index!);
          const d = defs[defs.length - 1]?.[1];
          if (d) hit = refIn(f, d);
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
        out.push({ file: f, line: lineOf(text, t.start), expr: expr.trim(), table: hit[0], values: hit[1], direct, pos, prompt, template });
      });
    }
  }
  return out;
}

const SRC = new URL('../src/', import.meta.url);
const walk = (dir: URL, pre = ''): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(new URL(`${d.name}/`, dir), `${pre}${d.name}/`) : d.name.endsWith('.ts') ? [`${pre}${d.name}`] : []));
/** src 전체(src 기준 경로 — 자리는 app/ 아래만, 표는 어디서든) */
const ALL: Record<string, string> = Object.fromEntries(walk(SRC).map((f) => [f, readFileSync(new URL(f, SRC), 'utf8')]));

/**
 * 물음 글의 머리 자리 가운데 끼운 글 통째 열쇠가 사전에 있는 자리(491차 셈 — 닿는 값마다 실제로 옮겨 봄). values는 닿는 값만 남기는 거르개(까닭을 함께),
 * show는 화면에 나오는 물음(다른 자리를 채운 꼴)
 */
const WHOLE: readonly { file: string; template: string; why: string; values?: (all: string[]) => string[]; show: (v: string) => string }[] = [
  {
    file: 'app/assocarray-grips.ts',
    template: '{0} 지정 또는 [종료(X)]:',
    why: '배열 그립 LABEL — 「이동」(center)은 바로 앞에서 「이동점 지정 또는 [종료(X)]:」로 돌아가 이 물음에 닿지 않는다',
    values: (all) => all.filter((v) => v !== '이동'),
    show: (v) => `${v} 지정 또는 [종료(X)]:`,
  },
  { file: 'app/blkcmds-xref.ts', template: '종속 {0} 이름 입력:', why: '-XBIND 기호 종류 SYM_LABEL(edit/blkcmds/xref)', show: (v) => `종속 ${v} 이름 입력:` },
  {
    file: 'app/dimsmart.ts',
    template: '{0} 또는 {1}',
    why: 'DIM 반지름 갈래 머리 RADIAL_HEAD — 앞 조각 「… 또는 [」 열쇠(옵션은 조각마다)',
    show: (v) => `${v} 또는 [여러 줄 문자(M)/문자(T)/문자 각도(N)/명령 취소(U)]:`,
  },
  {
    file: 'app/express-select.ts',
    template: '>>추가할 {0} 입력{1}/<Enter = 필터에서 빼기>:',
    why: 'SSX 필터 칸 SSX_LABEL(edit/express/ssx) — 478차 통째 열쇠',
    show: (v) => `>>추가할 ${v} 입력/<Enter = 필터에서 빼기>:`,
  },
  {
    file: 'app/modify2.ts',
    template: '{0} 근원점 지정:',
    why: 'ALIGN 서수 — 첫·두 번째만(세 번째는 통째 글 「세 번째 근원점 지정 또는 <계속>:」)',
    values: (all) => all.slice(0, 2),
    show: (v) => `${v} 근원점 지정:`,
  },
  { file: 'app/modify2.ts', template: '{0} 대상점 지정:', why: 'ALIGN 서수', show: (v) => `${v} 대상점 지정:` },
];

describe('물음 틀 자리의 한국어 이름 표 값(491차)', () => {
  const all = nameSlots(ALL);
  const slots = all.filter((s) => s.prompt);

  it('셈 전제: src/app 물음 글의 이름 표 값 자리를 옵션·기본값·머리로 가른다', () => {
    const by = (p: Pos): number => slots.filter((s) => s.pos === p).length;
    const msg = `물음 — 옵션 ${by('옵션')} · 기본값 ${by('기본값')} · 머리 ${by('머리')} (물음 밖 포함 자리 ${all.length})`;
    // 491차 셈(docs/CHANGELOG 491차 절) — 훑개·물음 가름이 자리를 못 찾게 바뀌면 여기서 드러난다
    expect(Object.keys(ALL).filter((f) => f.startsWith('app/')).length, '훑은 app 파일').toBeGreaterThan(200);
    expect(by('옵션') >= 5 && by('기본값') >= 10 && by('머리') >= WHOLE.length, msg).toBe(true);
  });

  it('가드: 물음 글의 머리 자리(통째 열쇠가 있어야 옮겨지는 자리)는 WHOLE 표에만 — 새 자리는 uiText로 감싸고 relabel을 준다', () => {
    const key = (f: string, t: string): string => `${f} | ${t}`;
    const listed = new Set(WHOLE.map((w) => key(w.file, w.template)));
    const heads = slots.filter((s) => s.pos === '머리');
    const bad = heads.filter((s) => !listed.has(key(s.file, s.template))).map((s) => `${s.file}:${s.line} \${${s.expr}} (${s.table}) — ${s.template}`);
    const found = new Set(heads.map((s) => key(s.file, s.template)));
    const stale = [...listed].filter((k) => !found.has(k));
    expect(bad, `화면 언어로 옮기지 않고 머리 자리에 끼운 이름 표 값 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
    expect(stale, `없어진 WHOLE 자리 ${stale.length} — 표에서 뺀다\n${stale.join('\n')}`).toEqual([]);
  });

  it('WHOLE 자리: 닿는 값마다 영어·독일어 명령행 줄·커서 옆 안내에 한글 0', () => {
    const left: string[] = [];
    for (const w of WHOLE) {
      const s = slots.find((x) => x.pos === '머리' && x.file === w.file && x.template === w.template);
      const values = s ? (w.values ?? ((a: string[]) => a))(s.values) : [];
      if (!values.length) left.push(`${w.file} ${w.template}: 값 없음`);
      for (const v of values) left.push(...leftIn(w.show(v)));
    }
    expect(left, `한글이 남은 글 ${left.length}\n${left.join('\n')}`).toEqual([]);
  });

  it('기본값 자리(옵션 목록이 글에 그대로 있고 자리가 하나): 표 값마다 옮겨 한글 0 — 기본값이 옵션 이름이면 그 번역으로', () => {
    // 표 값이 그대로 들어가는 자리만(변수를 따라간 자리는 값에 앞 글이 붙음 — ISODRAFT 「등각평면 {표 값}」)
    const one = slots.filter((s) => s.direct && s.pos === '기본값' && !/\{1\}/.test(s.template) && /\[[^\]{}]+\]/.test(s.template));
    const left: string[] = [];
    for (const s of one) for (const v of s.values) left.push(...leftIn(s.template.replace('{0}', v)));
    expect(one.length, `시험 전제: 자리 ${one.length}`).toBeGreaterThanOrEqual(5);
    expect(left, `한글이 남은 글 ${left.length}\n${left.join('\n')}`).toEqual([]);
  });

  it('가드 자체: 490차 앞 줄(>> ${SNAP_NAMES[snap] ?? k} 선택:)·표 값·변수·반복 머리 자리를 잡고 uiText·기본값·옵션 자리는 넘긴다', () => {
    const fake = nameSlots({
      'app/snap.ts': "export const SNAP_NAMES: Record<string, string> = { end: '끝점', mid: '중간점' };\n",
      'app/kinds.ts': [
        "import { SNAP_NAMES } from './snap';",
        "const KIND: Keyword[] = [{ key: 'L', label: '선' }, { key: 'C', label: '원' }];",
        'const cal = (snap: string, k: string) => ctx.getPoint(`>> ${SNAP_NAMES[snap] ?? k} 선택:`);',
        'const done = (snap: string) => ctx.getPoint(`>> ${uiText(SNAP_NAMES[snap]!)} 선택:`);',
        'const dflt = (s: string) => ctx.getPoint(`스냅 입력 [끝점(E)/중간점(M)] <${SNAP_NAMES[s]}>:`);',
        'const opts = () => ctx.getPoint(`종류 입력 [${KIND.map((k) => `${k.label}(${k.key})`).join(\'/\')}]:`);',
        'async function viaVar(k: string) {',
        "  const label = KIND.find((x) => x.key === k)?.label ?? '?';",
        '  await ctx.getPoint(`${label} 지정:`);',
        '  for (const o of KIND) await ctx.getPoint(`${o.label} 중심 지정:`);',
        '}',
      ].join('\n'),
    });
    const brief = fake.map((s) => `${s.pos} ${s.template}`).sort();
    expect(brief).toEqual(['기본값 스냅 입력 [끝점(E)/중간점(M)] <{0}>:', '머리 >> {0} 선택:', '머리 {0} 중심 지정:', '머리 {0} 지정:', '옵션 종류 입력 [{0}]:'].sort());
    // 490차 앞 꼴(머리 자리에 통째 열쇠 없음)은 실제로 영어·독일어 화면에 한국어 이름을 남긴다 — 가드가 막는 것
    expect(leftIn('>> 끝점 선택:').length).toBeGreaterThan(0);
  });
});
