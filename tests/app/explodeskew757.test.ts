// @vitest-environment jsdom
/**
 * 757차: 가로세로 축척이 다른 블록 속에 돌린 블록이 들어 있으면 EXPLODE한 뒤 그림이 틀어지던 것.
 * 그런 참조는 기울어진 꼴이라 축척과 회전으로 나타낼 수 없는데, 전에는 「가장 가까운」 축척·회전으로 바꿨다(3×2 배열이면 13단위까지 어긋남).
 * EXPLODE 도움말: 비균등 축척 블록에서 분해할 수 없는 객체는 이름이 *E로 시작하는 익명 블록에 모아 비균등 축척으로 참조하고, 그런 것뿐이면 분해하지 않는다.
 * 돌린 참조가 「분해할 수 없는 객체」에 드는지는 도움말에 적혀 있지 않아 그렇게 정했다(그림이 그대로 남는 유일한 길).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { expandDisplayList } from '../../src/app/pick';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { burstInsert } from '../../src/edit/util/blockutil';
import { type RealApp, makeApp } from '../polish/real-app';
import { circle, line } from '../edit/make';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

const insert = (handle: string, block: string, o: Partial<InsertEntity> = {}): InsertEntity =>
  ({ ...entityDefaults(), type: 'INSERT', handle, block, insert: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], ...o }) as InsertEntity;

/** 블록 K = (원 하나) + 40도 돌린 IN 참조. 모형 공간에 K를 놓는다 */
function setup(over: Partial<InsertEntity>, nested: Partial<InsertEntity> = {}, only = false): RealApp {
  const h = makeApp((doc) => {
    const def = (name: string, n: number, base: [number, number], entities: Entity[]) => {
      doc.blocks.set(name, { name, handle: `F${n}`, recordHandle: `F${n + 1}`, endHandle: `F${n + 2}`, basePoint: { x: base[0], y: base[1], z: 0 }, flags: 0, entities });
      doc.blockRecords.set(name, { name, handle: `F${n + 1}`, flags: 0, insertUnits: 0, explodable: true, scalable: true });
      for (const e of entities) {
        e.owner = `F${n + 1}`;
        doc.entityIndex.set(e.handle, e);
      }
    };
    def('IN', 1, [0, 0], [{ ...circle(2, 1, 1.5), handle: 'E1' } as Entity, { ...line(0, 0, 4, 1), handle: 'E2' } as Entity]);
    const ref = insert('E3', 'IN', { insert: { x: 4, y: 3, z: 0 }, rotation: (40 * Math.PI) / 180, ...nested });
    def('K', 5, [1, 2], only ? [ref] : [{ ...circle(1, 1, 2), handle: 'E4' } as Entity, ref]);
    const e = insert('E5', 'K', { insert: { x: 100, y: 50, z: 0 }, ...over });
    doc.blocks.get(MODEL_SPACE)!.entities.push(e);
    doc.entityIndex.set('E5', e);
  });
  registerModifyCommands(h.app);
  return h;
}

const ms = (doc: CadDocument) => doc.blocks.get(MODEL_SPACE)!.entities;
const drawn = (doc: CadDocument) => expandDisplayList(buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null), tolerance: 0.002 }).list).segs;

/** 그림 a의 선분마다 가운데와 끝이 그림 b에서 떨어진 가장 먼 거리(양쪽) */
function apart(a: number[], b: number[]): number {
  const one = (p: number[], q: number[]) => {
    let worst = 0;
    for (let i = 0; i < p.length; i += 4)
      for (const t of [0, 0.5, 1]) {
        const x = p[i]! + (p[i + 2]! - p[i]!) * t;
        const y = p[i + 1]! + (p[i + 3]! - p[i + 1]!) * t;
        let d = Infinity;
        for (let j = 0; j < q.length; j += 4) {
          const [dx, dy] = [q[j + 2]! - q[j]!, q[j + 3]! - q[j + 1]!];
          const L = dx * dx + dy * dy;
          const u = L ? Math.max(0, Math.min(1, ((x - q[j]!) * dx + (y - q[j + 1]!) * dy) / L)) : 0;
          d = Math.min(d, Math.hypot(x - q[j]! - u * dx, y - q[j + 1]! - u * dy));
        }
        worst = Math.max(worst, d);
      }
    return worst;
  };
  return Math.max(one(a, b), one(b, a));
}

async function explode(h: RealApp): Promise<void> {
  h.st.selection.clear();
  h.st.selection.add('E5');
  await h.app.run('EXPLODE');
}

const S = (x: number, y: number) => ({ scale: { x, y, z: 1 } });
const R30 = Math.PI / 6;

describe('가로세로 축척이 다른 블록의 EXPLODE', () => {
  it.each<[string, Partial<InsertEntity>, Partial<InsertEntity>]>([
    ['3 × 1, 30도', { ...S(3, 1), rotation: R30 }, {}],
    ['3 × −1, 30도', { ...S(3, -1), rotation: R30 }, {}],
    ['−1 × −2', S(-1, -2), { scale: { x: 2, y: -0.5, z: 1 } }],
    ['3 × 1, 속이 3 × 2 배열', { ...S(3, 1), rotation: R30 }, { columnCount: 3, rowCount: 2, columnSpacing: 9, rowSpacing: 7 }],
    ['바깥이 2 × 2 배열', { ...S(3, 1), rotation: R30, columnCount: 2, rowCount: 2, columnSpacing: 60, rowSpacing: 40 }, {}],
    ['뒤집힌 평면', { ...S(2, 1), rotation: R30, extrusion: { x: 0, y: 0, z: -1 } }, {}],
  ])('%s: 분해한 뒤에도 그림이 제자리', async (_n, over, nested) => {
    const h = setup(over, nested);
    const before = drawn(h.doc);
    await explode(h);
    expect(h.doc.entityIndex.has('E5')).toBe(false);
    expect(apart(before, drawn(h.doc))).toBeLessThan(0.01);
    const refs = ms(h.doc).filter((e): e is InsertEntity => e.type === 'INSERT');
    expect(new Set(refs.map((e) => e.block))).toEqual(new Set(['*E1']));
    expect(refs[0]!.scale).toEqual(over.scale);
    // 원본 정의는 그대로, *E1 속 객체는 새 핸들
    expect(h.doc.blocks.get('K')!.entities).toHaveLength(2);
    const inner = h.doc.blocks.get('*E1')!.entities;
    expect(inner.map((e) => [e.type, !!e.handle && e.handle !== 'E3'])).toEqual([['INSERT', true]]);
  });

  it('명령 취소 한 번에 익명 블록까지 되돌아온다', async () => {
    const h = setup({ ...S(3, 1), rotation: R30 });
    await explode(h);
    expect(h.doc.blocks.has('*E1')).toBe(true);
    h.st.session.undo();
    expect([h.doc.blocks.has('*E1'), ms(h.doc).map((e) => e.handle)]).toEqual([false, ['E5']]);
  });

  it('기울어지는 참조만 들어 있으면 분해하지 않는다', async () => {
    const h = setup({ ...S(3, 1), rotation: R30 }, {}, true);
    await explode(h);
    expect(ms(h.doc).map((e) => e.handle)).toEqual(['E5']);
    expect(h.out().join('\n')).toContain('이 객체는 분해할 수 없습니다.');
  });

  it('DXF와 DWG로 저장했다 다시 열어도 같은 그림', async () => {
    const h = setup({ ...S(3, 1), rotation: R30 });
    const before = drawn(h.doc);
    await explode(h);
    expect(apart(before, drawn(readDxf(writeDxf(h.doc, { version: 'AC1032' }).data)))).toBeLessThan(0.01);
    expect(apart(before, drawn(readDwg(writeDwg(h.doc, { version: 'AC1032' }).data)))).toBeLessThan(0.01);
  });

  it('BURST도 같다: 도면층 0인 속의 색은 참조를 따른다', () => {
    const h = setup({ ...S(3, 1), rotation: R30, layer: 'WALL' });
    const r = burstInsert(ms(h.doc)[0] as InsertEntity, h.doc);
    expect(r.add!.map((e) => [e.type, e.layer])).toEqual([
      ['ELLIPSE', 'WALL'],
      ['INSERT', 'WALL'],
    ]);
    expect(r.blocks!.map((b) => b.name)).toEqual(['*E1']);
  });
});

describe('전에 맞던 것', () => {
  it.each<[string, Partial<InsertEntity>, Partial<InsertEntity>]>([
    ['같은 축척 2, 30도', { ...S(2, 2), rotation: R30 }, {}],
    ['거울상 −2 × 2', { ...S(-2, 2), rotation: R30 }, {}],
    ['3 × 1이어도 속이 돌지 않은 참조', { ...S(3, 1), rotation: R30 }, { rotation: 0 }],
    ['3 × 1이어도 속이 90도인 참조', { ...S(3, 1), rotation: R30 }, { rotation: Math.PI / 2 }],
  ])('%s: 속의 참조가 그대로 드러난다', async (_n, over, nested) => {
    const h = setup(over, nested);
    const before = drawn(h.doc);
    await explode(h);
    expect(apart(before, drawn(h.doc))).toBeLessThan(0.01);
    expect(ms(h.doc).flatMap((e) => (e.type === 'INSERT' ? [e.block] : []))).toEqual(['IN']);
    expect(h.doc.blocks.has('*E1')).toBe(false);
  });
});
