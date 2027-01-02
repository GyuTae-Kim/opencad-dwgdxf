/**
 * ISO 10303-21의 글을 쓰고 읽는다(IFCEXPORT — 834차). 화면도 IFC도 모른다.
 * 근거(읽은 쪽): ISO 10303-21 3판의 6.4(수 · 글 · 바이트의 꼴). 따옴표와 역빗금은 두 번 적고, 영문자 밖은 \X2\ … \X0\(16비트)과 \X4\ … \X0\(32비트)으로 적는다.
 * 3판은 UTF-8을 그대로 적어도 되지만 IFC4를 읽는 프로그램에는 2판까지만 아는 것이 있어 늘 부호로 적는다(정한 것). 수에는 소수점이 꼭 있고 지수는 E다
 */
export interface Ref {
  ref: number;
}
/** 그대로 적는 말(.ELEMENT. · * · 정수) */
export interface Raw {
  raw: string;
}
export type Arg = string | number | null | Ref | Raw | readonly Arg[];
export const word = (s: string): Raw => ({ raw: `.${s}.` });
export const whole = (n: number): Raw => ({ raw: String(Math.round(n)) });
export const DERIVED: Raw = { raw: '*' };
/** 골라 적는 값: IFCLENGTHMEASURE(25.4) */
export const typed = (name: string, v: Arg): Raw => ({ raw: `${name}(${argOf(v)})` });

const hex = (n: number, wide: number): string => n.toString(16).toUpperCase().padStart(wide, '0');
export function textOf(s: string): string {
  let out = '';
  let wide = '';
  const flush = (): void => {
    if (wide) out += `\\X2\\${wide}\\X0\\`;
    wide = '';
  };
  for (const c of s) {
    const n = c.codePointAt(0)!;
    if (n > 0x7e && n !== 0x7f && n <= 0xffff) {
      wide += hex(n >= 0xd800 && n < 0xe000 ? 0xfffd : n, 4);
      continue;
    }
    flush();
    out += n > 0xffff ? `\\X4\\${hex(n, 8)}\\X0\\` : n < 0x20 || n === 0x7f ? `\\X\\${hex(n, 2)}` : c === "'" ? "''" : c === '\\' ? '\\\\' : c;
  }
  flush();
  return `'${out}'`;
}
export function realOf(v: number): string {
  if (!Number.isFinite(v)) throw new Error('수가 아니다');
  const [m, e] = String(v === 0 ? 0 : v).split('e') as [string, string?];
  return (m.includes('.') ? m : `${m}.`) + (e === undefined ? '' : `E${Number(e)}`);
}
function argOf(a: Arg): string {
  if (a === null) return '$';
  if (typeof a === 'string') return textOf(a);
  if (typeof a === 'number') return realOf(a);
  if (Array.isArray(a)) return `(${(a as readonly Arg[]).map(argOf).join(',')})`;
  return 'ref' in a ? `#${a.ref}` : (a as Raw).raw;
}
export class StepText {
  private readonly rows: string[] = [];
  add(name: string, ...args: Arg[]): Ref {
    const ref = this.rows.length + 1;
    this.rows.push(`#${ref}=${name}(${args.map(argOf).join(',')});`);
    return { ref };
  }
  /** 온 글. 이름과 때는 머리에만 적힌다 */
  text(schema: string, said: string, name: string, when: string, by: string): string {
    return ['ISO-10303-21;', 'HEADER;', `FILE_DESCRIPTION((${textOf(said)}),'2;1');`, `FILE_NAME(${textOf(name)},${textOf(when)},(''),(''),${textOf(by)},${textOf(by)},'');`, `FILE_SCHEMA((${textOf(schema)}));`, 'ENDSEC;', 'DATA;', ...this.rows, 'ENDSEC;', 'END-ISO-10303-21;', ''].join('\n');
  }
}

// --- 읽기 ----------------------------------------------------------------------------------------

/** 읽은 값: 글 · 수 · 비운 것($) · 셈해 얻는 것(*) · 가리킴 · 낱말 · 목록 · 이름을 붙인 값 */
export type Value = { k: 'text'; v: string } | { k: 'num'; v: number } | { k: 'none' } | { k: 'derived' } | { k: 'ref'; v: number } | { k: 'word'; v: string } | { k: 'list'; v: Value[] } | { k: 'typed'; name: string; v: Value[] };
export interface Row {
  name: string;
  args: Value[];
}
export interface StepRead {
  schema: string;
  rows: Map<number, Row>;
}
function plainOf(s: string): string {
  let out = '';
  for (let i = 0; i < s.length; ) {
    if (s[i] === "'") (out += "'"), (i += 2);
    else if (s[i] !== '\\') out += s[i++];
    else if (s[i + 1] === '\\') (out += '\\'), (i += 2);
    else if (s.startsWith('\\X\\', i)) (out += String.fromCharCode(parseInt(s.slice(i + 3, i + 5), 16))), (i += 5);
    else if (s.startsWith('\\X2\\', i) || s.startsWith('\\X4\\', i)) {
      const end = s.indexOf('\\X0\\', i);
      const wide = s[i + 2] === '2' ? 4 : 8;
      if (end < 0) throw new Error('끝나지 않은 글자 부호');
      for (let j = i + 4; j < end; j += wide) out += String.fromCodePoint(parseInt(s.slice(j, j + wide), 16));
      i = end + 4;
    } else throw new Error('모르는 글자 부호');
  }
  return out;
}
/** 지은 글을 다시 읽는다. 꼴이 어긋나면 던진다. 일의 양: 글의 길이 */
export function readStep(src: string): StepRead {
  let i = 0;
  const skip = (): void => {
    while (i < src.length && src.charCodeAt(i) <= 32) i++;
  };
  const eat = (s: string): void => {
    skip();
    if (!src.startsWith(s, i)) throw new Error(`「${s}」가 없다: ${src.slice(i, i + 40)}`);
    i += s.length;
  };
  const name = (): string => {
    skip();
    const from = i;
    while (i < src.length && /[A-Z0-9_]/.test(src[i]!)) i++;
    if (i === from) throw new Error(`이름이 없다: ${src.slice(i, i + 40)}`);
    return src.slice(from, i);
  };
  const list = (): Value[] => {
    eat('(');
    const out: Value[] = [];
    skip();
    if (src[i] === ')') return i++, out;
    for (;;) {
      out.push(value());
      skip();
      const c = src[i++];
      if (c === ')') return out;
      if (c !== ',') throw new Error(`쉼표가 없다: ${src.slice(i - 1, i + 40)}`);
    }
  };
  const value = (): Value => {
    skip();
    const c = src[i]!;
    if (c === '$') return i++, { k: 'none' };
    if (c === '*') return i++, { k: 'derived' };
    if (c === '(') return { k: 'list', v: list() };
    if (c === "'") {
      const from = ++i;
      for (; i < src.length; i++) if (src[i] === "'") if (src[i + 1] === "'") i++; else break;
      if (i >= src.length) throw new Error('끝나지 않은 글');
      return { k: 'text', v: plainOf(src.slice(from, i++)) };
    }
    const from = i;
    if (c === '.') {
      i = src.indexOf('.', i + 1) + 1;
      if (!i) throw new Error('끝나지 않은 낱말');
      return { k: 'word', v: src.slice(from + 1, i - 1) };
    }
    if (c === '#' || c === '-' || c === '+' || (c >= '0' && c <= '9')) {
      i++;
      while (i < src.length && /[0-9.E+-]/.test(src[i]!)) i++;
      const t = src.slice(from, i);
      if (c === '#' ? !/^#\d+$/.test(t) : !/^[+-]?\d+(?:\.\d*(?:E[+-]?\d+)?)?$/.test(t)) throw new Error(`읽지 못한 수: ${t}`);
      return c === '#' ? { k: 'ref', v: Number(t.slice(1)) } : { k: 'num', v: Number(t) };
    }
    return { k: 'typed', name: name(), v: list() };
  };
  eat('ISO-10303-21;');
  eat('HEADER;');
  let schema = '';
  for (skip(); !src.startsWith('ENDSEC;', i); skip()) {
    const n = name();
    const v = list();
    eat(';');
    if (n === 'FILE_SCHEMA') schema = ((x) => (x?.k === 'list' && x.v[0]?.k === 'text' ? x.v[0].v : ''))(v[0]);
  }
  eat('ENDSEC;');
  eat('DATA;');
  const rows = new Map<number, Row>();
  for (skip(); src[i] === '#'; skip()) {
    const id = value();
    eat('=');
    const n = name();
    const args = list();
    eat(';');
    if (id.k !== 'ref' || rows.has(id.v)) throw new Error('번호가 겹친다');
    rows.set(id.v, { name: n, args });
  }
  eat('ENDSEC;');
  eat('END-ISO-10303-21;');
  return { schema, rows };
}
