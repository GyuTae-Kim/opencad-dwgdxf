/** 818차: 물량 내역서(BILLQTY)의 셈 — 품목마다 모으기, 할증과 단가, 끝수, 단가표 읽기, 두 번 더하지 않기, 엑셀의 식. 답은 손셈이다 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BillQty, oldOf, rowsOf } from '../src/app/bill';
import { FrameQty } from '../src/app/frame';
import { type BillOpts, type Price, type Take, billOf, changesOf, priceFor } from '../src/edit/bill/calc';
import { FIRST_CFG, cfgOf, readTableMark, tableMark } from '../src/edit/bill/mark';
import { moneyOf, readPrices } from '../src/edit/bill/prices';
import { readXlsx, writeXlsx } from '../src/edit/util/xlsx';
import { prefSet } from '../src/app/prefstore';
import { xdataSize } from '../src/core/xdsize';
import de from '../site/locales/de.json';
import en from '../site/locales/en.json';
import ja from '../site/locales/ja.json';
import zh from '../site/locales/zh-CN.json';
import { PlanDoc, planApp } from './plansheet';

// 단가표는 도면마다가 아니라 브라우저에 하나다
beforeEach(() => void prefSet('opencad.bill.prices.v1', null));

const take = (name: string, spec: string, unit: Take['unit'], qty: number | null, more: Partial<Take> = {}): Take => ({ doc: 0, src: 'frame', row: name, label: name, trade: 'rc', name, spec, unit, qty, ...more });
const price = (name: string, spec: string, unit: string, one: string | null, p: Price['p'] = [null, null, null], waste: string | null = null): Price => ({ name, spec, unit, p, one, waste });
const lines = (takes: Take[], prices: Price[], o: Partial<BillOpts> = {}, docs = 1) => billOf(takes, docs, prices, { ...FIRST_CFG, ...o });
const show = (b: ReturnType<typeof lines>): unknown[] => b.groups.flatMap((g) => g.items.map((x) => [x.name, x.spec, x.unit, x.sum, x.qty, x.all ?? x.lack]));

describe('셈', () => {
  it('같은 품목은 더하고, 할증한 수량을 끝맺은 뒤 단가를 곱한다. 소수의 끝자리로 1원이 달라지지 않는다', () => {
    const b = lines([take('콘크리트', '', 'm³', 0.1), take('콘크리트', '', 'm³', 0.2), take('철근', 'HD13', 'kg', 1234.56), take('거푸집', '', 'm²', 1.005)], [price('콘크리트', '', 'm3', '85000'), price('철근', 'HD13', 'TON', '1000000', undefined, '3'), price('거푸집', '', '', '100')], { step: '1' });
    // 1234.56 kg = 1.23456 t, 3%를 더해 1.2715968 → 1.272 t. 1.005 × 100 = 100.5 → 101
    expect(show(b)).toEqual([['콘크리트', '', 'm³', '0.300', '0.300', '25500'], ['철근', 'HD13', 't', '1.23456', '1.272', '1272000'], ['거푸집', '', 'm²', '1.005', '1.005', '101']]);
    expect([b.all, b.open]).toEqual(['1297601', 0]);
  });
  it('끝맺는 법과 끝수를 따르고, 나눈 단가는 저마다 끝맺어 더한다', () => {
    const p = [price('거푸집', '', 'm²', null, ['333.3', '333.3', null])];
    const all = (o: Partial<BillOpts>) => lines([take('거푸집', '', 'm²', 1.5)], p, o).groups[0]!.items.map((x) => [...x.cost, x.all])[0];
    // 나누지 않으면 666.6 × 1.5 = 999.9
    expect([all({ split: true }), all({ split: true, tail: 'down' }), all({ split: true, step: '10', tail: 'up' }), all({ split: true, step: '0.01' }), all({})]).toEqual([['500', '500', null, '1000'], ['499', '499', null, '998'], ['500', '500', null, '1000'], ['499.95', '499.95', null, '999.90'], [null, null, null, '1000']]);
  });
  it('단가가 없거나 둘이거나 단위가 다르거나 물량을 모르면 금액을 비우고 센다', () => {
    const b = lines([take('A', '', 'm', 1), take('B', '', 'm', 1), take('C', '', 'm', 1), take('D', '', 'm', null), take('E', 'x', 'm', 1)], [price('B', '', 'm', '1'), price('b', '', 'M', '2'), price('C', '', 'm²', '1'), price('D', '', 'm', '1'), price('E', '', 'm', '7'), price('Z', '', '', '1')]);
    expect([show(b).map((x) => (x as unknown[])[5]), b.open, b.all, b.twice, b.spare.map((x) => x.name)]).toEqual([['price', 'twice', 'unit', 'qty', '7'], 4, '7', ['B'], ['C', 'Z']]);
    // 규격까지 같은 것이 먼저
    expect(priceFor([price('철근', '', 't', '1'), price('철근', 'HD 13', 't', '2')], ['철근'], ['HD13'], 'kg')).toMatchObject({ price: { one: '2' } });
  });
  it('t로 보이던 줄에 넣은 단가는 t의 단가다', () => {
    const own = (unit: string): BillOpts['own'] => ({ '철근|HD13|kg': { one: '950', p: [null, null, null], unit } });
    const b = (unit: string) => show(lines([take('철근', 'HD13', 'kg', 2000)], [price('철근', 'HD13', 't', '1000')], { own: cfgOf({ own: own(unit) }).own }))[0];
    expect([b('t'), b('kg')]).toEqual([['철근', 'HD13', 't', '2', '2.000', '1900'], ['철근', 'HD13', 'kg', '2000.000', '2000.000', '1900000']]);
  });
  it('이름을 같게 고치면 한 줄이 되고, 공종은 고친 차례와 이름으로 나온다', () => {
    const b = lines([take('콘크리트', '보', 'm³', 1), take('콘크리트', '슬래브', 'm³', 2, { doc: 1, src: 'slab' }), take('벽돌', '', '장', 10, { trade: 'masonry', least: true })], [], { own: { '콘크리트|보|m³': { name: '레미콘', spec: '25-24-15' }, '콘크리트|슬래브|m³': { name: '레미콘', spec: '25-24-15' } }, trades: [{ id: 'masonry', name: '쌓기' }] }, 2);
    expect(b.groups.map((g) => [g.name, g.items.map((x) => [x.name, x.by, x.sum, x.least])])).toEqual([['쌓기', [['벽돌', ['10.000', null], '10.000', true]]], ['철근콘크리트공사', [['레미콘', ['1.000', '2.000'], '3.000', false]]]]);
  });
  it('앞의 내역서와 견줘 는 것 · 새것 · 없어진 것을 가린다', () => {
    const b = lines([take('A', '', 'm³', 2), take('B', '', 'm', 1)], [price('A', '', '', '10')]);
    expect(changesOf(b, [{ name: 'a', spec: '', unit: 'm3', qty: '1.5', all: '15' }, { name: 'C', spec: '', unit: 'm', qty: '3', all: '' }]).map((c) => [c.name, c.was, c.now, c.wasAll, c.nowAll])).toEqual([['A', '1.5', '2', '15', '20'], ['B', null, '1', '', ''], ['C', '3', null, '', '']]);
  });
});

describe('단가표', () => {
  it('돈의 글을 읽는다', () => {
    expect(['1,234', '1,234,567.50', '1.234,5', '₩ 85,000원', '12.5', '0,75', '1.2.3', '1.234.567', '-', '1,23,4', 'abc', '0,125', '85.000'].map((s) => moneyOf(s))).toEqual(['1234', '1234567.5', '1234.5', '85000', '12.5', '0.75', null, '1234567', null, null, null, '0.125', '85']);
  });
  it('머리글이 한 줄이거나 두 줄이거나 없는 표를 읽고, 읽지 못한 줄을 말한다', () => {
    const read = (t: string) => ((r) => [r.list.map((p) => [p.name, p.spec, p.unit, p.one ?? p.p.join('/'), p.waste]), r.bad])(readPrices(rowsOf(t)));
    expect(read('품명\t규격\t단위\t할증(%)\t단가\n콘크리트\t25-24-15\tm3\t1\t85,000\n공통가설\t\t\t\t\n철근\tHD13\tton\t3\t백만')).toEqual([[['콘크리트', '25-24-15', 'm3', '85000', '1']], ['철근 | HD13 | ton | 3 | 백만']]);
    expect(read('품명\t규격\t단위\t수량\t재료비\t\t노무비\t\t경비\t\n\t\t\t\t단가\t금액\t단가\t금액\t단가\t금액\n거푸집\t합판\tm2\t5\t100\t500\t200\t1000\t\t')).toEqual([[['거푸집', '합판', 'm2', '100/200/', null]], []]);
    expect(read('"벽돌, 시멘트",190x90x57,장,"1,200"\n모래,,m3,10,20,30\n자갈,,m3,10,20')).toEqual([[['벽돌, 시멘트', '190x90x57', '장', '1200', null], ['모래', '', 'm3', '10/20/30', null]], ['자갈 | m3 | 10 | 20']]);
  });
  it('점이 소수점인지 세 자리마다 찍은 것인지는 같은 표의 다른 수로 알고, 모르면 읽지 않는다. 인치의 표와 줄이 든 칸도 읽는다', () => {
    const read = (t: string) => ((r) => [r.list.map((p) => p.one), r.bad.length, r.vague])(readPrices(rowsOf(`Material\tGröße\tEinheit\tEinheitspreis\n${t}`)));
    expect([read('A\t\tm3\t85.000\nB\t\tm2\t12,50'), read('A\t\tm3\t85.000\nB\t\tm2\t12.50'), read('A\t\tm3\t85.000\nB\t\tm2\t1,234'), read('A\t\tm3\t85.000\nB\t\tm2\t12')]).toEqual([[['85000', '12.5'], 0, false], [['85', '12.5'], 0, false], [['85', '1234'], 0, false], [['12'], 1, true]]);
    expect(readPrices(rowsOf('재료명\t규격\t단위\t단가\n볼트\t1/2" x 3"\t개\t100\n"레미콘\n(운반 포함)"\t"25-24-15"\tm3\t85,000')).list.map((p) => [p.name.length, p.spec, p.one])).toEqual([[2, '1/2" x 3"', '100'], [11, '25-24-15', '85000']]);
  });
  it('화면이 말하는 다섯 언어의 머리글을 알고, 모르는 열은 말한다', () => {
    const words = ['품명', '규격', '단위', '재료비', '노무비', '경비', '할증(%)'];
    const heads = [words, ...[en, de, ja, zh].map((d) => words.map((w) => (d as Record<string, string>)[w]!))];
    const got = heads.map((h) => ((r) => [r.list, r.unused])(readPrices(rowsOf(`${h.join('\t')}\nA\tB\tm2\t1\t2\t3\t4`))));
    expect(got).toEqual(heads.map(() => [[price('A', 'B', 'm2', null, ['1', '2', '3'], '4')], []]));
    // 규격을 뜻하는 모르는 말도 규격이다. 뒤의 모르는 열은 쓰지 않았다고 말한다
    expect(((r) => [r.list[0]!.spec, r.unused])(readPrices(rowsOf('품명\t치수\t단위\t단가\t납기\n철근\tHD13\tt\t950\t3일')))).toEqual(['HD13', ['납기']]);
  });
  it('넣은 표에 적은 값은 읽을 때 바른 것만 남는다', () => {
    const c = cfgOf({ steel: 'drawn', board: 'x', places: 9, step: '10', own: { a: { waste: '3', one: 'z' }, b: 1 }, trades: [{ id: 'rc', name: '골조' }, 3], prices: [{ name: 'A', one: '1' }, {}] });
    expect(c).toEqual({ ...FIRST_CFG, steel: 'drawn', step: '10', own: { a: { waste: '3' } }, trades: [{ id: 'rc', name: '골조' }], prices: [price('A', '', '', '1')] });
    expect(readTableMark({ xdata: [tableMark(c)] } as never)).toEqual(c);
    // 객체 하나의 확장 자료 한도를 넘기지 않는다: 길면 단가를 빼고 그렇게 적는다
    const long = tableMark({ ...c, prices: Array.from({ length: 200 }, (_, i) => price(`마감재 ${i}`, '바닥재', 'm²', '12000')) });
    expect([xdataSize([long]) < 12000, readTableMark({ xdata: [long] } as never)]).toEqual([true, { ...c, own: {}, prices: [], cut: true }]);
  });
});

describe('도면에서', () => {
  const cells = (d: PlanDoc, rows: string[][], y: number): void => rows.forEach((row, i) => row.forEach((t, k) => (d.rect([k * 3000, y - (i + 1) * 700, (k + 1) * 3000, y - i * 700]), d.text(t, (k + 0.5) * 3000, y - (i + 0.5) * 700, { h: 200, align: 1 }))));
  /** 보 하나(7.5 m, 400 × 700)와 기둥 둘, 그 옆의 독립기초 하나 */
  const plan = (more: (d: PlanDoc) => void = () => {}) => {
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', 4);
    for (const x of [0, 8000]) (d.rect([x - 250, -250, x + 250, 250]), d.text('C1', x + 520, 480, { h: 250, align: 1 }));
    for (const y of [-200, 200]) d.line(250, y, 7750, y);
    d.text('G1', 4000, 420, { h: 250, align: 1 });
    d.layer('기초').rect([20000, 0, 22000, 2000]);
    d.text('F1', 20400, 300, { h: 250 });
    cells(d, [['부호', '크기', '상부근', '하부근', '늑근'], ['G1', '400x700', '4-D22', '4-D22', 'D10@200']], -5000);
    cells(d, [['부호', '크기', '주근', '띠철근'], ['C1', '500x500', '8-D22', 'D10@300']], -9000);
    cells(d, [['부호', '크기', '두께', '하부근'], ['F1', '2000x2000', '500', 'D16@200']], -13000);
    more(d);
    const { st, app } = planApp(d);
    Object.assign(app, { ensureScene: async () => {} });
    return { st, app };
  };
  it('기능마다의 줄을 그대로 더하고, 식이 든 엑셀을 다시 읽으면 같은 내역서다', async () => {
    const { st, app } = plan();
    const q = new BillQty(app, st);
    await q.load();
    q.set({ prices: [price('콘크리트', '', 'm³', '85000'), price('거푸집', '', 'm²', '30000')], split: false });
    const f = new FrameQty(app, st);
    f.load();
    // 보 2.1 + 기둥 0.25 × 3 × 2 + 기초 2
    const all = q.bill!.groups[0]!.items;
    expect(all.slice(0, 2).map((x) => [x.name, x.sum, x.all])).toEqual([['콘크리트', '5.600', '476000'], ['거푸집', (f.total().form + 4).toFixed(3), String(Math.round((f.total().form + 4) * 30000))]]);
    expect(all.slice(2).map((x) => x.spec)).toEqual(['D10', 'D16', 'D22']);
    const cellsOf = q.cells((w) => w);
    expect((cellsOf[1]!.slice(6) as { f?: string; v: string }[]).map((c) => c.f)).toEqual(['ROUND(ROUND(E2*(100+F2)/100,9),3)', undefined, 'ROUND(ROUND(G2*H2,7),0)', undefined]);
    const back = oldOf((await readXlsx(new Blob([(await writeXlsx(cellsOf)) as BlobPart])))!)!;
    expect([back.length, changesOf(q.bill!, back)]).toEqual([5, []]);
    expect(changesOf(q.bill!, oldOf([q.csv((w) => w).columns, ...q.csv((w) => w).rows])!)).toEqual([]);
  });
  it('세지 못한 부호가 있으면 그 물량의 줄에 까닭을 적고, 부위마다 나누면 줄이 갈린다', async () => {
    const { st, app } = plan((d) => d.text('G9', 4000, 5000, { h: 250, align: 1 }));
    const q = new BillQty(app, st);
    await q.load();
    const row = (): string[][] => q.sheet((w) => w).filter((r) => r[1] === '콘크리트').map((r) => [r[2]!, r[4]!, r.at(-1)!]);
    expect(row()).toEqual([['', '≥ 5.600', '세지 못한 것이 있음: 보 · 기둥 물량 1 / 단가 없음']]);
    q.set({ parts: true });
    expect(row()).toEqual([['기둥', '≥ 1.500', '세지 못한 것이 있음: 보 · 기둥 물량 1 / 단가 없음'], ['기초', '2.000', '단가 없음'], ['보', '≥ 2.100', '세지 못한 것이 있음: 보 · 기둥 물량 1 / 단가 없음']]);
  });
  it('일람표에서 셈한 철근과 배근도의 철근, 벽 물량의 보드와 마감표의 보드는 고른 것만 더한다', async () => {
    const { st, app } = plan();
    const q = new BillQty(app, st);
    await q.load();
    const steel = (): string[] => q.takes.filter((t) => t.name === '철근').map((t) => t.src);
    const board = (): string[] => q.takes.filter((t) => /석고/.test(t.name)).map((t) => `${t.src} ${t.unit}`);
    const base = { doc: 0, gaps: 0, notes: [], spot: () => ({ handles: [], pts: [] }) };
    const own = { row: 'a', label: 'a' };
    q.parts.push(
      { ...base, src: 'rebar', takes: [{ ...own, trade: 'rc', name: '철근', spec: 'D10', unit: 'kg', qty: 5 }] },
      { ...base, src: 'wall', takes: [{ ...own, trade: 'wall', name: '석고보드', spec: '', unit: '장', qty: 7 }] },
      { ...base, src: 'room', takes: [{ ...own, trade: 'finish', name: '석고보드 위 도장', spec: '벽', unit: 'm²', qty: 9, named: true }, { ...own, trade: 'finish', name: '석고보드', spec: '천장', unit: 'm²', qty: 3, named: true }] },
    );
    q.count((w) => w);
    expect([q.asks, steel().includes('rebar'), steel().includes('frame'), board()]).toEqual([{ steel: true, board: true, tile: false }, false, true, ['wall 장', 'room m²']]);
    q.set({ steel: 'drawn', board: 'room' });
    expect([steel(), board()]).toEqual([['rebar'], ['room m²', 'room m²']]);
    q.set({ steel: 'both', board: 'both' });
    expect([steel().includes('rebar') && steel().includes('frame'), board().length]).toEqual([true, 3]);
    // 타일(820차): 나눠 센 장수가 먼저이고, 마감표의 넓이는 고르면 넣는다
    q.parts.push({ ...base, src: 'tile', takes: [{ ...own, trade: 'finish', name: '바닥의 타일', spec: '300×300', unit: '장', qty: 48 }] });
    q.parts.find((p) => p.src === 'room')!.takes.push({ ...own, trade: 'finish', name: '자기질 타일', spec: '바닥재', unit: 'm²', qty: 4, named: true });
    const tiles = (): string[] => q.takes.filter((t) => /타일/.test(t.name)).map((t) => t.src);
    q.count((w) => w);
    const first = [q.asks.tile, tiles()];
    q.set({ tile: 'room' });
    expect([first, tiles()]).toEqual([[true, ['tile']], ['room']]);
  });
  it('겹친 두께를 가질 슬래브를 넣지 않았거나 같은 층의 수가 기능마다 다르면 말한다', async () => {
    const { st, app } = plan();
    const q = new BillQty(app, st);
    await q.load();
    const base = { doc: 0, gaps: 0, notes: [], spot: () => ({ handles: [], pts: [] }), takes: [{ row: 'a', label: 'a', trade: 'rc' as const, name: '콘크리트', spec: '', unit: 'm³' as const, qty: 1 }] };
    const say = (): unknown[] => [q.lost, q.floors.map((x) => x.list.map((y) => `${y.src} ${y.n}`).join())];
    q.count();
    const plain = say();
    q.parts = [{ ...base, src: 'frame', over: true, times: 3 }, { ...base, src: 'slab', over: true, times: 3 }, { ...base, src: 'wall', times: 3 }];
    q.count();
    const good = say();
    q.set({ off: ['slab'] });
    const missing = say();
    q.parts[2]!.times = 1;
    q.count();
    expect([plain, good, missing, say()]).toEqual([[[], []], [[], []], [[0], []], [[0], ['frame 3,wall 1']]]);
  });
  it('넣은 표에 든 물량을 이 창에서 아직 세지 않았으면 옛것이라 하지 않고 말하며, 표의 단가를 잃지 않는다', async () => {
    const { st, app } = plan((d) => void d.add({ type: 'POINT', position: { x: 0, y: 90000, z: 0 }, xdata: [tableMark({ ...FIRST_CFG, had: ['frame', 'room', 'wall'], prices: [price('콘크리트', '', 'm³', '7')] })] }));
    const q = new BillQty(app, st);
    await q.load();
    const gone = (x: BillQty): string[] => x.gone.map((g) => g.src);
    expect([gone(q), q.bill!.groups[0]!.items[0]!.price?.one]).toEqual([['wall', 'room'], '7']);
    q.set({ places: 2, off: ['wall'] });
    const next = new BillQty(app, st);
    await next.load();
    expect([gone(next), next.cfg.places, next.cfg.prices.length, next.cfg.had]).toEqual([['room'], 2, 1, ['frame', 'slab', 'room']]);
  });
  it('돈의 이름과 끝수의 처음 값은 화면의 언어를 따른다', () => {
    const { st, app } = plan();
    expect([new BillQty(app, st).cfg.money, new BillQty(app, st).cfg.step]).toEqual(['원', '1']);
    vi.stubGlobal('location', { href: 'https://a.test/en/' });
    expect([new BillQty(app, st).cfg.money, new BillQty(app, st).cfg.step]).toEqual(['', '0.01']);
    vi.unstubAllGlobals();
  });
  it('도면이 둘이면 도면마다의 칸이 생기고, 물량이 꼭 같은 둘은 말한다', async () => {
    const [a, b] = [plan(), plan()];
    Object.defineProperty(b.st, 'saveName', { value: '2층.dwg' });
    const [here, there] = [a, b].map(({ app, st }) => app.pickerFor(st, '*MODEL_SPACE'));
    Object.assign(a.app, { docs: [a.st, b.st], pickerFor: (x: unknown) => (x === b.st ? there : here) });
    const q = new BillQty(a.app, a.st);
    q.set({ docs: ['2층.dwg'] });
    await q.load();
    expect([q.sheet((w) => w)[0]!.slice(4, 7), q.bill!.groups[0]!.items[0]!.by, q.bill!.groups[0]!.items[0]!.sum, q.same.map((x) => x.src)]).toEqual([['평면.dwg', '2층.dwg', '물량의 합'], ['5.600', '5.600'], '11.200', ['frame', 'slab']]);
    const cell = q.cells((w) => w)[1]!;
    expect((cell[6] as { f?: string }).f).toBe('SUM(E2:F2)');
  });
});
