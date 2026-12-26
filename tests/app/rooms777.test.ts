/**
 * 777차: 방 면적표의 셈(이름 고르기 · 단위 · 합계 · 표와 CSV의 줄 · 다시 잴 자리 · 겹친 줄). 답은 손으로 적은 것이다
 */
import { describe, expect, it } from 'vitest';
import { type NameText, type RoomUnits, areaTexts, csvSheet, deepPoints, isRoomName, labelArea, lengthTexts, pickName, rounded, tableSheet, totalOf, twinsOf, unitsOf } from '../../src/app/rooms';
import { toCsv } from '../../src/edit/extract';
import { insideOf } from '../../src/app/quickmeasure';

type Pt = { x: number; y: number };
/** 왼쪽 아래가 (x, y)인 글. 너비는 글자 수로 어림한다 */
const t = (text: string, x = 0, y = 0, h = 10, tag = '', turn = 0): NameText => {
  const w = Math.max(...text.split('\n').map((s) => s.length)) * h;
  const tall = h * (1 + 1.6 * (text.split('\n').length - 1));
  const at = (u: number, v: number): Pt => ({ x: x + u * Math.cos(turn) - v * Math.sin(turn), y: y + u * Math.sin(turn) + v * Math.cos(turn) });
  return { lines: text.split('\n'), c: at(w / 2, tall / 2), corners: [at(0, 0), at(w, 0), at(w, tall), at(0, tall)], h, tag };
};
const name = (list: NameText[], mid: Pt = { x: 0, y: 0 }): string | null => pickName(list, mid)?.text ?? null;

describe('이름으로 쓸 수 있는 글', () => {
  it('방 이름과 부호는 쓴다', () => {
    const good = ['거실', '침실 1', '주방/식당', 'LIVING ROOM', '101호', '회의실 A', 'EPS', 'E.P.S', 'PD', '발코니(확장)', '3층 화장실', 'B101', 'WD1', '2F', 'A-101', 'A101', 'R50', 'DN ROOM', '높이조절실', 'A', '59A형', '倉庫', 'Büro 2', '창고 H'];
    expect(good.filter((s) => !isRoomName(s))).toEqual([]);
  });
  it('번호 · 치수 · 높이 · 넓이 · 축척 · 계단 표시는 쓰지 않는다', () => {
    const bad = ['', '3600', '2,400', '±0.000', '1:50', '1/50', '12.5㎡', '12.5 m²', '3.78평', '84m2', 'A=12.5㎡', '면적 : 12.5㎡', '면적', 'CH=2400', 'CH 2,400', 'C.H 2400', '천장고 2,400', 'FL+150', 'EL. +12.345', 'GL -300', 'H=2400', 'H:2100', 'H2400', 'W900×H2100', 'W900xD600xH720', '3600x2400', '900 X 2100', 'S=1:50', 'SCALE 1:100', '축척 1/50', 'THK12', '12T', 'UP', 'DN', 'UP / DN', 'Ø25', 'Φ100', 'HD13@200', 'D13@200', '２４００', 'ＣＨ＝２４００', '①', '30평형'];
    expect(bad.filter(isRoomName)).toEqual([]);
  });
});

describe('여럿 가운데 고르는 차례', () => {
  it('속성의 이름 → 여느 글 → 부호 → 번호를 담는 속성', () => {
    const [nm, plain, code, no] = [t('안방', 90, 0, 2, 'ROOM_NAME'), t('침실', 80, 0, 3), t('B101', 0, 0, 30), t('제3실', 0, 0, 50, 'ROOM_NO')];
    expect([[nm, plain, code, no], [plain, code, no], [code, no], [no], []].map((l) => name(l))).toEqual(['안방', '침실', 'B101', '제3실', null]);
  });
  it('큰 글자가 먼저이고, 크기가 같으면 자리 가운데에 가까운 것', () => {
    expect(name([t('냉장고', 0, 0, 5), t('주방', 300, 0, 10)])).toBe('주방');
    expect(name([t('수납', 300, 0, 10), t('드레스룸', 40, 0, 10.05)])).toBe('드레스룸');
    expect(name([t('수납', 300, 0, 10), t('드레스룸', 40, 0, 10.05)], { x: 320, y: 0 })).toBe('수납');
  });
  it('같은 크기로 쌓인 글은 맨 윗줄이고, 놓은 차례나 돌린 각은 상관없다', () => {
    const stack = (turn: number): NameText[] => {
      const at = (y: number): [number, number] => [-y * Math.sin(turn), y * Math.cos(turn)];
      return [t('LIVING', ...at(0), 10, '', turn), t('거실', ...at(15), 10, '', turn), t('2,400', ...at(30), 10, '', turn), t('멀리', ...at(90), 10, '', turn)];
    };
    const got = [0, 0.7, Math.PI / 2, Math.PI].flatMap((a) => [name(stack(a)), name(stack(a).reverse())]);
    expect(got).toEqual(Array(8).fill('거실'));
  });
  it('여러 줄 문자는 쓸 수 있는 첫 줄이고, 이름 뒤의 넓이는 뗀다', () => {
    expect([name([t('101\n기계실\nB2F')]), name([t('B101\n전기실')]), name([t('101호\n거실')]), name([t('2층\n현관')]), name([t('101호')]), name([t('거실 25.3㎡')]), name([t('거실 (A=25.3 m²)')]), name([t('회의실 A 25.3㎡')]), name([t('회의실 A A=25.3㎡')]), name([t('안방(3.5평)')]), name([t('  다용도실  1 ')])]).toEqual(['기계실', '전기실', '거실', '현관', '101호', '거실', '거실', '회의실 A', '회의실 A', '안방', '다용도실 1']);
  });
});

const MM = unitsOf({ insunits: 4, lunits: 2, luprec: 1 }, null, true);
const NONE = unitsOf({ insunits: 0, lunits: 2, luprec: 1 }, null, true);
const M = unitsOf({ insunits: 6, lunits: 2, luprec: 4 }, null, false);
const FT = unitsOf({ insunits: 1, lunits: 4, luprec: 4 }, null, false);

describe('단위', () => {
  it('도면 단위와 ㎡를 함께 보이고, 한국어면 평을 덧붙인다', () => {
    // 3.6 m × 4.2 m = 15.12 ㎡ = 4.5738…평
    expect(areaTexts(3600 * 4200, MM)).toEqual(['15.12 m²', '4.57평', '15120000 mm²']);
    expect(areaTexts(3600 * 4200, { ...MM, pyeong: false })).toEqual(['15.12 m²', '15120000 mm²']);
    expect(lengthTexts(15600, MM)).toEqual(['15.60 m', '15600 mm']);
    expect([areaTexts(15.12, M), lengthTexts(15.6, M)]).toEqual([['15.12 m²'], ['15.60 m']]);
    // 10 ft × 12 ft = 17280 in² = 11.148 ㎡, 둘레 528 in = 13.41 m
    expect([areaTexts(17280, FT), lengthTexts(528, FT)]).toEqual([['11.15 m²', '17280 in²'], ['13.41 m', `44'-0"`]]);
  });
  it('단위가 없으면 도면 단위로만, 고르면 그 단위로', () => {
    expect([areaTexts(100, NONE), lengthTexts(40, NONE), labelArea(100, NONE)]).toEqual([['100'], ['40'], '100.0']);
    const cm = unitsOf({ insunits: 0, lunits: 2, luprec: 1 }, 5, false);
    expect([areaTexts(151200, cm), labelArea(151200, cm)]).toEqual([['15.12 m²', '151200 cm²'], '15.12 m²']);
  });
  it('화면의 도면 단위 값은 끝의 0을 떼고, 도면에 넣는 글은 도면의 자릿수 그대로다', () => {
    const four = unitsOf({ insunits: 0, lunits: 2, luprec: 4 }, null, false);
    expect([areaTexts(12.5, four), areaTexts(1200, four), areaTexts(0.0625, four), lengthTexts(10.05, four), labelArea(12.5, four)]).toEqual([['12.5'], ['1200'], ['0.0625'], ['10.05'], '12.5000']);
  });
  it('작은 넓이가 0.00이 되지 않는다', () => {
    expect([12.345, 0.5, 0.1, 0.01234, 0.000056789, 0].map(rounded)).toEqual(['12.35', '0.50', '0.10', '0.0123', '0.0000568', '0.00']);
  });
});

const rows = (list: [string, number, number][]) => list.map(([n, a, per], i) => ({ no: i + 1, name: n, a, per }));
const ko = (s: string): string => s;

describe('합계와 줄', () => {
  it('합계는 반올림한 줄이 아니라 셈한 값의 합이다', () => {
    // 줄마다 1.004 ㎡ → 1.00, 셋의 합은 3.012 → 3.01(적은 글의 합이면 3.00)
    const three = rows([['가', 1.004e6, 4000], ['나', 1.004e6, 4000], ['다', 1.004e6, 4000]]);
    expect(totalOf(three)).toEqual({ a: 3.012e6, per: 12000 });
    const sheet = tableSheet(three, { ...MM, pyeong: false }, ko);
    expect(sheet.columns).toEqual(['순번', '이름', '면적 (m²)', '둘레 (m)']);
    expect(sheet.rows).toEqual([['1', '가', '1.00', '4.00'], ['2', '나', '1.00', '4.00'], ['3', '다', '1.00', '4.00'], ['', '합계', '3.01', '12.00']]);
  });
  it('산출 근거에서 적은 층과 용도는 적은 줄이 있을 때만 열이 된다(807차)', () => {
    const list = rows([['거실', 24e6, 20000], ['홀', 6e6, 10000]]).map((r, i) => (i ? r : { ...r, use: '전용' }));
    const u = { ...MM, pyeong: false };
    expect([tableSheet(list, u, ko).columns.slice(0, 3), tableSheet(list, u, ko).rows.map((r) => r.slice(0, 3))]).toEqual([['순번', '용도', '이름'], [['1', '전용', '거실'], ['2', '', '홀'], ['', '', '합계']]]);
    const both = csvSheet(list.map((r) => ({ ...r, floor: '1층' })), u, ko);
    expect([both.columns.slice(0, 4), both.rows[1]!.slice(0, 4), both.rows.map((r) => r.length)]).toEqual([['순번', '층', '용도', '이름'], ['2', '1층', '', '홀'], both.rows.map(() => both.columns.length)]);
  });
  it('표의 평은 한국어일 때만, 단위가 없으면 도면 단위', () => {
    const one = rows([['거실', 15.12e6, 15600]]);
    expect([tableSheet(one, MM, ko).columns, tableSheet(one, MM, ko).rows[1]]).toEqual([['순번', '이름', '면적 (m²)', '면적 (평)', '둘레 (m)'], ['', '합계', '15.12', '4.57', '15.60']]);
    expect([tableSheet(one, NONE, ko).columns, tableSheet(one, NONE, ko).rows[0]]).toEqual([['순번', '이름', '면적', '둘레'], ['1', '거실', '15120000.0', '15600.0']]);
  });
  it('CSV는 자르지 않은 값을 도면 단위와 미터로 적고, 이름이 식이나 다른 칸이 되지 않는다', () => {
    const list = rows([['=HYPERLINK("a.test")', 1234567.891, 4444.4], ['주방, "식당"', 1e6 / 3, 2000]]);
    expect(toCsv(csvSheet(list, { ...MM, pyeong: false }, ko))).toBe(
      '\ufeff순번,이름,면적 (mm²),면적 (m²),둘레 (mm),둘레 (m)\r\n' +
        `1,"'=HYPERLINK(""a.test"")",1234567.891,1.234567891,4444.4,4.4444\r\n` +
        '2,"주방, ""식당""",333333.333333,0.333333333333,2000,2\r\n' +
        ',합계,1567901.22433,1.56790122433,6444.4,6.4444\r\n',
    );
    const m: RoomUnits = { ...M, pyeong: true };
    expect(csvSheet(rows([['방', 33.05785, 24]]), m, ko)).toEqual({ columns: ['순번', '이름', '면적 (m²)', '면적 (평)', '둘레 (m)'], rows: [['1', '방', '33.05785', '10', '24'], ['', '합계', '33.05785', '10', '24']] });
    expect(csvSheet(rows([['방', 50, 30]]), NONE, ko).columns).toEqual(['순번', '이름', '면적', '둘레']);
  });
});

const ring = (...p: [number, number][]): Pt[] => p.map(([x, y]) => ({ x, y }));
const lines = (r: Pt[]) => r.map((a, i) => ({ k: 'line' as const, a, b: r[(i + 1) % r.length]! }));

describe('다시 잴 자리', () => {
  const deep = (rings: Pt[][]): { p: Pt; d: number }[] => {
    const all = rings[0]!;
    const box = { minX: Math.min(...all.map((q) => q.x)), minY: Math.min(...all.map((q) => q.y)), maxX: Math.max(...all.map((q) => q.x)), maxY: Math.max(...all.map((q) => q.y)) };
    return deepPoints(rings, box, insideOf({ loops: rings.map(lines) }, 0.01));
  };
  it('네모는 한가운데, ㄴ자는 넓은 쪽, 기둥이 가운데 있으면 기둥 밖이다', () => {
    const at = (r: Pt[][]) => deep(r)[0]!;
    const sq = at([ring([0, 0], [110, 0], [110, 110], [0, 110])]);
    expect([sq.p.x, sq.p.y, sq.d].map((v) => Math.round(v * 1e6) / 1e6)).toEqual([55, 55, 55]);
    // 넓은 쪽 60×60(왼쪽 위), 팔은 폭 20
    const ell = at([ring([0, 0], [200, 0], [200, 20], [60, 20], [60, 80], [0, 80])]);
    expect(ell.p.x < 60 && ell.p.y > 20 && ell.d > 20).toBe(true);
    const col = at([ring([0, 0], [110, 0], [110, 110], [0, 110]), ring([45, 45], [65, 45], [65, 65], [45, 65])]);
    expect(col.d > 15 && (Math.abs(col.p.x - 55) > 10 || Math.abs(col.p.y - 55) > 10)).toBe(true);
  });
});

describe('한 자리를 재는 두 줄', () => {
  const box = (x: number, y: number, w: number, h: number) => ({ a: w * h, box: { minX: x, minY: y, maxX: x + w, maxY: y + h } });
  it('구석이 격자 금에 걸려도 찾고, 나란한 같은 크기의 방과 같은 구석의 다른 방은 가른다', () => {
    expect(twinsOf([box(0, 0, 10, 10), box(20, 0, 10, 10), box(1e-9, -1e-9, 10, 10), box(0, 0, 10, 20), box(20, 0, 10, 10)])).toEqual([-1, -1, 0, -1, 1]);
    const far = 4_123_456.78;
    const many = Array.from({ length: 60 }, (_, i) => box(far + (i % 30) * 3.3, far + 1e-9 * (i % 7), 3.3, 4.1));
    expect(twinsOf(many)).toEqual(many.map((_, i) => (i < 30 ? -1 : i - 30)));
  });
});
