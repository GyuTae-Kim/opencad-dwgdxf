// @vitest-environment jsdom
/**
 * 745차: 한국어 화면에서 예제 도면으로 늘 하는 일을 차례로 눌러 보고 찾은 어긋남(표는 docs/CHANGELOG.md 745차 절).
 *  (가) COPY가 끝나도 고른 객체가 남아 다음 편집 명령(ROTATE 등)이 「객체 선택」을 건너뛰고 앞에서 고른 것으로 돌았다(MOVE·ROTATE·MIRROR는 푼다).
 *      COPYM·REVERSE·JUSTIFYTEXT도 같았다 — 명령 표의 deselect 하나로 맞춤.
 *  (나) 자르기처럼 마우스 아래 객체를 고치면 바뀌기 전 도형의 강조가 마우스를 움직일 때까지 남았다.
 *  (다) 명령행에 수 하나를 치고 Enter하면 제목에 그 수가 든 명령(CMDDIA·SNAPSTYL)이 돌았다.
 *  (라) 예제 도면의 현재 치수 스타일이 만든 도구의 기본값(DIMLFAC 100·글 0.25)이라 새로 넣은 치수가 100배 값에 보이지 않는 글이었고, A3 배치가 왼쪽 치수를 잘랐다.
 *  (마) 손가락 기기의 글 칸 16px 규칙을 뒤의 font: inherit이 덮었다 / 휴대폰 편집 화면에 되돌리기 단추가 없었다 / 표 스타일 수정의 칸이 이름 열에 밀려 잘렸다.
 *  (바) 명령이 도는 중 Ctrl+Z·되돌리기 단추가 명령을 끊고 그 명령이 그린 것을 모두 걷었다 — 「명령 취소(U)」를 묻는 명령이면 마지막 한 단계만.
 * 초점이 명령행·고르기 칸에 남은 때의 Ctrl+Z 등은 reserved459.test.ts.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerCommands } from '../../src/app/commands';
import { DocState } from '../../src/app/docstate';
import { registerDrawCommands } from '../../src/app/draw';
import { bindCommitHooks } from '../../src/app/hooks';
import { registerModifyCommands } from '../../src/app/modify';
import { registerModify2Commands } from '../../src/app/modify2';
import { type DimensionEntity, type Entity, type LineEntity, MODEL_SPACE, type TextEntity } from '../../src/core/model';
import { readDxf } from '../../src/io/dxf/reader';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));

HTMLCanvasElement.prototype.getContext = (() => null) as never;
const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

/** 선 하나와 문자 하나가 든 도면 */
function setup(): { h: RealApp; line: string; text: string } {
  const h = makeApp();
  registerCommands(h.app);
  registerDrawCommands(h.app);
  registerModifyCommands(h.app);
  registerModify2Commands(h.app);
  h.app.osnapOn = h.app.polarOn = h.app.otrackOn = h.app.dynOn = false;
  h.app.edits.attach(h.st);
  const base = { layer: '0', color: { aci: 256 }, linetype: 'ByLayer', lineweight: -1, ltscale: 1, transparency: -1, owner: h.doc.blocks.get(MODEL_SPACE)!.recordHandle };
  const line = { ...base, type: 'LINE', handle: h.st.session.newHandle(), start: { x: 0, y: 0, z: 0 }, end: { x: 10, y: 0, z: 0 } } as unknown as LineEntity;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: line }] });
  const text = { ...base, type: 'TEXT', handle: h.st.session.newHandle(), insert: { x: 0, y: 20, z: 0 }, align: null, height: 2.5, text: 'ABC', rotation: 0, widthFactor: 1, oblique: 0, style: 'Standard', halign: 0, valign: 0, generation: 0 } as unknown as TextEntity;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: text }] });
  return { h, line: line.handle, text: text.handle };
}
const count = (h: RealApp) => h.doc.blocks.get(MODEL_SPACE)!.entities.length;
const prompt = (h: RealApp) => h.app.pendingInput?.prompt ?? '';
/** 명령을 띄우고 글을 차례로 친다(「⎋」는 Esc) */
async function type(h: RealApp, cmd: string, ...steps: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (s === '⎋') h.app.cancel();
    else h.app.submitInput(s);
    await settle();
  }
}

describe('745차 (가): 복사가 끝나면 고른 것을 푼다', () => {
  it.each([
    ['Enter로 끝냄', ['0,0', '0,10', ''], 1],
    ['종료(E)', ['0,0', '0,10', '0,20', 'E'], 2],
    ['Esc로 끝냄', ['0,0', '0,10', '⎋'], 1],
    ['변위(D)', ['D', '0,10'], 1],
  ] as [string, string[], number][])('COPY — %s: 복사본이 생기고 고른 것 0, 다음 ROTATE는 객체를 묻는다', async (_n, steps, made) => {
    const { h, line } = setup();
    const n = count(h);
    h.app.setSelection([line]);
    await type(h, 'COPY', ...steps);
    expect(h.app.pendingInput).toBeFalsy();
    expect(count(h) - n).toBe(made);
    expect([...h.st.selection]).toEqual([]);
    // 이전(P)으로는 다시 고를 수 있다
    expect(h.app.lastSelection).toEqual([line]);
    await type(h, 'ROTATE');
    expect(prompt(h)).toMatch(/^객체 선택/);
  });

  it('아무것도 복사하지 않고 Esc하면 고른 것이 그대로고(MOVE와 같음), 복사 중 다른 명령을 시작하면 그 명령이 고른 것을 이어 쓴다(전과 같음)', async () => {
    const { h, line } = setup();
    h.app.setSelection([line]);
    await type(h, 'COPY', '0,0', '⎋');
    expect([...h.st.selection]).toEqual([line]);
    await type(h, 'COPY', '0,0', '0,10');
    await type(h, 'ROTATE');
    expect([...h.st.selection]).toEqual([line]);
    expect(prompt(h)).toMatch(/^기준점 지정/);
  });

  it('COPYM·REVERSE·JUSTIFYTEXT도 고치고 나면 고른 것 0', async () => {
    const { h, line, text } = setup();
    const left: string[] = [];
    for (const [cmd, hd, steps] of [['COPYM', line, ['0,0', '0,10', '']], ['REVERSE', line, []], ['JUSTIFYTEXT', text, ['C']]] as [string, string, string[]][]) {
      const top = h.st.session.undoTop();
      h.app.setSelection([hd]);
      await type(h, cmd, ...steps);
      expect(h.app.pendingInput, `${cmd} 끝남`).toBeFalsy();
      expect(h.st.session.undoTop(), `${cmd}이 도면을 고침(시험 전제)`).not.toBe(top);
      if (h.st.selection.size) left.push(cmd);
      h.app.setSelection([]);
    }
    expect(left).toEqual([]);
  });
});

describe('745차 (바): 명령이 도는 중의 되돌리기', () => {
  it('Ctrl+Z·명령 취소 단추(undoStep)는 「명령 취소(U)」를 묻는 LINE에서 마지막 선분 하나만 되돌리고 명령은 이어진다. 묻지 않으면 도면 되돌리기', async () => {
    const { h } = setup();
    const n = count(h);
    await type(h, 'LINE', '0,0', '10,0', '10,10', '0,10');
    expect(count(h) - n).toBe(3);
    h.app.undoStep();
    await settle();
    expect(count(h) - n).toBe(2);
    expect(prompt(h)).toMatch(/^다음 점 지정/);
    // 이어 그린 선은 되돌린 자리에서 시작한다
    h.app.submitInput('5,20');
    await settle();
    expect((h.doc.blocks.get(MODEL_SPACE)!.entities.at(-1) as LineEntity).start).toMatchObject({ x: 10, y: 10 });
    h.app.submitInput('');
    await settle();
    expect(h.app.pendingInput).toBeFalsy();
    h.app.undoStep();
    await settle();
    expect(count(h)).toBe(n);
  });

  it('단축키와 제목 막대의 단추가 그 길로 간다', () => {
    const app = read('src/app/app.ts');
    expect(app).toMatch(/k === 'z' && !ownText && this\.viewStep\(false\)\) \{\s*ev\.preventDefault\(\);\s*this\.undoStep\(\);/);
    expect(read('src/app/ui/shell.ts')).toContain("this.iconBtn('undo', '명령 취소 (Ctrl+Z)', () => app.undoStep(), true)");
  });
});

describe('745차 (나): 고친 객체의 옛 강조', () => {
  it('마우스 아래 객체를 편집하거나 되돌리면 강조를 지운다(다음 움직임에 다시 고른다)', async () => {
    const { h, line } = setup();
    const a = h.app as unknown as { hoverHandle: string | null };
    const o = h.app.view.overlay as unknown as { hover: unknown };
    const on = () => ((a.hoverHandle = line), (o.hover = { old: true }));
    const before = h.doc.entityIndex.get(line) as LineEntity;
    on();
    h.st.session.commit({ label: 'TRIM', ops: [{ kind: 'modify', block: MODEL_SPACE, before, after: { ...before, end: { x: 5, y: 0, z: 0 } } }] });
    expect([a.hoverHandle, o.hover]).toEqual([null, null]);
    on();
    await type(h, 'U');
    expect([a.hoverHandle, o.hover]).toEqual([null, null]);
  });
});

describe('745차 (다): 명령행의 명령 권하기', () => {
  it('수·기호만 치면 제목 속 글자로 찾지 않고, 글자가 있으면 제목으로도 찾는다', () => {
    const { h } = setup();
    const a = h.app as unknown as { suggest(p: string): { name: string }[] };
    h.app.register({ name: 'ZZ745', title: '시험 변수(0 끄기, 1 켜기)', run: () => {} });
    for (const t of ['0', '1', '12.5', '(', ',']) expect(a.suggest(t).map((x) => x.name), `「${t}」`).toEqual([]);
    expect(a.suggest('시험 변수').map((x) => x.name)).toEqual(['ZZ745']);
    expect(a.suggest('ZZ7').map((x) => x.name)).toEqual(['ZZ745']);
  });
});

describe('745차 (라): 예제 도면', () => {
  const sample = () => {
    const b = readFileSync(join(process.cwd(), 'public/samples/opencad-sample.dxf'));
    return readDxf(new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)));
  };

  it('새 선형 치수는 잰 값 그대로이고 도면의 다른 치수와 같은 글 크기다', async () => {
    const h = makeApp();
    registerCommands(h.app);
    const { registerDimCommands } = await import('../../src/app/dimcmds');
    registerDimCommands(h.app);
    h.app.osnapOn = h.app.polarOn = h.app.otrackOn = h.app.dynOn = false;
    const st = new DocState(2, sample(), 'opencad-sample.dxf', 0, 0);
    h.app.edits.attach(st);
    bindCommitHooks(h.app, st);
    h.app.docs.push(st);
    h.app.activate(st);
    const dims = () => st.doc.blocks.get(MODEL_SPACE)!.entities.filter((e): e is DimensionEntity => e.type === 'DIMENSION');
    const height = (d: DimensionEntity) => {
      const t = st.doc.blocks.get(d.block.toUpperCase())?.entities.find((e): e is Entity & { height: number } => e.type === 'MTEXT' || e.type === 'TEXT');
      return t?.height;
    };
    const old = dims();
    expect(st.doc.header.get('$DIMSTYLE')).toBe('ISO-25');
    await type(h, 'DIMLINEAR', '200,0', '217.5,0', '200,-20');
    const made = dims().filter((d) => !old.includes(d));
    expect(made.length).toBe(1);
    expect(made[0]!.measurement).toBeCloseTo(17.5, 9);
    expect(height(made[0]!)).toBe(3);
    // 머리글의 현재 치수 변수가 ISO-25 값과 모두 같아 치수에 재지정이 붙지 않는다
    expect(made[0]!.overrides ?? {}).toEqual({});
    expect(old.map(height)).toContain(3);
  });

  it('A3 배치의 뷰포트가 모형의 치수·볼트 이름까지 담고(1:1), 대칭한 문자는 뒤집히지 않는다', () => {
    const doc = sample();
    const vps = [...doc.entityIndex.values()].filter((e) => e.type === 'VIEWPORT') as unknown as { layer: string; width: number; height: number; viewHeight: number; viewCenter: { x: number; y: number } }[];
    const v = vps.find((x) => x.layer === '뷰포트')!;
    expect(v.height).toBe(v.viewHeight);
    // 왼쪽 치수 글은 x = -14.. , 볼트 이름 M8×30은 x = 282까지
    expect(v.viewCenter.x - v.width / 2).toBeLessThanOrEqual(-15);
    expect(v.viewCenter.x + v.width / 2).toBeGreaterThanOrEqual(285);
    expect(Number(doc.header.get('$MIRRTEXT'))).toBe(0);
  });
});

describe('745차 (마): 휴대폰 화면 규칙(styles.css)', () => {
  const css = read('src/styles.css').replace(/\/\*[\s\S]*?\*\//g, '');

  it('손가락 기기의 글 칸·고르기 칸은 어느 상자에서나 16px(뒤 규칙·인라인 font: inherit이 덮지 못함)', () => {
    const m = /@media \(pointer: coarse\) \{[^@]*?\n {2}(input:not\([^{]*)\{\s*font-size: 16px !important;\s*\}/.exec(css);
    expect(m, '16px 규칙').not.toBeNull();
    const sel = m![1]!.trim();
    for (const [html, want] of [
      ['<input>', true], ['<input type="text">', true], ['<input type="number" style="font:inherit">', true], ['<select></select>', true], ['<textarea></textarea>', true],
      ['<input type="checkbox">', false], ['<input type="radio">', false], ['<input type="range">', false], ['<input type="color">', false], ['<button></button>', false],
    ] as [string, boolean][]) {
      const d = document.createElement('div');
      d.innerHTML = html;
      expect(d.firstElementChild!.matches(sel), html).toBe(want);
    }
    // 그 규칙보다 센 글자 크기(!important)는 다른 곳에 없다
    expect(css.match(/font(?:-size)?:[^;]*!important/g)).toEqual(['font-size: 16px !important']);
  });

  it('480px 아래 편집 화면은 빠른 도구 가운데 명령 취소·복구만 남기고 그 자리를 포트폴리오 링크가 내준다(시작 화면·보기 모드는 전과 같음)', () => {
    const block = /@media \(max-width: 480px\) \{\s*\.qat[\s\S]*?\n\}/.exec(css)?.[0] ?? '';
    const rules = [...block.matchAll(/\n {2}([^{}]+)\{ display: none; \}/g)].map((x) => x[1]!.trim());
    expect(rules.length).toBe(2);
    const shell = read('src/app/ui/shell.ts');
    for (const [n, run] of [['undo', 'app\\.undoStep\\(\\)'], ['redo', "void app\\.run\\('REDO'\\)"]]) expect(shell).toMatch(new RegExp(`this\\.iconBtn\\('${n}', '[^']+', \\(\\) => ${run}, true\\)`));
    const hidden = (cls: string) => {
      document.body.innerHTML = `<div id="app" class="${cls}"><div class="titlebar"><div class="qat"><button class="icon-btn a"></button><button class="icon-btn step b"></button></div><a class="portfolio-link c"></a></div></div>`;
      return ['.a', '.b', '.c'].map((s) => {
        for (let e: Element | null = document.querySelector(s); e && e !== document.body; e = e.parentElement) if (rules.some((r) => e!.matches(r))) return false;
        return true;
      });
    };
    // [다른 넷, 명령 취소·복구, 포트폴리오 링크]가 보이는지. 보기 모드의 .qat은 따로 숨긴다(#app.view-mode .qat)
    expect(hidden('layout-phone')).toEqual([false, true, false]);
    expect(hidden('layout-phone on-start')).toEqual([false, false, true]);
    expect(hidden('layout-phone view-mode')[2]).toBe(true);
    expect(css).toMatch(/#app\.view-mode \.qat \{\s*display: none !important;/);
  });

  it('표 스타일 수정의 셀 종류 칸 셋은 480px 아래에서 폭을 똑같이 나누고 이름은 윗줄에', () => {
    expect(read('src/app/tablecmds.ts')).toContain("h('table', { class: 'ts-grid'");
    expect(css).toMatch(/@media \(max-width: 480px\) \{\s*\.ts-grid tr \{\s*display: grid;\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);\s*\}\s*\.ts-grid tr > :first-child \{\s*grid-column: 1 \/ -1;/);
    // 고르기 칸 줄은 한 줄에 하나씩, 셀 종류 이름을 칸 앞에(넓은 창에서는 숨김 — 머리 줄이 이름)
    expect(css).toMatch(/\.ts-kind \{\s*display: none;/);
    expect(css).toMatch(/\.ts-grid \.ts-pick \{\s*grid-template-columns: minmax\(0, 1fr\);/);
  });

  it('제자리 글 편집기의 도구 띠는 480px 아래에서 묶음 안에서도 줄을 바꾼다(전에는 고르기 칸이 화면 밖으로 나갔다)', () => {
    expect(read('src/app/textedit/style.ts')).toMatch(/@media \(max-width:480px\)\{\.te-bar \.te-grp\{flex-wrap:wrap;max-width:100%\}\.te-bar select\{min-width:0;max-width:100%;field-sizing:content\}\}/);
  });
});
