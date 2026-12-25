/**
 * 도면 비교의 바뀐 것 목록(COMPARELIST — 785차): 비교가 찾은 차이를 「옮겨짐」 「글이 바뀜」처럼 한 줄씩 말하고, 누르면 그 자리로 간다. CSV로 저장한다.
 * AutoCAD의 도면 비교에는 색과 구름과 이전 · 다음뿐이고 이런 목록이 없어 모두 정한 것이다. 짝짓는 셈은 edit/compare/changes.ts, 판은 comparelist-panel.ts
 *
 *  - 어느 도면이 앞인지: 나중에 저장한 도면이 뒤다(머리말의 저장한 때). 모르거나 비교를 시작할 때 현재 도면을 고친 채였으면 현재 도면이 뒤다. 판에서 바꿀 수 있다
 *  - 비교 설정(문자 · 해치 · 특성 · 허용 오차)을 그대로 따른다. 비교 중에 도면을 고치면 비교가 다시 될 때 목록도 따라간다
 *  - 목록은 열었을 때만 셈하고, 셈하는 동안 화면을 그릴 틈을 준다
 *  - 외부 참조 비교(XCOMPARE)의 목록도 같다(786차). 거리 · 방향 · 자리는 참조 도면의 좌표와 단위로 적는다: 참조가 놓인 자리가 여럿이어도 답이 하나이고, 그 도면을
 *    바로 열어 비교한 것과 같다. 누르면 이 도면에 놓인 자리로 간다
 *  - 목록이 열린 동안 바뀐 자리의 번호를 화면에 띄우고, 번호를 누르면 그 줄로 온다(788 · 789차 — comparenumbers.ts)
 *  - 줄마다 번호가 있다(786차). 거르거나 펴도 바뀌지 않아 CSV · 도면에 넣은 표와 번호(comparemarks.ts)가 같은 번호로 짝을 이룬다
 */
import type { CadDocument, Entity } from '../core/model';
import { type UnitSettings, dirDegText, formatLength, unitSettings } from '../core/units';
import { type Box, unionBox } from '../edit/compare';
import type { Spot } from '../edit/compare/tags';
import type { Affine } from '../edit/viewtools/xcompare';
import { type Change, listChanges } from '../edit/compare/changes';
import type { ChangeKind, Detail, Motion, Value } from '../edit/compare/relate';
import { isShift } from '../edit/compare/relate';
import { type ExtractResult, toCsv } from '../edit/extract';
import type { App, CommandContext } from './app';
import { type Fill, plainFill } from '../edit/util/fill';
import type { Compared, ListedCompare } from './compare-session';
import { CompareListPanel } from './comparelist-panel';
import { CompareMarks } from './comparemarks';
import { CompareNumbers } from './comparenumbers';
import { baseName, download } from './export';
import { uiFill, uiText } from './i18n-text';
import { TYPE_NAMES, colorText, dimDisplayText, lineweightText, plainText, transparencyText } from './inquiry';
import { sliced } from './roomkeep';

export const KINDS: Readonly<Record<ChangeKind, string>> = {
  text: '글이 바뀜',
  dim: '치수 값이 바뀜',
  attr: '속성 값이 바뀜',
  block: '블록이 바뀜',
  shape: '모양이 바뀜',
  turn: '돌아감 · 크기 바뀜',
  move: '옮겨짐',
  prop: '특성이 바뀜',
  add: '새로 생김',
  del: '지워짐',
};

/** 목록의 한 줄: 바뀐 것 하나이거나, 함께 옮겨지거나 같은 블록 정의를 따라 바뀐 묶음 */
export interface Row {
  id: string;
  /** 줄의 번호. 묶음에 든 것들은 묶음의 번호를 함께 쓴다 */
  no: number;
  /** 묶음의 머리면 담은 것들, 아니면 하나 */
  of: Change[];
  head: boolean;
  child: boolean;
  open: boolean;
}

export interface Tally {
  /** 짝지은 것 */
  both: number;
  add: number;
  del: number;
}

/** 셈하는 사이 비교가 바뀌었다 */
class Moved extends Error {}

export type Word = (ko: string) => string;
/** 바뀐 것 하나가 놓인 자리: 도면의 쪽마다의 상자와 든 변경 세트 */
type Place = Record<'cur' | 'cmp', { box: Box | null; set: number } | null>;
/** 바뀐 객체 하나가 놓인 자리 하나: 상자와, 객체의 좌표를 그 자리로 옮기는 것 */
export interface Part {
  box: Box;
  e: Entity;
  to?: Affine;
}
export interface PartedSpot extends Spot {
  parts: Part[];
}

export class CompareList {
  /** 도면에 놓인 차례의 바뀐 것들. 아직 셈하지 않았으면 null */
  changes: Change[] | null = null;
  /** 보일 갈래. 비면 모두 */
  kind: ChangeKind | '' = '';
  /** 현재 도면이 앞이다 */
  flip: boolean;
  /** 메모리가 모자라거나 셈이 멈추었다 */
  failed = false;
  readonly panel: CompareListPanel;
  private readonly open = new Set<string>();
  private made: unknown = null;
  private job: Promise<void> | null = null;

  /** 도면에 넣는 표와 번호 */
  readonly marks: CompareMarks;
  /** 화면에 띄우는 번호 */
  readonly callouts: CompareNumbers;
  /** 고른 줄의 번호 */
  picked: number | null = null;
  private readonly units: UnitSettings;
  /** 화면의 글이면 화면 언어로, 도면에 넣는 글이면 도면 글꼴로 그릴 수 있는 말로 */
  private word: Word = uiText;
  private onSheet = false;
  /** 그려 둔 자리들. 자리만 바뀌었으면 다시 셈하지 않고 다시 그린다 */
  private seen: unknown = null;

  constructor(
    readonly app: App,
    readonly s: ListedCompare,
  ) {
    const { cur, cmp } = s.pair;
    this.flip = !(cur.doc === s.st.doc && s.st.session.dirty) && savedAt(cmp.doc) > savedAt(cur.doc);
    this.units = s.placed ? unitSettings(cur.doc) : s.st.units;
    this.marks = new CompareMarks(this);
    this.callouts = new CompareNumbers(this);
    this.panel = new CompareListPanel(this);
  }

  /** 앞뒤 도면 */
  get before(): Compared {
    return this.s.pair[this.flip ? 'cur' : 'cmp'];
  }
  get after(): Compared {
    return this.s.pair[this.flip ? 'cmp' : 'cur'];
  }
  nameOf({ name, when }: Compared): string {
    return when ? `${name} (${this.word(when)})` : name;
  }
  private readonly fill: Fill = (tpl, ...v) => plainFill(this.word(tpl), ...v);

  get busy(): boolean {
    return this.job !== null;
  }

  swap(): void {
    this.flip = !this.flip;
    this.made = null;
    this.unmark();
    void this.fresh();
  }

  /** 비교가 알릴 때마다: 결과가 바뀌었을 때만 다시 셈한다 */
  follow(): void {
    if (this.job) return;
    if (this.made !== this.s.result) void this.fresh();
    else if (this.seen !== this.s.diffBoxes) this.panel.render();
    this.seen = this.s.diffBoxes;
  }

  /** 비교가 다시 되었으면 다시 셈한다. 셈하는 사이 또 바뀌면 처음부터 */
  async fresh(): Promise<void> {
    while (!this.s.closed && this.made !== this.s.result) {
      this.job ??= this.make().finally(() => (this.job = null));
      this.panel.render();
      await this.job;
    }
    await this.marks.ready();
    this.seen = this.s.diffBoxes;
    this.panel.render();
  }

  private async make(): Promise<void> {
    const { s, flip } = this;
    const r = s.result;
    if (!r) return;
    const pause = sliced(() => {});
    const rest = async (): Promise<void> => {
      if ((await pause()) && (s.closed || s.result !== r || this.flip !== flip)) throw new Moved();
    };
    const { tolerance, text, hatch, props } = s.settings;
    const [cur, cmp] = [r.onlyCurrent, r.onlyCompare];
    try {
      const list = await listChanges({
        before: this.before.doc,
        after: this.after.doc,
        onlyBefore: flip ? cur : cmp,
        onlyAfter: flip ? cmp : cur,
        renamed: flip ? r.renamed : r.renamed.map(([a, b]) => [b, a] as const),
        options: { tolerance, text, hatch, props, hiddenLayer: s.hiddenLayer ?? (() => false) },
        rest,
      });
      if (s.closed || s.result !== r || this.flip !== flip) return;
      // 구름의 차례(위에서 아래, 왼쪽에서 오른쪽)로 놓는다
      const place = new Map(list.map((c) => [c, this.setOf(c)]));
      const far = (n: number): number => (n < 0 ? Infinity : n);
      this.changes = list.map((c, i) => ({ c, i })).sort((x, y) => (far(place.get(x.c)!) - far(place.get(y.c)!) || 0) || x.i - y.i).map(({ c }) => c);
      this.failed = false;
      this.made = r;
    } catch (e) {
      if (e instanceof Moved) return;
      // 메모리를 잡지 못하는 기기에서도 비교는 그대로 쓸 수 있다
      if (!(e instanceof RangeError)) throw e;
      [this.changes, this.failed, this.made] = [[], true, r];
    }
  }

  // --- 자리 --------------------------------------------------------------------

  /** 놓인 자리마다(도면 비교면 하나) */
  private places(c: Change): Place[] {
    const [cur, cmp] = this.flip ? [c.before, c.after] : [c.after, c.before];
    const x = cur ? this.s.placesOf('cur', cur.handle) : [];
    const y = cmp ? this.s.placesOf('cmp', cmp.handle) : [];
    return Array.from({ length: Math.max(x.length, y.length) }, (_, i) => ({ cur: x[i] ?? null, cmp: y[i] ?? null }));
  }

  private setOf(c: Change): number {
    const [p] = this.places(c);
    return p?.cur && p.cur.set >= 0 ? p.cur.set : (p?.cmp?.set ?? -1);
  }

  /** 그 줄의 자리들을 두르고, 갈 자리의 상자를 준다. 상자가 없는 것(구성선)이면 null. turn = 참조가 여러 곳에 놓였으면 몇째 자리로 갈지 */
  mark(row: Row, turn = 0): Box | null {
    this.picked = row.no;
    const all = row.of.map((c) => this.places(c));
    const n = all.reduce((m, l) => Math.max(m, l.length), 0);
    const whole = Array.from({ length: n }, (_, i) => ({ cur: unionBox(all.map((l) => l[i]?.cur?.box)), cmp: unionBox(all.map((l) => l[i]?.cmp?.box)) }));
    // 아주 많으면 하나하나 두르지 않고 통째로 두른다
    this.s.mark(all.length * n > 200 ? whole : all.flat().map(({ cur, cmp }) => ({ cur: cur?.box ?? null, cmp: cmp?.box ?? null })), this.flip, n ? this.setAt(row.of[0]!, turn % n) : -1);
    const to = whole[n && turn % n];
    return to ? unionBox([to.cur, to.cmp]) : null;
  }
  unmark(): void {
    this.picked = null;
    this.s.mark([], this.flip, -1);
  }
  /** 누르고 있는 동안 앞 도면의 것만 보인다 */
  peek(on: boolean): void {
    this.callouts.hidden = on;
    this.s.peek(on ? (this.flip ? 'cur' : 'cmp') : null);
    this.app.view.requestOverlay();
  }
  private setAt(c: Change, i: number): number {
    const p = this.places(c)[i];
    return p?.cur && p.cur.set >= 0 ? p.cur.set : (p?.cmp?.set ?? -1);
  }

  /**
   * 번호를 붙일 자리: 줄마다, 그 줄의 것이 든 구름마다 하나. 묶음이 여러 구름에 흩어져 있으면 구름마다 같은 번호가, 옮겨진 것이 다른 구름에서 왔으면 있던 자리에도
   * 같은 번호가 붙는다. 그래서 번호가 없는 구름은 없다. lost = 상자를 셈할 수 없어 자리가 없는 줄의 수
   */
  spots(only: ChangeKind | ''): { list: PartedSpot[]; sets: Set<number>; lost: number } {
    const key = [this.changes, this.s.diffBoxes, only];
    if (!this.spotted || key.some((k, i) => k !== this.spotted!.key[i])) this.spotted = { key, ...this.spotsOf(only) };
    return this.spotted;
  }
  private spotted: { key: unknown[]; list: PartedSpot[]; sets: Set<number>; lost: number } | null = null;
  private spotsOf(only: ChangeKind | ''): { list: PartedSpot[]; sets: Set<number>; lost: number } {
    const list: PartedSpot[] = [];
    const { spread } = this.s;
    const sets = new Set<number>();
    let lost = 0;
    for (const row of this.rows(only, true)) {
      // 이 도면에 있는 쪽의 자리를 먼저 본다
      const at = { cur: new Map<number, Box>(), cmp: new Map<number, Box>() };
      const parts = new Map<number, Part[]>();
      for (const c of row.of) {
        const own = this.flip ? { cur: c.before, cmp: c.after } : { cur: c.after, cmp: c.before };
        for (const [i, p] of this.places(c).entries())
          for (const k of ['cur', 'cmp'] as const) {
            const q = p[k];
            if (!q?.box || q.set < 0) continue;
            at[k].set(q.set, unionBox([at[k].get(q.set), q.box])!);
            const to = spread?.[i];
            const part: Part = { box: q.box, e: own[k]!, ...(to ? { to } : {}) };
            const had = parts.get(q.set);
            if (had) had.push(part);
            else parts.set(q.set, [part]);
          }
      }
      const all = new Map([...at.cmp, ...at.cur]);
      if (!all.size) lost++;
      for (const [set, box] of all) {
        list.push({ no: row.no, box, parts: parts.get(set)! });
        sets.add(set);
      }
    }
    return { list, sets, lost };
  }

  // --- 줄 ----------------------------------------------------------------------

  tally(): Tally {
    const t: Tally = { both: 0, add: 0, del: 0 };
    for (const c of this.changes ?? []) t[c.before ? (c.after ? 'both' : 'del') : 'add']++;
    return t;
  }

  /** 갈래마다의 수. 한 객체가 옮겨지면서 글도 바뀌었으면 두 갈래에 다 든다 */
  counts(): Map<ChangeKind, number> {
    const n = new Map<ChangeKind, number>();
    for (const c of this.changes ?? []) for (const k of c.kinds) n.set(k, (n.get(k) ?? 0) + 1);
    return new Map((Object.keys(KINDS) as ChangeKind[]).flatMap((k) => (n.has(k) ? [[k, n.get(k)!] as const] : [])));
  }

  /** 줄의 번호 */
  private no(c: Change): number {
    if (this.numbers.of !== this.changes) {
      const at = new Map<Change, number>();
      const groups = new Map<string, number>();
      let n = 0;
      for (const x of this.changes ?? []) {
        const k = this.groupOf(x);
        const no = (k ? groups.get(k) : undefined) ?? ++n;
        if (k) groups.set(k, no);
        at.set(x, no);
      }
      this.numbers = { of: this.changes, at };
    }
    return this.numbers.at.get(c) ?? 0;
  }
  private numbers: { of: unknown; at: Map<Change, number> } = { of: null, at: new Map() };

  private groupOf(c: Change): string {
    if (c.bunch >= 0) return `m${c.bunch}`;
    if (c.kinds.length === 1 && c.kinds[0] === 'block' && c.after?.type === 'INSERT') return `b${c.details.map((d) => `${d.label} ${text(d.from)} ${text(d.to)}`).join()} ${c.after.block}`;
    return '';
  }

  /** 보일 줄들. 같은 묶음은 첫째 것의 자리에 한 줄로 선다. shut이면 묶음을 펴지 않는다 */
  rows(kind = this.kind, shut = false): Row[] {
    const list = (this.changes ?? []).filter((c) => !kind || c.kinds.includes(kind));
    const groups = new Map<string, Change[]>();
    for (const c of list) {
      const k = this.groupOf(c);
      if (!k) continue;
      const g = groups.get(k);
      if (g) g.push(c);
      else groups.set(k, [c]);
    }
    const out: Row[] = [];
    for (const c of list) {
      const k = this.groupOf(c);
      const g = k ? groups.get(k)! : [c];
      if (g.length > 1) {
        if (g[0] !== c) continue;
        const open = !shut && this.open.has(k);
        out.push({ id: k, no: this.no(c), of: g, head: true, child: false, open });
        if (open) for (const x of g) out.push({ id: idOf(x), no: this.no(x), of: [x], head: false, child: true, open: false });
      } else out.push({ id: idOf(c), no: this.no(c), of: [c], head: false, child: false, open: false });
    }
    return out;
  }

  fold(row: Row, open: boolean): void {
    if (open) this.open.add(row.id);
    else this.open.delete(row.id);
  }

  // --- 글 ----------------------------------------------------------------------

  private length(v: number): string {
    return trim(formatLength(v, this.units));
  }

  value(v: Value | undefined): string {
    if (v === null || v === undefined) return this.word('없음');
    if (typeof v === 'string') return v.replace(/\s+/g, ' ').trim() || this.word('빈 글');
    if ('len' in v) return this.length(v.len);
    if ('ang' in v) return `${trim(dirDegText((v.ang * 180) / Math.PI, 3))}°`;
    if ('num' in v) return String(+v.num.toFixed(4));
    if ('color' in v) return this.word(colorText(v.color));
    if ('weight' in v) return this.word(lineweightText(v.weight));
    return transparencyText(v.clear);
  }

  /** 얼마나 어느 쪽으로: 「↗ 1236.93 (X 1200 · Y 300)」. 높이만 달라졌으면 Z만 */
  shift(t: Motion): string {
    const axes = (['x', 'y', 'z'] as const).flatMap((k) => {
      const s = this.length(t[`d${k}`]);
      return /[1-9]/.test(s) ? [`${k.toUpperCase()} ${s}`] : [];
    });
    if (!axes.length) return '';
    const way = '→↗↑↖←↙↓↘'[(Math.round(Math.atan2(t.dy, t.dx) / (Math.PI / 4)) + 8) % 8]!;
    return axes.every((a) => a.startsWith('Z')) ? axes[0]! : `${way} ${this.length(Math.hypot(t.dx, t.dy, t.dz))} (${axes.join(' · ')})`;
  }

  /** 옮긴 법. 묶음이면 저마다 간 거리가 달라 도는 각과 배율만 적는다 */
  motion(t: Motion, many = false): string {
    if (isShift(t)) return this.shift(t);
    const full = (t.angle * 180) / Math.PI;
    // 아주 조금 돈 것도 0°라고 적지 않는다. 도면 글꼴에는 도는 화살표가 없어 표에는 부호로 적는다(시계 방향이 −)
    const deg = Math.abs(full) < 1e-9 ? 0 : +(Math.abs(full) < 0.001 ? full.toPrecision(2) : full.toFixed(3));
    const parts = [...(t.mirror ? [this.word('거울에 비춤')] : deg ? [this.onSheet ? this.fill('{0}° 돌아감', String(deg)) : `${deg > 0 ? '↺' : '↻'} ${this.fill('{0}° 돌아감', String(Math.abs(deg)))}`] : []), ...(Math.abs(t.scale - 1) > 1e-9 ? [this.fill('크기 {0}배', String(+t.scale.toFixed(4)))] : [])];
    const far = many ? '' : this.shift(t);
    return [...parts, ...(far ? [far] : [])].join(' · ');
  }

  /** 객체의 이름: 종류와, 도면에 적힌 이름이나 글. plain이면 종류만 */
  name(e: Entity, doc: CadDocument, plain = false): string {
    const kind = this.word(e.type === 'POLYLINE' ? '폴리선' : (TYPE_NAMES[e.type] ?? e.type));
    if (plain) return kind;
    const own = e.type === 'INSERT' ? (e.block.startsWith('*') ? '' : e.block) : e.type === 'TEXT' || e.type === 'ATTDEF' ? e.text : e.type === 'MTEXT' ? plainText(e.text) : e.type === 'MULTILEADER' ? plainText(e.context.text?.text ?? '') : e.type === 'DIMENSION' ? dimDisplayText(doc, e).text : '';
    return own.trim() ? `${kind} ${own.replace(/\s+/g, ' ').trim()}` : kind;
  }

  title(row: Row): { kind: string; name: string } {
    const [c] = row.of as [Change];
    if (!row.head) return { kind: this.word(KINDS[c.kinds[0]!]), name: this.name((c.after ?? c.before)!, c.after ? this.after.doc : this.before.doc, c.kinds.includes('dim') || c.kinds.includes('text')) };
    const types = new Map<string, number>();
    for (const x of row.of) {
      const k = x.after!.type === 'POLYLINE' ? 'LWPOLYLINE' : x.after!.type;
      types.set(k, (types.get(k) ?? 0) + 1);
    }
    // 수가 같으면 종류의 정해진 차례로: 놓인 차례를 따르면 같은 도면인데 표의 글이 달라진다
    const rank = (k: string): number => Object.keys(TYPE_NAMES).indexOf(k);
    const what = c.motion ? this.fill(isShift(c.motion) ? '{0}개가 함께 옮겨짐' : '{0}개가 함께 돌아감 · 크기 바뀜', String(row.of.length)) : this.fill('블록 {0}개가 함께 바뀜', String(row.of.length));
    return { kind: what, name: c.motion ? [...types].sort((x, y) => y[1] - x[1] || rank(x[0]) - rank(y[0])).map(([k, n]) => `${this.word(TYPE_NAMES[k] ?? k)} ${n}`).join(' · ') : this.name(c.after!, this.after.doc) };
  }

  /** 바뀐 점 하나의 글 */
  detail(d: Detail, c: Change): string {
    if (d.kind === 'move' || d.kind === 'turn') if (!d.label && c.motion) return this.motion(c.motion);
    const label = d.own ? d.label : d.label ? this.word(d.label) : this.word(KINDS[d.kind]);
    return d.from === undefined && d.to === undefined ? label : `${label} ${this.value(d.from)} → ${this.value(d.to)}`;
  }

  /** 줄의 둘째 글 */
  about(row: Row): string {
    const [c] = row.of as [Change];
    if (row.head) return c.motion ? this.motion(c.motion, true) : c.details.map((d) => this.detail(d, c)).join(' · ');
    if (!c.details.length) return `${this.word('도면층')} ${(c.after ?? c.before)!.layer}`;
    return c.details.map((d) => this.detail(d, c)).join(' · ');
  }

  /** 견준 것과 견주지 않은 것 */
  notes(): string[] {
    const { text, hatch, props } = this.s.settings;
    const off = [...(text ? [] : [uiText('문자')]), ...(hatch ? [] : [uiText('해치')]), ...(props === 127 ? [] : [uiText('특성(도면층 · 색상 등)')])];
    return [`${uiText('앞 도면')}: ${this.nameOf(this.before)}`, `${uiText('뒤 도면')}: ${this.nameOf(this.after)}`, ...(off.length ? [uiFill('비교 설정에서 꺼 둔 것은 견주지 않았습니다: {0}', off.join(', '))] : []), uiText('똑같은 것이 여럿이라 어느 것이 옮겨졌는지 정할 수 없으면 새로 생김과 지워짐으로 적습니다.'), uiText('화면의 「12 ~ 17」은 가까이 있는 것을 묶은 것이고 확대하면 갈라집니다. 놓을 자리가 없는 번호는 적지 않습니다.'), uiText('화면의 번호를 누르면 목록의 그 줄로 갑니다. 묶은 번호는 누를 때마다 다음 줄로 갑니다.'), ...(this.s.result?.marks ? [uiFill('도면에 넣은 바뀐 것 표 · 번호 · 구름 {0}개는 견주지 않았습니다.', String(this.s.result.marks))] : []), ...(this.s.placed ? [uiText('길이 · 방향 · 자리는 참조 도면의 좌표와 단위입니다.')] : []), ...(this.s.placed && this.s.placed.n > 1 ? [uiFill('참조가 {0}곳에 놓여 있습니다. 같은 줄을 다시 누르면 다음 자리로 갑니다.', String(this.s.placed.n))] : [])];
  }

  // --- 내보내기 -------------------------------------------------------------------

  csv(): ExtractResult {
    const num = (v: number): string => String(+v.toFixed(6));
    const groups = new Map<number, number>();
    const row = (c: Change): string[] => {
      const e = (c.after ?? c.before)!;
      const t = c.motion;
      if (c.bunch >= 0 && !groups.has(c.bunch)) groups.set(c.bunch, groups.size + 1);
      const b = this.s.ownBox(this.flip === !c.after ? 'cur' : 'cmp', e.handle);
      const pairs = c.details.filter((d) => d.from !== undefined || d.to !== undefined);
      return [
        String(this.no(c)),
        c.bunch >= 0 ? String(groups.get(c.bunch)) : '',
        c.kinds.map((k) => uiText(KINDS[k])).join(' / '),
        this.name(e, c.after ? this.after.doc : this.before.doc),
        pairs.map((d) => (d.own ? d.label : uiText(d.label))).join(' / '),
        pairs.map((d) => this.value(d.from)).join(' / '),
        pairs.map((d) => this.value(d.to)).join(' / '),
        ...(t ? [num(t.dx), num(t.dy), num(t.dz), t.mirror ? uiText('거울에 비춤') : num((t.angle * 180) / Math.PI), num(t.scale)] : ['', '', '', '', '']),
        c.before?.layer ?? '',
        c.after?.layer ?? '',
        c.before?.handle ?? '',
        c.after?.handle ?? '',
        ...(b ? [num((b.minX + b.maxX) / 2), num((b.minY + b.maxY) / 2)] : ['', '']),
      ];
    };
    const { both, add, del } = this.tally();
    return {
      columns: ['번호', '함께 옮긴 묶음', '갈래', '객체', '바뀐 점', '앞 도면의 값', '뒤 도면의 값', 'X 이동', 'Y 이동', 'Z 이동', '회전(°)', '배율', '앞 도면의 도면층', '뒤 도면의 도면층', '앞 도면의 핸들', '뒤 도면의 핸들', '자리 X', '자리 Y'].map((k) => uiText(k)),
      rows: [...(this.changes ?? []).map((c) => row(c)), [uiText('합계'), '', `${uiFill('바뀜 {0}', String(both))} / ${uiFill('새로 생김 {0}', String(add))} / ${uiFill('지워짐 {0}', String(del))}`, '', '', this.nameOf(this.before), this.nameOf(this.after), ...Array<string>(11).fill('')]],
    };
  }

  saveCsv(): void {
    download(new Blob([toCsv(this.csv())], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_바뀐것.csv', baseName(this.after.name)));
  }

  // --- 도면에 넣는 표(786차) ------------------------------------------------------

  /** 제목 · 머리글 · 줄마다 번호와 바뀐 것과 객체와 내용. 묶음은 한 줄이다. only = 거른 갈래 */
  sheet(only: ChangeKind | '', word: Word): string[][] {
    [this.word, this.onSheet] = [word, true];
    try {
      const about = [...(only ? [word(KINDS[only])] : []), ...(this.s.placed?.turned ? [word('길이와 방향은 참조 도면의 것')] : [])];
      const title = `${[word('바뀐 것 목록'), ...about].join(' · ')} (${this.nameOf(this.before)} → ${this.nameOf(this.after)})`;
      const rows = this.rows(only, true).map((r) => {
        const { kind, name } = this.title(r);
        return [String(r.no), kind, name, this.about(r)];
      });
      return [[title, '', '', ''], ['번호', '바뀐 것', '객체', '내용'].map(word), ...rows];
    } finally {
      [this.word, this.onSheet] = [uiText, false];
    }
  }

  dispose(): void {
    this.panel.dispose();
  }
}

const idOf = (c: Change): string => `${c.before?.handle ?? ''}>${c.after?.handle ?? ''}`;
const text = (v: Value | undefined): string => (typeof v === 'string' ? v : '');
/** 소수 끝의 0을 뗀다(1200.0000 → 1200). 분수 · 지수 꼴은 그대로 */
const trim = (s: string): string => (/^-?\d+\.\d+$/.test(s) ? s.replace(/\.?0+$/, '') : s);

/** 도면을 저장한 때(율리우스일). 모르면 0 */
function savedAt(doc: CadDocument): number {
  for (const k of ['$TDUUPDATE', '$TDUPDATE']) {
    const v = doc.header.get(k);
    if (typeof v === 'number' && v > 0) return v;
  }
  return 0;
}

const made = new WeakMap<ListedCompare, CompareList>();

/** COMPARELIST: 비교가 찾은 차이를 목록으로 보인다. arg는 셈한 뒤에 할 일이다(판의 단추도 부른다): C CSV, T 도면에 표로 넣기, N 번호 넣고 지우기, S 넣은 것을 지금 목록에 맞추기 */
export async function compareList(app: App, ctx: CommandContext, s: ListedCompare, arg: string | undefined, ready: (l: CompareList) => void): Promise<CompareList> {
  let l = made.get(s);
  if (!l) made.set(s, (l = new CompareList(app, s)));
  // 셈을 기다리는 동안 비교를 닫거나 다시 비교해도 판이 따라가게 먼저 넘긴다
  ready(l);
  l.panel.show();
  await l.fresh();
  if (ctx.signal?.aborted || s.closed || !l.changes) return l;
  const want = arg?.trim().toUpperCase().slice(0, 1) ?? '';
  const draws = /^[TNS]$/.test(want) && !app.viewOnly && !l.failed;
  if (!draws) {
    const { both, add, del } = l.tally();
    ctx.print(l.failed ? uiText('메모리가 모자라 목록을 만들지 못했습니다.') : uiFill('바뀐 것 {0}개, 새로 생김 {1}개, 지워짐 {2}개', String(both), String(add), String(del)), l.failed ? 'err' : 'res');
  }
  if (draws && s.st.blockEdit) ctx.print('블록 편집기에서는 쓸 수 없습니다.', 'err');
  else if (draws) await (want === 'T' ? l.marks.insertTable(ctx) : want === 'N' ? l.marks.toggleNumbers(ctx) : l.marks.update(ctx));
  else if (want === 'C' && l.changes.length) {
    l.saveCsv();
    ctx.print('CSV 파일을 내려받았습니다.');
  }
  return l;
}
