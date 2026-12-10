// @vitest-environment jsdom
/**
 * 646차: 잠긴 도면층의 객체를 바꾸는 남은 편집 길(644차 다음 후보 — 글 편집·`filecmds-layout.ts` 고르기 등).
 * AutoCAD는 잠긴 도면층의 객체를 고를 수는 있어도 수정·지우기 명령에서 뺀다(도면층 잠금 도움말 — 643·644차와 같은 근거).
 * MVSETUP은 AutoLISP 루틴이 ERASE로 지우므로 ERASE처럼 잠긴 도면층 객체가 빠진다.
 * - 틀림(고침): CHSPACE(공간 변경)와 MVSETUP 객체 삭제(D — 작성(C)·제목 블록(T) 옵션)가 고르기를 거르지 않아
 *   잠긴 도면층의 선을 다른 공간으로 옮기거나(지우고 새 핸들로 더함) 지웠다 — 이제 `unlockedOnly`(app/layers.ts)로 거른다.
 * - 같음(대조): 글 편집 — TEXTEDIT 인자 핸들(두 번 누르기·특성 팔레트가 지나는 길)·TEXTEDIT 고르기·SCALETEXT·JUSTIFYTEXT는 이미 거른다.
 * - 같음(가드): 잠기지 않은 도면층이면 모든 꼴이 바꾼다.
 * 셈 틀: 643차 `lockedit643`(고르기 요청에 핸들로 답함)·638차 `mvsetupdocs638`(배치로 옮김)·`annotedit/app`(TEXTEDIT 제자리 편집기).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, Layer, TextEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerEditCommands } from '../../src/app/editcmds';
import { registerFileLayoutCommands } from '../../src/app/filecmds-layout';
import { registerModify2Commands } from '../../src/app/modify2';
import { layoutViewports } from '../../src/app/scene';
import { registerTextCommands } from '../../src/app/textedit/commands';
import { activeEditor } from '../../src/app/textedit/editor';
import { registerViewportCommands } from '../../src/app/vpcmds';
import { line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  activeEditor()?.cancel();
  document.body.replaceChildren();
});

const LOCKED_NOTE = '잠긴 도면층의 객체 1개는 뺐습니다.';

/** 고르기 요청(select)에 그 객체 핸들로 답함 */
const SEL = { sel: true } as const;
/** 객체 하나 요청(entity)에 그 객체 핸들로 답함 */
const PICK = { pick: true } as const;
/** 제자리 글 편집기가 열려 있으면 글을 「바뀜」으로 바꾸고 Enter */
const EDIT = { edit: true } as const;
type Step = string | typeof SEL | typeof PICK | typeof EDIT;

const text = (): TextEntity => ({ ...entityDefaults(), type: 'TEXT', handle: '', insert: { x: 0, y: 0, z: 0 }, height: 2.5, text: 'abc', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', generation: 0, halign: 0, valign: 0 });

/** 도면층 L(locked면 잠금)을 만든 진짜 App */
function makeLockApp(locked: boolean): RealApp {
  const h = makeApp();
  registerEditCommands(h.app);
  registerTextCommands(h.app);
  registerModify2Commands(h.app);
  registerViewportCommands(h.app);
  registerFileLayoutCommands(h.app, (c) => h.app.register(c));
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  // 시험의 가짜 글꼴로는 배치하지 못한다: 문자 범위만 대략(annotedit/app 꼴)
  h.app.text.layoutMText = ((p: { height: number; text: string }) => ({ glyphs: [], lines: [], minX: 0, minY: -p.height, maxX: p.text.length * p.height, maxY: 0 })) as never;
  const base = h.doc.layers.get('0')!;
  const layer: Layer = { ...structuredClone(base), name: 'L', handle: h.st.session.newHandle(), locked };
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: 'L', before: null, after: layer }] });
  return h;
}

/** 도면층 L에 객체 하나를 그 블록(공간)에 더함 */
function addOnL(h: RealApp, key: string, e: Entity): string {
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(key)!.recordHandle;
  e.layer = 'L';
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: key, entity: e }] });
  return e.handle;
}

/** 첫 배치로 옮김 — 가짜 엔진은 배치 장면을 짓지 않으므로 모형 장면을 그 자리에 둠(638차 toLayout 꼴 — 시험 준비, 셈 밖) */
async function toLayout(h: RealApp): Promise<string> {
  const st = h.st;
  const lay = st.layouts.filter((l) => tableKey(l.blockName) !== MODEL_SPACE).sort((x, y) => x.tabOrder - y.tabOrder)[0];
  expect(lay, '배치(시험 전제)').toBeTruthy();
  const key = tableKey(lay!.blockName);
  // 모형 장면은 범위만(askvalue480·vpzoom 꼴 — MVIEW의 `ensureScene(MODEL_SPACE)`가 짓기를 건너뜀), 배치 자리는 637차 undoredo637 toLayout 꼴
  if (!st.scenes.has(MODEL_SPACE)) st.scenes.set(MODEL_SPACE, { bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 } } as never);
  if (!st.scenes.has(key)) st.scenes.set(key, st.scenes.get(MODEL_SPACE)!);
  await h.app.setSpace(lay!.blockName);
  expect(st.onLayout, '배치로 옮김(시험 전제)').toBe(true);
  return key;
}

function typeInto(t: string): void {
  const box = document.querySelector('.te-box') as HTMLElement;
  const span = box.querySelector('.te-r');
  if (span) span.firstChild!.nodeValue = t;
  else box.firstElementChild!.replaceChildren(document.createTextNode(t));
  box.dispatchEvent(new InputEvent('input', { bubbles: true }));
}

async function feed(h: RealApp, hd: string, cmd: string, steps: Step[], arg?: string): Promise<void> {
  void h.app.run(cmd, arg);
  await settle();
  for (const s of steps) {
    if (s === EDIT) {
      const box = document.querySelector('.te-box') as HTMLElement | null;
      if (box) {
        typeInto('바뀜');
        box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await settle();
      }
      continue;
    }
    if (!h.app.pendingInput) break;
    if (typeof s === 'string') h.app.submitInput(s);
    else {
      const req = (h.app as unknown as { request: { kind: string; resolve(r: unknown): void } | null }).request;
      expect(req?.kind).toBe(s === SEL ? 'select' : 'entity');
      req!.resolve(s === SEL ? { handles: [hd] } : { handle: hd, point: { x: 0, y: 0 } });
    }
    await settle();
  }
}

interface Case {
  name: string;
  /** 배치(종이 공간)의 선이면 true, 아니면 모형 공간의 문자 */
  layout: boolean;
  cmd: string;
  steps: Step[];
  /** 명령 인자로 그 핸들을 줌(두 번 누르기·특성 팔레트 길) */
  argHandle?: boolean;
}

/** 잠금을 거르지 않던 편집 길(고침) */
const CASES: Case[] = [
  { name: 'CHSPACE 배치 → 모형', layout: true, cmd: 'CHSPACE', steps: [SEL] },
  { name: 'MVSETUP 작성(C) 객체 삭제(D)', layout: true, cmd: 'MVSETUP', steps: ['C', 'D', SEL, ''] },
  { name: 'MVSETUP 제목 블록(T) 객체 삭제(D)', layout: true, cmd: 'MVSETUP', steps: ['T', 'D', SEL, ''] },
];

/** 이미 거르는 글 편집 길(대조) */
const GUARDS: Case[] = [
  { name: 'TEXTEDIT 인자 핸들(두 번 누르기·팔레트 길)', layout: false, cmd: 'TEXTEDIT', steps: [EDIT], argHandle: true },
  { name: 'TEXTEDIT 고르기', layout: false, cmd: 'TEXTEDIT', steps: [PICK, EDIT, ''] },
  { name: 'SCALETEXT 모형 높이 5', layout: false, cmd: 'SCALETEXT', steps: [SEL, '', '5'] },
  { name: 'JUSTIFYTEXT 오른쪽(R)', layout: false, cmd: 'JUSTIFYTEXT', steps: [SEL, 'R'] },
];

async function count(c: Case, locked: boolean): Promise<{ changed: boolean; pending: boolean; out: string[] }> {
  const h = makeLockApp(locked);
  let hd: string;
  if (c.layout) {
    const key = await toLayout(h);
    const st = h.st;
    if (!layoutViewports(st.doc, st.layoutFor(st.displaySpace)!).length) await feed(h, '', 'MVIEW', ['0,0', '100,100']);
    expect(layoutViewports(st.doc, st.layoutFor(st.displaySpace)!).length, '배치의 뷰포트 하나(시험 전제)').toBe(1);
    hd = addOnL(h, key, Object.assign(line(10, 10, 60, 10), { paperSpace: true }));
  } else hd = addOnL(h, MODEL_SPACE, text());
  const before = JSON.stringify(h.doc.entityIndex.get(hd));
  await feed(h, hd, c.cmd, c.steps, c.argHandle ? hd : undefined);
  const after = JSON.stringify(h.doc.entityIndex.get(hd));
  const r = { changed: !h.doc.entityIndex.has(hd) || before !== after, pending: !!h.app.pendingInput, out: h.out().slice(-4) };
  console.log(`646 ${c.name} ${locked ? '잠김' : '풀림'}: ${JSON.stringify(r)}`);
  return r;
}

async function lockedKept(c: Case): Promise<void> {
  const r = await count(c, true);
  expect(r.pending).toBe(false);
  expect(r.changed).toBe(false);
  expect(r.out.join('\n')).toContain(LOCKED_NOTE);
}

async function unlockedChanged(c: Case): Promise<void> {
  const r = await count(c, false);
  expect(r.pending).toBe(false);
  expect(r.changed).toBe(true);
}

describe('646차: 잠긴 도면층의 객체 — 공간·배치 편집 길이 빼고 바꾸지 않음', () => {
  it.each(CASES)('$name', lockedKept);
});

describe('646차: 같은 셈 — 이미 거르는 글 편집 길(대조)', () => {
  it.each(GUARDS)('$name 잠김', lockedKept);
});

describe('646차: 잠기지 않은 도면층의 객체는 그대로 바꿈(가드)', () => {
  it.each([...CASES, ...GUARDS])('$name 풀림', unlockedChanged);
});
