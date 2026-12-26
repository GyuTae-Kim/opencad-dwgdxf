/**
 * 지시선으로 끌어낸 굵기(RUNQTY — 805차): 글에서 떨어진 관을 화살로 가리킨 것을 읽는다. 지시선 객체(LEADER · MULTILEADER)는 글마다 끝점(Label.tips)이 있고, 선으로 그린 것은 여기서 찾는다.
 * 정한 것이다
 *  - 글의 옆이나 밑에서 시작해 넷까지 이어진 선이고, 갈라지지 않는다. 글의 밑줄(받침)이 있거나, 비스듬하거나, 끝에 화살의 짧은 선이 있어야 한다: 그렇지 않은 곧은 선은 글의 곁에서 끝난 다른 선이다
 *  - 받침은 글보다 많이 길지 않다. 길면 그 글이 붙은 관이다. 나뉘어 그린 것은 한 줄로 이어진 만큼을 함께 잰다(810차)
 *  - 글 쪽의 끝은 아무것에도 이어지지 않는다. 같은 도면층의 선이나 호가 이어지면 짧은 관에 굵기를 적은 것이다(810차)
 */
import type { Vec2 } from '../../core/model';
import { Grid, boxGap, cross, dot, far, sub, unit } from './plane';

/** 이어진 끝(mm) */
const TOUCH = 5;

export interface Stick {
  p: Vec2;
  q: Vec2;
  layer: string;
}
export interface Said {
  ring: readonly Vec2[];
  h: number;
  /** 읽는 방향 */
  u: Vec2;
}

/** 찾은 지시선 */
export interface Lead {
  at: Vec2;
  layer: string;
  /** 글에서 끝까지의 선들과 화살의 짧은 선들(sticks의 차례) */
  path: number[];
  barbs: number[];
  /** 글의 밑줄(받침)이 있는지, 비스듬한 데가 있는지 */
  under: boolean;
  slant: boolean;
}
/** 글마다 선으로 그린 지시선의 끝을 찾는다. loose = 옆에서 곧게 간 선 하나도 지시선으로 본다(셀 선이 아님을 알 때). bows = 굽은 선들의 끝: 여기에 이어진 것은 지시선이 아니다 */
export function leadFinder(sticks: readonly Stick[], h: number, loose: boolean, bows: readonly { c: Vec2; layer: string }[] = []): (w: Said) => Lead | null {
  const ends = new Grid<{ i: number; end: 0 | 1; c: Vec2 }>(Math.max(20, 2 * h));
  sticks.forEach((s, i) => ([s.p, s.q] as const).forEach((c, end) => ends.put({ i, end: end as 0 | 1, c }, c, c)));
  const turns = new Grid<{ c: Vec2; layer: string }>(Math.max(20, 2 * h));
  for (const b of bows) turns.put(b, b.c, b.c);
  const long = (i: number): number => far(sticks[i]!.p, sticks[i]!.q);
  /** 그 끝에 이어진 같은 도면층의 선들 */
  const next = (i: number, c: Vec2): { i: number; end: 0 | 1 }[] => [...ends.near(c, c)].filter((o) => o.i !== i && sticks[o.i]!.layer === sticks[i]!.layer && far(o.c, c) <= TOUCH);
  const bowed = (i: number, c: Vec2): boolean => [...turns.near(c, c)].some((b) => b.layer === sticks[i]!.layer && far(b.c, c) <= TOUCH);
  return (w) => {
    if (w.ring.length < 4) return null;
    const [a, b, , d] = w.ring as [Vec2, Vec2, Vec2, Vec2];
    const [wide, tall] = [far(a, b), far(a, d)];
    const up = unit(sub(d, a));
    const near = (c: Vec2): number => boxGap(w.ring, c, c);
    const tips: Lead[] = [];
    const seen = new Set<number>();
    for (const x of ends.near(a, w.ring[2]!)) {
      if (seen.has(x.i) || near(x.c) > 0.8 * w.h) continue;
      const s = sticks[x.i]!;
      const len = long(x.i);
      if (len < 1.2 * w.h) continue;
      seen.add(x.i);
      const dir = unit(sub(s.q, s.p));
      const flat = Math.abs(cross(w.u, dir)) < 0.1;
      // 글의 가로 폭과 겹친 만큼과, 글의 밑에서 떨어진 거리
      const [t0, t1] = [dot(w.u, sub(s.p, a)), dot(w.u, sub(s.q, a))].sort((m, n) => m - n) as [number, number];
      const over = Math.min(t1, wide) - Math.max(t0, 0);
      const v = dot(up, sub(x.c, a));
      const under = flat && over > 0.5 * wide;
      if (under && (len > wide + 4 * w.h || v > 0.5 * tall)) continue;
      if (flat && !under && over > 0.2 * wide) continue;
      /** 글 쪽의 끝이 다른 선에 이어졌는지. 글의 한쪽에만 걸친 짧은 받침은 지시선의 것이다 */
      const tied = (c: Vec2): boolean =>
        bowed(x.i, c) ||
        next(x.i, c).some((o) => {
          const n = sticks[o.i]!;
          const rest = o.end ? n.p : n.q;
          return under || Math.abs(cross(w.u, unit(sub(n.q, n.p)))) >= 0.1 || long(o.i) > wide + 4 * w.h || near(rest) > 0.8 * w.h || next(o.i, rest).length > 0 || bowed(o.i, rest);
        });
      for (const leave of under ? ([0, 1] as const) : ([x.end ? 0 : 1] as const)) {
        if (tied(leave ? s.p : s.q)) continue;
        const path = [x.i];
        let [at, slant, ok] = [leave ? s.q : s.p, !flat && Math.abs(dot(w.u, dir)) > 0.17, true];
        let barbs: number[] = [];
        /** 첫 선과 한 줄로 이어진 길이. 꺾이면 더하지 않는다 */
        let [straight, still] = [len, flat];
        for (;;) {
          const joined = [...ends.near(at, at)].filter((o) => !path.includes(o.i) && sticks[o.i]!.layer === s.layer && far(o.c, at) <= TOUCH);
          barbs = joined.filter((o) => long(o.i) < w.h).map((o) => o.i);
          const next = joined.filter((o) => long(o.i) >= w.h);
          if (!next.length) break;
          if (next.length > 1 || path.length === 4) {
            ok = false;
            break;
          }
          const n = sticks[next[0]!.i]!;
          const turn = unit(sub(n.q, n.p));
          slant ||= Math.abs(cross(w.u, turn)) > 0.17 && Math.abs(dot(w.u, turn)) > 0.17;
          still &&= Math.abs(cross(dir, turn)) < 0.02;
          if (still && (straight += long(next[0]!.i)) > wide + 4 * w.h) {
            ok = false;
            break;
          }
          path.push(next[0]!.i);
          at = next[0]!.end ? n.p : n.q;
        }
        if (ok && !bowed(x.i, at) && (path.length > 1 || !under) && (under || slant || barbs.length > 0 || path.length > 1 || (loose && flat)) && near(at) > w.h) tips.push({ at, layer: s.layer, path, barbs, under, slant });
      }
    }
    // 가리키는 데가 둘이면 어느 것인지 모른다
    return tips.length && tips.every((t) => far(t.at, tips[0]!.at) <= TOUCH) ? tips[0]! : null;
  };
}
