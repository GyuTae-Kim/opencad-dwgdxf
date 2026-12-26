/**
 * 점검에서 찾은 것 가운데 고른 것을 고친다(여러 도면 점검 CHECKSET — 799차). 여러 도면은 엔진 워커가 읽은 문서에, 열린 도면은 그 편집 세션에 한다(group을 주면 한 번에
 * 되돌린다). 화면을 모른다. 치수의 글은 글을 바꾸는 셈(batch/apply.ts)이 하고, 나머지를 여기서 한다.
 *
 * 무엇을 어떻게 고치는지는 모두 정한 것이다:
 *  - 하기 전에 다시 본다: 읽은 뒤 달라졌거나 먼저 고친 것 때문에 고칠 것이 없어졌으면 두고 까닭을 적는다
 *  - 도면층 옮기기는 LAYTRANS의 셈(layertools/translate.ts)이되 객체의 색 · 선종류와 이미 있는 도면층의 정의는 바꾸지 않는다
 *  - 일람표의 개수와 도면 목록의 글은 점검한 때의 자리에 새 글을 적는다(809차). 표의 칸이면 식과 줄 높이까지 다시 셈한다
 *  - 하나씩 차례로 한다: 앞의 옮기기가 만든 도면층을 뒤의 것이 본다. 지우기는 끝에 한다
 */
import type { CadDocument, DimensionEntity, Entity, Layer, MTextEntity, ViewportEntity } from '../../core/model';
import { MODEL_SPACE, normalizeHandle, tableKey } from '../../core/model';
import { INSUNITS_NAMES, unitSettings } from '../../core/units';
import { layoutViewports } from '../../app/paperinfo';
import { applyOverrides } from '../annot/override';
import { ScaleIndex } from '../annoscale';
import { viewportScaleOps } from '../annoscale/vpscale';
import { dimensionBlockOps } from '../dim/blockops';
import { translateLayersOps } from '../layertools/translate';
import { isShown } from '../nested';
import { purgeTableOps, purgeableTables } from '../purge';
import type { TextEngine } from '../../text/layout';
import { editDrawing } from '../batch/apply';
import type { CellEdit, DrawingChange, DrawingEdits } from '../batch/job';
import type { EditOp, EditSession } from '../session';
import { dropPlan, twinGroups } from './doubles';
import { actualOf, shxFile } from './facts';
import { type FixDone, type FixJob, type FixLine, type Hold, type LayerLook, moveHold, noJob } from './looks';
import { type PaperGap, modelUnits, paperGaps, paperInk } from './paperdims';
import { annoGaps, dimRemedy, layerLooks, unusedOf } from './remedy';
import { ModelViews } from './viewed';

const LOCKED = 0x4000;

/** 공간의 이름: 모형은 빈 글 */
const placesOf = (doc: CadDocument): Map<string, string> => new Map([[MODEL_SPACE, ''], ...doc.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).map((l): [string, string] => [tableKey(l.blockName), l.name])]);

/** 잰 값으로 되돌릴 치수를 글 바꾸기의 칸으로. 되돌릴 수 없는 것은 까닭과 함께 돌려준다. shows = 바꾼 뒤 보일 글 */
export function dimCells(doc: CadDocument, dims: readonly string[]): { cells: CellEdit[]; shows: Map<string, string>; held: FixLine[] } {
  const want = new Set(dims);
  const out = { cells: [] as CellEdit[], shows: new Map<string, string>(), held: [] as FixLine[] };
  if (!want.size) return out;
  const places = placesOf(doc);
  for (const [key, b] of doc.blocks) {
    const layout = doc.layouts.find((l) => tableKey(l.blockName) === key);
    const vps = layout && key !== MODEL_SPACE ? layoutViewports(doc, layout) : [];
    for (const e of b.entities) {
      if (e.type !== 'DIMENSION' || !want.delete(e.handle)) continue;
      const a = actualOf(doc, e, vps);
      const r = a ? dimRemedy(doc, e, a) : { hold: 'gone' as const };
      if ('hold' in r) out.held.push({ kind: 'dim', place: places.get(key) ?? null, ...(places.has(key) ? {} : { block: b.name }), name: '', before: e.text, after: '', n: 1, why: r.hold });
      else {
        out.cells.push({ at: `${e.handle}#${r.span.join('-')}`, value: '<>' });
        out.shows.set(e.handle, r.shows);
      }
    }
  }
  for (const h of want) out.held.push({ kind: 'dim', place: null, name: h, before: '', after: '', n: 1, why: 'gone' });
  return out;
}
/** 바꾼 글들 가운데 치수의 것을 고친 것으로 */
export const dimLines = (changes: readonly DrawingChange[], shows: ReadonlyMap<string, string>): FixLine[] =>
  changes.flatMap((c): FixLine[] => (shows.has(c.at) ? [{ kind: 'dim', place: c.inBlock ? null : c.place, ...(c.inBlock ? { block: c.place } : {}), name: '', before: c.before, after: shows.get(c.at)!, n: 1, ...(c.why === 'locked' ? { why: 'locked' } : {}) }] : []));

/** 고른 것을 모두 고친다: 치수의 글을 먼저, 나머지를 이어서. 바뀐 글(changes)은 고친 파일을 확인할 때 쓴다 */
export function fixChecks(doc: CadDocument, session: EditSession, job: FixJob, text: TextEngine, opt: { locked?: boolean; group?: number } = {}): FixDone & { changes: DrawingChange[] } {
  // 글과 배율이 모두 틀린 배치 치수(804차)는 배율을 먼저 맞춘다: 그래야 잰 값이 모형의 길이다. 배율을 맞추지 못하면 글도 두고 그 까닭을 말한다
  const typed = new Set(job.dims);
  const both = job.lfac.filter((x) => typed.has(x.at));
  const first = both.length ? fixDrawing(doc, session, { ...noJob(), dims: both.map((x) => x.at), lfac: both }, opt) : null;
  const { cells, shows, held } = dimCells(doc, job.dims);
  /** 글 자리마다 어느 갈래의 것인지 */
  const put = new Map(job.cells.map((c) => [c.at.split('#')[0]!, c.kind]));
  cells.push(...job.cells.map(({ at, value }) => ({ at, value })));
  const edits: DrawingEdits = { attribs: [], finds: [], kinds: [], blocks: true, locked: !!opt.locked, cells, only: [] };
  const changes = cells.length ? editDrawing(doc, edits, text, false, { session, label: 'CHECKSET', ...(opt.group === undefined ? {} : { group: opt.group }) }) : [];
  const { lines, did } = fixDrawing(doc, session, both.length ? { ...job, lfac: job.lfac.filter((x) => !typed.has(x.at)) } : job, opt);
  if (first) did.lfac.unshift(...first.did.lfac);
  did.dims = changes.flatMap((c) => (c.why || put.has(c.at) ? [] : [c.at]));
  did.cells = job.cells.filter((x) => changes.some((c) => !c.why && c.at === x.at.split('#')[0]));
  const written = changes.flatMap((c): FixLine[] => ((kind) => (kind ? [{ kind, place: c.inBlock ? null : c.place, ...(c.inBlock ? { block: c.place } : {}), name: '', before: c.before, after: c.after, n: 1, ...(c.why ? { why: c.why === 'field' ? 'field' : 'locked' } : {}) }] : []))(put.get(c.at)));
  // 이미 그 글이거나 자리가 없어진 것
  const gone = [...put].filter(([at]) => !changes.some((c) => c.at === at)).map(([, kind]): FixLine => ({ kind, place: null, name: '', before: '', after: '', n: 1, why: 'gone' }));
  return { lines: [...dimLines(changes, shows), ...held, ...written, ...gone, ...lines], did, changes };
}

export function fixDrawing(doc: CadDocument, session: EditSession, job: FixJob, { locked = false, group }: { locked?: boolean; group?: number } = {}): FixDone {
  const lines: FixLine[] = [];
  const did = noJob();
  const places = placesOf(doc);
  const commit = (ops: EditOp[]): void => {
    if (ops.length) session.commit({ label: 'CHECKSET', ops, ...(group === undefined ? {} : { group }) });
  };
  const line = (kind: FixLine['kind'], more: Partial<FixLine>): void => void lines.push({ kind, place: null, name: '', before: '', after: '', n: 1, ...more });
  const isLocked = (layer: string): boolean => !locked && !!doc.layers.get(tableKey(layer))?.locked;
  const find = (handles: readonly string[]): { e: Entity; space: string }[] => {
    const want = new Set(handles);
    return want.size ? [...places.keys()].flatMap((space) => (doc.blocks.get(space)?.entities ?? []).flatMap((e) => (want.has(e.handle) ? [{ e, space }] : []))) : [];
  };

  // --- 겹친 객체 --------------------------------------------------------------
  const twins = new Set(job.drop);
  if (twins.size)
    for (const [space, place] of places) {
      const all = doc.blocks.get(space)?.entities ?? [];
      if (!all.some((e) => twins.has(e.handle))) continue;
      const { drop, hold } = dropPlan(doc, space, twinGroups(doc, all.filter((e) => isShown(doc, e))));
      const ok = new Set(drop.filter((e) => twins.has(e.handle) && !isLocked(e.layer)));
      /** 도면층과 까닭마다 한 줄 */
      const told = new Map<string, FixLine>();
      const tell = (e: Entity, why?: Hold): void => {
        const key = `${tableKey(e.layer)} ${why}`;
        const had = told.get(key);
        if (had) had.n++;
        else told.set(key, { kind: 'twin', place, name: e.layer, before: '', after: '', n: 1, ...(why ? { why } : {}) });
      };
      for (const e of all) if (twins.delete(e.handle)) tell(e, ok.has(e) ? undefined : (hold.find((x) => x.e === e)?.why ?? (isLocked(e.layer) ? 'locked' : 'gone')));
      const at = new Map(all.map((e, i) => [e, i]));
      // 뒤에서부터 빼야 되돌릴 때 같은 자리로 간다
      commit([...[...ok].sort((a, b) => at.get(b)! - at.get(a)!).map((e): EditOp => ({ kind: 'remove', block: space, entity: e, index: at.get(e)! })), ...ownedOps(doc, ok)]);
      for (const e of ok) did.drop.push(e.handle);
      lines.push(...told.values());
    }
  if (twins.size) line('twin', { n: twins.size, why: 'gone' });

  // --- 뷰포트 -----------------------------------------------------------------
  for (const { e, space } of find(job.lock)) {
    if (e.type !== 'VIEWPORT') continue;
    const why = e.flags & LOCKED ? 'gone' : isLocked(e.layer) ? 'locked' : undefined;
    line('lock', { place: places.get(space)!, ...(why ? { why } : {}) });
    if (why) continue;
    commit([{ kind: 'modify', block: space, before: e, after: { ...e, flags: e.flags | LOCKED } }]);
    did.lock.push(e.handle);
  }
  for (const { e, space } of find(job.anno)) {
    const gap = e.type === 'VIEWPORT' ? annoGaps(doc, space, [e], new ScaleIndex(doc))[0] : undefined;
    const why = !gap ? 'gone' : isLocked(e.layer) ? 'locked' : gap.hold;
    line('anno', { place: places.get(space)!, before: gap?.from ?? '', after: gap?.to?.name ?? '', ...(why ? { why } : {}) });
    if (why) continue;
    const ops: EditOp[] = [];
    const after = viewportScaleOps(doc, e as ViewportEntity, normalizeHandle(gap!.to!.handle!), () => session.newHandle(), ops);
    if (after !== e) ops.push({ kind: 'modify', block: space, before: e, after });
    commit(ops);
    did.anno.push(e.handle);
  }

  // --- 배치의 치수 --------------------------------------------------------------
  if (job.lfac.length) {
    const model = new ModelViews(doc);
    const units = modelUnits(doc);
    const names = new Set<string>();
    const ops: EditOp[] = [];
    const left = new Set(job.lfac.map((x) => x.at));
    // 글까지 고칠 치수는 그 글이 없는 것으로 보고 배율을 잰다
    const typed = new Set(job.dims);
    for (const [space, place] of places) {
      const layout = doc.layouts.find((l) => tableKey(l.blockName) === space);
      const own = (doc.blocks.get(space)?.entities ?? []).filter((e): e is DimensionEntity => e.type === 'DIMENSION' && left.delete(e.handle));
      if (!own.length) continue;
      const gaps = layout && space !== MODEL_SPACE ? new Map(paperGaps(doc, layoutViewports(doc, layout).filter((v) => isShown(doc, v)), own.map((d) => (typed.has(d.handle) ? { ...d, text: '' } : d)), model, paperInk(doc, space), units).map((g) => [g.d.handle, g])) : new Map<string, PaperGap>();
      for (const d of own) {
        const g = gaps.get(d.handle);
        const why = !g ? 'gone' : isLocked(d.layer) ? 'locked' : undefined;
        line('lfac', { place, before: g?.was ?? '', after: g?.shows ?? '', ...(why ? { why } : {}) });
        if (why) continue;
        const after = applyOverrides(d, { 144: g!.to });
        ops.push(...dimensionBlockOps({ doc, session }, after, true, names), { kind: 'modify', block: space, before: d, after });
        did.lfac.push({ at: d.handle, to: g!.to });
      }
    }
    if (left.size) line('lfac', { n: left.size, why: 'gone' });
    commit(ops);
  }

  // --- 도면층 -----------------------------------------------------------------
  for (const m of job.moves) {
    const looks = layerLooks(doc);
    const [from, to] = [looks.get(tableKey(m.from)), looks.get(tableKey(m.to.name))];
    const kind = m.space === undefined ? 'layer' : tableKey(m.from) === '0' ? 'zero' : 'defp';
    const at = m.space === undefined ? {} : { place: places.get(m.space) ?? null };
    const own = m.space === undefined ? [] : (doc.blocks.get(m.space)?.entities ?? []).filter((e) => tableKey(e.layer) === tableKey(m.from) && isShown(doc, e));
    // 용지를 나타내는 뷰포트는 그린 것이 아니다
    const layout = m.space !== undefined && m.space !== MODEL_SPACE ? doc.layouts.find((l) => tableKey(l.blockName) === m.space) : undefined;
    const real = layout ? new Set<Entity>(layoutViewports(doc, layout)) : null;
    const list = real ? own.filter((e) => e.type !== 'VIEWPORT' || real.has(e)) : own;
    const same = tableKey(m.from) === tableKey(m.to.name);
    const why = !from || same || (m.space !== undefined && !list.length) ? 'gone' : moveHold(from, to, locked);
    if (why) {
      line(kind, { ...at, name: m.from, before: m.from, after: m.to.name, n: list.length, why });
      continue;
    }
    const target = to ? doc.layers.get(tableKey(to.name))! : newLayer(m.to, from!);
    if (m.space !== undefined) {
      if (!to) commit(creation(doc, session, target, m.to, from!));
      const name = doc.layers.get(tableKey(target.name))!.name;
      commit(list.map((e): EditOp => ({ kind: 'modify', block: m.space!, before: e, after: { ...e, layer: name } as Entity })));
      line(kind, { ...at, name: from!.name, before: from!.name, after: name, n: list.length });
    } else {
      if (!to) commit(dashOps(doc, session, m.to));
      const r = translateLayersOps(doc, [{ from: from!.name, to: target }], { forceColor: false, forceLinetype: false, forceTransparency: false, blocks: true, purge: true }, () => session.newHandle(), undefined, () => session.scanHints());
      commit(r.ops);
      line(kind, { name: from!.name, before: from!.name, after: target.name, n: r.moved });
    }
    did.moves.push(m);
  }

  // --- 글꼴 --------------------------------------------------------------------
  for (const f of job.fonts) {
    const ops: EditOp[] = [];
    let n = 0;
    let left = 0;
    for (const [key, s] of doc.textStyles) {
      // 모양 파일을 부르는 스타일(1)과 외부 참조의 것은 글꼴이 아니다
      if (s.flags & 1 || key.includes('|')) continue;
      const after = { ...s };
      if (!s.fontFamily && shxFile(s.font) === f.from) after.font = f.to;
      if (shxFile(s.bigFont) === f.from) after.bigFont = f.to;
      if (after.font === s.font && after.bigFont === s.bigFont) continue;
      ops.push({ kind: 'textStyle', key, before: s, after });
      n++;
    }
    for (const [key, b] of doc.blocks) {
      if (b.flags & 4) continue;
      b.entities.forEach((e, index) => {
        const text = e.type === 'MTEXT' ? withFont(e.text, f.from, f.to) : null;
        if (text === null) return;
        if (isLocked(e.layer)) return void left++;
        ops.push({ kind: 'modify', block: key, before: e, after: { ...e, text } as MTextEntity, index });
        n++;
      });
    }
    commit(ops);
    if (n) did.fonts.push(f);
    if (n || !left) line('font', { name: f.from, before: f.from, after: f.to, n, ...(n ? {} : { why: 'gone' }) });
    if (left) line('font', { name: f.from, before: f.from, after: f.to, n: left, why: 'locked' });
  }

  // --- 단위와 정리 ----------------------------------------------------------------
  if (job.unit !== undefined) {
    const was = unitSettings(doc).insunits;
    const name = (code: number): string => (code ? (INSUNITS_NAMES[code]?.name ?? String(code)) : '');
    const same = was === job.unit;
    line('unit', { before: name(was), after: name(job.unit), ...(same ? { why: 'gone' } : {}) });
    if (!same) {
      commit([{ kind: 'header', name: '$INSUNITS', before: doc.header.get('$INSUNITS'), after: job.unit }]);
      did.unit = job.unit;
    }
  }
  if (job.empty.layers.length || job.empty.blocks.length) {
    const keys = (asked: readonly string[], found: readonly string[]): string[] => ((ok) => asked.map(tableKey).filter((k) => ok.has(k)))(new Set(found));
    const blocks = keys(job.empty.blocks, unusedOf(doc).blocks.map(tableKey));
    did.empty.blocks = blocks.map((k) => doc.blocks.get(k)!.name);
    commit(purgeTableOps(doc, { blocks }));
    // 지운 블록 안에서만 쓰던 도면층이 이제 빈다
    const layers = keys(job.empty.layers, purgeableTables(doc).layers);
    did.empty.layers = layers.map((k) => doc.layers.get(k)!.name);
    commit(purgeTableOps(doc, { layers }));
    const names = [...did.empty.layers, ...did.empty.blocks];
    const left = job.empty.layers.length + job.empty.blocks.length - names.length;
    if (names.length) line('empty', { before: names.join(', '), n: names.length });
    if (left) line('empty', { n: left, why: 'gone' });
  }
  return { lines, did };
}

/** 확장 사전에 딸린 것들. 객체와 함께 지운다 */
function ownedOps(doc: CadDocument, gone: ReadonlySet<Entity>): EditOp[] {
  const heads = [...gone].flatMap((e): Entity[] => (e.type === 'INSERT' ? [e, ...e.attribs] : [e])).flatMap((e) => (e.xdict ? [normalizeHandle(e.xdict)] : []));
  if (!heads.length) return [];
  const kids = new Map<string, string[]>();
  for (const [k, o] of doc.objects) {
    if (!o.owner) continue;
    const owner = normalizeHandle(o.owner);
    const had = kids.get(owner);
    if (had) had.push(k);
    else kids.set(owner, [k]);
  }
  const out = new Map<string, EditOp>();
  for (let h = heads.pop(); h !== undefined; h = heads.pop()) {
    const o = doc.objects.get(h);
    if (!o || out.has(h)) continue;
    out.set(h, { kind: 'object', key: h, before: o, after: null });
    for (const k of kids.get(h) ?? []) heads.push(k);
  }
  return [...out.values()];
}

/** 도면에 없는 도면층. 켜져 있고, 뷰포트의 상태는 옮겨 오는 층의 것을 받는다 */
export function newLayer(def: LayerLook, from: LayerLook): Layer {
  return { name: def.name, handle: '', flags: 0, color: { ...def.color }, off: false, frozen: false, locked: from.locked, linetype: def.linetype, lineweight: def.lineweight, plot: def.plot, transparency: def.transparency, ...(def.description ? { description: def.description } : {}) };
}
/** 새 도면층의 선종류가 도면에 없으면 만든다 */
function dashOps(doc: CadDocument, session: EditSession, def: LayerLook): EditOp[] {
  const key = tableKey(def.linetype);
  return def.dashes && !doc.linetypes.has(key) ? [{ kind: 'linetype', key, before: null, after: { name: def.linetype, handle: session.newHandle(), flags: 0, description: def.dashes.description, patternLength: def.dashes.patternLength, elements: structuredClone(def.dashes.elements) } }] : [];
}
function creation(doc: CadDocument, session: EditSession, layer: Layer, def: LayerLook, from: LayerLook): EditOp[] {
  const dash = dashOps(doc, session, def);
  const known = dash.length || doc.linetypes.has(tableKey(layer.linetype));
  const views: EditOp[] = [];
  // 옮겨 오는 층을 동결한 뷰포트에서는 새 층도 동결한다
  for (const l of doc.layouts)
    for (const e of doc.blocks.get(tableKey(l.blockName))?.entities ?? []) if (e.type === 'VIEWPORT' && from.frozenIn.includes(e.handle)) views.push({ kind: 'modify', block: tableKey(l.blockName), before: e, after: { ...e, frozenLayers: [...e.frozenLayers, layer.name] } });
  return [...dash, { kind: 'layer', key: tableKey(layer.name), before: null, after: { ...layer, handle: session.newHandle(), linetype: known ? layer.linetype : 'Continuous' } }, ...views];
}

/** 글 안에서 부른 글꼴(`\F앞.shx,큰글꼴|…;`)을 바꾼 글. 없으면 null */
export function withFont(text: string, from: string, to: string): string | null {
  const out = text.replace(/(\\F)([^|;]+)/g, (all, head: string, names: string) => (names.split(',').some((n) => shxFile(n) === from) ? head + names.split(',').map((n) => (shxFile(n) === from ? to : n)).join(',') : all));
  return out === text ? null : out;
}
