/**
 * 바뀐 도면만의 PDF 한 벌(여러 도면 비교 — 791차): 첫 쪽은 모든 도면의 표, 그 뒤로 바뀐 도면마다 한 쪽. 쪽의 왼쪽은 도면 비교의 색으로 그린 그림(바뀌지 않은 것 회색,
 * 뒤에만 있는 것 · 앞에만 있는 것, 구름과 번호), 오른쪽은 그 번호의 목록이다. 목록이 길면 다음 쪽에 이어 적는다. AutoCAD에 없어 모두 정한 것이다.
 *  - 종이는 A3 가로. 한 번에 한 도면만 그려 적고 바로 놓는다
 *  - 그림과 번호의 자리는 워커가 정한다(edit/compare/diffsheet.ts). 여기서는 종이에 놓고 색을 입힌다
 */
import { type Affine, affMul } from '../edit/geom/math';
import type { DiffSheet, SheetLayer } from '../edit/compare/diffsheet';
import type { PaperSlot, PaperTable } from '../edit/util/papertable';
import { PAPER_GAP } from '../edit/util/papertable';
import type { SceneMessage } from '../worker/protocol';
import type { LayerState } from '../render/styles';
import { tableKey } from '../core/model';
import type { App } from './app';
import { compareRgb, recolorStyles } from './compare-session';
import { compareSettings } from './compare-vars';
import { type ChangeWords, KINDS, type Word } from './changewords';
import { type PairRow, OUTCOMES, byChanges, howText, kindCounts, notesOf, outcomeOf, pathOf, placesIn, wordsFor } from './compareset';
import { dateTimeText } from './datetext';
import { sheetWord } from './drawntext';
import type { EngineClient } from './engine';
import { type Page, PT_PER_MM, PdfWriter } from './export';
import { NO_RENDERER, SpaceScene } from './scene';

const [W, H] = [420, 297];
/** 그림의 자리: 왼쪽 · 아래와 크기(mm) */
const AREA = { x: 10, y: 12, w: 286, h: 256 };
/** 번호 글자의 높이(mm) */
const TAG = 2.4;
const TEXT = 2.1;
const [TOP, BOTTOM] = [270, 12];
/** 목록의 단: 번호와 글 */
const LIST = [{ title: '', w: 11, right: true }, { title: '', w: 97 }];
const slot = (x: number): PaperSlot => ({ x, top: TOP, bottom: BOTTOM });

type Engine = Pick<EngineClient, 'diffSheets' | 'paper'>;
type Look = ReturnType<typeof compareSettings>;

/** 목록의 글 하나: 바뀐 것과 객체, 다음 줄에 내용 */
const lineOf = (w: ChangeWords, r: DiffSheet['rows'][number]): string => (({ kind, name }) => `${kind} · ${name}\n${w.about(r)}`)(w.title(r));

const kindsText = (r: PairRow, w: ChangeWords): string => (r.diff ? [...kindCounts(r.diff)].map(([k, n]) => `${w.word(KINDS[k])} ${n}`).join(', ') : '');

/** 표의 줄. pages = 도면이 시작하는 쪽 */
function summary(rows: readonly PairRow[], word: Word, pages: ReadonlyMap<PairRow, number>, when: string, failed: readonly PairRow[] = []): PaperTable {
  const n = (o: string): number => rows.filter((r) => outcomeOf(r) === o).length;
  const lines = rows.map((r, i): string[] => {
    const w = wordsFor(r.diff, word);
    const about = [kindsText(r, w), ...(r.diff ? notesOf(r.diff, w) : []), ...(r.failure ? [word(r.failure.info.message)] : []), ...(r.how ? [word(howText(r))] : []), ...(failed.includes(r) ? [word('그림을 그리지 못했습니다.')] : [])].filter(Boolean).join('\n');
    return [String(i + 1), pathOf(r.after), pathOf(r.before), word(OUTCOMES[outcomeOf(r)]), r.diff ? String(placesIn(r.diff)) : '', about, pages.has(r) ? String(pages.get(r)) : ''];
  });
  const tally = (Object.keys(OUTCOMES) as (keyof typeof OUTCOMES)[]).flatMap((o) => (n(o) ? [`${word(OUTCOMES[o])} ${n(o)}`] : []));
  return {
    w: W,
    h: H,
    head: [word('앞 판과 비교한 도면'), `${when} · ${tally.join(' · ')}`],
    columns: [{ title: '', w: 11, right: true }, { title: word('뒤 도면'), w: 98 }, { title: word('앞 도면'), w: 98 }, { title: word('결과'), w: 34 }, { title: word('바뀐 곳 수'), w: 24, right: true }, { title: word('내용'), w: 117 }, { title: word('쪽 번호'), w: 18, right: true }],
    rows: lines,
    first: [slot(10)],
    next: [slot(10)],
    size: TEXT,
  };
}

/** 그 도면의 목록 쪽들 */
function listing(r: PairRow, no: number, s: DiffSheet, w: ChangeWords, props: Look): PaperTable {
  const { word } = w;
  const notes = r.diff ? notesOf(r.diff, w) : [];
  return {
    w: W,
    h: H,
    head: [`${no}. ${pathOf(r.after)} — ${s.name ? `${word('배치')} ${s.name}` : word('모형')}`, `${word('앞 도면')}: ${pathOf(r.before)}${r.how ? ` (${word(howText(r))})` : ''}`, [`${word('바뀐 곳 수')} ${s.rows.length}`, ...(s.aside ? [w.fill('자리가 없어 그림에 적지 않은 번호 {0}개', String(s.aside))] : []), ...notes].join(' · ')],
    legend: { x: 302, y: TOP + 6, items: [{ rgb: compareRgb(props.color1, false, 82), text: word('뒤 도면') }, { rgb: compareRgb(props.color2, false, 1), text: word('앞 도면') }, { rgb: compareRgb(props.colorCommon, false, 253), text: word('차이 없음') }] },
    columns: LIST,
    rows: s.rows.map((x) => [String(x.no), lineOf(w, x)]),
    first: [slot(302)],
    next: [slot(10), slot(156), slot(302)],
    size: TEXT,
  };
}

const sceneLayer = (scene: SceneMessage, m: Affine, styles: (s: SpaceScene) => Float32Array, name: string, clipPx?: [number, number, number, number]): Page['layers'][number] => {
  const s = new SpaceScene(NO_RENDERER, scene, 'SHEET');
  return { scene: s, m, styles: styles(s), layerName: () => name, ...(clipPx ? { clipPx } : {}) };
};

const plain = (layers: LayerState[]) => (s: SpaceScene): Float32Array => s.styleData(layers, 'sheet', false, 0xffffff, true);

/** 글 쪽들의 i번째 */
function textPage(scene: SceneMessage, i: number, name: string): Page {
  const k = PT_PER_MM;
  const clip: [number, number, number, number] = [0, 0, W * k, H * k];
  return { width: W * k, height: H * k, background: 0xffffff, lwScale: k, layers: [sceneLayer(scene, [k, 0, 0, -k, -i * (W + PAPER_GAP) * k, H * k], plain(scene.layers), name, clip)] };
}

/** 그림을 왼쪽 자리에 */
function pictureLayers(s: DiffSheet, word: Word, props: Look): Page['layers'] {
  if (!s.rect) return [];
  const [x0, y0, x1, y1] = s.rect;
  const k = Math.min(AREA.w / Math.max(x1 - x0, 1e-9), AREA.h / Math.max(y1 - y0, 1e-9)) * PT_PER_MM;
  const [cx, cy] = [(AREA.x + AREA.w / 2) * PT_PER_MM, (H - AREA.y - AREA.h / 2) * PT_PER_MM];
  const m: Affine = [k, 0, 0, -k, cx - ((x0 + x1) / 2) * k, cy + ((y0 + y1) / 2) * k];
  const base = s.layers.find((l) => l.role === 'base')!;
  // 뒤 도면에서 켠 도면층은 앞 도면의 것도 보인다(비교 화면과 같은 규칙 — 762차)
  const on = new Map(base.scene.layers.map((l) => [tableKey(l.name), l]));
  const states = (l: SheetLayer): LayerState[] => (l.role === 'before' ? l.scene.layers.map((x) => ((o) => (o ? { ...x, on: o.on, frozen: o.frozen } : x))(on.get(tableKey(x.name)))) : l.scene.layers);
  const looks = { base: ['차이 없음', compareRgb(props.colorCommon, false, 253)], after: ['뒤 도면', compareRgb(props.color1, false, 82)], before: ['앞 도면', compareRgb(props.color2, false, 1)], mark: ['번호', -1] } as const;
  const clip: [number, number, number, number] = [AREA.x * PT_PER_MM, (H - AREA.y - AREA.h) * PT_PER_MM, (AREA.x + AREA.w) * PT_PER_MM, (H - AREA.y) * PT_PER_MM];
  return s.layers.map((l) => {
    const [name, rgb] = looks[l.role];
    const own = plain(states(l));
    return sceneLayer(l.scene, l.m ? affMul(m, l.m) : m, (sc) => (rgb < 0 ? own(sc) : recolorStyles(own(sc), rgb)), word(name), clip);
  });
}

export interface PdfHooks {
  /** 끝낸 도면의 수 */
  onDone(n: number, all: number): void;
  live(): boolean;
}

export interface SetPdf {
  blob: Blob;
  pages: number;
  /** 그리지 못한 도면 */
  failed: PairRow[];
}

/** 멈추면 null */
export async function comparePdf(app: App, engine: Engine, all: readonly PairRow[], { onDone, live }: PdfHooks): Promise<SetPdf | null> {
  const rows = [...all].sort(byChanges);
  const changed = rows.filter((r) => outcomeOf(r) === 'changed');
  const props = compareSettings(null);
  const when = dateTimeText(new Date(), { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  const word = await sheetWord(app, (w) => {
    summary(rows, w, new Map(), when);
    for (const r of changed) for (const s of r.diff!.spaces) listing(r, 1, { ...s, aside: 1, rect: null, layers: [], rows: s.rows.map((x) => ({ ...x, no: 1 })) }, wordsFor(r.diff!, w), props);
    ['차이 없음', '번호', '모형', '배치', '그림을 그리지 못했습니다.'].forEach(w);
  });
  const pdf = new PdfWriter();
  const at = new Map<PairRow, number>();
  const failed: PairRow[] = [];
  for (const [i, r] of changed.entries()) {
    onDone(i, changed.length);
    try {
      const [before, after] = [{ name: r.before!.name, data: await r.before!.arrayBuffer() }, { name: r.after!.name, data: await r.after!.arrayBuffer() }];
      if (!live()) return null;
      const sheets = await engine.diffSheets(before, after, props.props, { area: { w: AREA.w, h: AREA.h }, tag: TAG });
      const w = wordsFor(r.diff!, word);
      const start = pdf.pages;
      for (const s of sheets) {
        if (!live()) return null;
        const text = await engine.paper(listing(r, rows.indexOf(r) + 1, s, w, props));
        for (let p = 0; p < text.pages; p++) {
          const page = textPage(text.scene, p, word('바뀐 것 목록'));
          if (!p) page.layers.unshift(...pictureLayers(s, word, props));
          await pdf.add(page);
        }
      }
      if (pdf.pages > start) at.set(r, start);
    } catch (e) {
      if (!live()) return null;
      console.error('OpenCAD: could not draw the compared drawing', e);
      failed.push(r);
    }
  }
  onDone(changed.length, changed.length);
  if (!live()) return null;
  // 표의 쪽 수만큼 뒤의 쪽 번호가 밀린다: 표의 쪽 수는 번호의 자릿수에 따라 달라질 수 있어 맞을 때까지 다시 놓는다
  let n = 1;
  for (let turn = 0; ; turn++) {
    const text = await engine.paper(summary(rows, word, new Map([...at].map(([r, p]) => [r, p + n + 1])), when, failed));
    if (!live()) return null;
    if (text.pages !== n && turn < 4) {
      n = text.pages;
      continue;
    }
    for (let p = 0; p < text.pages; p++) await pdf.add(textPage(text.scene, p, word('앞 판과 비교한 도면')), p);
    break;
  }
  return { blob: await pdf.finish(word('앞 판과 비교한 도면')), pages: pdf.pages, failed };
}
