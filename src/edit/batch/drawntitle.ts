/**
 * 선과 글로 그린 표제란을 읽는다(796차): 분해한 블록, 이름은 블록 안에 있고 값만 밖에 적은 것, 처음부터 글로 적은 것. 워커에서 돌고 화면을 모른다.
 * 속성이 든 표제란은 titles.ts가 읽고, 여기서는 그런 것을 뺀다.
 *
 * AutoCAD에 없는 기능이라 모두 정한 것이고, 답은 짐작이다. 틀린 값을 넣느니 비워 두는 쪽을 고른다.
 *  - 칸의 이름(titlewords.ts)이 든 칸을 찾고, 값은 같은 글 안 · 같은 칸 안 · 오른쪽 칸 · 아래 칸에서. 오른쪽과 아래가 모두 될 수 있으면 이웃한 이름들이 늘어선 방향을 따르고, 그것도
 *    모르면 읽지 않는다. 옆 칸은 줄이나 열이 딱 맞는 것만이다
 *  - 줄이 여럿인 표 · 개정 이력 · 목록은 표제란이 아니다. 도면 번호나 도면명을 비롯해 칸이 둘은 있어야 표제란이다
 *  - 한 공간에 도면이 여럿이면 테두리마다 한 장이다. 테두리는 네 변이 다 있는 큰 네모이고, 안에 같은 이름의 칸이 든 네모가 둘 넘게 있으면 묶음을 두른 것으로 본다
 *  - 사람이 칸을 찍어 둔 자리표(TitleMap)가 있으면, 테두리의 가로세로 비가 같고 칸의 선도 같은 자리에 있는 도면에서 그 자리의 글을 읽는다(크기가 다르면 비례로)
 */
import type { CadDocument } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { paperInfo } from '../../app/paperinfo';
import { type Box, growBox } from '../geom/math';
import { type Rect, type Seat, Plane, SheetInk, areaOf, holds, inRect } from './titleplane';
import { DRAWN, type DrawingEdits } from './job';
import type { TitleCell, TitleRow } from './titles';
import { type Label, type LabelRole, type TitleRole, LIST_HEAD, fits, isTitleRole, labelsOf, tagOf } from './titlewords';

/** 글로 적은 표제란이 놓인 자리 */
export interface DrawnPlace {
  /** 배치 블록의 열쇠 */
  space: string;
  /** 맨 위 객체들 */
  handles: string[];
  box: Box;
  /** 칸마다의 자리, cells의 차례 */
  boxes: Box[];
  /** 이름은 보이지만 값을 정하지 못한 칸 */
  unsure: string[];
  /** 몇째 도면(sheets의 차례)인지 */
  sheet: number;
  /** 사람이 찍은 자리표로 읽은 칸이 있다 */
  mapped?: true;
}

/** 자리표의 칸 하나 */
export interface MapCell {
  tag: string;
  role?: TitleRole;
  /** 글이 바로 서게 놓은 테두리의 왼쪽 아래를 0, 너비를 1로 본 자리 */
  box: Rect;
  /** 선으로 두른 칸. 아니면 글이 시작하는 자리의 둘레다 */
  lined: boolean;
  /** 그 자리의 칸은 이 이름의 것이 아니다: 읽지 않는다 */
  off?: true;
}
/** 사람이 칸을 찍어 둔 것 */
export interface TitleMap {
  /** 테두리의 높이 / 너비 */
  ratio: number;
  /** 테두리가 없어 용지를 테두리로 본 것 */
  paper: boolean;
  cells: MapCell[];
}

/** 도면 한 장: 배치나, 모형의 테두리 하나 */
export interface DrawnSheet {
  space: string;
  place: string;
  /** 읽은 줄이 있는지 */
  read: boolean;
}

/** 도면 한 장을 칸을 찍을 수 있게 펼친 것. 자리는 모두 자리표와 같은 좌표다 */
export interface SheetView {
  place: string;
  ratio: number;
  paper: boolean;
  /** 곧은 선들: x0, y0, x1, y1 … */
  lines: number[];
  words: { text: string; x: number; y: number; h: number; /** 90도의 수 */ q: number; anchor: 0 | 1 | 2; box: Rect; lined: boolean; seat: Rect }[];
  cells: { tag: string; role?: TitleRole; box: Rect; lined: boolean }[];
}

// --- 칸 읽기 ------------------------------------------------------------------------

type State = 'value' | 'blank' | 'unsure';
interface Read {
  role: LabelRole;
  rank: number;
  tag: string;
  q: number;
  label: Seat | null;
  /** 이름의 칸. 선이 없으면 null */
  cell: Rect | null;
  /** 값의 자리 */
  box: Rect;
  how: 'in' | 'own' | 'right' | 'below' | 'free' | 'map';
  words: Seat[];
  range?: { from: number; to: number };
  text: string;
  state: State;
  /** 쌍점으로 끝났거나 아래를 비워 두고 칸의 위쪽에 적은 이름이 혼자 있다: 값이 옆 칸에 있는지, 같은 칸을 비워 둔 것인지 모른다 */
  alone?: boolean;
  /** 값이 그 칸의 꼴이 아니다(날짜에 사람 이름) */
  odd?: boolean;
  /** 이름과 같은 칸에 적은 값이 이름보다 큰 글자인지 */
  big?: boolean;
  /** 이름만 든 칸의 오른쪽 칸과 아래 칸 */
  sides?: { right: Look; below: Look; above: Look };
  /** 값의 아래가 아니라 위에 적은 이름으로 보인다: 위 칸 */
  over?: Rect;
}
interface Content {
  labels: { s: Seat; l: Label }[];
  plain: Seat[];
  dead: boolean;
}
type Look = { kind: 'none' | 'label' | 'value' | 'empty' | 'dead'; box: Rect; k: Content | null };

const ORDER: readonly LabelRole[] = ['number', 'name', 'project', 'rev', 'date', 'scale', 'job', 'sheet', 'client', 'design', 'drawn', 'check', 'approve', 'kind', 'phase', 'size', 'unit'];
/** 읽는 방향의 자리와 위쪽의 자리 */
const along = (q: number, x: number, y: number): number => [x, y, -x, -y][q]!;
const upward = (q: number, x: number, y: number): number => [y, -x, -y, x][q]!;
const flat = (s: string): string => s.replace(/\s+/g, ' ').trim();
const near = (a: Rect, b: Rect, tol: number): boolean => a.every((v, i) => Math.abs(v - b[i]!) <= tol);

/** 이름을 칸의 위쪽에 적고 값의 자리를 아래에 비워 둔 꼴인지 */
function roomy(s: Seat, c: Rect): boolean {
  const { h } = s.w;
  const [a, b] = [upward(s.q, c[0], c[1]), upward(s.q, c[2], c[3])];
  const line = upward(s.q, s.x, s.y) + s.w.first;
  const [over, under] = [Math.max(a, b) - line, line - (s.w.text.split('\n').length - 1) * 1.67 * h - Math.min(a, b)];
  return under >= 2.7 * h && under > 2 * over + 0.5 * h;
}

const COLON = /[:\uff1a]\s*$/;
/** 「무엇 : 무엇」. 「A1 : 1/100」은 아니다 */
const PAIR = /^(?![A-E]\d\s*[:\uff1a])[^\d:\uff1a]{2,20}\d{0,4}\s*[:\uff1a]/i;

/** a를 b보다 먼저 읽는지: 위의 줄이나, 같은 줄의 왼쪽 */
const ahead = (q: number, a: Seat, b: Seat): boolean => {
  const down = upward(q, a.x, a.y) + a.w.first - upward(q, b.x, b.y) - b.w.first;
  return Math.abs(down) > 0.5 * Math.min(a.w.h, b.w.h) ? down > 0 : along(q, a.x, a.y) < along(q, b.x, b.y);
};

/** 같은 말은 한 번만 가른다: 방 이름처럼 되풀이되는 글이 많다 */
class Known {
  private readonly by = new Map<string, Label[]>();
  of(text: string): Label[] {
    let l = this.by.get(text);
    if (!l) this.by.set(text, (l = labelsOf(text)));
    return l;
  }
}

class Reader {
  private readonly contents = new Map<string, Content>();
  constructor(
    readonly plane: Plane,
    private readonly known: Known,
  ) {}
  labels = (s: Seat): Label[] => (s.q < 0 || s.w.dead ? [] : this.known.of(s.w.text));

  /** 칸에 든 것: 그 칸을 저도 제 칸으로 보는 글만(큰 칸 안의 작은 칸에 든 글은 뺀다) */
  content(c: Rect, h: number): Content {
    // 글자 높이도 열쇠에 든다(797차): 축척이 다른 도면이 섞이면 다른 칸이 같은 열쇠가 되어 표제란 하나를 통째로 놓쳤다
    const key = `${h} ${c.map((v) => Math.round(v / (h * 0.05))).join()}`;
    let k = this.contents.get(key);
    if (k) return k;
    k = { labels: [], plain: [], dead: false };
    for (const s of this.plane.within(c)) {
      const own = this.plane.cellAt(s.x, s.y, h);
      if (!own || !near(own, c, h * 0.5)) continue;
      const l = this.labels(s);
      if (s.w.dead) k.dead = true;
      else if (l.length) for (const x of l) k.labels.push({ s, l: x });
      else k.plain.push(s);
    }
    this.contents.set(key, k);
    return k;
  }

  /** 옆 칸이 무엇인지. 줄이나 열이 맞지 않으면 없는 것이다. role = 묻는 칸: 같은 뜻의 이름이 값에 붙은 것(「축척」 칸의 「SCALE 1:100」)은 값이다 */
  private look(c: Rect, dir: number, h: number, role?: LabelRole): Look {
    const n = this.plane.beside(c, dir, h);
    const none: Look = { kind: 'none', box: c, k: null };
    if (!n || Math.abs(n[(dir + 1) % 2]! - c[(dir + 1) % 2]!) > 0.5 * h || Math.abs(n[((dir + 1) % 2) + 2]! - c[((dir + 1) % 2) + 2]!) > 0.5 * h) return none;
    const k = this.content(n, h);
    // 이름 칸보다 훨씬 큰 글자로 적은 「설계」 · 「INDEX」는 도면명일 수 있다: 이름인지 값인지 모른다
    const word = (role === 'name' || role === 'project') && k.labels.length > 0 && !k.plain.length && k.labels.every((x) => !x.l.value && x.s.w.h >= 1.2 * h);
    if (k.dead || word) return { kind: 'dead', box: n, k };
    if (k.labels.some(({ l }) => !l.value || l.role !== role)) return { kind: 'label', box: n, k };
    return { kind: k.plain.length || k.labels.length ? 'value' : 'empty', box: n, k };
  }

  /** 이름이 든 칸의 값을 찾는다 */
  read(s: Seat, l: Label): Read | null {
    if (l.role === 'list') return null;
    const { plane } = this;
    const { h } = s.w;
    const c = plane.cellAt(s.x, s.y, h);
    const base = { role: l.role, rank: l.rank, tag: l.tag, q: s.q, label: s, cell: c };
    const lost = (more: Partial<Read> = {}): Read => ({ ...base, box: c ?? around(s), how: 'own', words: [], text: '', state: 'unsure', ...more });
    if (l.value) {
      const k = c && this.content(c, h);
      // 이름과 값이 든 글 곁에 다른 글이 있으면, 값이 거기까지 이어지는지 모른다
      if (k?.plain.length && k.labels.length === 1) return lost();
      const value = this.larger(s, l.value);
      const broken = s.w.text[l.value.from - 1] === '\n';
      // 줄만 바꿔 적은 것은 두 말로 적은 이름일 수 있다
      if (!value.text || (c && broken && !value.big && this.doubt(c, s.q, h, l.role))) return lost();
      return { ...base, box: c ?? around(s), how: 'in', words: [s], range: { from: value.from, to: l.value.to }, text: value.text, state: 'value', ...(broken ? { big: value.big } : {}) };
    }
    if (!c) return COLON.test(s.w.text) ? this.beyond(s, base) : null;
    const k = this.content(c, h);
    if (k.dead) return lost();
    const roles = new Set(k.labels.map((x) => x.l.role));
    // 두 말로 나눠 적은 이름은 먼저 읽히는 하나만
    const twice = k.labels.filter((x) => x.l.role === l.role && !x.l.value).map((x) => x.s);
    if (twice.some((x) => x !== s && ahead(s.q, x, s))) return null;
    if (k.plain.length) return roles.size === 1 ? this.own(s, base, c, k) : this.shared(s, base, k);
    if (roles.size > 1) return lost();
    // 표의 머리글이면 제 칸이 아니다
    if (this.header(c, s.q, h)) return null;
    const [right, below, above, left] = [s.q, (s.q + 3) % 4, (s.q + 1) % 4, (s.q + 2) % 4].map((d) => this.look(c, d, h, l.role)) as [Look, Look, Look, Look];
    // 도면명 칸의 아래나 오른쪽에 훨씬 큰 글자로 적은 「설계」 · 「SCALE」은 그 도면의 이름이지 칸의 이름이 아니다: 이웃한 칸을 그 값으로 읽지 않는다. 이름의 칸에는 다른 말로 적은 이름이 함께 있을 수 있다(834차)
    if ([above, left].some((x) => x.kind === 'label' && x.k!.labels.every((p) => (p.l.role === 'name' || p.l.role === 'project') && h >= 1.2 * p.s.w.h) && x.k!.plain.every((p) => h >= 1.2 * p.w.h))) return null;
    const colon = COLON.test(s.w.text);
    // 이름 뒤에 쌍점을 찍는 도면에서 옆 칸도 「무엇 : 무엇」이면 그 칸은 저의 이름과 값이다
    const other = (x: Look): boolean => colon && x.kind === 'value' && x.k!.plain.some((p) => PAIR.test(p.w.text));
    const ok = (x: Look): boolean => (x.kind === 'value' && !other(x)) || x.kind === 'empty';
    /** 이름들이 위아래로 늘어섰으면 값은 오른쪽, 옆으로 늘어섰으면 아래 */
    const names = (x: Look): boolean => x.kind === 'label' && !x.k!.plain.length && x.k!.labels.every((p) => !p.l.value && !roomy(p.s, x.box) && COLON.test(p.s.w.text) === colon) && !this.header(x.box, s.q, h);
    const [column, row] = [names(above) || names(below), names(left) || names(right)];
    let to: Look | null = null;
    if (right.kind === 'dead' || below.kind === 'dead') return lost({ sides: { right, below, above } });
    if (ok(right) && ok(below)) to = column === row ? null : column ? right : below;
    else if (ok(right)) to = row && !column ? null : right;
    else if (ok(below)) to = column && !row ? null : below;
    const sides = { right, below, above };
    if (!to) return lost({ sides, ...(above.kind === 'value' && below.kind === 'none' && right.kind === 'none' ? { over: above.box } : {}) });
    if (to === below ? row && this.listed(s, c, below.box) : this.columned(right.box, s.q, h)) return null;
    if (to === below && this.flipped(above, below, s.q, h)) return lost({ over: above.box });
    return { ...base, ...takenFrom(to, to === right ? 'right' : 'below'), sides, ...((colon || roomy(s, c)) && !(to === right ? column : row) ? { alone: true } : {}) };
  }

  /** 한 글에 줄을 바꿔 적은 값에서, 이름만 한 줄이 먼저 오고 그보다 큰 줄이 뒤에 있으면 앞의 것은 다른 말로 적은 이름이다 */
  private larger(s: Seat, v: NonNullable<Label['value']>): { from: number; text: string; big: boolean } {
    const { sizes, text } = s.w;
    const at = text.slice(0, v.from).split('\n').length - 1;
    if (!sizes || !at) return { from: v.from, text: v.text, big: false };
    const k = sizes.findIndex((h, i) => i >= at && h > 1.15 * sizes[at - 1]!);
    if (k <= at) return { from: v.from, text: v.text, big: k === at };
    const from = text.split('\n').slice(0, k).join('\n').length + 1;
    // 큰 줄이 이 칸의 값 밖이면(칸의 이름과 같은 말) 비워 답한다
    return { from, text: text.slice(from, Math.max(from, v.to)), big: true };
  }

  /** 같은 칸에 적은 값 */
  private own(s: Seat, base: Pick<Read, 'role' | 'rank' | 'tag' | 'q' | 'label' | 'cell'>, c: Rect, k: Content): Read {
    const { h } = s.w;
    // 이름만 한 글이 먼저 있고 그보다 큰 글이 뒤에 있으면, 앞의 것은 다른 말로 적은 이름이다
    const large = k.plain.filter((x) => x.w.h > 1.15 * h);
    const words = large.length ? k.plain.filter((x) => large.includes(x) || !large.every((l) => ahead(s.q, x, l))) : k.plain;
    return { ...base, box: c, how: 'own', words, text: '', state: !large.length && !k.plain.some((x) => x.w.attrib) && this.doubt(c, s.q, h, base.role) ? 'unsure' : 'value', big: large.length > 0 };
  }

  /** 이름보다 크지 않은 글은 모르는 말로 적은 이름일 수 있다: 오른쪽이나 아래에 값의 칸으로 볼 만한 칸이 있으면 어느 것이 값인지 모른다 */
  private doubt(c: Rect, q: number, h: number, role: LabelRole): boolean {
    if ([q, (q + 3) % 4].some((d) => ['value', 'empty', 'dead'].includes(this.look(c, d, h, role).kind))) return true;
    const above = this.look(c, (q + 1) % 4, h, role);
    return above.kind === 'value' && above.k!.plain.some((x) => x.w.h > 1.15 * h);
  }

  /** 이름을 값의 아래에 적은 표제란으로 보이는지: 위 칸에도 글이 있고, 아래 칸의 아래에는 이름만 한 글이 있는데 위 칸의 위에는 그런 것이 없다 */
  private flipped(above: Look, below: Look, q: number, h: number): boolean {
    if (above.kind !== 'value') return false;
    const [under, over] = [this.look(below.box, (q + 3) % 4, h), this.look(above.box, (q + 1) % 4, h)];
    return under.kind === 'value' && small(under, h) && over.kind !== 'label' && !small(over, h);
  }

  /** 그 칸이 머리글이 있는 표의 한 칸인지(서명란의 날짜): 위로 이어진 칸들의 끝에 이름이 있다 */
  private columned(c: Rect, q: number, h: number): boolean {
    for (let at = c, i = 0; i < 40; i++) {
      const n = this.look(at, (q + 1) % 4, h);
      if (n.kind === 'none') return false;
      if (n.kind === 'label') return !n.k!.plain.length && n.k!.labels.every((x) => !x.l.value) && i > 0;
      at = n.box;
    }
    return false;
  }

  /** 이름이 여럿인 칸: 같은 줄에서 다음 이름까지의 글. 어느 이름의 것인지 모르는 글이 하나라도 있으면 읽지 않는다 */
  private shared(s: Seat, base: Pick<Read, 'role' | 'rank' | 'tag' | 'q' | 'label' | 'cell'>, k: Content): Read {
    const line = (x: Seat): number => upward(s.q, x.x, x.y) + x.w.first;
    const at = (x: Seat): number => along(s.q, x.x, x.y) + x.w.left;
    const heads = k.labels.filter((x) => !x.l.value).map((x) => x.s);
    const owner = (x: Seat): Seat | undefined => heads.filter((o) => Math.abs(line(o) - line(x)) <= 0.6 * Math.max(o.w.h, x.w.h) && at(o) < at(x)).sort((p, q) => at(q) - at(p))[0];
    const sure = k.plain.every((x) => x.q === s.q && owner(x)) && heads.every((o) => o.w.h < 1.2 * s.w.h);
    const words = k.plain.filter((x) => owner(x) === s);
    return { ...base, box: base.cell!, how: 'own', words, text: '', state: sure && words.length ? 'value' : 'unsure' };
  }

  /** 칸이 없고 쌍점으로 끝난 이름: 같은 줄 바로 오른쪽의 글 하나 */
  private beyond(s: Seat, base: Pick<Read, 'role' | 'rank' | 'tag' | 'q' | 'label' | 'cell'>): Read | null {
    const { h } = s.w;
    const from = along(s.q, s.x, s.y) + s.w.left + s.w.w;
    const reach = 25 * h;
    const next = this.plane
      .within([s.x - reach, s.y - reach, s.x + reach, s.y + reach])
      .filter((x) => x !== s && x.q === s.q && Math.abs(upward(s.q, x.x, x.y) - upward(s.q, s.x, s.y)) <= 0.5 * Math.max(h, x.w.h))
      .map((x) => ({ x, gap: along(s.q, x.x, x.y) + x.w.left - from }))
      .filter(({ gap }) => gap > -2 * h && gap < 10 * h)
      .sort((a, b) => a.gap - b.gap)[0]?.x;
    if (!next || this.labels(next).length) return null;
    return { ...base, box: around(next), how: 'free', words: [next], text: '', state: 'value' };
  }

  /** 이름의 칸들이 옆으로 늘어선 줄 */
  private rowAt(c: Rect, q: number, h: number): { row: Rect; roles: LabelRole[]; n: number } {
    const key = `${q} ${h} ${c.map((v) => Math.round(v / (h * 0.05))).join()}`;
    let had = this.rows.get(key);
    if (had) return had;
    const roles = this.content(c, h).labels.map((x) => x.l.role);
    let [row, count] = [c, 1];
    for (const dir of [q, (q + 2) % 4])
      for (let at = c, i = 0; i < 40; i++) {
        const n = this.look(at, dir, h);
        if (n.kind !== 'label') break;
        for (const x of n.k!.labels) roles.push(x.l.role);
        at = n.box;
        row = both(row, at);
        count++;
      }
    this.rows.set(key, (had = { row, roles, n: count }));
    return had;
  }
  private readonly rows = new Map<string, { row: Rect; roles: LabelRole[]; n: number }>();

  /** 옆으로 늘어선 이름들이 표의 머리글인지: 목록의 말이 섞였거나(번호 · 내용 · 비고), 개정 이력이다 */
  private header(c: Rect, q: number, h: number): boolean {
    const { roles, n } = this.rowAt(c, q, h);
    if (n < 2) return false;
    return roles.includes('list') || (n > 2 && roles.includes('rev') && roles.includes('date') && !roles.some((r) => r === 'number' || r === 'name' || r === 'scale'));
  }

  /** 그 칸과 나란한 칸들에 이름이 있는지. 셋이 넘는 줄에서 첫 칸만 이름이면 표의 줄 이름이다(서명란의 「날짜」) */
  private beyondRow(c: Rect, q: number, h: number): boolean {
    let [first, others, count] = [false, false, 1];
    for (const dir of [q, (q + 2) % 4])
      for (let at = c, i = 0; i < 40; i++) {
        const n = this.look(at, dir, h);
        if (n.kind === 'none') break;
        count++;
        at = n.box;
        if (n.kind !== 'label') continue;
        if (dir !== q && this.look(at, dir, h).kind === 'none') first = true;
        else others = true;
      }
    return others || (first && count < 3);
  }

  /** 아래에 값이 놓인 이름들이 목록의 머리글인지: 값의 줄이 둘 넘거나, 위에 목록의 제목이 있다 */
  private listed(s: Seat, c: Rect, own: Rect): boolean {
    const { h } = s.w;
    const { row } = this.rowAt(c, s.q, h);
    const next = this.look(own, (s.q + 3) % 4, h);
    // 다음 줄에 알아보는 이름이 하나라도 있으면 표제란의 다음 단이다
    if ((next.kind === 'value' || next.kind === 'empty' || next.kind === 'dead') && !this.beyondRow(next.box, s.q, h)) return true;
    const over = [...row] as Rect;
    if (s.q === 0) over[3] += 6 * h;
    else if (s.q === 1) over[0] -= 6 * h;
    else if (s.q === 2) over[1] -= 6 * h;
    else over[2] += 6 * h;
    // 위 줄의 칸에 적은 값(도면명이 「창호 일람표」)은 제목이 아니다
    const value = (x: Seat): boolean => ((o) => !!o && [(s.q + 1) % 4, (s.q + 2) % 4].some((d) => this.look(o, d, h).kind === 'label'))(this.plane.cellAt(x.x, x.y, h));
    return this.plane.within(over).some((x) => x.w.text.length < 60 && LIST_HEAD.test(x.w.text) && !inRect(row, x.x, x.y) && !value(x));
  }

  /** 어느 쪽인지 모르던 것을 같은 꼴의 다른 칸을 보고 정한다 */
  settle(reads: Read[]): void {
    const known = reads.filter((r) => r.sides && r.state !== 'unsure' && !r.alone).map((r) => ({ r, how: r.how }));
    const gone = new Set<Seat>();
    for (const r of reads) {
      if (!r.sides || roomy(r.label!, r.cell!)) continue;
      const [c, tol] = [r.cell!, 0.5 * r.label!.w.h];
      const same = (o: Rect, i: number): boolean => Math.abs(o[i]! - c[i]!) <= tol && Math.abs(o[i + 2]! - c[i + 2]!) <= tol;
      const kin = known.filter(({ r: { cell: o, q }, r: x }) => x !== r && o && q === r.q && (same(o, 0) || same(o, 1)) && Math.abs(o[2] - o[0] - c[2] + c[0]) <= tol && Math.abs(o[3] - o[1] - c[3] + c[1]) <= tol);
      const across = kin.filter((k) => k.how === 'right').length;
      const how = across * 2 > kin.length ? 'right' : across * 2 < kin.length ? 'below' : null;
      if (!how || (r.state !== 'unsure' && r.how === how)) continue;
      const to = r.sides[how];
      const only = to.kind === 'label' && !to.k!.plain.length && to.k!.labels.length === 1 ? to.k!.labels[0]! : null;
      if (to.kind === 'value' || to.kind === 'empty') Object.assign(r, takenFrom(to, how));
      else if (only && (r.role === 'name' || r.role === 'project')) {
        // 값이 칸의 이름과 같은 말이다(도면명이 「설계」)
        Object.assign(r, takenFrom(to, how));
        gone.add(only.s);
      } else {
        r.state = 'unsure';
        if (how === 'below' && to.kind === 'none' && r.sides.above.kind === 'value') r.over = r.sides.above.box;
      }
    }
    for (const r of reads) for (const x of r.sides ? [r.sides.right, r.sides.below] : []) if (x.kind === 'dead') for (const y of x.k!.labels) gone.add(y.s);
    for (const r of reads) if (r.label && gone.has(r.label)) r.state = 'unsure';
  }

  /**
   * 이름을 값의 아래에 적은 표제란: 맨 아래 이름의 아래에는 칸이 없고 위 칸에 글이 있다. 또는 맨 윗줄의 이름 둘 넘게가 저마다 위에 임자 없는 값을 이고 있다. 그러면 이름들이
   * 가져온 아래 칸은 제 것이 아니다
   */
  upended(reads: Read[], tol: number): void {
    for (const l of touching(reads, tol)) {
      const below = l.filter((r) => r.how === 'below');
      const topped = below.filter((r) => {
        const above = r.sides?.above;
        if (above?.kind !== 'value' || below.some((x) => near(x.box, above.box, tol))) return false;
        const over = this.look(above.box, (r.q + 1) % 4, r.label!.w.h);
        return over.kind !== 'label' && !small(over, r.label!.w.h);
      });
      if (l.some((r) => r.over && r.state === 'unsure') || topped.length > 1) for (const r of below) r.state = 'unsure';
    }
  }
}

/** 이름만 한 글자로만 적은 칸: 모르는 말의 이름일 수 있다 */
const small = (n: Look, h: number): boolean => n.kind !== 'none' && n.k!.plain.length > 0 && n.k!.plain.every((s) => s.w.h <= 1.15 * h);
/** 옆 칸의 글들을 값으로 */
const takenFrom = (x: Look, how: 'right' | 'below'): Pick<Read, 'box' | 'how' | 'words' | 'text' | 'state'> => ((words) => ({ box: x.box, how, words, text: '', state: words.length ? 'value' : 'blank' }))([...x.k!.plain, ...x.k!.labels.map((y) => y.s)]);

const around = (s: Seat): Rect => {
  const [w, h] = [Math.max(s.w.w, s.w.h), s.w.h];
  const a = along(s.q < 0 ? 0 : s.q, s.x, s.y) + s.w.left;
  const u = upward(s.q < 0 ? 0 : s.q, s.x, s.y);
  const lines = s.w.text.split('\n').length - 1;
  return turned(s.q < 0 ? 0 : s.q, [a, u + s.w.first - lines * 1.7 * h - 0.6 * h, a + w, u + s.w.first + 0.6 * h]);
};
/** 읽는 방향으로 잰 네모를 평면의 자리로 */
const turned = (q: number, [a0, u0, a1, u1]: Rect): Rect => (q === 0 ? [a0, u0, a1, u1] : q === 1 ? [-u1, a0, -u0, a1] : q === 2 ? [-a1, -u1, -a0, -u0] : [u0, -a1, u1, -a0]);

// --- 도면마다 나누기 ------------------------------------------------------------------

interface Group {
  reads: Read[];
  frame: Rect | null;
}
const mid = (r: Rect): [number, number] => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
const seatOf = (r: Read): Rect => r.cell ?? r.box;
const both = (a: Rect, b: Rect): Rect => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const inside = (f: Rect, r: Read): boolean => inRect(f, ...mid(seatOf(r)));
const has = (l: readonly Read[], role: LabelRole): boolean => l.some((r) => r.role === role);

/** 테두리마다 나눈다. 같은 이름(번호나 도면명)의 칸이 든 네모가 둘 넘게 든 네모는 묶음을 두른 것이다 */
function split(reads: readonly Read[], rects: readonly Rect[], tol: number): Group[] {
  const out: Group[] = [];
  const rest = new Set(reads);
  const go = (list: readonly Read[], from: readonly Rect[]): void => {
    for (const f of from) {
      const own = list.filter((r) => rest.has(r) && inside(f, r));
      // 표제란만 두른 네모는 테두리가 아니다
      if (own.length < 2 || areaOf(f) < 2 * areaOf(own.reduce((b, r) => both(b, both(seatOf(r), r.box)), seatOf(own[0]!)))) continue;
      const within = from.filter((x) => x !== f && holds(f, x, tol) && areaOf(x) < 0.95 * areaOf(f));
      const kids: Rect[] = [];
      for (const x of within) if (!kids.some((k) => holds(k, x, tol) || (Math.min(k[2], x[2]) - Math.max(k[0], x[0]) > tol && Math.min(k[3], x[3]) - Math.max(k[1], x[1]) > tol)) && own.filter((r) => inside(x, r)).length > 1) kids.push(x);
      const many = (role: LabelRole): boolean => kids.filter((k) => has(own.filter((r) => inside(k, r)), role)).length > 1;
      if (many('number') || many('name')) {
        go(own, within);
        continue;
      }
      for (const l of apart(own, tol)) out.push({ reads: l, frame: f });
      for (const r of own) rest.delete(r);
    }
  };
  go(reads, rects);
  // 테두리가 없으면 가까운 칸끼리. 사이에 이름을 모르는 칸이 끼어도 한 표제란이다
  for (const near of touching([...rest], 120 * tol)) for (const l of apart(near, tol)) out.push({ reads: l, frame: null });
  return out;
}

/** 이어진 칸끼리 묶는다 */
function touching(list: readonly Read[], tol: number): Read[][] {
  const out: { box: Rect; l: Read[] }[] = [];
  for (const r of list) {
    let own = { box: both(seatOf(r), r.box), l: [r] };
    const slack = Math.max(tol, 1.5 * (r.label?.w.h ?? 0));
    for (let i = out.length - 1; i >= 0; i--) {
      const o = out[i]!;
      if (o.box[0] > own.box[2] + slack || o.box[2] < own.box[0] - slack || o.box[1] > own.box[3] + slack || o.box[3] < own.box[1] - slack) continue;
      own = { box: both(o.box, own.box), l: [...o.l, ...own.l] };
      out.splice(i, 1);
    }
    out.push(own);
  }
  return out.map((o) => o.l);
}

/** 테두리 하나에 번호가 여럿이면(맞붙여 늘어놓아 저마다의 네모를 찾지 못한 도면들) 이어진 칸끼리 */
function apart(list: Read[], tol: number): Read[][] {
  const numbers = new Set(list.filter((r) => r.role === 'number' && r.state === 'value').map((r) => `${r.tag} ${r.words.map((s) => s.w.at).join()}`));
  if (numbers.size < 2) return [list];
  const all = touching(list, tol);
  const parts = all.filter((l) => has(l, 'number'));
  if (parts.length < 2) return [list];
  // 번호가 없는 토막은 가장 가까운 표제란의 것이다. 같은 이름의 칸이 이미 있으면 따로 둔다
  const box = (l: readonly Read[]): Rect => l.reduce((b, r) => both(b, both(seatOf(r), r.box)), seatOf(l[0]!));
  const gap = (a: Rect, b: Rect): number => Math.hypot(Math.max(0, a[0] - b[2], b[0] - a[2]), Math.max(0, a[1] - b[3], b[1] - a[3]));
  for (const l of all.filter((x) => !parts.includes(x))) {
    const to = parts.filter((p) => !p.some((r) => l.some((x) => x.tag === r.tag))).sort((p, q) => gap(box(p), box(l)) - gap(box(q), box(l)))[0];
    if (!to) parts.push(l);
    else for (const r of l) to.push(r);
  }
  return parts;
}

// --- 줄 만들기 -----------------------------------------------------------------------

/** 글들을 한 값으로: 위에서 아래로, 왼쪽에서 오른쪽으로. 똑같이 겹쳐 적은 것은 하나로 본다. at은 job.ts expandCell이 푼다 */
function compose(q: number, words: readonly Seat[], range?: Read['range']): { text: string; at: string; many: boolean } {
  const line = (s: Seat): number => upward(q, s.x, s.y) + s.w.first;
  const at = (s: Seat): number => along(q, s.x, s.y) + s.w.left;
  const lines: { y: number; l: Seat[] }[] = [];
  for (const s of [...words].sort((a, b) => line(b) - line(a))) {
    const last = lines.at(-1);
    if (last && last.y - line(s) <= 0.6 * Math.max(s.w.h, last.l[0]!.w.h)) last.l.push(s);
    else lines.push({ y: line(s), l: [s] });
  }
  const twin = (a: Seat, b: Seat): boolean => a.w.text === b.w.text && Math.abs(a.x - b.x) <= 0.4 * a.w.h && Math.abs(a.y - b.y) <= 0.4 * a.w.h;
  const rows = lines.map(({ l }) => {
    const own: Seat[][] = [];
    for (const s of l.sort((a, b) => at(a) - at(b))) {
      const had = own.find((g) => twin(g[0]!, s));
      if (had) had.push(s);
      else own.push([s]);
    }
    return own;
  });
  const key = (g: Seat[]): string => ((n) => g.map((s) => s.w.at).join('=') + (n > 1 && !range ? `*${n}` : ''))(g[0]!.w.text.split('\n').length);
  const one = words.length === 1 ? words[0]! : null;
  return {
    text: rows.map((r) => r.map((g) => (g.length ? g[0]!.w.text.trim() : '')).join(' ')).join('\n'),
    at: rows.map((r) => r.map(key).join('&')).join('/') + (range ? `#${range.from}-${range.to}` : ''),
    many: one ? one.w.slot.mode === 'mtext' : rows.length > 1,
  };
}

/** 표제란 하나의 줄. 표제란으로 볼 수 없으면 null */
function rowOf(g: Group, plane: Plane, ink: SheetInk, uses: ReadonlyMap<string, number>, place: string, sheet: number): TitleRow | null {
  const lined = g.reads.filter((r) => r.cell || r.how === 'map');
  const head = (l: readonly Read[]): boolean => l.some((r) => r.state !== 'unsure' && (r.role === 'number' || r.role === 'name'));
  // 칸이 있는 표제란이 있으면, 칸 없이 적은 것(그림 아래의 「SCALE : 1/50」)은 그림의 것이다
  const own = lined.some((r) => r.role === 'number' || r.role === 'name') ? lined : g.reads;
  // 표제란에서 떨어진 네모 안에 적은 「SCALE : 1/50」도 그림의 것이다
  const titled = (l: readonly Read[]): boolean => has(l, 'number') || has(l, 'name');
  const parts = touching(own, median(own.map((r) => r.label?.w.h ?? 0)));
  const list = parts.some(titled) ? parts.filter((l) => titled(l) || l.some((r) => r.how !== 'in')).flat() : own;
  const pairs = list.some((r) => r.how === 'in' || r.how === 'own');
  const big = list.some((r) => r.big);
  for (const r of list) {
    // 이 표제란은 이름과 값을 한 칸에 적는다: 혼자 있는 이름은 값을 비워 둔 것일 수 있다
    if (r.alone && pairs) r.state = 'unsure';
    // 값을 이름보다 크게 적는 표제란에서 이름만 한 글뿐이면, 다른 말로 적은 이름이고 값은 비어 있을 수 있다
    if (big && r.big === false && !r.words.some((s) => s.w.attrib)) r.state = 'unsure';
    if (r.state !== 'value') continue;
    if (!r.text) r.text = compose(r.q, r.words).text;
    if (!r.text.trim()) r.state = 'blank';
    else if (r.how !== 'map' && !fits(r.role, r.text)) [r.state, r.odd] = ['unsure', true];
  }
  // 옆 칸이나 아래 칸에서 가져온 번호 · 축척 · 날짜의 반이 그런 꼴이 아니면, 칸을 한 칸씩 어긋나게 짚은 것이다
  for (const how of ['right', 'below'] as const) {
    const own = list.filter((r) => r.how === how);
    const typed = own.filter((r) => ['number', 'scale', 'date'].includes(r.role) && (r.odd || r.state === 'value'));
    if (typed.length && typed.filter((r) => r.odd).length * 2 >= typed.length) for (const r of own) r.state = 'unsure';
  }
  const by = new Map<string, Read>();
  const unsure = new Set<string>();
  for (const r of [...list].sort((a, b) => +(b.how === 'map') - +(a.how === 'map') || ORDER.indexOf(a.role) - ORDER.indexOf(b.role) || a.rank - b.rank)) {
    const had = by.get(r.tag);
    if (had?.how === 'map') continue;
    // 같은 이름이 둘이고 값이 다르면 어느 것인지 모른다
    if (r.state === 'unsure' || (had && (had.state !== r.state || flat(had.text) !== flat(r.text)))) unsure.add(r.tag);
    else if (!had) by.set(r.tag, r);
  }
  for (const t of unsure) if (by.get(t)?.how !== 'map') by.delete(t);
  const reads = [...by.values()];
  const mapped = reads.some((r) => r.how === 'map');
  if (!mapped) {
    if (reads.length < 2 || !head(reads)) return null;
    if (own !== lined && !(reads.length > 2 && has(reads, 'number') && has(reads, 'name'))) return null;
  }
  if (!reads.length) return null;
  // 속성으로 된 표제란은 titles.ts가 읽었다
  const byAttrib = (r: Read): boolean => r.words.length > 0 && r.words.every((s) => s.w.attrib);
  if (!mapped && (reads.some((r) => (r.role === 'number' || r.role === 'name') && byAttrib(r)) || reads.filter(byAttrib).length * 2 > reads.filter((r) => r.words.length).length)) return null;
  const cells = reads.map((r, i): TitleCell => {
    const role = isTitleRole(r.role) ? { role: r.role } : {};
    if (r.state === 'blank' && !r.words.length) return { at: `!${r.label?.w.at ?? `${sheet}.${i}`}`, tag: r.tag, value: '', hold: 'blank', ...role };
    const { at, many } = compose(r.q, r.words, r.range);
    const w = r.words.map((s) => s.w);
    const hold = w.some((x) => x.slot.field || x.slot.shut) ? 'field' : w.some((x) => x.constant) ? 'constant' : w.some((x) => (uses.get(x.home) ?? 0) > 1 && !x.attrib) ? 'shared' : undefined;
    return { at, tag: r.tag, value: r.text, ...(many ? { many: true as const } : {}), ...(hold ? { hold } : {}), ...role };
  });
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  const boxes = reads.map((r) => plane.world(r.box));
  for (const b of [...boxes, ...reads.flatMap((r) => (r.cell ? [plane.world(r.cell)] : []))]) {
    growBox(box, b.minX, b.minY);
    growBox(box, b.maxX, b.maxY);
  }
  const seats = reads.flatMap((r) => [...(r.label ? [r.label] : []), ...r.words]);
  return {
    place,
    inBlock: false,
    block: DRAWN,
    handle: seats[0]?.w.top ?? `${sheet}`,
    locked: reads.some((r) => r.words.some((s) => s.w.locked)),
    cells,
    drawn: { space: ink.space, handles: [...new Set(seats.map((s) => s.w.top))], box, boxes, unsure: [...unsure].filter((t) => !by.has(t)), sheet, ...(mapped ? { mapped: true as const } : {}) },
  };
}

// --- 자리표 ------------------------------------------------------------------------

/** 테두리 안에서 가장 많은 글이 선 방향 */
function turnOf(plane: Plane, f: Rect): number {
  const n = [0, 0, 0, 0];
  for (const s of plane.within(f)) if (s.q >= 0) n[s.q]!++;
  return n.reduce((m, v, i) => (v > n[m]! ? i : m), 0);
}
/** 자리표의 좌표와 평면의 좌표를 오간다 */
function spread(f: Rect, q: number): { w: number; ratio: number; out: (r: Rect) => Rect; into: (r: Rect) => Rect } {
  const [w, h] = q % 2 ? [f[3] - f[1], f[2] - f[0]] : [f[2] - f[0], f[3] - f[1]];
  // 읽는 방향으로 잰 테두리의 왼쪽 아래
  const [a, u] = [[f[0], f[1]], [f[1], -f[2]], [-f[2], -f[3]], [-f[3], f[0]]][q]! as [number, number];
  return {
    w,
    ratio: h / w,
    out: (r) => turned(q, [a + r[0] * w, u + r[1] * w, a + r[2] * w, u + r[3] * w]),
    into: (r) => {
      const back = turned((4 - q) % 4, r);
      return [(back[0] - a) / w, (back[1] - u) / w, (back[2] - a) / w, (back[3] - u) / w];
    },
  };
}

/** 자리표의 자리에서 읽은 칸들. 이 테두리의 것이 아니면 null */
function mapped(reader: Reader, f: Rect, paper: boolean, map: TitleMap): Read[] | null {
  if (map.paper !== paper) return null;
  const { plane } = reader;
  const q = turnOf(plane, f);
  const k = spread(f, q);
  if (Math.abs(k.ratio / map.ratio - 1) > 0.005) return null;
  const out: Read[] = [];
  let hit = 0;
  for (const m of map.cells) {
    const at = k.out(m.box);
    const base = { role: (m.role ?? 'kind') as LabelRole, rank: 0, tag: m.tag, q, label: null, cell: null, box: at, how: 'map' as const, text: '' };
    if (m.lined) {
      const h = Math.min(k.w / 200, (at[2] - at[0]) / 3, (at[3] - at[1]) / 1.5);
      const c = plane.cellAt(...mid(at), h);
      if (!c || !near(c, at, k.w * 0.006)) continue;
      hit++;
      if (m.off) continue;
      const own = reader.content(c, h);
      if (own.dead) continue;
      // 이름과 값을 한 글에 적은 칸이면 값만
      const pair = own.labels.filter((x) => x.l.value);
      if (!own.plain.length && pair.length === 1) {
        const { s, l } = pair[0]!;
        out.push({ ...base, box: c, words: [s], range: { from: l.value!.from, to: l.value!.to }, text: l.value!.text, state: 'value' });
      } else if (pair.length) continue;
      else out.push({ ...base, box: c, words: own.plain, state: own.plain.length ? 'value' : 'blank' });
      continue;
    }
    const words = plane.within(at).filter((s) => !s.w.dead);
    if (!words.length) continue;
    hit++;
    if (m.off) continue;
    const pair = words.length === 1 ? reader.labels(words[0]!).filter((l) => l.value) : [];
    const own = pair.length === 1 ? { range: { from: pair[0]!.value!.from, to: pair[0]!.value!.to }, text: pair[0]!.value!.text } : {};
    out.push({ ...base, words, state: 'value', ...own });
  }
  // 선으로 두른 칸이 반 넘게 어긋나면 이 테두리의 자리표가 아니다
  return hit && hit * 2 >= map.cells.length ? out : null;
}

// --- 도면 하나 -----------------------------------------------------------------------

interface Found {
  rows: TitleRow[];
  sheets: DrawnSheet[];
  /** n째 도면을 펼친다 */
  view: (n: number) => SheetView | null;
}

/** 공간마다의 이름: 모형은 빈 글 */
function spacesOf(doc: CadDocument): { key: string; place: string }[] {
  const tabs = [...doc.layouts].sort((a, b) => a.tabOrder - b.tabOrder);
  const names = new Map(tabs.map((l) => [tableKey(l.blockName), l.name]));
  return [...new Set([MODEL_SPACE, ...names.keys()])].filter((k) => doc.blocks.has(k)).map((key) => ({ key, place: key === MODEL_SPACE ? '' : (names.get(key) ?? key) }));
}

const HALF = Math.PI / 2;
/** 글의 방향들을 90도 안의 각으로 모은다 */
function turns(dirs: readonly number[]): number[] {
  const out: number[] = [];
  for (const d of dirs) {
    let t = d - Math.floor(d / HALF) * HALF;
    if (HALF - t < 0.003) t = 0;
    if (!out.some((o) => Math.abs(o - t) < 0.003)) out.push(t < 0.003 ? 0 : t);
  }
  return out;
}
const median = (l: readonly number[]): number => [...l].sort((a, b) => a - b)[l.length >> 1] ?? 0;

/** 글로 적은 표제란들. look = 읽은 줄이 없는 도면도 찍을 수 있게 늘어놓는다 */
export function readDrawn(doc: CadDocument, maps: readonly TitleMap[] = [], look = false): Found {
  const known = new Known();
  const uses = new Map<string, number>();
  const inks = spacesOf(doc).map(({ key, place }) => ({ ink: new SheetInk(doc, key, uses), place }));
  const found: Found = { rows: [], sheets: [], view: () => null };
  const opened: (() => SheetView)[] = [];
  for (const { ink, place } of inks) {
    const { words } = ink;
    const named = words.filter((w) => !w.dead && known.of(w.text).some((l) => l.role === 'number' || l.role === 'name'));
    if (!named.length && !maps.length && !(look && words.length)) continue;
    const all = new Set(words.filter((w) => !w.dead && known.of(w.text).length));
    const layout = doc.layouts.find((l) => tableKey(l.blockName) === ink.space);
    const list: { g: Group; plane: Plane; paper: boolean }[] = [];
    for (const turn of turns([...named.map((w) => w.dir), ...(maps.length || look ? [0] : [])])) {
      const plane = new Plane(words, ink.segments(), turn);
      const reader = new Reader(plane, known);
      const reads = plane.sets.filter((s) => all.has(s.w)).flatMap((s) => reader.labels(s).flatMap((l) => reader.read(s, l) ?? []));
      reader.settle(reads);
      const small = median(reads.length ? reads.map((r) => r.label!.w.h) : words.map((w) => w.h));
      reader.upended(reads, 0.5 * small);
      const heads = reads.filter((r) => r.role === 'number' || r.role === 'name').map((r) => mid(seatOf(r)));
      const rects = plane.frames(60 * small, 0.25 * small, maps.length || look ? undefined : (r) => heads.some(([x, y]) => inRect(r, x, y)));
      const p = layout && ink.space !== MODEL_SPACE && turn === 0 ? paperInfo(layout, null) : null;
      const paper: Rect | null = p && p.maxX > p.minX && p.maxY > p.minY ? [p.minX, p.minY, p.maxX, p.maxY] : null;
      let groups = split(reads, rects, 0.5 * small);
      // 테두리가 없는 배치는 통째로 한 장이고, 용지가 테두리다
      const bare = groups.filter((g) => !g.frame);
      if (ink.space !== MODEL_SPACE && bare.length) groups = [...groups.filter((g) => g.frame), { reads: bare.flatMap((g) => g.reads), frame: null }];
      const own = groups.map((g) => ({ g, plane, paper: !g.frame && !!paper }));
      const taken: Rect[] = [];
      for (const x of own) {
        const f = x.g.frame ?? (x.paper ? paper : null);
        if (f) taken.push(f);
        const more = f && first(maps, (m) => ((reads) => reads && { m, reads })(mapped(reader, f, x.paper, m)));
        if (!more) continue;
        // 찍은 칸은 짐작한 칸을 갈음한다: 같은 이름과 같은 뜻
        const off = (r: Read): boolean => more.m.cells.some((c) => c.tag === r.tag || (c.role && c.role === r.role));
        x.g.reads = [...x.g.reads.filter((r) => !off(r)), ...more.reads];
      }
      // 이름을 하나도 알아보지 못한 도면
      const free = (f: Rect): boolean => !taken.some((t) => holds(t, f, small) || holds(f, t, small));
      for (const [f, isPaper] of [...rects.map((r) => [r, false] as const), ...(paper ? [[paper, true] as const] : [])]) {
        if (!free(f)) continue;
        const reads = first(maps, (m) => mapped(reader, f, isPaper, m));
        if (!reads && !(look && plane.within(f).length > 1)) continue;
        taken.push(f);
        own.push({ g: { reads: reads ?? [], frame: isPaper ? null : f }, plane, paper: isPaper });
      }
      for (const x of own) list.push(x.paper ? { ...x, g: { ...x.g, frame: x.g.frame ?? paper } } : x);
    }
    // 읽는 차례: 위에서 아래로, 왼쪽에서 오른쪽으로
    const spot = (x: (typeof list)[number]): Box => x.plane.world(x.g.frame ?? seatOf(x.g.reads[0]!));
    const at = new Map(list.map((x) => [x, spot(x)]));
    list.sort((a, b) => {
      const [p, q] = [at.get(a)!, at.get(b)!];
      const same = Math.min(p.maxY, q.maxY) - Math.max(p.minY, q.minY) > 0.5 * Math.min(p.maxY - p.minY, q.maxY - q.minY);
      return same ? p.minX - q.minX : q.maxY - p.maxY;
    });
    for (const { g, plane, paper } of list) {
      const n = found.sheets.length;
      const row = rowOf(g, plane, ink, uses, place, n);
      if (!row && !(look && g.frame)) continue;
      if (row) found.rows.push(row);
      found.sheets.push({ space: ink.space, place, read: !!row });
      opened.push(() => viewOf(g, plane, paper, place, row));
    }
  }
  // 한 블록 참조 안에 도면이 여럿이면 맨 위 객체가 같다
  const seen = new Map<string, number>();
  for (const r of found.rows) {
    const n = seen.get(r.handle) ?? 0;
    seen.set(r.handle, n + 1);
    if (n) r.handle += `-${n + 1}`;
  }
  found.view = (n) => opened[n]?.() ?? null;
  return found;
}
/** 속성 값 바꾸기의 규칙을 글로 적은 표제란의 칸에도 쓴다: 블록 이름을 비운 규칙의 태그와 칸의 이름이 같으면 그 값으로 바꾼다. 뒤의 규칙이 이긴다 */
export function withDrawn(doc: CadDocument, edits: DrawingEdits, maps?: readonly TitleMap[]): DrawingEdits {
  const rules = edits.attribs.filter((r) => r.tag.trim() && !r.block.trim());
  if (!rules.length) return edits;
  const cells = readDrawn(doc, maps).rows.flatMap((r) => r.cells.flatMap((c) => ((rule) => (rule && !c.hold ? [{ at: c.at, value: rule.value }] : []))(rules.filter((x) => tagOf(x.tag) === c.tag).at(-1))));
  return cells.length ? { ...edits, cells: [...(edits.cells ?? []), ...cells] } : edits;
}

const first = <T, R>(list: readonly T[], f: (x: T) => R | null | false | undefined): R | null => {
  for (const x of list) {
    const r = f(x);
    if (r) return r;
  }
  return null;
};

function viewOf(g: Group, plane: Plane, paper: boolean, place: string, row: TitleRow | null): SheetView {
  const f = g.frame ?? g.reads.reduce((b, r) => both(b, both(seatOf(r), r.box)), seatOf(g.reads[0]!));
  const q = turnOf(plane, f);
  const k = spread(f, q);
  const lines = plane.linesIn(f);
  const out: number[] = [];
  for (let i = 0; i < lines.length; i += 4) {
    const r = k.into([lines[i]!, lines[i + 1]!, lines[i + 2]!, lines[i + 3]!]);
    out.push(r[0], r[1], r[2], r[3]);
  }
  const words = plane
    .within(f)
    .filter((s) => s.q >= 0 && s.w.text.trim())
    .map((s): SheetView['words'][number] => {
      const c = plane.cellAt(s.x, s.y, s.w.h);
      const [x, y] = k.into([s.x, s.y, s.x, s.y]);
      const near = 2 * s.w.h;
      return { text: s.w.text, x, y, h: s.w.h / k.w, q: (s.q - q + 4) % 4, anchor: s.w.left >= -0.41 * s.w.h ? 0 : s.w.left <= 0.41 * s.w.h - s.w.w ? 2 : 1, box: k.into(around(s)), lined: !!c, seat: k.into(c ?? [s.x - near, s.y - near, s.x + near, s.y + near]) };
    });
  const reads = row ? g.reads : [];
  return {
    place,
    ratio: k.ratio,
    paper,
    lines: out,
    words,
    cells: (row?.cells ?? []).flatMap((c) => ((r) => (r ? [{ tag: c.tag, ...(c.role ? { role: c.role } : {}), box: k.into(r.box), lined: !!r.cell || (r.how === 'map' && !!plane.cellAt(...mid(r.box), Math.min(k.w / 200, (r.box[2] - r.box[0]) / 3, (r.box[3] - r.box[1]) / 1.5))) }] : []))(reads.find((x) => x.tag === c.tag && x.state !== 'unsure'))),
  };
}
