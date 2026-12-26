/**
 * 견준 도면 한 짝을 종이에 놓을 그림으로(791차 — 여러 도면 비교의 PDF). 워커에서 돈다. 화면의 COMPARE와 같이 뒤 도면을 바탕에 두고 그 위에 앞에만 있는 것과
 * 뒤에만 있는 것을 색으로 덧그린다. 구름(sets.ts)과 번호를 매기는 차례는 하나씩 열어 견준 바뀐 것 목록과 같고, 번호를 놓는 법은 화면의 번호(callouts.ts)와 같다: 바뀐 것을
 * 가리지 않고, 몰려 있으면 「12 ~ 17」로 묶는다
 * 배치는 종이에 그린 것만 그린다: 뷰포트 너머의 모형은 모형의 쪽에 있다
 */
import type { CadDocument, Entity, FaceEntity, LineEntity, LwPolylineEntity, MTextEntity } from '../../core/model';
import { MODEL_SPACE, entityDefaults } from '../../core/model';
import { packLw } from '../../core/lwpoly';
import { createNewDocument } from '../../core/newdoc';
import { BoxList } from '../../render/displaylist';
import type { SceneMessage } from '../../worker/protocol';
import { type Affine, affApply } from '../geom/math';
import { entityBounds } from '../geom/query';
import { type Item, type Layout, layoutCallouts } from './callouts';
import type { Change } from './changes';
import { type SheetName, type SheetSides, type SpaceChanges, type Whole, compareSpaces } from './diff';
import { type Figure, figureOf } from './figures';
import { isChangeMark } from './marks';
import { type RowFacts, factsOf, groupChanges } from './rows';
import { type Box, type ChangeSet, boxValid, changeSets, cloudArc, cloudOf, compareMargin, diagonal, setOutlines, unionBox } from './sets';
import type { CompareOptions } from './signature';

export interface SheetOptions extends CompareOptions {
  rcMargin: number;
  rcShape: number;
  /** 그림을 놓을 자리(mm)와 번호 글자의 높이(mm) */
  area: { w: number; h: number };
  tag: number;
}

export interface NumberedRow extends RowFacts {
  no: number;
}

/** 그림의 한 켜: 바탕(뒤 도면 전체), 뒤에만 있는 것, 앞에만 있는 것(통째로 옮겨진 도면이면 m만큼 옮겨 놓는다), 구름과 번호 */
export interface SheetLayer {
  role: 'base' | 'after' | 'before' | 'mark';
  scene: SceneMessage;
  m?: Affine;
}

export interface DiffSheet {
  /** 배치 이름. 모형이면 빈 글 */
  name: string;
  /** 모형에 든 도면 한 장(797차) */
  sheet?: SheetName;
  rows: NumberedRow[];
  whole: Whole | null;
  /** 자리가 없어 그림에 적지 않은 번호의 수 */
  aside: number;
  /** 그릴 자리(도면 좌표). 그릴 것이 없으면 null */
  rect: [number, number, number, number] | null;
  layers: SheetLayer[];
}

/** 공간의 장면을 그린다. hidden에 든 최상위 객체는 뺀다 */
export type Draw = (doc: CadDocument, space: string, hidden?: ReadonlySet<string>) => SceneMessage;

/** 번호를 놓는 셈이 쓰는 칸: 종이 1 mm */
const PX = 5;

const grow = (b: Box, d: number): Box => ({ minX: b.minX - d, minY: b.minY - d, maxX: b.maxX + d, maxY: b.maxY + d });

function moveBox(b: Box, m: Affine | null): Box {
  if (!m) return b;
  const at = [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]].map(([x, y]) => affApply(m, { x: x!, y: y! }));
  return unionBox(at.map(({ x, y }) => ({ minX: x, minY: y, maxX: x, maxY: y })))!;
}

export interface Drawn {
  scene: SceneMessage;
  boxes: BoxList;
  /** 넣은 번호와 표를 뺀 범위 */
  bounds: Box | null;
}

export function drawn(doc: CadDocument, key: string, draw: Draw): Drawn {
  const scene = draw(doc, key);
  const boxes = scene.boxes ? new BoxList(scene.boxes) : BoxList.from(scene.list.entities);
  const own = new Set((doc.blocks.get(key)?.entities ?? []).flatMap((e) => (isChangeMark(e) ? [e.handle] : [])));
  const { minX, minY, maxX, maxY } = scene.list;
  const all = { minX, minY, maxX, maxY };
  return { scene, boxes, bounds: own.size ? unionBox([...boxes].filter((b) => !own.has(b.handle))) : boxValid(all) ? all : null };
}

/** 그린 장면의 상자. 통째로 옮겨진 도면의 앞 객체는 장면의 상자를 m만큼 옮긴다(객체는 이미 옮긴 사본이다 — diff.ts) */
function boxOf(e: Entity, d: Drawn, doc: CadDocument, m: Affine | null = null): Box | null {
  const i = d.boxes.indexOf(e.handle);
  const b = i < 0 ? undefined : d.boxes.at(i);
  if (boxValid(b)) return moveBox({ minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY }, m);
  try {
    return entityBounds(e, doc);
  } catch {
    return null;
  }
}

/** 바뀐 공간마다 그림 하나 */
export async function diffSheets(before: CadDocument, after: CadDocument, options: SheetOptions, draw: Draw, sides?: SheetSides | null): Promise<DiffSheet[]> {
  const { spaces } = await compareSpaces(before, after, options, sides, true);
  const out: DiffSheet[] = [];
  for (const s of spaces) if (s.list.length) out.push(sheetOf(s.docs?.before ?? before, s.docs?.after ?? after, s, options, draw));
  return out;
}

function sheetOf(before: CadDocument, after: CadDocument, s: SpaceChanges, o: SheetOptions, draw: Draw): DiffSheet {
  const [now, old] = [drawn(after, s.key.after, draw), drawn(before, s.key.before, draw)];
  const m = s.whole?.motion.m ?? null;
  // 바뀐 것마다 [뒤의 상자, 앞의 상자]. 차례는 비교 세션과 같다: 뒤의 것들, 앞의 것들
  const sides = [
    ...s.list.flatMap((c) => (c.after ? [{ c, e: c.after, side: 0 as const, box: boxOf(c.after, now, after) }] : [])),
    ...s.list.flatMap((c) => (c.before ? [{ c, e: c.before, side: 1 as const, box: boxOf(c.before, old, before, m) }] : [])),
  ];
  const boxes = sides.map((x) => x.box);
  const extent = unionBox([now.bounds, old.bounds && moveBox(old.bounds, m), ...boxes]);
  const diag = diagonal(extent);
  const margin = compareMargin(diag, o.rcMargin);
  const sets = changeSets(boxes, extent, margin);
  const setOf = new Int32Array(sides.length).fill(-1);
  sets.forEach((x, k) => x.items.forEach((i) => (setOf[i] = k)));
  const place = new Map<Change, number>();
  sides.forEach(({ c }, i) => {
    if (setOf[i]! >= 0 && !place.has(c)) place.set(c, setOf[i]!);
  });
  // 구름의 차례(위에서 아래, 왼쪽에서 오른쪽)로 번호를 매긴다
  const list = s.list.map((c, i) => ({ c, i })).sort((x, y) => ((p, q) => (p === q ? x.i - y.i : p - q))(place.get(x.c) ?? sets.length, place.get(y.c) ?? sets.length)).map(({ c }) => c);
  const groups = groupChanges(list);
  const rows = groups.map((of, i): NumberedRow => ({ ...factsOf(of, before, after), no: i + 1 }));
  const sheet: DiffSheet = { name: s.name, ...(s.sheet ? { sheet: s.sheet } : {}), rows, whole: s.whole, aside: 0, rect: null, layers: [] };
  if (!extent) return sheet;

  const at = new Map<Change, number>();
  groups.forEach((of, i) => of.forEach((c) => at.set(c, i + 1)));
  const spots = new Map<string, { no: number; figs: Figure[] }>();
  sides.forEach(({ c, e, box }, i) => {
    if (!box || setOf[i]! < 0) return;
    const no = at.get(c)!;
    const fig = figureOf(e, box);
    const had = spots.get(`${no} ${setOf[i]}`);
    if (had) had.figs.push(fig);
    else spots.set(`${no} ${setOf[i]}`, { no, figs: [fig] });
  });
  // 종이는 확대할 수 없으므로 바뀌지 않은 글도 비킨다
  const moved = new Set(sides.map((x) => x.e.handle));
  const marks = markSheet({ sets, boxes, extent, spots: [...spots.values()], words: wordBoxes(now, after, s.key.after, moved) }, o);
  sheet.aside = marks.aside;
  sheet.rect = marks.rect;

  const only = (doc: CadDocument, key: string, side: 0 | 1): SheetLayer[] => {
    const keep = new Set(sides.flatMap((x) => (x.side === side ? [x.e.handle] : [])));
    if (!keep.size) return [];
    const hide = new Set((doc.blocks.get(key)?.entities ?? []).flatMap((e) => (keep.has(e.handle) ? [] : [e.handle])));
    return [{ role: side ? 'before' : 'after', scene: draw(doc, key, hide), ...(side && m ? { m } : {}) }];
  };
  sheet.layers = [{ role: 'base', scene: now.scene }, ...only(before, s.key.before, 1), ...only(after, s.key.after, 0), { role: 'mark', scene: draw(marks.doc, MODEL_SPACE) }];
  return sheet;
}

/** 번호가 비킬 글들의 상자. but에 든 객체는 뺀다 */
export const wordBoxes = (d: Drawn, doc: CadDocument, key: string, but: ReadonlySet<string>): Box[] => {
  const words = new Set((doc.blocks.get(key)?.entities ?? []).flatMap((e) => (/TEXT|LEADER|TOLERANCE/.test(e.type) && !but.has(e.handle) ? [e.handle] : [])));
  return words.size ? [...d.boxes].filter((b) => words.has(b.handle) && boxValid(b)) : [];
};

export interface Marks {
  sets: readonly ChangeSet[];
  boxes: readonly (Box | null)[];
  extent: Box;
  /** 번호마다 가리킬 것들 */
  spots: readonly { no: number; figs: Figure[] }[];
  /** 비킬 글들 */
  words: readonly Box[];
}

/** 구름을 두르고 번호를 놓아, 그것만 든 도면과 그릴 자리를 짓는다. 여러 도면 점검의 PDF(edit/check/sheet.ts)도 쓴다 */
export function markSheet({ sets, boxes, extent, spots, words }: Marks, o: Pick<SheetOptions, 'rcMargin' | 'rcShape' | 'area' | 'tag'>): { rect: NonNullable<DiffSheet['rect']>; aside: number; doc: CadDocument } {
  const diag = diagonal(extent);
  const margin = compareMargin(diag, o.rcMargin);
  const arc = cloudArc(diag, margin);
  const clouds = sets.flatMap((x) => setOutlines(x, boxes, margin, o.rcShape).map((l) => cloudOf(l, arc))).filter((v) => v.length > 1);
  // 구름의 호는 여백 밖으로 불룩하다. 도면의 바깥에도 번호를 놓을 자리를 둔다
  const room = grow(extent, margin + arc / 2);
  const pad = 4 * o.tag;
  const unit = Math.max((room.maxX - room.minX) / (o.area.w - 2 * pad), (room.maxY - room.minY) / (o.area.h - 2 * pad)) || 1;
  const [cx, cy] = [(room.minX + room.maxX) / 2, (room.minY + room.maxY) / 2];
  const [x0, y1] = [cx - (o.area.w / 2) * unit, cy + (o.area.h / 2) * unit];
  // 종이의 칸(y는 아래로)에서 번호를 놓고 도면 좌표로 되돌린다
  const k = PX / unit;
  const flat = (b: Box): Box => ({ minX: (b.minX - x0) * k, minY: (y1 - b.maxY) * k, maxX: (b.maxX - x0) * k, maxY: (y1 - b.minY) * k });
  const items = [...spots].sort((x, y) => x.no - y.no).map(({ no, figs }): Item => ({ no, figs: figs.map((f) => ({ box: flat(f.box), line: f.line && f.line.map((v, i) => (i % 2 ? y1 - v : v - x0) * k) })) }));
  const h = o.tag * PX;
  const lay = (keep: readonly Box[]): Layout => layoutCallouts(items, { minX: 0, minY: 0, maxX: o.area.w * PX, maxY: o.area.h * PX }, [], (t) => ({ w: Math.ceil((t.length * 0.8 + 1) * h), h: Math.ceil(1.9 * h) }), undefined, keep);
  // 글을 비키느라 번호를 더 묶거나 빠뜨리면 가리킬 것만 비킨다
  const [shy, bold] = [words.length ? lay(words.map(flat)) : null, lay([])];
  const laid = shy && shy.aside.length <= bold.aside.length && shy.list.length >= bold.list.length ? shy : bold;
  const back = (x: number, y: number): { x: number; y: number } => ({ x: x0 + x / k, y: y1 - y / k });
  return { rect: [x0, y1 - o.area.h * unit, x0 + o.area.w * unit, y1], aside: laid.aside.length, doc: markDrawing(clouds, laid.list, back, h / k) };
}

/** 구름과 번호만 든 도면. back = 종이의 칸에서 도면 좌표로, h = 번호 글자의 높이(도면 단위) */
function markDrawing(clouds: ReturnType<typeof cloudOf>[], list: Layout['list'], back: (x: number, y: number) => { x: number; y: number }, h: number): CadDocument {
  const doc = createNewDocument('metric');
  const { entities } = doc.blocks.get(MODEL_SPACE)!;
  const base = (aci: number, lineweight: number) => ({ ...entityDefaults(), layer: '0', color: { aci }, lineweight, handle: `M${entities.length.toString(16)}` });
  const ring = (pts: { x: number; y: number; bulge?: number }[], lineweight: number): void => void entities.push({ ...base(30, lineweight), type: 'LWPOLYLINE', ...packLw(pts.map((p) => ({ bulge: 0, startWidth: 0, endWidth: 0, ...p }))), closed: true, plinegen: false, constantWidth: 0, elevation: 0 } as LwPolylineEntity);
  const square = (b: Box, lineweight: number): void => ring([back(b.minX, b.minY), back(b.maxX, b.minY), back(b.maxX, b.maxY), back(b.minX, b.maxY)], lineweight);
  for (const c of clouds) ring(c, 35);
  for (const { text, box, link, round } of list) {
    if (round) square(grow(round, 2), 9);
    const [a, b] = link.map((p) => ({ ...back(p.x, p.y), z: 0 }));
    entities.push({ ...base(30, 18), type: 'LINE', start: a, end: b } as LineEntity);
    // 네모 아래의 선과 글이 번호와 겹쳐 읽히지 않게 속을 종이 색으로 채운다
    const [p, q, r, t] = [[box.minX, box.minY], [box.maxX, box.minY], [box.minX, box.maxY], [box.maxX, box.maxY]].map(([x, y]) => ({ ...back(x!, y!), z: 0 })) as FaceEntity['points'];
    entities.push({ ...base(9, 0), color: { aci: 9, rgb: 0xfefefe }, type: 'SOLID', points: [p, q, r, t], invisibleEdges: 0 } as FaceEntity);
    square(box, 25);
    entities.push({ ...base(7, 0), type: 'MTEXT', insert: { ...back((box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2), z: 0 }, height: h, width: 0, attachment: 5, drawingDirection: 1, text, style: 'Standard', rotation: 0, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 } as MTextEntity);
  }
  return doc;
}
