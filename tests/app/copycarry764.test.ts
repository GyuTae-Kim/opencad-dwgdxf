// @vitest-environment jsdom
/**
 * 764차: 자르기 말고도 확장 사전 · 그룹 · 그리기 순서 · 뷰포트에 딸린 것이 사본에 남는지.
 * 그림이 달라지던 것(동적 블록 값, 그리기 순서, 뷰포트의 도면층 재지정, 공간 변경 · 배치 복사 · 참조 편집 · 동적 블록 안의 자르기)과
 * 자료만 사라지던 것(AutoCAD 필드, 다른 앱의 XRECORD, 그룹)을 나눠 센다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, CadObject, DictionaryObject, Entity, FieldObject, GenericObject, GroupObject, InsertEntity, LeaderEntity, SortEntsTableObject, ViewportEntity, XRecordObject } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { pack3 } from '../../src/core/flat3';
import { viewportOverrideTable } from '../../src/core/vpoverrides';
import { defineBlockOps } from '../../src/app/blockdefine';
import { layoutViewports } from '../../src/app/scene';
import { registerViewportCommands } from '../../src/app/vpcmds';
import { dynProperties, dynSetOps } from '../../src/edit/dynblock';
import { nestedCopy } from '../../src/edit/express/xlist';
import { createImporter } from '../../src/edit/refedit/names';
import { insertXf } from '../../src/edit/refedit/xform';
import { openWorkingSet, planSave } from '../../src/edit/refedit/workset';
import { drawOrder } from '../../src/edit/draworder';
import { buildWblockDocument } from '../../src/edit/util/wblock';
import type { EditOp } from '../../src/edit/session';
import { createGroupOps, listGroups } from '../../src/edit/util/groups';
import { setXclipOps, xclipParts } from '../../src/edit/xclip';
import { fieldListHandles, fieldOf } from '../../src/io/fields';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { affTranslate } from '../../src/edit/geom/math';
import { dynMiniFixture, loadDyn } from '../dynblock/fixture';
import { circle, line } from '../edit/make';
import type { RealApp } from '../polish/real-app';
import { settle } from '../polish/real-app';
import { CLIP, define, differs, feed, grid, insertOf, model, moved, other, pic, put, start } from './carry764';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

const at = (doc: CadDocument, h: string | undefined): CadObject | undefined => doc.objects.get(String(h).toUpperCase());
const item = (doc: CadDocument, d: string | undefined, key: string): CadObject | undefined => {
  for (const [k, h] of (at(doc, d) as DictionaryObject | undefined)?.entries ?? []) if (k.toUpperCase() === key.toUpperCase()) return at(doc, h);
  return undefined;
};
const dict = (handle: string, owner: string, entries: [string, string][]): DictionaryObject => ({ type: 'DICTIONARY', handle, owner, reactors: [owner], entries: new Map(entries), hardOwner: true, cloning: 1 });
const add = (o: CadObject): EditOp => ({ kind: 'object', key: o.handle, before: null, after: o });
const text = (s: string, x: number, y: number): Entity => ({ ...entityDefaults(), type: 'TEXT', handle: '', insert: { x, y, z: 0 }, height: 5, text: s, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 }) as Entity;

/** 객체의 확장 사전에 항목들을 단다(사전이 없으면 만든다) */
function attach(h: RealApp, hd: string, make: (xd: string, n: () => string) => { entries: [string, string][]; objects: CadObject[] }): void {
  const n = () => h.st.session.newHandle();
  const e = h.doc.entityIndex.get(hd)!;
  const xd = n();
  const { entries, objects } = make(xd, n);
  const block = h.st.session.ownerOf(hd)!;
  h.st.session.commit({ label: 'TEST', ops: [add(dict(xd, hd, entries)), ...objects.map(add), { kind: 'modify', block, before: e, after: { ...e, xdict: xd } as Entity }] });
}
const cut = (h: RealApp, hd: string, poly = CLIP): void => {
  const e = h.doc.entityIndex.get(hd) as InsertEntity;
  h.st.session.commit({ label: 'TEST', ops: setXclipOps(h.doc, e, h.st.session.ownerOf(hd)!, poly, () => h.st.session.newHandle()) });
};
const added = (h: RealApp, had: ReadonlySet<string>, space = MODEL_SPACE) => h.doc.blocks.get(space)!.entities.filter((e) => !had.has(e.handle));
const handles = (h: RealApp) => new Set(h.doc.entityIndex.keys());

describe('동적 블록의 지금 값', () => {
  const value = (doc: CadDocument, e: InsertEntity, label: string) => dynProperties(doc, e)!.find((p) => p.label === label)!.value;
  async function open(): Promise<{ h: RealApp; hd: string; set(hd: string, key: string, v: number | string): void }> {
    const h = await start();
    const f = dynMiniFixture();
    other(h, loadDyn(f.text));
    const set = (hd: string, key: string, v: number | string) => {
      const r = dynSetOps(h.doc, h.doc.entityIndex.get(hd) as InsertEntity, { key, value: v }, () => h.st.session.newHandle());
      expect(r.ops.length).toBeGreaterThan(0);
      h.st.session.commit({ label: 'TEST', ops: r.ops });
    };
    return { h, hd: f.h.insM!, set };
  }

  it('원본의 값을 바꾸거나 원본을 지운 뒤에도 사본의 값은 복사한 때 것이고, 사본의 다른 값을 바꿔도 그림이 튀지 않는다', async () => {
    for (const after of ['바꿈', '지움'] as const) {
      const { h, hd, set } = await open();
      set(hd, '지름', 6);
      const had = handles(h);
      await feed(h, 'COPY', [hd], '0,0', '30,0', '');
      const copy = added(h, had)[0] as InsertEntity;
      const src = h.doc.entityIndex.get(hd) as InsertEntity;
      expect(copy.xdict).toBeTruthy();
      expect(copy.xdict).not.toBe(src.xdict);
      const was = pic(h.doc, [copy]);
      if (after === '바꿈') set(hd, '지름', 2);
      else h.st.session.commit({ label: 'ERASE', ops: [{ kind: 'remove', block: MODEL_SPACE, entity: src, index: h.st.session.ownerIndex(hd) }] });
      expect(value(h.doc, copy, '지름'), after).toBe(6);
      expect(differs(was, pic(h.doc, [copy]))).toBe(0);
      // 보임 상태를 「원만」으로: 원은 지름 6 그대로다
      set(copy.handle, '보기', '원만');
      const now = pic(h.doc, [h.doc.entityIndex.get(copy.handle)!]);
      const xs = now.flatMap((s) => [s[1], s[3]]);
      let [lo, hi] = [Infinity, -Infinity];
      for (const x of xs) [lo, hi] = [Math.min(lo, x), Math.max(hi, x)];
      expect(hi - lo, after).toBeCloseTo(6, 1);
    }
  });

  it('잘라내 붙여도 값이 남는다', async () => {
    const { h, hd, set } = await open();
    set(hd, '지름', 4);
    set(hd, '보기', '원만');
    const had = handles(h);
    await feed(h, 'CUTCLIP', [hd]);
    await feed(h, 'PASTECLIP', '50,50');
    const e = added(h, had)[0] as InsertEntity;
    expect([value(h.doc, e, '지름'), value(h.doc, e, '보기')]).toEqual([4, '원만']);
  });

  it('정의 안에 자른 블록이 있으면 값을 바꿔 새로 그린 참조에서도 잘려 있다', async () => {
    const { h, hd, set } = await open();
    define(h, 'B', grid());
    const inner = insertOf('B', { insert: { x: 0, y: 0, z: 0 }, scale: { x: 0.1, y: 0.1, z: 0.1 }, rotation: 0, handle: h.st.session.newHandle() });
    h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: 'DYN-MINI', entity: inner }] });
    cut(h, inner.handle, [{ x: 0.5, y: 0.5 }, { x: 3, y: 0.7 }, { x: 2, y: 3 }]);
    set(hd, '지름', 6);
    const key = tableKey((h.doc.entityIndex.get(hd) as InsertEntity).block);
    expect(key).toMatch(/^\*U/);
    const own = h.doc.blocks.get(key)!.entities.find((e) => e.type === 'INSERT') as InsertEntity;
    const { filter, xdict } = xclipParts(h.doc, own);
    expect(filter?.displayBoundary).toBe(true);
    expect(xdict!.owner).toBe(own.handle);
    expect(filter!.handle).not.toBe(xclipParts(h.doc, h.doc.entityIndex.get(inner.handle) as InsertEntity).filter!.handle);
  });
});

/** 블록(공간)의 두 객체 앞뒤를 그리기 순서 표로 바꾼다 */
function swap(h: RealApp, key: string, t: string, w: string): void {
  const n = () => h.st.session.newHandle();
  const rec = h.doc.blockRecords.get(key)!;
  const xd = n();
  const so = n();
  const old = rec.xdict ? (at(h.doc, rec.xdict) as DictionaryObject) : null;
  const st: SortEntsTableObject = { type: 'SORTENTSTABLE', handle: so, owner: xd, blockRecord: rec.handle, entries: [{ entity: t, sort: w }, { entity: w, sort: t }] };
  h.st.session.commit({ label: 'TEST', ops: [add(dict(xd, rec.handle, [...(old?.entries ?? []), ['ACAD_SORTENTS', so]])), add(st), { kind: 'blockRecord', key, before: rec, after: { ...rec, xdict: xd } }] });
}
const kinds = (l: readonly Entity[]) => l.map((e) => (e.type === 'TEXT' ? '글자' : e.type === 'CIRCLE' ? '가림막' : e.type));

describe('그리는 차례', () => {
  /** 글자가 가림막 위에 보이는 도면. table = 목록에서는 가림막이 뒤인데 그리기 순서 표가 앞뒤를 바꾼 것(AutoCAD가 쓴 도면 꼴) */
  async function open(table: boolean): Promise<{ h: RealApp; t: string; w: string }> {
    const h = await start();
    const mask = circle(10, 0, 8);
    const word = text('A', 5, 0);
    const [a, b] = table ? put(h, word, mask) : put(h, mask, word);
    const [t, w] = table ? [a!, b!] : [b!, a!];
    if (table) swap(h, MODEL_SPACE, t, w);
    return { h, t, w };
  }

  for (const table of [false, true])
    it(`글자를 먼저 골라도 사본의 글자는 가림막 위에 있다(${table ? '그리기 순서 표' : '목록 차례'})`, async () => {
      const ways: Record<string, (h: RealApp, hs: string[]) => Promise<unknown>> = {
        COPY: (h, hs) => feed(h, 'COPY', hs, '0,0', 'A', '3', '100,0', ''),
        MIRROR: (h, hs) => feed(h, 'MIRROR', hs, '200,0', '200,10', 'N'),
        '-ARRAY': (h, hs) => feed(h, '-ARRAY', hs, 'R', '1', '3', '300'),
        PASTECLIP: async (h, hs) => (await feed(h, 'COPYBASE', hs, '0,0'), await feed(h, 'PASTECLIP', '100,0')),
      };
      for (const [name, run] of Object.entries(ways)) {
        const { h, t, w } = await open(table);
        const had = handles(h);
        await run(h, [t, w]);
        const got = kinds(added(h, had));
        expect(got.length, name).toBeGreaterThan(1);
        expect(got, name).toEqual(got.map((_, i) => (i % 2 ? '글자' : '가림막')));
      }
    });

  it('블록으로 붙이거나 블록 · 연관 배열로 만들 때도 같다', async () => {
    for (const table of [false, true]) {
      const a = await open(table);
      await feed(a.h, 'COPYBASE', [a.t, a.w], '0,0');
      await feed(a.h, 'PASTEBLOCK', '100,0');
      const block = [...a.h.doc.blocks.values()].find((b) => b.name.startsWith('A$C'))!;
      expect(kinds(block.entities), 'PASTEBLOCK').toEqual(['가림막', '글자']);
      for (const mode of ['retain', 'delete', 'convert'] as const) {
        const b = await open(table);
        const r = defineBlockOps(b.h.app, { name: 'K', base: { x: 0, y: 0, z: 0 }, handles: [b.t, b.w], mode });
        if ('error' in r) throw new Error(r.error);
        b.h.st.session.commit({ label: 'BLOCK', ops: r.ops });
        expect(kinds(b.h.doc.blocks.get('K')!.entities), mode).toEqual(['가림막', '글자']);
        expect(kinds(model(b.h)), mode).toEqual(mode === 'retain' ? (table ? ['글자', '가림막'] : ['가림막', '글자']) : mode === 'convert' ? ['INSERT'] : []);
        b.h.st.session.undo();
        expect(model(b.h).map((e) => e.handle)).toEqual(table ? [b.t, b.w] : [b.w, b.t]);
      }
      const c = await open(table);
      await feed(c.h, 'ARRAYRECT', [c.t, c.w], 'COU', '2', '1', 'S', '100', '100', 'X');
      const srcs = [...c.h.doc.blocks.values()].filter((b) => b.entities.some((e) => e.type === 'TEXT') && !b.name.toUpperCase().includes('SPACE'));
      expect(srcs.length).toBeGreaterThan(0);
      for (const b of srcs) expect(kinds(b.entities), 'ARRAYRECT').toEqual(['가림막', '글자']);
    }
  });
});

describe('제 그리기 순서 표가 있는 블록', () => {
  /** 글자가 목록에서는 앞이지만 표로는 가림막 위인 블록 K와 그 참조 */
  async function open(): Promise<{ h: RealApp; ins: InsertEntity; want: string[] }> {
    const h = await start();
    define(h, 'K', [text('A', 5, 0), circle(10, 0, 8)]);
    const [t, w] = h.doc.blocks.get('K')!.entities.map((e) => e.handle);
    swap(h, 'K', t!, w!);
    const [i] = put(h, insertOf('K', { scale: { x: 1, y: 1, z: 1 }, rotation: 0, insert: { x: 0, y: 0, z: 0 } }));
    return { h, ins: h.doc.entityIndex.get(i!) as InsertEntity, want: ['가림막', '글자'] };
  }

  it('분해하거나 참조 편집으로 열어도 글자가 위에 있다', async () => {
    const { h, ins, want } = await open();
    const target = { kind: 'block' as const, doc: h.doc, key: 'K', xf: insertXf(h.doc.blocks.get('K')!, ins) as Exclude<ReturnType<typeof insertXf>, string> };
    const res = openWorkingSet(target, { host: h.doc, space: MODEL_SPACE, attdefs: false, newHandle: () => h.st.session.newHandle() });
    expect(kinds(res.copies)).toEqual(want);
    await feed(h, 'EXPLODE', [ins.handle]);
    expect(kinds(model(h))).toEqual(want);
  });

  it('다른 도면에 붙이거나 도면으로 내보내도(WBLOCK) 같다', async () => {
    const { h, ins, want } = await open();
    const wb = buildWblockDocument(h.doc, { kind: 'block', name: 'K' }).doc;
    expect(kinds(drawOrder(wb, MODEL_SPACE))).toEqual(want);
    const src = h.doc;
    await feed(h, 'COPYBASE', [ins.handle], '0,0');
    other(h);
    await feed(h, 'PASTECLIP', '0,0');
    expect(kinds(drawOrder(h.doc, 'K'))).toEqual(want);
    // 외부 참조를 결합할 때 쓰는 가져오기
    const imp = createImporter(src, h.doc, (_k, n) => `X$0$${n}`, () => h.st.session.newHandle());
    imp.entity(ins);
    h.st.session.commit({ label: 'TEST', ops: imp.ops });
    expect(kinds(drawOrder(h.doc, 'X$0$K'))).toEqual(want);
  });

  it('동적 블록의 값을 바꿔 새로 그린 참조도 정의의 표를 따른다', async () => {
    const h = await start();
    const f = dynMiniFixture();
    other(h, loadDyn(f.text));
    const [c, l] = [f.h.circle!, f.h.line!];
    const before = drawOrder(h.doc, 'DYN-MINI').map((e) => e.type);
    swap(h, 'DYN-MINI', c, l);
    const def = drawOrder(h.doc, 'DYN-MINI').map((e) => e.type);
    expect(def).not.toEqual(before);
    const r = dynSetOps(h.doc, h.doc.entityIndex.get(f.h.insM!) as InsertEntity, { key: dynProperties(h.doc, h.doc.entityIndex.get(f.h.insM!) as InsertEntity)!.find((p) => p.label === '지름')!.key, value: 6 }, () => h.st.session.newHandle());
    h.st.session.commit({ label: 'TEST', ops: r.ops });
    const key = tableKey((h.doc.entityIndex.get(f.h.insM!) as InsertEntity).block);
    expect(key).toMatch(/^\*U/);
    expect(drawOrder(h.doc, key).map((e) => e.type)).toEqual(def);
  });
});

describe('AutoCAD 필드와 다른 앱의 자료', () => {
  /** 원의 지름을 보이는 AutoCAD 필드가 든 글자: 확장 사전 → ACAD_FIELD → TEXT → FIELD → 자식 FIELD(원) */
  async function open(): Promise<{ h: RealApp; t: string; c: string; list: string }> {
    const h = await start();
    const [c, t] = put(h, circle(0, 0, 5), text('10', 0, 0));
    const field = (f: Partial<FieldObject>): FieldObject => ({ evaluator: '_text', code: '', children: [], objects: [], evalOptions: 63, filingOptions: 0, state: 31, evalStatus: 2, errorCode: 0, errorMessage: '', ...f });
    let list = '';
    attach(h, t!, (xd, n) => {
      const [fd, top, kid] = [n(), n(), n()];
      list = n();
      return {
        entries: [['ACAD_FIELD', fd]],
        objects: [
          dict(fd, xd, [['TEXT', top]]),
          { type: 'FIELD', handle: top, owner: fd, reactors: [fd], field: field({ code: '%<\\_FldIdx 0>%', children: [kid], valueString: '10' }) } as GenericObject,
          { type: 'FIELD', handle: kid, owner: top, field: field({ evaluator: 'AcObjProp', code: '\\AcObjProp Object(%<\\_ObjIdx 0>%).Diameter', objects: [c!], valueString: '10' }) } as GenericObject,
          { type: 'FIELDLIST', handle: list, owner: h.doc.rootDictionary, raw: [{ code: 100, value: 'AcDbIdSet' }, { code: 90, value: 0 }, { code: 330, value: top }, { code: 330, value: kid }, { code: 100, value: 'AcDbFieldList' }] } as GenericObject,
        ],
      };
    });
    return { h, t: t!, c: c!, list };
  }
  const top = (doc: CadDocument, e: Entity) => item(doc, item(doc, e.xdict, 'ACAD_FIELD')?.handle, 'TEXT') as GenericObject;

  it('글자의 사본에도 제 필드가 있다. 원과 함께 복사하면 사본의 원을, 글자만 복사하면 원래 원을 가리킨다', async () => {
    const { h, t, c, list } = await open();
    const had = handles(h);
    await feed(h, 'COPY', [t, c], '0,0', 'A', '3', '50,0', '');
    await feed(h, 'COPY', [t], '0,0', '0,50', '');
    const got = added(h, had);
    expect(got.map((e) => e.type)).toEqual(['CIRCLE', 'TEXT', 'CIRCLE', 'TEXT', 'TEXT']);
    const seen: string[] = [];
    for (const [i, of] of [[1, got[0]!.handle], [3, got[2]!.handle], [4, c]] as const) {
      const f = top(h.doc, got[i]!);
      expect(f.type).toBe('FIELD');
      const kid = at(h.doc, fieldOf(f)!.children[0]) as GenericObject;
      expect(kid.owner).toBe(f.handle);
      expect(fieldOf(kid)!.objects).toEqual([of]);
      seen.push(f.handle, kid.handle);
    }
    const src = top(h.doc, h.doc.entityIndex.get(t)!);
    expect(new Set([...seen, src.handle]).size).toBe(7);
    // 필드 목록에도 들어간다
    expect(fieldListHandles((at(h.doc, list) as GenericObject).raw)).toEqual([src.handle, fieldOf(src)!.children[0], ...seen]);
    // 저장해 다시 읽어도 같다
    const dxf = readDxf(writeDxf(h.doc).data) as unknown as CadDocument & { doc?: CadDocument };
    const d = dxf.doc ?? dxf;
    const texts = d.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'TEXT');
    expect(texts.map((e) => fieldOf(at(d, fieldOf(top(d, e))!.children[0]))!.objects[0])).toEqual([c, got[0]!.handle, got[2]!.handle, c]);
  });

  it('다른 앱의 XRECORD도 제 사본을 받고 저 자신을 가리키던 핸들은 사본을 가리킨다. 모르는 종류가 섞인 항목은 원본에만 둔다', async () => {
    const h = await start();
    const [l] = put(h, line(0, 0, 10, 0));
    attach(h, l!, (xd, n) => {
      const [d, x, y] = [n(), n(), n()];
      const rec: XRecordObject = { type: 'XRECORD', handle: x, owner: d, cloning: 1, data: [{ code: 1, value: 'BOLT' }, { code: 330, value: l! }, { code: 330, value: 'ABCDE' }] };
      const odd = { type: 'ACME_THING', handle: y, owner: xd, raw: [{ code: 100, value: 'AcmeThing' }] } as GenericObject;
      return { entries: [['ACME', d], ['ACME_ODD', y]], objects: [dict(d, xd, [['PART', x]]), rec, odd] };
    });
    const had = handles(h);
    await feed(h, 'COPY', [l!], '0,0', '0,10', '');
    const c = added(h, had)[0]!;
    expect([...(at(h.doc, c.xdict) as DictionaryObject).entries.keys()]).toEqual(['ACME']);
    const rec = item(h.doc, item(h.doc, c.xdict, 'ACME')!.handle, 'PART') as XRecordObject;
    expect(rec.data).toEqual([{ code: 1, value: 'BOLT' }, { code: 330, value: c.handle }, { code: 330, value: 'ABCDE' }]);
    // 다른 도면에는 옮기지 않는다(그 도면의 핸들을 가리킨다)
    await feed(h, 'COPYBASE', [l!], '0,0');
    other(h);
    await feed(h, 'PASTECLIP', '0,0');
    expect(model(h)[0]!.xdict).toBeUndefined();
  });

  it('하이퍼링크와 XDATA는 객체에 붙어 있어 어느 길이든 함께 간다', async () => {
    const h = await start();
    const xdata = [{ app: 'PE_URL', items: [{ code: 1000, value: 'https://a.test' }] }, { app: 'ACME', items: [{ code: 1070, value: 7 }] }];
    const hs = put(h, { ...line(0, 0, 10, 0), xdata } as Entity);
    await feed(h, 'COPY', hs, '0,0', '0,10', '');
    await feed(h, 'MIRROR', hs, '0,20', '10,20', 'N');
    await feed(h, 'COPYBASE', hs, '0,0');
    await feed(h, 'PASTECLIP', '0,50');
    expect(model(h).map((e) => e.xdata)).toEqual([xdata, xdata, xdata, xdata]);
  });

  it('확장 사전이 없는 객체의 복사에는 아무것도 더하지 않는다', async () => {
    const h = await start();
    const hs = put(h, line(0, 0, 10, 0), circle(0, 0, 3));
    const n = h.doc.objects.size;
    await feed(h, 'COPY', hs, '0,0', '0,10', '');
    expect([model(h).length, h.doc.objects.size]).toEqual([4, n]);
  });
});

describe('그룹', () => {
  it('그룹을 통째로 복사하면 사본마다 이름 없는 그룹이 생기고, 일부만 복사하면 생기지 않는다', async () => {
    const h = await start();
    const hs = put(h, line(0, 0, 10, 0), circle(0, 0, 3), circle(20, 0, 3));
    const g = createGroupOps(h.doc, 'G', '받침', hs.slice(0, 2), () => h.st.session.newHandle())!;
    h.st.session.commit({ label: 'GROUP', ops: g.ops });
    let had = handles(h);
    await feed(h, 'COPY', hs, '0,0', 'A', '3', '0,50', '');
    const got = added(h, had).map((e) => e.handle);
    const made = listGroups(h.doc).slice(1).map((x) => x.group as GroupObject);
    expect(listGroups(h.doc).map((x) => x.name)).toEqual(['G', '*A1', '*A2']);
    expect(made.map((x) => [x.entities, x.unnamed, x.description])).toEqual([[[got[0], got[1]], true, '받침'], [[got[3], got[4]], true, '받침']]);
    had = handles(h);
    await feed(h, 'COPY', [hs[0]!], '0,0', '0,90', '');
    expect(added(h, had)).toHaveLength(1);
    expect(listGroups(h.doc)).toHaveLength(3);
    h.st.session.undo();
    h.st.session.undo();
    expect(listGroups(h.doc).map((x) => x.name)).toEqual(['G']);
  });
});

describe('다른 도면에서 붙인 것', () => {
  it('원본의 핸들이 이 도면의 그룹이 가리키는 핸들과 같아도 그룹을 만들지 않는다', async () => {
    const h = await start();
    const hs = put(h, line(0, 0, 10, 0), circle(0, 0, 3));
    await feed(h, 'COPYBASE', hs, '0,0');
    other(h);
    const here = put(h, line(0, 0, 10, 0), circle(0, 0, 3));
    expect(here, '두 도면의 핸들이 같음(시험 전제)').toEqual(hs);
    h.st.session.commit({ label: 'GROUP', ops: createGroupOps(h.doc, 'G', '', here, () => h.st.session.newHandle())!.ops });
    await feed(h, 'PASTECLIP', '50,0');
    expect(model(h)).toHaveLength(4);
    expect(listGroups(h.doc).map((x) => x.name)).toEqual(['G']);
  });
});

describe('배치와 뷰포트', () => {
  async function open(): Promise<{ h: RealApp; key: string; vp: ViewportEntity }> {
    const h = await start();
    registerViewportCommands(h.app);
    define(h, 'B', grid());
    const layout = h.doc.layouts.find((l) => l.blockName.toUpperCase() !== MODEL_SPACE)!;
    const key = tableKey(layout.blockName);
    // 가짜 엔진은 장면을 짓지 못한다: 범위만 넣어 둔다
    for (const k of [MODEL_SPACE, key]) if (!h.st.scenes.has(k)) h.st.scenes.set(k, { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
    await h.app.setSpace(key);
    await settle();
    const paper = h.doc.blocks.get(key)!;
    // 용지 뷰포트(id 1)와 모형을 1:2로 보는 뷰포트
    const view = (id: number, x: number, width: number, viewHeight: number) =>
      ({ ...(entityDefaults() as object), type: 'VIEWPORT', handle: h.st.session.newHandle(), owner: paper.recordHandle, paperSpace: true, center: { x, y: 100, z: 0 }, width, height: 160, status: id, id, viewCenter: { x: 100, y: 100 }, snapBase: { x: 0, y: 0 }, snapSpacing: { x: 10, y: 10 }, gridSpacing: { x: 10, y: 10 }, viewDirection: { x: 0, y: 0, z: 1 }, viewTarget: { x: 0, y: 0, z: 0 }, lensLength: 50, frontClip: 0, backClip: 0, viewHeight, snapAngle: 0, twistAngle: 0, circleSides: 1000, flags: 32864, frozenLayers: [], renderMode: 0, ucsPerViewport: true }) as unknown as ViewportEntity;
    const vp = view(2, 100, 200, 320);
    h.st.session.commit({ label: 'TEST', ops: [view(1, 148, 420, 160), vp].map((entity) => ({ kind: 'add', block: key, entity })) });
    expect(layoutViewports(h.doc, h.st.layoutFor(h.st.displaySpace)!).map((v) => v.handle)).toEqual([vp.handle]);
    return { h, key, vp };
  }
  /** 도면층 0의 색을 그 뷰포트에서만 빨강으로 */
  function override(h: RealApp, vp: string): void {
    const n = () => h.st.session.newHandle();
    const layer = h.doc.layers.get('0')!;
    const [xd, x] = [n(), n()];
    const rec: XRecordObject = { type: 'XRECORD', handle: x, owner: xd, cloning: 1, data: [{ code: 102, value: '{ADSK_LYR_COLOR_OVERRIDE' }, { code: 335, value: vp }, { code: 420, value: 0xc3000001 }, { code: 102, value: '}' }] };
    h.st.session.commit({ label: 'TEST', ops: [add(dict(xd, layer.handle, [['ADSK_XREC_LAYER_COLOR_OVR', x]])), add(rec), { kind: 'layer', key: '0', before: layer, after: { ...layer, xdict: xd } }] });
  }

  it('배치를 복사하면 자른 블록 · 그리는 차례 · 뷰포트의 도면층 색이 원래 배치와 같다', async () => {
    const { h, key, vp } = await open();
    const n = () => h.st.session.newHandle();
    const rec = h.doc.blocks.get(key)!.recordHandle;
    const ins = insertOf('B', { handle: n(), owner: rec, paperSpace: true });
    const mask = { ...circle(10, 10, 5), handle: n(), owner: rec, paperSpace: true } as Entity;
    const note = { ...entityDefaults(), type: 'MTEXT', handle: n(), owner: rec, paperSpace: true, insert: { x: 60, y: 60, z: 0 }, height: 2.5, width: 0, attachment: 1, drawingDirection: 1, text: '메모', style: 'Standard', rotation: 0, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 } as Entity;
    const lead = { ...entityDefaults(), type: 'LEADER', handle: n(), owner: rec, paperSpace: true, dimStyle: 'Standard', verts: pack3([{ x: 40, y: 40, z: 0 }, { x: 60, y: 60, z: 0 }]), arrowHead: true, pathType: 0, creation: 0, hooklineDirection: 0, hookline: false, textHeight: 2.5, textWidth: 0, horizontalDirection: { x: 1, y: 0, z: 0 }, normal: { x: 0, y: 0, z: 1 }, annotation: note.handle } as LeaderEntity;
    note.reactors = [lead.handle];
    h.st.session.commit({ label: 'TEST', ops: [ins, mask, note, lead].map((entity) => ({ kind: 'add', block: key, entity })) });
    cut(h, ins.handle);
    override(h, vp.handle);
    const old = viewportOverrideTable(h.doc).get(vp.handle)!;
    expect(old.get('0')).toEqual({ aci: 1 });
    const source = h.doc.blocks.get(key)!.entities;
    const want = pic(h.doc, source.filter((e) => e.type !== 'VIEWPORT'), key);
    const name = h.doc.layouts.find((l) => tableKey(l.blockName) === key)!.name;
    await feed(h, 'LAYOUT', 'C', name, '사본');
    const made = h.doc.layouts.find((l) => l.name === '사본')!;
    const ents = h.doc.blocks.get(tableKey(made.blockName))!.entities;
    expect(ents.map((e) => e.type)).toEqual(source.map((e) => e.type));
    expect(differs(want, pic(h.doc, ents.filter((e) => e.type !== 'VIEWPORT'), tableKey(made.blockName)))).toBe(0);
    // 지시선은 이 배치에 복사한 글을 가리킨다(전에는 원래 배치의 글)
    const [memo, arrow] = [ents.find((e) => e.type === 'MTEXT')!, ents.find((e) => e.type === 'LEADER')! as LeaderEntity];
    expect([arrow.annotation, memo.reactors]).toEqual([memo.handle, [arrow.handle]]);
    const copy = ents[source.indexOf(source.find((e) => e.handle === vp.handle)!)]!;
    expect(viewportOverrideTable(h.doc).get(copy.handle)?.get('0')).toEqual({ aci: 1 });
    expect(viewportOverrideTable(h.doc).get(vp.handle)).toEqual(old);
    // DWG로 저장해 다시 읽어도 두 뷰포트에 남는다
    const back = (await readDwg((await writeDwg(h.doc)).data)) as unknown as { doc?: CadDocument } & CadDocument;
    const t = viewportOverrideTable(back.doc ?? back);
    expect([t.get(vp.handle)?.get('0'), t.get(copy.handle)?.get('0')]).toEqual([{ aci: 1 }, { aci: 1 }]);
  });

  it('배치의 자른 블록을 모형으로 옮겨도(CHSPACE) 잘려 있다', async () => {
    const { h, key } = await open();
    const ins = insertOf('B', { handle: h.st.session.newHandle(), paperSpace: true, insert: { x: 60, y: 60, z: 0 } });
    h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: key, entity: ins }] });
    cut(h, ins.handle, CLIP.map((p) => ({ x: p.x - 40, y: p.y + 10 })));
    const lines = pic(h.doc, [h.doc.entityIndex.get(ins.handle)!], key).length;
    const whole = pic(h.doc, [{ ...ins, xdict: undefined } as Entity], key).length;
    expect(lines).not.toBe(whole);
    const had = handles(h);
    await feed(h, 'CHSPACE', [ins.handle]);
    const got = added(h, had);
    expect(got, h.out().slice(-4).join(' / ')).toHaveLength(1);
    expect(pic(h.doc, got).length).toBe(lines);
    expect(xclipParts(h.doc, got[0] as InsertEntity).xdict!.owner).toBe(got[0]!.handle);
  });
});

describe('블록 안에서 꺼낸 것', () => {
  /** 자른 블록 B가 든 블록 OUT과 그 참조 */
  async function open(): Promise<{ h: RealApp; o: InsertEntity; inner: InsertEntity }> {
    const h = await start();
    define(h, 'B', grid());
    define(h, 'OUT', [insertOf('B')]);
    const inner = h.doc.blocks.get('OUT')!.entities[0] as InsertEntity;
    cut(h, inner.handle);
    const [o] = put(h, insertOf('OUT', { insert: { x: 40, y: 10, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0 }));
    return { h, o: h.doc.entityIndex.get(o!) as InsertEntity, inner: h.doc.entityIndex.get(inner.handle) as InsertEntity };
  }

  it('중첩된 객체 복사(NCOPY)로 꺼낸 자른 블록도 잘려 있다', async () => {
    const { h, o, inner } = await open();
    const c = nestedCopy(inner, [{ def: h.doc.blocks.get('OUT')!, insert: o }], h.doc) as Entity;
    put(h, c);
    expect(differs(moved(pic(h.doc, [inner]), affTranslate(40, 10)), pic(h.doc, [c]))).toBe(0);
  });

  it('참조 편집으로 연 작업 사본도 잘려 있고, 그대로 저장하면 바뀐 객체가 없다', async () => {
    const { h, o, inner } = await open();
    const newHandle = () => h.st.session.newHandle();
    const target = { kind: 'block' as const, doc: h.doc, key: 'OUT', xf: insertXf(h.doc.blocks.get('OUT')!, o) as Exclude<ReturnType<typeof insertXf>, string> };
    const res = openWorkingSet(target, { host: h.doc, space: MODEL_SPACE, attdefs: false, newHandle });
    h.st.session.commit({ label: 'REFEDIT', ops: res.ops });
    const work = h.doc.entityIndex.get(res.copies[0]!.handle) as InsertEntity;
    expect(differs(moved(pic(h.doc, [inner]), affTranslate(40, 10)), pic(h.doc, [work]))).toBe(0);
    expect(xclipParts(h.doc, work).xdict!.owner).toBe(work.handle);
    const plan = planSave({ target, host: h.doc, space: MODEL_SPACE, working: [work], origin: res.origin, snapshot: res.snapshot, newHandle });
    expect([plan.kept, plan.changed, plan.added]).toEqual([1, 0, 0]);
  });
});
