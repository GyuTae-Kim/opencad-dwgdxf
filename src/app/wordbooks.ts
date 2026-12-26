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

/** 짝들을 그 용어집에 더한다. 같은 원문에 다른 번역이 있던 것은 새것으로 바꾸고 changed로 알린다: 원문 · 앞의 것 · 새것 */
export function addToBook(name: string, pairs: readonly (readonly [string, string])[]): { added: number; changed: [string, string, string][]; kept: boolean } {
  const books = wordBooks();
  let book = books.find((b) => b.name === name);
  if (!book) books.push((book = { name, pairs: [] }));
  const by = new Map(book.pairs.map(([a, b]) => [wordKey(a), b]));
  const out = { added: 0, changed: [] as [string, string, string][], kept: true };
  for (const [a, b] of pairs) {
    const [k, to] = [wordKey(a), tidy(b)];
    if (!to || brokenMarks(k, to).length) continue;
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
