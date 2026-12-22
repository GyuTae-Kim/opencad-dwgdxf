/**
 * MTEXT 쌓기 코드(`\S위/아래;` · `#` · `^`)의 글 읽기 한 곳(751차).
 * 쌓는 글 안의 `\/` · `\#` · `\^` · `\;` · `\\`는 그 글자이고 위아래를 나누지 않는다 — 여러 줄 문자 편집기(encodeStack)와 치수 문자(edit/dim/format.ts)가
 * 그렇게 쓴다. 전에는 읽는 쪽이 저마다 첫 `/`에서 나누어 위 글 「1/2」가 「1\」로, 한계 치수 「8'-4 3/4"」가 깨져 보였다.
 */

export type StackMark = '/' | '#' | '^';

export interface StackArg {
  /** 위 글(원문 — `\` 이스케이프 그대로) */
  top: string;
  bot: string;
  /** 나누는 글자가 없으면 null(모두 위 글) */
  sep: StackMark | null;
  /** `;` 다음 자리(없으면 글 끝) */
  next: number;
}

/** s의 i(`\S` 바로 다음)부터 쌓기 인수를 읽는다 */
export function readStack(s: string, i: number): StackArg {
  let at = -1;
  let end = -1;
  for (let j = i; j < s.length; j++) {
    const c = s[j]!;
    if (c === '\\') j++;
    else if (c === ';') {
      end = j;
      break;
    } else if (at < 0 && (c === '/' || c === '#' || c === '^')) at = j;
  }
  // 닫는 `;`가 `\;`뿐이면 그것으로 닫는다(전과 같이)
  if (end < 0) end = s.indexOf(';', i);
  const next = end < 0 ? s.length : end + 1;
  if (end < 0) end = s.length;
  if (at < 0 || at >= end) return { top: s.slice(i, end), bot: '', sep: null, next };
  return { top: s.slice(i, at), bot: s.slice(at + 1, end), sep: s[at] as StackMark, next };
}

/** 쌓기 원문의 `\` 이스케이프를 푼다. 유니코드 글자 `\U+XXXX`·`\M+NXXXX`는 남긴다(전에는 여기서 `\`가 떨어져 각도 한계 치수의 °가 「U+00B0」로 보였다) */
export const unescapeStack = (raw: string): string => raw.replace(/\\(?![UM]\+)(.)/g, '$1');

/** 글 안의 `\S…;`를 한 줄 글로 바꾼다(`\` 이스케이프를 푼 위·아래를 받는다) */
export function replaceStacks(s: string, fn: (top: string, bot: string, sep: StackMark | null) => string): string {
  let out = '';
  let from = 0;
  for (let i = s.indexOf('\\'); i >= 0 && i + 1 < s.length; i = s.indexOf('\\', i)) {
    if (s[i + 1] !== 'S') {
      i += 2;
      continue;
    }
    const a = readStack(s, i + 2);
    out += s.slice(from, i) + fn(unescapeStack(a.top), unescapeStack(a.bot), a.sep);
    i = from = a.next;
  }
  return from ? out + s.slice(from) : s;
}
