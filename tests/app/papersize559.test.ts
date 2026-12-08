// @vitest-environment jsdom
/**
 * 559차: 같은 배치의 용지 크기 글 — 558차가 페이지 설정 관리자 세부 글과 플롯 「배치 용지(…)」 항목을 용지 크기 글 하나
 * (papers.ts paperSizeText — 소수 둘째까지·끝 0 뺌·늘 mm)로 맞춘 뒤 남은 두 자리:
 * ① 디자인센터 배치 설명(designcenter.ts — 전에는 날 값 그대로·곱셈표 앞뒤 빈칸 없음 「600.25×450.75 mm」)
 * ② 플롯 스탬프의 용지 글(filecmds-stamp.ts — 용지 이름이 없을 때 전에는 소수 넷째 반올림 「333.3333 × 600.125 mm」).
 * 저장 값(PLOTSETTINGS 44·45)은 용지 단위와 상관없이 mm다. 스탬프는 용지 이름이 있으면 이름만 찍는다(크기 글 없음 — 그대로).
 * 화면·명령행·엔진·글꼴은 가짜(558차 papersize558 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { PlotSettings as PageSettings } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import type { Page } from '../../src/app/export';
import { registerDesignCenterCommands } from '../../src/app/designcenter';
import { stampPages } from '../../src/app/filecmds-stamp';
import { registerLayoutCommands } from '../../src/app/layoutcmds';
import { type PlotSettings as PlotOptions, registerPlotCommands } from '../../src/app/plot';
import { makeApp, settle } from '../polish/real-app';

/** 스탬프가 쪽마다 받은 용지 글(plotStampLines의 info.paper) */
const seen = vi.hoisted(() => ({ papers: [] as string[] }));
vi.mock('../../src/edit/filecmds/stamp', async (orig) => {
  const m = await orig<typeof import('../../src/edit/filecmds/stamp')>();
  return {
    ...m,
    plotStampLines: (...a: Parameters<typeof m.plotStampLines>) => {
      seen.papers.push(a[1].paper);
      return m.plotStampLines(...a);
    },
  };
});
vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 디자인센터 미리보기 캔버스 — jsdom에는 getContext가 없어(알림을 찍고 null) 처음부터 null(blockpreview는 null이면 그리지 않음 — location442 꼴) */
const undo: (() => void)[] = [];
beforeAll(() => {
  const proto = HTMLCanvasElement.prototype;
  const had = Object.getOwnPropertyDescriptor(proto, 'getContext');
  Object.defineProperty(proto, 'getContext', { configurable: true, writable: true, value: () => null });
  undo.push(() => (had ? Object.defineProperty(proto, 'getContext', had) : Reflect.deleteProperty(proto, 'getContext')));
});
afterAll(() => {
  for (const f of undo.splice(0)) f();
});

/** 시험이 끝난 뒤 명령·상자·디자인센터를 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});

/** 한 배치의 페이지 설정(용지 이름 없음 — 크기 글이 보이는 꼴)과 네 자리가 함께 보일 용지 크기 글 */
interface Case {
  name: string;
  plot: Partial<PageSettings>;
  want: string;
}
const CASES: Case[] = [
  { name: 'mm 배치(소수 둘째)', plot: { paperName: '', paperWidth: 600.25, paperHeight: 450.75, paperUnits: 1, rotation: 0 }, want: '600.25 × 450.75 mm' },
  { name: '인치 배치(끝없는 소수·둘째 넘는 값)', plot: { paperName: '', paperWidth: 1000 / 3, paperHeight: 600.125, paperUnits: 0, rotation: 0 }, want: '333.33 × 600.13 mm' },
  { name: 'mm 배치(정수)', plot: { paperName: '', paperWidth: 500, paperHeight: 350, paperUnits: 1, rotation: 0 }, want: '500 × 350 mm' },
];

/** 배치 탭의 페이지 설정을 c.plot으로 둔 진짜 App */
function app(c: Case) {
  let layout = '';
  const h = makeApp((doc) => {
    const l = doc.layouts.find((x) => tableKey(x.blockName) !== MODEL_SPACE)!;
    Object.assign(l.plot, c.plot);
    layout = l.name;
  });
  registerLayoutCommands(h.app);
  registerPlotCommands(h.app);
  registerDesignCenterCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.dynOn = false;
  // 배치 탭(setSpace는 가짜 엔진에 장면을 지으려다 멈춘다 — 공간만 바꾼다)
  h.st.space = tableKey('*Paper_Space');
  cleanups.push(() => {
    void h.app.run('ADCCLOSE');
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  });
  return { ...h, layout };
}
type Harness = ReturnType<typeof app>;

const lastDialog = (): HTMLElement | null => [...document.querySelectorAll<HTMLElement>('.dialog')].at(-1) ?? null;

/** before가 아닌 새 상자가 맨 위에 뜨고 ok(그 상자)가 참일 때까지(명령이 조각을 받은 뒤 상자를 연다) */
async function nextDialog(ok: (box: HTMLElement) => boolean, before: HTMLElement | null = null): Promise<HTMLElement> {
  await vi.waitFor(() => {
    const box = lastDialog();
    expect(!!box && box !== before && ok(box)).toBe(true);
  });
  return lastDialog()!;
}
const named = (label: string) => (box: HTMLElement) => box.getAttribute('aria-label') === label;
const button = (box: HTMLElement, label: string) => [...box.querySelectorAll('button')].find((b) => b.textContent === label) as HTMLButtonElement;

/** 디자인센터: 지금 도면 → 「배치」 → 그 배치 줄의 설명 「용지 <크기> · 객체 n개」에서 크기 글 */
async function centerSize(h: Harness): Promise<string> {
  void h.app.run('ADCENTER');
  await vi.waitFor(() => expect(document.querySelector('.dc-tree .n'), '디자인센터(시험 전제)').not.toBeNull());
  if (!document.querySelector('.dc-tree .n.k')) document.querySelector<HTMLElement>('.dc-tree .n:not(.k)')?.click();
  const kind = await vi.waitFor(() => {
    const k = [...document.querySelectorAll<HTMLElement>('.dc-tree .n.k')].find((n) => n.firstElementChild?.textContent === '배치');
    expect(k, '디자인센터 「배치」 종류 줄(시험 전제)').toBeTruthy();
    return k!;
  });
  kind.click();
  const row = await vi.waitFor(() => {
    const r = [...document.querySelectorAll<HTMLElement>('.dc-content .dc-row')].find((x) => x.querySelector('[translate="no"]')?.textContent === h.layout);
    expect(r, `디자인센터 배치 줄 ${h.layout}(시험 전제)`).toBeTruthy();
    return r!;
  });
  const d = row.querySelector('.d')?.textContent ?? '';
  await h.app.run('ADCCLOSE');
  return /^용지 (.*) · 객체 \d+개$/.exec(d)?.[1] ?? `(없음: ${d})`;
}

/** 플롯 스탬프: 그 배치를 플롯할 때(what 'layout') 스탬프가 받은 용지 글 */
async function stampSize(h: Harness): Promise<string> {
  seen.papers.length = 0;
  const s = { what: 'layout', format: 'pdf', paper: 'KEEP', scale: 'fit', margin: 0 } as unknown as PlotOptions;
  const page = { width: 1000, height: 800, layers: [] } as unknown as Page;
  await stampPages(h.app, h.st, s, [page], 1);
  return seen.papers.length === 1 ? seen.papers[0]! : `(쪽 ${seen.papers.length}: ${seen.papers.join(' | ')})`;
}

/** 558차 두 화면: 플롯 「배치 용지(…)」 항목과 페이지 설정 관리자 세부 글 「(크기, 가로)」 */
async function dialogSizes(h: Harness): Promise<{ plot: string; manager: string }> {
  void h.app.run('PLOT');
  const plotBox = await nextDialog(named('플롯'));
  const keep = [...(plotBox.querySelector<HTMLSelectElement>('[aria-label="용지 크기"]')?.options ?? [])].find((o) => o.value === 'KEEP')?.textContent ?? '';
  const plot = /^배치 용지\((.*)\)$/.exec(keep)?.[1] ?? `(없음: ${keep})`;
  button(plotBox, '취소').click();
  await settle();
  void h.app.run('PAGESETUP');
  const manager = await nextDialog(named('페이지 설정 관리자'));
  (manager.querySelector('tbody tr') as HTMLElement).click();
  const detail = [...manager.querySelectorAll<HTMLElement>('.mgr-note')].find((d) => d.style.minHeight)?.textContent ?? '';
  const size = /\((.*), (?:가로|세로)\)/.exec(detail)?.[1] ?? `(없음: ${detail})`;
  (manager.querySelector('footer .btn.primary') as HTMLButtonElement).click();
  await settle();
  return { plot, manager: size };
}

describe('같은 배치의 용지 크기 글 — 디자인센터·플롯 스탬프(559차)', () => {
  it('디자인센터 배치 설명·플롯 스탬프 용지 글이 558차 두 화면(플롯 「배치 용지」·페이지 설정 관리자)과 같은 용지 크기 글', async () => {
    const bad: string[] = [];
    let n = 0;
    for (const c of CASES) {
      const h = app(c);
      const center = await centerSize(h);
      const stamp = await stampSize(h);
      const { plot, manager } = await dialogSizes(h);
      n++;
      const shown: [string, string][] = [
        ['디자인센터 배치 설명', center],
        ['플롯 스탬프', stamp],
        ['플롯 「배치 용지」', plot],
        ['페이지 설정 관리자', manager],
      ];
      for (const [where, got] of shown) if (got !== c.want) bad.push(`${c.name} · ${where}: 「${got}」 ≠ 「${c.want}」`);
    }
    expect(n).toBe(3);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });
});
