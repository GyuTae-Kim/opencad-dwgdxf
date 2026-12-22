/**
 * DIVIDE·MEASURE: 곡선 위에 같은 길이 간격으로 놓을 자리(점과 접선 각도).
 * - 등분할: n개 구간 → 열린 곡선은 안쪽 점 n − 1개, 닫힌 곡선은 시작점부터 n개(748차 — 원을 4등분하면 0°·90°·180°·270°.
 *   전에는 닫힌 곡선도 시작점을 빠뜨려 네 구간인데 점이 셋이었다).
 * - 길이 분할: 찍은 점에 가까운 끝에서 길이만큼씩. 닫힌 곡선은 시작점에서. 반대쪽 끝에는 놓지 않는다.
 * 닫힌 폴리선은 첫 정점에서, 원은 중심에서 본 스냅 회전 각도(SNAPANG, 처음 값 0°)에서 시작한다(749차 — Autodesk MEASURE 도움말
 * 「Measurement of circles starts at the angle from the center set as the current snap rotation angle」).
 * 748차: 길이는 Z까지의 실제 길이(LIST가 보이는 길이)로 재고 점은 곡선 위 Z에 놓는다 — 전에는 기운 선·3D 폴리선을 평면도 길이로 나누고
 * 모든 점을 시작점의 Z에 놓아 점이 곡선 밖에 떴다.
 */
import type { Vec2 } from '../../core/model';
import { type Path, pathAt, pathLength3, pathSAtLength, pathTangent, pathStart, pathEnd, pathZAt, pieceLength3 } from './curve';
import { dist, turnUp } from './math';

export interface Station {
  p: Vec2;
  /** 곡선 위 그 자리의 Z */
  z: number;
  /** 경로 진행 방향의 접선 각도(라디안) */
  angle: number;
  /** 시작에서 잰 길이 */
  at: number;
}

/** 원 경로에서 중심에서 본 방향이 angle인 자리까지의 길이 */
export function circleStart(path: Path, angle: number): number {
  const total = pathLength3(path);
  const a = pathStart(path);
  const b = pathAt(path, pathSAtLength(path, total / 2, pieceLength3));
  const q = pathAt(path, pathSAtLength(path, total / 4, pieceLength3));
  const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const a0 = Math.atan2(a.y - c.y, a.x - c.x);
  // 뒤집힌 원(돌출 −Z)은 시계 방향으로 돈다
  const ccw = (a.x - c.x) * (q.y - c.y) - (a.y - c.y) * (q.x - c.x) > 0;
  return (turnUp(ccw ? angle - a0 : a0 - angle) / (2 * Math.PI)) * total;
}

function stationAt(path: Path, L: number, start = 0): Station {
  const s = pathSAtLength(path, start ? (L + start) % pathLength3(path) : L, pieceLength3);
  const p = pathAt(path, s);
  const t = pathTangent(path, s);
  return { p, z: pathZAt(path, s), angle: Math.atan2(t.y, t.x), at: L };
}

/** n개 구간으로 나누는 점(열린 곡선 n − 1개, 닫힌 곡선 n개). start: 닫힌 곡선의 첫 점까지의 길이(`circleStart`) */
export function divideStations(path: Path, n: number, start = 0): Station[] {
  const total = pathLength3(path);
  if (!(total > 0) || n < 2) return [];
  const out: Station[] = [];
  for (let k = path.closed ? 0 : 1; k < n; k++) out.push(stationAt(path, (total * k) / n, start));
  return out;
}

/** 길이 seg 간격의 점. fromEnd면 경로 끝에서 거꾸로 잰다 */
export function measureStations(path: Path, seg: number, fromEnd = false, limit = 100000, start = 0): Station[] {
  const total = pathLength3(path);
  if (!(total > 0) || !(seg > 0)) return [];
  const out: Station[] = [];
  const eps = total * 1e-9;
  for (let k = 1; k * seg < total - eps && out.length < limit; k++) {
    const L = fromEnd && !path.closed ? total - k * seg : k * seg;
    out.push(stationAt(path, L, start));
  }
  return out;
}

/** 찍은 점이 경로 끝에 더 가까운지(길이 분할의 시작 끝) */
export function nearerToEnd(path: Path, q: Vec2): boolean {
  if (path.closed) return false;
  return dist(pathEnd(path), q) < dist(pathStart(path), q);
}
