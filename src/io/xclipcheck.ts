import type { CadDocument, SpatialFilterObject } from '../core/model';

/**
 * 블록 자르기(XCLIP) 경계의 점이 둘보다 적은(하나·없음 — 깨진 파일) SPATIAL_FILTER를 세어 읽기 경고 하나로 알린다(513차).
 * 그리기(render/build.ts `xclipPolygon`)는 그런 경계로 자르지 못해 자르기를 버리고 블록 전체를 그리는데, 그쪽에는 경고 길이 없다.
 * 두 점은 사각형(맞모서리)으로 펴므로 바른 경계이고, 자르기를 끈 경계(displayBoundary 거짓)는 그리기에 쓰이지 않으므로 세지 않는다.
 * DXF·DWG 리더가 객체를 다 읽은 뒤 한 번 부른다 — 객체마다 종류 비교 하나.
 */
export function warnShortClips(doc: CadDocument): void {
  let count = 0;
  for (const o of doc.objects.values()) {
    if (o.type !== 'SPATIAL_FILTER') continue;
    const f = o as SpatialFilterObject;
    if (f.displayBoundary && f.boundary.length < 2) count++;
  }
  if (count) doc.warnings.push({ code: 'xclip.short_boundary', message: `점이 둘보다 적은 블록 자르기(XCLIP) 경계 ${count}개는 자르지 않고 블록 전체를 그립니다.`, count });
}
