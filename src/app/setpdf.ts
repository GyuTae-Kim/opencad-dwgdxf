/**
 * 여러 도면을 다루는 PDF의 공용 부분(여러 도면 비교 — 791차, 여러 도면 점검 — 793차). 종이는 A3 가로이고, 왼쪽에 그림과 구름 · 번호, 오른쪽에 그 번호의 목록이 있다.
 * 그림과 번호의 자리는 워커가 정한다. 여기서는 종이에 놓고 색을 입힌다
 */
import { type Affine, affMul } from '../edit/geom/math';
import type { DiffSheet, SheetLayer } from '../edit/compare/diffsheet';
import type { PaperSlot, PaperTable } from '../edit/util/papertable';
import { PAPER_GAP } from '../edit/util/papertable';
import type { SceneMessage } from '../worker/protocol';
import type { LayerState } from '../render/styles';
import { tableKey } from '../core/model';
import type { Word } from './changewords';
import { compareRgb, recolorStyles } from './compare-session';
import type { compareSettings } from './compare-vars';
import type { EngineClient } from './engine';
import { type Page, PT_PER_MM, type PdfWriter } from './export';
import { NO_RENDERER, SpaceScene } from './scene';

export const [W, H] = [420, 297];
/** 그림의 자리: 왼쪽 · 아래와 크기(mm) */
const AREA = { x: 10, y: 12, w: 286, h: 256 };
/** 번호 글자의 높이(mm) */
const TAG = 2.4;
export const TEXT = 2.1;
export const [TOP, BOTTOM] = [270, 12];
/** 목록의 단: 번호와 글 */
export const LIST = [{ title: '', w: 11, right: true }, { title: '', w: 97 }];
export const slot = (x: number): PaperSlot => ({ x, top: TOP, bottom: BOTTOM });
/** 워커에 주는 그림의 자리 */
export const PICTURE = { area: { w: AREA.w, h: AREA.h }, tag: TAG };
export type Look = ReturnType<typeof compareSettings>;

const sceneLayer = (scene: SceneMessage, m: Affine, styles: (s: SpaceScene) => Float32Array, name: string, clipPx?: [number, number, number, number]): Page['layers'][number] => {
  const s = new SpaceScene(NO_RENDERER, scene, 'SHEET');
  return { scene: s, m, styles: styles(s), layerName: () => name, ...(clipPx ? { clipPx } : {}) };
};

const plain = (layers: LayerState[]) => (s: SpaceScene): Float32Array => s.styleData(layers, 'sheet', false, 0xffffff, true);

/** 글 쪽들의 i번째 */
export function textPage(scene: SceneMessage, i: number, name: string): Page {
  const k = PT_PER_MM;
  const clip: [number, number, number, number] = [0, 0, W * k, H * k];
  return { width: W * k, height: H * k, background: 0xffffff, lwScale: k, layers: [sceneLayer(scene, [k, 0, 0, -k, -i * (W + PAPER_GAP) * k, H * k], plain(scene.layers), name, clip)] };
}

/** 그림을 왼쪽 자리에 */
export function pictureLayers(s: Pick<DiffSheet, 'rect' | 'layers'>, word: Word, props: Look, base = '차이 없음'): Page['layers'] {
  if (!s.rect) return [];
  const [x0, y0, x1, y1] = s.rect;
  const k = Math.min(AREA.w / Math.max(x1 - x0, 1e-9), AREA.h / Math.max(y1 - y0, 1e-9)) * PT_PER_MM;
  const [cx, cy] = [(AREA.x + AREA.w / 2) * PT_PER_MM, (H - AREA.y - AREA.h / 2) * PT_PER_MM];
  const m: Affine = [k, 0, 0, -k, cx - ((x0 + x1) / 2) * k, cy + ((y0 + y1) / 2) * k];
  const now = s.layers.find((l) => l.role === 'base')!;
  // 뒤 도면에서 켠 도면층은 앞 도면의 것도 보인다(비교 화면과 같은 규칙 — 762차)
  const on = new Map(now.scene.layers.map((l) => [tableKey(l.name), l]));
  const states = (l: SheetLayer): LayerState[] => (l.role === 'before' ? l.scene.layers.map((x) => ((o) => (o ? { ...x, on: o.on, frozen: o.frozen } : x))(on.get(tableKey(x.name)))) : l.scene.layers);
  const looks = { base: [base, compareRgb(props.colorCommon, false, 253)], after: ['뒤 도면', compareRgb(props.color1, false, 82)], before: ['앞 도면', compareRgb(props.color2, false, 1)], mark: ['번호', -1] } as const;
  const clip: [number, number, number, number] = [AREA.x * PT_PER_MM, (H - AREA.y - AREA.h) * PT_PER_MM, (AREA.x + AREA.w) * PT_PER_MM, (H - AREA.y) * PT_PER_MM];
  return s.layers.map((l) => {
    const [name, rgb] = looks[l.role];
    const own = plain(states(l));
    return sceneLayer(l.scene, l.m ? affMul(m, l.m) : m, (sc) => (rgb < 0 ? own(sc) : recolorStyles(own(sc), rgb)), word(name), clip);
  });
}

/**
 * 표를 앞에 끼운다. table(n) = 앞에 n쪽이 끼었을 때의 표: 표의 쪽 수만큼 뒤의 쪽 번호가 밀리고, 표의 쪽 수는 번호의 자릿수에 따라 달라질 수 있어 맞을 때까지 다시 놓는다.
 * 멈추면 거짓
 */
export async function frontPages(pdf: PdfWriter, engine: Pick<EngineClient, 'paper'>, table: (n: number) => PaperTable, name: string, live: () => boolean): Promise<boolean> {
  let n = 1;
  for (let turn = 0; ; turn++) {
    const text = await engine.paper(table(n));
    if (!live()) return false;
    if (text.pages !== n && turn < 4) {
      n = text.pages;
      continue;
    }
    for (let p = 0; p < text.pages; p++) await pdf.add(textPage(text.scene, p, name), p);
    return true;
  }
}
