// @vitest-environment jsdom
/** 806차: 개정 표시 창(REVISIONSET) — 비교 창의 짝으로 미리 보고, 구름을 빼고 합치고, 도면마다 내용을 적어 새 파일로 내고, 참조가 있으면 함께 읽고, 열린 도면에서 구름을 합친다 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CompareSet } from '../../src/app/compareset';
import { mergeClouds, openReviseSet } from '../../src/app/reviseset-ui';
import { MODEL_SPACE, type LwPolylineEntity } from '../../src/core/model';
import { packLw } from '../../src/core/lwpoly';
import { cloudVertices } from '../../src/edit/geom/markup';
import type { ReviseJob, ReviseReport } from '../../src/edit/revise/job';
import { PlanDoc, ctx, planApp } from '../plansheet';

interface Asked {
  after: string;
  job: ReviseJob;
  dry: boolean;
  refs: string[];
}
const asked = vi.hoisted(() => [] as Asked[]);
const made = vi.hoisted(() => [] as { name: string; blob: Blob }[]);
const facts = (kind: string, own = ''): object => ({ kinds: [kind], details: [], motion: null, n: 1, types: [['TEXT', 1]], own, layer: '0' });
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), download: (blob: Blob, name: string) => made.push({ name, blob }) }));
vi.mock('../../src/app/engine', async (orig) => ({
  ...(await orig<object>()),
  EngineClient: class {
    cancel = (): boolean => true;
    needs = async (): Promise<object> => ({ refs: [] });
    async revise(_: object, after: { name: string; refs?: { files: { name: string }[] } }, job: ReviseJob, _names: object, dry: boolean, _step?: object, see = false): Promise<{ data: ArrayBuffer | null; report: ReviseReport }> {
      asked.push({ after: after.name, job: structuredClone(job), dry, refs: after.refs?.files.map((f) => f.name) ?? [] });
      const one = after.name === '평면.dwg';
      const clouds = one ? [1, 2, 3].map((i) => ({ id: `m#${i}`, place: i < 3 ? '배치 1' : '', n: 1, at: [[20 * i, 0], [20 * i + 10, 0], [20 * i + 10, 10], [20 * i, 10]], rows: [facts(i < 3 ? 'text' : 'del', '방')], ...(job.drop.includes(`m#${i}`) ? { dropped: true } : {}) })) : [];
      const report = { source: { format: 'dwg', version: 'AC1032', binary: false }, wrote: null, warnings: [], same: false, clouds, skipped: one ? { dim: 2, layer: 1 } : {}, unseen: one ? 1 : 0, whole: false, tables: one ? [{ place: '배치 1', form: 'attrib', no: '3', date: '2026.12.26', lost: ['by'] }] : [], behind: false, titles: one ? [{ place: '배치 1', before: '2', after: '3' }] : [], past: { clouds: 0, tags: 0, held: 0 }, units: null, ...(see ? { pictures: ['배치 1', ''].map((place) => ({ place, parts: [{ lines: new Float32Array([0, 0, 100, 0, 100, 0, 100, 50]), to: [1, 0, 0, 1, 0, 0], clip: null }] })) } : {}), ...(one && !after.refs ? { links: { before: [], after: [{ key: '배경', name: '배경', path: '배경.dwg', overlay: false, placed: true }] } } : {}) } as unknown as ReviseReport;
      return { data: dry || !one ? null : new ArrayBuffer(4), report };
    }
  },
}));
// jsdom의 Blob에는 없다
beforeEach(() => {
  localStorage.clear();
  Object.assign(Blob.prototype, { arrayBuffer: async () => new ArrayBuffer(4) });
});
afterEach(() => {
  delete (Blob.prototype as { arrayBuffer?: unknown }).arrayBuffer;
  document.body.replaceChildren();
  asked.length = made.length = 0;
});

const file = (name: string) => ({ name, folder: '', size: 1, arrayBuffer: async () => new ArrayBuffer(1) });
const box = (): HTMLElement => document.querySelector('.rv')!;
const button = (name: string): HTMLButtonElement => [...box().querySelectorAll('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name)!;
const field = (label: string): HTMLInputElement => [...box().querySelectorAll('label')].find((l) => l.textContent!.startsWith(label))!.querySelector('input,select')!;
const type = (i: HTMLInputElement, value: string): void => {
  i.value = value;
  i.dispatchEvent(new Event('change', { bubbles: true }));
};
const states = (): string[] => [...box().querySelectorAll('.bt-row')].map((r) => r.querySelector('.bt-state')!.textContent!);
const idle = (): Promise<void> => vi.waitFor(() => expect(button('새 파일 만들기').hidden).toBe(false));

it('짝마다 미리 보고, 구름을 빼고 합치고, 도면마다의 내용과 고른 크기로 새 파일을 내고 결과를 적는다', async () => {
  const pairs = new CompareSet({} as never);
  pairs.add('before', [file('평면.dwg'), file('입면.dwg'), file('배경.dwg')]);
  pairs.add('after', [file('평면.dwg'), file('입면.dwg'), file('배경.dwg'), file('새것.dwg')]);
  const pick = vi.fn();
  const st = { name: '평면.dwg', layouts: [{ name: '배치 1', blockName: '*Paper_Space' }] };
  const app = { docs: [st], active: st, cmd: { print: vi.fn() }, openFile: vi.fn(async () => st), activate: vi.fn(), setSpace: vi.fn() };
  openReviseSet(app as never, pairs, pick);
  // 앞 도면이 없는 것은 목록에 없다
  expect([...box().querySelectorAll('.bt-row [id^=rv-name]')].map((x) => x.textContent)).toEqual(['배경.dwg', '입면.dwg', '평면.dwg']);
  type(field('내용'), '벽 이동');
  type(field('묶는 거리'), '15');
  type(field('여유'), '-1');
  expect([field('여유').value, box().querySelector('[role=status]')!.textContent]).toEqual(['3', '알맞지 않은 수라 앞의 값으로 두었습니다.']);
  field('도면층만 바뀐 것').click();
  const own = box().querySelector<HTMLInputElement>('[aria-label="평면.dwg의 내용"]')!;
  expect(own.placeholder).toBe('벽 이동');
  type(own, '계단 변경');
  button('미리 보기').click();
  await idle();
  // 부르는 참조를 넣었으면 함께 다시 읽는다
  expect(asked.map((a) => [a.after, a.job.text, a.dry, a.refs])).toEqual([['배경.dwg', '벽 이동', true, []], ['입면.dwg', '벽 이동', true, []], ['평면.dwg', '계단 변경', true, []], ['평면.dwg', '계단 변경', true, ['배경.dwg']]]);
  expect([asked[0]!.job.gather, asked[0]!.job.also, JSON.parse(localStorage.getItem('opencad.reviseset')!).gather]).toEqual([15, ['layer'], 15]);
  expect(states()).toEqual(['두를 것이 없음', '두를 것이 없음', '구름 3 · 개정 3']);
  const row = box().querySelectorAll('.bt-row')[2]!;
  row.querySelector<HTMLButtonElement>('.bt-more[aria-expanded]')!.click();
  expect([...row.querySelectorAll('.bt-detail > p')].map((p) => p.textContent)).toEqual([
    '← 평면.dwg',
    '두르지 않은 것: 값이 그대로인 치수 2, 도면층만 바뀐 것 1',
    '어느 배치에도 보이지 않는 바뀐 곳 1개는 모형에 둘렀습니다.',
    '배치 1: 개정 표에 3번 줄을 넣었습니다(2026.12.26).',
    '배치 1: 개정 표에 칸이 없어 적지 못한 것: 그린 사람',
    '배치 1: 표제란의 개정 2 → 3',
  ]);
  // 놓인 데가 다른 구름과는 합치지 않는다
  expect([...row.querySelectorAll('.rv-cloud')].map((x) => x.querySelectorAll('button').length)).toEqual([1, 0, 0]);
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  // 두를 자리를 그림에서 본다: 배치마다 하나이고, 구름을 누르면 빼거나 도로 두른다. 빼도 그림은 그대로다
  button('그림으로 보기').click();
  await idle();
  const marks = (): string[] => [...row.querySelectorAll('.rv-pic polygon')].map((p) => (p.hasAttribute('data-off') ? '뺌' : '두름'));
  expect([[...row.querySelectorAll('.rv-tools option')].map((o) => o.textContent), marks()]).toEqual([['배치 1', '모형'], ['두름', '두름']]);
  row.querySelector('.rv-pic polygon')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect([marks(), row.querySelector<HTMLInputElement>('.rv-cloud input')!.checked]).toEqual([['뺌', '두름'], false]);
  row.querySelector('.rv-pic polygon')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  button('3번 구름을 그림에서 보기').click();
  expect([row.querySelector<HTMLSelectElement>('.rv-tools select')!.value, marks(), row.querySelector('.rv-pic text')!.textContent]).toEqual(['1', ['두름'], '3']);
  canvas.mockRestore();
  row.querySelectorAll<HTMLInputElement>('.rv-cloud input')[2]!.click();
  expect(states()[2]).toBe('구름 3 · 개정 3 (할 일을 바꿈)');
  expect(button('1번 구름을 아래 것과 합치기')).toBeUndefined();
  button('새 파일 만들기').click();
  await idle();
  expect([asked.at(-1)!.job.drop, asked.at(-1)!.dry, states()[2]]).toEqual([['m#3'], false, '구름 2 · 개정 3 · 완료 열기']);
  expect(box().querySelector('[role=status]')!.textContent).toBe('도면 1개를 새 파일로 냈습니다.');
  // 구름의 크기를 바꾸면 차례가 달라져 뺀 것을 되돌린다
  button('결과 CSV').click();
  const csv = await new Promise((ok) => ((r) => ((r.onload = () => ok(r.result)), r.readAsText(made[0]!.blob)))(new FileReader()));
  expect(csv).toContain('평면.dwg,평면.dwg,구름 2 · 개정 3 · 완료,3,2026.12.26,계단 변경,2,');
  button('평면.dwg 열기').click();
  await vi.waitFor(() => expect(app.setSpace).toHaveBeenCalledWith('*Paper_Space'));
  openReviseSet(app as never, pairs, pick);
  type(field('호의 크기'), '8');
  expect([box().querySelector('[role=status]')!.textContent, button('ZIP으로 저장').disabled]).toEqual(['구름의 크기를 바꿔, 도면 1개에서 빼거나 합친 구름을 처음대로 되돌렸습니다.', true]);
  button('도면 고르기…').click();
  expect(pick).toHaveBeenCalledOnce();
});

it('열린 도면에서 고른 구름들을 하나의 네모 구름으로 합치고, 한 번에 되돌린다', async () => {
  const d = new PlanDoc();
  const cloud = (x: number, y: number): string => d.add({ type: 'LWPOLYLINE', ...packLw(cloudVertices([{ x, y }, { x: x + 3000, y }, { x: x + 3000, y: y + 2000 }, { x, y: y + 2000 }], true, { minArc: 500, maxArc: 500 })), closed: true, plinegen: false, constantWidth: 0, elevation: 0 });
  const [a, b, line] = [cloud(0, 0), cloud(6000, 4000), d.line(0, 0, 10, 0)];
  const { st, app } = planApp(d);
  const [print, setSelection] = [vi.fn(), vi.fn()];
  Object.assign(app, { setSelection });
  const go = (list: string[]): Promise<void> => mergeClouds(app, { ...ctx(), print, getSelection: async () => list } as never);
  await go([a, line]);
  expect(print.mock.calls.at(-1)).toEqual(['구름을 둘 이상 고르십시오.', 'err']);
  await go([b, a, line]);
  const list = st.doc.blocks.get(MODEL_SPACE)!.entities;
  const v = (list.find((e) => e.handle === b) as LwPolylineEntity).verts;
  const [xs, ys] = [0, 1].map((k) => Array.from({ length: v.length / 3 }, (_, i) => Math.round(v[3 * i + k]!))) as [number[], number[]];
  expect([list.map((e) => e.handle), Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]).toEqual([[b, line], 0, 0, 9000, 6000]);
  expect([print.mock.calls.at(-1), setSelection.mock.calls.at(-1)]).toEqual([['구름 2개를 하나로 합쳤습니다.'], [[b], 'replace']]);
  st.session.undo();
  expect(st.doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle)).toEqual([a, b, line]);
});
