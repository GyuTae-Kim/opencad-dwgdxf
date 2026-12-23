/**
 * 외부 참조 경로가 같은 파일을 가리키는지(도면 비교).
 *
 * 앞의 `.\`와 구분자(\ · /), 대소문자는 보지 않는다. 한쪽만 절대 경로면(경로 형식을 바꿔 저장한 것) 상대 경로의 `..\`를 뗀 뒷부분이
 * 절대 경로의 끝과 같은지 본다. 둘 다 절대이거나 둘 다 상대면 경로가 같아야 한다.
 */
const parts = (p: string): string[] =>
  p
    .trim()
    .toUpperCase()
    .split(/[\\/]+/)
    .filter((s) => s && s !== '.');

const absolute = (p: string): boolean => /^\s*([a-z]:|[\\/])/i.test(p);

export function sameXrefPath(a: string, b: string): boolean {
  let x = parts(a);
  let y = parts(b);
  if (absolute(a) !== absolute(b)) {
    // x = 절대, y = 상대
    if (!absolute(a)) [x, y] = [y, x];
    y = y.filter((s) => s !== '..');
    if (!y.length || y.length > x.length) return false;
    x = x.slice(x.length - y.length);
  }
  return x.length === y.length && x.every((s, i) => s === y[i]);
}
