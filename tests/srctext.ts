/**
 * 소스를 글로 훑는 감사가 함께 쓰는 도우미(808차). 정규식 하나로 주석을 지우면 글 안의 「image/*」 같은 두 글자를
 * 주석의 시작으로 보아, 다음 주석이 끝나는 데까지의 코드가 감사에서 통째로 빠진다. 글 · 틀 글 · 정규식을 알고 지운다.
 */

/** 정규식 리터럴이 올 수 있는 앞 글자와 낱말(그 밖의 「/」는 나눗셈) */
const REGEX_AFTER = '(,=:[!&|?{};+-*%<>~^';
const REGEX_WORDS = new Set(['return', 'typeof', 'case', 'in', 'of', 'void', 'delete', 'throw', 'yield', 'await', 'else', 'do']);

/**
 * TypeScript 글에서 주석을 지운다. 글과 정규식의 속은 그대로 두고, 틀 글 안에서는 그 틀 글 안에서 닫히는 CSS 주석만
 * 지운다(창의 CSS를 틀 글로 적는다). `lines`면 지운 자리의 줄바꿈을 남긴다.
 */
export function withoutComments(text: string, lines = false): string {
  const out: string[] = [];
  let i = 0;
  const drop = (end: number): void => {
    if (lines) out.push(text.slice(i, end).replace(/[^\n]/g, ''));
    i = end;
  };
  const quoted = (q: string): void => {
    const from = i;
    for (i++; i < text.length && text[i] !== q && text[i] !== '\n'; i++) if (text[i] === '\\') i++;
    i++;
    out.push(text.slice(from, i));
  };
  const template = (): void => {
    out.push('`');
    i++;
    let from = i;
    const flush = (): void => {
      out.push(text.slice(from, i).replace(/\/\*[\s\S]*?\*\//g, (m) => (lines ? m.replace(/[^\n]/g, '') : '')));
    };
    while (i < text.length && text[i] !== '`') {
      if (text[i] === '\\') i += 2;
      else if (text[i] === '$' && text[i + 1] === '{') {
        flush();
        out.push('${');
        i += 2;
        code(true);
        from = i;
      } else i++;
    }
    flush();
    out.push('`');
    i++;
  };
  /** 코드를 읽는다. `inside`면 틀 글의 「${」 안이라 짝이 맞는 「}」까지 */
  const code = (inside: boolean): void => {
    let [depth, last, word] = [0, '', ''];
    while (i < text.length) {
      const c = text[i]!;
      if (c === '/' && text[i + 1] === '/') {
        const e = text.indexOf('\n', i);
        drop(e < 0 ? text.length : e);
        continue;
      }
      if (c === '/' && text[i + 1] === '*') {
        const e = text.indexOf('*/', i + 2);
        drop(e < 0 ? text.length : e + 2);
        continue;
      }
      if (c === "'" || c === '"' || c === '`') {
        if (c === '`') template();
        else quoted(c);
        [last, word] = [c, ''];
        continue;
      }
      if (c === '/' && (last === '' || REGEX_AFTER.includes(last) || REGEX_WORDS.has(word))) {
        const from = i;
        for (let cls = false; ++i < text.length && text[i] !== '\n' && (cls || text[i] !== '/'); ) {
          if (text[i] === '\\') i++;
          else if (text[i] === '[') cls = true;
          else if (text[i] === ']') cls = false;
        }
        i++;
        out.push(text.slice(from, i));
        [last, word] = [')', ''];
        continue;
      }
      if (inside && c === '{') depth++;
      else if (inside && c === '}' && depth-- === 0) {
        out.push('}');
        i++;
        return;
      }
      if (/\s/.test(c)) {
        out.push(c);
        i++;
        continue;
      }
      word = /[\w$]/.test(c) ? (/[\w$]/.test(text[i - 1] ?? '') ? word + c : c) : '';
      last = c;
      out.push(c);
      i++;
    }
  };
  code(false);
  return out.join('');
}
