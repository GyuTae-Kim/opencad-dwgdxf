// @vitest-environment jsdom
/**
 * 714차 ② 같은 값을 넣는 길이 여럿인데 한 길만 다르던 것 — 진짜 App 명령행과 진짜 DWG·DXF 쓰기·읽기
 *  ㉮ 여러 줄 축척 CMLSCALE: MLINE 축척(S)은 음수를 받고 변수 길(SETVAR·AutoLISP)은 거절, 0은 둘 다 거절했다. Autodesk 「CMLSCALE (System Variable)」: 0은 한 선으로
 *    겹치고 음수는 선 차례를 뒤집는다 — 둘 다 쓰는 값이다.
 *  ㉯ 기본 화살촉: 치수를 그리기 전에 치수 스타일·DIMBLK로 고르기만 하고 저장하면 블록이 없어 DWG는 빈 핸들, DXF는 치수 스타일의 그 변수를 뺐다(다시 열면 닫고 채움).
 *    DIMEX → DIMIM은 치수 스타일 관리자가 적는 철자(「_ARCHTICK」)로 그림 없는 블록을 만들었다.
 *  ㉰ 투명도: 특성 팔레트·-LAYER는 맞고, CHPROP·CHANGE BYBLOCK은 불투명도 0(보이지 않음), -HATCH는 친 %를 불투명도로 넣었으며(0 → 보이지 않음), AutoLISP entmod의
 *    ByBlock(440 . 16777216)은 ByLayer가 됐다. CHPROP의 100·−5는 말없이 끝 값으로 묶였다(-LAYER·-HATCH는 거절).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerCommands } from '../../src/app/commands';
import { registerDashHatchCommands } from '../../src/app/dashcmds-hatch';
import { registerLispCommands } from '../../src/app/lisp';
import { registerMLineCommands } from '../../src/app/mlinecmds';
import { registerPropCommands } from '../../src/app/propcmds';
import { GENERAL_FIELDS } from '../../src/app/propedit';
import { registerSysvarCommands } from '../../src/app/sysvars';
import { registerTableCommands } from '../../src/app/tables';
import type { CadDocument, Entity, MLineEntity } from '../../src/core/model';
import { MODEL_SPACE, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { importDimStylesOps, parseDimFile, writeDimFile } from '../../src/edit/blkcmds/dimfile';
import { builtinArrowBlock } from '../../src/edit/dim';
import { applyOps } from '../../src/edit/session';
import { readDwg, writeDwg } from '../../src/io/dwg';
import { readDxf } from '../../src/io/dxf/reader';
import { writeDxf } from '../../src/io/dxf/writer';
import { line, lw } from '../edit/make';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../polish/fakes')).FakeCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));

afterEach(() => document.body.replaceChildren());

type Fmt = { ext: 'dwg' | 'dxf'; version: string };
const FORMATS: Fmt[] = [
  { ext: 'dwg', version: 'AC1032' },
  { ext: 'dwg', version: 'AC1018' },
  { ext: 'dwg', version: 'AC1015' },
  { ext: 'dxf', version: 'AC1032' },
  { ext: 'dxf', version: 'AC1015' },
];
const save = (doc: CadDocument, f: Fmt) => (f.ext === 'dwg' ? writeDwg(doc, { version: f.version as never }) : writeDxf(doc, { version: f.version as never }));
const read = (b: Uint8Array, f: Fmt): CadDocument => (f.ext === 'dwg' ? readDwg(b) : readDxf(b));

function app(...ents: Entity[]): RealApp {
  const h = makeApp();
  registerCommands(h.app);
  registerTableCommands(h.app);
  registerSysvarCommands(h.app);
  registerLispCommands(h.app);
  registerMLineCommands(h.app);
  registerPropCommands(h.app);
  registerDashHatchCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.otrackOn = false;
  h.app.dynOn = false;
  const owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  for (const e of ents) h.st.session.commit({ label: 'T', ops: [{ kind: 'add', block: MODEL_SPACE, entity: Object.assign(e, { owner }) }] });
  return h;
}
async function feed(h: RealApp, cmd: string, inputs: string[]): Promise<void> {
  void h.app.run(cmd);
  await settle();
  for (const t of inputs) {
    if (!h.app.pendingInput) break;
    h.app.submitInput(t);
    await settle();
  }
  if (h.app.pendingInput) h.app.cancel();
  await settle();
}
/** 리스프 식의 값 글(오류면 「거절」) — savedtab713 꼴 */
async function lisp(h: RealApp, expr: string): Promise<string> {
  const n = h.out().length;
  h.app.submitInput(`(strcat "R714" "=" (vl-princ-to-string ${expr}) ";")`);
  const tail = (): string => h.out().slice(n).join('\n');
  await vi.waitFor(() => expect(tail(), '리스프 끝남').toMatch(/R714=[^;]*;|변수 설정 거부|잘못된 DXF/), { timeout: 3000, interval: 10 });
  await settle();
  return /R714=([^;]*);/.exec(tail())?.[1] ?? '거절';
}

// ---------------------------------------------------------------------------
// ㉮ CMLSCALE
// ---------------------------------------------------------------------------

describe('714차 ㉮ 여러 줄 축척 — MLINE 축척(S)·SETVAR·AutoLISP setvar가 같은 값을 받는다', () => {
  it.each([-2, 0, 3])('%s: 세 길 모두 머리말에 들어가고, 그 축척으로 그린 여러 줄이 DWG·DXF 왕복에서 그대로', async (v) => {
    const a = app();
    await feed(a, 'SETVAR', ['CMLSCALE', String(v)]);
    expect(a.doc.header.get('$CMLSCALE'), 'SETVAR').toBe(v);
    const b = app();
    expect(await lisp(b, `(setvar "CMLSCALE" ${v}.0)`), 'setvar').not.toBe('거절');
    expect(b.doc.header.get('$CMLSCALE'), 'setvar').toBe(v);
    const c = app();
    await feed(c, 'MLINE', ['S', String(v), '0,0', '100,0', '']);
    expect(c.doc.header.get('$CMLSCALE'), 'MLINE').toBe(v);
    const ml = (d: CadDocument): MLineEntity => d.blocks.get(MODEL_SPACE)!.entities.find((e): e is MLineEntity => e.type === 'MLINE')!;
    // 자리맞추기 맨 위(T): 요소 0.5·−0.5의 거리는 0·−1 × 축척 — 음수면 기준선 왼쪽(위)으로 뒤집힌다
    const dist = (d: CadDocument): number[] => ml(d).vertices[0]!.elements.map((e) => e.params[0]! + 0);
    expect([ml(c.doc).scale, dist(c.doc)]).toEqual([v, [0, -v + 0]]);
    for (const f of FORMATS) {
      const back = read(save(c.doc, f).data, f);
      expect([back.header.get('$CMLSCALE'), ml(back).scale, dist(back)], `${f.ext} ${f.version}`).toEqual([v, v, [0, -v + 0]]);
    }
  });

  it('가드 — 선종류 축척 LTSCALE·CELTSCALE은 전처럼 0·음수를 거절', async () => {
    for (const n of ['LTSCALE', 'CELTSCALE'])
      for (const v of ['0', '-1']) {
        const h = app();
        const before = h.doc.header.get(`$${n}`);
        await feed(h, 'SETVAR', [n, v]);
        expect(h.doc.header.get(`$${n}`), `${n} ${v}`).toBe(before);
      }
  });
});

// ---------------------------------------------------------------------------
// ㉯ 기본 화살촉
// ---------------------------------------------------------------------------

/** 앞 밑줄·대소문자를 뺀 화살촉 이름(DWG 머리말 읽기는 밑줄을 뺀다) */
const arrowKey = (v: unknown): string => String(v ?? '').replace(/^_/, '').toUpperCase();

/** 치수는 하나도 없이 머리말 DIMBLK와 치수 스타일 화살촉만 고른 새 도면(치수 스타일 관리자가 적는 철자) */
function arrowDoc(): CadDocument {
  const doc = createNewDocument('metric');
  doc.header.set('$DIMBLK', '_Dot');
  const s = [...doc.dimStyles.values()][0]!;
  s.vars.DIMBLK = '_ARCHTICK';
  s.vars.DIMLDRBLK = '_OPEN30';
  return doc;
}

describe('714차 ㉯ 치수를 그리기 전에 고른 기본 화살촉이 저장한 도면에 남는다', () => {
  it.each([...FORMATS, { ext: 'dxf', version: 'AC1009' } as Fmt])('$ext $version: 머리말 DIMBLK·치수 스타일 화살촉과 그 블록', (f) => {
    const doc = arrowDoc();
    const blocks = [...doc.blocks.keys()];
    const out = save(doc, f);
    expect(out.warnings.map((w) => w.code)).not.toContain('dimstyle.ref_missing');
    expect([...doc.blocks.keys()], '화면 문서는 그대로').toEqual(blocks);
    const back = read(out.data, f);
    const style = [...back.dimStyles.values()].find((s) => s.name === [...doc.dimStyles.values()][0]!.name)!;
    expect([arrowKey(back.header.get('$DIMBLK')), arrowKey(style.vars.DIMBLK)]).toEqual(['DOT', 'ARCHTICK']);
    for (const n of ['_Dot', '_ArchTick', '_Open30']) expect(back.blocks.get(tableKey(n))?.entities.length, n).toBe(builtinArrowBlock(n).length);
    // R12에는 지시선 화살촉 변수가 없다
    if (f.version !== 'AC1009') expect(arrowKey(style.vars.DIMLDRBLK)).toBe('OPEN30');
  });

  it.each(FORMATS)('가드 — $ext $version: 고르지 않은 도면·닫고 채움·모르는 이름은 블록을 더하지 않고, 있는 블록은 그대로', (f) => {
    const names = (d: CadDocument): string[] => [...read(save(d, f).data, f).blocks.keys()].sort();
    const plain = names(createNewDocument('metric'));
    const odd = createNewDocument('metric');
    odd.header.set('$DIMBLK', '_ClosedFilled');
    [...odd.dimStyles.values()][0]!.vars.DIMBLK = '없는블록';
    expect(names(odd)).toEqual(plain);
    // 한 번 저장한 도면을 다시 저장해도 늘지 않는다
    const once = read(save(arrowDoc(), f).data, f);
    expect(names(once)).toEqual([...once.blocks.keys()].sort());
  });

  it('DIMEX → DIMIM: 치수 스타일 관리자가 적은 「_ARCHTICK」도 그림 있는 블록으로(전에는 빈 블록이라 화살촉이 보이지 않았다)', () => {
    const src = arrowDoc();
    const name = [...src.dimStyles.values()][0]!.name;
    const dst = createNewDocument('metric');
    let n = 0xf000;
    const r = importDimStylesOps(dst, parseDimFile(writeDimFile(src, [name]).text), true, () => (n++).toString(16).toUpperCase());
    applyOps(dst, r.ops);
    expect(dst.blocks.get('_ARCHTICK')!.entities.length).toBe(builtinArrowBlock('_ArchTick').length);
    expect(dst.dimStyles.get(tableKey(name))!.vars.DIMBLK).toBe('_ArchTick');
  });
});

// ---------------------------------------------------------------------------
// ㉰ 투명도
// ---------------------------------------------------------------------------

/** 특성 팔레트 투명도 칸의 값(이름표 → 객체 값) — 견줄 기준 */
const PALETTE = new Map(GENERAL_FIELDS.find((f) => f.label === '투명도')!.options!(createNewDocument('metric')).map((o) => [o.label.toUpperCase(), Number(o.value)]));

describe('714차 ㉰ 투명도 — CHPROP·CHANGE·-HATCH·AutoLISP가 특성 팔레트와 같은 값을 넣는다', () => {
  const VALUES = ['ByLayer', 'ByBlock', '0', '50', '90'];
  const sel = (h: RealApp): Entity => h.doc.entityIndex.get('F1')!;
  const target = (): Entity => ({ ...line(0, 0, 10, 0), handle: 'F1', transparency: 128 }) as Entity;

  it.each(VALUES)('%s', async (v) => {
    const want = PALETTE.get(v.toUpperCase())!;
    for (const [cmd, pre] of [['CHPROP', []], ['CHANGE', ['P']]] as [string, string[]][]) {
      const h = app(target());
      h.app.setSelection(['F1']);
      await feed(h, cmd, [...pre, 'TR', v, '']);
      expect(sel(h).transparency, cmd).toBe(want);
    }
    const h = app(lw([[0, 0], [10, 0], [10, 10], [0, 10]], true) as Entity);
    await feed(h, '-HATCH', ['T', v, '5,5', '']);
    const hatch = h.doc.blocks.get(MODEL_SPACE)!.entities.find((e) => e.type === 'HATCH');
    expect(hatch?.transparency, `-HATCH: ${h.out().slice(-4).join(' / ')}`).toBe(want);
  });

  it.each(['100', '-5', '1,2', 'x'])('CHPROP 「%s」: -LAYER처럼 거절하고 객체는 그대로', async (v) => {
    const h = app(target());
    h.app.setSelection(['F1']);
    await feed(h, 'CHPROP', ['TR', v, '']);
    expect(sel(h).transparency).toBe(128);
    expect(h.out().join('\n')).toContain('0에서 90 사이의 값을 입력하십시오.');
  });

  it('AutoLISP: entget이 ByBlock을 440으로 내고, entmod가 ByBlock·불투명도·ByLayer를 그대로 받는다', async () => {
    const h = app({ ...target(), transparency: -2 } as Entity);
    const e = '(setq e (entget (handent "F1")))';
    expect(await lisp(h, `(progn ${e} (cdr (assoc 440 e)))`)).toBe('16777216');
    for (const [g, want] of [[0x2000080, 128], [0x1000000, -2], [0, -1]]) {
      expect(await lisp(h, `(progn ${e} (if (entmod (append (vl-remove (assoc 440 e) e) '((440 . ${g})))) "됨" "nil"))`)).toBe('됨');
      expect(sel(h).transparency, String(g)).toBe(want);
    }
  });
});
