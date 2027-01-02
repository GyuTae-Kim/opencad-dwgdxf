/**
 * 객체마다 늘 같은 이름표(GlobalId): 도면의 지문과 객체의 핸들로 지은 글을 128비트로 줄여, 64가지 글자 22개로 적는다(IFCEXPORT — 834차).
 * 근거(읽은 쪽): IFC4 IfcGloballyUniqueId — 22글자, 0-9 A-Z a-z _ $의 차례. 첫 글자가 위의 두 비트, 나머지 스물하나가 여섯 비트씩이라 첫 글자는 0 ~ 3이다
 */
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
/** 글을 32비트 넷으로. 지키려는 비밀이 아니라 겹치지 않게 하려는 것이다 */
function lanes(s: string): number[] {
  const h = [0x811c9dc5, 0x9e3779b9, 0xc2b2ae35, 0x27d4eb2f];
  const by = [0x01000193, 0x85ebca6b, 0xcc9e2d51, 0x1b873593];
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    for (let k = 0; k < 4; k++) h[k] = Math.imul(h[k]! ^ (c + k * 0x3f1), by[k]!) ^ (h[(k + 3) & 3]! >>> 15);
  }
  // 끝의 글자 하나만 달라도 온 비트가 바뀌게 두 번 섞는다
  for (let r = 0; r < 2; r++)
    for (let k = 0; k < 4; k++) {
      let x = h[k]! ^ Math.imul(h[(k + 1) & 3]! ^ s.length, 0x5bd1e995);
      x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
      x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
      h[k] = x ^ (x >>> 16);
    }
  return h.map((x) => x >>> 0);
}
export function guidOf(s: string): string {
  let n = lanes(s).reduce((m, x) => (m << 32n) | BigInt(x), 0n);
  let out = '';
  for (let i = 0; i < 22; i++) {
    out = DIGITS[Number(n & 63n)]! + out;
    n >>= 6n;
  }
  return out;
}
export const isGuid = (s: string): boolean => /^[0-3][0-9A-Za-z_$]{21}$/.test(s);
