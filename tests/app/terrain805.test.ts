// @vitest-environment jsdom
/** 805차: 지반 · 등고선 · 토공량의 판(TERRAIN) — 측량 파일을 넣고, 튀는 점을 빼고, 터파기의 양을 보고, 도면에 넣고, 도면을 고친 뒤 맞춘다. 답은 손셈이다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { lateThings } from '../../src/app/drawnlate';
import { terrain } from '../../src/app/terrain-ui';
import { type LwPolylineEntity, MODEL_SPACE, type TextEntity } from '../../src/core/model';
import { readGroundMark } from '../../src/edit/ground/mark';
import { TextEngine } from '../../src/text/layout';
import { PlanDoc, ctx, planApp } from '../plansheet';

const files: { name: string; blob: Blob }[] = [];
vi.mock('../../src/app/export', () => ({ baseName: (s: string) => s.replace(/\.\w+$/, ''), download: (blob: Blob, name: string) => files.push({ name, blob }) }));
beforeEach(() => localStorage.clear());
afterEach(() => {
  document.body.replaceChildren();
  files.length = 0;
});

function open(d: PlanDoc) {
  const { st, app } = planApp(d);
  const el = document.body.appendChild(document.createElement('div'));
  Object.assign(app, { edits: { flush: async () => {} }, ensureScene: async () => {}, coverEls: [], cmd: { el: document.createElement('div'), print: vi.fn() }, fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
  Object.assign(app.view, { el, requestOverlay: vi.fn(), visibleWorld: () => [0, 0, 100, 100], pixelSize: () => 1, worldToScreen: (x: number, y: number) => ({ x, y: 100 - y }), zoomRect: vi.fn() });
  const answers: object[] = [];
  const print = vi.fn();
  const go = (arg?: string): Promise<void> => terrain(app, { ...ctx(), print, getPoint: async () => answers.shift() ?? { enter: true }, getSelection: async () => answers.shift() ?? [] } as never, arg);
  Object.assign(app, { run: vi.fn((_: string, arg?: string) => go(arg)) });
  const panel = (): HTMLElement => document.querySelector('.tn-panel')!;
  const button = (name: string): HTMLButtonElement => [...panel().querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!;
  return {
    st, app, answers, print, go, panel, button,
    said: (): string[] => [...panel().querySelectorAll('.tn-said p:not([hidden])')].map((p) => p.textContent!.trim()),
    field: (label: string): HTMLInputElement => [...panel().querySelectorAll('label')].find((l) => l.textContent!.startsWith(label))!.querySelector('input,select')!,
    line: (label: string): HTMLButtonElement => [...panel().querySelectorAll('.tn-line')].find((l) => l.textContent!.startsWith(label))!.querySelector('button')!,
    change(i: HTMLInputElement, value: string): void {
      i.value = value;
      i.dispatchEvent(new Event('change', { bubbles: true }));
    },
    cells: (): string[][] => [...panel().querySelectorAll('.tn-box:nth-of-type(3) tbody tr')].map((tr) => [...tr.children].map((c) => c.textContent!)),
    model: () => st.doc.blocks.get(MODEL_SPACE)!.entities,
  };
}

it('측량 파일을 점으로 넣어 등고선과 터파기의 양을 내고, 튀는 점을 빼고, 점을 고치면 옛것을 말하고 맞춘다', async () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 6);
  const floor = d.rect([20, 25, 30, 31]);
  const axis = d.line(0, 28, 60, 28);
  const x = open(d);
  await x.go();
  expect(x.said()).toEqual(['높이가 든 점이 셋보다 적습니다. 측량 파일을 넣거나, 「지반」에서 도면층을 고르십시오.']);
  // 10 m 격자, 높이 10. 한 점은 소수점을 빠뜨렸고 한 줄은 높이가 없다
  const rows = Array.from({ length: 49 }, (_, i) => `${i + 1},${Math.floor(i / 7) * 10},${(i % 7) * 10},${i === 16 ? 1000 : '10.00'}`);
  const input = x.panel().querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { configurable: true, value: [Object.assign(new Blob([]), { name: '측량.csv', arrayBuffer: async () => new TextEncoder().encode(['번호,N,E,Z', ...rows, '50,5,5,'].join('\n')).buffer })] });
  input.dispatchEvent(new Event('change'));
  await vi.waitFor(() => expect(x.said().at(-1)).toBe('측량.csv: 점 49개를 도면에 넣었습니다. 높이나 좌표가 없는 1줄은 뺐습니다.'));
  expect(x.said()[1]).toBe('둘레와 동떨어진 높이 1개: 1000 \u2192 10.00? 모두 빼기');
  x.button('모두 빼기').click();
  expect(x.said().slice(0, 2)).toEqual(['점 48개, 넓이 3600.0 m\u00b2, 높이 10.00 m ~ 10.00 m', '뺀 점 1개 다시 넣기']);
  // 바닥 10 × 6, 깊이 3, 1:0.5: 각뿔대 261 m³
  x.change(x.field('계획면'), 'pit');
  x.answers.push([floor]);
  x.line('바닥').click();
  await vi.waitFor(() => expect(x.line('바닥').textContent).toBe('다시 고르기'));
  expect(x.panel().textContent).toContain('계획고를 넣으십시오.');
  x.change(x.field('계획고(m)'), '7');
  x.change(x.field('깎는 비탈'), '0.5');
  expect(x.cells().slice(0, 3)).toEqual([['깎기(자연 상태)', 'm\u00b3', '261.0'], ['쌓기(다진 상태)', 'm\u00b3', '0.0'], ['남는 흙(자연 상태)', 'm\u00b3', '261.0']]);
  // 깎는 자리의 테두리: 위로 10 + 3, 6 + 3인 네모(806차)
  x.button('깎고 쌓는 테두리 넣기').click();
  await vi.waitFor(() => expect(x.said().at(-1)).toBe('깎고 쌓는 자리을(를) 넣었습니다: 객체 1개.'));
  const rim = x.model().find((e): e is LwPolylineEntity => e.type === 'LWPOLYLINE' && readGroundMark(e)?.kind === 'zone')!;
  const at = (k: number): number[] => Array.from({ length: rim.verts.length / 3 }, (_, i) => +rim.verts[3 * i + k]!.toFixed(6));
  expect([rim.layer, rim.closed, Math.min(...at(0)), Math.max(...at(0)), Math.min(...at(1)), Math.max(...at(1))]).toEqual(['지반-깎기', true, 18.5, 31.5, 23.5, 32.5]);
  x.change(x.field('다짐 C'), '0');
  expect([x.field('다짐 C').value, x.said().at(-1)]).toEqual(['1', '쓸 수 없는 값입니다. 앞의 값으로 두었습니다.']);
  // 중심선을 고르면 평균 단면법이 나란히 나온다: 20 m마다 자르면 바닥의 끝(20)만 걸리고 그 단면은 (6 + 9)/2 × 3 = 22.5 m²
  x.answers.push([axis]);
  x.line('중심선').click();
  await vi.waitFor(() => expect(x.cells()[0]!.length).toBe(5));
  expect(x.cells()[0]!.slice(2, 4)).toEqual(['261.0', '450.0']);
  // 높이 한 점을 올리면 등고선이 생긴다. 넣은 뒤 점을 고치면 옛것이다
  const shot = x.model().find((e) => e.type === 'POINT' && e.position.x === 50 && e.position.y === 50)!;
  const lift = (z: number): void => ((now) => x.st.session.commit({ label: 'E', ops: [{ kind: 'modify', block: MODEL_SPACE, before: now, after: { ...now, position: { x: 50, y: 50, z } } as never }] }))(x.model().find((e) => e.handle === shot.handle)!);
  lift(10.9);
  await x.go();
  x.change(x.field('간격(m)'), '0.5');
  x.button('등고선 넣기').click();
  await vi.waitFor(() => expect(x.said().at(-1)).toMatch(/^등고선을\(를\) 넣었습니다/));
  const ring = (): LwPolylineEntity[] => x.model().filter((e): e is LwPolylineEntity => e.type === 'LWPOLYLINE' && readGroundMark(e)?.kind === 'contour');
  expect(ring().map((e) => [e.elevation, e.layer, e.closed])).toEqual([[10.5, '지반-등고선', true]]);
  x.answers.push({ point: { x: 100, y: 0 } });
  x.button('횡단면도 넣기').click();
  await vi.waitFor(() => expect(x.said().at(-1)).toMatch(/^횡단면도/));
  const titles = (): string[] => x.model().filter((e): e is TextEntity => e.type === 'TEXT' && /^(횡단|깎기)/.test(e.text)).map((e) => e.text);
  expect(titles().slice(0, 4)).toEqual(['횡단면도 0.00', '깎기 0.00 m\u00b2  쌓기 0.00 m\u00b2', '횡단면도 20.00', '깎기 22.50 m\u00b2  쌓기 0.00 m\u00b2']);
  expect(await lateThings(x.app, x.st)).toEqual([]);
  lift(11.4);
  const late = await lateThings(x.app, x.st);
  expect(late.map((l) => l.text)).toEqual(['도면과 다른 등고선', '도면과 다른 횡단면도']);
  await late[0]!.fix!(ctx());
  expect([ring().map((e) => e.elevation), await lateThings(x.app, x.st)]).toEqual([[10.5, 11], []]);
  await x.go();
  x.button('CSV로 저장').click();
  expect(files.map((f) => f.name)).toEqual(['평면_토공량.csv']);
  // 그림은 깎는 데를 칠하고 십자선이 움직일 때마다 부를 수 있다
  const fills: string[] = [];
  const g = new Proxy({ canvas: undefined }, { get: (o, k) => (k === 'fill' ? () => void fills.push((o as { fillStyle?: string }).fillStyle!) : k in o ? o[k as 'canvas'] : () => {}), set: (o, k, v) => Reflect.set(o, k, v) });
  x.app.view.overlay.ground!({ g, W: (a: number, b: number) => ({ x: a, y: -b }), dark: true, area: { x0: 0, y0: -100, x1: 100, y1: 0 } } as never);
  // 깎는 데만 있다. 화면 밖으로 밀면 칠하지 않는다
  expect(fills).toHaveLength(1);
  x.app.view.overlay.ground!({ g, W: (a: number, b: number) => ({ x: a + 900, y: -b }), dark: true, area: { x0: 0, y0: -100, x1: 100, y1: 0 } } as never);
  expect(fills).toHaveLength(1);
  x.panel().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect([x.panel().hidden, x.app.view.overlay.ground]).toEqual([true, null]);
});
