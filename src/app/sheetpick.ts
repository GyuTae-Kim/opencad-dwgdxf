/**
 * 「모형에 든 도면」에서 테두리를 도면에서 직접 집기와, 도면마다 고른 용지와 축척(798차). AutoCAD에서 찾지 못한 기능이라 모두 정한 것이다.
 *  - 두 귀는 지금 UCS에 나란한 네모이고 글이 서는 방향은 안의 글을 따른다. 돌려 놓은 도면은 세 귀: 바로 볼 때의 왼쪽 아래 · 오른쪽 아래 · 위쪽 아무 데
 *  - 같은 틀이 다른 자리에 또 있으면 함께 더할지 묻는다(찾기는 edit/batch/modelsheets.ts likeFrames)
 *  - 집은 것과 고른 것은 이 브라우저에 그 파일의 것으로 남는다(filekeep.ts). 도면은 바꾸지 않는다. 고른 용지와 축척은 테두리의 가운데 자리로 찾는다
 */
import { MODEL_SPACE } from '../core/model';
import type { HandFrame, ModelSheet } from '../edit/batch/modelsheets';
import type { SheetFit } from '../edit/batch/sheetpaper';
import type { LinkedRefs } from '../worker/protocol';
import type { App, CommandContext } from './app';
import type { DocState } from './docstate';
import { EngineError } from './engine';
import { fileGet, filePut } from './filekeep';
import { uiFill, uiText } from './i18n-text';
import { NOT_KEPT } from './prefstore';
import { type Ucs, currentUcs, toUcs, toWcs } from './ucs';
import { ask, h, toast } from './ui/dom';
import type { Pt } from './view';

const KEY = 'opencad.sheetpicks.v1';
type Corners = HandFrame['corners'];
interface Kept {
  hand: HandFrame[];
  /** 모든 도면의 용지 */
  all: string;
  /** 도면마다 따로 고른 것과 그 가운데 자리 */
  fits: (SheetFit & Pt)[];
}
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
function readKept(v: unknown): Kept {
  const { hand, all, fits } = (typeof v === 'object' && v ? v : {}) as { hand?: unknown; all?: unknown; fits?: unknown };
  return {
    hand: Array.isArray(hand) ? hand.flatMap((r: unknown) => (Array.isArray(r) && r.length >= 8 && r.slice(0, 8).every(isNum) ? [{ corners: [0, 2, 4, 6].map((i) => ({ x: r[i] as number, y: r[i + 1] as number })) as Corners, turned: r[8] === 1 }] : [])) : [],
    all: typeof all === 'string' ? all : '',
    fits: Array.isArray(fits) ? fits.flatMap((r: unknown) => (Array.isArray(r) && isNum(r[0]) && isNum(r[1]) && typeof r[2] === 'string' && isNum(r[3]) && r[3] >= 0 ? [{ x: r[0], y: r[1], paper: r[2], denom: r[3] }] : [])) : [],
  };
}

/** 이 파일에서 집은 테두리와 고른 용지 */
export class SheetPicks {
  private readonly k: Kept;
  constructor(private readonly st: DocState) {
    this.k = readKept(fileGet(KEY, st));
  }
  get frames(): HandFrame[] {
    return this.k.hand;
  }
  get all(): string {
    return this.k.all;
  }
  add(list: readonly HandFrame[]): void {
    this.k.hand = [...this.k.hand, ...list];
    this.keep();
  }
  drop(i: number): void {
    this.k.hand = this.k.hand.filter((_, n) => n !== i);
    this.keep();
  }
  setAll(paper: string): void {
    this.k.all = paper;
    this.keep();
  }
  private at = (s: ModelSheet) => (p: Pt): boolean => Math.hypot(p.x - (s.corners[0].x + s.corners[2].x) / 2, p.y - (s.corners[0].y + s.corners[2].y) / 2) < 0.01 * s.w;
  /** 이 도면만 따로 고른 것 */
  own(s: ModelSheet): SheetFit {
    const { paper = '', denom = 0 } = this.k.fits.find(this.at(s)) ?? {};
    return { paper, denom };
  }
  /** 쓸 용지와 축척: 따로 고르지 않은 용지는 모두의 것이다 */
  fitOf(s: ModelSheet): SheetFit {
    const own = this.own(s);
    return { ...own, paper: own.paper || this.k.all };
  }
  setFit(s: ModelSheet, to: SheetFit): void {
    const { corners: [a, , c] } = s;
    this.k.fits = [...this.k.fits.filter((p) => !this.at(s)(p)), ...(to.paper || to.denom ? [{ ...to, x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }] : [])];
    this.keep();
  }
  private told = false;
  private keep(): void {
    const { hand, all, fits } = this.k;
    const v = hand.length || all || fits.length ? { hand: hand.map((f) => [...f.corners.flatMap((p) => [p.x, p.y]), ...(f.turned ? [1] : [])]), all, fits: fits.map((f) => [f.x, f.y, f.paper, f.denom]) } : null;
    if (filePut(KEY, this.st, v) || this.told || this.st.doc.format === 'new') return;
    this.told = true;
    toast(NOT_KEPT);
  }
}

/** 두 귀로 집은, UCS에 나란한 네모. 어느 귀부터 눌러도 왼쪽 아래부터 반시계다 */
export function plainBox(u: Ucs, a: Pt, b: Pt): number[] {
  const [p, q] = [toUcs(u, a), toUcs(u, b)];
  const [x0, y0, x1, y1] = [Math.min(p.x, q.x), Math.min(p.y, q.y), Math.max(p.x, q.x), Math.max(p.y, q.y)];
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].flatMap(([x, y]) => ((w) => [w.x, w.y])(toWcs(u, { x: x!, y: y! })));
}
/** 네모의 네 귀를 왼쪽 아래부터 반시계로. 넓이가 없으면 null */
export function frameOf(box: readonly number[]): Corners | null {
  const c = [0, 2, 4, 6].map((i) => ({ x: box[i]!, y: box[i + 1]! })) as Corners;
  const [u, v] = [{ x: c[1].x - c[0].x, y: c[1].y - c[0].y }, { x: c[3].x - c[0].x, y: c[3].y - c[0].y }];
  const area = u.x * v.y - u.y * v.x;
  if (!(Math.abs(area) > 1e-9 * (u.x ** 2 + u.y ** 2 + v.x ** 2 + v.y ** 2))) return null;
  return area > 0 ? c : [c[3], c[2], c[1], c[0]];
}
/** 세 귀로 집은 네모: a → b가 아랫변의 방향이고 c쪽으로 높다. c가 아래쪽이면 a와 b가 윗변이다 */
export function turnedBox(a: Pt, b: Pt, c: Pt): number[] {
  const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const [nx, ny] = [-(b.y - a.y) / l, (b.x - a.x) / l];
  const d = (c.x - a.x) * nx + (c.y - a.y) * ny;
  return [a.x, a.y, b.x, b.y, b.x + d * nx, b.y + d * ny, a.x + d * nx, a.y + d * ny];
}

/** 도면에서 테두리를 집어 더한다. 창에 보일 말을 돌려준다. 그만두면 빈 글 */
export async function pickFrame(app: App, ctx: CommandContext, st: DocState, picks: SheetPicks, refs: LinkedRefs): Promise<string> {
  if (st.space !== MODEL_SPACE) await app.setSpace(MODEL_SPACE);
  if (app.active !== st || st.space !== MODEL_SPACE) return '';
  let frame: HandFrame | null = null;
  for (let three = false; !frame; ) {
    const lines = (box: readonly number[]): { pts: number[]; closed: boolean; dashed: boolean }[] => [{ pts: [...box], closed: true, dashed: true }];
    if (!three) {
      const a = await ctx.getPoint('도면 테두리의 첫 번째 구석 지정 또는 [돌려 놓은 도면은 세 귀로(T)]:', { keywords: [{ key: 'T', label: '세 귀로' }] });
      if ('keyword' in a) {
        three = true;
        continue;
      }
      if (!('point' in a)) return '';
      const box = (q: Pt): number[] => plainBox(currentUcs(st), a.point, q);
      const b = await ctx.getPoint('반대 구석 지정:', { base: a.point, rubber: (q) => lines(box(q)) });
      if (!('point' in b)) return '';
      const corners = frameOf(box(b.point));
      if (corners) frame = { corners, turned: false };
    } else {
      const a = await ctx.getPoint('바로 볼 때의 왼쪽 아래 귀 지정:');
      if (!('point' in a)) return '';
      const b = await ctx.getPoint('오른쪽 아래 귀 지정:', { base: a.point, rubber: (q) => [{ pts: [a.point.x, a.point.y, q.x, q.y], dashed: true }] });
      if (!('point' in b)) return '';
      const c = await ctx.getPoint('위쪽 귀 지정:', { base: b.point, rubber: (q) => lines(turnedBox(a.point, b.point, q)) });
      if (!('point' in c)) return '';
      const corners = frameOf(turnedBox(a.point, b.point, c.point));
      if (corners) frame = { corners, turned: true };
    }
    if (!frame) ctx.print('넓이가 있는 네모가 되게 집으십시오.', 'err');
  }
  let more: HandFrame[];
  try {
    more = await app.engine.sheetLike(st.docId, frame);
  } catch (e) {
    if (!(e instanceof EngineError) || e.code !== 'stale') throw e;
    // 집는 사이 도면을 고쳤거나 창을 거치지 않고 불렀다
    await app.engine.modelSheets(st.docId, refs, picks.frames);
    more = await app.engine.sheetLike(st.docId, frame);
  }
  if (app.active !== st) return '';
  const n = String(more.length);
  const all = more.length > 0 && (await ask('같은 틀이 또 있음', h('p', { translate: 'no' }, uiFill('집은 것과 같은 틀이 놓인 자리를 {0}곳 더 찾았습니다. 함께 더할까요?', n)), [{ label: '함께 더하기', value: 'all', primary: true }, { label: '집은 것만 더하기', value: 'one' }])) === 'all';
  picks.add([frame, ...(all ? more : [])]);
  return all ? uiFill('집은 것과 같은 틀까지 테두리 {0}개를 더했습니다.', String(more.length + 1)) : uiText('집은 테두리를 더했습니다.');
}
