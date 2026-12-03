/**
 * 433차: 화면 방향 감사(WCAG 1.3.4 Orientation — NC 311·STEP 322·SKP 325차와 같은 주제). 표는 docs/CHANGELOG.md 433차 절.
 * 휠체어에 태블릿을 붙여 쓰거나 기기를 한 방향으로만 둘 수 있는 사람은 화면을 돌릴 수 없다 — 세로·가로 어느 쪽에서도 핵심 일
 * (도면 열기·캔버스·명령행·리본/휴대폰 보기 막대·팔레트·측정)이 닿아야 한다.
 * 가) 방향 잠금 0: 매니페스트 orientation·viewport·screen.orientation(lock)·lockOrientation·orientationchange, 「가로로 돌리세요」 꼴 안내 글
 *     (매니페스트·index.html·src 셈은 390차 wcag22new390 다)와 겹친다 — 여기는 viewport 글·안내 글을 더 본다).
 * 나) 방향 질의 0: @media (orientation·aspect-ratio)·matchMedia('(orientation' 0, 앱이 쓰는 matchMedia 질의가 표(MEDIA_QUERIES)와 같고,
 *     높이 질의(낮은 창 — 가로로 눕힌 휴대폰) 덩이는 칸을 숨기지 않고 줄이기만 한다.
 * 다) 휴대폰 세로(360×740·390×844·430×932)와 돌린 가로(740×360·844×390·932×430), 태블릿 768×1024·1024×768: styles.css 선언을 매체 조건
 *     (폭·높이·손가락 기기)으로 골라 센 작업 영역(캔버스)·명령행 위 캔버스·팔레트 목록 높이 — jsdom은 배치를 하지 않으므로 CSS 규칙으로 센다
 *     (손가락 기기, 안전 영역 0, 명령행 기록 칸은 최대 높이). 캔버스가 0에 가깝거나(120px 밑) 명령행 위 캔버스가 60px 밑이면, 팔레트 목록이
 *     손가락 줄(44px) 밑이거나 가로가 같은 크기 세로보다(96px까지) 목록을 잃으면 어김.
 *     433차가 고침: 폭 760 밑·높이 480 밑(가로로 눕힌 작은 휴대폰)의 아래 시트는 작업 영역의 비율(1/4·1/2·4/5)이라 작업 영역 164~189px에서
 *     손잡이·머리만 남고 목록이 0~40px이었다(세로에서 고른 1/4로 돌리면 0) → 시트 최소 높이 = 손잡이 14 + 테두리 1 + 머리 40 + 목록 96.
 * 라) 태블릿 두 방향은 배치 클래스·걸리는 CSS 덩이가 같고, 휴대폰 두 방향은 모두 겹침 배치(처음 보기 모드 판단이 같다 — 돌려도 다시 정하지 않음).
 * 앱을 세우지 않는다(소스 글과 layout.ts 순수 함수만) — 파일 끝에 비울 시계·되돌릴 전역이 없다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { layoutClasses, ribbonOverlay } from '../../src/app/ui/layout';

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(join(ROOT, dir))) {
    const p = `${dir}/${n}`;
    if (statSync(join(ROOT, p)).isDirectory()) walk(p, out);
    else if (/\.(?:ts|css)$/.test(p)) out.push(p);
  }
  return out;
}

const SRC = new Map(walk('src').map((f) => [f, read(f)]));

// ---------------------------------------------------------------------------
// styles.css 규칙과 매체 조건
// ---------------------------------------------------------------------------

interface Rule {
  sel: string;
  /** 둘러싼 @media 머리(바깥부터) */
  media: string[];
  decls: Map<string, string>;
}

/** 맨 위(괄호 밖)에서만 sep로 가른다 */
function topSplit(s: string, sep: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (ch === sep && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  out.push(cur.trim());
  return out;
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
      // @media 안 규칙만(@keyframes 등 다른 at 규칙 안은 셈 밖)
      if (!head.startsWith('@') && stack.every((s) => s.startsWith('@media'))) {
        const decls = new Map<string, string>();
        for (const d of buf.split(';')) {
          const i = d.indexOf(':');
          if (i > 0) decls.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
        }
        for (const sel of topSplit(head, ',').filter(Boolean)) out.push({ sel, media: [...stack], decls });
      }
      buf = '';
    } else buf += ch;
  }
  return out;
}

const RULES = parseCss(read('src/styles.css'));

interface Vp {
  w: number;
  h: number;
}

/** 매체 조건 하나: 폭·높이와 손가락 기기만 참이 될 수 있다(print·prefers-*·forced-colors·display-mode는 보통 브라우저 탭에서 아님) */
function cond(c: string, vp: Vp): boolean {
  const m = /^\((min|max)-(width|height):\s*([\d.]+)px\)$/.exec(c);
  if (m) {
    const v = m[2] === 'width' ? vp.w : vp.h;
    return m[1] === 'min' ? v >= Number(m[3]) : v <= Number(m[3]);
  }
  return c === '(pointer: coarse)';
}

const mediaOn = (media: readonly string[], vp: Vp): boolean =>
  media.every((m) =>
    topSplit(m.replace(/^@media\s*/, ''), ',').some((alt) =>
      alt
        .split(/\s+and\s+/)
        .map((c) => c.trim())
        .every((c) => cond(c, vp)),
    ),
  );

/** 그 창에서 sel의 prop — 같은 선택자 규칙이 여럿 걸리면 뒤의 것(같은 구체성) */
function decl(sel: string, prop: string, vp: Vp): string | undefined {
  let v: string | undefined;
  for (const r of RULES) if (r.sel === sel && r.decls.has(prop) && mediaOn(r.media, vp)) v = r.decls.get(prop);
  return v;
}

/** 길이 셈: px·%(base에 대한)·calc(+ −)·min·max·var(vars 또는 기본값)·env(안전 영역 — 기본값 0) */
function len(v: string, base: number, vars: Record<string, number> = {}): number {
  const s = v.trim();
  const fn = /^(min|max|calc|var|env)\((.*)\)$/.exec(s);
  if (fn) {
    const args = topSplit(fn[2]!, ',');
    if (fn[1] === 'min') return Math.min(...args.map((a) => len(a, base, vars)));
    if (fn[1] === 'max') return Math.max(...args.map((a) => len(a, base, vars)));
    if (fn[1] === 'var') return args[0]! in vars ? vars[args[0]!]! : len(args.slice(1).join(', ') || '0px', base, vars);
    if (fn[1] === 'env') return len(args.slice(1).join(', ') || '0px', base, vars);
    let sum = 0;
    let depth = 0;
    let cur = '';
    let sign = 1;
    const body = fn[2]!;
    for (let i = 0; i < body.length; i++) {
      const ch = body[i]!;
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (depth === 0 && (ch === '+' || ch === '-') && body[i - 1] === ' ' && body[i + 1] === ' ') {
        sum += sign * len(cur, base, vars);
        cur = '';
        sign = ch === '+' ? 1 : -1;
      } else cur += ch;
    }
    return sum + sign * len(cur, base, vars);
  }
  const n = /^(-?[\d.]+)(px|%)$/.exec(s);
  if (n) return n[2] === 'px' ? Number(n[1]) : (Number(n[1]) / 100) * base;
  if (s === '0') return 0;
  throw new Error(`셀 수 없는 길이: ${v}`);
}

function need(sel: string, prop: string, vp: Vp): string {
  const v = decl(sel, prop, vp);
  if (v === undefined) throw new Error(`${sel} { ${prop} } 없음(${vp.w}x${vp.h})`);
  return v;
}
const pxOf = (sel: string, prop: string, vp: Vp, base = 0, vars: Record<string, number> = {}): number => len(need(sel, prop, vp), base, vars);
/** 테두리 줄임 글(「1px solid …」)의 굵기 */
const edge = (v: string | undefined): number => (v ? len(topSplit(v, ' ').filter(Boolean)[0]!, 0) : 0);
/** 안쪽 여백 줄임 글 → 위·오른쪽·아래·왼쪽 */
function box(v: string | undefined): [number, number, number, number] {
  const p = topSplit(v ?? '0', ' ')
    .filter(Boolean)
    .map((x) => len(x, 0));
  const t = p[0] ?? 0;
  const r = p[1] ?? t;
  return [t, r, p[2] ?? t, p[3] ?? r];
}

// ---------------------------------------------------------------------------
// 크기 셈
// ---------------------------------------------------------------------------

/** html, body { font: 12px/1.4 } */
const FONT = 12;
const LH = 1.4;
/** 줄 높이 normal 어림(명령행 입력 칸) */
const NORMAL = 1.2;
/** 아래 시트 손잡이 누름 크기(palettes.ts nextSize — 1/4 → 1/2 → 4/5) */
const FRACTIONS = [0.25, 0.5, 0.8];
const CANVAS_MIN = 120;
const CMD_ABOVE_MIN = 60;
const LIST_ROW = 44;
const LIST_MIN = 96;

type Mode = 'edit' | 'view';
interface Size {
  /** 작업 영역 밖 줄 높이 합 */
  rows: number;
  /** 작업 영역(그리기 캔버스) 높이 */
  ws: number;
  /** 편집 화면: 명령행 위로 보이는 캔버스 높이 */
  cmdAbove: number | null;
  /** 팔레트 목록(몸) 높이 — 시트면 크기 셋마다, 옆 창이면 같은 값 셋 */
  lists: number[];
  sheet: boolean;
}

function size(vp: Vp, mode: Mode): Size {
  let rows = pxOf('.titlebar', 'height', vp) + pxOf('.filetabs', 'height', vp);
  if (mode === 'edit') {
    const [pt, , pb] = box(decl('.ribbon-tab', 'padding', vp));
    const tabs = pt + pb + edge(decl('.ribbon-tab', 'border-top', vp)) + FONT * LH;
    let ribbon = 0;
    if (!ribbonOverlay(vp.w, vp.h)) {
      // 넓은 리본: 최소 높이와 큰 단추 + 패널 이름 + 위 여백·아래 테두리 가운데 큰 것
      const [tt, , tb] = box(decl('.rpanel-title', 'padding', vp));
      const title = tt + tb + pxOf('.rpanel-title', 'font-size', vp) * LH;
      const [rt] = box(decl('.ribbon', 'padding', vp));
      ribbon = Math.max(pxOf('.ribbon', 'min-height', vp), pxOf('.rbtn-lg', 'min-height', vp) + title + rt + edge(decl('.ribbon', 'border-bottom', vp)));
    } else if (decl('#app.ribbon-overlay > .ribbon', 'position', vp) !== 'absolute') throw new Error('겹침 리본이 절대 위치가 아님');
    rows += tabs + ribbon + pxOf('.layouttabs', 'height', vp) + pxOf('.statusbar', 'height', vp);
  } else {
    const [vt, , vb] = box(decl('#app.view-mode > .viewbar', 'padding', vp));
    rows += pxOf('.vb-btn', 'min-height', vp) + vt + vb + edge(decl('#app.view-mode > .viewbar', 'border-bottom', vp)) + pxOf('#app.view-mode > .layouttabs', 'min-height', vp);
  }
  const ws = vp.h - rows;
  let cmdAbove: number | null = null;
  if (mode === 'edit') {
    const [ct, , cb] = box(decl('.cmd-row', 'padding', vp));
    const input = len(decl('.cmd-input', 'font-size', vp) ?? `${FONT}px`, 0) * NORMAL;
    const cmd = pxOf('.cmd-history', 'max-height', vp) + ct + cb + input + 2 * edge(decl('.cmdline', 'border', vp));
    cmdAbove = ws - cmd - pxOf('.cmdline', 'bottom', vp);
  }
  const head = pxOf('.palette-head', 'height', vp);
  const sheet = decl('.palette', 'position', vp) === 'absolute';
  const lists = FRACTIONS.map((f) => {
    // 옆 창: 작업 영역 높이에서 머리를 뺀 몸(.palette-body가 굴림 상자)
    if (!sheet) return ws - head;
    const vars = { '--sheet-h': f * ws, '--kb-lift': 0 };
    const hgt = Math.min(pxOf('.palette', 'height', vp, ws, vars), pxOf('.palette', 'max-height', vp, ws, vars));
    const min = decl('.palette', 'min-height', vp);
    const used = Math.max(hgt, min ? len(min, ws, vars) : 0);
    return Math.max(0, used - pxOf('.palette', 'padding-top', vp) - edge(decl('.palette', 'border-top', vp)) - head);
  });
  return { rows, ws, cmdAbove, lists, sheet };
}

/** 휴대폰 세로 크기(돌리면 가로) */
const PHONES: [number, number][] = [
  [360, 740],
  [390, 844],
  [430, 932],
];
/** 태블릿 세로 크기 */
const TABLETS: [number, number][] = [[768, 1024]];

// ---------------------------------------------------------------------------
// 가) 방향 잠금
// ---------------------------------------------------------------------------

/** 「기기를 가로로 돌리세요」·「세로 모드로 보세요」 꼴 원문(사전 값은 원문의 번역이라 원문만 센다) */
const ROTATE = /(?:기기|화면|휴대폰|태블릿|폰)(?:을|를) (?:가로|세로)(?:로|방향으로) (?:돌|눕|세우)|(?:가로|세로) (?:모드|방향|화면)(?:으로|로|에서만) (?:돌|바꾸|보|쓰)/;

describe('가) 방향 잠금', () => {
  it('매니페스트·viewport·src가 화면 방향을 잠그지 않고 「돌리세요」 안내가 없다', () => {
    const fails: string[] = [];
    const manifest = JSON.parse(read('public/manifest.webmanifest')) as Record<string, unknown>;
    if ('orientation' in manifest) fails.push(`매니페스트 orientation ${String(manifest.orientation)}`);
    const html = read('index.html');
    if (/orientation/i.test(html)) fails.push('index.html에 orientation');
    // 방향·확대 잠금(user-scalable=no·maximum-scale) 없는 viewport
    const viewport = /<meta name="viewport" content="([^"]*)"/.exec(html)?.[1];
    if (viewport !== 'width=device-width, initial-scale=1, viewport-fit=cover') fails.push(`viewport ${viewport}`);
    for (const [f, s] of SRC) {
      if (/screen\.orientation|orientation\.lock|lockOrientation|orientationchange/.test(s)) fails.push(`${f}: 방향 잠금·방향 사건`);
      const code = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
      const m = ROTATE.exec(code);
      if (m) fails.push(`${f}: 돌리라는 안내 「${m[0]}」`);
    }
    expect(fails).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 방향 질의
// ---------------------------------------------------------------------------

/** 앱이 쓰는 matchMedia 질의(파일: 질의) — 새 질의는 방향에 따라 칸을 숨기는지 보고 더한다 */
const MEDIA_QUERIES = [
  'src/app/ui/dom.ts: (display-mode: standalone)',
  'src/app/ui/dom.ts: print',
  'src/app/ui/mobileview.ts: (pointer: coarse)',
  'src/app/ui/mobileview.ts: (pointer: coarse)',
  'src/app/view.ts: (resolution: ${window.devicePixelRatio || 1}dppx)',
];

describe('나) 방향 질의', () => {
  it('@media (orientation·aspect-ratio)·matchMedia 방향 질의 0, matchMedia 질의가 표와 같다', () => {
    const fails: string[] = [];
    let calls = 0;
    const queries: string[] = [];
    for (const [f, s] of SRC) {
      if (/@media[^{]*\(\s*(?:min-|max-)?(?:orientation|aspect-ratio)/.test(s)) fails.push(`${f}: @media 방향 질의`);
      if (/matchMedia\([^)]*orientation/.test(s)) fails.push(`${f}: matchMedia 방향 질의`);
      calls += (s.match(/matchMedia\(/g) ?? []).length;
      for (const m of s.matchAll(/matchMedia\(\s*(['`])(.*?)\1/g)) queries.push(`${f}: ${m[2]}`);
    }
    if (calls !== queries.length) fails.push(`글자 그대로가 아닌 matchMedia 질의 ${calls - queries.length}`);
    expect(fails).toEqual([]);
    expect(queries.sort()).toEqual([...MEDIA_QUERIES].sort());
  });

  it('높이 질의(낮은 창 — 가로로 눕힌 휴대폰) 덩이는 칸을 숨기지 않는다', () => {
    const short = RULES.filter((r) => r.media.some((m) => /(?:min|max)-height/.test(m)));
    expect(short.length).toBeGreaterThan(0);
    const hides = short.filter((r) => /^none/.test(r.decls.get('display') ?? '') || r.decls.get('visibility') === 'hidden').map((r) => `${r.media.join(' ')} ${r.sel}`);
    expect(hides).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 다) 휴대폰 가로·세로, 태블릿 두 방향 크기
// ---------------------------------------------------------------------------

describe('다) 크기 셈(CSS 규칙)', () => {
  it('보기 모드가 숨기는 줄(리본 탭·리본·상태 막대·명령행)은 셈에서 빠진다', () => {
    for (const sel of ['#app.view-mode > .ribbon-tabs', '#app.view-mode > .ribbon', '#app.view-mode > .statusbar', '#app.view-mode .cmdline'])
      expect(decl(sel, 'display', { w: 390, h: 844 }), sel).toBe('none !important');
  });

  it('캔버스·명령행 위 캔버스가 0에 가깝지 않고, 팔레트 목록이 손가락 줄 이상이며 가로가 세로보다(96px까지) 목록을 잃지 않는다', () => {
    const fails: string[] = [];
    const table: string[] = [];
    for (const [w, h] of [...PHONES, ...TABLETS]) {
      for (const mode of ['edit', 'view'] as const) {
        const port = size({ w, h }, mode);
        const land = size({ w: h, h: w }, mode);
        for (const [name, s] of [
          [`${w}x${h}`, port],
          [`${h}x${w}`, land],
        ] as const) {
          table.push(
            `${name} ${mode}: 줄 ${s.rows.toFixed(1)} · 작업 영역 ${s.ws.toFixed(1)} · 명령행 위 ${s.cmdAbove?.toFixed(1) ?? '-'} · ${s.sheet ? '시트' : '옆 창'} 목록 ${s.lists.map((x) => x.toFixed(1)).join('/')}`,
          );
          if (s.ws < CANVAS_MIN) fails.push(`${name} ${mode}: 작업 영역 ${s.ws.toFixed(1)}px < ${CANVAS_MIN}`);
          if (s.cmdAbove !== null && s.cmdAbove < CMD_ABOVE_MIN) fails.push(`${name} ${mode}: 명령행 위 캔버스 ${s.cmdAbove.toFixed(1)}px < ${CMD_ABOVE_MIN}`);
          s.lists.forEach((x, i) => {
            if (x < LIST_ROW) fails.push(`${name} ${mode} 크기 ${FRACTIONS[i]}: 팔레트 목록 ${x.toFixed(1)}px < ${LIST_ROW}`);
          });
        }
        land.lists.forEach((x, i) => {
          const want = Math.min(LIST_MIN, port.lists[i]!);
          if (x + 0.01 < want) fails.push(`${h}x${w} ${mode} 크기 ${FRACTIONS[i]}: 가로 목록 ${x.toFixed(1)}px < ${want.toFixed(1)}(세로 ${port.lists[i]!.toFixed(1)}px, 96까지)`);
        });
      }
    }
    expect(fails, table.join('\n')).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 라) 두 방향 같은 꼴
// ---------------------------------------------------------------------------

describe('라) 두 방향 같은 꼴', () => {
  it('태블릿 두 방향은 배치 클래스·걸리는 CSS 덩이가 같고, 휴대폰 두 방향은 모두 겹침 배치(처음 보기 모드 판단이 같다)', () => {
    const fails: string[] = [];
    const on = (vp: Vp) => [...new Set(RULES.filter((r) => r.media.length && mediaOn(r.media, vp)).map((r) => r.media.join(' ')))].sort().join(' | ');
    for (const [w, h] of TABLETS) {
      if (layoutClasses(w, h).join() !== layoutClasses(h, w).join()) fails.push(`${w}x${h} / ${h}x${w}: 배치 클래스 ${layoutClasses(w, h).join()} / ${layoutClasses(h, w).join()}`);
      if (ribbonOverlay(w, h) || ribbonOverlay(h, w)) fails.push(`${w}x${h} 태블릿이 겹침 리본`);
      if (on({ w, h }) !== on({ w: h, h: w })) fails.push(`${w}x${h} / ${h}x${w}: 걸리는 CSS 덩이가 다름 — ${on({ w, h })} / ${on({ w: h, h: w })}`);
    }
    for (const [w, h] of PHONES) if (!ribbonOverlay(w, h) || !ribbonOverlay(h, w)) fails.push(`${w}x${h} 휴대폰: 한 방향만 겹침 배치(보기 모드 판단이 갈림)`);
    // 처음 보기 모드 판단은 이 겹침 배치(손가락 기기, 고른 적 없음)이고 처음 한 번만 — 돌려도 보기·편집 모드를 다시 정하지 않는다
    if (!/if \(stored\) return stored === 'view';\s*return ribbonOverlay\(width, height\);/.test(read('src/app/ui/mobileview.ts'))) fails.push('startInViewMode가 겹침 배치를 따르지 않음');
    const shell = read('src/app/ui/shell.ts');
    if ((shell.match(/startInViewMode\(/g) ?? []).length !== 1) fails.push('startInViewMode를 부르는 곳이 하나가 아님');
    // 돌리면(창 resize) 배치 클래스만 다시 붙인다
    if (!/window\.addEventListener\('resize', \(\) => \{\s*this\.applyLayout\(\);/.test(shell)) fails.push('resize에서 applyLayout을 부르지 않음');
    expect(fails).toEqual([]);
  });
});
