/** 804차: 배관 · 배선 수량(RUNQTY)의 셈 — 이어진 선을 길로 읽어 굵기마다의 길이와 이음쇠를 내기, 굵기의 글, 같은 기호 찾기, 구역 · 수직 · 할증 · 앞의 값과의 차. 답은 손셈이다 */
import { beforeEach, describe, expect, it } from 'vitest';
import { RunQty, itemOf } from '../src/app/runqty';
import type { Ink } from '../src/edit/plandim/axes';
import { findAlike, type Shape } from '../src/edit/runs/alike';
import { guessSystems, readRuns, type RunOpt } from '../src/edit/runs/net';
import { readSize } from '../src/edit/runs/sizes';
import { readTable } from '../src/edit/table/read';
import { TextEngine } from '../src/text/layout';
import { PlanDoc, ctx, planApp } from './plansheet';

beforeEach(() => {
  const kept = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear(), key: () => null, length: 0 } });
});
const say = (s: string): string => s;

type P = [number, number];
/** mm로 적은 그림. 「관」이 셀 계통이다 */
class Pic {
  private readonly s: object[] = [];
  private readonly b: object[] = [];
  private readonly l: object[] = [];
  private n = 0;
  constructor(private readonly mm = 1, private readonly o: P = [0, 0]) {}
  private at = ([x, y]: P) => ({ x: x / this.mm + this.o[0], y: y / this.mm + this.o[1] });
  on(layer: string, ...pts: P[]): this {
    pts.slice(1).forEach((q, i) => this.s.push({ a: this.at(pts[i]!), b: this.at(q), layer, names: [], dashed: layer === '중심', on: [`H${++this.n}`] }));
    return this;
  }
  line = (...pts: P[]): this => this.on('관', ...pts);
  arc(x: number, y: number, r: number, a0: number, a1: number, layer = '관'): this {
    const pts = Array.from({ length: 33 }, (_, i) => ((a) => this.at([x + r * Math.cos(a), y + r * Math.sin(a)]))(((a0 + ((a1 - a0) * i) / 32) * Math.PI) / 180));
    this.b.push({ c: this.at([x, y]), r: r / this.mm, a: pts[0], b: pts.at(-1), pts, full: Math.abs(a1 - a0) >= 360, layer, names: [], on: [`H${++this.n}`] });
    return this;
  }
  text(t: string, x: number, y: number, deg = 0): this {
    const [c, s, w, h] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180), t.length * 80, 100];
    const p = (u: number, v: number) => this.at([x + u * c - v * s, y + u * s + v * c]);
    this.l.push({ text: t, c: p(w / 2, h / 2), h: h / this.mm, corners: [p(0, 0), p(w, 0), p(w, h), p(0, h)] });
    return this;
  }
  get ink(): Ink {
    return { strokes: this.s, bends: this.b, labels: this.l, fills: [], mm: this.mm } as unknown as Ink;
  }
  /** 굵기마다의 길이(짐작한 것은 물음표)와 이음쇠 */
  told(opt: Partial<RunOpt> = {}): [string, string] {
    const r = readRuns(this.ink, (x) => (x.layer === '관' ? '관' : null), { gap: 600, fold: 'auto', ...opt });
    const tally = (l: [string, number][]): string => {
      const m = new Map<string, number>();
      for (const [k, v] of l) m.set(k, (m.get(k) ?? 0) + v);
      return [...m].sort().map(([k, v]) => `${k}=${Math.round(v)}`).join(' ');
    };
    return [tally(r.edges.map((e) => [`${[e.size?.name, e.size?.key ?? '-'].filter(Boolean).join(' ')}${e.how === 'guess' ? '?' : ''}`, e.len])), tally(r.fits.map((f) => [`${f.kind}${f.n || ''} ${f.sizes.join('/')}${f.sure ? '' : '?'}`, 1]))];
  }
}
const G = (): Pic => new Pic();

describe('선을 길로 읽기', () => {
  it('겹친 것과 두 줄로 그린 관은 한 번, 뛰어넘는 반원은 곧게, 끊긴 자리는 까닭이 있을 때만 잇는다', () => {
    const cases: [string, Pic, string, string][] = [
      ['겹쳐 그림', G().line([0, 0], [5000, 0]).line([5000, 0], [0, 0]).line([3000, 1], [8000, 1]).text('25A', 1000, 50), '25A=8000', ''],
      ['두 줄 관의 귀', G().line([0, 0], [5000, 0], [5000, 4000]).line([0, 114], [4886, 114], [4886, 4000]).text('100A', 1000, 200), '100A=8886', 'elbow90 100A=1'],
      ['나란한 두 관', G().line([0, 0], [5000, 0]).line([0, 300], [5000, 300]).text('25A', 1000, 50).text('20A', 1000, 350), '20A=5000 25A=5000', ''],
      ['가운데 선이 있는 관', G().line([0, 0], [5000, 0]).line([0, 150], [5000, 150]).on('중심', [-200, 75], [5200, 75]), '-=5000', ''],
      ['두 줄 관 둘이 관의 폭만큼 떨어져 나란함', G().line([0, 0], [5000, 0]).line([0, 114], [5000, 114]).line([0, 228], [5000, 228]).line([0, 342], [5000, 342]).text('100A', 1000, 20).text('100A', 1000, 370), '100A=10000', ''],
      ['두 줄 관의 갈래와 이음매', G().line([0, 0], [6000, 0]).line([0, 216], [2946, 216]).line([3060, 216], [6000, 216]).line([2946, 216], [2946, 2000]).line([3060, 216], [3060, 2000]).line([1000, 0], [1000, 216]).text('200A', 500, 260).text('100A', 2900, 800, 90), '100A=1892 200A=3003 200A?=2997', 'tee 200A/200A/100A?=1'],
      ['폭이 줄어드는 덕트', G().line([0, 0], [4000, 0]).line([0, 600], [4000, 600]).line([4000, 0], [4300, 100]).line([4000, 600], [4300, 500]).line([4300, 100], [8000, 100]).line([4300, 500], [8000, 500]).text('600x300', 1000, 250).text('400x300', 6000, 250), '400X300=4000 600X300=4000', 'reducer 600X300/400X300=1'],
      ['반원', G().line([0, 0], [2000, 0]).arc(2100, 0, 100, 180, 0).line([2200, 0], [5000, 0]).on('벽', [2100, -900], [2100, 900]).text('25A', 100, 50), '25A=5000', ''],
      ['가로지르는 데서 끊음', G().line([0, 0], [1900, 0]).line([2100, 0], [5000, 0]).on('벽', [2000, -900], [2000, 900]).text('25A', 100, 50), '25A=5000', ''],
      ['밸브와 글 자리', G().line([0, 0], [1900, 0]).arc(2000, 0, 100, 0, 360, '밸브').line([2100, 0], [4000, 0]).line([4500, 0], [6000, 0]).text('25A', 4100, -50), '25A=6000', ''],
      ['까닭 없는 틈', G().line([0, 0], [2000, 0]).line([2400, 0], [5000, 0]).text('25A', 100, 50), '-=2600 25A=2000', ''],
    ];
    expect(cases.flatMap(([name, pic, len, fit]) => ((g) => (g[0] === len && g[1] === fit ? [] : [[name, ...g]]))(pic.told()))).toEqual([]);
    const pair = G().line([0, 0], [5000, 0]).line([0, 300], [5000, 300]).text('25A', 1000, 50);
    expect([pair.told({ fold: 'all' })[0], cases[1]![1].told({ fold: 'no' })[0]]).toEqual(['25A=5000', '-=9000 100A=8772']);
    // 떨어진 끝과 어느 것인지 모르는 글은 말한다
    const loose = readRuns(cases.at(-1)![1].ink, () => '관', { gap: 600, fold: 'auto' });
    const stray = readRuns(G().line([0, 0], [5000, 0]).line([5400, 200], [9000, 200]).text('25A', 5100, 60).ink, () => '관', { gap: 600, fold: 'auto' });
    expect([loose.loose.map((p) => p.x), stray.stray.map((x) => x.text)]).toEqual([[2000, 2400], ['25A']]);
  });

  it('굵기는 갈래가 나올 때까지 따라가고 그 너머는 짐작이다. 이어지지 않은 교차와 1° 꺾임과 몇 mm 어긋난 끝을 가린다', () => {
    const far = new Pic(1000, [300000, 500000]).line([0, 0], [5000, 0], [5000, 2000]).text('25A', 1000, 50);
    const cases: [string, Pic, string, string][] = [
      ['갈래 너머', G().line([0, 0], [6000, 0]).line([3000, 0], [3000, 2000]).text('50A', 500, 50).text('25A', 2950, 500, 90), '25A=2000 50A=3000 50A?=3000', 'tee 50A/50A/25A?=1'],
      ['굵기가 바뀌는 데', G().line([0, 0], [3000, 0]).line([3000, 0], [5000, 0]).text('50A', 500, 50).text('40A', 4000, 50), '40A=2000 50A=3000', 'reducer 50A/40A=1'],
      ['한 선에 둘', G().line([0, 0], [4000, 0]).text('50A', 900, 50).text('40A', 2900, 50), '40A?=1980 50A?=2020', 'reducer 50A/40A?=1'],
      ['이어지지 않은 교차', G().line([0, 0], [4000, 0]).line([2000, -1000], [2000, 1000]).text('25A', 100, 50).text('20A', 1950, 400, 90), '20A=2000 25A=4000', ''],
      ['1° 꺾임', G().line([0, 0], [3000, 0], [6000, 52]).text('25A', 100, 50), '25A=6000', ''],
      ['어긋난 귀와 티', G().line([0, 0], [3000, 0]).line([3003, 2], [3003, 2000]).line([1500, 3], [1500, 1000]).text('25A', 100, 50), '25A=1500 25A?=4495', 'elbow90 25A?=1 tee 25A/25A/25A?=1'],
      ['모깎기한 귀', G().line([0, 0], [2900, 0]).arc(2900, 100, 100, -90, 0).line([3000, 100], [3000, 2000]).text('25A', 100, 50), '25A=4957', 'elbow90 25A=1'],
      ['m로 그린 먼 도면', far, '25A=7000', 'elbow90 25A=1'],
      ['이름이 붙은 세로 글', G().line([0, 0], [0, 5000]).line([1000, 0], [1000, 5000]).text('급수 25A', -60, 500, 90).text('급탕 20A', 940, 500, 90), '급수 25A=5000 급탕 20A=5000', ''],
      ['세로 관 옆의 가로 글', G().line([0, 0], [0, 3000]).text('25A', 60, 1500), '25A=3000', ''],
    ];
    expect(cases.flatMap(([name, pic, len, fit]) => ((g) => (g[0] === len && g[1] === fit ? [] : [[name, ...g]]))(pic.told()))).toEqual([]);
    expect([...guessSystems(G().line([0, 0], [5000, 0]).on('벽', [0, 400], [5000, 400]).text('25A', 1000, 50).text('거실', 1000, 420).ink)]).toEqual(['관']);
  });

  it('관 · 덕트 · 전선의 굵기를 한 꼴로 읽고, 심의 수는 가닥이 아니며, 차단기의 용량과 도면 번호는 굵기가 아니다', () => {
    const read = (t: string): string | null => ((s) => s && `${s.name}|${s.key}|${s.wires}`)(readSize(t));
    expect(['25 a', 'CWS-25A', '%%c100', 'DN 65', '600×300', 'W600xH300', '1-1/2"', '16C', 'HFIX 2.5㎟ x 3 (16C)', '4C 2.5SQ', 'F-CV 2.5sq-3C', '3x2.5SQ', '급수 25A (보온 25T)'].map(read)).toEqual(['|25A|1', 'CWS|25A|1', '|Ø100|1', '|Ø65|1', '|600X300|1', '|600X300|1', '|1-1/2"|1', '|16C|1', '|HFIX 2.5SQX3(16C)|3', '|4C 2.5SQ|1', '|F-CV 2.5SQ-3C|1', '|3X2.5SQ|3', '급수|25A|1']);
    expect(['MCCB 3P 100A', 'FL+2500', '25AX', 'A-101', '거실', '1500', '2026-12-26'].map(read)).toEqual(Array(7).fill(null));
  });
});

it('돌리고 뒤집고 키운 기호는 같은 것이고, 글이 다르거나 꼬리가 없는 것은 아니다. 같은 자리의 둘은 하나다', () => {
  const mark = (on: string, x: number, y: number, k = 1, a = 0, flip = 1, text = 'S', tail = true): Shape[] => {
    const q = (u: number, v: number) => ({ x: x + k * (u * Math.cos(a) - v * flip * Math.sin(a)), y: y + k * (u * Math.sin(a) + v * flip * Math.cos(a)) });
    return [{ on, k: 'c', c: { x, y }, r: 150 * k }, { on, k: 't', c: { x: x + 5 * k, y: y + 9 * k }, text, h: 100 * k }, ...(tail ? [{ on, k: 'l' as const, p: q(150, 0), q: q(300, 0) }, { on, k: 'l' as const, p: q(300, 100), q: q(300, 0) }] : [])];
  };
  const all = [mark('가', 0, 0), mark('나', 2000, 0, 2, 1), mark('다', 4000, 0, 0.5, 4, -1), mark('다2', 4000, 0, 0.5, 4, -1), mark('라', 6000, 0, 1, 1, 1, 'T'), mark('마', 8000, 0, 1, 0, 1, 'S', false)].flat();
  expect([findAlike(all, new Set(['가'])).map((x) => x.on.join()), findAlike(all, new Set(['없음']))]).toEqual([['가', '나', '다'], []]);
});

describe('도면에서 세기', () => {
  function site() {
    const d = new PlanDoc();
    d.layer('배선');
    d.line(0, 0, 10000, 0);
    d.line(4000, 0, 4000, 3000);
    d.layer('글');
    d.text('HIV 2.5SQ x 3', 500, 60, { h: 120, layer: '글' });
    d.layer('벽').line(0, -2000, 10000, -2000);
    d.layer('기호');
    const riser = d.block('입상', () => void d.add({ type: 'CIRCLE', center: { x: 0, y: 0, z: 0 }, radius: 80 }));
    d.at = { x: 4000, y: 3000, s: 1, turn: 0 };
    riser();
    const at = (x: number, y = 5000): string[] => [d.add({ type: 'CIRCLE', center: { x, y, z: 0 }, radius: 150 }), d.add({ type: 'LINE', start: { x: x + 150, y, z: 0 }, end: { x: x + 400, y, z: 0 } })];
    const first = at(0);
    at(3000);
    // 범례: 배선과 기호의 보기
    d.at = { x: 0, y: 0, s: 1, turn: 0 };
    d.rect([12000, 0, 15000, 3000]);
    d.text('범례', 13000, 2700, { h: 200 });
    d.layer('배선').line(12200, 2000, 13800, 2000);
    d.layer('기호');
    at(12500, 1000);
    const { st, app } = planApp(d);
    Object.assign(app, { fontLib: { require: async () => {}, cjkFace: { glyph: () => null } }, text: new TextEngine(null) });
    return { d, st, app, first };
  }
  const list = (q: RunQty): string[] => q.rows.map((r) => [r.zone, r.sys, itemOf(r, say), r.size, +r.sum.toFixed(3), ...(r.guess ? [`짐작 ${+r.guess.toFixed(3)}`] : [])].filter((x) => x !== '').join(' '));

  it('글이 붙은 도면층을 골라 계통마다 길이와 가닥과 이음쇠를 내고, 범례는 뺀다. 수직 · 구역 · 할증 · 같은 기호를 더한다', () => {
    const { st, app, first } = site();
    const q = new RunQty(app, st);
    expect([q.load(), q.layers.filter((l) => l.on).map((l) => l.key), q.legends > 0]).toEqual([true, ['배선'], true]);
    const base = ['배선 관 · 선로 HIV 2.5SQX3 13 짐작 9', '배선 전선 HIV 2.5SQX3 39 짐작 27', '배선 티 HIV 2.5SQX3 1 짐작 1', '입상 1'];
    expect(list(q)).toEqual(base);
    q.set({ rise: { 입상: 3 }, waste: 10, drawn: [{ name: '감지기', from: first }], fits: false });
    expect(list(q)).toEqual(['배선 관 · 선로 HIV 2.5SQX3 13 짐작 9', '배선 수직 HIV 2.5SQX3 3 짐작 3', '배선 전선 HIV 2.5SQX3 48 짐작 36', '감지기 2', '입상 1']);
    expect(q.sheet(say).slice(0, 3)).toEqual([['계통', '항목', '규격', '단위', '수량', '굵기를 짐작한 것', '할증 뒤 (10%)'], ['배선', '관 · 선로', 'HIV 2.5SQX3', 'm', '13.00', '9.00', '14.30'], ['배선', '수직', 'HIV 2.5SQX3', 'm', '3.00', '3.00', '3.30']]);
    // 구역의 금에 걸친 선은 안에 든 만큼만. 간직한 고르기는 다시 열어도 그대로다
    q.set({ zones: [{ name: '왼', rect: [-100, -100, 6000, 9000] }, { name: '오른', rect: [6000, -100, 11000, 9000] }], rise: {}, drawn: [] });
    const again = new RunQty(app, st);
    again.load();
    expect([list(again), again.cfg.waste]).toEqual([['왼 배선 관 · 선로 HIV 2.5SQX3 9 짐작 5', '왼 배선 전선 HIV 2.5SQX3 27 짐작 15', '왼 입상 1', '오른 배선 관 · 선로 HIV 2.5SQX3 4 짐작 4', '오른 배선 전선 HIV 2.5SQX3 12 짐작 12'], 10]);
  });

  it('도면을 고치면 앞의 값과의 차가 나오고, 넣은 표는 누를 때 맞춘다. 다른 단위의 도면은 고른 단위로 센다', async () => {
    const { d, st, app } = site();
    const q = new RunQty(app, st);
    q.load();
    q.keep();
    expect(await q.insertTable({ ...ctx(), getPoint: async () => ({ point: { x: 0, y: 20000 } }) } as never)).toBe(true);
    expect([q.late, await q.tableLate()]).toEqual([false, false]);
    const wire = d.doc.blocks.get('*MODEL_SPACE')!.entities.find((e) => e.type === 'LINE' && e.layer === '배선')!;
    st.session.commit({ label: 'E', ops: [{ kind: 'modify', block: '*MODEL_SPACE', before: wire, after: { ...wire, end: { x: 12000, y: 0, z: 0 } } as never }] });
    expect(q.late).toBe(true);
    q.load();
    expect([q.rows.map((r) => +q.change(r).toFixed(3)), await q.tableLate(), q.lost()]).toEqual([[2, 6, 0, 0], true, []]);
    expect(await q.refit(ctx())).toBe(true);
    const table = d.doc.blocks.get('*MODEL_SPACE')!.entities.find((e) => e.type === 'ACAD_TABLE')!;
    const { data } = readTable(table as never, d.doc)!;
    expect([data.cells.slice(2 * data.cols, 3 * data.cols).map((c) => c.text), await q.tableLate()]).toEqual([['배선', '관 · 선로', 'HIV 2.5SQX3', 'm', '15.00', '11.00', '+2.00'], false]);
    d.doc.header.set('$INSUNITS', 0);
    q.set({ mm: 10 });
    expect([q.mm, q.rows[0]!.sum]).toEqual([10, 150]);
  });
});
