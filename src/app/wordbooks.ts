/**
 * 용어집(두 말 도면 — 800차): 원문과 옮긴 글의 짝을 이름 붙여 이 브라우저에 둔다. 다른 도면에서 같은 원문(표시까지 같은 글)에 쓴다. 파일로 주고받는 것은 옮길 글의 표와 같은 꼴이다
 */
import { brokenMarks, tidy, wordKey } from '../edit/batch/marks';
import { prefJson, prefSet } from './prefstore';

const KEY = 'opencad.wordbooks';
export interface WordBook {
  name: string;
  pairs: [string, string][];
}

const isPair = (v: unknown): v is [string, string] => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'string');
export const wordBooks = (): WordBook[] =>
  ((v) => (Array.isArray(v) ? v : []))(prefJson(KEY)).flatMap((b) => {
    const { name, pairs } = (b ?? {}) as Partial<WordBook>;
    return typeof name === 'string' && name.trim() && Array.isArray(pairs) ? [{ name, pairs: pairs.filter(isPair) }] : [];
  });
const keep = (books: readonly WordBook[]): boolean => prefSet(KEY, books.length ? JSON.stringify(books) : null);

/** 짝들을 그 용어집에 더한다. 같은 원문에 다른 번역이 있던 것은 새것으로 바꾸고 changed로 알린다: 원문 · 앞의 것 · 새것. 표시가 깨진 짝은 넣지 않고 broken으로 */
export function addToBook(name: string, pairs: readonly (readonly [string, string])[]): { added: number; changed: [string, string, string][]; broken: [string, string][]; kept: boolean } {
  const books = wordBooks();
  let book = books.find((b) => b.name === name);
  if (!book) books.push((book = { name, pairs: [] }));
  const by = new Map(book.pairs.map(([a, b]) => [wordKey(a), b]));
  const out = { added: 0, changed: [] as [string, string, string][], broken: [] as [string, string][], kept: true };
  for (const [a, b] of pairs) {
    const [k, to] = [wordKey(a), tidy(b)];
    if (!k || !to) continue;
    if (brokenMarks(k, to).length) {
      out.broken.push([k, to]);
      continue;
    }
    const had = by.get(k);
    if (had === undefined) out.added++;
    else if (had !== to) out.changed.push([k, had, to]);
    by.set(k, to);
  }
  book.pairs = [...by];
  out.kept = keep(books);
  return out;
}
export const dropBook = (name: string): boolean => keep(wordBooks().filter((b) => b.name !== name));

export const BOOK_COLUMNS = ['원문', '옮긴 글'];
/** 파일로 받은 표의 짝들(807차). 머리글이 원문과 옮긴 글이면 그 열을(옮길 글의 표도 된다), 아니면 첫 두 열을 모두 짝으로 본다 */
export function bookPairs(lines: readonly (readonly string[])[], tr: (s: string) => string): [string, string][] {
  const bare = (s = ''): string => (/^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s);
  const [head = []] = lines;
  const cols = BOOK_COLUMNS.map((c) => head.findIndex((h) => [c, tr(c)].includes(h.trim())));
  const named = cols.every((c) => c >= 0);
  const [a, b] = named ? (cols as [number, number]) : [0, 1];
  return (named ? lines.slice(1) : lines).flatMap((l): [string, string][] => ((from, to) => (from.trim() && to.trim() ? [[from, to]] : []))(bare(l[a]), bare(l[b])));
}
