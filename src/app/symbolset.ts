/**
 * 여러 도면의 기호를 한 표로(SYMBOLCOUNT — 808차): 지금 도면에서 세는 기호를 다른 도면 파일과 열린 도면에서도 찾아 도면마다의 수와 합계를 낸다. 화면 없이 돈다. 정한 것이다
 *  - 열린 도면에서 비슷한 것을 세기로 했거나 뺀 것은 따른다. 파일은 꼭 같은 것만 센다. 비슷한 것이 몇 개인지 말한다
 *  - 더하고 읽고 멈추는 것은 manyfiles.ts
 */
import type { App } from './app';
import type { DocState } from './docstate';
import { type ManyEngine, ManyFiles, type OneFile } from './manyfiles';
import { SymbolCount } from './symbolcount';

export interface SymbolFile extends OneFile {
  /** 기호의 이름표마다의 수와 비슷한 것의 수 */
  n: Map<string, number>;
  near: number;
}

export class SymbolSet extends ManyFiles<SymbolFile> {
  constructor(
    readonly base: SymbolCount,
    engine: () => ManyEngine,
  ) {
    super(base, engine);
  }
  protected get by(): string {
    return JSON.stringify(this.base.used().map((k) => [k.id, k.opt]));
  }
  protected blank = (): Pick<SymbolFile, 'n' | 'near'> => ({ n: new Map(), near: 0 });
  protected async count(f: SymbolFile, app: App, st: DocState, open: boolean): Promise<void> {
    const mine = (): object => (({ yes, no, mm }) => ({ yes, no, mm }))(new SymbolCount(app, st).own);
    const q = new SymbolCount(app, st, { ...(open ? mine() : {}), room: false });
    q.all = this.base.all;
    q.own.use = [...this.base.own.use];
    if (!(await q.run())) throw new Error('scene');
    f.n = new Map(q.seen.map((s) => [s.kept.id, s.hits.length]));
    [f.near, f.bare] = [q.seen.reduce((n, s) => n + s.near.length, 0), q.mm === null];
  }

  /** 줄들을 글로: 첫 줄이 머리글 */
  sheet(word: (ko: string) => string): string[][] {
    return [
      [word('기호'), ...this.names(), word('합계')],
      ...this.base.seen.map(({ kept, hits }) => ((l) => [kept.name, ...l.map(String), String(l.reduce((a, b) => a + b, 0))])([hits.length, ...this.done.map((f) => f.n.get(kept.id) ?? 0)])),
    ];
  }
}
