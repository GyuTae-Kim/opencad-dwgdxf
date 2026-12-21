// @vitest-environment jsdom
/**
 * 417차: 치수·숫자 표시 일관성 감사(NC 294·SKP 308·STEP 305차와 같은 주제). 표는 docs/CHANGELOG.md 417차 절.
 * 같은 값(12.34549·−0.0004·0·1e21·−1e-9·각도 33.33333°)을 LUPREC 4·LUPREC 0·LUNITS 건축·AUNITS 도분초 도면에서 실제 앱의 자리마다 —
 * 명령행 DIST·ID·LIST, 휴대폰 보기 측정 카드·정보 카드, 도면 위 측정 표시, 상태 막대 좌표(COORDS 1·2), 특성 팔레트(고치는 칸·읽기 줄), 빠른 특성 칸 —
 * 보이게 해 글을 모아 견준다.
 * 나) 0으로 반올림된 음수의 부호(「-0.0000」·LUPREC 0의 「-0」·건축 `-0'-0"`)·JS 지수 꼴 「1e+21」·NaN·Infinity·숫자 열여섯 자리 넘게 이은 글(건축 1e21)·
 *     쉼표 소수가 화면 글에 있으면 어김.
 * 가) 같은 값이 자리마다 다른 글이면 어김(치수 측정값: LIST·정보 카드 「33.3333°」 ↔ 특성 팔레트·빠른 특성의 라디안 「0.581776」, 「12.3455」 ↔ 「12.34549」).
 * 바) 도면 내용 쪽 글(AutoLISP rtos — AutoCAD API 꼴)은 그대로.
 * 진짜 App·명령·MobileView·Palette, 화면·명령행·엔진·글꼴은 가짜(infocard241·measurecard-units240 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 * 736차: 측량 좌표(1234567.891, 2345678.912)에서 시작하는 선과 UTM 좌표(312345.678, 4123456.789)에 둔 닫힌 사각형(12.34 × 5.67)도 —
 * 좌표는 특성 팔레트 칸·LIST·ID(명령행·카드·도면 표시)·상태 막대, 넓이·둘레는 특성 팔레트·정보 카드·LIST·AREA(명령행·카드·도면 표시)에서 견준다
 * (넓이는 원점의 같은 사각형과 같은 「69.9678」 — 전에는 절대 좌표 곱의 끝자리 오차로 모든 자리가 「69.9680」).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DimensionEntity, Entity, LineEntity, LwPolylineEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { coordsText } from '../../src/app/coords';
import { DIMENSION_FIELDS, commonValue, formatValue } from '../../src/app/propedit';
import { MobileView } from '../../src/app/ui/mobileview';
import { Palette } from '../../src/app/ui/palettes';
import { rtos } from '../../src/edit/lisp/text';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 시험이 끝난 뒤 카드·팔레트가 다시 그리지 않게 떼어 낸다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});

interface Fmt {
  name: string;
  lunits: number;
  luprec: number;
  aunits: number;
  auprec: number;
}
const FMTS: Fmt[] = [
  { name: 'LUPREC 4', lunits: 2, luprec: 4, aunits: 0, auprec: 0 },
  { name: 'LUPREC 0', lunits: 2, luprec: 0, aunits: 0, auprec: 0 },
  { name: '건축', lunits: 4, luprec: 4, aunits: 0, auprec: 0 },
  { name: '도분초', lunits: 2, luprec: 4, aunits: 1, auprec: 4 },
];

const R = 12.34549;
/** 736차: 측량 좌표(원점에서 먼 점)와 UTM 좌표에 둔 사각형의 꼭짓점·가로·세로 — 넓이 69.9678(12.34 × 5.67), 둘레 36.02 */
const BX = 1234567.891;
const BY = 2345678.912;
const UX = 312345.678;
const UY = 4123456.789;
const UW = 12.34;
const UH = 5.67;
const ANG = (33.33333 * Math.PI) / 180;
const TINY = -1e-9;
const V = (x: number, y: number, z = 0) => ({ x, y, z });

/** 한 자리에 보인 글: group이 같으면 같은 값이다 */
interface Shown {
  fmt: string;
  where: string;
  group: string;
  text: string;
}

/** 단위 꼴 하나로 만든 도면에서 자리마다의 글을 모은다 */
async function collect(f: Fmt): Promise<Shown[]> {
  const h = makeApp((doc) => {
    doc.header.set('$LUNITS', f.lunits);
    doc.header.set('$LUPREC', f.luprec);
    doc.header.set('$AUNITS', f.aunits);
    doc.header.set('$AUPREC', f.auprec);
    // 단위 꼬리(` mm`)가 없게 — 값 글만 견준다
    doc.header.set('$INSUNITS', 0);
  });
  registerCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.dynOn = false;
  const root = document.body.appendChild(document.createElement('div'));
  const mv = new MobileView(h.app, { openPalette() {}, closePalette() {}, modeChanged() {} }, root);
  root.append(mv.bar, mv.card);
  const pal = new Palette(h.app, root);
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    root.remove();
  });
  mv.apply(true);
  await settle();
  const out: Shown[] = [];
  const put = (where: string, group: string, text: string | null | undefined) => {
    if (text !== null && text !== undefined) out.push({ fmt: f.name, where, group, text });
  };
  const type = async (t: string) => {
    (h.cmd as unknown as { type(t: string): void }).type(t);
    await settle();
  };
  const add = (e: Entity) => {
    e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
    h.st.session.commit({ label: 'T', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
    return e.handle;
  };
  const line = (a: ReturnType<typeof V>, b: ReturnType<typeof V>) => add({ ...entityDefaults(), type: 'LINE', handle: h.st.session.newHandle(), start: a, end: b } as LineEntity);
  const dim = (kind: number, measurement: number) =>
    add({
      ...entityDefaults(),
      type: 'DIMENSION',
      handle: h.st.session.newHandle(),
      block: '*D0',
      dimStyle: 'ISO-25',
      dimType: 32 | kind,
      defPoint: V(5, 3),
      textMid: V(2.5, 3.5),
      defPoint2: V(0, 0),
      defPoint3: V(5, 0),
      defPoint4: V(0, 0),
      defPoint5: V(0, 0),
      text: '',
      measurement,
      rotation: 0,
      obliqueAngle: 0,
      textRotation: 0,
      horizontalDirection: 0,
      attachment: 5,
      leaderLength: 0,
      lineSpacingStyle: 1,
      lineSpacingFactor: 1,
    } as DimensionEntity);
  const rect = (x: number, y: number, w: number, hh: number) =>
    add({
      ...entityDefaults(),
      type: 'LWPOLYLINE',
      handle: h.st.session.newHandle(),
      verts: new Float64Array([x, y, 0, x + w, y, 0, x + w, y + hh, 0, x, y + hh, 0]),
      widths: undefined,
      closed: true,
      plinegen: false,
      constantWidth: 0,
      elevation: 0,
    } as LwPolylineEntity);
  const lastMark = () => (h.view.overlay.marks.at(-1) as { text?: string } | undefined)?.text ?? null;
  /** 측정 카드: 큰 값과 보조 줄(이름 → 값) */
  const measureCard = () => {
    const big = mv.card.querySelector('.mv-big')?.textContent ?? null;
    const sub = new Map<string, string>();
    const s = mv.card.querySelector('.mv-sub');
    if (s) {
      const ks = [...s.querySelectorAll(':scope > span')].map((x) => x.textContent ?? '');
      const vs = [...s.querySelectorAll(':scope > b')].map((x) => x.textContent ?? '');
      ks.forEach((k, i) => sub.set(k, vs[i] ?? ''));
    }
    return { big, sub };
  };

  // DIST: 두 점(친 좌표 — 스냅·추적 없이). groups: 거리·각도·ΔX·ΔY 값의 무리 이름
  const dist = async (a: string, b: string, g: Record<'d' | 'a' | 'dx' | 'dy', string>) => {
    const from = h.out().length;
    void h.app.run('DIST');
    await settle();
    await type(a);
    await type(b);
    const lines = h.out().slice(from);
    const m = /^거리 = (.*?), {2}XY 평면에서의 각도 = (.*?), {2}XY 평면으로부터의 각도 = (.*)$/.exec(lines.find((t) => t.startsWith('거리 = ')) ?? '');
    const n = /^X 증분 = (.*?), {2}Y 증분 = (.*?), {2}Z 증분 = (.*)$/.exec(lines.find((t) => t.startsWith('X 증분 = ')) ?? '');
    put('명령행 DIST', g.d, m?.[1]);
    put('명령행 DIST', g.a, m?.[2]);
    put('명령행 DIST', `${g.d} 기운 각도`, m?.[3]);
    put('명령행 DIST', g.dx, n?.[1]);
    put('명령행 DIST', g.dy, n?.[2]);
    put('명령행 DIST', `${g.d} ΔZ`, n?.[3]);
    put('도면 위 측정 표시', g.d, lastMark());
    const c = measureCard();
    put('휴대폰 측정 카드', g.d, c.big);
    put('휴대폰 측정 카드', g.a, c.sub.get('각도'));
    put('휴대폰 측정 카드', g.dx, c.sub.get('ΔX'));
    put('휴대폰 측정 카드', g.dy, c.sub.get('ΔY'));
  };

  /** 원점에서 33.33333° 방향 12.34549(선 L3의 끝 — DIST·상태 막대 극좌표와 LIST 길이·각도·델타가 같은 값) */
  const e3 = V(R * Math.cos(ANG), R * Math.sin(ANG));
  // (1) 객체 먼저: 정보 카드는 명령 결과 띠가 없을 때 보인다(명령을 돌리기 전에 모은다)
  const objects: { tag: string; hd: string; edit: Record<string, string> }[] = [
    // 시작점 (−0.0004, −1e-9): 좌표 칸·LIST 시작점
    { tag: 'L1', hd: line(V(-0.0004, TINY, TINY), V(R, TINY, TINY)), edit: { '시작 X': 'L1 시작 X', '시작 Y': 'L1 시작 Y', '시작 Z': 'L1 시작 Z' } },
    // 1e21 끝: 과학 꼴(건축 단위도)
    { tag: 'L2', hd: line(V(0, 0), V(1e21, 0)), edit: { '끝 X': 'L2 끝 X' } },
    { tag: 'L3', hd: line(V(0, 0), e3), edit: {} },
    { tag: '길이 치수', hd: dim(0, R), edit: { 측정값: '길이 치수 측정값' } },
    { tag: '각도 치수', hd: dim(2, ANG), edit: { 측정값: '각도 치수 측정값' } },
    // 736차: 측량 좌표에서 시작하는 선(좌표 칸·LIST 시작점)과 사각형(길이 = 둘레·면적)
    { tag: 'B선', hd: line(V(BX, BY), V(BX + 3, BY + 4)), edit: { '시작 X': 'B선 시작 X', '시작 Y': 'B선 시작 Y' } },
    { tag: 'B사각형', hd: rect(UX, UY, UW, UH), edit: {} },
  ];
  /** 이 무리로 견줄 줄 이름(LIST·정보 카드·팔레트 읽기 줄) */
  const ROWS = ['길이', '각도', '델타 X', '델타 Y', '측정값', '면적'];
  for (const o of objects) {
    h.app.setSelection([o.hd], 'replace');
    mv.refresh();
    pal.open('props');
    await settle();
    // 정보 카드(보기 모드에서 객체 하나를 누른 뒤)
    for (const dt of mv.card.querySelectorAll('.mv-rows dt')) {
      const k = dt.textContent ?? '';
      if (ROWS.includes(k)) put('휴대폰 정보 카드', `${o.tag} ${k}`, dt.nextElementSibling?.textContent);
    }
    // 특성 팔레트: 읽기 줄(측정·정보)과 고치는 칸
    for (const r of pal.el.querySelectorAll('.prop-row:not(.edit)')) {
      const k = r.querySelector('.k')?.textContent ?? '';
      if (ROWS.includes(k)) put('특성 팔레트 읽기 줄', `${o.tag} ${k}`, r.querySelector('.v')?.textContent);
    }
    for (const r of pal.el.querySelectorAll('.prop-row.edit')) {
      const k = r.querySelector('.k')?.textContent ?? '';
      const g = o.edit[k];
      if (g) put('특성 팔레트 칸', g, (r.querySelector('input') as HTMLInputElement | null)?.value);
    }
    // 빠른 특성 칸(editcmds2-qp.ts — 같은 항목 값의 formatValue)
    const e = h.doc.entityIndex.get(o.hd)!;
    if (e.type === 'DIMENSION') {
      const fld = DIMENSION_FIELDS.find((x) => x.label === '측정값')!;
      put('빠른 특성 칸', o.edit['측정값']!, formatValue(fld, commonValue(fld, [e], h.doc).value, h.st.units));
    }
  }
  // (2) 명령행 LIST(하나씩 고른 채)
  for (const o of objects) {
    h.app.setSelection([o.hd], 'replace');
    const from = h.out().length;
    void h.app.run('LIST');
    await settle();
    for (const t of h.out().slice(from)) {
      const m = /^ {4}(.+?): (.*)$/.exec(t);
      if (!m) continue;
      const [, k, v] = m;
      if (ROWS.includes(k!)) put('명령행 LIST', `${o.tag} ${k}`, v);
      if (k === '시작점' || k === '끝점') {
        const xyz = v!.split(', ');
        const pre = `${o.tag} ${k === '시작점' ? '시작' : '끝'}`;
        put('명령행 LIST', `${pre} X`, xyz[0]);
        put('명령행 LIST', `${pre} Y`, xyz[1]);
        put('명령행 LIST', `${pre} Z`, xyz[2]);
      }
    }
  }
  h.app.setSelection([], 'replace');

  // (3) DIST: 12.34549 왼쪽·0.0004 아래(ΔY −0.0004 — LUPREC 0·건축에서 0으로 반올림)
  await dist(`${R},0`, '0,-0.0004', { d: 'D1 거리', a: 'D1 각도', dx: 'D1 ΔX', dy: 'D1 ΔY' });
  // (4) DIST: 원점 → L3 끝
  await dist('0,0', `${e3.x},${e3.y}`, { d: 'L3 길이', a: 'L3 각도', dx: 'L3 델타 X', dy: 'L3 델타 Y' });

  // (5) ID: X −0.0004, Y 12.34549, Z −1e-9 — 명령행·카드·도면 표시·상태 막대(같은 점)
  {
    const from = h.out().length;
    void h.app.run('ID');
    await settle();
    await type('-0.0004,12.34549,-0.000000001');
    const m = /^X = (.*?) {5}Y = (.*?) {5}Z = (.*)$/.exec(h.out().slice(from).find((t) => t.startsWith('X = ')) ?? '');
    put('명령행 ID', 'P X', m?.[1]);
    put('명령행 ID', 'P Y', m?.[2]);
    put('명령행 ID', 'P Z', m?.[3]);
    const c = measureCard();
    const [cx, cy] = (c.big ?? '').split(', ');
    put('휴대폰 측정 카드', 'P X', cx);
    put('휴대폰 측정 카드', 'P Y', cy);
    put('휴대폰 측정 카드', 'P Z', c.sub.get('Z'));
    const [mx, my] = (lastMark() ?? '').split(', ');
    put('도면 위 측정 표시', 'P X', mx);
    put('도면 위 측정 표시', 'P Y', my);
    const [sx, sy, sz] = coordsText(h.st, { x: -0.0004, y: R }, TINY, null).split(', ');
    put('상태 막대 좌표(COORDS 1)', 'P X', sx);
    put('상태 막대 좌표(COORDS 1)', 'P Y', sy);
    put('상태 막대 좌표(COORDS 1)', 'P Z', sz);
    // COORDS 2(점을 물을 때 기준점에서 상대 극좌표): 거리<각도, Z
    const polar = /^(.*)<(.*), (.*)$/.exec(coordsText(h.st, e3, TINY, { x: 0, y: 0 }));
    put('상태 막대 좌표(COORDS 2)', 'L3 길이', polar?.[1]);
    put('상태 막대 좌표(COORDS 2)', 'L3 각도', polar?.[2]);
    put('상태 막대 좌표(COORDS 2)', 'P Z', polar?.[3]);
  }
  // (6) 736차 ID: 측량 좌표 — 명령행·카드·도면 표시·상태 막대(선 B선의 시작점과 같은 점)
  {
    const from = h.out().length;
    void h.app.run('ID');
    await settle();
    await type(`${BX},${BY}`);
    const m = /^X = (.*?) {5}Y = (.*?) {5}Z = (.*)$/.exec(h.out().slice(from).find((t) => t.startsWith('X = ')) ?? '');
    put('명령행 ID', 'B선 시작 X', m?.[1]);
    put('명령행 ID', 'B선 시작 Y', m?.[2]);
    const c = measureCard();
    const [cx, cy] = (c.big ?? '').split(', ');
    put('휴대폰 측정 카드', 'B선 시작 X', cx);
    put('휴대폰 측정 카드', 'B선 시작 Y', cy);
    const [mx, my] = (lastMark() ?? '').split(', ');
    put('도면 위 측정 표시', 'B선 시작 X', mx);
    put('도면 위 측정 표시', 'B선 시작 Y', my);
    const [sx, sy] = coordsText(h.st, { x: BX, y: BY }, 0, null).split(', ');
    put('상태 막대 좌표(COORDS 1)', 'B선 시작 X', sx);
    put('상태 막대 좌표(COORDS 1)', 'B선 시작 Y', sy);
  }
  // (7) 736차 AREA: 사각형 B사각형(UTM 좌표)의 네 꼭짓점을 찍어 — 명령행 면적·둘레, 측정 카드(큰 값 면적·보조 줄 둘레), 도면 위 표시
  {
    const from = h.out().length;
    void h.app.run('AREA');
    await settle();
    for (const [x, y] of [
      [UX, UY],
      [UX + UW, UY],
      [UX + UW, UY + UH],
      [UX, UY + UH],
    ] as const)
      await type(`${x},${y}`);
    await type('');
    const m = /^면적 = (.*?), {2}둘레 = (.*)$/.exec(h.out().slice(from).find((t) => t.startsWith('면적 = ')) ?? '');
    put('명령행 AREA', 'B사각형 면적', m?.[1]);
    put('명령행 AREA', 'B사각형 길이', m?.[2]);
    const c = measureCard();
    put('휴대폰 측정 카드', 'B사각형 면적', c.big);
    put('휴대폰 측정 카드', 'B사각형 길이', c.sub.get('둘레'));
    put('도면 위 측정 표시', 'B사각형 면적', /^면적 (.*)$/.exec(lastMark() ?? '')?.[1]);
  }
  return out;
}

/** (나) 화면 글에 있으면 안 되는 꼴 */
const BAD: { why: string; re: RegExp }[] = [
  // 앞이 줄 처음·빈칸·=·(·,·<·: 인 「-0」(건축 `1'-0"`의 피트·인치 사이 붙임표는 빼고)
  { why: '0으로 반올림된 음수의 부호', re: /(?:^|[\s=(,<:])-0(?:\.0+)?(?![\d.])/ },
  { why: 'JS 지수 꼴', re: /\de[+-]\d/ },
  { why: 'NaN·Infinity', re: /NaN|Infinity/ },
  { why: '숫자 열여섯 자리 넘게 이음', re: /\d{16,}/ },
  { why: '쉼표 소수(다시 넣으면 다른 값)', re: /\d,\d/ },
];

describe('치수·숫자 표시 일관성(417차)', () => {
  it('(나)(라) 네 단위 꼴의 모든 자리에 「-0」·「1e+21」·NaN·숫자 스무 자리·쉼표 소수가 없다', async () => {
    const bad: string[] = [];
    let seen = 0;
    for (const f of FMTS) {
      const shown = await collect(f);
      seen += shown.length;
      for (const s of shown) for (const b of BAD) if (b.re.test(s.text)) bad.push(`${s.fmt} · ${s.where} · ${s.group}: 「${s.text}」 — ${b.why}`);
    }
    // 셈이 비지 않는다(자리를 모두 모았다)
    expect(seen).toBeGreaterThan(150);
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('(가) 같은 값은 자리마다 같은 글 — 명령행 DIST·ID·LIST, 측정·정보 카드, 도면 표시, 상태 막대, 특성 팔레트, 빠른 특성', async () => {
    const diff: string[] = [];
    let groups = 0;
    for (const f of FMTS) {
      const byGroup = new Map<string, Shown[]>();
      for (const s of await collect(f)) byGroup.set(s.group, [...(byGroup.get(s.group) ?? []), s]);
      for (const [g, list] of byGroup) {
        if (list.length < 2) continue;
        groups++;
        if (new Set(list.map((s) => s.text)).size > 1) diff.push(`${f.name} · ${g}: ${list.map((s) => `${s.where} 「${s.text}」`).join(' ↔ ')}`);
      }
    }
    // 자리 둘 넘게 보이는 값 무리가 단위 꼴마다 있다(셈이 비지 않음)
    expect(groups).toBeGreaterThan(40);
    expect(diff, diff.join('\n')).toEqual([]);
  });

  it('(가) 각도 치수의 측정값은 도 — 특성 팔레트·빠른 특성도 LIST·정보 카드와 같은 「33.3333°」', async () => {
    const shown = await collect(FMTS[0]!);
    const ang = shown.filter((s) => s.group === '각도 치수 측정값');
    expect(ang.map((s) => s.where).sort()).toEqual(['명령행 LIST', '빠른 특성 칸', '특성 팔레트 칸', '휴대폰 정보 카드']);
    expect(ang.filter((s) => s.text !== '33.3333°').map((s) => `${s.where} 「${s.text}」`)).toEqual([]);
  });

  it('(가) 측량 좌표·넓이(736차) — 좌표 칸·LIST·ID·상태 막대는 「1234567.8910」, UTM 좌표 사각형 넓이는 특성 팔레트·정보 카드·LIST·AREA 모두 원점에서와 같은 「69.9678」', async () => {
    const shown = await collect(FMTS[0]!);
    const of = (g: string) => shown.filter((s) => s.group === g);
    const want: Record<string, string> = {
      'B선 시작 X': '1234567.8910',
      'B선 시작 Y': '2345678.9120',
      'B사각형 면적': '69.9678',
      'B사각형 길이': '36.0200',
    };
    for (const [g, text] of Object.entries(want)) expect(of(g).filter((s) => s.text !== text).map((s) => `${g} · ${s.where} 「${s.text}」`)).toEqual([]);
    expect(of('B선 시작 X').map((s) => s.where).sort()).toEqual(['도면 위 측정 표시', '명령행 ID', '명령행 LIST', '상태 막대 좌표(COORDS 1)', '특성 팔레트 칸', '휴대폰 측정 카드']);
    expect(of('B사각형 면적').map((s) => s.where).sort()).toEqual(['도면 위 측정 표시', '명령행 AREA', '명령행 LIST', '특성 팔레트 읽기 줄', '휴대폰 정보 카드', '휴대폰 측정 카드']);
    expect(of('B사각형 길이').map((s) => s.where).sort()).toEqual(['명령행 AREA', '명령행 LIST', '특성 팔레트 읽기 줄', '휴대폰 정보 카드', '휴대폰 측정 카드']);
  });

  it('(바) AutoLISP rtos(AutoCAD API 꼴)는 그대로 — 화면 글만 바꾼다', () => {
    expect(rtos(-0.0004, 4, 4, 0)).toBe(`-0'-0"`);
    expect(rtos(-0.0004, 5, 2, 0)).toBe('-0');
    expect(rtos(12.5, 4, 4, 0)).toBe(`1'-1/2"`);
    expect(rtos(-1e-9, 1, 4, 0)).toBe('-1.0000E-09');
  });
});
