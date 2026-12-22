/**
 * 754차: 비틀린 배치 뷰포트를 돌리고·키우고·그립으로 늘이고·내보내고·저장해도 모형의 점이 화면과 같은 자리에 오는지(표는 docs/CHANGELOG.md 754차 절).
 * 화면에 그리는 셈(app/scene.ts viewportXf)과 직접 견주고, 기준 점 하나는 손으로 셌다.
 * 근거(AutoCAD 도움말, 우리말 요약): About Scaling Views in Layout Viewports — 뷰포트 틀을 늘이거나 줄여도 안의 뷰 축척은 바뀌지 않는다,
 * VPROTATEASSOC(기본 1) — 뷰포트를 돌리면 뷰도 함께 돈다
 */
import { describe, expect, it } from 'vitest';
import { viewportXf } from '../../src/app/scene';
import { modelToPaperVp, paperToModelVp } from '../../src/app/vpsnap';
import type { CadDocument, InsertEntity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { insertAffine } from '../../src/edit/dynblock/build';
import { exportLayoutDocument } from '../../src/edit/exportlayout';
import { gripMove } from '../../src/edit/geom/grips';
import { type Affine, affRotate, affScale, affTranslate } from '../../src/edit/geom/math';
import { transformEntity } from '../../src/edit/geom/transform';
import { paperToModel, viewCenterFor } from '../../src/edit/viewtools/vpsync';
import { readCadFile } from '../../src/io';
import { writeDwg } from '../../src/io/dwg';
import { writeDxf } from '../../src/io/dxf/writer';
import { createNewDocument } from '../../src/core/newdoc';
import { line, newDoc } from './make';

const D = Math.PI / 180;
type Pt = { x: number; y: number };
const near = (a: Pt, b: Pt, digits = 6) => {
  expect(a.x).toBeCloseTo(b.x, digits);
  expect(a.y).toBeCloseTo(b.y, digits);
};
const on = (m: Affine, p: Pt): Pt => ({ x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] });

/** 종이 (100, 100)의 80 × 40 뷰포트. 축척 1:2, 비틀림 twist, 뷰 중심(DCS) (10, 20), 뷰 표적 (5, 0) */
const viewport = (twist: number): ViewportEntity =>
  ({
    ...entityDefaults(),
    handle: 'E51',
    type: 'VIEWPORT',
    center: { x: 100, y: 100, z: 0 },
    width: 80,
    height: 40,
    status: 2,
    id: 2,
    viewCenter: { x: 10, y: 20 },
    snapBase: { x: 0, y: 0 },
    snapSpacing: { x: 1, y: 1 },
    gridSpacing: { x: 1, y: 1 },
    viewDirection: { x: 0, y: 0, z: 1 },
    viewTarget: { x: 5, y: 0, z: 0 },
    lensLength: 50,
    frontClip: 0,
    backClip: 0,
    viewHeight: 80,
    snapAngle: 0,
    twistAngle: twist * D,
    circleSides: 100,
    flags: 0,
    frozenLayers: [],
    renderMode: 0,
    ucsPerViewport: false,
  }) as ViewportEntity;
const seen = (doc: CadDocument, vp: ViewportEntity, p: Pt) => modelToPaperVp(viewportXf(doc, vp), p);
/** 모형의 두 점 */
const MODEL: Pt[] = [{ x: 45, y: 0 }, { x: -7, y: 31 }];

describe('비틀린 뷰포트', () => {
  it('손으로 센 자리: 30도 비틀면 (45, 0)이 (112.32, 100)', () => {
    // 표적에서 (40, 0) → 30도 돌려 (34.64, 20) → 뷰 중심을 빼면 (24.64, 0) → 1:2 → (12.32, 0)
    near(seen(newDoc(), viewport(30), MODEL[0]!), { x: 100 + 12.3205, y: 100 }, 4);
  });

  describe.each([0, 30, 90, 200])('비틀림 %d도', (twist) => {
    it.each([
      ['90도 회전', affRotate(90 * D, { x: 7, y: 3 })],
      ['30도 회전', affRotate(30 * D, { x: 7, y: 3 })],
      ['이동', affTranslate(11, -5)],
    ] as [string, Affine][])('ROTATE · MOVE(%s): 그림이 틀과 함께 움직이고 축척은 그대로', (_, m) => {
      const doc = newDoc();
      const vp = viewport(twist);
      const r = transformEntity(vp, m, doc).replace![0] as ViewportEntity;
      for (const p of MODEL) near(seen(doc, r, p), on(m, seen(doc, vp, p)));
      expect(viewportXf(doc, r).k).toBeCloseTo(0.5, 12);
    });
    it('SCALE: 틀만 커지고 뷰의 축척과 가운데 모형 점은 그대로', () => {
      const doc = newDoc();
      const vp = viewport(twist);
      const r = transformEntity(vp, affScale(2, 2), doc).replace![0] as ViewportEntity;
      const a = viewportXf(doc, vp);
      const b = viewportXf(doc, r);
      expect([r.width, r.height, b.k]).toEqual([160, 80, 0.5]);
      near(paperToModelVp(b, r.center), paperToModelVp(a, vp.center));
    });
    it('그립으로 늘여도 뷰의 축척은 그대로', () => {
      const doc = newDoc();
      const r = gripMove(viewport(twist), 'v2', { x: 200, y: 180 }, doc).replace![0] as ViewportEntity;
      expect([r.width, r.height, viewportXf(doc, r).k]).toEqual([140, 100, 0.5]);
    });
    it('종이 점 ↔ 모형 점: 스냅·치수의 셈과 VPSYNC·VPCLIP의 셈이 같다', () => {
      const doc = newDoc();
      const vp = viewport(twist);
      const x = viewportXf(doc, vp);
      for (const p of MODEL) {
        const q = modelToPaperVp(x, p);
        near(paperToModelVp(x, q), p);
        near(paperToModel(vp, q), p);
        // 그 점을 새 가운데로(VPCLIP이 틀을 새 경계의 가운데로 옮길 때) 두면 그 점은 제자리다
        const moved = { ...vp, center: { x: q.x, y: q.y, z: 0 }, viewCenter: viewCenterFor(vp, p) };
        near(seen(doc, moved, p), q);
        near(seen(doc, moved, MODEL[0]!), seen(doc, vp, MODEL[0]!));
      }
    });
    it('EXPORTLAYOUT의 블록 참조와 DXF·DWG로 쓰고 다시 읽은 뷰포트가 화면과 같은 자리', () => {
      const doc = createNewDocument('metric');
      const l = line(45, 0, -7, 31);
      l.handle = 'E50';
      doc.blocks.get(MODEL_SPACE)!.entities.push(l);
      const lay = doc.layouts.find((x) => tableKey(x.blockName) !== MODEL_SPACE)!;
      const ps = doc.blocks.get(tableKey(lay.blockName))!;
      const vp = { ...viewport(twist), paperSpace: true, owner: ps.recordHandle };
      if (!ps.entities.some((e) => e.type === 'VIEWPORT')) ps.entities.push({ ...viewport(0), handle: 'E52', id: 1, paperSpace: true, owner: ps.recordHandle });
      ps.entities.push(vp);
      const x = viewportXf(doc, vp);
      const out = exportLayoutDocument(doc, tableKey(lay.blockName), [{ vp, k: x.k, twist: x.twist, refX: x.refX, refY: x.refY, frozen: x.frozen }]);
      const ins = out.blocks.get(MODEL_SPACE)!.entities.find((e): e is InsertEntity => e.type === 'INSERT')!;
      const m = insertAffine(out.blocks.get(tableKey(ins.block))!, ins);
      for (const p of MODEL) near(on(m, p), modelToPaperVp(x, p));
      for (const [name, data] of [['a.dxf', writeDxf(doc, { version: 'AC1032' }).data], ['a.dwg', writeDwg(doc, { version: 'AC1032' }).data]] as const) {
        const back = readCadFile(data, name);
        const v = back.blocks.get(tableKey(lay.blockName))!.entities.find((e): e is ViewportEntity => e.type === 'VIEWPORT' && e.width === 80 && e.viewHeight === 80 && Math.abs(e.viewTarget.x - 5) < 1e-9 && e.id !== 1)!;
        for (const p of MODEL) near(seen(back, v, p), modelToPaperVp(x, p));
      }
    });
  });
});
