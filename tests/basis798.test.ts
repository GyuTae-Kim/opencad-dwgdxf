/** 798차: 면적 산출 근거의 셈 — 네모와 세모로 나누기(수 · 덮기 · 사람이 고른 선), 적은 수로 다시 셈해도 맞는 반올림, 살필 것. 답은 손으로 셈했다 */
import { expect, it } from 'vitest';
import { Placed, QuickLook } from '../src/app/quickmeasure';
import { plainRule, scopeOf } from '../src/app/roomrule';
import { rounded } from '../src/app/rooms';
import { finalizeDocument } from '../src/core/finalize';
import type { Piece } from '../src/edit/geom/curve';
import { figureOf } from '../src/edit/basis/figure';
import { type Part, type Plan, type Split, partArea, partSize, plainPlan, splitRegion } from '../src/edit/basis/split';
import { pickerOf } from './app/nestmodel';
import { SheetDoc } from './titlesheet';
import { relate, slits } from '../src/edit/basis/relate';
import { type Digits, type Entry, basisCells, basisCsv, basisOf, basisSheet, mixedWalls, told, wallGaps } from '../src/edit/basis/sums';

type XY = [number, number];
const ring = (...p: XY[]): Piece[] => p.map(([x, y], i) => ({ k: 'line', a: { x, y }, b: ((q) => ({ x: q[0], y: q[1] }))(p[(i + 1) % p.length]!) }));
const brief = (s: Split): string => s.parts.map((p: Part) => `${p.sign < 0 ? '−' : ''}${{ rect: '네모', tri: '세모', trap: '사다리꼴', seg: '활꼴', disc: '원' }[p.kind]} ${partSize(p).map((v) => +v.toFixed(3)).join('×')}`).join(' · ');
const cut = (loops: Piece[][], plan: Partial<Plan> = {}): Split => splitRegion(loops, { ...plainPlan(), ...plan }, 1);
const D: Digits = { len: 2, area: 2, cutLen: 'round', cutArea: 'round' };

it('번호는 방 이름을 비켜 놓이고, 그 밑줄도 이름에 닿지 않는다', () => {
  const s = cut([ring([0, 0], [4000, 0], [4000, 3000], [0, 3000])]);
  // 방의 글이 가운데에서 아래까지 있어 번호는 바로 위로 비킨다
  const name = [1500, 300, 2500, 1700] as const;
  const taken = [[[name[0], name[1]], [name[2], name[1]], [name[2], name[3]], [name[0], name[3]]].map(([x, y]) => ({ x: x!, y: y! }))];
  const near = Array.from({ length: 60 }, (_, k) => 60 + 5 * k).filter((h) => {
    const n = figureOf(s, basisOf(s, 12e6, 0.001, D, 'parts'), 1, 2, h, taken).notes.find((x) => x.tag)!;
    // 글의 위는 가운데에서 0.5배, 밑줄은 0.7배 아래
    return Math.max(name[1] - (n.p.y + 0.5 * n.h), n.p.y - 0.7 * n.h - name[3]) <= 0 && Math.max(name[0] - n.p.x, n.p.x - name[2]) < 0;
  });
  expect(near).toEqual([]);
});
it('벽에 나란한 네모부터 적은 수로 나누고, 섬은 따로 빼고, 둥근 벽은 활꼴로 가른다', () => {
  const L = ring([0, 0], [6000, 0], [6000, 4000], [2000, 4000], [2000, 1500], [0, 1500]);
  expect([
    brief(cut([L])),
    brief(cut([ring([0, 0], [5000, 0], [5000, 4000], [0, 3000])])),
    brief(cut([ring([0, 0], [4000, 0], [4000, 3000], [0, 3000]), ring([500, 500], [500, 900], [1100, 900], [1100, 500])])),
    // 반원 벽과 둥근 기둥
    brief(cut([[{ k: 'line', a: { x: 0, y: 0 }, b: { x: 4000, y: 0 } }, { k: 'arc', c: { x: 4000, y: 1000 }, r: 1000, a0: -Math.PI / 2, sw: Math.PI }, { k: 'line', a: { x: 4000, y: 2000 }, b: { x: 0, y: 2000 } }, { k: 'line', a: { x: 0, y: 2000 }, b: { x: 0, y: 0 } }], [{ k: 'arc', c: { x: 1000, y: 1000 }, r: 300, a0: 0, sw: 2 * Math.PI }]])),
  ]).toEqual(['네모 4000×4000 · 네모 2000×1500', '세모 5000×1000 · 네모 5000×3000', '네모 4000×3000 · −네모 600×400', '네모 4000×2000 · 활꼴 1000×3.142 · −원 300×6.283']);
  // 모서리 넷을 깎은 방: 여섯 세모보다 적은 다섯
  expect(cut([ring([500, 0], [3500, 0], [4000, 500], [4000, 2500], [3500, 3000], [500, 3000], [0, 2500], [0, 500])]).parts).toHaveLength(5);
});

it('사람이 고른 쪽 · 그은 선 · 지운 선을 따르고, 방을 옮겨도 그은 선은 방을 따라간다', () => {
  const at = (x: number, y: number) => ring([x, y], [x + 6000, y], [x + 6000, y + 4000], [x + 2000, y + 4000], [x + 2000, y + 1500], [x, y + 1500]);
  const both = [brief(cut([at(0, 0)], { way: 'v' })), brief(cut([at(0, 0)], { bans: [[2000, 1500, 6000, 1500]] }))];
  expect(both).toEqual(['네모 4000×4000 · 네모 2000×1500', '네모 4000×4000 · 네모 2000×1500']);
  const own = cut([at(1e6, 2e6)], { cuts: [[3000, 0, 3000, 4000]] });
  expect([brief(own), own.cuts[0]!.kind, own.cuts[0]!.a.x, cut([at(0, 0)], { cuts: [[9000, 0, 9000, 4000]] }).unused]).toEqual(['네모 1000×2500 · 네모 3000×4000 · 네모 3000×1500', 'own', 1003000, 1]);
});

it('얇은 조각에서 끝없이 나누지 않고, 토막으로 이은 둥근 벽은 호로 본다. 합은 늘 방의 넓이다', () => {
  const p: XY[] = [[4900, 9800], [4900, 7000], [6900, 7000], [6900, 3700], [8700, 3700], [8700, 4100], [9000, 4100], [9000, 7000], [10200, 7000], [10200, 10300], [9000, 10300], [9000, 9800]];
  const s = cut([ring(...p)], { cuts: [[233.469118620269, 5648.3941418118775, 2743.912816909142, 787.9228753969073]] });
  expect([s.ok, Math.round(s.parts.reduce((n, x) => n + partArea(x), 0) / 1000)]).toEqual([true, 22250]);
  const bow = Array.from({ length: 201 }, (_, i): XY => [3000 + 3000 * Math.cos((Math.PI * i) / 200), 4000 + 3000 * Math.sin((Math.PI * i) / 200)]);
  const round = cut([ring([0, 0], [6000, 0], ...bow)]);
  expect([round.coarse, round.parts.map((x) => x.kind)]).toEqual([true, ['rect', 'seg']]);
});

it('적은 수로만 셈한다: 끝자리가 다섯인 길이도 어긋나지 않고, 반올림과 버림이 저마다 맞고, 잰 넓이와의 차이를 말한다', () => {
  // 3.605 × 2.415 = 8.706075, 세모 3.605 × 0.415 ÷ 2
  const s = cut([ring([0, 0], [3605, 0], [3605, 2830], [0, 2415])]);
  const real = 3605 * 2415 + (3605 * 415) / 2;
  const line = (d: Partial<Digits>): string => ((b) => `${b.lines.map((l) => `${l.text} = ${told(l.area, 2)}`).join(', ')} | ${told(b.sum, 2)} ${told(b.real, 2)}`)(basisOf(s, real, 0.001, { ...D, ...d }, 'parts'));
  expect([line({ len: 3 }), line({}), line({ cutLen: 'floor', cutArea: 'floor' })]).toEqual([
    '3.605 × 0.415 ÷ 2 = 0.75, 3.605 × 2.415 = 8.71 | 9.46 9.45',
    '3.61 × 0.42 ÷ 2 = 0.76, 3.61 × 2.42 = 8.74 | 9.50 9.45',
    '3.60 × 0.41 ÷ 2 = 0.73, 3.60 × 2.41 = 8.67 | 9.40 9.45',
  ]);
  const t = basisSheet([{ no: 1, name: '방', use: '', floor: '', basis: basisOf(s, real, 0.001, D, 'parts'), notes: [] }], D, 'm', (x) => x);
  expect(t.rows.at(-2)).toEqual(['1', '방 소계', '', '9.50', '잰 넓이 9.45, 차이 +0.05']);
  // 방 면적표의 값도 끝자리가 꼭 반이면 올려 적는다: 전에는 근거의 소계 10.40과 달리 10.39였다
  expect([rounded(10.395), rounded(10.3949), told(basisOf(s, 10.395e6, 0.001, D, 'parts').real, 2)]).toEqual(['10.40', '10.39', '10.40']);
});

it('살필 것: 나눠 적은 치수의 합이 벽과 다른 데, 벽 가운데와 안쪽을 섞어 잰 방', () => {
  // 벽 5.005 + 3.005 = 8.010을 5.01 + 3.01로 적는다
  const s = cut([ring([0, 0], [8010, 0], [8010, 3000], [5005, 3000], [5005, 2000], [0, 2000])], { way: 'v' });
  expect([wallGaps(s, 0.001, D), wallGaps(s, 0.001, { ...D, len: 3 })]).toEqual([[{ wall: '8.01', parts: ['5.01', '3.01'] }], []]);
  const room = (x: number, w: number) => [{ x, y: 0 }, { x: x + w, y: 0 }, { x: x + w, y: 3000 }, { x, y: 3000 }];
  // 첫째와 둘째는 200 벽을 사이에 두고, 둘째와 셋째는 같은 선을 쓴다
  expect([mixedWalls([room(0, 4000), room(4200, 3000), room(7200, 2000)], 400), mixedWalls([room(0, 4000), room(4200, 3000)], 400)]).toEqual([[1, 2], []]);
});

it('문 자리를 막고 재는 방에 둥근 기둥이 있어도 재기가 끝나고, 그 고리를 그대로 나눈다', () => {
  // 고치기 전에는 원의 조각들을 끝없이 따라가 화면이 멎었다
  const d = new SheetDoc();
  for (const [a, b, c, e] of [[0, 0, 2000, 0], [2900, 0, 6000, 0], [6000, 0, 6000, 4000], [6000, 4000, 0, 4000], [0, 4000, 0, 0]] as const) d.line(a, b, c, e);
  d.add({ type: 'CIRCLE', center: { x: 4000, y: 2000, z: 0 }, radius: 300 });
  finalizeDocument(d.doc);
  const look = new QuickLook({ doc: d.doc, gen: 0, picker: pickerOf(d.doc), view: [-2000, -2000, 8000, 6000], px: 20, tol: 0, ax: { x: 1, y: 0 }, ...scopeOf({ ...plainRule(), gap: 1000 }, 1) }, new Placed());
  const r = look.region({ x: 1000, y: 1000 })!;
  expect([Math.round(r.a), r.openings?.length, brief(cut(r.loops as Piece[][]))]).toEqual([Math.round(24e6 - Math.PI * 9e4), 1, '네모 6000×4000 · −원 300×6.283']);
});

it('겹친 넓이가 적는 끝자리의 꼭 반이면 단위와 돌림과 자리에 상관없이 겹친 것이고, 그보다 작으면 같은 것으로 본다(827차)', () => {
  const why = (w: number, k: number, turn: number, o: number): (string | undefined)[] => {
    const at = (x: number, y: number): { x: number; y: number } => ({ x: (o + x * Math.cos(turn) - y * Math.sin(turn)) * k, y: (o + x * Math.sin(turn) + y * Math.cos(turn)) * k });
    const box = (x: number, y: number): { x: number; y: number }[] => [at(x, y), at(x + 4000, y), at(x + 4000, y + 3000), at(x, y + 3000)];
    return relate([box(0, 0), box(4000 - w, 2900)].map((ring) => ({ ring, off: 0 })), 5000 * k * k).tops.map((t) => t.why);
  };
  // 100 × 50 = 5,000이 꼭 반이다
  const ways = [1, 0.001, 1 / 25.4].flatMap((k) => [0, 0.4, 2].flatMap((turn) => [0, 2e8].map((o) => [k, turn, o] as const)));
  expect([50, 49].map((w) => [...new Set(ways.map(([k, turn, o]) => why(w, k, turn, o).join()))])).toEqual([['over,over'], [',']]);
});

it('고른 도형의 사이: 변에 붙은 것은 빼는 것이고, 일부만 겹친 것과 저를 가로지르는 것은 까닭과 함께 셈하지 않는다(821차)', () => {
  const box = (x: number, y: number, w: number, h: number): XY[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const told = (...rings: XY[][]): string => ((r) => [...r.tops.map((t) => `${t.i}${t.isles.length ? `−${t.isles.join('−')}` : ''}${t.why ? ` ${t.why} ${t.by.join()}` : ''}`), ...r.twins.map((i) => `=${i}`)].join(' | '))(relate(rings.map((p) => ({ ring: p.map(([x, y]) => ({ x, y })), off: 0 })), 5000));
  const room = box(0, 0, 4000, 3000);
  expect([
    // 왼쪽 · 오른쪽 위의 귀 · 1 mm 삐져나온 샤프트
    told(room, box(0, 1000, 500, 400), box(3500, 2600, 500, 400), box(3501, 500, 500, 400)),
    told(room, box(3000, 0, 4000, 3000), box(9000, 0, 2000, 2000)),
    told(room, box(-200, 1000, 500, 400)),
    told(room, box(500, 500, 900, 900), box(900, 900, 900, 900)),
    told(room, [...room].reverse(), box(4000, 0, 2000, 3000)),
    // 섬 속의 섬, 8자, 끝이 지나친 것, 한 귀에서 닿기만 한 것
    told(room, box(500, 500, 2000, 2000), box(900, 900, 500, 500)),
    told([[0, 0], [4000, 3000], [4000, 0], [0, 3000]], [[9000, 0], [13000, 0], [13000, 3000], [11000, 3000], [11000, 2000], [12000, 2000], [12000, 3500], [9000, 3500]], [[20000, 0], [22000, 0], [22000, 2000], [24000, 2000], [24000, 4000], [22000, 4000], [22000, 2000], [20000, 2000]]),
  ]).toEqual(['0−1−2−3', '0 over 1 | 1 over 0 | 2', '0 over 1 | 1 over 0', '0−1−2 isle ', '0 | 2 | =1', '0−1 | 2', '0 self  | 1 self  | 2']);
  expect(slits([room, box(4005, 0, 2000, 3000), box(6005, 0, 2000, 3000), box(8205, 0, 2000, 3000)].map((q) => q.map(([x, y]) => ({ x, y }))), 0.5, 30)).toEqual([[0, 1, 5]]);
});

it('사다리꼴도 쓰거나 세모로만 나눈다. 살짝 기운 방에 바늘이 생기지 않고, 어긋난 귀에서 끝없이 나뉘지 않는다(821차)', () => {
  const how = (p: XY[], shapes: 'trap' | 'tri', fine = 1): string => brief(splitRegion([ring(...p)], plainPlan(), fine, shapes));
  const [slope, trap]: XY[][] = [[[0, 0], [6000, 0], [6000, 4040], [0, 4000]], [[0, 0], [5000, 0], [4000, 4000], [1000, 4000]]];
  // 사다리꼴은 아랫변과 높이를 적고, 윗변은 산출식에 있다
  expect([how(slope!, 'trap'), how(trap!, 'trap'), how([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], 'trap'), how([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], 'tri')]).toEqual(['사다리꼴 4040×6000', '사다리꼴 5000×4000', '네모 4000×3000', '세모 4000×3000 · 세모 4000×3000']);
  const s = splitRegion([ring(...slope!)], plainPlan(), 10, 'trap');
  const b = basisOf(s, 24.12e6, 0.001, D, 'trap');
  expect([b.lines.map((l) => `${l.text} = ${told(l.area, 2)}`), figureOf(s, b, 1, 2, 100).dims.map((d) => `${d.text}${d.bare ? ' 점선' : ''}`)]).toEqual([['(4.04 + 4.00) × 6.00 ÷ 2 = 24.12'], ['4.04', '4.00', '6.00']]);
  const off = [[[0, 0], [6000, 0], [6001, 4002], [0, 4000]], [[0, 0], [6000, 0], [6000, 1500], [2002, 1501], [2000, 3000], [6000, 3000], [6000, 4500], [0, 4500]]] as XY[][];
  expect(off.flatMap((p) => [0.1, 1, 10].flatMap((fine) => (['trap', 'tri'] as const).map((k) => splitRegion([ring(...p)], plainPlan(), fine, k)))).filter((x) => !x.ok || x.parts.length > 8)).toEqual([]);
});

it('엑셀의 칸은 넓이 · 소계 · 합계 · 대지에 견준 비율이 식이고, 비율은 적은 수로 셈한다(821차)', () => {
  const entry = (no: number, floor: string, loops: Piece[][], real: number): Entry => ({ no, name: `방${no}`, use: '', floor, basis: basisOf(splitRegion(loops, plainPlan(), 10, 'trap'), real, 0.001, D, 'trap'), notes: [] });
  const list = [entry(1, '1층', [ring([0, 0], [6000, 0], [6000, 4040], [0, 4000]), ring([500, 500], [900, 500], [900, 1100], [500, 1100])], 23.88e6), entry(2, '지하', [ring([0, 0], [4000, 0], [0, 3000])], 6e6)];
  const site = { area: '180.5', foot: '1층', out: ['지하'] };
  const cells = basisCells(list, D, 'm', (x) => x, site);
  expect(cells.map((r) => r.map((c) => (typeof c === 'string' ? c : `${c.v}${c.f ? ` =${c.f}` : ''}`)).join('|'))).toEqual([
    '번호|이름|꼴|가로 · 밑변 · 반지름 · X (m)|세로 · 높이 · 각 · Y (m, °)|윗변 (m)|산출식|면적 (m²)|비고',
    '|1층|||||||',
    '1-1|방1|사다리꼴|4.04|6.00|4.00|(4.04 + 4.00) × 6.00 ÷ 2|24.12 =ROUND(ROUND((D3+F3)*E3/2,5),2)|',
    '1-2||네모|0.40|0.60||− 0.40 × 0.60|-0.24 =-ROUND(ROUND(D4*E4,5),2)|',
    '1|방1|소계|||||23.88 =SUM(H3:H4)|',
    '|1층 합계||||||23.88 =SUMIF(C3:C5,"소계",H3:H5)|',
    '|지하|||||||',
    '2-1|방2|세모|4.00|3.00||4.00 × 3.00 ÷ 2|6.00 =ROUND(ROUND(D8*E8/2,5),2)|',
    '2|방2|소계|||||6.00 =SUM(H8:H8)|',
    '|지하 합계||||||6.00 =SUMIF(C8:C9,"소계",H8:H9)|',
    '|합계|||||1 + 2|29.88 =SUMIF(C2:C10,"소계",H2:H10)|',
    '|대지의 넓이||||||180.5|',
    '|건축 면적(1층) ÷ 대지 (%)|||||23.88 ÷ 180.5 × 100|13.23 =ROUND(ROUND((SUMIF(C3:C5,"소계",H3:H5))/H12*100,9),2)|',
    '|연면적(1층) ÷ 대지 (%)|||||23.88 ÷ 180.5 × 100|13.23 =ROUND(ROUND((SUMIF(C3:C5,"소계",H3:H5))/H12*100,9),2)|',
  ]);
  // 23.88 ÷ 180.5 = 0.132299…: 버리면 13.22
  const { columns, rows } = basisSheet(list, { ...D, cutArea: 'floor' }, 'm', (x) => x, site);
  expect([rows.at(-1), columns.length, basisCsv(list, D, 'm', (x) => x, site).rows.map((r) => r.length).every((n) => n === 14)]).toEqual([['', '연면적(1층) ÷ 대지', '23.88 ÷ 180.5 × 100', '13.22 %', ''], 5, true]);
});
