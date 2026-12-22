/**
 * 선종류 무늬를 꺾은선에 입힌다(월드 좌표).
 * 무늬 길이: 양수 = 선, 음수 = 틈, 0 = 점. 축척은 무늬를 복사하지 않고 그리면서 곱한다(dashPolyline의 scale).
 */
import { DASH_REPEAT_LIMIT, DASH_STEP_LIMIT, DASH_TEXT_LIMIT } from '../core/limits';

export interface DashPattern {
  dashes: number[];
  period: number;
  /** 문자가 든 복합 선종류 요소(at = 무늬 안 거리 — 그 요소가 끝나는 자리, 754차) */
  texts?: { at: number; text: string; style?: string; scale: number; rotation: number; absolute: boolean; dx: number; dy: number; shape?: { file: string; num: number } }[];
  /** 주기마다 배치하는 글자 수(문자 요소의 글자 수 합, 도형은 1). 무늬를 만들 때 한 번 세 두면 객체마다 세지 않는다 */
  chars?: number;
}

/** 주기마다 배치하는 글자 수(공백도 센다, 글자 없는 도형 요소는 1) */
export function patternChars(pat: DashPattern): number {
  if (pat.chars !== undefined) return pat.chars;
  let chars = 0;
  for (const t of pat.texts ?? []) chars += Math.max(1, t.text.length);
  return chars;
}

/** 조각 하나. s = 조각이 시작하는 자리(선 처음부터 잰 거리) */
export type SegmentSink = (x0: number, y0: number, x1: number, y1: number, s: number) => void;

/** 무늬를 입히며 든 일(조각 단위)과, 요소가 너무 많아 실선으로 낮췄는지 */
export interface DashWork {
  n: number;
  limited?: boolean;
}

/**
 * pts를 따라 무늬를 그린다. 전체 길이가 무늬 한 주기보다 짧으면 실선(AutoCAD와 같다).
 * 양 끝 맞춤(754차 — Autodesk 「About Simple Custom Linetypes」의 정렬 A): 대시로 시작하는 무늬는 열린 선의 양 끝이 대시다. 온전한 주기 수를
 * 그대로 두고 남는 길이를 첫 대시와 끝 대시에 똑같이 나눈다(둘 다 첫 대시의 반 이상). 닫힌 곡선(원 등)은 끝이 없어 주기가
 * 딱 떨어지게 무늬를 조금 늘이거나 줄인다. 점·틈으로 시작하는 무늬의 열린 선은 시작점에서 무늬를 시작한다.
 * 반복이 한도를 넘거나 요소를 밟는 수가 한도를 넘어도 실선으로 그린다.
 * scale은 무늬 길이·문자 위치·크기에 곱하는 축척이다(객체마다 무늬를 복사하지 않는다 — 요소 10만 개 선종류의 선 2만 개가 22초였다).
 * 반환: 실선으로 그렸으면 false
 */
export function dashPolyline(
  pts: ArrayLike<number>,
  closed: boolean,
  pat: DashPattern,
  sink: SegmentSink,
  textSink?: (x: number, y: number, angle: number, t: NonNullable<DashPattern['texts']>[number]) => void,
  work?: DashWork,
  scale = 1,
): boolean {
  const n = pts.length >> 1;
  if (n < 2) return false;
  let total = 0;
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const j = (i + 1) % n;
    total += Math.hypot(pts[j * 2]! - pts[i * 2]!, pts[j * 2 + 1]! - pts[i * 2 + 1]!);
  }
  const period = pat.period * scale;
  const repeats = total / period;
  // 복합 선종류의 문자·도형은 주기마다 글자 수만큼 배치한다(공백은 조각도 내지 않는다)
  const chars = patternChars(pat);
  const turns = Math.ceil(repeats);
  const tooMany = repeats <= DASH_REPEAT_LIMIT && (turns * pat.dashes.length > DASH_STEP_LIMIT || turns * chars > DASH_TEXT_LIMIT);
  let run = 0;
  if (!(period > 0) || total < period * (1 - 1e-9) || repeats > DASH_REPEAT_LIMIT || tooMany) {
    for (let i = 0; i < segCount; i++) {
      const j = (i + 1) % n;
      sink(pts[i * 2]!, pts[i * 2 + 1]!, pts[j * 2]!, pts[j * 2 + 1]!, run);
      run += Math.hypot(pts[j * 2]! - pts[i * 2]!, pts[j * 2 + 1]! - pts[i * 2 + 1]!);
    }
    if (tooMany && work) work.limited = true;
    return false;
  }
  // 틈은 조각을 내지 않으므로 요소를 밟는 일을 따로 센다. 문자는 글자 하나가 요소 하나보다 훨씬 비싸다(문자 객체와 같은 몫)
  if (work) work.n += ((turns * (pat.dashes.length + chars)) >> 3) + ((turns * chars) >> 1);
  const dashes = pat.dashes;
  // 그릴 주기 수. 닫힌 곡선은 길이에 딱 맞는 배율(문자 크기는 그대로)로, 열린 선은 양 끝 대시에 남는 길이를 나눈다
  const cycles = closed ? Math.max(1, Math.round(repeats)) : Math.max(1, Math.floor(repeats + 1e-9));
  const k = closed ? total / (cycles * pat.period) : scale;
  const d0 = dashes[0]! * k;
  const ends = !closed && d0 > 0;
  const first = ends ? (total - cycles * period + d0) / 2 : Math.abs(d0);
  let di = 0;
  let cycle = 0;
  let remain = first;
  let on = d0 >= 0;
  let dot = d0 === 0;
  // 이번 주기 처음부터 거리(첫 대시를 늘였으면 음수에서 시작). 주기마다 0으로 되돌려 오차가 쌓이지 않는다 — 문자는 요소의 끝, 곧 경계에 놓인다
  let pos = Math.abs(d0) - first;
  const tol = pat.period * k * 1e-9;
  // 여기까지 오면 문자 요소 수는 글자 예산 안이다
  const texts = scale === 1 && k === 1 ? pat.texts : pat.texts?.map((t) => ({ ...t, at: t.at * k, scale: t.scale * scale, dx: t.dx * scale, dy: t.dy * scale }));
  let nextText = 0;
  for (let i = 0; i < segCount; i++) {
    const j = (i + 1) % n;
    let x = pts[i * 2]!;
    let y = pts[i * 2 + 1]!;
    const x1 = pts[j * 2]!;
    const y1 = pts[j * 2 + 1]!;
    let len = Math.hypot(x1 - x, y1 - y);
    if (len < 1e-15) continue;
    const ux = (x1 - x) / len;
    const uy = (y1 - y) / len;
    while (len > 1e-15) {
      if (dot) {
        sink(x, y, x, y, run);
        dot = false;
      }
      if (texts && textSink) {
        while (nextText < texts.length && texts[nextText]!.at <= pos + Math.min(remain, len) + tol) {
          const t = texts[nextText]!;
          const d = t.at - pos;
          if (d >= -tol) textSink(x + ux * d, y + uy * d, Math.atan2(uy, ux), t);
          nextText++;
        }
      }
      const step = Math.min(remain, len);
      const nx = x + ux * step;
      const ny = y + uy * step;
      if (on && step > 0) sink(x, y, nx, ny, run);
      run += step;
      x = nx;
      y = ny;
      len -= step;
      remain -= step;
      pos += step;
      if (remain <= 1e-15) {
        di++;
        if (di >= dashes.length) {
          di = 0;
          pos = 0;
          nextText = 0;
          cycle++;
        }
        const d = dashes[di]! * k;
        remain = Math.abs(d);
        on = d >= 0;
        dot = d === 0;
        if (cycle === cycles && (ends || closed)) {
          // 끝 대시는 선 끝까지(문자는 틈의 것이라 더 놓지 않는다). 닫힌 곡선은 여기가 이음매다
          if (closed) return true;
          remain = Infinity;
          nextText = texts?.length ?? 0;
        }
      }
    }
  }
  return true;
}

/** 꺾은선 pts의 길이 비율 [t0, t1] 부분(t0 = t1이면 그 자리에서 방향만 남긴 두 점 — 둘째 점은 그 조각의 끝) */
export function subPath(pts: readonly number[], t0: number, t1: number): number[] {
  const n = pts.length >> 1;
  let total = 0;
  for (let i = 1; i < n; i++) total += Math.hypot(pts[i * 2]! - pts[i * 2 - 2]!, pts[i * 2 + 1]! - pts[i * 2 - 1]!);
  const a = t0 * total;
  const b = t1 * total;
  const eps = total * 1e-12;
  const out: number[] = [];
  let s = 0;
  for (let i = 1; i < n; i++) {
    const x0 = pts[i * 2 - 2]!;
    const y0 = pts[i * 2 - 1]!;
    const x1 = pts[i * 2]!;
    const y1 = pts[i * 2 + 1]!;
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (!(len > 0)) continue;
    const e = s + len;
    if (!out.length && (a < e - eps || i === n - 1)) {
      const t = Math.min(1, Math.max(0, (a - s) / len));
      out.push(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
      // 길이가 0이면 방향을 알 수 있게 진행 방향의 점을 하나 더
      if (b <= a) {
        const o = out[0] === x1 && out[1] === y1;
        out.push(o ? 2 * x1 - x0 : x1, o ? 2 * y1 - y0 : y1);
        return out;
      }
    }
    if (out.length) {
      if (b <= e + eps || i === n - 1) {
        const t = Math.min(1, Math.max(0, (b - s) / len));
        out.push(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t);
        return out;
      }
      out.push(x1, y1);
    }
    s = e;
  }
  return out;
}

/** 무늬 선(해치) 한 줄 [t0, t1] 구간에 대시를 입힌다. 무늬는 t = 0에서 시작한다. */
export function dashInterval(t0: number, t1: number, dashes: readonly number[], period: number, emit: (a: number, b: number) => void): void {
  if (!dashes.length || !(period > 0)) {
    emit(t0, t1);
    return;
  }
  // 주기 번호가 2^53을 넘으면 k++가 값을 바꾸지 못해 아래 고리가 끝나지 않는다(무늬 원점에서 아주 먼 구간): 실선으로
  if (Math.abs(t0 / period) >= Number.MAX_SAFE_INTEGER || Math.abs(t1 / period) >= Number.MAX_SAFE_INTEGER) {
    emit(t0, t1);
    return;
  }
  let k = Math.floor(t0 / period);
  let base = k * period;
  for (; base < t1; k++, base = k * period) {
    let s = base;
    for (const d of dashes) {
      const e = s + Math.abs(d);
      if (d >= 0) {
        const a = Math.max(s, t0);
        const b = Math.min(d === 0 ? s : e, t1);
        if (d === 0) {
          if (s >= t0 && s <= t1) emit(s, s);
        } else if (b > a) emit(a, b);
      }
      s = e;
      if (s >= t1) break;
    }
  }
}
