/**
 * 내역서를 구역마다 나눈다(BILLQTY의 구역 — 832차). 화면을 모른다. AutoCAD에 같은 기능이 없어 규칙은 모두 정한 것이다
 *  - 나눈 것을 더하면 나누기 전과 꼭 같다: 물량 · 수량 · 금액을 저마다 정수로 나누고, 버린 끝수는 몫이 큰 데부터 하나씩 준다. 낱개(장 · 개)는 쪼개지 않는다
 *  - 줄은 구역들, 구역 밖, 구역이 겹친 데, 구역으로 나누지 않은 것이다. 값이 없는 줄은 만들지 않는다
 *  - 구역 밖의 것을 나눠 갖기로 하면 그 품목이 구역마다 든 양의 몫으로 나눈다. 구역에 든 것이 없는 품목은 구역 밖에 남는다
 */
import { apportion } from '../zone/cut';
import { type Bill, type BillOpts, type Item, type Take, dec, text, unitPrice } from './calc';

export type Spare = 'out' | 'over' | 'none';
export interface Col {
  name: string;
  kind: 'zone' | Spare;
}
/** 품목 하나를 줄마다. 그 줄에 없으면 null */
export interface ZoneItem {
  item: Item;
  by: (string | null)[];
  qty: (string | null)[];
  cost: (string | null)[][];
  all: (string | null)[];
  /** 온 합에서만 뜻이 있어 몫으로 나눈 어림이다 */
  rough: boolean;
}
export interface Zoned {
  cols: Col[];
  items: ZoneItem[];
  /** 줄마다의 금액의 합과, 그 줄에서 금액을 모르는 품목의 수 */
  all: string[];
  open: number[];
  /** 그 줄의 재료 · 노무 · 경비 */
  cost: string[][];
  /** 구역에 나누지 않은 물량이 온 기능들 */
  whole: string[];
  /** 놓인 자리를 모르는 것이 있어 나누지 못한 물량이 온 기능들 */
  lost: string[];
}
export interface ZoneIn {
  /** 구역의 이름들(모은 도면들의 것을 이름으로 합친 것) */
  names: readonly string[];
  /** 물량 하나의 몫: 구역마다, 구역 밖, 겹친 데, 자리를 모르는 것. 나누지 않은 물량이면 null */
  share: (t: Take) => readonly number[] | null;
  rough: (t: Take) => boolean;
  rest: 'apart' | 'share';
}
const big = (v: string): bigint => dec(v)!.n;
const sum = (l: readonly bigint[]): bigint => l.reduce((a, b) => a + b, 0n);

export function zoneBill(bill: Bill, o: BillOpts, z: ZoneIn, word: (ko: string) => string): Zoned {
  const n = z.names.length;
  const [OUT, OVER, NONE] = [n, n + 1, n + 2];
  const step = dec(o.step) ?? { n: 1n, p: 0 };
  const whole = new Set<string>();
  const lost = new Set<string>();
  const rows = bill.groups.flatMap((g) => g.items).map((item) => {
    const own = Array.from({ length: n + 3 }, () => 0n);
    let rough = false;
    for (const t of item.takes) {
      const by = z.share(t);
      if (!by) whole.add(t.src);
      if (t.qty === null) continue;
      const all = BigInt(Math.round(t.qty * 1000));
      if (by && all && (by[NONE]! > 0 || !(by.reduce((a, b) => a + b, 0) > 0))) lost.add(t.src);
      if (!by || !(by.reduce((a, b) => a + b, 0) > 0)) {
        own[NONE]! += all;
        continue;
      }
      // 낱개는 쪼개지 않는다
      apportion(all, by, (t.unit === '장' || t.unit === '개') && all % 1000n === 0n ? 1000n : 1n).forEach((v, i) => (own[i]! += v));
      rough ||= z.rough(t);
    }
    if (z.rest === 'share' && own[OUT]! > 0n && sum(own.slice(0, n)) > 0n) {
      const out = own[OUT]!;
      own[OUT] = 0n;
      apportion(out, own.slice(0, n).map(Number), (item.unit === '장' || item.unit === '개') && out % 1000n === 0n ? 1000n : 1n).forEach((v, i) => (own[i]! += v));
    }
    return { item, own, rough };
  });
  const used = Array.from({ length: n + 3 }, (_, i) => i < n || rows.some((r) => r.own[i]! > 0n));
  // 물량을 모르는 품목은 어느 구역의 것인지도 모른다
  used[NONE] ||= rows.some((r) => r.item.sum === null);
  const at = used.flatMap((u, i) => (u ? [i] : []));
  const SPARE: [Spare, string][] = [['out', word('구역 밖')], ['over', word('구역이 겹친 데')], ['none', word('구역으로 나누지 않음')]];
  void OVER;
  const cols = at.map((i): Col => (i < n ? { name: z.names[i]!, kind: 'zone' } : { kind: SPARE[i - n]![0], name: SPARE[i - n]![1] }));
  const items = rows.map(({ item, own, rough }): ZoneItem => {
    const mine = at.map((i) => own[i]!);
    const weight = mine.map(Number);
    const ton = item.unit === 't';
    /** 온 값을 물량의 몫으로 나눈 글. 쪼갤 수 없는 낱개는 끝수 하나 */
    const split = (v: string | null, one: bigint): (string | null)[] => {
      if (v === null) return at.map(() => null);
      const p = v.split('.')[1]?.length ?? 0;
      return apportion(big(v), weight, one).map((x, i) => (mine[i]! > 0n ? text(x, p) : null));
    };
    const none = item.sum === null;
    // 물량이 0인 품목은 나눌 것이 없다: 온 금액도 0이다
    const cost = [0, 1, 2].map((i) => split(none ? null : item.cost[i]!, step.n));
    const parts = item.cost.some((c) => c !== null);
    const all = none || item.all === null ? at.map(() => null) : parts ? at.map((_, i) => (mine[i]! > 0n ? text(sum(cost.map((c) => (c[i] === null ? 0n : big(c[i]!)))), step.p) : null)) : split(item.all, step.n);
    const whole = (item.unit === '장' || item.unit === '개') && !!item.qty && big(item.qty) % 10n ** BigInt(o.places) === 0n;
    return { item, by: mine.map((v) => (none || v === 0n ? null : text(v, ton ? 6 : 3, ton))), qty: split(item.qty, whole ? 10n ** BigInt(o.places) : 1n), cost: at.map((_, i) => cost.map((c) => c[i]!)), all, rough };
  });
  const money = (l: readonly (string | null)[]): string => text(sum(l.map((v) => (v === null ? 0n : big(v)))), step.p);
  return {
    cols, items, whole: [...whole], lost: [...lost],
    all: at.map((_, i) => money(items.map((x) => x.all[i]!))),
    open: at.map((col, i) => items.filter((x) => (x.item.sum === null ? col === NONE : x.by[i] !== null && x.all[i] === null)).length),
    cost: at.map((_, i) => [0, 1, 2].map((c) => money(items.map((x) => x.cost[i]![c]!)))),
  };
}

// --- 엑셀의 식 ----------------------------------------------------------------------------------

/** 그 구역의 수량과 금액을 제 물량에서 바로 셈했을 때와의 차: 식 뒤에 적어, 식을 다시 셈해도 나눈 값 그대로다. 소수의 글(+0.001 · -1), 같으면 빈 글 */
export function offText(want: string, got: string): string {
  const [a, b] = [want, got].map((s) => ((neg) => ((d) => ({ n: neg ? -d.n : d.n, p: d.p }))(dec(neg ? s.slice(1) : s) ?? { n: 0n, p: 0 }))(s.startsWith('-')));
  const p = Math.max(a!.p, b!.p);
  const d = a!.n * 10n ** BigInt(p - a!.p) - b!.n * 10n ** BigInt(p - b!.p);
  return d === 0n ? '' : `${d > 0n ? '+' : '-'}${text(d < 0n ? -d : d, p, true)}`;
}
export { unitPrice };
