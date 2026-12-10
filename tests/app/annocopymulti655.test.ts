// @vitest-environment jsdom
/**
 * 655차: 같은 내용·다른 축척의 주석 문자 여럿을 한 번에 복사할 때 복사본마다 제 원본의 축척 표현을 받는지(653차 다음 후보 ② — 코드 셈을 진짜 App으로 셈).
 * 복사는 확장 사전을 떼어 내므로 확정 고리(`app/annoscale-core.ts` `annotateTransaction`)가 복사본마다 `findCopySource`로 고르기 모음
 * (지금 고름 + 이전 선택)에서 종류·글·스타일·높이가 같은 주석 객체를 찾아 그 레코드를 옮긴다. 같은 내용 원본이 둘이면 모음의 첫 원본만
 * 맞아, 한 번에 복사한 둘째 복사본도 첫 원본의 축척을 받을 수 있다(코드 셈).
 * AutoCAD: 복사본은 원본 객체의 특성(주석 객체면 그 축척 표현 목록)을 그대로 가진다 — COPY는 원본과 같은 객체를 만든다.
 * - 셈(진짜 App, 모형): A(축척 1:1 하나, y = 0)·B(1:1·1:2 둘, y = 20) — 글 「ABC」·높이 2.5가 같음
 *   (ㄱ) COPY로 A·B 차례 고름 (ㄴ) COPY로 B·A 차례 고름 (ㄷ) 둘을 고르고 그립 복사(GRIPEDIT 이동 복사) — 복사본(x = 100)마다 제 원본 축척 수
 *   (ㄹ) 대조 — B 하나만 COPY (ㅁ) 대조 — A 하나만 COPY
 * - 세는 길: 653차 annocopyspace653(진짜 App·주석 문자 차림·`feed`·GRIPEDIT 핫 그립)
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

/** x(기본 100)에 생긴 복사본을 y로 갈라 축척 표현 수 — 셈 글을 남김 */
function copyRecs(d: Drawing, tag: string, x = 100): { a: number[]; b: number[] } {
  const c = (d.h.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter(
    (e): e is TextEntity => e.type === 'TEXT' && Math.abs((e as TextEntity).insert.x - x) < 1e-9,
  );
  const at = (y: number): number[] => c.filter((e) => Math.abs(e.insert.y - y) < 1e-9).map((e) => recs(d.h, e.handle));
  const r = { copies: c.length, a: at(0), b: at(20), source: { a: recs(d.h, d.a), b: recs(d.h, d.b) } };
  console.log(`655 ${tag} ${JSON.stringify(r)}`);
  expect(r.source, '원본은 그대로').toEqual({ a: 1, b: 2 });
  return { a: r.a, b: r.b };
}

describe('655차: 같은 내용·다른 축척 주석 문자 여럿을 한 번에 복사 — 복사본마다 제 원본의 축척', () => {
  it('(ㄱ) COPY로 A·B 차례로 고름 → A 복사본 1, B 복사본 2', async () => {
    const d = setup();
    await feed(d.h, 'COPY', [[d.a, d.b], '0,0', '100,0', '']);
    expect(copyRecs(d, '(ㄱ)'), '복사본마다 제 원본(A 1:1 · B 1:1·1:2)').toEqual({ a: [1], b: [2] });
  });

  it('(ㄴ) COPY로 B·A 차례로 고름 → A 복사본 1, B 복사본 2', async () => {
    const d = setup();
    await feed(d.h, 'COPY', [[d.b, d.a], '0,0', '100,0', '']);
    expect(copyRecs(d, '(ㄴ)'), '복사본마다 제 원본(A 1:1 · B 1:1·1:2)').toEqual({ a: [1], b: [2] });
  });

  it('(ㄷ) 둘을 고르고 그립 복사(GRIPEDIT 이동 → 복사) → A 복사본 1, B 복사본 2', async () => {
    const d = setup();
    d.h.app.setSelection([d.a, d.b]);
    const at = { x: 0, y: 0 };
    (d.h.app as unknown as { hotGrip: unknown }).hotGrip = { point: at, items: [{ handle: d.a, id: 'insert', point: at }] };
    await feed(d.h, 'GRIPEDIT', ['MO', 'C', '100,0', 'X']);
    expect(copyRecs(d, '(ㄷ)'), '복사본마다 제 원본(A 1:1 · B 1:1·1:2)').toEqual({ a: [1], b: [2] });
  });

  it('(ㄹ) 대조 — B 하나만 COPY → B 복사본 2', async () => {
    const d = setup();
    await feed(d.h, 'COPY', [[d.b], '0,0', '100,0', '']);
    expect(copyRecs(d, '(ㄹ)')).toEqual({ a: [], b: [2] });
  });

  it('(ㅁ) 대조 — A 하나만 COPY → A 복사본 1', async () => {
    const d = setup();
    await feed(d.h, 'COPY', [[d.a], '0,0', '100,0', '']);
    expect(copyRecs(d, '(ㅁ)')).toEqual({ a: [1], b: [] });
  });

  it('(ㅂ) 가드 — -ARRAY 직사각형 1행 3열(간격 100)로 A·B 함께 → 자리마다 A 복사본 1, B 복사본 2', async () => {
    const d = setup();
    // 클래식 명령행 배열(`app/dashcmds-array.ts`) — 위 등록 셋에 들지 않아 여기서 등록(없으면 -ARRAY가 연관 ARRAY로 감)
    const { registerDashArrayCommand } = await import('../../src/app/dashcmds-array');
    registerDashArrayCommand(d.h.app);
    // 클래식 배열은 자리마다 고른 객체 전부를 내므로(A1·B1·A2·B2) 한 확정 안에서 같은 원본을 여러 번 씀
    await feed(d.h, '-ARRAY', [[d.a, d.b], 'R', '1', '3', '100']);
    expect(copyRecs(d, '(ㅂ) x=100'), '첫 자리').toEqual({ a: [1], b: [2] });
    expect(copyRecs(d, '(ㅂ) x=200', 200), '둘째 자리').toEqual({ a: [1], b: [2] });
  });
});
