// @vitest-environment jsdom
/**
 * 554차: 다중 지시선 스타일의 블록 핸들 → 새 다중 지시선(MLEADER)의 블록.
 * - 그리기(build.ts — 블록 정의의 레코드 핸들을 넣고 블록 레코드 표 핸들이 덮는 지도)는 블록 레코드 표 핸들만 맞는 블록도 찾는다.
 *   MLEADER 명령의 처음 설정(annotate.ts `mleaderSession`)은 블록 정의의 레코드 핸들로만 찾아, 스타일 블록 핸들이 표 핸들뿐이면
 *   블록 이름을 비워 「블록 이름이 없어 내용 없이 만듭니다」로 내용 없는 다중 지시선을 만들었고,
 *   다른 블록 정의의 레코드 핸들이 그 표 핸들과 겹치면 그리기와 다른 블록을 골랐다.
 * - 그린 블록: 스타일 블록 핸들을 내용 핸들로 가진 다중 지시선을 분해(`explodeEntity` — 그리기와 같은 지도·차례)한 블록 참조 이름.
 * - 가드: 핸들이 어느 표에도 없으면 그리기도 블록이 없다 — 명령도 전처럼 내용 없이 만든다.
 * - 진짜 App(mleader-attribs와 같은 틀 — 가짜 보기·명령행·엔진·글꼴, jsdom).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, CadDocument, Entity, InsertEntity, LineEntity, MLeaderEntity, MLeaderStyleObject } from '../../src/core/model';
import { entityDefaults, tableKey } from '../../src/core/model';
import { mleaderSession, registerAnnotateCommands } from '../../src/app/annotate';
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

/** 선 (0,−2)~(w,2) 하나인 블록 — 블록 정의의 레코드 핸들과 블록 레코드 표 핸들을 따로(mlblock553과 같은 꼴) */
function addBlock(doc: CadDocument, name: string, recordHandle: string, tableHandle: string, w: number): void {
  const line = { ...entityDefaults(), type: 'LINE', handle: `${name}L`, owner: recordHandle, start: P(0, -2), end: P(w, 2) } as LineEntity;
  const def: BlockDef = { name, handle: `${name}1`, recordHandle, basePoint: P(0, 0), flags: 0, entities: [line] };
  doc.blocks.set(tableKey(name), def);
  doc.blockRecords.set(tableKey(name), { name, handle: tableHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true });
}

/** 내용 유형 블록인 현재 다중 지시선 스타일 */
function addStyle(doc: CadDocument, blockHandle: string): void {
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
    textHeight: 2.5,
    textColor: { aci: 0 },
    landingGap: 0,
    scale: 1,
    blockHandle,
  } as MLeaderStyleObject;
  doc.objects.set(s.handle, s);
  doc.header.set('$CMLEADERSTYLE', s.handle);
}

/**
 * 진짜 App — 블록 B(정의·표 핸들 B2, 폭 10)와 R(정의 R2 · 표 R9, 폭 16),
 * overlap이면 Q(정의 레코드 핸들 R9 — R의 표 핸들과 겹침 · 표 Q5, 폭 30)
 */
function setup(styleBlock: string, overlap: boolean): RealApp {
  const h = makeApp((doc) => {
    addBlock(doc, 'B', 'B2', 'B2', 10);
    addBlock(doc, 'R', 'R2', 'R9', 16);
    if (overlap) addBlock(doc, 'Q', 'R9', 'Q5', 30);
    addStyle(doc, styleBlock);
  });
  registerAnnotateCommands(h.app);
  return h;
}

/** 다중 지시선을 분해(그리기 build.ts mleader와 같은 차례)한 블록 참조의 블록 이름(없으면 null) */
function insertName(e: Entity, doc: CadDocument): string | null {
  const ins = (explodeEntity(e, doc, true).add ?? []).find((x): x is InsertEntity => x.type === 'INSERT');
  return ins ? ins.block : null;
}

/** 그린 블록 — 스타일 블록 핸들을 내용 핸들로 가진 다중 지시선을 그리기가 그리는 블록 */
function drawnBlock(doc: CadDocument, blockHandle: string): string | null {
  const ref = {
    ...entityDefaults(),
    type: 'MULTILEADER',
    handle: 'M0',
    contentType: 1,
    leaderLineType: 1,
    leaderLineColor: { aci: 0 },
    leaderLineWeight: -1,
    landing: true,
    dogleg: true,
    doglegLength: 2,
    arrowSize: 1,
    textColor: { aci: 0 },
    textFrame: false,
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
      block: { blockHandle, location: P(0, 0), normal: P(0, 0, 1), scale: P(1, 1, 1), rotation: 0, color: { aci: 0 } },
      basePoint: P(0, 0),
      baseDirection: P(1, 0),
      baseVertical: P(0, 1),
      normal: P(0, 0, 1),
    },
  } as unknown as MLeaderEntity;
  return insertName(ref, doc);
}

/** MLEADER — 화살촉 (0,0) → 연결선 (20,10). 새 다중 지시선 */
async function runMLeader(h: RealApp): Promise<MLeaderEntity> {
  void h.app.run('MLEADER');
  await settle();
  for (const t of ['0,0', '20,10']) {
    h.app.submitInput(t);
    await settle();
  }
  return [...h.doc.entityIndex.values()].find((x): x is MLeaderEntity => x.type === 'MULTILEADER')!;
}

describe('554차: 다중 지시선 스타일 블록 핸들 — 새 MLEADER가 그린 블록을 씀', () => {
  it.each<[string, string, boolean, string]>([
    ['대조 — 스타일 블록 핸들 B2(블록 정의·표 같음)', 'B2', false, 'B'],
    ['스타일 블록 핸들이 블록 레코드 표 핸들 R9(블록 정의의 레코드 핸들 R2와 다름)', 'R9', false, 'R'],
    ['대조 — 스타일 블록 핸들이 블록 정의의 레코드 핸들 R2(표 R9와 다름)', 'R2', false, 'R'],
    ['겹침 — Q의 블록 정의 레코드 핸들도 R9: 그리기는 표 핸들(R)이 앞섬', 'R9', true, 'R'],
  ])('%s — 새 다중 지시선의 블록 = 그린 블록', async (_, styleBlock, overlap, name) => {
    const h = setup(styleBlock, overlap);
    expect(drawnBlock(h.doc, styleBlock)).toBe(name);
    const m = await runMLeader(h);
    expect(mleaderSession(h.doc).block).toBe(name);
    expect(m.contentType).toBe(1);
    expect(insertName(m, h.doc)).toBe(name);
  });

  it('가드 — 스타일 블록 핸들이 어느 표에도 없음: 그리기도 블록 없음, 명령도 전처럼 내용 없이', async () => {
    const h = setup(LOST, false);
    expect(drawnBlock(h.doc, LOST)).toBeNull();
    const m = await runMLeader(h);
    expect(mleaderSession(h.doc).block).toBe('');
    expect(m.contentType).toBe(0);
    expect(insertName(m, h.doc)).toBeNull();
  });
});
