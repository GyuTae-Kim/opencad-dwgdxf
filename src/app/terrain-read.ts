/**
 * 도면에서 높이가 든 점과 선을 모은다(TERRAIN — 805차). 점 객체와 블록의 자리에서 높이를 읽는 차례: 객체의 Z, 블록의 속성, 곁에 적은 글(edit/ground/heights.ts). 고도가 든 폴리선과 3D 폴리선은 꺾이는 선이다:
 * 등고선이 그려진 지형도가 그렇다. 블록과 이은 외부 참조 안의 것도 보고, 끄거나 동결한 도면층의 것은 뺀다. 높이를 알 수 없는 점은 0으로 보지 않고 뺀 수를 말한다
 */
import type { InsertEntity } from '../core/model';
import { MODEL_SPACE } from '../core/model';
import { readHeight, pairHeights } from '../edit/ground/heights';
import { isGroundMark, readGroundMark } from '../edit/ground/mark';
import type { P2 } from '../edit/ground/soup';
import { isRebarOwn } from '../edit/rebar/mark';
import { isSewerMark } from '../edit/sewer/mark';
import { flattenPiece } from '../edit/geom/curve';
import { entityPath } from '../edit/geom/path';
import type { App } from './app';
import type { DocState } from './docstate';
import { gather } from './pointgather';
import { textsIn } from './roomtext';

export interface Spot {
  /** 도면의 자리와 객체의 Z */
  p: P2;
  z: number;
  /** 속성이나 글에서 읽은 높이(m) */
  said: number | null;
  src: string;
  layer: string;
  node: boolean;
}
export interface High {
  src: string;
  layer: string;
  closed: boolean;
  pts: { x: number; y: number; z: number }[];
}
export interface Seen {
  spots: Spot[];
  lines: High[];
  /** 소수점이 없어 높이로 읽지 않은 글과, 어느 점의 것인지 모르는 글 */
  plain: { at: P2; text: string }[];
  unsure: { at: P2; text: string }[];
}
const TAG = /^(?:Z|H|EL|ELEV\w*|HEIGHT|LEVEL|GH|표고|높이|지반고|高程|標高|标高|H\u00d6HE)$/i;

/** 볼록 값이 있는 변을 짧은 선으로: 10도마다 */
export function bowed(a: P2, b: P2, bulge: number): P2[] {
  if (!bulge || !Number.isFinite(bulge)) return [];
  const n = Math.ceil((4 * Math.abs(Math.atan(bulge)) * 18) / Math.PI);
  const t = (1 - bulge * bulge) / (4 * bulge);
  const c = { x: (a.x + b.x) / 2 - (b.y - a.y) * t, y: (a.y + b.y) / 2 + (b.x - a.x) * t };
  const turn = (4 * Math.atan(bulge)) / n;
  return Array.from({ length: n - 1 }, (_, i) => ((w) => ({ x: c.x + (a.x - c.x) * Math.cos(w) - (a.y - c.y) * Math.sin(w), y: c.y + (a.x - c.x) * Math.sin(w) + (a.y - c.y) * Math.cos(w) }))(turn * (i + 1)));
}

export function readTerrain(app: App, st: DocState): Seen | null {
  const picker = app.pickerFor(st, MODEL_SPACE);
  if (!picker) return null;
  const { doc } = st;
  const tops = doc.blocks.get(MODEL_SPACE)?.entities ?? [];
  const own = (e: (typeof tops)[number]): boolean => (isGroundMark(e) && readGroundMark(e)?.kind !== 'shot') || isSewerMark(e) || isRebarOwn(e);
  const found = gather(st, picker, tops, { kinds: new Set(['node', 'block', 'vertex', 'end'] as const), inner: true }, own);
  let spots: Spot[] = [];
  const lines = new Map<string, High>();
  /** 안의 점이 높이를 가진 블록들 */
  const inside = new Set<Spot>();
  const inserts = new Map<string, Spot>();
  for (const f of found) {
    const path = f.src.split('#')[0]!;
    if (f.kind === 'block' || f.kind === 'node') {
      const spot: Spot = { p: { x: f.x, y: f.y }, z: f.z, said: null, src: f.src, layer: f.layer, node: f.kind === 'node' };
      if (f.kind === 'block') inserts.set(path, spot);
      else {
        // 측점 블록 안의 점 객체는 블록의 자리와 하나다. 높이가 든 쪽을 남긴다
        const up = inserts.get(path.split('/').slice(0, -1).join('/').replace(/@[^/]*$/, ''));
        if (up && Math.hypot(up.p.x - f.x, up.p.y - f.y) < 1e-6 * (1 + Math.abs(f.x) + Math.abs(f.y))) {
          if (!f.z) continue;
          if (!up.z) inside.add(up);
        }
      }
      spots.push(spot);
      continue;
    }
    let l = lines.get(path);
    if (!l) lines.set(path, (l = { src: path, layer: f.layer, closed: !!f.closed, pts: [] }));
    const last = l.pts.at(-1);
    if (last && l.pts.length) for (const q of bowed(last, f, bend.get(l) ?? 0)) l.pts.push({ ...q, z: last.z });
    l.pts.push({ x: f.x, y: f.y, z: f.z });
    bend.set(l, f.bulge ?? 0);
  }
  if (inside.size) spots = spots.filter((s) => !inside.has(s));
  // 닫힌 폴리선의 마지막 변
  for (const l of lines.values()) if (l.closed && l.pts.length > 1) for (const q of bowed(l.pts.at(-1)!, l.pts[0]!, bend.get(l) ?? 0)) l.pts.push({ ...q, z: l.pts[0]!.z });
  // 속성에 적은 높이
  const told = new Set<string>();
  for (const s of spots) {
    if (s.z || s.src.includes('/')) continue;
    const e = doc.entityIndex.get(s.src.split('#')[0]!) as InsertEntity | undefined;
    const read = (e?.type === 'INSERT' ? e.attribs : []).flatMap((a) => ((w) => (w ? [{ tag: a.tag, ...w }] : []))(readHeight(a.mtext?.text ?? a.text)));
    const hit = read.find((a) => TAG.test(a.tag)) ?? ((l) => (l.length === 1 ? l[0] : undefined))(read.filter((a) => a.digits));
    if (!hit) continue;
    s.said = hit.z;
    told.add(e!.handle);
  }
  // 곁의 글
  const words = textsIn(doc, picker, { minX: -1e12, minY: -1e12, maxX: 1e12, maxY: 1e12 }).flatMap((t) => {
    const top = doc.entityIndex.get(t.top);
    const w = t.lines.length === 1 && t.corners.length === 4 && !(t.tag && told.has(t.top)) && !(top && own(top)) ? readHeight(t.lines[0]!) : null;
    return w ? [{ ...w, text: t.lines[0]!.trim(), ring: t.corners, h: t.h, at: { x: t.c.x, y: t.c.y } }] : [];
  });
  const blank = spots.filter((s) => !s.z && s.said === null);
  const plain: Seen['plain'] = [];
  const unsure: Seen['unsure'] = [];
  if (words.length && blank.length) {
    const exact = words.filter((w) => w.digits);
    const whole = words.filter((w) => !w.digits);
    // 소수점이 있는 글이 거의 없고, 1부터 이어지는 번호도 아니면 정수도 높이다
    const span = whole.reduce((m, w) => [Math.min(m[0]!, w.z), Math.max(m[1]!, w.z)], [Infinity, -Infinity]);
    const numbers = new Set(whole.map((w) => w.z)).size > 0.8 * whole.length && span[1]! - span[0]! < 1.5 * whole.length;
    const use = exact.length < 0.2 * words.length && whole.length > 2 && !numbers ? words : exact;
    const { of, unsure: maybe } = pairHeights(blank.map((s) => s.p), use);
    of.forEach((t, i) => t >= 0 && (blank[i]!.said = use[t]!.z));
    unsure.push(...maybe.map((t) => ({ at: use[t]!.at, text: use[t]!.text })));
    if (use !== words && whole.length && blank.some((s) => s.said !== null)) {
      const left = blank.filter((s) => s.said === null);
      for (const t of pairHeights(left.map((s) => s.p), whole).of) if (t >= 0) plain.push({ at: whole[t]!.at, text: whole[t]!.text });
    }
  }
  return { spots, lines: [...lines.values()].filter((l) => l.pts.some((p) => p.z)), plain, unsure };
}
/** 폴리선마다 앞 귀의 볼록 값 */
const bend = new WeakMap<High, number>();

/** 고른 객체를 꺾은선으로(도면의 자리). 선으로 이루어지지 않은 객체면 null */
export function lineFrom(st: DocState, handle: string, tol: number): { pts: { x: number; y: number; z: number }[]; closed: boolean } | null {
  const e = st.doc.entityIndex.get(handle);
  const path = e && entityPath(e);
  if (!e || !path?.pieces.length) return null;
  const pts: { x: number; y: number; z: number }[] = [];
  for (const pc of path.pieces) {
    const own = flattenPiece(pc, tol);
    const [za, zb] = pc.k === 'line' ? [(pc as { za?: number }).za ?? path.z ?? 0, (pc as { zb?: number }).zb ?? path.z ?? 0] : [path.z ?? 0, path.z ?? 0];
    own.forEach((p, i) => {
      const last = pts.at(-1);
      if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 1e-9 * (1 + Math.abs(p.x) + Math.abs(p.y))) pts.push({ x: p.x, y: p.y, z: za + ((zb - za) * i) / Math.max(1, own.length - 1) });
    });
  }
  const [a, b] = [pts[0]!, pts.at(-1)!];
  const shut = Math.hypot(a.x - b.x, a.y - b.y) <= Math.max(tol, 1e-9 * (1 + Math.abs(a.x) + Math.abs(a.y)));
  if (shut && pts.length > 2) pts.pop();
  return pts.length > 1 ? { pts, closed: path.closed || (shut && pts.length > 2) } : null;
}
