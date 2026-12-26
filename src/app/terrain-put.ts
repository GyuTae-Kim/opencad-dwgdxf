/**
 * 지반의 명령(TERRAIN — 805차)이 도면과 주고받는 나머지: 측량 파일을 점 객체로 넣기, 토공량표와 측점마다의 표, 도면을 고친 뒤 옛것이 된 것 맞추기
 *  - 파일의 열의 차례와 좌표의 기준(원점 · 방향 · 단위)은 점 번호와 좌표표(POINTSET — 803차)의 것을 그대로 쓴다: 같은 파일을 두 명령이 다르게 읽지 않게
 *  - 점은 도면층 「측량점」에 높이(Z)를 가진 점 객체로 넣는다. 다시 넣으면 앞의 것을 바꾼다
 */
import type { Entity, Layer } from '../core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../core/model';
import { missingAppOps } from '../edit/editcmds2/appid';
import { GROUND_APP, type GroundKind, groundMark, isGroundMark, readGroundMark } from '../edit/ground/mark';
import type { Row } from '../edit/points/files';
import { drawn } from '../edit/points/frame';
import type { EditOp } from '../edit/session';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import type { LateThing } from './drawnlate';
import { uiText } from './i18n-text';
import { unlockedOnly } from './layers';
import { pointsOf } from './pointset';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';
import { type Terrain, knownTerrain, terrainOf } from './terrain';
import { type Drawable, TerrainDraw } from './terrain-draw';

export type TableKind = 'volume' | 'stations';

/** 측량한 점들을 도면에. bare = 높이가 없는 줄의 수. held면 앞의 것이 잠겨 있어 넣지 않았다 */
export function putShots(app: App, st: DocState, rows: readonly Row[], ctx?: CommandContext): { put: number; was: number; bare: number; held: boolean; layer: string } | null {
  const f = pointsOf(app, st).frame;
  if (!f || app.active !== st) return null;
  const { doc, session } = st;
  const model = doc.blocks.get(MODEL_SPACE)!;
  const name = uiText('측량점');
  const had = doc.layers.get(tableKey(name));
  const layer = had?.name ?? name;
  const old = model.entities.filter((e) => readGroundMark(e)?.kind === 'shot');
  const own = rows.filter((r) => r.z !== null);
  const none = { put: 0, was: 0, bare: rows.length - own.length, held: false, layer };
  if (!own.length) return none;
  if (unlockedOnly(app, old.map((e) => e.handle)).length < old.length) return { ...none, held: true };
  const ops: EditOp[] = [...missingAppOps(doc, [GROUND_APP], () => session.newHandle())];
  if (!had) ops.push({ kind: 'layer', key: tableKey(name), before: null, after: { name, handle: session.newHandle(), flags: 0, color: { aci: 3 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: true, transparency: 255 } as Layer });
  const gone = new Set(old);
  for (let index = model.entities.length - 1; index >= 0; index--) if (gone.has(model.entities[index]!)) ops.push({ kind: 'remove', block: MODEL_SPACE, entity: model.entities[index]!, index });
  const mark = groundMark({ kind: 'shot', sum: '', at: null });
  for (const r of own) ops.push({ kind: 'add', block: MODEL_SPACE, entity: { ...entityDefaults(), type: 'POINT', handle: session.newHandle(), layer, position: { ...drawn(f, r.p), z: (r.z! - f.rise) / f.k }, angle: 0, xdata: [mark], ...(model.recordHandle ? { owner: model.recordHandle } : {}) } as Entity });
  // 처음 값의 점 모양은 한 화소라 보이지 않는다. 다른 점 객체가 없을 때만 바꾼다. 크기 0은 화면의 5%라 점이 많으면 도면을 덮는다: 점 사이의 1/7쯤으로
  const mode = Number(doc.header.get('$PDMODE') ?? 0);
  if (mode < 2 && ![...doc.blocks.values()].some((b) => b.entities.some((e) => e.type === 'POINT' && !gone.has(e)))) {
    const b = own.reduce((m, r) => ({ x0: Math.min(m.x0, r.p.x), y0: Math.min(m.y0, r.p.y), x1: Math.max(m.x1, r.p.x), y1: Math.max(m.y1, r.p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    const size = (0.15 * Math.sqrt(((b.x1 - b.x0) * (b.y1 - b.y0)) / own.length)) / f.k;
    ops.push({ kind: 'header', name: '$PDMODE', before: doc.header.get('$PDMODE'), after: 3 });
    if (size > 0 && !Number(doc.header.get('$PDSIZE') ?? 0)) ops.push({ kind: 'header', name: '$PDSIZE', before: doc.header.get('$PDSIZE'), after: size });
  }
  session.commit({ label: 'TERRAIN', ops, ...(ctx ? { group: ctx.group } : {}) });
  return { ...none, put: own.length, was: old.length };
}

const textsOf = (t: Terrain, kind: TableKind, word: (ko: string) => string): string[][] => (kind === 'volume' ? t.volumeRows(word) : t.stationRows(word));
/** 자리를 물어 표를 넣는다. 배치를 보고 있으면 배치에 */
export async function insertTable(t: Terrain, ctx: CommandContext, kind: TableKind): Promise<boolean> {
  const { app, st } = t;
  const word = await new TerrainDraw(t).words();
  const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || new TerrainDraw(t).labelHeight / t.k;
  const handle = await placeTable(app, st, ctx, 'TERRAIN', h, async (picked) => {
    if (picked && t.late) t.load();
    return app.active === st && !ctx.signal?.aborted ? textsOf(t, kind, word) : null;
  }, { xdata: [groundMark({ kind, sum: '', at: null })] });
  if (handle) t.settle();
  return !!handle;
}

/** 도면에 넣은 표들 */
function tablesIn(st: DocState): { e: Entity; kind: TableKind }[] {
  const out: { e: Entity; kind: TableKind }[] = [];
  for (const [k, b] of st.doc.blocks)
    if (/^\*(MODEL|PAPER)_SPACE/i.test(k)) for (const e of b.entities) ((m) => (m === 'volume' || m === 'stations') && out.push({ e, kind: m }))(isGroundMark(e) ? readGroundMark(e)?.kind : undefined);
  return out;
}
export interface Stale {
  drawn: Drawable[];
  tables: { e: Entity; kind: TableKind }[];
}
/** 넣은 뒤 도면이나 고르기가 바뀌어 지금과 다른 것 */
export async function staleOf(t: Terrain): Promise<Stale> {
  const { st } = t;
  const tables = tablesIn(st);
  const word = tables.length ? await new TerrainDraw(t).words() : (s: string): string => s;
  return {
    drawn: [...t.placed()].flatMap(([k, x]) => (x.late ? [k as Drawable] : [])),
    tables: tables.filter(({ e, kind }) => tableDiffers(st.doc, placedTable(st.doc, e.handle), () => textsOf(t, kind, word))),
  };
}
/** 옛것을 지금에 맞춘다. 잠겨 있어 두었으면 held */
export async function refresh(t: Terrain, ctx: CommandContext): Promise<{ done: number; held: number }> {
  const { app, st } = t;
  const { drawn: list, tables } = await staleOf(t);
  const draw = new TerrainDraw(t);
  let [done, held] = [0, 0];
  for (const kind of list) {
    const r = await draw.commit(kind, ctx);
    if (r.held) held++;
    else if (r.put) done++;
  }
  const word = await draw.words();
  if (app.active !== st || ctx.signal?.aborted) return { done, held };
  for (const { e, kind } of tables) {
    const p = placedTable(st.doc, e.handle);
    const ops = p ? refitOps(app, st, p, textsOf(t, kind, word)) : [];
    if (ops.length) {
      session(st, ops, ctx);
      done++;
    } else held++;
  }
  t.settle();
  return { done, held };
}
const session = (st: DocState, ops: EditOp[], ctx: CommandContext): void => st.session.commit({ label: 'TERRAIN', ops, group: ctx.group });

const NAMES: Record<Drawable | TableKind, string> = { mesh: '도면과 다른 지반의 삼각망', contour: '도면과 다른 등고선', zone: '도면과 다른 깎고 쌓는 자리', profile: '도면과 다른 종단면도', cross: '도면과 다른 횡단면도', volume: '도면과 다른 토공량표', stations: '도면과 다른 측점마다의 토공량표' };
/** 인쇄하기 전의 물음(804차 — drawnlate.ts): 이 브라우저가 고르기를 간직한 파일만 */
export async function lateGround(app: App, st: DocState): Promise<LateThing[]> {
  if (!knownTerrain(st)) return [];
  const t = terrainOf(app, st);
  const { drawn: list, tables } = await staleOf(t);
  const fix = (ctx: CommandContext): Promise<unknown> => refresh(t, ctx);
  return [...new Set<GroundKind>([...list, ...tables.map((x) => x.kind)])].map((k) => ({ text: uiText(NAMES[k as Drawable]), fix }));
}
