// @vitest-environment jsdom
/**
 * 578차: 표를 대칭(원본 지우기)하면 새 그림 블록(*T)이 옛 블록 이름을 물려받는다(74차 `inheritTableBlocks`). 옛 블록을 다른 객체가
 * 쓰면 새 이름을 그대로 두는데, 다중 지시선(MLEADER)이 쓰는지는 블록 레코드 표 핸들로만 견줬다.
 * - 그리기(build.ts `blockByRecord`)·555차 소거·556차 WBLOCK은 블록 정의의 레코드 핸들(R2 꼴)을 넣고 블록 레코드 표 핸들(R9 꼴)이
 *   덮는 지도(`recordBlockMap`·`mleaderBlockRefs`)로 그 블록을 찾는다.
 * - 정의 레코드 핸들로 옛 *T 블록을 그리는 다중 지시선(내용·화살촉)이나 그 블록을 가리키는 다중 지시선 스타일이 있으면, 새 블록이 옛 이름을
 *   물려받아 옛 정의가 바뀐 표 그림으로 바뀌고(정의 레코드 핸들은 표 핸들로 바뀜) 그 다중 지시선이 그리던 블록이 사라진다.
 * - 세는 길: 진짜 App(mlwblock556 틀 — 가짜 보기·명령행·엔진·글꼴, jsdom). 표는 inplace27 꼴로 짓고, 실제 시작 길(editor.ts)처럼
 *   registerModifyCommands로 MIRROR를 등록해 표를 미리 고른 뒤(PICKFIRST) 물음에 답한다.
 * - 가드: 다중 지시선 없음·표 핸들로 가리킴은 물려받기 판단이 전과 같다. 겹침(정의 레코드 핸들 = 다른 블록 Q의 표 핸들)은 그리기처럼 Q를
 *   그리므로 *T는 쓰이지 않음 — 전처럼 물려받는다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, CadDocument, Entity, InsertEntity, LineEntity, MLeaderEntity, MLeaderStyleObject, MTextEntity, TableEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerModifyCommands } from '../../src/app/modify';
import { createTable, setText } from '../../src/edit/table/model';
import { defaultTableStyle } from '../../src/edit/table/style';
import { addTableOps, saveTableStyleOps } from '../../src/edit/table/ops';
import { explodeEntity } from '../../src/edit/geom/explode';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
afterEach(() => document.body.replaceChildren());

const P = (x: number, y: number, z = 0) => ({ x, y, z });

/** 표 그림 블록 정의의 레코드 핸들(블록 레코드 표 핸들과 따로 — 읽은 도면의 R2 · R9 꼴) */
const DEF_REC = 'AB12';

function put(doc: CadDocument, e: Entity): void {
  doc.blocks.get(MODEL_SPACE)!.entities.push(e);
  doc.entityIndex.set(e.handle, e);
}

/** 모형 공간의 다중 지시선 — 내용 블록 핸들(객체 344·내용 341 같음)과 화살촉 블록 핸들(mlwblock556 꼴) */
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

/** 내용 유형 블록인 다중 지시선 스타일(현재 스타일 아님 — mlwblock556 꼴) */
function addStyle(doc: CadDocument, blockHandle: string): void {
  const s = {
    type: 'MLEADERSTYLE',
    handle: 'S578',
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
}

/** 선 하나인 블록 Q — 블록 정의의 레코드 핸들과 블록 레코드 표 핸들을 따로(mlwblock556 addBlock 꼴) */
function addBlock(doc: CadDocument, name: string, recordHandle: string, tableHandle: string): void {
  const line = { ...entityDefaults(), type: 'LINE', handle: `${name}L578`, owner: recordHandle, start: P(0, -2), end: P(30, 2) } as LineEntity;
  const def: BlockDef = { name, handle: `${name}1578`, recordHandle, basePoint: P(0, 0), flags: 0, entities: [line] };
  doc.blocks.set(tableKey(name), def);
  doc.blockRecords.set(tableKey(name), { name, handle: tableHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true });
}

/** 다중 지시선이 옛 표 그림 블록을 가리키는 꼴 */
type Ref = 'none' | 'contentTable' | 'contentDef' | 'arrowDef' | 'styleDef' | 'styleTable' | 'overlap';

/** 진짜 App — 2열 표 하나(삽입점 (10, 0)), 그림 블록 정의의 레코드 핸들 DEF_REC, ref대로 다중 지시선 M1·스타일 */
function setup(ref: Ref) {
  const h = makeApp();
  registerModifyCommands(h.app);
  const nh = () => h.st.session.newHandle();
  const ts = defaultTableStyle(true, 'S1');
  const saved = saveTableStyleOps(h.doc, nh, ts);
  h.st.session.commit({ label: 'TABLESTYLE', ops: saved.ops });
  let t = createTable({ cols: 2, colWidth: 40, dataRows: 2, rowLines: 1, first: 'title', second: 'header' }, ts);
  t = setText(t, 2, 0, '가');
  const added = addTableOps(h.doc, nh, { space: MODEL_SPACE, data: t, style: ts, styleHandle: saved.handle, insert: P(10, 0), props: entityDefaults() });
  h.st.session.commit({ label: 'TABLE', ops: added.ops });
  const table = added.table.handle;
  const tb = () => h.doc.entityIndex.get(table) as TableEntity;
  const old = tb().block;
  h.doc.blocks.get(tableKey(old))!.recordHandle = DEF_REC;
  const tableHandle = h.doc.blockRecords.get(tableKey(old))!.handle;
  if (ref === 'contentTable') put(h.doc, mleader('M1', tableHandle));
  if (ref === 'contentDef') put(h.doc, mleader('M1', DEF_REC));
  if (ref === 'arrowDef') put(h.doc, mleader('M1', undefined, DEF_REC));
  if (ref === 'styleDef') addStyle(h.doc, DEF_REC);
  if (ref === 'styleTable') addStyle(h.doc, tableHandle);
  if (ref === 'overlap') {
    // Q의 블록 레코드 표 핸들 = *T 정의의 레코드 핸들 — 그리기 지도는 표 핸들이 덮어 Q를 그린다
    addBlock(h.doc, 'Q', 'Q578', DEF_REC);
    put(h.doc, mleader('M1', DEF_REC));
  }
  return { h, table, tb, old };
}

/** 그 블록의 문자 위치(x) */
function textX(doc: CadDocument, name: string): number[] {
  return doc.blocks
    .get(tableKey(name))!
    .entities.filter((e): e is MTextEntity => e.type === 'MTEXT')
    .map((e) => Math.round(e.insert.x * 1000) / 1000);
}

/** 모형 공간의 다중 지시선을 분해(그리기 build.ts mleader와 같은 차례)한 블록 참조의 블록 이름(없으면 null) */
function drawnIn(doc: CadDocument, handle: string): string | null {
  const e = doc.blocks.get(MODEL_SPACE)!.entities.find((x) => x.handle === handle)!;
  const ins = (explodeEntity(e, doc, true).add ?? []).find((x): x is InsertEntity => x.type === 'INSERT');
  return ins ? ins.block : null;
}

/** 그 물음이 뜨면(입력 요청이 있고 글이 맞으면) 답한다(mlwblock556 꼴) */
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

/** 표를 미리 고르고 MIRROR — 대칭선 (0,0)~(0,10), 원본 지우기 */
async function mirror(h: RealApp, table: string): Promise<void> {
  h.st.selection.add(table);
  const run = h.app.run('MIRROR');
  await answer(h, /^대칭선의 첫 번째 점/, '0,0');
  await answer(h, /^대칭선의 두 번째 점/, '0,10');
  await answer(h, /^원본 객체를 지우시겠습니까/, 'Y');
  await run;
}

describe('578차: 표 대칭 뒤 그림 블록 이름 물려받기와 다중 지시선', () => {
  it.each<[string, Ref, boolean, 'old' | 'Q' | null]>([
    ['가드 — 다중 지시선 없음: 물려받음', 'none', true, null],
    ['가드 — 내용 블록 핸들이 블록 레코드 표 핸들: 옛 블록을 남김', 'contentTable', false, 'old'],
    ['내용 블록 핸들이 블록 정의의 레코드 핸들(표 핸들과 다름): 옛 블록을 남김', 'contentDef', false, 'old'],
    ['화살촉 블록 핸들이 블록 정의의 레코드 핸들: 옛 블록을 남김', 'arrowDef', false, null],
    ['다중 지시선 스타일 블록 핸들이 블록 정의의 레코드 핸들: 옛 블록을 남김', 'styleDef', false, null],
    ['다중 지시선 스타일 블록 핸들이 블록 레코드 표 핸들: 옛 블록을 남김', 'styleTable', false, null],
    ['가드 — 겹침(정의 레코드 핸들 = Q의 표 핸들): 그리기는 Q, *T는 물려받음', 'overlap', true, 'Q'],
  ])('MIRROR 원본 지우기 — %s', async (_, ref, inherits, drawn) => {
    const { h, table, tb, old } = setup(ref);
    const x0 = textX(h.doc, old);
    const blocks = h.doc.blocks.size;
    if (drawn) expect(drawnIn(h.doc, 'M1')).toBe(drawn === 'old' ? old : drawn);
    await mirror(h, table);
    // 다중 지시선이 그리는 블록은 대칭 전과 같다(사용자에게 보이는 그림 — 먼저 단언)
    if (drawn) expect(drawnIn(h.doc, 'M1')).toBe(drawn === 'old' ? old : drawn);
    // 표 그림은 대칭으로 바뀜
    expect(textX(h.doc, tb().block)).not.toEqual(x0);
    expect(tableKey(tb().block) === tableKey(old)).toBe(inherits);
    if (!inherits) {
      // 옛 블록 정의는 그대로(문자 위치·정의의 레코드 핸들), 새 블록이 하나 늘어남
      expect([textX(h.doc, old), h.doc.blocks.get(tableKey(old))!.recordHandle, h.doc.blocks.size]).toEqual([x0, DEF_REC, blocks + 1]);
    } else expect(h.doc.blocks.size).toBe(blocks);
  });

  it('내용 블록 핸들이 블록 정의의 레코드 핸들 — 명령 취소로 표가 옛 블록으로 돌아오고 다중 지시선은 그대로 옛 블록을 그린다', async () => {
    const { h, table, tb, old } = setup('contentDef');
    const x0 = textX(h.doc, old);
    await mirror(h, table);
    h.st.session.undo();
    expect([tb().block, textX(h.doc, old), drawnIn(h.doc, 'M1')]).toEqual([old, x0, old]);
  });
});
