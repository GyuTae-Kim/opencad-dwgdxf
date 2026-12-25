/**
 * 도면 하나에서 내보내기 전에 볼 것들을 읽는다(여러 도면 점검 CHECKSET — 793차). 워커에서 돌고, 고치지 않는다. 다른 도면과 견주어야 아는 것(도면 번호, 찾지 못한 참조,
 * 표준에 없는 도면층)은 app/checkset.ts가 이 결과를 모아 정한다.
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
import { identity } from '../../geom/matrix';
import { isShxFont } from '../../text/layout';
import { replaceStacks } from '../../text/stack';
import { slotLines } from '../annot/textslots';
import type { TitleMap } from '../batch/drawntitle';
import { type TitleRow, readTitles } from '../batch/titles';
import { type Draw, drawn } from '../compare/diffsheet';
import { type Box, boxValid } from '../compare/sets';
import { type DimKindName, dimKindName, formatAngleValue, formatLinearValue, measureScale, showsMeasure } from '../dim/format';
import { measureVars } from '../dim/vars';
import { planView } from '../dim/viewlink';
import { blockDisplayName } from '../extract';
import { dimGeomMeasurement } from '../geom/dimmeasure';
import { type Affine, affMul } from '../geom/math';
import { entityBounds, insertionPoint } from '../geom/query';
import { isShown, placeOf } from '../nested';
import { isLayoutBlock } from '../session';
import { Twins } from '../twins';
import { insideViewport, vpScale } from '../viewtools/vpsync';
import { placeBox, placementMatrix } from '../viewtools/xcompare';
import { type Actual, judge } from './dimtext';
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
}
export interface TitleFact {
  row: TitleRow;
  spot: Spot;
  /** 칸(row.cells의 차례)마다 글이 놓인 자리. 정의의 상수처럼 자리가 없는 칸은 빠진다 */
  at: Box[];
}
export interface ViewFact extends Spot {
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
}

export interface DrawingFacts {
  dims: DimFact[];
  /** 글을 손으로 적은 치수의 수와, 그 가운데 수가 없어 견주지 못한 것 */
  typed: number;
  mute: number;
  titles: TitleFact[];
  views: ViewFact[];
  /** 배치마다 용지 밖으로 나간 객체들. whole = 통째로 밖에 있는 수 */
  outside: (Spot & { whole: number })[];
  /** 플롯 영역이 「배치」가 아니라 용지 밖을 보지 않은 배치의 이름 */
  loose: string[];
  /** 앞의 것과 꼭 같은 객체들, 도면층마다 */
  twins: (Spot & { on: string })[];
  /** 도면층 0에 그린 객체의 수, 공간마다 */
  zero: LayerFact[];
  /** 도면에 있는 도면층들. 0 · Defpoints · 외부 참조의 것은 뺀다 */
  layers: LayerFact[];
  refs: RefFact[];
  /** 글자에 쓴 SHX 글꼴 파일(소문자) */
  fonts: string[];
  /** 꺼지거나 동결한 도면층에 있어 보지 않은 객체 */
  hidden: number;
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

  const facts: DrawingFacts = { dims: [], typed: 0, mute: 0, titles: [], views: [], outside: [], loose: [], twins: [], zero: [], layers: [], refs: [], fonts: [], hidden };

  // --- 치수 -------------------------------------------------------------------
  const readDim = (d: DimensionEntity, vps: readonly ViewportEntity[], spot: () => Spot): void => {
    if (!d.text || showsMeasure(d.text)) return;
    const written = slotLines(d.text, 'dim');
    if (!written.trim()) return;
    facts.typed++;
    const a = actualOf(doc, d, vps);
    const verdict = a ? judge(slotLines(replaceStacks(d.text, (up, low, k) => (k === '^' ? `\u27e6${up}\u00a6${low}\u27e7` : ` ${up}/${low}`)), 'dim'), a.actual) : 'mute';
    if (verdict === 'mute') facts.mute++;
    if (verdict === 'off') facts.dims.push({ ...spot(), real: a!.text(written), written: written.replace(/\s*\n\s*/g, ' ').trim() });
  };
  for (const space of spaces) for (const e of shown.get(space)!) if (e.type === 'DIMENSION') readDim(e, views.get(space) ?? [], () => spotOf(space, [e]));
  for (const [key, home] of homes) {
    const def = doc.blocks.get(key)!;
    for (const e of def.entities) if (e.type === 'DIMENSION' && isShown(doc, e, true)) readDim(e, [], () => inner(home, def.name, [e]));
  }

  // --- 표제란 -----------------------------------------------------------------
  /** 글의 자리. 빈 칸은 글이 시작할 자리에 글자 세 개만큼 */
  const seat = (a: AttribEntity): Box => (a.text.trim() ? boxOf(a) : null) ?? { minX: a.insert.x, minY: a.insert.y, maxX: a.insert.x + 3 * (a.height || 2.5), maxY: a.insert.y + (a.height || 2.5) };
  const tops = new Map<string, [string, InsertEntity]>();
  for (const space of spaces) for (const e of shown.get(space)!) if (e.type === 'INSERT') tops.set(e.handle, [space, e]);
  for (const row of readTitles(doc, maps).rows) {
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

  // --- 뷰포트와 용지 -------------------------------------------------------------
  const model = new ModelViews(doc);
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
        locked: !!(v.flags & 0x4000),
        empty: ((s) => (s === null ? null : !s))(model.shows(v)),
        // 단위를 적지 않은 도면은 m로 그렸을 수도 있다
        scales: flat ? mms.flatMap((mm) => [unit.mm / (k * mm), ...(unit.given ? [] : [1000 / (k * mm)])]) : [],
      });
    }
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
    const same = new Map<string, Entity[]>();
    for (const e of twinsIn(doc, list)) {
      const had = same.get(e.layer);
      if (had) had.push(e);
      else same.set(e.layer, [e]);
    }
    for (const [on, es] of same) facts.twins.push({ ...spotOf(space, es), on });
    const zero = list.filter((e) => tableKey(e.layer) === '0');
    if (zero.length) facts.zero.push({ name: '0', n: zero.length, space, place: placeOf(space), handles: [], boxes: [], layer: '0' });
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
  facts.fonts = shxFonts(doc, [...spaces.flatMap((s) => shown.get(s)!), ...[...homes.keys()].flatMap((k) => doc.blocks.get(k)!.entities)]);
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
export function actualOf(doc: CadDocument, d: DimensionEntity, vps: readonly ViewportEntity[]): { actual: Actual; text: (written: string) => string } | null {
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
    return { actual: { kind: 'angle', values: [deg, ...own], mm: [], dec: steps, fraction: false, inches: false, round: 0, metric: false }, text: say(dec, (x) => formatAngleValue(rad, { unit, dec: x, zin: 2, dsep: 46 }).replace('\\U+00B0', '\u00b0')) };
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
  return { actual, text: say(dec, (x) => mark + formatLinearValue(values[0]!, { unit: lunit === 6 ? 2 : lunit, dec: x, zin: lunit === 3 || lunit === 4 ? 0 : 8, dsep: 46, frac: 2, tfac: 1 })) };
}

/** 앞의 것과 꼭 같은 객체들: 종류 · 도면층 · 색 · 선종류 · 선가중치와 모양이 같은 것. AutoCAD의 OVERKILL이 처음 설정으로 지우는 것과 같은 뜻이다 */
function twinsIn(doc: CadDocument, list: readonly Entity[]): Entity[] {
  const seen = new Twins();
  const m = identity();
  const id = seen.keep(m);
  const out: Entity[] = [];
  /** 모양의 길이 없는 것(글 · 치수 …)은 모든 값이 같은지 본다. 먼저 자리로 나눠 견줄 것을 줄인다 */
  const rest = new Map<string, Entity[]>();
  for (const e of list) {
    if (e.type === 'VIEWPORT') continue;
    const look = `${e.type}|${tableKey(e.layer)}|${e.color.aci}:${e.color.rgb ?? ''}|${tableKey(e.linetype)}|${e.lineweight}`;
    const more = e.type === 'INSERT' ? `|${tableKey(blockDisplayName(doc, e))}|${e.rowCount}:${e.columnCount}:${e.rowSpacing}:${e.columnSpacing}|${e.attribs.map((a) => `${a.tag}=${a.text}`).join('\n')}` : e.type === 'HATCH' ? `|${e.solid ? 'SOLID' : `${e.patternName}:${e.patternScale}:${e.patternAngle}`}` : '';
    const def = e.type === 'INSERT' ? doc.blocks.get(tableKey(e.block)) : undefined;
    const at = def ? placeOf(e as InsertEntity, def, m) : m;
    const had = seen.had(look + more, e, at, def ? seen.keep(at) : id, 0);
    if (had) out.push(e);
    if (had !== null) continue;
    const p = insertionPoint(e);
    const key = `${look}|${p ? `${p.x},${p.y}` : ''}`;
    const like = rest.get(key);
    if (!like) rest.set(key, [e]);
    else if (like.some((x) => bare(x) === bare(e))) out.push(e);
    else like.push(e);
  }
  return out;
}

/** 저마다 다른 이름표를 뺀 모든 값 */
const OWN = new Set(['handle', 'owner', 'xdict', 'reactors', 'xdata', 'dwgRaw', 'dxfRaw', 'graphics', 'block']);
const bare = (e: Entity): string => JSON.stringify(e, (k, v: unknown) => (OWN.has(k) ? undefined : ArrayBuffer.isView(v) ? Array.from(v as Uint8Array) : v));

/** 글자에 쓴 SHX 글꼴. 쓰지 않는 스타일의 것은 뺀다 */
function shxFonts(doc: CadDocument, list: readonly Entity[]): string[] {
  const styles = new Set<string>();
  const out = new Set<string>();
  const add = (name: string | undefined): void => {
    const f = name && fileName(name);
    if (f && isShxFont(f)) out.add(f.endsWith('.shx') ? f : `${f}.shx`);
  };
  const inline = (s: string | undefined): void => {
    for (const m of s?.matchAll(/\\F([^|;]+)/g) ?? []) for (const f of m[1]!.split(',')) add(f);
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
  }
  return [...out].sort();
}
