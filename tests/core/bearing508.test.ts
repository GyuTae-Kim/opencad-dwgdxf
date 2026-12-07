/**
 * 508차: 측량 단위(AUNITS 4) 방위 글이 표시 자리(AUPREC)에서 90도로 반올림되면 「S 90d E」·「N 90d E」·「N 90d W」·「S 90d W」로 보이던 것.
 * 도면 단위 대화 상자 도움말의 측량 단위 꼴은 방위 각이 늘 90도 아래이고, 정확한 동서남북이면 그 글자 하나다 — 359.7°(AUPREC 0)는
 * 정확한 동쪽(0°) 「E」와 같은 방향인데 글이 「S 90d E」, 0.3°는 「N 90d E」로 같은 방향이 글 셋이었다(507차가 코드로 셈).
 * 고친 뒤: 90도로 반올림되는 방위는 그 쪽 글자 하나(E·W). 0도로 반올림되는 방위(「N 0d E」)는 90도 아래라 그대로.
 */
import { describe, expect, it } from 'vitest';
import type { ArcEntity, Entity, LineEntity } from '../../src/core/model';
import { createDocument, entityDefaults } from '../../src/core/model';
import { type UnitSettings, formatAngle, parseBearing, rawAngle } from '../../src/core/units';
import { polarText } from '../../src/app/coords';
import { entityProperties } from '../../src/app/inquiry';
import { WORLD } from '../../src/app/ucs';

const rad = (d: number) => (d * Math.PI) / 180;
const S = (p: number): UnitSettings => ({ lunits: 2, luprec: 4, aunits: 4, auprec: p, insunits: 0, angbase: 0, angdir: 0, measurement: 1 });
/** 그 자리(도분초 — 도·분·초·초 소수)의 반 칸보다 작은 차이(도) */
const eps = (p: number) => (p <= 0 ? 0.3 : p <= 2 ? 0.3 / 60 : p <= 4 ? 0.3 / 3600 : (0.3 * 10 ** -(p - 4)) / 3600);
/** 정확한 동·서쪽 둘레에서 90도로 반올림되는 방위(도)와 그 글자 */
const near = (p: number): [number, string][] => [
  [360 - eps(p), 'E'],
  [eps(p), 'E'],
  [180 - eps(p), 'W'],
  [180 + eps(p), 'W'],
];
const doc = createDocument();
const listRows = (e: Entity, u: UnitSettings) => new Map(entityProperties(doc, e, u).flatMap((g) => g.rows.map((r) => [r.k, r.v] as const)));
const line = (deg: number) => ({ ...entityDefaults(), type: 'LINE', handle: 'B1', start: { x: 0, y: 0, z: 0 }, end: { x: Math.cos(rad(deg)), y: Math.sin(rad(deg)), z: 0 } }) as LineEntity;
const arc = (s: number, e: number) => ({ ...entityDefaults(), type: 'ARC', handle: 'B2', center: { x: 0, y: 0, z: 0 }, radius: 1, startAngle: rad(s), endAngle: rad(e) }) as ArcEntity;

describe('측량 단위 방위가 90도로 반올림되는 글(508차)', () => {
  it('조건: 반올림 전 방위 각은 90도 아래이고 그 자리의 도분초 글은 90도 — 셈이 비지 않음', () => {
    for (let p = 0; p <= 8; p++) {
      const d = formatAngle(rad(90 - eps(p)), { aunits: 1, auprec: p });
      expect(d, `AUPREC ${p}`).toBe(formatAngle(Math.PI / 2, { aunits: 1, auprec: p }));
    }
  });

  it('AUPREC 0~8: 90도로 반올림되는 방위는 그 쪽 글자 하나(정확한 동·서쪽과 같은 글) — formatAngle·rawAngle(angtos) 모두', () => {
    const bad: string[] = [];
    for (let p = 0; p <= 8; p++) {
      for (const [deg, want] of near(p)) {
        for (const [name, f] of [['formatAngle', formatAngle], ['rawAngle', rawAngle]] as const) {
          const s = f(rad(deg), S(p));
          if (s !== want) bad.push(`${name} AUPREC ${p} ${deg}°: 「${s}」`);
        }
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
    expect([formatAngle(0, S(0)), formatAngle(Math.PI, S(0))]).toEqual(['E', 'W']);
  });

  it('90도로 반올림되지 않는 방위는 그대로(0도로 반올림되는 「N 0d E」 포함)', () => {
    expect([359.4, 0.6, 179.4, 180.6].map((d) => formatAngle(rad(d), S(0)))).toEqual(['S 89d E', 'N 89d E', 'N 89d W', 'S 89d W']);
    expect([89.7, 270.3, 45].map((d) => formatAngle(rad(d), S(0)))).toEqual(['N 0d E', 'S 0d E', 'N 45d E']);
    expect(formatAngle(rad(359.99), S(4))).toBe(`S 89d59'24" E`);
  });

  it('보인 글을 다시 읽어 다시 보이면 같은 글(223차 되읽기 시험이 빼 둔 359.9°)', () => {
    const bad: string[] = [];
    for (let p = 0; p <= 8; p++) {
      for (const [deg] of near(p)) {
        const s = formatAngle(rad(deg), S(p));
        const back = formatAngle(parseBearing(s)!, S(p));
        if (back !== s) bad.push(`AUPREC ${p} ${deg}°: 「${s}」 → 「${back}」`);
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('훑기: AUPREC 0~4에서 0.05°마다 한 바퀴 — 「90d」 방위 글 0', () => {
    const bad: string[] = [];
    for (let p = 0; p <= 4; p++) {
      for (let k = 0; k < 7200; k++) {
        const s = formatAngle(rad(k * 0.05), S(p));
        if (/^[NS] 90d/.test(s)) bad.push(`AUPREC ${p} ${(k * 0.05).toFixed(2)}°: 「${s}」`);
      }
    }
    expect(bad.length, bad.slice(0, 8).join('\n')).toBe(0);
  });

  it('LIST·정보 카드(선 각도·호 끝 각도)와 상태 막대 극좌표: 359.7°·180.3°가 「E」·「W」', () => {
    const u = S(0);
    expect(listRows(line(359.7), u).get('각도')).toBe('E');
    expect(listRows(arc(90, 180.3), u).get('끝 각도')).toBe('W');
    const p = { x: 10 * Math.cos(rad(0.3)), y: 10 * Math.sin(rad(0.3)) };
    expect(/<(.*), /.exec(polarText(u, WORLD, { x: 0, y: 0 }, p, 0))?.[1]).toBe('E');
  });
});
