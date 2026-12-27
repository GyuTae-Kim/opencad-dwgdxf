/**
 * 방마다의 면적표(ROOMAREAS — 777차)의 셈: 이름 고르기, 단위, 합계, 표와 CSV의 줄. 화면과 앱을 모른다.
 * AutoCAD에 같은 명령이 없다. 아래 규칙은 모두 정한 것이다.
 *
 * 이름은 자리 안에 보이는 글자에서 고른다.
 *  - 쓰지 않는 글: 글자가 없는 글(번호 · 치수 · 높이), 값에 단위나 이름표가 붙은 글(12.5㎡ · CH=2400 · 축척 1:50 · W900×H2100), 계단의 UP · DN.
 *    이름 뒤에 적힌 넓이는 떼고 쓴다(「거실 25.3㎡」 → 「거실」)
 *  - 차례: ① 이름을 담는 속성(NAME · ROOM_NAME · 실명 …) ② 여느 글 ③ 부호 꼴(B101 · WD1 · 101호 · 2F · 글자 하나) ④ 번호나 면적을 담는 속성.
 *    같은 차례면 글자가 큰 것, 크기도 같으면 자리 가운데에 가까운 것, 같은 크기의 글이 바로 위에 쌓여 있으면 맨 윗줄
 */
import { INSUNITS_NAMES, type UnitSettings, formatLength, unitAbbr } from '../core/units';
import type { ExtractResult } from '../edit/extract';
import type { Box } from '../edit/geom/math';
import type { Choice } from './roomfinish';
import type { Pt } from './view';

/** 1평(㎡) */
export const PYEONG = 3.305785;

// ---------------------------------------------------------------------------
// 이름
// ---------------------------------------------------------------------------

/** 이름을 고르는 데 쓰는 글자(roomtext.ts PlacedText) */
export interface NameText {
  lines: readonly string[];
  c: Pt;
  /** 글자 상자의 네 구석(왼쪽 아래부터 반시계) */
  corners: readonly Pt[];
  h: number;
  tag: string;
}

/** 수와 그 뒤의 단위. 수 뒤에 다른 글자가 붙으면(3F · 101호) 단위가 아니다 */
const VALUE = /\d+(?:[.,]\d+)*\s*(?:(?:[mck]?m[23]|ft2|in2|yd2|[mck]?m|ft|in|yd|sqm|sqft|sf|ha|평형|평|py|坪|kg|kn|ton|t|deg)(?!\p{L}))?/giu;
/** 값의 이름표: 이것과 값뿐인 글은 방 이름이 아니다 */
const LABEL = /^(?:CH|FL|SL|EL|GL|FFL|SSL|FH|TH|THK|SCALE|AREA|PERIMETER|천장고|천정고|반자높이|층고|높이|폭|너비|두께|면적|전용면적|바닥면적|둘레|축척|레벨|구배|면적표)$/iu;
const STAIR = /^(?:UP|DN|DOWN)$/i;
/** 이름 한 글자는 값의 이름표일 때가 있다(H=2400 · R50) */
const SHORT = /^[HWDLTRAS]$/i;
/** 부호와 호수 · 층(B101 · 101호 · 2층) */
const CODE = /^(?:[A-Z]{0,4}[-.]?\d+(?:[A-Z]|호실?|실|층|[号號]室?|室|[楼樓层層階])?|[A-Z])$/iu;
/** 이름 뒤에 적힌 넓이 */
const AREA_TAIL = /\s*[([]?\s*(?:(?:AREA|면적)\s*[:=]?|A\s*[:=])?\s*\d+(?:[.,]\d+)*\s*(?:㎡|m²|m2|평|py|坪|sq\.?\s?(?:m|ft)|sf)\s*[)\]]?\s*$/iu;

const tidy = (s: string): string => s.replace(/\s+/g, ' ').trim();
const AREA_END = /(?:㎡|m²|m2|평|py|坪|sq\.?\s?(?:m|ft)|sf)\s?[)\]]?$/iu;
/** 뒤에 붙은 넓이를 뗀다. 단위로 끝나지 않으면 볼 것이 없다: 긴 글을 글자마다 다시 훑지 않는다(807차) */
const withoutArea = (s: string): string => (AREA_END.test(s) ? tidy(s.replace(AREA_TAIL, '')) : s);

/** 방 이름으로 쓸 수 있는 글인지 */
export function isRoomName(line: string): boolean {
  const t = tidy(line.normalize('NFKC'));
  if (!/\p{L}/u.test(t)) return false;
  // 지름(Ø25)과 철근의 간격(HD13@200)
  if (/^[Øøφϕ]\s*\d/iu.test(t) || /\d\s*@\s*\d/.test(t)) return false;
  // 점을 찍은 이름표(C.H)와 수 사이의 곱하기(3600x2400 · W900×H2100)
  const plain = t.replace(/\b([A-Z])\.\s?(?=[A-Z]\b)/gi, '$1').replace(/(\d)\s*[x×*]\s*(?=[\d\p{L}])/giu, '$1 ');
  const values = plain.match(VALUE) ?? [];
  const words = plain.replace(VALUE, ' ').split(/[^\p{L}]+/u).filter(Boolean);
  if (!words.length) return false;
  if (words.every((w) => STAIR.test(w))) return false;
  if (words.every((w) => LABEL.test(w))) return false;
  if (values.length && words.every((w) => LABEL.test(w) || SHORT.test(w))) {
    // 한 글자뿐이면 등호나 쌍점이 있거나, 수가 여럿이거나, 부호로 보기에 큰 수일 때만 값이다(A101은 부호다)
    if (words.some((w) => LABEL.test(w)) || values.length > 1 || /[=:]/.test(t)) return false;
    return !(/^[HWDTLR]/i.test(t) && Number(values[0]!.replace(/[^\d.]/g, '')) >= 1000);
  }
  return true;
}

const NAME_TAG = /^(?:(?:ROOM|RM|SPACE)?[-_ ]?NAME|ROOM|실명|실이름|방이름|이름|명칭|공간명)$/i;
const OTHER_TAG = /(?:^|[-_ ])(?:NO|NUM|NUMBER|ID|CODE|AREA|HEIGHT|CH|CEILING|LEVEL|SCALE|PERIMETER)$|번호|면적|높이|천장|층고|레벨|둘레/i;

const rankOf = (line: string, tag: string): number => {
  if (NAME_TAG.test(tag)) return 0;
  if (OTHER_TAG.test(tag)) return 3;
  return CODE.test(line.normalize('NFKC').replace(/\s/g, '')) ? 2 : 1;
};

interface Candidate<T> {
  t: T;
  text: string;
  rank: number;
}

/** 두 글이 같은 크기인지(1% 안) */
const level = (a: number, b: number): boolean => Math.abs(a - b) <= 0.01 * Math.max(a, b);

/** 글의 바로 위에 쌓인 글인지: 너비가 겹치고 줄 사이가 글자 높이의 1.5배 안 */
function stacked(up: NameText, on: NameText): boolean {
  const [o, x, , y] = on.corners as [Pt, Pt, Pt, Pt];
  const [w, h] = [Math.hypot(x.x - o.x, x.y - o.y), Math.hypot(y.x - o.x, y.y - o.y)];
  if (!(w > 0 && h > 0)) return false;
  const at = (q: Pt): Pt => ({ x: ((q.x - o.x) * (x.x - o.x) + (q.y - o.y) * (x.y - o.y)) / w, y: ((q.x - o.x) * (y.x - o.x) + (q.y - o.y) * (y.y - o.y)) / h });
  const own = up.corners.map(at);
  const lo = Math.min(...own.map((q) => q.y));
  return Math.min(...own.map((q) => q.x)) < w && Math.max(...own.map((q) => q.x)) > 0 && lo > h / 2 && lo < h + 1.5 * on.h;
}

/** 자리 안의 글자들에서 고른 이름. 없으면 null. mid = 자리 가운데 */
export function pickName<T extends NameText>(texts: readonly T[], mid: Pt): { text: string; from: T } | null {
  const list: Candidate<T>[] = [];
  for (const t of texts) {
    let best: Candidate<T> | null = null;
    for (const raw of t.lines) {
      if (!isRoomName(raw)) continue;
      const short = withoutArea(tidy(raw));
      const text = isRoomName(short) ? short : tidy(raw);
      const rank = rankOf(text, t.tag);
      if (!best || rank < best.rank) best = { t, text, rank };
    }
    if (best) list.push(best);
  }
  const rank = list.reduce((m, c) => Math.min(m, c.rank), Infinity);
  const first = list.filter((c) => c.rank === rank);
  const tall = first.reduce((m, c) => Math.max(m, c.t.h), 0);
  const same = first.filter((c) => level(c.t.h, tall));
  const far = (c: Candidate<T>): number => Math.hypot(c.t.c.x - mid.x, c.t.c.y - mid.y);
  let best = same.reduce<Candidate<T> | null>((m, c) => (!m || far(c) < far(m) ? c : m), null);
  // 위로 쌓인 글이 있으면 올라간다. 한 번 고른 것은 다시 보지 않는다
  const left = new Set(same);
  for (let up = best; up; ) {
    best = up;
    left.delete(up);
    const on = up.t;
    up = [...left].find((c) => stacked(c.t, on)) ?? null;
  }
  return best && { text: best.text, from: best.t };
}

/**
 * 이름표의 테두리 안에 든 글: 안쪽 도형 rings 가운데 제 안의 글들을 바짝 두른 것(글 상자보다 너비는 글자 높이의 4배, 높이는 3배 안에서 넓다)의 글만.
 * 가구나 방 안의 방에 적힌 글은 그 방의 이름이 아니다(778차)
 */
export function framedTexts<T extends NameText>(texts: readonly T[], rings: readonly (readonly Pt[])[]): T[] {
  return rings.flatMap((ring) => {
    const own = texts.filter((t) => within(ring, t.c));
    if (!own.length) return [];
    const [o, x] = own[0]!.corners as [Pt, Pt];
    const l = Math.hypot(x.x - o.x, x.y - o.y);
    if (!(l > 0)) return [];
    const [ux, uy] = [(x.x - o.x) / l, (x.y - o.y) / l];
    const size = (pts: readonly Pt[]): [number, number] => {
      const [us, vs] = [pts.map((q) => q.x * ux + q.y * uy), pts.map((q) => q.y * ux - q.x * uy)];
      const span = (v: number[]): number => v.reduce((m, q) => Math.max(m, q), -Infinity) - v.reduce((m, q) => Math.min(m, q), Infinity);
      return [span(us), span(vs)];
    };
    const [[w, h], [tw, th]] = [size(ring), size(own.flatMap((t) => t.corners))];
    const tall = own.reduce((m, t) => Math.max(m, t.h), 0);
    return w <= tw + 4 * tall && h <= th + 3 * tall ? own : [];
  });
}

export const lengthOf = (pts: readonly Pt[]): number => pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1]!.x, p.y - pts[i - 1]!.y) : 0), 0);

/** 점이 꺾은선 고리 안인지 */
export function within(ring: readonly Pt[], p: Pt): boolean {
  let on = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i]!, ring[j]!];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on;
  }
  return on;
}

// ---------------------------------------------------------------------------
// 단위와 값
// ---------------------------------------------------------------------------

/** 재는 단위: 도면의 $INSUNITS이거나 사용자가 고른 것 */
export interface RoomUnits {
  /** 1 도면 단위의 밀리미터. 단위를 모르면 null */
  mm: number | null;
  abbr: string;
  /** 도면 단위로 적는 글의 꼴 */
  draw: Pick<UnitSettings, 'lunits' | 'luprec'>;
  /** 한국어 화면이면 평을 덧붙인다 */
  pyeong: boolean;
}

/** 고를 수 있는 단위(코드). 도면의 단위가 이 밖이면 그것도 보인다 */
export const UNIT_CHOICES = [4, 5, 6, 1, 2] as const;

export const unitsOf = (u: Pick<UnitSettings, 'insunits' | 'lunits' | 'luprec'>, chosen: number | null, pyeong: boolean): RoomUnits => {
  const code = chosen ?? u.insunits;
  return { mm: INSUNITS_NAMES[code]?.mm ?? null, abbr: unitAbbr(code), draw: { lunits: u.lunits, luprec: u.luprec }, pyeong };
};

export const toM2 = (a: number, { mm }: RoomUnits): number | null => (mm === null ? null : (a * (mm / 1000)) * (mm / 1000));
export const toM = (l: number, { mm }: RoomUnits): number | null => (mm === null ? null : l * (mm / 1000));

/** 소수 둘째 자리까지. 0.1보다 작은 값은 유효 숫자 셋이 남게 */
export function rounded(v: number): string {
  const prec = v >= 0.1 || !(v > 0) ? 2 : Math.min(12, 2 - Math.floor(Math.log10(v)));
  // 10.395가 이진수로 10.39499…라 10.39로 내려 적히지 않게(798차): 면적 산출 근거의 소계와 끝자리가 달랐다
  return formatLength(v * (1 + 1e-12), { lunits: 2, luprec: prec });
}

/** 면적은 건축 · 공학 단위의 도면에서도 소수로 적는다(AREA와 같다) */
const drawnArea = (a: number, { draw }: RoomUnits): string => formatLength(a, { lunits: draw.lunits === 1 ? 1 : 2, luprec: draw.luprec });
const drawnLength = (l: number, { draw, abbr }: RoomUnits): string => formatLength(l, draw) + (abbr && draw.lunits !== 3 && draw.lunits !== 4 ? ` ${abbr}` : '');

/** 화면의 도면 단위 값: 소수의 끝에 붙은 0을 뗀다(목록의 한 줄이 짧아진다) */
const bare = (s: string): string => s.replace(/(\.\d*[1-9])0+(?=$| )|\.0+(?=$| )/, '$1');

/** 화면에 보이는 면적: 첫째가 큰 글, 나머지는 덧붙이는 글. 도면 단위 그대로의 값이 늘 함께 있다 */
export function areaTexts(a: number, u: RoomUnits): string[] {
  const m2 = toM2(a, u);
  const own = bare(drawnArea(a, u) + (u.abbr ? ` ${u.abbr}²` : ''));
  if (m2 === null) return [own];
  return [`${rounded(m2)} m²`, ...(u.pyeong ? [`${rounded(m2 / PYEONG)}평`] : []), ...(u.mm === 1000 ? [] : [own])];
}

/** 화면에 보이는 둘레 */
export function lengthTexts(l: number, u: RoomUnits): string[] {
  const m = toM(l, u);
  const own = bare(drawnLength(l, u));
  if (m === null) return [own];
  return [`${rounded(m)} m`, ...(u.mm === 1000 ? [] : [own])];
}

/** 도면에 글자로 넣는 면적: ㎡, 단위를 모르면 도면 단위 그대로 */
export function labelArea(a: number, u: RoomUnits): string {
  const m2 = toM2(a, u);
  return m2 === null ? drawnArea(a, u) + (u.abbr ? ` ${u.abbr}²` : '') : `${rounded(m2)} m²`;
}

// ---------------------------------------------------------------------------
// 줄과 합계
// ---------------------------------------------------------------------------

export interface RoomRow {
  no: number;
  name: string;
  a: number;
  per: number;
  /** 처음 고르기와 다르게 잰 것(778차) */
  note?: string;
  /** 마감 물량(787차). 문과 창을 찾지 못한 줄에는 없다 */
  fin?: RoomFinish;
  /** 면적 산출 근거에서 적은 층과 용도(807차) */
  floor?: string;
  use?: string;
}

/** 방 하나의 마감 물량: 걸레받이와 벽면적, 넣은 천장 높이, 뺀 폭들과 빼지 않은 폭들(도면 단위) */
export interface RoomFinish {
  skirt: number;
  wall: number | null;
  tall: number | null;
  door: number[];
  open: number[];
  window: number[];
  unsure: number[];
  /** 창호표에서 읽은 부호와 높이(도면 단위 — 817차) */
  told: { mark: string; h: number }[];
  /** 넣지 않은 안쪽 도형의 수 */
  loose: number;
  /** 문인지 창인지 몰라 사용자가 정한 자리들. 벽이 아니면 위의 폭에도 들어 있다 */
  said: { as: Choice; w: number }[];
  /** 둘레가 문짝이나 벽 속을 따라가 값을 믿을 수 없다 */
  odd: boolean;
}
/** 정한 것의 이름 */
export const CHOICES: Record<Choice, string> = { door: '문', window: '창문', open: '트인 데', wall: '벽(빼지 않음)' };
/** 모든 방에 함께 넣은 높이 */
export interface FinishHeights {
  door: number | null;
  window: number | null;
}

/** 합계: 적은 글이 아니라 셈한 값을 더한다 */
export const totalOf = (rows: readonly Pick<RoomRow, 'a' | 'per'>[]): { a: number; per: number } => rows.reduce((s, r) => ({ a: s.a + r.a, per: s.per + r.per }), { a: 0, per: 0 });

/** 옮기는 낱말들(표의 머리글). 도면에 넣을 때는 도면 글꼴로 그릴 수 있는 글로 */
export const SHEET_WORDS = ['방 면적표', '순번', '이름', '면적', '둘레', '합계', '비고', '벽', '벽 아님', '끊긴 선 제외', '막은 자리', '안쪽 도형 포함', '막은 벽 끝', '벽인지 모를 두 줄 사이 포함', '벽 끝 모두 막음', '벽 끝 막지 않음', '걸레받이', '벽면적', '천장 높이', '문 높이', '창 높이', '넣은 값', '문 폭', '트인 데 폭', '창 폭', '모르는 자리 폭(빼지 않음)', '넣지 않은 안쪽 도형', '정한 값', '확실하지 않음', '문', '창문', '트인 데', '벽(빼지 않음)', '층', '용도', '창호표의 높이'];
/** 마감 물량의 합: 벽면적은 낸 방들의 것만 */
export const finishTotal = (rows: readonly RoomRow[]): { skirt: number; wall: number; n: number; walls: number } =>
  rows.reduce((s, { fin }) => (fin ? { skirt: s.skirt + fin.skirt, wall: s.wall + (fin.wall ?? 0), n: s.n + 1, walls: s.walls + (fin.wall === null ? 0 : 1) } : s), { skirt: 0, wall: 0, n: 0, walls: 0 });
const sum = (v: readonly number[]): number => v.reduce((s, x) => s + x, 0);
/** 비고의 열: 적을 것이 있는 줄이 하나라도 있을 때만 */
const noteCells = (rows: readonly RoomRow[], word: (ko: string) => string): { head: string[]; of: (r?: RoomRow) => string[] } => (rows.some((r) => r.note) ? { head: [word('비고')], of: (r) => [r?.note ?? ''] } : { head: [], of: () => [] });

/** 층과 용도의 열(807차): 적은 줄이 하나라도 있는 것만 */
const useCells = (rows: readonly RoomRow[], word: (ko: string) => string): { head: string[]; of: (r?: RoomRow) => string[] } => {
  const on = ([['층', 'floor'], ['용도', 'use']] as const).filter(([, k]) => rows.some((r) => r[k]));
  return { head: on.map(([ko]) => word(ko)), of: (r) => on.map(([, k]) => r?.[k] ?? '') };
};

/** 사용자가 정한 자리들: 「정한 값: 문 0.9 m, 창문 1.2 m」 */
const saidText = ({ said }: RoomFinish, word: (ko: string) => string, long: (v: number) => string): string[] => (said.length ? [`${word('정한 값')}: ${said.map((s) => `${word(CHOICES[s.as])} ${long(s.w)}`).join(', ')}`] : []);

/** 창호표에서 읽은 높이들: 「창호표의 높이: SD1 2.1 m, AW1 1.5 m」 */
const toldText = ({ told }: RoomFinish, long: (v: number) => string): string => [...new Set(told.map((t) => `${t.mark} ${long(t.h)}`))].join(', ');

/** 도면에 넣는 표의 줄: 순번 · (층 · 용도) · 이름 · 면적 · (평) · 둘레 · (걸레받이 · 천장 높이 · 벽면적) · (비고), 끝은 합계. 넣은 높이는 머리글과 합계 줄의 비고에 넣은 값이라고 적는다 */
export function tableSheet(rows: readonly RoomRow[], u: RoomUnits, word: (ko: string) => string, heights?: FinishHeights): ExtractResult {
  const short = (v: number): string => ((m) => (m === null ? formatLength(v, u.draw) : `${rounded(m)} m`))(toM(v, u));
  const widths = (ko: string, v: readonly number[]): string[] => (v.length ? [`${word(ko)}: ${v.map(short).join(' + ')}`] : []);
  if (heights) {
    const own = (r: RoomRow): string => [r.note, ...(r.fin ? [...widths('문 폭', r.fin.door), ...widths('트인 데 폭', r.fin.open), ...widths('창 폭', r.fin.window), ...widths('모르는 자리 폭(빼지 않음)', r.fin.unsure), ...saidText(r.fin, word, short), ...(r.fin.told.length ? [`${word('창호표의 높이')}: ${toldText(r.fin, short)}`] : []), ...(r.fin.loose ? [`${word('넣지 않은 안쪽 도형')}: ${r.fin.loose}`] : []), ...(r.fin.odd ? [word('확실하지 않음')] : [])] : [])].filter(Boolean).join(' / ');
    rows = rows.map((r) => ({ ...r, note: own(r) }));
  }
  const [notes, uses] = [noteCells(rows, word), useCells(rows, word)];
  const [sq, len] = u.mm === null ? [u.abbr && `${u.abbr}²`, u.abbr] : ['m²', 'm'];
  const head = (ko: string, unit: string): string => word(ko) + (unit ? ` (${unit})` : '');
  const cells = (a: number, per: number): string[] => {
    const [m2, m] = [toM2(a, u), toM(per, u)];
    return [m2 === null ? drawnArea(a, u) : rounded(m2), ...(m2 !== null && u.pyeong ? [rounded(m2 / PYEONG)] : []), m === null ? formatLength(per, u.draw) : rounded(m)];
  };
  const { a, per } = totalOf(rows);
  /** 마감 물량의 세 칸 */
  const long = (v: number): string => ((m) => (m === null ? formatLength(v, u.draw) : rounded(m)))(toM(v, u));
  const wide = (v: number): string => ((m2) => (m2 === null ? drawnArea(v, u) : rounded(m2)))(toM2(v, u));
  const fin = (skirt?: number, tall?: number | null, wall?: number | null): string[] => (heights ? [skirt === undefined ? '' : long(skirt), tall ? long(tall) : '', wall === undefined || wall === null ? '' : wide(wall)] : []);
  const all = finishTotal(rows);
  const typed = heights ? [...(heights.door && rows.some((r) => r.fin?.door.length || r.fin?.open.length) ? [`${word('문 높이')} ${short(heights.door)}`] : []), ...(heights.window && rows.some((r) => r.fin?.window.length) ? [`${word('창 높이')} ${short(heights.window)}`] : [])] : [];
  const last = typed.length && all.walls && notes.head.length ? [`${word('넣은 값')}: ${typed.join(', ')}`] : notes.of();
  return {
    columns: [word('순번'), ...uses.head, word('이름'), head('면적', sq), ...(u.mm !== null && u.pyeong ? [head('면적', '평')] : []), head('둘레', len), ...(heights ? [head('걸레받이', len), `${word('천장 높이')} (${[word('넣은 값'), len].filter(Boolean).join(', ')})`, head('벽면적', sq)] : []), ...notes.head],
    rows: [...rows.map((r) => [String(r.no), ...uses.of(r), r.name, ...cells(r.a, r.per), ...fin(r.fin?.skirt, r.fin?.tall, r.fin?.wall), ...notes.of(r)]), ['', ...uses.of(), word('합계'), ...cells(a, per), ...fin(all.n ? all.skirt : undefined, null, all.walls ? all.wall : null), ...last]],
  };
}

export const exact = (v: number): string => String(Number(v.toPrecision(12)));

/** CSV의 줄: 도면 단위의 값과 미터의 값을 함께, 자르지 않은 수로 */
export function csvSheet(rows: readonly RoomRow[], u: RoomUnits, word: (ko: string) => string, heights?: FinishHeights): ExtractResult {
  const [notes, uses] = [noteCells(rows, word), useCells(rows, word)];
  const metric = u.mm !== null && u.mm !== 1000;
  const own = u.mm === 1000 ? 'm' : u.abbr;
  const head = (ko: string, unit: string): string => word(ko) + (unit ? ` (${unit})` : '');
  const cells = (a: number, per: number): string[] => {
    const m2 = toM2(a, u);
    return [exact(a), ...(metric ? [exact(m2!)] : []), ...(m2 !== null && u.pyeong ? [exact(m2 / PYEONG)] : []), exact(per), ...(metric ? [exact(toM(per, u)!)] : [])];
  };
  const { a, per } = totalOf(rows);
  const KINDS = [['문 폭', 'door'], ['트인 데 폭', 'open'], ['창 폭', 'window'], ['모르는 자리 폭(빼지 않음)', 'unsure']] as const;
  const typed = (ko: string): string => `${word(ko)} (${[word('넣은 값'), own].filter(Boolean).join(', ')})`;
  const finHead = heights ? [head('걸레받이', own), ...(metric ? [head('걸레받이', 'm')] : []), ...KINDS.flatMap(([ko]) => [`${word(ko)} (${word('개수')})`, head(ko, own)]), typed('천장 높이'), typed('문 높이'), typed('창 높이'), head('벽면적', own && `${own}²`), ...(metric ? [head('벽면적', 'm²')] : []), word('넣지 않은 안쪽 도형'), head('정한 값', own), word('확실하지 않음')] : [];
  const some = (v: number | null | undefined): string => (v === null || v === undefined ? '' : exact(v));
  const finCells = (f: RoomFinish | undefined): string[] =>
    !heights ? [] : !f ? finHead.map(() => '') : [exact(f.skirt), ...(metric ? [exact(toM(f.skirt, u)!)] : []), ...KINDS.flatMap(([, k]) => [String(f[k].length), exact(sum(f[k]))]), some(f.tall), some(heights.door), some(heights.window), some(f.wall), ...(metric ? [f.wall === null ? '' : exact(toM2(f.wall, u)!)] : []), String(f.loose), f.said.map((s) => `${word(CHOICES[s.as])} ${exact(s.w)}`).join(' + '), f.odd ? word('확실하지 않음') : ''];
  const fins = rows.flatMap((r) => r.fin ?? []);
  // 창호표에서 읽은 줄이 하나라도 있을 때만 있는 열
  const read = heights && fins.some((f) => f.told.length) ? [(f?: RoomFinish): string => (f ? toldText(f, exact) : '')] : [];
  const all = finishTotal(rows);
  const finLast = (): string[] => (heights && fins.length ? finCells({ skirt: all.skirt, wall: all.walls ? all.wall : null, tall: null, door: fins.flatMap((f) => f.door), open: fins.flatMap((f) => f.open), window: fins.flatMap((f) => f.window), unsure: fins.flatMap((f) => f.unsure), told: [], loose: sum(fins.map((f) => f.loose)), said: [], odd: fins.some((f) => f.odd) }) : finHead.map(() => ''));
  return {
    columns: [word('순번'), ...uses.head, word('이름'), head('면적', own && `${own}²`), ...(metric ? [head('면적', 'm²')] : []), ...(u.mm !== null && u.pyeong ? [head('면적', '평')] : []), head('둘레', own), ...(metric ? [head('둘레', 'm')] : []), ...finHead, ...read.map(() => head('창호표의 높이', own)), ...notes.head],
    rows: [...rows.map((r) => [String(r.no), ...uses.of(r), r.name, ...cells(r.a, r.per), ...finCells(r.fin), ...read.map((f) => f(r.fin)), ...notes.of(r)]), ['', ...uses.of(), word('합계'), ...cells(a, per), ...finLast(), ...read.map(() => ''), ...notes.of()]],
  };
}

// ---------------------------------------------------------------------------
// 자리
// ---------------------------------------------------------------------------

/**
 * 자리의 깊은 안쪽 점들(깊은 것부터). 벽을 조금 옮겨도 그 방 안에 남는 점으로 다시 재고, 글자도 거기에 놓는다.
 * 상자를 11 × 11로 나눈 칸의 가운데를 본다(네모난 방이면 한가운데가 든다)
 */
export function deepPoints(rings: readonly (readonly Pt[])[], box: Box, inside: (p: Pt) => boolean): { p: Pt; d: number }[] {
  const N = 11;
  const [w, h] = [box.maxX - box.minX, box.maxY - box.minY];
  const out: { p: Pt; d: number }[] = [];
  for (let i = 0; i < N * N; i++) {
    const p = { x: box.minX + (w * ((i % N) + 0.5)) / N, y: box.minY + (h * (Math.floor(i / N) + 0.5)) / N };
    if (!inside(p)) continue;
    let d = Infinity;
    for (const ring of rings)
      for (let k = 0, j = ring.length - 1; k < ring.length; j = k++) {
        const [a, b] = [ring[j]!, ring[k]!];
        const [vx, vy, ux, uy] = [b.x - a.x, b.y - a.y, p.x - a.x, p.y - a.y];
        const l2 = vx * vx + vy * vy;
        const t = l2 > 0 ? Math.min(1, Math.max(0, (ux * vx + uy * vy) / l2)) : 0;
        d = Math.min(d, Math.hypot(ux - vx * t, uy - vy * t));
      }
    out.push({ p, d });
  }
  return out.sort((q, r) => r.d - q.d);
}

/** 앞 줄과 같은 자리를 재는 줄: 앞 줄의 차례, 없으면 -1. 상자의 구석을 반 칸 어긋난 두 격자에 담아 이웃만 견준다 */
export function twinsOf(list: readonly (Pick<RoomRow, 'a'> & { box: Box })[]): number[] {
  const size = list.reduce((m, { box: b }) => Math.max(m, b.maxX - b.minX, b.maxY - b.minY, Math.abs(b.minX) * 1e-4, Math.abs(b.minY) * 1e-4), 0);
  const cell = size * 1e-5 || 1;
  const near = (p: number, q: number): boolean => Math.abs(p - q) <= cell / 100;
  const bins = new Map<string, number[]>();
  return list.map(({ a, box: b }, i) => {
    let twin = -1;
    for (const [sx, sy] of [[0, 0], [0.5, 0], [0, 0.5], [0.5, 0.5]] as const) {
      const key = `${sx} ${sy} ${Math.floor(b.minX / cell + sx)} ${Math.floor(b.minY / cell + sy)}`;
      const bin = bins.get(key);
      if (!bin) {
        bins.set(key, [i]);
        continue;
      }
      const j = bin.find((k) => {
        const o = list[k]!;
        return near(o.box.minX, b.minX) && near(o.box.minY, b.minY) && near(o.box.maxX, b.maxX) && near(o.box.maxY, b.maxY) && Math.abs(o.a - a) <= 1e-9 * a;
      });
      if (j === undefined) bin.push(i);
      else if (twin < 0 || j < twin) twin = j;
    }
    return twin;
  });
}
