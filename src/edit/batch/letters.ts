/**
 * 도면의 SHX 글꼴이 그 글자를 그릴 수 있는지(두 말 도면 — 800차). 글꼴 파일이 이 브라우저에 있으면 그 안을 보고, 없으면 이름으로 안다: 큰 글꼴은 저마다의 문자 집합까지 그린다.
 *  - 큰 글꼴 열 개의 말은 AutoCAD 도움말 「About Using Asian Big Font SHX Files」(794차에 읽음)의 표를 따른다. 집합을 KS X 1001 · JIS X 0208 · GB 2312 · Big5로 본 것은 짐작이다
 *  - 이름을 모르는 큰 글꼴은 알 수 없으므로 그린다고 본다. 트루타입 글꼴은 Windows가 없는 글자를 다른 글꼴로 채우므로 묻지 않는다. 모두 정한 것이다
 */
import type { TextStyle } from '../../core/model';
import { decoderFor } from '../../core/codepage';
import { type TextEngine, isShxFont } from '../../text/layout';
import { ShxLibrary } from '../../text/shx';

const SETS: Readonly<Record<string, readonly [string, number, number, number, number]>> = {
  ko: ['euc-kr', 0xa1, 0xfe, 0xa1, 0xfe],
  ja: ['shift_jis', 0x81, 0xef, 0x40, 0xfc],
  zh: ['gbk', 0xa1, 0xf7, 0xa1, 0xfe],
  tw: ['big5', 0xa1, 0xf9, 0x40, 0xfe],
};
const BIG: Readonly<Record<string, string>> = { whgtxt: 'ko', whgdtxt: 'ko', whtgtxt: 'ko', whtmtxt: 'ko', bigfont: 'ja', extfont: 'ja', extfont2: 'ja', '@extfont2': 'ja', gbcbig: 'zh', chineset: 'tw' };
const made = new Map<string, Set<string>>();
function setOf(name: string): Set<string> {
  let out = made.get(name);
  if (out) return out;
  made.set(name, (out = new Set()));
  const [encoding, a0, a1, b0, b1] = SETS[name]!;
  const decoder = decoderFor(encoding);
  const bytes: number[] = [];
  for (let a = a0; a <= a1; a++) for (let b = b0; b <= b1; b++) bytes.push(a, b, 0x20);
  // 빈칸으로 나눠 한꺼번에 푼다: 없는 자리는 바꿈 문자가 된다
  for (const c of decoder.decode(new Uint8Array(bytes))) if (c > '\u00a0' && c !== '\ufffd') out.add(c);
  return out;
}

/** 그리지 못하는 글자들. inline = 글 안에서 부른 글꼴(\F앞,큰글꼴 또는 \f이름) */
export function lackingLetters(text: string, style: TextStyle | undefined, engine: TextEngine, inline?: { code: 'f' | 'F'; spec: string }): string {
  const named = inline?.code === 'F' ? inline.spec.split('|')[0]!.split(',') : null;
  const font = inline?.code === 'f' ? inline.spec : (named?.[0] ?? (style?.fontFamily || style?.font || 'txt'));
  if (inline?.code === 'f' || !isShxFont(font)) return '';
  const big = ShxLibrary.key(named?.[1] ?? style?.bigFont ?? '');
  const shx = engine.shx;
  const own = shx?.size ? shx.face(font, big) : null;
  // 두 글꼴 가운데 없는 파일이 있으면 그 몫은 이름으로 본다
  const known = own && shx!.has(font) && (!big || shx!.has(big));
  const kind = BIG[big];
  const out = new Set<string>();
  for (const c of text) {
    const code = c.codePointAt(0)!;
    if (code <= 0x7e || /\s/.test(c) || '°±∅Ø⌀'.includes(c) || own?.has(code)) continue;
    if (known || !big || (kind && !setOf(kind).has(c))) out.add(c);
  }
  return [...out].join('');
}
