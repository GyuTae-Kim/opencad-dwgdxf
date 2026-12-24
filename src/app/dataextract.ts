/**
 * 데이터 추출: DATAEXTRACTION(DX, EATTEXT). 블록 참조의 이름·개수·속성 값(또는 모든 객체의 종류)을 모아
 * 도면에 표로 넣거나 CSV로 내려받는다. 프롬프트는 AutoCAD 2026 한국어판을 따른다.
 */
import { isPaperView } from '../core/model';
import { extractData, toCsv } from '../edit/extract';
import { isShown } from '../edit/nested';
import { isLayoutBlock } from '../edit/session';
import { createTable, setText, tableHeight, tableWidth } from '../edit/table/model';
import { addTableOps } from '../edit/table/ops';
import { currentTableStyle, defaultTableStyle, isMetric } from '../edit/table/style';
import type { App } from './app';
import { tellHidden, tellMinsert } from './count';
import { cellMeasure, cellText, colWidths } from './tablefit';
import { currentElevation, currentProps } from './draw';
import { baseName, download } from './export';
import { form } from './ui/dom';
import { drawnText } from './drawntext';
import { uiFill, uiText } from './i18n-text';
import { currentUcs, toUcs, toWcs, ucsBox } from './ucs';

export function registerDataExtractCommands(app: App): void {
  app.register({
    name: 'DATAEXTRACTION',
    aliases: ['DX', 'EATTEXT'],
    title: '데이터 추출',
    async run(ctx) {
      const st = app.active!;
      const doc = st.doc;
      const title0 = (await drawnText(app, ['데이터 추출']))('데이터 추출');
      const v = await form('데이터 추출', [
        {
          key: 'scope',
          label: '데이터 원본',
          type: 'select',
          value: st.selection.size ? 'select' : 'space',
          options: [
            { value: 'space', label: '지금 공간의 모든 객체' },
            // 도움말 "Data Extraction - Additional Settings Dialog Box"의 Extract From ▸ All Objects in Drawing(750차)
            { value: 'drawing', label: '모형과 모든 배치의 객체' },
            { value: 'select', label: '현재 도면에서 객체 선택' },
          ],
        },
        {
          key: 'kind',
          label: '객체',
          type: 'select',
          value: 'blocks',
          options: [
            { value: 'blocks', label: '블록만 표시(이름·속성)' },
            { value: 'all', label: '모든 객체 종류 표시' },
          ],
        },
        { key: 'nested', label: '블록·배열 안의 객체도 추출', type: 'check', value: true },
        { key: 'attributes', label: '블록 속성 값 열', type: 'check', value: true },
        { key: 'layer', label: '도면층 열', type: 'check', value: false },
        { key: 'combine', label: '같은 행 결합(개수 열)', type: 'check', value: true },
        {
          key: 'output',
          label: '출력',
          type: 'select',
          value: 'table',
          options: [
            { value: 'table', label: '데이터 추출 테이블을 도면에 삽입' },
            { value: 'csv', label: 'CSV 파일로 내려받기' },
            { value: 'both', label: '둘 다' },
          ],
        },
        // 표 제목 기본값은 화면 언어로(739차 — 입력 칸 값은 번역층이 옮기지 않는다), 도면 글꼴로 그릴 수 있는 글로(741차)
        { key: 'title', label: '표 제목', type: 'text', value: title0 },
      ]);
      if (!v) return;
      const block = doc.blocks.get(st.space);
      let ents = block?.entities ?? [];
      if (v.scope === 'drawing') ents = [...doc.blocks.entries()].filter(([k]) => isLayoutBlock(k)).flatMap(([, b]) => b.entities);
      // 배치 용지 자체인 뷰포트는 객체가 아니다(「모두」 꼴 고르기와 같은 셈)
      ents = ents.filter((e) => !isPaperView(e));
      if (v.scope === 'select') {
        const hs = await ctx.getSelection('객체 선택:');
        if (!hs.length) return;
        const set = new Set(hs);
        ents = ents.filter((e) => set.has(e.handle));
      }
      // 꺼지거나 동결된 도면층은 뺀다 — 뺀 수를 말한다(749차, 전에는 말없이 빠졌다)
      if (v.kind === 'blocks') ents = ents.filter((e) => e.type === 'INSERT');
      const picked = ents.length;
      ents = ents.filter((e) => isShown(doc, e));
      tellHidden(ctx, picked - ents.length);
      // 열 머리글·종류 이름은 앱 글 — 화면 언어로(741차, 전에는 어느 언어 화면에서도 한국어). CSV는 uiText, 도면에 그리는 표는 아래 drawnText
      const used = new Set<string>();
      const collect = (word: (ko: string) => string) => extractData(doc, ents, { blocksOnly: v.kind === 'blocks', attributes: !!v.attributes, layer: !!v.layer, combine: !!v.combine, nested: !!v.nested }, (ko) => (used.add(ko), word(ko)));
      let res = collect(uiText);
      if (!res.rows.length) {
        ctx.print(v.kind === 'blocks' ? '추출할 블록 참조가 없습니다.' : '추출할 객체가 없습니다.', 'err');
        return;
      }
      if (res.grouped) ctx.print(`따로 두면 ${res.grouped}개 행이라 같은 행을 묶었습니다.`);
      tellMinsert(ctx, ents);
      ctx.print(`${res.rows.length}개 행, ${res.columns.length}개 열을 추출했습니다.`);
      if (v.output === 'csv' || v.output === 'both') {
        // 내려받기 이름의 앱 낱말은 화면 언어로(739차 — 사전 틀 「{0}_데이터추출.csv」, 도면 이름은 그대로)
        download(new Blob([toCsv(res)], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_데이터추출.csv', baseName(st.saveName)));
        ctx.print('CSV 파일을 내려받았습니다.');
      }
      if (v.output === 'csv') return;
      const drawn = await drawnText(app, [...used]);
      if (drawn !== uiText) res = collect(drawn);
      const entry = currentTableStyle(doc);
      const style = entry?.style ?? defaultTableStyle(isMetric(doc));
      const title = String(v.title ?? '').trim();
      let data = createTable({ cols: res.columns.length, colWidth: 10, dataRows: res.rows.length, rowLines: 1, first: title ? 'title' : 'header', second: title ? 'header' : 'data' }, style);
      data = { ...data, colWidths: colWidths(res, style.cells.data.height, style.hMargin, cellMeasure(app, doc, style)) };
      let r0 = 0;
      if (title) data = setText(data, r0++, 0, cellText(title));
      res.columns.forEach((c, i) => (data = setText(data, r0, i, cellText(c))));
      r0++;
      res.rows.forEach((row, ri) => row.forEach((s, ci) => (data = setText(data, r0 + ri, ci, cellText(s)))));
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
      // 209차: 찍은 표 삽입점의 Z는 현재 고도(ELEVATION, 배치는 PELEVATION — Autodesk ELEV 도움말: X·Y만 준 점의 Z). 전에는 늘 0이었다 — TABLE(208차)과 같은 꼴
      const r = addTableOps(doc, () => st.session.newHandle(), { space: st.space, data, style, styleHandle: entry?.handle, insert: { x: p.point.x, y: p.point.y, z: currentElevation(app) }, rotation: u.angle, props: currentProps(app) });
      st.session.commit({ label: 'DATAEXTRACTION', ops: r.ops, group: ctx.group });
      app.lastCreated = [r.table.handle];
    },
  });
}
