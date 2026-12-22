/**
 * 저장과 새 도면: QSAVE, SAVE, SAVEAS, NEW
 * 파일은 이 컴퓨터에서 만든다(서버 없음). 브라우저가 파일 시스템 접근을 허락하면 고른 파일에 바로 쓰고,
 * 아니면 내려받기로 저장한다.
 */
import { syncActiveVports } from './vports';
import { trackExport } from 'opencad-site-kit/analytics';
import { forgetRecovery } from './autosave';
import { createNewDocument } from '../core/newdoc';
import { julianLocal, julianUtc } from '../core/julian';
import type { CadDocument } from '../core/model';
import { pickFiles, readDrawingFile } from './drawingfiles';
import type { SaveFormat } from '../worker/protocol';
import type { App, CommandContext, Keyword } from './app';
import type { DocState } from './docstate';
import { baseName, download } from './export';
import { form, h } from './ui/dom';
import { prefGet, prefSet, resultDialog } from './mgr-ui';
import { type SaveLoss, saveLosses, saveLossLines, saveLossParts, unseenDropNote } from './saveloss';
import { commandLineMode, fileNameMode, inScript } from './script';
import { askLine, askOption } from './dashcmds-ask';
import { docTitle, errText, ft } from './filetext';
import { uiText } from './i18n-text';
import { failureLine } from './openerror';

interface SaveTarget {
  format: SaveFormat;
  version: string;
  binary: boolean;
  /** 파일 확장자가 형식과 다를 때(도면 템플릿 .dwt) */
  ext?: 'dwt';
  /** 파일 시스템 접근 API로 고른 파일(있으면 QSAVE가 그 파일에 바로 쓴다) */
  handle?: FileSystemFileHandleLike;
}

/** 브라우저 파일 시스템 접근 API 중 쓰는 부분 */
interface FileSystemFileHandleLike {
  name: string;
  createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void> }>;
}
type SavePicker = (opt: { suggestedName?: string; types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<FileSystemFileHandleLike>;

export const SAVE_TYPES: { value: string; label: string; format: SaveFormat; version: string }[] = [
  { value: 'dwg-AC1032', label: 'AutoCAD 2018/LT2018 도면 (*.dwg)', format: 'dwg', version: 'AC1032' },
  { value: 'dwg-AC1027', label: 'AutoCAD 2013/LT2013 도면 (*.dwg)', format: 'dwg', version: 'AC1027' },
  { value: 'dwg-AC1024', label: 'AutoCAD 2010/LT2010 도면 (*.dwg)', format: 'dwg', version: 'AC1024' },
  { value: 'dwg-AC1018', label: 'AutoCAD 2004/LT2004 도면 (*.dwg)', format: 'dwg', version: 'AC1018' },
  { value: 'dwg-AC1015', label: 'AutoCAD 2000/LT2000 도면 (*.dwg)', format: 'dwg', version: 'AC1015' },
  { value: 'dxf-AC1032', label: 'AutoCAD 2018 DXF (*.dxf)', format: 'dxf', version: 'AC1032' },
  { value: 'dxf-AC1027', label: 'AutoCAD 2013/LT2013 DXF (*.dxf)', format: 'dxf', version: 'AC1027' },
  { value: 'dxf-AC1024', label: 'AutoCAD 2010/LT2010 DXF (*.dxf)', format: 'dxf', version: 'AC1024' },
  { value: 'dxf-AC1021', label: 'AutoCAD 2007/LT2007 DXF (*.dxf)', format: 'dxf', version: 'AC1021' },
  { value: 'dxf-AC1018', label: 'AutoCAD 2004/LT2004 DXF (*.dxf)', format: 'dxf', version: 'AC1018' },
  { value: 'dxf-AC1015', label: 'AutoCAD 2000/LT2000 DXF (*.dxf)', format: 'dxf', version: 'AC1015' },
  { value: 'dxf-AC1009', label: 'AutoCAD R12/LT2 DXF (*.dxf)', format: 'dxf', version: 'AC1009' },
];

/** 다른 이름으로 저장의 도면 템플릿(DWG 2018 내용, 확장자 .dwt). 다른 명령의 형식 목록에는 넣지 않는다 */
const TEMPLATE_TYPE = { value: 'dwt-AC1032', label: 'AutoCAD 도면 템플릿 (*.dwt)', format: 'dwg' as SaveFormat, version: 'AC1032' };

const targets = new WeakMap<DocState, SaveTarget>();
/** 도면마다 돌고 있는 QSAVE(405차 — 저장하는 동안 또 누르면 함께 기다린다) */
const quickSaving = new WeakMap<DocState, Promise<void>>();

/** 저장한 뒤 알림(REVERT가 마지막으로 저장한 내용을 기억한다) */
export const savedListeners = new Set<(st: DocState, data: Blob, name: string) => void>();

/** 열린 파일과 같은 형식으로 저장할 수 있으면 그 설정 */
export function sameFormat(st: DocState): SaveTarget | null {
  const d = st.doc;
  if (d.format === 'dwg') {
    // R2007은 쓸 수 없어 R2004로, R12·R13·R14는 R2000으로
    const v = d.version === 'AC1021' ? 'AC1018' : d.version === 'AC1009' || d.version === 'AC1012' || d.version === 'AC1014' ? 'AC1015' : d.version;
    const t = SAVE_TYPES.find((x) => x.format === 'dwg' && x.version === v);
    return { format: 'dwg', version: t ? t.version : 'AC1032', binary: false };
  }
  if (d.format !== 'dxf') return null;
  const t = SAVE_TYPES.find((x) => x.format === 'dxf' && x.version === d.version);
  return { format: 'dxf', version: t ? t.version : 'AC1032', binary: !!d.binary };
}

function fileName(st: DocState, t: SaveTarget): string {
  return `${baseName(st.saveName)}.${t.ext ?? t.format}`;
}

/**
 * 「저장」(QSAVE)이 쓸 형식·버전: 이 도면을 이미 저장한 형식, 아니면 열린 파일과 같은 형식, 그것도 없으면 다른 이름으로 저장 상자의 기본
 * (OPTIONS의 저장 형식, 없으면 DWG 2018). 파일 시스템 손잡이·템플릿 확장자(.dwt)는 넘기지 않는다(내용은 그 형식 그대로)
 */
function saveDefault(st: DocState): SaveTarget {
  const t = targets.get(st) ?? sameFormat(st);
  if (t) return { format: t.format, version: t.version, binary: t.binary };
  const opt = SAVE_TYPES.find((x) => x.value === prefGet('opencad.options.saveType'));
  return { format: opt?.format ?? 'dwg', version: opt?.version ?? 'AC1032', binary: false };
}

/** 지금 도면을 「저장」 형식으로 쓸 때의 파일 이름(저장 이름 규칙 — 새 도면은 Drawing1.dwg 꼴). 공유용 HTML 이름의 바탕(sharehtml.ts) */
export function saveDefaultName(st: DocState): string {
  return fileName(st, saveDefault(st));
}

/**
 * 지금 도면을 「저장」과 같은 형식·버전으로 쓴 바이트(공유용 HTML이 품는다 — sharehtml.ts). 편집 중인 것까지 넣고(flush), 다시 열 때 같은 화면이 되게
 * *Active 뷰를 맞추는 것은 저장과 같다. 저장과 달리 도면의 저장 상태·이름·다음 저장 형식·자동 저장본은 바꾸지 않고, 빠지는 것을 묻지 않는다(「저장」과 같은 형식이라 보통 없다)
 */
export async function saveDefaultBytes(app: App, st: DocState): Promise<Uint8Array> {
  await app.edits.flush(st);
  syncActiveVports(app, st);
  const t = saveDefault(st);
  return (await app.engine.save(st.docId, t.format, t.version, t.binary, st.savedTab)).data;
}

/** 실제로 쓰기 */
async function write(app: App, ctx: CommandContext, st: DocState, t: SaveTarget, name: string): Promise<boolean> {
  await app.edits.flush(st);
  // 다시 열 때 같은 화면·타일 뷰포트로 열리게 *Active 뷰를 지금 화면으로
  syncActiveVports(app, st);
  ctx.print(`${ft(name)} 저장하는 중…`);
  app.ui.setBusy('저장하는 중…', -1);
  let res;
  try {
    res = await app.engine.save(st.docId, t.format, t.version, t.binary, st.savedTab);
  } catch (e) {
    // 엔진이 쓰다 메모리가 모자라면 영어 원문 대신 이미 있는 안내 글 한 줄(381차)
    ctx.print(failureLine(e, (m) => `저장하지 못했습니다: ${m}`), 'err');
    return false;
  } finally {
    app.ui.setBusy(null);
  }
  // 빠지거나 바뀌는 것이 있으면 파일을 내기 전에 묻는다(원본 파일은 바꾸지 않는다)
  const losses = saveLosses(res.warnings);
  if (losses.length && !(await confirmSaveLosses(app, ctx, st, t, losses))) {
    ctx.print('저장을 취소했습니다.');
    return false;
  }
  const blob = new Blob([res.data as BlobPart], { type: t.format === 'dxf' ? 'application/dxf' : 'application/acad' });
  if (t.handle) {
    try {
      const w = await t.handle.createWritable();
      await w.write(blob);
      await w.close();
      trackExport(t.format);
    } catch (e) {
      ctx.print(`파일에 쓰지 못해 내려받기로 저장합니다: ${errText(e)}`, 'err');
      t.handle = undefined;
      download(blob, name);
    }
  } else download(blob, name);
  st.saveName = name;
  st.session.markSaved();
  for (const f of savedListeners) f(st, blob, name);
  // 저장했으니 자동 저장본은 필요 없다
  forgetRecovery(st);
  targets.set(st, t);
  app.ui.refreshTabs();
  document.title = docTitle(st.saveName);
  const label = t.ext === 'dwt' ? TEMPLATE_TYPE.label : (SAVE_TYPES.find((x) => x.format === t.format && x.version === t.version)?.label ?? t.version);
  // 형식 이름(파일 형식 고르기 항목 — 네 사전에 열쇠)은 틀 {1} 자리라 화면 언어로 끼운다(340차)
  ctx.print(`${ft(name)}을(를) ${uiText(label)}${t.binary ? ' 이진' : ''} 형식으로 저장했습니다(${(res.data.byteLength / 1024).toFixed(0)} KB, ${Math.round(res.ms)}ms).`);
  // 「참고: {0}」 틀은 「글 (개수)」를 통째로 잡아 옮기지 않는다(317차) — 쓰기 경고 글을 먼저 화면 언어로(MATCHPROP 꼴, 한국어는 그대로).
  // 저장 전 확인에서 이미 보이고 확인받은 경고(손실 목록에 드는 것)는 다시 적지 않는다(717차 — 전에는 확인창·명령행 목록 뒤에
  // 같은 것을 종류 없이 「참고:」로 되풀이해, 명령행 모드와 스크립트에서는 같은 손실이 두 번 적혔다)
  for (const w of res.warnings) if (!saveLosses([w]).length) ctx.print(`참고: ${unseenDropNote(w, uiText) ?? `${uiText(w.message)}${w.count ? ` (${w.count})` : ''}`}`);
  return true;
}

/**
 * 저장 전 확인: 이 형식·버전으로 쓰면 빠지거나 바뀌는 것을 보이고 계속할지 묻는다.
 * 스크립트 안에서는 묻지 않고(입력 줄을 먹지 않게) 명령행에 적기만 한다. CMDDIA 0이면 명령행으로 묻는다.
 */
async function confirmSaveLosses(app: App, ctx: CommandContext, st: DocState, t: SaveTarget, losses: SaveLoss[]): Promise<boolean> {
  const label = SAVE_TYPES.find((x) => x.format === t.format && x.version === t.version)?.label ?? t.version;
  const orig = st.doc.format === 'dwg' ? SAVE_TYPES.find((x) => x.format === 'dwg' && x.version === st.doc.version) : st.doc.format === 'dxf' ? SAVE_TYPES.find((x) => x.format === 'dxf' && x.version === st.doc.version) : undefined;
  const hint = orig && (orig.format !== t.format || orig.version !== t.version) ? orig.label : null;
  const lines = saveLossLines(losses, uiText);
  if (inScript(app)) {
    for (const l of lines) ctx.print(`참고: ${l}`);
    return true;
  }
  if (commandLineMode(app)) {
    ctx.print(`${uiText(label)}(으)로 저장하면 다음이 빠지거나 바뀝니다:`);
    for (const l of lines) ctx.print(`  ${l}`);
    if (hint) ctx.print(`원래 형식(${uiText(hint)})으로 저장하면 남습니다.`);
    const r = await ctx.getPoint('그래도 저장하시겠습니까? [예(Y)/아니요(N)] <아니요>:', { keywords: [{ key: 'Y', label: '예' }, { key: 'N', label: '아니요' }] });
    return 'keyword' in r && r.keyword === 'Y';
  }
  const list = h(
    'ul',
    { class: 'save-loss' },
    ...losses.map((l) => h('li', {}, ...saveLossParts(l).map((x) => h('span', x.keep ? { translate: 'no' } : {}, x.text)))),
  );
  const body = h(
    'div',
    {},
    h('div', { class: 'mgr-note', 'data-i18n-ui-copy': '' }, `${label}(으)로 저장하면 다음이 빠지거나 바뀝니다. 열어 둔 도면과 원본 파일은 그대로입니다.`),
    list,
    hint ? h('div', { class: 'mgr-note', 'data-i18n-ui-copy': '' }, `원래 형식(${hint})으로 저장하면 남습니다.`) : null,
  );
  const ok = await resultDialog('저장 전 확인', body, { ok: '그래도 저장', width: 560, submit: () => true });
  return ok === true;
}

/** 명령행 SAVEAS의 형식 낱말 → 판(DWG·DXF — 쓰는 판만) */
const DWG_YEARS: Record<string, string> = { 2000: 'AC1015', 2004: 'AC1018', 2010: 'AC1024', 2013: 'AC1027', 2018: 'AC1032' };
const DXF_YEARS: Record<string, string> = { R12: 'AC1009', 2000: 'AC1015', 2004: 'AC1018', 2007: 'AC1021', 2010: 'AC1024', 2013: 'AC1027', 2018: 'AC1032' };
const yearOf = (years: Record<string, string>, version: string): string | undefined => Object.keys(years).find((k) => years[k] === version);
const wordsOf = (years: Record<string, string>): Keyword[] => Object.keys(years).map((k) => ({ key: k, label: k }));

/**
 * 명령행 SAVEAS(728차 — FILEDIA 0·스크립트): Autodesk 「SAVEAS Command Prompts」처럼 지금 파일 형식을 보이고 형식(DWG 판·DXF·템플릿),
 * DXF면 버전(이진은 B), 파일 이름을 차례로 묻는다. 전에는 스크립트·FILEDIA 0에도 대화상자를 띄워 스크립트가 멈추고 뒤 줄이 명령으로 읽혔다.
 * 쓰기·저장 전 확인은 대화상자와 같은 길(write). DXF의 소수 정밀도·객체 고르기·미리 보기는 이 쓰기에 없는 칸이라 묻지 않는다
 */
async function saveAsCommandLine(app: App, ctx: CommandContext, st: DocState, prev: SaveTarget | null): Promise<void> {
  const cur: SaveTarget = prev ?? { format: 'dwg', version: 'AC1032', binary: false };
  const label = cur.ext === 'dwt' ? TEMPLATE_TYPE.label : (SAVE_TYPES.find((x) => x.format === cur.format && x.version === cur.version)?.label ?? cur.version);
  ctx.print(`현재 파일 형식: ${uiText(label)}`);
  const def = cur.ext === 'dwt' ? 'T' : cur.format === 'dxf' ? 'DXF' : (yearOf(DWG_YEARS, cur.version) ?? '2018');
  const kind = await askOption(
    ctx,
    def === 'T' ? '파일 형식 입력 [2000/2004/2010/2013/2018/DXF/템플릿(T)] <템플릿>:' : `파일 형식 입력 [2000/2004/2010/2013/2018/DXF/템플릿(T)] <${def}>:`,
    [...wordsOf(DWG_YEARS), { key: 'DXF', label: 'DXF' }, { key: 'T', label: '템플릿' }],
    def,
  );
  let t: SaveTarget;
  if (kind === 'T') t = { format: 'dwg', version: TEMPLATE_TYPE.version, binary: false, ext: 'dwt' };
  else if (kind === 'DXF') {
    const vdef = (cur.format === 'dxf' && yearOf(DXF_YEARS, cur.version)) || '2018';
    let binary = false;
    let v: string | null;
    // B는 이진 DXF로 하고 버전을 다시 묻는다
    while ((v = await askOption(ctx, `DXF 버전 입력 [R12/2000/2004/2007/2010/2013/2018/이진(B)] <${vdef}>:`, [...wordsOf(DXF_YEARS), { key: 'B', label: '이진' }], vdef)) === 'B') binary = true;
    t = { format: 'dxf', version: DXF_YEARS[v ?? vdef]!, binary };
  } else t = { format: 'dwg', version: DWG_YEARS[kind ?? def]!, binary: false };
  const name = fileName(st, t);
  // 경로·따옴표는 떼고(브라우저는 내려받기로 쓴다) 확장자는 형식에 맞춘다(대화상자의 이름 칸과 같다)
  const typed = (await askLine(ctx, `도면을 다른 이름으로 저장 <${ft(name)}>:`, '')).trim().replace(/^"(.*)"$/, '$1').replace(/^.*[\\/]/, '');
  await write(app, ctx, st, t, typed ? `${typed.replace(/\.(dxf|dwg|dwt)$/i, '')}.${t.ext ?? t.format}` : name);
}

async function saveAs(app: App, ctx: CommandContext): Promise<void> {
  const st = app.active!;
  // OPTIONS › 열기 및 저장 › 다른 이름으로 저장 형식을 정했으면 그것이 기본(이 도면을 이미 저장한 형식이 먼저)
  const opt = SAVE_TYPES.find((x) => x.value === prefGet('opencad.options.saveType'));
  const prev = targets.get(st) ?? (opt ? { format: opt.format, version: opt.version, binary: false } : sameFormat(st));
  // 스크립트·FILEDIA 0은 명령행으로(728차)
  if (fileNameMode(app)) return saveAsCommandLine(app, ctx, st, prev);
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  const v = await form(
    '다른 이름으로 저장',
    [
      ...(picker ? [] : [{ key: 'name', label: '파일 이름', type: 'text' as const, value: baseName(st.saveName), wide: true }]),
      { key: 'type', label: '파일 유형', type: 'select', value: prev ? (prev.ext === 'dwt' ? TEMPLATE_TYPE.value : `${prev.format}-${prev.version}`) : 'dwg-AC1032', options: [...SAVE_TYPES, TEMPLATE_TYPE].map((x) => ({ value: x.value, label: x.label })) },
      { key: 'binary', label: '이진 DXF(DXF일 때)', type: 'check', value: prev?.binary ?? false },
    ],
    {
      ok: '저장',
      note: '파일은 서버로 보내지 않고 이 컴퓨터에서 만듭니다. DWG R2007(AC1021) 형식은 R2004로 저장합니다.',
      validate: (x) => (picker || String(x.name ?? '').trim() ? null : '파일 이름을 입력하십시오.'),
    },
  );
  if (!v) return;
  const type = [...SAVE_TYPES, TEMPLATE_TYPE].find((x) => x.value === v.type) ?? SAVE_TYPES[0]!;
  const t: SaveTarget = { format: type.format, version: type.version, binary: !!v.binary && type.format === 'dxf', ext: type === TEMPLATE_TYPE ? 'dwt' : undefined };
  let name = picker ? fileName(st, t) : `${String(v.name).trim().replace(/\.(dxf|dwg|dwt)$/i, '')}.${t.ext ?? t.format}`;
  if (picker) {
    try {
      const handle = await picker({ suggestedName: name, types: [{ description: type.label, accept: t.ext === 'dwt' ? { 'application/acad': ['.dwt'] } : type.format === 'dwg' ? { 'application/acad': ['.dwg'] } : { 'application/dxf': ['.dxf'] } }] });
      t.handle = handle;
      name = handle.name;
    } catch (e) {
      // 사용자가 저장 창을 닫았으면(AbortError) 조용히 취소. 창을 띄울 수 없으면(다른 사이트에 넣은 iframe — SecurityError, 사용자 활성화 없음 —
      // NotAllowedError) 취소가 아니라 까닭을 알리고 내려받기로 저장한다(370차 — 전에는 늘 「저장을 취소했습니다.」라 그 창에서는 저장할 길이 없었다)
      if ((e as { name?: unknown } | null)?.name === 'AbortError') {
        ctx.print('저장을 취소했습니다.');
        return;
      }
      ctx.print(`파일에 쓰지 못해 내려받기로 저장합니다: ${errText(e)}`, 'err');
    }
  }
  await write(app, ctx, st, t, name);
}

let drawingSerial = 1;

/** NEW가 고른 템플릿(저장소를 못 쓰거나 가득 차면 이 창만 — 공용 보관 값, 369차) */
function lastUnits(): 'metric' | 'imperial' {
  return prefGet('opencad.newUnits') === 'imperial' ? 'imperial' : 'metric';
}

/**
 * QSAVE가 쓸 형식·버전: 이 도면을 이미 저장한 형식, 아니면 열린 파일과 같은 형식(모르면 null — 다른 이름으로 저장 상자).
 * 자동 저장도 이것으로 쓴다(728차 — 전에는 열린 파일 형식만 보아, R12 DXF를 연 뒤 DWG 2018로 저장한 도면의 자동 저장본이 R12 DXF라 해치 등이 빠졌다)
 */
export function quickSaveTarget(st: DocState): SaveTarget | null {
  return targets.get(st) ?? sameFormat(st);
}

/** 문서 하나를 QSAVE처럼 저장한다(형식을 모르면 그 문서를 활성으로 하고 다른 이름으로 저장 상자). 저장했으면 true */
export async function quickSave(app: App, ctx: CommandContext, st: DocState): Promise<boolean> {
  const t = quickSaveTarget(st);
  if (!t) {
    if (app.active !== st) app.activate(st);
    await saveAs(app, ctx);
    return !st.session.dirty;
  }
  return write(app, ctx, st, t, t.handle?.name ?? fileName(st, t));
}

export function registerSaveCommands(app: App): void {
  app.register({
    name: 'QSAVE',
    title: '저장',
    async run(ctx) {
      const st = app.active!;
      // 이 도면을 저장하는 중이면(큰 도면에서 반응이 없어 다시 누름 — 405차) 새로 쓰지 않고 그 저장을 함께 기다린다: 전에는 새 QSAVE가 앞 명령을 끝냈어도
      // 앞 저장은 신호를 보지 않고 이어 가 엔진 저장·내려받기(파일 쓰기)가 둘이었다. 실패는 앞 저장이 알린다
      const busy = quickSaving.get(st);
      if (busy) return void (await busy.catch(() => undefined));
      const job = (async () => {
        // FIELDEVAL 저장 비트: 저장하기 전에 필드를 다시 계산한다(fieldcmds는 app.ts와 순환하므로 동적으로)
        (await import('./fieldcmds')).updateFieldsOn(app, 'save', { fileName: st.saveName });
        await quickSave(app, ctx, st);
      })();
      quickSaving.set(st, job);
      try {
        await job;
      } finally {
        if (quickSaving.get(st) === job) quickSaving.delete(st);
      }
    },
  });
  app.register({
    name: 'SAVEAS',
    aliases: ['SAVE', 'DXFOUT'],
    title: '다른 이름으로 저장',
    async run(ctx) {
      (await import('./fieldcmds')).updateFieldsOn(app, 'save', { fileName: app.active!.saveName });
      await saveAs(app, ctx);
    },
  });

  app.register({
    name: 'NEW',
    aliases: ['QNEW'],
    title: '새 도면',
    noDoc: true,
    async run(ctx, arg) {
      // 시작 화면 단추·스크립트는 서식을 인자로 넘겨 대화상자 없이 만든다(NEW metric · NEW imperial)
      const given = arg?.trim().toLowerCase();
      const v = given === 'metric' || given === 'imperial' ? { units: given } : await form(
        '새 도면',
        [
          {
            key: 'units',
            label: '템플릿',
            type: 'select',
            value: lastUnits(),
            options: [
              { value: 'metric', label: 'acadiso (미터법, 밀리미터)' },
              { value: 'imperial', label: 'acad (영국식, 인치)' },
              { value: 'file', label: '템플릿 파일 찾아보기… (*.dwt, *.dwg, *.dxf)' },
            ],
          },
        ],
        { ok: '만들기' },
      );
      if (!v) return;
      let name: string;
      do name = `Drawing${drawingSerial++}.dwg`;
      while (app.docs.some((d) => d.saveName === name));
      // 템플릿 파일: 그 도면의 내용·설정으로 이름 없는 새 도면을 만든다(저장하면 이름을 묻는다)
      if (v.units === 'file') {
        const [f] = await pickFiles('.dwt,.dwg,.dxf,.DWT,.DWG,.DXF', false);
        if (!f) return;
        let doc: CadDocument;
        try {
          doc = (await readDrawingFile(app, f)).doc;
        } catch (e) {
          ctx.print(`${ft(f.name)}을(를) 읽지 못했습니다: ${errText(e)}`, 'err');
          return;
        } finally {
          app.ui.setBusy(null);
        }
        const fresh = structuredClone(doc);
        fresh.format = 'new';
        // 만든 때: TDCREATE·TDUPDATE는 현지 벽시계, TDUCREATE·TDUUPDATE는 UTC(같은 순간 — 346차, 전에는 넷 모두 UTC)
        const at = new Date(Date.now());
        for (const k of ['$TDCREATE', '$TDUPDATE']) fresh.header.set(k, julianLocal(at));
        for (const k of ['$TDUCREATE', '$TDUUPDATE']) fresh.header.set(k, julianUtc(at));
        fresh.header.set('$TDINDWG', 0);
        const res = await app.engine.adopt(name, fresh);
        // 템플릿을 저장할 때의 탭으로(713차 — 파일 열기와 같은 길)
        await app.openSavedTab(app.addDocument(res, name, 0));
        ctx.print(`템플릿 ${ft(f.name)}(으)로 새 도면 ${ft(name)}을(를) 만들었습니다.`);
        return;
      }
      const units = v.units === 'imperial' ? 'imperial' : 'metric';
      prefSet('opencad.newUnits', units);
      const doc = createNewDocument(units);
      const res = await app.engine.adopt(name, doc);
      app.addDocument(res, name, 0);
      ctx.print(`새 도면 ${ft(name)}을(를) 만들었습니다(${units === 'metric' ? 'acadiso, mm' : 'acad, inch'}).`);
    },
  });
}
