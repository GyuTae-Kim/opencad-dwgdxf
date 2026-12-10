// @vitest-environment jsdom
/**
 * 661차: 마지막 점(LASTPOINT)·다시 부를 직전 명령을 도면마다 — 사용자 결정 12-10 「오토캐드와 같은 방향으로」(657차 결정 거리 ⑤).
 * 전에는 `App.lastPoint`·`App.lastCommand`가 App 하나라 도면 B로 바꾸면 도면 A에서 남긴 점·명령을 썼다 — `@` 상대 좌표·LINE Enter
 * 이어 그리기·리스프 `(getvar "LASTPOINT")`가 A의 점을 기준으로, Enter·스페이스 다시 부르기가 A에서 쓴 명령을 돌렸다.
 * AutoCAD: 여러 도면을 열면 도면마다 따로 쥐는 값(MDI) — LASTPOINT 도움말 「Saved in: Not-saved」(도면에 저장하지 않는 그 도면 세션 값).
 * - 틀림(고침): ① B의 `@` 상대 좌표 ② B의 LINE Enter 이어 그리기 ③ B의 리스프 LASTPOINT ④ A·B의 Enter 다시 부르기
 *   ⑤ A로 돌아오면 A의 마지막 점이 되살아남 ⑥ 아무것도 안 한 새 도면 B는 「없음」(리스프 0,0·LINE Enter는 다시 물음·다시 부를 명령 없음)
 * - 같음(가드): ⑦ 같은 도면 안 `@`·Enter 이어 그리기·다시 부르기
 * - 세는 길: 648차 pickdocs648의 두 문서 틀(새 DocState를 `docs`에 넣고 `activate`) + 652차 lispcmdspace652의 리스프 식 +
 *   가짜 명령행 `host.repeat()`(진짜 명령행이 빈 Enter·스페이스에 부르는 App 고리)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODEL_SPACE } from '../../src/core/model';
import type { LineEntity } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { registerDrawCommands } from '../../src/app/draw';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerLispCommands } from '../../src/app/lisp';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

interface Two {
  h: RealApp;
  /** 처음 연 도면(A) */
  a: DocState;
  /** 새로 연 도면(B) */
  b: DocState;
}

function setup(): Two {
  const h = makeApp();
  registerDrawCommands(h.app);
  registerLispCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  // 문서마다 `App.addDocument`와 같은 잇기 — 편집 관리자 + 확정 고리(648차 꼴)
  h.app.edits.attach(h.st);
  bindCommitHooks(h.app, h.st);
  const b = new DocState(2, createNewDocument('metric'), 'b661.dwg', 0, 0);
  h.app.edits.attach(b);
  bindCommitHooks(h.app, b);
  h.app.docs.push(b);
  return { h, a: h.st, b };
}

/** 그 도면을 활성으로(문서 탭을 고른 것과 같은 `activate`) */
async function use(t: Two, st: DocState): Promise<void> {
  t.h.app.activate(st);
  await settle();
  expect(t.h.app.active, '활성 도면(시험 전제)').toBe(st);
}

async function send(h: RealApp, text: string): Promise<void> {
  h.app.submitInput(text);
  await settle();
}

/** 명령을 띄우고 글을 차례로 친 뒤 명령이 끝났는지 본다 */
async function feed(h: RealApp, cmd: string, steps: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) break;
    await send(h, s);
  }
  expect(h.app.pendingInput, `${cmd} 끝남`).toBeFalsy();
}

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** 모형 공간의 선(만든 차례) */
const lines = (st: DocState): LineEntity[] => (st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e): e is LineEntity => e.type === 'LINE');

/** 그 도면에서 LINE 명령에 글을 차례로 치고, 새로 생긴 선마다 [시작 x, y, 끝 x, y] */
async function drawNew(t: Two, st: DocState, steps: string[]): Promise<number[][]> {
  const before = new Set(lines(st).map((e) => e.handle));
  await feed(t.h, 'LINE', steps);
  return lines(st)
    .filter((e) => !before.has(e.handle))
    .map((e) => [r3(e.start.x), r3(e.start.y), r3(e.end.x), r3(e.end.y)]);
}

/** 진짜 명령행이 빈 Enter·스페이스에 부르는 다시 부르기 고리 — 돌기 시작한 명령 이름(없으면 null)을 보고 그 명령은 그만둔다 */
async function repeat(h: RealApp): Promise<string | null> {
  const host = (h.app.cmd as unknown as { host: { repeat(): void; cancel(): void } }).host;
  host.repeat();
  await settle();
  const name = h.app.busyCommand;
  if (name) {
    host.cancel();
    await settle();
  }
  expect(h.app.busyCommand, '다시 부른 명령을 그만둠(시험 준비)').toBeNull();
  return name;
}

/** 리스프 `(getvar "LASTPOINT")`의 X·Y — 표시 글은 strcat으로 이어 만든다(되비친 친 글과 갈리게 — 652차 꼴) */
async function lispLast(h: RealApp): Promise<number[]> {
  const n = h.out().length;
  h.app.submitInput('(progn (setq p661 (getvar "LASTPOINT")) (strcat "R661" "=" (rtos (car p661) 2 3) "," (rtos (cadr p661) 2 3)))');
  await vi.waitFor(() => expect(h.out().slice(n).join('\n'), '리스프 끝남').toMatch(/R661=-?[\d.]+,-?[\d.]+/), { timeout: 3000, interval: 10 });
  await settle();
  const m = /R661=(-?[\d.]+),(-?[\d.]+)/.exec(h.out().slice(n).join('\n'))!;
  return [Number(m[1]), Number(m[2])];
}

/** A: 선(0,0 → 30,0) · B: 선(100,50 → 110,50) · A: 선(0,10 → 20,10) — A의 마지막 점 20,10, B의 마지막 점 110,50 */
async function prep(t: Two): Promise<void> {
  await drawNew(t, t.a, ['0,0', '30,0', '']);
  await use(t, t.b);
  await drawNew(t, t.b, ['100,50', '110,50', '']);
  await use(t, t.a);
  await drawNew(t, t.a, ['0,10', '20,10', '']);
}

describe('661차: 도면 B로 바꾸면 B의 마지막 점을 씀(전에는 A의 점)', () => {
  it('① B의 `@10,0`·`@0,10`은 B의 마지막 점(110,50) 기준', async () => {
    const t = setup();
    await prep(t);
    await use(t, t.b);
    const r = await drawNew(t, t.b, ['@10,0', '@0,10', '']);
    console.log(`661 ① ${JSON.stringify(r)}`);
    expect(r).toEqual([[120, 50, 120, 60]]);
  });

  it('② B의 LINE 첫 점 Enter는 B의 마지막 점(110,50)에서 이어 그림', async () => {
    const t = setup();
    await prep(t);
    await use(t, t.b);
    const r = await drawNew(t, t.b, ['', '@0,10', '']);
    console.log(`661 ② ${JSON.stringify(r)}`);
    expect(r).toEqual([[110, 50, 110, 60]]);
  });

  it('③ B의 리스프 (getvar "LASTPOINT")는 B의 마지막 점(110,50)', async () => {
    const t = setup();
    await prep(t);
    await use(t, t.b);
    const r = await lispLast(t.h);
    console.log(`661 ③ ${JSON.stringify(r)}`);
    expect(r).toEqual([110, 50]);
  });
});

describe('661차: Enter 다시 부르기는 그 도면에서 쓴 직전 명령', () => {
  it('④ A에서 LINE · B에서 CIRCLE 뒤 A의 다시 부르기는 LINE, B는 CIRCLE', async () => {
    const t = setup();
    await drawNew(t, t.a, ['0,0', '30,0', '']);
    await use(t, t.b);
    await feed(t.h, 'CIRCLE', ['100,50', '5']);
    await use(t, t.a);
    const inA = { name: t.h.app.lastCommandName, again: await repeat(t.h) };
    await use(t, t.b);
    const inB = { name: t.h.app.lastCommandName, again: await repeat(t.h) };
    console.log(`661 ④ ${JSON.stringify({ inA, inB })}`);
    expect(inA).toEqual({ name: 'LINE', again: 'LINE' });
    expect(inB).toEqual({ name: 'CIRCLE', again: 'CIRCLE' });
  });
});

describe('661차: A로 돌아오면 A의 마지막 점이 되살아남', () => {
  it('⑤ A: 선(0,0 → 30,0) · B: 선(100,50 → 110,50) 뒤 A의 `@0,10`은 A의 마지막 점(30,0) 기준', async () => {
    const t = setup();
    await drawNew(t, t.a, ['0,0', '30,0', '']);
    await use(t, t.b);
    await drawNew(t, t.b, ['100,50', '110,50', '']);
    await use(t, t.a);
    const r = await drawNew(t, t.a, ['@0,10', '@10,0', '']);
    console.log(`661 ⑤ ${JSON.stringify(r)}`);
    expect(r).toEqual([[30, 10, 40, 10]]);
  });
});

describe('661차: 아무것도 안 한 새 도면 B는 「없음」(지금 앱의 없음 동작 그대로)', () => {
  it('⑥-가 다시 부를 명령이 없음(A에서 쓴 LINE을 돌리지 않음)', async () => {
    const t = setup();
    await drawNew(t, t.a, ['0,0', '30,0', '']);
    await use(t, t.b);
    const r = { name: t.h.app.lastCommandName, again: await repeat(t.h) };
    console.log(`661 ⑥-가 ${JSON.stringify(r)}`);
    expect(r).toEqual({ name: null, again: null });
  });

  it('⑥-나 리스프 LASTPOINT는 0,0(마지막 점 없음)', async () => {
    const t = setup();
    await drawNew(t, t.a, ['0,0', '30,0', '']);
    await use(t, t.b);
    const r = await lispLast(t.h);
    console.log(`661 ⑥-나 ${JSON.stringify(r)}`);
    expect(r).toEqual([0, 0]);
  });

  it('⑥-다 LINE 첫 점 Enter는 다시 물음(A의 끝점에서 잇지 않음)', async () => {
    const t = setup();
    await drawNew(t, t.a, ['0,0', '30,0', '']);
    await use(t, t.b);
    const r = await drawNew(t, t.b, ['', '5,5', '6,6', '']);
    console.log(`661 ⑥-다 ${JSON.stringify(r)}`);
    expect(r).toEqual([[5, 5, 6, 6]]);
  });
});

describe('661차: 같은 도면 안은 그대로(대조)', () => {
  it('⑦ A 안 `@`·LINE Enter 이어 그리기·다시 부르기', async () => {
    const t = setup();
    await drawNew(t, t.a, ['0,0', '30,0', '']);
    const rel = await drawNew(t, t.a, ['@0,10', '@10,0', '']);
    const cont = await drawNew(t, t.a, ['', '@0,5', '']);
    const again = await repeat(t.h);
    console.log(`661 ⑦ ${JSON.stringify({ rel, cont, again })}`);
    expect(rel).toEqual([[30, 10, 40, 10]]);
    expect(cont).toEqual([[40, 10, 40, 15]]);
    expect(again).toBe('LINE');
  });
});
