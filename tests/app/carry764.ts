/** 764차 시험 둘(copykeep764 · copycarry764)이 함께 쓰는 틀: 진짜 App에 명령을 넣고, 객체 몇 개만 그린 선분으로 그림을 견준다 */
import { expect } from 'vitest';
import type { CadDocument, Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { DocState } from '../../src/app/docstate';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerModifyCommands } from '../../src/app/modify';
import { expandDisplayList } from '../../src/app/pick';
import { registerXclipCommands } from '../../src/app/xclip';
import { createNewDocument } from '../../src/core/newdoc';
import { type Affine, affApply } from '../../src/edit/geom/math';
import { EditSession } from '../../src/edit/session';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

const text = new TextEngine(null);
export type Seg = [string, number, number, number, number];

/** 공간의 객체 가운데 ents만 그린 선분들 */
export function pic(doc: CadDocument, ents: readonly Entity[], space = MODEL_SPACE): Seg[] {
  const def = doc.blocks.get(space)!;
  const s = buildSpace({ ...doc, blocks: new Map(doc.blocks).set(space, { ...def, entities: [...ents] }) }, space, { text });
  const out: Seg[] = [];
  s.styles.specs.forEach((spec, i) => {
    // freezeLayers는 화면이 켜고 끄려고 안쪽 객체의 도면층 줄을 적은 것이라 뺀다(최상위 객체는 비어 있다)
    const key = JSON.stringify({ ...spec, freezeLayers: 0 });
    const { segs } = expandDisplayList(s.list, undefined, (x) => x === i);
    for (let k = 0; k < segs.length; k += 4) out.push([key, segs[k]!, segs[k + 1]!, segs[k + 2]!, segs[k + 3]!]);
  });
  return out;
}
export const moved = (p: Seg[], ...ms: Affine[]): Seg[] =>
  ms.flatMap((m) =>
    p.map(([s, a, b, c, d]): Seg => {
      const [p0, p1] = [affApply(m, { x: a, y: b }), affApply(m, { x: c, y: d })];
      return [s, p0.x, p0.y, p1.x, p1.y];
    }),
  );
/** 두 그림에서 짝이 없는 선분 수 */
export function differs(a: Seg[], b: Seg[], tol = 0.02): number {
  const rest = [...b];
  let miss = 0;
  for (const [s, x0, y0, x1, y1] of a) {
    const near = (x: number, y: number) => Math.abs(x) <= tol && Math.abs(y) <= tol;
    const i = rest.findIndex(([t, u0, v0, u1, v1]) => s === t && ((near(u0 - x0, v0 - y0) && near(u1 - x1, v1 - y1)) || (near(u1 - x0, v1 - y0) && near(u0 - x1, v0 - y1))));
    if (i < 0) miss++;
    else rest.splice(i, 1);
  }
  return miss + rest.length;
}

export async function start(): Promise<RealApp> {
  const h = makeApp();
  registerCommands(h.app);
  registerModifyCommands(h.app);
  registerXclipCommands(h.app);
  const m = await Promise.all([import('../../src/app/dashcmds-array'), import('../../src/app/blockdefine'), import('../../src/app/copytolayer'), import('../../src/app/util2-select'), import('../../src/app/layoutcmds'), import('../../src/app/express-select'), import('../../src/app/annoscale'), import('../../src/app/assocarray')]);
  m[0].registerDashArrayCommand(h.app);
  m[1].registerBlockDefine(h.app, () => []);
  m[2].registerCopyToLayerCommands(h.app);
  m[3].registerUtil2SelectCommands(h.app);
  m[4].registerLayoutCommands(h.app);
  m[5].registerExpressSelectCommands(h.app);
  m[6].registerAnnoScaleCommands(h.app);
  m[7].registerAssocArrayCommands(h.app);
  for (const k of ['osnapOn', 'polarOn', 'otrackOn', 'dynOn'] as const) h.app[k] = false;
  return h;
}
export const model = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities;
export function put(h: RealApp, ...ents: Entity[]): string[] {
  for (const e of ents) {
    e.handle = h.st.session.newHandle();
    e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  }
  h.st.session.commit({ label: 'TEST', ops: ents.map((entity) => ({ kind: 'add', block: MODEL_SPACE, entity })) });
  return ents.map((e) => e.handle);
}
export function define(h: RealApp, name: string, ents: Entity[]): void {
  const n = () => h.st.session.newHandle();
  const rec = n();
  for (const e of ents) Object.assign(e, { handle: n(), owner: rec });
  h.st.session.commit({
    label: 'TEST',
    ops: [
      { kind: 'blockRecord', key: tableKey(name), before: null, after: { name, handle: rec, flags: 0, insertUnits: 0, explodable: true, scalable: true } },
      { kind: 'blockDef', key: tableKey(name), before: null, after: { name, handle: n(), recordHandle: rec, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: ents, endHandle: n() } },
    ],
  });
}
export const insertOf = (block: string, more: Partial<InsertEntity> = {}): InsertEntity => ({
  ...entityDefaults(),
  type: 'INSERT',
  handle: '',
  block,
  insert: { x: 100, y: 50, z: 0 },
  scale: { x: 1.5, y: 1, z: 1 },
  rotation: 0.35,
  columnCount: 1,
  rowCount: 1,
  columnSpacing: 0,
  rowSpacing: 0,
  attribs: [],
  ...more,
});
export const grid = () => [...[0, 7, 18, 31, 47].map((x) => line(x, 0, x, 40)), ...[0, 9, 22, 40].map((y) => line(0, y, 47, y))] as Entity[];
/** 자르기: 뒤집히면 다른 그림이 되는 다섯모(그림의 한 구석) */
export const CLIP = [{ x: 95, y: 55 }, { x: 140, y: 60 }, { x: 150, y: 80 }, { x: 120, y: 92 }, { x: 98, y: 75 }];

export async function feed(h: RealApp, cmd: string, ...steps: (string | string[] | { handle: string })[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) throw new Error(`${cmd}: 물음이 없다(${String(s)})`);
    if (typeof s === 'string') h.app.submitInput(s);
    else {
      const req = (h.app as unknown as { request: { kind: string; resolve(r: unknown): void } | null }).request;
      expect(req?.kind, `${cmd} 고르기: ${h.cmd.prompt}`).toBe(Array.isArray(s) ? 'select' : 'entity');
      req!.resolve(Array.isArray(s) ? { handles: s } : { ...s, point: { x: 0, y: 0 } });
    }
    await settle();
  }
  if (h.app.pendingInput) throw new Error(`${cmd}: 끝나지 않음 — ${h.cmd.prompt}`);
}

/** 다른 도면을 하나 더 열고 그리로 간다 */
export function other(h: RealApp, doc = createNewDocument('metric')): void {
  const st = new DocState(2, doc, 'u.dwg', 0, 0);
  st.session = new EditSession(doc, () => {});
  bindCommitHooks(h.app, st);
  h.app.docs.push(st);
  h.app.active = st;
  h.st = st;
  h.doc = doc;
}
