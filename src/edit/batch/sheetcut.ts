/**
 * 모형에 든 도면 한 장(modelsheets.ts)에 드는 것을 가려 새 도면으로 나누고, 도면마다 배치를 만든다(797차). 워커에서 돈다. 처음 도면은 바꾸지 않는다.
 * AutoCAD에서 찾지 못한 기능이라 모두 정한 것이다.
 *  - 테두리 안에 조금이라도 그려진 것은 그 도면의 것이다. 테두리에 걸친 것은 자르지 않고 통째로 넣고, 두 테두리에 걸친 것은 두 도면에 다 넣는다. 몇 개인지 말한다
 *  - 이웃한 도면이 변을 함께 쓰면 그 선은 두 도면에 다 넣는다. 제 변이 따로 있으면 이웃의 테두리는 넣지 않는다
 *  - 어느 테두리에도 들지 않는 것은 어느 도면에도 넣지 않고 몇 개인지 말한다
 *  - 새 도면의 좌표는 처음 그대로다. 쓰는 블록 · 도면층 · 스타일만 따라간다(WBLOCK과 같은 셈 — util/wblock.ts)
 *  - 그룹은 그 도면에 든 객체만으로 다시 묶는다(799차). 두 도면에 걸친 그룹은 저마다의 객체로 묶고, 하나만 남으면 묶지 않는다
 *  - 새 도면의 모형 페이지 설정은 그 테두리를 창으로, 그 용지와 축척이다(798차): 열어서 바로 뽑을 수 있다. 돌려 놓은 도면에는 적지 않는다: 창은 화면의 가로세로에 나란한 네모뿐이다
 *  - 낸 파일은 다시 읽어 두 가지로 견준다: 담은 객체들이 처음과 같은지(packcheck.ts), 테두리 안의 그림이 처음 도면의 그 자리와 같은지(가리는 셈과 따로 셈한다)
 */
import type { BlockDef, BlockRecord, CadDocument, Entity, Layer, Layout, LayoutObject, SortEntsTableObject, Vec2, ViewportEntity } from '../../core/model';
import { MODEL_SPACE, entityDefaults, normalizeHandle, tableKey } from '../../core/model';
import { defaultLayout } from '../../core/finalize';
import { mediaName } from '../../app/papers';
import { layoutViewports, paperInfo } from '../../app/paperinfo';
import { saveLosses } from '../../app/saveloss';
import { type DisplayList, GLYPH_STRIDE, SEG_STRIDE, TRI_STRIDE } from '../../render/displaylist';
import { ColorKind, type StyleSpec, WidthKind } from '../../render/styles';
import type { SceneMessage, WriteWarning } from '../../worker/protocol';
import { currentScale, modelLtFactor } from '../annoscale/vars';
import { entityBounds, insertionPoint } from '../geom/query';
import { layoutDictionary } from '../layertools/clone';
import { type Purged, purgeAll } from '../purge';
import { seedAllocator } from '../refedit/workset';
import { type EditOp, applyOps } from '../session';
import { groupDictionary, listGroups } from '../util/groups';
import { buildWblockDocument } from '../util/wblock';
import type { CheckResult } from './check';
import type { ModelSheet } from './modelsheets';
import { checkPacked } from './packcheck';

type Corners = readonly Vec2[];
/** 화면의 걸침 폴리곤 고르기(app/pick.ts Picker)와 객체의 그림 */
export interface SheetPicker {
  selectPolygon(poly: Vec2[], crossing: boolean): string[];
  geometry(handle: string): { segs: number[] };
}

/** 도면마다 드는 것 */
export interface Pieces {
  /** 도면마다의 맨 위 객체들 */
  own: Set<string>[];
  /** 도면마다, 테두리 밖으로 나간 것과 다른 도면에도 든 것의 수. 변만 함께 쓰는 선은 세지 않는다 */
  over: number[];
  shared: number[];
  /** 어느 도면에도 들지 않은 것 */
  outside: string[];
  /** 파일이 없어 어디에 그려지는지 모르는 외부 참조. 놓인 점이 어느 테두리 안이면 그 도면에, 아니면 모든 도면에 넣는다 */
  blind: string[];
}

/** 테두리를 d만큼 키운 네모(줄이려면 음수) */
export function grown(c: Corners, d: number): Vec2[] {
  const [ux, uy] = unit(c[0]!, c[1]!);
  const [vx, vy] = unit(c[0]!, c[3]!);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b], i) => ({ x: c[i]!.x + d * (a! * ux + b! * vx), y: c[i]!.y + d * (a! * uy + b! * vy) }));
}
const unit = (a: Vec2, b: Vec2): [number, number] => ((l) => [(b.x - a.x) / l, (b.y - a.y) / l] as [number, number])(Math.hypot(b.x - a.x, b.y - a.y) || 1);
const within = (c: Corners, x: number, y: number): boolean => c.every((a, i) => ((b) => (b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x) >= 0)(c[(i + 1) % c.length]!));
/** 변에서 이만큼까지는 변에 놓인 것으로 본다. 원점에서 아주 먼 도면에서는 고르기의 셈(geom/selpoly.ts)이 좌표의 끝자리만큼 넉넉해, 그보다 넓게 */
const slackOf = (s: Pick<ModelSheet, 'corners' | 'w' | 'h'>): number => Math.max(0.001 * Math.max(s.w, s.h), (3e-9 * (Math.abs(s.corners[0].x) + Math.abs(s.corners[0].y))) / Math.min(1, s.w, s.h));

/** 변을 두른 폭이 d의 두 배인 띠 */
const strip = (a: Vec2, b: Vec2, d: number): Vec2[] => (([x, y]) => ([[a, 1], [b, 1], [b, -1], [a, -1]] as const).map(([p, k]) => ({ x: p.x + k * d * y, y: p.y - k * d * x })))(unit(a, b));

/** 변을 따라 놓인 조각들(변의 처음을 0, 끝을 1로) */
function along(a: Vec2, b: Vec2, segs: readonly number[], tol: number): [number, number][] {
  const [ux, uy] = unit(a, b);
  const l = Math.hypot(b.x - a.x, b.y - a.y);
  const out: [number, number][] = [];
  for (let i = 0; i + 3 < segs.length; i += 4) {
    const [p, q, r, s] = [segs[i]! - a.x, segs[i + 1]! - a.y, segs[i + 2]! - a.x, segs[i + 3]! - a.y];
    if (Math.abs(p * uy - q * ux) > tol || Math.abs(r * uy - s * ux) > tol) continue;
    const [f, t] = [(p * ux + q * uy) / l, (r * ux + s * uy) / l];
    const [lo, hi] = [Math.max(0, Math.min(f, t)), Math.min(1, Math.max(f, t))];
    if (hi - lo > (4 * tol) / l) out.push([lo, hi]);
  }
  return out;
}
/** 덮지 않은 토막들. gap보다 짧은 것은 뺀다 */
function holes(list: [number, number][], gap: number): [number, number][] {
  const out: [number, number][] = [];
  let end = 0;
  for (const [a, b] of [...list, [1, 1] as [number, number]].sort((x, y) => x[0] - y[0])) {
    if (a - end > gap) out.push([end, a]);
    end = Math.max(end, b);
  }
  return out;
}

/** 일의 양: 도면마다 모형의 상자를 한 번 훑고, 테두리에 걸친 객체의 그림을 본다. drawn = 그림의 상자가 있는 객체들 */
export function piecesOf(doc: CadDocument, sheets: readonly Pick<ModelSheet, 'corners' | 'w' | 'h'>[], pick: SheetPicker, drawn: ReadonlySet<string>): Pieces {
  const all = doc.blocks.get(MODEL_SPACE)?.entities ?? [];
  const own = sheets.map(() => new Set<string>());
  const cross = sheets.map(() => new Set<string>());
  const over = sheets.map(() => 0);
  sheets.forEach((s, i) => {
    const tol = slackOf(s);
    const inside = new Set(pick.selectPolygon(grown(s.corners, tol), false));
    for (const h of pick.selectPolygon(grown(s.corners, -tol), true)) cross[i]!.add(h);
    for (const h of [...inside, ...cross[i]!]) own[i]!.add(h);
    over[i] = [...cross[i]!].filter((h) => !inside.has(h)).length;
    // 제 선으로 덮이지 않은 변은 거기에 놓인 이웃의 선도 이 도면의 것이다
    s.corners.forEach((a, k) => {
      const b = s.corners[(k + 1) % 4]!;
      const on = pick.selectPolygon(strip(a, b, tol), true).map((h) => ({ h, parts: along(a, b, pick.geometry(h).segs, tol) })).filter((x) => x.parts.length);
      const gap = (8 * tol) / Math.hypot(b.x - a.x, b.y - a.y);
      for (const [lo, hi] of holes(on.filter((x) => own[i]!.has(x.h)).flatMap((x) => x.parts), gap)) for (const x of on) if (x.parts.some(([f, t]) => Math.min(t, hi) - Math.max(f, lo) > gap / 2)) own[i]!.add(x.h);
    });
  });
  // 그림이 없는 것(빈 문자 · 숨긴 객체 · 불러오지 않은 외부 참조)은 놓인 점으로
  const blind: string[] = [];
  for (const e of all) {
    if (drawn.has(e.handle) || own.some((o) => o.has(e.handle))) continue;
    const ref = e.type === 'INSERT' && !!((doc.blocks.get(tableKey(e.block))?.flags ?? 0) & 4);
    const p = spotOf(e, doc);
    const at = p ? sheets.flatMap((s, i) => (within(grown(s.corners, slackOf(s)), p.x, p.y) ? [i] : [])) : [];
    if (ref) blind.push(e.handle);
    for (const i of ref && !at.length ? sheets.map((_, k) => k) : at) own[i]!.add(e.handle);
  }
  const count = new Map<string, number>();
  for (const c of cross) for (const h of c) count.set(h, (count.get(h) ?? 0) + 1);
  return { own, over, shared: cross.map((c) => [...c].filter((h) => count.get(h)! > 1).length), outside: all.flatMap((e) => (own.some((o) => o.has(e.handle)) ? [] : [e.handle])), blind };
}
function spotOf(e: Entity, doc: CadDocument): Vec2 | null {
  try {
    const b = e.type === 'INSERT' ? null : entityBounds(e, doc);
    if (b && Number.isFinite(b.minX + b.maxX + b.minY + b.maxY)) return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
    return insertionPoint(e) ?? null;
  } catch {
    return null;
  }
}

// --- 나누기 --------------------------------------------------------------------------

/** 그 객체들만 든 도면. 도면마다 통째로 베끼지 않게 먼저 덜어 낸다. 배치는 비운 첫 것만 남는다 */
function lightened(doc: CadDocument, keep: ReadonlySet<string>): CadDocument {
  const model = doc.blocks.get(MODEL_SPACE)!;
  const entities = model.entities.filter((e) => keep.has(e.handle));
  const papers = doc.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).sort((a, b) => a.tabOrder - b.tabOrder);
  const blocks = new Map(doc.blocks).set(MODEL_SPACE, { ...model, entities });
  const gone = new Set(papers.map((l) => tableKey(l.blockName)));
  for (const k of gone) if (blocks.has(k)) blocks.set(k, { ...blocks.get(k)!, entities: [] });
  const entityIndex = new Map<string, Entity>();
  for (const [k, b] of blocks) if (k === MODEL_SPACE || !gone.has(k)) for (const e of b.entities) put(entityIndex, e);
  // 덜어 낸 객체에 딸린 것(치수의 연관 · 확장 사전)은 함께 덜어 낸다
  const lost = (h: string | undefined): boolean => {
    for (let i = 0, at = h && normalizeHandle(h); at && i < 50; i++) {
      const o = doc.objects.get(at);
      if (!o) return doc.entityIndex.has(at) && !entityIndex.has(at);
      at = o.owner && normalizeHandle(o.owner);
    }
    return false;
  };
  const objects = new Map([...doc.objects].filter(([, o]) => !lost(o.owner)).map(([k, o]) => [k, o.type === 'SORTENTSTABLE' ? { ...o, entries: (o as SortEntsTableObject).entries.filter((x) => entityIndex.has(normalizeHandle(x.entity))) } : o] as const));
  return { ...doc, blocks, entityIndex, objects };
}
function put(at: Map<string, Entity>, e: Entity): void {
  at.set(e.handle, e);
  if (e.type === 'INSERT') for (const a of e.attribs) at.set(a.handle, a);
}

export interface Cut {
  /** 모형의 페이지 설정에 용지와 축척을 적었다 */
  setup: boolean;
  doc: CadDocument;
  /** 견줄 처음 도면: 담은 객체들만 든 것 */
  first: CadDocument;
  purged: Purged;
  /** 담은 객체의 수와, 옮기지 못한 수 */
  n: number;
  skipped: number;
}

/** 도면 한 장을 새 도면으로 */
export function cutSheet(doc: CadDocument, sheet: Pick<ModelSheet, 'corners' | 'w' | 'h' | 'turn' | 'paper' | 'per'>, keep: ReadonlySet<string>): Cut {
  const first = lightened(doc, keep);
  const { doc: out, entities, skipped } = buildWblockDocument(first, { kind: 'objects', handles: [...keep], base: { x: 0, y: 0 } });
  regroup(doc, out);
  purgeAll(out);
  // 열면 그 도면이 보이게
  const active = out.vports.find((v) => v.name.toUpperCase() === '*ACTIVE');
  const mid = { x: (sheet.corners[0].x + sheet.corners[2].x) / 2, y: (sheet.corners[0].y + sheet.corners[2].y) / 2 };
  if (active) {
    // 돌려 놓인 도면은 그것을 두른 네모만큼
    const [bw, bh] = [2 * Math.max(...sheet.corners.map((p) => Math.abs(p.x - mid.x))), 2 * Math.max(...sheet.corners.map((p) => Math.abs(p.y - mid.y)))];
    const height = 1.06 * Math.max(bh, bw / (active.aspect > 0 ? active.aspect : 1.6));
    out.vports = [...out.vports.filter((v) => v.name.toUpperCase() !== '*ACTIVE'), { ...active, center: mid, height, lowerLeft: { x: 0, y: 0 }, upperRight: { x: 1, y: 1 } }];
  }
  const setup = Math.abs(Math.sin(sheet.turn / 2)) < 1e-6;
  if (setup) out.layouts = out.layouts.map((l) => (tableKey(l.blockName) === MODEL_SPACE ? { ...l, plot: plotOf(sheet, l.plot) } : l));
  // 견줄 처음 도면에도 비운 첫 배치만 둔다
  const kept = new Set(out.layouts.map((l) => tableKey(l.blockName)));
  const base = { ...first, layouts: first.layouts.filter((l) => kept.has(tableKey(l.blockName))), blocks: new Map([...first.blocks].filter(([k, b]) => kept.has(k) || !/^\*(?:MODEL|PAPER)_SPACE/i.test(b.name))) };
  const names = <T extends { name: string }>(was: ReadonlyMap<string, T>, now: ReadonlyMap<string, T>): string[] => [...was].flatMap(([k, r]) => (now.has(k) ? [] : [r.name]));
  const purged = { layers: names(base.layers, out.layers), blocks: names(base.blocks, out.blocks), linetypes: names(base.linetypes, out.linetypes), textStyles: names(base.textStyles, out.textStyles), dimStyles: names(base.dimStyles, out.dimStyles) };
  return { setup, doc: out, first: base, purged, n: entities, skipped };
}
/** 처음 도면의 그룹을 새 도면에 든 객체로 다시 묶는다. WBLOCK(util/wblock.ts)은 그룹을 옮기지 않는다 */
function regroup(from: CadDocument, to: CadDocument): void {
  const dict = groupDictionary(to);
  if (!dict) return;
  for (const { name, handle, group } of listGroups(from)) {
    const entities = group.entities.map(normalizeHandle).filter((h) => to.entityIndex.has(h));
    if (!entities.length || (entities.length === 1 && group.entities.length > 1)) continue;
    const after = { ...group, owner: dict.handle, reactors: [dict.handle], entities };
    delete after.dwgRaw;
    to.objects.set(normalizeHandle(handle), after);
    dict.entries.set(name, handle);
  }
}
/** 다시 읽은 파일에서 이름이나 묶인 객체가 다른 그룹의 수. 객체 구역이 없는 R12 DXF에는 그룹을 적을 데가 없다 */
function groupGap(cut: CadDocument, made: CadDocument): number {
  if (made.version === 'AC1009') return 0;
  const told = (d: CadDocument): Set<string> => new Set(listGroups(d).map(({ name, group }) => `${name.toUpperCase()}\n${group.entities.map(normalizeHandle).sort().join()}`));
  const [a, b] = [told(cut), told(made)];
  return [...a].filter((x) => !b.has(x)).length + [...b].filter((x) => !a.has(x)).length;
}
/** 테두리를 창으로, 그 용지의 가운데에 그 축척으로. 플롯 스타일과 선가중치의 고르기는 처음 도면의 것이다 */
function plotOf({ corners: [a, , c], paper: { key, w, h }, per }: Pick<ModelSheet, 'corners' | 'paper' | 'per'>, was: Layout['plot']): Layout['plot'] {
  return { ...was, pageSetupName: '', printerName: 'DWG To PDF.pc3', paperName: mediaName(key || `USER_${w}x${h}`, w, h), paperWidth: w, paperHeight: h, margins: [0, 0, 0, 0], plotOrigin: { x: 0, y: 0 }, windowMin: { x: a.x, y: a.y }, windowMax: { x: c.x, y: c.y }, plotType: 4, scaleNumerator: 1, scaleDenominator: per, paperUnits: 1, rotation: 0, standardScaleType: 16, flags: (was.flags & ~16) | 1024 | 4 };
}
/** 다시 읽은 파일의 모형 페이지 설정이 적은 것과 다른지. 페이지 설정을 담지 않는 옛 판이면 null */
function plotGap(cut: Cut, made: CadDocument): boolean | null {
  const [a, b] = [cut.doc, made].map((d) => d.layouts.find((l) => tableKey(l.blockName) === MODEL_SPACE)?.plot);
  if (!cut.setup || !a || !b || b.plotType !== 4) return null;
  const far = (p: number, q: number): boolean => Math.abs(p - q) > 1e-6 * (1 + Math.abs(p));
  return far(a.windowMin.x, b.windowMin.x) || far(a.windowMin.y, b.windowMin.y) || far(a.windowMax.x, b.windowMax.x) || far(a.windowMax.y, b.windowMax.y) || far(a.paperWidth, b.paperWidth) || far(a.paperHeight, b.paperHeight) || far(a.scaleDenominator / a.scaleNumerator, b.scaleDenominator / b.scaleNumerator) || a.paperName !== b.paperName;
}

/** 낸 파일을 다시 읽은 것(made)이 담은 객체들과 같은지, 테두리 안의 그림이 처음 도면의 그 자리와 같은지. draw = 두 도면을 같은 정밀도로 그리는 것 */
export async function checkCut(cut: Cut, made: CadDocument, warnings: readonly WriteWarning[], sheet: Pick<ModelSheet, 'corners' | 'w' | 'h'>, was: SceneMessage, draw: (doc: CadDocument) => SceneMessage): Promise<CheckResult & { picture: number; setup: boolean }> {
  const r = await checkPacked(cut.first, { docs: [], links: [] }, made, { bind: false, purge: true, paths: [] }, warnings, cut.purged);
  // 낮은 판으로 바꿔 쓴 종류가 있으면 그림도 달라진다
  const picture = saveLosses(warnings).length ? 0 : pictureGap(was, draw(made), sheet);
  const plot = plotGap(cut, made);
  return { ...r, other: r.other + +!!plot + groupGap(cut.doc, made), picture, setup: plot === false };
}

// --- 그림 견주기 ----------------------------------------------------------------------

/** 테두리 안의 그림을 도면층과 색마다 잰 것: 선의 길이, 채운 넓이, 글자의 수와 크기와 자리 */
type Ink = Map<string, Float64Array>;

const styleKey = (s: StyleSpec, layers: SceneMessage['layers']): string => [s.colorKind, s.colorKind === ColorKind.Layer ? layers[s.color]?.name : s.color, layers[s.layer]?.name, s.freezeLayers.map((i) => layers[i]?.name).join(), s.widthKind, s.widthKind === WidthKind.Layer ? layers[s.width]?.name : s.width, s.alpha <= -3 ? layers[-3 - s.alpha]?.name : s.alpha, s.flags].join('|').toUpperCase();

/** 일의 양: 네모에 걸친 묶음의 조각을 한 번씩 */
export function inkIn(scene: SceneMessage, c: Corners): Ink {
  const { list } = scene;
  const out: Ink = new Map();
  const keys = scene.styles.map((s) => styleKey(s, scene.layers));
  const add = (style: number, at: number, v: number): void => {
    const k = keys[style] ?? '';
    let a = out.get(k);
    if (!a) out.set(k, (a = new Float64Array(6)));
    a[at]! += v;
  };
  const xs = c.map((p) => p.x);
  const ys = c.map((p) => p.y);
  const [x0, y0, x1, y1] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  for (const k of list.chunks) {
    if (k.maxX < x0 || k.minX > x1 || k.maxY < y0 || k.minY > y1) continue;
    // 도면에서 먼 원점의 끝자리를 잃지 않게 묶음의 좌표에서 자른다
    const q = c.map((p) => ({ x: p.x - k.ox, y: p.y - k.oy }));
    for (const [buf, n] of [[k.segs, k.segCount], [k.tsegs, k.tsegCount]] as const) {
      const [f, u] = [new Float32Array(buf), new Uint32Array(buf)];
      for (let i = 0; i < n; i++) {
        const o = i * SEG_STRIDE;
        const t = clipped(q, f[o]!, f[o + 1]!, f[o + 2]!, f[o + 3]!);
        if (t > 0) add(u[o + 5]!, 0, t * Math.hypot(f[o + 2]! - f[o]!, f[o + 3]! - f[o + 1]!));
      }
    }
    for (const [buf, n] of [[k.tris, k.triCount], [k.ttris, k.ttriCount]] as const) {
      const [f, u] = [new Float32Array(buf), new Uint32Array(buf)];
      for (let i = 0; i < n; i++) {
        const o = i * 3 * TRI_STRIDE;
        const a = areaIn(q, [0, 1, 2].map((j) => ({ x: f[o + j * TRI_STRIDE]!, y: f[o + j * TRI_STRIDE + 1]! })));
        if (a > 0) add(u[o + 3]!, 1, a);
      }
    }
  }
  letters(list, c, add);
  for (let i = 0; i + 6 < list.xlines.length; i += 7) {
    const [x, y, dx, dy, ray] = list.xlines.slice(i, i + 5) as [number, number, number, number, number];
    const far = (Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x - x0, y - y0)) / (Math.hypot(dx, dy) || 1);
    const [a, b] = [ray ? 0 : -far, far];
    const t = clipped(c, x + a * dx, y + a * dy, x + b * dx, y + b * dy);
    if (t > 0) add(list.xlines[i + 6]!, 0, t * (b - a) * Math.hypot(dx, dy));
  }
  return out;
}
/** 글자는 놓인 점이 변에 가까울수록 적게 센다: 변에 꼭 놓인 글자가 끝자리 때문에 들고 나지 않게 */
function letters(list: DisplayList, c: Corners, add: (style: number, at: number, v: number) => void): void {
  const f = new Float32Array(list.glyphs.instances);
  const d = 0.002 * Math.hypot(c[2]!.x - c[0]!.x, c[2]!.y - c[0]!.y);
  for (const r of list.glyphs.runs)
    for (let k = r.start; k < r.start + r.count; k++) {
      const o = k * GLYPH_STRIDE;
      const [x, y] = [f[o + 4]! + f[o + 5]!, f[o + 6]! + f[o + 7]!];
      let deep = Infinity;
      c.forEach((a, i) => {
        const [ux, uy] = unit(a, c[(i + 1) % 4]!);
        deep = Math.min(deep, ux * (y - a.y) - uy * (x - a.x));
      });
      if (!(deep > 0)) continue;
      const w = Math.min(1, deep / d);
      const code = list.glyphs.glyphs[r.glyph]!.ch?.codePointAt(0) ?? 1;
      add(f[o + 9]!, 2, w);
      add(f[o + 9]!, 3, w * code);
      add(f[o + 9]!, 4, w * Math.hypot(f[o]!, f[o + 1]!));
      add(f[o + 9]!, 5, w * (x - c[0]!.x + y - c[0]!.y));
    }
}
/** 볼록한 네모 안에 든 몫(0 ~ 1) */
function clipped(c: Corners, x0: number, y0: number, x1: number, y1: number): number {
  let [lo, hi] = [0, 1];
  for (let i = 0; i < c.length; i++) {
    const [a, b] = [c[i]!, c[(i + 1) % c.length]!];
    const [p, q] = [(b.x - a.x) * (y0 - a.y) - (b.y - a.y) * (x0 - a.x), (b.x - a.x) * (y1 - a.y) - (b.y - a.y) * (x1 - a.x)];
    if (p < 0 && q < 0) return 0;
    if (p < 0) lo = Math.max(lo, p / (p - q));
    else if (q < 0) hi = Math.min(hi, p / (p - q));
  }
  return Math.max(0, hi - lo);
}
function areaIn(c: Corners, tri: Vec2[]): number {
  let poly = tri;
  for (let i = 0; i < c.length && poly.length; i++) {
    const [a, b] = [c[i]!, c[(i + 1) % c.length]!];
    const side = (p: Vec2): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    const next: Vec2[] = [];
    poly.forEach((p, k) => {
      const q = poly[(k + 1) % poly.length]!;
      const [s, t] = [side(p), side(q)];
      if (s >= 0) next.push(p);
      if (s >= 0 !== t >= 0) next.push({ x: p.x + (s / (s - t)) * (q.x - p.x), y: p.y + (s / (s - t)) * (q.y - p.y) });
    });
    poly = next;
  }
  let sum = 0;
  poly.forEach((p, k) => ((q) => (sum += p.x * q.y - q.x * p.y))(poly[(k + 1) % poly.length]!));
  return Math.abs(sum) / 2;
}
/** 두 도면의 그 자리가 다른 도면층과 색의 수 */
export function pictureGap(was: SceneMessage, now: SceneMessage, s: Pick<ModelSheet, 'corners' | 'w' | 'h'>): number {
  const c = grown(s.corners, -slackOf(s));
  const [a, b] = [inkIn(was, c), inkIn(now, c)];
  const size = [s.w + s.h, s.w * s.h, 1, 1000, s.h, s.w + s.h];
  let n = 0;
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const [p, q] = [a.get(k) ?? new Float64Array(6), b.get(k) ?? new Float64Array(6)];
    if (size.some((unit, i) => Math.abs(p[i]! - q[i]!) > 1e-3 * Math.max(Math.abs(p[i]!), Math.abs(q[i]!)) + 1e-4 * unit)) n++;
  }
  return n;
}

// --- 배치로 만들기 ----------------------------------------------------------------------

/** 배치 이름에 쓸 수 없는 글자 */
const BAD = /[<>/\\":;?*|,=`]/g;
/** 이름을 겹치지 않게. has = 이미 있는 이름(대문자) */
export function freeNames(names: readonly string[], has: Iterable<string> = []): string[] {
  const taken = new Set([...has].map(tableKey));
  return names.map((n) => {
    let out = n;
    for (let i = 2; taken.has(tableKey(out)); i++) out = `${n} (${i})`;
    taken.add(tableKey(out));
    return out;
  });
}
export const layoutName = (s: string): string => s.replace(BAD, '-').replace(/\s+/g, ' ').trim().slice(0, 200);

export interface LayoutsMade {
  names: string[];
  /** 선종류의 간격이 모형과 다르게 보일 수 있다: 이 도면의 다른 배치가 쓰는 설정(PSLTSCALE)을 바꾸지 않았다 */
  dashes: boolean;
}

/** 도면마다 테두리만큼의 잠근 뷰포트 하나가 든 배치를 더한다. doc을 바로 고친다. names = 배치의 이름들 */
export function addSheetLayouts(doc: CadDocument, sheets: readonly ModelSheet[], names: readonly string[]): LayoutsMade {
  const alloc = seedAllocator(doc);
  const nh = (): string => alloc.newHandle();
  const free = freeNames(names.map((n, i) => layoutName(n) || `${i + 1}`), doc.layouts.map((l) => l.name));
  const busy = doc.layouts.some((l) => tableKey(l.blockName) !== MODEL_SPACE && layoutViewports(doc, l).length > 0);
  const ops: EditOp[] = [];
  // 뷰포트의 틀은 인쇄하지 않는 도면층에
  const mask = doc.layers.get('DEFPOINTS');
  if (!mask) ops.push({ kind: 'layer', key: 'DEFPOINTS', before: null, after: { name: 'Defpoints', handle: nh(), flags: 0, color: { aci: 7 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: false, transparency: 255 } as Layer });
  const lt = modelLtFactor(doc);
  // 모형에서 보던 간격 그대로: 모형의 배율이 1이면 종이의 축척으로 줄이지 않는다
  const same = sheets.every((s) => Math.abs(lt / s.per - 1) < 1e-6);
  if (!same && !busy) doc.header.set('$PSLTSCALE', 0);
  const dashes = !same && (busy ? doc.header.get('$PSLTSCALE') !== 0 || Math.abs(lt - 1) > 1e-9 : Math.abs(lt - 1) > 1e-9);
  const anno = currentScale(doc);
  const dict = layoutDictionary(doc);
  const entries = new Map(dict?.entries);
  let tab = Math.max(0, ...doc.layouts.map((l) => l.tabOrder));
  let k = -1;
  const used = new Set(doc.blocks.keys());
  sheets.forEach((s, i) => {
    let blockName = '*Paper_Space';
    while (used.has(tableKey(blockName))) blockName = `*Paper_Space${++k}`;
    const key = tableKey(blockName);
    used.add(key);
    const [record, handle] = [nh(), nh()];
    const { w, h } = s.paper;
    const lay: Layout = { ...defaultLayout(free[i]!, blockName, ++tab), handle, blockRecord: record, flags: same || lt === 1 ? +same : 1 };
    lay.plot = { ...lay.plot, pageSetupName: '', printerName: 'DWG To PDF.pc3', paperName: mediaName(s.paper.key || `USER_${w}x${h}`, w, h), paperWidth: w, paperHeight: h, margins: [0, 0, 0, 0], plotOrigin: { x: 0, y: 0 }, scaleNumerator: 1, scaleDenominator: 1, paperUnits: 1, rotation: 0, plotType: 5, standardScaleType: 16, flags: 688 };
    const p = paperInfo({ ...lay, limitsMin: { x: 0, y: 0 }, limitsMax: { x: 0, y: 0 } }, null);
    [lay.limitsMin, lay.limitsMax] = [{ x: p.minX, y: p.minY }, { x: p.maxX, y: p.maxY }];
    const at = { x: (p.minX + p.maxX) / 2, y: (p.minY + p.maxY) / 2 };
    const view = (over: boolean): ViewportEntity => ({
      ...entityDefaults(),
      type: 'VIEWPORT',
      layer: over ? '0' : (mask?.name ?? 'Defpoints'),
      handle: nh(),
      owner: record,
      paperSpace: true,
      center: { ...at, z: 0 },
      width: over ? w : s.w / s.per,
      height: over ? h : s.h / s.per,
      status: over ? 1 : 2,
      id: over ? 1 : 2,
      viewCenter: over ? at : { x: 0, y: 0 },
      snapBase: { x: 0, y: 0 },
      snapSpacing: { x: 10, y: 10 },
      gridSpacing: { x: 10, y: 10 },
      viewDirection: { x: 0, y: 0, z: 1 },
      viewTarget: over ? { x: 0, y: 0, z: 0 } : { x: (s.corners[0].x + s.corners[2].x) / 2, y: (s.corners[0].y + s.corners[2].y) / 2, z: 0 },
      lensLength: 50,
      frontClip: 0,
      backClip: 0,
      viewHeight: over ? h : s.h,
      snapAngle: 0,
      twistAngle: over ? 0 : ((-s.turn % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI),
      circleSides: 1000,
      // 잠금(0x4000)
      flags: 32864 | (over ? 0 : 0x4000),
      frozenLayers: [],
      renderMode: 0,
      ucsPerViewport: true,
      ...(over || !anno?.handle ? {} : { annotationScale: anno.handle }),
    });
    const list = [view(true), view(false)];
    lay.viewport = list[0]!.handle;
    ops.push(
      { kind: 'blockRecord', key, before: null, after: { name: blockName, handle: record, flags: 0, layout: handle, insertUnits: 0, explodable: true, scalable: true } as BlockRecord },
      { kind: 'blockDef', key, before: null, after: { name: blockName, handle: nh(), recordHandle: record, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: list, endHandle: nh() } as BlockDef },
      { kind: 'object', key: handle, before: null, after: { type: 'LAYOUT', handle, ...(dict ? { owner: dict.handle, reactors: [dict.handle] } : {}), layout: lay } as LayoutObject },
      { kind: 'layout', key, before: null, after: lay },
    );
    entries.set(free[i]!, handle);
  });
  if (dict) ops.push({ kind: 'object', key: dict.handle, before: dict, after: { ...dict, entries, dwgRaw: undefined } });
  applyOps(doc, [...ops, ...alloc.finish()]);
  return { names: free, dashes };
}

/** 배치를 더한 파일을 다시 읽은 것이 처음 도면과 같고, 새 배치마다 뷰포트가 그 테두리를 그 축척으로 보는지. 다른 데의 수를 준다 */
export async function checkLayouts(first: CadDocument, made: CadDocument, sheets: readonly ModelSheet[], names: readonly string[], warnings: readonly WriteWarning[]): Promise<CheckResult> {
  const r = await checkPacked(first, { docs: [], links: [] }, made, { bind: false, purge: false, paths: [] }, warnings, {});
  // 더한 배치의 수만큼은 새로 생긴 것이다
  let other = Math.abs(r.other - names.length);
  sheets.forEach((s, i) => {
    const lay = made.layouts.find((l) => tableKey(l.name) === tableKey(names[i]!));
    const [v, ...more] = lay ? layoutViewports(made, lay) : [];
    if (!lay || !v || more.length) return void other++;
    const p = paperInfo(lay, null);
    const k = v.viewHeight / v.height;
    const [c, n] = [Math.cos(v.twistAngle), Math.sin(v.twistAngle)];
    // 뷰포트의 네 귀에 보이는 모형의 점: 비틀림만큼 되돌린다
    const seen = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
      const [x, y] = [v.viewCenter.x + (a! * v.width * k) / 2, v.viewCenter.y + (b! * v.height * k) / 2];
      return { x: v.viewTarget.x + c * x + n * y, y: v.viewTarget.y - n * x + c * y };
    });
    const tol = 1e-6 * (s.w + s.h) + 1e-9 * (Math.abs(s.corners[0].x) + Math.abs(s.corners[0].y));
    if (seen.some((q, j) => Math.hypot(q.x - s.corners[j]!.x, q.y - s.corners[j]!.y) > tol) || Math.abs(k / s.per - 1) > 1e-6 || Math.abs((p.maxX - p.minX) * p.mmPerUnit - s.paper.w) > 0.01 || Math.abs((p.maxY - p.minY) * p.mmPerUnit - s.paper.h) > 0.01) other++;
  });
  return { ...r, other };
}
