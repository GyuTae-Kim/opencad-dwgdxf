// @vitest-environment jsdom
/**
 * 657차: 주석 블록 참조(INSERT)의 복사·새로 넣기에서 축척 표현 목록 — 가드(656차 다음 후보 ① 셈).
 * 복사는 확장 사전을 떼어 내므로 확정 고리(`app/annoscale-core.ts` `annotateTransaction`)가 복사본마다 `findCopySource`로 고르기 모음
 * (지금 고름 + 이전 선택)에서 같은 블록·같은 |축척 x| 주석 참조를 찾아 그 레코드를 옮긴다. 못 찾으면 지금 주석 축척 하나.
 * AutoCAD: 복사본은 원본 객체의 특성(주석 객체면 그 축척 표현 목록)을 그대로 가진다. 새로 넣은 주석 블록 참조는 지금 주석 축척을 받는다.
 * - 657차 셈(고치기 전 코드): 축척 복사(SCALE 복사·그립 축척 복사)한 참조는 1:2를 잃고(원본을 못 찾음), 이전 선택·지금 고름에
 *   같은 배율 참조가 있으면 -INSERT로 새로 넣은 참조가 그 축척 목록을 받는다. 주석 블록 참조는 표지가 블록 정의에만 있어 새 참조와
 *   복사본을 가를 단서가 없다 — 축척을 빼고 찾으면 새 참조 엇갈림이 모든 배율로 넓어지므로 고치지 않고 결정 거리(docs/ROADMAP.md 657차 줄).
 *   이 파일은 맞는 꼴만 가드로 둔다: 배율 그대로 COPY · 복사 없는 SCALE · 다른 배율·고른 것 없는 새 참조.
 * - 세는 길: 656차 annocopypaths656(진짜 App·`feed`)·653차 annocopyspace653(이전 선택 차림)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { registerModifyCommands } from '../../src/app/modify';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { registerDashInsertCommands } from '../../src/app/dashcmds-insert';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { envFor } from '../../src/app/annoscale-core';
import { defineBlockOps } from '../../src/app/blockdefine';
import { annoState, makeAnnotative } from '../../src/edit/annoscale';
import { addScales } from '../../src/edit/annoscale/edit';
import { blockAnnotative } from '../../src/edit/annoscale/xdata';
import type { EditOp } from '../../src/edit/session';
import { insert, text } from '../annoscale/helpers';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

/** 편집 결과를 확정(작업 + 객체 바뀜) */
function put(h: RealApp, key: string, before: Entity, r: { entity: Entity; ops: EditOp[] }): void {
  const ops: EditOp[] = [...r.ops];
  if (r.entity !== before) ops.push({ kind: 'modify', block: key, before, after: r.entity });
  h.st.session.commit({ label: 'TEST', ops });
}

/** 축척 표현 레코드 수 */
const recs = (h: RealApp, hd: string): number => annoState(h.doc, h.doc.entityIndex.get(hd)!)?.records.length ?? 0;

/** 모형에 주석 블록 SYM의 참조(배율 1, 첫 축척이 지금 표현)를 더하고 핸들 */
function annoInsert(h: RealApp, y: number, scales: string[]): string {
  const e = insert('SYM', 0, y);
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  let cur = h.doc.entityIndex.get(e.handle)!;
  put(h, MODEL_SPACE, cur, makeAnnotative(envFor(h.st), cur, scales[0]!));
  if (scales.length > 1) {
    cur = h.doc.entityIndex.get(e.handle)!;
    put(h, MODEL_SPACE, cur, addScales(envFor(h.st), cur, scales.slice(1)));
  }
  expect(recs(h, e.handle), '축척 표현 수(시험 전제)').toBe(scales.length);
  return e.handle;
}

interface Drawing {
  h: RealApp;
  /** A: 축척 1:1 하나(0,0) · B: 1:1·1:2 둘(0,20) — 같은 블록·배율 1 */
  a: string;
  b: string;
}

function setup(): Drawing {
  const h = makeApp();
  registerCommands(h.app);
  registerModifyCommands(h.app);
  registerUtil2SelectCommands(h.app);
  registerDashInsertCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  // 주석 블록 SYM: 문자 하나를 블록으로(원본은 지움 — 모형에는 참조만 남김)
  const t = text(0, 0, 1, 'Standard', 'S');
  t.handle = h.st.session.newHandle();
  t.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: t }] });
  const r = defineBlockOps(h.app, { name: 'SYM', base: { x: 0, y: 0, z: 0 }, handles: [t.handle], mode: 'delete', annotative: true });
  if ('error' in r) throw new Error(r.error);
  h.st.session.commit({ label: 'BLOCK', ops: r.ops });
  expect(blockAnnotative(h.doc, 'SYM'), '주석 블록(시험 전제)').toBe(true);
  const a = annoInsert(h, 0, ['1:1']);
  const b = annoInsert(h, 20, ['1:1', '1:2']);
  const ea = h.doc.entityIndex.get(a) as InsertEntity;
  const eb = h.doc.entityIndex.get(b) as InsertEntity;
  expect([ea.block === eb.block, ea.scale.x, eb.scale.x], '같은 블록·배율 1(시험 전제)').toEqual([true, 1, 1]);
  // 확정 고리(installAnnoHooks)는 차림 뒤에 — 차림 편집을 고리가 바꾸지 않게(644·653·656차 꼴)
  registerAnnoScaleCommands(h.app);
  return { h, a, b };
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

/** 원본 둘 밖의 참조(복사본·새 참조) */
const others = (d: Drawing): InsertEntity[] =>
  (d.h.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e): e is InsertEntity => e.type === 'INSERT' && e.handle !== d.a && e.handle !== d.b);

/** 원본 둘 밖의 참조 하나의 축척 표현 수·배율·자리 — 셈 글을 남김 */
function oneRecs(d: Drawing, tag: string): { recs: number; scaleX: number; at: number[] } {
  const c = others(d);
  expect(c.length, '원본 밖 참조 하나').toBe(1);
  const r = { recs: recs(d.h, c[0]!.handle), scaleX: c[0]!.scale.x, at: [c[0]!.insert.x, c[0]!.insert.y], source: { a: recs(d.h, d.a), b: recs(d.h, d.b) } };
  console.log(`657 ${tag} ${JSON.stringify(r)}`);
  expect(r.source, '원본은 그대로').toEqual({ a: 1, b: 2 });
  return { recs: r.recs, scaleX: r.scaleX, at: r.at };
}

/** B를 이전 선택(P)에 두고 지금 고름은 비움(653차 꼴) */
async function previous(d: Drawing): Promise<void> {
  d.h.app.setSelection([d.b]);
  await feed(d.h, 'SELECT', []);
  d.h.app.setSelection([]);
  expect(d.h.app.lastSelection, '이전 선택(시험 전제)').toEqual([d.b]);
}

describe('657차: 주석 블록 참조의 복사·새로 넣기 — 축척 표현 목록 가드', () => {
  it('(ㄱ) COPY B(배율 그대로, 100,0만큼) → 복사본도 B의 축척 둘', async () => {
    const d = setup();
    await feed(d.h, 'COPY', [[d.b], '0,0', '100,0', '']);
    expect(oneRecs(d, '(ㄱ)')).toEqual({ recs: 2, scaleX: 1, at: [100, 20] });
  });

  it('(ㄴ) B를 SCALE(복사 없이) ×2 → B는 축척 둘 그대로(편집이 따라감), 배율 2', async () => {
    const d = setup();
    await feed(d.h, 'SCALE', [[d.b], '0,0', '2']);
    const eb = d.h.doc.entityIndex.get(d.b) as InsertEntity;
    const r = { recs: recs(d.h, d.b), scaleX: eb.scale.x, y: eb.insert.y, others: others(d).length };
    console.log(`657 (ㄴ) ${JSON.stringify(r)}`);
    expect(r).toEqual({ recs: 2, scaleX: 2, y: 40, others: 0 });
  });

  it('(ㄷ) B를 이전 선택에 두고 -INSERT SYM 배율 2 → 새 참조는 지금 축척 하나(B의 목록을 받지 않음)', async () => {
    const d = setup();
    await previous(d);
    await feed(d.h, '-INSERT', ['SYM', '50,50', '2', '', '']);
    expect(oneRecs(d, '(ㄷ)')).toEqual({ recs: 1, scaleX: 2, at: [50, 50] });
  });

  it('(ㄹ) 고른 것 없이 -INSERT SYM → 새 참조는 지금 축척 하나', async () => {
    const d = setup();
    expect(d.h.app.lastSelection, '이전 선택 없음(시험 전제)').toEqual([]);
    await feed(d.h, '-INSERT', ['SYM', '50,50', '', '', '']);
    expect(oneRecs(d, '(ㄹ)')).toEqual({ recs: 1, scaleX: 1, at: [50, 50] });
  });
});
