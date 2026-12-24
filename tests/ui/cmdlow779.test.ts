// @vitest-environment jsdom
/**
 * 779차(표는 docs/CHANGELOG.md 779차 절) — 낮은 화면(가로로 눕힌 휴대폰)의 명령행.
 * 844×390에서 명령행이 도면 198px 가운데 쉴 때 79px·LINE 99px·ROOMAREAS 105px(아래 틈 12px까지)을 덮었고, 방 면적표 판이 완료·취소 단추와 입력 칸을 가렸다.
 * 기록은 마지막 줄만, 물음·입력은 그 밑, 단추는 오른쪽에 두 줄을 함께 — 높이는 진짜 브라우저로 쟀고(CHANGELOG), 여기서는 그 꼴을 만드는 규칙과 동작을 본다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CommandLine, type CommandLineHost } from '../../src/app/commandline';

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
const H = innerHeight;

afterEach(() => {
  vi.restoreAllMocks();
  window.innerHeight = H;
  document.body.replaceChildren();
});

/** styles.css에서 낮은 화면 덩이(max-height: 479.98px)마다의 규칙을 선택자 → 선언으로(뒤의 것이 이김) */
function low(): Map<string, Map<string, string>> {
  const css = read('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const out = new Map<string, Map<string, string>>();
  const HEAD = '@media (max-height: 479.98px) {';
  for (let at = css.indexOf(HEAD); at >= 0; at = css.indexOf(HEAD, at + 1)) {
    let depth = 1;
    let i = at + HEAD.length;
    const from = i;
    for (; depth > 0; i++) depth += css[i] === '{' ? 1 : css[i] === '}' ? -1 : 0;
    for (const m of css.slice(from, i - 1).matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const sel = m[1]!.trim().replace(/\s+/g, ' ');
      const decls = out.get(sel) ?? new Map<string, string>();
      for (const d of m[2]!.split(';')) {
        const c = d.indexOf(':');
        if (c > 0) decls.set(d.slice(0, c).trim(), d.slice(c + 1).trim());
      }
      out.set(sel, decls);
    }
  }
  return out;
}

function line(): { cmd: CommandLine; hist: HTMLElement; open: () => boolean } {
  const host = { submit: vi.fn(), cancel: vi.fn(), keyword: vi.fn(), suggest: () => [] } as unknown as CommandLineHost;
  const cmd = new CommandLine(document.body, host);
  const hist = cmd.el.querySelector<HTMLElement>('.cmd-history')!;
  return { cmd, hist, open: () => hist.classList.contains('expanded') };
}
/** 진짜 브라우저의 누름: 두 번째 누름은 detail 2이고 dblclick이 뒤따른다 */
const click = (el: HTMLElement, detail = 1) => el.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));

describe('낮은 화면의 명령행 — 자리', () => {
  it('바닥에 붙어 폭을 다 쓰고, 기록·물음·입력은 왼쪽 두 줄, 단추는 오른쪽에서 두 줄을 함께 쓴다', () => {
    const r = low();
    expect(r.get('.cmdline')?.get('display')).toBe('grid');
    expect([r.get('.cmdline')?.get('bottom'), r.get('.cmdline')?.get('left'), r.get('.cmdline')?.get('width'), r.get('.cmdline')?.get('transform')]).toEqual(['0', '0', '100%', 'none']);
    expect(r.get('.cmd-row')?.get('display')).toBe('contents');
    // 기록은 자리를 적지 않아 첫 칸이고, 그 오른쪽이 입력 칸이다(781차)
    expect([r.get('.cmd-history')?.get('grid-column'), r.get('.cmd-input')?.get('grid-area')]).toEqual([undefined, '1 / 2']);
    expect(r.get('.cmd-keys')?.get('grid-area')).toBe('1 / 3 / 3');
    // 기록과 입력 칸이 한 줄. 물음이 없으면 입력 칸을 넓힌다
    const width = (k: string): number => Number.parseInt(r.get(k)!.get('width')!, 10);
    expect(width('.cmd-prompt[hidden] + .cmd-input')).toBeGreaterThan(width('.cmd-input'));
    // 그때 입력 칸은 오른쪽이고 후보 목록도 그 위에 뜬다(목록은 .cmd-row 바로 뒤)
    const sugg = r.get('.cmd-row:has(> .cmd-prompt[hidden]) + .cmd-suggest');
    expect([sugg?.get('right'), sugg?.get('left')]).toEqual(['0', 'auto']);
    expect(line().cmd.el.querySelector('.cmd-row + .cmd-suggest')).not.toBeNull();
  });

  it('물음은 자르지 않고(말줄임·높이 한도 없음) 입력 칸과 단추의 자리를 남긴다', () => {
    const r = low();
    const p = r.get('.cmd-prompt');
    expect(p?.get('max-width')).toBe('none');
    for (const k of ['overflow', 'text-overflow', 'max-height', 'height', 'white-space', 'display']) expect(p?.get(k), k).toBeUndefined();
    // 781차: 입력 칸은 기록의 오른쪽이고, 물음은 단추의 왼쪽을 모두 쓴다
    expect(r.get('.cmdline')?.get('grid-template-columns')).toBe('minmax(0, 1fr) auto auto');
    expect([r.get('.cmd-input')?.get('grid-area'), p?.get('grid-area'), r.get('.cmd-keys')?.get('grid-area')]).toEqual(['1 / 2', '2 / 1 / 3 / 3', '1 / 3 / 3']);
  });

  it('지난 기록 줄은 display:none이 아니라 1px로 접어 화면 낭독기의 기록에 남고, 펴면 규칙이 걸리지 않는다', () => {
    const old = low().get('.cmd-history:not(.expanded) > :not(:last-child)');
    expect(old?.get('position')).toBe('absolute');
    expect(old?.get('clip-path')).toBe('inset(50%)');
    expect(old?.get('display')).toBeUndefined();
    expect(old?.get('visibility')).toBeUndefined();
  });

  it('펼친 방 면적표 판이 떠 있는 동안에만 판 폭만큼 비킨다(접은 판은 위쪽 머리 줄뿐이라 비키지 않는다)', () => {
    const src = read('src/app/roompanel.ts');
    const block = /@media \(max-height:479\.98px\) and \(min-width:600px\)\{([\s\S]*?)\}\}/.exec(src)?.[1] ?? '';
    const panel = Number(/\.rm-panel\{top:4px;right:(\d+)px;width:\d+px/.exec(block)?.[1]) + Number(/\.rm-panel\{top:4px;right:\d+px;width:(\d+)px/.exec(block)?.[1]);
    const dodge = /div:has\(> \.drawing > \.rm-panel\.rm-whole:not\(\[hidden\]\)\) \.cmdline\{width:calc\(100% - (\d+)px\)/.exec(block);
    expect(Number(dodge?.[1])).toBeGreaterThanOrEqual(panel);
  });
});

describe('낮은 화면의 명령행 — 기록 펴기', () => {
  it('한 번 누르면 펴지고 다시 누르면 접힌다. 빠르게 두 번 누르면 한 번으로 센다', () => {
    window.innerHeight = 390;
    const { hist, open } = line();
    click(hist);
    expect(open()).toBe(true);
    click(hist);
    expect(open()).toBe(false);
    click(hist);
    click(hist, 2);
    hist.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));
    expect(open()).toBe(true);
  });

  it('기록 글을 끌어 고른 채 손을 떼면 접지 않는다', () => {
    window.innerHeight = 390;
    const { cmd, hist, open } = line();
    cmd.print('면적 = 13.34');
    click(hist);
    getSelection()!.selectAllChildren(hist.lastElementChild!);
    click(hist);
    expect(open()).toBe(true);
    getSelection()!.removeAllRanges();
    click(hist);
    expect(open()).toBe(false);
  });

  it('높은 화면에서는 한 번 누르기가 아무 일도 하지 않고, 전처럼 두 번 눌러야 펴진다', () => {
    window.innerHeight = 800;
    const { hist, open } = line();
    click(hist);
    expect(open()).toBe(false);
    hist.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, detail: 2 }));
    expect(open()).toBe(true);
  });

  it('가로로 눕혔다 세로로 되돌리면 맨 옛 줄이 아니라 마지막 줄을 보인다', () => {
    const { cmd, hist } = line();
    // 낮은 화면은 마지막 한 줄(20px)만 흐름에 남는다 — 굴린 자리도 0이 된다
    const isLow = () => window.innerHeight < 480 && !hist.classList.contains('expanded');
    const client = () => (isLow() ? 20 : 50);
    const full = () => (isLow() ? 20 : 557);
    let top = 0;
    Object.defineProperty(hist, 'clientHeight', { get: client });
    Object.defineProperty(hist, 'scrollHeight', { get: full });
    Object.defineProperty(hist, 'scrollTop', { get: () => (top = Math.min(top, full() - client())), set: (n: number) => (top = Math.max(0, Math.min(n, full() - client()))) });
    window.innerHeight = 844;
    cmd.print('끝 줄');
    expect(hist.scrollTop).toBe(507);
    window.innerHeight = 390;
    cmd.keepEnd();
    expect(hist.scrollTop).toBe(0);
    window.innerHeight = 844;
    cmd.keepEnd();
    expect(hist.scrollTop).toBe(507);
  });

  it('붙인 끝 줄의 글이 번역되어 길어져도 맨 아래를 보인다(781차)', async () => {
    const { cmd, hist } = line();
    // 줄 하나가 글 20자마다 17px. 칸은 50px
    let top = 0;
    const full = () => [...hist.children].reduce((n, e) => n + 17 * Math.ceil(e.textContent!.length / 20), 0);
    Object.defineProperty(hist, 'clientHeight', { get: () => 50 });
    Object.defineProperty(hist, 'scrollHeight', { get: () => Math.max(50, full()) });
    Object.defineProperty(hist, 'scrollTop', { get: () => top, set: (n: number) => (top = Math.max(0, Math.min(n, Math.max(50, full()) - 50))) });
    // 화면 번역처럼 붙은 줄의 글을 나중에 바꾼다
    let text = '짧은 줄';
    const ob = new MutationObserver(() => hist.lastElementChild!.textContent !== text && (hist.lastElementChild!.textContent = text));
    ob.observe(hist, { childList: true });
    const print = async (as: string): Promise<number> => {
      text = as;
      cmd.print('짧은 줄');
      await Promise.resolve();
      await Promise.resolve();
      return top;
    };
    for (let i = 0; i < 3; i++) await print('짧은 줄');
    expect([top, await print('a line that became much longer once translated')]).toEqual([1, 52]);
    ob.disconnect();
  });
});
