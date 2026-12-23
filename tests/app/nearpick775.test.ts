/**
 * 775차: 큰 블록 위에서 고를 때 커서 둘레의 것만 본다(답은 전과 같다). 블록 안의 참조에 걸린 숨긴 자르기 테두리는 맨 위의 것과 똑같이 골라지고,
 * 배치 뷰포트로 본 강조는 그 뷰포트 밖으로 나가지 않는다
 */
import { describe, expect, it } from 'vitest';
import { facesAt } from '../../src/app/measurepick';
import type { Picker } from '../../src/app/pick';
import { viewportXf } from '../../src/app/scene';
import { findSnaps } from '../../src/app/snap';
import { geometryToPaper } from '../../src/app/vpsnap';
import { type CadDocument, type Entity, type InsertEntity, MODEL_SPACE, type ViewportEntity, entityDefaults } from '../../src/core/model';
import { packLw } from '../../src/core/lwpoly';
import { newViewport } from '../../src/edit/filecmds/layoutgeom';
import { EditSession, applyOps, modifyOp } from '../../src/edit/session';
import { enableXclipOps, setXclipOps } from '../../src/edit/xclip';
import { H, type Pt, define, insertOf, pickerOf, put } from './nestmodel';
import { P, line, newDoc } from '../hatch/helpers';

const plain = { at: [0, 0, 0], s: [1, 1, 1], rot: 0, n: [0, 0, 1], cols: 1, rows: 1, dx: 0, dy: 0 } as const;
const ref = (block: string, x: number, y: number, more: object = {}): InsertEntity => ({ ...insertOf(block, { ...plain, at: [x, y, 0] }), ...more });
const named = <T extends Entity>(e: T): T => ({ ...e, handle: H() });
/** 한 변 0.8인 네모 해치 */
const tile = (x: number, y: number): Entity =>
  ({ ...entityDefaults(), type: 'HATCH', handle: H(), elevation: 0, extrusion: P(0, 0, 1), patternName: 'SOLID', solid: true, associative: false, hatchStyle: 0, patternType: 1, patternAngle: 0, patternScale: 1, patternDouble: false, patternLines: [], seeds: [],
    paths: [{ flags: 3, polyline: { ...packLw([[0, 0], [0.8, 0], [0.8, 0.8], [0, 0.8]].map(([u, v]) => ({ x: x + u!, y: y + v!, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true } }] }) as unknown as Entity;

describe('큰 블록에서 보는 것은', () => {
  /** 가로 n × 세로 n 칸에 짧은 선 하나씩, 칸의 간격 2 */
  const grid = (n: number) => {
    const doc = newDoc();
    define(doc, 'B', Array.from({ length: n * n }, (_, i) => named(line((i % n) * 2, Math.floor(i / n) * 2, (i % n) * 2 + 1, Math.floor(i / n) * 2))));
    put(doc, { ...ref('B', 100, 200), handle: 'BIG' });
    return pickerOf(doc);
  };
  it('선의 수만큼 늘지 않는다: 고르기 · 겹친 것 · 걸침 창 · 걸침 다각형 · 울타리', () => {
    const at = { x: 100 + 12.5, y: 200 + 10.2 };
    const box = [at.x - 0.4, at.y - 0.4, at.x + 0.4, at.y + 0.4] as [number, number, number, number];
    const poly = [{ x: box[0], y: box[1] }, { x: box[2], y: box[1] }, { x: box[2], y: box[3] }, { x: box[0], y: box[3] }];
    const seen = (pk: Picker) =>
      [() => pk.pick(at.x, at.y, 0.5) === 'BIG', () => pk.pickAll(at.x, at.y, 0.5).length === 1, () => pk.select(box, true).length === 1, () => pk.selectPolygon(poly, true).length === 1, () => pk.selectFence(poly).length === 1].map((f) => {
        const w = (pk.work = { boxes: 0, pieces: 0 });
        return [f(), w.pieces, w.boxes] as const;
      });
    const [small, large] = [seen(grid(12)), seen(grid(48))];
    expect([...small, ...large].map(([ok]) => ok)).not.toContain(false);
    // 선 144개와 2,304개
    expect(Math.max(...large.map(([, p]) => p))).toBeLessThanOrEqual(3);
    expect(Math.max(...large.map(([, , b]) => b))).toBeLessThan(2 * Math.max(...small.map(([, , b]) => b)));
  });

  it('아무것도 없는 틈에서는 고르지 않고, 네모 안에 통째로 들어야 하는 창은 블록의 크기를 다 본다', () => {
    const pk = grid(48);
    expect([pk.pick(113.5, 201, 0.4), pk.pickAll(113.5, 201, 0.4), pk.select([113.2, 200.5, 113.8, 201.5], true), pk.selectFence([{ x: 113.5, y: 200.2 }, { x: 113.5, y: 201.8 }])]).toEqual([null, [], [], []]);
    const around = (r: number) => [{ x: 100 - r, y: 200 - r }, { x: 195 + r, y: 200 - r }, { x: 195 + r, y: 294 + r }, { x: 100 - r, y: 294 + r }];
    expect([pk.selectPolygon(around(1), false), pk.selectPolygon(around(-1), false)]).toEqual([['BIG'], []]);
  });

  it('재는 명령이 해치를 찾을 때도 늘지 않고, 해치가 한도보다 많은 블록에서도 찾는다', () => {
    const doc = newDoc();
    const n = 145;
    const tiles = Array.from({ length: n * n }, (_, i) => tile(i % n, Math.floor(i / n)));
    define(doc, 'B', tiles);
    const top = { ...ref('B', 1000, 0), handle: 'TOP', scale: P(2, 2, 2) } as InsertEntity;
    put(doc, top);
    const pk = { layers: () => undefined } as unknown as Picker;
    const find = (x: number, y: number, work = { boxes: 0 }) => [facesAt(doc, pk, top, { x, y }, 0.01, work).map((f) => tiles.indexOf(f.t.e)), work.boxes] as const;
    const [got, boxes] = find(1000 + 2 * 30.4, 2 * 140.4);
    expect(got).toEqual([140 * n + 30]);
    expect(boxes).toBeLessThan(200);
    // 해치 사이의 틈
    expect(find(1000 + 2 * 30.9, 2 * 140.4)[0]).toEqual([]);
  });
});

describe('숨긴 자르기 테두리는 블록 안의 참조에 걸린 것도', () => {
  const SQ = [P(-20, -20), P(20, 20)];
  /** 작은 선 하나를 담은 S를 40 × 40으로 자른 참조가 블록 O 안에 있다 */
  const build = (frame: number | undefined, top: Partial<InsertEntity> = {}, wrap = false) => {
    const doc = newDoc();
    define(doc, 'S', [named(line(-1, 0, 1, 0))]);
    const inner = { ...ref('S', 0, 0), handle: 'IN' };
    put(doc, inner);
    applyOps(doc, setXclipOps(doc, inner, MODEL_SPACE, SQ, H));
    const cut = doc.entityIndex.get('IN') as InsertEntity;
    doc.blocks.get(MODEL_SPACE)!.entities.length = 0;
    define(doc, 'O', [cut]);
    if (wrap) define(doc, 'OO', [ref('O', 5, 0)]);
    put(doc, { ...ref(wrap ? 'OO' : 'O', 100, 0), handle: 'TOP', ...top } as InsertEntity);
    if (frame !== undefined) doc.header.set('$XCLIPFRAME', frame);
    return { doc, pk: pickerOf(doc) };
  };
  const hit = (pk: Picker, p: Pt) => [pk.pick(p.x, p.y, 0.5), pk.pickAll(p.x, p.y, 0.5).join(), pk.select([p.x - 0.5, p.y - 0.5, p.x + 0.5, p.y + 0.5], true).join()].map((v) => v || '없음');
  const [YES, NO] = [['TOP', 'TOP', 'TOP'], ['없음', '없음', '없음']];
  it('맨 위의 것과 똑같이 골라진다: 겹 · 다중 삽입의 끝 칸 · 늘인 참조 · 뒤집힌 참조 · 측량 좌표', () => {
    const at = { x: 120.2, y: 7 };
    const cases: [string, ReturnType<typeof build>, Pt, string[]][] = [
      ['숨긴 것(0)', build(0), at, YES],
      ['보이는 것(1)', build(1), at, YES],
      ['보이는 것(2)', build(2), at, YES],
      ['적지 않은 도면', build(undefined), at, YES],
      ['두 겹', build(0, {}, true), { x: 125.2, y: 7 }, YES],
      ['둘째 칸', build(0, { columnCount: 2, columnSpacing: 1000 }), { x: 1120.2, y: 7 }, YES],
      ['없는 셋째 칸', build(0, { columnCount: 2, columnSpacing: 1000 }), { x: 2120.2, y: 7 }, NO],
      ['두 배', build(0, { scale: P(2, 2, 2) }), { x: 140.2, y: 30 }, YES],
      ['두 배로 늘이기 전 자리', build(0, { scale: P(2, 2, 2) }), at, NO],
      ['돌출이 -Z', build(0, { extrusion: P(0, 0, -1) }), { x: -120.2, y: 7 }, YES],
      ['측량 좌표', build(0, { insert: P(412345.5, 4123456.25) }), { x: 412365.7, y: 4123460 }, YES],
      ['테두리와 그림 사이의 빈 곳', build(0), { x: 110, y: 7 }, NO],
      ['테두리 밖', build(0), { x: 121, y: 7 }, NO],
    ];
    expect(cases.filter(([, { pk }, p, want]) => hit(pk, p).join() !== want.join()).map(([k, { pk }, p]) => `${k}: ${hit(pk, p)}`)).toEqual([]);
    // 스냅에는 걸리지 않는다
    const { doc, pk } = build(0);
    expect(findSnaps(doc, pk, { x: 120.1, y: 20.1 }, 1, new Set(['end', 'nea', 'mid', 'int']), null)).toEqual([]);
  });

  it('도면층을 동결하면 골라지지 않고, 테두리만 든 창은 밖에 그림이 있으면 고르지 않는다', () => {
    const { doc, pk } = build(0);
    expect(hit(pk.through(new Set(['0'])), { x: 120.2, y: 7 })).toEqual(NO);
    expect(hit(pk.through(new Set(['WALL'])), { x: 120.2, y: 7 })).toEqual(YES);
    // 테두리만 두르는 창은 없다(그림이 그 안에 있다). 그림을 테두리 밖으로 낸 블록에서 테두리만 두른다
    define(doc, 'O', [...doc.blocks.get('O')!.entities, named(line(300, 0, 301, 0))]);
    const wide = pickerOf(doc);
    expect([wide.select([70, -30, 130, 30], false), wide.select([70, -30, 500, 30], false)]).toEqual([[], ['TOP']]);
  });

  it('블록 안의 자르기를 끄면 그 자리에서 골라지지 않고, 취소하면 다시 골라진다', () => {
    const { doc, pk } = build(0);
    const s = new EditSession(doc, () => pk.blocksEdited());
    const now = () => hit(pk, { x: 120.2, y: 7 });
    const log = [now()];
    const inner = doc.blocks.get('O')!.entities[0] as InsertEntity;
    applyOps(doc, enableXclipOps(doc, inner, false));
    pk.blocksEdited();
    log.push(now());
    applyOps(doc, enableXclipOps(doc, inner, true));
    pk.blocksEdited();
    log.push(now());
    s.commit({ label: '시험', ops: [modifyOp('O', inner, { ...inner, insert: P(50, 0) })] });
    log.push(now(), hit(pk, { x: 170.2, y: 7 }));
    s.undo();
    log.push(now(), hit(pk, { x: 170.2, y: 7 }));
    expect(log).toEqual([YES, NO, YES, NO, YES, YES, NO]);
  });
});

describe('배치 뷰포트로 본 강조는', () => {
  it('뷰포트의 네모나 자르기 경계 안만 보인다', () => {
    const doc: CadDocument = newDoc();
    const vp = newViewport([50, 50, 150, 130], { handle: 'V', id: 2, scale: 0.5, bounds: { minX: 0, minY: 0, maxX: 0, maxY: 0 } }) as ViewportEntity;
    const vx = viewportXf(doc, vp);
    expect(geometryToPaper(vx, { segs: [-500, 0, 500, 0] })).toEqual({ segs: [-150, 90, 350, 90], within: [50, 50, 150, 50, 150, 130, 50, 130] });
    const round = geometryToPaper({ ...vx, clip: [80, 90, 100, 70, 120, 90] }, { segs: [0, 0, 1, 1] });
    expect(round.within).toEqual([80, 90, 100, 70, 120, 90]);
  });
});
