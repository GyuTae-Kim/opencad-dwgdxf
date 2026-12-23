// @vitest-environment jsdom
/**
 * 배치에서 뷰포트 너머의 모형 객체에, 모형에서 블록 참조 안의 객체에 치수를 새로 잇기(771차). 진짜 App의 명령으로 그리고, 이어진 객체의 경로 · 점의 자리 · 값을
 * 앱의 셈을 쓰지 않고 따로 구해 견준다(linkscene.ts). 어긋난 것은 모아서 끝에 한 번 단언한다.
 */
import { describe, expect, it, vi } from 'vitest';
import { type DimensionEntity, type LineEntity, MODEL_SPACE } from '../../src/core/model';
import { applyOverrides } from '../../src/edit/annot/override';
import { dimAssocOf } from '../../src/edit/dim/assoc';
import { affRotate, affTranslate } from '../../src/edit/geom/math';
import { line } from '../edit/make';
import { makeApp } from '../polish/real-app';
import { type Act, Hand, SHAPES, cases, gap, turned } from './linkdrive';
import { type Target, type Want, type XY, verify } from './linkscene';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

describe('뷰포트 너머를 잡은 점마다', () => {
  it('정렬 치수가 뷰포트와 그 객체에 이어지고 값이 모형의 길이다', async () => {
    const x = new Hand(makeApp()).scene();
    const bad: string[] = [];
    const from = x.s.spots['폴리선 꼭짓점']!;
    for (const [i, [name, spot]] of Object.entries(x.s.spots).entries()) {
      if (spot === from) continue;
      const view = i % 2 ? 'v' : 'w';
      const [d, ...more] = await x.run('DIMALIGNED', { spot: from, view }, { spot, view }, '20,20');
      const tag = `${view} ${name}`;
      if (!d || more.length) bad.push(`${tag}: 치수 ${more.length + (d ? 1 : 0)}개`);
      else bad.push(...verify(x.h.doc, x.s, d, { view, spots: [from, spot.link ? spot : null], value: gap }, tag));
    }
    expect(bad).toEqual([]);
  });
});

/** 표를 한 도면에 모두 그린다: 치수마다 이어져야 하는 것 */
async function draw(x: Hand, view: string | null, bad: string[]): Promise<[string, string, Want][]> {
  const out: [string, string, Want][] = [];
  for (const [name, command, acts, wants] of cases(x, view)) {
    const tag = `${view ?? '모형'} ${name}`;
    const got = await x.run(command, ...acts);
    if (got.length !== wants.length) bad.push(`${tag}: 치수 ${got.length}개`);
    got.forEach((d, i) => wants[i] && out.push([tag, d.handle, { ...wants[i]!, view }]));
  }
  return out;
}
const look = (x: Hand, list: [string, string, Want][], when: string): string[] =>
  list.flatMap(([tag, h, w]) => {
    const d = x.h.doc.entityIndex.get(h) as DimensionEntity | undefined;
    return d ? verify(x.h.doc, x.s, d, w, `${when} | ${tag}`) : [`${when} | ${tag}: 없다`];
  });

describe('치수의 종류마다', () => {
  it('새로 이어지고, 형상과 뷰포트를 고치면 따라가고, 되돌리면 제자리다', async () => {
    const x = new Hand(makeApp()).scene();
    const bad: string[] = [];
    const list = [...(await draw(x, 'v', bad)), ...(await draw(x, 'w', bad))];
    bad.push(...look(x, list, '그린 뒤'));
    x.shift(affTranslate(37, -21), SHAPES);
    bad.push(...look(x, list, '옮긴 뒤'));
    x.shift(affRotate(0.2), SHAPES);
    bad.push(...look(x, list, '돌린 뒤'));
    const [v, w] = [x.view('v'), x.view('w')];
    x.replace({ ...v, center: { ...v.center, x: v.center.x + 9 }, viewHeight: v.viewHeight * 1.3 }, { ...w, twistAngle: w.twistAngle + 0.4 });
    bad.push(...look(x, list, '뷰포트를 고친 뒤'));
    for (let i = 0; i < 3; i++) x.h.st.session.undo();
    bad.push(...look(x, list, '되돌린 뒤'));
    expect(bad).toEqual([]);
  });
});

/** 형상을 옮기고 뷰포트를 고친 뒤 되돌린다 */
function shake(x: Hand, list: [string, string, Want][], when: string): string[] {
  const bad = look(x, list, when);
  x.shift(affTranslate(-64, 45), SHAPES);
  const vs = ['v', 'w'].flatMap((n) => x.view(n) ?? []);
  if (vs.length) x.replace(...vs.map((v) => ({ ...v, viewCenter: { x: v.viewCenter.x + 150, y: v.viewCenter.y - 80 }, viewHeight: v.viewHeight * 0.8 })));
  const inner = [x.get('l')!, x.get('n')!].map((e) => (e.type === 'LINE' ? { ...e, end: { ...e.end, x: e.end.x + 25, y: e.end.y - 40 } } : e));
  x.replace(...inner);
  bad.push(...look(x, list, `${when} 고친 뒤`));
  for (let i = 0; i < (vs.length ? 3 : 2); i++) x.h.st.session.undo();
  bad.push(...look(x, list, `${when} 되돌린 뒤`));
  for (let i = 0; i < (vs.length ? 3 : 2); i++) x.h.st.session.redo();
  bad.push(...look(x, list, `${when} 다시 한 뒤`));
  return bad;
}

describe('저장하고 다시 연 뒤에도', () => {
  it.each([
    ['dxf', 'v'],
    ['dwg', 'w'],
  ] as const)('배치의 치수가 따라간다: %s', async (kind, view) => {
    const x = new Hand(makeApp()).scene(undefined, { x: 4187310.5, y: 512044.25 });
    const bad: string[] = [];
    const list = await draw(x, view, bad);
    await x.reopen(kind);
    bad.push(...shake(x, list, '다시 연 뒤'));
    expect(bad).toEqual([]);
  });
});

describe('모형 공간에서 블록 참조 안의 형상에', () => {
  it('잡은 점마다 이어지고, 삽입이나 블록의 정의를 고치면 따라간다', async () => {
    const x = new Hand(makeApp()).scene({});
    x.h.st.space = MODEL_SPACE;
    const bad: string[] = [];
    const list = await draw(x, null, bad);
    const from = x.s.spots['폴리선 꼭짓점']!;
    for (const [name, spot] of Object.entries(x.s.spots)) {
      if (spot === from) continue;
      const [d] = await x.run('DIMALIGNED', { spot: from, view: null }, { spot, view: null }, '20,20');
      if (d) list.push([`점 ${name}`, d.handle, { view: null, spots: [from, spot.link ? spot : null], value: gap }]);
      else bad.push(`점 ${name}: 치수가 없다`);
    }
    bad.push(...shake(x, list, '그린 뒤'));
    await x.reopen('dwg');
    bad.push(...shake(x, list, '다시 연 뒤'));
    expect(bad).toEqual([]);
  });
});

/** 종이의 선(이름 z): 두 끝을 표적으로 */
function paperLine(x: Hand, a: XY, b: XY): [Target, Target] {
  const { st } = x.h;
  const e = Object.assign(line(a.x, a.y, b.x, b.y), { handle: st.session.newHandle(), owner: st.doc.blocks.get(x.key)!.recordHandle, paperSpace: true });
  st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: x.key, entity: e }] });
  const end = (k: 'start' | 'end'): Target => ({ snap: 'end', ids: [e.handle], link: true, at: (g) => (g(e.handle) as LineEntity | undefined)?.[k] ?? null });
  return [end('start'), end('end')];
}
const lfac = (d: DimensionEntity | undefined) => d?.overrides?.[144];
const mode = (x: Hand, v: number) => x.h.st.session.commit({ label: 'DIMASSOC', ops: [{ kind: 'header', name: '$DIMASSOC', before: x.h.doc.header.get('$DIMASSOC'), after: v }] });
/** 두 정의점의 종이 거리 */
const apart = (d: DimensionEntity) => Math.hypot(d.defPoint3.x - d.defPoint2.x, d.defPoint3.y - d.defPoint2.y);
/** 값이 종이의 거리이고 배율 재지정이 없는지 */
const flat = (d: DimensionEntity, tag: string): string[] => (Math.abs(d.measurement - apart(d)) < 1e-9 && lfac(d) === undefined ? [] : [`${tag}: ${d.measurement} (종이 ${apart(d)}, 재지정 ${lfac(d)})`]);

describe('섞어 잡은 점은', () => {
  it('뷰포트 너머를 잇지 않고 종이의 길이로 잰다. 각도는 이을 수 있는 것만 잇는다', async () => {
    const x = new Hand(makeApp()).scene();
    const { spots } = x.s;
    const bad: string[] = [];
    const [z0, z1] = paperLine(x, { x: 20, y: 250 }, { x: 120, y: 270 });
    const p = { spot: z0, view: null };
    const at = (n: string, view: string | null = 'v'): Act => ({ spot: spots[n]!, view });
    const go = async (tag: string, command: string, acts: Act[], want: Want, paper = true) => {
      const [d, more] = await x.run(command, ...acts);
      if (!d || more) return bad.push(`${tag}: 치수 ${d ? 2 : 0}개`);
      bad.push(...verify(x.h.doc, x.s, d, want, tag), ...(paper ? flat(d, tag) : []));
    };
    const none: Want = { view: null, spots: [null, null] };
    await go('모형과 종이', 'DIMALIGNED', [at('끝점'), p, '10,10'], { view: null, spots: [null, z0] });
    await go('종이와 모형', 'DIMALIGNED', [p, at('블록 끝점'), '10,10'], { view: null, spots: [z0, null] });
    await go('두 뷰포트', 'DIMALIGNED', [at('끝점'), at('다른 끝점', 'w'), '10,10'], none);
    await go('모형과 빈 자리', 'DIMALIGNED', [at('끝점'), '30,40', '10,10'], none);
    await go('DIM의 모형과 종이', 'DIM', [at('끝점'), p, '10,200', ''], { view: null, spots: [null, z0] });
    await go('세 점 가운데 하나가 빈 자리', 'DIMANGULAR', ['', at('교차점'), at('다른 끝점'), '60,190', '110,150'], { view: 'v', spots: [spots['다른 끝점']!, null, spots.교차점!] }, false);
    await go('세 점 가운데 하나가 종이의 객체', 'DIMANGULAR', ['', at('교차점'), at('다른 끝점'), p, '110,150'], { view: null, spots: [null, z0, null] }, false);
    await go('모형의 선과 종이의 선', 'DIMANGULAR', [{ click: { x: 2600, y: 0 }, view: 'v' }, { click: { x: 70, y: 260 } }, '150,200'], { view: null, spots: [null, null, z0, z1] }, false);
    await go('원과 종이의 점', 'DIMANGULAR', [{ click: { x: 2100, y: 1200 }, view: 'v' }, p, '100,240'], { view: null, spots: [null, z0, null] }, false);
    expect(bad).toEqual([]);
  });

  it('이어서 그린 치수는 앞 치수와 같은 뷰포트의 점일 때만 잇는다', async () => {
    const x = new Hand(makeApp()).scene();
    const { spots } = x.s;
    const bad: string[] = [];
    const S = (n: string, view = 'v'): Act => ({ spot: spots[n]!, view });
    const [a0, a1, mid, cor, blk] = [spots.끝점!, spots['다른 끝점']!, spots.교차점!, spots['폴리선 꼭짓점']!, spots['블록 끝점']!];
    const across = (p: XY[]) => Math.abs(p[1]!.x - p[0]!.x);
    const one = async (tag: string, command: string, acts: Act[], want: Want): Promise<DimensionEntity | undefined> => {
      const ds = await x.run(command, ...acts);
      if (ds.length !== 1) bad.push(`${tag}: 치수 ${ds.length}개`);
      if (ds[0]) bad.push(...verify(x.h.doc, x.s, ds[0], want, tag));
      return ds[0];
    };
    const first = () => one('처음', 'DIMLINEAR', [S('끝점'), S('교차점'), 'H', '100,60'], { view: 'v', spots: [a0, mid], value: across });
    await first();
    await one('연속', 'DIMCONTINUE', [S('다른 끝점'), '', ''], { view: 'v', spots: [mid, a1], value: across });
    await one('연속 또', 'DIMCONTINUE', [S('블록 끝점'), '', ''], { view: 'v', spots: [a1, blk], value: across });
    await first();
    await one('기준선', 'DIMBASELINE', [S('폴리선 꼭짓점'), '', ''], { view: 'v', spots: [a0, cor], value: across });
    await first();
    const [other] = await x.run('DIMCONTINUE', S('다른 끝점', 'w'), '', '');
    bad.push(...verify(x.h.doc, x.s, other!, { view: null, spots: [null, null] }, '다른 뷰포트로 연속'));
    if (lfac(other) !== undefined || Math.abs(other!.measurement - Math.abs(other!.defPoint3.x - other!.defPoint2.x)) > 1e-9) bad.push(`다른 뷰포트로 연속: 값 ${other!.measurement}`);
    await one('각도', 'DIMANGULAR', ['', S('교차점'), S('다른 끝점'), S('중간점'), '110,130'], { view: 'v', spots: [a1, spots.중간점!, mid] });
    await one('각도 연속', 'DIMCONTINUE', [S('호의 중심'), '', ''], { view: 'v', spots: [spots.중간점!, spots['호의 중심']!, mid], value: (p) => turned(p[2]!, p[0]!, p[2]!, p[1]!) });
    await one('세로좌표', 'DIMORDINATE', [S('폴리선 꼭짓점'), 'X', '160,170'], { view: 'v', spots: [null, cor] });
    const o = await one('세로좌표 연속', 'DIMCONTINUE', [S('다른 끝점'), '', ''], { view: 'v', spots: [null, a1] });
    if (Math.abs((lfac(o) as number) + 50) > 1e-9) bad.push(`세로좌표 연속: 재지정 ${lfac(o)}`);
    await one('DIM 처음', 'DIM', [S('끝점'), S('교차점'), '100,60', 'C', '', S('다른 끝점'), '', '', ''], { view: 'v', spots: [a0, mid] });
    expect(bad).toEqual(['DIM 처음: 치수 2개']);
    const last = x.dims().at(-1)!;
    expect(verify(x.h.doc, x.s, last, { view: 'v', spots: [mid, a1], value: across }, 'DIM 연속')).toEqual([]);
  });
});

describe('뷰포트의 꼴과 DIMASSOC', () => {
  it('겹친 자리는 스냅이 고른 뷰포트에, 입체 뷰와 가려진 것에는 잇지 않는다', async () => {
    const x = new Hand(makeApp()).scene({
      v: { id: 2, status: 2, center: { x: 100, y: 100, z: 0 }, width: 190, height: 130, viewHeight: 6500, viewCenter: { x: 1400, y: -200 } },
      // v의 한가운데에 겹친 것
      over: { id: 3, status: 3, center: { x: 100, y: 100, z: 0 }, width: 60, height: 40, viewHeight: 800, viewCenter: { x: 1800, y: 1200 } },
      // 비스듬히 본 것
      skew: { id: 4, status: 4, center: { x: 340, y: 100, z: 0 }, width: 190, height: 130, viewHeight: 9000, viewDirection: { x: 1, y: -1, z: 1 } },
    });
    const bad: string[] = [];
    const { spots } = x.s;
    const [d] = await x.run('DIMALIGNED', { spot: spots.중심!, view: 'over' }, { spot: spots.사분점!, view: 'over' }, '130,110');
    bad.push(...verify(x.h.doc, x.s, d!, { view: 'over', spots: [spots.중심!, spots.사분점!], value: gap }, '겹친 자리'));
    mode(x, 1);
    const [e] = await x.run('DIMALIGNED', { spot: spots.중심!, view: 'over' }, { spot: spots.사분점!, view: 'over' }, '130,110');
    bad.push(...verify(x.h.doc, x.s, e!, { view: null, spots: [null, null] }, '겹친 자리 비연관'), ...flat(e!, '겹친 자리 비연관'));
    mode(x, 2);
    // 입체 뷰: 스냅은 평면도로 옮긴 자리에 걸린다
    const [f] = await x.run('DIMALIGNED', { spot: spots.끝점!, view: 'skew' }, { spot: spots['다른 끝점']!, view: 'skew' }, '330,60');
    if (f) bad.push(...verify(x.h.doc, x.s, f, { view: null, spots: [null, null] }, '입체 뷰'));
    expect(bad).toEqual([]);
  });

  it('DIMASSOC 1은 값만 모형의 길이로, 0은 나눈 객체로 전과 같다', async () => {
    const x = new Hand(makeApp()).scene();
    const { spots } = x.s;
    const pair: Act[] = [{ spot: spots.끝점!, view: 'v' }, { spot: spots['다른 끝점']!, view: 'v' }];
    mode(x, 1);
    const [d] = await x.run('DIMALIGNED', ...pair, '100,60');
    expect([d!.xdict, d!.measurement.toFixed(6), (lfac(d) as number).toFixed(6), x.get('a')!.reactors ?? []]).toEqual([undefined, '3000.000000', '-50.000000', []]);
    mode(x, 0);
    expect(await x.run('DIMALIGNED', ...pair, '100,60')).toEqual([]);
    expect(x.h.doc.blocks.get(x.key)!.entities.some((e) => e.type === 'MTEXT' && /^3000/.test(e.text.replace(/^.*;/, '')))).toBe(true);
  });
});

describe('DIMREASSOCIATE와 DIMDISASSOCIATE', () => {
  it('배치에서 점마다 뷰포트 너머를 잡아 잇고 값이 모형의 길이가 된다', async () => {
    const x = new Hand(makeApp()).scene();
    const { spots } = x.s;
    const bad: string[] = [];
    const S = (n: string, view: string | null = 'v'): Act => ({ spot: spots[n]!, view });
    const [z0, z1] = paperLine(x, { x: 20, y: 250 }, { x: 120, y: 270 });
    const [a0, a1, cor, blk] = [spots.끝점!, spots['다른 끝점']!, spots['폴리선 꼭짓점']!, spots['블록 끝점']!];
    const now = (d: DimensionEntity) => x.h.doc.entityIndex.get(d.handle) as DimensionEntity;
    const make = async (command: string, ...acts: Act[]) => (await x.run(command, ...acts))[0]!;
    const redo = async (tag: string, d: DimensionEntity, acts: Act[], want: Want) => {
      await x.run('DIMREASSOCIATE', { select: [d.handle] }, ...acts);
      bad.push(...verify(x.h.doc, x.s, now(d), want, tag));
      return now(d);
    };
    const whole: Want = { view: 'v', spots: [a0, a1], value: gap };
    mode(x, 1);
    const pts = [S('끝점'), S('다른 끝점'), '100,60'];
    const [d1, d2, d3, d4, d5, d6] = [await make('DIMALIGNED', ...pts), await make('DIMALIGNED', '30,30', '90,40', '40,60'), await make('DIMALIGNED', ...pts), await make('DIMALIGNED', '30,30', '90,40', '40,60'), await make('DIMALIGNED', ...pts), await make('DIMALIGNED', '30,30', '90,40', '40,60')];
    const round = { click: { x: 1800 + 300 * Math.cos(0.7), y: 1200 + 300 * Math.sin(0.7) }, view: 'v' };
    const [rad, arc] = [await make('DIMRADIUS', round, '130,130'), await make('DIMARC', { click: { x: -1500 + 700 * Math.cos(1.2), y: 300 + 700 * Math.sin(1.2) }, view: 'v' }, '40,140')];
    mode(x, 2);
    // 모형의 값을 지니고 끊긴 것: 두 번 곱하지 않는다
    bad.push(...((n) => (Math.abs(n + 50) < 1e-9 ? [] : [`끊긴 것: 재지정 ${n}`]))(lfac(await redo('끊긴 것', d1, [S('끝점'), S('다른 끝점')], whole)) as number));
    await redo('종이의 길이였던 것', d2, [S('끝점'), S('다른 끝점')], whole);
    // 첫 점만 잇고 둘째는 건너뛴다: 모형의 값으로 재고 있던 것만 잇는다
    await redo('첫 점만', d3, [S('끝점'), ''], { view: 'v', spots: [a0, null] });
    if (Math.abs(now(d3).measurement - 3000) > 1e-6) bad.push(`첫 점만: ${now(d3).measurement}`);
    bad.push(...flat(await redo('종이의 길이에서 첫 점만', d4, [S('끝점'), ''], { view: null, spots: [null, null] }), '종이의 길이에서 첫 점만'));
    await redo('선택으로', d5, ['S', { click: { x: 1500, y: 0 }, view: 'v' }], whole);
    // 사용자가 정한 배율은 합친다
    x.replace(applyOverrides(now(d6), { 144: 2 }));
    await redo('배율 2', d6, [S('끝점'), S('다른 끝점')], { ...whole, size: 2 });
    await redo('배율 2를 다시', d6, [S('폴리선 꼭짓점'), ''], { view: 'v', spots: [cor, a1], value: gap, size: 2 });
    await redo('다른 뷰포트로', d1, [S('블록 끝점', 'w'), S('폴리선 꼭짓점', 'w')], { view: 'w', spots: [blk, cor], value: gap });
    // 종이의 객체로 되돌리면 종이의 길이
    bad.push(...flat(await redo('종이의 객체로', d2, [{ spot: z0, view: null }, { spot: z1, view: null }], { view: null, spots: [z0, z1], value: gap }), '종이의 객체로'));
    await redo('반지름', rad, [round], { view: 'v', spots: [spots['원 위']!, spots.중심!] });
    if (Math.abs(now(rad).measurement - 300) > 1e-6) bad.push(`반지름 ${now(rad).measurement}`);
    const tip: Target = { snap: 'end', ids: [x.s.at.r!], link: true, at: () => null };
    await redo('호의 길이', arc, [{ click: { x: -1500 + 700 * Math.cos(1.2), y: 300 + 700 * Math.sin(1.2) }, view: 'v' }], { view: 'v', spots: [tip, tip, spots['호의 중심']!] });
    expect(bad).toEqual([]);

    // 끊으면 값은 남고 따라가지 않는다
    const all = x.dims().map((d) => [d.handle, d.measurement, lfac(d)]);
    await x.run('DIMDISASSOCIATE', { select: x.dims().map((d) => d.handle) });
    x.shift(affTranslate(200, 100), SHAPES);
    expect(x.dims().map((d) => [d.handle, d.measurement, lfac(d)])).toEqual(all);
    expect(x.dims().filter((d) => dimAssocOf(x.h.doc, d))).toEqual([]);
    expect([...Object.keys(x.s.at)].filter((n) => x.get(n)?.reactors?.length)).toEqual([]);
  });
});
