/**
 * 관로에 적는 글(SEWER — 812차): 「Ø300 L=25.0 S=5‰」과 「GL 12.35 / IL 10.90」을 적고, 이미 적힌 것을 읽는다. 정한 것이다
 *  - 기울기의 단위를 적지 않은 글(S=5)은 ‰인지 %인지 알 수 없어 읽지 않는다. 0.02보다 작은 소수(S=0.005)만 그대로의 비로 본다
 *  - 견줄 때는 적힌 자릿수의 반까지를 같은 것으로 본다: 25.0은 24.95 ~ 25.05다
 */
import { fixed } from '../points/frame';

export type SlopeUnit = 'mille' | 'cent' | 'ratio';
/** 끝의 0을 뺀 수 */
export const plain = (v: number, digits: number): string => fixed(v, digits).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
export function slopeText(v: number, unit: SlopeUnit): string {
  if (unit === 'ratio' && Math.abs(v) > 1e-9) return `${v < 0 ? '-' : ''}1:${plain(1 / Math.abs(v), 1)}`;
  return unit === 'cent' ? `${plain(v * 100, 3)}%` : `${plain(v * 1000, 2)}\u2030`;
}
/** 칸에 넣은 기울기. 단위를 적지 않으면 고른 단위의 수다. 읽지 못하면 null */
export function readSlope(text: string, unit: SlopeUnit): number | null {
  const t = text.normalize('NFKC').replace(/\s+/g, '').replace(/(\d),(\d)/, '$1.$2');
  const ratio = /^([+-]?)1[:/](\d+(?:\.\d+)?)$/.exec(t);
  if (ratio) return Number(ratio[2]) > 0 ? (ratio[1] === '-' ? -1 : 1) / Number(ratio[2]) : null;
  const m = /^([+-]?\d+(?:\.\d+)?)(\u2030|%|\/1000)?$/.exec(t);
  if (!m) return null;
  const v = Number(m[1]);
  if (m[2] === '%') return v / 100;
  if (m[2]) return v / 1000;
  return unit === 'cent' ? v / 100 : unit === 'mille' ? v / 1000 : v > 0 ? 1 / v : v < 0 ? 1 / v : null;
}
/** 구간의 글. d는 mm, long은 m. 모르는 것은 뺀다 */
export const spanText = (d: number, long: number, slope: number | null, unit: SlopeUnit): string => `\u00d8${plain(d, 1)} L=${fixed(long, 1)}${slope === null ? '' : ` S=${slopeText(slope, unit)}`}`;

/** 적힌 수와, 그 글의 반 자리 */
export interface Said {
  v: number;
  half: number;
}
export interface SaidSpan {
  d?: Said;
  long?: Said;
  slope?: Said;
}
const said = (t: string, k = 1): Said => ({ v: Number(t) * k, half: (0.5 * k) / 10 ** (t.split('.')[1]?.length ?? 0) });
const flat = (text: string): string => text.normalize('NFKC').toUpperCase().replace(/%%C|[\u03c6\u03a6\u2300\u2205]/g, '\u00d8').replace(/\s+/g, ' ').trim();

const WIDE = /(?:\u00d8|(?:^|[^A-Z])D[= ]?)(\d{2,4}(?:\.\d+)?)(?![\d.])/;
const LONG = /(?:^|[^A-Z])L ?= ?(\d+(?:\.\d+)?) ?M?(?![\dA-Z])/;
const TILT = /(?:^|[^A-Z])[SI] ?= ?(-?\d+(?:\.\d+)?) ?(\u2030|%|\/ ?1000(?!\d))?(?![\d.:/])/;
const RATIO = /(?:^|[^A-Z])[SI] ?= ?(-?)1 ?[:/] ?(\d+(?:\.\d+)?)(?![\d.])/;
/** 구간의 글. 길이나 기울기가 지름과 함께 있거나, 둘이 함께 있어야 관로의 것이다 */
export function readSpan(text: string): SaidSpan | null {
  const t = flat(text);
  if (t.length > 80) return null;
  const [d, l, s, r] = [WIDE.exec(t), LONG.exec(t), TILT.exec(t), RATIO.exec(t)];
  const out: SaidSpan = {};
  if (d) out.d = said(d[1]!);
  if (l) out.long = said(l[1]!);
  if (r && !/1000$/.test(r[2]!)) out.slope = ((n, h) => ({ v: (r[1] ? -1 : 1) / n, half: h / (n * n) }))(Number(r[2]), said(r[2]!).half);
  else if (s?.[2] || (s && Math.abs(Number(s[1])) < 0.02 && /\./.test(s[1]!))) out.slope = said(s[1]!, s[2] === '%' ? 0.01 : s[2] ? 0.001 : 1);
  else if (r) out.slope = { v: (r[1] ? -1 : 1) / 1000, half: 5e-7 };
  return Object.keys(out).length > 1 ? out : null;
}
export interface SaidLevel {
  ground?: Said;
  low?: Said[];
}
const GL = /(?:^|[^A-Z])G\.? ?L\.? ?[=:(]? ?([+-]?\d+(?:\.\d+)?)|(?:지반고|地盤高|地面标高) ?[=:]? ?([+-]?\d+(?:\.\d+)?)/;
const IL = /(?:(?:^|[^A-Z])(?:I\.? ?L\.?|INV\.?(?:ERT)?)|관저고|管底高|管内底标高) ?[=:(]? ?([+-]?\d+(?:\.\d+)?)/g;
/** 맨홀의 글. 소수점이 없는 수는 번호일 수 있어 높이로 읽지 않는다 */
export function readLevels(text: string): SaidLevel | null {
  const t = flat(text);
  if (t.length > 120) return null;
  const g = GL.exec(t);
  const low = [...t.matchAll(IL)].map((m) => m[1]!).filter((v) => /\./.test(v)).map((v) => said(v));
  const top = g?.[1] ?? g?.[2];
  const out: SaidLevel = { ...(top && /\./.test(top) ? { ground: said(top) } : {}), ...(low.length ? { low } : {}) };
  return out.ground || out.low ? out : null;
}
/** 적힌 것이 그 값인지 */
export const agrees = ({ v, half }: Said, now: number): boolean => Math.abs(v - now) <= half * 1.0001 + 1e-9;
