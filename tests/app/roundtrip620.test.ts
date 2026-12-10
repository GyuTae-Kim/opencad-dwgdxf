// @vitest-environment jsdom
/**
 * 620차: 이 앱의 진짜 명령으로 만든 객체를 이 앱의 DXF·DWG 쓰기로 저장하고 이 앱의 읽기로 다시 읽는 왕복에서 값이 빠지는 자리 —
 * GROUP 구성원 객체의 반응자. AutoCAD는 그룹(GROUP)을 구성원 객체의 영구 반응자로 둔다(DXF 102 {ACAD_REACTORS 330 <그룹>}).
 * 이 앱 DXF 쓰기(`io/dxf/wcontext.ts` 그룹 반응자 · `wentities.ts` 공통 칸)는 그렇게 쓰는데(157~159차 실물 짝), DWG 쓰기는 객체 자체의
 * 반응자만 써서 이 앱에서 만든 그룹을 DWG로 저장하면 구성원 객체의 그룹 반응자가 빠졌다(DXF·DWG 견줌 시험 `tests/dwg/writer-compare.ts`는
 * 반응자 칸을 건너뛴다).
 * - 셈(꼴마다 따로, 진짜 명령 GROUP — 미리 고른 객체로 이름 없는 그룹): DWG(AC1032·AC1015) 저장 → 다시 읽기 · 한 객체가 그룹 둘 ·
 *   DWG → 다시 읽기 → DWG(두 번째 저장).
 * - 견줌(고치기 전에도 같을 것): DXF 저장 → 다시 읽기 · DXF에서 다시 읽은 도면(반응자가 이미 있음)을 DWG로 — 반응자 하나(겹침 없음) ·
 *   그룹 없는 객체 — 반응자 없음.
 * - 세는 길: 609차 defpoints609 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), 명령행 제출(host.submit).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { registerDrawCommands } from '../../src/app/draw';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { writeDxf } from '../../src/io/dxf/writer';
import { writeDwg } from '../../src/io/dwg/writer/index';
import { readCadFile } from '../../src/io/index';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

function setup(): RealApp {
  const h = makeApp();
  registerDrawCommands(h.app);
  registerUtil2SelectCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.dynOn = false;
  return h;
}

/** 명령을 띄우고 글을 차례로 친다(빈 글 = Enter) */
async function command(h: RealApp, name: string, inputs: readonly string[]): Promise<void> {
  const host = (h.cmd as unknown as { host: { submit(t: string): void } }).host;
  void h.app.run(name);
  await settle();
  for (const t of inputs) {
    host.submit(t);
    await settle();
  }
}

/** 진짜 LINE 셋(모형 차례) */
async function lines(h: RealApp): Promise<string[]> {
  for (const y of [0, 10, 20]) await command(h, 'LINE', [`0,${y}`, `100,${y + 5}`, '']);
  const hs = h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'LINE').map((e) => e.handle);
  expect(hs.length).toBe(3);
  return hs;
}

const groupsOf = (doc: CadDocument): string[] => [...doc.objects.values()].filter((o) => o.type === 'GROUP').map((o) => o.handle.toUpperCase());

/** 고른 객체로 진짜 GROUP(미리 고름 — 이름 없는 그룹) — 새 그룹 핸들 */
async function group(h: RealApp, hs: readonly string[]): Promise<string> {
  const before = new Set(groupsOf(h.doc));
  h.st.selection.clear();
  for (const x of hs) h.st.selection.add(x);
  await command(h, 'GROUP', []);
  const made = groupsOf(h.doc).filter((g) => !before.has(g));
  expect(made.length).toBe(1);
  return made[0]!;
}

/** 저장 뒤 다시 읽은 문서 */
function reread(doc: CadDocument, fmt: 'dxf' | 'dwg', version = 'AC1032'): CadDocument {
  const data = fmt === 'dxf' ? writeDxf(doc, { version: version as 'AC1032' }).data : writeDwg(doc, { version: version as 'AC1032' }).data;
  return readCadFile(data, `x.${fmt}`);
}

/** 객체의 반응자(대문자, 차례대로) */
const reactorsOf = (doc: CadDocument, handle: string): string[] => (doc.entityIndex.get(handle)?.reactors ?? []).map((r) => r.toUpperCase());

/** 다시 읽은 도면의 그룹 구성원(대문자) */
const membersOf = (doc: CadDocument, g: string): string[] => {
  const o = [...doc.objects.values()].find((x) => x.handle.toUpperCase() === g) as { entities?: string[] } | undefined;
  return (o?.entities ?? []).map((x) => x.toUpperCase());
};

describe('620차: GROUP 구성원 반응자 — 저장 → 다시 읽기 왕복', () => {
  for (const version of ['AC1032', 'AC1015'])
    it(`이름 없는 그룹 — DWG(${version}) 저장 → 다시 읽기: 구성원 객체마다 반응자 = [그 그룹](DXF 쓰기와 같음)`, async () => {
      const h = setup();
      const [a, b] = await lines(h);
      const g = await group(h, [a!, b!]);
      const back = reread(h.doc, 'dwg', version);
      expect(membersOf(back, g)).toEqual([a!, b!].map((x) => x.toUpperCase()));
      expect([reactorsOf(back, a!), reactorsOf(back, b!)]).toEqual([[g], [g]]);
    });

  it('한 객체가 그룹 둘 — DWG 저장 → 다시 읽기: 반응자 = [첫 그룹, 둘째 그룹](DXF 다시 읽기와 같은 차례)', async () => {
    const h = setup();
    const [a, b] = await lines(h);
    const g1 = await group(h, [a!, b!]);
    const g2 = await group(h, [b!]);
    const dxf = reread(h.doc, 'dxf');
    const dwg = reread(h.doc, 'dwg');
    expect(reactorsOf(dxf, b!)).toEqual([g1, g2]);
    expect(reactorsOf(dwg, b!)).toEqual([g1, g2]);
    expect(reactorsOf(dwg, a!)).toEqual([g1]);
  });

  it('DWG → 다시 읽기 → DWG(두 번째 저장): 구성원 반응자가 하나 그대로', async () => {
    const h = setup();
    const [a, b] = await lines(h);
    const g = await group(h, [a!, b!]);
    const back = reread(reread(h.doc, 'dwg'), 'dwg');
    expect([reactorsOf(back, a!), reactorsOf(back, b!)]).toEqual([[g], [g]]);
  });

  it('견줌 — DXF 저장 → 다시 읽기: 구성원 반응자 = [그 그룹](고치기 전에도 같음)', async () => {
    const h = setup();
    const [a, b] = await lines(h);
    const g = await group(h, [a!, b!]);
    const back = reread(h.doc, 'dxf');
    expect([reactorsOf(back, a!), reactorsOf(back, b!)]).toEqual([[g], [g]]);
  });

  it('견줌 — DXF에서 다시 읽은 도면(반응자가 이미 있음)을 DWG로: 반응자 하나(겹침 없음)', async () => {
    const h = setup();
    const [a, b] = await lines(h);
    const g = await group(h, [a!, b!]);
    const mid = reread(h.doc, 'dxf');
    expect(reactorsOf(mid, a!)).toEqual([g]);
    const back = reread(mid, 'dwg');
    expect([reactorsOf(back, a!), reactorsOf(back, b!)]).toEqual([[g], [g]]);
  });

  it('견줌 — 그룹 없는 객체: DXF·DWG 다시 읽기 모두 반응자 없음', async () => {
    const h = setup();
    const [a, b, c] = await lines(h);
    await group(h, [a!, b!]);
    for (const fmt of ['dxf', 'dwg'] as const) expect(reactorsOf(reread(h.doc, fmt), c!), fmt).toEqual([]);
  });
});
