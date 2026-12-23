// @vitest-environment jsdom
/**
 * 762차: 진짜 -COMPARE → COMPAREIMPORT 모두(ALL) — 답을 아는 작은 도면 둘.
 * - 현재 도면에서 끈 도면층의 객체는 비교하지 않고 그 수를 알린다. 시작점만 다른 닫힌 폴리선은 차이가 아니다.
 * - 같은 이름의 다른 블록은 `_$0$_이름`으로 들이고 알린다. 상자가 없는 구성선도 「모두」에 든다. 되돌리기는 한 번.
 * - 다시 비교하면 비교 도면에만 있는 것이 없다.
 * 비교 셈과 가져오기는 진짜, 그림 짓기와 도구막대만 빈 칸(641차 comparevars641 틀).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { activeCompare, closeCompare, registerCompareCommands } from '../../src/app/compare';
import { CompareSession } from '../../src/app/compare-session';
import { bindCommitHooks } from '../../src/app/hooks';
import { EditSession } from '../../src/edit/session';
import { Doc, insert, line, lw } from '../compare/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../../src/app/compare-ui', async (orig) => ({
  ...(await orig<object>()),
  CompareToolbar: class {
    update(): void {}
    setVisible(): void {}
    dispose(): void {}
  },
}));

HTMLCanvasElement.prototype.getContext = (() => null) as never;

beforeEach(() => {
  localStorage.clear();
  const proto = CompareSession.prototype as unknown as Record<string, () => void>;
  for (const m of ['disposeEdited', 'buildCurScene', 'buildCloudScene', 'buildCmpScene', 'install']) vi.spyOn(proto, m).mockImplementation(() => {});
});

afterEach(() => {
  closeCompare();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const SQ: [number, number][] = [
  [0, 0],
  [10, 0],
  [10, 5],
  [0, 5],
];

/** 새 도면에 도면층 A · 의자 블록 · 폴리선. 비교 도면(cmp)은 의자의 다리가 길고, 폴리선의 시작점이 다르고, 구성선이 하나 더 있다 */
function fill(doc: CadDocument, cmp: boolean): void {
  const mk = new Doc(cmp ? 0x4000 : 0x3000);
  doc.layers.set('A', { ...structuredClone(doc.layers.get('0')!), name: 'A', handle: 'F7621', off: !cmp });
  mk.block('Leg', [line(0, 0, cmp ? 2 : 1, 0)]);
  mk.block('chair', [insert('Leg', 0, 0)]);
  for (const k of ['LEG', 'CHAIR']) {
    doc.blocks.set(k, mk.doc.blocks.get(k)!);
    doc.blockRecords.set(k, mk.doc.blockRecords.get(k)!);
    for (const e of mk.doc.blocks.get(k)!.entities) doc.entityIndex.set(e.handle, e);
  }
  const list: Entity[] = [insert('chair', 20, 20), lw(cmp ? [...SQ.slice(2), ...SQ.slice(0, 2)] : SQ, true), line(0, 0, cmp ? 7 : 6, 0, 'A')];
  if (cmp) list.push({ ...line(0, 0, 1, 1), type: 'XLINE', base: { x: 3, y: 4, z: 0 }, direction: { x: 1, y: 0, z: 0 } } as Entity);
  const s = new EditSession(doc, () => {});
  for (const e of list) {
    e.handle = s.newHandle();
    e.owner = doc.blocks.get(MODEL_SPACE)!.recordHandle;
  }
  s.commit({ label: 'ADD762', ops: list.map((entity) => ({ kind: 'add' as const, block: MODEL_SPACE, entity })) });
}

function setup(): { h: RealApp; dst: DocState } {
  const h = makeApp((doc) => fill(doc, true));
  registerCompareCommands(h.app);
  const doc = createNewDocument('metric');
  fill(doc, false);
  const dst = new DocState(2, doc, 'u762.dwg', 0, 0);
  dst.session = new EditSession(doc, () => {});
  bindCommitHooks(h.app, dst);
  h.app.docs.push(dst);
  h.app.activate(dst);
  return { h, dst };
}

const names = (doc: CadDocument): string[] => doc.blocks.get(MODEL_SPACE)!.entities.map((e) => (e.type === 'INSERT' ? e.block : e.type));
const legX = (doc: CadDocument, k: string): number => {
  const e = doc.blocks.get(tableKey(k))!.entities[0]!;
  return e.type === 'LINE' ? e.end.x : NaN;
};
const count = (): (number | undefined)[] => {
  const r = activeCompare()!.result!;
  return [r.onlyCurrent.length, r.onlyCompare.length, r.common, r.hidden];
};

async function importAll(h: RealApp): Promise<void> {
  const run = h.app.run('COMPAREIMPORT');
  for (const t of ['ALL', '']) {
    await vi.waitFor(() => expect(h.cmd.prompt).toMatch(/^비교된 도면에서 가져올 객체 선택/));
    h.app.submitInput(t);
    await settle();
  }
  await run;
  await settle();
}

describe('762차: 도면 비교와 가져오기', () => {
  it('끈 도면층은 빼고 알리고, 시작점만 다른 폴리선은 차이가 아니며, 다른 블록은 앞머리를 붙여 들인다', async () => {
    const { h, dst } = setup();
    await h.app.run('-COMPARE', 't.dwg');
    await settle();
    expect(count()).toEqual([1, 2, 1, 2]);
    expect(h.out().join('\n')).toContain('현재 도면에서 끄거나 동결한 도면층의 객체 2개는 비교하지 않았습니다.');
    expect(h.out().join('\n')).not.toContain('모형 공간만 비교합니다.');

    const sizes = () => [dst.doc.blocks.size, dst.doc.blockRecords.size, dst.doc.layers.size, dst.doc.entityIndex.size];
    const before = sizes();
    await importAll(h);
    expect(h.out().join('\n')).toContain('2개를 가져왔습니다.');
    expect(h.out().join('\n')).toContain('이 도면의 같은 이름과 내용이 다른 블록 2개는 이름 앞에 _$0$_ 꼴의 글을 붙여 가져왔습니다.');
    expect(names(dst.doc)).toEqual(['chair', 'LWPOLYLINE', 'LINE', '_$0$_chair', 'XLINE']);
    expect([legX(dst.doc, 'Leg'), legX(dst.doc, '_$0$_Leg')]).toEqual([1, 2]);

    dst.session.undo();
    expect(names(dst.doc)).toEqual(['chair', 'LWPOLYLINE', 'LINE']);
    expect(sizes()).toEqual(before);
    dst.session.redo();
    expect(names(dst.doc)).toEqual(['chair', 'LWPOLYLINE', 'LINE', '_$0$_chair', 'XLINE']);
    closeCompare();
    await h.app.run('-COMPARE', 't.dwg');
    await settle();
    expect(count()).toEqual([1, 0, 3, 2]);
  });

  it('배치에 놓인 객체가 있으면 비교하지 않았다고 알린다(763차)', async () => {
    const { h, dst } = setup();
    const key = tableKey(dst.doc.layouts.find((l) => tableKey(l.blockName) !== MODEL_SPACE)!.blockName);
    dst.doc.blocks.get(key)!.entities.push(line(0, 0, 1, 1), line(0, 0, 2, 2));
    await h.app.run('-COMPARE', 't.dwg');
    await settle();
    expect(h.out().join('\n')).toContain('모형 공간만 비교합니다. 배치에 있는 객체 2개는 비교하지 않았습니다.');
  });
});
