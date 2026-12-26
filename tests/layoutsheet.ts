/** 배치 한꺼번에 만들기(LAYOUTSET — 801차)의 시험 도면: 뷰포트 여럿과 표제란이 든 배치 하나, 모형의 자리들 */
import { type InsertEntity, type ViewportEntity, entityDefaults, tableKey } from '../src/core/model';
import { type Rect, newViewport } from '../src/edit/filecmds/layoutgeom';
import { SheetDoc } from './titlesheet';

export class LayoutDoc extends SheetDoc {
  readonly slots: string[] = [];
  title = '';
  caps: string[] = [];
  layer(name: string, more: object = {}): void {
    this.doc.layers.set(tableKey(name), { ...this.doc.layers.get('0')!, name, handle: this.session.newHandle(), ...more } as never);
  }
  /** A3 배치에 뷰포트들과, 속성이 든 표제란, 뷰포트마다의 제목 글을 */
  frame(rects: readonly Rect[], denom: number, frozen: readonly string[] = []): this {
    const lay = this.doc.layouts.find((l) => l.name === '배치 1')!;
    Object.assign(lay.plot, { paperWidth: 420, paperHeight: 297, margins: [0, 0, 0, 0], rotation: 0, scaleNumerator: 1, scaleDenominator: 1, plotOrigin: { x: 0, y: 0 }, paperUnits: 1, standardScaleType: 16 });
    Object.assign(lay, { limitsMin: { x: 0, y: 0 }, limitsMax: { x: 420, y: 297 } });
    this.into = this.layout;
    this.add(Object.assign(newViewport([0, 0, 420, 297], { handle: '', id: 1 }), { status: 1, handle: this.session.newHandle() }));
    rects.forEach((r, i) => {
      const { handle: _, ...v } = newViewport(r, { handle: '', id: i + 2, scale: 1 / denom }) as ViewportEntity;
      this.slots.push(this.add({ ...v, layer: '뷰포트', frozenLayers: [...frozen], viewCenter: { x: 9e6, y: 9e6 } }));
      this.caps.push(this.text(rects.length > 1 ? `상세 1/${denom}` : `1층 평면도  S=1:${denom}`, r[0], r[1] - 6, { h: 4 }));
    });
    const tag = (t: string, text: string, x: number): object => ({ ...entityDefaults(), type: 'ATTRIB', layer: '0', handle: this.session.newHandle(), insert: { x, y: 5, z: 0 }, height: 3, text, tag: t, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0, attFlags: 0 });
    this.title = this.block('도곽', () => void this.rect([5, 2, 415, 14]))({ attribs: [tag('도면번호', 'A-109', 10), tag('도면명', '1층 평면도', 80), tag('축척', `1/${denom}`, 200), tag('날짜', '2025.01.05', 260), tag('개정', '3', 330)] as never } as Partial<InsertEntity>);
    this.into = '*MODEL_SPACE';
    return this;
  }
}
