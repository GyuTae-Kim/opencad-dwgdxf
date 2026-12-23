/** 768차 무작위 한 번(vitest 없이도 쓴다): 장면을 아무 자리에 놓고 일부를 골라 여러 벌 복사한 뒤 이어진 수를 답과 견준다 */
import { type CadDocument, type CadObject, type Entity, MODEL_SPACE, type RawTag } from '../../src/core/model';
import { DIMASSOC_KEY, OSNAP, assocKeys, curveParam, dimAssocOf, snapRef, tolFor } from '../../src/edit/dim/assoc';
import { type Affine, affApply, affDet, affMul, affRotate, affScale, affTranslate } from '../../src/edit/geom/math';
import { copyEntity } from '../../src/edit/geom/query';
import { mapBlockContents } from '../../src/edit/geom/xannot';
import { applyOps } from '../../src/edit/session';
import { type Twin, linkCopies } from '../../src/edit/util/assoccopy';
import { type LinkCount, assocScene, countLinks, expectLinks } from './assocscene';
import { newDoc } from './make';

export interface Trial {
  /** 경우의 이름: 자리 · 돌출 · 길 · 도면 · 고른 것 */
  tags: string[];
  want: LinkCount;
  got: LinkCount;
  /** 원본 도면이 그대로인지 */
  kept: boolean;
}

const looks = (doc: CadDocument, ents: readonly Entity[]) => JSON.stringify([ents, ents.map((e) => (e.type === 'DIMENSION' ? (dimAssocOf(doc, e)?.obj as { raw?: RawTag[] } | undefined)?.raw : 0))]);

/** 고르지 않게 늘인 사본에서 아직 제 형상의 스냅 점(또는 곡선 위)에 있는 치수 점의 수: 연관 기록을 쓰지 않고 자리로만 센다 */
function stillSnaps(src: CadDocument, dst: CadDocument, twins: readonly Twin[]): number {
  let n = 0;
  const lists = new Map<string, Entity[]>();
  for (const t of twins) lists.set(t.from.handle, [...(lists.get(t.from.handle) ?? []), t.e]);
  for (const { e, from } of twins) {
    if (e.type !== 'DIMENSION' || from.type !== 'DIMENSION') continue;
    const i = lists.get(from.handle)!.indexOf(e);
    dimAssocOf(src, from)?.data.refs.forEach((r, j) => {
      const key = assocKeys(from)[j];
      const geo = r && [...r.ids, ...(r.ids2 ?? [])].map((h) => lists.get(h)?.[i]);
      if (!key || !geo || geo.some((g) => !g)) return;
      const tol = tolFor(e[key]) * 0.1;
      const on = geo.every((g) => (curveParam(g!, e[key])?.d ?? 0) <= tol);
      const at = r.ids2 || r.osnap === OSNAP.NEAR ? on : !!snapRef(dst, geo[0]!, r.osnap, e[key], tol);
      if (at) n++;
    });
  }
  return n;
}

export function assocTrial(r: () => number): Trial {
  const pick = <T>(...l: T[]): T => l[Math.floor(r() * l.length)]!;
  const src = newDoc();
  let n = 0x100;
  const alloc = () => (n++).toString(16).toUpperCase();
  const survey = r() < 0.4;
  const flip = r() < 0.3;
  const at = survey ? affTranslate(4.1e6 + 1e4 * r(), 3.2e6 + 1e4 * r()) : affTranslate(500 * r() - 250, 500 * r() - 250);
  const size = pick(0.1, 1, 1, 7.3, 50);
  const place = affMul(at, affMul(affRotate(r() < 0.3 ? 0 : 6.28 * r()), affScale(size, size)));
  const scene = assocScene(src, MODEL_SPACE, undefined, alloc, place, flip);
  applyOps(src, scene.ops);
  const ents = src.blocks.get(MODEL_SPACE)!.entities;
  const before = looks(src, ents);
  const names = Object.keys(scene.at);
  const whole = r() < 0.4;
  const picked = names.filter(() => whole || r() < 0.85);
  const list = picked.map((k) => ents.find((e) => e.handle === scene.at[k])!);
  // 다른 도면: 새 핸들이 원본 도면의 핸들과 겹치게 센다
  const foreign = r() < 0.3;
  const dst = foreign ? newDoc() : src;
  if (foreign) n = 0x100 + Math.floor(40 * r());
  const copies = pick(1, 1, 2, 3);
  const how = pick('옮김', '돌림', '늘임', '대칭', '분해', '고르지 않은 분해');
  const c = affApply(place, { x: 100, y: 50 });
  const twins: Twin[] = [];
  let lost = 0;
  for (let i = 0; i < copies; i++) {
    const turn: Affine = { '옮김': affTranslate(0, 0), '돌림': affRotate(6.28 * r()), '늘임': affScale(2.5, 2.5), '대칭': [-1, 0, 0, 1, 0, 0] as Affine, '분해': affMul(affRotate(6.28 * r()), affScale(pick(-1.5, 1.5), 1.5)), '고르지 않은 분해': affMul(affRotate(6.28 * r()), affScale(3, pick(1, -1))) }[how]!;
    const m = affMul(affTranslate(300 * size * (i + 1), 0), affMul(affTranslate(c.x, c.y), affMul(turn, affTranslate(-c.x, -c.y))));
    // 뒤집은 글자는 바로 서느라 삽입점이 옮겨 간다: 그 점을 잰 치수는 이을 수 없다
    if (affDet(m) < 0 && picked.includes('d13') && picked.includes('word')) lost++;
    for (const from of list) {
      const out = how.endsWith('분해') ? mapBlockContents([from], m, src, {}, false).ents : (copyEntity(from, m, src).add ?? []);
      for (const e of out) {
        e.handle = alloc();
        delete e.xdict;
        delete e.reactors;
        twins.push({ e, from });
      }
    }
  }
  const put = (key: string, o: CadObject) => void dst.objects.set(key, o);
  linkCopies(dst, twins, foreign, (d) => dimAssocOf(src, d)?.data ?? null, (dim, make) => {
    const [xh, h] = [alloc(), alloc()];
    dim.xdict = xh;
    put(xh, { type: 'DICTIONARY', handle: xh, owner: dim.handle, entries: new Map([[DIMASSOC_KEY, h]]), hardOwner: true, cloning: 1 } as CadObject);
    put(h, make(h, xh));
    return h;
  });
  const one = expectLinks(scene, new Set(picked));
  if (how === '고르지 않은 분해') lost = one.points * copies - stillSnaps(src, dst, twins);
  return {
    tags: [survey ? '측량 좌표' : '원점 둘레', flip ? '돌출 −Z' : '돌출 +Z', how, foreign ? '다른 도면' : '같은 도면', whole ? '모두' : '일부', `${copies}벌`],
    want: { hatches: one.hatches * copies, plain: one.plain * copies, points: one.points * copies - lost, bad: [] },
    got: countLinks(dst, twins.map((t) => t.e)),
    kept: looks(src, ents) === before,
  };
}
