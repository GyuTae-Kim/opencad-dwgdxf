/**
 * 여러 도면 점검 창(CHECKSET — 793차): 도면들을 넣으면 내보내기 전에 볼 것들을 한꺼번에 찾아 도면마다 · 갈래마다 보인다. 줄을 누르면 그 도면을 열어 그 자리로 간다.
 * 고칠 수 있는 것은 줄마다 앞뒤를 보이고, 고른 것만 고친다(799차): 여러 도면은 새 파일로, 열린 도면은 그 자리에서. 표제란의 칸은 「여러 도면 표제란 고치기」로 넘긴다.
 * 도면끼리 견주는 것(809차)을 고르는 칸은 checkcross-ui.ts.
 * 셈과 차례는 checkset.ts · checkfix.ts, PDF는 checksetpdf.ts · checkfixpdf.ts. 창을 닫아도 일은 이어지고, 목록과 결과는 이 탭에만 있다. 그대로 두기로 한 것은 이 브라우저에 남는다
 */
import { MODEL_SPACE, tableKey } from '../core/model';
import type { FixKind } from '../edit/check/looks';
import type { Spot } from '../edit/check/facts';
import { unionBox } from '../edit/compare/sets';
import { toCsv } from '../edit/extract';
import { writeXlsx } from '../edit/util/xlsx';
import { zipBlobs } from '../edit/transmit/zip';
import type { App } from './app';
import { BATCH_STYLE, type Picker } from './batch-ui';
import { type BatchFile, bundled, dropped, gather, outputPaths, saveInto, unread } from './batchrun';
import { FIXES, FIX_ORDER, fixSheet, fixables, fixedCounts, isBare, lineText, remedyOf, remedyText, targetFonts, targetLayers, HOLDS } from './checkfix';
import { CROSS_STYLE, crossBox } from './checkcross-ui';
import { CHECKS, CHECK_ORDER, type CheckFile, type CheckKind, CheckSet, type Finding, type Kept, TITLE_KINDS, findingSheet, findingText, kindCounts, notesOf, pathOf } from './checkset';
import type { DocState } from './docstate';
import { DRAWING_ACCEPT } from './drawingfiles';
import { EngineClient } from './engine';
import { download } from './export';
import { errText } from './filetext';
import { blockText } from '../edit/batch/job';
import { uiFill, uiText } from './i18n-text';
import { liveFile } from './livefile';
import { GUESSED } from './sheetlist';
import { MEMORY_TEXT, isMemoryFailure } from './openerror';
import { NOT_KEPT, prefJson, prefMerge, prefSet } from './prefstore';
import { refusalText } from './refusal';
import { dialog, formatBytes, guardKeys, h } from './ui/dom';

const STYLE = `${CROSS_STYLE}
.bt .ck-list{max-height:min(420px,46vh)}
.ck-tools{display:flex;flex-wrap:wrap;align-items:flex-end;gap:6px}
.bt .ck-tools .bt-cell{flex:0 1 180px}
.bt .ck-tools select{margin-top:2px;color:var(--text);font-size:12.5px}
.ck-what summary{min-height:28px;padding:4px 0;cursor:pointer;font-weight:600}
.bt .ck-checks{grid-template-columns:repeat(auto-fit,minmax(215px,1fr))}
.ck-std{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:6px}
.ck-name{flex:1;min-width:0;min-height:30px;padding:2px 4px;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;text-align:start;overflow-wrap:anywhere}
span.ck-name{display:flex;align-items:center}
button.ck-name{cursor:pointer}
button.ck-name:hover{background:var(--bg-hover)}
.bt-row[data-found] .bt-state{color:var(--text)}
.bt-detail .ck-go{display:flex;gap:8px;width:100%;min-height:28px;padding:3px 4px;border:0;border-radius:4px;background:transparent;color:inherit;font:inherit;text-align:start}
.bt-detail button.ck-go{cursor:pointer}
.bt-detail button.ck-go:hover{background:var(--bg-hover)}
.ck-go .no{flex:none;min-width:22px;text-align:end;color:var(--text-dim);font-variant-numeric:tabular-nums}
.ck-go .what{flex:1;min-width:0;overflow-wrap:anywhere}
.ck-go .at{display:block}
.ck-line{display:flex;align-items:flex-start;gap:4px}
.ck-line>.ck-go{flex:1;min-width:0}
.ck-tick{flex:none;display:flex;align-items:center;justify-content:center;width:26px;min-height:28px;cursor:pointer}
.ck-go .fix{display:block}
.ck-go .fix[data-hold]{color:var(--text-dim);font-size:11.5px}
.ck-keep{flex:none;align-self:center}
.ck-folded summary{min-height:28px;padding:4px 0;cursor:pointer;color:var(--text-dim)}
.ck-fixes{display:flex;flex-direction:column;gap:2px;margin:0;padding:0;list-style:none}
.ck-fixes li{padding:2px 0;border-top:1px solid var(--border)}
.ck-fixes li:first-child{border-top:0}
.ck-fixes .n{color:var(--text-dim);font-variant-numeric:tabular-nums}
.ck-line>.ck-go:first-child{padding-inline-start:34px}
.ck-picks{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:4px 12px;padding:2px 0 6px 26px;max-height:190px;overflow-y:auto}
.ck-picks .bt-cell span{display:block;overflow-wrap:anywhere}
.ck-places{display:flex;flex-wrap:wrap;gap:4px;flex-basis:100%;padding-inline-start:34px}
.ck-line:has(.ck-places){flex-wrap:wrap}
.ck-made{display:flex;flex-direction:column;gap:6px;padding:8px 10px;border:1px solid var(--border-soft);border-radius:4px}
.ck .bt-foot{background:var(--bg-panel);padding-bottom:12px;margin-bottom:-12px}
@media (min-height:640px){.ck .bt-foot{position:sticky;bottom:-12px;z-index:4}.body:has(>.ck){scroll-padding-bottom:110px}}
@media (max-width:760px){.bt .ck-list{max-height:none}.bt .ck-tools .bt-cell{flex:1 1 140px}}
@media (pointer:coarse){.ck-name,.bt-detail .ck-go,.ck-what summary,.ck-folded summary,.ck-tick{min-height:44px}.ck-tick{width:44px}.ck-line>.ck-go:first-child{padding-inline-start:52px}.ck-what summary,.ck-folded summary{padding-top:12px}.ck-picks{padding-left:0}}
`;

/** 자세히 보기에 한 번에 붙이는 줄의 수. 나머지는 「더 보기」로 이어 붙인다 */
const PAGE = 100;

/** 창을 닫아도 남는 것 */
interface Desk {
  set: CheckSet;
  by: 'file' | 'kind';
  show: CheckKind | '';
  /** 펴 둔 줄과 목록을 굴린 자리: 한 곳을 보고 와서 다음 것을 이어 본다 */
  wide: Set<string>;
  top: number;
  /** 줄마다 붙여 둔 찾은 것의 수 */
  shown: Map<string, number>;
  /** 줄에서 연 도면. 다시 누르면 그 탭으로 간다 */
  opened: WeakMap<BatchFile, DocState>;
  stopPdf: (() => void) | null;
  relang?: () => void;
}
const desks = new WeakMap<App, Desk>();
/** 끈 갈래와 표준 도면층(794차). 다음에 열어도 같은 것으로 점검한다 */
const KEPT = 'opencad.checkset';
/** 그대로 두기로 한 것(799차): 파일의 지문마다 */
const LEFT = 'opencad.checkset.left';
/** 저장해 둔 것 가운데 꼴이 맞는 것만 */
const leftIn = (raw: unknown): Kept => (raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.fromEntries(Object.entries(raw as Record<string, unknown>).flatMap(([id, m]) => (m && typeof m === 'object' && !Array.isArray(m) ? [[id, Object.fromEntries(Object.entries(m).filter((x): x is [string, string[]] => Array.isArray(x[1]) && x[1].every((n) => typeof n === 'string')))]] : []))) : {});

let second: EngineClient | null = null;
/** 워커 둘을 띄울 만한 기기: 메모리 8 GB에 코어 넷부터. 메모리를 알려 주지 않는 브라우저에서는 코어 여덟부터(휴대폰은 여섯까지다) */
const roomy = (): boolean => ((memory) => (memory === undefined ? 8 : memory >= 8 ? 4 : Infinity))((navigator as { deviceMemory?: number }).deviceMemory) <= (navigator.hardwareConcurrency ?? 1);

function deskOf(app: App): Desk {
  let d = desks.get(app);
  if (!d) {
    d = { set: new CheckSet(new EngineClient(new URL('fonts/noto-sans-kr/', document.baseURI).href), (n) => !!app.text.shx?.has(n), () => app.text.shx?.names() ?? [], () => (roomy() ? (second ??= new EngineClient(new URL('fonts/noto-sans-kr/', document.baseURI).href)) : null)), by: 'file', show: '', wide: new Set(), shown: new Map(), top: 0, opened: new WeakMap(), stopPdf: null };
    d.set.kept = leftIn(prefJson(LEFT));
    d.set.use(prefJson(KEPT));
    d.set.onKeep = (before, after) => void prefMerge(LEFT, before, after);
    desks.set(app, d);
    const desk = d;
    // 다른 수량 판이 같은 도면들을 다시 고르지 않고 더하게(811차). 고쳐 낸 것이 있으면 그것이다
    bundled.set(app, () => desk.set.files.flatMap((f) => (f.file.live ? [] : [f.file])));
    document.getElementById('app')?.addEventListener('languagechange', () => desk.relang?.());
  }
  return d;
}

const spans = (list: readonly string[], gap = ' · '): (HTMLElement | string)[] => list.flatMap((t, i) => (i ? [gap, h('span', {}, t)] : [h('span', {}, t)]));
const said = (f: Finding): string => findingText(f, uiText, uiFill);

/** 새 파일로 내지 않은 까닭들(화면 언어) */
export function whyOf(f: CheckFile): string[] {
  const r = f.refused;
  return r ? refusalText(r, f.facts?.source, f.warnings ?? []) : [];
}

/** 연 도면에서 그 자리로 가서 객체를 고른다. 도면층의 것은 그 도면층의 객체를 모두 고른다 */
export async function goTo(app: App, st: DocState, spot: Spot): Promise<void> {
  if (!st.doc.blocks.has(spot.space)) return;
  if (st.space !== spot.space) await app.setSpace(spot.space);
  if (app.active !== st || st.space !== spot.space) return;
  const all = st.doc.blocks.get(spot.space)!.entities;
  const layer = spot.layer === undefined ? null : tableKey(spot.layer);
  const want = new Set(spot.handles);
  app.setSelection(all.filter((e) => (layer === null || want.size ? want.has(e.handle) : tableKey(e.layer) === layer)).map((e) => e.handle));
  const b = unionBox(spot.boxes);
  if (!b) return;
  // 둘레가 함께 보이게 넉넉히 둔다
  const pad = Math.max(b.maxX - b.minX, b.maxY - b.minY) || 1;
  app.view.zoomRect(b.minX - pad, b.minY - pad, b.maxX + pad, b.maxY + pad, true, 0);
}

export function openCheckSet(app: App): void {
  // 이미 열려 있으면 겹쳐 열지 않는다
  const open = document.querySelector<HTMLElement>('.dialog:has(.ck)');
  if (open) return open.focus({ preventScroll: true });
  const d = deskOf(app);
  const { set } = d;
  // 닫은 도면은 더 볼 수 없다
  set.remove((f) => !!f.file.live && !app.docs.includes(d.opened.get(f.file)!));
  for (const [id, css] of [['bt-style', BATCH_STYLE], ['ck-style', STYLE]] as const) if (!document.getElementById(id)) document.head.append(h('style', { id }, css));

  const status = h('div', { class: 'bt-status', role: 'status' });
  const alert = h('div', { class: 'bt-alert', role: 'alert' });
  const button = (label: string, run: () => void, primary = false): HTMLButtonElement => h('button', { type: 'button', class: `btn ${primary ? 'primary' : ''}`, onclick: run }, label) as HTMLButtonElement;
  let saving = false;
  const busy = (): boolean => set.running || !!d.stopPdf || saving;
  const oops = (e: unknown): void => void (alert.textContent = isMemoryFailure(e) ? MEMORY_TEXT : `저장하지 못했습니다: ${errText(e)}`);
  /** 고르기를 바꾸어 다시 모은 뒤: 찾은 것의 수가 달라진다 */
  const again = (): void => {
    set.gather();
    if (!busy() && set.files.some((f) => f.facts)) status.textContent = `찾은 것 ${set.findings.length}개`;
  };
  const keep = (): void => {
    if (!prefSet(KEPT, JSON.stringify(set.setup()))) alert.textContent = NOT_KEPT;
  };

  // --- 도면 -------------------------------------------------------------------
  const take = async (picked: Promise<{ file: File; path: string }[]> | { file: File; path: string }[]): Promise<void> => {
    const { files, other, rest, bad } = await gather(await picked);
    if (busy()) return;
    set.add(files, rest);
    status.replaceChildren(...spans([`도면 ${files.length}개를 넣었습니다.`, ...(other ? [`다른 파일 ${other}개는 참조와 글꼴을 찾을 때 이름만 봅니다.`] : [])], ' '));
    alert.replaceChildren(...(bad.length ? [h('span', {}, 'ZIP을 읽지 못했습니다:'), ' ', h('span', { translate: 'no' }, bad.join(', '))] : []));
  };
  const chooser = (accept: string, folder: boolean, use: (list: { file: File; path: string }[]) => void): HTMLInputElement => {
    const input = h('input', { type: 'file', hidden: true, ...(accept ? { accept } : {}) }) as HTMLInputElement;
    if (folder) input.setAttribute('webkitdirectory', '');
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])].map((file) => ({ file, path: file.webkitRelativePath }));
      input.value = '';
      if (files.length) use(files);
    });
    return input;
  };
  // 그림과 글꼴도 함께 고를 수 있게 종류를 가리지 않는다
  const one = chooser('', false, (l) => void take(l));
  one.multiple = true;
  const folder = chooser('', true, (l) => void take(l));
  const addFiles = button('파일 추가…', () => one.click());
  const addFolder = button('폴더 추가…', () => folder.click());
  /** 지금 도면을 넣고 바로 점검한다 */
  const addOpen = button('열린 도면 넣기', () => {
    const st = app.active;
    if (!st) return;
    if (!set.files.some((f) => d.opened.get(f.file) === st && f.file.live)) {
      const file = liveFile(app, st);
      d.opened.set(file, st);
      set.add([file], []);
    }
    alert.textContent = '';
    void set.run();
  });
  const clear = button('목록 비우기', () => {
    wide.clear();
    d.shown.clear();
    set.clear();
    status.textContent = '목록을 비웠습니다.';
    addFiles.focus({ preventScroll: true });
  });

  // --- 점검할 것 ---------------------------------------------------------------
  const boxes = CHECK_ORDER.map((k) => {
    const input = h('input', { type: 'checkbox' }) as HTMLInputElement;
    input.checked = set.on.has(k);
    input.dataset.kind = k;
    input.addEventListener('change', () => {
      if (input.checked) set.on.add(k);
      else set.on.delete(k);
      keep();
      again();
    });
    return { input, el: h('label', { class: 'bt-check' }, input, h('span', {}, CHECKS[k])) };
  });
  const std = h('span', {});
  const pickStd = chooser(DRAWING_ACCEPT, false, ([f]) => {
    void (async () => {
      const file = f!.file;
      try {
        await set.setStandard({ name: file.name, folder: '', size: file.size, arrayBuffer: () => file.arrayBuffer() });
        alert.textContent = '';
        keep();
        again();
      } catch (e) {
        alert.replaceChildren(h('span', { translate: 'no' }, file.name), ' ', h('span', {}, unread(e, file.size).info.message));
      }
      paintAll();
    })();
  });
  const stdPick = button('표준 도면 고르기…', () => pickStd.click());
  const stdOff = button('표준 도면 빼기', () => {
    void set.setStandard(null);
    keep();
    again();
    stdPick.focus({ preventScroll: true });
  });
  const pickSetup = chooser('.json,application/json', false, ([f]) => {
    void (async () => {
      let raw: unknown;
      try {
        raw = JSON.parse(await f!.file.text());
      } catch {
        // 읽지 못하거나 JSON이 아닌 것은 아래에서 함께 말한다
      }
      const used = !busy() && set.use(raw);
      alert.textContent = used ? '' : '점검 설정 파일이 아닙니다.';
      if (!used) return;
      for (const { input } of boxes) input.checked = set.on.has(input.dataset.kind as CheckKind);
      keep();
      again();
      if (!set.files.some((x) => x.facts)) status.textContent = '점검 설정을 가져왔습니다.';
    })();
  });
  const setupIn = button('설정 가져오기…', () => pickSetup.click());
  const setupOut = button('설정 내보내기', () => download(new Blob([JSON.stringify(set.setup(), null, 2)], { type: 'application/json' }), uiText('점검설정.json')));
  const what = h('details', { class: 'ck-what' }, h('summary', {}, '점검할 것'), h('div', { class: 'bt-checks ck-checks' }, ...boxes.map((b) => b.el)), h('div', { class: 'ck-std' }, stdPick, stdOff, std, pickStd), h('div', { class: 'ck-std' }, setupOut, setupIn, pickSetup, h('span', {}, '끈 갈래와 표준 도면층은 이 브라우저에 남습니다.')));

  // --- 고르기 -------------------------------------------------------------------
  const select = (label: string, change: (v: string) => void): { el: HTMLElement; box: HTMLSelectElement } => {
    const box = h('select', {}) as HTMLSelectElement;
    box.addEventListener('change', () => change(box.value));
    return { el: h('label', { class: 'bt-cell' }, h('span', {}, label), box), box };
  };
  const fillSelect = (s: HTMLSelectElement, options: readonly [string, string, boolean?][], value: string): void => {
    s.replaceChildren(...options.map(([v, t, own]) => h('option', { value: v, ...(own ? { translate: 'no' } : {}) }, t)));
    s.value = value;
  };
  const by = select('보기', (v) => {
    d.by = v as Desk['by'];
    paintAll();
  });
  const show = select('점검 갈래', (v) => {
    d.show = v as CheckKind | '';
    paintAll();
  });
  const block = select('표제란 블록', (v) => {
    set.block = v;
    again();
  });
  const number = select('도면 번호 칸', (v) => {
    set.numberTag = v;
    again();
  });
  const scale = select('축척 칸', (v) => {
    set.scaleTag = v;
    again();
  });
  const titles = h('div', { class: 'ck-tools' }, block.el, number.el, scale.el);
  const guess = h('p', { class: 'bt-hint', translate: 'no', hidden: true });

  // --- 부호와 일람표 --------------------------------------------------------------
  const cross = crossBox(set, again, (t) => void (alert.textContent = t));

  // --- 목록 --------------------------------------------------------------------
  const list = h('ul', { class: 'bt-list ck-list', 'aria-label': '점검한 도면' });
  const none = h('li', { class: 'bt-none' });
  const { wide } = d;

  /** 도면을 열어 그 자리로 간다 */
  const visit = async (f: CheckFile, found: Finding | null, spot = found?.spot): Promise<void> => {
    d.top = list.scrollTop;
    back.remove();
    const had = d.opened.get(f.file);
    let st = had && app.docs.includes(had) ? had : null;
    try {
      st ??= await app.openFile(f.file.name, await f.file.arrayBuffer());
    } catch (e) {
      app.reportOpenError(f.file.name, unread(e, f.file.size).info);
    }
    if (!st) return;
    d.opened.set(f.file, st);
    if (app.active !== st) app.activate(st);
    if (!found) return;
    if (spot) await goTo(app, st, spot);
    // 창이 닫혀도 무엇을 보러 왔는지 남게
    app.cmd.print(`${uiText(CHECKS[found.kind])}: ${said(found)}`, 'res');
  };
  const placeOf = (s: Spot | null): string => (!s ? '' : s.space === MODEL_SPACE ? uiText('모형') : `${uiText('배치')} ${s.place}`);
  /** 고르는 칸들: 고른 것이 바뀌면 줄을 다시 짓지 않고 칸만 맞춘다 */
  const ticks = new Map<HTMLInputElement, Finding>();
  /** 찾은 것 하나의 줄. inKind면 갈래 대신 도면의 이름을 적는다. left = 그대로 두기로 한 것 */
  const lineOf = (x: Finding, inKind: boolean, left = false): HTMLElement => {
    const { file, spot } = x;
    const where = [inKind ? (file ? pathOf(file) : uiText('묶음 전체')) : uiText(CHECKS[x.kind]), placeOf(spot)].filter(Boolean).join(' · ');
    const what = `${uiText(CHECKS[x.kind])} ${x.no}`;
    const cure = left ? null : remedyOf(set, x);
    const fix = cure && h('span', { class: 'fix', ...('ok' in cure ? {} : { 'data-hold': '' }) }, ...('ok' in cure ? ['→ ', h('ins', {}, remedyText(x, cure, uiText, uiFill))] : [remedyText(x, cure, uiText, uiFill)]));
    const parts = [h('span', { class: 'no' }, x.no ? String(x.no) : ''), h('span', { class: 'what', translate: 'no' }, h('span', { class: 'at' }, where), said(x), ...(fix ? [fix] : []))];
    const body = file ? h('button', { type: 'button', class: 'ck-go', onclick: () => void visit(file, x) }, ...parts) : h('div', { class: 'ck-go' }, ...parts);
    /** 견준 값이 적힌 다른 자리들: 누르면 거기로 간다 */
    const places = (x.places ?? []).map((p) => h('button', { type: 'button', class: 'bt-more', 'aria-label': `${what}: ${uiFill('{0}(으)로 가기', p.label)}`, translate: 'no', onclick: () => void visit(p.file, x, p.spot) }, p.label));
    if (!file) return h('li', {}, body);
    const row: HTMLElement[] = [body];
    if (cure) {
      const box = h('input', { type: 'checkbox', 'aria-label': `${uiText('고치기')}: ${what}`, translate: 'no' }) as HTMLInputElement;
      box.disabled = !('ok' in cure);
      box.checked = 'ok' in cure && set.isChosen(x);
      box.addEventListener('change', () => set.choose([x], box.checked));
      ticks.set(box, x);
      row.unshift(h('label', { class: 'ck-tick' }, box));
    }
    row.push(h('button', { type: 'button', class: 'bt-more ck-keep', 'aria-label': `${uiText(left ? '다시 보기' : '그대로 두기')}: ${what}`, translate: 'no', onclick: () => set.keep(x, !left) }, uiText(left ? '다시 보기' : '그대로 두기')));
    if (places.length) row.push(h('div', { class: 'ck-places' }, ...places));
    return h('li', { class: 'ck-line' }, ...row);
  };
  const listOf = (found: readonly Finding[], inKind: boolean, key: string, left = false): HTMLElement[] => {
    if (!found.length) return [];
    const ul = h('ul', {});
    const more = h('button', { type: 'button', class: 'bt-more', onclick: () => add() });
    let shown = 0;
    const add = (): void => {
      ul.append(...found.slice(shown, shown + PAGE).map((x) => lineOf(x, inKind, left)));
      shown = Math.min(found.length, shown + PAGE);
      d.shown.set(key, shown);
      more.hidden = shown >= found.length;
      more.textContent = `${found.length - shown}개 더 보기`;
    };
    const was = d.shown.get(key) ?? 0;
    do add();
    while (shown < Math.min(was, found.length));
    return [ul, more];
  };
  /** 그대로 두기로 해 접어 둔 것 */
  const leftOf = (list: readonly Finding[], inKind: boolean, key: string): HTMLElement[] => (list.length ? [h('details', { class: 'ck-folded', ...(wide.has(`${key}*`) ? { open: true } : {}), ontoggle: (ev: Event) => void ((ev.target as HTMLDetailsElement).open ? wide.add(`${key}*`) : wide.delete(`${key}*`)) }, h('summary', {}, `그대로 두기로 한 것 ${list.length}개`), ...listOf(list, inKind, `${key}*`, true))] : []);

  interface Line {
    key: string;
    name: string;
    /** 누르면 열 도면 */
    file: CheckFile | null;
    state: string[];
    found: Finding[];
    /** 접어 둔 것 */
    left: Finding[];
    detail: () => HTMLElement[];
    failed?: boolean;
  }
  /** 이 도면에서 고친 것들 */
  const logOf = (f: CheckFile, key: string): HTMLElement[] => (f.log.length ? [h('details', { class: 'ck-folded', ...(wide.has(`${key}+`) ? { open: true } : {}), ontoggle: (ev: Event) => void ((ev.target as HTMLDetailsElement).open ? wide.add(`${key}+`) : wide.delete(`${key}+`)) }, h('summary', {}, `고친 것 ${f.log.length}줄`), h('ul', {}, ...f.log.map((l) => h('li', { translate: 'no' }, [uiText(CHECKS[l.kind]), lineText(l, uiText, uiFill), ...(l.why ? [`${uiText('그대로 둠')}: ${uiText(HOLDS[l.why])}`] : [])].join(' · ')))))] : []);
  const counts = (found: readonly Finding[]): string[] => [uiFill('찾은 것 {0}개', String(found.length)), ...kindCounts(found).map(([k, c]) => `${uiText(CHECKS[k])} ${c}`)];
  const linesNow = (): Line[] => {
    const seen = set.findings.filter((f) => !d.show || f.kind === d.show);
    const away = set.folded.filter((f) => !d.show || f.kind === d.show);
    if (d.by === 'kind') {
      return CHECK_ORDER.flatMap((k): Line[] => {
        const found = seen.filter((f) => f.kind === k);
        const files = new Set(found.map((f) => f.file)).size;
        const left = away.filter((f) => f.kind === k);
        const key = `k${k}`;
        return found.length || left.length ? [{ key, name: uiText(CHECKS[k]), file: null, state: found.length ? [uiFill('찾은 것 {0}개', String(found.length)), uiFill('도면 {0}개', String(files))] : [uiFill('그대로 두기로 한 것 {0}개', String(left.length))], found, left, detail: () => [...listOf(found, true, key), ...leftOf(left, true, key)] }] : [];
      });
    }
    const whole = seen.filter((f) => !f.file);
    return [
      ...(whole.length ? [{ key: 'all', name: uiText('묶음 전체'), file: null, state: counts(whole), found: whole, left: [], detail: () => listOf(whole, false, 'all') }] : []),
      ...set.files.flatMap((f): Line[] => {
        const found = seen.filter((x) => x.file === f);
        const left = away.filter((x) => x.file === f);
        const key = `f${f.id}`;
        if (d.show && !found.length && !left.length) return [];
        const fixed = fixedCounts(f.log);
        const lost = [...whyOf(f), ...(!f.refused && f.facts?.refused && !f.file.live ? refusalText(f.facts.refused, f.facts.source, []) : [])];
        const pct = f.state === 'reading' && f.progress > 0 ? ` ${Math.round(f.progress * 100)}%` : '';
        const state = f.state === 'reading' ? [uiText('읽는 중…') + pct] : f.failure ? [uiText(f.failure.info.message)] : !f.facts ? [formatBytes(f.file.size)] : [...(f.refused ? [uiText('내지 않음')] : fixed.length ? [uiFill('고친 것 {0}개', String(fixed.reduce((n, [, k]) => n + k, 0)))] : []), ...(found.length ? counts(found) : [uiText(fixed.length ? '남은 것 없음' : '찾은 것 없음')])];
        const detail = (): HTMLElement[] => [
          ...(f.failure ? [h('p', {}, f.failure.info.hint), ...(f.failure.detail ? [h('p', { lang: 'en', translate: 'no' }, f.failure.detail)] : [])] : []),
          ...(lost.length ? [h('p', { translate: 'no' }, `${uiText('새 파일로 낼 수 없는 도면')}: ${lost.join(' ')}`)] : []),
          ...listOf(found, false, key),
          ...leftOf(left, false, key),
          ...notesOf(f, uiText, uiFill, 0, set).map((t) => h('p', { class: 'at', translate: 'no' }, t)),
          ...logOf(f, key),
        ];
        return [{ key, name: pathOf(f), file: f, state, found, left, detail, failed: !!f.failure || !!f.refused }];
      }),
    ];
  };
  /** 줄마다의 요소. 내용이 그대로면 다시 짓지 않아 초점과 굴린 자리가 남는다 */
  const drawn = new Map<string, { li: HTMLElement; mark: string }>();
  const rowOf = (x: Line): HTMLElement => {
    const mark = JSON.stringify([x.name, x.state, x.found.map((f) => ((c) => [f.no, f.mark, f.args, f.n, c && remedyText(f, c, uiText, uiFill)])(remedyOf(set, f))), x.left.map((f) => f.mark), x.file?.log.length, x.failed, document.documentElement.lang]);
    const had = drawn.get(x.key);
    if (had?.mark === mark) return had.li;
    const [nameId, stateId, detailId] = [`ck-name-${x.key}`, `ck-state-${x.key}`, `ck-detail-${x.key}`];
    const detail = h('div', { class: 'bt-detail', id: detailId, hidden: !wide.has(x.key) });
    const full = x.failed || x.found.length > 0 || x.left.length > 0 || !!x.file?.facts;
    const more = h('button', { type: 'button', class: 'bt-more', 'aria-expanded': String(wide.has(x.key)), 'aria-controls': detailId, 'aria-describedby': nameId, hidden: !full }, '자세히') as HTMLButtonElement;
    more.addEventListener('click', () => {
      if (wide.has(x.key)) wide.delete(x.key);
      else wide.add(x.key);
      detail.hidden = !wide.has(x.key);
      more.setAttribute('aria-expanded', String(!detail.hidden));
      detail.replaceChildren(...(detail.hidden ? [] : x.detail()));
    });
    if (!detail.hidden) detail.replaceChildren(...x.detail());
    const { file } = x;
    const name = file ? h('button', { type: 'button', class: 'ck-name', id: nameId, title: uiText('도면 열기'), 'aria-describedby': stateId, translate: 'no', onclick: () => void visit(file, null) }, x.name) : h('span', { class: 'ck-name', id: nameId, translate: 'no' }, x.name);
    const li = h('li', { class: 'bt-row', ...(x.failed ? { 'data-state': 'failed' } : {}), ...(x.found.length ? { 'data-found': '' } : {}) }, h('div', { class: 'bt-head' }, name, h('span', { class: 'bt-state', id: stateId, translate: 'no' }, x.state.join(' · ')), more), detail);
    // 다시 지은 줄에서 초점을 잇는다
    if (had?.li.contains(document.activeElement)) {
      const now = document.activeElement as HTMLElement;
      // 「그대로 두기」를 누르면 그 줄이 빠지니, 같은 자리에 온 다음 줄의 것으로
      const at = now.classList.contains('ck-keep') ? [...had!.li.querySelectorAll('.ck-keep')].indexOf(now) : -1;
      const was = now.classList.contains('bt-more');
      queueMicrotask(() => {
        const keeps = [...li.querySelectorAll<HTMLElement>('.ck-keep')].filter((b) => !b.closest('details:not([open])'));
        ((at >= 0 ? keeps[Math.min(at, keeps.length - 1)] : null) ?? (was ? more : (li.querySelector<HTMLElement>('button') ?? more))).focus({ preventScroll: true });
      });
    }
    drawn.set(x.key, { li, mark });
    return li;
  };

  // --- 고치기 --------------------------------------------------------------------
  const fixList = h('ul', { class: 'ck-fixes' });
  const shut = h('input', { type: 'checkbox' }) as HTMLInputElement;
  shut.addEventListener('change', () => {
    set.locked = shut.checked;
    paintAll();
  });
  const fixHead = h('summary', {});
  const fixBox = h('details', { class: 'ck-what', open: true, hidden: true }, fixHead, fixList, h('label', { class: 'bt-check' }, shut, h('span', {}, '잠긴 도면층의 것도 고치기')), h('p', { class: 'bt-hint' }, '고른 것만 고칩니다. 넣은 파일은 그대로 두고 새 파일로 만들며, 열린 도면은 그 자리에서 고치고 한 번에 되돌릴 수 있습니다.'));
  /** 갈래마다의 고르는 칸과, 옮길 도면층 · 바꿀 글꼴의 목록 */
  const rowsOf = new Map<FixKind, { li: HTMLElement; all: HTMLInputElement; n: HTMLElement; picks: HTMLElement; mark: string }>();
  const pickOf = (label: string, own: boolean, options: readonly string[], value: string, change: (v: string) => void): HTMLElement => {
    const box = h('select', {}) as HTMLSelectElement;
    fillSelect(box, [['', '고르지 않음'], ...options.map((o): [string, string, boolean] => [o, o, true])], options.includes(value) ? value : '');
    box.addEventListener('change', () => {
      change(box.value);
      paintAll();
    });
    return h('label', { class: 'bt-cell' }, h('span', own ? { translate: 'no' } : {}, label), box);
  };
  const paintFixes = (): void => {
    const kinds = FIX_ORDER.filter((k) => set.findings.some((f) => f.kind === k));
    let [chosen, can] = [0, 0];
    for (const k of kinds) {
      let r = rowsOf.get(k);
      if (!r) {
        const all = h('input', { type: 'checkbox' }) as HTMLInputElement;
        all.addEventListener('change', () => set.choose(fixables(set, k), all.checked));
        const n = h('span', { class: 'n', translate: 'no' });
        const picks = h('div', { class: 'ck-picks' });
        rowsOf.set(k, (r = { li: h('li', {}, h('label', { class: 'bt-check' }, all, h('span', {}, h('span', {}, FIXES[k]), ' ', n)), picks), all, n, picks, mark: '' }));
      }
      const ok = fixables(set, k);
      const on = ok.filter(set.isChosen).length;
      chosen += on;
      can += ok.length;
      [r.all.checked, r.all.indeterminate, r.all.disabled] = [!!on && on === ok.length, !!on && on < ok.length, !ok.length || busy()];
      r.n.textContent = `${on}/${ok.length}`;
      r.n.title = uiText('고른 것과 고칠 수 있는 것');
      const own = set.findings.filter((f) => f.kind === k);
      const layers = k === 'layer' || k === 'zero' || k === 'defp' ? targetLayers(set) : [];
      const names = k === 'layer' ? [...new Map(own.filter((f) => !isBare(f.file!, f.name)).map((f) => [tableKey(f.name), f.name])).values()] : k === 'font' ? [...new Set(own.map((f) => f.name))] : [];
      const mark = JSON.stringify([names, layers, k === 'font' ? names.map((n) => targetFonts(set, n)) : 0, document.documentElement.lang]);
      if (mark !== r.mark) {
        r.mark = mark;
        r.picks.replaceChildren(
          ...(k === 'zero' || k === 'defp' ? [pickOf('옮길 도면층', false, layers, set.to[k], (v) => (set.to[k] = v))] : []),
          ...(k === 'layer' ? names.map((n) => pickOf(n, true, layers, set.to.layers.get(tableKey(n)) ?? '', (v) => (v ? set.to.layers.set(tableKey(n), v) : set.to.layers.delete(tableKey(n))))) : []),
          ...(k === 'font' ? names.map((n) => pickOf(n, true, targetFonts(set, n), set.to.fonts.get(n) ?? '', (v) => (v ? set.to.fonts.set(n, v) : set.to.fonts.delete(n)))) : []),
        );
      }
      r.picks.hidden = !r.picks.children.length;
    }
    const want = kinds.map((k) => rowsOf.get(k)!.li);
    if (want.length !== fixList.children.length || want.some((li, i) => li !== fixList.children[i])) fixList.replaceChildren(...want);
    fixBox.hidden = !kinds.length;
    fixHead.textContent = `고치기 — 고칠 수 있는 것 ${can}개 가운데 ${chosen}개 고름`;
    shut.checked = set.locked;
    for (const [box, f] of ticks) {
      if (!box.isConnected) ticks.delete(box);
      else box.checked = !box.disabled && set.isChosen(f);
    }
    doFix.disabled = busy() || !chosen;
    doFix.hidden = busy() || !kinds.length;
    doFix.textContent = chosen ? `고른 ${chosen}개 고치기` : '고른 것 고치기';
  };

  // --- 고친 도면 -------------------------------------------------------------------
  const doFix = button('고른 것 고치기', () => {
    alert.textContent = '';
    void set.fix();
  }, true);
  const madeHead = h('div', {});
  const guarded = async (doing: string, work: () => Promise<string>): Promise<void> => {
    if (busy()) return;
    saving = true;
    alert.textContent = '';
    status.textContent = doing;
    paintBar();
    try {
      status.textContent = await work();
    } catch (e) {
      status.textContent = '';
      // 폴더 고르기를 그만둔 것은 실패가 아니다
      if (!(e instanceof DOMException && e.name === 'AbortError')) oops(e);
    } finally {
      saving = false;
      paintBar();
    }
  };
  const fixCsv = (): Blob => new Blob([toCsv(fixSheet(set, uiText, uiFill, whyOf))], { type: 'text/csv;charset=utf-8' });
  const outputs = (): { name: string; blob: Blob }[] => outputPaths(set.made().map((f) => ({ file: f.file, out: [{ name: f.file.name, blob: f.out! }] })));
  const zip = button('고친 도면 ZIP으로 저장', () =>
    void guarded('ZIP 파일을 만드는 중…', async () => {
      const files = [...outputs(), { name: uiText('고친것.csv'), blob: fixCsv() }];
      const made = await zipBlobs(files, (n) => (bar.value = n / files.length));
      const name = uiText('고친도면');
      made.forEach((b, i) => download(b, made.length > 1 ? `${name}-${i + 1}.zip` : `${name}.zip`));
      return made.length > 1 ? `4GB가 넘어 ZIP ${made.length}개로 나눠 저장했습니다.` : 'ZIP 파일을 저장했습니다.';
    }),
  );
  const picker = (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker?.bind(window);
  const into = button('폴더에 저장…', () =>
    void guarded('폴더에 저장하는 중…', async () => {
      const root = await picker!({ mode: 'readwrite' });
      const files = outputs();
      const n = await saveInto(root, files, (k) => (bar.value = k / files.length));
      return `파일 ${n}개를 저장했습니다. 같은 이름의 파일은 덮어쓰지 않습니다.`;
    }),
  );
  const fixedCsv = button('고친 것 CSV', () => download(fixCsv(), uiText('고친것.csv')));
  const fixedPdf = button('고친 것 PDF', () =>
    void guarded('PDF를 만드는 중…', async () => {
      const { fixPdf } = await import('./checkfixpdf');
      const made = await fixPdf(app, set.engine as EngineClient, set, whyOf, () => true);
      download(made!.blob, uiText('고친것.pdf'));
      return `PDF를 저장했습니다(모두 ${made!.pages}쪽).`;
    }),
  );
  const undo = button('처음 파일로 되돌리기', () => {
    set.revert();
    status.textContent = '고친 파일을 버리고 처음 파일로 돌아왔습니다.';
    start.focus({ preventScroll: true });
  });
  const madeBox = h('div', { class: 'ck-made', role: 'group', 'aria-label': '고친 도면', hidden: true }, madeHead, h('div', { class: 'bt-bar' }, zip, into, fixedCsv, fixedPdf, undo));
  const paintMade = (): void => {
    const [made, live] = [set.made(), set.files.filter((f) => f.file.live && f.log.some((l) => !l.why))];
    const kept = set.files.some((f) => f.log.length || f.refused);
    madeBox.hidden = !kept;
    madeHead.replaceChildren(...spans([...(made.length ? [`새 파일로 고친 도면 ${made.length}개`] : []), ...(live.length ? ['열린 도면에서 고친 것은 명령 취소 한 번으로 되돌립니다.'] : []), ...(!made.length && !live.length ? ['고친 도면이 없습니다. 까닭은 목록에 있습니다.'] : [])]));
    const on = busy();
    for (const b of [zip, into, undo]) b.disabled = on || !made.length;
    zip.hidden = undo.hidden = !made.length;
    into.hidden = !made.length || !picker;
    fixedCsv.disabled = fixedPdf.disabled = on;
  };

  // --- 하기와 내기 --------------------------------------------------------------
  const bar = h('progress', { max: '1', value: '0', 'aria-label': '진행', hidden: true }) as HTMLProgressElement;
  const start = button('점검 시작', () => {
    alert.textContent = '';
    void set.run();
  }, true);
  const stop = button('멈추기', () => {
    if (d.stopPdf) d.stopPdf();
    else set.stop();
  });
  const csv = button('결과 CSV', () => download(new Blob([toCsv(findingSheet(set, uiText, uiFill))], { type: 'text/csv;charset=utf-8' }), uiText('점검결과.csv')));
  const xlsx = button('결과 엑셀', () => {
    const { columns, rows } = findingSheet(set, uiText, uiFill);
    const wide = new Set([4, 5, 6]);
    void writeXlsx([columns, ...rows], columns.map((_, i) => (i === 4 ? 60 : wide.has(i) ? 24 : i ? 14 : 30)), uiText('점검 결과')).then((data) => download(new Blob([data as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), uiText('점검결과.xlsx')));
  });
  const pdf = button('결과 PDF', () => void makePdf());
  const hand = button('표제란 고치기로 넘기기', () => {
    const files = set.files.filter((f) => set.of(f).some((x) => TITLE_KINDS.has(x.kind))).map((f) => f.file);
    back.remove();
    void import('./titleset-ui').then(({ openTitleSet }) => openTitleSet(app, files));
  });
  const makePdf = async (): Promise<void> => {
    let on = true;
    d.stopPdf = () => {
      on = false;
      d.stopPdf = null;
      set.engine.cancel();
      status.textContent = 'PDF 만들기를 멈췄습니다.';
      paintBar();
    };
    const mine = d.stopPdf;
    alert.textContent = '';
    status.textContent = 'PDF를 만드는 중…';
    paintBar();
    try {
      const { checkPdf } = await import('./checksetpdf');
      const made = await checkPdf(app, set.engine as EngineClient, set, { live: () => on, onDone: (n, all) => (bar.value = all ? n / all : 0) });
      if (!made || !on) return;
      download(made.blob, uiText('점검결과.pdf'));
      status.replaceChildren(...spans([`PDF를 저장했습니다(모두 ${made.pages}쪽).`, ...(made.failed.length ? [`도면 ${made.failed.length}개는 그리지 못했습니다.`] : [])], ' '));
    } catch (e) {
      if (!on) return;
      status.textContent = '';
      oops(e);
    } finally {
      if (d.stopPdf === mine) d.stopPdf = null;
      paintBar();
    }
  };

  const paintList = (): void => {
    const rows = linesNow();
    const want: HTMLElement[] = rows.map(rowOf);
    const keys = new Set(rows.map((r) => r.key));
    for (const k of drawn.keys()) if (!keys.has(k)) drawn.delete(k);
    if (!want.length) {
      none.textContent = !set.files.length ? 'DWG · DXF 파일이나 폴더, ZIP을 끌어 놓거나 「파일 추가…」로 고르십시오. 참조하는 그림과 글꼴 파일도 함께 넣으면 빠진 것을 찾습니다.' : set.files.some((f) => f.facts) ? '이 갈래로 찾은 것이 없습니다.' : '「점검 시작」을 누르십시오.';
      want.push(none);
    }
    if (want.length !== list.children.length || want.some((li, i) => li !== list.children[i])) list.replaceChildren(...want);
  };
  const paintAll = (): void => {
    fillSelect(by.box, [['file', '도면마다'], ['kind', '갈래마다']], d.by);
    fillSelect(show.box, [['', '모든 갈래'], ...CHECK_ORDER.filter((k) => set.on.has(k)).map((k): [string, string] => [k, CHECKS[k]])], set.on.has(d.show as CheckKind) ? d.show : (d.show = ''));
    const { number: n, scale: s } = set.roles();
    const tags = set.tags().map((t): [string, string, boolean] => [t, t, true]);
    fillSelect(block.box, [['', '짐작한 것'], ...set.blocks().map((b): [string, string, boolean] => [tableKey(b), blockText(b, uiText), true])], set.block);
    const drawn = set.lines.filter((l) => l.title.row.drawn).length;
    guess.hidden = !drawn;
    guess.textContent = uiFill(GUESSED, String(drawn));
    fillSelect(number.box, [...(n ? [] : [['', '없음'] as [string, string]]), ...tags], n);
    fillSelect(scale.box, [...(s ? [] : [['', '없음'] as [string, string]]), ...tags], s);
    titles.hidden = !set.blocks().length;
    cross.paint(busy());
    std.textContent = set.standard ? set.standard.name : '고르지 않으면 표준에 없는 도면층은 찾지 않습니다.';
    std.translate = !set.standard;
    stdOff.hidden = !set.standard;
    paintList();
    paintBar();
  };

  function paintBar(): void {
    const on = busy();
    const { files } = set;
    paintFixes();
    paintMade();
    cross.paint(on);
    addOpen.disabled = on || !app.active;
    addOpen.hidden = app.viewOnly;
    addFiles.disabled = addFolder.disabled = stdPick.disabled = stdOff.disabled = setupIn.disabled = on;
    clear.disabled = on || !files.length;
    for (const { box } of [block, number, scale]) box.disabled = on;
    start.disabled = !files.some((f) => f.state !== 'done' || set.stale(f));
    start.hidden = on;
    stop.hidden = !set.running && !d.stopPdf;
    const done = files.some((f) => f.facts || f.failure);
    csv.disabled = xlsx.disabled = !done;
    pdf.disabled = on || !done;
    hand.hidden = !set.findings.some((x) => x.file && TITLE_KINDS.has(x.kind));
    hand.disabled = on;
    bar.hidden = !on;
    if (set.running) bar.value = set.todo ? set.finished / set.todo : 0;
    keepFocus();
  }
  /** 누른 단추가 꺼지거나 숨으면 초점이 창 밖으로 빠진다: 도는 동안은 「멈추기」로, 끝나면 누른 단추로 돌린다 */
  let pressed: HTMLButtonElement | null = null;
  const lost = (b: HTMLButtonElement): boolean => b.disabled || !!b.hidden || !b.isConnected;
  function keepFocus(): void {
    const now = document.activeElement;
    if (!pressed || !root.isConnected || (now && now !== document.body && !(now instanceof HTMLButtonElement && root.contains(now) && (lost(now) || now === stop)))) return;
    const to = busy() ? stop : [pressed, doFix, start, pdf, csv, xlsx, addFiles].find((b) => !lost(b));
    if (to && to !== now) to.focus({ preventScroll: true });
  }

  const root = h(
    'div',
    { class: 'bt ck' },
    h('div', { class: 'bt-bar' }, addFiles, addFolder, addOpen, clear, one, folder),
    what,
    h('div', { class: 'ck-tools' }, by.el, show.el),
    titles,
    guess,
    cross.el,
    fixBox,
    list,
    madeBox,
    h('div', { class: 'bt-foot' }, bar, status, alert, h('div', { class: 'bt-bar' }, start, doFix, stop, pdf, csv, xlsx, hand)),
  );
  guardKeys(root);
  root.addEventListener('click', (ev) => {
    const b = (ev.target as Element).closest('button');
    if (b && b !== stop) pressed = b;
  }, true);
  set.onChange = (f) => {
    if (!f) return paintAll();
    paintList();
    if (set.running) bar.value = set.finished / set.todo;
  };
  set.onEnd = (stopped, doing) => {
    // 고칠 때는 이번에 실패한 것만: 처음부터 읽지 못한 도면은 고칠 것이 아니었다
    const bad = set.files.filter((f) => f.failure && (doing === 'check' || f.facts)).length;
    const log = set.files.flatMap((f) => f.log);
    const refused = set.files.filter((f) => f.refused).length;
    const told = [
      stopped ? '멈췄습니다. 그때까지의 결과는 남아 있습니다.' : doing === 'fix' ? `모두 ${log.filter((l) => !l.why).length}개를 고치고 다시 점검했습니다.` : `도면 ${set.finished}개를 점검했습니다.`,
      doing === 'fix' ? `남은 것 ${set.findings.length}개` : `찾은 것 ${set.findings.length}개`,
      ...(refused ? [`내지 않은 도면 ${refused}개`] : []),
      ...(bad ? [doing === 'fix' ? `고치지 못한 도면 ${bad}개` : `못 읽음 ${bad}`] : []),
    ];
    status.replaceChildren(h('span', {}, told[0]!), ' ', ...spans(told.slice(1)));
    // 창을 닫아 두었으면 명령행에 알린다
    if (!root.isConnected) app.cmd.print([uiText(told[0]!), told.slice(1).map(uiText).join(' · ')].join(' '), 'res');
  };
  const back = dialog('여러 도면 점검', root, [{ label: '닫기' }]);
  (back.querySelector('.dialog') as HTMLElement | null)?.style.setProperty('width', 'min(1000px, 100%)');
  // 창 어디에 놓아도 받는다. 뒤의 편집기가 도면으로 열지 않게 여기서 그친다
  for (const type of ['dragenter', 'dragover', 'dragleave', 'drop'] as const)
    back.addEventListener(type, (ev) => {
      if (![...(ev.dataTransfer?.types ?? [])].includes('Files')) return;
      ev.preventDefault();
      ev.stopPropagation();
      list.classList.toggle('over', type === 'dragenter' || type === 'dragover');
      if (type === 'drop' && !busy()) void take(dropped(ev.dataTransfer!));
    });
  d.relang = paintAll;
  paintAll();
  if (set.files.some((f) => f.facts) && !set.running) status.textContent = '앞서 점검한 결과가 남아 있습니다.';
  list.scrollTop = d.top;
  addFiles.focus({ preventScroll: true });
}
