/**
 * 여러 도면의 수량을 한 표로 모으는 차례(QTYSET — 794차). 화면(qtyset-ui.ts) 없이 돈다. 파일 모으기는 여러 도면 바꾸기(batchrun.ts)와 같다.
 *  - 도면마다 워커가 읽은 것(edit/takeoff.ts)에서 고른 것만 줄로 묶는다. 규칙을 바꾸면 다시 읽지 않고 다시 묶는다
 *  - 넣지 않은 것은 까닭마다 몇 개인지 센다. 하나가 여러 까닭에 걸리면 앞의 까닭 하나로만 센다
 *  - 한 파일은 한 번만 센다: 바이트가 같은 파일은 첫째만, 여러 도면에 걸린 참조는 그 파일의 칸에서(또는 가장 많이 놓인 도면 하나에서)
 *  - 길이와 넓이는 도면마다의 단위와 배율로 m에 맞춘다. 단위를 모르는 도면의 값은 합하지 않는다
 *
 * AutoCAD의 데이터 추출은 도면 여럿을 고를 수 있으나 위의 것을 가리지 않는다. 규칙은 모두 정한 것이다
 */
import { tableKey } from '../core/model';
import { INSUNITS_NAMES, unitAbbr } from '../core/units';
import { type Failure, convertFailure } from '../convert/rules';
import type { ExtractResult } from '../edit/extract';
import type { QtyFacts, RefFile, Slot, Sought } from '../edit/takeoff';
import { type BatchFile, unread } from './batchrun';
import type { Word } from './changewords';
import type { Fill } from './checkset';
import { type EngineClient, EngineError } from './engine';
import { nameOrder } from './nameorder';
import { exact, rounded } from './rooms';
import { SeeThrough } from './throughrefs';

/** 넣을지 고르는 갈래. 차례는 하나가 여럿에 걸릴 때 어느 까닭으로 셀지의 차례다 */
export const RULES = {
  hidden: '꺼지거나 동결된 도면층의 것',
  paper: '배치에 그린 것',
  legend: '범례 안의 것',
  array: '배열과 다중 삽입의 것',
  nested: '블록 안의 블록과 문자',
  drawn: '블록 안의 선과 해치',
  scaled: '크기가 다른 블록',
} as const;
export type Rule = keyof typeof RULES;
export const RULE_ORDER = Object.keys(RULES) as Rule[];

export const WHATS = { block: '블록', line: '도면층의 길이', closed: '닫힌 도형의 넓이', hatch: '해치의 넓이', text: '문자' } as const;
export type What = keyof typeof WHATS;
export const WHAT_ORDER = Object.keys(WHATS) as What[];

export interface QtyFile {
  readonly id: number;
  readonly file: BatchFile;
  /** 셀 것으로 고른 것 */
  on: boolean;
  /** 고른 단위(코드). null이면 도면의 단위 */
  unit: number | null;
  /** 모형을 줄여 그린 도면의 배율: 1/100로 그렸으면 100 */
  scale: number;
  state: 'new' | 'reading' | 'done' | 'failed';
  /** 진행 몫(0~1), 모르면 −1 */
  progress: number;
  facts?: QtyFacts;
  /** 파일 바이트의 지문. 같으면 같은 파일이다 */
  mark?: string;
  failure?: Failure;
}

export interface Cell {
  n: number;
  /** 길이나 넓이(m · m²). 단위를 모르는 도면이면 도면 단위의 값 */
  v: number;
}
export interface QtyRow {
  key: string;
  what: What;
  /** 블록 · 도면층의 이름이나 찾는 글 */
  name: string;
  /** 나눈 속성의 값들 */
  attrs: [string, string][];
  /** 도면(id)마다의 값 */
  cells: Map<number, Cell>;
  total: Cell;
  /** 블록의 모양과 크기의 가짓수 */
  shapes: number;
  sizes: number;
}

/** 넣지 않은 것: 블록 · 선 · 넓이 · 글의 수 */
export type Dropped = Record<What, number>;

export interface QtyNote {
  text: string;
  /** 뒤에 적을 도면이나 블록의 이름들. 이름 뒤에 앱의 낱말과 수를 잇기도 한다 */
  names?: (string | { of: string; counts: [string, number][] })[];
  /** 값이 모자라거나 두 번 들었을 수 있는 것 */
  warn?: boolean;
}

/** 파일로 주고받고 이 브라우저에 두는 세는 규칙(799차). 도면마다의 단위와 배율은 그 도면의 것이라 담지 않는다 */
export interface QtySetup {
  type: typeof SETUP;
  version: 1;
  what: What[];
  /** 갈래마다 넣는지. 없는 갈래는 처음 값이다 */
  rules: Partial<Record<Rule, boolean>>;
  xref: QtySet['xref'];
  split: string[];
  apart: boolean;
  filter: string;
  words: string;
  whole: boolean;
}
const SETUP = 'opencad-qtyset';
/** 처음에 넣는 갈래 */
const COUNTED: readonly Rule[] = ['array', 'nested', 'drawn', 'scaled'];

export type QtyEngine = Pick<EngineClient, 'takeoff' | 'titles' | 'cancel'>;

export const pathOf = (f: QtyFile): string => [f.file.folder, f.file.name].filter(Boolean).join('/');

/** 바이트의 지문(FNV-1a를 네 갈래로). 같은 파일인지만 본다 */
export function markOf(data: ArrayBuffer): string {
  const b = new Uint8Array(data);
  const h = [0x811c9dc5, 0x01000193, 0x9e3779b9, 0x85ebca6b];
  for (let i = 0; i < b.length; i++) h[i & 3] = Math.imul(h[i & 3]! ^ b[i]! ^ (i >>> 2), 0x01000193);
  return `${b.length}:${h.map((x) => (x >>> 0).toString(36)).join('.')}`;
}

/** 결합한 참조에서 온 이름 `배경$0$문` → [배경, 문] */
const BOUND = /^(.+?)\$\d+\$(.+)$/;
const plainName = (name: string): string => {
  let n = name;
  for (let m = BOUND.exec(n); m; m = BOUND.exec(n)) n = m[2]!;
  return n;
};

/** 글을 견주는 꼴: 전각과 반각 · 대소문자 · 이어진 빈칸을 가리지 않는다 */
const even = (s: string): string => s.normalize('NFKC').replace(/\s+/g, ' ').trim().toUpperCase();
/** 쉼표나 줄로 나눈 낱말들 */
export const wordsIn = (s: string): string[] => ((list) => list.filter((w, i) => list.findIndex((x) => even(x) === even(w)) === i))(s.split(/[,，、\n]/).flatMap((w) => w.trim() || []));
/** 친 글을 정규식으로: 파일의 글은 들어가지 않는다. 이어진 `*`는 하나로 보아 되돌이가 겹치지 않게 한다 */
const glob = (s: string, any: string, make = (body: string): string => body, flags = 'u'): RegExp => new RegExp(make(even(s).replace(/\*+/g, '*').replace(/[\\^$.*+?()[\]{}|/]/g, (c) => (c === '*' ? any : c === '?' ? '.' : `\\${c}`))), flags);
/**
 * 찾는 글이 든 것인지 보는 식. whole이면 낱말째: 앞뒤에 글자 · 숫자가 이어지지 않고, 이음표나 점으로 이어진 번호의 한 토막도 아니다(SD-1은 SD-10도 SD-1-A도 아니다).
 * `*`는 빈칸 아닌 글자들, `?`는 글자 하나
 */
export function finder(word: string, whole: boolean): (text: string) => boolean {
  if (!whole) return ((r) => (s: string) => r.test(s))(glob(word, '\\S*'));
  // 앞은 글로 본다: 뒤보기 정규식은 Safari 16.4 전에서 문법 오류다
  const at = glob(word, '\\S*', (body) => `${body}(?![\\p{L}\\p{N}]|[-_.][\\p{L}\\p{N}])`, 'gu');
  return (s) => {
    at.lastIndex = 0;
    for (let m = at.exec(s); m; m = at.exec(s)) {
      if (!/[\p{L}\p{N}][-_.]?$/u.test(s.slice(0, m.index))) return true;
      at.lastIndex = m.index + 1;
    }
    return false;
  };
}
/** 이름 거르기: `*`나 `?`가 있으면 온 이름, 없으면 든 것 */
function nameFilter(s: string): (name: string) => boolean {
  const list = wordsIn(s).map((w) => glob(w, '.*', (body) => (/[*?]/.test(w) ? `^${body}$` : body)));
  return (name) => !list.length || list.some((r) => r.test(even(name)));
}

/** 도면의 참조 하나와 그것이 가리키는 넣은 파일 */
interface Link {
  ref: RefFile;
  to: QtyFile | null;
  /** 넣었지만 셀 것에서 뺀 파일이다 */
  off: boolean;
}

/** 도면 하나에 놓인 것으로 볼 자료: 제 것이거나, 걸린 참조의 것(놓인 수 · 배율 · 놓인 자리) */
interface Part {
  host: QtyFile;
  from: QtyFile;
  n: number;
  /** 놓인 배율. 가로세로가 다르면 null */
  k: number | null;
  /** 도면에서 이 자료까지의 참조들: 그 도면의 참조 이름과 놓인 자리 */
  chain: { of: QtyFile; name: string; slot: Slot }[];
}

/** 정의의 모양을 크기와 상관없이 견주는 수들과 크기 */
interface Shape {
  counts: string;
  /** 길이의 제곱으로 나눈 것들 */
  ratios: number[];
  size: number;
}
const shapeOf = ([n, len, squares, hn, area, cn, closed, texts]: readonly number[]): Shape => ({ counts: `${n}:${hn}:${cn}:${texts}`, ratios: len! > 0 ? [squares!, area!, closed!].map((v) => v / (len! * len!)) : [], size: len! > 0 ? len! : area! > 0 ? Math.sqrt(area!) : 1 });
const near = (a: number, b: number, k: number): boolean => Math.abs(a - b) <= k * Math.max(Math.abs(a), Math.abs(b), 1e-300);

export class QtySet {
  files: QtyFile[] = [];
  readonly what = new Set<What>(['block']);
  /** 넣을 갈래 */
  readonly rules = new Set<Rule>(COUNTED);
  /** own = 참조 파일은 그 파일의 칸에서 한 번, placed = 걸린 도면에서 놓인 수만큼 */
  xref: 'own' | 'placed' = 'own';
  /** 이 속성의 값마다 나눈다(태그의 대문자) */
  readonly split = new Set<string>();
  /** 모양이나 크기가 다른 블록을 나눈다 */
  apart = false;
  /** 블록이나 도면층의 이름 거르기 */
  filter = '';
  /** 찾는 글들 */
  words = '';
  whole = true;
  running = false;
  todo = 0;
  finished = 0;
  rows: QtyRow[] = [];
  notes: QtyNote[] = [];
  /** 까닭마다 넣지 않은 수 */
  dropped = new Map<Rule, Dropped>();
  onChange?: (f: QtyFile | null) => void;
  onEnd?: (stopped: boolean) => void;
  private serial = 0;
  private stops = 0;
  /** 지금 모은 것들 */
  private parts: Part[] = [];
  /** 블록의 줄마다 모양과 크기의 갈래. 처음 나온 차례 */
  private readonly forms = new Map<string, { shapes: Shape[]; sizes: { shape: number; x: number; y: number; n: number }[] }>();

  private readonly through: SeeThrough;
  constructor(readonly engine: QtyEngine) {
    this.through = new SeeThrough(engine);
  }

  add(files: readonly BatchFile[]): void {
    for (const file of files) this.files.push({ id: ++this.serial, file, on: true, unit: null, scale: 1, state: 'new', progress: 0 });
    this.files.sort((a, b) => nameOrder(pathOf(a), pathOf(b)) || a.id - b.id);
    this.gather();
  }

  clear(): void {
    this.stop();
    this.files = [];
    this.gather();
  }

  /** 다시 쓸 세는 규칙 */
  setup(): QtySetup {
    const { xref, apart, filter, words, whole } = this;
    return { type: SETUP, version: 1, what: WHAT_ORDER.filter((w) => this.what.has(w)), rules: Object.fromEntries(RULE_ORDER.map((r) => [r, this.rules.has(r)])), xref, split: [...this.split], apart, filter, words, whole };
  }

  /** 세는 규칙을 따른다. 이 앱이 낸 것이 아니면 거짓. 꼴이 다르거나 모르는 칸은 처음 값으로 둔다 */
  use(raw: unknown): boolean {
    const v = raw as Partial<QtySetup> | null;
    if (typeof v !== 'object' || v?.type !== SETUP || !Array.isArray(v.what)) return false;
    const fill = <T>(s: Set<T>, list: readonly T[]): void => {
      s.clear();
      for (const x of list) s.add(x);
    };
    const { what, rules, split } = v;
    fill(this.what, WHAT_ORDER.filter((w) => what.includes(w)));
    fill(this.rules, RULE_ORDER.filter((r) => ((on) => (typeof on === 'boolean' ? on : COUNTED.includes(r)))(rules?.[r])));
    fill(this.split, Array.isArray(split) ? split.filter((t) => typeof t === 'string') : []);
    this.xref = v.xref === 'placed' ? 'placed' : 'own';
    [this.apart, this.whole] = [v.apart === true, v.whole !== false];
    [this.filter, this.words] = [v.filter, v.words].map((s) => (typeof s === 'string' ? s : '')) as [string, string];
    this.gather();
    return true;
  }

  stop(): void {
    if (!this.running) return;
    this.stops++;
    this.engine.cancel();
    this.running = false;
    for (const f of this.files) if (f.state === 'reading') f.state = 'new';
    this.gather();
    this.onEnd?.(true);
  }

  /** 읽지 않은 도면을 읽는다. 못 읽은 것은 다시 해 본다 */
  async run(): Promise<void> {
    if (this.running) return;
    const list = this.files.filter((f) => f.state !== 'done');
    if (!list.length) return;
    const mine = this.stops;
    const live = (): boolean => mine === this.stops;
    [this.running, this.todo, this.finished] = [true, list.length, 0];
    this.onChange?.(null);
    for (const f of list) {
      [f.state, f.progress, f.failure] = ['reading', -1, undefined];
      this.onChange?.(f);
      let read = false;
      try {
        const data = await f.file.arrayBuffer();
        if (!live()) return;
        read = true;
        f.mark = markOf(data);
        const facts = await this.engine.takeoff(f.file.name, data, (_, p) => {
          if (!live()) return;
          f.progress = p;
          this.onChange?.(f);
        });
        if (!live()) return;
        [f.facts, f.state] = [facts, 'done'];
      } catch (e) {
        if (!live()) return;
        [f.state, f.failure] = ['failed', read && e instanceof EngineError ? convertFailure(e.code, e.message) : unread(e, f.file.size)];
      }
      this.finished++;
      this.onChange?.(f);
    }
    // 틀이 참조에 든 도면의 표제란은 참조와 함께 다시 읽는다(800차)
    const read = this.files.flatMap((f) => (f.facts ? [{ file: f.file, links: f.facts.links, veiled: f.facts.veiled, facts: f.facts }] : []));
    await this.through.all(read, live, (x) => x.facts.titles, (titles, x) => void (x.facts.titles = titles));
    if (!live()) return;
    this.running = false;
    this.gather();
    this.onEnd?.(false);
  }

  /** 도면 단위 하나가 몇 m인지(배율까지). 단위를 모르면 null */
  metres(f: QtyFile): number | null {
    const mm = INSUNITS_NAMES[f.unit ?? f.facts?.insunits ?? 0]?.mm;
    return mm ? (mm / 1000) * f.scale : null;
  }
  unitText(f: QtyFile): string {
    return unitAbbr(f.unit ?? f.facts?.insunits ?? 0);
  }

  /** 바이트가 같은 앞의 파일 */
  twinOf(f: QtyFile): QtyFile | null {
    return (f.mark && this.files.find((x) => x !== f && x.on && x.mark === f.mark && this.files.indexOf(x) < this.files.indexOf(f))) || null;
  }
  /** 셀 도면: 고르고 읽었고 앞의 것과 같은 파일이 아닌 것 */
  private counted(): QtyFile[] {
    const seen = new Set<string>();
    return this.files.filter((f) => f.on && f.facts && (!f.mark || (!seen.has(f.mark) && !!seen.add(f.mark))));
  }

  /** 도면 f의 참조가 가리키는 넣은 파일. 이름이 같은 것이 여럿이면 적힌 경로와 끝이 많이 같은 것, 그다음 같은 폴더의 것 */
  private links(f: QtyFile, list: readonly QtyFile[]): Link[] {
    const folders = (p: string): string[] => p.replace(/\\/g, '/').split('/').slice(0, -1).filter((x) => x && x !== '.' && x !== '..').map((x) => x.toLowerCase());
    /** 바이트가 같은 것들 가운데 세는 것 */
    const counted = (x: QtyFile): QtyFile | undefined => (list.includes(x) ? x : list.find((y) => y.mark === x.mark));
    return f.facts!.files.map((ref) => {
      const named = this.files.filter((x) => x.file.name.toLowerCase() === ref.file);
      const same = [...new Set(named.flatMap((x) => (x.on && x.facts ? (counted(x) ?? []) : [])))].filter((x) => x !== f);
      const want = folders(ref.path);
      const score = (x: QtyFile): number => {
        const own = folders(pathOf(x));
        let n = 0;
        while (n < want.length && n < own.length && want.at(-1 - n) === own.at(-1 - n)) n++;
        return n * 2 + +(x.file.folder === f.file.folder);
      };
      return { ref, to: same.reduce<QtyFile | null>((a, b) => (a && score(a) >= score(b) ? a : b), null), off: !same.length && named.some((x) => !x.on) };
    });
  }

  /** 셀 자료들: 도면마다 제 것, 놓인 수만큼 셀 때는 걸린 참조의 것도 */
  private layOut(list: readonly QtyFile[], linked: ReadonlyMap<QtyFile, Link[]>): { parts: Part[]; homes: Map<QtyFile, { host: QtyFile; all: QtyFile[] }> } {
    const own = (f: QtyFile): Part => ({ host: f, from: f, n: 1, k: 1, chain: [] });
    const homes = new Map<QtyFile, { host: QtyFile; all: QtyFile[] }>();
    if (this.xref === 'own') return { parts: list.map(own), homes };
    /** 도면 f에 놓인 참조들을 안쪽까지 */
    const reach = (f: QtyFile): Part[] => {
      const out: Part[] = [];
      const walk = (p: Part, seen: readonly QtyFile[]): void => {
        for (const r of p.from.facts!.refs) {
          const link = linked.get(p.from)?.find((l) => tableKey(l.ref.name) === tableKey(r.name));
          // 덧씌운 참조는 그 도면을 다시 참조하면 보이지 않는다
          if (!link?.to || link.ref.unloaded || seen.includes(link.to) || (link.ref.overlay && p.from !== f)) continue;
          const next: Part = { host: f, from: link.to, n: p.n * r.n, k: p.k === null || r.k === null ? null : p.k * r.k, chain: [...p.chain, { of: p.from, name: r.name, slot: p.from.facts!.slots[r.slot]! }] };
          out.push(next);
          walk(next, [...seen, link.to]);
        }
      };
      walk(own(f), [f]);
      return out;
    };
    const held = new Set(list.flatMap((f) => (linked.get(f) ?? []).flatMap((l) => (l.to && l.to !== f && !l.ref.unloaded && f.facts!.refs.some((r) => tableKey(r.name) === tableKey(l.ref.name)) ? [l.to] : []))));
    const placed = new Map(list.flatMap((f) => (held.has(f) ? [] : [[f, reach(f)] as const])));
    const parts = [...placed.keys()].map(own);
    const covered = new Set([...placed].flatMap(([f, l]) => [f, ...l.map((p) => p.from)]));
    let left = list.filter((f) => !covered.has(f));
    // 어느 도면에서도 보이지 않는 참조 파일(서로를 참조하거나 덧씌운 것의 안)은 제 칸에서 센다. 그 가운데 바깥의 것부터
    const into = new Map(left.map((f) => [f, reach(f)]));
    const sees = (a: QtyFile, b: QtyFile): boolean => into.get(a)!.some((p) => p.from === b);
    while (left.length) {
      const f = left.find((x) => left.every((y) => !sees(y, x) || sees(x, y)))!;
      placed.set(f, into.get(f)!);
      parts.push(own(f));
      left = left.filter((x) => x !== f && !sees(f, x));
    }
    for (const f of list) {
      const by = [...placed].flatMap(([host, l]) => ((n) => (n ? [{ host, n }] : []))(l.filter((p) => p.from === f).reduce((s, p) => s + p.n, 0)));
      if (!by.length || parts.some((p) => p.from === f)) continue;
      // 여러 도면에 걸렸으면 가장 많이 놓인 도면에서만 센다: 나머지는 배경으로 깐 같은 것이다
      const { host } = by.reduce((a, b) => (b.n > a.n ? b : a));
      homes.set(f, { host, all: by.map((x) => x.host) });
      for (const p of placed.get(host)!) if (p.from === f) parts.push(p);
    }
    return { parts, homes };
  }

  /** 도면층이 보이는지: 걸린 참조면 바깥 도면에 적힌 `참조|도면층`의 상태가 이긴다 */
  private seen(p: Part, at: number, layer: string, frozenOnly = false): boolean {
    const file = at < p.chain.length ? p.chain[at]!.of : p.from;
    for (let i = 0; i < at; i++) {
      const st = this.layer(p.chain[i]!.of, `${tableKey(p.chain[at - 1]!.name)}|${layer}`);
      if (st) return !st.frozen && (frozenOnly || !st.off);
    }
    const st = this.layer(file, layer);
    return !st || (!st.frozen && (frozenOnly || !st.off));
  }
  private readonly tables = new WeakMap<QtyFacts, Map<string, { off: boolean; frozen: boolean }>>();
  private layer(f: QtyFile, key: string): { off: boolean; frozen: boolean } | undefined {
    let t = this.tables.get(f.facts!);
    if (!t) this.tables.set(f.facts!, (t = new Map(f.facts!.layers.map((l) => [tableKey(l.name), l]))));
    return t.get(key);
  }

  /** 넣지 않을 까닭. 넣으면 null. away = 걸린 도면에 보이지 않는 것. 크기는 따로 본다 */
  private why(p: Part, slot: Slot, what: What): Rule | 'away' | null {
    const { rules } = this;
    // 참조 도면의 배치는 걸린 도면에 보이지 않는다
    if (p.chain.length && slot.space) return 'away';
    const slots = [...p.chain.map((c) => c.slot), slot];
    const hidden = (): boolean =>
      slots.some((s, i) => {
        if (s.invisible) return true;
        // 참조 도면의 도면층 0은 참조가 놓인 도면층을 따른다
        const on = (l: string, frozenOnly: boolean): boolean => {
          let [at, layer] = [i, l];
          while (at > 0 && layer === '0') layer = slots[--at]!.layer;
          return this.seen(p, at, layer, frozenOnly);
        };
        return s.via.some((l) => !on(l, true)) || !on(s.layer, i < slots.length - 1);
      });
    const measure = what === 'line' || what === 'hatch' || what === 'closed';
    if (!rules.has('hidden') && hidden()) return 'hidden';
    if (!rules.has('paper') && slots[0]!.space) return 'paper';
    if (!rules.has('legend') && slots.some((s) => s.legend)) return 'legend';
    if (!rules.has('array') && slots.some((s) => s.array)) return 'array';
    if (!rules.has(measure ? 'drawn' : 'nested') && slots.some((s) => s.inside)) return measure ? 'drawn' : 'nested';
    return null;
  }

  /** 블록의 줄. 나눈 속성의 값까지 */
  private blockKey(name: string, attrs: readonly [string, string][]): { key: string; name: string; attrs: [string, string][] } {
    const own = plainName(name);
    const by = [...this.split].flatMap((t): [string, string][] => ((a) => (a ? [[t, even(a[1])]] : []))(attrs.find((x) => x[0] === t)));
    return { key: ['block', tableKey(own), ...by.flat()].join('\u0000'), name: own, attrs: by.map(([t]) => [t, attrs.find((x) => x[0] === t)![1]]) };
  }

  /** 블록이 몇째 모양이고 몇째 크기인지. 처음 보는 것이면 더한다 */
  private formOf(p: Part, b: { name: string; sx: number; sy: number }, n: number): { shape: number; size: number } {
    const key = tableKey(plainName(b.name));
    let f = this.forms.get(key);
    if (!f) this.forms.set(key, (f = { shapes: [], sizes: [] }));
    const raw = this.shapes(p.from).get(tableKey(b.name));
    const s = raw ? shapeOf(raw) : { counts: '*', ratios: [], size: 1 };
    let shape = f.shapes.findIndex((x) => x.counts === s.counts && x.ratios.every((v, i) => near(v, s.ratios[i]!, 1e-5)));
    if (shape < 0) shape = f.shapes.push(s) - 1;
    // 단위를 모르는 도면은 mm로 본다: 크기가 다른지만 말하는 데 쓴다
    // 가로세로가 다르게 놓인 참조 안의 것은 늘어난 꼴이라 제 크기가 아니다: 음수로 따로 모은다
    const m = (this.metres(p.host) ?? p.host.scale / 1000) * (p.k ?? -1) * s.size;
    const [x, y] = [b.sx * m, b.sy * m];
    let size = f.sizes.findIndex((z) => z.shape === shape && near(z.x, x, 1e-4) && near(z.y, y, 1e-4));
    if (size < 0) size = f.sizes.push({ shape, x, y, n: 0 }) - 1;
    f.sizes[size]!.n += n;
    return { shape, size };
  }
  private readonly drawn = new WeakMap<QtyFacts, Map<string, number[]>>();
  private shapes(f: QtyFile): Map<string, number[]> {
    let m = this.drawn.get(f.facts!);
    if (!m) this.drawn.set(f.facts!, (m = new Map(f.facts!.shapes)));
    return m;
  }
  /** 가장 많이 쓴 크기가 아닌지 */
  private odd(name: string, size: number): boolean {
    const { sizes } = this.forms.get(tableKey(plainName(name)))!;
    const own = sizes[size]!;
    return sizes.some((z, i) => z.shape === own.shape && (z.n > own.n || (z.n === own.n && i < size)));
  }

  private get keep(): (name: string) => boolean {
    return nameFilter(this.filter);
  }
  private get finders(): { word: string; at: (text: string) => boolean }[] {
    return this.what.has('text') ? wordsIn(this.words).map((word) => ({ word, at: finder(word, this.whole) })) : [];
  }

  /** 읽은 것에서 줄을 묶는다 */
  gather(): void {
    const list = this.counted();
    const linked = new Map(list.map((f) => [f, this.links(f, list)]));
    const { parts, homes } = this.layOut(list, linked);
    this.parts = parts;
    this.forms.clear();
    this.dropped = new Map();
    const rows = new Map<string, QtyRow>();
    const [keep, finders] = [this.keep, this.finders];
    /** 배치에 그린 것이 있는 참조 파일 */
    const sheets = new Set<QtyFile>();
    const drop = (rule: Rule | 'away', what: What, n: number, from: QtyFile): void => {
      if (rule === 'away') return void sheets.add(from);
      let d = this.dropped.get(rule);
      if (!d) this.dropped.set(rule, (d = { block: 0, line: 0, closed: 0, hatch: 0, text: 0 }));
      d[what] += n;
    };
    const put = (p: Part, what: What, key: string, name: string, attrs: [string, string][], n: number, v: number): QtyRow => {
      let r = rows.get(key);
      if (!r) rows.set(key, (r = { key, what, name, attrs, cells: new Map(), total: { n: 0, v: 0 }, shapes: 0, sizes: 0 }));
      let c = r.cells.get(p.host.id);
      if (!c) r.cells.set(p.host.id, (c = { n: 0, v: 0 }));
      c.n += n;
      c.v += v;
      r.total.n += n;
      if (this.metres(p.host) !== null) r.total.v += v;
      return r;
    };
    const uneven = new Set<QtyFile>();
    const lost = new Map<string, number>();
    /** 크기를 다 모은 뒤에 넣는 블록들 */
    const blocks: { p: Part; b: QtyFacts['blocks'][number]; form: { shape: number; size: number }; n: number }[] = [];
    const seen = new Map<string, { shapes: Set<number>; sizes: Set<number> }>();
    for (const p of parts) {
      const x = p.from.facts!;
      const whys = new Map<string, Rule | 'away' | null>();
      const whyOf = (slot: number, what: What): Rule | 'away' | null => {
        const key = `${slot} ${what}`;
        let w = whys.get(key);
        if (w === undefined) whys.set(key, (w = this.why(p, x.slots[slot]!, what)));
        return w;
      };
      if (this.what.has('block'))
        for (const b of x.blocks) {
          if (!keep(plainName(b.name))) continue;
          const why = whyOf(b.slot, 'block');
          if (why) drop(why, 'block', b.n * p.n, p.from);
          else blocks.push({ p, b, form: this.formOf(p, b, b.n * p.n), n: b.n * p.n });
        }
      const m = (this.metres(p.host) ?? 1) * (p.k ?? 0);
      for (const what of ['line', 'closed', 'hatch'] as const) {
        if (!this.what.has(what)) continue;
        for (const q of what === 'line' ? x.lines : what === 'closed' ? x.closed : x.hatches) {
          const layer = this.layerName(p, x.slots[q.slot]!.layer);
          if (!keep(layer)) continue;
          const why = whyOf(q.slot, what);
          if (why) {
            drop(why, what, q.n * p.n, p.from);
            continue;
          }
          if (p.k === null) {
            uneven.add(p.from);
            continue;
          }
          put(p, what, [what, tableKey(layer)].join('\u0000'), layer, [], q.n * p.n, 'len' in q ? q.len * p.n * m : q.area * p.n * m * m);
        }
      }
      if (this.what.has('line') || this.what.has('closed') || this.what.has('hatch')) for (const u of x.unmeasured) if (keep(this.layerName(p, x.slots[u.slot]!.layer)) && !whyOf(u.slot, 'line')) lost.set(u.kind, (lost.get(u.kind) ?? 0) + u.n * p.n);
      if (finders.length)
        for (const t of x.texts) {
          const text = even(t.text);
          for (const { word, at } of finders) {
            if (!at(text)) continue;
            const why = whyOf(t.slot, 'text');
            if (why) drop(why, 'text', t.n * p.n, p.from);
            else put(p, 'text', ['text', even(word)].join('\u0000'), word, [], t.n * p.n, 0);
          }
        }
    }
    for (const { p, b, form, n } of blocks) {
      if (!this.rules.has('scaled') && this.odd(b.name, form.size)) {
        drop('scaled', 'block', n, p.from);
        continue;
      }
      const { key, name, attrs } = this.blockKey(b.name, b.attrs);
      const row = put(p, 'block', this.apart ? `${key}\u0000${form.shape}\u0000${form.size}` : key, name, attrs, n, 0);
      let s = seen.get(row.key);
      if (!s) seen.set(row.key, (s = { shapes: new Set(), sizes: new Set() }));
      s.shapes.add(form.shape);
      s.sizes.add(form.size);
      [row.shapes, row.sizes] = [s.shapes.size, s.sizes.size];
    }
    // 찾은 것이 없는 글도 줄로 남긴다: 0개임을 알 수 있게
    for (const { word } of finders) {
      const key = ['text', even(word)].join('\u0000');
      if (parts.length && !rows.has(key)) rows.set(key, { key, what: 'text', name: word, attrs: [], cells: new Map(), total: { n: 0, v: 0 }, shapes: 0, sizes: 0 });
    }
    const order = [...finders.map((f) => even(f.word))];
    this.rows = [...rows.values()].sort((a, b) => WHAT_ORDER.indexOf(a.what) - WHAT_ORDER.indexOf(b.what) || (a.what === 'text' ? order.indexOf(even(a.name)) - order.indexOf(even(b.name)) : nameOrder(tableKey(a.name), tableKey(b.name))) || nameOrder(a.attrs.map((x) => x[1]).join('\u0000'), b.attrs.map((x) => x[1]).join('\u0000')) || b.total.n - a.total.n);
    this.notes = this.notesOf(list, linked, homes, uneven, lost, sheets);
    this.onChange?.(null);
  }

  /** 결합한 참조의 앞머리를 떼고, 참조 도면의 도면층 0은 놓인 도면층의 이름으로 */
  private layerName(p: Part, key: string): string {
    let [at, layer] = [p.chain.length, key];
    while (at > 0 && layer === '0') layer = p.chain[--at]!.slot.layer;
    const f = at < p.chain.length ? p.chain[at]!.of : p.from;
    return plainName(this.names(f).get(layer) ?? layer);
  }
  private readonly named = new WeakMap<QtyFacts, Map<string, string>>();
  private names(f: QtyFile): Map<string, string> {
    let m = this.named.get(f.facts!);
    if (!m) this.named.set(f.facts!, (m = new Map(f.facts!.layers.map((l) => [tableKey(l.name), l.name]))));
    return m;
  }

  /** 값을 믿기 전에 볼 것들 */
  private notesOf(list: readonly QtyFile[], linked: ReadonlyMap<QtyFile, Link[]>, homes: ReadonlyMap<QtyFile, { host: QtyFile; all: QtyFile[] }>, uneven: ReadonlySet<QtyFile>, lost: ReadonlyMap<string, number>, sheets: ReadonlySet<QtyFile>): QtyNote[] {
    const out: QtyNote[] = [];
    const say = (text: string, names?: NonNullable<QtyNote['names']>, warn = false): void => void out.push({ text, ...(names?.length ? { names } : {}), ...(warn ? { warn } : {}) });
    const same = this.files.filter((f) => f.on && f.facts && !list.includes(f));
    if (same.length) say('똑같은 파일이 여러 번 들어 있어 하나만 셈', same.map(pathOf));
    const sizes = this.what.has('line') || this.what.has('closed') || this.what.has('hatch');
    /** 걸린 참조 파일마다 건 도면들 */
    const hung = new Map<QtyFile, QtyFile[]>();
    const missing = new Map<string, QtyFile[]>();
    const away = new Map<string, QtyFile[]>();
    for (const [f, links] of linked)
      for (const { ref, to, off } of links) {
        if (!f.facts!.refs.some((r) => tableKey(r.name) === tableKey(ref.name))) continue;
        const add = <K>(m: Map<K, QtyFile[]>, k: K): void => void m.set(k, [...(m.get(k) ?? []), f]);
        if (ref.unloaded) add(away, ref.file);
        else if (to) add(hung, to);
        else if (!off) add(missing, ref.file);
      }
    for (const [to, by] of hung) {
      const home = homes.get(to);
      if (this.xref === 'own') say(by.length > 1 ? '여러 도면에 걸린 참조라 그 파일에서 한 번만 셈' : '다른 도면에 걸린 참조라 그 파일에서 셈', [`${pathOf(to)} ← ${by.map(pathOf).join(', ')}`]);
      else if (home) say(home.all.length > 1 ? '여러 도면에 걸린 참조라 가장 많이 놓인 도면에서만 셈' : '걸린 도면에서 놓인 수만큼 셈', [`${pathOf(to)} → ${pathOf(home.host)}`]);
    }
    if (missing.size) say('넣지 않아 세지 못한 외부 참조', [...missing].map(([n, by]) => `${n} ← ${by.map(pathOf).join(', ')}`), true);
    if (sheets.size) say('참조 파일의 배치에 그린 것은 걸린 도면에 보이지 않아 세지 않음', [...sheets].map(pathOf));
    if (away.size) say('불러오지 않은 참조라 세지 않음', [...away].map(([n, by]) => `${n} ← ${by.map(pathOf).join(', ')}`));
    // 결합한 참조: 도면마다 사본이 들었다
    const bound = new Map<string, Set<QtyFile>>();
    for (const f of list) for (const b of f.facts!.blocks) for (let n = b.name, m = BOUND.exec(n); m; m = BOUND.exec(n)) [n] = [m[2]!, (bound.get(tableKey(m[1]!)) ?? bound.set(tableKey(m[1]!), new Set()).get(tableKey(m[1]!))!).add(f)];
    for (const [name, by] of bound) if (by.size > 1 || list.some((f) => tableKey(f.file.name.replace(/\.[^.]*$/, '')) === name)) say('여러 도면에 결합된 참조라 두 번 셌을 수 있음', [`${name} ← ${[...by].map(pathOf).join(', ')}`], true);
    const unknown = list.filter((f) => this.metres(f) === null);
    if (sizes && unknown.length) say('단위를 몰라 길이와 넓이를 합계에 넣지 않은 도면. 단위를 고르십시오', unknown.map(pathOf), true);
    if (uneven.size) say('가로세로가 다른 배율로 놓여 길이와 넓이를 세지 못한 참조', [...uneven].map(pathOf), true);
    const twins = list.filter((f) => (this.what.has('block') && f.facts!.twins.blocks) || (sizes && (f.facts!.twins.lines || f.facts!.twins.hatches)));
    if (twins.length) say('같은 자리에 두 번 그린 것이 있어 값에 두 번 들었음', twins.map((f) => ({ of: pathOf(f), counts: ([['블록', this.what.has('block') ? f.facts!.twins.blocks : 0], ['선', sizes ? f.facts!.twins.lines : 0], ['해치', sizes ? f.facts!.twins.hatches : 0]] as [string, number][]).filter((c) => c[1]) })), true);
    const loose = list.filter((f) => f.facts!.legends.loose);
    if (loose.length && !this.rules.has('legend')) say('범례라는 글이 있지만 닫힌 틀을 찾지 못해 그 안의 것까지 셈', loose.map(pathOf), true);
    const clipped = list.filter((f) => f.facts!.clipped);
    if (clipped.length) say('자르기한 참조는 잘려 나간 부분까지 셈', clipped.map(pathOf));
    if (lost.size) say('길이나 넓이를 재지 못한 종류', [...lost].map(([k, n]) => `${k} ${n}`), true);
    const bad = this.files.filter((f) => f.on && f.failure);
    if (bad.length) say('읽지 못해 세지 않은 도면', bad.map(pathOf), true);
    return out;
  }

  /** 넣은 도면에 있는 속성 태그: 몇 가지 값이 있는지. 저마다 다른 값뿐인 태그도 고를 수 있다 */
  tags(): { tag: string; values: number }[] {
    const by = new Map<string, Set<string>>();
    for (const f of this.files) if (f.on) for (const b of f.facts?.blocks ?? []) for (const [t, v] of b.attrs) (by.get(t) ?? by.set(t, new Set()).get(t)!).add(even(v));
    return [...by].map(([tag, v]) => ({ tag, values: v.size })).sort((a, b) => nameOrder(a.tag, b.tag));
  }

  /** 표에 칸이 있는 도면들: 하나라도 센 도면과, 셀 것이 없던 도면. 다른 도면에서 센 참조는 뺀다 */
  columns(): QtyFile[] {
    const hosts = new Set(this.parts.map((p) => p.host));
    return this.files.filter((f) => hosts.has(f));
  }

  /** 줄 하나(와 도면 하나)의 자리를 찾는 물음. 셈할 때와 같은 규칙을 쓴다 */
  sought(row: QtyRow, f: QtyFile): (s: Sought) => boolean {
    const parts = this.parts.filter((p) => p.host === f);
    const finders = this.finders.filter((x) => even(x.word) === even(row.name));
    const own = parts.find((p) => p.from === f)!;
    const hit = (p: Part, s: Sought): boolean => {
      if (s.kind === 'ref' || s.kind !== row.what || this.why(p, s.slot, s.kind)) return false;
      if (s.kind === 'text') return finders.some((x) => x.at(even(s.text)));
      if (s.kind !== 'block') return tableKey(this.layerName(p, s.slot.layer)) === tableKey(row.name);
      if (!row.key.startsWith(this.blockKey(s.name, s.attrs).key)) return false;
      const form = this.formOf(p, s, 0);
      if (!this.rules.has('scaled') && this.odd(s.name, form.size)) return false;
      const key = this.blockKey(s.name, s.attrs).key;
      return row.key === (this.apart ? `${key}\u0000${form.shape}\u0000${form.size}` : key);
    };
    /** 참조 안에 이 줄의 것이 있는지, 맨 바깥 참조의 이름마다 */
    const inside = new Map<string, boolean>();
    const refHas = (name: string): boolean => {
      const key = tableKey(name);
      let on = inside.get(key);
      if (on === undefined) {
        on = parts.some((p) => {
          if (tableKey(p.chain[0]?.name ?? '') !== key) return false;
          const x = p.from.facts!;
          const at = (slot: number): Slot => x.slots[slot]!;
          if (row.what === 'block') return x.blocks.some((b) => hit(p, { kind: 'block', slot: at(b.slot), name: b.name, attrs: b.attrs, sx: b.sx, sy: b.sy }));
          if (row.what === 'text') return x.texts.some((t) => hit(p, { kind: 'text', slot: at(t.slot), text: t.text }));
          const what = row.what;
          return p.k !== null && (what === 'line' ? x.lines : what === 'closed' ? x.closed : x.hatches).some((q) => hit(p, { kind: what, slot: at(q.slot) }));
        });
        inside.set(key, on);
      }
      return on;
    };
    return (s) => (s.kind === 'ref' ? this.xref === 'placed' && refHas(s.name) : !!own && hit(own, s));
  }
}

// --- 글과 표 --------------------------------------------------------------------

/** 줄의 이름: 나눈 속성의 값까지 */
export const rowName = (r: QtyRow): string => [r.name, ...r.attrs.map(([t, v]) => `${t}=${v}`)].join(' · ');
/** 블록의 모양과 크기가 여럿이면 */
export const formText = (r: QtyRow, fill: Fill): string => [...(r.shapes > 1 ? [fill('모양 {0}가지', String(r.shapes))] : []), ...(r.sizes > r.shapes ? [fill('크기 {0}가지', String(r.sizes))] : [])].join(' · ');
const countable = (r: QtyRow): boolean => r.what === 'block' || r.what === 'text';
export const unitOf = (r: QtyRow): string => (countable(r) ? '' : r.what === 'line' ? 'm' : 'm²');

/** 칸의 글. 단위를 모르는 도면의 값은 단위 없이 적고 물음표를 붙인다 */
export function cellText(r: QtyRow, c: Cell | undefined, known: boolean): string {
  if (!c?.n) return '';
  return countable(r) ? String(c.n) : known ? rounded(c.v) : `${rounded(c.v)}?`;
}

/** 넣지 않은 것의 글: 까닭마다 갈래의 수 */
export function droppedText(set: QtySet, word: Word): { rule: Rule; text: string }[] {
  const names: Record<What, string> = { block: '블록', line: '선', closed: '닫힌 도형', hatch: '해치', text: '문자' };
  return RULE_ORDER.flatMap((rule) => ((d) => (d ? [{ rule, text: `${word(RULES[rule])}: ${WHAT_ORDER.filter((w) => d[w]).map((w) => `${word(names[w])} ${d[w]}`).join(' · ')}` }] : []))(set.dropped.get(rule)));
}
export const noteText = (n: QtyNote, word: Word): string => word(n.text) + (n.names ? `: ${n.names.map((x) => (typeof x === 'string' ? x : `${x.of} (${x.counts.map(([w, k]) => `${word(w)} ${k}`).join(' · ')})`)).join(', ')}` : '');

/** CSV: 줄마다 갈래 · 이름 · 나눈 속성 · 단위 · 도면마다의 값 · 합계. 뒤에 넣지 않은 것과 알림이 온다 */
export function qtySheet(set: QtySet, word: Word, fill: Fill): ExtractResult {
  const files = set.columns();
  const tags = [...set.split];
  const cell = (r: QtyRow, c: Cell | undefined): string => (!c?.n ? '0' : countable(r) ? String(c.n) : exact(c.v));
  const blank = Array<string>(files.length + 1).fill('');
  const known = (f: QtyFile): boolean => set.metres(f) !== null;
  const sizes = set.rows.some((r) => !countable(r));
  return {
    columns: [word('구분'), word('이름'), ...tags, word('단위'), ...files.map((f) => pathOf(f) + (sizes && !known(f) ? ` (${word('단위를 모름')})` : '')), word('합계'), word('비고')],
    rows: [
      ...set.rows.map((r) => [word(WHATS[r.what]), r.name, ...tags.map((t) => r.attrs.find((a) => a[0] === t)?.[1] ?? ''), unitOf(r), ...files.map((f) => cell(r, r.cells.get(f.id))), cell(r, r.total), formText(r, fill)]),
      ...droppedText(set, word).map(({ text }) => [word('넣지 않음'), text, ...tags.map(() => ''), '', ...blank, '']),
      ...set.notes.map((n) => [word('알림'), noteText(n, word), ...tags.map(() => ''), '', ...blank, '']),
    ],
  };
}

/** 도면에 넣을 표의 글: 제목 · 머리글 · 줄마다 갈래 · 이름 · 도면마다의 값 · 합계 */
export function qtyTable(set: QtySet, word: Word): string[][] {
  const files = set.columns();
  const known = (f: QtyFile): boolean => set.metres(f) !== null;
  const head = [word('구분'), word('이름'), ...files.map((f) => f.file.name.replace(/\.[^.]*$/, '')), word('합계')];
  const rows = set.rows.map((r) => [word(WHATS[r.what]) + (unitOf(r) ? ` (${unitOf(r)})` : ''), rowName(r), ...files.map((f) => cellText(r, r.cells.get(f.id), known(f))), cellText(r, r.total, true)]);
  return [head.map((_, i) => (i ? '' : word('수량표'))), head, ...rows];
}
