// @vitest-environment jsdom
/**
 * 저장 전 확인: 쓰기 결과에 빠지는 객체가 있으면 파일을 내기 전에 목록을 보이고 묻는다.
 * 취소하면 파일을 내지 않고(도면은 고친 상태 그대로), 확인하면 저장한다. 손실이 없으면 묻지 않는다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type CadDocument, type Entity, MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { packMesh } from '../../src/core/meshdata';
import { makeMLeader } from '../../src/app/annotate';
import { dimensionBlockOps } from '../../src/app/dimcmds';
import { registerSaveCommands } from '../../src/app/save';
import { autosaveNow } from '../../src/app/autosave';
import { saveLossLines, saveLosses } from '../../src/app/saveloss';
import { runScriptText, scriptVars } from '../../src/app/script';
import { pdfAttachOps } from '../../src/edit/blkcmds/attach';
import { createArcLengthDimension } from '../../src/edit/dim/create';
import { placeIn } from '../../src/edit/dim/vars';
import { helixEntity } from '../../src/edit/helix';
import { createTable, setText } from '../../src/edit/table/model';
import { addTableOps, saveTableStyleOps } from '../../src/edit/table/ops';
import { defaultTableStyle } from '../../src/edit/table/style';
import { readCadFile } from '../../src/io';
import { writeDwg } from '../../src/io/dwg';
import { writeDxf } from '../../src/io/dxf/writer';
import { arcTextDefaults } from '../../src/text/arctext';
import { makeApp, settle } from '../polish/real-app';
import { PROXY_GFX, autocadOldDxf } from '../robust/savekeep';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

function setup(warnings: { code: string; message: string; count?: number; detail?: Record<string, unknown> }[], init?: (doc: CadDocument) => void) {
  const h = makeApp(init);
  h.doc.format = 'dwg';
  h.doc.version = 'AC1021';
  registerSaveCommands(h.app);
  const saves: string[] = [];
  (h.app.engine as unknown as { save: unknown }).save = async (_id: number, format: string, version: string) => {
    saves.push(`${format}-${version}`);
    return { data: new Uint8Array([1, 2, 3]), warnings, ms: 1 };
  };
  const downloads: string[] = [];
  URL.createObjectURL = (() => 'blob:x') as never;
  URL.revokeObjectURL = (() => undefined) as never;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  };
  return { ...h, saves, downloads };
}

/**
 * 명령이 동적 가져오기(fieldcmds)를 기다리므로 조건이 될 때까지 돈다. 횟수가 아니라 시간(15초)으로 기다린다 —
 * 기계가 바쁠 때 가져오기가 2초를 넘겨 대화상자가 늦게 뜨면 횟수로 세던 기다림이 먼저 끝나 시험이 실패했다
 */
async function until(cond: () => boolean): Promise<void> {
  // 시간이 지나면 실패한다: 그냥 넘어가면 끝내 참이 되지 않는 조건도 통과한다(717차 시험 하나가 나오지 않는 글을 15초씩 기다렸다)
  await vi.waitFor(() => expect(cond(), `15초가 지나도 참이 되지 않음: ${cond}`).toBe(true), 15_000);
  await settle();
}

const LOSS = { code: 'dwg.write_entity_dropped', message: '이 버전으로 쓸 수 없는 도형 3개를 뺐습니다(원본 자료가 없거나 다른 버전).', count: 1, detail: { types: { '3DSOLID': 2, REGION: 1 } } };

describe('저장 전 확인', () => {
  it('빠지는 것이 있으면 목록을 보이고, 취소하면 파일을 내지 않는다', async () => {
    const h = setup([LOSS]);
    void h.app.run('QSAVE');
    await until(() => !!document.querySelector('.dialog'));
    // R2007은 R2004로 쓴다
    expect(h.saves).toEqual(['dwg-AC1018']);
    const dlg = document.querySelector('.dialog')!;
    expect(dlg.getAttribute('aria-label')).toBe('저장 전 확인');
    expect(dlg.textContent).toContain('3DSOLID, REGION');
    expect(dlg.textContent).toContain('AutoCAD 2004/LT2004 도면');
    const cancel = [...dlg.querySelectorAll('footer button')].find((b) => b.textContent === '취소') as HTMLButtonElement;
    cancel.click();
    await settle();
    expect(h.downloads).toEqual([]);
    expect(h.out()).toContain('저장을 취소했습니다.');
  });
  it('그래도 저장을 누르면 저장한다', async () => {
    const h = setup([LOSS]);
    void h.app.run('QSAVE');
    await until(() => !!document.querySelector('.dialog'));
    const ok = [...document.querySelectorAll('.dialog footer button')].find((b) => b.textContent === '그래도 저장') as HTMLButtonElement;
    ok.click();
    await settle();
    expect(h.downloads).toEqual(['t.dwg']);
  });
  it('보이지 않는 객체(재질 등)만 빠지면 묻지 않는다', async () => {
    const h = setup([{ code: 'dwg.write_object_dropped', message: 'x', count: 1, detail: { types: { MATERIAL: 3 } } }]);
    void h.app.run('QSAVE');
    await until(() => h.downloads.length > 0);
    expect(document.querySelector('.dialog')).toBeNull();
    expect(h.downloads).toEqual(['t.dwg']);
  });
  it('716차: 객체는 남고 빠지는 값은 종류마다 개수로, 변수는 이름으로 — 끝까지 보인다', async () => {
    const vars = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`DIMVAR${i}`, 1]));
    const h = setup([
      { code: 'version.values_dropped', message: '이 형식·버전에 자리가 없는 값을 뺐습니다(객체는 남습니다).', count: 14, detail: { types: { 투명도: 12, 트루컬러: 2 } } },
      { code: 'version.dimvars_dropped', message: '이 형식·버전에 없는 치수 스타일 변수를 뺐습니다.', count: 13, detail: { types: { ...vars, DIMDEC: 1 }, quiet: { DIMDEC: 1 } } },
    ]);
    void h.app.run('QSAVE');
    await until(() => !!document.querySelector('.dialog'));
    const rows = [...document.querySelectorAll('.dialog .save-loss li')];
    expect(rows.map((x) => x.textContent)).toEqual([
      '바뀜: 이 형식·버전에 자리가 없는 값을 뺐습니다(객체는 남습니다). (14) 투명도 12, 트루컬러 2',
      `바뀜: 이 형식·버전에 없는 치수 스타일 변수를 뺐습니다. (12) ${Object.keys(vars).join(', ')}`,
    ]);
    // 값의 종류는 화면 언어로 옮기고(번역층이 보는 글 마디), 변수 이름은 옮기지 않는다
    const kind = [...rows[0]!.querySelectorAll('span')].find((x) => x.textContent === '투명도')!;
    expect(kind.getAttribute('translate')).toBeNull();
    expect([...rows[1]!.querySelectorAll('span')].find((x) => x.textContent!.includes('DIMVAR0'))!.getAttribute('translate')).toBe('no');
  });
  it('716차: 2D에 보이지 않는 3D 변수·새 도면이 가진 값만 빠지면 묻지 않는다', async () => {
    const h = setup([
      { code: 'version.header_dropped', message: 'h', count: 1, detail: { types: { $CAMERAHEIGHT: 1 } } },
      { code: 'version.dimvars_dropped', message: 'd', count: 2, detail: { types: { DIMDEC: 2 }, quiet: { DIMDEC: 2 } } },
    ]);
    void h.app.run('QSAVE');
    await until(() => h.downloads.length > 0);
    expect(document.querySelector('.dialog')).toBeNull();
  });

  /** 저장한 뒤 명령행에서 글 s가 든 줄 */
  const linesWith = (h: ReturnType<typeof setup>, s: string) => h.out().filter((x) => x.includes(s));
  const NOTE = { code: 'dwg.write_codepage', message: '한글 이름을 담을 코드 페이지로 썼습니다.', count: 1 };
  it('717차: 확인창에서 확인받은 것은 저장한 뒤 「참고:」로 되풀이하지 않는다(묻지 않은 경고는 적는다)', async () => {
    const h = setup([LOSS, NOTE]);
    void h.app.run('QSAVE');
    await until(() => !!document.querySelector('.dialog'));
    ([...document.querySelectorAll('.dialog footer button')].find((b) => b.textContent === '그래도 저장') as HTMLButtonElement).click();
    await until(() => h.downloads.length > 0);
    expect(linesWith(h, '저장했습니다')).toHaveLength(1);
    expect(linesWith(h, LOSS.message)).toEqual([]);
    expect(linesWith(h, NOTE.message)).toEqual([`참고: ${NOTE.message} (1)`]);
  });
  it('717차: 명령행으로 물은 것(CMDDIA 0)은 한 번만 적는다', async () => {
    scriptVars.CMDDIA = 0;
    try {
      const h = setup([LOSS, NOTE]);
      void h.app.run('QSAVE');
      await until(() => h.cmd.prompt.includes('그래도 저장하시겠습니까'));
      h.app.submitInput('Y');
      await until(() => h.downloads.length > 0);
      expect(linesWith(h, LOSS.message)).toEqual([`  ${LOSS.message} (3): 3DSOLID, REGION`]);
      expect(linesWith(h, NOTE.message)).toHaveLength(1);
    } finally {
      scriptVars.CMDDIA = 1;
    }
  });
});

describe('724차: 새 도면을 DXF R2004·R2000으로 저장해도 그 판에 없는 Standard 스타일의 사전 항목을 「참고」로 적지 않는다', () => {
  it.each(['AC1018', 'AC1015'])('DXF %s — 실제 쓰기 경고로', async (ver) => {
    const h = setup([]);
    h.doc.format = 'dxf';
    h.doc.version = ver;
    (h.app.engine as unknown as { save: unknown }).save = async (_id: number, format: string, version: string) => {
      h.saves.push(`${format}-${version}`);
      const w = writeDxf(h.doc, { version: version as never });
      return { data: w.data, warnings: w.warnings, ms: 1 };
    };
    void h.app.run('QSAVE');
    await until(() => h.downloads.length > 0);
    expect(h.saves).toEqual([`dxf-${ver}`]);
    expect(document.querySelector('.dialog')).toBeNull();
    expect(h.out().filter((l) => l.startsWith('참고'))).toEqual([]);
  });
});

describe('725차: 다중 지시선·표가 있는 도면을 R2004·R2000 DWG로 저장하면 DXF처럼 나누거나 그림 블록 참조로 쓰고, 저장 전 확인이 DXF와 같은 줄을 보인다', () => {
  /** 다중 지시선(MLEADER 명령과 같은 꼴)·표(내 테이블 스타일)를 더한 진짜 App에서 QSAVE — 확인 줄과 다시 읽은 모형 공간 종류 */
  const save = async (format: 'dwg' | 'dxf', ver: string): Promise<{ rows: string[]; types: string[] }> => {
    const h = setup([]);
    h.doc.format = format;
    h.doc.version = ver;
    const files: Uint8Array[] = [];
    (h.app.engine as unknown as { save: unknown }).save = async (_id: number, fmt: string, version: string) => {
      h.saves.push(`${fmt}-${version}`);
      const w = fmt === 'dwg' ? writeDwg(h.doc, { version: version as never }) : writeDxf(h.doc, { version: version as never });
      files.push(w.data);
      return { data: w.data, warnings: w.warnings, ms: 1 };
    };
    const s = h.st.session;
    const nh = (): string => s.newHandle();
    const ml = { ...makeMLeader(h.app, { x: 10, y: 20 }, { x: 30, y: 25 }, 'L725', 2.5, { lineType: 1, landing: true, doglegLength: 8 }), handle: nh() };
    s.commit({ label: 'MLEADER', ops: [{ kind: 'add', block: MODEL_SPACE, entity: ml }] });
    const style = defaultTableStyle(true, 'PLAN725');
    const saved = saveTableStyleOps(h.doc, nh, style);
    s.commit({ label: 'TABLESTYLE', ops: saved.ops });
    const data = setText(createTable({ cols: 2, colWidth: 30, dataRows: 1, rowLines: 1, first: 'title', second: 'header' }, style), 0, 0, 'T725');
    s.commit({ label: 'TABLE', ops: addTableOps(h.doc, nh, { space: MODEL_SPACE, data, style, styleHandle: saved.handle, insert: { x: 0, y: 100, z: 0 }, props: entityDefaults() }).ops });
    void h.app.run('QSAVE');
    await until(() => h.downloads.length > 0 || !!document.querySelector('.dialog'));
    const rows = [...document.querySelectorAll('.dialog .save-loss li')].map((x) => x.textContent ?? '');
    const ok = [...document.querySelectorAll('.dialog footer button')].find((b) => b.textContent === '그래도 저장') as HTMLButtonElement | undefined;
    ok?.click();
    await until(() => h.downloads.length > 0);
    expect(h.saves).toEqual([`${format}-${ver}`]);
    const types = readCadFile(files[0]!).blocks.get(MODEL_SPACE)!.entities.map((e) => e.type).sort();
    document.body.replaceChildren();
    return { rows, types };
  };

  it.each(['AC1018', 'AC1015'])('%s', async (ver) => {
    const dwg = await save('dwg', ver);
    const dxf = await save('dxf', ver);
    // 줄 차례는 쓰기마다 경고를 모으는 차례라 다를 수 있다 — 같은 줄들
    expect([...dwg.rows].sort()).toEqual([...dxf.rows].sort());
    expect(dwg.rows.some((r) => r.includes('MULTILEADER를 선·문자·블록으로 분해했습니다'))).toBe(true);
    expect(dwg.rows.some((r) => r.includes('표(ACAD_TABLE)를 표 그림 블록의 삽입으로 썼습니다'))).toBe(ver === 'AC1015');
    expect(dwg.types).toEqual(dxf.types);
    expect(dwg.types).not.toContain('MULTILEADER');
    expect(dwg.types.includes('ACAD_TABLE')).toBe(ver === 'AC1018');
  });
});

describe('726차: 나선·메시·PDF 밑그림·호 길이 치수가 있는 도면을 R2004·R2000 DWG로 저장하면 DXF처럼 스플라인·폴리페이스 메시·뺌·그림 블록 참조로 쓰고, 저장 전 확인이 DXF와 같은 줄을 보인다', () => {
  /** 나선(HELIX 명령과 같은 함수)·메시·PDF 밑그림(PDFATTACH와 같은 함수)·호 길이 치수(DIMARC와 같은 함수·치수 그림 블록)를 더한 진짜 App에서 QSAVE */
  const save = async (format: 'dwg' | 'dxf', ver: string): Promise<{ rows: string[]; types: string[] }> => {
    const h = setup([]);
    h.doc.format = format;
    h.doc.version = ver;
    const files: Uint8Array[] = [];
    (h.app.engine as unknown as { save: unknown }).save = async (_id: number, fmt: string, version: string) => {
      h.saves.push(`${fmt}-${version}`);
      const w = fmt === 'dwg' ? writeDwg(h.doc, { version: version as never }) : writeDxf(h.doc, { version: version as never });
      files.push(w.data);
      return { data: w.data, warnings: w.warnings, ms: 1 };
    };
    const s = h.st.session;
    const nh = (): string => s.newHandle();
    const p = (x: number, y: number, z = 0) => ({ x, y, z });
    const helix: Entity = { ...helixEntity({ center: p(0, 0), baseRadius: 10, topRadius: 10, startAngle: 0, turns: 2, height: 20, ccw: true }, entityDefaults()), handle: nh() };
    const mesh = { ...entityDefaults(), type: 'MESH', handle: nh(), ...packMesh([p(30, 0), p(40, 0), p(40, 10), p(30, 10)], [[0, 1, 2, 3]], [[0, 1], [1, 2], [2, 3], [3, 0]]), subdivision: 0 } as Entity;
    s.commit({ label: 'HELIX·MESH', ops: [helix, mesh].map((entity) => ({ kind: 'add' as const, block: MODEL_SPACE, entity })) });
    s.commit({ label: 'PDFATTACH', ops: pdfAttachOps(h.doc, { fileName: 'plan726.pdf', page: 1, space: MODEL_SPACE, insert: p(50, 0), scale: 1, rotation: 0, insunits: 4, props: entityDefaults() }, nh).ops });
    const dim = createArcLengthDimension(h.doc, p(100, 0), 10, 0, Math.PI / 2, p(110, 10));
    placeIn(h.doc, MODEL_SPACE, dim);
    const blockOps = dimensionBlockOps(h.st, dim, false);
    dim.handle = nh();
    s.commit({ label: 'DIMARC', ops: [...blockOps, { kind: 'add', block: MODEL_SPACE, entity: dim }] });
    void h.app.run('QSAVE');
    await until(() => h.downloads.length > 0 || !!document.querySelector('.dialog'));
    const rows = [...document.querySelectorAll('.dialog .save-loss li')].map((x) => x.textContent ?? '');
    const ok = [...document.querySelectorAll('.dialog footer button')].find((b) => b.textContent === '그래도 저장') as HTMLButtonElement | undefined;
    ok?.click();
    await until(() => h.downloads.length > 0);
    expect(h.saves).toEqual([`${format}-${ver}`]);
    const types = readCadFile(files[0]!).blocks.get(MODEL_SPACE)!.entities.map((e) => (e.type === 'SPLINE' && e.helix ? 'HELIX' : e.type)).sort();
    document.body.replaceChildren();
    return { rows, types };
  };

  it.each(['AC1018', 'AC1015'])('%s', async (ver) => {
    const dwg = await save('dwg', ver);
    const dxf = await save('dxf', ver);
    expect([...dwg.rows].sort()).toEqual([...dxf.rows].sort());
    for (const said of ['MESH를 폴리페이스 메시로 썼습니다', '밑그림을 쓰지 않았습니다', '나선(스플라인으로)', 'PDFDEFINITION']) expect(dwg.rows.some((r) => r.includes(said)), said).toBe(true);
    expect(dwg.rows.some((r) => r.includes('치수 종류를 치수 그림 블록의 삽입으로 썼습니다'))).toBe(ver === 'AC1015');
    expect(dwg.types).toEqual(dxf.types);
    expect(dwg.types).toEqual([ver === 'AC1015' ? 'INSERT' : 'DIMENSION', 'POLYLINE', 'SPLINE']);
  });
});

describe('727차: AutoCAD가 쓴 꼴의 R2004·R2000 DXF(다중 지시선과 그 프록시 그림)를 열어 고치지 않고 QSAVE하면 묻지 않고 원본 그대로 쓴다', () => {
  it.each(['AC1018', 'AC1015'])('%s', async (ver) => {
    // MLEADER 명령과 같은 꼴의 다중 지시선 하나가 있는 새 도면을 AutoCAD가 쓴 꼴의 옛 판 DXF로
    const src = setup([]);
    const ml = { ...makeMLeader(src.app, { x: 10, y: 20 }, { x: 30, y: 25 }, 'L727', 2.5, { lineType: 1, landing: true, doglegLength: 8 }), handle: src.st.session.newHandle() };
    src.st.session.commit({ label: 'MLEADER', ops: [{ kind: 'add', block: MODEL_SPACE, entity: ml }] });
    const bytes = autocadOldDxf(src.doc, Number(ver.slice(2)));
    document.body.replaceChildren();

    const h = setup([], (doc) => void Object.assign(doc, readCadFile(bytes, 't.dxf')));
    h.doc.format = 'dxf';
    h.doc.version = ver;
    const files: Uint8Array[] = [];
    (h.app.engine as unknown as { save: unknown }).save = async (_id: number, fmt: string, version: string) => {
      h.saves.push(`${fmt}-${version}`);
      const w = writeDxf(h.doc, { version: version as never });
      files.push(w.data);
      return { data: w.data, warnings: w.warnings, ms: 1 };
    };
    void h.app.run('QSAVE');
    await until(() => h.downloads.length > 0 || !!document.querySelector('.dialog'));
    // 전에는 「MULTILEADER를 선·문자·블록으로 분해했습니다」와 빠지는 MLEADERSTYLE을 물었다
    expect(document.querySelector('.dialog')).toBeNull();
    expect(h.saves).toEqual([`dxf-${ver}`]);
    expect(h.out().filter((l) => l.startsWith('참고'))).toEqual([]);
    const back = readCadFile(files[0]!);
    const mls = back.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'MULTILEADER');
    expect(mls.map((e) => [e.handle, Buffer.from(e.dxfRaw?.graphics ?? []).toString('hex').toUpperCase()])).toEqual([[ml.handle, PROXY_GFX]]);
  });
});

describe('728차 ②: 저장하는 여러 길(QSAVE·SAVEAS 대화상자·FILEDIA 0 명령행·스크립트·자동 저장)이 같은 판·형식에서 같은 바이트와 같은 저장 전 확인을 낸다', () => {
  /** R12 DXF로 연 도면(R12에 없는 구성선 + 선가중치가 있는 선)을 실제 쓰기로 저장하는 App */
  const r12App = () => {
    const h = setup([]);
    // 새 도면이 머리말에 두는 만든 때(그때의 벽시계)를 같은 값으로 — App마다 같은 도면
    for (const k of ['$TDCREATE', '$TDUPDATE', '$TDUCREATE', '$TDUUPDATE']) h.doc.header.set(k, 2461392.5);
    h.doc.format = 'dxf';
    h.doc.version = 'AC1009';
    const files: Uint8Array[] = [];
    (h.app.engine as unknown as { save: unknown }).save = async (_id: number, fmt: string, version: string, binary?: boolean) => {
      h.saves.push(`${fmt}-${version}${binary ? '-이진' : ''}`);
      const w = fmt === 'dwg' ? writeDwg(h.doc, { version: version as never }) : writeDxf(h.doc, { version: version as never, binary });
      files.push(w.data);
      return { data: w.data, warnings: w.warnings, ms: 1 };
    };
    const p = (x: number, y: number) => ({ x, y, z: 0 });
    const s = h.st.session;
    const xline = { ...entityDefaults(), type: 'XLINE', handle: s.newHandle(), base: p(0, 0), direction: p(1, 0) } as Entity;
    const line = { ...entityDefaults(), lineweight: 35, type: 'LINE', handle: s.newHandle(), start: p(0, 0), end: p(5, 5) } as Entity;
    s.commit({ label: 'XLINE·LINE', ops: [xline, line].map((entity) => ({ kind: 'add' as const, block: MODEL_SPACE, entity })) });
    return { ...h, files };
  };
  /** 저장 전 확인 상자의 줄(뜰 때까지 기다린다) */
  const confirmRows = async (h: ReturnType<typeof r12App>): Promise<string[]> => {
    await until(() => !!document.querySelector('.dialog .save-loss') || h.downloads.length > 0);
    return [...document.querySelectorAll('.dialog .save-loss li')].map((x) => x.textContent ?? '');
  };
  const pressSave = async (h: ReturnType<typeof r12App>): Promise<void> => {
    ([...document.querySelectorAll('.dialog footer button')].find((b) => b.textContent === '그래도 저장') as HTMLButtonElement).click();
    await until(() => h.downloads.length > 0);
  };
  /** 명령행 프롬프트가 글을 담을 때까지 기다린 뒤 입력 */
  const answer = async (h: ReturnType<typeof r12App>, prompt: string, text: string): Promise<void> => {
    await until(() => h.cmd.prompt.includes(prompt));
    expect(h.cmd.prompt).toContain(prompt);
    h.app.submitInput(text);
  };
  const ROWS = ['빠짐: R12에 없는 객체를 쓰지 않았습니다. (1) XLINE', '바뀜: 이 형식·버전에 자리가 없는 값을 뺐습니다(객체는 남습니다). (1) 선가중치 1'];

  it('R12 DXF: QSAVE·SAVEAS 대화상자·FILEDIA 0 SAVEAS·스크립트 SAVEAS·자동 저장의 바이트가 같고, 확인은 같은 줄이다', async () => {
    // QSAVE
    const q = r12App();
    void q.app.run('QSAVE');
    expect(await confirmRows(q)).toEqual(ROWS);
    await pressSave(q);
    const bytes = q.files[0]!;
    expect([q.saves, q.downloads]).toEqual([['dxf-AC1009'], ['t.dxf']]);
    document.body.replaceChildren();

    // SAVEAS 대화상자
    const d = r12App();
    void d.app.run('SAVEAS');
    await until(() => !!document.querySelector('.dialog select'));
    (document.querySelector('.dialog select') as HTMLSelectElement).value = 'dxf-AC1009';
    ([...document.querySelectorAll('.dialog footer button')].find((b) => b.textContent === '저장') as HTMLButtonElement).click();
    expect(await confirmRows(d)).toEqual(ROWS);
    await pressSave(d);
    expect([d.saves, d.downloads, Buffer.from(d.files[0]!).equals(Buffer.from(bytes))]).toEqual([['dxf-AC1009'], ['t.dxf'], true]);
    document.body.replaceChildren();

    // FILEDIA 0: 대화상자 없이 명령행으로 묻는다(전에는 다른 이름으로 저장 상자)
    scriptVars.FILEDIA = 0;
    try {
      const f = r12App();
      void f.app.run('SAVEAS');
      await answer(f, '파일 형식 입력 [2000/2004/2010/2013/2018/DXF/템플릿(T)] <DXF>:', '');
      expect(f.out()).toContain('현재 파일 형식: AutoCAD R12/LT2 DXF (*.dxf)');
      await answer(f, 'DXF 버전 입력 [R12/2000/2004/2007/2010/2013/2018/이진(B)] <R12>:', '');
      await answer(f, '도면을 다른 이름으로 저장 <t.dxf>:', '');
      expect(await confirmRows(f)).toEqual(ROWS);
      await pressSave(f);
      expect([f.saves, f.downloads, Buffer.from(f.files[0]!).equals(Buffer.from(bytes))]).toEqual([['dxf-AC1009'], ['t.dxf'], true]);
    } finally {
      scriptVars.FILEDIA = 1;
    }
    document.body.replaceChildren();

    // 스크립트: 묻지 않고 같은 손실을 「참고:」로 적는다(전에는 상자를 띄워 멈추고 뒤 줄을 명령으로 읽었다)
    const sc = r12App();
    runScriptText(sc.app, 's728.scr', 'SAVEAS\nDXF\nR12\nt\n');
    await until(() => sc.downloads.length > 0);
    expect(document.querySelector('.dialog')).toBeNull();
    expect([sc.saves, sc.downloads, Buffer.from(sc.files[0]!).equals(Buffer.from(bytes))]).toEqual([['dxf-AC1009'], ['t.dxf'], true]);
    const lines = saveLossLines(saveLosses(writeDxf(sc.doc, { version: 'AC1009' }).warnings));
    expect(lines).toHaveLength(2);
    // 저장하기 전에 적는 줄(저장한 뒤의 「참고:」는 묻지 않은 경고 — 717차)
    const out = sc.out();
    const saved = out.findIndex((l) => l.includes('저장했습니다'));
    expect(out.slice(0, saved).filter((l) => l.startsWith('참고: '))).toEqual(lines.map((l) => `참고: ${l}`));
    expect(sc.out().filter((l) => l.includes('알 수 없는 명령'))).toEqual([]);
    document.body.replaceChildren();

    // 자동 저장: 묻지 않고 QSAVE와 같은 바이트
    const a = r12App();
    await autosaveNow(a.app);
    expect([a.saves, Buffer.from(a.files[0]!).equals(Buffer.from(bytes))]).toEqual([['dxf-AC1009'], true]);
  });

  it('R12 DXF를 DWG 2018로 다른 이름으로 저장한 뒤의 자동 저장본은 QSAVE처럼 DWG 2018이다(전에는 연 형식 R12 DXF라 구성선이 빠졌다)', async () => {
    const h = r12App();
    void h.app.run('SAVEAS');
    await until(() => !!document.querySelector('.dialog select'));
    (document.querySelector('.dialog select') as HTMLSelectElement).value = 'dwg-AC1032';
    ([...document.querySelectorAll('.dialog footer button')].find((b) => b.textContent === '저장') as HTMLButtonElement).click();
    await until(() => h.downloads.length > 0);
    const p = (x: number, y: number) => ({ x, y, z: 0 });
    h.st.session.commit({ label: 'LINE', ops: [{ kind: 'add', block: MODEL_SPACE, entity: { ...entityDefaults(), type: 'LINE', handle: h.st.session.newHandle(), start: p(1, 0), end: p(2, 2) } as Entity }] });
    await autosaveNow(h.app);
    void h.app.run('QSAVE');
    await until(() => h.downloads.length > 1);
    expect(h.saves).toEqual(['dwg-AC1032', 'dwg-AC1032', 'dwg-AC1032']);
    // DWG는 쓸 때마다 새 GUID를 둔다 — 다시 읽은 모형 공간으로 견준다
    const model = (b: Uint8Array) => readCadFile(b).blocks.get(MODEL_SPACE)!.entities.map((e) => `${e.type} ${e.handle}`).sort();
    expect(model(h.files[1]!)).toEqual(model(h.files[2]!));
    expect(model(h.files[1]!).map((x) => x.split(' ')[0])).toEqual(['LINE', 'LINE', 'XLINE']);
  });

  it('스크립트 SAVEAS: DWG 판·템플릿·이진 DXF와 파일 이름(경로·확장자는 형식에 맞춤)', async () => {
    const h = r12App();
    runScriptText(h.app, 's728b.scr', 'SAVEAS\n2004\n"C:\\work\\plan 728.dwg"\nSAVEAS\nT\n\nSAVEAS\nDXF\nB\n2000\nout728\n');
    await until(() => h.downloads.length > 2);
    expect(document.querySelector('.dialog')).toBeNull();
    expect(h.saves).toEqual(['dwg-AC1018', 'dwg-AC1032', 'dxf-AC1015-이진']);
    expect(h.downloads).toEqual(['plan 728.dwg', 'plan 728.dwt', 'out728.dxf']);
    expect(h.out()).toContain('현재 파일 형식: AutoCAD 2004/LT2004 도면 (*.dwg)');
  });
});

describe('729차: 진짜 App에서 DWG로 저장 — 쓰기가 실제로 뺀 도형의 값은 세지 않고, 놓을 수 없는 원호 정렬 문자는 저장 전 확인에 묻고 저장 뒤 다시 적지 않는다', () => {
  const p = (x: number, y: number) => ({ x, y, z: 0 });
  /** 실제 DWG 쓰기로 저장하는 App(그 판으로 연 도면) */
  const dwgApp = (ver: string) => {
    const h = setup([]);
    h.doc.format = 'dwg';
    h.doc.version = ver;
    const files: Uint8Array[] = [];
    (h.app.engine as unknown as { save: unknown }).save = async (_id: number, fmt: string, version: string) => {
      h.saves.push(`${fmt}-${version}`);
      const w = writeDwg(h.doc, { version: version as never });
      files.push(w.data);
      return { data: w.data, warnings: w.warnings, ms: 1 };
    };
    return { ...h, files };
  };
  const confirmRows = async (h: ReturnType<typeof dwgApp>): Promise<string[]> => {
    await until(() => !!document.querySelector('.dialog .save-loss') || h.downloads.length > 0);
    return [...document.querySelectorAll('.dialog .save-loss li')].map((x) => x.textContent ?? '');
  };
  const pressSave = async (h: ReturnType<typeof dwgApp>): Promise<void> => {
    ([...document.querySelectorAll('.dialog footer button')].find((b) => b.textContent === '그래도 저장') as HTMLButtonElement | undefined)?.click();
    await until(() => h.downloads.length > 0);
  };
  const model = (b: Uint8Array) => readCadFile(b).blocks.get(MODEL_SPACE)!.entities.map((e) => e.type);

  it('R2000 DWG: 자료 없는 3DSOLID(빠짐)와 선(남음)에 투명도 — 「객체는 남습니다」는 선의 투명도 1만(전에는 빠지는 3DSOLID까지 2)', async () => {
    const h = dwgApp('AC1015');
    const s = h.st.session;
    const solid = { ...entityDefaults(), transparency: 50, type: '3DSOLID', handle: s.newHandle() } as Entity;
    const line = { ...entityDefaults(), transparency: 50, type: 'LINE', handle: s.newHandle(), start: p(0, 0), end: p(5, 5) } as Entity;
    s.commit({ label: '3DSOLID·LINE', ops: [solid, line].map((entity) => ({ kind: 'add' as const, block: MODEL_SPACE, entity })) });
    void h.app.run('QSAVE');
    expect(await confirmRows(h)).toEqual([
      '바뀜: 이 형식·버전에 자리가 없는 값을 뺐습니다(객체는 남습니다). (1) 투명도 1',
      '빠짐: 이 버전으로 쓸 수 없는 도형 1개를 뺐습니다(원본 자료가 없거나 다른 버전). (1) 3DSOLID',
    ]);
    await pressSave(h);
    expect(h.saves).toEqual(['dwg-AC1015']);
    expect(model(h.files[0]!)).toEqual(['LINE']);
  });

  it.each(['AC1032', 'AC1015'])('%s DWG: 놓을 수 없는 원호 정렬 문자 — 저장 전 확인에 묻고(전에는 묻지 않고 저장 뒤 「참고:」로만), 저장한 뒤 다시 적지 않는다', async (ver) => {
    const h = dwgApp(ver);
    const s = h.st.session;
    const text = {
      ...entityDefaults(),
      ...arcTextDefaults(),
      transparency: 50,
      type: 'ARCALIGNEDTEXT',
      handle: s.newHandle(),
      text: 'ABC',
      center: p(0, 0),
      radius: 10,
      startAngle: 0,
      endAngle: Math.PI,
      style: 'Standard',
      height: 1,
      alignment: 4,
      leftOffset: 20,
      rightOffset: 20,
    } as unknown as Entity;
    s.commit({ label: 'ARCTEXT', ops: [{ kind: 'add', block: MODEL_SPACE, entity: text }] });
    void h.app.run('QSAVE');
    // R2000에서 전에는 빠지는 문자의 「투명도 1」을 「객체는 남습니다」로 물었다
    expect(await confirmRows(h)).toEqual(['빠짐: 배치할 수 없는 원호 정렬 문자를 쓰지 않았습니다. (1)']);
    await pressSave(h);
    expect(h.saves).toEqual([`dwg-${ver}`]);
    expect(model(h.files[0]!)).toEqual([]);
    expect(h.out().filter((l) => l.includes('원호 정렬 문자'))).toEqual([]);
  });
});

describe('730차: 진짜 App에서 DWG로 저장 — 모양이 잘못된 타원·정의 없는 이미지를 DXF처럼 빼고 저장 전 확인에 묻는다(전에는 묻지 않고 그대로 써 정의 핸들 0·축 0 타원이 파일에 남았다)', () => {
  const p = (x: number, y: number) => ({ x, y, z: 0 });
  const dwgApp = (ver: string) => {
    const h = setup([]);
    h.doc.format = 'dwg';
    h.doc.version = ver;
    const files: Uint8Array[] = [];
    (h.app.engine as unknown as { save: unknown }).save = async (_id: number, fmt: string, version: string) => {
      h.saves.push(`${fmt}-${version}`);
      const w = writeDwg(h.doc, { version: version as never });
      files.push(w.data);
      return { data: w.data, warnings: w.warnings, ms: 1 };
    };
    return { ...h, files };
  };

  it.each(['AC1032', 'AC1015'])('%s DWG: 저장 전 확인에 두 줄, 그래도 저장하면 선만 남는다', async (ver) => {
    const h = dwgApp(ver);
    const s = h.st.session;
    const image = {
      ...entityDefaults(),
      type: 'IMAGE',
      handle: s.newHandle(),
      insert: p(0, 0),
      uVector: p(1, 0),
      vVector: p(0, 1),
      imageSize: { x: 10, y: 10 },
      displayFlags: 7,
      clipping: false,
      brightness: 50,
      contrast: 50,
      fade: 0,
      clipBoundaryType: 1,
      clipBoundary: [],
    } as unknown as Entity;
    const ellipse = { ...entityDefaults(), type: 'ELLIPSE', handle: s.newHandle(), center: p(0, 0), majorAxis: p(0, 0), ratio: 0.5, startParam: 0, endParam: Math.PI * 2 } as Entity;
    const line = { ...entityDefaults(), type: 'LINE', handle: s.newHandle(), start: p(0, 0), end: p(5, 5) } as Entity;
    s.commit({ label: 'IMAGE·ELLIPSE·LINE', ops: [image, ellipse, line].map((entity) => ({ kind: 'add' as const, block: MODEL_SPACE, entity })) });
    void h.app.run('QSAVE');
    await until(() => !!document.querySelector('.dialog .save-loss') || h.downloads.length > 0);
    expect([...document.querySelectorAll('.dialog .save-loss li')].map((x) => x.textContent ?? '')).toEqual([
      '빠짐: IMAGEDEF가 없거나 R12라 IMAGE를 쓰지 않았습니다. (1)',
      '빠짐: 모양이 잘못된 객체를 쓰지 않았습니다. (1) ELLIPSE',
    ]);
    ([...document.querySelectorAll('.dialog footer button')].find((b) => b.textContent === '그래도 저장') as HTMLButtonElement | undefined)?.click();
    await until(() => h.downloads.length > 0);
    expect(h.saves).toEqual([`dwg-${ver}`]);
    expect(readCadFile(h.files[0]!).blocks.get(MODEL_SPACE)!.entities.map((e) => e.type)).toEqual(['LINE']);
  });
});

describe('731차: 진짜 App에서 DWG로 저장 — 이름만 있는 쉐이프(DXF에서 읽음)의 번호를 모르면 저장 전 확인에 묻고 뺀다(전에는 묻지 않고 번호 0으로 써 이름을 잃었다)', () => {
  const p = (x: number, y: number) => ({ x, y, z: 0 });

  it.each(['AC1032', 'AC1015'])('%s DWG: 저장 전 확인에 한 줄, 그래도 저장하면 선만 남는다', async (ver) => {
    const h = setup([]);
    h.doc.format = 'dwg';
    h.doc.version = ver;
    const files: Uint8Array[] = [];
    (h.app.engine as unknown as { save: unknown }).save = async (_id: number, fmt: string, version: string) => {
      h.saves.push(`${fmt}-${version}`);
      const w = writeDwg(h.doc, { version: version as never });
      files.push(w.data);
      return { data: w.data, warnings: w.warnings, ms: 1 };
    };
    const s = h.st.session;
    const shape = { ...entityDefaults(), type: 'SHAPE', handle: s.newHandle(), insert: p(0, 0), size: 1, name: 'BOX731', rotation: 0, widthFactor: 1, oblique: 0 } as Entity;
    const line = { ...entityDefaults(), type: 'LINE', handle: s.newHandle(), start: p(0, 0), end: p(5, 5) } as Entity;
    s.commit({ label: 'SHAPE·LINE', ops: [shape, line].map((entity) => ({ kind: 'add' as const, block: MODEL_SPACE, entity })) });
    void h.app.run('QSAVE');
    await until(() => !!document.querySelector('.dialog .save-loss') || h.downloads.length > 0);
    expect([...document.querySelectorAll('.dialog .save-loss li')].map((x) => x.textContent ?? '')).toEqual(['빠짐: 쉐이프 파일(SHX)에서 쉐이프 번호를 찾지 못해 SHAPE를 쓰지 않았습니다. (1)']);
    ([...document.querySelectorAll('.dialog footer button')].find((b) => b.textContent === '그래도 저장') as HTMLButtonElement | undefined)?.click();
    await until(() => h.downloads.length > 0);
    expect(h.saves).toEqual([`dwg-${ver}`]);
    expect(readCadFile(files[0]!).blocks.get(MODEL_SPACE)!.entities.map((e) => e.type)).toEqual(['LINE']);
  });
});

describe('734차: 진짜 App에서 DWG로 저장 — 지을 수 없어 정의점으로 간단히 그린 치수(종류 7)는 빈 그림 블록으로 쓰므로 저장 전 확인에 묻는다(전에는 묻지 않고 저장 뒤 「참고: 없는 블록…」만)', () => {
  const p = (x: number, y: number) => ({ x, y, z: 0 });
  /** 블록 이름 없는 종류 7 치수(DXF에서 읽음 — 화면은 정의점으로 간단히 그린다) */
  const dim7 = (): Entity =>
    readCadFile(
      new TextEncoder().encode(
        ['0', 'SECTION', '2', 'ENTITIES', '0', 'DIMENSION', '5', 'E7', '8', '0', '10', '0', '20', '5', '30', '0', '11', '5', '21', '6', '31', '0', '70', '7', '3', 'Standard', '13', '0', '23', '0', '33', '0', '14', '10', '24', '0', '34', '0', '50', '0', '0', 'ENDSEC', '0', 'EOF', ''].join('\n'),
      ),
    ).blocks.get(MODEL_SPACE)!.entities[0]!;

  it.each(['AC1032', 'AC1015'])('%s DWG: 「바뀜」 한 줄, 그래도 저장하면 치수는 빈 그림 블록으로 남고 저장 뒤 「참고:」로 다시 적지 않는다', async (ver) => {
    const h = setup([]);
    h.doc.format = 'dwg';
    h.doc.version = ver;
    const files: Uint8Array[] = [];
    (h.app.engine as unknown as { save: unknown }).save = async (_id: number, fmt: string, version: string) => {
      h.saves.push(`${fmt}-${version}`);
      const w = writeDwg(h.doc, { version: version as never });
      files.push(w.data);
      return { data: w.data, warnings: w.warnings, ms: 1 };
    };
    const s = h.st.session;
    const dim = { ...dim7(), handle: s.newHandle() } as Entity;
    const line = { ...entityDefaults(), type: 'LINE', handle: s.newHandle(), start: p(0, 0), end: p(5, 5) } as Entity;
    s.commit({ label: 'DIMENSION·LINE', ops: [dim, line].map((entity) => ({ kind: 'add' as const, block: MODEL_SPACE, entity })) });
    void h.app.run('QSAVE');
    await until(() => !!document.querySelector('.dialog .save-loss') || h.downloads.length > 0);
    expect([...document.querySelectorAll('.dialog .save-loss li')].map((x) => x.textContent ?? '')).toEqual([
      '바뀜: 치수 스타일대로 다시 만들 수 없는 치수는 빈 그림 블록으로 썼습니다(화면에 정의점으로 간단히 그린 그림은 넣지 않습니다). (1)',
    ]);
    ([...document.querySelectorAll('.dialog footer button')].find((b) => b.textContent === '그래도 저장') as HTMLButtonElement | undefined)?.click();
    await until(() => h.downloads.length > 0);
    expect(h.saves).toEqual([`dwg-${ver}`]);
    const back = readCadFile(files[0]!);
    expect(back.blocks.get(MODEL_SPACE)!.entities.map((e) => (e.type === 'DIMENSION' ? `DIMENSION ${back.blocks.get(e.block.toUpperCase())?.entities.length}` : e.type))).toEqual(['DIMENSION 0', 'LINE']);
    expect(h.out().filter((x) => x.includes('없는 블록을 가리키는') || x.includes('치수 스타일대로'))).toEqual([]);
  });
});
