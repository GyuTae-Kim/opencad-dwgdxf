// @vitest-environment jsdom
/**
 * 366차: 365차가 보고 둔 늦은 콜백 셋 풀기(ROADMAP 「365차에 보고 두 것」 (1)·(2)·(4) — 새 감사 주제 없음).
 * 가) 도면 비교(COMPARE·-COMPARE)·비교 스냅샷(COMPAREEXPORT)·외부 참조 비교(XCOMPARE)는 바쁨 막을 그릴 틈(30ms)을 기다린 뒤 비교를 설치(스냅샷을 엶)했다.
 *     그 틈에는 입력 요청이 없어 Esc·탭 바꿈·도면 닫기가 명령만 끝내고(「*취소*」), 기다림이 끝나면 끝난 명령이 비교를 설치했다(닫은 도면에도).
 *     이제 App.run이 명령 문맥에 취소 신호(CommandContext.signal)를 주고, 틈 뒤에 그 신호를 본다.
 * 나) LAYWALK·FIELD는 「객체 선택」으로 상자를 숨기고 도면에서 고르는 동안 그 도면을 닫으면 고르기만 취소되고 닫은 도면의 상자가 다시 보였다
 *     (FIELD는 확인을 누르면 닫은 도면의 필드 넣기로 이어짐). 이제 다시 보이기 전에 그 도면이 열려 있는지 보고 닫혔으면 상자를 닫는다(탭만 바꾸면 그대로 다시 보임).
 * 다) 블록 팔레트에 끌어 놓은 자리 넣기는 삽입점 물음을 0ms 뒤·25ms씩 1초까지 기다려 그때의 점 물음에 넣었다 — 그 ADCADD가 먼저 끝나면 뒤에 뜬
 *     다른 명령의 점 물음에 넣을 수 있었다. 이제 그 ADCADD가 끝나면(넣음·취소) 그만둔다.
 * 가짜 시계는 setTimeout·clearTimeout만(가·다). 표는 docs/CHANGELOG.md 366차 절, 늦은 콜백 자리 표는 tests/ui/latecallbacks365.test.ts.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CadDocument, Entity } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import type { CommandContext } from '../../src/app/app';
import { DocState } from '../../src/app/docstate';
import { bindCommitHooks } from '../../src/app/hooks';
import { EditSession } from '../../src/edit/session';
import { CompareSession } from '../../src/app/compare-session';
import { activeCompare, closeCompare, registerCompareCommands } from '../../src/app/compare';
import { registerLayWalkCommands } from '../../src/app/laywalk';
import { registerFieldCommands } from '../../src/app/fieldcmds';
import { registerBlkPaletteCommands } from '../../src/app/blkcmds-palette';
import { registerDesignCenterCommands } from '../../src/app/designcenter';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
// 비교 도구막대는 빈 칸(셸이 없는 시험 앱 — 설치 여부는 세션 install로 센다)
vi.mock('../../src/app/compare-ui', async (orig) => ({
  ...(await orig<object>()),
  CompareToolbar: class {
    update(): void {}
    setVisible(): void {}
    dispose(): void {}
  },
}));

/** 둘째 도면(탭) — App.addDocument처럼 편집 세션을 확정 고리에 잇는다 */
function secondDoc(h: RealApp, name = 'u.dwg'): DocState {
  const doc = createNewDocument('metric');
  const st = new DocState(2, doc, name, 0, 0);
  st.session = new EditSession(doc, () => {});
  bindCommitHooks(h.app, st);
  h.app.docs.push(st);
  return st;
}

/** 마이크로태스크만 비운다(가짜 시계 동안 — 이벤트 고리를 넘기지 않아 차례가 늘 같다, 공용 규칙 13번 예외) */
async function drain(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

// ---------------------------------------------------------------------------
// 가) 비교 시작·스냅샷의 30ms 틈
// ---------------------------------------------------------------------------

const RESULT = { onlyCurrent: [], onlyCompare: [], common: 0, filtered: { current: 0, compare: 0 }, sameLineage: false };

describe('가) 비교 시작·스냅샷의 30ms 틈 — 그사이 명령이 끝나면 비교를 설치하지 않는다(CommandContext.signal)', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // 비교 계산·그리기는 셈 밖(가짜 화면) — 설치·닫기만 센다
    vi.spyOn(CompareSession.prototype, 'compare').mockImplementation(function (this: CompareSession) {
      this.result = RESULT as never;
      return RESULT as never;
    });
    vi.spyOn(CompareSession.prototype, 'install').mockImplementation(() => {});
    vi.spyOn(CompareSession.prototype, 'close');
  });
  afterEach(() => {
    closeCompare();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function compareApp(): { h: RealApp; st2: DocState } {
    const h = makeApp();
    registerCompareCommands(h.app);
    return { h, st2: secondDoc(h) };
  }

  it('App.run은 명령 문맥에 취소 신호를 준다 — Esc·다른 명령 시작에 aborted, 끝까지 돈 명령은 그대로', async () => {
    const h = makeApp();
    const seen: CommandContext[] = [];
    h.app.register({
      name: 'WAIT366',
      title: '기다림',
      async run(ctx) {
        seen.push(ctx);
        await new Promise((r) => setTimeout(r, 30));
      },
    });
    const a = h.app.run('WAIT366');
    h.app.cancel();
    const b = h.app.run('WAIT366');
    const c = h.app.run('WAIT366');
    vi.advanceTimersByTime(30);
    await Promise.all([a, b, c]);
    expect(seen.map((x) => x.signal?.aborted)).toEqual([true, true, false]);
  });

  it('대조: 끝내지 않으면 30ms 뒤 비교를 설치한다(셈이 눈멀지 않았다)', async () => {
    const { h } = compareApp();
    const run = h.app.run('-COMPARE', 'u.dwg');
    expect(CompareSession.prototype.install).not.toHaveBeenCalled();
    vi.advanceTimersByTime(30);
    await run;
    expect(CompareSession.prototype.install).toHaveBeenCalledTimes(1);
    expect(activeCompare()?.st).toBe(h.st);
    expect(h.out().some((l) => l.includes('비교했습니다'))).toBe(true);
  });

  it.each([
    ['Esc(App.cancel)', (h: RealApp, _st2: DocState) => h.app.cancel()],
    ['탭 바꿈(App.activate)', (h: RealApp, st2: DocState) => h.app.activate(st2)],
    ['그 도면 닫기(App.close)', (h: RealApp, _st2: DocState) => void h.app.close(h.st, true)],
  ])('30ms 안에 %s — 시계를 돌려도 설치 0·비교 세션 없음·만든 세션은 닫음·결과 글 0', async (_, end) => {
    const { h, st2 } = compareApp();
    const run = h.app.run('-COMPARE', 'u.dwg');
    end(h, st2);
    expect(h.app.busyCommand).toBeNull();
    expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
    await run;
    expect(CompareSession.prototype.install, '끝난 명령의 비교 설치').not.toHaveBeenCalled();
    expect(activeCompare()).toBeNull();
    expect(CompareSession.prototype.close).toHaveBeenCalledTimes(1);
    expect(h.out().filter((l) => l.includes('비교했습니다'))).toEqual([]);
  });

  it('스냅샷(COMPAREEXPORT): 30ms 안에 Esc면 스냅샷 도면을 만들지 않는다(대조: 끝내지 않으면 엔진에 넘긴다)', async () => {
    const { h } = compareApp();
    const adopt = vi.fn(async () => {
      throw new Error('adopt');
    });
    (h.engine as unknown as { adopt: typeof adopt }).adopt = adopt;
    const started = h.app.run('-COMPARE', 'u.dwg');
    vi.advanceTimersByTime(30);
    await started;
    expect(activeCompare()).not.toBeNull();
    const ok = h.app.run('COMPAREEXPORT');
    vi.advanceTimersByTime(30);
    await ok;
    expect(adopt, '대조').toHaveBeenCalledTimes(1);
    const cancelled = h.app.run('COMPAREEXPORT');
    h.app.cancel();
    vi.advanceTimersByTime(30);
    await cancelled;
    expect(adopt, '끝난 명령의 스냅샷').toHaveBeenCalledTimes(1);
  });

  it('외부 참조 비교(xcompare.ts start)도 같은 꼴 — 30ms 기다림 뒤·비교·설치 앞에서 취소 신호를 본다', () => {
    const src = readFileSync(join(process.cwd(), 'src/app/xcompare.ts'), 'utf8');
    const body = src.slice(src.indexOf('async function start('), src.indexOf('/** XCOMPARE */'));
    const at = (s: string) => body.indexOf(s);
    const wait = at('await new Promise((r) => setTimeout(r, 30));');
    expect(wait).toBeGreaterThan(0);
    expect(at('if (ctx.signal?.aborted) {')).toBeGreaterThan(wait);
    expect(at('if (ctx.signal?.aborted) {')).toBeLessThan(at('s.compare();'));
    expect(at('s.close();')).toBeLessThan(at('s.install();'));
  });
});

// ---------------------------------------------------------------------------
// 나) LAYWALK·FIELD 숨긴 상자 고르기
// ---------------------------------------------------------------------------

describe('나) LAYWALK·FIELD — 상자를 숨기고 도면에서 고르는 동안 그 도면을 닫으면 상자를 닫는다(탭만 바꾸면 다시 보임)', () => {
  afterEach(() => {
    document.body.replaceChildren();
  });

  const dialogOf = (label: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => d.getAttribute('aria-label')?.startsWith(label)) ?? null;
  const buttonOf = (d: HTMLElement, text: string) => [...d.querySelectorAll('button')].find((b) => b.textContent === text) as HTMLButtonElement;

  async function walkPicking(): Promise<{ h: RealApp; st2: DocState; dlg: HTMLElement }> {
    const h = makeApp();
    const st2 = secondDoc(h);
    registerLayWalkCommands(h.app);
    void h.app.run('LAYWALK');
    await settle();
    const dlg = dialogOf('도면층 탐색')!;
    buttonOf(dlg, '객체 선택(S)').click();
    await settle();
    expect(dlg.parentElement!.style.display, '고르는 동안 숨김').toBe('none');
    expect(h.app.pendingInput?.kind).toBe('select');
    return { h, st2, dlg };
  }

  it('LAYWALK: 고르는 동안 그 도면을 닫으면 상자가 다시 보이지 않고 닫히며 명령도 끝난다', async () => {
    const { h, st2 } = await walkPicking();
    expect(await h.app.close(h.st, true)).toBe(true);
    await settle();
    expect(h.app.active).toBe(st2);
    expect(dialogOf('도면층 탐색'), '닫은 도면의 상자').toBeNull();
    expect(h.app.busyCommand).toBeNull();
  });

  it('대조(LAYWALK): 탭만 바꾸면 고르기만 취소되고 상자가 다시 보인다(모델리스 상자 — 그대로)', async () => {
    const { h, st2, dlg } = await walkPicking();
    h.app.activate(st2);
    await settle();
    expect(dlg.isConnected).toBe(true);
    expect(dlg.parentElement!.style.display).toBe('');
    expect(h.app.busyCommand).toBe('LAYWALK');
    buttonOf(dlg, '닫기').click();
    await settle();
    expect(h.app.busyCommand).toBeNull();
  });

  it('FIELD: 객체를 고르는 동안 그 도면을 닫으면 필드 상자가 닫히고(null) 명령이 끝난다 — 닫은 도면에 필드를 넣는 길 없음', async () => {
    const h = makeApp();
    const st2 = secondDoc(h);
    registerFieldCommands(h.app);
    void h.app.run('FIELD');
    await settle();
    const dlg = dialogOf('필드')!;
    const names = dlg.querySelector<HTMLSelectElement>('select[aria-label="필드 이름"]')!;
    names.value = 'Object';
    names.dispatchEvent(new Event('change'));
    buttonOf(dlg, '객체 선택').click();
    await settle();
    expect(dlg.parentElement!.style.display, '고르는 동안 숨김').toBe('none');
    expect(h.app.pendingInput?.kind).toBe('entity');
    await h.app.close(h.st, true);
    await settle();
    expect(h.app.active).toBe(st2);
    expect(dialogOf('필드'), '닫은 도면의 필드 상자').toBeNull();
    expect(h.app.busyCommand).toBeNull();
    expect(h.app.pendingInput).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 다) 블록 팔레트 끌어 놓은 자리 넣기
// ---------------------------------------------------------------------------

/** 블록 B(선 하나)가 든 새 도면 */
function addBlockB(doc: CadDocument): void {
  const line = { type: 'LINE', handle: 'B1', owner: 'B0', layer: '0', start: { x: 0, y: 0, z: 0 }, end: { x: 10, y: 0, z: 0 } } as unknown as Entity;
  doc.blocks.set('B', { name: 'B', handle: 'B2', recordHandle: 'B0', basePoint: { x: 0, y: 0, z: 0 }, flags: 0, layer: '0', entities: [line], endHandle: 'B3' } as never);
  doc.blockRecords.set('B', { name: 'B', handle: 'B0', flags: 0, insertUnits: 0, explodable: true, scalable: true } as never);
}

describe('다) 블록 팔레트에 끌어 놓은 자리 넣기 — 그 ADCADD가 끝나면 그만둔다', () => {
  let h: RealApp;
  let el: HTMLDivElement;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    // 미리보기(캔버스 그리기)는 셈 밖
    vi.stubGlobal('requestAnimationFrame', () => 0);
    h = makeApp(addBlockB);
    registerDesignCenterCommands(h.app);
    registerBlkPaletteCommands(h.app);
    // 끌어 놓기를 받는 진짜 그림 칸(FakeView: 화면 좌표 = 도면 좌표)
    el = document.createElement('div');
    (h.view as unknown as { el: HTMLElement }).el = el;
    await h.app.run('BLOCKSPALETTE');
  });
  afterEach(async () => {
    await h.app.run('BLOCKSPALETTECLOSE');
    vi.unstubAllGlobals();
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  /** 팔레트의 블록 B를 그림 칸 (12, 34)에 끌어 놓는다 */
  function dropB(): void {
    const item = document.querySelector<HTMLElement>('.bp-item')!;
    item.dispatchEvent(new Event('dragstart'));
    el.dispatchEvent(Object.assign(new Event('drop', { cancelable: true }), { clientX: 12, clientY: 34 }));
  }

  it('대조: 끝내지 않으면 첫 0ms에 그 ADCADD 삽입점 물음에 놓은 자리를 넣어 블록을 넣는다', async () => {
    const before = h.app.lastCreated;
    dropB();
    expect(h.app.busyCommand).toBe('ADCADD');
    expect(h.app.pendingInput?.kind).toBe('point');
    vi.advanceTimersByTime(0);
    await drain();
    expect(h.app.busyCommand).toBeNull();
    expect(h.app.lastCreated).not.toBe(before);
  });

  it('0ms 앞에 ADCADD가 끝나고(Esc) 다른 명령이 점을 물으면 1초가 지나도 놓은 자리를 그 물음에 넣지 않는다', async () => {
    dropB();
    expect(h.app.pendingInput?.kind).toBe('point');
    h.app.cancel();
    await drain();
    expect(h.app.busyCommand).toBeNull();
    let got: unknown = null;
    h.app.register({
      name: 'PT366',
      title: '점',
      async run(ctx) {
        got = await ctx.getPoint('점 지정:');
      },
    });
    const pt = h.app.run('PT366');
    expect(h.app.pendingInput?.kind).toBe('point');
    vi.advanceTimersByTime(1100);
    await drain();
    expect(got, '다른 명령 물음에 놓은 자리').toBeNull();
    expect(h.app.pendingInput?.kind).toBe('point');
    h.app.cancel();
    await pt;
  });
});

// ---------------------------------------------------------------------------
// 라) 고친 줄
// ---------------------------------------------------------------------------

describe('라) 고친 줄 — 빠지면 표(CHANGELOG 366차 절)를 다시 본다', () => {
  const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');

  it('취소 신호(App.run)·비교 두 곳·도면이 열려 있을 때만 다시 보이는 상자 둘·놓은 자리 넣기 멈춤', () => {
    expect(read('src/app/app.ts')).toContain('signal: ctrl.signal,');
    // 비교 두 곳(366차) + 파일에서 읽은 비교 도면(457차 sourceFromFile — tests/app/cancel457) + 스냅샷 받아들인 뒤(469차 — tests/app/cancel469)
    expect(read('src/app/compare.ts').split('if (ctx.signal?.aborted)')).toHaveLength(5);
    expect(read('src/app/laywalk.ts')).toContain("if (app.docs.includes(st)) dlg.back.style.display = '';");
    expect(read('src/app/fieldcmds.ts')).toContain("if (app.docs.includes(st)) back.style.display = '';");
    const pal = read('src/app/blkcmds-palette.ts');
    expect(pal).toContain('if (over) return;');
    expect(pal).toMatch(/await done;\n\s*over = true;/);
  });
});
