/**
 * 배치 한꺼번에 만들기(LAYOUTSET — 801차): 자리마다 볼 것을 세고, 틀 배치를 베껴 뷰포트 · 글 · 도면층을 맞춘 배치를 만든다. 화면을 모른다. 모두 한 묶음이라 한 번에 되돌아간다.
 *
 * 이미 있는 배치와 모형은 건드리지 않는다. 도면에 더하는 것은 새 배치들과, 축척 목록에 없던 축척, 뷰포트를 둘 인쇄하지 않는 도면층뿐이다.
 * 일의 양: 볼 것은 모형의 객체를 한 번 보고 자리마다 치수와 주석 객체만. 만들기는 배치마다 틀의 객체를 한 번, 끝에 글을 한꺼번에
 */
import type { CadDocument, Layer, Vec2, ViewportEntity } from '../../core/model';
import { MODEL_SPACE, normalizeHandle, tableKey } from '../../core/model';
import type { TextEngine } from '../../text/layout';
import { layoutViewports, paperInfo } from '../../app/paperinfo';
import { addScales } from '../annoscale/edit';
import { ScaleIndex, annoState } from '../annoscale/represent';
import { type AnnoScale, defaultScales, factorOf, isMetric, readScaleList, sameRatio, scaleListOps, upper } from '../annoscale/scales';
import { allVisible, allVisibleOps } from '../annoscale/vars';
import { viewportScaleOps } from '../annoscale/vpscale';
import { editDrawing } from '../batch/apply';
import type { CellEdit } from '../batch/job';
import type { TitleMap } from '../batch/drawntitle';
import { scaleText } from '../batch/titletags';
import { dimVars, withDimVarsCache } from '../dim/vars';
import { layoutDrawOrder } from '../draworder';
import { insertionPoint } from '../geom/query';
import { listLayerStates } from '../layerstate/store';
import { LSF_FROZEN, LSF_OFF, LSF_VPFROZEN } from '../layerstate/record';
import type { EditOp, EditSession } from '../session';
import { wcmatch } from '../util/wildcard';
import { paperToModel, vpScale } from '../viewtools/vpsync';
import { cloneForLayout, dropLayoutOps, newLayoutOps } from './copy';
import { type Frame, type Values, fillWords, hasWords, readFrame } from './frame';
import { type Corners, denomOf, factorFor, fitsIn, fitting, shapeOf, showing } from './regions';

export interface RegionJob {
  corners: Corners;
  name: string;
  denom: number;
  /** 더 끌 도면층: 이름들(쉼표로, 와일드카드도) */
  off: string;
  /** 도면층 상태의 이름. 빈 글이면 틀의 뷰포트와 같게 */
  state: string;
}
export interface SheetJob {
  /** 배치의 이름 */
  layout: string;
  number: string;
  name: string;
  /** 틀의 뷰포트마다 앉힐 자리. null이면 그 뷰포트를 빼고 만든다 */
  regions: (RegionJob | null)[];
}
export interface LayoutJob {
  /** 틀로 쓸 배치의 이름 */
  frame: string;
  /** 바꿀 글: 글 자리 → 꼴 */
  patterns: Readonly<Record<string, string>>;
  sheets: SheetJob[];
  /** 자리만큼만 보이게 뷰포트를 줄인다 */
  shrink: boolean;
  /** 테두리가 인쇄되는 뷰포트를 인쇄하지 않는 도면층에 */
  hide: boolean;
  date: string;
  /** 만든 뒤 틀 배치를 지운다(기억한 틀을 넣어 쓴 때) */
  drop: boolean;
  /** 자리 안의 주석 객체에 그 축척의 표현을 더한다(807차) */
  annotate?: boolean;
  /** 글로 적은 표제란의 칸을 사람이 찍어 둔 자리표(titlemaps.ts) */
  maps?: readonly TitleMap[];
}

// --- 도면층 ----------------------------------------------------------------------------

export interface LayerPlan {
  frozen: string[];
  /** 도면에 없는 이름이나 무늬 */
  missing: string[];
  /** 상태에서는 켜졌는데 모형에서 꺼지거나 동결된 도면층: 배치에서도 보이지 않는다 */
  dark: string[];
}
/** 그 자리의 뷰포트에서 동결할 도면층. 외부 참조의 도면층(평면|가구)도 이름으로 고른다 */
export function layersFor(doc: CadDocument, frozen: readonly string[], r: Pick<RegionJob, 'off' | 'state'>): LayerPlan {
  const own = new Map<string, string>();
  const put = (n: string): void => void own.set(tableKey(n), doc.layers.get(tableKey(n))?.name ?? n);
  const out: LayerPlan = { frozen: [], missing: [], dark: [] };
  const state = r.state ? listLayerStates(doc).find((s) => tableKey(s.key) === tableKey(r.state))?.state : undefined;
  if (state) {
    for (const l of state.layers) {
      const have = doc.layers.get(tableKey(l.name));
      if (!have) continue;
      if (l.flags & (LSF_OFF | LSF_FROZEN | LSF_VPFROZEN)) put(l.name);
      else if (have.off || have.frozen) out.dark.push(have.name);
    }
  } else {
    if (r.state) out.missing.push(r.state);
    for (const n of frozen) if (doc.layers.has(tableKey(n))) put(n);
  }
  for (const w of r.off.split(',').map((t) => t.trim()).filter(Boolean)) {
    const hits = [...doc.layers.values()].filter((l) => wcmatch(l.name, w));
    if (!hits.length) out.missing.push(w);
    for (const l of hits) put(l.name);
  }
  out.frozen = [...own.values()];
  return out;
}

// --- 볼 것 -----------------------------------------------------------------------------

export interface RegionNote {
  /** 고른 축척이 틀의 뷰포트에 들어가는지 */
  fits: boolean;
  /** 들어가는 축척의 분모 */
  best: number;
  /** 이 자리를 이미 담은 배치들 */
  seen: string[];
  /** 전체 축척(DIMSCALE)이 이 축척과 다른 치수: 그 값마다 몇 개와, 용지에서의 글자 높이(mm) */
  dims: { scale: number; n: number; mm: number }[];
  /** 이 축척의 표현이 없는 주석 객체의 수 */
  anno: number;
  /** 축척 목록에 없어 더할 축척인지 */
  unlisted: boolean;
  layers: LayerPlan;
}

const cross = (a: Vec2, b: Vec2, p: Vec2): number => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
const within = (c: Corners, p: Vec2, slack = 0): boolean => c.every((a, i) => cross(a, c[(i + 1) % 4]!, p) >= -slack);

/** 도면 하나를 여러 번 물을 때 한 번만 훑는다 */
export class Scout {
  /** height = 전체 축척까지 곱한 글자 높이(도면 단위) */
  private readonly dims: { x: number; y: number; scale: number; height: number }[] = [];
  private readonly notes: { x: number; y: number; has: ReadonlyMap<string, unknown> }[] = [];
  private readonly scales: AnnoScale[];
  private readonly views: { name: string; key: string; vp: ViewportEntity }[];
  constructor(private readonly doc: CadDocument) {
    const idx = new ScaleIndex(doc);
    this.scales = readScaleList(doc);
    if (!this.scales.length) this.scales = defaultScales(isMetric(doc));
    withDimVarsCache(() => {
      for (const e of doc.blocks.get(MODEL_SPACE)?.entities ?? []) {
        const anno = e.xdict || e.xdata || e.type === 'INSERT' ? annoState(doc, e, idx) : null;
        const at = e.type === 'DIMENSION' ? e.textMid : anno && !anno.foreign ? insertionPoint(e) : null;
        if (!at) continue;
        if (anno && !anno.foreign) this.notes.push({ x: at.x, y: at.y, has: anno.byScale });
        else if (e.type === 'DIMENSION') {
          const v = dimVars(doc, e);
          this.dims.push({ x: at.x, y: at.y, scale: Number(v.raw.DIMSCALE ?? 1), height: v.txt });
        }
      }
    });
    this.views = doc.layouts.flatMap((l) => layoutViewports(doc, l).flatMap((vp) => (Math.abs(vp.viewDirection.x) + Math.abs(vp.viewDirection.y) < 1e-9 && vpScale(vp) > 0 ? [{ name: l.name, key: tableKey(l.blockName), vp }] : [])));
  }

  /** 그 축척의 이름. 목록에 없으면 null */
  nameOf(k: number): string | null {
    return this.scales.find((s) => sameRatio(s, { paper: k, drawing: 1 }) || Math.abs(factorOf(s) * k - 1) < 1e-6)?.name ?? null;
  }

  note(frame: Frame, slot: number, r: RegionJob): RegionNote {
    const { doc } = this;
    const s = shapeOf(r.corners);
    const k = factorFor(doc, r.denom, frame.mm);
    const at = frame.slots[slot] ?? frame.slots[0]!;
    const inside = <T extends Vec2>(list: readonly T[]): T[] => list.filter((p) => within(r.corners, p));
    const groups = new Map<number, { n: number; mm: number }>();
    for (const d of inside(this.dims)) {
      const tall = d.height * k * frame.mm;
      // 1이면 크기를 글자 높이로 정한 것이다: 읽을 수 없게 작거나 큰 것만 말한다. 0은 뷰포트를 따라간다
      if (!(d.scale > 0) || (d.scale === 1 ? tall >= 1.4 && tall <= 10 : Math.abs(d.scale * k - 1) < 0.01)) continue;
      const had = groups.get(d.scale);
      groups.set(d.scale, { n: (had?.n ?? 0) + 1, mm: had?.mm ?? +tall.toFixed(2) });
    }
    const name = this.nameOf(k);
    return {
      fits: fitsIn(s, at.rect, k, frame.mm),
      best: fitting(doc, s, at.rect, frame.mm),
      seen: [...new Set(this.views.flatMap(({ name: n, vp }) => {
        const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => paperToModel(vp, { x: vp.center.x + (i! * vp.width) / 2, y: vp.center.y + (j! * vp.height) / 2 })) as Corners;
        return r.corners.every((p) => within(c, p, 1e-3 * s.w * Math.hypot(c[1].x - c[0].x, c[1].y - c[0].y))) ? [n] : [];
      }))],
      dims: [...groups].map(([scale, g]) => ({ scale, ...g })),
      anno: name === null ? inside(this.notes).length : inside(this.notes).filter((x) => !x.has.has(name.toUpperCase())).length,
      unlisted: name === null,
      layers: layersFor(doc, at.frozen, r),
    };
  }
}

// --- 만들기 ----------------------------------------------------------------------------

/** 인쇄하지 않는 뷰포트의 도면층 */
const QUIET = 'VIEWPORT';

export interface Made {
  names: string[];
  /** 도면의 축척 목록에 더한 축척 */
  scales: string[];
  /** 새로 만들거나 쓴 뷰포트의 도면층. 옮기지 않았으면 빈 글 */
  layer: string;
  /** 축척의 표현을 더한 주석 객체의 수 */
  annotated: number;
}

/** 글을 바꾼 데만: 앞뒤의 같은 글자는 그 서식 그대로 둔다 */
function changeOf(at: string, before: string, after: string): CellEdit | null {
  if (before === after) return null;
  let [a, b] = [0, 0];
  while (a < before.length && a < after.length && before[a] === after[a]) a++;
  while (b < before.length - a && b < after.length - a && before[before.length - 1 - b] === after[after.length - 1 - b]) b++;
  // 글자를 끼우기만 하는 것(1/2 → 1/25)은 옆 글자까지 바꾼다: 그 자리의 서식을 받는다
  if (before.length - b === a) a ? a-- : b--;
  // 짝이 있는 글자를 가르지 않는다
  if (a > 0 && /[\ud800-\udbff]/.test(before[a - 1]!)) a--;
  if (b > 0 && /[\udc00-\udfff]/.test(before[before.length - b]!)) b--;
  return a > 0 || b > 0 ? { at: `${at}#${a}-${before.length - b}`, value: after.slice(a, after.length - b) } : { at, value: after };
}

export function makeLayouts(doc: CadDocument, session: EditSession, job: LayoutJob, engine: TextEngine, group: number): Made {
  const commit = (ops: EditOp[]): void => session.commit({ label: 'LAYOUTSET', ops, group });
  const newHandle = (): string => session.newHandle();
  const source = doc.layouts.find((l) => tableKey(l.name) === tableKey(job.frame) && tableKey(l.blockName) !== MODEL_SPACE);
  if (!source) throw new Error(`배치 "${job.frame}"이(가) 없습니다.`);
  const frame = readFrame(doc, source, job.maps);
  const { mm } = frame;
  const out: Made = { names: [], scales: [], layer: '', annotated: 0 };

  // 축척 목록: 배율마다 하나. 목록에 없는 축척은 주석 축척으로 고를 수 없어 더한다
  const factors = [...new Set(job.sheets.flatMap((s) => s.regions.flatMap((r) => (r ? [r.denom] : []))))].map((d) => [d, factorFor(doc, d, mm)] as const);
  const listed = readScaleList(doc);
  const wanted: AnnoScale[] = listed.length ? listed : defaultScales(isMetric(doc));
  const match = (list: readonly AnnoScale[], k: number): AnnoScale | undefined => list.find((s) => Math.abs((s.paper / s.drawing / k) - 1) < 1e-9);
  const extra: AnnoScale[] = [];
  for (const [d, k] of factors) {
    if (match([...wanted, ...extra], k)) continue;
    const names = new Set([...wanted, ...extra].map((s) => tableKey(s.name)));
    const ratio = scaleText(d).replace('/', ':');
    // 용지와 도면의 단위가 다르면(미터로 그린 도면) 같은 이름의 다른 비가 이미 있을 수 있다
    const own = freeRatio(ratio, names);
    const [paper, drawing] = k >= 1 ? [k, 1] : [1, 1 / k];
    extra.push({ name: own, paper: +paper!.toPrecision(12), drawing: +drawing!.toPrecision(12), unit: false });
    out.scales.push(own);
  }
  if (extra.length || !listed.length) commit(scaleListOps(doc, [...wanted, ...extra], newHandle).ops);
  const scales = readScaleList(doc);
  // 인치 도면에서 1/48은 1/4" = 1'-0"로 적는다
  const named = (d: number): string | undefined => ((n) => (n && /['"]/.test(n) ? n : undefined))(match(scales, factorFor(doc, d, mm))?.name);

  if (job.annotate) {
    // AutoCAD의 ANNOAUTOSCALE이 주석 축척을 바꿀 때 하는 일과 같다. 여기서는 그 배치에 앉힐 자리 안의 것에만 한다
    const spots = job.sheets.flatMap((q) => q.regions.flatMap((r) => (r ? [{ corners: r.corners, name: match(scales, factorFor(doc, r.denom, mm))?.name }] : [])));
    const env = { doc, alloc: newHandle, idx: new ScaleIndex(doc) };
    const ops: EditOp[] = [];
    for (const e of doc.blocks.get(MODEL_SPACE)?.entities ?? []) {
      const own = e.xdict || e.xdata || e.type === 'INSERT' ? annoState(doc, e, env.idx) : null;
      const at = own && !own.foreign ? insertionPoint(e) : null;
      if (!own || !at) continue;
      const names = [...new Set(spots.flatMap(({ corners, name }) => (name && !own.byScale.has(name.toUpperCase()) && within(corners, at) ? [name] : [])))];
      if (!names.length) continue;
      const got = addScales(env, e, names);
      ops.push(...got.ops);
      if (got.entity !== e) ops.push({ kind: 'modify', block: tableKey(MODEL_SPACE), before: e, after: got.entity });
      out.annotated++;
    }
    if (ops.length) commit(ops);
  }

  if (job.hide && frame.inked.length) {
    out.layer = quietLayer(doc);
    if (!doc.layers.has(tableKey(out.layer))) {
      const { xdict: _x, xdata: _a, dwgRaw: _d, ...zero } = structuredClone(doc.layers.get('0')!) as Layer & { dwgRaw?: unknown };
      commit([{ kind: 'layer', key: tableKey(out.layer), before: null, after: { ...zero, name: out.layer, handle: newHandle(), flags: 0, off: false, frozen: false, locked: false, plot: false } as Layer }]);
    }
  }
  const inked = new Set(frame.inked.map(tableKey));

  const block = doc.blocks.get(frame.key)!;
  const entities = layoutDrawOrder(doc, block);
  const cells: CellEdit[] = [];
  const total = job.sheets.length;
  job.sheets.forEach((sheet, nth) => {
    /** 자리가 없는 뷰포트와, 그 뷰포트의 제목으로 바꿀 글 */
    const gone = new Set<string>();
    frame.slots.forEach((s, i) => {
      if (sheet.regions[i]) return;
      gone.add(normalizeHandle(s.handle));
      const clip = (doc.entityIndex.get(s.handle) as ViewportEntity | undefined)?.clipBoundary;
      if (clip) gone.add(normalizeHandle(clip));
      for (const t of frame.texts) if (t.slot === i && hasWords(job.patterns[t.at] ?? t.text)) gone.add(normalizeHandle(t.at.split(':')[0]!));
    });
    const kept = entities.filter((e) => !gone.has(normalizeHandle(e.handle)));
    const more: EditOp[] = [];
    let to = new Map<string, string>();
    const { ops, layout } = newLayoutOps({ doc, session }, sheet.layout, structuredClone(source.plot), (proto) => {
      const copy = cloneForLayout(kept, proto.blockRecord, newHandle);
      to = copy.to;
      frame.slots.forEach((slot, i) => {
        const r = sheet.regions[i];
        const h = r && to.get(normalizeHandle(slot.handle));
        const at = h ? copy.list.findIndex((e) => e.handle === h) : -1;
        const vp = copy.list[at];
        if (!r || vp?.type !== 'VIEWPORT') return;
        const k = factorFor(doc, r.denom, mm);
        const view = { ...showing(vp, shapeOf(r.corners), k, job.shrink), frozenLayers: layersFor(doc, slot.frozen, r).frozen, ...(out.layer && inked.has(tableKey(vp.layer)) ? { layer: out.layer } : {}) };
        const scale = match(scales, k);
        copy.list[at] = scale?.handle ? viewportScaleOps(doc, view, upper(scale.handle), newHandle, more) : view;
      });
      return { entities: copy.list };
    }, source);
    commit([...ops, ...more]);
    if (!allVisible(doc, frame.key)) commit(allVisibleOps(doc, tableKey(layout.blockName), false));
    out.names.push(layout.name);
    const regions = sheet.regions.flatMap((r) => (r ? [r] : []));
    const values = (slot: number): Values => {
      const r = slot < 0 ? null : sheet.regions[slot];
      return { number: sheet.number, name: r ? r.name : sheet.name, denoms: r ? [r.denom] : regions.map((x) => x.denom), date: job.date, nth: nth + 1, total, spot: sheet.regions.slice(0, slot + 1).filter(Boolean).length || 1 };
    };
    for (const t of frame.texts) {
      const pattern = job.patterns[t.at];
      const [h, rest] = t.at.split(':') as [string, string?];
      const copy = to.get(normalizeHandle(h));
      if (pattern === undefined || t.field || !copy) continue;
      const edit = changeOf(rest === undefined ? copy : `${copy}:${rest}`, t.text, fillWords(pattern, values(t.slot), named));
      if (edit) cells.push(edit);
    }
  });
  if (cells.length) editDrawing(doc, { attribs: [], finds: [], kinds: [], blocks: false, locked: true, cells, only: [] }, engine, false, { session, label: 'LAYOUTSET', group });
  if (job.drop) commit(dropLayoutOps(doc, source));
  return out;
}

/** 이름이 같은데 비가 다른 축척이 있으면 번호를 붙인다 */
function freeRatio(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(tableKey(name))) return name;
  for (let i = 2; ; i++) if (!taken.has(tableKey(`${name} (${i})`))) return `${name} (${i})`;
}
/** 뷰포트를 둘 도면층: 이름이 VIEWPORT이고 켜져 있으며 인쇄하지 않는 것, 없으면 새 이름 */
function quietLayer(doc: CadDocument): string {
  for (let i = 1; ; i++) {
    const n = i > 1 ? `${QUIET}${i}` : QUIET;
    const l = doc.layers.get(tableKey(n));
    if (!l || (!l.plot && !l.off && !l.frozen)) return l?.name ?? n;
  }
}
/** 그 배치의 뷰포트마다 지금 보이는 자리와 축척(다시 읽은 도면을 견줄 때) */
export function shownRegions(doc: CadDocument, name: string): { corners: Corners; denom: number; frozen: string[]; locked: boolean; layer: string }[] {
  const l = doc.layouts.find((x) => tableKey(x.name) === tableKey(name));
  if (!l) return [];
  const { mmPerUnit } = paperInfo(l, null);
  return layoutViewports(doc, l).map((vp) => ({
    corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => paperToModel(vp, { x: vp.center.x + (i! * vp.width) / 2, y: vp.center.y + (j! * vp.height) / 2 })) as Corners,
    denom: denomOf(doc, vpScale(vp), mmPerUnit),
    frozen: vp.frozenLayers,
    locked: !!(vp.flags & 0x4000),
    layer: vp.layer,
  }));
}
