/**
 * 지붕의 물매 읽기(ROOFQTY — 827차). 화면을 모른다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 물매 = 수직 ÷ 수평. 「4/10」 · 「4:12」 · 「4 IN 12」 · 「4寸」 · 「40 %」 · 「22°」 · 「21°48'」를 읽는다. 단위가 없는 수(4 · 0.4 · 40)는 어느 것인지 몰라 읽지 않는다
 *  - 「10:4」처럼 앞이 10이나 12이고 뒤가 더 작으면 수평을 먼저 적은 것인지 몰라 읽지 않는다
 *  - 「1/100」처럼 앞이 1이고 뒤가 15부터면 도면의 축척일 수 있다: 물매 · 구배 · SLOPE라고 적었을 때만 읽는다
 */
const WORD = /^(?:지붕\s*)?(?:물매|구배|경사도?|기울기|SLOPE|PITCH|FALL|GRADE|勾配|屋根勾配|坡度|NEIGUNG|GEF(?:Ä|AE)LLE|DACHNEIGUNG|i)\s*[:=]?\s*/i;
const TAIL = /(?:물매|구배|경사|SLOPE|PITCH|勾配|坡度)$/i;
const FRACTION = /^(\d{1,3}(?:\.\d{1,3})?)\s?(?:\/|:|IN|대)\s?(\d{1,3}(?:\.\d{1,3})?)$/i;
const PERCENT = /^(\d{1,3}(?:\.\d{1,3})?)\s?(?:%|PERCENT|퍼센트)$/i;
const DEGREES = /^(\d{1,3}(?:\.\d{1,3})?)\s?(?:°|˚|도|DEG)(?:\s?(\d{1,2})\s?['′분])?$/i;
const SUN = /^(\d{1,3}(?:\.\d{1,3})?)\s?(?:寸|치)$/;
/** 이보다 긴 글은 물매나 뚫린 데의 이름이 아니라 설명이다 */
const LONG = 60;
/** 이보다 가파른 것은 지붕의 물매로 보지 않는다(85°쯤) */
const STEEP = 12;

/** 글 하나의 물매(수직 ÷ 수평). 아니면 null */
export function pitchOf(text: string): number | null {
  if (text.length > LONG) return null;
  const plain = text.normalize('NFKC').replace(/\s+/g, ' ').trim();
  const named = WORD.test(plain) || TAIL.test(plain);
  const t = plain.replace(WORD, '').replace(TAIL, '').replace(/^S\s*=\s*/i, '').trim();
  const korean = /^(\d{1,3})\s?분의\s?(\d{1,3}(?:\.\d{1,3})?)$/.exec(t);
  const v = ((): number | null => {
    if (korean) return Number(korean[2]) / Number(korean[1]);
    const f = FRACTION.exec(t);
    if (f) {
      const [a, b] = [Number(f[1]), Number(f[2])];
      if (!b || ((a === 10 || a === 12) && b < a && b !== 10) || (a === 1 && b >= 15 && !named)) return null;
      return a / b;
    }
    const p = PERCENT.exec(t);
    if (p) return Number(p[1]) / 100;
    const s = SUN.exec(t);
    if (s) return Number(s[1]) / 10;
    const d = DEGREES.exec(t);
    if (!d || Number(d[2] ?? 0) >= 60) return null;
    const a = Number(d[1]) + Number(d[2] ?? 0) / 60;
    return a < 86 ? Math.tan((a * Math.PI) / 180) : null;
  })();
  return v !== null && v >= 0 && v <= STEEP ? v : null;
}
/** 글 객체 하나에서: 줄마다 보고, 물매로 읽히는 줄이 꼭 하나일 때만. said = 적힌 그대로 */
export function pitchIn(lines: readonly string[]): { v: number; said: string } | null {
  const all = [...lines, ...(lines.length > 1 ? [lines.join(' ')] : [])].flatMap((l) => ((v) => (v === null ? [] : [{ v, said: l.trim() }]))(pitchOf(l)));
  return all.length && all.every((x) => Math.abs(x.v - all[0]!.v) < 1e-9) ? all[0]! : null;
}
/** 둘레의 안을 뚫린 데로 보는 글 */
export const isHoleWord = (t: string): boolean => t.length <= LONG && /^(?:천\s?창|스카이\s?라이트|굴뚝|연통|환기구|벤트|지붕\s?창|개구부|오픈|중정|SKY\s?LIGHTS?|SKL|CHIMNEYS?|VENTS?|ROOF\s?HATCH|OPEN(?:ING)?S?|VOID|トップライト|天窓|煙突|吹\s?抜け?|天窗|烟囱|洞口|DACHFENSTER|LICHTKUPPEL|SCHORNSTEIN|KAMIN)(?:\s?[-#]?\s?\d{1,3})?$/i.test(t.normalize('NFKC').trim());
