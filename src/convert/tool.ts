/**
 * 도구 쪽(DWG 버전 변환·DWG PDF 변환) 화면의 공통 몸: 쪽 HTML의 정적 틀(설정 고르기·끌어 놓기·결과 칸)에 붙어 결과 목록과 상태 글만 만든다.
 * 제목·안내·표·자주 묻는 질문은 HTML에 그대로 있다(검색에 잡히게 — 스크립트로 그리지 않는다). 쪽마다 다른 것(설정·결과 줄의 요약·덧붙임)은 ToolSpec이 준다.
 *
 * - 설정 고르기: 목록이 있는 동안 다른 설정을 고르면 「다시 …」 단추(#cv-rerun)가 보인다(화살표 키로 고르기만 바꿔도 다시 처리하지 않게 — 누를 때만).
 * - 파일 넣기: 고르기 단추·끌어 놓기(쪽 어디든). 차례로 처리한다(queue.ts). 목록 하나는 설정 하나(queue.target) — 처음 넣을 때 고른 설정.
 * - 결과: 파일마다 진행·완료·실패(읽기 오류는 편집기 열기와 같은 안내 — app/openerror.ts), 쪽이 주는 덧붙임, 내려받기.
 *   「모두 ZIP으로 받기」는 다 끝난 뒤에(같은 이름은 「이름(2)」).
 * - 화면 글은 한국어 원문이고 번역층(app/i18n.ts)이 화면 언어로 옮긴다. 파일 이름·형식 이름·크기는 translate="no" 마디에 따로 둔다
 *   (사전의 다른 언어 글과 같아도 한국어 열쇠로 되찾아 바뀌지 않게 — app/filetext.ts).
 * - 알림: 상태 칸(role=status, 처음부터 빈 채 붙어 있음)은 시작과 끝만 알린다(파일마다 알리지 않는다 — 작은 파일 여럿이면 몰린다). 오류 칸(role=alert)은 ZIP 실패만.
 */
import { type ExportFormat, beginOpen, trackExport } from 'opencad-site-kit/analytics';
import { MEMORY_TEXT, isMemoryFailure } from '../app/openerror';
import { formatBytes, h } from '../app/ui/dom';
import { MSG_ZIP_TOO_LARGE, buildZip } from '../edit/transmit/zip';
import type { FileQueue, Job, QueueHooks } from './queue';
import { BIG_FILE_BYTES, type Failure, zipEntryNames } from './rules';

/** ZIP이 4GB(ZIP64 없음)를 넘을 때 — 전송 패키지 글(MSG_ZIP_TOO_LARGE) 대신 이 쪽의 할 일로 */
const ZIP_TOO_LARGE = 'ZIP 파일이 4GB를 넘어 만들 수 없습니다. 파일을 하나씩 내려받으세요.';

/** 결과: 내려받을 Blob과 저장 이름 */
export interface ToolResult {
  blob: Blob;
  name: string;
}

/** 쪽마다 다른 것 */
export interface ToolSpec<T, R extends ToolResult> {
  /** 쪽 이름(쪽 HTML과 어긋난 개발 오류 글) */
  page: string;
  /** 차례 만들기 — 화면이 고리(그리기·방문 통계)를 준다 */
  queue(hooks: QueueHooks<R>): FileQueue<T, R>;
  /** 지금 고른 설정 */
  selected(): T;
  /** 두 설정이 같은가(목록의 설정과 다르면 「다시 …」 단추) */
  same(a: T, b: T): boolean;
  /** 설정 칸의 입력(바뀌면 「다시 …」 단추를 다시 본다). 고르기 단추면 「설정 바꾸기」가 고른 것으로 초점을 옮긴다 */
  inputs: readonly (HTMLInputElement | HTMLSelectElement)[];
  /** 설정 칸이 바뀐 뒤 더 할 일(DXF 버전 칸 보이기) */
  picked?(): void;
  /** 결과 칸 제목(글 조각 — 옮길 낱말은 마디를 나눈다) */
  title(target: T): (string | Node)[];
  /** 결과 줄의 옮기는 요약(「3쪽」 — 없으면 빈 글) */
  summary?(result: R): string;
  /** 결과 줄의 옮기지 않는 글(형식 이름·크기 — 화면 언어 꼴 크기라 언어를 바꾸면 다시 쓴다) */
  meta(result: R): string;
  /** 완료 줄 아래 덧붙임(빠짐 목록·알림) */
  extra?(result: R): (HTMLElement | null)[];
  /** 「모두 ZIP으로 받기」 파일 이름 */
  zipName(target: T): string;
  /** 방문 통계의 내보낸 형식 */
  format(target: T): ExportFormat;
  /** 돌던 엔진 일을 멈춘다(674차 — 비우기·다시 처리가 앞 파일 끝을 기다리지 않게. 그 결과는 차례가 이미 버렸다) */
  abort?(): void;
}

export interface FileTool<T, R extends ToolResult> {
  readonly queue: FileQueue<T, R>;
  dispose(): void;
}

interface Row {
  li: HTMLLIElement;
  nameId: string;
  /** 요약(옮김)·글(옮기지 않음) */
  sum: HTMLElement;
  sep: HTMLElement;
  meta: HTMLElement;
  state: HTMLElement;
  action: HTMLElement;
  extra: HTMLElement;
  /** 그린 상태(바뀔 때만 칸을 다시 만든다 — 진행은 막대 값만) */
  shown?: Job['state'];
  bar?: HTMLProgressElement;
  /** 큰 파일 안내(크기 글 — 화면 언어를 바꾸면 다시 쓴다) */
  note?: HTMLElement;
}

/** 마지막으로 쓴 원문(번역층이 옮긴 뒤의 보이는 글과 견주지 않는다) */
const written = new WeakMap<HTMLElement, string>();
/** 원문이 바뀔 때만 쓴다(진행마다 같은 글을 다시 넣어 번역층·화면 낭독기를 깨우지 않게) */
function setText(el: HTMLElement, text: string): void {
  if (written.get(el) === text) return;
  written.set(el, text);
  el.textContent = text;
}

/**
 * 파일 막대: 얼마나 걸릴지 모르면(−1 — 714차) 값 없는 꼴(HTML progress의 indeterminate — 브라우저가 움직인다). 전에는 엔진·글꼴을 받거나 쓰는 동안 멈춰 있었다.
 * 운영 체제 「동작 줄이기」면 앞 값 그대로 멈춘 막대(브라우저 기본 움직임은 CSS로 끌 수 없다)
 */
function showProgress(bar: HTMLProgressElement, progress: number): void {
  if (progress >= 0) bar.value = progress;
  else if (!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) bar.removeAttribute('value');
}

/** 쪽 HTML의 칸(없으면 쪽 HTML과 어긋난 개발 오류 — 화면 글이 아니다) */
export function need<T extends Element>(root: ParentNode, selector: string, page: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`${page}: missing ${selector}`);
  return el;
}

/** 내려받기(숨은 링크 — 편집기 export.ts download와 같은 길. 글 없는 링크가 화면 낭독기 목록에 남지 않게 숨긴다) */
function saveBlob(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.hidden = true;
  document.body.append(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

/** 파일 끝 확장자(방문 통계 file_format — 이름 자체는 보내지 않는다) */
const extOf = (name: string): string => name.split('.').pop() ?? 'other';

export function mountFileTool<T, R extends ToolResult>(root: HTMLElement, spec: ToolSpec<T, R>): FileTool<T, R> {
  const get = <E extends Element>(selector: string) => need<E>(root, selector, spec.page);
  const rerunBox = get<HTMLElement>('#cv-rerun-box');
  const rerun = get<HTMLButtonElement>('#cv-rerun');
  const drop = get<HTMLElement>('#cv-drop');
  const pick = get<HTMLButtonElement>('#cv-pick');
  const input = get<HTMLInputElement>('#cv-input');
  const status = get<HTMLElement>('#cv-status');
  const results = get<HTMLElement>('#cv-results');
  const title = get<HTMLElement>('#cv-results-title');
  const change = get<HTMLButtonElement>('#cv-change');
  const list = get<HTMLUListElement>('#cv-files');
  const alert = get<HTMLElement>('#cv-alert');
  const zip = get<HTMLButtonElement>('#cv-zip');
  const more = get<HTMLButtonElement>('#cv-more');
  const clear = get<HTMLButtonElement>('#cv-clear');
  const rows = new Map<number, Row>();
  let zipping = false;

  const announce = (text: string) => {
    status.textContent = text;
  };

  const queue = spec.queue({
    // 파일 하나가 열기 하나(방문 통계) — 읽은 뒤 쓰기·PDF 만들기에서 멈춘 것은 열기는 됐다
    begin: (job) => {
      const attempt = beginOpen('local', extOf(job.file.name));
      return (failure?: Failure) => (failure && !failure.opened ? attempt.error(failure.kind) : attempt.success());
    },
    change: (job) => (job ? paint(job) : paintAll()),
    idle: () => {
      paintActions();
      const n = queue.jobs.length;
      if (!n) return;
      const done = queue.jobs.filter((j) => j.state === 'done').length;
      if (done === n) announce(`파일 ${n}개를 모두 변환했습니다.`);
      else if (!done) announce(`파일 ${n}개를 모두 변환하지 못했습니다.`);
      else announce(`파일 ${n}개 가운데 ${done}개를 변환했고 ${n - done}개는 변환하지 못했습니다.`);
    },
  });

  // ---- 설정 고르기
  const paintPicker = () => {
    spec.picked?.();
    rerunBox.hidden = !queue.jobs.length || spec.same(spec.selected(), queue.target);
  };

  // ---- 결과 목록
  function rowOf(job: Job<R>): Row {
    let row = rows.get(job.id);
    if (row) return row;
    const nameId = `cv-file-${job.id}`;
    const sum = h('span', {});
    const sep = h('span', {});
    const meta = h('span', { translate: 'no' });
    const state = h('div', { class: 'cv-file-state' });
    const action = h('div', { class: 'cv-file-action' });
    const extra = h('div', { class: 'cv-file-extra' });
    const li = h('li', { class: 'cv-file' }, h('div', { class: 'cv-file-main' }, h('span', { class: 'cv-file-name', id: nameId, translate: 'no' }, job.file.name), h('span', { class: 'cv-file-meta' }, sum, sep, meta)), state, action, extra);
    row = { li, nameId, sum, sep, meta, state, action, extra };
    rows.set(job.id, row);
    return row;
  }

  function failureLines(f: Failure): HTMLElement[] {
    const out = [h('p', { class: 'cv-file-error' }, f.info.message), h('p', { class: 'cv-file-hint' }, f.info.hint)];
    // 엔진의 날 글(영어 예외 글)은 안내 문장에 끼우지 않고 따로(화면 언어와 상관없이 원문 — lang="en")
    if (f.detail) out.push(h('p', { class: 'cv-file-raw', lang: 'en', translate: 'no' }, f.detail));
    return out;
  }

  function paint(job: Job<R>): void {
    const row = rowOf(job);
    if (!row.li.isConnected) list.append(row.li);
    row.li.dataset.state = job.state;
    const r = job.result;
    // 크기 글은 화면 언어 꼴(독일어 「1,5 MB」) — 화면 언어를 바꾸면 languagechange가 다시 부른다
    const sum = r ? (spec.summary?.(r) ?? '') : '';
    setText(row.sum, sum);
    setText(row.sep, sum ? ' · ' : '');
    setText(row.meta, r ? spec.meta(r) : formatBytes(job.file.size));
    if (row.shown !== job.state) {
      row.shown = job.state;
      row.bar = undefined;
      row.note = undefined;
      if (job.state === 'waiting') row.state.replaceChildren(h('span', {}, '기다리는 중'));
      else if (job.state === 'working') {
        row.bar = h('progress', { max: '1', value: '0', 'aria-labelledby': row.nameId });
        row.state.replaceChildren(h('span', {}, '변환하는 중…'), row.bar);
      } else if (job.state === 'done') row.state.replaceChildren(h('span', { class: 'cv-ok' }, '완료'));
      else row.state.replaceChildren(h('span', { class: 'cv-err' }, '변환하지 못함'));
      row.action.replaceChildren(...(job.state === 'done' ? [h('button', { type: 'button', class: 'btn', 'aria-describedby': row.nameId, onclick: () => download(job) }, '내려받기')] : []));
      const extra: (HTMLElement | null)[] = [];
      // 큰 파일은 편집기 열기와 같은 글로 미리 알린다(크기로 막지 않는다). 글은 아래에서 쓴다
      if ((job.state === 'waiting' || job.state === 'working') && job.file.size > BIG_FILE_BYTES) extra.push((row.note = h('p', { class: 'cv-file-note' })));
      if (job.state === 'done' && r) extra.push(...(spec.extra?.(r) ?? []));
      if (job.state === 'failed' && job.failure) extra.push(...failureLines(job.failure));
      row.extra.replaceChildren(...extra.filter((x): x is HTMLElement => !!x));
    }
    if (row.note) setText(row.note, `큰 파일(${formatBytes(job.file.size)})이라 여는 데 시간이 걸리고 메모리를 많이 씁니다. 다른 탭을 닫아 두면 좋습니다.`);
    if (row.bar) showProgress(row.bar, job.progress);
    paintActions();
  }

  function paintAll(): void {
    const ids = new Set(queue.jobs.map((j) => j.id));
    for (const [id, row] of rows)
      if (!ids.has(id)) {
        row.li.remove();
        rows.delete(id);
      }
    for (const j of queue.jobs) paint(j);
    results.hidden = !queue.jobs.length;
    title.replaceChildren(...spec.title(queue.target));
    paintPicker();
    paintActions();
  }

  function paintActions(): void {
    zip.disabled = zipping || queue.busy || !queue.jobs.some((j) => j.state === 'done');
  }

  function download(job: Job<R>): void {
    if (!job.result) return;
    saveBlob(job.result.blob, job.result.name);
    trackExport(spec.format(queue.target));
  }

  async function zipAll(): Promise<void> {
    const done = queue.jobs.filter((j): j is Job<R> & { result: R } => j.state === 'done' && !!j.result);
    if (!done.length || zipping) return;
    const target = queue.target;
    zipping = true;
    paintActions();
    alert.textContent = '';
    announce('ZIP 파일을 만드는 중…');
    try {
      const names = zipEntryNames(done.map((j) => j.result.name));
      const entries = [];
      // 하나씩 읽는다(Blob을 한꺼번에 풀지 않는다)
      for (const [i, j] of done.entries()) entries.push({ name: names[i]!, data: new Uint8Array(await j.result.blob.arrayBuffer()) });
      const bytes = await buildZip(entries);
      saveBlob(new Blob([bytes as BlobPart], { type: 'application/zip' }), spec.zipName(target));
      trackExport(spec.format(target));
      announce('ZIP 파일을 만들었습니다.');
    } catch (e) {
      announce('');
      alert.textContent = e instanceof Error && e.message === MSG_ZIP_TOO_LARGE ? ZIP_TOO_LARGE : isMemoryFailure(e) ? MEMORY_TEXT : 'ZIP 파일을 만들지 못했습니다.';
    } finally {
      zipping = false;
      paintActions();
    }
  }

  function addFiles(files: File[]): void {
    if (!files.length) return;
    alert.textContent = '';
    const first = !queue.jobs.length;
    // 목록이 비었으면 지금 고른 설정으로 시작한다(목록이 있으면 그 설정 — 바꾸려면 「다시 …」)
    if (first) queue.target = spec.selected();
    // 「더 넣었습니다」는 돌고 있는 목록에 더할 때만 — 비우기는 돌던 앞 파일을 멈추지 않아(queue.ts clear — 늦은 결과만 버림) 빈 목록에서도 busy가 참일 수 있다
    const running = !first && queue.busy;
    queue.add(files);
    announce(running ? `파일 ${files.length}개를 더 넣었습니다.` : `파일 ${files.length}개를 변환합니다.`);
    if (first) results.scrollIntoView?.({ block: 'nearest' });
  }

  // ---- 사건
  const off = new AbortController();
  const on = <K extends keyof HTMLElementEventMap>(el: EventTarget, type: K, fn: (ev: HTMLElementEventMap[K]) => void) => el.addEventListener(type, fn as EventListener, { signal: off.signal });
  for (const el of spec.inputs) on(el, 'change', paintPicker);
  on(rerun, 'click', () => {
    queue.rerun(spec.selected());
    spec.abort?.();
    announce(`파일 ${queue.jobs.length}개를 변환합니다.`);
    results.scrollIntoView?.({ block: 'nearest' });
    // 단추가 사라지니 초점을 결과 제목 옆 단추로(초점이 문서 처음으로 가지 않게)
    change.focus();
  });
  on(pick, 'click', () => input.click());
  on(more, 'click', () => input.click());
  // 끌어 놓는 칸의 빈 곳을 눌러도 고르기(단추는 키보드·화면 낭독기 길)
  on(drop, 'click', (ev) => {
    if (ev.target === drop || (ev.target instanceof Element && ev.target.closest('.cv-drop') === drop && !ev.target.closest('button'))) input.click();
  });
  on(input, 'change', () => {
    const files = [...(input.files ?? [])];
    // 같은 파일을 다시 고를 수 있게 비운다
    input.value = '';
    addFiles(files);
  });
  on(change, 'click', () => {
    // 고른 설정 단추로(첫 고르기 묶음 — 없으면 첫 칸)
    const radios = spec.inputs.filter((x): x is HTMLInputElement => x instanceof HTMLInputElement && x.type === 'radio');
    const r = radios.find((x) => x.checked) ?? radios[0] ?? spec.inputs[0];
    r?.closest('fieldset')?.scrollIntoView?.({ block: 'nearest' });
    r?.focus();
  });
  on(zip, 'click', () => void zipAll());
  on(clear, 'click', () => {
    queue.clear();
    spec.abort?.();
    alert.textContent = '';
    announce('목록을 비웠습니다.');
    // 목록 칸이 숨으니 초점을 파일 고르기 단추로
    pick.focus();
  });
  // 쪽 어디에 놓아도 받는다(브라우저가 파일을 열어 쪽을 떠나지 않게)
  const carriesFiles = (ev: DragEvent) => !!ev.dataTransfer && [...ev.dataTransfer.types].includes('Files');
  let depth = 0;
  const doc = root.ownerDocument;
  on(doc, 'dragenter', (ev: DragEvent) => {
    if (!carriesFiles(ev)) return;
    ev.preventDefault();
    depth++;
    drop.classList.add('drag');
  });
  on(doc, 'dragover', (ev: DragEvent) => {
    if (!carriesFiles(ev)) return;
    ev.preventDefault();
    ev.dataTransfer!.dropEffect = 'copy';
  });
  on(doc, 'dragleave', (ev: DragEvent) => {
    if (!carriesFiles(ev) || --depth > 0) return;
    depth = 0;
    drop.classList.remove('drag');
  });
  on(doc, 'drop', (ev: DragEvent) => {
    if (!carriesFiles(ev)) return;
    ev.preventDefault();
    depth = 0;
    drop.classList.remove('drag');
    addFiles([...(ev.dataTransfer?.files ?? [])]);
  });
  // 화면 언어를 바꾸면 크기 글(소수점 꼴 — 독일어 「1,5 MB」)을 다시 쓴다
  root.addEventListener('languagechange', () => queue.jobs.forEach(paint), { signal: off.signal });

  paintPicker();
  pick.disabled = false;
  return {
    queue,
    dispose: () => off.abort(),
  };
}
