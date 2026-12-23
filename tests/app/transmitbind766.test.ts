// @vitest-environment jsdom
/**
 * 766차: 전송(ETRANSMIT)에서 외부 참조를 결합으로 바꾸면, 그 참조 안의 이미지 파일도 묶음에 들고 도면 사본이 그 자리를 가리키는지. -XREF 결합은 들인
 * PDF 밑그림의 쪽을 그리게 하는지
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, ImageDefObject } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { registerDashMiscCommands } from '../../src/app/dashcmds-misc';
import { rememberFile } from '../../src/app/sessionfiles';
import { transmitPackage } from '../../src/app/transmit';
import { imageAttachOps } from '../../src/edit/blkcmds/attach';
import { xrefAttachOps } from '../../src/edit/blkcmds/xref';
import { applyOps } from '../../src/edit/session';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { type RealApp, makeApp, settle } from '../polish/real-app';

const linked = vi.hoisted(() => ({ doc: null as unknown, drew: 0 }));
vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/fontstore', async (orig) => ({ ...(await orig<object>()), loadFonts: async () => [] }));
vi.mock('../../src/app/refs', async (orig) => ({
  ...(await orig<object>()),
  xrefOfDoc: (_d: unknown, key: string) => (key === 'X' ? { name: 'x.dwg', docId: 9, doc: linked.doc, layers: [] } : null),
  renderPdfPages: async () => ({ rendered: linked.drew++, failed: [] }),
}));

afterEach(() => {
  linked.doc = null;
  linked.drew = 0;
  vi.restoreAllMocks();
});

let n = 0x9000;
const H = () => (n++).toString(16).toUpperCase();
const image = (d: CadDocument, fileName: string) => applyOps(d, imageAttachOps(d, { fileName, widthPx: 40, heightPx: 30, space: MODEL_SPACE, insert: { x: 0, y: 0, z: 0 }, width: 40, rotation: 0, props: entityDefaults() }, H).ops);

/** 참조 X(.\refs\x.dwg)를 부착한 도면. 참조 도면에는 이미지 셋, 이 도면에는 하나 */
function setup(): RealApp {
  const x = createNewDocument('metric');
  image(x, 'img\\in.png');
  image(x, '..\\..\\far.png');
  image(x, 'gone.png');
  linked.doc = x;
  const h = makeApp((d) => {
    image(d, 'own.png');
    applyOps(d, xrefAttachOps(d, { name: 'X', path: '.\\refs\\x.dwg', overlay: false, xdoc: x }, { space: MODEL_SPACE, insert: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, rotation: 0, props: entityDefaults() }, H).ops);
  });
  for (const f of ['in.png', 'far.png', 'own.png']) rememberFile(f, { arrayBuffer: async () => new Uint8Array([1]).buffer } as Blob); // jsdom의 Blob에는 arrayBuffer가 없다
  return h;
}
const paths = (d: CadDocument) => [...d.objects.values()].flatMap((o) => (o.type === 'IMAGEDEF' ? [(o as ImageDefObject).fileName] : [])).sort();

describe('외부 참조를 결합으로 바꾸는 전송', () => {
  it('참조 안의 이미지 파일이 주 도면의 사본이 가리키는 자리에 든다', async () => {
    const h = setup();
    const was = paths(h.doc);
    let copy: string[] = [];
    let bound = false;
    Object.assign(h.engine, {
      adopt: async (_name: string, d: CadDocument) => {
        copy = paths(d);
        bound = !((d.blocks.get(tableKey('X'))?.flags ?? 4) & 4);
        return { docId: 5 };
      },
      save: async () => ({ data: new Uint8Array([1]), warnings: [] }),
    });
    const r = await transmitPackage(h.app, { bind: true, folder: 'tree', format: 'keep', clearPaths: false, report: false });
    expect(r.entries.map((e) => e.name).sort()).toEqual(['far.png', 'own.png', 'refs/img/in.png', 't.dwg']);
    expect(bound).toBe(true);
    expect(copy).toEqual(['.\\refs\\gone.png', '.\\refs\\img\\in.png', 'far.png', 'own.png']);
    expect(r.plan.missing.map((i) => i.name)).toEqual(['gone.png']);
    // 열린 도면은 그대로
    expect(paths(h.doc)).toEqual(was);
    const flat = await transmitPackage(h.app, { bind: true, folder: 'flat', format: 'keep', clearPaths: false, report: false });
    expect(flat.entries.map((e) => e.name).sort()).toEqual(['far.png', 'in.png', 'own.png', 't.dwg']);
    expect(copy).toEqual(['far.png', 'gone.png', 'in.png', 'own.png']);
  });

  it('-XREF 결합은 옮기지 못한 것 없이 끝나고, 들인 PDF의 쪽을 그리게 한다', async () => {
    const h = setup();
    registerDashMiscCommands(h.app);
    const run = h.app.run('-XREF');
    for (const [ask, text] of [['옵션 입력', 'B'], ['결합할 외부 참조 이름 입력', 'X']] as const) {
      await vi.waitFor(() => expect(h.cmd.prompt).toContain(ask));
      h.app.submitInput(text);
      await settle();
    }
    await run;
    expect(h.out().at(-1)).toBe('외부 참조 "X"을(를) 결합했습니다(객체 3개).');
    expect(paths(h.doc)).toEqual(['..\\far.png', '.\\refs\\gone.png', '.\\refs\\img\\in.png', 'own.png'].sort());
    expect(linked.drew).toBe(1);
  });
});
