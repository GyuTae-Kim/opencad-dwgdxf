/**
 * 파일 끝 시계 정리(391차 — 공용 규칙 19번. NC 266차 tests/file-end-timers.ts의 꼴을 이 앱에 맞춰 새로 씀). tests/setup.ts가 jsdom 시험 파일마다 건다.
 *
 * 시험이 모두 통과해도 시험 파일이 끝나 jsdom 환경이 닫힌 뒤 앱이 건 시계(알림 떼기·미룸·다시 그리기·장면 올리기 …)가 울려
 * `document is not defined`·`window is not defined`를 던지면 Vitest가 「Unhandled Errors」로 그 실행을 실패시킨다(NC 262차 #307 PR 조각,
 * 265차 #310 main 배포 — 한 러너가 전체 시험을 돌려 파일 끝 차례가 PR 조각과 다르다). 무게표가 바뀌어 조각 자리가 옮겨도 드러나는 묵은 흔들림이라
 * 파일마다 따로 막지 않고(이미 있는 파일 끝 장부 — print388·pagetranslate389·wcag22new390·listeners364 — 는 그대로) 여기 한 곳에서 막는다:
 * - 이 정리를 건 뒤 전역(과 window가 따로면 window)의 setTimeout·setInterval로 건 시계를 적어 두고(울리거나 지우면 뺀다),
 * - 파일 끝(tests/setup.ts의 afterAll — setupFiles가 먼저 등록되어 sequence.hooks 'stack'(Vitest 2 이후 기본)에서 그 파일 자신의 afterAll 고리들 뒤에 돈다)에
 *   모두 지우고,
 * - 그 뒤에 울리는 것(이미 울릴 차례에 든 것·refresh로 다시 건 것·끝난 뒤 새로 건 것)은 부르지 않는다.
 * 가짜 시계(vi.useFakeTimers)는 이 감싼 함수를 원래 것으로 기억했다가 그 위에 얹히고(그동안 건 것은 가짜 시계 몫 — 적지 않는다) useRealTimers로 이 감싼
 * 함수로 돌아온다. 시험 파일 자신의 afterAll 안 기다림(`await new Promise((r) => setTimeout(r, 200))` 꼴)은 이 정리보다 먼저 끝난다.
 * node 환경 파일(document 없음)은 건드리지 않는다. tests/event-loop.ts는 이 정리를 걸기 전의 setTimeout을 쥐고 있어 적히지 않는다.
 */

type Fn = (...args: unknown[]) => unknown;

/** 시계를 거는 곳(globalThis·window, 시험에서는 가짜 대상) */
export interface TimerHost {
  setTimeout: Fn;
  clearTimeout: Fn;
  setInterval: Fn;
  clearInterval: Fn;
}

export interface FileEndTimers {
  /** 적어 둔(아직 울리지 않았고 지우지도 않은) 시계 수 */
  pending(): number;
  /** 모두 지우고 그 뒤 울림은 부르지 않는다(되풀이해도 같다) */
  close(): void;
  readonly closed: boolean;
}

/** 대상마다 감싸기 전의 원래 시계 넷(같은 대상에 다시 걸어도 감쌈이 겹치지 않게 — 한 작업자가 파일을 이어 돌릴 때) */
const REAL = Symbol.for('opencad.fileEndTimers.real');
/** 이 파일의 정리(tests/setup.ts가 건 것 — 시험이 읽는다) */
const CURRENT = Symbol.for('opencad.fileEndTimers.current');

/** host의 시계 넷을 감싸 건 시계를 적는다 */
export function trackTimers(host: TimerHost): FileEndTimers {
  const slot = host as unknown as Record<symbol, TimerHost | undefined>;
  const real: TimerHost = slot[REAL] ?? { setTimeout: host.setTimeout, clearTimeout: host.clearTimeout, setInterval: host.setInterval, clearInterval: host.clearInterval };
  Object.defineProperty(host, REAL, { value: real, configurable: true });
  const timeouts = new Set<unknown>();
  const intervals = new Set<unknown>();
  let closed = false;
  const forget = (h: unknown) => {
    timeouts.delete(h);
    intervals.delete(h);
  };
  function setTimeoutTracked(fn: unknown, ...rest: unknown[]): unknown {
    let h: unknown;
    const run =
      typeof fn === 'function'
        ? function (this: unknown, ...a: unknown[]): unknown {
            timeouts.delete(h);
            return closed ? undefined : (fn as Fn).apply(this, a);
          }
        : fn;
    h = Reflect.apply(real.setTimeout, host, [run, ...rest]);
    if (!closed) timeouts.add(h);
    return h;
  }
  function setIntervalTracked(fn: unknown, ...rest: unknown[]): unknown {
    const run =
      typeof fn === 'function'
        ? function (this: unknown, ...a: unknown[]): unknown {
            return closed ? undefined : (fn as Fn).apply(this, a);
          }
        : fn;
    const h = Reflect.apply(real.setInterval, host, [run, ...rest]);
    if (!closed) intervals.add(h);
    return h;
  }
  // util.promisify(setTimeout) 꼴이 원래 것처럼 돌게(Node의 setTimeout은 promisify 몫을 따로 둔다)
  for (const [to, from] of [
    [setTimeoutTracked, real.setTimeout],
    [setIntervalTracked, real.setInterval],
  ] as const)
    for (const k of Object.getOwnPropertySymbols(from)) Object.defineProperty(to, k, { value: (from as unknown as Record<symbol, unknown>)[k], configurable: true });
  host.setTimeout = setTimeoutTracked;
  host.setInterval = setIntervalTracked;
  host.clearTimeout = (h: unknown) => {
    forget(h);
    return Reflect.apply(real.clearTimeout, host, [h]);
  };
  host.clearInterval = (h: unknown) => {
    forget(h);
    return Reflect.apply(real.clearInterval, host, [h]);
  };
  return {
    pending: () => timeouts.size + intervals.size,
    close() {
      if (closed) return;
      closed = true;
      for (const h of timeouts) Reflect.apply(real.clearTimeout, host, [h]);
      for (const h of intervals) Reflect.apply(real.clearInterval, host, [h]);
      timeouts.clear();
      intervals.clear();
    },
    get closed() {
      return closed;
    },
  };
}

/** jsdom 환경 파일인지(document가 있다) — node 환경 파일은 건드리지 않는다 */
export function shouldTrack(g: object): boolean {
  return typeof (g as { document?: unknown }).document !== 'undefined';
}

/** jsdom 파일이면 전역(과 따로인 window)의 시계를 감싸고 그 정리를 돌려준다. node 환경이면 null */
export function installFileEndTimers(g: object = globalThis): FileEndTimers | null {
  if (!shouldTrack(g)) return null;
  const hosts: TimerHost[] = [g as TimerHost];
  const w = (g as { window?: TimerHost }).window;
  if (w && (w as object) !== g) hosts.push(w);
  const all = hosts.map(trackTimers);
  const fileEnd: FileEndTimers = {
    pending: () => all.reduce((n, t) => n + t.pending(), 0),
    close: () => all.forEach((t) => t.close()),
    get closed() {
      return all.every((t) => t.closed);
    },
  };
  Object.defineProperty(g, CURRENT, { value: fileEnd, configurable: true });
  return fileEnd;
}

/** 이 파일에 건 정리(없으면 null — node 환경) */
export function fileEndTimers(g: object = globalThis): FileEndTimers | null {
  return (g as Record<symbol, FileEndTimers | undefined>)[CURRENT] ?? null;
}
