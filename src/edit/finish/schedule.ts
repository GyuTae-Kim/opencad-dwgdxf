/**
 * 실내재료마감표 읽기(방 면적표의 마감 물량 — 816차): 표 객체와 선으로 그린 표에서 방마다의 바닥 · 걸레받이 · 벽 · 천장 재료. AutoCAD에 같은 기능이 없어 모두 정한 것이다
 *  - 머리글로 안다: 실명 · 실번호와 바닥 · 걸레받이 · 벽 · 천장. 머리글이 위에 있는 표와 왼쪽에 있는 표가 같은 셈이다(왼쪽 것은 뒤집어 읽는다)
 *  - 머리글이 두 겹(바닥 → 바탕 | 마감)이면 마감만 읽는다. 높이와 두께의 칸은 재료가 아니다
 *  - 합친 칸은 걸친 방 모두의 것이다. 「〃」와 「상동」은 바로 위의 것이다
 *  - 한 방의 한 자리에 재료의 칸이 둘이면(벽의 위아래, 줄을 나눈 것) 어디까지가 어느 것인지 모르므로 고르지 않는다
 * 일의 양: 표의 칸의 수 × 그 표의 머리글과 방의 수
 */
import { type Rect, Plane, type Word } from '../batch/titleplane';
import { type RawCell, over, tablesOf } from '../frame/schedule';

/** 바닥 · 걸레받이 · 벽 · 천장 */
export const PLACES = ['floor', 'base', 'wall', 'ceiling'] as const;
export type Place = (typeof PLACES)[number];
type Role = Place | 'room' | 'no' | 'under' | 'over' | 'size' | 'note';
/** 재료의 이름, two = 칸이 둘이라 고르지 못함, null = 적지 않음 */
export type Stuff = { name: string } | 'two' | null;
export interface FinishRow {
  /** 실번호들과 실명들(견줄 꼴) */
  nos: string[];
  names: string[];
  of: Record<Place, Stuff>;
}

const flat = (s: string): string => s.normalize('NFKC').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, ' ').trim();
/** 이름을 견줄 꼴: 띄어쓰기와 대소문자를 가리지 않는다 */
export const roomKey = (s: string): string => flat(s).toUpperCase().replace(/[\s·.,-]+/g, '');
const ROLES: readonly (readonly [Role, RegExp])[] = [
  ['no', /^(?:실\s?번호?|방\s?번호|번\s?호|ROOM\s?(?:NO|NUMBER|#)\.?|NO\.?|(?:室|部屋|房间|房間)\s?(?:番号|编号|編號|号)|番号|编号)$/i],
  ['room', /^(?:실\s?명|실\s?이름|방\s?이름|공간\s?명?|실|구\s?분|ROOM(?:\s?NAMES?)?|SPACE|室\s?名|部屋名|房间名?称?|房間名?稱?|名称)$/i],
  ['base', /^(?:걸레\s?받이|굽도리|BASE(?:\s?BOARD)?|SKIRTING(?:\s?BOARD)?|巾\s?木|幅\s?木|踢\s?脚(?:线|板)?)$/i],
  ['floor', /^(?:바\s?닥(?:재)?|FLOOR(?:ING)?|床|地\s?面|楼\s?地\s?面|地坪)$/i],
  ['wall', /^(?:벽\s?체?|내\s?벽|벽\s?면|WALLS?|壁|内\s?壁|墙\s?面?|内\s?墙(?:面)?)$/i],
  ['ceiling', /^(?:천\s?[장정]|반\s?자|CEILING|CLG\.?|天\s?井|天\s?花(?:板)?|顶\s?棚|吊\s?顶)$/i],
  ['under', /^(?:바\s?탕|하\s?지|밑\s?바탕|SUB\s?STRATE|BACKING|BACKUP|下\s?地|基\s?层)$/i],
  ['over', /^(?:마\s?감(?:재|재료)?|재\s?료|FINISH(?:ES)?|MATERIAL|仕\s?上(?:げ)?|材\s?料|面\s?层)$/i],
  ['size', /^(?:높\s?이|두\s?께|규\s?격|H|T|THK|HEIGHT|SIZE|천\s?[장정]\s?고|반\s?자\s?높이|C\.?H\.?|高\s?さ?|天井高|厚\s?(?:さ|度)?|高度|净高)(?:\s?\(\s?(?:mm|m)\s?\))?$/i],
  ['note', /^(?:비\s?고|REMARKS?|NOTES?|備\s?考|备\s?注|층|FL|階|层)$/i],
];
const roleOf = (text: string): Role | null => ((t) => ROLES.find(([, re]) => re.test(t))?.[0] ?? null)(flat(text));
const isPlace = (r: Role | null): r is Place => (PLACES as readonly (Role | null)[]).includes(r);
/** 바로 위의 것과 같다는 글 */
const DITTO = /^(?:["\u3003\u2033\u201d]|''|상\s?동|위와\s?같음|DITTO|DO\.|同\s?上)$/i;
const NONE = /^(?:[-\u00d7xX/\s]+|없\s?음|N\/?A|無|无)$/;
/** 방 칸의 글: 쉼표나 줄로 나눈 여럿 */
const keysOf = (text: string): string[] => [...new Set(text.split(/[\n,;/]+|\s\u00b7\s/).map(roomKey).filter(Boolean))];
/** 재료의 글. 줄이 바뀐 것은 이은 한 이름이다 */
const stuffOf = (text: string): string => flat(text.replace(/\n+/g, ' '));

interface Cell {
  r: Rect;
  text: string;
  h: number;
  role: Role | null;
}

/** 마감표들의 줄 */
export function readFinishes(words: readonly Word[], segs: Float64Array): FinishRow[] {
  const turns: number[] = [];
  for (const w of words) if (isPlace(roleOf(w.text)) && !turns.some((t) => Math.abs(Math.sin(t - w.dir)) < 0.02 && Math.cos(t - w.dir) > 0)) turns.push(w.dir);
  const out: FinishRow[] = [];
  const done = new Set<string>();
  for (const turn of turns)
    for (const raw of tablesOf(new Plane(words, segs, turn), (t) => isPlace(roleOf(t)))) {
      const id = [...new Set(raw.flatMap((c) => c.seats.map((s) => s.w.at)))].sort().join();
      if (done.has(id)) continue;
      done.add(id);
      out.push(...readTable(raw));
    }
  return out;
}

function readTable(raw: readonly RawCell[]): FinishRow[] {
  const cells = raw.map((c): Cell => ({ r: c.r, text: c.text, h: c.h, role: roleOf(c.text) }));
  const heads = cells.filter((c) => isPlace(c.role));
  if (new Set(heads.map((c) => c.role)).size < 2 || !cells.some((c) => c.role === 'room' || c.role === 'no')) return [];
  // 머리글이 옆으로 늘어섰으면 방이 아래로 이어지는 표, 아래로 늘어섰으면 뒤집어 같은 꼴로
  const [a, b] = [heads[0]!, heads.find((c) => c.role !== heads[0]!.role)!];
  return over(a.r[1], a.r[3], b.r[1], b.r[3]) ? rowsOf(cells) : rowsOf(cells.map((c) => ({ ...c, r: [-c.r[3], -c.r[2], -c.r[1], -c.r[0]] as Rect })));
}

/** 머리글이 위에 있는 표 */
function rowsOf(cells: readonly Cell[]): FinishRow[] {
  const heads = cells.filter((c) => c.role);
  const slack = 0.5 * cells[0]!.h;
  /** 그 칸의 위에 있는 머리글들. 가까운 것부터, 값의 칸을 건너지 않는다 */
  const above = (c: Cell): Cell[] => heads.filter((x) => x !== c && x.r[1] >= c.r[3] - slack && over(x.r[0], x.r[2], c.r[0], c.r[2])).sort((x, y) => x.r[1] - y.r[1]);
  const kinds = new Map(cells.map((c) => [c, above(c)]));
  const top = heads.filter((c) => isPlace(c.role)).reduce((m, c) => Math.min(m, c.r[1]), Infinity);
  /** 값의 칸: 머리글의 줄보다 아래. 「벽」이라고 적은 재료는 없으므로 그 밖의 칸은 머리글이다 */
  const values = cells.filter((c) => c.r[3] <= top + slack && !['under', 'over', 'size'].includes(c.role ?? '') && !isPlace(c.role));
  const under = (role: Role): Cell[] => values.filter((c) => ((l) => l.some((x) => x.role === role) && !l.some((x) => isPlace(x.role)))(kinds.get(c)!));
  const [rooms, nos] = [under('room'), under('no')];
  const column = (place: Place): Cell[] => {
    const own = values.filter((c) => kinds.get(c)!.some((x) => x.role === place) && !kinds.get(c)!.some((x) => x.role === 'size'));
    const over = own.filter((c) => kinds.get(c)!.some((x) => x.role === 'over'));
    // 「바탕 | 마감」이면 마감만. 바탕만 적은 표는 재료를 모른다
    return over.length ? over : own.filter((c) => !kinds.get(c)!.some((x) => x.role === 'under'));
  };
  const columns = Object.fromEntries(PLACES.map((p) => [p, column(p)])) as Record<Place, Cell[]>;
  const textOf = (c: Cell, list: readonly Cell[]): string | null => {
    let at: Cell | undefined = c;
    for (let i = 0; at && DITTO.test(flat(at.text)) && i <= list.length; i++) {
      const here: Cell = at;
      at = list.filter((x) => x.r[1] >= here.r[3] - slack && over(x.r[0], x.r[2], here.r[0], here.r[2])).sort((x, y) => x.r[1] - y.r[1])[0];
    }
    return at ? stuffOf(at.text) : null;
  };
  const side = (p: Cell, q: Cell): boolean => over(p.r[1], p.r[3], q.r[1], q.r[3]);
  // 방 하나 = 실명 칸이나, 실명이 없으면 실번호 칸. 한 칸에 이름이 여럿이면 함께
  const main = [...(rooms.length ? rooms : nos)].sort((x, y) => y.r[3] - x.r[3]);
  const out: FinishRow[] = [];
  for (const c of main) {
    const mates = !rooms.length ? [c] : nos.filter((x) => side(x, c));
    // 여러 방을 합친 실명 칸(「객실」)에 번호가 줄마다 있으면 번호마다 한 줄이다
    for (const part of mates.length > 1 ? mates : [null]) {
      const row = part ?? c;
      const of = Object.fromEntries(PLACES.map((p): [Place, Stuff] => {
        const list = [...new Set(columns[p].filter((x) => side(x, row)).map((x) => textOf(x, columns[p])))];
        const said = list.filter((t): t is string => t !== null && !NONE.test(t));
        return [p, list.length > 1 ? 'two' : said[0] ? { name: said[0] } : null];
      })) as Record<Place, Stuff>;
      if (PLACES.some((p) => of[p])) out.push({ nos: (part ? [part] : mates).flatMap((x) => keysOf(x.text)), names: !rooms.length ? [] : keysOf(c.text), of });
    }
  }
  return out;
}

// --- 방과 맞추기 ------------------------------------------------------------------------------

/** 물량을 셀 방 하나. words = 방 안에 적힌 글들(번호를 찾는다) */
export interface RoomQty {
  no: number;
  name: string;
  words: readonly string[];
  /** 부위마다의 양. 셈하지 못했으면 null */
  of: Record<Place, number | null>;
  /** 문인지 창인지 모르는 데가 있거나 둘레가 확실하지 않다 */
  loose: boolean;
}
/** none 표에 없음, twins 이름이 같은 방이 둘, both 표에 같은 것이 둘이고 재료가 다름, clash 방의 번호와 이름이 다른 줄의 것 */
export type Miss = 'none' | 'twins' | 'both' | 'clash';
export interface StuffSum {
  place: Place;
  name: string;
  sum: number;
  rooms: number[];
  /** 양을 셈하지 못해 넣지 못한 방들 */
  dark: number[];
  /** 확실하지 않은 값이 든 방들 */
  loose: number[];
}
export interface StuffSums {
  rows: StuffSum[];
  missed: { no: number; name: string; why: Miss }[];
  /** 재료를 적지 않았거나 칸이 둘이라 고르지 못한 자리 */
  blank: { no: number; name: string; place: Place; two: boolean }[];
  /** 표에 있는데 목록에 없는 방의 수 */
  unused: number;
}
const same = (a: Stuff, b: Stuff): boolean => (a && b && a !== 'two' && b !== 'two' ? roomKey(a.name) === roomKey(b.name) : a === b);

/** 방마다 마감표의 줄을 찾아 재료마다 더한다. 번호로 먼저, 없으면 이름으로. share = 이름이 같은 방들에 같은 재료를 쓴다 */
export function sumStuff(rooms: readonly RoomQty[], table: readonly FinishRow[], share = false): StuffSums {
  const out: StuffSums = { rows: [], missed: [], blank: [], unused: 0 };
  const used = new Set<FinishRow>();
  const names = new Map<string, number>();
  for (const r of rooms) ((k) => names.set(k, (names.get(k) ?? 0) + 1))(roomKey(r.name));
  const list = new Map<string, StuffSum>();
  for (const r of rooms) {
    const words = new Set([r.name, ...r.words].flatMap((w) => [roomKey(w), ...w.split(/[\s(),/]+/).map(roomKey)]).filter(Boolean));
    const key = roomKey(r.name);
    const byName = key ? table.filter((t) => t.names.includes(key)) : [];
    // 한두 자리 수는 방 안의 다른 글(창의 번호)일 수도 있다: 이름까지 맞거나 표에 이름이 없을 때만 번호로 본다
    const byNo = table.filter((t) => t.nos.some((n) => words.has(n) && (n.length > 2 || !t.names.length || t.names.includes(key))));
    const one = (l: readonly FinishRow[]): FinishRow | undefined => (l.length && l.every((t) => PLACES.every((p) => same(t.of[p], l[0]!.of[p]))) ? l[0] : undefined);
    // 번호가 맞는 줄이 여럿이면 이름까지 맞는 것
    const no = one(byNo) ?? one(byNo.filter((t) => t.names.includes(key)));
    const miss = (why: Miss): void => void out.missed.push({ no: r.no, name: r.name, why });
    for (const t of [...byNo, ...byName]) used.add(t);
    let row = no;
    if (no && byName.length && !byName.includes(no)) {
      miss('clash');
      continue;
    }
    if (!row) {
      if (!byName.length) {
        miss(byNo.length ? 'both' : 'none');
        continue;
      }
      row = one(byName);
      if (!row) {
        miss('both');
        continue;
      }
      if (names.get(key)! > 1 && !share) {
        miss('twins');
        continue;
      }
    }
    for (const place of PLACES) {
      const stuff = row.of[place];
      if (!stuff || stuff === 'two') {
        out.blank.push({ no: r.no, name: r.name, place, two: stuff === 'two' });
        continue;
      }
      const id = `${place}|${roomKey(stuff.name)}`;
      let s = list.get(id);
      if (!s) list.set(id, (s = { place, name: stuff.name, sum: 0, rooms: [], dark: [], loose: [] }));
      const v = r.of[place];
      if (v === null) s.dark.push(r.no);
      else {
        s.sum += v;
        s.rooms.push(r.no);
        if (r.loose && (place === 'base' || place === 'wall')) s.loose.push(r.no);
      }
    }
  }
  out.rows = [...list.values()].sort((a, b) => PLACES.indexOf(a.place) - PLACES.indexOf(b.place));
  out.unused = table.filter((t) => !used.has(t)).length;
  return out;
}
