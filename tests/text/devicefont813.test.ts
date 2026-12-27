/** 813차: 실은 글꼴에 없는 한자를 이 기기의 글꼴에서 본뜬다. 캔버스는 답을 아는 그림을 내는 가짜다 */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { boxedText } from '../../src/app/docstate';
import { DeviceFont, type Painter, scriptOf } from '../../src/text/devicefont';
import { OutlineLibrary, triangulateContours } from '../../src/text/fonts';
import { TextEngine } from '../../src/text/layout';

const EM = 100;
/** 앞의 것은 칠하고 뒤의 것은 도려낸다(왼쪽 · 아래 · 오른쪽 · 위, 기준선에서) */
const draw = (...boxes: [number, number, number, number][]): ReturnType<Painter> => {
  const a = new Uint8Array(200 * 200);
  boxes.forEach(([x0, y0, x1, y1], i) => {
    for (let y = 150 - y1; y < 150 - y0; y++) a.fill(i ? 0 : 255, y * 200 + 20 + x0, y * 200 + 20 + x1);
  });
  return { a, w: 200, h: 200, x: 20, y: 150, em: EM, advance: EM };
};
const asked: string[] = [];
/** 이 기기에는 图와 数만 있고, 없는 글자에는 네모를 그린다 */
const device: Painter = (ch, script) => {
  asked.push(ch + (script ?? ''));
  return ch === '\u56fe' ? draw([5, -5, 95, 85], [15, 5, 85, 75]) : ch === '\u6570' ? draw([10, 0, 90, 80]) : draw([30, 0, 70, 70], [33, 3, 67, 67]);
};
const area = (t: ArrayLike<number>): number => {
  let s = 0;
  for (let i = 0; i + 5 < t.length; i += 6) s += Math.abs((t[i + 2]! - t[i]!) * (t[i + 5]! - t[i + 1]!) - (t[i + 4]! - t[i]!) * (t[i + 3]! - t[i + 1]!)) / 2;
  return s;
};

it('없는 한자는 기기의 글꼴에서 구멍까지 본뜨고 폭은 옆의 한자와 같다. 기기에도 없으면 네모로 그리고 어느 글자인지 안다', async () => {
  const got: string[] = [];
  const dir = 'public/fonts/noto-sans-kr/';
  const lib = new OutlineLibrary(dir, async (u) => (got.push(u.slice(dir.length)), Uint8Array.from(readFileSync(u)).buffer as ArrayBuffer), new DeviceFont(device));
  const text = new TextEngine(lib);
  const put = (t: string, bigFont = '') => text.layoutText({ text: t, insert: { x: 0, y: 0 }, height: 1, rotation: 0, widthFactor: 1, oblique: 0, generation: 0, halign: 0, valign: 0, style: { name: 'A', font: 'romans.shx', bigFont } as never });
  // 목록을 받기 전에는 없는지 모른다: 본뜨지 않는다
  expect([put('\u56fe').glyphs[0]!.kind, asked]).toEqual(['stroke', []]);
  await lib.require([0x9593, 0x56fe, 0x6570, 0x9699, 0xf95f]);
  // 없는 글자 때문에 더 받는 것은 없다. U+F95F는 같은 글자 U+5BE7이 든 조각에 있다
  expect(got.sort()).toEqual(['base.ttf', 'hanja-common-0.ttf', 'hanja-common-1.ttf', 'manifest.json']);
  const [real, tu, shu, no, twin] = put('\u9593\u56fe\u6570\u9699\uf95f', 'gbcbig.shx').glyphs.map((g) => g.geom);
  // 문자 높이 1 = 880/1000 em. 바깥 90 × 90에서 안쪽 70 × 70을 뺀 3200
  const k = 1 / 0.88 / EM;
  expect(Math.abs(area(tu!.tris!) / k / k / 3200 - 1)).toBeLessThan(0.01);
  expect([tu!.minX, tu!.minY, tu!.maxX, tu!.maxY].map((v) => Math.round(v / k))).toEqual([5, -5, 95, 85]);
  expect([tu!.advance, shu!.advance, no!.advance, twin!.advance]).toEqual([1, 1, 1, 1].map(() => real!.advance));
  expect([tu!.ch, no!.strokes!.length, !!twin!.tris!.length, [...text.boxed]]).toEqual(['\u56fe', 1, true, [0x9699]]);
  // 자형은 큰 글꼴의 이름을 따르고, 본뜬 것은 한 번만 그린다
  const n = asked.length;
  put('\u56fe\u56fe', 'gbcbig.shx');
  expect([asked.includes('\u56fecn'), asked.length - n]).toEqual([true, 0]);
  expect([scriptOf('txt', 'bigfont.shx'), scriptOf('romans', 'chineset.shx'), scriptOf('MS PGothic'), scriptOf('Century Gothic'), scriptOf('romans', 'whgtxt.shx')]).toEqual(['ja', 'tw', 'ja', null, null]);
  expect([boxedText(['\u9699']), boxedText([...'abcdefghijklm'])]).toEqual(['이 기기의 글꼴에도 없는 글자를 네모로 그렸습니다: \u9699 U+9699', '이 기기의 글꼴에도 없는 글자를 네모로 그렸습니다: abcdefghijklm']);
});

it('글꼴 조각을 받지 못하면 그동안 기기의 글꼴로 그리고, 받으면 실은 글꼴로 돌아온다', async () => {
  let down = true;
  const lib = new OutlineLibrary('public/fonts/noto-sans-kr/', async (u) => {
    if (down && u.includes('hanja')) throw new Error('offline');
    return Uint8Array.from(readFileSync(u)).buffer as ArrayBuffer;
  }, new DeviceFont((ch) => (ch === '\u9593' ? draw([10, 0, 90, 80]) : null)));
  await expect(lib.require([0x9593])).rejects.toThrow('offline');
  const spare = lib.cjkFace.glyph(0x9593)!;
  down = false;
  await lib.require([0x9593]);
  const real = lib.cjkFace.glyph(0x9593)!;
  expect([spare.tris!.length > 0, real !== spare, real.advance === spare.advance, lib.box(0x9593)]).toEqual([true, true, true, null]);
});

const box = (x0: number, y0: number, x1: number, y1: number): number[] => [x0, y0, x0, y1, x1, y1, x1, y0];
const hole = (x0: number, y0: number, x1: number, y1: number): number[] => [x0, y0, x1, y0, x1, y1, x0, y1];
it('획이 구멍을 가로지르는 글자(里 · 重 · 量)의 구멍은 바깥 네모의 것이다', () => {
  // 바깥 100 − 구멍 64 + 세로획 2 × 14
  expect(area(triangulateContours([hole(1, 1, 9, 9), box(4, -2, 6, 12), box(0, 0, 10, 10)]))).toBeCloseTo(64, 6);
});

it('뒤집어 만든 부품은 구멍이 아니라 따로 칠하고, 그 부품의 구멍과 구멍 안의 섬도 지킨다(816차)', () => {
  // 큰 네모 100, 그 옆에 방향이 반대인 네모 64. 앞 판은 뒤의 것을 버렸다
  expect(area(triangulateContours([box(0, 0, 10, 10), hole(20, 0, 28, 8)]))).toBeCloseTo(164, 6);
  // 뒤집은 네모의 구멍 36과 그 안의 섬 4
  expect(area(triangulateContours([box(0, 0, 10, 10), hole(1, 1, 9, 9), hole(20, 0, 28, 8), box(21, 1, 27, 7), hole(23, 3, 25, 5)]))).toBeCloseTo(36 + 64 - 36 + 4, 6);
});
