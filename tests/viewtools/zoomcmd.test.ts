/**
 * 22차: ZOOM·PAN 명령이 화면에 넘기는 값(진짜 App, 화면은 호출을 받아 적는 가짜). 카메라 셈은 vpzoom.test.ts.
 * 도움말 ZOOM: 중심(C)은 중심점과 배율 또는 높이, 축척은 nX(현재 뷰에 대해)·nXP(도면 공간 단위에 대해).
 * "To Lock the Scale of a Layout Viewport": 화면표시가 잠긴 뷰포트는 뷰포트 축척이 그대로다.
 * 25차: 도움말 ZOOM 전체 — 늘 도면을 재생성하므로 투명하게 쓸 수 없다(다른 명령 안의 'ZOOM에서 전체(A)는 알리고 하지 않는다).
 */
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MODEL_SPACE, PAPER_SPACE, type LineEntity } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { browserGlobals } from '../polish/fakes';
import { makeApp, settle } from '../polish/real-app';
import type { DirectCommandLine } from '../direct/fakes';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

beforeAll(() => {
  const g = browserGlobals();
  vi.stubGlobal('window', g.window);
  vi.stubGlobal('document', g.document);
});
afterAll(() => vi.unstubAllGlobals());

/**
 * 화면 줌 메서드를 받아 적는 가짜로 바꾼 App. msvp: 뷰포트 안(MSPACE)인 척 — 뷰포트 종이 높이 70, 잠금.
 * limitsOk: 화면이 한계 기준 줌(ZOOM n — 23차)을 할 수 있는지(한계를 쓸 수 없으면 false — 명령이 nX로 돈다)
 */
function setup(msvp: { locked: boolean } | null = null, limitsOk = true) {
  const h = makeApp();
  registerCommands(h.app);
  h.app.osnapOn = false;
  h.app.dynOn = false;
  const calls: [string, ...unknown[]][] = [];
  const rec =
    (name: string, ret?: unknown) =>
    (...a: unknown[]) => {
      calls.push([name, ...a]);
      return ret;
    };
  const xp = msvp ? (msvp.locked ? 'locked' : 'done') : 'none';
  Object.assign(h.view, {
    zoomCenter: rec('zoomCenter'),
    zoomPaperScale: rec('zoomPaperScale', xp),
    zoomLimits: rec('zoomLimits', limitsOk),
    zoomCenterAt: rec('zoomCenterAt'),
    zoomPrevious: rec('zoomPrevious', false),
    zoomExtents: rec('zoomExtents'),
    zoomAll: rec('zoomAll'),
    zoomRect: rec('zoomRect'),
    panWorld: rec('panWorld'),
    viewHeight: () => 600,
    msViewport: () => (msvp ? { height: 70, locked: msvp.locked } : null),
  });
  const cl = h.cmd as unknown as DirectCommandLine;
  const type = async (...ts: string[]) => {
    for (const t of ts) {
      cl.type(t);
      await settle();
    }
  };
  const zoom = async (...ts: string[]) => {
    void h.app.run('ZOOM');
    await settle();
    await type(...ts);
  };
  return { ...h, calls, type, zoom };
}

describe('ZOOM·PAN 명령(진짜 App)', () => {
  it('프롬프트에 중심(C), 축척 입력 nX·nXP·숫자만', async () => {
    const h = setup({ locked: false });
    void h.app.run('ZOOM');
    await settle();
    expect(h.cmd.prompt).toContain('[전체(A)/중심(C)/범위(E)/이전(P)/윈도우(W)/객체(O)/축척(S)]');
    await h.type('2X');
    await h.zoom('.5xp');
    await h.zoom('3');
    await h.zoom('S', '0.05XP');
    await h.zoom('S', '4x');
    // 숫자만(23차): 도면 한계에 대해 — MSPACE·모형 공간은 모형 한계(새 미터 도면 0,0–420,297)
    const lim = { x0: 0, y0: 0, x1: 420, y1: 297 };
    expect(h.calls).toEqual([['zoomCenter', 2], ['zoomPaperScale', 0.5], ['zoomLimits', 3, lim], ['zoomPaperScale', 0.05], ['zoomCenter', 4]]);
    expect(h.app.busyCommand).toBeFalsy();
  });

  it('숫자만(n): 도면 한계에 대해(도움말 ZOOM 축척 — 2면 도면 한계로 줌했을 때의 두 배). 배치는 그 배치의 한계, 쓸 수 없으면 nX처럼', async () => {
    const h = setup(null);
    h.doc.header.set('$LIMMIN', { x: -10, y: 5 });
    h.doc.header.set('$LIMMAX', { x: 90, y: 55 });
    await h.zoom('2');
    await h.zoom('S', '.5');
    expect(h.calls).toEqual([
      ['zoomLimits', 2, { x0: -10, y0: 5, x1: 90, y1: 55 }],
      ['zoomLimits', 0.5, { x0: -10, y0: 5, x1: 90, y1: 55 }],
    ]);
    // 배치의 도면 공간: 배치 객체의 한계(모형 한계가 아니라)
    const p = setup(null);
    const lay = p.doc.layouts.find((l) => l.blockName.toUpperCase() === PAPER_SPACE)!;
    lay.limitsMin = { x: 0, y: 0 };
    lay.limitsMax = { x: 297, y: 210 };
    p.st.space = PAPER_SPACE;
    await p.zoom('2');
    expect(p.calls).toEqual([['zoomLimits', 2, { x0: 0, y0: 0, x1: 297, y1: 210 }]]);
    // 한계가 없거나 화면이 쓸 수 없다고 하면(넓이 0) nX처럼
    const none = setup(null);
    none.doc.header.delete('$LIMMIN');
    await none.zoom('2');
    expect(none.calls).toEqual([['zoomCenter', 2]]);
    const flat = setup(null, false);
    await flat.zoom('2');
    expect(flat.calls).toEqual([['zoomLimits', 2, { x0: 0, y0: 0, x1: 420, y1: 297 }], ['zoomCenter', 2]]);
  });

  it('nXP: 뷰포트 밖이면 이전처럼 nX, 화면표시가 잠긴 뷰포트면 바꾸지 않고 알린다', async () => {
    const out = setup(null);
    await out.zoom('0.1xp');
    expect(out.calls).toEqual([['zoomPaperScale', 0.1], ['zoomCenter', 0.1]]);
    const locked = setup({ locked: true });
    await locked.zoom('0.1xp');
    expect(locked.calls).toEqual([['zoomPaperScale', 0.1]]);
    expect(locked.out().at(-1)).toBe('화면표시가 잠긴 뷰포트는 축척을 바꾸지 않습니다.');
  });

  it('중심(C): 중심점과 높이·nX(지금 높이 ÷ n)·nXP(뷰포트 높이 ÷ n)·Enter(지금 높이)', async () => {
    const h = setup({ locked: false });
    await h.zoom('C', '200,100');
    expect(h.cmd.prompt).toBe('배율 또는 높이 입력 <600.0000>:');
    await h.type('300');
    await h.zoom('C', '200,100', '2x');
    await h.zoom('C', '200,100', '0.1XP');
    await h.zoom('C', '-5,7', '');
    expect(h.calls).toEqual([
      ['zoomCenterAt', 200, 100, 300],
      ['zoomCenterAt', 200, 100, 300],
      ['zoomCenterAt', 200, 100, 700],
      ['zoomCenterAt', -5, 7],
    ]);
    // 0 이하·글자는 다시 묻는다
    await h.zoom('C', '1,1', '0', 'abc', '50');
    expect(h.calls.at(-1)).toEqual(['zoomCenterAt', 1, 1, 50]);
    expect(h.out().filter((t) => t === '0보다 큰 값을 입력하십시오.')).toHaveLength(2);
    expect(h.app.busyCommand).toBeFalsy();
  });

  it('분수 축척(771차): 첫 물음과 축척(S)과 중심(C)에서 받고, 읽지 못한 축척은 알리고 다시 묻는다', async () => {
    const h = setup({ locked: false });
    const lim = { x0: 0, y0: 0, x1: 420, y1: 297 };
    await h.zoom('1/50XP');
    await h.zoom('1/2x');
    await h.zoom('1/4');
    await h.zoom('S', '1/0xp', '1/20xp');
    await h.zoom('C', '200,100', '1/10XP');
    await h.zoom('C', '200,100', '1/2X');
    expect(h.calls).toEqual([['zoomPaperScale', 0.02], ['zoomCenter', 0.5], ['zoomLimits', 0.25, lim], ['zoomPaperScale', 0.05], ['zoomCenterAt', 200, 100, 700], ['zoomCenterAt', 200, 100, 1200]]);
    expect(h.out().filter((t) => t === '0보다 큰 값을 입력하십시오.')).toHaveLength(1);
    // 중심(C)의 높이는 안내의 기본값과 같은 피트-인치로도
    await h.zoom('C', '0,0', `-3'`, `2'-6"`);
    expect(h.calls.at(-1)).toEqual(['zoomCenterAt', 0, 0, 30]);
    expect(h.app.busyCommand).toBeFalsy();
  });

  it('중심(C) nXP: 잠긴 뷰포트는 알리고 끝, 뷰포트 밖은 nX처럼', async () => {
    const locked = setup({ locked: true });
    await locked.zoom('C', '0,0', '0.5xp');
    expect(locked.calls).toEqual([]);
    expect(locked.out().at(-1)).toBe('화면표시가 잠긴 뷰포트는 축척을 바꾸지 않습니다.');
    const model = setup(null);
    await model.zoom('C', '0,0', '0.5xp');
    expect(model.calls).toEqual([['zoomCenterAt', 0, 0, 1200]]);
  });

  it('윈도우·범위·이전, PAN 두 점은 배율 그대로 옮기기(panWorld)', async () => {
    const h = setup({ locked: false });
    await h.zoom('W', '-100,-300', '1100,800');
    await h.zoom('E');
    await h.zoom('A');
    await h.zoom('P');
    expect(h.out().at(-1)).toBe('이전 화면이 없습니다.');
    void h.app.run('PAN');
    await settle();
    await h.type('0,0', '100,50');
    // 전체(A — 24차): 범위 줌이 아니라 도면 한계와 함께(도움말 ZOOM 전체 — 범위와 격자 한계 가운데 큰 쪽)
    expect(h.calls).toEqual([['zoomRect', -100, -300, 1100, 800], ['zoomExtents'], ['zoomAll', { x0: 0, y0: 0, x1: 420, y1: 297 }], ['zoomPrevious'], ['panWorld', 100, 50]]);
  });

  it('범위(E)·전체(A)는 미뤄 둔 다시 그리기를 끝낸 뒤에 범위를 본다(45차 — 편집 직후 옛 장면 범위로 빈 화면이 나왔다)', async () => {
    const h = setup(null);
    h.app.edits.flush = async () => {
      await Promise.resolve();
      h.calls.push(['flush']);
    };
    await h.zoom('E');
    await h.zoom('A');
    await h.zoom('W', '0,0', '10,10');
    expect(h.calls).toEqual([['flush'], ['zoomExtents'], ['flush'], ['zoomAll', { x0: 0, y0: 0, x1: 420, y1: 297 }], ['zoomRect', 0, 0, 10, 10]]);
  });

  it('메뉴·단추의 전체 보기도 다시 그리기를 끝낸 뒤에 범위를 본다(46차)', async () => {
    const h = setup(null);
    h.app.edits.flush = async () => {
      await Promise.resolve();
      h.calls.push(['flush']);
    };
    await h.app.zoomToExtents();
    expect(h.calls).toEqual([['flush'], ['zoomExtents']]);
  });

  it('가운데 버튼 두 번 누르기(뷰의 onZoomExtents)도 다시 그리기를 끝낸 뒤에 범위를 본다', async () => {
    const h = setup(null);
    h.app.edits.flush = async () => {
      await Promise.resolve();
      h.calls.push(['flush']);
    };
    const hook = (h.view as unknown as { onZoomExtents: (() => void) | null }).onZoomExtents;
    expect(hook).toBeTypeOf('function');
    hook!();
    await settle();
    expect(h.calls).toEqual([['flush'], ['zoomExtents']]);
  });

  it('모두 선택은 다시 그리기가 끝난 장면에서 고른다(46차 — 지우고 되돌린 직후 0개를 골랐다)', async () => {
    const h = setup(null);
    // 682차: SELECTALL이 객체 선택 「ALL」과 같은 도면층 규칙(`DocState.allPick`)을 써 도면에 없는 핸들은 고르지 않는다 — 장면에 둘 선을
    // 진짜 LINE으로 그어 둔다(전에는 도면에 없는 가짜 핸들 'A1'; 시험 뜻 — 다시 그리기가 끝난 장면에서 고름 — 은 그대로)
    registerDrawCommands(h.app);
    void h.app.run('LINE');
    await settle();
    await h.type('0,0', '1,1', '');
    const hd = h.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'LINE')?.handle ?? '';
    expect(hd, 'LINE 하나(시험 전제)').not.toBe('');
    h.st.scenes.set(h.st.space, { entities: [] } as never);
    h.app.edits.flush = async () => {
      await Promise.resolve();
      h.st.scenes.set(h.st.space, { entities: [{ handle: hd, minX: 0, minY: 0, maxX: 1, maxY: 1 }] } as never);
    };
    await h.app.run('SELECTALL');
    expect(h.out().at(-1)).toBe('1개를 선택했습니다.');
  });

  it('전체(A): 배치의 도면 공간은 그 배치의 한계, 한계가 없으면 null(화면이 범위 줌으로)', async () => {
    const p = setup(null);
    const lay = p.doc.layouts.find((l) => l.blockName.toUpperCase() === PAPER_SPACE)!;
    lay.limitsMin = { x: -5, y: 0 };
    lay.limitsMax = { x: 297, y: 210 };
    p.st.space = PAPER_SPACE;
    await p.zoom('A');
    const none = setup(null);
    none.doc.header.delete('$LIMMAX');
    await none.zoom('A');
    expect([...p.calls, ...none.calls]).toEqual([
      ['zoomAll', { x0: -5, y0: 0, x1: 297, y1: 210 }],
      ['zoomAll', null],
    ]);
  });
});

describe("투명 ZOOM('ZOOM)의 전체(A) — 25차", () => {
  const TRANSPARENT_ALL = '전체(A)는 도면을 늘 재생성하므로 다른 명령 중에 투명하게 쓸 수 없습니다.';

  it("LINE 안의 'ZOOM·ZOOM에서 전체(A)는 알리고 화면을 바꾸지 않은 채 LINE으로 돌아간다. 다른 옵션은 그대로 투명하게", async () => {
    const h = setup(null);
    registerDrawCommands(h.app);
    void h.app.run('LINE');
    await settle();
    await h.type('0,0');
    const linePrompt = h.cmd.prompt;
    await h.type("'ZOOM");
    expect(h.cmd.prompt).toContain('[전체(A)/중심(C)/범위(E)/이전(P)/윈도우(W)/객체(O)/축척(S)]');
    expect(h.view.overlay.tip?.trim()).toBe('윈도우 구석 지정, 축척 비율(nX 또는 nXP) 입력, 또는');
    await h.type('A');
    expect(h.out().at(-1)).toBe(TRANSPARENT_ALL);
    expect(h.app.busyCommand).toBe('LINE');
    expect(h.cmd.prompt).toBe(linePrompt);
    // 커서 옆 안내도 LINE의 것으로 돌아온다(전에는 ZOOM 프롬프트의 안내가 커서를 움직일 때까지 남았다)
    expect(h.view.overlay.tip?.trim()).toBe('다음 점 지정 또는');
    // 작은따옴표 없이 친 ZOOM(점 프롬프트의 투명 명령 이름)도 같다
    await h.type('ZOOM', 'A');
    expect(h.out().at(-1)).toBe(TRANSPARENT_ALL);
    // 범위(E)·윈도우(W)·nX는 그대로 투명하게 돌고 LINE으로 돌아간다
    await h.type("'Z", 'E');
    await h.type("'ZOOM", 'W', '-100,-300', '1100,800');
    await h.type("'Z", '2X');
    expect(h.calls).toEqual([['zoomExtents'], ['zoomRect', -100, -300, 1100, 800], ['zoomCenter', 2]]);
    expect(h.app.busyCommand).toBe('LINE');
    await h.type('10,0', '');
    const lines = h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is LineEntity => e.type === 'LINE');
    expect(lines.map((l) => [l.start.x, l.start.y, l.end.x, l.end.y])).toEqual([[0, 0, 10, 0]]);
    expect(h.app.busyCommand).toBeFalsy();
  });

  it('명령 밖에서 시작한 ZOOM의 전체(A)는 이전처럼(알림 없음)', async () => {
    const h = setup(null);
    await h.zoom('A');
    expect(h.calls).toEqual([['zoomAll', { x0: 0, y0: 0, x1: 420, y1: 297 }]]);
    expect(h.out()).not.toContain(TRANSPARENT_ALL);
  });
});
