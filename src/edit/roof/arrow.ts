/**
 * 지붕 평면에서 물매의 화살표 찾기(ROOFQTY — 827차). 화면을 모른다. 자리는 mm. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 대의 한 끝에서 짧은 선 둘이 대의 양쪽으로 비스듬히 뒤로 가면 촉이다. 짧은 선은 대의 절반까지이고, 대와 이루는 각은 10° ~ 65°, 두 선의 길이와 각은 비슷하다. 두 선의 다른 끝에는 다른 선이 닿지 않는다(서로 이은 밑변은 된다): 마루의 끝에서 갈라진 추녀와 골도 화살처럼 생겼다
 *  - 대의 한 끝에 놓인, 대의 절반보다 작은 칠한 세모(해치나 세모로 이은 선)도 촉이다. 대가 세모의 밑변까지만 와도 된다
 *  - 두 끝에 다 촉이 있으면 치수처럼 쓴 것이라 쪽을 말하지 않는다
 * 일의 양: 선마다 두 끝에 닿은 선의 수
 */
import type { Vec2 } from '../../core/model';
import { Grid, cross, dot, far, mid, sub, toSeg, unit } from '../runs/plane';

export interface Arrow<T> {
  a: Vec2;
  b: Vec2;
  /** 이룬 선들: 대와 촉 */
  own: T[];
}
interface Stick {
  a: Vec2;
  b: Vec2;
}
/** 대의 길이(mm): 이보다 짧으면 글의 부호, 길면 지붕의 선이다 */
const [SHORT, LONG] = [150, 12_000];

export function arrowsIn<T extends Stick>(sticks: readonly T[], fills: readonly (readonly Vec2[])[]): Arrow<T>[] {
  const ends = new Grid<{ s: T; p: Vec2; q: Vec2 }>(500);
  for (const s of sticks) (ends.put({ s, p: s.a, q: s.b }, s.a, s.a), ends.put({ s, p: s.b, q: s.a }, s.b, s.b));
  const segs = new Grid<T>(500);
  for (const s of sticks) segs.put(s, s.a, s.b);
  const mids = new Grid<{ s: T; m: Vec2 }>(500);
  for (const s of sticks) ((m) => mids.put({ s, m }, m, m))(mid(s.a, s.b));
  const heads = new Grid<{ r: readonly Vec2[]; size: number }>(500);
  for (const r of fills) if (r.length === 3 || (r.length === 4 && far(r[0]!, r[3]!) < 1)) ((size) => r.forEach((p) => heads.put({ r, size }, p, p)))(Math.max(far(r[0]!, r[1]!), far(r[1]!, r[2]!), far(r[2]!, r[0]!)));
  const out: Arrow<T>[] = [];
  for (const s of sticks) {
    const long = far(s.a, s.b);
    if (long < SHORT || long > LONG) continue;
    const near = Math.max(1, 0.01 * long);
    /** 그 끝의 촉: 이룬 선들. 없으면 null */
    const tip = (p: Vec2, q: Vec2): T[] | null => {
      const u = unit(sub(q, p));
      const barbs = [...ends.near(p, p)].filter((e) => e.s !== s && far(e.p, p) <= near).flatMap((e) => {
        const l = far(e.p, e.q);
        const v = unit(sub(e.q, e.p));
        const t = Math.atan2(cross(u, v), dot(u, v));
        return l >= 0.03 * long && l <= 0.5 * long && Math.abs(t) > 0.17 && Math.abs(t) < 1.14 ? [{ s: e.s, q: e.q, l, t }] : [];
      });
      /** 그 선이 촉의 끝에 닿았는지: 선의 끝이면 가까운 것까지, 곁을 지나는 선이면 3 mm 안에서만(833차: 5.9 mm 곁을 지나는 긴 선 때문에 화살표를 읽지 못했다) */
      const touches = (x: T, c: Vec2): boolean => toSeg(c, x.a, x.b).d <= Math.min(near, 3) || Math.min(far(x.a, c), far(x.b, c)) <= near;
      /** 촉의 다른 끝이 비었는지. 두 끝을 이은 밑변은 촉의 것이다 */
      const loose = (e: (typeof barbs)[number], o: (typeof barbs)[number]): boolean => [...segs.near(e.q, e.q)].every((x) => x === e.s || x === o.s || !touches(x, e.q) || ((far(x.a, e.q) <= near && far(x.b, o.q) <= near) || (far(x.b, e.q) <= near && far(x.a, o.q) <= near)));
      for (const x of barbs) for (const y of barbs) if (x.t > 0 && y.t < 0 && Math.abs(x.t + y.t) < 0.12 && Math.abs(x.l - y.l) < 0.15 * x.l && loose(x, y) && loose(y, x)) return [x.s, y.s];
      // 밑변의 가운데에 닿은 대: 밑변의 두 끝에서 간 선이 대의 줄 위의 한 점에서 만난다
      for (const { s: base, m } of mids.near(p, p)) {
        if (base === s || far(m, p) > near || far(base.a, base.b) > 0.5 * long || Math.abs(dot(u, unit(sub(base.b, base.a)))) > 0.1) continue;
        const from = (c: Vec2): { s: T; p: Vec2; q: Vec2 }[] => [...ends.near(c, c)].filter((e) => e.s !== base && far(e.p, c) <= near);
        for (const x of from(base.a)) for (const y of from(base.b)) if (far(x.q, y.q) <= near && Math.abs(cross(u, sub(x.q, p))) <= near && ((l) => l > 0.03 * long && l < 0.5 * long)(dot(u, sub(p, x.q)))) return [base, x.s, y.s];
      }
      for (const { r, size } of heads.near(p, p)) {
        if (size > 0.5 * long) continue;
        const c = { x: (r[0]!.x + r[1]!.x + r[2]!.x) / 3, y: (r[0]!.y + r[1]!.y + r[2]!.y) / 3 };
        // 세모의 꼭짓점이나 밑변의 가운데가 대의 끝이고, 세모는 대의 줄 위에 놓였다
        if (Math.abs(cross(u, sub(c, p))) < 0.1 * size && far(c, p) < 0.8 * size && r.some((k) => Math.abs(cross(u, sub(k, p))) < 0.1 * size)) return [];
      }
      return null;
    };
    const [at, bt] = [tip(s.a, s.b), tip(s.b, s.a)];
    if (!at === !bt) continue;
    out.push(at ? { a: s.b, b: s.a, own: [s, ...at] } : { a: s.a, b: s.b, own: [s, ...bt!] });
  }
  return out;
}
