/**
 * 509차: 그립 메뉴 동적 치수(선 끝 그립을 끌 때 보이는 길이·각도)의 각도 글이 표시 자리에서 한 바퀴로 반올림되면 「360」이던 것 —
 * 507차가 방향 각을 접은(foldFullTurn) 자리 밖에 남은 한 곳. 기준선(+X)에서 잰 선의 방향이라 0°와 360°가 같은 방향이다.
 * AUPREC 0 도면에서 359.7° 선이 「360」, 고친 뒤 0 방향과 같은 글. 359.4°·AUPREC 2의 359.7°처럼 한 바퀴가 되지 않는 값은 그대로.
 */
import { describe, expect, it } from 'vitest';
import { gripDimGeom, textSegs } from '../../src/app/gripmenu';
import { type UnitSettings, formatAngle } from '../../src/core/units';

const rad = (d: number) => (d * Math.PI) / 180;
const U0: UnitSettings = { lunits: 2, luprec: 4, aunits: 0, auprec: 0, insunits: 0, angbase: 0, angdir: 0, measurement: 1 };
/** 단위 꼴마다 그 표시 자리에서 한 바퀴(360°)로 반올림되는 방향 각(도) — 507차 시험과 같은 값 */
const CASES: { name: string; u: UnitSettings; near: number }[] = [
  { name: '십진 도 AUPREC 0', u: U0, near: 359.7 },
  { name: '십진 도 AUPREC 4', u: { ...U0, auprec: 4 }, near: 359.99996 },
  { name: '도분초 AUPREC 0', u: { ...U0, aunits: 1 }, near: 359.7 },
  { name: '그라드 AUPREC 1', u: { ...U0, aunits: 2, auprec: 1 }, near: 359.97 },
  { name: '라디안 AUPREC 2', u: { ...U0, aunits: 3, auprec: 2 }, near: 359.8 },
];
const H = 1;
const LEN = 10;

/** 원점에서 deg 방향으로 길이 10인 선 끝을 끌 때의 동적 치수 선분과, 그 각도 글 자리에 s를 쓴 선분(gripDimGeom과 같은 셈) */
function drag(deg: number, u: UnitSettings): { segs: number[]; text: (s: string) => number[] } {
  const b = { x: LEN * Math.cos(rad(deg)), y: LEN * Math.sin(rad(deg)) };
  const { segs } = gripDimGeom([{ kind: 'aligned', a: { x: 0, y: 0 }, b }], H, u);
  const L = Math.hypot(b.x, b.y);
  let th = Math.atan2(b.y / L, b.x / L);
  if (th < 0) th += Math.PI * 2;
  const sw = th <= Math.PI ? th : th - Math.PI * 2;
  const R = Math.min(4 * H, L * 0.6);
  const at = { x: (R + 1.6 * H) * Math.cos(sw / 2), y: (R + 1.6 * H) * Math.sin(sw / 2) };
  return {
    segs,
    text: (s) => {
      const out: number[] = [];
      textSegs(out, s, at, H, 0);
      return out;
    },
  };
}

/** 동적 치수의 마지막 글(각도 — 선 하나면 맨 끝에 그린다)이 want 선분인지 */
function endsWith(segs: number[], want: number[]): boolean {
  if (want.length === 0 || segs.length < want.length) return false;
  const tail = segs.slice(segs.length - want.length);
  return tail.every((v, i) => Math.abs(v - want[i]!) < 1e-9);
}

describe('509차 그립 메뉴 동적 치수 각도 — 한 바퀴로 반올림되면 0 방향 글', () => {
  it.each(CASES)('$name: 한 바퀴 가까운 선 방향이 「360」 꼴이 아니라 0 방향 글', ({ u, near }) => {
    const full = formatAngle(rad(near), u);
    const zero = formatAngle(0, u);
    expect(full).not.toBe(zero); // 접지 않은 글은 0 방향과 다르다(한 바퀴 글)
    const d = drag(near, u);
    expect(endsWith(d.segs, d.text(zero))).toBe(true);
    expect(endsWith(d.segs, d.text(full))).toBe(false);
  });

  it('한 바퀴가 되지 않는 값은 그대로: AUPREC 0의 359.4°는 「359°」, AUPREC 2의 359.7°는 「359.70°」', () => {
    const a = drag(359.4, U0);
    expect(formatAngle(rad(359.4), U0)).toBe('359°');
    expect(endsWith(a.segs, a.text('359°'))).toBe(true);
    const u2 = { ...U0, auprec: 2 };
    const b = drag(359.7, u2);
    expect(formatAngle(rad(359.7), u2)).toBe('359.70°');
    expect(endsWith(b.segs, b.text('359.70°'))).toBe(true);
  });

  it('0 위쪽(0.3°)과 반 바퀴(180°)는 바뀌지 않음', () => {
    const a = drag(0.3, U0);
    expect(endsWith(a.segs, a.text(formatAngle(0, U0)))).toBe(true);
    const b = drag(180, U0);
    expect(endsWith(b.segs, b.text('180°'))).toBe(true);
  });
});
