/**
 * 블록 참조 안의 객체에 거는 스냅(772차): 테두리로 잡는 중심과 기하학적 중심, 접점, 연장의 획득점.
 *
 * 전에는 맨 위의 객체에서만 셈했다. 끝점 · 교차점 · 근처점은 블록 안에서도 잡히는데 원의 테두리에 커서를 두면 중심이 잡히지 않고 접선도 그을 수 없었다.
 * 커서 둘레에 보이는 조각(snap-exact.ts piecesNear)만 보고, 조각이 아는 안쪽 객체와 놓인 변환(snap-app.ts Inside)에서 제 점을 구한다.
 * 겹친 참조 · 다중 삽입의 모든 칸 · 외부 참조가 한 길이고, 자르기(XCLIP)로 보이지 않는 자리는 잡지 않는다
 */
import type { CadDocument, Entity, Vec3 } from '../core/model';
import { pieceNearest } from '../edit/geom/curve';
import { type Mat, apply, withOcs } from '../geom/matrix';
import type { Picker } from './pick';
import { type EntityPiece, type Inside, seenOn } from './snap-app';
import { drawnAt, piecesNear } from './snap-exact';
import { nearestShown } from './snap-underlay';
import type { Pt } from './view';

/** 커서 둘레에 보이는 조각 하나 */
export interface InnerPiece extends EntityPiece {
  of: Inside;
  /** 보이는 자리 가운데 커서에 가장 가까운 점과 그 거리(화면의 꺾은선을 겨눈 것도 — snap-exact.ts) */
  q: Pt;
  d: number;
}

/** 블록 참조 handle 안의 객체 가운데 커서 p에서 조준창 안에 보이는 것의 조각. slack = 화면의 꺾은선이 곡선에서 벗어날 수 있는 거리 */
export function innerNear(doc: CadDocument, picker: Picker, handle: string, p: Pt, aperture: number, slack: number): InnerPiece[] {
  const reach = aperture + slack;
  if (picker.distance(handle, p.x, p.y, reach) > reach) return [];
  const out: InnerPiece[] = [];
  for (const x of piecesNear(doc, picker, handle, p, reach)) {
    if (!x.of) continue;
    const n = pieceNearest(x.pc, p);
    if (n.d > reach) continue;
    const q = seenOn(x, n.p) ? n.p : nearestShown(x, p, reach);
    if (!q) continue;
    let d = Math.hypot(q.x - p.x, q.y - p.y);
    if (d > aperture) {
      const v = slack ? drawnAt(picker, handle, q, slack) : null;
      if (v) d = Math.min(d, Math.hypot(v.x - p.x, v.y - p.y));
      if (d > aperture) continue;
    }
    out.push({ ...x, of: x.of, q, d });
  }
  return out;
}

/** 원 · 호 · 타원의 중심(변환 m으로 놓은 자리). 타원의 중심은 돌출과 상관없이 도면 좌표다. 그 밖의 객체는 null */
export function centerOf(e: Entity, m: Mat): Vec3 | null {
  if (e.type === 'ELLIPSE') return apply(m, e.center.x, e.center.y, e.center.z);
  return e.type === 'CIRCLE' || e.type === 'ARC' ? apply(withOcs(m, e.extrusion), e.center.x, e.center.y, e.center.z) : null;
}

/** 첫 칸의 점을 제 칸으로. Z를 모르는 것은 Z 없이 */
export function placedAt({ by, of }: Pick<InnerPiece, 'by' | 'of'>, c: Vec3): Pt & { z?: number } {
  const [x, y, z] = by ? [c.x + by.x, c.y + by.y, c.z + by.z] : [c.x, c.y, c.z];
  return of.flat ? { x, y } : { x, y, z };
}
