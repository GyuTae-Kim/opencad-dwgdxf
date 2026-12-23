// @vitest-environment jsdom
/**
 * 764차: 새 객체를 만드는 길마다, 딸린 것(자르기 · 동적 블록 값 · 필드 · 그리기 순서 · 그룹 · 연관 해치 · 뷰포트)이 사본에 남는지.
 * 답: 사본의 그림을 옮긴 만큼 되돌리면 원본의 그림과 같다. 저장해 다시 읽어도 같고, 사전과 필터의 주인이 제 객체다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DictionaryObject, Entity, InsertEntity, SpatialFilterObject } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { type Affine, affMul, affRotate, affScale, affTranslate } from '../../src/edit/geom/math';
import { enableXclipOps, removeXclipOps, setXclipOps, xclipParts } from '../../src/edit/xclip';
import { defineBlockOps } from '../../src/app/blockdefine';
import { commitDrag, pasteDragAsBlock } from '../../src/app/dragmove';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { buildWblockDocument } from '../../src/edit/util/wblock';
import { line } from '../edit/make';
import type { RealApp } from '../polish/real-app';
import { CLIP, define, differs, feed, grid, insertOf, model, moved, other, pic, put, start } from './carry764';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

/** 길의 이름 → [몰기, 사본마다의 변환] */
const MIRROR_X200: Affine = [-1, 0, 0, 1, 400, 0];
const about = (x: number, y: number, m: Affine) => affMul(affTranslate(x, y), affMul(m, affTranslate(-x, -y)));
const clip = (h: RealApp, hs: string[]) => feed(h, 'COPYBASE', hs, '0,0');
const MOVE = affTranslate(300, 20);
type Way = [(h: RealApp, hs: string[]) => Promise<unknown>, Affine[], string?];
const WAYS: Record<string, Way> = {
  'COPY': [(h, hs) => feed(h, 'COPY', hs, '0,0', '300,20', ''), [MOVE]],
  'COPY 배열': [(h, hs) => feed(h, 'COPY', hs, '0,0', 'A', '3', '300,20', ''), [MOVE, affTranslate(600, 40)]],
  'MIRROR': [(h, hs) => feed(h, 'MIRROR', hs, '200,0', '200,10', 'N'), [MIRROR_X200]],
  'ROTATE 복사': [(h, hs) => feed(h, 'ROTATE', hs, '300,0', 'C', '70'), [about(300, 0, affRotate((70 * Math.PI) / 180))]],
  'SCALE 복사': [(h, hs) => feed(h, 'SCALE', hs, '-100,0', 'C', '2.5'), [about(-100, 0, affScale(2.5, 2.5))]],
  '그립 복사': [
    async (h, hs) => {
      h.app.setSelection(hs);
      const at = { x: 100, y: 50 };
      (h.app as unknown as { hotGrip: unknown }).hotGrip = { point: at, items: [{ handle: hs[0], id: 'insert', point: at }] };
      await feed(h, 'GRIPEDIT', 'MO', 'C', '400,70', 'X');
    },
    [MOVE],
  ],
  '끌어 복사': [(h, hs) => commitDrag(h.app, hs, { x: 300, y: 20 }, true), [MOVE]],
  '-ARRAY 직사각형': [(h, hs) => feed(h, '-ARRAY', hs, 'R', '1', '3', '300'), [affTranslate(300, 0), affTranslate(600, 0)]],
  '-ARRAY 원형': [(h, hs) => feed(h, '-ARRAY', hs, 'P', '-300,0', '4', '360', 'Y'), [90, 180, 270].map((a) => about(-300, 0, affRotate((a * Math.PI) / 180)))],
  'ARRAYRECT 연관': [(h, hs) => feed(h, 'ARRAYRECT', hs, 'COU', '3', '2', 'S', '300', '400', 'X'), [0, 1, 2, 3, 4, 5].map((i) => affTranslate((i % 3) * 300, i > 2 ? 400 : 0))],
  'COPYTOLAYER': [(h, hs) => { const [l] = put(h, line(-50, -50, -40, -50)); return feed(h, 'COPYTOLAYER', hs, { handle: l! }, ''); }, [affTranslate(0, 0)]],
  'PASTECLIP': [async (h, hs) => (await clip(h, hs), await feed(h, 'PASTECLIP', '300,20')), [MOVE]],
  'PASTEBLOCK': [async (h, hs) => (await clip(h, hs), await feed(h, 'PASTEBLOCK', '300,20')), [MOVE]],
  '끌어 블록으로': [(h, hs) => pasteDragAsBlock(h.app, hs, { x: 0, y: 0 }, { x: 300, y: 20 }), [MOVE]],
  '잘라 PASTECLIP': [async (h, hs) => (await feed(h, 'CUTCLIP', hs), await feed(h, 'PASTECLIP', '0,0')), [affTranslate(0, 0)]],
  '다른 도면 PASTECLIP': [async (h, hs) => (await clip(h, hs), other(h), await feed(h, 'PASTECLIP', '300,20')), [MOVE]],
  '다른 도면 PASTEORIG': [async (h, hs) => (await clip(h, hs), other(h), await feed(h, 'PASTEORIG')), [affTranslate(0, 0)]],
  '다른 도면 PASTEBLOCK': [async (h, hs) => (await clip(h, hs), other(h), await feed(h, 'PASTEBLOCK', '300,20')), [MOVE]],
  'BLOCK 유지 뒤 삽입': [
    async (h, hs) => {
      const r = defineBlockOps(h.app, { name: 'KEEP', base: { x: 0, y: 0, z: 0 }, handles: hs, mode: 'retain' });
      if ('error' in r) throw new Error(r.error);
      h.st.session.commit({ label: 'BLOCK', ops: r.ops });
      put(h, insertOf('KEEP', { insert: { x: 300, y: 20, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0 }));
    },
    [MOVE],
  ],
  'BLOCK 변환': [
    async (h, hs) => {
      const r = defineBlockOps(h.app, { name: 'KEEP', base: { x: 0, y: 0, z: 0 }, handles: hs, mode: 'convert' });
      if ('error' in r) throw new Error(r.error);
      h.st.session.commit({ label: 'BLOCK', ops: r.ops });
    },
    [affTranslate(0, 0)],
  ],
  'BLOCK 변환 뒤 EXPLODE': [
    async (h, hs) => {
      const r = defineBlockOps(h.app, { name: 'KEEP', base: { x: 0, y: 0, z: 0 }, handles: hs, mode: 'convert' });
      if ('error' in r) throw new Error(r.error);
      h.st.session.commit({ label: 'BLOCK', ops: r.ops });
      await feed(h, 'MOVE', [r.insertHandle!], '0,0', '300,20');
      await feed(h, 'EXPLODE', [r.insertHandle!]);
    },
    [MOVE],
  ],
  'EXPLODE 돌리고 늘인 바깥': [
    async (h, hs) => {
      const r = defineBlockOps(h.app, { name: 'KEEP', base: { x: 0, y: 0, z: 0 }, handles: hs, mode: 'delete' });
      if ('error' in r) throw new Error(r.error);
      h.st.session.commit({ label: 'BLOCK', ops: r.ops });
      const [i] = put(h, insertOf('KEEP', { insert: { x: 300, y: 20, z: 0 }, scale: { x: -2, y: 2, z: 2 }, rotation: 0.4 }));
      await feed(h, 'EXPLODE', [i!]);
    },
    [affMul(affTranslate(300, 20), affMul(affRotate(0.4), affScale(-2, 2)))],
  ],
};

/** 주제: 도면에 놓고 핸들을 돌려준다 */
const cut = (h: RealApp, more: Partial<InsertEntity>, how: 'in' | 'out' | 'off', poly = CLIP): string[] => {
  if (!h.doc.blocks.has('B')) define(h, 'B', grid());
  const [c] = put(h, insertOf('B', more));
  const n = () => h.st.session.newHandle();
  const e = () => h.doc.entityIndex.get(c!) as InsertEntity;
  h.st.session.commit({ label: 'TEST', ops: setXclipOps(h.doc, e(), MODEL_SPACE, poly, n, how === 'out' ? [-900, -900, 900, -900, 900, 900, -900, 900] : undefined) });
  if (how === 'off') h.st.session.commit({ label: 'TEST', ops: enableXclipOps(h.doc, e(), false) });
  return [c!];
};
const SUBJECTS: Record<string, (h: RealApp) => string[]> = {
  '자르기': (h) => cut(h, {}, 'in'),
  '반전 자르기': (h) => cut(h, {}, 'out'),
  '꺼 둔 자르기': (h) => cut(h, {}, 'off'),
  '거울에 비친 것': (h) => cut(h, { insert: { x: -165, y: 50, z: 0 }, extrusion: { x: 0, y: 0, z: -1 }, scale: { x: 1.5, y: 1, z: 1 }, rotation: 0.1 }, 'in'),
};

/** 사본의 그림을 견준다: 짝 없는 선분 수와 원본 선분 수 */
async function measure(way: Way, subject: (h: RealApp) => string[]): Promise<{ h: RealApp; added: Entity[]; src: number; miss: number }> {
  const h = await start();
  const hs = subject(h);
  const src = pic(h.doc, hs.map((x) => h.doc.entityIndex.get(x)!));
  const had = new Set(model(h).map((e) => e.handle));
  const first = h.doc;
  await way[0](h, hs);
  const added = model(h).filter((e) => (h.doc !== first || !had.has(e.handle)) && e.type !== 'LINE');
  return { h, added, src: src.length, miss: differs(moved(src, ...way[1]), pic(h.doc, added)) };
}

/** 자르기의 사전 · 필터가 온전한지: 저마다 제 것이고 주인이 바르다. 필터의 핸들들을 돌려준다 */
function owned(doc: RealApp['doc'], ents: readonly Entity[]): string[] {
  const out: string[] = [];
  const at = (h: string | undefined) => doc.objects.get(String(h).toUpperCase());
  for (const e of ents) {
    if (e.type !== 'INSERT' || !e.xdict) continue;
    const xd = at(e.xdict) as DictionaryObject;
    expect(xd.owner, '확장 사전의 주인').toBe(e.handle);
    const fd = at(xd.entries.get('ACAD_FILTER')) as DictionaryObject;
    expect(fd.owner, '필터 사전의 주인').toBe(xd.handle);
    const sf = at(fd.entries.get('SPATIAL')) as SpatialFilterObject;
    expect(sf.type).toBe('SPATIAL_FILTER');
    expect(sf.owner, '필터의 주인').toBe(fd.handle);
    out.push(xd.handle, fd.handle, sf.handle);
  }
  expect(new Set(out).size, '함께 쓰는 사전 · 필터 없음').toBe(out.length);
  return out;
}

describe('자른 블록을 복사하면 사본도 잘려 있다', () => {
  for (const [name, way] of Object.entries(WAYS))
    it(name, async () => {
      for (const [sub, make] of Object.entries(SUBJECTS)) {
        const r = await measure(way, make);
        expect(r.src, sub).toBeGreaterThan(sub === '꺼 둔 자르기' ? 8 : 9);
        expect(r.added.length, sub).toBeGreaterThan(0);
        expect(r.miss, `${sub}: 짝 없는 선분`).toBe(0);
      }
    });
});

describe('사본의 자르기는 제 것이다', () => {
  it('원본의 자르기를 끄거나 지워도 사본은 그대로고, 사본의 것을 꺼도 원본은 그대로다', async () => {
    const h = await start();
    const [c] = cut(h, {}, 'in');
    await feed(h, 'COPY', [c!], '0,0', 'A', '3', '300,20', '');
    const ents = model(h) as InsertEntity[];
    expect(ents).toHaveLength(3);
    expect(owned(h.doc, ents)).toHaveLength(9);
    const before = ents.map((e) => pic(h.doc, [e]).length);
    h.st.session.commit({ label: 'TEST', ops: enableXclipOps(h.doc, ents[1]!, false) });
    const now = model(h).map((e) => pic(h.doc, [e]).length);
    expect(now[0]).toBe(before[0]);
    expect(now[1]).not.toBe(before[1]);
    expect(now[2]).toBe(before[2]);
    h.st.session.commit({ label: 'TEST', ops: removeXclipOps(h.doc, model(h)[0] as InsertEntity) });
    expect(xclipParts(h.doc, model(h)[2] as InsertEntity).filter?.displayBoundary).toBe(true);
    expect(pic(h.doc, [model(h)[2]!]).length).toBe(before[2]);
  });

  it('명령 취소 한 번에 사전 · 필터까지 사라지고, 다시 실행하면 돌아온다', async () => {
    const h = await start();
    const [c] = cut(h, {}, 'in');
    const n = h.doc.objects.size;
    await feed(h, 'COPY', [c!], '0,0', '300,20', '');
    expect(h.doc.objects.size).toBe(n + 3);
    h.st.session.undo();
    expect([model(h).length, h.doc.objects.size]).toEqual([1, n]);
    h.st.session.redo();
    expect(owned(h.doc, model(h))).toHaveLength(6);
  });

  it('클립보드에는 복사한 때의 자르기가 있다: 그 뒤 원본의 자르기를 지워도 붙인 것은 잘려 있다', async () => {
    for (const away of [false, true]) {
      const h = await start();
      const [c] = cut(h, {}, 'in');
      const src = pic(h.doc, [h.doc.entityIndex.get(c!)!]);
      await clip(h, [c!]);
      h.st.session.commit({ label: 'TEST', ops: removeXclipOps(h.doc, h.doc.entityIndex.get(c!) as InsertEntity) });
      if (away) other(h);
      await feed(h, 'PASTECLIP', '300,20');
      expect(differs(moved(src, MOVE), pic(h.doc, [model(h).at(-1)!]))).toBe(0);
    }
  });

  it('블록으로 묶은 뒤 원본의 자르기를 끄거나 지워도, 그 블록을 분해하면 묶은 때 그대로다. 나온 것의 자르기를 바꿔 복사하면 바꾼 대로다', async () => {
    const pack: Record<string, (h: RealApp, c: string) => Promise<unknown>> = {
      BLOCK: async (h, c) => {
        const r = defineBlockOps(h.app, { name: 'KEEP', base: { x: 0, y: 0, z: 0 }, handles: [c], mode: 'retain' });
        if ('error' in r) throw new Error(r.error);
        h.st.session.commit({ label: 'BLOCK', ops: r.ops });
        put(h, insertOf('KEEP', { insert: { x: 300, y: 20, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0 }));
      },
      PASTEBLOCK: async (h, c) => (await clip(h, [c]), await feed(h, 'PASTEBLOCK', '300,20')),
      '끌어 블록으로': (h, c) => pasteDragAsBlock(h.app, [c], { x: 0, y: 0 }, { x: 300, y: 20 }),
    };
    for (const [name, make] of Object.entries(pack))
      for (const off of [true, false]) {
        const h = await start();
        const [c] = cut(h, {}, 'in');
        const now = () => h.doc.entityIndex.get(c!) as InsertEntity;
        const src = pic(h.doc, [now()]);
        await make(h, c!);
        h.st.session.commit({ label: 'TEST', ops: off ? enableXclipOps(h.doc, now(), false) : removeXclipOps(h.doc, now()) });
        h.app.setSelection([]);
        await feed(h, 'EXPLODE', [model(h).at(-1)!.handle]);
        const out = model(h).at(-1) as InsertEntity;
        expect(out.block, name).toBe('B');
        expect(differs(moved(src, MOVE), pic(h.doc, [out])), name).toBe(0);
        h.st.session.commit({ label: 'TEST', ops: enableXclipOps(h.doc, out, false) });
        const whole = pic(h.doc, [out]);
        h.app.setSelection([]);
        await feed(h, 'COPY', [out.handle], '0,0', '0,400', '');
        expect(differs(moved(whole, affTranslate(0, 400)), pic(h.doc, [model(h).at(-1)!])), `${name} 다시 복사`).toBe(0);
      }
  });

  it('자르기를 지운 사본을 지웠다 되살려도(OOPS) 자르기가 다시 붙지 않는다', async () => {
    const h = await start();
    const [c] = cut(h, {}, 'in');
    await feed(h, 'COPY', [c!], '0,0', '300,20', '');
    const copy = model(h)[1] as InsertEntity;
    h.st.session.commit({ label: 'TEST', ops: removeXclipOps(h.doc, copy) });
    const plain = model(h)[1]!;
    h.st.session.commit({ label: 'ERASE', ops: [{ kind: 'remove', block: MODEL_SPACE, entity: plain, index: 1 }] });
    h.st.session.commit({ label: 'OOPS', ops: [{ kind: 'add', block: MODEL_SPACE, entity: plain }] });
    expect(xclipParts(h.doc, model(h)[1] as InsertEntity).filter).toBeNull();
  });

  it('다른 도면에 붙여도 주인 없는 필터가 남지 않는다', async () => {
    const h = await start();
    const hs = cut(h, {}, 'in');
    await clip(h, hs);
    other(h);
    const n = h.doc.objects.size;
    await feed(h, 'PASTECLIP', '300,20');
    expect(owned(h.doc, model(h))).toHaveLength(3);
    expect(h.doc.objects.size).toBe(n + 3);
    for (const o of h.doc.objects.values()) if (o.type === 'SPATIAL_FILTER') expect(h.doc.objects.has(String(o.owner))).toBe(true);
  });

  it('자른 블록을 도면으로 내보내도(WBLOCK) 잘려 있다', async () => {
    const h = await start();
    const hs = [...cut(h, {}, 'in'), ...cut(h, { insert: { x: 110, y: 40, z: 0 } }, 'out')];
    const want = pic(h.doc, model(h));
    const doc = buildWblockDocument(h.doc, { kind: 'objects', handles: hs, base: { x: -30, y: 5 } }).doc;
    const ents = doc.blocks.get(MODEL_SPACE)!.entities;
    expect(differs(moved(want, affTranslate(30, -5)), pic(doc, ents))).toBe(0);
    owned(doc, ents);
  });

  it('저장해 다시 읽은 도면에서도 같은 그림이고 핸들이 겹치지 않는다(DXF · DWG)', async () => {
    const h = await start();
    const hs = [...cut(h, {}, 'in'), ...cut(h, { insert: { x: 110, y: 40, z: 0 } }, 'out')];
    await feed(h, 'COPY', hs, '0,0', '300,20', '');
    await feed(h, 'MIRROR', hs, '200,0', '200,10', 'N');
    await clip(h, hs);
    await feed(h, 'PASTEBLOCK', '0,500');
    const want = pic(h.doc, model(h));
    expect(want.length).toBeGreaterThan(100);
    const dxf = readDxf(writeDxf(h.doc).data);
    const dwg = await readDwg((await writeDwg(h.doc)).data);
    for (const [kind, doc] of [['DXF', dxf], ['DWG', dwg]] as const) {
      const d = 'doc' in doc ? (doc as { doc: RealApp['doc'] }).doc : (doc as RealApp['doc']);
      const ents = d.blocks.get(MODEL_SPACE)!.entities;
      expect(differs(want, pic(d, ents)), kind).toBe(0);
      const inner = [...d.blocks.values()].filter((b) => b.name.startsWith('A$C')).flatMap((b) => b.entities);
      expect(owned(d, [...ents, ...inner]), kind).toHaveLength(24);
      const all = [...[...d.blocks.values()].flatMap((b) => b.entities.map((e) => e.handle)), ...d.objects.keys()];
      expect(new Set(all).size, kind).toBe(all.length);
    }
  });
});

/** 정해진 차례의 난수(LCG) */
function lcg(seed: number): () => number {
  let s = seed;
  return () => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
}

describe('무작위로 놓고 자른 블록', () => {
  it('어떤 배치 · 경계 · 길이든 사본을 제자리에 옮겨 놓으면 원본과 같은 그림이다', async () => {
    const r = lcg(764);
    const names = Object.keys(WAYS);
    let compared = 0;
    let segments = 0;
    for (let i = 0; i < 66; i++) {
      const name = names[i % names.length]!;
      const flip = r() < 0.3;
      const at = { x: -40 + 80 * r(), y: -40 + 80 * r(), z: 0 };
      const more: Partial<InsertEntity> = {
        insert: at,
        scale: { x: (0.5 + 2 * r()) * (r() < 0.3 ? -1 : 1), y: 0.5 + 2 * r(), z: 1 },
        rotation: 6.28 * r(),
        ...(flip ? { extrusion: { x: 0, y: 0, z: -1 } } : {}),
        ...(r() < 0.2 ? { columnCount: 2, columnSpacing: 60 } : {}),
      };
      const how = (['in', 'out', 'off'] as const)[Math.floor(r() * 3)]!;
      const n = 3 + Math.floor(r() * 4);
      const mid = affMul(flip ? [-1, 0, 0, 1, 0, 0] : [1, 0, 0, 1, 0, 0], affMul(affTranslate(at.x, at.y), affMul(affRotate(more.rotation!), affScale(more.scale!.x, more.scale!.y))));
      // 블록 한가운데 둘레의 볼록하지 않을 수도 있는 다각형
      const poly = Array.from({ length: n }, (_, k) => {
        const a = (2 * Math.PI * (k + 0.8 * r())) / n;
        const d = 8 + 18 * r();
        const [x, y] = [23 + d * Math.cos(a), 20 + d * Math.sin(a)];
        return { x: mid[0] * x + mid[2] * y + mid[4], y: mid[1] * x + mid[3] * y + mid[5] };
      });
      const m = await measure(WAYS[name]!, (h) => cut(h, more, how, poly));
      expect(m.added.length, name).toBeGreaterThan(0);
      expect(m.miss, `${i} ${name} ${how}`).toBe(0);
      if (m.src) compared++;
      segments += m.src;
    }
    expect(compared).toBe(66);
    expect(segments).toBeGreaterThan(900);
  }, 120_000);
});
