/**
 * 점검한 도면들의 PDF 한 벌(여러 도면 점검 — 793차): 첫 쪽은 모든 도면의 표, 그 뒤로 찾은 것이 있는 도면마다 그림(회색 바탕에 구름과 번호)과 그 번호의 목록. 꼴은 여러
 * 도면 비교의 PDF(791차)와 같고, 모두 정한 것이다. 도면에 자리가 없는 것(참조 · 글꼴 · 도면층)은 목록에만 적는다
 */
import type { SheetMarks } from '../edit/check/sheet';
import type { PaperTable } from '../edit/util/papertable';
import type { App } from './app';
import type { Word } from './changewords';
import { CHECKS, type CheckFile, type CheckSet, type Fill, type Finding, MARKED, findingText, kindCounts, notesOf, pathOf } from './checkset';
import { compareSettings } from './compare-vars';
import { dateTimeText } from './datetext';
import { sheetWord } from './drawntext';
import type { EngineClient } from './engine';
import { PdfWriter } from './export';
import { H, LIST, PICTURE, TEXT, W, frontPages, pictureLayers, slot, textPage } from './setpdf';

const TITLE = '내보내기 전에 점검한 도면';

/** {0}에 값을 넣은 글 */
export const fillWith =
  (word: Word): Fill =>
  (text, ...values) =>
    word(text).replace(/\{(\d)\}/g, (_, i: string) => values[+i] ?? '');

/** PDF에 적는 점검하거나 고친 때 */
export const nowText = (): string => dateTimeText(new Date(), { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });

/** 갈래마다의 수: 「빈 뷰포트 2, 표제란의 빈 칸 1」 */
const countsText = (list: readonly Finding[], word: Word): string => kindCounts(list).map(([k, c]) => `${word(CHECKS[k])} ${c}`).join(', ');

/** 도면마다 한 줄인 표. pages = 도면이 시작하는 쪽 */
function summary(set: CheckSet, word: Word, pages: ReadonlyMap<CheckFile, number>, when: string, failed: readonly CheckFile[] = []): PaperTable {
  const fill = fillWith(word);
  const whole = set.findings.filter((f) => !f.file);
  const rows = set.files.map((f, i): string[] => {
    const list = set.of(f);
    const about = [countsText(list, word), ...notesOf(f, word, fill, set.foldedOf(f).length, set), ...(f.failure ? [word(f.failure.info.message)] : []), ...(failed.includes(f) ? [word('그림을 그리지 못했습니다.')] : [])].filter(Boolean).join('\n');
    return [String(i + 1), pathOf(f), f.facts ? String(list.length) : f.failure ? word('못 읽음') : word('아직 점검하지 않음'), about, pages.has(f) ? String(pages.get(f)) : ''];
  });
  const off = (Object.keys(CHECKS) as Finding['kind'][]).filter((k) => !set.on.has(k) || (k === 'layer' && !set.standard));
  return {
    w: W,
    h: H,
    head: [word(TITLE), [when, fill('도면 {0}개', String(set.files.length)), fill('찾은 것 {0}개', String(set.findings.length))].join(' · '), ...(off.length ? [`${word('점검하지 않은 것')}: ${off.map((k) => word(CHECKS[k])).join(', ')}`] : [])],
    columns: [{ title: '', w: 11, right: true }, { title: word('파일'), w: 140 }, { title: word('찾은 것'), w: 30, right: true }, { title: word('내용'), w: 201 }, { title: word('쪽 번호'), w: 18, right: true }],
    rows: [...whole.map((f) => ['', word('묶음 전체'), '', `${word(CHECKS[f.kind])}\n${findingText(f, word, fill)}`, '']), ...rows],
    first: [{ ...slot(10), top: 262 }],
    next: [{ ...slot(10), top: 262 }],
    size: TEXT,
  };
}

/** 도면의 한 공간의 목록 쪽들. picture면 첫 쪽의 왼쪽에 그림이 있다 */
function listing(set: CheckSet, f: CheckFile, no: number, place: string | null, list: readonly Finding[], aside: number, word: Word, picture: boolean): PaperTable {
  const fill = fillWith(word);
  return {
    w: W,
    h: H,
    head: [`${no}. ${pathOf(f)}${place === null ? '' : ` — ${place ? `${word('배치')} ${place}` : word('모형')}`}`, [fill('찾은 것 {0}개', String(list.length)), ...(aside ? [fill('자리가 없어 그림에 적지 않은 번호 {0}개', String(aside))] : []), ...notesOf(f, word, fill, 0, set)].join(' · ')],
    columns: LIST,
    rows: list.map((x) => [String(x.no), `${word(CHECKS[x.kind])}${x.spot && !MARKED.has(x.kind) ? ` · ${x.spot.place ? `${word('배치')} ${x.spot.place}` : word('모형')}` : ''}\n${findingText(x, word, fill)}`]),
    first: picture ? [slot(302)] : [slot(10), slot(156), slot(302)],
    next: [slot(10), slot(156), slot(302)],
    size: TEXT,
  };
}

/** 그림을 놓을 공간들과, 거기에 적을 찾은 것들. 자리가 없는 것은 첫 공간의 목록에 이어 적는다 */
function spacesOf(list: readonly Finding[]): { marks: SheetMarks | null; list: Finding[] }[] {
  const by = new Map<string, { marks: SheetMarks; list: Finding[] }>();
  const loose: Finding[] = [];
  for (const f of list) {
    const { spot } = f;
    if (!spot || !MARKED.has(f.kind) || !spot.boxes.length) {
      loose.push(f);
      continue;
    }
    let s = by.get(spot.space);
    if (!s) by.set(spot.space, (s = { marks: { space: spot.space, place: spot.place, items: [] }, list: [] }));
    s.marks.items.push({ no: f.no, boxes: spot.boxes });
    s.list.push(f);
  }
  const out: { marks: SheetMarks | null; list: Finding[] }[] = [...by.values()];
  if (loose.length) {
    if (out[0]) out[0].list = [...out[0].list, ...loose].sort((a, b) => a.no - b.no);
    else out.push({ marks: null, list: loose });
  }
  return out;
}

export interface CheckPdf {
  blob: Blob;
  pages: number;
  /** 그리지 못한 도면 */
  failed: CheckFile[];
}

/** 멈추면 null */
export async function checkPdf(app: App, engine: Pick<EngineClient, 'checkSheets' | 'paper'>, set: CheckSet, { onDone, live }: { onDone(n: number, all: number): void; live(): boolean }): Promise<CheckPdf | null> {
  const files = set.files.filter((f) => set.of(f).length);
  const props = compareSettings(null);
  const when = nowText();
  const word = await sheetWord(app, (w) => {
    summary(set, w, new Map(), when);
    for (const f of files) listing(set, f, 1, '', set.of(f), 1, w, true);
    ['배치', '번호', '도면', '찾은 것 목록', '그림을 그리지 못했습니다.'].forEach(w);
  });
  const pdf = new PdfWriter();
  const at = new Map<CheckFile, number>();
  const failed: CheckFile[] = [];
  for (const [i, f] of files.entries()) {
    onDone(i, files.length);
    const start = pdf.pages;
    const no = set.files.indexOf(f) + 1;
    const parts = spacesOf(set.of(f));
    try {
      const marks = parts.flatMap((p) => p.marks ?? []);
      const sheets = marks.length ? await engine.checkSheets(f.file.name, await f.file.arrayBuffer(), marks, PICTURE) : [];
      if (!live()) return null;
      for (const [k, { marks: m, list }] of parts.entries()) {
        const sheet = m ? sheets[k] : undefined;
        const text = await engine.paper(listing(set, f, no, m && m.place, list, sheet?.aside ?? 0, word, !!sheet));
        if (!live()) return null;
        for (let p = 0; p < text.pages; p++) {
          const page = textPage(text.scene, p, word('찾은 것 목록'));
          if (!p && sheet) page.layers.unshift(...pictureLayers(sheet, word, props, '도면'));
          await pdf.add(page);
        }
      }
    } catch (e) {
      if (!live()) return null;
      console.error('OpenCAD: could not draw the checked drawing', e);
      failed.push(f);
    }
    if (pdf.pages > start) at.set(f, start);
  }
  onDone(files.length, files.length);
  if (!live() || !(await frontPages(pdf, engine, (n) => summary(set, word, new Map([...at].map(([f, p]) => [f, p + n + 1])), when, failed), word(TITLE), live))) return null;
  return { blob: await pdf.finish(word(TITLE)), pages: pdf.pages, failed };
}
