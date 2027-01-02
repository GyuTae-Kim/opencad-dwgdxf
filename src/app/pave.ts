/**
 * 포장 · 경계석 물량(PAVEQTY — 828차)의 차례: 배치도와 조경 도면의 선이 나눈 면마다 자재를 읽어 보이고, 사람이 정한 대로 자재마다의 넓이 · 켜 · 장수와, 자재와 자재 사이의 경계석의 길이 · 개수를 표와 파일로 낸다. 셈은 edit/pave, 판은 pave-ui.ts
 * 이미 있는 것과 겹치지 않는 데: 도면층 물량표(LAYERQTY)는 해치와 선을 도면층마다 더할 뿐 맞닿은 변이 누구의 것인지 모른다. 타일 나누기(TILELAYOUT)는 방과 벽 한 면씩이고, 지반(TERRAIN)은 높이를 셈한다.
 * 선을 읽는 것(planink)과 면을 나누는 것(hatch/graph · wallqty/faces)은 그것들과 함께 쓴다. AutoCAD에 같은 명령이 없어 모두 정한 것이다
 *  - 한 장의 크기 · 줄눈 · 버리는 몫 · 켜의 두께 · 경계석의 길이와 폭은 사람이 넣는다. 비었으면 셈하지 않고 무엇이 비었는지 말한다
 *  - 자재를 모르는 면, 닫히지 않은 데, 겹쳐 그린 면은 합에 넣지 않고 수를 말한다. 물이 빠지는지, 어느 기준에 맞는지는 말하지 않는다
 *  - 도면은 표를 넣을 때만 바뀐다. 넣은 값은 표에 적어 둔다
 */
import { type Entity, MODEL_SPACE, type Vec2 } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import type { ExtractResult } from '../edit/extract';
import { type Piece, flattenPiece } from '../edit/geom/curve';
import { affinePiece } from '../edit/geom/placed';
import { type Kerb, type KerbSum, type Kind, type Match, OUT, type Pair, type Pave, type Plot, type Stones, bedVolume, onSlope, pairKey, paveOf, sheetCount, stonesOf } from '../edit/pave/calc';
import { PAVE_APP, type PaveCfg, cfgOf, readTableMark, tableMark } from '../edit/pave/mark';
import { type Ink, type Net, inArea, netOf } from '../edit/pave/net';
import { type Hatch, type Word, readAreas } from '../edit/pave/read';
import { isAxisName } from '../edit/plandim/axes';
import { isPlanMark } from '../edit/plandim/mark';
import { fixed } from '../edit/points/frame';
import type { EditOp } from '../edit/session';
import { isEditableTable } from '../edit/table/entity';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { type LateThing, lateLists } from './drawnlate';
import { sheetWord } from './drawntext';
import type { Rect } from './endless';
import { fileGet, filePut } from './filekeep';
import { uiText } from './i18n-text';
import { type LayerPick, layersOf } from './plandim';
import { inkOf } from './planink';
import { isRoomName } from './rooms';
import { middleTextHeight, placeTable, placedTable, refitOps, tableDiffers } from './sheettable';

export const KEY = 'opencad.pave.v1';
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];
type Say = (ko: string) => string;
const nameKey = (n: string): string => n.normalize('NFKC').toUpperCase();
const NOT_EDGE = /TEXT|TXT|(?:^|[^A-Z])DIM|ANNO|MARK|TAG|NOTE|글|문자|치수|주석|HATCH|HTCH|해치|무늬|文字|寸法|标注|標注/;
/** 나무의 도면층은 저절로 고르지 않는다: 수관을 그린 큰 동그라미가 포장을 나눈다 */
const isPaveLayer = (n: string): boolean => /포장|보도|차도|도로|경계석|연석|조경|잔디|녹지|맨홀|아스팔트|콘크리트|판석|블록|블럭|PAV|CURB|KERB|WALK|ROAD|ASPH|LAND|LAWN|GRASS|MANHOLE|舗装|歩道|車道|縁石|芝|铺装|人行道|车行道|路缘|草坪|PFLASTER|BORD|GEHWEG|FAHRBAHN|RASEN/.test(nameKey(n)) && !NOT_EDGE.test(nameKey(n));
/** 포장이 아니라 건물이나 담장이라고 적은 이름 */
const isBuilding = (n: string): boolean => /건물|건축물|담장|옹벽|BUILDING|GEBÄUDE|MAUER|(?:^|[^A-Z])(?:BLDG|WALL|FENCE)(?![A-Z])|建物|塀|建筑|围墙/.test(nameKey(n));
/** 포장의 도면층을 이름으로 찾지 못했을 때 모든 선을 보는 수 */
const PLAIN = 3000;
const round = (v: number, k: number): number => Math.round(v * k + 1e-6) / k;

/** 읽은 것이 같은 면들 */
export interface Group {
  key: string;
  say: string;
  from: 'hatch' | 'text' | 'line';
  /** 안에 홀로 든 도형들인지 */
  isle: boolean;
  plots: Plot[];
  area: number;
  kind: string | null;
}
export interface KindSum {
  kind: Kind;
  n: number;
  /** m²: 평면 넓이와, 물매를 넣었으면 기운 넓이 */
  flat: number;
  area: number;
  /** 둘레(m): 다른 자재나 바깥과 맞닿은 길이 */
  rim: number;
  least: boolean;
  count: number | null;
  beds: { name: string; t: number | null; volume: number | null }[];
}

export class PaveQty {
  cfg: PaveCfg;
  mm: number | null = null;
  layers: LayerPick[] = [];
  net: Net = netOf([]);
  pave: Pave = { plots: [], pairs: [], kerbs: new Map(), dark: [], rims: new Map() };
  /** 고른 선 가운데 지워진 것 */
  gone = 0;
  private gen = -1;
  private table: string | null = null;
  private inks: Ink[] = [];
  private reads: ReturnType<typeof readAreas> = [];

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
  /** 값만 바뀌면 도면을 다시 읽지 않는다 */
  set(to: Partial<PaveCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    if (this.late || 'mm' in to || 'layers' in to || 'picks' in to || 'join' in to || 'rims' in to) this.load();
    else this.count();
  }
  to = (p: Vec2): Vec2 => ({ x: p.x * this.k, y: p.y * this.k });
  back = (p: Vec2): Vec2 => ({ x: p.x / this.k, y: p.y / this.k });

  /** 도면을 읽고 센다. 모형의 그림이 없으면 거짓 */
  load(): boolean {
    const { app, st, cfg } = this;
    const { doc } = st;
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker) return false;
    this.gen = st.gen;
    this.mm = INSUNITS_NAMES[unitSettings(doc).insunits]?.mm ?? (cfg.mm || null);
    const { k } = this;
    const ink = inkOf(doc, picker, EVERY, k, (e) => isEditableTable(e) || isPlanMark(e), true);
    this.layers = layersOf(ink).filter((l) => !isAxisName(l.key));
    const known = cfg.layers?.filter((l) => this.layers.some((x) => x.key === l)) ?? [];
    const mine = this.layers.filter((l) => isPaveLayer(l.key));
    const plain = this.layers.filter((l) => !NOT_EDGE.test(nameKey(l.key)));
    const guess = mine.length ? mine : ink.strokes.length > PLAIN ? [] : plain.length ? plain : this.layers;
    const on = new Set(known.length ? known : guess.map((l) => l.key));
    const picks = new Set(cfg.picks.filter((h) => doc.entityIndex.has(h)));
    this.gone = cfg.picks.length - picks.size;
    for (const l of this.layers) l.wall = !picks.size && on.has(l.key);
    const takes = (x: { layer: string; on?: readonly string[] | null }): boolean => (picks.size ? !!x.on?.[0] && picks.has(x.on[0]) : on.has(x.layer));
    const big = [k, 0, 0, k, 0, 0];
    const as = (pc: Piece, x: { layer: string; names: readonly string[] }): Ink => ({ pc: affinePiece(pc, big), layer: x.layer, name: x.layer.includes('|') && x.names.length < 2 ? '' : (x.names[0] ?? '') });
    // 해치: 바깥과 구멍의 고리를 한 해치로
    const fills = new Map<string, Hatch & { pcs: Ink[] }>();
    for (const f of ink.fills) {
      const key = `${f.layer}|${f.pat ?? ''}|${f.look ?? ''}`;
      const id = f.on?.join('/') ?? key;
      let h = fills.get(id);
      if (!h) fills.set(id, (h = { rings: [], key, say: `${f.pat ?? ''} \u00b7 ${doc.layers.get(f.layer)?.name ?? f.layer}`, solid: f.pat === 'SOLID', block: f.names.length > 0, pcs: [] }));
      // 읽을 때 편 꺾은선은 성기다: 큰 호에서 몇 cm 비켜 면의 가장자리를 덮지 않은 것처럼 보인다
      h.rings.push(f.pcs ? f.pcs.flatMap((pc) => flattenPiece(pc, 2 / k).slice(0, -1).map(this.to)) : f.ring.map(this.to));
      h.pcs.push(...(f.pcs ?? []).map((pc) => as(pc, f)));
    }
    this.inks = [
      ...ink.strokes.filter(takes).map((s) => as({ k: 'line', a: s.a, b: s.b }, s)),
      ...ink.bends.filter(takes).flatMap((b) => (b.pc ? [as(b.pc, b)] : [])),
      ...(cfg.rims ? [...fills.values()].flatMap((h) => h.pcs) : []),
    ];
    this.net = netOf(this.inks, cfg.join);
    const words = ink.labels.flatMap((l): Word[] => ((t) => (t ? (l.tips?.length ? l.tips : [l.c]).map((p) => ({ p: this.to(p), text: t.trim().slice(0, 80), box: l.corners.map(this.to) })) : []))((l.lines ?? [l.text]).find(isRoomName)));
    this.reads = readAreas(this.net.areas, [...fills.values()], words);
    this.count();
    return true;
  }
  private count(): void {
    const { cfg } = this;
    this.pave = paveOf({ net: this.net, reads: this.reads, inkOf: (s) => this.inks[s.ink] ?? null, kinds: cfg.kinds, by: new Map(cfg.by.map((x) => [x.key, x.kind])), hands: cfg.hands.map((x) => ({ p: this.to(x), kind: x.kind })), least: cfg.least === null ? null : cfg.least * 1e6, matches: cfg.matches, kerbs: cfg.kerbs });
  }

  // --- 사람이 정하는 것 ---------------------------------------------------------------------

  /** 읽은 것마다 묶은 면들. 사람이 따로 정한 면은 거기서 빠진다 */
  groups(): Group[] {
    const out = new Map<string, Group>();
    for (const p of this.pave.plots) {
      if (!p.read || p.read.why || p.hand) continue;
      let g = out.get(p.read.key);
      if (!g) out.set(p.read.key, (g = { key: p.read.key, say: p.read.say, from: p.read.from, isle: p.isle, plots: [], area: 0, kind: p.kind }));
      g.plots.push(p);
      g.area += p.area;
      g.isle &&= p.isle;
    }
    return [...out.values()].sort((a, b) => Number(a.isle) - Number(b.isle) || b.area - a.area);
  }
  /** 자재를 모르는 면: 읽은 것이 없거나, 겹쳐 그렸거나, 읽은 것에 자재를 정하지 않음 */
  get unknown(): Plot[] {
    return this.pave.plots.filter((p) => p.kind === null);
  }
  assign(key: string, kind: string | null): void {
    const rest = this.cfg.by.filter((x) => x.key !== key);
    this.set({ by: kind === null ? rest : [...rest, { key, kind }] });
  }
  hand(p: Plot, kind: string | null): void {
    const inside = (x: Vec2): boolean => ((q) => inArea({ loops: p.loops }, q) && this.pave.plots.filter((o) => inArea({ loops: o.loops }, q)).every((o) => o.area >= p.area))(this.to(x));
    const rest = this.cfg.hands.filter((x) => !inside(x));
    this.set({ hands: kind === null ? rest : [...rest, { ...this.back(p.at), kind }] });
  }
  /** 읽은 이름 그대로 자재를 만들어 잇는다: 아직 정하지 않은 것만. 안에 든 도형은 사람이 정한다 */
  adopt(blank: Omit<Kind, 'id' | 'name' | 'role'>, id: (had: readonly Kind[]) => string): number {
    const [kinds, by] = [[...this.cfg.kinds], [...this.cfg.by]];
    let n = 0;
    for (const g of this.groups()) {
      if (g.kind !== null || g.isle || g.from === 'line') continue;
      let k = kinds.find((x) => x.role !== 'hole' && nameKey(x.name) === nameKey(g.say));
      if (!k) kinds.push((k = { ...blank, beds: [], id: id(kinds), name: g.say, role: isBuilding(g.say) ? 'wall' : 'pave' }));
      by.push({ key: g.key, kind: k.id });
      n++;
    }
    if (n) this.set({ kinds, by });
    return n;
  }
  match(a: string, b: string, to: Partial<Match>): void {
    const rest = this.cfg.matches.filter((m) => pairKey(m.a, m.b) !== pairKey(a, b));
    this.set({ matches: [...rest, { a, b, kerb: null, side: '', ...this.matchOf(a, b), ...to }] });
  }
  matchOf = (a: string, b: string): Match | undefined => this.cfg.matches.find((m) => pairKey(m.a, m.b) === pairKey(a, b));

  // --- 셈 ------------------------------------------------------------------------------------

  nameOf(id: string, word: Say): string {
    const i = this.cfg.kinds.findIndex((k) => k.id === id);
    return id === OUT ? word('바깥') : i < 0 ? '?' : this.cfg.kinds[i]!.name || word('자재 {0}').replace('{0}', String(i + 1));
  }
  kerbName = (k: Kerb, word: Say): string => k.name || word('경계석 {0}').replace('{0}', String(this.cfg.kerbs.indexOf(k) + 1));
  sums(): KindSum[] {
    const { plots, rims } = this.pave;
    const open = this.unknown.some((p) => !p.isle) || this.net.gaps.length > 0;
    return this.cfg.kinds.flatMap((kind): KindSum[] => {
      const own = plots.filter((p) => p.kind === kind.id);
      if (!own.length) return [];
      const flat = own.reduce((n, p) => n + p.area, 0);
      const area = onSlope(kind, flat);
      const pave = kind.role === 'pave';
      return [{ kind, n: own.length, flat: round(flat / 1e6, 100), area: round(area / 1e6, 100), rim: round((rims.get(kind.id) ?? 0) / 1000, 100), least: pave && (open || own.some((p) => p.least)), count: pave ? sheetCount(kind, area) : null, beds: pave ? kind.beds.map((b) => ({ name: b.name, t: b.t, volume: ((v) => (v === null ? null : round(v / 1e9, 100)))(bedVolume(b, area)) })) : [] }];
    });
  }
  kerbSums(): { kerb: Kerb; sum: KerbSum; pairs: Pair[]; stones: Stones | null }[] {
    return this.cfg.kerbs.flatMap((kerb) => ((sum) => (sum ? [{ kerb, sum, pairs: this.pairs().filter((p) => this.matchOf(p.a, p.b)?.kerb === kerb.id), stones: stonesOf(kerb, sum) }] : []))(this.pave.kerbs.get(kerb.id)));
  }
  /** 자재의 차례대로 늘어놓은 짝들. 건물과 바깥은 뒤로 */
  pairs(): Pair[] {
    const rank = (id: string): number => (id === OUT ? 1e6 : ((i) => i + (this.cfg.kinds[i]?.role === 'pave' ? 0 : 1000))(this.cfg.kinds.findIndex((k) => k.id === id)));
    return this.pave.pairs.map((p) => (rank(p.a) <= rank(p.b) ? p : { ...p, a: p.b, b: p.a })).sort((p, q) => rank(p.a) - rank(q.a) || rank(p.b) - rank(q.b));
  }
  /** 모르는 면에 닿은 선이나 떨어진 데가 있어 경계석이 더 있을 수 있다 */
  get shortKerb(): boolean {
    return this.pave.dark.length > 0 || this.net.gaps.length > 0;
  }

  // --- 표와 파일 ----------------------------------------------------------------------------

  sheet(word: Say): string[][] {
    const sums = this.sums();
    const ge = (on: boolean): string => (on ? '\u2265 ' : '');
    const paves = sums.filter((s) => s.kind.role === 'pave');
    const holes = sums.filter((s) => s.kind.role === 'hole');
    const beds = paves.flatMap((s) => s.beds.map((b, i) => [`${this.nameOf(s.kind.id, word)} \u00b7 ${b.name || word('켜 {0}').replace('{0}', String(i + 1))}`, b.t === null ? '?' : String(b.t), '', b.volume === null ? '?' : ge(s.least) + fixed(b.volume, 2), '']));
    const kerbs = this.kerbSums().flatMap(({ kerb, sum, pairs, stones }) => {
      const name = this.kerbName(kerb, word);
      const m = (v: number, blind: boolean): string => (blind ? '?' : fixed(round(v / 1000, 100), 2));
      return [
        ...pairs.map((p) => [name, this.pairName(p, word), m(p.straight, p.blind), m(p.curve, p.blind), '']),
        [name, word('합계'), ge(this.shortKerb) + m(sum.straight, sum.blind), ge(this.shortKerb) + m(sum.curve, sum.blind), stones ? ge(this.shortKerb) + stoneText(stones) : '?'],
      ];
    });
    return [
      ['자재', '면의 수', '넓이(m²)', '둘레(m)', '장수'].map(word),
      ...paves.map((s) => [this.nameOf(s.kind.id, word), String(s.n), ge(s.least) + fixed(s.area, 2), fixed(s.rim, 2), s.kind.w === null && s.kind.h === null ? '' : s.count === null ? '?' : ge(s.least) + String(s.count)]),
      ...(this.unknown.length ? [[word('자재를 모르는 면'), String(this.unknown.length), fixed(round(this.unknown.reduce((n, p) => n + p.area, 0) / 1e6, 100), 2), '', '']] : []),
      ...(holes.length ? [['빼는 것', '개수', '넓이(m²)', '둘레(m)', ''].map((w) => w && word(w)), ...holes.map((s) => [this.nameOf(s.kind.id, word), String(s.n), fixed(s.flat, 2), fixed(s.rim, 2), ''])] : []),
      ...(beds.length ? [['켜', '두께(mm)', '', '부피(m³)', ''].map((w) => w && word(w)), ...beds] : []),
      ...(kerbs.length ? [['경계석', '어느 사이', '곧은 데(m)', '굽은 데(m)', '개수'].map(word), ...kerbs] : []),
    ];
  }
  pairName = (p: Pick<Pair, 'a' | 'b'>, word: Say): string => `${this.nameOf(p.a, word)} | ${this.nameOf(p.b, word)}`;
  /** 면마다, 켜마다, 짝마다, 경계석마다의 줄. 모르는 것도 줄로 남긴다 */
  csv(word: Say): ExtractResult {
    const line = (name: string, what: string, more: Partial<Record<'n' | 'area' | 'slope' | 't' | 'vol' | 'straight' | 'curve' | 'note', string>>): string[] => [name, word(what), ...(['n', 'area', 'slope', 't', 'vol', 'straight', 'curve', 'note'] as const).map((x) => more[x] ?? '')];
    const m2 = (v: number): string => fixed(v / 1e6, 3);
    const m = (v: number): string => fixed(v / 1000, 3);
    const ge = (on: boolean): string => (on ? '\u2265 ' : '');
    const sums = this.sums();
    const plot = (p: Plot, what: string): string[] => line(`${p.no}${p.kind === null ? '' : ` ${this.nameOf(p.kind, word)}`}`, what, { area: m2(p.area), note: p.read?.say ?? '' });
    return {
      columns: ['이름', '항목', '개수', '평면 넓이(m²)', '기운 넓이(m²)', '두께(mm)', '부피(m³)', '곧은 데(m)', '굽은 데(m)', '비고'].map(word),
      rows: [
        ...this.pave.plots.filter((p) => p.kind !== null && this.cfg.kinds.some((k) => k.id === p.kind)).map((p) => plot(p, '면')),
        ...this.unknown.map((p) => plot(p, p.isle ? '무엇인지 모르는, 안에 든 도형' : '자재를 모르는 면')),
        ...sums.flatMap((s) => {
          const name = this.nameOf(s.kind.id, word);
          return [
            line(name, '합계', { n: String(s.n), area: ge(s.least) + fixed(s.flat, 2), slope: s.kind.slope ? ge(s.least) + fixed(s.area, 2) : '', note: `${word('둘레')} ${fixed(s.rim, 2)} m` }),
            ...(s.kind.role === 'pave' && (s.kind.w !== null || s.kind.h !== null) ? [line(name, '장수', { n: s.count === null ? '?' : ge(s.least) + String(s.count), note: `${s.kind.w ?? '?'}\u00d7${s.kind.h ?? '?'} \u00b7 ${s.kind.joint ?? '?'} \u00b7 ${s.kind.waste ?? '?'}%` })] : []),
            ...s.beds.map((b) => line(`${name} \u00b7 ${b.name}`, '켜', { t: b.t === null ? '?' : String(b.t), vol: b.volume === null ? '?' : ge(s.least) + fixed(b.volume, 2) })),
          ];
        }),
        ...this.pairs().map((p) => line(this.pairName(p, word), '맞닿은 선', { straight: p.blind ? '?' : m(p.straight), curve: p.blind ? '?' : m(p.curve), note: ((k) => (k ? this.kerbName(k, word) : ''))(this.cfg.kerbs.find((k) => k.id === this.matchOf(p.a, p.b)?.kerb)) })),
        ...this.kerbSums().map(({ kerb, sum, stones }) => line(this.kerbName(kerb, word), '경계석', { n: stones ? ge(this.shortKerb) + stoneText(stones) : '?', straight: sum.blind ? '?' : ge(this.shortKerb) + m(sum.straight), curve: sum.blind ? '?' : ge(this.shortKerb) + m(sum.curve), note: `${word('귀')} ${sum.corners.length}` })),
        ...this.pave.dark.map((d, i) => line(`#${i + 1}`, '자재를 모르는 면에 닿아 세지 않은 선', { straight: m(d.long) })),
        ...this.net.gaps.map((g, i) => line(`#${i + 1}`, '떨어진 데', { note: `${fixed(g.gap, 1)} mm` })),
      ],
    };
  }
  private words = (): Promise<Say> => sheetWord(this.app, (w) => void (WORDS.forEach(w), this.sheet(w)));
  private texts(word: Say): string[][] {
    const s = this.sheet(word);
    return [s[0]!.map((_, i) => (i ? '' : word('포장 · 경계석 물량표'))), ...s];
  }
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const h = middleTextHeight(st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) || (this.mm ? 250 / this.mm : 2.5);
    const handle = await placeTable(app, st, ctx, 'PAVEQTY', h, async (picked) => {
      if (picked && this.late) this.load();
      return app.active === st && !ctx.signal?.aborted && this.sums().length ? this.texts(word) : null;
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
    if (ops.length) st.session.commit({ label: 'PAVEQTY', ops: ops.map((o): EditOp => (o.kind === 'modify' && o.after.handle === t!.e.handle ? { ...o, after: { ...o.after, xdata: [...(o.after.xdata ?? []).filter((x) => x.app !== PAVE_APP), tableMark(this.cfg)] } } : o)), group: ctx.group });
    this.gen = st.gen;
    return ops.length > 0;
  }
}
/** 「긴 것 · 짧은 것 · 모서리석」의 개수. 쓰지 않는 것은 적지 않는다 */
export const stoneText = (s: Stones): string => [String(s.long), ...(s.short || s.corner ? [String(s.short)] : []), ...(s.corner ? [String(s.corner)] : [])].join(' + ');
const WORDS = ['포장 · 경계석 물량표', '자재', '면의 수', '넓이(m²)', '둘레(m)', '장수', '자재를 모르는 면', '빼는 것', '개수', '켜', '두께(mm)', '부피(m³)', '경계석', '어느 사이', '곧은 데(m)', '굽은 데(m)', '합계', '바깥', '자재 {0}', '경계석 {0}', '켜 {0}'];

const sets = new WeakMap<DocState, PaveQty>();
/** 이 창에서 연 적이 있거나 그 도면에 표를 넣었는지: 내역서가 묻는다 */
export const knownPave = (st: DocState): boolean => sets.has(st) || fileGet(KEY, st) !== undefined || [...st.doc.blocks].some(([k, b]) => /^\*(MODEL|PAPER)_SPACE/i.test(k) && b.entities.some((e) => !!e.xdata && !!readTableMark(e)));
export function paveFor(app: App, st: DocState): PaveQty {
  let s = sets.get(st);
  if (!s) sets.set(st, (s = new PaveQty(app, st)));
  if (s.late) s.load();
  return s;
}
lateLists.add(async (app, st): Promise<LateThing[]> => {
  const s = sets.get(st);
  if (!s?.tabled) return [];
  await app.ensureScene(st, MODEL_SPACE);
  if (s.late) s.load();
  return (await s.tableLate()) ? [{ text: uiText('도면과 다른 포장 · 경계석 물량표'), fix: (ctx) => s.refit(ctx) }] : [];
});
