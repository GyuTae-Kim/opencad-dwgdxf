// @vitest-environment jsdom
/**
 * 755차: 문자의 자리·높이·간격(표는 docs/CHANGELOG.md 755차 절). 글자 너비는 글꼴의 것이라 재서 쓰고, 자리와 높이는 손으로 셌다.
 * 근거(AutoCAD 도움말, 우리말 요약): TEXT — 중간(M)은 내림 부분까지 든 글의 가운데이고 중간 중심(MC)은 대문자 높이의 가운데, 정렬은 기준선의 두 끝점 /
 * 스택 특성 — 쌓은 글의 크기는 문자 높이의 백분율, 위치는 위·가운데·아래
 */
import { describe, expect, it } from 'vitest';
import type { Entity, TextEntity } from '../../src/core/model';
import { textAngle } from '../../src/edit/express/textbox';
import { fitText } from '../../src/edit/express/textfit';
import type { Affine } from '../../src/edit/geom/math';
import { TEXT_JUST, justifyText } from '../../src/edit/geom/textjust';
import { transformEntity } from '../../src/edit/geom/transform';
import { TextEngine } from '../../src/text/layout';
import { P, newDoc, text } from '../edit/make';

const eng = new TextEngine(null);
const doc = newDoc();
const n = (v: number) => +v.toFixed(6) + 0;

/** 그린 글: 첫 글자의 원점, 글자 하나의 가로·세로 방향(크기를 뺀 것), 마지막 글자의 끝 */
function drawn(e: Entity) {
  const g = eng.layoutText({ ...(e as TextEntity), style: undefined } as never).glyphs;
  const a = g[0]!.m;
  const z = g[g.length - 1]!;
  const unit = (x: number, y: number) => [n(x / Math.hypot(x, y)), n(y / Math.hypot(x, y))];
  return {
    from: [n(a[4]), n(a[5])],
    to: [n(z.m[4] + z.m[0] * z.geom.advance), n(z.m[5] + z.m[1] * z.geom.advance)],
    x: unit(a[0], a[1]),
    y: unit(a[2], a[3]),
  };
}
/** (0, 0)에서 (10, 0)까지의 정렬(3)·맞춤(5) 글 */
const between = (halign: number, generation = 0): TextEntity => ({ ...text(0, 0, 'ABCD', 2), halign, generation, alignPoint: P(10, 0) }) as TextEntity;
const mirror = (e: Entity, m: Affine) => transformEntity(e, m, doc, { mirrorText: true }).replace![0]!;

describe.each([['정렬', 3], ['맞춤', 5]])('%s 문자는 두 점 사이에', (_, ha) => {
  it.each([
    ['보통', 0, [0, 0], [10, 0], [1, 0], [0, 1]],
    ['거꾸로', 2, [10, 0], [0, 0], [-1, 0], [0, 1]],
    ['뒤집기', 4, [0, 0], [10, 0], [1, 0], [0, -1]],
    ['거꾸로·뒤집기', 6, [10, 0], [0, 0], [-1, 0], [0, -1]],
  ])('%s', (_name, gen, from, to, x, y) => {
    expect(drawn(between(ha, gen))).toEqual({ from, to, x, y });
  });
  it('MIRRTEXT 1로 세로축에 대칭하면 글도 거울상(위아래는 그대로)', () => {
    expect(drawn(mirror(between(ha), [-1, 0, 0, 1, 0, 0]))).toEqual({ from: [0, 0], to: [-10, 0], x: [-1, 0], y: [0, 1] });
  });
  it.each([0, 2, 4, 6])('문자 생성 %d을 두 축에 대칭하고 돌려도 그린 글이 같은 변환을 받는다', (gen) => {
    for (const m of [[-1, 0, 0, 1, 0, 0], [1, 0, 0, -1, 0, 0], [0, 1, -1, 0, 0, 0], [0.6, 0.8, 0.8, -0.6, 3, 4]] as Affine[]) {
      const a = drawn(between(ha, gen));
      const lin = ([x, y]: number[]) => [n(m[0] * x! + m[2] * y!), n(m[1] * x! + m[3] * y!)];
      const at = (p: number[]) => lin(p).map((v, i) => n(v + m[4 + i]!));
      expect(drawn(mirror(between(ha, gen), m)), String(m)).toEqual({ from: at(a.from), to: at(a.to), x: lin(a.x), y: lin(a.y) });
    }
  });
  it('TEXTFIT과 문자 방향도 그린 글을 따른다', () => {
    const back = between(ha, 2);
    // 오른쪽 끝에서 왼쪽으로 쓴 글의 끝을 (-10, 0)으로 늘인다
    const r = fitText(back, { x: -10, y: 0 }, doc) as TextEntity;
    expect([drawn(r).from, drawn(r).to, drawn(r).x]).toEqual([[10, 0], [-10, 0], [-1, 0]]);
    const m = mirror(between(ha), [-1, 0, 0, 1, 0, 0]);
    expect(n(Math.cos(textAngle(m)!))).toBe(1);
  });
});

describe('자리맞추기', () => {
  // 단선 글꼴의 내림은 높이의 1/3: 중간(M)은 (1 − 1/3) / 2 = 1/3 높이, 중간 중심(MC)은 1/2 높이
  it.each([
    ['gyp의 M', 'gyp', 4, 0, -10 / 3],
    ['gyp의 MC', 'gyp', 1, 2, -5],
    ['ABC의 M', 'ABC', 4, 0, -5],
    ['한글 「가나」의 M', '가나', 4, 0, -5],
  ])('%s: 기준선이 맞춤점보다 아래', (_, s, halign, valign, want) => {
    const l = eng.layoutText({ ...(text(0, 0, s, 10) as TextEntity), halign, valign, alignPoint: P(0, 0), style: undefined } as never);
    expect(l.glyphs[0]!.m[5]).toBeCloseTo(want, 6);
  });
  it.each([0, 2, 4])('JUSTIFYTEXT 열다섯 × 열다섯(문자 생성 %d): 글은 제자리', (gen) => {
    const same = (a: Entity, b: Entity) => {
      const [p, q] = [drawn(a), drawn(b)];
      return Math.max(...[...p.from, ...p.to].map((v, i) => Math.abs(v - [...q.from, ...q.to][i]!)));
    };
    const base = text(3, 4, 'gyp', 2, 0.4, { widthFactor: 0.8, oblique: 0.2, generation: gen });
    for (const a of Object.keys(TEXT_JUST))
      for (const b of Object.keys(TEXT_JUST)) {
        const one = a === 'L' ? base : justifyText(base, a, doc)!;
        expect(same(base, justifyText(one, b, doc) ?? one), `${a} → ${b}`).toBeLessThan(1e-5);
      }
  });
});

describe('여러 줄 문자', () => {
  const lay = (s: string, width = 0) => eng.layoutMText({ text: s, height: 10, width, attachment: 1, lineSpacingStyle: 1, lineSpacingFactor: 1 });
  it.each([
    ['적힌 크기가 없으면 글자와 같은 크기', '\\S1/2;', 10],
    ['0.7배로 적은 것', '{\\H0.7x;\\S1/2;}', 7],
    ['치수의 공차(높이 5)', '{\\H5;\\S+0.1^-0.1;}', 5],
  ])('쌓은 글의 높이: %s', (_, s, want) => {
    const l = lay(s);
    expect(l.glyphs[0]!.m[3]).toBeCloseTo(want, 6);
    // 위 글의 기준선은 아래 글의 꼭대기에서 틈만큼 위: 분수 0.2, 공차 0.15(쌓은 글 높이의 배수)
    const ys = [...new Set(l.glyphs.map((g) => n(g.m[5])))].sort((a, b) => b - a);
    expect(ys[0]! - ys[1]!).toBeCloseTo(want * (s.includes('^') ? 1.15 : 1.2), 5);
  });
  it.each([[0, 0], [1, -2.7], [2, -5.4]])('쌓은 글의 위치 \\A%d: 아래 글이 놓이는 높이', (a, want) => {
    // 0.7배 분수의 전체 높이는 7 + 1.4 + 7 = 15.4. 아래 0, 가운데 (10 − 15.4) / 2 = −2.7, 위 10 − 15.4 = −5.4
    const l = lay(`X{\\H0.7x;\\A${a};\\S1/2;}`);
    expect(l.glyphs.at(-1)!.m[5] - l.glyphs[0]!.m[5]).toBeCloseTo(want, 6);
  });
  it('줄 끝의 빈칸은 폭에 들지 않는다: 「AAAA BBBB」의 너비면 둘째 낱말이 첫 줄에', () => {
    const w = lay('AAAA BBBB').maxX;
    const rows = (s: string, width: number) => {
      const out = new Map<number, number>();
      for (const g of lay(s, width).glyphs) out.set(n(g.m[5]), (out.get(n(g.m[5])) ?? 0) + (g.geom.advance && g.m ? 1 : 0));
      return [...out.values()];
    };
    expect(rows('AAAA BBBB CC', w + 1e-6)).toEqual([8, 2]);
    expect(rows('AAAA BBBB CC', w - 0.1)).toEqual([4, 6]);
  });
});
