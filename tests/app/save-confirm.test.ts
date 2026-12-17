// @vitest-environment jsdom
/**
 * 저장 전 확인: 쓰기 결과에 빠지는 객체가 있으면 파일을 내기 전에 목록을 보이고 묻는다.
 * 취소하면 파일을 내지 않고(도면은 고친 상태 그대로), 확인하면 저장한다. 손실이 없으면 묻지 않는다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerSaveCommands } from '../../src/app/save';
import { scriptVars } from '../../src/app/script';
import { writeDxf } from '../../src/io/dxf/writer';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

function setup(warnings: { code: string; message: string; count?: number; detail?: Record<string, unknown> }[]) {
  const h = makeApp();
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
  const end = Date.now() + 15000;
  while (!cond() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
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
      await until(() => h.out().some((x) => x.includes('그래도 저장하시겠습니까')));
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
