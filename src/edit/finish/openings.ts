/**
 * 문과 창의 높이를 창호표에서 읽기(벽 물량 WALLQTY와 방 면적표의 마감 물량 — 817차). 표와 부호는 여러 도면 점검(check/crossread.ts)이 읽은 것을 쓴다. 화면을 모른다. AutoCAD에 같은 기능이 없어 모두 정한 것이다
 *  - 높이: 부호의 열과 크기(폭 × 높이)나 높이의 열이 있는 표에서. 창대의 높이와 유리의 두께는 높이가 아니다. 한 부호의 줄이 둘이고 크기가 다르면 쓰지 않는다
 *  - 자리: 창호표에 있는 부호를 평면에서 찾아, 폭이 표와 맞는 가장 가까운 자리 하나에. 부호가 어느 자리의 것인지 둘 사이에서 정해지지 않으면 쓰지 않는다
 *  - 창대의 높이의 열이 있으면 함께 읽는다(전개도 — 819차). 창대만 다른 두 줄은 높이는 쓰고 창대는 쓰지 않는다
 *  - 읽지 못한 자리는 넣은 높이를 따르고, 몇 곳인지 말한다
 * 일의 양: 부호의 수 × 그 도면의 문과 창의 수
 */
import type { Vec2 } from '../../core/model';
import { parseLength } from '../../core/units';
import type { CrossFacts, TableFact } from '../check/crossread';
import { marksIn, tagNames } from '../check/crosswords';
import { far, mid, toSeg } from '../runs/plane';

/** mm. 폭을 적지 않은 표면 w가 null */
export interface OpeningSize {
  w: number | null;
  h: number;
  /** 바닥에서 창대까지. 적지 않았으면 없다 */
  sill?: number;
}
export interface Openings {
  /** 부호의 견주는 꼴마다. 줄이 둘이고 크기가 다르면 null */
  sizes: ReadonlyMap<string, OpeningSize | null>;
  /** 평면의 부호들(표와 범례 안의 것은 빼고) */
  tags: readonly { space: string; c: Vec2; r: number; keys: readonly string[] }[];
}
const flat = (s: string): string => s.normalize('NFKC').replace(/\s+/g, ' ').trim();
type Col = 'size' | 'swap' | 'w' | 'h';
/** 머리글이 크기의 어느 것인지 */
function colOf(text: string): Col | null {
  const s = flat(text).toUpperCase();
  if (/창\s?대|SILL|문\s?턱|유\s?리|GLASS|GLAZ|두\s?께|THK|설\s?치|바\s?닥|천\s?[장정]|腰|窓台|窗台/.test(s)) return null;
  if (/(?:^|[^A-Z])H(?:EIGHT)?\s?[X\u00d7*]\s?W(?:IDTH)?(?:[^A-Z]|$)|높\s?이\s?[X\u00d7*]\s?폭/.test(s)) return 'swap';
  if (/(?:^|[^A-Z])W(?:IDTH)?\s?[X\u00d7*]\s?H(?:EIGHT)?(?:[^A-Z]|$)|(?:폭|너비|가로)\s?[X\u00d7*]\s?(?:높이|세로)/.test(s)) return 'size';
  if (/(?:^|[\s(])(?:폭|너비|가로|W|WIDTH|幅|宽|宽度|寬|BREITE)\)?(?:\s?\((?:MM|M|CM)\))?$/.test(s)) return 'w';
  if (/(?:^|[\s(])(?:높이|세로|H|HEIGHT|高|高さ|高度|HÖHE)\)?(?:\s?\((?:MM|M|CM)\))?$/.test(s)) return 'h';
  return /규\s?격|크\s?기|치\s?수|사이즈|SIZE|DIMENSION|寸\s?法|尺\s?寸|洞\s?口|GRÖSSE/.test(s) ? 'size' : null;
}
const isSill = (text: string): boolean => /창\s?대|\bSILL|腰\s?高|窓台|窗台|설\s?치\s?높\s?이/i.test(flat(text));
/** 창대의 칸: 「900」 「FL+900」. k = 단위를 적지 않은 높이를 mm로 맞춘 배 */
function sillIn(text: string, k: number): number | null {
  const t = flat(text.replace(/\n/g, ' ')).replace(/^\(?(?:F\.?F?\.?L\.?|S\.?L\.?)\s?\+?\s?/i, '').replace(/\)$/, '');
  const v = lengthIn(t);
  const mm = v === null ? null : /[a-z'"\u2032\u2033]/i.test(t) ? v : v * k;
  return mm !== null && (mm === 0 || (mm >= 50 && mm <= 5000)) ? mm : null;
}
/** 벽에 난 구멍의 크기라고 말하는 머리글. 틀이나 문짝의 크기와 함께 있으면 이것을 쓴다 */
const isRough = (text: string): boolean => /개\s?구|OPENING|R\.?\s?O\.?(?:$|\W)|洞\s?口|開\s?口/i.test(flat(text));
/** 수 하나를 mm로. feet = 피트와 인치의 부호가 있는 글 */
export function lengthIn(s: string): number | null {
  const t = flat(s).replace(/^[WH]\s?[:=]?\s?/i, '').replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1').trim();
  if (/['"]/.test(t.replace(/[\u2019\u2032]/g, "'").replace(/[\u201d\u2033]/g, '"'))) return ((v) => (v ? v * 25.4 : null))(parseLength(t.replace(/[\u2019\u2032]/g, "'").replace(/[\u201d\u2033]/g, '"').replace(/'\s?-\s?/g, "'")));
  const m = /^(\d{1,5}(?:\.\d{1,4})?)\s?(mm|cm|m)?$/i.exec(t);
  return m ? Number(m[1]) * ({ cm: 10, m: 1000 }[(m[2] ?? '').toLowerCase()] ?? 1) : null;
}
/** 단위를 적지 않은 수를 표의 수들로 mm에 맞춘다: 0.9 × 2.1은 m, 90 × 210은 cm(인치 도면이면 인치) */
function scaled(w: number | null, h: number, inch: boolean): OpeningSize | null {
  const top = Math.max(w ?? 0, h);
  const k = top < 12 ? 1000 : top < 400 ? (inch ? 25.4 : Math.min(w ?? h, h) < 250 ? 10 : NaN) : 1;
  const out = { w: w === null ? null : w * k, h: h * k };
  return out.h >= 200 && out.h <= 15_000 && (out.w === null || (out.w >= 200 && out.w <= 30_000)) ? out : null;
}
function sizeText(text: string, col: Col): { w: number | null; h: number | null } | null {
  // 여러 줄이면 크기가 든 줄 하나만
  const pairs = text.split('\n').flatMap((l) => ((p) => (p.length === 2 ? [p.map(lengthIn)] : []))(flat(l).replace(/\((?:W|H|MM|폭|높이)\)/gi, '').split(/\s?[xX\u00d7*]\s?/)));
  const good = pairs.filter((p): p is [number, number] => p.every((v) => v !== null && v > 0));
  if (col === 'w' || col === 'h') return ((v) => (v ? (col === 'w' ? { w: v, h: null } : { w: null, h: v }) : null))(lengthIn(text.replace(/\n/g, ' ')));
  if (new Set(good.map((p) => p.join())).size !== 1) return null;
  const [a, b] = good[0]!;
  return col === 'swap' ? { w: b, h: a } : { w: a, h: b };
}

/** 창호표들에서 부호마다의 크기 */
export function sizesIn(tables: readonly TableFact[], inch: boolean): Map<string, OpeningSize | null> {
  const out = new Map<string, OpeningSize | null>();
  for (const t of tables) {
    const cols = t.heads.map((h) => colOf(h.text));
    const key = t.heads.findIndex((h) => h.role === 'mark');
    const at = key >= 0 ? key : t.heads.findIndex((h) => h.role === 'no');
    const rough = t.heads.some((h, i) => cols[i] && isRough(h.text));
    const own = cols.flatMap((c, i) => (c && (!rough || isRough(t.heads[i]!.text)) ? [{ c, i }] : []));
    if (at < 0 || !own.some(({ c }) => c !== 'w')) continue;
    const sills = t.heads.flatMap((h, i) => (isSill(h.text) ? [i] : []));
    for (const row of t.rows) {
      // 수뿐인 짧은 것은 순번이거나 축의 이름과 같다
      const marks = marksIn(row[at]?.text ?? '').filter((m) => /\p{L}/u.test(m) || (key >= 0 && m.length > 2));
      if (!marks.length) continue;
      const got = own.flatMap(({ c, i }) => ((x) => (x ? [x] : []))(row[i]?.text ? sizeText(row[i]!.text, c) : null));
      const pick = (k: 'w' | 'h'): number | null | undefined => ((l) => (l.length > 1 && l.some((v) => Math.abs(v - l[0]!) > 0.5) ? undefined : (l[0] ?? null)))(got.flatMap((x) => (x[k] === null ? [] : [x[k]!])));
      const [w, h] = [pick('w'), pick('h')];
      if (h === null) continue;
      const size = w === undefined || h === undefined ? null : scaled(w, h, inch);
      const sill = size && h && sills.length === 1 && row[sills[0]!]?.text ? sillIn(row[sills[0]!]!.text, size.h / h) : null;
      const full = size && sill !== null ? { ...size, sill } : size;
      for (const m of marks) {
        const had = out.get(m);
        if (!out.has(m)) out.set(m, full);
        else if (!(had && size && Math.abs(had.h - size.h) < 0.5 && Math.abs((had.w ?? 0) - (size.w ?? 0)) < 0.5)) out.set(m, null);
        // 창대만 다르거나 한쪽에만 적었으면 높이만 쓴다
        else if (had.sill !== full!.sill) out.set(m, size);
      }
    }
  }
  return out;
}
export function openingsOf(facts: Pick<CrossFacts, 'tables' | 'tags'>, inch: boolean): Openings {
  const sizes = sizesIn(facts.tables, inch);
  const tags = facts.tags.flatMap((t) => (t.in || t.vague ? [] : ((keys) => (keys.length ? [{ space: t.space, c: t.c, r: t.r, keys }] : []))(t.parts.length > 2 ? [] : tagNames(t.parts))));
  return { sizes, tags };
}

/** 도면의 문이나 창 하나: 두 끝(도면 좌표)과 폭(mm) */
export interface Spot {
  a: Vec2;
  b: Vec2;
  w: number;
}
export interface Told {
  mark: string;
  h: number;
  /** 부호의 끝 글자가 말하는 갈래: SD1은 문, AW1은 창 */
  says: 'door' | 'window' | null;
}
/** 부호의 원에서 자리까지 이만큼(mm), 폭이 표와 다른 것은 이만큼까지 */
const [REACH, SLACK] = [1500, 120];
const saysOf = (key: string): Told['says'] => ((m) => (m ? (m[1] === 'D' ? 'door' : 'window') : null))(/^(?:\d+)?[A-Z]{0,3}([DW])\d*[A-Z]?(?:-\d+)?$/.exec(key));

/** 자리마다 창호표의 높이. 정해지지 않으면 null. mm = 도면 단위 하나의 mm */
export function heightsAt(spots: readonly Spot[], { sizes, tags }: Openings, space: string, mm: number): (Told | null)[] {
  // 벽의 두 면에서 저마다 찾은 같은 문은 한 자리다
  const own: Spot[] = [];
  const of = spots.map((s) => {
    const had = own.findIndex((o) => far(mid(o.a, o.b), mid(s.a, s.b)) * mm < Math.min(700, 0.8 * Math.max(o.w, s.w)) && Math.abs(o.w - s.w) <= 150);
    return had >= 0 ? had : own.push(s) - 1;
  });
  const list = tags.flatMap((t) => {
    if (t.space !== space) return [];
    const key = t.keys.find((k) => sizes.has(k));
    const size = key ? sizes.get(key) : null;
    return key && size ? [{ t, key, size }] : [];
  });
  const gap = (i: number, k: number): number => Math.max(0, toSeg(list[i]!.t.c, own[k]!.a, own[k]!.b).d - list[i]!.t.r) * mm;
  const fits = (i: number, k: number): boolean => ((w) => w === null || Math.abs(w - own[k]!.w) <= Math.max(SLACK, 0.08 * w))(list[i]!.size.w);
  const pairs = list.flatMap((_, i) => own.flatMap((_, k) => ((d) => (d <= REACH && fits(i, k) ? [{ i, k, d }] : []))(gap(i, k)))).sort((p, q) => p.d - q.d);
  const [byTag, bySpot] = [new Map<number, number>(), new Map<number, number>()];
  for (const { i, k } of pairs) if (!byTag.has(i) && !bySpot.has(k)) (byTag.set(i, k), bySpot.set(k, i));
  /** 다른 짝도 거의 같이 가까우면 어느 것인지 모른다 */
  const close = (d: number, than: number): boolean => d < 1.25 * than + 150;
  const sure = (k: number, i: number): boolean => {
    const d = gap(i, k);
    return !pairs.some((p) => {
      if (p.i === i && p.k !== k) {
        const j = bySpot.get(p.k);
        // 남는 자리가 하나 더 있거나, 두 짝을 바꿔도 거리가 비슷하고 높이가 다르다
        if (j === undefined) return close(p.d, d);
        return Math.abs(list[j]!.size.h - list[i]!.size.h) > 0.5 && fits(j, k) && close(p.d + gap(j, k), d + gap(j, p.k));
      }
      return p.k === k && p.i !== i && !byTag.has(p.i) && Math.abs(list[p.i]!.size.h - list[i]!.size.h) > 0.5 && close(p.d, d);
    });
  };
  const told = own.map((_, k): Told | null => ((i) => (i !== undefined && sure(k, i) ? { mark: list[i]!.key, h: list[i]!.size.h, says: saysOf(list[i]!.key) } : null))(bySpot.get(k)));
  return of.map((k) => told[k]!);
}
