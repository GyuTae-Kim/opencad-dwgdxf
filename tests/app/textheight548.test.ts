/**
 * 548차: 높이가 0·음수인 문자(규격 밖 — TEXT·MTEXT 높이 물음은 양수만 받고, SCALE 배율은 양수만, MIRROR는 거울 비트(71)·방향으로
 * 뒤집을 뿐 높이 부호를 바꾸지 않아 어떤 명령도 만들지 않는 값)는 그리기(src/text/layout.ts)가 스타일 고정 높이 → 마지막 높이(STYLE 42)
 * → 2.5 차례의 대신 높이로 그린다(523차 — 뒤집힌 글 아님). TEXT의 편집 길(textFrame)도 같은 차례인데, MTEXT 높이(textHeightOf —
 * SCALETEXT·TCIRCLE 상자), TXT2MTXT가 MTEXT 줄에서 잰 높이, 편집 모서리의 넉넉한 거르기 상자(edgeBox — TEXT·MTEXT 모두)는 대신 높이를
 * 2.5로 세고, MTEXT 축척(xformMText)은 높이가 0·음수면 높이를 그대로 둬 폭만 커졌다.
 * - 마지막 높이를 2.5가 아닌 값으로 둔 새 도면에서, 그린 상자(mtextLocalBox·textFrame — 그리기와 같은 배치)와 견준다.
 */
import { describe, expect, it } from 'vitest';
import type { CadDocument, Entity, MTextEntity, TextEntity } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { textFrame, textHeightOf, textOutline } from '../../src/edit/geom/textjust';
import { mtextLocalBox, xformMText, xformText } from '../../src/edit/geom/xtext';
import { affScale } from '../../src/edit/geom/math';
import { edgeBox } from '../../src/edit/geom/edges';
import { textsToMText } from '../../src/edit/textools/txt2mtxt';
import { mtext, text } from '../edit/make';

/** 스타일 고정 높이 0 · 마지막 높이 last인 새 도면 */
function docWith(last: number): CadDocument {
  const d = createNewDocument('metric');
  for (const s of d.textStyles.values()) {
    s.height = 0;
    s.lastHeight = last;
  }
  return d;
}
const r6 = (v: number) => +v.toFixed(6) + 0;
/** MTEXT 그린 상자의 폭·높이 */
function size(e: Entity, doc: CadDocument): number[] {
  const b = mtextLocalBox(e as MTextEntity, doc);
  return [r6(b.maxX - b.minX), r6(b.maxY - b.minY)];
}
/** 상자 b가 점들을 모두 품는지 */
function holds(b: ReturnType<typeof edgeBox>, pts: { x: number; y: number }[]): boolean {
  if (b === null || b === 'inf') return b === 'inf';
  return pts.every((p) => p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY);
}
/** MTEXT(회전 0)의 그린 상자 네 모서리(WCS) */
function mtextCorners(e: Entity, doc: CadDocument): { x: number; y: number }[] {
  const m = e as MTextEntity;
  const b = mtextLocalBox(m, doc);
  const o = m.insert;
  return [
    { x: o.x + b.minX, y: o.y + b.minY },
    { x: o.x + b.maxX, y: o.y + b.minY },
    { x: o.x + b.maxX, y: o.y + b.maxY },
    { x: o.x + b.minX, y: o.y + b.maxY },
  ];
}

describe('548차: 높이 0·음수 문자는 편집 길에서도 그리기와 같은 대신 높이(스타일 높이 → 마지막 높이 → 2.5)로', () => {
  it('대조 — 그리기는 높이 0·음수 MTEXT를 마지막 높이 7로 그리고, TEXT 편집 길(textFrame)도 7로 센다', () => {
    const doc = docWith(7);
    expect(size(mtext(0, 0, 'AB', -5), doc)).toEqual(size(mtext(0, 0, 'AB', 7), doc));
    expect(size(mtext(0, 0, 'AB', 0), doc)).toEqual(size(mtext(0, 0, 'AB', 7), doc));
    expect(textFrame(text(0, 0, 'AB', -5) as TextEntity, doc).h).toBe(7);
    expect(textHeightOf(text(0, 0, 'AB', -5), doc)).toBe(7);
    expect(textHeightOf(mtext(0, 0, 'AB', 5), doc)).toBe(5);
  });

  it.each<[string, number]>([
    ['MTEXT 높이 음수', -5],
    ['MTEXT 높이 0', 0],
  ])('%s — textHeightOf(SCALETEXT·TCIRCLE가 쓰는 그려지는 높이)는 그린 높이 7', (_, h) => {
    expect(textHeightOf(mtext(0, 0, 'AB', h), docWith(7))).toBe(7);
  });

  it('MTEXT 높이 음수를 SCALE 2배 하면 그린 글도 2배(높이 14로 그린 MTEXT와 같은 상자)', () => {
    const doc = docWith(7);
    const out = xformMText(mtext(0, 0, 'AB', -5) as MTextEntity, affScale(2), {}, doc);
    expect(size(out, doc)).toEqual(size(mtext(0, 0, 'AB', 14), doc));
  });

  it('TEXT 높이 음수를 SCALE 2배 하면 그린 높이 14', () => {
    const doc = docWith(7);
    const out = xformText(text(0, 0, 'AB', -5) as TextEntity, affScale(2), {}, doc);
    expect(textFrame(out, doc).h).toBe(14);
  });

  it.each<[string, Entity]>([
    ['TEXT 높이 음수', text(0, 0, 'ABCDEFGH', -5)],
    ['TEXT 높이 0', text(0, 0, 'ABCDEFGH', 0)],
    ['MTEXT 높이 음수', mtext(0, 0, 'ABCDEFGH', -5)],
  ])('%s(마지막 높이 100) — 편집 모서리의 넉넉한 거르기 상자가 그린 글을 품는다', (_, e) => {
    const doc = docWith(100);
    const pts = e.type === 'MTEXT' ? mtextCorners(e, doc) : textOutline(e, doc)!;
    expect(pts.length).toBeGreaterThan(0);
    expect(holds(edgeBox(e, doc), pts)).toBe(true);
  });

  it('대조 — 높이가 양수면 거르기 상자가 그린 글을 품는다', () => {
    const doc = docWith(100);
    const t = text(0, 0, 'ABCDEFGH', 100);
    const m = mtext(0, 0, 'ABCDEFGH', 100);
    expect(holds(edgeBox(t, doc), textOutline(t, doc)!)).toBe(true);
    expect(holds(edgeBox(m, doc), mtextCorners(m, doc))).toBe(true);
  });

  it('TXT2MTXT — 첫 줄이 높이 음수 MTEXT면 결과 높이는 그린 높이 7(둘째 줄 높이 7 TEXT에 높이 바꿈 코드 없음)', () => {
    const doc = docWith(7);
    const r = textsToMText([mtext(0, 0, 'AB', -5), text(0, -20, 'CD', 7)], doc, { combine: true, order: 'position', wordWrap: false })!;
    expect(r.add).toHaveLength(1);
    const m = r.add[0] as MTextEntity;
    expect(m.height).toBe(7);
    expect(m.text).not.toMatch(/\\H/);
  });
});
