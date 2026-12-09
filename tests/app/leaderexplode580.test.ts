// @vitest-environment jsdom
/**
 * 580차: 옛 지시선(LEADER)을 분해(EXPLODE)하면 화살촉을 그리기와 다르게 골랐다. 분해(`explode.ts` `explodeLeader`·`arrowEntities`)는
 * 치수 변수와 화살촉 블록을 그 자리에서 따로 풀었다.
 * - 그리기(build.ts `leader` 2171~2199·`arrowAt` 2127~2140): 지시선 하위 스타일(이름$7)을 쓰고, DIMLDRBLK가 비면 DIMBLK가 아니라
 *   닫고 채운 화살촉, DIMASZ가 0이면 화살촉 없음, 이름이 블록이 아니고 16진이면 블록 레코드 핸들(재지정 341)로 보고 블록 지도
 *   (`blockByRecord` — 공용 `recordBlockMap`과 같은 지도)에서 찾는다.
 * - 분해는 ① DIMLDRBLK가 비면 DIMBLK(건축 눈금·점·사용자 블록)로 넘어가고 ② 하위 스타일을 보지 않고 ③ DIMASZ 0을 2.5로 보고
 *   ④ 재지정 핸들을 이름으로만 찾아 기본 화살촉을 만들었다 — 분해하면 화살촉 모양이 바뀌었다. ①~③은 치수 스타일 관리자로 늘
 *   만들어지는 바른 값이다.
 * - 세는 길: 진짜 App(mlexplode579 틀 — 가짜 보기·명령행·엔진·글꼴, jsdom). 실제 시작 길(editor.ts)처럼 registerModifyCommands로
 *   EXPLODE를 등록해 지시선을 미리 고른 뒤(PICKFIRST) 분해하고, 모형 공간에 새로 생긴 객체를 본다.
 * - 기대값은 그리기가 고르는 화살촉: 블록이면 그 블록 참조, 아니면 `builtinArrow(이름) ?? builtinArrow('')` 모양(선 조각마다 LINE,
 *   세모마다 SOLID — 분해가 내장 화살촉을 옮기는 꼴)과 지시선 선 하나.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, CadDocument, Entity, InsertEntity, LeaderEntity, LineEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, recordBlockMap, tableKey } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { builtinArrow } from '../../src/render/arrows';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

const P = (x: number, y: number, z = 0) => ({ x, y, z });

/** 선 (0,−2)~(w,2) 하나인 블록 — 블록 정의의 레코드 핸들과 블록 레코드 표 핸들을 따로(mlexplode579 꼴) */
function addBlock(doc: CadDocument, name: string, recordHandle: string, tableHandle: string, w: number): void {
  const line = { ...entityDefaults(), type: 'LINE', handle: `${name}L580`, owner: recordHandle, start: P(0, -2), end: P(w, 2) } as LineEntity;
  const def: BlockDef = { name, handle: `${name}1580`, recordHandle, basePoint: P(0, 0), flags: 0, entities: [line] };
  doc.blocks.set(tableKey(name), def);
  doc.blockRecords.set(tableKey(name), { name, handle: tableHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true });
}

/** 치수 스타일 — 화살촉 크기 2.5·축척 1에 주어진 값을 덮음 */
function addStyle(doc: CadDocument, name: string, vars: Record<string, number | string>, n: number): void {
  doc.dimStyles.set(tableKey(name), { name, handle: `D5${n}`, flags: 0, vars: { DIMASZ: 2.5, DIMSCALE: 1, DIMBLK: '', DIMLDRBLK: '', ...vars } });
}

function put(doc: CadDocument, e: Entity): void {
  doc.blocks.get(MODEL_SPACE)!.entities.push(e);
  doc.entityIndex.set(e.handle, e);
}

/** 모형 공간의 지시선 — 화살촉 끝 (0,0) → (10,10), 글 없음 */
function leader(handle: string, dimStyle: string, overrides?: Record<number, string | number>): LeaderEntity {
  return {
    ...entityDefaults(),
    type: 'LEADER',
    handle,
    dimStyle,
    verts: Float64Array.of(0, 0, 0, 10, 10, 0),
    arrowHead: true,
    pathType: 0,
    creation: 3,
    hooklineDirection: 0,
    hookline: false,
    textHeight: 0,
    textWidth: 0,
    ...(overrides ? { overrides } : {}),
  } as LeaderEntity;
}

/**
 * 진짜 App — 블록 ARW(정의 A2 · 표 A9). 치수 스타일: PLAIN(둘 다 빔)·ARCH(DIMBLK 건축 눈금)·DOTB(DIMBLK 점)·USERB(DIMBLK ARW)·
 * LDOT(DIMLDRBLK 점)·LUSER(DIMLDRBLK ARW)·ZERO(DIMASZ 0)·FAM(빔)과 그 지시선 하위 스타일 FAM$7(DIMLDRBLK 점)
 */
function setup(fill: (doc: CadDocument) => void): RealApp {
  const h = makeApp((doc) => {
    addBlock(doc, 'ARW', 'A2', 'A9', 3);
    addStyle(doc, 'PLAIN', {}, 1);
    addStyle(doc, 'ARCH', { DIMBLK: '_ARCHTICK' }, 2);
    addStyle(doc, 'DOTB', { DIMBLK: '_DOT' }, 3);
    addStyle(doc, 'USERB', { DIMBLK: 'ARW' }, 4);
    addStyle(doc, 'LDOT', { DIMLDRBLK: '_DOT' }, 5);
    addStyle(doc, 'LUSER', { DIMLDRBLK: 'ARW' }, 6);
    addStyle(doc, 'ZERO', { DIMASZ: 0 }, 7);
    addStyle(doc, 'FAM', {}, 8);
    addStyle(doc, 'FAM$7', { DIMLDRBLK: '_DOT' }, 9);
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

const inserts = (es: Entity[]) => es.filter((x): x is InsertEntity => x.type === 'INSERT').map((x) => x.block);
const kinds = (es: Entity[]) =>
  es
    .map((x) => x.type)
    .sort()
    .join(',');

/** 그리기가 내장 화살촉 `name`을 그릴 때 분해가 만들 객체 종류(지시선 선 하나 + 선 조각마다 LINE + 세모마다 SOLID) */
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

describe('580차: 지시선 분해 화살촉 — DIMLDRBLK가 비면 DIMBLK가 아니라 닫고 채운 화살촉(그리기와 같음)', () => {
  it('가드 — 두 변수가 모두 빈 스타일: 닫고 채운 기본 화살촉 모양', async () => {
    const h = setup((doc) => put(doc, leader('L1', 'PLAIN')));
    expect(kinds(await explode(h, 'L1'))).toBe(shapeKinds(''));
  });

  it.each<[string, string]>([
    ['DIMBLK 건축 눈금(_ARCHTICK)', 'ARCH'],
    ['DIMBLK 점(_DOT)', 'DOTB'],
    ['DIMBLK 사용자 블록 ARW', 'USERB'],
  ])('%s·DIMLDRBLK 빔: 빈 스타일과 같은 기본 화살촉(블록 참조 없음)', async (_, style) => {
    const h = setup((doc) => {
      put(doc, leader('L1', style));
      put(doc, leader('L2', 'PLAIN'));
    });
    const got = await explode(h, 'L1');
    const plain = await explode(h, 'L2');
    expect(inserts(got)).toEqual([]);
    expect(sig(got)).toEqual(sig(plain));
  });

  it('가드 — DIMLDRBLK 점(_DOT): 점 화살촉 모양', async () => {
    const h = setup((doc) => put(doc, leader('L1', 'LDOT')));
    expect(shapeKinds('_DOT')).not.toBe(shapeKinds(''));
    expect(kinds(await explode(h, 'L1'))).toBe(shapeKinds('_DOT'));
  });

  it('가드 — DIMLDRBLK 사용자 블록 이름 ARW: 블록 참조 ARW', async () => {
    const h = setup((doc) => put(doc, leader('L1', 'LUSER')));
    expect(inserts(await explode(h, 'L1'))).toEqual(['ARW']);
  });
});

describe('580차: 지시선 분해 화살촉 — 재지정 블록 핸들·크기 0·지시선 하위 스타일(그리기와 같음)', () => {
  it.each<[string, string]>([
    ['블록 레코드 표 핸들 A9', 'A9'],
    ['블록 정의의 레코드 핸들 A2', 'A2'],
  ])('재지정 DIMLDRBLK(341)가 %s: 그리기처럼 블록 지도로 풀어 블록 참조 ARW', async (_, hd) => {
    const h = setup((doc) => put(doc, leader('L1', 'PLAIN', { 341: hd })));
    // 그리기(`arrowAt`)는 블록 이름이 아닌 16진 글자를 블록 레코드 핸들로 보고 블록 지도에서 찾는다
    expect(h.doc.blocks.has(tableKey(hd))).toBe(false);
    expect(recordBlockMap(h.doc).get(hd)?.name).toBe('ARW');
    expect(inserts(await explode(h, 'L1'))).toEqual(['ARW']);
  });

  it('DIMASZ 0: 그리기처럼 화살촉 없음(지시선 선만)', async () => {
    const h = setup((doc) => put(doc, leader('L1', 'ZERO')));
    expect(kinds(await explode(h, 'L1'))).toBe('LINE');
  });

  it('지시선 하위 스타일 FAM$7(DIMLDRBLK 점): 그리기처럼 하위 스타일의 점 화살촉', async () => {
    const h = setup((doc) => {
      put(doc, leader('L1', 'FAM'));
      put(doc, leader('L2', 'LDOT'));
    });
    const got = await explode(h, 'L1');
    const dot = await explode(h, 'L2');
    expect(kinds(got)).toBe(shapeKinds('_DOT'));
    expect(sig(got)).toEqual(sig(dot));
  });
});
