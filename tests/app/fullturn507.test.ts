/**
 * 507차: 방향 각(회전·시작/끝 각도·선의 각도·극좌표 각 — 0°와 360°가 같은 방향)을 표시 자리로 반올림해 한 바퀴 「360」 글이 되던 것(SKP 401차 꼴).
 * AUPREC 0 도면의 359.7° 회전이 특성 칸·LIST·정보 카드에 「360°」, 상태 막대 극좌표·DIST 각도도 같은 꼴, 커서 풍선·동적 입력 각 칸(고정 소수 한 자리)은
 * 359.96°를 「360.0°」로 보였다. 고친 뒤: 0 방향과 같은 글. 크기인 각(호 사이 각도)과 도면 내용 쪽 글(AutoLISP angtos 꼴 rawAngle)은 그대로.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ArcEntity, Entity, LineEntity } from '../../src/core/model';
import { createDocument, entityDefaults } from '../../src/core/model';
import { type UnitSettings, formatAngle, rawAngle } from '../../src/core/units';
import { polarText } from '../../src/app/coords';
import { DynInput } from '../../src/app/dyninput';
import { entityProperties } from '../../src/app/inquiry';
import { displayDirection } from '../../src/app/polar';
import { DIMENSION_FIELDS, formatValue } from '../../src/app/propedit';
import { WORLD } from '../../src/app/ucs';

const rad = (d: number) => (d * Math.PI) / 180;
const U0: UnitSettings = { lunits: 2, luprec: 4, aunits: 0, auprec: 0, insunits: 0, angbase: 0, angdir: 0, measurement: 1 };
/** 단위 꼴마다 그 표시 자리에서 한 바퀴(360°)로 반올림되는 방향 각(도) */
const CASES: { name: string; u: UnitSettings; near: number }[] = [
  { name: '십진 도 AUPREC 0', u: U0, near: 359.7 },
  { name: '십진 도 AUPREC 4', u: { ...U0, auprec: 4 }, near: 359.99996 },
  { name: '도분초 AUPREC 0', u: { ...U0, aunits: 1 }, near: 359.7 },
  { name: '그라드 AUPREC 1', u: { ...U0, aunits: 2, auprec: 1 }, near: 359.97 },
  { name: '라디안 AUPREC 2', u: { ...U0, aunits: 3, auprec: 2 }, near: 359.8 },
];
const zero = (u: UnitSettings) => formatAngle(0, u);
const doc = createDocument();
const listRows = (e: Entity, u: UnitSettings) => new Map(entityProperties(doc, e, u).flatMap((g) => g.rows.map((r) => [r.k, r.v] as const)));
const line = (deg: number) => ({ ...entityDefaults(), type: 'LINE', handle: 'A1', start: { x: 0, y: 0, z: 0 }, end: { x: Math.cos(rad(deg)), y: Math.sin(rad(deg)), z: 0 } }) as LineEntity;
const arc = (s: number, e: number) => ({ ...entityDefaults(), type: 'ARC', handle: 'A2', center: { x: 0, y: 0, z: 0 }, radius: 1, startAngle: rad(s), endAngle: rad(e) }) as ArcEntity;

describe('방향 각의 한 바퀴 「360」 글(507차)', () => {
  it('조건: 다섯 단위 꼴 모두 그 자리의 각이 고치기 전 길(formatAngle)로는 한 바퀴 글 — 셈이 비지 않음', () => {
    for (const c of CASES) expect(formatAngle(rad(c.near), c.u), c.name).toBe(formatAngle(2 * Math.PI, c.u));
    expect(CASES.map((c) => formatAngle(2 * Math.PI, c.u))).toEqual(['360°', '360.0000°', '360d', '400.0g', '6.28r']);
  });

  it('특성 칸·빠른 특성(formatValue — 회전·시작/끝 각도·기울기·문자 회전이 쓰는 각 칸): 한 바퀴로 반올림되는 회전은 0 방향 글', () => {
    const fld = DIMENSION_FIELDS.find((f) => f.label === '문자 회전')!;
    const bad: string[] = [];
    for (const c of CASES) {
      for (const v of [rad(c.near), -rad(c.near), 2 * Math.PI]) {
        const s = formatValue(fld, v, c.u);
        if (s !== zero(c.u)) bad.push(`${c.name} ${((v * 180) / Math.PI).toFixed(5)}°: 「${s}」`);
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
    // 한 바퀴로 반올림되지 않는 값은 그대로
    expect(formatValue(fld, rad(359.4), U0)).toBe('359°');
    expect(formatValue(fld, rad(-30), U0)).toBe('-30°');
    // 도분초 AUPREC 0의 음수는 붙임표 하나(고치기 전 첫 실행에서 「--360d」가 보여 찾음 — −30°도 「--30d」였다)
    expect(formatValue(fld, rad(-30), { ...U0, aunits: 1 })).toBe('-30d');
    expect(formatAngle(rad(-30.4), { ...U0, aunits: 1 })).toBe('-30d');
  });

  it('LIST·정보 카드(entityProperties): 선의 각도·호의 시작/끝 각도는 0 방향 글, 호의 사이 각도(크기)는 그대로', () => {
    const bad: string[] = [];
    for (const c of CASES) {
      const l = listRows(line(c.near), c.u);
      if (l.get('각도') !== zero(c.u)) bad.push(`${c.name} 선 각도: 「${l.get('각도')}」`);
      const a = listRows(arc(90, c.near), c.u);
      if (a.get('끝 각도') !== zero(c.u)) bad.push(`${c.name} 호 끝 각도: 「${a.get('끝 각도')}」`);
      // 사이 각도 near − 90은 한 바퀴가 아니다
      expect(a.get('사이 각도'), c.name).toBe(formatAngle(rad(c.near - 90), c.u));
      // 거의 한 바퀴 호의 사이 각도는 크기라 한 바퀴 글 그대로(0°가 아님)
      const full = listRows(arc(10, c.near - 350), c.u);
      expect(full.get('사이 각도'), c.name).toBe(formatAngle(2 * Math.PI, c.u));
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('상태 막대 극좌표(COORDS 2)·DIST 각도(displayDirection을 함께 씀): 0 방향 글', () => {
    const bad: string[] = [];
    for (const c of CASES) {
      const p = { x: 10 * Math.cos(rad(c.near)), y: 10 * Math.sin(rad(c.near)) };
      const a = /<(.*), /.exec(polarText(c.u, WORLD, { x: 0, y: 0 }, p, 0))?.[1];
      if (a !== zero(c.u)) bad.push(`${c.name} 상태 막대: 「${a}」`);
      const d = formatAngle(displayDirection(Math.atan2(p.y, p.x), c.u), c.u);
      if (d !== zero(c.u)) bad.push(`${c.name} DIST: 「${d}」`);
    }
    expect(bad, bad.join('\n')).toEqual([]);
    // 한 바퀴로 반올림되지 않는 방향은 그대로
    expect(/<(.*), /.exec(polarText(U0, WORLD, { x: 0, y: 0 }, { x: Math.cos(rad(359.4)), y: Math.sin(rad(359.4)) }, 0))?.[1]).toBe('359°');
  });

  it('동적 입력 각 칸(고정 소수 한 자리·거의 정수면 정수): 359.96°·359.9999999°도 0 방향 글', () => {
    const angleText = (deg: number) => new DynInput().fields({ x: 0, y: 0 }, { x: 5 * Math.cos(rad(deg)), y: 5 * Math.sin(rad(deg)) }, '', WORLD, (v) => v.toFixed(4))[1]!.text;
    expect([359.96, 359.9999999, 359.94, 45].map(angleText)).toEqual(['0.0°', '0°', '359.9°', '45°']);
  });

  it('가드: src/app에 방향 각을 고정 소수 자리로 바로 「°」에 잇는 글이 새로 생기지 않는다(커서 풍선·동적 입력 칸은 한 바퀴 접는 도우미로)', () => {
    const dir = join(__dirname, '../../src/app');
    const hits: string[] = [];
    const walk = (d: string) => {
      for (const n of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, n.name);
        if (n.isDirectory()) walk(p);
        else if (n.name.endsWith('.ts')) readFileSync(p, 'utf8').split('\n').forEach((t, i) => /toFixed\(\d\)\}°/.test(t) && hits.push(`${p.slice(dir.length + 1)}:${i + 1}`));
      }
    };
    walk(dir);
    // ucs.ts: UCS 목록의 X축 각은 atan2(−180° ~ 180°)라 한 바퀴가 되지 않는다
    expect(hits.map((h) => h.replace(/:\d+$/, ''))).toEqual(['ucs.ts']);
  });

  it('도면 내용 쪽 글(AutoLISP angtos·치수 숫자 — rawAngle)은 그대로', () => {
    expect(rawAngle(rad(359.7), U0)).toBe('360°');
  });
});
