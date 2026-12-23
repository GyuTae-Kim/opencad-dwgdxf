// @vitest-environment jsdom
/**
 * 768차: 블록 정의 · 배치 · 다른 도면을 드나드는 길에서도 연관 해치와 연관 치수가 새 객체끼리 이어진다(복사 명령의 표는 assoccopy768).
 * 참조 편집은 작업 사본끼리 이어지고, 저장하면 정의의 객체끼리 이어지며, 주인 없는 기록이 도면에 남지 않는다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineBlockOps } from '../../src/app/blockdefine';
import { type CircleEntity, type InsertEntity, MODEL_SPACE, tableKey } from '../../src/core/model';
import { createImporter } from '../../src/edit/refedit/names';
import { openWorkingSet, planSave } from '../../src/edit/refedit/workset';
import { insertXf } from '../../src/edit/refedit/xform';
import { dropExtrasOps } from '../../src/edit/util/carry';
import { buildWblockDocument } from '../../src/edit/util/wblock';
import { assocScene, countLinks } from '../edit/assocscene';
import type { RealApp } from '../polish/real-app';
import { clip, feed, insertOf, model, other, put, start } from './carry764';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

const ALL = { hatches: 4, plain: 0, points: 31, bad: [] };

function scene(h: RealApp, key = MODEL_SPACE): Record<string, string> {
  const s = assocScene(h.doc, key, h.doc.blocks.get(key)!.recordHandle, () => h.st.session.newHandle());
  h.st.session.commit({ label: 'TEST', ops: s.ops });
  return s.at;
}
/** 장면을 블록 K로 묶고 돌리고 두 배로 키운 참조를 놓는다 */
async function packed(): Promise<{ h: RealApp; top: InsertEntity }> {
  const h = await start();
  const r = defineBlockOps(h.app, { name: 'K', base: { x: 7, y: -3, z: 0 }, handles: Object.values(scene(h)), mode: 'delete' });
  if ('error' in r) throw new Error(r.error);
  h.st.session.commit({ label: 'BLOCK', ops: r.ops });
  const [i] = put(h, insertOf('K', { insert: { x: 1000, y: 50, z: 0 }, scale: { x: 2, y: 2, z: 2 }, rotation: 0.6 }));
  return { h, top: h.doc.entityIndex.get(i!) as InsertEntity };
}
const def = (h: RealApp, key = 'K') => h.doc.blocks.get(key)!.entities;

describe('참조 편집', () => {
  async function open() {
    const { h, top } = await packed();
    const newHandle = () => h.st.session.newHandle();
    const target = { kind: 'block' as const, doc: h.doc, key: 'K', xf: insertXf(h.doc.blocks.get('K')!, top) as Exclude<ReturnType<typeof insertXf>, string> };
    const before = h.doc.objects.size;
    const res = openWorkingSet(target, { host: h.doc, space: MODEL_SPACE, attdefs: false, newHandle });
    h.st.session.commit({ label: 'REFEDIT', ops: res.ops });
    const working = () => model(h).filter((e) => e.type !== 'INSERT' || e.block !== 'K');
    const plan = () => planSave({ target, host: h.doc, space: MODEL_SPACE, working: working(), origin: res.origin, snapshot: res.snapshot, newHandle });
    return { h, working, plan, before };
  }

  it('작업 사본끼리 이어지고, 그대로 저장하면 바뀐 객체가 없다', async () => {
    const { h, working, plan } = await open();
    expect(countLinks(h.doc, working())).toEqual(ALL);
    const p = plan();
    expect([p.kept, p.changed, p.added, p.defOps.length]).toEqual([35, 0, 0, 0]);
  });

  it('경계를 고치면 작업 해치가 따라오고, 복사해 저장하면 정의 안에서 이어진다', async () => {
    const { h, working, plan, before } = await open();
    const hole = working().find((e) => e.type === 'CIRCLE') as CircleEntity;
    const hatches = () => JSON.stringify(working().filter((e) => e.type === 'HATCH'));
    const was = hatches();
    await feed(h, 'SCALE', [hole.handle], `${hole.center.x},${hole.center.y}`, '0.5');
    expect(hatches()).not.toBe(was);
    const first = working().map((e) => e.handle);
    await feed(h, 'COPY', first, '0,0', '0,900', '');
    // 섬을 뺀 나머지를 한 번 더: 해치 하나와 치수의 점 다섯이 풀린다
    await feed(h, 'COPY', first.filter((x) => x !== hole.handle), '0,0', '0,1800', '');
    const p = plan();
    expect([p.left, p.added]).toEqual([[], 69]);
    const ops = [...p.removeWorking, ...p.defOps];
    const kept = new Set(ops.flatMap((o) => (o.kind === 'object' && o.after ? [o.key] : [])));
    const gone = p.removeWorking.flatMap((o) => (o.kind === 'remove' ? [o.entity] : []));
    h.st.session.commit({ label: 'REFEDIT', ops: [...ops, ...dropExtrasOps(h.doc.objects, gone, kept)] });
    expect(countLinks(h.doc, def(h))).toEqual({ hatches: 11, plain: 1, points: 31 * 3 - 5, bad: [] });
    // 새 치수의 사전과 기록만 늘었다: 첫 사본 열넷, 둘째 사본은 섬만 재던 치수 둘(반지름 · 지름)이 연관이 아니다
    expect(h.doc.objects.size - before).toBe(2 * (14 + 12));
  });
});

describe('다른 도면과 배치', () => {
  it('블록 참조를 다른 도면에 붙이거나 외부 참조로 결합해도 정의 안의 연관이 남는다', async () => {
    const { h, top } = await packed();
    const src = h.doc;
    await clip(h, [top.handle]);
    other(h);
    await feed(h, 'PASTECLIP', '0,0');
    expect(countLinks(h.doc, def(h))).toEqual(ALL);
    const imp = createImporter(src, h.doc, (_k, n) => `X$0$${n}`, () => h.st.session.newHandle(), { copyDefinitions: true });
    imp.entity(top);
    h.st.session.commit({ label: 'TEST', ops: imp.ops });
    expect(countLinks(h.doc, def(h, 'X$0$K'))).toEqual(ALL);
  });

  it('도면으로 내보내도(WBLOCK) 이어지고, 일부만 내보내면 없는 객체를 가리키지 않는다', async () => {
    const h = await start();
    const at = scene(h);
    const out = (hs: string[]) => {
      const doc = buildWblockDocument(h.doc, { kind: 'objects', handles: hs, base: { x: 5, y: 5 } }).doc;
      return countLinks(doc, doc.blocks.get(MODEL_SPACE)!.entities);
    };
    expect(out(Object.values(at))).toEqual(ALL);
    expect(out(Object.values(at).filter((x) => x !== at.hole))).toEqual({ hatches: 3, plain: 1, points: 26, bad: [] });
  });

  it('배치를 복사해도 새 배치 안에서 이어지고 원본 배치는 그대로다', async () => {
    const h = await start();
    const lay = h.doc.layouts.find((l) => tableKey(l.blockName) !== MODEL_SPACE)!;
    const key = tableKey(lay.blockName);
    scene(h, key);
    await feed(h, 'LAYOUT', 'C', lay.name, '사본');
    const copy = h.doc.layouts.find((l) => l.name === '사본')!;
    expect(countLinks(h.doc, def(h, tableKey(copy.blockName)))).toEqual(ALL);
    expect(countLinks(h.doc, def(h, key))).toEqual(ALL);
  });

  it('고르지 않게 늘인 블록을 분해하면 원이 타원이 되어도 해치가 이어지고, 어느 연관도 정의를 가리키지 않는다', async () => {
    const { h } = await packed();
    const [i] = put(h, insertOf('K', { insert: { x: 0, y: 900, z: 0 }, scale: { x: 3, y: 1, z: 1 }, rotation: 0 }));
    await feed(h, 'EXPLODE', [i!]);
    const got = countLinks(h.doc, model(h));
    expect(model(h).filter((e) => e.type === 'ELLIPSE').length).toBeGreaterThan(1);
    expect(got.bad).toEqual([]);
    // 휜 폴리선 둘은 스플라인이 되어 변의 중간점과 꼭짓점이 없어지고, 돌려 놓은 참조는 비스듬해져 선으로 풀리므로 삽입점이 없다: 그 세 점만 풀린다
    expect([got.hatches, got.plain, got.points]).toEqual([4, 0, 31 - 3]);
  });
});
