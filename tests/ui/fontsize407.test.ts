/**
 * 407차: 브라우저 글꼴 크기 설정 견딤(최소 글꼴 크기 16·20·24px·기본 글꼴 크기 크게).
 * 눈이 어두운 사용자는 브라우저 「최소 글꼴 크기」를 정한다(크롬 글꼴 맞춤 설정·파이어폭스) — px로 적은 글도 그보다 작으면 그 크기로 커지고,
 * 숫자 줄 높이(몸 `font: 12px/1.4`)도 따라 커진다. 확대(Ctrl +)와 달리 칸 크기(px)는 그대로다.
 *  (가) 높이를 px로 고정한 글 칸(height·line-height px)은 커진 줄 높이를 받지 못해 글이 위아래로 잘리거나(넘침 숨김·입력 칸) 이웃과 겹친다.
 *      src/styles.css·모듈 CSS(.ts 안 창 CSS)·인라인 style의 고정 px 높이 규칙을 모두 모아 표(TEXT·NOTEXT·SCROLL)와 견주고,
 *      글 칸마다 「줄 높이 배수 × max(글, 최소 글꼴) + 칸 안 위아래 여백·테두리」가 칸 높이를 넘는지 16·20·24px로 셈한다.
 *      407차가 고친 칸은 height를 그대로 두고 `min-height: min-content`를 더했다(글 높이가 height를 넘을 때만 칸이 는다 — height가 남아
 *      부모 flex·grid의 늘임(stretch)·% 높이 자식·손가락 매체 height가 그대로; min-content를 모르는 브라우저는 선언을 버려 지금과 같다).
 *      줄 높이 px 칸(도면층 필터 나무 줄·꼬리표)은 숫자 줄 높이 + min-height, 보기 띠 단추는 min-height 44px.
 *      기본 설정(최소 글꼴 없음)에서는 글 높이가 그 값 이하라 칸 크기가 그대로임을 셈으로 본다.
 *  (나) JS px 상수 자리 셈 — 주석 축척 메뉴는 끝 자리를 잰 높이로 창 안에 묶는다(소스 근거).
 *  (마) 휴대폰 보기 띠 단추(.vb-btn)는 이름이 커져도 아이콘이 24px 밑으로 줄지 않는다(남는 높이를 아이콘이 채움).
 * 셈 밖: 캔버스에 그린 글(도면 글·치수·동적 입력 — 설정을 따르지 않음), 코어·site-kit 안. jsdom은 배치를 하지 않아 실제 크롬 설정으로 보는 것은
 * 이 시험 밖이다(셈과 소스 근거만 — 표는 CHANGELOG 407차 절).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withoutComments } from '../srctext';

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

const SRC = new Map(walk('src/app').map((f) => [f, read(f)]));

/** .ts 안 CSS(forcedcolors385 꼴 — 코드 줄의 중괄호는 뺀다) */
const SEL_OK = /^(?:[\w\s.#>+~*,=\-[\]"']|::?[\w-]+(?:\((?:[^()]|\([^()]*\))*\))?)+$/;
function tsRules(): Rule[] {
  const out: Rule[] = [];
  for (const [file, text] of SRC) {
    const t = withoutComments(text);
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

/** 인라인 style(`h('select', { …, style: '…' })`) — 열쇠는 「태그.클래스 @ 파일」 */
function inlineRules(): Rule[] {
  const out: Rule[] = [];
  for (const [file, text] of SRC) {
    for (const m of text.matchAll(/h\(\s*'([a-z0-9]+)'\s*,\s*\{([^{}]*?)style:\s*'([^']*)'/g)) {
      const cls = /class:\s*'([^']*)'/.exec(m[2]!)?.[1]?.trim().split(/\s+/).join('.');
      out.push({ file, sel: `${m[1]}${cls ? `.${cls}` : ''} @ ${file}`, media: '', decls: declsOf(m[3]!) });
    }
  }
  return out;
}

const RULES = [...parseCss('src/styles.css', read('src/styles.css')), ...tsRules(), ...inlineRules()];

/** 글자 크기를 따라 커지지 않는 고정 길이(px, 또는 px와 env()만 든 calc — %·화면 단위·변수가 들면 아님) */
const fixedPx = (v: string | undefined): boolean =>
  !!v && (/^[\d.]+px$/.test(v) || (v.startsWith('calc(') && /\dpx/.test(v) && !/%|v[hw]|vmin|vmax|var\(|em/.test(v)));
const firstPx = (v: string): number => Number(/[\d.]+(?=px)/.exec(v)?.[0] ?? NaN);
const numeric = (v: string | undefined): boolean => !!v && /^[\d.]+$/.test(v);

/** 선택자·매체마다 마지막 선언(뒤 규칙이 앞 규칙을 덮는다) */
function lastDecl(sel: string, media: string, prop: string): string | undefined {
  let v: string | undefined;
  for (const r of RULES) if (r.sel === sel && r.media === media && r.decls.has(prop)) v = r.decls.get(prop);
  return v;
}
const HPROPS = ['height', 'max-height', 'line-height'] as const;

/** 고정 px 높이(height·max-height·line-height)를 지금 품은 선택자·매체 */
function fixedGroups(): { sel: string; media: string }[] {
  const seen = new Set<string>();
  const out: { sel: string; media: string }[] = [];
  for (const r of RULES) {
    const k = `${r.sel}\u0000${r.media}`;
    if (seen.has(k)) continue;
    seen.add(k);
    if (HPROPS.some((p) => fixedPx(lastDecl(r.sel, r.media, p)))) out.push({ sel: r.sel, media: r.media });
  }
  return out;
}

const COARSE = '@media (pointer: coarse)';
const PHONE = '@media (max-width: 767px)';
const NARROW480 = '@media (max-width: 480px)';

/** 글 칸 한 매체: 글자 크기(px — 칸 안에서 가장 큰 글)·줄 높이 배수·칸 안 위아래 여백과 테두리(less), line-height만 고정했던 칸은 그때의 줄 px */
interface Case {
  media: string;
  font: number;
  lh: number;
  less: number;
  line?: number;
}
const c = (media: string, font: number, lh: number, less: number, line?: number): Case => ({ media, font, lh, less, line });
/** 브라우저 기본 입력 글(font: inherit 없는 input·select — 기본 글꼴 크기 설정을 따른다)·줄 높이 normal */
const UA = 13.33;
const NORMAL = 1.2;

/** 글을 담는 고정 높이 칸 — 407차 앞 셈(16·20·24px)과 고친 뒤 기본 모양 셈의 근거 */
const TEXT: Record<string, Case[]> = {
  // 제목 막대(앱 이름 12px·응용프로그램 메뉴 「A」 13px, 아래 테두리 1 — 손가락·좁은 화면은 「A」 단추의 투명 테두리 5px 둘 더)
  '.titlebar': [c('', 13, 1.4, 1), c(COARSE, 13, 1.4, 11), c(PHONE, 13, 1.4, 11)],
  '.app-button': [c('', 13, 1.4, 0), c(COARSE, 13, 1.4, 10)],
  // 작은 리본 단추 이름(11.5px, 위아래 여백 2·2)
  '.rbtn-sm': [c('', 11.5, 1.4, 4), c(COARSE, 11.5, 1.4, 4)],
  '#app.ribbon-overlay > .ribbon .rbtn-sm': [c(COARSE, 11.5, 1.4, 4)],
  // 파일 탭 줄(넘침 숨김 — 위 여백 3 + 아래 테두리 1 + 탭 위 테두리 1; 손가락은 닫기 단추 36px가 더 높다)
  '.filetabs': [c('', 12, 1.4, 5), c(COARSE, 12, 1.4, 5)],
  // 배치 탭 줄(넘침 숨김 — 위 테두리 1 + 탭 위아래 여백 3·3 / 손가락 7·7)
  '.layouttabs': [c('', 12, 1.4, 7), c(COARSE, 12, 1.4, 15)],
  // 상태 막대(넘침 숨김 — 위 테두리 1; 홈 표시줄 자리 env는 높이와 아래 여백에 같이 더해진다)
  '.statusbar': [c('', 12, 1.4, 1), c(COARSE, 12, 1.4, 1)],
  // 팔레트 머리(탭 12px — 탭 위아래 여백 4·4 / 손가락 8·8 + 머리 아래 테두리 1 + 탭 둘레 1)
  '.palette-head': [c('', 12, 1.4, 10), c(COARSE, 12, 1.4, 18)],
  // 찾기 칸(input — 기본 13.33px, 손가락 16px)
  '.search': [c('', UA, NORMAL, 2), c(COARSE, 16, NORMAL, 2)],
  '.btn': [c('', 12, 1.4, 2)],
  // 대화 상자 입력 칸(font: inherit 없음 — 브라우저 기본 글)
  '.form-row select': [c('', UA, NORMAL, 2)],
  '.form-row input': [c('', UA, NORMAL, 2)],
  // 리본 속성 고르기(11.5px / 손가락 16px)
  '.rprop': [c('', 11.5, 1.4, 2), c(COARSE, 16, 1.4, 2)],
  '.rprop select': [c('', 11.5, 1.4, 2), c(COARSE, 16, 1.4, 2)],
  '.rprop button.rprop-color': [c('', 11.5, 1.4, 2), c(COARSE, 11.5, 1.4, 2)],
  // 특성 팔레트 고치기 칸(11.5px / 손가락 16px; textarea는 뒤 규칙이 height: auto)
  '.prop-row.edit input': [c('', 11.5, 1.4, 2), c(COARSE, 16, 1.4, 2)],
  '.prop-row.edit select': [c('', 11.5, 1.4, 2), c(COARSE, 16, 1.4, 2)],
  '.prop-color': [c('', 11.5, 1.4, 2)],
  // 도면층 표 고르기 칸(11px)·이름 고치기 칸(표 11.5px)
  '.cell-select': [c('', 11, 1.4, 2)],
  '.cell-input': [c('', 11.5, 1.4, 2)],
  ".colorpick input[type='text']": [c('', UA, NORMAL, 2)],
  // 입력 대화 상자 칸(12px / 손가락 16px; textarea는 뒤 규칙이 height: auto)
  '.form .form-row input': [c('', 12, 1.4, 2), c(COARSE, 16, 1.4, 2)],
  '.form .form-row select': [c('', 12, 1.4, 2), c(COARSE, 16, 1.4, 2)],
  // 「← 포트폴리오」 링크(480px 아래 줄 높이 32px — 글 12px)
  '.titlebar .portfolio-link': [c(NARROW480, 12, NORMAL, 0, 32)],
  // 휴대폰 보기 띠 단추: 이름(12px × 1.15) + 아이콘 최소 24 + 사이 1 + 위아래 여백 2·2
  '.vb-btn': [c('', 12, 1.15, 29)],
  // 휴대폰 보기 카드 칩(13px)·스냅 칩(12px)
  '.mv-chip': [c('', 13, 1.4, 2)],
  '.mv-snap': [c('', 12, 1.4, 0)],
  // 상태 막대 주석 축척 단추(12px)
  '.as-scale-btn': [c('', 12, 1.4, 0)],
  // 도면층 필터 나무 줄(12px — 대화 상자 몸 줄 높이 1.6; 전에는 줄 높이 20px + 위아래 여백 1·1)·꼬리표(10px — 전에는 줄 높이 14px)
  '.lf-node': [c('', 12, 1.6, 2, 20)],
  '.lf-node .tag': [c('', 10, 1.4, 2, 14)],
  '.lf-def select': [c('', 12, 1.4, 2)],
  '.lf-def input': [c('', 12, 1.4, 2)],
  '.lf-def button.mini': [c('', 11, 1.4, 2)],
  '.ltx-btn': [c('', 12, 1.4, 2)],
  '.mgr-row input[type=text]': [c('', 12, 1.4, 2)],
  '.mgr-row select': [c('', 12, 1.4, 2)],
  '.mgr-group > select': [c('', 12, 1.4, 2)],
  '.mgr-in': [c('', 12, 1.4, 2)],
  // 글 편집기 도구 띠(`font: 12px …` 줄임 꼴이라 줄 높이 normal)·좁은 꼴(32px)
  '.te-bar button': [c('', 12, NORMAL, 2)],
  '.te-bar select': [c('', 12, NORMAL, 2)],
  '.te-bar input': [c('', 12, NORMAL, 2)],
  '.te-bar.te-compact button': [c('', 12, NORMAL, 2)],
  '.te-bar.te-compact select': [c('', 12, NORMAL, 2)],
  '.te-bar.te-compact input': [c('', 12, NORMAL, 2)],
  '.u2 select': [c('', 12, 1.4, 2)],
  '.u2 input[type=text]': [c('', 12, 1.4, 2)],
  '.u2 input:not([type])': [c('', 12, 1.4, 2)],
  '.u2 textarea': [c('', 12, 1.4, 2)],
  '.u2 .btn': [c('', 12, 1.4, 2)],
  // 인라인 높이 26px 고르기 둘(font: inherit 없음 — 브라우저 기본 글)
  'select @ src/app/ui/palettes.ts': [c('', UA, NORMAL, 2)],
  'select @ src/app/textedit/palette.ts': [c('', UA, NORMAL, 2)],
};

/** 글 없는 고정 높이 칸(아이콘·견본·캔버스·구분선·막대·자리 띄움·화면 밖 알림) */
const NOTEXT: Record<string, string> = {
  // 778차 벽과 틈 설정의 켜고 끄는 네모(글은 옆 span)
  '.rm-check input': '켜고 끄는 네모',
  '.pd-panel input[type=checkbox]': '켜고 끄는 네모(802차 평면 치수 판)',
  '.pt-check input': '켜고 끄는 네모(803차 점 번호 판)',
  '.pt-head svg': '아이콘',
  '.pt-list .off svg': '아이콘',
  '.rq-line input[type=checkbox]': '켜고 끄는 네모(804차 배관 · 배선 수량 판)',
  '.rq-head svg': '아이콘',
  '.ev-wall svg': '벽의 작은 그림(819차): 글은 그 아래의 줄',
  '.tl-face svg': '타일을 나눌 면의 작은 그림(820차): 글은 그 아래의 줄',
  '.tn-head svg': '아이콘',
  '.rq-line .off svg': '아이콘',
  '.pd-head svg': '아이콘',
  // 777차 방 면적표 판의 접기·닫기·줄 지우기
  '.rm-head svg': '아이콘',
  '.rm-row svg': '아이콘',
  // 783차 도면층 물량표 판의 접기·닫기·다시 세기·줄 펴기와 색 견본
  '.cl-panel svg': '아이콘',
  '.lq-head svg': '아이콘',
  '.lq-set svg': '아이콘',
  '.lq-open svg': '아이콘',
  '.lq-table .sw': '색 견본',
  '.icon-btn': '아이콘 단추',
  '.rbtn-lg .ic': '아이콘',
  '.rbtn-sm .ic': '아이콘',
  '.layer-combo': '쓰는 곳 0(350차 표)',
  '.filetab .x': '닫기 아이콘 단추',
  '.navbar .icon-btn': '아이콘 단추',
  '.status-sep': '구분선',
  '.statusbar .icon-btn': '아이콘 단추',
  '.swatch': '색 견본',
  '.toggle': '도면층 켬·동결·잠금 아이콘',
  '.dropzone .big': '아이콘',
  '.btn .ic': '아이콘',
  '.recent .recent-del': '지우기 아이콘 단추',
  '.start-error-close': '닫기 아이콘 단추',
  '.bar': '진행 막대',
  '.toast-close': '닫기 아이콘 단추',
  '.menu button .ic': '아이콘',
  '.palette-resize': '크기 손잡이',
  '.palette-resize::before': '크기 손잡이 줄',
  '.colorpick input[type=\'color\']': '색 고르기',
  '.rprop .ic': '아이콘',
  '.form .form-row.check input': '확인란',
  '.layer-bar .icon-btn': '아이콘 단추',
  '.language-trigger': '언어 아이콘 단추(site-kit)',
  '.vb-btn.vb-more svg': '아이콘',
  '.viewbar.tightest .vb-btn svg': '아이콘',
  '.mv-kind::after': '꾸밈 줄',
  '.mv-chip svg': '아이콘',
  '.mv-close': '닫기 아이콘 단추',
  '#app.view-mode .layer-table .toggle': '도면층 아이콘',
  '.bp-item canvas': '블록 미리보기 캔버스',
  '.cmp-bar .sep': '구분선',
  '.cmp-bar .chip i': '색 견본',
  '.cmp-pop input[type=color]': '색 고르기',
  '.dc-item canvas': '미리보기 캔버스',
  '.dc-row .sw': '색 견본',
  '.dc-bottom canvas': '미리보기 캔버스',
  '.lf-node .ic': '아이콘',
  '.lf-bar-ic': '아이콘 단추',
  '.lf-def .colorcell .sw': '색 견본',
  '.lf-prev .sw': '색 견본',
  '.lst-sw': '색 견본',
  '.ltx-list .it .sw': '색 견본',
  '.mgr-prev': '미리보기 캔버스 칸',
  '.re-prev': '미리보기 캔버스 칸',
  '.re-bar .sep': '구분선',
  '.te-handle': '끌기 손잡이',
  'div @ src/app/util2-misc.ts': '자리 띄움(6px)',
  'div @ src/app/layerstate-ui.ts': '자리 띄움(6px)',
  'canvas @ src/app/dimstyle.ts': '미리보기 캔버스',
  'canvas @ src/app/textedit/styledlg.ts': '미리보기 캔버스',
  'div @ src/app/ui/palettes.ts': '화면 밖 알림 칸(1px — 화면 낭독기 몫)',
  'span.swatch @ src/app/ui/colorpick.ts': '색 견본',
  // 779차: 낮은 화면의 지난 기록 줄 — 화면 낭독기 몫의 1px. 보이는 글은 기록을 펴면(누르기·F2) 흐름 안의 제 높이
  '.cmd-history:not(.expanded) > :not(:last-child)': '화면 밖 기록 줄(1px — 화면 낭독기 몫)',
};

/** 굴려 보는 칸(max-height·height + overflow auto/scroll — 넘친 글은 굴려 본다): 값은 넘침을 정한 선택자(같은 것이면 '') */
const SCROLL: Record<string, string> = {
  '.cmd-history': '',
  '.polar-add-list': '',
  '.lt-list': '',
  '.as-list': '',
  '.cmp-list': '',
  // 799차: 점검의 옮길 도면층 · 글꼴 고르기 — 많으면 안에서 굴린다(고르기가 초점을 받아 키보드로도 굴러감)
  '.ck-picks': '',
  '.ck-cross ul': '',
  // 812차: 관로의 구간과 맨홀의 표 — 줄이 많으면 안에서 굴린다(구르는 자리가 초점을 받는다)
  'div.rq-scroll @ src/app/sewer-ui.ts': '',
  // 813차: 철근의 줄 — 위와 같다
  'div.rq-scroll @ src/app/rebar-ui.ts': '',
  // 802차: 평면 치수의 벽으로 볼 도면층(켜는 칸이 초점을 받아 키보드로도 굴러감)
  '.pd-layers': '',
  '.dc-bottom': '.dc-desc',
  '.lf-expr': '',
  '.lf-def': '',
  '.lf-prev': '',
  '.lf-grp .ltx-list': '.ltx-list',
  '.ltx-list': '',
  '.mgr-list': '',
  '.re-tree': '',
  '.et-tree': '',
  '.u2-list': '',
  'div.u2-list @ src/app/util2-blocks.ts': '.u2-list',
  'div.u2-list @ src/app/constraints.ts': '.u2-list',
  'div.ltx-list @ src/app/laytrans.ts': '.ltx-list',
  'div.ltx-list @ src/app/cadstandards.ts': '.ltx-list',
  'div.ltx-list @ src/app/layerstate-ui.ts': '.ltx-list',
};

const MINS = [16, 20, 24] as const;

/** 같은 요소에 min-height: min-content를 주는 다른(더 넓은) 선택자 — 손가락 겹침 리본의 작은 단추는 .rbtn-sm 규칙이 준다 */
const MINVIA: Record<string, string> = {
  '#app.ribbon-overlay > .ribbon .rbtn-sm': '.rbtn-sm',
};

/** 한 칸 한 매체의 판정: 어김 글 목록과 기본 모양이 바뀐 글 목록 */
function judge(sel: string, k: Case): { bad: string[]; look: string[] } {
  const bad: string[] = [];
  const look: string[] = [];
  const get = (p: string) => lastDecl(sel, k.media, p) ?? (k.media ? lastDecl(sel, '', p) : undefined);
  const lhv = get('line-height');
  const hv = get('height');
  const mh = get('min-height');
  const at = k.media ? ` ${k.media}` : '';
  if (fixedPx(lhv)) {
    // 줄 높이만 px: 글이 그보다 커지면 줄끼리 겹친다
    for (const m of MINS) {
      const need = NORMAL * Math.max(k.font, m);
      if (need > firstPx(lhv!)) bad.push(`${sel}${at} — 최소 글꼴 ${m}px: 글 ${need.toFixed(1)}px > 줄 높이 ${lhv}`);
    }
    return { bad, look };
  }
  if (numeric(lhv) && k.line !== undefined && Math.abs(Number(lhv) * k.font - k.line) > 0.01 && !fixedPx(mh))
    look.push(`${sel}${at} — 줄 높이 ${lhv} × ${k.font}px ≠ 옛 줄 ${k.line}px`);
  if (fixedPx(hv)) {
    const grow = get('min-height') ?? (MINVIA[sel] ? lastDecl(MINVIA[sel]!, '', 'min-height') : undefined);
    if (grow === 'min-content') {
      // height는 그대로(늘임·자리·% 자식 그대로) — 글 높이가 height를 넘을 때만 칸이 는다. 기본 설정에서는 글 높이 ≤ height라 같은 크기
      const base = k.lh * k.font + k.less;
      if (base > firstPx(hv!) + 0.01) look.push(`${sel}${at} — 기본 글 높이 ${base.toFixed(1)}px > height ${hv} (기본 모양이 바뀐다)`);
      return { bad, look };
    }
    for (const m of MINS) {
      const need = k.lh * Math.max(k.font, m) + k.less;
      if (need > firstPx(hv!) + 0.01) bad.push(`${sel}${at} — 최소 글꼴 ${m}px: 필요 ${need.toFixed(1)}px > 높이 ${hv}`);
    }
    return { bad, look };
  }
  if (fixedPx(mh)) {
    // 칸이 글에 맞춰 는다 — 기본 설정에서는 글 높이가 그 값 이하라 칸 크기가 그대로
    const base = k.lh * k.font + k.less;
    if (base > firstPx(mh!) + 0.01) look.push(`${sel}${at} — 기본 글 높이 ${base.toFixed(1)}px > min-height ${mh} (기본 모양이 바뀐다)`);
    return { bad, look };
  }
  if (numeric(lhv)) return { bad, look };
  look.push(`${sel}${at} — 높이 선언이 없음(표를 다시)`);
  return { bad, look };
}

describe('407차 브라우저 글꼴 크기 설정 — (가) 고정 px 높이 글 칸', () => {
  it('셈이 비지 않는다(규칙을 읽음)', () => {
    expect(RULES.length).toBeGreaterThan(1500);
    expect(lastDecl('body', '', 'font')).toBe('12px/1.4 var(--font)');
    expect(RULES.some((r) => r.file.endsWith('.ts') && r.sel === '.ltx-list')).toBe(true);
    expect(RULES.some((r) => r.sel === 'select @ src/app/ui/palettes.ts')).toBe(true);
  });

  it('고정 px 높이 규칙이 모두 표에 있다 — 표 밖 새 규칙이면 글을 담는지 보고 TEXT(셈)·NOTEXT·SCROLL에 더한다', () => {
    const known = new Set([...Object.keys(TEXT), ...Object.keys(NOTEXT), ...Object.keys(SCROLL)]);
    const unknown = fixedGroups()
      .filter((g) => !known.has(g.sel))
      .map((g) => `${g.sel}${g.media ? ` ${g.media}` : ''}`);
    expect(unknown).toEqual([]);
    // 글 칸의 고정 높이 매체는 모두 셈 줄이 있다
    const missing = fixedGroups()
      .filter((g) => TEXT[g.sel] && !TEXT[g.sel]!.some((k) => k.media === g.media))
      .map((g) => `${g.sel} ${g.media || '(기본)'}`);
    expect(missing).toEqual([]);
    // 표의 선택자는 모두 CSS에 있다(낡은 줄 없음)
    const stale = [...known].filter((s) => !RULES.some((r) => r.sel === s));
    expect(stale).toEqual([]);
  });

  it('글 칸이 최소 글꼴 16·20·24px에서 잘리거나 겹치지 않는다(어긴 것 목록 전체)', () => {
    const bad = Object.entries(TEXT).flatMap(([sel, cases]) => cases.flatMap((k) => judge(sel, k).bad));
    expect(bad).toEqual([]);
  });

  it('고친 칸은 기본 설정(최소 글꼴 없음)에서 크기가 그대로다 — 글 높이 ≤ min-height, 숫자 줄 높이 × 글 = 옛 줄 px', () => {
    const look = Object.entries(TEXT).flatMap(([sel, cases]) => cases.flatMap((k) => judge(sel, k).look));
    expect(look).toEqual([]);
  });

  it('굴려 보는 칸은 넘침이 auto·scroll이다', () => {
    const bad: string[] = [];
    for (const [sel, via] of Object.entries(SCROLL)) {
      const s = via || sel;
      const ok = RULES.some((r) => r.sel === s && /^(auto|scroll)$/.test(r.decls.get('overflow-y') ?? r.decls.get('overflow') ?? ''));
      if (!ok) bad.push(`${sel} — ${s}에 overflow auto·scroll 없음`);
    }
    expect(bad).toEqual([]);
  });
});

describe('407차 — (마) 휴대폰 보기 띠 단추 아이콘·(나) JS px 자리 셈', () => {
  it('보기 띠 단추는 이름이 커져도 아이콘이 24px 밑으로 줄지 않고, 기본 설정 아이콘 크기는 그대로다', () => {
    const bad: string[] = [];
    if (lastDecl('.vb-btn', '', 'height')) bad.push(`.vb-btn 고정 높이 ${lastDecl('.vb-btn', '', 'height')} — 이름이 커지면 아이콘이 줄어든다`);
    if (lastDecl('.vb-btn', '', 'min-height') !== '44px') bad.push('.vb-btn min-height 44px 없음(누르는 높이)');
    const svg = '.vb-btn:not(.vb-more) svg';
    if (lastDecl(svg, '', 'flex') !== '1 1 0') bad.push(`${svg} flex 1 1 0 없음(남는 높이를 아이콘이 채움)`);
    if (lastDecl(svg, '', 'min-height') !== '24px') bad.push(`${svg} min-height 24px 없음`);
    // 기본 설정: 단추 44 − 여백 4 − 사이 1 − 이름(12·11.5·10.5px × 1.15) = 옛 아이콘(높이 100%가 줄어든 값) 그대로, 24 이상
    for (const f of [12, 11.5, 10.5]) {
      const icon = 44 - 4 - 1 - f * 1.15;
      if (icon < 24) bad.push(`기본 이름 ${f}px에서 아이콘 ${icon.toFixed(1)}px < 24`);
    }
    // 가장 좁은 꼴(아이콘 24 고정)은 그대로 더 구체적인 규칙이 이긴다
    if (lastDecl('.viewbar.tightest .vb-btn svg', '', 'height') !== '24px') bad.push('가장 좁은 꼴 아이콘 24px 규칙 없음');
    expect(bad).toEqual([]);
  });

  it('주석 축척 메뉴는 항목 30px 어림 뒤 잰 높이로 창 안에 묶고 넘치면 굴린다(측정 자리 — 통과)', () => {
    const src = read('src/app/annoscale-status.ts');
    expect(src).toMatch(/const r = m\.getBoundingClientRect\(\);\s*m\.style\.top = `\$\{Math\.max\(4, Math\.min\(y, window\.innerHeight - r\.height - 4\)\)\}px`;/);
    expect(src).toMatch(/\.menu\.as-menu \{ max-height: calc\(100vh - 8px\); overflow-y: auto; \}/);
  });
});
