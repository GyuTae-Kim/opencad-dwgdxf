// @vitest-environment jsdom
/**
 * 557차: 저장된 뷰의 크기 글 — -VIEW ? 목록(전에는 소수 넷째 고정)과 뷰 관리자 표(전에는 둘째 고정)가 같은 뷰를 다른 자릿수로 보이고,
 * 도면 단위(LUNITS·LUPREC)를 따르지 않던 것(464차 숫자 표시 일관성 감사가 남긴 ① — numfmt464 표 「viewcmds.ts: 다음 차수」).
 * 464차가 저장된 UCS 원점을 고친 꼴 그대로 앱 길이 글 하나(formatLength — ID·LIST·상태 막대와 같은 꼴)를 쓰는지 진짜 App으로 본다.
 * 화면·명령행·엔진·글꼴은 가짜(numfmt464 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ViewRecord } from '../../src/core/model';
import { tableKey } from '../../src/core/model';
import { formatLength } from '../../src/core/units';
import { registerViewCommands } from '../../src/app/viewcmds';
import { makeApp, settle } from '../polish/real-app';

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

/** 뷰 크기(도면 단위) — 넷째 자리 고정이면 「123.4568」, 둘째면 「123.46」 */
const W = 123.45678;
const H = 45.25;

interface Fmt {
  name: string;
  lunits: number;
  luprec: number;
}
const FMTS: Fmt[] = [
  { name: 'LUPREC 4', lunits: 2, luprec: 4 },
  { name: 'LUPREC 0', lunits: 2, luprec: 0 },
  { name: '건축', lunits: 4, luprec: 4 },
];

/** 단위 꼴 하나로 만든 도면의 진짜 App + 모형 뷰 V1(폭 W·높이 H) */
function app(f: Fmt) {
  const h = makeApp((doc) => {
    doc.header.set('$LUNITS', f.lunits);
    doc.header.set('$LUPREC', f.luprec);
    // 단위 꼬리(` mm`)가 없게 — 값 글만 견준다
    doc.header.set('$INSUNITS', 0);
  });
  registerViewCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.dynOn = false;
  const v: ViewRecord = {
    name: 'V1',
    flags: 0,
    center: { x: 60, y: 20 },
    width: W,
    height: H,
    viewDirection: { x: 0, y: 0, z: 1 },
    viewTarget: { x: 0, y: 0, z: 0 },
    twist: 0,
    handle: h.st.session.newHandle(),
  };
  h.doc.views.set(tableKey(v.name), v);
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    for (const b of document.querySelectorAll('.dialog-back')) b.remove();
  });
  const run = async (name: string, ...ts: string[]): Promise<string[]> => {
    const from = h.out().length;
    void h.app.run(name);
    await settle();
    for (const t of ts) {
      (h.cmd as unknown as { type(t: string): void }).type(t);
      await settle();
    }
    return h.out().slice(from);
  };
  return { ...h, run };
}

/** 한 자리에 보인 뷰 크기 글: 「폭」·「높이」 */
interface Shown {
  where: string;
  width: string;
  height: string;
}

/** -VIEW ?의 V1 줄과 뷰 관리자 표의 V1 크기 칸을 모은다 */
async function viewTexts(f: Fmt): Promise<Shown[]> {
  const h = app(f);
  const out: Shown[] = [];
  // -VIEW ?: 「V1  모형  폭 W, 높이 H」
  const line = (await h.run('-VIEW', '?')).find((t) => t.includes('V1') && t.includes('폭 ')) ?? '';
  const m = /폭 (.*), 높이 (.*)$/.exec(line);
  out.push({ where: '-VIEW ? 목록', width: m?.[1] ?? '(없음)', height: m?.[2] ?? '(없음)' });
  // 뷰 관리자 표(이름 · 공간 · 크기 「W × H」)
  await h.run('VIEW');
  const box = [...document.querySelectorAll('.dialog[aria-label="뷰 관리자"]')].at(-1);
  const tr = [...(box?.querySelectorAll('tbody tr') ?? [])].find((r) => r.querySelector('td')?.textContent === 'V1');
  const [w, hh] = (tr?.querySelectorAll('td')[2]?.textContent ?? '').split(' × ');
  out.push({ where: '뷰 관리자 표', width: w ?? '(없음)', height: hh ?? '(없음)' });
  box?.closest('.dialog-back')?.remove();
  return out;
}

describe('저장된 뷰 크기 글(557차)', () => {
  it('-VIEW ? 목록과 뷰 관리자 표가 같은 글이고 도면 단위(LUNITS·LUPREC)를 따른다 — LUPREC 4·0·건축', async () => {
    const bad: string[] = [];
    let n = 0;
    for (const f of FMTS) {
      const want = { width: formatLength(W, f), height: formatLength(H, f) };
      for (const s of await viewTexts(f)) {
        n++;
        for (const k of ['width', 'height'] as const) if (s[k] !== want[k]) bad.push(`${f.name} · ${s.where} · ${k === 'width' ? '폭' : '높이'}: 「${s[k]}」 ≠ 도면 단위 「${want[k]}」`);
      }
    }
    expect(n).toBe(6);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });

  it('LUPREC 0 도면은 두 자리 모두 소수 없는 「123」·「45」(못 박음 — formatLength 바뀜에도 뜻을 지킴)', async () => {
    const [list, dlg] = await viewTexts(FMTS[1]!);
    expect([list!.width, list!.height, dlg!.width, dlg!.height]).toEqual(['123', '45', '123', '45']);
  });
});
