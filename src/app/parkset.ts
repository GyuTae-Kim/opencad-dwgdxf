/**
 * 여러 도면의 주차 대수를 한 표로(PARKING — 811차): 층마다 도면이 한 장이라, 도면 · 층 · 구역이 줄이고 종류가 칸이다. 화면(parkset-ui.ts) 없이 돈다. 정한 것이다
 *  - 그 도면에서 고른 것(종류의 크기와 이름)이 이 브라우저에 있으면 그것으로 센다: 그 도면을 열어 본 수와 같다. 없으면 지금 도면의 것을 따른다
 *  - 같은 층과 구역이 두 도면에 있으면 더하되, 두 번 셌을 수 있다고 말한다: 어느 쪽이 맞는지 모른다
 *  - 더하고 읽고 멈추는 것은 manyfiles.ts
 */
import type { App } from './app';
import type { DocState } from './docstate';
import { type ManyEngine, ManyFiles, type OneFile } from './manyfiles';
import { nameOrder } from './nameorder';
import { type ParkCfg, Parking } from './parking';

interface Line {
  floor: string;
  zone: string;
  /** 종류마다의 수 */
  by: Map<string, number>;
  all: number;
}
export interface ParkFile extends OneFile {
  lines: Line[];
  /** 세지 않은 빗금 친 자리와 남은 자리 */
  left: number;
  /** 그 도면에서 고른 것으로 셌다 */
  own: boolean;
}
const linesOf = (q: Parking): Line[] => q.rows().map(({ floor, zone, by, all }) => ({ floor, zone, all, by: new Map([...by].map(([k, l]) => [k, l.length])) }));

export class ParkSet extends ManyFiles<ParkFile> {
  constructor(
    readonly base: Parking,
    engine: () => ManyEngine,
  ) {
    super(base, engine);
  }
  private get shared(): Partial<ParkCfg> {
    const { kinds, names, drawn, mm } = this.base.cfg;
    return { kinds, names, drawn, mm };
  }
  protected get by(): string {
    return JSON.stringify(this.shared);
  }
  protected blank = (): Pick<ParkFile, 'lines' | 'left' | 'own'> => ({ lines: [], left: 0, own: false });
  protected count(f: ParkFile, app: App, st: DocState): void {
    const q = new Parking(app, st);
    if (!q.own) Object.assign(q.cfg, this.shared);
    if (!q.load()) throw new Error('scene');
    [f.lines, f.left, f.own, f.bare] = [linesOf(q), q.found.hatched.length + q.found.rest.length, q.own, q.mm === null];
  }

  /** 도면마다의 줄. 첫째가 지금 도면 */
  private sheets(): { name: string; lines: Line[] }[] {
    const names = this.names();
    return [linesOf(this.base), ...this.done.map((f) => f.lines)].map((lines, i) => ({ name: names[i]!, lines }));
  }
  /** 두 도면에 있는 층과 구역, 그 도면들의 이름 */
  twice(): { at: string; names: string[] }[] {
    const by = new Map<string, string[]>();
    for (const { name, lines } of this.sheets()) for (const l of lines) if (l.floor) ((k) => ((x) => (x ? void x.push(name) : void by.set(k, [name])))(by.get(k)))([l.floor, l.zone].filter(Boolean).join(' '));
    return [...by].flatMap(([at, names]) => (names.length > 1 ? [{ at, names }] : []));
  }
  /** 줄들을 글로: 첫 줄이 머리글, 마지막이 합계 */
  sheet(word: (ko: string) => string): string[][] {
    const sheets = this.sheets();
    const all = sheets.flatMap((s) => s.lines);
    const have = new Set(all.flatMap((l) => [...l.by.keys()]));
    const first = this.base.kindNames();
    const kinds = [...first, ...[...have].filter((k) => !first.includes(k)).sort(nameOrder)];
    const [floor, zone] = [all.some((l) => l.floor), all.some((l) => l.zone)];
    const sum = (k: string): number => all.reduce((n, l) => n + (l.by.get(k) ?? 0), 0);
    return [
      [word('도면'), ...(floor ? [word('층')] : []), ...(zone ? [word('구역')] : []), ...kinds, word('합계')],
      ...sheets.flatMap(({ name, lines }) => (lines.length ? lines : [{ floor: '', zone: '', by: new Map<string, number>(), all: 0 }]).map((l) => [name, ...(floor ? [l.floor] : []), ...(zone ? [l.zone] : []), ...kinds.map((k) => String(l.by.get(k) ?? 0)), String(l.all)])),
      [word('합계'), ...(floor ? [''] : []), ...(zone ? [''] : []), ...kinds.map((k) => String(sum(k))), String(all.reduce((n, l) => n + l.all, 0))],
    ];
  }
}
