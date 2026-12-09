/**
 * DWG 버전 변환 쪽(src/convert/rules.ts)의 규칙: 저장 형식 목록이 편집기 저장 목록·쪽 HTML과 같고, 저장·ZIP 이름, 빠짐 요약, 실패 안내가 편집기 열기와 같은 길이다.
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { openErrorInfo } from '../../src/app/openerror';
import { SAVE_TYPES } from '../../src/app/save';
import {
  BIG_FILE_BYTES,
  DEFAULT_DXF,
  DEFAULT_TARGET,
  DWG_TARGETS,
  DXF_TARGETS,
  appRootUrl,
  convertFailure,
  lossSummary,
  outputName,
  readFailure,
  sourceLabel,
  targetOf,
  zipEntryNames,
  zipFileName,
} from '../../src/convert/rules';

const { JSDOM } = createRequire(import.meta.url)('jsdom');
const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const page = new JSDOM(read('dwg-version-converter/index.html')).window.document as Document;

describe('저장 형식', () => {
  it('DWG·DXF 형식은 편집기 「다른 이름으로 저장」 목록(SAVE_TYPES)과 같은 값·형식·버전이고 DWG R2007은 없다', () => {
    const pick = (f: string) => SAVE_TYPES.filter((t) => t.format === f).map((t) => [t.value, t.format, t.version]);
    expect(DWG_TARGETS.map((t) => [t.value, t.format, t.version])).toEqual(pick('dwg'));
    expect(DXF_TARGETS.map((t) => [t.value, t.format, t.version])).toEqual(pick('dxf'));
    expect(DWG_TARGETS.some((t) => t.version === 'AC1021')).toBe(false);
    expect(targetOf(DEFAULT_TARGET)?.label).toBe('AutoCAD 2010 DWG');
    expect(targetOf(DEFAULT_DXF)?.label).toBe('AutoCAD 2018 DXF');
    expect(targetOf('dwg-AC1021')).toBeUndefined();
  });

  it('쪽 HTML의 고르기 단추·DXF 버전 칸이 형식 목록과 같다(처음 고른 것: AutoCAD 2010 DWG·AutoCAD 2018 DXF)', () => {
    const radios = [...page.querySelectorAll<HTMLInputElement>('input[name="target"]')];
    expect(radios.map((r) => r.value)).toEqual([...DWG_TARGETS.map((t) => t.value), 'dxf']);
    expect(radios.filter((r) => r.hasAttribute('checked')).map((r) => r.value)).toEqual([DEFAULT_TARGET]);
    // 카드 이름은 형식 이름 그대로
    expect(radios.slice(0, -1).map((r) => r.closest('label')!.querySelector('b')!.textContent)).toEqual(DWG_TARGETS.map((t) => t.label));
    const options = [...page.querySelectorAll<HTMLOptionElement>('#cv-dxf-version option')];
    expect(options.map((o) => [o.value, o.textContent])).toEqual(DXF_TARGETS.map((t) => [t.value, t.label]));
    expect(options.find((o) => o.hasAttribute('selected'))?.value).toBe(DEFAULT_DXF);
  });

  it('버전 표의 「저장」 줄은 저장할 수 있는 DWG 형식과 같고, R2007은 R2004로 저장한다고 적는다', () => {
    const rows = [...page.querySelectorAll('.cv-table tbody tr')].map((tr) => [tr.querySelector('th')!.textContent!, tr.querySelectorAll('td')[1]!.textContent!]);
    const saved = rows.filter(([, what]) => what === '열기·저장').map(([fmt]) => /\((AC\d+)\)/.exec(fmt)?.[1]);
    expect(saved).toEqual(DWG_TARGETS.map((t) => t.version));
    expect(rows.find(([fmt]) => fmt.includes('AC1021'))?.[1]).toBe('열기, R2004 형식으로 저장');
    // DXF 줄의 판 이름도 DXF 형식 목록과 같다(새 것부터 적은 목록을 거꾸로)
    const dxf = [...page.querySelectorAll('.cv-guide p')].map((p) => p.textContent!).find((t) => t.startsWith('DXF는 AutoCAD'))!;
    expect(dxf).toContain(DXF_TARGETS.map((t) => t.label.split(' ')[1]).reverse().join('·'));
  });

  it('큰 파일 기준은 편집기 열기(ui/shell.ts BIG_FILE_BYTES)와 같다', () => {
    expect(read('src/app/ui/shell.ts')).toContain('const BIG_FILE_BYTES = 100 * 1024 * 1024;');
    expect(BIG_FILE_BYTES).toBe(100 * 1024 * 1024);
  });
});

describe('이름', () => {
  it('저장 이름은 원래 이름에 형식 확장자(도면 확장자·끝 보이지 않는 글자만 뗀다)', () => {
    expect(outputName('평면도_A동.dwg', 'dwg')).toBe('평면도_A동.dwg');
    expect(outputName('입면도.DWG', 'dxf')).toBe('입면도.dxf');
    expect(outputName('상세도-03.dxf', 'dwg')).toBe('상세도-03.dwg');
    expect(outputName('a.b.dwt', 'dwg')).toBe('a.b.dwg');
    expect(outputName('끝.dwg​ ', 'dxf')).toBe('끝.dxf');
    expect(outputName('확장자없음', 'dwg')).toBe('확장자없음.dwg');
    expect(outputName('그림.png', 'dwg')).toBe('그림.png.dwg');
    expect(outputName('.dwg', 'dwg')).toBe('drawing.dwg');
  });

  it('ZIP 안 이름: 같은 이름(대소문자 무시)은 「이름(2)」·「이름(3)」, 경로 나눔·제어 글자는 「_」', () => {
    expect(zipEntryNames(['a.dwg', 'b.dwg', 'A.dwg', 'a.dwg', 'a(2).dwg'])).toEqual(['a.dwg', 'b.dwg', 'A(2).dwg', 'a(3).dwg', 'a(2)(2).dwg']);
    expect(zipEntryNames(['x/y.dwg', 'x\\y.dwg', 'c\u0001.dwg'])).toEqual(['x_y.dwg', 'x_y(2).dwg', 'c_.dwg']);
    expect(zipEntryNames(['noext', 'noext'])).toEqual(['noext', 'noext(2)']);
    expect(zipFileName(targetOf('dwg-AC1024')!)).toBe('AutoCAD-2010-DWG.zip');
    expect(zipFileName(targetOf('dxf-AC1009')!)).toBe('AutoCAD-R12-DXF.zip');
  });

  it('읽은 파일의 형식 이름', () => {
    expect(sourceLabel('dwg', 'AC1032')).toBe('AutoCAD 2018 DWG');
    expect(sourceLabel('dxf', 'AC1009')).toBe('AutoCAD R12 DXF');
    expect(sourceLabel('dwg', 'AC1006')).toBe('DWG AC1006');
    // 파일 판 글이 Object.prototype 이름이어도 함수 글이 되지 않는다(458차)
    expect(sourceLabel('dwg', 'constructor')).toBe('DWG constructor');
  });

  it('앱 뿌리 주소(글꼴·편집기): 도구 쪽 경로 앞까지, 언어 쪽·인자·조각을 지난다', () => {
    expect(appRootUrl('https://gyutae-kim.github.io/opencad-dwgdxf/dwg-version-converter/')).toBe('https://gyutae-kim.github.io/opencad-dwgdxf/');
    expect(appRootUrl('https://gyutae-kim.github.io/opencad-dwgdxf/dwg-version-converter/en/?x=1#y')).toBe('https://gyutae-kim.github.io/opencad-dwgdxf/');
    expect(appRootUrl('http://127.0.0.1:5173/dwg-version-converter/index.html')).toBe('http://127.0.0.1:5173/');
    expect(appRootUrl('https://example.test/tools/convert/')).toBe('https://example.test/tools/');
  });
});

describe('결과 요약과 실패', () => {
  it('빠짐·바뀜 수는 편집기 저장 전 확인 목록(saveLosses)의 개수를 나눠 더한다 — 2D에 보이지 않는 객체(재질 등)는 셈 밖', () => {
    const s = lossSummary([
      { code: 'dwg.write_entity_dropped', message: '빠짐', detail: { types: { MULTILEADER: 2, ACAD_TABLE: 1 } } },
      { code: 'entity.mleader_exploded', message: '바뀜', count: 4 },
      { code: 'dwg.write_object_dropped', message: '객체', detail: { types: { MATERIAL: 5 } } },
      { code: 'font.unavailable', message: '참고' },
    ]);
    expect([s.dropped, s.converted, s.losses.length]).toEqual([3, 4, 2]);
    expect(lossSummary([])).toEqual({ losses: [], dropped: 0, converted: 0 });
  });

  it('읽기 오류는 편집기 열기 실패와 같은 안내, 내부 오류의 날 글은 안내 문장 밖에, 쓰기 오류는 따로', () => {
    const bad = convertFailure('file.unrecognized', '');
    expect(bad.info).toEqual(openErrorInfo('file.unrecognized'));
    expect([bad.kind, bad.opened, bad.detail]).toEqual(['unsupported', false, '']);
    expect(convertFailure('file.empty', '').kind).toBe('empty');
    expect(convertFailure('dwg.encrypted', '').kind).toBe('unsupported');
    expect(convertFailure('dwg.corrupt', '').kind).toBe('parse_error');
    const internal = convertFailure('internal', 'Cannot read properties of undefined');
    expect(internal.info.message).toBe('파일을 열지 못했습니다.');
    expect(internal.info.hint).toBe(openErrorInfo('internal').hint);
    expect(internal.detail).toBe('Cannot read properties of undefined');
    // 내부 꼴 글은 날 글로 보이지 않는다(467차)
    expect(convertFailure('internal', '[object Object]').detail).toBe('');
    expect(convertFailure('memory', '').info).toEqual(openErrorInfo('memory'));
    expect(convertFailure('worker_load', '').info).toEqual(openErrorInfo('worker_load'));
    const write = convertFailure('write', 'boom');
    expect([write.info.code, write.opened, write.detail]).toEqual(['write', true, 'boom']);
  });

  it('바이트를 읽지 못함: 큰 파일은 메모리 탓, 없어진 파일·작은 파일은 위치 확인(편집기 열기와 같은 나눔)', () => {
    expect(readFailure(new Error('x'), BIG_FILE_BYTES + 1).info.code).toBe('memory');
    expect(readFailure(new DOMException('gone', 'NotFoundError'), BIG_FILE_BYTES + 1).info.code).toBe('read');
    expect(readFailure(new Error('x'), 10)).toMatchObject({ info: openErrorInfo('read'), kind: 'read_error', opened: false });
  });
});
