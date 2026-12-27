/**
 * 여러 도면의 기초 · 슬래브 물량을 한 표로(SLABQTY — 817차): 층마다의 바닥 평면과 기초 평면이 다른 파일이면 콘크리트와 철근을 옮겨 적어 더해야 한다. 화면(slabset-ui.ts) 없이 돈다. 정한 것이다
 *  - 도면마다 지금의 선에서 다시 읽는다. 그 도면에 넣은 물량표가 있으면 거기 적힌 값으로, 없으면 이 도면에 넣은 값으로 센다
 *  - 일람표가 그 도면에 없으면 이 도면이 쓰는 일람표로 센다: 일람표는 한 장에만 있는 일이 많다
 *  - 더하고 읽고 멈추는 것은 manyfiles.ts
 */
import type { App } from './app';
import type { DocState } from './docstate';
import { type ManyEngine, ManyFiles, type OneFile } from './manyfiles';
import { type SheetRow, SlabQty, sheetOf, sheetRow } from './slab';

export interface SlabFile extends OneFile {
  /** 줄의 이름은 화면의 언어로 옮기지 않은 것: 부호이거나 KINDS의 말 */
  rows: { own: SheetRow; named: boolean }[];
  /** 세지 않은 부호와 부호가 없는 칸의 수 */
  faults: number;
  blanks: number;
  /** 그 도면에 넣은 물량표의 값으로 셌다 */
  own: boolean;
}

export class SlabSet extends ManyFiles<SlabFile> {
  constructor(
    readonly base: SlabQty,
    engine: () => ManyEngine,
  ) {
    super(base, engine);
  }
  /** 이 도면에서 넣은 값이나 일람표가 달라지면 다시 센다 */
  protected get by(): string {
    const { area: _a, layers: _l, ...rest } = this.base.cfg;
    return JSON.stringify([rest, this.base.tables.list.map((e) => [e.name, e.t, e.b, e.l, e.specs, e.twice, e.unread.length])]);
  }
  protected blank = (): Omit<SlabFile, keyof OneFile> => ({ rows: [], faults: 0, blanks: 0, own: false });
  protected count(f: SlabFile, app: App, st: DocState): void {
    const q = new SlabQty(app, st, { cfg: this.base.cfg, tables: this.base.tables });
    q.load();
    [f.rows, f.faults, f.blanks, f.own, f.bare] = [rowsOf(q), q.faults.length, q.bare.length + q.lone.length, q.tabled, q.mm === null];
  }
  sheet(word: (ko: string) => string): string[][] {
    const names = this.names();
    return sheetOf([rowsOf(this.base), ...this.done.map((f) => f.rows)].map((rows, i) => ({ name: names[i]!, rows: rows.map(({ own, named }) => (named ? own : { ...own, label: word(own.label) })) })), word);
  }
}
const rowsOf = (q: SlabQty): SlabFile['rows'] => q.rows.map((r) => ({ own: sheetRow(r, q.label(r, (ko) => ko)), named: !!r.name }));
