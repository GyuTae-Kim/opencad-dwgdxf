/**
 * 모형에 든 도면들로 하는 일의 차례(797차): 테두리를 찾고(modelsheets.ts), 도면마다 드는 것을 가려 새 파일로 나누거나 배치로 만든다(sheetcut.ts). 엔진 워커가 부르고 화면을 모른다.
 *  - 이은 외부 참조를 주면 풀어 놓은 사본에서 테두리와 드는 것을 가린다: 참조에 든 틀과 표제란이 보이고, 멀리 놓인 배경 참조가 어느 도면에 그려지는지 안다. 새 파일에는 참조가 이어진
 *    그대로 든다
 *  - 그리기는 한 번이고 나눌 때마다 다시 쓴다. 도면을 고치면 새로 만든다
 */
import type { CadDocument } from '../../core/model';
import { MODEL_SPACE } from '../../core/model';
import { Picker } from '../../app/pick';
import { BoxList } from '../../render/displaylist';
import type { TextEngine } from '../../text/layout';
import type { SceneMessage, WriteWarning } from '../../worker/protocol';
import type { TitleMap } from './drawntitle';
import { type HandFrame, type ModelSheet, type ModelSheets, findSheets, likeFrames } from './modelsheets';
import { type PackRefs, packDrawing } from './pack';
import { type Cut, type Pieces, checkCut, cutSheet, piecesOf } from './sheetcut';

/** 그 정밀도로 모형을 그린다 */
export type DrawModel = (doc: CadDocument, tolerance: number) => SceneMessage;

export class SheetWork {
  /** 참조를 풀어 놓은 사본. 이은 참조가 없으면 그 도면이다 */
  private readonly view: CadDocument;
  readonly found: ModelSheets;
  private made: { key: string; pieces: Pieces } | null = null;
  private seen: { scene: SceneMessage; pick: Picker; drawn: Set<string>; tolerance: number } | null = null;

  constructor(
    private readonly doc: CadDocument,
    private readonly text: TextEngine,
    private readonly draw: DrawModel,
    refs: PackRefs | null = null,
    private readonly maps: readonly TitleMap[] = [],
    hand: readonly HandFrame[] = [],
  ) {
    this.view = doc;
    if (refs?.links.length) {
      this.view = structuredClone(doc);
      packDrawing(this.view, refs, { bind: true, purge: false, paths: [] });
    }
    this.found = findSheets(this.view, maps, undefined, hand);
  }

  /** 집은 테두리와 같은 틀이 놓인, 아직 도면이 아닌 자리들 */
  like(frame: HandFrame): HandFrame[] {
    return likeFrames(this.view, this.maps, frame, this.found.sheets.map((s) => s.corners));
  }

  private look(sheets: readonly ModelSheet[]): NonNullable<SheetWork['seen']> {
    if (this.seen) return this.seen;
    const all = sheets.flatMap((s) => s.corners);
    const [xs, ys] = [all.map((p) => p.x), all.map((p) => p.y)];
    const ends = (l: number[]): number => l.reduce((m, v) => Math.max(m, v), -Infinity) - l.reduce((m, v) => Math.min(m, v), Infinity);
    const tolerance = 2e-5 * Math.hypot(ends(xs), ends(ys));
    const scene = this.draw(this.view, tolerance);
    const boxes = scene.boxes ? new BoxList(scene.boxes) : BoxList.from(scene.list.entities);
    const drawn = new Set<string>(scene.list.xlineHandles);
    for (const b of boxes) if (Number.isFinite(b.minX + b.maxX)) drawn.add(b.handle);
    return (this.seen = { scene, pick: new Picker(this.view, boxes, this.text, MODEL_SPACE, undefined, undefined, scene.list), drawn, tolerance });
  }

  /** 도면마다 드는 것. sheets = 고른 도면들 */
  pieces(sheets: readonly ModelSheet[]): Pieces {
    const key = JSON.stringify(sheets.map((s) => s.corners));
    if (this.made?.key !== key) this.made = { key, pieces: ((l) => piecesOf(this.view, sheets, l.pick, l.drawn))(this.look(sheets)) };
    return this.made.pieces;
  }

  /** 고른 도면들 가운데 i번째를 새 도면으로. to = 고른 용지와 축척에 놓은 것 */
  cut(sheets: readonly ModelSheet[], i: number, to: ModelSheet = sheets[i]!): Cut {
    return cutSheet(this.doc, to, this.pieces(sheets).own[i]!);
  }

  /** 새 도면을 쓴 파일을 다시 읽은 것이 처음의 그 자리와 같은지. picture = 그림이 다른 도면층과 색의 수 */
  check(cut: Cut, made: CadDocument, warnings: readonly WriteWarning[], sheet: ModelSheet): ReturnType<typeof checkCut> {
    // 이은 참조는 새 파일에 이름만 들어 있어, 참조를 뺀 그림끼리 견준다
    const { tolerance, scene } = this.look([sheet]);
    const was = this.view === this.doc ? scene : (this.plain ??= this.draw(this.doc, tolerance));
    return checkCut(cut, made, warnings, sheet, was, (d) => this.draw(d, tolerance));
  }
  private plain: SceneMessage | null = null;
}
