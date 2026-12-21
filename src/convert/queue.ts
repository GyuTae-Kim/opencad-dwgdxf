/**
 * 도구 쪽 차례(DWG 버전 변환·DWG PDF 변환): 넣은 파일을 하나씩 차례로 엔진 워커에서 처리한다. 동시에 둘을 돌리지 않는다 — 큰 도면 여럿이 워커 메모리를
 * 함께 잡지 않게(엔진 워커도 메시지를 하나씩 처리한다). 파일 바이트는 처리할 때만 읽어 워커로 옮기고(메인에 사본을 남기지 않는다), 결과는
 * Blob으로 쥔다(브라우저가 큰 것을 디스크로 내릴 수 있다). 원본 File은 설정을 바꿔 다시 처리할 때 다시 읽는다.
 * 다시 처리·목록 비우기는 차례 번호(round)를 올려, 돌던 일의 늦은 결과를 버린다.
 * FileQueue가 차례·상태·늦은 결과 버리기를, 쪽마다의 일(work — 변환·PDF 만들기)과 실패 안내(failure)는 만드는 쪽이 준다.
 */
import { type ConvertResult, EngineError } from '../app/engine';
import { type ConvertTarget, type Failure, type LossSummary, convertFailure, lossSummary, outputName, readFailure, sourceLabel } from './rules';
import { type ShxEngine, StoredShx } from './fonts';

export type JobState = 'waiting' | 'working' | 'done' | 'failed';

/** 버전 변환 결과 */
export interface JobResult {
  blob: Blob;
  /** 저장 이름(원래 이름 + 형식 확장자) */
  name: string;
  /** 읽은 파일의 형식 이름(AutoCAD 2018 DWG) */
  source: string;
  target: ConvertTarget;
  losses: LossSummary;
}

export interface Job<R = JobResult> {
  readonly id: number;
  readonly file: File;
  state: JobState;
  /** 진행 몫(0~1), 얼마나 걸릴지 모르면 −1(엔진을 받는 동안·글꼴 받기·쓰기 — 714차, tool.ts가 값 없는 막대로) */
  progress: number;
  result?: R;
  failure?: Failure;
}

/** 엔진 중 변환에 쓰는 것(app/engine.ts EngineClient.convert·cancel·shx) */
export interface ConvertEngine extends ShxEngine {
  convert(name: string, data: ArrayBuffer, target: { format: ConvertTarget['format']; version: string }, onProgress?: (stage: string, f: number) => void): Promise<ConvertResult>;
  /** 도는 변환을 멈춘다(674차 — 비우기·다시 처리). 워커를 껐으면 참 */
  cancel?(): unknown;
}

export interface QueueHooks<R = JobResult> {
  /** 파일 하나를 시작할 때(방문 통계 열기 시작). 돌려준 함수는 끝날 때 실패(없으면 성공)로 부른다 */
  begin?(job: Job<R>): ((failure?: Failure) => void) | void;
  /** 파일 하나가 바뀜(진행·끝) — null이면 목록 전체(넣기·다시 처리·비우기) */
  change?(job: Job<R> | null): void;
  /** 기다리는 파일을 다 돌았다 */
  idle?(): void;
}

/**
 * 파일 하나의 일: 바이트(옮겨도 된다)와 그 차례의 설정으로 결과를 만든다. progress는 진행 몫(0~1)을 알린다 — 늦은 차례의 알림은 차례가 버린다.
 * 던진 것은 차례가 failure로 안내로 바꾼다
 */
export type FileWork<T, R> = (file: File, data: ArrayBuffer, target: T, progress: (fraction: number) => void) => Promise<R>;

export class FileQueue<T, R> {
  readonly jobs: Job<R>[] = [];
  private nextId = 1;
  private running = false;
  private round = 0;

  /** target: 지금 목록을 처리하는 설정(목록 하나에 설정 하나 — 바꾸려면 rerun) */
  constructor(
    private readonly work: FileWork<T, R>,
    private readonly failure: (e: unknown) => Failure,
    public target: T,
    private readonly hooks: QueueHooks<R> = {},
  ) {}

  /** 돌고 있는가(기다리거나 도는 파일이 있다) */
  get busy(): boolean {
    return this.running || this.jobs.some((j) => j.state === 'waiting' || j.state === 'working');
  }

  /** 파일을 목록 끝에 넣고 차례로 처리한다 */
  add(files: readonly File[]): Job<R>[] {
    const added = files.map((file): Job<R> => ({ id: this.nextId++, file, state: 'waiting', progress: 0 }));
    this.jobs.push(...added);
    this.hooks.change?.(null);
    void this.pump();
    return added;
  }

  /** 목록 전체를 다른 설정으로 다시 처리한다(돌던 일의 결과는 버린다) */
  rerun(target: T): void {
    this.target = target;
    this.round++;
    for (const j of this.jobs) {
      j.state = 'waiting';
      j.progress = 0;
      j.result = undefined;
      j.failure = undefined;
    }
    this.hooks.change?.(null);
    void this.pump();
  }

  /** 목록을 비운다(결과 Blob을 놓아 준다 — 돌던 일의 결과는 버린다) */
  clear(): void {
    this.round++;
    this.jobs.length = 0;
    this.hooks.change?.(null);
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (let job = this.next(); job; job = this.next()) await this.run(job);
    } finally {
      this.running = false;
    }
    this.hooks.idle?.();
  }

  private next(): Job<R> | undefined {
    return this.jobs.find((j) => j.state === 'waiting');
  }

  private async run(job: Job<R>): Promise<void> {
    const round = this.round;
    const target = this.target;
    const live = () => round === this.round;
    job.state = 'working';
    job.progress = -1;
    this.hooks.change?.(job);
    const end = this.hooks.begin?.(job);
    const fail = (failure: Failure) => {
      job.state = 'failed';
      job.failure = failure;
      end?.(failure);
      this.hooks.change?.(job);
    };
    let data: ArrayBuffer;
    try {
      data = await job.file.arrayBuffer();
    } catch (e) {
      if (live()) fail(readFailure(e, job.file.size));
      return;
    }
    if (!live()) return;
    try {
      const result = await this.work(job.file, data, target, (f) => {
        if (!live()) return;
        job.progress = f;
        this.hooks.change?.(job);
      });
      if (!live()) return;
      job.result = result;
      job.state = 'done';
      job.progress = 1;
      end?.();
      this.hooks.change?.(job);
    } catch (e) {
      if (!live()) return;
      fail(this.failure(e));
    }
  }
}

const MIME: Record<ConvertTarget['format'], string> = { dwg: 'application/acad', dxf: 'application/dxf' };

/**
 * DWG 버전 변환 차례: 엔진 워커에서 읽기 → 쓰기(convert).
 * 732차: 처음 파일 앞에 편집기에서 보관한 SHX 글꼴을 워커에 넣는다(fonts.ts — PDF 변환과 같은 길). 쓰기는 그 SHX에서 이름만 있는 쉐이프의 번호를 찾는다
 */
export class ConvertQueue extends FileQueue<ConvertTarget, JobResult> {
  private readonly stop: () => void;

  constructor(engine: ConvertEngine, target: ConvertTarget, hooks: QueueHooks = {}) {
    const fonts = new StoredShx(engine);
    let cancels = 0;
    super(
      async (file, data, t, progress) => {
        const mine = cancels;
        await fonts.ready();
        // 글꼴을 읽는 사이 끊었으면(엔진 요청 전이라 끊을 요청이 없다) 변환을 보내지 않는다 — 버린 차례가 워커를 잡지 않게(679차 PDF와 같음)
        if (mine !== cancels) throw new EngineError('worker', '');
        const res = await engine.convert(file.name, data, t, (stage, f) => {
          // 읽기가 대부분의 시간 — 쓰기는 몫을 알리지 않아 모름(714차 — 전에는 90%에 멈춰 있었다)
          progress(stage === 'write' ? -1 : Math.min(0.85, Math.max(0, f) * 0.85));
        });
        return {
          blob: new Blob([res.data as BlobPart], { type: MIME[t.format] }),
          name: outputName(file.name, t.format),
          source: sourceLabel(res.source.format, res.source.version),
          target: t,
          losses: lossSummary(res.warnings),
        };
      },
      (e) => convertFailure(e instanceof EngineError ? e.code : 'internal', e instanceof Error ? e.message : String(e)),
      target,
      hooks,
    );
    this.stop = () => {
      cancels++;
      if (engine.cancel?.()) fonts.lost();
    };
  }

  /** 도는 변환을 멈춘다(674차 — 비우기·다시 처리). 워커를 껐으면 다음 파일 앞에 보관한 SHX 글꼴을 새 워커에 다시 넣는다 */
  cancel(): void {
    this.stop();
  }
}
