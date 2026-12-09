// @vitest-environment jsdom
/**
 * 611차: 주석 치수 스타일로 치수를 그릴 때(진짜 DIMLINEAR) 확정 고리(`app/annoscale-core.ts` `annotateTransaction` →
 * `makeAnnotative(…, { creating: true })` → `edit/annoscale/edit.ts` `regenerateDimension`)가 명령이 만든 화살촉 블록·정의점 도면층 작업과
 * 같은 이름의 작업을 같은 편집에 또 만드는지 — ROADMAP 「다음 후보(610차 …)」.
 * - 셈: 확정된 편집(마지막 확정 고리 after가 받은 것)의 같은 열쇠 작업 수(blockRecord·blockDef `_DOT`·layer `DEFPOINTS`).
 *   작업이 둘이어도 결과가 같으면 틀림이 아니다 — 결과로 판정한다.
 * - 결과: 블록 기록·블록 정의 핸들 짝 · 핸들 색인에 있지만 어느 블록에도 없는 객체(떠도는 핸들 — 도면 속성 「객체 수」가 세는 것) ·
 *   되돌리기 뒤 남는 표 항목·핸들 · 다시 실행 · DXF·DWG 저장 → 다시 읽기의 객체 수·없는 이름.
 * - 견줌: 주석 아닌 같은 스타일(고리가 손대지 않음) · 화살촉 블록이 이미 있는 도면(둘째 치수).
 * - 세는 길: 609차 시험 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), registerDimCommands·registerAnnoScaleCommands로 등록하고
 *   명령행 제출(host.submit)로 점을 친다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, DimensionEntity, Layer } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { registerDimCommands } from '../../src/app/dimcmds';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { installAnnoHooks, setCannoscale } from '../../src/app/annoscale-core';
import { MATCH_SETTINGS, registerEditCommands, setMatchSettings } from '../../src/app/editcmds';
import { addHook } from '../../src/app/hooks';
import { annoState, regenerateDimension, withAnnotativeFlag } from '../../src/edit/annoscale';
import { createLinearDimension } from '../../src/edit/dim/create';
import type { EditOp, Transaction } from '../../src/edit/session';
import { writeDxf } from '../../src/io/dxf/writer';
import { writeDwg } from '../../src/io/dwg/writer/index';
import { readCadFile } from '../../src/io/index';
import { makeHarness } from '../cmds2/harness';
import { runWith } from '../drawmod/ctx';
import { envOf } from '../annoscale/helpers';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

const DP = 'DEFPOINTS';
const DOT = '_DOT';

/** 핸들 색인에 있지만 어느 블록(모형·배치 공간·블록 정의)에도 없는 객체 핸들 */
function stray(doc: CadDocument): string[] {
  const inBlocks = new Set<string>();
  for (const b of doc.blocks.values()) for (const e of b.entities) inBlocks.add(e.handle);
  return [...doc.entityIndex.keys()].filter((h) => !inBlocks.has(h)).sort();
}

/** 어느 블록에든 든 객체 수 */
function placed(doc: CadDocument): number {
  let n = 0;
  for (const b of doc.blocks.values()) n += b.entities.length;
  return n;
}

/** 도면층 표에 없는 도면층·블록 표에 없는 블록을 가리키는 이름(키) */
function missing(doc: CadDocument): string[] {
  const out = new Set<string>();
  for (const b of doc.blocks.values())
    for (const e of b.entities) {
      if (!doc.layers.has(tableKey(e.layer))) out.add(`layer:${tableKey(e.layer)}`);
      const name = e.type === 'INSERT' || e.type === 'DIMENSION' ? e.block : '';
      if (name && !doc.blocks.has(tableKey(name))) out.add(`block:${tableKey(name)}`);
    }
  return [...out].sort();
}

/** 블록 기록과 블록 정의의 핸들 짝(이름 열쇠 하나) */
function pair(doc: CadDocument, key: string): boolean {
  const def = doc.blocks.get(key);
  const rec = doc.blockRecords.get(key);
  return !!def && !!rec && rec.handle === def.recordHandle && def.entities.every((e) => e.owner === rec.handle);
}

/** 확정된 편집에서 같은 종류·열쇠 작업 수 */
const count = (tx: Transaction, kind: string, key: string): number => tx.ops.filter((o) => o.kind === kind && (o as { key?: string }).key === key).length;

/** 진짜 App — 축척 리스트 있는 새 도면(정의점 도면층 없음)에 화살촉 `_DOT` 치수 스타일(annotative면 주석)을 지금 스타일로 */
function setup(annotative: boolean): { h: RealApp; txs: Transaction[] } {
  const h = makeApp((doc) => {
    Object.assign(doc, createNewDocument('metric'));
    doc.header.set('$CLAYER', '0');
    doc.layers.delete(DP);
    doc.dimStyles.set('DOT611', { name: 'Dot611', handle: 'FFF611', flags: 0, vars: { DIMASZ: 2.5, DIMTXT: 2.5, DIMSCALE: 1, DIMBLK: DOT }, xdata: annotative ? withAnnotativeFlag(undefined, true) : undefined });
    doc.header.set('$DIMSTYLE', 'Dot611');
  });
  registerDimCommands(h.app);
  registerAnnoScaleCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.dynOn = false;
  const txs: Transaction[] = [];
  addHook(h.app.commitHooks, { name: 'count611', after: (_st, tx) => void txs.push(tx) });
  expect(h.doc.blocks.has(DOT)).toBe(false);
  expect(h.doc.layers.has(DP)).toBe(false);
  expect(stray(h.doc)).toEqual([]);
  return { h, txs };
}

/** 진짜 DIMLINEAR — 점 셋(y 자리만 달리) */
async function dimlinear(h: RealApp, y = 0): Promise<void> {
  const host = (h.cmd as unknown as { host: { submit(t: string): void } }).host;
  void h.app.run('DIMLINEAR');
  await settle();
  for (const t of [`0,${y}`, `100,${y}`, `50,${y + 20}`]) {
    host.submit(t);
    await settle();
  }
}

const dims = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'DIMENSION');

/** 저장(DXF·DWG — AC1032) 뒤 다시 읽은 문서 */
function reread(doc: CadDocument, fmt: 'dxf' | 'dwg'): CadDocument {
  const data = fmt === 'dxf' ? writeDxf(doc, { version: 'AC1032' }).data : writeDwg(doc, { version: 'AC1032' }).data;
  return readCadFile(data, `x.${fmt}`);
}

describe('611차: 주석 치수 스타일로 그린 치수의 확정 고리가 만든 화살촉 블록·정의점 도면층 작업', () => {
  it('셈 — 확정된 편집의 `_DOT` 블록 작업 수(주석 스타일): 기록·정의 하나씩(명령이 만든 것)', async () => {
    const { h, txs } = setup(true);
    await dimlinear(h);
    expect(dims(h)).toHaveLength(1);
    expect(annoState(h.doc, dims(h)[0]!)?.scales.length).toBe(1);
    const tx = txs.at(-1)!;
    expect({ rec: count(tx, 'blockRecord', DOT), def: count(tx, 'blockDef', DOT) }).toEqual({ rec: 1, def: 1 });
  });

  it('가드(B) — Defpoints 도면층 작업은 세션이 같은 열쇠를 덮어 결과가 같음: 도면층 하나·치수 명령 꼴·저장 뒤 그대로·되돌리면 없음', async () => {
    const form = (l: Layer | undefined) => l && { name: l.name, aci: l.color.aci, linetype: tableKey(l.linetype), lineweight: l.lineweight, plot: l.plot };
    const DIM_FORM = { name: 'Defpoints', aci: 7, linetype: 'CONTINUOUS', lineweight: -3, plot: false };
    const { h, txs } = setup(true);
    await dimlinear(h);
    expect(count(txs.at(-1)!, 'layer', DP)).toBeGreaterThan(0);
    expect(form(h.doc.layers.get(DP))).toEqual(DIM_FORM);
    for (const fmt of ['dxf', 'dwg'] as const) expect(form(reread(h.doc, fmt).layers.get(DP))).toEqual(DIM_FORM);
    h.st.session.undo();
    expect(h.doc.layers.has(DP)).toBe(false);
  });

  it('같은 꼴의 다른 자리 — MATCHPROP(주석 치수 → 보통 치수 둘, 원본 스타일 화살촉 블록이 도면에 없음): 짝 맞고 떠도는 핸들 0·없는 이름 0', async () => {
    const h = makeHarness((doc) => void Object.assign(doc, createNewDocument('metric')));
    installAnnoHooks(h.app);
    registerEditCommands(h.app);
    setMatchSettings(new Set(MATCH_SETTINGS.map((m) => m.key)));
    setCannoscale(h.app, h.st, '1:20', 1);
    const std = h.doc.dimStyles.get('STANDARD') ?? [...h.doc.dimStyles.values()][0]!;
    h.doc.dimStyles.set('ANNO611', { ...std, name: 'Anno611', handle: 'FFF612', vars: { ...std.vars, DIMTXT: 2.5 }, xdata: withAnnotativeFlag(undefined, true) });
    const mk = (y: number, style: string): DimensionEntity => {
      const d0 = createLinearDimension(h.doc, { x: 0, y, z: 0 }, { x: 100, y, z: 0 }, { x: 50, y: y + 10, z: 0 }, { style });
      const ops: EditOp[] = [];
      const d = regenerateDimension(envOf(h.doc, h.st.session), d0, null, ops);
      d.handle = h.st.session.newHandle();
      d.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
      h.st.session.commit({ label: 'DIM', ops: [...ops, { kind: 'add', block: MODEL_SPACE, entity: d }] });
      return h.doc.entityIndex.get(d.handle) as DimensionEntity;
    };
    const a = mk(0, 'Anno611');
    const p = mk(100, 'Standard');
    const q = mk(200, 'Standard');
    // 원본 스타일의 화살촉을 도면에 없는 기본 화살촉으로(원본 그림은 옛 그림 — 610차 차림 꼴)
    h.doc.dimStyles.get('ANNO611')!.vars.DIMBLK = DOT;
    expect(h.doc.blocks.has(DOT)).toBe(false);
    expect(stray(h.doc)).toEqual([]);
    await runWith(h, 'MATCHPROP', [{ pick: a.handle, at: [0, 0] }, { sel: [p.handle, q.handle] }, '']);
    for (const x of [p.handle, q.handle]) {
      const d = h.doc.entityIndex.get(x) as DimensionEntity;
      expect([d.dimStyle, annoState(h.doc, d)?.scales]).toEqual(['Anno611', ['1:20']]);
    }
    expect(pair(h.doc, DOT)).toBe(true);
    expect(stray(h.doc)).toEqual([]);
    expect(missing(h.doc)).toEqual([]);
  });

  it('결과 — 주석 스타일: 블록 기록·정의 짝이 맞고 핸들 색인에 블록에 없는 객체(떠도는 핸들) 0', async () => {
    const { h } = setup(true);
    await dimlinear(h);
    expect(pair(h.doc, DOT)).toBe(true);
    expect(stray(h.doc)).toEqual([]);
    expect(h.doc.entityIndex.size).toBe(placed(h.doc));
    expect(missing(h.doc)).toEqual([]);
  });

  it('되돌리기 한 번: 화살촉 블록·기록·Defpoints·떠도는 핸들 모두 없음 · 다시 실행: 짝 맞고 떠도는 핸들 0', async () => {
    const { h } = setup(true);
    const size0 = h.doc.entityIndex.size;
    await dimlinear(h);
    h.st.session.undo();
    expect(dims(h)).toHaveLength(0);
    expect(h.doc.blocks.has(DOT)).toBe(false);
    expect(h.doc.blockRecords.has(DOT)).toBe(false);
    expect(h.doc.layers.has(DP)).toBe(false);
    expect(stray(h.doc)).toEqual([]);
    expect(h.doc.entityIndex.size).toBe(size0);
    h.st.session.redo();
    expect(dims(h)).toHaveLength(1);
    expect(pair(h.doc, DOT)).toBe(true);
    expect(stray(h.doc)).toEqual([]);
  });

  for (const fmt of ['dxf', 'dwg'] as const)
    it(`${fmt.toUpperCase()} 저장 → 다시 읽기: 객체 수가 저장 전과 같고 화살촉 블록 하나·없는 이름 0`, async () => {
      const { h } = setup(true);
      await dimlinear(h);
      const back = reread(h.doc, fmt);
      expect(back.entityIndex.size).toBe(h.doc.entityIndex.size);
      expect(pair(back, DOT)).toBe(true);
      expect(back.blocks.get(DOT)!.entities.length).toBe(h.doc.blocks.get(DOT)!.entities.length);
      expect(missing(back)).toEqual([]);
    });

  it('대조 — 주석 아닌 같은 스타일: 작업 하나씩·짝 맞음·떠도는 핸들 0', async () => {
    const { h, txs } = setup(false);
    await dimlinear(h);
    expect(annoState(h.doc, dims(h)[0]!)).toBeFalsy();
    const tx = txs.at(-1)!;
    expect({ rec: count(tx, 'blockRecord', DOT), def: count(tx, 'blockDef', DOT), layer: count(tx, 'layer', DP) }).toEqual({ rec: 1, def: 1, layer: 1 });
    expect(pair(h.doc, DOT)).toBe(true);
    expect(stray(h.doc)).toEqual([]);
  });

  it('대조 — 화살촉 블록이 이미 있는 도면(주석 스타일 둘째 치수): 둘째 편집에 `_DOT`·Defpoints 작업 0·떠도는 핸들 그대로', async () => {
    const { h, txs } = setup(true);
    await dimlinear(h);
    const s0 = stray(h.doc);
    await dimlinear(h, 50);
    expect(dims(h)).toHaveLength(2);
    const tx = txs.at(-1)!;
    expect({ rec: count(tx, 'blockRecord', DOT), def: count(tx, 'blockDef', DOT), layer: count(tx, 'layer', DP) }).toEqual({ rec: 0, def: 0, layer: 0 });
    expect(stray(h.doc)).toEqual(s0);
  });
});
