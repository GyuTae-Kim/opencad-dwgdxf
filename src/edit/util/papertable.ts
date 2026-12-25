/**
 * 글로 된 표를 종이 쪽들에 나눠 놓은 도면(791차 — 여러 도면 비교의 PDF). 워커에서 돈다. 단위는 mm이고 쪽은 오른쪽으로 늘어놓는다.
 * 칸의 글은 폭에 맞춰 줄을 바꾸고 줄의 높이를 글꼴로 잰다. 한 자리에 다 들지 않는 긴 글은 다음 자리에 이어 적는다: 잘리는 글이 없다
 */
import type { CadDocument, Entity, LineEntity, MTextEntity } from '../../core/model';
import { MODEL_SPACE, entityDefaults } from '../../core/model';
import { createNewDocument } from '../../core/newdoc';
import type { TextEngine } from '../../text/layout';
import { LINE_STEP } from '../../text/linestep';

/** 종이에 그릴 그림(798차 — 면적 산출 근거). 자리와 크기는 첫 쪽의 mm */
export interface PaperPicture {
  /** x, y가 이어진 꺾은선. weight = 선의 굵기(0.01 mm) */
  lines: { pts: number[]; weight: number; aci: number }[];
  /** 가운데를 기준으로 놓는 글. rot = 라디안 */
  texts: { text: string; x: number; y: number; h: number; rot: number; aci: number }[];
}

/** 표가 들 자리 하나: 왼쪽 x와 위아래 y. y는 종이 아래에서 잰다 */
export interface PaperSlot {
  x: number;
  top: number;
  bottom: number;
}
export interface PaperTable {
  w: number;
  h: number;
  /** 쪽마다 위에 적는 글: [큰 글, 작은 글…] */
  head: string[];
  /** 첫 쪽의 색 풀이: 색 막대와 글을 한 줄로 */
  legend?: { x: number; y: number; items: { rgb: number; text: string }[] };
  /** 첫 쪽의 그림 */
  picture?: PaperPicture;
  columns: { title: string; w: number; right?: boolean }[];
  rows: string[][];
  /** 첫 쪽과 그다음 쪽들에서 표가 들 자리(단) */
  first: PaperSlot[];
  next: PaperSlot[];
  /** 글자의 높이 */
  size: number;
}

/** 쪽과 쪽의 사이 */
export const PAPER_GAP = 10;
const PAD = 1;

const escaped = (t: string): string => t.replace(/\\/g, '\\\\').replace(/[{}]/g, (c) => `\\${c}`).replace(/\n/g, '\\P');

/** 표에 든 글을 모두 담은 도면. 글꼴 조각을 먼저 받는 데 쓴다 */
export function paperWords({ head, legend, columns, rows, picture }: PaperTable): CadDocument {
  const doc = createNewDocument('metric');
  doc.blocks.get(MODEL_SPACE)!.entities.push(note([...head, ...(legend?.items.map((g) => g.text) ?? []), ...columns.map((c) => c.title), ...rows.flat(), ...(picture?.texts.map((t) => t.text) ?? [])].join('\n'), 0, 0, 0, 1, 'W'));
  return doc;
}

const note = (text: string, x: number, y: number, width: number, height: number, handle: string, aci = 7, right = false): MTextEntity =>
  ({ ...entityDefaults(), layer: '0', color: { aci }, handle, type: 'MTEXT', insert: { x, y, z: 0 }, height, width, attachment: right ? 3 : 1, drawingDirection: 1, text: escaped(text), style: 'Standard', rotation: 0, lineSpacingStyle: 1, lineSpacingFactor: 1, backgroundFlags: 0, backgroundScale: 1.5 }) as MTextEntity;

export function layPaper(t: PaperTable, engine: TextEngine): { doc: CadDocument; pages: number } {
  const doc = createNewDocument('metric');
  const list: Entity[] = doc.blocks.get(MODEL_SPACE)!.entities;
  const style = doc.textStyles.get('STANDARD');
  const id = (): string => `P${list.length.toString(16)}`;
  const lay = (text: string, height: number, width: number) => engine.layoutMText({ text: escaped(text), height, width, attachment: 1, lineSpacingStyle: 1, lineSpacingFactor: 1, style });
  const wide = (text: string, height: number): number => ((l) => Math.max(0, l.maxX - Math.min(0, l.minX)))(lay(text, height, 0));
  /** 폭보다 긴 낱말(빈칸 없는 파일 이름)은 폭에 드는 만큼씩 나눈다 */
  const broken = (text: string, height: number, width: number): string =>
    text
      .split(/([ \n])/)
      .map((word) => {
        if (word.length < 4 || wide(word, height) <= width) return word;
        const out: string[] = [];
        for (let rest = [...word]; rest.length; ) {
          let [lo, hi] = [1, rest.length];
          while (lo < hi) {
            const mid = (lo + hi + 1) >> 1;
            if (wide(rest.slice(0, mid).join(''), height) <= width) lo = mid;
            else hi = mid - 1;
          }
          out.push(rest.slice(0, lo).join(''));
          rest = rest.slice(lo);
        }
        return out.join('\n');
      })
      .join('');
  const tall = (text: string, height: number, width: number): number => {
    if (!text) return height;
    const l = lay(text, height, width);
    return height + Math.max(0, Math.round((l.maxY - l.minY - height) / (height * LINE_STEP))) * height * LINE_STEP;
  };
  const line = (x0: number, x1: number, y: number, color: { aci: number; rgb?: number }, lineweight = 9): void => void list.push({ ...entityDefaults(), layer: '0', color, lineweight, handle: id(), type: 'LINE', start: { x: x0, y, z: 0 }, end: { x: x1, y, z: 0 } } as LineEntity);

  for (const { pts, weight, aci } of t.picture?.lines ?? []) for (let i = 0; i + 3 < pts.length; i += 2) list.push({ ...entityDefaults(), layer: '0', color: { aci }, lineweight: weight, handle: id(), type: 'LINE', start: { x: pts[i]!, y: pts[i + 1]!, z: 0 }, end: { x: pts[i + 2]!, y: pts[i + 3]!, z: 0 } } as LineEntity);
  for (const { text, x, y, h, rot, aci } of t.picture?.texts ?? []) list.push({ ...note(text, x, y, 0, h, id(), aci), attachment: 5, rotation: rot });

  const { size, columns, legend } = t;
  let mark = legend?.x ?? 0;
  for (const { rgb, text } of legend?.items ?? []) {
    line(mark, mark + 6, legend!.y - size / 2, { aci: 7, rgb }, 70);
    list.push(note(text, mark + 7.5, legend!.y, 0, size, id()));
    mark += 12 + wide(text, size);
  }
  const inner = columns.map((c) => c.w - 2 * PAD);
  const width = columns.reduce((n, c) => n + c.w, 0);
  const rowTall = (cells: readonly string[]): number => cells.reduce((m, s, i) => Math.max(m, tall(s, size, inner[i]!)), size) + 2.4 * PAD;
  const put = (cells: readonly string[], x: number, y: number): void => {
    let at = x;
    cells.forEach((s, i) => {
      const { w, right } = columns[i]!;
      if (s) list.push(note(s, right ? at + w - PAD : at + PAD, y - 1.2 * PAD, inner[i]!, size, id(), 7, right));
      at += w;
    });
  };
  let page = -1;
  let slots: PaperSlot[] = [];
  let slot: PaperSlot = { x: 0, top: 0, bottom: 0 };
  let y = 0;
  const titles = columns.map((c, i) => broken(c.title, size, inner[i]!));
  const titleTall = rowTall(titles);
  const turn = (): void => {
    if (!slots.length) {
      page++;
      slots = [...(page ? t.next : t.first)];
      const left = page * (t.w + PAPER_GAP);
      let top = t.h - 9;
      t.head.forEach((s, i) => {
        const h = i ? 2.4 : 4;
        const text = broken(s, h, t.w - 20);
        if (s) list.push(note(text, left + 10, top, t.w - 20, h, id()));
        top -= tall(text, h, t.w - 20) + 2;
      });
    }
    const s = slots.shift()!;
    slot = { ...s, x: s.x + page * (t.w + PAPER_GAP) };
    y = slot.top;
    if (columns.some((c) => c.title)) {
      put(titles, slot.x, y);
      y -= titleTall;
    }
    line(slot.x, slot.x + width, y, { aci: 8 });
  };
  turn();
  const room = (s: PaperSlot): number => s.top - s.bottom - titleTall;
  // 뒤쪽들의 자리가 첫 쪽의 자리보다 좁지 않다
  const most = t.next.reduce((m, s) => Math.max(m, room(s)), 0);
  const work = [...t.rows].reverse().map((cells) => cells.map((s, i) => broken(s, size, inner[i]!)));
  while (work.length) {
    const cells = work.pop()!;
    const need = rowTall(cells);
    if (need > most && cells.some((s) => s.length > 1)) {
      // 빈 쪽에도 들지 않는 긴 글: 반으로 나눠 이어 적는다
      const half = cells.map((s) => [...s].slice(0, Math.ceil([...s].length / 2)).join(''));
      work.push(cells.map((s, i) => s.slice(half[i]!.length)), half);
      continue;
    }
    if (y - need < slot.bottom && y < slot.top - titleTall - 1e-6) turn();
    // 좁은 자리에 들지 않으면 넓은 자리까지 넘긴다
    while (room(slot) < need && need <= most) turn();
    put(cells, slot.x, y);
    y -= need;
    line(slot.x, slot.x + width, y, { aci: 254 });
  }
  return { doc, pages: page + 1 };
}
