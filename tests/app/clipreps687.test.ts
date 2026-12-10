// @vitest-environment jsdom
/**
 * 687차(리드가 정함 — 사용자 12-11 「근거는 찾아서 해결하고 멈추지말고 계속 차수 진행해」 — 685차 결정 거리 ③·⑮):
 * ③ 다른 도면 붙여넣기(666차)는 원본의 지금 표현만 첫 레코드로 쓰고 나머지 축척 표현은 지금 표현 자리에서 시작 — 원본이 축척마다 옮긴 문자 자리를
 *   들고 오지 않는다(같은 도면에서 잘라 낸 것도 같은 길 — 668차).
 * ⑮ 같은 도면 붙여넣기(683차 `live`)는 붙일 때의 원본 레코드를 옮긴다 — COPYCLIP 뒤 원본의 축척 표현을 바꾸면(ANNORESET·-OBJECTSCALE) 바뀐 표현을 받는다.
 * 근거: ANNORESET 도움말 「The location of each scale representation of an annotative object can be adjusted using grips.」(축척마다 자리는 객체 정보),
 * 「About Using the Clipboard」 「Cutting deletes selected objects from the drawing and stores them on the Clipboard.」·「It retains all relevant object
 * information」(클립보드는 복사한 때 객체 정보를 모두 담아 둠).
 * - 셈(진짜 App): (ㄱ) 다른 도면 PASTECLIP — 1:2 표현을 옮긴 TEXT (ㄴ) 같은 꼴 MTEXT (ㄷ) 같은 도면 COPYCLIP → ANNORESET 원본 → PASTECLIP
 *   (ㄹ) 같은 도면 COPYCLIP → -OBJECTSCALE 원본에 1:4 → PASTECLIP (ㅁ) 같은 도면 CUTCLIP → PASTECLIP (ㅂ) 다른 도면 PASTEBLOCK — 블록 안 문자
 *   (ㅅ) 대조 — 같은 도면 COPYCLIP → PASTECLIP(683차) (ㅇ) 대조 — 옮기지 않은 문자 다른 도면 (ㅈ) 다른 도면 붙여넣기 명령 취소 한 번
 * - 세는 길: 683차 pastepair683(두 도면·`feed`·주석 문자 차림). 축척마다 옮긴 자리는 차림에서 레코드를 고쳐 만든다(AutoCAD 그립으로 옮긴 도면과 같은 꼴)
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { registerModifyCommands } from '../../src/app/modify';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { envFor } from '../../src/app/annoscale-core';
import { bindCommitHooks } from '../../src/app/hooks';
import { annoState, makeAnnotative } from '../../src/edit/annoscale';
import { addScales } from '../../src/edit/annoscale/edit';
import { classVersion, mtextFields, mtextRecordRaw, rewriteRecordOps, textFields, textRecordRaw } from '../../src/edit/annoscale/context';
import { readScaleList } from '../../src/edit/annoscale/scales';
import type { EditOp } from '../../src/edit/session';
import { mtext, text } from '../annoscale/helpers';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

interface Two {
  h: RealApp;
  /** 처음 연 도면(t.dwg) */
  a: DocState;
  /** 새로 연 도면 */
  b: DocState;
}

interface P {
  x: number;
  y: number;
}

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6;

/** 편집 결과를 확정(작업 + 객체 바뀜) */
function put(st: DocState, before: Entity, r: { entity: Entity; ops: EditOp[] }): void {
  const ops: EditOp[] = [...r.ops];
  if (r.entity !== before) ops.push({ kind: 'modify', block: MODEL_SPACE, before, after: r.entity });
  st.session.commit({ label: 'TEST', ops });
}

/** 객체의 축척 표현 이름(대문자, 정렬) */
function names(st: DocState, hd: string): string[] {
  return [...(annoState(st.doc, st.doc.entityIndex.get(hd)!)?.scales ?? [])].sort();
}

/** 모형에 주석 문자(TEXT·MTEXT 「높이 2.5」)를 (0, y)에 더하고 핸들 — 첫 축척이 지금 표현 */
function annoIn(st: DocState, kind: 'TEXT' | 'MTEXT', y: number, scales: string[]): string {
  const e: Entity = kind === 'MTEXT' ? mtext(0, y, 2.5, 30) : text(0, y, 2.5);
  e.handle = st.session.newHandle();
  e.owner = st.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  let cur = st.doc.entityIndex.get(e.handle)!;
  put(st, cur, makeAnnotative(envFor(st), cur, scales[0]!));
  if (scales.length > 1) {
    cur = st.doc.entityIndex.get(e.handle)!;
    put(st, cur, addScales(envFor(st), cur, scales.slice(1)));
  }
  expect(names(st, e.handle), '축척 표현(시험 전제)').toEqual(scales.map((s) => s.toUpperCase()).sort());
  return e.handle;
}

/** 축척 표현 하나의 자리만 옮김(AutoCAD에서 그 축척일 때 그립으로 옮긴 도면과 같은 레코드 — 차림) */
function moveRep(st: DocState, hd: string, scale: string, dx: number, dy: number): void {
  const e = st.doc.entityIndex.get(hd)!;
  const r = annoState(st.doc, e)!.byScale.get(scale.toUpperCase())!;
  const ver = classVersion(st.doc);
  const ops: EditOp[] = [];
  if (e.type === 'MTEXT') {
    const f = mtextFields(r)!;
    rewriteRecordOps(st.doc, r, mtextRecordRaw(ver, r.isDefault, r.scale, { ...f, insert: { ...f.insert, x: f.insert.x + dx, y: f.insert.y + dy } }), ops);
  } else {
    const f = textFields(r)!;
    rewriteRecordOps(st.doc, r, textRecordRaw(ver, r.isDefault, r.scale, { ...f, insert: { x: f.insert.x + dx, y: f.insert.y + dy } }), ops);
  }
  st.session.commit({ label: 'TEST', ops });
}

/** 객체의 그 축척 표현 레코드 자리 */
function repOf(st: DocState, e: Entity, scale: string): P {
  const r = annoState(st.doc, e)?.byScale.get(scale.toUpperCase());
  expect(r, `${scale} 레코드`).toBeTruthy();
  const f = e.type === 'MTEXT' ? mtextFields(r!) : textFields(r!);
  return { x: r6(f!.insert.x), y: r6(f!.insert.y) };
}

const repAt = (st: DocState, hd: string, scale: string): P => repOf(st, st.doc.entityIndex.get(hd)!, scale);

/** 객체 자리(지금 보이는 표현) */
function at(st: DocState, hd: string): P {
  const e = st.doc.entityIndex.get(hd) as Entity & { insert: P };
  return { x: r6(e.insert.x), y: r6(e.insert.y) };
}

/** 도면 축척 목록 이름 → 용지:도면 */
function listOf(st: DocState): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of readScaleList(st.doc)) out[s.name] = `${s.paper}:${s.drawing}`;
  return out;
}

/** 두 도면 — prep(차림)은 확정 고리(installAnnoHooks)를 달기 전에(644·653·656·666·668·683차 꼴) */
function setup(prep: (t: Two) => void): Two {
  const h = makeApp();
  registerCommands(h.app);
  registerDrawCommands(h.app);
  registerModifyCommands(h.app);
  registerUtil2SelectCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  h.app.edits.attach(h.st);
  bindCommitHooks(h.app, h.st);
  const b = new DocState(2, createNewDocument('metric'), 'b687.dwg', 0, 0);
  h.app.edits.attach(b);
  bindCommitHooks(h.app, b);
  h.app.docs.push(b);
  const t: Two = { h, a: h.st, b };
  prep(t);
  registerAnnoScaleCommands(h.app);
  return t;
}

/** 그 도면을 활성으로(문서 탭을 고른 것과 같은 `activate`) */
async function use(t: Two, st: DocState): Promise<void> {
  t.h.app.activate(st);
  await settle();
  expect(t.h.app.active, '활성 도면(시험 전제)').toBe(st);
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

/** 모형 문자(TEXT·MTEXT) 핸들 */
const annos = (st: DocState): string[] => (st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => e.type === 'TEXT' || e.type === 'MTEXT').map((e) => e.handle);

/** 붙여 넣고(PASTECLIP 100,0) 새 문자 핸들들(모형 차례) */
async function paste(t: Two, st: DocState): Promise<string[]> {
  const before = new Set(annos(st));
  await feed(t.h, 'PASTECLIP', ['100,0']);
  return annos(st).filter((hd) => !before.has(hd));
}

/** 붙인 것의 1:2 표현이 원본 1:2 표현(복사한 때) + 붙여넣기 이동인지 셈 — 셈 글을 남김 */
function report(tag: string, st: DocState, pasted: string, src: { at: P; rep: P }): { names: string[]; rep: P; want: P } {
  const now = at(st, pasted);
  const d = { x: now.x - src.at.x, y: now.y - src.at.y };
  const r = { names: names(st, pasted), rep: repAt(st, pasted, '1:2'), want: { x: r6(src.rep.x + d.x), y: r6(src.rep.y + d.y) } };
  console.log(`687 ${tag} ${JSON.stringify(r)}`);
  return r;
}

describe('687차: 붙여넣기는 클립보드가 복사한 때 담은 축척 표현(축척마다 자리 포함)을 받는다(AutoCAD처럼)', () => {
  it('(ㄱ) 다른 도면 PASTECLIP — 1:2 표현을 (20, 5) 옮긴 TEXT → 붙인 문자의 1:2 표현도 원본처럼 옮긴 자리', async () => {
    let src = '';
    const t = setup((x) => {
      src = annoIn(x.a, 'TEXT', 0, ['1:1', '1:2']);
      moveRep(x.a, src, '1:2', 20, 5);
    });
    const s = { at: at(t.a, src), rep: repAt(t.a, src, '1:2') };
    expect(s.rep, '옮긴 1:2 표현(시험 전제)').toEqual({ x: s.at.x + 20, y: s.at.y + 5 });
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    const made = await paste(t, t.b);
    expect(made.length, '붙인 문자 하나(시험 전제)').toBe(1);
    const r = report('(ㄱ)', t.b, made[0]!, s);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(r.rep, '1:2 표현 자리 = 원본 1:2 자리 + 붙여넣기 이동').toEqual(r.want);
  });

  it('(ㄴ) 다른 도면 PASTECLIP — 1:2 표현을 옮긴 MTEXT → 붙인 MTEXT의 1:2 표현도 옮긴 자리', async () => {
    let src = '';
    const t = setup((x) => {
      src = annoIn(x.a, 'MTEXT', 0, ['1:1', '1:2']);
      moveRep(x.a, src, '1:2', -15, 8);
    });
    const s = { at: at(t.a, src), rep: repAt(t.a, src, '1:2') };
    expect(s.rep, '옮긴 1:2 표현(시험 전제)').toEqual({ x: s.at.x - 15, y: s.at.y + 8 });
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    const made = await paste(t, t.b);
    expect(made.length, '붙인 MTEXT 하나(시험 전제)').toBe(1);
    const r = report('(ㄴ)', t.b, made[0]!, s);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(r.rep).toEqual(r.want);
  });

  it('(ㄷ) 같은 도면 COPYCLIP → ANNORESET 원본 → PASTECLIP → 붙인 문자는 복사한 때의 옮긴 1:2 자리', async () => {
    let src = '';
    const t = setup((x) => {
      src = annoIn(x.a, 'TEXT', 0, ['1:1', '1:2']);
      moveRep(x.a, src, '1:2', 20, 5);
    });
    const s = { at: at(t.a, src), rep: repAt(t.a, src, '1:2') };
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await feed(t.h, 'ANNORESET', [[src]]);
    expect(repAt(t.a, src, '1:2'), '원본 1:2 표현은 지금 자리로(시험 전제)').toEqual(s.at);
    const made = await paste(t, t.a);
    expect(made.length, '붙인 문자 하나(시험 전제)').toBe(1);
    const r = report('(ㄷ)', t.a, made[0]!, s);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(r.rep, '복사한 때 표현(ANNORESET 뒤 원본이 아님)').toEqual(r.want);
  });

  it('(ㄹ) 같은 도면 COPYCLIP → -OBJECTSCALE 원본에 1:4 더함 → PASTECLIP → 붙인 문자는 복사한 때 표현 1:1·1:2', async () => {
    let src = '';
    const t = setup((x) => (src = annoIn(x.a, 'TEXT', 0, ['1:1', '1:2'])));
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await feed(t.h, '-OBJECTSCALE', [[src], 'A', '1:4', '']);
    expect(names(t.a, src), '원본에 1:4(시험 전제)').toEqual(['1:1', '1:2', '1:4']);
    const made = await paste(t, t.a);
    expect(made.length, '붙인 문자 하나(시험 전제)').toBe(1);
    const r = names(t.a, made[0]!);
    console.log(`687 (ㄹ) ${JSON.stringify(r)}`);
    expect(r, '복사한 때 표현(뒤에 더한 1:4 없음)').toEqual(['1:1', '1:2']);
  });

  it('(ㅁ) 같은 도면 CUTCLIP → PASTECLIP — 1:2 표현을 옮긴 문자 → 붙인 문자의 1:2 표현도 옮긴 자리', async () => {
    let src = '';
    const t = setup((x) => {
      src = annoIn(x.a, 'TEXT', 0, ['1:1', '1:2']);
      moveRep(x.a, src, '1:2', 20, 5);
    });
    const s = { at: at(t.a, src), rep: repAt(t.a, src, '1:2') };
    await use(t, t.a);
    await feed(t.h, 'CUTCLIP', [[src]]);
    expect(t.a.doc.entityIndex.has(src), '잘라 냄(시험 전제)').toBe(false);
    const made = await paste(t, t.a);
    expect(made.length, '붙인 문자 하나(시험 전제)').toBe(1);
    const r = report('(ㅁ)', t.a, made[0]!, s);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(r.rep).toEqual(r.want);
  });

  it('(ㅂ) 다른 도면 PASTEBLOCK — 1:2 표현을 옮긴 문자 → 블록 안 문자의 1:2 표현도 옮긴 자리', async () => {
    let src = '';
    const t = setup((x) => {
      src = annoIn(x.a, 'TEXT', 0, ['1:1', '1:2']);
      moveRep(x.a, src, '1:2', 20, 5);
    });
    const s = { at: at(t.a, src), rep: repAt(t.a, src, '1:2') };
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    await feed(t.h, 'PASTEBLOCK', ['100,0']);
    const def = [...t.b.doc.blocks.values()].find((b) => /^A\$C/i.test(b.name));
    expect(def, '붙인 블록 정의(시험 전제)').toBeTruthy();
    const e = def!.entities.find((x) => x.type === 'TEXT')!;
    const ins = e as Entity & { insert: P };
    const r = { names: [...(annoState(t.b.doc, e)?.scales ?? [])].sort(), at: { x: r6(ins.insert.x), y: r6(ins.insert.y) }, rep: repOf(t.b, e, '1:2') };
    console.log(`687 (ㅂ) ${JSON.stringify(r)}`);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(r.rep, '블록 안 1:2 자리 = 원본 1:2 자리 + (블록 안 자리 − 원본 자리)').toEqual({ x: r6(s.rep.x + r.at.x - s.at.x), y: r6(s.rep.y + r.at.y - s.at.y) });
  });

  it('(ㅅ) 대조 — 같은 도면 COPYCLIP → PASTECLIP(원본 그대로) → 옮긴 1:2 자리(683차 그대로)', async () => {
    let src = '';
    const t = setup((x) => {
      src = annoIn(x.a, 'TEXT', 0, ['1:1', '1:2']);
      moveRep(x.a, src, '1:2', 20, 5);
    });
    const s = { at: at(t.a, src), rep: repAt(t.a, src, '1:2') };
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    const made = await paste(t, t.a);
    const r = report('(ㅅ)', t.a, made[0]!, s);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(r.rep).toEqual(r.want);
    expect(repAt(t.a, src, '1:2'), '원본 그대로').toEqual(s.rep);
  });

  it('(ㅇ) 대조 — 옮기지 않은 문자 다른 도면 PASTECLIP → 1:2 표현은 지금 자리, 높이 그대로(666차 그대로)', async () => {
    let src = '';
    const t = setup((x) => (src = annoIn(x.a, 'TEXT', 0, ['1:1', '1:2'])));
    const s = { at: at(t.a, src), rep: repAt(t.a, src, '1:2') };
    expect(s.rep, '옮기지 않음(시험 전제)').toEqual(s.at);
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    const made = await paste(t, t.b);
    const r = report('(ㅇ)', t.b, made[0]!, s);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(r.rep).toEqual(r.want);
    expect((t.b.doc.entityIndex.get(made[0]!) as Entity & { height: number }).height).toBe(2.5);
  });

  it('(ㅈ) 다른 도면 PASTECLIP → 명령 취소 한 번(U) → 붙인 문자가 돌아가고 받는 도면 목록 그대로', async () => {
    let src = '';
    const t = setup((x) => {
      src = annoIn(x.a, 'TEXT', 0, ['1:1', '1:2']);
      moveRep(x.a, src, '1:2', 20, 5);
    });
    const list = listOf(t.b);
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    const before = annos(t.b);
    await paste(t, t.b);
    await feed(t.h, 'U', []);
    expect({ annos: annos(t.b), list: listOf(t.b) }).toEqual({ annos: before, list });
  });
});
