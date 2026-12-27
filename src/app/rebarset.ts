/**
 * 여러 도면의 철근 일람표를 한 표로(REBAR — 814차): 기초 · 기둥 · 보 · 슬래브의 배근도가 도면마다 따로라, 철근을 주문하려면 지름마다의 길이와 무게를 옮겨 적어 더해야 한다. 화면(rebarset-ui.ts) 없이 돈다. 정한 것이다
 *  - 도면마다 센 것(REBAR의 번호)을 지금 도면의 선과 글로 다시 셈한다. 번호를 달지 않은 도면은 세지 않고 그렇다고 말한다: 여기서 읽으면 모르는 것을 이을 수 없다
 *  - 줄은 도면 · 부재 · 번호마다이고, 그 뒤에 지름마다의 합계와 모두의 합계다. 정척이 모두 같으면 도면들을 함께 잘라 드는 수를 낸다
 *  - 단위 무게는 도면마다 고친 것을 따른다. 한 지름의 것이 도면마다 다르면 말한다
 *  - 더하고 읽고 멈추는 것은 manyfiles.ts
 */
import type { App } from './app';
import type { DocState } from './docstate';
import { type ManyEngine, ManyFiles, type OneFile } from './manyfiles';
import { fixed } from '../edit/points/frame';
import { kgSum, num } from '../edit/rebar/sheet';
import { type BarLine, Rebar, sumLines } from './rebar';

export interface BarFile extends OneFile {
  lines: BarLine[];
  /** 아직 세지 않은 배근의 글 */
  unread: number;
}
type Word = (ko: string) => string;

export class BarSet extends ManyFiles<BarFile> {
  constructor(
    readonly base: Rebar,
    engine: () => ManyEngine,
  ) {
    super(base, engine);
  }
  /** 단위를 모르는 도면은 이 도면에서 고른 것을 따른다 */
  protected get by(): string {
    return String(this.base.unitSet);
  }
  protected blank = (): Pick<BarFile, 'lines' | 'unread'> => ({ lines: [], unread: 0 });
  protected count(f: BarFile, app: App, st: DocState): void {
    const q = new Rebar(app, st, this.base.unitSet);
    q.load();
    [f.lines, f.unread, f.bare] = [this.linesOf(q), q.unread(), q.mm === null];
  }
  private linesOf = (q: Rebar): BarLine[] => q.groups.flatMap((g) => q.lines(g, (w) => w));

  /** 도면마다의 줄. 첫째가 지금 도면 */
  private sheets(): { name: string; lines: BarLine[] }[] {
    const names = this.names();
    return [this.linesOf(this.base), ...this.done.map((f) => f.lines)].map((lines, i) => ({ name: names[i]!, lines }));
  }
  /** 두 도면에 있는 부재의 이름과 그 도면들 */
  twice(): { at: string; names: string[] }[] {
    const by = new Map<string, string[]>();
    for (const { name, lines } of this.sheets()) for (const at of new Set(lines.map((l) => l.title))) if (at) by.set(at, [...(by.get(at) ?? []), name]);
    return [...by].flatMap(([at, names]) => (names.length > 1 ? [{ at, names }] : []));
  }
  /** 단위 무게가 도면마다 다른 지름과, 그 값들 */
  uneven(): { bar: string; units: number[] }[] {
    const by = new Map<string, Set<number>>();
    for (const l of this.sheets().flatMap((s) => s.lines)) by.set(l.bar, (by.get(l.bar) ?? new Set()).add(l.unit));
    return [...by].flatMap(([bar, units]) => (units.size > 1 ? [{ bar, units: [...units] }] : []));
  }
  /** 셈할 수 없어 합계에서 뺀 줄들 */
  dark = (): string[] => this.sheets().flatMap(({ name, lines }) => lines.flatMap((l) => (l.kg === null ? [`${name} ${[l.title, l.name].filter(Boolean).join(' ')}`] : [])));
  /** 줄들을 글로: 첫 줄이 머리글, 도면마다의 줄, 지름마다의 합계, 마지막이 모두의 합계. 정척을 쓰면 드는 수의 칸이 있다 */
  sheet(word: Word): string[][] {
    const sheets = this.sheets();
    const all = sheets.flatMap((s) => s.lines);
    const sums = sumLines(all);
    const dark = all.filter((l) => l.kg === null).length;
    const stock = all.some((l) => l.stock > 0);
    const some = all.some((l) => l.title);
    const row = (name: string, title: string, rest: string[], sticks = ''): string[] => [name, ...(some ? [title] : []), ...rest, ...(stock ? [sticks] : [])];
    return [
      row(word('도면'), word('부재'), ['철근 번호', '철근 지름', '모양과 치수(mm)', '한 가닥의 길이(mm)', '모두의 개수', '모두의 길이(m)', '무게(kg)'].map(word), word('정척의 수')),
      ...sheets.flatMap(({ name, lines }) => lines.map((l) => row(name, l.title, [l.name, l.bar, [l.shape, this.said(l, word)].filter(Boolean).join(' \u00b7 '), num(l.long), num(l.all), num(l.run, 2), num(l.kg, 2)]))),
      ...sums.map((s) => row(word('합계'), '', ['', s.bar, '', '', '', fixed(s.run, 2), fixed(s.kg, 2)], s.sticks === null ? '?' : String(s.sticks))),
      row(word('합계'), '', ['', '', '', '', '', fixed(sums.reduce((n, s) => n + s.run, 0), 2), fixed(kgSum(sums.map((s) => s.kg)), 2)]),
      // 넣은 표와 파일만 보는 사람도 합계가 모자란 것을 알게
      ...(dark ? [row(word('셈할 수 없어 합계에서 뺀 번호'), '', [String(dark), '', '', '', '', '', ''])] : []),
    ];
  }
  /** 갈고리 · 정착 · 이음의 말만 그 화면의 말로 */
  private said = (l: BarLine, word: Word): string => ['갈고리', '정착', '이음'].reduce((t, w) => t.replaceAll(w, word(w)), l.adds);
}
