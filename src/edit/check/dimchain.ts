/**
 * 이어진 치수의 합과 전체 치수가 다른 데(여러 도면 점검 CHECKSET — 810차). 화면과 도면을 모르고 치수마다의 자리와 보이는 값만 본다. AutoCAD에 이런 검사는 없어 모두 정한 것이다
 *  - 이어진 치수 = 방향이 같고 치수선이 한 줄에 놓였고, 앞의 끝에서 다음이 시작하는 것. 전체 치수 = 다른 줄에 있고, 그 가운데 둘 넘게 이은 것과 두 끝이 같은 것
 *  - 두 끝은 글자 높이의 0.08배까지 같다(1/100에서 20 mm): 벽의 가운데를 잰 줄과 벽의 겉을 잰 줄을 한 구간으로 보지 않는다
 *  - 견주는 것은 보이는 값이다. 다른 까닭을 셋으로 가른다: 글을 손으로 적음(typed) · 잰 자리가 다름(points) · 잰 값은 맞는데 저마다 반올림함(round)
 *  - 전체 치수마다 가장 가까운 줄 하나와만 견준다
 * 일의 양: 치수의 수 × 같은 자리에서 시작하는 치수의 수
 */
import type { Vec2 } from '../../core/model';

export interface ChainDim {
  /** 두 보조선의 원점과 치수선 위의 한 점 */
  p: Vec2;
  q: Vec2;
  at: Vec2;
  /** 재는 방향(라디안) */
  dir: number;
  /** 글자 높이. 모르면 0 */
  h: number;
  /** 정의점으로 잰 길이 하나가 보이는 값에서 얼마인지(DIMLFAC) */
  k: number;
  /** 저절로 보일 값과, 손으로 적은 값. 적었는데 읽지 못하면 null */
  shown: number;
  typed?: number | null;
  /** 보이는 자릿수의 한 칸 */
  step: number;
}
export type SumWhy = 'typed' | 'points' | 'round';
export interface ChainSum {
  whole: number;
  parts: number[];
  sum: number;
  why: SumWhy;
  /** 저절로 보일 값과 다르게 적은 것들 */
  typed: number[];
}
interface Row {
  i: number;
  a: number;
  b: number;
  v: number;
}

export function chainSums(dims: readonly ChainDim[]): { found: ChainSum[]; /** 견준 전체 치수의 수 */ seen: number; /** 읽지 못한 글이 있어 견주지 못한 수 */ mute: number } {
  const out: ReturnType<typeof chainSums> = { found: [], seen: 0, mute: 0 };
  const o = dims[0]?.p;
  if (!o) return out;
  // 방향이 같은 것끼리. 0.05도까지 같다
  const turns: { dir: number; list: number[] }[] = [];
  const cells = new Map<number, { dir: number; list: number[] }[]>();
  const unit = Math.PI / 3600;
  dims.forEach((d, i) => {
    const dir = ((d.dir % Math.PI) + Math.PI) % Math.PI;
    const c = Math.round(dir / unit);
    const last = Math.round(Math.PI / unit);
    const near = [c - 1, c, c + 1].flatMap((x) => cells.get(((x % last) + last) % last) ?? []).find((g) => Math.abs(Math.sin(g.dir - dir)) <= unit);
    if (near) return void near.list.push(i);
    const g = { dir, list: [i] };
    turns.push(g);
    const k = c % last;
    cells.set(k, [...(cells.get(k) ?? []), g]);
  });
  const said = (d: ChainDim): number | null => (d.typed === undefined ? d.shown : d.typed);
  for (const { dir, list } of turns) {
    if (list.length < 3) continue;
    const [c, s] = [Math.cos(dir), Math.sin(dir)];
    const u = (p: Vec2): number => (p.x - o.x) * c + (p.y - o.y) * s;
    const rows = list.map((i): Row => ((d) => ({ i, a: Math.min(u(d.p), u(d.q)), b: Math.max(u(d.p), u(d.q)), v: (d.at.y - o.y) * c - (d.at.x - o.x) * s }))(dims[i]!)).filter((r) => r.b > r.a).sort((x, y) => x.a - y.a || x.b - y.b);
    /** a에서 시작하는 것들 */
    const from = (a: number, tol: number): Row[] => {
      let [l, r] = [0, rows.length];
      while (l < r) {
        const m = (l + r) >> 1;
        if (rows[m]!.a < a - tol) l = m + 1;
        else r = m;
      }
      const got: Row[] = [];
      for (; l < rows.length && rows[l]!.a <= a + tol; l++) got.push(rows[l]!);
      return got;
    };
    for (const t of rows) {
      const whole = dims[t.i]!;
      const tol = Math.max(0.08 * whole.h, 1e-7 * (t.b - t.a));
      const line = Math.max(0.25 * whole.h, tol);
      const first = from(t.a, tol).filter((r) => r !== t && Math.abs(r.v - t.v) > line && r.b < t.b - tol).sort((x, y) => Math.abs(x.v - t.v) - Math.abs(y.v - t.v));
      for (const f of first) {
        const parts = [f];
        while (parts.at(-1)!.b < t.b - tol) {
          const end = parts.at(-1)!;
          const next = from(end.b, tol).find((r) => r !== t && r !== end && Math.abs(r.v - f.v) <= line && r.b > end.b + tol && r.b <= t.b + tol);
          if (!next) break;
          parts.push(next);
        }
        if (parts.length < 2 || Math.abs(parts.at(-1)!.b - t.b) > tol) continue;
        judge(t.i, parts.map((p) => p.i), t.b - t.a, parts.reduce((n, p) => n + p.b - p.a, 0));
        break;
      }
    }
  }
  out.found.sort((a, b) => a.whole - b.whole);
  return out;

  function judge(w: number, parts: number[], long: number, longs: number): void {
    const [T, P] = [dims[w]!, parts.map((i) => dims[i]!)];
    const all = [T, ...P];
    if (all.some((d) => said(d) === null)) return void out.mute++;
    out.seen++;
    // mm로 적은 줄과 m로 적은 전체: 열의 거듭제곱만큼 다르면 전체의 단위로 바꾼다. 그 밖에 배율이 다른 것은 그대로 더한다
    const ratio = (d: ChainDim): number => ((r) => (Math.abs(r - Math.round(r)) < 1e-6 ? T.k / d.k : 1))(Math.log10(T.k / d.k));
    const sum = P.reduce((n, d) => n + said(d)! * ratio(d), 0);
    const total = said(T)!;
    const step = Math.max(T.step, ...P.map((d) => d.step * ratio(d)));
    if (Math.abs(sum - total) <= 1e-4 * step + 1e-9 * Math.abs(total)) return;
    const typed = [w, ...parts].filter((i) => ((d) => d.typed !== undefined && Math.abs(d.typed! - d.shown) > 1e-4 * d.step + 1e-9 * Math.abs(d.shown))(dims[i]!));
    const slack = P.reduce((n, d) => n + (d.step * ratio(d)) / 2, T.step / 2);
    const why: SumWhy = typed.length ? 'typed' : Math.abs(long - longs) * Math.abs(T.k) < 0.02 * T.step && Math.abs(sum - total) <= slack * (1 + 1e-6) ? 'round' : 'points';
    out.found.push({ whole: w, parts, sum, why, typed });
  }
}
