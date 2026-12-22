/**
 * PDF 가져오기: PDFIMPORT. 고른 PDF의 한 쪽에서 벡터 형상(선·곡선)·솔리드 채우기·문자를 도면 객체로 만든다.
 * 축척 1이면 실제 크기(미터법 도면은 mm, 영국식은 인치 — $INSUNITS는 보지 않는다). 파일은 이 컴퓨터를 떠나지 않는다.
 * 761차: 쪽은 지금 UCS에 나란히 놓고, 가져오지 않은 것(이미지·무늬 채우기·읽을 수 없는 글 등)의 수를 알린다.
 */
import { tableKey } from '../core/model';
import type { EditOp } from '../edit/session';
import type { PdfPageData } from '../edit/pdfimport';
import type { App } from './app';
import { currentElevation, currentProps } from './draw';
import { errText, ft } from './filetext';
import { failureLine } from './openerror';
import { typedDirection } from './ucs';
import { form, h } from './ui/dom';

async function pickPdf(): Promise<File | null> {
  const input = h('input', { type: 'file', accept: '.pdf,application/pdf', hidden: true }) as HTMLInputElement;
  document.body.append(input);
  try {
    return await new Promise<File | null>((resolve) => {
      input.addEventListener('change', () => resolve(input.files?.[0] ?? null), { once: true });
      input.addEventListener('cancel', () => resolve(null), { once: true });
      input.click();
    });
  } finally {
    input.remove();
  }
}

let preset: File | null = null;

/**
 * 앞서 고른 가져오기 설정(390차 — WCAG 3.3.7 중복 입력: 같은 PDF의 다른 쪽을 가져오려 다시 열면 축척·회전·칸·도면층이 처음 값으로 돌아갔다).
 * 쪽은 파일마다라 1부터. 여는 동안만(저장하지 않는다)
 */
let lastOpts: { scale: number; rotation: number; geometry: boolean; fills: boolean; text: boolean; lineweights: boolean; join: boolean; infer: boolean; hidden: boolean; layers: string } | null = null;

/** 다음 PDFIMPORT가 파일 고르기 대신 이 파일을 쓴다(IMPORT가 이미 고른 파일) */
export function presetPdfImportFile(f: File): void {
  preset = f;
}

export function registerPdfImportCommands(app: App): void {
  app.register({
    name: 'PDFIMPORT',
    aliases: ['IMPORTPDF'],
    title: 'PDF 가져오기',
    async run(ctx) {
      const st = app.active!;
      const doc = st.doc;
      const file = preset ?? (await pickPdf());
      preset = null;
      if (!file) return;
      const data = new Uint8Array(await file.arrayBuffer());
      ctx.print(`${ft(file.name)} 읽는 중…`);
      const vec = await import('./pdfvector');
      let pages: number;
      try {
        pages = await vec.pdfPageCount(data);
      } catch (e) {
        // PDF 해석기 조각을 받지 못함(412차 — 새 판 배포 뒤 옛 탭)은 영어 원문 대신 이미 있는 안내 글 한 줄(failureLine)
        ctx.print(failureLine(e, (m) => `PDF를 열지 못했습니다: ${m}`), 'err');
        return;
      }
      // PDF 해석기 조각을 받고 쪽을 세는 사이 Esc·다른 명령으로 그만두었으면 상자를 늦게 띄우지 않는다(449차 — 그만둔 뒤 상자가 떠 초점을 가져갔다)
      if (ctx.signal?.aborted) return;
      const metric = Number(doc.header.get('$MEASUREMENT') ?? 1) === 1;
      const v = await form('PDF 가져오기', [
        { key: 'page', label: `쪽(1~${pages})`, type: 'number', value: 1 },
        { key: 'scale', label: `축척(1 = 실제 크기, ${metric ? 'mm' : '인치'})`, type: 'number', value: lastOpts?.scale ?? 1 },
        { key: 'rotation', label: '회전(도)', type: 'number', value: lastOpts?.rotation ?? 0, signed: true },
        { key: 'geometry', label: '벡터 형상', type: 'check', value: lastOpts?.geometry ?? true },
        { key: 'fills', label: '솔리드 채우기', type: 'check', value: lastOpts?.fills ?? true },
        { key: 'text', label: '트루타입 문자', type: 'check', value: lastOpts?.text ?? true },
        { key: 'lineweights', label: '선가중치 적용', type: 'check', value: lastOpts?.lineweights ?? true },
        { key: 'join', label: '선 및 호 세그먼트 결합', type: 'check', value: lastOpts?.join ?? true },
        { key: 'infer', label: '한 줄로 늘어선 대시에서 선종류 추정', type: 'check', value: lastOpts?.infer ?? false },
        { key: 'hidden', label: '보이지 않는 문자(스캔한 쪽의 검색용 문자 등)', type: 'check', value: lastOpts?.hidden ?? false },
        {
          key: 'layers',
          label: '도면층',
          type: 'select',
          value: lastOpts?.layers ?? 'ocg',
          // PDF에 도면층이 없는 객체는 객체 도면층으로 간다
          options: [
            { value: 'ocg', label: 'PDF 도면층 사용(이름 앞에 PDF_)' },
            { value: 'pdf', label: '객체 도면층 작성(PDF_Geometry·PDF_Solid Fills·PDF_Text)' },
            { value: 'current', label: '현재 도면층' },
          ],
        },
      ], { ok: '확인', validate: (x) => (Number(x.page) >= 1 && Number(x.page) <= pages && Number(x.scale) > 0 ? null : '쪽 번호와 축척을 확인하십시오.') });
      if (!v) return;
      lastOpts = { scale: Number(v.scale), rotation: Number(v.rotation), geometry: !!v.geometry, fills: !!v.fills, text: !!v.text, lineweights: !!v.lineweights, join: !!v.join, infer: !!v.infer, hidden: !!v.hidden, layers: String(v.layers) };
      let page: PdfPageData;
      try {
        page = (await vec.extractPdfPage(data, Math.round(Number(v.page)))).page;
      } catch (e) {
        ctx.print(`PDF 쪽을 읽지 못했습니다: ${errText(e)}`, 'err');
        return;
      }
      // PDF 단위(1/72인치) → 도면 단위
      const unit = metric ? 25.4 / 72 : 1 / 72;
      const scale = unit * Number(v.scale);
      // 회전은 지금 UCS의 X축에서 잰다
      const rot = typedDirection(st, (Number(v.rotation) * Math.PI) / 180);
      const w = page.width * scale;
      const hh = page.height * scale;
      const c = Math.cos(rot);
      const s = Math.sin(rot);
      const r = await ctx.getPoint('삽입점 지정:', {
        rubber: (q) => {
          const P = (x: number, y: number) => [q.x + c * x - s * y, q.y + s * x + c * y];
          return [{ pts: [...P(0, 0), ...P(w, 0), ...P(w, hh), ...P(0, hh)], closed: true, dashed: true }];
        },
      });
      if (!('point' in r)) return;
      const props = currentProps(app);
      const res = vec.pdfToEntities(doc, page, {
        scale,
        unit,
        elevation: currentElevation(app),
        insert: r.point,
        rotation: rot,
        geometry: !!v.geometry,
        fills: !!v.fills,
        text: !!v.text,
        lineweights: !!v.lineweights,
        join: !!v.join,
        infer: !!v.infer,
        hidden: !!v.hidden,
        pdfLayers: v.layers === 'pdf',
        ocgLayers: v.layers === 'ocg',
        currentLayer: props.layer,
      });
      const left = res.skipped;
      const missed = () => {
        if (left.images) ctx.print(`이미지 ${left.images}개는 가져오지 않았습니다(벡터와 문자만 가져옵니다).`);
        if (left.patterns) ctx.print(`무늬·음영으로 칠한 것 ${left.patterns}개는 가져오지 않았습니다.`);
        if (left.unreadable) ctx.print(`글자 코드를 알 수 없는 문자 ${left.unreadable}개는 가져오지 않았습니다(PDF에 유니코드 정보가 없음).`);
        if (left.invisible) ctx.print(`보이지 않는 문자 ${left.invisible}개는 가져오지 않았습니다.`);
        if (left.off) ctx.print(`꺼진 PDF 도면층의 객체 ${left.off}개는 가져오지 않았습니다.`);
        if (left.white) ctx.print(`흰색으로 칠한 것 ${left.white}개는 가져오지 않았습니다.`);
      };
      if (!res.entities.length) {
        ctx.print('가져올 벡터 형상이나 문자가 없습니다(스캔한 그림 PDF일 수 있습니다).', 'err');
        missed();
        return;
      }
      const ops: EditOp[] = [];
      const handle = () => st.session.newHandle();
      for (const L of vec.pdfLayerRecords(doc, res.layers, handle)) ops.push({ kind: 'layer', key: tableKey(L.name), before: null, after: L });
      for (const L of vec.pdfLinetypeRecords(doc, res.linetypes, handle)) ops.push({ kind: 'linetype', key: tableKey(L.name), before: null, after: L });
      for (const s of vec.pdfStyleRecords(doc, res.styles, handle)) ops.push({ kind: 'textStyle', key: tableKey(s.name), before: null, after: s });
      const block = doc.blocks.get(st.space)!;
      for (const e of res.entities) {
        e.handle = st.session.newHandle();
        e.owner = block.recordHandle;
        if (/^\*PAPER_SPACE/i.test(st.space)) e.paperSpace = true;
        ops.push({ kind: 'add', block: st.space, entity: e });
      }
      st.session.commit({ label: 'PDFIMPORT', ops, group: ctx.group });
      app.lastCreated = res.entities.map((e) => e.handle);
      const n = new Map<string, number>();
      for (const e of res.entities) n.set(e.type, (n.get(e.type) ?? 0) + 1);
      const count = (...t: string[]) => t.reduce((a, k) => a + (n.get(k) ?? 0), 0);
      ctx.print(`PDF ${Math.round(Number(v.page))}쪽에서 객체 ${res.entities.length}개를 가져왔습니다(선 ${count('LINE')}, 폴리선 ${count('LWPOLYLINE')}, 원·호 ${count('CIRCLE', 'ARC', 'ELLIPSE')}, 스플라인 ${count('SPLINE')}, 해치 ${count('HATCH')}, 문자 ${count('TEXT')}).`);
      missed();
    },
  });
}
