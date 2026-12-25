/**
 * 766차: 외부 참조를 결합하면(-XREF 결합 · XBIND · 전송의 사본) 참조 도면의 이미지와 PDF · DWF · DGN 밑그림이 정의와 함께 들어오고, 상대 경로는 참조
 * 파일의 폴더에서 푼 것으로 적히는지. 전에는 「옮기지 못한 객체」로 빠져 그림이 사라졌다
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, DictionaryObject, Entity, ImageDefObject, UnderlayDefObject } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { imageAttachOps, pdfAttachOps } from '../../src/edit/blkcmds/attach';
import { xbindOps } from '../../src/edit/blkcmds/xref';
import { namedDictionary } from '../../src/edit/layertools/clone';
import { bindXrefOps } from '../../src/edit/refedit/bind';
import { applyOps, inverseTransaction } from '../../src/edit/session';
import { DEFAULT_SETTINGS, type TransmitItem, planPackage } from '../../src/edit/transmit/plan';
import { pathThrough } from '../../src/edit/util/refpath';
import { writeDxf } from '../../src/io/dxf/writer';
import { readCadFile } from '../../src/io/index';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';

const te = new TextEngine(null);
let n = 0x9000;
const H = () => (n++).toString(16).toUpperCase();
const at = (x: number, y: number) => ({ x, y, z: 0 });
const space = (d: CadDocument, name = MODEL_SPACE) => d.blocks.get(tableKey(name))!;

function image(d: CadDocument, fileName: string, x = 0, block = MODEL_SPACE): void {
  applyOps(d, imageAttachOps(d, { fileName, widthPx: 40, heightPx: 30, space: block, insert: at(x, 0), width: 40, rotation: 0, props: entityDefaults() }, H).ops);
}
function pdf(d: CadDocument, fileName: string, page = 1): void {
  applyOps(d, pdfAttachOps(d, { fileName, page, space: MODEL_SPACE, insert: at(100, 0), scale: 1, rotation: 0, insunits: 4, props: entityDefaults() }, H).ops);
}
/** DWF · DGN은 이 앱이 부착하지 않으므로 직접 적는다 */
function underlay(d: CadDocument, kind: 'DWF' | 'DGN', fileName: string): void {
  const dict = H();
  const def = H();
  const root = d.objects.get(d.rootDictionary!) as DictionaryObject;
  root.entries.set(`ACAD_${kind}DEFINITIONS`, dict);
  d.objects.set(dict, { type: 'DICTIONARY', handle: dict, owner: root.handle, entries: new Map([[`${kind} 원본`, def]]), hardOwner: false, cloning: 1 });
  d.objects.set(def, { type: `${kind}DEFINITION`, handle: def, owner: dict, fileName, name: '모형' } as UnderlayDefObject);
  const e = { ...entityDefaults(), type: `${kind}UNDERLAY`, handle: H(), owner: space(d).recordHandle, definition: def, insert: at(200, 0), scale: { x: 1, y: 1, z: 1 }, rotation: 0, flags: 2, contrast: 100, fade: 0, clipBoundary: [{ x: 0, y: 0 }, { x: 9, y: 0 }, { x: 9, y: 9 }] } as unknown as Entity;
  applyOps(d, [{ kind: 'add', block: MODEL_SPACE, entity: e }]);
}
function xref(d: CadDocument, name: string, xrefPath: string, block = MODEL_SPACE): void {
  const rec = H();
  d.blocks.set(tableKey(name), { name, handle: H(), endHandle: H(), recordHandle: rec, basePoint: at(0, 0), flags: 4 | 32, xrefPath, entities: [] });
  d.blockRecords.set(tableKey(name), { name, handle: rec, flags: 0, insertUnits: 0, explodable: true, scalable: true });
  place(d, name, block);
}
function place(d: CadDocument, name: string, block = MODEL_SPACE): void {
  const e = { ...entityDefaults(), type: 'INSERT', handle: H(), owner: space(d, block).recordHandle, block: name, insert: at(0, 0), scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] } as Entity;
  applyOps(d, [{ kind: 'add', block, entity: e }]);
}
/** 블록이 든 객체마다 [종류, 정의의 경로] */
function files(d: CadDocument, block: string): [string, string][] {
  return space(d, block).entities.flatMap((e) => {
    const h = e.type === 'IMAGE' ? e.imageDef : 'definition' in e ? e.definition : undefined;
    return h ? [[e.type, (d.objects.get(h) as ImageDefObject | undefined)?.fileName ?? '없음'] as [string, string]] : [];
  });
}
const names = (d: CadDocument, dict: string) => [...(namedDictionary(d, dict)?.entries.keys() ?? [])];
const defs = (d: CadDocument) => [...d.objects.values()].filter((o) => /^(IMAGEDEF|(PDF|DWF|DGN)DEFINITION)$/.test(o.type));
const bind = (host: CadDocument, x: CadDocument, nested?: (name: string) => CadDocument | null) => {
  const r = bindXrefOps(host, 'X', x, H, { nested: (b) => nested?.(b.name) ?? null })!;
  applyOps(host, r.ops);
  return r;
};

describe('참조 도면에 적힌 경로를 이 도면에서 본 경로로', () => {
  it.each([
    ['.\\refs\\x.dwg', 'img\\a.png', '.\\refs\\img\\a.png'],
    ['.\\refs\\x.dwg', '.\\a.png', '.\\refs\\a.png'],
    ['.\\refs\\x.dwg', '..\\a.png', '.\\a.png'],
    ['.\\refs\\x.dwg', '..\\..\\a.png', '..\\a.png'],
    ['..\\x.dwg', '..\\a.png', '..\\..\\a.png'],
    ['..\\refs\\x.dwg', 'a.png', '..\\refs\\a.png'],
    ['refs/x.dwg', '../img/a.png', 'img/a.png'],
    ['x.dwg', 'img\\a.png', 'img\\a.png'],
    ['', 'a.png', 'a.png'],
    ['C:\\job\\refs\\x.dwg', '..\\a.png', 'C:\\job\\a.png'],
    ['C:\\x.dwg', '..\\..\\a.png', 'C:\\a.png'],
    ['\\\\srv\\share\\refs\\x.dwg', '..\\..\\a.png', '\\\\srv\\share\\a.png'],
    ['/job/refs/x.dwg', '../a.png', '/job/a.png'],
    ['https://a.test/refs/x.dwg', '../../a.png', 'https://a.test/a.png'],
    ['.\\refs\\x.dwg', 'D:\\pics\\a.png', 'D:\\pics\\a.png'],
    ['.\\refs\\x.dwg', '\\\\srv\\share\\a.png', '\\\\srv\\share\\a.png'],
    ['.\\refs\\x.dwg', 'https://a.test/a.png', 'https://a.test/a.png'],
    ['.\\refs\\x.dwg', '', ''],
  ])('%s 안의 %s는 %s', (via, p, want) => expect(pathThrough(via, p)).toBe(want));
});

describe('결합', () => {
  it('이미지와 밑그림 네 종류가 정의 · 사전 항목 · 반응자와 함께 들어온다', () => {
    const x = createNewDocument('metric');
    image(x, 'img\\Logo.png');
    pdf(x, '..\\Plan.pdf', 3);
    underlay(x, 'DWF', 'D:\\out\\a.dwf');
    underlay(x, 'DGN', 'b.dgn');
    const host = createNewDocument('metric');
    xref(host, 'X', '.\\refs\\x.dwg');
    const before = defs(x).map((o) => structuredClone(o));
    const r = bind(host, x);
    expect([r.entities, r.skipped]).toEqual([4, 0]);
    expect(files(host, 'X')).toEqual([['IMAGE', '.\\refs\\img\\Logo.png'], ['PDFUNDERLAY', '.\\Plan.pdf'], ['DWFUNDERLAY', 'D:\\out\\a.dwf'], ['DGNUNDERLAY', '.\\refs\\b.dgn']]);
    expect(names(host, 'ACAD_IMAGE_DICT')).toEqual(['Logo']);
    expect(names(host, 'ACAD_PDFDEFINITIONS')).toEqual(['Plan - 3']);
    expect(names(host, 'ACAD_DWFDEFINITIONS')).toEqual(['DWF 원본']);
    expect(names(host, 'ACAD_DGNDEFINITIONS')).toEqual(['DGN 원본']);
    const img = space(host, 'X').entities[0] as Extract<Entity, { type: 'IMAGE' | 'WIPEOUT' }>;
    expect(host.objects.get(img.imageDefReactor!)).toMatchObject({ type: 'IMAGEDEF_REACTOR', owner: img.handle });
    expect(host.objects.get(img.imageDef!)!.reactors).toContain(img.imageDefReactor);
    expect((host.objects.get((space(host, 'X').entities[1] as { definition: string }).definition) as UnderlayDefObject).name).toBe('3');
    // 참조 도면은 그대로
    expect(defs(x)).toEqual(before);
  });

  it('결합한 뒤에도 같은 자리에 같은 그림이 놓이고, 저장했다 열어도 남는다', () => {
    const x = createNewDocument('metric');
    image(x, 'img\\Logo.png', 7);
    pdf(x, 'Plan.pdf');
    const host = createNewDocument('metric');
    xref(host, 'X', '.\\refs\\x.dwg');
    const opts = { text: te, images: new Set(['logo.png']), pdfPages: new Map([['pdf:plan.pdf#1', [40, 30] as const]]) };
    const drawn = (d: CadDocument) => (buildSpace(d, MODEL_SPACE, opts).list.images ?? []).map((i) => [i.key, i.ox, i.oy, [...i.verts].map((v) => Math.round(v * 1e3) / 1e3)]);
    const want = drawn(x);
    expect(want.map(([k]) => k)).toEqual(['logo.png', 'pdf:plan.pdf#1']);
    expect(drawn(host)).toEqual([]);
    bind(host, x);
    expect(drawn(host)).toEqual(want);
    const back = readCadFile(writeDxf(host, { version: 'AC1032' }).data, 'x.dxf');
    expect(files(back, 'X').map(([, f]) => f)).toEqual(['.\\refs\\img\\Logo.png', '.\\refs\\Plan.pdf']);
    expect(drawn(back)).toEqual(want);
  });

  it('같은 파일이면 정의 하나를 함께 쓰고, 이름만 같고 폴더가 다르면 따로 둔다', () => {
    const x = createNewDocument('metric');
    image(x, 'Logo.png');
    image(x, 'Logo.png', 50);
    // 이 도면이 이미 쓰는 같은 파일(적은 꼴만 다름)
    const host = createNewDocument('metric');
    image(host, './REFS/logo.png');
    const own = defs(host)[0]!;
    const held = own.reactors!.length;
    xref(host, 'X', '.\\refs\\x.dwg');
    bind(host, x);
    expect(defs(host)).toHaveLength(1);
    expect(files(host, 'X').map(([, f]) => f)).toEqual(['./REFS/logo.png', './REFS/logo.png']);
    expect(host.objects.get(own.handle)!.reactors).toHaveLength(held + 2);
    // 고치기 전 정의는 그대로(명령 취소가 되돌릴 것)
    expect(own.reactors).toHaveLength(held);

    const other = createNewDocument('metric');
    image(other, 'Logo.png');
    xref(other, 'X', '.\\refs\\x.dwg');
    bind(other, x);
    expect(defs(other).map((d) => (d as ImageDefObject).fileName).sort()).toEqual(['.\\refs\\Logo.png', 'Logo.png']);
    expect(names(other, 'ACAD_IMAGE_DICT')).toEqual(['Logo', 'Logo (2)']);
  });

  it('되돌리면 정의 · 사전 · 반응자가 남지 않는다', () => {
    const x = createNewDocument('metric');
    image(x, 'Logo.png');
    pdf(x, 'Plan.pdf');
    const host = createNewDocument('metric');
    xref(host, 'X', '.\\refs\\x.dwg');
    const snap = () => JSON.stringify([...host.objects].map(([k, o]) => [k, o.type === 'DICTIONARY' ? [...(o as DictionaryObject).entries] : o.reactors ?? null]).sort());
    const was = snap();
    const r = bind(host, x);
    expect(snap()).not.toBe(was);
    applyOps(host, inverseTransaction({ label: 'B', ops: r.ops }).ops);
    expect(snap()).toBe(was);
  });

  it('참조 안의 참조와 블록 안의 이미지도, 부른 차례대로 푼 경로로', () => {
    const inner = createNewDocument('metric');
    image(inner, '..\\pics\\a.png');
    const x = createNewDocument('metric');
    const rec = H();
    x.blocks.set('B', { name: 'B', handle: H(), endHandle: H(), recordHandle: rec, basePoint: at(0, 0), flags: 0, entities: [] });
    x.blockRecords.set('B', { name: 'B', handle: rec, flags: 0, insertUnits: 0, explodable: true, scalable: true });
    image(x, 'b.png', 0, 'B');
    place(x, 'B');
    xref(x, 'IN', 'sub\\in.dwg');
    const host = createNewDocument('metric');
    xref(host, 'X', '.\\refs\\x.dwg');
    const r = bind(host, x, (name) => (name === 'IN' ? inner : null));
    expect([r.skipped, r.nested]).toEqual([0, 0]);
    expect(files(host, 'IN')).toEqual([['IMAGE', '.\\refs\\pics\\a.png']]);
    expect(files(host, 'X$0$B')).toEqual([['IMAGE', '.\\refs\\b.png']]);
  });

  it('XBIND로 들인 블록 안의 이미지도 남는다', () => {
    const x = createNewDocument('metric');
    const rec = H();
    x.blocks.set('B', { name: 'B', handle: H(), endHandle: H(), recordHandle: rec, basePoint: at(0, 0), flags: 0, entities: [] });
    x.blockRecords.set('B', { name: 'B', handle: rec, flags: 0, insertUnits: 0, explodable: true, scalable: true });
    image(x, 'b.png', 0, 'B');
    const host = createNewDocument('metric');
    xref(host, 'X', '.\\refs\\x.dwg');
    applyOps(host, xbindOps(host, 'X', [{ kind: 'block', name: 'B' }], x, H).ops);
    expect(files(host, 'X$0$B')).toEqual([['IMAGE', '.\\refs\\b.png']]);
  });

  it('정의가 없는 이미지는 여전히 옮기지 못한 것으로 센다', () => {
    const x = createNewDocument('metric');
    image(x, 'Logo.png');
    x.objects.delete(defs(x)[0]!.handle);
    const host = createNewDocument('metric');
    xref(host, 'X', '.\\refs\\x.dwg');
    expect(bind(host, x)).toMatchObject({ entities: 0, skipped: 1 });
  });
});

describe('결합으로 전송', () => {
  const item = (p: Partial<TransmitItem> & Pick<TransmitItem, 'id' | 'kind' | 'name'>): TransmitItem => ({ key: p.name.toLowerCase(), path: '', owner: 'root', found: true, include: true, depth: 1, ...p });
  const items = () => [
    item({ id: 'root', kind: 'drawing', name: 'a.dwg', owner: null, depth: 0 }),
    item({ id: 'x1', kind: 'xref', name: 'b.dwg', path: '.\\refs\\b.dwg', include: false }),
    item({ id: 'x2', kind: 'xref', name: 'c.dwg', path: 'sub\\c.dwg', owner: 'x1', depth: 2 }),
    item({ id: 'i1', kind: 'image', name: 'logo.png', path: 'img\\logo.png', owner: 'x1', depth: 2 }),
    item({ id: 'i2', kind: 'image', name: 'deep.png', path: '..\\deep.png', owner: 'x2', depth: 3 }),
    item({ id: 'p1', kind: 'pdf', name: 'far.pdf', path: '..\\..\\far.pdf', owner: 'x1', depth: 2 }),
    item({ id: 'i3', kind: 'image', name: 'gone.png', path: 'gone.png', owner: 'x1', depth: 2, found: false }),
  ];
  it('결합한 참조 안의 그림은 주 도면이 찾는 자리에 넣고, 참조 파일만 뺀다', () => {
    const plan = planPackage(items(), { ...DEFAULT_SETTINGS, bind: true });
    expect(plan.files.map((f) => f.zipPath)).toEqual(['a.dwg', 'refs/img/logo.png', 'refs/deep.png', 'far.pdf']);
    expect(plan.bound.map((i) => i.id)).toEqual(['x1', 'x2']);
    expect(plan.missing.map((i) => i.id)).toEqual(['i3']);
    // 패키지 밖으로 나가는 것만 경로를 바꾼다
    expect([...plan.rewrites]).toEqual([['root', new Map([['p1', 'far.pdf']])]]);
  });
  it('단일 폴더면 모두 파일 이름만으로', () => {
    const plan = planPackage(items(), { ...DEFAULT_SETTINGS, bind: true, folder: 'flat' });
    expect(plan.files.map((f) => f.zipPath)).toEqual(['a.dwg', 'logo.png', 'deep.png', 'far.pdf']);
    expect([...plan.rewrites.get('root')!]).toEqual([['i1', 'logo.png'], ['i2', 'deep.png'], ['p1', 'far.pdf'], ['i3', 'gone.png']]);
  });
});

it('같은 배경이 도면에도 걸리고 다른 참조 안에도 있으면, 차례로 결합해도 이 도면에서 바꿔 둔 도면층 상태가 둘 다에 남는다(795차)', () => {
  const layer = (d: CadDocument, name: string, aci: number, off = false): void => void d.layers.set(tableKey(name), { ...d.layers.get('0')!, name, handle: H(), color: { aci }, off });
  const back = createNewDocument('metric');
  layer(back, '벽', 2);
  applyOps(back, [{ kind: 'add', block: MODEL_SPACE, entity: { ...entityDefaults(), type: 'POINT', layer: '벽', handle: H(), owner: space(back).recordHandle, position: at(0, 0) } as Entity }]);
  const mid = createNewDocument('metric');
  xref(mid, '배경', '배경.dwg');
  const host = createNewDocument('metric');
  xref(host, '배경', '배경.dwg');
  xref(host, '중간', '중간.dwg');
  layer(host, '배경|벽', 6, true);
  const layers = new Map(host.layers);
  for (const [key, file] of [['배경', back], ['중간', mid]] as const) applyOps(host, bindXrefOps(host, key, file, H, { nested: () => back, layers })!.ops);
  const bound = [...host.layers.values()].filter((l) => l.name.endsWith('벽'));
  expect(bound.map((l) => [l.color.aci, l.off])).toEqual([[6, true], [6, true]]);
});
