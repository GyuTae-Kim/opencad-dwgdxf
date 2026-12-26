/**
 * 도면 하나에 개정을 표시하는 차례(REVISIONSET — 806차): 앞 판과 견주고(edit/compare), 달라진 자리를 골라(regions.ts) 놓을 곳으로 옮기고, 묶어 구름과 번호를 넣고(clouds.ts), 개정 표에 줄을
 * 넣는다(revtable.ts · revrow.ts). 워커와 열린 도면이 함께 쓰고, 화면을 모른다. 정한 것이다
 *  - 배치의 뷰포트에 보이는 것은 보이는 배치마다 종이에, 어느 배치에도 보이지 않는 것은 모형에 두른다. 모형에 도면이 여럿이면 도면마다
 *  - 세모의 번호는 개정 번호다: 그 도면의 개정 표에 넣은 번호와 같다
 *  - 다시 돌리면 같은 번호로 넣은 구름과 세모를 새로 넣고, 표의 그 줄을 고친다
 */
import type { AttribEntity, BlockDef, CadDocument, Entity, InsertEntity, Layer, LwPolylineEntity, Vec2, ViewportEntity } from '../../core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../core/model';
import { packLw } from '../../core/lwpoly';
import { unitSettings } from '../../core/units';
import { layoutViewports, paperInfo } from '../../app/paperinfo';
import type { TextEngine } from '../../text/layout';
import { editDrawing } from '../batch/apply';
import type { CellEdit, DrawingChange } from '../batch/job';
import type { TitleMap } from '../batch/drawntitle';
import type { ModelSheet } from '../batch/modelsheets';
import { NAMES, NUMBERS, bareTag } from '../batch/titletags';
import { type TitleRow, guessTitles, readTitles } from '../batch/titles';
import { type Change } from '../compare/changes';
import { type SheetSides, type SpaceChanges, compareSpaces } from '../compare/diff';
import { factsOf, groupChanges } from '../compare/rows';
import { crosses } from '../compare/figures';
import type { Box } from '../compare/sets';
import { boxTree, climb } from '../pdfsnap';
import { missingAppOps } from '../editcmds2/appid';
import { entityBounds } from '../geom/query';
import { modelToPaper } from '../viewtools/vpsync';
import type { EditOp, EditSession } from '../session';
import { type Bunch, bunched, cloudsOf, tagSpots } from './clouds';
import type { CloudFacts, ReviseJob, ReviseReport, Skip } from './job';
import { REVISE_APP, isCloud, isTag, readReviseMark, reviseMark } from './mark';
import { blank, likeNo, nextNo, sameNo } from './number';
import { type Region, Regions, regionOf } from './regions';
import { writeRow } from './revrow';
import { type RevTable, findRevTables } from './revtable';

const LABEL = 'REVISIONSET';
/** 넣는 도면층과 색 */
export const LAYERS = { cloud: ['개정-구름', 1], tag: ['개정-번호', 1], past: ['개정-이전', 8] } as const;
const BLOCK = '개정-번호';
const TAG = 'REV';
/** 목록에 보이는, 구름 하나에 든 줄의 수 */
const TOLD = 6;

export interface ReviseEnv {
  text: TextEngine;
  tolerance: number;
  /** 모형에 도면이 여럿이면 저마다에 드는 것과, 뒤 도면의 테두리들 */
  sides: SheetSides | null;
  sheets: readonly ModelSheet[];
  /** 외부 참조를 풀어 놓은 사본들. 견주는 것은 이것으로 한다 */
  views?: { before: CadDocument; after: CadDocument } | null;
  /** 글로 적은 표제란의 자리표들 */
  maps?: readonly TitleMap[];
  /** 도면에 넣는 이름의 말 */
  word: (ko: string) => string;
}
type Made = Omit<ReviseReport, 'source' | 'wrote' | 'warnings' | 'same'>;
/** 표 객체에 넣은 글들. 쓴 파일을 다시 읽어 확인할 때 쓴다: 옛 판에서는 표가 그림 블록의 참조로 적힌다 */
export type Revised = Made & { changes: DrawingChange[] };

/** 두를 것 하나와 그 자리들(놓인 공간의 좌표) */
interface Item {
  c: Change;
  s: SpaceChanges;
  regions: Region[];
}
/** 구름을 놓을 데 하나: 배치의 종이나, 모형이나, 모형에 든 도면 한 장 */
interface Target {
  key: string;
  space: string;
  place: string;
  /** 구름이 바로 서는 방향과, 종이 1 mm가 몇 도면 단위인지 */
  angle: number;
  per: number;
  regions: { pts: Vec2[]; of: number }[];
}

/** 네모와 겹친 데의 점들. 속이 찬 것은 다각형으로, 길은 토막마다 자른다. 겹치지 않으면 null */
function clipped(r: Region, b: Box): Region | null {
  const sides: ((p: Vec2) => number)[] = [(p) => p.x - b.minX, (p) => b.maxX - p.x, (p) => p.y - b.minY, (p) => b.maxY - p.y];
  const cut = (p: Vec2, q: Vec2, f: (p: Vec2) => number): Vec2 => ((t) => ({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t }))(f(p) / (f(p) - f(q)));
  if (r.solid) {
    let pts = r.pts;
    for (const f of sides) pts = pts.flatMap((p, i) => ((q) => [...(f(p) >= 0 ? [p] : []), ...(f(p) * f(q) < 0 ? [cut(p, q, f)] : [])])(pts[(i + 1) % pts.length]!));
    return pts.length ? { solid: true, pts } : null;
  }
  if (r.pts.length === 1) return sides.every((f) => f(r.pts[0]!) >= 0) ? r : null;
  const out: Vec2[] = [];
  for (let i = 1; i < r.pts.length; i++) {
    let seg: [Vec2, Vec2] | null = [r.pts[i - 1]!, r.pts[i]!];
    for (const f of sides) {
      if (!seg) break;
      const [p, q]: [Vec2, Vec2] = seg;
      seg = f(p) < 0 && f(q) < 0 ? null : f(p) < 0 ? [cut(p, q, f), q] : f(q) < 0 ? [p, cut(p, q, f)] : seg;
    }
    if (seg) out.push(...seg);
  }
  return out.length ? { solid: false, pts: out } : null;
}

const titleTag = (r: TitleRow): boolean => r.cells.some((c) => [...NUMBERS, ...NAMES].some((re) => re.test(bareTag(c.tag))));
/** 표제란의 객체들 */
function titleOwn(rows: readonly TitleRow[]): Set<string> {
  const blocks = guessTitles([rows.filter((r) => r.drawn || titleTag(r))]);
  return new Set(rows.filter((r) => !r.inBlock && (r.drawn || (titleTag(r) && blocks.has(tableKey(r.block))))).flatMap((r) => r.drawn?.handles ?? [r.handle]));
}
const REV = /^(?:개정|개정번호|판|판번호|변경번호)$|^(?:DWG|SHEET)?REV(?:ISION)?(?:NO|NUM|NUMBER)?$|^版(?:本|次)?$|^(?:改訂|修订|修訂)(?:番号|号|號|版本|版次)?$/;

export async function revise(before: CadDocument, after: CadDocument, job: ReviseJob, env: ReviseEnv, session: EditSession): Promise<Revised> {
  const { word } = env;
  const { tables, behind } = findRevTables(after);
  const was = findRevTables(before).tables;
  // 앞 개정의 세모에도 번호의 속성이 있다: 표제란이 아니다
  const rows = readTitles(after, env.maps).rows.filter((r) => r.drawn || !((e) => e && isTag(e, after))(after.entityIndex.get(r.handle)));
  const titled = new Set([...titleOwn(rows), ...titleOwn(readTitles(before, env.maps).rows), ...[...tables, ...was].flatMap((t) => [...t.own])]);
  const inTable = (space: string, b: Box | null): boolean => !!b && [...tables, ...was].some((t) => t.space === space && ((pad) => b.minX >= t.box.minX - pad && b.maxX <= t.box.maxX + pad && b.minY >= t.box.minY - pad && b.maxY <= t.box.maxY + pad)(0.6 * ((t.box.maxY - t.box.minY) / (t.lines.length + 1))));

  // --- 견주기 -------------------------------------------------------------------------
  const options = { tolerance: env.tolerance, text: true, hatch: true, props: 127 };
  const [old, now] = env.views ? [env.views.before, env.views.after] : [before, after];
  const { spaces } = await compareSpaces(old, now, options, env.sides, true);
  const also = new Set(job.also);
  const skipped: Partial<Record<Skip, number>> = {};
  const items: Item[] = [];
  /** 이번에 새로 그린 구름: 앞 개정의 것이 아니다 */
  const fresh = new Set<string>();
  for (const s of spaces) {
    const docs = { before: s.docs?.before ?? old, after: s.docs?.after ?? now };
    const at = new Regions(docs, options, also, (e) => titled.has(e.handle) || inTable(s.key.after, entityBounds(e, docs.after)));
    for (const c of s.list) {
      const told = await at.of(c);
      if (told.skip) {
        skipped[told.skip] = (skipped[told.skip] ?? 0) + 1;
        if (told.skip === 'mark' && c.kinds[0] === 'add') fresh.add(c.after!.handle);
      } else if (told.regions.length) items.push({ c, s, regions: told.regions });
    }
  }

  // --- 놓을 데 ------------------------------------------------------------------------
  const targets = new Map<string, Target>();
  const target = (key: string, make: () => Omit<Target, 'key' | 'regions'>): Target => {
    let t = targets.get(key);
    if (!t) targets.set(key, (t = { key, ...make(), regions: [] }));
    return t;
  };
  const views = after.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE && after.blocks.has(tableKey(l.blockName))).sort((a, b) => a.tabOrder - b.tabOrder).map((layout) => ({ layout, list: layoutViewports(after, layout).filter((v) => Math.abs(v.viewDirection.x) + Math.abs(v.viewDirection.y) < 1e-6 * Math.abs(v.viewDirection.z)) }));
  const paper = (l: (typeof views)[number]['layout']): Target => target(tableKey(l.blockName), () => ({ space: tableKey(l.blockName), place: l.name, angle: 0, per: 1 / paperInfo(l, null).mmPerUnit }));
  const model = modelFrame(after, env.sheets, job.denom);
  /** 바뀐 것이 있는 도면: 배치의 열쇠나 모형의 몇째 도면 */
  const changed = new Set<string>();
  let unseen = 0;
  items.forEach((item, of) => {
    const { c, s, regions } = item;
    if (s.key.after !== MODEL_SPACE) {
      const layout = views.find((v) => tableKey(v.layout.blockName) === s.key.after)?.layout;
      if (!layout) return;
      changed.add(s.key.after);
      for (const r of regions) paper(layout).regions.push({ pts: r.pts, of });
      return;
    }
    const layer = tableKey((c.after ?? c.before)!.layer);
    let seen = false;
    for (const { layout, list } of views)
      for (const v of list) {
        if (v.frozenLayers.some((k) => tableKey(k) === layer)) continue;
        const box = { minX: v.center.x - v.width / 2, minY: v.center.y - v.height / 2, maxX: v.center.x + v.width / 2, maxY: v.center.y + v.height / 2 };
        for (const r of regions) {
          const own = clipped({ solid: r.solid, pts: r.pts.map((p) => modelToPaper(v, p)) }, box);
          if (!own) continue;
          seen = true;
          changed.add(tableKey(layout.blockName));
          if (job.where !== 'model') paper(layout).regions.push({ pts: own.pts, of });
        }
      }
    const sheet = model.sheetOf(regions, s.sheet);
    changed.add(`${MODEL_SPACE}|${sheet}`);
    if (!seen && job.where !== 'model' && views.some((v) => v.list.length)) unseen++;
    if (job.where === 'model' || (!seen && job.where === 'auto')) for (const r of regions) target(`${MODEL_SPACE}|${sheet}`, () => ({ space: MODEL_SPACE, place: '', ...model.at(sheet) })).regions.push({ pts: r.pts, of });
  });

  // --- 개정 표와 표제란 ------------------------------------------------------------------
  const cells: CellEdit[] = [];
  const told: Made['tables'] = [];
  const changes: DrawingChange[] = [];
  const numbers = new Map<string, string>();
  const revCells = rows.flatMap((r) => (r.inBlock ? [] : r.cells.flatMap((c) => ((c.role === 'rev' || (!r.drawn && REV.test(bareTag(c.tag)))) && !c.hold && !tables.some((t) => t.lines.some((l) => Object.values(l).some((x) => x.at === c.at || x.seats?.some((s) => s.w.at === c.at)))) ? [{ r, c }] : []))));
  const sheetAt = (space: string, p: Vec2): string => (space === MODEL_SPACE ? `${MODEL_SPACE}|${model.sheetAt(p)}` : space);
  const rowAt = (r: TitleRow): string => {
    const space = after.layouts.find((l) => l.name === r.place)?.blockName ?? MODEL_SPACE;
    const e = after.entityIndex.get(r.drawn?.handles[0] ?? r.handle);
    const b = r.drawn?.box ?? (e && entityBounds(e, after));
    return sheetAt(tableKey(space), b ? { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 } : { x: 0, y: 0 });
  };
  const titleNo = (at: string): string => revCells.find(({ r }) => rowAt(r) === at)?.c.value.trim() ?? revCells[0]?.c.value.trim() ?? '';
  const one = tables.length === 1;
  const spot = new Map<RevTable, string>(tables.map((t) => [t, sheetAt(t.space, t.at)]));
  if (job.row && items.length)
    for (const t of tables) {
      const at = spot.get(t)!;
      // 도면이 여럿이면 바뀐 도면의 표에만
      if (!one && !changed.has(at)) {
        told.push({ place: t.place, form: t.form, no: '', date: '', lost: [], why: 'still' });
        continue;
      }
      const w = writeRow(after, session, t, job, titleNo(at), env.text);
      told.push(w.facts);
      cells.push(...w.cells);
      changes.push(...(w.done ?? []));
      if (!w.facts.why || w.facts.why === 'full') numbers.set(at, w.facts.no);
    }
  const usual = [...numbers.values()][0] ?? (job.no.trim() || (nextNo(titleNo('')) ?? (blank(titleNo('')) ? '1' : titleNo(''))));
  const noOf = (key: string): string => numbers.get(key) ?? usual;
  const titles: Made['titles'] = [];
  if (job.title && items.length)
    for (const { r, c } of revCells) {
      const at = rowAt(r);
      if (new Set(revCells.map((x) => rowAt(x.r))).size > 1 && !changed.has(at)) continue;
      const no = blank(c.value) ? noOf(at) : likeNo(plainNo(noOf(at)), c.value);
      if (no !== c.value.trim()) cells.push({ at: c.at, value: no });
    }
  if (cells.length) {
    const done = editDrawing(after, { attribs: [], finds: [], kinds: [], blocks: true, locked: job.locked, cells }, env.text, false, { session, label: LABEL });
    const by = new Map(done.map((d) => [d.at, d]));
    for (const { r, c } of revCells) for (const [k, d] of by) if (k === c.at.split(/[#/&=*]/)[0]) if (!d.why) titles.push({ place: r.place, before: d.before, after: d.after });
    told.forEach((f, i) => {
      if (f.why) return;
      const t = tables[i]!;
      const why = done.find((d) => d.why && t.lines.some((l) => Object.values(l).some((x) => x.at === d.at)))?.why;
      if (why) f.why = why === 'locked' ? 'locked' : 'field';
    });
  }

  // --- 앞 개정의 것 ----------------------------------------------------------------------
  const past = dress(after, session, job, fresh, (key) => noOf(key), usual, word);

  // --- 구름과 번호 -----------------------------------------------------------------------
  const clouds: CloudFacts[] = [];
  const ops: EditOp[] = [];
  const nh = (): string => session.newHandle();
  const drop = new Set(job.drop);
  let tagged = false;
  const crowd = new Crowd(after, new Map(views.map((v) => [tableKey(v.layout.blockName), v.list])));
  for (const t of targets.values()) {
    const k = t.per;
    const sizes = { gather: job.gather * k, margin: job.margin * k, arc: job.arc * k, size: job.size * k };
    const [c, s] = [Math.cos(t.angle), Math.sin(t.angle)];
    const into = (p: Vec2): Vec2 => ({ x: p.x * c + p.y * s, y: p.y * c - p.x * s });
    const back = (p: Vec2): Vec2 => ({ x: p.x * c - p.y * s, y: p.x * s + p.y * c });
    const idOf = (i: number): string => `${t.key}#${i + 1}`;
    const at = (id: string): number => (id.startsWith(`${t.key}#`) ? Number(id.slice(t.key.length + 1)) - 1 : -1);
    const merge = job.merge.map((l) => l.map(at).filter((i) => i >= 0)).filter((l) => l.length > 1);
    const list: Bunch[] = bunched(t.regions.map((r) => ({ pts: r.pts.map(into), of: r.of })), sizes, merge);
    const made = cloudsOf(list, sizes);
    const keep = made.filter((_, i) => !drop.has(idOf(i)));
    made.forEach((b, i) => {
      const own = groupChanges(b.items.map((x) => items[x]!.c));
      clouds.push({ id: idOf(i), place: t.place, n: b.items.length, at: rimOf(b.verts).map((p) => ((q) => [q.x, q.y])(back(p))), rows: own.slice(0, TOLD).map((of) => ((it) => factsOf(of, it.s.docs?.before ?? old, it.s.docs?.after ?? now))(items.find((x) => x.c === of[0])!)), ...(drop.has(idOf(i)) ? { dropped: true as const } : {}) });
    });
    if (!job.clouds || !keep.length) continue;
    const no = noOf(t.key);
    const owner = after.blocks.get(t.space)?.recordHandle;
    const base = (kind: 'cloud' | 'tag', i: number) => ({ ...entityDefaults(), handle: nh(), layer: word(LAYERS[kind][0]), ...(owner ? { owner } : {}), ...(t.space === MODEL_SPACE ? {} : { paperSpace: true as const }), xdata: [reviseMark({ kind, no, id: String(i + 1) })] });
    keep.forEach((b, i) => ops.push({ kind: 'add', block: t.space, entity: { ...base('cloud', i), type: 'LWPOLYLINE', ...packLw(b.verts.map((v) => ({ ...v, ...back(v) }))), closed: true, plinegen: false, constantWidth: 0, elevation: 0 } as LwPolylineEntity }));
    if (!job.tags) continue;
    tagged = true;
    const spots = await tagSpots(keep, sizes, crowd.in(t.space, into));
    const like = tagBlock(after, job.block);
    spots.forEach((p, i) => ops.push({ kind: 'add', block: t.space, entity: tagOf(after, like, back(p), { ...base('tag', i) }, no, sizes.size, t.angle, nh, word) }));
  }
  const layers = (['cloud', 'tag'] as const).filter((x) => x === 'cloud' ? ops.length : tagged);
  const pre: EditOp[] = ops.length ? [...missingAppOps(after, [REVISE_APP], nh), ...layers.flatMap((x) => layerOps(after, word(LAYERS[x][0]), LAYERS[x][1], nh)), ...(tagged && !tagBlock(after, job.block) ? blockOps(after, nh, word) : [])] : [];
  if (ops.length) session.commit({ label: LABEL, ops: [...pre, ...ops] });
  return { clouds, skipped, unseen, ...(job.where === 'paper' ? { bare: true as const } : {}), whole: spaces.some((s) => !!s.whole), tables: told, behind, titles, past, units: unitSettings(after), changes };
}

/** 구름의 꼭짓점들을 두른 네모의 네 귀 */
function rimOf(verts: readonly Vec2[]): Vec2[] {
  const b = verts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
  return [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }];
}

/** 앞에 붙은 말을 뗀 번호: 「REV.2」를 「A-2」의 꼴에 맞출 때 */
const plainNo = (s: string): string => /(\d+)\D*$/.exec(s)?.[1]?.replace(/^0+(?=\d)/, '') ?? s;

/** 모형에서의 방향과 축척: 테두리가 있으면 그 도면의 것, 없으면 고른 축척이나 글자의 크기(2.5 mm로 본다)에서 */
function modelFrame(doc: CadDocument, sheets: readonly ModelSheet[], denom: number) {
  const mm = { 1: 1 / 25.4, 2: 1 / 304.8, 4: 1, 5: 0.1, 6: 0.001, 14: 0.01 }[unitSettings(doc).insunits] ?? 1;
  const sure = sheets.filter((s) => s.sure);
  const x = doc.header.get('$UCSXDIR') as { x: number; y: number } | undefined;
  const ucs = x && typeof x === 'object' && (x.x || x.y) ? Math.atan2(x.y, x.x) : 0;
  let own: number | null = null;
  const guess = (): number => {
    if (own !== null) return own;
    const list = doc.blocks.get(MODEL_SPACE)?.entities ?? [];
    const h = list.flatMap((e) => ((e.type === 'TEXT' || e.type === 'MTEXT') && e.height > 0 ? [e.height] : [])).sort((a, b) => a - b);
    if (h.length) return (own = h[h.length >> 1]! / 2.5);
    // 글이 없으면 A1 한 장에 드는 크기로
    const b = list.reduce((m, e) => ((q) => (q ? { minX: Math.min(m.minX, q.minX), minY: Math.min(m.minY, q.minY), maxX: Math.max(m.maxX, q.maxX), maxY: Math.max(m.maxY, q.maxY) } : m))(e.type === 'XLINE' || e.type === 'RAY' ? null : entityBounds(e, doc)), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
    return (own = Math.max(b.maxX - b.minX, b.maxY - b.minY, 1e-9) / 800);
  };
  const inside = (s: ModelSheet, p: Vec2): boolean => s.corners.every((a, i) => ((b) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x) >= 0)(s.corners[(i + 1) % 4]!));
  const sheetAt = (p: Vec2): number => sure.findIndex((s) => inside(s, p));
  return {
    sheetAt,
    sheetOf: (regions: readonly Region[], name?: { number: string; name: string }): number => {
      const named = name && (name.number || name.name) ? sure.findIndex((s) => s.number === name.number && s.name === name.name) : -1;
      const pts = regions.flatMap((r) => r.pts);
      return named >= 0 ? named : sheetAt({ x: pts.reduce((n, p) => n + p.x / pts.length, 0), y: pts.reduce((n, p) => n + p.y / pts.length, 0) });
    },
    at: (i: number): { angle: number; per: number } => (sure[i] ? { angle: sure[i]!.turn, per: denom ? denom * mm : sure[i]!.per } : { angle: ucs, per: denom ? denom * mm : guess() }),
  };
}

/** 번호가 가리는 것의 무게: 글과 기호는 무겁고, 지나는 선은 가볍다. 배치면 뷰포트로 보이는 모형의 것까지. 자리는 구름이 바로 서는 좌표다 */
class Crowd {
  private readonly pts = new Map<Entity, Vec2[] | null>();
  constructor(
    private readonly doc: CadDocument,
    private readonly views: ReadonlyMap<string, readonly ViewportEntity[]>,
  ) {}

  /** 선의 점들이나, 속이 찬 것의 네 귀 */
  private ptsOf(e: Entity): Vec2[] | null {
    let p = this.pts.get(e);
    if (p === undefined) this.pts.set(e, (p = e.type === 'VIEWPORT' || e.type === 'XLINE' || e.type === 'RAY' || e.type === 'HATCH' ? null : (regionOf(e, this.doc)?.pts ?? null)));
    return p;
  }
  in(space: string, into: (p: Vec2) => Vec2): (b: Box) => number {
    const items: { box: Box; seg: [Vec2, Vec2] | null }[] = [];
    const put = (e: Entity, to: (p: Vec2) => Vec2, within?: Box): void => {
      const own = this.ptsOf(e)?.map(to);
      if (!own?.length) return;
      const one = (pts: readonly Vec2[], seg: [Vec2, Vec2] | null): void => {
        const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
        for (const p of pts) [box.minX, box.minY, box.maxX, box.maxY] = [Math.min(box.minX, p.x), Math.min(box.minY, p.y), Math.max(box.maxX, p.x), Math.max(box.maxY, p.y)];
        if (!within || (box.minX < within.maxX && box.maxX > within.minX && box.minY < within.maxY && box.maxY > within.minY)) items.push({ box, seg });
      };
      if (/^(?:LINE|LWPOLYLINE|POLYLINE|ARC|SPLINE|ELLIPSE|CIRCLE)$/.test(e.type)) for (let i = 1; i < own.length; i++) one([own[i - 1]!, own[i]!], [own[i - 1]!, own[i]!]);
      else one(own, null);
    };
    for (const e of this.doc.blocks.get(space)?.entities ?? []) put(e, into);
    for (const v of this.views.get(space) ?? []) {
      const own = { minX: v.center.x - v.width / 2, minY: v.center.y - v.height / 2, maxX: v.center.x + v.width / 2, maxY: v.center.y + v.height / 2 };
      for (const e of this.doc.blocks.get(MODEL_SPACE)?.entities ?? []) put(e, (p) => into(modelToPaper(v, p)), own);
    }
    const tree = boxTree(items.length, (i) => items[i]!.box);
    return (b) => climb(tree, (x0, y0, x1, y1) => x0 < b.maxX && x1 > b.minX && y0 < b.maxY && y1 > b.minY, Infinity)!.reduce((n, i) => ((s) => n + (!s ? 10 : crosses(s[0].x, s[0].y, s[1].x, s[1].y, b) ? 1 : 0))(items[i]!.seg), 0);
  }
}

/** 앞 개정의 구름과 세모에 고른 일을 하고, 같은 번호로 넣은 것은 뺀다 */
function dress(doc: CadDocument, session: EditSession, job: ReviseJob, fresh: ReadonlySet<string>, noOf: (key: string) => string, usual: string, word: (ko: string) => string): Made['past'] {
  const out = { clouds: 0, tags: 0, held: 0 };
  const ops: EditOp[] = [];
  const name = word(LAYERS.past[0]);
  let moved = false;
  for (const l of doc.layouts) {
    const key = tableKey(l.blockName);
    const list = doc.blocks.get(key)?.entities ?? [];
    for (let index = list.length - 1; index >= 0; index--) {
      const e = list[index]!;
      const [cloud, tag] = [isCloud(e), isTag(e, doc)];
      if (!cloud && !tag) continue;
      const own = readReviseMark(e);
      const again = !!own && [usual, noOf(key)].some((n) => sameNo(own.no, n)) && (tag ? job.tags : job.clouds);
      if (!again && (fresh.has(e.handle) || job.past === 'keep' || (tag && !job.pastTags))) continue;
      if (doc.layers.get(tableKey(e.layer))?.locked && !job.locked) {
        out.held++;
        continue;
      }
      if (again || job.past === 'erase') ops.push({ kind: 'remove', block: key, entity: e, index });
      else {
        moved = true;
        const quiet = <T extends Entity>(x: T): T => ({ ...x, layer: name, color: { aci: 256 }, transparency: -1 });
        ops.push({ kind: 'modify', block: key, before: e, after: e.type === 'INSERT' ? { ...quiet(e), attribs: e.attribs.map(quiet) } : quiet(e), index });
      }
      if (!again) out[tag ? 'tags' : 'clouds']++;
    }
  }
  if (!ops.length) return out;
  const off = job.past === 'hide';
  const had = doc.layers.get(tableKey(name));
  const layer: Layer = { ...(had ?? { name, handle: session.newHandle(), flags: 0, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3 }), color: { aci: LAYERS.past[1] }, off, plot: !off, transparency: off ? 255 : 100 } as Layer;
  session.commit({ label: LABEL, ops: [...(moved ? [{ kind: 'layer' as const, key: tableKey(name), before: had ?? null, after: layer }] : []), ...ops] });
  return out;
}

function layerOps(doc: CadDocument, name: string, aci: number, nh: () => string): EditOp[] {
  const key = tableKey(name);
  const before = doc.layers.get(key) ?? null;
  if (before && !before.off && !before.frozen) return [];
  // 꺼 둔 도면층에 넣으면 보이지 않는다
  return [{ kind: 'layer', key, before, after: before ? { ...before, off: false, frozen: false } : { name, handle: nh(), flags: 0, color: { aci }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } }];
}

const attdefOf = (b: BlockDef | undefined): AttribEntity | undefined => b?.entities.find((e): e is AttribEntity => e.type === 'ATTDEF' && !((e as AttribEntity).attFlags & 3));
/** 번호를 다는 블록: 고른 것이나, 앞 개정에 쓰던 것(놓인 크기도). 없으면 null */
function tagBlock(doc: CadDocument, name: string): { def: BlockDef; key: string; like: InsertEntity | null } | null {
  const own = name.trim() ? tableKey(name.trim()) : '';
  const placed = doc.layouts.flatMap((l) => doc.blocks.get(tableKey(l.blockName))?.entities ?? []).filter((e): e is InsertEntity => e.type === 'INSERT' && (own ? tableKey(e.block) === own : isTag(e, doc)));
  const key = own || (placed.at(-1) ? tableKey(placed.at(-1)!.block) : '');
  const def = doc.blocks.get(key);
  return def && attdefOf(def) ? { def, key, like: placed.at(-1) ?? null } : null;
}

const TRIANGLE = [[-1.55, -0.8], [1.55, -0.8], [0, 1.885]] as const;
function blockOps(doc: CadDocument, nh: () => string, word: (ko: string) => string): EditOp[] {
  const name = word(BLOCK);
  const key = tableKey(name);
  if (doc.blocks.has(key)) return [];
  const recordHandle = doc.blockRecords.get(key)?.handle ?? nh();
  const entities = [
    { ...entityDefaults(), type: 'LWPOLYLINE', layer: '0', handle: nh(), owner: recordHandle, ...packLw(TRIANGLE.map(([x, y]) => ({ x, y, bulge: 0, startWidth: 0, endWidth: 0 }))), closed: true, plinegen: false, constantWidth: 0, elevation: 0 },
    { ...entityDefaults(), type: 'ATTDEF', layer: '0', handle: nh(), owner: recordHandle, insert: { x: -0.4, y: -0.5, z: 0 }, alignPoint: { x: 0, y: 0, z: 0 }, height: 1, text: '1', rotation: 0, widthFactor: 1, oblique: 0, style: styleOf(doc), generation: 0, halign: 1, valign: 2, tag: TAG, attFlags: 0, prompt: word('개정 번호') },
  ] as Entity[];
  const def: BlockDef = { name, handle: nh(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags: 2, entities, endHandle: nh() };
  return [...(doc.blockRecords.has(key) ? [] : [{ kind: 'blockRecord' as const, key, before: null, after: { name, handle: recordHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true } }]), { kind: 'blockDef', key, before: null, after: def }];
}
const styleOf = (doc: CadDocument): string => (doc.textStyles.get('STANDARD') ?? [...doc.textStyles.values()].find((t) => t.name))?.name ?? 'Standard';

/** 번호 하나. 앞 개정의 블록이 있으면 그것과 같은 크기로 */
function tagOf(doc: CadDocument, own: ReturnType<typeof tagBlock>, p: Vec2, base: Pick<Entity, 'handle' | 'layer'> & object, no: string, size: number, angle: number, nh: () => string, word: (ko: string) => string): InsertEntity {
  const def = own?.def;
  const a = attdefOf(def);
  const scale = own?.like ? { ...own.like.scale } : def && a ? ((k) => ({ x: k, y: k, z: k }))(size / (a.height || 1)) : { x: size, y: size, z: size };
  // 세모의 글은 가운데에. 길면 안에 들게 줄인다
  const thin = Math.min(1, 1.8 / Math.max(1, [...no].length));
  const h = (a?.height ?? 1) * Math.abs(scale.y) * (def ? 1 : thin);
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  const o = def?.basePoint ?? { x: 0, y: 0 };
  const seat = a?.alignPoint && (a.halign || a.valign) ? a.alignPoint : a ? a.insert : { x: 0, y: 0 };
  // 블록의 글이 놓일 자리가 p가 되게: 세모는 글의 가운데가 원점이다
  const at = (q: { x: number; y: number }): Vec2 => ((x, y) => ({ x: p.x + x * c - y * s, y: p.y + x * s + y * c }))((q.x - o.x) * scale.x, (q.y - o.y) * scale.y);
  const e = {
    ...base,
    type: 'INSERT',
    block: def?.name ?? word(BLOCK),
    insert: { ...p, z: 0 },
    scale,
    rotation: angle,
    columnCount: 1,
    rowCount: 1,
    columnSpacing: 0,
    rowSpacing: 0,
    attribs: [],
  } as unknown as InsertEntity;
  const align = a ? a.halign || a.valign : 1;
  const q = at(seat);
  const [dx, dy] = [[...no].length * h * 0.4, h / 2];
  e.attribs = [
    {
      ...entityDefaults(),
      type: 'ATTRIB',
      handle: nh(),
      owner: e.handle,
      layer: a && tableKey(a.layer) !== '0' ? a.layer : e.layer,
      insert: { ...(align ? { x: q.x - dx * c + dy * s, y: q.y - dx * s - dy * c } : q), z: 0 },
      ...(align ? { alignPoint: { ...q, z: 0 } } : {}),
      height: h,
      text: no,
      rotation: angle + (a?.rotation ?? 0),
      widthFactor: a?.widthFactor ?? 1,
      oblique: a?.oblique ?? 0,
      style: a?.style ?? styleOf(doc),
      generation: 0,
      halign: a?.halign ?? 1,
      valign: a?.valign ?? 2,
      tag: a?.tag ?? TAG,
      attFlags: 0,
    } as AttribEntity,
  ];
  return e;
}
