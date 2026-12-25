/**
 * 비교 화면에 띄우는 바뀐 것의 번호(788차). 바뀐 것 목록이 열린 동안 보이고, 도면에는 넣지 않는다(넣는 것은 comparemarks.ts). 놓는 규칙은 edit/compare/callouts.ts에 있다.
 * AutoCAD의 도면 비교에는 번호가 없어 모두 정한 것이다.
 *
 *  - 목록 · 표 · CSV와 같은 번호다. 판에서 갈래를 거르면 그 갈래만 보인다
 *  - 글의 크기는 확대해도 그대로이고, 보기가 바뀔 때마다 다시 놓는다. 한 번 놓는 데 오래 걸리는 도면이면 움직이는 동안은 감추고 멈춘 뒤에 놓는다
 *  - 도면에 번호를 넣었으면 그것이 보이므로 화면의 것은 감춘다. 앞 도면만 보는 동안에도 감춘다
 *  - 누르면 목록의 그 줄을 고른다(789차). 화면은 옮기지 않는다. 묶은 번호는 고른 번호의 다음 것이라, 이어 누르면 차례로 넘어간다
 *  - 자리가 없어 적지 않은 번호가 몇 개인지 판에 알린다(789차)
 */
import { MODEL_SPACE } from '../core/model';
import { type Callout, type Item, type Layout, layoutCallouts } from '../edit/compare/callouts';
import { type Figure, figureOf } from '../edit/compare/figures';
import type { Box } from '../edit/compare/sets';
import type { CompareList } from './comparelist';
import { type Pt, type QuickPaint, canvasUiFont } from './view';

/** 이보다 작게 보이는 것은 상자로 본다(px) */
const SMALL = 6;
/** 한 번에 꺾은선으로 바꾸는 객체의 수. 나머지는 상자로 보이고 다음 번에 바꾼다 */
const STEP = 3000;
/** 놓는 데 이보다 오래 걸렸으면(ms) 움직이는 동안 감춘다 */
const SLOW = 14;
const SETTLE = 160;
/** 번호의 둘레에서 이만큼 떨어져 눌러도 그 번호다(px): 마우스, 손가락(18픽셀 높이가 44가 되게) */
const NEAR = [1, 13] as const;
/** 두 번 누르기의 두 번째 누르기로 볼 사이(ms)와 거리(px) */
const TWICE = [450, 24] as const;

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
  private pressed: { time: number; s: Pt } | null = null;

  constructor(private readonly l: CompareList) {}

  /** 화면의 것이 보일 때인지 */
  get live(): boolean {
    const { l } = this;
    const { app, s } = l;
    return this.shown && !this.hidden && !s.closed && app.active === s.st && s.st.space === (s.home ?? MODEL_SPACE) && !s.st.msVp && !s.st.blockEdit && !!l.changes?.length && !l.marks.numbered;
  }

  /** 그 자리의 번호. 손가락이면 가까운 것 */
  private at({ x, y }: Pt, touch: boolean): Callout | null {
    const off = ({ box: b }: Callout): number => Math.max(b.minX - x, x - b.maxX, b.minY - y, y - b.maxY, 0);
    const near = this.last.list.filter((c) => off(c) <= NEAR[+touch]!).sort((a, b) => off(a) - off(b));
    return near[0] ?? null;
  }
  /** 그 자리에 번호가 있는지. press면 목록의 그 줄로 간다 */
  hit(s: Pt, touch: boolean, press: boolean): boolean {
    const now = performance.now();
    // 고르면 묶음에서 빠져 번호가 자리를 옮긴다: 두 번 누르기의 두 번째가 그 아래의 객체에 닿지 않게
    if (press && this.pressed && now - this.pressed.time < TWICE[0] && Math.hypot(s.x - this.pressed.s.x, s.y - this.pressed.s.y) <= TWICE[1]) return true;
    const c = this.live ? this.at(s, touch) : null;
    if (c && press) {
      this.pressed = { time: now, s };
      const { picked } = this.l;
      this.l.panel.goTo(c.nos.find((n) => picked !== null && n > picked) ?? c.nos[0]!);
    }
    return !!c;
  }

  paint(q: QuickPaint): void {
    if (!this.live) {
      this.last = { list: [], aside: [] };
      this.of = [];
      this.l.panel.tellAside(null);
      return;
    }
    const { app, s } = this.l;
    const { view } = app;
    const world = view.visibleWorld();
    const { list } = this.l.spots(this.l.kind);
    const key = [...world, view.pixelSize(), q.area.x1, q.area.y1, ...q.covers.flatMap((b) => [b.x0, b.y0, b.x1, b.y1]), document.documentElement.lang].join();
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
      this.l.panel.tellAside(this.last.aside.length);
      if (more) {
        this.of = [];
        view.requestOverlay();
      }
    }
    const over = q.cursor && this.l.app.idle ? this.at(q.cursor, false) : null;
    for (const c of this.last.list) draw(q, c, c === over);
  }

  /** 자리를 정한다. 아직 상자로만 본 것이 남았으면 true */
  private place({ g, W, area, covers }: QuickPaint, [x0, y0, x1, y1]: readonly number[], list: ReturnType<CompareList['spots']>['list']): boolean {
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
    this.last = layoutCallouts(items, boxOf(area), covers.map(boxOf), size, W(0, 0));
    g.restore();
    return left <= 0;
  }
}

const boxOf = (b: { x0: number; y0: number; x1: number; y1: number }): Box => ({ minX: b.x0, minY: b.y0, maxX: b.x1, maxY: b.y1 });

/** 번호 하나: 묶은 것을 두르는 점선, 제 것까지의 줄, 글. over = 커서가 그 위에 있다 */
function draw({ g, dark }: QuickPaint, { text, box, link: [a, b], round, on }: Callout, over: boolean): void {
  const ink = on ? (dark ? '#ffe14d' : '#8a6500') : dark ? '#ffa04d' : '#b34700';
  g.save();
  g.strokeStyle = g.fillStyle = ink;
  g.lineWidth = on || over ? 2 : 1.2;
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
