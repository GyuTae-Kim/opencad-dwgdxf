/**
 * 512차: DXF 객체의 정수 칸(그룹 코드 60~79·90~99 — 플래그·정렬·개수 등, DXF 규약상 늘 정수) 글이 정수로 읽히지 않으면
 * (「abc」·빈 값) `int()`(io/dxf/tagutil.ts)가 말없이 0으로 읽어 닫힌 폴리선이 열린 선(닫는 변 빠짐)·가운데 맞춘 글자가 왼쪽 맞춤으로
 * 그려졌다 — 경고가 없어 틀린 그림인 줄 몰랐다(511차가 남긴 갈래 — 510차는 점 좌표 칸 10~39, 511차는 크기·각도 칸 40~59만).
 * 이제 그런 객체를 종류별로 세어 읽기 경고 하나(entity.bad_int — 파일 정보 「참고」·명령행 「참고: …」)로 알린다.
 * 값은 지금처럼 0으로 읽는다(객체를 빼지는 않는다).
 * - 510·511차 경고(entity.bad_coord·entity.bad_size)와 따로 센다 — 두 글 「좌표」·「크기·각도」는 플래그·개수에 맞지 않는다.
 * - AutoCAD가 쓰는 앞 빈칸 꼴(「     1」)·뒤 빈칸·부호는 바르게 읽히므로 세지 않는다. 공통 칸(색 62·보이기 60 등)과
 *   앞만 수인 글(「1.5」 → 1)은 이번 범위 밖.
 * - 경고 글은 사전 넷에 통째 열쇠와 명령행 「참고: … ({1})」 열쇠가 있다(316차 i18n-readwarn316 꼴).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readDxf } from '../../src/io/dxf/reader';
import type { CadDocument, Entity } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { guardedTranslate, translateTail } from '../../src/app/fileguard';
import { translate } from '../../site/i18n.mjs';

const CODE = 'entity.bad_int';
const MSG = '플래그·개수 값을 읽지 못한 객체 {0}개는 그 값을 0으로 읽었습니다.';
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

const square = (flag: string): [number, string][] => [
  [0, 'LWPOLYLINE'], [8, '0'], [100, 'AcDbEntity'], [100, 'AcDbPolyline'], [90, '4'], [70, flag],
  [10, '0'], [20, '0'], [10, '1'], [20, '0'], [10, '1'], [20, '1'], [10, '0'], [20, '1'],
];
const BAD_POLY = square('abc');
const BAD_TEXT: [number, string][] = [[0, 'TEXT'], [8, '0'], [10, '0'], [20, '0'], [30, '0'], [40, '1'], [1, 'A'], [72, '']];
const PAD_POLY = square('     1');
const TAIL_POLY = square('1 ');
const SIGN_POLY = square('+1');

const warn = (doc: CadDocument, code = CODE) => doc.warnings.filter((w) => w.code === code);
const closed = (doc: CadDocument) =>
  (doc.blocks.get(MODEL_SPACE)!.entities.filter((e: Entity) => e.type === 'LWPOLYLINE') as (Entity & { closed: boolean })[]).map((p) => p.closed);

describe('DXF 정수 칸(플래그·개수)을 읽지 못한 객체는 경고로 센다(512차)', () => {
  it('「abc」 닫힘 플래그 폴리선과 빈 값 정렬 글자를 종류별로 세어 경고 하나 — 값은 지금처럼 0, 좌표·크기 경고는 없음', () => {
    const doc = readDxf(dxf([BAD_POLY, BAD_TEXT, PAD_POLY]));
    const w = warn(doc);
    expect(w).toHaveLength(1);
    expect(w[0]!.count).toBe(2);
    expect(w[0]!.message).toBe(MSG.replace('{0}', '2'));
    expect((w[0] as { detail?: { types?: Record<string, number> } }).detail?.types).toEqual({ LWPOLYLINE: 1, TEXT: 1 });
    expect(warn(doc, 'entity.bad_coord')).toEqual([]);
    expect(warn(doc, 'entity.bad_size')).toEqual([]);
    // 값은 지금처럼 0(객체를 빼지 않는다) — 「abc」 폴리선은 열린 선, 앞 빈칸 꼴은 닫힌 선
    expect(closed(doc)).toEqual([false, true]);
  });

  it('바른 정수 칸(앞 빈칸·뒤 빈칸·부호 꼴)뿐이면 경고가 없다', () => {
    const doc = readDxf(dxf([PAD_POLY, TAIL_POLY, SIGN_POLY]));
    expect(warn(doc)).toEqual([]);
    expect(closed(doc)).toEqual([true, true, true]);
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
