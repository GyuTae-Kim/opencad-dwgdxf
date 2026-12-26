/**
 * 옮기는 사람에게 보일 글과, 옮긴 글을 서식이 든 글로 되돌리기(두 말 도면 WORDSET — 800차). 화면과 워커가 함께 쓰고 도면을 모른다.
 *
 * 서식 코드를 그대로 보이면 옮기다 깨진다. 번역 도구들처럼 표시로 바꾸는 것이며 그 꼴은 정한 것이다:
 *  - 서식(색 · 높이 · 글꼴 …)이 다른 토막은 {1>…<1}로 두른다. 글 전체가 한 서식이면 표시가 없다. 바탕은 가장 많은 글자의 서식이다
 *  - 쌓은 글 · 필드 · 탭 · 치수의 잰 값 · 단 나누기는 {2} 하나다. 무엇인지는 notes가 말한다
 *  - 글에 적힌 중괄호도 {3} 하나로 바꾼다: 옮긴 글의 중괄호는 모두 표시다
 *  - 줄바꿈은 \n이다. 한 줄 문자에는 줄을 바꿀 수 없어 빈칸으로 한다
 */
import type { TextMode } from '../annot/findreplace';
import { type Fmt, type Item, type Para, type RichDoc, cleanFmt, decodeStack, fmtKey, parseRich, serializeRich } from '../../text/mtextedit';

export type MarkKind = 'style' | 'stack' | 'field' | 'tab' | 'measure' | 'column' | 'under' | 'brace';
/** 표시 하나의 뜻. text = 쌓은 글이나 중괄호의 글, 서식이 다른 토막이면 그 글 */
export interface MarkNote {
  kind: MarkKind;
  text: string;
}
export interface Marked {
  text: string;
  /** n번 표시의 뜻은 notes[n − 1] */
  notes: MarkNote[];
}

const TOKEN = /\{(\d+)>|<(\d+)\}|\{(\d+)\}/g;
const richOf = (src: string, mode: TextMode): RichDoc => parseRich(src, { mode: mode === 'text' ? 'text' : 'mtext', measure: mode === 'dim', fields: true });
const write = (doc: RichDoc, mode: TextMode): string => serializeRich(doc, { mode: mode === 'text' ? 'text' : 'mtext' });

/** 표시가 가리키는 것: 토막의 서식이나, 그대로 넣을 조각이나, 다음 문단 앞의 나누기 */
type Mark = { fmt: Fmt } | { item: Item } | { brk: Para['brk']; para: number };
interface Laid extends Marked {
  doc: RichDoc;
  base: Fmt;
  marks: Mark[];
}

function lay(src: string, mode: TextMode): Laid {
  const doc = richOf(src, mode);
  const count = new Map<string, { f: Fmt; n: number }>();
  for (const p of doc.paras)
    for (const it of p.items) {
      if (it.k !== 'ch' || !it.c.trim()) continue;
      const k = fmtKey(it.f);
      const had = count.get(k);
      if (had) had.n++;
      else count.set(k, { f: it.f, n: 1 });
    }
  // 수가 같으면 서식이 적은 쪽이다
  const base = [...count.values()].reduce<{ f: Fmt; n: number }>((a, b) => (b.n > a.n || (b.n === a.n && fmtKey(b.f).length < fmtKey(a.f).length) ? b : a), { f: doc.paras[0]!.items[0]?.f ?? {}, n: 0 }).f;
  const own = fmtKey(base);
  const [notes, marks]: [MarkNote[], Mark[]] = [[], []];
  const put = (mark: Mark, kind: MarkKind, text: string): string => {
    marks.push(mark);
    notes.push({ kind, text });
    return `{${marks.length}}`;
  };
  let out = '';
  doc.paras.forEach((p, k) => {
    if (k) out += p.brk === 'P' ? '\n' : put({ brk: p.brk, para: k }, p.brk === 'N' ? 'column' : 'under', '');
    for (let i = 0; i < p.items.length; ) {
      const it = p.items[i]!;
      if (it.k === 'stack' || it.k === 'field' || it.k === 'tab' || it.k === 'measure' || it.c === '{' || it.c === '}') {
        out += put({ item: it }, it.k === 'ch' ? 'brace' : it.k, it.k === 'stack' ? `${decodeStack(it.top)}/${decodeStack(it.bot)}` : it.k === 'ch' ? it.c : '');
        i++;
        continue;
      }
      const key = fmtKey(it.f);
      let [j, run, inner] = [i, '', '']; // 이 서식이 이어지는 데까지
      const n = key === own ? 0 : marks.push({ fmt: it.f });
      if (n) notes.push({ kind: 'style', text: '' });
      for (; j < p.items.length; j++) {
        const x = p.items[j]!;
        if (x.k !== 'ch' || x.c === '{' || x.c === '}' || fmtKey(x.f) !== key) break;
        // 보통 빈칸과 구별되지 않는 빈칸도 빈칸으로 보인다
        run += x.c === '\u00a0' ? ' ' : x.c;
        inner += x.c;
      }
      if (n) notes[n - 1]!.text = inner.trim();
      out += n ? `{${n}>${run}<${n}}` : run;
      i = j;
    }
  });
  return { text: out, notes, doc, base, marks };
}

export const markUp = (src: string, mode: TextMode): Marked => (({ text, notes }) => ({ text, notes }))(lay(src, mode));

/** 줄 끝을 하나로, 앞뒤의 빈칸을 뗀 옮긴 글 */
export const tidy = (s: string): string => s.replace(/\r\n?/g, '\n').replace(/[\u200b\ufeff]/g, '').trim();
/** 원문의 열쇠: 같은 글인지는 이것으로 본다 */
export const wordKey = (s: string): string => tidy(s).normalize('NFC');

/** 표시가 빠지거나 겹치거나 엇갈리지 않았는지. 어긋난 표시들(빠진 것과 모르는 것) */
export function brokenMarks(source: string, text: string): string[] {
  const list = (s: string): string[] => [...s.matchAll(TOKEN)].map((m) => m[0]);
  const [want, got] = [list(source), list(text)];
  const bad = new Set<string>();
  for (const t of new Set([...want, ...got])) if (want.filter((x) => x === t).length !== got.filter((x) => x === t).length) bad.add(t);
  // 닫는 표시가 먼저 오거나 두 토막이 엇갈린다
  const open: string[] = [];
  for (const t of got) {
    if (t.endsWith('>')) open.push(t.slice(1, -1));
    else if (t.startsWith('<') && open.pop() !== t.slice(1, -1)) bad.add(t);
  }
  // 표시가 되다 만 중괄호
  const rest = text.replace(TOKEN, '');
  if (/[{}]/.test(rest)) bad.add(/[{}]/.exec(rest)![0]);
  return [...bad];
}
/** 표시를 뺀 글 */
export const unmarked = (s: string): string => s.replace(TOKEN, '');

/** 띄어쓰기 · 대소문자 · 전각과 반각 · 이음표만 다르면 같은 열쇠: 표기가 갈린 글을 찾는다(807차). 수 사이의 부호(1/2 · 1:100)는 뜻이 다르다 */
export const looseKey = (marked: string): string => unmarked(marked).normalize('NFKC').toUpperCase().replace(/\s+/g, '').replace(/[\p{P}\p{S}]+/gu, (m, at: number, all: string) => (/\d/.test(all[at - 1] ?? '') && /\d/.test(all[at + m.length] ?? '') ? m : ''));

export type InsertHow = 'replace' | 'below' | 'beside';
export interface BuildOptions {
  how: InsertHow;
  /** 옆에 넣을 때 사이의 글 */
  gap: string;
  /** 옮긴 글의 폭: 원문 서식의 몇 배인지 */
  squeeze?: number;
  /** 옮긴 글에 쓸 트루타입 글꼴 */
  font?: string;
}

/** 옮긴 글을 원문의 서식으로 짠다 */
function weave(src: Laid, to: string, mode: TextMode, { squeeze = 1, font }: BuildOptions): RichDoc {
  const dress = (f: Fmt): Fmt => cleanFmt({ ...f, ...(squeeze !== 1 && mode !== 'text' ? { width: +((f.width ?? 1) * squeeze).toFixed(4) } : {}), ...(font && mode !== 'text' ? { font: { code: 'f', spec: `${font}|b0|i0|c0|p0` } } : {}) });
  // 특수 기호(∅ ° ±)는 원문의 표기를 다시 쓴다
  const raws = new Map<string, string>();
  for (const p of src.doc.paras) for (const it of p.items) if (it.k === 'ch' && it.raw !== undefined && it.c > '\u00a0' && !raws.has(it.c)) raws.set(it.c, it.raw);
  const paraOf = (i: number, brk: Para['brk'], own: boolean): Para => {
    const from = src.doc.paras[Math.min(i, src.doc.paras.length - 1)]!;
    return { items: [], pf: { ...from.pf, tabs: [...from.pf.tabs] }, praw: own && i < src.doc.paras.length ? [...from.praw] : [], brk };
  };
  let [at, para] = [0, paraOf(0, 'P', true)];
  const out: RichDoc = { paras: [para] };
  const next = (i: number, brk: Para['brk']): void => {
    at = i;
    out.paras.push((para = paraOf(at, brk, true)));
  };
  const stack: Fmt[] = [];
  const say = (s: string): void => {
    const f = dress(stack.at(-1) ?? src.base);
    for (const c of s) {
      if (c === '\n' && mode !== 'text') next(at + 1, 'P');
      else if (c === '\t') para.items.push({ k: 'tab', f });
      else para.items.push(((raw) => (raw === undefined ? { k: 'ch', c: c === '\n' ? ' ' : c, f } : { k: 'ch', c, f, raw }))(raws.get(c)));
    }
  };
  let from = 0;
  for (const m of to.matchAll(TOKEN)) {
    say(to.slice(from, m.index));
    from = m.index + m[0].length;
    const mark = src.marks[Number(m[1] ?? m[2] ?? m[3]) - 1];
    if (m[2]) stack.pop();
    else if (!mark) continue;
    else if ('fmt' in mark) stack.push(mark.fmt);
    else if ('brk' in mark) next(mark.para, mark.brk);
    else para.items.push(mark.item);
  }
  say(to.slice(from));
  return out;
}

const sameRich = (a: RichDoc, b: RichDoc): boolean => {
  const plain = (d: RichDoc): string => JSON.stringify(d.paras.map((p) => [p.brk, p.pf, p.items.map((it) => ({ ...it, f: fmtKey(it.f) }))]));
  return plain(a) === plain(b);
};

/** 원문의 글자는 하나도 건드리지 않고 그 뒤에 잇는다. brk면 다음 줄에 */
function append(src: string, was: RichDoc, more: RichDoc, brk: boolean, mode: TextMode): string {
  const last = was.paras.at(-1)!;
  // 앞 문단에서 이어받는 문단 서식까지 맞춰 뒤의 글만 쓴다
  const lead: Para = { items: [], pf: last.pf, praw: [], brk: 'P' };
  const text = write({ paras: brk ? [lead, ...more.paras] : [{ ...more.paras[0]!, pf: last.pf, praw: [] }, ...more.paras.slice(1)] }, mode);
  const cut = write({ paras: [lead] }, mode).length;
  const tail = text.slice(cut);
  const want: RichDoc = brk ? { paras: [...was.paras, ...more.paras] } : { paras: [...was.paras.slice(0, -1), { ...last, items: [...last.items, ...more.paras[0]!.items] }, ...more.paras.slice(1)] };
  // 원문이 닫지 않은 서식 코드는 뒤의 글까지 물들인다: 그때는 원문을 묶는다
  for (const head of [src, `{${src}}`]) if (sameRich(richOf(head + tail, mode), want)) return head + tail;
  return write(want, mode);
}

/** 옮긴 글을 넣은 서식 문자열. to는 tidy를 지난, 표시가 온전한 글이다 */
export function buildWords(src: string, mode: TextMode, to: string, opt: BuildOptions): string {
  const own = lay(src, mode);
  const made = weave(own, to, mode, opt);
  if (opt.how === 'replace') return write(made, mode);
  if (mode === 'text') return src + opt.gap + write(made, mode);
  if (opt.how === 'below') return append(src, own.doc, { paras: made.paras.map((p, i) => (i ? p : { ...p, brk: 'P' })) }, true, mode);
  const f = own.base;
  const gap = (p: Para): Para => ({ ...p, items: [...[...opt.gap].map((c): Item => ({ k: 'ch', c, f })), ...p.items] });
  // 줄의 수가 같으면 줄마다 그 옆에
  if (made.paras.length > 1 && made.paras.length === own.doc.paras.length) return write({ paras: own.doc.paras.map((p, i) => ({ ...p, items: [...p.items, ...gap(made.paras[i]!).items] })) }, mode);
  return append(src, own.doc, { paras: made.paras.map((p, i) => (i ? p : gap(p))) }, false, mode);
}

/** 옮긴 글만의 서식 문자열(한 줄 문자의 아래에 새 문자로 넣을 때) */
export const wovenText = (src: string, mode: TextMode, to: string, opt: Omit<BuildOptions, 'how' | 'gap'>): string => write(weave(lay(src, mode), to, mode, { ...opt, how: 'replace', gap: '' }), mode);

/** 옮길 글이 아닌 것: 글자가 없거나, 도면 번호 · 규격 · 재료의 기호(A-101 · H-300x300 · D10@200 · THK 12 · X1)이거나, 축척과 날짜다. 정한 규칙이고 사람이 바꾼다 */
export function codeLike(marked: string): boolean {
  const s = unmarked(marked).replace(/\s+/g, ' ').trim();
  if (!/\p{L}/u.test(s)) return true;
  if (/[^\p{Script=Latin}\P{L}]/u.test(s)) return false;
  return s.split(/[\s,/~+@()]+/).every((w) => !w || !/\p{L}/u.test(w) || /^(?:mm|cm|m|kg|kN|MPa|EA|THK|TYP|SS|GL|FL|EL|CL|No|x)\.?$/i.test(w) || (/\d/.test(w) && !/\p{L}{4}/u.test(w)) || /^[A-Z]{1,2}$/.test(w));
}

/** 옮길 말. same = 다른 말로 옮기지 않고 표기만 고친다(807차) */
export type Tongue = 'ko' | 'en' | 'ja' | 'zh' | 'same';
const [HANGUL, KANA] = [/\p{Script=Hangul}/u, /[\p{Script=Hiragana}\p{Script=Katakana}]/u];
/** 그 말로 옮길 글인지: 이미 그 말로만 적은 글은 뺀다. 한자만 적은 글은 일본어인지 중국어인지 몰라 그 두 말로 옮길 때도 둔다 */
export function wantsWords(marked: string, to: Tongue): boolean {
  if (codeLike(marked)) return false;
  if (to === 'same') return true;
  const s = unmarked(marked);
  if (to === 'en') return /[^\p{Script=Latin}\P{L}]/u.test(s);
  if (to === 'ko') return !HANGUL.test(s) || KANA.test(s);
  if (to === 'ja') return !KANA.test(s);
  return true;
}
