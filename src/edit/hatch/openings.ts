/**
 * 벽 끝 사이의 열린 자리를 어림해 막는 길(방 면적표 — 778차). AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다.
 * HATCH의 간격 공차(graph.ts bridgeGaps)는 매달린 끝점만 가까운 차례로 잇는다. 평면도의 벽은 두 줄이고 문 옆에서 마구리로 닫혀 있어 매달린 끝이
 * 없고, 문이 붙은 벽이 곧장 만나는 옆벽에는 이을 끝점도 없다. 여기서는 벽이 끝난 자리를 찾아 그 벽을 곧게 늘인다.
 *
 *  - 벽 끝: 매달린 선의 끝과, 나란한 두 줄이 짧은 마구리로 끝난 자리의 두 구석(마구리의 길이 ≤ cap). 끝을 지나 곧게 이어지는 것이 있으면 끝이 아니다
 *  - 막는 차례: ① 마주 본 두 끝(저마다 곧게 늘인 방향에서 15° 안)을 짧은 것부터 하나씩 짝짓고, 두 줄 벽이면 다른 줄도 잇는다
 *    ② 남은 끝은 늘여서 처음 만나는 것까지, 늘인 두 끝이 모서리에서 만나면 그 모서리까지. 길이가 모두 한도 안일 때만
 *    ③ 어림하는 한도(near, 1.3 m)보다 긴 자리는 벽 끝이 확실할 때만(789차): 두 벽 끝이 한 줄에서 마주 보거나, 벽의 끝을 늘여 옆벽을 만날 때.
 *    가구 · 창의 네모 · 기둥도 벽 끝과 그림이 같아, 틈을 넓게 넣으면 거기서 건너편 벽까지 방을 가로질러 막았다. 아래에서 말하는 한도는 모두 near까지다
 *  - 열린 문짝은 벽 끝이 아니다: 두 줄 벽의 끝에 달렸거나, 막을 자리에 붙어 그 자리보다 길지 않고(1.15배) 다른 쪽을 보는 것은 늘이지 않는다.
 *    문이 도는 호와 그 호가 닿은 문짝의 끝도 늘이지 않는다(789차).
 *    짧게 삐져나온 꼬리(한도의 1/20)도 벽 끝으로 보지 않는다. 한도의 두 배와 cap의 세 배보다 긴 것은 문짝이 아니라 벽이다.
 *    마구리 없이 나란히 끝난 두 줄은 짧아도 벽이고, 앞의 자리의 반만 한 것은 건너편에 다른 짝이나 벽 끝이 있을 때만 문짝(두 짝 문)이다
 *  - 방을 가르지 않는 것은 막지 않는다: 막은 자리의 건너편이 좁고(한도의 제곱보다 작거나, 두 배까지는 둘레의 많은 몫이 막음이다) 다시 이 방으로
 *    이어지면(기둥과 벽 사이, 방 안에 선 칸막이의 문), 또는 방 안에 따로 선 도형의 오목한 자리면 그 막음을 버리고 다시 찾는다. 기둥 뒤처럼 막음으로
 *    둘러싸인 아주 좁은 자리(한도 × cap)를 눌러도 같다. 벽을 가로질러 이은 막음은 벽의 이쪽과 저쪽을 따로 본다
 *
 * 좌표는 누른 자리를 원점으로 옮긴 것이다(측량 좌표에서도 끝자리가 흔들리지 않게)
 */
import type { Vec2 } from '../../core/model';
import { type BoxTree, boxTree, climb } from '../pdfsnap';
import { type DetectResult, regionAmong, toleranceOf } from './boundary';
import { type ConicCurve, type Curve, pieceToCurve } from './curves';
import { type Graph, arrange, signedArea } from './graph';
import { COS15, cross, dot, minus, threadsOf, unit } from './jambs';

export interface Closing {
  /** 이보다 긴 자리는 막지 않는다 */
  limit: number;
  /** 이 길이까지는 어림해 막고, 더 긴 자리는 벽 끝이 확실할 때만 막는다. 없으면 limit까지 어림한다 */
  near?: number;
  /** 두 줄 벽으로 보는 가장 두꺼운 벽 */
  cap: number;
  /** 곡선을 모두 모은 네모의 반: 그 밖의 끝은 이어진 것을 모른다 */
  reach: number;
}

/** 막은 자리 하나: 두 끝(모서리에서 만났으면 세 점) */
export type Opening = Vec2[];

interface Tip {
  p: Vec2;
  /** 문틀이나 문짝의 두께를 더하기 전의 자리 */
  base: Vec2;
  /** 벽이 뻗던 방향(길이 1) */
  u: Vec2;
  /** 두 줄 벽이면 다른 줄의 끝 */
  mate: Tip | null;
  /** 이 끝에서 벽 쪽으로 곧게 이어진 길이와 그 다른 끝, 거기서 곧게 더 이어지는지(가로지르는 것이 있는 자리). foot·span은 가로지르는 것을 지나 다 이은 끝과 길이 */
  len: number;
  root: Vec2;
  foot: Vec2;
  span: number;
  on: boolean;
  /** 이 끝에 달린 열린 문짝의 길이(한 줄 벽). 막을 자리의 폭과 맞을 때만 벽 끝이다 */
  leaf: number;
  /** 마구리 없이 끝난 두 줄 벽의 한 줄: 짧아도 문짝이 아니다 */
  bare: boolean;
  /** 벽 끝인지 얼마나 아는지. no는 벽 끝에 넣지 않고, 나머지는 긴 자리를 막을 때만 가른다 */
  is: Sort;
  /** 이 끝이 든 벽 토막의 건너편 끝(토막이 거기서도 끊겼을 때) */
  back: Vec2 | null;
  /** 네모면 벽의 면이나 건너편 끝까지의 길이 */
  deep: number;
  used: boolean;
  /** 이 끝의 꼭짓점과 거기 닿은 조각, 다른 것이 닿지 않고 떠 있는지 */
  v: number;
  i: number;
  free: boolean;
}

/**
 * wall = 벽이 끝난 자리. 두 줄이 다른 벽으로 이어진다
 * pier = 양쪽이 다 끊긴 토막: 두 자리 사이의 벽이거나 따로 선 기둥 · 가구다
 * stub = 벽의 면에서 네모로 나온 것: 벽의 면을 끊지 않고 붙여 그은 벽이거나 붙박이 가구다. 두께보다 짧게 나온 덧기둥과 한 줄로 휜 것도 그렇다
 * no = 문이 도는 호이거나, 그 호가 닿은 문짝의 끝이다
 */
type Sort = 'wall' | 'pier' | 'stub' | 'no';

interface Chord {
  pts: Opening;
  curves: Curve[];
  /** 일부를 버리고 남은 조각이면 처음의 막음 */
  of?: Chord;
}

const COS30 = Math.cos(Math.PI / 6);
const along = (p: Vec2, u: Vec2, d: number): Vec2 => ({ x: p.x + u.x * d, y: p.y + u.y * d });
const apart = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.y - b.y);

/** 점들의 나무와, 한 점에서 d 안의 네모에 드는 것 */
function pointsNear(pts: readonly Vec2[]): (p: Vec2, d: number) => number[] {
  const tree: BoxTree = boxTree(pts.length, (i) => ({ minX: pts[i]!.x, minY: pts[i]!.y, maxX: pts[i]!.x, maxY: pts[i]!.y }));
  return (p, d) => climb(tree, (x0, y0, x1, y1) => x0 <= p.x + d && x1 >= p.x - d && y0 <= p.y + d && y1 >= p.y - d, Infinity)!;
}

/** 이보다 얇은 것은 벽이 아니라 문짝이나 문틀이고, 이보다 짧은 것은 삐져나온 꼬리다 */
const thinOf = ({ limit, cap }: Pick<Closing, 'limit' | 'cap'>): number => Math.max(limit / 20, cap / 8);
/** 이보다 긴 것은 문짝이 아니다 */
const leafOf = ({ limit, cap }: Pick<Closing, 'limit' | 'cap'>): number => Math.max(2 * limit, 3 * cap);

/** 어림하는 한도로 좁힌 것: 문짝 · 문틀 · 벽 두께를 가르는 자는 막을 틈을 넓게 넣어도 커지지 않는다 */
const tighter = (how: Closing): Closing => ({ ...how, limit: Math.min(how.limit, how.near ?? how.limit) });

/** 배치에서 벽 끝들 */
function tipsOf(g: Graph, how: Closing): Tip[] {
  const { cap, reach } = how;
  const thin = thinOf(how);
  const { at, ends, tails: tail, other, of, past, straight } = threadsOf(g, thin);
  const seen = (v: number): boolean => Math.abs(g.vx[v]!) <= reach && Math.abs(g.vy[v]!) <= reach;
  const tips: Tip[] = [];
  /** 얇은 네모의 긴 변에서 찾은 짝과, 네모의 다른 긴 변의 두 귀 */
  const flat: { tips: [Tip, Tip]; back: [Vec2, Vec2] }[] = [];
  /** 조각 i를 v에서 따라간 곧은 선: 나뉘어 그려진 것은 하나로 본다 */
  const whole = (i: number, v: number, past = false): { len: number; end: number; last: number; on: boolean } => {
    let [len, end, last] = [g.pieces[i]!.len, other(i, v), i];
    // 원은 접선으로 이어져 제자리로 돌아온다: 거기서 그친다(798차 — 둥근 기둥이 있는 방에서 끝없이 돌았다)
    for (let k = straight(i, end); k !== undefined && k !== i; k = straight(k, end)) {
      if (!past && of(end).length > 2) return { len, end, last, on: true };
      len += g.pieces[k]!.len;
      [end, last] = [other(k, end), k];
    }
    return { len, end, last, on: false };
  };
  const slim = (i: number, v: number): boolean => g.pieces[i]!.len <= thin && whole(i, v).len <= thin;
  /** 문틀이나 문짝의 두께가 벽 끝에 덧붙었으면 그 끝까지 */
  const tipAt = (v: number, u: Vec2): Vec2 => {
    const i = of(v).find((k) => slim(k, v) && ((q) => !!q && -dot(q, u) > COS15)(past(k, v)));
    return at(i === undefined ? v : whole(i, v).end);
  };
  /** v에서 시작한 조각 i의 다른 끝이 떠 있거나 얇은 네모의 끝인지: 문짝의 꼴. 벽 끝에 덧붙은 문틀의 끝은 아니다(거기서 꺾인 변은 벽 두께만큼 길다) */
  const hangs = (i: number, v: number): boolean => {
    const { end, last } = whole(i, v, true);
    const at = of(end);
    if (at.length !== 2) return at.length === 1;
    const k = at[at[0] === last ? 1 : 0]!;
    if (!slim(k, end)) return false;
    // 얇은 네모면 두께만큼 가서 되돌아온다. 그대로 나아가면 구석 가까이에서 끊긴 벽이다
    const { end: far, last: side } = whole(k, end);
    const u = past(last, end);
    const next = of(far).filter((r) => r !== side);
    return !u || !next.length || next.some((r) => ((q) => !!q && dot(q, u) > COS15)(past(r, far)));
  };
  const bare = bareEnds();
  const loose = (i: number, v: number): boolean => !bare.has(whole(i, v, true).end) && hangs(i, v);
  /**
   * 마구리 없이 끝난 두 줄 벽의 끝들과 거기 닿은 벽의 조각: 벽 두께만큼 떨어진 다른 줄이 나란히 같은 데서 끝난다. 한 줄의 끝에는 문짝이 달려 있어도 된다.
   * 두 문 사이의 좁은 벽 조각 양쪽에서 나란히 열린 두 문짝은 아니다: 그 뿌리를 잇는 선이 두 뿌리에서 끝난다
   */
  function bareEnds(): Map<number, number> {
    const list: { v: number; i: number; u: Vec2; free: boolean }[] = [];
    for (let v = 0; v < ends.length; v++) {
      const own = of(v);
      if (!own.length || own.length > 2 || !seen(v)) continue;
      own.forEach((i, k) => {
        const u = own.length === 1 || hangs(own[1 - k]!, v) ? past(i, v) : null;
        if (u) list.push({ v, i, u, free: own.length === 1 });
      });
    }
    const near = pointsNear(list.map((q) => at(q.v)));
    const pier = (a: number, b: number): boolean => of(a).some((k) => whole(k, a, true).end === b && straight(k, a) === undefined);
    const twin = ({ v, i, u, free }: (typeof list)[number]): boolean =>
      near(at(v), cap + thin).some((n) => {
        const q = list[n]!;
        const e = minus(at(q.v), at(v));
        const wide = Math.abs(cross(e, u));
        return (free || q.free) && q.v !== v && dot(q.u, u) > COS15 && wide > thin && wide <= cap && Math.abs(dot(e, u)) <= thin / 5 && !pier(whole(i, v, true).end, whole(q.i, q.v, true).end);
      });
    return new Map(list.filter(twin).map((q) => [q.v, q.i]));
  }
  const bent = (i: number): boolean => g.curves[g.pieces[i]!.curve]!.kind === 'conic';
  /** 조각 i가 v에서 다른 줄에 닿은 호이거나, 뿌리 쪽을 중심으로 도는 호를 만나는 문짝인지. 벽 끝에 닿은 문의 호는 앞의 자리 쪽을 중심으로 돈다 */
  const swings = (i: number, v: number, u: Vec2, leaf: number): boolean =>
    (leaf > 0 && bent(i)) ||
    of(v).some((k) => {
      const c = g.curves[g.pieces[k]!.curve]!;
      const w = k !== i && c.kind === 'conic' ? unit(minus(c.c, at(v))) : null;
      return !!w && dot(w, u) < -COS15;
    });
  /** 조각 i가 v에 경첩이 있는 문짝인지: 다른 끝에 닿은 호가 v를 중심으로 돈다 */
  const hinged = (i: number, v: number): boolean =>
    of(whole(i, v, true).end).some((k) => {
      const c = g.curves[g.pieces[k]!.curve]!;
      return k !== i && c.kind === 'conic' && apart(c.c, at(v)) <= thin;
    });
  const make = (i: number, v: number, u: Vec2, leaf: number): Tip => {
    const { len, end, on } = whole(i, v);
    const all = whole(i, v, true);
    return { p: tipAt(v, u), base: at(v), u, mate: null, len, root: at(end), foot: at(all.end), span: all.len, on, leaf, bare: bare.get(v) === i, is: swings(i, v, u, leaf) ? 'no' : bent(i) ? 'stub' : 'wall', back: of(all.end).length === 1 ? at(all.end) : null, deep: all.len, used: false, v, i, free: of(v).length === 1 };
  };
  for (let v = 0; v < ends.length; v++) {
    if (!seen(v)) continue;
    const all = of(v);
    const own = all.length > 2 ? all.filter((i) => !slim(i, v)) : all;
    const put = (i: number, leaf: number): void => {
      const u = past(i, v);
      if (u) tips.push(make(i, v, u, leaf));
    };
    if (all.length === 1) put(all[0]!, 0);
    // 한 줄 벽의 끝에 열린 문짝(선 하나나 얇은 네모)이 달렸다. 문짝은 다른 문짝과 겹칠 수 있어 가로지르는 것을 지나 끝까지 본다
    else if (own.length === 2)
      for (const [i, q] of [own, [own[1]!, own[0]!]] as [number, number][]) {
        const [u, w] = [past(i, v), past(q, v)];
        if (u && w && Math.abs(dot(u, w)) < COS15 && (all.length > 2 || (whole(q, v, true).end !== v && loose(q, v) && (!slim(i, v) || of(whole(q, v, true).end).length === 1)))) put(i, whole(q, v, true).len);
      }
  }
  /** 벽 끝을 막은 선(jambs.ts)이 닿은 자리인지 */
  const shut = (v: number): boolean => of(v).some((i) => !!g.curves[g.pieces[i]!.curve]!.bridge);
  /** 한 벽의 두 줄일 수 있는지: 직선끼리이거나, 같은 중심을 도는 호끼리. 문이 도는 호는 그 곁의 줄과 짝이 되지 않는다 */
  const alike = (a: number, b: number): boolean => {
    const [p, q] = [g.curves[g.pieces[a]!.curve]!, g.curves[g.pieces[b]!.curve]!];
    return p.kind === q.kind && (p.kind !== 'conic' || q.kind !== 'conic' || apart(p.c, q.c) <= thin);
  };
  /** 이보다 길게 뻗은 두 줄은 가구가 아니라 벽이다(6 m쯤). 긴 벽을 끝까지 따라가지 않는다 */
  const long = 12 * cap;
  /** 두 줄이 건너편에서도 가로지르는 선으로 막혔으면 네모다. 그 선이 두 줄 밖으로 양쪽 다 뻗으면 벽의 면이다(한쪽만이면 거기 달린 문짝일 수 있다) */
  function boxed(a: number, A: number, b: number, B: number): { is: Sort; a: number; b: number; d: number } | null {
    const chain = (i: number, v: number): { v: number; d: number }[] => {
      const out: { v: number; d: number }[] = [];
      for (let [k, p, d] = [i as number | undefined, v, 0]; k !== undefined && d <= long; k = straight(k, p)) {
        d += g.pieces[k]!.len;
        p = other(k, p);
        out.push({ v: p, d });
      }
      return out;
    };
    /** p에서 곧게 가서 q에 닿는 길. 끝이 조금 못 미친 것도 닿은 것이다 */
    const across = (p: number, q: number): Sort | null => {
      for (const k of of(p)) {
        let [i, v, len] = [k, other(k, p), g.pieces[k]!.len];
        for (let next = straight(i, v); v !== q && next !== undefined && len <= cap; next = straight(i, v)) [i, v, len] = [next, other(next, v), len + g.pieces[next]!.len];
        if (v === q || (straight(i, v) === undefined && apart(at(v), at(q)) <= thin)) return straight(k, p) === undefined || straight(i, v) === undefined ? 'pier' : 'stub';
      }
      return null;
    };
    const far = chain(b, B);
    for (const p of chain(a, A))
      for (const q of far) {
        const is = Math.abs(p.d - q.d) > thin ? null : (across(p.v, q.v) ?? across(q.v, p.v));
        if (is) return { is, a: p.v, b: q.v, d: p.d };
      }
    return null;
  }
  /**
   * A에서 B까지의 마구리와 네모(box)가 벽에 붙여 놓은 가구인지(790차): 한 줄은 벽의 면이라 마구리를 지나 짧게 이어지고(창이나 문의 끝까지),
   * 다른 줄의 두 귀에는 제 변 말고 아무것도 닿지 않았다. 문틀은 두 줄에 다 덧붙고, 문짝은 마구리를 지나 이어진다
   */
  const placed = (box: { a: number; b: number; d: number }, A: number, B: number, as: readonly number[], bs: readonly number[], u: Vec2): boolean => {
    // 끝이 어긋나 조금 삐져나온 것은 이어진 것이 아니다
    const on = (list: readonly number[], v: number): boolean => list.some((i) => slim(i, v) && whole(i, v).len > thin / 5 && ((q) => !!q && -dot(q, u) > COS30)(past(i, v)));
    const clear = (v: number): boolean => of(v).length === 2;
    return box.d > thin && ((on(bs, B) && clear(A) && clear(box.a)) || (on(as, A) && clear(B) && clear(box.b)));
  };
  /** A에서 B까지 곧은 마구리로 끝난 두 줄 */
  const capped = (A: number, B: number, w: Vec2, from: number, to: number, mid: readonly number[]): void => {
    const [as, bs] = [of(A).filter((i) => i !== from), of(B).filter((i) => i !== to)];
    // 마구리를 지나 곧게 이어지면 다른 벽의 면이다(T자로 만난 자리). 한쪽으로만 이어지면 벽 끝에 직각으로 열린 문짝일 수 있다
    const on = (list: readonly number[], v: number, d: Vec2): number[] => list.filter((i) => ((q) => !!q && -dot(q, d) > COS15)(past(i, v)));
    const [oa, ob] = [on(as, A, { x: -w.x, y: -w.y }), on(bs, B, w)];
    if ((oa.length && ob.length) || oa.some((i) => !slim(i, A) && !loose(i, A)) || ob.some((i) => !slim(i, B) && !loose(i, B))) return;
    for (const a of as)
      for (const b of bs) {
        const [ua, ub] = [past(a, A), past(b, B)];
        if (a === b || !ua || !ub || dot(ua, ub) < COS15 || Math.abs(dot(ua, w)) > 0.5 || !alike(a, b)) continue;
        const u = unit({ x: ua.x + ub.x, y: ua.y + ub.y })!;
        // 그 벽이 끝을 지나 이어진다. 문틀이나 문짝의 두께는 이어진 것이 아니다
        const goes = (list: readonly number[], v: number): boolean => list.some((i) => !slim(i, v) && ((q) => !!q && -dot(q, u) > COS30)(past(i, v)));
        if (goes(as, A) || goes(bs, B) || mid.some((v) => goes(of(v), v))) continue;
        const box = boxed(a, A, b, B);
        if (box && placed(box, A, B, as, bs, u)) continue;
        const [ta, tb] = [make(a, A, u, 0), make(b, B, u, 0)];
        // 벽과 나란히 열린 문짝. 문짝이 더 길 수도 있다(벽이 곧 다른 문에서 끝났다)
        const [la, lb] = [loose(a, A), loose(b, B)];
        const [short, long] = ta.len < tb.len ? [ta, tb] : [tb, ta];
        const door = la && lb ? short : la ? ta : lb ? tb : null;
        if (door && door.len > thin && short.len < 0.9 * long.len && door.len <= leafOf(how)) continue;
        [ta.mate, tb.mate] = [tb, ta];
        // 벽 끝을 막은 선이 뒤를 닫은 것은 짧은 벽 토막이다
        if (box && box.d <= thin && !shut(box.a) && !shut(box.b)) flat.push({ tips: [ta, tb], back: [at(box.a), at(box.b)] });
        // 짧은 벽의 양쪽에 단 두 문짝은 그 벽을 마구리로 둔 두꺼운 벽처럼 보인다
        const leaves = apart(at(A), at(B)) > thin && (hinged(a, A) || hinged(b, B));
        ta.is = tb.is = leaves ? 'no' : box ? box.is : Math.max(ta.span, tb.span) < apart(at(A), at(B)) || Math.min(ta.span, tb.span) <= thin ? 'stub' : 'wall';
        if (box) ta.deep = tb.deep = box.d;
        [ta.back, tb.back] = box?.is === 'pier' ? [at(box.a), at(box.b)] : [null, null];
        tips.push(ta, tb);
        return;
      }
  };
  g.pieces.forEach((c, k) => {
    if (c.len > cap || tail.has(k) || g.curves[c.curve]!.kind !== 'line') return;
    // 마구리가 여러 토막이면(나눠 그은 선, 벽 속의 마감선이 닿은 자리) 이어 본다. 앞뒤로 한 번씩만
    for (const [A, first] of [[c.va, c.vb], [c.vb, c.va]] as const) {
      const w = unit(minus(at(first), at(A)));
      if (!w || !seen(A)) continue;
      const mid: number[] = [];
      for (let [i, B, len] = [k as number | undefined, first, c.len]; i !== undefined && len <= cap && seen(B); ) {
        if (A < B) capped(A, B, w, k, i, mid);
        i = straight(i, B);
        if (i === undefined) break;
        mid.push(B);
        len += g.pieces[i]!.len;
        B = other(i, B);
      }
    }
  });
  // 얇은 네모의 긴 변은 벽 끝에 덧댄 문틀이거나 미서기 문짝 · 유리다(790차): 바로 뒤나 바로 앞에서 벽의 두 줄이 함께 끝나지 않으면 두꺼운 벽의 끝이 아니다
  if (flat.length) {
    const by = pointsNear(Array.from(g.vx, (_, v) => at(v)));
    const comes = (q: Vec2, u: Vec2): boolean => by(q, thin / 5).some((v) => of(v).some((i) => !slim(i, v) && ((e) => !!e && dot(e, u) > COS15)(past(i, v))));
    const out = new Set(flat.filter(({ tips: two, back }) => !back.every((q) => comes(q, two[0].u)) && !two.every((t) => comes(t.base, { x: -t.u.x, y: -t.u.y }))).flatMap((q) => q.tips));
    let n = 0;
    for (const t of tips) if (!out.has(t)) tips[n++] = t;
    tips.length = n;
  }
  // 한자리에서 한쪽을 보는 것은 하나만: 두꺼운 벽의 끝, 얇은 네모의 끝, 한 줄 벽의 끝 차례
  const rank = (t: Tip): number => (t.mate ? (apart(t.p, t.mate.p) > thin ? 0 : 1) : 2);
  tips.sort((a, b) => rank(a) - rank(b));
  const near = pointsNear(tips.map((t) => t.p));
  const kept = new Map<Tip, Tip>();
  tips.forEach((t, i) => {
    const first = near(t.p, thin / 50).filter((k) => k < i && dot(tips[k]!.u, t.u) > COS15).sort((a, b) => a - b)[0];
    kept.set(t, first === undefined ? t : kept.get(tips[first]!)!);
  });
  for (const t of tips) if (t.mate) t.mate = kept.get(t.mate)!;
  return tips.filter((t) => kept.get(t) === t && t.is !== 'no');
}

/**
 * 열린 문짝과 그 끝에서 시작하는 문이 도는 호의 곡선들(790차). 늘인 벽 끝은 여기서 그치지 않는다: 가구의 귀나 벽 끝을 문짝에 이으면 방의 귀가 잘린다.
 * 문턱도 경첩에서 호의 끝까지지만 그 끝은 벽에 닿아 있다. 호가 없으면 벽 끝에 달려 떠 있는 것(hung) 가운데 막을 자리만 한 것만
 */
function doorsIn(g: Graph, how: Closing, hung: Iterable<Tip>): Set<number> {
  const thin = thinOf(how);
  const { at, ends, of, other, past, straight } = threadsOf(g, thin);
  const out = new Set<number>();
  const pins: Vec2[] = [];
  const line = (i: number): boolean => g.curves[g.pieces[i]!.curve]!.kind === 'line';
  const slim = (i: number): boolean => g.pieces[i]!.len <= thin;
  /** v에서 조각 i를 따라간 곧은 선의 조각들과 끝. to를 만나면 거기까지: 직각으로 연 문짝은 벽 끝의 마구리로 이어진다 */
  const chain = (i: number, v: number, to?: Vec2): { all: number[]; end: number } => {
    const all = [i];
    let end = other(i, v);
    for (let k = straight(i, end); k !== undefined && all.length < g.pieces.length && !(to && apart(at(end), to) <= thin); k = straight(k, end)) {
      all.push(k);
      end = other(k, end);
    }
    return { all, end };
  };
  const add = (pieces: readonly number[]): void => pieces.forEach((i) => out.add(g.pieces[i]!.curve));
  /** 문짝의 끝 z에 닿은 두께와, 문짝(z에 닿은 조각 leaf)과 나란한 다른 긴 변. 직각으로 닿은 것은 문이 달린 벽이다 */
  const thick = (z: number, leaf: number): void => {
    const u = past(leaf, z);
    for (const i of of(z)) {
      if (!line(i) || !slim(i)) continue;
      const far = other(i, z);
      add([i]);
      for (const k of of(far)) if (k !== i && line(k) && !slim(k) && ((q) => !!q && !!u && dot(q, u) > COS15)(past(k, far))) add(chain(k, far).all);
    }
  };
  for (let z = 0; z < ends.length; z++) {
    const all = of(z);
    const long = all.filter((i) => !slim(i));
    const arc = long.find((i) => !line(i));
    const leaf = long.find(line);
    if (long.length !== 2 || all.length > 3 || arc === undefined || leaf === undefined) continue;
    const c = g.curves[g.pieces[arc]!.curve]!;
    if (c.kind !== 'conic') continue;
    const { all: run, end } = chain(leaf, z, c.c);
    if (apart(c.c, at(end)) > thin) continue;
    add([arc, ...run]);
    thick(z, leaf);
    pins.push(c.c);
  }
  // 호가 있는 문의 경첩에서 나온 다른 줄은 그 문이 달린 벽이다
  const pinned = pointsNear(pins);
  for (const t of hung) {
    if (t.len <= how.cap || t.len > 1.15 * how.limit || !(t.mate ? apart(t.p, t.mate.p) <= thin : t.free) || pinned(t.root, thin).length || pinned(t.foot, thin).length) continue;
    add(chain(t.i, t.v).all);
    thick(t.v, t.i);
  }
  return out;
}

/** 벽 끝에서 곧게 늘여 처음 만나는 것까지의 거리를 답하는 셈. limit 안에 없으면 Infinity. past = 가로놓였으면 지나가는 곡선들(문짝)과, 이 거리까지는 닿은 것으로 볼 틈(경첩이나 호의 끝이 벽에 조금 못 미친 것). 한 줄로 마주 보면 벽이다 */
function rays(g: Graph, limit: number, eps: number, past?: { doors: ReadonlySet<number>; slack: number }): (t: Pick<Tip, 'p' | 'u'>) => number {
  const tree = boxTree(g.pieces.length, (i) => g.pieces[i]!);
  return ({ p, u }) => {
    const q = along(p, u, limit);
    const [x0, y0, x1, y1] = [Math.min(p.x, q.x) - eps, Math.min(p.y, q.y) - eps, Math.max(p.x, q.x) + eps, Math.max(p.y, q.y) + eps];
    let best = Infinity;
    for (const i of climb(tree, (a, b, c, d) => a <= x1 && c >= x0 && b <= y1 && d >= y0, Infinity)!) {
      const { xs, ys, curve } = g.pieces[i]!;
      const door = past?.doors.has(curve);
      for (let k = 1; k < xs.length; k++) {
        const a = { x: xs[k - 1]! - p.x, y: ys[k - 1]! - p.y };
        const e = { x: xs[k]! - xs[k - 1]!, y: ys[k]! - ys[k - 1]! };
        const l = Math.hypot(e.x, e.y);
        const den = cross(u, e);
        if (Math.abs(den) <= 1e-9 * l) {
          // 나란한 것은 늘인 선 위에 있을 때 가까운 끝에서 만난다
          if (Math.abs(cross(a, u)) > 4 * eps) continue;
          for (const s of [dot(a, u), dot(a, u) + dot(e, u)]) if (s > 4 * eps) best = Math.min(best, s);
          continue;
        }
        const t = cross(a, u) / den;
        const s = cross(a, e) / den;
        const slop = (4 * eps) / l;
        if (s > 4 * eps && t >= -slop && t <= 1 + slop && !(door && s > past!.slack)) best = Math.min(best, s);
      }
    }
    return best <= limit * (1 + 1e-9) ? best : Infinity;
  };
}

/** 열린 자리를 막을 선들 */
function chordsOf(curves: Curve[], wide: Closing): Chord[] {
  const how = tighter(wide);
  const { limit } = how;
  const { size, eps } = toleranceOf(curves, { x: 0, y: 0 });
  const g = arrange(curves, { mergeTol: eps, sampleTol: size * 1e-4, gapTol: 0 });
  const tips = tipsOf(g, { ...how, reach: how.reach - wide.limit });
  const out: Chord[] = [];
  // 휜 것에 닿는 자리는 꺾은선의 오차만큼 넘겨 그어야 곡선과 만난다. 남는 꼬리는 배치가 지운다
  const over = size * 2e-4;
  const put = (pts: Opening, reachOver = 0): void => {
    const made = pts.slice(1).flatMap((b, i) => {
      const a = pts[i]!;
      const u = reachOver ? unit(minus(b, a)) : null;
      const c = pieceToCurve({ k: 'line', a, b: u ? along(b, u, reachOver) : b });
      return c ? [Object.assign(c, { bridge: true })] : [];
    });
    if (made.length) out.push({ pts, curves: made });
  };

  // 한 줄 벽의 끝에 달린 선이 그 앞의 열린 자리만 하면(두 짝이면 반), 그 자리가 한도보다 넓어 막지 않아도 문짝이다
  const longest = leafOf(how);
  const thin = thinOf(how);
  const ahead = rays(g, 2.5 * longest, eps);
  /** 달린 선이 앞의 자리와 맞지 않는 정도 */
  const off = new Map<Tip, number>();
  const bases = pointsNear(tips.map((t) => t.base));
  const roots = pointsNear(tips.map((t) => t.root));
  /** 두 짝 문의 건너편: 마주 보는 벽 끝이나 거기 달린 문짝이 있다. 민벽 앞이면 반만 한 문짝은 벽 토막이다 */
  const twoLeaves = (t: Tip, d: number): boolean => {
    const q = along(t.p, t.u, d);
    return bases(q, thin).some((k) => dot(tips[k]!.u, t.u) < -COS15) || roots(q, thin).some((k) => Math.abs(dot(tips[k]!.u, t.u)) < COS15 && tips[k]!.len <= longest);
  };
  for (const t of tips) {
    const d = t.leaf && t.leaf <= longest ? ahead(t) : 0;
    const miss = Math.min(...(d && twoLeaves(t, d) ? [1, 2] : [1]).map((n) => Math.abs(Math.log((n * t.leaf) / d))));
    // 한도보다 넓은 자리와는 우연히 맞기 쉽다: 한도 안의 자리와 맞는 쪽이 먼저다
    if (d && miss <= Math.log(1.15)) off.set(t, miss + (d > limit ? 1 : 0));
  }
  // 직각으로 만난 두 선은 어느 쪽이 벽인지 둘 다로 읽힌다: 더 잘 맞는 쪽만 남긴다
  const fit = [...off.keys()];
  const same = pointsNear(fit.map((t) => t.base));
  const hinges = fit.filter((t) => same(t.base, thin).every((k) => off.get(fit[k]!)! >= off.get(t)!));
  const doors = pointsNear(hinges.map((t) => t.base));
  /** 얇은 네모의 끝 */
  const slim = (t: Tip): boolean => !!t.mate && apart(t.p, t.mate.p) <= thin;
  const walls = tips.filter((t) => t.mate && !slim(t));
  const jambs = pointsNear(walls.map((t) => t.p));
  /** 두꺼운 벽이나 문짝이 달린 한 줄 벽의 끝에 달려 다른 쪽을 보는 것 */
  const hung = (t: Tip): boolean =>
    (!t.mate || slim(t)) &&
    !t.bare &&
    // 문짝의 선이 벽 끝의 마구리와 한 줄로 이어지면 다 이은 길이는 벽 두께만큼 길다
    (t.span - t.len <= how.cap ? t.len : t.span) <= longest &&
    // 한도에 견주어 거의 닿은 것은 잘못 그은 벽이다
    ahead(t) > 0.05 * limit &&
    [t.root, t.foot, t.p].some(
      (r) => jambs(r, thin).some((k) => Math.abs(dot(walls[k]!.u, t.u)) < COS15) || doors(r, thin).some((k) => Math.abs(dot(hinges[k]!.u, t.u)) < COS15),
    );
  const doorsOf = new Set(tips.filter(hung));

  // ① 마주 본 두 끝
  const near = pointsNear(tips.map((t) => t.p));
  /** 달린 문짝이 이 폭의 문에 맞는지 */
  const fits = ({ leaf }: Tip, d: number): boolean => !leaf || (leaf >= 0.4 * d && leaf <= 1.15 * d);
  const conic = (t: Tip): ConicCurve | null => ((c) => (c.kind === 'conic' ? c : null))(g.curves[g.pieces[t.i]!.curve]!);
  const sameRound = (a: Tip, b: Tip): boolean => {
    const [p, q] = [a.is === 'no' ? null : conic(a), b.is === 'no' ? null : conic(b)];
    // 어느 축으로 적었든 같은 타원이면 두 축의 제곱의 합(행렬)이 같다
    const form = ({ u, ratio: k }: ConicCurve): number[] => [u.x * u.x + u.y * u.y * k * k, u.x * u.y * (1 - k * k), u.y * u.y + u.x * u.x * k * k];
    const [f, h] = [p && form(p), q && form(q)];
    return !!p && !!q && apart(p.c, q.c) <= thin / 5 && f!.every((x, i) => Math.abs(x - h![i]!) <= (thin / 2.5) * Math.sqrt(f![0]! + f![2]!));
  };
  const pairs: { a: Tip; b: Tip; cost: number }[] = [];
  tips.forEach((a, i) => {
    if (doorsOf.has(a)) return;
    for (const j of near(a.p, limit)) {
      const b = tips[j]!;
      const d = apart(a.p, b.p);
      if (j <= i || doorsOf.has(b) || a.mate === b || !(d > eps) || d > limit * (1 + 1e-9) || dot(a.u, b.u) > 0.5 || !fits(a, d) || !fits(b, d)) continue;
      const e = { x: (b.p.x - a.p.x) / d, y: (b.p.y - a.p.y) / d };
      // 한 동그라미나 타원에 놓인 두 끝은 휜 벽 하나가 끊긴 것이다(809차): 굽은 만큼 저마다 더 돌아선다
      const one = sameRound(a, b);
      // 거의 닿은 두 끝은 어느 쪽을 보든 잇는다
      if (d > limit * 0.02 && ((c) => dot(a.u, e) < c || dot(b.u, e) > -c)(one ? 0.5 : COS15)) continue;
      // 벽의 면에서 나온 네모(가구나 덧기둥)는 한 줄에서 마주 볼 때만 잇는다(790차): 어긋난 벽 끝과 비스듬히 이으면 방의 귀가 잘린다
      if (!one && (a.is === 'stub' || b.is === 'stub') && Math.max(Math.abs(cross(a.u, e)), Math.abs(cross(b.u, e))) * d > thin) continue;
      // 두 끝의 어긋남 가운데 큰 쪽으로 견준다: 휜 두 줄 벽에서는 한쪽만 보면 안쪽 줄이 바깥 줄과 엇갈려 짝지어진다
      pairs.push({ a, b, cost: d + 2 * d * Math.max(Math.abs(cross(a.u, e)), Math.abs(cross(b.u, e))) });
    }
  });
  pairs.sort((x, y) => x.cost - y.cost);
  const joined: [Tip, Tip][] = [];
  const join = (a: Tip, b: Tip, pts = [a.p, b.p]): void => {
    [a.used, b.used] = [true, true];
    joined.push([a, b]);
    put(pts);
  };
  /**
   * a와 b를 이은 두 줄 벽의 다른 줄. 두께가 다르면(구석에 남은 토막도 그렇다) 얇은 벽의 줄을 곧게 늘여 두꺼운 벽의 마구리에 닿게 한다(789차): 비스듬히 이으면
   * 방의 귀가 잘린다
   */
  const other = (a: Tip, b: Tip, most = Infinity): void => {
    const [c, d] = [a.mate, b.mate];
    if (!c || !d || c.used || d.used || apart(c.p, d.p) > most) return;
    const [v, w] = [minus(c.p, a.p), minus(d.p, b.p)];
    const [thinner, base, o] = apart(a.p, c.p) <= apart(b.p, d.p) ? [c, a, b] : [d, b, a];
    const flat = Math.abs(cross(base.u, minus(o.p, base.p))) <= thin / 5 && dot(v, w) > 0 && Math.abs(Math.hypot(v.x, v.y) - Math.hypot(w.x, w.y)) > thin / 5;
    const to = along(thinner.p, base.u, dot(minus(o.p, thinner.p), base.u));
    join(c, d, flat ? [thinner.p, to] : [c.p, d.p]);
  };
  for (const { a, b } of pairs) {
    if (a.used || b.used) continue;
    join(a, b);
    other(a, b, 1.5 * limit);
  }

  // ② 곧게 늘인 끝
  const left = tips.filter((t) => !t.used);
  // 두 줄 벽의 두 끝은 문틀의 두께나 비스듬한 옆벽만큼 다르게 닿는다: 가까운 쪽이 한도 안이면 된다
  const swung = { doors: doorsIn(g, how, doorsOf), slack: thin };
  const hit = rays(g, limit + how.cap, eps, swung);
  const far = new Map(left.map((t) => [t, hit(t)]));
  const ways: { tips: Tip[]; pts: Opening[]; cost: number }[] = [];
  for (const t of left) {
    const pair = t.mate && !t.mate.used ? [t, t.mate] : [t];
    if (pair.length > 1 && left.indexOf(t) > left.indexOf(t.mate!)) continue;
    const [cost, most] = [Math.min, Math.max].map((of) => of(...pair.map((q) => far.get(q)!))) as [number, number];
    if (cost <= limit * (1 + 1e-9) && most <= cost + how.cap && fits(t, cost)) ways.push({ tips: pair, pts: pair.map((q) => [q.p, along(q.p, q.u, far.get(q)!)]), cost });
  }
  const free = left.filter((t) => !t.mate && !t.leaf);
  const close = pointsNear(free.map((t) => t.p));
  free.forEach((a, i) => {
    for (const j of close(a.p, limit)) {
      const b = free[j]!;
      const den = cross(a.u, b.u);
      if (j <= i || Math.abs(den) < Math.sin(Math.PI / 12)) continue;
      const v = minus(b.p, a.p);
      const [s, t] = [cross(v, b.u) / den, cross(v, a.u) / den];
      if (s < 0 || t < 0 || s + t > limit * (1 + 1e-9) || s > far.get(a)! + 4 * eps || t > far.get(b)! + 4 * eps) continue;
      const x = along(a.p, a.u, s);
      ways.push({ tips: [a, b], pts: [[a.p, x, b.p]], cost: s + t });
    }
  });
  ways.sort((x, y) => x.cost - y.cost);
  // 열린 문짝: 막을 자리의 한쪽에 붙어 다른 쪽을 본다
  const spans = [...out.map((c) => ({ of: [] as Tip[], pts: c.pts })), ...ways.flatMap((w) => w.pts.map((pts) => ({ of: w.tips, pts })))].filter((q) => q.pts.length === 2);
  const feet = pointsNear(spans.flatMap((q) => q.pts));
  const leaf = (t: Tip): boolean =>
    doorsOf.has(t) ||
    ((!t.mate || slim(t)) &&
      !t.bare &&
      !t.on &&
      [t.root, t.p].some((r) =>
        feet(r, 0.15 * limit).some((k) => {
          const { of, pts } = spans[k >> 1]!;
          const d = apart(pts[0]!, pts[1]!);
          const e = unit(minus(pts[1]!, pts[0]!));
          return !of.includes(t) && !!e && t.len <= 1.15 * d && apart(r, pts[k & 1]!) <= 0.15 * d && Math.abs(dot(e, t.u)) < COS15;
        }),
      ));
  for (const w of ways) {
    if (w.tips.some((t) => t.used || leaf(t))) continue;
    for (const t of w.tips) t.used = true;
    for (const pts of w.pts) put(pts, pts.length === 2 ? over : 0);
  }
  if (wide.limit > limit * (1 + 1e-9)) farther();
  return out;

  /**
   * ③ 어림하는 한도보다 긴 자리(789차): 벽 끝이 확실할 때만 막는다. 길어질수록 창의 귀 · 문짝 · 가구의 변에서도 건너편에 무엇인가가 있어, 방을 가로질러 막게 된다
   *  - 두 벽 끝이 한 줄에서 마주 본다. 두 줄 벽이면 두 줄이 다 맞아야 하고, 둘 다 확실한 벽 끝이면 한 줄만 맞아도 된다
   *  - 확실한 벽 끝을 늘여 옆벽을 만난다. 토막은 건너편에서 벽과 이어졌을 때만 벽이다
   */
  function farther(): void {
    const most = wide.limit * (1 + 1e-9);
    const free = tips.filter((t) => !t.used && !slim(t) && !leaf(t));
    const near = pointsNear(free.map((t) => t.p));
    const line = (a: Tip, b: Tip): boolean => dot(a.u, b.u) < -COS15 && Math.abs(cross(a.u, minus(b.p, a.p))) <= thin && Math.abs(cross(b.u, minus(b.p, a.p))) <= thin;
    const pairs: { a: Tip; b: Tip; d: number }[] = [];
    free.forEach((a, i) => {
      for (const j of near(a.p, wide.limit)) {
        const b = free[j]!;
        const d = apart(a.p, b.p);
        if (j <= i || a.mate === b || d > most || dot(minus(b.p, a.p), a.u) <= 0 || !line(a, b) || !fits(a, d) || !fits(b, d)) continue;
        if (!!a.mate !== !!b.mate && !a.bare && !b.bare) continue;
        const both = !a.mate || !b.mate || line(a.mate, b.mate);
        const sure = a.is === 'wall' && b.is === 'wall';
        const thick = a.mate ? apart(a.p, a.mate.p) : 0;
        if (both ? a.is === 'stub' && b.is === 'stub' && thick > how.cap / 2 && Math.max(a.deep, b.deep) < 1.5 * thick : !sure) continue;
        pairs.push({ a, b, d });
      }
    });
    for (const { a, b } of pairs.sort((x, y) => x.d - y.d)) {
      if (a.used || b.used) continue;
      join(a, b);
      other(a, b);
    }
    // 확실한 벽 끝에서 짝지은 자리를 건너 이어진 토막은 벽이다
    const ends = pointsNear(tips.map((t) => t.base));
    const met = new Map<Tip, Tip[]>();
    for (const [a, b] of joined) {
      met.set(a, [...(met.get(a) ?? []), b]);
      met.set(b, [...(met.get(b) ?? []), a]);
    }
    const walls = new Set(tips.filter((t) => t.is === 'wall' && !t.back));
    for (const t of walls)
      for (const q of met.get(t) ?? []) {
        walls.add(q);
        if (q.back) for (const k of ends(q.back, thin)) if (dot(tips[k]!.u, q.u) < -COS15) walls.add(tips[k]!);
      }
    const hit = rays(g, wide.limit + how.cap, eps, swung);
    const rest = free.filter((t) => !t.used && !t.leaf && (walls.has(t) || t.mate)).map((t) => ({ t, d: hit(t) }));
    const far = new Map(rest.map(({ t, d }) => [t, d]));
    // 벽인지 모르는 토막도 만난 벽의 건너편에서 두 줄이 그대로 이어지면 벽이다
    const { at: spot, of, past } = threadsOf(g, 0);
    const spots = pointsNear(Array.from(g.vx, (_, v) => spot(v)));
    const onward = (v: number, u: Vec2): boolean => of(v).some((k) => ((q) => !!q && -dot(q, u) > COS15)(past(k, v)));
    const goesOn = (t: Tip): boolean => {
      const d = far.get(t) ?? Infinity;
      const q = along(t.p, t.u, d + how.cap / 2);
      return d <= most && spots(q, how.cap / 2 + thin).some((v) => ((e) => Math.abs(cross(e, t.u)) <= thin / 5 && dot(e, t.u) > d + thin && dot(e, t.u) <= d + how.cap)(minus(spot(v), t.p)) && onward(v, t.u));
    };
    for (const { t, d } of rest.sort((x, y) => x.d - y.d)) {
      if (t.used) continue;
      const pair = t.mate && !t.mate.used ? [t, t.mate] : [t];
      if (d > most || !fits(t, d) || pair.some((q) => !((far.get(q) ?? Infinity) <= d + how.cap)) || !(walls.has(t) || (pair.length > 1 && pair.every(goesOn)))) continue;
      for (const q of pair) {
        q.used = true;
        put([q.p, along(q.p, q.u, far.get(q)!)], over);
      }
    }
  }
}

/** 둘레에 놓인 곡선들 */
const rimOf = (g: Graph, walks: readonly number[][]): Set<Curve> => new Set(walks.flatMap((w) => w.map((h) => g.curves[g.pieces[h >> 1]!.curve]!)));

export interface Enclosed {
  found: DetectResult | 'on' | null;
  /** 둘레에서 막은 자리들 */
  openings: Opening[];
  /** 둘레에 놓인 곡선들 */
  rim: ReadonlySet<Curve>;
}

/** 점을 둘러싼 닫힌 영역. how를 주면 벽 끝 사이의 열린 자리를 한도까지 막고 찾는다 */
export function enclosed(curves: Curve[], pick: Vec2, how?: Closing): Enclosed {
  if (how) return regionClosed(curves, pick, how);
  let rim: ReadonlySet<Curve> = new Set();
  const found = regionAmong(curves, pick, (g, walks) => ((rim = rimOf(g, walks)), null));
  return { found, openings: [], rim };
}

function regionClosed(curves: Curve[], pick: Vec2, how: Closing): Enclosed {
  let edge: ReadonlySet<Curve> = new Set();
  if (!curves.length) return { found: null, openings: [], rim: edge };
  let chords = chordsOf(curves, how);
  let openings: Opening[] = [];
  const all = (): Curve[] => [...curves, ...chords.flatMap((c) => c.curves)];
  const { limit, cap } = tighter(how);
  const small = 2 * limit * Math.max(limit, cap);
  const nook = limit * cap;
  const thin = thinOf({ limit, cap });
  const found = regionAmong(all(), pick, (g, walks) => {
    const of = new Map(chords.flatMap((c) => c.curves.map((q) => [q, c] as const)));
    const chord = (h: number): Chord | undefined => of.get(g.curves[g.pieces[h >> 1]!.curve]!);
    const first = (c: Chord | undefined): Chord | undefined => c?.of ?? c;
    const at = (v: number): Vec2 => ({ x: g.vx[v]!, y: g.vy[v]! });
    /** 둘레에서 막은 자리들: 한 막음의 이어진 조각들. 문틀의 두께만큼 짧게 이어진 막음도 함께 본다 */
    const runs: { loop: number; pieces: Set<number>; pts: Vec2[] }[] = [];
    const rim = new Map<number, (typeof runs)[number] | null>();
    walks.forEach((walk, loop) => {
      const from = Math.max(0, walk.findIndex((h) => !chord(h)));
      let run: (typeof runs)[number] | null = null;
      let last: Chord | undefined;
      for (let i = 0; i < walk.length; i++) {
        const h = walk[(from + i) % walk.length]!;
        const c = chord(h);
        const p = at(g.end(h));
        const short = (q: Chord | undefined): boolean => !!q && apart(q.pts[0]!, q.pts.at(-1)!) <= thin;
        if (c && !(run && (first(c) === first(last) || short(c) || short(last)))) runs.push((run = { loop, pieces: new Set(), pts: [at(g.start(h))] }));
        if (!c) run = null;
        else {
          run!.pieces.add(h >> 1);
          const [a, b] = run!.pts.slice(-2);
          if (b && Math.abs(cross(minus(b, a!), minus(p, b))) <= 1e-9 * apart(a!, b) * apart(b, p)) run!.pts.pop();
          run!.pts.push(p);
        }
        last = c;
        rim.set(h, run);
      }
    });
    const done = new Set<number>();
    /** 버릴 막음의 조각들: 벽을 가로질러 이은 막음은 벽 양쪽이 서로 다른 자리다 */
    const drop = new Set<number>();
    const faces = new Map<number, { walk: number[]; area: number; tight: boolean }>();
    /** 반모서리 h의 왼쪽 면과 그것이 좁은지. 바깥(음수)은 끝이 없다 */
    const faceOf = (h: number): { walk: number[]; area: number; tight: boolean } => {
      const old = faces.get(h);
      if (old) return old;
      const walk = g.walk(h);
      const { xs, ys } = g.ring(walk);
      const area = signedArea(xs, ys);
      // 막음이 둘레의 조금뿐이면 벽으로 둘러싸인 작은 방이다(모서리가 덜 닿은 창고)
      const mostly = (): boolean => walk.reduce((s, q) => s + (chord(q) ? g.pieces[q >> 1]!.len : -0.15 * g.pieces[q >> 1]!.len), 0) >= 0;
      const face = { walk, area, tight: area >= 0 && (area <= small / 2 || (area <= small && mostly())) };
      for (const q of walk) faces.set(q, face);
      return face;
    };
    /** 막은 자리의 건너편이 다른 넓은 자리로 나가는 문간인지 */
    const passage = (h: number): boolean => {
      const { walk, tight } = faceOf(h);
      return !tight || walk.some((q) => chord(q) && !rim.has(q ^ 1) && !faceOf(q ^ 1).tight);
    };
    for (const [h, run] of rim) {
      if (!run || rim.has(h ^ 1) || done.has(h ^ 1) || passage(h ^ 1)) continue;
      // 막은 자리로만 이어지는 좁은 면들: 이 방에 닿는 막음과, 문간에 닿는지
      const back = new Set([run]);
      let out = false;
      for (const stack = [h ^ 1]; stack.length; ) {
        const from = stack.pop()!;
        if (done.has(from)) continue;
        for (const q of faceOf(from).walk) {
          done.add(q);
          if (!chord(q)) continue;
          const r = rim.get(q ^ 1);
          if (r) back.add(r);
          else if (passage(q ^ 1)) out = true;
          else stack.push(q ^ 1);
        }
      }
      if (back.size > 1 || (run.loop > 0 && !out)) for (const r of back) for (const c of r.pieces) drop.add(c);
    }
    // 누른 자리가 기둥과 벽 사이면 이 자리부터 아주 좁고, 그 막음들의 건너편이 한 방이다. 작은 창고는 문이 둘이어도 이보다 넓다
    const slot = (f: { area: number }): boolean => f.area >= 0 && f.area <= nook;
    if (walks[0]?.length && slot(faceOf(walks[0][0]!))) {
      const sides = new Map<object, { runs: Set<object>; pieces: Set<number> }>();
      for (const [h, run] of rim) {
        if (!run || rim.has(h ^ 1)) continue;
        // 기둥의 두 모서리를 늘인 선 사이의 띠도 그런 자리다: 지나서 닿는 방을 보고, 지난 막음도 함께 버린다
        const passed = new Set(run.pieces);
        const met = new Set<object>();
        for (const stack = [h ^ 1]; stack.length; ) {
          const face = faceOf(stack.pop()!);
          if (met.has(face)) continue;
          met.add(face);
          if (!slot(face)) continue;
          for (const q of face.walk) {
            if (!chord(q) || rim.has(q ^ 1)) continue;
            passed.add(q >> 1);
            stack.push(q ^ 1);
          }
        }
        for (const f of met) {
          const side = sides.get(f) ?? { runs: new Set(), pieces: new Set() };
          side.runs.add(run);
          for (const c of passed) side.pieces.add(c);
          sides.set(f, side);
        }
      }
      for (const side of sides.values()) if (side.runs.size > 1) for (const c of side.pieces) drop.add(c);
    }
    if (drop.size) {
      // 한 막음은 벽을 만나는 데서만 끊어 본다(다른 막음과 엇갈린 데는 이어진 것이다)
      const wall = new Set<number>();
      const parts = new Map<Chord, number[]>();
      g.pieces.forEach((p, i) => {
        const c = chord(2 * i);
        if (c) parts.set(c, [...(parts.get(c) ?? []), i]);
        else wall.add(p.va).add(p.vb);
      });
      const lost = new Set<Chord>();
      for (const i of drop) {
        const c = chord(2 * i)!;
        lost.add(c);
        const ends = [g.pieces[i]!.va, g.pieces[i]!.vb].filter((v) => !wall.has(v));
        for (const j of parts.get(c)!) if (ends.includes(g.pieces[j]!.va) || ends.includes(g.pieces[j]!.vb)) drop.add(j);
      }
      chords = chords.filter((c) => !lost.has(c));
      g.pieces.forEach((p, i) => {
        const c = chord(2 * i);
        if (!c || !lost.has(c) || drop.has(i)) return;
        const pts = [at(p.va), at(p.vb)];
        const line = pieceToCurve({ k: 'line', a: pts[0]!, b: pts[1]! });
        if (line) chords.push({ pts, curves: [Object.assign(line, { bridge: true })], of: first(c)! });
      });
      return all();
    }
    openings = runs.map((r) => r.pts);
    edge = rimOf(g, walks);
    return null;
  });
  return { found, openings: found && found !== 'on' ? openings : [], rim: edge };
}
