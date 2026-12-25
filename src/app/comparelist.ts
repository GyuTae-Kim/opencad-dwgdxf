/**
 * 도면 비교의 바뀐 것 목록(COMPARELIST — 785차): 비교가 찾은 차이를 「옮겨짐」 「글이 바뀜」처럼 한 줄씩 말하고, 누르면 그 자리로 간다. CSV로 저장한다.
 * AutoCAD의 도면 비교에는 색과 구름과 이전 · 다음뿐이고 이런 목록이 없어 모두 정한 것이다. 짝짓는 셈은 edit/compare/changes.ts, 판은 comparelist-panel.ts
 *
 *  - 어느 도면이 앞인지: 나중에 저장한 도면이 뒤다(머리말의 저장한 때). 모르거나 비교를 시작할 때 현재 도면을 고친 채였으면 현재 도면이 뒤다. 판에서 바꿀 수 있다
 *  - 비교 설정(문자 · 해치 · 특성 · 허용 오차)을 그대로 따른다. 비교 중에 도면을 고치면 비교가 다시 될 때 목록도 따라간다
 *  - 목록은 열었을 때만 셈하고, 셈하는 동안 화면을 그릴 틈을 준다
 */
import type { CadDocument, Entity } from '../core/model';
import { dirDegText, formatLength } from '../core/units';
import { type Box, unionBox } from '../edit/compare';
import { type Change, listChanges } from '../edit/compare/changes';
import type { ChangeKind, Detail, Motion, Value } from '../edit/compare/relate';
import { isShift } from '../edit/compare/relate';
import { type ExtractResult, toCsv } from '../edit/extract';
import type { App, CommandContext } from './app';
import type { CompareSession } from './compare-session';
import { CompareListPanel } from './comparelist-panel';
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

  constructor(
    readonly app: App,
    readonly s: CompareSession,
  ) {
    this.flip = !s.st.session.dirty && savedAt(s.src.doc) > savedAt(s.st.doc);
    this.panel = new CompareListPanel(this);
  }

  /** 앞뒤 도면과 이름 */
  get before(): { doc: CadDocument; name: string } {
    return this.flip ? { doc: this.s.st.doc, name: this.s.st.name } : { doc: this.s.src.doc, name: this.s.src.name };
  }
  get after(): { doc: CadDocument; name: string } {
    return this.flip ? { doc: this.s.src.doc, name: this.s.src.name } : { doc: this.s.st.doc, name: this.s.st.name };
  }

  get busy(): boolean {
    return this.job !== null;
  }

  swap(): void {
    this.flip = !this.flip;
    this.made = null;
    this.s.mark([], this.flip, -1);
    void this.fresh();
  }

  /** 비교가 알릴 때마다: 결과가 바뀌었을 때만 다시 셈한다 */
  follow(): void {
    if (this.made !== this.s.result && !this.job) void this.fresh();
  }

  /** 비교가 다시 되었으면 다시 셈한다. 셈하는 사이 또 바뀌면 처음부터 */
  async fresh(): Promise<void> {
    while (!this.s.closed && this.made !== this.s.result) {
      this.job ??= this.make().finally(() => (this.job = null));
      this.panel.render();
      await this.job;
    }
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
        options: { tolerance, text, hatch, props },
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

  private places(c: Change): { cur: Box | null; cmp: Box | null; set: number } {
    const [cur, cmp] = this.flip ? [c.before, c.after] : [c.after, c.before];
    const [x, y] = [cur && this.s.placeOf('cur', cur.handle), cmp && this.s.placeOf('cmp', cmp.handle)];
    return { cur: x?.box ?? null, cmp: y?.box ?? null, set: x && x.set >= 0 ? x.set : (y?.set ?? -1) };
  }

  private setOf(c: Change): number {
    return this.places(c).set;
  }

  /** 그 줄의 자리들을 두르고, 둘러싼 상자를 준다. 상자가 없는 것(구성선)이면 null */
  mark(row: Row): Box | null {
    const all = row.of.map((c) => this.places(c));
    const whole = { cur: unionBox(all.map((p) => p.cur)), cmp: unionBox(all.map((p) => p.cmp)) };
    // 아주 많으면 하나하나 두르지 않고 통째로 두른다
    this.s.mark(all.length > 200 ? [whole] : all.map(({ cur, cmp }) => ({ cur, cmp })), this.flip, all[0]?.set ?? -1);
    return unionBox([whole.cur, whole.cmp]);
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

  private groupOf(c: Change): string {
    if (c.bunch >= 0) return `m${c.bunch}`;
    if (c.kinds.length === 1 && c.kinds[0] === 'block' && c.after?.type === 'INSERT') return `b${c.details.map((d) => `${d.label} ${text(d.from)} ${text(d.to)}`).join()} ${c.after.block}`;
    return '';
  }

  /** 보일 줄들. 같은 묶음은 첫째 것의 자리에 한 줄로 선다 */
  rows(): Row[] {
    const list = (this.changes ?? []).filter((c) => !this.kind || c.kinds.includes(this.kind));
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
        const open = this.open.has(k);
        out.push({ id: k, of: g, head: true, child: false, open });
        if (open) for (const x of g) out.push({ id: idOf(x), of: [x], head: false, child: true, open: false });
      } else out.push({ id: idOf(c), of: [c], head: false, child: false, open: false });
    }
    return out;
  }

  fold(row: Row, open: boolean): void {
    if (open) this.open.add(row.id);
    else this.open.delete(row.id);
  }

  // --- 글 ----------------------------------------------------------------------

  private length(v: number): string {
    return trim(formatLength(v, this.s.st.units));
  }

  value(v: Value | undefined): string {
    if (v === null || v === undefined) return uiText('없음');
    if (typeof v === 'string') return v.replace(/\s+/g, ' ').trim() || uiText('빈 글');
    if ('len' in v) return this.length(v.len);
    if ('ang' in v) return `${trim(dirDegText((v.ang * 180) / Math.PI, 3))}°`;
    if ('num' in v) return String(+v.num.toFixed(4));
    if ('color' in v) return uiText(colorText(v.color));
    if ('weight' in v) return uiText(lineweightText(v.weight));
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
    // 아주 조금 돈 것도 0°라고 적지 않는다
    const deg = Math.abs(full) < 1e-9 ? 0 : +(Math.abs(full) < 0.001 ? full.toPrecision(2) : full.toFixed(3));
    const parts = [...(t.mirror ? [uiText('거울에 비춤')] : deg ? [`${deg > 0 ? '↺' : '↻'} ${uiFill('{0}° 돌아감', String(Math.abs(deg)))}`] : []), ...(Math.abs(t.scale - 1) > 1e-9 ? [uiFill('크기 {0}배', String(+t.scale.toFixed(4)))] : [])];
    const far = many ? '' : this.shift(t);
    return [...parts, ...(far ? [far] : [])].join(' · ');
  }

  /** 객체의 이름: 종류와, 도면에 적힌 이름이나 글. plain이면 종류만 */
  name(e: Entity, doc: CadDocument, plain = false): string {
    const kind = uiText(e.type === 'POLYLINE' ? '폴리선' : (TYPE_NAMES[e.type] ?? e.type));
    if (plain) return kind;
    const own = e.type === 'INSERT' ? (e.block.startsWith('*') ? '' : e.block) : e.type === 'TEXT' || e.type === 'ATTDEF' ? e.text : e.type === 'MTEXT' ? plainText(e.text) : e.type === 'MULTILEADER' ? plainText(e.context.text?.text ?? '') : e.type === 'DIMENSION' ? dimDisplayText(doc, e).text : '';
    return own.trim() ? `${kind} ${own.replace(/\s+/g, ' ').trim()}` : kind;
  }

  title(row: Row): { kind: string; name: string } {
    const [c] = row.of as [Change];
    if (!row.head) return { kind: uiText(KINDS[c.kinds[0]!]), name: this.name((c.after ?? c.before)!, c.after ? this.after.doc : this.before.doc, c.kinds.includes('dim') || c.kinds.includes('text')) };
    const types = new Map<string, number>();
    for (const x of row.of) {
      const k = uiText(x.after!.type === 'POLYLINE' ? '폴리선' : (TYPE_NAMES[x.after!.type] ?? x.after!.type));
      types.set(k, (types.get(k) ?? 0) + 1);
    }
    const what = c.motion ? uiFill(isShift(c.motion) ? '{0}개가 함께 옮겨짐' : '{0}개가 함께 돌아감 · 크기 바뀜', String(row.of.length)) : uiFill('블록 {0}개가 함께 바뀜', String(row.of.length));
    return { kind: what, name: c.motion ? [...types].sort((x, y) => y[1] - x[1]).map(([k, n]) => `${k} ${n}`).join(' · ') : this.name(c.after!, this.after.doc) };
  }

  /** 바뀐 점 하나의 글 */
  detail(d: Detail, c: Change): string {
    if (d.kind === 'move' || d.kind === 'turn') if (!d.label && c.motion) return this.motion(c.motion);
    const label = d.own ? d.label : d.label ? uiText(d.label) : uiText(KINDS[d.kind]);
    return d.from === undefined && d.to === undefined ? label : `${label} ${this.value(d.from)} → ${this.value(d.to)}`;
  }

  /** 줄의 둘째 글 */
  about(row: Row): string {
    const [c] = row.of as [Change];
    if (row.head) return c.motion ? this.motion(c.motion, true) : c.details.map((d) => this.detail(d, c)).join(' · ');
    if (!c.details.length) return `${uiText('도면층')} ${(c.after ?? c.before)!.layer}`;
    return c.details.map((d) => this.detail(d, c)).join(' · ');
  }

  /** 견준 것과 견주지 않은 것 */
  notes(): string[] {
    const { text, hatch, props } = this.s.settings;
    const off = [...(text ? [] : [uiText('문자')]), ...(hatch ? [] : [uiText('해치')]), ...(props === 127 ? [] : [uiText('특성(도면층 · 색상 등)')])];
    return [`${uiText('앞 도면')}: ${this.before.name}`, `${uiText('뒤 도면')}: ${this.after.name}`, ...(off.length ? [uiFill('비교 설정에서 꺼 둔 것은 견주지 않았습니다: {0}', off.join(', '))] : []), uiText('똑같은 것이 여럿이라 어느 것이 옮겨졌는지 정할 수 없으면 새로 생김과 지워짐으로 적습니다.')];
  }

  // --- 내보내기 -------------------------------------------------------------------

  csv(): ExtractResult {
    const num = (v: number): string => String(+v.toFixed(6));
    const groups = new Map<number, number>();
    const row = (c: Change, i: number): string[] => {
      const e = (c.after ?? c.before)!;
      const t = c.motion;
      if (c.bunch >= 0 && !groups.has(c.bunch)) groups.set(c.bunch, groups.size + 1);
      const spot = this.places(c);
      const b = unionBox([this.flip === !c.after ? spot.cur : spot.cmp]) ?? unionBox([spot.cur, spot.cmp]);
      const pairs = c.details.filter((d) => d.from !== undefined || d.to !== undefined);
      return [
        String(i + 1),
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
      rows: [...(this.changes ?? []).map(row), [uiText('합계'), '', `${uiFill('바뀜 {0}', String(both))} / ${uiFill('새로 생김 {0}', String(add))} / ${uiFill('지워짐 {0}', String(del))}`, '', '', this.before.name, this.after.name, ...Array<string>(11).fill('')]],
    };
  }

  saveCsv(): void {
    download(new Blob([toCsv(this.csv())], { type: 'text/csv;charset=utf-8' }), uiFill('{0}_바뀐것.csv', baseName(this.after.name)));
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

const made = new WeakMap<CompareSession, CompareList>();

/** COMPARELIST: 비교가 찾은 차이를 목록으로 보인다. arg C면 CSV로 저장한다 */
export async function compareList(app: App, ctx: CommandContext, s: CompareSession, arg: string | undefined, ready: (l: CompareList) => void): Promise<CompareList> {
  let l = made.get(s);
  if (!l) made.set(s, (l = new CompareList(app, s)));
  // 셈을 기다리는 동안 비교를 닫거나 다시 비교해도 판이 따라가게 먼저 넘긴다
  ready(l);
  l.panel.show();
  await l.fresh();
  if (ctx.signal?.aborted || s.closed || !l.changes) return l;
  const { both, add, del } = l.tally();
  ctx.print(l.failed ? uiText('메모리가 모자라 목록을 만들지 못했습니다.') : uiFill('바뀐 것 {0}개, 새로 생김 {1}개, 지워짐 {2}개', String(both), String(add), String(del)), l.failed ? 'err' : 'res');
  if (arg?.trim().toUpperCase().startsWith('C') && l.changes.length) {
    l.saveCsv();
    ctx.print('CSV 파일을 내려받았습니다.');
  }
  return l;
}
