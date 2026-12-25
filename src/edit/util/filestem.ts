/** 파일 이름에서 판 표시를 떼고 견주기(779차의 roomkeep.ts에서 옮김 — 791차). 방 면적표의 앞 목록 찾기와 여러 도면의 짝 짓기(edit/compare/pairs.ts)가 함께 쓴다 */
const plain = (s: string): string => s.normalize('NFKC').trim().toLowerCase();
export const sameFile = (a: string, b: string): boolean => plain(a) === plain(b);

const digits = (t: string | undefined, low: number, high: number): boolean => !!t && /^\d{1,4}$/.test(t) && +t >= low && +t <= high;
/** 뗀 것이 두 자리 해의 날짜(26-12-24 · 261224)이면 번호일 수도 있다: 그 자리를 비운 나머지(frame)와 그 숫자(value) */
interface Doubt {
  frame: string;
  value: string;
}

function parts(name: string): { stem: string; full: string; doubt: Doubt | null } {
  const words =
    plain(name)
      .replace(/\.(dwg|dxf|dxb|dwt)$/, '')
      .replace(/\s*\(\d+\)$/, '')
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const out: string[] = [];
  /** 두 자리 해의 날짜를 떼지 않은 것 */
  const full: string[] = [];
  const [frame, value]: [string[], string[]] = [[], []];
  const keep = (w: string): void => {
    for (const l of [out, full, frame]) l.push(w);
  };
  const date = (from: number, n: number): void => {
    if (words[from]!.length === (n > 1 ? 4 : 8)) return;
    const own = words.slice(from, from + n);
    full.push(...own);
    value.push(...own);
    frame.push('#');
  };
  for (let i = 0; i < words.length; i++) {
    const w = words[i]!;
    const mark = /^(v|r|rev|ver)(\d+)?$/.exec(w);
    if (mark && (mark[2] || /^(\d+|[a-z])$/.test(words[i + 1] ?? ''))) {
      if (!mark[2]) i++;
      // ver1.2의 뒷자리
      while (/^\d{1,2}$/.test(words[i + 1] ?? '')) i++;
    } else if (/^(최종|수정|복사본|사본|final|copy)\d*$/.test(w)) continue;
    else if (/^(\d\d)?\d{6}$/.test(w) && digits(w.slice(-4, -2), 1, 12) && digits(w.slice(-2), 1, 31)) date(i, 1);
    else if (/^(\d\d)?\d\d$/.test(w) && digits(words[i + 1], 1, 12) && digits(words[i + 2], 1, 31)) {
      date(i, 3);
      i += 2;
    } else keep(w);
  }
  return { stem: out.join(' '), full: full.join(' '), doubt: value.length ? { frame: frame.join(' '), value: value.join(' ') } : null };
}
/** 파일 이름에서 확장자, 판 번호(v2 · r3 · rev 4 · ver1.2), 날짜(20261224 · 261224 · 2026-12-24), 사본 표시((2) · 복사본 · 최종 · 수정)를 뺀 것. 남는 것이 없으면 빈 글 */
export const stem = (name: string): string => parts(name).stem;
/**
 * 함께 온 이름들을 보고 떼는 것(792차 — 정한 것). 도면 번호가 날짜처럼 생겼을 수 있다(A-10-01-02 · A-10-01-03): 한 묶음에서 그 자리만 다른 이름이 둘 넘게 있으면
 * 날짜가 아니라 번호로 보아 떼지 않는다. 해를 네 자리로 적은 것(2026-12-24)은 늘 날짜다. 두 자리 해로 적은 여러 날의 판이 한 묶음에 섞여 오면 짝을 손으로 골라야 한다
 */
export function stemsOf(groups: readonly (readonly string[])[]): (name: string) => string {
  const numbers = new Set<string>();
  for (const g of groups) {
    const seen = new Map<string, string>();
    for (const n of g) {
      const { doubt } = parts(n);
      if (!doubt) continue;
      const had = seen.get(doubt.frame);
      if (had === undefined) seen.set(doubt.frame, doubt.value);
      else if (had !== doubt.value) numbers.add(doubt.frame);
    }
  }
  return (name) => {
    const p = parts(name);
    return p.doubt && numbers.has(p.doubt.frame) ? p.full : p.stem;
  };
}
/** 이름이 같거나, 판 번호 · 날짜 · 사본 표시만 다르다 */
export const kinFile = (a: string, b: string): boolean => sameFile(a, b) || (!!stem(a) && stem(a) === stem(b));
