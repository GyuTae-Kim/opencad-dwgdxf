// @vitest-environment jsdom
/**
 * 치수 스타일 대화 상자의 각도 정밀도(DIMADEC) −1(499차 — ROADMAP 288차 (2)).
 * Autodesk 도움말 DIMADEC(시스템 변수): 값은 −1~8, −1이면 각도 치수가 DIMDEC(1차 단위 정밀도)의 소수 자릿수를 쓴다.
 * 그리기(edit/dim/format.ts — adec < 0이면 DIMDEC)·조회(LIST 각도)·재정의 범위(edit/annot/override.ts [−1, 8])는 −1을 이미 받는데,
 * 대화 상자의 정수 칸은 친 음수를 0으로 잘라 각도 정밀도 칸에 −1을 치면 0(소수 0자리)을 써서 각도 치수 글이 바뀌었다.
 * 이제 그 칸은 −1까지 받고(그 아래는 −1), 음수를 받는 칸이라 소수 자판을 두지 않는다(288차 꼴). 다른 정수 칸은 0 아래를 0으로 그대로(403차).
 * 진짜 App, 화면·명령행·엔진·글꼴은 가짜(inputmode288 꼴).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerDimStyleCommands } from '../../src/app/dimstyle';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

// jsdom에는 캔버스 그리기가 없다(미리보기는 그리지 않고 넘어간다)
HTMLCanvasElement.prototype.getContext = (() => null) as never;

afterEach(async () => {
  document.body.replaceChildren();
  await settle();
});

const TITLE = '치수 스타일 수정: ';

/** DIMSTYLE → 수정... → 1차 단위 탭. 앱·수정 상자·고친 스타일 이름 */
async function openPrimary() {
  const h = makeApp();
  registerDimStyleCommands(h.app);
  void h.app.run('DIMSTYLE');
  await settle();
  ([...document.querySelectorAll<HTMLButtonElement>('.dialog button')].find((b) => b.textContent === '수정...') as HTMLButtonElement).click();
  await settle();
  const dlg = [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => d.getAttribute('aria-label')?.startsWith(TITLE))!;
  ([...dlg.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((b) => b.textContent === '1차 단위') as HTMLButtonElement).click();
  return { h, dlg, name: dlg.getAttribute('aria-label')!.slice(TITLE.length) };
}
const field = (dlg: HTMLElement, label: string) => dlg.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
/** 칸에 치고 떠남(change) — 쓰는 값이 칸에 다시 보인다 */
const typeInto = (el: HTMLInputElement, text: string) => {
  el.value = text;
  el.dispatchEvent(new Event('change'));
  return el.value;
};

describe('치수 스타일 각도 정밀도(DIMADEC) −1 = DIMDEC 따름(499차)', () => {
  it('각도 정밀도 칸에 −1을 치면 −1을 쓰고(전에는 0), 확인하면 스타일 변수 DIMADEC가 −1', async () => {
    const { h, dlg, name } = await openPrimary();
    const a = field(dlg, '각도 정밀도');
    expect([typeInto(a, '-1'), a.getAttribute('aria-invalid')]).toEqual(['-1', null]);
    ([...dlg.querySelectorAll<HTMLButtonElement>('footer button')].find((b) => b.textContent === '확인') as HTMLButtonElement).click();
    await settle();
    const style = [...h.doc.dimStyles.values()].find((s) => s.name === name);
    expect(style?.vars.DIMADEC).toBe(-1);
  });

  it('−1 아래(−2)는 −1, 2.7은 3(반올림 그대로) — 음수를 받는 칸이라 소수 자판을 두지 않는다(288차 꼴)', async () => {
    const { dlg } = await openPrimary();
    const a = field(dlg, '각도 정밀도');
    expect([typeInto(a, '-2'), typeInto(a, '2.7'), a.getAttribute('inputmode')]).toEqual(['-1', '3', null]);
  });

  it('다른 정수 칸은 그대로: 정밀도(소수 자릿수) −1은 0(403차), 소수 자판도 그대로', async () => {
    const { dlg } = await openPrimary();
    const d = field(dlg, '정밀도(소수 자릿수)');
    expect([typeInto(d, '-1'), d.getAttribute('inputmode')]).toEqual(['0', 'decimal']);
  });
});
