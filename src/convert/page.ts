/**
 * DWG 버전 변환 쪽 화면: dwg-version-converter/index.html의 정적 틀(형식 고르기·끌어 놓기·결과 칸)에 붙어 결과 목록과 상태 글만 만든다.
 * 제목·안내·버전 표·자주 묻는 질문은 HTML에 그대로 있다(검색에 잡히게 — 스크립트로 그리지 않는다).
 *
 * - 형식 고르기: 고르기 단추(name=target) 다섯 DWG와 DXF(버전 고르기 칸). 목록이 있는 동안 다른 형식을 고르면 「이 형식으로 다시 변환」 단추가 보인다
 *   (화살표 키로 고르기만 바꿔도 다시 변환하지 않게 — 누를 때만).
 * - 파일 넣기: 고르기 단추·끌어 놓기(쪽 어디든). 차례로 변환한다(queue.ts). 목록 하나는 형식 하나(queue.target) — 처음 넣을 때 고른 형식.
 * - 결과: 파일마다 진행·완료·실패(읽기 오류는 편집기 열기와 같은 안내 — app/openerror.ts), 빠지거나 바뀐 객체는 접히는 목록, 내려받기.
 *   「모두 ZIP으로 받기」는 다 끝난 뒤에(같은 이름은 「이름(2)」).
 * - 화면 글은 한국어 원문이고 번역층(app/i18n.ts)이 화면 언어로 옮긴다. 파일 이름·형식 이름·크기는 translate="no" 마디에 따로 둔다
 *   (사전의 다른 언어 글과 같아도 한국어 열쇠로 되찾아 바뀌지 않게 — app/filetext.ts).
 * - 알림: 상태 칸(role=status, 처음부터 빈 채 붙어 있음)은 시작과 끝만 알린다(파일마다 알리지 않는다 — 작은 파일 여럿이면 몰린다). 오류 칸(role=alert)은 ZIP 실패만.
 */
import { beginOpen, trackExport } from 'opencad-site-kit/analytics';
import { MEMORY_TEXT, isMemoryFailure } from '../app/openerror';
import { formatBytes, h } from '../app/ui/dom';
import { MSG_ZIP_TOO_LARGE, buildZip } from '../edit/transmit/zip';
import { type ConvertEngine, ConvertQueue, type Job } from './queue';
import { BIG_FILE_BYTES, type ConvertTarget, DEFAULT_TARGET, type Failure, targetOf, zipEntryNames, zipFileName } from './rules';

/** ZIP이 4GB(ZIP64 없음)를 넘을 때 — 전송 패키지 글(MSG_ZIP_TOO_LARGE) 대신 이 쪽의 할 일로 */
const ZIP_TOO_LARGE = 'ZIP 파일이 4GB를 넘어 만들 수 없습니다. 파일을 하나씩 내려받으세요.';

interface Row {
  li: HTMLLIElement;
  nameId: string;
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

export interface ConverterPage {
  readonly queue: ConvertQueue;
  dispose(): void;
}

function need<T extends Element>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  // 쪽 HTML과 어긋난 개발 오류(화면 글이 아니다)
  if (!el) throw new Error(`dwg-version-converter: missing ${selector}`);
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

export function mountConverter(root: HTMLElement, engine: ConvertEngine): ConverterPage {
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="target"]')];
  const dxfBox = need<HTMLElement>(root, '#cv-dxf');
  const dxfVersion = need<HTMLSelectElement>(root, '#cv-dxf-version');
  const rerunBox = need<HTMLElement>(root, '#cv-rerun-box');
  const rerun = need<HTMLButtonElement>(root, '#cv-rerun');
  const drop = need<HTMLElement>(root, '#cv-drop');
  const pick = need<HTMLButtonElement>(root, '#cv-pick');
  const input = need<HTMLInputElement>(root, '#cv-input');
  const status = need<HTMLElement>(root, '#cv-status');
  const results = need<HTMLElement>(root, '#cv-results');
  const title = need<HTMLElement>(root, '#cv-results-title');
  const change = need<HTMLButtonElement>(root, '#cv-change');
  const list = need<HTMLUListElement>(root, '#cv-files');
  const alert = need<HTMLElement>(root, '#cv-alert');
  const zip = need<HTMLButtonElement>(root, '#cv-zip');
  const more = need<HTMLButtonElement>(root, '#cv-more');
  const clear = need<HTMLButtonElement>(root, '#cv-clear');
  const rows = new Map<number, Row>();
  let zipping = false;

  /** 지금 고른 형식 */
  const selected = (): ConvertTarget => {
    const v = radios.find((r) => r.checked)?.value ?? DEFAULT_TARGET;
    return targetOf(v === 'dxf' ? dxfVersion.value : v) ?? targetOf(DEFAULT_TARGET)!;
  };

  const announce = (text: string) => {
    status.textContent = text;
  };

  const queue = new ConvertQueue(engine, selected(), {
    // 파일 하나가 열기 하나(방문 통계) — 쓰기에서 멈춘 것은 열기는 됐다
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

  // ---- 형식 고르기
  const paintPicker = () => {
    dxfBox.hidden = radios.find((r) => r.checked)?.value !== 'dxf';
    rerunBox.hidden = !queue.jobs.length || selected().value === queue.target.value;
  };

  // ---- 결과 목록
  function rowOf(job: Job): Row {
    let row = rows.get(job.id);
    if (row) return row;
    const nameId = `cv-file-${job.id}`;
    const meta = h('span', { class: 'cv-file-meta', translate: 'no' });
    const state = h('div', { class: 'cv-file-state' });
    const action = h('div', { class: 'cv-file-action' });
    const extra = h('div', { class: 'cv-file-extra' });
    const li = h('li', { class: 'cv-file' }, h('div', { class: 'cv-file-main' }, h('span', { class: 'cv-file-name', id: nameId, translate: 'no' }, job.file.name), meta), state, action, extra);
    row = { li, nameId, meta, state, action, extra };
    rows.set(job.id, row);
    return row;
  }

  function lossDetails(job: Job): HTMLElement | null {
    const losses = job.result?.losses;
    if (!losses?.losses.length) return null;
    // 빠짐·바뀜은 글 마디를 나눈다(한 마디로 이으면 번역층의 틀 「빠진 객체 {0}개」가 뒤 조각까지 {0}으로 잡는다)
    const parts = [losses.dropped ? `빠진 객체 ${losses.dropped}개` : '', losses.converted ? `바뀐 객체 ${losses.converted}개` : ''].filter(Boolean);
    const head = parts.flatMap((t, i) => (i ? [' · ', h('span', {}, t)] : [h('span', {}, t)]));
    return h(
      'details',
      { class: 'cv-loss' },
      h('summary', {}, ...head),
      h('p', {}, '고른 형식에 없는 객체는 빠지거나 다른 모양으로 바뀌었습니다. 원본 파일은 그대로입니다.'),
      // 편집기 저장 전 확인(app/save.ts)과 같은 줄: 「빠짐: 」·「바뀜: 」 + 쓰기 경고 글(사전에 있다) + 개수·종류(객체 이름 — 옮기지 않는다)
      h(
        'ul',
        {},
        ...losses.losses.map((l) =>
          h('li', {}, h('span', {}, l.converted ? '바뀜: ' : '빠짐: '), h('span', {}, l.message), h('span', { translate: 'no' }, ` (${l.count})${l.types.length ? ` ${l.types.slice(0, 8).join(', ')}${l.types.length > 8 ? ' …' : ''}` : ''}`)),
        ),
      ),
    );
  }

  function failureLines(f: Failure): HTMLElement[] {
    const out = [h('p', { class: 'cv-file-error' }, f.info.message), h('p', { class: 'cv-file-hint' }, f.info.hint)];
    // 엔진의 날 글(영어 예외 글)은 안내 문장에 끼우지 않고 따로(화면 언어와 상관없이 원문 — lang="en")
    if (f.detail) out.push(h('p', { class: 'cv-file-raw', lang: 'en', translate: 'no' }, f.detail));
    return out;
  }

  function paint(job: Job): void {
    const row = rowOf(job);
    if (!row.li.isConnected) list.append(row.li);
    row.li.dataset.state = job.state;
    const r = job.result;
    // 크기 글은 화면 언어 꼴(독일어 「1,5 MB」) — 화면 언어를 바꾸면 languagechange가 다시 부른다
    setText(row.meta, r ? `${r.source} → ${r.target.label} · ${formatBytes(r.blob.size)}` : formatBytes(job.file.size));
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
      if (job.state === 'done') extra.push(lossDetails(job));
      if (job.state === 'failed' && job.failure) extra.push(...failureLines(job.failure));
      row.extra.replaceChildren(...extra.filter((x): x is HTMLElement => !!x));
    }
    if (row.note) setText(row.note, `큰 파일(${formatBytes(job.file.size)})이라 여는 데 시간이 걸리고 메모리를 많이 씁니다. 다른 탭을 닫아 두면 좋습니다.`);
    if (row.bar) row.bar.value = job.progress;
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
    title.textContent = `${queue.target.label}로 변환`;
    paintPicker();
    paintActions();
  }

  function paintActions(): void {
    zip.disabled = zipping || queue.busy || !queue.jobs.some((j) => j.state === 'done');
  }

  function download(job: Job): void {
    if (!job.result) return;
    saveBlob(job.result.blob, job.result.name);
    trackExport(job.result.target.format);
  }

  async function zipAll(): Promise<void> {
    const done = queue.jobs.filter((j): j is Job & { result: NonNullable<Job['result']> } => j.state === 'done' && !!j.result);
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
      saveBlob(new Blob([bytes as BlobPart], { type: 'application/zip' }), zipFileName(target));
      trackExport(target.format);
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
    // 목록이 비었으면 지금 고른 형식으로 시작한다(목록이 있으면 그 형식 — 바꾸려면 「다시 변환」)
    if (first) queue.target = selected();
    const running = queue.busy;
    queue.add(files);
    announce(running ? `파일 ${files.length}개를 더 넣었습니다.` : `파일 ${files.length}개를 변환합니다.`);
    if (first) results.scrollIntoView?.({ block: 'nearest' });
  }

  // ---- 사건
  const off = new AbortController();
  const on = <K extends keyof HTMLElementEventMap>(el: EventTarget, type: K, fn: (ev: HTMLElementEventMap[K]) => void) => el.addEventListener(type, fn as EventListener, { signal: off.signal });
  for (const r of radios) on(r, 'change', paintPicker);
  on(dxfVersion, 'change', paintPicker);
  on(rerun, 'click', () => {
    queue.rerun(selected());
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
    const r = radios.find((x) => x.checked) ?? radios[0];
    r?.closest('fieldset')?.scrollIntoView?.({ block: 'nearest' });
    r?.focus();
  });
  on(zip, 'click', () => void zipAll());
  on(clear, 'click', () => {
    queue.clear();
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
