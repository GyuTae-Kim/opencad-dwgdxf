/**
 * 점검에서 고친 것의 PDF(여러 도면 점검 — 799차): 첫 표는 도면마다 고친 것 · 그대로 둔 것 · 남은 것의 수, 그다음 표는 고친 것마다 앞뒤의 값. 종이와 글자는 점검 결과의
 * PDF(checksetpdf.ts)와 같다. 정한 것이다
 */
import type { PaperTable } from '../edit/util/papertable';
import type { App } from './app';
import type { Word } from './changewords';
import { FIX_ORDER, HOLDS, fixedCounts, lineText } from './checkfix';
import { CHECKS, type CheckFile, type CheckSet, pathOf } from './checkset';
import { fillWith, nowText } from './checksetpdf';
import { sheetWord } from './drawntext';
import type { EngineClient } from './engine';
import { PdfWriter } from './export';
import { H, TEXT, W, slot, textPage } from './setpdf';

const TITLE = '점검에서 고친 것';

function tables(set: CheckSet, word: Word, when: string, why: (f: CheckFile) => readonly string[]): PaperTable[] {
  const fill = fillWith(word);
  const files = set.files.filter((f) => f.log.length || why(f).length);
  const all = files.flatMap((f) => f.log);
  const [done, left] = [all.filter((l) => !l.why).length, all.filter((l) => l.why).length];
  const frame = { w: W, h: H, first: [{ ...slot(10), top: 262 }], next: [{ ...slot(10), top: 262 }], size: TEXT };
  const head = [word(TITLE), [when, fill('도면 {0}개', String(files.length)), fill('고친 것 {0}개', String(done)), ...(left ? [fill('그대로 둔 것 {0}개', String(left))] : [])].join(' · ')];
  const counts = (f: CheckFile): string => fixedCounts(f.log).map(([k, n]) => `${word(CHECKS[k])} ${n}`).join(', ');
  return [
    {
      ...frame,
      head,
      columns: [{ title: '', w: 11, right: true }, { title: word('파일'), w: 140 }, { title: word('고친 것'), w: 30, right: true }, { title: word('그대로 둔 것'), w: 34, right: true }, { title: word('남은 것'), w: 30, right: true }, { title: word('내용'), w: 155 }],
      rows: files.map((f, i) => [String(i + 1), pathOf(f), String(f.log.filter((l) => !l.why).length), String(f.log.filter((l) => l.why).length), String(set.of(f).length), [counts(f), ...((w) => (w.length ? [`${word('내지 않음')}: ${w.join(' ')}`] : []))(why(f))].filter(Boolean).join('\n')]),
    },
    ...(all.length
      ? [
          {
            ...frame,
            head,
            columns: [{ title: word('파일'), w: 90 }, { title: word('배치'), w: 40 }, { title: word('점검 갈래'), w: 62 }, { title: word('내용'), w: 134 }, { title: word('결과'), w: 74 }],
            rows: files.flatMap((f) => [...f.log].sort((a, b) => FIX_ORDER.indexOf(a.kind) - FIX_ORDER.indexOf(b.kind)).map((l) => [pathOf(f), l.block ? `${word('블록')} ${l.block}` : l.place === null ? '' : l.place || word('모형'), word(CHECKS[l.kind]), lineText(l, word, fill), l.why ? `${word('그대로 둠')}: ${word(HOLDS[l.why])}` : word('고침')])),
          },
        ]
      : []),
  ];
}

/** 멈추면 null */
export async function fixPdf(app: App, engine: Pick<EngineClient, 'paper'>, set: CheckSet, why: (f: CheckFile) => readonly string[], live: () => boolean): Promise<{ blob: Blob; pages: number } | null> {
  const when = nowText();
  const word = await sheetWord(app, (w) => void tables(set, w, when, why));
  const pdf = new PdfWriter();
  for (const t of tables(set, word, when, why)) {
    const text = await engine.paper(t);
    if (!live()) return null;
    for (let p = 0; p < text.pages; p++) await pdf.add(textPage(text.scene, p, word(TITLE)));
  }
  return { blob: await pdf.finish(word(TITLE)), pages: pdf.pages };
}
