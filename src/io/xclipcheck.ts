import type { CadDocument, SpatialFilterObject } from '../core/model';
import { lwCount } from '../core/lwpoly';
import { polyCount } from '../core/polyverts';

/**
 * 블록 자르기(XCLIP) 경계의 점이 둘보다 적은(하나·없음 — 깨진 파일) SPATIAL_FILTER를 세어 읽기 경고 하나로 알린다(513차).
 * 그리기(render/build.ts `xclipPolygon`)는 그런 경계로 자르지 못해 자르기를 버리고 블록 전체를 그리는데, 그쪽에는 경고 길이 없다.
 * 두 점은 사각형(맞모서리)으로 펴므로 바른 경계이고, 자르기를 끈 경계(displayBoundary 거짓)는 그리기에 쓰이지 않으므로 세지 않는다.
 * 그리기가 쓰는 값(경계 점·원점·법선·두 변환 행렬)이 유한하지 않은(NaN·무한 — DWG·이진 DXF 날값) 경계도 그리기
 * (`poly.every(Number.isFinite)`)가 자르기를 버리므로 같은 코드의 다른 글로 센다(514차 — 점이 둘보다 적어 이미 센 것은 빼고).
 * 다각형 뷰포트의 자르기 경계(VIEWPORT 340)도 그리기(app/scene.ts `viewportXf`·`outlineOf`)가 쓰지 못하면 — 가리키는 객체가
 * 없음·윤곽을 만들지 않는 종류·꼭짓점 둘 미만 폴리선(윤곽이 점 셋 미만) — 자르기를 버리고 사각형 전체를 그리므로 따로 센다(515차).
 * DXF·DWG 리더가 객체를 다 읽은 뒤 한 번 부른다 — 객체마다 종류 비교 하나(자르기를 켠 경계·경계가 있는 뷰포트만 더 봄).
 */
export function warnShortClips(doc: CadDocument): void {
  let count = 0;
  let bad = 0;
  for (const o of doc.objects.values()) {
    if (o.type !== 'SPATIAL_FILTER') continue;
    const f = o as SpatialFilterObject;
    if (!f.displayBoundary) continue;
    if (f.boundary.length < 2) count++;
    else if (!finiteClip(f)) bad++;
  }
  if (count) doc.warnings.push({ code: 'xclip.short_boundary', message: `점이 둘보다 적은 블록 자르기(XCLIP) 경계 ${count}개는 자르지 않고 블록 전체를 그립니다.`, count });
  if (bad) doc.warnings.push({ code: 'xclip.short_boundary', message: `값이 유한하지 않은 블록 자르기(XCLIP) 경계 ${bad}개는 자르지 않고 블록 전체를 그립니다.`, count: bad });
  const vp = lostViewportClips(doc);
  if (vp) doc.warnings.push({ code: 'viewport.clip_boundary', message: `자르기 경계 객체가 없거나 윤곽을 만들 수 없는 뷰포트 ${vp}개는 자르지 않고 사각형 전체를 그립니다.`, count: vp });
}

const fin = (v: number | undefined): boolean => Number.isFinite(v);

/** 그리기(`xclipPolygon`)가 쓰는 값이 모두 유한한지 — 행렬은 12칸 이상일 때만 앞 12칸을 쓴다(그보다 짧으면 항등) */
function finiteClip(f: SpatialFilterObject): boolean {
  if (!fin(f.origin.x) || !fin(f.origin.y) || !fin(f.origin.z) || !fin(f.normal.x) || !fin(f.normal.y) || !fin(f.normal.z)) return false;
  for (const p of f.boundary) if (!fin(p.x) || !fin(p.y)) return false;
  for (const M of [f.clipTransform, f.inverseBlockTransform]) if (M.length >= 12) for (let i = 0; i < 12; i++) if (!fin(M[i])) return false;
  return true;
}

/** 뷰포트 자르기 경계로 윤곽을 만드는 종류(app/scene.ts `outlineOf` — 그 밖은 null) */
const OUTLINE = new Set(['LWPOLYLINE', 'POLYLINE', 'CIRCLE', 'ELLIPSE', 'SPLINE']);

/**
 * 자르기 경계를 가리키지만 그리기가 쓰지 못하는 뷰포트 수 — 폴리선은 닫은 윤곽이 점 셋(6칸) 미만이 되는 꼭짓점 둘 미만만.
 * 리더는 색인(entityIndex)을 이 뒤(finalizeDocument)에 만들므로 경계 객체를 블록에서 찾는다 — 자르기 경계를 가진 뷰포트가
 * 있는 도면만 객체마다 지도 찾기 하나로 한 번 더 훑는다.
 */
function lostViewportClips(doc: CadDocument): number {
  const want = new Map<string, number>();
  for (const b of doc.blocks.values())
    for (const e of b.entities) if (e.type === 'VIEWPORT' && e.clipBoundary) want.set(e.clipBoundary, (want.get(e.clipBoundary) ?? 0) + 1);
  if (!want.size) return 0;
  let n = 0;
  const seen = new Set<string>();
  for (const b of doc.blocks.values())
    for (const c of b.entities) {
      const k = want.get(c.handle);
      if (k === undefined || seen.has(c.handle)) continue;
      seen.add(c.handle);
      if (!OUTLINE.has(c.type) || (c.type === 'LWPOLYLINE' && lwCount(c) < 2) || (c.type === 'POLYLINE' && polyCount(c) < 2)) n += k;
    }
  for (const [h, k] of want) if (!seen.has(h)) n += k;
  return n;
}
