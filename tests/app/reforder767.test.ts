// @vitest-environment jsdom
/**
 * 767차: 도면이 쓰는 외부 참조 · 이미지 · PDF를 어느 차례로, 한 번에 또는 나눠 이어도 그림이 같은지(참조 두 겹까지).
 * 앱은 화면 · 엔진만 가짜이고 장면은 진짜 빌더로 짓는다. 엔진은 워커처럼 그때까지 받은 그림 목록으로 짓는다
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { allRefs, linkImageFiles, linkPdfFiles, linkXrefFiles, registerRefCommands, xrefPlacements } from '../../src/app/refs';
import type { CadDocument, Entity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import type { DisplayList } from '../../src/render/displaylist';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/pdfraster', () => ({
  openPdf: async () => ({ pdf: {}, close: async () => {} }),
  rasterPage: async () => ({ bitmap: { width: 8, height: 8, close() {} }, width: 30, height: 20 }),
}));

/** 파일 고르기 창이 돌려줄 파일 */
let chosen: File[] = [];
beforeAll(() => {
  vi.stubGlobal('createImageBitmap', async () => ({ width: 4, height: 3, close() {} }));
  vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) {
    Object.defineProperty(this, 'files', { value: chosen, configurable: true });
    this.dispatchEvent(new Event('change'));
  });
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
afterEach(() => document.body.replaceChildren());

const text = new TextEngine(null);
const renderer = { upload: () => ({}), dispose() {}, setImage() {}, hideEntities() {}, gl: { MAX_TEXTURE_SIZE: 0x0d33, getParameter: () => 4096 } } as never;
const P = (x: number, y: number) => ({ x, y, z: 0 });
let serial = 0xa000;
const H = () => (serial++).toString(16).toUpperCase();
/** 도면 하나: 이미지 하나, PDF 한 쪽, 부착한 참조들 */
function drawing(image: string, pdf: string, page: number, xrefs: string[], d = createNewDocument('metric')): CadDocument {
  const put = (e: object) => {
    const ent = { ...entityDefaults(), handle: H(), ...e } as unknown as Entity;
    d.blocks.get(MODEL_SPACE)!.entities.push(ent);
    d.entityIndex.set(ent.handle, ent);
  };
  const [im, un] = [H(), H()];
  d.objects.set(im, { type: 'IMAGEDEF', handle: im, fileName: `C:\\pics\\${image}` } as never);
  put({ type: 'IMAGE', imageDef: im, insert: P(100, 100), uVector: P(1, 0), vVector: P(0, 1), imageSize: { x: 40, y: 30 }, displayFlags: 7, clipping: false, brightness: 50, contrast: 50, fade: 0, clipBoundaryType: 1, clipBoundary: [] });
  d.objects.set(un, { type: 'PDFDEFINITION', handle: un, fileName: pdf, name: String(page) } as never);
  put({ type: 'PDFUNDERLAY', definition: un, insert: P(0, 0), scale: { x: 1, y: 1, z: 1 }, rotation: 0, flags: 2, contrast: 100, fade: 0, clipBoundary: [] });
  for (const f of xrefs) {
    const name = f.replace(/\..*/, '');
    d.blocks.set(tableKey(name), { name, handle: H(), recordHandle: H(), basePoint: P(0, 0), flags: 4, xrefPath: f, entities: [] } as never);
    put({ type: 'INSERT', block: name, insert: P(0, 10), scale: { x: 1, y: 1, z: 1 }, rotation: 0, columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0, attribs: [] });
  }
  return d;
}

const files = new Map<string, () => CadDocument>();
const fileOf = (name: string) => ({ name, size: 8, arrayBuffer: async () => new ArrayBuffer(8) }) as unknown as File;

/** id마다 이름이 다른 파일들(이은 파일은 모듈에 남는다): 도면 → a.dwg → b.dwg */
function setup(id: string) {
  const n = (s: string) => `${id}${s}`;
  files.set(n('a.dwg'), () => drawing(n('a.png'), n('p.pdf'), 2, [n('b.dwg')]));
  files.set(n('b.dwg'), () => drawing(n('b.png'), n('p.pdf'), 3, []));
  const h: RealApp = makeApp((d) => void drawing(n('h.png'), n('p.pdf'), 1, [n('a.dwg')], d));
  (h.app.view as unknown as { renderer: unknown }).renderer = renderer;
  registerRefCommands(h.app);
  let docId = 50;
  const docs = new Map<number, CadDocument>();
  // 워커가 든 그림 목록
  let images = new Set<string>();
  let pages = new Map<string, readonly [number, number]>();
  const msg = (doc: CadDocument) => {
    const s = buildSpace(doc, MODEL_SPACE, { text, images, pdfPages: pages });
    return { list: s.list, styles: s.styles.specs, layers: s.layers, layerIndex: [...s.layerIndex], warnings: s.warnings, ms: 0 };
  };
  const draw = () => {
    h.st.addScene(renderer, msg(h.doc) as never, MODEL_SPACE);
    h.app.resetPicker(h.st, MODEL_SPACE);
  };
  Object.assign(h.app.engine, {
    images: (keys: string[], p: ReadonlyMap<string, readonly [number, number]>) => {
      images = new Set(keys);
      pages = new Map(p);
    },
    open: async (name: string) => {
      const doc = files.get(name.toLowerCase())!();
      docs.set(++docId, doc);
      return { docId, doc, model: msg(doc) };
    },
    build: async (d: number) => msg(docs.get(d)!),
    closeDoc: (d: number) => void docs.delete(d),
  });
  draw();
  const show = (l: DisplayList) => `${(l.images ?? []).map((i) => i.key.replace(id, '')).sort().join(' ')} 선분 ${l.chunks.reduce((k, c) => k + c.segCount + c.tsegCount, 0)}`;
  /** 화면에 나오는 그림: 도면마다 그린 이미지와 선분 수(파일이 없으면 대각선 둘이 더 있다) */
  const picture = () => {
    draw();
    const list = h.st.scenes.get(MODEL_SPACE)!.source;
    return [`도면: ${show(list)}`, ...xrefPlacements(h.st, list, () => true).map((p) => `${p.file.name.replace(id, '')}: ${show(p.file.scene.source)}`)];
  };
  /** 휴대폰 보기의 「파일 고르기」 */
  const phone = async (...names: string[]) => {
    const f = names.map((s) => fileOf(n(s)));
    await linkXrefFiles(h.app, f);
    await linkImageFiles(h.app, f);
    await linkPdfFiles(h.app, f);
  };
  /** 참조 관리자의 「파일 고르기…」 */
  const manager = async (...names: string[]) => {
    void h.app.run('XR');
    await settle();
    chosen = names.map((s) => fileOf(n(s)));
    [...document.querySelectorAll<HTMLButtonElement>('.dialog footer button')].find((b) => b.textContent === '파일 고르기…')!.click();
    for (let i = 0; i < 6; i++) await settle();
    document.body.replaceChildren();
  };
  return { ...h, picture, phone, manager, n };
}

/** 모두 이은 그림: 이미지와 PDF 쪽이 한 장씩, 선분은 두 그림의 테두리뿐 */
const WHOLE = ['도면: h.png pdf:p.pdf#1 선분 8', 'a.dwg: a.png pdf:p.pdf#2 선분 8', 'b.dwg: b.png pdf:p.pdf#3 선분 8'];
const ALL = ['a.dwg', 'b.dwg', 'a.png', 'b.png', 'p.pdf', 'h.png'];
function* orders(l: string[]): Generator<string[]> {
  if (l.length < 2) yield l;
  else for (const [i, x] of l.entries()) for (const r of orders(l.filter((_, k) => k !== i))) yield [x, ...r];
}

describe('767 외부 파일을 잇는 차례', () => {
  it('한 번에 고르면 휴대폰 보기와 참조 관리자에서 참조 안의 이미지와 PDF까지 그린다', async () => {
    const p = setup('one');
    // 잇기 전에는 이미지의 테두리와 대각선 둘. 밑그림은 쪽의 크기를 몰라 없다
    expect(p.picture()).toEqual(['도면:  선분 6']);
    await p.phone(...ALL);
    expect(p.picture()).toEqual(WHOLE);
    const m = setup('two');
    await m.manager(...ALL);
    expect(m.picture()).toEqual(WHOLE);
    expect(m.out().at(-1)).toContain('파일 6개를 연결했습니다');
  });

  // 120가지 가운데 30가지: 어느 셋을 골라도 그 차례 여섯이 모두 들고, 참조 관리자로 하는 넷에는 어느 둘의 두 차례가 모두 든다
  it('하나씩 어느 차례로 골라도 같다', async () => {
    const wrong: string[] = [];
    let k = 0;
    for (const o of [...orders(ALL.slice(0, 5))].filter((_, i) => i % 4 === 1)) {
      const s = setup(`s${k}`);
      await s.phone('h.png');
      for (const f of o) await (k % 8 ? s.phone(f) : s.manager(f));
      if (s.picture().join() !== WHOLE.join()) wrong.push(`${k % 8 ? '휴대폰' : '관리자'} ${o.join(' ')} → ${s.picture().join(' / ')}`);
      k++;
    }
    expect(k).toBe(30);
    expect(wrong).toEqual([]);
  }, 30000);

  it('이은 참조를 다시 읽거나, 떼었다 되돌리거나, 그림을 다시 이어도 같다', async () => {
    const s = setup('re');
    await s.phone('p.pdf', 'a.dwg', 'b.dwg');
    await s.phone('a.png', 'b.png', 'h.png');
    for (const again of ['a.dwg', 'b.dwg', 'b.png', 'p.pdf']) {
      await s.phone(again);
      expect(s.picture()).toEqual(WHOLE);
    }
    const e = s.doc.blocks.get(MODEL_SPACE)!.entities.find((x) => x.type === 'INSERT')!;
    s.st.session.commit({ label: '떼기', ops: [{ kind: 'remove', block: MODEL_SPACE, index: s.doc.blocks.get(MODEL_SPACE)!.entities.indexOf(e), entity: e }] });
    expect(s.picture()).toEqual(WHOLE.slice(0, 1));
    await s.phone('a.png');
    s.st.session.undo();
    expect(s.picture()).toEqual(WHOLE);
  });

  it('참조를 여는 사이에 이은 이미지도 그린다', async () => {
    const s = setup('mid');
    await s.phone('p.pdf', 'h.png', 'b.dwg', 'b.png');
    let opened = () => {};
    const { engine } = s.app;
    const open = engine.open.bind(engine);
    Object.assign(engine, {
      open: async (...a: Parameters<typeof open>) => {
        const r = await open(...a);
        await new Promise<void>((ok) => (opened = ok));
        return r;
      },
    });
    const x = linkXrefFiles(s.app, [fileOf(s.n('a.dwg'))]);
    await settle();
    await linkImageFiles(s.app, [fileOf(s.n('a.png'))]);
    opened();
    await x;
    expect(s.picture()).toEqual(WHOLE);
  });

  it('참조 관리자의 목록과 찾는 이름에 이은 참조가 쓰는 파일도 나온다', async () => {
    const s = setup('list');
    const miss = () => allRefs(s.app, s.st).filter((r) => !r.found).map((r) => r.name.replace('list', '')).sort();
    expect(miss()).toEqual(['a', 'h.png', 'p.pdf']);
    await s.phone('a.dwg');
    expect(miss()).toEqual(['a.png', 'b', 'h.png', 'p.pdf', 'p.pdf (2쪽)']);
    await s.phone('b.dwg', 'h.png', 'p.pdf');
    expect(miss()).toEqual(['a.png', 'b.png']);
    await s.manager('b.png', 'a.png');
    expect(miss()).toEqual([]);
    expect(s.picture()).toEqual(WHOLE);
  });
});
