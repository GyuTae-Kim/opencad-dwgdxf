// @vitest-environment jsdom
/** 797차: 「모형에 든 도면」 창 — 찾은 까닭과 묻는 것, 고르고 빼기, 용지에 맞춘 축척, PDF · ZIP · 배치로 내기, 내지 못한 도면의 까닭, 멈추기, 도면이 바뀌면 다시 찾기 */
import { Blob as NodeBlob } from 'node:buffer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { EngineError } from '../../src/app/engine';
import * as exporter from '../../src/app/export';
import { openModelSheets } from '../../src/app/modelsheets-ui';
import { MODEL_SPACE } from '../../src/core/model';
import type { ModelSheet, ModelSheets } from '../../src/edit/batch/modelsheets';
import { AS_FOUND } from '../../src/edit/batch/sheetpaper';
import { readZip } from '../../src/edit/transmit/unzip';
import type { SheetFile } from '../../src/worker/protocol';

vi.mock('../../src/app/plotpages', async (orig) => ({ ...(await orig<object>()), sheetPages: async (_: unknown, __: unknown, [s]: ModelSheet[]) => [{ width: s!.paper.w, height: s!.paper.h, background: 0xffffff, lwScale: 1, layers: [] }] }));
HTMLCanvasElement.prototype.getContext = (() => null) as never;

const sheet = (number: string, x: number, more: Partial<ModelSheet> = {}): ModelSheet => ({ corners: [{ x, y: 0 }, { x: x + 84100, y: 0 }, { x: x + 84100, y: 59400 }, { x, y: 59400 }], turn: 0, w: 84100, h: 59400, paper: { key: 'A1', w: 841, h: 594 }, per: 100, denom: 100, why: ['title', 'paper'], sure: true, number, name: number && '평면도', title: null, ...more });
const FOUND: ModelSheets = { sheets: [sheet('A-102', 0), sheet('A-101', 1e5), sheet('', 2e5, { why: ['border'], sure: false })], bare: [{ number: 'A-900', name: '', at: { x: 0, y: 0 } }], unseen: [] };
const report = (more: Partial<SheetFile> = {}): SheetFile => ({ source: { format: 'dwg', version: 'AC1032', binary: false }, wrote: { format: 'dwg', version: 'AC1032' }, warnings: [], skipped: 0, ...more });
const saved: { name: string; blob: Blob }[] = [];
const asked: unknown[][] = [];
/** 답을 붙들어 두면 그때까지 기다린다 */
let hold: Promise<void> | null = null;
const engine = {
  modelSheets: vi.fn(async () => FOUND),
  sheetParts: vi.fn(async (_: number, picked: number[]) => ({ sheets: picked.map((i) => ({ n: 10 + i, over: i === 0 ? 2 : 0, shared: i === 0 ? 1 : 0 })), outside: 3, blind: 1 })),
  sheetCut: async (...a: unknown[]) => {
    asked.push(a);
    await hold;
    // 둘째로 나눈 것은 다시 읽어 보니 다르다
    return a[2] === 1 ? { data: null, report: report({ wrote: null, refused: { why: 'loss' } }) } : { data: new ArrayBuffer(4), report: report({ setup: true }) };
  },
  sheetLayouts: async (...a: unknown[]) => (asked.push(a), { data: new ArrayBuffer(4), report: report({ names: a[2] as string[], dashes: true }) }),
};
const app = () => {
  const st = { docId: 7, name: '모음.dwg', saveName: '모음.dwg', space: MODEL_SPACE, doc: { header: new Map(), blocks: new Map(), layouts: [] }, blockEdit: null, scenes: new Map([[MODEL_SPACE, { bounds: { minX: 0, minY: 0, maxX: 3e5, maxY: 6e4 }, source: { chunks: [] } }]]), layoutFor: () => undefined };
  return { active: st, docs: [st], edits: { flush: async () => {} }, ensureScene: async () => {}, engine, cmd: { print: vi.fn() } };
};
const box = (): HTMLElement => document.querySelector('.ms')!;
const button = (name: string): HTMLButtonElement => [...box().querySelectorAll('button')].find((b) => b.textContent === name)!;
const lines = (): string[] => [...box().querySelectorAll('.ms-list li')].map((l) => `${l.querySelector('input')!.checked ? '☑' : '☐'} ${l.querySelector('b')!.textContent} | ${[...l.querySelectorAll('p')].map((p) => p.textContent).join(' | ')}`);
const status = (): string => box().querySelector('[role=status]')!.textContent!;
const opened = async () => {
  const a = app();
  await openModelSheets(a as never);
  await vi.waitFor(() => expect(lines().join()).toContain('객체'));
  return a;
};
beforeEach(() => {
  asked.length = saved.length = 0;
  // jsdom의 Blob은 바이트를 읽지 못한다
  vi.stubGlobal('Blob', NodeBlob);
  vi.spyOn(exporter, 'download').mockImplementation((blob, name) => void saved.push({ name, blob }));
});
afterEach(() => {
  localStorage.clear();
  hold = null;
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('번호의 차례로 까닭과 함께 보이고, 모르는 것은 꺼 둔 채 묻는다. 그림이나 목록에서 넣고 뺀다', async () => {
  await opened();
  expect(status()).toBe('도면 2장을 찾았습니다. 도면인지 모르는 네모 1개는 꺼 두었습니다. 그림을 보고 고르십시오.');
  expect(lines()).toEqual(['☑ 1. A-101 평면도 | A1 · 1/100 · 표제란이 있음 · 규격 용지와 같은 크기 | 객체 11개', '☑ 2. A-102 평면도 | A1 · 1/100 · 표제란이 있음 · 규격 용지와 같은 크기 | 객체 10개 · 테두리에 걸친 것 2개 · 다른 도면에도 든 것 1개', '☐ 3. 도면 3 | A1 · 1/100 · 재단선과 도곽의 겹 네모 · 표나 상세의 네모일 수도 있음']);
  const notes = (): string[] => [...box().querySelectorAll('.ms-notes p')].map((p) => p.textContent!);
  expect(notes()).toEqual(['표제란은 있으나 테두리를 찾지 못한 도면 1개: A-900', '고른 테두리에 들지 않은 객체 3개는 나눈 파일에 넣지 않습니다.', '파일이 없는 외부 참조 1개는 어디에 그려지는지 몰라, 놓인 점이 테두리 밖이면 모든 파일에 넣습니다.']);
  const frames = [...box().querySelectorAll('polygon')];
  frames[2]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  box().querySelector<HTMLInputElement>('.ms-list input')!.click();
  await vi.waitFor(() => expect(engine.sheetParts.mock.lastCall).toEqual([7, [0, 2]]));
  expect([lines().map((l) => l[0]), frames.map((f) => f.hasAttribute('data-on'))]).toEqual([['☐', '☑', '☑'], [false, true, true]]);
  // A1을 A3에 맞추면 축척이 얼마가 되는지 줄마다 적는다
  const paper = box().querySelector<HTMLSelectElement>('select[aria-label="모든 도면의 용지"]')!;
  paper.value = 'A3';
  paper.dispatchEvent(new Event('change'));
  expect([lines()[1]!.split(' | ')[1]!.slice(0, 24), notes()[0]]).toEqual(['A1 1/100 → A3 1/200 · 표제', '용지에 맞추느라 2장은 테두리의 크기보다 작게 나옵니다. 줄에 적힌 축척을 보십시오.']);
});

it('PDF 한 벌, 도면마다 나눈 ZIP과 목록, 배치를 더한 파일로 낸다. 처음과 다르게 나온 도면은 내지 않고 까닭을 적는다', async () => {
  await opened();
  button('PDF로 저장').focus();
  button('PDF로 저장').click();
  await vi.waitFor(() => expect(status()).toBe('PDF 2쪽을 저장했습니다.'));
  expect([saved[0]!.name, document.activeElement?.textContent]).toEqual(['모음.pdf', 'PDF로 저장']);
  button('나눠서 ZIP으로').click();
  await vi.waitFor(() => expect(status()).toBe('도면 1장을 새 파일로 나누고, 다시 읽어 처음 도면의 그 자리와 같은 것을 확인했습니다. 1장은 내지 못했습니다. 까닭은 목록에 있습니다.'));
  expect([asked, lines()[1]!.split(' | ').at(-1)]).toEqual([[[7, [1, 0], 0, AS_FOUND, 'same'], [7, [1, 0], 1, AS_FOUND, 'same']], '다시 읽어 보니 처음 도면의 그 자리와 달라 내지 않았습니다.']);
  const zip = await readZip(saved[1]!.blob as File);
  expect(zip.map((z) => z.path)).toEqual(['A-101 평면도.dwg', '도면나누기.csv']);
  expect(new TextDecoder().decode(await zip[1]!.bytes()).trim().split(/\r?\n/).slice(1)).toEqual(['A-101 평면도.dwg,A-101,평면도,A1 · 1/100,11,0,0,', ',A-102,평면도,A1 · 1/100,10,2,1,다시 읽어 보니 처음 도면의 그 자리와 달라 내지 않았습니다.']);
  button('배치로 만들기').click();
  await vi.waitFor(() => expect(status()).toMatch(/^배치 2개를 만든 새 파일을 저장했습니다\. .*점선의 간격/));
  expect([asked.at(-1), saved.at(-1)!.name]).toEqual([[7, [1, 0], ['A-101 평면도', 'A-102 평면도'], [AS_FOUND, AS_FOUND], 'same'], '모음_배치.dwg']);
});

it('멈추면 그때까지 나눈 것만 내고, 찾은 뒤에 도면이 바뀌었으면 다시 찾는다', async () => {
  await opened();
  let open = (): void => {};
  hold = new Promise((r) => (open = r));
  button('나눠서 ZIP으로').focus();
  button('나눠서 ZIP으로').click();
  await vi.waitFor(() => expect(asked).toHaveLength(1));
  expect([document.activeElement?.textContent, button('PDF로 저장').disabled]).toEqual(['멈추기', true]);
  button('멈추기').click();
  open();
  await vi.waitFor(() => expect(status()).toMatch(/^멈췄습니다\. 그때까지 낸 파일만 저장했습니다\. 도면 1장을/));
  expect(asked).toHaveLength(1);
  engine.sheetParts.mockRejectedValueOnce(new EngineError('stale', ''));
  engine.modelSheets.mockClear();
  button('모두 고르기').click();
  await vi.waitFor(() => expect(status()).toMatch(/^도면이 바뀌어 다시 찾았습니다\. 도면 2장을/));
  expect(engine.modelSheets).toHaveBeenCalledTimes(1);
});

it('네모로 집으면 같은 틀까지 더할지 묻고, 집은 것과 도면마다 고른 용지와 축척이 이 파일의 것으로 남는다(798차)', async () => {
  const a = app();
  const frame = (x: number) => ({ corners: [{ x, y: 0 }, { x: x + 100, y: 0 }, { x: x + 100, y: 70 }, { x, y: 70 }], turned: false });
  const like = vi.fn(async () => [frame(500)]);
  Object.assign(a.engine, { sheetLike: like });
  const points = [{ keyword: 'T' }, { point: { x: 0, y: 0 } }, { point: { x: 0, y: 100 } }, { point: { x: -70, y: 30 } }];
  const asks: string[] = [];
  const ctx = { print: vi.fn(), getPoint: async (q: string) => (asks.push(q), points.shift()!) };
  const done = openModelSheets(a as never, ctx as never, 'P');
  await vi.waitFor(() => expect(document.querySelector('.dialog')?.textContent).toContain('같은 틀이 놓인 자리를 1곳 더 찾았습니다'));
  [...document.querySelectorAll('.dialog button')].find((b) => b.textContent === '함께 더하기')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await done;
  // 세 귀로 집었다: 누른 차례가 글의 방향이다
  expect([asks.slice(1), like.mock.calls]).toEqual([['바로 볼 때의 왼쪽 아래 귀 지정:', '오른쪽 아래 귀 지정:', '위쪽 귀 지정:'], [[7, { corners: [{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: -70, y: 100 }, { x: -70, y: 0 }], turned: true }]]]);
  await vi.waitFor(() => expect(status()).toMatch(/^집은 것과 같은 틀까지 테두리 2개를 더했습니다\. 도면 2장을/));
  expect((engine.modelSheets.mock.lastCall as unknown[])[2]).toHaveLength(2);
  const pick = (label: string, value: string): void => {
    const s = box().querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`)!;
    s.value = value;
    s.dispatchEvent(new Event('change'));
  };
  pick('A-101 평면도의 축척', '50');
  pick('A-102 평면도의 용지', 'A2');
  pick('모든 도면의 용지', 'A1');
  expect([lines()[0]!.split(' | ')[1]!.slice(0, 21), lines()[0]!.includes('가장자리가 잘립니다'), lines()[1]!.split(' | ')[1]!.slice(0, 21)]).toEqual(['A1 1/100 → A1 1/50 · ', true, 'A1 1/100 → A2 1/142 ·']);
  button('배치로 만들기').click();
  await vi.waitFor(() => expect(asked).toHaveLength(1));
  expect(asked[0]![3]).toEqual([{ paper: 'A1', denom: 50 }, { paper: 'A2', denom: 0 }]);
  // 다른 창에서 같은 파일을 열어도 그대로다
  document.body.replaceChildren();
  engine.modelSheets.mockClear();
  await openModelSheets(app() as never);
  expect([(engine.modelSheets.mock.lastCall as unknown[])[2], box().querySelector<HTMLSelectElement>('select[aria-label="모든 도면의 용지"]')!.value]).toEqual([[expect.objectContaining({ turned: true }), frame(500)], 'A1']);
  await vi.waitFor(() => expect(lines()[1]).toContain('A2'));
});
