// @vitest-environment jsdom
/**
 * 705차 ②③: PDF 언더레이 — 리드가 고른 702·703차 다음 후보 둘.
 * ② PDF 기본에서 숨은 도면층을 PDFLAYERS로 모두 켠 재지정(`layerOff` 빈 목록)이 그림에 나오는가.
 *    Autodesk 「Underlay Layers Dialog Box」: 「When a layer is on it is visible and available for plotting.」 ·
 *    「About Controlling the Display of Layers in an Underlay」: 「By default, all visible layers of an underlay are turned on when you attach the file.」
 *    → 처음은 PDF에서 보이는 도면층만 켬(지금과 같음), 상자에서 켠 도면층은 보여야 한다. 전에는 끈 식별자가 빈 재지정을 PDF 기본 표시로 그려
 *    기본에서 숨은 도면층이 그대로 숨었다(pdfraster rasterPage).
 * ③ 잠긴 도면층의 언더레이를 바꾸는 다른 언더레이 명령(703차 다음 후보) — Autodesk 「About Locking the Objects on a Layer」
 *    (「none of the objects on that layer can be modified」 — 703차 인용): PDFADJUST(`selectOf`)·PDFCLIP·CLIP(`clipCommand`)이 이미
 *    `unlockedOnly`로 거른다 → 풀림 — 같음, 가드(잠김이면 알림·다음 물음 없음·gen 그대로, 대조는 다음 물음).
 * 세는 길: 703차 openitems703(진짜 App·PDF 언더레이·linkPdfFiles). PDF 해석기(pdfjs-dist)만 가짜로 두고 앱의 openPdf·pdfLayers·rasterPage는 진짜로 돈다
 * (가짜 PDF: 도면층 A 처음 보임·B 처음 숨음, 쪽 그리기가 받은 보임 설정을 적음).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { UnderlayEntity } from '../../src/core/model';
import { entityDefaults } from '../../src/core/model';
import type { DocState } from '../../src/app/docstate';
import { registerCommands } from '../../src/app/commands';
import { registerEditCmds2Image } from '../../src/app/editcmds2-image';
import { registerImageClipCommands } from '../../src/app/imageclip';
import { linkPdfFiles } from '../../src/app/refs';
import { bindCommitHooks } from '../../src/app/hooks';
import { type RealApp, makeApp, settle } from '../polish/real-app';

/** 가짜 PDF: 도면층 둘(A 처음 보임·B 처음 숨음) · 쪽 그리기마다 받은 보임 설정(없으면 'default' — PDF 기본) */
const ctl = vi.hoisted(() => {
  type Vis = Record<string, boolean>;
  const renders: (Vis | 'default')[] = [];
  const config = () => {
    const vis: Vis = { L1: true, L2: false };
    const names: Record<string, string> = { L1: 'A', L2: 'B' };
    return {
      vis,
      setVisibility(id: string, v: boolean) {
        vis[id] = v;
      },
      *[Symbol.iterator]() {
        for (const id of Object.keys(vis)) yield [id, { name: names[id], visible: vis[id] }] as const;
      },
    };
  };
  const pdf = {
    numPages: 1,
    getOptionalContentConfig: async () => config(),
    getPage: async () => ({
      getViewport: ({ scale }: { scale: number }) => ({ width: 100 * scale, height: 50 * scale }),
      render: (p: { optionalContentConfigPromise?: Promise<{ vis: Vis }> }) => ({
        promise: (async () => {
          const c = await p.optionalContentConfigPromise;
          renders.push(c ? { ...c.vis } : 'default');
        })(),
      }),
      cleanup() {},
    }),
  };
  return { renders, pdf };
});

vi.mock('pdfjs-dist', () => ({
  GlobalWorkerOptions: {},
  getDocument: () => ({ promise: Promise.resolve(ctl.pdf), destroy: async () => {} }),
}));
vi.mock('pdfjs-dist/build/pdf.worker.min.mjs?url', () => ({ default: 'pdf.worker.min.mjs' }));
vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** 조건을 마감(3초) 안에서 기다림 — 시험 파일은 시계를 읽지 않음(vi.waitFor) */
async function until(cond: () => boolean, what: string): Promise<void> {
  await vi.waitFor(() => expect(cond(), what).toBe(true), { timeout: 3000, interval: 5 });
}

const BOX = '.dialog-back input[type="checkbox"]';
const LOCKED_LINE = '잠긴 도면층의 객체 1개는 뺐습니다.';

const pdfFile = (name: string): File => {
  const f = new File(['%PDF-1.4'], name);
  Object.defineProperty(f, 'arrayBuffer', { configurable: true, value: async () => new TextEncoder().encode('%PDF-1.4').buffer });
  return f;
};

/** 도면 하나에 plan705.pdf 1쪽 정의와 도면층 0의 언더레이 하나 — PDF를 이어 둠(처음 그림 = PDF 기본) */
async function setupPdf(): Promise<{ h: RealApp; st: DocState; u: string }> {
  // 진짜 rasterPage가 만드는 캔버스·그림(jsdom에 없음)만 대신
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({} as never);
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close() {} }));
  const h = makeApp();
  registerCommands(h.app);
  registerEditCmds2Image(h.app);
  registerImageClipCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  h.app.edits.attach(h.st);
  bindCommitHooks(h.app, h.st);
  Object.assign(h.app.view.renderer as object, { gl: { MAX_TEXTURE_SIZE: 0x0d33, getParameter: () => 4096 }, setImage: () => {} });
  Object.assign(h.app.engine as object, { images: () => {} });
  const st = h.st;
  st.doc.objects.set('F705', { type: 'PDFDEFINITION', handle: 'F705', fileName: 'C:\\plans\\plan705.pdf', name: '1' } as never);
  const u = {
    ...entityDefaults(),
    type: 'PDFUNDERLAY',
    handle: st.session.newHandle(),
    layer: '0',
    definition: 'F705',
    insert: { x: 0, y: 0, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    rotation: 0,
    flags: 0,
    contrast: 50,
    fade: 0,
    clipBoundary: [],
  } as UnderlayEntity;
  st.session.commit({ label: 'ADD', ops: [{ kind: 'add', block: st.space, entity: u }] });
  ctl.renders.length = 0;
  await linkPdfFiles(h.app, [pdfFile('plan705.pdf')]);
  await settle();
  return { h, st, u: u.handle };
}

const offOf = (st: DocState, handle: string): string[] | undefined => (st.doc.entityIndex.get(handle) as UnderlayEntity).layerOff;

/** 미리 고른 언더레이에 PDFLAYERS — 상자의 처음 켬(이름 → 켬)을 적고, on에 든 이름만 켜고 확인. 확인 뒤 새 그림이 있으면 기다림 */
async function setLayers(t: { h: RealApp; st: DocState; u: string }, on: string[]): Promise<{ initial: Record<string, boolean>; layerOff: string[] | undefined; last: Record<string, boolean> | 'default' | undefined }> {
  const { h, st } = t;
  st.selection.clear();
  st.selection.add(t.u);
  const before = ctl.renders.length;
  void h.app.run('PDFLAYERS');
  await until(() => document.querySelectorAll(BOX).length > 0, 'PDFLAYERS 상자');
  const boxes = Array.from(document.querySelectorAll<HTMLInputElement>(BOX));
  const initial = Object.fromEntries(boxes.map((c) => [c.getAttribute('aria-label') ?? '', c.checked]));
  for (const c of boxes) c.checked = on.includes(c.getAttribute('aria-label') ?? '');
  Array.from(document.querySelectorAll<HTMLButtonElement>('.dialog-back button'))
    .find((b) => b.textContent === '확인')!
    .click();
  await until(() => !h.app.busyCommand, 'PDFLAYERS 끝남');
  await settle();
  document.body.replaceChildren();
  return { initial, layerOff: offOf(st, t.u), last: ctl.renders.length > before ? ctl.renders.at(-1) : undefined };
}

describe('705차 ②: PDF 기본에서 숨은 도면층을 PDFLAYERS로 켜면 그림에 나옴(Underlay Layers — 켠 도면층은 보임)', () => {
  it('ㄱ 기본에서 숨은 B까지 모두 켬 → 재지정(빈 목록)으로 A·B 모두 보이게 그림', async () => {
    const t = await setupPdf();
    const r = await setLayers(t, ['A', 'B']);
    expect(r).toEqual({ initial: { A: true, B: false }, layerOff: [], last: { L1: true, L2: true } });
  });

  it('ㄴ 대조: A를 끄고 B를 켬 → A 숨김·B 보임', async () => {
    const t = await setupPdf();
    const r = await setLayers(t, ['B']);
    expect(r).toEqual({ initial: { A: true, B: false }, layerOff: ['L1'], last: { L1: false, L2: true } });
  });

  it('ㄷ 대조: 붙인 처음은 PDF 기본 그림(보이는 도면층만 — 「all visible layers … turned on when you attach」), PDF 기본과 같게 고르면 재지정 없음·새 그림 없음', async () => {
    const t = await setupPdf();
    const first = [...ctl.renders];
    const r = await setLayers(t, ['A']);
    expect({ first, ...r }).toEqual({ first: ['default'], initial: { A: true, B: false }, layerOff: undefined, last: undefined });
  });
});

// ---------------------------------------------------------------------------
// ③ 잠긴 도면층 언더레이 — PDFADJUST·PDFCLIP·CLIP(풀림 — 같음, 가드)
// ---------------------------------------------------------------------------

/** 도면층 0을 잠그거나 풂 */
const lock = (st: DocState, on: boolean): void => void Object.assign(st.doc.layers.get('0')!, { locked: on });

/**
 * 명령을 돌림 — how: 'pre'(미리 고름) · 'pick'(객체 하나 물음에 그 언더레이). 다음 물음(점·키워드)이 나오면 그 물음 글을 적고 취소.
 * 잠금 알림이 나왔는지·gen이 그대로인지
 */
async function tryCommand(t: { h: RealApp; st: DocState; u: string }, name: string, how: 'pre' | 'pick'): Promise<{ next: string | null; line: boolean; same: boolean }> {
  const { h, st } = t;
  st.selection.clear();
  if (how === 'pre') st.selection.add(t.u);
  const gen = st.gen;
  const before = h.out().length;
  void h.app.run(name);
  let first: unknown = null;
  if (how === 'pick') {
    await until(() => h.app.pendingInput?.kind === 'entity', `${name} 객체 물음`);
    first = h.app.pendingInput;
    (first as { resolve: (v: unknown) => void }).resolve({ handle: t.u, point: { x: 0, y: 0 } });
    await settle();
  }
  await until(() => !h.app.busyCommand || (!!h.app.pendingInput && h.app.pendingInput !== first), `${name} 끝남 또는 다음 물음`);
  const p = h.app.pendingInput;
  const next = p && p !== first ? p.prompt : null;
  if (h.app.busyCommand) h.app.cancel();
  await until(() => !h.app.busyCommand, `${name} 끝남`);
  await settle();
  return { next, line: h.out().slice(before).some((l) => l.includes(LOCKED_LINE)), same: st.gen === gen };
}

describe('705차 ③: 잠긴 도면층의 언더레이는 PDFADJUST·PDFCLIP·CLIP도 고치지 않음(이미 거름 — 가드)', () => {
  // PDFCLIP·CLIP은 물음 길로 센다(미리 고른 언더레이 하나를 쓰는 길은 706차 — tests/app/openitems706.test.ts)
  it.each([
    ['PDFADJUST', 'pre'],
    ['PDFCLIP', 'pick'],
    ['CLIP', 'pick'],
  ] as const)('%s(%s) — 잠김이면 알림 뒤 다음 물음 없이 끝, gen 그대로', async (name, how) => {
    const t = await setupPdf();
    lock(t.st, true);
    expect(await tryCommand(t, name, how)).toEqual({ next: null, line: true, same: true });
  });

  it.each([
    ['PDFADJUST', 'pre', 'PDF 언더레이 옵션 입력'],
    ['PDFCLIP', 'pick', '자르기 옵션 입력'],
    ['CLIP', 'pick', '자르기 옵션 입력'],
  ] as const)('대조 %s(%s) — 잠기지 않으면 다음 물음(%s)', async (name, how, want) => {
    const t = await setupPdf();
    const r = await tryCommand(t, name, how);
    expect({ next: r.next?.startsWith(want) ?? false, line: r.line }).toEqual({ next: true, line: false });
  });
});
