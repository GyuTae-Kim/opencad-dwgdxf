/**
 * 층들을 IFC4의 글로 적는다(IFCEXPORT — 834차, 바닥판은 835차). 벽은 평면의 조각을 곧게 올린 입체이고, 문과 창은 벽을 뚫은 개구부와 그 자리를 채운 것이다.
 * 근거(읽은 쪽, buildingSMART IFC4 ADD2 TC1): IfcWall · IfcOpeningElement · IfcDoor · IfcWindow · IfcSpace · IfcBuildingStorey · IfcExtrudedAreaSolid · IfcConversionBasedUnit · IfcSurfaceStyleRendering · IfcGloballyUniqueId · Qto_WallBaseQuantities · Qto_SpaceBaseQuantities · Qto_ColumnBaseQuantities
 *  - 벽의 개구부는 벽의 배치에 놓고 벽을 가로질러 누운 쪽으로 밀어낸다. 문과 창은 개구부의 배치에 놓는다. x = 폭, z = 높이
 *  - 층의 Elevation은 배치의 z와 같다. 방은 층에 모으고(IfcRelAggregates), 벽 · 기둥 · 문 · 창은 층에 담는다(IfcRelContainedInSpatialStructure). 개구부는 담지 않는다
 *  - 방의 번호는 Name, 이름은 LongName
 *  - 835차에 읽은 쪽: IfcSlab · IfcSlabTypeEnum · Qto_SlabBaseQuantities · IfcArbitraryProfileDefWithVoids · Qto_BuildingStoreyBaseQuantities, 그리고 여기서 적는 객체마다의 칸의 차례(쪽의 목록은 docs/CHANGELOG.md)
 *  - 층의 Elevation은 「대개 구조 바닥판의 위」이고 층고(GrossHeight)는 바닥판의 위에서 위층 바닥판의 위까지다: 바닥판은 층의 높이에서 두께만큼 아래로 놓고, 층고에 두께를 더하지 않는다
 * 도면에 없어 정한 것: 문과 창의 꼴은 뚫린 자리를 벽 두께만큼 채운 네모다. 문이 열리는 쪽은 적지 않는다. 개구부는 벽의 두 면 밖으로 50 mm씩 길게 뚫는다(명세는 벽보다 길어도 된다고 한다): 겹친 면이 얇게 남아 보이지 않게
 * 일의 양: 벽과 문과 방의 점의 수
 */
import type { Vec2 } from '../../core/model';
import { guidOf } from './guid';
import { type BimModel, type BimOpen, type BimPost, type BimRoom, type BimSlab, type BimStorey, type BimWall, joined, ringOf, signedOf } from './model';
import { DERIVED, type Ref, StepText, typed, whole, word } from './step';

/** 개구부를 벽의 두 면 밖으로 더 뚫는 길이(mm) */
export const OVER = 50;
/** 단위 하나의 mm마다의 SI 머리말. 없으면 이름과 m로 바꾸는 수를 적는다 */
const SI: readonly (readonly [number, string | null])[] = [[0.001, 'MICRO'], [1, 'MILLI'], [10, 'CENTI'], [100, 'DECI'], [1000, null], [1e6, 'KILO']];
const NAMED: readonly (readonly [number, string])[] = [[25.4, 'INCH'], [304.8, 'FOOT'], [914.4, 'YARD']];
const like = (a: number, b: number): boolean => Math.abs(a / b - 1) < 1e-9;
/** 종류마다의 색: 빨강 · 초록 · 파랑, 비치는 몫 */
const PAINT = { wall: [0.86, 0.84, 0.8, 0], door: [0.62, 0.42, 0.24, 0], window: [0.55, 0.78, 0.92, 0.5], room: [0.55, 0.75, 0.55, 0.75], post: [0.6, 0.62, 0.66, 0], slab: [0.72, 0.72, 0.7, 0] } as const;

export function ifcText(m: BimModel, when: string, by: string): string {
  const s = new StepText();
  // 파일의 길이는 도면의 단위다. 끝자리는 0.0001 mm
  const places = Math.round(4 + Math.log10(m.mm));
  const tens = 10 ** Math.max(0, places);
  const len = (v: number): number => Math.round((v / m.mm) * tens) / tens;
  const fine = (v: number): number => Math.round(v * 1e6) / 1e6;
  const pt3 = (x: number, y: number, z: number): Ref => s.add('IFCCARTESIANPOINT', [len(x), len(y), len(z)]);
  const pt2 = (p: Vec2): Ref => s.add('IFCCARTESIANPOINT', [len(p.x), len(p.y)]);
  const dir = (x: number, y: number, z: number): Ref => s.add('IFCDIRECTION', [x, y, z]);
  const zero = pt3(0, 0, 0);
  const [up, along] = [dir(0, 0, 1), dir(1, 0, 0)];
  const out = dir(0, -1, 0);
  const home = s.add('IFCAXIS2PLACEMENT3D', zero, null, null);

  // --- 단위 -----------------------------------------------------------------------------------
  const size = (n: number): Ref => s.add('IFCDIMENSIONALEXPONENTS', ...[n, 0, 0, 0, 0, 0, 0].map(whole));
  const metre = s.add('IFCSIUNIT', DERIVED, word('LENGTHUNIT'), null, word('METRE'));
  const si = SI.find(([k]) => like(k, m.mm));
  const length = si
    ? si[1] ? s.add('IFCSIUNIT', DERIVED, word('LENGTHUNIT'), word(si[1]), word('METRE')) : metre
    : s.add('IFCCONVERSIONBASEDUNIT', size(1), word('LENGTHUNIT'), NAMED.find(([k]) => like(k, m.mm))?.[1] ?? `${m.mm} mm`, s.add('IFCMEASUREWITHUNIT', typed('IFCLENGTHMEASURE', m.mm / 1000), metre));
  const units = s.add('IFCUNITASSIGNMENT', [length, s.add('IFCSIUNIT', DERIVED, word('AREAUNIT'), null, word('SQUARE_METRE')), s.add('IFCSIUNIT', DERIVED, word('VOLUMEUNIT'), null, word('CUBIC_METRE')), s.add('IFCSIUNIT', DERIVED, word('PLANEANGLEUNIT'), null, word('RADIAN'))]);
  const model = s.add('IFCGEOMETRICREPRESENTATIONCONTEXT', null, 'Model', whole(3), 0.01 / m.mm, home, null);
  const view = (id: string, as: string): Ref => s.add('IFCGEOMETRICREPRESENTATIONSUBCONTEXT', id, 'Model', DERIVED, DERIVED, DERIVED, DERIVED, model, null, word(as), null);
  const [body, axis] = [view('Body', 'MODEL_VIEW'), view('Axis', 'GRAPH_VIEW')];

  // --- 꼴 -------------------------------------------------------------------------------------
  const place = (to: Ref | null, x: number, y: number, z: number, e: Vec2 | null = null): Ref => s.add('IFCLOCALPLACEMENT', to, s.add('IFCAXIS2PLACEMENT3D', pt3(x, y, z), e ? up : null, e ? dir(e.x, e.y, 0) : null));
  const loop = (l: readonly Vec2[]): Ref => ((pts) => s.add('IFCPOLYLINE', [...pts, pts[0]!]))(l.map(pt2));
  const prism = (ring: readonly Vec2[], holes: readonly (readonly Vec2[])[], tall: number): Ref =>
    s.add('IFCEXTRUDEDAREASOLID', holes.length ? s.add('IFCARBITRARYPROFILEDEFWITHVOIDS', word('AREA'), null, loop(ring), holes.map(loop)) : s.add('IFCARBITRARYCLOSEDPROFILEDEF', word('AREA'), null, loop(ring)), home, up, len(tall));
  /** 벽을 가로질러 누운 네모: 제 자리의 x와 z에 놓인 네모를 벽 두께 쪽으로 민다 */
  const slab = (w: number, h: number, t: number): Ref =>
    s.add('IFCEXTRUDEDAREASOLID', s.add('IFCRECTANGLEPROFILEDEF', word('AREA'), null, s.add('IFCAXIS2PLACEMENT2D', pt2({ x: w / 2, y: h / 2 }), null), len(w), len(h)), s.add('IFCAXIS2PLACEMENT3D', pt3(0, t / 2, 0), out, along), up, len(t));
  const styles = new Map<string, Ref>();
  const paint = (items: readonly Ref[], as: keyof typeof PAINT): void => {
    let style = styles.get(as);
    if (!style) {
      const [r, g, b, clear] = PAINT[as];
      styles.set(as, (style = s.add('IFCSURFACESTYLE', null, word('BOTH'), [s.add('IFCSURFACESTYLERENDERING', s.add('IFCCOLOURRGB', null, r, g, b), clear, null, null, null, null, null, null, word('NOTDEFINED'))])));
    }
    for (const i of items) s.add('IFCSTYLEDITEM', i, [style], null);
  };
  const shape = (items: readonly Ref[], more: readonly Ref[] = []): Ref => s.add('IFCPRODUCTDEFINITIONSHAPE', null, null, [...more, s.add('IFCSHAPEREPRESENTATION', body, 'Body', 'SweptSolid', items)]);
  const id = (...k: string[]): string => guidOf(k.join('\n'));
  const amounts = (key: string, of: Ref, set: string, list: readonly (readonly ['LENGTH' | 'AREA' | 'VOLUME', string, number])[]): void => {
    const qs = list.map(([k, name, v]) => s.add(`IFCQUANTITY${k}`, name, null, null, k === 'LENGTH' ? len(v) : fine(v), null));
    s.add('IFCRELDEFINESBYPROPERTIES', id(key, 'qto rel'), null, null, null, [of], s.add('IFCELEMENTQUANTITY', id(key, 'qto'), null, set, null, null, qs));
  };
  const group = (key: string, of: Ref, list: readonly Ref[]): void => void (list.length && s.add('IFCRELAGGREGATES', id(key, 'parts'), null, null, null, of, list));
  const say = (t: string): string | null => t.trim() || null;

  // --- 사업 · 대지 · 건물 -----------------------------------------------------------------------
  const project = s.add('IFCPROJECT', id(m.key, 'project'), null, m.title, null, null, null, null, [model], units);
  const siteAt = place(null, 0, 0, 0);
  const site = s.add('IFCSITE', id(m.key, 'site'), null, null, null, null, siteAt, null, null, word('ELEMENT'), null, null, null, null, null);
  const houseAt = place(siteAt, 0, 0, 0);
  const house = s.add('IFCBUILDING', id(m.key, 'building'), null, m.title, null, null, houseAt, null, null, word('ELEMENT'), null, null, null);
  group(`${m.key}\nproject`, project, [site]);
  group(`${m.key}\nsite`, site, [house]);

  const wallOf = (w: BimWall, at: Ref): Ref[] => {
    const own = place(at, w.at.x, w.at.y, 0, w.e);
    const to = (p: Vec2): Vec2 => ((d) => ({ x: d.x * w.e.x + d.y * w.e.y, y: d.y * w.e.x - d.x * w.e.y }))({ x: p.x - w.at.x, y: p.y - w.at.y });
    const parts = joined(w.parts.map((p) => p.map(to)));
    const items = parts.map((p) => prism(p, [], w.tall));
    paint(items, 'wall');
    const flat = parts.reduce((n, p) => n + signedOf(p), 0);
    const long = flat / w.t;
    const end = parts.reduce((n, p) => p.reduce((k, q) => Math.max(k, q.x), n), 0);
    const wall = s.add('IFCWALL', id(w.key), null, say(w.name), null, null, own, shape(items, [s.add('IFCSHAPEREPRESENTATION', axis, 'Axis', 'Curve2D', [s.add('IFCPOLYLINE', [pt2({ x: 0, y: 0 }), pt2({ x: end, y: 0 })])])]), say(w.mark), word('NOTDEFINED'));
    const made: Ref[] = [wall];
    let less = 0;
    for (const o of w.opens) {
      made.push(...openOf(o, w, wall, own));
      less += (o.u1 - o.u0) * (o.z1 - o.z0);
    }
    amounts(w.key, wall, 'Qto_WallBaseQuantities', [['LENGTH', 'Length', long], ['LENGTH', 'Width', w.t], ['LENGTH', 'Height', w.tall], ['AREA', 'GrossFootprintArea', flat / 1e6], ['AREA', 'GrossSideArea', (long * w.tall) / 1e6], ['AREA', 'NetSideArea', (long * w.tall - less) / 1e6], ['VOLUME', 'GrossVolume', (flat * w.tall) / 1e9], ['VOLUME', 'NetVolume', (flat * w.tall - less * w.t) / 1e9]]);
    return made;
  };
  /** 개구부 하나와 그 자리를 채운 것. 트인 데와 모르는 자리는 뚫기만 한다 */
  const openOf = (o: BimOpen, w: BimWall, wall: Ref, at: Ref): Ref[] => {
    const own = place(at, o.u0, 0, o.z0);
    const [wide, high] = [o.u1 - o.u0, o.z1 - o.z0];
    const hole = s.add('IFCOPENINGELEMENT', id(o.key, 'hole'), null, say(o.mark), null, null, own, shape([slab(wide, high, w.t + 2 * OVER)]), null, word('OPENING'));
    s.add('IFCRELVOIDSELEMENT', id(o.key, 'void'), null, null, null, wall, hole);
    if (o.kind !== 'door' && o.kind !== 'window') return [];
    const item = slab(wide, high, w.t);
    paint([item], o.kind);
    const fill = s.add(o.kind === 'door' ? 'IFCDOOR' : 'IFCWINDOW', id(o.key), null, say(o.mark), null, null, place(own, 0, 0, 0), shape([item]), say(o.mark), len(high), len(wide), word(o.kind === 'door' ? 'DOOR' : 'WINDOW'), word('NOTDEFINED'), null);
    s.add('IFCRELFILLSELEMENT', id(o.key, 'fill'), null, null, null, hole, fill);
    return [fill];
  };
  const roomOf = (r: BimRoom, at: Ref): Ref => {
    const ring = ringOf(r.ring);
    const o = ring[0]!;
    const to = (l: readonly Vec2[]): Vec2[] => ringOf(l).map((p) => ({ x: p.x - o.x, y: p.y - o.y }));
    const holes = r.holes.map(to).filter((l) => l.length > 2);
    const item = prism(to(ring), holes, r.tall);
    paint([item], 'room');
    const space = s.add('IFCSPACE', id(r.key), null, say(r.no), null, null, place(at, o.x, o.y, 0), shape([item]), say(r.name), word('ELEMENT'), word('NOTDEFINED'), null);
    const flat = signedOf(to(ring)) - holes.reduce((n, l) => n + signedOf(l), 0);
    const round = ring.reduce((n, p, i) => ((q) => n + Math.hypot(q.x - p.x, q.y - p.y))(ring[(i + 1) % ring.length]!), 0);
    amounts(r.key, space, 'Qto_SpaceBaseQuantities', [['LENGTH', 'GrossPerimeter', round], ['AREA', 'GrossFloorArea', signedOf(ring) / 1e6], ['AREA', 'NetFloorArea', flat / 1e6], ['VOLUME', 'NetVolume', (flat * r.tall) / 1e9]]);
    return space;
  };
  const postOf = (p: BimPost, at: Ref): Ref => {
    const ring = 'ring' in p.shape ? ringOf(p.shape.ring) : [];
    const c = 'ring' in p.shape ? { x: ring.reduce((n, q) => n + q.x, 0) / ring.length, y: ring.reduce((n, q) => n + q.y, 0) / ring.length } : p.shape.c;
    const item = 'ring' in p.shape
      ? prism(ring.map((q) => ({ x: q.x - c.x, y: q.y - c.y })), [], p.tall)
      : s.add('IFCEXTRUDEDAREASOLID', s.add('IFCCIRCLEPROFILEDEF', word('AREA'), null, s.add('IFCAXIS2PLACEMENT2D', pt2({ x: 0, y: 0 }), null), len(p.shape.r)), home, up, len(p.tall));
    paint([item], 'post');
    const post = s.add('IFCCOLUMN', id(p.key), null, say(p.name), null, null, place(at, c.x, c.y, 0), shape([item]), say(p.name), word('COLUMN'));
    const flat = 'ring' in p.shape ? signedOf(ring) : Math.PI * p.shape.r ** 2;
    amounts(p.key, post, 'Qto_ColumnBaseQuantities', [['LENGTH', 'Length', p.tall], ['AREA', 'CrossSectionArea', flat / 1e6], ['VOLUME', 'GrossVolume', (flat * p.tall) / 1e9]]);
    return post;
  };
  /** 바닥판: 위가 층의 높이다. 뚫린 데는 둘레 안의 둘레로 적는다(명세는 개구부로 뚫는 것도 허락한다) */
  const slabOf = (p: BimSlab, at: Ref): Ref => {
    const ring = ringOf(p.ring);
    const o = ring[0]!;
    const to = (l: readonly Vec2[]): Vec2[] => ringOf(l).map((q) => ({ x: q.x - o.x, y: q.y - o.y }));
    const holes = p.holes.map(to).filter((l) => l.length > 2);
    const item = prism(to(ring), holes, p.t);
    paint([item], 'slab');
    const slab = s.add('IFCSLAB', id(p.key), null, null, null, null, place(at, o.x, o.y, -p.t), shape([item]), null, word('FLOOR'));
    const [gross, net] = [signedOf(ring), signedOf(ring) - holes.reduce((n, l) => n + signedOf(l), 0)];
    const round = ring.reduce((n, q, i) => ((r) => n + Math.hypot(r.x - q.x, r.y - q.y))(ring[(i + 1) % ring.length]!), 0);
    amounts(p.key, slab, 'Qto_SlabBaseQuantities', [['LENGTH', 'Width', p.t], ['LENGTH', 'Perimeter', round], ['AREA', 'GrossArea', gross / 1e6], ['AREA', 'NetArea', net / 1e6], ['VOLUME', 'GrossVolume', (gross * p.t) / 1e9], ['VOLUME', 'NetVolume', (net * p.t) / 1e9]]);
    return slab;
  };
  const storeyOf = (t: BimStorey): Ref => {
    const at = place(houseAt, 0, 0, t.z);
    const storey = s.add('IFCBUILDINGSTOREY', id(t.key), null, say(t.name), null, null, at, null, null, word('ELEMENT'), len(t.z));
    if (t.high !== null) amounts(t.key, storey, 'Qto_BuildingStoreyBaseQuantities', [['LENGTH', 'GrossHeight', t.high]]);
    const own = [...t.walls.flatMap((w) => wallOf(w, at)), ...t.posts.map((p) => postOf(p, at)), ...(t.slabs ?? []).map((p) => slabOf(p, at))];
    if (own.length) s.add('IFCRELCONTAINEDINSPATIALSTRUCTURE', id(t.key, 'holds'), null, null, null, own, storey);
    group(t.key, storey, t.rooms.map((r) => roomOf(r, at)));
    return storey;
  };
  group(`${m.key}\nbuilding`, house, m.storeys.map(storeyOf));
  return s.text('IFC4', 'ViewDefinition [notYetAssigned]', `${m.title}.ifc`, when, by);
}
