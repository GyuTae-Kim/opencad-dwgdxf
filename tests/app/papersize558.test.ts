// @vitest-environment jsdom
/**
 * 558차: 같은 배치의 용지 크기 글 — 페이지 설정 관리자의 세부 글(전에는 소수 둘째 고정, 용지 단위가 인치면 mm 값에 「in」)과
 * 플롯 대화 상자 「용지 크기」의 「배치 용지(…)」 항목(전에는 소수 첫째 고정, 늘 mm)이 같은 용지를 다른 글로 보이던 것
 * (464차 숫자 표시 일관성 감사가 남긴 ① — numfmt464 표 「pagesetup-ui.ts: 다음 차수(① plot.ts와 자릿수)」).
 * 저장 값(PLOTSETTINGS 44·45)은 용지 단위와 상관없이 mm다(scene.ts paperInfo가 인치 배치에서 25.4로 나눔).
 * 축척 글도 두 대화 상자(플롯·페이지 설정 수정)에서 같은지 함께 센다 — 둘 다 pageFormOf·pageFields(가드). 저장된 축척
 * 「n:d」(소수 여섯째)는 배치와 모형 탭에서 함께 보인다(758차 — 전에는 배치면 늘 1:1).
 * 화면·명령행·엔진·글꼴은 가짜(557차 viewsize557 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlotSettings as PageSettings } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { registerLayoutCommands } from '../../src/app/layoutcmds';
import { registerPlotCommands } from '../../src/app/plot';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 시험이 끝난 뒤 명령·상자를 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});

/** 한 탭의 페이지 설정 — 저장 값(용지 크기)은 mm, 용지 단위만 다르다 */
interface Case {
  name: string;
  model: boolean;
  plot: Partial<PageSettings>;
  /** 두 화면이 함께 보일 용지 크기 글(소수 둘째까지·끝 0 뺌·mm — 앱의 사용자 크기 용지 이름 papers.ts와 같은 꼴). 모형은 「배치 용지」 항목이 없어 null */
  want: string | null;
  /** 두 상자의 축척 칸이 보일 값 */
  scale: string;
}
/** 표준 축척이 아닌 1:3.33333333 */
const SCALE = { flags: 0, scaleNumerator: 1, scaleDenominator: 3.33333333 };
const CASES: Case[] = [
  { name: 'mm 배치(사용자 크기)', model: false, plot: { paperName: '', paperWidth: 600.25, paperHeight: 450.75, paperUnits: 1, rotation: 0, ...SCALE }, want: '600.25 × 450.75 mm', scale: '1:3.333333' },
  { name: '인치 배치(사용자 크기)', model: false, plot: { paperName: '', paperWidth: 400.05, paperHeight: 300.04, paperUnits: 0, rotation: 0, ...SCALE }, want: '400.05 × 300.04 mm', scale: '1:3.333333' },
  { name: '모형(A3)', model: true, plot: { paperName: '', paperWidth: 420, paperHeight: 297, paperUnits: 1, rotation: 0, ...SCALE }, want: null, scale: '1:3.333333' },
];

/** 그 탭의 페이지 설정을 c.plot으로 둔 진짜 App */
function app(c: Case) {
  const h = makeApp((doc) => {
    const l = doc.layouts.find((x) => (tableKey(x.blockName) === MODEL_SPACE) === c.model)!;
    Object.assign(l.plot, c.plot);
  });
  registerLayoutCommands(h.app);
  registerPlotCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.dynOn = false;
  // 배치 탭(setSpace는 가짜 엔진에 장면을 지으려다 멈춘다 — 공간만 바꾼다)
  if (!c.model) h.st.space = tableKey('*Paper_Space');
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  });
  return h;
}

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

/** 축척 칸의 값과 보이는 글 */
function scaleText(box: HTMLElement): string {
  const sel = box.querySelector<HTMLSelectElement>('[aria-label="축척"]');
  return sel ? `${sel.value} | ${sel.selectedOptions[0]?.textContent ?? ''}` : '(축척 칸 없음)';
}

interface Shown {
  plotSize: string;
  plotScale: string;
  managerSize: string;
  setupScale: string;
}

/** PLOT(「배치 용지」 항목·축척 → 취소)과 PAGESETUP(그 탭 줄 세부 글 → 수정 상자 축척 → 취소 → 관리자 닫기)을 연다 */
async function shown(c: Case): Promise<Shown> {
  const h = app(c);
  // 플롯 대화 상자: 「용지 크기」의 「배치 용지(…)」 항목
  void h.app.run('PLOT');
  const plot = await nextDialog(named('플롯'));
  const keep = [...(plot.querySelector<HTMLSelectElement>('[aria-label="용지 크기"]')?.options ?? [])].find((o) => o.value === 'KEEP')?.textContent ?? '';
  const plotSize = /^배치 용지\((.*)\)$/.exec(keep)?.[1] ?? `(없음: ${keep})`;
  const plotScale = scaleText(plot);
  button(plot, '취소').click();
  await settle();
  // 페이지 설정 관리자: 그 탭 줄을 고르면 「장치: … · 용지: 크기 (크기, 가로) · …」
  void h.app.run('PAGESETUP');
  const manager = await nextDialog(named('페이지 설정 관리자'));
  (manager.querySelector('tbody tr') as HTMLElement).click();
  const detail = [...manager.querySelectorAll<HTMLElement>('.mgr-note')].find((d) => d.style.minHeight)?.textContent ?? '';
  const managerSize = /\((.*), (?:가로|세로)\)/.exec(detail)?.[1] ?? `(없음: ${detail})`;
  // 수정(M)...: 같은 탭의 페이지 설정 상자 — 축척 칸
  button(manager, '수정(M)...').click();
  const setup = await nextDialog((b) => !!b.querySelector('[aria-label="축척"]'), manager);
  const setupScale = scaleText(setup);
  // 취소하면 관리자로 돌아온다 — 닫아서 명령을 끝낸다(파일이 끝난 뒤 상자가 다시 뜨지 않게)
  button(setup, '취소').click();
  const again = await nextDialog(named('페이지 설정 관리자'), setup);
  (again.querySelector('footer .btn.primary') as HTMLButtonElement).click();
  await settle();
  return { plotSize, plotScale, managerSize, setupScale };
}

describe('같은 배치의 용지 크기·축척 글(558차)', () => {
  it('플롯 「배치 용지」 항목과 페이지 설정 관리자 세부 글이 같은 용지 크기 글(소수 둘째·저장 값 mm) — mm·인치 배치, 축척은 두 대화 상자가 같은 글', async () => {
    const bad: string[] = [];
    let n = 0;
    for (const c of CASES) {
      const s = await shown(c);
      n++;
      if (c.want !== null) {
        if (s.plotSize !== c.want) bad.push(`${c.name} · 플롯 「배치 용지」: 「${s.plotSize}」 ≠ 「${c.want}」`);
        if (s.managerSize !== c.want) bad.push(`${c.name} · 페이지 설정 관리자 세부 글: 「${s.managerSize}」 ≠ 「${c.want}」`);
      }
      if (!s.plotScale.startsWith(`${c.scale} |`)) bad.push(`${c.name} · 플롯 축척 칸: 「${s.plotScale}」(바람 ${c.scale})`);
      if (s.plotScale !== s.setupScale) bad.push(`${c.name} · 축척: 플롯 「${s.plotScale}」 ≠ 페이지 설정 「${s.setupScale}」`);
    }
    expect(n).toBe(3);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });
});
