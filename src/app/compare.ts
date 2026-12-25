/**
 * 도면 비교: COMPARE, -COMPARE, COMPARELIST(바뀐 것 목록 — comparelist.ts, 785차), COMPAREINFO, COMPAREIMPORT, COMPAREEXPORT, COMPARECLOSE와 비교 시스템 변수 명령.
 * 프롬프트는 AutoCAD 2026 한국어판을 따른다. 계산은 src/edit/compare, 화면 요소는 compare-ui.ts.
 *
 * 비교 결과는 현재 도면 창에 보인다: 현재 도면에만 있는 객체 COMPARECOLOR1, 비교 도면에만 있는 객체
 * COMPARECOLOR2(그 도면의 객체를 겹쳐 그린다 — 고르거나 스냅하거나 저장되지 않는다), 차이 없음 COMPARECOLORCOMMON,
 * 변경 세트마다 구름형 리비전. 비교 중 도면을 고치면 1.5초 뒤(명령이 없을 때) 다시 비교한다.
 */
import type { App, CommandContext, Keyword } from './app';
import type { DocState } from './docstate';
import { openShare } from './engine';
import type { CadDocument, HeaderValue, MTextEntity } from '../core/model';
import { MODEL_SPACE, tableKey } from '../core/model';
import { buildSnapshot, importNaming, layoutEntityCount, stripEntity } from '../edit/compare';
import { CLOUD_ACI, type ComparedSpace, type CompareSource, CompareSession, type ListedCompare } from './compare-session';
import { CompareToolbar, chooseDrawing, pickDrawingFile, showInfo } from './compare-ui';
import { askCompareVar, getCompareVar, onCompareVarsChange, registerCompareVarCommands, setCompareVars } from './compare-vars';
import { drawingTimeText } from './datetext';
import { Picker } from './pick';
import { commitResults, importDependencies } from './modify';
import { clipScalesOf, pasteWithScales } from './annoscale-core';
import { type EditResult, copyEntity } from '../edit/geom';
import { addEntities, currentProps } from './draw';
import { baseName } from './export';
import type { Pt } from './view';
import { BoxList, type EntityBox } from '../render/displaylist';
import type { Box } from '../edit/compare';
import { errText, ft } from './filetext';
import { uiText } from './i18n-text';
import type { CompareList } from './comparelist';

/** 비교 하나의 바뀐 것 목록(785차). 처음 열 때 조각을 받는다. 도면 비교와 외부 참조 비교가 저마다 하나씩 둔다(786차) */
export class ListSlot {
  private list: CompareList | null = null;
  constructor(private readonly bar: () => CompareToolbar | null) {}

  /** 막대의 「목록」 */
  toggle(app: App): void {
    if (this.list?.panel.visible) this.list.panel.close();
    else void app.run('COMPARELIST');
  }
  follow(): void {
    if (this.list?.panel.visible) this.list.follow();
  }
  setVisible(on: boolean): void {
    this.list?.panel.setVisible(on);
  }
  dispose(): void {
    this.list?.dispose();
    this.list = null;
  }

  async open(app: App, ctx: CommandContext, s: ListedCompare, arg?: string): Promise<void> {
    const { compareList } = await import('./comparelist');
    // 조각을 받는 사이 비교를 닫았으면 열지 않는다
    if (ctx.signal?.aborted || s.closed) return;
    const l = await compareList(app, ctx, s, arg, (made) => {
      this.list = made;
      made.panel.onToggle = (open) => this.bar()?.setListed(open);
    });
    if (s.closed) l.dispose();
  }
}
const slot = new ListSlot(() => toolbar);
/** 외부 참조 비교의 목록도 같은 명령이 연다(786차) */
export const otherLists = new Set<() => { s: ListedCompare; slot: ListSlot } | null>();

let session: CompareSession | null = null;
let toolbar: CompareToolbar | null = null;
let unlisten: (() => void) | null = null;

/** 지금 비교 세션(없으면 null) */
export function activeCompare(): CompareSession | null {
  return session && !session.closed ? session : null;
}

const nextFrame = () => new Promise<void>((r) => setTimeout(r, 30));

function boxMap(list: Iterable<EntityBox>): Map<string, Box> {
  const m = new Map<string, Box>();
  for (const b of list) m.set(b.handle, b);
  return m;
}

function sourceFromDoc(d: DocState): CompareSource {
  const boxes = boxMap(d.scenes.get(MODEL_SPACE)?.entities ?? []);
  // 편집한 객체는 편집 덧그림의 상자
  const ed = d.edits.get(MODEL_SPACE);
  for (const b of ed?.overlay?.entities ?? []) if (ed?.live.has(b.handle)) boxes.set(b.handle, b);
  return { name: d.name, doc: d.doc, bounds: d.scenes.get(MODEL_SPACE)?.bounds ?? null, boxes, size: d.size, workerDocId: d.docId, open: d };
}

async function sourceFromFile(app: App, ctx: CommandContext, file: Pick<File, 'name' | 'size' | 'arrayBuffer'>): Promise<CompareSource | null> {
  app.ui.setBusy(`${ft(file.name)} 읽는 중…`, 0);
  try {
    // 막대는 열기 몫 그대로(714차 — 전에는 앞 45%만 쓰고 준비하는 동안 거기에 멈췄다). 뒤의 「도면 비교 중…」은 모름 꼴이라 뒤로 가지 않는다(461차 ①)
    const res = await app.engine.open(file.name, await file.arrayBuffer(), (stage, f) => app.ui.setBusy(stage === 'read' ? '비교할 도면 읽는 중…' : '비교할 도면 준비 중…', openShare(stage, f)));
    // 읽는 사이 Esc·다른 명령·탭 바꿈으로 그만두었으면 읽은 워커 문서를 닫고 끝낸다(457차 — 전에는 앞 비교를 닫고 모형으로 바꾸고 「도면 비교 중…」 막을 띄운 뒤에야 버렸다)
    if (ctx.signal?.aborted) {
      app.engine.closeDoc(res.docId);
      return null;
    }
    // 워커 문서는 비교가 끝날 때까지 둔다("비교 도면에서만" 객체를 워커가 그린다)
    const l = res.model.list;
    const bounds = Number.isFinite(l.minX) && l.minX <= l.maxX ? { minX: l.minX, minY: l.minY, maxX: l.maxX, maxY: l.maxY } : null;
    // 객체 상자는 워커가 묶어 보낸 그대로 온다
    return { name: file.name, doc: res.doc, bounds, boxes: boxMap(res.model.boxes ? new BoxList(res.model.boxes) : l.entities), size: file.size, workerDocId: res.docId };
  } catch (e) {
    ctx.print(`${ft(file.name)}: 도면을 읽지 못했습니다(${errText(e)}).`, 'err');
    return null;
  } finally {
    app.ui.setBusy(null);
  }
}

function summary(s: CompareSession): string {
  const r = s.result!;
  const f = r.filtered.current + r.filtered.compare;
  return `현재 도면에서만 ${r.onlyCurrent.length}개, 비교 도면에서만 ${r.onlyCompare.length}개, 차이 없음 ${r.common}개, 변경 세트 ${s.sets.length}개${f ? ` (비교하지 않은 문자·해치 ${f}개)` : ''}.`;
}

/** 도면 비교를 시작하기 전에 부르는 것(외부 참조 비교가 자기 비교를 닫는다) */
export const beforeCompare = new Set<() => void>();

/** 도면 비교를 끝낸다(열려 있었으면 true). 외부 참조 비교가 시작할 때 부른다 */
export function closeCompare(): boolean {
  return endCompare();
}

/** 비교를 끝낸다 */
function endCompare(): boolean {
  const s = session;
  session = null;
  slot.dispose();
  toolbar?.dispose();
  toolbar = null;
  unlisten?.();
  unlisten = null;
  if (!s || s.closed) return false;
  s.close();
  return true;
}

async function startCompare(app: App, ctx: CommandContext, st: DocState, src: CompareSource): Promise<void> {
  endCompare();
  for (const f of beforeCompare) f();
  if (st.blockEdit) {
    if (!src.open) app.engine.closeDoc(src.workerDocId);
    ctx.print('블록 편집기에서는 도면을 비교할 수 없습니다.', 'err');
    return;
  }
  const s = new CompareSession(app, st, src);
  if (st.space !== s.home || st.msVp) await app.setSpace(s.home);
  app.ui.setBusy('도면 비교 중…', -1);
  await nextFrame();
  try {
    await s.ready();
    // 그 틈에 명령이 끝났으면(Esc·탭 바꿈·도면 닫기) 비교를 설치하지 않는다 — 세션만 닫는다(파일에서 읽은 비교 도면의 워커 문서도, 366차)
    if (ctx.signal?.aborted) {
      s.close();
      return;
    }
    s.compare();
  } finally {
    app.ui.setBusy(null);
  }
  s.install();
  session = s;
  const { spaces } = src;
  const tb = new CompareToolbar(app, s, {
    prev: () => void app.run('-COMPARE', 'P'),
    next: () => void app.run('-COMPARE', 'N'),
    list: () => slot.toggle(app),
    importObjects: () => void app.run('COMPAREIMPORT'),
    exportSnapshot: () => void app.run('COMPAREEXPORT'),
    info: () => void app.run('COMPAREINFO'),
    close: () => void app.run('COMPARECLOSE'),
  }, spaces && spaces.length > 1 ? { spaces: { names: spaces.map((x) => `${spaceName(x)} · ${uiText(`바뀐 곳 ${x.places}`)}`), pick: (i) => void turn(app, s, spaces[i]!) } } : {});
  toolbar = tb;
  s.onUpdate = () => {
    // 비교한 도면을 닫으면 세션이 스스로 끝난다: 도구막대도 치운다
    if (s.closed) {
      if (session === s) endCompare();
      return;
    }
    tb.update();
    slot.follow();
  };
  s.onTick = () => {
    tb.setVisible(app.active === st);
    slot.setVisible(app.active === st);
  };
  s.onRecompared = () => app.cmd.print(`다시 비교했습니다: ${summary(s)}`);
  // 이 도면의 도면 변수와 레지스트리 변수만(641차 — 다른 도면에서 바꾼 도면 변수는 이 비교에 쓰지 않음)
  unlisten = onCompareVarsChange((names, gen0) => s.applySettings(names, gen0), st);
  const r = s.result!;
  const t = s.timing;
  ctx.print(`"${ft(st.name)}"과(와) "${ft(src.name)}"을(를) 비교했습니다(맞추기 ${Math.round(t.compare)}ms, 그리기 ${Math.round(t.scenes + t.sets)}ms${r.sameLineage ? ', 같은 계보 — 핸들로 맞춤' : ''}).`);
  ctx.print(summary(s), 'res');
  if (r.marks) ctx.print(`도면에 넣은 바뀐 것 표 · 번호 · 구름 ${r.marks}개는 견주지 않았습니다.`);
  if (r.hidden) ctx.print(`현재 도면에서 끄거나 동결한 도면층의 객체 ${r.hidden}개는 비교하지 않았습니다.`);
  const onLayouts = layoutEntityCount(st.doc) + layoutEntityCount(src.doc);
  if (onLayouts && !spaces) ctx.print(`모형 공간만 비교합니다. 배치에 있는 객체 ${onLayouts}개는 비교하지 않았습니다.`);
}

const spaceName = (x: ComparedSpace): string => (x.name ? `${uiText('배치')} ${x.name}` : uiText('모형'));

/** 막대에서 고른 공간을 견준다 */
async function turn(app: App, s: CompareSession, to: ComparedSpace): Promise<void> {
  try {
    await s.turnTo(to);
    if (s.closed) return;
    show(app, s);
    app.cmd.print(summary(s), 'res');
  } catch (e) {
    app.cmd.print(`비교하지 못했습니다: ${errText(e)}`, 'err');
  }
}

/** 저장된 화면은 바뀐 데와 먼 곳일 수 있다: 두 도면이 다 보이게 한다 */
function show(app: App, s: CompareSession): void {
  const { extent: b } = s.geometry();
  if (b) app.view.zoomRect(b.minX, b.minY, b.maxX, b.maxY, true, 0.08);
}

/** 열린 다른 도면 이름으로 찾기(확장자는 없어도 된다) */
function findOpen(app: App, st: DocState, name: string): DocState | null {
  const n = name.trim().replace(/^"|"$/g, '').toUpperCase();
  return app.docs.find((d) => d !== st && (d.name.toUpperCase() === n || baseName(d.name).toUpperCase() === n)) ?? null;
}

/** 지금 도면의 비교 세션(아니면 알리고 null) */
function need(app: App, ctx: CommandContext): CompareSession | null {
  const s = activeCompare();
  if (!s || s.st !== app.active) {
    ctx.print('비교 중인 도면이 아닙니다. 먼저 COMPARE로 도면을 비교하십시오.', 'err');
    return null;
  }
  if (!s.fresh && !s.busy) s.compare();
  return s;
}

// 열쇠는 파일의 $ACADVER 글 — Object.prototype 이름이 함수 글로 보이지 않게(458차)
const RELEASE: Record<string, string> = Object.assign(Object.create(null), {
  AC1009: 'R12',
  AC1012: 'R13',
  AC1014: 'R14',
  AC1015: '2000',
  AC1018: '2004',
  AC1021: '2007',
  AC1024: '2010',
  AC1027: '2013',
  AC1032: '2018',
});

function formatOf(doc: CadDocument): string {
  if (doc.format === 'new') return '새 도면';
  return `${doc.format.toUpperCase()} ${RELEASE[doc.version] ?? doc.version}`;
}

function text(v: HeaderValue | undefined): string {
  return typeof v === 'string' && v.trim() ? v.trim() : '-';
}

function infoRows(s: CompareSession): ([string, string] | [string])[] {
  const r = s.result!;
  const doc = (title: string, name: string, d: CadDocument): ([string, string] | [string])[] => [
    [title],
    ['이름', name],
    ['형식', formatOf(d)],
    ['저장한 사람', text(d.header.get('$LASTSAVEDBY'))],
    // 저장한 곳의 현지 시각 그대로(시간대를 더하지 않음 — DWGPROPS·TIME과 같은 길 datetext.ts, 346차)
    ['마지막 수정', drawingTimeText(d.header, '$TDUPDATE') || '-'],
  ];
  const rows: ([string, string] | [string])[] = [
    ...doc('현재 도면', s.st.name, s.st.doc),
    ...doc('비교 도면', s.src.name, s.src.doc),
    ['비교 결과'],
    ...(s.space.name ? [['배치', s.space.name] as [string, string]] : []),
    ['현재 도면에서만', `${r.onlyCurrent.length}개`],
    ['비교 도면에서만', `${r.onlyCompare.length}개`],
    ['차이 없음', `${r.common}개`],
    ['변경 세트', `${s.sets.length}개`],
  ];
  const f = r.filtered.current + r.filtered.compare;
  if (f) rows.push(['비교하지 않음(문자·해치 필터)', `${f}개`]);
  if (r.hidden) rows.push(['비교하지 않음(끄거나 동결한 도면층)', `${r.hidden}개`]);
  if (r.marks) rows.push(['비교하지 않음(넣은 바뀐 것 표와 번호)', `${r.marks}개`]);
  const onLayouts = layoutEntityCount(s.st.doc) + layoutEntityCount(s.src.doc);
  if (onLayouts && !s.src.spaces) rows.push(['비교하지 않음(배치)', `${onLayouts}개`]);
  return rows;
}

/** 여러 줄 문자 서식 문자를 글자 그대로 */
const mtextEscape = (t: string) => t.replace(/\\/g, '\\\\').replace(/[{}]/g, (c) => `\\${c}`);

async function compareInfo(app: App, ctx: CommandContext): Promise<void> {
  const s = need(app, ctx);
  if (!s) return;
  const rows = infoRows(s);
  // 클립보드·도면에 넣는 글은 번역층이 닿지 않는다(739차 — 다른 언어에서도 한국어 줄이 갔다): 상자에 보이는 글과 같이 앱 낱말을 화면 언어로.
  // 도면 글 칸(이름·저장한 사람 — 상자의 translate="no" 칸)은 그대로
  const lines = [uiText('도면 비교 정보'), ...rows.map((r) => (r.length === 1 ? `[${uiText(r[0])}]` : `${uiText(r[0])}: ${r[0] === '이름' || r[0] === '저장한 사람' || r[0] === '배치' ? r[1] : uiText(r[1])}`))];
  const choice = await showInfo(rows);
  if (choice === 'copy') {
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      ctx.print('도면 비교 정보를 클립보드로 복사했습니다.');
    } catch {
      ctx.print('클립보드를 쓸 수 없습니다(브라우저 권한).', 'err');
    }
    return;
  }
  if (choice !== 'insert') return;
  const st = app.active!;
  const p = await ctx.getPoint('삽입점 지정:');
  if (!('point' in p)) return;
  // 문자 높이는 TEXTSIZE(여러 줄 문자 명령의 기본값과 같다)
  const ts = st.doc.header.get('$TEXTSIZE');
  const height = typeof ts === 'number' && ts > 0 ? ts : 2.5;
  const style = String(st.doc.header.get('$TEXTSTYLE') ?? 'Standard');
  const m: MTextEntity = {
    ...currentProps(app),
    type: 'MTEXT',
    handle: '',
    insert: { x: p.point.x, y: p.point.y, z: 0 },
    height,
    width: 0,
    attachment: 1,
    drawingDirection: 1,
    text: lines.map(mtextEscape).join('\\P'),
    style: st.doc.textStyles.get(tableKey(style))?.name ?? style,
    rotation: 0,
    lineSpacingStyle: 1,
    lineSpacingFactor: 1,
    backgroundFlags: 0,
    backgroundScale: 1.5,
  };
  app.lastCreated = addEntities(app, ctx, [m], 'COMPAREINFO');
  ctx.print('도면 비교 정보를 도면에 넣었습니다.');
}

/** 가져오기와 스냅샷은 모형의 것만 한다 */
function onModel(ctx: CommandContext, s: CompareSession): boolean {
  if (s.home === MODEL_SPACE) return true;
  ctx.print('배치를 비교하는 동안에는 쓸 수 없습니다. 막대에서 모형을 고르십시오.', 'err');
  return false;
}

async function compareImport(app: App, ctx: CommandContext): Promise<void> {
  const s = need(app, ctx);
  if (!s || !onModel(ctx, s)) return;
  const st = app.active!;
  if (st.space !== MODEL_SPACE || st.msVp || st.blockEdit) {
    ctx.print('모형 공간에서 실행하십시오.', 'err');
    return;
  }
  const boxes = s.compareBoxes();
  const only = s.result!.onlyCompare;
  if (!only.length) {
    ctx.print('비교된 도면에만 있는 객체가 없습니다.', 'err');
    return;
  }
  const pk = new Picker(s.src.doc, boxes, app.text, MODEL_SPACE, app.pdfPages, app.imageKeys, s.compareLines());
  const chosen = new Set<string>();
  const geoms = () => [...chosen].slice(0, 3000).map((h) => pk.geometry(h));
  const show = () => {
    app.view.overlay.ghost = geoms();
    app.view.requestOverlay();
  };
  const all: Keyword[] = [{ key: 'ALL', label: '모두' }];
  try {
    for (;;) {
      const r = await ctx.getPoint('비교된 도면에서 가져올 객체 선택 [모두(ALL)]:', { keywords: all, ghost: geoms });
      if ('enter' in r) break;
      const before = chosen.size;
      if ('keyword' in r) {
        // 범위가 없는 객체(구성선·광선)는 상자 목록에 없어도 가져온다(762차)
        for (const h of only) chosen.add(h);
      } else if ('point' in r) {
        const tol = app.view.overlay.pickbox * app.view.pixelSize();
        const h = pk.pick(r.point.x, r.point.y, tol);
        if (h) chosen.add(h);
        else {
          // 빈 곳: 창(왼쪽→오른쪽) 또는 걸침(오른쪽→왼쪽)
          const a: Pt = r.point;
          const rect = (b: Pt) => [a.x, a.y, b.x, a.y, b.x, b.y, a.x, b.y];
          const r2 = await ctx.getPoint('반대 구석 지정:', { rubber: (b) => [{ pts: rect(b), closed: true, dashed: b.x < a.x }], ghost: geoms });
          if (!('point' in r2)) continue;
          const b = r2.point;
          const box: [number, number, number, number] = [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)];
          for (const x of pk.select(box, b.x < a.x)) chosen.add(x);
        }
      } else continue;
      ctx.print(`${chosen.size - before}개를 찾음, 총 ${chosen.size}개`);
      show();
    }
  } finally {
    app.view.overlay.ghost = [];
    app.view.requestOverlay();
  }
  if (!chosen.size) return;
  // 붙여넣기(PASTECLIP)와 같은 정의 가져오기(app/pastedeps.ts): 없는 도면층·선종류·문자/치수/다중 지시선/테이블/여러 줄 스타일·블록을
  // 함께(같은 이름이면 이 도면의 것), 명령 취소 한 단계. 612차 — 전에는 도면층·선종류·문자/치수 스타일·블록만 따로 셈해(planImport)
  // 다중 지시선·여러 줄 스타일과 치수 스타일의 문자 스타일(DIMTXSTY)을 빠뜨려 이 도면 표에 없는 이름·핸들을 가리켰다
  const src = [...chosen].map((h) => s.src.doc.entityIndex.get(h)!).filter((e) => !!e);
  const list = src.map((e) => stripEntity(structuredClone(e)));
  const naming = importNaming(s.src.doc, st.doc, s.settings.tolerance);
  const deps = importDependencies(st, s.src.doc, list, naming, { entities: src, objects: s.src.doc.objects });
  if (deps.length) st.session.commit({ label: 'COMPAREIMPORT', ops: deps, group: ctx.group });
  st.selection.clear();
  // 붙여넣기(PASTECLIP)처럼 복사 결과로 넣는다(제자리, 치수 그림 블록은 이 도면의 치수 스타일로 다시 만든다). 주석 객체는 다른 도면
  // 붙여넣기처럼 비교 원본 도면의 축척 표현을 들여온다(668차 — 전에는 이 도면 지금 공간 축척 하나만 받았다)
  const results: EditResult[] = list.map((e) => copyEntity(e, [1, 0, 0, 1, 0, 0], st.doc));
  const clip = { doc: s.src.doc, entities: list, scales: clipScalesOf(s.src.doc, src) };
  const a = pasteWithScales(app, st, clip, 'COMPAREIMPORT', ctx.group, () => commitResults(app, ctx, results, 'COMPAREIMPORT', { quiet: true }));
  ctx.print(`${a.added.length}개를 가져왔습니다.`);
  if (naming.renamed.size) ctx.print(`이 도면의 같은 이름과 내용이 다른 블록 ${naming.renamed.size}개는 이름 앞에 _$0$_ 꼴의 글을 붙여 가져왔습니다.`);
  void s.recompare();
}

async function compareExport(app: App, ctx: CommandContext): Promise<void> {
  const s = need(app, ctx);
  if (!s || !onModel(ctx, s)) return;
  const r = s.result!;
  const set = s.settings;
  app.ui.setBusy('스냅샷 만드는 중…', -1);
  await nextFrame();
  try {
    // 그 틈에 명령이 끝났으면 스냅샷을 만들지 않는다(366차)
    if (ctx.signal?.aborted) return;
    const snap = buildSnapshot({
      current: s.st.doc,
      compare: s.src.doc,
      onlyCurrent: r.onlyCurrent,
      onlyCompare: r.onlyCompare,
      clouds: s.clouds.map((c) => c.verts),
      colors: { current: set.color1, compare: set.color2, common: set.colorCommon, cloud: CLOUD_ACI },
    });
    // 스냅샷은 DWG로(QSAVE가 DWG로 저장한다). 쓸 수 없는 판이면 R2018
    snap.doc.format = 'dwg';
    delete snap.doc.binary;
    if (!/^AC10(15|18|24|27|32)$/.test(snap.doc.version)) snap.doc.version = 'AC1032';
    const ext = 'dwg';
    const stem = `Compare_${baseName(s.st.name)} vs ${baseName(s.src.name)}`;
    let name = `${stem}.${ext}`;
    for (let i = 2; app.docs.some((d) => d.saveName === name || d.name === name); i++) name = `${stem} (${i}).${ext}`;
    app.ui.setBusy('스냅샷 여는 중…', -1);
    const res = await app.engine.adopt(name, snap.doc);
    // 받아들이는 사이 그만두었으면 스냅샷 탭을 열지 않고 워커 문서를 닫는다(469차 — 366차는 30ms 틈만 봄)
    if (ctx.signal?.aborted) {
      app.engine.closeDoc(res.docId);
      return;
    }
    app.addDocument(res, name, 0);
    const c = snap.counts;
    ctx.print(`스냅샷 "${ft(name)}"을(를) 열었습니다: 현재 도면에서만 ${c.current}개, 차이 없음 ${c.common}개, 비교 도면에서만 ${c.compare}개, 구름형 리비전 ${c.clouds}개. QSAVE나 SAVEAS로 저장하십시오.`);
  } catch (e) {
    ctx.print(`스냅샷을 만들지 못했습니다: ${errText(e)}`, 'err');
  } finally {
    app.ui.setBusy(null);
  }
}

async function step(app: App, ctx: CommandContext, s: CompareSession, d: number): Promise<void> {
  if (!s.sets.length) {
    ctx.print('변경 세트가 없습니다.');
    return;
  }
  if (s.st.space !== s.home || s.st.msVp) await app.setSpace(s.home);
  s.step(d);
  ctx.print(`변경 세트 ${s.current + 1}/${s.sets.length}`);
}

const ON_OFF: Keyword[] = [
  { key: 'ON', label: '켜기' },
  { key: 'OFF', label: '끄기' },
];

async function onOff(ctx: CommandContext, prompt: string, name: string): Promise<void> {
  const cur = Number(getCompareVar(name)) === 1;
  const r = await ctx.getPoint(`${prompt} [켜기(ON)/끄기(OFF)] <${cur ? '켜기' : '끄기'}>:`, { keywords: ON_OFF });
  if ('keyword' in r) setCompareVars({ [name]: r.keyword === 'ON' ? 1 : 0 });
}

async function choice(ctx: CommandContext, prompt: string, name: string, opts: { key: string; label: string; value: number }[]): Promise<void> {
  const cur = Number(getCompareVar(name));
  const def = opts.find((o) => o.value === cur)?.label ?? '';
  const r = await ctx.getPoint(`${prompt} [${opts.map((o) => `${o.label}(${o.key})`).join('/')}] <${def}>:`, { keywords: opts.map((o) => ({ key: o.key, label: o.label })) });
  if ('keyword' in r) setCompareVars({ [name]: opts.find((o) => o.key === r.keyword)!.value });
}

async function settingsPrompt(ctx: CommandContext): Promise<void> {
  const kws: Keyword[] = [
    { key: 'T', label: '문자' },
    { key: 'H', label: '해치' },
    { key: 'P', label: '특성' },
    { key: 'O', label: '허용 오차' },
    { key: 'R', label: '구름형 리비전' },
    { key: 'S', label: '쉐이프' },
    { key: 'M', label: '여백' },
    { key: 'F', label: '앞' },
  ];
  const r = await ctx.getPoint('설정 옵션 입력 [문자(T)/해치(H)/특성(P)/허용 오차(O)/구름형 리비전(R)/쉐이프(S)/여백(M)/앞(F)]:', { keywords: kws });
  if (!('keyword' in r)) return;
  switch (r.keyword) {
    case 'T':
      return onOff(ctx, '문자 비교', 'COMPARETEXT');
    case 'H':
      return onOff(ctx, '해치 비교', 'COMPAREHATCH');
    case 'P':
      return askCompareVar(ctx, 'COMPAREPROPS');
    case 'O':
      return askCompareVar(ctx, 'COMPARETOLERANCE');
    case 'R':
      return onOff(ctx, '구름형 리비전', 'COMPARESHOWRC');
    case 'S':
      return choice(ctx, '구름형 리비전 쉐이프', 'COMPARERCSHAPE', [
        { key: 'R', label: '직사각형', value: 0 },
        { key: 'P', label: '폴리곤', value: 1 },
      ]);
    case 'M':
      return askCompareVar(ctx, 'COMPARERCMARGIN');
    case 'F':
      return choice(ctx, '앞에 표시', 'COMPAREFRONT', [
        { key: 'C', label: '현재 도면', value: 1 },
        { key: 'O', label: '비교 도면', value: 2 },
      ]);
  }
}

/** 여러 도면 비교가 고른 앞 도면. COMPARE가 바로 이어 받는다 */
let given: { st: DocState; before: Pick<File, 'name' | 'size' | 'arrayBuffer'>; hatch: boolean; found: Found } | null = null;
/** 그 창에서 본 것: 바뀐 데가 있는 공간의 이름(모형이면 빈 글)과 곳의 수, 모형이 통째로 옮겨진 만큼 */
export interface Found {
  spaces: readonly { name: string; places: number }[];
  whole: CompareSource['whole'];
}

/** 이름이 같은 배치의 블록 열쇠를 두 도면에서 찾는다. 바뀐 데가 모형뿐이면 견줄 것을 고르지 않는다 */
function spacesIn(cur: CadDocument, cmp: CadDocument, { spaces }: Found): ComparedSpace[] | undefined {
  const at = (doc: CadDocument, name: string): string | undefined => ((l) => l && tableKey(l.blockName))(name ? doc.layouts.find((l) => tableKey(l.name) === tableKey(name) && tableKey(l.blockName) !== MODEL_SPACE) : { blockName: MODEL_SPACE });
  const list = spaces.flatMap(({ name, places }): ComparedSpace[] => {
    const [a, b] = [at(cur, name), at(cmp, name)];
    return a && b ? [{ cur: a, cmp: b, name, places }] : [];
  });
  return list.some((x) => x.name) ? list : undefined;
}

/** 열린 도면을 그 앞 판과 견주고 바뀐 것 목록까지 연다(여러 도면 비교 — 791차). 배치에서만 바뀌었으면 그 배치를 견준다(797차) */
export async function compareWith(app: App, st: DocState, before: Pick<File, 'name' | 'size' | 'arrayBuffer'>, hatch = false, found: Found = { spaces: [], whole: null }): Promise<void> {
  given = { st, before, hatch, found };
  await app.run('COMPARE');
  given = null;
  const s = activeCompare();
  if (s?.st !== st) return;
  show(app, s);
  await app.run('COMPARELIST');
}

export function registerCompareCommands(app: App): void {
  registerCompareVarCommands(app);

  // ------------------------------------------------------------- COMPARE
  app.register({
    name: 'COMPARE',
    title: '도면 비교',
    async run(ctx) {
      const st = app.active!;
      if (given?.st === st) {
        const { before, hatch, found } = given;
        const old = await sourceFromFile(app, ctx, before);
        const spaces = old && spacesIn(st.doc, old.doc, found);
        if (old) await startCompare(app, ctx, st, { ...old, before: true, hatch, whole: found.whole, ...(spaces ? { spaces } : {}) });
        return;
      }
      const others = app.docs.filter((d) => d !== st);
      let src: CompareSource | null = null;
      const browse = async () => {
        const f = await pickDrawingFile();
        return f ? sourceFromFile(app, ctx, f) : null;
      };
      if (others.length) {
        const c = await chooseDrawing(st, others);
        if (!c) return;
        src = c === 'browse' ? await browse() : sourceFromDoc(c);
      } else src = await browse();
      if (!src) return;
      if (!app.docs.includes(st)) {
        if (!src.open) app.engine.closeDoc(src.workerDocId);
        return;
      }
      if (app.active !== st) app.activate(st);
      await startCompare(app, ctx, st, src);
    },
  });

  // ------------------------------------------------------------- -COMPARE
  app.register({
    name: '-COMPARE',
    title: '도면 비교(명령행)',
    async run(ctx, arg) {
      const st = app.active!;
      const s = activeCompare();
      if (!s || s.st !== st) {
        let name = arg;
        if (name === undefined) {
          const r = await ctx.getPoint('비교할 도면 이름 입력 <찾아보기>:', { allowText: true, rawText: true, preferNumber: true });
          if ('enter' in r) name = '';
          else if ('text' in r) name = r.text;
          else return;
        }
        let src: CompareSource | null;
        if (!name.trim()) {
          const f = await pickDrawingFile();
          if (!f) return;
          src = await sourceFromFile(app, ctx, f);
        } else {
          const d = findOpen(app, st, name);
          if (!d) {
            ctx.print(`"${ft(name.trim())}" 도면이 열려 있지 않습니다. 열린 도면 이름을 입력하거나 Enter로 파일을 고르십시오.`, 'err');
            return;
          }
          src = sourceFromDoc(d);
        }
        if (src) await startCompare(app, ctx, st, src);
        return;
      }
      let opt = arg?.trim().toUpperCase();
      if (!opt) {
        const kws: Keyword[] = [
          { key: 'N', label: '다음' },
          { key: 'P', label: '이전' },
          { key: 'S', label: '설정' },
          { key: 'I', label: '가져오기' },
          { key: 'E', label: '내보내기' },
          { key: 'F', label: '정보' },
          { key: 'C', label: '닫기' },
        ];
        const r = await ctx.getPoint('옵션 입력 [다음(N)/이전(P)/설정(S)/가져오기(I)/내보내기(E)/정보(F)/닫기(C)] <다음>:', { keywords: kws });
        if ('enter' in r) opt = 'N';
        else if ('keyword' in r) opt = r.keyword;
        else return;
      }
      switch (opt) {
        case 'N':
          return step(app, ctx, s, 1);
        case 'P':
          return step(app, ctx, s, -1);
        case 'S':
          return settingsPrompt(ctx);
        case 'I':
          return compareImport(app, ctx);
        case 'E':
          return compareExport(app, ctx);
        case 'F':
          return compareInfo(app, ctx);
        case 'C':
          endCompare();
          ctx.print('도면 비교를 닫았습니다.');
          return;
        default:
          ctx.print('옵션이 올바르지 않습니다.', 'err');
      }
    },
  });

  app.register({
    name: 'COMPARELIST',
    title: '도면 비교의 바뀐 것 목록',
    async run(ctx, arg) {
      for (const f of otherLists) {
        const x = f();
        if (x) return x.slot.open(app, ctx, x.s, arg);
      }
      const s = need(app, ctx);
      if (s) await slot.open(app, ctx, s, arg);
    },
  });
  app.register({ name: 'COMPAREINFO', title: '도면 비교 정보', run: (ctx) => compareInfo(app, ctx) });
  app.register({ name: 'COMPAREIMPORT', title: '비교 도면의 객체 가져오기', run: (ctx) => compareImport(app, ctx) });
  app.register({ name: 'COMPAREEXPORT', title: '도면 비교 스냅샷 내보내기', run: (ctx) => compareExport(app, ctx) });
  app.register({
    name: 'COMPARECLOSE',
    title: '도면 비교 닫기',
    noDoc: true,
    run(ctx) {
      if (endCompare()) ctx.print('도면 비교를 닫았습니다.');
      else ctx.print('비교 중인 도면이 없습니다.');
    },
  });
}
