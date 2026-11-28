/**
 * 359차: 색 대비(WCAG 1.4.3 Contrast (Minimum)·1.4.11 Non-text Contrast) — 두 테마(어두운 :root·밝은 :root[data-theme='light']).
 *
 * 기준(리드): 화면 글과 그 바탕은 4.5:1 이상(큰 글 — 24px 이상 또는 굵은 18.66px 이상 — 은 3:1), 누르는 칸의 테두리·초점 표시·켬 상태 표시·
 * 아이콘처럼 알아보는 데 꼭 필요한 글 아닌 것과 이웃 색은 3:1 이상. 대비 = (L1 + 0.05) / (L2 + 0.05), sRGB 성분 c ≤ 0.04045면 c / 12.92,
 * 아니면 ((c + 0.055) / 1.055)^2.4, L = 0.2126R + 0.7152G + 0.0722B. 반투명 색·opacity는 그 밑 바탕에 섞은 뒤 잰다(바탕 끝은 body 바탕).
 * 셈 밖: 쓸 수 없는 칸(disabled), 글자 꾸밈, 도면 캔버스 안 그림 색·사용자가 고른 색(도면층 색 견본·ACI 칸·도면 영역 배경색), 올림 표시(상태 아님).
 *
 * 가) src/styles.css를 읽어 두 테마 토큰을 풀고, 표(PAIRS — progress·CHANGELOG 359차 표와 같은 번호)의 짝마다 선택자·속성으로 값을 찾아 대비를 셈한다
 *     (.ts 창 CSS는 그 파일 소스 글에서). 선택자·속성·토큰이 없어지면 실패, 기준 밑이면 실패. 「보고 둠」 짝(keep)은 지금 값보다 내려가면 실패
 *     (켬·고름을 바탕 틴트만으로 보이는 칸·입력 칸 테두리 — 고치려면 표시 꼴을 새로 해야 해 다음 차수 몫).
 * 나) styles.css의 직접 색 값 규칙(#…·rgb(…))과 .ts의 글 색 값 갈래를 표(DIRECT·TS_COLORS)와 견준다 — 표 밖 새 값이 생기면 짝을 셈해 더한다.
 * CONTRAST359_REPORT=<저장소 안 파일 경로>면 두 테마 표를 그 파일에 쓴다(진행 기록용 — CI는 쓰지 않음).
 */
import { appendFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
/** CONTRAST359_REPORT=<저장소 안 파일 경로>면 표를 그 파일에 덧붙인다(통과한 시험의 찍기는 시험 설정이 숨김) */
const REPORT = process.env.CONTRAST359_REPORT;
const say = (s: string) => {
  if (REPORT) appendFileSync(join(ROOT, REPORT), `${s}\n`);
};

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

/** 맨 위 쉼표로만 선택자를 가른다(:is(…)·[…] 안 쉼표는 그대로) — focusobscured352와 같은 꼴 */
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

const RULES = parseCss(read('src/styles.css'));
const SRC = new Map(walk('src').map((f) => [f, read(f)]));
const TS_RULES = new Map<string, Rule[]>();
/** .ts 안 CSS(창마다 붙이는 style 글)의 규칙 — 머리·몸에 중괄호·역따옴표가 없는 꼴만(셈하는 규칙은 모두 이 꼴) */
function tsRules(file: string): Rule[] {
  let r = TS_RULES.get(file);
  if (!r) {
    r = [];
    const text = SRC.get(file);
    if (!text) throw new Error(`파일 없음: ${file}`);
    for (const m of text.matchAll(/([^{};`]+)\{([^{}`]*)\}/g)) {
      const decls = declsOf(m[2]!);
      for (const sel of splitSelectors(m[1]!.trim().replace(/\s+/g, ' '))) r.push({ sel, media: '', decls });
    }
    TS_RULES.set(file, r);
  }
  return r;
}

type Theme = 'dark' | 'light';
const THEMES: Theme[] = ['dark', 'light'];
const LIGHT_ROOT = ":root[data-theme='light']";

function tokens(sel: string): Record<string, string> {
  const t: Record<string, string> = {};
  for (const r of RULES) if (r.sel === sel && !r.media) for (const [k, v] of r.decls) if (k.startsWith('--')) t[k] = v;
  return t;
}
/** 밝은 테마는 :root 위에 덮는다(도면 영역 --canvas-*는 그대로 — 어두운 값) */
const TOK: Record<Theme, Record<string, string>> = { dark: tokens(':root'), light: { ...tokens(':root'), ...tokens(LIGHT_ROOT) } };

function last(rules: Rule[], sel: string, prop: string, media = ''): string | undefined {
  let v: string | undefined;
  for (const r of rules) if (r.sel === sel && r.media === media && r.decls.has(prop)) v = r.decls.get(prop);
  return v;
}

/** 짝의 한 끝: 'sel|prop'(styles.css — 밝은 테마는 덮는 규칙 먼저) · 'M:<매체>|sel|prop' · 'ts:<파일>|sel|prop' · 'lit:<파일>|<소스 글 조각 속성:값>' · '=<값>' */
function raw(ref: string, theme: Theme): string | undefined {
  if (ref.startsWith('=')) return ref.slice(1);
  const parts = ref.split('|');
  if (ref.startsWith('ts:')) return last(tsRules(parts[0]!.slice(3)), parts[1]!, parts[2]!);
  if (ref.startsWith('lit:')) {
    const sub = parts.slice(1).join('|');
    return SRC.get(parts[0]!.slice(4))?.includes(sub) ? sub.slice(sub.indexOf(':') + 1) : undefined;
  }
  const [media, sel, prop] = ref.startsWith('M:') ? [parts[0]!.slice(2), parts[1]!, parts[2]!] : ['', parts[0]!, parts[1]!];
  const sels = theme === 'light' ? [`${LIGHT_ROOT} ${sel}`, `[data-theme="light"] ${sel}`, sel] : [sel];
  for (const s of sels) {
    const v = last(RULES, s, prop, media);
    if (v !== undefined) return v;
  }
  return undefined;
}

/** 차례대로 처음 있는 값(겹쳐 덮는 규칙 → 바탕 규칙 꼴의 사슬) */
function first(refs: string | string[], theme: Theme): { ref: string; value: string } {
  for (const ref of Array.isArray(refs) ? refs : [refs]) {
    const value = raw(ref, theme);
    if (value !== undefined) return { ref, value };
  }
  throw new Error(`선택자·속성 없음: ${String(refs)}`);
}

function subst(v: string, theme: Theme): string {
  for (let i = 0; i < 10 && v.includes('var('); i++) {
    v = v.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g, (_, n: string, fb?: string) => {
      const t = TOK[theme][n] ?? fb?.trim();
      if (t === undefined) throw new Error(`토큰 없음: ${n}`);
      return t;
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
    if (hx.length <= 4) hx = [...hx].map((c) => c + c).join('');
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
/** 값 안의 색들(맞춤 그라데이션은 멈춤 색 여럿 — 가장 나쁜 쪽을 잰다) */
function colorsIn(v: string, theme: Theme): C[] {
  const found = subst(v, theme).match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\btransparent\b/g);
  if (!found?.length) throw new Error(`색 없음: ${v}`);
  return found.map(parseColor);
}
const over = (t: C, b: C): C => [t[0] * t[3] + b[0] * (1 - t[3]), t[1] * t[3] + b[1] * (1 - t[3]), t[2] * t[3] + b[2] * (1 - t[3]), 1];
const lin = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const lum = (c: C) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
const ratio = (a: C, b: C) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

type Kind = 'text' | 'large' | 'ui';
const NEED: Record<Kind, number> = { text: 4.5, large: 3, ui: 3 };
type Ref = string | string[];
interface Pair {
  id: string;
  /** 화면 자리 */
  at: string;
  /** 글(또는 글 아닌 것) 색 — 사슬이면 앞이 덮는 규칙 */
  fg: Ref;
  /** 바탕 겹(위 → 아래, 겹마다 사슬 가능). 끝은 늘 body 바탕 */
  bg: Ref[];
  kind: Kind;
  /** fg 값이 inherit이면 이을 색 */
  inh?: Ref;
  /** fg에 곱할 opacity */
  op?: string;
  /** 보고 둠: 지금 값(이 밑으로 내려가면 실패 — 359차 값에서 0.01 뺌) */
  keep?: Partial<Record<Theme, number>>;
}

function bgStack(refs: Ref[], theme: Theme): C[] {
  let cands: C[] = colorsIn(first('body|background', theme).value, theme);
  for (const ref of [...refs].reverse()) {
    const layer = colorsIn(first(ref, theme).value, theme);
    cands = layer.flatMap((l) => cands.map((c) => over(l, c)));
  }
  return cands;
}

function measure(p: Pair, theme: Theme): { value: string; ratio: number } {
  let f = first(p.fg, theme);
  if (f.value === 'inherit') {
    if (!p.inh) throw new Error(`${p.id}: inherit인데 이을 색 없음`);
    f = first(p.inh, theme);
  }
  const fg = colorsIn(f.value, theme)[0]!;
  if (p.op) fg[3] *= Number(first(p.op, theme).value);
  let r = Infinity;
  for (const b of bgStack(p.bg, theme)) r = Math.min(r, ratio(over(fg, b), b));
  return { value: `${f.ref} = ${f.value}`, ratio: r };
}

// 바탕
const TITLE = ['.titlebar|background'];
const TABS = ['.ribbon-tabs|background'];
const RIB = ['.ribbon|background'];
const FTABS = ['.filetabs|background'];
const CANVAS = ['.workspace|background'];
const CMD = ['.cmdline|background', ...CANVAS];
const SUG = ['.cmd-suggest|background'];
const SUG_SEL = ['.cmd-suggest div.sel|background'];
const LTABS = ['.layouttabs|background'];
const STAT = ['.statusbar|background'];
const PAL = ['.palette|background'];
const PHEAD = ['.palette-head|background'];
const START = ['.start|background'];
const CARD = ['.card|background', ...START];
const DROP = ['.dropzone|background', ...START];
const BODY: string[] = [];
const TOAST = ['.toast|background'];
const MENU = ['.menu|background'];
const MENU_HOVER = ['.menu button:hover:not(:disabled)|background', ...MENU];
const MENU_FOCUS = ['.menu button:focus-visible|background', ...MENU];
const DLG = ['.dialog|background'];
const MV = ['.mview-card|background'];
const VB = ['#app.view-mode > .viewbar|background'];
const HOVER = ['=var(--bg-hover)'];
const TEXT = 'body|color';
const FOCUS = ":where(button, a[href], summary, select, [tabindex]:not([tabindex='-1']), [role='tab'], [role='menuitem']):focus-visible|outline";
const DC = 'ts:src/app/designcenter.ts';
const LTX = 'ts:src/app/layertools-ui.ts';
const AS = 'ts:src/app/annoscale-ui.ts';
const U2 = 'ts:src/app/util2-ui.ts';
const RE = 'ts:src/app/refedit-ui.ts';
const ET = 'ts:src/app/transmit.ts';
const LF = 'ts:src/app/layerfilter-ui.ts';
const MGR = 'ts:src/app/mgr-ui.ts';
const CMP = 'ts:src/app/compare-ui.ts';
const TE = 'ts:src/app/textedit/style.ts';
/** 도면 비교 막대(도면 위 — 밝은 테마는 styles.css가 명령행 판 색으로 덮음) */
const CMPBAR: Ref[] = [['.cmp-bar|background', `${CMP}|.cmp-bar|background`], ...CANVAS];
const REBAR: Ref[] = [`${RE}|.re-bar|background`, ...CANVAS];
const TEBOX: Ref[] = [`${TE}|.te-box|background`, ...CANVAS];
const P = (id: string, at: string, fg: Ref, bg: Ref[], kind: Kind = 'text', more: Partial<Pair> = {}): Pair => ({ id, at, fg, bg, kind, ...more });

/** 짝 표 — progress·CHANGELOG 359차 표와 같은 번호(T 글·U 글 아닌 것·K 보고 둠) */
const PAIRS: Pair[] = [
  // 앱 틀
  P('T01', '본문 글', TEXT, BODY),
  P('T02', '제목 막대 제목', '.title|color', TITLE),
  P('T03', '제목 막대 도면 이름', '.title b|color', TITLE),
  P('T04', '응용프로그램 단추 A', '.app-button|color', ['.app-button|background']),
  P('T05', '제목 막대 포트폴리오 고리', '.portfolio-link|color', TITLE),
  P('T06', '같음 — 올림', '.portfolio-link|color', ['.portfolio-link:hover|background', ...TITLE]),
  P('T07', '리본 탭', '.ribbon-tab|color', TABS),
  P('T08', '리본 탭 — 올림', '.ribbon-tab:hover|color', TABS),
  P('T09', '리본 탭 — 고름', '.ribbon-tab.active|color', ['.ribbon-tab.active|background']),
  P('T10', '리본 패널 이름(11px)', '.rpanel-title|color', RIB),
  P('T11', '리본 큰 단추', '.rbtn-lg|color', RIB),
  P('T12', '리본 작은 단추 — 올림', '.rbtn-sm|color', ['.rbtn-sm:hover:not(:disabled)|background', ...RIB]),
  P('T13', '리본 켬 단추(선가중치 등)', '.rbtn-sm.on|color', ['.rbtn-sm.on|background', ...RIB]),
  P('T14', '리본 도면층 고르기', '.layer-combo|color', ['.layer-combo|background']),
  P('T15', '리본 특성 고르기', '.rprop select|color', ['.rprop select|background']),
  P('T16', '파일 탭', '.filetab|color', ['.filetab|background']),
  P('T17', '파일 탭 — 고름(도면 영역 색)', '.filetab.active|color', ['.filetab.active|background']),
  P('T18', '배치 탭', '.layouttab|color', LTABS),
  P('T19', '배치 탭 — 고름', '.layouttab.active|color', ['.layouttab.active|background']),
  P('T20', '블록 편집기 이름 탭(layouttab active)', '.layouttab.blockedit-label|color', ['.layouttab.active|background']),
  P('T21', '블록 편집기 닫기 탭', '.layouttab.blockedit-close|color', LTABS),
  P('T22', '상태 막대 좌표', '.coords|color', STAT),
  P('T23', '상태 막대 글', '.status-text|color', STAT),
  // 명령행(도면 위 반투명 판 — 밑은 도면 영역 색; 사용자가 고른 도면 배경색은 셈 밖)
  P('T24', '명령행 기록', '.cmd-history|color', CMD),
  P('T25', '명령행 기록 오류', '.cmd-history .err|color', CMD),
  P('T26', '명령행 기록 결과', '.cmd-history .res|color', CMD),
  P('T27', '명령행 물음', '.cmd-prompt|color', CMD),
  P('T28', '명령행 물음 옵션 낱말', '.cmd-prompt .kw|color', CMD),
  P('T29', '명령행 입력', '.cmd-input|color', CMD),
  P('T30', '명령 권하기 목록', TEXT, SUG),
  P('T31', '명령 권하기 — 고른 줄', ['.cmd-suggest div.sel|color', TEXT], SUG_SEL),
  P('T32', '명령 권하기 풀이', '.cmd-suggest small|color', SUG),
  P('T33', '명령 권하기 풀이 — 고른 줄', ['.cmd-suggest div.sel small|color', '.cmd-suggest small|color'], SUG_SEL, 'text', { inh: ['.cmd-suggest div.sel|color', TEXT] }),
  // 팔레트
  P('T34', '팔레트 탭', '.palette-tab|color', PHEAD),
  P('T35', '팔레트 탭 — 고름', '.palette-tab.active|color', ['.palette-tab.active|background']),
  P('T36', '팔레트 찾기 칸', '.search|color', ['.search|background']),
  P('T37', '표 머리 줄', 'table.grid th|color', ['table.grid th|background']),
  P('T38', '표 — 현재 줄', TEXT, ['table.grid tr.current td|background', ...PAL]),
  P('T39', '표 — 고른 줄', TEXT, ['table.grid tr.selected td|background', ...PAL]),
  P('T40', '특성 묶음 머리(11px 굵게)', '.prop-group h4|color', ['.prop-group h4|background']),
  P('T41', '특성 이름', '.prop-row .k|color', PAL),
  P('T42', '빈 목록 안내', '.empty|color', PAL),
  P('T43', '꼬리표', '.chip|color', ['.chip|background']),
  P('T44', '꼬리표 — 다름(치수 문자 재지정)', '.chip.warn|color', ['.chip|background']),
  P('T45', '도면층 표 고르기 칸', '.cell-select|color', PAL),
  P('T46', '같음 — 올림·초점', '.cell-select|color', ['.cell-select:hover|background']),
  P('T47', '도면층 이름 바꾸기 칸', '.cell-input|color', ['.cell-input|background']),
  P('T48', '특성 값 칸', '.prop-row.edit input|color', PAL),
  P('T49', '특성 제목', TEXT, ['.prop-title|background']),
  P('T50', '팔레트 안 인라인 흐린 글(수)', 'lit:src/app/ui/palettes.ts|color:var(--text-faint)', PAL),
  // 시작 화면(도면 판 위 — 어두운 테마 바탕은 맞춤 그라데이션 두 멈춤 색 가운데 나쁜 쪽)
  P('T51', '시작 화면 제목(26px 굵게)', TEXT, START, 'large'),
  P('T52', '시작 화면 소개', '.start p.lead|color', START),
  P('T53', '끌어 놓기 상자', '.dropzone|color', DROP),
  P('T54', '끌어 놓기 상자 굵은 글', '.dropzone strong|color', DROP),
  P('T55', '단추', '.btn|color', ['.btn|background']),
  P('T56', '단추 — 올림', '.btn|color', ['.btn:hover|background']),
  P('T57', '주 단추', '.btn.primary|color', ['.btn.primary|background']),
  P('T58', '카드 제목', '.card h3|color', CARD),
  P('T59', '카드 목록', '.card ul|color', CARD),
  P('T60', '카드 인라인 풀이', 'lit:src/app/ui/shell.ts|color:var(--text-dim)', CARD),
  P('T61', '최근 문서', '.card ul.recent|color', CARD),
  P('T62', '최근 문서 날짜·크기', '.recent small|color', CARD),
  P('T63', '최근 문서 날짜·크기 — 줄 올림', ['.recent .recent-open:hover small|color', '.recent small|color'], ['.recent .recent-open:hover|background', ...CARD], 'text', { inh: '.recent .recent-open|color' }),
  P('T64', '최근 문서 없음', '.recent-empty|color', CARD),
  P('T65', '최근 문서 알림(12px)', '.recent-note|color', CARD),
  P('T66', '최근 목록 지우기', '.recent-clear|color', CARD),
  P('T67', '같음 — 올림', '.recent-clear:hover|color', ['.recent-clear:hover|background', ...CARD]),
  P('T68', '열기 실패 안내 풀이', '.start-error-hint|color', ['.start-error|background', ...START]),
  P('T69', '시작 화면 꼬리(11.5px)', '.start-foot|color', START),
  P('T70', '시작 화면 꼬리 고리', '.start-foot a|color', START),
  P('T71', '안내 문단(viewer-guide)', '.viewer-guide p|color', START),
  P('T72', '안내 고리(viewer-guide)', '.viewer-guide a|color', START),
  // 첫 소개 쪽(CAD를 받기 전 — 본문 바탕, 테마는 startup.ts가 먼저 입힘)
  P('T73', '첫 소개 쪽 고리', '.site-intro.boot-start a|color', BODY),
  P('T74', '첫 소개 쪽 상태 글', '.boot-status|color', BODY),
  P('T75', '첫 소개 쪽 최근 목록', '.boot-recent-list|color', BODY),
  // 진행·알림·메뉴·대화 상자
  P('T76', '진행 상자', TEXT, ['.busy-box|background']),
  P('T77', '알림', TEXT, TOAST),
  P('T78', '알림 동작 단추', '.toast-action|color', ['.toast-action|background']),
  P('T79', '메뉴 항목', '.menu button|color', MENU),
  P('T80', '메뉴 항목 — 올림', ['.menu button:hover:not(:disabled)|color', '.menu button|color'], MENU_HOVER),
  P('T81', '메뉴 단축키(11px)', '.menu button kbd|color', MENU),
  P('T82', '메뉴 단축키 — 올림', ['.menu button:hover:not(:disabled) kbd|color', '.menu button kbd|color'], MENU_HOVER, 'text', { inh: ['.menu button:hover:not(:disabled)|color', '.menu button|color'] }),
  P('T83', '메뉴 항목 — 키보드 초점', '.menu button|color', MENU_FOCUS),
  P('T84', '메뉴 단축키 — 키보드 초점', ['.menu button:focus-visible kbd|color', '.menu button kbd|color'], MENU_FOCUS, 'text', { inh: '.menu button|color' }),
  P('T85', '메뉴 묶음 이름(11px)', '.menu .label|color', MENU),
  P('T86', '대화 상자 글', TEXT, DLG),
  P('T87', '대화 상자 값 칸', '.form .form-row input|color', ['.form .form-row input|background']),
  P('T88', '대화 상자 풀이', '.form-note|color', DLG),
  P('T89', '대화 상자 오류 글', '.form-error|color', DLG),
  P('T90', '대화 상자 인라인 풀이', 'lit:src/app/dimstyle.ts|color:var(--text-dim)', DLG),
  P('T91', '각도 목록 고른 줄', ".polar-add-item[aria-selected='true']|color", [".polar-add-item[aria-selected='true']|background"]),
  P('T92', '각도 목록 알림(12px)', '.polar-add-msg|color', DLG),
  P('T93', '각도 목록 오류(12px)', '.polar-add-msg.err|color', DLG),
  P('T94', '선종류 목록 풀이', '.lt-row span|color', DLG),
  P('T95', '키 글자(kbd)', TEXT, ['kbd|background']),
  P('T96', '색 고르기 값 칸', ".colorpick input[type='text']|color", [".colorpick input[type='text']|background"]),
  P('T97', '언어 목록', '.language-list|color', ['.language-list|background']),
  P('T98', '언어 목록 — 올림', '.language-list|color', ['.language-list button:hover|background', '.language-list|background']),
  // 휴대폰 보기(측정 띠·정보 카드·보기 막대)
  P('T99', '측정 띠 결과 줄', '.mv-res|color', MV),
  P('T100', '측정 띠 결과 값', '.mv-res.res|color', MV),
  P('T101', '측정 띠 오류', '.mv-res.err|color', MV),
  P('T102', '측정 이름(12px)', '.mv-kind|color', MV),
  P('T103', '측정 큰 값(26px 굵게)', TEXT, MV, 'large'),
  P('T104', '측정 보조 줄', '.mv-sub|color', MV),
  P('T105', '측정 명령행 원문(12px)', '.mv-raw|color', MV),
  P('T106', '정보 카드 도면층(12px)', '.mv-layer|color', MV),
  P('T107', '정보 카드 이름 칸', '.mv-rows dt|color', MV),
  P('T108', '측정 띠 칩', '.mv-chip|color', ['.mv-chip|background']),
  P('T109', '측정 띠 주 칩(파일 고르기·완료)', '.mv-chip.primary|color', ['.mv-chip.primary|background']),
  P('T110', '스냅 칩(12px)', '.mv-snap|color', MV),
  P('T111', '스냅 칩 — 켬', '.mv-snap.on|color', ['.mv-snap.on::before|background', ...MV]),
  P('T112', '보기 막대 이름(12px)', '.vb-btn .vb-lbl|color', VB),
  P('T113', '보기 막대 이름 — 켬', '.vb-btn.on .vb-lbl|color', ['.vb-btn.on|background', ...VB]),
  // .ts 창 CSS — 올린 줄(--bg-hover)·고른 줄(--bg-active) 위 흐린 글. 사슬: styles.css 덮는 규칙 → .ts 고른 줄 규칙 → .ts 바탕 규칙
  P('T114', '디자인센터 나무 수 — 올림', ['.dc-tree .n:hover .c|color', `${DC}|.dc-tree .n .c|color`], HOVER, 'text', { inh: TEXT }),
  P('T115', '디자인센터 나무 수 — 고름', [`${DC}|.dc-tree .n.on .c|color`, `${DC}|.dc-tree .n .c|color`], [`${DC}|.dc-tree .n.on|background`]),
  P('T116', '디자인센터 목록 풀이 — 올림', ['.dc-row:hover .d|color', `${DC}|.dc-row .d|color`], [`${DC}|.dc-row:hover|background`], 'text', { inh: TEXT }),
  P('T117', '디자인센터 목록 풀이 — 고름', [`${DC}|.dc-row.sel .d|color`, `${DC}|.dc-row .d|color`], [`${DC}|.dc-row.sel|background`]),
  P('T118', '도면층 변환 목록 꼬리표 — 올림', ['.ltx-list .it:hover .tag|color', `${LTX}|.ltx-list .it .tag|color`], [`${LTX}|.ltx-list .it:hover|background`], 'text', { inh: TEXT }),
  P('T119', '도면층 변환 목록 꼬리표 — 고름', [`${LTX}|.ltx-list .it.sel .tag|color`, `${LTX}|.ltx-list .it .tag|color`], [`${LTX}|.ltx-list .it.sel|background`]),
  P('T120', '도면층 변환 흐린 줄 — 올림', ['.ltx-list .it.dim:hover|color', `${LTX}|.ltx-list .it.dim|color`], [`${LTX}|.ltx-list .it:hover|background`], 'text', { inh: TEXT }),
  P('T121', '도면층 변환 흐린 줄 — 고름', ['.ltx-list .it.sel.dim|color', `${LTX}|.ltx-list .it.dim|color`], [`${LTX}|.ltx-list .it.sel|background`]),
  P('T122', '주석 축척 흐린 줄 — 올림', ['.as-item.dim:hover|color', `${AS}|.as-item.dim|color`], [`${AS}|.as-item:hover|background`], 'text', { inh: TEXT }),
  P('T123', '주석 축척 흐린 줄 — 고름', ['.as-item.sel.dim|color', `${AS}|.as-item.dim|color`], [`${AS}|.as-item.sel|background`]),
  P('T124', '속성 정의 목록 흐린 줄 — 올림', ['.u2-list .u2-item.dim:hover|color', `${U2}|.u2-list .u2-item.dim|color`], [`${U2}|.u2-list .u2-item:hover|background`], 'text', { inh: TEXT }),
  P('T125', '속성 정의 목록 흐린 줄 — 고름', ['.u2-list .u2-item.sel.dim|color', `${U2}|.u2-list .u2-item.dim|color`], [`${U2}|.u2-list .u2-item.sel|background`]),
  P('T126', '참조 편집 나무 종류 — 올림', ['.re-tree button:hover .k|color', `${RE}|.re-tree button .k|color`], [`${RE}|.re-tree button:hover|background`], 'text', { inh: TEXT }),
  P('T127', '참조 편집 나무 종류 — 고름', [`${RE}|.re-tree button.on .k|color`, `${RE}|.re-tree button .k|color`], [`${RE}|.re-tree button.on|background`]),
  P('T128', '참조 편집 나무 문제 줄 — 올림', ['.re-tree button.bad:hover|color', `${RE}|.re-tree button.bad|color`], [`${RE}|.re-tree button:hover|background`], 'text', { inh: TEXT }),
  P('T129', '전송 나무 종류 — 올림', ['.et-tree label:hover .k|color', `${ET}|.et-tree .k|color`], [`${ET}|.et-tree label:hover|background`], 'text', { inh: TEXT }),
  P('T130', '전송 나무 없는 파일 — 올림', ['.et-tree label.miss:hover|color', `${ET}|.et-tree label.miss|color`], [`${ET}|.et-tree label:hover|background`], 'text', { inh: TEXT }),
  P('T131', '전송 나무 없음 표시 — 올림', ['.et-tree label.miss:hover .st|color', `${ET}|.et-tree label.miss .st|color`], [`${ET}|.et-tree label:hover|background`], 'text', { inh: TEXT }),
  P('T132', '전송 나무 없음 표시', `${ET}|.et-tree label.miss .st|color`, DLG),
  P('T133', '도면층 필터 나무 접기 표 — 올림', ['.lf-node:hover .tw|color', `${LF}|.lf-node .tw|color`], [`${LF}|.lf-node:hover|background`], 'text', { inh: TEXT }),
  P('T134', '도면층 필터 나무 꼬리표 — 올림', ['.lf-node:hover .tag|color', `${LF}|.lf-node .tag|color`], [`${LF}|.lf-node:hover|background`], 'text', { inh: TEXT }),
  P('T135', '도면층 필터 나무 접기 표 — 고름', [`${LF}|.lf-node.sel .tw|color`, `${LF}|.lf-node .tw|color`], [`${LF}|.lf-node.sel|background`]),
  P('T136', '도면층 필터 나무 꼬리표 — 고름', [`${LF}|.lf-node.sel .tag|color`, `${LF}|.lf-node .tag|color`], [`${LF}|.lf-node.sel|background`]),
  P('T137', '관리자 목록 읽기 전용 줄(rowClass) — 올림', ['.mgr-list tbody tr.ro:hover td|color', `${MGR}|.mgr-list tr.ro td|color`], [`${MGR}|.mgr-list tbody tr:hover td|background`], 'text', { inh: TEXT }),
  P('T138', '그리기 순서 목록 고른 줄(인라인)', '=#fff', ['lit:src/app/express-draw.ts|background:var(--bg-active)']),
  P('T139', '글 편집기 상자(도면 위)', `${TE}|.te-box|color`, TEBOX),
  P('T140', '도면층 필터 경고(12px)', ['.lf-warn|color', `${LF}|.lf-warn|color`], DLG),
  P('T141', '도면층 필터 오류(12px)', ['.lf-err|color', `${LF}|.lf-err|color`], DLG),
  P('T142', '외부 참조 창 「찾을 수 없음」(인라인)', 'lit:src/app/refs.ts|color:var(--danger)', DLG),
  P('T143', '도면 비교 막대 글(12px)', `${CMP}|.cmp-bar|color`, CMPBAR),
  P('T144', '도면 비교 막대 수', `${CMP}|.cmp-bar .count|color`, CMPBAR),
  P('T145', '도면 비교 막대 진행 글', `${CMP}|.cmp-bar .busy|color`, CMPBAR),
  P('T146', '도면 비교 막대 단추 — 올림', `${CMP}|.cmp-bar|color`, [`${CMP}|.cmp-bar button:hover:not(:disabled)|background`, ...CMPBAR]),
  P('T147', '참조 편집 막대 글(12px)', `${RE}|.re-bar|color`, REBAR),
  P('T148', '참조 편집 막대 이름', `${RE}|.re-bar .t|color`, REBAR),
  P('T149', '참조 편집 막대 저장 단추', `${RE}|.re-bar button.save|color`, REBAR),
  P('T150', '같음 — 올림', `${RE}|.re-bar button.save|color`, [`${RE}|.re-bar button:hover|background`, ...REBAR]),
  P('T151', '참조 편집 나무 문제 줄 — 고름', ['.re-tree button.on.bad|color', `${RE}|.re-tree button.bad|color`], [`${RE}|.re-tree button.on|background`]),
  P('T152', '관리자 목록 읽기 전용 줄 — 고름', ['.mgr-list tbody tr.on.ro td|color', `${MGR}|.mgr-list tr.ro td|color`], [`${MGR}|.mgr-list tr.on td|background`]),
  P('T153', '글 편집기 필드 자리', `${TE}|.te-box|color`, [`${TE}|.te-box .te-field|background`, ...TEBOX]),
  P('T154', '표 — 올림 줄', TEXT, ['table.grid tr:hover td|background', ...PAL]),

  // 글 아닌 것(아이콘·초점 표시·켬 상태·입력 칸 초점 테두리·진행 막대)
  P('U01', '키보드 초점 고리 — 제목 막대', FOCUS, TITLE, 'ui'),
  P('U02', '같음 — 리본 탭 줄', FOCUS, TABS, 'ui'),
  P('U03', '같음 — 리본', FOCUS, RIB, 'ui'),
  P('U04', '같음 — 파일 탭 줄', FOCUS, FTABS, 'ui'),
  P('U05', '같음 — 팔레트', FOCUS, PAL, 'ui'),
  P('U06', '같음 — 팔레트 머리', FOCUS, PHEAD, 'ui'),
  P('U07', '같음 — 상태 막대', FOCUS, STAT, 'ui'),
  P('U08', '같음 — 배치 탭 줄', FOCUS, LTABS, 'ui'),
  P('U09', '같음 — 대화 상자', FOCUS, DLG, 'ui'),
  P('U10', '같음 — 메뉴(안쪽 고리 — 바깥 이웃 메뉴 바탕)', FOCUS, MENU, 'ui'),
  P('U11', '같음 — 시작 화면', FOCUS, START, 'ui'),
  P('U12', '같음 — 카드', FOCUS, CARD, 'ui'),
  P('U13', '같음 — 알림', FOCUS, TOAST, 'ui'),
  P('U14', '같음 — 측정 띠', FOCUS, MV, 'ui'),
  P('U15', '같음 — 보기 막대', FOCUS, VB, 'ui'),
  P('U16', '같음 — 첫 소개 쪽', FOCUS, BODY, 'ui'),
  P('U17', '명령행 초점 테두리(안쪽 이웃 명령행 판)', '.cmdline:focus-within|border-color', CMD, 'ui'),
  P('U18', '찾기 칸 초점 테두리', '.search:focus|border-color', ['.search|background'], 'ui'),
  P('U19', '대화 상자 값 칸 초점 테두리', '.form .form-row input:focus|border-color', ['.form .form-row input|background'], 'ui'),
  P('U20', '특성 값 칸 초점 테두리', '.prop-row.edit input:focus|border-color', ['.prop-row.edit input:focus|background'], 'ui'),
  P('U21', '아이콘 단추 — 제목 막대', '.icon-btn|color', TITLE, 'ui'),
  P('U22', '아이콘 단추 — 올림', '.icon-btn|color', ['.icon-btn:hover:not(:disabled)|background', ...TITLE], 'ui'),
  P('U23', '상태 막대 켬 단추 아이콘(스냅·직교 등)', '.icon-btn.on|color', ['.icon-btn.on|background', ...STAT], 'ui'),
  P('U24', '상태 막대 끈 단추 아이콘', '.icon-btn|color', STAT, 'ui'),
  P('U25', '리본 탭 고름 표시(위 띠) — 탭 줄', '.ribbon-tab.active|border-top-color', TABS, 'ui'),
  P('U26', '배치 탭 고름 표시(아래 띠)', '.layouttab.active|box-shadow', ['.layouttab.active|background'], 'ui'),
  P('U27', '스냅 칩 켬 테두리', '.mv-snap.on::before|border-color', MV, 'ui'),
  P('U28', '보기 막대 켬 아이콘', '.vb-btn.on|color', ['.vb-btn.on|background', ...VB], 'ui'),
  P('U29', '파일 탭 닫기 ✕(흐림)', '.filetab|color', ['.filetab|background'], 'ui', { op: '.filetab .x|opacity' }),
  P('U30', '도면층 켜기·끄기 아이콘 — 끔', '.toggle.off|color', PAL, 'ui'),
  P('U31', '같음 — 고른 줄', '.toggle.off|color', ['table.grid tr.selected td|background', ...PAL], 'ui'),
  P('U32', '현재 도면층 ✓ 표', 'table.grid td.cur|color', PAL, 'ui'),
  P('U33', '같음 — 고른 줄', 'table.grid td.cur|color', ['table.grid tr.selected td|background', ...PAL], 'ui'),
  P('U34', '끌어 놓기 상자 아이콘', '.dropzone .big|color', DROP, 'ui'),
  P('U35', '진행 막대', '.bar > div|background', ['.bar|background'], 'ui'),
  P('U36', 'ACI 색 칸 고름 윤곽(바깥 이웃 대화 상자)', ['button.aci.on|outline-color', 'button.aci.on|outline'], DLG, 'ui'),
  P('U37', '아래 시트 손잡이', 'M:@media (max-width: 759.98px)|.palette-resize::before|background', PAL, 'ui', { op: 'M:@media (max-width: 759.98px)|.palette-resize::before|opacity' }),
  P('U38', '측정 펼침 꺾쇠', '.mv-kind::after|border-right', MV, 'ui'),
  P('U39', '최근 문서 지우기 ✕', '.recent .recent-del|color', CARD, 'ui'),
  P('U40', '알림 닫기 ✕', '.toast-close|color', TOAST, 'ui'),
  P('U41', '리본 특성 아이콘', '.rprop .ic|color', RIB, 'ui'),
  P('U42', '치수 스타일 잘못된 값 칸 테두리', "lit:src/app/dimstyle.ts|i.style.borderColor = 'var(--danger)'", DLG, 'ui'),
  P('U43', '상태 막대 주석 축척 경고 아이콘', ['.icon-btn.as-warn|color', 'ts:src/app/annoscale-status.ts|.icon-btn.as-warn|color'], STAT, 'ui'),

  // 보고 둠(고치려면 표시 꼴을 새로 해야 한다 — 토큰 값만으로는 보통 화면이 크게 바뀜·새 토큰 0)
  P('K01', '리본 켬 단추 바탕(틴트만)', '.rbtn-sm.on|background', RIB, 'ui', { keep: { dark: 1.23, light: 1.19 } }),
  P('K02', '표 고른 줄 바탕(틴트만)', 'table.grid tr.selected td|background', PAL, 'ui', { keep: { dark: 1.27, light: 1.19 } }),
  P('K03', '표 현재 줄 바탕(틴트만)', 'table.grid tr.current td|background', PAL, 'ui', { keep: { dark: 1.17, light: 1.11 } }),
  P('K04', '파일 탭 고름 바탕', '.filetab.active|background', FTABS, 'ui', { keep: { dark: 1.11 } }),
  P('K05', '팔레트 탭 고름 바탕', '.palette-tab.active|background', PHEAD, 'ui', { keep: { dark: 1.02, light: 1.11 } }),
  P('K06', '대화 상자 값 칸 테두리', '.form .form-row input|border', DLG, 'ui', { keep: { dark: 1.5, light: 1.3 } }),
  P('K07', '찾기 칸 테두리', '.search|border', PAL, 'ui', { keep: { dark: 1.5, light: 1.3 } }),
  P('K08', '리본 도면층 고르기 테두리', '.layer-combo|border', RIB, 'ui', { keep: { dark: 1.23, light: 1.34 } }),
  P('K09', '리본 특성 고르기 테두리', '.rprop select|border', RIB, 'ui', { keep: { dark: 1.23, light: 1.34 } }),
  P('K10', '색 고르기 값 칸 테두리', ".colorpick input[type='text']|border", DLG, 'ui', { keep: { dark: 1.5, light: 1.3 } }),
  P('K11', '도면 비교 막대 켬 단추(틴트만)', `${CMP}|.cmp-bar button.on|background`, CMPBAR, 'ui', { keep: { dark: 1.27, light: 1.19 } }),
  P('K12', '도면층 필터 막대 켬 아이콘(틴트만)', `${LF}|.lf-bar-ic.on|background`, DLG, 'ui', { keep: { dark: 1.27, light: 1.19 } }),
];

/** styles.css의 직접 색 값(#…·rgb(…)) 규칙 — 짝 번호 또는 셈 밖 까닭 */
const DIRECT: Record<string, string> = {
  '.app-button|color': 'T04',
  '.btn.primary|color': 'T57',
  '.busy|background': '셈 밖 — 진행 막(반투명, 글 없음 — 글은 T76 상자)',
  '.card|background': 'T58~T66 바탕',
  '.chip.warn|color': 'T44',
  '.cmd-history .res|color': 'T26',
  '.cmd-suggest div.sel|color': 'T31',
  '.cmd-suggest div:hover|color': 'T31 꼴(올림)',
  '.dialog-back|background': '셈 밖 — 대화 상자 뒤 막(글 없음)',
  '.dropzone|background': 'T53 바탕',
  '.dyn|background': '셈 밖 — 쓰는 곳 0(352차 셈)',
  '.dyn|border': '셈 밖 — 쓰는 곳 0',
  '.form-error|color': 'T89',
  '.layouttab.blockedit-close|color': 'T21',
  '.ltx-list .it.sel.dim|color': 'T121',
  '.as-item.sel.dim|color': 'T123',
  '.u2-list .u2-item.sel.dim|color': 'T125',
  '.re-tree button.on.bad|color': 'T151',
  '.mgr-list tbody tr.on.ro td|color': 'T152',
  '.menu button:hover:not(:disabled)|color': 'T80',
  '.mv-chip.primary|color': 'T109',
  '.navbar|background': '셈 밖 — 쓰는 곳 0',
  ".polar-add-item[aria-selected='true']|color": 'T91',
  '.rbtn-lg.on|color': 'T13',
  '.rbtn-sm.on|color': 'T13',
  '.site-intro.boot-start a|color': 'T73',
  '.start|background': 'T51 바탕',
  '.swatch|border': '셈 밖 — 사용자가 고른 도면층 색 견본 테두리',
  '.toast-action|color': 'T78',
  '.toast.warn|border-left-color': '셈 밖 — 알림 갈래 꾸밈 띠(뜻은 글이 품음)',
  '.viewer-guide a|color': 'T72',
  ":root[data-theme='light'] .cmd-history .res|color": 'T26',
  ":root[data-theme='light'] .dyn|background": '셈 밖 — 쓰는 곳 0',
  ":root[data-theme='light'] .dyn|border-color": '셈 밖 — 쓰는 곳 0',
  ":root[data-theme='light'] .filetab.active|color": 'T17',
  ":root[data-theme='light'] .swatch|border-color": '셈 밖 — 색 견본 테두리',
  ":root[data-theme='light'] table.grid tr:hover td|background": 'T154',
  '@media (display-mode: standalone) #app|border-top': '셈 밖 — 홈 화면 앱 위 상태 막대 자리 칠(글 없음)',
  '[data-theme="light"] .site-intro.boot-start a|color': 'T73',
  '[data-theme="light"] .viewer-guide a|color': 'T72',
  'button.aci.on|outline': 'U36',
  'button.aci:hover|outline': '셈 밖 — 올림 표시(상태 아님)',
  'button.aci|border': '셈 밖 — ACI 색 칸 테두리(사용자 색)',
  'table.grid tr.current td|background': 'T38·K03',
  'table.grid tr:hover td|background': 'T154',
};

/** .ts의 글 색 값 갈래(창 CSS·인라인 style) — 짝: #9fd0ff·#a9b2bf·#e8ebf0 T147~T150·T139, #dbe7f7·#dfe8f5 고른 줄 덮개 T115~T136, #ff8a80·#ffcc80 T140·T141, #ffb74d U43 */
const TS_COLORS: string[] = [
  '#9fd0ff',
  '#a9b2bf',
  '#dbe7f7',
  '#dfe8f5',
  '#e8ebf0',
  '#ff8a80',
  '#ffb74d',
  '#ffcc80',
  '#fff',
  'currentColor',
  'inherit',
  'var(--danger)',
  'var(--text)',
  'var(--text-dim)',
  'var(--text-faint)',
];

function evalAll(theme: Theme) {
  return PAIRS.map((p) => {
    let m: { value: string; ratio: number };
    try {
      m = measure(p, theme);
    } catch (e) {
      m = { value: e instanceof Error ? e.message : String(e), ratio: Number.NaN };
    }
    const need = NEED[p.kind];
    const floor = p.keep?.[theme] ?? need;
    return { p, ...m, need, ok: m.ratio + 1e-9 >= Math.min(floor, need) };
  });
}

describe('359차 색 대비 — 가) 짝 표(두 테마)', () => {
  it('토큰 두 벌을 읽는다(글·바탕 토큰이 둘 다 있고, 밝은 테마는 글·바탕·강조를 덮는다 — 도면 영역 색은 덮지 않음)', () => {
    for (const n of ['--bg-app', '--bg-title', '--bg-ribbon', '--bg-ribbon-tabs', '--bg-panel', '--bg-input', '--bg-hover', '--bg-active', '--text', '--text-dim', '--text-faint', '--accent', '--accent-soft', '--danger', '--canvas-model', '--cmd-bg']) {
      expect(TOK.dark[n], n).toBeDefined();
    }
    for (const n of ['--bg-app', '--bg-panel', '--bg-hover', '--text', '--text-dim', '--text-faint', '--accent', '--danger', '--cmd-bg']) {
      expect(tokens(LIGHT_ROOT)[n], `밝은 ${n}`).toBeDefined();
    }
    expect(tokens(LIGHT_ROOT)['--canvas-model']).toBeUndefined();
    expect(PAIRS.length).toBeGreaterThan(200);
    expect(new Set(PAIRS.map((p) => p.id)).size).toBe(PAIRS.length);
  });

  for (const theme of THEMES) {
    it(`${theme === 'dark' ? '어두운' : '밝은'} 테마 — 모든 짝이 기준(글 4.5·큰 글 3·글 아닌 것 3, 보고 둠은 지금 값) 이상`, () => {
      const rows = evalAll(theme);
      if (REPORT) {
        say(`\n## ${theme}`);
        for (const r of rows) say(`${r.p.id}\t${r.ok ? '통과' : '실패'}\t${r.ratio.toFixed(2)}\t${r.p.keep ? '보고 둠' : r.need}\t${r.p.at}\t${r.value}`);
      }
      expect(rows.filter((r) => !r.ok).map((r) => `${r.p.id} ${r.p.at} ${r.ratio.toFixed(2)} < ${r.need}`)).toEqual([]);
    });
  }
});

describe('359차 색 대비 — 나) 직접 색 값·.ts 글 색 갈래', () => {
  const COLOR_PROPS = /^(?:color|background|background-color|border|border-color|border-top|border-left|border-left-color|border-top-color|outline|outline-color|fill|stroke)$/;
  it('styles.css의 직접 색 값 규칙이 모두 표(DIRECT)에 있다 — 표 밖 새 값이면 짝을 셈해 더한다', () => {
    const found: string[] = [];
    for (const r of RULES) {
      if (r.sel === ':root' || r.sel === LIGHT_ROOT) continue;
      for (const [k, v] of r.decls) if (COLOR_PROPS.test(k) && /#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(v)) found.push(`${r.media ? `${r.media} ` : ''}${r.sel}|${k}`);
    }
    say(`\n## DIRECT\n${[...new Set(found)].sort().join('\n')}`);
    expect([...new Set(found)].sort()).toEqual(Object.keys(DIRECT).sort());
    // 표의 짝 번호가 PAIRS에 있다
    const ids = new Set(PAIRS.map((p) => p.id));
    for (const v of Object.values(DIRECT)) for (const id of v.match(/\b[TUK]\d{2,3}\b/g) ?? []) expect(ids.has(id), id).toBe(true);
  });

  it('.ts의 글 색 값 갈래가 표(TS_COLORS)와 같다 — 새 직접 색이면 짝을 셈해 더한다', () => {
    const found = new Set<string>();
    for (const t of SRC.values()) for (const m of t.matchAll(/(?<![-\w])color\s*:\s*(var\(--[\w-]+(?:,\s*[^)]*)?\)|#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|inherit|currentColor)/g)) found.add(m[1]!);
    say(`\n## TS_COLORS\n${[...found].sort().join('\n')}`);
    expect([...found].sort()).toEqual([...TS_COLORS].sort());
  });
});
