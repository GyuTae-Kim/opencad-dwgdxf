// @vitest-environment jsdom
/**
 * 638차: 문서를 바꿔도 남는 모듈 상태 — MVSETUP(`app/filecmds-layout.ts`)의 옵션 값 `mv`(도면층·원점)와 제목 블록 영역 `titleAreas`가
 * 모듈 값이라, 도면 A에서 정한 값이 도면 B의 MVSETUP 기본값으로 쓰였다(637차 다음 후보 — 코드 셈).
 * AutoCAD MVSETUP은 AutoLISP 루틴이고, AutoLISP 변수는 열린 도면마다 제 이름 공간에 있다(Autodesk 「About Namespaces (AutoLISP)」) — 도면마다.
 * - 틀림(고침): ① A 옵션 도면층(L) 새 이름 → B 제목 블록(T)이 B 도면층 표에 없는 도면층에 들어감(물음 기본값도 A 이름)
 *   ② A 원점(O) → B 제목 블록 삽입점이 A의 원점 ③ A 제목 블록(T) → B 작성(C) Enter 기본 영역이 A 제목 블록 영역
 *   — 이제 문서마다 기억(`app/modify2-util.ts` `memOf` — 문서별 명령 기억 자리).
 * - 같음(가드): 같은 문서 안에서는 옵션 도면층·원점·제목 블록 영역을 그대로 기억.
 * - 세는 길: 615차 mlinestyleimport615의 두 문서 틀(새 DocState를 `docs`에 넣고 `activate`) + 637차 undoredo637의 MVSETUP 입력 꼴.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, InsertEntity, ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { currentProps } from '../../src/app/draw';
import { registerFileLayoutCommands } from '../../src/app/filecmds-layout';
import { bindCommitHooks } from '../../src/app/hooks';
import { EditSession } from '../../src/edit/session';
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
  /** 새로 연 도면(B — A의 정의 없음) */
  b: DocState;
}

function setup(): Two {
  const h = makeApp();
  registerFileLayoutCommands(h.app, (c) => h.app.register(c));
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const doc2 = createNewDocument('metric');
  const b = new DocState(2, doc2, 'b638.dwg', 0, 0);
  b.session = new EditSession(doc2, () => {});
  bindCommitHooks(h.app, b);
  h.app.docs.push(b);
  return { h, a: h.st, b };
}

/**
 * 그 도면을 활성으로 하고 첫 배치로 옮긴다. 가짜 엔진은 배치 장면을 짓지 않으므로 모형 장면을 그 자리에 둬
 * `setSpace`가 짓기를 건너뛰게 한다(637차 toLayout 꼴 — 시험 준비, 셈 밖)
 */
async function toLayout(t: Two, st: DocState): Promise<string> {
  t.h.app.activate(st);
  await settle();
  const lay = st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).sort((x, y) => x.tabOrder - y.tabOrder)[0];
  expect(lay, '배치(시험 전제)').toBeTruthy();
  const key = tableKey(lay!.blockName);
  if (!st.scenes.has(key)) st.scenes.set(key, st.scenes.get(MODEL_SPACE) ?? t.a.scenes.get(MODEL_SPACE)!);
  await t.h.app.setSpace(lay!.blockName);
  expect(t.h.app.active, '활성 도면(시험 전제)').toBe(st);
  expect(st.onLayout, '배치로 옮김(시험 전제)').toBe(true);
  return key;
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

/** 도면층 표에 없는 도면층을 가리키는 객체(모든 블록, 속성 포함 — 609차 셈 꼴) */
function missingLayers(doc: CadDocument): string[] {
  const out: string[] = [];
  for (const blk of doc.blocks.values())
    for (const e of blk.entities) {
      if (!doc.layers.has(tableKey(e.layer))) out.push(`${blk.name}:${e.type}:${e.layer}`);
      if (e.type === 'INSERT') for (const at of e.attribs) if (!doc.layers.has(tableKey(at.layer))) out.push(`${blk.name}:ATTRIB:${at.layer}`);
    }
  return out;
}

const inserts = (st: DocState, key: string): InsertEntity[] => (st.doc.blocks.get(key)?.entities ?? []).filter((e): e is InsertEntity => e.type === 'INSERT');
const vports = (st: DocState, key: string): ViewportEntity[] => (st.doc.blocks.get(key)?.entities ?? []).filter((e): e is ViewportEntity => e.type === 'VIEWPORT' && e.id !== 1);
const r3 = (n: number): number => Math.round(n * 1000) / 1000;
const pt = (p: { x: number; y: number }) => ({ x: r3(p.x), y: r3(p.y) });
const rectOf = (v: ViewportEntity): number[] => [v.center.x - v.width / 2, v.center.y - v.height / 2, v.center.x + v.width / 2, v.center.y + v.height / 2].map(r3);

describe('638차: MVSETUP 옵션·제목 블록 영역이 다른 도면으로 새지 않음', () => {
  it('① A 옵션 도면층(L) 새 이름 → B 제목 블록(T)은 B 현재 도면층(B 표에 없는 도면층 0)', async () => {
    const t = setup();
    await toLayout(t, t.a);
    await feed(t.h, 'MVSETUP', ['O', 'L', 'TB638', '', '']);
    expect(t.a.doc.layers.has(tableKey('TB638')), 'A에 새 도면층').toBe(true);
    const kb = await toLayout(t, t.b);
    expect(t.b.doc.layers.has(tableKey('TB638')), 'B에는 없음(시험 전제)').toBe(false);
    expect(missingLayers(t.b.doc), 'B 표가 맞음(시험 전제)').toEqual([]);
    const cur = currentProps(t.h.app).layer;
    await feed(t.h, 'MVSETUP', ['T', '', '1', '']);
    const ins = inserts(t.b, kb);
    const r = { layer: ins.at(-1)?.layer, current: cur, missing: missingLayers(t.b.doc) };
    console.log(`638 ① ${JSON.stringify(r)}`);
    expect(ins).toHaveLength(1);
    expect(r.missing).toEqual([]);
    expect(r.layer).toBe(cur);
  });

  it('① 물음: A 옵션 도면층(L) 뒤 B 옵션 도면층(L) 물음 기본값은 「.」(현재 도면층)', async () => {
    const t = setup();
    await toLayout(t, t.a);
    await feed(t.h, 'MVSETUP', ['O', 'L', 'TB638', '', '']);
    await toLayout(t, t.b);
    void t.h.app.run('MVSETUP');
    await settle();
    await send(t.h, 'O');
    await send(t.h, 'L');
    const prompt = t.h.cmd.prompt;
    await send(t.h, '.');
    await send(t.h, '');
    await send(t.h, '');
    console.log(`638 ① 물음 ${JSON.stringify(prompt)}`);
    expect(t.h.app.pendingInput, 'MVSETUP 끝남').toBeFalsy();
    expect(prompt).toContain('도면층 이름');
    expect(prompt).toContain('<.>');
    expect(prompt).not.toContain('TB638');
  });

  it('② A 원점(O) → B 제목 블록 삽입점은 B 기본 자리(B가 먼저 넣은 자리와 같음)', async () => {
    const t = setup();
    const kb = await toLayout(t, t.b);
    await feed(t.h, 'MVSETUP', ['T', '', '1', '']);
    const first = pt(inserts(t.b, kb).at(-1)!.insert);
    expect(first, 'B 기본 자리는 A 원점과 다름(시험 전제)').not.toEqual({ x: 50, y: 40 });
    const ka = await toLayout(t, t.a);
    await feed(t.h, 'MVSETUP', ['T', 'O', '50,40', '', '1', '']);
    expect(pt(inserts(t.a, ka).at(-1)!.insert), 'A는 원점에').toEqual({ x: 50, y: 40 });
    await toLayout(t, t.b);
    await feed(t.h, 'MVSETUP', ['T', '', '1', '']);
    const all = inserts(t.b, kb);
    const r = { first, second: pt(all.at(-1)!.insert) };
    console.log(`638 ② ${JSON.stringify(r)}`);
    expect(all).toHaveLength(2);
    expect(r.second).toEqual(r.first);
  });

  it('③ A 제목 블록(T) → B 작성(C) Enter 기본 영역은 B 인쇄 영역(B가 먼저 만든 뷰포트와 같음)', async () => {
    const t = setup();
    const kb = await toLayout(t, t.b);
    await feed(t.h, 'MVSETUP', ['C', '', '1', '', '']);
    const first = rectOf(vports(t.b, kb).at(-1)!);
    // A 제목 블록은 원점(O) 70,60에 — 앞 시험이 남긴 모듈 값(고치기 전)과도 다른 영역이 되게
    const ka = await toLayout(t, t.a);
    await feed(t.h, 'MVSETUP', ['T', 'O', '70,60', '', '1', '']);
    expect(pt(inserts(t.a, ka).at(-1)!.insert), 'A는 원점에').toEqual({ x: 70, y: 60 });
    await toLayout(t, t.b);
    await feed(t.h, 'MVSETUP', ['C', '', '1', '', '']);
    const all = vports(t.b, kb);
    const r = { first, second: rectOf(all.at(-1)!) };
    console.log(`638 ③ ${JSON.stringify(r)}`);
    expect(all).toHaveLength(2);
    expect(r.second).toEqual(r.first);
  });
});

describe('638차: 같은 문서 안에서는 그대로 기억(대조)', () => {
  it('A 옵션 도면층(L)·원점(O)·제목 블록 영역 — 둘째 제목 블록·작성(C) Enter가 그 값을 씀', async () => {
    const t = setup();
    const ka = await toLayout(t, t.a);
    await feed(t.h, 'MVSETUP', ['C', '', '1', '', '']);
    const plain = rectOf(vports(t.a, ka).at(-1)!);
    await feed(t.h, 'MVSETUP', ['O', 'L', 'G638', '', '']);
    await feed(t.h, 'MVSETUP', ['T', 'O', '30,20', '', '1', '']);
    await feed(t.h, 'MVSETUP', ['T', '', '1', '']);
    await feed(t.h, 'MVSETUP', ['C', '', '1', '', '']);
    const ins = inserts(t.a, ka);
    const titled = rectOf(vports(t.a, ka).at(-1)!);
    const r = { layers: ins.map((e) => e.layer), at: ins.map((e) => pt(e.insert)), plain, titled, missing: missingLayers(t.a.doc) };
    console.log(`638 대조 ${JSON.stringify(r)}`);
    expect(r.layers).toEqual(['G638', 'G638']);
    expect(r.at).toEqual([
      { x: 30, y: 20 },
      { x: 30, y: 20 },
    ]);
    expect(r.missing).toEqual([]);
    expect(titled, '제목 블록 영역(인쇄 영역 아님)').not.toEqual(plain);
  });
});
