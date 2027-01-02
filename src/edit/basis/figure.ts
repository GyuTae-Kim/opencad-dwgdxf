/**
 * 면적 산출 근거(AREABASIS — 798차)의 그림: 조각마다 번호 하나, 나눈 선, 치수 둘의 자리와 글자의 높이. 도면에 넣는 것(app/basisdraw.ts)과 창의 그림과 PDF가 함께 쓴다: 셋의 번호와 수가 늘 같다.
 *  - 치수는 재는 변 위에 놓고 글은 조각의 안쪽에 적는다. 세모의 높이는 꼭대기에서 내린 선이 곧 치수선이다
 *  - 글자는 h보다 크지 않고, 조각이 작으면 거기에 들게 줄인다. 글은 늘 바로 읽힌다(기운 변에서는 변을 따라)
 *  - 번호는 조각의 가운데에서 가까운 데부터, 섬과 치수와 도면의 글을 비킨 자리에 놓는다. 없으면 줄여서 다시 본다
 *  - 정한 것이다
 */
import type { Basis } from './sums';
import { tagOf, told } from './sums';
import { type Pt, type Split, insideOf } from './split';

export interface Figure {
  /** 나눈 선과 현. of = split.cuts의 차례 */
  lines: { a: Pt; b: Pt; of: number }[];
  /** 잰 두 점과 적은 글. below면 글이 읽는 쪽에서 선의 아래다. bare면 따로 그어 준 높이 선이다 */
  dims: { a: Pt; b: Pt; text: string; h: number; below: boolean; bare: boolean }[];
  /** 가운데에 놓는 글. rot = 라디안 */
  notes: { p: Pt; text: string; h: number; rot: number; tag: boolean }[];
}

const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const mix = (a: Pt, b: Pt, t: number): Pt => ({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
const size = (a: Pt): number => Math.hypot(a.x, a.y);
/** 바로 읽히는 각: −90도보다 크고 90도까지 */
export const upright = (a: number): number => ((r) => (r <= -Math.PI / 2 + 1e-9 ? r + Math.PI : r > Math.PI / 2 + 1e-9 ? r - Math.PI : r))(a - 2 * Math.PI * Math.round(a / (2 * Math.PI)));
/** 글자 한 자의 너비(높이의 배) */
const WIDE = 0.75;
/** 글이 길이 l의 0.6배에 들고 안쪽 여유 room의 0.15배를 넘지 않는 크기: 작은 네모에서 가로와 세로 치수가 귀에서 겹치지 않게 */
const fitting = (h: number, text: string, l: number, room: number): number => Math.min(h, (0.6 * l) / (WIDE * text.length), 0.15 * room);

/** 글이 놓인 네모의 네 귀 */
const boxAt = (p: Pt, text: string, h: number, rot: number, low = 0.6): Pt[] => {
  const [w, t, b, c, s] = [(WIDE * text.length * h) / 2, 0.6 * h, low * h, Math.cos(rot), Math.sin(rot)];
  return [[-w, -b], [w, -b], [w, t], [-w, t]].map(([x, y]) => ({ x: p.x + x! * c - y! * s, y: p.y + x! * s + y! * c }));
};
/** 볼록한 둘이 겹치는지: 어느 한 변의 쪽으로 갈라지면 겹치지 않는다 */
function overlaps(a: readonly Pt[], b: readonly Pt[]): boolean {
  for (const [p, q] of [[a, b], [b, a]] as const)
    for (let i = 0; i < p.length; i++) {
      const [s, e] = [p[i]!, p[(i + 1) % p.length]!];
      const side = (x: Pt): number => (e.x - s.x) * (x.y - s.y) - (e.y - s.y) * (x.x - s.x);
      const own = Math.sign(p.reduce((m, x) => (Math.abs(side(x)) > Math.abs(m) ? side(x) : m), 0));
      if (q.every((x) => side(x) * own <= 0)) return false;
    }
  return true;
}

/** 방 하나의 그림. no = 방의 번호, len = 길이의 자릿수, h = 글자의 높이(도면 단위), taken = 도면의 글이 놓인 네모들 */
export function figureOf(split: Split, basis: Basis, no: number, len: number, h: number, taken: readonly (readonly Pt[])[] = []): Figure {
  const out: Figure = { lines: split.cuts.flatMap((c, of) => (basis.rings.length && c.kind !== 'chord' ? [] : [{ a: c.a, b: c.b, of }])), dims: [], notes: [] };
  /** inside = 조각 안의 점: 글을 그쪽에 적는다 */
  const dim = (a: Pt, b: Pt, n: bigint, inside: Pt, room: number, bare = false): void => {
    const text = told(n, len);
    const r = upright(Math.atan2(b.y - a.y, b.x - a.x));
    const above = -Math.sin(r) * (inside.x - a.x) + Math.cos(r) * (inside.y - a.y) >= 0;
    out.dims.push({ a, b, text, h: fitting(h, text, size(sub(b, a)), room), below: !above, bare });
  };
  const note = (p: Pt, text: string, t: number, rot = 0, tag = false): void => void out.notes.push({ p, text, h: t, rot: upright(rot), tag });
  const holes = [...split.rings.filter((r) => r.sign < 0).map((r) => (p: Pt): boolean => insideOf(r.pts, p)), ...split.parts.flatMap((q) => (q.kind === 'disc' && q.sign < 0 ? [(p: Pt): boolean => size(sub(p, q.c)) < q.r] : []))];
  /** 조각 pts의 번호: 치수를 모두 놓은 뒤에 자리를 고른다 */
  const tags: { pts: readonly Pt[]; best: Pt; name: string; t: number; rot: number; own: boolean }[] = [];
  let i = 0;
  for (const ring of basis.rings) {
    // 점마다 번호: 안쪽으로 조금 비켜
    const pts = split.rings[basis.rings.indexOf(ring)]!.pts;
    const n = pts.length;
    const reach = pts.reduce((m, p, k) => m + size(sub(pts[(k + 1) % n]!, p)), 0) / n;
    pts.forEach((p, k) => {
      const [u, v] = [sub(pts[(k + n - 1) % n]!, p), sub(pts[(k + 1) % n]!, p)].map((q) => ({ x: q.x / (size(q) || 1), y: q.y / (size(q) || 1) })) as [Pt, Pt];
      const turn = (-u.x * v.y + u.y * v.x) * 1;
      const d = { x: u.x + v.x, y: u.y + v.y };
      const l = size(d);
      // 볼록한 귀는 두 변의 사이로, 파인 귀는 그 반대로. 섬은 바깥으로
      const s = (turn >= 0 ? 1 : -1) * ring.sign;
      const t = Math.min(h, 0.12 * reach);
      const dir = l > 0.05 ? { x: (s * d.x) / l, y: (s * d.y) / l } : { x: (-v.y * ring.sign), y: v.x * ring.sign };
      if (ring.rows.length === n) note({ x: p.x + 2 * t * dir.x, y: p.y + 1.4 * t * dir.y }, tagOf(no, i + k), t, 0, true);
    });
    i += ring.rows.length;
  }
  for (const line of basis.lines) {
    const { part, a, b } = line;
    const tag = tagOf(no, i++);
    const name = part.sign < 0 ? `(−) ${tag}` : tag;
    if (part.kind === 'rect') {
      const [p, q, r, s] = part.pts;
      const [w, t] = [size(sub(q, p)), size(sub(r, q))];
      const mid = mix(p, r, 0.5);
      dim(p, q, a, mid, t);
      // 세로 치수는 글이 안쪽에 바로 서는 변에: 가로로 놓인 네모의 오른쪽
      const right = upright(Math.atan2(q.y - p.y, q.x - p.x));
      const flipped = Math.cos(right) * (q.x - p.x) + Math.sin(right) * (q.y - p.y) < 0;
      dim(...((flipped ? [p, s] : [q, r]) as [Pt, Pt]), b, mid, w);
      tags.push({ pts: part.pts, best: mid, name, t: Math.min(1.3 * h, 0.28 * t, 0.28 * w, (0.7 * w) / (WIDE * name.length)), rot: Math.atan2(q.y - p.y, q.x - p.x), own: part.sign < 0 });
    } else if (part.kind === 'tri') {
      const [p, q, c] = part.pts;
      const [l, tall] = [size(sub(q, p)), size(sub(c, part.foot))];
      const at = size(sub(part.foot, p)) / l;
      dim(p, q, a, c, tall);
      const edge = at < 1e-6 || at > 1 - 1e-6;
      // 높이의 글은 넓은 쪽에
      const far = at < 0.5 ? q : p;
      dim(part.foot, c, b, mix(part.foot, far, 0.5), l, !edge);
      // 번호는 넓은 쪽 세모의 안쪽 가운데에
      const [x, y, z] = [size(sub(far, c)), size(sub(c, part.foot)), size(sub(far, part.foot))];
      const own = { x: (part.foot.x * x + far.x * y + c.x * z) / (x + y + z), y: (part.foot.y * x + far.y * y + c.y * z) / (x + y + z) };
      const r = (y * z) / (x + y + z);
      tags.push({ pts: part.pts, best: own, name, t: Math.min(1.3 * h, 0.5 * r, (1.4 * r) / (WIDE * name.length) + 0.1 * r), rot: 0, own: part.sign < 0 });
    } else if (part.kind === 'trap') {
      const [p, q, r, s] = part.pts;
      const [l, top, tall] = [size(sub(q, p)), size(sub(s, r)), size(sub(part.from, part.foot))];
      const mid = mix(mix(p, q, 0.5), mix(r, s, 0.5), 0.5);
      dim(p, q, a, mid, tall);
      dim(r, s, line.c!, mid, tall);
      // 옆변이 곧 높이면 따로 긋지 않는다
      const edge = ([[p, s], [q, r]] as const).some(([x, y]) => size(sub(x, part.foot)) <= 1e-9 * l && size(sub(y, part.from)) <= 1e-9 * l);
      dim(part.foot, part.from, b, mid, (l + top) / 2, !edge);
      const wide = (l + top) / 2;
      // 아랫변이 서 있으면 번호는 그에 직각으로: 가로로 읽히는 쪽
      const lie = Math.abs(q.x - p.x) >= Math.abs(q.y - p.y);
      tags.push({ pts: part.pts, best: mid, name, t: Math.min(1.3 * h, 0.28 * tall, 0.28 * wide, (0.7 * (lie ? wide : tall)) / (WIDE * name.length)), rot: Math.atan2(q.y - p.y, q.x - p.x) + (lie ? 0 : Math.PI / 2), own: part.sign < 0 });
    } else {
      const text = part.kind === 'disc' ? `R${told(a, len)}` : `R${told(a, len)} ${told(b, 2)}°`;
      const deep = part.kind === 'disc' ? 2 * part.r : part.r * (1 - Math.cos(part.sw / 2));
      const wide = part.kind === 'disc' ? 1.6 * part.r : 1.6 * part.r * Math.sin(Math.min(part.sw, Math.PI) / 2);
      // 얕은 활꼴에는 글이 들지 않는다: 읽히게 h의 0.4배까지만 줄이고 조금 넘친다
      const t = Math.max(0.4 * h, Math.min(h, 0.28 * deep, wide / (WIDE * text.length)));
      const m = part.kind === 'disc' ? 0 : part.a0 + part.sw / 2;
      const p = part.kind === 'disc' ? part.c : { x: part.c.x + (part.r - 0.5 * deep) * Math.cos(m), y: part.c.y + (part.r - 0.5 * deep) * Math.sin(m) };
      const rot = part.kind === 'disc' ? 0 : upright(m + Math.PI / 2);
      const up = { x: -Math.sin(rot), y: Math.cos(rot) };
      note({ x: p.x + 0.75 * t * up.x, y: p.y + 0.75 * t * up.y }, name, t, rot, true);
      note({ x: p.x - 0.75 * t * up.x, y: p.y - 0.75 * t * up.y }, text, 0.85 * t, rot);
    }
  }
  const busy = [...taken, ...out.dims.map((d) => ((t) => boxAt(t.p, d.text, d.h, t.rot))(dimText(d)))];
  /** 번호에는 밑줄이 있다(글 가운데에서 0.7배 아래) */
  const UNDER = 0.85;
  for (const { pts, best, name, t, rot, own } of tags) {
    // 아랫변에 나란하게 조각을 두른 네모에서: 첫 귀에서 두 변으로 지은 마름모로는 세모의 반과 기운 사다리꼴의 한쪽을 보지 못했다(832차)
    const [o, u, v] = ((e, l) => ((q) => ((x0, x1, y0, y1) => [{ x: pts[0]!.x + (x0 * e.x - y0 * e.y) / l, y: pts[0]!.y + (x0 * e.y + y0 * e.x) / l }, { x: ((x1 - x0) * e.x) / l, y: ((x1 - x0) * e.y) / l }, { x: (-(y1 - y0) * e.y) / l, y: ((y1 - y0) * e.x) / l }] as [Pt, Pt, Pt])(Math.min(...q.map((z) => z.x)), Math.max(...q.map((z) => z.x)), Math.min(...q.map((z) => z.y)), Math.max(...q.map((z) => z.y))))(pts.map((z) => ((d) => ({ x: (d.x * e.x + d.y * e.y) / l, y: (d.y * e.x - d.x * e.y) / l }))(sub(z, pts[0]!)))))(sub(pts[1]!, pts[0]!), size(sub(pts[1]!, pts[0]!)) || 1);
    // 조각을 열둘로 나눈 격자의 점들을 가운데에서 가까운 것부터
    const spots = [best, ...Array.from({ length: 121 }, (_, k) => ((m, n) => ({ x: o.x + m * u.x + n * v.x, y: o.y + m * u.y + n * v.y }))(((k % 11) + 1) / 12, (Math.floor(k / 11) + 1) / 12)).sort((a, b) => size(sub(a, best)) - size(sub(b, best)))];
    const turn = upright(rot);
    const free = (p: Pt, z: number): boolean => {
      const box = boxAt(p, name, z, turn, UNDER);
      return box.every((q) => insideOf(pts, q)) && !busy.some((x) => overlaps(box, x)) && (own || !holes.some((f) => f(p) || box.some(f)));
    };
    const found = [1, 0.8, 0.6, 0.45, 0.35].flatMap((k) => ((p) => (p ? [{ p, z: k * t }] : []))(spots.find((p) => free(p, k * t))))[0] ?? { p: best, z: 0.45 * t };
    note(found.p, name, found.z, rot, true);
    busy.push(boxAt(found.p, name, found.z, turn, UNDER));
  }
  return out;
}

/** 치수의 글이 놓이는 가운데와 각: 창과 종이의 그림 */
export function dimText({ a, b, h, below }: Figure['dims'][number]): { p: Pt; rot: number } {
  const rot = upright(Math.atan2(b.y - a.y, b.x - a.x));
  const off = (below ? -1 : 1) * 0.85 * h;
  const m = mix(a, b, 0.5);
  return { p: { x: m.x - off * Math.sin(rot), y: m.y + off * Math.cos(rot) }, rot };
}
