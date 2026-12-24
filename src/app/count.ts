/**
 * 블록 개수: COUNT(개수 창 — 블록별 개수, 누르면 그 참조를 고르고 확대), COUNTTABLE(개수 표 삽입).
 * 범위는 지금 공간 전체 또는 고른 객체다.
 */
import { minsertCells } from '../core/limits';
import type { Entity, InsertEntity } from '../core/model';
import { type CountRow, countRows } from '../edit/count';
import { boundsOf } from '../edit/geom/query';
import { isShown } from '../edit/nested';
import { createTable, setText, tableHeight, tableWidth } from '../edit/table/model';
import { addTableOps } from '../edit/table/ops';
import { currentTableStyle, defaultTableStyle, isMetric } from '../edit/table/style';
import type { App, CommandContext } from './app';
import { currentElevation, currentProps } from './draw';
import { drawnText } from './drawntext';
import { uiText } from './i18n-text';
import { currentUcs, toUcs, toWcs, ucsBox } from './ucs';
import { cellMeasure, cellText, colWidths } from './tablefit';
import { dialog, h } from './ui/dom';

/** 꺼지거나 동결된 도면층에 있어 뺀 객체 수를 말한다(749차 — COUNT·COUNTTABLE·DATAEXTRACTION) */
export function tellHidden(ctx: CommandContext, n: number): void {
  if (n) ctx.print(`꺼지거나 동결된 도면층에 있거나 숨긴 객체 ${n}개는 뺐습니다.`);
}

/** 다중 삽입을 배열 칸마다가 아니라 참조 하나로 센 명령(BCOUNT·DATAEXTRACTION)이 그렇게 말한다(749차 — COUNT는 칸마다 센다) */
export function tellMinsert(ctx: CommandContext, ents: readonly Entity[]): void {
  const n = ents.filter((e) => e.type === 'INSERT' && minsertCells(e) > 1).length;
  if (n) ctx.print(`다중 삽입(MINSERT) ${n}개는 배열 칸마다가 아니라 하나씩 셌습니다.`);
}

function scopeRows(app: App, ctx: CommandContext, handles: string[] | null): CountRow[] {
  const st = app.active!;
  const ents = handles ? handles.map((x) => st.doc.entityIndex.get(x)).filter((e) => !!e) : (st.doc.blocks.get(st.space)?.entities ?? []);
  const refs = ents.filter((e): e is InsertEntity => e.type === 'INSERT');
  const shown = refs.filter((e) => isShown(st.doc, e));
  tellHidden(ctx, refs.length - shown.length);
  return countRows(st.doc, shown);
}

async function insertCountTable(app: App, ctx: CommandContext, rows: CountRow[]): Promise<void> {
  const st = app.active!;
  const doc = st.doc;
  const entry = currentTableStyle(doc);
  const style = entry?.style ?? defaultTableStyle(isMetric(doc));
  let data = createTable({ cols: 2, colWidth: 10, dataRows: rows.length, rowLines: 1, first: 'title', second: 'header' }, style);
  // 표 제목·머리글은 앱 글 — 화면 언어로(741차, 도면 글꼴에 없는 글자가 든 낱말은 영어)
  const word = await drawnText(app, ['개수', '항목']);
  data = { ...data, colWidths: colWidths({ columns: [word('항목'), word('개수')], rows: rows.map((r) => [r.name, String(r.count)]) }, style.cells.data.height, style.hMargin, cellMeasure(app, doc, style)) };
  data = setText(data, 0, 0, word('개수'));
  data = setText(data, 1, 0, word('항목'));
  data = setText(data, 1, 1, word('개수'));
  rows.forEach((r, i) => {
    data = setText(data, 2 + i, 0, cellText(r.name));
    data = setText(data, 2 + i, 1, String(r.count));
  });
  const w = tableWidth(data);
  const hgt = tableHeight(data);
  const flow = style.flow;
  const u = currentUcs(st);
  const p = await ctx.getPoint('테이블 삽입점 지정:', {
    // 표의 가로는 지금 UCS의 X축(753차 — TABLE과 같게)
    rubber: (q) => {
      const p0 = toUcs(u, q);
      return [{ pts: ucsBox(u, q, toWcs(u, { x: p0.x + w, y: flow === 1 ? p0.y + hgt : p0.y - hgt })), closed: true, dashed: true }];
    },
  });
  if (!('point' in p)) return;
  // 209차: 찍은 표 삽입점의 Z는 현재 고도(ELEVATION, 배치는 PELEVATION — Autodesk ELEV 도움말: X·Y만 준 점의 Z). 전에는 늘 0이었다.
  // COUNT의 「표 삽입」과 COUNTTABLE이 함께 쓴다 — TABLE(208차)과 같은 꼴(DXF 참조서 ACAD_TABLE은 삽입점 10의 Z 말고 고도 칸이 없다)
  const r = addTableOps(doc, () => st.session.newHandle(), { space: st.space, data, style, styleHandle: entry?.handle, insert: { x: p.point.x, y: p.point.y, z: currentElevation(app) }, rotation: u.angle, props: currentProps(app) });
  st.session.commit({ label: 'COUNTTABLE', ops: r.ops, group: ctx.group });
  app.lastCreated = [r.table.handle];
}

export function registerCountCommands(app: App): void {
  app.register({
    name: 'COUNT',
    title: '개수',
    async run(ctx) {
      const st = app.active!;
      const picked = st.selection.size ? [...st.selection] : null;
      const rows = scopeRows(app, ctx, picked);
      if (!rows.length) {
        ctx.print(`${uiText(picked ? '고른 객체' : '지금 공간')}에 셀 블록 참조가 없습니다.`);
        return;
      }
      const total = rows.reduce((n, r) => n + r.count, 0);
      ctx.print(`블록 ${rows.length}종, 참조 ${total}개(${uiText(picked ? '고른 객체' : '지금 공간 전체')}, 중첩 포함).`);
      let want: 'table' | null = null;
      await new Promise<void>((resolve) => {
        const list = h(
          'table',
          { class: 'count-table', style: 'width:100%;border-collapse:collapse' },
          h('thead', {}, h('tr', {}, h('th', { style: 'text-align:left' }, '항목'), h('th', { style: 'text-align:right' }, '개수'))),
          h(
            'tbody',
            {},
            ...rows.map((r) => {
              // 이름은 단추라 Tab·Enter로도 닿는다(750차). 줄 어디를 눌러도 같은 일(click이 줄로 올라온다)
              const title = '누르면 이 블록이거나 이 블록이 안에 든 참조를 고르고 확대합니다';
              const tr = h('tr', { style: 'cursor:pointer', title }, h('td', {}, h('button', { type: 'button', class: 'count-row', style: 'display:block;width:100%;min-height:32px;padding:4px 0;border:0;background:none;color:inherit;font:inherit;text-align:left;overflow-wrap:anywhere;cursor:pointer', title }, h('span', { translate: 'no' }, r.name))), h('td', { style: 'text-align:right' }, String(r.count)));
              tr.addEventListener('click', () => {
                const hs = r.handles;
                app.setSelection(hs, 'replace');
                // 명령 안이므로 ZOOM 명령 대신 화면만 맞춘다
                const b = boundsOf(hs.map((x) => st.doc.entityIndex.get(x)!).filter(Boolean), st.doc);
                if (b) app.view.zoomRect(b.minX, b.minY, b.maxX, b.maxY, true, 0.1);
              });
              return tr;
            }),
          ),
        );
        const back = dialog('개수', h('div', { style: 'max-height:50vh;overflow:auto;min-width:280px' }, list), [
          { label: '표 삽입', run: () => void (want = 'table') },
          { label: '닫기', primary: true },
        ]);
        new MutationObserver((_, ob) => {
          if (!back.isConnected) {
            ob.disconnect();
            resolve();
          }
        }).observe(document.body, { childList: true });
      });
      if (want === 'table') await insertCountTable(app, ctx, rows);
    },
  });

  app.register({
    name: 'COUNTTABLE',
    title: '개수 표 삽입',
    async run(ctx) {
      const hs = await ctx.getSelection('객체 선택 <지금 공간 전체>:');
      const rows = scopeRows(app, ctx, hs.length ? hs : null);
      if (!rows.length) {
        ctx.print('셀 블록 참조가 없습니다.');
        return;
      }
      app.clearSelection();
      await insertCountTable(app, ctx, rows);
    },
  });
}
