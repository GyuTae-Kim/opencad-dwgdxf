// @vitest-environment jsdom
/**
 * 677차 — 676차 다음 후보 ⓐ: 676차가 치수 스타일 고르기를 한 곳(`dimStyleOf` — 하위 스타일 ?? 그 이름(빈 이름 Standard) ?? STANDARD)으로
 * 모았으나, 아직 그 이름만 보는 자리 셋이 남았다(676차 셈 — 코드만). 표에 없는 이름이면 그 자리만 STANDARD가 아닌 값(또는 없음)으로 간다.
 * - ⓐ1 스타일 확장 자료(`edit/dim/extras.ts` `styleXNumber` — 끊기 크기 DIMBREAK·꺾기 높이 DIMJAG): 표에 없는 이름이면 처음 값(3.75·1.5).
 * - ⓐ3 -DIMSTYLE <치수 선택>(`app/dashcmds-tables.ts` `pickStyle` — 변수(V)·복원(R)): 표에 없는 이름이면 「찾을 수 없습니다」.
 * - ⓐ2 DWG 읽기의 LEADER 걸이선 길이(`io/dwg/build.ts` — DIMASZ×DIMSCALE): 이름만 봄. 앱이 저장한 DWG는 쓰기가 표에 없는 이름을
 *   STANDARD 핸들로 적어(`io/dwg/writer/context.ts` `dimstyle`) 다시 읽은 이름이 Standard — 저장 길 셈은 가드.
 * 그리기·편집 커널·조회(676차)는 같은 치수를 STANDARD로 그리고 셈한다 — 모든 자리가 STANDARD 값이어야 한다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerDashTableCommands } from '../../src/app/dashcmds-tables';
import type { CadDocument, DimensionEntity, Entity, LeaderEntity, ToleranceEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { pack3, unpack3 } from '../../src/core/flat3';
import { createLinearDimension } from '../../src/edit/dim';
import { breakSize, jogHeightFactor } from '../../src/edit/dim/extras';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { makeHarness } from '../cmds2/harness';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 시험이 끝난 뒤 명령을 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});

/** STANDARD 스타일 확장 자료 값 — 표에 없는 이름의 치수도 이 값이어야 함 */
const WANT_JOG = 2;
const WANT_BREAK = 0.5;

function app(): RealApp {
  const h = makeApp((doc) => {
    doc.header.set('$MEASUREMENT', 1);
    const std = doc.dimStyles.get('STANDARD');
    if (!std) return;
    std.xdata = [
      { app: 'ACAD_DSTYLE_DIMBREAK', items: [{ code: 1070, value: 391 }, { code: 1040, value: WANT_BREAK }] },
      { app: 'ACAD_DSTYLE_DIMJAG', items: [{ code: 1070, value: 388 }, { code: 1040, value: WANT_JOG }] },
    ];
  });
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
  });
  return h;
}

/** 길이 10의 선형 치수 — 스타일 이름은 만든 뒤 바꿈(만들기가 표에 없는 이름을 고치지 않게) */
function dim(doc: CadDocument, style: string): DimensionEntity {
  const d = createLinearDimension(doc, { x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 5, y: 5, z: 0 }, { style: 'STANDARD' });
  d.dimStyle = style;
  return d;
}

const STYLES: [string, string][] = [
  ['표에 없는 스타일 이름 GONE', 'GONE'],
  ['빈 스타일 이름', ''],
  ['대조 — 표에 있는 STANDARD', 'STANDARD'],
];

describe('677차 ⓐ1: 스타일 확장 자료(끊기 크기·꺾기 높이) — 표에 없는 이름도 STANDARD', () => {
  it('꺾기 높이 계수·끊기 크기가 세 이름 모두 STANDARD 확장 자료 값', () => {
    const h = app();
    expect(h.doc.dimStyles.get('STANDARD')?.xdata?.length, 'STANDARD 확장 자료(시험 전제)').toBe(2);
    expect(h.doc.dimStyles.get('GONE'), 'GONE은 표에 없음(시험 전제)').toBeUndefined();
    const bad: string[] = [];
    const rows: string[] = [];
    for (const [name, style] of STYLES) {
      const d = dim(h.doc, style);
      const jog = jogHeightFactor(h.doc, d);
      const brk = breakSize(h.doc, d, 1);
      rows.push(`${name}: 꺾기 ${jog} · 끊기 ${brk}`);
      if (jog !== WANT_JOG) bad.push(`${name}: 꺾기 높이 계수 ${jog} ≠ ${WANT_JOG}`);
      if (brk !== WANT_BREAK) bad.push(`${name}: 끊기 크기 ${brk} ≠ ${WANT_BREAK}`);
    }
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${rows.join('\n')}`).toEqual([]);
  });
});

const NAME_PROMPT = '치수 스타일 이름 입력, [?] 또는 <치수 선택>:';

/** -DIMSTYLE 틀(220차 dimstyle-restore220 꼴) — 현재 스타일 ISO-25, 모형 공간에 스타일 이름 style인 치수 하나 */
function harness(style: string) {
  let handle = '';
  const h = makeHarness((doc) => {
    doc.dimStyles.set('STANDARD', { name: 'Standard', handle: 'D1', flags: 0, vars: { DIMASZ: 0.18, DIMTXT: 0.18 } });
    doc.dimStyles.set('ISO-25', { name: 'ISO-25', handle: 'D2', flags: 0, vars: { DIMASZ: 2.5, DIMTXT: 2.5 } });
    doc.header.set('$DIMSTYLE', 'ISO-25');
    const d = dim(doc, style);
    doc.blocks.get(MODEL_SPACE)!.entities.push(d);
    doc.entityIndex.set(d.handle, d);
    handle = d.handle;
  });
  registerDashTableCommands(h.app);
  return { h, handle };
}

/** 명령을 돌림 — 「찾을 수 없습니다」 뒤 다시 묻는 물음에 줄 입력이 모자라 끝나면(옛 동작) 그 오류는 셈에 넣지 않음 */
async function run(h: ReturnType<typeof makeHarness>, inputs: Parameters<ReturnType<typeof makeHarness>['run']>[1]): Promise<void> {
  try {
    await h.run('-DIMSTYLE', inputs);
  } catch {
    // 입력 모자람 — 아래 셈(출력·현재 스타일)이 가름
  }
}

describe('677차 ⓐ3: -DIMSTYLE <치수 선택> — 표에 없는 이름의 치수는 그려진 STANDARD', () => {
  it('변수(V)는 Standard 변수를, 복원(R)은 Standard를 현재로 — 표에 있는 이름은 그대로(대조)', async () => {
    const bad: string[] = [];
    const rows: string[] = [];
    for (const [name, style] of STYLES) {
      const v = harness(style);
      await run(v.h, ['V', '', { pick: v.handle, at: [5, 5] }]);
      const head = v.h.printed.filter((t) => t.startsWith('치수 스타일:'));
      const miss = v.h.printed.filter((t) => t.includes('찾을 수 없습니다'));
      const r = harness(style);
      await run(r.h, ['R', '', { pick: r.handle, at: [5, 5] }]);
      const cur = String(r.h.doc.header.get('$DIMSTYLE'));
      rows.push(`${name}: V ${head.join('|') || '(없음)'}${miss.length ? ` · ${miss.join('|')}` : ''} · R 현재 ${cur} · 이름 물음 ${r.h.prompts.filter((p) => p === NAME_PROMPT).length}`);
      if (head.join('|') !== '치수 스타일: Standard') bad.push(`${name}: 변수(V) ${head.join('|') || '(없음)'} ≠ 치수 스타일: Standard`);
      if (miss.length) bad.push(`${name}: ${miss.join('|')}`);
      if (cur !== 'Standard') bad.push(`${name}: 복원(R) 뒤 현재 ${cur} ≠ Standard`);
    }
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${rows.join('\n')}`).toEqual([]);
  });
});

const P = (x: number, y: number) => ({ x, y, z: 0 });

describe('677차 ⓐ2 가드: DWG 저장 뒤 다시 읽은 LEADER 걸이선 — 표에 없는 이름도 STANDARD DIMASZ', () => {
  for (const version of ['AC1015', 'AC1032'] as const) {
    it(`${version}: 쓰기가 STANDARD 핸들을 적어 다시 읽은 이름·걸이선 길이가 STANDARD(셈 0 — 저장 길 그대로)`, () => {
      const doc = createNewDocument('imperial');
      const std = doc.dimStyles.get('STANDARD');
      expect(std, 'STANDARD 치수 스타일(시험 전제)').toBeTruthy();
      std!.vars.DIMASZ = 2.5;
      std!.vars.DIMSCALE = 1;
      const add = (e: Entity) => {
        doc.blocks.get(MODEL_SPACE)!.entities.push(e);
        doc.entityIndex.set(e.handle, e);
      };
      add({ ...entityDefaults(), type: 'TOLERANCE', handle: 'E1', dimStyle: 'Standard', insert: P(10, 0), text: '{\\Fgdt;j}%%v0.1', direction: { x: 1, y: 0, z: 0 } } as ToleranceEntity as Entity);
      const leader = (handle: string, dimStyle: string): LeaderEntity =>
        ({
          ...entityDefaults(),
          type: 'LEADER',
          handle,
          dimStyle,
          verts: pack3([P(0, 0), P(5, 5), P(10, 0)]),
          arrowHead: true,
          pathType: 0,
          creation: 1,
          hooklineDirection: 0,
          hookline: false,
          textHeight: 0,
          textWidth: 0,
          annotation: 'E1',
        }) as LeaderEntity;
      add(leader('A1', 'GONE') as Entity);
      add(leader('A2', '') as Entity);
      add(leader('A3', 'Standard') as Entity);
      const back = readDwg(writeDwg(doc, { version }).data);
      const bad: string[] = [];
      const rows: string[] = [];
      for (const h of ['A1', 'A2', 'A3']) {
        const l = back.entityIndex.get(h) as LeaderEntity;
        const v = unpack3(l.verts);
        const hook = v.length === 4 ? 10 - v[2]!.x : 0;
        rows.push(`${h}: 이름 ${l.dimStyle} · 걸이선 ${hook}`);
        if (l.dimStyle.toUpperCase() !== 'STANDARD') bad.push(`${h}: 다시 읽은 이름 ${l.dimStyle} ≠ Standard`);
        if (Math.abs(hook - 2.5) > 1e-9) bad.push(`${h}: 걸이선 길이 ${hook} ≠ 2.5`);
      }
      expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${rows.join('\n')}`).toEqual([]);
    });
  }
});
