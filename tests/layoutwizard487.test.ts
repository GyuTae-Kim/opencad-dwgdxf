/**
 * 487차: 배치 마법사(LAYOUTWIZARD) 상자 머리의 단계 이름과 마침 쪽 요약(플롯 장치·뷰포트 줄)이 영어·독일어 화면에 한국어로 남던 것
 * (486차 「다른 앱 후보」 꼴 — 「틀 글 + 끼운 상태 낱말」을 앱 전체에서 다시 셈: 조건 상태 조각 13줄 가운데 이 상자만 어김).
 * - 까닭: 머리는 「배치 작성 - {단계}」, 요약은 「플롯 장치: {장치}」·「뷰포트: {종류}, 축척 {축척}{, 위치는 배치에서 지정}」 한 글이다. 상자 글 마디의
 *   번역층(i18n.ts value — uiCopy 아님)은 틀 열쇠를 찾아도 자리 값({0})을 옮기지 않아 「Create Layout - 프린터」(여덟 단계 가운데 「시작」만 통째 열쇠)·
 *   「Plot device: 없음」·「viewport: 단일, scale 맞춤, 위치는 배치에서 지정」이 됐다. data-i18n-ui-copy 길은 「: 」로 나눠 옮겨 「플롯 장치」·
 *   「용지 … 가로」를 오히려 못 옮기므로 쓰지 않았다.
 * - 고침(479차 길 — 사전 바꿈 0): 끼우는 낱말(단계 이름·장치 이름·뷰포트 종류·「맞춤」·위치 조각)을 uiText로 화면 언어 낱말로 끼운다 — 나머지는 번역층이
 *   틀로 옮긴다. 단계 이름은 옆 단계 목록과 같은 사전 낱말. 한국어 화면은 글자 하나 바뀌지 않는다.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { App, Command, CommandContext } from '../src/app/app';
import { registerFileLayoutCommands } from '../src/app/filecmds-layout';
import { installFileGuard } from '../src/app/fileguard';
import { installLocalization } from '../src/app/i18n';
import { createNewDocument } from '../src/core/newdoc';
const { JSDOM } = createRequire(import.meta.url)('jsdom');

const HANGUL = /[가-힣]/;
/** filecmds-layout.ts STEPS(옆 단계 목록·머리 단계 이름) */
const STEPS = ['시작', '프린터', '용지 크기', '방향', '제목 블록', '뷰포트 정의', '위치 선택', '마침'];
const load = (l: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${l}.json`, import.meta.url), 'utf8'));
const dict: Record<string, Record<string, string>> = { en: load('en'), de: load('de') };

let dispose: (() => void) | undefined;
let win: { close(): void } | undefined;
/** 한 화면 거두기(번역층·전역·창) — 시험 끝과 한 시험 안의 둘째 화면 앞 */
const reset = (): void => {
  dispose?.();
  dispose = undefined;
  vi.unstubAllGlobals();
  win?.close();
  win = undefined;
};
afterEach(() => {
  reset();
  // 전역 되돌림을 afterEach 안에도 그대로 둔다(isolation462 나) — reset이 이미 되돌려 할 일은 없다)
  vi.unstubAllGlobals();
});

interface Choice {
  printer: string;
  vp: string;
  scale: string;
  pick: boolean;
}
/** 고른 값 둘: A 장치 없음·배열·맞춤·위치 선택, B SVG·표준 엔지니어링·1:50 */
const A: Choice = { printer: 'none_device', vp: 'array', scale: 'fit', pick: true };
const B: Choice = { printer: 'SVG', vp: 'std', scale: '1:50', pick: false };

/**
 * 그 언어 화면(번역층 + 도면 글 지킴 — rawerror467 꼴)에서 마법사를 마침 쪽까지 넘기며 머리 글을 모으고, 마침 쪽 요약 줄을 읽은 뒤 취소한다
 * (마침을 누르면 배치를 만들러 가므로 누르지 않는다)
 */
async function walk(l: string, c: Choice): Promise<{ heads: string[]; summary: string[] }> {
  const dom = new JSDOM('<!doctype html><html><head><title>OpenCAD</title></head><body><div id="app"><header class="titlebar"></header></div></body></html>', {
    url: `https://gyutae-kim.github.io/opencad-dwgdxf/${l === 'ko' ? '' : `${l}/`}`,
  });
  const w = dom.window as unknown as Record<string, unknown> & { getComputedStyle(el: Element): CSSStyleDeclaration; close(): void; Event: typeof Event };
  for (const name of ['window', 'document', 'Node', 'Element', 'HTMLElement', 'HTMLAnchorElement', 'MutationObserver', 'location', 'history', 'localStorage', 'CustomEvent']) vi.stubGlobal(name, w[name]);
  vi.stubGlobal('getComputedStyle', (el: Element) => w.getComputedStyle(el));
  win = w;
  installFileGuard({ docs: [{ doc: createNewDocument('metric') }] });
  dispose = await installLocalization(document.getElementById('app')!);
  const cmds = new Map<string, Command>();
  registerFileLayoutCommands({ active: { units: { measurement: 1 }, doc: { layouts: [] }, blockEdit: null } } as unknown as App, (cmd) => void cmds.set(cmd.name, cmd));
  void cmds.get('LAYOUTWIZARD')!.run({ print() {} } as unknown as CommandContext);
  const back = document.querySelector<HTMLElement>('.dialog-back')!;
  const head = (): string => back.querySelector('.dialog-title')?.textContent ?? '';
  const change = (el: HTMLInputElement | HTMLSelectElement): boolean => el.dispatchEvent(new w.Event('change'));
  // 번역층(관찰자 — 한 번에 그 쪽 글 마디를 모두 옮김)이 돈 뒤: 한국어 화면이 아니면 머리의 틀 앞 조각이 옮겨질 때까지(고치기 전·뒤 같은 조건 —
  // 관찰자는 누른 바로 뒤 마이크로태스크라 첫 다시 보기에 서므로 간격은 짧게: 기본 50 ms × 단계 여덟 × 화면 넷이면 파일 시간이 2초를 넘었다)
  const ready = (i: number) => vi.waitFor(() => expect(l === 'ko' || !head().startsWith('배치 작성'), `${l} 단계 ${i}`).toBe(true), { timeout: 3000, interval: 5 });
  const heads: string[] = [];
  for (let i = 0; i < STEPS.length; i++) {
    if (i) back.querySelectorAll<HTMLButtonElement>('footer .btn')[1]!.click();
    await ready(i);
    heads.push(head());
    if (i === 1) {
      const r = back.querySelector<HTMLInputElement>(`input[name="wz-printer"][value="${c.printer}"]`)!;
      r.checked = true;
      change(r);
    }
    if (i === 5) {
      const r = back.querySelector<HTMLInputElement>(`input[name="wz-vp"][value="${c.vp}"]`)!;
      r.checked = true;
      change(r);
      const s = back.querySelector<HTMLSelectElement>('select')!;
      s.value = c.scale;
      change(s);
    }
    if (i === 6 && c.pick) {
      const k = back.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
      k.checked = true;
      change(k);
    }
  }
  const summary = [...back.querySelectorAll('ul li')].map((li) => li.textContent ?? '');
  back.querySelectorAll<HTMLButtonElement>('footer .btn')[2]!.click();
  return { heads, summary };
}

const fill = (t: string, v: string): string => t.replace('{0}', v);
/** 뷰포트 줄(마침 쪽 요약 다섯째) — 언어·고른 값마다 */
const VP: Record<string, Record<'A' | 'B', string>> = {
  en: { A: 'viewport: Array 2×2, scale Fit, the location is specified in the layout', B: 'viewport: Standard Engineering (2×2), scale 1:50' },
  de: { A: 'Ansichtsfenster: Array 2×2, Maßstab Anpassen, Position wird im Layout angegeben', B: 'Ansichtsfenster: Standard Engineering (2×2), Maßstab 1:50' },
};

describe('배치 마법사 머리·마침 쪽 요약의 끼운 낱말(487차)', () => {
  for (const l of ['en', 'de'] as const)
    it(`${l}: 머리 여덟 단계·마침 쪽 요약에 한글 0 — 단계 이름은 옆 단계 목록과 같은 사전 낱말, 장치·뷰포트 낱말도 화면 언어로`, async () => {
      const d = dict[l]!;
      for (const [name, c] of [['A', A], ['B', B]] as const) {
        const { heads, summary } = await walk(l, c);
        expect(heads, `${l} ${name} 머리`).toEqual(STEPS.map((s) => fill(d['배치 작성 - {0}']!, d[s]!)));
        expect(summary.length, `${l} ${name} 요약 줄 수`).toBe(5);
        expect(summary.filter((s) => HANGUL.test(s)), `${l} ${name} 요약`).toEqual([]);
        expect(summary[1], `${l} ${name} 플롯 장치`).toBe(fill(d['플롯 장치: {0}']!, d[c.printer === 'SVG' ? 'SVG (이 프로그램의 벡터 출력)' : '없음']!));
        expect(summary[4], `${l} ${name} 뷰포트`).toBe(VP[l]![name]);
        reset();
      }
    });

  it('한국어 화면: 머리·요약 글자 그대로', async () => {
    const { heads, summary } = await walk('ko', A);
    expect(heads).toEqual(STEPS.map((s) => `배치 작성 - ${s}`));
    expect(summary[1]).toBe('플롯 장치: 없음');
    expect(summary[4]).toBe('뷰포트: 배열 2×2, 축척 맞춤, 위치는 배치에서 지정');
    reset();
    const { summary: b } = await walk('ko', B);
    expect(b[1]).toBe('플롯 장치: SVG (이 프로그램의 벡터 출력)');
    expect(b[4]).toBe('뷰포트: 표준 엔지니어링(2×2), 축척 1:50');
  });
});
