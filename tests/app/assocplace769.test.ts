// @vitest-environment jsdom
/**
 * 제자리에서 고치거나 지운 뒤 남은 해치 · 치수의 연관(769차).
 * 명령마다 (1) 없는 객체를 가리키는 연관이 없고 (2) 형상을 하나씩 더 옮겼을 때 그 형상에 걸린 점과 해치만 같은 만큼 옮겨지는지를, 열어 둔 도면과
 * 저장했다 다시 연 도면에서 본다. 더 옮길 때는 변환을 알려 주지 않는다(그립 · 특성처럼 기록만으로 따라가야 하는 편집).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type ArcEntity, type CircleEntity, type DimensionEntity, type Entity, type HatchEntity, type InsertEntity, type LineEntity, MODEL_SPACE, type ViewportEntity, entityDefaults, tableKey } from '../../src/core/model';
import type { CommandContext } from '../../src/app/app';
import { registerDrawCommands } from '../../src/app/draw';
import { registerLayerToolCommands } from '../../src/app/laytools';
import { commitResults } from '../../src/app/modify';
import { registerModify2Commands } from '../../src/app/modify2';
import { registerPeditCommands } from '../../src/app/modify2-pedit';
import { applyField, geometryFields } from '../../src/app/propedit';
import { registerUtil2MiscCommands } from '../../src/app/util2-misc';
import { registerViewportCommands } from '../../src/app/vpcmds';
import { toOps } from '../../src/app/dimassoc';
import { OSNAP, type PointRef, assocKeys, dimAssocOf, setDimAssocChanges } from '../../src/edit/dim/assoc';
import { createAlignedDimension, createRadialDimension } from '../../src/edit/dim/create';
import { transformEntity } from '../../src/edit/geom';
import { type Affine, affApply, affMul, affRotate, affTranslate } from '../../src/edit/geom/math';
import { stretch } from '../../src/edit/geom/stretch';
import { insertToWorld } from '../../src/edit/xclip';
import { applyXY } from '../../src/geom/matrix';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { hatchLoops } from '../../src/render/hatch';
import { assocScene, countLinks } from '../edit/assocscene';
import { type RealApp, settle } from '../polish/real-app';
import { circle, line } from '../edit/make';
import { define, feed, insertOf, model, other, put, start } from './carry764';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
afterEach(() => document.body.replaceChildren());

type At = Record<string, string>;
type Run = (h: RealApp, at: At, m: Affine) => unknown;
const P = (x: number, y: number) => ({ x, y });
let group = 90000;
const ctx = () => ({ print() {}, group: ++group }) as unknown as CommandContext;
const get = <T extends Entity>(h: RealApp, x: string) => h.doc.entityIndex.get(x) as T;
const replace = (h: RealApp, e: Entity) => commitResults(h.app, ctx(), [{ replace: [e] }], 'T', { quiet: true });

/** 치수 점마다 자리와 걸린 형상, 해치마다 크기 상자와 경계 */
function links(h: RealApp) {
  const points = new Map<string, { on: string[]; p: { x: number; y: number } }>();
  const hatches = new Map<string, { on: string[]; box: number[] }>();
  for (const e of model(h)) {
    if (e.type === 'DIMENSION') {
      const keys = assocKeys(e);
      dimAssocOf(h.doc, e)?.data.refs.forEach((r, i) => r && points.set(`${e.handle}.${i}`, { on: [...new Set([...r.ids, ...(r.ids2 ?? [])])], p: P(e[keys[i]!].x, e[keys[i]!].y) }));
    } else if (e.type === 'HATCH') {
      const b = [Infinity, Infinity, -Infinity, -Infinity];
      for (const v of hatchLoops(e as HatchEntity, 1e-3)) for (let i = 0; i + 1 < v.length; i += 2) b.splice(0, 4, Math.min(b[0]!, v[i]!), Math.min(b[1]!, v[i + 1]!), Math.max(b[2]!, v[i]!), Math.max(b[3]!, v[i + 1]!));
      hatches.set(e.handle, { on: [...new Set((e as HatchEntity).paths.flatMap((p) => p.sources ?? []))], box: b });
    }
  }
  return { points, hatches };
}

/** 형상을 하나씩 (3, 4) 옮겼다 되돌리며, 거기에만 걸린 것은 같은 만큼, 걸리지 않은 것은 그대로인지 */
function nudge(h: RealApp): string[] {
  const bad: string[] = [];
  const a = links(h);
  for (const e of [...model(h)]) {
    if (e.type === 'DIMENSION' || e.type === 'HATCH' || !e.reactors?.length) continue;
    replace(h, transformEntity(e, affTranslate(3, 4), h.doc).replace![0]!);
    const b = links(h);
    const by = (on: string[]) => (on.includes(e.handle) ? (on.length === 1 ? 1 : NaN) : 0);
    for (const [k, x] of a.points) {
      const [n, y] = [by(x.on), b.points.get(k)?.p];
      if (Number.isNaN(n)) continue;
      if (!y || Math.hypot(y.x - x.p.x - 3 * n, y.y - x.p.y - 4 * n) > 1e-5) bad.push(`${e.type}: 치수 점 ${k}`);
    }
    for (const [k, x] of a.hatches) {
      const [n, y] = [by(x.on), b.hatches.get(k)!.box];
      if (!Number.isNaN(n) && y.some((v, i) => Math.abs(v - x.box[i]! - (i % 2 ? 4 : 3) * n) > 1e-2)) bad.push(`${e.type}: 해치 ${k}`);
    }
    h.st.session.undo();
  }
  return bad;
}

const TURN: Affine = affMul(affTranslate(4187310.5, 512044.25), affRotate(0.4));
async function scene(m: Affine = [1, 0, 0, 1, 0, 0], flip = false, block = MODEL_SPACE, h?: RealApp): Promise<{ h: RealApp; at: At }> {
  if (!h) {
    h = await start();
    for (const f of [registerDrawCommands, registerModify2Commands, registerPeditCommands, registerLayerToolCommands, registerUtil2MiscCommands]) f(h.app);
  }
  const app = h;
  const s = assocScene(h.doc, block, h.doc.blocks.get(block)!.recordHandle, () => app.st.session.newHandle(), m, flip);
  h.st.session.commit({ label: 'TEST', ops: s.ops });
  return { h, at: s.at };
}

const all = (at: At) => Object.values(at);
const notes = (at: At) => Object.entries(at).flatMap(([k, x]) => (/^[hd]\d/.test(k) ? [x] : []));
const shapes = (at: At) => Object.entries(at).flatMap(([k, x]) => (/^[hd]\d/.test(k) ? [] : [x]));
const spot = (at: At, k: string, x: number, y: number) => ({ handle: at[k]!, point: P(x, y) });
const pull = (h: RealApp, hs: string[], [x0, y0, x1, y1]: number[], d: [number, number]) =>
  commitResults(h.app, ctx(), [stretch(hs.map((x) => get(h, x)), [P(x0!, y0!), P(x1!, y0!), P(x1!, y1!), P(x0!, y1!)], P(...d), h.doc)], 'STRETCH', { quiet: true });
const wipe = async (h: RealApp, hs: string[]) => {
  const layer = { ...h.doc.layers.get('0')!, name: 'GONE', handle: h.st.session.newHandle() };
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: 'GONE', before: null, after: layer }, ...hs.map((x) => ({ kind: 'modify' as const, block: MODEL_SPACE, before: get(h, x), after: { ...get(h, x), layer: 'GONE' } }))] });
  await feed(h, 'LAYDEL', 'N', 'GONE', '', 'Y');
};

/** 이름: 명령, [연관 해치, 연관 없는 해치, 이어진 치수 점]. 처음은 4 · 0 · 31 */
const EDITS: [string, Run, [number, number, number], ('turn' | 'flip')?][] = [
  ['모두 대칭', (h, at) => feed(h, 'MIRROR', all(at), '200,0', '210,20', 'Y'), [4, 0, 31]],
  ['측량 좌표에서 모두 회전', (h, at, m) => feed(h, 'ROTATE', all(at), Object.values(affApply(m, P(10, 0))).join(), '33'), [4, 0, 31], 'turn'],
  ['뒤집은 면에서 형상만 회전', (h, at) => feed(h, 'ROTATE', shapes(at), '10,0', '33'), [4, 0, 31], 'flip'],
  ['모두 축척', (h, at) => feed(h, 'SCALE', all(at), '10,0', '2.5'), [4, 0, 31]],
  ['경계만 지움', (h, at) => feed(h, 'ERASE', [at.poly!, at.l0!, at.cap!]), [1, 3, 24]],
  ['해치만 지움', (h, at) => feed(h, 'ERASE', [at.h1!, at.h2!]), [2, 0, 31]],
  ['경계 분해', (h, at) => feed(h, 'EXPLODE', [at.poly!]), [3, 1, 29]],
  ['해치만 옮김', (h, at) => feed(h, 'MOVE', [at.h1!, at.h2!], '0,0', '5,7'), [2, 2, 31]],
  ['해치와 경계 하나만 옮김', (h, at) => feed(h, 'MOVE', [at.h2!, at.hole!], '0,0', '5,7'), [3, 1, 31]],
  ['도면층 삭제', (h, at) => wipe(h, [at.l0!, at.poly!, at.h3!, at.d4!, at.d5!]), [1, 2, 22]],
  ['경계 결합', (h, at) => feed(h, 'JOIN', [at.l0!, at.l1!]), [3, 1, 28]],
  ['반전', (h, at) => feed(h, 'REVERSE', shapes(at)), [4, 0, 31]],
  ['폴리선 전체 모깎기', (h, at) => feed(h, 'FILLET', 'R', '3', 'P', spot(at, 'old', 5, 50)), [4, 0, 31]],
  ['정점 넣기', (h, at) => feed(h, 'PEDIT', spot(at, 'poly', 5, 0), 'E', 'I', '20,-5', 'X', ''), [4, 0, 31]],
  ['경계와 함께 신축', (h, at) => pull(h, [at.l0!, at.l1!, at.l2!, at.h2!], [95, -5, 105, 35], [8, 0]), [4, 0, 31]],
  ['특성 판에서 반지름', (h, at) => applyField(h.app, [at.hole!], geometryFields('CIRCLE').find((f) => f.label === '반지름')!, 9), [4, 0, 31]],
];

describe('제자리에서 고친 뒤 남은 해치 · 치수의 연관(769차)', () => {
  it.each(EDITS)('%s', async (_, run, [hatches, plain, points], kind) => {
    const m: Affine = kind === 'turn' ? TURN : [1, 0, 0, 1, 0, 0];
    const { h, at } = await scene(m, kind === 'flip');
    await run(h, at, m);
    const want = { hatches, plain, points, bad: [] };
    expect(countLinks(h.doc, model(h))).toEqual(want);
    expect(nudge(h)).toEqual([]);
    const file = EDITS.findIndex((x) => x[1] === run) % 2 ? readDxf(writeDxf(h.doc).data) : await readDwg((await writeDwg(h.doc)).data);
    other(h, ((file as { doc?: RealApp['doc'] }).doc ?? file) as RealApp['doc']);
    expect(countLinks(h.doc, model(h))).toEqual(want);
    expect(nudge(h)).toEqual([]);
  });

  it('차례나 수가 바뀐 꼭짓점을 재던 치수는 제자리에 남는다', async () => {
    const at = async (run: Run, dim: string, i: number) => {
      const s = await scene();
      await run(s.h, s.at, [1, 0, 0, 1, 0, 0]);
      const p = links(s.h).points.get(`${s.at[dim]}.${i}`)!.p;
      return [p.x, p.y].map((v) => Math.round(v * 1e6) / 1e6);
    };
    // d1.0 = l0의 시작점, d6.1 = poly 윗변의 중간점, d14.1 = 옛 폴리선의 꼭짓점
    expect(await at((h, a) => feed(h, 'REVERSE', [a.l0!, a.poly!, a.old!]), 'd1', 0)).toEqual([60, 0]);
    expect(await at((h, a) => feed(h, 'PEDIT', spot(a, 'poly', 5, 0), 'E', 'I', '20,-5', 'X', ''), 'd6', 1)).toEqual([20, 30]);
    expect(await at((h, a) => feed(h, 'PEDIT', spot(a, 'old', 5, 50), 'E', 'I', '20,45', 'X', ''), 'd14', 1)).toEqual([40, 80]);
    expect(await at((h, a) => feed(h, 'FILLET', 'R', '3', 'P', spot(a, 'old', 5, 50)), 'd14', 1)).toEqual([40, 80]);
  });

  it('특성 판에서 구멍의 반지름을 바꾸면 해치의 구멍도 바뀐다', async () => {
    const { h, at } = await scene();
    const width = () => hatchLoops(get<HatchEntity>(h, at.h2!), 1e-3).map((v) => Math.max(...v.filter((_, i) => !(i % 2))) - Math.min(...v.filter((_, i) => !(i % 2))));
    expect(width().map(Math.round).sort((a, b) => a - b)).toEqual([12, 40]);
    applyField(h.app, [at.hole!], geometryFields('CIRCLE').find((f) => f.label === '반지름')!, 9);
    expect(width().map(Math.round).sort((a, b) => a - b)).toEqual([18, 40]);
    // 도면층만 바꾸면 해치는 그대로다
    const was = get(h, at.h2!);
    const e = get(h, at.hole!);
    h.st.session.commit({ label: 'TEST', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, layer: 'X' } }] });
    expect(get(h, at.h2!)).toBe(was);
  });

  it('지운 것을 되살리면(OOPS) 그 뒤로 짝이 그대로일 때만 다시 이어진다', async () => {
    const { h, at } = await scene();
    const four = () => ['h1', 'h2', 'h3', 'h4'].map((k) => (get(h, at[k]!) as HatchEntity).associative);
    const tidy = () => countLinks(h.doc, model(h)).bad.filter((x) => x.startsWith('해치') || /반응자 (?=[0-9A-F]+$)/.test(x) && h.doc.entityIndex.has(x.split(' ').pop()!));
    await feed(h, 'ERASE', [at.poly!, at.h2!, at.cap!, at.h3!]);
    expect(get<HatchEntity>(h, at.h1!).associative).toBe(false);
    await feed(h, 'OOPS');
    expect([four(), tidy()]).toEqual([[true, true, true, true], []]);
    // 해치를 지운 사이 구멍을 옮겼다: 되살린 해치는 옛 영역이라 잇지 않는다
    await feed(h, 'ERASE', [at.h2!]);
    await feed(h, 'MOVE', [at.hole!], '0,0', '1,1');
    await feed(h, 'OOPS');
    expect([four(), tidy()]).toEqual([[true, false, true, true], []]);
    // 명령 취소는 확정 하나로 되돌린다
    for (let i = 0; i < 3; i++) h.st.session.undo();
    expect([four(), tidy()]).toEqual([[true, true, true, true], []]);
  });

  it('배치에서 해치와 치수만 모형으로 옮기면 남은 형상에 없는 객체의 반응자가 없다', async () => {
    const h = await start();
    registerViewportCommands(h.app);
    const key = tableKey(h.doc.layouts.find((l) => l.blockName.toUpperCase() !== MODEL_SPACE)!.blockName);
    for (const k of [MODEL_SPACE, key]) if (!h.st.scenes.has(k)) h.st.scenes.set(k, { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
    await h.app.setSpace(key);
    await settle();
    const view = (id: number, x: number, width: number, viewHeight: number) =>
      ({ ...entityDefaults(), type: 'VIEWPORT', handle: h.st.session.newHandle(), owner: h.doc.blocks.get(key)!.recordHandle, paperSpace: true, center: { x, y: 100, z: 0 }, width, height: 160, status: id, id, viewCenter: { x: 0, y: 0 }, viewHeight, viewTarget: { x: 0, y: 0, z: 0 }, viewDirection: { x: 0, y: 0, z: 1 }, twistAngle: 0, frozenLayers: [], statusFlags: 0 }) as unknown as ViewportEntity;
    h.st.session.commit({ label: 'TEST', ops: [view(1, 148, 420, 160), view(2, 100, 200, 320)].map((entity) => ({ kind: 'add', block: key, entity })) });
    const { at } = await scene(undefined, false, key, h);
    await feed(h, 'CHSPACE', notes(at));
    expect(countLinks(h.doc, model(h))).toEqual({ hatches: 0, plain: 4, points: 0, bad: [] });
    expect(countLinks(h.doc, h.doc.blocks.get(key)!.entities)).toEqual({ hatches: 0, plain: 0, points: 0, bad: [] });
    expect([...h.doc.objects.values()].filter((o) => o.type === 'DIMASSOC')).toEqual([]);
  });

  it('측량 좌표에서 0.3만 옮긴 형상도 치수가 따라간다', async () => {
    const { h, at } = await scene(TURN);
    const e = get<CircleEntity>(h, at.hole!);
    const k = `${at.d2}.1`;
    const a = links(h).points.get(k)!.p;
    replace(h, { ...e, center: { ...e.center, x: e.center.x + 0.3 } });
    const b = links(h).points.get(k)!.p;
    expect(b.x - a.x).toBeCloseTo(0.3, 6);
  });

  it('옛 각도가 적힌 파일(769차까지 저장한 것)의 반지름 치수는 정의점을 따른다', async () => {
    const { h, at } = await scene();
    const dim = get(h, at.d4!);
    const obj = dimAssocOf(h.doc, dim as { xdict?: string })!.obj;
    // 근처점의 매개변수(40)를 다른 각도로 바꾼 기록
    const raw = obj.raw!.map((t) => (t.code === 40 ? { ...t, value: 3 } : t));
    h.st.session.commit({ label: 'TEST', ops: [{ kind: 'object', key: obj.handle, before: obj, after: { ...obj, raw } }] });
    const hole = get<CircleEntity>(h, at.hole!);
    const a = links(h).points.get(`${at.d4}.0`)!.p;
    replace(h, { ...hole, radius: hole.radius * 2 });
    const b = links(h).points.get(`${at.d4}.0`)!.p;
    const c = hole.center;
    expect([b.x, b.y].map((v) => v.toFixed(6))).toEqual([c.x + 2 * (a.x - c.x), c.y + 2 * (a.y - c.y)].map((v) => v.toFixed(6)));
  });

  it('반원을 넘게 늘인 호의 길이 치수는 두 끝이 바뀌지 않고, 한 끝만 이어진 치수도 그 끝을 따라간다', async () => {
    const { h, at } = await scene();
    const cap = get<ArcEntity>(h, at.cap!);
    const ends = () => [0, 1].map((i) => links(h).points.get(`${at.d5}.${i}`)?.p).map((p) => p && [p.x, p.y].map((v) => +v.toFixed(6)));
    const on = (deg: number) => [cap.center.x + cap.radius * Math.cos((deg * Math.PI) / 180), cap.center.y + cap.radius * Math.sin((deg * Math.PI) / 180)].map((v) => +v.toFixed(6));
    const span = (a: number, b: number) => replace(h, { ...get<ArcEntity>(h, at.cap!), startAngle: (a * Math.PI) / 180, endAngle: (b * Math.PI) / 180 });
    span(-40, 200);
    expect(ends()).toEqual([on(-40), on(200)]);
    span(10, 60);
    expect(ends()).toEqual([on(10), on(60)]);
    // 끝점 하나의 연관을 뗀 뒤 호를 옮긴다
    const dim = get(h, at.d5!) as DimensionEntity;
    replace(h, { ...dim, defPoint3: { ...dim.defPoint3, x: dim.defPoint3.x + 5 } });
    expect(ends()).toEqual([on(10), undefined]);
    replace(h, transformEntity(get(h, at.cap!), affTranslate(-20, -3), h.doc).replace![0]!);
    expect(ends()[0]).toEqual([on(10)[0]! - 20, on(10)[1]! - 3].map((v) => +v.toFixed(6)));
  });

  it('측량 좌표에서 0.3만 옮긴 치수는 형상에서 풀린다', async () => {
    const { h, at } = await scene(TURN);
    await feed(h, 'MOVE', [at.d1!], '0,0', '0.3,0');
    expect(links(h).points.has(`${at.d1}.0`)).toBe(false);
  });
});

/** 블록 참조 안의 형상을 잰 치수. 이 앱은 만들지 않으므로 기록을 AutoCAD 꼴(331 = 바깥 참조부터)로 적는다 */
describe('블록 참조 안의 형상을 잰 치수(769차)', () => {
  /** 블록 IN(선 (0,0)~(10,0) · (10,0)~(10,8), 원) ⊂ OUT, 참조 하나와 그 안의 끝점 · 교차점 · 원 위 점을 잰 치수 둘 */
  async function nested(extrusion?: { x: number; y: number; z: number }) {
    const h = await start();
    registerDrawCommands(h.app);
    const [a, b, c] = [line(0, 0, 10, 0), line(10, 0, 10, 8), circle(4, 4, 2)];
    define(h, 'IN', [a, b, c]);
    const i = insertOf('IN', { insert: { x: 5, y: 1, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0.5 });
    define(h, 'OUT', [i]);
    const [top] = put(h, insertOf('OUT', { insert: { x: 60, y: 20, z: 0 }, scale: { x: 2, y: 2, z: 2 }, rotation: -0.2, ...(extrusion ? { extrusion } : {}) }));
    const at = (x: number, y: number) => {
      const q = applyXY(insertToWorld(h.doc, i), x, y);
      return { ...applyXY(insertToWorld(h.doc, get<InsertEntity>(h, top!)), q.x, q.y), z: 0 };
    };
    const ref = (osnap: number, e: Entity, x: number, y: number, e2?: Entity): PointRef => ({ osnap, ids: [top!, i.handle, e.handle], subent: 0, gsMarker: 0, param: osnap === OSNAP.NEAR ? 0.7 : 0, point: at(x, y), lastPointRef: false, ...(e2 ? { ids2: [top!, i.handle, e2.handle], subent2: 0, gsMarker2: 0 } : {}) });
    const rim = [4 + 2 * Math.cos(0.7), 4 + 2 * Math.sin(0.7)] as const;
    const add = (dim: DimensionEntity, refs: (PointRef | null)[]) => {
      const [x] = put(h, dim);
      const e = get<DimensionEntity>(h, x!);
      const ch = setDimAssocChanges(h.doc, e, refs, { alloc: () => h.st.session.newHandle(), current: (k) => h.doc.entityIndex.get(k) });
      h.st.session.commit({ label: 'TEST', ops: toOps(h.st, ch.changes) });
      return x!;
    };
    const d1 = add(createAlignedDimension(h.doc, at(0, 0), at(10, 0), at(5, -4)), [ref(OSNAP.END, a, 0, 0), ref(OSNAP.INT, a, 10, 0, b)]);
    const d2 = add(createRadialDimension(h.doc, at(4, 4), 4, at(...rim)), [ref(OSNAP.NEAR, c, ...rim)]);
    const spots = () => {
      const [x, y] = [get<DimensionEntity>(h, d1), get<DimensionEntity>(h, d2)];
      return [x.defPoint2, x.defPoint3, y.defPoint4, y.defPoint].map((p) => [p.x, p.y].map((v) => +v.toFixed(5)));
    };
    const want = () => ([[0, 0], [10, 0], rim, [4, 4]] as const).map(([x, y]) => at(x, y)).map((p) => [p.x, p.y].map((v) => +v.toFixed(5)));
    return { h, top: top!, i, a, d1, d2, at, spots, want };
  }
  const count = (h: RealApp, d: string) => dimAssocOf(h.doc, get<DimensionEntity>(h, d))?.data.refs.filter((r) => r).length ?? 0;

  it.each([['+Z', undefined], ['−Z', { x: 0, y: 0, z: -1 }]])('%s 참조를 옮기고 돌리고 늘이고 뒤집으면 따라가고, 다시 연 뒤에도 따라간다', async (_, extrusion) => {
    const s = await nested(extrusion);
    expect(s.spots()).toEqual(s.want());
    const { h } = s;
    await feed(h, 'MOVE', [s.top], '0,0', '30,-12');
    expect(s.spots()).toEqual(s.want());
    await feed(h, 'ROTATE', [s.top], '10,10', '70');
    await feed(h, 'SCALE', [s.top, s.d1], '0,0', '1.5');
    await feed(h, 'MIRROR', [s.top], '0,0', '3,20', 'Y');
    expect(s.spots()).toEqual(s.want());
    for (const file of [readDxf(writeDxf(h.doc).data), await readDwg((await writeDwg(h.doc)).data)]) {
      const st = h.st;
      other(h, ((file as { doc?: RealApp['doc'] }).doc ?? file) as RealApp['doc']);
      expect([count(h, s.d1), count(h, s.d2)]).toEqual([2, 1]);
      await feed(h, 'MOVE', [s.top], '0,0', '-7,5');
      expect(s.spots()).toEqual(s.want());
      h.st = st;
    }
  });

  it('치수만 옮기거나 참조를 지우고 분해하면 풀리고, 함께 복사한 치수는 사본을 따른다', async () => {
    const s = await nested();
    const { h } = s;
    await feed(h, 'MOVE', [s.d1], '0,0', '3,3');
    expect([count(h, s.d1), count(h, s.d2)]).toEqual([0, 1]);
    h.st.session.undo();
    const had = new Set(model(h).map((e) => e.handle));
    await feed(h, 'COPY', [s.top, s.d1, s.d2], '0,0', '200,0', '');
    const twins = model(h).filter((e) => !had.has(e.handle));
    const [top, d1] = [twins.find((e) => e.type === 'INSERT')!, twins.find((e) => e.type === 'DIMENSION')! as DimensionEntity];
    expect(dimAssocOf(h.doc, d1)!.data.refs[0]!.ids[0]).toBe(top.handle);
    await feed(h, 'MOVE', [top.handle], '0,0', '0,9');
    expect(get<DimensionEntity>(h, d1.handle).defPoint2.y).toBeCloseTo(d1.defPoint2.y + 9, 6);
    expect(s.spots()).toEqual(s.want());
    await feed(h, 'ERASE', [s.top]);
    expect([count(h, s.d1), count(h, s.d2)]).toEqual([0, 0]);
    await feed(h, 'EXPLODE', [top.handle]);
    expect(count(h, d1.handle)).toBe(0);
  });

  it('블록 정의 안의 선을 고치면 모형의 치수가 따라간다', async () => {
    const s = await nested();
    const e = get<LineEntity>(s.h, s.a.handle);
    replace(s.h, { ...e, reactors: [dimAssocOf(s.h.doc, get<DimensionEntity>(s.h, s.d1))!.obj.handle] });
    replace(s.h, { ...get<LineEntity>(s.h, s.a.handle), start: { x: -3, y: 1, z: 0 } });
    const p = s.at(-3, 1);
    expect(s.spots()[0]).toEqual([p.x, p.y].map((v) => +v.toFixed(5)));
  });
});
