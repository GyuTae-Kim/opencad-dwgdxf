/**
 * 553차: 블록 내용 다중 지시선(MLEADER)의 블록 핸들 — 내용 핸들(341)이 블록 표에 없고 객체 핸들(344)은 있을 때
 * 지시선 추가(MLEADEREDIT)·수집(MLEADERCOLLECT)이 그린 블록과 같은 블록을 보는지 센다.
 * - 그리기(build.ts mleader)·분해(explode.ts)는 내용 핸들 → 객체 핸들 가운데 블록 표에 있는 첫 핸들로 찾는다
 *   (블록 정의의 레코드 핸들과 블록 레코드 표 핸들 모두로). 두 명령은 `내용 ?? 객체`로, 내용 핸들이 있기만 하면 그것만
 *   (블록 정의의 레코드 핸들로만) 봤다 — 지시선 추가는 내용 폭을 0으로 셈해 새 지시선이 블록 안쪽 끝에 붙었고,
 *   수집은 「블록 정의를 찾을 수 없는 다중 지시선이 있습니다」로 그쳤다.
 * - 그린 블록: 분해(`explodeEntity` — 그리기와 같은 차례)가 낸 블록 참조의 블록 이름과 오른쪽 끝.
 * - 가드: 두 핸들 모두 표에 없으면 그리기도 블록이 없다 — 지시선 추가는 기준점에, 수집은 전처럼 오류로 그대로.
 * - 진짜 App(textstr541과 같은 틀 — 가짜 보기·명령행·엔진·글꼴, 클릭 고르기는 FakePicker 하위 클래스).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BlockDef, CadDocument, Entity, InsertEntity, LineEntity, MLeaderEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerAnnot2Leader } from '../../src/app/annot2-leader';
import { explodeEntity } from '../../src/edit/geom/explode';
import { boundsOf } from '../../src/edit/geom/query';
import { browserGlobals } from '../polish/fakes';
import { type RealApp, makeApp, settle } from '../polish/real-app';
import { FakePicker } from '../direct/fakes';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

beforeAll(() => {
  const g = browserGlobals();
  vi.stubGlobal('window', g.window);
  vi.stubGlobal('document', g.document);
});
afterAll(() => vi.unstubAllGlobals());

const P = (x: number, y: number, z = 0) => ({ x, y, z });
const ev = () => ({ pointerType: 'mouse', shiftKey: false, ctrlKey: false, metaKey: false, clientX: 0, clientY: 0 }) as PointerEvent;

/** 블록 표에 없는 핸들 둘 */
const LOST = 'FFFF1';
const LOST2 = 'FFFF2';

/** FakePicker는 다중 지시선 모양을 모른다 — 지시선 선분(첫 꼭짓점 → 마지막 지시선 점)을 돌려준다 */
class MlPicker extends FakePicker {
  override geometry(hd: string): ReturnType<FakePicker['geometry']> {
    const e = this.entity(hd);
    if (e?.type !== 'MULTILEADER') return super.geometry(hd);
    const segs: number[] = [];
    for (const l of e.context.leaders)
      for (const ln of l.lines) {
        const v = ln.vertices[0]!;
        const q = l.lastLeaderPoint!;
        segs.push(v.x, v.y, q.x, q.y);
      }
    return { segs };
  }
}

/** 선 (0,−2)~(w,2) 하나인 블록 — 블록 정의의 레코드 핸들과 블록 레코드 표 핸들을 따로 */
function addBlock(doc: CadDocument, name: string, recordHandle: string, tableHandle: string, w: number): void {
  const line = { ...entityDefaults(), type: 'LINE', handle: `${name}L`, owner: recordHandle, start: P(0, -2), end: P(w, 2) } as LineEntity;
  const def: BlockDef = { name, handle: `${name}1`, recordHandle, basePoint: P(0, 0), flags: 0, entities: [line] };
  doc.blocks.set(tableKey(name), def);
  doc.blockRecords.set(tableKey(name), { name, handle: tableHandle, flags: 0, insertUnits: 0, explodable: true, scalable: true });
}

/** 모형 공간에 객체 하나를 넣는다(textstr541과 같은 꼴) */
function add(doc: CadDocument, e: Entity): void {
  const ms = doc.blocks.get(MODEL_SPACE)!;
  const x = { ...e, owner: ms.recordHandle } as Entity;
  ms.entities.push(x);
  doc.entityIndex.set(x.handle, x);
}

/** 블록 내용 다중 지시선 — 기준점 (x0, 0), 왼쪽 지시선 (x0−10,−10) → (x0−2, 0) → 갈고리 2, 내용 핸들·객체 핸들을 따로 */
const mleader = (handle: string, content: string | undefined, obj: string | undefined, x0: number): MLeaderEntity =>
  ({
    ...entityDefaults(),
    type: 'MULTILEADER',
    handle,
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
    blockHandle: obj,
    blockColor: { aci: 0 },
    blockScale: P(1, 1, 1),
    blockRotation: 0,
    blockConnection: 0,
    scale: 1,
    context: {
      scale: 1,
      contentBase: P(x0, 0),
      textHeight: 2.5,
      arrowSize: 1,
      landingGap: 0,
      leaders: [{ lastLeaderPoint: P(x0 - 2, 0), doglegVector: P(1, 0), doglegLength: 2, hasLastPoint: true, hasDogleg: true, lines: [{ vertices: [P(x0 - 10, -10)], index: 0 }], index: 0, attachmentDirection: 0 }],
      block: { blockHandle: content, location: P(x0, 0), normal: P(0, 0, 1), scale: P(1, 1, 1), rotation: 0, color: { aci: 0 } },
      basePoint: P(x0, 0),
      baseDirection: P(1, 0),
      baseVertical: P(0, 1),
      normal: P(0, 0, 1),
    },
  }) as unknown as MLeaderEntity;

/** 진짜 App — 블록 B(정의·레코드 표 핸들 B2, 폭 10)와 R(정의 R2 · 레코드 표 R9, 폭 16), 다중 지시선은 fill로 */
function setup(fill: (doc: CadDocument) => void): RealApp {
  const h = makeApp((doc) => {
    addBlock(doc, 'B', 'B2', 'B2', 10);
    addBlock(doc, 'R', 'R2', 'R9', 16);
    fill(doc);
  });
  registerAnnot2Leader(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const picker = new MlPicker(h.doc);
  (h.app as unknown as { picker: () => unknown }).picker = () => picker;
  (h.app as unknown as { pickerFor: () => unknown }).pickerFor = () => picker;
  return h;
}

/** 그린 블록 — 분해(그리기 build.ts mleader와 같은 차례)가 낸 블록 참조의 블록 이름과 오른쪽 끝(없으면 null) */
function drawnBlock(h: RealApp, handle: string): { name: string; maxX: number } | null {
  const e = h.doc.entityIndex.get(handle)!;
  const ins = (explodeEntity(e, h.doc, true).add ?? []).find((x): x is InsertEntity => x.type === 'INSERT');
  if (!ins) return null;
  return { name: ins.block, maxX: boundsOf([ins], h.doc)!.maxX };
}

/** MLEADEREDIT 지시선 추가 — 첫 지시선 (−6,−5)을 눌러 고르고, 반대쪽 화살촉 (50,−10) → Enter. 새(오른쪽) 지시선의 마지막 점 x */
async function addLeader(h: RealApp, handle: string): Promise<number | undefined> {
  void h.app.run('MLEADEREDIT');
  await settle();
  const p = { x: -6, y: -5 };
  h.view.events.move!(p, p, ev());
  h.view.events.click!(p, p, ev());
  await settle();
  for (const t of ['50,-10', '']) {
    h.app.submitInput(t);
    await settle();
  }
  const after = h.doc.entityIndex.get(handle) as MLeaderEntity;
  return after.context.leaders.find((l) => (l.doglegVector?.x ?? 0) < 0)?.lastLeaderPoint?.x;
}

/** MLEADERCOLLECT — M1·M2를 미리 고르고 (100,100)에 수평 배치. 새 블록의 블록 참조 이름(새 블록이 없으면 null) */
async function collect(h: RealApp): Promise<string[] | null> {
  h.app.setSelection(['M1', 'M2']);
  void h.app.run('MLEADERCOLLECT');
  await settle();
  h.app.submitInput('100,100');
  await settle();
  const def = h.doc.blocks.get(tableKey('MLEADER_COLLECT_1'));
  return def ? def.entities.map((i) => (i as InsertEntity).block) : null;
}

describe('553차: MLEADEREDIT 지시선 추가 — 새 지시선이 그린 블록의 바깥 끝에 붙음', () => {
  it.each<[string, string | undefined, string | undefined, string, number]>([
    ['대조 — 내용 핸들 B', 'B2', undefined, 'B', 10],
    ['내용 핸들 표에 없음 · 객체 핸들 B', LOST, 'B2', 'B', 10],
    ['내용 핸들 없음 · 객체 핸들 B', undefined, 'B2', 'B', 10],
    ['내용 핸들이 블록 레코드 표 핸들(블록 정의의 레코드 핸들과 다름) — R', 'R9', undefined, 'R', 16],
  ])('%s — 새 지시선 마지막 점 x = 그린 블록 오른쪽 끝 + 갈고리 2', async (_, content, obj, name, maxX) => {
    const h = setup((doc) => add(doc, mleader('M1', content, obj, 0)));
    expect(drawnBlock(h, 'M1')).toEqual({ name, maxX });
    expect(await addLeader(h, 'M1')).toBeCloseTo(maxX + 2, 9);
  });

  it('두 핸들 모두 표에 없음(가드) — 그리기도 블록 없음, 새 지시선은 기준점 + 갈고리 2', async () => {
    const h = setup((doc) => add(doc, mleader('M1', LOST, LOST2, 0)));
    expect(drawnBlock(h, 'M1')).toBeNull();
    expect(await addLeader(h, 'M1')).toBeCloseTo(2, 9);
  });
});

describe('553차: MLEADERCOLLECT — 그린 블록으로 모음', () => {
  it.each<[string, [string | undefined, string | undefined], [string | undefined, string | undefined], string[]]>([
    ['대조 — 둘 다 내용 핸들 B', ['B2', undefined], ['B2', undefined], ['B', 'B']],
    ['둘째가 내용 핸들 표에 없음 · 객체 핸들 B', ['B2', undefined], [LOST, 'B2'], ['B', 'B']],
    ['둘째가 내용 핸들 없음 · 객체 핸들 B', ['B2', undefined], [undefined, 'B2'], ['B', 'B']],
    ['둘째가 블록 레코드 표 핸들 R9', ['B2', undefined], ['R9', undefined], ['B', 'R']],
  ])('%s — 새 블록의 블록 참조 = 그린 블록', async (_, a, b, want) => {
    const h = setup((doc) => {
      add(doc, mleader('M1', a[0], a[1], 0));
      add(doc, mleader('M2', b[0], b[1], 40));
    });
    expect([drawnBlock(h, 'M1')?.name, drawnBlock(h, 'M2')?.name]).toEqual(want);
    expect(await collect(h)).toEqual(want);
    expect(h.doc.entityIndex.has('M2')).toBe(false);
  });

  it('둘째의 두 핸들 모두 표에 없음(가드) — 그리기도 블록 없음, 전처럼 모으지 않고 둘 다 그대로', async () => {
    const h = setup((doc) => {
      add(doc, mleader('M1', 'B2', undefined, 0));
      add(doc, mleader('M2', LOST, LOST2, 40));
    });
    expect(drawnBlock(h, 'M2')).toBeNull();
    expect(await collect(h)).toBeNull();
    expect(h.doc.entityIndex.has('M1') && h.doc.entityIndex.has('M2')).toBe(true);
  });
});
