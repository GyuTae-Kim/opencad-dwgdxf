/** 파일 이름에서 판 표시를 떼고 견주기(779차의 roomkeep.ts에서 옮김 — 791차). 방 면적표의 앞 목록 찾기와 여러 도면의 짝 짓기(edit/compare/pairs.ts)가 함께 쓴다 */
const plain = (s: string): string => s.normalize('NFKC').trim().toLowerCase();
export const sameFile = (a: string, b: string): boolean => plain(a) === plain(b);

const digits = (t: string | undefined, low: number, high: number): boolean => !!t && /^\d{1,4}$/.test(t) && +t >= low && +t <= high;
/** 파일 이름에서 확장자, 판 번호(v2 · r3 · rev 4 · ver1.2), 날짜(20261224 · 261224 · 2026-12-24), 사본 표시((2) · 복사본 · 최종 · 수정)를 뺀 것. 남는 것이 없으면 빈 글 */
export function stem(name: string): string {
  const words =
    plain(name)
      .replace(/\.(dwg|dxf|dxb|dwt)$/, '')
      .replace(/\s*\(\d+\)$/, '')
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const mark = /^(v|r|rev|ver)(\d+)?$/.exec(w);
    if (mark && (mark[2] || /^(\d+|[a-z])$/.test(words[i + 1] ?? ''))) {
      if (!mark[2]) i++;
      // ver1.2의 뒷자리
      while (/^\d{1,2}$/.test(words[i + 1] ?? '')) i++;
    } else if (/^(최종|수정|복사본|사본|final|copy)\d*$/.test(w)) continue;
    else if (/^(\d\d)?\d{6}$/.test(w) && digits(w.slice(-4, -2), 1, 12) && digits(w.slice(-2), 1, 31)) continue;
    else if (/^(\d\d)?\d\d$/.test(w) && digits(words[i + 1], 1, 12) && digits(words[i + 2], 1, 31)) i += 2;
    else out.push(w);
  }
  return out.join(' ');
}
/** 이름이 같거나, 판 번호 · 날짜 · 사본 표시만 다르다 */
export const kinFile = (a: string, b: string): boolean => sameFile(a, b) || (!!stem(a) && stem(a) === stem(b));
