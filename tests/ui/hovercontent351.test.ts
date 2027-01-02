// @vitest-environment jsdom
/**
 * 351차: 올림·초점으로 뜨는 내용(WCAG 2.2 1.4.13 Content on Hover or Focus). 앱이 포인터 올림·키보드 초점으로 띄우는 내용은
 * (1) 닫을 수 있고(포인터·초점을 옮기지 않고 — 보통 Esc; 다른 내용을 가리지 않으면 예외) (2) 포인터를 그 내용 위로 옮겨도 사라지지 않으며
 * (3) 올림이 걷히거나 닫을 때까지 남아야 한다(시간으로 사라지지 않음). 브라우저 title 말풍선은 사용자 에이전트 몫이라 셈 밖이다.
 *
 * 가) 소스 훑기: src의 올림·초점 사건 이름·on 속성·커서를 올려 여는 메뉴·메뉴 항목 올림 고리·title 풀이·App 머묾 타이머와
 *     :hover·:focus 규칙 가운데 꾸밈(색·테두리·윤곽선) 밖 속성을 바꾸는 것을 표와 견준다 — 표 밖 새 자리가 생기면 실패한다
 *     (1)(2)(3)을 보고 표에 더한다(표는 CHANGELOG 351차 절).
 * 나) 고친 것 — 다기능 그립 메뉴(커서를 올려 연 메뉴, ui/dom.ts showMenu `{ hover: true }`): 치던 자리의 초점을 빼앗지 않아(262차) 메뉴의 키 처리가
 *     Esc를 받지 못했다(Esc가 앱의 선택 해제로 가 그립은 사라지고 메뉴는 남음). 진짜 사건(Esc·포인터 옮김·가짜 시계)으로 (1)(2)(3)을 본다.
 *     포인터가 그립에서 메뉴로 가는 동안 두는 App 쪽 셈(40픽셀)은 tests/settings/app.test.ts 351차 절.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { closeMenu, showMenu } from '../../src/app/ui/dom';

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

/** 파일마다 맞은 수(0은 뺌) */
function count(re: RegExp, files: Iterable<string> = SRC.keys()): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of files) {
    const n = (SRC.get(f)!.match(re) ?? []).length;
    if (n) out[f] = n;
  }
  return out;
}

interface Rule {
  file: string;
  sel: string;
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
        const decls = new Map<string, string>();
        for (const d of buf.split(';')) {
          const i = d.indexOf(':');
          if (i > 0) decls.set(d.slice(0, i).trim(), d.slice(i + 1).trim());
        }
        for (const sel of splitSelectors(head)) out.push({ file, sel, decls });
      }
      buf = '';
    } else buf += ch;
  }
  return out;
}

/** .ts 안 CSS 글(창마다 붙이는 한 줄 규칙 — `.dc-tree .n:hover{background:…}`). 주석 줄·코드 줄(따옴표·쌍반점이 선택자 자리에 든 것)은 뺀다 */
function inlineCss(file: string, src: string): Rule[] {
  const out: Rule[] = [];
  for (const line of src.split('\n')) {
    const t = line.trim();
    if (t.startsWith('*') || t.startsWith('//') || t.startsWith('/*')) continue;
    for (const m of t.matchAll(/([^{}`'";]*:(?:hover|focus)[^{}`'";]*)\{([^{}`]*)\}/g)) out.push(...parseCss(file, `${m[1]}{${m[2]}}`));
  }
  return out;
}

const PSEUDO = /:(?:hover|focus)(?:-within|-visible)?\b/;
/** 꾸밈 속성 — 있는 칸의 겉모습만 바꾼다(새 내용을 띄우지 않음) */
const RESTYLE = new Set(['background', 'background-color', 'color', 'border-color', 'outline', 'outline-offset', 'filter', 'text-decoration', 'z-index', 'box-shadow', 'cursor']);

/** 꾸밈 밖 속성을 바꾸는 :hover·:focus 규칙(파일 · 선택자 → 바꾸는 속성)과 판정 */
const NON_RESTYLE: Record<string, { props: string[]; why: string }> = {
  'src/styles.css | .filetab .x:hover': { props: ['opacity'], why: '늘 보이는 파일 탭 닫기 단추를 0.6 → 1로 진하게 — 새 내용 아님' },
  // 437차
  'src/styles.css | .filetab .x:focus-visible': { props: ['opacity'], why: '키보드 초점이 든 파일 탭 닫기 단추를 0.7 → 1로 — 칸 opacity가 초점 고리까지 흐리지 않게(WCAG 1.4.11), 새 내용 아님' },
  'src/styles.css | .workspace.kb-up:has(> .palette:not([hidden])) .cmdline:not(:focus-within)': { props: ['visibility'], why: '휴대폰 자판이 올라온 동안 초점 없는 명령행을 숨김 — 띄우지 않음' },
  'src/styles.css | .workspace.kb-up:has(.cmdline:focus-within) > .palette': { props: ['visibility'], why: '명령행에 초점이면 팔레트를 숨김 — 띄우지 않음' },
  'src/styles.css | .workspace.kb-up:has(.cmdline:focus-within) .cmdline': { props: ['bottom'], why: '초점 받은 명령행 자신의 자리 — 덧붙은 내용 아님' },
  // 431차
  'src/styles.css | .skip-link:not(:focus)': { props: ['clip-path'], why: '본문으로 건너뛰기 링크를 초점이 없을 때 접어 둠 — 초점 받은 칸 자신이 보일 뿐(덧붙여 띄우는 내용 아님), 초점을 옮기면 다시 접힘' },
};

describe('가) 올림·초점으로 띄우는 자리 표(src 소스 훑기)', () => {
  it('src .ts를 모두 읽는다(훑기가 비지 않게)', () => {
    expect(SRC.size).toBeGreaterThan(600);
    expect(SRC.has('src/app/ui/dom.ts') && SRC.has('src/app/app.ts')).toBe(true);
  });

  it("올림·초점 사건 이름('pointermove' 등): 도면 포인터 길 하나와 끌기·사건 멈춤·Ctrl 읽기뿐", () => {
    // view.ts — 도면 위 포인터 → App move(다기능 그립 메뉴·올림 강조·커서 옆 글·스냅 표지·추적 획득·HATCH·DIM 미리 보기 — 표 1·3~9).
    // 나머지는 띄우는 내용이 없다: 창 안 사건 멈춤 배열(designcenter·blkcmds-palette·compare-ui·refedit-ui)·창 머리·손잡이 끌기(더하기·떼기)·Ctrl(⌘) 눌림 읽기(gripmenu)·
    // 알림 줄 비키기(352차 ui/dom.ts dodgeToasts — 초점이 옮겨 온 칸을 떠 있는 알림이 통째로 덮는지 보고 알림 줄을 옮길 뿐, 띄우는 내용 없음 — WCAG 2.4.11)·
    // 알림 시간 멈춤(355차 ui/dom.ts closeAfter 둘 — 떠 있는 알림에 포인터·초점이 든 동안 시간 닫힘을 멈출 뿐, 띄우는 내용 없음 — WCAG 2.2.1, tests/ui/timing355)·
    // 끌어 놓기 칸 강조 떼기(382차 ui/shell.ts — 파일 끌기 뒤 첫 포인터 움직임에 시작 화면 놓기 칸 강조를 뗄 뿐, 띄우는 내용 없음 — tests/app/dragdrop382).
    // 485차: 창 머리·손잡이 끌기 넷(블록 팔레트·디자인센터 머리, 글 편집기 폭, 팔레트 크기)의 움직임 더하기·떼기는 ui/dom.ts holdDrag 둘로 모임
    // (blkcmds-palette 3 → 1·designcenter 3 → 1·editor 2 → 0·palettes 2 → 0·dom 3 → 5 — 띄우는 내용 없음, tests/holddrag485)
    // 573차: 디자인센터 내용 목록 'focus' — 초점이 오면 활성 항목(aria-activedescendant)을 첫 고른 항목·첫 항목으로 둘 뿐, 띄우는 내용 없음(designcenter 1 → 2, tests/app/listkeys573)
    // 575차: 도면층 도구 목록(PickList) 'focus' — 같은 꼴(활성 항목을 첫 고른 항목·첫 항목으로 둘 뿐, 띄우는 내용 없음 — layertools-ui 0 → 1, tests/app/picklistkeys575)
    // 747차: 대화 상자(dialog)의 'focusin' — 초점이 든 칸과 그때 글을 적어 둘 뿐(친 글이 있으면 첫 Esc가 칸에서만 나온다), 띄우는 내용 없음(dom 5 → 6, tests/app/measure747)
    expect(count(/(['"`])(?:mouseenter|mouseover|mousemove|pointerenter|pointerover|pointermove|focus|focusin)\1/g)).toEqual({
      'src/app/blkcmds-palette.ts': 1,
      'src/app/compare-ui.ts': 1,
      // 785차: 판의 사건 멈춤 배열(띄우는 내용 없음)
      'src/app/comparelist-panel.ts': 1,
      'src/app/designcenter.ts': 2,
      'src/app/gripmenu.ts': 1,
      'src/app/layertools-ui.ts': 1,
      'src/app/refedit-ui.ts': 1,
      // 777차: 판의 사건 멈춤 배열(띄우는 내용 없음), 783차 · 802차 · 803차: 같은 것(803차의 다른 하나는 도면층과 블록의 목록을 처음 누를 때 채우는 것)
      'src/app/layerqty-panel.ts': 1,
      'src/app/plandim-ui.ts': 1,
      'src/app/pointset-ui.ts': 2,
      'src/app/runqty-ui.ts': 1,
      'src/app/symbolcount-ui.ts': 1,
      'src/app/parking-ui.ts': 1,
      'src/app/stairs-ui.ts': 1,
      'src/app/sewer-ui.ts': 1,
      'src/app/rebar-ui.ts': 1,
      'src/app/frame-ui.ts': 1,
      'src/app/steel-ui.ts': 1,
      'src/app/wallqty-ui.ts': 1,
      'src/app/slab-ui.ts': 1,
      'src/app/roof-ui.ts': 1,
      'src/app/pave-ui.ts': 1,
      'src/app/ceil-ui.ts': 1,
      'src/app/coat-ui.ts': 1,
      'src/app/bill-ui.ts': 1,
      'src/app/billdiff-ui.ts': 1,
      'src/app/bim-ui.ts': 1,
      'src/app/elev-ui.ts': 1,
      // 820차: 타일 나누기 판 — 위와 같다
      'src/app/tile-ui.ts': 1,
      // 822차: 전기 회로 판 — 위와 같다
      'src/app/circuit-ui.ts': 1,
      // 823차: 조도 계산 판 — 위와 같다
      'src/app/light-ui.ts': 1,
      'src/app/cover-ui.ts': 1,
      // 805차: 판의 사건 멈춤 배열(띄우는 내용 없음)
      'src/app/terrain-ui.ts': 1,
      'src/app/roompanel.ts': 1,
      'src/app/ui/dom.ts': 6,
      'src/app/ui/shell.ts': 1,
      'src/app/view.ts': 1,
    });
  });

  it('on 속성·커서를 올려 여는 메뉴·메뉴 항목 올림 고리·title 풀이', () => {
    // 메뉴 항목 onmouseenter → MenuItem.hover(선택 순환 후보 강조 — 다른 내용을 가리지 않음, 표 2)
    expect(count(/\bon(?:mouseenter|mouseover|mousemove|pointerenter|pointerover|pointermove|focus|focusin)\b/g)).toEqual({ 'src/app/ui/dom.ts': 1 });
    // 커서를 올려 연 메뉴는 다기능 그립 하나(표 1 — 351차가 Esc 닫기를 고침, 아래 나)
    expect(count(/\bhover:\s*true\b/g)).toEqual({ 'src/app/app.ts': 1 });
    expect(count(/\bhover:\s*\(\)\s*=>/g)).toEqual({ 'src/app/app.ts': 1 });
    // 하이퍼링크 풀이는 도면 요소의 title(브라우저 말풍선 — 셈 밖, 표 10). 리본 단추 풀이도 title(ribbonTip — 표 11)
    expect(count(/\bhoverTip\s*=(?!=)/g)).toEqual({ 'src/app/hyperlink.ts': 1 });
    expect(count(/\bview\.el\.title\s*=/g)).toEqual({ 'src/app/app.ts': 3 });
    expect(count(/\bel\.title = ribbonTip\(/g)).toEqual({ 'src/app/ui/shell.ts': 1 });
  });

  it('App의 시간 미룸(머묾으로 뜨는 내용의 길): app.ts setTimeout 7', () => {
    // 뷰포트 보기 미뤄 쓰기 1·상세 그리기 1(띄우는 내용 아님), 추적 획득 1·연장선·평행 획득 1(표 7 — 머문 점에 남음),
    // 올림 강조 2(표 3), 다기능 그립 메뉴 1(표 1). 새 타이머가 생기면 머묾으로 띄우는 내용인지 보고 표에 더한다
    expect(count(/setTimeout\(/g, ['src/app/app.ts'])).toEqual({ 'src/app/app.ts': 7 });
  });

  it(':hover·:focus 규칙은 꾸밈만 — 꾸밈 밖 속성을 바꾸는 규칙은 표(NON_RESTYLE)와 같다', () => {
    const rules = [...parseCss('src/styles.css', read('src/styles.css'))];
    for (const [f, s] of SRC) if (PSEUDO.test(s)) rules.push(...inlineCss(f, s));
    const pseudo = rules.filter((r) => PSEUDO.test(r.sel));
    // styles.css만이 아니라 창마다 붙이는 .ts 안 CSS도 읽는다(비지 않게)
    expect(pseudo.filter((r) => r.file === 'src/styles.css').length).toBeGreaterThan(40);
    expect(pseudo.filter((r) => r.file !== 'src/styles.css').length).toBeGreaterThan(20);
    const got: Record<string, string[]> = {};
    for (const r of pseudo) {
      const props = [...r.decls.keys()].filter((p) => !RESTYLE.has(p));
      if (props.length) got[`${r.file} | ${r.sel}`] = props.sort();
    }
    expect(got).toEqual(Object.fromEntries(Object.entries(NON_RESTYLE).map(([k, v]) => [k, v.props])));
  });
});

const key = (el: EventTarget, k: string) => {
  const ev = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true });
  el.dispatchEvent(ev);
  return ev;
};
const menu = () => document.querySelector('.menu');
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('나) 다기능 그립 메뉴(커서를 올려 연 메뉴) — 진짜 사건으로 (1)(2)(3)', () => {
  afterEach(() => {
    closeMenu();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('(1) 초점이 마우스로 누른 단추(리본 단추 등 — :focus-visible 아님)에 남은 채 Esc: 메뉴만 닫고 그 단추·앱의 Esc(선택 해제)로 넘기지 않는다 — 다음 Esc는 앱으로', () => {
    const btn = document.createElement('button');
    document.body.append(btn);
    btn.focus();
    const onBtn = vi.fn();
    const onWindow = vi.fn();
    btn.addEventListener('keydown', onBtn);
    window.addEventListener('keydown', onWindow);
    // 마우스로 누른 단추는 :focus-visible이 아니다(jsdom은 판별이 브라우저와 달라 고정한다). 명령행 입력 칸은 브라우저에서 늘 :focus-visible이라
    // 메뉴가 초점을 받는 길(아래 셋째 시험 꼴)
    const visible = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, sel: string) {
      if (sel === ':focus-visible') return false;
      return Element.prototype.closest.call(this, sel) === this;
    });
    try {
      showMenu(20, 20, [{ label: '스트레치' }, { label: '정점 추가' }], { hover: true });
      visible.mockRestore();
      // 치던 자리의 초점은 그대로(262차)
      expect(document.activeElement).toBe(btn);
      const ev = key(btn, 'Escape');
      expect(menu()).toBeNull();
      expect(ev.defaultPrevented).toBe(true);
      expect(onBtn).not.toHaveBeenCalled();
      expect(onWindow).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(btn);
      // 닫으면 듣개를 뗀다 — 다음 Esc는 단추·앱(선택 해제)으로(AutoCAD처럼 한 번 더 누르면 선택을 푼다)
      key(btn, 'Escape');
      expect(onBtn).toHaveBeenCalledTimes(1);
      expect(onWindow).toHaveBeenCalledTimes(1);
    } finally {
      visible.mockRestore();
      window.removeEventListener('keydown', onWindow);
    }
  });

  it('(1) 초점이 본문이어도 같고, 다른 길로 닫혀도(바깥 누르기·다른 메뉴·closeMenu) Esc 듣개가 남지 않는다', async () => {
    const onWindow = vi.fn();
    window.addEventListener('keydown', onWindow);
    try {
      showMenu(20, 20, [{ label: '스트레치' }], { hover: true });
      expect(document.activeElement).toBe(document.body);
      key(document.body, 'Escape');
      expect(menu()).toBeNull();
      expect(onWindow).not.toHaveBeenCalled();
      // 바깥 누르기로 닫힘
      showMenu(20, 20, [{ label: '스트레치' }], { hover: true });
      await tick();
      document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      expect(menu()).toBeNull();
      key(document.body, 'Escape');
      expect(onWindow).toHaveBeenCalledTimes(1);
      // 누르기로 연 다른 메뉴로 바뀜: 그 메뉴는 초점이 들어가 제 키 처리가 Esc를 받는다
      showMenu(20, 20, [{ label: '스트레치' }], { hover: true });
      showMenu(20, 20, [{ label: '복사' }]);
      expect(document.activeElement!.textContent).toBe('복사');
      key(document.activeElement!, 'Escape');
      expect(menu()).toBeNull();
      expect(onWindow).toHaveBeenCalledTimes(1);
      key(document.body, 'Escape');
      expect(onWindow).toHaveBeenCalledTimes(2);
      // closeMenu(그립에서 멀어짐 — app.ts updateGripHover)
      showMenu(20, 20, [{ label: '스트레치' }], { hover: true });
      closeMenu();
      key(document.body, 'Escape');
      expect(onWindow).toHaveBeenCalledTimes(3);
    } finally {
      window.removeEventListener('keydown', onWindow);
    }
  });

  it('(1) 키보드로 옮긴 초점이 있던 곳에서 연 메뉴는 지금처럼 메뉴 안 초점 — Esc는 메뉴의 키 처리가 닫고 연 곳으로 돌려준다', () => {
    const opener = document.createElement('button');
    document.body.append(opener);
    opener.focus();
    const onWindow = vi.fn();
    window.addEventListener('keydown', onWindow);
    const visible = vi.spyOn(Element.prototype, 'matches').mockImplementation(function (this: Element, sel: string) {
      if (sel === ':focus-visible') return this === opener;
      return Element.prototype.closest.call(this, sel) === this;
    });
    try {
      showMenu(20, 20, [{ label: '스트레치' }], { hover: true });
      visible.mockRestore();
      expect(document.activeElement!.textContent).toBe('스트레치');
      key(document.activeElement!, 'Escape');
      expect(menu()).toBeNull();
      expect(document.activeElement).toBe(opener);
      expect(onWindow).not.toHaveBeenCalled();
      key(opener, 'Escape');
      expect(onWindow).toHaveBeenCalledTimes(1);
    } finally {
      visible.mockRestore();
      window.removeEventListener('keydown', onWindow);
    }
  });

  it('(2) 포인터를 메뉴 위로 옮겨도(올림·움직임·메뉴 안 누르기) 닫지 않는다 — 바깥을 누르면 닫는다', async () => {
    showMenu(20, 20, [{ label: '스트레치' }, { label: '정점 추가' }], { hover: true });
    await tick();
    const items = [...menu()!.querySelectorAll('button')];
    for (const it of items)
      for (const t of ['pointerover', 'pointerenter', 'mouseover', 'mouseenter', 'pointermove', 'mousemove', 'pointerleave', 'mouseleave']) it.dispatchEvent(new Event(t, { bubbles: true }));
    items[1]!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(menu()).not.toBeNull();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(menu()).toBeNull();
  });

  it('(3) 시간이 지나도 남는다(가짜 시계 60초) — 항목을 고르면 닫힌다', () => {
    vi.useFakeTimers();
    const run = vi.fn();
    showMenu(20, 20, [{ label: '스트레치', run }], { hover: true });
    vi.advanceTimersByTime(60_000);
    expect(menu()).not.toBeNull();
    (menu()!.querySelector('button') as HTMLButtonElement).click();
    expect(run).toHaveBeenCalledTimes(1);
    expect(menu()).toBeNull();
  });
});
