// @vitest-environment jsdom
/**
 * 352차: 초점이 가려지지 않음(WCAG 2.2 2.4.11 Focus Not Obscured (Minimum)). 키보드 초점을 받은 칸이 앱이 만든 다른 내용(붙박이·떠 있는 띠·판·알림)에
 * 통째로 가리면 안 된다(일부만 가리면 통과, 사용자가 연 내용(메뉴·대화 상자)은 초점을 옮기지 않고 닫을 수 있으면 예외).
 *
 * 가) src/styles.css의 떠 있는 칸 규칙(position fixed·absolute·sticky 또는 z-index)과 .ts 안 CSS의 떠 있는 칸 수를 표(FLOAT·TS_FLOAT)와 견준다 —
 *     표 밖 새 규칙이 생기면 실패한다: 덮는 자리·밑에 깔리는 초점 칸·초점이 갈 때 굴려 보이는지를 보고 표에 더한다(표는 CHANGELOG 352차 절).
 * 나) 고친 셋 — (1) 초점이 든 명령행·팔레트는 시작 화면(명령행 입력 칸이 시작 화면 마지막 칸 다음 Tab 자리였다)·휴대폰 시트·측정 띠 위로(z),
 *     (2) 머리 줄(th)이 붙박이인 표의 줄·줄 안 초점 칸은 머리 줄보다 넉넉히 띄워 굴린다(scroll-margin — 브라우저는 굴림 칸 안이면 머리 줄 밑 칸도
 *     보이는 자리로 셈해 굴리지 않는다), (3) 알림이 초점 칸을 통째로 덮으면 알림 줄을 비킨다(dodgeToasts — 진짜 초점 사건·새 알림, 상자 크기는 가짜).
 * jsdom은 배치를 하지 않아 실제 화면의 겹침·굴림은 이 시험 밖이다(규칙 셈과 소스 근거만).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from '../../src/app/ui/dom';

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

const SRC = new Map(walk('src').map((f) => [f, read(f)]));

interface Rule {
  sel: string;
  media: string;
  decls: Map<string, string>;
}

/** 맨 위 쉼표로만 선택자를 가른다(:is(…)·[…] 안 쉼표는 그대로) — textspacing350과 같은 꼴 */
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
        const decls = new Map<string, string>();
        for (const d of buf.split(';')) {
          const i = d.indexOf(':');
          if (i > 0) decls.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
        }
        const media = stack.filter((s) => s.startsWith('@')).join(' ');
        for (const sel of splitSelectors(head)) out.push({ sel, media, decls });
      }
      buf = '';
    } else buf += ch;
  }
  return out;
}

const RULES = parseCss(read('src/styles.css'));
const NARROW = '@media (max-width: 759.98px)';
const key = (r: { sel: string; media: string }) => (r.media ? `${r.media} ${r.sel}` : r.sel);
const floating = (r: Rule) => /^(?:fixed|absolute|sticky)$/.test(r.decls.get('position') ?? '') || r.decls.has('z-index');

/** 선택자(·매체)의 선언 값 — 같은 선택자 규칙이 여럿이면 뒤의 것 */
function decl(sel: string, prop: string, media = ''): string | undefined {
  let v: string | undefined;
  for (const r of RULES) if (r.sel === sel && r.media === media && r.decls.has(prop)) v = r.decls.get(prop);
  return v;
}
const z = (sel: string, media = '') => Number(decl(sel, 'z-index', media));

/**
 * styles.css 떠 있는 칸 표(progress·CHANGELOG 352차 표와 같은 차례) — 판정: 없음(밑에 초점 칸 없음·겹침 없음) · 일부 · 예외(사용자가 엶·닫힘) ·
 * 고침(통째로 가리던 것을 352차가 고친 길) · 셈 밖(쓰는 곳 0)
 */
const FLOAT: Record<string, string> = {
  '#app.ribbon-overlay > .ribbon': '예외 — 좁거나 낮은 화면의 겹침 리본: 탭을 눌러 엶, Esc·바깥 누르기·명령 고르기로 닫힘',
  '.drawing canvas': '없음 — 도면 캔버스는 Tab 자리가 아니다(아래 「도면 캔버스」)',
  '.vp-controls': '셈 밖 — 쓰는 곳 0',
  '.navbar': '셈 밖 — 쓰는 곳 0',
  '.cmdline': '없음 — 덮는 것은 도면 캔버스. 덮이는 쪽은 시작 화면·시트 → 고침(.cmdline:focus-within)',
  '.cmd-suggest': '없음 — 치는 동안 명령행 위 도면에 뜨고 초점은 입력 칸 그대로',
  '.palette': '없음 — 데스크톱 옆 창은 흐름 안',
  '.palette-resize': '없음 — 도면 3px',
  'table.grid th': '고침 — 붙박이 머리 줄 밑 줄 칸(굴리지 않음): 지금 표는 단추 32px라 일부, 같은 꼴 .ts 표(.lf-def 22px)는 통째 → scroll-margin',
  '.start': '고침 — 불투명 시작 화면이 같은 작업 영역의 명령행 입력 칸(Tab 자리)·휴대폰 시트를 통째로 → 초점이 든 판을 위로',
  '.busy': '일부 — 반투명 막(비쳐 보임)과 가운데 상자, 열기 진행 동안만',
  '.toast-wrap': '고침 — 앱이 띄운 알림이 리본 오른쪽 단추·휴대폰 파일 탭을 통째로 → dodgeToasts',
  '.menu': '예외 — 누르기로 엶·Esc(다기능 그립 메뉴는 351차 Esc)',
  '.dialog-back': '예외 — 모달(초점은 대화 상자 안)',
  '.dyn': '셈 밖 — 쓰는 곳 0(동적 입력은 캔버스 그림)',
  [`${NARROW} .palette`]: '고침 — 높게 끈 아래 시트가 위로 밀린 명령행 입력 줄을 통째로 → 초점이 든 명령행을 위로',
  [`${NARROW} .palette-resize::before`]: '없음 — 손잡이 표지',
  'button.aci:hover': '없음 — 색 칸 윤곽선 겹침 차례',
  'button.aci.on': '없음 — 같음',
  '.ribbon-pop': '예외 — 접힌 리본 패널 팝업: 누르기로 엶·Esc',
  '.language-control-floating': '없음 — 붙일 머리가 없을 때만 떠 있음(앱은 제목 막대 안)',
  '.language-list': '예외 — 언어 목록: 누르기로 엶',
  '.mview-card': '고침 — 높게 끈 시트 위로 올라간 측정 띠가 시트 머리를 통째로 → 초점이 든 팔레트를 위로',
  '.mv-snap::before': '없음 — 알약 그림',
  // 779차: 낮은 화면의 지난 기록 줄 — 1px로 접어 화면 낭독기에만 남김(기록을 누르거나 F2로 펴면 흐름 안)
  '@media (max-height: 479.98px) .cmd-history:not(.expanded) > :not(:last-child)': '없음 — 보이지 않는 1px, 초점 칸 아님',
  '.cmdline:focus-within': '고침 자신(352차) — 초점이 든 동안만 시작 화면·시트·띠 위',
  '.palette:focus-within': '고침 자신(352차) — 같음',
  // 431차: 초점이 갈 때만 보이는 링크(그 밖에는 clip-path로 접힘) — 앱 판 위·알림·메뉴·대화 상자 밑(z 순서는 tests/app/bypass431)
  '.skip-link': '없음 — 본문으로 건너뛰기 링크: 초점이 든 동안만 왼쪽 위(응용프로그램 메뉴 단추 자리)에 보이고, 초점을 옮기면 접혀 그 단추를 덮지 않는다',
};

/** .ts 안 CSS의 떠 있는 칸(파일마다 position fixed·absolute·sticky 수) — progress 352차 T표 */
const TS_FLOAT: Record<string, number> = {
  // T2 블록 팔레트 창(사용자가 엶 — 닫기 단추·창 안 Esc·끌어 옮김)
  'src/app/blkcmds-palette.ts': 1,
  // T4 도면 비교 막대·설정 팝업(도면 캔버스 위)
  'src/app/compare-ui.ts': 2,
  // T1 디자인센터 창(사용자가 엶 — Ctrl+2로 초점을 옮기지 않고 닫음)
  'src/app/designcenter.ts': 1,
  // T6 빠른 특성(객체를 고르면 뜸 — Esc 선택 해제로 닫힘)
  'src/app/editcmds2-qp.ts': 1,
  // T7 도면층 필터 정의 표 머리 줄(sticky — scroll-margin으로 고침)
  'src/app/layerfilter-ui.ts': 1,
  // T9 도면층 변환·상태 표 머리 줄(sticky — 같은 규칙)
  'src/app/layertools-ui.ts': 1,
  // T8 관리자 목록 머리 줄(sticky — 같은 규칙)
  'src/app/mgr-ui.ts': 1,
  // 399차 팔레트의 도면층 수 알림 칸(화면 밖 1px — clip-path로 보이지 않아 아무것도 덮지 않는다)
  'src/app/ui/palettes.ts': 1,
  // 785차 도면 비교의 바뀐 것 목록 판(사용자가 엶 — 비교 막대 아래, 닫기·판 안 Esc)과 굴리는 칸 안에 놓는 줄(초점은 목록 칸 하나가 받아 덮이지 않는다)
  'src/app/comparelist-panel.ts': 2,
  // 783차 도면층 물량표 판(방 면적표 판과 같은 자리 · 여닫기)과 그 표의 머리 줄(sticky — scroll-margin), 눕힌 휴대폰에서 통째로 굴러가는 판의 제목 줄(sticky — scroll-padding-top 50px)
  'src/app/layerqty-panel.ts': 3,
  // 792차 표제란 표의 머리 줄(sticky — scroll-margin-top)과 그 규칙을 받는 줄 이름 열(가로로 굴려도 남는다 — 칸이 그만큼 비켜 굴린다: scroll-margin-inline-start)
  // 하나 더: 높은 화면에서 창 아래에 붙은 상태 글과 단추 줄(sticky). 그 밑의 칸으로 초점이 가면 그만큼 비켜 굴린다(scroll-padding-bottom 130px)
  // 801차: 배치 한꺼번에 만들기의 그림판(창 안에 겹쳐 놓은 그림과 번호 — 초점을 받지 않는다)과 만들 배치의 표 머리 줄
  'src/app/layoutset-ui.ts': 2,
  // 800차: 두 말 도면의 표 머리 줄과 아래 단추 줄(표제란 고치기와 같다 — 초점을 옮기면 비켜 굴린다)
  'src/app/wordset-ui.ts': 2,
  'src/app/titleset-ui.ts': 2,
  // 793차 여러 도면 점검: 높은 화면에서 창 아래에 붙은 상태 글과 단추 줄(위와 같다 — scroll-padding-bottom 110px)
  'src/app/checkset-ui.ts': 1,
  // 795차 보낼 묶음: 높은 화면에서 창 아래에 붙은 상태 글과 단추 줄(scroll-padding-bottom 130px)
  'src/app/sendset-ui.ts': 1,
  // 797차 모형에 든 도면: 그림판과 그 위의 테두리 그림(둘 다 초점 칸이 아니고, 굴리는 칸 안에 꼭 맞는다)
  'src/app/modelsheets-ui.ts': 1,
  // 794차 여러 도면 수량: 표의 머리 줄과 줄 이름 열(sticky — scroll-margin-top과 굴리는 칸의 scroll-padding), 높은 화면에서 창 아래에 붙은 상태 글과 단추 줄(scroll-padding-bottom 120px)
  'src/app/qtyset-ui.ts': 2,
  // 777차 방 면적표 판(사용자가 엶 — 도면 캔버스 위 오른쪽, 접기·닫기·판 안 Esc. 명령행과 휴대폰 카드는 도면 칸 밖이거나 옆으로 비킨다)
  // 782차 하나 더: 눕힌 휴대폰에서 통째로 굴러가는 판의 제목 줄(sticky). 그 밑의 칸으로 초점이 가면 제목 줄만큼 비켜 굴린다(scroll-padding-top 50px)
  'src/app/roompanel.ts': 2,
  // 802차 평면 치수 판(방 면적표 판과 같은 자리 — 접기 · 닫기 · 판 안 Esc)
  'src/app/plandim-ui.ts': 1,
  // 803차 점 번호 판(같은 자리 — 닫기 · 판 안 Esc)
  'src/app/pointset-ui.ts': 1,
  // 804차 배관 · 배선 수량 판(같은 자리 — 닫기 · 판 안 Esc)
  'src/app/runqty-ui.ts': 1,
  // 808차: 구름을 두를 자리의 그림 위에 겹친 네모와 번호(둘 다 숨김 — 초점을 받지 않는다)
  'src/app/revisepic.ts': 1,
  // 805차 지반 판(같은 자리 — 닫기 · 판 안 Esc)
  'src/app/terrain-ui.ts': 1,
  // T5 참조 편집 막대(도면 캔버스 위)
  'src/app/refedit-ui.ts': 1,
  // T3 글 편집기 틀·도구 막대·손잡이(사용자가 엶 — Esc로 끝)
  'src/app/textedit/style.ts': 3,
  // T10 속성 정의·구속 표 머리 줄(sticky — 같은 규칙)
  'src/app/util2-ui.ts': 1,
};

/** 머리 줄이 붙박이인 표(머리 줄 선택자 → scroll-margin 규칙의 표 선택자 · 넓힌 줄 높이 1.5배의 머리 줄 높이 px) */
const STICKY_HEAD: Record<string, { table: string; head: number }> = {
  // 11.5px × 1.5 + 위아래 4
  'table.grid th': { table: 'table.grid', head: 25.25 },
  // 12px × 1.5 + 3·3 + 아래 테두리 1
  '.ltx-table th': { table: '.ltx-table', head: 25 },
  '.u2-table th': { table: '.u2-table', head: 25 },
  // 12.5px × 1.5 + 3·3 + 아래 테두리 1
  '.mgr-list th': { table: '.mgr-list table', head: 25.75 },
  // 12px × 1.5 + 3·3
  '.lf-def th': { table: '.lf-def table', head: 24 },
  // 783차 도면층 물량표(.lq-table thead th — 줄마다의 이름도 th라 머리 줄만): 11.5px × 1.5 + 3·3 + 아래 테두리 1
  'thead th': { table: '.lq-table', head: 24.25 },
  // 792차 표제란 표(.ts-table — 줄 이름도 th라 top을 되돌림): 12.5px × 1.5 + 3·3 + 아래 테두리 1
  '.ts-table th': { table: '.ts-table', head: 25.75 },
  // 800차 두 말 도면의 표: 12.5px × 1.5 + 4·2 + 아래 테두리 1
  '.ws-table th': { table: '.ws-table', head: 27.75 },
  '.ls-table th': { table: '.ls-table', head: 25.75 },
  // 794차 여러 도면 수량의 표(.qs-table — 위와 같은 꼴): 한 줄이면 12.5px × 1.5 + 2·2 + 아래 테두리 1. 단위와 긴 이름으로 두세 줄이 되면 굴리는 칸의 scroll-padding 62px가 더 비킨다
  '.qs-table th': { table: '.qs-table', head: 23.75 },
};

describe('가) 떠 있는 칸 표(styles.css·.ts 안 CSS)', () => {
  it('셈이 비지 않는다(규칙·소스를 읽음)', () => {
    expect(RULES.length).toBeGreaterThan(500);
    expect(SRC.size).toBeGreaterThan(600);
  });

  it('styles.css의 떠 있는 칸 규칙이 모두 표에 있다 — 표 밖 새 규칙이면 덮는 자리·밑 초점 칸을 보고 표에 더한다', () => {
    const found = [...new Set(RULES.filter(floating).map(key))].sort();
    expect(found).toEqual(Object.keys(FLOAT).sort());
  });

  it('.ts 안 CSS의 떠 있는 칸 수가 표와 같다', () => {
    const got: Record<string, number> = {};
    for (const [f, s] of SRC) {
      const n = (s.match(/position\s*:\s*(?:fixed|absolute|sticky)\b/g) ?? []).length;
      if (n) got[f] = n;
    }
    expect(got).toEqual(TS_FLOAT);
  });

  it('셈 밖(쓰는 곳 0)·떠 있지 않은 언어 칸·도면 캔버스의 근거', () => {
    // .vp-controls·.navbar·.dyn: 그 class를 주는 곳이 없다(쓰는 곳이 생기면 판정을 다시)
    const cls = /(?:class(?:Name)?\s*[:=]\s*['"`][^'"`]*|classList\.(?:add|toggle)\(\s*['"`])\b(?:vp-controls|navbar|dyn)\b/;
    expect([...SRC.values(), read('index.html')].some((t) => cls.test(t))).toBe(false);
    // 언어 칸은 제목 막대(.titlebar)가 있으면 그 안에 붙고 떠 있는 꼴을 뗀다
    expect(read('src/app/i18n.ts')).toMatch(/const host = root\.querySelector\('\.titlebar, \.topbar, header'\);\s*if \(host\) \{ control\.element\.classList\.remove\('language-control-floating'\)/);
    // 도면 캔버스: view.ts는 tabindex를 주지 않는다 — Tab 자리가 아니라 초점 받은 칸이 아니다(앱 키 처리는 본문을 도면으로 받음)
    expect(/tab[iI]ndex/.test(read('src/app/view.ts'))).toBe(false);
  });
});

describe('나) 고친 셋', () => {
  it('(1) 초점이 든 명령행·팔레트는 시작 화면·시트·측정 띠 위, 진행 막·알림·메뉴·대화 상자 밑', () => {
    // 같은 쌓임 맥락: 작업 영역·도면 판(drawingHost)은 z-index가 없다 — 시작 화면·진행 막·명령행·측정 띠는 도면 판 자식, 팔레트는 작업 영역 자식
    expect(decl('.workspace', 'z-index')).toBeUndefined();
    expect(read('src/app/ui/shell.ts')).toContain("this.drawingHost = h('div', { style: 'position:relative;display:flex;flex:1;min-width:0' });");
    expect(read('src/app/ui/shell.ts')).toContain('this.drawingHost.append(this.start, this.busy);');
    expect(read('src/app/app.ts')).toContain('this.cmd = new CommandLine(drawingParent, {');
    // 시작 화면(6)이 명령행(4)·시트(5)를, 측정 띠(6)가 시트를 덮던 차례
    expect(z('.start')).toBeGreaterThan(Math.max(z('.cmdline'), z('.palette')));
    expect(z('.mview-card')).toBeGreaterThan(z('.palette'));
    for (const sel of ['.cmdline:focus-within', '.palette:focus-within']) {
      expect(z(sel), sel).toBeGreaterThan(Math.max(z('.start'), z('.mview-card'), z('.palette'), z('.cmdline')));
      expect(z(sel), sel).toBeLessThan(Math.min(z('.busy'), z('.toast-wrap'), z('.menu'), z('.dialog-back')));
    }
    // z-index가 듣도록 둘 다 자리 잡힌 칸(명령행 absolute, 팔레트 relative — 좁은 화면 absolute)
    expect(decl('.cmdline', 'position')).toBe('absolute');
    expect(decl('.palette', 'position')).toBe('relative');
    expect(decl('.palette', 'position', NARROW)).toBe('absolute');
  });

  it('(2) 머리 줄이 붙박이인 표는 모두 줄·줄 안 초점 칸을 머리 줄보다 넉넉히 띄워 굴린다', () => {
    const sticky = RULES.filter((r) => r.decls.get('position') === 'sticky').map((r) => r.sel);
    for (const s of SRC.values()) for (const m of s.matchAll(/([.\w-]+) th\s*\{[^}]*position:\s*sticky/g)) sticky.push(`${m[1]} th`);
    expect([...new Set(sticky)].sort()).toEqual(Object.keys(STICKY_HEAD).sort());
    const margin = RULES.filter((r) => r.decls.has('scroll-margin-top'));
    expect(margin.length).toBeGreaterThan(0);
    for (const [head, { table, head: h }] of Object.entries(STICKY_HEAD)) {
      const r = margin.find((x) => x.sel.startsWith(':is(') && splitSelectors(/^:is\((.*?)\) tbody /.exec(x.sel)?.[1] ?? '').includes(table));
      expect(r, `${head} → ${table}`).toBeDefined();
      expect(Number.parseFloat(r!.decls.get('scroll-margin-top')!), head).toBeGreaterThanOrEqual(h + 4);
      const kinds = splitSelectors(/ tbody :is\((.*)\)$/.exec(r!.sel)?.[1] ?? '');
      for (const k of ['tr', 'button', 'input', 'select']) expect(kinds, `${head} ${k}`).toContain(k);
    }
  });

  it('(3) 알림 줄을 비키는 규칙(.toast-wrap.low — 아래쪽)', () => {
    expect(decl('.toast-wrap.low', 'top')).toBe('auto');
    expect(decl('.toast-wrap.low', 'bottom')).toMatch(/^\d+px$/);
  });
});

describe('나) (3) 알림이 초점 칸을 통째로 덮으면 비킨다 — 진짜 초점 사건·새 알림(상자 크기는 가짜)', () => {
  const rect = (x: number, y: number, w: number, hh: number) =>
    ({ x, y, left: x, top: y, width: w, height: hh, right: x + w, bottom: y + hh, toJSON: () => ({}) }) as DOMRect;
  const boxes = new Map<Element, DOMRect>();
  const wrap = () => document.querySelector('.toast-wrap')!;
  /** 알림 상자: 위쪽은 top 76부터, 아래쪽(.low)은 화면 아래 600 위로 — 360×54, 사이 8 */
  const toastBox = (t: Element) => {
    const i = [...t.parentElement!.children].indexOf(t);
    return t.parentElement!.classList.contains('low') ? rect(824, 600 - i * 62, 360, 54) : rect(824, 76 + i * 62, 360, 54);
  };
  const button = (r: DOMRect | null) => {
    const b = document.createElement('button');
    document.body.append(b);
    if (r) boxes.set(b, r);
    return b;
  };

  beforeEach(() => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.classList.contains('toast')) return toastBox(this);
      return boxes.get(this) ?? rect(0, 0, 0, 0);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    boxes.clear();
    document.body.innerHTML = '';
  });

  it('초점이 본문이면 알림은 위 그대로', () => {
    toast('저장했습니다', 'info', 0);
    expect(wrap().classList.contains('low')).toBe(false);
  });

  it('위쪽 알림이 덮는 리본 단추로 초점이 오면 아래로, 아래쪽 알림이 덮는 칸으로 오면 위로, 덮지 않는 칸은 그대로', () => {
    toast('저장했습니다', 'info', 0);
    const ribbon = button(rect(900, 92, 40, 22));
    const status = button(rect(900, 610, 40, 22));
    const other = button(rect(10, 10, 30, 22));
    ribbon.focus();
    expect(document.activeElement).toBe(ribbon);
    expect(wrap().classList.contains('low')).toBe(true);
    other.focus();
    expect(wrap().classList.contains('low')).toBe(true);
    status.focus();
    expect(wrap().classList.contains('low')).toBe(false);
  });

  it('초점이 있는 칸 위로 새 알림이 뜨면 곧바로 비킨다(둘째 알림이 덮어도)', () => {
    const second = button(rect(900, 140, 40, 22));
    second.focus();
    toast('첫째', 'info', 0);
    expect(wrap().classList.contains('low')).toBe(false);
    toast('둘째', 'warn', 0);
    expect(wrap().classList.contains('low')).toBe(true);
  });

  it('일부만 덮으면(최소 기준 통과)·크기가 없으면(배치 없음)·알림 안 단추로 오면 그대로', () => {
    toast('새 버전', 'info', 0, { label: '새로 고침', run: () => {} });
    const edge = button(rect(1170, 92, 40, 22));
    edge.focus();
    expect(wrap().classList.contains('low')).toBe(false);
    button(null).focus();
    expect(wrap().classList.contains('low')).toBe(false);
    (wrap().querySelector('.toast-close') as HTMLButtonElement).focus();
    expect(wrap().classList.contains('low')).toBe(false);
  });

  it('알림이 모두 사라진 뒤 새 알림은 다시 위쪽에서', () => {
    const t = toast('저장했습니다', 'info', 0);
    button(rect(900, 92, 40, 22)).focus();
    expect(wrap().classList.contains('low')).toBe(true);
    t.remove();
    (document.activeElement as HTMLElement).blur();
    toast('다시', 'info', 0);
    expect(wrap().classList.contains('low')).toBe(false);
  });
});
