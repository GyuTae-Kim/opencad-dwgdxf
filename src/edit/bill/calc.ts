/**
 * 물량을 한 장의 내역서로(BILLQTY — 818차): 여러 기능이 센 물량을 품목(이름 · 규격 · 단위)마다 모으고, 할증과 단가를 곱해 공종의 소계와 합계를 낸다. 화면을 모른다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 물량은 다시 셈하지 않는다: 저마다의 표에 적힌 자릿수의 수를 그대로 더한다
 *  - 돈과 수량은 정수(BigInt)로만 셈한다. 소수의 끝자리로 1원이 달라지지 않게
 *  - 수량 = 물량의 합 × (1 + 할증)을 고른 자릿수로 한 번 끝맺은 것, 금액 = 그 수량 × 단가를 고른 끝수로 끝맺은 것, 소계와 합계 = 끝맺은 금액의 합. 표에 보이는 수로 다시 셈해도 같다
 *  - 단가나 할증을 짐작하지 않는다. 단가가 없는 줄은 금액을 비우고 합에 넣지 않으며 몇 줄인지 답한다. 물량을 모르는 것(null)도 같다
 *  - 단가의 단위가 품목과 다르면 kg과 t만 바꿔 곱한다. 나머지는 맞지 않는 단가다
 * 일의 양: 물량의 수 + 단가의 수 + 품목마다 이름이 같은 단가
 */
import type { Piece } from '../zone/cut';

export type Trade = 'earth' | 'rc' | 'steel' | 'masonry' | 'wall' | 'roof' | 'coat' | 'site' | 'finish' | 'pipe';
/** 공종의 처음 차례와 이름 */
export const TRADES: Record<Trade, string> = { earth: '토공사', rc: '철근콘크리트공사', steel: '철골공사', masonry: '조적공사', wall: '벽체공사', roof: '지붕공사', coat: '방수 · 단열 · 미장공사', site: '포장공사', finish: '마감공사', pipe: '배관 · 배선공사' };
export type Unit = 'm³' | 'm²' | 'm' | 'kg' | 't' | '장' | '개';

/** 한 기능이 도면 하나에서 센 물량 하나 */
export interface Take {
  /** 도면의 차례 */
  doc: number;
  /** 기능의 이름표와, 그 기능의 줄 */
  src: string;
  row: string;
  /** 그 줄의 보이는 이름 */
  label: string;
  trade: Trade;
  /** 품목. named = 도면의 글이라 화면의 언어로 옮기지 않는다 */
  name: string;
  spec: string;
  /** 바르는 것(829차)은 사람이 넣은 단위다: L · 포대 */
  unit: Unit | (string & {});
  named?: boolean;
  /** 천분의 일까지의 수. 모르면 null */
  qty: number | null;
  /** 이보다 많다: 세지 못한 것이 있다. miss = 그 수 */
  least?: boolean;
  miss?: number;
  /** 이미 든 할증(%) */
  had?: number;
  /** 그 물량이 놓인 자리들: 구역마다 나눌 때만 묻는다(832차). 없으면 나눌 수 없는 물량이다 */
  on?: () => Piece[];
  /** 온 합에서만 뜻이 있다: 자른 조각을 다시 쓰거나 여유를 더해 올린 장수 */
  rough?: boolean;
}
/** 단가표의 한 줄. p = 재료 · 노무 · 경비, one = 나누지 않은 단가. 글은 십진수 */
export interface Price {
  name: string;
  spec: string;
  unit: string;
  p: [string | null, string | null, string | null];
  one: string | null;
  waste: string | null;
}
/** 품목마다 사람이 고친 것 */
export interface Own {
  name?: string;
  spec?: string;
  trade?: string;
  waste?: string;
  p?: [string | null, string | null, string | null];
  one?: string | null;
  /** 단가를 넣을 때 그 줄에 보이던 단위: t로 보이던 줄에 넣은 단가는 t의 것이다 */
  unit?: string;
}
export type Tail = 'near' | 'down' | 'up';
export interface BillOpts {
  /** 단가를 재료 · 노무 · 경비로 나눈다 */
  split: boolean;
  /** 수량의 소수 자릿수, 돈의 끝수(1 = 원 단위, 0.01, 10 …)와 끝맺는 법 */
  places: number;
  step: string;
  tail: Tail;
  own: Record<string, Own>;
  /** 공종의 차례와 고친 이름. 빠진 것은 처음 차례로 뒤에 */
  trades: { id: string; name: string }[];
}

export interface Dec {
  n: bigint;
  /** 소수 자릿수 */
  p: number;
}
/** 십진수의 글을 정수와 자릿수로. 수가 아니면 null */
export function dec(s: string): Dec | null {
  const m = /^(\d{1,15})(?:\.(\d{1,6}))?$/.exec(s);
  return m ? { n: BigInt(m[1]! + (m[2] ?? '')), p: m[2]?.length ?? 0 } : null;
}
const ten = (p: number): bigint => 10n ** BigInt(p);
/** a / b를 정수로 끝맺는다(둘 다 0 이상) */
const ended = (a: bigint, b: bigint, tail: Tail): bigint => (tail === 'down' ? a / b : tail === 'up' ? (a + b - 1n) / b : (2n * a + b) / (2n * b));
/** 자릿수가 있는 정수를 글로. cut = 뒤의 0을 지운다 */
export function text(n: bigint, p: number, cut = false): string {
  const s = n.toString().padStart(p + 1, '0');
  const out = p ? `${s.slice(0, -p)}.${s.slice(-p)}` : s;
  return cut && p ? out.replace(/0+$/, '').replace(/\.$/, '') : out;
}
/** 할증한 수량: 물량(끝자리가 p자리인 정수)을 고른 자릿수로 한 번 끝맺은 정수 */
export const orderOf = (sum: bigint, p: number, waste: string, places: number): bigint => ((w) => ended(sum * (100n * ten(w.p) + w.n) * ten(places), ten(p) * 100n * ten(w.p), 'near'))(dec(waste) ?? { n: 0n, p: 0 });
/** 수량(places자리의 정수) × 단가를 고른 끝수로 끝맺은 것: 끝수의 자릿수의 정수 */
export const cashOf = (q: bigint, price: string, o: Pick<BillOpts, 'places' | 'step' | 'tail'>): bigint => ((d, step) => ended(q * d.n * ten(step.p), ten(o.places + d.p) * step.n, o.tail) * step.n)(dec(price) ?? { n: 0n, p: 0 }, dec(o.step) ?? { n: 1n, p: 0 });
/** 세 자리마다 쉼표 */
export const grouped = (s: string): string => ((i) => (i < 0 ? s.replace(/\B(?=(?:\d{3})+$)/g, ',') : s.slice(0, i).replace(/\B(?=(?:\d{3})+$)/g, ',') + s.slice(i)))(s.indexOf('.'));

/** 이름과 규격을 견주는 꼴: 띄어쓰기 · 대소문자 · 전각 · 곱하기의 표를 가리지 않는다 */
export const norm = (s: string): string => s.normalize('NFKC').toUpperCase().replace(/[\s\u00b7]+/g, '').replace(/[\u00d7*]/g, 'X');
/** 단위의 여러 표기 */
export function unitOf(s: string): string {
  const t = norm(s).replace(/\u00b2/g, '2').replace(/\u00b3/g, '3').replace(/\^/g, '');
  if (/^(?:M2|SQM|㎡|헤베|제곱미터|평방미터|平米|平方米)$/.test(t)) return 'm²';
  if (/^(?:M3|CBM|㎥|루베|세제곱미터|입방미터|立米|立方米)$/.test(t)) return 'm³';
  if (/^(?:M|LM|METER|미터|米)$/.test(t)) return 'm';
  if (/^(?:KG|KGS|킬로그램|公斤|千克)$/.test(t)) return 'kg';
  if (/^(?:T|TON|TONS|TONNE|톤|吨|噸|トン)$/.test(t)) return 't';
  if (/^(?:장|매|EA\(장\)|枚|张|張|SHEET|SHEETS|PC|PCS|STK\.?|STÜCK)$/.test(t)) return '장';
  if (/^(?:개|EA|個|个|NO|NOS|EACH)$/.test(t)) return '개';
  return s.normalize('NFKC').trim();
}
/** 낱개는 「장」과 「개」를 가리지 않는다 */
const sameUnit = (a: string, b: string): boolean => a === b || (['장', '개'].includes(a) && ['장', '개'].includes(b));

export type Lack = 'price' | 'twice' | 'unit' | 'qty';
export interface Item {
  /** 처음 이름표들: 고친 것(Own)을 적는 열쇠 */
  ids: string[];
  key: string;
  trade: string;
  name: string;
  spec: string;
  unit: string;
  takes: Take[];
  /** 도면마다의 물량과 합(글). 하나도 모르면 null */
  by: (string | null)[];
  sum: string | null;
  least: boolean;
  waste: string;
  had: number;
  /** 할증한 수량 */
  qty: string | null;
  price: Price | null;
  /** 재료 · 노무 · 경비의 금액, 합. 단가가 없으면 null */
  cost: (string | null)[];
  all: string | null;
  lack: Lack | null;
}
export interface Group {
  id: string;
  name: string;
  items: Item[];
  cost: string[];
  all: string;
  /** 금액이 없는 줄 */
  open: number;
}
export interface Bill {
  groups: Group[];
  cost: string[];
  all: string;
  open: number;
  /** 품목과 맞지 않은 단가표의 줄, 값이 둘인 줄 */
  spare: Price[];
  twice: string[];
}
export const idOf = (t: Pick<Take, 'name' | 'spec' | 'unit'>): string => `${t.name}|${t.spec}|${t.unit}`;
const samePrice = (a: Price, b: Price): boolean => a.one === b.one && a.waste === b.waste && a.p.every((x, i) => x === b.p[i]) && unitOf(a.unit) === unitOf(b.unit);
const hasPrice = (p: Pick<Price, 'p' | 'one'>): boolean => p.one !== null || p.p.some((x) => x !== null);

/** 나눈 단가의 합. 십진수로 */
export function unitPrice(p: Price | null): string | null {
  if (!p) return null;
  if (p.one !== null) return p.one;
  const l = p.p.flatMap((v) => (v === null ? [] : [dec(v)!]));
  const most = l.reduce((n, d) => Math.max(n, d.p), 0);
  return l.length ? text(l.reduce((n, d) => n + d.n * 10n ** BigInt(most - d.p), 0n), most) : null;
}

/** 그 이름과 규격의 단가. 규격까지 같은 것이 먼저, 없으면 규격을 비운 것. 값이 다른 둘이면 어느 것인지 모른다 */
export function priceFor(list: readonly Price[], names: readonly string[], specs: readonly string[], unit: string): { price: Price } | { lack: Lack; list?: Price[] } {
  const [n, s] = [new Set(names.map(norm)), new Set(specs.map(norm))];
  const own = list.filter((p) => n.has(norm(p.name)));
  const exact = own.filter((p) => s.has(norm(p.spec)));
  const found = exact.length ? exact : own.filter((p) => !norm(p.spec));
  if (!found.length) return { lack: 'price' };
  const fits = found.filter((p) => !p.unit || sameUnit(unitOf(p.unit), unit) || (unit === 'kg' && unitOf(p.unit) === 't'));
  if (!fits.length) return { lack: 'unit' };
  return fits.some((p) => !samePrice(p, fits[0]!)) ? { lack: 'twice', list: fits } : { price: fits[0]! };
}

/** word = 정해 둔 이름을 화면의 언어로 */
export function billOf(takes: readonly Take[], docs: number, prices: readonly Price[], o: BillOpts, word: (ko: string) => string = (w) => w): Bill {
  const items = new Map<string, Item & { ko: [string, string]; n: (bigint | null)[] }>();
  for (const t of takes) {
    const id = idOf(t);
    const own = o.own[id];
    const say = (s: string): string => (t.named || !s ? s : word(s));
    const [name, spec] = [own?.name || say(t.name), own?.spec ?? say(t.spec)];
    const trade = own?.trade || t.trade;
    // 같은 이름 · 규격 · 단위는 한 품목이다. 공종만 다른 것은 나눈다
    const key = `${trade}|${norm(name)}|${norm(spec)}|${t.unit}`;
    let x = items.get(key);
    if (!x) items.set(key, (x = { ids: [], key, trade, name, spec, unit: t.unit, takes: [], by: [], sum: null, least: false, waste: '0', had: 0, qty: null, price: null, cost: [null, null, null], all: null, lack: null, ko: [t.name, t.spec], n: Array.from({ length: docs }, () => null) }));
    if (!x.ids.includes(id)) x.ids.push(id);
    x.takes.push(t);
    if (t.least || t.qty === null) x.least = true;
    if (t.had) x.had = Math.max(x.had, t.had);
    if (t.qty !== null) x.n[t.doc] = (x.n[t.doc] ?? 0n) + BigInt(Math.round(t.qty * 1000));
  }
  const step = dec(o.step) ?? { n: 1n, p: 0 };
  const book = new Map<string, Price[]>();
  for (const p of prices) ((k) => ((l) => (l ? void l.push(p) : void book.set(k, [p])))(book.get(k)))(norm(p.name));
  const used = new Set<Price>();
  const twice = new Set<string>();
  const doubt = new Set<Price>();
  for (const x of items.values()) {
    const own = Object.assign({}, ...[...x.ids].reverse().map((id) => o.own[id] ?? {})) as Own;
    const typed = own.p || own.one !== undefined ? { name: x.name, spec: x.spec, unit: own.unit ?? '', p: own.p ?? [null, null, null], one: own.one ?? null, waste: null } satisfies Price : null;
    const got = priceFor([...new Set([x.name, x.ko[0]].map(norm))].flatMap((k) => book.get(k) ?? []), [x.name, x.ko[0]], [x.spec, x.ko[1]], x.unit);
    if ('price' in got) used.add(got.price);
    else if (got.list) {
      twice.add(`${x.name} ${x.spec}`.trim());
      for (const p of got.list) doubt.add(p);
    }
    const price = typed && hasPrice(typed) ? typed : 'price' in got && hasPrice(got.price) ? got.price : null;
    x.waste = own.waste ?? ('price' in got ? got.price.waste : null) ?? '0';
    x.price = price;
    // kg의 물량에 t의 단가면 t로 적는다
    const ton = x.unit === 'kg' && !!price && unitOf(price.unit) === 't';
    const p = ton ? 6 : 3;
    if (ton) x.unit = 't';
    x.by = x.n.map((v) => (v === null ? null : text(v, p, ton)));
    const known = x.n.filter((v): v is bigint => v !== null);
    if (!known.length) {
      x.lack = 'qty';
      continue;
    }
    const sum = known.reduce((n, v) => n + v, 0n);
    x.sum = text(sum, p, ton);
    const q = orderOf(sum, p, x.waste, o.places);
    x.qty = text(q, o.places);
    if (!price) {
      x.lack = 'lack' in got ? got.lack : 'price';
      continue;
    }
    const money = (s: string): bigint => cashOf(q, s, o);
    // 나누지 않은 단가가 있으면 그것만: 나눈 것과 함께 더하지 않는다. 나누어 보이지 않을 때는 합친 단가로 한 번 셈한다
    const one = o.split ? price.one : unitPrice(price);
    const cost = one !== null ? [null, null, null] : price.p.map((v) => (v === null ? null : money(v)));
    x.cost = cost.map((v) => (v === null ? null : text(v, step.p)));
    x.all = text(one !== null ? money(one) : cost.reduce<bigint>((n, v) => n + (v ?? 0n), 0n), step.p);
  }
  const add = (l: readonly (string | null)[]): string => text(l.reduce((n, s) => n + (s === null ? 0n : dec(s)!.n), 0n), step.p);
  const order = [...new Set([...o.trades.map((t) => t.id), ...Object.keys(TRADES), ...[...items.values()].map((x) => x.trade)])];
  const groups = order.flatMap((id): Group[] => {
    const list = [...items.values()].filter((x) => x.trade === id);
    if (!list.length) return [];
    return [{ id, name: o.trades.find((t) => t.id === id)?.name || (TRADES[id as Trade] ? word(TRADES[id as Trade]) : id), items: list, cost: [0, 1, 2].map((i) => add(list.map((x) => x.cost[i]!))), all: add(list.map((x) => x.all)), open: list.filter((x) => x.all === null).length }];
  });
  return { groups, cost: [0, 1, 2].map((i) => add(groups.map((g) => g.cost[i]!))), all: add(groups.map((g) => g.all)), open: groups.reduce((n, g) => n + g.open, 0), spare: prices.filter((p) => !used.has(p) && !doubt.has(p)), twice: [...twice] };
}

// --- 앞에 저장한 내역서와 견주기 ----------------------------------------------------------------

export interface Old {
  name: string;
  spec: string;
  unit: string;
  qty: string;
  all: string;
}
export interface Change {
  name: string;
  spec: string;
  unit: string;
  was: string | null;
  now: string | null;
  wasAll: string;
  nowAll: string;
}
/** 달라진 품목들: 는 것 · 준 것 · 새것 · 없어진 것. 같은 이름 · 규격 · 단위끼리 */
export function changesOf(now: Bill, was: readonly Old[]): Change[] {
  const key = (x: { name: string; spec: string; unit: string }): string => `${norm(x.name)}|${norm(x.spec)}|${unitOf(x.unit).replace('장', '개')}`;
  const plain = (s: string): string => ((d) => (d ? text(d.n, d.p, true) : s))(dec(s.replace(/[,\s\u2265]/g, '')));
  const left = [...was];
  const out: Change[] = [];
  for (const x of now.groups.flatMap((g) => g.items)) {
    const i = left.findIndex((o) => key(o) === key(x));
    const o = i < 0 ? null : left.splice(i, 1)[0]!;
    const [a, b] = [o && plain(o.qty), x.qty === null ? '' : plain(x.qty)];
    const [c, d] = [o ? plain(o.all) : '', x.all === null ? '' : plain(x.all)];
    if (a !== b || c !== d) out.push({ name: x.name, spec: x.spec, unit: x.unit, was: a, now: b, wasAll: c, nowAll: d });
  }
  return [...out, ...left.map((o) => ({ name: o.name, spec: o.spec, unit: o.unit, was: plain(o.qty), now: null, wasAll: plain(o.all), nowAll: '' }))];
}
