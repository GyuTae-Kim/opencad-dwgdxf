/**
 * 배치 뷰포트의 틀과 자르기 경계(DXF 340)가 짝을 지키는 셈(755차).
 * 뷰포트 객체에는 틀의 각도 칸이 없다(가운데·폭·높이뿐). 비스듬히 돌린 틀은 돌아간 네 모서리의 다각형을 경계로 삼는다 — VPCLIP이 만드는 것과 같은 꼴이라
 * 화면·출력·DXF·DWG가 모두 같은 길을 쓴다. 전에는 돌린 네모를 감싸는 더 큰 네모가 되어, 200 × 100을 30도 돌리면 223.2 × 186.6이 되고 옆 그림까지 보였다.
 */
import type { CadDocument, Entity, Vec2, ViewportEntity } from '../../core/model';
import { normalizeHandle } from '../../core/model';

/** 90 상태 플래그: 직사각형이 아닌 자르기 */
export const VP_NONRECT = 0x10000;

const turned = new WeakMap<Entity, Vec2[]>();

/** 변환이 축에 나란하지 않은 틀을 만들었다: 네 모서리를 적어 두면 확정할 때 경계 다각형이 된다(app/vpclip.ts) */
export function noteTurnedFrame(v: ViewportEntity, corners: Vec2[]): void {
  turned.set(v, corners);
}

export function turnedFrameOf(e: Entity): Vec2[] | undefined {
  return turned.get(e);
}

/** 자르기 경계와 짝이 끊긴 뷰포트(네모 틀로) */
export function dropClip(v: ViewportEntity): void {
  delete v.clipBoundary;
  v.flags &= ~VP_NONRECT;
}

/** 함께 복사한 객체의 옛 핸들 → 새 핸들로 뷰포트의 경계를 잇는다. 경계가 함께 오지 않았으면 뗀다 */
export function relinkClip(v: ViewportEntity, to: (h: string) => string | undefined): void {
  if (!v.clipBoundary) return;
  const h = to(normalizeHandle(v.clipBoundary));
  if (h) v.clipBoundary = h;
  else dropClip(v);
}

/**
 * 고르기 넓히기: 다각형 뷰포트는 뷰포트와 경계 객체 둘이 한 짝이라(「To Create a Nonrectangular Layout Viewport」 — 경계를 정한 객체는 뷰포트와 이어져 있다)
 * 하나를 고르면 다른 하나도 고른다. 화면에는 경계만 그려져 전에는 경계만 옮겨지고 그림은 남았다
 */
export function expandByClip(doc: CadDocument, handles: string[], space: string): string[] {
  const ents = doc.blocks.get(space)?.entities;
  if (!ents || !handles.length) return handles;
  let have: Set<string> | null = null;
  let out = handles;
  for (const v of ents) {
    if (v.type !== 'VIEWPORT' || !v.clipBoundary) continue;
    const c = doc.entityIndex.get(v.clipBoundary);
    if (!c) continue;
    have ??= new Set(handles);
    if (have.has(v.handle) === have.has(c.handle)) continue;
    const add = have.has(v.handle) ? c.handle : v.handle;
    have.add(add);
    if (out === handles) out = [...handles];
    out.push(add);
  }
  return out;
}
