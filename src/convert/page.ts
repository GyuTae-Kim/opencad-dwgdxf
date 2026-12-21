/**
 * DWG 버전 변환 쪽 화면: dwg-version-converter/index.html의 정적 틀에 공통 몸(tool.ts — 파일 넣기·차례·결과 목록·ZIP·알림)을 붙인다.
 * 이 쪽 것: 형식 고르기(name=target 다섯 DWG와 DXF — DXF를 고르면 버전 고르기 칸), 결과 줄의 「읽은 형식 → 저장 형식 · 크기」, 빠지거나 바뀐 객체의 접히는 목록.
 */
import { saveLossParts } from '../app/saveloss';
import { formatBytes, h } from '../app/ui/dom';
import { type ConvertEngine, ConvertQueue, type JobResult } from './queue';
import { type ConvertTarget, DEFAULT_TARGET, targetOf, zipFileName } from './rules';
import { type FileTool, mountFileTool, need } from './tool';

export type ConverterPage = FileTool<ConvertTarget, JobResult>;

const PAGE = 'dwg-version-converter';

function lossDetails(r: JobResult): HTMLElement | null {
  const losses = r.losses;
  if (!losses.losses.length) return null;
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
      ...losses.losses.map((l) => h('li', {}, ...saveLossParts(l).map((x) => h('span', x.keep ? { translate: 'no' } : {}, x.text)))),
    ),
  );
}

export function mountConverter(root: HTMLElement, engine: ConvertEngine): ConverterPage {
  const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="target"]')];
  const dxfBox = need<HTMLElement>(root, '#cv-dxf', PAGE);
  const dxfVersion = need<HTMLSelectElement>(root, '#cv-dxf-version', PAGE);

  /** 지금 고른 형식 */
  const selected = (): ConvertTarget => {
    const v = radios.find((r) => r.checked)?.value ?? DEFAULT_TARGET;
    return targetOf(v === 'dxf' ? dxfVersion.value : v) ?? targetOf(DEFAULT_TARGET)!;
  };

  let queue: ConvertQueue | undefined;
  return mountFileTool<ConvertTarget, JobResult>(root, {
    page: PAGE,
    queue: (hooks) => (queue = new ConvertQueue(engine, selected(), hooks)),
    selected,
    same: (a, b) => a.value === b.value,
    inputs: [...radios, dxfVersion],
    picked: () => {
      dxfBox.hidden = radios.find((r) => r.checked)?.value !== 'dxf';
    },
    title: (t) => [`${t.label}로 변환`],
    meta: (r) => `${r.source} → ${r.target.label} · ${formatBytes(r.blob.size)}`,
    extra: (r) => [lossDetails(r)],
    zipName: zipFileName,
    format: (t) => t.format,
    // 워커를 끄면 보관한 SHX 글꼴을 다음 파일 앞에 다시 넣는다(732차 — queue.ts)
    abort: () => queue?.cancel(),
  });
}
