// @vitest-environment jsdom
/**
 * 585차: 표에 없는 치수 스타일을 가리키는 공차(TOLERANCE) — 분해·대칭의 글 높이가 그림과 다르던 꼴(582·583차 셈).
 * - 그리기(build.ts TOLERANCE 1322줄 → `dimVars` 1996줄)는 `그 이름 ?? STANDARD` 차례로 글 높이 DIMTXT × DIMSCALE을 고른다
 *   (공차는 셋째 인자가 없어 하위 스타일 이름$0 등을 보지 않는다).
 * - 분해(`explode.ts` `explodeTolerance`)와 대칭의 읽을 수 있게 두기(`xtext.ts` `xformTolerance` — 글 상자 가운데를 거울상 자리로)는
 *   `app/inquiry` `dimVars`(STANDARD로 물러나지 않고 머리말 $DIM… 값)를 써서, 표에 없는 스타일이면 분해한 MTEXT 높이·틀 선과
 *   대칭한 공차의 자리가 그림과 달랐다.
 * - 세는 길: 581차 시험(leaderexplode581) 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), registerModifyCommands로 EXPLODE·MIRROR를
 *   등록, 공차를 미리 고른 뒤(PICKFIRST) 분해하거나 대칭(578차 tablemirrorml578 물음 꼴 — 원본 남김)해 새로 생긴 객체를 견준다.
 * - 기대값은 그리기가 고르는 스타일의 같은 자리 다른 공차: 표에 없는 스타일은 STANDARD 스타일 공차와 같다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, MTextEntity, ToleranceEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

/** 치수 스타일 — 글 높이 2.5·축척 1에 주어진 값을 덮음 */
function addStyle(doc: CadDocument, name: string, vars: Record<string, number>, n: number): void {
  doc.dimStyles.set(tableKey(name), { name, handle: `D85${n}`, flags: 0, vars: { DIMTXT: 2.5, DIMSCALE: 1, ...vars } });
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
 * 진짜 App — 머리말: 글 높이 1·축척 1·칸 여백 0.625. 치수 스타일: STANDARD(주어진 값 — 머리말과 다름)·PLAIN(글 높이 1.5)·
 * ONE(글 높이 1·칸 여백 0.625 — 머리말과 같음)·부모 없이 하위 스타일만 있는 GHOST$0(글 높이 3)·부모와 하위가 다 있는 BOTH(글 높이 2)·BOTH$0(글 높이 3).
 * 675차: 스타일의 빈 칸은 머리말이 아닌 처음 값(`edit/dim/vars.ts` `filledDimVars`)이라, 머리말 값과 견줄 ONE은 칸 여백(DIMGAP)도
 * 스타일에 둔다(전에는 ONE에 없는 DIMGAP을 머리말 0.625로 채워 「머리말과 같음」이 저절로 맞았다).
 */
function setup(standard: Record<string, number> | null, fill: (doc: CadDocument) => void): RealApp {
  const h = makeApp((doc) => {
    doc.header.set('$DIMTXT', 1);
    doc.header.set('$DIMSCALE', 1);
    doc.header.set('$DIMGAP', 0.625);
    if (standard) addStyle(doc, 'STANDARD', standard, 1);
    else doc.dimStyles.delete('STANDARD');
    addStyle(doc, 'PLAIN', { DIMTXT: 1.5 }, 2);
    addStyle(doc, 'ONE', { DIMTXT: 1, DIMGAP: 0.625 }, 3);
    addStyle(doc, 'GHOST$0', { DIMTXT: 3 }, 4);
    addStyle(doc, 'BOTH', { DIMTXT: 2 }, 5);
    addStyle(doc, 'BOTH$0', { DIMTXT: 3 }, 6);
    fill(doc);
  });
  registerModifyCommands(h.app);
  return h;
}

const ms = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities;

/** 공차만 미리 고르고 EXPLODE — 모형 공간에 새로 생긴 객체(앞 분해가 남긴 고름 — 분해할 수 있는 MTEXT 포함 — 은 비움) */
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

/** 분해 결과 — 틀 선 넷의 끝점과 MTEXT 높이·삽입점(소수 6자리) */
function sig(es: Entity[]): string[] {
  return es
    .map((e) => {
      if (e.type === 'LINE') return `LINE ${pt(e.start)} ${pt(e.end)}`;
      if (e.type === 'MTEXT') return `MTEXT ${r6(e.height)} ${pt(e.insert)}`;
      return e.type;
    })
    .sort();
}

/** 분해한 MTEXT 하나의 높이 */
function height(es: Entity[]): number {
  const t = es.filter((e): e is MTextEntity => e.type === 'MTEXT');
  expect(t).toHaveLength(1);
  return t[0]!.height;
}

describe('585차: 표에 없는 치수 스타일의 공차 분해 — 그리기처럼 STANDARD 글 높이', () => {
  it('표에 없는 스타일 NOSUCH: STANDARD(글 높이 2 × 축척 2 = 4) 공차 분해와 같음(머리말 값 1이 아님)', async () => {
    const h = setup({ DIMTXT: 2, DIMSCALE: 2 }, (doc) => {
      put(doc, tol('T1', 'NOSUCH'));
      put(doc, tol('T2', 'STANDARD'));
      put(doc, tol('T3', 'PLAIN'));
    });
    expect(h.doc.dimStyles.has(tableKey('NOSUCH'))).toBe(false);
    const got = await explode(h, 'T1');
    const std = await explode(h, 'T2');
    const plain = await explode(h, 'T3');
    expect(height(got)).toBeCloseTo(4, 9);
    expect(sig(got)).toEqual(sig(std));
    expect(sig(got)).not.toEqual(sig(plain));
  });

  it('부모 없이 하위 스타일 GHOST$0만 있음: 그리기처럼 하위 스타일을 보지 않고 STANDARD(4)', async () => {
    const h = setup({ DIMTXT: 2, DIMSCALE: 2 }, (doc) => {
      put(doc, tol('T1', 'GHOST'));
      put(doc, tol('T2', 'STANDARD'));
    });
    expect(h.doc.dimStyles.has(tableKey('GHOST'))).toBe(false);
    const got = await explode(h, 'T1');
    const std = await explode(h, 'T2');
    expect(height(got)).toBeCloseTo(4, 9);
    expect(sig(got)).toEqual(sig(std));
  });

  it('가드 — 표에 있는 스타일 PLAIN: STANDARD 값을 쓰지 않음(1.5)', async () => {
    const h = setup({ DIMTXT: 2, DIMSCALE: 2 }, (doc) => put(doc, tol('T1', 'PLAIN')));
    expect(height(await explode(h, 'T1'))).toBeCloseTo(1.5, 9);
  });

  it('가드 — 부모 BOTH와 하위 BOTH$0이 다 있음: 그리기처럼 부모(2) — 하위(3)·STANDARD(4)가 아님', async () => {
    const h = setup({ DIMTXT: 2, DIMSCALE: 2 }, (doc) => put(doc, tol('T1', 'BOTH')));
    expect(height(await explode(h, 'T1'))).toBeCloseTo(2, 9);
  });

  it('가드 — STANDARD도 표에 없음: 그리기처럼 머리말 값(1 — 글 높이 1인 ONE 공차 분해와 같음)', async () => {
    const h = setup(null, (doc) => {
      put(doc, tol('T1', 'NOSUCH'));
      put(doc, tol('T2', 'ONE'));
    });
    expect(h.doc.dimStyles.has('STANDARD')).toBe(false);
    const got = await explode(h, 'T1');
    const one = await explode(h, 'T2');
    expect(height(got)).toBeCloseTo(1, 9);
    expect(sig(got)).toEqual(sig(one));
  });
});

describe('585차: 표에 없는 치수 스타일의 공차 대칭(MIRROR) — 그림 글 상자의 거울상 자리', () => {
  it('표에 없는 스타일 NOSUCH: STANDARD 공차를 대칭한 자리·방향과 같음(글 높이가 다른 PLAIN과는 다름)', async () => {
    const h = setup({ DIMTXT: 2, DIMSCALE: 2 }, (doc) => {
      put(doc, tol('T1', 'NOSUCH'));
      put(doc, tol('T2', 'STANDARD'));
      put(doc, tol('T3', 'PLAIN'));
    });
    const got = await mirror(h, 'T1');
    const std = await mirror(h, 'T2');
    const plain = await mirror(h, 'T3');
    expect(pt(std.insert)).not.toBe(pt(plain.insert));
    expect(pt(got.insert)).toBe(pt(std.insert));
    expect(pt(got.direction)).toBe(pt(std.direction));
  });

  it('가드 — STANDARD도 표에 없음: 머리말 값 — 글 높이 1인 ONE 공차를 대칭한 자리와 같음', async () => {
    const h = setup(null, (doc) => {
      put(doc, tol('T1', 'NOSUCH'));
      put(doc, tol('T2', 'ONE'));
      put(doc, tol('T3', 'PLAIN'));
    });
    const got = await mirror(h, 'T1');
    const one = await mirror(h, 'T2');
    const plain = await mirror(h, 'T3');
    expect(pt(one.insert)).not.toBe(pt(plain.insert));
    expect(pt(got.insert)).toBe(pt(one.insert));
  });
});
