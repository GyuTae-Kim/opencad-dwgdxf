// @vitest-environment jsdom
/**
 * 768차: 경계와 해치, 객체와 치수를 함께 복사하면 사본끼리 이어지고, 일부만 복사하면 사본은 연관이 아니다.
 * 답: 도면의 어느 연관도 제 블록 밖(원본)을 가리키지 않고, 두 쪽이 서로를 가리키며, 이어진 수가 함께 고른 것에서 센 수와 같다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type BlockDef, type CircleEntity, MODEL_SPACE } from '../../src/core/model';
import { registerDrawCommands } from '../../src/app/draw';
import { dimAssocOf } from '../../src/edit/dim/assoc';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { type AssocScene, type LinkCount, assocScene, countLinks, expectLinks } from '../edit/assocscene';
import type { RealApp } from '../polish/real-app';
import { WAYS, clip, feed, model, start } from './carry764';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

function scene(h: RealApp, flip = false): AssocScene {
  const s = assocScene(h.doc, MODEL_SPACE, h.doc.blocks.get(MODEL_SPACE)!.recordHandle, () => h.st.session.newHandle(), undefined, flip);
  h.st.session.commit({ label: 'TEST', ops: s.ops });
  return s;
}
const ALL = { hatches: 4, plain: 0, points: 31 };
/** 연관이 하나라도 든 블록마다 센 것 */
function counts(doc: RealApp['doc']): Map<BlockDef, LinkCount> {
  const out = new Map<BlockDef, LinkCount>();
  for (const b of new Set(doc.blocks.values())) if (b.entities.some((e) => e.type === 'HATCH')) out.set(b, countLinks(doc, b.entities));
  return out;
}
const sum = (l: Iterable<LinkCount>) => [...l].reduce((a, c) => ({ hatches: a.hatches + c.hatches, plain: a.plain + c.plain, points: a.points + c.points, bad: [...a.bad, ...c.bad] }), { hatches: 0, plain: 0, points: 0, bad: [] as string[] });
/** 원본이 그 자리(모형 공간)에서 사라지거나 다른 도면으로 가는 길 */
const GONE = /^잘라|^다른 도면|^BLOCK 변환|^EXPLODE/;
/** 사본이 여럿이어도 블록 정의 하나에 담기는 길 */
const ONE = /^ARRAYRECT/;
/** 원본이 정의로 들어가 제자리에 없는 길까지 */
const MOVED = new RegExp(`${GONE.source}|${ONE.source}`);

/** 뒤집은 글자는 바로 서느라 삽입점이 옮겨 간다: 그 점을 잰 치수의 점 하나는 사본에서 풀린다 */
const slips = (name: string, picked: string[]) => (/^MIRROR/.test(name) && picked.includes('word') && picked.includes('d13') ? 1 : 0);

describe('함께 복사하면 사본끼리 이어진다', () => {
  for (const [name, way] of Object.entries(WAYS))
    it(name, async () => {
      for (const flip of [false, true]) {
        const h = await start();
        const { at } = scene(h, flip);
        expect(sum(counts(h.doc).values())).toEqual({ ...ALL, bad: [] });
        await way[0](h, Object.values(at));
        const got = sum(counts(h.doc).values());
        // 분해하는 길은 정의와 나온 객체가 함께 있다
        const sets = ONE.test(name) ? 1 : name.includes('EXPLODE') ? 2 : way[1].length + (GONE.test(name) ? 0 : 1);
        expect(got, name).toEqual({ hatches: 4 * sets, plain: 0, points: 31 * sets - slips(name, Object.keys(at)), bad: [] });
      }
    });
});

/** 빼고 고를 것 → 사본에 남을 [연관 해치, 연관이 아닌 해치, 치수 점] */
const PARTS: Record<string, [string[], [number, number, number]]> = {
  // 해치 하나의 경계, 한 치수의 형상, 교차점 둘과 두 선 각도의 한 선을 뺀다
  '경계 둘을 뺀 나머지': [['l0', 'x1'], [3, 1, 24]],
  '해치와 치수만': [['poly', 'old', 'l0', 'l1', 'l2', 'l3', 'hole', 'cap', 'base', 'x0', 'x1', 'node', 'oval', 'wave', 'far', 'word', 'mark'], [0, 4, 0]],
  '섬만 빼고': [['hole'], [3, 1, 26]],
};
describe('일부만 복사하면 사본은 원본을 가리키지 않는다', () => {
  for (const [name, way] of Object.entries(WAYS))
    it(name, async () => {
      for (const [part, [drop, want]] of Object.entries(PARTS)) {
        const h = await start();
        const first = h.doc;
        const sc = scene(h);
        const { at } = sc;
        expect(expectLinks(sc, new Set(Object.keys(at).filter((k) => !drop.includes(k))))).toEqual({ hatches: want[0], plain: want[1], points: want[2], bad: [] });
        const had = new Set(Object.values(at));
        await way[0](h, Object.entries(at).filter(([k]) => !drop.includes(k)).map(([, x]) => x));
        // 새 객체만: 원본은 제자리에 그대로여야 한다
        const news = [...counts(h.doc)].map(([b]) => b.entities.filter((e) => h.doc !== first || b.name.toUpperCase() !== MODEL_SPACE || !had.has(e.handle)));
        const got = sum(news.filter((l) => l.length).map((l) => countLinks(h.doc, l)));
        const n = ONE.test(name) ? 1 : name.includes('EXPLODE') ? 2 : way[1].length;
        expect(got, `${name} · ${part}`).toEqual({ hatches: want[0] * n, plain: want[1] * n, points: want[2] * n - slips(name, Object.keys(at).filter((k) => !drop.includes(k))), bad: [] });
        if (!MOVED.test(name)) expect(countLinks(h.doc, model(h).filter((e) => had.has(e.handle))), `${name} · ${part}: 원본`).toEqual({ ...ALL, bad: [] });
      }
    });
});

describe('사본의 경계를 고치면 사본만, 원본을 고치면 원본만 따라온다', () => {
  const dimPoints = (h: RealApp) => model(h).flatMap((e) => (e.type === 'DIMENSION' ? [`${e.handle}:${[e.defPoint2, e.defPoint3, e.defPoint4].map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)}`] : []));
  const hatchOf = (h: RealApp) => model(h).flatMap((e) => (e.type === 'HATCH' ? [`${e.handle}:${JSON.stringify(e.paths.map((p) => [[...(p.polyline?.verts ?? [])], p.edgeData]))}`] : []));
  const changed = (a: string[], b: string[]) => b.filter((x) => !a.includes(x)).map((x) => x.split(':')[0]!);

  for (const cmd of ['COPY', 'MIRROR'])
    it(`${cmd}: 원 섬의 반지름과 선의 끝을 고친다`, async () => {
      const h = await start();
      const { at } = scene(h);
      await WAYS[cmd]![0](h, Object.values(at));
      const circles = model(h).filter((e): e is CircleEntity => e.type === 'CIRCLE');
      expect(circles).toHaveLength(2);
      const [src, copy] = circles;
      const near = (c: CircleEntity) => model(h).filter((e) => (e.type === 'HATCH' && e.paths.some((p) => p.sources?.includes(c.handle))) || (e.type === 'DIMENSION' && !!dimAssocOf(h.doc, e)?.data.refs.some((r) => r?.ids[0] === c.handle))).map((e) => e.handle);
      for (const c of [copy!, src!]) {
        const mine = near(c);
        expect(mine).toHaveLength(4);
        const was = [hatchOf(h), dimPoints(h)];
        await feed(h, 'SCALE', [c.handle], `${c.center.x + 1},${c.center.y}`, '0.5');
        expect([...changed(was[0]!, hatchOf(h)), ...changed(was[1]!, dimPoints(h))].sort(), cmd).toEqual(mine.sort());
        expect(sum(counts(h.doc).values()).bad).toEqual([]);
      }
    });

  it('실행 취소 한 번에 연관 기록까지 사라지고 다시 실행하면 돌아온다', async () => {
    const h = await start();
    const { at } = scene(h);
    const n = h.doc.objects.size;
    await feed(h, 'COPY', Object.values(at), '0,0', 'A', '3', '300,20', '');
    const want = { hatches: 12, plain: 0, points: 93, bad: [] };
    expect(sum(counts(h.doc).values())).toEqual(want);
    expect(h.doc.objects.size).toBe(n + 14 * 2 * 2);
    h.st.session.undo();
    expect(h.doc.objects.size).toBe(n);
    expect(sum(counts(h.doc).values())).toEqual({ ...ALL, bad: [] });
    h.st.session.redo();
    expect(sum(counts(h.doc).values())).toEqual(want);
  });

  it('복사한 뒤 원본의 경계와 치수를 지워도 붙인 것은 사본끼리 이어진다', async () => {
    const h = await start();
    const { at } = scene(h);
    await clip(h, Object.values(at));
    registerDrawCommands(h.app);
    await feed(h, 'ERASE', Object.values(at));
    expect(model(h)).toHaveLength(0);
    await feed(h, 'PASTECLIP', '300,20');
    expect(sum(counts(h.doc).values())).toEqual({ ...ALL, bad: [] });
  });

  it('저장해 다시 읽어도 같다(DXF · DWG)', async () => {
    const h = await start();
    const { at } = scene(h);
    await feed(h, 'COPY', Object.values(at), '0,0', '300,20', '');
    await feed(h, 'MIRROR', Object.values(at), '0,-100', '10,-100', 'N');
    await feed(h, 'COPY', Object.entries(at).filter(([k]) => k !== 'l0').map(([, x]) => x), '0,0', '0,400', '');
    await clip(h, Object.values(at));
    await feed(h, 'PASTEBLOCK', '0,800');
    const want = sum(counts(h.doc).values());
    expect(want).toEqual({ hatches: 19, plain: 1, points: 31 * 5 - 2 - 1, bad: [] });
    const dxf = readDxf(writeDxf(h.doc).data);
    const dwg = await readDwg((await writeDwg(h.doc)).data);
    for (const [kind, doc] of [['DXF', dxf], ['DWG', dwg]] as const) {
      const d = 'doc' in doc ? (doc as { doc: RealApp['doc'] }).doc : (doc as RealApp['doc']);
      expect(sum(counts(d).values()), kind).toEqual(want);
    }
  });
});
