/**
 * 362차: 감각 특성·의미 있는 순서(WCAG 1.3.3 Sensory Characteristics·1.3.2 Meaningful Sequence).
 *
 * 가) 안내 글이 자리·모양·색만으로 대상을 가리키면 안 된다(대상의 보이는 이름 — 단추 글·목록 머리 글·명령 이름 — 이 함께 있으면 통과).
 *     리드 grep 낱말이 든 사전 원문 열쇠를 갈래 규칙(먼저 맞는 하나 — 셈 밖 갈래는 이유 글과 함께)으로 나눠 갈래마다 수를 견준다.
 *     표 밖 새 원문이 생기면 어느 갈래에도 들지 않거나 갈래 수가 바뀌어 실패한다 — 대상의 보이는 이름이 함께 있는지 보고 표(CHANGELOG 362차 절)에 더한다.
 *     고친 둘(도면층 필터 대화 상자 안내 — 옮길·놓을 목록을 「왼쪽으로」·「오른쪽 목록」 자리로만 불렀다)은 다섯 언어 모두 그 화면의 목록 머리 글·단추 글을 담는다.
 * 나) 화면 차례와 DOM 차례를 바꿀 수 있는 CSS 규칙(order·*-reverse·grid-area·grid-row·grid-column·position absolute/fixed)을
 *     src/styles.css·index.html 안 style·.ts 창 CSS에서 모아 표(ORDER·HTML_ORDER·TS_ORDER)와 견준다 — 표 밖 새 규칙이 생기면 실패한다.
 *     화면 글·누르는 칸이 든 칸의 보이는 차례가 DOM 차례와 같은지(또는 다르더라도 뜻이 바뀌지 않는지)를 보고 표에 더한다.
 * 배치(실제 화면 차례)는 이 시험 밖이다(규칙 셈과 소스 근거만).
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

const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
type Lang = (typeof LANGS)[number];
const dict = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>])) as Record<Lang, Record<string, string>>;

/** 리드 grep 낱말(362차 지시 — 자리·방향·색·모양) */
const SENSORY = /오른쪽|왼쪽|위쪽|아래쪽|위의|아래의|옆의|빨간|파란|초록|노란|동그란|네모|세모/;

/** 고친 원문(옛 원문은 옮길·놓을 목록을 자리로만 불렀다) */
const FIXED = {
  keep: '남길 필터를 왼쪽 "유지할 필터" 목록으로 옮긴 뒤 "필터 삭제"를 누르십시오. 지우는 필터 안에 남길 필터가 있으면 그 필터는 위쪽으로 옮겨 남깁니다.',
  group: '도면층을 끌어 오른쪽 "그룹 필터의 도면층" 목록에 놓거나 "도면층 추가"로 넣습니다. 두 번 누르면 옮깁니다. 그룹 필터는 이름이나 특성과 상관없이 고른 도면층을 보여 줍니다.',
};
const OLD = [
  '남길 필터를 왼쪽으로 옮긴 뒤 "필터 삭제"를 누르십시오. 지우는 필터 안에 남길 필터가 있으면 그 필터는 위쪽으로 옮겨 남깁니다.',
  '도면층을 끌어 오른쪽 목록에 놓거나 "도면층 추가"로 넣습니다. 두 번 누르면 옮깁니다. 그룹 필터는 이름이나 특성과 상관없이 고른 도면층을 보여 줍니다.',
];

/** 대상의 이름이 함께 있어 통과한 원문(갈래 규칙으로 묶지 않음) — 이유 */
const PASS: Record<string, string> = {
  '선택한 객체의 파란 그립 누르기': '대상 「선택한 객체의 그립」을 이름으로 부름 — 고른 객체의 그립은 모두 파란색(누르기 전 상태)이라 색으로 고르지 않는다(editor.ts 도움말)',
  '왼쪽에서 도면과 종류를 고르십시오.': '고를 것을 「도면과 종류」(나무 칸 이름·항목 글)로 부름 — 「왼쪽에서」는 덧말(designcenter.ts)',
  '넣은 거리보다 긴 구간을 나눠 맨홀을 더 넣습니다. 구간을 골라 두었으면 위의 「고칠 구간」만, 아니면 모든 구간입니다.':
    '칸을 보이는 이름 「고칠 구간」으로 부름 — 「위의」는 덧말(sewer-ui.ts — 813차)',
  // 위챗으로 받은 CAD 파일 열기 쪽(wechat/index.html — 유입 늘리기 ⑤): 위챗 화면의 단추를 보이는 글자 「···」와 메뉴 이름으로 부른다
  '대화에서 파일을 눌러 열고, 오른쪽 위 「···」에서 「다른 앱으로 열기」(用其他应用打开)를 고릅니다.':
    '누를 단추를 보이는 글자 「···」와 메뉴 이름 「다른 앱으로 열기」(위챗 원문 함께)로 부름 — 「오른쪽 위」는 덧말(위챗 안내 쪽)',
  '위챗 안 브라우저에서도 도면을 볼 수는 있지만, 저장과 내보내기는 막혀 있습니다. 오른쪽 위 「···」에서 「브라우저에서 열기」(在浏览器打开)를 고른 뒤 저장하세요.':
    '누를 단추를 보이는 글자 「···」와 메뉴 이름 「브라우저에서 열기」(위챗 원문 함께)로 부름 — 「오른쪽 위」는 덧말(위챗 안내 쪽)',
};

/** 셈 밖 갈래 — 먼저 맞는 규칙 하나, 이유, 지금 수 */
const RULES: { cat: string; re: RegExp; why: string; n: number }[] = [
  // + 위챗 안내 쪽 「대화에서 파일을 오른쪽 클릭하고 …」(유입 늘리기 ⑤)
  { cat: '마우스 단추', re: /(?:오른쪽|왼쪽) 클릭/, why: '「오른쪽 클릭」은 장치 단추 이름(자리가 아님)', n: 13 },
  { cat: '문자 이름', re: /괄호/, why: '「오른쪽 괄호」는 글자 「)」의 이름(LISP 오류)', n: 1 },
  { cat: '명령 물음·옵션', re: /지정|입력|\[|<[^>]*>|:$/, why: '명령이 받는 방향·자리 낱말 — 도면 안 방향(지정·입력·[옵션]·<기본값>·끝 「:」. 805차 단면도를, 812차 관로 종단도를, 813차 철근 일람표를 놓을 구석, 819차 전개도의 자리, 820차 타일의 귀가 올 자리, 830차 천장의 판의 귀가 올 자리, 835차 바닥의 구멍을 두르는 구석)', n: 57 },
  { cat: '「범위의」', re: /범위의/, why: '「범위의 선」 · 「덮는 범위의 표」 — 낱말 「범위」에 든 글자일 뿐 자리가 아님(813차, 824차)', n: 5 },
  { cat: '등각평면 이름', re: /등각평면/, why: '등각평면(왼쪽·위·오른쪽)은 도면 보기 이름', n: 7 },
  {
    cat: '정렬·자리 이름',
    re: /^(?:(?:맨 위|맨 아래|중간|위|아래) )?(?:왼쪽|오른쪽)(?: (?:위|아래|중간|정렬))?(?: ?\(?[A-Z]{1,2}\)?)?$/,
    why: '자리맞추기·정렬·부착점 이름(「왼쪽 맞춤」 꼴) — 도면 안 자리',
    n: 44,
  },
  { cat: '도면 색 이름', re: /(?:노란|빨간|초록|파란)색/, why: 'ACI 색 이름 — 색 자체를 고르는 값', n: 8 },
  { cat: '위에 놓인(on)', re: /(?:평면|축|원|객체|스플라인) 위의/, why: '「~ 위의 점」 — 위에 놓인 것, 화면 자리 아님', n: 1 },
  {
    cat: '도면 안 자리·명령 이름',
    re: /범위 (?:오른쪽|왼쪽)|한계 (?:오른쪽|왼쪽)|열 삽입|간격띄우기|위의 치수 문자|왼쪽부터 칸마다|도면의 위쪽|셋: |용지 |부착점|끌기|치수에만|횡단의 |왼쪽 끝에서|벽이 늘면 오른쪽에|구석에서$|앞 벽의 오른쪽 끝|오른쪽이 0°|(?:줄|열)부터, |벽에서 온 장으로|(?:오른쪽으로|위로) (?:옮|\{0\})|오른쪽\(\+\)과 위|왼쪽과 아래 벽에서|오른쪽으로 센 차례/,
    why: 'IFC로 낼 방의 번호를 매기는 차례(834차), 앞 판을 지금 판에 맞추려고 도면의 오른쪽과 위로 옮길 거리(833차), 천장의 틀의 첫 줄을 놓는 벽(831차), 천장의 판을 놓기 시작하는 벽과, 줄눈이나 기구를 도면의 오른쪽과 위로 옮길 거리(830차), 번호를 매기는 차례의 이름(829차), 도면·용지·표·호 문자 안 자리, 벽을 바라볼 때의 왼쪽과 전개도를 더하는 쪽(819차), 타일을 붙이기 시작하는 구석(820차)과 천장의 격자를 나누기 시작하는 구석(826차)과 구석을 돌아 이어지는 벽의 끝(822차), 끄는 방향(윈도우·걸침 기능 자체), 뷰포트 배열 이름(셋: 오른쪽), 점에 번호를 매기는 차례와 도면이 놓인 방향(803차), 중심선에서 본 횡단의 왼쪽과 오른쪽(805차), 카메라의 그림이 가리키는 쪽의 각(825차)',
    n: 50,
  },
  { cat: '도면에 그린 네모', re: /네모|세모/, why: '바닥의 구멍을 두르는 네모(835차), 만들 평면을 두른 네모와 뚫린 자리를 채운 네모, 기둥인지 가구인지 모르는 네모(834차), 철골을 두른 네모의 안과 네모로 두르는 넓이(831차), 드레인에 덧바르는 네모의 크기(829차), 도면에 그려진 테두리 · 표의 네모(찾은 까닭과 찾지 못한 까닭 — 797차), 방을 나눈 조각의 꼴(근거의 표에 적는 이름 — 798차, 나누는 법의 이름과 바늘 같은 세모를 알리는 글 — 821차), 배치에 앉힐 자리로 그리거나 고르는 네모(801차), 치수를 넣을 평면을 두르는 네모(802차) — 누를 것을 모양으로 부르지 않는다, 지반의 삼각망의 세모(805차), 개정 번호를 두르는 세모(806차), 부호를 두른 꼴의 이름(809차), 셀 평면을 두른 네모(815 · 816차), 자르고 남은 타일의 꼴(820차)', n: 42 },
  { cat: '필터 나무 단계', re: /필터 아래의/, why: '「특성 필터 아래의」 — 나무 구조 단계, 화면 자리 아님', n: 1 },
];

function sortOf(k: string): string | null {
  if (Object.values(FIXED).includes(k)) return '고친 것';
  if (PASS[k]) return '이름 함께';
  return RULES.find((r) => r.re.test(k))?.cat ?? null;
}

describe('362차 가) 감각 특성 — 자리·모양 낱말이 든 화면 원문', () => {
  it('사전 원문 열쇠 가운데 낱말이 든 것은 모두 표의 갈래 하나에 들고, 갈래마다 수가 같다(표 밖 새 원문 0)', () => {
    const keys = Object.keys(dict.en).filter((k) => SENSORY.test(k));
    const outside = keys.filter((k) => sortOf(k) === null);
    expect(outside, '표 밖 새 원문 — 대상의 보이는 이름이 함께 있는지 보고 표에 더한다').toEqual([]);
    const counts: Record<string, number> = {};
    for (const k of keys) counts[sortOf(k)!] = (counts[sortOf(k)!] ?? 0) + 1;
    expect(counts).toEqual({ ...Object.fromEntries(RULES.map((r) => [r.cat, r.n])), '이름 함께': 5, '고친 것': 2 });
    expect(keys.length).toBe(236);
    for (const r of RULES) expect(r.why.length, r.cat).toBeGreaterThan(8);
    for (const l of LANGS) expect(Object.keys(dict[l]).filter((k) => SENSORY.test(k)), l).toEqual(keys);
  });

  it('고친 둘 — 옛 원문은 사전·src 어디에도 없고, 새 원문은 그 대화 상자(layerfilter-ui.ts)에 있다', () => {
    const all = walk('src').map(read).join('\n');
    for (const o of OLD) {
      expect(all.includes(o), o).toBe(false);
      for (const l of LANGS) expect(dict[l][o], `${l}: ${o}`).toBeUndefined();
    }
    const src = read('src/app/layerfilter-ui.ts');
    for (const k of Object.values(FIXED)) {
      expect(src.includes(`'${k}'`), k).toBe(true);
      for (const l of LANGS) expect(dict[l][k], `${l}: ${k}`).toBeTruthy();
    }
  });

  it('고친 둘 — 다섯 언어 모두 안내 글이 그 화면의 목록 머리 글·단추 글을 그대로 담는다', () => {
    const src = read('src/app/layerfilter-ui.ts');
    // 보이는 이름의 원문이 그 대화 상자에 있다(머리 글·개수 머리 글·단추 글)
    expect(src).toContain("h('div', { class: 'ltx-h' }, '유지할 필터')");
    expect(src).toContain('count.textContent = `그룹 필터의 도면층: ${members.size}개`');
    expect(src).toContain("{ label: '필터 삭제', value: 'delete', primary: true }");
    expect(src).toContain("'도면층 추가 ›'");
    const val = (l: Lang | 'ko', k: string): string => (l === 'ko' ? k : dict[l][k]!);
    for (const l of ['ko', ...LANGS] as const) {
      const keep = val(l, FIXED.keep);
      expect(keep, `${l} 유지할 필터`).toContain(val(l, '유지할 필터'));
      expect(keep, `${l} 필터 삭제`).toContain(val(l, '필터 삭제'));
      const group = val(l, FIXED.group);
      const heading = val(l, '그룹 필터의 도면층: {0}개').split(/[:：]/)[0]!.trim();
      expect(heading.length, l).toBeGreaterThan(2);
      expect(group, `${l} 그룹 필터의 도면층`).toContain(heading);
      expect(group, `${l} 도면층 추가`).toContain(val(l, '도면층 추가 ›').replace(/\s*›$/, ''));
    }
  });
});

const ORDER_PROP = /^(?:order|grid-area|grid-row|grid-row-start|grid-row-end|grid-column|grid-column-start|grid-column-end|grid-template-areas)$/;

/** CSS 글에서 차례를 바꿀 수 있는 선언을 「매체 » 선택자 | 속성: 값」으로 모은다 */
function orderDecls(css: string): string[] {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: string[] = [];
  const stack: string[] = [];
  let buf = '';
  const decl = (d: string) => {
    const m = /^\s*([a-z-]+)\s*:\s*([\s\S]+?)\s*$/.exec(d);
    if (!m) return;
    const p = m[1]!;
    const v = m[2]!.replace(/\s+/g, ' ').replace(/\s*!important$/, '');
    if (ORDER_PROP.test(p) || (p === 'position' && /^(?:absolute|fixed)$/.test(v)) || (/^flex-(?:direction|flow)$/.test(p) && /reverse/.test(v)))
      out.push(`${stack.join(' » ')} | ${p}: ${v}`);
  };
  for (const ch of src) {
    if (ch === '{') {
      stack.push(buf.trim().replace(/\s+/g, ' '));
      buf = '';
    } else if (ch === '}') {
      decl(buf);
      buf = '';
      stack.pop();
    } else if (ch === ';') {
      decl(buf);
      buf = '';
    } else buf += ch;
  }
  return out;
}

const PASS_SAME = '통과 — 보이는 차례가 DOM 차례와 같다';
/** src/styles.css — 판정·근거(CHANGELOG 362차 절 표 (나)) */
const ORDER: Record<string, string> = {
  '#app > .titlebar | grid-row: 1': `${PASS_SAME}(shell.ts root.replaceChildren 차례 1~7행 — 접힌 리본 때문에 뒤 행이 당겨지지 않게 박는 규칙)`,
  '#app > .ribbon-tabs | grid-row: 2': PASS_SAME,
  '#app > .ribbon | grid-row: 3': PASS_SAME,
  '#app > .filetabs | grid-row: 4': PASS_SAME,
  '#app > .workspace | grid-row: 5': PASS_SAME,
  '#app > .layouttabs | grid-row: 6': PASS_SAME,
  '#app > .statusbar | grid-row: 7': PASS_SAME,
  '#app > .viewbar | grid-row: 2': `${PASS_SAME}(보기 단추 줄을 리본 탭 줄 앞에 끼움 — 보기 모드에서 리본 탭 줄은 숨음)`,
  '.skip-link | position: fixed': `${PASS_SAME}(431차 본문으로 건너뛰기 링크 — 초점이 갈 때만 왼쪽 위, DOM도 앱 뿌리 첫 칸)`,
  '#app.ribbon-overlay > .ribbon | position: absolute': `${PASS_SAME}(탭 줄 바로 밑에 겹쳐 펼침, DOM도 탭 줄 바로 뒤)`,
  '.drawing canvas | position: absolute': '셈 밖 — 도면 캔버스(글 없음)',
  '.vp-controls | position: absolute': '셈 밖 — 쓰는 곳 0',
  '.navbar | position: absolute': '셈 밖 — 쓰는 곳 0',
  '.cmdline | position: absolute': `${PASS_SAME}(도면 칸 아래쪽, DOM도 도면 칸 뒤)`,
  '.cmd-suggest | position: absolute': '통과 — 입력 줄 위에 뜨나 입력 칸이 부르는 후보 목록(초점은 입력 칸, 화살표로 고름) — 입력 칸 다음에 읽혀도 뜻이 같다',
  '.palette-resize | position: absolute': '셈 밖 — 꾸밈 손잡이(aria-hidden)',
  '.start | position: absolute': '통과 — 도면 칸을 덮는 시작 화면(혼자 보임, drawingHost 첫째)',
  '.busy | position: absolute': '통과 — 진행 동안만 덮는 막 하나',
  '.toast-wrap | position: fixed': '셈 밖 — 알림 영역(DOM 끝이 관례)',
  '.menu | position: fixed': '통과 — 열면 초점이 메뉴 안으로 옮겨 읽기가 그 칸에서 시작',
  '.dialog-back | position: fixed': '통과 — 모달(바깥 inert·초점 안)',
  '.dyn | position: absolute': '셈 밖 — 쓰는 곳 0',
  '@media (max-width: 759.98px) » .palette | position: absolute': `${PASS_SAME}(도면 아래 시트, DOM도 도면 칸 뒤)`,
  '@media (max-width: 759.98px) » .palette-resize::before | position: absolute': '셈 밖 — 꾸밈',
  '.ribbon-pop | position: fixed': '통과 — 열면 초점을 팝업 첫 컨트롤로, Tab 차례를 연 단추 바로 뒤처럼(283차)',
  '.language-control-floating | position: fixed': '통과 — 머리(제목 막대)가 없는 쪽에서만 뜸(앱 화면은 제목 막대 안)',
  '.language-list | position: fixed': '통과 — 누르기로 여는 언어 목록 팝업(site-kit)',
  '.mview-card | position: absolute': `${PASS_SAME}(도면 아래, DOM도 drawingHost 끝)`,
  // 440차(WCAG 3.2.3·2.4.3): 전에는 동작 2칸·닫기 3칸이라 보이는 차례(결과 글·동작·닫기)가 Tab 차례(결과 글·닫기·동작)·세로 화면 차례와 갈렸다 — 칸 번호를 맞바꿈
  '@media (max-height: 479.98px) » .mview-card.is-notice > .mv-acts, .mview-card.is-result > .mv-acts | grid-column: 3':
    `${PASS_SAME}(낮은 화면 한 줄 결과 글 | 닫기 | 동작 = DOM 결과 글·닫기·동작 = 세로 화면 결과 글 | 닫기 / 동작 줄 — 440차)`,
  '@media (max-height: 479.98px) » .mview-card.is-notice > .mv-acts, .mview-card.is-result > .mv-acts | grid-row: 1': '통과 — 위와 같음',
  '@media (max-height: 479.98px) » .mview-card.is-notice > .mv-close, .mview-card.is-result > .mv-close | grid-column: 2': '통과 — 위와 같음',
  '@media (max-height: 479.98px) » .mview-card.is-notice > .mv-close, .mview-card.is-result > .mv-close | grid-row: 1': '통과 — 위와 같음',
  // 779 · 781차: 낮은 화면의 명령행 — 위에 기록 | 입력, 그 아래 물음, 완료·취소 단추가 오른쪽. DOM은 기록·물음·입력·단추이고 초점 칸은 입력·단추뿐이라
  // Tab 차례가 보이는 차례와 같다. 물음은 입력 칸의 설명(aria-describedby)으로 읽힌다
  '@media (max-height: 479.98px) » .cmd-prompt | grid-area: 2 / 1 / 3 / 3': '통과 — 초점 칸이 아닌 물음 글은 기록과 입력의 바로 아래, 읽는 차례는 DOM 그대로',
  '@media (max-height: 479.98px) » .cmd-input | grid-area: 1 / 2': '통과 — 위와 같음(쉴 때 입력 칸이 있던 자리, 다음 초점은 오른쪽 단추)',
  '@media (max-height: 479.98px) » .cmd-history:not(.expanded) > :not(:last-child) | position: absolute': `${PASS_SAME}(지난 기록 줄은 보이지 않는 1px, 읽는 차례는 DOM 그대로)`,
  '@media (max-height: 479.98px) » .cmd-keys | grid-area: 1 / 3 / 3': `${PASS_SAME}(단추는 DOM에서도 끝)`,
  // 777차: 점을 찍는 동안의 카드는 낮은 화면에서 셋째 줄(객체 스냅 칩)이 카드 밖으로 잘렸다 — 옵션 단추와 칩을 한 줄에
  '@media (max-height: 479.98px) » .mview-card.is-prompt > .mv-body | grid-column: 1 / 3':
    `${PASS_SAME}(낮은 화면 물음 글 | 닫기 / 옵션 단추 | 스냅 칩 = DOM 물음 글·닫기·옵션 단추·스냅 칩 = 세로 화면의 차례)`,
  '@media (max-height: 479.98px) » .mview-card.is-prompt:has(> .mv-snaps) > .mv-acts | grid-column: 1': '통과 — 위와 같음',
  '@media (max-height: 479.98px) » .mview-card.is-prompt > .mv-snaps | grid-column: 2 / -1': '통과 — 위와 같음',
  // 745차: 표 스타일 수정(휴대폰)의 칸 이름 — 줄의 첫 칸이 그 줄 맨 위를 다 차지하고 데이터·머리글·제목 칸은 DOM 차례대로 아랫줄
  '@media (max-width: 480px) » .ts-grid tr > :first-child | grid-column: 1 / -1': '통과 — 줄 전체 차지(자리 바꿈 없음)',
  '.mv-acts | grid-column: 1 / -1': '통과 — 줄 전체 차지(자리 바꿈 없음)',
  '.mv-snaps | grid-column: 1 / -1': '통과 — 줄 전체 차지(자리 바꿈 없음)',
  '.mv-snap::before | position: absolute': '셈 밖 — 꾸밈(알약 그림)',
};
/** index.html 안 style */
const HTML_ORDER: Record<string, string> = {
  '.site-intro | grid-row: 1/-1': '통과 — 앱이 뜨기 전 정적 소개가 모든 행을 차지(혼자 보임)',
};
/** .ts 창 CSS(파일마다 수) — 판정·근거 */
const TS_ORDER: Record<string, { n: number; why: string }> = {
  'src/app/blkcmds-palette.ts': { n: 1, why: '통과 — 사용자가 연 블록 팔레트 창(본문 끝), 열면 초점이 창 안' },
  'src/app/comparelist-panel.ts': { n: 2, why: '통과 — 도면 위 비교의 바뀐 것 목록 판(785차 — 방 면적표 판과 같음)과, 굴리는 칸 안에서 차례대로 아래로 놓는 줄(글의 차례 = 보이는 차례)' },
  'src/app/compare-ui.ts': { n: 2, why: '통과 — 도면 위 비교 막대·그 팝업: 앞뒤가 도면 캔버스(글 없음)라 차례가 뜻을 바꾸지 않음' },
  'src/app/designcenter.ts': { n: 1, why: '통과 — 사용자가 연 디자인센터 창(본문 끝), 열면 초점이 내용 칸' },
  'src/app/editcmds2-qp.ts': { n: 1, why: '셈 밖 — 빠른 특성: 고른 객체 자리를 따라가는 도면 위 덧그림' },
  'src/app/layerqty-panel.ts': { n: 1, why: '통과 — 도면 위 도면층 물량표 판(783차 — 방 면적표 판과 같음)' },
  'src/app/layoutset-ui.ts': { n: 1, why: '셈 밖 — 자리의 그림판과 그 위의 네모와 번호(둘 다 숨김 — 같은 것을 옆 목록이 글로 말한다, 801차)' },
  'src/app/modelsheets-ui.ts': { n: 1, why: '셈 밖 — 모형 그림의 그림판과 그 위의 테두리(둘 다 숨김 — 같은 것을 옆 목록이 글로 말한다, 797차)' },
  'src/app/refedit-ui.ts': { n: 1, why: '통과 — 도면 위 참조 편집 막대(비교 막대와 같음)' },
  'src/app/roomfin-ui.ts': { n: 2, why: '통과 — 방 면적표 줄의 마감 물량(787차)은 DOM에서도 그 줄의 끝이고 다음 줄 전체. 휴대폰에서는 둘째 글과 함께 첫 칸부터 쓴다(차례는 그대로)' },
  'src/app/plandim-ui.ts': { n: 1, why: '통과 — 도면 위 평면 치수 판(802차 — 방 면적표 판과 같음)' },
  'src/app/pointset-ui.ts': { n: 3, why: '통과 — 도면 위 점 번호 판(803차 — 방 면적표 판과 같음), 목록의 줄에서 설명과 까닭의 자리(차례는 문서 그대로)' },
  'src/app/terrain-ui.ts': { n: 1, why: '통과 — 도면 위 지반 판(805차 — 방 면적표 판과 같음)' },
  'src/app/reviseset-ui.ts': { n: 1, why: '통과 — 내용 칸이 한 줄을 다 쓴다(차례는 문서 그대로, 806차)' },
  'src/app/revisepic.ts': { n: 1, why: '셈 밖 — 개정 표시 그림의 그림판과 그 위의 구름(둘 다 숨김 — 같은 것을 아래 목록이 글로 말한다, 808차)' },
  'src/app/runqty-ui.ts': { n: 1, why: '통과 — 도면 위 배관 · 배선 수량 판(804차 — 방 면적표 판과 같음)' },
  'src/app/roompanel.ts': { n: 2, why: '통과 — 도면 위 방 면적표 판(777차 — 참조 편집 막대와 같음), 줄의 둘째 글(도면 단위·둘레)은 DOM에서도 그 줄의 끝이고 다음 줄 전체' },
  'src/app/textedit/style.ts': { n: 3, why: '셈 밖 — 제자리 글 편집기·도구 모음·손잡이: 도면 글 자리를 따라감, 열면 초점이 편집 칸' },
  // 444차: 특성 칸 도움 줄(span.prop-hint — 타원 반지름 비율)은 그 칸 바로 뒤 줄 전체(grid-column 1/-1). 치수 스타일 오류 글은 744차부터 차례 규칙 없이 줄을 바꿔(flex-wrap) 그 칸 바로 뒤 줄 전체
  'src/app/ui/palettes.ts': { n: 2, why: '통과 — 399차 도면층 수 알림 칸: 화면 밖 1px(보이지 않음)이고 DOM도 팔레트 끝(탭 몸 뒤)이라 읽는 차례 그대로, 444차 특성 칸 도움 줄은 그 칸 바로 뒤 줄 전체' },
};
const TS_RE =
  /position:\s*['"]?(?:absolute|fixed)|grid-(?:area|row|column)(?:-start|-end)?\s*:|(?:row|column)-reverse|[;{]\s*order\s*:\s*-?\d|\.style\.(?:order|gridRow|gridColumn|gridArea|flexDirection|position)\s*=|setProperty\(\s*['"](?:order|grid-[a-z-]+|position|flex-direction)['"]/g;

describe('362차 나) 의미 있는 순서 — 차례를 바꿀 수 있는 CSS 규칙', () => {
  it('src/styles.css·index.html의 차례 규칙이 표와 같다(표 밖 새 규칙 0) — 판정은 통과 또는 셈 밖', () => {
    expect(orderDecls(read('src/styles.css')).sort()).toEqual(Object.keys(ORDER).sort());
    const html = read('index.html');
    const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]!).join('\n');
    expect(orderDecls(styles).sort()).toEqual(Object.keys(HTML_ORDER).sort());
    for (const v of [...Object.values(ORDER), ...Object.values(HTML_ORDER), ...Object.values(TS_ORDER).map((t) => t.why)]) expect(v).toMatch(/^(?:통과|셈 밖) — ./);
  });

  it('.ts 창 CSS의 차례 규칙 수가 파일마다 표와 같다(표 밖 새 규칙 0)', () => {
    const got: Record<string, number> = {};
    for (const f of walk('src')) {
      const n = [...read(f).matchAll(TS_RE)].length;
      if (n) got[f] = n;
    }
    expect(got).toEqual(Object.fromEntries(Object.entries(TS_ORDER).map(([f, t]) => [f, t.n])));
  });

  it('앱 틀 행 번호는 DOM 차례 그대로(제목 막대·리본 탭·리본·파일 탭·작업 영역·배치 탭·상태 막대)', () => {
    const shell = read('src/app/ui/shell.ts');
    expect(shell).toContain('root.replaceChildren(this.title, this.ribbonTabs, this.ribbon, this.fileTabs, this.workspace, this.layoutTabs, this.status, this.fileInput)');
    expect(shell).toContain('this.root.insertBefore(this.mobile.bar, this.ribbonTabs)');
    const decls = orderDecls(read('src/styles.css'));
    const rowOf = (c: string) => Number(/grid-row: (\d+)$/.exec(decls.find((d) => d.startsWith(`#app > .${c} |`)) ?? '')?.[1]);
    expect(['titlebar', 'ribbon-tabs', 'ribbon', 'filetabs', 'workspace', 'layouttabs', 'statusbar'].map(rowOf)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(rowOf('viewbar')).toBe(2);
  });
});
