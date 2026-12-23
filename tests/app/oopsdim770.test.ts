// @vitest-environment jsdom
/**
 * OOPS로 되살린 치수와 형상의 연관(770차). 되살린 뒤 형상을 고치면 지우기 전처럼 따라가고, 그 사이 형상이나 치수가 바뀌었으면 다른 자리로 튀지 않는지 본다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type DimensionEntity, type Entity, type LineEntity, MODEL_SPACE, type ViewportEntity, tableKey } from '../../src/core/model';
import type { CommandContext } from '../../src/app/app';
import { registerDimAssocCommands } from '../../src/app/dimassoc';
import { registerDrawCommands } from '../../src/app/draw';
import { commitResults } from '../../src/app/modify';
import { registerUtil2MiscCommands } from '../../src/app/util2-misc';
import { assocKeys, dimAssocOf } from '../../src/edit/dim/assoc';
import { transformEntity } from '../../src/edit/geom';
import { affTranslate } from '../../src/edit/geom/math';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { assocScene, countLinks } from '../edit/assocscene';
import { check, viewScene, viewport } from '../edit/viewscene';
import { type RealApp, settle } from '../polish/real-app';
import { feed, model, other, start } from './carry764';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
afterEach(() => document.body.replaceChildren());

type At = Record<string, string>;
let group = 97000;
const ctx = () => ({ print() {}, group: ++group }) as unknown as CommandContext;
const get = <T extends Entity>(h: RealApp, x: string) => h.doc.entityIndex.get(x) as T;
const replace = (h: RealApp, ...es: Entity[]) => commitResults(h.app, ctx(), [{ replace: es }], 'T', { quiet: true });
const push = (h: RealApp, x: string, dx: number, dy: number) => replace(h, transformEntity(get(h, x), affTranslate(dx, dy), h.doc).replace![0]!);

async function plain(): Promise<{ h: RealApp; at: At }> {
  const h = await start();
  for (const f of [registerDrawCommands, registerDimAssocCommands, registerUtil2MiscCommands]) f(h.app);
  const s = assocScene(h.doc, MODEL_SPACE, h.doc.blocks.get(MODEL_SPACE)!.recordHandle, () => h.st.session.newHandle());
  h.st.session.commit({ label: 'TEST', ops: s.ops });
  return { h, at: s.at };
}
const notes = (at: At) => Object.entries(at).flatMap(([k, x]) => (/^d\d/.test(k) ? [x] : []));
/** 치수 점마다 걸린 객체와 자리 */
const points = (h: RealApp) =>
  new Map(
    model(h).flatMap((e) => {
      if (e.type !== 'DIMENSION') return [];
      const keys = assocKeys(e);
      return (dimAssocOf(h.doc, e)?.data.refs ?? []).flatMap((r, i) => (r ? [[`${e.handle}.${i}`, { on: [...r.ids, ...(r.ids2 ?? [])], p: e[keys[i]!] }] as const] : []));
    }),
  );
/** 형상을 모두 (3, 4) 옮겼을 때 이어진 점이 모두 같은 만큼 옮겨지는지. 그대로인 점의 수를 돌려준다 */
function lazy(h: RealApp): number {
  const a = points(h);
  replace(h, ...model(h).filter((e) => e.type !== 'DIMENSION' && e.type !== 'HATCH').map((e) => transformEntity(e, affTranslate(3, 4), h.doc).replace![0]!));
  const b = points(h);
  h.st.session.undo();
  return [...a].filter(([k, x]) => Math.hypot((b.get(k)?.p.x ?? NaN) - x.p.x - 3, (b.get(k)?.p.y ?? NaN) - x.p.y - 4) > 1e-6 || !b.has(k)).length;
}
const tidy = (h: RealApp) => {
  const bad: string[] = [];
  for (const e of h.doc.entityIndex.values()) {
    if ('xdict' in e && e.xdict && !h.doc.objects.has(e.xdict)) bad.push(`${e.type} 사전`);
    for (const r of e.reactors ?? []) if (!h.doc.objects.has(r) && !h.doc.entityIndex.has(r)) bad.push(`${e.type} 반응자`);
  }
  return bad;
};

describe('OOPS로 되살린 연관(770차)', () => {
  it.each<[string, (at: At) => string[]]>([
    ['치수', notes],
    ['형상', (at) => [at.poly!, at.l0!, at.hole!, at.cap!, at.x0!, at.node!, at.oval!, at.wave!, at.mark!]],
    ['치수와 형상', (at) => [...notes(at), at.poly!, at.hole!, at.cap!, at.l0!]],
  ])('%s: 지웠다 되살리면 연관도 돌아온다', async (_, pick) => {
    const { h, at } = await plain();
    const was = countLinks(h.doc, model(h));
    const before = points(h);
    await feed(h, 'ERASE', pick(at));
    expect(points(h).size).toBeLessThan(before.size);
    await feed(h, 'OOPS');
    expect(points(h)).toEqual(before);
    expect([countLinks(h.doc, model(h)), lazy(h), tidy(h)]).toEqual([was, 0, []]);
    h.st.session.undo();
    expect(tidy(h)).toEqual([]);
    h.st.session.redo();
    other(h, readDxf(writeDxf(h.doc).data));
    expect([countLinks(h.doc, model(h)), lazy(h), tidy(h)]).toEqual([was, 0, []]);
  });

  it('그 사이 옮긴 형상에는 되살린 치수를 잇지 않고, 옮기지 않은 형상의 점만 잇는다', async () => {
    const { h, at } = await plain();
    const before = points(h);
    const ends = Object.fromEntries(notes(at).map((x) => [x, JSON.stringify(assocKeys(get<DimensionEntity>(h, x)).map((k) => k && get<DimensionEntity>(h, x)[k]))]));
    await feed(h, 'ERASE', notes(at));
    push(h, at.poly!, 5, 0);
    // 색만 바꾼 형상과, 옮겼다 되돌린 형상은 그대로다
    replace(h, { ...get(h, at.hole!), color: { aci: 1 } } as Entity);
    push(h, at.cap!, 5, 0);
    push(h, at.cap!, -5, 0);
    await feed(h, 'OOPS');
    const now = points(h);
    expect([...before].filter(([k, x]) => !now.has(k) && !x.on.includes(at.poly!))).toEqual([]);
    expect([...now].filter(([, x]) => x.on.includes(at.poly!))).toEqual([]);
    expect(lazy(h)).toBe(0);
    push(h, at.poly!, 9, 9);
    // 치수는 되살린 자리에 있다
    expect(Object.fromEntries(notes(at).map((x) => [x, JSON.stringify(assocKeys(get<DimensionEntity>(h, x)).map((k) => k && get<DimensionEntity>(h, x)[k]))]))).toEqual(ends);
    expect(tidy(h)).toEqual([]);
  });

  it('형상을 지운 사이 옮긴 치수는 되살린 형상으로 튀지 않는다', async () => {
    const { h, at } = await plain();
    const on = (x: string) => [...points(h)].filter(([k, p]) => k.startsWith(`${x}.`) && p.on.includes(at.poly!)).length;
    const mine = notes(at).filter((x) => on(x));
    const [first, ...rest] = mine;
    const n = rest.map(on);
    await feed(h, 'ERASE', [at.poly!]);
    push(h, first!, 2, 2);
    await feed(h, 'OOPS');
    expect([on(first!), rest.map(on)]).toEqual([0, n]);
    expect([lazy(h), tidy(h)]).toEqual([0, []]);
  });

  it('배치의 치수와 뷰포트도 되살리면 모형 객체를 따라간다', async () => {
    const h = await start();
    for (const f of [registerDrawCommands, registerDimAssocCommands, registerUtil2MiscCommands]) f(h.app);
    const key = tableKey(h.doc.layouts.find((l) => l.blockName.toUpperCase() !== MODEL_SPACE)!.blockName);
    h.st.scenes.set(key, { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
    await h.app.setSpace(key);
    await settle();
    h.st.scenes.clear();
    const s = viewScene(h.st, key, { v: viewport(h.st, key, { viewCenter: { x: 1500, y: 400 } }) });
    const whole = check(h.st, s);
    const on = Object.entries(s.at).flatMap(([k, x]) => (k.startsWith('v.') ? [x] : []));
    for (const pick of [on, [s.at.v!], [s.at.v!, ...on]]) {
      await feed(h, 'ERASE', pick);
      await feed(h, 'OOPS');
      expect(check(h.st, s)).toEqual(whole);
      push(h, s.at.a!, 40, 30);
      expect(check(h.st, s)).toEqual(whole);
    }
    // 뷰포트를 지운 사이 형상이 바뀌면 그 점은 이어지지 않는다
    await feed(h, 'ERASE', [s.at.v!]);
    const a = get<LineEntity>(h, s.at.a!);
    replace(h, { ...a, end: { ...a.end, x: a.end.x + 700 } });
    await feed(h, 'OOPS');
    const d = get<DimensionEntity>(h, s.at['v.linear']!);
    expect(dimAssocOf(h.doc, d)?.data.refs.map((r) => !!r)).toEqual([true, false, false, false]);
    expect(get<ViewportEntity>(h, s.at.v!).type).toBe('VIEWPORT');
    expect(tidy(h)).toEqual([]);
    // 블록 참조 안의 점도 같다: 그 사이 참조가 옮겨졌으면 잇지 않고, 색만 바뀌었으면 잇는다
    const nested = s.at['v.nested']!;
    const linked = () => dimAssocOf(h.doc, get<DimensionEntity>(h, nested))?.data.refs.some((r) => r) ?? false;
    await feed(h, 'ERASE', [nested]);
    replace(h, { ...get(h, s.at.i!), color: { aci: 1 } } as Entity);
    await feed(h, 'OOPS');
    expect(linked()).toBe(true);
    await feed(h, 'ERASE', [nested]);
    push(h, s.at.i!, 60, 0);
    await feed(h, 'OOPS');
    expect(linked()).toBe(false);
    expect(tidy(h)).toEqual([]);
  });
});
