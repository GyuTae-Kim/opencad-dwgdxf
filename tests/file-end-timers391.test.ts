// @vitest-environment jsdom
/**
 * 391차: 파일 끝 시계 정리(tests/file-end-timers.ts — tests/setup.ts가 jsdom 시험 파일마다 건다, 공용 규칙 19번)의 재발 막기.
 * NC 265차 #310 main 배포가 시험 파일이 끝난 뒤 울린 앱 시계(`document is not defined`)로 실패했고, 이 앱은 391차부터 무게표를 새로 해 많은 파일이 조각을 옮긴다.
 * 가) jsdom 파일의 전역·window setTimeout·setInterval은 이 정리를 거쳐 적힌다(울리거나 지우면 빠진다). node 환경(document 없음)은 건드리지 않는다.
 * 나) close 뒤에는 남은 시계가 울리지 않고, 이미 울릴 차례에 든 것·refresh로 다시 건 것·끝난 뒤 새로 건 것도 부르지 않는다. 닫기 전 시계는 그대로 울린다.
 * 다) 가짜 시계(vi.useFakeTimers)는 그 위에 얹혔다가 useRealTimers로 이 감싼 함수로 돌아오고, 가짜 시계로 건 것은 적지 않는다.
 * 라) 같은 대상에 다시 걸어도 감쌈이 겹치지 않는다(앞 정리가 닫혀도 새 정리 위의 시계는 울린다 — 한 작업자가 파일을 이어 돌릴 때).
 * 마) 차례: 이 파일 자신의 afterAll이 돌 때 정리는 아직 닫히지 않았다(정리는 그 뒤 — 파일 끝 고리들 뒤).
 */
import * as nodeTimers from 'node:timers';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { fileEndTimers, installFileEndTimers, shouldTrack, trackTimers, type TimerHost } from './file-end-timers';

type Fn = (...a: unknown[]) => unknown;
/** 진짜 Node 시계를 쓰는 가짜 대상(전역 감쌈과 따로) */
const nodeHost = (): TimerHost => ({
  setTimeout: nodeTimers.setTimeout as unknown as Fn,
  clearTimeout: nodeTimers.clearTimeout as unknown as Fn,
  setInterval: nodeTimers.setInterval as unknown as Fn,
  clearInterval: nodeTimers.clearInterval as unknown as Fn,
});

/** 마) 이 파일 자신의 afterAll이 볼 시계 */
let keep: ReturnType<typeof setInterval> | null = null;
let keepPendingAtEnd = -1;
let closedAtOwnAfterAll: boolean | null = null;

describe('파일 끝 시계 정리(tests/file-end-timers.ts)', () => {
  it('가) jsdom 파일의 전역·window 시계는 감싼 것을 거쳐 적히고, node 환경은 건드리지 않는다', () => {
    const bad: string[] = [];
    const t = fileEndTimers();
    if (!t) bad.push('setup이 jsdom 파일에 정리를 걸지 않음');
    else {
      if (t.closed) bad.push('시험 도중 이미 닫힘');
      const n = t.pending();
      const a = setTimeout(() => {}, 60_000);
      const b = window.setTimeout(() => {}, 60_000);
      const c = setInterval(() => {}, 60_000);
      const d = window.setInterval(() => {}, 60_000);
      if (t.pending() !== n + 4) bad.push(`건 시계 넷이 적히지 않음(${t.pending() - n})`);
      clearTimeout(a);
      window.clearTimeout(b);
      clearInterval(c);
      window.clearInterval(d);
      if (t.pending() !== n) bad.push(`지운 시계가 빠지지 않음(${t.pending() - n})`);
    }
    if (shouldTrack({})) bad.push('document 없는 node 환경도 건드림');
    if (installFileEndTimers({}) !== null) bad.push('node 환경에 정리를 걺');
    if (!shouldTrack(globalThis)) bad.push('jsdom 전역을 node로 봄');
    expect(bad).toEqual([]);
  });

  it('나) close 뒤에는 남은 시계·이미 울릴 차례에 든 것·refresh로 다시 건 것·끝난 뒤 건 것이 울리지 않는다(닫기 전 시계는 울린다)', async () => {
    const bad: string[] = [];
    const hit: string[] = [];
    const h = nodeHost();
    const t = trackTimers(h);
    // 닫기 전: 그대로 울리고 적힌 것에서 빠진다
    h.setTimeout(() => hit.push('before'), 1);
    await sleep(20);
    if (hit.join() !== 'before') bad.push(`닫기 전 시계가 울리지 않음(${hit.join()})`);
    if (t.pending() !== 0) bad.push(`울린 시계가 남음(${t.pending()})`);
    hit.length = 0;
    h.setTimeout(() => hit.push('timeout'), 5);
    h.setInterval(() => hit.push('interval'), 5);
    const r = h.setTimeout(() => hit.push('refreshed'), 5) as ReturnType<typeof nodeTimers.setTimeout>;
    if (t.pending() !== 3) bad.push(`건 시계 셋이 적히지 않음(${t.pending()})`);
    t.close();
    t.close();
    if (!t.closed || t.pending() !== 0) bad.push(`닫은 뒤 남음(${t.pending()})`);
    // refresh는 지운 시계를 다시 건다 — 감싼 부름이 닫힘을 보고 부르지 않아야 한다
    r.refresh();
    h.setTimeout(() => hit.push('after-close'), 1);
    await sleep(30);
    nodeTimers.clearTimeout(r);
    // 이미 울릴 차례에 든 것: 원래 시계가 부름을 손에 쥔 꼴(지우기로 못 막는다)
    const queued: Fn[] = [];
    const manual: TimerHost = {
      setTimeout: (fn: unknown) => (queued.push(fn as Fn), queued.length),
      clearTimeout: () => undefined,
      setInterval: (fn: unknown) => (queued.push(fn as Fn), queued.length),
      clearInterval: () => undefined,
    };
    const tm = trackTimers(manual);
    manual.setTimeout(() => hit.push('queued-timeout'), 0);
    manual.setInterval(() => hit.push('queued-interval'), 0);
    tm.close();
    for (const f of queued) f();
    if (hit.length) bad.push(`닫은 뒤 울림: ${hit.join(', ')}`);
    expect(bad).toEqual([]);
  });

  it('다) 가짜 시계는 그 위에 얹혔다 useRealTimers로 감싼 함수로 돌아오고, 가짜 시계로 건 것은 적지 않는다', () => {
    const bad: string[] = [];
    const t = fileEndTimers()!;
    const wrapped = globalThis.setTimeout;
    const n = t.pending();
    vi.useFakeTimers();
    try {
      if (globalThis.setTimeout === wrapped) bad.push('가짜 시계가 얹히지 않음');
      let fired = 0;
      setTimeout(() => fired++, 1000);
      setInterval(() => fired++, 1000);
      if (t.pending() !== n) bad.push(`가짜 시계로 건 것을 적음(${t.pending() - n})`);
      vi.advanceTimersByTime(1000);
      if (fired !== 2) bad.push(`가짜 시계가 울리지 않음(${fired})`);
    } finally {
      vi.useRealTimers();
    }
    if (globalThis.setTimeout !== wrapped) bad.push('useRealTimers 뒤 감싼 함수로 돌아오지 않음');
    const k = setTimeout(() => {}, 60_000);
    if (t.pending() !== n + 1) bad.push('돌아온 뒤 건 시계가 적히지 않음');
    clearTimeout(k);
    expect(bad).toEqual([]);
  });

  it('라) 같은 대상에 다시 걸어도 감쌈이 겹치지 않는다 — 앞 정리가 닫혀도 새 정리 위의 시계는 울린다', async () => {
    const h = nodeHost();
    const first = trackTimers(h);
    first.close();
    const second = trackTimers(h);
    const hit: number[] = [];
    h.setTimeout(() => hit.push(1), 1);
    h.setInterval(function (this: unknown) {
      hit.push(2);
      h.clearInterval(this);
    }, 1);
    await sleep(30);
    expect({ hit: hit.sort(), firstPending: first.pending(), secondPending: second.pending() }).toEqual({ hit: [1, 2], firstPending: 0, secondPending: 0 });
  });

  it('마) 파일 끝까지 남는 시계(이 파일의 afterAll이 본다)', () => {
    keep = setInterval(() => {}, 60_000);
    expect(fileEndTimers()!.pending()).toBeGreaterThan(0);
  });
});

afterAll(() => {
  // 이 파일 자신의 afterAll: tests/setup.ts의 정리는 이 뒤에 돈다 — 아직 닫히지 않았고 남긴 시계도 적혀 있어야 한다
  const t = fileEndTimers()!;
  closedAtOwnAfterAll = t.closed;
  keepPendingAtEnd = t.pending();
  expect({ closed: closedAtOwnAfterAll, kept: keep !== null && keepPendingAtEnd > 0 }).toEqual({ closed: false, kept: true });
});
