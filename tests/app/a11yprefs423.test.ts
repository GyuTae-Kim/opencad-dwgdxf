/**
 * 423차: 보기 접근성 설정 견딤 감사 — iOS·macOS 「대비 증가」(prefers-contrast: more)·「투명도 줄이기」(prefers-reduced-transparency: reduce)·
 * 「스마트 반전」·「고전적 반전」(inverted-colors: inverted)·데이터 절약(Save-Data·prefers-reduced-data). 강제 색(forced-colors)은 385차(tests/ui/forcedcolors385)가 덮는다.
 *
 * 가) 대비 증가: 보통 설정에서 WCAG 1.4.11(글 아닌 것 3:1)에 못 미치는 켬·고름 표시(바탕 틴트만 — contrast359 「보고 둠」 K01·K02·K04·K05·K11·K12)와
 *     얇은 입력 칸 테두리(K06~K10), 브라우저 기본 색인 자리 글(::placeholder — 1.4.3 4.5:1)은 대비 증가 덩이에서 기준 위(어두운·밝은 두 테마).
 *     K03(표 현재 줄)은 첫 칸 「✓」 글이 뜻을 품어(contrast359 U32·U33) 둔다.
 * 나) 투명도 줄이기·대비 증가: 도면 위에 뜨는 반투명 판(명령행·도면 비교 막대·참조 편집 막대·글 편집기 상자·동적 입력 툴팁)의 글은
 *     도면의 가장 나쁜 색(흰·검은 획 — 휘도 끝 둘)이 비쳐도 4.5:1 위. 보통 설정에서 못 미치는 판(어두운 테마 명령행)은 두 덩이에서 불투명.
 * 다) 색 반전: 시스템 반전은 쪽 전체(도면 캔버스·도면층 색 견본·아이콘)를 함께 뒤집어 견본과 도면 색의 짝이 맞는다 — 앱 CSS가 한쪽만 다시
 *     뒤집지 않는다(filter invert·hue-rotate·inverted-colors 덩이 0), 아이콘은 currentColor(글과 함께 뒤집힘).
 * 라) 데이터 절약: 첫 화면은 편집기·조각을 앞질러 받지 않는다(index.html preload·prefetch 0, 서비스 워커는 편집기가 뜬 뒤 한가할 때).
 *     서비스 워커 미리 담기를 Save-Data에서 미룰지는 오프라인 견딤과 맞바꾸는 사용자 결정 거리(바꾸지 않음).
 * 바) 새 덩이는 토큰·안쪽 테두리 그림자·자리 글 색만(레이아웃·도면 0), 움직임 줄이기 덩이 뒤·인쇄 덩이 앞, 보통 설정 토큰은 그대로.
 *     스크립트가 이 질의를 읽는 자리 0 — 연 채 설정을 바꾸면 브라우저가 CSS 질의를 바로 다시 맞춘다(새 듣개 0).
 * 셈은 contrast359 꼴(sRGB 상대 휘도, 반투명은 밑 바탕에 섞은 뒤 — 가장 나쁜 쪽). 어긴 것은 목록 전체를 메시지로 낸다.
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
  sel: string;
  media: string;
  decls: Map<string, string>;
}

/** 맨 위 쉼표로만 선택자를 가른다(:is(…)·[…] 안 쉼표는 그대로) — contrast359와 같은 꼴 */
function splitSelectors(head: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of head) {
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function declsOf(body: string): Map<string, string> {
  const decls = new Map<string, string>();
  for (const d of body.split(';')) {
    const i = d.indexOf(':');
    if (i > 0) decls.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
  }
  return decls;
}

function parseCss(src: string): Rule[] {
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
        for (const sel of splitSelectors(head)) out.push({ sel, media, decls });
      }
      buf = '';
    } else buf += ch;
  }
  return out;
}

const CSS_FILE = 'src/styles.css';
const CSS = read(CSS_FILE);
const RULES = parseCss(CSS);
const TS_RULES = new Map<string, Rule[]>();
/** .ts 안 CSS(창마다 붙이는 style 글) — 머리·몸에 중괄호·역따옴표가 없는 꼴(contrast359와 같은 읽기) */
function tsRules(file: string): Rule[] {
  let r = TS_RULES.get(file);
  if (!r) {
    r = [];
    for (const m of read(file).matchAll(/([^{};`]+)\{([^{}`]*)\}/g)) {
      const decls = declsOf(m[2]!);
      for (const sel of splitSelectors(m[1]!.trim().replace(/\s+/g, ' '))) r.push({ sel, media: '', decls });
    }
    TS_RULES.set(file, r);
  }
  return r;
}

// ---------------------------------------------------------------------------
// 조건(보통·대비 증가·투명도 줄이기)마다 토큰·값 풀기
// ---------------------------------------------------------------------------

type Theme = 'dark' | 'light';
type Cond = 'normal' | 'more' | 'reduce';
const THEMES: Theme[] = ['dark', 'light'];
const NAME: Record<Theme | Cond, string> = { dark: '어두운', light: '밝은', normal: '보통', more: '대비 증가', reduce: '투명도 줄이기' };
const MORE = /\(prefers-contrast:\s*more\)/;
const REDUCE = /\(prefers-reduced-transparency:\s*reduce\)/;
/** 그 조건에서 맞는 덩이(덩이 밖 규칙은 늘) — 다른 매체 질의(폭·손가락·인쇄·강제 색)는 셈 밖 */
const inCond = (media: string, c: Cond) => media === '' || (c === 'more' && MORE.test(media) && !/print|forced/.test(media)) || (c === 'reduce' && REDUCE.test(media));
const LIGHT_ROOT = ":root[data-theme='light']";

function tokens(sel: string, c: Cond): Record<string, string> {
  const t: Record<string, string> = {};
  for (const r of RULES) if (r.sel === sel && inCond(r.media, c)) for (const [k, v] of r.decls) if (k.startsWith('--')) t[k] = v;
  return t;
}
/** 밝은 테마 :root[data-theme='light']는 :root보다 구체적이라 덩이 안 :root 값을 이긴다 — 덩이도 밝은 테마 줄을 따로 둬야 한다 */
const tok = (theme: Theme, c: Cond) => (theme === 'dark' ? tokens(':root', c) : { ...tokens(':root', c), ...tokens(LIGHT_ROOT, c) });

type Get = (theme: Theme, c: Cond) => string | undefined;
/** styles.css 값 — 밝은 테마는 덮는 규칙 먼저(더 구체적), 같은 선택자면 뒤 줄(덩이)이 이긴다 */
const S =
  (sel: string, prop: string): Get =>
  (theme, c) => {
    const sels = theme === 'light' ? [`${LIGHT_ROOT} ${sel}`, `[data-theme="light"] ${sel}`, sel] : [sel];
    for (const s of sels) {
      let v: string | undefined;
      for (const r of RULES) if (r.sel === s && inCond(r.media, c) && r.decls.has(prop)) v = r.decls.get(prop);
      if (v !== undefined) return v;
    }
    return undefined;
  };
/** .ts 창 CSS 값 */
const T =
  (file: string, sel: string, prop: string): Get =>
  () => {
    let v: string | undefined;
    for (const r of tsRules(file)) if (r.sel === sel && r.decls.has(prop)) v = r.decls.get(prop);
    return v;
  };
/** 소스 글에 그대로 있는 값(캔버스 그림 색 — 그 글이 없어지면 값 없음으로 실패) */
const L =
  (file: string, literal: string, value: string): Get =>
  () =>
    read(file).includes(literal) ? value : undefined;
/** 차례대로 처음 있는 값 */
const first =
  (...gets: Get[]): Get =>
  (theme, c) => {
    for (const g of gets) {
      const v = g(theme, c);
      if (v !== undefined) return v;
    }
    return undefined;
  };
const need = (g: Get, theme: Theme, c: Cond, what: string): string => {
  const v = g(theme, c);
  if (v === undefined) throw new Error(`값 없음: ${what}`);
  return v;
};

function subst(v: string, theme: Theme, c: Cond): string {
  const t = tok(theme, c);
  for (let i = 0; i < 10 && v.includes('var('); i++) {
    v = v.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g, (_, n: string, fb?: string) => {
      const x = t[n] ?? fb?.trim();
      if (x === undefined) throw new Error(`토큰 없음: ${n}`);
      return x;
    });
  }
  return v;
}

type C = [number, number, number, number];
function parseColor(s: string): C {
  const v = s.trim().toLowerCase();
  if (v === 'transparent') return [0, 0, 0, 0];
  let m = /^#([0-9a-f]{3,8})$/.exec(v);
  if (m) {
    let hx = m[1]!;
    if (hx.length <= 4) hx = [...hx].map((x) => x + x).join('');
    const n = (i: number) => Number.parseInt(hx.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), hx.length === 8 ? n(6) / 255 : 1];
  }
  m = /^rgba?\(([^)]*)\)$/.exec(v);
  if (m) {
    const p = m[1]!.split(/[\s,/]+/).filter(Boolean).map(Number.parseFloat);
    return [p[0]!, p[1]!, p[2]!, p[3] ?? 1];
  }
  throw new Error(`색 아님: ${s}`);
}
function colorsIn(v: string, theme: Theme, c: Cond): C[] {
  const found = subst(v, theme, c).match(/#[0-9a-fA-F]{3,8}(?![0-9a-fA-F])|rgba?\([^)]*\)|transparent/g);
  if (!found?.length) throw new Error(`색 없음: ${v}`);
  return found.map(parseColor);
}
const over = (t: C, b: C): C => [t[0] * t[3] + b[0] * (1 - t[3]), t[1] * t[3] + b[1] * (1 - t[3]), t[2] * t[3] + b[2] * (1 - t[3]), 1];
const lin = (x: number) => {
  const s = x / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const lum = (x: C) => 0.2126 * lin(x[0]) + 0.7152 * lin(x[1]) + 0.0722 * lin(x[2]);
const ratio = (a: C, b: C) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const BODY_BG = S('body', 'background');
/** 바탕 겹(위 → 아래)을 끝 바탕들 위에 섞은 후보(그라데이션·도면 색 여럿이면 여럿) */
function stack(layers: Get[], base: C[] | null, theme: Theme, c: Cond): C[] {
  let cands: C[] = base ?? colorsIn(need(BODY_BG, theme, c, 'body background'), theme, c);
  for (const g of [...layers].reverse()) {
    const layer = colorsIn(need(g, theme, c, 'bg layer'), theme, c);
    cands = layer.flatMap((l) => cands.map((b) => over(l, b)));
  }
  return cands;
}
const worst = (fg: C, bgs: C[]) => Math.min(...bgs.map((b) => ratio(over(fg, b), b)));

// ---------------------------------------------------------------------------
// 가) 대비 증가 — 켬·고름 표시·입력 칸 테두리·자리 글
// ---------------------------------------------------------------------------

const CMP = 'src/app/compare-ui.ts';
const LF = 'src/app/layerfilter-ui.ts';
const RE = 'src/app/refedit-ui.ts';
const TE = 'src/app/textedit/style.ts';
const RIB = [S('.ribbon', 'background')];
const PAL = [S('.palette', 'background')];
const DLG = [S('.dialog', 'background')];
const FTABS = [S('.filetabs', 'background')];
const PHEAD = [S('.palette-head', 'background')];
const CANVAS = [S('.workspace', 'background')];
const CMPBAR = [first(S('.cmp-bar', 'background'), T(CMP, '.cmp-bar', 'background'))];

interface Mark {
  id: string;
  at: string;
  /** 켬·고름 바탕(이웃 위에 얹힘) */
  state: Get;
  /** 이웃 바탕 겹 */
  near: Get[];
  /** 안쪽 테두리 그림자(box-shadow) — 있으면 그 색이 고름 바탕·이웃 모두와 3:1 */
  ring: Get;
}
const ring = (sel: string) => S(sel, 'box-shadow');
/** 바탕 틴트만으로 보이던 켬·고름(contrast359 K 번호) */
const MARKS: Mark[] = [
  { id: 'K01', at: '리본 작은 켬 단추', state: S('.rbtn-sm.on', 'background'), near: RIB, ring: ring('.rbtn-sm.on') },
  { id: 'K01b', at: '리본 큰 켬 단추', state: S('.rbtn-lg.on', 'background'), near: RIB, ring: ring('.rbtn-lg.on') },
  { id: 'K02', at: '표 고른 줄', state: S('table.grid tr.selected td', 'background'), near: PAL, ring: ring('table.grid tr.selected td') },
  { id: 'K04', at: '파일 탭 고름', state: S('.filetab.active', 'background'), near: FTABS, ring: ring('.filetab.active') },
  { id: 'K05', at: '팔레트 탭 고름', state: S('.palette-tab.active', 'background'), near: PHEAD, ring: ring('.palette-tab.active') },
  { id: 'K11', at: '도면 비교 막대 켬 단추', state: T(CMP, '.cmp-bar button.on', 'background'), near: [...CMPBAR, ...CANVAS], ring: ring('.cmp-bar button.on') },
  { id: 'K12', at: '도면층 필터 막대 켬 아이콘', state: T(LF, '.lf-bar-ic.on', 'background'), near: DLG, ring: ring('.lf-bar-ic.on') },
];

function markRatio(m: Mark, theme: Theme, c: Cond): { tint: number; ring: number } {
  const near = stack(m.near, null, theme, c);
  const stateCol = colorsIn(need(m.state, theme, c, `${m.id} 바탕`), theme, c)[0]!;
  const states = near.map((b) => over(stateCol, b));
  const tint = Math.min(...near.map((b, i) => ratio(states[i]!, b)));
  const rv = m.ring(theme, c);
  if (rv === undefined || /^none$/i.test(rv)) return { tint, ring: 0 };
  const rc = colorsIn(rv, theme, c);
  // 그림자 여럿(위·아래 줄)이면 가장 나쁜 색, 고름 바탕과 이웃 바탕 모두에 대해
  let r = Infinity;
  for (const x of rc) for (const b of [...states, ...near]) r = Math.min(r, ratio(over(x, b), b));
  return { tint, ring: r };
}

interface Edge {
  id: string;
  at: string;
  border: Get;
  /** 칸 바탕 */
  inner: Get;
  near: Get[];
}
/** 입력 칸 테두리(contrast359 K06~K10 — 모두 var(--border-soft)) — 칸 안·밖 바탕 모두와 3:1 */
const EDGES: Edge[] = [
  { id: 'K06', at: '대화 상자 값 칸', border: S('.form .form-row input', 'border'), inner: S('.form .form-row input', 'background'), near: DLG },
  { id: 'K07', at: '팔레트 찾기 칸', border: S('.search', 'border'), inner: S('.search', 'background'), near: PAL },
  { id: 'K08', at: '리본 도면층 고르기', border: S('.layer-combo', 'border'), inner: S('.layer-combo', 'background'), near: RIB },
  { id: 'K09', at: '리본 특성 고르기', border: S('.rprop select', 'border'), inner: S('.rprop select', 'background'), near: RIB },
  { id: 'K10', at: '색 고르기 값 칸', border: S(".colorpick input[type='text']", 'border'), inner: S(".colorpick input[type='text']", 'background'), near: DLG },
];
function edgeRatio(e: Edge, theme: Theme, c: Cond): number {
  const near = stack(e.near, null, theme, c);
  const inner = stack([e.inner], near, theme, c);
  const b = colorsIn(need(e.border, theme, c, `${e.id} 테두리`), theme, c)[0]!;
  return Math.min(worst(b, near), worst(b, inner));
}

/** Chromium 기본 자리 글 색(darkGray) — 앱이 정하지 않으면 이 색(Firefox는 글 색 × 투명도 .54) */
const UA_PLACEHOLDER = '#a9a9a9';
/** 자리 글이 드는 칸 바탕(입력 칸 --bg-input·팔레트 안 칸 --bg-panel) */
const FIELD_BG = [S('.search', 'background'), S('.palette', 'background')];

// ---------------------------------------------------------------------------
// 나) 도면 위 반투명 판
// ---------------------------------------------------------------------------

/** 도면의 휘도 끝(흰·검은 획 — 휘도는 성분마다 늘기만 해 섞은 바탕의 가장 나쁜 쪽은 이 둘에서 난다) */
const DRAWING: C[] = [
  [255, 255, 255, 1],
  [0, 0, 0, 1],
];
interface Over {
  id: string;
  at: string;
  fg: Get;
  /** 판 겹(위 → 아래) — 맨 밑은 도면 */
  panel: Get[];
}
const CMD = [S('.cmdline', 'background')];
const REBAR = [T(RE, '.re-bar', 'background')];
const TEBOX = [T(TE, '.te-box', 'background')];
const VIEW = 'src/app/view.ts';
const OVERS: Over[] = [
  { id: 'N01', at: '명령행 기록', fg: S('.cmd-history', 'color'), panel: CMD },
  { id: 'N02', at: '명령행 기록 오류', fg: S('.cmd-history .err', 'color'), panel: CMD },
  { id: 'N03', at: '명령행 기록 결과', fg: S('.cmd-history .res', 'color'), panel: CMD },
  { id: 'N04', at: '명령행 물음', fg: S('.cmd-prompt', 'color'), panel: CMD },
  { id: 'N05', at: '명령행 물음 옵션 낱말', fg: S('.cmd-prompt .kw', 'color'), panel: CMD },
  { id: 'N06', at: '명령행 입력', fg: S('.cmd-input', 'color'), panel: CMD },
  { id: 'N07', at: '도면 비교 막대 글', fg: T(CMP, '.cmp-bar', 'color'), panel: CMPBAR },
  { id: 'N08', at: '도면 비교 막대 수', fg: T(CMP, '.cmp-bar .count', 'color'), panel: CMPBAR },
  { id: 'N09', at: '도면 비교 막대 꼬리표', fg: T(CMP, '.cmp-bar .chip', 'color'), panel: CMPBAR },
  { id: 'N10', at: '도면 비교 막대 진행 글', fg: T(CMP, '.cmp-bar .busy', 'color'), panel: CMPBAR },
  { id: 'N11', at: '참조 편집 막대 글', fg: T(RE, '.re-bar', 'color'), panel: REBAR },
  { id: 'N12', at: '참조 편집 막대 이름', fg: T(RE, '.re-bar .t', 'color'), panel: REBAR },
  { id: 'N13', at: '참조 편집 막대 저장 단추', fg: T(RE, '.re-bar button.save', 'color'), panel: REBAR },
  { id: 'N14', at: '글 편집기 상자', fg: T(TE, '.te-box', 'color'), panel: TEBOX },
  { id: 'N15', at: '글 편집기 필드 자리', fg: T(TE, '.te-box', 'color'), panel: [T(TE, '.te-box .te-field', 'background'), ...TEBOX] },
  // 동적 입력 툴팁(view.ts — 캔버스 2D에 그림, 스크립트 색)
  { id: 'N16', at: '동적 입력 물음 툴팁', fg: L(VIEW, "g.fillStyle = '#e8ebf0'", '#e8ebf0'), panel: [L(VIEW, "g.fillStyle = 'rgba(37,44,54,0.95)'", 'rgba(37,44,54,0.95)')] },
  { id: 'N17', at: '동적 입력 지금 칸', fg: L(VIEW, "'#ffffff' : '#c9d1dc'", '#ffffff'), panel: [L(VIEW, "'rgba(20,24,30,0.96)' : 'rgba(37,44,54,0.92)'", 'rgba(20,24,30,0.96)')] },
  { id: 'N18', at: '동적 입력 다른 칸', fg: L(VIEW, "'#ffffff' : '#c9d1dc'", '#c9d1dc'), panel: [L(VIEW, "'rgba(20,24,30,0.96)' : 'rgba(37,44,54,0.92)'", 'rgba(37,44,54,0.92)')] },
];
function overRatio(o: Over, theme: Theme, c: Cond): number {
  const fg = colorsIn(need(o.fg, theme, c, `${o.id} 글`), theme, c)[0]!;
  return worst(fg, stack(o.panel, DRAWING, theme, c));
}

// ---------------------------------------------------------------------------
// 시험
// ---------------------------------------------------------------------------

const fmt = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : String(n));

describe('423차 보기 접근성 설정 — 가) 대비 증가(prefers-contrast: more)', () => {
  it('켬·고름을 바탕 틴트만으로 보이던 칸은 대비 증가 덩이에서 표시(틴트 또는 안쪽 테두리)가 이웃과 3:1 위 — 두 테마', () => {
    const fails: string[] = [];
    for (const theme of THEMES)
      for (const m of MARKS) {
        const n = markRatio(m, theme, 'normal');
        const x = markRatio(m, theme, 'more');
        const best = Math.max(x.tint, x.ring);
        if (best < 3) fails.push(`${m.id} ${m.at}(${NAME[theme]}): 보통 틴트 ${fmt(n.tint)} → 대비 증가 틴트 ${fmt(x.tint)}·안쪽 테두리 ${x.ring ? fmt(x.ring) : '없음'} < 3`);
      }
    expect(fails).toEqual([]);
  });

  it('입력 칸 테두리(얇은 --border-soft)는 대비 증가 덩이에서 칸 안·밖 바탕 모두와 3:1 위 — 두 테마', () => {
    const fails: string[] = [];
    for (const theme of THEMES)
      for (const e of EDGES) {
        const n = edgeRatio(e, theme, 'normal');
        const x = edgeRatio(e, theme, 'more');
        if (x < 3) fails.push(`${e.id} ${e.at}(${NAME[theme]}): 보통 ${fmt(n)} → 대비 증가 ${fmt(x)} < 3`);
      }
    expect(fails).toEqual([]);
  });

  it('자리 글(::placeholder)은 대비 증가 덩이에서 앱 색·투명도 1로 입력 칸·팔레트 바탕 위 4.5:1 위(보통은 브라우저 기본 색 그대로)', () => {
    const fails: string[] = [];
    const ph = (prop: string): Get => (_theme, c) => {
      let v: string | undefined;
      for (const r of RULES) if (/::placeholder$/.test(r.sel) && r.media !== '' && inCond(r.media, c) && r.decls.has(prop)) v = r.decls.get(prop);
      return v ?? (prop === 'color' && c === 'normal' ? UA_PLACEHOLDER : undefined);
    };
    for (const theme of THEMES) {
      const bgs = FIELD_BG.flatMap((g) => stack([g], null, theme, 'more'));
      const col = ph('color')(theme, 'more');
      if (col === undefined) {
        const n = worst(parseColor(UA_PLACEHOLDER), FIELD_BG.flatMap((g) => stack([g], null, theme, 'normal')));
        fails.push(`자리 글(${NAME[theme]}): 대비 증가 덩이에 ::placeholder 색 없음 — 브라우저 기본 ${UA_PLACEHOLDER} ${fmt(n)}`);
        continue;
      }
      const r = worst(colorsIn(col, theme, 'more')[0]!, bgs);
      if (r < 4.5) fails.push(`자리 글(${NAME[theme]}): ${col} ${fmt(r)} < 4.5`);
      if (ph('opacity')(theme, 'more') !== '1') fails.push(`자리 글(${NAME[theme]}): 투명도 ${ph('opacity')(theme, 'more') ?? '없음'} — Firefox 기본 .54를 1로`);
    }
    expect(fails).toEqual([]);
  });
});

describe('423차 보기 접근성 설정 — 나) 도면 위 반투명 판(투명도 줄이기·대비 증가)', () => {
  it('도면의 흰·검은 획이 비쳐도 판 글은 4.5:1 위 — 투명도 줄이기·대비 증가, 두 테마', () => {
    const fails: string[] = [];
    for (const c of ['reduce', 'more'] as const)
      for (const theme of THEMES)
        for (const o of OVERS) {
          const x = overRatio(o, theme, c);
          if (x < 4.5) fails.push(`${o.id} ${o.at}(${NAME[theme]}·${NAME[c]}): 보통 ${fmt(overRatio(o, theme, 'normal'))} → ${fmt(x)} < 4.5`);
        }
    expect(fails).toEqual([]);
  });

  it('보통 설정에서 기준 밑인 판(도면이 비침)은 두 덩이에서 불투명 — 그 밖의 판은 보통에서도 기준 위', () => {
    const fails: string[] = [];
    for (const theme of THEMES)
      for (const o of OVERS) {
        if (overRatio(o, theme, 'normal') >= 4.5) continue;
        for (const c of ['reduce', 'more'] as const) {
          const top = colorsIn(need(o.panel[0]!, theme, c, `${o.id} 판`), theme, c);
          if (top.some((x) => x[3] < 1)) fails.push(`${o.id} ${o.at}(${NAME[theme]}·${NAME[c]}): 판 바탕이 아직 반투명`);
        }
      }
    expect(fails).toEqual([]);
  });
});

describe('423차 보기 접근성 설정 — 다) 색 반전·라) 데이터 절약', () => {
  it('앱 CSS가 도면 캔버스·색 견본 한쪽만 다시 뒤집지 않는다(시스템 반전이 함께 뒤집어 짝이 맞음) — 아이콘은 currentColor', () => {
    const fails: string[] = [];
    const files: [string, string][] = [[CSS_FILE, CSS], ...walk('src').map((f): [string, string] => [f, read(f)])];
    for (const [f, t] of files) {
      if (/inverted-colors/.test(t)) fails.push(`${f}: inverted-colors 덩이(견본·캔버스 짝을 함께 다루는지 다시 판정)`);
      for (const m of t.matchAll(/filter\s*:\s*([^;}'"`]*)/g)) if (/invert|hue-rotate/.test(m[1]!)) fails.push(`${f}: filter ${m[1]!.trim()}`);
    }
    const icons = read('src/app/ui/icons.ts');
    if (!/stroke="currentColor"/.test(icons)) fails.push('icons.ts: 선이 currentColor가 아님');
    for (const m of icons.matchAll(/(?:fill|stroke)="(#[0-9a-fA-F]+|rgb[^"]*)"/g)) fails.push(`icons.ts: 박은 색 ${m[1]}`);
    expect(fails).toEqual([]);
  });

  it('첫 화면은 편집기·조각을 앞질러 받지 않는다 — index.html preload·prefetch 0, 서비스 워커는 편집기가 뜬 뒤 한가할 때', () => {
    const fails: string[] = [];
    const html = read('index.html');
    for (const m of html.matchAll(/<link[^>]*rel="(prefetch|preload|modulepreload|preconnect|dns-prefetch)"[^>]*>/g)) fails.push(`index.html: ${m[0]}`);
    if (!/whenIdle\(\(\) => \{\s*const sw = navigator\.serviceWorker;/.test(read('src/app/pwa-app.ts'))) fails.push('pwa-app.ts: 서비스 워커 등록이 한가할 때(whenIdle)가 아님');
    expect(fails).toEqual([]);
  });
});

describe('423차 보기 접근성 설정 — 바) 덩이 꼴·보통 설정 그대로', () => {
  it('대비 증가·투명도 줄이기 덩이는 토큰·안쪽 테두리 그림자·자리 글 색만, 움직임 줄이기 뒤·인쇄 앞', () => {
    const fails: string[] = [];
    const blocks = RULES.filter((r) => MORE.test(r.media) || REDUCE.test(r.media));
    if (!blocks.some((r) => MORE.test(r.media))) fails.push('대비 증가 덩이 없음');
    if (!blocks.some((r) => REDUCE.test(r.media))) fails.push('투명도 줄이기 덩이 없음');
    const TOKENS = new Set(['--border-soft', '--cmd-bg']);
    for (const r of blocks)
      for (const k of r.decls.keys()) {
        const ok = k.startsWith('--') ? TOKENS.has(k) && (r.sel === ':root' || r.sel === LIGHT_ROOT) : k === 'box-shadow' || (/::placeholder$/.test(r.sel) && (k === 'color' || k === 'opacity'));
        if (!ok) fails.push(`${r.media} ${r.sel} | ${k} — 토큰(--border-soft·--cmd-bg)·box-shadow·자리 글 색 밖(레이아웃·도면을 바꾸면 안 됨)`);
      }
    const motion = CSS.indexOf('@media (prefers-reduced-motion: reduce)');
    const print = CSS.indexOf('@media print');
    for (const q of ['@media (prefers-contrast: more)', '(prefers-reduced-transparency: reduce)']) {
      const at = CSS.indexOf(q);
      if (at < 0 || !(at > motion && at < print)) fails.push(`${q} 자리 ${at} — 움직임 줄이기(${motion}) 뒤·인쇄(${print}) 앞이어야`);
    }
    expect(fails).toEqual([]);
  });

  it('보통 설정 토큰은 그대로(명령행 반투명·옅은 테두리), 스크립트가 이 질의·데이터 절약을 읽는 자리 0(새 듣개 0)', () => {
    expect([tok('dark', 'normal')['--cmd-bg'], tok('light', 'normal')['--cmd-bg']]).toEqual(['rgba(33, 39, 47, 0.92)', 'rgba(250, 251, 252, 0.95)']);
    expect([tok('dark', 'normal')['--border-soft'], tok('light', 'normal')['--border-soft']]).toEqual(['#46505d', '#d3d8e0']);
    const hits: string[] = [];
    for (const f of walk('src')) {
      const t = read(f);
      for (const w of ['prefers-contrast', 'prefers-reduced-transparency', 'inverted-colors', 'prefers-reduced-data', 'saveData']) if (t.includes(w)) hits.push(`${f}: ${w}`);
    }
    expect(hits).toEqual([]);
  });
});
