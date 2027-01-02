/**
 * 지은 IFC의 글을 다시 읽어, 세우려던 것과 견준다(IFCEXPORT — 834차). 지을 때의 셈을 부르지 않는다: 글의 배치를 따라가며 점을 놓고, 놓인 자리에서 길이와 넓이와 부피를 잰다.
 *  - 가리키는 번호가 모두 있고, 이름표가 22글자이고 겹치지 않고, 객체마다 칸의 수가 명세와 같다
 *  - 입체는 닫혀 있다: 둘레가 스스로 가로지르지 않고 반시계로 돌며 넓이와 높이가 있다
 *  - 벽마다 두께 · 길이 · 높이 · 놓인 자리, 뚫린 데마다 폭 · 높이 · 밑 · 벽을 다 지나는지, 채운 것이 그 안에 드는지
 *  - 방과 기둥마다 넓이와 놓인 자리, 층의 높이
 *  - 바닥판마다 두께 · 넓이 · 놓인 자리와 높이(위가 층의 높이), 뚫린 데의 수(835차)
 * 하나라도 어긋나면 그 까닭을 답하고 파일을 내지 않는다. 일의 양: 글의 길이와, 둘레마다 점의 수의 제곱
 */
import type { Vec2 } from '../../core/model';
import type { BimModel, BimOpen } from './model';
import { signedOf } from './model';
import { type Row, type StepRead, type Value, readStep } from './step';

/** 객체마다 칸의 수(IFC4 ADD2 TC1의 물려받는 차례대로) */
export const SLOTS: Record<string, number> = {
  IFCPROJECT: 9, IFCSITE: 14, IFCBUILDING: 12, IFCBUILDINGSTOREY: 10, IFCSPACE: 11, IFCWALL: 9, IFCOPENINGELEMENT: 9, IFCDOOR: 13, IFCWINDOW: 13, IFCCOLUMN: 9, IFCSLAB: 9,
  IFCRELAGGREGATES: 6, IFCRELCONTAINEDINSPATIALSTRUCTURE: 6, IFCRELVOIDSELEMENT: 6, IFCRELFILLSELEMENT: 6, IFCRELDEFINESBYPROPERTIES: 6, IFCELEMENTQUANTITY: 6, IFCQUANTITYLENGTH: 5, IFCQUANTITYAREA: 5, IFCQUANTITYVOLUME: 5,
  IFCCARTESIANPOINT: 1, IFCDIRECTION: 1, IFCAXIS2PLACEMENT2D: 2, IFCAXIS2PLACEMENT3D: 3, IFCLOCALPLACEMENT: 2, IFCPOLYLINE: 1, IFCRECTANGLEPROFILEDEF: 5, IFCCIRCLEPROFILEDEF: 4, IFCARBITRARYCLOSEDPROFILEDEF: 3, IFCARBITRARYPROFILEDEFWITHVOIDS: 4, IFCEXTRUDEDAREASOLID: 4,
  IFCSHAPEREPRESENTATION: 4, IFCPRODUCTDEFINITIONSHAPE: 3, IFCGEOMETRICREPRESENTATIONCONTEXT: 6, IFCGEOMETRICREPRESENTATIONSUBCONTEXT: 10, IFCUNITASSIGNMENT: 1, IFCSIUNIT: 4, IFCCONVERSIONBASEDUNIT: 4, IFCMEASUREWITHUNIT: 2, IFCDIMENSIONALEXPONENTS: 7,
  IFCSTYLEDITEM: 3, IFCSURFACESTYLE: 3, IFCSURFACESTYLERENDERING: 9, IFCCOLOURRGB: 4,
};
type V3 = [number, number, number];
/** 배치: 놓인 자리와 세 축 */
interface Seat {
  o: V3;
  x: V3;
  y: V3;
  z: V3;
}
const ROOT: Seat = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => ((l) => [a[0] / l, a[1] / l, a[2] / l])(Math.hypot(...a));
const turn = (s: Seat, v: V3): V3 => [0, 1, 2].map((i) => s.x[i]! * v[0] + s.y[i]! * v[1] + s.z[i]! * v[2]) as V3;
const put = (s: Seat, v: V3): V3 => ((d) => [s.o[0] + d[0], s.o[1] + d[1], s.o[2] + d[2]])(turn(s, v));
const within = (s: Seat, t: Seat): Seat => ({ o: put(s, t.o), x: turn(s, t.x), y: turn(s, t.y), z: turn(s, t.z) });
/** 입체 하나: 바닥의 둘레와 뚫린 둘레들, 민 만큼. 모두 놓인 자리(mm) */
interface Solid {
  rings: V3[][];
  push: V3;
  /** 둘레가 놓인 평면에서 잰 넓이(mm²) */
  flat: number;
  /** 동그라미를 꺾은선으로 편 것 */
  round: boolean;
}
export interface Thing {
  at: Seat;
  solids: Solid[];
  name: string;
  long: string;
  guid: string;
}
class Reader {
  readonly mm: number;
  constructor(readonly f: StepRead) {
    const u = this.all('IFCUNITASSIGNMENT')[0]!;
    const length = this.list(u[1], 0).map((v) => this.row(v)).find((r) => r.args[1]?.k === 'word' && r.args[1].v === 'LENGTHUNIT')!;
    const si = (r: Row): number => ({ MICRO: 0.001, MILLI: 1, CENTI: 10, DECI: 100, KILO: 1e6 })[r.args[2]?.k === 'word' ? r.args[2].v : ''] ?? 1000;
    const factor = (r: Row): number => ((by) => (by.args[0]?.k === 'typed' && by.args[0].v[0]?.k === 'num' ? by.args[0].v[0].v : NaN) * si(this.row(by.args[1]!)))(this.row(r.args[3]!));
    this.mm = length.name === 'IFCSIUNIT' ? si(length) : factor(length);
  }
  all = (name: string): [number, Row][] => [...this.f.rows].filter(([, r]) => r.name === name);
  row = (v: Value | undefined): Row => {
    const r = v?.k === 'ref' ? this.f.rows.get(v.v) : undefined;
    if (!r) throw new Error('없는 번호를 가리킨다');
    return r;
  };
  list = (r: Row, i: number): Value[] => ((v) => (v?.k === 'list' ? v.v : []))(r.args[i]);
  num = (v: Value | undefined): number => (v?.k === 'num' ? v.v : NaN);
  text = (v: Value | undefined): string => (v?.k === 'text' ? v.v : '');
  nums = (v: Value | undefined, k = 1): V3 => ((l) => [l[0] ?? NaN, l[1] ?? NaN, l[2] ?? 0])(this.list(this.row(v), 0).map((x) => this.num(x) * k)) as V3;
  seat(v: Value | undefined): Seat {
    if (v?.k !== 'ref') return ROOT;
    const r = this.row(v);
    const o = this.nums(r.args[0], this.mm);
    if (r.name === 'IFCAXIS2PLACEMENT2D') return r.args[1]?.k === 'ref' ? ((x) => ({ o, x, y: [-x[1], x[0], 0] as V3, z: ROOT.z }))(unit(this.nums(r.args[1]))) : { ...ROOT, o };
    const z = r.args[1]?.k === 'ref' ? unit(this.nums(r.args[1])) : ROOT.z;
    const ref = r.args[2]?.k === 'ref' ? this.nums(r.args[2]) : ROOT.x;
    const dot = ref[0] * z[0] + ref[1] * z[1] + ref[2] * z[2];
    const x = unit([ref[0] - dot * z[0], ref[1] - dot * z[1], ref[2] - dot * z[2]]);
    return { o, x, y: cross(z, x), z };
  }
  place(v: Value | undefined): Seat {
    const r = this.row(v);
    const own = this.seat(r.args[1]);
    return r.args[0]?.k === 'ref' ? within(this.place(r.args[0]), own) : own;
  }
  private loop(v: Value | undefined): V3[] {
    const l = this.list(this.row(v), 0).map((p) => this.nums(p, this.mm));
    if (Math.hypot(l[0]![0] - l.at(-1)![0], l[0]![1] - l.at(-1)![1]) > 1e-6) throw new Error('둘레가 닫히지 않았다');
    return l.slice(0, -1);
  }
  private profile(v: Value | undefined): { rings: V3[][]; flat: number | null; round: boolean } {
    const r = this.row(v);
    if (r.name === 'IFCARBITRARYCLOSEDPROFILEDEF') return { rings: [this.loop(r.args[2])], flat: null, round: false };
    if (r.name === 'IFCARBITRARYPROFILEDEFWITHVOIDS') return { rings: [this.loop(r.args[2]), ...this.list(r, 3).map((x) => this.loop(x))], flat: null, round: false };
    const at = this.seat(r.args[2]);
    if (r.name === 'IFCCIRCLEPROFILEDEF') return ((d) => ({ rings: [Array.from({ length: 72 }, (_, i) => put(at, [d * Math.cos((i * Math.PI) / 36), d * Math.sin((i * Math.PI) / 36), 0]))], flat: Math.PI * d * d, round: true }))(this.num(r.args[3]) * this.mm);
    if (r.name !== 'IFCRECTANGLEPROFILEDEF') throw new Error(`모르는 꼴 ${r.name}`);
    const [w, h] = [(this.num(r.args[3]) * this.mm) / 2, (this.num(r.args[4]) * this.mm) / 2];
    return { rings: [([[-w, -h], [w, -h], [w, h], [-w, h]] as const).map(([x, y]) => put(at, [x, y, 0]))], flat: null, round: false };
  }
  thing(r: Row): Thing {
    const at = this.place(r.args[5]);
    const body = this.list(this.row(r.args[6]), 2).map((v) => this.row(v)).find((x) => this.text(x.args[1]) === 'Body')!;
    const solids = this.list(body, 3).map((v): Solid => {
      const s = this.row(v);
      if (s.name !== 'IFCEXTRUDEDAREASOLID') throw new Error(`모르는 입체 ${s.name}`);
      const own = within(at, this.seat(s.args[1]));
      const { rings, flat, round } = this.profile(s.args[0]);
      const [d, deep] = [unit(this.nums(s.args[2])), this.num(s.args[3]) * this.mm];
      if (!(deep > 0) || !(Math.abs(d[2]) > 1e-6)) throw new Error('밀어낸 길이가 없다');
      const on = rings.map((l) => l.map((p) => ({ x: p[0], y: p[1] })));
      for (const l of on) if (l.length < 3 || crossed(l)) throw new Error('둘레가 스스로 가로지른다');
      if (!(signedOf(on[0]!) > 0)) throw new Error('둘레가 거꾸로 돈다');
      return { rings: rings.map((l) => l.map((p) => put(own, p))), push: turn(own, [d[0] * deep, d[1] * deep, d[2] * deep]), flat: flat ?? on.reduce((n, l, i) => n + (i ? -1 : 1) * Math.abs(signedOf(l)), 0), round };
    });
    return { at, solids, name: this.text(r.args[2]), long: r.name === 'IFCSPACE' ? this.text(r.args[7]) : '', guid: this.text(r.args[0]) };
  }
}
/** 둘레의 이웃하지 않은 두 변이 만나는지 */
function crossed(l: readonly Vec2[]): boolean {
  const side = (a: Vec2, b: Vec2, p: Vec2): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
  for (let i = 0; i < l.length; i++) {
    const [a, b] = [l[i]!, l[(i + 1) % l.length]!];
    for (let j = i + 2; j < l.length; j++) {
      if ((j + 1) % l.length === i) continue;
      const [c, d] = [l[j]!, l[(j + 1) % l.length]!];
      const [p, q, r, s] = [side(a, b, c), side(a, b, d), side(c, d, a), side(c, d, b)];
      if (((p > 1e-6 && q < -1e-6) || (p < -1e-6 && q > 1e-6)) && ((r > 1e-6 && s < -1e-6) || (r < -1e-6 && s > 1e-6))) return true;
    }
  }
  return false;
}
/** 여러 둘레의 넓이 중심 */
const centre = (l: readonly (readonly Vec2[])[]): Vec2 => {
  const o = l[0]![0]!;
  let [sum, x, y] = [0, 0, 0];
  for (const r of l)
    r.forEach((p, i) => {
      const q = r[(i + 1) % r.length]!;
      const k = (p.x - o.x) * (q.y - o.y) - (q.x - o.x) * (p.y - o.y);
      [sum, x, y] = [sum + k / 2, x + ((p.x + q.x - 2 * o.x) * k) / 6, y + ((p.y + q.y - 2 * o.y) * k) / 6];
    });
  return { x: o.x + x / sum, y: o.y + y / sum };
};
const plan = (l: readonly V3[]): Vec2[] => l.map(([x, y]) => ({ x, y }));

/** 어긋난 것들. 빈 목록이면 맞다 */
export function faultsIn(src: string, m: BimModel): string[] {
  const bad: string[] = [];
  const same = (what: string, got: number, want: number, tol: number): void => void (Math.abs(got - want) <= tol || bad.push(`${what}: ${got} \u2260 ${want}`));
  try {
    const f = readStep(src);
    if (f.schema !== 'IFC4') bad.push(`스키마 ${f.schema}`);
    const refs = (v: Value): number[] => (v.k === 'ref' ? [v.v] : v.k === 'list' || v.k === 'typed' ? v.v.flatMap(refs) : []);
    const seen = new Set<string>();
    for (const [id, r] of f.rows) {
      if (SLOTS[r.name] !== r.args.length) bad.push(`#${id} ${r.name}의 칸 ${r.args.length}`);
      for (const x of r.args.flatMap(refs)) if (!f.rows.has(x)) bad.push(`#${id}가 없는 #${x}를 가리킴`);
      if (!/^IFC(?:PROJECT|SITE|BUILDING|BUILDINGSTOREY|SPACE|WALL|OPENINGELEMENT|DOOR|WINDOW|COLUMN|SLAB|REL\w+|ELEMENTQUANTITY)$/.test(r.name)) continue;
      const g = r.args[0]?.k === 'text' ? r.args[0].v : '';
      if (!/^[0-3][0-9A-Za-z_$]{21}$/.test(g) || seen.has(g)) bad.push(`이름표 ${g}`);
      seen.add(g);
    }
    if (bad.length) return bad;
    const q = new Reader(f);
    same('단위', q.mm, m.mm, 1e-9 * m.mm);
    const rel = (name: string, from: number, to: number): [number, number[]][] => q.all(name).map(([, r]) => [refs(r.args[from]!)[0]!, refs(r.args[to]!)]);
    /** 벽마다의 개구부들 */
    const voids = new Map<number, number[]>();
    for (const [w, [o]] of rel('IFCRELVOIDSELEMENT', 4, 5)) voids.set(w, [...(voids.get(w) ?? []), o!]);
    const fills = new Map(rel('IFCRELFILLSELEMENT', 4, 5).map(([o, [d]]) => [o, d!]));
    const holds = rel('IFCRELCONTAINEDINSPATIALSTRUCTURE', 5, 4);
    const parts = rel('IFCRELAGGREGATES', 4, 5);
    const storeys = q.all('IFCBUILDINGSTOREY');
    same('층의 수', storeys.length, m.storeys.length, 0);
    m.storeys.forEach((t, i) => {
      const [sid, row] = storeys[i]!;
      const seat = q.place(row.args[5]);
      same('층의 높이', seat.o[2], t.z, 0.01);
      same('적은 층의 높이', q.num(row.args[9]) * q.mm, t.z, 0.01);
      const inside = new Set(holds.filter(([s]) => s === sid).flatMap(([, l]) => l));
      const own = (name: string): [number, Row][] => q.all(name).filter(([id]) => inside.has(id));
      const walls = own('IFCWALL');
      const spaces = ((l) => q.all('IFCSPACE').filter(([id]) => l.has(id)))(new Set(parts.filter(([s]) => s === sid).flatMap(([, l]) => l)));
      const posts = own('IFCCOLUMN');
      const [slabs, plates] = [own('IFCSLAB'), t.slabs ?? []];
      same('벽의 수', walls.length, t.walls.length, 0);
      same('방의 수', spaces.length, t.rooms.length, 0);
      same('기둥의 수', posts.length, t.posts.length, 0);
      same('바닥판의 수', slabs.length, plates.length, 0);
      if (bad.length) return;
      const solid = (what: string, x: Thing, tall: number, z = t.z): Vec2[][] => {
        for (const s of x.solids) {
          same(`${what} 높이`, s.push[2], tall, 0.01);
          if (Math.hypot(s.push[0], s.push[1]) > 0.001) bad.push(`${what} 기울어짐`);
          for (const p of s.rings.flat()) same(`${what} 밑`, p[2], z, 0.01);
        }
        return x.solids.flatMap((s) => s.rings.map(plan));
      };
      /** 넓이는 0.01 %나 1 mm², 자리는 0.05 mm까지 */
      const level = (what: string, x: Thing, want: readonly (readonly Vec2[])[], holes: readonly (readonly Vec2[])[], tall: number, z = t.z): void => {
        const rings = solid(what, x, tall, z);
        const area = want.reduce((n, l) => n + Math.abs(signedOf(l)), 0) - holes.reduce((n, l) => n + Math.abs(signedOf(l)), 0);
        same(`${what} 넓이`, x.solids.reduce((n, s) => n + s.flat, 0), area, Math.max(1, area * 1e-4));
        const [a, b] = [centre(x.solids.map((s) => plan(s.rings[0]!))), centre(want)];
        if (Math.hypot(a.x - b.x, a.y - b.y) > 0.05) bad.push(`${what} 자리 ${a.x}, ${a.y} \u2260 ${b.x}, ${b.y}`);
        if (rings.length < x.solids.length) bad.push(`${what} 꼴`);
      };
      t.walls.forEach((w, k) => {
        const [wid, r] = walls[k]!;
        const x = q.thing(r);
        const what = `벽 ${k + 1}`;
        level(what, x, w.parts, [], w.tall);
        // 벽의 방향으로 눕혀 본다: 두께와, 뚫린 데의 자리
        const uv = (p: readonly number[]): [number, number] => ((dx, dy) => [dx * w.e.x + dy * w.e.y, dy * w.e.x - dx * w.e.y])(p[0]! - w.at.x, p[1]! - w.at.y);
        for (const p of x.solids.flatMap((s) => s.rings.flat())) if (Math.abs(uv(p)[1]) > w.t / 2 + 0.05) bad.push(`${what} 두께 밖 ${uv(p)[1]}`);
        const mine = voids.get(wid) ?? [];
        same(`${what} 뚫린 수`, mine.length, w.opens.length, 0);
        if (mine.length !== w.opens.length) return;
        mine.forEach((o, n) => {
          const want = w.opens[n]!;
          const at = `${what} 뚫린 데 ${n + 1}`;
          const box = spanOf(q.thing(f.rows.get(o)!), uv);
          hole(at, box, want, t.z);
          if (box.v0 > -w.t / 2 - 1 || box.v1 < w.t / 2 + 1) bad.push(`${at} 벽을 지나지 못함`);
          const d = fills.get(o);
          if ((want.kind === 'door' || want.kind === 'window') !== (d !== undefined)) return void bad.push(`${at} 채운 것`);
          if (d === undefined) return;
          const fill = f.rows.get(d)!;
          if (fill.name !== (want.kind === 'door' ? 'IFCDOOR' : 'IFCWINDOW') || !inside.has(d)) bad.push(`${at} 종류`);
          const leaf = spanOf(q.thing(fill), uv);
          hole(`${at} 문짝`, leaf, want, t.z);
          if (leaf.v0 < -w.t / 2 - 0.05 || leaf.v1 > w.t / 2 + 0.05) bad.push(`${at} 벽 밖으로 나옴`);
          same(`${at} 적은 높이`, q.num(fill.args[8]) * q.mm, want.z1 - want.z0, 0.01);
          same(`${at} 적은 폭`, q.num(fill.args[9]) * q.mm, want.u1 - want.u0, 0.01);
        });
      });
      t.rooms.forEach((r, k) => {
        const x = q.thing(spaces[k]![1]);
        level(`방 ${k + 1}`, x, [r.ring], r.holes, r.tall);
        // 벽을 읽을 때 3 mm 안의 끝을 한 점으로 모은다: 방의 둘레는 그린 선 위의 점이라, 어긋나게 그린 도면에서는 물량의 넓이와 둘레 × 1 mm까지 다르다
        same(`방 ${k + 1} 물량`, x.solids.reduce((n, s) => n + s.flat, 0), r.area, Math.max(1, [r.ring, ...r.holes].reduce((n, l) => n + l.reduce((m, p, i) => ((q) => m + Math.hypot(q.x - p.x, q.y - p.y))(l[(i + 1) % l.length]!), 0), 0)));
        if (x.name !== r.no.trim() || x.long !== r.name.trim()) bad.push(`방 ${k + 1} 이름`);
      });
      t.posts.forEach((p, k) => {
        const x = q.thing(posts[k]![1]);
        if ('ring' in p.shape) return level(`기둥 ${k + 1}`, x, [p.shape.ring], [], p.tall);
        solid(`기둥 ${k + 1}`, x, p.tall);
        same(`기둥 ${k + 1} 넓이`, x.solids[0]!.flat, Math.PI * p.shape.r ** 2, 1);
        if (Math.hypot(x.at.o[0] - p.shape.c.x, x.at.o[1] - p.shape.c.y) > 0.05) bad.push(`기둥 ${k + 1} 자리`);
      });
      plates.forEach((p, k) => {
        const x = q.thing(slabs[k]![1]);
        level(`바닥판 ${k + 1}`, x, [p.ring], p.holes, p.t, t.z - p.t);
        const cut = x.solids.flatMap((s) => s.rings.slice(1));
        same(`바닥판 ${k + 1} 뚫린 수`, cut.length, p.holes.length, 0);
        p.holes.forEach((l, i) => ((a, b) => void (cut[i] && Math.hypot(a.x - b.x, a.y - b.y) > 0.05 && bad.push(`바닥판 ${k + 1} 뚫린 데 ${i + 1} 자리`)))(cut[i] ? centre([plan(cut[i]!)]) : { x: 0, y: 0 }, centre([l])));
      });
    });
  } catch (e) {
    bad.push(e instanceof Error ? e.message : String(e));
  }
  return bad;
  function hole(what: string, box: ReturnType<typeof spanOf>, o: BimOpen, z: number): void {
    same(`${what} 왼쪽`, box.u0, o.u0, 0.05);
    same(`${what} 오른쪽`, box.u1, o.u1, 0.05);
    same(`${what} 밑`, box.z0, z + o.z0, 0.01);
    same(`${what} 위`, box.z1, z + o.z1, 0.01);
  }
}
/** 입체의 귀들을 벽의 방향으로 눕힌 범위 */
function spanOf(x: Thing, uv: (p: readonly number[]) => [number, number]): { u0: number; u1: number; v0: number; v1: number; z0: number; z1: number } {
  const pts = x.solids.flatMap((s) => s.rings.flat().flatMap((p) => [p, [p[0] + s.push[0], p[1] + s.push[1], p[2] + s.push[2]] as V3]));
  const on = pts.map((p) => [...uv(p), p[2]] as V3);
  const of = (i: number, f: 'min' | 'max'): number => on.reduce((m, p) => Math[f](m, p[i]!), f === 'min' ? Infinity : -Infinity);
  return { u0: of(0, 'min'), u1: of(0, 'max'), v0: of(1, 'min'), v1: of(1, 'max'), z0: of(2, 'min'), z1: of(2, 'max') };
}
