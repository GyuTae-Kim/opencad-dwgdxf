/**
 * 앱이 넣은 계단 그림의 표지(STAIR — 811차). 그림 하나가 블록 참조 하나이고, 확장 자료에 어느 계단의 무슨 그림인지와 넣은 값을 모두 적는다: 저장하고 다시 연 뒤에도, 다른 자리로 옮기거나 베낀 뒤에도 같은 계단의 그림을 함께 고친다
 * sum = 넣을 때의 그림의 자리들을 더한 값. 다르면 사람이 블록 안을 고친 것이다
 */
import type { Entity, InsertEntity, XData } from '../../core/model';
import type { PlanKind } from './plan';
import { FIRST_STAIR, FORMS, type StairSpec } from './shape';
import { isWound } from './wind';

export const STAIR_APP = 'OPENCAD_STAIR';
export type View = PlanKind | 'cut' | 'table';
const VIEWS: readonly View[] = ['low', 'mid', 'top', 'cut', 'table'];
export interface StairMark {
  /** 계단의 이름표와 사람이 붙인 이름 */
  id: string;
  name: string;
  view: View;
  spec: StairSpec;
  /** 오르는 쪽(라디안)과, 글자 높이(mm) */
  turn: number;
  tall: number;
  /** 치수를 함께 넣었다 */
  dims: boolean;
  sum: number;
  /** 가운데층의 평면이면 아래에서 몇째 층인지(1부터 — 812차). 층고가 층마다 다를 때만 뜻이 있다 */
  level?: number;
}
/** 차례를 바꾸지 말 것: 파일에 적힌 차례다. 새 값은 끝에 */
const REALS = ['rise', 'width', 'maxRiser', 'minTread', 'tread', 'landing', 'gap', 'nosing', 'waist', 'slab', 'rail', 'cover', 'head', 'cutAt', 'paceLow', 'paceHigh', 'roomLong', 'roomWide'] as const;
const INTS = ['risers', 'first', 'hand', 'floors', 'cutRun'] as const;
/** 돌음계단의 값(814차)은 글 하나에: 실수의 뒤에는 층마다의 층고가 이어져 더 끼울 수 없다. 그 앞에 넣은 계단에는 이 글이 없다 */
const WOUND_KEYS = ['wind', 'walk', 'post', 'narrow', 'sweep'] as const;
const woundText = (s: StairSpec): string => WOUND_KEYS.map((k) => `${k}=${s[k]}`).join(';');
const readWound = (t = ''): Partial<StairSpec> => ((had) => Object.fromEntries(WOUND_KEYS.map((k) => [k, ((v) => (v >= 0 && Number.isFinite(v) ? v : FIRST_STAIR[k]))(Number(had.get(k) || NaN))])))(new Map(t.split(';').map((x) => x.split('=') as [string, string])));

export const isStairMark = (e: Entity | undefined): e is InsertEntity => e?.type === 'INSERT' && !!e.xdata?.some((x) => x.app === STAIR_APP);
export const stairMark = ({ id, name, view, spec, turn, tall, dims, sum, level = 1 }: StairMark): XData => ({
  app: STAIR_APP,
  items: [...[id, name.slice(0, 120), view, spec.form, ...(isWound(spec.form) ? [woundText(spec)] : [])].map((value) => ({ code: 1000, value })), ...[turn, tall, sum, ...REALS.map((k) => spec[k]), ...spec.rises].map((value) => ({ code: 1040, value })), ...[dims ? 1 : 0, ...INTS.map((k) => spec[k]), ...(level > 1 ? [level] : [])].map((value) => ({ code: 1070, value }))],
});
export function readStairMark(e: Entity): StairMark | null {
  const items = e.xdata?.find((x) => x.app === STAIR_APP)?.items;
  if (!items) return null;
  const words = items.filter((i) => i.code === 1000).map((i) => String(i.value));
  const [reals, ints] = [1040, 1070].map((c) => items.filter((i) => i.code === c).map((i) => Number(i.value))) as [number[], number[]];
  const [id = '', name = '', kind, how, wound] = words;
  const [view, form] = [VIEWS.find((v) => v === kind), FORMS.find((f) => f === how)];
  if (!id || !view || !form || reals.length < 3 + REALS.length || ints.length < 1 + INTS.length || ![...reals, ...ints].every(Number.isFinite)) return null;
  const spec = { form, ...readWound(wound), ...Object.fromEntries([...REALS.map((k, i) => [k, reals[3 + i]!]), ...INTS.map((k, i) => [k, ints[1 + i]!])]), rises: reals.slice(3 + REALS.length) } as unknown as StairSpec;
  if (!(spec.rise > 0) || !(spec.width > 0) || !(spec.maxRiser > 0) || !(spec.minTread > 0) || spec.floors < 1 || spec.rises.some((v) => !(v > 0)) || (spec.rises.length > 0 && spec.rises.length !== spec.floors)) return null;
  const level = ints[1 + INTS.length] ?? 1;
  return { id, name, view, spec: { ...spec, hand: spec.hand < 0 ? -1 : 1, cutRun: spec.cutRun === 2 ? 2 : 1 }, turn: reals[0]!, tall: reals[1]!, sum: reals[2]!, dims: !!ints[0], ...(level > 1 ? { level } : {}) };
}
