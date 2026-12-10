// @vitest-environment jsdom
/**
 * 647차: 잠긴 도면층의 객체를 PLOTSTYLE이 바꾸던 것(646차 다음 후보 — 고르기 뒤 잠금 거르기 낱말이 없는 `src/app` 파일 15를
 * 「객체를 바꾸는가·도우미로 이미 거르는가」로 갈랐더니 바꾸면서 거르지 않는 길은 PLOTSTYLE 하나).
 * AutoCAD는 잠긴 도면층의 객체를 고를 수는 있어도 수정 명령에서 뺀다(도면층 잠금 도움말 — 643·644·646차와 같은 근거).
 * PLOTSTYLE은 고른 객체의 플롯 스타일(특성)을 바꾸는 편집이라 643차 CHPROP와 같은 꼴이다.
 * - 틀림(고침): PLOTSTYLE(`app/filecmds-plot.ts`)이 고르기를 거르지 않아 잠긴 도면층 선의 플롯 스타일을 바꿨다 — 이제 `unlockedOnly`(app/layers.ts)로 거른다.
 * - 같음(대조): SETBYLAYER(`app/layerstate-tools.ts`)는 이미 거른다.
 * - 같음(가드): 잠기지 않은 도면층이면 바꾼다. 섞어 고르면 잠기지 않은 것만 바꾼다.
 * 셈 틀: 646차 `lockedit646`(고르기 요청에 핸들로 답함)·truecolor543(상자 확인 단추)·filecmds/pstyles(이름 있는 플롯 스타일 도면).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Layer } from '../../src/core/model';
import { MODEL_SPACE } from '../../src/core/model';
import { convertToNamedOps, isNamedPlotStyleDoc, plotStyleNameOf } from '../../src/edit/filecmds/pstyles';
import { registerFilePlotCommands } from '../../src/app/filecmds-plot';
import { registerLayerToolCommands } from '../../src/app/layerstate-tools';
import { line } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => {
  document.body.replaceChildren();
});

const LOCKED_NOTE = '잠긴 도면층의 객체 1개는 뺐습니다.';

/** 고르기 요청(select)에 그 핸들들로 답함 */
const SEL = { sel: true } as const;
/** 플롯 스타일 상자가 열려 있으면 「다른 이름」에 Thick을 넣고 확인 */
const FORM = { form: true } as const;
type Step = string | typeof SEL | typeof FORM;

/** 도면층 L(locked면 잠금)을 만든 이름 있는 플롯 스타일 도면의 진짜 App */
function makeLockApp(locked: boolean): RealApp {
  const h = makeApp();
  registerFilePlotCommands(h.app, (c) => h.app.register(c));
  registerLayerToolCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const base = h.doc.layers.get('0')!;
  const layer: Layer = { ...structuredClone(base), name: 'L', handle: h.st.session.newHandle(), locked };
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'layer', key: 'L', before: null, after: layer }] });
  // PLOTSTYLE의 전제 — 이름 있는 플롯 스타일 도면(filecmds/pstyles 꼴, 시험 준비)
  h.st.session.commit({ label: 'TEST', ops: convertToNamedOps(h.doc, () => h.st.session.newHandle())!.ops });
  expect(isNamedPlotStyleDoc(h.doc), '이름 있는 플롯 스타일 도면(시험 전제)').toBe(true);
  return h;
}

/** 모형 공간 그 도면층에 빨간 선(색이 ByLayer가 아니어야 SETBYLAYER가 바꿈) */
function addLine(h: RealApp, layer: string): string {
  const e = Object.assign(line(10, 10, 60, 10), { color: { aci: 1 } });
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  e.layer = layer;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  return e.handle;
}

async function feed(h: RealApp, handles: string[], cmd: string, steps: Step[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (s === FORM) {
      const dlg = document.querySelector('.dialog');
      if (dlg) {
        const other = dlg.querySelector('[aria-label="다른 이름(목록에 없으면)"]') as HTMLInputElement;
        other.value = 'Thick';
        other.dispatchEvent(new Event('input', { bubbles: true }));
        (dlg.querySelector('footer .btn.primary') as HTMLButtonElement).click();
        await settle();
      }
      continue;
    }
    if (!h.app.pendingInput) break;
    if (typeof s === 'string') h.app.submitInput(s);
    else {
      const req = (h.app as unknown as { request: { kind: string; resolve(r: unknown): void } | null }).request;
      expect(req?.kind).toBe('select');
      req!.resolve({ handles });
    }
    await settle();
  }
}

interface Case {
  name: string;
  cmd: string;
  steps: Step[];
}

/** 잠금을 거르지 않던 편집 길(고침) */
const CASES: Case[] = [{ name: 'PLOTSTYLE 다른 이름 Thick', cmd: 'PLOTSTYLE', steps: [SEL, FORM] }];

/** 이미 거르는 길(대조) */
const GUARDS: Case[] = [{ name: 'SETBYLAYER 기본값', cmd: 'SETBYLAYER', steps: [SEL, '', ''] }];

async function count(c: Case, locked: boolean): Promise<{ changed: boolean; pending: boolean; dialog: boolean; plot: string | null; out: string[] }> {
  const h = makeLockApp(locked);
  const hd = addLine(h, 'L');
  const before = JSON.stringify(h.doc.entityIndex.get(hd));
  await feed(h, [hd], c.cmd, c.steps);
  const after = JSON.stringify(h.doc.entityIndex.get(hd));
  const r = {
    changed: !h.doc.entityIndex.has(hd) || before !== after,
    pending: !!h.app.pendingInput,
    dialog: !!document.querySelector('.dialog'),
    plot: plotStyleNameOf(h.doc, h.doc.entityIndex.get(hd)?.plotStyle),
    out: h.out().slice(-4),
  };
  console.log(`647 ${c.name} ${locked ? '잠김' : '풀림'}: ${JSON.stringify(r)}`);
  return r;
}

async function lockedKept(c: Case): Promise<void> {
  const r = await count(c, true);
  expect(r.pending).toBe(false);
  expect(r.dialog).toBe(false);
  expect(r.changed).toBe(false);
  expect(r.out.join('\n')).toContain(LOCKED_NOTE);
}

async function unlockedChanged(c: Case): Promise<void> {
  const r = await count(c, false);
  expect(r.pending).toBe(false);
  expect(r.dialog).toBe(false);
  expect(r.changed).toBe(true);
  if (c.cmd === 'PLOTSTYLE') expect(r.plot).toBe('Thick');
}

describe('647차: 잠긴 도면층의 객체 — PLOTSTYLE이 빼고 바꾸지 않음', () => {
  it.each(CASES)('$name', lockedKept);

  it('PLOTSTYLE 섞어 고름 — 잠긴 선은 빼고 도면층 0 선만 Thick', async () => {
    const h = makeLockApp(true);
    const lk = addLine(h, 'L');
    const free = addLine(h, '0');
    const before = JSON.stringify(h.doc.entityIndex.get(lk));
    await feed(h, [lk, free], 'PLOTSTYLE', [SEL, FORM]);
    const out = h.out().slice(-4);
    console.log(`647 PLOTSTYLE 섞임: ${JSON.stringify({ locked: plotStyleNameOf(h.doc, h.doc.entityIndex.get(lk)?.plotStyle), free: plotStyleNameOf(h.doc, h.doc.entityIndex.get(free)?.plotStyle), out })}`);
    expect(h.app.pendingInput).toBeFalsy();
    expect(JSON.stringify(h.doc.entityIndex.get(lk))).toBe(before);
    expect(plotStyleNameOf(h.doc, h.doc.entityIndex.get(free)?.plotStyle)).toBe('Thick');
    expect(out.join('\n')).toContain(LOCKED_NOTE);
    expect(out.join('\n')).toContain('객체 1개의 플롯 스타일을 "Thick"(으)로 지정했습니다.');
  });
});

describe('647차: 같은 셈 — 이미 거르는 길(대조)', () => {
  it.each(GUARDS)('$name 잠김', lockedKept);
});

describe('647차: 잠기지 않은 도면층의 객체는 그대로 바꿈(가드)', () => {
  it.each([...CASES, ...GUARDS])('$name 풀림', unlockedChanged);
});
