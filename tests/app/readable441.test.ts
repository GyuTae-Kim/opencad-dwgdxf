/**
 * 441차: 긴 글 읽기 꼴(WCAG 1.4.8 Visual Presentation — AAA라 판단 거리, NC 319·STEP 330차와 같은 주제).
 * 난독·저시력·인지 장애 사용자는 너무 긴 줄·빽빽한 줄 간격·양쪽 맞춤·문단 틈 없음에서 글을 놓친다. 앱을 띄우지 않고 소스(src/styles.css·index.html 머리 CSS·
 * .ts 창 CSS·인라인 style)와 사전(site/locales)만 읽어 셈한다 — jsdom은 배치를 하지 않아 실제 화면은 이 시험 밖이다(표는 CHANGELOG 441차 절).
 *  (가) 글 덩이 표(BLOCKS): 앱 UI에서 여러 줄로 이어지는 글 덩이마다 자리(선택자·파일)·글자 크기·줄 높이·넓은 화면(1920px)에서 칸의 최대 너비(px).
 *       값마다 소스 근거(ev — CSS 선언 글·소스 글)를 단언한다: 근거가 바뀌면 셈을 다시 하고 표를 고친다.
 *  (나) 줄 길이(em) = min(칸 너비 ÷ 글자 크기, 그 칸의 max-width, 다섯 언어 가운데 가장 긴 글). 라틴 0.5em·한글·한자·가나 1em이라 40em = 라틴 80자·CJK 40자.
 *       40em 넘음 = 판단 거리 「줄 김」(LONG — 표와 같아야), 60em(1.5배) 넘음 = 고칠 거리 — 그 칸만 max-width: 40em(FIXED441 다섯),
 *       모든 화면에 뜨는 공용 칸은 결정 거리(decide — 까닭과 함께). 글이 그때그때 다른 칸(text 없음)은 칸 너비를 위 한도로 센다.
 *  (다) 줄 간격: 여러 줄 글의 line-height 1.3 밑 = 고칠 거리(0이어야), 1.5 밑 = 판단 거리(LH — 표와 같아야). 한 줄 글은 셈 밖.
 *       문단 간격: 잇따르는 문단 사이 틈(px)이 줄 간격(px — 줄 높이 × 글자)의 1.5배 밑이면 판단 거리(PARA — 표와 같아야).
 *  (라) 맞춤: text-align: justify 0(src의 CSS·.ts와 index.html 모두).
 *  (마) 글자 키움 200%: 글 덩이 선택자에 한 줄(white-space: nowrap·pre) 0 — 칸 너비는 모두 min(…, 100%)·max-width라 가로로 밀지 않는다(근거 ev).
 *  (바) 앞·뒤 색 고르기는 테마(어두운·밝은 — theme406)·강제 색(forcedcolors385)이 지킨다 — 이 시험 밖.
 * 셈 밖: 엔진 워커·pdf.js 뷰어·site-kit 안, 사용자 문서 글(도면 안 글·도면층·블록 이름), 한 줄 단추·표 칸·라벨.
 *
 * (B) 441차 CI: 작업 단위 timeout-minutes로 끊긴 main 배포는 결론이 cancelled라 「Note a failed main deploy」(421차)의 failure 갈래에 들지 않고
 * 잇단 병합의 그룹 취소와 섞여 묻혔다(NC 319차 꼴). cancelled일 때만 작업 목록을 한 번 더 받아 사이트를 내는 작업이 제한에 30초 안으로 닿았으면 경고한다.
 * 단계 셸은 가짜 gh로 돌린다 — 작업 요약 파일은 시험이 만든 임시 폴더 안(공용 규칙 26번).
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

// ---------------------------------------------------------------------------
// CSS 읽기(textspacing350 꼴 — 맨 위 쉼표로 선택자를 가르고, 매체 조건 없는 규칙만 값으로 씀)
// ---------------------------------------------------------------------------

interface Rule {
  sel: string;
  media: string;
  decls: Map<string, string>;
}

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

type Sheet = 'styles' | 'index' | 'mgr';
const SHEETS: Record<Sheet, Rule[]> = {
  styles: parseCss(read('src/styles.css')),
  index: parseCss(/<style>([\s\S]*?)<\/style>/.exec(read('index.html'))?.[1] ?? ''),
  mgr: parseCss(/const STYLE = `([\s\S]*?)`;/.exec(read('src/app/mgr-ui.ts'))?.[1] ?? ''),
};

/** 매체 조건 없는 규칙에서 그 선택자가 받는 선언(뒤 규칙이 앞을 덮는다) */
function decl(sheet: Sheet, sel: string, prop: string): string | undefined {
  let v: string | undefined;
  for (const r of SHEETS[sheet]) if (!r.media && r.sel === sel && r.decls.has(prop)) v = r.decls.get(prop);
  return v;
}

// ---------------------------------------------------------------------------
// 사전 — 다섯 언어 가운데 가장 긴 글(em)
// ---------------------------------------------------------------------------

const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
const DICT = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>])) as Record<(typeof LANGS)[number], Record<string, string>>;
/** 한글 자모·한글·한자·가나·CJK 기호·전각 꼴은 1em, 나머지는 0.5em(태그는 뺌) */
const WIDE = /[ᄀ-ᇿ　-鿿가-힯＀-￯]/;
const em = (s: string): number => [...s.replace(/<[^>]+>/g, '')].reduce((a, c) => a + (WIDE.test(c) ? 1 : 0.5), 0);
function longest(key: string): { lang: string; em: number } {
  let best = { lang: 'ko', em: em(key) };
  for (const l of LANGS) {
    const v = DICT[l][key];
    if (v !== undefined && em(v) > best.em) best = { lang: l, em: em(v) };
  }
  return best;
}

// ---------------------------------------------------------------------------
// (가) 글 덩이 표
// ---------------------------------------------------------------------------

type Ev = { css: [Sheet, string, string, string] } | { file: string; re: RegExp };
interface Block {
  id: string;
  what: string;
  /** 글 칸 규칙(한 줄 white-space가 없어야 하는 선택자) — 인라인 style만 있는 칸은 null */
  sel: [Sheet, string] | null;
  font: number;
  lh: number;
  /** 넓은 화면(1920px)에서 칸의 최대 너비(px) */
  box: number;
  /** 사전 열쇠(한국어 원문 — 그 덩이에서 가장 긴 글)와 그 원문이 있는 소스 */
  text?: { key: string; file: string };
  /** 잇따르는 문단 사이 틈(px) */
  para?: number;
  /** 그 칸의 max-width(em) — 없으면 styles·mgr 선택자의 max-width 선언 */
  cap?: () => number | undefined;
  /** 결정 거리 — 60em 넘어도 이 차수에서 고치지 않는 까닭 */
  decide?: string;
  /** 넓은 화면에선 한 줄이어도 좁은 화면에서 줄을 바꾸는 글(줄 간격 셈 안) */
  multi?: true;
  ev: Ev[];
}

const S = (sel: string, prop: string, value: string): Ev => ({ css: ['styles', sel, prop, value] });
const BODY12 = S('body', 'font', '12px/1.4 var(--font)');
const START = S('.start-inner', 'width', 'min(880px, 100%)');
const DIALOG = [S('.dialog', 'width', 'min(520px, 100%)'), S('.dialog .body', 'padding', '12px 14px'), S('.dialog .body', 'line-height', '1.6')];
/** 열기 실패 할 일(가장 긴 안내 — 열기 오류 상자·알림·명령행 기록이 같은 글) */
const HINT = { key: 'DWG는 R2.6~R2018 형식을 엽니다(AutoCAD 2018 이후 버전도 이 형식으로 저장합니다). 원래 프로그램에서 R2018 이하 DWG나 DXF로 다시 저장한 뒤 여십시오.', file: 'src/app/openerror.ts' };
const LEAD = 'DWG·DXF 도면을 열거나 새로 만들어 그리고, 고치고, 저장하는 무료 2D 웹 캐드입니다. 설치나 회원가입 없이 브라우저에서 바로 사용하며, 도면 파일은 서버로 보내지 않고 이 컴퓨터에서 처리합니다.';
const SYSV = 'src/app/sysvars.ts';

const BLOCKS: Block[] = [
  {
    id: 'T01',
    what: '첫 화면(앱 준비 전) 소개 문단 — index.html .site-intro p',
    sel: ['index', '.site-intro'],
    font: 16,
    lh: 1.7,
    box: 832, // max-width 880 − 좌우 여백 24·24(styles.css * border-box; .site-intro.boot-start width min(928px, 100%)는 max-width가 막음)
    text: { key: LEAD, file: 'index.html' },
    para: 16, // p 기본 바깥 여백 1em
    ev: [{ css: ['index', '.site-intro', 'max-width', '880px'] }, { css: ['index', '.site-intro', 'padding', '32px 24px'] }, { css: ['index', '.site-intro', 'font', '16px/1.7 system-ui,sans-serif'] }, S('.site-intro.boot-start', 'width', 'min(928px, 100%)')],
  },
  {
    id: 'T02',
    what: '첫 화면 최근 문서 빈 안내 — .boot-recent-list',
    sel: ['styles', '.boot-recent-list'],
    font: 16,
    lh: 1.7,
    box: 832,
    text: { key: '이 브라우저에서 연 도면이 여기에 표시됩니다.', file: 'index.html' },
    ev: [{ css: ['index', '.site-intro', 'font', '16px/1.7 system-ui,sans-serif'] }],
  },
  {
    id: 'T03',
    what: '안내 문단 #viewer-guide p(첫 화면 832px 안 — 앱이 준비되면 시작 화면 880px 안으로 옮김)',
    sel: ['styles', '.viewer-guide p'],
    font: 13,
    lh: 1.7,
    box: 880,
    text: { key: '전달받은 도면을 확인하고 고치거나, 새 도면을 그려 DWG·DXF로 저장해야 할 때 OpenCAD를 브라우저에서 바로 열어 사용할 수 있습니다. 명령 이름·단축키·마우스 동작은 데스크톱 2D 캐드와 같게 맞췄습니다. 예제 도면으로 기능을 먼저 둘러보세요.', file: 'index.html' },
    para: 8,
    ev: [S('.viewer-guide', 'font-size', '13px'), S('.viewer-guide', 'line-height', '1.7'), S('.viewer-guide p', 'margin', '8px 0'), START, { file: 'src/app/ui/shell.ts', re: /this\.start\.querySelector\('\.start-inner'\)!\.append\(this\.guide\)/ }],
  },
  {
    id: 'T04',
    what: '시작 화면 소개 — .start p.lead(편집·보기 화면 둘)',
    sel: ['styles', '.start p.lead'],
    font: 14,
    lh: 1.6,
    box: 880,
    text: { key: LEAD, file: 'src/app/ui/shell.ts' },
    ev: [S('.start p.lead', 'font-size', '14px'), S('.start p.lead', 'line-height', '1.6'), START],
  },
  {
    id: 'T05',
    what: '열기 오류 안내 — .start-error p(까닭·할 일)',
    sel: ['styles', '.start-error p'],
    font: 12,
    lh: 1.6,
    box: 810, // 880 − 테두리 3·1 − 여백 14·12 − 틈 8 − 닫기 32
    text: HINT,
    para: 4,
    ev: [S('.start-error p', 'line-height', '1.6'), S('.start-error p', 'margin', '4px 0 0'), S('.start-error', 'padding', '12px 12px 12px 14px'), S('.start-error', 'border-left', '3px solid var(--danger)'), S('.start-error', 'gap', '8px'), S('.start-error-close', 'width', '32px'), BODY12, START],
  },
  {
    id: 'T06',
    what: '시작 화면 카드 설명(새로 그리기·처음이라면)',
    sel: ['styles', '.card'],
    font: 12,
    lh: 1.4,
    box: 330, // (880 − 틈 16) × 1/2.4 − 여백 14·14 − 테두리 1·1
    text: { key: '빈 도면을 만들어 바로 그리기를 시작합니다(Ctrl+N).', file: 'src/app/ui/shell.ts' },
    ev: [S('.start-grid', 'grid-template-columns', '1.4fr 1fr'), S('.start-grid', 'gap', '16px'), S('.card', 'padding', '14px'), BODY12, START],
  },
  {
    id: 'T07',
    what: '시작 화면 최근 문서 저장 안내 — .recent-note',
    sel: ['styles', '.recent-note'],
    font: 12,
    lh: 1.5,
    box: 330,
    text: { key: '최근 문서는 이 기기의 이 브라우저에만 저장하며 서버로 보내지 않습니다.', file: 'src/app/ui/shell.ts' },
    ev: [S('.recent-note', 'font-size', '12px'), S('.recent-note', 'line-height', '1.5')],
  },
  {
    id: 'T08',
    what: '시작 화면 최근 문서 빈 안내 — .recent-empty',
    sel: ['styles', '.recent-empty'],
    font: 12,
    lh: 1.7,
    box: 330,
    text: { key: '아직 연 문서가 없습니다.', file: 'src/app/ui/shell.ts' },
    ev: [S('.card ul', 'line-height', '1.7')],
  },
  {
    id: 'T09',
    what: '시작 화면 지원 범위 목록 — .card ul',
    sel: ['styles', '.card ul'],
    font: 12,
    lh: 1.7,
    box: 314, // 카드 330 − 목록 왼쪽 여백 16
    ev: [S('.card ul', 'line-height', '1.7'), S('.card ul', 'padding-left', '16px')],
  },
  {
    id: 'T10',
    what: '시작 화면 꼬리 — .start-foot',
    sel: ['styles', '.start-foot'],
    font: 11.5,
    lh: 1.6,
    box: 880,
    text: {
      key: '오픈소스 OpenCAD 프로젝트의 DWG·DXF 2D 캐드입니다(MIT). SKP·STEP·NC는 OpenCAD의 다른 도구로 엽니다. · <a href="https://gyutae-kim.github.io/opencad">OpenCAD 도구 목록</a> · <a href="https://gyutae-kim.github.io/">김규태 포트폴리오</a> · <a href="https://github.com/GyuTae-Kim/opencad-dwgdxf" target="_blank" rel="noopener">GitHub</a>',
      file: 'src/app/ui/shell.ts',
    },
    ev: [S('.start-foot', 'font-size', '11.5px'), S('.start-foot', 'line-height', '1.6'), START],
  },
  {
    id: 'T11',
    what: '도움말(F1)·단축키 창 「점 입력」 줄',
    sel: ['styles', '.dialog .body'],
    font: 12,
    lh: 1.6,
    box: 490, // 520 − 테두리 1·1 − 여백 14·14
    text: { key: '100,50 (절대 좌표) · @20,0 (직전 점에서 상대) · @30<45 (거리<각도) · 숫자만 입력하면 커서 방향으로 그 거리', file: 'src/editor.ts' },
    ev: [...DIALOG, BODY12],
  },
  {
    id: 'T12',
    what: '도움말(F1)·단축키 창 조작 표 풀이 칸(td white-space:normal)',
    sel: ['styles', '.dialog .body'],
    font: 11.5,
    lh: 1.6,
    box: 261.5, // 490 × 55% − 칸 여백 4·4
    ev: [...DIALOG, S('table.grid', 'font-size', '11.5px'), { file: 'src/editor.ts', re: /h\('td', \{ style: 'white-space:normal;color:var\(--text-dim\);width:45%' \}, k\), h\('td', \{ style: 'white-space:normal' \}, v\)/ }],
  },
  {
    id: 'T13',
    what: '명령행 기록 — .cmd-history',
    sel: ['styles', '.cmd-history'],
    font: 12,
    lh: 1.4,
    box: 742, // 760 − 테두리 1·1 − 여백 8·8
    text: HINT,
    decide: '모든 도면 화면에 뜨는 공용 칸(명령행 760px) — 기록만 40em으로 줄이면 입력 줄과 폭이 어긋나고 명령행 폭을 줄이면 도면 화면 전체가 바뀜',
    ev: [S('.cmdline', 'width', 'min(760px, calc(100% - 24px))'), S('.cmdline', 'font-size', '12px'), S('.cmd-history', 'padding', '3px 8px 0'), S('.cmd-history', 'white-space', 'pre-wrap'), BODY12],
  },
  {
    id: 'T14',
    what: '명령 안내 줄 — .cmd-prompt(긴 물음은 줄을 바꿈 — 350차)',
    sel: ['styles', '.cmd-prompt'],
    font: 12,
    lh: 1.4,
    box: 447.6, // (760 − 2 − 여백 6·6) × 60%
    ev: [S('.cmd-prompt', 'max-width', '60%'), S('.cmd-row', 'padding', '3px 6px 4px'), S('.cmdline', 'font-size', '12px'), BODY12],
  },
  {
    id: 'T15',
    what: '특성 팔레트 긴 값 — .prop-row .v(사용자가 넓힌 최대 900px — 기본 320px이면 14em)',
    sel: ['styles', '.prop-row .v'],
    font: 12,
    lh: 1.4,
    box: 505.2, // (900 − 테두리 1 − 여백 8·8 − 줄 여백 6·6) × 58%
    ev: [S('.prop-row', 'grid-template-columns', '42% 58%'), S('.prop-row', 'padding', '2px 6px'), S('.palette-body', 'padding', '8px'), BODY12, { file: 'src/app/ui/palettes.ts', re: /Math\.min\(900, maxWidth\(\)/ }],
  },
  {
    id: 'T16',
    what: '도면 정보 창 참고 줄(읽기 경고)',
    sel: ['styles', '.dialog .body'],
    font: 12,
    lh: 1.6,
    box: 490,
    ev: [...DIALOG, BODY12, { file: 'src/app/ui/shell.ts', re: /h\('div', \{ style: 'color:var\(--text-dim\)' \}, `· \$\{uiText\(w\.message\)\}/ }],
  },
  {
    id: 'T17',
    what: 'OpenCAD 정보 창(ABOUT) 문단',
    sel: ['styles', '.dialog .body'],
    font: 12,
    lh: 1.6,
    box: 490,
    text: { key: 'CAD 파일을 특정 프로그램 없이 누구나 열고 고칠 수 있게 하려는 OpenCAD 프로젝트의 2D 캐드입니다. DWG·DXF 도면을 열거나 새로 만들어 그리고 고친 뒤 DWG·DXF로 저장합니다. 서버 없이 브라우저 안에서만 동작하며, 연 파일은 이 컴퓨터를 떠나지 않습니다.', file: 'src/editor.ts' },
    para: 12, // p 기본 바깥 여백 1em
    ev: [...DIALOG, BODY12],
  },
  {
    id: 'T18',
    what: '플롯(인쇄·내보내기) 창 안내 — .mgr-note(대화 상자 720px)',
    sel: ['mgr', '.mgr-note'],
    font: 12,
    lh: 1.6,
    box: 690, // 720 − 테두리 1·1 − 여백 14·14
    text: { key: '파일은 이 컴퓨터에서 만들어 바로 내려받습니다. 플롯하지 않는 도면층과 Defpoints는 빠집니다. 여러 배치를 한 번에 플롯하면 배치마다 그 페이지 설정을 씁니다.', file: 'src/app/plot.ts' },
    ev: [{ css: ['mgr', '.mgr-note', 'font-size', '12px'] }, S('.dialog .body', 'padding', '12px 14px'), S('.dialog .body', 'line-height', '1.6'), { file: 'src/app/plot.ts', re: /return resultDialog\('플롯', body, \{\n\s+ok: '확인',\n\s+width: 720,/ }, { file: 'src/app/mgr-ui.ts', re: /style\.setProperty\('width', `min\(\$\{opt\.width\}px, 100%\)`\)/ }],
  },
  {
    id: 'T19',
    what: '시스템 변수 창 안내 둘 — .mgr-note(대화 상자 760px — 변수 풀이 줄·저장 안내)',
    sel: ['mgr', '.mgr-note'],
    font: 12,
    lh: 1.6,
    box: 730, // 760 − 테두리 1·1 − 여백 14·14
    text: { key: '도면 변수는 도면과 함께 저장되고 명령 취소로 되돌릴 수 있습니다. 이 브라우저 변수는 이 컴퓨터의 이 브라우저에만 보관됩니다.', file: SYSV },
    // 441차: 그 창의 안내 둘에만 인라인 max-width(같은 .mgr-note를 쓰는 다른 창 열여섯 자리는 60em 밑이라 그대로)
    cap: () => ((read(SYSV).match(/class: 'mgr-note', style: 'max-width:40em'/g) ?? []).length === 2 ? 40 : undefined),
    ev: [{ css: ['mgr', '.mgr-note', 'font-size', '12px'] }, S('.dialog .body', 'padding', '12px 14px'), { file: SYSV, re: /resultDialog\('시스템 변수', body, \{ ok: '닫기', cancel: null, width: 760,/ }],
  },
  {
    id: 'T20',
    what: '알림 — .toast-text',
    sel: ['styles', '.toast-text'],
    font: 12,
    lh: 1.4,
    box: 286, // 360 − 테두리 3·1 − 여백 14·14 − 틈 10 − 닫기 32
    text: HINT,
    ev: [S('.toast', 'max-width', 'min(360px, calc(100vw - 32px))'), S('.toast', 'padding', '10px 14px'), S('.toast', 'gap', '10px'), S('.toast-close', 'width', '32px'), S('.toast-text', 'white-space', 'pre-line'), BODY12],
  },
  {
    id: 'T21',
    what: '오류 본문(이 브라우저에서 실행할 수 없음 — 그래픽 문맥 실패)',
    sel: null,
    font: 12,
    lh: 1.7,
    box: 560, // max-width 640 − 여백 40·40
    text: { key: '최신 Chrome, Edge, Firefox, Safari에서 열어 주십시오. 하드웨어 가속(WebGL2)이 꺼져 있으면 켜 주십시오.', file: 'src/editor.ts' },
    para: 12,
    ev: [{ file: 'src/editor.ts', re: /\{ style: 'padding:40px;max-width:640px;margin:auto;line-height:1\.7' \}/ }, BODY12],
  },
  {
    id: 'T22',
    what: '휴대폰 보기 카드 결과 줄 — .mv-res(손가락 1920px 화면의 보기 모드)',
    sel: ['styles', '.mv-res'],
    font: 13,
    lh: 1.4,
    box: 1838, // 1920 − 좌우 8·8 − 테두리 1·1 − 여백 12·8 − 틈 8 − 닫기 36
    text: HINT,
    multi: true, // 휴대폰 폭(카드 글 칸 약 23~30em)에선 여러 줄
    decide: '보기 모드 모든 화면에 뜨는 공용 카드 — 휴대폰 폭(≤ 40em)에선 해당 없고, 줄이면 태블릿 보기 화면 전체가 바뀜',
    ev: [S('.mview-card', 'left', '8px'), S('.mview-card', 'padding', '8px 8px 8px 12px'), S('.mview-card', 'font-size', '13px'), S('.mv-res', 'line-height', '1.4'), S('.mv-close', 'width', '36px')],
  },
  {
    id: 'T23',
    what: '휴대폰 보기 카드 물음 — .mv-prompt(같은 카드)',
    sel: ['styles', '.mv-prompt'],
    font: 14,
    lh: 1.35,
    box: 1838,
    decide: 'T22와 같은 공용 카드',
    ev: [S('.mv-prompt', 'font-size', '14px'), S('.mv-prompt', 'line-height', '1.35')],
  },
];

/** 441차가 그 칸만 max-width: 40em으로 고친 것(60em 넘음 — 결정 거리 밖) */
const FIXED441 = ['T03', 'T04', 'T05', 'T10', 'T19'];
/** 판단 거리 「줄 김」(40em 넘음 — 고친 뒤) */
const LONG = ['T01', 'T11', 'T13', 'T15', 'T16', 'T17', 'T18', 'T21', 'T22', 'T23'];
/** 판단 거리 — 여러 줄 글인데 줄 높이 1.5 밑(1.3 밑은 0이어야) */
const LH = ['T06', 'T13', 'T14', 'T15', 'T20', 'T22', 'T23'];
/** 판단 거리 — 문단 사이 틈이 줄 간격의 1.5배 밑 */
const PARA = ['T01', 'T03', 'T05', 'T17', 'T21'];

const r1 = (n: number) => Math.round(n * 10) / 10;
function capOf(b: Block): number | undefined {
  if (b.cap) return b.cap();
  if (!b.sel || b.sel[0] === 'index') return undefined;
  const v = decl(b.sel[0], b.sel[1], 'max-width');
  if (!v) return undefined;
  const m = /^([\d.]+)(em|px)$/.exec(v);
  return m ? (m[2] === 'em' ? Number(m[1]) : Number(m[1]) / b.font) : undefined;
}
function lineOf(b: Block): { line: number; boxEm: number; text?: { lang: string; em: number }; multi: boolean } {
  const boxEm = Math.min(b.box / b.font, capOf(b) ?? Infinity);
  const text = b.text ? longest(b.text.key) : undefined;
  const line = Math.min(boxEm, text?.em ?? Infinity);
  return { line, boxEm, text, multi: b.multi ?? (text ? text.em > boxEm : true) };
}

describe('441차 (A) 긴 글 읽기 꼴 — 글 덩이 표(WCAG 1.4.8)', () => {
  it('표의 소스 근거(CSS 선언·소스 글)와 글(소스·네 사전)이 그대로다', () => {
    const fails: string[] = [];
    for (const b of BLOCKS) {
      for (const e of b.ev) {
        if ('css' in e) {
          const [sheet, sel, prop, want] = e.css;
          const got = decl(sheet, sel, prop);
          if (got !== want) fails.push(`${b.id} ${sheet} ${sel} { ${prop}: ${got ?? '없음'} }(표 ${want})`);
        } else if (!e.re.test(read(e.file))) fails.push(`${b.id} ${e.file}: ${e.re} 없음`);
      }
      if (b.text) {
        if (!read(b.text.file).includes(b.text.key)) fails.push(`${b.id} ${b.text.file}에 글 없음 — 「${b.text.key.slice(0, 30)}…」`);
        for (const l of LANGS) if (DICT[l][b.text.key] === undefined) fails.push(`${b.id} ${l} 사전에 열쇠 없음 — 「${b.text.key.slice(0, 30)}…」`);
      }
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('(나) 60em 넘는 글 칸이 없다(결정 거리 밖) — 441차가 고친 칸은 max-width 40em, 40em 넘음은 판단 거리 표와 같다', () => {
    const fails: string[] = [];
    const long: string[] = [];
    for (const b of BLOCKS) {
      const { line, boxEm, text } = lineOf(b);
      const at = `${b.id} ${b.what}: 줄 ${r1(line)}em(칸 ${r1(boxEm)}em${text ? `·가장 긴 ${text.lang} ${r1(text.em)}em` : ''})`;
      if (line > 60 && !b.decide) fails.push(`${at} — 60em 넘음(그 칸만 max-width: 40em)`);
      if (b.decide && line <= 60) fails.push(`${at} — 결정 거리인데 60em 밑(표를 고침)`);
      if (line > 40) long.push(b.id);
    }
    for (const id of FIXED441) {
      const b = BLOCKS.find((x) => x.id === id)!;
      if (capOf(b) !== 40) fails.push(`${id} ${b.what}: max-width ${capOf(b) ?? '없음'}em(441차 40em)`);
    }
    if (long.join(',') !== LONG.join(',')) fails.push(`40em 넘음(판단 거리 「줄 김」) ${long.join(',')} ≠ 표 ${LONG.join(',')}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('(다) 여러 줄 글의 줄 높이 1.3 밑 0·1.5 밑은 판단 거리 표와 같다, 문단 사이 틈 1.5배 밑도 표와 같다', () => {
    const fails: string[] = [];
    const lh: string[] = [];
    const para: string[] = [];
    for (const b of BLOCKS) {
      const { multi } = lineOf(b);
      if (multi && b.lh < 1.3) fails.push(`${b.id} ${b.what}: 줄 높이 ${b.lh} — 1.3 밑(고칠 거리)`);
      if (multi && b.lh < 1.5) lh.push(b.id);
      if (b.para !== undefined && b.para < 1.5 * b.lh * b.font) para.push(b.id);
    }
    if (lh.join(',') !== LH.join(',')) fails.push(`줄 높이 1.5 밑 ${lh.join(',')} ≠ 표 ${LH.join(',')}`);
    if (para.join(',') !== PARA.join(',')) fails.push(`문단 틈 1.5배 밑 ${para.join(',')} ≠ 표 ${PARA.join(',')}`);
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('(라) 양쪽 맞춤 0 · (마) 글 덩이 선택자에 한 줄(nowrap·pre) 0', () => {
    const fails: string[] = [];
    const walk = (d: string): string[] =>
      readdirSync(join(ROOT, d)).flatMap((n) => {
        const p = `${d}/${n}`;
        return statSync(join(ROOT, p)).isDirectory() ? walk(p) : /\.(ts|css)$/.test(n) ? [p] : [];
      });
    for (const f of [...walk('src'), 'index.html']) if (/text-align\s*:\s*justify|textAlign\s*=\s*['"]justify/.test(read(f))) fails.push(`${f}: text-align justify`);
    for (const b of BLOCKS) {
      if (!b.sel) continue;
      const [sheet, sel] = b.sel;
      for (const r of SHEETS[sheet]) if (r.sel === sel && /^(nowrap|pre)$/.test(r.decls.get('white-space') ?? '')) fails.push(`${b.id} ${sel} ${r.media}: white-space ${r.decls.get('white-space')}`);
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// (B) 시간 제한으로 끊긴 main 배포 드러내기(441차 — NC 319차 꼴)
// ---------------------------------------------------------------------------

describe('441차 (B) 시간 제한으로 끊긴 main 배포 경고', () => {
  const lines = read('.github/workflows/mobile-validation.yml').split('\n');
  const jobStart = lines.findIndex((l) => /^ {2}browser-check:\s*$/.test(l));
  const jobEnd = lines.findIndex((l, i) => i > jobStart && /^ {2}[\w-]+:\s*$/.test(l));
  const job = lines.slice(jobStart + 1, jobEnd < 0 ? undefined : jobEnd);
  const at = job.findIndex((l) => /^ {6}- name: Note a failed main deploy\s*$/.test(l));
  const stepEnd = job.findIndex((l, i) => i > at && /^ {6}- /.test(l));
  const step = job.slice(at, stepEnd < 0 ? undefined : stepEnd);
  const runAt = step.findIndex((l) => /^ {8}run: \|\s*$/.test(l));
  const script = step
    .slice(runAt + 1)
    .filter((l) => l.startsWith('          ') || !l.trim())
    .map((l) => l.slice(10))
    .join('\n');
  const dir = mkdtempSync(join(tmpdir(), 'deploy-timeout-441-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  // 가짜 gh: 받은 인자를 줄마다 적고, run view(작업 목록)와 run list(끝난 배포)에 따로 정해 둔 출력·종료 값
  writeFileSync(
    join(dir, 'gh'),
    ['#!/bin/sh', 'printf \'%s \' "$@" >> "$FAKE_GH_ARGS"', 'echo >> "$FAKE_GH_ARGS"', 'if [ "$2" = view ]; then printf \'%s\\n\' "$FAKE_GH_JOBS"; exit "${FAKE_GH_JOBS_RC:-0}"; fi', 'printf \'%s\\n\' "$FAKE_GH_OUT"', ''].join('\n'),
    { mode: 0o755 },
  );
  const URL = 'https://github.com/owner/repo/actions/runs/4711';
  const SHA = '1caff3160123456789abcdef0123456789abcdef';
  let seq = 0;
  /**
   * 셸 상한(570차 — 569차 provenmerge465 도우미 꼴): 멈춘 셸만 잡는 몫. 전에는 상한이 없어 셸이 멈추면 시험 일꾼이 끝없이 막혔다(`it` 상한은
   * 이벤트 고리를 막는 동기 몸을 끊지 못함). `it` 상한(vite.config.ts testTimeout 120 s)보다 작게 두어 이 상한이 먼저 끊고 까닭을 남긴다.
   */
  const SHELL_LIMIT_MS = 60_000;
  const shell = (args: string[], options: { env: NodeJS.ProcessEnv }) => {
    const r = spawnSync('bash', args, { ...options, encoding: 'utf8', timeout: SHELL_LIMIT_MS });
    if (r.error || r.signal) {
      const code = (r.error as NodeJS.ErrnoException | undefined)?.code;
      const why =
        code === 'ETIMEDOUT'
          ? `시간 초과 — ${SHELL_LIMIT_MS} ms 상한 안에 끝나지 않아 끊음(신호 ${r.signal ?? '없음'})`
          : r.error
            ? `셸을 띄우지 못함(${code ?? r.error.message})`
            : `신호 ${r.signal}로 끝남`;
      throw new Error(`단계 셸 ${why} — 그때까지 출력 「${`${r.stdout ?? ''}${r.stderr ?? ''}`.slice(0, 300)}」`);
    }
    return r;
  };
  const run = (conclusion: string, jobs = '', jobsRc = 0) => {
    const summary = join(dir, `summary-${++seq}.md`);
    const args = join(dir, `args-${seq}.txt`);
    const r = shell(['-e', '-c', script], {
      env: { PATH: `${dir}:${process.env.PATH ?? ''}`, GITHUB_REPOSITORY: 'owner/repo', GITHUB_STEP_SUMMARY: summary, FAKE_GH_OUT: `${conclusion}\t${SHA}\t${URL}`, FAKE_GH_JOBS: jobs, FAKE_GH_JOBS_RC: String(jobsRc), FAKE_GH_ARGS: args },
    });
    return {
      status: r.status,
      out: `${r.stdout}${r.stderr}`,
      summary: existsSync(summary) ? readFileSync(summary, 'utf8') : '',
      calls: existsSync(args) ? readFileSync(args, 'utf8').split('\n').filter((l) => l.trim()).map((l) => l.trim()) : [],
    };
  };
  const VIEW = 'run view 4711 --repo owner/repo --json jobs --jq .jobs[] | select((.startedAt // "") > "2000" and (.completedAt // "") > "2000") | [.name, ((.completedAt | fromdateiso8601) - (.startedAt | fromdateiso8601))] | @tsv';

  it('끝난 배포가 cancelled일 때만 작업 목록을 한 번 더 받아, 사이트를 내는 작업이 제한에 30초 안으로 닿았으면 경고·요약 한 줄', () => {
    const fails: string[] = [];
    const cases: { name: string; jobs: string; warn: RegExp | null }[] = [
      { name: '시험 조각 880초(15분 − 20초)', jobs: 'build\t40\ntest (3/7)\t880\ndeploy\t62', warn: /test \(3\/7\) job ran 880 s of its 15 min limit/ },
      { name: '배포 1775초(30분 − 25초)', jobs: 'build\t40\ndeploy\t1775', warn: /deploy job ran 1775 s of its 30 min limit/ },
      { name: '빌드 570초(경계 — 10분 − 30초)', jobs: 'build\t570', warn: /build job ran 570 s of its 10 min limit/ },
      { name: '빌드 569초(경계 밑)', jobs: 'build\t569', warn: null },
      { name: '그룹 취소(작업 짧음)', jobs: 'build\t40\ndeploy\t225', warn: null },
      { name: '사이트를 내지 않는 작업(baseline-reports 1195초)', jobs: 'baseline-reports\t1195', warn: null },
      { name: '읽을 수 없는 시간', jobs: 'deploy\tabc', warn: null },
    ];
    for (const c of cases) {
      const r = run('cancelled', c.jobs);
      if (r.status !== 0) fails.push(`${c.name}: 끝 값 ${r.status} — ${r.out}`);
      if (r.calls.length !== 2 || r.calls[1] !== VIEW) fails.push(`${c.name}: gh 부름 ${JSON.stringify(r.calls)}`);
      if (c.warn) {
        const line = r.out.split('\n').find((l) => l.startsWith('::warning title=Main deploy timed out::')) ?? '';
        if (!c.warn.test(line) || !line.includes('(1caff316)') || !line.includes(URL)) fails.push(`${c.name}: 경고 줄 「${line}」`);
        if (!/Main deploy timed out.*1caff316/.test(r.summary) || !c.warn.test(r.summary)) fails.push(`${c.name}: 작업 요약 「${r.summary}」`);
      } else if (r.out.includes('::warning') || r.summary) fails.push(`${c.name}: 조용해야 — 경고 ${r.out.includes('::warning')}·요약 「${r.summary}」`);
    }
    const broken = run('cancelled', 'HTTP 403: Resource not accessible by integration', 1);
    if (broken.status !== 0 || broken.out.includes('::warning') || broken.summary || !broken.out.includes('could not read the jobs of the cancelled main deploy')) fails.push(`작업 목록 읽기 실패: 끝 값 ${broken.status}·${broken.out}`);
    for (const c of ['success', 'failure']) {
      const r = run(c, 'deploy\t1790');
      if (r.status !== 0 || r.calls.length !== 1) fails.push(`${c}: 끝 값 ${r.status}·gh 부름 ${r.calls.length}(작업 목록을 더 받지 않아야)`);
      if (r.out.includes('Main deploy timed out')) fails.push(`${c}: 시간 제한 경고가 남`);
    }
    expect(fails, `어긴 것 ${fails.length}: ${fails.join(' / ')}`).toEqual([]);
  });

  it('단계가 되풀이한 제한(build·test·deploy)이 deploy.yml 작업 timeout-minutes와 같다', () => {
    const deploy = read('.github/workflows/deploy.yml').split('\n');
    const jobLimit = (name: string): number | null => {
      const s = deploy.findIndex((l) => new RegExp(`^ {2}${name}:\\s*$`).test(l));
      const e = deploy.findIndex((l, i) => i > s && /^ {2}[\w-]+:\s*$/.test(l));
      const own = deploy.slice(s + 1, e < 0 ? undefined : e).map((l) => /^ {4}timeout-minutes:\s*(\d+)\s*$/.exec(l)?.[1]).find(Boolean);
      return s < 0 || !own ? null : Number(own);
    };
    const inStep = (re: RegExp) => Number(re.exec(script)?.[1] ?? NaN);
    const got = { build: inStep(/^ +build\) limit=(\d+) ;;$/m), test: inStep(/^ +"test \("\*\) limit=(\d+) ;;$/m), deploy: inStep(/^ +deploy\) limit=(\d+) ;;$/m) };
    expect(got).toEqual({ build: jobLimit('build'), test: jobLimit('test'), deploy: jobLimit('deploy') });
  });
});
