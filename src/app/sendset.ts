/**
 * 보낼 묶음을 만드는 차례(SENDSET — 795차): 넣은 도면들이 서로와 그림 · 글꼴을 어떻게 부르는지 읽고, 새 이름과 자리를 정하고, 한 장씩 워커에서 만들어(edit/batch/pack.ts) 목록과 함께
 * 묶는다. 화면(sendset-ui.ts) 없이 돈다. 파일 모으기 · 저장하기는 여러 도면 바꾸기(batchrun.ts)와 같다.
 *  - 처음 파일은 읽기만 한다. 만든 도면은 다시 읽어 처음 도면과 같을 때만 낸다(edit/batch/packcheck.ts)
 *  - 새 이름은 표제란(도면 목록표의 짐작 — sheetlist.ts)에서 규칙대로 짓고, 손으로 고칠 수 있다. 같은 이름이 둘이면 만들지 않고 묻는다
 *  - 부르는 파일은 적힌 경로로 찾고, 그 자리에 없으면 이름으로 찾는다. 같은 이름이 여럿이면 적힌 폴더와 끝이 많이 같은 것이다. 찾지 못한 것은 목록에 적는다
 *  - 한 번에 한 도면과 그 참조들만 읽는다. 하나가 실패해도 나머지를 하고, 멈추면 그때까지 만든 것이 남는다
 */
import type { NeedFile, NeedRef, PackJob, PackNeeds, PackReport } from '../edit/batch/pack';
import { pathKey } from '../edit/batch/pack';
import type { Purged } from '../edit/purge';
import type { ExtractResult } from '../edit/extract';
import { relativePath } from '../edit/transmit/plan';
import { pathThrough } from '../edit/util/refpath';
import type { BatchTarget, PackFiles } from '../worker/protocol';
import { type PdfTarget, NOTE_IMAGE, NOTE_XREF, pdfFailure, pdfTarget } from '../convert/pdf-rules';
import { type Failure, convertFailure, lossSummary, sourceLabel, targetOf } from '../convert/rules';
import { StoredShx } from '../convert/fonts';
import { type BatchFile, unread } from './batchrun';
import type { Word } from './changewords';
import { ASSUMED, BUNDLED } from './checkset';
import { type EngineClient, EngineError } from './engine';
import type { PdfWriter } from './export';
import { nameOrder } from './nameorder';
import { prefFields } from './prefstore';
import type { QtyFile } from './qtyset';
import { type Role, SheetList } from './sheetlist';

/** 외부 참조: 함께 넣기 · 묶기 · 빼고 말하기 */
export type RefMode = 'with' | 'bind' | 'leave';

export interface SendOptions {
  refs: RefMode;
  /** 그림 · PDF 밑그림 · 글꼴 · 플롯 스타일도 함께 */
  extras: boolean;
  purge: boolean;
  target: BatchTarget;
  /** 모든 파일을 한 폴더에 */
  flat: boolean;
  /** 파일 이름의 규칙. 빈 글이면 이름을 그대로 둔다 */
  rule: string;
  pdf: 'none' | 'each' | 'one';
  paper: PdfTarget;
}
export const FIRST: SendOptions = { refs: 'with', extras: true, purge: false, target: 'same', flat: false, rule: '', pdf: 'none', paper: { range: 'layouts', color: 'drawing' } };

/** 이름의 규칙에 쓰는 자리. 한국어가 아닌 화면에서는 영어로 보인다. 적을 때는 둘 다 된다 */
export const TOKENS: Readonly<Record<string, Role | 'file'>> = { 번호: 'number', 이름: 'name', 판: 'rev', 날짜: 'date', 축척: 'scale', 파일: 'file', number: 'number', name: 'name', rev: 'rev', date: 'date', scale: 'scale', file: 'file' };
/** 규칙에 든 표제란의 칸들, 적은 차례로 */
export const rolesIn = (rule: string): Role[] => [...rule.matchAll(/\{([^{}]*)\}/g)].flatMap((m) => ((k) => (k && k !== 'file' ? [k] : []))(TOKENS[m[1]!.trim()]));

export type SendState = 'new' | 'reading' | 'read' | 'working' | 'done' | 'failed';
export interface SendFile {
  readonly id: number;
  readonly file: BatchFile;
  /** 사람이 넣거나 뺀 것. 없으면 정해 준 대로 */
  on?: boolean;
  /** 사람이 적은 새 이름(확장자 앞까지) */
  typed?: string;
  state: SendState;
  /** 진행 몫(0~1), 모르면 −1 */
  progress: number;
  needs?: PackNeeds;
  report?: PackReport;
  /** 만든 도면과 PDF. 이름은 묶음 안의 경로다 */
  out: { name: string; blob: Blob }[];
  /** 처음 파일을 그대로 넣었다 */
  asIs?: boolean;
  pages?: number;
  notes: string[];
  failure?: Failure;
  /** 마지막으로 한 할 일. 같으면 다시 하지 않는다 */
  done: string;
}

export interface SendRow {
  f: SendFile;
  /** 다른 도면이 부른다 */
  used: boolean;
  send: boolean;
  /** 묶음 안의 경로 */
  path: string;
  /** 규칙대로 짓지 못한 까닭 */
  why?: 'title' | 'blank' | 'many';
  /** needs.refs와 needs.files의 차례대로 찾은 파일. 없으면 null */
  refs: (SendFile | null)[];
  files: (BatchFile | null)[];
  /** 새 이름을 글로 적은 표제란에서 짐작했다 */
  drawn?: true;
  /** 같은 이름의 다른 파일이 있어 짐작한 참조의 이름 */
  guessed: string[];
}
/** 함께 넣을 그림 · 글꼴 */
export interface Extra {
  file: BatchFile;
  path: string;
}
export interface SendPlan {
  rows: SendRow[];
  extras: Extra[];
  /** 겹치는 새 이름 */
  clashes: string[];
  /** 넣었지만 도면이 부르지 않아 뺀 파일 */
  unused: BatchFile[];
}

export type SendEngine = Pick<EngineClient, 'needs' | 'pack' | 'cancel' | 'shx' | 'images' | 'open' | 'build' | 'closeDoc'>;

export const pathOf = (f: BatchFile): string => [f.folder, f.name].filter(Boolean).join('/');
const segs = (p: string): string[] => p.split(/[\\/]+/).filter((s) => s && s !== '.');
const base = (p: string): string => segs(p).at(-1) ?? p;
/** 이름을 견주는 꼴: macOS에서 온 이름은 자모가 풀려 있다 */
const same = (s: string): string => s.normalize('NFC').toLowerCase();
const stem = (name: string): string => name.replace(/\.[^.]*$/, '');

/** 파일 이름에 쓸 수 없는 글자를 _로. Windows가 막는 이름(CON · NUL …)은 끝에 _를 붙인다 */
export function safeName(s: string): string {
  const t = s
    .normalize('NFC')
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, '_')
    .replace(/\s+/g, ' ')
    .replace(/^ +|[. ]+$/g, '');
  return /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(t) ? `${t}_` : t;
}

/** 규칙에 값을 넣는다. 값이 빈 자리는 그 앞의 글자(밑줄 따위)와 함께 뺀다 */
export function nameBy(rule: string, value: (token: string) => string): string {
  let out = '';
  let gap = '';
  for (const m of rule.matchAll(/\{([^{}]*)\}|([^{}]+|[{}])/g)) {
    if (m[2] !== undefined) {
      gap += m[2];
      continue;
    }
    const v = value(m[1]!.trim());
    if (v) out += (out || !/^[\s_.\-]*$/.test(gap) ? gap : '') + v;
    gap = '';
  }
  return safeName(out + (/^[\s_.\-]*$/.test(gap) ? '' : gap));
}

export class SendSet {
  files: SendFile[] = [];
  /** 도면이 아닌 파일들 */
  others: BatchFile[] = [];
  options: SendOptions = { ...FIRST };
  /** 표제란의 칸을 손으로 고른 것(태그) */
  readonly tags = new Map<Role, string>();
  /** 한 PDF로 묶은 것 */
  book: { blob: Blob; pages: number } | null = null;
  doing: 'read' | 'run' | null = null;
  todo = 0;
  finished = 0;
  onChange?: (f: SendFile | null) => void;
  onEnd?: (what: 'read' | 'run', stopped: boolean) => void;
  private serial = 0;
  private stops = 0;
  private readonly fonts: StoredShx;
  /** 이 브라우저에 보관한 SHX 글꼴 */
  private kept: BatchFile[] = [];
  private maker?: { make: import('../convert/pdf-make').PdfMaker['make'] };

  constructor(private readonly engine: SendEngine) {
    this.fonts = new StoredShx(engine);
  }

  add(files: readonly BatchFile[], others: readonly BatchFile[] = []): void {
    for (const file of files) this.files.push({ id: ++this.serial, file, state: 'new', progress: 0, out: [], notes: [], done: '' });
    this.others.push(...others);
    this.files.sort((a, b) => nameOrder(pathOf(a.file), pathOf(b.file)) || a.id - b.id);
    this.onChange?.(null);
  }

  /** 다시 쓸 설정(796차): 할 일 모두. 표제란의 칸을 고른 것은 그 도면들의 것이라 두지 않는다 */
  setup(): object {
    return { ...this.options };
  }
  /** 보관한 설정을 따른다. 모르는 값의 칸은 처음 설정 그대로다 */
  use(raw: unknown): void {
    const v = prefFields(raw, { ...FIRST, target: '' }, (k, x) => (k !== 'refs' || ['with', 'bind', 'leave'].includes(x as string)) && (k !== 'pdf' || ['none', 'each', 'one'].includes(x as string)));
    const t = (raw as Partial<SendOptions> | null | undefined)?.target;
    // R12 DXF는 이 창에 없다
    const to = t && t !== 'same' && t.version !== 'AC1009' ? targetOf(`${t.format}-${t.version}`) : null;
    this.options = { ...v, target: to ? { format: to.format, version: to.version } : 'same', paper: pdfTarget(v.paper?.range, v.paper?.color) };
  }

  clear(): void {
    this.stop();
    [this.files, this.others, this.book] = [[], [], null];
    this.tags.clear();
    this.onChange?.(null);
  }

  stop(): void {
    const what = this.doing;
    if (!what) return;
    this.stops++;
    if (this.engine.cancel()) this.fonts.lost();
    this.doing = null;
    for (const f of this.files) if (f.state === 'reading' || f.state === 'working') f.state = f.needs ? 'read' : 'new';
    this.onChange?.(null);
    this.onEnd?.(what, true);
  }

  /** 보관한 글꼴들을 넣는다(app/fontstore.ts) */
  keep(fonts: readonly { name: string; data: Uint8Array }[]): void {
    this.kept = fonts.map(({ name, data }) => ({ name, folder: '', size: data.length, arrayBuffer: async () => data.slice().buffer as ArrayBuffer }));
  }

  // --- 무엇을 어디에 ---------------------------------------------------------------

  /** 도면에 적힌 경로가 가리키는 넣은 파일. guess = 적힌 자리에 없어 이름이 같은 여럿에서 골랐다 */
  private find<T>(from: BatchFile, path: string, list: readonly T[], file: (x: T) => BatchFile): { hit: T | null; guess: boolean } {
    const want = segs(path);
    const last = same(want.pop() ?? '');
    const named = list.filter((x) => file(x) !== from && [last, `${last}.dwg`].includes(same(file(x).name)));
    if (named.length < 2) return { hit: named[0] ?? null, guess: false };
    // 적힌 폴더를 그 도면의 폴더에서 푼 자리
    const at = segs(from.folder);
    for (const s of want) s === '..' ? at.pop() : at.push(s);
    const exact = named.find((x) => same(segs(file(x).folder).join('/')) === same(at.join('/')));
    if (exact) return { hit: exact, guess: false };
    const down = want.filter((s) => s !== '..').map(same);
    const score = (x: T): number => {
      const own = segs(file(x).folder).map(same);
      let n = 0;
      while (n < down.length && n < own.length && down.at(-1 - n) === own.at(-1 - n)) n++;
      return n * 2 + +(file(x).folder === from.folder);
    };
    const best = [...named].sort((a, b) => score(b) - score(a));
    return { hit: best[0]!, guess: score(best[0]!) < 2 || score(best[0]!) === score(best[1]!) };
  }

  /** 표제란의 칸들. 짐작은 도면 목록표와 같다 */
  list(): SheetList {
    const files = this.files.filter((f) => f.needs).map((f) => ({ id: f.id, file: f.file, on: true, facts: { titles: f.needs!.titles } }) as unknown as QtyFile);
    const l = new SheetList({ files, twinOf: () => null });
    for (const [r, t] of this.tags) l.picked.set(r, t);
    return l;
  }

  plan(): SendPlan {
    const { refs: mode, extras, target, flat, rule } = this.options;
    const read = this.files.filter((f) => f.needs);
    // 읽지 못한 파일은 없는 것과 같다
    const there = this.files.filter((f) => f.needs || f.state !== 'failed');
    const found = new Map(read.map((f) => [f, f.needs!.refs.map((r) => this.find(f.file, r.path, there, (x) => x.file))]));
    const used = new Set([...found].flatMap(([f, l]) => l.flatMap(({ hit }) => (hit && hit !== f ? [hit] : []))));
    const titles = new Map<number, Record<Role, string>[]>();
    const drawn = new Set<number>();
    for (const r of this.list().rows()) {
      if (r.title.drawn) drawn.add(r.file.id);
      const l = titles.get(r.file.id);
      if (l) l.push(r.values);
      else titles.set(r.file.id, [r.values]);
    }
    const rows = this.files.map((f): SendRow => {
      const own = titles.get(f.id) ?? [];
      const links = found.get(f) ?? [];
      // 참조로만 쓰는 배경은, 묶거나 뺄 때는 따로 내지 않는다. 표제란이 있으면 저도 보낼 도면이다
      const send = f.on ?? (!used.has(f) || mode === 'with' || own.length > 0);
      let name = stem(f.file.name);
      let why: SendRow['why'];
      let guess = false;
      if (f.typed !== undefined) name = safeName(f.typed) || name;
      else if (rule) {
        const v = own[0];
        const made = nameBy(rule, (t) => ((k) => (k === 'file' ? stem(f.file.name) : k ? (v?.[k] ?? '') : ''))(TOKENS[t]));
        const keys = rolesIn(rule);
        // 규칙의 첫 칸(대개 번호)이 비면 다른 도면과 이름이 겹치기 쉬워, 처음 이름을 그대로 둔다
        if (!v && keys.length) why = 'title';
        else if (!made || (keys.length && !v![keys[0]!])) why = 'blank';
        else {
          name = made;
          guess = drawn.has(f.id) && keys.length > 0;
          if (new Set(own.map((x) => keys.map((k) => x[k]).join('\n'))).size > 1) why = 'many';
        }
      }
      const old = /\.[^.]*$/.exec(f.file.name)?.[0] ?? '';
      const ext = target === 'same' ? old : `.${target.format}`;
      return {
        f,
        used: used.has(f),
        send,
        path: [flat ? '' : f.file.folder, name + ext].filter(Boolean).join('/'),
        ...(why ? { why } : {}),
        ...(guess ? { drawn: true as const } : {}),
        refs: links.map((l) => l.hit),
        files: (f.needs?.files ?? []).map((x) => this.find(f.file, x.path, this.others, (o) => o).hit),
        guessed: links.flatMap((l, i) => (l.guess ? [f.needs!.refs[i]!.name] : [])),
      };
    });
    const extra = new Map<BatchFile, Extra>();
    const put = (file: BatchFile | null | undefined, folder: string): void => {
      if (file && !extra.has(file)) extra.set(file, { file, path: [flat ? '' : folder, file.name].filter(Boolean).join('/') });
    };
    if (extras)
      for (const r of this.sent(rows)) {
        r.files.forEach((x) => put(x, x?.folder ?? ''));
        for (const n of [...(r.f.needs?.shx ?? []), ...(r.f.needs?.ttf ?? [])]) put(this.fontFile(n), 'Fonts');
        for (const n of r.f.needs?.sheets ?? []) put(this.others.find((o) => same(o.name) === same(base(n))), 'PlotStyles');
      }
    const paths = [...rows.filter((r) => r.send).map((r) => r.path), ...[...extra.values()].map((x) => x.path)];
    const seen = new Set<string>();
    const clash = new Map<string, string>();
    for (const p of paths) seen.has(same(p)) ? clash.set(same(p), p) : seen.add(same(p));
    return { rows, extras: [...extra.values()], clashes: [...clash.values()], unused: this.others.filter((o) => !extra.has(o)) };
  }

  private fontFile(name: string): BatchFile | undefined {
    return this.others.find((o) => same(o.name) === same(base(name))) ?? this.kept.find((o) => same(o.name) === same(name));
  }
  /** 받는 쪽에 없을 수 있는 SHX 글꼴. assumed = AutoCAD에 함께 든 것으로 짐작한 것 */
  lostFonts(f: SendFile): { lost: string[]; assumed: string[] } {
    const l = (f.needs?.shx ?? []).filter((n) => !(this.options.extras && this.fontFile(n)) && !BUNDLED.has(n));
    return { lost: l.filter((n) => !ASSUMED.has(n)), assumed: l.filter((n) => ASSUMED.has(n)) };
  }

  /** 내용이 묶음에 드는 도면들: 보낼 것과, 묶을 때는 그 안에 드는 참조까지 */
  private sent(rows: readonly SendRow[]): SendRow[] {
    const by = new Map(rows.map((r) => [r.f, r]));
    const out = new Set(rows.filter((r) => r.send));
    if (this.options.refs === 'bind') for (const r of out) for (const x of r.refs) if (x) out.add(by.get(x)!);
    return [...out];
  }

  /** 도면 하나가 부르는 참조들을 끝까지. 이 도면이 0번이다 */
  private links(row: SendRow, by: ReadonlyMap<SendFile, SendRow>): { files: SendFile[]; links: PackFiles['links'] } {
    const files = [row.f];
    const links: PackFiles['links'] = [];
    for (let i = 0; i < files.length; i++)
      by.get(files[i]!)!.refs.forEach((x, k) => {
        if (!x) return;
        if (!files.includes(x)) files.push(x);
        links.push({ host: i, key: files[i]!.needs!.refs[k]!.key, ref: files.indexOf(x) });
      });
    // 서로 부르는 도면: 이 도면으로 되돌아오는 참조는 풀지 않는다
    return { files: files.slice(1), links: links.filter((l) => l.ref > 0) };
  }

  /** 도면 하나에 부르는 모든 그림. 참조 안의 것은 이 도면에서 본 경로로 */
  private pictures(row: SendRow, by: ReadonlyMap<SendFile, SendRow>, deep: boolean): { need: NeedFile; path: string; file: BatchFile | null }[] {
    const out: { need: NeedFile; path: string; file: BatchFile | null }[] = [];
    const walk = (r: SendRow, via: string, chain: readonly SendFile[]): void => {
      r.f.needs?.files.forEach((need, i) => out.push({ need, path: via ? pathThrough(via, need.path) : need.path, file: r.files[i] ?? null }));
      if (!deep || chain.length > 8) return;
      r.refs.forEach((x, i) => {
        const ref: NeedRef = r.f.needs!.refs[i]!;
        if (x && !chain.includes(x) && (chain.length === 1 || !ref.overlay)) walk(by.get(x)!, via ? pathThrough(via, ref.path) : ref.path, [...chain, x]);
      });
    };
    walk(row, '', [row.f]);
    return out;
  }

  /** 도면 하나의 할 일. clash = 묶으면 같은 경로가 되는 서로 다른 그림 */
  private job(row: SendRow, plan: SendPlan, by: ReadonlyMap<SendFile, SendRow>): { job: PackJob; clash: string } {
    const { refs: mode, purge } = this.options;
    const here = segs(row.path).slice(0, -1);
    const paths = new Map<string, string>();
    let clash = '';
    const put = (path: string, to: string): void => {
      const was = paths.get(pathKey(path));
      if (was !== undefined && was !== to) clash = path;
      paths.set(pathKey(path), to);
    };
    if (mode === 'with')
      row.refs.forEach((x, i) => {
        const to = x && by.get(x)!;
        if (to?.send) put(row.f.needs!.refs[i]!.path, relativePath(here, segs(to.path)));
      });
    const at = new Map(plan.extras.map((x) => [x.file, x.path]));
    for (const p of this.pictures(row, by, mode === 'bind')) if (p.file && at.has(p.file)) put(p.path, relativePath(here, segs(at.get(p.file)!)));
    return { job: { bind: mode === 'bind', purge, paths: [...paths] }, clash };
  }

  /** 지금 할 일로 만든 것인지 */
  fresh(row: SendRow, plan: SendPlan): boolean {
    return row.f.state === 'done' && row.f.done === this.key(row, plan);
  }
  private key(row: SendRow, plan: SendPlan): string {
    const { target, pdf, paper, extras } = this.options;
    const by = new Map(plan.rows.map((r) => [r.f, r]));
    return JSON.stringify([row.path, this.job(row, plan, by), target, pdf, paper, extras, this.links(row, by).files.map((f) => f.id)]);
  }

  // --- 차례 ---------------------------------------------------------------------

  read(): Promise<void> {
    return this.each('read', this.files.filter((f) => !f.needs && f.state !== 'failed'), async (f, live) => {
      const data = await f.file.arrayBuffer();
      if (!live()) return;
      const needs = await this.engine.needs(f.file.name, data, (_, p) => live() && this.at(f, p));
      if (live()) [f.needs, f.state] = [needs, 'read'];
    });
  }

  /** 만든다. 이름이 겹치면 하지 않는다 */
  async run(): Promise<void> {
    const plan = this.plan();
    if (plan.clashes.length || this.doing) return;
    const by = new Map(plan.rows.map((r) => [r.f, r]));
    const rows = plan.rows.filter((r) => r.send && r.f.needs);
    const { pdf } = this.options;
    const one = pdf === 'one';
    for (const r of plan.rows) if (!rows.includes(r) || one || !this.fresh(r, plan)) this.forget(r.f);
    this.book = null;
    let writer: PdfWriter | null = null;
    // 한 PDF의 쪽은 새 이름의 차례다
    const list = rows.filter((r) => r.f.state !== 'done').sort((a, b) => nameOrder(a.path, b.path));
    const shx = pdf === 'none' ? [] : plan.extras.filter((x) => /\.shx$/i.test(x.file.name)).map((x) => x.file);
    const lent = new Set<string>();
    await this.each(
      'run',
      list.map((r) => r.f),
      (f, live) => this.make(by.get(f)!, plan, by, writer, lent, live),
      async (live) => {
        // 함께 보낼 SHX 글꼴로 그린다
        const fonts = await Promise.all(shx.map(async (x) => ({ name: x.name, data: new Uint8Array(await x.arrayBuffer()) })));
        if (live() && fonts.length) this.engine.shx(fonts);
        if (one) writer = new (await import('./export')).PdfWriter(this.engine);
      },
      async (live) => {
        const blob = writer?.pages ? await writer.finish('') : null;
        if (live() && blob) this.book = { blob, pages: writer!.pages };
      },
    );
    if (lent.size) (await import('./sendpdf')).giveBack(lent);
  }

  private forget(f: SendFile): void {
    [f.out, f.report, f.pages, f.notes, f.done, f.asIs] = [[], undefined, undefined, [], '', undefined];
    if (f.needs) [f.state, f.failure] = ['read', undefined];
  }

  private async make(row: SendRow, plan: SendPlan, by: ReadonlyMap<SendFile, SendRow>, writer: PdfWriter | null, lent: Set<string>, live: () => boolean): Promise<void> {
    const { f } = row;
    const { target, pdf, paper } = this.options;
    const needs = f.needs!;
    const { job, clash } = this.job(row, plan, by);
    const { files, links } = this.links(row, by);
    const bytes = await f.file.arrayBuffer();
    if (!live()) return;
    const bind = job.bind && links.some((l) => l.host === 0);
    // 읽다가 잃은 것이 있는 참조를 묶어도 그것이 사라진다
    const refused = [f, ...(bind ? files : [])].find((x) => x.needs?.refused)?.needs!.refused;
    if (refused) return void ([f.report, f.state, f.done] = [{ source: needs.source, wrote: null, warnings: [], bound: [], skipped: 0, nested: 0, purged: {}, columns: 0, refused }, 'done', this.key(row, plan)]);
    if (clash) throw new Clash(clash);
    const moved = job.paths.some(([k, to]) => [...needs.refs, ...needs.files].some((x) => pathKey(x.path) === k && k !== pathKey(to)));
    const idle = !bind && !job.purge && !moved && target === 'same';
    // PDF는 참조를 모두 묶은 사본으로 그린다. 부르는 것이 없으면 처음 파일로 그린다
    const pics = pdf === 'none' ? [] : this.pictures(row, by, true);
    const flat = pdf !== 'none' && (links.length || pics.some((p) => p.file)) ? { bind: true, purge: false, paths: pics.flatMap((p): [string, string][] => (p.file ? [[pathKey(p.path), this.lentName(p.file)]] : [])) } : undefined;
    const out: SendFile['out'] = [];
    let picture: ArrayBuffer | null = null;
    if (!idle || flat) {
      const refs: PackFiles = { files: await Promise.all((bind || flat ? files : []).map(async (x) => ({ name: x.file.name, data: await x.file.arrayBuffer() }))), links: bind || flat ? links : [] };
      if (!live()) return;
      const got = await this.engine.pack({ name: f.file.name, data: bytes.slice(0) }, refs, job, idle ? null : target, flat, (stage, p) => live() && this.at(f, stage === 'read' ? p * 0.4 : -1));
      if (!live()) return;
      f.report = got.report;
      picture = got.flat;
      if (got.data) out.push({ name: row.path, blob: new Blob([got.data as BlobPart], { type: got.report.wrote?.format === 'dxf' ? 'application/dxf' : 'application/acad' }) });
      else if (!idle) return void ([f.state, f.done] = ['done', this.key(row, plan)]);
    }
    if (idle) {
      out.push({ name: row.path, blob: new Blob([bytes]) });
      f.asIs = true;
    }
    if (pdf !== 'none') {
      const { make } = (this.maker ??= ((m) => ({ make: m.make.bind(m) }))(new (await import('../convert/pdf-make')).PdfMaker(this.engine, this.fonts)));
      const drawn = flat ? await (await import('./sendpdf')).lendAll(this.engine, pics.flatMap((p) => (p.file ? [{ need: p.need, file: p.file, name: this.lentName(p.file) }] : [])), lent) : 0;
      if (!live()) return;
      try {
        const name = base(row.path);
        const r = await make({ name, size: bytes.byteLength }, picture ?? bytes, paper, (p) => live() && this.at(f, p), undefined, writer ?? undefined);
        if (!live()) return;
        f.pages = r.pages;
        const whole = drawn === pics.length;
        // 참조와 그림을 넣어 그렸으므로, 하나씩 바꾸는 쪽의 말은 맞지 않는다. 찾지 못한 참조만 말한다
        const lost = this.missing(row, by, true).length > 0;
        f.notes = [...r.notes.filter((n) => n !== NOTE_XREF && !(n === NOTE_IMAGE && whole)), ...(lost ? ['찾지 못한 외부 참조는 PDF에도 그리지 못했습니다.'] : [])];
        if (!writer) out.push({ name: `${stem(row.path)}.pdf`, blob: r.blob });
      } catch (e) {
        if (!live()) return;
        const why = pdfFailure(e);
        f.notes = ['PDF로 만들지 못했습니다.', why.info.message];
      }
    }
    [f.out, f.state, f.done] = [out, 'done', this.key(row, plan)];
  }

  /** PDF에 그릴 그림의 열쇠: 이름이 같은 다른 그림과 섞이지 않게 번호를 붙인다 */
  private readonly lentName = (file: BatchFile): string => `send-${this.others.indexOf(file)}-${file.name}`.toLowerCase();

  /** 찾지 못했거나 함께 넣지 못한 참조와 그림. drawn = PDF에 그리지 못한 참조만 */
  missing(row: SendRow, by: ReadonlyMap<SendFile, SendRow> = new Map(this.plan().rows.map((r) => [r.f, r])), drawn = false): string[] {
    const { refs: mode, extras } = this.options;
    const refs = row.refs.flatMap((x, i) => (x && (drawn || mode === 'bind' || (by.get(x)!.send && mode === 'with' && !failed(x))) ? [] : [row.f.needs!.refs[i]!.path]));
    if (drawn) return refs;
    const deep = this.pictures(row, by, mode === 'bind').filter((p) => !p.file || !extras).map((p) => p.path);
    // 묶는 참조 안의 참조
    const inner = mode === 'bind' ? this.links(row, by).files.flatMap((f) => by.get(f)!.refs.flatMap((x, i) => (x || f.needs!.refs[i]!.overlay ? [] : [f.needs!.refs[i]!.path]))) : [];
    return [...new Set([...refs, ...inner, ...deep])];
  }

  private at(f: SendFile, p: number): void {
    f.progress = p;
    this.onChange?.(f);
  }

  private async each(what: 'read' | 'run', list: readonly SendFile[], work: (f: SendFile, live: () => boolean) => Promise<void>, first?: (live: () => boolean) => Promise<void>, last?: (live: () => boolean) => Promise<void>): Promise<void> {
    if (this.doing) return;
    const mine = this.stops;
    const live = (): boolean => mine === this.stops;
    [this.doing, this.todo, this.finished] = [what, list.length, 0];
    this.onChange?.(null);
    await this.fonts.ready();
    await first?.(live);
    for (const f of list) {
      if (!live()) return;
      [f.state, f.progress, f.failure] = [what === 'run' ? 'working' : 'reading', -1, undefined];
      this.onChange?.(f);
      try {
        await work(f, live);
      } catch (e) {
        if (!live()) return;
        [f.state, f.out] = ['failed', []];
        f.failure =
          e instanceof Clash
            ? { info: { code: 'clash', message: '결합하면 경로가 같아지는 서로 다른 그림이 있어 만들지 못했습니다.', hint: '외부 참조를 함께 넣기로 바꾸거나, 그림의 이름을 다르게 하십시오.' }, detail: e.message, opened: true, kind: 'read_error' }
            : e instanceof EngineError
              ? convertFailure(e.code, e.message)
              : unread(e, f.file.size);
      }
      if (!live()) return;
      this.finished++;
      this.onChange?.(f);
    }
    await last?.(live);
    if (!live()) return;
    this.doing = null;
    this.onChange?.(null);
    this.onEnd?.(what, false);
  }

  // --- 결과 ---------------------------------------------------------------------

  /** 묶음에 넣을 파일들. 목록은 따로 넣는다 */
  async outputs(plan: SendPlan, book: string): Promise<{ name: string; blob: Blob }[]> {
    const made = plan.rows.flatMap((r) => r.f.out);
    if (this.book) made.push({ name: freeName(book, new Set(made.map((x) => same(x.name)))), blob: this.book.blob });
    for (const x of plan.extras) made.push({ name: x.path, blob: new Blob([await x.file.arrayBuffer()]) });
    return made;
  }

  /** 묶음의 목록: 파일마다 한 줄. why = 내지 못한 까닭의 글 */
  sheet(plan: SendPlan, tr: Word, why: (f: SendFile) => string[]): ExtractResult {
    const by = new Map(plan.rows.map((r) => [r.f, r]));
    const lists = (l: readonly string[]): string => l.join(', ');
    return {
      columns: ['처음 파일', '새 파일', '결과', '까닭', '한 일', '결합한 외부 참조', '빠진 참조와 그림', '빠진 글꼴', '지운 것', '읽은 형식', '낸 형식', '버전을 낮춰 잃는 것', 'PDF 쪽 수', '비고'].map(tr),
      rows: [
        ...plan.rows.map((r) => {
          const { f } = r;
          const { report, needs } = f;
          const fonts = this.lostFonts(f);
          const loss = lossSummary(report?.warnings ?? []);
          const made = f.out.length > 0;
          return [
            pathOf(f.file),
            lists(f.out.map((x) => x.name)),
            tr(outcomeOf(r)),
            why(f).join(' '),
            made ? lists(jobsOf(r, tr)) : '',
            lists(report?.bound ?? []),
            r.send && needs ? lists(this.missing(r, by)) : '',
            r.send ? lists(fonts.lost) : '',
            lists(purgedText(report?.purged ?? {}, tr)),
            needs ? sourceLabel(needs.source.format, needs.source.version) : '',
            report?.wrote ? sourceLabel(report.wrote.format, report.wrote.version) : made && needs ? sourceLabel(needs.source.format, needs.source.version) : '',
            loss.losses.map((l) => `${tr(l.message)} (${l.count})${l.types.length ? ` ${l.types.join(', ')}` : ''}`).join(' / '),
            f.pages === undefined ? '' : String(f.pages),
            [...this.remarks(r, tr), ...(fonts.assumed.length && r.send ? [`${tr('AutoCAD에 함께 든 것으로 짐작한 글꼴(확인하지 않음)')}: ${lists(fonts.assumed)}`] : []), ...(needs?.ttf.length && r.send ? [`${tr('트루타입 글꼴은 받는 쪽 컴퓨터의 것을 씀')}: ${lists(needs.ttf)}`] : []), ...f.notes.map(tr)].join(' / '),
          ];
        }),
        ...plan.extras.map((x) => [pathOf(x.file), x.path, tr('함께 넣음'), ...Array<string>(11).fill('')]),
        ...plan.unused.map((x) => [pathOf(x), '', tr('뺌'), tr('도면이 쓰지 않음'), ...Array<string>(10).fill('')]),
      ],
    };
  }

  /** 도면 하나에 덧붙일 말 */
  remarks(r: SendRow, tr: Word): string[] {
    const { report } = r.f;
    return [
      ...(r.why && r.send && r.f.needs ? [tr(WHY[r.why])] : []),
      ...(r.drawn && r.send ? [tr(DRAWN_NAME)] : []),
      ...(r.guessed.length ? [`${tr('이름이 같은 파일이 여럿이라 폴더로 짐작한 참조')}: ${r.guessed.join(', ')}`] : []),
      ...(report?.nested ? [`${tr('파일이 없거나 서로 참조해, 결합한 블록에 넣지 못한 참조 안의 참조')} ${report.nested}`] : []),
      ...(report?.columns ? [`${tr('여러 단 문자를 단마다 하나로 나눔')} ${report.columns}`] : []),
      ...(report?.skipped ? [`${tr('결합할 때 옮기지 못한 객체')} ${report.skipped}`] : []),
    ];
  }
}

/** 글로 적은 표제란에서 짐작한 이름 */
export const DRAWN_NAME = '글로 적은 표제란에서 짐작한 값으로 이름을 지음';
export const WHY = { title: '표제란을 찾지 못해 처음 이름을 그대로 씀', blank: '표제란의 칸이 비어 처음 이름을 그대로 씀', many: '표제란이 여럿이라 첫 번째 것으로 이름을 지음' } as const;

class Clash extends Error {}

const failed = (f: SendFile): boolean => f.state === 'failed' || !!f.report?.refused;

function freeName(name: string, taken: ReadonlySet<string>): string {
  let out = name;
  for (let i = 2; taken.has(same(out)); i++) out = name.replace(/(\.[^.]*)$/, `(${i})$1`);
  return out;
}

/** 줄의 결과를 한 낱말로 */
export function outcomeOf({ f, send }: SendRow): string {
  if (!send) return '뺌';
  if (f.state === 'failed') return '못 함';
  if (f.report?.refused) return '내지 않음';
  return f.out.length ? '완료' : '하지 않음';
}

const PURGED: Readonly<Record<keyof Purged, string>> = { blocks: '블록', layers: '도면층', linetypes: '선종류', textStyles: '문자 스타일', dimStyles: '치수 스타일', mleaderStyles: '다중 지시선 스타일', tableStyles: '테이블 스타일', mlineStyles: '다중선 스타일', groups: '그룹', regApps: '등록된 응용프로그램' };
/** 「블록 3, 도면층 12」 */
export const purgedText = (p: Purged, tr: Word): string[] => (Object.keys(PURGED) as (keyof Purged)[]).flatMap((k) => (p[k]?.length ? [`${tr(PURGED[k])} ${p[k]!.length}`] : []));

/** 한 일들 */
export function jobsOf({ f }: SendRow, tr: Word): string[] {
  const { report, needs } = f;
  if (f.asIs) return [tr('처음 파일 그대로')];
  if (!report?.wrote || !needs) return [];
  return [
    ...(report.bound.length ? [`${tr('외부 참조를 결합함')} ${report.bound.length}`] : []),
    ...(Object.keys(report.purged).length ? [tr('쓰지 않는 것을 지움')] : []),
    ...(report.wrote.version !== report.source.version || report.wrote.format !== report.source.format ? [tr('형식을 바꿈')] : []),
    tr('다시 읽어 처음 도면과 같음을 확인함'),
  ];
}
