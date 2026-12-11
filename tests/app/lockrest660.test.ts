// @vitest-environment jsdom
/**
 * 660차: 잠긴 도면층의 남은 길을 AutoCAD 원칙대로(사용자 결정 12-10 「오토캐드와 같은 방향으로」 — 659차 다음 후보 ⓐ~ⓓ).
 * 근거(도면층 잠금 도움말): 「When a layer is locked, none of the objects on that layer can be modified until you unlock the layer.」
 * VPLAYER 도움말은 잠금을 말하지 않고 옵션 뜻만 적는다(All 「Applies the changes in all viewports.」·Newfrz 「Creates new layers that are
 * frozen in all viewports.」) — 뷰포트 객체(동결 목록·축척)를 바꾸는 길이므로 잠금 원칙으로 거른다(AutoCAD 원칙 — 문장 없음).
 * - 틀림(고침): MVSETUP 뷰포트 축척(S)과 VPLAYER 동결의 전체(A)·현재 제외(X)·현재(C)·새 동결(N)이 잠긴 도면층 뷰포트를 바꿨다 —
 *   이제 659차 `pickViewports`(app/vpcmds.ts)와 같은 거르기(`unlockedOnly`)를 지난다.
 * - 틀림(고침): 구속 명령(AUTOCONSTRAIN·GCPARALLEL)이 새로 구속하는 잠긴 도면층 선을 움직였다 — 잠긴 객체를 움직이지 않는 객체로 보는
 *   `lockedInStore`(app/constraints-pick.ts)가 이미 구속 기록에 있는 객체만 셌다. 구속을 더할지 말지는 공식 문장이 없어(원칙끼리
 *   부딪침 — 결정 거리) 단언하지 않고, 잠긴 선의 모양만 센다.
 *   691차: 포럼 근거(AutoCAD 오류 「Object is on a locked layer and cannot be constrained」)로 리드가 정함 — 잠긴 선은 구속 고르기에서
 *   빠지고 알린다(lockconstrain691). 아래 두 꼴의 기대를 그 동작으로 바꿈.
 * - 같음(가드): 잠기지 않은 도면층이면 뷰포트 꼴이 모두 바꾼다 / 바꾸지 않는 길 — 해치 경계 고르기(-HATCH 객체 선택(S))·REFSET 더하기(A)·
 *   GROUP 구성원은 잠긴 도면층 객체를 그대로 받는다(객체 자리·도면층은 그대로).
 * 셈 틀: 659차 `lockvpdraw659`(진짜 App — 고르기 요청에 핸들로 답함·배치로 옮김), REFEDIT는 `refeditanon619`·`multitab380` 꼴.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BlockDef, BlockRecord, Entity, Layer } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerConstraintCommands } from '../../src/app/constraints';
import { registerDashHatchCommands } from '../../src/app/dashcmds-hatch';
import { registerFileLayoutCommands } from '../../src/app/filecmds-layout';
import { refEditSession, registerRefEditCommands } from '../../src/app/refedit';
import { layoutViewports } from '../../src/app/scene';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { registerViewportCommands } from '../../src/app/vpcmds';
import { circle, line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
// 참조 편집은 등록할 때 저장(save)을 감싼다 — 가짜 엔진에 save를 둠(refeditanon619 꼴 — 이 시험은 저장하지 않음)
vi.mock('../../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('../polish/fakes');
  class SaveEngine extends FakeEngine {
    async save() {
      return { data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 };
    }
  }
  return { ...(await orig<object>()), EngineClient: SaveEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
// 참조 편집 대화 상자: 첫 수준을 그 저장된 방식·설정 그대로 고름(multitab380 꼴)
vi.mock('../../src/app/refedit-ui', async (orig) => ({
  ...(await orig<object>()),
  refEditDialog: vi.fn(async (_levels: unknown, settings: unknown, mode: unknown) => ({ index: 0, mode, settings })),
}));

afterEach(() => {
  document.body.replaceChildren();
});

const LOCKED_NOTE = '잠긴 도면층의 객체 1개는 뺐습니다.';

/** 고르기 요청(select)에 준비한 핸들로 답함 */
const SEL = { sel: true } as const;
/** 객체 하나 고르기 요청(entity)에 그 핸들·누른 자리로 답함 */
interface Pick {
  ent: string;
  at: [number, number];
}
type Step = string | typeof SEL | Pick;

/** 도면층 L(locked면 잠금)을 만든 진짜 App */
function makeLockApp(locked: boolean): RealApp {
  const h = makeApp();
  registerViewportCommands(h.app);
  registerFileLayoutCommands(h.app, (c) => h.app.register(c));
  registerDashHatchCommands(h.app);
  registerUtil2SelectCommands(h.app);
  registerRefEditCommands(h.app);
  registerConstraintCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const base = h.doc.layers.get('0')!;
  const layer: Layer = { ...structuredClone(base), name: 'L', handle: h.st.session.newHandle(), locked };
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: 'L', before: null, after: layer }] });
  return h;
}

/** 객체 하나를 그 블록(공간)·도면층에 더함 */
function addOn(h: RealApp, key: string, e: Entity, layer: string): string {
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(key)!.recordHandle;
  e.layer = layer;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: key, entity: e }] });
  return e.handle;
}

/** 블록 정의 하나(refeditanon619 꼴 — 시험 준비) */
function defineBlock(h: RealApp, name: string, list: Entity[]): void {
  const s = h.st.session;
  const recH = s.newHandle();
  const entities = list.map((e) => {
    const c = structuredClone(e);
    c.handle = s.newHandle();
    c.owner = recH;
    return c;
  });
  const record: BlockRecord = { name, handle: recH, flags: 0, insertUnits: 0, explodable: true, scalable: true };
  const def: BlockDef = { name, handle: s.newHandle(), recordHandle: recH, basePoint: { x: 0, y: 0, z: 0 }, flags: 0, entities, endHandle: s.newHandle() };
  s.commit({
    label: 'TEST',
    ops: [
      { kind: 'blockRecord', key: tableKey(name), before: null, after: record },
      { kind: 'blockDef', key: tableKey(name), before: null, after: def },
    ],
  });
}

const insertAt = (block: string, x: number, y: number): Entity =>
  ({
    type: 'INSERT',
    ...entityDefaults(),
    handle: '',
    block,
    insert: { x, y, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    rotation: 0,
    columnCount: 1,
    rowCount: 1,
    columnSpacing: 0,
    rowSpacing: 0,
    attribs: [],
  }) as Entity;

/** 객체의 모양·도면층(반응자·확장 사전처럼 참조가 붙이는 칸은 셈 밖) */
const geom = (h: RealApp, hd: string): string => JSON.stringify(h.doc.entityIndex.get(hd) ?? null, (k, v) => (/reactor|xdict/i.test(k) ? undefined : v));

/** 첫 배치로 옮김 — 가짜 엔진은 배치 장면을 짓지 않으므로 모형 장면을 그 자리에 둠(lockvpdraw659 꼴 — 시험 준비, 셈 밖) */
async function toLayout(h: RealApp): Promise<string> {
  const st = h.st;
  const lay = st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).sort((x, y) => x.tabOrder - y.tabOrder)[0];
  expect(lay, '배치(시험 전제)').toBeTruthy();
  const key = tableKey(lay!.blockName);
  if (!st.scenes.has(MODEL_SPACE)) st.scenes.set(MODEL_SPACE, { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
  if (!st.scenes.has(key)) st.scenes.set(key, st.scenes.get(MODEL_SPACE)!);
  await h.app.setSpace(lay!.blockName);
  expect(st.onLayout, '배치로 옮김(시험 전제)').toBe(true);
  return key;
}

async function feed(h: RealApp, hs: string[], cmd: string, steps: Step[], arg?: string): Promise<void> {
  void h.app.run(cmd, arg);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) break;
    if (typeof s === 'string') h.app.submitInput(s);
    else {
      const req = (h.app as unknown as { request: { kind: string; resolve(r: unknown): void } | null }).request;
      if ('ent' in s) {
        expect(req?.kind).toBe('entity');
        req!.resolve({ handle: s.ent, point: { x: s.at[0], y: s.at[1] } });
      } else {
        expect(req?.kind).toBe('select');
        req!.resolve({ handles: hs });
      }
    }
    await settle();
  }
}

interface Case {
  name: string;
  cmd: string;
  steps: Step[];
  /** 뷰포트 안(MSPACE)에서 부름 — 현재(C) */
  inVp?: boolean;
  /** 이 명령이 만들 새 도면층(새 동결(N)) */
  newLayer?: string;
}

interface Count {
  changed: boolean;
  pending: boolean;
  made: boolean;
  out: string[];
}

/** 배치의 뷰포트 하나를 도면층 L로 옮기고 명령을 돌림 — 그 뷰포트 객체(동결 목록·축척)가 바뀌었는지 */
async function countVp(c: Case, locked: boolean): Promise<Count> {
  const h = makeLockApp(locked);
  const key = await toLayout(h);
  const st = h.st;
  if (!layoutViewports(st.doc, st.layoutFor(st.displaySpace)!).length) await feed(h, [], 'MVIEW', ['0,0', '100,100']);
  const vps = layoutViewports(st.doc, st.layoutFor(st.displaySpace)!);
  expect(vps.length, '배치의 뷰포트 하나(시험 전제)').toBe(1);
  const v0 = vps[0]!;
  st.session.commit({ label: 'TEST', ops: [{ kind: 'modify', block: key, before: v0, after: { ...v0, layer: 'L' } }] });
  const hd = v0.handle;
  if (c.inVp) {
    await feed(h, [], 'MSPACE', []);
    expect(st.msVp?.handle, '뷰포트 안(시험 전제)').toBe(hd);
  }
  const before = JSON.stringify(h.doc.entityIndex.get(hd));
  expect(before, '뷰포트가 도면층 L(시험 전제)').toContain('"layer":"L"');
  await feed(h, [hd], c.cmd, c.steps);
  const r = {
    changed: JSON.stringify(h.doc.entityIndex.get(hd)) !== before,
    pending: !!h.app.pendingInput,
    made: !!c.newLayer && h.doc.layers.has(tableKey(c.newLayer)),
    out: h.out().slice(-8),
  };
  console.log(`660 ${c.name} ${locked ? '잠김' : '풀림'}: ${JSON.stringify(r)}`);
  return r;
}

/** 잠금을 거르지 않던 뷰포트 길(고침) */
const VP_CASES: Case[] = [
  { name: 'MVSETUP 뷰포트 축척(S)', cmd: 'MVSETUP', steps: ['S', SEL, '1', '2', ''] },
  { name: 'VPLAYER 동결(F) 전체(A)', cmd: 'VPLAYER', steps: ['F', '0', 'A', ''] },
  { name: 'VPLAYER 동결(F) 현재 제외(X)', cmd: 'VPLAYER', steps: ['F', '0', 'X', ''] },
  { name: 'VPLAYER 동결(F) 현재(C)', cmd: 'VPLAYER', steps: ['F', '0', 'C', ''], inVp: true },
  { name: 'VPLAYER 새 동결(N)', cmd: 'VPLAYER', steps: ['N', 'NEWL660', ''], newLayer: 'NEWL660' },
];

describe('660차: 잠긴 도면층 뷰포트 — MVSETUP 축척(S)·VPLAYER 전체(A)·현재 제외(X)·현재(C)·새 동결(N)이 빼고 바꾸지 않음', () => {
  it.each(VP_CASES)('$name', async (c) => {
    const r = await countVp(c, true);
    expect(r.pending).toBe(false);
    expect(r.changed).toBe(false);
    expect(r.out.join('\n')).toContain(LOCKED_NOTE);
    // 새 동결(N)은 도면층은 만든다(도면층 표 — 뷰포트 객체가 아님)
    if (c.newLayer) expect(r.made).toBe(true);
  });
});

describe('660차: 잠기지 않은 도면층이면 그대로 바꿈(가드)', () => {
  it.each(VP_CASES)('$name 풀림', async (c) => {
    const r = await countVp(c, false);
    expect(r.pending).toBe(false);
    expect(r.changed).toBe(true);
    expect(r.out.join('\n')).not.toContain(LOCKED_NOTE);
    if (c.newLayer) expect(r.made).toBe(true);
  });
});

describe('660차: 구속 명령이 잠긴 도면층 선을 움직이지 않음(691차부터 잠긴 선은 구속 고르기에서 빠짐 — lockconstrain691)', () => {
  it('AUTOCONSTRAIN — 끝이 거의 맞닿은 잠긴 선·보통 선', async () => {
    const h = makeLockApp(true);
    const hd = addOn(h, MODEL_SPACE, line(0, 0, 10, 0), 'L');
    const other = addOn(h, MODEL_SPACE, line(10.001, 0.001, 20, 5), '0');
    const g = geom(h, hd);
    const g2 = geom(h, other);
    await feed(h, [hd, other], 'AUTOCONSTRAIN', [SEL]);
    const out = h.out().slice(-8).join('\n');
    console.log(`660 AUTOCONSTRAIN 잠김: ${JSON.stringify({ pending: !!h.app.pendingInput, lockedMoved: geom(h, hd) !== g, otherMoved: geom(h, other) !== g2, out })}`);
    expect(h.app.pendingInput).toBeFalsy();
    expect(out).toMatch(/\d+개의 구속조건을 \d+개의 객체에 적용함/);
    // 691차: 잠긴 선은 고른 모음에서 빠지고 알림(리드 결정 12-11 — AutoCAD 「Object is on a locked layer and cannot be constrained」)
    expect(out).toContain(LOCKED_NOTE);
    expect(geom(h, hd)).toBe(g);
  });

  it('GEOMCONSTRAINT 평행(PA) — 잠긴 선을 뒤에 고름(뒤에 고른 객체가 맞춰 움직이는 차례)', async () => {
    const h = makeLockApp(true);
    const hd = addOn(h, MODEL_SPACE, line(0, 0, 10, 0), 'L');
    const other = addOn(h, MODEL_SPACE, line(0, 10, 10, 13), '0');
    const g = geom(h, hd);
    const g2 = geom(h, other);
    // 691차: 잠긴 선은 고르기에서 빠지고 다시 물음 — Enter로 끝냄(전에는 받아 평행 구속을 더하고 보통 선을 돌렸다)
    await feed(h, [], 'GEOMCONSTRAINT', ['PA', { ent: other, at: [5, 11.5] }, { ent: hd, at: [5, 0] }, '']);
    const out = h.out().slice(-8).join('\n');
    console.log(`660 GEOMCONSTRAINT PA 잠김: ${JSON.stringify({ pending: !!h.app.pendingInput, lockedMoved: geom(h, hd) !== g, otherMoved: geom(h, other) !== g2, out })}`);
    expect(h.app.pendingInput).toBeFalsy();
    expect(out).toContain(LOCKED_NOTE);
    expect(geom(h, hd)).toBe(g);
    expect(geom(h, other)).toBe(g2);
  });
});

describe('660차: 바꾸지 않는 길은 잠긴 도면층 객체를 그대로 받음(가드 — 꼴마다 하나)', () => {
  it('해치 경계 고르기(-HATCH 객체 선택(S)) — 잠긴 도면층 원을 경계로 해치를 만듦', async () => {
    const h = makeLockApp(true);
    const hd = addOn(h, MODEL_SPACE, circle(50, 50, 20), 'L');
    const g = geom(h, hd);
    const hatches = (): number => h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'HATCH').length;
    const n0 = hatches();
    await feed(h, [hd], '-HATCH', ['S', SEL, '']);
    const out = h.out().slice(-8).join('\n');
    console.log(`660 -HATCH S 잠김: ${JSON.stringify({ hatches: hatches() - n0, pending: !!h.app.pendingInput, out })}`);
    expect(h.app.pendingInput).toBeFalsy();
    expect(hatches() - n0).toBe(1);
    expect(out).not.toContain(LOCKED_NOTE);
    expect(geom(h, hd)).toBe(g);
  });

  it('REFSET 더하기(A) — 잠긴 도면층 객체도 작업 세트에 넣음', async () => {
    const h = makeLockApp(true);
    // 참조 편집 띠는 보기 요소에 붙는다 — 가짜 보기에 진짜 DOM 요소를 준다(refeditanon619 꼴)
    (h.app.view as unknown as { el: HTMLElement }).el = document.body.appendChild(document.createElement('div'));
    defineBlock(h, 'B660', [line(0, 0, 5, 0)]);
    const ins = addOn(h, MODEL_SPACE, insertAt('B660', 0, 0), '0');
    const hd = addOn(h, MODEL_SPACE, line(20, 0, 30, 0), 'L');
    const g = geom(h, hd);
    void h.app.run('REFEDIT', `${ins}@0,0`);
    await settle();
    expect(refEditSession(h.st), '참조 편집 중(시험 전제)').not.toBeNull();
    await feed(h, [hd], 'REFSET', ['A', SEL]);
    const out = h.out().slice(-8).join('\n');
    console.log(`660 REFSET A 잠김: ${JSON.stringify({ pending: !!h.app.pendingInput, out })}`);
    expect(h.app.pendingInput).toBeFalsy();
    expect(out).toContain('1개 항목이 작업 세트에 추가되었습니다.');
    expect(out).not.toContain(LOCKED_NOTE);
    expect(geom(h, hd)).toBe(g);
    // 정리: REFCLOSE 취소(D)는 확인 대화 상자를 띄운다 — 「확인」을 누름
    await feed(h, [], 'REFCLOSE', [], 'D');
    const ok = [...document.querySelectorAll('button')].find((b) => b.textContent === '확인');
    expect(ok, '취소 확인 단추(시험 정리)').toBeTruthy();
    ok!.click();
    await settle();
    expect(refEditSession(h.st), '참조 편집 닫음(시험 정리)').toBeNull();
  });

  it('GROUP 구성원 — 잠긴 도면층 객체로 그룹을 만듦', async () => {
    const h = makeLockApp(true);
    const hd = addOn(h, MODEL_SPACE, line(0, 0, 10, 0), 'L');
    const g = geom(h, hd);
    await feed(h, [hd], 'GROUP', [SEL]);
    const out = h.out().slice(-8).join('\n');
    console.log(`660 GROUP 잠김: ${JSON.stringify({ pending: !!h.app.pendingInput, out })}`);
    expect(h.app.pendingInput).toBeFalsy();
    expect(out).toContain('그룹이 작성되었습니다(객체 1개).');
    expect(out).not.toContain(LOCKED_NOTE);
    expect(geom(h, hd)).toBe(g);
  });
});
