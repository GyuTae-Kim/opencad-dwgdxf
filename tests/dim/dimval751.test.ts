/**
 * 751차: 치수 문자의 값을 손셈과 견준다 — 건축·분수 단위의 한계·편차(쌓은 글 안의 분수), 0인 편차, DIMPOST의 마침표·각도, 사용자 문자의 `[]`(대체 단위),
 * 쌓은 글 안의 `\/`를 읽는 길(그리기·편집기·한 줄 글)과 옮긴 치수의 대체 단위 숫자. 전에 맞던 십진·공학 꼴이 그대로인지도 함께 둔다.
 * 근거와 정한 것은 docs/CHANGELOG.md 751차 절.
 */
import { describe, expect, it } from 'vitest';
import { plainText } from '../../src/app/inquiry';
import { DIM_VAR_DEFAULTS } from '../../src/core/dimvars';
import type { BlockDef, DimensionEntity, Entity, MTextEntity, Vec3 } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { createLinearDimension, dimensionText, generateDimensionGeometry } from '../../src/edit/dim';
import { affScale } from '../../src/edit/geom/math';
import { transformEntity } from '../../src/edit/geom/transform';
import { mtextPlainLines } from '../../src/io/mtextplain';
import { parseMText } from '../../src/text/mtext';
import { decodeStack, encodeStack, parseRich } from '../../src/text/mtextedit';

type Kind = Parameters<typeof dimensionText>[1];
const raw = (o: Record<string, number | string>, m: number, kind: Kind = 'linear', user = '') => dimensionText({ ...DIM_VAR_DEFAULTS, ...o }, kind, m, user).mtext;
/** 화면에 그려지는 글(쌓은 글은 ⟦위 나눔 아래⟧) */
function seen(mtext: string): string {
  const paras = parseMText(mtext, {} as never) as unknown as { runs: { text: number[]; stack?: { top: number[]; bottom: number[]; type: string } }[] }[];
  const s = (a: number[]) => String.fromCodePoint(...a.filter((c) => c >= 0));
  return paras.map((p) => p.runs.map((r) => (r.stack ? `⟦${s(r.stack.top)}${r.stack.type}${s(r.stack.bottom)}⟧` : s(r.text))).join('')).join('\n');
}
const T = (o: Record<string, number | string>, m: number, kind: Kind = 'linear', user = '') => seen(raw(o, m, kind, user));
const ARCH = { DIMLUNIT: 4, DIMDEC: 4, DIMTDEC: 4 };
const deg = (d: number) => (d * Math.PI) / 180;

describe('건축·분수 단위의 한계와 편차', () => {
  // 100.5 = 8'-4 1/2", ±1/4 → 8'-4 3/4" 와 8'-4 1/4"
  for (const DIMFRAC of [0, 1, 2]) {
    it(`쌓은 글 안의 분수는 풀어 쓴다(DIMFRAC ${DIMFRAC})`, () => {
      expect(T({ ...ARCH, DIMFRAC, DIMLIM: 1, DIMTP: 0.25, DIMTM: 0.25 }, 100.5)).toBe(`⟦8'-4 3/4"^8'-4 1/4"⟧`);
      expect(T({ ...ARCH, DIMLUNIT: 5, DIMFRAC, DIMLIM: 1, DIMTP: 0.25, DIMTM: 0.25 }, 12.5)).toBe('⟦12 3/4^12 1/4⟧');
      expect(T({ ...ARCH, DIMFRAC, DIMTOL: 1, DIMTP: 0.125, DIMTM: 0.0625 }, 100)).toBe(`8'-4"⟦+1/8"^-1/16"⟧`);
    });
  }

  it('치수 글 자체의 분수는 전처럼 쌓는다', () => {
    expect(T({ ...ARCH, DIMFRAC: 0 }, 100.5)).toBe(`8'-4⟦1/2⟧"`);
    expect(T({ ...ARCH, DIMFRAC: 2 }, 100.5)).toBe(`8'-4 1/2"`);
  });

  it('십진·공학 단위의 한계·편차는 그대로', () => {
    expect(raw({ DIMDEC: 2, DIMLIM: 1, DIMTP: 0.1, DIMTM: 0.05 }, 10)).toBe('{\\H1x;\\S10.10^9.95;}');
    expect(T({ DIMDEC: 2, DIMTDEC: 1, DIMTOL: 1, DIMTP: 0.2, DIMTM: 0.1 }, 10)).toBe('10.00⟦+0.2^-0.1⟧');
    expect(T({ DIMLUNIT: 3, DIMDEC: 2, DIMLIM: 1, DIMTP: 0.25, DIMTM: 0.5 }, 100.5)).toBe(`⟦8'-4.75"^8'-4.00"⟧`);
  });

  it('0인 편차는 단위가 붙어도 부호 대신 빈칸', () => {
    expect(T({ ...ARCH, DIMTOL: 1, DIMTP: 0.125, DIMTM: 0 }, 100)).toMatch(/^8'-4"⟦\+1\/8"\^ 0(?:'-0)?"⟧$/);
    expect(T({ DIMDEC: 2, DIMTDEC: 1, DIMTOL: 1, DIMTP: 0.2, DIMTM: 0 }, 10)).toBe('10.00⟦+0.2^ 0.0⟧');
    // 0이 아닌 값은 부호가 남는다
    expect(T({ DIMDEC: 2, DIMTDEC: 1, DIMTOL: 1, DIMTP: 0.2, DIMTM: 0.1 }, 10)).toContain('^-0.1');
  });

  it('각도 한계의 °는 글자로 보인다', () => {
    expect(T({ DIMADEC: 1, DIMLIM: 1, DIMTP: 0.5, DIMTM: 0.5 }, deg(30), 'angular')).toBe('⟦30.5°^29.5°⟧');
  });
});

describe('앞뒤 글과 사용자 문자', () => {
  it('DIMPOST의 마침표 하나는 없음, 다른 글은 그대로 접미', () => {
    expect(T({ DIMDEC: 1, DIMPOST: '.' }, 10)).toBe('10.0');
    expect(T({ DIMDEC: 1, DIMPOST: 'mm' }, 10)).toBe('10.0mm');
    expect(T({ DIMDEC: 1, DIMPOST: '약 <> mm' }, 10)).toBe('약 10.0 mm');
    expect(T({ DIMDEC: 1, DIMALT: 1, DIMALTF: 25.4, DIMALTD: 1, DIMAPOST: '.' }, 10)).toBe('10.0 [254.0]');
  });

  it('<>가 든 DIMPOST는 각도 치수에도, <> 없는 글은 길이에만', () => {
    expect(T({ DIMPOST: '<> TYP' }, deg(30), 'angular')).toBe('30° TYP');
    expect(T({ DIMPOST: 'mm' }, deg(30), 'angular')).toBe('30°');
  });

  it('사용자 문자의 []는 대체 단위 자리(10 × 25.4 = 254)', () => {
    const o = { DIMDEC: 1, DIMALTF: 25.4, DIMALTD: 1 };
    expect(T(o, 10, 'linear', '<> []')).toBe('10.0 [254.0]');
    expect(T(o, 10, 'linear', '[]')).toBe('[254.0]');
    // 대체 단위를 켠 치수도 한 번만
    expect(T({ ...o, DIMALT: 1 }, 10, 'linear', '<> = []')).toBe('10.0 = [254.0]');
    expect(T({ ...o, DIMALT: 1 }, 10, 'linear', '약 <>')).toBe('약 10.0 [254.0]');
    // 재지정한 글은 그대로
    expect(T(o, 10, 'linear', 'A [B]')).toBe('A [B]');
    // 치수 글의 $는 바꾸기 꼴로 읽히지 않는다
    expect(T({ DIMDEC: 1, DIMPOST: "$'" }, 10, 'linear', '값 <> 끝')).toBe("값 10.0$' 끝");
  });
});

describe('쌓은 글 안의 이스케이프를 읽는 길', () => {
  it('위 글에 나누는 글자가 든 쌓기: 편집기가 쓴 것을 그리기·한 줄 글·편집기가 같은 글로 읽는다', () => {
    for (const top of ['1/2', 'a#b', 'x^y', 'a;b', `8'-4 3/4"`])
      for (const sep of ['/', '#', '^'] as const) {
        const src = `\\S${encodeStack(top)}${sep}3;`;
        expect(seen(src), src).toBe(`⟦${top}${sep}3⟧`);
        expect(plainText(src), src).toBe(`${top}/3`);
        const item = parseRich(src).paras[0]!.items[0]! as unknown as { k: string; top: string; bot: string; sep: string };
        expect([item.k, decodeStack(item.top), decodeStack(item.bot), item.sep], src).toEqual(['stack', top, '3', sep]);
      }
    expect(mtextPlainLines('\\S1\\/2/3;').join('\n')).toBe('1/2/3');
  });

  it('이스케이프 없는 쌓기는 전과 같다', () => {
    expect(seen('\\S1/2;')).toBe('⟦1/2⟧');
    expect(seen('\\S+0.1^-0.2;x')).toBe('⟦+0.1^-0.2⟧x');
    expect(seen('\\S1#4;')).toBe('⟦1#4⟧');
    expect(plainText('5\\S1/2;')).toBe('51/2');
    expect(mtextPlainLines('a\\S1^2;b').join('\n')).toBe('a1/2b');
    // 나누는 글자가 없으면 모두 위 글
    expect(seen('\\Sabc;')).toBe('⟦abc^⟧');
  });
});

describe('옮기고 늘인 치수의 대체 단위 숫자', () => {
  const V = (x: number, y: number): Vec3 => ({ x, y, z: 0 });
  const mt = (l: Entity[]) => l.find((e): e is MTextEntity => e.type === 'MTEXT')!;
  /** 길이 10인 치수를 두 배로 늘인 뒤의 블록 글 */
  function doubled(user: string, ov: Record<number, number | string>): string {
    const doc = createNewDocument('metric');
    const d = createLinearDimension(doc, V(0, 0), V(10, 0), V(5, 10)) as DimensionEntity;
    d.text = user;
    d.overrides = { ...(d.overrides ?? {}), ...ov };
    d.owner = doc.blocks.get(MODEL_SPACE)!.recordHandle;
    const g = generateDimensionGeometry(doc, d);
    d.measurement = g.measurement;
    d.block = '*D751';
    doc.blocks.set(tableKey('*D751'), { name: '*D751', handle: '', recordHandle: '', basePoint: V(0, 0), flags: 1, entities: g.entities });
    const r = transformEntity(d, affScale(2), doc) as { replace?: Entity[]; blocks?: BlockDef[] };
    const block = (r.replace!.find((e) => e.type === 'DIMENSION') as DimensionEntity).block;
    return seen(mt(r.blocks!.find((b) => tableKey(b.name) === tableKey(block))!.entities).text);
  }
  const DEC1 = { 277: 2, 278: 46, 271: 1, 78: 0, 143: 25.4, 171: 1 } as const;

  it('<> []와 []만 쓴 치수는 두 값이 모두 새 값(20 · 508)', () => {
    expect(doubled('<> []', DEC1)).toBe('20.0 [508.0]');
    expect(doubled('[]', DEC1)).toBe('[508.0]');
  });

  it('대체 단위가 없는 치수는 전과 같다', () => {
    expect(doubled('', DEC1)).toBe('20.0');
    expect(doubled('약 <>', DEC1)).toBe('약 20.0');
    expect(doubled('고정 글', DEC1)).toBe('고정 글');
  });
});
