// @vitest-environment jsdom
/**
 * 746차(표는 docs/CHANGELOG.md 746차 절).
 *  (가) 휴대폰 편집 화면에서 「객체 선택:」을 끝내거나 <기본값>을 받거나 명령을 그만둘 단추가 없었다(화면 자판은 입력 칸을 눌러야 뜬다) — 명령행의 「완료」·Enter·✕.
 *  (나) LAYCUR·LAYMCH·CHPROP·CHANGE가 끝나도 고른 것이 남아 다음 편집 명령이 앞에서 고른 것으로 돌았다(745차 COPY와 같은 처지).
 *  (다) 예제 도면을 그대로 DWG로 저장하면 「쓸 수 없는 객체 28개를 뺐습니다」만 나와 도형이 빠진 것처럼 읽혔다.
 *  (라) 배치 맞춤 보기에서 용지 아래(표제란)가 떠 있는 명령행 밑이었다 / 플롯 창의 고르기 칸 셋만 브라우저 기본 모양이었다.
 *  (마) 꺼진 단추(플롯 창 「윈도우(O)<」)와 대화 상자의 꺼진 칸이 켜진 것과 똑같이 보였다.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerDrawCommands } from '../../src/app/draw';
import { registerLayerToolCommands } from '../../src/app/laytools';
import { registerModifyCommands } from '../../src/app/modify';
import { registerPropCommands } from '../../src/app/propcmds';
import { saveLosses, unseenDropNote } from '../../src/app/saveloss';
import { CadView } from '../../src/app/view';
import { type CircleEntity, type LineEntity, MODEL_SPACE } from '../../src/core/model';
import { writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 앱은 가짜 화면, (라)는 진짜 CadView의 맞춤 셈만
  const real = await orig<{ CadView: { prototype: object } }>();
  return { ...real, CadView: Object.assign(FakeView, { real: real.CadView }) };
});
// 진짜 명령행을 문서에 붙여 쓴다(makeApp은 부모로 빈 객체를 준다)
vi.mock('../../src/app/commandline', async (orig) => {
  const real = await orig<{ CommandLine: new (p: HTMLElement, h: unknown) => object }>();
  return { ...real, CommandLine: class extends real.CommandLine { constructor(_p: unknown, host: unknown) { super(document.body, host); } } };
});
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** 선 하나(도면층 0)와 도면층 「벽」이 든 도면 */
function setup(): { h: RealApp; line: string } {
  const h = makeApp();
  registerDrawCommands(h.app);
  registerModifyCommands(h.app);
  registerLayerToolCommands(h.app);
  registerPropCommands(h.app);
  h.app.osnapOn = h.app.polarOn = h.app.otrackOn = h.app.dynOn = false;
  h.app.edits.attach(h.st);
  h.doc.layers.set('벽', { ...h.doc.layers.get('0')!, name: '벽', handle: h.st.session.newHandle() });
  const base = { layer: '0', color: { aci: 256 }, linetype: 'ByLayer', lineweight: -1, ltscale: 1, transparency: -1, owner: h.doc.blocks.get(MODEL_SPACE)!.recordHandle };
  const line = { ...base, type: 'LINE', handle: h.st.session.newHandle(), start: { x: 0, y: 0, z: 0 }, end: { x: 10, y: 0, z: 0 } } as unknown as LineEntity;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: line }] });
  return { h, line: line.handle };
}
const ents = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities;
const prompt = (h: RealApp) => h.app.pendingInput?.prompt ?? '';
async function run(h: RealApp, cmd: string, ...steps: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    h.app.submitInput(s);
    await settle();
  }
}

describe('746차 (가): 명령행의 완료·Enter·취소 단추', () => {
  const keys = () => document.querySelector<HTMLElement>('.cmd-keys')!;
  const labels = () => (keys().hidden ? null : [...keys().querySelectorAll('button')].map((b) => b.textContent || b.title));
  /** detail 0은 키보드·화면 낭독기, 1은 새 누름, 2는 같은 자리의 이어진 둘째 누름 */
  const press = async (i: 0 | 1, detail = 1) => {
    keys().querySelectorAll('button')[i]!.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
    await settle();
  };

  it('「객체 선택:」은 완료로 끝나 다음 물음으로 가고, 명령이 없으면 단추도 없다', async () => {
    const { h, line } = setup();
    expect(labels()).toBeNull();
    await run(h, 'MOVE');
    expect(prompt(h)).toBe('객체 선택:');
    expect(labels()).toEqual(['완료', '취소']);
    h.app.setSelection([line]);
    await press(0);
    expect(prompt(h)).toContain('기준점 지정');
    expect(labels()).toEqual(['Enter', '취소']);
    // 이어진 둘째 누름은 그다음 물음의 기본값(변위)까지 받지 않는다
    await press(0, 2);
    expect(prompt(h)).toContain('기준점 지정');
    h.app.submitInput('0,0');
    await settle();
    h.app.submitInput('0,10');
    await settle();
    expect((ents(h)[0] as LineEntity).start.y).toBe(10);
    expect(labels()).toBeNull();
    // 지우기는 완료 한 번으로 끝. 단추에 있던 초점은 단추가 숨으며 입력 칸으로
    await run(h, 'ERASE');
    h.app.setSelection([line]);
    keys().querySelector('button')!.focus();
    await press(0, 0);
    expect(document.activeElement?.className).toBe('cmd-input');
    expect(ents(h).length).toBe(0);
    expect(labels()).toBeNull();
  });

  it('친 글이 있으면 그 글을, 비었으면 <기본값>을 넣고, ✕는 명령을 그만둔다', async () => {
    const { h } = setup();
    await run(h, 'CIRCLE', '0,0');
    const input = document.querySelector<HTMLInputElement>('.cmd-input')!;
    input.value = '7';
    await press(0);
    expect((ents(h)[1] as CircleEntity).radius).toBe(7);
    // 직전 반지름이 기본값
    await run(h, 'CIRCLE', '50,0');
    expect(prompt(h)).toMatch(/<7(\.0+)?>/);
    await press(0);
    expect((ents(h)[2] as CircleEntity).radius).toBe(7);
    // LINE은 Enter로 끝나고 그린 것이 남는다
    await run(h, 'LINE', '0,20', '10,20');
    await press(0);
    expect(h.app.busyCommand).toBeNull();
    expect(ents(h).length).toBe(4);
    await run(h, 'LINE', '0,30');
    input.value = '5';
    await press(1);
    expect(h.app.busyCommand).toBeNull();
    expect(input.value).toBe('');
    expect(ents(h).length).toBe(4);
  });

  it('차례는 물음 → 입력 칸 → 완료 → 취소, 누르기는 입력 칸 초점을 지키고, 손가락 기기에서만 44px로 보인다', () => {
    setup();
    const row = document.querySelector('.cmd-row')!;
    expect([...row.children].map((e) => e.className)).toEqual(['cmd-prompt', 'cmd-input', 'cmd-keys']);
    for (const b of keys().querySelectorAll('button')) {
      expect(b.type).toBe('button');
      const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
      b.dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
    }
    const css = read('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/\n\.cmd-keys \{\s*display: none;/);
    expect(css).toMatch(/\n\.cmd-keys \.btn \{[^}]*min-width: 44px;\s*min-height: 44px;/);
    expect(css).toMatch(/@media \(pointer: coarse\) \{[^@]*\n {2}\.cmd-keys \{\s*display: inline-flex;/);
    // 보기 모드(고치기 금지)에서는 명령행째 숨는다
    expect(css).toMatch(/#app\.view-mode \.cmdline,[^{]*\{\s*display: none !important;/);
  });

  it('단추 글은 네 사전에 있고 물음의 기본값 「<완료>:」와 같은 낱말', () => {
    for (const l of ['en', 'de', 'ja', 'zh-CN']) {
      const d = JSON.parse(read(`site/locales/${l}.json`)) as Record<string, string>;
      expect(`<${d['완료']}>:`, l).toBe(d['<완료>:']);
      expect(d['취소'], l).toBeTruthy();
    }
  });
});

describe('746차 (나): 특성·도면층을 바꾼 뒤 고른 것', () => {
  it.each([
    ['LAYCUR', []],
    ['LAYMCH', ['N', '벽']],
    ['CHPROP', ['C', '1', '']],
    ['CHANGE', ['P', 'C', '1', '']],
  ] as [string, string[]][])('%s: 고치고 끝나면 풀고, 고친 것이 없으면 그대로', async (cmd, steps) => {
    const { h, line } = setup();
    h.app.setSelection([line]);
    // 이미 그 도면층·아무 특성도 고르지 않음: 바뀐 것이 없어 고른 것이 남는다
    if (cmd === 'LAYMCH') await run(h, cmd, 'N', '0');
    else if (cmd === 'LAYCUR') await run(h, cmd);
    else await run(h, cmd, ...(cmd === 'CHANGE' ? ['P', ''] : ['']));
    expect(h.app.busyCommand).toBeNull();
    expect([...h.st.selection]).toEqual([line]);
    if (cmd === 'LAYCUR') h.st.session.commit({ label: 'TEST', ops: [{ kind: 'header', name: '$CLAYER', before: '0', after: '벽' }] });
    await run(h, cmd, ...steps);
    expect(h.app.busyCommand).toBeNull();
    const e = ents(h)[0]!;
    if (cmd.startsWith('LAY')) expect(e.layer).toBe('벽');
    else expect(e.color.aci).toBe(1);
    expect(h.st.selection.size).toBe(0);
  });
});

describe('746차 (다): 손대지 않은 예제 도면을 DWG로 저장', () => {
  it('묻지 않고, 뺀 것의 이름·개수와 도면 그림이 그대로임을 적는다', () => {
    const doc = readDxf(new Uint8Array(readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'))));
    const { warnings } = writeDwg(doc, { version: 'AC1032' });
    expect(saveLosses(warnings)).toEqual([]);
    expect(warnings.map((w) => unseenDropNote(w)).filter(Boolean)).toEqual(['2D 도면 그림에 쓰지 않는 객체 28개는 저장하지 못했습니다(재료 3, 비주얼 스타일 25). 도면 그림은 그대로입니다.']);
  });

  it('도형·다른 객체가 섞였거나 종류를 모르면 그대로임을 말하지 않는다', () => {
    const w = (types?: Record<string, number>, code = 'dwg.write_object_dropped') => ({ code, message: 'x', count: 1, ...(types ? { detail: { types } } : {}) });
    expect(unseenDropNote(w({ MATERIAL: 3, BLOCKXYPARAMETER: 1 }))).toBeNull();
    expect(unseenDropNote(w({ MATERIAL: 3, XRECORD: 1 }))).toBeNull();
    expect(unseenDropNote(w())).toBeNull();
    expect(unseenDropNote(w({ MATERIAL: 3 }, 'dwg.write_entity_dropped'))).toBeNull();
    expect(unseenDropNote(w({ VISUALSTYLE: 2 }), (s) => `[${s}]`)).toBe('[2D 도면 그림에 쓰지 않는 객체 2개는 저장하지 못했습니다([비주얼 스타일] 2). 도면 그림은 그대로입니다.]');
  });
});

describe('746차 (라): 배치 맞춤 보기와 플롯 창', () => {
  /** 진짜 CadView의 맞춤 셈: 보기 1280 × 560, 용지 420 × 297(원점 0,0). 용지의 화면 위·아래 끝과 폭을 돌려준다 */
  const fit = (o: { model?: boolean; cover?: number | null; w?: number; h?: number; all?: boolean }) => {
    const Real = (CadView as unknown as { real: { prototype: object } }).real;
    const cams = new Map([['S', { cx: 0, cy: 0, scale: 1 }]]);
    const h = o.h ?? 560;
    const v = Object.assign(Object.create(Real.prototype) as Record<string, unknown>, {
      w: o.w ?? 1280, h, events: null, requestRender: () => {}, fitCover: () => (o.cover ? { x0: 0, x1: 700, y0: o.cover, y1: h - 12 } : null),
      state: { space: 'S', isModel: !!o.model, msVp: null, cameras: cams, prevCameras: new Map(), scenes: new Map() },
      spaceBounds: () => ({ minX: 0, minY: 0, maxX: 420, maxY: 297 }),
    }) as unknown as { zoomExtents(r?: boolean): void; zoomAll(l: unknown): void };
    if (o.all) v.zoomAll({ minX: 0, minY: 0, maxX: 420, maxY: 297 });
    else v.zoomExtents(false);
    const c = cams.get('S')!;
    return { top: h / 2 - (297 - c.cy) * c.scale, bottom: h / 2 - (0 - c.cy) * c.scale, scale: c.scale, cx: c.cx };
  };

  it('용지 아래가 명령행 밑이면 명령행 위에 다시 맞추고, 겹치지 않거나 모형이면 전과 같다', () => {
    const before = fit({ cover: null });
    expect(before.bottom).toBeCloseTo(537.6, 6);
    for (const all of [false, true]) {
      const r = fit({ cover: 467, all });
      expect(r.bottom).toBeLessThanOrEqual(467);
      expect(r.top).toBeCloseTo(467 - r.bottom, 6);
      expect(r.cx).toBe(210);
    }
    expect(fit({ cover: 467, model: true })).toEqual(before);
    // 세로 휴대폰: 폭에 맞아 용지가 명령행 위에서 끝난다
    expect(fit({ cover: 525, w: 375, h: 616 })).toEqual(fit({ cover: null, w: 375, h: 616 }));
    // 눕힌 휴대폰: 명령행이 1/3 넘게 덮으면 줄이지 않는다
    expect(fit({ cover: 100, w: 812, h: 190 })).toEqual(fit({ cover: null, w: 812, h: 190 }));
  });

  it('꺼진 단추와 대화 상자의 꺼진 칸은 흐리다 — 플롯 창 「윈도우(O)<」가 켜진 것처럼 보였다', () => {
    const css = read('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = /\n(\.btn:disabled,\s*\.dialog :is\([^{]+\):disabled) \{([^}]*)\}/.exec(css);
    expect(rule?.[2]).toMatch(/opacity: 0\.45;\s*cursor: default;/);
    // 마우스를 올린 색(.btn:hover)보다 뒤, 파란 확인 단추(.btn.primary)보다 앞
    expect(css.indexOf('\n.btn:hover {')).toBeLessThan(rule!.index);
    expect(css.indexOf('\n.btn.primary {')).toBeGreaterThan(rule!.index);
  });

  it('상자 묶음에 바로 든 고르기 칸(용지 크기·플롯 스타일·도면 방향)도 줄에 든 칸과 같은 모양', () => {
    expect(read('src/app/mgr-ui.ts')).toMatch(/\.mgr-row select,\.mgr-group > select,[^{]*\{height:28px;[^}]*background:var\(--bg-input\)/);
  });
});
