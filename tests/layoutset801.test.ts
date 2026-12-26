/**
 * 801차: 배치 한꺼번에 만들기(LAYOUTSET)의 셈 — 틀의 글의 꼴(edit/layoutset/frame.ts), 자리의 셈(regions.ts), 만들기와 볼 것(make.ts), 기억한 틀(app/layoutframes.ts), 장의 차례(app/layoutset.ts).
 * 답은 모두 손으로 적은 것이다. 무작위로 지은 도면으로 견준 것은 CHANGELOG에 있다
 */
import { expect, it } from 'vitest';
import type { DocState } from '../src/app/docstate';
import { layoutTemplateDocument } from '../src/app/layoutcmds-file';
import { placeFrame } from '../src/app/layoutframes';
import { LayoutPlan, titleIn } from '../src/app/layoutset';
import { finalizeDocument } from '../src/core/finalize';
import { type CadDocument, type InsertEntity, type TextEntity, type ViewportEntity, tableKey } from '../src/core/model';
import { packLw } from '../src/core/lwpoly';
import { fillWords, frameLayouts, hasWords, inEnglish, laterNumber, layoutName, readFrame } from '../src/edit/layoutset/frame';
import { type LayoutJob, Scout, layersFor, makeLayouts, shownRegions } from '../src/edit/layoutset/make';
import { type Corners, cornersOf, fitting, rectCorners, rectangle, repeated, shapeOf, viewRegions } from '../src/edit/layoutset/regions';
import { ScaleIndex, annoState, makeAnnotative } from '../src/edit/annoscale';
import { LayerStateWriter, captureLayerState } from '../src/edit/layerstate/store';
import { EditSession } from '../src/edit/session';
import { writeDwg } from '../src/io/dwg/index';
import { readCadFile } from '../src/io/index';
import { TextEngine } from '../src/text/layout';
import { LayoutDoc } from './layoutsheet';

const text = new TextEngine(null);
const round = (c: Corners, k = 1e4): number[] => c.flatMap((p) => [Math.round(p.x * k) / k, Math.round(p.y * k) / k]);
const frameOf = (doc: CadDocument) => readFrame(doc, frameLayouts(doc)[0]!);
const region = (corners: Corners, name: string, denom: number, more: object = {}) => ({ corners, name, denom, off: '', state: '', ...more });

it('틀의 글에서 번호 · 이름 · 축척 · 날짜가 적힌 데만 꼴로 바꾸고, 다른 수와 글은 그대로 둔다', () => {
  const table: [string, string][] = [
    ['1층 평면도 SCALE 1/100', '{이름} SCALE {축척}'], ['A1:1/100, A3:1/200', 'A1:{축척}, A3:{축척x2}'], ['① 1층 평면도', '① {이름}'], ['A-109 1층 평면도', '{번호} {이름}'], ['가구 1층 평면도', '가구 1층 평면도'], ['1/20', '1/20'], ['콘크리트 1:3:6 배합', '콘크리트 1:3:6 배합'],
  ];
  const d = new LayoutDoc().frame([[10, 30, 410, 290]], 100);
  d.into = d.layout;
  const at = table.map(([t]) => d.text(t, 20, 20));
  finalizeDocument(d.doc);
  const f = frameOf(d.doc);
  const pattern = (h: string): string => f.texts.find((t) => t.at === h)!.pattern;
  expect(at.map(pattern)).toEqual(table.map((t) => t[1]));
  expect([[0, 1, 2, 3, 4].map((i) => pattern(`${d.title}:${i}`)), pattern(d.caps[0]!), f.number, f.name, f.inked]).toEqual([['{번호}', '{이름}', '{축척}', '{날짜.}', '3'], '{이름}  S={축척:}', 'A-109', '1층 평면도', ['뷰포트']]);
  const v = { number: 'A-1', name: '옥상', denoms: [50, 0.5, 50], date: '2026-12-26', nth: 2, total: 9, spot: 1 };
  expect([fillWords('{번호}|{name}|{축척}|{축척x2:}|{날짜/}|{차례}/{장수}|{모름}', v), inEnglish('{이름} {축척x2:} {모름}'), hasWords('상세 {모름}')]).toEqual(['A-1|옥상|1/50, 2/1|1:100, 1:1|2026/12/26|2/9|{모름}', '{name} {scalex2:} {모름}', false]);
  expect([laterNumber('A-099', 1), laterNumber('A-101a', 2), laterNumber('A', 1), layoutName(' 1층/평면:  "A" ')]).toEqual(['A-100', 'A-103a', 'A2', '1층_평면_ _A_']);
});

it('돌린 네모와 되풀이한 네모의 귀, 이름 있는 뷰의 네모, 들어가는 축척을 셈한다', () => {
  const at = cornersOf({ w: 40, h: 20, angle: Math.PI / 2, cx: 0, cy: 0 });
  expect([round(at), shapeOf(at).angle === Math.PI / 2]).toEqual([[10, -20, 10, 20, -10, 20, -10, -20], true]);
  // 돌린 자리의 가로는 도면의 세로다: 둘째 줄은 오른쪽으로 간다
  expect(repeated(at, 2, 2, 50, 30).map((c) => round(c).slice(0, 2))).toEqual([[10, -20], [10, 30], [40, -20], [40, 30]]);
  expect([round(rectangle([{ x: 5, y: 5 }, { x: 0, y: 5 }, { x: 0, y: 0 }, { x: 5, y: 0 }])!), rectangle([{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 6, y: 5 }, { x: 0, y: 5 }])]).toEqual([[0, 0, 5, 0, 5, 5, 0, 5], null]);
  const { doc } = new LayoutDoc();
  const view = { handle: 'A', flags: 0, width: 40, height: 20, viewDirection: { x: 0, y: 0, z: 1 }, viewTarget: { x: 100, y: 0, z: 0 } };
  for (const v of [{ ...view, name: '돌린 뷰', center: { x: 0, y: -7 }, twist: -Math.PI / 2 }, { ...view, name: '옆에서', center: { x: 0, y: 0 }, twist: 0, viewDirection: { x: 1, y: 0, z: 0 } }]) doc.views.set(tableKey(v.name), v as never);
  expect(viewRegions(doc).map((v) => [v.name, round(v.corners)])).toEqual([['돌린 뷰', [117, -20, 117, 20, 97, 20, 97, -20]]]);
  expect([fitting(doc, shapeOf(rectCorners(0, 0, 30000, 10000)), [0, 0, 400, 260], 1), fitting(doc, shapeOf(rectCorners(0, 0, 30000, 10000)), [0, 0, 400, 260], 1, 120)]).toEqual([75, 120]);
});

/** 상세 셋: 하나는 돌려 그렸고, 뷰포트 둘인 틀에 앉힌다 */
function details(): { d: LayoutDoc; job: LayoutJob } {
  const d = new LayoutDoc();
  for (const l of ['가구', '평면|가구', '평면|벽']) d.layer(l);
  d.layer('뷰포트', { plot: true });
  d.frame([[10, 40, 200, 290], [210, 40, 410, 290]], 20, ['가구']);
  d.line(0, 0, 5000, 5000);
  finalizeDocument(d.doc);
  const turned = cornersOf({ w: 3000, h: 1000, angle: 0.4, cx: 4.5e6, cy: 2e6 });
  const sheets = [
    { layout: 'A-110 상세도', number: 'A-110', name: '상세도', regions: [region(rectCorners(0, 0, 1000, 2000), '창호', 10), region(turned, '난간', 25, { off: '*|가구' })] },
    { layout: 'A-111 상세도', number: 'A-111', name: '상세도', regions: [region(rectCorners(5000, 0, 6000, 500), '문턱', 5), null] },
  ];
  const patterns = Object.fromEntries(frameOf(d.doc).texts.filter((t) => t.pattern !== t.text).map((t) => [t.at, t.pattern]));
  return { d, job: { frame: '배치 1', patterns, sheets, shrink: true, hide: true, date: '2026-12-26', drop: false } };
}

it('배치마다 고른 네모를 그 축척으로 바로 세워 담고, 글 · 도면층 · 잠금 · 주석 축척을 맞추며, 남는 뷰포트와 그 제목은 빼고, 한 번에 되돌아간다', () => {
  const { d, job } = details();
  const { doc } = d;
  const session = new EditSession(doc, () => {});
  const flat = (): string => JSON.stringify([[...doc.blocks], doc.layouts, [...doc.layers], [...doc.objects]], (_, v: unknown) => (v instanceof Map ? [...v] : v));
  const before = flat();
  expect(makeLayouts(doc, session, job, text, 7)).toEqual({ names: ['A-110 상세도', 'A-111 상세도'], scales: ['1:25'], layer: 'VIEWPORT', annotated: 0 });
  const back = readCadFile(writeDwg(doc, { version: 'AC1032' }).data, 'a.dwg');
  const [one, two] = job.sheets.map((s) => shownRegions(back, s.layout));
  expect([...one!, ...two!].map((v) => [round(v.corners, 1e3), v.denom, v.frozen, v.locked, v.layer])).toEqual([
    [round(job.sheets[0]!.regions[0]!.corners, 1e3), 10, ['가구'], true, 'VIEWPORT'],
    [round(job.sheets[0]!.regions[1]!.corners, 1e3), 25, ['가구', '평면|가구'], true, 'VIEWPORT'],
    [round(job.sheets[1]!.regions[0]!.corners, 1e3), 5, ['가구'], true, 'VIEWPORT'],
  ]);
  const words = (name: string): string[] => {
    const l = back.layouts.find((x) => x.name === name)!;
    return back.blocks.get(tableKey(l.blockName))!.entities.flatMap((e) => (e.type === 'TEXT' ? [e.text] : e.type === 'INSERT' ? (e as InsertEntity).attribs.map((a) => a.text) : []));
  };
  expect(['배치 1', 'A-110 상세도', 'A-111 상세도'].map(words)).toEqual([
    ['상세 1/20', '상세 1/20', 'A-109', '1층 평면도', '1/20', '2025.01.05', '3'],
    ['상세 1/10', '상세 1/25', 'A-110', '상세도', '1/10, 1/25', '2026.12.26', '3'],
    ['상세 1/5', 'A-111', '상세도', '1/5', '2026.12.26', '3'],
  ]);
  expect([back.layers.get('VIEWPORT')!.plot, doc.layouts.map((l) => l.tabOrder)]).toEqual([false, [0, 1, 2, 3]]);
  session.undo();
  expect(flat() === before).toBe(true);
});

it('넘치는 축척 · 이미 배치에 든 자리 · 다른 축척의 치수 · 없는 도면층을 말하고, 도면층 상태에서 끈 것을 뷰포트에서 끈다', () => {
  const { d, job } = details();
  const { doc } = d;
  const dim = { type: 'DIMENSION', dimType: 0, dimStyle: 'Standard', text: '', defPoint: { x: 0, y: 0, z: 0 }, textMid: { x: 500, y: 500, z: 0 }, defPoint2: { x: 0, y: 0, z: 0 }, defPoint3: { x: 9, y: 0, z: 0 }, rotation: 0 };
  d.add({ ...dim, overrides: { 40: 100, 140: 2.5 } });
  d.add({ ...dim, overrides: { 40: 1, 140: 25 } });
  d.add({ ...dim, overrides: { 40: 1, 140: 5 } });
  makeLayouts(doc, d.session, job, text, 7);
  const frame = readFrame(doc, doc.layouts.find((l) => l.name === '배치 1')!);
  const scout = new Scout(doc);
  const own = job.sheets[0]!.regions[0]!;
  const { layers, ...note } = scout.note(frame, 0, { ...own, off: '없음*, *|벽' });
  expect([note, layers]).toEqual([{ fits: true, best: 10, seen: ['A-110 상세도'], dims: [{ scale: 100, n: 1, mm: 25 }, { scale: 1, n: 1, mm: 0.5 }], anno: 0, unlisted: false }, { frozen: ['가구', '평면|벽'], missing: ['없음*'], dark: [] }]);
  const wide = scout.note(frame, 0, region(rectCorners(1e5, 0, 1e5 + 5000, 100), '긴 것', 20));
  expect([wide.fits, wide.best, wide.seen, scout.note(frame, 0, region(rectCorners(1e5, 0, 1e5 + 50, 10), '작은 것', 33)).unlisted]).toEqual([false, 30, [], true]);
  expect(layersFor(doc, [], { off: '', state: '없는 상태' }).missing).toEqual(['없는 상태']);
  // 상태에서 끈 것은 이 뷰포트에서만 동결하고, 상태에서는 켜졌는데 지금 꺼진 것은 배치에도 보이지 않는다고 말한다
  const set = (name: string, more: object): void => void doc.layers.set(tableKey(name), { ...doc.layers.get(tableKey(name))!, ...more });
  set('가구', { off: true });
  const w = new LayerStateWriter(doc, () => d.session.newHandle());
  w.put(captureLayerState(doc, { name: '천장도' }));
  d.session.commit({ label: 'S', ops: w.finish() });
  set('가구', { off: false });
  set('평면|벽', { frozen: true });
  expect(layersFor(doc, ['평면|가구'], { off: '', state: '천장도' })).toEqual({ frozen: ['가구'], missing: [], dark: ['평면|벽'] });
});

it('새 축척의 표현이 없는 주석 문자의 수를 말하고, 그 축척을 더한 것은 세지 않는다', () => {
  const { d } = details();
  const { doc } = d;
  const h = d.text('주석', 100, 100, { h: 2.5 });
  const env = { doc, alloc: () => d.session.newHandle(), idx: new ScaleIndex(doc) };
  const e = doc.entityIndex.get(h)!;
  const r = makeAnnotative(env, e, '1:10');
  d.session.commit({ label: 'A', ops: [...r.ops, { kind: 'modify', block: '*MODEL_SPACE', before: e, after: r.entity }] });
  const [scout, frame] = [new Scout(doc), frameOf(doc)];
  const at = rectCorners(0, 0, 1000, 1000);
  expect([10, 20, 25].map((denom) => ((n) => [n.anno, n.unlisted])(scout.note(frame, 0, region(at, 'x', denom))))).toEqual([[0, false], [1, false], [1, true]]);
  // 고르면 자리 안의 것에만 그 축척의 표현을 더하고, 한 번에 되돌아간다(807차)
  const session = new EditSession(doc, () => {});
  const seen = (): string[] => [...annoState(doc, doc.entityIndex.get(h)!, new ScaleIndex(doc))!.byScale.keys()].sort();
  const sheet = (name: string, c: Corners) => ({ layout: name, number: '', name, regions: [region(c, name, 20)] });
  const job: LayoutJob = { frame: frameLayouts(doc)[0]!.name, patterns: {}, sheets: [sheet('가', at), sheet('나', rectCorners(5000, 0, 6000, 1000))], shrink: true, hide: false, date: '', drop: false };
  const was = seen();
  expect([makeLayouts(doc, session, job, text, 1).annotated, seen()]).toEqual([0, was]);
  session.undo();
  expect([makeLayouts(doc, session, { ...job, annotate: true }, text, 2).annotated, seen()]).toEqual([1, [...was, '1:20'].sort()]);
  expect(new Scout(doc).note(frame, 0, region(at, 'x', 20)).anno).toBe(0);
  session.undo();
  expect(seen()).toEqual(was);
});

it('자리의 이름은 안과 바로 아래에서 홀로 큰 글이고, 비슷하게 큰 글이 여럿이면 짐작하지 않는다', () => {
  const d = new LayoutDoc();
  const at = rectCorners(0, 0, 3000, 2000);
  for (const [t, x, y, h] of [['거실', 500, 500, 100], ['주방', 1500, 500, 100]] as const) d.text(t, x, y, { h });
  const was = titleIn(stateOf(d), at);
  d.mtext('{\\C1;1층} 평면도\\PS=1/100', 900, -300, { h: 150 });
  d.text('먼 제목', 900, -900, { h: 900 });
  expect([was, titleIn(stateOf(d), at)]).toEqual(['', '1층 평면도']);
});

const stateOf = (d: LayoutDoc): DocState => ({ doc: d.doc, session: d.session, gen: 0, saveName: '가.dwg', scenes: new Map(), layers: new Map(), selection: new Set() }) as unknown as DocState;

it('번호는 도면에 없는 것부터 이어지고, 손으로 고친 이름은 자리를 옮겨도 따라가며, 만든 자리는 다시 만들지 않는다', () => {
  const { d } = details();
  const st = stateOf(d);
  const plan = new LayoutPlan(st);
  plan.add([rectCorners(0, 0, 3000, 2000), rectCorners(5000, 0, 8000, 2000), rectCorners(0, 5000, 3000, 7000)].map((corners, i) => ({ corners, name: `상세 ${i + 1}` })));
  const told = (): string[] => plan.sheets().map((s) => `${s.layout}|${s.number}|${s.name}|${s.rows.map((r) => r?.denom ?? '-').join()}${s.twice ? '!' : ''}`);
  expect(told()).toEqual(['A-110 상세 1 · 상세 2|A-110|상세 1 · 상세 2|20,20', 'A-111 상세 3|A-111|상세 3|20,-']);
  plan.per = 1;
  plan.type(3, { name: '옥상', number: 'A-109' });
  plan.move(3, -1);
  expect(told()).toEqual(['A-110 상세 1|A-110|상세 1|20,-', 'A-109 옥상|A-109|옥상|20,-!', 'A-112 상세 2|A-112|상세 2|20,-']);
  plan.rows[0]!.denom = 10;
  expect(plan.blocked().map((r) => r.name)).toEqual(['상세 1']);
  plan.rows[0]!.over = true;
  expect([plan.blocked(), plan.make({ text }).names, plan.sheets()]).toEqual([[], ['A-110 상세 1', 'A-109 옥상', 'A-112 상세 2'], []]);
  st.gen++;
  expect(plan.firstNumber()).toBe('A-111');
});

it('기억한 틀을 다른 도면에 넣으면 그 도면에 있는 도면층만 뷰포트에서 끄고, 만든 뒤 틀 배치를 지울 수 있다', () => {
  const src = details().d;
  const file = readCadFile(writeDwg(layoutTemplateDocument(src.doc, '배치 1'), { version: 'AC1032' }).data, '틀.dwg');
  const d = new LayoutDoc();
  d.layer('평면|벽');
  const st = stateOf(d);
  const name = placeFrame(st, file, { frozen: [['평면|벽', '가구'], []] })!;
  const lay = d.doc.layouts.find((l) => l.name === name)!;
  const frame = readFrame(d.doc, lay);
  expect([name, frame.slots.map((s) => s.frozen), frame.texts.map((t) => t.pattern)]).toEqual(['배치 1 (2)', [['평면|벽'], []], ['상세 {축척}', '상세 {축척}', '{번호}', '{이름}', '{축척}', '{날짜.}', '3']]);
  makeLayouts(d.doc, d.session, { frame: name, patterns: {}, sheets: [{ layout: 'X', number: '', name: '', regions: [region(rectCorners(0, 0, 100, 100), 'x', 1), null] }], shrink: true, hide: false, date: '', drop: true }, text, 3);
  expect([d.doc.layouts.map((l) => l.name), d.doc.blocks.has(tableKey(lay.blockName))]).toEqual([['Model', '배치 1', 'X'], false]);
});

it('잘라 낸 뷰포트는 크기를 두고 제 배치의 경계를 따르며, 앞뒤 자르기 · 비틀기 · 대상점은 틀의 것을 잇지 않는다', () => {
  const { d, job } = details();
  const { doc } = d;
  d.into = d.layout;
  const clip = d.add({ type: 'LWPOLYLINE', ...packLw([[10, 40], [200, 40], [100, 290]].map(([x, y]) => ({ x: x!, y: y!, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true, plinegen: false, constantWidth: 0, elevation: 0 });
  Object.assign(doc.entityIndex.get(d.slots[0]!) as ViewportEntity, { clipBoundary: clip, flags: 0x10000 | 32864 | 7, twistAngle: 1, viewTarget: { x: 7, y: 7, z: 7 } });
  makeLayouts(doc, d.session, job, text, 7);
  const made = doc.blocks.get(tableKey(doc.layouts.find((l) => l.name === 'A-110 상세도')!.blockName))!.entities;
  const v = made.find((e) => e.type === 'VIEWPORT' && e.id === 2) as ViewportEntity;
  const own = made.find((e) => e.type === 'LWPOLYLINE')!;
  expect([v.width, v.height, v.clipBoundary === own.handle && own.handle !== clip, v.flags & 0x1001f, v.twistAngle, v.viewTarget, v.viewCenter]).toEqual([190, 250, true, 0x10000, 0, { x: 0, y: 0, z: 0 }, { x: 500, y: 1000 }]);
  const cap = made.filter((e): e is TextEntity => e.type === 'TEXT').map((e) => e.text);
  expect(cap).toEqual(['상세 1/10', '상세 1/25']);
});
