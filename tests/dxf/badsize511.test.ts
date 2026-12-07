/**
 * 511차: DXF 객체의 크기·각도 칸(그룹 코드 40~59 — 반지름·글자 높이·축척·각도·볼록 등, DXF 규약상 늘 실수) 글이 수로 읽히지 않으면
 * (「abc」·「1e999」·빈 값) `num()`(io/dxf/tagutil.ts)이 말없이 0으로 읽어 0 반지름 원·0 높이 글자·0 축척 블록 참조로 그려졌다 — 경고가 없어
 * 틀린 그림인 줄 몰랐다(510차가 남긴 갈래 — 510차는 점 좌표 칸 10~39만). 이제 그런 객체를 종류별로 세어 읽기 경고 하나
 * (entity.bad_size — 파일 정보 「참고」·명령행 「참고: …」)로 알린다. 값은 지금처럼 0으로 읽는다(객체를 빼지는 않는다).
 * - 510차 좌표 경고(entity.bad_coord)와 따로 센다 — 510차 글 「좌표 값」은 반지름·높이에 맞지 않는다.
 * - 지수 꼴(「2.5E+00」)·앞뒤 빈칸은 바르게 읽히므로 세지 않는다. 앞만 수인 글(「1,5」 → 1)은 이번 범위 밖(결정 거리).
 * - 경고 글은 사전 넷에 통째 열쇠와 명령행 「참고: … ({1})」 열쇠가 있다(316차 i18n-readwarn316 꼴).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readDxf } from '../../src/io/dxf/reader';
import type { CadDocument, Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { guardedTranslate, translateTail } from '../../src/app/fileguard';
import { translate } from '../../site/i18n.mjs';

const CODE = 'entity.bad_size';
const MSG = '크기·각도 값을 읽지 못한 객체 {0}개는 그 값을 0으로 읽었습니다.';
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

const BAD_CIRCLE: [number, string][] = [[0, 'CIRCLE'], [8, '0'], [10, '1'], [20, '2'], [30, '0'], [40, 'abc']];
const BAD_TEXT: [number, string][] = [[0, 'TEXT'], [8, '0'], [10, '0'], [20, '0'], [30, '0'], [40, '1e999'], [1, 'A']];
const BAD_INSERT: [number, string][] = [[0, 'INSERT'], [8, '0'], [2, 'B'], [10, '0'], [20, '0'], [30, '0'], [41, ''], [42, '1'], [43, '1']];
const EXP_CIRCLE: [number, string][] = [[0, 'CIRCLE'], [8, '0'], [10, '1'], [20, '2'], [30, '0'], [40, '2.5E+00']];
const PAD_CIRCLE: [number, string][] = [[0, 'CIRCLE'], [8, '0'], [10, '1'], [20, '2'], [30, '0'], [40, ' 3 ']];

const warn = (doc: CadDocument, code = CODE) => doc.warnings.filter((w) => w.code === code);
const radii = (doc: CadDocument) =>
  (doc.blocks.get(MODEL_SPACE)!.entities.filter((e: Entity) => e.type === 'CIRCLE') as (Entity & { radius: number })[]).map((c) => c.radius).sort((a, b) => a - b);

describe('DXF 크기·각도 칸을 읽지 못한 객체는 경고로 센다(511차)', () => {
  it('「abc」·「1e999」·빈 값 크기 칸이 든 객체 셋을 종류별로 세어 경고 하나 — 값은 지금처럼 0, 좌표 경고는 없음', () => {
    const doc = readDxf(dxf([BAD_CIRCLE, BAD_TEXT, BAD_INSERT, EXP_CIRCLE]));
    const w = warn(doc);
    expect(w).toHaveLength(1);
    expect(w[0]!.count).toBe(3);
    expect(w[0]!.message).toBe(MSG.replace('{0}', '3'));
    expect((w[0] as { detail?: { types?: Record<string, number> } }).detail?.types).toEqual({ CIRCLE: 1, TEXT: 1, INSERT: 1 });
    expect(warn(doc, 'entity.bad_coord')).toEqual([]);
    // 값은 지금처럼 0(객체를 빼지 않는다) — 바른 지수 꼴 원은 2.5
    expect(radii(doc)).toEqual([0, 2.5]);
  });

  it('바른 크기 칸(지수 꼴·앞뒤 빈칸 포함)뿐이면 경고가 없다', () => {
    const doc = readDxf(dxf([EXP_CIRCLE, PAD_CIRCLE]));
    expect(warn(doc)).toEqual([]);
    expect(radii(doc)).toEqual([2.5, 3]);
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
