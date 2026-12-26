/** 793차: 여러 도면 점검(CHECKSET)의 셈 — 손으로 적은 치수, 도면 하나에서 읽는 것, 묶음으로 견주는 것, 그림에 놓는 번호 */
import { describe, expect, it } from 'vitest';
import { CheckSet, type Finding, findingSheet, findingText, missingNumbers, notesOf, scaleText, scalesIn } from '../src/app/checkset';
import { fillWith } from '../src/app/checksetpdf';
import { type CadDocument, type Entity, MODEL_SPACE, PAPER_SPACE, entityDefaults, tableKey } from '../src/core/model';
import { createNewDocument } from '../src/core/newdoc';
import { dstyleXData } from '../src/edit/annot/override';
import { type Actual, judge } from '../src/edit/check/dimtext';
import { type DrawingFacts, readFacts } from '../src/edit/check/facts';
import { checkSheets } from '../src/edit/check/sheet';
import { createLinearDimension, createRadialDimension } from '../src/edit/dim';
import { newViewport } from '../src/edit/filecmds/layoutgeom';
import { packBoxes } from '../src/render/displaylist';
import { buildSpace } from '../src/render/build';
import { TextEngine } from '../src/text/layout';
import { EngineError } from '../src/app/engine';
import { NONE } from './nofacts';

const L = (v: number, more: Partial<Actual> = {}): Actual => ({ kind: 'length', values: [v], mm: [v], dec: 0, fraction: false, inches: false, round: 0, metric: true, ...more });
const inch = (v: number): Actual => L(v, { mm: [v * 25.4], dec: 4, fraction: true, inches: true, metric: false });
const deg = (v: number): Actual => L(v, { kind: 'angle', mm: [], metric: false });
const R = L(500, { kind: 'radius' });
const D = L(20, { kind: 'diameter' });
const ALT = { alt: { value: 47.244, dec: 2 } };

describe('손으로 적은 치수의 글(793차)', () => {
  it('적힌 수가 실제 값과 맞는지, 다른지, 견줄 수 없는지', () => {
    const same: [string, Actual][] = [
      ['1200', L(1200)], ['W=1200', L(1200)], ['1200\n(마감)', L(1200)], ['1,200', L(1200)], ['1200,5', L(1200.5, { dec: 1 })], ['1200', L(1200.4)], ['1200.0', L(1200.4)], ['1205', L(1203, { round: 5 })],
      ['4@300=1200', L(1200)], ['300x4', L(1200)], ['4-300', L(1200)], ['900+300', L(1200)], ['150+4x450+150', L(2100)], ['HD13@200', L(200)], ['1200±5', L(1200)], ['1200⟦+5¦-3⟧', L(1200)], ['⟦1205¦1195⟧', L(1200)], ['1195~1205', L(1200)],
      ['1200 이상', L(1250)], ['MIN 1200', L(1300)], ['1500 MAX', L(1200)], ['약 1200', L(1230)], ['1.2m', L(1200)], ['120cm', L(1200)], ['+3.500', L(3500)], ['1200', L(1.2, { mm: [1200], dec: 3 })], ['1200 [47.24]', L(1200, ALT)],
      ['3\'-11 1/4"', inch(47.25)], ["4'", inch(48)], ['3/4"', inch(0.75)], ['4\'-3 1/16"', inch(51.09)], ['R500', R], ['∅1000', R], ['4-∅20', D], ['R10', D], ['45°', deg(44.6)], ["45°30'", deg(45.5)], ['45도', deg(45)], ['12T', L(12)],
    ];
    const off: [string, Actual][] = [
      ['1250', L(1200)], ['1,250', L(1200)], ['1201', L(1200)], ['1200.0', L(1200.4, { dec: 1 })], ['1210', L(1203, { round: 5 })], ['4@300=1250', L(1200)], ['4@310', L(1200)], ['1250±5', L(1200)], ['1200±5', L(1204)], ['⟦1195¦1190⟧', L(1200)], ['1281~1291', L(1236, { mm: [1236, 1.236] })],
      ['1200 이상', L(1150)], ['1000 이하', L(1200, { values: [1200, 12] })], ['약 1200', L(1300)], ['1.3m', L(1200)], ['EL -1.250', L(1200)], ['W1 650', L(0.6, { mm: [600], dec: 3 })], ['1200 [50]', L(1200, ALT)], ['1250 [47.24]', L(1200, ALT)],
      ['4\'-0"', inch(47.25)], ['4\'-3 1/2"', inch(51.25)], ['R550', R], ['∅500', R], ['4-∅22', D], ['R20', D], ['46°', deg(45)], ["45°30'", deg(45)], ['１２５０', L(1200)], ['THK12', L(15)],
    ];
    const mute: [string, Actual][] = [['가변', L(1200)], ['EQ', L(1200)], ['W1', L(1200)], ['3 EQ', L(1200)], ['1:2', L(1200)], ['2%', L(1200)], ['1/100', L(1200)], ['L/2', L(1200)], ['2등분', L(1200)], ['12.5m²', L(1200)], ['1200mm', deg(45)]];
    const wrong = [[same, 'same'], [off, 'off'], [mute, 'mute']].flatMap(([list, want]) => (list as [string, Actual][]).filter(([s, a]) => judge(s, a) !== want).map(([s]) => `${want as string}: ${s}`));
    expect(wrong).toEqual([]);
  });
});

const pt = (x: number, y: number) => ({ x, y, z: 0 });
/** 도면 하나. add는 객체를 넣고 핸들을 돌려준다 */
function drawing(): { doc: CadDocument; add: (space: string, e: object) => string; facts: () => DrawingFacts } {
  const doc = createNewDocument('metric');
  doc.header.set('$INSUNITS', 4);
  for (const [name, more] of [['벽체', {}], ['동결', { frozen: true }]] as const) doc.layers.set(tableKey(name), { ...doc.layers.get('0')!, name, handle: `L${name}`, ...more });
  let n = 0xa00;
  const paper = doc.layouts.find((l) => tableKey(l.blockName) === PAPER_SPACE)!;
  Object.assign(paper.plot, { plotType: 5, paperWidth: 420, paperHeight: 297, margins: [0, 0, 0, 0], plotOrigin: { x: 0, y: 0 } });
  const add = (space: string, e: object): string => {
    const handle = (n++).toString(16).toUpperCase();
    const full = { ...entityDefaults(), layer: '벽체', ...e, handle } as Entity;
    if (space === PAPER_SPACE) full.paperSpace = true;
    doc.blocks.get(space)!.entities.push(full);
    doc.entityIndex.set(handle, full);
    return handle;
  };
  return { doc, add, facts: () => readFacts(doc) };
}
const line = (x0: number, y0: number, x1: number, y1: number, more = {}) => ({ type: 'LINE', start: pt(x0, y0), end: pt(x1, y1), ...more });
const view = (rect: [number, number, number, number], scale: number, at: { x: number; y: number }, more = {}) => ({ ...newViewport(rect, { handle: '', id: 2, scale } as never), layer: '벽체', viewCenter: at, ...more });

describe('도면 하나에서 읽는 것(793차)', () => {
  it('치수: 모형 · 상세도 · 블록 안 · 배치에서 모형을 잰 것의 실제 값과 적힌 글', () => {
    const { doc, add, facts } = drawing();
    const dim = (a: number, b: number, text: string, more: Record<number, number> = {}, layer = '벽체') => ({ ...createLinearDimension(doc, pt(a, 0), pt(b, 0), pt(a, 50), { rotation: 0 }), text, layer, overrides: more, xdata: dstyleXData(undefined, more) });
    const wrong = [add(MODEL_SPACE, dim(0, 1200, '1250')), add(MODEL_SPACE, dim(0, 2400, '1250', { 144: 0.5 })), add(MODEL_SPACE, { ...createRadialDimension(doc, pt(0, 0), 500, 0), text: 'R550' })];
    for (const e of [dim(0, 1200, '1200 TYP'), dim(0, 1200, ''), dim(0, 1200, '<> 가변'), dim(0, 1200, ' '), dim(0, 2400, '1200', { 144: 0.5 }), dim(0, 1200, '9', {}, '동결'), dim(0, 1200, '가변')]) add(MODEL_SPACE, e);
    doc.blocks.set('상세', { name: '상세', handle: 'B1', recordHandle: 'B2', basePoint: pt(0, 0), flags: 2, entities: [{ ...dim(0, 700, '750'), handle: 'B3' } as Entity] } as never);
    const at = { type: 'INSERT', block: '상세', scale: { x: 2, y: 2, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] };
    const home = add(MODEL_SPACE, { ...at, insert: pt(5000, 0) });
    add(MODEL_SPACE, { ...at, insert: pt(9000, 0) });
    // 배치: 1/100 뷰포트 위의 12 mm는 모형의 1200이다
    add(PAPER_SPACE, { ...view([0, 0, 420, 297], 1, { x: 0, y: 0 }), id: 1 });
    add(PAPER_SPACE, view([0, -50, 200, 100], 0.01, { x: 1000, y: 0 }, { flags: 0x4000 }));
    const paper = add(PAPER_SPACE, dim(20, 32, '1250'));
    for (const e of [dim(20, 32, '1200'), dim(20, 32, '1200', { 144: 100 }), dim(300, 312, '12')]) add(PAPER_SPACE, e);
    const f = facts();
    expect(f.dims.map((d) => [d.handles[0], d.real, d.written, d.block])).toEqual([[wrong[0], '1200', '1250', undefined], [wrong[1], '1200', '1250', undefined], [wrong[2], 'R500', 'R550', undefined], [paper, '1200', '1250', undefined], [home, '700', '750', '상세']]);
    // 블록 안의 자리는 처음 놓인 데로 옮겨 적는다
    expect(f.dims[4]!.boxes[0]!.minX).toBeGreaterThan(4900);
    expect([f.typed, f.mute, f.hidden]).toEqual([11, 1, 1]);
  });

  it('이어진 치수의 합이 전체 치수와 다르면 까닭을 가른다: 글을 고쳐 적음, 잰 자리가 다름, 저마다 반올림함(810차)', () => {
    const { doc, add, facts } = drawing();
    const chain = (at: number[], y: number, texts: string[] = [], more: Record<number, number> = {}): string[] =>
      at.slice(1).map((b, i) => add(MODEL_SPACE, { ...createLinearDimension(doc, pt(at[i]!, y), pt(b, y), pt(b, y + 800), { rotation: 0 }), text: texts[i] ?? '', overrides: { 140: 2.5, 40: 100, 271: 0, ...more }, xdata: dstyleXData(undefined, { 140: 2.5, 40: 100, 271: 0, ...more }) }));
    const whole = (a: number, b: number, y: number, text = ''): string => add(MODEL_SPACE, { ...createLinearDimension(doc, pt(a, y), pt(b, y), pt(b, y + 1600), { rotation: 0 }), text, overrides: { 140: 2.5, 40: 100, 271: 0 }, xdata: dstyleXData(undefined, { 140: 2.5, 40: 100, 271: 0 }) });
    // 맞는 것: 글로 같은 값을 적은 것, 식, m로 적은 전체
    chain([0, 1200, 3000, 4000], 0, ['', '1800 (창)', '2@500=1000']);
    whole(0, 4000, 0, '4.0m');
    // 고쳐 적음 · 전체의 끝이 5 mm 비켜남 · 1/3씩 반올림함
    const typed = chain([0, 1200, 3000, 4000], 10000, ['1300']);
    const all = [whole(0, 4000, 10000), (chain([0, 1200, 3000], 20000), whole(0, 3005, 20000)), (chain([0, 1000 / 3, 2000 / 3, 1000], 30000), whole(0, 1000, 30000))];
    // 벽의 겉에서 겉까지 잰 다른 구간(100씩 넓음)과, 수가 없는 글이 든 줄은 견주지 않는다
    chain([0, 1200, 3000], 40000);
    whole(-100, 3100, 40000);
    chain([0, 1200, 3000], 50000, ['EQ', 'EQ']);
    whole(0, 3000, 50000);
    const got = facts().sums;
    expect(got.map((f) => [f.handles[0], f.why, f.n, f.typed, f.sum, f.whole])).toEqual([[all[0], 'typed', 3, 1, '4100', '4000'], [all[1], 'points', 2, 0, '3000', '3005'], [all[2], 'round', 3, 0, '999', '1000']]);
    expect(got[0]!.handles.slice(1)).toEqual(typed);
  });

  it('뷰포트 · 용지 · 겹친 것 · 도면층 0 · 다른 파일', () => {
    const { doc, add, facts } = drawing();
    const wall = line(0, 0, 1000, 0);
    add(MODEL_SPACE, wall);
    // 뒤집어 그린 것은 같은 것, 1 비켜 그린 것과 다른 도면층의 것은 아니다
    const twin = add(MODEL_SPACE, line(1000, 0, 0, 0));
    for (const e of [line(0, 1, 1000, 1), { ...wall, layer: '0' }, { ...wall, color: { aci: 1 } }, { ...wall, layer: '동결' }, { ...wall, layer: '동결' }]) add(MODEL_SPACE, e);
    const note = { type: 'TEXT', insert: pt(5, 5), halign: 0, valign: 0, height: 3, text: '거실', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0 };
    add(MODEL_SPACE, note);
    const again = add(MODEL_SPACE, note);
    // 큰 테두리 안의 빈 곳을 보는 뷰포트도 비었다
    add(MODEL_SPACE, line(-9000, -9000, 9000, 9000));
    add(PAPER_SPACE, { ...view([0, 0, 420, 297], 1, { x: 0, y: 0 }), id: 1 });
    const full = add(PAPER_SPACE, view([10, 10, 110, 60], 0.1, { x: 500, y: 0 }, { flags: 0x4000 }));
    const empty = add(PAPER_SPACE, view([120, 10, 220, 60], 0.1, { x: 5000, y: -5000 }));
    const frozen = add(PAPER_SPACE, view([230, 10, 330, 60], 0.1, { x: 500, y: 0 }, { flags: 0x4000, frozenLayers: ['벽체', '0'] }));
    const [out, half] = [add(PAPER_SPACE, line(430, 10, 440, 10)), add(PAPER_SPACE, line(400, 20, 430, 20))];
    add(PAPER_SPACE, line(0, 0, 420, 0));
    doc.objects.set('F1', { type: 'IMAGEDEF', handle: 'F1', fileName: 'C:\\그림\\로고.PNG' } as never);
    doc.blocks.set('배경', { name: '배경', handle: 'X1', recordHandle: 'X2', basePoint: pt(0, 0), flags: 4, xrefPath: '..\\plan', entities: [] } as never);
    doc.textStyles.set('S', { ...doc.textStyles.get('STANDARD')!, name: 'S', font: 'my.shx', fontFamily: undefined });
    doc.textStyles.set('안씀', { ...doc.textStyles.get('STANDARD')!, name: '안씀', font: 'idle.shx', fontFamily: undefined });
    add(MODEL_SPACE, { ...note, insert: pt(500, 500), style: 'S' });
    const f = facts();
    expect(f.views.map((v) => [v.handles[0], v.locked, v.empty, v.scales])).toEqual([[full, true, false, [10]], [empty, false, true, [10]], [frozen, true, true, [10]]]);
    expect(f.outside.map((o) => [o.place, o.handles, o.whole])).toEqual([['Layout1', [out, half], 1]]);
    expect(f.twins.map((t) => [t.on, t.handles])).toEqual([['벽체', [twin, again]]]);
    expect([f.zero.map((z) => z.n), f.hidden, f.fonts.includes('my.shx'), f.fonts.includes('idle.shx')]).toEqual([[1], 2, true, false]);
    expect(f.refs.map((r) => [r.kind, r.file])).toEqual([['image', '로고.png'], ['xref', 'plan.dwg']]);
    // 외부 참조가 놓여 있으면 비었다고 하지 않는다. 그 도면층을 동결한 뷰포트에서는 참조도 보이지 않으니 비었다
    add(MODEL_SPACE, { type: 'INSERT', block: '배경', insert: pt(0, 0), scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] });
    expect(facts().views.map((v) => v.empty)).toEqual([false, null, true]);
  });
});

const spot = (place: string, handle = 'A') => ({ space: '*PAPER_SPACE', place, handles: [handle], boxes: [{ minX: 0, minY: 0, maxX: 1, maxY: 1 }] });
/** 표제란 하나가 든 도면 */
const sheet = (vals: Record<string, string>, more: Partial<DrawingFacts> = {}): DrawingFacts => ({ ...NONE, titles: [{ row: { place: '배치1', inBlock: false, block: '도곽', handle: 'T', locked: false, cells: Object.entries(vals).map(([tag, value]) => ({ at: `T:${tag}`, tag, value })) }, spot: spot('배치1', 'T'), at: Object.keys(vals).map((_, i) => ({ minX: i, minY: 0, maxX: i + 1, maxY: 1 })) }], ...more });
async function checked(files: Record<string, DrawingFacts>, rest: string[] = []): Promise<CheckSet> {
  const set = new CheckSet({ cancel: () => true, check: async (name: string) => files[name]! } as never, (n) => n === 'mine.shx');
  set.add(Object.keys(files).map((name) => ({ name, folder: '', size: 1, arrayBuffer: async () => new ArrayBuffer(1) })), rest);
  await set.run();
  return set;
}
const told = (set: CheckSet, kinds: Finding['kind'][]): string[] => set.findings.filter((f) => kinds.includes(f.kind)).map((f) => `${f.file?.file.name ?? '묶음'} ${f.kind} ${findingText(f, (s) => s, fillWith((s) => s))}`);

describe('묶음으로 견주는 것(793차)', () => {
  it('축척의 글과 빠진 번호', () => {
    expect(['1/100', 'S=1:50', 'A1:1/100 A3:1/200', '1/1,000', '1/4"=1\'-0"', 'NONE', '2:1'].map(scalesIn)).toEqual([[100], [50], [100, 200], [1000], [48], [], [0.5]]);
    expect([100, 37.5, 0.5].map(scaleText)).toEqual(['1/100', '1/37.5', '2/1']);
    const lost = (...l: string[]): string[] => missingNumbers(l).map((m) => m.no);
    expect(lost('A-101', 'A-102', 'A-104')).toEqual(['A-103']);
    expect(lost('A-08', 'A-09', 'A-11')).toEqual(['A-10']);
    // 열씩 뛰는 번호 · 갈래가 바뀐 번호 · 둘뿐인 것은 빠진 것이 아니다
    expect([lost('A-110', 'A-120', 'A-130'), lost('A-101', 'A-102', 'A-201'), lost('A-101', 'A-103'), lost('1/5', '2/5', '4/5')]).toEqual([[], [], [], ['3/5']]);
  });

  it('문이나 볼트의 이름표뿐인 묶음에서는 그것을 표제란으로 보지 않는다. 손으로 고르면 본다', async () => {
    const tag = (v: string) => sheet({ NO: v, TYPE: '' }).titles[0]!;
    const set = await checked({ 'a.dwg': { ...NONE, titles: [tag('1'), tag('1'), tag('')] }, 'b.dwg': { ...NONE, titles: [tag('1'), tag('2')] } });
    expect([set.lines.length, set.findings]).toEqual([0, []]);
    set.block = '도곽';
    set.gather();
    expect([set.lines.length, set.findings.length > 0]).toEqual([5, true]);
  });

  it('겹친 번호 · 빈 칸 · 혼자 다른 값 · 축척 · 찾지 못한 파일을 두 값과 함께 말하고, 끈 갈래와 표준은 다시 읽지 않고 따른다', async () => {
    const base = { 도면번호: 'A-101', 공사명: '한빛 주택', 축척: '1/100', 개정: '' };
    const views = [{ ...spot('배치1', 'V'), on: '0', locked: true, empty: false, scales: [50] }];
    const refs = [{ ...spot('배치1'), kind: 'xref' as const, path: '..\\b.dwg', file: 'b.dwg' }, { ...spot('배치1'), kind: 'image' as const, path: '로고.png', file: '로고.png' }, { ...spot('배치1'), kind: 'xref' as const, path: '없음.dwg', file: '없음.dwg' }];
    const set = await checked(
      {
        'a.dwg': sheet(base, { views, refs, fonts: ['romans.shx', 'mine.shx', 'given.shx', 'lost.shx'], layers: [{ ...spot(''), name: '벽체', n: 3 }, { ...spot(''), name: '임시', n: 2 }] }),
        'b.dwg': sheet({ ...base, 공사명: '' }),
        'c.dwg': sheet({ ...base, 도면번호: 'A-102', 공사명: '한빛주택 ' }),
        'd.dwg': sheet({ ...base, 도면번호: 'A-104', 개정: 'R1' }),
        'e.dwg': sheet({ ...base, 도면번호: 'A-105' }),
      },
      ['로고.PNG', 'given.shx'],
    );
    expect(told(set, ['number', 'blank', 'odd', 'scale', 'ref', 'font'])).toEqual([
      '묶음 number A-103 번호의 도면이 없음(A-102 ~ A-104 사이)',
      'a.dwg number A-101 번호가 b.dwg에도 있음',
      'a.dwg scale 적힌 축척 1/100, 뷰포트의 축척 1/50',
      'a.dwg ref 외부 참조 없음.dwg',
      'a.dwg font lost.shx',
      'b.dwg number A-101 번호가 a.dwg에도 있음',
      'b.dwg blank 공사명 칸이 비어 있음',
      'c.dwg odd 공사명: 이 도면은 한빛주택, 다른 3장은 한빛 주택',
    ]);
    // 거의 모두 비워 둔 칸은 장마다 말하지 않는다
    expect(set.sparse).toEqual(['개정']);
    expect(findingSheet(set, (s) => s, fillWith((s) => s)).rows[1]).toEqual(['a.dwg', '1', '배치1', '도면 번호가 겹치거나 빠짐', 'A-101 번호가 b.dwg에도 있음', 'A-101', 'b.dwg', '', "'T"]);
    // 한 파일의 배치 둘에 같은 번호가 있으면 배치의 이름도 적는다
    const one = sheet(base);
    const two = await checked({ 'z.dwg': { ...one, titles: [...one.titles, { ...one.titles[0]!, row: { ...one.titles[0]!.row, place: '배치2' }, spot: { ...spot('배치2', 'U'), space: '*PAPER_SPACE0' } }] } });
    expect(told(two, ['number'])).toEqual(['z.dwg number A-101 번호가 z.dwg (배치2)에도 있음', 'z.dwg number A-101 번호가 z.dwg (배치1)에도 있음']);
    // 함께 든 것으로 짐작한 글꼴은 찾지 못했다고 하지 않되 짐작이라고 적는다(794차)
    expect(notesOf(set.files[0]!, (s) => s, fillWith((s) => s))).toContain('찾지 못했지만 AutoCAD에 함께 든 것으로 짐작한 글꼴(확인하지 않음): romans.shx');
    // 점검 설정을 파일의 글로 주고받는다(794차). 이 앱이 낸 것이 아니면 따르지 않는다
    const setup = JSON.parse(JSON.stringify({ type: 'opencad-checkset', version: 1, off: ['number', '뒤에 생긴 갈래'], standard: { name: '표준.dws', layers: ['벽체'] } }));
    expect([null, 3, [], {}, { ...setup, type: 'x' }, { ...setup, off: 1 }, { ...setup, standard: { name: 1 } }].map((v) => set.use(v))).toEqual(Array(7).fill(false));
    expect([set.on.size, set.standard]).toEqual([26, null]);
    expect(set.use(setup)).toBe(true);
    expect(set.setup()).toEqual({ ...setup, off: ['number'] });
    expect(told(set, ['number', 'layer'])).toEqual(['a.dwg layer 도면층 임시 · 객체 2개']);
    // 번호는 켠 것만으로 다시 매긴다
    expect(set.of(set.files[0]!).map((f) => f.no)).toEqual([1, 2, 3, 4]);
  });
});

it('그림: 찾은 자리마다 구름을 두르고 번호를 놓는다(793차)', () => {
  const { doc, add } = drawing();
  add(MODEL_SPACE, line(0, 0, 10000, 8000));
  const text = new TextEngine(null);
  const drawnBy: CadDocument[] = [];
  const draw = (d: CadDocument, space: string) => {
    drawnBy.push(d);
    const s = buildSpace(d, space, { text, packBoxes: true });
    const boxes = s.list.packed ?? packBoxes(s.list.entities);
    return { list: s.list, boxes, styles: s.styles.specs, layers: s.layers, layerIndex: [], warnings: [], ms: 0 } as never;
  };
  const at = (x: number, y: number) => ({ minX: x, minY: y, maxX: x + 200, maxY: y + 200 });
  const [out] = checkSheets(doc, [{ space: MODEL_SPACE, place: '', items: [{ no: 1, boxes: [at(500, 6000)] }, { no: 2, boxes: [at(8000, 500), at(4000, 4000)] }] }], { area: { w: 286, h: 256 }, tag: 2.4 }, draw);
  const marks = drawnBy.at(-1)!.blocks.get(MODEL_SPACE)!.entities;
  expect(marks.filter((e) => e.type === 'MTEXT').map((e) => (e as { text: string }).text).sort()).toEqual(['1', '2', '2']);
  expect([out!.aside, out!.layers.map((l) => l.role), out!.rect![0] < 0 && out!.rect![2] > 10000]).toEqual([0, ['base', 'mark'], true]);
});

describe('워커 둘이 나눠 읽기(811차)', () => {
  it('읽은 차례가 달라도 찾은 것이 같고, 메모리가 모자라 읽지 못한 것은 하나씩 다시 읽는다. 큰 파일은 둘째 워커가 맡지 않는다', async () => {
    const names = ['a', 'b', 'c', 'd', 'e'].map((n) => `${n}.dwg`);
    const facts = (n: string): DrawingFacts => ({ ...NONE, id: n, layers: [], refs: [{ kind: 'xref', path: `${n}-없는것.dwg`, file: `${n}-없는것.dwg`, space: '', place: '', handles: [], boxes: [] }] }) as never;
    const run = async (two: boolean): Promise<{ said: string[]; by: string[]; done: number }> => {
      const by: string[] = [];
      let short = true;
      const engine = (who: string, turns: number) => ({
        cancel: () => true,
        check: async (n: string) => {
          by.push(`${who}${n[0]}`);
          for (let i = 0; i < turns; i++) await Promise.resolve();
          if (who === '2' && n === 'c.dwg' && short) throw ((short = false), new EngineError('memory', '모자람'));
          return facts(n);
        },
      });
      const set = new CheckSet(engine('1', 9) as never, () => false, () => [], () => (two ? (engine('2', 2) as never) : null));
      set.add(names.map((name) => ({ name, folder: '', size: name === 'b.dwg' ? 9e8 : 1, arrayBuffer: async () => new ArrayBuffer(0) })), []);
      await set.run();
      return { said: set.findings.map((f) => `${f.file?.file.name} ${f.name}`), by, done: set.finished };
    };
    const [one, two] = [await run(false), await run(true)];
    expect(two.said).toEqual(one.said);
    expect([one.said.length, two.done, one.by.join(' ')]).toEqual([5, 5, '1a 1b 1c 1d 1e']);
    // c는 둘째가 읽다 실패해 첫째가 다시, 큰 b는 첫째가
    expect([two.by.includes('2c'), two.by.at(-1), two.by.includes('2b')]).toEqual([true, '1c', false]);
  });
});
