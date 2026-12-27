/**
 * 계단 그리기(STAIR — 811차)의 차례: 층고에서 챌판과 디딤판을 셈해 평면 · 단면 · 표를 넣고, 값을 고치면 넣은 그림을 모두 함께 다시 그린다. 셈은 edit/stair, 판은 stairs-ui.ts
 * 순정 AutoCAD에는 계단 명령이 없다. 갈래는 AutoCAD Architecture의 계단을 보고 정했고(edit/stair/shape.ts), 규칙은 모두 정한 것이다
 *  - 그림 하나가 블록 하나다. 옮기거나 돌리거나 베껴도 같은 계단의 그림이고, 값은 블록 참조의 확장 자료에 적혀 저장하고 다시 연 뒤에도 고칠 수 있다
 *  - 넣은 계단이 있으면 도면에 적힌 값이 그 계단의 값이다: 칸에서 고치면 바로 도면이 바뀌고, 명령 취소 한 번에 평면과 단면과 표가 함께 되돌아간다
 *  - 사람이 블록 안을 고친 그림은 묻지 않고 바꾸지 않는다. 몇 개인지 말한다
 *  - 도면층 · 치수 스타일 · 글자 높이는 도면의 것을 따른다. 치수 스타일의 글자가 읽을 수 없게 작으면 그 치수에만 전체 축척을 재지정한다
 *  - 이미 있는 것과 겹치지 않는 데: 배열은 단의 수를 층고에서 셈하지 않고, 평면 치수는 벽을 재고, 종단면도는 땅만 그린다
 */
import { type BlockDef, type DimensionEntity, type Entity, type InsertEntity, MODEL_SPACE, type Vec2, entityDefaults, tableKey } from '../core/model';
import { INSUNITS_NAMES, unitSettings } from '../core/units';
import { packLw } from '../core/lwpoly';
import { STANDARD_LINETYPES, makeLinetype } from '../edit/linetypes';
import { applyOverrides } from '../edit/annot/override';
import { dimensionBlockOps } from '../edit/dim/blockops';
import { createLinearDimension } from '../edit/dim/create';
import { formatLinearValue } from '../edit/dim/format';
import { measureVars, rawDimVars } from '../edit/dim/vars';
import { planView } from '../edit/dim/viewlink';
import { missingAppOps } from '../edit/editcmds2/appid';
import type { Ink } from '../edit/plandim/axes';
import { fixed } from '../edit/points/frame';
import type { EditOp } from '../edit/session';
import { type FoundRun, type FoundStair, type Seg, findStairs } from '../edit/stair/find';
import { STAIR_APP, type StairMark, type View, isStairMark, readStairMark, stairMark } from '../edit/stair/mark';
import { type Gauge, type Pen, type Picture, type PlanKind, planOf } from '../edit/stair/plan';
import { sectionOf } from '../edit/stair/section';
import { FIRST_STAIR, FORMS, type Fault, type Head, type Stair, type StairSpec, faultsOf, headroom, heightOf, mixedRises, paceOf, stairOf, tiersOf, treadsOf } from '../edit/stair/shape';
import { isWound } from '../edit/stair/wind';
import { vpScale } from '../edit/viewtools/vpsync';
import type { App, CommandContext } from './app';
import { withStyleOverrides } from './dimcmds';
import type { DocState } from './docstate';
import { currentProps } from './draw';
import { sheetWord } from './drawntext';
import type { Rect } from './endless';
import { fileGet, filePut } from './filekeep';
import { uiFill } from './i18n-text';
import { unlockedOnly } from './layers';
import { layoutViewports } from './paperinfo';
import { inkOf } from './planink';
import { newUid } from './roomkeep';
import { middleTextHeight, placeTable, placedTable, refitOps } from './sheettable';

const KEY = 'opencad.stair.v1';
const EVERY: Rect = [-1e12, -1e12, 1e12, 1e12];
type Word = (ko: string) => string;

export interface StairCfg {
  spec: StairSpec;
  /** 넣을 평면의 층 */
  kind: PlanKind;
  /** 가운데층이면 아래에서 몇째 오르는 층인지(1부터 — 층고가 층마다 다를 때) */
  level: number;
  dims: boolean;
  /** 글자 높이(mm). 0이면 도면에서 정한다 */
  tall: number;
  /** 넣을 도면층. 빈 글이면 도면에서 정한다 */
  layer: string;
  mm: number;
}
/** 도면에 넣은 그림 하나 */
export interface Placed {
  e: Entity;
  m: StairMark;
}
/** 도면에 넣은 계단 하나 */
export interface Own {
  id: string;
  name: string;
  spec: StairSpec;
  views: Placed[];
  /** 그림마다 적힌 값이 다르다: 다른 도면에서 베껴 왔거나 하나만 되돌린 것 */
  uneven: boolean;
}
/** 그려져 있던 계단 하나 */
export interface Drawn extends FoundStair {
  /** 도면 좌표의 가운데와 두른 네모 */
  at: Vec2;
  box: { x0: number; y0: number; x1: number; y1: number };
  /** 곁에 적힌 단의 수 */
  said: number | null;
}
const num = (v: unknown, or: number): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : or);
const obj = (v: unknown): Record<string, unknown> => (typeof v === 'object' && v && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const NUMBERS = Object.keys(FIRST_STAIR).filter((k) => k !== 'form' && k !== 'hand' && k !== 'cutRun' && k !== 'rises') as (keyof StairSpec)[];

/** 간직한 값을 꼴에 맞게 */
function specFrom(v: Record<string, unknown>): StairSpec {
  const spec = { ...FIRST_STAIR, ...Object.fromEntries(NUMBERS.map((k) => [k, num(v[k], FIRST_STAIR[k] as number)])), form: FORMS.find((f) => f === v.form) ?? FIRST_STAIR.form, hand: v.hand === -1 ? -1 : 1, cutRun: v.cutRun === 2 ? 2 : 1, rises: Array.isArray(v.rises) && v.rises.every((x) => typeof x === 'number' && x > 0 && Number.isFinite(x)) ? v.rises : [] } as StairSpec;
  if (spec.rises.length) spec.floors = spec.rises.length;
  return spec.rise > 0 && spec.width > 0 && spec.maxRiser > 0 && spec.minTread > 0 && spec.waist > 0 && spec.slab > 0 && spec.landing > 0 && spec.floors >= 1 ? spec : { ...FIRST_STAIR };
}
/** 글과 그림을 거꾸로 서지 않게 */
const upright = (t: number): number => {
  const a = Math.atan2(Math.sin(t), Math.cos(t));
  return a > Math.PI / 2 + 1e-6 ? a - Math.PI : a <= -Math.PI / 2 + 1e-6 ? a + Math.PI : a;
};
/** 소수 한 자리까지. 끝의 0은 뺀다 */
export const short = (v: number): string => fixed(v, 1).replace(/\.0$/, '');

/** 블록 안의 자리들을 더한 값: 넣은 뒤 사람이 고쳤는지 안다. 크기가 다른 그림과도 갈리게 수를 더한다 */
export function sumOf(list: readonly Entity[]): number {
  let s = list.length;
  const add = (p: Vec2 | undefined): void => void (p && (s += p.x + 1.618 * p.y));
  for (const e of list) {
    if (e.type === 'LINE') (add(e.start), add(e.end));
    else if (e.type === 'LWPOLYLINE') for (let i = 0; i + 2 < e.verts.length; i += 3) add({ x: e.verts[i]!, y: e.verts[i + 1]! });
    else if (e.type === 'TEXT') (add(e.halign || e.valign ? (e.alignPoint ?? e.insert) : e.insert), (s += e.text.length));
    else if (e.type === 'DIMENSION') (add(e.defPoint), add(e.defPoint2), add(e.defPoint3), (s += e.text.length));
  }
  return s;
}

export class Stairs {
  cfg: StairCfg;
  mm: number | null = null;
  /** 도면에 넣은 계단들과, 판에서 고른 것. null이면 새로 넣을 계단 */
  own: Own[] = [];
  id: string | null = null;
  drawn: Drawn[] = [];
  /** 마지막에 다시 그릴 때 사람이 고쳐 두었거나 잠겨 있어 그대로 둔 그림의 수 */
  kept = { hand: 0, locked: 0 };
  private gen = -1;

  constructor(
    readonly app: App,
    readonly st: DocState,
  ) {
    const v = obj(fileGet(KEY, st));
    this.cfg = { spec: specFrom(obj(v.spec)), kind: (['low', 'mid', 'top'] as const).find((k) => k === v.kind) ?? 'low', level: Math.max(1, Math.floor(num(v.level, 1))), dims: v.dims !== false, tall: num(v.tall, 0), layer: typeof v.layer === 'string' ? v.layer : '', mm: num(v.mm, 0) };
  }
  get late(): boolean {
    return this.gen !== this.st.gen;
  }
  private get k(): number {
    return this.mm ?? 1;
  }
  set(to: Partial<StairCfg>): void {
    Object.assign(this.cfg, to);
    filePut(KEY, this.st, this.cfg);
    if ('mm' in to) this.load();
  }
  /** 고른 계단. 새로 넣을 것이면 null */
  get mine(): Own | null {
    return this.own.find((o) => o.id === this.id) ?? null;
  }
  get spec(): StairSpec {
    return this.mine?.spec ?? this.cfg.spec;
  }
  get stair(): Stair {
    return stairOf(this.spec);
  }

  // --- 읽기 -----------------------------------------------------------------------------

  load(): boolean {
    const { app, st } = this;
    const { doc } = st;
    const picker = app.pickerFor(st, MODEL_SPACE);
    if (!picker) return false;
    this.gen = st.gen;
    this.mm = INSUNITS_NAMES[unitSettings(doc).insunits]?.mm ?? (this.cfg.mm || null);
    const by = new Map<string, Own>();
    for (const [key, b] of doc.blocks) {
      if (!/^\*(MODEL|PAPER)_SPACE/i.test(key)) continue;
      for (const e of b.entities) {
        const m = e.xdata?.some((x) => x.app === STAIR_APP) ? readStairMark(e) : null;
        if (!m) continue;
        const o = by.get(m.id);
        if (!o) by.set(m.id, { id: m.id, name: m.name, spec: m.spec, views: [{ e, m }], uneven: false });
        else (o.views.push({ e, m }), (o.uneven ||= !sameSpec(o.spec, m.spec)));
      }
    }
    this.own = [...by.values()];
    if (this.id && !by.has(this.id)) this.id = null;
    const ink = inkOf(doc, picker, EVERY, this.k, isStairMark, true);
    this.drawn = this.readDrawn(ink);
    return true;
  }
  /** 이미 그려진 계단들. 곁에 적힌 단의 수도 읽는다 */
  private readDrawn(ink: Ink): Drawn[] {
    const o = ink.strokes[0]?.a ?? { x: 0, y: 0 };
    const home = (p: Vec2): Vec2 => ({ x: (p.x - o.x) * this.k, y: (p.y - o.y) * this.k });
    const away = (p: Vec2): Vec2 => ({ x: p.x / this.k + o.x, y: p.y / this.k + o.y });
    const says = ink.labels.flatMap((l) => ((n) => (n ? [{ n, p: home(l.c), down: /DN|DOWN|내/i.test(l.text) }] : []))(saidRisers(l.text)));
    const labels = ink.labels.map((l) => home(l.c));
    /** 구간 안에 놓인 글이 단의 수보다 많으면 줄마다 칸이 여럿인 표다. 단의 번호는 단마다 하나다 */
    const isTable = ({ runs }: FoundStair): boolean => runs.some(({ lines, u, w }) => ((a, b) => labels.filter((p) => ((x, y) => x > 0 && x < Math.abs(at(b, a, u)) && y > 0 && y < w)(at(p, a, u) * Math.sign(at(b, a, u)), Math.abs((p.x - a.x) * u.y - (p.y - a.y) * u.x))).length > 1.2 * lines.length)(lines[0]!.a, lines.at(-1)!.a));
    const at = (p: Vec2, a: Vec2, u: Vec2): number => (p.x - a.x) * u.x + (p.y - a.y) * u.y;
    return findStairs(ink.strokes.map((s) => ({ a: home(s.a), b: home(s.b) }))).filter((f) => !isTable(f)).map((f): Drawn => {
      const pts = f.runs.flatMap((r) => r.lines.flatMap((l) => [l.a, l.b]));
      const b = pts.reduce((m, p) => ({ x0: Math.min(m.x0, p.x), y0: Math.min(m.y0, p.y), x1: Math.max(m.x1, p.x), y1: Math.max(m.y1, p.y) }), { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
      const w = f.runs[0]!.w;
      const near = says.map((s) => ({ ...s, d: Math.hypot(Math.max(b.x0 - s.p.x, 0, s.p.x - b.x1), Math.max(b.y0 - s.p.y, 0, s.p.y - b.y1)) })).filter((s) => s.d < 1.5 * w).sort((p, q) => p.d - q.d)[0];
      const [p, q] = [away({ x: b.x0, y: b.y0 }), away({ x: b.x1, y: b.y1 })];
      return { ...f, runs: climbed(f.runs, near && { p: near.p, down: near.down }).map((r) => ({ ...r, lines: r.lines.map((l) => ({ a: away(l.a), b: away(l.b) })) })), at: { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, box: { x0: p.x, y0: p.y, x1: q.x, y1: q.y }, said: near?.n ?? null };
    });
  }

  // --- 도면의 것을 따르기 -------------------------------------------------------------------

  /** 도면의 치수에 가장 많이 쓴 스타일과 도면층. 치수가 없으면 지금 것 */
  private dimLook(): { style?: string; layer?: string } {
    const by = new Map<string, { n: number; style: string; layer: string }>();
    for (const e of this.st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) if (e.type === 'DIMENSION') ((k) => ((v) => (v ? void v.n++ : void by.set(k, { n: 1, style: e.dimStyle, layer: e.layer })))(by.get(k)))(`${tableKey(e.dimStyle)}\n${tableKey(e.layer)}`);
    const top = [...by.values()].sort((a, b) => b.n - a.n)[0];
    return top ? { style: top.style, layer: top.layer } : {};
  }
  /** 배치에서 이 모형을 보이는 가장 작은 축척의 분모(도면이 mm일 때). 없으면 0 */
  private smallest(): number {
    const { doc } = this.st;
    return doc.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).flatMap((l) => layoutViewports(doc, l).flatMap((v) => (planView(v) && vpScale(v) > 0 ? [this.k / (vpScale(v) * (l.plot.paperUnits === 0 ? 25.4 : 1))] : []))).reduce((m, v) => Math.max(m, v), 0);
  }
  /** 치수 스타일의 글자 높이(mm) */
  private styleTall(): number {
    const { doc } = this.st;
    const raw = rawDimVars(doc, { dimStyle: this.dimLook().style ?? String(doc.header.get('$DIMSTYLE') ?? 'Standard') } as DimensionEntity);
    return (Number(raw.DIMTXT) || 2.5) * (Number(raw.DIMSCALE) > 0 ? Number(raw.DIMSCALE) : 1) * this.k;
  }
  /** 글자 높이(mm): 고른 것, 읽을 만하면 도면의 치수 글자, 아니면 배치의 축척에서 2.5 mm(배치가 없으면 1/50) */
  tall(): number {
    if (this.cfg.tall) return this.cfg.tall;
    const own = this.styleTall();
    return own >= 40 && own <= 500 ? own : 2.5 * (this.smallest() || 50);
  }
  /** 넣을 도면층: 고른 것, 이름이 계단인 것, 지금 도면층 */
  layer(): string {
    const { doc } = this.st;
    const had = this.cfg.layer && doc.layers.get(tableKey(this.cfg.layer));
    if (had) return had.name;
    const own = [...doc.layers.values()].find((l) => /(?:^|[^A-Z])(?:STAIRS?|STRS|TREPPEN?)(?:$|[^A-Z])|계단|階段|楼梯/i.test(l.name) && !l.name.includes('|') && !l.frozen && !l.off && !l.locked);
    return own?.name ?? currentProps(this.app).layer;
  }

  // --- 그리기 ---------------------------------------------------------------------------

  picture(spec: StairSpec, view: View, tall: number, dims: boolean, level = 1): { pic: Picture; from: Vec2 } {
    const s = stairOf(spec);
    // 평면은 첫 코끝의 바깥 구석, 단면은 첫 챌판이 바닥에 닿는 자리를 찍은 데에
    return view === 'cut' ? { pic: sectionOf(s, tall, dims), from: { x: 0, y: 0 } } : { pic: planOf(s, view as PlanKind, tall, dims, level), from: { x: -spec.nosing, y: 0 } };
  }
  /** 넣을 때의 말(도면 글꼴로 그릴 수 있는 것) */
  private words = (): Promise<Word> => sheetWord(this.app, (w) => void (WORDS.forEach(w), this.texts(w)));

  /** 그림을 블록 안의 객체로. had = 바꾸기 전의 블록(치수의 그림을 이어 쓴다), names = 한 번에 바꾸는 그림들이 나눠 쓰는 새 치수 블록의 이름들 */
  private entities(pic: Picture, from: Vec2, turn: number, spin: number, tall: number, owner: string, word: Word, note: string, had: BlockDef | null, names: Set<string>): { list: Entity[]; ops: EditOp[] } {
    const { st } = this;
    const { doc, session } = st;
    const nh = (): string => session.newHandle();
    const [c, s, k] = [Math.cos(turn), Math.sin(turn), this.k];
    const at = (p: Vec2): { x: number; y: number; z: number } => ((x, y) => ({ x: (x * c - y * s) / k, y: (x * s + y * c) / k, z: 0 }))(p.x - from.x, p.y - from.y);
    const base = (weight: number): object => ({ ...entityDefaults(), handle: nh(), owner, lineweight: weight });
    const line = (pts: readonly Vec2[], pen: Pen, shut: boolean, tip = 0, bows: readonly number[] = []): Entity => {
      const own = pts.map((p, i) => ({ ...at(p), bulge: bows[i] ?? 0, startWidth: 0, endWidth: 0 }));
      const last = own.length - 2;
      if (tip) own[last]!.startWidth = tip / k;
      return { ...base(PENS[pen]), ...(pen === 'walk' ? chain : {}), type: 'LWPOLYLINE', ...packLw(own), closed: shut, plinegen: true, constantWidth: 0, elevation: 0 } as Entity;
    };
    const ops: EditOp[] = [];
    const chain = pic.paths.some((p) => p.pen === 'walk') ? this.chain(tall, ops, names) : {};
    const list: Entity[] = pic.lines.map((l) => ({ ...base(PENS[l.pen]), type: 'LINE', start: at(l.a), end: at(l.b) }) as Entity);
    for (const p of pic.paths) {
      if (!p.head) {
        list.push(line(p.pts, p.pen, !!p.shut, 0, p.bows));
        continue;
      }
      // 끝의 토막을 화살로: 넓이가 0으로 줄어드는 폴리선
      const [a, b] = [p.pts.at(-2)!, p.pts.at(-1)!];
      const long = Math.hypot(b.x - a.x, b.y - a.y);
      const head = Math.min(1.2 * tall, 0.8 * long);
      const neck = { x: b.x - ((b.x - a.x) * head) / long, y: b.y - ((b.y - a.y) * head) / long };
      list.push(line([...p.pts.slice(0, -1), neck, b], p.pen, false, 0.5 * head, p.bows));
    }
    const style = ((n) => (typeof n === 'string' && doc.textStyles.has(tableKey(n)) ? n : 'Standard'))(doc.header.get('$TEXTSTYLE'));
    const text = (t: string, p: Vec2, angle: number, halign: number, h: number): Entity => ({ ...base(-1), type: 'TEXT', text: t, insert: at(p), alignPoint: at(p), halign, valign: 2, height: h / k, rotation: upright(turn + angle + spin) - spin, widthFactor: 1, oblique: 0, style, generation: 0 }) as Entity;
    for (const w of pic.words) list.push(text(w.text, w.at, w.turn, 1, tall));
    if (note) list.push(text(note, { x: 0, y: Math.min(...pic.paths.flatMap((p) => p.pts.map((q) => q.y))) - 5 * tall }, 0, 0, tall));
    const old = (had?.entities ?? []).filter((e): e is DimensionEntity => e.type === 'DIMENSION');
    const look = this.dimLook();
    pic.dims.forEach((g, i) => {
      let d = createLinearDimension(doc, at(g.p), at(g.q), at(g.at), { rotation: turn + g.turn, ucsAngle: -spin, ...look, text: this.dimText(g, look.style, word, tall) });
      withStyleOverrides(doc, d);
      const own = (Number(rawDimVars(doc, d).DIMTXT) || 2.5) * k;
      if (Math.abs(this.styleTall() - tall) > 0.01 * tall) d = applyOverrides(d, { 40: tall / own });
      const was = old[i];
      Object.assign(d, { owner, handle: was?.handle ?? nh(), block: was?.block ?? '' });
      ops.push(...dimensionBlockOps(st, d, !!was, names));
      list.push(d);
    });
    // 줄어든 치수의 그림은 버린다
    for (const d of old.slice(pic.dims.length)) {
      const key = tableKey(d.block);
      const [def, rec] = [doc.blocks.get(key), doc.blockRecords.get(key)];
      if (/^\*D/i.test(d.block) && def) ops.push({ kind: 'blockDef', key, before: def, after: null }, ...(rec ? [{ kind: 'blockRecord', key, before: rec, after: null } as EditOp] : []));
    }
    return { list, ops };
  }
  /** 「8 × 280 = <>」. 앞의 수는 치수가 보이는 단위로, 0.1 mm까지. tall = 글자 높이(mm) */
  private dimText({ p, q, turn, each, say }: Gauge, dimStyle: string | undefined, word: Word, tall: number): string {
    if (say) return `${word(say === 'head' ? '머리 위' : '재는 줄')} <>`;
    if (!each) return '';
    const { doc } = this.st;
    const r = measureVars(doc, { dimStyle: dimStyle ?? String(doc.header.get('$DIMSTYLE') ?? 'Standard') } as DimensionEntity);
    const unit = Number(r.DIMLUNIT) || 2;
    const scale = Math.abs(Number(r.DIMLFAC) || 1);
    const own = this.k / scale;
    const dec = unit === 4 || unit === 5 ? Math.max(4, Number(r.DIMDEC) || 0) : Math.max(0, Math.min(8, Math.ceil(Math.log10(own)) + 1));
    const text = `${each.n} \u00d7 ${formatLinearValue(each.v / own, { unit: unit === 6 ? 2 : unit, dec, zin: unit === 3 || unit === 4 ? 0 : 8, dsep: Number(r.DIMDSEP) || 46, frac: 2, tfac: 1 })} =`;
    // 한 줄로는 보조선과 화살 사이에 들지 않으면 밀려나 이웃한 치수의 글과 겹친다: 두 줄로
    const long = Math.abs((q.x - p.x) * Math.cos(turn) + (q.y - p.y) * Math.sin(turn));
    return `${text}${tall * (0.75 * (text.length + 8) + 2.5) > long ? '\\P' : ' '}<>`;
  }
  /** 단면이 펼친 것이면 그렇다고 적는다 */
  private note = (spec: StairSpec, view: View, word: Word): string => (view !== 'cut' ? '' : spec.form === 'ell' ? word('참에서 펼친 단면') : isWound(spec.form) ? word('재는 줄을 따라 편 단면') : '');
  /** 재는 줄의 쇄선: 도면에 CENTER가 있으면 그것, 없으면 더한다. 한 토막이 글자 높이의 세 배로 보이게. names = 한 번에 바꾸는 그림들이 나눠 쓰는 이름들 */
  private chain(tall: number, ops: EditOp[], names: Set<string>): object {
    const { doc, session } = this.st;
    const key = tableKey('CENTER');
    const [had, metric] = [doc.linetypes.get(key), Number(doc.header.get('$MEASUREMENT') ?? 1) === 1];
    const lt = had ?? makeLinetype(STANDARD_LINETYPES.find((l) => l.name === 'CENTER')!, '', metric);
    const mark = `linetype ${key}`;
    if (!had && !names.has(mark)) (names.add(mark), ops.push({ kind: 'linetype', key, before: null, after: { ...lt, handle: session.newHandle() } }));
    const all = Number(doc.header.get('$LTSCALE')) > 0 ? Number(doc.header.get('$LTSCALE')) : 1;
    return { linetype: lt.name, ltscale: lt.patternLength > 0 ? (3 * tall) / this.k / lt.patternLength / all : 1 };
  }

  /** 그림 하나를 넣는다. at = 도면 좌표, turn = 오르는 쪽. 새 계단이면 그 계단이 고른 것이 된다 */
  async put(view: PlanKind | 'cut', at: Vec2, turn: number, ctx: CommandContext, fresh: StairSpec | null = null): Promise<boolean> {
    const word = await this.words();
    const { app, st, cfg } = this;
    if (app.active !== st || ctx.signal?.aborted) return false;
    if (this.late) this.load();
    const { doc, session } = st;
    const was = fresh ? null : this.mine;
    const spec = fresh ?? this.spec;
    const id = was?.id ?? newUid();
    const name = was?.name ?? freeName(this.own.map((o) => o.name));
    const [tall, dims] = [was?.views[0]?.m.tall ?? this.tall(), cfg.dims];
    const level = view === 'mid' && mixedRises(spec) ? Math.min(spec.floors - 1, cfg.level) : 1;
    const like = was?.views.find((v) => isStairMark(v.e) && v.m.view === view && (v.m.level ?? 1) === level && v.m.dims === dims && Math.abs(Math.sin(v.m.turn - turn)) < 1e-9 && Math.cos(v.m.turn - turn) > 0 && v.e.type === 'INSERT' && Math.abs(v.e.rotation) < 1e-9);
    const ops: EditOp[] = [...missingAppOps(doc, [STAIR_APP], () => session.newHandle())];
    let block = like ? (like.e as InsertEntity).block : '';
    let sum = like?.m.sum ?? 0;
    if (!block) {
      let n = 1;
      const free = (x: string): boolean => !doc.blocks.has(tableKey(x)) && !doc.blockRecords.has(tableKey(x));
      while (!free((block = `STAIR_${n}_${NAMES[view]}`))) n++;
      const made = this.define(block, null, spec, view, turn, 0, tall, dims, word, new Set(), level);
      ops.push(...made.ops);
      sum = made.sum;
    }
    const mark: StairMark = { id, name, view, spec, turn, tall, dims, sum, ...(level > 1 ? { level } : {}) };
    const handle = session.newHandle();
    const props = currentProps(app);
    ops.push({ kind: 'add', block: MODEL_SPACE, entity: { ...entityDefaults(), ...props, layer: this.layer(), type: 'INSERT', handle, owner: doc.blocks.get(MODEL_SPACE)!.recordHandle, block, insert: { ...at, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], xdata: [stairMark(mark)] } as InsertEntity });
    session.commit({ label: 'STAIR', ops, group: ctx.group });
    app.lastCreated = [handle];
    this.id = id;
    this.load();
    return true;
  }
  /** 블록의 정의를 만들거나 바꾸는 일 */
  private define(name: string, before: BlockDef | null, spec: StairSpec, view: View, turn: number, spin: number, tall: number, dims: boolean, word: Word, names = new Set<string>(), level = 1): { ops: EditOp[]; sum: number } {
    const { doc, session } = this.st;
    const recordHandle = before?.recordHandle ?? session.newHandle();
    const { pic, from } = this.picture(spec, view, tall, dims, level);
    const { list, ops } = this.entities(pic, from, turn, spin, tall, recordHandle, word, this.note(spec, view, word), before, names);
    const key = tableKey(name);
    const def: BlockDef = before ? { ...before, entities: list } : { name, handle: session.newHandle(), recordHandle, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, layer: '0', entities: list, endHandle: session.newHandle() };
    return { sum: sumOf(list), ops: [...(before ? [] : [{ kind: 'blockRecord', key, before: null, after: { name, handle: recordHandle, flags: 0, insertUnits: Number(doc.header.get('$INSUNITS') ?? 0) || 0, explodable: true, scalable: true } } as EditOp]), ...ops, { kind: 'blockDef', key, before, after: def }] };
  }

  /**
   * 고른 계단의 값을 바꾼다. 넣은 그림이 있으면 모두 한 번에 다시 그린다. force = 사람이 고친 그림도. 다시 그린 그림의 수. 넣은 그림이 없으면 null
   */
  async change(to: Partial<StairSpec>, ctx: CommandContext, more: { name?: string; tall?: number; force?: boolean } = {}): Promise<number | null> {
    this.kept = { hand: 0, locked: 0 };
    const word = await this.words();
    const { app, st } = this;
    if (app.active !== st || ctx.signal?.aborted) return 0;
    if (this.late) this.load();
    const { mine } = this;
    if (!mine) return (this.set({ spec: { ...this.cfg.spec, ...to } }), null);
    const { doc, session } = st;
    const spec: StairSpec = { ...mine.spec, ...to };
    const free = new Set(unlockedOnly(app, mine.views.map((v) => v.e.handle)));
    const ops: EditOp[] = [];
    const made = new Map<string, number | null>();
    const names = new Set<string>();
    let n = 0;
    const next = (m: StairMark, sum: number, tall = m.tall): StairMark => ({ ...m, name: more.name ?? mine.name, spec, tall, sum });
    for (const { e, m } of mine.views) {
      if (!free.has(e.handle)) {
        this.kept.locked++;
        continue;
      }
      const space = [...doc.blocks].find(([k, b]) => /^\*(MODEL|PAPER)_SPACE/i.test(k) && b.entities.includes(e))![0];
      if (m.view === 'table') {
        const t = placedTable(doc, e.handle);
        const own = t ? refitOps(app, st, t, this.texts(word, spec, more.name ?? mine.name)) : [];
        ops.push(...own.map((o): EditOp => (o.kind === 'modify' && o.after.handle === e.handle ? { ...o, after: marked(o.after, next(m, 0)) } : o)));
        n += own.length ? 1 : 0;
        continue;
      }
      if (e.type !== 'INSERT') continue;
      const key = tableKey(e.block);
      let sum = made.get(key);
      if (sum === undefined) {
        const def = doc.blocks.get(key);
        const tall = more.tall ?? m.tall;
        const by = def ? sumOf(def.entities) : 0;
        // 블록 안을 사람이 고쳤으면 그대로 둔다. 파일로 오가며 흔들린 끝자리는 같은 것이다
        if (!def || (!more.force && Math.abs(by - m.sum) > 1e-6 * (1 + Math.abs(by)))) made.set(key, (sum = null));
        else {
          const got = this.define(def.name, def, spec, m.view, m.turn, e.rotation, tall, m.dims, word, names, m.level);
          ops.push(...got.ops);
          made.set(key, (sum = got.sum));
        }
      }
      if (sum === null) {
        this.kept.hand++;
        continue;
      }
      ops.push({ kind: 'modify', block: space, before: e, after: marked(e, next(m, sum, more.tall)) });
      n++;
    }
    if (ops.length) session.commit({ label: 'STAIR', ops, group: ctx.group });
    this.load();
    return n;
  }

  // --- 표 -------------------------------------------------------------------------------

  /** 단의 표: 구간마다 한 줄. 첫 줄이 제목, 둘째 줄이 머리글 */
  texts(word: Word, spec = this.spec, name = this.mine?.name ?? ''): string[][] {
    const s = stairOf(spec);
    const tiers = tiersOf(s);
    // 층고가 모두 같으면 한 층만 적는다
    const mixed = mixedRises(spec);
    const shown = mixed ? tiers : tiers.slice(0, 1);
    const x = (n: number, v: number): string => `${n} \u00d7 ${short(v)}`;
    const rows: string[][] = [];
    for (const [k, { stair: t, z }] of shown.entries()) {
      const at = (n: number): string => short(z + n * t.h);
      const on = mixed ? `${word('층')} ${k + 1} \u00b7 ` : '';
      if (t.wind) {
        // 돌음계단: 앞의 곧은 데 · 도는 데 · 뒤의 곧은 데. 첫 챌판은 앞의 것이다. 앞이 비어도 그 챌판이 있다
        const { before, k: turns, after, form } = t.wind;
        const list = form === 'spi' ? [[word('돌음'), t.n, t.n - 1]] : [[`${word('구간')} 1`, before + 1, before], [word('돌음'), turns, turns], ...(after ? [[`${word('구간')} 2`, after, after]] : [])];
        let done = 0;
        for (const [label, up, flat] of list as [string, number, number][]) rows.push([on + label, x(up, t.h), x(flat, t.g), short(flat * t.g), at((done += up))]);
        continue;
      }
      t.runs.forEach((r, i) => {
        if (i) rows.push([`${on}${word('참')}`, '', '', short(t.cross), at(r.below)]);
        rows.push([`${on}${word('구간')}${t.runs.length > 1 ? ` ${i + 1}` : ''}`, x(r.n, t.h), x(r.n - 1, t.g), short(r.long), at(r.below + r.n)]);
      });
    }
    const sum = (f: (t: Stair) => number): number => shown.reduce((n, { stair }) => n + f(stair), 0);
    const long = sum((t) => t.runs.reduce((n, r) => n + r.long, 0) + (t.runs.length > 1 ? t.cross : 0));
    const head = headroom(s);
    const cols = 5;
    const more = (label: string, value: string): string[] => [word(label), value, ...Array.from({ length: cols - 2 }, () => '')];
    /** 층마다 다르면 층의 차례로 잇는다 */
    const each = (f: (t: Stair) => string): string => [...new Set(shown.map((t) => f(t.stair)))].length > 1 ? shown.map((t) => f(t.stair)).join(' / ') : f(s);
    return [
      [[word('계단의 단'), name].filter(Boolean).join(' '), ...Array.from({ length: cols - 1 }, () => '')],
      [word('구간'), word('챌판'), word('디딤판'), word('길이(mm)'), word('바닥에서(mm)')],
      ...rows,
      [word('합계'), String(sum((t) => t.n)), String(sum(treadsOf)), short(long), short(mixed ? heightOf(s) : spec.rise)],
      more('폭(mm)', short(spec.width)),
      more('걸음 2 × 챌판 + 디딤판', each((t) => short(paceOf(t)))),
      more('기운 각', each((t) => `${fixed((t.slope * 180) / Math.PI, 1)}\u00b0`)),
      ...(head ? [more('머리 위(mm)', short(head.d))] : []),
      ...(s.wind ? this.windRows(s, word, mixed, more) : []),
    ];
  }
  /** 도는 디딤판마다 안쪽 끝 · 재는 줄 · 바깥 끝의 길이: 현장에서 먹줄을 놓는 값. 나선은 모두 같아 한 줄이다 */
  private windRows(s: Stair, word: Word, mixed: boolean, more: (label: string, value: string) => string[]): string[][] {
    const { wind, spec } = s;
    const list = wind!.treads();
    const spiral = wind!.form === 'spi';
    return [
      more('재는 줄, 안쪽에서(mm)', short(wind!.a)),
      more(spiral ? '가운데 기둥의 지름(mm)' : '안쪽 기둥의 크기(mm)', short(spec.post)),
      ...(spiral ? [more('도는 각', `${fixed((wind!.sweep * 180) / Math.PI, 1)}\u00b0`)] : []),
      [word('도는 디딤판'), word('안쪽 끝(mm)'), word('재는 줄(mm)'), word('바깥 끝(mm)'), word('바닥에서(mm)')],
      ...(spiral ? list.slice(0, 1) : list).map((t, i) => [spiral ? `1 ~ ${list.length}` : String(i + 1), short(t.inner), short(s.g), short(t.outer), spiral || mixed ? '' : short((t.at + 1) * s.h)]),
    ];
  }
  async insertTable(ctx: CommandContext): Promise<boolean> {
    const word = await this.words();
    const { app, st } = this;
    const { mine } = this;
    if (!mine) return false;
    const h = middleTextHeight((st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => e.type !== 'INSERT')) || this.tall() / this.k;
    const mark: StairMark = { id: mine.id, name: mine.name, view: 'table', spec: mine.spec, turn: 0, tall: this.tall(), dims: false, sum: 0 };
    const handle = await placeTable(app, st, ctx, 'STAIR', h, async () => (app.active === st && !ctx.signal?.aborted ? this.texts(word, mine.spec, mine.name) : null), { xdata: [stairMark(mark)] });
    if (handle) this.load();
    return !!handle;
  }

  /** 넣은 값과 어긋난 것과 머리 위의 높이 */
  look(): { stair: Stair; head: Head | null; faults: Fault[] } {
    const { stair } = this;
    const head = headroom(stair);
    return { stair, head, faults: faultsOf(stair, head) };
  }
}
const PENS: Record<Pen, number> = { edge: -1, cut: 50, thin: 18, rail: 18, path: 18, walk: 13 };
const NAMES: Record<PlanKind | 'cut', string> = { low: 'PLAN_LOW', mid: 'PLAN_MID', top: 'PLAN_TOP', cut: 'SECTION' };
const WORDS = ['머리 위', '참에서 펼친 단면', '층', '참', '재는 줄', '재는 줄을 따라 편 단면'];
const marked = (e: Entity, m: StairMark): Entity => {
  const after = { ...e, xdata: [...(e.xdata ?? []).filter((x) => x.app !== STAIR_APP), stairMark(m)] } as Entity;
  delete (after as { dwgRaw?: unknown }).dwgRaw;
  return after;
};
const sameSpec = (a: StairSpec, b: StairSpec): boolean => (Object.keys(a) as (keyof StairSpec)[]).every((k) => a[k] === b[k] || (k === 'rises' && a.rises.length === b.rises.length && a.rises.every((v, i) => Math.abs(v - b.rises[i]!) < 1e-6)) || (typeof a[k] === 'number' && Math.abs((a[k] as number) - (b[k] as number)) < 1e-6));
function freeName(taken: readonly string[]): string {
  for (let n = 1; ; n++) if (!taken.includes(uiFill('계단 {0}', String(n)))) return uiFill('계단 {0}', String(n));
}
/** 구간들을 오르는 차례로: 한 구간의 끝이 다음 구간의 첫 단에 가깝게. 「UP」은 첫 단, 「DN」은 끝 단 곁에 적는다 */
function climbed(runs: readonly FoundRun[], label?: { p: Vec2; down: boolean }): FoundRun[] {
  const mid = (l: Seg): Vec2 => ({ x: (l.a.x + l.b.x) / 2, y: (l.a.y + l.b.y) / 2 });
  const gap = (p: Vec2, q: Vec2): number => Math.hypot(p.x - q.x, p.y - q.y);
  const turned = (r: FoundRun): FoundRun => ({ ...r, lines: [...r.lines].reverse() });
  const ends = (r: FoundRun): [Vec2, Vec2] => [mid(r.lines[0]!), mid(r.lines.at(-1)!)];
  let out = [...runs];
  if (out[1]) {
    const [[a0, a1], [b0, b1]] = [ends(out[0]!), ends(out[1])];
    const best = [[a1, b0, 0, 0], [a1, b1, 0, 1], [a0, b0, 1, 0], [a0, b1, 1, 1]].reduce((m, x) => (gap(x[0] as Vec2, x[1] as Vec2) < gap(m[0] as Vec2, m[1] as Vec2) ? x : m));
    out = [best[2] ? turned(out[0]!) : out[0]!, best[3] ? turned(out[1]) : out[1], ...out.slice(2)];
  }
  if (!label) return out;
  const [first, last] = [ends(out[0]!)[0], ends(out.at(-1)!)[1]];
  return gap(label.p, first) > gap(label.p, last) !== label.down ? out.map(turned).reverse() : out;
}
/** 「UP 18R」 「DN 18」 「18단」에서 단의 수. 없으면 0 */
export function saidRisers(text: string): number {
  const t = text.normalize('NFKC');
  const m = /(?:^|[^A-Z])(?:UP|DN|DOWN|오름|내림|올라감|내려감)[\s.:(\-]{0,3}(\d{1,3})(?!\d|[.,]\d)/i.exec(t) ?? /(?:^|[^\d.,])(\d{1,3})\s?(?:R(?:ISERS?)?(?![A-Z\d])|단(?!면|위|열))/i.exec(t);
  return m ? Number(m[1]) : 0;
}
const all = new WeakMap<DocState, Stairs>();
export function stairsOf(app: App, st: DocState): Stairs {
  let s = all.get(st);
  if (!s) all.set(st, (s = new Stairs(app, st)));
  if (s.late) s.load();
  return s;
}
