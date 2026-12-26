/**
 * 배치 한꺼번에 만들기(LAYOUTSET — 801차)의 차례: 모형의 자리들과 틀, 장마다의 번호 · 이름 · 배치 이름, 만들기 전에 볼 것. 화면(layoutset-ui.ts) 없이 돈다. 셈은 edit/layoutset.
 * 도면마다 하나이고 이 탭에만 있다. 틀은 도면의 배치 하나이고, 다른 도면에서 기억한 틀은 먼저 배치로 넣는다(layoutframes.ts)
 */
import { MODEL_SPACE, type Vec2, tableKey } from '../core/model';
import { slotLines } from '../edit/annot/textslots';
import type { TitleMap } from '../edit/batch/drawntitle';
import { DRAWN } from '../edit/batch/job';
import { NUMBERS, guess } from '../edit/batch/titletags';
import { readTitles } from '../edit/batch/titles';
import { type Frame, fillWords, frameLayouts, freeName, laterNumber, layoutName, readFrame } from '../edit/layoutset/frame';
import { type LayoutJob, type Made, type RegionJob, type RegionNote, Scout, makeLayouts } from '../edit/layoutset/make';
import { type Corners, fitting, shapeOf, turnOf } from '../edit/layoutset/regions';
import type { App } from './app';
import { newGroup } from './annoscale-core';
import type { DocState } from './docstate';

export interface PlanRow extends RegionJob {
  id: number;
  on: boolean;
  /** 틀의 뷰포트를 넘쳐도 그대로 만든다 */
  over: boolean;
}
export interface SheetPlan {
  /** 첫 자리의 번호(id): 손으로 적은 것의 열쇠 */
  id: number;
  rows: (PlanRow | null)[];
  number: string;
  name: string;
  layout: string;
  /** 같은 번호가 이 도면이나 다른 장에 있다 */
  twice: boolean;
}
type Typed = Partial<Pick<SheetPlan, 'number' | 'name' | 'layout'>>;

export const today = (d = new Date()): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export class LayoutPlan {
  rows: PlanRow[] = [];
  /** 틀로 쓸 배치의 이름 */
  from = '';
  /** 한 장에 앉힐 자리의 수. 0이면 틀의 뷰포트 수 */
  per = 0;
  /** 첫 장의 번호. 빈 글이면 틀의 번호 다음 */
  first: string | null = null;
  rule = '{번호} {이름}';
  date = today();
  shrink = true;
  hide = true;
  /** 주석 객체에 고른 축척의 표현을 더한다(807차) */
  annotate = true;
  /** 기억한 틀을 넣어 만든 배치의 이름: 만든 뒤 지울 수 있다 */
  brought = '';
  drop = true;
  /** 틀마다 사람이 고친 글의 꼴 */
  readonly patterns = new Map<string, Map<string, string>>();
  readonly typed = new Map<number, Typed>();
  private serial = 0;
  private seen: { gen: number; from: string; frame: Frame | null } | null = null;
  private scout: { gen: number; scout: Scout } | null = null;
  private numbers: { gen: number; set: Set<string> } | null = null;

  constructor(
    readonly st: DocState,
    readonly maps: () => readonly TitleMap[] = () => [],
  ) {}

  /** 틀로 쓸 수 있는 배치들 */
  layouts = (): string[] => frameLayouts(this.st.doc).map((l) => l.name);
  /** 지금 틀. 배치가 없으면 null */
  frame(): Frame | null {
    const { gen, doc } = this.st;
    if (this.seen?.gen === gen && this.seen.from === this.from) return this.seen.frame;
    const list = frameLayouts(doc);
    const l = list.find((x) => tableKey(x.name) === tableKey(this.from)) ?? list[0];
    this.from = l?.name ?? '';
    this.seen = { gen, from: this.from, frame: l ? readFrame(doc, l, this.maps()) : null };
    return this.seen.frame;
  }
  /** 글마다의 꼴: 사람이 고친 것, 아니면 짐작한 것 */
  patternOf = (at: string): string => this.patterns.get(tableKey(this.from))?.get(at) ?? this.frame()?.texts.find((t) => t.at === at)?.pattern ?? '';
  setPattern(at: string, pattern: string): void {
    const own = this.patterns.get(tableKey(this.from)) ?? new Map<string, string>();
    this.patterns.set(tableKey(this.from), own.set(at, pattern));
  }
  slotsPer(): number {
    const n = this.frame()?.slots.length ?? 1;
    return this.per > 0 ? Math.min(this.per, n) : n;
  }

  add(list: readonly { corners: Corners; name: string }[]): PlanRow[] {
    const frame = this.frame();
    const made = list.map(({ corners, name }): PlanRow => {
      const slot = frame?.slots[this.rows.filter((r) => r.on).length % this.slotsPer()];
      const denom = slot && frame ? fitting(this.st.doc, shapeOf(corners), slot.rect, frame.mm, slot.denom) : 100;
      const row: PlanRow = { id: ++this.serial, corners, name, denom, off: '', state: '', on: true, over: false };
      this.rows.push(row);
      return row;
    });
    return made;
  }
  remove(id: number): void {
    this.rows = this.rows.filter((r) => r.id !== id);
  }
  move(id: number, by: number): void {
    const i = this.rows.findIndex((r) => r.id === id);
    const to = i + by;
    if (i < 0 || to < 0 || to >= this.rows.length) return;
    const [r] = this.rows.splice(i, 1);
    this.rows.splice(to, 0, r!);
  }

  /** 이 도면의 배치에 적힌 번호들 */
  private used(): Set<string> {
    const { gen, doc } = this.st;
    if (this.numbers?.gen !== gen) {
      const set = new Set<string>();
      for (const r of readTitles(doc, this.maps()).rows) {
        const tag = r.block === DRAWN ? '' : guess(r.cells.map((c) => c.tag), NUMBERS.slice(0, 1));
        const cell = r.cells.find((c) => (r.drawn ? c.role === 'number' : tag && c.tag === tag));
        if (cell?.value.trim() && r.place) set.add(tableKey(cell.value.trim()));
      }
      this.numbers = { gen, set };
    }
    return this.numbers!.set;
  }
  /** 첫 번호의 짐작: 틀의 번호 다음에 비어 있는 것 */
  firstNumber(): string {
    if (this.first !== null) return this.first;
    const own = this.frame()?.number.trim() ?? '';
    if (!own) return '';
    const used = this.used();
    for (let i = 1; ; i++) {
      const no = laterNumber(own, i);
      if (!used.has(tableKey(no))) return no;
    }
  }

  sheets(): SheetPlan[] {
    const frame = this.frame();
    const on = this.rows.filter((r) => r.on);
    if (!frame || !on.length) return [];
    const per = this.slotsPer();
    const taken = new Set(this.st.doc.layouts.map((l) => tableKey(l.name)));
    const used = this.used();
    const count = new Map<string, number>();
    const first = this.firstNumber();
    const total = Math.ceil(on.length / per);
    const out = Array.from({ length: total }, (_, i): SheetPlan => {
      const rows = frame.slots.map((_s, k) => (k < per ? (on[i * per + k] ?? null) : null));
      const own = rows.flatMap((r) => (r ? [r] : []));
      const typed = this.typed.get(own[0]!.id) ?? {};
      const number = typed.number ?? laterNumber(first, i);
      const name = typed.name ?? [...new Set(own.map((r) => r.name.trim()))].filter(Boolean).join(' · ');
      const made = layoutName(typed.layout ?? fillWords(this.rule, { number, name, denoms: own.map((r) => r.denom), date: this.date, nth: i + 1, total, spot: 1 }));
      const layout = freeName(made || layoutName(`${i + 1}`), taken);
      taken.add(tableKey(layout));
      const key = tableKey(number.trim());
      if (key) count.set(key, (count.get(key) ?? 0) + 1);
      return { id: own[0]!.id, rows, number, name, layout, twice: !!key && used.has(key) };
    });
    for (const s of out) s.twice ||= (count.get(tableKey(s.number.trim())) ?? 0) > 1;
    return out;
  }
  type(id: number, more: Typed): void {
    this.typed.set(id, { ...this.typed.get(id), ...more });
  }

  /** 자리마다 볼 것 */
  notes(): Map<number, RegionNote> {
    const { gen, doc } = this.st;
    const frame = this.frame();
    if (!frame) return new Map();
    if (this.scout?.gen !== gen) this.scout = { gen, scout: new Scout(doc) };
    const { scout } = this.scout!;
    const slot = new Map(this.sheets().flatMap((s) => s.rows.flatMap((r, i) => (r ? [[r.id, i] as const] : []))));
    return new Map(this.rows.map((r) => [r.id, scout.note(frame, slot.get(r.id) ?? 0, r)]));
  }
  /** 들어가지 않는데 그대로 만들겠다고 하지 않은 자리들 */
  blocked = (notes = this.notes()): PlanRow[] => this.rows.filter((r) => r.on && !r.over && notes.get(r.id)?.fits === false);

  job(): LayoutJob | null {
    const frame = this.frame();
    const sheets = this.sheets();
    if (!frame || !sheets.length) return null;
    return {
      frame: this.from,
      patterns: Object.fromEntries(frame.texts.flatMap((t) => ((p) => (t.field || p === t.text ? [] : [[t.at, p]]))(this.patternOf(t.at)))),
      sheets: sheets.map(({ layout, number, name, rows }) => ({ layout, number, name, regions: rows })),
      shrink: this.shrink,
      hide: this.hide,
      annotate: this.annotate,
      date: this.date,
      drop: this.drop && tableKey(this.brought) === tableKey(this.from) && !!this.brought,
      maps: this.maps(),
    };
  }

  /** 만들고, 만든 자리는 꺼 둔다: 다시 눌러도 두 번 만들지 않는다 */
  make(app: Pick<App, 'text'>): Made {
    const job = this.job();
    if (!job) return { names: [], scales: [], layer: '', annotated: 0 };
    const { st } = this;
    const made = makeLayouts(st.doc, st.session, job, app.text, newGroup());
    // 적은 번호는 다음에 이어서 쓴다. 적지 않았으면 도면에 없는 번호를 다시 찾는다
    if (this.first !== null) this.first = laterNumber(this.first, job.sheets.length);
    for (const r of this.rows) if (r.on) (r.on = false, this.typed.delete(r.id));
    if (job.drop) this.brought = '';
    return made;
  }
}

/**
 * 자리의 이름을 짐작한다: 자리 안과 바로 아래(높이의 1/4까지)에서 가장 큰 글. 도면의 제목은 대개 그렇게 적는다. 비슷하게 큰 글이 또 있으면(방의 이름들) 제목이 아니라고 보고 빈 글을 답한다
 */
export function titleIn(st: DocState, corners: Corners): string {
  const { w, h, angle, cx, cy } = shapeOf(corners);
  const [c, s] = turnOf(angle);
  const inside = (p: Vec2): boolean => {
    const [x, y] = [(p.x - cx) * c + (p.y - cy) * s, -(p.x - cx) * s + (p.y - cy) * c];
    return Math.abs(x) <= w / 2 && y <= h / 2 && y >= -0.75 * h;
  };
  let [best, next] = [{ h: 0, text: '' }, 0];
  for (const e of st.doc.blocks.get(MODEL_SPACE)?.entities ?? []) {
    if ((e.type !== 'TEXT' && e.type !== 'MTEXT') || !inside(e.insert)) continue;
    const text = slotLines(e.text, e.type === 'TEXT' ? 'text' : 'mtext').split('\n')[0]!.trim();
    if (!/\p{L}{2}/u.test(text)) continue;
    if (e.height > best.h) [best, next] = [{ h: e.height, text }, best.h];
    else if (text !== best.text) next = Math.max(next, e.height);
  }
  return next < 0.95 * best.h ? best.text.slice(0, 80) : '';
}
