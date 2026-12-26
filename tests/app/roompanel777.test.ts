// @vitest-environment jsdom
/**
 * 777차: 방 면적표의 목록 판 — 키보드로 줄에 닿고 고치고 지우기, 줄을 누르면 그 방이 가리지 않은 자리에 보이기, 도면을 바꿀 때, 보기 모드
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { freeRect } from '../../src/app/freerect';
import { settle } from '../polish/real-app';
import { HOUSE, type Home, drawHouse, listOf, open, panel, press, start } from './roomplan';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

let h: Home;
beforeEach(async () => {
  h = await open(drawHouse);
  await start(h);
  for (const r of [HOUSE.거실, HOUSE.침실, HOUSE.홀]) await press(h, r.at);
});
afterEach(() => document.body.replaceChildren());

const key = (k: string, more: object = {}): boolean => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...more }));
const at = (): string => document.activeElement!.getAttribute('aria-label') ?? document.activeElement!.textContent ?? '';
const input = (i: number): HTMLInputElement => panel().querySelectorAll<HTMLInputElement>('.rm-row > input')[i]!;
const number = (i: number): HTMLButtonElement => panel().querySelectorAll<HTMLButtonElement>('.no')[i]!;
const names = (): string[] => listOf(h).rooms.map((r) => r.name);
const buttons = (): string[] => [...panel().querySelectorAll('.rm-acts button')].map((b) => b.textContent!);

describe('키보드', () => {
  it('위아래 화살표는 같은 칸의 이웃 줄로, Enter는 이름을 고치고 다음 줄로, Esc는 고치던 이름을 되돌린다', () => {
    number(0).focus();
    const seen = [at()];
    for (const k of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp']) {
      key(k);
      seen.push(at());
    }
    expect(seen).toEqual(['1번 방 보기', '2번 방 보기', '3번 방 보기', '3번 방 보기', '2번 방 보기']);
    input(0).focus();
    input(0).value = '안방';
    key('Enter');
    expect([names(), at()]).toEqual([['안방', '침실 1', '홀'], '2번 방의 이름']);
    input(1).value = '잘못';
    key('Escape');
    expect([names()[1], input(1).value, h.app.busyCommand, panel().hidden]).toEqual(['침실 1', '침실 1', 'ROOMAREAS', false]);
    // 한글을 짜는 동안의 Enter는 이름을 끝내지 않는다
    input(1).value = '치';
    key('Enter', { isComposing: true });
    expect([names()[1], at()]).toEqual(['침실 1', '2번 방의 이름']);
  });
  it('번호에서 Delete는 그 줄을 지우고 초점은 다음 줄에 남는다', () => {
    number(1).focus();
    key('Delete');
    expect([names(), at(), panel().querySelector('.rm-sum b')!.textContent]).toEqual([['거실', '홀'], '2번 방 보기', '118.00 m²']);
    key('Backspace');
    expect([names(), at()]).toEqual([['거실'], '1번 방 보기']);
    // 이름을 고치는 동안의 지우기 키는 글자의 것이다
    input(0).focus();
    key('Backspace');
    expect(names()).toEqual(['거실']);
    number(0).focus();
    key('Delete');
    expect([names(), panel().contains(document.activeElement)]).toEqual([[], true]);
  });
  it('Esc는 도는 명령을 끝내고, 한 번 더 누르면 판을 닫는다. 목록은 남는다', async () => {
    number(0).focus();
    key('Escape');
    await settle();
    await vi.waitFor(() => expect(buttons()[0]).toBe('방 더하기'));
    expect([h.app.busyCommand, panel().hidden]).toEqual([null, false]);
    number(0).focus();
    key('Escape');
    expect([panel().hidden, h.view.overlay.rooms]).toEqual([true, null]);
    await start(h);
    expect([panel().hidden, names(), buttons()]).toEqual([false, ['거실', '침실 1', '홀'], ['표 넣기', '글자 넣기', 'CSV 저장', '마감 물량', '산출 근거', '모두 지우기']]);
  });
});

describe('목록과 화면', () => {
  it('줄을 누르면 그 방이 보인다. 이미 잘 보이면 화면은 그대로다', async () => {
    const before = h.view.visibleWorld();
    number(2).click();
    await settle();
    expect([h.view.visibleWorld(), listOf(h).sel, number(2).getAttribute('aria-current')]).toEqual([before, listOf(h).rooms[2]!.id, 'true']);
    // 멀리 보고 있으면 방으로 간다. 판이 화면의 오른쪽 300픽셀을 덮고 있다
    (h.view as unknown as { zoomRect: (...v: number[]) => void }).zoomRect(-400_000, -300_000, 400_000, 300_000);
    h.view.el.getBoundingClientRect = () => ({ left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600, x: 0, y: 0 }) as DOMRect;
    panel().getClientRects = () => [{}] as unknown as DOMRectList;
    panel().getBoundingClientRect = () => ({ left: 500, top: 0, right: 800, bottom: 600, width: 300, height: 600, x: 500, y: 0 }) as DOMRect;
    number(0).click();
    await settle();
    // 거실의 네 구석이 화면에서 판의 왼쪽에 있고, 남은 폭의 70 %를 채운다
    const [a, b] = [h.view.worldToScreen(0, 4000), h.view.worldToScreen(6000, 0)];
    expect([a.x >= 0, a.y >= 0, b.x <= 500, b.y <= 600, Math.round(b.x - a.x)]).toEqual([true, true, true, true, 350]);
  });
  it('가리지 않는 네모는 덮은 상자의 네 쪽 가운데 넓은 쪽이다', () => {
    const area = { x0: 0, y0: 0, x1: 1000, y1: 600 };
    const right = { x0: 700, y0: 0, x1: 1000, y1: 400 };
    const low = { x0: 0, y0: 550, x1: 700, y1: 600 };
    expect([freeRect(area, []), freeRect(area, [low, right]), freeRect(area, [area])]).toEqual([area, { x0: 0, y0: 0, x1: 700, y1: 550 }, area]);
  });
  it('접으면 합계만 남고, 모두 지우면 비고, 빈 채로 명령을 끝내면 닫힌다', async () => {
    const fold = panel().querySelector<HTMLButtonElement>('.fold')!;
    fold.click();
    const hidden = () => ['.rm-list', '.rm-acts', '.rm-sum'].map((s) => panel().querySelector<HTMLElement>(s)!.hidden);
    expect([hidden(), fold.getAttribute('aria-expanded')]).toEqual([[true, true, false], 'false']);
    fold.click();
    expect(hidden()).toEqual([false, false, false]);
    [...panel().querySelectorAll<HTMLButtonElement>('.rm-acts button')].at(-1)!.click();
    expect([names(), panel().hidden, h.view.overlay.rooms]).toEqual([[], false, null]);
    h.app.cancel();
    await settle();
    await vi.waitFor(() => expect(panel().hidden).toBe(true));
  });
  it('모두 지운 목록은 고친 이름과 넣은 글자까지 되살리고, 다시 방을 더하면 되살리지 않는다', async () => {
    const act = (label: string) => [...panel().querySelectorAll<HTMLButtonElement>('.rm-acts button')].find((b) => b.textContent === label)!.click();
    input(0).value = '안방';
    input(0).dispatchEvent(new Event('change'));
    h.app.submitInput('L');
    await settle();
    const before = [names(), listOf(h).notes.size];
    act('모두 지우기');
    const got: unknown[] = [[names(), listOf(h).notes.size], buttons().at(-1)];
    act('지운 목록 되살리기');
    await settle();
    got.push([names(), listOf(h).notes.size], buttons().at(-1), h.st.session.depth);
    act('모두 지우기');
    await press(h, HOUSE.주방.at);
    got.push(names(), buttons().at(-1), listOf(h).cleared);
    expect(before).toEqual([['안방', '침실 1', '홀'], 3]);
    expect(got).toEqual([[[], 0], '지운 목록 되살리기', before, '모두 지우기', 1, ['주방'], '모두 지우기', null]);
  });
  it('방을 이어 누르는 동안과 접은 동안을 모양 규칙이 알게 한다(휴대폰에서는 그동안 판의 크기를 그대로 둔다)', async () => {
    const on = () => ['rm-adding', 'rm-whole'].map((c) => panel().classList.contains(c));
    const got = [on()];
    const fold = panel().querySelector<HTMLButtonElement>('.fold')!;
    fold.click();
    got.push(on());
    fold.click();
    h.app.cancel();
    await vi.waitFor(() => expect(on()).toEqual([false, true]));
    expect(got).toEqual([[true, true], [true, false]]);
  });
  it('명령의 되돌리기는 마지막 줄을 뺀다. 빈 목록으로는 표를 넣지 못한다', async () => {
    for (let i = 0; i < 3; i++) {
      h.app.submitInput('U');
      await settle();
    }
    const from = h.out().length;
    for (const k of ['U', 'T', 'C']) {
      h.app.submitInput(k);
      await settle();
    }
    const none = '목록에 방이 없습니다. 먼저 방 안을 누르십시오.';
    expect([names(), h.out().slice(from).filter((s) => s === none).length, h.st.session.depth, h.files.length]).toEqual([[], 3, 0, 0]);
  });
  it('보기 모드에서는 도면을 고치는 단추와 옵션이 없다', async () => {
    h.app.cancel();
    await settle();
    Object.defineProperty(h.app, 'viewOnly', { value: true, configurable: true });
    await start(h);
    const seen = [buttons()];
    h.app.submitInput('T');
    h.app.submitInput('L');
    await settle();
    expect([seen, h.st.session.depth, h.app.busyCommand]).toEqual([[['CSV 저장', '마감 물량', '산출 근거', '모두 지우기']], 0, 'ROOMAREAS']);
    // CSV는 저장할 수 있다
    h.app.submitInput('C');
    await settle();
    expect(h.files.map((f) => f.name)).toEqual(['t_방면적표.csv']);
  });
});
