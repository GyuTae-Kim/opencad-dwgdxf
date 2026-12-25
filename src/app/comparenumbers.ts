/**
 * 비교 화면에 띄우는 바뀐 것의 번호(788차). 바뀐 것 목록이 열린 동안 보이고, 도면에는 넣지 않는다(넣는 것은 comparemarks.ts). 놓는 규칙은 edit/compare/callouts.ts에 있다.
 * AutoCAD의 도면 비교에는 번호가 없어 모두 정한 것이다.
 *
 *  - 목록 · 표 · CSV와 같은 번호다. 판에서 갈래를 거르면 그 갈래만 보인다
 *  - 글의 크기는 확대해도 그대로이고, 보기가 바뀔 때마다 다시 놓는다. 한 번 놓는 데 오래 걸리는 도면이면 움직이는 동안은 감추고 멈춘 뒤에 놓는다
 *  - 도면에 번호를 넣었으면 그것이 보이므로 화면의 것은 감춘다. 앞 도면만 보는 동안에도 감춘다
 */
import { MODEL_SPACE } from '../core/model';
import { type Callout, type Item, type Layout, layoutCallouts } from '../edit/compare/callouts';
import { type Figure, figureOf } from '../edit/compare/figures';
import type { Box } from '../edit/compare/sets';
import type { CompareList } from './comparelist';
import { type QuickPaint, canvasUiFont } from './view';

/** 이보다 작게 보이는 것은 상자로 본다(px) */
const SMALL = 6;
/** 한 번에 꺾은선으로 바꾸는 객체의 수. 나머지는 상자로 보이고 다음 번에 바꾼다 */
const STEP = 3000;
/** 놓는 데 이보다 오래 걸렸으면(ms) 움직이는 동안 감춘다 */
const SLOW = 14;
const SETTLE = 160;

export class CompareNumbers {
  /** 화면에 번호를 보인다 */
  shown = true;
  /** 앞 도면만 보고 있다 */
  hidden = false;
  /** 마지막으로 놓은 것(시험 · 확인용) */
  last: Layout = { list: [], aside: [] };
  private key = '';
  private of: unknown[] = [];
  private cost = 0;
  private moved = -Infinity;
  private figs = new WeakMap<object, Figure>();

  constructor(private readonly l: CompareList) {}

  /** 화면의 것이 보일 때인지 */
  get live(): boolean {
    const { l } = this;
    const { app, s } = l;
    return this.shown && !this.hidden && !s.closed && app.active === s.st && s.st.space === MODEL_SPACE && s.st.isModel && !s.st.blockEdit && !!l.changes?.length && !l.marks.numbered;
  }

  paint(q: QuickPaint): void {
    if (!this.live) {
      this.last = { list: [], aside: [] };
      this.of = [];
      return;
    }
    const { app, s } = this.l;
    const { view } = app;
    const world = view.visibleWorld();
    const { list } = this.l.spots(this.l.kind);
    const key = [...world, view.pixelSize(), q.area.x1, q.area.y1, ...q.avoid.flatMap((b) => [b.x0, b.y0, b.x1, b.y1]), document.documentElement.lang].join();
    const of = [list, this.l.picked, s.diffBoxes];
    if (key !== this.key || of.some((x, i) => x !== this.of[i])) {
      const now = performance.now();
      if (this.cost > SLOW && this.key && key !== this.key && now - this.moved > SETTLE) this.moved = now;
      if (this.cost > SLOW && now - this.moved < SETTLE && this.key) {
        // 움직이는 동안은 감추고, 멈춘 뒤에 놓는다
        if (key !== this.key) this.moved = now;
        this.key = key;
        this.of = [];
        this.last = { list: [], aside: [] };
        window.setTimeout(() => view.requestOverlay(), SETTLE + 10);
        return;
      }
      [this.key, this.of] = [key, of];
      const more = this.place(q, world, list);
      this.cost = performance.now() - now;
      if (more) {
        this.of = [];
        view.requestOverlay();
      }
    }
    for (const c of this.last.list) draw(q, c);
  }

  /** 자리를 정한다. 아직 상자로만 본 것이 남았으면 true */
  private place({ g, W, area, avoid }: QuickPaint, [x0, y0, x1, y1]: readonly number[], list: ReturnType<CompareList['spots']>['list']): boolean {
    let left = STEP;
    const px = this.l.app.view.pixelSize();
    const flat = (b: Box): Box => {
      const at = [[b.minX, b.minY], [b.maxX, b.minY], [b.maxX, b.maxY], [b.minX, b.maxY]].map(([x, y]) => W(x!, y!));
      return at.reduce((m, p) => ({ minX: Math.min(m.minX, p.x), minY: Math.min(m.minY, p.y), maxX: Math.max(m.maxX, p.x), maxY: Math.max(m.maxY, p.y) }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
    };
    const items: Item[] = [];
    for (const spot of list) {
      if (spot.box.maxX < x0! || spot.box.minX > x1! || spot.box.maxY < y0! || spot.box.minY > y1!) continue;
      const figs: Figure[] = [];
      for (const p of spot.parts) {
        const { box } = p;
        if (box.maxX < x0! || box.minX > x1! || box.maxY < y0! || box.minY > y1!) continue;
        let f = this.figs.get(p);
        if (!f && Math.max(box.maxX - box.minX, box.maxY - box.minY) > SMALL * px && left > 0) {
          left--;
          this.figs.set(p, (f = figureOf(p.e, box, p.to)));
        }
        figs.push(f?.line ? { box: flat(box), line: f.line.flatMap((v, i, l) => (i % 2 ? [] : ((r) => [r.x, r.y])(W(v, l[i + 1]!)))) } : { box: flat(box), line: null });
      }
      if (figs.length) items.push({ no: spot.no, figs, on: spot.no === this.l.picked });
    }
    g.save();
    g.font = canvasUiFont(11.5);
    const size = (t: string): { w: number; h: number } => ({ w: Math.ceil(g.measureText(t).width) + 10, h: 18 });
    this.last = layoutCallouts(items, boxOf(area), avoid.map(boxOf), size, W(0, 0));
    g.restore();
    return left <= 0;
  }
}

const boxOf = (b: { x0: number; y0: number; x1: number; y1: number }): Box => ({ minX: b.x0, minY: b.y0, maxX: b.x1, maxY: b.y1 });

/** 번호 하나: 묶은 것을 두르는 점선, 제 것까지의 줄, 글 */
function draw({ g, dark }: QuickPaint, { text, box, link: [a, b], round, on }: Callout): void {
  const ink = on ? (dark ? '#ffe14d' : '#8a6500') : dark ? '#ffa04d' : '#b34700';
  g.save();
  g.strokeStyle = g.fillStyle = ink;
  g.lineWidth = on ? 1.8 : 1.2;
  if (round) {
    g.save();
    g.lineWidth = 1;
    g.globalAlpha = 0.7;
    g.setLineDash([4, 3]);
    g.strokeRect(round.minX - 2, round.minY - 2, round.maxX - round.minX + 4, round.maxY - round.minY + 4);
    g.restore();
  }
  g.beginPath();
  g.moveTo(a.x, a.y);
  g.lineTo(b.x, b.y);
  g.stroke();
  g.beginPath();
  g.arc(b.x, b.y, 2, 0, Math.PI * 2);
  g.fill();
  const [w, h] = [box.maxX - box.minX, box.maxY - box.minY];
  g.beginPath();
  g.roundRect(box.minX, box.minY, w, h, 4);
  g.fillStyle = on ? ink : dark ? '#1e2329' : '#ffffff';
  g.fill();
  g.stroke();
  g.fillStyle = on ? (dark ? '#1e2329' : '#ffffff') : ink;
  g.font = canvasUiFont(11.5);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, box.minX + w / 2, box.minY + h / 2 + 0.5);
  g.restore();
}
