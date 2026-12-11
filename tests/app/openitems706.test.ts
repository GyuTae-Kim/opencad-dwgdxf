// @vitest-environment jsdom
/**
 * 706차 ②③ — 리드가 고른 705차 다음 후보와 700차 전수 셈 「남음」의 다음 열린 항목.
 * ② PDFCLIP·CLIP이 미리 고른 언더레이를 쓰지 않고 객체 하나를 다시 물었다(imageclip.ts clipCommand — 인자 또는 객체 물음).
 *    Autodesk 「To Clip a PDF Underlay」: 「Select a PDF underlay. Right-click in the drawing area and click Clip PDF.」 — 다음 단계가 곧 경계 옵션.
 *    → 미리 고른 그 종류 하나면 그것으로 곧장 옵션 물음(PDFLAYERS 꼴). CLIP은 같은 원칙(보내 받는 XCLIP·VPCLIP은 이미 고른 객체를 씀).
 *    대조: 고른 것 없음·둘·다른 종류면 객체 물음 그대로, 잠긴 도면층이면 알림 뒤 끝(705차 가드와 같음).
 * ③ 637차 다음 후보 ①(= 636차 ①): 치수 스타일 관리자 「수정」 확인이 스타일 표와 그 스타일 치수 다시 짓기를 따로 확정해
 *    U 한 번이 다시 짓기만 되돌리고 스타일은 바뀐 채였다. Autodesk 「U (Command)」: 「Reverses the most recent operation.」 → 한 단계.
 * 진짜 App(makeApp), 화면·명령행·엔진·글꼴은 가짜. 시계는 읽지 않는다(vi.waitFor).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DimensionEntity, Entity, UnderlayEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { registerDimStyleCommands } from '../../src/app/dimstyle';
import { registerDrawCommands } from '../../src/app/draw';
import { registerImageClipCommands } from '../../src/app/imageclip';
import { line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(async () => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  await settle();
});

/** 조건을 마감(3초) 안에서 기다림 — 시험 파일은 시계를 읽지 않음(vi.waitFor) */
async function until(cond: () => boolean, what: string): Promise<void> {
  await vi.waitFor(() => expect(cond(), what).toBe(true), { timeout: 3000, interval: 5 });
}

function setup(): RealApp {
  // jsdom에는 캔버스 그리기가 없다(미리보기는 그리지 않고 넘어간다)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  const h = makeApp();
  registerCommands(h.app);
  registerDrawCommands(h.app);
  registerImageClipCommands(h.app);
  registerDimStyleCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  return h;
}

/** 모형 공간에 객체를 넣는다(고르지 않음) */
function put(h: RealApp, e: Entity): string {
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  return e.handle;
}

// ---------------------------------------------------------------------------
// ② PDFCLIP·CLIP 미리 고름
// ---------------------------------------------------------------------------

const LOCKED_LINE = '잠긴 도면층의 객체 1개는 뺐습니다.';
const ASK_PDF = '자를 PDF 언더레이 선택:';
const ASK_ANY = '자를 객체 선택:';
const OPTIONS = '자르기 옵션 입력';

const underlay = (): UnderlayEntity =>
  ({
    ...entityDefaults(),
    type: 'PDFUNDERLAY',
    handle: '',
    layer: '0',
    definition: '',
    insert: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    rotation: 0,
    flags: 0,
    contrast: 50,
    fade: 0,
    clipBoundary: [],
  }) as UnderlayEntity;

/** 고를 것을 고르고 명령을 돌려 첫 물음 글(없으면 null)과 잠금 알림을 적은 뒤 취소 */
async function firstAsk(h: RealApp, name: string, picked: string[]): Promise<{ ask: string | null; locked: boolean }> {
  h.st.selection.clear();
  for (const x of picked) h.st.selection.add(x);
  const before = h.out().length;
  void h.app.run(name);
  await until(() => !h.app.busyCommand || !!h.app.pendingInput, `${name} 물음 또는 끝`);
  const p = h.app.pendingInput;
  const ask = p ? (p.prompt.startsWith(OPTIONS) ? OPTIONS : p.prompt) : null;
  const locked = h.out().slice(before).some((l) => l.includes(LOCKED_LINE));
  if (h.app.busyCommand) h.app.cancel();
  await until(() => !h.app.busyCommand, `${name} 끝남`);
  await settle();
  return { ask, locked };
}

describe('706차 ②: PDFCLIP·CLIP은 미리 고른 언더레이 하나로 곧장 자르기 옵션(AutoCAD 「To Clip a PDF Underlay」)', () => {
  it('미리 고른 언더레이 — PDFCLIP·CLIP 모두 객체를 다시 묻지 않고 「자르기 옵션 입력」', async () => {
    const h = setup();
    const u = put(h, underlay());
    expect({ pdfclip: await firstAsk(h, 'PDFCLIP', [u]), clip: await firstAsk(h, 'CLIP', [u]) }).toEqual({
      pdfclip: { ask: OPTIONS, locked: false },
      clip: { ask: OPTIONS, locked: false },
    });
  });

  it('대조: 고른 것 없음·언더레이 둘·선 하나면 객체 물음 그대로', async () => {
    const h = setup();
    const u = put(h, underlay());
    const v = put(h, underlay());
    const l = put(h, line(0, 0, 10, 0));
    expect({
      none: await firstAsk(h, 'PDFCLIP', []),
      two: await firstAsk(h, 'PDFCLIP', [u, v]),
      line: await firstAsk(h, 'PDFCLIP', [l]),
      clipNone: await firstAsk(h, 'CLIP', []),
      clipLine: await firstAsk(h, 'CLIP', [l]),
    }).toEqual({
      none: { ask: ASK_PDF, locked: false },
      two: { ask: ASK_PDF, locked: false },
      line: { ask: ASK_PDF, locked: false },
      clipNone: { ask: ASK_ANY, locked: false },
      clipLine: { ask: ASK_ANY, locked: false },
    });
  });

  it('대조: 미리 고른 언더레이가 잠긴 도면층이면 알림 뒤 끝(다음 물음 없음 — 705차 잠금 가드와 같음), gen 그대로', async () => {
    const h = setup();
    const u = put(h, underlay());
    Object.assign(h.doc.layers.get('0')!, { locked: true });
    const gen = h.st.gen;
    const r = await firstAsk(h, 'PDFCLIP', [u]);
    expect({ ...r, same: h.st.gen === gen }).toEqual({ ask: null, locked: true, same: true });
  });
});

// ---------------------------------------------------------------------------
// ③ 치수 스타일 관리자 「수정」 — U 한 단계
// ---------------------------------------------------------------------------

const P = (x: number, y: number, z = 0) => ({ x, y, z });

/** 블록 없는 회전 치수(annoheight551 꼴) */
const dim = (style: string): DimensionEntity =>
  ({
    ...entityDefaults(),
    type: 'DIMENSION',
    handle: '',
    block: '',
    dimStyle: style,
    dimType: 0,
    defPoint: P(0, 10),
    textMid: P(5, 12),
    defPoint2: P(0, 0),
    defPoint3: P(10, 0),
    defPoint4: P(0, 0),
    defPoint5: P(0, 0),
    text: '',
    measurement: 10,
    rotation: 0,
    obliqueAngle: 0,
    textRotation: 0,
    horizontalDirection: 0,
    attachment: 5,
    leaderLength: 0,
    lineSpacingStyle: 1,
    lineSpacingFactor: 1,
  }) as DimensionEntity;

const dialogOf = (label: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => d.getAttribute('aria-label')?.startsWith(label));
const press = (root: ParentNode | undefined, text: string) => [...(root?.querySelectorAll<HTMLButtonElement>('button') ?? [])].find((b) => b.textContent === text)?.click();

/** DIMSTYLE → 수정... → 1차 단위 정밀도에 text → 확인 → 관리자 닫기. 고친 스타일 이름 */
async function modifyPrecision(h: RealApp, text: string): Promise<string> {
  void h.app.run('DIMSTYLE');
  await settle();
  press(dialogOf('치수 스타일 관리자'), '수정...');
  await settle();
  const dlg = dialogOf('치수 스타일 수정: ');
  const name = dlg?.getAttribute('aria-label')?.slice('치수 스타일 수정: '.length) ?? '';
  [...(dlg?.querySelectorAll<HTMLButtonElement>('[role=tab]') ?? [])].find((b) => b.textContent === '1차 단위')?.click();
  const f = dlg?.querySelector<HTMLInputElement>('input[aria-label="정밀도(소수 자릿수)"]');
  if (f) {
    f.value = text;
    f.dispatchEvent(new Event('change'));
  }
  press(dlg?.querySelector('footer') ?? undefined, '확인');
  await settle();
  press(dialogOf('치수 스타일 관리자')?.querySelector('footer') ?? undefined, '닫기');
  await until(() => !h.app.busyCommand, 'DIMSTYLE 끝남');
  await settle();
  return name;
}

async function feed(h: RealApp, cmd: string): Promise<void> {
  void h.app.run(cmd);
  await until(() => !h.app.busyCommand, `${cmd} 끝남`);
  await settle();
}

describe('706차 ③: 치수 스타일 관리자 「수정」 확인은 U 한 번에 스타일과 그 스타일 치수가 함께 돌아감(AutoCAD 「U (Command)」)', () => {
  it('그 스타일을 쓰는 치수가 있는 「수정」 — U 한 번이 스타일·머리말·치수를 모두 앞으로, REDO는 모두 뒤로', async () => {
    const h = setup();
    const cur = String(h.doc.header.get('$DIMSTYLE') ?? 'Standard');
    const d = put(h, dim(cur));
    const key = tableKey(cur);
    const snap = () => ({ style: JSON.stringify(h.doc.dimStyles.get(key)), dec: h.doc.header.get('$DIMDEC'), block: (h.doc.entityIndex.get(d) as DimensionEntity).block });
    const before = snap();
    const name = await modifyPrecision(h, '1');
    const after = snap();
    await feed(h, 'U');
    const undone = snap();
    await feed(h, 'REDO');
    const redone = snap();
    expect({
      name: name === cur,
      styleChanged: after.style !== before.style,
      regen: after.block !== before.block,
      undoStyle: undone.style === before.style,
      undoHeader: undone.dec === before.dec,
      undoDim: undone.block === before.block,
      redoStyle: redone.style === after.style,
      redoDim: redone.block === after.block,
    }).toEqual({ name: true, styleChanged: true, regen: true, undoStyle: true, undoHeader: true, undoDim: true, redoStyle: true, redoDim: true });
  });

  it('대조: 치수가 없는 스타일 「수정」 — U 한 번이 스타일을 되돌림(전에도 같음)', async () => {
    const h = setup();
    const cur = String(h.doc.header.get('$DIMSTYLE') ?? 'Standard');
    const key = tableKey(cur);
    const style = () => JSON.stringify(h.doc.dimStyles.get(key));
    const before = style();
    await modifyPrecision(h, '1');
    const changed = style() !== before;
    await feed(h, 'U');
    expect({ changed, undone: style() === before }).toEqual({ changed: true, undone: true });
  });
});
