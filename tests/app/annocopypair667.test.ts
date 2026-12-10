// @vitest-environment jsdom
/**
 * 667차: 주석 객체 복사본의 원본 짝(657차 결정 거리 ⑪⑫ — 사용자 결정 12-10 「오토캐드와 같은 방향으로」).
 * 복사는 확장 사전을 떼어 내므로 확정 고리(`app/annoscale-core.ts` `annotateTransaction`)가 복사본의 원본을 찾아 그 축척 표현 레코드를 옮긴다.
 * 전에는 고르기 모음(지금 고름 + 이전 선택)에서 종류·내용이 같은 것만 찾아 — 주석 블록 참조는 |축척 x|까지 같아야 해 축척 복사본이 원본을
 * 못 찾고(1:2를 잃음), 새 참조와 복사본을 가를 단서가 없어 -INSERT로 새로 넣은 참조가 모음의 같은 블록·배율 참조 축척 목록을 받고(⑪),
 * 축척 복사한 문자 높이가 다른 같은 글 원본 높이와 우연히 같으면 그 원본을 골랐다(⑫).
 * AutoCAD: 복사본은 원본 객체의 특성(주석 객체면 그 축척 표현 목록)을 그대로 가진다. 새로 넣은 주석 블록 참조는 지금 주석 축척을 받는다.
 * 667차: 복사 길(`edit/geom/query.ts` `copyEntity`)이 복사본 → 원본 객체 짝을 적고 확정 고리가 그 짝을 먼저 쓴다. 짝 없는 블록 참조는 새 참조.
 * - 세는 길: 657차 annoinsertcopy657(주석 블록 차림·이전 선택)·656차 annocopypaths656(주석 문자 차림·그립 축척 복사)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, InsertEntity, TextEntity } from '../../src/core/model';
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

/** 모형에 객체를 더하고 주석 축척 표현(첫 축척이 지금 표현)을 단 뒤 핸들 */
function annotated(h: RealApp, e: Entity, scales: string[]): string {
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
  /** A: 축척 1:1 하나(y = 0) · B: 1:1·1:2 둘(y = 20) */
  a: string;
  b: string;
}

function baseApp(): RealApp {
  const h = makeApp();
  registerCommands(h.app);
  registerModifyCommands(h.app);
  registerUtil2SelectCommands(h.app);
  registerDashInsertCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return h;
}

/** 주석 블록 SYM의 참조 A(1:1)·B(1:1·1:2) — 같은 블록·배율 1(657차 차림) */
function blocks(): Drawing {
  const h = baseApp();
  const t = text(0, 0, 1, 'Standard', 'S');
  t.handle = h.st.session.newHandle();
  t.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: t }] });
  const r = defineBlockOps(h.app, { name: 'SYM', base: { x: 0, y: 0, z: 0 }, handles: [t.handle], mode: 'delete', annotative: true });
  if ('error' in r) throw new Error(r.error);
  h.st.session.commit({ label: 'BLOCK', ops: r.ops });
  expect(blockAnnotative(h.doc, 'SYM'), '주석 블록(시험 전제)').toBe(true);
  const a = annotated(h, insert('SYM', 0, 0), ['1:1']);
  const b = annotated(h, insert('SYM', 0, 20), ['1:1', '1:2']);
  const ea = h.doc.entityIndex.get(a) as InsertEntity;
  const eb = h.doc.entityIndex.get(b) as InsertEntity;
  expect([ea.block === eb.block, ea.scale.x, eb.scale.x], '같은 블록·배율 1(시험 전제)').toEqual([true, 1, 1]);
  // 확정 고리(installAnnoHooks)는 차림 뒤에 — 차림 편집을 고리가 바꾸지 않게(644·653·656·657차 꼴)
  registerAnnoScaleCommands(h.app);
  return { h, a, b };
}

/** 주석 문자 「ABC」 A(높이 2.5, 1:1)·B(높이 5, 1:1·1:2) — 글·스타일 같음, B 높이 = A × 2(⑫ 차림) */
function texts(): Drawing {
  const h = baseApp();
  const a = annotated(h, text(0, 0, 2.5), ['1:1']);
  const b = annotated(h, text(0, 20, 5), ['1:1', '1:2']);
  const ea = h.doc.entityIndex.get(a) as TextEntity;
  const eb = h.doc.entityIndex.get(b) as TextEntity;
  expect([ea.text === eb.text, ea.style === eb.style, eb.height / ea.height], '같은 글·스타일, 높이 둘째(시험 전제)').toEqual([true, true, 2]);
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

/** 원본 둘 밖의 객체(복사본·새 참조)마다 [자리 y, 축척 표현 수] — y 차례, 셈 글을 남김 */
function made(d: Drawing, tag: string, type: 'INSERT' | 'TEXT'): [number, number][] {
  const c = (d.h.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => e.type === type && e.handle !== d.a && e.handle !== d.b);
  const rows = c
    .map((e): [number, number] => [Math.round((e as InsertEntity | TextEntity).insert.y * 1e6) / 1e6, recs(d.h, e.handle)])
    .sort((p, q) => p[0] - q[0]);
  const source = { a: recs(d.h, d.a), b: recs(d.h, d.b) };
  console.log(`667 ${tag} ${JSON.stringify({ rows, source })}`);
  expect(source, '원본은 그대로').toEqual({ a: 1, b: 2 });
  return rows;
}

/** B를 이전 선택(P)에 두고 지금 고름은 비움(653·657차 꼴) */
async function previous(d: Drawing): Promise<void> {
  d.h.app.setSelection([d.b]);
  await feed(d.h, 'SELECT', []);
  d.h.app.setSelection([]);
  expect(d.h.app.lastSelection, '이전 선택(시험 전제)').toEqual([d.b]);
}

describe('667차: 주석 객체 복사본의 원본 짝 — 축척 복사·새 참조·우연한 높이', () => {
  it('(ㄱ) 주석 블록 참조 B를 SCALE 복사 ×2(기준 0,0) → 복사본(y = 40)도 B의 축척 둘(⑪ — 전에는 1:2를 잃음)', async () => {
    const d = blocks();
    await feed(d.h, 'SCALE', [[d.b], '0,0', 'C', '2']);
    expect(made(d, '(ㄱ)', 'INSERT')).toEqual([[40, 2]]);
  });

  it('(ㄴ) A·B를 함께 SCALE 복사 ×0.5(기준 0,0) → A 복사본(y = 0) 1, B 복사본(y = 10) 2(⑪)', async () => {
    const d = blocks();
    await feed(d.h, 'SCALE', [[d.a, d.b], '0,0', 'C', '0.5']);
    expect(made(d, '(ㄴ)', 'INSERT')).toEqual([
      [0, 1],
      [10, 2],
    ]);
  });

  it('(ㄷ) B를 고르고 그립 축척 복사(GRIPEDIT 축척 → 복사 ×2, 기준 0,20) → 복사본도 B의 축척 둘(⑪)', async () => {
    const d = blocks();
    d.h.app.setSelection([d.b]);
    const at = { x: 0, y: 20 };
    (d.h.app as unknown as { hotGrip: unknown }).hotGrip = { point: at, items: [{ handle: d.b, id: 'insert', point: at }] };
    await feed(d.h, 'GRIPEDIT', ['SC', 'C', '2', 'X']);
    expect(made(d, '(ㄷ)', 'INSERT')).toEqual([[20, 2]]);
  });

  it('(ㄹ) B를 이전 선택에 두고 -INSERT SYM 배율 1 → 새 참조는 지금 축척 하나(⑪ — 전에는 B의 목록을 받음)', async () => {
    const d = blocks();
    await previous(d);
    await feed(d.h, '-INSERT', ['SYM', '50,50', '', '', '']);
    expect(made(d, '(ㄹ)', 'INSERT')).toEqual([[50, 1]]);
  });

  it('(ㅁ) B를 지금 고른 채 -INSERT SYM 배율 1 → 새 참조는 지금 축척 하나(⑪)', async () => {
    const d = blocks();
    d.h.app.setSelection([d.b]);
    await feed(d.h, '-INSERT', ['SYM', '50,50', '', '', '']);
    expect(made(d, '(ㅁ)', 'INSERT')).toEqual([[50, 1]]);
  });

  it('(ㅂ) 주석 문자 A(높이 2.5)·B(높이 5)를 함께 SCALE 복사 ×2 → A 복사본(y = 0) 1, B 복사본(y = 40) 2(⑫ — 전에는 A 복사본 높이 5가 B와 같아 B를 고름)', async () => {
    const d = texts();
    await feed(d.h, 'SCALE', [[d.a, d.b], '0,0', 'C', '2']);
    expect(made(d, '(ㅂ)', 'TEXT')).toEqual([
      [0, 1],
      [40, 2],
    ]);
  });

  it('(ㅅ) 대조 — COPY A·B(100,0만큼) → A 복사본 1, B 복사본 2', async () => {
    const d = blocks();
    await feed(d.h, 'COPY', [[d.a, d.b], '0,0', '100,0', '']);
    expect(made(d, '(ㅅ)', 'INSERT')).toEqual([
      [0, 1],
      [20, 2],
    ]);
  });

  it('(ㅇ) 대조 — COPYCLIP B → PASTECLIP(같은 도면) → 붙인 참조도 B의 축척 둘(짝이 클립보드 사본이라 고르기 모음 — 전과 같음)', async () => {
    const d = blocks();
    await feed(d.h, 'COPYCLIP', [[d.b]]);
    await feed(d.h, 'PASTECLIP', ['100,0']);
    expect(made(d, '(ㅇ)', 'INSERT').map((r) => r[1])).toEqual([2]);
  });
});
