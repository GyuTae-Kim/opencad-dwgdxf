/**
 * 모형에 든 도면 창(MODELSHEETS — 797차): 모형 공간 하나에 늘어놓은 도면들을 테두리마다 한 장으로 보고, PDF 한 벌로 내거나, 도면마다 새 파일로 나누거나, 도면마다 배치를 만든
 * 새 파일로 낸다. 찾기와 나누기는 워커가 하고(edit/batch/modelsheets.ts · sheetcut.ts) 쪽은 plotpages.ts가 그린다. 열린 도면은 바꾸지 않는다.
 * AutoCAD에서 찾지 못한 기능이라 모두 정한 것이다. 테두리로 본 까닭을 줄마다 적고, 모르는 것은 꺼 둔 채 묻는다
 */
import { COLOR_LABEL } from '../convert/pdf-rules';
import { DWG_TARGETS, DXF_TARGETS, targetOf } from '../convert/rules';
import type { ModelSheet, ModelSheets, SheetWhy } from '../edit/batch/modelsheets';
import { SHEET_PAPERS, byNumber, onPaper, paperText, sheetTitle, shrunk } from '../edit/batch/sheetpaper';
import { type ExtractResult, toCsv } from '../edit/extract';
import { zipBlobs } from '../edit/transmit/zip';
import { MODEL_SPACE } from '../core/model';
import type { CadDocument } from '../core/model';
import { type DisplayList, SEG_STRIDE } from '../render/displaylist';
import type { BatchTarget, LinkedRefs, SheetFile, SheetParts } from '../worker/protocol';
import type { App } from './app';
import { BATCH_STYLE, type Picker } from './batch-ui';
import { saveInto } from './batchrun';
import type { DocState } from './docstate';
import { EngineError } from './engine';
import { PT_PER_MM, PdfWriter, baseName, download } from './export';
import { errText } from './filetext';
import { uiFill, uiText } from './i18n-text';
import { nameOrder } from './nameorder';
import { MEMORY_TEXT, isMemoryFailure } from './openerror';
import { setupPageOptions, sheetPages } from './plotpages';
import { xrefOfDoc } from './refs';
import { saveLossParts } from './saveloss';
import { lossSummary } from '../convert/rules';
import { safeName } from './sendset';
import { dialog, guardKeys, h } from './ui/dom';

const STYLE = `
.ms-cols{display:flex;gap:12px;min-height:0}
.ms-side{flex:1.2;min-width:0;display:flex;flex-direction:column;gap:6px}
.ms-list{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.ms-scroll{position:relative;height:min(480px,52vh);overflow:auto;overscroll-behavior:contain;border:1px solid var(--border-soft);border-radius:4px;background:var(--bg-input)}
.ms-pic{position:relative}
.ms-pic canvas,.ms-pic svg{position:absolute;inset:0;width:100%;height:100%}
.ms-pic polygon{fill:var(--accent);fill-opacity:.07;stroke:var(--text-dim);stroke-width:1;stroke-dasharray:4 3;vector-effect:non-scaling-stroke;cursor:pointer}
.ms-pic polygon[data-on]{fill-opacity:.2;stroke:var(--accent);stroke-width:2.5;stroke-dasharray:none}
.ms-pic text{fill:var(--text);font-weight:700;text-anchor:middle;dominant-baseline:central;pointer-events:none;paint-order:stroke;stroke:var(--bg-input);stroke-width:3px}
.ms .ms-list .bt-list{max-height:min(440px,48vh)}
.ms-list li{padding:5px 8px;border-bottom:1px solid var(--border)}
.ms-list li label{display:flex;gap:7px;align-items:baseline;cursor:pointer;min-height:24px}
.ms-list li label b{font-weight:600;overflow-wrap:anywhere}
.ms-list li p{margin:1px 0 0 22px;color:var(--text-dim);font-size:11.5px;line-height:1.45;overflow-wrap:anywhere}
.ms-list li .bad{color:var(--danger)}
.ms-opts{display:flex;gap:8px 14px;flex-wrap:wrap;align-items:center}
.ms-opts label{display:flex;gap:6px;align-items:center}
.ms .ms-opts select{width:auto;max-width:240px}
.ms-notes p{margin:0 0 2px;line-height:1.45;color:var(--text-dim);overflow-wrap:anywhere}
@media (max-width:760px){.ms-cols{flex-direction:column}.ms-side,.ms-list{flex:none}.ms-scroll{height:38vh}.ms .ms-list .bt-list{max-height:none}}
@media (pointer:coarse){.ms-list li label{min-height:44px;align-items:center}}
`;
const SVG = 'http://www.w3.org/2000/svg';
const el = (tag: string, attrs: Record<string, string | number>, ...kids: (Node | string)[]): SVGElement => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
};

export const WHY: Readonly<Record<SheetWhy, string>> = { title: '표제란이 있음', paper: '규격 용지와 같은 크기', border: '재단선과 도곽의 겹 네모', twin: '크기가 같은 테두리가 또 있음' };

/** 이은 외부 참조들과, 참조 안의 참조까지. 워커가 풀어 놓고 본다 */
export function linkedRefs(doc: CadDocument): LinkedRefs {
  const docs: number[] = [];
  const links: LinkedRefs['links'] = [];
  const at = new Map<number, number>();
  const walk = (d: CadDocument, host: number): void => {
    for (const key of d.blocks.keys()) {
      const f = xrefOfDoc(d, key);
      if (!f) continue;
      let ref = at.get(f.docId);
      if (!ref) {
        at.set(f.docId, (ref = docs.push(f.docId)));
        walk(f.doc, ref);
      }
      links.push({ host, key, ref });
    }
  };
  walk(doc, 0);
  return { docs, links };
}

/** 모형의 곧은 선들을 그린다. 반 화소보다 짧은 것은 보이지 않아 긋지 않는다 */
function drawLines(g: CanvasRenderingContext2D, list: DisplayList, x0: number, y1: number, k: number): void {
  g.beginPath();
  for (const c of list.chunks)
    for (const [buf, n] of [[c.segs, c.segCount], [c.tsegs, c.tsegCount]] as const) {
      const f = new Float32Array(buf);
      for (let i = 0; i < n; i++) {
        const o = i * SEG_STRIDE;
        const [ax, ay, bx, by] = [(f[o]! + c.ox - x0) * k, (y1 - f[o + 1]! - c.oy) * k, (f[o + 2]! + c.ox - x0) * k, (y1 - f[o + 3]! - c.oy) * k];
        if (Math.abs(ax - bx) + Math.abs(ay - by) < 0.5) continue;
        g.moveTo(ax, ay);
        g.lineTo(bx, by);
      }
    }
  g.stroke();
}

/** 도면마다의 결과 표. 묶음에 함께 넣는다 */
export function sheetTable(rows: readonly { s: ModelSheet; title: string; file: string; part?: SheetParts['sheets'][number]; why: string }[], tr: (s: string) => string): ExtractResult {
  return {
    columns: ['파일', '도면 번호', '도면 이름', '용지', '객체 수', '테두리에 걸친 것', '다른 도면에도 든 것', '비고'].map(tr),
    rows: rows.map(({ s, file, part, why }) => [file, s.number, s.name, paperText(s), ...(part ? [part.n, part.over, part.shared] : ['', '', '']).map(String), why]),
  };
}

export async function openModelSheets(app: App): Promise<void> {
  const open = document.querySelector<HTMLElement>('.dialog:has(.ms)');
  if (open) return open.focus({ preventScroll: true });
  const st = app.active;
  if (!st) return;
  if (st.blockEdit) return app.cmd.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  for (const [id, css] of [['bt-style', BATCH_STYLE], ['ms-style', STYLE]] as const) if (!document.getElementById(id)) document.head.append(h('style', { id }, css));
  await app.edits.flush(st);
  await app.ensureScene(st, MODEL_SPACE);
  build(app, st);
}

/** 열린 창의 글을 새 화면 언어로. 듣개는 앱에 하나만 단다 */
let relang: (() => void) | null = null;

function build(app: App, st: DocState): void {
  let found: ModelSheets = { sheets: [], bare: [], unseen: [] };
  /** 번호의 차례로 늘어놓은 것 */
  let order: number[] = [];
  const on = new Set<number>();
  let parts: SheetParts | null = null;
  /** 나누지 못한 도면과 까닭 */
  const failed = new Map<number, string>();
  let paper = '';
  let busy: 'find' | 'work' | null = 'find';
  let halt = false;

  const button = (label: string, run: () => void, primary = false): HTMLButtonElement => h('button', { type: 'button', class: `btn ${primary ? 'primary' : ''}`, onclick: run }, label) as HTMLButtonElement;
  const status = h('div', { class: 'bt-status', role: 'status' }, '모형에서 도면의 테두리를 찾는 중…');
  const alert = h('div', { class: 'bt-alert', role: 'alert' });
  const notes = h('div', { class: 'ms-notes' });
  const list = h('ul', { class: 'bt-list', 'aria-label': '모형에 든 도면' });
  const bar = h('progress', { max: '1', value: '0', 'aria-label': '진행', hidden: true }) as HTMLProgressElement;
  const title = (i: number): string => sheetTitle(found.sheets[i]!, order.indexOf(i), uiFill);
  const picked = (): number[] => order.filter((i) => on.has(i));

  // --- 그림 -------------------------------------------------------------------
  const scene = st.scenes.get(MODEL_SPACE);
  const canvas = h('canvas', { 'aria-hidden': 'true' }) as HTMLCanvasElement;
  const svg = el('svg', { 'aria-hidden': 'true' }) as SVGSVGElement;
  const pic = h('div', { class: 'ms-pic' }, canvas);
  pic.append(svg);
  const scroll = h('div', { class: 'ms-scroll', tabindex: '0', role: 'group', 'aria-label': '모형 그림' }, pic);
  let zoom = 1;
  /** 그릴 자리: 찾은 도면들을 모두 담는 네모 */
  const area = (): { x0: number; y0: number; x1: number; y1: number } => {
    const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (const s of found.sheets) for (const p of s.corners) [b.x0, b.y0, b.x1, b.y1] = [Math.min(b.x0, p.x), Math.min(b.y0, p.y), Math.max(b.x1, p.x), Math.max(b.y1, p.y)];
    const own = scene?.bounds;
    if (!found.sheets.length && own) [b.x0, b.y0, b.x1, b.y1] = [own.minX, own.minY, own.maxX, own.maxY];
    const pad = 0.02 * Math.max(b.x1 - b.x0, b.y1 - b.y0);
    return { x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad };
  };
  const drawPicture = (): void => {
    const { x0, y0, x1, y1 } = area();
    const [w, h0] = [x1 - x0, y1 - y0];
    if (!(w > 0) || !(h0 > 0) || !scene) return;
    // 창에 들어가는 크기를 1로
    const fit = Math.min((scroll.clientWidth || 600) / w, (scroll.clientHeight || 400) / h0);
    const [pw, ph] = [w * fit * zoom, h0 * fit * zoom];
    pic.style.width = `${Math.round(pw)}px`;
    pic.style.height = `${Math.round(ph)}px`;
    // 그림판의 크기는 브라우저가 잡을 수 있는 만큼으로
    const dense = Math.min(window.devicePixelRatio || 1, 6000 / Math.max(pw, ph));
    [canvas.width, canvas.height] = [Math.max(1, Math.round(pw * dense)), Math.max(1, Math.round(ph * dense))];
    const g = canvas.getContext('2d');
    if (g) {
      g.strokeStyle = getComputedStyle(scroll).color;
      g.globalAlpha = 0.55;
      g.lineWidth = Math.max(0.6, dense * 0.7);
      drawLines(g, scene.source, x0, y1, (pw * dense) / w);
    }
    svg.setAttribute('viewBox', `0 0 ${pw} ${ph}`);
    const k = pw / w;
    svg.replaceChildren(
      ...order.flatMap((i, n) => {
        const s = found.sheets[i]!;
        const at = s.corners.map((p) => [(p.x - x0) * k, (y1 - p.y) * k] as const);
        const box = el('polygon', { points: at.map((p) => p.map((v) => Math.round(v * 10) / 10).join(',')).join(' '), 'data-i': i, ...(on.has(i) ? { 'data-on': '' } : {}) });
        box.addEventListener('click', () => toggle(i, !on.has(i)));
        const size = Math.max(11, Math.min(40, 0.22 * Math.min(s.w, s.h) * k));
        return [box, el('text', { x: Math.round((at[0]![0] + at[2]![0]) / 2), y: Math.round((at[0]![1] + at[2]![1]) / 2), 'font-size': Math.round(size) }, String(n + 1))];
      }),
    );
  };
  const zoomTo = (k: number): void => {
    const [x, y] = [(scroll.scrollLeft + scroll.clientWidth / 2) / (scroll.scrollWidth || 1), (scroll.scrollTop + scroll.clientHeight / 2) / (scroll.scrollHeight || 1)];
    zoom = Math.min(16, Math.max(1, zoom * k));
    drawPicture();
    [scroll.scrollLeft, scroll.scrollTop] = [x * scroll.scrollWidth - scroll.clientWidth / 2, y * scroll.scrollHeight - scroll.clientHeight / 2];
  };
  const zoomBy = (label: string, name: string, k: number): HTMLElement => h('button', { type: 'button', class: 'btn', 'aria-label': name, title: name, onclick: () => zoomTo(k) }, label);

  // --- 목록 -------------------------------------------------------------------
  const lines = new Map<number, { check: HTMLInputElement; more: HTMLElement }>();
  const paintLines = (): void => {
    const to = (s: ModelSheet): ModelSheet => onPaper(s, paper);
    const at = picked();
    for (const [i, { check, more }] of lines) {
      const s = found.sheets[i]!;
      check.checked = on.has(i);
      check.disabled = !!busy;
      const p = parts?.sheets[at.indexOf(i)];
      const bad = failed.get(i);
      more.replaceChildren(
        h('p', {}, h('span', { translate: 'no' }, paperText(s, to(s))), ...s.why.flatMap((w) => [' · ', h('span', {}, WHY[w])]), ...(s.sure ? [] : [' · ', h('span', { class: 'bad' }, '표나 상세의 네모일 수도 있음')])),
        ...(on.has(i) && p ? [h('p', { translate: 'no' }, [uiFill('객체 {0}개', String(p.n)), ...(p.over ? [uiFill('테두리에 걸친 것 {0}개', String(p.over))] : []), ...(p.shared ? [uiFill('다른 도면에도 든 것 {0}개', String(p.shared))] : [])].join(' · '))] : []),
        ...(bad ? [h('p', { class: 'bad', translate: 'no' }, bad)] : []),
      );
    }
    for (const p of svg.querySelectorAll<SVGElement>('polygon')) p.toggleAttribute('data-on', on.has(Number(p.dataset.i)));
  };
  const buildList = (): void => {
    lines.clear();
    list.replaceChildren(
      ...order.map((i, n) => {
        const check = h('input', { type: 'checkbox' }) as HTMLInputElement;
        check.addEventListener('change', () => toggle(i, check.checked));
        const more = h('div', {});
        lines.set(i, { check, more });
        return h('li', {}, h('label', {}, check, h('b', { translate: 'no' }, `${n + 1}. ${title(i)}`)), more);
      }),
      ...(order.length ? [] : [h('li', { class: 'bt-none' }, '모형에서 도면의 테두리를 찾지 못했습니다. 네 변이 모두 있는 네모와 표제란으로 찾습니다.')]),
    );
  };
  const paintNotes = (): void => {
    const names = found.bare.map((b) => [b.number, b.name].filter(Boolean).join(' ') || '?');
    const twice = [...new Set(found.sheets.flatMap((s, i) => (s.number && found.sheets.some((o, k) => k !== i && o.number === s.number) ? [s.number] : [])))];
    const small = picked().filter((i) => shrunk(found.sheets[i]!, onPaper(found.sheets[i]!, paper))).length;
    notes.replaceChildren(
      ...[
        ...(small ? [uiFill('용지에 맞추느라 {0}장은 테두리의 크기보다 작게 나옵니다. 줄에 적힌 축척을 보십시오.', String(small))] : []),
        ...(names.length ? [`${uiFill('표제란은 있으나 테두리를 찾지 못한 도면 {0}개', String(names.length))}: ${names.join(', ')}`] : []),
        ...(twice.length ? [`${uiText('번호가 같은 도면이 있음')}: ${twice.join(', ')}`] : []),
        ...(parts?.outside ? [uiFill('고른 테두리에 들지 않은 객체 {0}개는 나눈 파일에 넣지 않습니다.', String(parts.outside))] : []),
        ...(parts?.blind ? [uiFill('파일이 없는 외부 참조 {0}개는 어디에 그려지는지 몰라, 놓인 점이 테두리 밖이면 모든 파일에 넣습니다.', String(parts.blind))] : []),
      ].map((t) => h('p', { translate: 'no' }, t)),
    );
  };
  const toggle = (i: number, to: boolean): void => {
    if (busy) return;
    if (to) on.add(i);
    else on.delete(i);
    parts = null;
    paint();
    void count();
  };
  /** 고른 도면들에 드는 것을 센다. 세는 사이 바뀌면 버린다 */
  let turn = 0;
  const count = async (): Promise<void> => {
    const [mine, at] = [++turn, picked()];
    if (!at.length) return;
    try {
      const got = await app.engine.sheetParts(st.docId, at);
      if (mine !== turn) return;
      parts = got;
      paint();
    } catch (e) {
      if (mine === turn) failure(e);
    }
  };

  // --- 하기 -------------------------------------------------------------------
  const all = h('div', { class: 'bt-bar' }, button('모두 고르기', () => every(true)), button('모두 끄기', () => every(false)));
  const every = (v: boolean): void => {
    if (busy) return;
    on.clear();
    if (v) for (const i of order) on.add(i);
    parts = null;
    paint();
    void count();
  };
  const select = (label: string, options: [string, string, boolean?][], change: (v: string) => void): HTMLSelectElement => {
    const s = h('select', { 'aria-label': label }, ...options.map(([v, t, keep]) => h('option', { value: v, ...(keep ? { translate: 'no' } : {}) }, t))) as HTMLSelectElement;
    s.addEventListener('change', () => change(s.value));
    return s;
  };
  const papers = select('용지', [['', '테두리에서 찾은 대로'], ...SHEET_PAPERS.map((k): [string, string, boolean] => [k, k, true])], (v) => {
    paper = v;
    paint();
  });
  const colors = select('색', Object.entries(COLOR_LABEL) as [string, string][], () => {});
  const formats = select('파일 형식', [['same', '읽은 형식 그대로'], ...[...DWG_TARGETS, ...DXF_TARGETS].map((t): [string, string, boolean] => [t.value, t.label, true])], () => {});
  const target = (): BatchTarget => ((t) => (t ? { format: t.format, version: t.version } : 'same'))(targetOf(formats.value));
  const field = (label: string, control: HTMLElement): HTMLElement => h('label', {}, h('span', {}, label), control);

  const failure = (e: unknown): void => {
    status.textContent = '';
    if (e instanceof DOMException && e.name === 'AbortError') return;
    // 찾은 뒤에 도면을 고쳤다
    if (e instanceof EngineError && e.code === 'stale') return void find('도면이 바뀌어 다시 찾았습니다.');
    alert.textContent = isMemoryFailure(e) ? MEMORY_TEXT : `하지 못했습니다: ${errText(e)}`;
  };
  const work = async (doing: string, run: () => Promise<string>): Promise<void> => {
    if (busy) return;
    [busy, halt] = ['work', false];
    failed.clear();
    alert.textContent = '';
    status.textContent = doing;
    bar.value = 0;
    paint();
    try {
      const said = await run();
      status.replaceChildren(h('span', { translate: 'no' }, said));
      if (!root.isConnected) app.cmd.print(said, 'res');
    } catch (e) {
      busy = null;
      failure(e);
    } finally {
      busy = busy === 'work' ? null : busy;
      paint();
    }
  };
  const stem = (): string => safeName(baseName(st.name)) || 'drawing';

  const pdf = button('PDF로 저장', () =>
    void work('PDF를 만드는 중…', async () => {
      const [writer, at] = [new PdfWriter(app.engine), picked()];
      const opt = setupPageOptions(st.layoutFor(MODEL_SPACE)?.plot, colors.value === 'mono');
      for (const [n, i] of at.entries()) {
        if (halt) return uiText('PDF 만들기를 멈췄습니다.');
        const [page] = await sheetPages(app, st, [onPaper(found.sheets[i]!, paper)], PT_PER_MM, opt);
        if (page) await writer.add(page, undefined, title(i));
        bar.value = (n + 1) / at.length;
      }
      if (halt) return uiText('PDF 만들기를 멈췄습니다.');
      if (!writer.pages) return uiText('PDF로 만들 그림이 없습니다.');
      download(await writer.finish(stem()), `${stem()}.pdf`);
      return uiFill('PDF {0}쪽을 저장했습니다.', String(writer.pages));
    }), true);

  /** 도면마다 새 파일을 만든다. 멈추면 그때까지의 것 */
  const cutAll = async (): Promise<{ name: string; blob: Blob }[]> => {
    const at = picked();
    const own = parts ?? (await app.engine.sheetParts(st.docId, at));
    const made: { name: string; blob: Blob }[] = [];
    const taken = new Set<string>();
    const rows: Parameters<typeof sheetTable>[0][number][] = [];
    for (const [n, i] of at.entries()) {
      if (halt) break;
      const s = found.sheets[i]!;
      const { data, report } = await app.engine.sheetCut(st.docId, at, n, target());
      let file = '';
      if (data && report.wrote) {
        const ext = report.wrote.format;
        const base = safeName(title(i)) || String(n + 1);
        for (let k = 1; !file || taken.has(file.toLowerCase()); k++) file = `${base}${k > 1 ? `(${k})` : ''}.${ext}`;
        taken.add(file.toLowerCase());
        made.push({ name: file, blob: new Blob([data], { type: ext === 'dxf' ? 'application/dxf' : 'application/acad' }) });
      } else failed.set(i, uiText('다시 읽어 보니 처음 도면의 그 자리와 달라 내지 않았습니다.'));
      rows.push({ s, title: title(i), file, part: own.sheets[n]!, why: [failed.get(i) ?? '', ...lossText(report)].filter(Boolean).join(' / ') });
      bar.value = (n + 1) / at.length;
      paintLines();
    }
    if (made.length) made.push({ name: uiText('도면나누기.csv'), blob: new Blob([toCsv(sheetTable(rows, uiText))], { type: 'text/csv;charset=utf-8' }) });
    return made;
  };
  const cutSaid = (n: number): string => [...(halt ? [uiText('멈췄습니다. 그때까지 낸 파일만 저장했습니다.')] : []), uiFill('도면 {0}장을 새 파일로 나누고, 다시 읽어 처음 도면의 그 자리와 같은 것을 확인했습니다.', String(n)), ...(failed.size ? [uiFill('{0}장은 내지 못했습니다. 까닭은 목록에 있습니다.', String(failed.size))] : [])].join(' ');
  const zip = button('나눠서 ZIP으로', () =>
    void work('도면마다 새 파일을 만드는 중…', async () => {
      const files = await cutAll();
      if (!files.length) return halt ? uiText('멈췄습니다.') : cutSaid(0);
      const made = await zipBlobs(files);
      made.forEach((b, i) => download(b, made.length > 1 ? `${stem()}-${i + 1}.zip` : `${stem()}.zip`));
      return cutSaid(files.length - 1);
    }));
  const picker = (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker?.bind(window);
  const into = button('나눠서 폴더에…', () =>
    void work('도면마다 새 파일을 만드는 중…', async () => {
      // 폴더는 누른 그때 물어야 브라우저가 창을 띄운다
      const root = await picker!({ mode: 'readwrite' });
      const files = await cutAll();
      await saveInto(root, files);
      return cutSaid(Math.max(0, files.length - 1));
    }));
  const layouts = button('배치로 만들기', () =>
    void work('도면마다 배치를 만드는 중…', async () => {
      const at = picked();
      const { data, report } = await app.engine.sheetLayouts(st.docId, at, at.map(title), paper, target());
      if (!data || !report.wrote) return uiText('다시 읽어 보니 처음 도면과 달라 내지 않았습니다.');
      download(new Blob([data], { type: report.wrote.format === 'dxf' ? 'application/dxf' : 'application/acad' }), `${stem()}_${uiText('배치')}.${report.wrote.format}`);
      return [uiFill('배치 {0}개를 만든 새 파일을 저장했습니다. 열린 도면은 그대로입니다.', String(report.names!.length)), ...(report.dashes ? [uiText('이 도면의 다른 배치가 쓰는 설정(PSLTSCALE · MSLTSCALE)을 그대로 두어, 새 배치에서는 점선의 간격이 모형과 다르게 보일 수 있습니다.')] : []), ...lossText(report)].join(' ');
    }));
  const stop = button('멈추기', () => {
    halt = true;
    stop.disabled = true;
  });

  const paint = (): void => {
    const none = !!busy || !on.size;
    for (const b of [pdf, zip, into, layouts]) b.disabled = none;
    into.hidden = !picker;
    for (const c of [papers, colors, formats]) c.disabled = !!busy;
    for (const b of all.querySelectorAll('button')) b.disabled = !!busy || !order.length;
    stop.hidden = busy !== 'work';
    if (busy !== 'work') stop.disabled = false;
    bar.hidden = !busy;
    if (busy === 'find') bar.removeAttribute('value');
    paintLines();
    paintNotes();
    keepFocus();
  };
  /** 누른 단추가 꺼지거나 숨으면 초점이 창 밖으로 빠진다: 도는 동안은 「멈추기」로, 끝나면 누른 단추로 돌린다 */
  let pressed: HTMLButtonElement | null = null;
  const lost = (b: HTMLButtonElement): boolean => b.disabled || !!b.hidden;
  function keepFocus(): void {
    const now = document.activeElement;
    if (!pressed || !root.isConnected || (now && now !== document.body && !(now instanceof HTMLButtonElement && root.contains(now) && (lost(now) || now === stop)))) return;
    const to = busy === 'work' && !stop.disabled ? stop : [pressed, pdf].find((b) => !lost(b));
    if (to && to !== now) to.focus({ preventScroll: true });
  }

  const find = async (said = ''): Promise<void> => {
    busy = 'find';
    alert.textContent = '';
    status.textContent = '모형에서 도면의 테두리를 찾는 중…';
    paint();
    try {
      found = await app.engine.modelSheets(st.docId, linkedRefs(st.doc));
      order = byNumber(found.sheets, nameOrder);
      on.clear();
      found.sheets.forEach((s, i) => s.sure && on.add(i));
      parts = null;
      busy = null;
      buildList();
      drawPicture();
      const ask = found.sheets.length - on.size;
      status.replaceChildren(...[...(said ? [said] : []), `도면 ${on.size}장을 찾았습니다.`, ...(ask ? [`도면인지 모르는 네모 ${ask}개는 꺼 두었습니다. 그림을 보고 고르십시오.`] : [])].flatMap((t, i) => [...(i ? [' '] : []), h('span', {}, t)]));
      paint();
      await count();
    } catch (e) {
      busy = null;
      paint();
      failure(e);
    }
  };

  const root = h(
    'div',
    { class: 'bt ms' },
    h('div', { class: 'ms-cols' }, h('div', { class: 'ms-side' }, h('div', { class: 'bt-bar' }, zoomBy('−', '축소', 1 / 1.5), zoomBy('+', '확대', 1.5), h('span', { class: 'bt-hint' }, '그림의 테두리를 누르면 넣거나 뺍니다.')), scroll), h('div', { class: 'ms-list' }, all, list)),
    notes,
    h('div', { class: 'bt-foot' }, h('div', { class: 'ms-opts' }, field('용지', papers), field('색', colors), field('파일 형식', formats)), bar, status, alert, h('div', { class: 'bt-bar' }, pdf, zip, into, layouts, stop)),
  );
  guardKeys(root);
  root.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest('button');
    if (b && b !== stop) pressed = b;
  }, true);
  // 값을 끼운 글은 번역층이 닿지 않는다: 화면 언어를 바꾸면 다시 적는다
  if (!relang) document.getElementById('app')?.addEventListener('languagechange', () => relang?.());
  relang = () => {
    if (!root.isConnected) return;
    buildList();
    paint();
  };
  const back = dialog('모형에 든 도면', root, [{ label: '닫기' }]);
  (back.querySelector('.dialog') as HTMLElement | null)?.style.setProperty('width', 'min(1120px, 100%)');
  scroll.focus({ preventScroll: true });
  void find();
}

/** 쓰면서 바뀌거나 빠진 것을 글로 */
const lossText = (r: SheetFile): string[] => [...lossSummary(r.warnings).losses.map((l) => saveLossParts(l).map((x) => (x.keep ? x.text : uiText(x.text))).join('')), ...(r.skipped ? [uiFill('옮기지 못한 객체 {0}개', String(r.skipped))] : [])];
