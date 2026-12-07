/**
 * 515차: 다각형 뷰포트의 자르기 경계(VIEWPORT 340 → 경계 객체)를 그리기(app/scene.ts `viewportXf`·`outlineOf`)가 쓰지 못하면 —
 * 가리키는 객체가 없음·윤곽을 만들지 않는 종류(선 등)·꼭짓점이 모자라 점 셋이 안 되는 폴리선 — 자르기를 말없이 버려
 * 사각형 뷰포트 전체(경계 밖 모형까지)가 보이는데 알림이 없었다(514차가 남긴 「뷰포트 자르기 고리」).
 * 읽기 쪽(io/xclipcheck.ts — DXF·DWG 리더가 객체를 다 읽은 뒤 부름)에서 세어 경고 하나로 알린다.
 * - 그림은 지금처럼 사각형 전체(경계를 지어내지 않는다). 자르기 경계가 없는 뷰포트·윤곽이 되는 경계는 세지 않는다.
 * - DXF 쓰기는 없는 객체를 가리키는 핸들을 쓰지 않으므로, 「없는 객체」는 쓴 글에서 340 값만 없는 핸들로 바꿔 만든다.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CadDocument, Entity, ViewportEntity } from '../../src/core/model';
import { PAPER_SPACE, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { viewportXf } from '../../src/app/scene';
import { guardedTranslate, translateTail } from '../../src/app/fileguard';
import { translate } from '../../site/i18n.mjs';
import { circle, line, lw } from '../hatch/helpers';

const CODE = 'viewport.clip_boundary';
const MSG = '자르기 경계 객체가 없거나 윤곽을 만들 수 없는 뷰포트 {0}개는 자르지 않고 사각형 전체를 그립니다.';
const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../../site/locales/${lang}.json`, import.meta.url), 'utf8'));
const tr = (l: string) => (x: string) => guardedTranslate(x, l) ?? translate(x, l);
const show = (l: string) => (x: string) => translateTail(x, tr(l)(x), tr(l));

let n = 0;
function viewport(clipBoundary?: string): ViewportEntity {
  n++;
  return {
    ...entityDefaults(),
    handle: `E5${n.toString(16).toUpperCase().padStart(2, '0')}`,
    layer: '0',
    type: 'VIEWPORT',
    center: { x: n * 20, y: 5, z: 0 },
    width: 10,
    height: 8,
    status: 2,
    id: n + 1,
    viewCenter: { x: 0, y: 0 },
    snapBase: { x: 0, y: 0 },
    snapSpacing: { x: 1, y: 1 },
    gridSpacing: { x: 1, y: 1 },
    viewDirection: { x: 0, y: 0, z: 1 },
    viewTarget: { x: 0, y: 0, z: 0 },
    lensLength: 50,
    frontClip: 0,
    backClip: 0,
    viewHeight: 12,
    snapAngle: 0,
    twistAngle: 0,
    circleSides: 100,
    flags: clipBoundary ? 0x10000 : 0,
    frozenLayers: [],
    renderMode: 0,
    ucsPerViewport: false,
    ...(clipBoundary ? { clipBoundary } : {}),
  } as ViewportEntity;
}

let h = 0;
const own = (e: Entity): Entity => ({ ...e, handle: `E6${(h++).toString(16).toUpperCase().padStart(2, '0')}` });

/** 그리기가 쓰지 못하는 경계 — null은 없는 객체(쓴 글에서 340 값을 없는 핸들로 바꿈) */
const BAD: Record<string, Entity | null> = {
  '없는 객체': null,
  '선(윤곽 종류 아님)': line(0, 0, 10, 0),
  '꼭짓점 하나 폴리선': lw([[0, 0]], true),
};
/** 그리기가 자르는 경계(곧은 꼭짓점 둘은 닫는 점까지 셋 — 넓이 0으로 자름) */
const GOOD: Record<string, Entity> = {
  '닫힌 사각형 폴리선': lw([[0, 0], [10, 0], [10, 8], [0, 8]], true),
  원: circle(5, 4, 3),
  '꼭짓점 둘 볼록 폴리선': lw([[0, 0, 1], [10, 0, 1]], true),
  '꼭짓점 둘 곧은 폴리선': lw([[0, 0], [10, 0]], true),
};

/** 뷰포트마다 경계 하나(plain은 경계 없는 뷰포트) — DXF로 쓰고 다시 읽는다 */
function paper(bounds: (Entity | null)[], plain = 1): CadDocument {
  const doc = createNewDocument('metric');
  const ps = doc.blocks.get(PAPER_SPACE)!;
  const dead: string[] = [];
  for (const b of bounds) {
    const e = own(b ?? line(0, 0, 1, 1));
    if (!b) dead.push(e.handle);
    ps.entities.push(e, viewport(e.handle));
  }
  for (let i = 0; i < plain; i++) ps.entities.push(viewport());
  const data = writeDxf(doc).data;
  let text = typeof data === 'string' ? data : new TextDecoder().decode(data);
  for (const d of dead) text = text.replace(new RegExp(`(\\b340\\r?\\n)${d}(\\r?\\n)`), '$1E7FF$2');
  return readDxf(new TextEncoder().encode(text));
}

const warn = (doc: CadDocument) => doc.warnings.filter((w) => w.code === CODE).map((w) => [w.count, w.message]);
const vps = (doc: CadDocument) => doc.blocks.get(PAPER_SPACE)!.entities.filter((e): e is ViewportEntity => e.type === 'VIEWPORT' && e.id !== 1);

describe('뷰포트 자르기 경계를 그리기가 쓰지 못하면 읽기 경고로 센다(515차)', () => {
  it('DXF: 없는 객체·선·꼭짓점 하나 경계 셋을 세어 경고 하나 — 자르기로 쓰는 경계 넷과 경계 없는 뷰포트는 세지 않음', () => {
    const doc = paper([...Object.values(BAD), ...Object.values(GOOD)]);
    expect(vps(doc).length).toBe(8);
    expect(warn(doc)).toEqual([[3, MSG.replace('{0}', '3')]]);
    expect(warn(paper(Object.values(GOOD)))).toEqual([]);
  });

  it('그림은 지금처럼 — 센 경계는 자르기를 버리고(사각형 전체), 윤곽이 되는 경계는 자른다', () => {
    for (const [name, b] of Object.entries(BAD)) {
      const doc = paper([b], 0);
      const [vp] = vps(doc);
      expect(vp!.clipBoundary, name).toBeDefined();
      expect(viewportXf(doc, vp!).clip, name).toBeUndefined();
    }
    for (const [name, b] of Object.entries(GOOD)) {
      const doc = paper([b], 0);
      expect(viewportXf(doc, vps(doc)[0]!).clip?.length ?? 0, name).toBeGreaterThanOrEqual(6);
    }
  });

  it('경고 글은 도우미 소스에 있고, 사전 넷에 통째 열쇠와 명령행 「참고: … ({1})」 열쇠가 있다', () => {
    const src = readFileSync(new URL('../../src/io/xclipcheck.ts', import.meta.url), 'utf8');
    expect(src.includes(`code: '${CODE}'`), CODE).toBe(true);
    expect(src.includes(MSG.replace('{0}', '${vp}')), MSG).toBe(true);
    for (const l of LANGS) {
      const d = load(l);
      const key = `참고: ${MSG} ({1})`;
      expect(d[MSG], `${l}: ${MSG}`).toBeDefined();
      expect(d[MSG], l).not.toMatch(HANGUL);
      expect(d[MSG], l).toContain('{0}');
      expect(d[key], `${l}: ${key}`).toBe(d['참고: {0}']!.replace('{0}', d[MSG]!) + ' ({1})');
      const out = show(l)(`참고: ${MSG.replace('{0}', '7')} (3)`);
      expect(out, l).not.toMatch(HANGUL);
      expect(out, l).toBe(d[key]!.replace('{0}', '7').replace('{1}', '3'));
    }
  });
});
