/**
 * 방 면적표를 열지 않고 평면의 방을 읽는다(809차 — 기호 세기가 방마다 센다). 벽의 도면층과 개구부를 막는 법은 평면 치수(PLANDIM)와 같고, 방의 이름은 방 면적표와 같은 규칙으로 안에 적힌 글에서 고른다.
 * 짐작이라 어느 도면층을 벽으로 보았는지 함께 답한다. 넓이는 답하지 않는다: 개구부를 곧은 선으로 막은 모양이라 방 면적표의 값과 조금 다르다.
 * 일의 양: 벽을 읽는 셈 한 번과, 방의 수와 글의 수의 곱
 */
import type { Vec2 } from '../core/model';
import { type Ink, axesOf } from '../edit/plandim/axes';
import { readPlan, toDrawing } from '../edit/plandim/walls';
import { isWallName } from '../edit/hatch/doorways';
import type { Rect } from './endless';
import { guessUnit, guessWalls, inRing, layersOf } from './plandim';
import { isRoomName, pickName } from './rooms';

type RoomText = { lines: readonly string[]; c: Vec2; corners: Vec2[]; h: number; tag: string };
/** 방의 이름이 될 수 있는 글들 */
export const roomTexts = (labels: Ink['labels'], skip: ReadonlySet<string> = new Set()): RoomText[] => labels.filter((l) => !l.tips && l.corners.length === 4 && !skip.has(l.text)).map((l) => ({ lines: l.lines ?? [l.text], c: l.c, corners: [...l.corners], h: l.h, tag: '' }));
/** 고리 안에 적힌 글에서 고른 이름(없으면 빈 글)과 그 글들(전개도 819차와 함께 쓴다). inner = 그 안에 따로 선 것의 둘레: 중정 안의 건물에 적은 이름은 중정의 이름이 아니다(835차) */
export function nameIn(texts: readonly RoomText[], ring: readonly Vec2[], inner: readonly (readonly Vec2[])[] = []): { name: string; words: string[] } {
  const box = ring.reduce<[number, number, number, number]>((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
  const inside = texts.filter((t) => t.c.x >= box[0] && t.c.x <= box[2] && t.c.y >= box[1] && t.c.y <= box[3] && inRing(ring, t.c) && !inner.some((l) => inRing(l, t.c)));
  return { name: pickName(inside, { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 })?.text ?? '', words: inside.flatMap((t) => [...t.lines]) };
}
export interface PlanRoomAt {
  /** 안에 적힌 이름. 없으면 빈 글 */
  name: string;
  box: Rect;
  has: (p: Vec2) => boolean;
}
/** ink = 도면의 선과 글(mm = 1이면 단위를 모른다: known이 거짓). skip = 방의 이름이 아닌 글(기호에 든 글). 방의 이름이나 벽이 없는 도면이면 빈 목록 */
export function planRooms(ink: Ink, known: boolean, metric: boolean, skip: ReadonlySet<string>): { rooms: PlanRoomAt[]; walls: string[] } {
  const none = { rooms: [], walls: [] };
  const texts = roomTexts(ink.labels, skip);
  if (!texts.some((t) => t.lines.some(isRoomName))) return none;
  const own: Ink = known ? ink : { ...ink, mm: guessUnit(ink, metric) };
  const walls = guessWalls(layersOf(own), own);
  if (!walls.size) return none;
  const on = new Set(axesOf(own).flatMap((a) => a.on.filter((x) => x !== null)));
  const read = readPlan(own, (l) => walls.has(l), new Set(own.strokes.filter((s) => s.on && on.has(s.on))), ![...walls].some(isWallName));
  const rooms = (read?.rooms ?? []).map((r): PlanRoomAt => {
    const ring = r.ring.map((p) => toDrawing(read!.frame, p));
    const box = ring.reduce<[number, number, number, number]>((b, p) => [Math.min(b[0], p.x), Math.min(b[1], p.y), Math.max(b[2], p.x), Math.max(b[3], p.y)], [Infinity, Infinity, -Infinity, -Infinity]);
    return { name: nameIn(texts, ring).name, box, has: (p) => inRing(ring, p) };
  });
  return { rooms, walls: [...walls] };
}
