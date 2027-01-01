// @vitest-environment jsdom
/** 826차: 빠진 데에 더할 자리의 판(COVERAGE) — 찾고, 그림으로 먼저 보이고, 넣고, 도면이나 값이 달라지면 옛 답을 버린다. 조도 계산의 판에서 같은 밝기의 선을 넣는다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { coverage } from '../../src/app/cover-ui';
import { roomLight } from '../../src/app/light-ui';
import { MODEL_SPACE } from '../../src/core/model';
import { PlanDoc, ctx, planApp } from '../plansheet';

beforeEach(() => localStorage.clear());
afterEach(() => (vi.restoreAllMocks(), document.body.replaceChildren()));

/** 안이 20 × 8 m인 방 하나와, 그것을 연 앱 */
function open(run: typeof coverage) {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 4);
  const mark = d.block('감지기', () => void d.add({ type: 'CIRCLE', center: { x: 0, y: 0, z: 0 }, radius: 100 }));
  const lamp = d.block('LED등', () => void d.rect([-300, -300, 300, 300]));
  d.layer('벽체').rect([-200, -200, 20200, 8200]);
  d.rect([0, 0, 20000, 8000]);
  d.text('사무실', 9000, 4500, { h: 250 });
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  const print = vi.fn();
  Object.assign(app, { edited: new Set(), activated: new Set(), edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print }, setSelection: vi.fn(), text: { } });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const go = (arg?: string): Promise<void> => run(app, { ...ctx(), print } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.rq-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name)!;
  const field = (name: string): HTMLInputElement => [...panel().querySelectorAll<HTMLInputElement>('input,select')].find((x) => (x.getAttribute('aria-label') ?? x.closest('label')?.textContent)!.startsWith(name))!;
  const type = (name: string, value: string): void => ((x) => ((x.value = value), void x.dispatchEvent(new Event('change', { bubbles: true }))))(field(name));
  const box = (id: string): string[] => [...panel().querySelectorAll(`[data-box="${id}"] p`)].map((p) => p.firstChild?.textContent ?? '');
  const status = (): string => panel().querySelector('.rq-said [role=status]')!.textContent!;
  const painted = (of: 'covers'): string[] => {
    const g = new Proxy({} as Record<string, unknown>, { get: (o, k) => (k in o ? o[k as string] : (o[k as string] = vi.fn())), set: (o, k, v) => ((o[k as string] = v), true) });
    (app.view.overlay as unknown as Record<string, (q: unknown) => void>)[of]!({ g, W: (x: number, y: number) => ({ x: x / 10, y: -y / 10 }), dark: false });
    return (g.fillText as ReturnType<typeof vi.fn>).mock?.calls.map((c) => String(c[0])) ?? [];
  };
  const count = (): number => d.doc.blocks.get(MODEL_SPACE)!.entities.length;
  return { d, st, app, mark, lamp, go, panel, button, field, type, box, status, painted, count, print };
}

it('더할 자리를 찾아 번호로 먼저 보이고, 값이 달라지면 버리고, 넣으면 다시 재고, 명령 취소로 되돌아간다', async () => {
  const t = open(coverage);
  t.d.layer('소방');
  t.mark({ insert: { x: 5000, y: 4000, z: 0 } });
  await t.go();
  t.field('감지기 × 1').click();
  await vi.waitFor(() => expect(t.field('감지기만의 거리(m)')).toBeDefined());
  expect([t.button('더할 자리 찾기').disabled, t.box('add').some((x) => x === '찾으려면 넣으십시오: 반경')]).toEqual([true, false]);
  t.type('반경(m)', '6.7');
  // 오른쪽 절반의 귀까지 √41 = 6.40: 가운데에 하나면 된다. 0.6 m 격자의 칸 가운데(15.3, 3.9)에서도 6.26
  const n = t.count();
  t.button('더할 자리 찾기').click();
  await vi.waitFor(() => expect(t.box('add')).toContain('더할 기호 1개를 찾았습니다. 적어도 1개는 있어야 합니다.'));
  expect([t.box('add').includes('처음부터 다시 재어 모두 덮였습니다.'), t.painted('covers'), t.count(), t.box('add').find((x) => x.startsWith('1. '))]).toEqual([true, ['1'], n, expect.stringMatching(/^1\. 사무실 · 벽에서 [34]\.\d\d m · 가까운 기호까지 \d+\.\d\d m$/)]);
  // 값을 바꾸면 찾은 것은 옛것이다
  t.type('놓을 데', 'grid');
  expect([t.button('찾은 자리에 넣기'), t.box('add').find((x) => x.startsWith('찾으려면')), t.button('더할 자리 찾기').disabled]).toEqual([undefined, '찾으려면 넣으십시오: 격자의 칸', true]);
  await t.go('P');
  expect(t.print).toHaveBeenCalledWith('먼저 더할 자리를 찾으십시오.', 'err');
  t.type('격자 칸의 가로(m)', '0.6');
  t.type('격자 칸의 세로(m)', '0.6');
  t.button('더할 자리 찾기').click();
  await vi.waitFor(() => expect(t.button('찾은 자리에 넣기')).toBeDefined());
  t.button('찾은 자리에 넣기').click();
  await vi.waitFor(() => expect(t.status()).toBe('기호 1개를 넣었습니다. 다시 재니 빠진 데가 없습니다.'));
  expect([t.count(), t.button('찾은 자리에 넣기')]).toEqual([n + 1, undefined]);
  t.st.session.undo();
  expect(t.count()).toBe(n);
  // 카메라는 값이 모두 있어야 찾고, 놓을 데를 묻지 않는다(827차)
  t.type('거리를 재는 법', 'see');
  expect([t.button('더할 자리 찾기').disabled, t.field('놓을 데'), t.box('add').find((x) => x.startsWith('찾으려면'))]).toEqual([true, undefined, '찾으려면 넣으십시오: 그림에서 보는 쪽, 가로로 보는 각, 바로 밑의 못 보는 거리']);
});

it('카메라: 벽이나 구석에서 보는 쪽까지 골라 번호와 화살표로 보이고, 문을 먼저 보게 하면 다 보이는 수를 말하고, 넣으면 그 쪽을 본다(827차)', async () => {
  const t = open(coverage);
  t.d.layer('소방');
  // 겹쳐 보이는 데 없이 오른쪽 벽의 가운데를 보는 것 하나. 그림은 오른쪽이 앞이다
  t.mark({ insert: { x: 10000, y: 4000, z: 0 } });
  await t.go();
  t.field('감지기 × 1').click();
  await vi.waitFor(() => expect(t.field('감지기만의 거리(m)')).toBeDefined());
  t.type('거리를 재는 법', 'see');
  for (const [name, v] of [['가장 먼 거리(m)', '30'], ['그림에서 보는 쪽', '0'], ['가로로 보는 각', '100'], ['바로 밑의 못 보는 거리', '0']]) t.type(name!, v!);
  expect([t.button('더할 자리 찾기').disabled, t.box('add').some((x) => x.startsWith('찾으려면'))]).toEqual([false, false]);
  const n = t.count();
  t.button('더할 자리 찾기').click();
  // 자리와 쪽을 함께 찾는 셈이라 느린 기계에서는 1초(waitFor의 기본값)를 넘긴다
  await vi.waitFor(() => expect(t.button('찾은 자리에 넣기')).toBeDefined(), { timeout: 10_000 });
  const found = t.box('add').filter((x) => /^\d+\. 사무실 \u00b7 보는 쪽 \d+\u00b0/.test(x)).length;
  expect([found > 0, t.painted('covers'), t.box('add').includes('처음부터 다시 재어 모두 덮였습니다.'), t.count()]).toEqual([true, Array.from({ length: found }, (_, i) => String(i + 1)), true, n]);
  t.button('찾은 자리에 넣기').click();
  await vi.waitFor(() => expect(t.status()).toBe(`기호 ${found}개를 넣었습니다. 다시 재니 빠진 데가 없습니다.`), { timeout: 10_000 });
  expect(t.count()).toBe(n + found);
});

it('조도 계산의 판: 밝기를 넣으면 같은 밝기의 선을 긋고, 등을 옮기면 옛것이라고 말하고, 맞추고 지운다', async () => {
  const t = open(roomLight);
  t.d.layer('전등');
  const own = t.lamp({ insert: { x: 5000, y: 4000, z: 0 } });
  await t.go();
  for (const [name, v] of [['작업면의 높이', '0'], ['바닥에서 등까지의 높이', '2'], ['보수율', '1'], ['광속(lm)', String(Math.PI * 1000)], ['넣은 광속은', 'out']]) t.type(name!, v!);
  expect(t.button('같은 밝기의 선 넣기').disabled).toBe(true);
  t.type('같은 밝기의 선(lx)', '0');
  expect([t.status(), t.field('같은 밝기의 선(lx)').value]).toEqual(['0.1에서 100000 사이의 수를 20개까지 넣으십시오. 앞의 값으로 두었습니다.', '']);
  t.type('같은 밝기의 선(lx)', '100; 50 50');
  expect(t.field('같은 밝기의 선(lx)').value).toBe('50 100');
  const n = t.count();
  t.button('같은 밝기의 선 넣기').click();
  await vi.waitFor(() => expect(t.status()).toMatch(/^같은 밝기의 선 2개를 넣었습니다\./));
  expect([t.count() - n, t.button('넣은 것 맞추기').hidden]).toEqual([4, true]);
  const e = t.d.doc.entityIndex.get(own)!;
  t.st.session.commit({ label: 'MOVE', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, insert: { x: 9000, y: 4000, z: 0 } } as never }] });
  (t.app.view.overlay as unknown as { lights: (q: unknown) => void }).lights({ g: new Proxy({}, { get: () => () => {}, set: () => true }), W: (x: number, y: number) => ({ x, y }), dark: true });
  await vi.waitFor(() => expect(t.button('넣은 것 맞추기').hidden).toBe(false));
  t.button('넣은 것 맞추기').click();
  await vi.waitFor(() => expect(t.status()).toBe('넣은 것을 지금에 맞췄습니다.'));
  t.button('넣은 선 지우기').click();
  await vi.waitFor(() => expect(t.status()).toBe('넣은 선을 지웠습니다.'));
  expect(t.count()).toBe(n);
});
