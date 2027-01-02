/** 834차: 평면에서 IFC 만들기(IFCEXPORT) — ISO 10303-21의 글 쓰고 읽기, 늘 같은 이름표, 벽 · 문 · 창 · 방 · 기둥을 넣은 높이로 세우기, 비운 높이와 모르는 자리를 말하기, 지은 글이 어긋나면 내지 않기. 답은 손셈이다 */
import { beforeEach, describe, expect, it } from 'vitest';
import type { BimSet } from '../src/app/bim';
import { bimOf } from '../src/app/bimhouse';
import { wallsOf } from '../src/app/wallqty';
import { ifcText } from '../src/edit/bim/build';
import { faultsIn } from '../src/edit/bim/check';
import { guidOf, isGuid } from '../src/edit/bim/guid';
import { joined, signedOf } from '../src/edit/bim/model';
import { type Row, type Value, readStep, realOf, textOf } from '../src/edit/bim/step';
import { PlanDoc, planApp } from './plansheet';

beforeEach(() => globalThis.localStorage?.clear?.());
const NOW = new Date(2027, 0, 2, 9, 5, 3);
/** 높이를 모두 넣은 것: 벽 2,700 · 문 2,100 · 창대 900과 창 1,200 · 트인 데 2,200 · 방 2,500 · 기둥 2,600 */
const HIGHS = { high: 2700, post: 2600, z: 0, name: '1층' };
function open(d: PlanDoc, to: object = {}, unit = 4) {
  d.doc.header.set('$INSUNITS', unit);
  const { app, st } = planApp(d);
  const set = bimOf(app, st);
  set.set({ ...HIGHS, plan: { ...set.cfg.plan, tall: 2500, door: 2100, sill: 900, window: 1200, open: 2200 }, ...to });
  return { app, st, set };
}
const textIn = (set: BimSet): string => ((g) => ('text' in g ? g.text : expect.fail(g.faults.join(' / '))))(set.make(NOW));
const lines = (set: BimSet): unknown[] => set.lines.map((l) => [l.kind, l.label, l.n, ...[l.area, l.volume].map((v) => (v === null ? null : Math.round(v * 1000) / 1000))]);
const rowsOf = (text: string, name: string): Row[] => [...readStep(text).rows.values()].filter((r) => r.name === name);
const say = (v: Value | undefined): unknown => (v?.k === 'text' || v?.k === 'num' || v?.k === 'word' ? v.v : null);
/** 그 이름의 물량들 */
const sums = (text: string, name: string): number[] => ['LENGTH', 'AREA', 'VOLUME'].flatMap((k) => rowsOf(text, `IFCQUANTITY${k}`)).filter((r) => say(r.args[0]) === name).map((r) => say(r.args[3]) as number);

describe('글', () => {
  it('따옴표와 역빗금은 두 번, 영문자 밖은 부호로 적고 그대로 되읽는다. 수에는 소수점이 있다', () => {
    expect([textOf("거실 'A'\\1"), textOf('\u{1f600}\n')]).toEqual(["'\\X2\\AC70C2E4\\X0\\ ''A''\\\\1'", "'\\X4\\0001F600\\X0\\\\X\\0A'"]);
    expect([0, -0, 3, -2.5, 1e-7, 1.5e-9, 2.1e22].map(realOf)).toEqual(['0.', '0.', '3.', '-2.5', '1.E-7', '1.5E-9', '2.1E22']);
    const page = (body: string): string => `ISO-10303-21;\nHEADER;\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${body}\nENDSEC;\nEND-ISO-10303-21;`;
    const words = ["거실 'A'\\1", '\u{1f600}\n', '', 'Büro 3', ');#1=X('];
    expect(say(readStep(page(`#1=X(${textOf(words[0]!)});`)).rows.get(1)!.args[0])).toBe(words[0]);
    expect((readStep(page(`#1=X((${words.map(textOf).join(',')}),$,*,.T.,#2,A(1.5));`)).rows.get(1)!.args[0] as { v: Value[] }).v.map(say)).toEqual(words);
    for (const body of ['#1=X(.5);', '#1=X(1E5);', "#1=X('a);", '#1=X(1.);\n#1=X(2.);', '#1=X(1. 2.);']) expect(() => readStep(page(body))).toThrow();
  });
  it('이름표는 22글자이고 같은 글이면 같으며 겹치지 않는다', () => {
    const all = Array.from({ length: 2000 }, (_, i) => guidOf(`도면\n1층\nwall\n${i.toString(16)}`));
    expect([all.every(isGuid), new Set(all).size, guidOf('a') === guidOf('a'), new Set(all.map((g) => g[0])).size]).toEqual([true, 2000, true, 4]);
  });
  it('변을 함께 쓰는 조각은 한 둘레로 잇고, 떨어진 것은 그대로 둔다', () => {
    const box = (x0: number, x1: number): { x: number; y: number }[] => [[x0, 0], [x1, 0], [x1, 200], [x0, 200]].map(([x, y]) => ({ x: x!, y: y! }));
    const got = joined([box(0, 1000), box(1500, 2500).reverse(), box(1000, 1500), box(4000, 5000)]);
    expect(got.map((l) => [l.length, signedOf(l)]).sort((a, b) => b[1]! - a[1]!)).toEqual([[4, 500000], [4, 200000]]);
  });
});

describe('세우기', () => {
  /** 바깥 8 × 6에 오른쪽 위 3 × 2가 빈 ㄴ자 집(PlanDoc.house) */
  it('ㄴ자 집: 벽은 물량 그대로, 문과 창은 벽을 뚫고 채우며, 선만 있는 자리는 모른다고 말한다', () => {
    const { set } = open(new PlanDoc().house());
    // 바깥벽 가운데로 27.2 m, 칸막이 3.6 m. 창 1.5 × 1.2, 문 0.9 × 2.1, 호가 없는 칸막이의 자리 0.9 × 2.2, 들어간 면의 모르는 자리 1.2는 온 높이
    expect(lines(set)).toEqual([['wall', '100 mm · 벽체', 1, 7.74, 0.774], ['wall', '200 mm · 벽체', 6, 66.51, 13.302], ['door', '', 1, 1.89, null], ['window', '', 1, 1.8, null], ['open', '', 1, 1.98, null], ['unsure', '', 1, 3.24, null], ['room', '', 2, 36.2, 90.5]]);
    expect([set.unsure.length, set.faults, set.lacks.size, set.ready]).toEqual([1, [], 0, true]);
    const text = textIn(set);
    const n = (k: string): number => rowsOf(text, k).length;
    expect({ 벽: n('IFCWALL'), 개구부: n('IFCOPENINGELEMENT'), 문: n('IFCDOOR'), 창: n('IFCWINDOW'), 방: n('IFCSPACE'), 뚫음: n('IFCRELVOIDSELEMENT'), 채움: n('IFCRELFILLSELEMENT') }).toEqual({ 벽: 7, 개구부: 4, 문: 1, 창: 1, 방: 2, 뚫음: 4, 채움: 2 });
    const total = (k: string): number => Math.round(sums(text, k).reduce((a, b) => a + b, 0) * 1000) / 1000;
    expect([total('NetSideArea'), total('NetVolume') - 90.5, total('NetFloorArea')].map((v) => Math.round(v * 1000) / 1000)).toEqual([74.25, 14.076, 36.2]);
    // 모르는 자리를 문으로 정하면 문이 둘이다
    set.settle(set.unsure[0]!, 'door');
    expect([set.unsure.length, set.lines.find((l) => l.kind === 'door')!.n]).toEqual([0, 2]);
  });
  it('비운 높이가 드는 것은 만들지 않고 말한다: 창의 높이를 모르면 그 벽도', () => {
    const { set } = open(new PlanDoc().house());
    const blank = (to: object, plan: object = {}): unknown[] => {
      set.set({ ...HIGHS, plan: { ...set.cfg.plan, tall: 2500, door: 2100, sill: 900, window: 1200, open: 2200, ...plan }, ...to });
      const n = (k: string): number => set.lines.reduce((m, l) => m + (l.kind === k ? l.n : 0), 0);
      return [[...set.lacks].map(([k, l]) => `${k} ${l.length}`), n('wall'), n('window'), n('room'), set.ready];
    };
    expect({
      창대: blank({}, { sill: null }), 둘다: blank({}, { sill: null, window: null }), 트인데: blank({}, { open: null }), 벽: blank({ high: null }), 방: blank({}, { tall: null }), 바닥: blank({ z: null }), 다넣음: blank({}),
    }).toEqual({
      창대: [['sill 1'], 6, 0, 2, true], 둘다: [['window 1', 'sill 1'], 6, 0, 2, true], 트인데: [['open 1'], 6, 1, 2, true], 벽: [['high 7'], 0, 0, 2, true], 방: [['room 2'], 7, 1, 0, true], 바닥: [[], 7, 1, 2, false], 다넣음: [[], 7, 1, 2, true],
    });
    expect(set.cfg.z).toBe(0);
  });
  it('벽보다 높은 창은 벽 위까지만 뚫고 말한다. 벽 위에 놓인 창은 만들지 않는다', () => {
    const { set } = open(new PlanDoc().house());
    const window = (): unknown => lines(set).find((l) => (l as string[])[0] === 'window');
    set.setPlan({ window: 2000 });
    // 900에서 2,700까지 1.8 × 1.5
    expect([set.over.map((o) => o.text), window(), textIn(set).length > 0]).toEqual([['2900'], ['window', '', 1, 2.7, null], true]);
    set.setPlan({ sill: 3000 });
    expect([set.over.length, window(), rowsOf(textIn(set), 'IFCWINDOW').length]).toEqual([1, undefined, 0]);
  });
  it('부호가 있는 문과 창은 창호표의 높이가 먼저다. 켜로 나뉜 벽은 만들지 않고 말한다', () => {
    // 창 AW1 1,500 × 1,500 · 창대 600, 문 SD1 900 × 2,400. 넣은 높이(창대 900 · 창 1,200 · 문 2,100)는 부호가 없을 때의 것이다
    const d = new PlanDoc().house();
    for (const [t, x] of [['AW1', 2750], ['SD1', 6450]] as const) d.text(t, x, -350, { h: 150, align: 1 });
    d.layer('표');
    [['부호', '크기(WxH)', '창대높이', '수량'], ['AW1', '1500x1500', '600', '1'], ['SD1', '900x2400', '-', '1']].forEach((row, i) => row.forEach((c, j) => (d.rect([j * 3000, -20000 - (i + 1) * 700, (j + 1) * 3000, -20000 - i * 700]), d.text(c, (j + 0.5) * 3000, -20000 - (i + 0.5) * 700, { h: 200, align: 1 }))));
    d.layer('벽체').rect([0, -2200, 6000, -1950]);
    for (const y of [-2100, -2050]) d.line(0, y, 6000, y);
    const { set } = open(d);
    expect(lines(set).filter((l) => ['door', 'window', 'open'].includes((l as string[])[0]!))).toEqual([['door', 'SD1', 1, 2.16, null], ['window', 'AW1', 1, 2.25, null], ['open', '', 1, 1.98, null]]);
    expect([set.faults.map((f) => [f.why, f.was]), lines(set).reduce((n: number, l) => n + ((l as unknown[])[0] === 'wall' ? ((l as unknown[])[2] as number) : 0), 0)]).toEqual([[['layers', [100, 50, 100]]], 7]);
    const text = textIn(set);
    // 이름 · 높이 · 폭
    expect([...rowsOf(text, 'IFCDOOR'), ...rowsOf(text, 'IFCWINDOW')].map((r) => [2, 8, 9].map((i) => say(r.args[i])))).toEqual([['SD1', 2400, 900], ['AW1', 1500, 1500]]);
  });
  it('벽 물량에서 넣은 높이 · 이름 · 세지 않기로 한 것을 따른다', () => {
    const d = new PlanDoc().house();
    d.doc.header.set('$INSUNITS', 4);
    const { app, st } = planApp(d);
    const q = wallsOf(app, st);
    q.set({ tall: 2600, door: 2000, window: 1100 });
    const thin = q.groups.find((g) => Math.round(g.t) === 100)!;
    q.setKind(thin, { name: '경량 벽', tall: 2400 });
    const set = bimOf(app, st);
    expect([set.cfg.high, set.cfg.plan.door, set.cfg.plan.window, set.cfg.plan.open, set.cfg.plan.sill, set.cfg.z]).toEqual([2600, 2000, 1100, 2000, null, null]);
    set.set({ z: 0, plan: { ...set.cfg.plan, sill: 900 } });
    // 3.6 × 2.4에서 0.9 × 2.0을 뺀 것
    expect(lines(set).find((l) => (l as string[])[1] === '경량 벽')).toEqual(['wall', '경량 벽', 1, 6.84, 0.684]);
    q.setKind(thin, { off: true });
    q.set({ tall: 2900 });
    set.load();
    expect([set.off.length, set.lines.some((l) => l.label === '경량 벽'), set.borrow(), set.cfg.high, set.borrow()]).toEqual([1, false, 1, 2900, 0]);
  });

  /** 안쪽 6 × 4의 방 하나. 네모 기둥과 둥근 기둥, 벽에 박힌 기둥 */
  const room = (at = { x: 0, y: 0, s: 1, turn: 0 }): PlanDoc => {
    const d = new PlanDoc();
    d.at = at;
    d.layer('벽체').path([-200, -200], [6200, -200], [6200, 4200], [-200, 4200], [-200, -200]);
    d.path([0, 0], [6000, 0], [6000, 4000], [0, 4000], [0, 0]);
    d.layer('기둥').rect([1000, 1000, 1400, 1400]);
    d.rect([2750, 3950, 3250, 4450]);
    const [c, s] = [Math.cos(at.turn), Math.sin(at.turn)];
    d.add({ type: 'CIRCLE', center: { x: at.x + (4500 * c - 1500 * s) * at.s, y: at.y + (4500 * s + 1500 * c) * at.s, z: 0 }, radius: 250 * at.s });
    d.layer('글').text("거실 'A'", 3000, 2600, { h: 200, align: 1 });
    d.text('C1', 1700, 1600, { h: 180, align: 1 });
    d.text('C2', 5000, 1900, { h: 180, align: 1 });
    return d;
  };
  it('방의 이름과 기둥: 방에서 기둥을 빼고, 벽에 박힌 기둥만큼 벽이 빠진다', () => {
    const { set } = open(room());
    const text = textIn(set);
    // 24 − 0.16 − 0.5 × 0.05 − 둥근 기둥 0.195(방의 둘레에서는 꺾은선이라 동그라미의 0.196보다 조금 작다)
    expect(lines(set)).toEqual([['wall', '200 mm · 벽체', 4, 54.81, 10.962], ['room', '', 1, 23.62, 59.05], ['post', '', 1, null, 0.65], ['post', 'C1', 1, null, 0.416], ['post', 'C2', 1, null, 0.511]]);
    expect(rowsOf(text, 'IFCSPACE').map((r) => [say(r.args[2]), say(r.args[7])])).toEqual([['1', "거실 'A'"]]);
    expect([rowsOf(text, 'IFCCOLUMN').map((r) => say(r.args[2])), rowsOf(text, 'IFCCIRCLEPROFILEDEF').map((r) => Math.round(say(r.args[3]) as number))]).toEqual([['C1', null, 'C2'], [250]]);
  });
  it('인치로 30° 돌려 먼 데에 그린 도면도 같은 크기이고, 기준점이 (0, 0)이 된다', () => {
    const at = { x: 8e6, y: 1.7e7, s: 1 / 25.4, turn: Math.PI / 6 };
    const { set } = open(room(at), { base: [8e6, 1.7e7] }, 1);
    const text = textIn(set);
    expect([rowsOf(text, 'IFCCONVERSIONBASEDUNIT').map((r) => say(r.args[2])), set.away < 8000]).toEqual([['INCH'], true]);
    expect([sums(text, 'NetSideArea').reduce((a, b) => a + b, 0), sums(text, 'Width')[0]! * 25.4, sums(text, 'NetFloorArea')[0]].map((v) => Math.round(v! * 1000) / 1000)).toEqual([54.81, 200, 23.62]);
    set.set({ base: null });
    expect([set.away > 1e8, textIn(set).length > 0]).toEqual([true, true]);
  });
  it('마구리를 두 토막으로 나눠 그린 것이 조금 꺾여도 창의 자리는 벽의 두께다', () => {
    // 벽 300과 칸막이 150의 방 둘(2.55 × 2.7, 3.35 × 2.7). 칸막이 곁에서 끝난 창 1,800의 마구리를 175에서 나눴고 0.2 · 0.5 mm씩 비꼈다: 전에는 창의 자리를 두께 176으로 읽고, 그 너머까지 방에 넣어 7.109 m²라고 했다
    const d = new PlanDoc();
    d.layer('벽체').path([2649.8, -0.2], [6650, 0], [6650, 3300], [0, 3300], [0, 0], [850.2, 0.4]);
    d.path([850.4, 299.7], [300, 300], [300, 3000], [2850, 3000], [2850, 300.2], [2692, 299.7], [2650.3, 299.9]);
    d.path([3000, 300], [6350, 300], [6350, 3000], [3000, 3000], [3000, 300]);
    d.path([850.2, 0.4], [850.4, 299.7]);
    d.path([2650.4, 0.4], [2650.2, 175.5], [2649.7, 300.2]);
    d.layer('창호');
    for (const y of [0, 120, 180, 300]) d.line(850, y, 2650, y);
    const { set } = open(d);
    // 300인 벽은 가운데로 18.7 m, 칸막이 2.7 m
    expect([lines(set).map((l) => (l as unknown[]).slice(0, 4)), set.faults]).toEqual([[['wall', '150 mm · 벽체', 1, 7.29], ['wall', '300 mm · 벽체', 4, 48.33], ['window', '', 1, 2.16], ['room', '', 2, 15.93]], []]);
    expect(textIn(set).length).toBeGreaterThan(0);
  });
  it('칸막이에 붙은 창 곁에서 칸막이의 줄이 나뉘어 있어도 창의 폭은 그대로다', () => {
    // 안쪽 8 × 6.2, 겉벽 300. 가로 벽 200(y 3,000 ~ 3,200)의 창 1,000이 칸막이 150(x 4,000 ~ 4,150)에 붙어 있고, 칸막이의 줄이 그 벽 속 4.2 mm에서 나뉜다(자 r834/ifc의 씨 836173에서 옮김): 전에는 벽이 창 속에서 끝나 창의 폭이 1,000보다 좁았다
    const d = new PlanDoc();
    d.layer('벽체').rect([-300, -300, 8300, 6500]);
    d.path([3000, 3000], [0, 3000], [0, 0], [4000, 0], [4000, 3004.2]);
    d.path([4000, 3004.2], [4000.3, 3200.2], [4000, 6200], [0, 6200], [0, 3200], [3000, 3200], [3000, 3000]);
    d.rect([4150, 0, 8000, 3000]);
    d.rect([4150, 3200, 8000, 6200]);
    d.layer('창호');
    for (const y of [3000, 3070, 3130, 3200]) d.line(3000, y, 4000, y);
    const { set } = open(d);
    expect([lines(set).filter((l) => ['window', 'room'].includes((l as string[])[0]!)).map((l) => (l as unknown[]).slice(0, 4)), set.faults, set.torn.length]).toEqual([[['window', '', 1, 1.2], ['room', '', 4, 47.102]], [], 0]);
  });
  it('같은 도면을 다시 내면 같은 글이고, 층의 이름이 다르면 이름표가 다르다', () => {
    const { set, st } = open(room());
    const first = textIn(set);
    const ids = (t: string): string[] => ['IFCWALL', 'IFCSPACE', 'IFCCOLUMN'].flatMap((k) => rowsOf(t, k)).map((r) => say(r.args[0]) as string);
    st.gen++;
    set.load();
    expect(textIn(set)).toBe(first);
    set.set({ name: '2층' });
    const second = ids(textIn(set));
    expect([second.length, ids(first).some((x) => second.includes(x))]).toEqual([8, false]);
  });
  it('층이 둘이면 저마다의 높이에 놓인다', () => {
    const { set } = open(room());
    const [one] = set.model!.storeys;
    const up = { ...one!, key: '2', name: '2층', z: 3000, walls: one!.walls.map((w) => ({ ...w, key: `2${w.key}`, opens: w.opens.map((o) => ({ ...o, key: `2${o.key}` })) })), rooms: one!.rooms.map((r) => ({ ...r, key: `2${r.key}` })), posts: one!.posts.map((p) => ({ ...p, key: `2${p.key}` })) };
    const both = { ...set.model!, storeys: [one!, up] };
    expect(faultsIn(ifcText(both, '', ''), both)).toEqual([]);
    expect(faultsIn(ifcText(both, '', ''), { ...both, storeys: [one!, { ...up, z: 3100 }] }).length).toBeGreaterThan(0);
  });
  it('지은 글이 어긋나면 알아본다: 벽 높이 · 벽 속에 묻힌 문 · 옮겨진 방 · 없는 번호 · 같은 이름표 · 모자란 칸', () => {
    const { set } = open(new PlanDoc().house());
    const text = textIn(set);
    const bad = (from: string | RegExp, to: string): boolean => {
      const t = text.replace(from, to);
      expect(t).not.toBe(text);
      return faultsIn(t, set.model!).length > 0;
    };
    const guids = rowsOf(text, 'IFCWALL').map((r) => say(r.args[0]) as string);
    const wall = rowsOf(text, 'IFCWALL')[0]!;
    const tall = /(IFCEXTRUDEDAREASOLID\(#\d+,#\d+,#\d+,)2700\.\)/;
    expect({
      그대로: faultsIn(text, set.model!), 벽높이: bad(tall, '$12650.)'), 묻힌문: bad(/(IFCEXTRUDEDAREASOLID\(#\d+,#\d+,#\d+,)300\.\)/, '$1100.)'), 번호: bad(/IFCRELVOIDSELEMENT\('([^']+)',\$,\$,\$,#\d+/, "IFCRELVOIDSELEMENT('$1',$,$,$,#999999"), 이름표: bad(guids[1]!, guids[0]!), 칸: bad(`'${say(wall.args[0]) as string}',$,`, `'${say(wall.args[0]) as string}',`), 층: bad(/(IFCBUILDINGSTOREY\(.*),0\.\);/, '$1,100.);'), 단위: bad('.MILLI.', '.CENTI.'),
    }).toEqual({ 그대로: [], 벽높이: true, 묻힌문: true, 번호: true, 이름표: true, 칸: true, 층: true, 단위: true });
  });
  it('벽을 찾지 못한 도면과 바닥의 높이를 넣지 않은 도면은 내지 않는다', () => {
    const { set } = open(new PlanDoc());
    expect([set.ready, set.make(NOW)]).toEqual([false, { faults: [] }]);
  });
});
