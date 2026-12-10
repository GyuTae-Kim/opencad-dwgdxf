// @vitest-environment jsdom
/**
 * 676차 — 675차 다음 후보 ⓐ: 치수·공차가 가리키는 스타일 이름이 치수 스타일 표에 없을 때(또는 이름이 비었을 때) 스타일을 고르는 차례가 갈렸다
 * (675차 셈 — 코드만).
 * - 그리기(`render/build.ts` `dimVars` — 공차·옛 지시선)와 분해(`app/inquiry.ts` `drawnDimVars`)는 그 이름 ?? STANDARD.
 * - 편집 커널(`edit/dim/vars.ts` `rawDimVars` — 블록 없는 치수 그림·편집 뒤 블록을 다시 짓는 생성기)은 없는 이름이면 머리말 $DIM….
 * - 조회(`app/inquiry.ts` `dimVars` — 치수 표시 숫자 `dimDisplayText`)는 없는 이름·빈 이름이면 머리말 $DIM….
 * 그래서 머리말 $DIMTXT·$DIMDEC가 STANDARD와 다른 도면에서 같은 이름을 가리키는 공차와 치수가 다른 값으로 그려졌다.
 * 세는 꼴(한 도면 안에서 모두 같아야 함 — STANDARD 값): 공차 그림 글 높이(buildSpace — 공차 틀 높이의 반)·생성기 치수 글 높이·생성기 치수 숫자·
 *   조회 숫자(dimDisplayText formatted)·공차 분해 MTEXT 높이(진짜 App EXPLODE).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { vi } from 'vitest';
import type { App } from '../../src/app/app';
import { dimDisplayText } from '../../src/app/inquiry';
import { registerModifyCommands } from '../../src/app/modify';
import type { CadDocument, DimensionEntity, Entity, MTextEntity, ToleranceEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { createLinearDimension, generateDimensionGeometry } from '../../src/edit/dim';
import { buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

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

/** 모형 공간의 공차 — 삽입점 (20,5), 오른쪽 방향, 기호 칸 하나와 값 칸 하나(dimfill675 꼴) */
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

/** 길이 10.123456의 선형 치수(모형 공간에 넣지 않음) — 스타일 이름은 만든 뒤 바꿈(만들기가 표에 없는 이름을 고치지 않게) */
function dim(doc: CadDocument, style: string): DimensionEntity {
  const d = createLinearDimension(doc, { x: 0, y: 0, z: 0 }, { x: 10.123456, y: 0, z: 0 }, { x: 5, y: 5, z: 0 }, { style: 'STANDARD' });
  d.dimStyle = style;
  return d;
}

/** 생성기(블록 없는 치수 그림·편집 뒤 블록)가 지은 치수 글 MTEXT 하나 */
function generated(doc: CadDocument, d: DimensionEntity): MTextEntity {
  const t = generateDimensionGeometry(doc, d).entities.filter((e): e is MTextEntity => e.type === 'MTEXT');
  expect(t.length, '치수 글(시험 전제)').toBe(1);
  return t[0]!;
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

interface Case {
  name: string;
  /** 치수·공차가 가리키는 스타일 이름 */
  style: string;
}
const CASES: Case[] = [
  { name: '표에 없는 스타일 이름 GONE', style: 'GONE' },
  { name: '빈 스타일 이름', style: '' },
  { name: '대조 — 표에 있는 STANDARD', style: 'STANDARD' },
];
/** STANDARD 값 — 모든 자리가 이 값이어야 함 */
const WANT_H = 0.18;
const WANT_NUM = '10.12';

const near = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(b));
const r4 = (v: number) => (Math.round(v * 1e4) / 1e4).toString();
/** 글 안 소수(머리말 $DIMDSEP가 쉼표인 도면이면 쉼표 소수점 그대로) */
const numberIn = (s: string) => /\d+[.,]\d+/.exec(s)?.[0] ?? `(숫자 없음: ${s})`;

describe('676차: 표에 없는 치수 스타일 이름 — 그리기·분해 ↔ 편집 커널·조회가 같은 스타일(STANDARD)', () => {
  it('공차 그림·생성기 글 높이·생성기 숫자·조회 숫자·공차 분해가 한 값', async () => {
    const bad: string[] = [];
    const rows: string[] = [];
    for (const c of CASES) {
      const h = app((doc) => {
        doc.header.set('$MEASUREMENT', 1);
        doc.header.set('$DIMTXT', 2.5);
        doc.header.set('$DIMDEC', 4);
        doc.header.set('$DIMSCALE', 1);
        const std = doc.dimStyles.get('STANDARD');
        if (std) {
          std.vars.DIMTXT = WANT_H;
          std.vars.DIMDEC = 2;
          std.vars.DIMSCALE = 1;
          std.vars.DIMGAP = 0.09;
        }
      }, registerModifyCommands);
      expect(h.doc.dimStyles.get('STANDARD'), 'STANDARD 치수 스타일(시험 전제)').toBeTruthy();
      expect(h.doc.dimStyles.get('GONE'), 'GONE은 표에 없음(시험 전제)').toBeUndefined();
      const handle = h.st.session.newHandle();
      const e = tol(handle, c.style);
      ms(h.doc).push(e);
      h.doc.entityIndex.set(handle, e);
      const d = dim(h.doc, c.style);
      const g = generated(h.doc, d);
      const heights: [string, number][] = [];
      const nums: [string, string][] = [];
      heights.push(['공차 그림', drawnTolHeight(h.doc)]);
      heights.push(['생성기 글 높이', g.height]);
      nums.push(['생성기 숫자', numberIn(g.text)]);
      nums.push(['조회 숫자', numberIn(dimDisplayText(h.doc, d).formatted)]);
      heights.push(['공차 분해', await explodedHeight(h, handle)]);
      rows.push(`${c.name}: ${heights.map(([k, v]) => `${k} ${r4(v)}`).join(' · ')} · ${nums.map(([k, v]) => `${k} ${v}`).join(' · ')}`);
      for (const [k, v] of heights) if (!near(v, WANT_H)) bad.push(`${c.name}: ${k} ${r4(v)} ≠ ${WANT_H}`);
      for (const [k, v] of nums) if (v !== WANT_NUM) bad.push(`${c.name}: ${k} ${v} ≠ ${WANT_NUM}`);
      for (const f of cleanups.splice(0)) f();
      await settle();
    }
    expect(rows).toHaveLength(CASES.length);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${rows.join('\n')}`).toEqual([]);
  });
});
