/**
 * 판의 표를 도면에 표(TABLE)로 넣고, 지금 값에 맞추는 길. 방 면적표(roomcmd.ts — 777차)에서 옮겨 도면층 물량표(layerqty.ts — 784차)와 바뀐 것 목록(comparemarks.ts —
 * 786차)이 함께 쓴다.
 * 표의 글은 첫 줄이 제목(첫 칸), 둘째 줄이 머리글, 나머지가 값이다. 넣은 표는 저절로 바뀌지 않는다
 */
import type { CadDocument, Entity, InsertEntity, TableEntity, XData } from '../core/model';
import { MODEL_SPACE } from '../core/model';
import { missingAppOps } from '../edit/editcmds2/appid';
import type { EditOp } from '../edit/session';
import { type TableData, createTable, tableHeight, tableWidth } from '../edit/table/model';
import { addTableOps, updateTableOps } from '../edit/table/ops';
import { readTable } from '../edit/table/read';
import { type TableStyle, currentTableStyle, defaultTableStyle, isMetric } from '../edit/table/style';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { currentElevation, currentProps } from './draw';
import { unlockedOnly } from './layers';
import { strokeHas } from '../text/fonts';
import { fitTable } from './tablecmds';
import { cellMeasure, cellText, colWidths } from './tablefit';
import { currentUcs, toUcs, toWcs, ucsBox } from './ucs';

export type Texts = readonly string[][];
export interface PutTable {
  e: TableEntity | InsertEntity;
  space: string;
}

/** 그 객체들의 글자 높이의 가운뎃값. 글자가 없으면 0 */
export function middleTextHeight(list: readonly Entity[]): number {
  const own = list.flatMap((e) => ((e.type === 'TEXT' || e.type === 'MTEXT') && e.height > 0 ? [e.height] : [])).sort((a, b) => a - b);
  return own[own.length >> 1] ?? 0;
}

/** 넣은 표와 그 공간. 지웠으면 null */
export function placedTable(doc: CadDocument, handle: string | undefined): PutTable | null {
  const e = handle ? doc.entityIndex.get(handle) : undefined;
  if (!e || (e.type !== 'ACAD_TABLE' && e.type !== 'INSERT')) return null;
  for (const [space, b] of doc.blocks) if (/^\*(MODEL|PAPER)_SPACE/i.test(space) && b.entities.some((x) => x.handle === e.handle)) return { e, space };
  return null;
}

/** 표의 제목 칸의 글 */
export const titleOf = (doc: CadDocument, { e }: PutTable): string | undefined => readTable(e, doc)?.data.cells[0]?.text;

/** 넣은 표의 글이 이 글들과 다른지 */
export function tableDiffers(doc: CadDocument, t: PutTable | null, texts: () => Texts): boolean {
  const data = t && readTable(t.e, doc)?.data;
  if (!data) return false;
  const want = texts();
  const cols = want[0]?.length ?? 0;
  return data.cols !== cols || data.rows !== want.length || want.some((row, i) => row.some((s, k) => (data.cells[i * cols + k]?.text ?? '') !== cellText(s)));
}

/** 표의 글을 칸에 넣는다. k = 표 유형의 문자 높이에 곱할 배율, wide = 열이 넘지 않을 폭(글자 높이의 배. 넘는 글은 줄을 바꾸고 행을 키운다) */
function tableData(app: App, texts: Texts, style: TableStyle, k: number, wide = Infinity): TableData {
  const [, columns, ...rows] = texts as [string[], string[], ...string[][]];
  const measure = cellMeasure(app, app.active!.doc, style);
  const data = createTable({ cols: columns.length, colWidth: 10, dataRows: rows.length, rowLines: 1, first: 'title', second: 'header' }, style);
  // 칸의 여백은 표 유형의 것이라 글자를 줄여도 줄지 않는다: 줄인 여백으로 열을 잡으면 m 도면에서 글이 접혀 옆 줄과 겹쳤다(812차)
  data.colWidths = colWidths({ columns, rows }, style.cells.data.height * k, style.hMargin * Math.max(1, k), (t, head) => measure(t, head) * k);
  const most = style.cells.data.height * k * wide;
  data.colWidths = data.colWidths.map((w) => Math.min(w, most));
  data.rowHeights = data.rowHeights.map((h) => h * k);
  data.baseRowHeights = [...data.rowHeights];
  texts.forEach((row, r) =>
    row.forEach((s, c) => {
      const cell = data.cells[r * data.cols + c]!;
      cell.text = cellText(s);
      if (Math.abs(k - 1) < 1e-9) return;
      // 여백은 표 유형의 것이라 키운 칸에서는 글을 위아래 가운데에 둔다
      const own = style.cells[data.rowKinds[r]!];
      cell.height = own.height * k;
      cell.align = ((own.align - 1) % 3) + 4;
    }),
  );
  return wide === Infinity ? data : fitTable(app, data, style);
}

/** 넣은 표를 이 글들로 맞추는 일. 잠긴 도면층의 표면 비었다 */
export function refitOps(app: App, st: DocState, t: PutTable, texts: Texts, wide = Infinity): EditOp[] {
  const rt = unlockedOnly(app, [t.e.handle]).length ? readTable(t.e, st.doc) : null;
  if (!rt) return [];
  const { data } = rt;
  // 줄 수가 같으면 사용자가 고친 서식을 남기고 글만 바꾼다
  const same = data.rows === texts.length && data.cols === texts[0]!.length;
  const next = same ? { ...data, cells: data.cells.map((c, i) => ({ ...c, text: cellText(texts[Math.floor(i / data.cols)]![i % data.cols]!) })) } : tableData(app, texts, rt.style, (data.cells[data.cols]?.height ?? rt.style.cells.header.height) / rt.style.cells.header.height, wide);
  return updateTableOps(st.doc, () => st.session.newHandle(), t.e, t.space, same && wide !== Infinity ? fitTable(app, next, rt.style) : next, rt.style, rt.styleEntry?.handle).ops;
}

/**
 * 자리를 물어 표를 넣고 핸들을 돌려준다. h = 그 도면의 글자 높이(모르면 0): 모형에는 이 크기로, 종이에는 표 유형 그대로. 표 유형이 도면의 크기에 맞으면(3배 안) 그것을 따른다.
 * now = 넣을 글. 묻는 동안 도면이나 이름이 바뀔 수 있어 자리를 찍은 뒤 다시 부른다. 넣을 수 없게 되었으면 null
 * wide = 열이 넘지 않을 폭(글자 높이의 배), xdata = 표에 적어 둘 확장 자료
 */
export async function placeTable(app: App, st: DocState, ctx: CommandContext, label: string, h: number, now: (picked: boolean) => Promise<Texts | null>, { wide, xdata }: { wide?: number; xdata?: XData[] } = {}): Promise<string | null> {
  const { doc } = st;
  const entry = currentTableStyle(doc);
  const style = entry?.style ?? defaultTableStyle(isMetric(doc));
  const own = style.cells.data.height;
  const k = st.space === MODEL_SPACE && h > 0 && (h > own * 3 || h < own / 3) ? h / own : 1;
  const first = await now(false);
  if (!first) return null;
  // 열 폭을 재려면 글꼴 조각이 있어야 한다. 받지 못하면 글자 수로 어림한다
  const need = [...first.flat().join('')].map((c) => c.codePointAt(0)!).filter((c) => !strokeHas(c));
  if (need.length) await app.fontLib.require(need).catch(() => undefined);
  if (app.active !== st || ctx.signal?.aborted) return null;
  const shape = tableData(app, first, style, k, wide);
  const [w, tall] = [tableWidth(shape), tableHeight(shape)];
  const u = currentUcs(st);
  const p = await ctx.getPoint('테이블 삽입점 지정:', {
    rubber: (q) => {
      const o = toUcs(u, q);
      return [{ pts: ucsBox(u, q, toWcs(u, { x: o.x + w, y: style.flow === 1 ? o.y + tall : o.y - tall })), closed: true, dashed: true }];
    },
  });
  const texts = 'point' in p ? await now(true) : null;
  if (!('point' in p) || !texts) return null;
  const r = addTableOps(doc, () => st.session.newHandle(), { space: st.space, data: tableData(app, texts, style, k, wide), style, styleHandle: entry?.handle, insert: { x: p.point.x, y: p.point.y, z: currentElevation(app) }, rotation: u.angle, props: { ...currentProps(app), ...(xdata ? { xdata } : {}) } });
  const apps = missingAppOps(doc, (xdata ?? []).map((x) => x.app), () => st.session.newHandle());
  st.session.commit({ label, ops: [...apps, ...r.ops], group: ctx.group });
  app.lastCreated = [r.table.handle];
  return r.table.handle;
}
