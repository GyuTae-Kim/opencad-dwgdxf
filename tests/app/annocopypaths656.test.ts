// @vitest-environment jsdom
/**
 * 656차: 같은 내용·다른 축척의 주석 문자 여럿을 COPY 말고 다른 복사 길(대칭·회전 복사·축척 복사·붙여넣기·원형 배열)로 함께 복사할 때
 * 복사본마다 제 원본의 축척 표현을 받는지(655차 다음 후보 — 코드 셈을 진짜 App으로 셈).
 * 복사는 확장 사전을 떼어 내므로 확정 고리(`app/annoscale-core.ts` `annotateTransaction`)가 복사본마다 `findCopySource`로 고르기 모음
 * (지금 고름 + 이전 선택)에서 종류·글·스타일·높이가 같은 주석 객체를 찾아 그 레코드를 옮긴다(655차 — 같은 내용 원본 여럿이면 이 확정에서
 * 가장 적게 쓴 것; 복사본이 원본과 같은 차례로 온다는 데 기댐).
 * AutoCAD: 복사본은 원본 객체의 특성(주석 객체면 그 축척 표현 목록)을 그대로 가진다.
 * - 셈(진짜 App, 모형): A(축척 1:1 하나, y = 0)·B(1:1·1:2 둘, y = 20) — 글 「ABC」·높이 2.5가 같음
 *   (ㄱ) MIRROR 원본 남김 (ㄴ) ROTATE 복사 180° (ㄷ) SCALE 복사 ×2 (ㄹ) COPYCLIP → PASTECLIP(같은 도면) (ㅁ) -ARRAY 원형 3개
 *   (ㅂ) 대조 — B 하나만 SCALE 복사 ×2
 * - 세는 길: 655차 annocopymulti655(진짜 App·주석 문자 차림·`feed`)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, TextEntity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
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

/** 편집 결과를 확정(작업 + 객체 바뀜) */
function put(h: RealApp, key: string, before: Entity, r: { entity: Entity; ops: EditOp[] }): void {
  const ops: EditOp[] = [...r.ops];
  if (r.entity !== before) ops.push({ kind: 'modify', block: key, before, after: r.entity });
  h.st.session.commit({ label: 'TEST', ops });
}

/** 축척 표현 레코드 수 */
const recs = (h: RealApp, hd: string): number => annoState(h.doc, h.doc.entityIndex.get(hd)!)?.records.length ?? 0;

/** 모형에 주석 문자 「ABC」(높이 2.5, 첫 축척이 지금 표현)를 더하고 핸들 */
function annoText(h: RealApp, y: number, scales: string[]): string {
  const e = text(0, y, 2.5);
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
  /** A: 축척 1:1 하나(y = 0) · B: 1:1·1:2 둘(y = 20) — 글·스타일·높이 같음 */
  a: string;
  b: string;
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
  const a = annoText(h, 0, ['1:1']);
  const b = annoText(h, 20, ['1:1', '1:2']);
  const ea = h.doc.entityIndex.get(a) as TextEntity;
  const eb = h.doc.entityIndex.get(b) as TextEntity;
  expect([ea.text === eb.text, ea.style === eb.style, ea.height === eb.height], '같은 내용(시험 전제)').toEqual([true, true, true]);
  // 확정 고리(installAnnoHooks)는 차림 뒤에 — 차림 편집을 고리가 바꾸지 않게(644·653차 꼴)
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

/** 원본 둘 밖의 문자(복사본)를 `who`로 A·B 짝에 갈라 축척 표현 수 — 셈 글을 남김 */
function copyRecs(d: Drawing, tag: string, who: (e: TextEntity) => 'a' | 'b'): { a: number[]; b: number[] } {
  const c = (d.h.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter(
    (e): e is TextEntity => e.type === 'TEXT' && e.handle !== d.a && e.handle !== d.b,
  );
  const r = {
    copies: c.length,
    a: c.filter((e) => who(e) === 'a').map((e) => recs(d.h, e.handle)),
    b: c.filter((e) => who(e) === 'b').map((e) => recs(d.h, e.handle)),
    source: { a: recs(d.h, d.a), b: recs(d.h, d.b) },
  };
  console.log(`656 ${tag} ${JSON.stringify(r)}`);
  expect(r.source, '원본은 그대로').toEqual({ a: 1, b: 2 });
  return { a: r.a, b: r.b };
}

/** 가까운 쪽: 두 기대 y 가운데 가까운 것 */
const byY = (ya: number, yb: number) => (e: TextEntity): 'a' | 'b' => (Math.abs(e.insert.y - ya) <= Math.abs(e.insert.y - yb) ? 'a' : 'b');

describe('656차: 같은 내용·다른 축척 주석 문자 여럿을 다른 복사 길로 함께 복사 — 복사본마다 제 원본의 축척', () => {
  it('(ㄱ) MIRROR 원본 남김(대칭선 x = −50) → A 복사본 1, B 복사본 2', async () => {
    const d = setup();
    await feed(d.h, 'MIRROR', [[d.a, d.b], '-50,0', '-50,10', 'N']);
    expect(copyRecs(d, '(ㄱ)', byY(0, 20)), '복사본마다 제 원본(A 1:1 · B 1:1·1:2)').toEqual({ a: [1], b: [2] });
  });

  it('(ㄴ) ROTATE 복사 180°(기준 0,10 — A 복사본은 y = 20, B 복사본은 y = 0) → A 복사본 1, B 복사본 2', async () => {
    const d = setup();
    await feed(d.h, 'ROTATE', [[d.a, d.b], '0,10', 'C', '180']);
    expect(copyRecs(d, '(ㄴ)', byY(20, 0)), '복사본마다 제 원본(A 1:1 · B 1:1·1:2)').toEqual({ a: [1], b: [2] });
  });

  it('(ㄷ) SCALE 복사 ×2(기준 0,0 — A 복사본 y = 0, B 복사본 y = 40) → A 복사본 1, B 복사본 2', async () => {
    const d = setup();
    await feed(d.h, 'SCALE', [[d.a, d.b], '0,0', 'C', '2']);
    expect(copyRecs(d, '(ㄷ)', byY(0, 40)), '복사본마다 제 원본(A 1:1 · B 1:1·1:2)').toEqual({ a: [1], b: [2] });
  });

  it('(ㄹ) COPYCLIP → PASTECLIP(같은 도면, 삽입점 100,0) → A 복사본 1, B 복사본 2', async () => {
    const d = setup();
    await feed(d.h, 'COPYCLIP', [[d.a, d.b]]);
    await feed(d.h, 'PASTECLIP', ['100,0']);
    expect(copyRecs(d, '(ㄹ)', byY(0, 20)), '복사본마다 제 원본(A 1:1 · B 1:1·1:2)').toEqual({ a: [1], b: [2] });
  });

  it('(ㅁ) -ARRAY 원형 3개 360°(중심 0,−50, 회전 Y) → 자리마다 A 복사본 1, B 복사본 2', async () => {
    const d = setup();
    const { registerDashArrayCommand } = await import('../../src/app/dashcmds-array');
    registerDashArrayCommand(d.h.app);
    await feed(d.h, '-ARRAY', [[d.a, d.b], 'P', '0,-50', '3', '360', 'Y']);
    // 중심에서 A는 50, B는 70 떨어짐 — 회전해도 그대로
    const who = (e: TextEntity): 'a' | 'b' => (Math.abs(Math.hypot(e.insert.x, e.insert.y + 50) - 50) <= Math.abs(Math.hypot(e.insert.x, e.insert.y + 50) - 70) ? 'a' : 'b');
    expect(copyRecs(d, '(ㅁ)', who), '자리 둘마다 제 원본(A 1:1 · B 1:1·1:2)').toEqual({ a: [1, 1], b: [2, 2] });
  });

  it('(ㅂ) 대조 — B 하나만 SCALE 복사 ×2 → B 복사본 2', async () => {
    const d = setup();
    await feed(d.h, 'SCALE', [[d.b], '0,0', 'C', '2']);
    expect(copyRecs(d, '(ㅂ)', byY(0, 40))).toEqual({ a: [], b: [2] });
  });

  it('(ㅅ) 대조 — B 하나만 SCALE(복사 없이) ×2 → B는 축척 표현 둘 그대로(편집이 따라감)', async () => {
    const d = setup();
    await feed(d.h, 'SCALE', [[d.b], '0,0', '2']);
    const eb = d.h.doc.entityIndex.get(d.b) as TextEntity;
    const r = { height: eb.height, y: eb.insert.y, recs: recs(d.h, d.b) };
    console.log(`656 (ㅅ) ${JSON.stringify(r)}`);
    expect(r).toEqual({ height: 5, y: 40, recs: 2 });
  });

  it('(ㅇ) 둘을 고르고 그립 축척 복사(GRIPEDIT 축척 → 복사 ×2) → A 복사본 1, B 복사본 2', async () => {
    const d = setup();
    d.h.app.setSelection([d.a, d.b]);
    const at = { x: 0, y: 0 };
    (d.h.app as unknown as { hotGrip: unknown }).hotGrip = { point: at, items: [{ handle: d.a, id: 'insert', point: at }] };
    await feed(d.h, 'GRIPEDIT', ['SC', 'C', '2', 'X']);
    expect(copyRecs(d, '(ㅇ)', byY(0, 40)), '복사본마다 제 원본(A 1:1 · B 1:1·1:2)').toEqual({ a: [1], b: [2] });
  });

  it('(ㅈ) B를 SCALE 복사 ×2 한 복사본의 축척 표현 = B를 SCALE(복사 없이) ×2 한 축척 표현(축척마다 340 뒤 태그)', async () => {
    /** 축척 표현마다 (축척 핸들, 340 뒤 태그 — 수는 1e-9로 반올림) */
    const body = (h: RealApp, hd: string) =>
      (annoState(h.doc, h.doc.entityIndex.get(hd)!)?.records ?? [])
        .map((r) => ({ scale: r.scale, body: r.body.map((t) => [t.code, typeof t.value === 'number' ? Math.round(t.value * 1e9) / 1e9 : t.value]) }))
        .sort((x, y) => (x.scale < y.scale ? -1 : x.scale > y.scale ? 1 : 0));
    const c = setup();
    await feed(c.h, 'SCALE', [[c.b], '0,0', 'C', '2']);
    const copy = (c.h.doc.blocks.get(MODEL_SPACE)?.entities ?? []).find((e) => e.type === 'TEXT' && e.handle !== c.a && e.handle !== c.b)!;
    const m = setup();
    await feed(m.h, 'SCALE', [[m.b], '0,0', '2']);
    const got = body(c.h, copy.handle);
    const want = body(m.h, m.b);
    console.log(`656 (ㅈ) ${JSON.stringify({ copy: got.length, moved: want.length })}`);
    expect(got.length, '축척 표현 수').toBe(2);
    expect(got).toEqual(want);
  });
});
