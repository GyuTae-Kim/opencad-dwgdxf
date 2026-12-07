/**
 * 503차: MATCHPROP 문자 칸은 한 줄·여러 줄 문자 객체에만 쓴다(Autodesk 특성 설정 대화 상자 "Property Settings Dialog Box",
 * GUID-E228268B-F773-4911-9E61-588155B1B2C9 — Text: "Available only for single-line and multiline text objects").
 * 전에는 속성(ATTRIB)·속성 정의(ATTDEF)도 문자로 쳐서 문자 원본으로 고른 속성의 문자 스타일·높이·폭 비율·기울기를 덮었다
 * (주석 특성 길 `annoscale-match.ts`는 이미 TEXT·MTEXT만 짝으로 본다 — 두 길이 어긋났다).
 * 공통 특성(색·도면층 …)은 속성에도 그대로 옮긴다.
 */
import { describe, expect, it } from 'vitest';
import { entityDefaults, type Entity } from '../../src/core/model';
import { MATCH_SETTINGS, matchProps } from '../../src/app/editcmds';

const ALL = new Set(MATCH_SETTINGS.map((m) => m.key));

function ent(type: string, o: Record<string, unknown> = {}): Entity {
  return { ...entityDefaults(), handle: 'A1', type, ...o } as unknown as Entity;
}

/** 문자 칸이 보는 값 */
function textProps(e: Entity) {
  const c = e as unknown as Record<string, unknown>;
  return { style: c.style, height: c.height, widthFactor: c.widthFactor, oblique: c.oblique };
}

const SRC_TEXT = ent('TEXT', { style: 'ROMANS', height: 5, widthFactor: 0.8, oblique: 15, color: { aci: 1 }, layer: 'L1' });
const OLD = { style: 'Standard', height: 2.5, widthFactor: 1, oblique: 0 };

describe('MATCHPROP 문자 칸의 대상 종류(503차)', () => {
  it('문자 원본으로 고른 속성·속성 정의는 문자 스타일·높이·폭 비율·기울기를 그대로 둔다 — 색·도면층은 옮긴다', () => {
    const got = ['ATTRIB', 'ATTDEF'].map((t) => {
      const c = matchProps(SRC_TEXT, ent(t, { ...OLD, tag: 'T' }), ALL) as unknown as Record<string, unknown>;
      return [t, textProps(c as unknown as Entity), c.color, c.layer];
    });
    expect(got).toEqual(['ATTRIB', 'ATTDEF'].map((t) => [t, OLD, { aci: 1 }, 'L1']));
  });

  it('속성 정의끼리·속성끼리도 문자 칸은 옮기지 않는다', () => {
    const got = ['ATTRIB', 'ATTDEF'].map((t) => textProps(matchProps(ent(t, { style: 'ROMANS', height: 5, widthFactor: 0.8, oblique: 15 }), ent(t, OLD), ALL)));
    expect(got).toEqual([OLD, OLD]);
  });

  it('속성·속성 정의 원본은 문자·여러 줄 문자의 스타일을 바꾸지 않는다', () => {
    const src = ent('ATTDEF', { style: 'ROMANS', height: 5, widthFactor: 0.8, oblique: 15 });
    const t = textProps(matchProps(src, ent('TEXT', OLD), ALL));
    const m = matchProps(ent('ATTRIB', { style: 'ROMANS', height: 5 }), ent('MTEXT', { style: 'Standard', height: 2.5 }), ALL) as unknown as Record<string, unknown>;
    expect([t, m.style, m.height]).toEqual([OLD, 'Standard', 2.5]);
  });

  it('문자끼리는 스타일·높이·폭 비율·기울기를, 문자와 여러 줄 문자 사이는 스타일만 옮긴다(전후 같음)', () => {
    const t = textProps(matchProps(SRC_TEXT, ent('TEXT', OLD), ALL));
    const m = matchProps(SRC_TEXT, ent('MTEXT', { style: 'Standard', height: 2.5 }), ALL) as unknown as Record<string, unknown>;
    expect([t, m.style, m.height]).toEqual([{ style: 'ROMANS', height: 5, widthFactor: 0.8, oblique: 15 }, 'ROMANS', 2.5]);
  });
});
