/**
 * 기억한 틀(LAYOUTSET — 801차): 배치 하나를 그 배치만 든 도면(LAYOUT의 「다른 이름으로 저장」과 같은 것)과 글의 꼴로 이 브라우저에 두고, 다른 도면에 배치로 넣어 틀로 쓴다.
 * 저장한 도면에는 쓰는 도면층만 남으므로, 뷰포트마다 동결한 도면층의 이름은 따로 적어 두고 넣을 때 그 도면에 있는 것만 동결한다
 */
import type { ViewportEntity } from '../core/model';
import { MODEL_SPACE, tableKey } from '../core/model';
import { readFrame } from '../edit/layoutset/frame';
import type { EditOp } from '../edit/session';
import type { App } from './app';
import { newGroup } from './annoscale-core';
import type { DocState } from './docstate';
import { importLayoutOps, layoutTemplateDocument } from './layoutcmds-file';
import type { LayoutPlan } from './layoutset';
import { prefJson, prefSet } from './prefstore';

const KEY = 'opencad.layoutframes';
export interface KeptFrame {
  name: string;
  /** 그 배치만 든 도면(DWG, base64) */
  file: string;
  /** 글마다의 [처음 글, 꼴], 놓인 차례로 */
  texts: [string, string][];
  /** 뷰포트마다 동결한 도면층 */
  frozen: string[][];
  per: number;
  rule: string;
  shrink: boolean;
  hide: boolean;
}

const texts = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
function frameOf(v: unknown): KeptFrame | null {
  const f = (typeof v === 'object' && v ? v : {}) as Partial<KeptFrame>;
  if (typeof f.name !== 'string' || !f.name.trim() || typeof f.file !== 'string' || !f.file) return null;
  return {
    name: f.name,
    file: f.file,
    texts: Array.isArray(f.texts) ? f.texts.map((t) => (texts(t) && t.length === 2 ? t : ['', ''])) as [string, string][] : [],
    frozen: Array.isArray(f.frozen) ? f.frozen.map((l) => (texts(l) ? l : [])) : [],
    per: typeof f.per === 'number' && f.per > 0 ? f.per : 0,
    rule: typeof f.rule === 'string' && f.rule.trim() ? f.rule : '{번호} {이름}',
    shrink: f.shrink !== false,
    hide: f.hide !== false,
  };
}
export const keptFrames = (): KeptFrame[] => ((v) => (Array.isArray(v) ? v : []))(prefJson(KEY)).flatMap((v) => frameOf(v) ?? []);
const keep = (list: readonly KeptFrame[]): boolean => prefSet(KEY, list.length ? JSON.stringify(list) : null);
export const dropFrame = (name: string): boolean => keep(keptFrames().filter((f) => f.name !== name));

const pack = (data: Uint8Array): string => {
  let s = '';
  for (const b of data) s += String.fromCharCode(b);
  return btoa(s);
};
const unpack = (s: string): Uint8Array => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** 지금 틀을 그 이름으로 기억한다. 이름이 같은 것은 새것으로 바꾼다. 이 브라우저에 남겼으면 참 */
export async function keepFrame(app: App, plan: LayoutPlan, name: string): Promise<boolean> {
  const { st } = plan;
  await app.edits.flush(st);
  const frame = plan.frame();
  if (!frame) return false;
  const one: Omit<KeptFrame, 'file'> = { name, texts: frame.texts.map((t) => [t.text, plan.patternOf(t.at)]), frozen: frame.slots.map((s) => [...s.frozen]), per: plan.per, rule: plan.rule, shrink: plan.shrink, hide: plan.hide };
  const doc = layoutTemplateDocument(st.doc, frame.layout.name);
  const { docId } = await app.engine.adopt(`${name}.dwg`, doc);
  try {
    const { data } = await app.engine.save(docId, 'dwg', 'AC1032', false);
    return keep([{ ...one, file: pack(new Uint8Array(data)) }, ...keptFrames().filter((f) => f.name !== name)]);
  } finally {
    app.engine.closeDoc(docId);
  }
}

/** 기억한 틀을 이 도면의 배치로 넣고 그 배치를 틀로 고른다. 넣은 배치의 이름. 도면을 닫았으면 null */
export async function bringFrame(app: App, plan: LayoutPlan, kept: KeptFrame): Promise<string | null> {
  const { st } = plan;
  const res = await app.engine.open(`${kept.name}.dwg`, unpack(kept.file).slice().buffer as ArrayBuffer, () => {});
  app.engine.closeDoc(res.docId);
  if (!app.docs.includes(st)) return null;
  const name = placeFrame(st, res.doc, kept);
  if (!name) return null;
  Object.assign(plan, { from: name, brought: name, drop: true, per: kept.per, rule: kept.rule, shrink: kept.shrink, hide: kept.hide });
  const frame = plan.frame();
  frame?.texts.forEach((t, i) => ((k) => k && k[0] === t.text && k[1] !== t.pattern && plan.setPattern(t.at, k[1]))(kept.texts[i]));
  return name;
}
/** 틀 도면의 배치를 이 도면에 넣는다(한 번에 되돌린다) */
export function placeFrame(st: DocState, src: Parameters<typeof importLayoutOps>[1], kept: Pick<KeptFrame, 'frozen'>): string | null {
  const from = src.layouts.find((l) => tableKey(l.blockName) !== MODEL_SPACE);
  if (!from) return null;
  const group = newGroup();
  const { ops, added } = importLayoutOps(st.doc, src, [from.name], () => st.session.newHandle());
  if (!added[0] || !ops.length) return null;
  st.session.commit({ label: 'LAYOUTSET', ops, group });
  const lay = st.doc.layouts.find((l) => l.name === added[0]!.to)!;
  const block = tableKey(lay.blockName);
  const views: EditOp[] = readFrame(st.doc, lay).slots.flatMap((s, i): EditOp[] => {
    const names = (kept.frozen[i] ?? []).flatMap((n) => st.doc.layers.get(tableKey(n))?.name ?? []);
    const before = st.doc.entityIndex.get(s.handle) as ViewportEntity;
    return names.length ? [{ kind: 'modify', block, before, after: { ...before, frozenLayers: names } }] : [];
  });
  if (views.length) st.session.commit({ label: 'LAYOUTSET', ops: views, group });
  return lay.name;
}
