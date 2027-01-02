// @vitest-environment jsdom
/**
 * 740차: 덧그림 캔버스 글꼴(SKP 536차 꼴).
 * 캔버스 2D font는 CSS font 값만 읽고, 그렇게 읽지 못하는 값(var() 같은 CSS 전용 꼴이 든 값)은 통째로 버린다 — 글꼴·크기가 앞 값 그대로 남는다
 * (HTML 표준 canvas 「Text styles」 font 설정: CSS <'font'> 값으로 읽되 「property-independent style sheet syntax」는 받지 않고, 틀린 값은 무시).
 * 덧그림의 세 자리가 「크기px var(--font, sans-serif)」를 넣어 브라우저에서는 늘 처음 값 10px sans-serif로 그려졌다:
 * 가) UCS 아이콘 X·Y(view.ts drawUcsIcon — 10px, 크기는 맞았고 글꼴만 앱 UI 글꼴이 아니었다)
 * 나) 블록 편집기 기준점 글(view.ts renderOverlay — 11px이어야 하는데 10px)
 * 다) 구속 글(constraints-draw.ts — 문자 높이를 따라 10~16px이어야 하는데 늘 10px. 바탕 칸·자물쇠는 제 크기라 큰 칸에 작은 글이 떴다)
 * 고침: canvasUiFont(px)(view.ts) — CSS 변수 --font의 실제 값(화면 언어마다 다르다 — styles.css :root·html:lang(ja)·html:lang(zh-CN))을 읽어
 * 「크기px 글꼴 목록」으로 넣는다. jsdom 캔버스는 font를 검사하지 않으므로 넣은 값 그대로를 견준다(CSS 전용 꼴 없음 + 계산한 크기 + 그 언어의 --font 목록).
 * 라) 소스 가드: src의 캔버스 font 대입에 var(·calc(·env(·attr(가 없다.
 * 마) 741차: 블록 미리보기(blockpreview.ts 11px)와 참조 편집 미리보기(refedit-ui.ts 12px)의 앱 글 「미리보기 없음」도 canvasUiFont — 전에는 날 sans-serif라
 *    일본어·중국어 화면에서 앱 글꼴 목록이 아닌 브라우저 기본 산세리프로 그려졌다. 문자 스타일 견본(styledlg.ts)의 sans-serif는 도면 글꼴로 배치하지 못할 때만의 대비라 그대로
 * 진짜 CadView(그리기 틀 GL만 가짜 — 아무것도 하지 않음), 덧그림 캔버스는 넣은 font와 fillText 글만 적는 기록기. 끝에 가짜를 원래 서술자로 되돌린다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { drawGeometry } from '../../src/app/blockpreview';
import { paintConstraintGlyphs } from '../../src/app/constraints-draw';
import { DocState } from '../../src/app/docstate';
import { refEditDialog } from '../../src/app/refedit-ui';
import { CadView, type Pt, canvasUiFont } from '../../src/app/view';
import type { ConstraintGlyphs } from '../../src/edit/constraint/glyphs';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';

/** 그리기 틀(GL) 대신 아무것도 하지 않는 것 */
vi.mock('../../src/render/webgl', async (orig) => {
  const noop: object = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
  return {
    ...(await orig<object>()),
    GLRenderer: class {
      constructor() {
        return new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' || k === 'then' ? undefined : () => noop) });
      }
    },
  };
});

const ROOT = process.cwd();
const css = readFileSync(join(ROOT, 'src/styles.css'), 'utf8');
/** styles.css에서 --font를 정하는 덩이(선택자 + 값) — 시험 문서에 그대로 넣는다 */
const FONT_RULES = [...css.matchAll(/([^{}]+)\{[^{}]*?--font:\s*([^;]+);/g)].map((m) => ({ sel: m[1]!.replace(/\/\*[\s\S]*?\*\//g, '').trim(), value: m[2]!.trim() }));
const familyOf = (sel: string) => FONT_RULES.find((r) => r.sel === sel)!.value;
/** 캔버스가 받지 못하는 CSS 전용 꼴 */
const CSS_ONLY = /\b(?:var|calc|env|attr)\(/i;

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

const undo: (() => void)[] = [];
function patch(o: object, name: string, value: unknown): void {
  const had = Object.getOwnPropertyDescriptor(o, name);
  Object.defineProperty(o, name, { configurable: true, writable: true, value });
  undo.push(() => (had ? Object.defineProperty(o, name, had) : Reflect.deleteProperty(o, name)));
}

/** 덧그림 캔버스 기록기: 넣은 font 값과 그 값으로 그린 글(save·restore는 font만 쌓는다 — 다른 그리기는 아무것도 하지 않음) */
function recorder() {
  const drawn: { text: string; font: string }[] = [];
  const stack: string[] = [];
  let font = '10px sans-serif';
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => {
      if (k === 'font') return font;
      if (k === 'save') return () => void stack.push(font);
      if (k === 'restore') return () => void (font = stack.pop() ?? font);
      if (k === 'fillText') return (s: string) => void drawn.push({ text: String(s), font });
      if (k === 'measureText') return (s: string) => ({ width: String(s).length * 6 });
      return k in t ? t[k] : () => {};
    },
    set: (t, k: string, v) => {
      if (k === 'font') font = String(v);
      else t[k] = v;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn };
}

let style: HTMLStyleElement;
beforeAll(() => {
  style = document.head.appendChild(document.createElement('style'));
  style.textContent = FONT_RULES.map((r) => `${r.sel} { --font: ${r.value}; }`).join('\n');
  // jsdom에 없는 것(진짜 CadView 생성자가 쓴다)
  if (typeof globalThis.ResizeObserver !== 'function')
    patch(
      globalThis,
      'ResizeObserver',
      class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
      },
    );
});
afterAll(() => {
  style.remove();
  document.documentElement.removeAttribute('lang');
  for (const f of undo.reverse()) f();
});

/** 진짜 CadView 하나(덧그림 캔버스는 기록기) */
function makeView(): { v: CadView; st: DocState; drawn: { text: string; font: string }[] } {
  const rec = recorder();
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = (() => rec.ctx) as never;
  let v: CadView;
  try {
    v = new CadView(document.body.appendChild(document.createElement('div')));
  } finally {
    HTMLCanvasElement.prototype.getContext = get;
  }
  const st = new DocState(1, createNewDocument('metric'), 't.dwg', 0, 0);
  v.setState(st);
  return { v, st, drawn: rec.drawn };
}
const renderOverlay = (v: CadView) => (v as unknown as { renderOverlay(): void }).renderOverlay();

describe('styles.css의 --font(시험 문서에 넣은 것)', () => {
  it(':root·일본어·중국어(간체) 셋이 있고, 값에 CSS 전용 꼴이 없다', () => {
    expect(FONT_RULES.map((r) => r.sel)).toEqual([':root', 'html:lang(ja)', 'html:lang(zh-CN)']);
    for (const r of FONT_RULES) expect(r.value, r.sel).not.toMatch(CSS_ONLY);
  });
});

describe.each([
  ['', ':root'],
  ['ja', 'html:lang(ja)'],
  ['zh-CN', 'html:lang(zh-CN)'],
])('화면 언어 %s', (lang, sel) => {
  beforeAll(() => {
    if (lang) document.documentElement.lang = lang;
    else document.documentElement.removeAttribute('lang');
  });
  const fam = () => familyOf(sel);

  it('canvasUiFont: 크기px + 그 언어의 --font 목록(CSS 전용 꼴 없음)', () => {
    expect(canvasUiFont(10)).toBe(`10px ${fam()}`);
    expect(canvasUiFont(13.5)).toBe(`13.5px ${fam()}`);
    expect(canvasUiFont(11)).not.toMatch(CSS_ONLY);
  });

  it('가) UCS 아이콘 X·Y는 10px UI 글꼴', () => {
    const { v, drawn } = makeView();
    drawn.length = 0;
    renderOverlay(v);
    const xy = drawn.filter((d) => d.text === 'X' || d.text === 'Y');
    expect(xy.map((d) => d.text)).toEqual(['X', 'Y']);
    for (const d of xy) {
      expect(d.font, d.text).not.toMatch(CSS_ONLY);
      expect(d.font, d.text).toBe(`10px ${fam()}`);
    }
  });

  it('나) 블록 편집기 기준점 글은 11px UI 글꼴', () => {
    const { v, st, drawn } = makeView();
    st.blockEdit = { name: '*Model_Space', key: tableKey(MODEL_SPACE), back: MODEL_SPACE, depth: 1 };
    drawn.length = 0;
    renderOverlay(v);
    // UCS 아이콘은 블록 편집기에서 그리지 않는다 — 글 하나가 기준점 글
    expect(drawn).toHaveLength(1);
    expect(drawn[0]!.font).not.toMatch(CSS_ONLY);
    expect(drawn[0]!.font).toBe(`11px ${fam()}`);
  });

  it('다) 구속 글은 문자 높이를 따른 10~16px UI 글꼴(바탕 칸 높이와 같은 크기)', () => {
    const { ctx, drawn } = recorder();
    const rects: number[][] = [];
    (ctx as unknown as { fillRect: (...a: number[]) => void }).fillRect = (...a: number[]) => void rects.push(a);
    // 월드 1 = 화면 2px(y는 아래로)
    const W = (x: number, y: number): Pt => ({ x: x * 2, y: -y * 2 });
    const text = (id: number, size: number, lock: boolean) => ({ x: id * 100, y: 0, text: `d${id}=${size}`, size, align: 'center' as const, lock, reference: false, id });
    const gl: ConstraintGlyphs = { bars: [], icons: [], coincident: [], dims: [], arrows: [], locks: [], texts: [text(1, 2, true), text(2, 6, false), text(3, 20, true)] };
    paintConstraintGlyphs(ctx, gl, W, true);
    // 화면 높이 = 문자 높이 × 2 × 1.05, 10~16으로 자름
    const px = [10, 2 * 6 * 1.05, 16];
    expect(drawn.map((d) => d.text)).toEqual(['d1=2', 'd2=6', 'd3=20']);
    drawn.forEach((d, i) => {
      expect(d.font, d.text).not.toMatch(CSS_ONLY);
      expect(d.font, d.text).toBe(`${px[i]}px ${fam()}`);
      // 바탕 칸 높이(size + 2)와 글 크기가 같은 size에서 나온다
      expect(rects[i]![3], d.text).toBeCloseTo(px[i]! + 2, 9);
    });
  });

  it('마) 블록 미리보기의 「미리보기 없음」은 11px UI 글꼴(741차)', () => {
    const { ctx, drawn } = recorder();
    const cv = document.createElement('canvas');
    cv.getContext = (() => ctx) as never;
    drawGeometry(cv, null, '#fff');
    expect(drawn).toEqual([{ text: '미리보기 없음', font: `11px ${fam()}` }]);
  });

  it('마) 참조 편집 상자의 「미리보기 없음」은 12px UI 글꼴(741차)', async () => {
    const { ctx, drawn } = recorder();
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => ctx) as never;
    try {
      void refEditDialog([{ label: 'A', depth: 0, kind: 'block', preview: () => null }], { unique: true, attdefs: false, lock: true }, 'auto');
      await vi.waitFor(() => expect(drawn.length).toBeGreaterThan(0));
    } finally {
      HTMLCanvasElement.prototype.getContext = get;
      for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
    }
    expect([...new Set(drawn.map((d) => `${d.text}|${d.font}`))]).toEqual([`미리보기 없음|12px ${fam()}`]);
  });
});

describe('라) 소스 가드: 캔버스 font 대입에 CSS 전용 꼴이 없다', () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.ts$/.test(n)) files.push(p);
    }
  };
  walk(join(ROOT, 'src'));

  it('src의 「.font = …」 줄에 var(·calc(·env(·attr(가 없고, 앱 글 스물일곱 자리(833차 늘고 준 데의 + · −, 832차 구역의 이름, 830차 기구를 옮길 거리, 829차 바른 벽의 높이, 828차 지붕의 변의 번호와 포장의 번호 · 이름과 넓이 셋, 827차 지붕의 선의 이름 · 면의 번호와 넓이 셋, 824차 가장 먼 점의 거리, 823차 점마다의 밝기, 822차 회로의 번호, 819차 벽의 글자, 811차 센 단의 번호, 808차 센 기호의 번호, 803차 넣지 않은 점의 번호와 잰 차, 802차 읽지 못한 벽의 번호, 777차 방의 번호표, 788차 비교 화면의 번호 둘, 801차 만들 배치의 그림의 글)는 canvasUiFont — 날 sans-serif는 문자 스타일 견본(도면 글꼴)의 대비 하나', () => {
    const bad: string[] = [];
    const raw: string[] = [];
    let ui = 0;
    for (const f of files) {
      const lines = readFileSync(f, 'utf8').split('\n');
      lines.forEach((l, i) => {
        if (!/\.font\s*=(?!=)/.test(l)) return;
        if (CSS_ONLY.test(l)) bad.push(`${f.slice(ROOT.length + 1)}:${i + 1}: ${l.trim()}`);
        if (/\.font\s*=\s*canvasUiFont\(/.test(l)) ui++;
        if (/\bsans-serif\b/.test(l)) raw.push(f.slice(ROOT.length + 1));
      });
    }
    expect(bad).toEqual([]);
    expect(ui).toBe(27);
    expect(raw).toEqual(['src/app/textedit/styledlg.ts']);
  });
});
