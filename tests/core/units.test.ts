import { describe, expect, it } from 'vitest';
import { formatAngle, formatLength, parseAngle, parseLength } from '../../src/core/units';
import { scalesIn } from '../../src/edit/batch/titletags';

describe('길이·각도 입력', () => {
  it('소수·분수·피트-인치를 읽는다', () => {
    expect(parseLength('12.5')).toBe(12.5);
    expect(parseLength('-3')).toBe(-3);
    expect(parseLength('1.25E+01')).toBe(12.5);
    expect(parseLength('12 1/2')).toBe(12.5);
    expect(parseLength('1/4')).toBe(0.25);
    expect(parseLength(`1'-2.5"`)).toBe(14.5);
    expect(parseLength(`1'2-1/2"`)).toBe(14.5);
    expect(parseLength(`3'`)).toBe(36);
    expect(parseLength(`4"`)).toBe(4);
    expect(parseLength(`-1'-0"`)).toBe(-12);
    expect(parseLength('abc')).toBeNull();
    expect(parseLength('')).toBeNull();
  });

  it('띄우거나 -로 이은 것만 정수와 분수를 함께 읽는다: 15/16은 1 5/16이 아니다. 앱이 적은 분수와 건축 꼴은 다시 읽어 같은 값이다(805차)', () => {
    const wrong: string[] = [];
    const is = (text: string, want: number | null): void => ((got) => void (got !== want && !(got !== null && want !== null && Math.abs(got - want) < 1e-9) && wrong.push(`${text} → ${got}(답 ${want})`)))(parseLength(text));
    for (const d of [2, 4, 8, 16, 32, 64])
      for (let k = 1; k < d; k += 2) {
        is(`${k}/${d}`, k / d);
        is(`-${k}/${d}"`, -k / d);
        for (let w = 0; w <= 24; w++) {
          for (const s of [' ', '-']) {
            is(`${w}${s}${k}/${d}"`, w + k / d);
            is(`${w}'11${s}${k}/${d}"`, 12 * w + 11 + k / d);
          }
          is(`${w}'-${k}/${d}"`, 12 * w + k / d);
          is(`5'${w * d + k}/${d}"`, 60 + w + k / d);
        }
        for (const lunits of [4, 5]) for (const v of [k / d, 7 + k / d, -30 - k / d]) is(formatLength(v, { lunits, luprec: 6 }), v);
      }
    for (const [t, v] of [['11/2"', 5.5], ['23/4', 5.75], [`5'11/2"`, 65.5], [`1'3-1/2"`, 15.5], ['1.5 1/2', 2], ['1/0', null], ['1 2', null], ['1/2/3', null], ['1 1/2 3/4', null]] as const) is(t, v);
    expect(wrong).toEqual([]);
    expect([`1-1/2"=1'-0"`, `1 1/2" = 1'-0"`, `1/4"=1'-0"`].map((t) => scalesIn(t))).toEqual([[8], [8], [48]]);
  });

  it('잘못 붙여 넣은 4만 자의 숫자도 바로 끝난다(805차 — 전에는 6초)', () => {
    const long = '1'.repeat(40_000);
    expect([`${long}!`, `1'${long}!`, `${long}/${long}!`].flatMap((t) => [parseLength(t), parseAngle(t)])).toEqual(Array(6).fill(null));
  }, 1500);

  it('표시한 길이를 다시 읽으면 같은 값이다', () => {
    for (const lunits of [1, 2, 3, 4, 5]) {
      const v = 30.5;
      expect(parseLength(formatLength(v, { lunits, luprec: 4 }))).toBeCloseTo(v, 3);
    }
  });

  it('각도를 읽는다', () => {
    expect(parseAngle('90')).toBeCloseTo(Math.PI / 2);
    expect(parseAngle('45d30\'')).toBeCloseTo((45.5 * Math.PI) / 180);
    expect(parseAngle('100g')).toBeCloseTo(Math.PI / 2);
    expect(parseAngle('1.5r')).toBe(1.5);
    expect(parseAngle('1.5', 3)).toBe(1.5);
    expect(parseAngle('30°')).toBeCloseTo(Math.PI / 6);
    expect(parseAngle('x')).toBeNull();
    for (const aunits of [0, 1, 2, 3]) {
      const a = 0.6;
      expect(parseAngle(formatAngle(a, { aunits, auprec: 6 }), aunits)).toBeCloseTo(a, 3);
    }
  });
});
