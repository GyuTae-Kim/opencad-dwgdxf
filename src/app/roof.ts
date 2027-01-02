/**
 * 지붕 물량(ROOFQTY — 827차)의 차례: 지붕 평면의 선과 물매를 읽어 면마다의 기운 넓이, 마루 · 추녀 · 골 · 처마 · 박공의 기운 길이, 재료마다의 장수를 표와 파일로 낸다. 셈은 edit/roof, 판은 roof-ui.ts
 * 이미 있는 것과 겹치지 않는 데: 방 면적표와 슬래브는 평면의 넓이이고, 지반(TERRAIN)은 점과 등고선의 높이로 세모를 잇는다. 지붕은 물매에서 면을 세운다. 선을 읽는 것(planink)과 면을 나누는 것(wallqty/faces)은 그것들과 함께 쓴다. AutoCAD에 같은 명령이 없어 모두 정한 것이다
 *  - 물매 · 처마 높이 · 겹치는 폭 · 버리는 몫은 사람이 넣는다. 도면에 적힌 물매와 화살표는 읽어 보이기만 하고, 사람이 쓰겠다고 해야 쓴다
 *  - 모르는 면과 선은 합에 넣지 않고 수를 말한다. 빗물이 얼마나 흐르는지, 어느 기준에 맞는지는 말하지 않는다
 *  - 도면은 표를 넣을 때만 바뀐다. 넣은 값은 표에 적어 둔다
 */
import { leaderVertices } from '../core/flat3';
import { type CadDocument, type Entity, MODEL_SPACE, type Vec2, entityDefaults, tableKey } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import type { Line } from '../edit/frame/plan';
import { inRing } from '../edit/light/calc';
import { isAxisName } from '../edit/plandim/axes';
import { placeOf } from '../edit/nested';
import { isPlanMark } from '../edit/plandim/mark';
import { fixed } from '../edit/points/frame';
import { arrowsIn } from '../edit/roof/arrow';
import { type Name, type Roof, type RoofRead, type Run, type Stuff, cornersOf, readRoof, stuffCount } from '../edit/roof/calc';
import { type Fold, type Rim, type Stuck, foldsOf } from '../edit/roof/draft';
import { ROOF_APP, type RoofCfg, cfgOf, readTableMark, tableMark } from '../edit/roof/mark';
import { isHoleWord, pitchIn, pitchOf } from '../edit/roof/words';
import { far, mid, toSeg, unit } from '../edit/runs/plane';
import type { EditOp } from '../edit/session';
import type { ExtractResult } from '../edit/extract';
import { isEditableTable } from '../edit/table/entity';
import { boundsOf } from '../edit/wallqty/faces';
import { type Mat, applyXY, identity } from '../geom/matrix';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { currentProps } from './draw';
import { type LateThing, lateLists } from './drawnlate';
import { sheetWord } from './drawntext';
import type { Rect } from './endless';
import { fileGet, filePut } from './filekeep';
import { uiText } from './i18n-text';
import { type LayersNow, seenLayer } from './pick';
import { type LayerPick, layersOf } from './plandim';
import { inkOf } from './planink';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';
import { chordsOf } from './slab';

export const KEY = 'opencad.roof.v1';
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];
type Word = (ko: string) => string;
const nameKey = (n: string): string => n.normalize('NFKC').toUpperCase();
const isRoofLayer = (n: string): boolean => /지붕|마루|추녀|처마|박공|ROOF|RIDGE|EAVE|VALLEY|屋根|屋面|棟|軒|DACH|(?:^|[^A-Z])(?:RF|HIPS?)(?![A-Z])/.test(nameKey(n)) && !/TEXT|TXT|DIM|NOTE|HATCH|HTCH|문자|글|치수|주석|해치|무늬|기호/.test(nameKey(n));
const NOT_EDGE = /TEXT|TXT|(?:^|[^A-Z])DIM|ANNO|MARK|SYM|TAG|NOTE|글|문자|치수|부호|기호|주석|HATCH|HTCH|해치|가구|FURN|DOOR|WINDOW|창호|COLUMN|기둥|文字|寸法|标注|標注/;

/** 지붕의 도면층을 이름으로 찾지 못했을 때 모든 선을 보는 수 */
const PLAIN = 3000;
const round = (v: number, k: number): number => Math.round(v * k + 1e-6) / k;
export interface Totals {
  /** 표의 줄에 적힌 자릿수로 끝맺은 것들의 합(m²): 사람이 더해도 같게. 평면 넓이는 물매를 몰라도 안다 */
  plan: number;
  area: number;
  /** 이보다 많다: 모르는 면이나 안쪽 고리가 있다 */
  least: boolean;
  /** 이름마다의 선: 수, 평면 길이와 기운 길이(m). 하나하나는 표에 적지 않으므로 합을 한 번만 끝맺는다 */
  lines: { name: Name; n: number; plan: number; long: number }[];
  /** 선의 합이 이보다 많다 */
  short: boolean;
}

/** 둘레만 그린 지붕 하나(828차): 변들(own = 사람이 정한 것)과, 셈한 선이나 풀지 못한 까닭. lack = 물매를 모르거나 평평함 · 처마가 없음 */
export interface Draft {
  rims: (Rim & { own?: RoofCfg['rims'][number] })[];
  lack: 'pitch' | 'eave' | null;
  folds: Fold[];
  stuck: Stuck | null;
}

export class RoofQty {
  cfg: RoofCfg;
  drafts: Draft[] = [];
  mm: number | null = null;
  layers: LayerPick[] = [];
  read: RoofRead = { faces: [], runs: [], dark: [], loose: [], flat: 0 };
  /** 도면에서 물매로 읽은 글과 화살표의 수 */
  seen = { pitches: 0, arrows: 0 };
  /** 고른 선 가운데 지워진 것 */
  gone = 0;
  private gen = -1;
  private table: string | null = null;

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const own = this.placed();
    const kept = fileGet(KEY, st);
    this.cfg = kept ? cfgOf(kept) : ((own && readTableMark(own)) ?? cfgOf(null));
  }
  private placed(): Entity | undefined {
    const t = this.table ? this.st.doc.entityIndex.get(this.table) : undefined;
    if (t) return t;
    for (const [space, b] of this.st.doc.blocks) if (/^\*(MODEL|PAPER)_SPACE/i.test(space)) for (const e of b.entities) if (e.xdata && readTableMark(e)) return ((this.table = e.handle), e);
    return undefined;
  }
  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  get k(): number {
    return this.mm ?? 1;
  }
  set(to: Partial<RoofCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    this.load();
  }
  to = (p: Vec2): Vec2 => ({ x: p.x * this.k, y: p.y * this.k });
  back = (p: Vec2): Vec2 => ({ x: p.x / this.k, y: p.y / this.k });
  get roofs(): Roof[] {
    return this.read.faces.filter((f) => f.no > 0);
  }

  /** 도면을 읽고 센다. 모형의 그림이 없으면 거짓 */
  load(): boolean {
    const { app, st, cfg } = this;
    const { doc } = st;
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker) return false;
    this.gen = st.gen;
    this.mm = INSUNITS_NAMES[unitSettings(doc).insunits]?.mm ?? (cfg.mm || null);
    const { k, to } = this;
    const ink = inkOf(doc, picker, EVERY, k, (e) => isEditableTable(e) || isPlanMark(e), true);
    this.layers = layersOf(ink).filter((l) => !isAxisName(l.key));
    const known = cfg.layers?.filter((l) => this.layers.some((x) => x.key === l)) ?? [];
    const plain = this.layers.filter((l) => !NOT_EDGE.test(nameKey(l.key)));
    // 이름으로 짐작하지 못하면 작은 도면에서만 모든 선을 본다: 평면도까지 든 도면에서는 사람이 고른다
    const named = this.layers.filter((l) => isRoofLayer(l.key));
    const guess = named.length ? named : ink.strokes.length > PLAIN ? [] : plain.length ? plain : this.layers;
    const on = new Set(known.length ? known : guess.map((l) => l.key));
    const picks = new Set(cfg.picks.filter((h) => doc.entityIndex.has(h)));
    this.gone = cfg.picks.length - picks.size;
    for (const l of this.layers) l.wall = !picks.size && on.has(l.key);
    const takes = (x: { layer: string; on?: readonly string[] | null }): boolean => (picks.size ? !!x.on?.[0] && picks.has(x.on[0]) : on.has(x.layer));

    // --- 화살표와 글 --------------------------------------------------------------------------
    const own = ink.strokes.filter(takes);
    const box = boundsOf([...own.flatMap((s) => [s.a, s.b]), ...ink.bends.filter(takes).flatMap((b) => [b.a, b.b])]);
    const inBox = (p: Vec2): boolean => p.x >= box.minX && p.x <= box.maxX && p.y >= box.minY && p.y <= box.maxY;
    const sticks = ink.strokes.filter((s) => inBox(s.a) && inBox(s.b)).map((s) => ({ a: to(s.a), b: to(s.b), s }));
    const drawn = arrowsIn(sticks, [...ink.fills.map((f) => f.ring), ...solidsIn(doc, picker.layers)].map((r) => r.map(to)));
    const shafts = new Set(drawn.flatMap((a) => a.own.map((x) => x.s)));
    const leads = (doc.blocks.get(MODEL_SPACE)?.entities ?? []).flatMap((e) => (e.type === 'LEADER' && !e.annotation ? ((v) => (v.length > 1 ? [{ a: to(v.at(-1)!), b: to(v[0]!), h: e.handle }] : []))(leaderVertices(e)) : []));
    const arrows = [...drawn.map(({ a, b, own }) => ({ a, b, h: own[0]!.s.on?.[0] ?? '' })), ...leads];
    const words = ink.labels.filter((l) => inBox(l.c) || l.tips?.some(inBox)).map((l) => ({ l, p: to(l.tips?.[0] ?? l.c), got: pitchIn(l.lines ?? [l.text]), hole: (l.lines ?? [l.text]).some(isHoleWord) }));
    this.seen = { pitches: words.filter((w) => w.got).length, arrows: arrows.length };

    const lines = own.filter((s) => !shafts.has(s)).map((s): Line => ({ a: to(s.a), b: to(s.b), layer: s.layer, on: s.on?.join('/') ?? null }));
    const bows = ink.bends.filter(takes).flatMap((b) => chordsOf(b).map(([p, q]): Line => ({ a: to(p), b: to(q), layer: b.layer, on: b.on?.join('/') ?? null })));
    this.read = readRoof({
      lines: [...lines, ...bows],
      pitches: words.flatMap((w) => (w.got ? [{ p: w.p, ...w.got, h: w.l.top ?? '' }] : [])),
      holes: words.flatMap((w) => (w.hole ? [{ p: w.p, h: w.l.h * k }] : [])),
      notes: words.flatMap((w) => (w.got || w.hole ? [] : [to(w.l.c)])),
      arrows, trust: cfg.trust, uphill: cfg.uphill,
      g: pitchOf(cfg.pitch), eave: cfg.eave,
      hands: cfg.faces.map((f) => ({ p: to(f), ...(f.pitch ? { g: pitchOf(f.pitch)! } : {}), ...(f.dir === undefined ? {} : { dir: (f.dir * Math.PI) / 180 }), ...(f.eave === undefined ? {} : { eave: f.eave }), ...(f.use ? { use: f.use } : {}) })),
      named: cfg.edges.map((e) => ({ p: to(e), name: e.name })),
      rims: cfg.rims.map((x) => ({ a: to(x), b: to({ x: x.x2, y: x.y2 }), ...(x.gable ? { gable: true as const } : { g: pitchOf(x.pitch!)! }) })),
    });
    this.drafts = cfg.draft ? this.outlines() : [];
    return true;
  }

  // --- 둘레만 그린 지붕(828차) ---------------------------------------------------------------

  /** 다른 지붕면과 맞닿지 않은 면마다 마루와 추녀를 셈한다 */
  private outlines(): Draft[] {
    const { cfg, roofs, read } = this;
    const yards = cfg.yard ? read.faces.filter((h) => h.kind === 'hole').flatMap((h) => h.loops[0]!) : [];
    return roofs.flatMap((f): Draft[] => {
      const inner = f.loops.slice(1).filter((l) => l.some((q) => yards.some((p) => far(p, q) < 3)));
      const rings = [f.loops[0]!, ...inner].map(cornersOf).filter((l) => l.length > 2);
      const sides = rings.map((l) => l.map((a, i) => ({ a, b: l[(i + 1) % l.length]! })));
      // 변의 2 cm 바깥이 다른 지붕면이면 이미 나눠 그린 지붕이다
      const beside = ({ a, b }: { a: Vec2; b: Vec2 }): boolean => ((m, u) => roofs.some((o) => o !== f && this.holds(o, this.back({ x: m.x + 20 * u.y, y: m.y - 20 * u.x }))))(mid(a, b), unit({ x: b.x - a.x, y: b.y - a.y }));
      if (!sides.length || sides.flat().some(beside)) return [];
      const mine = this.ownOf(f)?.pitch;
      const every = mine ? pitchOf(mine) : ((cfg.trust ? f.read?.v : undefined) ?? pitchOf(cfg.pitch));
      const loops = sides.map((l) => l.map((x) => ((own) => ({ ...x, g: own?.gable ? null : own?.pitch ? pitchOf(own.pitch)! : (every ?? 0), own }))(this.rimOf(x))));
      const rims = loops.flat();
      const lack = rims.every((x) => x.g === null) ? 'eave' : rims.some((x) => x.g === 0) ? 'pitch' : null;
      const got = lack ? null : foldsOf(loops);
      return [{ rims, lack, folds: got && 'folds' in got ? got.folds : [], stuck: got && 'stuck' in got ? got.stuck : null }];
    });
  }
  /** 둘레의 변 하나에 정해 둔 것 */
  private rimOf = ({ a, b }: { a: Vec2; b: Vec2 }): RoofCfg['rims'][number] | undefined => this.cfg.rims.find((x) => this.isRim(x, a, b));
  private isRim = (x: RoofCfg['rims'][number], a: Vec2, b: Vec2): boolean => ((p, q) => (far(p, a) < 50 && far(q, b) < 50) || (far(p, b) < 50 && far(q, a) < 50))(this.to(x), this.to({ x: x.x2, y: x.y2 }));
  /** 둘레의 변 하나를 처마나 박공으로 정하고, 처마면 물매를 정한다. 빈 것이면 다시 모든 면의 물매인 처마다 */
  rim({ a, b }: Pick<Rim, 'a' | 'b'>, to: { gable?: true; pitch?: string }): void {
    const rest = this.cfg.rims.filter((x) => !this.isRim(x, a, b));
    const end = this.back(b);
    this.set({ rims: to.gable || to.pitch ? [...rest, { ...this.back(a), x2: end.x, y2: end.y, ...to }] : rest });
  }
  /** 셈한 선을 지금 도면층에, 그것이 지붕의 도면층이 아니면 둘레의 도면층에 선으로 그린다. 그린 수를 답한다 */
  drawFolds(ctx: CommandContext): number {
    const { app, st } = this;
    if (this.late) this.load();
    const own = currentProps(app);
    const walls = this.layers.filter((l) => l.wall);
    const layer = (!walls.length || walls.some((l) => l.key === tableKey(own.layer)) ? undefined : st.doc.layers.get(walls[0]!.key)?.name) ?? own.layer;
    const z = { z: 0 };
    const ops = this.drafts.flatMap((d) => d.folds).map(({ a, b }): EditOp => ({ kind: 'add', block: MODEL_SPACE, entity: { ...entityDefaults(), ...own, layer, type: 'LINE', handle: st.session.newHandle(), start: { ...this.back(a), ...z }, end: { ...this.back(b), ...z } } as Entity }));
    if (!ops.length) return 0;
    st.session.commit({ label: 'ROOFQTY', ops, group: ctx.group });
    // 지붕의 선을 하나하나 골라 두었으면 그린 것도 고른 것이다
    if (this.cfg.picks.length) this.set({ picks: [...this.cfg.picks, ...ops.flatMap((o) => (o.kind === 'add' ? [o.entity.handle] : []))] });
    return ops.length;
  }

  // --- 사람이 정하는 것 ---------------------------------------------------------------------

  private holds = (f: Roof, x: Vec2): boolean => ((p) => f.loops.reduce((on, l) => (inRing(l, p) ? !on : on), false))(this.to(x));
  /** 그 자리가 든 가장 작은 면: 한 면으로 본 안쪽 고리의 것을 둘러싼 면의 것으로 읽지 않게 */
  private faceAt = (x: Vec2): Roof | undefined => this.read.faces.filter((f) => this.holds(f, x)).sort((a, b) => a.plan - b.plan)[0];
  /** 그 면에 정해 둔 것 */
  ownOf = (f: Roof): RoofCfg['faces'][number] | undefined => this.cfg.faces.find((x) => this.faceAt(x) === f);
  /** 면 하나에 정한다. undefined인 것은 지운다 */
  face(f: Roof, to: Partial<Omit<RoofCfg['faces'][number], 'x' | 'y'>>): void {
    const had = this.cfg.faces.filter((x) => this.faceAt(x) === f);
    const next = { ...Object.assign({}, ...had), ...to, ...this.back(f.at) } as RoofCfg['faces'][number];
    for (const k of ['pitch', 'dir', 'eave', 'use'] as const) if (next[k] === undefined) delete next[k];
    const rest = this.cfg.faces.filter((x) => !had.includes(x));
    this.set({ faces: Object.keys(next).length > 2 ? [...rest, next] : rest });
  }
  /** 선 하나의 이름을 정한다. undefined면 다시 앱이 정한다 */
  name(r: Pick<Run, 'pts'>, name: Name | null | undefined): void {
    const spots = r.pts.slice(1).map((q, i) => mid(r.pts[i]!, q));
    const rest = this.cfg.edges.filter((e) => ((p) => !r.pts.slice(1).some((q, i) => toSeg(p, r.pts[i]!, q).d < 50))(this.to(e)));
    this.set({ edges: name === undefined ? rest : [...rest, ...spots.map((p) => ({ ...this.back(p), name }))] });
  }

  // --- 표와 파일 ----------------------------------------------------------------------------

  total(): Totals {
    const { roofs, read } = this;
    const good = roofs.filter((f) => f.area !== null);
    const least = good.length < roofs.length || read.faces.some((f) => f.kind === 'isle');
    const lines = NAMES.flatMap((name) => ((l) => (l.length ? [{ name, n: l.length, plan: round(l.reduce((n, r) => n + r.plan, 0) / 1000, 100), long: round(l.reduce((n, r) => n + r.long, 0) / 1000, 100) }] : []))(read.runs.filter((r) => r.name === name)));
    return { plan: round(roofs.reduce((n, f) => n + round(f.plan / 1e6, 100), 0), 100), area: round(good.reduce((n, f) => n + round(f.area! / 1e6, 100), 0), 100), least, lines, short: read.dark.length > 0 };
  }
  /** 재료의 장수. 셈할 값이 비었으면 null */
  count(s: Stuff): number | null {
    return stuffCount(s, this.roofs.reduce((n, f) => n + (f.area ?? 0), 0), this.read.runs);
  }
  pitchText = (f: Pick<Roof, 'g'>): string => (f.g === null ? '?' : gradeText(f.g));
  sheet(word: Word): string[][] {
    const t = this.total();
    const bad = this.roofs.filter((f) => f.area === null);
    const stuff = this.cfg.stuff.flatMap((s, i) => ((n) => (n === null ? [] : [[s.name || word('자재 {0}').replace('{0}', String(i + 1)), sizeText(s), s.on === 'area' ? word('지붕면') : s.on.map((x) => word(LINES[x])).join(', '), ((s.on === 'area' ? t.least : t.short) ? '\u2265 ' : '') + String(n)]]))(this.count(s)));
    return [
      ['면', '물매', '평면 넓이(m²)', '기운 넓이(m²)'].map(word),
      ...this.roofs.map((f) => [String(f.no), this.pitchText(f), fixed(round(f.plan / 1e6, 100), 2), f.area === null ? '?' : fixed(round(f.area / 1e6, 100), 2)]),
      [word('합계'), bad.length ? `${word('모르는 면')} ${bad.length}` : '', fixed(t.plan, 2), (t.least ? '\u2265 ' : '') + fixed(t.area, 2)],
      ...(t.lines.length ? [['선', '개수', '평면 길이(m)', '기운 길이(m)'].map(word), ...t.lines.map((l) => [word(LINES[l.name]), String(l.n), fixed(l.plan, 2), (t.short ? '\u2265 ' : '') + fixed(l.long, 2)])] : []),
      ...(stuff.length ? [['자재의 이름', '크기 · 겹침 · 버림', '쓰는 데', '장수'].map(word), ...stuff] : []),
    ];
  }
  /** 면마다, 선마다, 재료마다의 줄. 모르는 것도 줄로 남긴다 */
  csv(word: Word): ExtractResult {
    const t = this.total();
    const line = (name: string, what: string, more: Partial<Record<'pitch' | 'dir' | 'n' | 'plan' | 'area' | 'flat' | 'long' | 'note', string>>): string[] => [name, what, ...(['pitch', 'dir', 'n', 'plan', 'area', 'flat', 'long', 'note'] as const).map((x) => more[x] ?? '')];
    const m = (v: number): string => fixed(v / 1000, 3);
    const m2 = (v: number): string => fixed(v / 1e6, 3);
    const other = (kind: Roof['kind'], what: string): string[][] => this.read.faces.filter((f) => f.kind === kind).map((f, i) => line(`#${i + 1}`, word(what), { plan: m2(f.plan) }));
    return {
      columns: ['이름', '항목', '물매', '낮아지는 쪽(°)', '개수', '평면 넓이(m²)', '기운 넓이(m²)', '평면 길이(m)', '기운 길이(m)', '비고'].map(word),
      rows: [
        ...this.roofs.map((f) => line(String(f.no), word('지붕면'), { pitch: this.pitchText(f), dir: f.u && f.g ? fixed(degOf(f.u), 1) : '', plan: m2(f.plan), area: f.area === null ? '?' : m2(f.area), note: f.why.map((w) => word(WHYS[w])).join(' / ') })),
        line(word('합계'), word('지붕면'), { plan: fixed(t.plan, 2), area: (t.least ? '\u2265 ' : '') + fixed(t.area, 2) }),
        ...this.read.runs.map((r, i) => line(`#${i + 1}`, word(LINES[r.name]), { flat: m(r.plan), long: m(r.long), note: r.off ? `${word('두 면의 높이가 다름')} ${fixed(r.off, 0)} mm` : '' })),
        ...t.lines.map((l) => line(word('합계'), word(LINES[l.name]), { n: String(l.n), flat: fixed(l.plan, 2), long: (t.short ? '\u2265 ' : '') + fixed(l.long, 2) })),
        ...this.cfg.stuff.map((s, i) => line(s.name || word('자재 {0}').replace('{0}', String(i + 1)), s.on === 'area' ? word('지붕면') : s.on.map((x) => word(LINES[x])).join(', '), ((n) => ({ n: n === null ? '?' : ((s.on === 'area' ? t.least : t.short) ? '\u2265 ' : '') + String(n), note: sizeText(s) }))(this.count(s)))),
        ...other('hole', '뚫린 데로 보고 뺀 자리'),
        ...other('isle', '지붕면 안의, 무엇인지 모르는 도형'),
        ...other('band', '좁은 띠라 세지 않은 자리'),
        ...other('off', '세지 않기로 한 자리'),
        ...this.read.dark.map((d, i) => line(`#${i + 1}`, word('모르는 면에 닿아 세지 않은 선'), { flat: m(Math.hypot(d.a.x - d.b.x, d.a.y - d.b.y)) })),
      ],
    };
  }
  private words = (): Promise<Word> => sheetWord(this.app, (w) => void (WORDS.forEach(w), this.sheet(w)));
  private texts(word: Word): string[][] {
    const s = this.sheet(word);
    return [s[0]!.map((_, i) => (i ? '' : word('지붕 물량표'))), ...s];
  }
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (this.mm ? 250 / this.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'ROOFQTY', h, async (picked) => {
      if (picked && this.late) this.load();
      return app.active === st && !ctx.signal?.aborted && this.roofs.length ? this.texts(word) : null;
    }, { xdata: [tableMark(this.cfg)] });
    if (handle) [this.table, this.gen] = [handle, st.gen];
    return !!handle;
  }
  get tabled(): boolean {
    return !!placedTable(this.st.doc, this.placed()?.handle);
  }
  async tableLate(): Promise<boolean> {
    const t = placedTable(this.st.doc, this.placed()?.handle);
    if (!t) return false;
    const word = await this.words();
    return tableDiffers(this.st.doc, t, () => this.texts(word));
  }
  async refit(ctx: CommandContext): Promise<boolean> {
    const { app, st } = this;
    const word = await this.words();
    if (this.late) this.load();
    const t = placedTable(st.doc, this.placed()?.handle);
    const ops = t && app.active === st ? refitOps(app, st, t, this.texts(word)) : [];
    if (ops.length) st.session.commit({ label: 'ROOFQTY', ops: ops.map((o): EditOp => (o.kind === 'modify' && o.after.handle === t!.e.handle ? { ...o, after: { ...o.after, xdata: [...(o.after.xdata ?? []).filter((x) => x.app !== ROOF_APP), tableMark(this.cfg)] } } : o)), group: ctx.group });
    this.gen = st.gen;
    return ops.length > 0;
  }
}
/** 칠한 세모(SOLID)들: 선을 모으는 데(planink)에는 들지 않아 화살촉만 따로 본다. 블록 속의 것까지 */
function solidsIn(doc: CadDocument, layers: LayersNow): Vec2[][] {
  const out: Vec2[][] = [];
  const walk = (list: readonly Entity[], m: Mat, up: string, depth: number): void => {
    for (const e of list) {
      if (e.type !== 'SOLID' && e.type !== 'INSERT') continue;
      const layer = seenLayer(e, up, layers);
      if (layer === null) continue;
      if (e.type === 'INSERT') {
        const def = depth < 3 ? doc.blocks.get(tableKey(e.block)) : undefined;
        if (def?.entities.some((x) => x.type === 'SOLID' || x.type === 'INSERT')) walk(def.entities, placeOf(e, def, m), layer, depth + 1);
        continue;
      }
      const ring = e.points.map((p) => applyXY(m, p.x, p.y)).filter((p, i, l) => !l.slice(0, i).some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-9 * (1 + Math.abs(p.x) + Math.abs(p.y))));
      if (ring.length === 3) out.push(ring);
    }
  };
  walk(doc.blocks.get(MODEL_SPACE)?.entities ?? [], identity(), '0', 0);
  return out;
}
/** 쪽(0° ~ 360°) */
export const degOf = (u: Vec2): number => ((d) => (d > 359.95 ? 0 : d))((((Math.atan2(u.y, u.x) * 180) / Math.PI) % 360 + 360) % 360);
/** 「4/10 · 21.8°」 */
export const gradeText = (g: number): string => `${Number(fixed(g * 10, 2))}/10 · ${fixed((Math.atan(g) * 180) / Math.PI, 1)}°`;
const sizeText = (s: Stuff): string => {
  const n = (v: number | null): string => (v === null ? '?' : String(v));
  return s.on === 'area' ? `${n(s.w)}\u00d7${n(s.h)} · ${n(s.lapW)}\u00d7${n(s.lapH)} · ${n(s.waste)}%` : `${n(s.h)} · ${n(s.lapH)} · ${n(s.waste)}%`;
};
export const NAMES: readonly Name[] = ['ridge', 'hip', 'valley', 'bend', 'eave', 'gable', 'top', 'wall', 'rim', 'hole'];
export const LINES: Record<Name, string> = { ridge: '마루', hip: '추녀', valley: '골', bend: '물매가 바뀌는 선', eave: '처마', gable: '박공', top: '높은 쪽의 끝', wall: '벽에 닿는 데', rim: '평평한 면의 끝', hole: '뚫린 데의 둘레' };
export const WHYS = { pitch: '물매를 모름', dir: '낮아지는 쪽을 모름', isle: '무엇인지 모름', loose: '끝이 떨어진 선이 들어 면이 덜 나뉘었을 수 있음' } as const;
const WORDS = ['지붕 물량표', '면', '물매', '평면 넓이(m²)', '기운 넓이(m²)', '합계', '모르는 면', '선', '개수', '평면 길이(m)', '기운 길이(m)', '자재 {0}', '자재의 이름', '크기 · 겹침 · 버림', '쓰는 데', '장수', '지붕면', ...Object.values(LINES)];

const sets = new WeakMap<DocState, RoofQty>();
/** 이 창에서 연 적이 있거나 그 도면에 표를 넣었는지: 내역서가 묻는다 */
export const knownRoof = (st: DocState): boolean => sets.has(st) || fileGet(KEY, st) !== undefined || [...st.doc.blocks].some(([k, b]) => /^\*(MODEL|PAPER)_SPACE/i.test(k) && b.entities.some((e) => !!e.xdata && !!readTableMark(e)));
export function roofOf(app: App, st: DocState): RoofQty {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new RoofQty(app, st)));
  if (s.late) s.load();
  return s;
}
lateLists.add(async (app, st): Promise<LateThing[]> => {
  const s = sets.get(st);
  if (!s?.tabled) return [];
  await app.ensureScene(st, MODEL_SPACE);
  if (s.late) s.load();
  return (await s.tableLate()) ? [{ text: uiText('도면과 다른 지붕 물량표'), fix: (ctx) => s.refit(ctx) }] : [];
});
