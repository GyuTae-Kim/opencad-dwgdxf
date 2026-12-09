// @vitest-environment jsdom
/**
 * 581차: 옛 지시선(LEADER)을 분해(EXPLODE)하면 580차 뒤에도 화살촉이 그림과 다르던 남은 두 꼴.
 * - ① 치수 스타일이 표에 없을 때: 그리기(build.ts `dimVars` 1996줄)는 `하위 스타일 ?? 그 이름 ?? STANDARD` 차례로 STANDARD 값을 쓰지만,
 *   분해(`explode.ts` `explodeLeader` → `app/inquiry` `dimVars`)는 STANDARD로 물러나지 않고 머리말($DIM…) 값만 썼다 — 분해하면
 *   화살촉 꼴·크기가 바뀌었다.
 * - ② 첫 선분 길이 0: 그리기(build.ts `leader` 2193~2199줄)는 평면 첫 선분 길이가 1e-9 이하면 화살촉을 그리지 않지만, 분해는 늘
 *   화살촉을 만들었다 — 분해하면 그림에 없던 화살촉이 생겼다.
 * - 세는 길: 580차 시험(leaderexplode580) 틀 — 진짜 App(가짜 보기·명령행·엔진·글꼴, jsdom), registerModifyCommands로 EXPLODE를 등록,
 *   지시선을 미리 고른 뒤(PICKFIRST) 분해하고 모형 공간에 새로 생긴 객체를 견준다.
 * - 기대값은 그리기가 고르는 결과와 같은 자리의 다른 지시선 분해: ①은 STANDARD 스타일 지시선, ②는 화살촉을 끈 같은 지시선.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity, LeaderEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { builtinArrow } from '../../src/render/arrows';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

/** 치수 스타일 — 화살촉 크기 2.5·축척 1·두 화살촉 변수 빔에 주어진 값을 덮음 */
function addStyle(doc: CadDocument, name: string, vars: Record<string, number | string>, n: number): void {
  doc.dimStyles.set(tableKey(name), { name, handle: `D58${n}`, flags: 0, vars: { DIMASZ: 2.5, DIMSCALE: 1, DIMBLK: '', DIMLDRBLK: '', ...vars } });
}

function put(doc: CadDocument, e: Entity): void {
  doc.blocks.get(MODEL_SPACE)!.entities.push(e);
  doc.entityIndex.set(e.handle, e);
}

/** 모형 공간의 지시선(글 없음) — 꼭짓점은 기본 (0,0) → (10,10) */
function leader(handle: string, dimStyle: string, verts: number[] = [0, 0, 0, 10, 10, 0], arrowHead = true): LeaderEntity {
  return {
    ...entityDefaults(),
    type: 'LEADER',
    handle,
    dimStyle,
    verts: Float64Array.from(verts),
    arrowHead,
    pathType: 0,
    creation: 3,
    hooklineDirection: 0,
    hookline: false,
    textHeight: 0,
    textWidth: 0,
  } as LeaderEntity;
}

/**
 * 진짜 App — 머리말 치수 변수: 화살촉 크기 2.5·축척 1·두 화살촉 변수 빔(닫고 채운 화살촉). 치수 스타일: STANDARD(주어진 값 —
 * 머리말과 다름)·PLAIN(빔)·LTICK(DIMLDRBLK 건축 눈금)·하위 스타일만 있는 GHOST$7(DIMLDRBLK 건축 눈금 — 부모 GHOST 없음)
 */
function setup(standard: Record<string, number | string> | null, fill: (doc: CadDocument) => void): RealApp {
  const h = makeApp((doc) => {
    doc.header.set('$DIMASZ', 2.5);
    doc.header.set('$DIMSCALE', 1);
    doc.header.set('$DIMBLK', '');
    doc.header.set('$DIMLDRBLK', '');
    if (standard) addStyle(doc, 'STANDARD', standard, 1);
    else doc.dimStyles.delete('STANDARD');
    addStyle(doc, 'PLAIN', {}, 2);
    addStyle(doc, 'LTICK', { DIMLDRBLK: '_ARCHTICK' }, 3);
    addStyle(doc, 'GHOST$7', { DIMLDRBLK: '_ARCHTICK' }, 4);
    fill(doc);
  });
  registerModifyCommands(h.app);
  return h;
}

/** 지시선을 미리 고르고 EXPLODE — 모형 공간에 새로 생긴 객체 */
async function explode(h: RealApp, handle: string): Promise<Entity[]> {
  const ms = () => h.doc.blocks.get(MODEL_SPACE)!.entities;
  const before = new Set(ms().map((e) => e.handle));
  const n = h.out().length;
  h.st.selection.add(handle);
  await h.app.run('EXPLODE');
  expect(h.out().slice(n).join('\n')).toMatch(/1개를 분해해 객체 [1-9]\d*개를 만들었습니다/);
  expect(h.doc.entityIndex.has(handle)).toBe(false);
  return ms().filter((e) => !before.has(e.handle));
}

const kinds = (es: Entity[]) =>
  es
    .map((x) => x.type)
    .sort()
    .join(',');

/** 그리기가 내장 화살촉 `name`을 그릴 때 분해가 만들 객체 종류(지시선 선 하나 + 선 조각마다 LINE + 세모마다 SOLID — 580차 꼴) */
function shapeKinds(name: string): string {
  const s = builtinArrow(name) ?? builtinArrow('')!;
  const t = ['LINE'];
  for (const l of s.lines) for (let i = 2; i + 1 < l.length; i += 2) t.push('LINE');
  for (const f of s.fills) for (let i = 0; i + 5 < f.length; i += 6) t.push('SOLID');
  return t.sort().join(',');
}

/** 객체마다 종류·좌표(소수 6자리) — 같은 자리의 두 지시선을 분해한 결과를 견줌 */
const r6 = (v: number) => (Math.round(v * 1e6) / 1e6).toString();
const pt = (p: { x: number; y: number; z?: number }) => `${r6(p.x)},${r6(p.y)},${r6(p.z ?? 0)}`;
function sig(es: Entity[]): string[] {
  return es
    .map((e) => {
      if (e.type === 'LINE') return `LINE ${pt(e.start)} ${pt(e.end)}`;
      if (e.type === 'SOLID') return `SOLID ${e.points.map(pt).join(' ')}`;
      if (e.type === 'INSERT') return `INSERT ${e.block} ${pt(e.insert)}`;
      return e.type;
    })
    .sort();
}

describe('581차: 치수 스타일이 표에 없는 지시선 분해 — 그리기처럼 STANDARD 값', () => {
  it('표에 없는 스타일 NOSUCH: STANDARD(점 화살촉·크기 5) 지시선 분해와 같음(머리말 값의 닫고 채운 2.5가 아님)', async () => {
    const h = setup({ DIMASZ: 5, DIMLDRBLK: '_DOT' }, (doc) => {
      put(doc, leader('L1', 'NOSUCH'));
      put(doc, leader('L2', 'STANDARD'));
      put(doc, leader('L3', 'PLAIN'));
    });
    expect(h.doc.dimStyles.has(tableKey('NOSUCH'))).toBe(false);
    const got = await explode(h, 'L1');
    const std = await explode(h, 'L2');
    const plain = await explode(h, 'L3');
    expect(shapeKinds('_DOT')).not.toBe(shapeKinds(''));
    expect(kinds(got)).toBe(shapeKinds('_DOT'));
    expect(sig(got)).toEqual(sig(std));
    expect(sig(got)).not.toEqual(sig(plain));
  });

  it('표에 없는 스타일·STANDARD의 DIMASZ 0: 그리기처럼 화살촉 없음(지시선 선만)', async () => {
    const h = setup({ DIMASZ: 0 }, (doc) => put(doc, leader('L1', 'NOSUCH')));
    expect(kinds(await explode(h, 'L1'))).toBe('LINE');
  });

  it('가드 — 표에 있는 스타일 PLAIN: STANDARD 값을 쓰지 않음(닫고 채운 기본 화살촉)', async () => {
    const h = setup({ DIMASZ: 5, DIMLDRBLK: '_DOT' }, (doc) => put(doc, leader('L1', 'PLAIN')));
    expect(kinds(await explode(h, 'L1'))).toBe(shapeKinds(''));
  });

  it('가드 — 부모 없이 하위 스타일 GHOST$7만 있음: 그리기처럼 하위 스타일(건축 눈금) — STANDARD가 아님', async () => {
    const h = setup({ DIMASZ: 5, DIMLDRBLK: '_DOT' }, (doc) => {
      put(doc, leader('L1', 'GHOST'));
      put(doc, leader('L2', 'LTICK'));
      put(doc, leader('L3', 'STANDARD'));
    });
    expect(h.doc.dimStyles.has(tableKey('GHOST'))).toBe(false);
    const got = await explode(h, 'L1');
    const tick = await explode(h, 'L2');
    const std = await explode(h, 'L3');
    expect(sig(got)).toEqual(sig(tick));
    expect(sig(got)).not.toEqual(sig(std));
  });

  it('가드 — STANDARD도 표에 없음: 그리기처럼 머리말 값(닫고 채운 2.5 — PLAIN과 같음)', async () => {
    const h = setup(null, (doc) => {
      put(doc, leader('L1', 'NOSUCH'));
      put(doc, leader('L2', 'PLAIN'));
    });
    expect(h.doc.dimStyles.has('STANDARD')).toBe(false);
    const got = await explode(h, 'L1');
    const plain = await explode(h, 'L2');
    expect(sig(got)).toEqual(sig(plain));
  });
});

describe('581차: 첫 선분 길이 0인 지시선 분해 — 그리기처럼 화살촉 없음', () => {
  it('첫 두 꼭짓점이 같은 점: 화살촉을 끈 같은 지시선 분해와 같음', async () => {
    const v = [0, 0, 0, 0, 0, 0, 10, 10, 0];
    const h = setup({}, (doc) => {
      put(doc, leader('L1', 'PLAIN', v));
      put(doc, leader('L2', 'PLAIN', v, false));
    });
    const got = await explode(h, 'L1');
    const none = await explode(h, 'L2');
    expect(sig(got)).toEqual(sig(none));
  });

  it('가드 — 첫 선분이 아주 짧지만 0이 아님(1e-6 > 1e-9): 그리기처럼 화살촉 그대로', async () => {
    const v = [0, 0, 0, 1e-6, 0, 0, 10, 10, 0];
    const h = setup({}, (doc) => {
      put(doc, leader('L1', 'PLAIN', v));
      put(doc, leader('L2', 'PLAIN', v, false));
    });
    const got = await explode(h, 'L1');
    const none = await explode(h, 'L2');
    expect(got.length).toBeGreaterThan(none.length);
    expect(kinds(got)).toContain('SOLID');
  });
});
