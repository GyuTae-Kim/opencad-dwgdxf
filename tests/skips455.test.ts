/**
 * 455차 (B) CI: 건너뛰는 시험 감사(NC 333·STEP 344·SKP 347차와 같은 주제). 표는 docs/CHANGELOG.md 455차 절.
 * CI가 초록인데 실제로는 돌지 않은 시험이 없는지 tests/ 글로 본다(읽기만 — 저부하):
 *  가) only·skip·todo·fails 표시 0, 조건 건너뛰기(skipIf·runIf)는 파일마다 표의 줄 수와 같다(새 조건은 까닭과 함께 표에)
 *  나) 조건이 거짓이면 조용히 통과하는 갈래(평범한 시험 몸 안 「표본이 없으면 return」 — CI 셈에서 통과로 잡힘) 0,
 *      바깥 describe가 같은 표본 조건으로 이미 건너뛰는 자리(로컬에 표본 일부만 있을 때만 닿음)만 표에
 *  다) 표본이 없으면 시험이 아예 생기지 않는 「skipIf(!목록.length).each(목록)」(빈 목록 — 셈에도 안 잡힘) 0
 *  라) 시험 이름 없는 시험 파일·단언 없는 시험 파일 0, 시험 꼴 파일은 모두 vite include 꼴, vite 설정에 allowOnly 없음
 *      (vitest 4 기본이 CI에서 끔 — CI에서 only가 남으면 실패)
 * 454차 실행(47289384137) 조각 일곱 합: 파일 745(통과 732·건너뜀 13) = 추적 시험 파일 745, 시험 6,175(통과 5,956·건너뜀 219·todo 0).
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SELF = 'tests/skips455.test.ts';
const rel = (f: string): string => relative(ROOT, f).split('\\').join('/');
const walk = (d: string): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const ALL = walk(join(ROOT, 'tests')).map(rel).sort();
const TESTS = ALL.filter((f) => f.endsWith('.test.ts') && f !== SELF);
const text = new Map(TESTS.map((f) => [f, readFileSync(join(ROOT, f), 'utf8')] as const));
const lines = (f: string): string[] => text.get(f)!.split('\n');

const T = '저장소 밖 표본(CAD_FIXTURES — 없으면 .runtime/no-cad-fixtures)';
const PY = '파이썬 ezdxf(CAD_PYTHON)';
const ENG = 'DWG 엔진 오라클(CAD_DWG_ORACLE)';
const ORA = '엔진이 만든 기준 DXF(.runtime/oracle-dxf)';
const LIST = '표본 목록 빔';
const LOCAL = '이 컴퓨터의 AutoCAD 플롯 스타일 파일(CTB·STB)';
const ENV = '환경 변수(PERF·INP411_BIG)';
const OS = '플랫폼(win32)';
const UPD = '사전 자료 다시 뽑기(npm run update:commands — 평소엔 자료가 등록 목록보다 늦어도 DWG 차수 PR을 막지 않게)';
/** 조건 건너뛰기 줄이 있는 시험 파일: [줄 수, 조건 갈래] — CI(리눅스·표본·파이썬·엔진 없음)에서는 플랫폼 줄만 돈다 */
const COND: Readonly<Record<string, readonly [number, string]>> = {
  'tests/annoscale/fixtures.test.ts': [4, `${T}·${PY}`],
  'tests/annoscale/records.test.ts': [1, T],
  'tests/assocnet/array.test.ts': [1, PY],
  'tests/assocnet/cwrite.test.ts': [1, PY],
  'tests/commands/data.test.ts': [2, UPD],
  'tests/dim/dimlinrot27.test.ts': [1, PY],
  'tests/dim/dimordrot26.test.ts': [1, PY],
  'tests/dim/ezdxf.test.ts': [1, PY],
  'tests/dim/oracle.test.ts': [1, LIST],
  'tests/dwg/acis-wires.test.ts': [2, T],
  'tests/dwg/deep.test.ts': [1, `${T}·${ENG}`],
  'tests/dwg/dimmeasure136.test.ts': [1, T],
  'tests/dwg/dynblock.test.ts': [5, `${T}·${ENG}`],
  'tests/dwg/ole2frame.test.ts': [1, T],
  'tests/dwg/oracle.test.ts': [1, `${T}·${PY}·${ENG}`],
  'tests/dwg/rawtags.test.ts': [3, `${T}·${ENG}`],
  'tests/dwg/robust.test.ts': [1, T],
  'tests/dwg/roundtrip137.test.ts': [1, T],
  'tests/dwg/roundtrip138.test.ts': [1, T],
  'tests/dwg/roundtrip139.test.ts': [1, T],
  'tests/dwg/roundtrip140.test.ts': [1, T],
  'tests/dwg/roundtrip141.test.ts': [2, T],
  'tests/dwg/roundtrip142.test.ts': [2, T],
  'tests/dwg/roundtrip143.test.ts': [2, T],
  'tests/dwg/saveloss.test.ts': [5, T],
  'tests/dwg/spline-fit.test.ts': [1, T],
  'tests/dwg/table.test.ts': [4, `${T}·${ENG}`],
  'tests/dwg/writer-oracle.test.ts': [1, `${PY}·${ENG}`],
  'tests/dwg/writer.test.ts': [3, `${LIST}·${T}(455차: 조용히 통과하던 원본 본문 시험을 skipIf로)`],
  'tests/dwg/xref-block.test.ts': [1, T],
  'tests/dxf/dimmeasure138.test.ts': [1, T],
  'tests/dxf/fields.test.ts': [1, PY],
  'tests/dxf/oracle.test.ts': [1, `${PY}·${LIST}`],
  'tests/dxf/writer.dwg.test.ts': [2, `${LIST}·${PY}`],
  'tests/dxf/writer.ezdxf.test.ts': [1, `${PY}·${LIST}`],
  'tests/dxf/writer.newdoc.test.ts': [1, PY],
  'tests/dxf/writer.roundtrip.test.ts': [1, LIST],
  'tests/dxf/writer.table.test.ts': [3, `${PY}·${T}`],
  'tests/dynblock/dynblock.test.ts': [2, T],
  'tests/edit/draworder.test.ts': [1, T],
  'tests/filecmds/pia.test.ts': [1, LOCAL],
  'tests/hatch/create.test.ts': [1, ORA],
  'tests/hatch/patterns.test.ts': [1, ORA],
  'tests/layerfilter/oracle.test.ts': [1, PY],
  'tests/layerfilter/store.test.ts': [1, T],
  'tests/layerstate/las.test.ts': [1, T],
  'tests/layerstate/oracle.test.ts': [2, `${PY}·${T}`],
  'tests/layerstate/record.test.ts': [5, `${T}(455차: 빈 표본 each는 자리 행으로)`],
  'tests/layertools/fixtures.test.ts': [2, `${LIST}·${T}`],
  'tests/layertools/oracle.test.ts': [1, PY],
  'tests/oracle/settings.test.ts': [1, OS],
  'tests/perf/scene.test.ts': [2, ENV],
  'tests/perf/tokenizer.test.ts': [1, LIST],
  'tests/polish/iso-vport.test.ts': [1, PY],
  'tests/refedit/transmit.test.ts': [1, PY],
  'tests/render/ctb.test.ts': [1, LOCAL],
  'tests/render/stb.test.ts': [1, LOCAL],
  'tests/render/vp-overrides.test.ts': [2, T],
  'tests/sweep/sweep.test.ts': [1, PY],
  'tests/text/gdt-vertical.test.ts': [1, T],
  'tests/ui/inp411.test.ts': [1, ENV],
};
/** 시험 몸 안 「없으면 return」(조건이 거짓이면 단언 없이 통과) */
const SILENT = /if \(!(?:existsSync\(.*?\)|fixture\(.*?\)|dxf|p|path|sample)\)\s*return;/;
/** 남겨 둔 자리: 바깥 describe.skipIf가 같은 표본·도구 조건으로 CI에서 이미 건너뜀 */
const SILENT_OK: Readonly<Record<string, string>> = {
  'tests/annoscale/fixtures.test.ts': 'describe가 Annotation 표본으로 건너뜀 — 둘째 표본(Structural)만 없을 때(로컬)',
  'tests/render/vp-overrides.test.ts': 'describe가 첫 표본으로 건너뜀 — 나머지 표본만 없을 때(로컬)',
  'tests/dwg/oracle.test.ts': 'describe가 표본·파이썬·엔진으로 건너뜀 — 기준 DXF를 못 만든 표본(로컬)',
  'tests/dwg/deep.test.ts': 'describe가 표본·엔진으로 건너뜀 — 기준 DXF를 못 만든 표본(로컬)',
};

describe('455차 (B) 건너뛰는 시험', () => {
  it('가) only·skip·todo·fails 표시 0, 조건 건너뛰기 줄은 파일마다 표와 같다', () => {
    const fails: string[] = [];
    const got: Record<string, number> = {};
    for (const f of TESTS)
      lines(f).forEach((l, i) => {
        if (/\.(?:only|skip|todo|fails)\(/.test(l)) fails.push(`${f}:${i + 1} 표시 — ${l.trim().slice(0, 120)}`);
        if (/\.(?:skipIf|runIf)\(/.test(l)) got[f] = (got[f] ?? 0) + 1;
      });
    for (const [f, n] of Object.entries(got)) if (COND[f]?.[0] !== n) fails.push(`${f}: 조건 건너뛰기 ${n}줄 — 표 ${COND[f]?.[0] ?? '없음'}(새 조건은 까닭과 함께 표에)`);
    for (const f of Object.keys(COND)) if (!got[f]) fails.push(`표의 ${f}에 조건 건너뛰기가 없음 — 표에서 뺀다`);
    const sum = Object.values(got).reduce((a, b) => a + b, 0);
    expect(fails, `어긴 것 ${fails.length}(조건 줄 ${sum}·파일 ${Object.keys(got).length})\n${fails.join('\n')}`).toEqual([]);
  });

  it('나) 조건이 거짓이면 조용히 통과하는 시험 몸 0 — 바깥 describe가 같은 조건으로 건너뛰는 자리만 표에', () => {
    const fails: string[] = [];
    const found = new Set<string>();
    for (const f of TESTS)
      lines(f).forEach((l, i) => {
        if (!SILENT.test(l)) return;
        found.add(f);
        if (!SILENT_OK[f]) fails.push(`${f}:${i + 1} 「없으면 return」 — CI에서 단언 없이 통과로 셈: it.skipIf(조건)으로 떼어 건너뜀에 드러낸다`);
      });
    for (const f of Object.keys(SILENT_OK)) {
      if (!found.has(f)) fails.push(`표의 ${f}에 그 자리가 없음 — 표에서 뺀다`);
      if (!/describe\.skipIf\(/.test(text.get(f) ?? '')) fails.push(`${f}: 바깥 describe.skipIf가 없음`);
    }
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });

  it('다) 빈 표본 목록이면 시험이 생기지 않는 skipIf(…).each 꼴 0(셈에도 안 잡힘 — 자리 행으로 건너뜀에 드러낸다)', () => {
    const fails: string[] = [];
    for (const f of TESTS)
      lines(f).forEach((l, i) => {
        if (/skipIf\(!(\w+)\.length\)\.each\(\1\)/.test(l)) fails.push(`${f}:${i + 1} ${l.trim().slice(0, 120)}`);
      });
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
    expect(text.get('tests/layerstate/record.test.ts')).toContain("SAMPLES.length ? SAMPLES : [['(표본 없음 — CAD_FIXTURES)', '']]");
  });

  it('라) 시험 이름·단언 없는 시험 파일 0, 시험 꼴 파일은 모두 include 꼴, allowOnly는 vitest 기본(CI에서 끔)', () => {
    const fails: string[] = [];
    for (const f of TESTS) {
      const s = text.get(f)!;
      if (!/(?:^|[^\w.])(?:it|test)(?:\.\w+)*(?:\([^)]*\))?\(/m.test(s)) fails.push(`${f}: 시험(it·test) 없음`);
      if (!/expect|assert/.test(s)) fails.push(`${f}: 단언 없음`);
    }
    for (const f of ALL) if (/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(f) && !f.endsWith('.test.ts')) fails.push(`${f}: vite include 꼴(.test.ts) 밖 — CI가 돌리지 않음`);
    const vite = readFileSync(join(ROOT, 'vite.config.ts'), 'utf8');
    if (!vite.includes("include: ['tests/**/*.test.ts'],")) fails.push('vite.config.ts test.include가 바뀜 — 이 시험의 시험 꼴 판정도 맞춘다');
    if (/allowOnly/.test(vite)) fails.push('vite.config.ts에 allowOnly — CI에서 only를 허용하지 않는다(vitest 기본)');
    const ver = (JSON.parse(readFileSync(join(ROOT, 'node_modules/vitest/package.json'), 'utf8')) as { version: string }).version;
    if (!/^4\./.test(ver)) fails.push(`vitest ${ver} — allowOnly 기본(CI에서 끔)을 다시 본다`);
    expect(fails, `어긴 것 ${fails.length}(시험 파일 ${TESTS.length + 1})\n${fails.join('\n')}`).toEqual([]);
  });
});
