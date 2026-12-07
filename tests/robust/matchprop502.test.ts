/**
 * 502차: MATCHPROP 공통 특성이 대상 종류를 가린다(Autodesk 특성 설정 대화 상자 "Property Settings Dialog Box",
 * GUID-E228268B-F773-4911-9E61-588155B1B2C9).
 * - 선종류·선종류 축척: 속성·해치·여러 줄 문자·점·뷰포트를 뺀 모든 객체.
 * - 두께: 호·속성·원·선·점·2D 폴리선·영역·문자에만.
 * 전에는 대상 종류와 관계없이 원본 값으로 덮어 뷰포트 테두리 선종류까지 원본 선종류로 바뀌었다.
 * 색·도면층·선가중치·투명도는 모든 객체에 그대로 옮긴다.
 */
import { describe, expect, it } from 'vitest';
import { entityDefaults, type Entity } from '../../src/core/model';
import { MATCH_SETTINGS, matchProps } from '../../src/app/editcmds';

const ALL = new Set(MATCH_SETTINGS.map((m) => m.key));

function ent(type: string, o: Record<string, unknown> = {}): Entity {
  return { ...entityDefaults(), handle: 'A1', type, ...o } as unknown as Entity;
}

/** 원본: 선 — 선종류·축척·두께·색·도면층·선가중치·투명도를 모두 바꿔 둔다 */
const SRC = ent('LINE', { linetype: 'DASHED', ltscale: 2.5, thickness: 4, color: { aci: 1 }, layer: 'L1', lineweight: 50, transparency: 30 });

function after(dst: Entity) {
  const c = matchProps(SRC, dst, ALL) as unknown as Record<string, unknown>;
  return { linetype: c.linetype, ltscale: c.ltscale, thickness: c.thickness, color: c.color, layer: c.layer, lineweight: c.lineweight, transparency: c.transparency };
}

describe('MATCHPROP 공통 특성의 대상 종류(502차)', () => {
  it('선종류·선종류 축척은 속성·속성 정의·해치·여러 줄 문자·점·뷰포트에 옮기지 않는다 — 색·도면층·선가중치·투명도는 옮긴다', () => {
    const kept = ['ATTRIB', 'ATTDEF', 'HATCH', 'MTEXT', 'POINT', 'VIEWPORT'].map((t) => [t, after(ent(t, { linetype: 'CENTER', ltscale: 0.5 }))]);
    expect(kept).toEqual(
      ['ATTRIB', 'ATTDEF', 'HATCH', 'MTEXT', 'POINT', 'VIEWPORT'].map((t) => [
        t,
        { linetype: 'CENTER', ltscale: 0.5, thickness: ['ATTRIB', 'ATTDEF', 'POINT'].includes(t) ? 4 : undefined, color: { aci: 1 }, layer: 'L1', lineweight: 50, transparency: 30 },
      ]),
    );
  });

  it('선·원·블록 참조·문자·타원·폴리선에는 선종류·선종류 축척을 옮긴다(전후 같음)', () => {
    const got = ['LINE', 'CIRCLE', 'INSERT', 'TEXT', 'ELLIPSE', 'LWPOLYLINE'].map((t) => [t, [after(ent(t, { linetype: 'CENTER', ltscale: 0.5 })).linetype, after(ent(t, { ltscale: 0.5 })).ltscale]]);
    expect(got).toEqual(['LINE', 'CIRCLE', 'INSERT', 'TEXT', 'ELLIPSE', 'LWPOLYLINE'].map((t) => [t, ['DASHED', 2.5]]));
  });

  it('두께는 호·속성·속성 정의·원·선·점·경량 폴리선·2D 폴리선·영역·문자에만 옮긴다', () => {
    const takes = ['ARC', 'ATTRIB', 'ATTDEF', 'CIRCLE', 'LINE', 'POINT', 'LWPOLYLINE', 'REGION', 'TEXT'].map((t) => [t, after(ent(t, { thickness: 1 })).thickness]);
    expect(takes).toEqual(['ARC', 'ATTRIB', 'ATTDEF', 'CIRCLE', 'LINE', 'POINT', 'LWPOLYLINE', 'REGION', 'TEXT'].map((t) => [t, 4]));
    expect(after(ent('POLYLINE', { kind: '2d', thickness: 1 })).thickness).toBe(4);
  });

  it('두께는 타원·스플라인·여러 줄 문자·솔리드·트레이스·해치·블록 참조·3D 폴리선·메시에 옮기지 않는다(대상 값 그대로)', () => {
    const kept = ['ELLIPSE', 'SPLINE', 'MTEXT', 'SOLID', 'TRACE', 'HATCH', 'INSERT'].map((t) => [t, after(ent(t, { thickness: 1 })).thickness, after(ent(t)).thickness]);
    expect(kept).toEqual(['ELLIPSE', 'SPLINE', 'MTEXT', 'SOLID', 'TRACE', 'HATCH', 'INSERT'].map((t) => [t, 1, undefined]));
    const poly = (['3d', 'mesh', 'polyface'] as const).map((k) => after(ent('POLYLINE', { kind: k, thickness: 1 })).thickness);
    expect(poly).toEqual([1, 1, 1]);
  });

  it('두께가 없는 원본은 두께를 받는 대상의 두께를 지운다(전후 같음) — 받지 않는 대상은 그대로', () => {
    const src = ent('CIRCLE');
    const line = matchProps(src, ent('LINE', { thickness: 3 }), ALL) as unknown as Record<string, unknown>;
    const sp = matchProps(src, ent('SPLINE', { thickness: 3 }), ALL) as unknown as Record<string, unknown>;
    expect(['thickness' in line, sp.thickness]).toEqual([false, 3]);
  });

  it('선종류 설정을 끄면 받는 대상에도 옮기지 않는다(전후 같음)', () => {
    const on = new Set([...ALL].filter((k) => k !== 'linetype'));
    const c = matchProps(SRC, ent('LINE', { linetype: 'CENTER' }), on) as unknown as Record<string, unknown>;
    expect([c.linetype, c.ltscale]).toEqual(['CENTER', 2.5]);
  });
});
