/**
 * 여러 도면의 배관 · 배선을 한 표로(RUNQTY — 806차): 지금 도면의 판(runqty.ts)에 다른 도면 파일과 열린 도면을 더하면, 도면마다 같은 셈으로 읽고 계통 · 항목 · 규격이 같은 줄끼리 모아 도면마다의
 * 수량과 합계를 낸다. 화면(runset-ui.ts) 없이 돈다. 정한 것이다
 *  - 그 도면에서 고른 것(셀 도면층 · 구역 · 기호)이 이 브라우저에 있으면 그것으로 센다: 그 도면을 열어 본 수와 같다. 없으면 지금 도면의 것을 따르고, 같은 이름의 도면층이 하나도 없으면 굵기의 글로 짐작한다
 *  - 더하고 읽고 멈추는 것은 manyfiles.ts
 */
import { fixed } from '../edit/points/frame';
import type { App } from './app';
import type { DocState } from './docstate';
import { type ManyEngine, ManyFiles, type OneFile } from './manyfiles';
import { nameOrder } from './nameorder';
import { type RunCfg, RunQty, type RunRow, byKind, itemOf } from './runqty';

type Row = Pick<RunRow, 'kind' | 'sys' | 'fit' | 'name' | 'size' | 'sum' | 'guess' | 'twin'>;
export interface RunFile extends OneFile {
  rows: Row[];
  /** 관으로 셌지만 지시선일 수 있는 선의 수 */
  maybe: number;
  /** 그 도면에서 고른 것으로 셌다 */
  own: boolean;
}

/** 표의 줄 하나. sums = 도면마다(첫째가 지금 도면) */
export interface SetLine extends Omit<Row, 'sum'> {
  sums: number[];
  all: number;
}

export class RunSet extends ManyFiles<RunFile> {
  constructor(
    readonly base: RunQty,
    engine: () => ManyEngine,
  ) {
    super(base, engine);
  }

  /** 지금 도면의 고르기에서 다른 도면도 따르는 몫 */
  private get shared(): Partial<RunCfg> {
    const { layers, gap, fold, leads, by, waste, fits, off, rise, mm } = this.base.cfg;
    return { layers, gap, fold, leads, by, waste, fits, off, rise, mm };
  }
  protected get by(): string {
    return JSON.stringify(this.shared);
  }
  protected blank = (): Pick<RunFile, 'rows' | 'maybe' | 'own'> => ({ rows: [], maybe: 0, own: false });
  protected count(f: RunFile, app: App, st: DocState): void {
    const q = new RunQty(app, st);
    q.follow(this.shared);
    q.load();
    f.rows = q.rows.map(({ kind, sys, fit, name, size, sum, guess, twin }) => ({ kind, sys, name, size, sum, guess, twin, ...(fit ? { fit } : {}) }));
    [f.bare, f.own, f.maybe] = [q.mm === null, q.own, q.read?.maybe.length ?? 0];
  }

  // --- 표 ---------------------------------------------------------------------------

  /** 계통 · 항목 · 규격이 같은 줄끼리. 구역은 나누지 않고 모은다 */
  lines(): SetLine[] {
    const lists: Row[][] = [this.base.rows, ...this.done.map((f) => f.rows)];
    const by = new Map<string, SetLine>();
    lists.forEach((rows, i) => {
      for (const r of rows) {
        const key = [r.kind, r.sys, r.name, r.size, r.fit ? `${r.fit.kind}${r.fit.n}` : ''].join('\n');
        let l = by.get(key);
        if (!l) by.set(key, (l = { kind: r.kind, sys: r.sys, name: r.name, size: r.size, guess: 0, twin: 0, all: 0, sums: lists.map(() => 0), ...(r.fit ? { fit: r.fit } : {}) }));
        l.sums[i] = l.sums[i]! + r.sum;
        l.all += r.sum;
        l.guess += r.guess;
        l.twin += r.twin;
      }
    });
    return [...by.values()].sort(byKind(nameOrder));
  }
  /** 줄들을 글로: 첫 줄이 머리글 */
  sheet(word: (ko: string) => string): string[][] {
    const lines = this.lines();
    const { waste } = this.base.cfg;
    const [guess, twin] = [lines.some((l) => l.guess > 0), lines.some((l) => l.twin > 0.005)];
    const long = (l: SetLine): boolean => l.kind !== 'fit' && l.kind !== 'symbol';
    const n = (l: SetLine, v: number): string => (long(l) ? fixed(v, 2) : String(v));
    return [
      [word('계통'), word('항목'), word('규격'), word('단위'), ...this.names(), word('합계'), ...(guess ? [word('굵기를 짐작한 것')] : []), ...(twin ? [word('두 배로 셌을 수 있는 것')] : []), ...(waste > 0 ? [`${word('할증 뒤')} (${waste}%)`] : [])],
      ...lines.map((l) => [l.sys, itemOf(l, word), l.size || (long(l) ? word('굵기 모름') : ''), long(l) ? 'm' : word('개'), ...l.sums.map((v) => (v ? n(l, v) : '')), n(l, l.all), ...(guess ? [l.guess ? n(l, l.guess) : ''] : []), ...(twin ? [l.twin > 0.005 ? n(l, l.twin) : ''] : []), ...(waste > 0 ? [n(l, long(l) ? l.all * (1 + waste / 100) : l.all)] : [])]),
    ];
  }
}
