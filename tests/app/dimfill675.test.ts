// @vitest-environment jsdom
/**
 * 675차 — 669차 다음 후보 ⓑ: 치수 스타일에 없는 치수 변수(DIMTXT 등)를 채우는 길이 둘이었다(669차 셈 — 코드만).
 * - 그리기(`render/build.ts` `dimVars` — 공차·옛 지시선·간단한 치수 그림)와 조회(`app/inquiry.ts` `dimVars` — 공차·지시선 분해·대칭,
 *   치수 표시 숫자)는 기본값 → 머리말 $DIM… → 스타일 차례라, 스타일에 값이 없으면 머리말 값을 썼다.
 * - 편집 커널(`edit/dim/vars.ts` — 치수 블록을 짓는 생성기)·치수 스타일 관리자(`app/dimstyle.ts` `styleVars`)·DWG 저장
 *   (`io/dwg/writer/tables.ts`)은 스타일에 값이 없으면 앱 기본값(`DIM_VAR_DEFAULTS`), 머리말은 스타일이 없을 때만 본다.
 * AutoCAD 근거: 「About Overriding a Dimension Style」 — 재지정은 "equivalent to changing a dimensioning system variable without changing
 *   the current dimension style". 머리말 치수 변수(지금 값)가 스타일과 다르면 그것은 새 치수에 쓰는 재지정이지 스타일 값이 아니다
 *   (이 앱 `headerOverrides`도 그렇게 본다). 그래서 객체는 제 스타일 값으로 그리고, 스타일의 빈 칸은 669·670차 결정대로 처음 값.
 * 세는 꼴(한 도면 안에서 모두 같아야 함): 공차 그림 글 높이(buildSpace — 공차 틀 높이의 반)·같은 스타일 치수 글 높이(치수 블록 없는
 *   치수의 그림 = 생성기)·DWG 저장 뒤 다시 읽은 공차 그림 글 높이·공차 분해 MTEXT 높이(진짜 App EXPLODE)·관리자 설명 문자 높이.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import type { CadDocument, Entity, MTextEntity, ToleranceEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerDimStyleCommands } from '../../src/app/dimstyle';
import { registerModifyCommands } from '../../src/app/modify';
import { createLinearDimension, generateDimensionGeometry } from '../../src/edit/dim';
import { readDwg } from '../../src/io/dwg';
import { writeDwg } from '../../src/io/dwg/writer';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 관리자 미리보기 캔버스 — jsdom에는 getContext가 없어 처음부터 null(acadvalues669 꼴) */
const undo: (() => void)[] = [];
beforeAll(() => {
  const proto = HTMLCanvasElement.prototype;
  const had = Object.getOwnPropertyDescriptor(proto, 'getContext');
  Object.defineProperty(proto, 'getContext', { configurable: true, writable: true, value: () => null });
  undo.push(() => (had ? Object.defineProperty(proto, 'getContext', had) : Reflect.deleteProperty(proto, 'getContext')));
});
afterAll(() => {
  for (const f of undo.splice(0)) f();
});

/** 시험이 끝난 뒤 명령·상자를 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});

function app(setup: (doc: CadDocument) => void, ...regs: ((a: App) => void)[]): RealApp {
  const h = makeApp(setup);
  for (const r of regs) r(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  });
  return h;
}

const ms = (doc: CadDocument) => doc.blocks.get(MODEL_SPACE)!.entities;

/** 모형 공간의 공차 — 삽입점 (20,5), 오른쪽 방향, 기호 칸 하나와 값 칸 하나(tolstyle585 꼴) */
function tol(handle: string, dimStyle: string): ToleranceEntity {
  return {
    ...entityDefaults(),
    type: 'TOLERANCE',
    handle,
    dimStyle,
    insert: { x: 20, y: 5, z: 0 },
    text: '{\\Fgdt;j}%%v0.1',
    direction: { x: 1, y: 0, z: 0 },
  } as ToleranceEntity;
}

/** 그리기(buildSpace)가 그린 모형 공간 범위의 높이 ÷ 2 — 모형 공간에 공차 하나뿐이면 공차 칸 높이(2 × 글 높이)의 반 */
function drawnTolHeight(doc: CadDocument): number {
  const L = buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) }).list;
  return (L.maxY - L.minY) / 2;
}

/** 같은 스타일의 치수 블록 없는 선형 치수 — 그리기(build.ts `dimension`)가 그리는 생성기 결과의 MTEXT 높이 */
function dimTextHeight(doc: CadDocument, style: string): number {
  const d = createLinearDimension(doc, { x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 5, y: 5, z: 0 }, { style });
  const t = generateDimensionGeometry(doc, d).entities.filter((e): e is MTextEntity => e.type === 'MTEXT');
  expect(t.length, '치수 글(시험 전제)').toBe(1);
  return t[0]!.height;
}

/** 공차만 미리 고르고 EXPLODE — 새로 생긴 MTEXT 하나의 높이 */
async function explodedHeight(h: RealApp, handle: string): Promise<number> {
  const before = new Set(ms(h.doc).map((e) => e.handle));
  h.st.selection.clear();
  h.st.selection.add(handle);
  await h.app.run('EXPLODE');
  await settle();
  const made = ms(h.doc).filter((e: Entity) => !before.has(e.handle));
  const t = made.filter((e): e is MTextEntity => e.type === 'MTEXT');
  expect(t.length, `분해 결과(시험 전제): ${made.map((e) => e.type).join(',')}`).toBe(1);
  return t[0]!.height;
}

const lastBack = () => [...document.querySelectorAll<HTMLElement>('.dialog-back')].at(-1);

/** 치수 스타일 관리자(DIMSTYLE) 설명의 문자 높이 글(acadvalues669 꼴) */
async function managerHeight(h: RealApp): Promise<string> {
  void h.app.run('DIMSTYLE');
  return vi.waitFor(() => {
    const t = lastBack()?.textContent ?? '';
    const x = /문자 높이 ([^,]*), 화살표 크기 /.exec(t);
    expect(x, `DIMSTYLE 관리자 설명(시험 전제): ${t.slice(0, 200)}`).toBeTruthy();
    return x![1]!;
  });
}

interface Case {
  name: string;
  /** 모든 치수 스타일에 DIMTXT를 둠(없으면 지움) */
  styleHas: boolean;
  /** 머리말 $DIMTXT 2.5를 둠(없으면 지움) */
  headerHas: boolean;
  /** 다섯 자리가 함께 보일 글 높이 */
  want: number;
}
const CASES: Case[] = [
  { name: '스타일에 DIMTXT 없음 · 머리말 $DIMTXT 2.5', styleHas: false, headerHas: true, want: 0.18 },
  { name: '대조 — 스타일에 값 있음(ISO-25 2.5) · 머리말 2.5', styleHas: true, headerHas: true, want: 2.5 },
  { name: '대조 — 스타일에도 머리말에도 없음', styleHas: false, headerHas: false, want: 0.18 },
];

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
const r4 = (v: number) => (Math.round(v * 1e4) / 1e4).toString();

describe('675차: 스타일에 없는 치수 변수 — 그리기·분해 ↔ 편집 커널·관리자·DWG 저장이 같은 값', () => {
  it('머리말 $DIMTXT와 스타일 빈 칸: 공차 그림·치수 그림·저장 뒤 그림·분해·관리자가 한 값(스타일 값, 빈 칸은 처음 값)', async () => {
    const bad: string[] = [];
    const rows: string[] = [];
    for (const c of CASES) {
      const h = app(
        (doc) => {
          doc.header.set('$MEASUREMENT', 1);
          if (c.headerHas) doc.header.set('$DIMTXT', 2.5);
          else doc.header.delete('$DIMTXT');
          for (const s of doc.dimStyles.values()) {
            if (c.styleHas) s.vars.DIMTXT = 2.5;
            else Reflect.deleteProperty(s.vars, 'DIMTXT');
          }
        },
        registerModifyCommands,
        registerDimStyleCommands,
      );
      const style = String(h.doc.header.get('$DIMSTYLE'));
      expect(h.doc.dimStyles.size, '치수 스타일(시험 전제)').toBeGreaterThan(0);
      const handle = h.st.session.newHandle();
      const e = tol(handle, style);
      ms(h.doc).push(e);
      h.doc.entityIndex.set(handle, e);
      const got: [string, number][] = [];
      got.push(['공차 그림', drawnTolHeight(h.doc)]);
      got.push(['치수 그림', dimTextHeight(h.doc, style)]);
      const back = readDwg(writeDwg(h.doc).data);
      expect(ms(back).map((x) => x.type), 'DWG 저장 뒤 다시 읽은 모형 공간(시험 전제)').toEqual(['TOLERANCE']);
      got.push(['저장 뒤 공차 그림', drawnTolHeight(back)]);
      got.push(['공차 분해', await explodedHeight(h, handle)]);
      const mgr = await managerHeight(h);
      got.push(['관리자', Number(mgr)]);
      rows.push(`${c.name}: ${got.map(([k, v]) => `${k} ${r4(v)}`).join(' · ')}`);
      for (const [k, v] of got) if (!near(v, c.want)) bad.push(`${c.name}: ${k} ${r4(v)} ≠ ${c.want}`);
      for (const f of cleanups.splice(0)) f();
      await settle();
    }
    expect(rows).toHaveLength(CASES.length);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${rows.join('\n')}`).toEqual([]);
  });
});
