/**
 * GROUP 구성원 객체의 반응자(620차). AutoCAD는 그룹을 구성원 객체의 영구 반응자로 둔다(DXF 102 {ACAD_REACTORS 330 <그룹>} — 157~159차 실물 짝).
 * DXF 쓰기(`dxf/wcontext.ts`)와 DWG 쓰기(`dwg/writer/context.ts`)가 함께 쓴다: 쓸 그룹마다 쓸 구성원 → 그것을 담은 그룹 핸들(그룹 차례).
 */
export function groupReactorMap<H>(groups: Iterable<readonly [group: H, members: readonly H[]]>): Map<H, H[]> {
  const out = new Map<H, H[]>();
  for (const [g, members] of groups)
    for (const m of members) {
      const list = out.get(m);
      if (list) list.push(g);
      else out.set(m, [g]);
    }
  return out;
}
