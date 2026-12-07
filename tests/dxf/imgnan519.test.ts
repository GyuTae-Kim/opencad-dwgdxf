/**
 * 519차: 래스터 이미지(IMAGE)·언더레이(PDF·DWF·DGN) 자르기 경계의 값이 유한하지 않으면(NaN·무한 — DWG·이진 DXF 실수 날값이
 * 깨진 파일) 그리기(render/build.ts `image`·`underlay`)에 거르개가 없어, 표시 목록이 테두리의 NaN 선분을 버리고 객체 마감
 * (494·497차 `dropIfBeyond`)이 이미지·언더레이를 통째로 빼며 일반 경고(entity.failed)만 냈다 — $PDFFRAME 0인 언더레이는 말없이
 * 사라지거나 꼭짓점이 유한하지 않은 그림이 남았다(518차 남은 일).
 * 고침: 그리기가 그런 경계를 쓰지 못하는 경계로 보고 자르기를 버려 전체를 그리고(513~518차 꼴), 읽기 쪽(io/xclipcheck.ts
 * `warnShortClips` — 515~518차 블록 객체 훑기 안, 새 훑기 0)이 516·518차 경고 코드의 다른 글로 센다.
 * - 자르기를 끈 경계는 그리기가 쓰지 않으므로 세지 않고, 점이 하나뿐이라 이미 센 경계(516·518차 글)는 이 글로 세지 않는다.
 * - WIPEOUT(같은 `image`)은 경계가 곧 모양이므로 바꾸지 않는다(지금처럼 객체째 빠지고 entity.failed).
 * - 글 DXF는 실수를 유한하지 않으면 0으로 읽어 이 꼴이 생기지 않으므로 DWG 왕복(날값 그대로)으로 잰다.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CadDocument, ImageDefObject, ImageEntity, UnderlayDefObject, UnderlayEntity } from '../../src/core/model';
import { MODEL_SPACE as MS, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { guardedTranslate, translateTail } from '../../src/app/fileguard';
import { translate } from '../../site/i18n.mjs';
import { add, newDoc } from '../hatch/helpers';

const IM_CODE = 'image.clip_boundary';
const UL_CODE = 'underlay.clip_boundary';
const IM_MSG = '값이 유한하지 않은 래스터 이미지 자르기 경계 {0}개는 자르지 않고 이미지 전체를 그립니다.';
const UL_MSG = '값이 유한하지 않은 언더레이 자르기 경계 {0}개는 자르지 않고 언더레이 전체를 그립니다.';
const IM_SHORT = '점이 하나뿐인 래스터 이미지 자르기 경계 {0}개는 자르지 않고 이미지 전체를 그립니다.';
const UL_SHORT = '점이 모자란 언더레이 자르기 경계 {0}개는 자르지 않고 언더레이 전체를 그립니다.';
const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../../site/locales/${lang}.json`, import.meta.url), 'utf8'));
const tr = (l: string) => (x: string) => guardedTranslate(x, l) ?? translate(x, l);
const show = (l: string) => (x: string) => translateTail(x, tr(l)(x), tr(l));

type P = { x: number; y: number };
const TRI: P[] = [{ x: 0, y: 0 }, { x: 8, y: 0 }, { x: 4, y: 4 }];
const bend = (i: number, k: 'x' | 'y', v: number): P[] => TRI.map((p, j) => (j === i ? { ...p, [k]: v } : { ...p }));

/** 값 하나가 유한하지 않은 경계(다각형 점 셋 둘, 맞모서리 점 둘 하나) */
const BAD: Record<string, P[]> = {
  'x NaN': bend(1, 'x', Number.NaN),
  'y 무한': bend(2, 'y', Number.POSITIVE_INFINITY),
  '맞모서리 x 음의 무한': [{ x: Number.NEGATIVE_INFINITY, y: 1 }, { x: 6, y: 4 }],
};
/** 점 하나뿐인 경계(516·518차 글로 이미 센다) */
const ONE: P[] = [{ x: Number.NaN, y: 2 }];

let n = 0xd00;
const H = () => (n++).toString(16).toUpperCase();
const imageDef = (handle: string): ImageDefObject =>
  ({ type: 'IMAGEDEF', handle, fileName: 'C:\\work\\Site.PNG', imageSize: { x: 10, y: 5 }, pixelSize: { x: 1, y: 1 }, loaded: true }) as ImageDefObject;
const pdfDef = (handle: string): UnderlayDefObject => ({ type: 'PDFDEFINITION', handle, fileName: 'C:\\work\\Sheet.PDF', name: '2' });

/** 10 × 5 픽셀 이미지 하나 */
function image(handle: string, def: string, clipping: boolean, clipBoundary: P[], x: number): ImageEntity {
  return {
    ...entityDefaults(),
    handle,
    layer: '0',
    type: 'IMAGE',
    insert: { x, y: 50, z: 0 },
    uVector: { x: 1, y: 0, z: 0 },
    vVector: { x: 0, y: 1, z: 0 },
    imageSize: { x: 10, y: 5 },
    imageDef: def,
    displayFlags: 7,
    clipping,
    brightness: 50,
    contrast: 50,
    fade: 0,
    clipBoundaryType: clipBoundary.length === 2 ? 1 : 2,
    clipBoundary,
  } as ImageEntity;
}

/** PDF 언더레이 하나(flags 1 자르기·2 그림 보임) */
function underlay(handle: string, def: string, flags: number, clipBoundary: P[], x: number): UnderlayEntity {
  return {
    ...entityDefaults(),
    handle,
    layer: '0',
    type: 'PDFUNDERLAY',
    insert: { x, y: 50, z: 0 },
    scale: { x: 1, y: 1, z: 1 },
    rotation: 0,
    flags,
    contrast: 100,
    fade: 0,
    clipBoundary,
    definition: def,
  } as UnderlayEntity;
}

type ImCase = [clipping: boolean, clip: P[]];
type UlCase = [flags: number, clip: P[]];

/** 모형 공간에 이미지·언더레이(저마다 정의 하나)를 넣어 DWG로 쓰고 다시 읽는다 */
function model(ims: ImCase[], uls: UlCase[]): CadDocument {
  const doc = createNewDocument('metric');
  const ents = doc.blocks.get(MS)!.entities;
  ims.forEach(([on, c], i) => {
    const d = imageDef(H());
    doc.objects.set(d.handle, d);
    ents.push(image(H(), d.handle, on, c, i * 20));
  });
  uls.forEach(([f, c], i) => {
    const d = pdfDef(H());
    doc.objects.set(d.handle, d);
    ents.push(underlay(H(), d.handle, f, c, i * 20));
  });
  return readDwg(writeDwg(doc).data);
}

const warn = (doc: CadDocument, code: string) => doc.warnings.filter((w) => w.code === code).map((w) => [w.count, w.message]);
const nonFinite = (c: P[]) => c.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y));
const kinds = (doc: CadDocument, t: 'IMAGE' | 'PDFUNDERLAY') =>
  doc.blocks
    .get(MS)!
    .entities.filter((e) => e.type === t)
    .map((e) => {
      const c = (e as ImageEntity | UnderlayEntity).clipBoundary;
      return [e.type === 'IMAGE' ? e.clipping : (e as UnderlayEntity).flags, c.length, nonFinite(c)];
    });

type Drawn = { images: unknown[]; segs: number; failed: number };
function drawn(doc: CadDocument, opt: object): Drawn {
  const s = buildSpace(doc, MS, { text: new TextEngine(null), ...opt });
  return { images: s.list.images ?? [], segs: s.list.chunks.reduce((a, c) => a + c.segCount, 0), failed: s.warnings.find((w) => w.code === 'entity.failed')?.count ?? 0 };
}

/** 이미지(또는 같은 그리기 길의 WIPEOUT) 하나를 그린 결과 — have면 파일이 연결됨 */
function drawImage(type: 'IMAGE' | 'WIPEOUT', clipping: boolean, clip: P[], have = true): Drawn {
  const doc = newDoc();
  doc.objects.set('D1', imageDef('D1'));
  add(doc, { ...image('E1', 'D1', clipping, clip, 100), type } as unknown as ImageEntity);
  return drawn(doc, have ? { images: new Set(['site.png']) } : {});
}

/** PDF 페이지(10 × 5인치)가 연결됐거나 아닌 언더레이 하나를 그린 결과 — frame0이면 $PDFFRAME 0 */
const PAGES = new Map([['pdf:sheet.pdf#2', [10, 5] as const]]);
function drawUnderlay(flags: number, clip: P[], page: boolean, frame0: boolean): Drawn {
  const doc = newDoc();
  doc.objects.set('D1', pdfDef('D1'));
  if (frame0) doc.header.set('$PDFFRAME', 0);
  add(doc, underlay('E1', 'D1', flags, clip, 100));
  return drawn(doc, page ? { pdfPages: PAGES } : {});
}

describe('값이 유한하지 않은 래스터 이미지·언더레이 자르기 경계는 자르기를 버려 전체를 그리고 읽기 경고로 센다(519차)', () => {
  it('DWG: NaN·무한 경계 셋씩을 세어 이미지·언더레이 경고 하나씩 — 자르기 끔·점 하나(이미 센 것)·유한 경계는 이 글로 세지 않음', () => {
    const ims: ImCase[] = [...Object.values(BAD).map((c): ImCase => [true, c]), [false, BAD['x NaN']!], [true, ONE], [true, TRI]];
    const uls: UlCase[] = [...Object.values(BAD).map((c): UlCase => [3, c]), [2, BAD['x NaN']!], [3, ONE], [3, TRI]];
    const doc = model(ims, uls);
    // DWG 쓰기는 이미지 다각형 경계를 닫아 쓴다(점 셋 → 넷 — 닫는 점은 첫 점이라 유한)
    expect(kinds(doc, 'IMAGE')).toEqual([[true, 4, true], [true, 4, true], [true, 2, true], [false, 4, true], [true, 1, true], [true, 4, false]]);
    expect(kinds(doc, 'PDFUNDERLAY')).toEqual([[3, 3, true], [3, 3, true], [3, 2, true], [2, 3, true], [3, 1, true], [3, 3, false]]);
    expect(warn(doc, IM_CODE)).toEqual([[1, IM_SHORT.replace('{0}', '1')], [3, IM_MSG.replace('{0}', '3')]]);
    expect(warn(doc, UL_CODE)).toEqual([[1, UL_SHORT.replace('{0}', '1')], [3, UL_MSG.replace('{0}', '3')]]);
    const clean = model([[false, BAD['x NaN']!], [true, TRI]], [[2, BAD['x NaN']!], [3, TRI]]);
    expect(warn(clean, IM_CODE)).toEqual([]);
    expect(warn(clean, UL_CODE)).toEqual([]);
  });

  it('그림: 그런 경계는 자르기를 버려 전체를 그린다 — 객체째 빠지거나(entity.failed) 유한하지 않은 꼭짓점이 남지 않음', () => {
    for (const have of [true, false]) {
      const whole = drawImage('IMAGE', false, TRI, have);
      expect(whole.failed).toBe(0);
      expect(whole.images).toHaveLength(have ? 1 : 0);
      for (const [name, c] of Object.entries(BAD)) expect(drawImage('IMAGE', true, c, have), `이미지 ${name} 파일 ${have}`).toEqual(whole);
    }
    for (const page of [true, false])
      for (const frame0 of [false, true]) {
        const whole = drawUnderlay(3, [], page, frame0);
        expect(whole.failed).toBe(0);
        for (const [name, c] of Object.entries(BAD)) expect(drawUnderlay(3, c, page, frame0), `언더레이 ${name} 페이지 ${page} 테두리 0 ${frame0}`).toEqual(whole);
      }
    // 유한한 경계는 지금처럼 자른다
    expect(drawImage('IMAGE', true, TRI)).not.toEqual(drawImage('IMAGE', false, TRI));
    expect(drawUnderlay(3, TRI, true, false)).not.toEqual(drawUnderlay(3, [], true, false));
  });

  it('WIPEOUT(같은 그리기 길)은 바꾸지 않는다 — 경계가 곧 모양이라 값이 유한하지 않으면 지금처럼 객체째 빠지고 entity.failed', () => {
    expect(drawImage('WIPEOUT', true, TRI).failed).toBe(0);
    for (const [name, c] of Object.entries(BAD)) expect(drawImage('WIPEOUT', true, c).failed, name).toBe(1);
  });

  it('경고 글은 도우미 소스에 있고, 사전 넷에 통째 열쇠와 명령행 「참고: … ({1})」 열쇠가 있다', () => {
    const src = readFileSync(new URL('../../src/io/xclipcheck.ts', import.meta.url), 'utf8');
    for (const [msg, v] of [
      [IM_MSG, '${imf}'],
      [UL_MSG, '${ulf}'],
    ] as const) {
      expect(src.includes(msg.replace('{0}', v)), msg).toBe(true);
      for (const l of LANGS) {
        const d = load(l);
        const key = `참고: ${msg} ({1})`;
        expect(d[msg], `${l}: ${msg}`).toBeDefined();
        expect(d[msg], l).not.toMatch(HANGUL);
        expect(d[msg], l).toContain('{0}');
        expect(d[key], `${l}: ${key}`).toBe(d['참고: {0}']!.replace('{0}', d[msg]!) + ' ({1})');
        const out = show(l)(`참고: ${msg.replace('{0}', '7')} (3)`);
        expect(out, l).not.toMatch(HANGUL);
        expect(out, l).toBe(d[key]!.replace('{0}', '7').replace('{1}', '3'));
      }
    }
  });
});
