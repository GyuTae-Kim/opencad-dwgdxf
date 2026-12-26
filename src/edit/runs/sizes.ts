/**
 * 배관 · 덕트 · 전선의 곁에 적은 굵기의 글을 읽는다(RUNQTY — 804차). 정한 것이다.
 *  - 관: 25A · DN100 · Ø100 · 1-1/2" · 전선관 16C, 덕트: 600x300 · W600xH300, 전선: HIV 2.5SQ x 3 · 4C 2.5SQ
 *  - 앞에 붙은 짧은 이름(급수 25A · CWS-25A)은 계통의 이름으로 함께 읽는다
 *  - 가닥 수는 곱하기로 적은 것만이다: 「2.5SQ x 3」은 전선 셋, 「4C 2.5SQ」는 심이 넷인 케이블 하나
 */
export interface Size {
  /** 견주고 적는 글. 빈칸과 부호를 한 꼴로 맞춘 것 */
  key: string;
  /** 앞에 붙은 계통의 이름. 없으면 빈 글 */
  name: string;
  /** 관의 바깥에 가까운 지름이나 덕트의 두 변(mm): 두 줄로 그린 것의 사이와 견준다 */
  wide: number[];
  /** 나란히 가는 가닥의 수. 관과 덕트는 1 */
  wires: number;
}

const PIPE = /(?:DN|[ØD])\s?(\d{1,4}(?:\.\d+)?)(?![\d.]|\s?X\s?\d)|(\d{1,4}(?:\.\d+)?)\s?(?:Ø|A(?![A-Z\d]))/;
const INCH = /(?:(\d+)[- ](?=\d+\/))?(\d+)(?:\/(\d+))?\s?"/;
const DUCT = /W?\s?(\d{2,4})\s?X\s?H?\s?(\d{2,4})(?![\d.]|\s?X)/;
const WIRE = /(\d+(?:\.\d+)?)\s?SQ/;
const TUBE = /(?:^|[^\d.])(\d{2,3})\s?C(?![A-Z\d])/;

export function readSize(text: string): Size | null {
  const t = text.normalize('NFKC').toUpperCase().replace(/%%C|[φΦ⌀∅]/g, 'Ø').replace(/[×*✕]/g, 'X').replace(/㎟|MM2|MM²/g, 'SQ').replace(/[″”]|''/g, '"').replace(/\s+/g, ' ').trim();
  if (!t || t.length > 60) return null;
  const wire = WIRE.exec(t);
  if (wire) {
    // 「X 3」 「3X2.5SQ」 「2.5SQ-3」. 심의 수(3C)는 가닥이 아니다
    const after = /^\s?X\s?(\d{1,3})(?!\s?C|\d|\.)/.exec(t.slice(wire.index + wire[0].length));
    const before = /(?:^|[^\d.C])(\d{1,3})\s?X\s?$/.exec(t.slice(0, wire.index));
    return { key: t.replace(/(SQ|\d|C)\s?X\s?(?=\d)/g, '$1X').replace(/\s?([/()-])\s?/g, '$1'), name: '', wide: [], wires: Number(after?.[1] ?? before?.[1] ?? 1) || 1 };
  }
  const at = (m: RegExpExecArray, key: string, wide: number[]): Size | null => {
    const head = t.slice(0, m.index).replace(/[\s:_(-]+$/, '').trim();
    // 앞의 글이 길거나 수로 끝나면 굵기가 아니라 다른 말이다(MCCB 3P 100A)
    return head.length > 12 || /\d$/.test(head) || /MCCB|ELCB|ELB|BREAKER|차단기|FUSE|ACB|VCB|TR\b/.test(t) ? null : { key, name: head, wide, wires: 1 };
  };
  const duct = DUCT.exec(t);
  if (duct) return at(duct, `${duct[1]}X${duct[2]}`, [Number(duct[1]), Number(duct[2])]);
  const pipe = PIPE.exec(t);
  if (pipe) return at(pipe, pipe[2] && !/Ø/.test(pipe[0]) ? `${pipe[2]}A` : `Ø${pipe[1] ?? pipe[2]}`, [Number(pipe[1] ?? pipe[2])]);
  const inch = INCH.exec(t);
  if (inch) return at(inch, `${inch[1] ? `${inch[1]}-` : ''}${inch[2]}${inch[3] ? `/${inch[3]}` : ''}"`, [(Number(inch[1] ?? 0) + Number(inch[2]) / Number(inch[3] ?? 1)) * 25.4]);
  const tube = TUBE.exec(t);
  if (tube) return at(/\d{2,3}\s?C/.exec(t)!, `${tube[1]}C`, []);
  return null;
}
/** 두 줄의 사이(mm)가 그 굵기로 볼 만한지. 관은 이름보다 바깥지름이 크다: 15A는 21.7, 100A는 114.3 */
export const fitsWide = (s: Size, d: number): boolean => s.wide.some((w) => d >= 0.9 * w && d <= (s.wide.length > 1 ? 1.1 : 1.5) * w);
