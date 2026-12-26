/**
 * 점검에서 찾은 것을 어떻게 고칠 수 있는지(여러 도면 점검 CHECKSET — 799차). 읽을 때(facts.ts)와 고칠 때(fix.ts)가 함께 쓴다: 미리 보인 것과 고친 것이 같은 셈이다. 모두 정한 것이다.
 *  - 치수: 글에서 값을 적은 자리만 `<>`(잰 값)로 바꾸고 곁의 글은 둔다. 바꾼 글이 실제 값과 맞지 않으면(배치의 치수) 바꾸지 않는다
 *  - 빈 도면층과 쓰지 않는 블록: PURGE와 같은 셈으로, 지울 블록 안에서만 쓰는 것까지
 *  - 주석 축척: 뷰포트의 축척과 같은 축척이 목록에 있고, 바꿔도 뷰포트에서 사라지는 주석 객체가 없을 때만
 */
import type { CadDocument, DimensionEntity, ViewportEntity } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { viewportOverrideTable } from '../../core/vpoverrides';
import { hasAcadField } from '../../io/fields';
import { dimDisplayText } from '../../app/inquiry';
import { ScaleIndex, type AnnoScale, allVisible, annoState, storedViewportScale, viewportSynced } from '../annoscale';
import { slotLines } from '../annot/textslots';
import { planView } from '../dim/viewlink';
import { fieldTemplate } from '../field/store';
import { isShown } from '../nested';
import { purgeableTables } from '../purge';
import { oneLine } from '../util/oneline';
import { vpScale } from '../viewtools/vpsync';
import { type Actual, judge, valueSpan } from './dimtext';
import type { Hold, LayerLook } from './looks';

/** 도면에 있는 도면층들(외부 참조의 것은 뺀다) */
export function layerLooks(doc: CadDocument): Map<string, LayerLook> {
  const own = new Set([...viewportOverrideTable(doc).values()].flatMap((t) => [...t.keys()]));
  const frozen = new Map<string, string[]>();
  for (const l of doc.layouts)
    for (const e of doc.blocks.get(tableKey(l.blockName))?.entities ?? [])
      if (e.type === 'VIEWPORT')
        for (const k of new Set(e.frozenLayers.map(tableKey))) {
          const had = frozen.get(k);
          if (had) had.push(e.handle);
          else frozen.set(k, [e.handle]);
        }
  const out = new Map<string, LayerLook>();
  for (const [key, l] of doc.layers) {
    if (key.includes('|') || l.flags & 16) continue;
    const lt = doc.linetypes.get(tableKey(l.linetype));
    const plain = !!lt?.elements.length && lt.elements.every((e) => !e.flags && !e.text && !e.shapeNumber);
    out.set(key, {
      name: l.name,
      color: { ...l.color },
      linetype: l.linetype,
      ...(plain ? { dashes: { description: lt.description, patternLength: lt.patternLength, elements: lt.elements.map((e) => ({ length: e.length, flags: 0, scale: e.scale, rotation: e.rotation, offset: { ...e.offset } })) } } : {}),
      lineweight: l.lineweight,
      transparency: l.transparency,
      plot: l.plot,
      ...(l.description ? { description: l.description } : {}),
      off: l.off,
      frozen: l.frozen,
      locked: l.locked,
      frozenIn: (frozen.get(key) ?? []).sort(),
      own: own.has(key),
    });
  }
  return out;
}

export interface DimRemedy {
  /** 글에서 `<>`로 바꿀 자리와, 바꾼 뒤 보일 글 */
  span: [number, number];
  shows: string;
}

/** 치수가 그 글이면 보일 글. 그려 둔 그림이 아니라 정의점으로 셈한다 */
const shown = (doc: CadDocument, d: DimensionEntity, text: string, measured: boolean): string => dimDisplayText(doc, { ...d, text, block: '', ...(measured ? { measurement: NaN } : {}) }).text;
const flat = (s: string): string => oneLine(s).trim();

/** 손으로 적은 글을 잰 값으로 되돌리는 법. actual = 실제 값(첫째가 실제로 볼 값), value = 치수가 저절로 보이는 값, measured = 정의점으로 잰 것 */
export function dimRemedy(doc: CadDocument, d: DimensionEntity, { actual, value, measured }: { actual: Actual; value: number; measured: boolean }): DimRemedy | { hold: Hold } {
  if (hasAcadField(doc, d) || fieldTemplate(d) !== null) return { hold: 'field' };
  const real = actual.values[0]!;
  if (Math.abs(value - real) > 1e-6 * Math.max(1, Math.abs(real))) return { hold: 'paper' };
  // 쌓은 글은 공차이거나 두 값이다
  if (/\\S/.test(d.text.replace(/\\\\/g, ''))) return { hold: 'many' };
  const written = slotLines(d.text, 'dim');
  const span = valueSpan(written, shown(doc, d, '<>', measured), actual);
  if (!span) return { hold: 'many' };
  const shows = flat(shown(doc, d, `${written.slice(0, span[0])}<>${written.slice(span[1])}`.replace(/[\\{}]/g, '\\$&').replace(/\n/g, '\\P'), measured));
  const only: Actual = { ...actual, values: [real], mm: actual.mm.slice(0, 1) };
  return judge(shows, only) === 'same' ? { span, shows } : { hold: 'many' };
}

/** 쓰지 않는 블록(그 안에서만 쓰는 블록까지)과 객체가 없는 도면층의 이름. inner = 그 블록을 지워야 비는 도면층. 0 · Defpoints · 현재 도면층은 든다고 본다 */
export function unusedOf(doc: CadDocument): { layers: string[]; inner: string[]; blocks: string[] } {
  const blocks: string[] = [];
  let bare: Set<string> | null = null;
  let d = doc;
  for (;;) {
    const found = purgeableTables(d);
    bare ??= new Set(found.layers);
    if (!found.blocks.length) {
      const names = (inner: boolean): string[] => found.layers.flatMap((k) => (bare!.has(k) === inner ? [] : [doc.layers.get(k)!.name]));
      return { layers: names(false), inner: names(true), blocks };
    }
    const gone = new Set(found.blocks);
    for (const k of gone) blocks.push(doc.blocks.get(k)!.name);
    d = { ...d, blocks: new Map([...d.blocks].filter(([k]) => !gone.has(k))) };
  }
}

/** 주석 축척이 제 축척과 다른 뷰포트. to = 맞출 축척 */
export interface AnnoGap {
  vp: ViewportEntity;
  from: string;
  to: AnnoScale | null;
  hold?: Hold;
}
/** 일의 양: 모형의 객체를 한 번, 축척이 다른 뷰포트마다 주석 객체를 한 번 */
export function annoGaps(doc: CadDocument, space: string, vps: readonly ViewportEntity[], idx = new ScaleIndex(doc)): AnnoGap[] {
  const off = vps.flatMap((vp) => {
    const s = planView(vp) && vpScale(vp) > 0 ? storedViewportScale(doc, vp) : null;
    return s && !viewportSynced(vp, s) ? [{ vp, s }] : [];
  });
  if (!off.length) return [];
  const scales = (doc.blocks.get(MODEL_SPACE)?.entities ?? []).flatMap((e) => {
    const st = (e.xdict || e.xdata || e.type === 'INSERT') && isShown(doc, e) ? annoState(doc, e, idx) : null;
    return st && !st.foreign ? [st.byScale] : [];
  });
  // 주석 객체가 없는 도면에서는 달라질 것이 없다
  if (!scales.length) return [];
  const all = allVisible(doc, space);
  return off.map(({ vp, s }): AnnoGap => {
    const to = idx.list.find((x) => viewportSynced(vp, x)) ?? null;
    const [was, now] = [s.name.toUpperCase(), to?.name.toUpperCase() ?? ''];
    const hold = !to?.handle ? 'noscale' : !all && scales.some((m) => m.has(was) && !m.has(now)) ? 'scaleless' : undefined;
    return { vp, from: s.name, to, ...(hold ? { hold } : {}) };
  });
}
