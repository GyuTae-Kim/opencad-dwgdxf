// @vitest-environment jsdom
/**
 * 688차 ⓪(리드가 정함 — 687차 위험 ROADMAP 687차 ⓑ): 687차부터 같은 도면에 붙인 주석 문자(TEXT·MTEXT)는 클립보드가 복사한 때 담은 레코드를
 * 받아(`adoptClipRecords`) 새 확장 사전에 주석 관리자만 둔다 — 전에는 `cloneRecordsForCopy`(`cloneChain`)가 관리자 밖 항목(AutoCAD 필드
 * ACAD_FIELD 사전 등)을 원본과 같은 핸들로 가리켰다(두 객체가 한 필드를 함께 쥠). 필드 붙은 주석 문자를 진짜 App으로 센다.
 * - 견줌: 주석 아닌 문자 붙여넣기·복사 길(`app/modify.ts` `prepareNew`)은 새 객체의 확장 사전을 모두 지운다(ACAD_FIELD 버림) — 앱 필드
 *   (확장 자료 OPENCAD_FIELD)와 표시 글은 객체에 따라간다. 주석 문자 사본도 그와 같아야 한다(같은 셈 두 곳 0).
 * - 셈: (ㄱ) 같은 도면 COPYCLIP → PASTECLIP 주석 TEXT + ACAD_FIELD (ㄴ) 같은 꼴 MTEXT (ㄷ) 다른 도면 PASTECLIP (ㄹ) 같은 도면 CUTCLIP → PASTECLIP
 *   (ㅁ) 대조 — 필드 없는 주석 TEXT (ㅂ) 대조 — 필드 있는 주석 아닌 TEXT (ㅅ) 앱 필드(OPENCAD_FIELD) 주석 TEXT (ㅇ) 687차 전 같은 도면 길 —
 *   붙인 사본에 옛 길이 부르던 `cloneRecordsForCopy`를 바로 불러 셈 (ㅈ) 같은 도면 COPY 명령(짝 원본 → `cloneRecordsForCopy` 길)
 * - 세는 길: 687차 clipreps687(두 도면·`feed`·주석 문자 차림), 필드 차림은 tests/dxf/field.fixture.ts 꼴(확장 사전 → ACAD_FIELD 사전 → TEXT → FIELD)
 * - 고치기 전 9 가운데 1 틀림: 붙여넣기 (ㄱ)~(ㅅ)는 687차 뒤 이미 맞음(가드 — 687차 전 같은 도면 길은 (ㅇ)처럼 원본 필드를 함께 쥠), (ㅈ) COPY는
 *   `cloneChain`이 ACAD_FIELD를 원본 핸들로 이어 함께 쥠 → 688차 고침(관리자 밖 항목은 잇지 않음 — (ㅇ)도 함께)
 * - 764차: 같은 도면의 사본은 필드를 버리지 않고 제 것(새 핸들)을 받는다 — 원본과 함께 쥐지 않는 것은 그대로다. 다른 도면에는 여전히 옮기지 않는다
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DictionaryObject, Entity, FieldObject, GenericObject } from '../../src/core/model';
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
import { addScales, cloneRecordsForCopy } from '../../src/edit/annoscale/edit';
import { fieldTemplate, withFieldTemplate } from '../../src/edit/field/store';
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
  a: DocState;
  b: DocState;
}

const VALUE = '2026-01-02';
const TEMPLATE = '%<\\AcVar Filename>%';

/** 편집 결과를 확정(작업 + 객체 바뀜) */
function put(st: DocState, before: Entity, r: { entity: Entity; ops: EditOp[] }): void {
  const ops: EditOp[] = [...r.ops];
  if (r.entity !== before) ops.push({ kind: 'modify', block: MODEL_SPACE, before, after: r.entity });
  st.session.commit({ label: 'TEST', ops });
}

function names(st: DocState, hd: string): string[] {
  return [...(annoState(st.doc, st.doc.entityIndex.get(hd)!)?.scales ?? [])].sort();
}

/** 모형에 문자(글 VALUE)를 더하고 핸들 — scales가 있으면 주석(첫 축척이 지금 표현) */
function textIn(st: DocState, kind: 'TEXT' | 'MTEXT', y: number, scales: string[]): string {
  const e: Entity = kind === 'MTEXT' ? { ...mtext(0, y, 2.5, 30), text: VALUE } : text(0, y, 2.5, 'Standard', VALUE);
  e.handle = st.session.newHandle();
  e.owner = st.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  if (!scales.length) return e.handle;
  let cur = st.doc.entityIndex.get(e.handle)!;
  put(st, cur, makeAnnotative(envFor(st), cur, scales[0]!));
  if (scales.length > 1) {
    cur = st.doc.entityIndex.get(e.handle)!;
    put(st, cur, addScales(envFor(st), cur, scales.slice(1)));
  }
  expect(names(st, e.handle), '축척 표현(시험 전제)').toEqual(scales.map((s) => s.toUpperCase()).sort());
  return e.handle;
}

const dict = (h: string, owner: string, entries: [string, string][], hardOwner = true): DictionaryObject => ({ type: 'DICTIONARY', handle: h, owner, reactors: [owner], entries: new Map(entries), hardOwner, cloning: 1 });

/** AutoCAD 필드(ACAD_FIELD 사전 → TEXT → 맨 위 FIELD)를 객체 확장 사전에 단다 — 확장 사전이 없으면 새로(읽은 AutoCAD 도면과 같은 꼴) */
function addAcadField(st: DocState, hd: string): string {
  const e = st.doc.entityIndex.get(hd)!;
  const ops: EditOp[] = [];
  const fd = st.session.newHandle();
  const top = st.session.newHandle();
  let xd = e.xdict?.toUpperCase();
  if (xd) {
    const old = st.doc.objects.get(xd) as DictionaryObject;
    ops.push({ kind: 'object', key: xd, before: old, after: { ...old, entries: new Map([...old.entries, ['ACAD_FIELD', fd]]) } });
  } else {
    xd = st.session.newHandle();
    ops.push({ kind: 'object', key: xd, before: null, after: dict(xd, hd, [['ACAD_FIELD', fd]]) });
    ops.push({ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, xdict: xd } });
  }
  const f: FieldObject = { evaluator: '_text', code: '%<\\_FldIdx 0>%', children: [], objects: [], evalOptions: 63, filingOptions: 0, state: 31, evalStatus: 2, errorCode: 0, errorMessage: '', valueString: VALUE };
  ops.push({ kind: 'object', key: fd, before: null, after: dict(fd, xd, [['TEXT', top]]) });
  ops.push({ kind: 'object', key: top, before: null, after: { type: 'FIELD', handle: top, owner: fd, reactors: [fd], field: f } as GenericObject });
  st.session.commit({ label: 'TEST', ops });
  expect(fieldOf(st, st.doc.entityIndex.get(hd)!), 'ACAD_FIELD(시험 전제)').toBe(fd);
  return fd;
}

/** 앱 필드(OPENCAD_FIELD 템플릿)를 단다 */
function addAppField(st: DocState, hd: string): void {
  const e = st.doc.entityIndex.get(hd)!;
  st.session.commit({ label: 'TEST', ops: [{ kind: 'modify', block: MODEL_SPACE, before: e, after: { ...e, xdata: withFieldTemplate(e.xdata, TEMPLATE, VALUE) } }] });
  expect(fieldTemplate(st.doc.entityIndex.get(hd)!), '앱 필드(시험 전제)').toBe(TEMPLATE);
}

function dictOf(st: DocState, h: string | undefined): DictionaryObject | undefined {
  const d = h ? st.doc.objects.get(h.toUpperCase()) : undefined;
  return d?.type === 'DICTIONARY' ? (d as DictionaryObject) : undefined;
}

/** 확장 사전의 ACAD_FIELD 항목이 가리키는 핸들 */
function fieldOf(st: DocState, e: Entity): string | null {
  for (const [k, v] of dictOf(st, e.xdict)?.entries ?? []) if (k.toUpperCase() === 'ACAD_FIELD') return v.toUpperCase();
  return null;
}

interface Seen {
  text: string;
  keys: string[];
  field: string | null;
  /** 사본 ACAD_FIELD가 원본 것과 같은 핸들(두 객체가 한 필드를 쥠) */
  shared: boolean;
  /** 원본 필드가 그대로 살아 있음 */
  origAlive: boolean | null;
  template: string | null;
}

/** 사본 셈(원본이 남았으면 원본 필드도) — 셈 글을 남김 */
function seen(tag: string, st: DocState, copy: string, orig: { st: DocState; hd: string } | null): Seen {
  const e = st.doc.entityIndex.get(copy)! as Entity & { text: string };
  const o = orig ? orig.st.doc.entityIndex.get(orig.hd) : undefined;
  const of = o ? fieldOf(orig!.st, o) : null;
  const field = fieldOf(st, e);
  const r: Seen = {
    text: e.text,
    keys: [...(dictOf(st, e.xdict)?.entries.keys() ?? [])].map((k) => k.toUpperCase()).sort(),
    field,
    shared: !!field && field === of && st === orig?.st,
    origAlive: o ? !!of && orig!.st.doc.objects.has(of) : null,
    template: fieldTemplate(e),
  };
  console.log(`688 ${tag} ${JSON.stringify(r)}`);
  return r;
}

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
  const b = new DocState(2, createNewDocument('metric'), 'b688.dwg', 0, 0);
  h.app.edits.attach(b);
  bindCommitHooks(h.app, b);
  h.app.docs.push(b);
  const t: Two = { h, a: h.st, b };
  prep(t);
  registerAnnoScaleCommands(h.app);
  return t;
}

async function use(t: Two, st: DocState): Promise<void> {
  t.h.app.activate(st);
  await settle();
  expect(t.h.app.active, '활성 도면(시험 전제)').toBe(st);
}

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

const texts = (st: DocState): string[] => (st.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => e.type === 'TEXT' || e.type === 'MTEXT').map((e) => e.handle);

async function paste(t: Two, st: DocState): Promise<string[]> {
  const before = new Set(texts(st));
  await feed(t.h, 'PASTECLIP', ['100,0']);
  return texts(st).filter((hd) => !before.has(hd));
}

const MGR = 'ACDBCONTEXTDATAMANAGER';

describe('688차 ⓪: 필드 붙은 주석 문자 붙여넣기 — 사본은 원본 필드를 함께 쥐지 않고 주석 아닌 문자 사본과 같다', () => {
  it('(ㄱ) 같은 도면 COPYCLIP → PASTECLIP 주석 TEXT + ACAD_FIELD → 사본은 관리자와 제 필드(764차), 원본 필드 그대로', async () => {
    let src = '';
    const t = setup((x) => {
      src = textIn(x.a, 'TEXT', 0, ['1:1', '1:2']);
      addAcadField(x.a, src);
    });
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    const made = await paste(t, t.a);
    expect(made.length, '붙인 문자 하나(시험 전제)').toBe(1);
    const r = seen('(ㄱ)', t.a, made[0]!, { st: t.a, hd: src });
    expect(names(t.a, made[0]!)).toEqual(['1:1', '1:2']);
    expect({ ...r, field: !!r.field }).toEqual({ text: VALUE, keys: ['ACAD_FIELD', MGR], field: true, shared: false, origAlive: true, template: null });
  });

  it('(ㄴ) 같은 꼴 MTEXT → 사본은 관리자와 제 필드(764차), 원본 필드 그대로', async () => {
    let src = '';
    const t = setup((x) => {
      src = textIn(x.a, 'MTEXT', 0, ['1:1', '1:2']);
      addAcadField(x.a, src);
    });
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    const made = await paste(t, t.a);
    expect(made.length).toBe(1);
    const r = seen('(ㄴ)', t.a, made[0]!, { st: t.a, hd: src });
    expect(names(t.a, made[0]!)).toEqual(['1:1', '1:2']);
    expect({ ...r, field: !!r.field }).toEqual({ text: VALUE, keys: ['ACAD_FIELD', MGR], field: true, shared: false, origAlive: true, template: null });
  });

  it('(ㄷ) 다른 도면 PASTECLIP → 사본은 관리자만(666차부터 같음)', async () => {
    let src = '';
    const t = setup((x) => {
      src = textIn(x.a, 'TEXT', 0, ['1:1', '1:2']);
      addAcadField(x.a, src);
    });
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    await use(t, t.b);
    const made = await paste(t, t.b);
    expect(made.length).toBe(1);
    const r = seen('(ㄷ)', t.b, made[0]!, { st: t.a, hd: src });
    expect(names(t.b, made[0]!)).toEqual(['1:1', '1:2']);
    expect(r).toEqual({ text: VALUE, keys: [MGR], field: null, shared: false, origAlive: true, template: null });
  });

  it('(ㄹ) 같은 도면 CUTCLIP → PASTECLIP → 사본은 관리자와 제 필드(764차)', async () => {
    let src = '';
    const t = setup((x) => {
      src = textIn(x.a, 'TEXT', 0, ['1:1', '1:2']);
      addAcadField(x.a, src);
    });
    await use(t, t.a);
    await feed(t.h, 'CUTCLIP', [[src]]);
    expect(t.a.doc.entityIndex.has(src), '잘라 냄(시험 전제)').toBe(false);
    const made = await paste(t, t.a);
    expect(made.length).toBe(1);
    const r = seen('(ㄹ)', t.a, made[0]!, null);
    expect(names(t.a, made[0]!)).toEqual(['1:1', '1:2']);
    expect({ ...r, field: !!r.field }).toEqual({ text: VALUE, keys: ['ACAD_FIELD', MGR], field: true, shared: false, origAlive: null, template: null });
  });

  it('(ㅁ) 대조 — 필드 없는 주석 TEXT 같은 도면 붙여넣기 → 관리자만', async () => {
    let src = '';
    const t = setup((x) => (src = textIn(x.a, 'TEXT', 0, ['1:1', '1:2'])));
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    const made = await paste(t, t.a);
    const r = seen('(ㅁ)', t.a, made[0]!, { st: t.a, hd: src });
    expect(r).toEqual({ text: VALUE, keys: [MGR], field: null, shared: false, origAlive: false, template: null });
  });

  it('(ㅂ) 대조 — 필드 있는 주석 아닌 TEXT 같은 도면 붙여넣기 → 사본은 제 필드(764차 — 전에는 버림), 원본 필드 그대로', async () => {
    let src = '';
    const t = setup((x) => {
      src = textIn(x.a, 'TEXT', 0, []);
      addAcadField(x.a, src);
    });
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    const made = await paste(t, t.a);
    expect(made.length).toBe(1);
    const r = seen('(ㅂ)', t.a, made[0]!, { st: t.a, hd: src });
    expect({ ...r, field: !!r.field }).toEqual({ text: VALUE, keys: ['ACAD_FIELD'], field: true, shared: false, origAlive: true, template: null });
  });

  it('(ㅅ) 앱 필드(OPENCAD_FIELD) 주석 TEXT 같은 도면 붙여넣기 → 템플릿이 사본에 따라감', async () => {
    let src = '';
    const t = setup((x) => {
      src = textIn(x.a, 'TEXT', 0, ['1:1', '1:2']);
      addAppField(x.a, src);
    });
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    const made = await paste(t, t.a);
    expect(made.length).toBe(1);
    const r = seen('(ㅅ)', t.a, made[0]!, { st: t.a, hd: src });
    expect(names(t.a, made[0]!)).toEqual(['1:1', '1:2']);
    expect({ keys: r.keys, field: r.field, template: r.template }).toEqual({ keys: [MGR], field: null, template: TEMPLATE });
    expect(fieldTemplate(t.a.doc.entityIndex.get(src)!), '원본 앱 필드 그대로').toBe(TEMPLATE);
  });

  // 고치기 전 셈: 이 길은 ACAD_FIELD를 원본과 같은 핸들로 가리켰다(keys ACAD_FIELD·관리자, shared true — 687차 전 같은 도면 붙여넣기와 COPY 길)
  it('(ㅇ) 687차 전 같은 도면 길(`cloneRecordsForCopy` — 지금도 COPY·PASTEBLOCK 길)을 붙인 사본에 바로 → 관리자만, 원본 필드를 함께 쥐지 않음', async () => {
    let src = '';
    const t = setup((x) => {
      src = textIn(x.a, 'TEXT', 0, ['1:1', '1:2']);
      addAcadField(x.a, src);
    });
    await use(t, t.a);
    await feed(t.h, 'COPYCLIP', [[src]]);
    const made = await paste(t, t.a);
    const o = t.a.doc.entityIndex.get(src)!;
    const c = t.a.doc.entityIndex.get(made[0]!)!;
    const old = cloneRecordsForCopy(envFor(t.a), { ...c, xdict: o.xdict }, o);
    const nd = old.ops.find((x) => x.kind === 'object' && x.key === old.entity.xdict) as { after: DictionaryObject } | undefined;
    const keys = [...(nd?.after.entries ?? new Map<string, string>())].map(([k, v]) => [k.toUpperCase(), v.toUpperCase()] as const);
    const fld = keys.find(([k]) => k === 'ACAD_FIELD')?.[1] ?? null;
    const r = { keys: keys.map(([k]) => k).sort(), field: fld, shared: !!fld && fld === fieldOf(t.a, o) };
    console.log(`688 (ㅇ) ${JSON.stringify(r)}`);
    expect(fieldOf(t.a, o), '원본 필드(시험 전제)').toBeTruthy();
    expect(r, '688차: 관리자 밖 항목은 잇지 않음').toEqual({ keys: [MGR], field: null, shared: false });
  });

  it('(ㅈ) 같은 도면 COPY 명령 주석 TEXT + ACAD_FIELD → 사본은 원본 필드를 함께 쥐지 않음(주석 아닌 문자 복사와 같음)', async () => {
    let src = '';
    const t = setup((x) => {
      src = textIn(x.a, 'TEXT', 0, ['1:1', '1:2']);
      addAcadField(x.a, src);
    });
    await use(t, t.a);
    const before = new Set(texts(t.a));
    await feed(t.h, 'COPY', [[src], '0,0', '100,0', '']);
    const made = texts(t.a).filter((hd) => !before.has(hd));
    expect(made.length, '복사본 하나(시험 전제)').toBe(1);
    const r = seen('(ㅈ)', t.a, made[0]!, { st: t.a, hd: src });
    expect(names(t.a, made[0]!)).toEqual(['1:1', '1:2']);
    expect({ ...r, field: !!r.field }).toEqual({ text: VALUE, keys: ['ACAD_FIELD', MGR], field: true, shared: false, origAlive: true, template: null });
  });
});
