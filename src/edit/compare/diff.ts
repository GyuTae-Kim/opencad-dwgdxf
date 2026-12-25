/**
 * 도면 한 짝을 통째로 견주기(여러 도면 비교 — 791차). 화면과 앱을 모르고 워커에서 돈다. 모형은 COMPARE와 바뀐 것 목록(changes.ts)의 셈 그대로라, 하나씩 열어
 * 견준 목록과 줄이 같다. AutoCAD의 도면 비교는 모형만 보고 여럿을 한꺼번에 견주지 않아 아래는 모두 정한 것이다.
 *  - 배치의 종이에 그린 것도 이름이 같은 배치끼리 같은 셈으로 견준다: 표제란의 날짜나 개정 표만 바뀐 도면을 「바뀜 없음」이라고 하지 않게. 뷰포트는 자리 · 크기 ·
 *    축척 · 보는 자리 · 동결한 도면층을 본다
 *  - 거의 모두가 한 번에 같은 만큼 옮겨지거나 돌았으면 「통째로 옮겨짐」이라고 하고, 바뀐 것은 옮긴 뒤의 도면에 견주어 말한다
 *  - 비교 설정이 견주지 않는 것(해치 · 특성)만 다르면 그렇다고 말한다
 */
import type { CadDocument, Entity, Layout, ViewportEntity } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import { type UnitSettings, unitSettings } from '../../core/units';
import { type Change, listChanges } from './changes';
import { type CompareResult, compareDrawings, hiddenLayers } from './match';
import { type Detail, type Motion, frameOf, isShift, movedBy } from './relate';
import { type RowFacts, factsOf, groupChanges } from './rows';
import type { CompareOptions } from './signature';

/** 통째로 옮겨진 만큼 */
export interface Whole {
  motion: Motion;
  /** 함께 옮겨진 것과 제자리에 남은 것의 수 */
  n: number;
  stay: number;
}

/** 공간(모형이나 배치) 하나의 견준 결과 */
export interface SpaceDiff {
  /** 배치 이름. 모형이면 빈 글 */
  name: string;
  rows: RowFacts[];
  whole: Whole | null;
  /** 차이 없는 객체의 수 */
  common: number;
}

/** 도면 한 짝의 견준 결과 */
export interface DrawingDiff {
  /** 두 파일의 바이트가 같다. 읽지 않았다 */
  same: boolean;
  /** 모형과, 두 도면에 다 있는 배치들 */
  spaces: SpaceDiff[];
  /** 새 배치와 지워진 배치의 이름 */
  added: string[];
  removed: string[];
  /** 견주지 않은 해치나 특성만 다른 데가 있다 */
  unseen: boolean;
  /** 끄거나 동결한 도면층이라 견주지 않은 객체의 수 */
  hidden: number;
  /** 뒤 도면의 단위 */
  units: UnitSettings | null;
}

/** 셈한 그대로의 결과. 줄마다 담은 객체를 들고 있어 그림을 짓는 데 쓴다(diffsheet.ts) */
export interface SpaceChanges {
  name: string;
  /** 두 도면에서의 블록 열쇠 */
  key: { before: string; after: string };
  /** 바뀐 것들. 줄로 묶기 전이고, 배치면 뷰포트의 바뀜이 끝에 든다 */
  list: Change[];
  whole: Whole | null;
  result: CompareResult;
}

/** 그 배치의 종이를 모형 자리에 놓은 도면. 견주는 셈은 모형만 본다 */
export const spaceAsModel = (doc: CadDocument, key: string): CadDocument => (key === MODEL_SPACE ? doc : { ...doc, blocks: new Map(doc.blocks).set(MODEL_SPACE, doc.blocks.get(key)!) });

const papers = (doc: CadDocument): Layout[] => doc.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE && doc.blocks.has(tableKey(l.blockName))).sort((a, b) => a.tabOrder - b.tabOrder);

/** 한 공간을 견준다 */
export async function compareSpace(before: CadDocument, after: CadDocument, options: CompareOptions, name: string, key: SpaceChanges['key']): Promise<SpaceChanges> {
  const [b, a] = [spaceAsModel(before, key.before), spaceAsModel(after, key.after)];
  const result = compareDrawings(a, b, options);
  const list = await listChanges({
    before: b,
    after: a,
    onlyBefore: result.onlyCompare,
    onlyAfter: result.onlyCurrent,
    renamed: result.renamed.map(([x, y]) => [y, x] as const),
    options: { ...options, hiddenLayer: hiddenLayers(a, b) ?? (() => false) },
  });
  const main = mainBunch(list, result);
  const done = main.length ? await settled(list, main, b, a, options, result) : null;
  // 제자리에 남은 것이 열에 하나를 넘지 않고, 그만큼 옮겨진 것이 절반을 넘어야 통째로 옮겨진 것이다
  const total = result.common + result.onlyCurrent.length;
  if (!done || done.whole.stay * 10 > total || done.whole.n * 2 < total) return { name, key, list, whole: null, result };
  return { name, key, ...done, result };
}

/** 가장 많은 것이 함께 옮겨진 묶음. 제자리에 남은 것이 많거나 묶음이 작으면 빈 목록 */
function mainBunch(list: readonly Change[], { common, renamed, onlyCurrent }: CompareResult): Change[] {
  const by = new Map<number, Change[]>();
  for (const c of list) {
    if (c.bunch < 0) continue;
    const had = by.get(c.bunch);
    if (had) had.push(c);
    else by.set(c.bunch, [c]);
  }
  let most: Change[] = [];
  for (const l of by.values()) if (l.length > most.length) most = l;
  // 번호가 다른 것끼리 같다고 한 것은, 옮겨 온 것이 똑같은 다른 것의 자리에 놓인 것일 수 있어 제자리에 남은 것으로 세지 않는다
  const total = common + onlyCurrent.length;
  return most.length < 2 || (common - renamed.length) * 10 > total || most.length * 10 < total ? [] : most;
}

/** 함께 옮겨진 것들의 대표점으로 옮김을 꼭 맞춘다. 하나의 각으로 정하면 좌표가 큰 도면(측량 좌표)의 끝에서 벌어진다 */
function fitted(main: readonly Change[], before: CadDocument, after: CadDocument): Motion {
  const { motion: t } = main[0]! as { motion: Motion };
  const step = Math.ceil(main.length / 2000);
  const pts = main.flatMap((c, i) => (i % step ? [] : [[frameOf(c.before!, before).at, frameOf(c.after!, after).at] as const]));
  const [b0, a0] = pts[0]!;
  const n = pts.length;
  // 첫 점에서 잰 만큼으로 셈해 큰 좌표의 끝자리를 잃지 않는다
  const mean = (k: 0 | 1, o: { x: number; y: number }): { x: number; y: number } => pts.reduce((m, p) => ({ x: m.x + (p[k].x - o.x) / n, y: m.y + (p[k].y - o.y) / n }), { x: 0, y: 0 });
  const [mb, ma] = [mean(0, b0), mean(1, a0)];
  const flip = t.mirror ? -1 : 1;
  let [dot, cross] = [0, 0];
  for (const [b, a] of pts) {
    const [bx, by, ax, ay] = [b.x - b0.x - mb.x, flip * (b.y - b0.y - mb.y), a.x - a0.x - ma.x, a.y - a0.y - ma.y];
    dot += bx * ax + by * ay;
    cross += bx * ay - by * ax;
  }
  const turned = isShift(t) ? 0 : dot || cross ? Math.atan2(cross, dot) : t.mirror ? 2 * t.angle : t.angle;
  const [c, s] = [t.scale * Math.cos(turned), t.scale * Math.sin(turned)];
  const from = { x: b0.x + mb.x, y: b0.y + mb.y };
  const to = { x: a0.x + ma.x, y: a0.y + ma.y };
  if (isShift(t)) {
    const [dx, dy] = [a0.x - b0.x + (ma.x - mb.x), a0.y - b0.y + (ma.y - mb.y)];
    return { ...t, m: [1, 0, 0, 1, dx, dy], dx, dy };
  }
  return { ...t, m: [c, s, -s * flip, c * flip, to.x - (c * from.x - s * flip * from.y), to.y - (s * from.x + c * flip * from.y)], angle: t.mirror ? turned / 2 : turned };
}

/** 공간에 그 객체들만 있는 도면 */
const onlyWith = (doc: CadDocument, entities: Entity[]): CadDocument => ({ ...doc, blocks: new Map(doc.blocks).set(MODEL_SPACE, { ...doc.blocks.get(MODEL_SPACE)!, entities }) });

/**
 * 통째로 옮겨진 도면의 바뀐 것을, 앞 도면을 그만큼 옮겨 놓고 본 것으로. 옮겨지기만 한 것은 빠지고, 묶음에 들지 않은 것은 앞 도면을 옮긴 자리에서 다시 견주고 짝짓는다:
 * 옮겨지면서 모양까지 바뀐 것은 제자리에 견주어야 같은 것인 줄 안다. 옮긴 만큼이 똑같은 것들의 사이 거리여서 옮겨 온 것이 다른 것의 자리에 놓인 것도 여기서 제 짝을 찾는다.
 * 줄의 앞 객체는 옮긴 사본이다
 */
async function settled(list: readonly Change[], main: readonly Change[], before: CadDocument, after: CadDocument, options: CompareOptions, result: CompareResult): Promise<{ list: Change[]; whole: Whole }> {
  const { bunch } = main[0]!;
  const t = fitted(main, before, after);
  const laid = (e: Entity): Entity => movedBy(e, t, before) ?? e;
  const out: Change[] = [];
  /** 앞 도면의 객체를 옮긴 것. 묶음의 것은 뒤 도면의 짝으로 바꿔 둔다 */
  const now = new Map<string, Entity>();
  const renamed: [string, string][] = [];
  const [restB, restA]: [Entity[], Entity[]] = [[], []];
  for (const c of list) {
    if (c.bunch !== bunch) {
      if (c.after) restA.push(c.after);
      if (c.before) {
        const e = laid(c.before);
        restB.push(e);
        now.set(e.handle, e);
      }
      continue;
    }
    now.set(c.before!.handle, { ...c.after!, handle: c.before!.handle });
    if (c.before!.handle !== c.after!.handle) renamed.push([c.before!.handle, c.after!.handle]);
    const details = c.details.filter((d) => d.label || (d.kind !== 'move' && d.kind !== 'turn'));
    if (details.length) out.push({ ...c, before: laid(c.before!), details, kinds: c.kinds.filter((k) => details.some((d) => d.kind === k)), motion: null, bunch: -1 });
  }
  for (const [a, b] of result.renamed) {
    const e = laid(before.entityIndex.get(b)!);
    restA.push(after.entityIndex.get(a)!);
    restB.push(e);
    now.set(b, e);
  }
  const hiddenLayer = hiddenLayers(after, before) ?? (() => false);
  const r = compareDrawings(onlyWith(after, restA), onlyWith(before, restB), { ...options, hiddenLayer });
  // 옮겨 놓아도 제 짝을 찾지 못한 둘은 처음에 본 대로 제자리에 남은 것이다
  const [aloneA, aloneB] = [new Set(r.onlyCurrent), new Set(r.onlyCompare)];
  let stay = result.common - result.renamed.length;
  for (const [a, b] of result.renamed) {
    if (!aloneA.has(a) || !aloneB.has(b)) continue;
    aloneA.delete(a);
    aloneB.delete(b);
    now.set(b, { ...after.entityIndex.get(a)!, handle: b });
    renamed.push([b, a]);
    stay++;
  }
  const whole = { motion: t, n: main.length + r.common, stay };
  if (!aloneA.size && !aloneB.size) return { list: out, whole };
  const entityIndex = new Map(before.entityIndex);
  for (const [k, e] of now) entityIndex.set(k, e);
  const moved = { ...onlyWith(before, before.blocks.get(MODEL_SPACE)!.entities.map((e) => now.get(e.handle) ?? e)), entityIndex };
  const again = await listChanges({ before: moved, after, onlyBefore: [...aloneB], onlyAfter: [...aloneA], renamed: [...renamed, ...r.renamed.map(([x, y]) => [y, x] as [string, string])], options: { ...options, hiddenLayer } });
  return { list: [...out, ...again], whole };
}

/** 모형과, 이름이 같은 배치들을 견준다 */
export async function compareSpaces(before: CadDocument, after: CadDocument, options: CompareOptions): Promise<{ spaces: SpaceChanges[]; added: string[]; removed: string[] }> {
  const old = new Map(papers(before).map((l) => [tableKey(l.name), l]));
  const now = papers(after);
  const model = await compareSpace(before, after, options, '', { before: MODEL_SPACE, after: MODEL_SPACE });
  const spaces = [model];
  const added: string[] = [];
  for (const l of now) {
    const was = old.get(tableKey(l.name));
    if (!was) {
      added.push(l.name);
      continue;
    }
    old.delete(tableKey(l.name));
    const s = await compareSpace(before, after, options, l.name, { before: tableKey(was.blockName), after: tableKey(l.blockName) });
    s.list.push(...viewChanges(before, was, after, l, 10 ** -options.tolerance, model.whole));
    spaces.push(s);
  }
  return { spaces, added, removed: [...old.values()].map((l) => l.name) };
}

export async function diffDrawings(before: CadDocument, after: CadDocument, options: CompareOptions): Promise<DrawingDiff> {
  const { spaces, added, removed } = await compareSpaces(before, after, options);
  const full = options.text && options.hatch && options.props === 127;
  const all = { ...options, text: true, hatch: true, props: 127 };
  const unseen =
    !full &&
    spaces.some(({ key, whole, result }) => {
      // 통째로 옮겨진 공간은 모두 달라 가를 수 없다
      if (whole) return false;
      const r = compareDrawings(spaceAsModel(after, key.after), spaceAsModel(before, key.before), all);
      return r.onlyCurrent.length !== result.onlyCurrent.length || r.onlyCompare.length !== result.onlyCompare.length;
    });
  return {
    same: false,
    spaces: spaces.map(({ name, list, whole, result }) => ({ name, rows: groupChanges(list).map((of) => factsOf(of, before, after)), whole, common: result.common })),
    added,
    removed,
    unseen,
    hidden: spaces.reduce((n, s) => n + s.result.hidden, 0),
    units: unitSettings(after),
  };
}

// --- 뷰포트 ---------------------------------------------------------------------

function viewports(doc: CadDocument, l: Layout): ViewportEntity[] {
  const all = (doc.blocks.get(tableKey(l.blockName))?.entities ?? []).filter((e: Entity): e is ViewportEntity => e.type === 'VIEWPORT');
  // 종이 전체를 뜻하는 것은 뷰포트가 아니다(scene.ts layoutViewports와 같은 판정)
  const sheet = all.find((v) => v.id === 1) ?? all.find((v) => v.handle === l.viewport) ?? all[0];
  return all.filter((v) => v !== sheet);
}

/** 뷰포트 가운데에 보이는 모형의 점 */
function seen(v: ViewportEntity): { x: number; y: number } {
  const [c, s] = [Math.cos(-v.twistAngle), Math.sin(-v.twistAngle)];
  return { x: v.viewTarget.x + c * v.viewCenter.x - s * v.viewCenter.y, y: v.viewTarget.y + s * v.viewCenter.x + c * v.viewCenter.y };
}

const ratio = (v: ViewportEntity): string => {
  const k = v.height / v.viewHeight;
  const n = (x: number): string => String(+x.toPrecision(5));
  return !(k > 0) || !Number.isFinite(k) ? '' : k >= 1 ? `${n(k)}:1` : `1:${n(1 / k)}`;
};

/** 두 배치의 뷰포트를 견준다. 번호(핸들)가 같은 것끼리, 남은 것은 같은 자리의 것끼리 */
function viewChanges(before: CadDocument, was: Layout, after: CadDocument, now: Layout, tol: number, whole: Whole | null): Change[] {
  const [old, list] = [viewports(before, was), viewports(after, now)];
  const near = (x: number, y: number, size = 0): boolean => Math.abs(x - y) <= tol + 1e-9 * size;
  const spot = (x: ViewportEntity, y: ViewportEntity): boolean => near(x.center.x, y.center.x) && near(x.center.y, y.center.y) && near(x.width, y.width) && near(x.height, y.height);
  const mates = new Map<ViewportEntity, ViewportEntity>();
  const free = new Set(old);
  const firm = !before.handlesMade && !after.handlesMade;
  for (const same of [(x: ViewportEntity, y: ViewportEntity) => firm && x.handle === y.handle, spot])
    for (const v of list) {
      if (mates.has(v)) continue;
      const m = [...free].find((x) => same(x, v));
      if (!m) continue;
      mates.set(v, m);
      free.delete(m);
    }
  const out = list.flatMap((v): Change[] => {
    const m = mates.get(v);
    if (!m) return [{ kinds: ['add'], details: [], before: null, after: v, motion: null, bunch: -1 }];
    const details: Detail[] = [];
    const [dx, dy] = [v.center.x - m.center.x, v.center.y - m.center.y];
    const shifted = !near(dx, 0) || !near(dy, 0);
    if (shifted) details.push({ kind: 'move', label: '' });
    if (!near(v.width, m.width)) details.push({ kind: 'shape', label: '폭', from: { len: m.width }, to: { len: v.width } });
    if (!near(v.height, m.height)) details.push({ kind: 'shape', label: '높이', from: { len: m.height }, to: { len: v.height } });
    if ((v.status !== 0) !== (m.status !== 0)) details.push({ kind: 'prop', label: v.status ? '켜짐' : '꺼짐' });
    if (ratio(v) !== ratio(m)) details.push({ kind: 'prop', label: '축척', from: ratio(m), to: ratio(v) });
    // 도면을 통째로 옮기고 뷰포트도 따라 옮겼으면 같은 데를 본다
    const at = seen(m);
    const to = seen(v);
    const [px, py] = whole ? [whole.motion.m[0] * at.x + whole.motion.m[2] * at.y + whole.motion.m[4], whole.motion.m[1] * at.x + whole.motion.m[3] * at.y + whole.motion.m[5]] : [at.x, at.y];
    const size = Math.abs(to.x) + Math.abs(to.y);
    const turned = Math.abs(Math.sin((v.twistAngle - m.twistAngle) / 2)) > 1e-9 && !(whole && Math.abs(Math.abs(Math.sin((v.twistAngle - m.twistAngle) / 2)) - Math.abs(Math.sin(whole.motion.angle / 2))) < 1e-9);
    if (turned || !near(px, to.x, size) || !near(py, to.y, size)) details.push({ kind: 'prop', label: '보는 자리' });
    const frozen = (x: ViewportEntity): string => [...new Set(x.frozenLayers.map(tableKey))].sort().join(', ');
    if (frozen(v) !== frozen(m)) details.push({ kind: 'prop', label: '동결한 도면층', from: frozen(m) || null, to: frozen(v) || null });
    const kinds = (['shape', 'move', 'prop'] as const).filter((k) => details.some((d) => d.kind === k));
    const motion: Motion | null = shifted ? { m: [1, 0, 0, 1, dx, dy], dx, dy, dz: 0, angle: 0, scale: 1, mirror: false } : null;
    return details.length ? [{ kinds, details, before: m, after: v, motion, bunch: -1 }] : [];
  });
  return [...out, ...[...free].map((v): Change => ({ kinds: ['del'], details: [], before: v, after: null, motion: null, bunch: -1 }))];
}
