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
