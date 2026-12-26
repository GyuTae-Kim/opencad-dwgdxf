/**
 * 고친 파일이 이래야 한다는 도면(여러 도면 점검 — 799차): 처음 도면에, 했다고 한 것(FixDone.did)만 적어 넣는다. 고치는 셈(fix.ts)을 쓰지 않고 값만 바꿔, 그것이 엉뚱한 것을
 * 건드리면 다시 읽은 파일과 견줄 때(batch/check.ts) 드러난다. 도면 비교가 보지 않는 값(도면층과 문자 스타일의 정의 · 뷰포트의 잠금과 주석 축척 · 단위)은 recordGaps가 본다
 */
import type { CadDocument, Entity, Layer, TextStyle } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { unitSettings } from '../../core/units';
import { storedViewportScale, viewportSynced } from '../annoscale';
import { isShown } from '../nested';
import { withFont } from './fix';
import type { FixJob } from './looks';
import { shxFile } from './facts';

const LOCKED = 0x4000;

export function planned(first: CadDocument, did: FixJob, locked: boolean): CadDocument {
  const doc: CadDocument = { ...first, layers: new Map(first.layers), linetypes: new Map(first.linetypes), textStyles: new Map(first.textStyles), blocks: new Map(first.blocks), blockRecords: new Map(first.blockRecords), header: new Map(first.header) };
  const drop = new Set(did.drop);
  const lock = new Set(did.lock);
  const each = (f: (e: Entity, key: string) => Entity | null): void => {
    for (const [k, b] of doc.blocks) if (!(b.flags & 4)) doc.blocks.set(k, { ...b, entities: b.entities.flatMap((e) => f(e, k) ?? []) });
  };
  each((e) => (drop.has(e.handle) ? null : e.type === 'VIEWPORT' && lock.has(e.handle) ? { ...e, flags: e.flags | LOCKED } : e));
  for (const { from, to, space } of did.moves) {
    const [src, dst] = [tableKey(from), tableKey(to.name)];
    const was = doc.layers.get(src);
    const have = doc.layers.get(dst);
    const name = have?.name ?? to.name;
    const papers = new Set(doc.layouts.map((l) => l.viewport));
    const shift = <T extends Entity>(e: T): T => (tableKey(e.layer) === src ? { ...e, layer: name } : e);
    const shown = { ...doc, layers: new Map(doc.layers) };
    each((e, k) => {
      let out = e;
      if (space === undefined) {
        out = shift(e);
        if (e.type === 'INSERT' && e.attribs.some((a) => tableKey(a.layer) === src)) out = { ...(out as typeof e), attribs: e.attribs.map(shift) };
      } else if (k === space && isShown(shown, e) && !(e.type === 'VIEWPORT' && (e.id === 1 || papers.has(e.handle)))) out = shift(e);
      // 없던 층은 옮겨 온 층을 동결한 뷰포트에서 동결한다. 두 층이 다 있으면 상태가 같을 때만 옮긴다
      if (out.type === 'VIEWPORT' && out.frozenLayers.some((l) => tableKey(l) === src)) {
        const rest = out.frozenLayers.filter((l) => tableKey(l) !== dst && (space !== undefined || tableKey(l) !== src));
        out = { ...out, frozenLayers: [...rest, name] };
      }
      return out;
    });
    const lt = tableKey(to.linetype);
    if (!have && to.dashes && !doc.linetypes.has(lt)) doc.linetypes.set(lt, { name: to.linetype, handle: '', flags: 0, ...to.dashes });
    if (!have) doc.layers.set(dst, { ...was!, name, color: to.color, linetype: to.linetype, lineweight: to.lineweight, transparency: to.transparency, plot: to.plot, off: false, frozen: false });
    if (space !== undefined) continue;
    const used = [...doc.blocks.values()].some((b) => b.entities.some((e) => tableKey(e.layer) === src || (e.type === 'INSERT' && e.attribs.some((a) => tableKey(a.layer) === src))));
    if (!used) doc.layers.delete(src);
  }
  for (const { from, to } of did.fonts) {
    for (const [k, s] of doc.textStyles) if (!(s.flags & 1) && !k.includes('|')) doc.textStyles.set(k, { ...s, font: !s.fontFamily && shxFile(s.font) === from ? to : s.font, bigFont: shxFile(s.bigFont) === from ? to : s.bigFont });
    each((e) => (e.type === 'MTEXT' && (locked || !doc.layers.get(tableKey(e.layer))?.locked) ? { ...e, text: withFont(e.text, from, to) ?? e.text } : e));
  }
  for (const n of did.empty.blocks) for (const m of [doc.blocks, doc.blockRecords]) m.delete(tableKey(n));
  const gone = new Set(did.empty.layers.map(tableKey));
  for (const k of gone) doc.layers.delete(k);
  if (gone.size) each((e) => (e.type === 'VIEWPORT' ? { ...e, frozenLayers: e.frozenLayers.filter((l) => !gone.has(tableKey(l))) } : e));
  if (did.unit !== undefined) doc.header.set('$INSUNITS', did.unit);
  const index = new Map<string, Entity>();
  for (const b of doc.blocks.values())
    for (const e of b.entities) {
      index.set(e.handle, e);
      if (e.type === 'INSERT') for (const a of e.attribs) index.set(a.handle, a);
    }
  doc.entityIndex = index;
  return doc;
}

const LAYER: readonly (keyof Layer)[] = ['color', 'off', 'frozen', 'locked', 'plot', 'lineweight', 'transparency'];
const STYLE: readonly (keyof TextStyle)[] = ['height', 'widthFactor', 'oblique', 'generation', 'fontFamily'];
const plain = (v: unknown): string => JSON.stringify(v ?? null, (_, x: unknown) => (typeof x === 'number' ? +x.toPrecision(9) : x));
const font = (n: string | undefined): string => (n ?? '').toLowerCase().replace(/\.shx$/, '');

/** 도면 비교가 보지 않는 값 가운데 다른 것의 수. 뷰포트는 핸들로 짝짓는다 */
export function recordGaps(want: CadDocument, got: CadDocument, did: FixJob): number {
  let n = 0;
  const linetype = (d: CadDocument, l: Layer): string => (d.linetypes.has(tableKey(l.linetype)) ? tableKey(l.linetype) : 'CONTINUOUS');
  for (const [k, a] of want.layers) {
    const b = got.layers.get(k);
    if (b && (LAYER.some((f) => plain(a[f]) !== plain(b[f])) || (got.linetypes.has(tableKey(a.linetype)) && linetype(got, b) !== tableKey(a.linetype)))) n++;
  }
  for (const [k, a] of want.textStyles) {
    const b = got.textStyles.get(k);
    if (b && (STYLE.some((f) => plain(a[f]) !== plain(b[f])) || font(a.font || 'txt') !== font(b.font || 'txt') || font(a.bigFont) !== font(b.bigFont))) n++;
  }
  /** 뷰포트마다 잠금과 동결한 도면층 */
  const views = (d: CadDocument): Map<string, string> => new Map(d.layouts.flatMap((l) => (tableKey(l.blockName) === MODEL_SPACE ? [] : (d.blocks.get(tableKey(l.blockName))?.entities ?? []).flatMap((e) => (e.type === 'VIEWPORT' ? [[e.handle, [e.flags & LOCKED, ...new Set(e.frozenLayers.map(tableKey).filter((k) => want.layers.has(k)).sort())].join()] as const] : [])))));
  const [a, b] = [views(want), views(got)];
  if (!want.handlesMade && !got.handlesMade) for (const [h, v] of a) if (b.has(h) && b.get(h) !== v) n++;
  for (const h of did.anno) {
    const v = got.entityIndex.get(h);
    const s = v?.type === 'VIEWPORT' ? storedViewportScale(got, v) : null;
    if (!s || !viewportSynced(v as Extract<Entity, { type: 'VIEWPORT' }>, s)) n++;
  }
  for (const { at, to } of did.lfac) {
    const d = got.entityIndex.get(at);
    if (d?.type !== 'DIMENSION' || !(Math.abs(Number(d.overrides?.[144]) / to! - 1) <= 1e-6)) n++;
  }
  if (unitSettings(want).insunits !== unitSettings(got).insunits) n++;
  return n;
}
