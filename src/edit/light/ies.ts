/**
 * 배광 파일(ANSI/IES LM-63, 확장자 .ies)을 읽어 각마다의 광도를 낸다(ROOMLIGHT — 823차). 화면을 모른다
 *  - 직접 읽은 것: AutoCAD 도움말 「About IES Standard File Format」 — 머리글, TILT, 램프의 수와 광속(-1이면 기구에서 나온 광속을 바로 잰 것), 광도에 곱할 배율, 세로 각과 가로 각의 차례, 마지막 가로 각이 말하는 대칭(0° · 90° · 180° · 그보다 큼), 가로 각 0°는 기구의 길이와 나란함
 *  - 공개된 소스 Radiance의 ies2rad.c(직접 읽음)를 따른 것: 광도에는 안정기 계수도 곱함, 그다음 계수(안정기와 램프의 광도 계수)는 1986년과 1991년 꼴에서만 곱하고 1995년부터는 보지 않음(2019년 꼴에서는 파일을 만든 법을 적는 칸), 90° ~ 270°는 그 면에 대해 두 쪽이 같음, 가로 각은 위에서 본 시계 방향. LM-63의 원문은 읽지 못했다
 *  - C형만 읽는다. A형과 B형, 램프를 기울인 보정(TILT=NONE이 아닌 것)이 든 파일은 읽지 않고 그렇게 말한다
 */
const RAD = Math.PI / 180;

export interface Ies {
  /** 세로 각과 가로 각(도), 가로 각마다 세로 각의 차례로 적은 광도(cd) */
  v: number[];
  h: number[];
  cd: number[][];
  /** 램프의 광속의 합(lm). 기구에서 나온 광속을 바로 잰 파일이면 null */
  lamp: number | null;
  /** 배광에서 셈한, 기구에서 나오는 광속(lm) */
  out: number;
  /** 입력 용량(W). 적지 않았으면 null */
  watt: number | null;
  /** 빛나는 데의 폭과 길이(m). 적지 않았으면 0 */
  wide: number;
  long: number;
  name: string;
}
export type IesBad = 'form' | 'type' | 'angles' | 'tilt';
/** 대칭의 갈래: 온 둘레가 같음 · 넷 · 둘(0-180) · 둘(90-270) · 없음 */
export type Fold = 'axis' | 'quarter' | 'half' | 'side' | 'none';

export const foldOf = (h: readonly number[]): Fold | null => {
  const [a, b] = [h[0]!, h.at(-1)!];
  if (h.length === 1) return a === 0 ? 'axis' : null;
  if (a === 90 && b === 270) return 'side';
  if (a !== 0) return null;
  return b === 90 ? 'quarter' : b === 180 ? 'half' : b > 180 && b <= 360 ? 'none' : null;
};

export function readIes(text: string): Ies | { bad: IesBad } {
  const lines = text.replace(/^\ufeff/, '').split(/\r\n|\r|\n/);
  const at = lines.findIndex((l) => /^\s*TILT\s*=/i.test(l));
  if (at < 0) return { bad: 'form' };
  if (!/=\s*NONE\s*$/i.test(lines[at]!)) return { bad: 'tilt' };
  const later = /^\s*(?:IESNA|IES):LM-63-/i.test(lines.find((l) => l.trim()) ?? '');
  const words = lines.slice(at + 1).join(' ').split(/[\s,]+/).filter(Boolean).map(Number);
  let i = 0;
  const take = (n: number): number[] => words.slice(i, (i += n));
  const [lamps, each, times, nv, nh, type, unit, wide, long, , ballast, second, watt] = take(13);
  if (![lamps, each, times, nv, nh, type, unit, wide, long, ballast, second, watt].every((x) => Number.isFinite(x)) || !Number.isInteger(nv) || !Number.isInteger(nh) || nv! < 2 || nh! < 1 || words.length < i + nv! + nh! + nv! * nh!) return { bad: 'form' };
  if (type !== 1) return { bad: 'type' };
  const [v, h] = [take(nv!), take(nh!)];
  const k = times! * ballast! * (later ? 1 : second!);
  const cd = h.map(() => take(nv!).map((x) => x * k));
  const rising = (l: readonly number[]): boolean => l.every((x, n) => Number.isFinite(x) && (!n || x > l[n - 1]!));
  if (!rising(v) || !rising(h) || !foldOf(h) || v[0]! < 0 || v.at(-1)! > 180) return { bad: 'angles' };
  if (!(k > 0) || !cd.every((l) => l.every((x) => Number.isFinite(x) && x >= 0))) return { bad: 'form' };
  const head = (tag: string): string => ((l) => (l ? l.replace(/^\s*\[\w+\]\s*/, '').trim() : ''))(lines.slice(0, at).find((l) => l.trim().toUpperCase().startsWith(`[${tag}]`)));
  const m = unit === 1 ? 0.3048 : 1;
  const got = { v, h, cd, lamp: each! < 0 ? null : lamps! * each!, watt: watt! > 0 ? watt! : null, wide: Math.abs(wide!) * m, long: Math.abs(long!) * m, name: [head('MANUFAC'), head('LUMCAT'), head('LUMINAIRE')].filter(Boolean).join(' ').slice(0, 120) };
  const out = fluxOf(got);
  return out > 0 && (got.lamp === null || got.lamp > 0) ? { ...got, out } : { bad: 'form' };
}

/** 배광을 온 둘레로 적분한 광속: 각 사이의 광도가 곧게 바뀐다고 보고 정확히 */
export function fluxOf({ v, h, cd }: Pick<Ies, 'v' | 'h' | 'cd'>): number {
  const ring = cd.map((l) => l.slice(1).reduce((s, b, i) => {
    const [a, t0, t1] = [l[i]!, v[i]! * RAD, v[i + 1]! * RAD];
    return s + a * (Math.cos(t0) - Math.cos(t1)) + ((b - a) / (t1 - t0)) * (Math.sin(t1) - Math.sin(t0) - (t1 - t0) * Math.cos(t1));
  }, 0));
  if (h.length === 1) return 2 * Math.PI * ring[0]!;
  const span = (h.at(-1)! - h[0]!) * RAD;
  let sum = ring.slice(1).reduce((s, r, i) => s + ((r + ring[i]!) / 2) * (h[i + 1]! - h[i]!) * RAD, 0);
  // 360°까지 적지 않은 파일은 마지막 각에서 처음으로 이어진다
  if (foldOf(h) === 'none') return sum + ((ring[0]! + ring.at(-1)!) / 2) * (2 * Math.PI - span);
  sum *= (2 * Math.PI) / span;
  return sum;
}

/** 가로 각(도)을 파일에 적힌 데로 접는다 */
export function foldTo(fold: Fold, deg: number): number {
  const c = ((deg % 360) + 360) % 360;
  if (fold === 'axis') return 0;
  if (fold === 'none') return c;
  if (fold === 'side') return c >= 90 && c <= 270 ? c : c < 90 ? 180 - c : 540 - c;
  const half = c > 180 ? 360 - c : c;
  return fold === 'half' || half <= 90 ? half : 180 - half;
}
/** l의 어느 사이인지: 앞의 차례와 거기서의 몫 */
function between(l: readonly number[], x: number): [number, number] {
  let [lo, hi] = [0, l.length - 1];
  while (hi - lo > 1) ((k) => (l[k]! <= x ? (lo = k) : (hi = k)))((lo + hi) >> 1);
  return [lo, Math.max(0, Math.min(1, (x - l[lo]!) / (l[hi]! - l[lo]!)))];
}
/** 그 각의 광도(cd). 가로 각은 도, 세로 각은 도(0 = 바로 아래). 적힌 세로 각의 밖이면 0 */
export function candela(ies: Ies, deg: number, down: number): number {
  const { v, h, cd } = ies;
  if (down < v[0]! - 1e-9 || down > v.at(-1)! + 1e-9) return 0;
  const [i, t] = between(v, down);
  const on = (k: number): number => cd[k]![i]! + (cd[k]![i + 1]! - cd[k]![i]!) * t;
  if (h.length === 1) return on(0);
  const c = foldTo(foldOf(h)!, deg);
  const last = h.at(-1)!;
  if (c > last) return on(h.length - 1) + (on(0) - on(h.length - 1)) * ((c - last) / (360 - last));
  const [k, s] = between(h, c);
  return on(k) + (on(k + 1) - on(k)) * s;
}
