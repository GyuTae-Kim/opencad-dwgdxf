// @vitest-environment jsdom
/**
 * 653차: 주석 객체 복사본의 원본 찾기(`app/annoscale-core.ts` `findCopySource`)가 쓰는 고르기 모음(`pool` — 이전 선택 + 지금 고름)이
 * 공간을 거르는지(651차 다음 후보 ① — 652차 코드 셈 「복사본과 같은 공간 블록만 봄」을 진짜 App으로 셈).
 * 복사는 확장 사전을 떼어 내므로(복사본에는 축척 표현 레코드가 없음) 확정 고리가 모음에서 종류·내용이 같은 주석 객체를 찾아 그 레코드를
 * 복사본에 옮긴다. 객체 선택 물음이 있는 명령(COPY)은 이전 선택을 그 명령이 고른 것으로 갈음하지만, 그립 복사(GRIPEDIT 복사(C))는
 * 물음 없이 고른 것만 써서 이전 선택이 다른 공간(배치에서 고른 종이 공간 문자)으로 남는다 — 모음의 맨 앞.
 * AutoLISP `ssget` 도움말 「… when the selection set is used in an operation, ssget filters out objects from the space not currently in
 * effect」(651·652차 근거)처럼 다른 공간 객체는 원본이 못 된다.
 * - 셈(진짜 App): ① 배치에서 고른 종이 문자(축척 하나)가 이전 선택 → 모형 문자(축척 둘)를 그립 복사 ② 거꾸로(모형에서 고른 뒤 배치에서
 *   그립 복사) ③ 대조 — 이전 선택 없음 ④ 대조 — COPY 명령 ⑤ 같은 공간 — 모형에서 고른 같은 내용 다른 문자(축척 하나)가 이전 선택
 * - 셈 결과: ①~④는 고치기 전에도 같음(공간 거르기 — 가드). ⑤는 틀림(고침) — 모음이 이전 선택을 지금 고른 것보다 앞에 둬, 그립 복사본이
 *   복사하지 않은 같은 내용 문자의 축척 하나를 받았다. 이제 지금 고른 것이 먼저(COPY는 물음이 이전 선택을 고른 것으로 갈음해 같음 — ④).
 * - 세는 길: 644차 lockanno644(진짜 App·주석 문자 차림·GRIPEDIT 핫 그립) + 651차 lispssget651(`switchTo` — 진짜 `App.setSpace`)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { registerModifyCommands } from '../../src/app/modify';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { envFor } from '../../src/app/annoscale-core';
import { annoState, makeAnnotative } from '../../src/edit/annoscale';
import { addScales } from '../../src/edit/annoscale/edit';
import type { EditOp } from '../../src/edit/session';
import { text } from '../annoscale/helpers';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

/** 편집 결과를 확정(작업 + 객체 바뀜) — 그 공간 블록에서 */
function put(h: RealApp, key: string, before: Entity, r: { entity: Entity; ops: EditOp[] }): void {
  const ops: EditOp[] = [...r.ops];
  if (r.entity !== before) ops.push({ kind: 'modify', block: key, before, after: r.entity });
  h.st.session.commit({ label: 'TEST', ops });
}

/** 축척 표현 레코드 수 */
const recs = (h: RealApp, hd: string): number => annoState(h.doc, h.doc.entityIndex.get(hd)!)?.records.length ?? 0;

/** 그 공간(블록 키)에 주석 문자 「ABC」(높이 2.5, 첫 축척이 지금 표현)를 더하고 핸들 */
function annoText(h: RealApp, key: string, y: number, scales: string[]): string {
  const e = text(0, y, 2.5);
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(key)!.recordHandle;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: key, entity: e }] });
  let cur = h.doc.entityIndex.get(e.handle)!;
  put(h, key, cur, makeAnnotative(envFor(h.st), cur, scales[0]!));
  if (scales.length > 1) {
    cur = h.doc.entityIndex.get(e.handle)!;
    put(h, key, cur, addScales(envFor(h.st), cur, scales.slice(1)));
  }
  expect(recs(h, e.handle), '축척 표현 수(시험 전제)').toBe(scales.length);
  return e.handle;
}

interface Drawing {
  h: RealApp;
  /** 모형·첫 배치 공간의 블록 이름 */
  model: string;
  paper: string;
  /** 모형 문자(축척 1:1·1:2)·배치 문자(1:1)·모형의 같은 내용 다른 문자(1:1 — ⑤) */
  m: string;
  p: string;
  twin: string;
}

function setup(): Drawing {
  const h = makeApp();
  registerCommands(h.app);
  registerModifyCommands(h.app);
  registerUtil2SelectCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const model = h.st.layouts.find((l) => tableKey(l.blockName) === MODEL_SPACE)!.blockName;
  const lay = h.st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).sort((x, y) => x.tabOrder - y.tabOrder)[0];
  expect(lay, '배치(시험 전제)').toBeTruthy();
  const paper = lay!.blockName;
  const m = annoText(h, MODEL_SPACE, 0, ['1:1', '1:2']);
  const p = annoText(h, tableKey(paper), 0, ['1:1']);
  const twin = annoText(h, MODEL_SPACE, 20, ['1:1']);
  // 확정 고리(installAnnoHooks)는 차림 뒤에 — 차림 편집을 고리가 바꾸지 않게(644차 꼴)
  registerAnnoScaleCommands(h.app);
  return { h, model, paper, m, p, twin };
}

/** 진짜 `App.setSpace`로 공간을 바꿈 — 가짜 엔진이라 범위만 든 장면을 잠깐 두고 바꾼 뒤 지움(651차 꼴 — 시험 준비) */
async function switchTo(h: RealApp, space: string): Promise<void> {
  const st = h.st;
  const key = tableKey(space);
  const added = [MODEL_SPACE, key].filter((k) => !st.scenes.has(k));
  for (const k of added) st.scenes.set(k, { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
  await h.app.setSpace(space);
  await settle();
  for (const k of added) st.scenes.delete(k);
  expect(st.space, '공간 바꿈(시험 전제)').toBe(key);
}

/** 명령을 띄우고 단계를 차례로(글은 치고, 핸들 목록은 고르기 요청에 답함) 준 뒤 명령이 끝났는지 본다 */
async function feed(h: RealApp, cmd: string, steps: (string | string[])[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) break;
    if (typeof s === 'string') h.app.submitInput(s);
    else {
      const req = (h.app as unknown as { request: { kind: string; resolve(r: unknown): void } | null }).request;
      expect(req?.kind, '고르기 요청').toBe('select');
      req!.resolve({ handles: s });
    }
    await settle();
  }
  expect(h.app.pendingInput, `${cmd} 끝남`).toBeFalsy();
}

/** SELECT로 그 객체를 이전 선택으로 남기고 고른 것은 푼다 */
async function leavePrevious(h: RealApp, hd: string): Promise<void> {
  h.app.setSelection([hd]);
  await feed(h, 'SELECT', []);
  h.app.setSelection([]);
  expect(h.app.lastSelection, '이전 선택(시험 전제)').toEqual([hd]);
}

/** 그 문자를 고르고 삽입점 그립(0,y)으로 그립 편집 → 이동(MO) → 복사(C) → 100,y → 끝(X) */
async function gripCopy(h: RealApp, hd: string): Promise<void> {
  h.app.setSelection([hd]);
  const at = { x: 0, y: (h.doc.entityIndex.get(hd) as TextEntity).insert.y };
  (h.app as unknown as { hotGrip: unknown }).hotGrip = { point: at, items: [{ handle: hd, id: 'insert', point: at }] };
  await feed(h, 'GRIPEDIT', ['MO', 'C', `100,${at.y}`, 'X']);
}

/** 그 공간에서 x = 100에 생긴 복사본 문자 핸들 */
const copies = (h: RealApp, space: string): string[] =>
  (h.doc.blocks.get(tableKey(space))?.entities ?? []).filter((e) => e.type === 'TEXT' && Math.abs((e as TextEntity).insert.x - 100) < 1e-9).map((e) => e.handle);

/** 복사본 하나의 축척 표현 수 — 셈 글을 남김 */
function copyRecs(d: Drawing, space: string, tag: string): number {
  const c = copies(d.h, space);
  const r = { copies: c.length, recs: c.map((x) => recs(d.h, x)), source: { m: recs(d.h, d.m), p: recs(d.h, d.p), twin: recs(d.h, d.twin) } };
  console.log(`653 ${tag} ${JSON.stringify(r)}`);
  expect(c, '복사본 하나').toHaveLength(1);
  return r.recs[0]!;
}

describe('653차: 주석 복사본의 원본 — 지금 고른 것이 먼저, 다른 공간의 이전 선택은 원본이 못 됨', () => {
  it('① 배치에서 고른 종이 문자가 이전 선택 → 모형 문자를 그립 복사하면 모형 원본의 축척 둘', async () => {
    const d = setup();
    await switchTo(d.h, d.paper);
    await leavePrevious(d.h, d.p);
    await switchTo(d.h, d.model);
    await gripCopy(d.h, d.m);
    expect(copyRecs(d, d.model, '①'), '원본 = 모형 문자(1:1·1:2)').toBe(2);
  });

  it('② 모형에서 고른 모형 문자가 이전 선택 → 배치 문자를 그립 복사하면 배치 원본의 축척 하나', async () => {
    const d = setup();
    await leavePrevious(d.h, d.m);
    await switchTo(d.h, d.paper);
    await gripCopy(d.h, d.p);
    expect(copyRecs(d, d.paper, '②'), '원본 = 배치 문자(1:1)').toBe(1);
  });

  it('③ 대조 — 이전 선택 없이 모형 문자를 그립 복사하면 축척 둘', async () => {
    const d = setup();
    expect(d.h.app.lastSelection, '이전 선택 없음(시험 전제)').toEqual([]);
    await gripCopy(d.h, d.m);
    expect(copyRecs(d, d.model, '③')).toBe(2);
  });

  it('④ 대조 — 배치에서 고른 뒤 모형에서 COPY 명령으로 모형 문자를 복사하면 축척 둘', async () => {
    const d = setup();
    await switchTo(d.h, d.paper);
    await leavePrevious(d.h, d.p);
    await switchTo(d.h, d.model);
    await feed(d.h, 'COPY', [[d.m], '0,0', '100,0', '']);
    expect(copyRecs(d, d.model, '④')).toBe(2);
  });

  it('⑤ 같은 공간 — 모형에서 고른 같은 내용 다른 문자(축척 하나)가 이전 선택 → 모형 문자를 그립 복사하면 그 원본의 축척 둘', async () => {
    const d = setup();
    await leavePrevious(d.h, d.twin);
    await gripCopy(d.h, d.m);
    expect(copyRecs(d, d.model, '⑤'), '원본 = 그립으로 고른 모형 문자(1:1·1:2)').toBe(2);
  });
});
