// @vitest-environment jsdom
/**
 * 560차: 디자인센터 블록 설명의 기준점 글 — 전에는 그 도면 단위와 상관없이 소수 둘째 고정(`toFixed(2)` — 「기준점 12.35, 7.50」)이라,
 * 같은 점을 같은 도면에서 ID가 보이는 글(commands.ts — `formatLength(v, 도면 단위)`, 도면 표시 「x, y」)과 달랐다
 * (십진 LUPREC 4·0, 건축 단위). 디자인센터는 열린 다른 도면·읽은 파일도 보이므로 그 도면 자신의 헤더(LUNITS·LUPREC)를 따라야 한다.
 * 가드: 십진 LUPREC 2 도면은 전에도 같은 글.
 * 화면·명령행·엔진·글꼴은 가짜(559차 papersize559·417차 numfmt417 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { BlockDef, CadDocument, LineEntity } from '../../src/core/model';
import { entityDefaults, tableKey } from '../../src/core/model';
import { createNewDocument } from '../../src/core/newdoc';
import { registerCommands } from '../../src/app/commands';
import { registerDesignCenterCommands } from '../../src/app/designcenter';
import { DocState } from '../../src/app/docstate';
import { bindCommitHooks } from '../../src/app/hooks';
import { EditSession } from '../../src/edit/session';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 디자인센터 미리보기 캔버스 — jsdom에는 getContext가 없어(알림을 찍고 null) 처음부터 null(blockpreview는 null이면 그리지 않음 — location442 꼴) */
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

/** 시험이 끝난 뒤 명령·상자·디자인센터를 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});

interface Units {
  lunits: number;
  luprec: number;
}
const P = (x: number, y: number) => ({ x, y, z: 0 });

/** 도면 단위 헤더와 기준점 bp인 블록 하나(선 하나 — mlpurge555 꼴) */
function prepare(doc: CadDocument, u: Units, name: string, bp: { x: number; y: number }): void {
  doc.header.set('$LUNITS', u.lunits);
  doc.header.set('$LUPREC', u.luprec);
  const rec = `${name}R`;
  const line = { ...entityDefaults(), type: 'LINE', handle: `${name}L`, owner: rec, start: P(bp.x, bp.y), end: P(bp.x + 5, bp.y + 2) } as LineEntity;
  const def: BlockDef = { name, handle: `${name}1`, recordHandle: rec, basePoint: P(bp.x, bp.y), flags: 0, entities: [line] };
  doc.blocks.set(tableKey(name), def);
  doc.blockRecords.set(tableKey(name), { name, handle: `${name}T`, flags: 0, insertUnits: 0, explodable: true, scalable: true });
}

/** 한 경우: 지금 도면(그리고 있으면 둘째로 열린 도면 — 디자인센터가 그 도면의 블록을 봄) */
interface Case {
  name: string;
  units: Units;
  bp: { x: number; y: number };
  /** 있으면 디자인센터·ID가 이 둘째 도면(열린 다른 도면)의 블록·단위를 본다 */
  other?: { units: Units; bp: { x: number; y: number } };
}
const CASES: Case[] = [
  { name: '십진 LUPREC 4', units: { lunits: 2, luprec: 4 }, bp: { x: 12.3456, y: 7.5 } },
  { name: '십진 LUPREC 0', units: { lunits: 2, luprec: 0 }, bp: { x: 12.3456, y: 7.5 } },
  { name: '건축(1/16")', units: { lunits: 4, luprec: 4 }, bp: { x: 12.3456, y: 7.5 } },
  { name: '가드 — 십진 LUPREC 2(전에도 같음)', units: { lunits: 2, luprec: 2 }, bp: { x: 12.3456, y: 7.5 } },
  { name: '열린 다른 도면(건축) — 지금 도면은 십진 LUPREC 2', units: { lunits: 2, luprec: 2 }, bp: { x: 1, y: 2 }, other: { units: { lunits: 4, luprec: 4 }, bp: { x: 30.25, y: 6.5 } } },
];

function app(c: Case) {
  const h = makeApp((doc) => prepare(doc, c.units, 'BP', c.bp));
  let st = h.st;
  if (c.other) {
    const doc = createNewDocument('metric');
    prepare(doc, c.other.units, 'BQ', c.other.bp);
    st = new DocState(2, doc, 'b.dwg', 0, 0);
    st.session = new EditSession(doc, () => {});
    bindCommitHooks(h.app, st);
    h.app.docs.push(st);
  }
  registerCommands(h.app);
  registerDesignCenterCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.dynOn = false;
  cleanups.push(() => {
    void h.app.run('ADCCLOSE');
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  });
  return { ...h, target: st, index: c.other ? 1 : 0, block: c.other ? 'BQ' : 'BP', bp: c.other?.bp ?? c.bp };
}
type Harness = ReturnType<typeof app>;

/** 디자인센터: 그 도면(나무의 index번째 도면 줄) → 「블록」 → 그 블록 줄의 설명 「객체 n개 · 기준점 <x>, <y>」에서 기준점 글 */
async function centerBase(h: Harness): Promise<string> {
  void h.app.run('ADCENTER');
  await vi.waitFor(() => expect(document.querySelector('.dc-tree .n'), '디자인센터(시험 전제)').not.toBeNull());
  const docNode = () => [...document.querySelectorAll<HTMLElement>('.dc-tree .n:not(.k)')][h.index];
  if (docNode()?.getAttribute('aria-expanded') !== 'true') docNode()?.click();
  const kind = await vi.waitFor(() => {
    const rows = [...document.querySelectorAll<HTMLElement>('.dc-tree .n')];
    const d = docNode();
    const at = d ? rows.indexOf(d) : -1;
    const k = rows.slice(at + 1).find((n) => n.classList.contains('k') && n.firstElementChild?.textContent === '블록');
    expect(at >= 0 && d?.getAttribute('aria-expanded') === 'true' && !!k, `${h.index}번째 도면의 「블록」 종류 줄(시험 전제)`).toBe(true);
    return k!;
  });
  kind.click();
  // 블록은 그림 칸(.dc-item) — 하나를 고르면(왼쪽 단추 누름) 아래 설명 칸(.dc-desc)에 「이름\n객체 n개 · 기준점 x, y」
  const item = await vi.waitFor(() => {
    const r = [...document.querySelectorAll<HTMLElement>('.dc-content .dc-item')].find((x) => x.querySelector('[translate="no"]')?.textContent === h.block);
    expect(r, `디자인센터 블록 칸 ${h.block}(시험 전제)`).toBeTruthy();
    return r!;
  });
  item.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  const d = await vi.waitFor(() => {
    const t = document.querySelector('.dc-desc')?.textContent ?? '';
    expect(t.includes(' · 기준점 '), `디자인센터 설명 칸(시험 전제): ${t}`).toBe(true);
    return t;
  });
  await h.app.run('ADCCLOSE');
  return / · 기준점 (.*)$/.exec(d)?.[1] ?? `(없음: ${d})`;
}

/** 같은 도면에서 ID로 그 기준점을 찍었을 때 도면 표시 글 「x, y」(commands.ts — formatLength(v, 도면 단위)) */
async function idText(h: Harness): Promise<string> {
  h.app.active = h.target;
  void h.app.run('ID');
  await settle();
  (h.cmd as unknown as { type(t: string): void }).type(`${h.bp.x},${h.bp.y}`);
  await settle();
  return (h.view.overlay.marks.at(-1) as { text?: string } | undefined)?.text ?? '(ID 표시 없음)';
}

describe('디자인센터 블록 기준점 글 — 그 도면 단위(560차)', () => {
  it('블록 설명의 기준점 글이 같은 도면에서 ID가 같은 점을 보이는 글과 같음(십진 LUPREC 4·0·건축·열린 다른 도면, 가드 LUPREC 2)', async () => {
    const bad: string[] = [];
    let n = 0;
    for (const c of CASES) {
      const h = app(c);
      const center = await centerBase(h);
      const id = await idText(h);
      n++;
      if (center !== id) bad.push(`${c.name}: 디자인센터 「${center}」 ≠ ID 「${id}」`);
    }
    expect(n).toBe(5);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });
});
