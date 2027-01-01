/** 802차: 평면에 치수 한꺼번에 넣기(PLANDIM)의 셈과, 축선으로 자리 고르기. 도면은 손으로 그리고 답은 손으로 적는다 */
import { beforeEach, expect, it } from 'vitest';
import { commitResults } from '../src/app/modify';
import { type PlanSet, PlanDims, latePlanDims } from '../src/app/plandim';
import { axesIn } from '../src/app/layoutset-pick';
import { INSUNITS_NAMES } from '../src/core/units';
import type { DimensionEntity, LineEntity } from '../src/core/model';
import { createLinearDimension } from '../src/edit/dim/create';
import { isAssociative } from '../src/edit/dim/assoc';
import { axisRegion, headRoom, isAxisName } from '../src/edit/plandim/axes';
import { type TextSpot, laidText } from '../src/edit/plandim/texts';
import { PlanDoc, ctx, dimsIn, planApp } from './plansheet';

beforeEach(() => localStorageStub());
/** 고른 것은 파일마다 이 브라우저에 남는다: 시험끼리 섞이지 않게 비운다 */
function localStorageStub(): void {
  const kept = new Map<string, string>();
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), clear: () => kept.clear(), key: () => null, length: 0 } });
}

const RECT = [-900, -900, 8900, 6900] as const;
function plan(d: PlanDoc, set: Partial<PlanSet> = {}, rect: readonly number[] = RECT) {
  const { st, app } = planApp(d);
  const open = (): PlanDims => {
    const p = new PlanDims(app, st, [...rect] as never);
    Object.assign(p.set, { denom: 100, ...set });
    p.load();
    return p;
  };
  return { st, app, open, p: open() };
}
/** 줄마다의 자리들과 치수선의 높이: `bottom:open 0 2000 … @-1500` */
const rows = (p: PlanDims): string[] => {
  const out = new Map<string, { us: Set<number>; at: number }>();
  for (const d of p.view!.drafts.filter((x) => x.slot !== 'room')) {
    const row = out.get(d.slot) ?? { us: new Set<number>(), at: Math.round(d.flat ? d.dim.defPoint.y : d.dim.defPoint.x) };
    for (const s of d.spots) row.us.add(Math.round(d.flat ? s.p.x : s.p.y));
    out.set(d.slot, row);
  }
  return [...out].map(([slot, r]) => `${slot} ${[...r.us].join(' ')} @${r.at}`).sort();
};
const values = (list: readonly DimensionEntity[]): number[] => list.map((d) => Math.round(d.measurement)).sort((a, b) => a - b);

it('ㄴ자 평면의 네 쪽에서 보이는 면의 귀와 끊긴 벽의 끝만 재고, 세 줄이 같은 두 끝을 쓰고, 끝을 벽의 가운데와 축으로 옮긴다', () => {
  const { p } = plan(new PlanDoc().house().axes());
  expect(rows(p)).toEqual([
    'bottom:all 0 8000 @-3500',
    'bottom:axis 0 100 5000 7900 8000 @-2500',
    'bottom:open 0 2000 3500 6000 6900 8000 @-1500',
    // 개구부가 없는 쪽은 첫 줄이 전체와 같아 넣지 않고, 다음 줄이 그 자리로 온다
    'left:all 0 6000 @-2500',
    'left:axis 0 100 3900 5900 6000 @-1500',
    'right:all 0 6000 @11500',
    'right:axis 0 100 3900 5900 6000 @10500',
    'right:open 0 4000 6000 @9500',
    'top:all 0 8000 @9500',
    'top:axis 0 100 5000 7900 8000 @8500',
    'top:open 0 5000 5800 7000 8000 @7500',
  ]);
  expect([p.view!.read.doubts, p.view!.sides.top.axes, p.view!.read.gaps.map((g) => g.kind).sort()]).toEqual([[], ['X1', 'X2', 'X3'], ['door', 'open', 'window', 'window']]);
  // 방 둘: 가로와 세로가 벽의 안쪽 면에 닿는다. ㄴ자 방의 가로는 더 넓게 쓰이는 폭이다
  expect(p.view!.rooms.map((r) => r.dims.map((a) => `${a.flat ? '가로' : '세로'} ${a.spots.map((s) => Math.round(a.flat ? s.p.x : s.p.y)).join('~')}`))).toEqual([['가로 200~4950', '세로 200~5800'], ['가로 5050~7800', '세로 200~3800']]);
  p.change({ ends: 'center' });
  expect(rows(p).filter((r) => r.startsWith('bottom'))).toEqual(['bottom:all 100 7900 @-3500', 'bottom:axis 100 5000 7900 @-2500', 'bottom:open 100 2000 3500 6000 6900 7900 @-1500']);
  p.change({ ends: 'axis' });
  // 들어간 면의 귀(5,000)는 그 벽의 가운데가 아니라 벽 속을 지나는 축으로 간다. 오른쪽 줄은 축의 줄과 같아져 넣지 않는다
  expect(rows(p).filter((r) => /open/.test(r))).toEqual(['bottom:open 100 2000 3500 6000 6900 7900 @-1500', 'top:open 100 5000 5800 7000 7900 @7500']);
  p.change({ ends: 'face', first: 20, step: 8, denom: 50, off: ['top:open', 'room'] });
  expect([rows(p).filter((r) => /top|bottom:open/.test(r)), p.view!.rooms]).toEqual([['bottom:open 0 2000 3500 6000 6900 8000 @-1000', 'top:all 0 8000 @7400', 'top:axis 0 100 5000 7900 8000 @7000'], []]);
});

it('바깥벽을 나눠 그린 이음이 방의 귀에서 3 mm 떨어져 있어도, 방과 건물의 폭은 벽의 면에서 잰다(807차 검토)', () => {
  const d = new PlanDoc();
  d.layer('벽');
  // 네모마다 닫아 그린 벽. 위의 벽은 4,897에서, 아래의 벽은 3에서 만난다. 칸막이의 면은 4,700과 4,900
  for (const [x0, y0, x1, y1] of [[0, 5800, 4897, 6000], [4897, 5800, 8000, 6000], [0, 0, 3, 200], [3, 0, 8000, 200], [0, 200, 200, 5800], [7800, 200, 8000, 5800], [4700, 200, 4900, 5800]] as const) d.path([x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]);
  const { p } = plan(d);
  const exact = (n: number): number => Math.round(n * 1000) / 1000;
  expect(p.view!.rooms.map((r) => r.dims.map((a) => a.spots.map((s) => exact(a.flat ? s.p.x : s.p.y)).join('~')))).toEqual([['200~4700', '200~5800'], ['4900~7800', '200~5800']]);
  expect(p.view!.drafts.filter((x) => /:all/.test(x.slot)).map((x) => exact(x.dim.measurement)).sort()).toEqual([6000, 6000, 8000, 8000]);
});

it('방의 폭 500 mm가 반올림에서 0.04 mm 모자라도 다른 데서 재지 않는다(810차)', () => {
  const d = new PlanDoc();
  d.doc.header.set('$INSUNITS', 1);
  d.at = { x: 0, y: 0, s: 1 / 25.4, turn: 0.3 };
  d.layer('벽');
  // 높이 500의 긴 자리 위로 가운데만 2 m 더 올라간 방
  d.path([0, 0], [8000, 0], [8000, 900], [5200, 900], [5200, 2900], [2800, 2900], [2800, 900], [0, 900], [0, 0]);
  d.path([200, 200], [7800, 200], [7800, 699.96], [5000, 699.96], [5000, 2700], [3000, 2700], [3000, 699.96], [200, 699.96], [200, 200]);
  const { p } = plan(d, {}, [-200, -200, 500, 500]);
  expect(p.view!.drafts.filter((x) => x.slot === 'room').map((x) => Math.round(x.dim.measurement * 25.4))).toEqual([2000, 500]);
});

it('넣은 치수는 벽과 축에 이어지고 한 번에 되돌아간다. 사람이 먼저 넣은 치수는 다시 넣지 않고 그 줄에 맞춘다', () => {
  const d = new PlanDoc().house().axes();
  const mine = createLinearDimension(d.doc, { x: 0, y: 0, z: 0 }, { x: 2000, y: 0, z: 0 }, { x: 1000, y: -1800, z: 0 });
  const { st, app, open } = plan(d);
  commitResults(app, ctx(), [{ add: [mine] }], 'DIM', { quiet: true });
  const p = open();
  expect([rows(p)[2], p.view!.drafts.filter((x) => x.state === 'same').map((x) => x.slot)]).toEqual(['bottom:open 0 2000 3500 6000 6900 8000 @-1800', ['bottom:open']]);
  const { add } = p.pending;
  expect(p.put(ctx())).toEqual({ added: add, dropped: 0, held: 0, texts: 0 });
  const dims = dimsIn(d.doc);
  expect([dims.length, dims.filter((x) => isAssociative(d.doc, x)).length, p.pending]).toEqual([add + 1, add, { add: 0, drop: 0, text: 0 }]);
  st.session.undo();
  expect(dimsIn(d.doc).map((x) => x.handle)).toEqual([mine.handle]);
});

it('도면을 고친 뒤에는 달라진 것만 바꾸고, 손으로 고친 치수에는 손대지 않고 그 위에 겹쳐 넣지도 않는다', () => {
  const d = new PlanDoc().house();
  d.doc.header.set('$DIMASSOC', 1);
  const { app, st, open, p } = plan(d);
  p.put(ctx());
  // 인쇄하기 전의 살핌(804차): 배치를 보고 있어도 모형의 치수를 본다. 이 브라우저가 그 파일의 고르기를 모르면 말하지 않는다
  const late = (): number => {
    Object.assign(st, { space: '*PAPER_SPACE' });
    const n = latePlanDims(app, st);
    Object.assign(st, { space: '*MODEL_SPACE' });
    return n;
  };
  expect(late()).toBe(0);
  const was = new Map(dimsIn(d.doc).map((x) => [x.handle, x]));
  // 아래 벽의 창을 300 옆으로: 벽의 끝과 마구리
  const move = (e: LineEntity): LineEntity => {
    const go = (q: { x: number; y: number; z: number }) => ((q.x === 2000 || q.x === 3500) && q.y <= 200 && q.y >= 0 ? { ...q, x: q.x + 300 } : q);
    return { ...e, start: go(e.start), end: go(e.end) };
  };
  const lines = d.doc.blocks.get('*MODEL_SPACE')!.entities.filter((e): e is LineEntity => e.type === 'LINE');
  commitResults(app, ctx(), [{ replace: lines.map(move).filter((e, i) => e.start.x !== lines[i]!.start.x || e.end.x !== lines[i]!.end.x) }], 'STRETCH', { quiet: true });
  const next = open();
  expect([next.pending, values(next.view!.stale.map((h) => was.get(h)!))]).toEqual([{ add: 3, drop: 3, text: 0 }, [1500, 2000, 2500]]);
  expect([late(), latePlanDims(app, planApp(d).st)]).toEqual([3, 0]);
  next.put(ctx());
  const now = dimsIn(d.doc);
  expect([now.filter((x) => was.get(x.handle) === x).length, values(now.filter((x) => !was.has(x.handle))), next.pending]).toEqual([was.size - 3, [1500, 2200, 2300], { add: 0, drop: 0, text: 0 }]);
  // 글을 고친 치수의 자리에서 창을 되돌려도 그대로 둔다
  const own = now.find((x) => Math.round(x.measurement) === 2300)!;
  commitResults(app, ctx(), [{ replace: [{ ...structuredClone(own), text: '<> 확인' }] }], 'EDIT', { quiet: true });
  const back = d.doc.blocks.get('*MODEL_SPACE')!.entities.filter((e): e is LineEntity => e.type === 'LINE').map((e) => ({ ...e, start: { ...e.start, x: [2300, 3800].includes(e.start.x) && e.start.y <= 200 && e.start.y >= 0 ? e.start.x - 300 : e.start.x }, end: { ...e.end, x: [2300, 3800].includes(e.end.x) && e.end.y <= 200 && e.end.y >= 0 ? e.end.x - 300 : e.end.x } }));
  commitResults(app, ctx(), [{ replace: back }], 'STRETCH', { quiet: true });
  const last = open();
  expect([last.view!.hands, last.pending, last.view!.drafts.filter((x) => x.state === 'held').map((x) => x.spots.map((s) => Math.round(s.p.x)))]).toEqual([1, { add: 1, drop: 2, text: 0 }, [[0, 2000], [2000, 3500]]]);
  last.put(ctx());
  expect(dimsIn(d.doc).find((x) => x.handle === own.handle)?.text).toBe('<> 확인');
});

it('벽에 이은 치수가 벽을 따라가 좁아지면 그 글만 비켜 놓고, 다시 넓어지면 제자리로 돌린다(803차)', () => {
  const d = new PlanDoc().house();
  const { app, open, p } = plan(d);
  d.doc.header.set('$DIMSCALE', 100);
  p.load();
  p.put(ctx());
  const was = new Map(dimsIn(d.doc).map((x) => [x.handle, x]));
  const texts = (): string[] => dimsIn(d.doc).map((x) => `${x.handle} ${x.dimType & 128} ${Math.round(x.textMid.x)},${Math.round(x.textMid.y)}`);
  const first = texts();
  /** 아래 벽의 창의 왼쪽 끝을 옮긴다. 이은 치수는 따라간다 */
  const slide = (from: number, to: number): void => {
    const go = (q: LineEntity['start']): LineEntity['start'] => (q.x === from && q.y >= 0 && q.y <= 200 ? { ...q, x: to } : q);
    const lines = d.doc.blocks.get('*MODEL_SPACE')!.entities.filter((e): e is LineEntity => e.type === 'LINE' && [e.start, e.end].some((q) => q.x === from && q.y >= 0 && q.y <= 200));
    commitResults(app, ctx(), [{ replace: lines.map((e) => ({ ...e, start: go(e.start), end: go(e.end) })) }], 'STRETCH', { quiet: true });
  };
  slide(2000, 3300);
  const next = open();
  expect(next.pending).toEqual({ add: 0, drop: 0, text: 1 });
  expect(next.put(ctx())).toEqual({ added: 0, dropped: 0, held: 0, texts: 1 });
  const thin = dimsIn(d.doc).find((x) => Math.round(x.measurement) === 200 && x.defPoint.y < 0)!;
  // 같은 치수이고 여전히 이어져 있다. 글은 저마다의 자리에 있고 다시 부르면 바꿀 것이 없다
  expect([was.has(thin.handle), isAssociative(d.doc, thin), !!(thin.dimType & 128), next.pending, next.view!.hands]).toEqual([true, true, true, { add: 0, drop: 0, text: 0 }, 0]);
  const low = dimsIn(d.doc).filter((x) => Math.round(x.defPoint.y) === Math.round(thin.defPoint.y) && x !== thin);
  expect(low.every((x) => Math.abs(x.textMid.x - thin.textMid.x) > 600 || Math.abs(x.textMid.y - thin.textMid.y) > 250)).toBe(true);
  slide(3300, 2000);
  const back = open();
  expect(back.pending).toEqual({ add: 0, drop: 0, text: 1 });
  back.put(ctx());
  expect([texts(), back.view!.hands]).toEqual([first, 0]);
});

it('벽을 따라간 치수의 글이 옆의 글에 바짝 붙어 한 수로 읽히면 비켜 놓는다(817차)', () => {
  const d = new PlanDoc();
  // 아래 벽의 창 1,930과 630. 창 하나를 1,390 옮기면 「1930」의 끝이 「630」에서 4 mm다(글자 높이 500)
  d.layer('벽체');
  for (const [a, b] of [[0, 560], [2490, 4080], [4710, 12000]] as const) d.path([a, 0], [b, 0], [b, 200], [a || 200, 200], ...(a ? [[a, 0] as [number, number]] : []));
  d.path([0, 0], [0, 6000], [12000, 6000], [12000, 0]);
  d.path([200, 200], [200, 5800], [11800, 5800], [11800, 200], [12000, 200]);
  d.layer('창문');
  for (const [a, b] of [[560, 2490], [4080, 4710]] as const) for (const y of [0, 80, 120, 200]) d.line(a, y, b, y);
  d.doc.textStyles.set('STANDARD', { ...d.doc.textStyles.get('STANDARD')!, font: 'romans.shx', fontFamily: '' });
  for (const [k, v] of [['$DIMSCALE', 200], ['$DIMTAD', 1], ['$DIMTXT', 2.5], ['$DIMGAP', 0.625]] as const) d.doc.header.set(k, v);
  const { app, open, p } = plan(d, { denom: 200 }, [-900, -900, 12900, 6900]);
  p.put(ctx());
  const lines = d.doc.blocks.get('*MODEL_SPACE')!.entities.filter((e): e is LineEntity => e.type === 'LINE');
  const go = (q: LineEntity['start']): LineEntity['start'] => ((q.x === 560 || q.x === 2490) && q.y <= 200 ? { ...q, x: q.x + 1390 } : q);
  commitResults(app, ctx(), [{ replace: lines.map((e) => ({ ...e, start: go(e.start), end: go(e.end) })) }], 'STRETCH', { quiet: true });
  open().put(ctx());
  const at = (long: number): TextSpot => laidText(d.doc, dimsIn(d.doc).find((x) => x.defPoint.y < 0 && Math.round(x.measurement) === long)!, null, 0, true);
  const [a, b] = [at(1930), at(630)];
  expect([Math.round(a.v1 - a.v0), a.u1 + 100 < b.u0 || a.v0 > b.v1 || b.v0 > a.v1, open().pending]).toEqual([500, true, { add: 0, drop: 0, text: 0 }]);
});

it('굽은 벽 · 열린 선 · 해치로만 그린 벽 · 벽이 끊기지 않은 창은 자리와 함께 말하고, 거기에 닿는 구간은 재지 않는다', () => {
  const box = (fill: (d: PlanDoc) => void): PlanDims => {
    const d = new PlanDoc().layer('벽체');
    d.path([200, 5800], [200, 200], [4000, 200]);
    d.path([0, 6000], [0, 0], [4000, 0]);
    fill(d);
    return plan(d).p;
  };
  const said = (p: PlanDims): string[] => p.view!.read.doubts.map((x) => x.why).sort();
  // 오른쪽이 반원으로 굽었다(안팎의 두 선이 한 곳): 전체의 끝을 알 수 없는 쪽은 전체를 재지 않고, 곧은 데까지만 잰다
  const round = box((d) => {
    d.path([0, 6000], [4000, 6000]);
    d.path([200, 5800], [4000, 5800]);
    d.arc(4000, 3000, 3000, 270, 450);
    d.arc(4000, 3000, 2800, 270, 450);
  });
  expect([said(round), rows(round)]).toEqual([['curve'], ['bottom:open 0 4000 @-1500', 'left:all 0 6000 @-1500', 'top:open 0 4000 @7500']]);
  // 위 벽의 바깥 선이 2,000 ~ 5,000에서 끊겨 안쪽 면이 들여다보인다
  const loose = box((d) => {
    d.path([4000, 0], [8000, 0], [8000, 6000], [5000, 6000]);
    d.path([4000, 200], [7800, 200], [7800, 5800], [200, 5800]);
    d.path([0, 6000], [2000, 6000]);
  });
  expect(loose.view!.drafts.filter((x) => x.slot === 'top:open').map((x) => Math.round(x.dim.measurement))).toEqual([2000, 3000]);
  expect([said(loose), rows(loose).filter((r) => /top/.test(r))]).toEqual([['loose', 'loose'], ['top:all 0 8000 @8500', 'top:open 0 2000 5000 8000 @7500']]);
  const hatched = box((d) => {
    d.path([4000, 0], [4000, 200]);
    d.path([0, 6000], [4000, 6000], [4000, 5800], [200, 5800]);
    d.add({ type: 'HATCH', patternName: 'SOLID', solid: true, associative: false, hatchStyle: 0, patternType: 1, patternAngle: 0, patternScale: 1, patternDouble: false, elevation: 0, patternLines: [], pixelSize: 0, seedPoints: [], paths: [{ flags: 2, polyline: { verts: Float64Array.from([4000, 0, 0, 4200, 0, 0, 4200, 6000, 0, 4000, 6000, 0]), closed: true }, edges: [] }] });
  });
  expect(said(hatched)).toContain('hatch');
  const glass = box((d) => {
    d.path([4000, 0], [8000, 0], [8000, 6000], [0, 6000]);
    d.path([4000, 200], [7800, 200], [7800, 5800], [200, 5800]);
    d.layer('창호');
    for (const y of [80, 120]) d.line(3000, y, 4500, y);
  });
  expect([said(glass), rows(glass).filter((r) => /bottom/.test(r))]).toEqual([['window'], ['bottom:all 0 8000 @-1500']]);
});

it('벽의 도면층은 이름으로, 없으면 나란한 두 줄로 짐작하고, 마감선과 단면 기호와 홀로 선 기둥과 옆 평면의 치수는 섞지 않는다', () => {
  const d = new PlanDoc().house().axes();
  d.layer('A-WALL-FIN').rect([-30, -30, 8030, 6030]);
  // 단면 기호: 동그라미와 글이 달린 긴 선
  d.layer('A-SECT').axis('A', 2500, true, -2500, 10500);
  d.layer('벽체').rect([-3000, 1000, -2600, 1400]);
  const { p } = plan(d, {}, [-4000, -900, 8900, 6900]);
  expect([p.layers.filter((l) => l.wall).map((l) => l.key), p.view!.read.posts, p.view!.sides.left.axes, rows(p)[2]]).toEqual([['벽체'], 1, ['Y1', 'Y2', 'Y3'], 'bottom:open 0 2000 3500 6000 6900 8000 @-1500']);
  // 벽과 창을 0 도면층에 함께 그린 평면
  const plain = new PlanDoc();
  plain.layer = () => plain;
  expect(rows(plan(plain.house()).p)[1]).toBe('bottom:open 0 2000 3500 6000 6900 8000 @-1500');
  // 바로 아래에 같은 평면이 있고 치수가 이미 놓였다: 그 치수는 이 평면의 것이 아니다
  const two = new PlanDoc();
  two.at = { x: 0, y: -20000, s: 1, turn: 0 };
  two.house();
  two.at = { x: 0, y: 0, s: 1, turn: 0 };
  two.house();
  const { app, st, p: up } = plan(two);
  const low = new PlanDims(app, st, [-900, -20900, 8900, -13100]);
  Object.assign(low.set, { denom: 100 });
  low.load();
  const { add } = up.pending;
  low.put(ctx());
  up.load();
  expect(up.pending).toEqual({ add, drop: 0, text: 0 });
});

it('사람이 넣은 치수가 벽과 맞지 않게 되면 그 위에 포개지 않고 자리를 말하고, 새 글은 도면에 놓인 글을 피한다', () => {
  const d = new PlanDoc().house();
  const mine = createLinearDimension(d.doc, { x: 3500, y: 0, z: 0 }, { x: 6000, y: 0, z: 0 }, { x: 4000, y: -1800, z: 0 });
  const { app, open } = plan(d, { off: ['room'] });
  commitResults(app, ctx(), [{ add: [mine] }], 'DIM', { quiet: true });
  const p = open();
  p.put(ctx());
  expect([p.pending, p.view!.apart]).toEqual([{ add: 0, drop: 0, text: 0 }, []]);
  // 창을 200 옆으로. 이은 치수는 끊어 둔다
  const lines = d.doc.blocks.get('*MODEL_SPACE')!.entities.filter((e): e is LineEntity => e.type === 'LINE' && [e.start, e.end].some((q) => [2000, 3500].includes(q.x) && q.y >= 0 && q.y <= 200));
  const go = (q: LineEntity['start']): LineEntity['start'] => ([2000, 3500].includes(q.x) && q.y >= 0 && q.y <= 200 ? { ...q, x: q.x + 200 } : q);
  commitResults(app, ctx(), [{ replace: lines.map((e) => ({ ...e, start: go(e.start), end: go(e.end) })) }], 'STRETCH', { quiet: true });
  const next = open();
  expect([next.pending.add, next.view!.drafts.filter((x) => x.state === 'held').map((x) => x.spots.map((s) => Math.round(s.p.x))), next.view!.apart.map((q) => [Math.round(q.x), Math.round(q.y)])]).toEqual([next.pending.drop, [[3700, 6000]], [[4750, -1800]]]);
  next.put(ctx());
  expect(dimsIn(d.doc).filter((x) => Math.round(x.defPoint.y) === -1800 && x.measurement > 2200).map((x) => x.handle)).toEqual([mine.handle]);

  // 글이 구간에 들지 않아 비켜 놓일 자리에 이미 다른 치수의 글이 있다
  const wide = new PlanDoc().house();
  wide.doc.header.set('$DIMSCALE', 200);
  const first = plan(wide, { off: ['room'] });
  const door = (q: PlanDims): DimensionEntity => q.view!.drafts.find((x) => x.slot === 'bottom:open' && Math.round(x.spots[0].p.x) === 6000)!.dim;
  const at = door(first.p).textMid;
  const far = createLinearDimension(wide.doc, { x: 0, y: 0, z: 0 }, { x: 1000, y: 0, z: 0 }, { x: 500, y: -6000, z: 0 });
  commitResults(first.app, ctx(), [{ add: [Object.assign(far, { textMid: at, dimType: far.dimType | 128 })] }], 'DIM', { quiet: true });
  const again = door(first.open()).textMid;
  expect(Math.max(Math.abs(again.x - at.x), Math.abs(again.y - at.y))).toBeGreaterThan(400);
});

it('m로 그려 돌려 놓은 평면도 벽을 따라 재고, 단위가 없으면 크기로 짐작한다', () => {
  for (const unitless of [false, true]) {
    const d = new PlanDoc();
    d.doc.header.set('$INSUNITS', unitless ? 0 : Number(Object.entries(INSUNITS_NAMES).find(([, v]) => v.mm === 1000)![0]));
    d.at = { x: 200000, y: 450000, s: 0.001, turn: Math.PI / 6 };
    d.arc = () => '';
    d.house();
    const { p } = plan(d, {}, [199990, 449990, 200020, 450020]);
    const low = p.view!.drafts.filter((x) => x.slot === 'bottom:open');
    expect(low.map((x) => +x.dim.measurement.toFixed(6))).toEqual([2, 1.5, 2.5, 0.9, 1.1]);
    expect(low.every((x) => Math.abs(x.dim.rotation - Math.PI / 6) < 1e-6)).toBe(true);
  }
});

it('축의 이름 두 짝으로 고른 자리는 그 축들이 있는 평면마다 하나이고, 꺾어 낸 이름표와 여유까지 셈한다', () => {
  const d = new PlanDoc();
  d.at = { x: 0, y: 0, s: 1, turn: 0 };
  d.house().axes();
  d.text('지상 1층 평면도', 2500, -7000, { h: 500 });
  d.at = { x: 30000, y: 0, s: 1, turn: 0 };
  d.house().axes();
  // 이웃 축에 붙어 꺾어 낸 축
  d.layer('중심선').line(5600, 7000, 5600, -5000);
  d.line(5600, -5000, 6000, -5600);
  d.add({ type: 'CIRCLE', center: { x: 30000 + 6222, y: -5933, z: 0 }, radius: 400 });
  d.text('X2a', 6222, -5933, { h: 250, align: 1, layer: '중심선' });
  const { st, app } = planApp(d);
  Object.assign(st, { scenes: new Map([['*MODEL_SPACE', { bounds: { minX: -5799.98, minY: -7000, maxX: 39000, maxY: 7000 } }]]) });
  // 모형의 범위는 동그라미를 꺾은선으로 편 것이라, 맨 왼쪽 이름표는 그 끝점이 조금 밖에 있다
  const found = axesIn(app, st);
  expect(found.map(({ plan: q, title }) => [title, q.x.map((a) => a.axis.name).join(), q.y.map((a) => a.axis.name).join()])).toEqual([['지상 1층 평면도', 'X1,X2,X3', 'Y1,Y2,Y3'], ['', 'X1,X2,X2a,X3', 'Y1,Y2,Y3']]);
  expect(found.map(({ plan: q }) => axisRegion(q, ['X1', 'X2', 'Y3', 'Y1'], 500)?.map((c) => [Math.round(c.x), Math.round(c.y)]))).toEqual([[[-400, -400], [5500, -400], [5500, 6400], [-400, 6400]], [[29600, -400], [35500, -400], [35500, 6400], [29600, 6400]]]);
  expect([axisRegion(found[0]!.plan, ['X1', 'X2a', 'Y1', 'Y3'], 0), Math.round(headRoom(found[0]!.plan))]).toEqual([null, 5900]);
  // 단위를 적지 않은 m 도면: 이름표가 달린 가장 긴 선으로 짐작한다
  const small = new PlanDoc();
  small.doc.header.set('$INSUNITS', 0);
  for (const x of [0, 24]) ((small.at = { x, y: 0, s: 0.001, turn: 0 }), small.house().axes());
  const m = planApp(small);
  Object.assign(m.st, { scenes: new Map([['*MODEL_SPACE', { bounds: { minX: -5.79998, minY: -5.79998, maxX: 33, maxY: 7 } }]]) });
  expect(axesIn(m.app, m.st).map(({ plan: q }) => q.x.length + q.y.length)).toEqual([6, 6]);
  expect(['A-GRID', 'S-COL-CEN', '중심선', '평면|축선', 'CENTERLINE', 'A-GRIDFLOOR', 'CENTRAL', '축척'].map(isAxisName)).toEqual([true, true, true, true, true, false, false, false]);
});

it('붙은 두 축의 동그라미가 겹쳐 한 축의 끝에 이름표 둘이 걸려도 제 이름을 읽는다(803차 검토)', () => {
  // 이름표를 찾는 차례는 놓인 자리에 달렸다: 자리를 옮겨 가며 본다
  const read = [0, -90, -180, -270, -360].map((y0) => {
    const d = new PlanDoc();
    d.at = { x: 0, y: y0, s: 1, turn: 0 };
    const ring = (x: number, y: number, name: string): void => {
      d.add({ type: 'CIRCLE', center: { x, y: y + y0, z: 0 }, radius: 400 });
      d.text(name, x, y, { h: 300, align: 1, layer: '중심선' });
    };
    d.layer('중심선');
    // X2와 X3은 480 떨어졌다. X2를 X3 쪽으로 꺾어 내, 꺾은 선의 끝(2800, -5700)이 X3의 동그라미(2780, -5600) 안에 든다
    for (const [x, name] of [[2780, 'X3'], [125, 'X1'], [6920, 'X4']] as const) (d.line(x, 9000, x, -5200), ring(x, -5600, name));
    d.line(2300, 9000, 2300, -5200);
    d.line(2300, -5200, 2800, -5700);
    ring(2800 + 400 * Math.SQRT1_2, -5700 - 400 * Math.SQRT1_2, 'X2');
    for (const [y, name] of [[125, 'Y1'], [8000, 'Y2']] as const) (d.line(-3000, y, 9000, y), ring(-3400, y, name));
    const { st, app } = planApp(d);
    Object.assign(st, { scenes: new Map([['*MODEL_SPACE', { bounds: { minX: -3800, minY: -6800, maxX: 9000, maxY: 9000 } }]]) });
    return axesIn(app, st).map(({ plan: q }) => q.x.map((a) => `${a.axis.name}@${Math.round(a.at)}`).join(' ')).join('/');
  });
  expect([...new Set(read)]).toEqual(['X1@125 X2@2300 X3@2780 X4@6920']);
});

it('칸막이의 끝이 개구부와 개구부 사이의 짧은 벽을 마주 보면 그 사이가 문 자리라 방이 둘이다: 돌려 놓은 평면도 같다(806차)', () => {
  // 벽을 네모들로 그렸다. 아래벽은 창과 빈 자리가 끊어 610 길이의 토막이 남고, 칸막이는 그 토막에서 890 떨어져 끝난다. 전에는 90도 돌린 것에서 방이 하나였다
  const sizes = (turn: number): string[] => {
    const d = new PlanDoc().layer('벽체');
    d.at = { x: 0, y: 0, s: 1, turn };
    for (const r of [[0, 0, 2710, 200], [3740, 0, 4350, 200], [5820, 0, 8000, 200], [0, 0, 200, 6000], [7800, 0, 8000, 6000], [0, 5800, 8000, 6000], [3970, 1090, 4170, 5800]]) d.rect(r as never);
    d.layer('창호');
    for (const y of [0, 60, 100, 200]) d.line(2710, y, 3740, y);
    const { p } = plan(d, {}, turn ? [-7000, -900, 900, 8900] : [-900, -900, 8900, 7000]);
    return p.view!.rooms.map((r) => r.dims.map((a) => ((n) => Math.max(...n) - Math.min(...n))(a.spots.map((s) => Math.round(a.flat ? s.p.x : s.p.y)))).sort((a, b) => a - b).join(' ')).sort();
  };
  expect([sizes(0), sizes(Math.PI / 2)]).toEqual([['3630 5600', '3770 5600'], ['3630 5600', '3770 5600']]);
});

it('ㄷ자로 들어간 바깥 자리의 귀 옆에 창이 바짝 붙어도 그 자리를 방으로 보지 않는다(807차)', () => {
  // 가운데가 위로 1,290 열린 평면. 왼쪽 날개의 안쪽 벽 창은 귀에서 290 떨어졌다. 전에는 창의 옆면과 위 면을 벽 끝으로 읽어 1,290 × 3,870의 방을 하나 더 쟀다
  const d = new PlanDoc().layer('벽체');
  d.path([3240, 8930], [3240, 9220], [0, 9220], [0, 0], [7710, 0], [7710, 9220], [4530, 9220], [4530, 5060], [3240, 5060], [3240, 7580], [3040, 7580], [3040, 4860], [4730, 4860], [4730, 9020], [7510, 9020], [7510, 200], [200, 200], [200, 9020], [3040, 9020], [3040, 8930], [3240, 8930]);
  d.layer('창호');
  for (const x of [3100, 3180]) d.line(x, 7580, x, 8930);
  const { p } = plan(d, {}, [-900, -900, 8700, 10200]);
  expect([p.view!.read.gaps.map((g) => g.kind), p.view!.read.rooms.length]).toEqual([['window'], 1]);
});

it('옆벽에 붙여 연 문짝 뒤의 벽 면을 문짝으로 보지 않고, 창 옆면까지 이어진 옆벽에 붙은 문도 찾는다(816차)', () => {
  // 아래 벽의 문이 칸막이 100에 붙어 열린다: 문짝이 칸막이의 오른쪽 면(2,900 길이의 첫 토막 900) 위에 놓인다
  const d = new PlanDoc().layer('벽체');
  d.path([3000, 200], [3000, 1100]);
  d.path([3000, 1100], [3000, 5800], [7800, 5800], [7800, 200], [3900, 200], [3900, 0], [8000, 0], [8000, 6000], [0, 6000], [0, 0], [3000, 0], [3000, 200]);
  d.path([2900, 200], [200, 200], [200, 5800], [2900, 5800], [2900, 200]);
  d.layer('문');
  d.line(3000, 200, 3000, 1100);
  d.arc(3000, 200, 900, 0, 90);
  const { p } = plan(d, {}, [-900, -900, 8900, 6900]);
  expect([p.view!.read.gaps.map((g) => [g.kind, Math.round(g.w)]), p.view!.read.rooms.length, p.view!.read.doubts]).toEqual([[['door', 900]], 2, []]);
});

it('다른 벽이 조금 먼저 끝나도 벽 끝의 두 면을 가르지 않는다(816차)', () => {
  // 아래 벽의 두 면은 3,000과 3,000.3에서, 위 벽은 2,995.2에서 끝난다. 전에는 앞의 것부터 5 mm로 묶어 아래의 두 면이 갈렸다
  const d = new PlanDoc().layer('벽체');
  d.path([2995.2, 6000], [0, 6000], [0, 0], [3000, 0], [3000.3, 200], [200, 200], [200, 5800], [2995.2, 5800], [2995.2, 6000]);
  d.path([4800, 0], [8000, 0], [8000, 6000], [3900, 6000], [3900, 5800], [7800, 5800], [7800, 200], [4800, 200], [4800, 0]);
  const { p } = plan(d, {}, [-900, -900, 8900, 6900]);
  expect(p.view!.read.gaps.map((g) => `${g.kind} ${Math.round(g.w)}`).sort()).toEqual(['open 1800', 'open 905']);
});

it('기둥에서 먼 벽 끝까지를 넓게 트인 데로 묶어 그 앞의 문을 놓치지 않는다(816차)', () => {
  // 왼쪽 바깥벽 250에 붙은 기둥 600, 거기서 나온 칸막이 100이 x = 3,900에서 아래로 꺾인다. 그 귀(4,000)와 다음 칸막이(4,900) 사이가 문이다
  const d = new PlanDoc().layer('벽체');
  d.path([0, 3700], [0, 200], [8000, 200], [8000, 0], [-250, 0], [-250, 8000], [0, 8000], [0, 4300]);
  d.path([350, 4050], [4000, 4050], [4000, 200]);
  d.path([350, 3950], [3900, 3950], [3900, 200]);
  d.path([8000, 3950], [4900, 3950], [4900, 4050], [8000, 4050]);
  d.layer('기둥').rect([-250, 3700, 350, 4300]);
  d.layer('문');
  d.line(4000, 4050, 4000, 4950);
  d.arc(4000, 4050, 900, 0, 90);
  const { p } = plan(d, {}, [-900, -900, 8900, 8900]);
  expect(p.view!.read.gaps.map((g) => `${g.kind} ${Math.round(g.w)}${g.wide ? ' 넓음' : ''}`)).toEqual(['door 900']);
});

it('타원으로 굽은 벽의 세운 토막 곁은 재지 않는다(825차)', () => {
  // 왼쪽은 네모, 오른쪽 끝은 가로 1,800 · 세로 2,500인 반쪽 타원이고 그 가운데에 창이 있다
  const d = new PlanDoc();
  d.layer('벽체').path([4000, 0], [0, 0], [0, 5000], [4000, 5000]);
  d.path([4000, 200], [200, 200], [200, 4800], [4000, 4800]);
  const oval = (t: number, from: number, to: number): void => void d.add({ type: 'ELLIPSE', center: { x: 4000, y: 2500, z: 0 }, majorAxis: { x: 0, y: 2500 - t, z: 0 }, ratio: (1800 - t) / (2500 - t), startParam: from - Math.PI / 2, endParam: to - Math.PI / 2, extrusion: { x: 0, y: 0, z: 1 } });
  for (const t of [0, 200]) (oval(t, -Math.PI / 2, -0.3), oval(t, 0.3, Math.PI / 2));
  for (const a of [-0.3, 0.3]) d.line(4000 + 1800 * Math.cos(a), 2500 + 2500 * Math.sin(a), 4000 + 1600 * Math.cos(a), 2500 + 2300 * Math.sin(a));
  d.layer('창호');
  for (const t of [80, 120]) oval(t, -0.3, 0.3);
  const { p } = plan(d);
  // 오른쪽에서는 모두 굽은 벽이다: 둘레의 네모까지의 곧은 데도, 창의 끝도 재지 않는다
  expect(rows(p).filter((r) => r.startsWith('right'))).toEqual([]);
});

it('굽은 벽은 바깥 면의 반지름과, 벽과 창의 끝에서 끝까지의 호의 길이를 재고, 벽을 고치면 다시 맞춘다(807차)', () => {
  const d = new PlanDoc().layer('벽체');
  d.path([4000, 0], [0, 0], [0, 6000], [4000, 6000]);
  d.path([4000, 200], [200, 200], [200, 5800], [4000, 5800]);
  // 반원의 -20 ~ 10도가 창이다: 70도 · 30도 · 80도
  const [turn, spot] = [Math.PI / 180, (r: number, a: number) => ({ x: 4000 + r * Math.cos((a * Math.PI) / 180), y: 3000 + r * Math.sin((a * Math.PI) / 180), z: 0 })];
  const jamb = (a: number): string => d.line(spot(2800, a).x, spot(2800, a).y, spot(3000, a).x, spot(3000, a).y);
  const arcs = [3000, 2800].map((r) => [d.arc(4000, 3000, r, 270, 340), d.arc(4000, 3000, r, 10, 90)] as const);
  const [turn0, side] = [jamb(-20), jamb(10)];
  d.layer('창호');
  const glass = [2870, 2930].map((r) => d.arc(4000, 3000, r, 340, 370));
  const { st, app, p, open } = plan(d, {}, [-900, -900, 8900, 6900]);
  const told = (): string[] => dimsIn(st.doc).flatMap((x) => (x.subtype === 'ARC_DIMENSION' ? [`호 ${Math.round(x.measurement)}`] : (x.dimType & 7) === 4 ? [`반지름 ${Math.round(x.measurement)}`] : [])).sort();
  const at = (...list: number[]): string[] => [...list.map((a) => `호 ${Math.round(a * turn * 3000)}`), '반지름 3000'].sort();
  p.put(ctx());
  // 창으로 끊긴 벽의 안쪽도 방이다
  expect([told(), p.pending, p.view!.read.rooms.length]).toEqual([at(70, 30, 80, 180), { add: 0, drop: 0, text: 0 }, 1]);
  // 창을 10도 넓힌다: 창과 그 옆 벽의 둘만 바뀐다
  const now = (h: string): object => st.doc.entityIndex.get(h)!;
  commitResults(app, ctx(), [{ replace: [...arcs.map(([, h]) => ({ ...now(h), startAngle: 20 * turn })), ...glass.map((h) => ({ ...now(h), endAngle: 380 * turn })), { ...now(side), start: spot(2800, 20), end: spot(3000, 20) }] as never }], 'EDIT', { quiet: true });
  // 벽에 이어져 있어 그 자리에서 함께 바뀐다(808차). 벽을 따라간 것이라 사람이 고친 것이 아니다
  const next = open();
  expect([told(), next.pending, next.view!.hands, latePlanDims(app, st)]).toEqual([at(70, 40, 70, 180), { add: 0, drop: 0, text: 0 }, 0, 0]);
  // 벽을 통째로 옮기고 되돌려도, 바깥벽을 두껍게 해도(반지름 3000 → 3100) 따라간다. 줄은 바깥 면에서 그만큼 떨어져 있다
  const thick = arcs[0]!;
  commitResults(app, ctx(), [{ replace: [...thick.map((h) => ({ ...now(h), radius: 3100 })), ...[-20, 20].map((a, i) => ({ ...now([turn0, side][i]!), end: spot(3100, a) }))] as never }], 'EDIT', { quiet: true });
  const wide = open();
  const line = dimsIn(st.doc).filter((x) => x.subtype === 'ARC_DIMENSION').map((x) => Math.round(Math.hypot(x.defPoint.x - 4000, x.defPoint.y - 3000) - 3100));
  expect([told(), wide.view!.hands, wide.view!.rounds.list.every((x) => x.state === 'same'), new Set(line).size]).toEqual([[70, 40, 70, 180].map((a) => `호 ${Math.round(a * turn * 3100)}`).concat('반지름 3100').sort(), 0, true, 2]);
  commitResults(app, ctx(), [{ replace: [...thick.map((h) => ({ ...now(h), radius: 3000 })), ...[-20, 20].map((a, i) => ({ ...now([turn0, side][i]!), end: spot(3000, a) }))] as never }], 'EDIT', { quiet: true });
  // 사람이 글을 고친 것은 그대로 두고 겹쳐 넣지 않는다. 끄면 넣지도 빼지도 않는다
  const radius = dimsIn(st.doc).find((x) => (x.dimType & 7) === 4 && !x.subtype)!;
  commitResults(app, ctx(), [{ replace: [{ ...radius, text: 'R 확인' }] as never }], 'EDIT', { quiet: true });
  const kept = open();
  expect([kept.pending, kept.view!.hands]).toEqual([{ add: 0, drop: 0, text: 0 }, 1]);
  // 옆에 그린 다른 평면을 잴 때 이 평면의 굽은 벽 치수를 빼자고 하지 않는다
  const aside = new PlanDims(app, st, [20000, -900, 29000, 7000]);
  commitResults(app, ctx(), [{ add: [0, 200].flatMap((k) => [[k, k, 6000 - k, k], [6000 - k, k, 6000 - k, 6000 - k], [6000 - k, 6000 - k, k, 6000 - k], [k, 6000 - k, k, k]].map(([x0, y0, x1, y1]) => ({ ...now(side), handle: '', start: { x: 21000 + x0!, y: y0!, z: 0 }, end: { x: 21000 + x1!, y: y1!, z: 0 } }))) as never }], 'COPY', { quiet: true });
  expect([aside.load(), aside.pending.drop, aside.view!.marked]).toEqual([true, 0, 0]);
  kept.toggle('round', false);
  expect(kept.pending).toEqual({ add: 0, drop: 0, text: 0 });
});
