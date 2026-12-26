/** 799차: 점검에서 찾은 것을 고치기 — 치수의 글에서 값의 자리, 겹친 것 가운데 남길 것, 도면층 옮기기, 고친 도면의 확인, 진짜 워커로 새 파일을 내고 다시 점검하기, 그대로 두기 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fixSheet, remedyOf, remedyText } from '../src/app/checkfix';
import { CheckSet, type Finding, type Kept } from '../src/app/checkset';
import { fillWith } from '../src/app/checksetpdf';
import { EngineClient } from '../src/app/engine';
import { type CadDocument, type Entity, MODEL_SPACE, type ViewportEntity, tableKey } from '../src/core/model';
import { dstyleXData } from '../src/edit/annot/override';
import { checkEdited } from '../src/edit/batch/check';
import { dropPlan, twinGroups } from '../src/edit/check/doubles';
import { fixChecks } from '../src/edit/check/fix';
import { readFacts } from '../src/edit/check/facts';
import { type FixJob, type LayerLook, noJob } from '../src/edit/check/looks';
import { layerLooks } from '../src/edit/check/remedy';
import { createDiameterDimension, createLinearDimension, createRadialDimension } from '../src/edit/dim';
import { dimensionBlockOps } from '../src/edit/dim/blockops';
import { newViewport } from '../src/edit/filecmds/layoutgeom';
import { createGroupOps } from '../src/edit/util/groups';
import { writeDwg } from '../src/io/dwg/index';
import { readCadFile } from '../src/io/index';
import { TextEngine } from '../src/text/layout';
import type { FromWorker, ToWorker } from '../src/worker/protocol';
import { SheetDoc } from './titlesheet';

vi.mock('../src/app/fontstore', () => ({ loadFonts: async () => [] }));

const pt = (x: number, y: number) => ({ x, y, z: 0 });
const say = (s: string): string => s;
const fill = fillWith(say);
const text = new TextEngine(null);

class Plan extends SheetDoc {
  layer(name: string, more = {}): string {
    this.doc.layers.set(tableKey(name), { ...this.doc.layers.get('0')!, name, handle: this.session.newHandle(), ...more } as never);
    return name;
  }
  /** 치수를 그림 블록째 놓는다 */
  dim(d: ReturnType<typeof createLinearDimension>, typed: string, more: Record<number, number | string> = {}, layer = '치수'): string {
    const e = { ...d, text: typed, layer, overrides: { 271: 0, ...more } };
    e.xdata = dstyleXData(undefined, e.overrides);
    if (this.into !== MODEL_SPACE) e.paperSpace = true;
    this.session.commit({ label: 'D', ops: dimensionBlockOps(this as never, e, false) });
    const { handle: _, ...rest } = e;
    void _;
    return this.add(rest);
  }
  long = (y: number, v: number, typed: string, more: Record<number, number | string> = {}, layer = '치수'): string => this.dim(createLinearDimension(this.doc, pt(0, y), pt(v, y), pt(0, y - 300), { rotation: 0 }), typed, more, layer);
  view(id: number, per: number, more: Partial<ViewportEntity> = {}): string {
    const home = this.into;
    this.into = this.layout;
    const { handle: _, ...port } = newViewport([20 * id, 20, 20 * id + 15, 40], { handle: '', id, scale: 1 / per } as never);
    void _;
    const h = this.add({ ...port, layer: '0', viewCenter: { x: 0, y: 0 }, ...more });
    this.into = home;
    return h;
  }
  fix = (job: Partial<FixJob>, locked = false) => fixChecks(this.doc, this.session, { ...noJob(), ...job }, text, { locked, group: 7 });
  get = (h: string): Entity => this.doc.entityIndex.get(h)!;
}
const look = (name: string, more: Partial<LayerLook> = {}): LayerLook => ({ name, color: { aci: 7 }, linetype: 'Continuous', lineweight: -3, transparency: 255, plot: true, off: false, frozen: false, locked: false, frozenIn: [], own: false, ...more });

describe('치수의 글을 잰 값으로', () => {
  it('값을 적은 수만 바꾸고 곁의 글과 서식은 둔다. 어느 수인지 모르거나 되돌리면 틀린 값이 나오는 치수는 까닭과 함께 둔다', () => {
    const d = new Plan();
    const want: [string, string, string, Record<number, number | string>?][] = [
      ['5000', '<>', '4900'], ['5,000 (마감)', '<> (마감)', '4900 (마감)'], ['W=5000\\P유효폭', 'W=<>\\P유효폭', 'W=4900 유효폭'], ['{\\C1;5000}', '{\\C1;<>}', '4900'], ['5000%%p5', '<>%%p5', '4900±5'],
      ['5000mm', '<>', '4900'], ['5000mm', '<>', '4900mm', { 3: '<>mm' }], ['H5000', '<>', 'H4900', { 3: 'H<>' }], ['W1 5000', 'W1 <>', 'W1 4900'], ['MIN 9000', 'MIN <>', 'MIN 4900'],
      ['2@2500=5000', '', 'many'], ['5000 x 300', '', 'many'], ['5000{\\H0.7x;\\S+5^-3;}', '', 'many'],
    ];
    const hs = want.map(([typed, , , more], i) => d.long(-1000 * i, 4900, typed, more));
    const round = [d.dim(createRadialDimension(d.doc, pt(9000, 0), 490, 0.7), 'R500 TYP.'), d.dim(createDiameterDimension(d.doc, pt(9000, 0), 245, 0.7), '4-%%c500')];
    d.view(1, 1);
    d.view(2, 50, { width: 300, height: 200, viewHeight: 10000, center: pt(170, 120) });
    d.into = d.layout;
    // 배치에서 뷰포트 너머를 잰 것: 종이 위로는 24다
    const paper = d.dim(createLinearDimension(d.doc, pt(80, 90), pt(104, 90), pt(80, 80), { rotation: 0 }), '1300');
    d.into = MODEL_SPACE;
    const shut = d.long(-20000, 4900, '5000', {}, d.layer('잠금', { locked: true }));
    const found = new Map(readFacts(d.doc).dims.map((x) => [x.at, 'hold' in x.fix ? x.fix.hold : x.fix.shows]));
    expect(hs.map((h) => found.get(h))).toEqual(want.map((w) => w[2]));
    expect([...round, paper].map((h) => found.get(h))).toEqual(['R490 TYP.', '4-\u2205490', 'paper']);

    const { lines, did } = d.fix({ dims: [...hs, ...round, paper, shut] });
    expect(hs.map((h, i) => (d.get(h) as { text: string }).text === (want[i]![1] || want[i]![0]))).toEqual(want.map(() => true));
    expect(round.map((h) => (d.get(h) as { text: string }).text)).toEqual(['<> TYP.', '4-<>']);
    expect(lines.filter((l) => l.why).map((l) => l.why).sort()).toEqual(['locked', 'many', 'many', 'many', 'paper']);
    expect(did.dims).toHaveLength(12);
    // 그림도 잰 값으로 다시 짓는다
    const drawn = d.doc.blocks.get(tableKey((d.get(hs[1]!) as { block: string }).block))!.entities.find((e) => e.type === 'MTEXT') as { text: string };
    expect(drawn.text).toContain('4900 (마감)');
  });
});

it('뷰포트 너머를 잰 배치의 치수가 모형의 길이를 보이지 않으면 말하고, 고른 것만 DIMLFAC를 맞춘다. 맞춘 것과 상세도의 배율과 종이를 잰 것은 두고, 낸 파일도 그대로다(803차)', async () => {
  const d = new Plan();
  d.layer('잠금', { locked: true });
  // 모형: 1300 떨어진 두 기둥, 그 둘을 잰 치수, 오른쪽에 두 배로 그린 상세도와 그 치수(DIMLFAC 0.5)
  for (const x of [0, 1300]) d.add({ type: 'CIRCLE', center: pt(x, 0), radius: 200 });
  d.line(0, 1000, 1300, 1000);
  d.line(20000, 0, 22600, 0);
  d.long(1000, 1300, '');
  d.dim(createLinearDimension(d.doc, pt(20000, 0), pt(22600, 0), pt(20000, -300), { rotation: 0 }), '', { 144: 0.5 });
  const twist = Math.PI / 6;
  // 1:50은 비틀었고, 1:100은 앞에 1:50이었던 것을 바꾼 것이다
  const vp = (id: number, per: number, x: number, at: { x: number; y: number }, more = {}): string => d.view(id, per, { center: pt(x, 100), width: 90, height: 100, viewHeight: 100 * per, viewCenter: at, ...more });
  d.view(1, 1);
  vp(2, 50, 60, { x: 0, y: 0 }, { twistAngle: twist });
  vp(3, 100, 160, { x: 0, y: 0 });
  vp(4, 100, 260, { x: 20000, y: 0 });
  d.into = d.layout;
  const across = (x: number, per: number, long: number, turn = 0, more: Record<number, number | string> = {}, typed = '', y = 0, layer = '치수'): string => {
    const [c, s] = [Math.cos(turn) / per, Math.sin(turn) / per];
    const p = (u: number, v: number) => pt(x + u * c - v * s, 100 + u * s + v * c);
    return d.dim(createLinearDimension(d.doc, p(0, y), p(long, y), p(0, y - 500), { rotation: turn }), typed, more, layer);
  };
  const bare = across(60, 50, 1300, twist);
  const line = across(60, 50, 1300, twist, { 144: 1, 271: 1 }, '<> 확인', 1000);
  const stale = across(160, 100, 1300, 0, { 144: -50 });
  const detail = across(260, 100, 2600);
  const shut = across(160, 100, 1300, 0, {}, '', 1000, '잠금');
  // 맞는 것: 이미 맞춘 것, 종이의 선을 잰 것, 아무것도 없는 데, 손으로 적은 것, 상세도의 배율
  across(60, 50, 1300, twist, { 144: -50 });
  d.line(140, 60, 170, 60);
  d.dim(createLinearDimension(d.doc, pt(140, 60), pt(170, 60), pt(140, 55), { rotation: 0 }), '');
  across(160, 100, 900, 0, {}, '', -2000);
  across(60, 50, 1300, twist, {}, '1300');
  across(260, 100, 2600, 0, { 144: 50 });
  d.into = MODEL_SPACE;
  const { papers, dims } = readFacts(d.doc);
  expect([papers.map((x) => [x.at, x.was, x.shows]), dims]).toEqual([[[bare, '26', '1300'], [line, '26 확인', '1300 확인'], [stale, '650', '1300'], [detail, '26', '1300'], [shut, '13', '1300']], []]);
  const first = structuredClone(d.doc);
  const { lines, did, changes } = d.fix({ lfac: [bare, line, stale, detail, shut, 'FFFF'].map((at) => ({ at })) });
  expect([lines.map((l) => [l.place, l.after, l.why]), did.lfac.map((x) => x.to)]).toEqual([[['배치 1', '1300', undefined], ['배치 1', '1300 확인', undefined], ['배치 1', '1300', undefined], ['배치 1', '1300', undefined], ['배치 1', '1300', 'locked'], [null, '', 'gone']], [-50, -50, -100, -50]]);
  expect([readFacts(d.doc).papers.map((x) => x.at), (d.get(stale) as { measurement: number }).measurement]).toEqual([[shut], 1300]);
  const r = await checkEdited(first, d.doc, changes, { did, locked: false });
  expect([r.extra.length, r.other]).toEqual([0, 0]);
  // 맞춘 값이 파일에 없으면 안다
  const lost = structuredClone(first);
  expect((await checkEdited(first, lost, changes, { did, locked: false })).other).toBe(4);
});

it('글을 손으로 적었는데 배율도 뷰포트의 축척에 맞지 않는 배치 치수는 한 번에 고친다: 배율을 맞춘 뒤의 값으로 글을 되돌리고 곁의 글은 둔다(804차)', async () => {
  const d = new Plan();
  d.layer('잠금', { locked: true });
  for (const x of [0, 1300]) d.add({ type: 'CIRCLE', center: pt(x, 0), radius: 200 });
  d.long(1000, 1300, '');
  d.view(1, 1);
  d.view(2, 50, { center: pt(60, 100), width: 90, height: 100, viewHeight: 5000, viewCenter: { x: 0, y: 0 } });
  d.into = d.layout;
  const across = (typed: string, layer = '치수', more: Record<number, number | string> = {}): string => d.dim(createLinearDimension(d.doc, pt(60, 100), pt(86, 100), pt(60, 90), { rotation: 0 }), typed, more, layer);
  const wrong = across('1500 (확인)');
  const shut = across('1500', '잠금');
  // 배율은 맞고 글만 틀린 것, 글에 수가 둘인 것
  const only = across('1500', '치수', { 144: -50 });
  const many = across('1500 / 1600');
  d.into = MODEL_SPACE;
  const facts = readFacts(d.doc);
  expect([facts.papers, facts.dims.map((x) => [x.at, x.fix])]).toEqual([[], [[wrong, { span: [0, 4], shows: '1300 (확인)', to: -50 }], [shut, { span: [0, 4], shows: '1300', to: -50 }], [only, { span: [0, 4], shows: '1300' }], [many, { hold: 'many' }]]]);
  const first = structuredClone(d.doc);
  const { lines, did, changes } = d.fix({ dims: [wrong, shut, only], lfac: [{ at: wrong }, { at: shut }] });
  expect(lines.map((l) => [l.kind, l.before, l.after, l.why])).toEqual([['dim', '1500 (확인)', '1300 (확인)', undefined], ['dim', '1500', '1300', undefined], ['dim', '1500', '', 'paper']]);
  expect([did.dims, did.lfac, readFacts(d.doc).dims.map((x) => x.at), (d.get(wrong) as { text: string }).text]).toEqual([[wrong, only], [{ at: wrong, to: -50 }], [shut, many], '<> (확인)']);
  const r = await checkEdited(first, d.doc, changes, { did, locked: false });
  expect([r.extra.length, r.other]).toEqual([0, 0]);
  d.session.undo();
});

describe('겹친 객체', () => {
  it('다른 것이 가리키는 것을 남기고, 아니면 맨 위의 것을 남긴다. 사이를 채운 것이 가리게 되면 지우지 않는다', () => {
    const d = new Plan();
    const twice = (y: number, between?: () => void): [string, string] => {
      const a = d.line(0, y, 400, y);
      between?.();
      return [a, d.line(400, y, 0, y)];
    };
    const solid = (y: number) => () => void d.add({ type: 'SOLID', points: [pt(50, y - 5), pt(90, y - 5), pt(50, y + 5), pt(90, y + 5)] });
    const group = (name: string, ...h: string[]): void => d.session.commit({ label: 'G', ops: createGroupOps(d.doc, name, '', h, () => d.session.newHandle())!.ops });
    const [plain, covered, held, away, both] = [twice(0), twice(100, solid(100)), twice(200, solid(200)), twice(300, solid(900)), twice(400)];
    for (const [i, h] of [held[0], away[0], ...both].entries()) group(`묶음${i}`, h);
    // 딸린 자료가 있는 쪽을 남긴다
    const told = d.line(0, 500, 400, 500);
    d.session.commit({ label: 'X', ops: [{ kind: 'modify', block: MODEL_SPACE, before: d.get(told), after: { ...d.get(told), hyperlink: { url: 'a.test' } } as Entity }] });
    const bare = d.line(0, 500, 400, 500);
    const plan = dropPlan(d.doc, MODEL_SPACE, twinGroups(d.doc, d.doc.blocks.get(MODEL_SPACE)!.entities));
    expect(plan.drop.map((e) => e.handle)).toEqual([plain[0], covered[0], away[1], bare]);
    expect(plan.hold.map((x) => [x.e.handle, x.why])).toEqual([[held[1], 'covered'], [both[0], 'linked']]);
    // 모양의 길이 없는 것이 많아도 저마다 한 번만 적어 견준다: 전에는 앞의 것마다 다시 적어 5천 개에 1분이 걸렸다
    const many = new Plan();
    for (let i = 0; i < 60; i++) many.add({ type: 'SOLID', points: [pt(i, 0), pt(i + 0.5, 0), pt(i, 1), pt(i + 0.5, 1)] });
    const wrote = vi.spyOn(JSON, 'stringify');
    const none = twinGroups(many.doc, many.doc.blocks.get(MODEL_SPACE)!.entities);
    const times = wrote.mock.calls.length;
    wrote.mockRestore();
    expect([none, times < 200]).toEqual([[], true]);
  });
});

/** 도면층 0 · Defpoints · 표준에 없는 층이 든 도면 */
function layered() {
  const d = new Plan();
  d.layer('임시', { color: { aci: 3 } });
  d.layer('벽체', { color: { aci: 2 } });
  d.layer('꺼짐', { off: true });
  d.layer('빈층');
  d.layer('속층');
  const [v, w] = [d.view(2, 100, { frozenLayers: ['임시'] }), d.view(3, 100)];
  const door = d.block('문', () => {
    d.line(0, 0, 9, 0);
    d.add({ type: 'LINE', start: pt(0, 0), end: pt(0, 9), layer: '임시' });
  });
  const at = { door: door(), zero: d.line(0, 0, 50, 0), own: d.add({ type: 'LINE', start: pt(0, 5), end: pt(50, 5), layer: '임시', color: { aci: 5 } }), v, w };
  // 놓지 않은 블록과, 그 안에서만 쓰는 블록과 도면층
  d.block('속', () => void d.add({ type: 'LINE', start: pt(0, 0), end: pt(1, 1), layer: '속층' }));
  d.block('안씀', () => void d.add({ type: 'INSERT', block: '속', insert: pt(0, 0), scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] }));
  return { d, at };
}

describe('도면층', () => {
  it('바로 그린 도면층 0의 것과, 블록 안까지의 표준에 없는 층을 옮긴다. 따로 정한 색과 뷰포트의 동결은 따라가고, 보이던 것이 달라질 층으로는 옮기지 않는다', () => {
    const { d, at } = layered();
    const before = structuredClone({ blocks: d.doc.blocks, layers: d.doc.layers });
    const { lines, did } = d.fix({
      moves: [
        { from: '0', to: look('꺼짐'), space: MODEL_SPACE },
        { from: '0', to: look('벽체'), space: MODEL_SPACE },
        { from: '임시', to: look('벽체') },
        { from: '임시', to: look('A-NEW', { color: { aci: 6 }, linetype: 'DOT', dashes: { description: '. .', patternLength: 1, elements: [{ length: 0, flags: 0, scale: 1, rotation: 0, offset: { x: 0, y: 0 } }, { length: -1, flags: 0, scale: 1, rotation: 0, offset: { x: 0, y: 0 } }] } }) },
      ],
      lock: [at.v, at.w],
      unit: 6,
      empty: { layers: ['빈층', '속층', '벽체'], blocks: ['안씀', '속', '문'] },
    });
    expect(lines.map((l) => [l.kind, l.after, l.n, l.why])).toEqual([['lock', '', 1, undefined], ['lock', '', 1, undefined], ['zero', '꺼짐', 2, 'hidden'], ['zero', '벽체', 2, undefined], ['layer', '벽체', 0, 'viewport'], ['layer', 'A-NEW', 2, undefined], ['unit', '미터', 1, undefined], ['empty', '', 4, undefined], ['empty', '', 2, 'gone']]);
    // 블록 안의 도면층 0은 블록이 놓인 층을 따르는 것이라 그대로다
    expect(d.doc.blocks.get(tableKey('문'))!.entities.map((e) => e.layer)).toEqual(['0', 'A-NEW']);
    expect([d.get(at.door).layer, d.get(at.zero).layer, d.get(at.own).layer, d.get(at.own).color.aci]).toEqual(['벽체', '벽체', 'A-NEW', 5]);
    expect([(d.get(at.v) as ViewportEntity).frozenLayers, (d.get(at.w) as ViewportEntity).frozenLayers]).toEqual([['A-NEW'], []]);
    expect([d.doc.layers.has('임시'), d.doc.layers.has(tableKey('빈층')), d.doc.layers.has(tableKey('속층')), d.doc.layers.get('A-NEW')!.color.aci, d.doc.linetypes.has('DOT'), d.doc.header.get('$INSUNITS')]).toEqual([false, false, false, 6, true, 6]);
    expect(did.empty).toEqual({ layers: ['빈층', '속층'], blocks: ['안씀', '속'] });
    // 여러 단계지만 한 번에 되돌아간다
    expect(d.session.undoTop()!.group).toBe(7);
    d.session.undo();
    expect({ blocks: d.doc.blocks, layers: d.doc.layers }).toEqual(before);
  });

  it('글꼴은 그 자리의 것만 바꾼다: 보통 글꼴과 큰 글꼴, 글 안에서 부른 것. 모양 파일은 두고, 잠긴 도면층의 글은 말한다', () => {
    const d = new Plan();
    const style = { ...d.doc.textStyles.get('STANDARD')!, fontFamily: undefined };
    for (const [name, more] of Object.entries({ 가: { font: 'Lost' + '.SHX', bigFont: 'whgtxt.shx' }, 나: { font: 'txt', bigFont: 'lost.shx' }, 다: { font: 'lost.shx', flags: 1 } })) d.doc.textStyles.set(name, { ...style, name, handle: d.session.newHandle(), ...more } as never);
    d.layer('잠금', { locked: true });
    const [a, b] = [d.mtext('{\\Flost.shx,big.shx|c129;가}나', 0, 0), d.mtext('\\Flost.shx;다', 0, 50)];
    d.session.commit({ label: 'L', ops: [{ kind: 'modify', block: MODEL_SPACE, before: d.get(b), after: { ...d.get(b), layer: '잠금' } as Entity }] });
    const { lines } = d.fix({ fonts: [{ from: 'lost.shx', to: 'romans.shx' }] });
    expect(['가', '나', '다'].map((k) => [d.doc.textStyles.get(k)!.font, d.doc.textStyles.get(k)!.bigFont])).toEqual([['romans.shx', 'whgtxt.shx'], ['txt', 'romans.shx'], ['lost.shx', style.bigFont]]);
    expect([a, b].map((h) => (d.get(h) as { text: string }).text)).toEqual(['{\\Fromans.shx,big.shx|c129;가}나', '\\Flost.shx;다']);
    expect(lines.map((l) => [l.n, l.why])).toEqual([[3, undefined], [1, 'locked']]);
  });
});

it('고친 파일의 확인: 했다고 한 것 말고 하나라도 달라졌거나, 했다고 한 것이 되어 있지 않으면 안다', async () => {
  const job: Partial<FixJob> = { moves: [{ from: '임시', to: look('A-NEW') }, { from: '0', to: look('벽체'), space: MODEL_SPACE }], lock: ['*'], empty: { layers: ['빈층'], blocks: [] } };
  const run = async (spoil: (doc: CadDocument, at: ReturnType<typeof layered>['at']) => void): Promise<number> => {
    const { d, at } = layered();
    const first = structuredClone(d.doc);
    const { did, changes } = d.fix({ ...job, lock: [at.v] });
    spoil(d.doc, at);
    const r = await checkEdited(first, d.doc, changes, { did, locked: false });
    return r.extra.length + r.other;
  };
  const change = (more: object, which: 'own' | 'zero' | 'v') => (doc: CadDocument, at: ReturnType<typeof layered>['at']): void => {
    const list = doc.blocks.get(which === 'v' ? '*PAPER_SPACE' : MODEL_SPACE)!.entities;
    const i = list.findIndex((e) => e.handle === at[which]);
    doc.entityIndex.set(at[which], (list[i] = { ...list[i]!, ...more } as Entity));
  };
  expect(await run(() => {})).toBe(0);
  const spoiled = [
    change({ color: { aci: 1 } }, 'own'), change({ layer: '임시' }, 'own'), change({ end: pt(51, 0) }, 'zero'), change({ flags: 0 }, 'v'), change({ frozenLayers: [] }, 'v'),
    (doc: CadDocument) => void doc.blocks.get(MODEL_SPACE)!.entities.pop(), (doc: CadDocument) => void (doc.layers.get(tableKey('벽체'))!.color = { aci: 1 }), (doc: CadDocument) => void doc.layers.delete(tableKey('꺼짐')), (doc: CadDocument) => void doc.header.set('$INSUNITS', 1),
    (doc: CadDocument) => void (doc.textStyles.get('STANDARD')!.font = 'x.shx'),
  ];
  const seen: number[] = [];
  for (const s of spoiled) seen.push(await run(s));
  expect(seen.map((n) => n > 0)).toEqual(spoiled.map(() => true));
});

describe('여러 도면', () => {
  let scope: { onmessage(ev: { data: ToWorker }): Promise<void>; postMessage(m: FromWorker): void };
  class Bridge {
    onmessage?: (ev: { data: FromWorker }) => void;
    constructor() {
      scope.postMessage = (m) => queueMicrotask(() => this.onmessage?.({ data: m }));
    }
    postMessage(m: ToWorker): void {
      queueMicrotask(() => void scope.onmessage({ data: m }));
    }
    terminate(): void {}
  }
  const stub = (): void => {
    vi.stubGlobal('self', scope);
    vi.stubGlobal('Worker', Bridge);
    vi.stubGlobal('fetch', () => Promise.reject(new Error('offline')));
  };
  beforeAll(async () => {
    scope = { postMessage: () => {} } as unknown as typeof scope;
    stub();
    await import('../src/worker/engine.worker');
  });
  beforeEach(stub);
  afterAll(() => vi.unstubAllGlobals());
  const file = (name: string, doc: CadDocument) => {
    const data = writeDwg(doc, { version: 'AC1027' }).data;
    return { name, folder: '', size: data.length, arrayBuffer: async () => data.slice().buffer as ArrayBuffer };
  };
  const only = (set: CheckSet, kind: string, name = ''): Finding => set.findings.find((f) => f.kind === kind && (!name || f.file!.file.name === name))!;
  const brief = (set: CheckSet): string[] => set.findings.map((f) => ((r) => `${f.file!.file.name} ${f.kind} ${f.name}${r ? ` → ${remedyText(f, r, say, fill)}` : ''}`)(remedyOf(set, f)));

  it('고른 것만 새 파일로 고치고 다시 점검해 남은 것을 보인다. 처음 파일은 그대로이고, 그대로 두기로 한 것은 고친 파일에서도 접히고 그 객체가 바뀌면 다시 나온다', async () => {
    const [a, b] = [new Plan(), new Plan()];
    for (const d of [a, b]) for (const l of ['치수', '벽체']) d.layer(l);
    a.doc.header.set('$FINGERPRINTGUID', '{11111111-2222-3333-4444-555555555555}');
    const [bad, left] = [a.long(0, 4900, '5000 (마감)'), a.long(-1000, 1200, '1300')];
    a.line(0, 0, 9, 0);
    a.layer('임시');
    a.add({ type: 'LINE', start: pt(0, 50), end: pt(9, 50), layer: '임시' });
    b.long(0, 900, '950');
    const set = new CheckSet(new EngineClient('fonts/'));
    let kept: Kept = {};
    set.onKeep = (_, now) => void (kept = now);
    const std = new Plan();
    for (const l of ['치수', '벽체', '가구']) std.layer(l, l === '가구' ? { color: { aci: 30 } } : {});
    await set.setStandard(file('표준.dws', std.doc));
    set.add([file('a.dwg', a.doc), file('b.dwg', b.doc)], []);
    await set.run();
    expect(brief(set)).toEqual(['a.dwg dim  → 4900 (마감)', 'a.dwg dim  → 1200', 'a.dwg zero 0 → 「고치기」에서 옮길 도면층을 고르십시오', 'a.dwg layer 임시 → 「고치기」에서 옮길 도면층을 고르십시오', 'b.dwg dim  → 900']);
    // 고칠 수 없는 것은 골라도 할 일에 들지 않는다
    set.choose([only(set, 'zero')], true);
    expect(set.ready()).toEqual([]);
    set.to.layers.set(tableKey('임시'), '가구');
    set.choose([only(set, 'dim'), only(set, 'layer')], true);
    set.keep(set.findings.find((f) => f.mine === '1300')!, true);
    expect([set.ready().map((f) => f.file.name), set.folded.map((f) => f.mine), Object.keys(kept)]).toEqual([['a.dwg'], ['1300'], ['{11111111-2222-3333-4444-555555555555}']]);
    await set.fix();
    const f = set.files[0]!;
    expect([f.refused, f.failure, set.made().map((x) => x.file.name), brief(set), set.folded.map((x) => x.mine)]).toEqual([undefined, undefined, ['a.dwg'], ['a.dwg zero 0 → 「고치기」에서 옮길 도면층을 고르십시오', 'b.dwg dim  → 900'], ['1300']]);
    const got = readCadFile(new Uint8Array(await f.out!.arrayBuffer()), 'a.dwg');
    expect([(got.entityIndex.get(bad) as { text: string }).text, (got.entityIndex.get(left) as { text: string }).text, got.layers.has('임시'), got.layers.get(tableKey('가구'))!.color.aci]).toEqual(['<> (마감)', '1300', false, 30]);
    expect(fixSheet(set, say, fill, () => []).rows.map((r) => r.slice(1))).toEqual([['모형', '치수의 글이 실제와 다름', '5000 (마감) → 4900 (마감)', '5000 (마감)', '4900 (마감)', '1', '고침'], ['', '표준에 없는 도면층', '임시 → 가구 · 객체 1개', '임시', '가구', '1', '고침']]);
    // 이어서 더 고칠 수 있고, 처음 파일로 돌아갈 수 있다
    set.to.zero = '벽체';
    set.choose([only(set, 'zero')], true);
    await set.fix();
    expect([brief(set), f.log.length]).toEqual([['b.dwg dim  → 900'], 3]);
    set.revert();
    expect([set.made(), f.log, brief(set).length]).toEqual([[], [], 4]);

    // 다시 열어도 접힌다. 이름을 바꿔 저장해도 같은 파일이다. 치수를 늘이면 다시 나온다
    const again = async (name: string, doc: CadDocument, more: string[] = []): Promise<[number, string[]]> => {
      const s = new CheckSet(new EngineClient('fonts/'));
      s.kept = JSON.parse(JSON.stringify(kept)) as Kept;
      s.add([file(name, doc), ...more.map((n) => file(n, doc))], []);
      await s.run();
      return [s.folded.length, s.findings.filter((x) => x.kind === 'dim').map((x) => `${x.file!.file.name} ${x.mine}`)];
    };
    expect(await again('a_고침.dwg', a.doc)).toEqual([1, ['a_고침.dwg 5000 (마감)']]);
    // 베껴 만든 도면은 지문이 같다: 함께 넣으면 이름이 같은 것만 접는다
    expect(await again('a.dwg', a.doc, ['b.dwg'])).toEqual([1, ['a.dwg 5000 (마감)', 'b.dwg 5000 (마감)', 'b.dwg 1300']]);
    const e = a.get(left) as Extract<Entity, { type: 'DIMENSION' }>;
    a.session.commit({ label: 'S', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, defPoint3: { ...e.defPoint3, x: 1250 } } as Entity }] });
    expect((await again('a.dwg', a.doc))[0]).toBe(0);
  });

  it('열린 도면은 점검한 뒤 고쳤으면 다시 보고, 그대로인 것만 고친다', async () => {
    const d = new Plan();
    d.layer('치수');
    const [one, two] = [d.long(0, 4900, '5000'), d.long(-1000, 1200, '1300')];
    let gen = 1;
    const asked: FixJob[] = [];
    const set = new CheckSet({ cancel: () => true, batch: () => Promise.reject(new Error('부르지 않음')), check: async () => readFacts(d.doc) } as never);
    set.add([{ ...file('열림.dwg', d.doc), live: { stamp: () => gen, fix: async (job) => (asked.push(job), gen++, d.fix(job).lines), words: async () => null as never, put: async () => [] } }], []);
    await set.run();
    set.choose(set.findings.filter((f) => f.kind === 'dim'), true);
    // 창을 둔 채 치수 하나를 고쳤다
    d.fix({ dims: [two] });
    gen++;
    expect(set.stale(set.files[0]!)).toBe(true);
    await set.fix();
    expect([asked.map((j) => j.dims), set.findings.filter((f) => f.kind === 'dim'), set.made(), set.files[0]!.log.length, set.stale(set.files[0]!)]).toEqual([[[one]], [], [], 1, false]);
  });
});

it('단위: 셋 가운데 둘이 넘게 같을 때 적지 않은 도면은 맞추고, 다른 단위를 적은 도면은 사람이 본다. R12는 적을 데가 없어 세지 않는다', async () => {
  const of = (unit: number, version = 'AC1032') => ({ ...readFacts(new Plan().doc), unit, source: { format: 'dxf' as const, version, binary: false } });
  const units: Record<string, ReturnType<typeof of>> = { 'a.dxf': of(4), 'b.dxf': of(4), 'c.dxf': of(4), 'd.dxf': of(0), 'e.dxf': of(6), 'f.dxf': of(0, 'AC1009') };
  const told = async (names: string[]): Promise<string[]> => {
    const set = new CheckSet({ cancel: () => true, check: async (n: string) => units[n]! } as never);
    set.add(names.map((name) => ({ name, folder: '', size: 1, arrayBuffer: async () => new ArrayBuffer(1) })), []);
    await set.run();
    return set.findings.filter((f) => f.kind === 'unit').map((f) => `${f.file!.file.name} ${f.mine}/${f.other} ${remedyText(f, remedyOf(set, f)!, say, fill)}`);
  };
  expect(await told(['a.dxf', 'b.dxf', 'c.dxf', 'd.dxf', 'f.dxf'])).toEqual(['d.dxf 0/4 단위만 적고 객체의 크기는 그대로 둠']);
  expect(await told(['a.dxf', 'b.dxf', 'e.dxf'])).toEqual(['e.dxf 6/4 고칠 수 없음: 그 단위로 그린 도면일 수 있음']);
  expect(await told(['a.dxf', 'd.dxf', 'e.dxf', 'f.dxf'])).toEqual([]);
});

it('도면층의 정의: 외부 참조의 것은 빼고, 뷰포트마다의 동결을 적는다', () => {
  const { d, at } = layered();
  d.layer('배경|벽', { flags: 48 });
  const looks = layerLooks(d.doc);
  expect([looks.has(tableKey('배경|벽')), looks.get('임시')!.frozenIn, looks.get(tableKey('꺼짐'))!.off]).toEqual([false, [at.v], true]);
});
