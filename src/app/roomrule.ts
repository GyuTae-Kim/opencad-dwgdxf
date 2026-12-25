/**
 * 방 면적표의 고르기(778차): 무엇을 벽으로 보고, 안쪽 도형을 빼는지, 벽 끝 사이의 열린 자리를 얼마까지 막는지. AutoCAD에 같은 기능이 없어 모두 정한 것이다.
 *
 *  - 처음 값은 보이는 도면층을 모두 벽으로 보고, 안쪽 도형을 빼고, 열린 자리는 막지 않는다(777차). 도면마다 닫을 때까지 간직하고 저장하지 않는다
 *  - 마구리 없이 끝난 두 줄 벽의 끝은 막고 잰다(780차): 막지 않으면 벽 속이 방에 붙어 넓이가 말없이 커진다. 벽인지 확실한 끝만 막고, 알 수 없는 끝이 함께 있으면 재지 않는다.
 *    해치와 빠른 측정은 AutoCAD처럼 그은 선만 본다
 *  - 도면층은 「뺀 것만」이나 「넣은 것만」으로 적는다. 하나씩 빼면 나중에 생긴 도면층은 벽이고, 벽을 눌러 고르면 고른 것만 벽이다.
 *    이은 외부 참조의 도면층은 이 도면의 이름(`참조|도면층`)으로 고른다
 *  - 치수 · 해치 · 글자는 고르기와 상관없이 벽이 아니다(닫힌 자리는 선 · 폴리선 · 호 · 원 · 타원 · 스플라인만 본다)
 *  - 목록의 줄은 늘 지금 고르기로 잰 값이다: 고르기를 바꾸면 모두 다시 잰다. 안쪽 도형만은 줄마다 달리 정할 수 있고 그 줄에 적힌다
 */
import type { Closing } from '../edit/hatch/openings';
import type { LayerState } from '../render/styles';
import type { WallTest } from './snap-app';

export interface RoomRule {
  /** only면 names만 벽, 아니면 names를 뺀 모두가 벽(표 열쇠) */
  layers: { only: boolean; names: ReadonlySet<string> };
  /** 끊긴 선종류(중심선 · 숨은선)도 벽으로 본다 */
  broken: boolean;
  /** 안쪽 도형을 뺀다 */
  isles: boolean;
  /** 막을 열린 자리의 한도(도면 단위). 0이면 막지 않는다 */
  gap: number;
  /** 마구리 없이 끝난 두 줄 벽의 끝 */
  ends: Ends;
}
/** sure 벽인 것이 확실한 끝만 막는다, all 벽처럼 끝난 것은 모두 막는다, no 막지 않는다, old 이 고르기가 없던 때의 기록(779차까지. 막지 않고 쟀다) */
export type Ends = 'sure' | 'all' | 'no' | 'old';
export const shutsEnds = ({ ends }: Pick<RoomRule, 'ends'>): boolean => ends === 'sure' || ends === 'all';

export const plainRule = (): RoomRule => ({ layers: { only: false, names: new Set() }, broken: true, isles: true, gap: 0, ends: 'sure' });
const allLayers = ({ layers }: RoomRule): boolean => !layers.only && !layers.names.size;
/** 처음 고르기인지 */
export const isPlain = (r: RoomRule): boolean => allLayers(r) && r.broken && r.isles && !r.gap && r.ends === 'sure';

/** 값을 가르는 글: 이것이 같으면 다시 재지 않는다 */
export const ruleKey = (r: RoomRule): string => [r.layers.only ? 'only' : 'but', ...[...r.layers.names].sort(), r.broken, r.isles, r.gap, r.ends].join('\n');

/** 두 줄 벽으로 보는 가장 두꺼운 벽: 400 mm. 단위를 모르거나 막을 자리가 1 m보다 넓으면 그 자리(NEAR까지)의 0.4배 */
export const THICK = 400;
/** 벽 끝을 어림해 막는 한도: 1300 mm. 막을 틈이 이보다 넓으면 더 긴 자리는 벽 끝이 확실할 때만 막는다(789차 — openings.ts) */
export const NEAR = 1300;

/** 닫힌 자리를 찾는 셈에 넘길 것 */
export function scopeOf(r: RoomRule, mm: number | null): { walls?: WallTest; closing?: Pick<Closing, 'limit' | 'near' | 'cap'>; jambs?: { cap: number | null; all: boolean } } {
  const { only, names } = r.layers;
  // 단위를 몰라도 1000이 넘는 틈은 밀리미터로 적은 것이다(다른 단위면 10 m가 넘는다)
  const one = mm ?? (r.gap > 1000 ? 1 : null);
  const near = one ? Math.min(r.gap, NEAR / one) : r.gap;
  return {
    ...(allLayers(r) && r.broken ? {} : { walls: { layer: (k: string) => names.has(k) === only, broken: r.broken } }),
    ...(r.gap > 0 ? { closing: { limit: r.gap, near, cap: Math.max(0.4 * near, one ? THICK / one : 0) } } : {}),
    ...(shutsEnds(r) ? { jambs: { cap: mm ? THICK / mm : null, all: r.ends === 'all' } } : {}),
  };
}

/** 도면층 하나를 넣거나 뺀다 */
export function withLayer(r: RoomRule, key: string, wall: boolean): RoomRule {
  const names = new Set(r.layers.names);
  if (wall === r.layers.only) names.add(key);
  else names.delete(key);
  return { ...r, layers: { only: r.layers.only, names } };
}

/** 도면에서 벽을 눌렀다: 처음이면 그 도면층만, 다음부터는 넣고 빼기 */
export const pressLayer = (r: RoomRule, key: string): RoomRule => (r.layers.only ? withLayer(r, key, !r.layers.names.has(key)) : { ...r, layers: { only: true, names: new Set([key]) } });

export interface WallLayer {
  key: string;
  name: string;
  wall: boolean;
}

/** 고를 도면층들: 보이는 것과, 고른 것 가운데 표에 없거나 끈 것. 이름 차례 */
export function wallLayers(r: RoomRule, layers: ReadonlyMap<string, Pick<LayerState, 'name' | 'on' | 'frozen'>>): WallLayer[] {
  const { only, names } = r.layers;
  const out = new Map<string, WallLayer>();
  for (const [key, l] of layers) if ((l.on && !l.frozen) || names.has(key)) out.set(key, { key, name: l.name, wall: names.has(key) === only });
  for (const key of names) if (!out.has(key)) out.set(key, { key, name: key, wall: only });
  const order = new Intl.Collator(undefined, { numeric: true });
  return [...out.values()].sort((a, b) => order.compare(a.name, b.name));
}

/** 고른 도면층의 이름들(표의 이름으로) */
export const ruleNames = (r: RoomRule, layers: ReadonlyMap<string, Pick<LayerState, 'name'>>): string[] => [...r.layers.names].map((k) => layers.get(k)?.name ?? k);

/** 표와 CSV의 비고에 적을 고르기. 처음 고르기면 비었다 */
export function ruleNotes(r: RoomRule, names: readonly string[], word: (ko: string) => string): string[] {
  return [...(allLayers(r) ? [] : [`${word(r.layers.only ? '벽' : '벽 아님')}: ${names.join(', ')}`]), ...(r.broken ? [] : [word('끊긴 선 제외')]), ...(r.ends === 'all' ? [word('벽 끝 모두 막음')] : shutsEnds(r) ? [] : [word('벽 끝 막지 않음')])];
}
