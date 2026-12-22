/**
 * 출력 쪽의 곡선(758차): 장면의 곡선은 도면 전체의 크기에 맞춰 나눠 두므로(범위 대각선 × 2e-5), 큰 모형의 한 부분을 크게 뽑으면 종이에서 각져 보인다
 * (대각선 100 m의 1:5면 현과 곡선이 0.4 mm까지 벌어진다). 종이에서 SHOW_MM 넘게 벗어날 수 있는 장면만, 그 쪽에 나오는 자리를 워커에서 FINE_MM까지
 * 다시 나눠 그려 바꿔 넣는다. 쪽을 적기 바로 앞에 하고(여러 쪽이면 한 쪽씩) 적은 뒤 놓는다. 그리지 못하면 있던 장면 그대로 나간다.
 */
import { tableKey } from '../core/model';
import type { EngineClient } from './engine';
import type { Page } from './export';
import { NO_RENDERER, SpaceScene, affineStretch, sourceRect } from './scene';

/** 종이에서 이보다 벗어날 수 있으면 다시 나눈다. A0 한 장에 맞춘 도면(0.029 mm)은 그대로 — 600 dpi 점 하나가 0.042 mm */
const SHOW_MM = 0.03;
/** 다시 나눌 때의 정밀도(mm) */
const FINE_MM = 0.01;
/** 그림을 덜어 낸 장면의 알림: 정밀한 장면이 이러면 쓰지 않는다 */
const DROPPED = new Set(['scene.piece_limit', 'block.expansion_limit', 'entity.memory_dropped']);

type Layer = Page['layers'][number];
export type FineEngine = Pick<EngineClient, 'build'>;

/** 출력 레이어의 장면을 다시 그리는 데 쓰는 것 */
export interface LayerSource {
  docId: number;
  space: string;
  /** 뷰포트의 선종류 배율 · 주석 축척(psltscale.ts) */
  ltFactor?: number;
  anno?: { annoScale?: string | null; annoAllVisible?: boolean };
  /** 지금 장면의 그림이 제자리에서 벗어날 수 있는 거리(도면 단위 — scene.ts sceneError) */
  error: number;
  /** 새 장면의 스타일 표와 도면층 이름. keys는 새 장면의 도면층 차례 */
  dress(scene: SpaceScene, keys: readonly string[]): Pick<Layer, 'styles' | 'layerName'>;
}

type Rect = [number, number, number, number];

/** 출력 레이어가 나오는 자리(출력 좌표). 없으면 null */
function shownRect(page: Page, L: Layer): Rect | null {
  const r: Rect = [0, 0, page.width, page.height];
  const cut = (b: readonly number[]) => {
    for (const i of [0, 1] as const) {
      r[i] = Math.max(r[i], b[i]!);
      r[i + 2] = Math.min(r[i + 2]!, b[i + 2]!);
    }
  };
  if (L.clipPx) cut(L.clipPx);
  const p = L.clipPoly;
  if (p?.length) {
    const b: Rect = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i + 1 < p.length; i += 2) {
      b[0] = Math.min(b[0], p[i]!);
      b[1] = Math.min(b[1], p[i + 1]!);
      b[2] = Math.max(b[2], p[i]!);
      b[3] = Math.max(b[3], p[i + 1]!);
    }
    cut(b);
  }
  return r[2] > r[0] && r[3] > r[1] ? r : null;
}

async function fineLayer(engine: FineEngine, page: Page, L: Layer, unitsPerMm: number): Promise<Layer> {
  const o = L.source;
  const mmPerUnit = affineStretch(L.m) / unitsPerMm;
  if (!o || !(o.error * mmPerUnit > SHOW_MM)) return L;
  const r = shownRect(page, L);
  const focus = r && sourceRect(L.m, r);
  if (!focus) return L;
  try {
    const msg = await engine.build(o.docId, o.space, o.ltFactor, o.anno, { tolerance: FINE_MM / mmPerUnit, focus });
    if (msg.warnings.some((w) => DROPPED.has(w.code))) return L;
    const scene = new SpaceScene(NO_RENDERER, msg, o.space);
    return { ...L, scene, ...o.dress(scene, msg.layers.map((l) => tableKey(l.name))) };
  } catch {
    return L;
  }
}

/** 쪽의 곡선을 종이에서 매끈하게(다시 그릴 것이 없으면 그 쪽 그대로). unitsPerMm = 쪽의 출력 단위 / mm */
export async function finePage(engine: FineEngine, page: Page, unitsPerMm: number): Promise<Page> {
  const layers: Layer[] = [];
  for (const L of page.layers) layers.push(await fineLayer(engine, page, L, unitsPerMm));
  return layers.some((L, i) => L !== page.layers[i]) ? { ...page, layers } : page;
}
