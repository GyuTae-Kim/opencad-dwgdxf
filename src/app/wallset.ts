/**
 * 여러 도면의 벽 물량을 한 표로(WALLQTY — 816차): 층마다 평면이 다른 파일이면 벽의 넓이와 벽돌의 장수를 옮겨 적어 더해야 한다. 화면(wallset-ui.ts) 없이 돈다. 정한 것이다
 *  - 도면마다 지금의 선에서 다시 읽는다. 그 도면에 넣은 물량표가 있으면 거기 적힌 높이와 고르기로, 없으면 이 도면에 넣은 값으로 센다: 층고가 층마다 다르면 그 도면에서 한 번 넣어 두면 된다
 *  - 줄은 도면과 종류마다이고, 그 뒤에 이름과 두께가 같은 종류끼리의 합계와 모두의 합계다
 *  - 더하고 읽고 멈추는 것은 manyfiles.ts
 */
import type { App } from './app';
import type { DocState } from './docstate';
import { type ManyEngine, ManyFiles, type OneFile } from './manyfiles';
import { givenFrom } from './openread';
import { WallQty, type WallSheet, sheetOf } from './wallqty';

export interface WallFile extends OneFile {
  rows: WallSheet['rows'];
  /** 세지 않은 자리와 모르는 자리의 수 */
  faults: number;
  unsure: number;
  /** 그 도면에 넣은 물량표의 값으로 셌다 */
  own: boolean;
}

export class WallSet extends ManyFiles<WallFile> {
  constructor(
    readonly base: WallQty,
    engine: () => ManyEngine,
  ) {
    super(base, engine);
  }
  /** 이 도면에서 넣은 값이 달라지면 다시 센다. 자리와 도면층은 그 도면의 것이다 */
  protected get by(): string {
    const { mm, tall, door, window, times, cut, plies, kinds, sched } = this.base.cfg;
    return JSON.stringify([mm, tall, door, window, times, cut, plies, kinds, sched && this.given]);
  }
  /** 창호표는 한 도면에만 있는 일이 많다: 그 도면에 없으면 이 도면이 쓰는 것으로(817차) */
  private get given(): ReturnType<typeof givenFrom> {
    return this.base.sched.own ? givenFrom(this.base.st) : this.base.cfg.given;
  }
  protected blank = (): Omit<WallFile, keyof OneFile> => ({ rows: [], faults: 0, unsure: 0, own: false });
  protected count(f: WallFile, app: App, st: DocState): void {
    const q = new WallQty(app, st, { ...this.base.cfg, given: this.given });
    q.load();
    [f.rows, f.faults, f.unsure, f.own, f.bare] = [rowsOf(q), q.faults.filter((x) => !['wide', 'loner', 'steps', 'apart'].includes(x.why)).length, q.holes('unsure').length, q.tabled, q.mm === null];
  }
  sheets(): WallSheet[] {
    const names = this.names();
    return [rowsOf(this.base), ...this.done.map((f) => f.rows)].map((rows, i) => ({ name: names[i]!, rows }));
  }
  sheet(word: (ko: string) => string): string[][] {
    return sheetOf(this.sheets(), word);
  }
}
const rowsOf = (q: WallQty): WallSheet['rows'] => q.rows.map((r) => ({ label: q.label(r), t: r.t, sum: r.sum, least: r.least }));
