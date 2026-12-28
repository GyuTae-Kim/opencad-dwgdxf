/**
 * 면적 산출 근거의 PDF(AREABASIS — 798차): 층마다 한 쪽에 방들의 그림을 제자리에 놓고 오른쪽에 그 조각들의 표를 적는다. 그림이 작아 치수를 읽을 수 없으면 그 층은 방마다 한 쪽이다. 끝에 소계와
 * 합계만의 표가 있다. 종이는 A3 가로이고, 그림은 고를 수 있는 축척 가운데 자리에 드는 가장 큰 것으로 놓는다. 정한 것이다
 */
import { dimText } from '../edit/basis/figure';
import { SHEET_SCALES } from '../edit/batch/sheetpaper';
import { flattenPiece } from '../edit/geom/curve';
import type { PaperPicture, PaperTable } from '../edit/util/papertable';
import type { AreaBasis, Item } from './basis';
import type { Word } from './changewords';
import { PdfWriter } from './export';
import { H, TEXT, W, slot, textPage } from './setpdf';

/** 그림의 자리(mm)와 글자의 높이, 읽을 수 있는 가장 작은 글자 */
const AREA = { x: 10, y: 12, w: 270, h: 254 };
const [LETTER, LEAST] = [2.4, 1.15];

interface Look {
  picture: PaperPicture;
  scale: string;
  /** 가장 작은 치수의 글자(mm) */
  least: number;
}

/** 방들을 자리에 맞춰 놓은 그림 */
export function pictureOf(b: AreaBasis, items: readonly Item[]): Look {
  const rings = items.map((x) => x.loops.map((l) => l.flatMap((p) => flattenPiece(p, Math.sqrt(x.area) / 3000))));
  const all = rings.flat(2);
  const [x0, y0, x1, y1] = all.reduce((m, p) => [Math.min(m[0]!, p.x), Math.min(m[1]!, p.y), Math.max(m[2]!, p.x), Math.max(m[3]!, p.y)], [Infinity, Infinity, -Infinity, -Infinity]) as [number, number, number, number];
  // 종이 1 mm가 도면 단위로 얼마인지. 단위를 알면 흔한 축척으로
  const need = 1.04 * Math.max((x1 - x0) / AREA.w, (y1 - y0) / AREA.h);
  const mm = b.unit === 'm' ? b.k * 1000 : 0;
  const denom = mm ? SHEET_SCALES.find((d) => d / mm >= need) : undefined;
  const per = denom ? denom / mm : need;
  const at = (p: { x: number; y: number }): [number, number] => [AREA.x + AREA.w / 2 + (p.x - (x0 + x1) / 2) / per, AREA.y + AREA.h / 2 + (p.y - (y0 + y1) / 2) / per];
  const lines: PaperPicture['lines'] = [];
  const texts: PaperPicture['texts'] = [];
  let least = Infinity;
  items.forEach((x, i) => {
    for (const r of rings[i]!) if (r.length) lines.push({ pts: [...r, r[0]!].flatMap(at), weight: 50, aci: 7 });
    const f = b.figure(x, LETTER * per);
    for (const c of f.lines) lines.push({ pts: [at(c.a), at(c.b)].flat(), weight: 13, aci: 5 });
    for (const d of f.dims) {
      if (d.bare) for (const pts of dashes(at(d.a), at(d.b))) lines.push({ pts, weight: 9, aci: 8 });
      const t = dimText(d);
      const [px, py] = at(t.p);
      least = Math.min(least, d.h / per);
      texts.push({ text: d.text, x: px, y: py, h: d.h / per, rot: t.rot, aci: 7 });
    }
    for (const n of f.notes) {
      const [px, py] = at(n.p);
      least = Math.min(least, n.h / per);
      texts.push({ text: n.text, x: px, y: py, h: n.h / per, rot: n.rot, aci: n.tag ? 1 : 7 });
    }
  });
  return { picture: { lines, texts }, scale: denom ? `1/${denom} (A3)` : '', least };
}

/** 높이의 점선: 1.5 mm를 긋고 1 mm를 띄운다 */
function dashes([x0, y0]: [number, number], [x1, y1]: [number, number]): number[][] {
  const l = Math.hypot(x1 - x0, y1 - y0);
  const at = (d: number): number[] => ((t) => [x0 + t * (x1 - x0), y0 + t * (y1 - y0)])(Math.min(1, d / l));
  return Array.from({ length: Math.ceil(l / 2.5) }, (_, i) => [...at(2.5 * i), ...at(2.5 * i + 1.5)]);
}

export interface BasisPdfHooks {
  onDone(n: number, all: number): void;
  live(): boolean;
}

/** 멈추면 null */
export async function basisPdf(b: AreaBasis, title: string, word: Word, { onDone, live }: BasisPdfHooks): Promise<{ blob: Blob; pages: number } | null> {
  const { engine } = b.app;
  const pdf = new PdfWriter(engine);
  const floors = [...new Set(b.good.map((x) => x.floor))].map((f) => b.good.filter((x) => x.floor === f));
  const jobs = floors.flatMap((list) => (list.length > 1 && pictureOf(b, list).least < LEAST ? list.map((x) => [x]) : [list]));
  const add = async (t: PaperTable, name: string): Promise<void> => {
    const text = await engine.paper(t);
    for (let p = 0; p < text.pages; p++) await pdf.add(textPage(text.scene, p, name), undefined, p ? undefined : name);
  };
  const cols = (w: number[], heads: string[], right: ReadonlySet<number>): PaperTable['columns'] => heads.map((h, i) => ({ title: h, w: w[i]!, ...(right.has(i) ? { right: true } : {}) }));
  for (const [i, list] of jobs.entries()) {
    if (!live()) return null;
    const { picture, scale } = pictureOf(b, list);
    const s = b.sheet(word, list);
    const xy = s.columns.length > 5;
    const own = s.rows.filter((_, k) => s.kinds[k] === 'part' || s.kinds[k] === 'sub');
    // 좁은 단에는 비고를 산출식 아래에 이어 적는다. 좌표의 두 칸은 식에 있어 뺀다
    const rows = own.map((r) => (xy ? [r[0]!, r[1]!, [r[4], r[7]].filter(Boolean).join('\n'), r[5] || r[6]!] : [r[0]!, r[1]!, [r[2], r[4]].filter(Boolean).join('\n'), r[3]!]));
    const heads = xy ? [s.columns[0]!, s.columns[1]!, s.columns[4]!, `${s.columns[5]} · ${s.columns[6]}`] : [s.columns[0]!, s.columns[1]!, s.columns[2]!, s.columns[3]!];
    const name = [list[0]!.floor, list.length === 1 ? `${list[0]!.no}. ${list[0]!.name}` : ''].filter(Boolean).join(' · ') || word('면적 산출 근거');
    await add({ w: W, h: H, head: [`${word('면적 산출 근거')} — ${title}`, [name, scale].filter(Boolean).join(' · ')], picture, columns: cols([14, 24, 58, 24], heads, new Set([3])), rows, first: [slot(290)], next: [slot(10), slot(150), slot(290)], size: TEXT }, name);
    onDone(i + 1, jobs.length + 1);
  }
  if (!live()) return null;
  const s = b.sheet(word);
  const n = s.columns.length;
  const rows = s.rows.flatMap((r, k) => (s.kinds[k] === 'part' ? [] : [[r[0]!, r[1]!, n > 5 ? r[4]! : r[2]!, r[n - 2]!, r[n - 1]!]]));
  await add({ w: W, h: H, head: [`${word('면적 산출 근거')} — ${title}`, word('합계')], columns: cols([18, 90, 90, 36, 166], [s.columns[0]!, s.columns[1]!, s.columns[n > 5 ? 4 : 2]!, s.columns[n - 2]!, s.columns[n - 1]!], new Set([3])), rows, first: [slot(10)], next: [slot(10)], size: TEXT }, word('합계'));
  onDone(jobs.length + 1, jobs.length + 1);
  return { blob: await pdf.finish(title), pages: pdf.pages };
}
