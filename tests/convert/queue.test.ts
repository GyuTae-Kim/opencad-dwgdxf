/**
 * 변환 차례(src/convert/queue.ts): 파일을 하나씩 차례로(동시에 둘 없음) 변환하고, 결과는 Blob·저장 이름·읽은 형식·빠짐 요약으로 쥔다.
 * 실패는 편집기 열기와 같은 안내, 다시 변환·비우기는 돌던 변환의 늦은 결과를 버린다.
 */
import { describe, expect, it } from 'vitest';
import { type ConvertResult, EngineError } from '../../src/app/engine';
import { openErrorInfo } from '../../src/app/openerror';
import { type ConvertEngine, ConvertQueue, type Job } from '../../src/convert/queue';
import { type Failure, targetOf } from '../../src/convert/rules';

const T2010 = targetOf('dwg-AC1024')!;
const T2004 = targetOf('dwg-AC1018')!;
const file = (name: string, text = 'x') => new File([text], name);

interface Call {
  name: string;
  version: string;
  progress?: (stage: string, f: number) => void;
  resolve: (r: ConvertResult) => void;
  reject: (e: unknown) => void;
}

/** 부를 때마다 기다리는 약속을 남기는 가짜 엔진(동시에 도는 수를 센다) */
function fakeEngine() {
  const calls: Call[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const engine: ConvertEngine = {
    convert(name, _data, target, progress) {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      return new Promise<ConvertResult>((resolve, reject) => {
        calls.push({ name, version: target.version, progress, resolve: (r) => (inFlight--, resolve(r)), reject: (e) => (inFlight--, reject(e)) });
      });
    },
  };
  return { engine, calls, max: () => maxInFlight };
}

const result = (bytes = 3, warnings: ConvertResult['warnings'] = []): ConvertResult => ({ data: new Uint8Array(bytes), warnings, ms: 1, source: { format: 'dwg', version: 'AC1032', binary: false } });
/** 기다리는 일(파일 읽기·약속 고리)을 모두 돌린다 */
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

describe('변환 차례', () => {
  it('파일을 하나씩 차례로 변환한다(동시에 둘 없음) — 결과는 저장 이름·읽은 형식·빠짐 요약·형식에 맞는 Blob', async () => {
    const { engine, calls, max } = fakeEngine();
    const idle: number[] = [];
    const q = new ConvertQueue(engine, T2010, { idle: () => idle.push(q.jobs.length) });
    q.add([file('평면도.dwg'), file('입면도.DWG'), file('상세도.dxf')]);
    await settle();
    expect(calls.map((c) => c.name)).toEqual(['평면도.dwg']);
    expect(q.busy).toBe(true);
    calls[0]!.resolve(result(5, [{ code: 'dwg.write_entity_dropped', message: '빠짐', detail: { types: { MULTILEADER: 2 } } }]));
    await settle();
    calls[1]!.resolve(result());
    await settle();
    calls[2]!.resolve(result());
    await settle();
    expect(max()).toBe(1);
    expect(calls.map((c) => [c.name, c.version])).toEqual([['평면도.dwg', 'AC1024'], ['입면도.DWG', 'AC1024'], ['상세도.dxf', 'AC1024']]);
    expect(q.jobs.map((j) => [j.state, j.result?.name])).toEqual([['done', '평면도.dwg'], ['done', '입면도.dwg'], ['done', '상세도.dwg']]);
    const first = q.jobs[0]!.result!;
    expect([first.source, first.target.label, first.blob.size, first.blob.type, first.losses.dropped]).toEqual(['AutoCAD 2018 DWG', 'AutoCAD 2010 DWG', 5, 'application/acad', 2]);
    expect(q.busy).toBe(false);
    expect(idle).toEqual([3]);
  });

  it('진행: 읽기 몫은 0~0.85, 쓰기 시작은 0.9, 끝은 1', async () => {
    const { engine, calls } = fakeEngine();
    const seen: number[] = [];
    const q = new ConvertQueue(engine, T2010, { change: (j) => j && seen.push(j.progress) });
    q.add([file('a.dwg')]);
    await settle();
    calls[0]!.progress!('read', 0.5);
    calls[0]!.progress!('read', 1);
    calls[0]!.progress!('write', 0);
    calls[0]!.resolve(result());
    await settle();
    expect(seen).toEqual([0, 0.425, 0.85, 0.9, 1]);
  });

  it('실패는 파일마다(다음 파일은 계속): 읽기 오류는 편집기 열기와 같은 안내, 방문 통계 끝은 실패와 함께', async () => {
    const { engine, calls } = fakeEngine();
    const ends: (Failure | undefined)[] = [];
    const q = new ConvertQueue(engine, T2010, { begin: () => (f?: Failure) => void ends.push(f) });
    q.add([file('bad.dwg'), file('ok.dwg')]);
    await settle();
    calls[0]!.reject(new EngineError('dwg.corrupt', '손상'));
    await settle();
    calls[1]!.resolve(result());
    await settle();
    const [bad, ok] = q.jobs as [Job, Job];
    expect(bad.state).toBe('failed');
    expect(bad.failure?.info).toEqual(openErrorInfo('dwg.corrupt'));
    expect(ok.state).toBe('done');
    expect(ends.map((f) => f?.kind)).toEqual(['parse_error', undefined]);
  });

  it('파일 바이트를 읽지 못하면 엔진을 부르지 않고 위치 확인 안내', async () => {
    const { engine, calls } = fakeEngine();
    const q = new ConvertQueue(engine, T2010);
    const gone = Object.assign(file('gone.dwg'), { arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotFoundError')) });
    q.add([gone]);
    await settle();
    expect(calls).toEqual([]);
    expect(q.jobs[0]!.failure?.info).toEqual(openErrorInfo('read'));
  });

  it('다시 변환: 돌던 변환의 늦은 결과는 버리고 목록 전체를 새 형식으로 처음부터', async () => {
    const { engine, calls } = fakeEngine();
    const q = new ConvertQueue(engine, T2010);
    q.add([file('a.dwg'), file('b.dwg')]);
    await settle();
    q.rerun(T2004);
    expect(q.jobs.map((j) => j.state)).toEqual(['waiting', 'waiting']);
    calls[0]!.resolve(result(9));
    await settle();
    // 버린 결과는 쓰지 않았다 — 같은 파일을 새 형식으로 다시
    expect(q.jobs[0]!.result).toBeUndefined();
    expect(calls.map((c) => [c.name, c.version])).toEqual([['a.dwg', 'AC1024'], ['a.dwg', 'AC1018']]);
    calls[1]!.resolve(result(4));
    await settle();
    calls[2]!.resolve(result(4));
    await settle();
    expect(q.jobs.map((j) => [j.result?.target.version, j.result?.blob.size])).toEqual([['AC1018', 4], ['AC1018', 4]]);
    expect(q.target).toBe(T2004);
  });

  it('비우기: 목록이 비고 돌던 변환의 결과는 버린다, 돌던 중에 넣은 파일은 이어서', async () => {
    const { engine, calls } = fakeEngine();
    const q = new ConvertQueue(engine, T2010);
    q.add([file('a.dwg')]);
    await settle();
    q.clear();
    expect(q.jobs).toEqual([]);
    q.add([file('b.dwg')]);
    calls[0]!.resolve(result());
    await settle();
    expect(calls.map((c) => c.name)).toEqual(['a.dwg', 'b.dwg']);
    calls[1]!.resolve(result());
    await settle();
    expect(q.jobs.map((j) => [j.file.name, j.state])).toEqual([['b.dwg', 'done']]);
  });
});
