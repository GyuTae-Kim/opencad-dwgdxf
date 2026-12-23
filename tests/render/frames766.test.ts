/**
 * 766차: 화면에 그린 선과 고르기 · 스냅이 보는 선이 같은지. 이미지 · 가리기 · PDF/DWF/DGN 밑그림 · 자른 참조(XCLIP) · 자른 뷰포트를 테두리 변수와
 * 자르기(없음 · 켬 · 반전), 파일을 이었는지, 블록 · 다중 삽입 안인지까지 모두 엮어 장면과 견준다.
 * 설정으로 숨긴 테두리는 스냅에 걸리지 않지만 눌러 고를 수 있고 고르면 보인다(AutoCAD FRAMESELECTION의 처음 값)
 */
import { describe, expect, it } from 'vitest';
import { Picker, expandDisplayList } from '../../src/app/pick';
import { findSnaps } from '../../src/app/snap';
import type { CadDocument, Entity, InsertEntity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE, entityDefaults } from '../../src/core/model';
import { frameSettingOps } from '../../src/edit/framevars';
import { applyOps } from '../../src/edit/session';
import { setXclipOps } from '../../src/edit/xclip';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { P, add, circle, defineBlock, insert, line, newDoc } from '../hatch/helpers';

const te = new TextEngine(null);
const images = new Set(['photo.png']);
const pdfPages = new Map([['pdf:sheet.pdf#1', [40, 30] as const]]);
const QUAD = [[4, 4], [30, 4], [30, 24], [4, 24]] as const;

function docWithRoot(): CadDocument {
  const doc = newDoc();
  doc.objects.set('C', { type: 'DICTIONARY', handle: 'C', entries: new Map(), hardOwner: false, cloning: 1 } as never);
  doc.rootDictionary = 'C';
  doc.objects.set('I1', { type: 'IMAGEDEF', handle: 'I1', fileName: 'D:\\pics\\Photo.png' } as never);
  doc.objects.set('D1', { type: 'PDFDEFINITION', handle: 'D1', fileName: 'Sheet.pdf', name: '1' } as never);
  return doc;
}
type Cut = 'off' | 'on' | 'inverted';
/** 왼쪽 아래 (0, 0)에서 40 × 30인 이미지. 자르면 QUAD */
const image = (type: 'IMAGE' | 'WIPEOUT', cut: Cut): Entity =>
  ({
    ...entityDefaults(), type, handle: 'E1', imageDef: 'I1', insert: P(0, 0), uVector: P(1, 0), vVector: P(0, 1), imageSize: { x: 40, y: 30 }, displayFlags: 7, clipping: cut !== 'off', ...(cut === 'inverted' ? { clipInverted: true } : {}),
    brightness: 50, contrast: 50, fade: 0, clipBoundaryType: 2, clipBoundary: cut === 'off' ? [] : QUAD.map(([x, y]) => ({ x: x - 0.5, y: 30 - y - 0.5 })),
  }) as unknown as Entity;
const underlay = (type: string, cut: Cut): Entity =>
  ({ ...entityDefaults(), type, handle: 'E1', definition: 'D1', insert: P(0, 0), scale: P(1, 1, 1), rotation: 0, flags: 2 | (cut === 'off' ? 0 : 1) | (cut === 'inverted' ? 16 : 0), contrast: 100, fade: 0, clipBoundary: cut === 'off' ? [] : QUAD.map(([x, y]) => ({ x, y })) }) as unknown as Entity;

interface Case {
  name: string;
  make: (doc: CadDocument) => Entity;
  vars?: (doc: CadDocument) => void;
  /** 테두리 위의 한 점 */
  edge: readonly [number, number];
  /** 테두리가 숨었는지 */
  hidden: boolean;
  /** 이미지 파일과 PDF를 이었는지 */
  linked: boolean;
}
const cases: Case[] = [];
for (const frame of [undefined, 0, 1, 2])
  for (const cut of ['off', 'on', 'inverted'] as Cut[]) {
    const edge = cut === 'off' ? ([0, 17] as const) : ([4, 17] as const);
    const frameVar = (kind: 'image' | 'wipeout') => (doc: CadDocument) => void (frame !== undefined && applyOps(doc, frameSettingOps(doc, kind, frame, () => 'FV')!));
    for (const linked of [true, false]) {
      cases.push({ name: `이미지 IMAGEFRAME ${frame} 자르기 ${cut} ${linked ? '이음' : '파일 없음'}`, make: () => image('IMAGE', cut), vars: frameVar('image'), edge, hidden: linked && frame === 0, linked });
      cases.push({ name: `PDF PDFFRAME ${frame} 자르기 ${cut} ${linked ? '이음' : '파일 없음'}`, make: () => underlay('PDFUNDERLAY', cut), vars: (d) => void (frame !== undefined && d.header.set('$PDFFRAME', frame)), edge, hidden: linked && frame === 0, linked });
    }
    if (cut !== 'inverted') {
      cases.push({ name: `가리기 WIPEOUTFRAME ${frame} 자르기 ${cut}`, make: () => image('WIPEOUT', cut), vars: frameVar('wipeout'), edge, hidden: frame === 0, linked: true });
      for (const type of ['DWFUNDERLAY', 'DGNUNDERLAY']) cases.push({ name: `${type} 테두리 ${frame} 자르기 ${cut}`, make: () => underlay(type, cut), vars: (d) => void (frame !== undefined && d.header.set(type === 'DWFUNDERLAY' ? '$DWFFRAME' : '$DGNFRAME', frame)), edge, hidden: false, linked: true });
    }
    if (cut !== 'off')
      cases.push({
        name: `자른 참조 XCLIPFRAME ${frame} ${cut}`,
        make: (doc) => {
          defineBlock(doc, 'X', [line(0, 0, 40, 30), line(0, 5, 40, 5), circle(20, 14, 11)]);
          let e = { ...insert('X', 0, 0), handle: 'E1' } as InsertEntity;
          let n = 0;
          for (const op of setXclipOps(doc, e, MODEL_SPACE, QUAD.map(([x, y]) => ({ x, y })), () => `XC${n++}`)) {
            if (op.kind === 'modify') e = op.after as InsertEntity;
            else if (op.kind === 'object') doc.objects.set(op.key, (cut === 'inverted' && op.after!.type === 'SPATIAL_FILTER' ? { ...op.after!, inverted: true } : op.after!) as never);
          }
          return e;
        },
        vars: (d) => void (frame !== undefined && d.header.set('$XCLIPFRAME', frame)),
        edge,
        hidden: frame === 0,
        linked: true,
      });
  }

/** 겉: 그대로 · 참조 안 · 다중 삽입 안(칸 (2, 1)을 본다) */
const holders: [string, (doc: CadDocument, e: Entity) => Entity, number, number][] = [
  ['그대로', (_, e) => e, 0, 0],
  ['참조 안', (doc, e) => (defineBlock(doc, 'H', [e]), { ...insert('H', 100, 50), handle: 'E2' }), 100, 50],
  ['다중 삽입 안', (doc, e) => (defineBlock(doc, 'H', [e]), { ...insert('H', 100, 50), handle: 'E2', columnCount: 3, rowCount: 2, columnSpacing: 70, rowSpacing: 60 } as Entity), 240, 110],
];
const lay = (c: Case, hold: (typeof holders)[number]) => {
  const doc = docWithRoot();
  c.vars?.(doc);
  const [top] = add(doc, hold[1](doc, c.make(doc)));
  const links = c.linked ? ([pdfPages, images] as const) : ([new Map(), new Set<string>()] as const);
  const { list } = buildSpace(doc, MODEL_SPACE, { text: te, pdfPages: links[0], images: links[1] });
  return { doc, top: top!, list, pk: new Picker(doc, list.entities, te, MODEL_SPACE, links[0], links[1]) };
};
/** 두 선분 묶음이 같은지(순서 무관) */
const same = (a: readonly number[], b: readonly number[]): boolean => {
  const rows = (s: readonly number[]) => Array.from({ length: s.length / 4 }, (_, i) => s.slice(i * 4, i * 4 + 4));
  const left = rows(b);
  for (const r of rows(a)) {
    const i = left.findIndex((q) => q.every((v, k) => Math.abs(v - r[k]!) < 0.001));
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return !left.length;
};

describe('그려진 선과 고르기 · 스냅의 선', () => {
  it.each(holders.map((h) => [h[0], h] as const))('%s', (_, hold) => {
    const wrong: string[] = [];
    for (const c of cases) {
      const { doc, top, list, pk } = lay(c, hold);
      const box = list.entities.find((b) => b.handle === top.handle);
      if (!box) {
        // 그린 것이 없으면(자르지 않은 DWF · DGN 밑그림) 고르기에도 없다
        if (pk.segmentsNear(20, 15, 1e4).length) wrong.push(`${c.name}: 그리지 않은 선`);
        continue;
      }
      if (!same(pk.segmentsNear(20, 15, 1e4), expandDisplayList(list, box).segs)) wrong.push(`${c.name}: 선이 다름`);
      const [x, y] = [hold[2] + c.edge[0], hold[3] + c.edge[1]];
      const nea = findSnaps(doc, pk, { x: x + 0.1, y }, 0.3, new Set(['nea', 'int', 'end'])).length > 0;
      if (nea === c.hidden) wrong.push(`${c.name}: 테두리 스냅 ${nea}`);
      if (pk.pick(x + 0.1, y, 0.3) !== top.handle) wrong.push(`${c.name}: 테두리를 눌러 고르지 못함`);
      const g = pk.geometry(top.handle);
      const [ex, ey] = [x, y];
      const lit = Array.from({ length: g.segs.length / 4 }, (__, i) => g.segs.slice(i * 4, i * 4 + 4)).some(([a, b, p, q]) => Math.abs(a! - ex) < 0.01 && Math.abs(p! - ex) < 0.01 && Math.min(b!, q!) <= ey && Math.max(b!, q!) >= ey);
      if (!lit) wrong.push(`${c.name}: 골라도 테두리가 보이지 않음`);
    }
    expect(wrong).toEqual([]);
  });

  it('걸침 상자와 울타리도 숨긴 테두리를 고르고, 이은 이미지의 대각선은 고르지 않는다', () => {
    const c = cases.find((x) => x.name === '이미지 IMAGEFRAME 0 자르기 off 이음')!;
    const { pk } = lay(c, holders[0]!);
    expect(pk.select([-1, 10, 1, 12], true)).toEqual(['E1']);
    expect(pk.selectFence([{ x: -3, y: 9 }, { x: 3, y: 9 }])).toEqual(['E1']);
    // 가운데는 두 대각선이 만나던 자리
    expect(pk.pick(20, 15, 1)).toBeNull();
    expect(pk.select([19, 14, 21, 16], true)).toEqual([]);
  });

  it('자른 뷰포트: 틀을 그리지 않으면 모서리에도 걸리지 않는다', () => {
    for (const cut of [false, true]) {
      const doc = docWithRoot();
      const vp = { ...entityDefaults(), type: 'VIEWPORT', handle: 'V1', center: P(50, 50), width: 60, height: 40, viewCenter: { x: 0, y: 0 }, viewHeight: 40, viewTarget: P(0, 0), viewDirection: P(0, 0, 1), twistAngle: 0, id: 2, status: 2, flags: 0, frozenLayers: [], ...(cut ? { clipBoundary: 'K1' } : {}) } as unknown as ViewportEntity;
      const rim = { ...circle(50, 50, 18), handle: 'K1' };
      doc.blocks.set(PAPER_SPACE, { name: '*Paper_Space', handle: 'B8', recordHandle: 'B9', basePoint: P(0, 0), flags: 0, entities: [vp, rim] });
      for (const e of [vp, rim]) doc.entityIndex.set(e.handle, e);
      const { list } = buildSpace(doc, PAPER_SPACE, { text: te });
      const pk = new Picker(doc, list.entities, te, PAPER_SPACE);
      expect(same(pk.segmentsNear(50, 50, 1e4), list.entities.flatMap((b) => expandDisplayList(list, b).segs))).toBe(true);
      expect(findSnaps(doc, pk, { x: 20.1, y: 30.1 }, 1, new Set(['end'])).length).toBe(cut ? 0 : 1);
      expect(findSnaps(doc, pk, { x: 68, y: 50.1 }, 1, new Set(['qua'])).length).toBe(1);
    }
  });
});
