/**
 * 510차: DXF 객체의 점 좌표 칸(그룹 코드 10~39) 글이 수로 읽히지 않으면(「abc」·「1e999」·빈 값) `num()`(io/dxf/tagutil.ts)이 말없이 0으로 읽어
 * 그 객체가 원점 쪽으로 옮겨 그려졌다 — 경고가 없어 틀린 그림인 줄 몰랐다(509차가 남긴 것). 이제 그런 객체를 종류별로 세어 읽기 경고 하나
 * (entity.bad_coord — 파일 정보 「참고」·명령행 「참고: …」)로 알린다. 좌표 값은 지금처럼 0으로 읽는다(객체를 빼지는 않는다).
 * - 한 갈래만: 객체 자신의 점 좌표 칸. 앞만 수인 글(「1.2.3」 → 1.2)·반지름·각도 칸·표·객체 구역은 이번 범위 밖.
 * - 지수 꼴(「1.5E+02」)·앞뒤 빈칸은 바르게 읽히므로 세지 않는다.
 * - 경고 글은 사전 넷에 통째 열쇠와 명령행 「참고: … ({1})」 열쇠가 있다(316차 i18n-readwarn316 꼴).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readDxf } from '../../src/io/dxf/reader';
import type { CadDocument, Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { guardedTranslate, translateTail } from '../../src/app/fileguard';
import { translate } from '../../site/i18n.mjs';

const CODE = 'entity.bad_coord';
const MSG = '좌표 값을 읽지 못한 객체 {0}개는 그 좌표를 0으로 읽었습니다.';
const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../../site/locales/${lang}.json`, import.meta.url), 'utf8'));
const tr = (l: string) => (x: string) => guardedTranslate(x, l) ?? translate(x, l);
const show = (l: string) => (x: string) => translateTail(x, tr(l)(x), tr(l));

/** ENTITIES 구역 하나뿐인 ASCII DXF(객체마다 [코드, 값] 쌍) */
function dxf(entities: [number, string][][]): Uint8Array {
  const lines: string[] = ['0', 'SECTION', '2', 'ENTITIES'];
  for (const e of entities) for (const [c, v] of e) lines.push(String(c), v);
  lines.push('0', 'ENDSEC', '0', 'EOF', '');
  return new TextEncoder().encode(lines.join('\n'));
}

const BAD_LINE: [number, string][] = [[0, 'LINE'], [8, '0'], [10, 'abc'], [20, '2'], [30, '0'], [11, '5'], [21, '5'], [31, '0']];
const BAD_CIRCLE: [number, string][] = [[0, 'CIRCLE'], [8, '0'], [10, '1e999'], [20, '3'], [30, '0'], [40, '1']];
const BAD_POINT: [number, string][] = [[0, 'POINT'], [8, '0'], [10, '4'], [20, ''], [30, '0']];
const EXP_LINE: [number, string][] = [[0, 'LINE'], [8, '0'], [10, '1.5E+02'], [20, ' 2 '], [30, '0'], [11, '5'], [21, '5'], [31, '0']];

const warn = (doc: CadDocument) => doc.warnings.filter((w) => w.code === CODE);
const lines = (doc: CadDocument) => doc.blocks.get(MODEL_SPACE)!.entities.filter((e: Entity) => e.type === 'LINE') as (Entity & { start: { x: number; y: number } })[];

describe('DXF 점 좌표 칸을 읽지 못한 객체는 경고로 센다(510차)', () => {
  it('「abc」·「1e999」·빈 값 좌표 칸이 든 객체 셋을 종류별로 세어 경고 하나 — 좌표는 지금처럼 0', () => {
    const doc = readDxf(dxf([BAD_LINE, BAD_CIRCLE, BAD_POINT, EXP_LINE]));
    const w = warn(doc);
    expect(w).toHaveLength(1);
    expect(w[0]!.count).toBe(3);
    expect(w[0]!.message).toBe(MSG.replace('{0}', '3'));
    expect((w[0] as { detail?: { types?: Record<string, number> } }).detail?.types).toEqual({ LINE: 1, CIRCLE: 1, POINT: 1 });
    // 좌표 값은 지금처럼 0(객체를 빼지 않는다) — 바른 지수 꼴 선은 150
    const xs = lines(doc).map((l) => l.start.x).sort((a, b) => a - b);
    expect(xs).toEqual([0, 150]);
  });

  it('바른 좌표(지수 꼴·앞뒤 빈칸 포함)뿐이면 경고가 없다', () => {
    const doc = readDxf(dxf([EXP_LINE, EXP_LINE]));
    expect(warn(doc)).toEqual([]);
    expect(lines(doc).map((l) => l.start.y)).toEqual([2, 2]);
  });

  it('경고 글은 리더 소스에 있고, 사전 넷에 통째 열쇠와 명령행 「참고: … ({1})」 열쇠가 있다', () => {
    const reader = readFileSync(new URL('../../src/io/dxf/reader.ts', import.meta.url), 'utf8');
    expect(reader.includes(`code: '${CODE}'`), CODE).toBe(true);
    expect(reader.includes(MSG.replace('{0}', '${count}')), MSG).toBe(true);
    for (const l of LANGS) {
      const d = load(l);
      const key = `참고: ${MSG} ({1})`;
      expect(d[MSG], `${l}: ${MSG}`).toBeDefined();
      expect(d[MSG], l).not.toMatch(HANGUL);
      expect(d[MSG], l).toContain('{0}');
      expect(d[key], `${l}: ${key}`).toBe(d['참고: {0}']!.replace('{0}', d[MSG]!) + ' ({1})');
      const line = `참고: ${MSG.replace('{0}', '7')} (3)`;
      const out = show(l)(line);
      expect(out, `${l}: ${line}`).not.toMatch(HANGUL);
      expect(out, `${l}: ${line}`).toBe(d[key]!.replace('{0}', '7').replace('{1}', '3'));
    }
  });
});
