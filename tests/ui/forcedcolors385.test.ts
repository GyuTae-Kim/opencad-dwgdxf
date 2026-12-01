/**
 * 385차: 강제 색 모드(Windows 대비 테마 — `@media (forced-colors: active)`) 감사 — WCAG 1.4.11 비글자 대비·4.1.2 상태가 보이는지·2.4.7 초점·1.4.1 색만으로.
 *
 * 강제 색 모드에서 브라우저는 글·바탕·테두리·윤곽 색을 시스템 색(Canvas·CanvasText·Highlight·HighlightText·GrayText …)으로 되돌리고
 * (작성자 값이 시스템 색이면 그대로 둔다) 바탕은 알파만 남기며 box-shadow·그라데이션 바탕을 지운다. 투명 테두리·윤곽도 시스템 색으로 보인다.
 * 그래서 보통 화면에서 바탕·글·테두리 색·그림자로만 나타낸 켬·고름은 끈 것과 같아지고, 테두리 색으로만 그린 초점은 사라지며, 인라인 색 견본은 빈다.
 * jsdom은 강제 색을 그리지 않으니 CSS 글로 판정한다(styles.css + 창마다 붙이는 .ts 안 CSS — contrast359·hovercontent351과 같은 읽기 꼴).
 *
 * ㄱ) 앱이 실제로 붙이는 상태 클래스(src의 classList.toggle·add('x')와 삼항 `? ' x' : ''`)·aria 상태가 든 규칙 가운데
 *     보통 화면에서 바탕·글·테두리 색·그림자로만 다른 규칙은 모두 강제 색 덩이의 규칙이 덮는다(표 PASS의 까닭 있는 둠만 뺀다).
 * ㄴ) outline 0/none으로 지운 칸의 초점을 테두리·바탕 색으로만 그린 규칙(:focus·:focus-visible·:focus-within)은 강제 색 덩이에 윤곽이 있다.
 * ㄷ) 동적 인라인 색 견본·미리보기 캔버스는 forced-color-adjust: none, 진척 채움·손잡이는 시스템 색 바탕.
 * ㄹ) 덩이는 styles.css 끝 한 덩이이고 시스템 색만 쓴다.
 * 셈 밖: 코어(엔진 워커·캔버스 그림), site-kit(언어 메뉴 `.language-*` — site-kit 몫).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(join(ROOT, dir))) {
    const p = `${dir}/${n}`;
    if (statSync(join(ROOT, p)).isDirectory()) walk(p, out);
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}

interface Rule {
  file: string;
  sel: string;
  media: string;
  decls: Map<string, string>;
}

/** 맨 위(괄호·대괄호 밖)에서만 가른다 */
function splitTop(s: string, sep: (ch: string) => boolean): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (depth === 0 && sep(ch)) {
      if (cur.trim()) out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const splitSelectors = (head: string) => splitTop(head, (ch) => ch === ',');

function declsOf(body: string): Map<string, string> {
  const decls = new Map<string, string>();
  for (const d of body.split(';')) {
    const i = d.indexOf(':');
    if (i > 0) decls.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
  }
  return decls;
}

function parseCss(file: string, src: string): Rule[] {
  const css = src.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Rule[] = [];
  const stack: string[] = [];
  let buf = '';
  for (const ch of css) {
    if (ch === '{') {
      stack.push(buf.trim().replace(/\s+/g, ' '));
      buf = '';
    } else if (ch === '}') {
      const head = stack.pop() ?? '';
      if (!head.startsWith('@')) {
        const decls = declsOf(buf);
        const media = stack.filter((s) => s.startsWith('@')).join(' ');
        for (const sel of splitSelectors(head)) out.push({ file, sel, media, decls });
      }
      buf = '';
    } else buf += ch;
  }
  return out;
}

const CSS_FILE = 'src/styles.css';
const CSS = read(CSS_FILE);
const FORCED_MEDIA = '@media (forced-colors: active)';
const RULES = parseCss(CSS_FILE, CSS);
const FORCED = RULES.filter((r) => r.media.includes('forced-colors'));
const SRC = new Map(walk('src').map((f) => [f, read(f)]));

/** .ts 안 CSS의 머리가 CSS 선택자 꼴인가(코드 줄의 중괄호 — `if (…) {`·`h('div', {` — 는 뺀다). 괄호는 :가상 클래스 뒤에만 */
const SEL_OK = /^(?:[\w\s.#>+~*,=\-[\]"']|::?[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?)+$/;
function tsRules(): Rule[] {
  const out: Rule[] = [];
  for (const [file, text] of SRC) {
    const t = text.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of t.matchAll(/([^{};`]+)\{([^{}`]*)\}/g)) {
      const head = m[1]!.trim().replace(/\s+/g, ' ');
      if (!head || !SEL_OK.test(head)) continue;
      const decls = declsOf(m[2]!);
      if (!decls.size || [...decls.keys()].some((k) => !/^-?[a-z][a-z-]*$/.test(k))) continue;
      for (const sel of splitSelectors(head)) out.push({ file, sel, media: '', decls });
    }
  }
  return out;
}
const TS_RULES = tsRules();
/** 보통 화면 규칙(강제 색 덩이 밖) — styles.css + .ts 창 CSS */
const BASE = [...RULES.filter((r) => !r.media.includes('forced-colors')), ...TS_RULES];

/* ---------------------------------------------------------------- 선택자 조각 */
const PSEUDO = /::?[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?/g;
/** 선택자를 겹(compound)으로 — 맨 위 빈칸·>·+·~에서 가른다 */
const compoundsOf = (sel: string) => splitTop(sel.replace(/\s*([>+~])\s*/g, ' '), (ch) => ch === ' ');
/** 겹의 낱(형·.클래스·[속성=값]) — 가상 클래스·요소는 뺀다(:not(.aci) 안 클래스도) */
function toksOf(compound: string): Set<string> {
  const c = compound.replace(PSEUDO, '');
  const t = new Set<string>();
  const ty = /^[a-z][\w-]*/i.exec(c);
  if (ty) t.add(ty[0].toLowerCase());
  for (const m of c.matchAll(/\.([\w-]+)/g)) t.add(`.${m[1]}`);
  for (const m of c.matchAll(/\[([^\]]+)\]/g)) t.add(`[${m[1]!.replace(/["'\s]/g, '')}]`);
  return t;
}
const pseudosOf = (compound: string) => [...compound.matchAll(PSEUDO)].map((m) => m[0]);
const subset = (a: Set<string>, b: Set<string>) => [...a].every((x) => b.has(x));
/** b의 겹들이 a의 겹들에 차례대로 들어가는가(조상 겹 — 더 일반적인 쪽 b) */
function ancestorsCover(b: Set<string>[], a: Set<string>[]): boolean {
  let i = 0;
  for (const x of a) if (i < b.length && subset(b[i]!, x)) i++;
  return i === b.length;
}
/** 맨 앞 :is(a, b) 꼴을 펼친다(덩이의 묶음 선택자) */
function expandIs(sel: string): string[] {
  const m = /^:is\(/.exec(sel);
  if (!m) return [sel];
  let depth = 0;
  for (let i = 3; i < sel.length; i++) {
    if (sel[i] === '(') depth++;
    else if (sel[i] === ')' && --depth === 0) {
      const rest = sel.slice(i + 1);
      return splitSelectors(sel.slice(4, i)).map((x) => `${x}${rest}`);
    }
  }
  return [sel];
}

/* ---------------------------------------------------------------- 앱이 붙이는 상태 */
const TOGGLED = new Set<string>();
const ADDED = new Set<string>();
for (const t of SRC.values()) {
  for (const m of t.matchAll(/classList\.toggle\('([\w-]+)'/g)) TOGGLED.add(m[1]!);
  for (const m of t.matchAll(/\?\s*'\s?([\w-]+)'\s*:\s*''/g)) TOGGLED.add(m[1]!);
  for (const m of t.matchAll(/\?\s*''\s*:\s*'\s?([\w-]+)'/g)) TOGGLED.add(m[1]!);
  for (const m of t.matchAll(/classList\.add\('([\w-]+)'/g)) ADDED.add(m[1]!);
}
/** 켬·고름·흐림 상태 클래스(앱이 실제로 붙이는 것 — 아래 시험이 src에서 확인) */
const STATE = ['on', 'off', 'sel', 'selected', 'active', 'current', 'drag', 'drop', 'dim', 'ro', 'bad', 'miss'];
const ARIA_STATE = ['[aria-selected=true]', '[aria-pressed=true]'];
const isStateTok = (x: string) => ARIA_STATE.includes(x) || (x.startsWith('.') && STATE.includes(x.slice(1)));
/** 상태가 아닌데 앱이 켜고 끄는 클래스로 글 색만 바꾸는 규칙 — 까닭 */
const NOT_STATE: Record<string, string> = {
  err: '오류 글 색 — 글(오류 문장)이 곧 뜻이고 색은 덧붙임(1.4.1 통과)',
  primary: '기본 단추 꾸밈(대화 상자 확인·측정 띠 주 단추) — 만들 때 정해지는 겉모습이고 상태가 아니다(단추 글이 뜻)',
};
/** 보통 화면에서도 색 밖 표시가 있어 강제 색에서 남는 상태 규칙 — 까닭과 src 근거 */
const PASS: Record<string, { why: string; file: string; re: RegExp }> = {
  'table.grid tr.current td': { why: '현재 도면층 — 첫 칸 「✓」 글(td.cur)이 남는다', file: 'src/app/ui/palettes.ts', re: /k === clayer \? '✓' : ''/ },
  '.toggle.off': { why: '도면층 켬·동결·잠금 — 아이콘이 eye↔eyeOff·sun↔snow·unlock↔lock으로 바뀌고 접근 이름도 바뀐다', file: 'src/app/ui/palettes.ts', re: /tog\(lay\.off \? 'eyeOff' : 'eye', lay\.off \? '꺼짐' : '켜짐'/ },
};
const SITE_KIT = (sel: string) => sel.includes('.language-');

const COLOR_ONLY = new Set(['background', 'background-color', 'color', 'box-shadow', 'border-color', 'border-top-color', 'border-bottom-color', 'border-left-color', 'border-right-color', 'fill', 'stroke']);
const SHOWS = new Set(['background', 'background-color', 'color', 'border-color', 'outline', 'outline-color']);

interface Parsed {
  sel: string;
  file: string;
  anc: Set<string>[];
  state: Set<string>;
  trail: Set<string>[];
  props: string[];
}
/** 상태 낱이 든 첫 겹을 상태 겹으로 — 앞은 조상, 뒤는 꼬리(그 안의 자식) */
function parse(r: Rule, stateTok: (x: string) => boolean): Parsed | null {
  const cs = compoundsOf(r.sel).map(toksOf);
  const i = cs.findIndex((c) => [...c].some(stateTok));
  if (i < 0) return null;
  return { sel: r.sel, file: r.file, anc: cs.slice(0, i), state: cs[i]!, trail: cs.slice(i + 1), props: [...r.decls.keys()] };
}

const appliedTok = (x: string) => isStateTok(x) || (x.startsWith('.') && TOGGLED.has(x.slice(1)));
/** 보통 화면에서 색으로만 다른 상태 규칙 */
function colorOnlyStateRules(): Parsed[] {
  const out: Parsed[] = [];
  for (const r of BASE) {
    if (SITE_KIT(r.sel) || /:focus/.test(r.sel)) continue;
    const props = [...r.decls.keys()];
    if (!props.length || !props.every((p) => COLOR_ONLY.has(p))) continue;
    const p = parse(r, appliedTok);
    if (p) out.push(p);
  }
  return out;
}

const FORCED_PARSED = FORCED.flatMap((r) => expandIs(r.sel).map((sel) => ({ ...r, sel })));
function covered(f: Parsed): boolean {
  const needBg = f.props.some((p) => p.startsWith('background') || p === 'box-shadow') && f.trail.length > 0;
  return FORCED_PARSED.some((b) => {
    if (![...b.decls.keys()].some((k) => SHOWS.has(k))) return false;
    const p = parse(b, isStateTok);
    if (!p || !subset(p.state, f.state) || !ancestorsCover(p.anc, f.anc)) return false;
    // 덩이 규칙에 꼬리가 있으면(`.on > td`) 그 꼬리 칸이 규칙의 꼬리 칸을 덮어야 한다
    const trailOk = p.trail.length === 0 || (f.trail.length > 0 && subset(p.trail.at(-1)!, f.trail.at(-1)!));
    if (!needBg) return trailOk;
    // 꼬리(줄의 칸 td)가 제 바탕을 칠하면 덩이도 그 꼬리 칸에 칠해야 고름 바탕이 보인다
    return p.trail.length > 0 && trailOk && b.decls.has('background');
  });
}

describe('385차 강제 색 모드 — ㄱ) 상태(켬·고름)', () => {
  it('상태 낱말은 앱이 실제로 붙인다(classList.toggle·add·삼항 클래스)·aria 상태도 src가 바꾼다', () => {
    for (const s of STATE) expect(TOGGLED.has(s) || ADDED.has(s), s).toBe(true);
    const all = [...SRC.values()].join('\n');
    expect(all).toMatch(/setAttribute\('aria-selected', String\(/);
    expect(all).toMatch(/'aria-pressed': on \? 'true' : 'false'/);
    // .ts 창 CSS를 읽는다(비지 않게) — 고른 줄 덮개 꼴이 여럿
    expect(TS_RULES.filter((r) => /\.(?:sel|on)\b/.test(r.sel)).length).toBeGreaterThan(15);
  });

  it('보통 화면에서 바탕·글·테두리 색·그림자로만 다른 상태 규칙은 모두 강제 색 덩이가 덮는다', () => {
    const rules = colorOnlyStateRules();
    expect(rules.length).toBeGreaterThan(40);
    const bad: string[] = [];
    const other: string[] = [];
    for (const f of rules) {
      const toks = [...f.state];
      if (!toks.some(isStateTok)) {
        // 상태가 아닌데 앱이 켜고 끄는 클래스(오류 글 등) — 까닭 표에 있어야 한다
        for (const t of toks) if (t.startsWith('.') && TOGGLED.has(t.slice(1)) && !NOT_STATE[t.slice(1)]) other.push(`${f.file} | ${f.sel} (${t})`);
        continue;
      }
      if (PASS[f.sel]) continue;
      if (!covered(f)) bad.push(`${f.file} | ${f.sel} {${f.props.join(', ')}}`);
    }
    expect(other, '상태 클래스 표(STATE·NOT_STATE) 밖 새 클래스').toEqual([]);
    expect(bad, `강제 색 덩이가 덮지 않는 상태 규칙 ${bad.length}개`).toEqual([]);
  });

  it('둠(PASS)은 src 근거가 그대로다', () => {
    for (const [sel, p] of Object.entries(PASS)) {
      expect(read(p.file), `${sel} — ${p.why}`).toMatch(p.re);
      expect(BASE.some((r) => r.sel === sel), sel).toBe(true);
    }
  });
});

/* ---------------------------------------------------------------- ㄴ) 초점 */
const FOCUS = /:focus(?:-visible|-within)?(?![\w-])/;
const OFF = (v: string | undefined) => v !== undefined && /^(?:0|none)$/.test(v.trim());
const subjectOf = (sel: string) => sel.replace(/:(?:focus(?:-visible|-within)?|hover)(?![\w-])/g, '').trim();
/** 전역 초점 윤곽(:where(…):focus-visible)보다 앞 줄의 같은 구체성 규칙은 그 윤곽에 진다 — 그래서 남는 칸 */
const PASS_FOCUS: Record<string, string> = {
  '.polar-add-list:focus': '추가 각도 목록(tabindex 0) — outline 0 규칙(styles.css)이 전역 :where([tabindex]…):focus-visible 윤곽보다 앞 줄이라 윤곽이 남는다',
};

function focusRules(): Parsed[] {
  const off = new Set(BASE.filter((r) => OFF(r.decls.get('outline'))).map((r) => subjectOf(r.sel)));
  const out: Parsed[] = [];
  for (const r of BASE) {
    if (SITE_KIT(r.sel) || !FOCUS.test(r.sel) || /:has\(/.test(r.sel)) continue;
    const props = [...r.decls.keys()];
    if (r.decls.has('outline') && !OFF(r.decls.get('outline'))) continue;
    if (!props.some((p) => COLOR_ONLY.has(p))) continue;
    const within = /:focus-within/.test(r.sel);
    if (!within && !OFF(r.decls.get('outline')) && !off.has(subjectOf(r.sel))) continue;
    const cs = compoundsOf(subjectOf(r.sel)).map(toksOf);
    out.push({ sel: r.sel, file: r.file, anc: cs.slice(0, -1), state: cs.at(-1)!, trail: [], props });
  }
  return out;
}

describe('385차 강제 색 모드 — ㄴ) 초점', () => {
  it('outline을 지우고 테두리·바탕 색으로만 그린 초점은 강제 색 덩이에 윤곽이 있다', () => {
    const rules = focusRules();
    expect(rules.length).toBeGreaterThan(8);
    const bs = FORCED_PARSED.filter((b) => FOCUS.test(b.sel) && /\S/.test(b.decls.get('outline') ?? '') && !OFF(b.decls.get('outline')));
    const bad: string[] = [];
    for (const f of rules) {
      if (PASS_FOCUS[f.sel]) continue;
      const within = /:focus-within/.test(f.sel);
      const ok = bs.some((b) => {
        if (/:focus-within/.test(b.sel) !== within) return false;
        const cs = compoundsOf(subjectOf(b.sel)).map(toksOf);
        return subset(cs.at(-1)!, f.state) && ancestorsCover(cs.slice(0, -1), f.anc);
      });
      if (!ok) bad.push(`${f.file} | ${f.sel} {${f.props.join(', ')}}`);
    }
    expect(bad, `강제 색 덩이에 윤곽이 없는 초점 규칙 ${bad.length}개`).toEqual([]);
  });

  it('둠(PASS_FOCUS) 근거: 추가 각도 목록은 tabindex 0이고 outline 0 규칙이 전역 초점 윤곽보다 앞 줄', () => {
    expect(read('src/app/polar-addlist.ts')).toMatch(/class: 'polar-add-list', role: 'listbox', 'aria-label': '추가 각도 목록', tabindex: 0/);
    const at = (s: string) => CSS.indexOf(s);
    expect(at('.polar-add-list {')).toBeGreaterThan(0);
    expect(at(":where(button, a[href], summary, select, [tabindex]:not([tabindex='-1'])")).toBeGreaterThan(at('.polar-add-list {'));
  });
});

/* ---------------------------------------------------------------- ㄷ) 색 견본·캔버스·채움 */
/** 동적 인라인 바탕(`background:${…}`·`.style.background = <식>`) 자리 — 파일마다 수와 그 칸 선택자 */
const SWATCH_SITES: Record<string, { n: number; sel: string[] }> = {
  'src/app/compare-ui.ts': { n: 1, sel: ['.cmp-bar .chip i'] },
  'src/app/designcenter.ts': { n: 1, sel: ['.sw'] },
  'src/app/layerfilter-ui.ts': { n: 2, sel: ['.sw'] },
  'src/app/layerstate-ui.ts': { n: 1, sel: ['.lst-sw'] },
  'src/app/layertools-ui.ts': { n: 1, sel: ['.sw'] },
  'src/app/ui/colorpick.ts': { n: 2, sel: ['button.aci', '.swatch'] },
  'src/app/ui/palettes.ts': { n: 2, sel: ['.swatch'] },
  'src/app/ui/shell.ts': { n: 1, sel: ['.swatch'] },
};
const fcaNone = (sel: string) => FORCED.some((r) => r.sel === sel && r.decls.get('forced-color-adjust') === 'none');
const norm = (s: string) => s.replace(/\s*([>+~])\s*/g, '$1').replace(/\s+/g, ' ').trim();

describe('385차 강제 색 모드 — ㄷ) 색이 곧 뜻인 칸·덧그림', () => {
  it('동적 인라인 색 견본 자리가 표와 같고, 그 칸은 모두 forced-color-adjust: none', () => {
    const got: Record<string, number> = {};
    for (const [f, t] of SRC) {
      const n = [...t.matchAll(/background:\s?\$\{/g)].length + [...t.matchAll(/\.style\.background(?:Color)?\s*=\s*(?![\s'"`])/g)].length;
      if (n) got[f] = n;
    }
    expect(got, '새 인라인 색 자리 — 표에 더하고 그 칸을 강제 색 덩이에').toEqual(Object.fromEntries(Object.entries(SWATCH_SITES).map(([f, v]) => [f, v.n])));
    const miss = [...new Set(Object.values(SWATCH_SITES).flatMap((v) => v.sel))].filter((s) => !fcaNone(s));
    expect(miss, `forced-color-adjust: none이 없는 색 견본 ${miss.length}개`).toEqual([]);
  });

  it('투명 캔버스에 밝은 획을 그리고 바탕을 CSS(--canvas-model)에 맡기는 미리보기 캔버스는 강제 색이 바탕을 바꾸지 않게', () => {
    const all = [...SRC.values()].join('\n');
    expect([...all.matchAll(/h\('canvas', \{[^}]*background:var\(--canvas-model\)/g)].length).toBe(3);
    expect(all).toMatch(/\.mgr-prev\{[^}]*background:var\(--canvas-model\)/);
    expect(all).toMatch(/\.re-prev\{[^}]*background:var\(--canvas-model\)/);
    expect(fcaNone('canvas'), 'canvas').toBe(true);
  });

  it('진척 채움·손잡이(바탕으로만 그린 것)는 시스템 색 바탕', () => {
    const miss: string[] = [];
    for (const sel of ['.bar > div', '.te-handle', '.palette-resize::before']) {
      expect(BASE.some((r) => norm(r.sel) === norm(sel) && /var\(--(?:accent|text-faint)\)/.test(r.decls.get('background') ?? '')), sel).toBe(true);
      if (!FORCED.some((r) => norm(r.sel) === norm(sel) && /^(?:CanvasText|Highlight|ButtonText)\b/.test(r.decls.get('background') ?? ''))) miss.push(sel);
    }
    expect(miss, `시스템 색 바탕이 없는 채움·손잡이 ${miss.length}개`).toEqual([]);
  });
});

describe('385차 강제 색 모드 — ㄹ) 덩이 꼴', () => {
  it('styles.css 끝 한 덩이이고 시스템 색만 쓴다', () => {
    expect(CSS.split(FORCED_MEDIA).length - 1).toBe(1);
    const at = CSS.indexOf(FORCED_MEDIA);
    // 덩이 뒤에는 다른 규칙이 없다(끝 한 덩이)
    let depth = 0;
    let end = -1;
    for (let i = CSS.indexOf('{', at); i < CSS.length; i++) {
      if (CSS[i] === '{') depth++;
      else if (CSS[i] === '}' && --depth === 0) {
        end = i;
        break;
      }
    }
    expect(CSS.slice(end + 1).trim()).toBe('');
    expect(FORCED.length).toBeGreaterThan(10);
    const SYS = /^(?:\d+px solid )?(?:Canvas|CanvasText|Highlight|HighlightText|GrayText|ButtonFace|ButtonText|LinkText|Field|FieldText|none)(?:\s*!important)?$/;
    const bad = FORCED.flatMap((r) => [...r.decls].filter(([, v]) => !SYS.test(v)).map(([k, v]) => `${r.sel} | ${k}: ${v}`));
    expect(bad).toEqual([]);
  });
});
