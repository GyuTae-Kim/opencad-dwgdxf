/**
 * 치수(DIMENSION) 그림 만들기 본체: AutoCAD가 치수의 익명 블록(*D…)에 넣는 내용과 같은 기하를 만든다.
 * 블록 안 객체의 핸들은 ''이다. 블록 이름·핸들 붙이기와 DIMENSION.block 연결은 부르는 쪽이 한다.
 */
import type { CadDocument, DimensionEntity, Entity, Layer, Vec3 } from '../../core/model';
import { angular, arcLength } from './angular';
import { arrowKind } from './arrows';
import { Out } from './builder';
import { applyDimExtras } from './extras';
import { measureScale } from './format';
import { jogged } from './jogged';
import { flippable, linear } from './linear';
import { ordinate } from './ordinate';
import { radial } from './radial';
import { type MeasureText, measureText } from './textbox';
import { dimVars } from './vars';

export interface DimensionGeometry {
  /** 블록 내용(블록 좌표 = 치수 OCS) */
  entities: Entity[];
  /** 문자 중간점(DIMENSION 11, OCS) */
  textMid: Vec3;
  /** 실제 측정값(DIMENSION 42 — 길이는 DIMLFAC 몫을 곱한 값, 145차). 각도는 라디안 */
  measurement: number;
  warnings: string[];
  /** 도면에 없어서 새로 만들어야 하는 AutoCAD 기본 화살촉 블록(이름 → 내용, 기준점 0,0) */
  arrowBlocks: { name: string; entities: Entity[] }[];
  /** POINT가 쓰는 정의점 도면층 이름(도면에 없으면 만들어야 한다) */
  defpointsLayer: string;
}

export interface GenerateOptions {
  /** 문자 상자 재기(기본: 내장 글꼴 표) */
  measureText?: MeasureText;
}

/**
 * 정의점 도면층(생성 결과의 `defpointsLayer`)이 도면에 없을 때 만드는 도면층 — 색 7·Continuous·기본 굵기·플롯 안 함, 플롯 스타일은 0 도면층 것.
 * 치수 명령·분해(app/dimcmds.ts `defpointsLayerOps`)와 주석 축척 편집의 치수 다시 짓기(edit/annoscale/edit.ts `regenerateDimension` — 610차)가 같이 쓴다
 */
export function defpointsLayerDef(doc: CadDocument, name: string, handle: string): Layer {
  return { name, handle, flags: 0, color: { aci: 7 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: false, transparency: 255, plotStyle: doc.layers.get('0')?.plotStyle };
}

/**
 * 이 앱이 치수의 화살표(1 첫 치수보조선 쪽, 2 둘째) 반전을 그리는지(131·150차 — linear.ts flippable: 회전·정렬 선형 치수의 닫고 채운 화살촉,
 * 그 반쪽 치수선을 숨기지 않았을 때). 화살표 반전 명령(AIDIMFLIPARROW)이 받을 화살표를 고른다
 */
export function drawsFlippedArrow(doc: CadDocument, dim: DimensionEntity, which: 1 | 2): boolean {
  if (dim.subtype || (dim.dimType & 7) > 1) return false;
  const v = dimVars(doc, dim);
  if (which === 1 ? v.sd1 : v.sd2) return false;
  return flippable(dim, arrowKind(new Out(doc, dim, v, measureText), which === 1 ? v.blk1 : v.blk2), true);
}

/** 치수 하나의 그림(익명 블록 내용)을 만든다. 엔티티 handle은 ''로 두고 부르는 쪽이 붙인다. */
export function generateDimensionGeometry(doc: CadDocument, dim: DimensionEntity, opt: GenerateOptions = {}): DimensionGeometry {
  const v = dimVars(doc, dim);
  const o = new Out(doc, dim, v, opt.measureText ?? measureText);
  if (dim.subtype === 'ARC_DIMENSION') arcLength(o);
  else if (dim.subtype === 'LARGE_RADIAL_DIMENSION') {
    // 재지정 중심·꺾기 점이 없는(모두 0) 기록은 예전처럼 반지름 치수로
    const z = (q: Vec3) => !q.x && !q.y && !q.z;
    if (z(dim.defPoint2) && z(dim.defPoint3)) {
      o.warn('dimension.jogged_radius_simplified');
      radial(o);
    } else jogged(o);
  } else
    switch (dim.dimType & 7) {
      case 0:
      case 1:
        linear(o);
        break;
      case 2:
      case 5:
        angular(o);
        break;
      case 3:
      case 4:
        radial(o);
        break;
      case 6:
        ordinate(o);
        break;
      default:
        o.warn('dimension.unknown_type');
    }
  // 꺾기선·끊기 기록(확장 데이터가 있을 때만)
  applyDimExtras(o);
  const tm = o.textMid ?? { x: dim.textMid.x, y: dim.textMid.y };
  return {
    entities: o.entities,
    textMid: { x: tm.x, y: tm.y, z: dim.textMid?.z ?? 0 },
    // AutoCAD 42는 정의점으로 잰 값 × DIMLFAC 몫이다(145차 — format.ts measureScale). 그림의 문자는 곱하기 전 값으로 만든다
    measurement: o.measurement * measureScale(v.raw, o.kind),
    warnings: o.warnings,
    arrowBlocks: [...o.arrowBlocks].map(([name, entities]) => ({ name, entities })),
    defpointsLayer: o.defpointsLayer,
  };
}
