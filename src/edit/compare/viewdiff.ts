/**
 * 배치 하나를 견주는 데 드는 것(797차에 diff.ts에서 나눔): 종이를 모형 자리에 놓은 도면과, 뷰포트의 자리 · 크기 · 축척 · 보는 자리 · 동결한 도면층의 바뀜.
 * 여러 도면 비교(diff.ts)와 배치를 연 비교 세션(app/compare-session.ts)이 함께 쓴다
 */
import type { CadDocument, Entity, Layout, ViewportEntity } from '../../core/model';
import { MODEL_SPACE, tableKey } from '../../core/model';
import type { Change } from './changes';
import type { Whole } from './diff';
import type { Detail, Motion } from './relate';

/** 그 배치의 종이를 모형 자리에 놓은 도면. 견주는 셈은 모형만 본다 */
export const spaceAsModel = (doc: CadDocument, key: string): CadDocument => (key === MODEL_SPACE ? doc : { ...doc, blocks: new Map(doc.blocks).set(MODEL_SPACE, doc.blocks.get(key)!) });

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

/** 두 배치의 뷰포트를 견준다. 번호(핸들)가 같은 것끼리, 남은 것은 같은 자리의 것끼리. whole = 모형이 통째로 옮겨진 만큼. 배치를 열어 견줄 때도 쓴다(797차) */
export function viewChanges(before: CadDocument, was: Layout, after: CadDocument, now: Layout, tol: number, whole: Whole | null): Change[] {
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
