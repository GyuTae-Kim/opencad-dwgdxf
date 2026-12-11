// @vitest-environment jsdom
/**
 * 688차 ⑤(리드가 정함 — 685차 결정 거리 ⑤ = 667차 다음 후보 ⓑ): 분해(EXPLODE·-INSERT `*이름`)로 드러난 안쪽 주석 객체(주석 블록 참조·주석 문자)는
 * 복사본 짝이 없어 새 객체로 셈 — 지금 주석 축척 하나만 받고 블록 정의 안 그 객체의 축척 표현(1:1·1:2)을 잃는다.
 * 근거: EXPLODE 도움말 「If a block contains a polyline or a nested block, exploding the block exposes the polyline or nested block object」(블록은 한 단계씩 —
 * 안쪽 객체는 그 객체 그대로 드러남), 주석 객체를 분해할 때만 「Explodes the current scale representation into its constituent parts which are no longer
 * annotative.」·「Other scale representations are removed.」(분해한 바깥 객체가 주석일 때의 조각). 축척 표현은 객체 정보(687차 근거 ANNORESET 「The location of
 * each scale representation of an annotative object …」).
 * - 셈: (ㄱ) EXPLODE 주석 아닌 OUTER(배율 1) 안 주석 SYM 참조 1:1·1:2 (ㄴ) 같은 꼴 OUTER 배율 2·회전 90° — 레코드도 참조 변환으로 (ㄷ) -INSERT `*OUTER`
 *   (ㄹ) 안쪽 주석 TEXT 1:1·1:2 (ㅁ) 대조 — 주석 OUTER(바깥이 주석) → 지금 축척 하나(도움말 「Other scale representations are removed」 — 전과 같음)
 *   (ㅂ) 대조 — 안쪽 참조 1:1 하나 (ㅅ) EXPLODE 뒤 명령 취소(U)
 * - 세는 길: 667차 annocopypair667(주석 블록 SYM 차림·`feed`), 블록 정의는 BLOCK 길 `defineBlockOps`(지움 — 고른 객체를 정의로 옮김)
 * - 고치기 전 7 가운데 4 틀림((ㄱ)~(ㄹ) 모두 ['1:1']만). 688차: `mapBlockContents`가 드러난 객체 → 정의 안 객체 짝을 적고(`explodedFrom`),
 *   확정 고리 `findCopySource`가 그 짝의 레코드를 `cloneRecordsForCopy` 닮음 변환으로 옮겨 준다. 바깥이 주석이면 `explodeEntity`가 짝을 지움((ㅁ))
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, InsertEntity } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { registerDrawCommands } from '../../src/app/draw';
import { registerModifyCommands } from '../../src/app/modify';
import { registerUtil2SelectCommands } from '../../src/app/util2-select';
import { registerDashInsertCommands } from '../../src/app/dashcmds-insert';
import { registerAnnoScaleCommands } from '../../src/app/annoscale';
import { envFor } from '../../src/app/annoscale-core';
import { defineBlockOps } from '../../src/app/blockdefine';
import { annoState, makeAnnotative } from '../../src/edit/annoscale';
import { addScales } from '../../src/edit/annoscale/edit';
import { blkFields, textFields } from '../../src/edit/annoscale/context';
import { blockAnnotative } from '../../src/edit/annoscale/xdata';
import type { EditOp } from '../../src/edit/session';
import { insert, text } from '../annoscale/helpers';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

const r6 = (v: number): number => Math.round(v * 1e6) / 1e6;

function put(h: RealApp, key: string, before: Entity, r: { entity: Entity; ops: EditOp[] }): void {
  const ops: EditOp[] = [...r.ops];
  if (r.entity !== before) ops.push({ kind: 'modify', block: key, before, after: r.entity });
  h.st.session.commit({ label: 'TEST', ops });
}

/** 객체의 축척 표현 이름(대문자, 정렬) */
const names = (h: RealApp, e: Entity): string[] => [...(annoState(h.doc, e)?.scales ?? [])].sort();

/** 모형에 객체를 더하고(scales가 있으면 주석 — 첫 축척이 지금 표현) 핸들 */
function added(h: RealApp, e: Entity, scales: string[]): string {
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  h.st.session.commit({ label: 'TEST', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  if (!scales.length) return e.handle;
  let cur = h.doc.entityIndex.get(e.handle)!;
  put(h, MODEL_SPACE, cur, makeAnnotative(envFor(h.st), cur, scales[0]!));
  if (scales.length > 1) {
    cur = h.doc.entityIndex.get(e.handle)!;
    put(h, MODEL_SPACE, cur, addScales(envFor(h.st), cur, scales.slice(1)));
  }
  expect(names(h, h.doc.entityIndex.get(e.handle)!), '축척 표현(시험 전제)').toEqual(scales.map((s) => s.toUpperCase()).sort());
  return e.handle;
}

function define(h: RealApp, name: string, handles: string[], annotative: boolean): void {
  const r = defineBlockOps(h.app, { name, base: { x: 0, y: 0, z: 0 }, handles, mode: 'delete', annotative });
  if ('error' in r) throw new Error(r.error);
  h.st.session.commit({ label: 'BLOCK', ops: r.ops });
  expect(blockAnnotative(h.doc, name), `${name} 주석 블록 여부(시험 전제)`).toBe(annotative);
}

interface D {
  h: RealApp;
  /** 모형의 OUTER 참조 */
  outer: string;
  /** 정의 안 객체 */
  inner: Entity;
}

interface Opt {
  kind?: 'INSERT' | 'TEXT';
  innerScales?: string[];
  outerAnno?: boolean;
  outerScale?: number;
  outerRot?: number;
}

/** 주석 블록 SYM · 안쪽 주석 객체(SYM 참조 또는 문자, (10, 5))를 담은 블록 OUTER · 모형 OUTER 참조((100, 0)) */
function drawing(o: Opt = {}): D {
  const h = makeApp();
  registerCommands(h.app);
  registerDrawCommands(h.app);
  registerModifyCommands(h.app);
  registerUtil2SelectCommands(h.app);
  registerDashInsertCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const t = added(h, text(0, 0, 1, 'Standard', 'S'), []);
  define(h, 'SYM', [t], true);
  const kind = o.kind ?? 'INSERT';
  const scales = o.innerScales ?? ['1:1', '1:2'];
  const inner = added(h, kind === 'INSERT' ? insert('SYM', 10, 5) : text(10, 5, 2.5, 'Standard', 'N'), scales);
  define(h, 'OUTER', [inner], !!o.outerAnno);
  const def = h.doc.blocks.get(tableKey('OUTER'))!;
  const ie = def.entities.find((e) => e.type === kind)!;
  expect(names(h, ie), '정의 안 객체의 축척 표현(시험 전제)').toEqual(scales.map((s) => s.toUpperCase()).sort());
  const oi = insert('OUTER', 100, 0, o.outerScale ?? 1);
  oi.rotation = ((o.outerRot ?? 0) * Math.PI) / 180;
  const outer = added(h, oi, o.outerAnno ? ['1:1'] : []);
  // 확정 고리(installAnnoHooks)는 차림 뒤에(644·653·656·657·667차 꼴)
  registerAnnoScaleCommands(h.app);
  return { h, outer, inner: ie };
}

async function feed(h: RealApp, cmd: string, steps: (string | string[])[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const s of steps) {
    if (!h.app.pendingInput) break;
    if (typeof s === 'string') h.app.submitInput(s);
    else {
      const req = (h.app as unknown as { request: { kind: string; resolve(r: unknown): void } | null }).request;
      expect(req?.kind, '고르기 요청').toBe('select');
      req!.resolve({ handles: s });
    }
    await settle();
  }
  expect(h.app.pendingInput, `${cmd} 끝남`).toBeFalsy();
}

/** 모형의 그 종류 객체(SYM 참조 또는 문자) */
const shown = (h: RealApp, kind: 'INSERT' | 'TEXT'): Entity[] =>
  (h.doc.blocks.get(MODEL_SPACE)?.entities ?? []).filter((e) => e.type === kind && (kind !== 'INSERT' || (e as InsertEntity).block.toUpperCase() === 'SYM'));

interface Seen {
  count: number;
  names: string[];
  /** 1:2 레코드 자리(드러난 객체 자리와 견줌) */
  rep: [number, number] | null;
  at: [number, number] | null;
  /** 1:2 레코드 크기 — 참조는 배율 x, 문자는 회전(라디안 — 문자 레코드에 높이 칸이 없음) */
  size: number | null;
}

/** 1:2 레코드 자리·크기(참조 배율 x·문자 회전) */
function rec12(h: RealApp, e: Entity): { insert: { x: number; y: number }; size: number } | null {
  const r = annoState(h.doc, e)?.byScale.get('1:2');
  if (!r) return null;
  if (e.type === 'INSERT') {
    const f = blkFields(r);
    return f ? { insert: f.insert, size: f.scale.x } : null;
  }
  const f = textFields(r);
  return f ? { insert: f.insert, size: f.rotation } : null;
}

function seen(tag: string, h: RealApp, kind: 'INSERT' | 'TEXT'): Seen {
  const list = shown(h, kind);
  const e = list[0];
  const f = e ? rec12(h, e) : null;
  const ins = e as (Entity & { insert: { x: number; y: number } }) | undefined;
  const out: Seen = {
    count: list.length,
    names: e ? names(h, e) : [],
    rep: f ? [r6(f.insert.x), r6(f.insert.y)] : null,
    at: ins ? [r6(ins.insert.x), r6(ins.insert.y)] : null,
    size: f ? r6(f.size) : null,
  };
  console.log(`688 ${tag} ${JSON.stringify(out)}`);
  return out;
}

/** 정의 안 객체의 1:2 레코드 크기 */
function defSize(h: RealApp, e: Entity): number {
  return rec12(h, e)!.size;
}

describe('688차 ⑤: 분해로 드러난 안쪽 주석 객체는 블록 정의 안 그 객체의 축척 표현을 지킨다', () => {
  it('(ㄱ) EXPLODE 주석 아닌 OUTER(배율 1) 안 주석 SYM 참조 1:1·1:2 → 드러난 참조 1:1·1:2', async () => {
    const d = drawing();
    await feed(d.h, 'EXPLODE', [[d.outer]]);
    const r = seen('(ㄱ)', d.h, 'INSERT');
    expect(r.count, '드러난 참조 하나').toBe(1);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect(r.rep, '1:2 레코드 자리 = 드러난 참조 자리(정의 안에서 같음)').toEqual(r.at);
  });

  it('(ㄴ) EXPLODE OUTER 배율 2·회전 90° → 드러난 참조 1:1·1:2, 1:2 레코드도 참조 변환(자리·배율 ×2)', async () => {
    const d = drawing({ outerScale: 2, outerRot: 90 });
    const size = defSize(d.h, d.inner);
    await feed(d.h, 'EXPLODE', [[d.outer]]);
    const r = seen('(ㄴ)', d.h, 'INSERT');
    expect(r.count).toBe(1);
    expect(r.at, '드러난 참조 자리(100 + (−5)·2, 10·2)(시험 전제)').toEqual([90, 20]);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect({ rep: r.rep, size: r.size }).toEqual({ rep: r.at, size: r6(size * 2) });
  });

  it('(ㄷ) -INSERT *OUTER(분해해 넣기) → 드러난 참조 1:1·1:2', async () => {
    const d = drawing();
    await feed(d.h, '-INSERT', ['*OUTER', '200,0', '', '', '']);
    const r = seen('(ㄷ)', d.h, 'INSERT');
    expect(r.count, '모형 OUTER 참조는 그대로 두고 드러난 참조 하나').toBe(1);
    expect(r.at).toEqual([210, 5]);
    expect(r.names).toEqual(['1:1', '1:2']);
  });

  it('(ㄹ) EXPLODE OUTER 안 주석 TEXT 1:1·1:2 → 드러난 문자 1:1·1:2', async () => {
    const d = drawing({ kind: 'TEXT' });
    const size = defSize(d.h, d.inner);
    await feed(d.h, 'EXPLODE', [[d.outer]]);
    const r = seen('(ㄹ)', d.h, 'TEXT');
    expect(r.count).toBe(1);
    expect(r.names).toEqual(['1:1', '1:2']);
    expect({ rep: r.rep, size: r.size }).toEqual({ rep: r.at, size: r6(size) });
  });

  it('(ㅁ) 대조 — 주석 OUTER(바깥이 주석 블록 참조) EXPLODE → 드러난 SYM 참조는 지금 축척 하나(「Other scale representations are removed」)', async () => {
    const d = drawing({ outerAnno: true });
    await feed(d.h, 'EXPLODE', [[d.outer]]);
    const r = seen('(ㅁ)', d.h, 'INSERT');
    expect(r.count).toBe(1);
    expect(r.names).toEqual(['1:1']);
  });

  it('(ㅂ) 대조 — 안쪽 참조가 1:1 하나 → 드러난 참조 1:1', async () => {
    const d = drawing({ innerScales: ['1:1'] });
    await feed(d.h, 'EXPLODE', [[d.outer]]);
    const r = seen('(ㅂ)', d.h, 'INSERT');
    expect(r.count).toBe(1);
    expect(r.names).toEqual(['1:1']);
  });

  it('(ㅅ) EXPLODE 뒤 명령 취소(U) → OUTER 참조가 돌아오고 드러난 참조 없음, 정의 안 객체 표현 그대로', async () => {
    const d = drawing();
    await feed(d.h, 'EXPLODE', [[d.outer]]);
    await feed(d.h, 'U', []);
    const def = d.h.doc.blocks.get(tableKey('OUTER'))!;
    const r = { outer: d.h.doc.entityIndex.has(d.outer), shown: shown(d.h, 'INSERT').length, inner: names(d.h, def.entities.find((e) => e.type === 'INSERT')!) };
    console.log(`688 (ㅅ) ${JSON.stringify(r)}`);
    expect(r).toEqual({ outer: true, shown: 0, inner: ['1:1', '1:2'] });
  });
});
