/** 배치의 용지와 뷰포트. 화면 · 출력과 여러 도면 점검(워커 — 793차)이 함께 쓴다. 그리는 코드를 부르지 않는다(793차에 scene.ts에서 나눔) */
import type { CadDocument, Layout, ViewportEntity } from '../core/model';
import { tableKey } from '../core/model';
import { viewportOk } from '../render/build';
import { plotOffset, setupScale, turnedMargins } from './papers';

/** 배치의 용지 사각형(배치 공간 좌표)과 단위 */
export interface PaperInfo {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** 배치 단위 1이 용지에서 몇 mm인지(페이지 설정의 플롯 축척까지) */
  mmPerUnit: number;
  /** 인쇄 가능 영역 */
  printable?: [number, number, number, number];
}

export function paperInfo(layout: Layout, fallback: { minX: number; minY: number; maxX: number; maxY: number } | null): PaperInfo {
  const p = layout.plot;
  const unit = p.paperUnits === 0 ? 25.4 : 1;
  const lm = layout.limitsMin;
  const lx = layout.limitsMax;
  const turned = p.rotation === 1 || p.rotation === 3;
  const W = turned ? p.paperHeight : p.paperWidth;
  const H = turned ? p.paperWidth : p.paperHeight;
  /** 한계가 배치 단위 1 = mm인 용지와 같은 크기인가(AutoCAD가 저장한 배치) */
  const limitsFit = (mm: number) => lx.x - lm.x > 0 && lx.y - lm.y > 0 && Math.abs(lx.x - lm.x - W / mm) < (W / mm) * 0.02 && Math.abs(lx.y - lm.y - H / mm) < (H / mm) * 0.02;
  // 플롯 축척 a:b는 배치 단위 b를 용지 a에 놓는다: 1:2면 A3가 840 × 594(758차 — 전에는 늘 1:1이라 축척을 준 배치가 용지를 벗어났다).
  // 한계가 1:1 용지 크기로 저장돼 있으면 그대로 1:1
  const [a, b] = setupScale(p).split(':').map(Number);
  let mmPerUnit = a! > 0 && b! > 0 ? (unit * a!) / b! : unit;
  if (mmPerUnit !== unit && !limitsFit(mmPerUnit) && limitsFit(unit)) mmPerUnit = unit;
  let w = W / mmPerUnit;
  let h = H / mmPerUnit;
  // 여백(용지 매체 기준 mm) → 배치 방향
  const [pl, pb, pr, pt] = turnedMargins(p.margins, p.rotation).map((v) => v / mmPerUnit) as [number, number, number, number];
  let minX: number;
  let minY: number;
  if (w > 0 && h > 0) {
    // 배치의 원점은 인쇄 가능 영역의 구석에서 간격띄우기만큼 간 점이다
    const off = plotOffset(p);
    minX = -pl - off.x / mmPerUnit;
    minY = -pb - off.y / mmPerUnit;
    // 한계가 용지와 같은 크기면 한계를 쓴다(AutoCAD가 저장한 배치)
    if (limitsFit(mmPerUnit)) {
      minX = lm.x;
      minY = lm.y;
    }
  } else if (lx.x - lm.x > 0 && lx.y - lm.y > 0) {
    minX = lm.x;
    minY = lm.y;
    w = lx.x - lm.x;
    h = lx.y - lm.y;
  } else if (fallback) {
    const pad = Math.max(fallback.maxX - fallback.minX, fallback.maxY - fallback.minY) * 0.05;
    minX = fallback.minX - pad;
    minY = fallback.minY - pad;
    w = fallback.maxX - fallback.minX + pad * 2;
    h = fallback.maxY - fallback.minY + pad * 2;
  } else {
    minX = 0;
    minY = 0;
    w = 420;
    h = 297;
  }
  const info: PaperInfo = { minX, minY, maxX: minX + w, maxY: minY + h, mmPerUnit };
  if (pl || pb || pr || pt) info.printable = [minX + pl, minY + pb, minX + w - pr, minY + h - pt];
  return info;
}

/** 배치의 뷰포트(전체 용지 뷰포트 제외, 꺼진 것 제외) */
export function layoutViewports(doc: CadDocument, layout: Layout): ViewportEntity[] {
  const b = doc.blocks.get(tableKey(layout.blockName));
  if (!b) return [];
  const vps = b.entities.filter((e): e is ViewportEntity => e.type === 'VIEWPORT');
  if (!vps.length) return [];
  // 전체 용지 뷰포트: 배치의 viewport 핸들 또는 id 1(없으면 가장 앞)
  let overall = vps.find((v) => v.id === 1);
  if (!overall && layout.viewport) overall = vps.find((v) => v.handle === layout.viewport);
  if (!overall) overall = vps[0];
  // 496차: 나올 수 없는 틀·보기 값(±1E300 꼴)의 뷰포트는 그리지 않는다 — 배치 장면이 같은 판정으로 틀을 빼고 경고한다
  return vps.filter((v) => v !== overall && v.status !== 0 && !(v.flags & 0x20000) && v.width > 0 && v.height > 0 && v.viewHeight > 0 && viewportOk(v));
}
