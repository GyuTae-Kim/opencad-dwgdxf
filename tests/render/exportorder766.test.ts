/**
 * 766차: 배치를 모형으로 내보낸 도면(EXPORTLAYOUT)의 앞뒤가 배치 화면과 같은지. 전에는 모형과 배치의 그리기 순서 표를 보지 않고 목록 차례로 옮겼고,
 * 모형의 옛 표가 남아 새로 놓은 것의 차례까지 흩뜨렸으며, 뷰포트가 종이의 객체를 덮었다(배치 화면은 종이의 객체가 뷰포트 위다)
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, DictionaryObject, Entity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { drawOrder, sortentsTable } from '../../src/edit/draworder';
import { exportLayoutDocument } from '../../src/edit/exportlayout';
import { writeDwg } from '../../src/io/dwg/writer/index';
import { readCadFile } from '../../src/io/index';
import { line } from '../edit/make';

let n = 0xa000;
const H = () => (n++).toString(16).toUpperCase();

/** 길이가 lengths인 선들을 넣고, 뒤에서 앞으로 order 차례로 그리게 하는 표를 단다 */
function put(doc: CadDocument, space: string, lengths: number[], order?: number[]): void {
  const b = doc.blocks.get(space)!;
  const made = lengths.map((l): Entity => ({ ...line(0, 0, l, 0), handle: H(), owner: b.recordHandle, ...(space === PAPER_SPACE ? { paperSpace: true } : {}) }));
  for (const e of made) {
    b.entities.push(e);
    doc.entityIndex.set(e.handle, e);
  }
  if (!order) return;
  const [xd, so] = [H(), H()];
  const keys = made.map((e) => e.handle);
  doc.objects.set(xd, { type: 'DICTIONARY', handle: xd, owner: b.recordHandle, entries: new Map([['ACAD_SORTENTS', so], ['OTHER', 'FFFF']]), hardOwner: false, cloning: 1 } as DictionaryObject);
  doc.objects.set(so, { type: 'SORTENTSTABLE', handle: so, owner: xd, blockRecord: b.recordHandle, entries: order.map((l, i) => ({ entity: keys[lengths.indexOf(l)]!, sort: keys[i]! })) } as never);
  const rec = doc.blockRecords.get(space)!;
  doc.blockRecords.set(space, { ...rec, xdict: xd });
}
const view = (frozen: string[] = []) => ({ vp: { layer: '0', center: { x: 100, y: 100, z: 0 }, width: 50, height: 40 } as ViewportEntity, k: 1, twist: 0, refX: 0, refY: 0, frozen: new Set(frozen) });
/** 그리는 차례로 [선의 길이 | 블록 이름] */
const drawn = (doc: CadDocument, space: string) => drawOrder(doc, tableKey(space)).map((e) => (e.type === 'LINE' ? Math.round(e.end.x) : e.type === 'INSERT' ? e.block : e.type));

describe('배치를 모형으로 내보낼 때의 앞뒤', () => {
  it.each([
    ['표가 둘 다 있을 때', [3, 1, 2], [30, 10, 20]],
    ['모형에만 있을 때', [3, 1, 2], undefined],
    ['배치에만 있을 때', undefined, [30, 10, 20]],
    ['표가 없을 때', undefined, undefined],
  ])('%s', (_name, model, paper) => {
    const doc = createNewDocument('metric');
    put(doc, MODEL_SPACE, [1, 2, 3], model);
    put(doc, PAPER_SPACE, [10, 20, 30], paper);
    const was = drawn(doc, MODEL_SPACE);
    expect(was).toEqual(model ?? [1, 2, 3]);
    const out = exportLayoutDocument(doc, PAPER_SPACE, [view(), view(['X'])]);
    // 뷰포트가 아래, 종이의 객체가 그 위에 제 차례로
    const want = ['_LAYOUT_MODEL', '_LAYOUT_MODEL_2', ...(paper ?? [10, 20, 30])];
    expect(drawn(out, MODEL_SPACE)).toEqual(want);
    // 뷰포트가 부르는 블록(원래 객체를 담은 것과 사본을 담은 것) 안은 모형의 차례
    expect(drawn(out, '_LAYOUT_MODEL')).toEqual(was);
    expect(drawn(out, '_LAYOUT_MODEL_2')).toEqual(was);
    // 옛 표는 남지 않고, 같은 확장 사전의 다른 항목은 남는다
    expect([sortentsTable(out, MODEL_SPACE), sortentsTable(out, PAPER_SPACE)]).toEqual([null, null]);
    expect([...out.objects.values()].filter((o) => o.type === 'SORTENTSTABLE')).toEqual([]);
    if (model) expect([...(out.objects.get(out.blockRecords.get(MODEL_SPACE)!.xdict!) as DictionaryObject).entries.keys()]).toEqual(['OTHER']);
    // 저장했다 열어도 같고, 원본은 그대로다
    expect(drawn(readCadFile(writeDwg(out, { version: 'AC1032' }).data, 'x.dwg'), MODEL_SPACE)).toEqual(want);
    expect(drawn(doc, MODEL_SPACE)).toEqual(was);
    expect(!!sortentsTable(doc, MODEL_SPACE)).toBe(!!model);
  });
});
