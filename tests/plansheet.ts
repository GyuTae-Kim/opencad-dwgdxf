/** 802차 시험의 평면: 벽을 네모의 겉선으로, 개구부를 끊긴 자리로 그린다. 답은 시험이 적는다 */
import { finalizeDocument } from '../src/core/finalize';
import { type CadDocument, type DimensionEntity, MODEL_SPACE, tableKey } from '../src/core/model';
import { DocState } from '../src/app/docstate';
import { EditSession } from '../src/edit/session';
import { pickerOf } from './app/nestmodel';
import { SheetDoc } from './titlesheet';

export class PlanDoc extends SheetDoc {
  now = '0';
  layer(name: string, more: object = {}): this {
    if (!this.doc.layers.has(tableKey(name))) this.doc.layers.set(tableKey(name), { ...this.doc.layers.get('0')!, name, handle: this.session.newHandle(), ...more } as never);
    this.now = name;
    return this;
  }
  override add(e: object): string {
    return super.add({ layer: this.now, ...e });
  }
  /** 이어진 선들 */
  path(...pts: [number, number][]): string[] {
    return pts.slice(1).map((p, i) => this.line(...pts[i]!, ...p));
  }
  arc(x: number, y: number, r: number, a0: number, a1: number): string {
    const { x: ox, y: oy, s } = this.at;
    return this.add({ type: 'ARC', center: { x: ox + x * s, y: oy + y * s, z: 0 }, radius: r * s, startAngle: (a0 * Math.PI) / 180, endAngle: (a1 * Math.PI) / 180 });
  }
  /** 이름표가 아래와 왼쪽에 달린 축 */
  axis(name: string, at: number, flat: boolean, from: number, to: number): void {
    const [a, b] = flat ? [[from, at], [to, at]] : [[at, from], [at, to]];
    this.line(a![0]!, a![1]!, b![0]!, b![1]!);
    const c = flat ? [from - 400, at] : [at, from - 400];
    const { x, y, s } = this.at;
    this.add({ type: 'CIRCLE', center: { x: x + c[0]! * s, y: y + c[1]! * s, z: 0 }, radius: 400 * s });
    this.text(name, c[0]!, c[1]!, { h: 300, align: 1, layer: this.now });
  }
  /**
   * 바깥 8,000 × 6,000에 오른쪽 위가 3,000 × 2,000 비어 ㄴ자인 평면. 벽 200, 아래 벽에 창(2,000 ~ 3,500)과 문(6,000 ~ 6,900), 들어간 면에 창(5,800 ~ 7,000), x = 5,000에 칸막이 100(문 200 ~ 1,100)
   */
  house(): this {
    this.layer('벽체');
    this.path([2000, 0], [0, 0], [0, 6000], [5000, 6000], [5000, 4000], [5800, 4000], [5800, 3800], [5050, 3800], [5050, 1100], [4950, 1100], [4950, 3800], [4800, 3800], [4800, 5800], [200, 5800], [200, 200], [2000, 200], [2000, 0]);
    this.path([3500, 0], [6000, 0], [6000, 200], [3500, 200], [3500, 0]);
    this.path([6900, 0], [8000, 0], [8000, 4000], [7000, 4000], [7000, 3800], [7800, 3800], [7800, 200], [6900, 200], [6900, 0]);
    this.layer('창호');
    for (const y of [0, 80, 120, 200]) this.line(2000, y, 3500, y);
    // 창대는 벽이 끊긴 자리보다 넓다
    this.line(1920, -60, 3580, -60);
    for (const y of [3900, 3940]) this.line(5800, y, 7000, y);
    this.line(6000, 200, 6000, 1100);
    this.arc(6000, 200, 900, 0, 90);
    return this.layer('0');
  }
  axes(): this {
    this.layer('중심선');
    [100, 5000, 7900].forEach((x, i) => this.axis(`X${i + 1}`, x, false, -5000, 7000));
    [100, 3900, 5900].forEach((y, i) => this.axis(`Y${i + 1}`, y, true, -5000, 9000));
    return this.layer('0');
  }
}

export const dimsIn = (doc: CadDocument): DimensionEntity[] => doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is DimensionEntity => e.type === 'DIMENSION');

/** 화면 없는 앱 */
export function planApp(d: SheetDoc) {
  finalizeDocument(d.doc);
  const st = new DocState(1, d.doc, '평면.dwg', 0, 0);
  st.session = new EditSession(d.doc, () => void st.gen++);
  const app = { active: st, docs: [st], cmd: { print() {} }, view: { overlay: {} }, commitHooks: [], activated: new Set<() => void>(), pickerFor: () => pickerOf(d.doc) };
  return { st, app: app as never as import('../src/app/app').App };
}
export const ctx = (): import('../src/app/app').CommandContext => ({ group: Math.random(), print() {} }) as never;
