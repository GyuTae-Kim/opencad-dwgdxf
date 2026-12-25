/**
 * 365차: 끝난 뒤 늦게 도는 콜백 감사(364차 쌓이는 듣기의 짝 — 기능 쪽).
 * 기준: setTimeout·requestAnimationFrame·약속 뒤 코드처럼 나중에 도는 콜백이, 그것을 건 도면·명령·상자·메뉴가 끝난(닫힘·바뀜·취소) 뒤에 돌아
 * 옛 상태를 건드리면 안 된다(닫은 도면에 쓰기·지운 칸에 초점·끝난 명령의 결과를 지금 명령 위에). 통과 꼴: 끝날 때 거둠, 콜백 머리에서 살아 있는지 봄,
 * 건드려도 해가 없음(근거). 표는 docs/CHANGELOG.md 365차 절.
 * 가) 고친 것 — MSPACE 뷰포트 확대·이동은 뷰를 곧바로 바꾸고 0.5초 멈추면 ZOOM 한 번으로 확정한다(App.onViewportView → flushViewportView).
 *     미룸을 거두는 자리(다음 미룸·뷰포트 들고남·공간 바꿈 등)에 도면 닫기가 없어, 0.5초 안에 그 도면을 닫으면 닫은 도면(app.docs에 없음)의
 *     편집 세션에 확정했다. 이제 확정 앞에서 그 도면이 아직 열려 있는지 본다(탭만 바꾼 것은 살아 있는 원래 도면에 확정 — 그대로).
 * 나) 소스 셈 — setTimeout·requestAnimationFrame 자리(줄 글)가 표 밖으로 새로 생기면 실패, clearTimeout·cancelAnimationFrame 셈, 고친 줄.
 *     setTimeout 합 49는 timing355(파일마다 셈)와 같다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ViewportEntity } from '../../src/core/model';
import { MODEL_SPACE, PAPER_SPACE } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { DocState } from '../../src/app/docstate';
import { bindCommitHooks } from '../../src/app/hooks';
import { EditSession } from '../../src/edit/session';
import { newViewport } from '../../src/edit/filecmds/layoutgeom';
import { browserGlobals } from '../polish/fakes';
import { type RealApp, makeApp } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

beforeAll(() => {
  const g = browserGlobals();
  vi.stubGlobal('window', g.window);
  vi.stubGlobal('document', g.document);
});
afterAll(() => {
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------------------
// 가) 고친 것 — 뷰포트 뷰 미룸
// ---------------------------------------------------------------------------

type ViewPatch = Pick<ViewportEntity, 'viewHeight' | 'viewCenter'>;
interface Inner {
  onViewportView(vp: ViewportEntity, patch: ViewPatch): void;
  vpViewPending: unknown;
}

/** 새 도면의 배치(종이 공간)에 뷰포트 하나, 그 안 모형 공간(MSPACE)에 들어간 상태 */
function inViewport(): { h: RealApp; vp: ViewportEntity } {
  let vp!: ViewportEntity;
  const h = makeApp((doc) => {
    vp = newViewport([10, 10, 110, 80], { handle: 'V1', id: 2, scale: 0.1, bounds: { minX: 500, minY: 250, maxX: 500, maxY: 250 } });
    doc.blocks.get(PAPER_SPACE)!.entities.push(vp);
    doc.entityIndex.set('V1', vp);
  });
  h.st.msVp = { layout: PAPER_SPACE, handle: 'V1' };
  h.st.space = MODEL_SPACE;
  return { h, vp };
}

/** 휠·끌기처럼 CadView가 넘기는 뷰 바꿈(App.onViewportView — 뷰를 곧바로 바꾸고 0.5초 뒤 확정) */
function zoom(h: RealApp, vp: ViewportEntity): void {
  (h.app as unknown as Inner).onViewportView(vp, { viewHeight: vp.viewHeight / 2, viewCenter: { x: vp.viewCenter.x + 10, y: vp.viewCenter.y } });
}

describe('가) MSPACE 뷰포트 확대·이동의 0.5초 미룸(App.onViewportView → flushViewportView) — 그사이 닫은 도면에 확정하지 않는다', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('대조: 닫지 않으면 멈추고 0.5초 뒤 ZOOM 한 번으로 확정한다(셈이 눈멀지 않았다)', () => {
    const { h, vp } = inViewport();
    const before = vp.viewHeight;
    const commit = vi.spyOn(h.st.session, 'commit');
    zoom(h, vp);
    expect(vp.viewHeight, '뷰는 곧바로 바뀜').toBe(before / 2);
    vi.advanceTimersByTime(499);
    expect(commit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(commit).toHaveBeenCalledTimes(1);
    const tx = commit.mock.calls[0]![0];
    expect(tx.label).toBe('ZOOM');
    expect(tx.ops).toHaveLength(1);
    expect(tx.ops[0]).toMatchObject({ kind: 'modify', block: PAPER_SPACE, before: { handle: 'V1', viewHeight: before }, after: { handle: 'V1', viewHeight: before / 2 } });
  });

  it('0.5초 안에 그 도면을 닫으면 시계를 돌려도 닫은 도면의 편집 세션에 확정 0·잡히지 않은 예외 0·미룸은 비움', async () => {
    const { h, vp } = inViewport();
    const commit = vi.spyOn(h.st.session, 'commit');
    for (let n = 1; n <= 3; n++) zoom(h, vp);
    expect(await h.app.close(h.st, true)).toBe(true);
    expect(h.app.docs).not.toContain(h.st);
    expect(() => vi.advanceTimersByTime(1000)).not.toThrow();
    expect(commit, '닫은 도면에 쓰기').not.toHaveBeenCalled();
    expect((h.app as unknown as Inner).vpViewPending).toBeNull();
    // 뒤에 다른 길(뷰포트 들고남 등)이 flush를 불러도 그대로
    h.app.flushViewportView();
    expect(commit).not.toHaveBeenCalled();
  });

  it('0.5초 안에 다른 탭으로 바꾸면 살아 있는 원래 도면에 한 번 확정한다(지금 도면에는 0 — 그대로)', () => {
    const { h, vp } = inViewport();
    const doc2 = createNewDocument('metric');
    const st2 = new DocState(2, doc2, 'u.dwg', 0, 0);
    st2.session = new EditSession(doc2, () => {});
    bindCommitHooks(h.app, st2);
    h.app.docs.push(st2);
    const commit = vi.spyOn(h.st.session, 'commit');
    const commit2 = vi.spyOn(st2.session, 'commit');
    zoom(h, vp);
    h.app.activate(st2);
    expect(h.app.active).toBe(st2);
    vi.advanceTimersByTime(600);
    expect(commit).toHaveBeenCalledTimes(1);
    expect(commit2).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// 나) 소스 셈
// ---------------------------------------------------------------------------

const ROOT = process.cwd();
function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(join(ROOT, dir))) {
    const p = `${dir}/${n}`;
    if (statSync(join(ROOT, p)).isDirectory()) walk(p, out);
    else if (p.endsWith('.ts')) out.push(p);
  }
  return out;
}
const SRC = new Map(walk('src').map((f) => [f, readFileSync(join(ROOT, f), 'utf8')] as const));

/** 글 그대로 든 줄(앞뒤 빈칸 뺌) — 파일마다, 파일 차례 */
function lines(lit: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [f, t] of [...SRC].sort(([a], [b]) => a.localeCompare(b))) {
    const got = t.split('\n').filter((l) => l.includes(lit)).map((l) => l.trim());
    if (got.length) out[f] = got;
  }
  return out;
}
const count = (lit: string) => Object.fromEntries(Object.entries(lines(lit)).map(([f, l]) => [f, l.length]));

/**
 * 판정 갈래(표 — CHANGELOG 365차 절): 셈 밖 = 앱 한 번, 살아 있음 = 콜백 머리·고리에서 봄(closed·isConnected·seq·app.docs·app.active),
 * 거둠 = 끝나는 길에서 clearTimeout·cancelAnimationFrame, 해 없음 = 상자 칸 초점(0ms — 지운 칸 focus는 브라우저가 무시)·지금 상태로 맞춤·한 번 그리기,
 * 둠 = 돌 수 있으나 실제 길 없음(바쁨 막·0ms 안 사건 없음 — 보고), 고침 = 이 차수
 */
type Verdict = '셈 밖' | '살아 있음' | '거둠' | '해 없음' | '둠' | '고침';
const TIMEOUTS: Record<string, [string, Verdict][]> = {
  'src/app/aliasedit.ts': [['setTimeout(() => {', '셈 밖']],
  'src/app/app.ts': [
    // 뷰포트 뷰 미룸: 확정 앞에서 그 도면이 열려 있는지 본다(365차)
    ['p.timer = window.setTimeout(() => this.flushViewportView(), 500);', '고침'],
    ['this.detailTimer = window.setTimeout(() => this.updateDetail(), 250);', '해 없음'],
    ['this.acqCandidate = { p, timer: window.setTimeout(() => this.toggleAcquired(p, label), 450) };', '거둠'],
    ['timer: window.setTimeout(() => {', '거둠'],
    ['this.hoverTimer = window.setTimeout(() => this.updateHover(w), 40);', '해 없음'],
    ['this.hoverTimer = window.setTimeout(() => this.updateHover(w), 30);', '해 없음'],
    ['this.hoverGrip = g ? { point: g.point, shown: false, timer: menu ? window.setTimeout(() => this.showGripMenu(g.point, cx, cy), 500) : 0 } : null;', '해 없음'],
  ],
  'src/app/arctext.ts': [['setTimeout(() => {', '해 없음']],
  'src/app/blkcmds-palette.ts': [
    ['setTimeout(() => (this.drag = null), 0);', '해 없음'],
    // 놓은 자리 넣기: 그 ADCADD가 끝나면 feed 머리에서 그만둔다(366차 — 전에는 둠)
    ['else if (tries > 0) setTimeout(() => feed(tries - 1), 25);', '살아 있음'],
    ['setTimeout(() => feed(40), 0);', '살아 있음'],
  ],
  'src/app/blockinsert.ts': [['setTimeout(sync);', '해 없음']],
  'src/app/commands.ts': [
    ['setTimeout(() => {', '해 없음'],
    ['setTimeout(() => {', '해 없음'],
  ],
  'src/app/compare-session.ts': [['await new Promise((r) => setTimeout(r, 30));', '살아 있음']],
  // 비교 시작·스냅샷 30ms 틈: 틈 뒤에 명령의 취소 신호(ctx.signal)를 본다(366차 — 전에는 둠)
  'src/app/compare.ts': [['const nextFrame = () => new Promise<void>((r) => setTimeout(r, 30));', '살아 있음']],
  // 788차: 놓는 데 오래 걸리는 도면에서 움직임이 멈춘 뒤 번호를 다시 놓게 청함(판을 닫았으면 그릴 것이 없음)
  'src/app/comparenumbers.ts': [['window.setTimeout(() => view.requestOverlay(), SETTLE + 10);', '살아 있음']],
  'src/app/copytolayer.ts': [['setTimeout(() => {', '해 없음']],
  'src/app/designcenter.ts': [['if (pendingThumbs.length) this.thumbJob = window.setTimeout(step, 0);', '거둠']],
  'src/app/dimstyle.ts': [['setTimeout(redraw);', '해 없음']],
  'src/app/editcmds2-qp.ts': [['queueMicrotask(() => setTimeout(() => sync(app, true), 0));', '해 없음']],
  'src/app/edits.ts': [['window.setTimeout(() => {', '거둠']],
  'src/app/export.ts': [['setTimeout(() => {', '해 없음']],
  // 749차: 필드의 객체를 손가락으로 고른 뒤 따라오는 click을 기다리는 둘 — 이어지는 줄이 도면이 열려 있는지 본다(app.docs.includes), 마감 0.4초는 click이 오면 거둔다
  'src/app/fieldcmds.ts': [
    ['setTimeout(done, 0);', '살아 있음'],
    ['const late = setTimeout(end, 400);', '거둠'],
  ],
  'src/app/lisp-host.ts': [['const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));', '살아 있음']],
  'src/app/lisp.ts': [
    ['pause: () => new Promise((r) => setTimeout(r, 0)),', '해 없음'],
    ['setTimeout(() => {', '해 없음'],
  ],
  'src/app/mgr-ui.ts': [['setTimeout(() => {', '해 없음']],
  // PLOT 인쇄 60초 대체: 388차부터 인쇄 영역을 걷는 길(done — afterprint·다시 인쇄)이 이 시계를 지우고, print() 안에서 이미 걷혔으면 걸지 않는다(전에는 살아 있음 — 머리에서 isConnected)
  // 716차: 쪽을 만드는 걸음마다 화면이 그릴 틈(withPlotProgress) — 기다린 명령이 바로 이어 가고, 이은 뒤 멈춤 신호를 본다
  'src/app/plot.ts': [['await new Promise<void>((r) => setTimeout(r));', '해 없음'], ['if (box.isConnected) timer = window.setTimeout(done, 60_000);', '거둠']],
  'src/app/psltscale.ts': [['window.setTimeout(() => {', '살아 있음']],
  'src/app/pwa-app.ts': [['else setTimeout(fn, 1500);', '셈 밖']],
  // 777차: 방을 다시 재다가 화면을 그릴 틈(그사이 도면이 바뀌면 처음부터), 명령이 끝난 다음 판의 단추를 맞춤(닫은 도면이면 아무것도 하지 않음)
  // 779차: 그 틈을 앞 목록을 다시 재는 길도 함께 쓰려 roomkeep.ts로 옮김(그사이 모두 지웠거나 장면을 버렸으면 그만둠)
  'src/app/roomcmd.ts': [['setTimeout(() => rooms.ended(l));', '살아 있음']],
  'src/app/roomkeep.ts': [['await new Promise((ok) => setTimeout(ok));', '살아 있음']],
  'src/app/script.ts': [
    ['wait: (ms) => new Promise((r) => setTimeout(r, ms)),', '살아 있음'],
    ['while (performance.now() < end && app.busyCommand === me) await new Promise((r) => setTimeout(r, Math.min(50, end - performance.now())));', '살아 있음'],
  ],
  'src/app/tablecmds.ts': [['setTimeout(() => {', '해 없음']],
  'src/app/textedit/editor.ts': [
    ['setTimeout(() => {', '살아 있음'],
    ['setTimeout(() => this.syncTyping(), 0);', '살아 있음'],
  ],
  'src/app/ui/dom.ts': [
    // 394차: 탭이 숨은 동안도 멈춤(tabIsHidden — 보이면 setTabHidden이 다시 건다). 706차: 떼어 낸 알림에는 다시 걸지 않음(dropToast가 시계를 거둠)
    ['timer = over || inside || tabIsHidden() || !t.isConnected ? undefined : setTimeout(() => t.remove(), ms);', '해 없음'],
    // 398차: 뒤로 단추 감시자의 「지금 Esc」 표지 내리기(모듈 값 하나 — 칸·문서를 건드리지 않음)
    ['setTimeout(() => (escNow = false));', '해 없음'],
    ['setTimeout(() => {', '살아 있음'],
    ['setTimeout(() => {', '해 없음'],
  ],
  'src/app/ui/shell.ts': [
    ['rt = window.setTimeout(() => {', '셈 밖'],
    ['setTimeout(() => {', '살아 있음'],
    // 484차: 시작 화면 최근 문서 때 글을 다음 자정에 다시 쓰는 시계 — 머리에서 시작 화면이 숨었는지 본다(숨었으면 쓰지 않고 다시 걸지 않음), 목록을 새로 그리면 거두고 다시 건다
    ['this.recentDay = window.setTimeout(() => {', '살아 있음'],
  ],
  'src/app/util2-misc.ts': [['setTimeout(() => input.focus());', '해 없음']],
  'src/app/util2-ui.ts': [['setTimeout(() => {', '둠']],
  'src/app/view.ts': [
    // 692차: 문맥을 잃은 뒤 10초 안에 되찾지 못하면 할 일 안내로 바꾸는 시계(되찾으면 clearTimeout, 머리에서 잃음 알림이 남았는지 봄)
    ['this.stuck = setTimeout(() => {', '거둠'],
    // 그림 내보내기가 그래픽 문맥을 되찾을 때까지 기다리는 마감(whenRestored — 되찾으면 clearTimeout, 408차)
    ['const timer = setTimeout(() => {', '거둠'],
    ['timer: window.setTimeout(() => {', '해 없음'],
    ['this.aimTimer = window.setTimeout(() => {', '살아 있음'],
  ],
  'src/app/viewtools-vpmax.ts': [['setTimeout(() => syncMaximized(app));', '해 없음']],
  'src/app/viewtools.ts': [['setTimeout(() => chainOverlay(app), 0);', '셈 밖']],
  'src/app/xcompare.ts': [
    ['await new Promise((r) => setTimeout(r, 30));', '살아 있음'],
    // XCOMPARE 시작 30ms 틈: 틈 뒤에 ctx.signal을 본다(366차 — 전에는 둠)
    ['await new Promise((r) => setTimeout(r, 30));', '살아 있음'],
  ],
  // DWG 버전 변환 쪽 내려받기 주소 풀기(export.ts와 같은 1초 — 떼는 링크·주소뿐)
  // 도구 쪽 공통 몸(DWG 버전 변환·PDF 변환 — page.ts에서 옮김): 내려받기 주소 풀기·숨은 링크 떼기
  'src/convert/tool.ts': [['setTimeout(() => {', '해 없음']],
  'src/editor.ts': [['setTimeout(() => {', '셈 밖']],
  // 762차: 외부 참조를 이 도면의 LTSCALE로 다시 짓기 — 다시 이은 파일(gone)과 바뀐 장면은 올린 뒤 버린다
  'src/app/xreflt.ts': [['timer = window.setTimeout(() => {', '살아 있음']],
};
const FRAMES: Record<string, [string, Verdict][]> = {
  'src/app/blkcmds-palette.ts': [
    ['if (i < cells.length) requestAnimationFrame(step);', '살아 있음'],
    ['requestAnimationFrame(step);', '살아 있음'],
  ],
  'src/app/refedit-ui.ts': [['requestAnimationFrame(() => drawPreview(cv, l.problem ? null : l.preview()));', '해 없음']],
  // 422차: 열린 동안 틀마다 도는 고리(두 줄)를 보기 바뀜 뒤 한 틀(follow — 닫을 때 cancelAnimationFrame, 머리에서 closed도 봄)로
  'src/app/textedit/editor.ts': [['this.followRaf = requestAnimationFrame(() => {', '거둠']],
  'src/app/ui/layout.ts': [['if (!raf) raf = requestAnimationFrame(apply);', '셈 밖']],
  'src/app/ui/mobileview.ts': [['requestAnimationFrame(() => {', '해 없음']],
  'src/app/ui/shell.ts': [['if (!this.fitRaf) this.fitRaf = requestAnimationFrame(() => this.fitStatus());', '거둠']],
  'src/app/view.ts': [
    ['if (!this.raf) this.raf = requestAnimationFrame(() => this.frame());', '해 없음'],
    ['this.raf = requestAnimationFrame(() => {', '해 없음'],
  ],
  'src/app/viewlink-app.ts': [
    ['requestAnimationFrame(() =>', '살아 있음'],
    ['requestAnimationFrame(() => {', '살아 있음'],
  ],
};
const textOf = (t: Record<string, [string, Verdict][]>) => Object.fromEntries(Object.entries(t).map(([f, l]) => [f, l.map(([s]) => s)]));
const tally = (...ts: Record<string, [string, Verdict][]>[]) => {
  const out: Partial<Record<Verdict, number>> = {};
  for (const t of ts) for (const l of Object.values(t)) for (const [, v] of l) out[v] = (out[v] ?? 0) + 1;
  return out;
};

describe('나) 소스 셈 — 늦게 도는 콜백 자리가 표(docs/CHANGELOG.md 365차 절) 밖으로 새로 생기면 실패', () => {
  it('src .ts를 모두 읽는다(훑기가 비지 않게)', () => {
    expect(SRC.size).toBeGreaterThan(600);
    expect(SRC.has('src/app/app.ts') && SRC.has('src/editor.ts')).toBe(true);
  });

  it('setTimeout 61줄(788차 비교 화면의 번호 하나, 777차 방 면적표 둘, 762차 외부 참조의 선종류 축척 장면 하나 — timing355의 파일마다 셈과 같은 합 — 398차 뒤로 단추 Esc 표지 하나, 408차 문맥 되찾음 기다림 마감 하나, 484차 최근 문서 자정 시계 하나, DWG 버전 변환 쪽 내려받기 주소 풀기 하나, 692차 문맥 할 일 안내 시계 하나, 749차 필드 객체 고르기 뒤의 click 기다림 둘) — 자리마다 줄 글과 판정이 표와 같다', () => {
    expect(lines('setTimeout(')).toEqual(textOf(TIMEOUTS));
    expect(Object.values(TIMEOUTS).flat()).toHaveLength(61);
  });

  it('requestAnimationFrame 11줄(422차 글 편집기 둘 → 하나) — 자리마다 줄 글과 판정이 표와 같다', () => {
    expect(lines('requestAnimationFrame(')).toEqual(textOf(FRAMES));
    expect(Object.values(FRAMES).flat()).toHaveLength(11);
  });

  it('거두는 짝: clearTimeout 34(762차 xreflt.ts 둘 — 다시 청할 때와 바로 지을 때, 388차 plot.ts 하나 — PLOT 인쇄 영역을 걷을 때 60초 대체 시계, 408차 view.ts 하나 — 문맥을 되찾으면 기다림 마감, 484차 shell.ts 하나 — 최근 문서를 새로 그리면 자정 시계, 692차 view.ts 둘 — 잃을 때 새로 걸기 전·되찾을 때 할 일 안내 시계, 749차 fieldcmds.ts 하나 — click이 오면 마감)·cancelAnimationFrame 2 — 파일마다', () => {
    expect(count('clearTimeout(')).toEqual({
      'src/app/app.ts': 12,
      'src/app/designcenter.ts': 1,
      'src/app/edits.ts': 3,
      'src/app/fieldcmds.ts': 1,
      'src/app/plot.ts': 1,
      'src/app/psltscale.ts': 1,
      'src/app/ui/dom.ts': 1,
      'src/app/ui/shell.ts': 2,
      'src/app/view.ts': 10,
      'src/app/xreflt.ts': 2,
    });
    expect(count('cancelAnimationFrame(')).toEqual({ 'src/app/textedit/editor.ts': 1, 'src/app/ui/shell.ts': 1 });
  });

  it('판정 셈(표 1~3 — 72줄): 셈 밖 6·살아 있음 25·거둠 10·해 없음 29·둠 1·고침 1 — 건드리던 것은 고친 하나뿐', () => {
    // 366차: 둠 다섯 줄 가운데 넷(compare.ts nextFrame — 비교 시작·스냅샷, xcompare 시작, 놓은 자리 넣기 둘)을 살아 있음 보기로 고침(tests/ui/latecallbacks366.test.ts) — 남은 둠은 투명 CAL 답(util2-ui)
    // 388차: plot.ts PLOT 인쇄 60초 대체를 살아 있음 → 거둠(인쇄 영역을 걷는 길이 지운다)
    // 398차: 뒤로 단추 감시자의 Esc 표지 내리기 하나를 해 없음으로(ui/dom.ts)
    // 408차: 그림 내보내기의 문맥 되찾음 기다림 마감 하나를 거둠으로(view.ts whenRestored — 되찾으면 clearTimeout)
    // 422차: 글 편집기 틀 고리 두 줄(거둠)을 follow 한 줄(거둠)로 — 거둠 9 → 8
    // 484차: 시작 화면 최근 문서 자정 시계 하나(살아 있음 — 머리에서 시작 화면 숨김을 봄) — 살아 있음 19 → 20
    // 692차: 문맥 할 일 안내 시계 하나(거둠 — 되찾으면 clearTimeout) — 거둠 8 → 9
    // 716차: 플롯 진행의 그릴 틈 하나 — 해 없음 28 → 29
    // 749차: 필드 객체 고르기 뒤의 click 기다림 둘 — 살아 있음 20 → 21·거둠 9 → 10
    // 762차: 외부 참조의 배율마다 장면 짓기 하나 — 살아 있음 21 → 22
    expect(tally(TIMEOUTS, FRAMES)).toEqual({ '셈 밖': 6, '살아 있음': 25, 거둠: 10, '해 없음': 29, 둠: 1, 고침: 1 });
  });

  it('고친 자리와 지키는 줄 — 빠지면 표를 다시 본다', () => {
    const app = SRC.get('src/app/app.ts')!;
    const flush = app.slice(app.indexOf('  flushViewportView(): void {'));
    const body = flush.slice(0, flush.indexOf('\n  }\n'));
    // 확정 앞에서 그 도면이 아직 열려 있는지 본다(닫은 도면의 편집 세션에 쓰지 않는다)
    expect(body).toContain('if (!this.docs.includes(p.st)) return;');
    expect(body.indexOf('if (!this.docs.includes(p.st)) return;')).toBeLessThan(body.indexOf('p.st.session.commit('));
    // 살아 있음 보기 꼴(표의 근거 줄)
    expect(SRC.get('src/app/psltscale.ts')).toContain('if (!app.docs.includes(st)) return;');
    expect(SRC.get('src/app/edits.ts')).toContain('if (!app.docs.includes(st)) return;');
    expect(SRC.get('src/app/viewlink-app.ts')).toContain('if (app.active !== st) {');
    // 388차: PLOT 인쇄 영역을 걷는 done이 60초 대체 시계를 지우고(거둠), 이미 걷혔으면 걸지 않는다
    expect(SRC.get('src/app/plot.ts')).toContain('clearTimeout(timer);');
    expect(SRC.get('src/app/plot.ts')).toContain('if (box.isConnected) timer = window.setTimeout(done, 60_000);');
    expect(SRC.get('src/app/ui/dom.ts')).toContain('if (openMenu !== m) return;');
    expect(SRC.get('src/app/ui/shell.ts')).toContain('if (this.foldedPop?.pop === pop) this.closeFoldedPop(true);');
    expect(SRC.get('src/app/textedit/editor.ts')).toContain('if (!this.closed && (!a || a === document.body)) this.box.focus({ preventScroll: true });');
    // 거둠: 도면 닫기의 다시 그리기 시계(edits.detach)
    const edits = SRC.get('src/app/edits.ts')!;
    const detach = edits.slice(edits.indexOf('  detach(st: DocState): void {'));
    expect(detach.slice(0, detach.indexOf('\n  }\n'))).toContain('clearTimeout(this.timers.get(st));');
  });
});
