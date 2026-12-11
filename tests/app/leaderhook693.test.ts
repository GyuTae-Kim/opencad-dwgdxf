// @vitest-environment jsdom
/**
 * 693차 — 685차 결정 거리 ⑨(677차 다음 후보 ⓐ): DWG에는 LEADER 걸이선 점이 없어 읽을 때 덧붙인다(135차 — 길이는 화살촉 크기 DIMASZ×DIMSCALE).
 * 그 길이를 `io/dwg/build.ts`가 이름만으로 고른 스타일(`doc.dimStyles.get(이름)` — 없으면 DIMASZ 0.18·DIMSCALE 1)로 셈했고, 그림(`render/build.ts`
 * 지시선 화살촉)은 스타일 고르기 한 곳 `dimStyleOf`(이름(빈 이름 Standard) ?? STANDARD)와 채우기 한 곳 `filledDimVars`로 셈한다.
 * ⑨ 풀리지 않는 스타일 핸들(다른 프로그램 DWG 꼴 — 앱 쓰기 문맥 `WCtx.dimstyle`을 감싸 핸들 0·없는 핸들로 씀): 다시 읽은 이름이 빈 글이라
 *   걸이선은 0.18인데 그림은 STANDARD 화살(2.5 × DIMSCALE 2 = 5).
 * 셈: 진짜 App(`App.openFile` — 엔진 가짜가 진짜 `readCadFile`로 읽음 — viewcmd665 틀)으로 연 문서의 걸이선 길이 ↔ 그 문서를 그린 화살 크기
 * (`SceneBuilder.arrowAt`를 감싸 받음). 지킬 것: 걸이선 = 그린 화살촉 크기. 대조: 이름이 풀리는 Standard·Plain693.
 * 고치기 전: 8자리(4꼴 × AC1015·AC1032) 가운데 4 틀림 — 핸들 0·없는 핸들의 걸이선 0.18 ↔ 그린 화살 5. 고친 것: 걸이선 셈이 `rawDimVars` 한 곳을 부름.
 * ⑩(685차 결정 거리 ⑩ = 677차 ⓑ): 걸이선이 지시선 하위 스타일(이름$7 — ObjectARX 「Dimension Style Families」)을 보지 않았다(그림은 봄).
 *   고치기 전: 6자리(3꼴 × 2판) 가운데 2 틀림 — 하위 $7(4 × 1.5)이 있는 Parent693의 걸이선 1(부모) ↔ 그린 화살 6. 대조: 각도 하위($2)만·Standard.
 *   고친 것: 같은 부름에 `subtype: 'LEADER'`(그림 `render/build.ts` 지시선과 같은 하위 스타일 고르기).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocState } from '../../src/app/docstate';
import { pack3, unpack3 } from '../../src/core/flat3';
import { type Entity, type LeaderEntity, MODEL_SPACE, type ToleranceEntity, entityDefaults } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { writeDwg } from '../../src/io/dwg';
import { WCtx } from '../../src/io/dwg/writer/context';
import { SceneBuilder, buildSpace } from '../../src/render/build';
import { TextEngine } from '../../src/text/layout';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => {
  const { FakeView } = await import('../polish/fakes');
  // 여는 길의 미리보기가 쓰는 GL 캔버스만 더한다(openarg692 꼴)
  class OpenView extends FakeView {
    glCanvas = document.createElement('canvas');
    setLoadPreview(): void {}
    renderGL(): void {}
  }
  return { ...(await orig<object>()), CadView: OpenView };
});
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => {
  const real = await orig<typeof import('../../src/app/engine')>();
  const { FakeEngine } = await import('../polish/fakes');
  const { readCadFile } = await import('../../src/io/index');
  let docId = 0;
  // 워커 대신 진짜 형식 판별·읽기로 문서를 돌려준다(viewcmd665 꼴)
  class ReadEngine extends FakeEngine {
    async open(name: string, data: ArrayBuffer) {
      return { docId: ++docId, doc: readCadFile(new Uint8Array(data), name), readMs: 0, model: { ms: 0 } };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...real, EngineClient: ReadEngine };
});
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 시험이 끝난 뒤 감싼 것을 되돌리고 앱을 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});

const P = (x: number, y: number) => ({ x, y, z: 0 });

/** 핸들을 일부러 틀리게 쓸 이름(다른 프로그램 DWG 꼴): 핸들 0 · 표에 없는 핸들 */
const BROKEN: Record<string, number> = { BROKEN0: 0, BROKENX: 0xffff0 };

/** 앱 쓰기의 치수 스타일 핸들 셈을 감싼다 — BROKEN 이름만 틀린 핸들, 나머지는 원래 셈 */
function breakStyleHandles(): void {
  const orig = WCtx.prototype.dimstyle;
  const spy = vi.spyOn(WCtx.prototype, 'dimstyle').mockImplementation(function (this: WCtx, name: string | undefined) {
    return name !== undefined && name in BROKEN ? BROKEN[name]! : orig.call(this, name);
  });
  cleanups.push(() => spy.mockRestore());
}

/** 그림이 객체마다 그린 화살촉 크기(SceneBuilder.arrowAt의 size) */
function drawnArrows(doc: Parameters<typeof buildSpace>[0]): Map<string, number> {
  const out = new Map<string, number>();
  const proto = SceneBuilder.prototype as unknown as { arrowAt: (...a: unknown[]) => void };
  const orig = proto.arrowAt;
  const spy = vi.spyOn(proto, 'arrowAt').mockImplementation(function (this: unknown, ...a: unknown[]) {
    const parent = a[6] as Entity | undefined;
    if (parent?.handle) out.set(parent.handle, a[3] as number);
    return orig.apply(this, a);
  });
  try {
    buildSpace(doc, MODEL_SPACE, { text: new TextEngine(null) });
  } finally {
    spy.mockRestore();
  }
  return out;
}

type Row = { handle: string; style: string };

/** 걸이선이 붙는 공차 주석 지시선(마지막 선분 45° — 135차 꼴)을 둔 도면을 앱 쓰기로 DWG로 쓰고 진짜 App으로 열어 걸이선 ↔ 그린 화살을 견줌 */
async function count(version: 'AC1015' | 'AC1032', rows: Row[], setup: (doc: ReturnType<typeof createNewDocument>) => void): Promise<{ bad: string[]; seen: string[] }> {
  const doc = createNewDocument('imperial');
  const std = doc.dimStyles.get('STANDARD');
  expect(std, 'STANDARD 치수 스타일(시험 전제)').toBeTruthy();
  std!.vars.DIMASZ = 2.5;
  std!.vars.DIMSCALE = 2;
  setup(doc);
  const add = (e: Entity) => {
    doc.blocks.get(MODEL_SPACE)!.entities.push(e);
    doc.entityIndex.set(e.handle, e);
  };
  add({ ...entityDefaults(), type: 'TOLERANCE', handle: 'E1', dimStyle: 'Standard', insert: P(10, 0), text: '{\\Fgdt;j}%%v0.1', direction: { x: 1, y: 0, z: 0 } } as ToleranceEntity as Entity);
  for (const r of rows) {
    add({
      ...entityDefaults(),
      type: 'LEADER',
      handle: r.handle,
      dimStyle: r.style,
      verts: pack3([P(0, 0), P(5, 5), P(10, 0)]),
      arrowHead: true,
      pathType: 0,
      creation: 1,
      hooklineDirection: 0,
      hookline: false,
      textHeight: 0,
      textWidth: 0,
      annotation: 'E1',
    } as LeaderEntity as Entity);
  }
  breakStyleHandles();
  const bytes = writeDwg(doc, { version }).data;
  const h = makeApp();
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
  });
  // 장면 올리기(GL 버퍼)는 빼고 문서만 탭으로 연다(viewcmd665·openarg692 꼴) — 그림은 아래 drawnArrows가 같은 문서로 짓는다
  const sc = vi.spyOn(DocState.prototype, 'addScene').mockImplementation(() => undefined as never);
  cleanups.push(() => sc.mockRestore());
  const st = await h.app.openFile(`hook693-${version}.dwg`, bytes.slice().buffer);
  expect(st, `진짜 App이 연 문서 — 명령행: ${h.out().join(' | ')}`).toBeTruthy();
  const arrows = drawnArrows(st!.doc);
  const bad: string[] = [];
  const seen: string[] = [];
  for (const r of rows) {
    const l = st!.doc.entityIndex.get(r.handle) as LeaderEntity | undefined;
    if (!l) {
      bad.push(`${r.handle}: 다시 읽은 지시선 없음`);
      continue;
    }
    const v = unpack3(l.verts);
    const hook = v.length === 4 ? 10 - v[2]!.x : 0;
    const drawn = arrows.get(r.handle);
    seen.push(`${r.handle}(${r.style}): 다시 읽은 이름 「${l.dimStyle}」 · 걸이선 ${hook} · 그린 화살 ${drawn}`);
    if (drawn === undefined || Math.abs(hook - drawn) > 1e-9) bad.push(`${r.handle}(${r.style}): 걸이선 ${hook} ≠ 그린 화살 ${drawn}`);
  }
  return { bad, seen };
}

describe('693차 ⑨: 풀리지 않는 치수 스타일 핸들의 DWG 지시선 걸이선 — 그림과 같은 스타일 고르기(Standard → STANDARD)', () => {
  for (const version of ['AC1015', 'AC1032'] as const) {
    it(`${version}: 핸들 0·없는 핸들의 걸이선 = 그린 화살(STANDARD 2.5×2), 대조 이름이 풀리는 스타일 그대로`, async () => {
      const rows: Row[] = [
        { handle: 'A1', style: 'BROKEN0' },
        { handle: 'A2', style: 'BROKENX' },
        { handle: 'A3', style: 'Standard' },
        { handle: 'A4', style: 'Plain693' },
      ];
      const { bad, seen } = await count(version, rows, (doc) => {
        const std = doc.dimStyles.get('STANDARD')!;
        doc.dimStyles.set('PLAIN693', { ...std, name: 'Plain693', handle: 'FFF693', vars: { ...std.vars, DIMASZ: 3, DIMSCALE: 1 } });
      });
      // 시험 전제: 틀리게 쓴 핸들은 다시 읽은 이름이 빈 글(다른 프로그램 DWG 꼴)
      expect(seen.filter((s) => /^A[12]\(/.test(s) && !s.includes('다시 읽은 이름 「」')), seen.join('\n')).toEqual([]);
      expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${seen.join('\n')}`).toEqual([]);
    });
  }
});

describe('693차 ⑩: 지시선 하위 스타일($7)이 있는 DWG 지시선 걸이선 — 그림과 같은 하위 스타일', () => {
  for (const version of ['AC1015', 'AC1032'] as const) {
    it(`${version}: Parent693(화살 1)의 지시선 하위 Parent693$7(화살 4 × DIMSCALE 1.5)이면 걸이선 = 그린 화살 6, 대조 각도 하위($2)만 있는 스타일·Standard 그대로`, async () => {
      const rows: Row[] = [
        { handle: 'B1', style: 'Parent693' },
        { handle: 'B2', style: 'Angle693' },
        { handle: 'B3', style: 'Standard' },
      ];
      const { bad, seen } = await count(version, rows, (doc) => {
        const std = doc.dimStyles.get('STANDARD')!;
        const style = (key: string, name: string, handle: string, asz: number, sc: number) =>
          doc.dimStyles.set(key, { ...std, name, handle, vars: { ...std.vars, DIMASZ: asz, DIMSCALE: sc } });
        style('PARENT693', 'Parent693', 'FFF694', 1, 1);
        style('PARENT693$7', 'Parent693$7', 'FFF695', 4, 1.5);
        style('ANGLE693', 'Angle693', 'FFF696', 2, 1);
        style('ANGLE693$2', 'Angle693$2', 'FFF697', 7, 1);
      });
      // 시험 전제: 다시 읽은 도면의 그림이 지시선 하위 스타일 화살(4 × 1.5)을 그림(하위 스타일이 저장·읽기를 지남)
      expect(seen.find((s) => s.startsWith('B1(')), seen.join('\n')).toContain('그린 화살 6');
      expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}\n— 본 값 —\n${seen.join('\n')}`).toEqual([]);
    });
  }
});
