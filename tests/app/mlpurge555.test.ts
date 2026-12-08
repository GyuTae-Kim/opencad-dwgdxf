// @vitest-environment jsdom
/**
 * 555차: 소거가 다중 지시선(MLEADER)이 그리는 블록을 지우는지.
 * - 그리기(build.ts `blockByRecord` — 블록 정의의 레코드 핸들을 넣고 블록 레코드 표 핸들이 덮는 지도)는 다중 지시선의
 *   내용 블록 핸들·화살촉 핸들이 블록 정의의 레코드 핸들(R2 꼴)이어도 블록 레코드 표 핸들(R9 꼴)이어도 그 블록을 그린다.
 * - 소거 판단이 그 핸들을 같은 지도로 풀지 않으면 그리던 블록 정의를 지워 다중 지시선의 블록이 사라진다(데이터 잃음).
 *   세는 길: 명령행 소거(-PURGE 블록)·소거 대화상자(PURGE)·블록 대치(BLOCKREPLACE)의 「참조되지 않은 블록 소거」.
 * - 그린 블록: 다중 지시선을 분해(`explodeEntity` — 그리기와 같은 지도·차례)한 블록 참조 이름.
 * - 가드: 핸들이 어느 표에도 없으면 그리기도 블록이 없다 — 소거도 전처럼 지운다.
 *   겹침(Q의 블록 정의 레코드 핸들 = R의 표 핸들 R9)은 그리기처럼 R을 남기고 Q는 지운다.
 * - 진짜 App(mlstyleblock554와 같은 틀 — 가짜 보기·명령행·엔진·글꼴, jsdom).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, CadDocument, Entity, InsertEntity, LineEntity, MLeaderEntity, MLeaderStyleObject } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerDashTableCommands } from '../../src/app/dashcmds-tables';
import { registerEditCommands } from '../../src/app/editcmds';
import { registerUtil2BlockCommands } from '../../src/app/util2-blocks';
import { explodeEntity } from '../../src/edit/geom/explode';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

const P = (x: number, y: number, z = 0) => ({ x, y, z });

/** 블록 표에 없는 핸들 */
const LOST = 'FFFF1';

/** 선 (0,−2)~(w,2) 하나인 블록 — 블록 정의의 레코드 핸들과 블록 레코드 표 핸들을 따로(mlstyleblock554와 같은 꼴) */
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

/** 내용 유형 블록인 다중 지시선 스타일(현재 스타일 아님 — 스타일 이름만 남긴 도면) */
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
  registerEditCommands(h.app);
  registerDashTableCommands(h.app);
  registerUtil2BlockCommands(h.app);
  return h;
}

/** 다중 지시선을 분해(그리기 build.ts mleader와 같은 차례)한 블록 참조의 블록 이름(없으면 null) */
function drawn(h: RealApp, handle: string): string | null {
  const e = h.doc.entityIndex.get(handle)!;
  const ins = (explodeEntity(e, h.doc, true).add ?? []).find((x): x is InsertEntity => x.type === 'INSERT');
  return ins ? ins.block : null;
}

/** 화면에 열린 대화 상자의 단추를 글로 찾아 누른다(열릴 때까지 기다린다 — large-arrays111과 같은 꼴) */
async function press(label: string): Promise<void> {
  await vi.waitFor(
    () => {
      const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.startsWith(label));
      expect(b, label).toBeTruthy();
      b!.click();
    },
    { timeout: 5_000, interval: 5 },
  );
}

/** 명령행 소거 — 블록(B)·이름 *·이름마다 묻지 않음 */
async function dashPurge(h: RealApp): Promise<void> {
  void h.app.run('-PURGE');
  await settle();
  for (const t of ['B', '*', 'N']) {
    h.app.submitInput(t);
    await settle();
  }
}

const blocks = (h: RealApp) => ['B', 'Q', 'R'].filter((n) => h.doc.blocks.has(tableKey(n)));

describe('555차: 소거가 다중 지시선이 그리는 블록을 남김', () => {
  it.each<[string, string, boolean, string, string[]]>([
    ['대조 — 내용 블록 핸들 B2(블록 정의·표 같음)', 'B2', false, 'B', ['B']],
    ['내용 블록 핸들이 블록 레코드 표 핸들 R9(블록 정의의 레코드 핸들 R2와 다름)', 'R9', false, 'R', ['R']],
    ['내용 블록 핸들이 블록 정의의 레코드 핸들 R2(표 R9와 다름)', 'R2', false, 'R', ['R']],
    ['겹침 — Q의 블록 정의 레코드 핸들도 R9: 그리기는 표 핸들(R)이 앞섬, Q는 지움', 'R9', true, 'R', ['R']],
  ])('명령행 소거 — %s', async (_, handle, overlap, name, left) => {
    const h = setup((doc) => put(doc, mleader('M1', handle)), overlap);
    expect(drawn(h, 'M1')).toBe(name);
    await dashPurge(h);
    expect(blocks(h)).toEqual(left);
    expect(drawn(h, 'M1')).toBe(name);
  });

  it('소거 대화상자 — 내용 블록 핸들 R2: R을 남기고 B만 지움', async () => {
    const h = setup((doc) => put(doc, mleader('M1', 'R2')));
    void h.app.run('PURGE');
    await press('소거');
    await settle();
    expect(blocks(h)).toEqual(['R']);
    expect(drawn(h, 'M1')).toBe('R');
  });

  it('명령행 소거 — 화살촉 블록 핸들 R2(블록 정의의 레코드 핸들): R을 남김', async () => {
    const h = setup((doc) => put(doc, mleader('M1', undefined, 'R2')));
    await dashPurge(h);
    expect(blocks(h)).toEqual(['R']);
  });

  it('블록 대치 — A(정의 A2·표 A9)를 B로 대치하고 소거: 다중 지시선이 A2로 그리는 A를 남김', async () => {
    const h = setup((doc) => {
      addBlock(doc, 'A', 'A2', 'A9', 20);
      put(doc, mleader('M1', 'A2'));
      put(doc, { ...entityDefaults(), type: 'INSERT', handle: 'I1', block: 'A', insert: P(50, 0), scale: P(1, 1, 1), rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] } as InsertEntity);
    });
    expect(drawn(h, 'M1')).toBe('A');
    void h.app.run('BLOCKREPLACE');
    await press('대치');
    await settle();
    expect((h.doc.entityIndex.get('I1') as InsertEntity).block).toBe('B');
    expect(h.doc.blocks.has('A')).toBe(true);
    expect(drawn(h, 'M1')).toBe('A');
  });

  it('가드 — 내용 블록 핸들이 어느 표에도 없음: 그리기도 블록 없음, 소거도 전처럼 B·R을 지움', async () => {
    const h = setup((doc) => put(doc, mleader('M1', LOST)));
    expect(drawn(h, 'M1')).toBeNull();
    await dashPurge(h);
    expect(blocks(h)).toEqual([]);
  });
});

describe('555차 (나): 다중 지시선 스타일의 블록 핸들·화살촉 핸들', () => {
  it.each<[string, string | undefined, string | undefined, string[]]>([
    ['스타일 블록 핸들 R9(표 핸들)', 'R9', undefined, ['R']],
    ['스타일 블록 핸들 R2(블록 정의의 레코드 핸들)', 'R2', undefined, ['R']],
    ['스타일 화살촉 핸들 R2', undefined, 'R2', ['R']],
  ])('명령행 소거 — %s', async (_, block, arrow, left) => {
    const h = setup((doc) => addStyle(doc, block, arrow));
    await dashPurge(h);
    expect(blocks(h)).toEqual(left);
  });
});
