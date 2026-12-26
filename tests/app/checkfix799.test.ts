// @vitest-environment jsdom
/** 799차: 여러 도면 점검 창에서 고를 것을 고르고 고치고 저장하기. 셈은 tests/checkfix799.test.ts가 본다 */
import { Blob as NodeBlob } from 'node:buffer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openCheckSet } from '../../src/app/checkset-ui';
import type { DrawingFacts, Spot } from '../../src/edit/check/facts';
import type { FixJob, FixLine, LayerLook } from '../../src/edit/check/looks';
import { NONE } from '../nofacts';

const jobs = vi.hoisted(() => [] as { name: string; job: unknown; locked: boolean }[]);
const saved = vi.hoisted(() => [] as { name: string; blob: Blob }[]);
const spot = (handles: string[]): Spot => ({ space: '*MODEL_SPACE', place: '', handles, boxes: [{ minX: 0, minY: 0, maxX: 1, maxY: 1 }] });
const look = (name: string): LayerLook => ({ name, color: { aci: 7 }, linetype: 'Continuous', lineweight: -3, transparency: 255, plot: true, off: false, frozen: false, locked: false, frozenIn: [], own: false });
const dim = (at: string, written: string, shows: string) => ({ ...spot([at]), at, on: '0', real: '1200', written, fix: { span: [0, 4] as [number, number], shows } });
const BAD: DrawingFacts = { ...NONE, id: '{A}', typed: 3, dims: [dim('D1', '1300', '1200'), dim('D2', '1400', '1200'), { ...dim('D3', '2@700', ''), fix: { hold: 'many' as const } }], zero: [{ ...spot([]), name: '0', n: 2, layer: '0', sum: 'x' }], looks: [look('0'), look('벽체')] };
/** 치수 둘을 고치고 난 도면 */
const GOOD: DrawingFacts = { ...BAD, dims: BAD.dims.slice(2) };

vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), download: (blob: Blob, name: string) => void saved.push({ name, blob }) }));
vi.mock('../../src/app/save', () => ({ saveDefaultBytes: async () => new Uint8Array(1) }));
vi.mock('../../src/edit/check/fix', () => ({ fixChecks: (_doc: unknown, _s: unknown, job: FixJob, _t: unknown, opt: { group: number }) => (jobs.push({ name: `열린 도면 ${typeof opt.group}`, job: job.dims, locked: false }), { lines: job.dims.map((d): FixLine => ({ kind: 'dim', place: '', name: '', before: d, after: '1200', n: 1 })) }) }));
vi.mock('../../src/app/engine', async (orig) => ({
  ...(await orig<object>()),
  EngineClient: class {
    cancel = (): boolean => true;
    async check(name: string, data: ArrayBuffer): Promise<DrawingFacts> {
      return name === '고정.dwg' ? { ...NONE, refused: { why: 'version' }, dims: [dim('D9', '1300', '1200')] } as never : data.byteLength > 1 || jobs.some((j) => j.name.startsWith('열린')) ? GOOD : BAD;
    }
    async batch(name: string, _: ArrayBuffer, edits: { fix: FixJob; locked: boolean }) {
      jobs.push({ name, job: { dims: edits.fix.dims, moves: edits.fix.moves.map((m) => [m.from, m.to.name, m.space]) }, locked: edits.locked });
      return { data: new ArrayBuffer(8), report: { source: { format: 'dwg', version: 'AC1032', binary: false }, wrote: null, changes: [], xrefs: [], read: [], warnings: [], fixed: edits.fix.dims.map((d): FixLine => ({ kind: 'dim', place: '', name: '', before: d, after: '1200', n: 1 })) } };
    }
  },
}));
// jsdom의 Blob에는 arrayBuffer가 없다
beforeEach(() => void vi.stubGlobal('Blob', NodeBlob));
afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
  localStorage.clear();
  jobs.length = saved.length = 0;
});

const box = (): HTMLElement => document.querySelector('.ck')!;
const button = (name: string, within: Element = box()): HTMLButtonElement => [...within.querySelectorAll('button')].find((b) => b.textContent === name)!;
const status = (): string => box().querySelector('[role=status]')!.textContent!;
const put = (names: string[]): void => {
  const input = box().querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { configurable: true, value: names.map((n) => Object.assign(new File(['1'], n), { arrayBuffer: async () => new ArrayBuffer(1) })) });
  input.dispatchEvent(new Event('change'));
};
const flip = (input: HTMLInputElement, on: boolean): void => {
  input.checked = on;
  input.dispatchEvent(new Event('change'));
};
/** 고치기 판의 갈래: 글과 칸 */
const kind = (text: string): { all: HTMLInputElement; n: string; pick: HTMLSelectElement | null } => {
  const li = [...box().querySelectorAll('.ck-fixes li')].find((x) => x.textContent!.includes(text))!;
  return { all: li.querySelector('input')!, n: li.querySelector('.n')!.textContent!, pick: li.querySelector('select') };
};
const shown = (): string[] => [...box().querySelectorAll('.bt-detail > ul > .ck-line')].map((li) => `${li.querySelector<HTMLInputElement>('input')?.checked ? '■' : li.querySelector<HTMLInputElement>('input')?.disabled ? '×' : '□'} ${li.querySelector('.fix')!.textContent}`);
const app = (more = {}) => ({ docs: [], active: null, cmd: { print: vi.fn() }, text: { shx: null }, viewOnly: false, ...more });

it('줄마다 앞뒤를 보고 고르거나 갈래째 고르고, 고친 도면을 저장하거나 버린다. 그대로 두기로 한 것은 접히고 이 브라우저에 남는다', async () => {
  openCheckSet(app() as never);
  put(['평면.dwg', '고정.dwg']);
  await vi.waitFor(() => expect(status()).toContain('도면 2개를 넣었습니다.'));
  button('점검 시작').click();
  await vi.waitFor(() => expect(status()).toBe('도면 2개를 점검했습니다. 찾은 것 5개'));
  const row = (name: string): Element => [...box().querySelectorAll('.bt-row')].find((r) => r.querySelector('.ck-name')!.textContent === name)!;
  button('자세히', row('고정.dwg')).click();
  expect(shown()).toEqual(['× 고칠 수 없음: 새 파일로 낼 수 없는 도면']);
  button('자세히', row('고정.dwg')).click();
  button('자세히', row('평면.dwg')).click();
  expect(shown()).toEqual(['□ → 1200', '□ → 1200', '× 고칠 수 없음: 문자에서 값을 적은 수를 하나로 정할 수 없음', '× 「고치기」에서 옮길 도면층을 고르십시오']);
  expect([button('고른 것 고치기').disabled, kind('치수의 글을').n]).toEqual([true, '0/2']);

  // 하나를 고르면 갈래의 칸은 반만 고른 것이 된다. 줄은 다시 짓지 않는다
  const first = row('평면.dwg').querySelector<HTMLInputElement>('.ck-tick input')!;
  flip(first, true);
  expect([first.isConnected, kind('치수의 글을').n, kind('치수의 글을').all.indeterminate, button('고른 1개 고치기').disabled]).toEqual([true, '1/2', true, false]);
  flip(kind('치수의 글을').all, true);
  // 옮길 도면층을 고르면 고를 수 있게 된다
  const pick = kind('도면층 0의').pick!;
  expect([...pick.options].map((o) => o.value)).toEqual(['', '벽체']);
  pick.value = '벽체';
  pick.dispatchEvent(new Event('change'));
  expect(shown()).toEqual(['■ → 1200', '■ → 1200', '× 고칠 수 없음: 문자에서 값을 적은 수를 하나로 정할 수 없음', '□ → 벽체']);

  // 고칠 수 없는 치수를 그대로 두기로 한다: 접히고, 초점은 다음 줄로 간다
  const keeps = row('평면.dwg').querySelectorAll<HTMLButtonElement>('.ck-keep');
  keeps[2]!.focus();
  keeps[2]!.click();
  await vi.waitFor(() => expect(document.activeElement?.getAttribute('aria-label')).toBe('그대로 두기: 도면층 0에 그린 객체 3'));
  expect([shown().length, row('평면.dwg').querySelector('.ck-folded summary')!.textContent, Object.keys(JSON.parse(localStorage.getItem('opencad.checkset.left')!) as object)]).toEqual([3, '그대로 두기로 한 것 1개', ['{A}']]);

  button('고른 2개 고치기').click();
  await vi.waitFor(() => expect(status()).toBe('모두 2개를 고치고 다시 점검했습니다. 남은 것 2개'));
  expect(jobs).toEqual([{ name: '평면.dwg', job: { dims: ['D1', 'D2'], moves: [] }, locked: false }]);
  expect([row('평면.dwg').querySelector('.bt-state')!.textContent, box().querySelector('.ck-made')!.firstElementChild!.textContent]).toEqual(['고친 것 2개 · 찾은 것 1개 · 도면층 0에 그린 객체 1', '새 파일로 고친 도면 1개']);
  button('고친 도면 ZIP으로 저장').click();
  await vi.waitFor(() => expect(status()).toBe('ZIP 파일을 저장했습니다.'));
  button('고친 것 CSV').click();
  expect([saved.map((s) => s.name), (await saved[1]!.blob.text()).split('\r\n').length]).toEqual([['고친도면.zip', '고친것.csv'], 4]);
  // 접어 둔 것을 다시 보이게 하고, 처음 파일로 돌아간다
  button('다시 보기').click();
  expect([JSON.parse(localStorage.getItem('opencad.checkset.left')!), row('평면.dwg').querySelector('.ck-folded summary')!.textContent]).toEqual([{}, '고친 것 2줄']);
  button('처음 파일로 되돌리기').click();
  expect([shown().length, box().querySelector<HTMLElement>('.ck-made')!.hidden]).toEqual([4, true]);
});

it('열린 도면을 넣으면 바로 점검하고, 그 도면에서 한 묶음으로 고친다. 닫은 도면은 목록에서 빠진다', async () => {
  const st = { name: '열림.dwg', saveName: '열림.dwg', gen: 1, doc: {}, session: {} };
  const a = app({ docs: [st], active: st });
  openCheckSet(a as never);
  button('열린 도면 넣기').click();
  await vi.waitFor(() => expect(status()).toBe('도면 1개를 점검했습니다. 찾은 것 4개'));
  flip(kind('치수의 글을').all, true);
  button('고른 2개 고치기').click();
  await vi.waitFor(() => expect(status()).toBe('모두 2개를 고치고 다시 점검했습니다. 남은 것 2개'));
  expect(jobs).toEqual([{ name: '열린 도면 number', job: ['D1', 'D2'], locked: false }]);
  // 열린 도면에는 저장할 새 파일이 없다
  expect([box().querySelector('.ck-made')!.firstElementChild!.textContent, button('고친 도면 ZIP으로 저장').hidden]).toEqual(['열린 도면에서 고친 것은 명령 취소 한 번으로 되돌립니다.', true]);
  document.body.replaceChildren();
  a.docs.length = 0;
  openCheckSet(a as never);
  expect(box().querySelectorAll('.bt-row')).toHaveLength(0);
});
