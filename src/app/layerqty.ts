/**
 * 도면층 물량표(LAYERQTY — 783차): 선의 개수와 길이, 해치의 개수와 넓이, 블록의 개수를 도면층마다 한 표로 보이고 CSV로 저장한다.
 * AutoCAD에 같은 명령이 없어 모두 정한 것이다. 셈은 edit/quantity.ts, 판은 layerqty-panel.ts
 *
 *  - 도면마다 표 하나. 명령을 부를 때 고른 객체가 있으면 그것만, 없으면 지금 공간을 센다. 배치 탭에서는 모형을 모형의 길이로 센다(축척이 다른 뷰포트가
 *    섞여도 값은 하나다). 배치의 종이에 그린 것은 범위에서 고른다
 *  - 도면을 고치거나 도면층을 끄면 다시 센다. 오래 걸리는 도면에서는 저절로 세지 않고 묵은 값이라고 알린다
 *  - 뺀 것(꺼진 도면층 · 숨긴 객체 · 길이가 없는 종류 · 잇지 않은 참조)과 두 번 든 것은 늘 말한다
 */
import { blockStamp } from '../core/blockstamp';
import { MODEL_SPACE, tableKey } from '../core/model';
import { colorKeyLabel } from '../edit/express/cdorder';
import { type ExtractResult, toCsv } from '../edit/extract';
import { boundsOf } from '../edit/geom/query';
import { plainFill } from '../edit/util/fill';
import { type LayerQty, type PlacedSheet, type Quantities, type Sheet, quantities } from '../edit/quantity';
import type { LayerState } from '../render/styles';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { type LateThing, lateLists } from './drawnlate';
import { drawnText } from './drawntext';
import { baseName, download } from './export';
import { ft } from './filetext';
import { uiFill, uiText } from './i18n-text';
import { TYPE_NAMES } from './inquiry';
import { LayerQtyPanel } from './layerqty-panel';
import type { XrefWhole } from './pick';
import { xrefOfDoc, xrefStamp } from './refs';
import { sliced } from './roomkeep';
import { type RoomUnits, areaTexts, exact, lengthTexts, rounded, toM, toM2, unitsOf } from './rooms';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';

/** model = 배치 탭에서 본 모형, space = 지금 공간, select = 고른 객체, view = 화면에 보이는 것 */
export type Scope = 'model' | 'space' | 'select' | 'view';
type Rect = readonly [number, number, number, number];

export interface Tally {
  st: DocState;
  scope: Scope;
  /** 센 공간 */
  space: string;
  picked: string[];
  /** 화면에 보이는 것을 셀 때의 화면 */
  rect: Rect | null;
  /** 고른 단위(코드). null이면 도면의 단위 */
  unit: number | null;
  sums: Quantities | null;
  /** 센 도면의 상태 */
  key: string;
  /** 지난번에 세는 데 걸린 시간 */
  ms: number;
  job: Promise<void> | null;
  /** 화면 밖으로 나간 객체 수 */
  over: number;
  /** 잇지 않은 외부 참조들의 이름 */
  unlinked: string[];
  /** 도면에 넣은 표 */
  table: { handle: string; word: Word } | null;
}
type Word = (ko: string) => string;

/** 두 번 든 것: 꼭 같은 것과, 일부만 겹친 선 */
type Twice = Pick<LayerQty, 'twins' | 'parts'>;
/** 셈한 법의 한 줄. out = 뺀 것, say = 명령행에도 적는다 */
interface Note {
  text: string;
  names?: string[];
  out?: boolean;
  say?: boolean;
}

export interface Total {
  n: number;
  len: number;
  hn: number;
  area: number;
  inN: number;
  inLen: number;
  inHn: number;
  inArea: number;
  bn: number;
}
export const totalOf = (l: readonly LayerQty[]): Total => {
  const t: Total = { n: 0, len: 0, hn: 0, area: 0, inN: 0, inLen: 0, inHn: 0, inArea: 0, bn: 0 };
  for (const q of l) {
    for (const g of q.groups) for (const k of ['n', 'len', 'hn', 'area', 'inN', 'inLen', 'inHn', 'inArea'] as const) t[k] += g[k];
    for (const b of q.blocks) t.bn += b.n;
  }
  return t;
};

/** 세는 사이 도면이 바뀌었다 */
class Moved extends Error {}
/** 표에 적는 낱말들. 도면에 넣을 때는 도면 글꼴로 그릴 수 있는 글로 옮긴다 */
const SHEET_WORDS = ['도면층 물량표', '도면층', '길이', '면적', '블록', '합계', '비고', '블록 안', '겹친 선 {0}개({1})', '겹친 해치 {0}개({1})', '겹친 블록 {0}개', '일부만 겹친 선 {0}곳({1})'];
/** 이보다 오래 걸린 도면은 고칠 때마다 저절로 다시 세지 않는다(ms) */
const SLOW = 400;

const stateOf = (l: LayerState | undefined): string => (l ? (l.hasRgb ? `rgb:${(l.rgb & 0xffffff).toString(16).padStart(6, '0').toUpperCase()}` : `aci:${Math.abs(l.aci) || 7}`) : 'aci:7');

export class LayerQuantities {
  private readonly tallies = new WeakMap<DocState, Tally>();
  readonly panel: LayerQtyPanel;

  constructor(readonly app: App) {
    this.panel = new LayerQtyPanel(this);
    app.edited.add(() => this.touch());
    app.activated.add(() => this.touch());
  }

  tally(st: DocState): Tally {
    let t = this.tallies.get(st);
    if (!t) this.tallies.set(st, (t = { st, scope: 'space', space: st.space, picked: [], rect: null, unit: null, sums: null, key: '', ms: 0, job: null, over: 0, unlinked: [], table: null }));
    return t;
  }

  get current(): Tally | null {
    const st = this.app.active;
    return (st && this.tallies.get(st)) ?? null;
  }

  units(t: Tally): RoomUnits {
    const u = unitsOf(t.st.units, t.unit, false);
    // 종이에 그린 것의 길이는 도면의 단위가 아니다
    return this.onPaper(t) ? { ...u, mm: null, abbr: '' } : u;
  }

  onPaper(t: Tally): boolean {
    return t.space !== MODEL_SPACE && !!t.st.layoutFor(t.space);
  }

  /** 지금 자리에서 고를 수 있는 범위 */
  scopes(st: DocState): Scope[] {
    return st.isModel ? (st.msVp ? ['space', 'select'] : ['space', 'select', 'view']) : ['model', 'space', 'select'];
  }

  setScope(t: Tally, scope: Scope): boolean {
    const { st } = t;
    const picked = scope === 'select' ? [...st.selection] : [];
    if (scope === 'select' && !picked.length) return false;
    [t.scope, t.space, t.picked, t.key] = [scope, scope === 'model' ? MODEL_SPACE : st.space, picked, ''];
    t.rect = scope === 'view' ? this.app.view.visibleWorld() : null;
    return true;
  }

  // --- 세기 -------------------------------------------------------------------

  private keyOf({ st }: Tally): string {
    return [st.gen, st.layerVersion, blockStamp(st.doc), st.hiddenVersion, xrefStamp()].join(' ');
  }

  stale(t: Tally): boolean {
    return !t.job && t.key !== this.keyOf(t);
  }

  /** 묵었으면 다시 센다. 세는 사이 또 바뀌면 처음부터 */
  async fresh(t: Tally): Promise<void> {
    while (t.key !== this.keyOf(t) && this.app.docs.includes(t.st)) await (t.job ??= this.count(t).finally(() => (t.job = null)));
    if (this.app.active === t.st) this.panel.render(t);
  }

  private async count(t: Tally): Promise<void> {
    const { app } = this;
    const { st, space } = t;
    const { doc } = st;
    const key = this.keyOf(t);
    t.key = '';
    this.panel.render(t, true);
    const began = performance.now();
    const pause = sliced(() => {});
    const rest = async (): Promise<void> => {
      if ((await pause()) && (this.keyOf(t) !== key || t.space !== space || !app.docs.includes(st))) throw new Moved();
    };
    const all = doc.blocks.get(space)?.entities ?? [];
    const picker = app.pickerFor(st, space);
    let some: Set<string> | null = null;
    let over = 0;
    if (t.scope === 'select') some = new Set(t.picked);
    else if (t.rect && picker) {
      const [x0, y0, x1, y1] = t.rect;
      some = new Set(picker.touching([t.rect]));
      const own = [...some].map((h) => doc.entityIndex.get(h)).filter((e) => !!e);
      for (const [i, e] of own.entries()) {
        if (!(i & 63)) await rest();
        const b = boundsOf([e], doc);
        if (b && (b.minX < x0 || b.maxX > x1 || b.minY < y0 || b.maxY > y1)) over++;
      }
    }
    const top: Sheet = { doc, state: (k) => st.layers.get(k), color: (k) => stateOf(st.layers.get(k)), linetype: (k) => doc.layers.get(k)?.linetype ?? 'Continuous', named: (k) => k, block: 'aci:7' };
    const refs = picker?.xrefs?.through?.(new Set()) ?? picker?.xrefs;
    const sheets = new Map<string, PlacedSheet[]>();
    const placed = (h: string): PlacedSheet[] => {
      let l = sheets.get(h);
      if (!l) sheets.set(h, (l = (refs?.whole?.(h) ?? []).map(sheetOf)));
      return l;
    };
    try {
      const sums = await quantities({ sheet: top, entities: some ? all.filter((e) => some.has(e.handle)) : all, hides: (h) => st.hiddenObjects.has(h), placed, rest });
      if (this.keyOf(t) !== key || t.space !== space) return;
      const names = sums.xrefs.filter((x) => !xrefOfDoc(x.doc, x.key)).map((x) => x.doc.blocks.get(x.key)?.name ?? x.key);
      [t.sums, t.over, t.unlinked, t.key, t.ms] = [sums, over, [...new Set(names)], key, performance.now() - began];
    } catch (e) {
      if (!(e instanceof Moved)) throw e;
    }
  }

  /** 도면이나 보는 도면이 바뀐 뒤 */
  touch(): void {
    const t = this.current;
    if (!t || !this.panel.wanted(t)) {
      this.panel.hide();
      return;
    }
    if (this.stale(t) && t.ms < SLOW) void this.fresh(t);
    else this.panel.show(t);
  }

  // --- 글 ---------------------------------------------------------------------

  layerName(t: Tally, key: string): string {
    const own = t.st.doc.layers.get(key)?.name;
    if (own) return own;
    // 도면에 적히지 않은 참조의 도면층: 이름은 참조 도면의 것
    const at = key.lastIndexOf('|');
    const l = at < 0 ? undefined : [...(t.sums?.xrefs ?? [])].map((x) => xrefOfDoc(x.doc, x.key)?.doc.layers.get(key.slice(at + 1))?.name).find(Boolean);
    return l ? key.slice(0, at + 1) + l : key;
  }

  ltypeName = (t: Tally, key: string): string => t.st.doc.linetypes.get(key)?.name ?? (key === 'CONTINUOUS' ? 'Continuous' : key);

  /** 겹친 것: 줄 하나의 글들 */
  twinTexts(t: Tally, { twins: w, parts: p }: Twice, word = uiFill as (tpl: string, ...v: string[]) => string): string[] {
    const u = this.units(t);
    return [
      ...(w.n ? [word('겹친 선 {0}개({1})', String(w.n), lengthTexts(w.len, u)[0]!)] : []),
      ...(w.hn ? [word('겹친 해치 {0}개({1})', String(w.hn), areaTexts(w.area, u)[0]!)] : []),
      ...(w.bn ? [word('겹친 블록 {0}개', String(w.bn))] : []),
      ...(p.n ? [word('일부만 겹친 선 {0}곳({1})', String(p.n), lengthTexts(p.len, u)[0]!)] : []),
    ];
  }

  twins(t: Tally): Twice {
    const twins: Twice['twins'] = { n: 0, len: 0, hn: 0, area: 0, bn: 0, handles: [] };
    const parts: Twice['parts'] = { n: 0, len: 0, handles: [] };
    // 블록 참조 하나가 여러 도면층의 겹친 선을 담을 수 있다
    const held = new Set<string>();
    for (const { twins: w, parts: p } of t.sums?.layers ?? []) {
      for (const k of ['n', 'len', 'hn', 'area', 'bn'] as const) twins[k] += w[k];
      for (const h of w.handles) twins.handles.push(h);
      parts.n += p.n;
      parts.len += p.len;
      for (const h of p.handles) held.add(h);
    }
    parts.handles = [...held];
    return { twins, parts };
  }

  /** 뺀 것과 셈한 법: 글과, 그 뒤에 적을 도면의 이름들 */
  notes(t: Tally): Note[] {
    const q = t.sums;
    if (!q) return [];
    const list: Note[] = [];
    const sum = (m: Map<string, number>): number => [...m.values()].reduce((a, b) => a + b, 0);
    if (q.off.size) list.push({ out: true, text: uiFill('꺼지거나 동결된 도면층 {0}개의 객체 {1}개를 뺐습니다.', String(q.off.size), String(sum(q.off))), names: [...q.off.keys()].map((k) => this.layerName(t, k)) });
    if (q.hidden) list.push({ out: true, text: uiFill('숨긴 객체 {0}개를 뺐습니다.', String(q.hidden)) });
    if (q.skipped.size) list.push({ out: true, text: `${uiFill('길이나 넓이를 세지 않는 객체 {0}개를 뺐습니다.', String(sum(q.skipped)))} ${[...q.skipped].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${uiText(TYPE_NAMES[k] ?? k)} ${n}`).join(', ')}` });
    if (t.unlinked.length) list.push({ out: true, text: uiFill('잇지 않은 외부 참조 {0}개는 세지 못했습니다.', String(t.unlinked.length)), names: t.unlinked });
    if (q.clipped) list.push({ text: uiFill('자르기한 참조 {0}개는 잘려 나간 부분까지 셌습니다.', String(q.clipped)) });
    if (t.over) list.push({ text: uiFill('화면 밖으로 나간 객체 {0}개는 온 값으로 셌습니다.', String(t.over)) });
    if (q.mlines) list.push({ text: uiFill('여러 줄 {0}개는 지나간 길 하나의 길이로 셌습니다.', String(q.mlines)) });
    if (t.scope === 'model') list.push({ text: uiText('모형에 그린 길이입니다. 배치의 종이에 그린 것은 범위에서 고르십시오.') });
    else if (this.onPaper(t)) list.push({ text: uiText('종이에 그린 길이입니다. 뷰포트로 보이는 모형은 범위에서 고르십시오.') });
    if (q.layers.some((l) => l.groups.some((g) => g.inN || g.inHn))) list.push({ text: uiText('블록 안의 선과 해치도 놓인 크기로 셌습니다.') });
    if (!q.deep) list.push({ text: uiText('객체가 많아 블록 안의 겹친 것은 찾지 않았습니다.') });
    list.push(q.lean ? { say: true, text: uiText('메모리가 모자라 일부만 겹친 선은 찾지 못했습니다.') } : { text: uiText('겹친 것은 같은 도면층에서 찾습니다. 일부만 겹친 것은 선 · 폴리선 · 호 · 원에서만 찾습니다. 이웃한 닫힌 도형이 함께 쓰는 변은 셈하지 않습니다.') });
    return list;
  }

  // --- 내보내기 ----------------------------------------------------------------

  csv(t: Tally): ExtractResult {
    const u = this.units(t);
    const metric = u.mm !== null && u.mm !== 1000;
    const own = u.mm === 1000 ? 'm' : u.abbr;
    const head = (ko: string, unit: string): string => uiText(ko) + (unit ? ` (${unit})` : '');
    const lens = (v: number): string[] => [exact(v), ...(metric ? [exact(toM(v, u)!)] : [])];
    const areas = (v: number): string[] => [exact(v), ...(metric ? [exact(toM2(v, u)!)] : [])];
    const lenHead = (ko: string): string[] => [head(ko, own), ...(metric ? [head(ko, 'm')] : [])];
    const none = (n: number): string[] => Array<string>(n).fill('');
    const w = metric ? 2 : 1;
    const row = (kind: string, names: string[], v: Omit<Total, 'bn'> | null, bn: string, note = ''): string[] => [uiText(kind), ...names, ...(v ? [String(v.n), ...lens(v.len), String(v.hn), ...areas(v.area)] : none(2 + 2 * w)), bn, ...(v ? [String(v.inN), ...lens(v.inLen), String(v.inHn), ...areas(v.inArea)] : none(2 + 2 * w)), note];
    const layers = t.sums?.layers ?? [];
    return {
      columns: [uiText('구분'), uiText('도면층'), uiText('색상'), uiText('선종류'), uiText('블록'), uiText('선 개수'), ...lenHead('선 길이'), uiText('해치 개수'), head('해치 면적', own && `${own}²`), ...(metric ? [head('해치 면적', 'm²')] : []), uiText('블록 개수'), uiText('블록 안 선 개수'), ...lenHead('블록 안 선 길이'), uiText('블록 안 해치 개수'), head('블록 안 해치 면적', own && `${own}²`), ...(metric ? [head('블록 안 해치 면적', 'm²')] : []), uiText('비고')],
      rows: [
        ...layers.flatMap((l) => {
          const sum = totalOf([l]);
          const name = this.layerName(t, l.key);
          return [
            row('도면층', [name, '', '', ''], sum, String(sum.bn), this.twinTexts(t, l).join(' / ')),
            ...l.groups.map((g) => row('색 · 선종류', [name, colorKeyLabel(g.color, uiText), this.ltypeName(t, g.ltype), ''], g, '')),
            ...l.blocks.map((b) => row('블록', [name, '', '', b.name], null, String(b.n))),
          ];
        }),
        row('합계', ['', '', '', ''], totalOf(layers), String(totalOf(layers).bn), [...this.twinTexts(t, this.twins(t)), ...this.notes(t).map((n) => n.text + (n.names ? ` ${n.names.join(', ')}` : ''))].join(' / ')),
      ],
    };
  }

  saveCsv(t: Tally): void {
    download(new Blob([toCsv(this.csv(t))], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_도면층물량표.csv', baseName(t.st.saveName)));
  }

  // --- 도면에 넣는 표(784차) -----------------------------------------------------

  /** 제목 · 머리글 · 도면층마다의 줄 · 합계. 비고에는 이름 있는 블록 안의 것과 두 번 든 것을 적는다 */
  sheet(t: Tally, word: Word): string[][] {
    const u = this.units(t);
    const none = u.mm === null;
    const fill = (tpl: string, ...v: string[]): string => plainFill(word(tpl), ...v);
    const [len, area] = [(v: number) => (none ? lengthTexts(v, u)[0]! : rounded(toM(v, u)!)), (v: number) => (none ? areaTexts(v, u)[0]! : rounded(toM2(v, u)!))];
    const row = (name: string, v: Total, w: Twice): string[] => [
      name,
      v.n ? len(v.len) : '',
      v.hn ? area(v.area) : '',
      v.bn ? String(v.bn) : '',
      [...(v.inN || v.inHn ? [`${word('블록 안')} ${[...(v.inN ? [lengthTexts(v.inLen, u)[0]!] : []), ...(v.inHn ? [areaTexts(v.inArea, u)[0]!] : [])].join(' · ')}`] : []), ...this.twinTexts(t, w, fill)].join(' / '),
    ];
    const layers = t.sums?.layers ?? [];
    const head = [word('도면층'), `${word('길이')}${none ? '' : ' (m)'}`, `${word('면적')}${none ? '' : ' (m²)'}`, word('블록'), word('비고')];
    const rows = [...layers.map((l) => row(this.layerName(t, l.key), totalOf([l]), l)), row(word('합계'), totalOf(layers), this.twins(t))];
    const all = [head.map((_, i) => (i ? '' : word('도면층 물량표'))), head, ...rows];
    // 적을 것이 없으면 비고의 열을 두지 않는다
    return rows.some((r) => r[4]) ? all : all.map((r) => r.slice(0, 4));
  }

  /** 도면의 글자 높이: 그 공간의 글자들의 가운뎃값, 없으면 도면 크기의 150분의 1 */
  private textHeight({ st }: Tally): number {
    const b = st.scenes.get(st.space)?.bounds;
    return middleTextHeight(st.doc.blocks.get(st.space)?.entities ?? []) || (b && b.maxX >= b.minX ? Math.max(b.maxX - b.minX, b.maxY - b.minY) / 150 : 0);
  }

  async insertTable(t: Tally, ctx: CommandContext): Promise<void> {
    const { app } = this;
    const { st } = t;
    const word = await drawnText(app, SHEET_WORDS);
    const handle = await placeTable(app, st, ctx, 'LAYERQTY', this.textHeight(t), async (picked) => {
      if (picked) await this.fresh(t);
      return app.active === st && !ctx.signal?.aborted && t.sums?.layers.length ? this.sheet(t, word) : null;
    });
    if (!handle) return;
    t.table = { handle, word };
    // 넣은 표는 값을 바꾸지 않는다: 오래 걸리는 도면을 묵었다고 하지 않는다
    if (t.ms >= SLOW && !t.job) t.key = this.keyOf(t);
    this.panel.render(t);
    ctx.print(`도면층 ${t.sums!.layers.length}개의 물량표를 넣었습니다.`);
  }

  /** 인쇄하기 전에: 넣은 물량표가 지금 도면과 다른지(804차) */
  async late(st: DocState): Promise<LateThing[]> {
    const t = this.tallies.get(st);
    if (!t?.table || !t.sums) return [];
    await this.app.ensureScene(st, t.space);
    await this.fresh(t);
    return this.outdated(t) ? [{ text: uiText('도면과 다른 도면층 물량표'), fix: (ctx) => this.update(t, ctx) }] : [];
  }
  /** 도면에 넣은 표가 지금 값과 다른지 */
  outdated(t: Tally): boolean {
    return !!t.table && !!t.sums && tableDiffers(t.st.doc, placedTable(t.st.doc, t.table.handle), () => this.sheet(t, t.table!.word));
  }

  /** 넣은 표를 지금 값에 맞춘다(한 번에 되돌려진다) */
  update(t: Tally, ctx: CommandContext): void {
    const { st } = t;
    const old = this.outdated(t) ? placedTable(st.doc, t.table!.handle) : null;
    const ops = old ? refitOps(this.app, st, old, this.sheet(t, t.table!.word)) : [];
    if (ops.length) st.session.commit({ label: 'LAYERQTY', ops, group: ctx.group });
    if (t.ms >= SLOW && !t.job) t.key = this.keyOf(t);
    this.panel.render(t);
    ctx.print(ops.length ? '넣은 표를 지금 값에 맞췄습니다.' : '고칠 것이 없습니다.');
  }

  /** 명령행에 남길 줄 */
  report(t: Tally, ctx: CommandContext): void {
    const layers = t.sums?.layers ?? [];
    const v = totalOf(layers);
    const u = this.units(t);
    if (!layers.length) ctx.print('셀 선 · 해치 · 블록이 없습니다.', 'err');
    else ctx.print(uiFill('도면층 {0}개: 선 {1}개 {2}, 해치 {3}개 {4}, 블록 {5}개', String(layers.length), String(v.n), lengthTexts(v.len, u)[0]!, String(v.hn), areaTexts(v.area, u)[0]!, String(v.bn)), 'res');
    const { twins, parts } = this.twins(t);
    const same = this.twinTexts(t, { twins, parts: { ...parts, n: 0 } });
    if (same.length) ctx.print(`${uiText('같은 자리에 두 번 그린 것이 있어 값에 두 번 들었습니다.')} ${same.join(', ')}`, 'res');
    if (parts.n) ctx.print(`${uiText('한 줄 위에서 일부만 겹친 선이 있어 겹친 길이가 두 번 들었습니다.')} ${this.twinTexts(t, { twins: { ...twins, n: 0, hn: 0, bn: 0 }, parts }).join(', ')}`, 'res');
    for (const n of this.notes(t)) if (n.out || n.say) ctx.print(n.text + (n.names ? ` ${ft(n.names.join(', '))}` : ''));
  }
}

function sheetOf(x: XrefWhole): PlacedSheet {
  const { doc, layers, block, named, m, clipped } = x;
  const { rgb, aci, hasRgb } = block;
  return {
    m,
    clipped,
    entities: doc.blocks.get(MODEL_SPACE)?.entities ?? [],
    sheet: { doc, state: (k) => layers.get(k), color: (k) => stateOf(layers.get(k)), linetype: (k) => doc.layers.get(k)?.linetype ?? 'Continuous', named: (k) => tableKey(named(k)), block: stateOf({ rgb, aci, hasRgb } as LayerState) },
  };
}

const made = new WeakMap<App, LayerQuantities>();
lateLists.add(async (app, st) => (await made.get(app)?.late(st)) ?? []);
export function quantitiesOf(app: App): LayerQuantities {
  let q = made.get(app);
  if (!q) made.set(app, (q = new LayerQuantities(app)));
  return q;
}

/** LAYERQTY: 도면층마다의 물량을 세어 표로 보인다. arg는 센 뒤에 할 일이다(판의 단추도 부른다): C CSV, T 도면에 표로 넣기, S 넣은 표 맞추기 */
export async function layerQty(app: App, ctx: CommandContext, arg?: string): Promise<void> {
  const st = app.active;
  // 조각을 받는 사이 도면을 닫았다
  if (!st) return;
  await app.edits.flush(st);
  if (ctx.signal?.aborted || app.active !== st) return;
  const all = quantitiesOf(app);
  const t = all.tally(st);
  const want = arg?.trim().toUpperCase().slice(0, 1);
  const draws = (want === 'T' || want === 'S') && !app.viewOnly;
  if (draws && st.blockEdit) {
    ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
    return;
  }
  // 판의 단추는 판에 보이는 표를 넣는다: 범위를 새로 정하지 않는다
  const same = draws && !!t.sums && all.panel.wanted(t);
  if (!same && !all.setScope(t, 'select')) all.setScope(t, all.scopes(st)[0]!);
  all.panel.show(t);
  await all.fresh(t);
  if (ctx.signal?.aborted || app.active !== st || !t.sums) return;
  if (!same) all.report(t, ctx);
  if (draws && want === 'S') all.update(t, ctx);
  else if (draws) {
    if (t.sums.layers.length) await all.insertTable(t, ctx);
    else if (same) ctx.print('셀 선 · 해치 · 블록이 없습니다.', 'err');
  } else if (want === 'C' && t.sums.layers.length) {
    all.saveCsv(t);
    ctx.print('CSV 파일을 내려받았습니다.');
  }
}
