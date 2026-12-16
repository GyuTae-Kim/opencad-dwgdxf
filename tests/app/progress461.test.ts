// @vitest-environment jsdom
/**
 * 461차 (A) 진행 표시 정확성 감사(NC 339·STEP 350·SKP 353차와 같은 주제 — 공통 기준 topic-nc339). 표는 docs/CHANGELOG.md 461차 절.
 * DWG는 진행을 바쁨 덮개 하나(ui/shell.ts setBusy — 단계 글 + 막대 폭, aria 값 없음)로 보인다. 사용자를 기다리게 하는 일마다 덮개가
 *  ① 같은 일 안에서 뒤로 가지 않는다(단계가 바뀌거나 다음 파일로 넘어갈 때 0부터 다시 채우지 않음 — 덮개를 걷고 그림 틀 없이 곧 다시 띄워도 같은 일)
 *  ② 끝나면 거둔다(열기는 문서가 보이는 때 — 마지막 폭 90% 넘게)  ③ 길이를 모르면 지어낸 폭을 보이지 않는다(조각이 오가는 모름 꼴 — 714차, 전에는 최소 폭에 멈춤. aria 값 0)
 *  ④ 같은 값을 다시 쓰지 않는다(덮개 아래 바뀜 기록에서 앞 값과 같은 글·속성 쓰기 0)  ⑤ 단계 글이 지금 단계와 같다
 * 진짜 App(가짜 화면·명령행·글꼴)·진짜 EngineClient + 가짜 Worker(race449 꼴 — 진행·장면·문서 알림을 차례로 보냄)·진짜 덮개 마디(Shell.prototype.setBusy)로 본다.
 *  가) 도면 열기(읽기·글꼴·그리기·장면·문서 묶음 — 같은 알림 되풀이 포함)
 *  나) 주소로 열기 — 받는 크기 앎: 받기 → 여는 단계(461차 ① 고침 — 전에는 받기 100% 뒤 여는 단계가 3%부터 다시 채웠다)
 *  다) 주소로 열기 — 받는 크기 모름: 받는 동안 모름 꼴·aria 값 0
 *  라) 여러 파일 한 작업(pickAndReadDrawings — 셋): 461차 ① 고침(파일마다 0부터 다시 채워 앞 파일 95% 뒤 5%로)
 *  마) 도면 비교(파일에서): 읽기 → 덮개 걷고 곧 「도면 비교 중…」(461차 ① 고침 — 화면에는 90% 뒤 50%)
 *  바) 같은 일 다시 하기(같은 도면을 두 번 열기): 둘째 일도 최소 폭부터
 *  아) 714차 모름 꼴: 첫 도면의 워커 받기·글꼴 받기·몸이 Content-Length보다 큰 받기(gzip)·저장·비교·배치 그리기는 모름, 같은 일의 앞 폭은 그대로
 *  사) 정적 표: setBusy를 부르는 자리(파일마다 줄 수)와 src에 진행을 aria 값으로 내는 꼴 0 — 새 자리는 ①~⑤를 판정해 표에
 * 461차 고치기 전에는 가)~바) 모두 ④(알림마다 같은 단계 글·같은 숨김을 다시 씀), 나)·라)·마)가 ①로 실패했다. 어긴 것은 목록 전체를 메시지로 낸다.
 * 가짜(Worker·fetch 전역, 파일 고르기 click)와 붙인 마디는 시험마다 되돌린다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { closeCompare, registerCompareCommands } from '../../src/app/compare';
import { CompareSession } from '../../src/app/compare-session';
import { DocState } from '../../src/app/docstate';
import { pickAndReadDrawings } from '../../src/app/drawingfiles';
import { ft } from '../../src/app/filetext';
import { registerPlotCommands } from '../../src/app/plot';
import { Shell } from '../../src/app/ui/shell';
import { createNewDocument } from '../../src/core/newdoc';
import type { FromWorker, ToWorker } from '../../src/worker/protocol';
import { makeApp, type RealApp, settle } from '../polish/real-app';

/** 비교 명령이 고를 파일(파일 고르기 창 대신) */
const ctl = vi.hoisted(() => ({ file: null as File | null }));

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/loadpreview', () => ({ LoadPreview: class { empty = true; add() {} dispose() {} } }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
// 비교 도구 막대는 빈 칸(셸이 없는 시험 앱 — cancel457 꼴), 비교할 도면은 「찾아보기」로 고른 파일
vi.mock('../../src/app/compare-ui', async (orig) => ({
  ...(await orig<object>()),
  CompareToolbar: class {
    update(): void {}
    setVisible(): void {}
    dispose(): void {}
  },
  chooseDrawing: async () => 'browse',
  pickDrawingFile: async () => ctl.file,
}));

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const rel = (f: string): string => relative(ROOT, f).split('\\').join('/');

// ---------------------------------------------------------------------------
// 가짜 워커·덮개·기록
// ---------------------------------------------------------------------------

/** 엔진 워커 대신: 받은 것을 모으고, 워커가 보낸 것처럼 알린다(race449 꼴) */
class FakeWorker {
  static made: FakeWorker[] = [];
  onmessage: ((ev: MessageEvent) => void) | null = null;
  onerror: ((ev: Event) => void) | null = null;
  onmessageerror: ((ev: MessageEvent) => void) | null = null;
  posted: ToWorker[] = [];
  constructor() {
    FakeWorker.made.push(this);
  }
  postMessage(m: ToWorker): void {
    this.posted.push(m);
  }
  terminate(): void {}
  send(m: FromWorker): void {
    this.onmessage!({ data: m } as MessageEvent<FromWorker>);
  }
}

/** 셸 덮개와 같은 마디(ui/shell.ts 생성자 — .busy > .busy-box > 글·.bar > 막대·「취소」) */
type Box = { busy: HTMLDivElement; busyText: HTMLDivElement; busyBar: HTMLDivElement; busyStop: HTMLButtonElement; busyCancel: (() => void) | undefined };
function makeBox(): Box {
  const busyText = document.createElement('div');
  const busyBar = document.createElement('div');
  const busyStop = document.createElement('button');
  busyStop.hidden = true;
  const bar = document.createElement('div');
  bar.className = 'bar';
  bar.append(busyBar);
  const inner = document.createElement('div');
  inner.className = 'busy-box';
  inner.append(busyText, bar, busyStop);
  const busy = document.createElement('div');
  busy.className = 'busy';
  busy.hidden = true;
  busy.append(inner);
  document.body.append(busy);
  return { busy, busyText, busyBar, busyStop, busyCancel: undefined };
}

/** setBusy를 부른 뒤 덮개 모습(숨었으면 null) — 폭은 막대 style.width의 % 수, 모름 꼴이면 unknown */
type Shot = { text: string; pct: number; unknown: boolean } | null;
type Rec = { h: RealApp; box: Box; shots: Shot[]; recs: MutationRecord[]; stop: () => void };

/** 진짜 App + 진짜 EngineClient(가짜 Worker) — UI 고리 setBusy는 진짜 덮개 마디를 Shell.prototype.setBusy로 바꾸고 부를 때마다 모습을 남긴다 */
function realApp(): Rec {
  vi.stubGlobal('Worker', FakeWorker);
  const h = makeApp();
  const box = makeBox();
  const shots: Shot[] = [];
  const recs: MutationRecord[] = [];
  const mo = new MutationObserver((rs) => void recs.push(...rs));
  mo.observe(box.busy, { subtree: true, childList: true, attributes: true, attributeOldValue: true, characterData: true, characterDataOldValue: true });
  const setBusy = Shell.prototype.setBusy;
  h.app.ui.setBusy = (t: string | null, f?: number, c?: () => void): void => {
    setBusy.call(box as unknown as Shell, t, f, c);
    shots.push(box.busy.hidden ? null : { text: box.busyText.textContent ?? '', pct: Number.parseInt(box.busyBar.style.width, 10), unknown: box.busyBar.classList.contains('unknown') });
  };
  const stop = (): void => {
    recs.push(...mo.takeRecords());
    mo.disconnect();
  };
  return { h, box, shots, recs, stop };
}

/** 가짜 워커가 받은 n번째 열기(0부터) — 부르는 길이 파일 읽기·받기를 기다리므로 그 조건을 마감 안에서 기다린다 */
function nthOpen(n: number): Promise<{ w: FakeWorker; id: number }> {
  return vi.waitFor(
    () => {
      const all = FakeWorker.made.flatMap((w) => w.posted.flatMap((m) => (m.type === 'open' ? [{ w, id: m.id }] : [])));
      const got = all[n];
      if (!got) throw new Error(`가짜 워커가 받은 열기 ${all.length}개(바람 ${n + 1}번째)`);
      return got;
    },
    { timeout: 5000 },
  );
}

type Stage = 'read' | 'fonts' | 'build' | 'document';
type Step = readonly [Stage, number] | readonly ['scene'];
/** 장면 메시지의 표시 목록(비교 읽기가 경계를 읽는다) */
const LIST = { minX: 0, minY: 0, maxX: 10, maxY: 10, entities: [] };

/** 워커 알림을 차례로 보내고(장면은 EngineClient가 「scene」 진행으로 알린다), 알림마다 단계 글을 본다(⑤). 끝에 문서 */
function play(r: Rec, o: { w: FakeWorker; id: number }, docId: number, steps: readonly Step[], label: (stage: string) => string, fails: string[]): void {
  for (const s of steps) {
    if (s[0] === 'scene') o.w.send({ type: 'scene', id: o.id, docId, space: '*Model_Space', scene: { ms: 0, list: LIST } as never });
    else o.w.send({ type: 'progress', id: o.id, stage: s[0], fraction: s[1] });
    const got = r.shots.at(-1);
    const want = label(s[0]);
    if (!got || got.text !== want) fails.push(`⑤ 「${s.join(' ')}」 알림 뒤 글 「${got?.text ?? '덮개 없음'}」(바람 「${want}」)`);
  }
  o.w.send({ type: 'document', id: o.id, docId, doc: createNewDocument('metric'), readMs: 0, streamed: [] });
}

/** 도면 열기 단계 글(app.ts openFile) */
const OPEN_LABEL: Readonly<Record<string, string>> = { read: '도면 읽는 중…', fonts: '글꼴 받는 중…', build: '화면 그리는 중…', scene: '도면 정보 받는 중…', document: '도면 정보 받는 중…' };
const openLabel = (s: string): string => OPEN_LABEL[s] ?? '?';
/** 도면 열기 알림 차례(engine.worker.ts): 읽기(같은 값 되풀이 포함) → 글꼴 → 그리기(같은 폭 되풀이 포함) → 장면 → 문서 묶음 */
const OPEN_STEPS: readonly Step[] = [['read', 0.05], ['read', 0.05], ['read', 0.3], ['read', 0.6], ['read', 0.95], ['read', 1], ['fonts', 0], ['build', 0], ['build', 0.5], ['build', 0.51], ['build', 0.98], ['scene'], ['document', 0.5]];
/** 다른 도면 읽기(여러 파일 — 파일마다) */
const FILE_STEPS: readonly Step[] = [['read', 0.5], ['read', 0.5], ['read', 1], ['build', 0.5], ['scene']];
/** 비교할 도면 읽기 */
const CMP_STEPS: readonly Step[] = [['read', 0.5], ['read', 1], ['fonts', 0], ['build', 0.5], ['scene']];

/** ①: 같은 일 안에서 보인 폭이 앞보다 작아진 곳(split이면 덮개를 걷을 때마다 새 일) */
function backwards(shots: readonly Shot[], split: boolean): string[] {
  const out: string[] = [];
  let prev: Shot = null;
  for (const s of shots) {
    if (!s) {
      if (split) prev = null;
      continue;
    }
    // 모름 꼴은 폭이 뜻이 없다(앞 폭 그대로 — 비교처럼 덮개를 걷고 곧 뜬 모름 꼴은 최소 폭)
    if (s.unknown) continue;
    if (prev && s.pct < prev.pct) out.push(`① 뒤로 감 ${prev.pct}% 「${prev.text}」 → ${s.pct}% 「${s.text}」`);
    prev = s;
  }
  return out;
}

/** ④: 덮개 아래 바뀜 기록에서 앞 값과 같은 쓰기(글 마디를 같은 글로 바꿈·속성을 같은 값으로 씀) */
function sameWrites(recs: readonly MutationRecord[], b: Box): string[] {
  const out: string[] = [];
  const text = (ns: NodeList): string => Array.from(ns, (n) => n.textContent ?? '').join('');
  for (const r of recs) if (r.type === 'childList' && r.target === b.busyText && text(r.removedNodes) === text(r.addedNodes)) out.push(`글 「${text(r.addedNodes)}」`);
  const attrs = recs.filter((r) => r.type === 'attributes');
  attrs.forEach((r, i) => {
    const el = r.target as Element;
    const name = r.attributeName ?? '';
    const next = attrs.slice(i + 1).find((x) => x.target === el && x.attributeName === name);
    const now = next ? next.oldValue : el.getAttribute(name);
    const who = el === b.busyBar ? '막대' : el === b.busyStop ? '취소 단추' : el === b.busy ? '덮개' : el.tagName;
    if (now === r.oldValue) out.push(`${who} ${name}="${now ?? ''}"`);
  });
  return out;
}

const tally = (list: readonly string[]): string => {
  const m = new Map<string, number>();
  for (const s of list) m.set(s, (m.get(s) ?? 0) + 1);
  return [...m].map(([k, n]) => `${k} ×${n}`).join(' / ');
};

/** ③: 덮개의 aria 값·진행 역할(DWG는 단계 글로만 — 넣으면 길이 모름은 값 없는 꼴이어야) */
const ariaValues = (b: Box): number => b.busy.querySelectorAll('[aria-valuenow], [aria-valuetext], [role="progressbar"], progress').length + (b.busy.hasAttribute('aria-valuenow') ? 1 : 0);

/** 일이 끝난 뒤 공통 판정 ①②③④. end: 거두기 앞 마지막 폭의 아래 한도(열기 — 문서가 보이는 때) */
function verdict(r: Rec, opt: { split?: boolean; end?: number } = {}): string[] {
  r.stop();
  const fails = backwards(r.shots, opt.split ?? false);
  if (r.shots.at(-1) !== null) fails.push(`② 끝에 덮개가 남음(${JSON.stringify(r.shots.at(-1))})`);
  const shown = r.shots.filter((s): s is NonNullable<Shot> => s !== null);
  const last = shown.at(-1);
  if (opt.end !== undefined && (last?.pct ?? 0) < opt.end) fails.push(`② 거두기 앞 마지막 폭 ${last?.pct ?? '없음'}%(${opt.end}% 넘게 — 문서가 보이는 때 거둠)`);
  const aria = ariaValues(r.box);
  if (aria) fails.push(`③ 덮개에 aria 값·진행 역할 ${aria}`);
  const same = sameWrites(r.recs, r.box);
  if (same.length) fails.push(`④ 같은 값 다시 쓰기 ${same.length}: ${tally(same)}`);
  return fails;
}

/** App.openFile을 부른 때의 기록 자리(주소로 열기의 받기 단계와 여는 단계를 가른다) */
function openAt(r: Rec): { n: number } {
  const at = { n: -1 };
  const real = r.h.app.openFile.bind(r.h.app);
  r.h.app.openFile = ((...a: Parameters<App['openFile']>) => {
    at.n = r.shots.length;
    return real(...a);
  }) as App['openFile'];
  return at;
}

/** 조각 n개로 나눠 오는 몸 */
function chunks(bytes: Uint8Array, n: number): ReadableStream<Uint8Array> {
  const step = Math.ceil(bytes.byteLength / n);
  return new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < bytes.byteLength; i += step) c.enqueue(bytes.slice(i, i + step));
      c.close();
    },
  });
}

/** 고를 도면 파일(jsdom File에 arrayBuffer — cancel457 꼴) */
function drawingFile(name: string): File {
  const f = new File(['0'], name);
  Object.defineProperty(f, 'arrayBuffer', { configurable: true, value: async () => new ArrayBuffer(4) });
  return f;
}

/** 파일 고르기 창 대신: 파일 입력 칸의 click이 고른 파일과 change를 낸다(drawingfiles.ts pickFiles). 되돌리는 함수를 돌려준다 */
function pickWith(files: File[]): () => void {
  const had = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'click');
  Object.defineProperty(HTMLInputElement.prototype, 'click', {
    configurable: true,
    writable: true,
    value(this: HTMLInputElement) {
      if (this.type !== 'file') return;
      Object.defineProperty(this, 'files', { configurable: true, value: files });
      this.dispatchEvent(new Event('change'));
    },
  });
  return () => void (had ? Object.defineProperty(HTMLInputElement.prototype, 'click', had) : Reflect.deleteProperty(HTMLInputElement.prototype, 'click'));
}

const RESULT = { onlyCurrent: [], onlyCompare: [], common: 0, filtered: { current: 0, compare: 0 }, sameLineage: false };
const unhandled: unknown[] = [];
const onRejection = (e: unknown): void => void unhandled.push(e);

beforeAll(async () => {
  // 명령이 기다리는 모듈을 미리 받아 둔다(공용 규칙 5번)
  await Promise.all([import('../../src/app/compare-session'), import('../../src/app/drawingfiles')]);
  process.on('unhandledRejection', onRejection);
  // 가짜 화면에는 GL이 없다 — 장면은 짓지 않는다(race449 꼴)
  vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
});

afterEach(() => {
  ctl.file = null;
  closeCompare();
  vi.unstubAllGlobals();
  FakeWorker.made = [];
  document.body.replaceChildren();
});

afterAll(() => {
  vi.restoreAllMocks();
  process.off('unhandledRejection', onRejection);
});

const report = (fails: readonly string[]): string => `어긴 것 ${fails.length}:\n${fails.join('\n')}`;

// ---------------------------------------------------------------------------
// 가)~바) 일마다
// ---------------------------------------------------------------------------

describe('461차 (A) 진행 표시 — 일마다 ①~⑤', () => {
  it('가) 도면 열기: 읽기 → 글꼴 → 그리기 → 장면 → 문서 묶음 — 뒤로 0·끝에 거둠(90% 넘게)·aria 값 0·같은 값 다시 쓰기 0·단계 글', async () => {
    const r = realApp();
    const fails: string[] = [];
    const before = unhandled.length;
    const name = 'a461.dwg';
    const job = r.h.app.openFile(name, new ArrayBuffer(8));
    play(r, await nthOpen(0), 1, OPEN_STEPS, openLabel, fails);
    if (!(await job)) fails.push('전제: 열기가 문서로 끝나지 않음');
    if (r.shots[0]?.text !== `${ft(name)} 여는 중…`) fails.push(`⑤ 첫 글 「${r.shots[0]?.text ?? '없음'}」`);
    fails.push(...verdict(r, { end: 90 }));
    if (unhandled.length > before) fails.push(`잡히지 않은 거부 ${unhandled.length - before}`);
    expect(fails, report(fails)).toEqual([]);
  });

  it('나) 주소로 열기(받는 크기 앎 — Content-Length): 받기는 받은 몫을 따라 늘고, 다 받은 뒤 여는 단계가 그 뒤를 잇는다(뒤로 0)', async () => {
    const r = realApp();
    const fails: string[] = [];
    const before = unhandled.length;
    const name = 'b461.dxf';
    vi.stubGlobal('fetch', async () => new Response(chunks(new Uint8Array(100), 4), { status: 200, headers: { 'content-length': '100' } }));
    const at = openAt(r);
    const job = Shell.prototype.openUrl.call({ app: r.h.app } as unknown as Shell, `https://files.example/${name}`);
    play(r, await nthOpen(0), 2, OPEN_STEPS, openLabel, fails);
    await job;
    const down = r.shots.slice(0, at.n);
    const odd = down.filter((s) => s?.text !== `${ft(name)} 여는 중…`);
    if (odd.length) fails.push(`⑤ 받는 동안 글 ${odd.map((s) => `「${s?.text ?? '덮개 없음'}」`).join(' ')}`);
    const widths = [...new Set(down.map((s) => s?.pct))];
    if (widths.length < 3) fails.push(`받는 동안 막대가 받은 몫을 따라가지 않음(폭 ${widths.join('·')}%)`);
    fails.push(...verdict(r, { end: 90 }));
    if (unhandled.length > before) fails.push(`잡히지 않은 거부 ${unhandled.length - before}`);
    expect(fails, report(fails)).toEqual([]);
  });

  it('다) 주소로 열기(받는 크기 모름): 받는 동안 모름 꼴(714차 — 전에는 3%에 멈춤) — 지어낸 % 0·aria 값 0, 뒤로 0', async () => {
    const r = realApp();
    const fails: string[] = [];
    const before = unhandled.length;
    const name = 'c461.dxf';
    vi.stubGlobal('fetch', async () => new Response(chunks(new Uint8Array(100), 4), { status: 200 }));
    const at = openAt(r);
    const job = Shell.prototype.openUrl.call({ app: r.h.app } as unknown as Shell, `https://files.example/${name}`);
    play(r, await nthOpen(0), 3, OPEN_STEPS, openLabel, fails);
    await job;
    const down = r.shots.slice(0, at.n);
    if (down.length < 5) fails.push(`전제: 받는 동안 기록 ${down.length}(처음 + 조각 넷)`);
    const made = down.filter((s) => !s?.unknown || s.pct !== 3);
    if (made.length) fails.push(`③ 받는 크기를 모르는데 모름 꼴이 아님 ${made.map((s) => (s ? `${s.pct}%` : '덮개 없음')).join('·')}`);
    fails.push(...verdict(r, { end: 90 }));
    if (unhandled.length > before) fails.push(`잡히지 않은 거부 ${unhandled.length - before}`);
    expect(fails, report(fails)).toEqual([]);
  });

  it('라) 여러 파일 한 작업(pickAndReadDrawings — 셋): 덮개를 걷지 않는 한 일 — 다음 파일이 0부터 다시 채우지 않는다, 글은 그 파일 이름', async () => {
    const r = realApp();
    const fails: string[] = [];
    const before = unhandled.length;
    const names = ['d461-1.dwg', 'd461-2.dxf', 'd461-3.dwg'];
    const restore = pickWith(names.map(drawingFile));
    try {
      const job = pickAndReadDrawings(r.h.app, () => {});
      for (const [i, n] of names.entries()) play(r, await nthOpen(i), 10 + i, FILE_STEPS, (s) => (s === 'read' ? `${ft(n)} 읽는 중…` : `${ft(n)} 준비 중…`), fails);
      const got = await job;
      if (got.length !== names.length) fails.push(`전제: 읽은 도면 ${got.length}(바람 ${names.length})`);
    } finally {
      restore();
    }
    if (r.shots.slice(0, -1).some((s) => s === null)) fails.push('전제: 파일 사이에 덮개를 걷음(한 일이 아님)');
    fails.push(...verdict(r, { end: 90 }));
    if (unhandled.length > before) fails.push(`잡히지 않은 거부 ${unhandled.length - before}`);
    expect(fails, report(fails)).toEqual([]);
  });

  it('마) 도면 비교(파일에서): 읽기 → 덮개 걷고 그림 틀 없이 「도면 비교 중…」 — 한 명령 안 뒤로 0, 끝에 거둠', async () => {
    const r = realApp();
    const fails: string[] = [];
    const before = unhandled.length;
    // 비교 계산·그리기는 셈 밖(가짜 화면) — 설치만(cancel457 꼴)
    vi.spyOn(CompareSession.prototype, 'compare').mockImplementation(function (this: CompareSession) {
      this.result = RESULT as never;
      return RESULT as never;
    });
    vi.spyOn(CompareSession.prototype, 'install').mockImplementation(() => {});
    registerCompareCommands(r.h.app);
    const name = 'e461.dwg';
    ctl.file = drawingFile(name);
    const run = r.h.app.run('COMPARE');
    play(r, await nthOpen(0), 20, CMP_STEPS, (s) => (s === 'read' ? '비교할 도면 읽는 중…' : '비교할 도면 준비 중…'), fails);
    await run;
    const texts = r.shots.map((s) => s?.text ?? null);
    if (texts[0] !== `${ft(name)} 읽는 중…`) fails.push(`⑤ 첫 글 「${texts[0] ?? '덮개 없음'}」`);
    if (!texts.includes('도면 비교 중…')) fails.push(`전제: 「도면 비교 중…」이 보이지 않음(${texts.join(' / ')})`);
    fails.push(...verdict(r));
    if (unhandled.length > before) fails.push(`잡히지 않은 거부 ${unhandled.length - before}`);
    expect(fails, report(fails)).toEqual([]);
  });

  it('바) 같은 일 다시 하기(같은 도면을 두 번 열기): 둘째 일도 최소 폭(3%)부터 — 앞 일의 큰 값에서 시작해 내려가지 않는다. 첫 도면만 모름 꼴로 시작(엔진 워커를 받는 동안)', async () => {
    const r = realApp();
    const fails: string[] = [];
    const before = unhandled.length;
    for (const n of [0, 1]) {
      const job = r.h.app.openFile('f461.dxf', new ArrayBuffer(8));
      play(r, await nthOpen(n), 30 + n, OPEN_STEPS, openLabel, fails);
      if (!(await job)) fails.push(`전제: ${n + 1}번째 열기가 문서로 끝나지 않음`);
    }
    const starts = r.shots.flatMap((s, i) => (s && (i === 0 || r.shots[i - 1] === null) ? [`${s.pct}${s.unknown ? ' 모름' : ''}`] : []));
    if (starts.join() !== '3 모름,3') fails.push(`① 일마다 첫 폭 ${starts.join('·')}(바람 3 모름·3)`);
    fails.push(...verdict(r, { split: true, end: 90 }));
    if (unhandled.length > before) fails.push(`잡히지 않은 거부 ${unhandled.length - before}`);
    expect(fails, report(fails)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 아) 714차 — 얼마나 걸릴지 모르는 동안
// ---------------------------------------------------------------------------

describe('714차 아) 얼마나 걸릴지 모르는 동안은 모름 꼴 — 전에는 지어낸 폭(3·30·50·62·100%)에 멈춰 있었다', () => {
  /** 단계 글마다 모름 꼴이었는지(같은 글이 두 꼴이면 둘 다) */
  const byText = (r: Rec): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const s of r.shots) if (s) out[s.text] = [...new Set([...(out[s.text]?.split('·') ?? []), s.unknown ? '모름' : '앎'])].join('·');
    return out;
  };

  it('도면 열기: 첫 알림 전(워커 받기)과 글꼴 받기만 모름, 읽기·그리기·문서 묶음은 폭 — 글꼴 동안 앞 폭을 그대로 둔다', async () => {
    const r = realApp();
    const name = 'g714.dwg';
    const job = r.h.app.openFile(name, new ArrayBuffer(8));
    play(r, await nthOpen(0), 1, OPEN_STEPS, openLabel, []);
    await job;
    r.stop();
    expect(byText(r)).toEqual({ [`${ft(name)} 여는 중…`]: '모름', '도면 읽는 중…': '앎', '글꼴 받는 중…': '모름', '화면 그리는 중…': '앎', '도면 정보 받는 중…': '앎' });
    const at = r.shots.findIndex((s) => s?.text === '글꼴 받는 중…');
    expect([r.shots[at - 1]?.pct, r.shots[at]?.pct]).toEqual([60, 60]);
    // 다음 일을 아는 폭으로 시작하면 모름 꼴이 남지 않는다
    r.h.app.ui.setBusy('다음 일', 0.5);
    expect(r.shots.at(-1)).toEqual({ text: '다음 일', pct: 50, unknown: false });
  });

  it('주소로 열기: 받은 몸이 Content-Length보다 크면(gzip으로 온 글 파일 — 압축 크기) 그때부터 모름 꼴', async () => {
    const r = realApp();
    vi.stubGlobal('fetch', async () => new Response(chunks(new Uint8Array(100), 4), { status: 200, headers: { 'content-length': '50' } }));
    const at = openAt(r);
    const job = Shell.prototype.openUrl.call({ app: r.h.app } as unknown as Shell, 'https://files.example/h714.dxf');
    play(r, await nthOpen(0), 2, OPEN_STEPS, openLabel, []);
    await job;
    r.stop();
    expect(r.shots.slice(0, at.n).map((s) => (s!.unknown ? '모름' : s!.pct))).toEqual(['모름', 15, 30, '모름', '모름']);
  });

  it('도면 비교: 「도면 비교 중…」은 모름 꼴, 읽기는 폭', async () => {
    const r = realApp();
    vi.spyOn(CompareSession.prototype, 'compare').mockImplementation(function (this: CompareSession) {
      this.result = RESULT as never;
      return RESULT as never;
    });
    vi.spyOn(CompareSession.prototype, 'install').mockImplementation(() => {});
    registerCompareCommands(r.h.app);
    ctl.file = drawingFile('i714.dwg');
    const run = r.h.app.run('COMPARE');
    play(r, await nthOpen(0), 20, CMP_STEPS, () => '', []);
    await run;
    r.stop();
    const seen = byText(r);
    expect([seen['비교할 도면 읽는 중…'], seen['도면 비교 중…']]).toEqual(['앎', '모름']);
  });

  it('진행을 알리지 않는 일(저장·공유용 HTML·블록 쓰기·전송·비교·PDF 읽기·배치 그리기)에 지어낸 몫이 없다 — setBusy의 몫은 0·−1·셈한 값뿐', () => {
    const walk = (d: string): string[] => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : /\.ts$/.test(n) ? [join(d, n)] : []));
    const made = walk(join(ROOT, 'src')).flatMap((f) =>
      readFileSync(f, 'utf8')
        .split('\n')
        .filter((l) => /setBusy\??\.?\(.*[,:] (?:0\.\d+|1)\)/.test(l))
        .map((l) => `${rel(f)}: ${l.trim()}`),
    );
    expect(made).toEqual([]);
  });

  it('모름 꼴 막대는 조각이 오가고(transform만 — 비교처럼 화면 스레드가 바빠도 움직임), 「동작 줄이기」에서는 멈춘 막대', () => {
    const css = readFileSync(join(ROOT, 'src/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ');
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{ \.bar > \.unknown \{[^}]*animation: busy-slide [^}]*infinite alternate;/);
    expect(css).toMatch(/@keyframes busy-slide \{ to \{ transform: translateX\(150%\); \} \}/);
    expect(css.match(/\.unknown/g)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// 자) 플롯·게시·미리보기(716차)
// ---------------------------------------------------------------------------

describe('716차 자) 출력 파일을 만드는 동안의 덮개 — 쪽을 세어 채우고 끝나면 거둠', () => {
  const PLOTTING = '출력 파일을 만드는 중…';
  /** 배치 셋인 도면. 배치 장면은 엔진이 그린 것처럼(gate가 있으면 그것을 기다림) */
  function plotApp(gate?: Promise<void>): Rec {
    const r = realApp();
    const doc = r.h.doc;
    const base = doc.layouts[1]!;
    for (const n of [0, 1]) {
      const name = `*Paper_Space${n}`;
      const rec = `F${n}0`;
      doc.blocks.set(name.toUpperCase(), { ...doc.blocks.get('*PAPER_SPACE')!, name, handle: `F${n}1`, recordHandle: rec, endHandle: `F${n}2`, entities: [] });
      doc.layouts.push({ ...base, name: `배치${n + 2}`, handle: `F${n}3`, blockName: name, blockRecord: rec, tabOrder: n + 2 });
    }
    r.h.app.engine.build = (async () => {
      await gate;
      return {};
    }) as never;
    // 장면 장치(GPU)는 없다 — 장면 없이도 쪽은 용지대로 나온다
    r.h.st.addScene = (() => undefined) as never;
    registerPlotCommands(r.h.app);
    // jsdom Blob에는 stream이 없다 — 압축 없이 적는다
    vi.stubGlobal('CompressionStream', undefined);
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:p716', revokeObjectURL: () => undefined }));
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    return r;
  }
  const button = (label: string) => [...document.querySelectorAll<HTMLButtonElement>('.dialog button')].find((b) => (b.textContent ?? '').trim() === label);
  async function publish(r: Rec): Promise<{ run: Promise<void> }> {
    const run = r.h.app.run('PUBLISH');
    await vi.waitFor(() => expect(button('게시(P)'), '게시 상자').toBeTruthy());
    button('게시(P)')!.click();
    return { run };
  }

  it('PUBLISH(배치 셋): 그린 쪽·적은 쪽마다 앞으로 차고(모름 꼴·다른 글 없음) 끝나면 걷힌다', async () => {
    const r = plotApp();
    await (await publish(r)).run;
    r.stop();
    expect(r.h.out().join(' / ')).toContain('배치 3쪽을 PDF 하나로 저장했습니다.');
    const shown = r.shots.filter((x) => x !== null);
    expect([...new Set(shown.map((x) => x.text))]).toEqual([PLOTTING]);
    expect(shown.some((x) => x.unknown)).toBe(false);
    expect(shown.map((x) => x.pct)).toEqual([3, 17, 33, 50, 67, 83, 100]);
    expect(r.shots.at(-1)).toBeNull();
    expect(sameWrites(r.recs, r.box)).toEqual([]);
  });

  it('걸음마다 화면이 그릴 틈을 준다(메인에서 쉬지 않고 만들지 않음) — 덮개가 선 채 타이머가 돈다', async () => {
    const r = plotApp();
    const { run } = await publish(r);
    const seen = new Set<number>();
    const timer = setInterval(() => {
      const x = r.shots.at(-1);
      if (x) seen.add(x.pct);
    });
    await run;
    clearInterval(timer);
    r.stop();
    expect(seen.size).toBeGreaterThanOrEqual(2);
  });

  it('만드는 사이 Esc로 그만두면 곧 걷고 다시 띄우지 않는다, 그 뒤 배치 그리기는 제 덮개를 쓴다', async () => {
    let open!: () => void;
    const r = plotApp(new Promise<void>((done) => (open = done)));
    const { run } = await publish(r);
    await vi.waitFor(() => expect(r.shots.at(-1)?.text).toBe(PLOTTING));
    void r.h.app.cancel();
    await vi.waitFor(() => expect(r.shots.at(-1)).toBeNull());
    const at = r.shots.length;
    open();
    await run;
    await settle();
    expect(r.shots.slice(at).filter((x) => x !== null)).toEqual([]);
    await r.h.app.ensureScene(r.h.st, '*PAPER_SPACE1');
    r.stop();
    expect(r.shots.slice(at).map((x) => x?.text ?? null).filter((x, i, a) => x !== a[i - 1])).toEqual([...(r.shots[at] === null ? [null] : []), '배치 그리는 중…', null]);
  });
});

// ---------------------------------------------------------------------------
// 사) 정적 표
// ---------------------------------------------------------------------------

/** setBusy를 부르는 줄(주석 밖) — 461차 표(18파일 48줄: 정의 둘(app.ts UiHooks·ui/shell.ts) + 부르는 46) + 공유용 HTML 둘. 진행 표는 CHANGELOG 461차 절 */
const SITES: Readonly<Record<string, number>> = {
  'src/app/app.ts': 6,
  'src/app/blkcmds-xref.ts': 4,
  'src/app/compare.ts': 8,
  'src/app/dashcmds-plot.ts': 1,
  'src/app/drawingfiles.ts': 2,
  // editcmds2-image.ts(PDFLAYERS) 둘은 702차에 빠짐 — 참조마다 그림을 refs.ts `renderPdfPages`(같은 글 「PDF 페이지 그리는 중…」 0.5) 한 길로
  'src/app/filecmds-export.ts': 1,
  'src/app/layerstate-core.ts': 1,
  'src/app/layoutcmds-file.ts': 2,
  // 플롯·게시·미리보기(716차): 쪽 수를 아는 일이라 그린 쪽·적은 쪽을 세어 채운다(앞으로만), 그만두거나 끝나면 거둠(withPlotProgress 한 곳)
  'src/app/plot.ts': 2,
  'src/app/refedit.ts': 2,
  'src/app/refs.ts': 2,
  'src/app/save.ts': 3,
  // 공유용 HTML로 저장: 「저장」과 같은 단계 글·폭(저장하는 중… 0.5 — 엔진 쓰기·HTML 만들기 한 단계, 뒤로 가지 않음·같은 값 한 번), 끝나면 거둠(finally)
  'src/app/sharehtml.ts': 2,
  'src/app/transmit.ts': 2,
  'src/app/ui/shell.ts': 4,
  'src/app/util2-blocks.ts': 2,
  'src/app/wblockcmd.ts': 2,
  'src/app/xcompare.ts': 2,
};

describe('461차 (A) 사) 진행 자리 정적 표', () => {
  it('setBusy를 부르는 자리(18파일 48줄)가 표와 같고, src에 진행을 aria 값(aria-valuenow·progressbar)으로 내는 꼴이 없다 — 새 자리는 ①~⑤를 판정해 표에', () => {
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) => {
        const p = join(d, n);
        return statSync(p).isDirectory() ? walk(p) : /\.ts$/.test(n) ? [p] : [];
      });
    const seen: Record<string, number> = {};
    let aria = 0;
    for (const f of walk(join(ROOT, 'src'))) {
      const lines = readFileSync(f, 'utf8')
        .split('\n')
        .filter((l) => !/^\s*(\*|\/\/)/.test(l));
      const n = lines.filter((l) => l.includes('setBusy(')).length;
      if (n) seen[rel(f)] = n;
      aria += lines.filter((l) => /aria-valuenow|role: 'progressbar'/.test(l)).length;
    }
    const fails: string[] = [];
    for (const [f, n] of Object.entries(seen)) if (SITES[f] !== n) fails.push(`${f}: setBusy 줄 ${n}(표 ${SITES[f] ?? '없음'}) — 새 진행 자리면 ①~⑤(뒤로·끝·모름·같은 값·단계 글)를 판정해 표에`);
    for (const f of Object.keys(SITES)) if (!(f in seen)) fails.push(`표의 ${f}에 setBusy 줄이 없음 — 표에서 뺀다`);
    const total = Object.values(seen).reduce((a, b) => a + b, 0);
    if (total !== 48 || Object.keys(seen).length !== 18) fails.push(`합 ${total}줄·${Object.keys(seen).length}파일(표 48·18)`);
    if (aria) fails.push(`src에 aria-valuenow·progressbar ${aria}줄 — 진행을 값으로 알리면 길이 모름은 값 없는 꼴(③)·같은 값 다시 쓰기 0(④)을 함께 판정`);
    expect(fails, report(fails)).toEqual([]);
  });
});
