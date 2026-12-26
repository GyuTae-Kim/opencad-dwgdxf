/** 809차 시험의 도면 묶음: 평면의 부호 · 일람표 · 상세 기호 · 도면 목록을 용지의 mm로 적어 놓는다. 답은 시험이 적는다 */
import { CheckSet, type Finding, findingText, notesOf } from '../src/app/checkset';
import { fillWith } from '../src/app/checksetpdf';
import { packLw } from '../src/core/lwpoly';
import { MODEL_SPACE, entityDefaults, tableKey } from '../src/core/model';
import { readFacts } from '../src/edit/check/facts';
import { type TableData, createTable, mergeCells, setTexts } from '../src/edit/table/model';
import { addTableOps } from '../src/edit/table/ops';
import { defaultTableStyle } from '../src/edit/table/style';
import { SheetDoc } from './titlesheet';

export type TagShape = 'round' | 'text' | number;
/** 부호를 그리는 법: 객체 하나하나 · 속성이 든 블록 · 분해해 낱낱의 선이 된 것 */
export type How = 'plain' | 'block' | 'lines';

export class CrossDoc extends SheetDoc {
  private serial = 0;
  constructor(readonly name: string) {
    super();
    this.doc.header.set('$INSUNITS', 4);
  }
  layer(name: string, more: object = {}): string {
    if (!this.doc.layers.has(tableKey(name))) this.doc.layers.set(tableKey(name), { ...this.doc.layers.get('0')!, name, handle: this.session.newHandle(), ...more } as never);
    return name;
  }
  /** 이 도면의 표제란: 속성 블록 하나 */
  title(number: string, name: string, more: Record<string, string> = {}): this {
    const at = this.into;
    this.into = this.layout;
    const values = { '도면번호': number, '도면명': name, ...more };
    const put = this.block('표제란', () => this.rect([0, 0, 100, 40]));
    const h = put({ insert: { x: 300, y: 0, z: 0 }, attribs: Object.entries(values).map(([tag, text], i) => ({ ...entityDefaults(), type: 'ATTRIB', handle: this.session.newHandle(), tag, text, insert: { x: 305, y: 30 - 8 * i, z: 0 }, height: 3, rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0, attFlags: 0 })) } as never);
    void h;
    this.into = at;
    return this;
  }
  poly(pts: [number, number][], closed = true): string {
    const p = (x: number, y: number) => ({ x: this.at.x + (x * Math.cos(this.at.turn) - y * Math.sin(this.at.turn)) * this.at.s, y: this.at.y + (x * Math.sin(this.at.turn) + y * Math.cos(this.at.turn)) * this.at.s });
    return this.add({ type: 'LWPOLYLINE', ...packLw(pts.map(([x, y]) => ({ ...p(x, y), bulge: 0, startWidth: 0, endWidth: 0 }))), closed, plinegen: false, constantWidth: 0, elevation: 0 });
  }
  circle(x: number, y: number, r: number): string {
    const { x: ox, y: oy, s, turn } = this.at;
    return this.add({ type: 'CIRCLE', center: { x: ox + (x * Math.cos(turn) - y * Math.sin(turn)) * s, y: oy + (x * Math.sin(turn) + y * Math.cos(turn)) * s, z: 0 }, radius: r * s });
  }
  /** 꼴 하나와 그 안의 글. 글이 둘이면 가운데 줄로 가른다 */
  tag(parts: string | [string, string], x: number, y: number, { shape = 'round', how = 'plain', r = 5, h = 2.5 }: { shape?: TagShape; how?: How; r?: number; h?: number } = {}): void {
    const two = typeof parts !== 'string';
    const draw = (cx: number, cy: number): void => {
      if (shape === 'round') this.circle(cx, cy, r);
      else if (shape !== 'text') {
        const a0 = shape === 4 ? Math.PI / 4 : shape === 3 ? Math.PI / 2 : 0;
        const pts = Array.from({ length: shape }, (_, i): [number, number] => [cx + r * Math.cos(a0 + (2 * Math.PI * i) / shape), cy + r * Math.sin(a0 + (2 * Math.PI * i) / shape)]);
        if (how === 'lines') pts.forEach((p, i) => this.line(...p, ...pts[(i + 1) % shape]!));
        else this.poly(pts);
      }
      if (two) this.line(cx - (shape === 4 ? r * Math.SQRT1_2 : r), cy, cx + (shape === 4 ? r * Math.SQRT1_2 : r), cy);
    };
    const words: [string, number][] = two ? [[parts[0], y + 0.45 * r], [parts[1], y - 0.45 * r]] : [[parts, y]];
    if (how !== 'block') {
      draw(x, y);
      for (const [t, v] of words) this.text(t, x, v, { h, align: 1 });
      return;
    }
    const put = this.block(`TAG${this.name}${++this.serial}`, () => draw(0, 0));
    const { x: ox, y: oy, s, turn } = this.at;
    const p = (u: number, v: number) => ({ x: ox + (u * Math.cos(turn) - v * Math.sin(turn)) * s, y: oy + (u * Math.sin(turn) + v * Math.cos(turn)) * s, z: 0 });
    put({ insert: p(x, y), attribs: words.map(([text, v], i) => ({ ...entityDefaults(), type: 'ATTRIB', handle: this.session.newHandle(), tag: `T${i}`, text, insert: p(x, v), alignPoint: p(x, v), height: h * s, rotation: turn, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 1, valign: 2, attFlags: 0 })) } as never);
  }
  /** 표: 선과 글로 그리거나(drawn) 표 객체로 */
  table(name: string, rows: readonly (readonly string[])[], x: number, top: number, { how = 'drawn', w = 25, h = 8, merges = [], aligns = [0, 1, 2] }: { how?: 'drawn' | 'object' | 'ruled' | 'open' | 'lined'; w?: number; h?: number; merges?: [number, number, number, number][]; /** 선 없는 표의 칸마다의 맞춤(0 왼쪽 · 1 가운데 · 2 오른쪽). 10을 더하면 머리글은 가운데 */ aligns?: number[] } = {}): string[] {
    const cols = rows[0]!.length;
    if (how === 'object') {
      const { x: ox, y: oy, s, turn } = this.at;
      const style = defaultTableStyle(true);
      let data: TableData = createTable({ cols, colWidth: w * s, dataRows: rows.length - 1, rowLines: 1, first: 'title', second: 'header' }, style);
      data = setTexts(data, [{ r: 0, c: 0, text: name }, ...rows.flatMap((r, i) => r.map((text, c) => ({ r: i + 1, c, text })))]);
      data = { ...data, rowHeights: data.rowHeights.map(() => h * s), cells: data.cells.map((c) => ({ ...c, height: 3 * s })) };
      for (const [r0, c0, r1, c1] of merges) data = mergeCells(data, r0 + 1, c0, r1 + 1, c1) ?? data;
      const insert = { x: ox + (x * Math.cos(turn) - (top + h) * Math.sin(turn)) * s, y: oy + (x * Math.sin(turn) + (top + h) * Math.cos(turn)) * s, z: 0 };
      const { ops, table } = addTableOps(this.doc, () => this.session.newHandle(), { data, style, insert, space: this.into, rotation: turn, props: entityDefaults() });
      this.session.commit({ label: 'T', ops });
      return [table.handle];
    }
    if (name) this.text(name, x, top + 3, { h: 4 });
    if (how === 'drawn') return this.grid(x, top, rows[0]!.map(() => w), rows.map(() => h), rows);
    const out: string[] = [];
    // open = 글만, lined = 가로줄만. 칸마다 왼쪽 · 가운데 · 오른쪽으로 맞춘다
    if (how === 'open' || how === 'lined') {
      if (how === 'lined') for (let i = 0; i <= rows.length; i++) this.line(x, top - i * h, x + cols * w, top - i * h);
      const seat = (i: number, c: number): number => ((a) => (a > 9 ? (i ? a - 10 : 1) : a))(aligns[c % aligns.length]!);
      rows.forEach((r, i) => r.forEach((t, c) => t && out.push(this.text(t, x + (c + [0.08, 0.5, 0.92][seat(i, c)]!) * w, top - (i + 0.5) * h, { h: 3, align: seat(i, c) as 0 }))));
      return out;
    }
    for (let i = 0; i <= rows.length; i++) this.line(x, top - i * h, x + cols * w, top - i * h);
    for (let c = 0; c <= cols; c++) this.line(x + c * w, top, x + c * w, top - rows.length * h);
    rows.forEach((r, i) => r.forEach((t, c) => t && out.push(this.text(t, x + (c + 0.5) * w, top - (i + 0.5) * h, { h: 3, align: 1 }))));
    return out;
  }
}

/** 도면들을 한꺼번에 점검한 것. 도면끼리 견준 것만 글로: 「파일 | 갈래 | 내용」 */
export function crossed(docs: readonly CrossDoc[], change: (set: CheckSet) => void = () => {}): { set: CheckSet; said: string[]; notes: string[] } {
  const set = new CheckSet({} as never);
  set.add(docs.map((d) => ({ name: `${d.name}.dwg`, folder: '', size: 1, arrayBuffer: async () => new ArrayBuffer(0) })), []);
  for (const f of set.files) Object.assign(f, { state: 'done', facts: readFacts(docs.find((d) => `${d.name}.dwg` === f.file.name)!.doc) });
  set.gather();
  change(set);
  set.gather();
  const word = (s: string): string => s;
  const fill = fillWith(word);
  const kinds = new Set(['tag', 'call', 'lone', 'index', 'vague']);
  const text = (f: Finding): string => `${f.file?.file.name.replace('.dwg', '') ?? ''} | ${findingText(f, word, fill)}`;
  return { set, said: set.findings.filter((f) => kinds.has(f.kind)).map(text).sort(), notes: set.files.flatMap((f) => notesOf(f, word, fill, 0, set).filter((t) => !/^(?:플롯|찾지 못했지만)/.test(t)).map((t) => `${f.file.name.replace('.dwg', '')} | ${t}`)) };
}
export { MODEL_SPACE };
