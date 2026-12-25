/**
 * 791차: 여러 도면을 앞 판과 한꺼번에 견주기(COMPARESET)의 셈 — 이름으로 짝 짓기(edit/compare/pairs.ts), 도면 한 짝 견주기(diff.ts), 종이에 놓을 그림(diffsheet.ts)과
 * 표(util/papertable.ts), 바뀐 도면만의 PDF(app/comparesetpdf.ts). 고침과 답은 모두 손으로 적은 표다
 */
import { describe, expect, it, vi } from 'vitest';
import { comparePdf } from '../../src/app/comparesetpdf';
import { type PairRow, byChanges, kindCounts, notesOf, outcomeOf, placesIn, wordsFor } from '../../src/app/compareset';
import { finalizeDocument } from '../../src/core/finalize';
import { type CadDocument, type Entity, MODEL_SPACE, type ViewportEntity, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { diffDrawings } from '../../src/edit/compare/diff';
import { type DiffSheet, type Draw, diffSheets } from '../../src/edit/compare/diffsheet';
import { type Named, pairFiles } from '../../src/edit/compare/pairs';
import { type Affine, affMul, affRotate, affTranslate } from '../../src/edit/geom/math';
import { transformEntity } from '../../src/edit/geom/transform';
import { layPaper } from '../../src/edit/util/papertable';
import { buildSpace } from '../../src/render/build';
import { packBoxes } from '../../src/render/displaylist';
import { TextEngine } from '../../src/text/layout';
import { dim } from './changeplan';
import { circle, deg, hatch, insert, line, text } from './make';

const OPT = { tolerance: 6, text: true, hatch: false, props: 0 };
const engine = new TextEngine(null);
const draw: Draw = (doc, space, hidden) => {
  const s = buildSpace(doc, space, { text: engine, hidden, packBoxes: true });
  return { list: s.list, boxes: s.list.packed ?? packBoxes(s.list.entities), styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex.entries()], warnings: s.warnings, ms: 0 };
};

/** 이름으로 다시 찾는 도면: 모형에 벽 넷 · 글 셋 · 의자 둘 · 치수 · 해치, 배치에 날짜와 뷰포트 */
function drawing(at = 0): { doc: CadDocument; paper: string } {
  const doc = createNewDocument('metric');
  const paper = tableKey(doc.layouts.find((l) => tableKey(l.blockName) !== MODEL_SPACE)!.blockName);
  const put = (space: string, handle: string, e: Entity): void => void doc.blocks.get(space)!.entities.push(Object.assign(e, { handle, owner: doc.blocks.get(space)!.recordHandle }));
  doc.blocks.set('CHAIR', { name: 'CHAIR', handle: 'A01', recordHandle: 'A02', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities: [Object.assign(circle(0, 0, 200), { handle: 'A03' })] });
  const t = (x: number, y: number, s: string): Entity => ({ ...text(at + x, y, s), height: 200 }) as Entity;
  [line(at, 0, at + 6000, 0), line(at + 6000, 0, at + 6000, 4000), line(at + 6000, 4000, at, 4000), line(at, 4000, at, 0)].forEach((e, i) => put(MODEL_SPACE, `B0${i}`, e));
  put(MODEL_SPACE, 'B10', t(3000, 2000, '안방'));
  put(MODEL_SPACE, 'B11', t(3000, 1600, '24.00'));
  put(MODEL_SPACE, 'B12', t(500, 4500, 'A-101'));
  put(MODEL_SPACE, 'B20', insert('CHAIR', at + 1000, 500));
  put(MODEL_SPACE, 'B21', insert('CHAIR', at + 2000, 500));
  put(MODEL_SPACE, 'B30', dim(at, 0, at + 6000, 0, -900));
  put(MODEL_SPACE, 'B40', hatch(at, 0, 500, 500));
  put(paper, 'C10', { ...text(200, 20, '2026-01-05'), height: 3 } as Entity);
  const view = { ...entityDefaults(), type: 'VIEWPORT', status: 2, flags: 0, viewCenter: { x: at + 3000, y: 2000 }, snapBase: { x: 0, y: 0 }, snapSpacing: { x: 10, y: 10 }, gridSpacing: { x: 10, y: 10 }, viewDirection: { x: 0, y: 0, z: 1 }, viewTarget: { x: 0, y: 0, z: 0 }, lensLength: 50, frontClip: 0, backClip: 0, snapAngle: 0, twistAngle: 0, circleSides: 100, frozenLayers: [], renderMode: 0, ucsPerViewport: false };
  put(paper, 'C20', { ...view, id: 1, center: { x: 210, y: 148, z: 0 }, width: 460, height: 320, viewHeight: 320 } as unknown as Entity);
  put(paper, 'C21', { ...structuredClone(view), id: 2, center: { x: 150, y: 120, z: 0 }, width: 200, height: 100, viewHeight: 5000 } as unknown as Entity);
  return { doc: finalizeDocument(doc), paper };
}
type Get = <T extends Entity>(h: string) => T;
/** 앞 도면을 베껴 고친 뒤 도면 */
function edited(before: CadDocument, change: (get: Get, doc: CadDocument, move: (h: string, m: Affine) => void) => void): CadDocument {
  const doc = structuredClone(before);
  const list = (h: string): Entity[] => [...doc.blocks.values()].find((b) => b.entities.some((e) => e.handle === h))!.entities;
  const get = ((h: string) => list(h).find((e) => e.handle === h)!) as Get;
  change(get, doc, (h, m) => {
    const l = list(h);
    const i = l.findIndex((e) => e.handle === h);
    l[i] = { ...transformEntity(l[i]!, m, doc).replace![0]!, handle: h } as Entity;
  });
  return finalizeDocument(doc);
}
const set = (e: Entity, v: object): void => void Object.assign(e, v);
const model = (doc: CadDocument): string[] => doc.blocks.get(MODEL_SPACE)!.entities.map((e) => e.handle);
const told = async (before: CadDocument, after: CadDocument) => {
  const d = await diffDrawings(before, after, OPT);
  const w = wordsFor(d);
  return { d, counts: Object.fromEntries(kindCounts(d)), n: placesIn(d), notes: notesOf(d, w), lines: d.spaces.flatMap((s) => s.rows.map((r) => `${s.name}|${Object.values(w.title(r)).join(' ')}|${w.about(r)}`)) };
};

describe('이름으로 짝 짓기', () => {
  const files = (l: string[]): Named[] => l.map((p) => ({ folder: p.slice(0, Math.max(0, p.lastIndexOf('/'))), name: p.slice(p.lastIndexOf('/') + 1) }));
  const pairs = (b: string[], a: string[]): string[] => pairFiles(files(b), files(a)).map((p) => `${a[p.after] ?? '없음'} ← ${b[p.before] ?? '없음'}${p.guess ? ` ${p.guess}` : ''}`);
  it('같은 이름, 판 표시만 다른 이름, 폴더, 여럿일 때 가장 나중 판, 짝 없음', () => {
    expect(pairs(['A-101_R1.dwg', 'A-102-rev1.dwg', 'A-103 2026-01-05.dwg', 'B.dwg', '옛것.dwg'], ['a-101_r2.DWG', 'A-102-rev2.dwg', 'A-103 2026-12-25.dwg', 'b.dwg', '새것.dwg'])).toEqual(['a-101_r2.DWG ← A-101_R1.dwg stem', 'A-102-rev2.dwg ← A-102-rev1.dwg stem', 'A-103 2026-12-25.dwg ← A-103 2026-01-05.dwg stem', 'b.dwg ← B.dwg', '새것.dwg ← 없음', '없음 ← 옛것.dwg']);
    // 번호가 다른 도면끼리는 짝짓지 않는다
    expect(pairs(['A-101.dwg'], ['A-1.dwg', 'A-102.dwg'])).toEqual(['A-1.dwg ← 없음', 'A-102.dwg ← 없음', '없음 ← A-101.dwg']);
    expect(pairs(['1차/건축/평면.dwg', '1차/구조/평면.dwg'], ['2차/구조/평면.dwg', '2차/건축/평면.dwg'])).toEqual(['2차/구조/평면.dwg ← 1차/구조/평면.dwg', '2차/건축/평면.dwg ← 1차/건축/평면.dwg']);
    expect(pairs(['가/평면.dwg', '나/평면.dwg'], ['평면.dwg'])).toEqual(['평면.dwg ← 가/평면.dwg place', '없음 ← 나/평면.dwg']);
    expect(pairs(['A_R2.dwg', 'A_R10.dwg', 'A_R9.dwg'], ['A_R11.dwg'])).toEqual(['A_R11.dwg ← A_R10.dwg many', '없음 ← A_R2.dwg', '없음 ← A_R9.dwg']);
  });
  it('날짜처럼 생긴 도면 번호는 떼지 않고, 진짜 날짜는 그대로 뗀다(792차)', () => {
    // 한 묶음에서 그 자리만 다르면 번호다: 판 표시만 떼고, 지워진 장과 새 장을 짝짓지 않는다
    expect(pairs(['A-10-01-02.dwg', 'A-10-01-03.dwg'], ['A-10-01-03_R1.dwg', 'A-10-01-04.dwg'])).toEqual(['A-10-01-03_R1.dwg ← A-10-01-03.dwg stem', 'A-10-01-04.dwg ← 없음', '없음 ← A-10-01-02.dwg']);
    expect(pairs(['S100102.dwg', 'S 100102.dwg', 'S 100103.dwg'], ['S 100103 (2).dwg'])).toEqual(['S 100103 (2).dwg ← S 100103.dwg stem', '없음 ← S100102.dwg', '없음 ← S 100102.dwg']);
    expect(pairs(['10-01-02.dwg'], ['10-01-02 최종.dwg', '10-01-03 최종.dwg'])).toEqual(['10-01-02 최종.dwg ← 10-01-02.dwg stem', '10-01-03 최종.dwg ← 없음']);
    // 네 자리 해는 여럿이어도 날짜이고, 두 자리 해도 이름마다 하나면 날짜다
    expect(pairs(['평면도 2026-12-20.dwg', '평면도 2026-12-22.dwg'], ['평면도 2026-12-24.dwg'])).toEqual(['평면도 2026-12-24.dwg ← 평면도 2026-12-22.dwg many', '없음 ← 평면도 2026-12-20.dwg']);
    expect(pairs(['평면도 26-12-20.dwg', '입면도 261220.dwg'], ['입면도 261224.dwg', '평면도 26-12-24.dwg'])).toEqual(['입면도 261224.dwg ← 입면도 261220.dwg stem', '평면도 26-12-24.dwg ← 평면도 26-12-20.dwg stem']);
  });
});

describe('도면 한 짝', () => {
  it('모형과 배치에서 바뀐 곳을 갈래마다 센다. 함께 옮겨진 것 속에서 글까지 바뀐 것은 따로 말한다', async () => {
    const { doc, paper } = drawing();
    const after = edited(doc, (get, now, move) => {
      for (const h of ['B20', 'B21', 'B11']) move(h, affTranslate(300, 0));
      set(get('B11'), { text: '26.50' });
      set(get('B10'), { text: '서재' });
      set(get('C10'), { text: '2026-12-25' });
      set(get<ViewportEntity>('C21'), { viewHeight: 10000, frozenLayers: ['가구'] });
      const l = now.blocks.get(MODEL_SPACE)!.entities;
      l.splice(model(now).indexOf('B12'), 1);
      l.push(Object.assign(circle(9000, 9000, 50), { handle: 'E01' }));
      const lay = now.layouts.find((x) => tableKey(x.blockName) === paper)!;
      now.layouts.push({ ...structuredClone(lay), name: '확대도', blockName: '*Paper_Space5', handle: 'E10', tabOrder: 5 });
      now.blocks.set('*PAPER_SPACE5', { ...structuredClone(now.blocks.get(paper)!), name: '*Paper_Space5', entities: [] });
    });
    const { counts, n, lines, notes, d } = await told(doc, after);
    const lay = d.spaces[1]!.name;
    expect(lines.sort()).toEqual([
      `${lay}|글이 바뀜 문자|글 2026-01-05 → 2026-12-25`,
      `${lay}|특성이 바뀜 뷰포트|축척 1:50 → 1:100 · 동결한 도면층 없음 → 가구`,
      '|2개가 함께 옮겨짐 블록 참조 2|→ 300 (X 300)',
      '|글과 자리가 바뀜 문자|→ 300 (X 300) · 글 24.00 → 26.50',
      '|글이 바뀜 문자|글 안방 → 서재',
      '|새로 생김 원|도면층 0',
      '|지워짐 문자 A-101|도면층 0',
    ].sort());
    // 한 곳은 대표 갈래 하나에만 든다: 갈래를 더하면 줄의 수이고, 새 배치까지가 바뀐 곳의 수다
    expect([counts, n, notes]).toEqual([{ text: 3, move: 1, prop: 1, add: 1, del: 1 }, 8, ['새 배치: 확대도']]);
  });
  it('바뀐 것이 없으면 없다고 하고, 견주지 않는 해치만 다르면 그렇다고 한다', async () => {
    const { doc } = drawing();
    expect(await told(doc, edited(doc, () => {}))).toMatchObject({ n: 0, notes: [], d: { unseen: false } });
    expect(await told(doc, edited(doc, (get) => set(get('B40'), { patternName: 'ANSI37' })))).toMatchObject({ n: 0, notes: ['비교하지 않은 해치나 특성은 다름'] });
  });
  it('통째로 옮겨지거나 돈 도면은 옮긴 만큼을 말하고, 나머지는 옮겨 놓고 견준 것으로 센다. 따라 옮긴 뷰포트는 바뀐 것이 아니다', async () => {
    const { doc } = drawing(5_000_000);
    const all = (m: Affine, look: object, more: (get: Get, move: (h: string, m: Affine) => void) => void = () => {}) =>
      edited(doc, (get, now, move) => {
        for (const h of model(now)) move(h, m);
        set(get('C21'), look);
        more(get, move);
      });
    const shift = affTranslate(-120_000, 2500);
    expect(await told(doc, all(shift, { viewCenter: { x: 5_000_000 + 3000 - 120_000, y: 4500 } }))).toMatchObject({ n: 0, notes: ['통째로 옮겨짐 ← 120026.0388 (X -120000 · Y 2500)'] });
    // 치수를 늘이고, 의자 하나를 따로 더 옮기고, 벽 하나는 제자리에 둔다
    const more = await told(doc, all(shift, { viewCenter: { x: 5_000_000 + 3000 - 120_000, y: 4500 } }, (get, move) => {
      const x = get<Entity & { defPoint3: { x: number }; defPoint: { x: number } }>('B30');
      set(x, { defPoint3: { ...x.defPoint3, x: x.defPoint3.x + 500 }, defPoint: { ...x.defPoint, x: x.defPoint.x + 500 }, measurement: NaN });
      move('B20', affTranslate(0, 700));
      move('B02', affTranslate(120_000, -2500));
    }));
    expect([more.counts, more.notes]).toEqual([{ dim: 1, move: 1 }, ['통째로 옮겨짐 ← 120026.0388 (X -120000 · Y 2500) · 제자리에 남은 것 1개']]);
    expect(more.lines).toContain('|옮겨짐 블록 참조 CHAIR|↑ 700 (Y 700)');
    const turn = affMul(affTranslate(4000, 0), affRotate(deg(90), { x: 5_000_000, y: 0 }));
    // 보는 자리도 함께 돌렸다: 90° 돈 도면의 (−2000, 3000)을 비틀림 −90°로 본다
    expect(await told(doc, all(turn, { viewCenter: { x: 3000, y: -(5_000_000 + 4000 - 2000) }, twistAngle: deg(-90) }, (get) => set(get('B10'), { text: '서재' })))).toMatchObject({ counts: { text: 1 }, n: 1, notes: ['통째로 옮겨짐 ↺ 90° 돌아감'] });
  });
});

describe('종이에 놓기', () => {
  const area = { area: { w: 286, h: 256 }, tag: 2.4, rcMargin: 5, rcShape: 0 };
  const make = (): { before: CadDocument; after: CadDocument } => {
    const { doc } = drawing();
    return { before: doc, after: edited(doc, (get, now, move) => {
      set(get('B10'), { text: '서재' });
      move('B20', affTranslate(0, 2800));
      now.blocks.get(MODEL_SPACE)!.entities.splice(model(now).indexOf('B12'), 1);
      set(get('C10'), { text: '2026-12-25' });
    }) };
  };
  it('위에서부터 번호를 매기고, 앞과 뒤에만 있는 것을 따로 그리고, 번호와 구름이 그릴 자리 안에 든다', async () => {
    const { before, after } = make();
    const [m, paper] = await diffSheets(before, after, { ...OPT, ...area }, draw) as [DiffSheet, DiffSheet];
    expect(m.rows.map((r) => [r.no, r.kinds[0], r.own])).toEqual([[1, 'del', 'A-101'], [2, 'move', 'CHAIR'], [3, 'text', '서재']]);
    // 멀리 옮긴 의자는 있던 자리에도 같은 번호가 붙는다: 구름 넷, 번호 넷(채운 네모 · 테두리 · 줄 · 글)
    expect(m.layers.map((l) => [l.role, l.scene.boxes!.count])).toEqual([['base', 10], ['before', 3], ['after', 2], ['mark', 20]]);
    expect(m.aside).toBe(0);
    const mark = m.layers.at(-1)!.scene.list;
    const [x0, y0, x1, y1] = m.rect!;
    expect([mark.minX >= x0, mark.minY >= y0, mark.maxX <= x1, mark.maxY <= y1]).toEqual([true, true, true, true]);
    expect([paper.name !== '', paper.rows.map((r) => r.kinds[0])]).toEqual([true, ['text']]);
  });
  it('표의 긴 글은 잘리지 않고 다음 자리로 이어진다', () => {
    const long = '가나다라마바사 '.repeat(120).trim();
    const slot = (x: number) => ({ x, top: 90, bottom: 10 });
    const { doc, pages } = layPaper({ w: 200, h: 100, head: ['제목'], columns: [{ title: '번호', w: 20, right: true }, { title: '글', w: 60 }], rows: [['1', '짧음'], ['2', long], ['3', 'A'.repeat(200)]], first: [slot(110)], next: [slot(10), slot(110)], size: 3 }, engine);
    const notes = doc.blocks.get(MODEL_SPACE)!.entities.flatMap((e) => (e.type === 'MTEXT' ? [e] : []));
    const said = notes.filter((e) => !['제목', '번호', '글'].includes(e.text)).map((e) => e.text.replace(/\\P/g, '')).join('').replace(/\s/g, '');
    expect([said.includes(long.replace(/\s/g, '')), said.includes('A'.repeat(200)), notes.filter((e) => e.text === '제목').length === pages, pages > 1]).toEqual([true, true, true, true]);
    // 어느 글도 자리의 아래로 넘지 않는다
    expect(notes.filter((e) => ((l) => e.insert.y + l.minY < 10 - 1e-6)(engine.layoutMText({ ...e, style: doc.textStyles.get('STANDARD') })))).toEqual([]);
  });
  it('바뀐 도면만 PDF에 넣고, 첫 쪽의 표가 도면마다의 쪽 번호를 말한다. 그리지 못한 도면이 있어도 나머지는 낸다', async () => {
    const { before, after } = make();
    const diff = await diffDrawings(before, after, OPT);
    const file = (name: string) => ({ name, folder: '', size: 1, arrayBuffer: async () => new ArrayBuffer(1) });
    const row = (id: number, name: string, more: Partial<PairRow>): PairRow => ({ id, before: file(`${name}_R1.dwg`), after: file(`${name}_R2.dwg`), state: 'done', progress: 0, ...more });
    const rows = [row(1, '같음', { diff: { ...diff, spaces: [] } }), row(2, '깨짐', { diff }), row(3, '평면', { diff, how: 'stem' }), row(4, '새것', { before: null })];
    expect([...rows].sort(byChanges).map((r) => [r.id, outcomeOf(r)])).toEqual([[2, 'changed'], [3, 'changed'], [4, 'added'], [1, 'same']]);
    const papers: string[][][] = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const made = await comparePdf({} as never, {
      diffSheets: async (b) => {
        if (b.name.startsWith('깨짐')) throw new Error('그림');
        return diffSheets(before, after, { ...OPT, ...area }, draw);
      },
      paper: async (t) => {
        papers.push(t.rows);
        const { doc, pages } = layPaper(t, engine);
        return { scene: draw(doc, MODEL_SPACE), pages };
      },
    }, rows, { what: { props: 0 }, onDone: () => {}, live: () => true });
    vi.restoreAllMocks();
    expect([made!.pages, made!.failed.map((r) => r.id)]).toEqual([3, [2]]);
    expect(new TextDecoder('latin1').decode(await made!.blob.arrayBuffer())).toContain('/Count 3 ');
    expect(papers[0]!.map((r) => r[0])).toEqual(['1', '2', '3']);
    expect(papers.at(-1)!.map((r) => [r[1], r[3], r[4], r[6]])).toEqual([['깨짐_R2.dwg', '바뀜', '4', ''], ['평면_R2.dwg', '바뀜', '4', '2'], ['새것_R2.dwg', '새로 생긴 도면', '', ''], ['같음_R2.dwg', '바뀜 없음', '0', '']]);
    expect(papers.at(-1)![0]![5]).toContain('그림을 그리지 못했습니다.');
  });
});
