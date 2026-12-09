// @vitest-environment jsdom
/**
 * 609차: 분해(EXPLODE) 결과가 도면층 표에 없는 이름을 가리키는 자리 — ROADMAP 「다음 후보(608차 …)」 ①.
 * - 608차부터 블록 없는 치수(다른 프로그램이 만든 DXF 등)는 그리기와 같은 생성기(`generateDimensionGeometry`)로 지어 분해한다.
 *   생성기의 정의점 POINT는 정의점 도면층(`Defpoints` — 도면에 있으면 그 이름)에 놓이고, 생성 결과의 `defpointsLayer`는
 *   「도면에 없으면 만들어야 한다」는 이름이다(edit/dim/generate.ts). 치수 명령(app/dimcmds.ts `dimensionBlockOps`)은 그 도면층을 만든다.
 * - 견줌: 같은 도면에서 치수 명령(DIMLINEAR)이 만드는 도면층 꼴 · 블록 있는 치수 분해(정의점이 이미 블록 안 — 분해가 새 이름을 만들지 않음) ·
 *   Defpoints가 이미 있는 도면 · 저장(DXF·DWG) 뒤 다시 읽은 도면 · 되돌리기.
 * - 세는 길: 608차 시험 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), registerModifyCommands로 EXPLODE를 등록하고 그 객체를
 *   미리 고른 뒤(PICKFIRST) 분해한다. 치수 명령은 registerDimCommands로 등록하고 명령행 제출(host.submit)로 점을 친다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, DimensionEntity, Entity, Layer, Vec3 } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { registerDimCommands } from '../../src/app/dimcmds';
import { createLinearDimension, generateDimensionGeometry } from '../../src/edit/dim';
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

const V = (x: number, y: number): Vec3 => ({ x, y, z: 0 });
const DP = 'DEFPOINTS';

function put(doc: CadDocument, e: Entity): void {
  doc.blocks.get(MODEL_SPACE)!.entities.push(e);
  doc.entityIndex.set(e.handle, e);
}

/** 진짜 App — 정의점 도면층을 뺀 도면(다른 프로그램이 만든 DXF 꼴)에 make가 지은 객체 하나 */
function setup(make?: (doc: CadDocument) => Entity, keepDefpoints = false): RealApp {
  const h = makeApp((doc) => {
    if (!keepDefpoints) doc.layers.delete(DP);
    if (make) put(doc, make(doc));
  });
  registerModifyCommands(h.app);
  registerDimCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.dynOn = false;
  return h;
}

const ms = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities;

/** 그 객체만 고르고 EXPLODE — 분해됐는지 보고 모형 공간에 새로 생긴 객체(명령마다 고름을 먼저 비움) */
async function explode(h: RealApp, handle: string): Promise<Entity[]> {
  const before = new Set(ms(h).map((e) => e.handle));
  const n = h.out().length;
  h.st.selection.clear();
  h.st.selection.add(handle);
  await h.app.run('EXPLODE');
  expect(h.out().slice(n).join('\n')).toMatch(/1개를 분해해 객체 [1-9]\d*개를 만들었습니다/);
  expect(h.doc.entityIndex.has(handle)).toBe(false);
  return ms(h).filter((e) => !before.has(e.handle));
}

/** 문서의 모든 블록(모형·배치 공간·블록 정의)에서 도면층 표에 없는 도면층 이름(키) */
function missing(doc: CadDocument): string[] {
  const out = new Set<string>();
  for (const b of doc.blocks.values()) for (const e of b.entities) if (!doc.layers.has(tableKey(e.layer))) out.add(tableKey(e.layer));
  return [...out].sort();
}

/** 도면층의 견줄 칸(이름·색·선 종류·선 굵기·플롯) */
const form = (l: Layer | undefined) => l && { name: l.name, aci: l.color.aci, linetype: tableKey(l.linetype), lineweight: l.lineweight, plot: l.plot };
/** 치수 명령이 만드는 정의점 도면층 꼴(app/dimcmds.ts — 색 7·Continuous·기본 굵기·플롯 안 함) */
const DIM_FORM = { name: 'Defpoints', aci: 7, linetype: 'CONTINUOUS', lineweight: -3, plot: false };

/** 블록 없는 선형 치수 하나(D1)를 분해 — 새 객체 */
async function explodeBlockless(): Promise<{ h: RealApp; made: Entity[] }> {
  const h = setup((doc) => ({ ...createLinearDimension(doc, V(0, 0), V(100, 0), V(50, 20)), handle: 'D1' }));
  expect(h.doc.layers.has(DP)).toBe(false);
  expect((h.doc.entityIndex.get('D1') as DimensionEntity).block ?? '').toBe('');
  expect(missing(h.doc)).toEqual([]);
  const made = await explode(h, 'D1');
  expect(made.filter((e) => e.type === 'POINT').length).toBeGreaterThan(0);
  return { h, made };
}

/** 저장(DXF·DWG — AC1032) 뒤 다시 읽은 문서 */
function reread(doc: CadDocument, fmt: 'dxf' | 'dwg'): CadDocument {
  const data = fmt === 'dxf' ? writeDxf(doc, { version: 'AC1032' }).data : writeDwg(doc, { version: 'AC1032' }).data;
  return readCadFile(data, `x.${fmt}`);
}

describe('609차: 분해한 치수의 정의점 도면층(Defpoints)', () => {
  it('Defpoints 없는 도면 — 블록 없는 선형 치수 분해: 도면층 표에 Defpoints가 치수 명령과 같은 꼴로 생기고 없는 도면층을 가리키는 객체 0', async () => {
    const { h, made } = await explodeBlockless();
    for (const p of made.filter((e) => e.type === 'POINT')) expect(tableKey(p.layer)).toBe(DP);
    expect(missing(h.doc)).toEqual([]);
    expect(form(h.doc.layers.get(DP))).toEqual(DIM_FORM);
  });

  for (const fmt of ['dxf', 'dwg'] as const)
    it(`${fmt.toUpperCase()} 저장 → 다시 읽기: 정의점 POINT가 Defpoints(플롯 안 함)에 그대로·없는 도면층 0`, async () => {
      const { h, made } = await explodeBlockless();
      const pts = made.filter((e) => e.type === 'POINT').map((e) => e.handle);
      const back = reread(h.doc, fmt);
      expect(missing(back)).toEqual([]);
      expect(pts.map((x) => tableKey(back.entityIndex.get(x)?.layer ?? '(없음)'))).toEqual(pts.map(() => DP));
      expect(form(back.layers.get(DP))).toEqual(DIM_FORM);
    });

  it('되돌리기: 분해를 되돌리면 치수가 돌아오고 분해가 만든 도면층도 없음', async () => {
    const { h } = await explodeBlockless();
    h.st.session.undo();
    expect(h.doc.entityIndex.has('D1')).toBe(true);
    expect(h.doc.layers.has(DP)).toBe(false);
    expect(missing(h.doc)).toEqual([]);
  });

  it('대조 — Defpoints가 이미 있는 도면(이름 「DEFPOINTS」): 도면층 표 그대로·정의점 POINT는 그 이름', async () => {
    const h = setup((doc) => {
      doc.layers.set(DP, { name: 'DEFPOINTS', handle: 'FFF609', flags: 0, color: { aci: 3 }, off: false, frozen: false, locked: false, linetype: 'Continuous', lineweight: -3, plot: false, transparency: 255 } as Layer);
      return { ...createLinearDimension(doc, V(0, 0), V(100, 0), V(50, 20)), handle: 'D2' };
    }, true);
    const before = [...h.doc.layers.keys()].sort();
    const made = await explode(h, 'D2');
    const pts = made.filter((e) => e.type === 'POINT');
    expect(pts.length).toBeGreaterThan(0);
    for (const p of pts) expect(p.layer).toBe('DEFPOINTS');
    expect([...h.doc.layers.keys()].sort()).toEqual(before);
    expect(h.doc.layers.get(DP)!.color.aci).toBe(3);
    expect(missing(h.doc)).toEqual([]);
  });

  it('대조 — 블록 있는 선형 치수(정의점이 블록 안): 분해가 도면층 표에 없는 이름을 새로 만들지 않음', async () => {
    const h = setup((doc) => {
      const a = createLinearDimension(doc, V(0, 0), V(100, 0), V(50, 20));
      const g = generateDimensionGeometry(doc, a);
      doc.blocks.set('*D9', { name: '*D9', handle: '', recordHandle: '', basePoint: V(0, 0), flags: 1, entities: g.entities });
      return { ...a, handle: 'D3', block: '*D9', textMid: g.textMid } as DimensionEntity;
    });
    const before = missing(h.doc);
    const made = await explode(h, 'D3');
    expect(made.filter((e) => e.type === 'POINT').length).toBeGreaterThan(0);
    expect(missing(h.doc)).toEqual(before);
  });

  it('대조 — 치수 명령(DIMLINEAR) 길: Defpoints 없는 도면에 치수를 그리면 같은 꼴의 도면층이 생기고 없는 도면층 0', async () => {
    const h = setup();
    expect(h.doc.layers.has(DP)).toBe(false);
    const host = (h.cmd as unknown as { host: { submit(t: string): void } }).host;
    void h.app.run('DIMLINEAR');
    await settle();
    for (const t of ['0,0', '100,0', '50,20']) {
      host.submit(t);
      await settle();
    }
    expect(ms(h).filter((e) => e.type === 'DIMENSION').length).toBe(1);
    expect(form(h.doc.layers.get(DP))).toEqual(DIM_FORM);
    expect(missing(h.doc)).toEqual([]);
  });
});
