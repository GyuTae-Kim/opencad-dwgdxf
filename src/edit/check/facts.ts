/**
 * 도면 하나에서 내보내기 전에 볼 것들을 읽는다(여러 도면 점검 CHECKSET — 793차). 워커에서 돌고, 고치지 않는다. 다른 도면과 견주어야 아는 것(도면 번호, 찾지 못한 참조,
 * 표준에 없는 도면층)은 app/checkset.ts가 이 결과를 모아 정한다. 어떻게 고칠 수 있는지(799차 — remedy.ts)도 함께 적어, 고치기 전에 앞뒤를 보일 수 있게 한다.
 *
 * AutoCAD의 Batch Standards Checker와 CHECKSTANDARDS는 도면층 · 선종류 · 문자와 치수 스타일을 표준 파일과 견줄 뿐이다. 여기의 것은 모두 정한 것이다.
 *  - 꺼지거나 동결한 도면층의 것은 보지 않고 몇 개인지만 센다. 외부 참조 안은 그 파일을 넣어야 본다
 *  - 블록 정의 안의 것은 치수와 표제란만 보고, 정의마다 한 번 말한다. 자리는 그 블록이 처음 놓인 데다
 *  - 일의 양: 객체를 몇 번 훑는다. 뷰포트마다 모형을 한 번 더 본다(viewed.ts)
 */
import type { AttribEntity, CadDocument, DimensionEntity, Entity, InsertEntity, Layout, ViewportEntity } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { INSUNITS_NAMES, unitSettings } from '../../core/units';
import { layoutViewports, paperInfo } from '../../app/paperinfo';
import { latePoints } from '../../app/pointbook';
import { isShxFont } from '../../text/layout';
import { replaceStacks } from '../../text/stack';
import { applyOverrides } from '../annot/override';
import { slotLines } from '../annot/textslots';
import type { TitleMap } from '../batch/drawntitle';
import type { NeedRef } from '../batch/pack';
import { behind } from '../batch/through';
import { type TitleRow, readTitles } from '../batch/titles';
import { type Draw, drawn } from '../compare/diffsheet';
import { type Box, boxValid } from '../compare/sets';
import { type DimKindName, dimKindName, formatAngleValue, formatLinearValue, measureScale, roundTo, showsMeasure } from '../dim/format';
import { measureVars } from '../dim/vars';
import { planView } from '../dim/viewlink';
import { dimGeomMeasurement } from '../geom/dimmeasure';
import { type Affine, affMul } from '../geom/math';
import { entityBounds } from '../geom/query';
import { isShown } from '../nested';
import { isLayoutBlock } from '../session';
import { oneLine } from '../util/oneline';
import { insideViewport, vpScale } from '../viewtools/vpsync';
import { placeBox, placementMatrix } from '../viewtools/xcompare';
import { type CrossFacts, readCross } from './crossread';
import { type ChainDim, type SumWhy, chainSums } from './dimchain';
import { type Actual, judge, saidValue } from './dimtext';
import { dropPlan, twinGroups } from './doubles';
import type { Hold, LayerLook } from './looks';
import { modelUnits, paperGaps, paperInk } from './paperdims';
import { type DimRemedy, annoGaps, dimRemedy, layerLooks, unusedOf } from './remedy';
import { ModelViews } from './viewed';

/** 도면에서의 자리 */
export interface Spot {
  /** 배치 블록의 열쇠 */
  space: string;
  /** 배치 이름. 모형은 빈 글 */
  place: string;
  /** 고를 최상위 객체들 */
  handles: string[];
  /** 그 상자들. 잴 수 없는 것은 빠진다 */
  boxes: Box[];
  /** 이 도면층의 객체 모두(handles 대신) */
  layer?: string;
  /** 블록 정의 안의 것이면 그 블록 */
  block?: string;
}

export interface DimFact extends Spot {
  /** 실제 값과 적힌 글 */
  real: string;
  written: string;
  /** 치수의 핸들. 블록 안의 치수면 handles의 것과 다르다 */
  at: string;
  /** 도면층 */
  on: string;
  /** to = 글과 함께 맞출 DIMLFAC(배율도 뷰포트의 축척에 맞지 않는 배치 치수 — 804차) */
  fix: (DimRemedy & { to?: number }) | { hold: Hold };
}
/** 뷰포트 너머의 모형을 쟀는데 값이 모형의 길이가 아닌 배치의 치수(803차) */
export interface PaperFact extends Spot {
  on: string;
  /** 치수의 핸들 */
  at: string;
  /** 지금 보이는 글과 맞춘 뒤 보일 글 */
  was: string;
  shows: string;
}
/** 똑같이 겹쳐 그린 것들. handles = 묶음마다 첫째를 뺀 것 */
export interface TwinFact extends Spot {
  on: string;
  /** 지워도 되는 것과, 그대로 둘 것의 까닭 */
  drop: string[];
  hold: Hold[];
}
/** 주석 축척이 제 축척과 다른 뷰포트 */
export interface AnnoFact extends Spot {
  on: string;
  from: string;
  /** 맞출 축척의 이름. 목록에 없으면 빈 글 */
  to: string;
  /** 뷰포트의 축척(분모) */
  scale: number;
  hold?: Hold;
}
/** 이어진 치수의 합과 전체 치수가 다른 것(810차): 자리는 전체 치수가 앞이고 이어진 치수들이 뒤다 */
export interface SumFact extends Spot {
  sum: string;
  whole: string;
  why: SumWhy;
  /** 이어진 치수의 수와, 그 가운데(전체까지) 저절로 보일 값과 다르게 적은 것의 수 */
  n: number;
  typed: number;
}
/** 도면을 고친 뒤 맞추지 않은 것(804차): 점이 옮겨졌거나 없어진 번호, 지금 도면과 다른 좌표표 */
export interface LateFact extends Spot {
  what: 'labels' | 'table';
}
export interface TitleFact {
  row: TitleRow;
  spot: Spot;
  /** 칸(row.cells의 차례)마다 글이 놓인 자리. 정의의 상수처럼 자리가 없는 칸은 빠진다 */
  at: Box[];
}
export interface ViewFact extends Spot {
  /** 도면층 */
  on: string;
  locked: boolean;
  /** 보이는 것이 없음. 알 수 없으면 null */
  empty: boolean | null;
  /** 축척의 분모(1/100이면 100). 첫째가 종이에서의 축척이고 나머지도 맞는 것으로 본다. 입체로 본 뷰포트는 빈 목록 */
  scales: number[];
}
export interface RefFact extends Spot {
  kind: 'xref' | 'image' | 'pdf';
  /** 도면에 적힌 경로 */
  path: string;
  /** 파일 이름(소문자) */
  file: string;
}
export interface LayerFact extends Spot {
  name: string;
  n: number;
  /** 든 객체들의 지문: 하나라도 들고 나면 달라진다 */
  sum?: string;
}

export interface DrawingFacts {
  /** 파일의 지문($FINGERPRINTGUID): 고쳐 저장해도 그대로다. 없으면 빈 글 */
  id: string;
  dims: DimFact[];
  papers: PaperFact[];
  sums: SumFact[];
  late: LateFact[];
  /** 글을 손으로 적은 치수의 수와, 그 가운데 수가 없어 견주지 못한 것 */
  typed: number;
  mute: number;
  titles: TitleFact[];
  /** 외부 참조들과, 표제란을 알려면 풀어 보아야 하는 것의 열쇠(edit/batch/through.ts — 800차) */
  links?: NeedRef[];
  veiled?: string[];
  views: ViewFact[];
  /** 배치마다 용지 밖으로 나간 객체들. whole = 통째로 밖에 있는 수 */
  outside: (Spot & { whole: number })[];
  /** 플롯 영역이 「배치」가 아니라 용지 밖을 보지 않은 배치의 이름 */
  loose: string[];
  /** 앞의 것과 꼭 같은 객체들, 도면층마다 */
  twins: TwinFact[];
  /** 도면층 0과 Defpoints에 그린 객체의 수, 공간마다 */
  zero: LayerFact[];
  defp: LayerFact[];
  /** 도면에 있는 도면층들. 0 · Defpoints · 외부 참조의 것은 뺀다 */
  layers: LayerFact[];
  refs: RefFact[];
  /** 글자에 쓴 SHX 글꼴 파일(소문자) */
  fonts: string[];
  /** 그 가운데 큰 글꼴로 쓴 것 */
  big: string[];
  /** 도면층들의 정의와 상태. 0과 Defpoints도 든다 */
  looks: LayerLook[];
  /** 객체가 없는 도면층과 쓰지 않는 블록의 이름 */
  unused: { layers: string[]; /** 그 블록을 지워야 비는 도면층 */ inner: string[]; blocks: string[] };
  annos: AnnoFact[];
  /** 도면 단위($INSUNITS) */
  unit: number;
  /** 꺼지거나 동결한 도면층에 있어 보지 않은 객체 */
  hidden: number;
  /** 다른 도면과 견줄 것(809차): 부호와 참조 기호, 일람표와 도면 목록, 상세의 제목 */
  cross: CrossFacts;
}

/** 블록 정의가 처음 놓인 자리 */
interface Home {
  space: string;
  place: string;
  top: string;
  m: Affine;
}

const fileName = (path: string): string => path.replace(/^.*[\\/]/, '').trim().toLowerCase();
const DEFPOINTS = 'DEFPOINTS';

/** 용지 밖으로 나간 것을 볼 배치: 플롯 영역이 「배치」이고 용지가 정해진 것 */
const onPaper = (l: Layout): boolean => l.plot.plotType === 5 && l.plot.paperWidth > 0 && l.plot.paperHeight > 0;
/** 글자의 상자를 재려고 글꼴을 받아야 하는지 */
export const needsFonts = (doc: CadDocument): boolean => doc.layouts.some((l) => tableKey(l.blockName) !== MODEL_SPACE && onPaper(l));

/** draw = 화면과 같은 글꼴로 그리는 것. 용지 밖으로 나간 것은 그린 상자로 잰다 */
export function readFacts(doc: CadDocument, draw?: Draw, maps?: readonly TitleMap[]): DrawingFacts {
  const tabs = [...doc.layouts].sort((a, b) => a.tabOrder - b.tabOrder);
  const spaces = [...new Set([MODEL_SPACE, ...tabs.map((l) => tableKey(l.blockName))])].filter((k) => doc.blocks.has(k));
  const layouts = new Map(tabs.map((l) => [tableKey(l.blockName), l]));
  const placeOf = (space: string): string => (space === MODEL_SPACE ? '' : (layouts.get(space)?.name ?? space));
  const boxOf = (e: Entity): Box | null => {
    try {
      const b = entityBounds(e, doc);
      return b && [b.minX, b.minY, b.maxX, b.maxY].every(Number.isFinite) ? b : null;
    } catch {
      return null;
    }
  };
  const spotOf = (space: string, list: readonly Entity[]): Spot => ({ space, place: placeOf(space), handles: list.map((e) => e.handle), boxes: list.flatMap((e) => boxOf(e) ?? []) });

  const shown = new Map<string, Entity[]>();
  let hidden = 0;
  const mains = new Set<Entity>();
  const views = new Map<string, ViewportEntity[]>();
  for (const space of spaces) {
    const all = doc.blocks.get(space)!.entities;
    const layout = layouts.get(space);
    if (space !== MODEL_SPACE && layout) {
      views.set(space, layoutViewports(doc, layout));
      // 용지 전체를 나타내는 뷰포트는 그린 것이 아니다
      const vps = all.filter((e) => e.type === 'VIEWPORT') as ViewportEntity[];
      const main = vps.find((v) => v.id === 1) ?? vps.find((v) => v.handle === layout.viewport) ?? vps[0];
      if (main) mains.add(main);
    }
    const list = all.filter((e) => !mains.has(e) && isShown(doc, e));
    hidden += all.length - list.length - (all.some((e) => mains.has(e)) ? 1 : 0);
    shown.set(space, list);
  }

  // 화면에 나오는 블록 정의마다 처음 놓인 자리. 외부 참조 안은 보지 않는다
  const homes = new Map<string, Home>();
  const queue: [readonly Entity[], Home | null, string][] = spaces.map((s) => [shown.get(s)!, null, s]);
  for (const [list, from, space] of queue)
    for (const e of list) {
      if (e.type !== 'INSERT') continue;
      const key = tableKey(e.block);
      const def = doc.blocks.get(key);
      if (!def || homes.has(key) || def.flags & 20 || isLayoutBlock(key)) continue;
      const own = placementMatrix(def.basePoint, e);
      const home: Home = from ? { ...from, m: affMul(from.m, own) } : { space, place: placeOf(space), top: e.handle, m: own };
      homes.set(key, home);
      queue.push([def.entities.filter((x) => isShown(doc, x, true)), home, space]);
    }
  /** 블록 안의 객체의 자리 */
  const inner = (home: Home, block: string, list: readonly Entity[]): Spot => ({ space: home.space, place: home.place, handles: [home.top], boxes: list.flatMap((e) => ((b) => (b ? [placeBox(b, home.m)] : []))(boxOf(e))), block });

  const facts: DrawingFacts = { id: fileMark(doc), dims: [], papers: [], sums: [], late: [], typed: 0, mute: 0, titles: [], views: [], outside: [], loose: [], twins: [], zero: [], defp: [], layers: [], refs: [], fonts: [], big: [], looks: [...layerLooks(doc).values()], unused: unusedOf(doc), annos: [], unit: unitSettings(doc).insunits, hidden, cross: { sheets: [], tags: [], tables: [], heads: [], notes: [] } };

  // --- 치수 -------------------------------------------------------------------
  const model = new ModelViews(doc);
  let known: ReturnType<typeof modelUnits> | null = null;
  const units = (): ReturnType<typeof modelUnits> => (known ??= modelUnits(doc));
  /** 글도 틀리고 배율도 뷰포트의 축척에 맞지 않는 배치 치수(804차): 배율을 맞춘 뒤의 글로 되돌린다 */
  const bothWrong = (d: DimensionEntity, space: string): DimFact['fix'] => {
    const list = new Set(shown.get(space)!);
    const g = paperGaps(doc, (views.get(space) ?? []).filter((v) => list.has(v)), [{ ...d, text: '' }], model, paperInk(doc, space), units())[0];
    const after = g && applyOverrides(d, { 144: g.to });
    const a = after && actualOf(doc, after, views.get(space)!);
    const r = a ? dimRemedy(doc, after, a) : { hold: 'paper' as const };
    return 'hold' in r ? r : { ...r, to: g!.to };
  };
  const readDim = (d: DimensionEntity, vps: readonly ViewportEntity[], spot: () => Spot): void => {
    if (!d.text || showsMeasure(d.text)) return;
    const written = slotLines(d.text, 'dim');
    if (!written.trim()) return;
    facts.typed++;
    const a = actualOf(doc, d, vps);
    const verdict = a ? judge(slotLines(replaceStacks(d.text, (up, low, k) => (k === '^' ? `\u27e6${up}\u00a6${low}\u27e7` : ` ${up}/${low}`)), 'dim'), a.actual) : 'mute';
    if (verdict === 'mute') facts.mute++;
    if (verdict !== 'off') return;
    const at = spot();
    const fix = dimRemedy(doc, d, a!);
    facts.dims.push({ ...at, real: a!.text(written), written: oneLine(written).trim(), at: d.handle, on: d.layer, fix: 'hold' in fix && fix.hold === 'paper' && vps.length ? bothWrong(d, at.space) : fix });
  };
  for (const space of spaces) for (const e of shown.get(space)!) if (e.type === 'DIMENSION') readDim(e, views.get(space) ?? [], () => spotOf(space, [e]));
  for (const [key, home] of homes) {
    const def = doc.blocks.get(key)!;
    for (const e of def.entities) if (e.type === 'DIMENSION' && isShown(doc, e, true)) readDim(e, [], () => inner(home, def.name, [e]));
  }

  // --- 이어진 치수의 합 --------------------------------------------------------------
  const addUp = (list: readonly Entity[], vps: readonly ViewportEntity[], spot: (l: DimensionEntity[]) => Spot): void => {
    const own = list.flatMap((e) => {
      if (e.type !== 'DIMENSION' || dimKindName(e) !== 'linear') return [];
      const a = actualOf(doc, e, vps);
      const long = dimGeomMeasurement(e);
      if (!a || !(long > 0)) return [];
      const { dec, fraction, round } = a.actual;
      const step = Math.max(fraction ? 2 ** -dec : 10 ** -dec, round);
      const r = measureVars(doc, e);
      const [v, written] = [a.value, showsMeasure(e.text) ? '' : slotLines(e.text, 'dim')];
      const dir = (e.dimType & 7) === 1 ? Math.atan2(e.defPoint3.y - e.defPoint2.y, e.defPoint3.x - e.defPoint2.x) : e.rotation;
      const fine = round > 0 ? Math.round(v / round) * round : v;
      return [{ e, a, x: { p: e.defPoint2, q: e.defPoint3, at: e.defPoint, dir, h: n(r.DIMTXT, 0) * n(r.DIMSCALE, 1), k: v / long, shown: fraction ? Math.round(fine * 2 ** dec) / 2 ** dec : roundTo(fine, dec), step, ...(written.trim() ? { typed: saidValue(written, a.actual) } : {}) } satisfies ChainDim }];
    });
    for (const f of chainSums(own.map((o) => o.x)).found) {
      const whole = own[f.whole]!;
      const text = whole.x.typed ?? whole.x.shown;
      const [sum, all] = whole.a.pair(f.sum, text);
      facts.sums.push({ ...spot([whole.e, ...f.parts.map((i) => own[i]!.e)]), sum, whole: all, why: f.why, n: f.parts.length, typed: f.typed.length });
    }
  };
  for (const space of spaces) addUp(shown.get(space)!, views.get(space) ?? [], (l) => spotOf(space, l));
  for (const [key, home] of homes) ((def) => addUp(def.entities.filter((e) => e.type === 'DIMENSION' && isShown(doc, e, true)), [], (l) => inner(home, def.name, l)))(doc.blocks.get(key)!);

  // --- 점 번호와 좌표표 ------------------------------------------------------------
  const { labels, tables } = latePoints({ doc, gen: 0 });
  if (labels.length) facts.late.push({ ...spotOf(MODEL_SPACE, labels), what: 'labels' });
  const spaceOf = new Map(tables.length ? spaces.flatMap((s) => shown.get(s)!.map((e) => [e, s] as const)) : []);
  for (const e of tables) facts.late.push({ ...spotOf(spaceOf.get(e) ?? MODEL_SPACE, [e]), what: 'table' });

  // --- 표제란 -----------------------------------------------------------------
  /** 글의 자리. 빈 칸은 글이 시작할 자리에 글자 세 개만큼 */
  const seat = (a: AttribEntity): Box => (a.text.trim() ? boxOf(a) : null) ?? { minX: a.insert.x, minY: a.insert.y, maxX: a.insert.x + 3 * (a.height || 2.5), maxY: a.insert.y + (a.height || 2.5) };
  const tops = new Map<string, [string, InsertEntity]>();
  for (const space of spaces) for (const e of shown.get(space)!) if (e.type === 'INSERT') tops.set(e.handle, [space, e]);
  const { rows } = readTitles(doc, maps);
  Object.assign(facts, behind(doc, rows));
  for (const row of rows) {
    if (row.drawn) {
      const { space, handles, box, boxes } = row.drawn;
      facts.titles.push({ row, spot: { space, place: row.place, handles, boxes: [box] }, at: boxes });
      continue;
    }
    const top = tops.get(row.handle);
    if (top) {
      facts.titles.push({ row, spot: spotOf(top[0], [top[1]]), at: top[1].attribs.map(seat) });
      continue;
    }
    const home = row.inBlock ? homes.get(tableKey(row.place)) : undefined;
    const e = home && doc.blocks.get(tableKey(row.place))!.entities.find((x) => x.handle === row.handle);
    if (e?.type === 'INSERT' && isShown(doc, e, true)) facts.titles.push({ row, spot: inner(home!, row.place, [e]), at: e.attribs.map((a) => placeBox(seat(a), home!.m)) });
  }

  facts.cross = readCross(doc, rows);

  // --- 뷰포트와 용지 -------------------------------------------------------------
  const unit = drawingMm(doc);
  for (const [space, vps] of views) {
    const layout = layouts.get(space)!;
    const paper = paperInfo(layout, null);
    const base = layout.plot.paperUnits === 0 ? 25.4 : 1;
    const list = new Set(shown.get(space)!);
    for (const v of vps) {
      if (!list.has(v)) continue;
      const k = vpScale(v);
      const flat = planView(v) && k > 0;
      const mms = [...new Set([base, paper.mmPerUnit])];
      facts.views.push({
        ...spotOf(space, [v]),
        boxes: [rectOf(v)],
        on: v.layer,
        locked: !!(v.flags & 0x4000),
        empty: ((s) => (s === null ? null : !s))(model.shows(v)),
        // 단위를 적지 않은 도면은 m로 그렸을 수도 있다
        scales: flat ? mms.flatMap((mm) => [unit.mm / (k * mm), ...(unit.given ? [] : [1000 / (k * mm)])]) : [],
      });
    }
    const own = shown.get(space)!.filter((e): e is DimensionEntity => e.type === 'DIMENSION');
    if (own.length) for (const g of paperGaps(doc, vps.filter((v) => list.has(v)), own, model, paperInk(doc, space), units())) facts.papers.push({ ...spotOf(space, [g.d]), on: g.d.layer, at: g.d.handle, was: g.was, shows: g.shows });
    for (const g of annoGaps(doc, space, vps.filter((v) => list.has(v)))) facts.annos.push({ ...spotOf(space, [g.vp]), boxes: [rectOf(g.vp)], on: g.vp.layer, from: g.from, to: g.to?.name ?? '', scale: unit.mm / (vpScale(g.vp) * paper.mmPerUnit), ...(g.hold ? { hold: g.hold } : {}) });
    if (!onPaper(layout)) {
      // 플롯 영역이 범위면 그린 것이 모두 나온다
      if (layout.plot.plotType !== 1) facts.loose.push(layout.name);
      continue;
    }
    const slack = 1 / paper.mmPerUnit;
    const out: Entity[] = [];
    const boxes: Box[] = [];
    let whole = 0;
    const scene = draw ? drawn(doc, space, draw).boxes : null;
    const drawnBox = (e: Entity): Box | null => {
      const i = scene ? scene.indexOf(e.handle) : -1;
      const b = i < 0 ? undefined : scene!.at(i);
      return b && boxValid(b) ? { minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY } : boxOf(e);
    };
    for (const e of shown.get(space)!) {
      const layer = doc.layers.get(tableKey(e.layer));
      if (layer?.plot === false || tableKey(e.layer) === DEFPOINTS) continue;
      const b = e.type === 'VIEWPORT' ? rectOf(e) : drawnBox(e);
      if (!b || (b.minX >= paper.minX - slack && b.minY >= paper.minY - slack && b.maxX <= paper.maxX + slack && b.maxY <= paper.maxY + slack)) continue;
      out.push(e);
      boxes.push(b);
      if (b.maxX <= paper.minX || b.maxY <= paper.minY || b.minX >= paper.maxX || b.minY >= paper.maxY) whole++;
    }
    if (out.length) facts.outside.push({ space, place: layout.name, handles: out.map((e) => e.handle), boxes, whole });
  }

  // --- 겹친 것과 도면층 -----------------------------------------------------------
  const layers = new Map<string, LayerFact>();
  for (const [key, l] of doc.layers) if (key !== '0' && key !== DEFPOINTS && !key.includes('|') && !(l.flags & 16)) layers.set(key, { name: l.name, n: 0, space: MODEL_SPACE, place: '', handles: [], boxes: [], layer: l.name });
  const where = new Map<string, Map<string, number>>();
  for (const space of spaces) {
    const list = shown.get(space)!;
    const groups = twinGroups(doc, list);
    const plan = dropPlan(doc, space, groups);
    const extra = new Set(groups.flatMap((g) => g.slice(1)));
    const same = new Map<string, Entity[]>();
    for (const e of list) {
      if (!extra.has(e)) continue;
      const had = same.get(e.layer);
      if (had) had.push(e);
      else same.set(e.layer, [e]);
    }
    for (const [on, es] of same) facts.twins.push({ ...spotOf(space, es), on, drop: plan.drop.flatMap((e) => (e.layer === on ? [e.handle] : [])), hold: plan.hold.flatMap((x) => (x.e.layer === on ? [x.why] : [])) });
    for (const [key, to] of [['0', facts.zero], [DEFPOINTS, facts.defp]] as const) {
      const own = list.filter((e) => tableKey(e.layer) === key);
      if (own.length) to.push({ name: own[0]!.layer, n: own.length, space, place: placeOf(space), handles: [], boxes: [], layer: own[0]!.layer, sum: sumOf(own.map((e) => e.handle)) });
    }
    for (const e of doc.blocks.get(space)!.entities) {
      if (mains.has(e)) continue;
      const key = tableKey(e.layer);
      let at = where.get(key);
      if (!at) where.set(key, (at = new Map()));
      at.set(space, (at.get(space) ?? 0) + 1);
    }
  }
  for (const [key, l] of layers) {
    const at = [...(where.get(key) ?? [])].sort((a, b) => b[1] - a[1]);
    l.n = at.reduce((n, [, k]) => n + k, 0);
    // 가장 많이 든 공간으로 간다
    if (at[0]) [l.space, l.place] = [at[0][0], placeOf(at[0][0])];
    facts.layers.push(l);
  }

  // --- 다른 파일 ----------------------------------------------------------------
  const none = (): Spot => ({ space: MODEL_SPACE, place: '', handles: [], boxes: [] });
  const first = (test: (e: Entity) => boolean): Spot => {
    for (const space of spaces) {
      const e = shown.get(space)!.find(test);
      if (e) return spotOf(space, [e]);
    }
    return none();
  };
  for (const o of doc.objects.values()) {
    if (o.type !== 'IMAGEDEF' && o.type !== 'PDFDEFINITION') continue;
    const path = String((o as { fileName?: string }).fileName ?? '');
    const file = fileName(path);
    const kind = o.type === 'IMAGEDEF' ? 'image' : 'pdf';
    if (file && !facts.refs.some((r) => r.kind === kind && r.file === file)) facts.refs.push({ ...first((e) => (e.type === 'IMAGE' && e.imageDef === o.handle) || (e.type === 'PDFUNDERLAY' && (e as { definition?: string }).definition === o.handle)), kind, path, file });
  }
  for (const [key, b] of doc.blocks) {
    if (!(b.flags & 4) || key.includes('|')) continue;
    const path = b.xrefPath || `${b.name}.dwg`;
    const file = fileName(path);
    facts.refs.push({ ...first((e) => e.type === 'INSERT' && tableKey(e.block) === key), kind: 'xref', path, file: /\.[a-z]{3}$/.test(file) ? file : `${file}.dwg` });
  }
  [facts.fonts, facts.big] = shxFonts(doc, [...spaces.flatMap((s) => shown.get(s)!), ...[...homes.keys()].flatMap((k) => doc.blocks.get(k)!.entities)]);
  return facts;
}

const rectOf = (v: ViewportEntity): Box => ({ minX: v.center.x - v.width / 2, minY: v.center.y - v.height / 2, maxX: v.center.x + v.width / 2, maxY: v.center.y + v.height / 2 });

/** 도면 단위 하나의 mm. given = 파일에 적힌 것 */
function drawingMm(doc: CadDocument): { mm: number; given: boolean } {
  const { insunits, measurement } = unitSettings(doc);
  const mm = INSUNITS_NAMES[insunits]?.mm;
  return mm ? { mm, given: true } : { mm: measurement === 0 ? 25.4 : 1, given: false };
}

const n = (v: number | string | undefined, d: number): number => ((x) => (v !== undefined && v !== '' && Number.isFinite(x) ? x : d))(Number(v));

/** 치수의 실제 값과, 그것을 적는 글. 잴 수 없으면 null */
export function actualOf(doc: CadDocument, d: DimensionEntity, vps: readonly ViewportEntity[]): { actual: Actual; text: (written: string) => string; /** 치수가 저절로 보이는 값 */ value: number; /** 정의점으로 잰 것 */ measured: boolean; /** 두 값을 이 치수의 꼴로. 같아 보이면 자릿수를 늘린다 */ pair: (a: number, b: number) => [string, string] } | null {
  const kind: DimKindName = dimKindName(d);
  const r = measureVars(doc, d);
  const stored = Number.isFinite(d.measurement) ? d.measurement : NaN;
  const g = dimGeomMeasurement(d);
  /** 적힌 글과 같아 보이지 않을 만큼 자릿수를 늘려 적는다 */
  const say = (from: number, show: (dec: number) => string) => (written: string): string => {
    let s = show(from);
    for (let dec = from + 1; dec <= 8 && written.replace(/,/g, '').includes(s); dec++) s = show(dec);
    return s;
  };
  if (kind === 'angular') {
    const rad = Number.isFinite(g) ? g : stored;
    if (!Number.isFinite(rad)) return null;
    const [unit, dec] = [n(r.DIMAUNIT, 0), ((x) => (x < 0 ? n(r.DIMDEC, 0) : x))(n(r.DIMADEC, 0))];
    const deg = (rad * 180) / Math.PI;
    const own = unit === 2 ? [(rad * 200) / Math.PI] : unit === 3 ? [rad] : [];
    // 도 · 분 · 초로 적는 각의 자릿수는 1 ~ 2가 분, 3부터 초다
    const steps = unit === 1 ? Math.log10(dec <= 0 ? 1 : dec <= 2 ? 60 : 3600) : dec;
    return { actual: { kind: 'angle', values: [deg, ...own], mm: [], dec: steps, fraction: false, inches: false, round: 0, metric: false }, value: deg, measured: Number.isFinite(g), pair: (x, y) => [String(x), String(y)], text: say(dec, (x) => formatAngleValue(rad, { unit, dec: x, zin: 2, dsep: 46 }).replace('\\U+00B0', '\u00b0')) };
  }
  const v = Number.isFinite(g) ? g * measureScale(r, kind) : stored;
  if (!Number.isFinite(v)) return null;
  const { mm } = drawingMm(doc);
  const { insunits, measurement } = unitSettings(doc);
  const values = [v];
  const k = measureScale(r, kind);
  // m로 그린 도면을 DIMLFAC로 mm로 적기도 한다: 그때는 보이는 값이 그대로 mm다
  const lengths = [...(k !== 1 && mm !== 1 ? [v] : []), v * mm, ...(Number.isFinite(g) ? [g * mm] : [])];
  if (vps.length) {
    // 배치의 치수: 축척을 맞추지 않은 것(DIMLFAC 1)이 뷰포트 위에 있으면 모형의 길이가 실제 값이다
    const pts = kind === 'linear' ? [d.defPoint2, d.defPoint3] : kind === 'ordinate' ? [d.defPoint2] : [d.defPoint, d.defPoint4];
    const on = vps.filter((x) => planView(x) && vpScale(x) > 0 && pts.every((p) => insideViewport(x, p))).sort((a, b) => a.width * a.height - b.width * b.height)[0];
    if (on && Number.isFinite(g) && Math.abs(k - 1) < 1e-9) {
      values.unshift(g / vpScale(on));
      lengths.unshift((g / vpScale(on)) * mm);
    }
    if (Number.isFinite(stored)) values.push(stored);
  }
  const [lunit, dec] = [n(r.DIMLUNIT, 2), Math.max(0, Math.min(8, n(r.DIMDEC, 4)))];
  const inches = lunit === 3 || lunit === 4 || insunits === 1 || (!insunits && measurement === 0);
  const actual: Actual = {
    kind: kind === 'radius' || kind === 'diameter' ? kind : 'length',
    values,
    mm: lunit === 3 || lunit === 4 ? [v * 25.4] : lengths,
    dec,
    fraction: lunit === 4 || lunit === 5,
    inches,
    round: n(r.DIMRND, 0),
    metric: !inches && [0, 4, 5, 6, 14].includes(insunits),
    ...(n(r.DIMALT, 0) ? { alt: { value: values[0]! * n(r.DIMALTF, 25.4), dec: n(r.DIMALTD, 2) } } : {}),
  };
  const mark = kind === 'radius' ? 'R' : kind === 'diameter' ? '\u2205' : '';
  const show = (x: number, d: number): string => mark + formatLinearValue(x, { unit: lunit === 6 ? 2 : lunit, dec: d, zin: lunit === 3 || lunit === 4 ? 0 : 8, dsep: 46, frac: 2, tfac: 1 });
  const pair = (x: number, y: number): [string, string] => {
    let d = dec;
    while (d < 8 && show(x, d) === show(y, d)) d++;
    return [show(x, d), show(y, d)];
  };
  return { actual, value: v, measured: Number.isFinite(g), pair, text: say(dec, (x) => show(values[0]!, x)) };
}

/** 핸들들의 지문(차례와 상관없이) */
const sumOf = (list: readonly string[]): string => ((h) => `${list.length}:${h[0]!.toString(36)}.${h[1]!.toString(36)}`)([...list].sort().reduce(([a, b], x) => [...x].reduce(([p, q], c) => [Math.imul(p! ^ c.charCodeAt(0), 0x01000193) >>> 0, (Math.imul(q!, 31) + c.charCodeAt(0)) >>> 0], [a! ^ 7, b! + 1]), [0x811c9dc5, 17]));
/** 파일의 지문. 비었거나 0뿐이면 없는 것이다 */
const fileMark = (doc: CadDocument): string => ((v) => (typeof v === 'string' && /[1-9A-F]/i.test(v) ? v.trim().toUpperCase() : ''))(doc.header.get('$FINGERPRINTGUID'));

/** 글자에 쓴 SHX 글꼴. 쓰지 않는 스타일의 것은 뺀다 */
function shxFonts(doc: CadDocument, list: readonly Entity[]): [string[], string[]] {
  const styles = new Set<string>();
  const out = new Set<string>();
  const big = new Set<string>();
  const add = (name: string | undefined, to = out): void => {
    const f = shxFile(name);
    if (f) to.add(f);
  };
  const inline = (s: string | undefined): void => {
    for (const m of s?.matchAll(/\\F([^|;]+)/g) ?? []) m[1]!.split(',').forEach((f, i) => (add(f), i && add(f, big)));
  };
  for (const e of list) {
    if (e.type === 'TEXT' || e.type === 'MTEXT') styles.add(tableKey(e.style));
    if (e.type === 'MTEXT') inline(e.text);
    if (e.type === 'INSERT') for (const a of e.attribs) styles.add(tableKey(a.style));
    if (e.type === 'DIMENSION') styles.add(tableKey(String(measureVars(doc, e).DIMTXSTY || 'Standard')));
  }
  for (const k of styles) {
    const s = doc.textStyles.get(k);
    if (!s) continue;
    if (!s.fontFamily) add(s.font);
    add(s.bigFont);
    add(s.bigFont, big);
  }
  return [[...out].sort(), [...big].sort()];
}
/** SHX 글꼴 파일의 이름(소문자). SHX가 아니면 빈 글 */
export const shxFile = (name: string | undefined): string => ((f) => (f && isShxFont(f) ? (f.endsWith('.shx') ? f : `${f}.shx`) : ''))(name && fileName(name));
