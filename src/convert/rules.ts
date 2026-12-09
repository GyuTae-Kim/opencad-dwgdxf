/**
 * DWG 버전 변환 쪽(dwg-version-converter/)의 저장 형식·이름·결과 요약 — 화면 없이 시험하는 순수 함수.
 *
 * - 형식 목록은 편집기 「다른 이름으로 저장」 목록(app/save.ts SAVE_TYPES)과 같은 형식·버전이다. DWG R2007(AC1021)은 쓰지 않는다 —
 *   R2007 도면도 R2004로 저장한다(save.ts sameFormat). 저장 모듈은 편집기 조각을 끌어와 여기서 가져오지 않고, 시험이 두 목록을 견준다.
 * - 저장 이름은 원래 이름에 고른 형식의 확장자(.dwg·.dxf). ZIP 안에서는 같은 이름(대소문자 무시)을 「이름(2).확장자」로 나눈다
 *   (전송 패키지 edit/transmit/plan.ts와 같은 꼴).
 * - 빠지거나 바뀌는 것은 편집기 저장 전 확인과 같은 목록(app/saveloss.ts saveLosses).
 */
import type { ReadWarning } from '../core/model';
import { isInnerText } from '../app/filetext';
import { type OpenErrorInfo, openErrorInfo } from '../app/openerror';
import { type SaveLoss, saveLosses } from '../app/saveloss';
import type { SaveFormat } from '../worker/protocol';

export interface ConvertTarget {
  /** 고르기 값(SAVE_TYPES의 value와 같다 — 쪽의 고르기 단추 값) */
  value: string;
  format: SaveFormat;
  version: string;
  /** 보이는 이름 — 제품·형식 이름이라 옮기지 않는다 */
  label: string;
}

const target = (format: SaveFormat, version: string, release: string): ConvertTarget => ({ value: `${format}-${version}`, format, version, label: `AutoCAD ${release} ${format.toUpperCase()}` });

/** DWG 저장 형식(새 것부터) — 쪽의 카드 다섯 */
export const DWG_TARGETS: readonly ConvertTarget[] = [target('dwg', 'AC1032', '2018'), target('dwg', 'AC1027', '2013'), target('dwg', 'AC1024', '2010'), target('dwg', 'AC1018', '2004'), target('dwg', 'AC1015', '2000')];
/** DXF 저장 형식(새 것부터) — DXF 카드의 버전 고르기 */
export const DXF_TARGETS: readonly ConvertTarget[] = [
  target('dxf', 'AC1032', '2018'),
  target('dxf', 'AC1027', '2013'),
  target('dxf', 'AC1024', '2010'),
  target('dxf', 'AC1021', '2007'),
  target('dxf', 'AC1018', '2004'),
  target('dxf', 'AC1015', '2000'),
  target('dxf', 'AC1009', 'R12'),
];
/** 처음 고른 형식: AutoCAD 2010 DWG(2010~2012가 열고, 2013 이후 새 객체만 빠진다) */
export const DEFAULT_TARGET = 'dwg-AC1024';
/** DXF 카드를 고르면 처음 보이는 버전(편집기 저장 형식 목록의 첫 DXF와 같다) */
export const DEFAULT_DXF = 'dxf-AC1032';

/** 고르기 값의 형식(없으면 undefined) */
export function targetOf(value: string): ConvertTarget | undefined {
  return DWG_TARGETS.find((t) => t.value === value) ?? DXF_TARGETS.find((t) => t.value === value);
}

// 열쇠는 파일의 $ACADVER 글 — Object.prototype 이름이 함수 글로 보이지 않게(458차)
const RELEASE: Record<string, string> = Object.assign(Object.create(null), {
  AC1009: 'R12',
  AC1012: 'R13',
  AC1014: 'R14',
  AC1015: '2000',
  AC1018: '2004',
  AC1021: '2007',
  AC1024: '2010',
  AC1027: '2013',
  AC1032: '2018',
});

/** 읽은 파일의 형식 이름(AutoCAD 2018 DWG). 표에 없는 옛 판은 판 글 그대로(DWG AC1006) */
export function sourceLabel(format: SaveFormat, version: string): string {
  const release = RELEASE[version];
  return release ? `AutoCAD ${release} ${format.toUpperCase()}` : `${format.toUpperCase()} ${version}`;
}

/** 도면 확장자(끝 빈칸·보이지 않는 글자까지 — 판정 이름 filetext.ts kindName과 같은 글자) */
const DRAWING_EXT = /\.(?:dwg|dxf|dwt|dws)[\s­؜᠎​-‏‪-‮⁠-⁩﻿]*$/i;

/** 저장 이름: 원래 이름에서 도면 확장자를 떼고 고른 형식의 확장자를 붙인다(다른 글은 그대로 — PDF 변환 쪽은 .pdf) */
export function outputName(name: string, format: SaveFormat | 'pdf'): string {
  const base = name.replace(DRAWING_EXT, '');
  return `${base || 'drawing'}.${format}`;
}

/**
 * ZIP 안 이름: 경로 나눔(/ \)과 제어 글자는 「_」로(폴더가 생기지 않게 — zip.ts zipName은 /로 폴더를 만든다), 같은 이름(대소문자 무시 — Windows·macOS
 * 기본 파일 시스템)은 둘째부터 「이름(2).확장자」
 */
export function zipEntryNames(names: readonly string[]): string[] {
  const taken = new Set<string>();
  return names.map((name) => {
    const safe = name.replace(/[\\/\u0000-\u001f\u007f]/g, '_') || 'drawing';
    const dot = safe.lastIndexOf('.');
    const stem = dot > 0 ? safe.slice(0, dot) : safe;
    const ext = dot > 0 ? safe.slice(dot) : '';
    let out = safe;
    for (let i = 2; taken.has(out.toLowerCase()); i++) out = `${stem}(${i})${ext}`;
    taken.add(out.toLowerCase());
    return out;
  });
}

/** 「모두 ZIP으로 받기」 파일 이름(AutoCAD-2010-DWG.zip) */
export function zipFileName(t: ConvertTarget): string {
  return `${t.label.replace(/\s+/g, '-')}.zip`;
}

export interface LossSummary {
  losses: SaveLoss[];
  /** 빠진 객체 수 */
  dropped: number;
  /** 남았지만 모양이 바뀐 객체 수 */
  converted: number;
}

/** 쓰기 경고 → 빠짐·바뀜 목록과 수(편집기 저장 전 확인과 같은 목록) */
export function lossSummary(warnings: readonly ReadWarning[]): LossSummary {
  const losses = saveLosses(warnings);
  let dropped = 0;
  let converted = 0;
  for (const l of losses) {
    if (l.converted) converted += l.count;
    else dropped += l.count;
  }
  return { losses, dropped, converted };
}

/** 방문 통계의 열기 오류 갈래(opencad-site-kit/analytics OpenError — 편집기 열기 app.ts openFile과 같은 나눔) */
export type FailureKind = 'empty' | 'unsupported' | 'parse_error' | 'read_error';

export interface Failure {
  /** 무엇이 문제인지와 할 일(사전에 있는 원문) */
  info: OpenErrorInfo;
  /** 엔진이 보낸 날 글(영어 예외 글 — 화면에 lang="en"으로 따로). 없으면 빈 글 */
  detail: string;
  /** 읽기는 됐다(쓰기에서 멈춤) — 방문 통계에는 열기 성공 */
  opened: boolean;
  kind: FailureKind;
}

/** 이 형식으로 쓰지 못했을 때의 안내(읽기 오류와 다른 할 일) */
const WRITE_FAILED: OpenErrorInfo = {
  code: 'write',
  message: '이 형식으로 저장하지 못했습니다.',
  hint: '다른 형식을 고르거나 도면 편집기에서 열어 확인하십시오. 그래도 안 되면 GitHub 이슈로 알려 주십시오.',
};

/**
 * 변환 실패(엔진 오류 코드와 글) → 안내. 읽기 오류는 편집기 열기 실패와 같은 글(app/openerror.ts), 쓰기 오류는 WRITE_FAILED.
 * 엔진 내부 오류의 날 글은 안내 문장에 끼우지 않고 따로 둔다(사전 문장 그대로 다른 언어로 옮겨지게)
 */
export function convertFailure(code: string, message: string): Failure {
  // 내부 꼴 글(빈 글·undefined·[object Object] — 467차)은 날 글로 보이지 않는다
  const raw = isInnerText(message) ? '' : message.trim();
  if (code === 'write') return { info: WRITE_FAILED, detail: raw, opened: true, kind: 'parse_error' };
  const info = openErrorInfo(code, message);
  if (info.code === 'internal') return { info: { ...info, message: '파일을 열지 못했습니다.' }, detail: raw, opened: false, kind: 'parse_error' };
  const kind: FailureKind = info.code === 'file.empty' ? 'empty' : info.code === 'file.unrecognized' || info.code === 'dwg.unsupported_version' || info.code === 'dwg.encrypted' ? 'unsupported' : 'parse_error';
  return { info, detail: '', opened: false, kind };
}

/** 열기와 같은 큰 파일 기준(ui/shell.ts BIG_FILE_BYTES — 시험이 견준다): 넘으면 미리 알리고, 읽지 못하면 메모리 탓으로 본다 */
export const BIG_FILE_BYTES = 100 * 1024 * 1024;

/** 파일 바이트를 읽지 못했을 때(옮김·지움·메모리) — 편집기 열기(shell.ts openFiles)와 같은 나눔 */
export function readFailure(e: unknown, size: number): Failure {
  const gone = typeof DOMException !== 'undefined' && e instanceof DOMException && e.name === 'NotFoundError';
  return { info: openErrorInfo(size > BIG_FILE_BYTES && !gone ? 'memory' : 'read'), detail: '', opened: false, kind: 'read_error' };
}

/**
 * 앱 뿌리 주소(글꼴 fonts/·편집기 쪽이 있는 곳): 도구 쪽은 앱 뿌리 아래 dwg-version-converter/·dwg-pdf-converter/(다른 언어는 그 아래 en/ 등)에 있다.
 * 그 경로가 없는 주소(다른 곳에 옮겨 띄움)는 한 단계 위
 */
export function appRootUrl(href: string, page = 'dwg-version-converter/'): string {
  const url = new URL(href);
  const at = url.pathname.lastIndexOf(`/${page}`);
  url.pathname = at >= 0 ? url.pathname.slice(0, at + 1) : new URL('../', url).pathname;
  url.search = '';
  url.hash = '';
  return url.href;
}
