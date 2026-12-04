/**
 * 도면을 열지 못했을 때의 안내(순수 함수): 무엇이 문제인지(message)와 무엇을 하면 되는지(hint).
 * code는 해석 엔진의 오류 코드(core/errors.ts의 CadErrorCode)나 앱이 붙인 코드(memory·read·worker·worker_load·interrupted·internal)다.
 * 문구는 사전(site/locales)에 그대로 있는 문장이어야 다른 언어에서도 옮겨진다 — 그래서 이름·문제·할 일을 " — "와 줄바꿈으로 나눠 잇는다.
 */
import { errorMessage, type CadErrorCode } from '../core/errors';
import { errText, isInnerText, rawMark } from './filetext';

export interface OpenErrorInfo {
  code: string;
  message: string;
  hint: string;
}

const ENGINE_CODES = new Set<string>(['file.empty', 'file.unrecognized', 'file.too_large', 'dxf.invalid', 'dwg.unsupported_version', 'dwg.corrupt', 'dwg.encrypted']);

const HINTS: Record<string, string> = {
  'file.empty': '내려받기나 복사가 끝까지 되었는지 확인한 뒤 다시 여십시오.',
  'file.unrecognized': 'DWG·DXF 도면만 열 수 있습니다. 확장자만 바꾼 파일은 열리지 않으며, SKP·STEP·NC 파일은 OpenCAD의 다른 도구로 여십시오.',
  'file.too_large': '쓰지 않는 블록·도면층을 지우거나(PURGE) 도면을 나눠 저장한 뒤 다시 여십시오.',
  'dxf.invalid': '저장하다 끊긴 파일일 수 있습니다. 원래 프로그램에서 DXF나 DWG로 다시 저장한 뒤 여십시오.',
  'dwg.unsupported_version': 'DWG는 R2.6~R2018 형식을 엽니다(AutoCAD 2018 이후 버전도 이 형식으로 저장합니다). 원래 프로그램에서 R2018 이하 DWG나 DXF로 다시 저장한 뒤 여십시오.',
  'dwg.corrupt': '원래 프로그램의 복구(RECOVER) 기능으로 고쳐 다시 저장하거나 DXF로 저장한 뒤 여십시오.',
  'dwg.encrypted': '원래 프로그램에서 암호를 해제하고 다시 저장한 뒤 여십시오.',
  worker: '파일이 너무 크거나 기기 메모리가 모자랄 수 있습니다. 다른 탭을 닫고 다시 열거나 컴퓨터에서 여십시오.',
  memory: '파일이 너무 크거나 기기 메모리가 모자랄 수 있습니다. 다른 탭을 닫고 다시 열거나 컴퓨터에서 여십시오.',
  worker_load: '인터넷 연결을 확인한 뒤 페이지를 새로 고치십시오.',
  interrupted: '메모리가 모자라 탭이 꺼졌을 수 있습니다. 다른 탭과 프로그램을 닫고 다시 열거나, 메모리가 더 많은 컴퓨터에서 여십시오.',
  read: '파일을 다른 곳으로 옮기거나 지우지 않았는지 확인한 뒤 다시 고르십시오.',
  internal: '원래 프로그램에서 DXF로 다시 저장해 여십시오. 그래도 열리지 않으면 GitHub 이슈로 알려 주십시오.',
};

/**
 * 기기 메모리가 모자라거나 엔진 크기 한도를 넘은 실패(381차): V8 「Array buffer allocation failed」, 「out of memory」(Firefox·복제 실패
 * 「Data cannot be cloned, out of memory.」), 글 길이(Invalid string length)·Map/Set 크기(maximum size exceeded) 넘침.
 * 음수·쓰레기 길이(「Invalid array length」·「Invalid typed array length: -1」)와 호출 쌓기 넘침(깊은 블록 중첩·자기 참조)은 파일 구조 탓이라 넣지 않는다 —
 * 전에는 앞 둘을 메모리로 보아 망가진 DXF를 「메모리가 모자라」로 알렸다(DWG 읽기는 이미 손상으로 — io/dwg/index.ts)
 */
const MEMORY = /allocation failed|out of memory|invalid string length|maximum size exceeded/i;

/** 메모리 실패의 안내 글(이미 있는 원문 — 사전에 통째로 있어 다섯 언어로 옮겨진다; 열기·명령·저장·내보내기가 같은 글) */
export const MEMORY_TEXT = HINTS.memory!;

/** 메모리 실패인가(엔진 클라이언트가 code 'memory'로 바꿔 보낸 것 포함) */
export function isMemoryFailure(e: unknown): boolean {
  if (typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'memory') return true;
  return MEMORY.test(e instanceof Error ? e.message : typeof e === 'string' ? e : '');
}

/**
 * 나눠 받는 조각을 받지 못한 실패(412차 — 새 판 배포 뒤 열어 둔 옛 탭: 바뀐 조각의 옛 이름은 서버에서 지워져 404, 또는 인터넷 끊김). 동적 import 거절 글은
 * 브라우저마다 다르다: Chrome 「Failed to fetch dynamically imported module: …」, Firefox 「error loading dynamically imported module: …」,
 * Safari 「Importing a module script failed.」, vite 미리 받기 「Unable to preload CSS for …」. pdf.js가 워커 조각을 받지 못하면 이 글을
 * 「Setting up fake worker failed: "…"」에 싸서 던지고, 엔진 워커 안 가져오기(DXF 쓰기)는 워커 오류 글로 온다 — 그래서 글 안 어디든 찾는다.
 * 엔진 워커 스크립트를 받지 못한 것(engine.ts worker_load)도 같은 안내다
 */
const CHUNK = /dynamically imported module|importing a module script failed|unable to preload css/i;

/** 조각 받기 실패의 안내 글(이미 있는 원문 — 사전에 통째로 있어 다섯 언어로 옮겨진다; 명령·저장·PDF·언어 메뉴가 같은 글) */
export const CHUNK_TEXT = HINTS.worker_load!;

/** 나눠 받는 조각·엔진 워커 스크립트를 받지 못한 실패인가 */
export function isChunkFailure(e: unknown): boolean {
  if (typeof e === 'object' && e !== null && (e as { code?: unknown }).code === 'worker_load') return true;
  return CHUNK.test(e instanceof Error ? e.message : typeof e === 'string' ? e : '');
}

/**
 * 실패를 알릴 한 줄: 메모리 실패·조각 받기 실패면 안내 글 한 줄(영어 원문 「Array buffer allocation failed」·「Failed to fetch dynamically imported
 * module」 대신 — 틀 「오류: {0}」 안에 넣으면 번역층이 잡은 값을 옮기지 않아 다른 언어에서 한국어가 남는다), 아니면 line(오류 글)
 */
export function failureLine(e: unknown, line: (message: string) => string): string {
  return isMemoryFailure(e) ? MEMORY_TEXT : isChunkFailure(e) ? CHUNK_TEXT : line(errText(e));
}

/** 오류 코드와 엔진이 보낸 문구로 안내를 만든다 */
export function openErrorInfo(code: string, detail = ''): OpenErrorInfo {
  if (ENGINE_CODES.has(code)) return { code, message: errorMessage(code as CadErrorCode), hint: HINTS[code]! };
  if (code === 'worker') return { code, message: '도면을 읽던 작업이 멈췄습니다.', hint: HINTS.worker! };
  if (code === 'read') return { code, message: '파일을 읽지 못했습니다.', hint: HINTS.read! };
  if (code === 'worker_load') return { code, message: '도면 처리 모듈을 불러오지 못했습니다.', hint: HINTS.worker_load! };
  // 여는 동안 페이지가 닫혔다(openmarker.ts — 탭이 메모리 부족으로 꺼졌거나 사용자가 닫았다)
  if (code === 'interrupted') return { code, message: '지난번에 이 도면을 여는 동안 페이지가 닫혔습니다.', hint: HINTS.interrupted! };
  // 메모리 할당 실패(아주 큰 파일)는 엔진 안에서 잡혀 일반 오류로 온다
  if (code === 'memory' || MEMORY.test(detail)) return { code: 'memory', message: '메모리가 모자라 도면을 열지 못했습니다.', hint: HINTS.memory! };
  // 엔진이 보낸 날 글(영어 예외 글)은 rawMark로 — 화면에서 lang="en" 마디(447차 — WCAG 3.1.2). 내부 꼴(「[object Object]」·「undefined」·이름만 — 467차)은
  // 까닭 없이 이미 있는 원문 한 문장(번역층이 통째로 옮긴다)
  return { code: 'internal', message: !isInnerText(detail) ? `파일을 열지 못했습니다: ${rawMark(detail)}` : '파일을 열지 못했습니다.', hint: HINTS.internal! };
}

/** 알림·명령행에 쓸 한 덩어리 글(이름 — 문제, 다음 줄에 할 일) */
export function openErrorText(name: string, info: OpenErrorInfo): string {
  return `${name} — ${info.message}\n${info.hint}`;
}
