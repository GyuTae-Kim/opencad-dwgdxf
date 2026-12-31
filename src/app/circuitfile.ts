/**
 * 회로와 분전반 부하표를 CSV와 엑셀로(CIRCUITS — 822차). 엑셀은 용량과 개수를 고치면 회로의 부하 · 상마다의 합 · 전류 · 전압 강하가 따라 바뀌게 식을 둔다
 * 분전반마다: 전압의 줄, 기구의 줄(회로 · 기구 · 개수 · 하나의 용량 · 부하), 회로의 줄, 아래 분전반의 줄(그 분전반의 합계 칸을 가리킨다 — 823차), 합계
 */
import { type Cls, CLASSES, unevenOf } from '../edit/circuit/calc';
import type { ExtractResult } from '../edit/extract';
import { fixed } from '../edit/points/frame';
import type { XCell } from '../edit/util/xlsx';
import { type Circuits, type PanelSum, CLASS } from './circuit';

type Word = (ko: string) => string;
const num = (v: number, places: number, f?: string): XCell => ({ v: fixed(v, places), places, ...(f ? { f } : {}) });
const col = (i: number): string => String.fromCharCode(65 + i);
const quote = (s: string): string => `"${s.replace(/"/g, '""')}"`;

/** 분전반마다의 칸들을 차례로. 첫 줄은 제목 */
export function circuitCells(set: Circuits, word: Word): XCell[][] {
  // 아래 분전반의 합계 칸이 어디인지는 다 늘어놓아야 안다: 한 번 지어 자리를 알고, 다시 짓는다
  const refs: Refs = new Map();
  let out: XCell[][] = [];
  for (let i = 0; i < 2; i++) {
    out = [[word('부하표')]];
    for (const s of set.sums) panelCells(set, s, word, out, refs);
  }
  const wide = out.reduce((n, r) => Math.max(n, r.length), 0);
  return out.map((r) => [...r, ...Array.from({ length: wide - r.length }, () => '')]);
}
/** 분전반마다 합계의 줄과, 수용률을 곱한 부하의 줄 */
type Refs = Map<string, { all: number; used: number }>;
function panelCells(set: Circuits, s: PanelSum, word: Word, out: XCell[][], refs: Refs): void {
  const { cfg } = set;
  const { names } = s;
  const n = names.length;
  /** 다음에 넣을 줄의 번호(1부터) */
  const at = (): number => out.length + 1;
  out.push([s.panel.name], [word('상 전압(V)'), s.volt === null ? '' : num(s.volt, s.volt % 1 ? 1 : 0)]);
  const volt = `$B$${at() - 1}`;
  out.push([word('회로'), word('용도'), word('기구'), word('개수'), word('하나의 용량(VA)'), word('부하(VA)')]);
  const first = at();
  /** 회로마다 모든 상을 쓰는 기구의 부하의 칸들 */
  const every = s.list.map((c) => c.load.items.flatMap((x): string[] => {
    const r = at();
    out.push([c.no, word(CLASS[set.kindOf(x.kind).cls]), set.nameOf(x.kind), num(x.n, 0), x.each === null ? '?' : num(x.each / 10, 1), x.each === null ? '' : num((x.n * x.each) / 10, 1, `D${r}*E${r}`)]);
    return set.kindOf(x.kind).every && x.each !== null ? [`F${r}`] : [];
  }));
  const last = Math.max(first, at() - 1);
  out.push([word('회로'), word('용도'), word('비고'), word('개수'), '', word('부하(VA)'), ...names.map((x) => `${x} (VA)`), word('전류(A)'), word('가장 먼 기구(m)'), word('전압 강하(V)'), word('전압 강하(%)'), word('식')]);
  const top = at();
  const ph = (i: number): string => col(6 + i);
  const [amps, drop] = [col(6 + n), col(8 + n)];
  const total = (x: string): string => ((k) => (k ? `SUM(${x}${top}:${x}${top + k - 1})` : '0'))(s.list.length + s.subs.length);
  s.list.forEach((c, i) => {
    const r = at();
    const sum = (x: string): string => `SUMIF(A${first}:A${last},A${r},${x}${first}:${x}${last})`;
    // 모든 상을 쓰는 기구의 몫은 상마다 같게 나눈다
    const all = every[i]!.length ? `(${every[i]!.join('+')})` : '';
    const d = c.drop && c.drop.v !== null ? c.drop : null;
    const legs = d?.legs.map((l) => `${l.ohm}*${fixed(l.m, 4)}`).join('+') ?? '';
    out.push([
      c.no, word(CLASS[c.cls]), set.remarks(c, word).join(', '), num(c.load.n, 0, sum('D')), '', num(c.load.sum / 10, 1, sum('F')),
      ...names.map((_, k) => num((c.load.every / n + (c.ph === k ? c.load.sum - c.load.every : 0)) / 10, 1, `${c.ph === k ? `F${r}${all && `-${all}`}` : '0'}${all && `+${all}/${n}`}`)),
      c.amps === null ? '' : num(c.amps, 2, `MAX(${ph(0)}${r}:${ph(n - 1)}${r})/${volt}`),
      c.far === null ? '' : num(c.far, 2),
      d ? num(d.v!, 3, `${d.k}*${amps}${r}*(${legs})/1000`) : '', d ? num(d.rate!, 2, `${drop}${r}/${volt}*100`) : '', set.formula(c),
    ]);
  });
  for (const x of s.subs) {
    const [r, at0] = [at(), refs.get(x.s.panel.key)?.all];
    const ref = (c: string): string | undefined => (at0 ? `${c}${at0}` : undefined);
    const a = set.subAmps(s, x);
    out.push([
      x.s.panel.name, word('하위 분전반'), x.s.least ? word('넣지 못한 부하가 있어 이보다 큼') : '', num(x.s.n, 0, ref('D')), '', num(x.s.sum / 10, 1, ref('F')),
      ...x.phases.map((v, k) => num(v / 10, 1, x.ph === null ? ref(ph(k)) : k === x.ph ? ref(ph(0)) : '0')), a === null ? '' : num(a, 2, `MAX(${ph(0)}${r}:${ph(n - 1)}${r})/${volt}`),
    ]);
  }
  for (const p of s.odd) out.push([p.name, word('하위 분전반'), word('상이 달라 더하지 않음')]);
  for (let i = 0; i < cfg.spare; i++) out.push([`${word('예비')} ${i + 1}`, word('예비')]);
  const r = at();
  refs.set(s.panel.key, { all: r, used: 0 });
  out.push([word('합계'), '', s.least ? word('넣지 못한 부하가 있어 이보다 큼') : '', num(s.n, 0, total('D')), '', num(s.sum / 10, 1, total('F')), ...s.phases.map((v, i) => num(v / 10, 1, total(ph(i))))]);
  const row = `${ph(0)}${r}:${ph(n - 1)}${r}`;
  if (n > 1 && s.sum) out.push([word('상마다의 치우친 몫'), '', '%', '', '', num(unevenOf(s.phases), 1, `(MAX(${row})-MIN(${row}))/AVERAGE(${row})*100`)]);
  if (s.used !== null) {
    const of = (c: Cls): string => `SUMIF(B${first}:B${last},${quote(word(CLASS[c]))},F${first}:F${last})`;
    refs.get(s.panel.key)!.used = at();
    const below = s.subs.flatMap((x) => ((k) => (k ? [`F${k}`] : []))(refs.get(x.s.panel.key)?.used));
    out.push([word('수용률을 곱한 부하'), '', CLASSES.filter((c) => cfg.rules[c].use !== null).map((c) => `${word(CLASS[c])} ${cfg.rules[c].use}%`).join(', '), '', '', num(s.used / 10, 1, [...CLASSES.map((c) => (cfg.rules[c].use === null ? of(c) : `${of(c)}*${cfg.rules[c].use}/100`)), ...below].join('+'))]);
  }
  // 수용률을 곱한 상마다의 부하는 식으로 적지 않는다: 한 회로에 갈래가 섞일 수 있다
  if (s.amps !== null) out.push([word('간선 전류'), '', 'A', '', '', num(s.amps, 2, s.used === null ? `MAX(${row})/${volt}` : undefined)]);
  out.push(['']);
}
/** 같은 칸들을 글로 */
export function circuitCsv(set: Circuits, word: Word): ExtractResult {
  const [columns, ...rows] = circuitCells(set, word).map((r) => r.map((c) => (typeof c === 'string' ? c : c.v))) as [string[], ...string[][]];
  return { columns, rows };
}
