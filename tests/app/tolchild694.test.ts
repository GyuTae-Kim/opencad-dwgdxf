// @vitest-environment jsdom
/**
 * 694차 ⓪(693차 다음 후보 ⓐ): 공차(TOLERANCE)가 지시선 하위 치수 스타일(이름$7)을 보지 않았다. ObjectARX 「Dimension Style Families」 —
 * $7 = 「Leader child … (used for tolerance entities (AcDbFcf) also)」, 「The parent dimStyle is used unless a child exists」.
 * 공차가 치수 변수를 푸는 자리 셋(그리기 `render/build.ts` TOLERANCE · 분해 `edit/geom/explode.ts` `explodeTolerance` · 대칭의 읽을 수 있게
 * 두기 `edit/geom/xtext.ts` `xformTolerance`)이 모두 하위 스타일 없이 부모 값을 썼다(585차 주석 「공차는 하위 스타일 없음」).
 * 셈: 진짜 App(tolstyle585 틀 — 가짜 보기·명령행·엔진·글꼴, jsdom)에서 공차의 그린 글 높이(`buildSpace` — `TextEngine.layoutMText` 높이를
 * 그리는 객체마다 받음)·분해한 MTEXT 높이·대칭한 새 공차 자리 ↔ 하위 스타일 값(글 높이 3)을 가진 같은 자리 공차(Child694).
 * 대조: 선형 하위($0)·각도 하위($2)만 있는 스타일(공차는 보지 않음 — 585차 가드와 같음)·Standard.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, MTextEntity, ToleranceEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { createNewDocument } from '../../src/core/newdoc';
import { writeDwg } from '../../src/io/dwg';
import { writeDxf } from '../../src/io/dxf/writer';
import { readCadFile } from '../../src/io/index';
import { SceneBuilder, buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

/** 치수 스타일 — 축척 1에 주어진 값을 덮음 */
function addStyle(doc: CadDocument, name: string, vars: Record<string, number>, n: number): void {
  doc.dimStyles.set(tableKey(name), { name, handle: `D94${n}`, flags: 0, vars: { DIMTXT: 2.5, DIMSCALE: 1, DIMGAP: 0.625, ...vars } });
}

function put(doc: CadDocument, e: Entity): void {
  doc.blocks.get(MODEL_SPACE)!.entities.push(e);
  doc.entityIndex.set(e.handle, e);
}

/** 모형 공간의 공차 — 삽입점 (20,5), 오른쪽 방향, 기호 칸 하나와 값 칸 하나 */
function tol(handle: string, dimStyle: string): ToleranceEntity {
  return {
    ...entityDefaults(),
    type: 'TOLERANCE',
    handle,
    dimStyle,
    insert: { x: 20, y: 5, z: 0 },
    text: '{\\Fgdt;j}%%v0.1',
    direction: { x: 1, y: 0, z: 0 },
  } as ToleranceEntity;
}

/**
 * 진짜 App — 치수 스타일: STANDARD(글 높이 2)·Parent694(1)와 그 지시선 하위 Parent694$7(3)·하위 값과 같은 Child694(3)·
 * 선형·각도 하위만 있는 Other694(1.5 — Other694$0 4 · Other694$2 5)·그 부모 값과 같은 Plain694(1.5)
 */
function setup(fill: (doc: CadDocument) => void): RealApp {
  const h = makeApp((doc) => {
    addStyle(doc, 'STANDARD', { DIMTXT: 2 }, 1);
    addStyle(doc, 'Parent694', { DIMTXT: 1 }, 2);
    addStyle(doc, 'Parent694$7', { DIMTXT: 3 }, 3);
    addStyle(doc, 'Child694', { DIMTXT: 3 }, 4);
    addStyle(doc, 'Other694', { DIMTXT: 1.5 }, 5);
    addStyle(doc, 'Other694$0', { DIMTXT: 4 }, 6);
    addStyle(doc, 'Other694$2', { DIMTXT: 5 }, 7);
    addStyle(doc, 'Plain694', { DIMTXT: 1.5 }, 8);
    fill(doc);
  });
  registerModifyCommands(h.app);
  return h;
}

const ms = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities;

/** 공차만 미리 고르고 EXPLODE — 모형 공간에 새로 생긴 객체 */
async function explode(h: RealApp, handle: string): Promise<Entity[]> {
  const before = new Set(ms(h).map((e) => e.handle));
  const n = h.out().length;
  h.st.selection.clear();
  h.st.selection.add(handle);
  await h.app.run('EXPLODE');
  expect(h.out().slice(n).join('\n')).toMatch(/1개를 분해해 객체 [1-9]\d*개를 만들었습니다/);
  return ms(h).filter((e) => !before.has(e.handle));
}

async function answer(h: RealApp, re: RegExp, text: string): Promise<void> {
  await vi.waitFor(
    () => {
      expect(h.app.pendingInput, `${re} 물음`).toBeTruthy();
      expect(h.cmd.prompt, `출력 끝: ${h.out().slice(-4).join(' / ')}`).toMatch(re);
    },
    { timeout: 5_000, interval: 5 },
  );
  h.app.submitInput(text);
}

/** 공차를 미리 고르고 MIRROR — 대칭선 (0,0)~(0,10), 원본 남김 — 새로 생긴 공차 */
async function mirror(h: RealApp, handle: string): Promise<ToleranceEntity> {
  const before = new Set(ms(h).map((e) => e.handle));
  h.st.selection.clear();
  h.st.selection.add(handle);
  const run = h.app.run('MIRROR');
  await answer(h, /^대칭선의 첫 번째 점/, '0,0');
  await answer(h, /^대칭선의 두 번째 점/, '0,10');
  await answer(h, /^원본 객체를 지우시겠습니까/, 'N');
  await run;
  const made = ms(h).filter((e) => !before.has(e.handle));
  expect(made.map((e) => e.type)).toEqual(['TOLERANCE']);
  return made[0] as ToleranceEntity;
}

const r6 = (v: number) => (Math.round(v * 1e6) / 1e6).toString();
const pt = (p: { x: number; y: number; z?: number }) => `${r6(p.x)},${r6(p.y)},${r6(p.z ?? 0)}`;

/** 분해한 MTEXT 하나의 높이 */
function height(es: Entity[]): number {
  const t = es.filter((e): e is MTextEntity => e.type === 'MTEXT');
  expect(t).toHaveLength(1);
  return t[0]!.height;
}

/** 그림이 객체마다 처음 낸 글 높이(그리는 객체 핸들 ← SceneBuilder.entity, 높이 ← TextEngine.layoutMText) */
function drawnHeights(doc: CadDocument): Map<string, number> {
  const out = new Map<string, number>();
  let cur: string | undefined;
  const sb = SceneBuilder.prototype as unknown as { entity: (...a: unknown[]) => void };
  const origEntity = sb.entity;
  const s1 = vi.spyOn(sb, 'entity').mockImplementation(function (this: unknown, ...a: unknown[]) {
    const prev = cur;
    cur = (a[0] as Entity).handle;
    try {
      return origEntity.apply(this, a);
    } finally {
      cur = prev;
    }
  });
  const te = TextEngine.prototype as unknown as { layoutMText: (...a: unknown[]) => unknown };
  const origLayout = te.layoutMText;
  const s2 = vi.spyOn(te, 'layoutMText').mockImplementation(function (this: unknown, ...a: unknown[]) {
    if (cur && !out.has(cur)) out.set(cur, (a[0] as { height: number }).height);
    return origLayout.apply(this, a);
  });
  try {
    buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) });
  } finally {
    s1.mockRestore();
    s2.mockRestore();
  }
  return out;
}

type Row = { handle: string; style: string; want: number; ref?: string };

/** 공차마다 그린 글 높이·분해 MTEXT 높이·대칭 자리를 세어 기대(want·견줄 공차 ref의 대칭 자리)와 견줌 */
async function count(rows: Row[], refs: { handle: string; style: string }[], fill: (doc: CadDocument) => void = () => {}): Promise<{ bad: string[]; seen: string[]; drawn: Map<string, number>; mir: Map<string, string> }> {
  const all = (doc: CadDocument) => {
    for (const r of [...rows, ...refs]) put(doc, tol(r.handle, r.style));
    fill(doc);
  };
  const drawn = drawnHeights(setup(all).doc);
  const he = setup(all);
  const exploded = new Map<string, number>();
  for (const r of rows) exploded.set(r.handle, height(await explode(he, r.handle)));
  const hm = setup(all);
  const mir = new Map<string, string>();
  for (const r of [...rows, ...refs]) mir.set(r.handle, pt((await mirror(hm, r.handle)).insert));
  const bad: string[] = [];
  const seen: string[] = [];
  for (const r of rows) {
    const d = drawn.get(r.handle);
    const x = exploded.get(r.handle)!;
    const m = mir.get(r.handle);
    const mr = r.ref ? mir.get(r.ref) : undefined;
    seen.push(`${r.handle}(${r.style}): 그린 글 높이 ${d} · 분해 MTEXT 높이 ${x} · 대칭 자리 ${m}${r.ref ? ` (견줄 ${r.ref} ${mr})` : ''}`);
    if (d === undefined || Math.abs(d - r.want) > 1e-9) bad.push(`${r.handle}(${r.style}) 그림: 글 높이 ${d} ≠ ${r.want}`);
    if (Math.abs(x - r.want) > 1e-9) bad.push(`${r.handle}(${r.style}) 분해: MTEXT 높이 ${x} ≠ ${r.want}`);
    if (r.ref && m !== mr) bad.push(`${r.handle}(${r.style}) 대칭: 자리 ${m} ≠ ${r.ref} ${mr}`);
  }
  return { bad, seen, drawn, mir };
}

describe('694차 ⓪: 공차는 지시선 하위 치수 스타일($7)이 있으면 그 값 — 그리기·분해·대칭 한 곳', () => {
  it('Parent694(1)의 하위 Parent694$7(3): 그림·분해 3, 대칭 자리 = Child694(3) 공차, 대조 $0·$2만 있는 Other694(1.5)·Standard(2) 그대로', async () => {
    const rows: Row[] = [
      { handle: 'T1', style: 'Parent694', want: 3, ref: 'R3' },
      { handle: 'T2', style: 'Other694', want: 1.5, ref: 'R15' },
      { handle: 'T3', style: 'Standard', want: 2 },
    ];
    const refs = [
      { handle: 'R3', style: 'Child694' },
      { handle: 'R15', style: 'Plain694' },
    ];
    const { bad, seen, drawn, mir } = await count(rows, refs);
    // 시험 전제: 견줄 공차의 그림 글 높이가 그 스타일 값이고, 글 높이가 다르면 대칭 자리도 다름
    expect([drawn.get('R3'), drawn.get('R15')], seen.join('\n')).toEqual([3, 1.5]);
    expect(mir.get('R3'), seen.join('\n')).not.toBe(mir.get('R15'));
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${seen.join('\n')}`).toEqual([]);
  });
});

/**
 * 694차 ⑪(685차 결정 거리 ⑪ = 678차 다음 후보 ⓐ): 공차의 치수 스타일 재지정(ACAD 확장 자료 DSTYLE)이 읽을 때 풀리지 않아 그림·분해·대칭이
 * 스타일 값만 썼다(확장 자료는 남아 저장 왕복은 됨). 근거: AutoCAD DXF 참조 「Dimension Style Overrides」 — "Dimension style overrides can
 * be applied to dimension, leader, and tolerance entities."(꼴은 치수와 같은 1000 DSTYLE · 1002 { · (1070 코드, 값)… · 1002 }).
 * 셈: 앱 쓰기(DXF·DWG AC1015·AC1032)로 재지정 든 공차(C1 DIMTXT 140 → 4 · C2 DIMSCALE 40 → 2 · 대조 C3 재지정 없음)를 쓰고 앱 읽기로
 * 다시 읽어 진짜 App 문서에 둔 뒤 그린 글 높이·분해 MTEXT 높이·대칭 자리 ↔ 재지정 값(글 높이 4)을 스타일로 가진 공차(Big694). 다시 저장한
 * 파일에도 재지정이 남는지(가드).
 */
type Fmt = 'DXF' | 'AC1015' | 'AC1032';

/** ACAD 앱 DSTYLE 재지정 확장 자료 */
function dstyle(pairs: [number, number][]): NonNullable<Entity['xdata']>[number] {
  const items = [{ code: 1000, value: 'DSTYLE' }, { code: 1002, value: '{' }];
  for (const [c, v] of pairs) items.push({ code: 1070, value: c } as never, { code: 1040, value: v } as never);
  items.push({ code: 1002, value: '}' });
  return { app: 'ACAD', items } as never;
}

/** 확장 자료에서 DSTYLE (코드, 값) 짝을 읽음(시험 쪽 셈 — 앱 읽기와 따로) */
function dstylePairs(e: Entity | undefined): string {
  const x = e?.xdata?.find((d) => d.app.toUpperCase() === 'ACAD');
  if (!x) return '';
  const i = x.items.findIndex((it) => it.code === 1000 && String(it.value).toUpperCase() === 'DSTYLE');
  if (i < 0) return '';
  const out: string[] = [];
  for (let k = i + 2; k + 1 < x.items.length && x.items[k]!.code === 1070; k += 2) out.push(`${x.items[k]!.value}=${x.items[k + 1]!.value}`);
  return out.join(',');
}

function roundTrip(doc: CadDocument, fmt: Fmt): CadDocument {
  const bytes = fmt === 'DXF' ? writeDxf(doc).data : writeDwg(doc, { version: fmt }).data;
  return readCadFile(bytes, fmt === 'DXF' ? 'tol694.dxf' : 'tol694.dwg');
}

const READ_ROWS: { handle: string; pairs: [number, number][] | null; want: number }[] = [
  { handle: 'C1', pairs: [[140, 4]], want: 4 },
  { handle: 'C2', pairs: [[40, 2]], want: 4 },
  { handle: 'C3', pairs: null, want: 2 },
];

/** 앱 쓰기로 재지정 든 공차를 쓰고 앱 읽기로 다시 읽은 문서 */
function readBack(fmt: Fmt): CadDocument {
  const doc = createNewDocument('imperial');
  const std = doc.dimStyles.get('STANDARD');
  expect(std, 'STANDARD 치수 스타일(시험 전제)').toBeTruthy();
  Object.assign(std!.vars, { DIMTXT: 2, DIMSCALE: 1, DIMGAP: 0.625 });
  for (const r of READ_ROWS) {
    const e = tol(r.handle, 'Standard');
    if (r.pairs) e.xdata = [dstyle(r.pairs)];
    put(doc, e);
  }
  return roundTrip(doc, fmt);
}

async function countRead(fmt: Fmt): Promise<{ bad: string[]; seen: string[] }> {
  const back = readBack(fmt);
  const bad: string[] = [];
  const seen: string[] = [];
  const read: ToleranceEntity[] = [];
  for (const r of READ_ROWS) {
    const e = back.entityIndex.get(r.handle);
    expect(e?.type, `${fmt} 다시 읽은 ${r.handle}`).toBe('TOLERANCE');
    // 시험 전제: 앱 쓰기·읽기가 확장 자료 DSTYLE을 그대로 지남
    expect(dstylePairs(e), `${fmt} ${r.handle} 다시 읽은 확장 자료`).toBe(r.pairs ? r.pairs.map(([c, v]) => `${c}=${v}`).join(',') : '');
    read.push(e as ToleranceEntity);
  }
  const all = (doc: CadDocument) => {
    addStyle(doc, 'Big694', { DIMTXT: 4 }, 9);
    for (const e of read) put(doc, { ...e, xdata: e.xdata?.map((x) => ({ app: x.app, items: [...x.items] })) } as ToleranceEntity);
    put(doc, tol('C4', 'Big694'));
  };
  const drawn = drawnHeights(setup(all).doc);
  const he = setup(all);
  const exploded = new Map<string, number>();
  for (const r of READ_ROWS) exploded.set(r.handle, height(await explode(he, r.handle)));
  const hm = setup(all);
  const mir = new Map<string, string>();
  for (const h of ['C1', 'C2', 'C3', 'C4']) mir.set(h, pt((await mirror(hm, h)).insert));
  // 시험 전제: 견줄 공차의 그림 글 높이 4, 재지정 없는 C3와 대칭 자리가 다름
  expect(drawn.get('C4'), `${fmt} C4 그림`).toBe(4);
  expect(mir.get('C4'), `${fmt} 대칭 자리`).not.toBe(mir.get('C3'));
  // 다시 저장(같은 형식)한 파일에도 재지정이 남음
  const again = roundTrip(back, fmt);
  for (const r of READ_ROWS) {
    const d = drawn.get(r.handle);
    const x = exploded.get(r.handle)!;
    const m = mir.get(r.handle);
    const ref = r.want === 4 ? mir.get('C4') : mir.get('C3');
    const kept = dstylePairs(again.entityIndex.get(r.handle));
    seen.push(`${fmt} ${r.handle}(재지정 ${r.pairs ? r.pairs.map((p) => p.join('→')).join(',') : '없음'}): 그린 글 높이 ${d} · 분해 ${x} · 대칭 ${m} (견줄 ${ref}) · 다시 저장 ${kept || '없음'}`);
    if (d === undefined || Math.abs(d - r.want) > 1e-9) bad.push(`${fmt} ${r.handle} 그림: 글 높이 ${d} ≠ ${r.want}`);
    if (Math.abs(x - r.want) > 1e-9) bad.push(`${fmt} ${r.handle} 분해: MTEXT 높이 ${x} ≠ ${r.want}`);
    if (m !== ref) bad.push(`${fmt} ${r.handle} 대칭: 자리 ${m} ≠ ${ref}`);
    if (kept !== (r.pairs ? r.pairs.map(([c, v]) => `${c}=${v}`).join(',') : '')) bad.push(`${fmt} ${r.handle} 다시 저장: 재지정 ${kept || '없음'}`);
  }
  return { bad, seen };
}

describe('694차 ⑪: 공차의 DSTYLE 재지정 — 읽을 때 풀어 그림·분해·대칭이 치수와 같은 재지정 한 곳', () => {
  for (const fmt of ['DXF', 'AC1015', 'AC1032'] as const) {
    it(`${fmt}: DIMTXT 재지정 4·DIMSCALE 재지정 2인 공차의 그림·분해 4, 대칭 자리 = Big694(4) 공차, 대조 재지정 없는 공차 2 · 다시 저장해도 재지정 남음`, async () => {
      const { bad, seen } = await countRead(fmt);
      expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${seen.join('\n')}`).toEqual([]);
    });
  }
});
