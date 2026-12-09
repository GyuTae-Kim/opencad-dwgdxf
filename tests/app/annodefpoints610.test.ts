/**
 * 610차: 주석 축척 편집이 치수 그림을 다시 지을 때(`edit/annoscale/edit.ts` `regenerateDimension`)의 정의점 도면층 — ROADMAP 「다음 후보(609차 …)」.
 * - 생성기(`generateDimensionGeometry`)의 정의점 POINT는 정의점 도면층(`Defpoints` — 도면에 있으면 그 이름)에 놓이고, 결과의 `defpointsLayer`는
 *   「도면에 없으면 만들어야 한다」는 이름이다. 치수 명령(app/dimcmds.ts `dimensionBlockOps`)과 분해(609차)는 그 도면층을 만든다.
 *   주석 축척 편집은 생성 결과의 화살촉 블록만 작업으로 만들었다.
 * - 세는 길: 명령 흐름 틀(tests/cmds2/harness.ts — 진짜 문서·편집 세션·등록한 주석 축척 명령, 입력은 흉내)로 -OBJECTSCALE·AIOBJECTSCALEADD를 돌린다.
 *   차림: Defpoints 없는 새 도면(축척 리스트 있음)에 주석 선형 치수(1:10) 하나 — 그림 블록(*D)의 정의점 POINT를 빼 둔 꼴
 *   (정의점 없이 저장하는 다른 프로그램의 도면 — 시작할 때 도면 표에 없는 이름을 가리키는 객체 0).
 * - 견줌: 같은 도면에서 치수 명령이 만드는 도면층 꼴(색 7·Continuous·플롯 안 함) · Defpoints가 이미 있는 도면 ·
 *   도면에 없는 기본 화살촉(`_DOT`)은 블록 작업으로 이미 만듦 · 저장(DXF·DWG) 뒤 다시 읽기 · 되돌리기.
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, DimensionEntity, Layer, Vec3 } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { envFor } from '../../src/app/annoscale-core';
import { ScaleIndex, annoState, makeAnnotative } from '../../src/edit/annoscale';
import { regenerateDimension } from '../../src/edit/annoscale/edit';
import { createLinearDimension } from '../../src/edit/dim';
import type { EditOp } from '../../src/edit/session';
import { writeDxf } from '../../src/io/dxf/writer';
import { writeDwg } from '../../src/io/dwg/writer/index';
import { readCadFile } from '../../src/io/index';
import { type Harness, makeHarness } from '../cmds2/harness';

const V = (x: number, y: number): Vec3 => ({ x, y, z: 0 });
const DP = 'DEFPOINTS';

/** 문서의 모든 블록(모형·배치 공간·블록 정의)에서 도면층 표에 없는 도면층 이름(키) */
function missing(doc: CadDocument): string[] {
  const out = new Set<string>();
  for (const b of doc.blocks.values()) for (const e of b.entities) if (!doc.layers.has(tableKey(e.layer))) out.add(tableKey(e.layer));
  return [...out].sort();
}

/** 블록 표에 없는 블록을 가리키는 블록 참조·치수(키) */
function missingBlocks(doc: CadDocument): string[] {
  const out = new Set<string>();
  for (const b of doc.blocks.values())
    for (const e of b.entities) {
      const name = e.type === 'INSERT' || e.type === 'DIMENSION' ? e.block : '';
      if (name && !doc.blocks.has(tableKey(name))) out.add(tableKey(name));
    }
  return [...out].sort();
}

/** 그림 블록(*D) 안 정의점 POINT 가운데 Defpoints에 놓인 것의 수 */
function defpoints(doc: CadDocument): number {
  let n = 0;
  for (const b of doc.blocks.values()) if (/^\*D\d+$/i.test(b.name)) for (const e of b.entities) if (e.type === 'POINT' && tableKey(e.layer) === DP) n++;
  return n;
}

/** 도면층의 견줄 칸(이름·색·선 종류·선 굵기·플롯) */
const form = (l: Layer | undefined) => l && { name: l.name, aci: l.color.aci, linetype: tableKey(l.linetype), lineweight: l.lineweight, plot: l.plot };
/** 치수 명령이 만드는 정의점 도면층 꼴(app/dimcmds.ts — 색 7·Continuous·기본 굵기·플롯 안 함) */
const DIM_FORM = { name: 'Defpoints', aci: 7, linetype: 'CONTINUOUS', lineweight: -3, plot: false };

/** Defpoints 없는(defpoints면 「DEFPOINTS」 색 3이 있는) 새 도면에 주석 선형 치수(1:10) 하나 — 그림 블록의 정의점 POINT는 뺌 */
function setup(o: { defpoints?: boolean; arrow?: boolean } = {}): { h: Harness; d: DimensionEntity } {
  const h = makeHarness((doc) => {
    // 축척 리스트를 둘 이름 있는 객체 사전이 있는 새 도면
    Object.assign(doc, createNewDocument('metric'));
    doc.header.set('$CLAYER', '0');
    doc.layers.delete(DP);
    if (o.defpoints) doc.layers.set(DP, { name: 'DEFPOINTS', handle: 'FFF610', flags: 0, color: { aci: 3 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: false, transparency: 255 } as Layer);
    doc.dimStyles.set('DOT610', { name: 'Dot610', handle: 'D610', flags: 0, vars: { DIMASZ: 2.5, DIMSCALE: 1, DIMBLK: '' } });
  });
  registerAnnoScaleCommands(h.app);
  const ops: EditOp[] = [];
  const d0 = regenerateDimension(envFor(h.st), createLinearDimension(h.doc, V(0, 0), V(100, 0), V(50, 20), o.arrow ? { style: 'Dot610' } : {}), null, ops);
  h.st.session.commit({ label: 'DIM', ops });
  const d = h.add(d0) as DimensionEntity;
  const r = makeAnnotative(envFor(h.st), d, '1:10');
  h.st.session.commit({ label: 'ANNO', ops: [...r.ops, { kind: 'modify', block: MODEL_SPACE, before: d, after: r.entity }] });
  // 정의점 없이 저장하는 다른 프로그램의 도면 꼴: 그림 블록(*D)의 정의점 POINT를 뺀다
  for (const b of h.doc.blocks.values()) {
    if (!/^\*D\d+$/i.test(b.name)) continue;
    const keep = b.entities.filter((e) => e.type !== 'POINT');
    for (const e of b.entities) if (e.type === 'POINT') h.doc.entityIndex.delete(e.handle);
    b.entities.length = 0;
    b.entities.push(...keep);
  }
  // 차림의 다시 짓기(610차부터 정의점 도면층도 만듦)가 만든 Defpoints도 뺀다 — 정의점 도면층 없는 도면 꼴(고치기 전 코드에선 없는 것을 지움)
  if (!o.defpoints) h.doc.layers.delete(DP);
  // 스타일의 화살촉을 도면에 없는 기본 화살촉으로(치수는 아직 옛 그림)
  if (o.arrow) h.doc.dimStyles.get('DOT610')!.vars.DIMBLK = '_DOT';
  const out = h.doc.entityIndex.get(d.handle) as DimensionEntity;
  expect(annoState(h.doc, out, new ScaleIndex(h.doc))?.scales).toEqual(['1:10']);
  expect(missing(h.doc)).toEqual([]);
  expect(missingBlocks(h.doc)).toEqual([]);
  expect(defpoints(h.doc)).toBe(0);
  expect(h.doc.layers.has(DP)).toBe(!!o.defpoints);
  return { h, d: out };
}

/** -OBJECTSCALE로 1:20을 더함 — 축척 둘이 됐는지 */
async function addScale(h: Harness, d: DimensionEntity): Promise<void> {
  await h.run('-OBJECTSCALE', [{ sel: [d.handle] }, 'A', '1:20', '']);
  expect(h.printed).toContain('1개의 객체를 업데이트했습니다.');
  expect(annoState(h.doc, h.doc.entityIndex.get(d.handle)!, new ScaleIndex(h.doc))?.scales).toEqual(['1:10', '1:20']);
}

/** 저장(DXF·DWG — AC1032) 뒤 다시 읽은 문서 */
function reread(doc: CadDocument, fmt: 'dxf' | 'dwg'): CadDocument {
  const data = fmt === 'dxf' ? writeDxf(doc, { version: 'AC1032' }).data : writeDwg(doc, { version: 'AC1032' }).data;
  return readCadFile(data, `x.${fmt}`);
}

describe('610차: 주석 축척 편집이 다시 지은 치수 그림의 정의점 도면층(Defpoints)', () => {
  it('Defpoints 없는 도면 — -OBJECTSCALE 축척 추가: 새 그림의 정의점이 치수 명령과 같은 꼴로 생긴 Defpoints에·없는 도면층 0', async () => {
    const { h, d } = setup();
    await addScale(h, d);
    expect(defpoints(h.doc)).toBeGreaterThan(0);
    expect(missing(h.doc)).toEqual([]);
    expect(form(h.doc.layers.get(DP))).toEqual(DIM_FORM);
  });

  for (const fmt of ['dxf', 'dwg'] as const)
    it(`${fmt.toUpperCase()} 저장 → 다시 읽기: 없는 도면층 0·Defpoints(플롯 안 함) 그대로`, async () => {
      const { h, d } = setup();
      await addScale(h, d);
      const back = reread(h.doc, fmt);
      expect(missing(back)).toEqual([]);
      expect(form(back.layers.get(DP))).toEqual(DIM_FORM);
    });

  it('되돌리기: 축척 추가를 되돌리면 축척 하나로 돌아오고 만든 도면층도 없음', async () => {
    const { h, d } = setup();
    await addScale(h, d);
    h.st.session.undo();
    expect(annoState(h.doc, h.doc.entityIndex.get(d.handle)!, new ScaleIndex(h.doc))?.scales).toEqual(['1:10']);
    expect(h.doc.layers.has(DP)).toBe(false);
    expect(missing(h.doc)).toEqual([]);
  });

  it('AIOBJECTSCALEADD(지금 축척 1:20 추가 — 같은 길): Defpoints가 치수 명령 꼴로·없는 도면층 0', async () => {
    const { h, d } = setup();
    await h.run('CANNOSCALE', ['1:20']);
    await h.run('AIOBJECTSCALEADD', [{ sel: [d.handle] }]);
    expect(annoState(h.doc, h.doc.entityIndex.get(d.handle)!, new ScaleIndex(h.doc))?.scales).toEqual(['1:10', '1:20']);
    expect(defpoints(h.doc)).toBeGreaterThan(0);
    expect(missing(h.doc)).toEqual([]);
    expect(form(h.doc.layers.get(DP))).toEqual(DIM_FORM);
  });

  it('대조 — Defpoints가 이미 있는 도면(이름 「DEFPOINTS」 색 3): 도면층 표 그대로·정의점은 그 도면층', async () => {
    const { h, d } = setup({ defpoints: true });
    const before = [...h.doc.layers.keys()].sort();
    await addScale(h, d);
    expect(defpoints(h.doc)).toBeGreaterThan(0);
    expect([...h.doc.layers.keys()].sort()).toEqual(before);
    expect(h.doc.layers.get(DP)!.color.aci).toBe(3);
    expect(missing(h.doc)).toEqual([]);
  });

  it('대조 — 도면에 없는 기본 화살촉(_DOT): 블록 작업으로 블록을 만들어 없는 블록을 가리키는 객체 0', async () => {
    const { h, d } = setup({ arrow: true });
    expect(h.doc.blocks.has('_DOT')).toBe(false);
    await addScale(h, d);
    expect(h.doc.blocks.has('_DOT')).toBe(true);
    expect(missingBlocks(h.doc)).toEqual([]);
  });
});
