// @vitest-environment jsdom
/**
 * 579차: 다중 지시선(MLEADER)을 분해(EXPLODE)하면 내용·화살촉 블록을 블록 핸들로 찾는다. 분해(`explode.ts` `explodeMLeader`)는 그 지도를
 * 손으로 지어(블록 정의의 레코드 핸들 → 정의 이름, 블록 레코드 표 핸들 → 레코드 이름) 정의가 없는 블록 레코드의 핸들도 이름으로 풀었다.
 * - 그리기(build.ts `blockByRecord` — 250~259줄)·555차 소거·556차 WBLOCK(`recordBlockMap`)은 표 핸들을 정의가 있을 때만 넣는다 —
 *   내용 블록 핸들(341)이 정의 없는 레코드면 객체의 블록 핸들(344)로 넘어가 그 블록을 그리고, 화살촉이면 기본 화살촉을 그린다.
 * - 그래서 정의 없는 레코드에서만 분해가 그림을 바꿨다: 없는 블록을 가리키는 블록 참조(내용이 사라짐)·344로 넘어가지 않음·
 *   레코드 이름의 내장 화살촉. 정의 없는 레코드는 앱 명령이 만들지 않고(블록과 레코드를 함께 지우고 더함) AutoCAD 블록 레코드는
 *   늘 BLOCK·ENDBLK를 가진다 — 읽은 파일로만 든다.
 * - 세는 길: 진짜 App(tablemirrorml578 틀 — 가짜 보기·명령행·엔진·글꼴, jsdom). 실제 시작 길(editor.ts)처럼 registerModifyCommands로
 *   EXPLODE를 등록해 다중 지시선을 미리 고른 뒤(PICKFIRST) 분해하고, 모형 공간에 새로 생긴 객체를 본다.
 * - 가드: 정의·표 핸들 같음(B2)·표 핸들(R9)·정의 레코드 핸들(R2)·341이 어느 표에도 없음·화살촉 사용자 블록(R9)은 전과 같다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, CadDocument, Entity, InsertEntity, LineEntity, MLeaderEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, recordBlockMap, tableKey } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

const P = (x: number, y: number, z = 0) => ({ x, y, z });

/** 블록 표에 없는 핸들 */
const LOST = 'FFFF1';

/** 선 (0,−2)~(w,2) 하나인 블록 — 블록 정의의 레코드 핸들과 블록 레코드 표 핸들을 따로(mlwblock556 꼴) */
function addBlock(doc: CadDocument, name: string, recordHandle: string, tableHandle: string, w: number): void {
  const line = { ...entityDefaults(), type: 'LINE', handle: `${name}L579`, owner: recordHandle, start: P(0, -2), end: P(w, 2) } as LineEntity;
  const def: BlockDef = { name, handle: `${name}1579`, recordHandle, basePoint: P(0, 0), flags: 0, entities: [line] };
  doc.blocks.set(tableKey(name), def);
  doc.blockRecords.set(tableKey(name), { name, handle: tableHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true });
}

/** 정의 없는 블록 레코드(읽은 파일로만 드는 꼴) */
function addOrphan(doc: CadDocument, name: string, tableHandle: string): void {
  doc.blockRecords.set(tableKey(name), { name, handle: tableHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true });
}

function put(doc: CadDocument, e: Entity): void {
  doc.blocks.get(MODEL_SPACE)!.entities.push(e);
  doc.entityIndex.set(e.handle, e);
}

/** 모형 공간의 다중 지시선 — 내용 블록 핸들(내용 341·객체 344 따로)과 화살촉 블록 핸들, 지시선 하나((−10,−10) → (0,0)) */
function mleader(handle: string, c341: string | undefined, c344: string | undefined, arrow?: string): MLeaderEntity {
  const content = c341 ?? c344;
  return {
    ...entityDefaults(),
    type: 'MULTILEADER',
    handle,
    contentType: content ? 1 : 0,
    leaderLineType: 1,
    leaderLineColor: { aci: 0 },
    leaderLineWeight: -1,
    landing: true,
    dogleg: false,
    doglegLength: 0,
    arrowSize: 1,
    arrowHeadHandle: arrow,
    textColor: { aci: 0 },
    textFrame: false,
    blockHandle: c344,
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
      leaders: [{ lines: [{ vertices: [P(-10, -10)] }], lastLeaderPoint: P(0, 0), doglegLength: 0 }],
      block: content ? { blockHandle: c341, location: P(0, 0), normal: P(0, 0, 1), scale: P(1, 1, 1), rotation: 0, color: { aci: 0 } } : undefined,
      basePoint: P(0, 0),
      baseDirection: P(1, 0),
      baseVertical: P(0, 1),
      normal: P(0, 0, 1),
    },
  } as unknown as MLeaderEntity;
}

/** 진짜 App — 블록 B(정의·표 핸들 B2, 폭 10)·R(정의 R2 · 표 R9, 폭 16), 정의 없는 레코드 GHOST(G7)·_DOT(D7), 다중 지시선은 fill로 */
function setup(fill: (doc: CadDocument) => void): RealApp {
  const h = makeApp((doc) => {
    addBlock(doc, 'B', 'B2', 'B2', 10);
    addBlock(doc, 'R', 'R2', 'R9', 16);
    addOrphan(doc, 'GHOST', 'G7');
    addOrphan(doc, '_DOT', 'D7');
    fill(doc);
  });
  registerModifyCommands(h.app);
  return h;
}

/** 그리기가 그리는 내용 블록 이름(build.ts 2287줄 차례 — 341 먼저, 없으면 344, 지도는 build.ts 250~259줄과 같은 `recordBlockMap`) */
function drawnBlock(doc: CadDocument, c341: string | undefined, c344: string | undefined): string[] {
  const map = recordBlockMap(doc);
  const b = (c341 && map.get(c341)) || (c344 && map.get(c344)) || undefined;
  return b ? [b.name] : [];
}

/** 다중 지시선을 미리 고르고 EXPLODE — 모형 공간에 새로 생긴 객체 */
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

describe('579차: 다중 지시선 분해의 내용 블록 — 그리기와 같은 지도', () => {
  it.each<[string, string | undefined, string | undefined, string[]]>([
    ['가드 — 내용 블록 핸들 B2(블록 정의·표 같음)', 'B2', 'B2', ['B']],
    ['가드 — 블록 레코드 표 핸들 R9(블록 정의의 레코드 핸들 R2와 다름)', 'R9', 'R9', ['R']],
    ['가드 — 블록 정의의 레코드 핸들 R2(표 R9와 다름)', 'R2', 'R2', ['R']],
    ['가드 — 341이 어느 표에도 없고 344가 R9: 344로 넘어가 R', LOST, 'R9', ['R']],
    ['341이 정의 없는 레코드 G7·344가 R9: 그리기처럼 344로 넘어가 R', 'G7', 'R9', ['R']],
    ['341·344가 정의 없는 레코드 G7: 그리기처럼 블록 참조 없음', 'G7', 'G7', []],
  ])('EXPLODE — %s', async (_, c341, c344, want) => {
    const h = setup((doc) => put(doc, mleader('M1', c341, c344)));
    // 기대값은 그리기가 그리는 블록과 같다
    expect(drawnBlock(h.doc, c341, c344)).toEqual(want);
    const made = await explode(h, 'M1');
    expect(inserts(made)).toEqual(want);
    // 블록 참조는 모두 있는 블록을 가리킨다
    expect(inserts(made).filter((b) => !h.doc.blocks.has(tableKey(b)))).toEqual([]);
  });
});

describe('579차: 다중 지시선 분해의 화살촉 블록', () => {
  it('가드 — 화살촉 블록 핸들 R9(사용자 블록 R): 블록 참조 R', async () => {
    const h = setup((doc) => put(doc, mleader('M1', undefined, undefined, 'R9')));
    expect(inserts(await explode(h, 'M1'))).toEqual(['R']);
  });

  it('화살촉 블록 핸들이 정의 없는 레코드 _DOT(D7): 그리기처럼 기본 화살촉(화살촉 핸들 없음과 같은 객체)', async () => {
    const h = setup((doc) => {
      put(doc, mleader('M1', undefined, undefined, 'D7'));
      put(doc, mleader('M2', undefined, undefined, undefined));
    });
    // 그리기는 정의 없는 레코드를 풀지 않는다(이름 '' — 기본 화살촉)
    expect(recordBlockMap(h.doc).get('D7')).toBeUndefined();
    const ghost = await explode(h, 'M1');
    const plain = await explode(h, 'M2');
    expect(kinds(ghost)).toBe(kinds(plain));
  });
});
