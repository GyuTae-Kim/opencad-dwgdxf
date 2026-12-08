// @vitest-environment jsdom
/**
 * 556차: WBLOCK으로 써낸 도면의 쓰이지 않는 블록 빼기(`purgeUnused`)가 다중 지시선(MLEADER)·다중 지시선 스타일이 그리는 블록을 빼는지.
 * - 그리기(build.ts `blockByRecord`)와 555차 소거(`recordBlockMap`)는 블록 정의의 레코드 핸들(R2 꼴)을 넣고
 *   블록 레코드 표 핸들(R9 꼴)이 덮는 지도로 그 블록을 찾는다.
 * - 빼기의 「배치 블록에서 닿는 블록」 지도가 블록 정의의 레코드 핸들뿐이면, 표 핸들로만 가리키는 블록을 닿지 않은 것으로 보고
 *   써낸 파일에서 뺀다(그리던 블록이 사라짐 — 데이터 잃음).
 * - 세는 길: 명령행 블록 쓰기 -WBLOCK 전체 도면(*) — 엔진에 넘긴 새 도면의 블록과, 그 도면에서 다중 지시선이 그리는 블록.
 * - 그린 블록: 다중 지시선을 분해(`explodeEntity` — 그리기와 같은 지도·차례)한 블록 참조 이름.
 * - 가드: 핸들이 어느 표에도 없으면 그리기도 블록이 없다 — 빼기도 전처럼 뺀다.
 *   겹침(Q의 블록 정의 레코드 핸들 = R의 표 핸들 R9)은 그리기처럼 R을 남긴다.
 *   앞 0·소문자 핸들은 옛 동작대로 정규화해 찾는다(읽기 길이 핸들을 정규화해 담으므로 읽은 도면에서는 같은 값).
 * - 진짜 App(mlpurge555와 같은 틀, -WBLOCK 물음 답하기는 cancel469 꼴 — 가짜 보기·명령행·엔진·글꼴, jsdom).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, CadDocument, Entity, InsertEntity, LineEntity, MLeaderEntity, MLeaderStyleObject } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { registerDashWblockCommand } from '../../src/app/wblockcmd';
import { explodeEntity } from '../../src/edit/geom/explode';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 내려받기는 하지 않는다(cancel469 꼴)
vi.mock('../../src/app/export', async (orig) => ({ ...(await orig<object>()), download: vi.fn() }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

const P = (x: number, y: number, z = 0) => ({ x, y, z });

/** 블록 표에 없는 핸들 */
const LOST = 'FFFF1';

/** 선 (0,−2)~(w,2) 하나인 블록 — 블록 정의의 레코드 핸들과 블록 레코드 표 핸들을 따로(mlpurge555와 같은 꼴) */
function addBlock(doc: CadDocument, name: string, recordHandle: string, tableHandle: string, w: number): void {
  const line = { ...entityDefaults(), type: 'LINE', handle: `${name}L`, owner: recordHandle, start: P(0, -2), end: P(w, 2) } as LineEntity;
  const def: BlockDef = { name, handle: `${name}1`, recordHandle, basePoint: P(0, 0), flags: 0, entities: [line] };
  doc.blocks.set(tableKey(name), def);
  doc.blockRecords.set(tableKey(name), { name, handle: tableHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true });
}

function put(doc: CadDocument, e: Entity): void {
  doc.blocks.get(MODEL_SPACE)!.entities.push(e);
  doc.entityIndex.set(e.handle, e);
}

/** 모형 공간의 다중 지시선 — 내용 블록 핸들(객체 344·내용 341 같음)과 화살촉 블록 핸들 */
function mleader(handle: string, content: string | undefined, arrow?: string): MLeaderEntity {
  return {
    ...entityDefaults(),
    type: 'MULTILEADER',
    handle,
    contentType: content ? 1 : 0,
    leaderLineType: 1,
    leaderLineColor: { aci: 0 },
    leaderLineWeight: -1,
    landing: true,
    dogleg: true,
    doglegLength: 2,
    arrowSize: 1,
    arrowHeadHandle: arrow,
    textColor: { aci: 0 },
    textFrame: false,
    blockHandle: content,
    blockColor: { aci: 0 },
    blockScale: P(1, 1, 1),
    blockRotation: 0,
    blockConnection: 0,
    scale: 1,
    context: {
      scale: 1,
      contentBase: P(0, 0),
      textHeight: 2.5,
      arrowSize: 1,
      landingGap: 0,
      leaders: [],
      block: content ? { blockHandle: content, location: P(0, 0), normal: P(0, 0, 1), scale: P(1, 1, 1), rotation: 0, color: { aci: 0 } } : undefined,
      basePoint: P(0, 0),
      baseDirection: P(1, 0),
      baseVertical: P(0, 1),
      normal: P(0, 0, 1),
    },
  } as unknown as MLeaderEntity;
}

/** 내용 유형 블록인 다중 지시선 스타일(현재 스타일 아님 — 스타일만 남은 도면) */
function addStyle(doc: CadDocument, blockHandle: string | undefined, arrowHeadHandle?: string): void {
  const s = {
    type: 'MLEADERSTYLE',
    handle: 'S1',
    name: 'BLK',
    contentType: 1,
    leaderLineType: 1,
    leaderLineColor: { aci: 0 },
    leaderLineWeight: -2,
    landing: true,
    doglegLength: 2,
    arrowSize: 1,
    arrowHeadHandle,
    textHeight: 2.5,
    textColor: { aci: 0 },
    landingGap: 0,
    scale: 1,
    blockHandle,
  } as MLeaderStyleObject;
  doc.objects.set(s.handle, s);
}

/**
 * 진짜 App — 블록 B(정의·표 핸들 B2, 폭 10)와 R(정의 R2 · 표 R9, 폭 16),
 * overlap이면 Q(정의 레코드 핸들 R9 — R의 표 핸들과 겹침 · 표 Q5, 폭 30)
 */
function setup(fill: (doc: CadDocument) => void, overlap = false): RealApp {
  const h = makeApp((doc) => {
    addBlock(doc, 'B', 'B2', 'B2', 10);
    addBlock(doc, 'R', 'R2', 'R9', 16);
    if (overlap) addBlock(doc, 'Q', 'R9', 'Q5', 30);
    fill(doc);
  });
  registerDashWblockCommand(h.app);
  return h;
}

/** 그 도면 모형 공간의 다중 지시선을 분해(그리기 build.ts mleader와 같은 차례)한 블록 참조의 블록 이름(없으면 null) */
function drawnIn(doc: CadDocument, handle: string): string | null {
  const e = doc.blocks.get(MODEL_SPACE)!.entities.find((x) => x.handle === handle)!;
  const ins = (explodeEntity(e, doc, true).add ?? []).find((x): x is InsertEntity => x.type === 'INSERT');
  return ins ? ins.block : null;
}

/** 그 물음이 뜨면(입력 요청이 있고 글이 맞으면) 답한다(cancel469 꼴) */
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

/** 명령행 블록 쓰기 -WBLOCK 전체 도면(*) — 엔진에 넘긴 새 도면을 돌려준다 */
async function wblockAll(h: RealApp): Promise<CadDocument> {
  const adopt = vi.fn(async (_name: string, _doc: CadDocument) => ({
    docId: 556,
    doc: createNewDocument('metric'),
    readMs: 0,
    model: { ms: 0, list: { minX: 0, minY: 0, maxX: 10, maxY: 10, entities: [] } },
  }));
  const save = vi.fn(async () => ({ data: new Uint8Array([1, 2, 3]), warnings: [] as never[], ms: 0 }));
  Object.assign(h.engine, { adopt, save });
  const run = h.app.run('-WBLOCK');
  await answer(h, /^파일 이름/, 'f556');
  await answer(h, /^기존 블록 이름/, '*');
  await run;
  expect(h.out().join('\n')).toMatch(/f556\.dwg을\(를\) 썼습니다/);
  expect(adopt).toHaveBeenCalledTimes(1);
  return adopt.mock.calls[0]![1];
}

const blocks = (doc: CadDocument) => ['B', 'Q', 'R'].filter((n) => doc.blocks.has(tableKey(n)));

describe('556차: WBLOCK 써낸 도면이 다중 지시선이 그리는 블록을 남김', () => {
  it.each<[string, string, boolean, string, string[]]>([
    ['대조 — 내용 블록 핸들 B2(블록 정의·표 같음)', 'B2', false, 'B', ['B']],
    ['내용 블록 핸들이 블록 레코드 표 핸들 R9(블록 정의의 레코드 핸들 R2와 다름)', 'R9', false, 'R', ['R']],
    ['내용 블록 핸들이 블록 정의의 레코드 핸들 R2(표 R9와 다름)', 'R2', false, 'R', ['R']],
    ['겹침 — Q의 블록 정의 레코드 핸들도 R9: 그리기는 표 핸들(R)이 앞섬', 'R9', true, 'R', ['R']],
  ])('-WBLOCK 전체 도면 — %s', async (_, handle, overlap, name, left) => {
    const h = setup((doc) => put(doc, mleader('M1', handle)), overlap);
    expect(drawnIn(h.doc, 'M1')).toBe(name);
    const out = await wblockAll(h);
    expect(blocks(out)).toEqual(left);
    expect(drawnIn(out, 'M1')).toBe(name);
  });

  it('-WBLOCK 전체 도면 — 화살촉 블록 핸들 R9(표 핸들): R을 남김', async () => {
    const h = setup((doc) => put(doc, mleader('M1', undefined, 'R9')));
    const out = await wblockAll(h);
    expect(blocks(out)).toEqual(['R']);
  });

  it('가드 — 내용 블록 핸들이 어느 표에도 없음: 그리기도 블록 없음, 빼기도 전처럼 B·R을 뺌', async () => {
    const h = setup((doc) => put(doc, mleader('M1', LOST)));
    expect(drawnIn(h.doc, 'M1')).toBeNull();
    const out = await wblockAll(h);
    expect(blocks(out)).toEqual([]);
  });

  it('가드 — 앞 0·소문자 핸들 0r2: 옛 동작대로 정규화해 R을 남김', async () => {
    const h = setup((doc) => put(doc, mleader('M1', '0r2')));
    const out = await wblockAll(h);
    expect(blocks(out)).toEqual(['R']);
  });
});

describe('556차: 다중 지시선 스타일의 블록 핸들·화살촉 핸들', () => {
  it.each<[string, string | undefined, string | undefined, string[]]>([
    ['스타일 블록 핸들 R9(표 핸들)', 'R9', undefined, ['R']],
    ['스타일 블록 핸들 R2(블록 정의의 레코드 핸들)', 'R2', undefined, ['R']],
    ['스타일 화살촉 핸들 R9(표 핸들)', undefined, 'R9', ['R']],
  ])('-WBLOCK 전체 도면 — %s', async (_, block, arrow, left) => {
    const h = setup((doc) => addStyle(doc, block, arrow));
    const out = await wblockAll(h);
    expect(blocks(out)).toEqual(left);
  });
});
