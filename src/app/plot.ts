/**
 * 출력: PLOT(명명된 페이지 설정·용지·축척·간격띄우기·플롯 스타일·매수를 골라 PDF·SVG·브라우저 인쇄로), PREVIEW, PUBLISH(고른 배치를 한 PDF로).
 * PLOT의 "배치에 적용"은 지금 설정을 배치(모형 탭이면 모형)의 페이지 설정으로 도면에 저장한다(명령 취소 한 단계).
 */
import { type CadDocument, type Layout, MODEL_SPACE, tableKey } from '../core/model';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { type Page, PT_PER_MM, baseName, download, exportPageSvg, pdfDocument } from './export';
import { finePage } from './finepage';
import { type PlotSettings, drawPages, layoutShift, styleSheetPlotStyle, turnPage } from './plotpages';
import { dialog, h } from './ui/dom';
import { namedPageSetups } from '../edit/script/pagesetup';
import { type PageForm, layoutPlotOps, pageFields, pageFormOf, pageSettingsOf, plotViewNames, plotViewRect } from './pagesetup-ui';
import { checkIn, fail, group, numIn, numOf, resultDialog, row, selectIn } from './mgr-ui';
import { inScript } from './script';
import { ctbByName, pickCtbFiles } from './ctblib';
import { paperSizeText } from './papers';
import { plotStampOn, setPlotStampOn, stampPages } from './filecmds-stamp';
import { ft } from './filetext';
import { uiFill, uiText } from './i18n-text';

/** 용지(mm, 세로 방향 폭 × 높이) — ISO A·B, JIS B, ANSI, ARCH와 사용자 크기(src/app/papers.ts) */
export { PAPERS } from './papers';
/** 출력 설정과 쪽 만들기(화면 없이 — plotpages.ts: 편집기와 DWG PDF 변환 쪽이 함께 쓴다) */
export { type PlotSettings, layoutView, scaleMmPerUnit, styleSheetPlotStyle } from './plotpages';

/** 도면 단위 1이 몇 mm인지(INSUNITS) */
export function unitMm(insunits: number): number {
  const t: Record<number, number> = { 1: 25.4, 2: 304.8, 3: 1609344, 4: 1, 5: 10, 6: 1000, 7: 1e6, 8: 0.0000254, 9: 0.0254, 10: 914.4, 11: 1e-7, 12: 1e-6, 13: 1e-3, 14: 100, 15: 10000, 16: 100000 };
  return t[insunits] ?? 1;
}

/** 문서별 마지막 출력 설정(PLOT·-PLOT이 함께 쓴다) */
export const lastSettings = new WeakMap<DocState, PlotSettings>();
/** 그 설정으로 플롯한 탭과 그때의 페이지 설정 */
const plottedWith = new WeakMap<PlotSettings, string>();

function setupKey(st: DocState): string {
  return `${st.displaySpace}|${JSON.stringify(st.layoutFor(st.displaySpace)?.plot ?? null)}`;
}

export function keepSettings(st: DocState, s: PlotSettings): void {
  lastSettings.set(st, s);
  plottedWith.set(s, setupKey(st));
}

/**
 * 이 탭에서 이어 쓸 앞 플롯의 설정. 그 뒤 페이지 설정을 바꿨거나 다른 탭에서 플롯한 것이면 없다 — 페이지 설정의 값이 이긴다(758차 — 전에는 1:1로 플롯한 뒤
 * 배치에 1:2를 적용해도 미리보기와 플롯 상자가 1:1이었고, 앞 배치의 용지 · 축척이 다음 배치의 상자에 남았다)
 */
export function previousSettings(st: DocState): PlotSettings | undefined {
  const s = lastSettings.get(st);
  const key = s && plottedWith.get(s);
  return key === undefined || key === setupKey(st) ? s : undefined;
}

/** 출력 파일을 만드는 걸음: 쪽 하나를 그렸다 · 그린 쪽 하나를 파일에 적었다(적은 수, 모든 수) */
export interface PlotProgress {
  drew(): Promise<void>;
  wrote(done: number, total: number): Promise<void>;
}

/** 설정이 그릴 쪽 수(진행 막대의 몫) */
export function plotSheetCount(st: DocState, s: PlotSettings): number {
  return s.what === 'layouts' ? (s.layouts?.length ?? st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).length) : 1;
}

const STOPPED = Symbol('stopped');

/**
 * 출력 파일을 만드는 동안의 진행 덮개(716차 — 전에는 배치 장면을 워커가 그리는 동안만 「배치 그리는 중…」이 뜨고, 쪽과 PDF를 만드는 동안은 화면이 말없이 멈췄다).
 * 쪽 수를 아는 일이라 걸음을 세어 채운다: 그리기가 앞 반, 파일에 적기가 뒤 반. 쪽 그림은 메인에서 쉬지 않고 만들어지므로 걸음마다 화면이 그릴 틈을 준다.
 * 이 일이 끝날 때까지 배치 그리기(ensureScene)는 덮개를 바꾸지 않는다. 명령을 그만두면(Esc) 덮개를 곧 걷고 다음 걸음에서 멈춰 null을 돌려준다
 */
export async function withPlotProgress<T>(app: App, ctx: CommandContext, sheets: number, run: (p: PlotProgress) => Promise<T>): Promise<T | null> {
  const signal = ctx.signal;
  let drawn = 0;
  const hide = (): void => app.ui.setBusy(null);
  const show = async (share: number): Promise<void> => {
    if (!signal?.aborted) app.ui.setBusy('출력 파일을 만드는 중…', share);
    await new Promise<void>((r) => setTimeout(r));
    if (signal?.aborted) throw STOPPED;
  };
  app.busyHold++;
  signal?.addEventListener('abort', hide, { once: true });
  try {
    await show(0);
    return await run({ drew: () => show(Math.min(1, ++drawn / Math.max(1, sheets)) / 2), wrote: (done, total) => show(0.5 + done / Math.max(1, total) / 2) });
  } catch (e) {
    if (e === STOPPED) return null;
    throw e;
  } finally {
    signal?.removeEventListener('abort', hide);
    app.busyHold--;
    if (!signal?.aborted) hide();
  }
}

/** 설정대로 페이지들을 만든다(배치 장면이 없으면 그려 온다). 플롯 스탬프를 켰으면 각 쪽에 적는다(화면에는 그리지 않는다) */
export async function plotPages(app: App, st: DocState, s: PlotSettings, unitsPerMm: number, progress?: PlotProgress): Promise<Page[]> {
  const pages = await drawPages(app, st, s, unitsPerMm, progress?.drew);
  // 배치의 간격띄우기: 용지 위에서 그림 전체를, 배치에 이미 든 만큼은 빼고 옮긴다(모형은 modelPlotPage가, 대화상자 설정으로 그린 배치는 layoutView가 맞춘다)
  if (s.what === 'layouts' || (s.what === 'layout' && !pages.some((p) => p.viewed))) {
    const { x, y } = layoutShift(st, st.displaySpace, s);
    if (x || y) for (const p of pages) shiftPage(p, x * unitsPerMm, -y * unitsPerMm);
  }
  // 여러 배치는 저마다의 페이지 설정대로 layoutSheet가 돌린다(759차 — 전에는 앞 플롯의 값으로 모든 배치를 돌리거나, 거꾸로 놓은 배치를 바로 냈다)
  if (s.upsideDown && s.what !== 'layouts') for (const p of pages) turnPage(p);
  if (pages.length && plotStampOn()) await stampPages(app, st, s, pages, unitsPerMm);
  const n = Math.max(1, Math.min(99, Math.round(s.copies ?? 1)));
  if (n > 1) {
    const one = [...pages];
    for (let i = 1; i < n; i++) pages.push(...one);
  }
  return pages;
}

/** 쪽의 그림을 출력 단위로 옮긴다 */
function shiftPage(p: Page, dx: number, dy: number): void {
  for (const L of p.layers) {
    L.m = [L.m[0], L.m[1], L.m[2], L.m[3], L.m[4] + dx, L.m[5] + dy];
    if (L.clipPx) L.clipPx = [L.clipPx[0] + dx, L.clipPx[1] + dy, L.clipPx[2] + dx, L.clipPx[3] + dy];
    const shift = (c: number[]) => c.map((v, i) => v + (i & 1 ? dy : dx));
    if (L.clipPoly) L.clipPoly = shift(L.clipPoly);
    if (L.clips) L.clips = L.clips.map(shift);
  }
}

/** 출력 페이지를 SVG 그림으로 미리 보인다(용지 그림자, 여러 쪽은 아래로) */
async function showPreview(app: App, ctx: CommandContext, st: DocState, s: PlotSettings): Promise<boolean> {
  const made = await withPlotProgress(app, ctx, plotSheetCount(st, s), async (progress) => {
    const pages = await plotPages(app, st, s, 1, progress);
    const svgs: Blob[] = [];
    for (const pg of pages) {
      svgs.push(exportPageSvg(await finePage(app.engine, pg, 1), 'mm'));
      await progress.wrote(svgs.length, pages.length);
    }
    return { pages, svgs };
  });
  // 쪽을 그리는 사이 그만두었으면 상자를 띄우지 않는다(469차 — PREVIEW·PLOT 장치 「미리보기」 둘 다 이 길; 「미리 볼 내용이 없습니다」도 내지 않게 참)
  if (!made || ctx.signal?.aborted) return true;
  const { pages, svgs } = made;
  if (!pages.length) return false;
  const urls: string[] = [];
  const wrap = h('div', { style: 'width:100%;max-height:min(70vh,calc(100vh - 170px));overflow:auto;background:#5b616b;padding:16px;box-sizing:border-box;display:flex;flex-direction:column;gap:16px;align-items:center' });
  const free = () => {
    for (const u of urls) URL.revokeObjectURL(u);
    return true;
  };
  try {
    for (const svg of svgs) {
      const url = URL.createObjectURL(svg);
      urls.push(url);
      // 그림을 읽으면(또는 못 읽으면) 주소는 더 쓰지 않는다 — Esc·닫기(X)·막 누르기로 닫아도 거둔다(370차 — 전에는 단추 둘만 거둠)
      const drop = () => URL.revokeObjectURL(url);
      // 쪽 하나가 한눈에 들어오게(758차 — 전에는 상자 520보다 넓은 960으로 그려 데스크톱에서 오른쪽과 아래가 잘려 보였다)
      const img = h('img', { src: url, alt: '플롯 미리보기', style: 'background:#fff;box-shadow:0 2px 10px rgba(0,0,0,.5);flex:none;max-width:100%;max-height:calc(min(70vh,100vh - 170px) - 32px)', onload: drop, onerror: drop });
      wrap.append(img);
    }
  } catch (e) {
    // 쪽 그림을 만들다 던지면(메모리) 앞 쪽 주소를 거두고 명령 오류로
    free();
    throw e;
  }
  const back = dialog(`플롯 미리보기 (${pages.length}쪽)`, wrap, [
    {
      label: '플롯…',
      run: () => {
        free();
        void app.run('PLOT');
        return true;
      },
    },
    { label: '닫기', primary: true, run: free },
  ]);
  const box = back.querySelector<HTMLElement>('.dialog');
  if (box) box.style.width = 'min(960px, 100%)';
  return true;
}

async function askWindow(ctx: CommandContext): Promise<[number, number, number, number] | null> {
  const a = await ctx.getPoint('첫 번째 구석 지정:');
  if (!('point' in a)) return null;
  const p = a.point;
  const b = await ctx.getPoint('반대 구석 지정:', { base: p, rubber: (q) => [{ pts: [p.x, p.y, q.x, p.y, q.x, q.y, p.x, q.y], closed: true, dashed: true }] });
  if (!('point' in b)) return null;
  const q = b.point;
  return [Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y)];
}

export function registerPlotCommands(app: App): void {
  app.register({
    name: 'PLOT',
    aliases: ['PRINT', 'EXPORTPDF'],
    title: '플롯(PDF로 출력)',
    async run(ctx) {
      // FIELDEVAL 플롯 비트: 출력하기 전에 필드를 다시 계산한다(fieldcmds는 app.ts와 순환하므로 동적으로)
      (await import('./fieldcmds')).updateFieldsOn(app, 'plot');
      await runPlot(app, ctx);
    },
  });

  app.register({
    name: 'PREVIEW',
    aliases: ['PRE'],
    title: '플롯 미리보기',
    async run(ctx) {
      const st = app.active!;
      const prev = previousSettings(st);
      const s: PlotSettings = prev
        ? { ...prev, what: st.onLayout ? (prev.what === 'layouts' ? 'layouts' : 'layout') : prev.what === 'layout' || prev.what === 'layouts' ? 'display' : prev.what }
        : setupSettings(st);
      if (!(await showPreview(app, ctx, st, s))) ctx.print('미리 볼 내용이 없습니다.', 'err');
    },
  });

  app.register({
    name: 'PUBLISH',
    title: '여러 도면의 배치를 PDF 하나로 게시',
    async run(ctx) {
      (await import('./fieldcmds')).updateFieldsOn(app, 'plot');
      const st = app.active!;
      // 시트 목록: 열린 도면마다 배치(지금 도면은 고른 채로), 원하면 모형(범위·맞춤) — AutoCAD PUBLISH의 시트 추가와 같다
      const sheets = publishSheets(app);
      // 도면이 하나뿐이고 배치가 없으면 PLOT으로(여러 도면이면 모형끼리도 묶는다)
      if (app.docs.length < 2 && !sheets.some((x) => !x.model)) {
        ctx.print('배치가 없습니다. 모형은 PLOT으로 출력하십시오.', 'err');
        return;
      }
      // 처음 고른 시트: 지금 도면의 배치(배치가 없으면 그 모형)
      const mineHasLayout = sheets.some((x) => x.st === st && !x.model);
      const preset = (x: (typeof sheets)[number]) => x.st === st && x.model !== mineHasLayout;
      let chosen = sheets.filter(preset);
      if (!inScript(app)) {
        // 도면 파일·배치 이름은 도면 글(109차 — 화면 번역층이 옮기지 않게 ft로 감싼다. '모형'은 앱 글)
        const checks = sheets.map((x) => checkIn(preset(x), `${ft(baseName(x.st.saveName))} - ${x.model ? '모형' : ft(x.name)}`));
        const many = new Set(sheets.map((x) => x.st)).size > 1;
        const groups = [...new Set(sheets.map((x) => x.st))].map((d) =>
          group(
            many ? ft(baseName(d.saveName)) : '게시할 시트',
            ...sheets.flatMap((x, i) => (x.st === d ? [row(x.model ? '모형(범위, 용지에 맞춤)' : ft(x.name), checks[i]!)] : [])),
          ),
        );
        const note = many ? '고른 시트를 열린 도면 차례, 배치 탭 순서대로 PDF 한 파일에 담습니다. 각 배치의 페이지 설정(용지)을 씁니다.' : '고른 배치를 탭 순서대로 PDF 한 파일에 담습니다. 각 배치의 페이지 설정(용지)을 씁니다.';
        const body = h('div', { class: 'mgr-dlg' }, ...groups, h('div', { class: 'mgr-note' }, note));
        const r = await resultDialog('게시', body, { ok: '게시(P)', width: 460, submit: () => (checks.some((c) => c.checked) ? sheets.filter((_, i) => checks[i]!.checked) : fail('게시할 시트를 하나 이상 고르십시오.')) });
        if (!r) return;
        chosen = r;
      }
      const docs = [...new Set(chosen.map((x) => x.st))];
      const late = await import('./drawnlate');
      if (inScript(app)) await late.tellLate(app, ctx, docs);
      else if (!(await late.askLate(app, ctx, docs))) return;
      if (ctx.signal?.aborted) return;
      const made = await withPlotProgress(app, ctx, chosen.length, async (progress) => {
        const pages: Page[] = [];
        for (const d of docs) {
          const base: PlotSettings = { ...(lastSettings.get(d) ?? { what: 'layouts', paper: d.units.measurement ? 'A3' : 'TABLOID', landscape: true, scale: 'fit', plotStyle: 'mono', lineweights: true, format: 'pdf', margin: 5 }), copies: 1, centered: true };
          const mine = chosen.filter((x) => x.st === d);
          if (mine.some((x) => x.model)) pages.push(...(await plotPages(app, d, { ...base, what: 'extents', scale: 'fit' }, PT_PER_MM, progress)));
          const lays = mine.filter((x) => !x.model).map((x) => x.key);
          if (lays.length) pages.push(...(await plotPages(app, d, { ...base, what: 'layouts', layouts: lays }, PT_PER_MM, progress)));
        }
        return { count: pages.length, blob: pages.length ? await pdfDocument(pages, docs.length > 1 ? baseName(st.saveName) : docs[0]!.saveName, progress.wrote, app.engine) : null };
      });
      // 쪽·PDF를 만드는 사이 Esc·다른 명령·탭 바꿈으로 그만두었으면 내려받지 않는다(469차 — 457차 PLOT과 같은 꼴)
      if (!made || ctx.signal?.aborted) return;
      const { count, blob } = made;
      if (!blob) {
        ctx.print('배치가 없습니다. 모형은 PLOT으로 출력하십시오.', 'err');
        return;
      }
      // 내려받기 이름의 앱 낱말은 화면 언어로(739차 — 사전 틀 「{0}-게시.pdf」·「{0}-배치.pdf」, 도면 이름은 그대로)
      const name = docs.length > 1 ? uiFill('{0}-게시.pdf', baseName(st.saveName)) : uiFill('{0}-배치.pdf', baseName(docs[0]!.saveName));
      download(blob, name);
      ctx.print(docs.length > 1 ? `도면 ${docs.length}개의 시트 ${count}쪽을 PDF 하나로 저장했습니다.` : `배치 ${count}쪽을 PDF 하나로 저장했습니다.`);
    },
  });
}

/** PUBLISH 시트 후보: 열린 도면마다 모형 하나와 배치들(탭 순서) */
export function publishSheets(app: App): { st: DocState; key: string; name: string; label: string; model: boolean }[] {
  const out: { st: DocState; key: string; name: string; label: string; model: boolean }[] = [];
  for (const d of app.docs) {
    const doc = baseName(d.saveName);
    out.push({ st: d, key: MODEL_SPACE, name: '모형', label: `${doc} - 모형`, model: true });
    for (const l of d.layouts.filter((x) => tableKey(x.blockName) !== MODEL_SPACE).sort((a, b) => a.tabOrder - b.tabOrder)) out.push({ st: d, key: tableKey(l.blockName), name: l.name, label: `${doc} - ${l.name}`, model: false });
  }
  return out;
}

// ---------------------------------------------------------------------------
// PLOT 대화상자
// ---------------------------------------------------------------------------

type Device = 'pdf' | 'svg' | 'print' | 'preview';

/**
 * 도면마다 마지막에 고른 프린터/플로터(390차 — WCAG 3.3.7 중복 입력: 출력 설정에는 PDF·SVG만 남아 브라우저 인쇄·미리보기를 골라 플롯해도
 * 다음 PLOT이 PDF로 돌아갔다 — AutoCAD처럼 앞 플롯의 장치를 다시 채운다). 여는 동안만(도면에 쓰지 않는다)
 */
const lastDevice = new WeakMap<DocState, Device>();

const DEVICES: { value: Device; label: string }[] = [
  { value: 'pdf', label: 'DWG To PDF.pc3 (PDF 파일로 내려받기)' },
  { value: 'print', label: '브라우저 인쇄(이 컴퓨터의 프린터)' },
  { value: 'svg', label: 'SVG(첫 쪽, mm)' },
  { value: 'preview', label: '미리보기만(내려받지 않음)' },
];

/**
 * 플롯 대화상자 칸 → 출력 설정. viewRect: 플롯 영역이 뷰일 때 그 저장된 뷰의 범위(plotViewRect) — 그 범위를 창으로 그린다(230차, -PLOT 모형 뷰(V)와 같은 꼴).
 * 찾지 못하면(null) 전처럼 모형 화면표시·배치 전체
 */
export function plotSettingsOfForm(f: PageForm, model: boolean, allLayouts: boolean, device: Device, copies: number, metric: boolean, viewRect: [number, number, number, number] | null = null): PlotSettings {
  const ctb = ctbByName(f.styleSheet);
  const vr = f.area === 'view' ? viewRect : null;
  const what: PlotSettings['what'] = !model ? (allLayouts ? 'layouts' : 'layout') : f.area === 'extents' ? 'extents' : f.area === 'window' || f.area === 'limits' || vr ? 'window' : 'display';
  return {
    what,
    paper: f.paper === 'KEEP' ? (metric ? 'A3' : 'TABLOID') : f.paper,
    landscape: f.landscape,
    scale: f.scale,
    plotStyle: ctb ? 'color' : (styleSheetPlotStyle(f.styleSheet) ?? 'color'),
    ctb: ctb?.name,
    lineweights: f.lineweights,
    format: device === 'svg' ? 'svg' : 'pdf',
    margin: 5,
    window: vr ?? f.window,
    ...(vr && f.view ? { view: f.view } : {}),
    paperUnits: f.paperUnits,
    transparency: f.plotTransparency,
    paperspaceLast: f.paperspaceLast,
    scaleLineweights: f.scaleLineweights,
    area: model ? undefined : vr ? 'window' : f.area === 'limits' || f.area === 'view' ? 'layout' : f.area,
    keepPaper: !model && f.paper === 'KEEP' ? true : undefined,
    centered: f.centered,
    offset: { x: f.offsetX, y: f.offsetY },
    upsideDown: f.upsideDown,
    copies,
  };
}

/**
 * PLOT 대화상자의 처음 칸(이전 플롯 → 배치(모형)의 페이지 설정 → 기본값)과 "배치 용지" 항목 이름.
 * 모형은 목록의 용지로 플롯한다. 배치는 목록에 없는 배치 용지(ARCH D·사용자 크기 등)를 그대로 쓸 수 있다.
 */
export function initialPlotForm(layout: Layout | undefined, model: boolean, prev: PlotSettings | undefined, defaults: PageForm): { form: PageForm; keepLabel?: string } {
  const fromLayout = layout && (!model || layout.plot.pageSetupName || layout.plot.paperWidth > 0) ? pageFormOf(layout.plot, model) : { ...defaults };
  const keepLabel = !model && layout && fromLayout.paper === 'KEEP' ? `배치 용지(${keepPaperName(layout.plot)})` : undefined;
  if (fromLayout.paper === 'KEEP' && !keepLabel) fromLayout.paper = defaults.paper;
  let form: PageForm = prev ? formOfSettings(prev, fromLayout) : fromLayout;
  if (form.paper === 'KEEP' && !keepLabel) form = { ...form, paper: fromLayout.paper === 'KEEP' ? defaults.paper : fromLayout.paper };
  if (model && form.area === 'layout') form.area = 'display';
  if (!model && form.area === 'limits') form.area = 'layout';
  return { form, keepLabel };
}

/** 출력 설정 → 플롯 대화상자 칸(이전 플롯) */
function formOfSettings(s: PlotSettings, base: PageForm): PageForm {
  return {
    ...base,
    paper: s.keepPaper ? 'KEEP' : s.paper,
    landscape: s.landscape,
    scale: s.scale,
    styleSheet: s.ctb ?? (s.plotStyle === 'mono' ? 'monochrome.ctb' : s.plotStyle === 'gray' ? 'Grayscale.ctb' : base.styleSheet),
    area: s.view ? 'view' : s.what === 'extents' ? 'extents' : s.what === 'window' ? 'window' : s.what === 'display' ? 'display' : (s.area ?? base.area),
    window: s.window ?? base.window,
    view: s.view ?? base.view,
    lineweights: s.lineweights,
    paperUnits: s.paperUnits ?? base.paperUnits,
    plotTransparency: !!s.transparency,
    paperspaceLast: s.paperspaceLast ?? base.paperspaceLast,
    scaleLineweights: s.scaleLineweights ?? base.scaleLineweights,
    centered: s.centered ?? true,
    offsetX: s.offset?.x ?? 0,
    offsetY: s.offset?.y ?? 0,
    upsideDown: !!s.upsideDown,
  };
}

/** 아직 걷지 않은 앞 PLOT 인쇄 영역을 걷는다(388차 — afterprint를 주지 않는 브라우저의 60초 대체 길 사이 다시 인쇄하면 영역·스타일이 둘 붙어 두 PLOT 쪽이 함께 찍혔다) */
let clearPrint: (() => void) | null = null;

/** 브라우저 인쇄: 쪽을 SVG 그림으로 인쇄 전용 영역에 놓고 window.print(). 그림을 읽는 사이 그만두었으면(signal) 인쇄 창을 열지 않고 false */
async function printPages(pages: Page[], paperMm: { w: number; h: number }, signal?: AbortSignal): Promise<boolean> {
  const urls: string[] = [];
  try {
    for (const pg of pages) urls.push(URL.createObjectURL(exportPageSvg(pg, 'mm')));
  } catch (e) {
    // 쪽 그림을 만들다 던지면(메모리) 앞 쪽 주소를 거두고 명령 오류로(370차)
    for (const u of urls) URL.revokeObjectURL(u);
    throw e;
  }
  clearPrint?.();
  const box = h('div', { id: 'mgr-print' }, ...urls.map((u) => h('img', { src: u, alt: '' })));
  // 몸통(html·body)은 화면에서 높이 100%·넘침 숨김이라 그대로면 둘째 쪽부터 잘린다 — 인쇄 동안만 푼다(388차)
  const style = h('style', {}, `#mgr-print{display:none}
@media print{html,body{height:auto!important;overflow:visible!important}body>*:not(#mgr-print){display:none!important}#mgr-print{display:block}#mgr-print img{display:block;width:${paperMm.w}mm;height:${paperMm.h}mm;page-break-after:always;break-after:page}@page{size:${paperMm.w}mm ${paperMm.h}mm;margin:0}}`);
  let timer = 0;
  const done = () => {
    window.removeEventListener('afterprint', done);
    clearTimeout(timer);
    if (clearPrint === done) clearPrint = null;
    box.remove();
    style.remove();
    for (const u of urls) URL.revokeObjectURL(u);
  };
  clearPrint = done;
  document.head.append(style);
  document.body.append(box);
  // 못 읽은 쪽(error)도 기다림을 끝낸다 — 그 쪽은 빈 채 인쇄 창으로(370차 — 전에는 load만 기다려 PLOT이 끝나지 않았다)
  await Promise.all(
    [...box.querySelectorAll('img')].map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise((r) => {
            img.addEventListener('load', r, { once: true });
            img.addEventListener('error', r, { once: true });
          }),
    ),
  );
  // 쪽 그림을 읽는 사이 Esc·탭 바꿈으로 그만두었으면 인쇄 창을 열지 않고 영역을 걷는다(471차 — 「*취소*」 뒤에도 인쇄 창이 떴다)
  if (signal?.aborted) {
    done();
    return false;
  }
  window.addEventListener('afterprint', done, { once: true });
  window.print();
  // afterprint를 주지 않는 브라우저(걷으면 done이 이 시계·듣개도 지운다 — 388차). 인쇄 창이 print() 안에서 닫혀 이미 걷혔으면 걸지 않는다
  if (box.isConnected) timer = window.setTimeout(done, 60_000);
  return true;
}

/** 이전 플롯도 페이지 설정도 없을 때의 플롯 상자 값 */
function defaultForm(model: boolean, metric: boolean): PageForm {
  return {
    paper: metric ? 'A3' : 'TABLOID',
    landscape: true,
    upsideDown: false,
    styleSheet: 'monochrome.ctb',
    area: model ? 'display' : 'layout',
    scale: 'fit',
    offsetX: 0,
    offsetY: 0,
    centered: true,
    lineweights: true,
    scaleLineweights: false,
    paperUnits: metric ? 'mm' : 'in',
    plotTransparency: false,
    paperspaceLast: false,
  };
}

/** 모형의 한계(LIMMIN · LIMMAX)를 플롯할 창으로 */
function withLimits(doc: CadDocument, form: PageForm): PageForm {
  const lo = doc.header.get('$LIMMIN') as { x: number; y: number } | undefined;
  const hi = doc.header.get('$LIMMAX') as { x: number; y: number } | undefined;
  return { ...form, window: lo && hi ? [lo.x, lo.y, hi.x, hi.y] : form.window };
}

/** 지금 탭의 페이지 설정대로의 출력 설정: 처음 연 플롯 상자에서 바로 확인한 것과 같다 */
export function setupSettings(st: DocState): PlotSettings {
  const model = !st.onLayout;
  const metric = !!st.units.measurement;
  let { form } = initialPlotForm(st.layoutFor(st.displaySpace) ?? undefined, model, undefined, defaultForm(model, metric));
  if (model && form.area === 'limits') form = withLimits(st.doc, form);
  if (model && form.area === 'window' && !form.window) form = { ...form, area: 'display' };
  return plotSettingsOfForm(form, model, false, 'pdf', 1, metric, form.area === 'view' ? plotViewRect(st.doc, form.view, model) : null);
}

async function runPlot(app: App, ctx: CommandContext): Promise<void> {
  const st = app.active!;
  if (st.blockEdit) {
    ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
    return;
  }
  const model = !st.onLayout;
  const layout = st.layoutFor(st.displaySpace);
  const metric = !!st.units.measurement;
  const layoutCount = st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).length;
  const prev = previousSettings(st);
  // 처음 값: 이전 플롯 → 배치(모형)의 페이지 설정
  const init = initialPlotForm(layout ?? undefined, model, prev, defaultForm(model, metric));
  const keepLabel = init.keepLabel;
  let form = init.form;
  let device: Device = lastDevice.get(st) ?? (prev?.format === 'svg' ? 'svg' : 'pdf');
  let copies = prev?.copies ?? 1;
  let allLayouts = prev?.what === 'layouts';
  let setupName = '';
  for (;;) {
    const r = await plotDialog(app, ctx, { form, model, device, copies, allLayouts, setupName, layoutCount, hasPrev: !!prev, keepLabel });
    if (!r) return;
    ({ form, device, copies, allLayouts, setupName } = r);
    if (r.action === 'window') {
      const w = await askWindow(ctx);
      if (w) form = { ...form, window: w, area: 'window' };
      continue;
    }
    if (r.action === 'apply') {
      if (!layout) ctx.print('모형 탭의 페이지 설정이 이 도면에 없어 저장하지 못했습니다.', 'err');
      else {
        const np = pageSettingsOf(layout.plot, form, model);
        np.pageSetupName = setupName;
        st.session.commit({ label: 'PLOT', ops: layoutPlotOps(layout, np), group: ctx.group });
        ctx.print(`지금 설정을 ${model ? '모형' : `배치 "${ft(layout.name)}"`}의 페이지 설정으로 저장했습니다.`);
      }
      continue;
    }
    break;
  }
  lastDevice.set(st, device);
  if (form.area === 'window' && model && !form.window) {
    const w = await askWindow(ctx);
    if (!w) return;
    form = { ...form, window: w };
  }
  if (form.area === 'limits' && model) form = withLimits(st.doc, form);
  const s = plotSettingsOfForm(form, model, allLayouts, device, copies, metric, form.area === 'view' ? plotViewRect(st.doc, form.view, model) : null);
  keepSettings(st, s);
  // 도면을 고친 뒤 맞추지 않은 표와 치수가 있으면 묻는다(804차)
  const late = await import('./drawnlate');
  if (device === 'preview' || inScript(app)) await late.tellLate(app, ctx);
  else if (!(await late.askLate(app, ctx, [st]))) return;
  if (ctx.signal?.aborted) return;
  if (device === 'preview') {
    await showPreview(app, ctx, st, s);
    return;
  }
  ctx.print('출력 파일을 만드는 중…');
  const name = baseName(st.saveName);
  const sheets = plotSheetCount(st, s);
  if (device === 'svg') {
    const svg = await withPlotProgress(app, ctx, sheets, async (progress) => {
      const pages = await plotPages(app, st, s, 1, progress);
      return pages.length ? exportPageSvg(await finePage(app.engine, pages[0]!, 1), 'mm') : null;
    });
    // 쪽을 만드는 사이 Esc·다른 명령·탭 바꿈으로 그만두었으면 내려받지 않는다(457차 — 「*취소*」 뒤에도 파일·완료 글이 나왔다)
    if (!svg || ctx.signal?.aborted) return;
    download(svg, `${name}.svg`);
    ctx.print('SVG로 저장했습니다(단위 mm).');
    return;
  }
  if (device === 'print') {
    const pages = await withPlotProgress(app, ctx, sheets, async (progress) => {
      const fine: Page[] = [];
      for (const p of await plotPages(app, st, s, 1, progress)) fine.push(await finePage(app.engine, p, 1));
      return fine;
    });
    if (!pages || ctx.signal?.aborted) return;
    if (!pages.length) {
      ctx.print('출력할 내용이 없습니다.', 'err');
      return;
    }
    const first = pages[0]!;
    if (!(await printPages(pages, { w: first.width, h: first.height }, ctx.signal))) return;
    ctx.print(`브라우저 인쇄 창에 ${pages.length}쪽을 보냈습니다.`);
    return;
  }
  const made = await withPlotProgress(app, ctx, sheets, async (progress) => {
    const pages = await plotPages(app, st, s, PT_PER_MM, progress);
    return { count: pages.length, blob: pages.length ? await pdfDocument(pages, st.saveName, progress.wrote, app.engine) : null };
  });
  if (!made || ctx.signal?.aborted) return;
  if (!made.blob) {
    ctx.print('출력할 내용이 없습니다.', 'err');
    return;
  }
  // 모든 배치의 꼬리는 화면 언어로(739차 — 사전 「-배치」), 배치 하나는 그 배치 이름(도면 글) 그대로
  const suffix = s.what === 'layouts' ? uiText('-배치') : s.what === 'layout' ? `-${layout?.name ?? 'layout'}` : '';
  download(made.blob, `${name}${suffix}.pdf`);
  ctx.print(`PDF ${made.count}쪽을 저장했습니다.`);
}

interface PlotDialogState {
  form: PageForm;
  model: boolean;
  device: Device;
  copies: number;
  allLayouts: boolean;
  setupName: string;
  layoutCount: number;
  hasPrev: boolean;
  /** 목록에 없는 배치 용지를 그대로 쓰는 항목의 이름(배치에서만) */
  keepLabel?: string;
}

/** 목록에 없는 배치 용지의 이름: 매체 이름과 크기(mm — 페이지 설정 관리자 세부 글과 같은 글, 558차) */
export function keepPaperName(p: { paperName: string; paperWidth: number; paperHeight: number }): string {
  const size = paperSizeText(p.paperWidth, p.paperHeight);
  const name = p.paperName.replace(/_/g, ' ').trim();
  return name ? `${name}, ${size}` : size;
}

function plotDialog(app: App, ctx: CommandContext, v: PlotDialogState): Promise<(PlotDialogState & { action: 'plot' | 'window' | 'apply' }) | null> {
  const st = app.active!;
  const named = namedPageSetups(st.doc).items.filter((x) => x.model === v.model);
  const setup = selectIn([{ value: '', label: '<없음>' }, ...named.map((x) => ({ value: x.name, label: x.name }))], v.setupName, '페이지 설정 이름');
  const fields = pageFields(v.form, v.model, Number(st.doc.header.get('$INSUNITS') ?? 0), v.keepLabel, plotViewNames(st.doc, v.model));
  setup.addEventListener('change', () => {
    const it = named.find((x) => x.name === setup.value);
    if (it) fields.set(pageFormOf(it.plot, v.model));
  });
  const device = selectIn(DEVICES, v.device, '프린터/플로터 이름');
  const copies = numIn(v.copies, '매수');
  const all = checkIn(v.allLayouts, '모든 배치 플롯');
  const stamp = checkIn(plotStampOn(), '플롯 스탬프 켜기');
  let action: 'plot' | 'window' | 'apply' = 'plot';
  let submitNow: (() => void) | null = null;
  fields.onWindow(() => {
    action = 'window';
    submitNow?.();
  });
  const loadCtb = async () => {
    const loaded = await pickCtbFiles();
    if (!loaded.length) {
      ctx.print('플롯 스타일 표 파일을 읽지 못했습니다.', 'err');
      return;
    }
    ctx.print(`플롯 스타일 표 ${loaded.map((t) => ft(t.name)).join(', ')}을(를) 불러왔습니다.`);
    fields.set({ ...fields.read(), styleSheet: loaded[0]!.name });
  };
  const body = h(
    'div',
    { class: 'mgr-dlg' },
    group('페이지 설정', row('이름(A)', setup)),
    // 프린터 이름(「DWG To PDF.pc3 (PDF 파일로 내려받기)」)이 고르기 칸에서 잘려 이 줄은 이름 칸을 글만큼만, 프린터 쪽을 두 배로(743차)
    h('div', { class: 'mgr-cols plot-dev' }, group('프린터/플로터', row('이름(M)', device)), group('매수(B)', row('1~99', copies))),
    fields.el,
    !v.model && v.layoutCount > 1 ? row(`모든 배치 플롯(${v.layoutCount}쪽)`, all) : null,
    row('플롯 스탬프 켜기', stamp),
    h('div', { class: 'mgr-note' }, '파일은 이 컴퓨터에서 만들어 바로 내려받습니다. 플롯하지 않는 도면층과 Defpoints는 빠집니다. 여러 배치를 한 번에 플롯하면 배치마다 그 페이지 설정을 씁니다.'),
  );
  return resultDialog('플롯', body, {
    ok: '확인',
    width: 720,
    bind: (s) => (submitNow = s),
    extra: [
      { label: '플롯 스타일 불러오기…', run: () => void loadCtb() },
      // 배치에 적용은 페이지 설정을 도면에 저장한다 — 휴대폰 보기 모드(보기만)는 두지 않는다(250차). 플롯(출력)은 그대로
      ...(app.viewOnly
        ? []
        : [
            {
              label: '배치에 적용(U)',
              run: () => {
                action = 'apply';
                submitNow?.();
              },
            },
          ]),
    ],
    submit: () => {
      const n = numOf(copies);
      if (!Number.isInteger(n) || n < 1 || n > 99) return fail('매수: 1과(와) 99 사이의 정수가 필요합니다.');
      const f = fields.read();
      if (!f.centered && (!Number.isFinite(f.offsetX) || !Number.isFinite(f.offsetY))) return fail('플롯 간격띄우기: 숫자를 입력하십시오.');
      setPlotStampOn(stamp.checked);
      const a = action;
      action = 'plot';
      return { ...v, form: f, device: device.value as Device, copies: n, allLayouts: all.checked, setupName: setup.value, action: a };
    },
  });
}
