/**
 * 변환 차례(DWG 버전 변환 쪽): 넣은 파일을 하나씩 차례로 엔진 워커에서 읽고 쓴다. 동시에 둘을 돌리지 않는다 — 큰 도면 여럿이 워커 메모리를
 * 함께 잡지 않게(엔진 워커도 메시지를 하나씩 처리한다). 파일 바이트는 변환할 때만 읽어 워커로 옮기고(메인에 사본을 남기지 않는다), 결과는
 * Blob으로 쥔다(브라우저가 큰 것을 디스크로 내릴 수 있다). 원본 File은 형식을 바꿔 다시 변환할 때 다시 읽는다.
 * 다시 변환·목록 비우기는 차례 번호(round)를 올려, 돌던 변환의 늦은 결과를 버린다.
 */
import { type ConvertResult, EngineError } from '../app/engine';
import { type ConvertTarget, type Failure, type LossSummary, convertFailure, lossSummary, outputName, readFailure, sourceLabel } from './rules';

export type JobState = 'waiting' | 'working' | 'done' | 'failed';

export interface JobResult {
  blob: Blob;
  /** 저장 이름(원래 이름 + 형식 확장자) */
  name: string;
  /** 읽은 파일의 형식 이름(AutoCAD 2018 DWG) */
  source: string;
  target: ConvertTarget;
  losses: LossSummary;
}

export interface Job {
  readonly id: number;
  readonly file: File;
  state: JobState;
  /** 진행 몫(0~1) */
  progress: number;
  result?: JobResult;
  failure?: Failure;
}

/** 엔진 중 변환에 쓰는 것(app/engine.ts EngineClient.convert) */
export interface ConvertEngine {
  convert(name: string, data: ArrayBuffer, target: { format: ConvertTarget['format']; version: string }, onProgress?: (stage: string, f: number) => void): Promise<ConvertResult>;
}

export interface QueueHooks {
  /** 파일 하나를 시작할 때(방문 통계 열기 시작). 돌려준 함수는 끝날 때 실패(없으면 성공)로 부른다 */
  begin?(job: Job): ((failure?: Failure) => void) | void;
  /** 파일 하나가 바뀜(진행·끝) — null이면 목록 전체(넣기·다시 변환·비우기) */
  change?(job: Job | null): void;
  /** 기다리는 파일을 다 돌았다 */
  idle?(): void;
}

const MIME: Record<ConvertTarget['format'], string> = { dwg: 'application/acad', dxf: 'application/dxf' };

export class ConvertQueue {
  readonly jobs: Job[] = [];
  private nextId = 1;
  private running = false;
  private round = 0;

  /** target: 지금 목록을 변환하는 형식(목록 하나에 형식 하나 — 바꾸려면 rerun) */
  constructor(
    private readonly engine: ConvertEngine,
    public target: ConvertTarget,
    private readonly hooks: QueueHooks = {},
  ) {}

  /** 돌고 있는가(기다리거나 도는 파일이 있다) */
  get busy(): boolean {
    return this.running || this.jobs.some((j) => j.state === 'waiting' || j.state === 'working');
  }

  /** 파일을 목록 끝에 넣고 차례로 변환한다 */
  add(files: readonly File[]): Job[] {
    const added = files.map((file): Job => ({ id: this.nextId++, file, state: 'waiting', progress: 0 }));
    this.jobs.push(...added);
    this.hooks.change?.(null);
    void this.pump();
    return added;
  }

  /** 목록 전체를 다른 형식으로 다시 변환한다(돌던 변환의 결과는 버린다) */
  rerun(target: ConvertTarget): void {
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

  /** 목록을 비운다(결과 Blob을 놓아 준다 — 돌던 변환의 결과는 버린다) */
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

  private next(): Job | undefined {
    return this.jobs.find((j) => j.state === 'waiting');
  }

  private async run(job: Job): Promise<void> {
    const round = this.round;
    const target = this.target;
    const live = () => round === this.round;
    job.state = 'working';
    job.progress = 0;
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
      const res = await this.engine.convert(job.file.name, data, target, (stage, f) => {
        if (!live()) return;
        // 읽기가 대부분의 시간 — 쓰기는 몫을 알리지 않아 끝 몫(0.9)에서 기다린다
        job.progress = stage === 'write' ? 0.9 : Math.min(0.85, Math.max(0, f) * 0.85);
        this.hooks.change?.(job);
      });
      if (!live()) return;
      job.result = {
        blob: new Blob([res.data as BlobPart], { type: MIME[target.format] }),
        name: outputName(job.file.name, target.format),
        source: sourceLabel(res.source.format, res.source.version),
        target,
        losses: lossSummary(res.warnings),
      };
      job.state = 'done';
      job.progress = 1;
      end?.();
      this.hooks.change?.(job);
    } catch (e) {
      if (!live()) return;
      fail(convertFailure(e instanceof EngineError ? e.code : 'internal', e instanceof Error ? e.message : String(e)));
    }
  }
}
