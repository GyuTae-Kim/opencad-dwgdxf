/**
 * 437차: 초점 표시·UI 경계 대비 감사 — WCAG 1.4.11(글 아닌 것 3:1) + 2.4.13 AAA(초점 고리 크기 — 판단 거리).
 *
 * 저시력·색약 사용자는 흐린 초점 고리·흐린 칸 테두리·색으로만 갈리는 켬 표시를 보지 못한다. 소스 CSS(styles.css + 창마다 붙이는 .ts CSS)와
 * 도면 덧그림 색(view.ts)을 읽어 두 테마(어두운·밝은) × 보통·대비 높이기(prefers-contrast: more)에서 정적으로 셈한다(브라우저를 띄우지 않음 —
 * 셈은 contrast359 꼴: sRGB 상대 휘도, 반투명·opacity는 밑 바탕에 섞은 뒤, 바탕 후보가 여럿이면 가장 나쁜 쪽).
 * 가) 초점 고리(:focus-visible outline·초점 테두리 색)는 닿는 두 색(둘레 바탕·칸 바탕) 가운데 한쪽과 3:1 위 — 359 U10(메뉴 안쪽 고리 → 바깥 이웃)·
 *     U17(명령행 → 안쪽 이웃) 판정 꼴. 도면 위 판은 도면 바탕 넷(모형 어두움·흰·검정·배치 용지 밖 회색)마다, 칸 opacity는 고리에도 곱한다.
 * 나) 켬·고름 표시의 색(아이콘·띠·테두리·윤곽)과 그림 단추 아이콘은 둘레 바탕과 3:1 위. 바탕 틴트만인 켬·고름과 보통 화면의 흐린 입력 칸 테두리는
 *     결정 거리 ①(contrast359 K·a11yprefs423)이라 셈 밖.
 * 다) 도면 위 스냅 표지·그립 색(view.ts)은 도면 바탕(모형 어두움·흰·검정) 위 3:1 — 그립은 칸·테두리 가운데 나은 쪽. 올림 그립은 올림 표시라 셈 밖.
 * 라) 초점 고리 크기: 전역 고리 2px, 1px 테두리·윤곽으로 그린 초점 칸은 표(2.4.13 AAA 판단 거리) 그대로.
 * 마) 강제 색: 시스템 색이라 수 셈 밖 — 1px 테두리 초점 칸은 강제 색 덩이에 2px Highlight 윤곽이 있다(385차 꼴).
 * UICONTRAST437_REPORT=<저장소 안 파일 경로>면 셈 표를 그 파일에 덧붙인다(진행 기록용 — CI는 쓰지 않음). 어긴 것은 목록 전체를 메시지로 낸다.
 */
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const REPORT = process.env.UICONTRAST437_REPORT;
const say = (s: string) => {
  if (REPORT) appendFileSync(join(ROOT, REPORT), `${s}\n`);
};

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

/** .ts 안 CSS(창마다 붙이는 style 글) — 머리·몸에 중괄호·역따옴표가 없는 꼴 */
function tsRules(text: string): Rule[] {
  const out: Rule[] = [];
  for (const m of text.matchAll(/([^{};`]+)\{([^{}`]*)\}/g)) {
    const decls = declsOf(m[2]!);
    for (const sel of splitSelectors(m[1]!.trim().replace(/\s+/g, ' '))) out.push({ sel, media: '', decls });
  }
  return out;
}

const RULES = parseCss(read('src/styles.css'));
const RE = 'src/app/refedit-ui.ts';
const CMP = 'src/app/compare-ui.ts';
const TE = 'src/app/textedit/style.ts';
const TS: Record<string, Rule[]> = Object.fromEntries([RE, CMP, TE].map((f) => [f, tsRules(read(f))]));
const VIEW = read('src/app/view.ts');

type Theme = 'dark' | 'light';
type Cond = 'normal' | 'more';
const THEMES: Theme[] = ['dark', 'light'];
const CONDS: Cond[] = ['normal', 'more'];
const NAME: Record<Theme | Cond, string> = { dark: '어두운', light: '밝은', normal: '보통', more: '대비 높이기' };
const LIGHT_ROOT = ":root[data-theme='light']";
const MORE = /\(prefers-contrast:\s*more\)/;
/** 그 조건에서 맞는 덩이(덩이 밖 규칙은 늘) — 폭·손가락·인쇄·강제 색 질의는 셈 밖 */
const inCond = (media: string, c: Cond) => media === '' || (c === 'more' && MORE.test(media) && !/print|forced/.test(media));

function tokens(sel: string, c: Cond): Record<string, string> {
  const t: Record<string, string> = {};
  for (const r of RULES) if (r.sel === sel && inCond(r.media, c)) for (const [k, v] of r.decls) if (k.startsWith('--')) t[k] = v;
  return t;
}
const tok = (t: Theme, c: Cond) => (t === 'dark' ? tokens(':root', c) : { ...tokens(':root', c), ...tokens(LIGHT_ROOT, c) });

/** 값 하나: 'sel|prop'(styles.css — 밝은 테마는 덮는 규칙 먼저, 같은 선택자면 뒤 줄) · 'ts:<파일>|sel|prop' · '=값' */
type Ref = string;
/** 바탕 겹 하나(사슬이면 앞이 덮는 규칙) */
type Layer = Ref | Ref[];
const ts = (file: string, sel: string, prop: string): Ref => `ts:${file}|${sel}|${prop}`;

function raw(ref: Ref, t: Theme, c: Cond): string | undefined {
  // 'light:<값 하나>' — 밝은 테마에서만 읽는다(.ts 창 CSS의 밝은 테마 규칙)
  if (ref.startsWith('light:')) return t === 'light' ? raw(ref.slice(6), t, c) : undefined;
  if (ref.startsWith('=')) return ref.slice(1);
  const parts = ref.split('|');
  if (ref.startsWith('ts:')) {
    let v: string | undefined;
    for (const r of TS[parts[0]!.slice(3)]!) if (r.sel === parts[1] && r.decls.has(parts[2]!)) v = r.decls.get(parts[2]!);
    return v;
  }
  const [sel, prop] = [parts[0]!, parts[1]!];
  const sels = t === 'light' ? [`${LIGHT_ROOT} ${sel}`, `[data-theme="light"] ${sel}`, sel] : [sel];
  for (const s of sels) {
    let v: string | undefined;
    for (const r of RULES) if (r.sel === s && inCond(r.media, c) && r.decls.has(prop)) v = r.decls.get(prop);
    if (v !== undefined) return v;
  }
  return undefined;
}

function first(refs: Layer, t: Theme, c: Cond): { ref: Ref; value: string } {
  for (const ref of Array.isArray(refs) ? refs : [refs]) {
    const value = raw(ref, t, c);
    if (value !== undefined) return { ref, value };
  }
  throw new Error(`선택자·속성 없음: ${String(refs)}`);
}

function subst(v: string, t: Theme, c: Cond): string {
  const k = tok(t, c);
  for (let i = 0; i < 10 && v.includes('var('); i++) {
    v = v.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g, (_, n: string, fb?: string) => {
      const x = k[n] ?? fb?.trim();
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
function colorsIn(v: string, t: Theme, c: Cond): C[] {
  const found = subst(v, t, c).match(/#[0-9a-fA-F]{3,8}(?![0-9a-fA-F])|rgba?\([^)]*\)|transparent/g);
  if (!found?.length) throw new Error(`색 없음: ${v}`);
  return found.map(parseColor);
}
const over = (f: C, b: C): C => [f[0] * f[3] + b[0] * (1 - f[3]), f[1] * f[3] + b[1] * (1 - f[3]), f[2] * f[3] + b[2] * (1 - f[3]), 1];
const lin = (x: number) => {
  const s = x / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const lum = (x: C) => 0.2126 * lin(x[0]) + 0.7152 * lin(x[1]) + 0.0722 * lin(x[2]);
const ratio = (a: C, b: C) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** 색 하나를 바탕 후보 모두 위에 섞어 가장 나쁜 대비 */
const worst = (f: C, bgs: C[]) => Math.min(...bgs.map((b) => ratio(over(f, b), b)));

/** 바탕 겹(위 → 아래)을 끝 바탕(없으면 body 바탕) 위에 섞은 후보 */
function stack(layers: Layer[], base: C[] | null, t: Theme, c: Cond): C[] {
  let cands: C[] = base ?? colorsIn(first('body|background', t, c).value, t, c);
  for (const layer of [...layers].reverse()) {
    const ls = colorsIn(first(layer, t, c).value, t, c);
    cands = ls.flatMap((l) => cands.map((b) => over(l, b)));
  }
  return cands;
}

const src1 = (re: RegExp, what: string): string => {
  const m = re.exec(VIEW);
  if (!m) throw new Error(`view.ts 값 없음: ${what}`);
  return m[1]!;
};
/** 도면 바탕: 모형 기본(어두움)·흰(모형 흰 바탕 단추·배치 용지)·검정(OPTIONS 배경색)·배치 용지 밖 회색 */
const DRAW: [string, C][] = [
  ['모형 어두움', parseColor(`#${src1(/const DARK_BG = 0x([0-9a-f]{6})/, 'DARK_BG')}`)],
  ['흰', [255, 255, 255, 1]],
  ['검정', [0, 0, 0, 1]],
  ['배치 회색', parseColor(`#${src1(/const LAYOUT_BG = 0x([0-9a-f]{6})/, 'LAYOUT_BG')}`)],
];

const fmt = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : String(n));

// ---------------------------------------------------------------------------
// 바탕 겹
// ---------------------------------------------------------------------------
const TITLE = ['.titlebar|background'];
const TABS = ['.ribbon-tabs|background'];
const RIB = ['.ribbon|background'];
const FTABS = ['.filetabs|background'];
const PAL = ['.palette|background'];
const PHEAD = ['.palette-head|background'];
const STAT = ['.statusbar|background'];
const LTABS = ['.layouttabs|background'];
const DLG = ['.dialog|background'];
const MENU = ['.menu|background'];
const START = ['.start|background'];
const CARD = ['.card|background', ...START];
const TOAST = ['.toast|background'];
const MV = ['.mview-card|background'];
const VB = ['#app.view-mode > .viewbar|background'];
const BODY: Layer[] = [];
const TAB = ['.filetab|background', ...FTABS];
const TAB_ON = ['.filetab.active|background', ...FTABS];
const REBAR: Layer[] = [ts(RE, '.re-bar', 'background')];
const CMPBAR: Layer[] = [['.cmp-bar|background', ts(CMP, '.cmp-bar', 'background')]];
const TEBAR: Layer[] = [ts(TE, '.te-bar', 'background')];
const TEBOX: Layer[] = [ts(TE, '.te-box', 'background')];
const CMD: Layer[] = ['.cmdline|background'];

/** 전역 키보드 초점 고리(2px 강조색, 칸 밖 1px) */
const FOCUS = ":where(button, a[href], summary, select, [tabindex]:not([tabindex='-1']), [role='tab'], [role='menuitem']):focus-visible|outline";
/** 밝은 테마에서도 어두운 판(고른 도면 탭 — 도면 영역 색)에 붙은 칸의 고리 — 437차 */
const DARK_PANEL = '.filetab.active :focus-visible|outline';
/** 같음 — 참조 편집 막대(그 창 CSS — 밝은 테마 규칙) */
const DARK_REBAR = `light:${ts('src/app/refedit-ui.ts', ':root[data-theme=light] .re-bar :focus-visible', 'outline')}`;
const XOP = ['.filetab .x:focus-visible|opacity', '.filetab .x|opacity'];

// ---------------------------------------------------------------------------
// 가) 초점 고리
// ---------------------------------------------------------------------------
interface Ring {
  id: string;
  at: string;
  /** outline 또는 초점 테두리 색 사슬 */
  ring: Ref[];
  /** 고리가 currentColor면 칸 글 색 사슬 */
  cur?: Ref[];
  /** 칸 글 색이 inherit이면 이을 색 */
  inh?: Ref[];
  /** 칸 opacity(고리에도 곱한다) */
  op?: Ref[];
  /** 둘레 바탕 겹 */
  outer: Layer[];
  /** 칸 바탕 겹(고리가 칸 가장자리 안이면) — 없으면 둘레와 같음(칸 밖 고리) */
  inner?: Layer[];
  /** 겹 끝이 도면(도면 바탕 넷마다) */
  draw?: boolean;
  /** 1px 테두리·윤곽(2.4.13 AAA 크기 판단 거리) */
  thin?: boolean;
}
const R = (id: string, at: string, outer: Layer[], more: Partial<Ring> = {}): Ring => ({ id, at, ring: [FOCUS], outer, ...more });
const RINGS: Ring[] = [
  R('F01', '제목 막대 단추(응용프로그램 A·빠른 막대·눈·연필·테마)', TITLE),
  R('F02', '리본 탭', TABS),
  R('F03', '리본 단추·고르기 칸', RIB),
  R('F04', '팔레트 안 단추·도면층 켬/끔·잠금', PAL),
  R('F05', '팔레트 머리 탭', PHEAD),
  R('F06', '상태 막대 켬 단추(스냅·직교·객체 스냅 등)', STAT),
  R('F07', '배치 탭', LTABS),
  R('F08', '대화 상자 단추', DLG),
  R('F09', '메뉴 항목(안쪽 고리 — 초점 바탕 올림 색)', MENU, { inner: ['.menu button:focus-visible|background', ...MENU] }),
  R('F10', '시작 화면 단추·놓기 칸', START),
  R('F11', '시작 화면 카드(최근 문서)', CARD),
  R('F12', '알림 동작·닫기', TOAST),
  R('F13', '휴대폰 측정 띠 칩', MV),
  R('F14', '휴대폰 보기 막대', VB),
  R('F15', '첫 소개 쪽 링크·단추', BODY),
  R('F16', '포트폴리오 링크', TITLE, { ring: ['.portfolio-link:focus-visible|outline'] }),
  R('F17', '시작 화면 안내 펼침(summary)', START, { ring: ['.viewer-guide summary:focus-visible|outline'] }),
  R('F18', '도면 탭 열기 — 고르지 않은 탭(안쪽 고리)', TAB),
  R('F19', '도면 탭 열기 — 고른 탭(안쪽 고리, 도면 영역 색)', TAB_ON, { ring: [DARK_PANEL, FOCUS], cur: ['.filetab-open|color'], inh: ['.filetab.active|color'] }),
  R('F20', '도면 탭 닫기 ✕ — 고르지 않은 탭(칸 opacity)', TAB, { op: XOP }),
  R('F21', '도면 탭 닫기 ✕ — 고른 탭(칸 opacity)', TAB_ON, { ring: [DARK_PANEL, FOCUS], cur: ['.filetab.active .x|color', '.icon-btn|color'], inh: ['.filetab.active|color'], op: XOP }),
  R('F22', '참조 편집 막대 단추(도면 위)', REBAR, { ring: [DARK_REBAR, FOCUS], cur: [ts(RE, '.re-bar button', 'color')], inh: [ts(RE, '.re-bar', 'color')], draw: true }),
  R('F23', '참조 편집 막대 저장 단추(도면 위)', REBAR, { ring: [DARK_REBAR, FOCUS], cur: [ts(RE, '.re-bar button.save', 'color')], draw: true }),
  R('F24', '도면 비교 막대 단추(도면 위)', CMPBAR, { draw: true }),
  R('F25', '글 편집기 막대 단추', TEBAR),
  R('F26', '글 편집기 상자(도면 위 — 1px 윤곽)', [], { ring: [ts(TE, '.te-box:focus', 'outline')], inner: TEBOX, draw: true, thin: true }),
  R('F27', '명령행 초점 테두리(도면 위 — 1px)', [], { ring: ['.cmdline:focus-within|border-color'], inner: CMD, draw: true, thin: true }),
  R('F28', '팔레트 찾기 칸 초점 테두리(1px)', PAL, { ring: ['.search:focus|border-color'], inner: ['.search|background', ...PAL], thin: true }),
  R('F29', '대화 상자 값 칸 초점 테두리(1px)', DLG, { ring: ['.form .form-row input:focus|border-color'], inner: ['.form .form-row input|background', ...DLG], thin: true }),
  R('F30', '특성 값 칸 초점 테두리(1px)', PAL, { ring: ['.prop-row.edit input:focus|border-color'], inner: ['.prop-row.edit input:focus|background', ...PAL], thin: true }),
  R('F31', '도면층 표 고르기 칸 초점 테두리(1px)', PAL, { ring: ['.cell-select:focus|border-color'], inner: ['.cell-select:focus|background', ...PAL], thin: true }),
  R('F32', '같음 — 고른 줄 안', ['table.grid tr.selected td|background', ...PAL], { ring: ['.cell-select:focus|border-color'], inner: ['.cell-select:focus|background', ...PAL], thin: true }),
];

function ringColor(r: Ring, t: Theme, c: Cond): { value: string; col: C } {
  const f = first(r.ring, t, c);
  let v = f.value;
  if (/currentColor/i.test(v)) {
    if (!r.cur) throw new Error(`${r.id}: currentColor인데 글 색 사슬 없음`);
    let g = first(r.cur, t, c).value;
    if (g === 'inherit') {
      if (!r.inh) throw new Error(`${r.id}: inherit인데 이을 색 없음`);
      g = first(r.inh, t, c).value;
    }
    v = `${v} → ${g}`;
    g = subst(g, t, c);
    const col = colorsIn(g, t, c)[0]!;
    if (r.op) col[3] *= Number(first(r.op, t, c).value);
    return { value: `${f.ref} = ${v}`, col };
  }
  const col = colorsIn(v, t, c)[0]!;
  if (r.op) col[3] *= Number(first(r.op, t, c).value);
  return { value: `${f.ref} = ${f.value}${r.op ? ` × opacity ${first(r.op, t, c).value}` : ''}`, col };
}

interface RingRow {
  r: Ring;
  value: string;
  outer: number;
  inner: number;
  /** 도면 바탕마다 두 쪽 가운데 나은 쪽의 가장 나쁜 값 */
  best: number;
  bad: string;
}
function evalRing(r: Ring, t: Theme, c: Cond): RingRow {
  try {
    const { value, col } = ringColor(r, t, c);
    const bases: [string, C[] | null][] = r.draw ? DRAW.map(([n, b]): [string, C[] | null] => [n, [b]]) : [['', null]];
    let outer = Infinity;
    let inner = Infinity;
    let best = Infinity;
    let bad = '';
    for (const [n, base] of bases) {
      const o = worst(col, stack(r.outer, base, t, c));
      const i = r.inner ? worst(col, stack(r.inner, base, t, c)) : o;
      outer = Math.min(outer, o);
      inner = Math.min(inner, i);
      const b = Math.max(o, i);
      if (b < best) {
        best = b;
        bad = n;
      }
    }
    return { r, value, outer, inner, best, bad };
  } catch (e) {
    return { r, value: e instanceof Error ? e.message : String(e), outer: Number.NaN, inner: Number.NaN, best: Number.NaN, bad: '' };
  }
}

// ---------------------------------------------------------------------------
// 나) 켬·고름 표시·그림 단추
// ---------------------------------------------------------------------------
interface Mark {
  id: string;
  at: string;
  fg: Ref[];
  inh?: Ref[];
  op?: Ref[];
  bg: Layer[];
}
const M = (id: string, at: string, fg: Ref[], bg: Layer[], more: Partial<Mark> = {}): Mark => ({ id, at, fg, bg, ...more });
const MARKS: Mark[] = [
  M('S01', '상태 막대 켬 단추 아이콘(aria-pressed — 스냅·직교·극좌표·객체 스냅)', ['.icon-btn.on|color'], ['.icon-btn.on|background', ...STAT]),
  M('S02', '글 편집기 막대 눌린 단추 테두리(aria-pressed)', [ts(TE, '.te-bar button[aria-pressed="true"]', 'border-color')], TEBAR),
  M('S03', '휴대폰 스냅 칩 켬 테두리', ['.mv-snap.on::before|border-color'], MV),
  M('S04', '휴대폰 보기 막대 켬 아이콘', ['.vb-btn.on|color'], ['.vb-btn.on|background', ...VB]),
  M('S05', '리본 탭 고름 띠', ['.ribbon-tab.active|border-top-color'], TABS),
  M('S06', '배치 탭 고름 띠', ['.layouttab.active|box-shadow'], ['.layouttab.active|background']),
  M('S07', '도면층 끔 아이콘(눈 감음·눈송이·자물쇠 — 모양도 바뀜)', ['.toggle.off|color'], PAL),
  M('S08', '도면층 켬 아이콘', ['.toggle|color'], PAL),
  M('S09', '현재 도면층 ✓', ['table.grid td.cur|color'], PAL),
  M('S10', '고른 ACI 색 칸 윤곽', ['button.aci.on|outline-color', 'button.aci.on|outline'], DLG),
  M('S11', '도면 탭 닫기 ✕ 아이콘 — 고르지 않은 탭', ['.filetab .x|color', '.icon-btn|color'], TAB, { op: ['.filetab .x|opacity'] }),
  M('S12', '도면 탭 닫기 ✕ 아이콘 — 고른 탭(도면 영역 색)', ['.filetab.active .x|color', '.icon-btn|color'], TAB_ON, { inh: ['.filetab.active|color'], op: ['.filetab .x|opacity'] }),
  M('S13', '제목 막대 그림 단추(눈·연필·테마·빠른 막대)', ['.icon-btn|color'], TITLE),
  M('S14', '상태 막대 끈 단추 아이콘', ['.icon-btn|color'], STAT),
];

function evalMark(m: Mark, t: Theme, c: Cond): { value: string; ratio: number } {
  try {
    let f = first(m.fg, t, c);
    if (f.value === 'inherit') {
      if (!m.inh) throw new Error(`${m.id}: inherit인데 이을 색 없음`);
      f = first(m.inh, t, c);
    }
    const col = colorsIn(f.value, t, c)[0]!;
    if (m.op) col[3] *= Number(first(m.op, t, c).value);
    return { value: `${f.ref} = ${f.value}`, ratio: worst(col, stack(m.bg, null, t, c)) };
  } catch (e) {
    return { value: e instanceof Error ? e.message : String(e), ratio: Number.NaN };
  }
}

// ---------------------------------------------------------------------------
// 다) 도면 위 스냅 표지·그립(view.ts 캔버스 2D — 테마와 상관없는 색)
// ---------------------------------------------------------------------------
const SNAP = src1(/function drawSnap[\s\S]*?g\.strokeStyle = '(#[0-9a-fA-F]{6})'/, '스냅 표지 선');
const SNAP_DOT = src1(/function drawSnap[\s\S]*?g\.fillStyle = '(#[0-9a-fA-F]{6})'/, '지연 접점 점');
const GRIP = /g\.fillStyle = '(#[0-9a-fA-F]{6})';\s*g\.strokeStyle = '(#[0-9a-fA-F]{6})';\s*g\.lineWidth = 1;\s*g\.fillRect\(q\.x - gh, q\.y - gh,/.exec(VIEW);
const HOT = src1(/g\.fillStyle = '(#[0-9a-fA-F]{6})';\s*g\.fillRect\(q\.x - gh - 0\.5/, '핫 그립');
const HOVER = src1(/o\.hoverGrip[\s\S]*?g\.fillStyle = '(#[0-9a-fA-F]{6})'/, '올림 그립');
/** 반드시 넘을 도면 바탕(모형 어두움·흰·검정) — 배치 용지 밖 회색은 표에만 */
const MUST = new Set(['모형 어두움', '흰', '검정']);
interface Glyph {
  id: string;
  at: string;
  /** 칸·선 색(둘 이상이면 나은 쪽) */
  cols: string[];
  /** 올림 표시(셈 밖 — 표에만) */
  hover?: boolean;
}
const GLYPHS: Glyph[] = [
  { id: 'G01', at: '스냅 표지(끝점·중간점·중심 …, 2px 선)', cols: [SNAP] },
  { id: 'G02', at: '그립(파랑 칸 + 옅은 1px 테두리)', cols: GRIP ? [GRIP[1]!, GRIP[2]!] : [] },
  { id: 'G03', at: '핫 그립(빨강 칸)', cols: [HOT] },
  { id: 'G04', at: '올림 그립(분홍 칸 — 올림 표시, 셈 밖)', cols: [HOVER], hover: true },
];
const glyphRatio = (g: Glyph, b: C) => Math.max(...g.cols.map((x) => ratio(parseColor(x), b)));

// ---------------------------------------------------------------------------
// 시험
// ---------------------------------------------------------------------------
describe('437차 초점 표시·UI 경계 대비 — 가) 초점 고리', () => {
  it('키보드 초점 고리는 닿는 두 색(둘레 바탕·칸 바탕) 가운데 한쪽과 3:1 위 — 두 테마 × 보통·대비 높이기, 도면 위 판은 도면 바탕 넷마다', () => {
    const fails: string[] = [];
    for (const c of CONDS)
      for (const t of THEMES) {
        say(`\n## 가) ${NAME[t]} 테마 · ${NAME[c]}`);
        for (const r of RINGS) {
          const x = evalRing(r, t, c);
          const ok = x.best + 1e-9 >= 3;
          say(`${r.id}\t${ok ? (Math.min(x.outer, x.inner) >= 3 ? '통과' : '한쪽만') : '실패'}\t둘레 ${fmt(x.outer)}\t칸 ${fmt(x.inner)}\t${x.bad}\t${r.at}\t${x.value}`);
          if (!ok) fails.push(`${r.id} ${r.at}(${NAME[t]}·${NAME[c]}${x.bad ? `·도면 ${x.bad}` : ''}): 둘레 ${fmt(x.outer)}·칸 ${fmt(x.inner)} < 3 — ${x.value}`);
        }
      }
    expect(fails, `3:1 밑 초점 고리 ${fails.length}개`).toEqual([]);
  });
});

describe('437차 초점 표시·UI 경계 대비 — 나) 켬·고름 표시·그림 단추', () => {
  it('켬·고름 표시 색과 그림 단추 아이콘은 둘레 바탕과 3:1 위(바탕 틴트만인 켬·고름과 보통 화면 흐린 입력 칸 테두리는 결정 거리 ① — 셈 밖)', () => {
    const fails: string[] = [];
    for (const c of CONDS)
      for (const t of THEMES) {
        say(`\n## 나) ${NAME[t]} 테마 · ${NAME[c]}`);
        for (const m of MARKS) {
          const x = evalMark(m, t, c);
          const ok = x.ratio + 1e-9 >= 3;
          say(`${m.id}\t${ok ? '통과' : '실패'}\t${fmt(x.ratio)}\t${m.at}\t${x.value}`);
          if (!ok) fails.push(`${m.id} ${m.at}(${NAME[t]}·${NAME[c]}): ${fmt(x.ratio)} < 3 — ${x.value}`);
        }
      }
    expect(fails, `3:1 밑 표시 ${fails.length}개`).toEqual([]);
  });
});

describe('437차 초점 표시·UI 경계 대비 — 다) 도면 위 스냅 표지·그립', () => {
  it('스냅 표지·그립 색은 도면 바탕(모형 어두움·흰·검정) 위 3:1 — 그립은 칸·테두리 가운데 나은 쪽, 올림 그립은 셈 밖', () => {
    expect(GRIP, '그립 칸·테두리 색 줄').not.toBeNull();
    expect(SNAP_DOT, '지연 접점 점은 표지 선과 같은 색').toBe(SNAP);
    const fails: string[] = [];
    say('\n## 다) 도면 위 표지·그립(테마와 상관없음)');
    for (const g of GLYPHS) {
      const row = DRAW.map(([n, b]) => `${n} ${fmt(glyphRatio(g, b))}`).join(' · ');
      say(`${g.id}\t${g.cols.join('+')}\t${row}\t${g.at}`);
      if (g.hover) continue;
      for (const [n, b] of DRAW) if (MUST.has(n) && glyphRatio(g, b) < 3) fails.push(`${g.id} ${g.at}: 도면 ${n} 위 ${g.cols.join('+')} ${fmt(glyphRatio(g, b))} < 3`);
    }
    expect(fails, `3:1 밑 도면 표지 ${fails.length}개`).toEqual([]);
  });
});

describe('437차 초점 표시·UI 경계 대비 — 라) 초점 고리 크기·마) 강제 색', () => {
  it('전역·포트폴리오·안내 펼침 고리는 2px — 1px 테두리·윤곽으로 그린 초점 칸은 표(2.4.13 AAA 판단 거리) 그대로', () => {
    for (const ref of [FOCUS, '.portfolio-link:focus-visible|outline', '.viewer-guide summary:focus-visible|outline']) {
      for (const t of THEMES) expect(first(ref, t, 'normal').value, ref).toMatch(/^2px solid /);
    }
    // 초점이면 테두리 색만 바꾸는 칸(테두리 1px — styles.css 덩이 밖) — 추가 각도 목록은 전역 2px 고리도 받는다(385 PASS_FOCUS)
    const THIN = [
      '.cell-select:focus',
      '.cmdline:focus-within',
      '.form .form-row input:focus',
      '.form .form-row select:focus',
      '.form .form-row textarea:focus',
      '.polar-add-list:focus',
      '.prop-row.edit input:focus',
      '.prop-row.edit select:focus',
      '.prop-row.edit textarea:focus',
      '.search:focus',
    ];
    const found = [...new Set(RULES.filter((r) => r.media === '' && /:focus(?:-within)?$/.test(r.sel) && r.decls.has('border-color')).map((r) => r.sel))].sort();
    expect(found, '1px 테두리 초점 칸 표').toEqual(THIN);
    expect(first(ts(TE, '.te-box:focus', 'outline'), 'dark', 'normal').value).toMatch(/^1px solid /);
    expect(RINGS.filter((r) => r.thin).length).toBe(7);
  });

  it('강제 색 덩이는 1px 테두리 초점 칸(찾기·고르기·특성·대화 상자 칸)과 명령행에 2px Highlight 윤곽을 둔다(시스템 색 — 수 셈 밖)', () => {
    const forced = RULES.filter((r) => r.media.includes('forced-colors'));
    const fields = forced.find((r) => r.sel.startsWith(':is(.search, .cell-select'));
    expect(fields?.decls.get('outline')).toMatch(/^2px solid Highlight/);
    for (const s of ['.search', '.cell-select', '.prop-row.edit *', '.form-row *']) expect(fields?.sel, s).toContain(s);
    expect(forced.find((r) => r.sel === '.cmdline:focus-within')?.decls.get('outline')).toMatch(/^2px solid Highlight/);
  });
});
