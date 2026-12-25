/** 796차 시험의 도면 틀: 칸과 글을 용지의 mm로 적어 모형이나 배치에 놓는다. 답은 시험이 적는다 */
import { type CadDocument, type Entity, type InsertEntity, MODEL_SPACE, entityDefaults, tableKey } from '../src/core/model';
import { packLw } from '../src/core/lwpoly';
import { createNewDocument } from '../src/core/newdoc';
import { EditSession } from '../src/edit/session';

type Rect = [number, number, number, number];
export interface TextOptions {
  h?: number;
  /** 0 왼쪽 · 1 가운데 · 2 오른쪽 */
  align?: 0 | 1 | 2;
  layer?: string;
}

export class SheetDoc {
  readonly doc: CadDocument = createNewDocument('metric');
  readonly session = new EditSession(this.doc, () => {});
  readonly layout: string;
  /** 놓을 공간이나 블록 */
  into = MODEL_SPACE;
  /** 용지 mm → 놓을 자리 */
  at = { x: 0, y: 0, s: 1, turn: 0 };

  constructor() {
    const l = this.doc.layouts.find((x) => tableKey(x.blockName) !== MODEL_SPACE)!;
    l.name = '배치 1';
    this.layout = tableKey(l.blockName);
  }
  private readonly p = (x: number, y: number) => {
    const { x: ox, y: oy, s, turn } = this.at;
    return { x: ox + (x * Math.cos(turn) - y * Math.sin(turn)) * s, y: oy + (x * Math.sin(turn) + y * Math.cos(turn)) * s, z: 0 };
  };
  add(e: object): string {
    const handle = this.session.newHandle();
    this.session.commit({ label: 'ADD', ops: [{ kind: 'add', block: this.into, entity: { ...entityDefaults(), handle, ...e } as Entity }] });
    return handle;
  }
  line = (x0: number, y0: number, x1: number, y1: number): string => this.add({ type: 'LINE', start: this.p(x0, y0), end: this.p(x1, y1) });
  rect([x0, y0, x1, y1]: Rect): string {
    const pts = [this.p(x0, y0), this.p(x1, y0), this.p(x1, y1), this.p(x0, y1)].map(({ x, y }) => ({ x, y, bulge: 0, startWidth: 0, endWidth: 0 }));
    return this.add({ type: 'LWPOLYLINE', ...packLw(pts), closed: true, plinegen: false, constantWidth: 0, elevation: 0 });
  }
  text(text: string, x: number, y: number, { h = 2, align = 0, layer = '0' }: TextOptions = {}): string {
    const p = this.p(x, y);
    return this.add({ type: 'TEXT', layer, insert: p, ...(align ? { alignPoint: p } : {}), halign: align, valign: align ? 2 : 0, height: h * this.at.s, text, rotation: this.at.turn, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0 });
  }
  mtext(text: string, x: number, y: number, { h = 2, attachment = 1 }: { h?: number; attachment?: number } = {}): string {
    return this.add({ type: 'MTEXT', insert: this.p(x, y), height: h * this.at.s, width: 0, attachment, drawingDirection: 1, text, style: 'Standard', rotation: this.at.turn, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 });
  }
  /** 표의 칸들: 왼쪽 위에서 시작해 줄마다. 글은 가운데. 빈 글은 비운 칸이고, 이름 칸은 작은 글자(앞에 .을 붙인다) */
  grid(x: number, top: number, widths: readonly number[], heights: readonly number[], rows: readonly (readonly string[])[]): string[] {
    const out: string[] = [];
    let y = top;
    rows.forEach((row, r) => {
      let at = x;
      row.forEach((t, c) => {
        const [w, h] = [widths[c]!, heights[r] ?? heights[0]!];
        this.rect([at, y - h, at + w, y]);
        const small = t.startsWith('.');
        if (t) out.push(this.text(small ? t.slice(1) : t, at + w / 2, y - h / 2, { h: small ? 2 : 3, align: 1 }));
        at += w;
      });
      y -= heights[r] ?? heights[0]!;
    });
    return out;
  }
  /** 블록 정의 하나를 만들고, 채운 뒤 놓는다 */
  block(name: string, fill: () => void): (more?: Partial<InsertEntity>) => string {
    const [key, home, at] = [tableKey(name), this.into, this.at];
    const [record, handle, end] = [this.session.newHandle(), this.session.newHandle(), this.session.newHandle()];
    this.session.commit({ label: 'B', ops: [{ kind: 'blockRecord', key, before: null, after: { name, handle: record, flags: 0, insertUnits: 0, explodable: true, scalable: true } as never }, { kind: 'blockDef', key, before: null, after: { name, handle, recordHandle: record, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [], endHandle: end } as never }] });
    [this.into, this.at] = [key, { x: 0, y: 0, s: 1, turn: 0 }];
    fill();
    [this.into, this.at] = [home, at];
    return (more = {}) => {
      const { s, turn } = this.at;
      return this.add({ type: 'INSERT', block: name, insert: this.p(0, 0), scale: { x: s, y: s, z: s }, rotation: turn, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [], ...more });
    };
  }
}
/** 읽은 줄을 「이름=값」으로 */
export const told = (rows: readonly { cells: readonly { tag: string; value: string; hold?: string }[] }[]): string[][] => rows.map((r) => r.cells.map((c) => `${c.tag}=${c.value}${c.hold ? ` (${c.hold})` : ''}`));
