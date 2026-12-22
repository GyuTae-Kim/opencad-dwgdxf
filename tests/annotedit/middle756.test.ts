// @vitest-environment jsdom
/**
 * 756차: TEXT의 자리맞추기 「중간(M)」에서 도면 위 편집기의 기준선이 그려질 글자의 기준선과 같은 자리인지. 755차부터 중간(M)은 내림 글자(g·y·p …)가
 * 있으면 내림 부분까지 든 글의 가운데인데 편집기는 늘 대문자 높이의 가운데에 두어, 내림 글자가 든 글은 확인하는 순간 자리가 튀었다
 */
import { afterEach, describe, expect, it } from 'vitest';
import type { App } from '../../src/app/app';
import { TextEditor } from '../../src/app/textedit/editor';
import { createNewDocument } from '../../src/core/newdoc';
import { TextEngine } from '../../src/text/layout';

const SCALE = 8;
const H = 3.5; // 화면 높이 28 px → 글꼴 크기 40 px(대문자 높이 0.7em)
let ed: TextEditor | null = null;
afterEach(() => {
  ed?.cancel();
  ed = null;
  document.body.replaceChildren();
});

/** 자리맞추기를 고른 한 줄 문자 편집기를 연다 */
function open(text: string, just: { h: number; v: number }): void {
  const doc = createNewDocument('metric');
  const el = document.createElement('div');
  el.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600, x: 0, y: 0, toJSON: () => null });
  document.body.append(el);
  const app = {
    active: { doc, session: { doc }, name: 't.dxf' },
    text: new TextEngine(null),
    view: { el, worldToScreen: (x: number, y: number) => ({ x: 400 + x * SCALE, y: 300 - y * SCALE }), camera: () => ({ cx: 0, cy: 0, scale: SCALE }) },
    cmd: { print() {} },
  } as unknown as App;
  ed = new TextEditor(app, { mode: 'text', label: '단일 행 문자', text, height: H, style: 'Standard', at: { x: 0, y: 0 }, rotation: 0, baseline: true, just });
  void ed.open();
}
/** 상자의 위쪽에서 기준선까지(2 + 0.925em)를 더한, 자리점에서 기준선까지의 거리(px, 아래가 +) */
function baselineAt(text: string, just: { h: number; v: number }): number {
  open(text, just);
  const wrap = [...document.querySelectorAll<HTMLElement>('*')].find((e) => e.style.transform.includes('rotate('))!;
  const [, ty] = /translate\(-50%, (-?[\d.]+)px\)$/.exec(wrap.style.transform)!;
  return Number(ty) + 2 + 0.925 * 40;
}
/** 같은 글을 그렸을 때 자리점에서 기준선까지(px, 아래가 +) */
const drawn = (text: string, just: { h: number; v: number }) => {
  const at = { x: 0, y: 0 };
  return -new TextEngine(null).layoutText({ text, insert: at, alignPoint: at, height: H, rotation: 0, widthFactor: 1, oblique: 0, generation: 0, halign: just.h, valign: just.v }).glyphs[0]!.m[5] * SCALE;
};

describe('도면 위 편집기의 중간(M)', () => {
  it.each(['gyp', 'Ag', 'ABC', '가나'])('「%s」: 편집기와 그림의 기준선이 같다', (text) => {
    expect(Math.abs(baselineAt(text, { h: 4, v: 0 }) - drawn(text, { h: 4, v: 0 }))).toBeLessThan(0.1);
  });
  it('짧은 글은 상자의 최소 폭 안에서 고른 자리맞추기 쪽에 놓인다', () => {
    for (const [h, want] of [[0, 'left'], [1, 'center'], [4, 'center'], [2, 'right']] as const) {
      open('i', { h, v: 0 });
      expect(document.querySelector<HTMLElement>('.te-p')!.style.textAlign).toBe(want);
      ed!.cancel();
      document.body.replaceChildren();
    }
  });
  it('내림 글자가 든 글의 중간(M)은 중간 중심(MC)보다 기준선이 위다, 없는 글은 같다', () => {
    expect(baselineAt('gyp', { h: 1, v: 2 })).toBeCloseTo(14, 1);
    expect(baselineAt('gyp', { h: 4, v: 0 })).toBeLessThan(13);
    expect(baselineAt('ABC', { h: 4, v: 0 })).toBeCloseTo(14, 1);
  });
});
