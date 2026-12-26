// @vitest-environment jsdom
/**
 * 464차: 숫자 표시 일관성 감사(NC 342·STEP 353·SKP 356차와 같은 주제 — 공통 기준 ①~⑤). 표는 docs/CHANGELOG.md 464차 절.
 * 길이·각도 글의 열두 자리(DIST·ID·LIST·측정·정보 카드·도면 위 표시·상태 막대·특성 팔레트·빠른 특성)는 417차 numfmt417이, 셈 수의 지역 꼴은 344차
 * i18n-numfmt344가 지킨다. 이 시험은 그 밖에 숫자를 보이는 자리를 진짜 App으로 본다:
 *  가) MASSPROP 관성 모멘트·관성 곱·주 모멘트(1e6 이상·1e-3 밑은 지수 꼴)가 JS 꼴 「3.3333e+8」이 아니라 앱의 과학 꼴(LUNITS 1 — AutoCAD 「3.3333E+08」)(③).
 *  나) 저장된 UCS의 원점 — -UCS ? 목록·UCS 관리자 표가 ID(상태 막대·LIST와 같은 formatLength)와 같은 글(①), 「-0」 없음(②), LUNITS·LUPREC을 따름(⑤).
 *  다) 셈 수 — 344차 묶음 없는 꼴 하나: 1008개를 고른 특성 팔레트 제목과 번역층(ko·en)의 셈 줄이 「1008」(④ — 「1,008」·「1.008」 0).
 *  라) 소스 표 — src/app의 `toFixed(` 자리 수(파일마다)·`toExponential(`·지역 꼴 수 글이 아래 표와 같다(새 자리는 판정과 함께 표에).
 * 737차: MASSPROP이 측량 좌표(UTM)에서도 원점의 같은 모양과 같은 글이고, 지금 UCS로 잰다.
 * 화면·명령행·엔진·글꼴은 가짜(numfmt417 꼴). 어긴 것 목록 전체를 메시지로 낸다.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Entity, LineEntity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { registerCommands } from '../../src/app/commands';
import { registerUcsCommands } from '../../src/app/ucs';
import { Palette } from '../../src/app/ui/palettes';
import { translate } from '../../site/i18n.mjs';
import { lw } from '../edit/make';
import { makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

/** 시험이 끝난 뒤 명령·상자·팔레트를 거둔다(파일 끝 시계는 tests/setup.ts가 비운다) */
const cleanups: (() => void)[] = [];
afterEach(async () => {
  for (const f of cleanups.splice(0)) f();
  await settle();
});

const R = 12.34549;
/** 자릿수(LUPREC 4)보다 작은 음수 — 넷째 자리 고정이면 「-0.0000」, 둘째 자리면 「-0.00」 */
const NEG = -0.00004;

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

/** 화면 글에 있으면 안 되는 꼴(numfmt417 BAD와 같은 뜻 — 건축 `1'-0"`의 피트·인치 사이 붙임표는 빼고) */
const BAD: { why: string; re: RegExp }[] = [
  { why: '② 0으로 반올림된 음수의 부호', re: /(?:^|[\s=(,<:])-0(?:\.0+)?(?![\d.])/ },
  { why: '③ JS 지수 꼴', re: /\de[+-]\d/ },
  { why: 'NaN·Infinity', re: /NaN|Infinity/ },
];

/** 단위 꼴 하나로 만든 도면의 진짜 App(명령 둘레 — 명령을 돌려 그동안 나온 명령행 줄을 돌려준다) */
function app(f: Fmt) {
  const h = makeApp((doc) => {
    doc.header.set('$LUNITS', f.lunits);
    doc.header.set('$LUPREC', f.luprec);
    // 단위 꼬리(` mm`)가 없게 — 값 글만 견준다
    doc.header.set('$INSUNITS', 0);
  });
  registerCommands(h.app);
  registerUcsCommands(h.app);
  h.app.osnapOn = false;
  h.app.polarOn = false;
  h.app.dynOn = false;
  const root = document.body.appendChild(document.createElement('div'));
  cleanups.push(() => {
    h.app.cmd.watchers.clear();
    h.app.cancel(true);
    for (const b of document.querySelectorAll('.dialog-back')) b.remove();
    root.remove();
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
  const add = (e: Entity): Entity => {
    e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
    h.st.session.commit({ label: 'T', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
    return e;
  };
  return { ...h, root, run, add };
}

/** 한 자리에 보인 글: group이 같으면 같은 값이다 */
interface Shown {
  fmt: string;
  where: string;
  group: string;
  text: string;
}

/** 저장된 UCS U1(원점 (R, NEG)·X축 30°)과 표준의 원점을 ID·-UCS ?·UCS 관리자에서 모은다 */
async function ucsTexts(f: Fmt): Promise<Shown[]> {
  const h = app(f);
  const out: Shown[] = [];
  const put = (where: string, group: string, text: string | undefined) => out.push({ fmt: f.name, where, group, text: text ?? '(없음)' });
  // ID: 같은 점 — 상태 막대·LIST·측정 카드와 같은 formatLength(417차가 견줌)
  for (const [pt, g] of [
    [`${R},${NEG}`, 'U1 원점'],
    ['0,0', '표준 원점'],
  ] as const) {
    const m = /^X = (.*?) {5}Y = (.*?) {5}Z = (.*)$/.exec((await h.run('ID', pt)).find((t) => t.startsWith('X = ')) ?? '');
    put('명령행 ID', `${g} X`, m?.[1]);
    put('명령행 ID', `${g} Y`, m?.[2]);
  }
  // 지금 UCS를 원점 (R, NEG)·X축 30°로 두고 이름 저장(NA S) — 원점 값이 그대로 기록에 간다(ucsview198 꼴)
  const a = Math.PI / 6;
  h.doc.header.set('$UCSORG', { x: R, y: NEG, z: 0 });
  h.doc.header.set('$UCSXDIR', { x: Math.cos(a), y: Math.sin(a), z: 0 });
  h.doc.header.set('$UCSYDIR', { x: -Math.sin(a), y: Math.cos(a), z: 0 });
  await h.run('UCS', 'NA', 'S', 'U1');
  // -UCS ?(이름(NA) 뒤 ?): 「U1  원점 = X,Y  X축 각도 = …」
  const line = (await h.run('UCS', 'NA', '?')).find((t) => t.startsWith('U1  원점 = ')) ?? '';
  const m = /^U1 {2}원점 = ([^,]*),(.*?) {2}X축 각도 = .*$/.exec(line);
  put('-UCS ? 목록', 'U1 원점 X', m?.[1]);
  put('-UCS ? 목록', 'U1 원점 Y', m?.[2]);
  // UCS 관리자 표(이름 · 원점 「X, Y」 · X축 각도)
  await h.run('UCSMAN');
  // 이 단위 꼴의 상자(한 시험이 꼴 셋을 돌므로 앞 꼴의 상자는 읽은 뒤 닫는다 — 끝 묶음 첫 번이 앞 상자를 읽어 실패)
  const box = [...document.querySelectorAll('.dialog[aria-label="UCS 관리자"]')].at(-1);
  for (const tr of box?.querySelectorAll('tbody tr') ?? []) {
    const td = [...tr.querySelectorAll('td')].map((c) => c.textContent ?? '');
    const g = td[0] === 'U1' ? 'U1 원점' : td[0] === '표준' ? '표준 원점' : null;
    if (!g) continue;
    const [x, y] = (td[1] ?? '').split(', ');
    put('UCS 관리자 표', `${g} X`, x);
    put('UCS 관리자 표', `${g} Y`, y);
  }
  box?.closest('.dialog-back')?.remove();
  return out;
}

describe('숫자 표시 일관성(464차)', () => {
  it('가) MASSPROP의 지수 꼴은 앱의 과학 꼴 「3.3333E+08」 — JS 꼴 「3.3333e+8」 0(③)', async () => {
    const h = app(FMTS[0]!);
    // 1000 × 100 판(mm 도면의 1 m × 0.1 m): 원점 기준 ∫y² = 1000·100³/3, ∫x² = 100·1000³/3, ∫xy = (1000²/2)(100²/2),
    // 도심 기준 주 모멘트 1000·100³/12 · 100·1000³/12 — 모두 1e6 넘음
    const pl = h.add({ ...lw([[0, 0], [1000, 0], [1000, 100], [0, 100]], true), handle: h.st.session.newHandle() });
    h.app.setSelection([pl.handle], 'replace');
    const lines = await h.run('MASSPROP', 'N');
    const bad = lines.flatMap((t) => BAD.filter((b) => b.re.test(t)).map((b) => `「${t.trim()}」 — ${b.why}`));
    for (const want of ['X: 3.3333E+08', 'Y: 3.3333E+10', 'XY: 2.5000E+09', 'I: 8.3333E+07', 'J: 8.3333E+09']) if (!lines.some((t) => t.includes(want))) bad.push(`「${want}」 줄 없음`);
    expect(lines.some((t) => /^면적:\s+100000\.0000$/.test(t)), lines.join('\n')).toBe(true);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });

  it('나) 저장된 UCS 원점은 -UCS ?·UCS 관리자·ID가 같은 글이고 「-0」이 없으며 도면 단위를 따른다(①②⑤ — LUPREC 4·0·건축)', async () => {
    const bad: string[] = [];
    let groups = 0;
    for (const f of FMTS) {
      const shown = await ucsTexts(f);
      for (const s of shown) for (const b of BAD) if (b.re.test(s.text)) bad.push(`${s.fmt} · ${s.where} · ${s.group}: 「${s.text}」 — ${b.why}`);
      const byGroup = new Map<string, Shown[]>();
      for (const s of shown) byGroup.set(s.group, [...(byGroup.get(s.group) ?? []), s]);
      // U1 원점 X·Y는 세 자리(ID·목록·관리자), 표준 원점 X·Y는 두 자리(ID·관리자) — 셈이 비지 않는다
      const sizes = [...byGroup].map(([g, l]) => `${g} ${l.length}`).join(' · ');
      if (sizes !== 'U1 원점 X 3 · U1 원점 Y 3 · 표준 원점 X 2 · 표준 원점 Y 2') bad.push(`${f.name} 모은 자리: ${sizes}`);
      for (const [g, list] of byGroup) {
        groups++;
        if (new Set(list.map((s) => s.text)).size > 1) bad.push(`${f.name} · ${g}: ${list.map((s) => `${s.where} 「${s.text}」`).join(' ↔ ')}`);
      }
    }
    expect(groups).toBe(12);
    expect(bad, `어긴 것 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
  });

  it('다) 셈 수는 묶음 없는 날 수 하나 — 1008개 고른 특성 팔레트 제목과 번역층(ko·en)의 셈 줄이 「1008」(④)', async () => {
    const h = app(FMTS[0]!);
    const owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
    const ents = Array.from({ length: 1008 }, (_, i) => ({ ...entityDefaults(), type: 'LINE', handle: h.st.session.newHandle(), owner, start: { x: i, y: 0, z: 0 }, end: { x: i, y: 1, z: 0 } }) as LineEntity);
    h.st.session.commit({ label: 'T', ops: ents.map((entity) => ({ kind: 'add' as const, block: MODEL_SPACE, entity })) });
    h.app.setSelection(
      ents.map((e) => e.handle),
      'replace',
    );
    const pal = new Palette(h.app, h.root);
    pal.open('props');
    await settle();
    const title = pal.el.querySelector('.prop-title')?.textContent ?? '';
    // 셈 줄은 blkcmds-att.ts의 「객체 {0}개를 골랐습니다.」(번역 틀 — 수를 그대로 끼운다)
    const line = '객체 1008개를 골랐습니다.';
    const shown = [
      ['특성 팔레트 제목(ko)', title],
      ['특성 팔레트 제목(en)', translate(title, 'en')],
      ['셈 줄(ko)', line],
      ['셈 줄(en)', translate(line, 'en')],
    ] as const;
    const bad = shown.filter(([, t]) => !/(?<![\d,.])1008(?![\d,.])/.test(t) || /1[,.  ' ]008/.test(t)).map(([w, t]) => `${w}: 「${t}」`);
    expect(title).toMatch(/\(1008\)$/);
    expect(translate(line, 'en')).toBe('You have selected 1008 object(s).');
    expect(bad, bad.join('\n')).toEqual([]);
  });

  it('라) src/app의 수 꼴 자리는 표와 같다 — `toFixed(` 파일마다·`toExponential(`·지역 꼴(새 자리는 판정과 함께 표에)', () => {
    // jsdom 환경의 URL은 node:fs가 받지 않아 경로 글로(weights459 꼴)
    const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../../src/app');
    const files = (readdirSync(SRC, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts'));
    const count = (needle: string): Record<string, number> => {
      const got: Record<string, number> = {};
      for (const f of files) {
        const n = readFileSync(join(SRC, f), 'utf8').split(needle).length - 1;
        if (n) got[f] = n;
      }
      return got;
    };
    const diff = (what: string, got: Record<string, number>, want: Record<string, number>): string[] =>
      [...new Set([...Object.keys(got), ...Object.keys(want)])].filter((f) => got[f] !== want[f]).map((f) => `${what} ${f}: ${got[f] ?? 0} ≠ 표 ${want[f] ?? 0}`);
    const fails = [
      ...diff('toFixed(', count('toFixed('), TO_FIXED),
      ...diff('toExponential(', count('toExponential('), TO_EXPONENTIAL),
      // 지역 꼴 수 글(묶음·소수점이 브라우저 지역을 따름)은 날짜 필드 한 곳뿐(344·345차 — 셈 수·CAD 값은 묶음 없는 꼴). 낱말은 이어 붙여 지역 API 표(plain447)에 걸리지 않게
      ...diff('지역 꼴', count(['toLocale', 'String('].join('')), { 'datetext.ts': 2 }),
      ...diff('지역 수 꼴', count(['In', 'tl.NumberFormat'].join('')), { 'datetext.ts': 1 }),
    ];
    // 560차: 디자인센터 블록 기준점 둘이 formatLength(그 도면 단위)로 — 213 → 211
    // 562차: 디자인센터 스타일 설명 값 글 도우미 하나(그 값을 보이는 관리자와 같은 수 꼴) — 211 → 212
    // 563차: 그 도우미(valueText)를 MLEADERSTYLE 관리자 설명과 함께 쓰려 core/units.ts로 옮김(src/app 밖 — formatLength 갈래처럼 표 밖) — 212 → 211
    // 741차: MASSPROP 주 방향 두 줄의 성분 글을 함수 하나로 — 211 → 210. 748차: LENGTHEN의 사이각을 도면 각도 단위(formatAngle)로 — 210 → 209
    // 753차: 물음 기본값·설정 줄의 각도를 도우미 하나(polar.ts promptAngle — 도면 각도 단위, 가리는 자리는 늘려 보임)로 — 209 → 191. 758차: 축척 칸 값 하나로(papers.ts setupScale) → 190
    // 785차: 비교의 바뀐 것 목록 넷 — 비율·배율과 도는 각의 글, CSV의 날 수(길이는 도면 단위 formatLength) → 194
    expect(Object.values(TO_FIXED).reduce((s, n) => s + n, 0), 'toFixed( 셈이 비지 않는다').toBe(204);
    expect(fails, `어긴 것 ${fails.length}\n${fails.join('\n')}`).toEqual([]);
  });
});

describe('MASSPROP — 측량 좌표와 UCS(737차)', () => {
  // UTM 좌표(원점에서 수백만 — 736차 넓이 가드와 같은 자리)의 12.34 × 5.67 사각형
  const X = 312345.678;
  const Y = 4123456.789;
  const W = 12.34;
  const H = 5.67;
  /** MASSPROP 보고(머리 줄부터 J 줄까지 15줄, 앞뒤 빈칸 걷음) */
  async function report(h: ReturnType<typeof app>, handle: string): Promise<string[]> {
    h.app.setSelection([handle], 'replace');
    const lines = await h.run('MASSPROP', 'N');
    const i = lines.findIndex((t) => t.includes('영역   ---'));
    return lines.slice(i, i + 15).map((t) => t.trim());
  }
  const box = (h: ReturnType<typeof app>, x: number, y: number) => h.add({ ...lw([[x, y], [x + W, y], [x + W, y + H], [x, y + H]], true), handle: h.st.session.newHandle() });

  it('UTM 좌표의 사각형은 원점의 같은 사각형과 면적·둘레·주 모멘트·방향이 같은 글이고 도심·경계 상자·회전 반경은 옮긴 값(전에는 면적 69.9680·도심 Y 4123455.3499·주 모멘트 I 225.7765)', async () => {
    const h = app(FMTS[0]!);
    const near = await report(h, box(h, 0, 0).handle);
    const far = await report(h, box(h, X, Y).handle);
    const pick = (r: string[], head: RegExp) => r.filter((t) => head.test(t));
    const same = /^(면적|둘레):|^[IJ]: /;
    expect(pick(far, same), far.join('\n')).toEqual(pick(near, same));
    expect(pick(near, same)).toEqual(['면적:                    69.9678', '둘레:                    36.0200', 'I: 187.4490 방향 [1.0000 0.0000]', 'J: 887.8657 방향 [0.0000 1.0000]']);
    const want = ['경계 상자:            X: 312345.6780  --  312358.0180', 'Y: 4123456.7890  --  4123462.4590', '도심:                 X: 312351.8480', 'Y: 4123459.6240', '회전 반경:            X: 4123459.6240', 'Y: 312351.8480'];
    // 원점 기준 관성 모멘트·관성 곱: Ic + A·d² — 12.34·5.67³/12 + 69.9678·4123459.624², 5.67·12.34³/12 + 69.9678·312351.848², 69.9678·312351.848·4123459.624
    want.push('관성 모멘트:          X: 1.1897E+15', 'Y: 6.8263E+12', '관성 곱:             XY: 9.0116E+13');
    const miss = want.filter((w) => !far.includes(w));
    expect(miss, far.join('\n')).toEqual([]);
  });

  it('지금 UCS로 잰다 — UCS 원점을 UTM 사각형의 구석에 두면(X축을 돌려도) 원점의 같은 사각형을 표준 UCS로 잰 보고와 줄마다 같다(전에는 UCS를 무시한 WCS 값)', async () => {
    const h = app(FMTS[0]!);
    const near = await report(h, box(h, 0, 0).handle);
    // 옮기기만
    const far = box(h, X, Y);
    h.doc.header.set('$UCSORG', { x: X, y: Y, z: 0 });
    expect(await report(h, far.handle)).toEqual(near);
    // 원점을 옮기고 X축을 30° 돌린 UCS — 그 UCS 좌표에 그린 같은 사각형
    const a = Math.PI / 6;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const P = (x: number, y: number): [number, number] => [X + x * c - y * s, Y + x * s + y * c];
    const turned = h.add({ ...lw([P(0, 0), P(W, 0), P(W, H), P(0, H)], true), handle: h.st.session.newHandle() });
    h.doc.header.set('$UCSXDIR', { x: c, y: s, z: 0 });
    h.doc.header.set('$UCSYDIR', { x: -s, y: c, z: 0 });
    // 주 방향은 끝자리 잡음 없이 [1.0000 0.0000]·[0.0000 1.0000](전에는 [-1.0000 0.0000]·[-0.0000 -1.0000])
    const got = await report(h, turned.handle);
    expect(got.filter((t) => /-0\.0+(?!\d*[1-9])/.test(t))).toEqual([]);
    expect(got).toEqual(near);
  });
});

/**
 * src/app의 `toFixed(` 자리 수(464차 셈 — 225곳, 56파일). 갈래(docs/CHANGELOG.md 464차 표): 길이·좌표·각도 글은 formatLength·formatAngle(이 표 밖 — 부르는 곳 100),
 * 아래는 그 밖 — 파일 글·CSS·SVG·캐시 열쇠(화면 글 아님)·입력 칸 값·AutoCAD 꼴 물음 기본값·단위 없는 비율(417차 판단)·바이트 KB·선가중치 mm·다음 차수 후보
 */
const TO_FIXED: Record<string, number> = {
  'basis-ui.ts': 8, // 근거 창의 SVG 자리와 글자 크기(화면 글 아님 — 길이와 넓이는 적은 정수에서, 798차)
  'changewords.ts': 3, // 비율·배율·도는 각의 글(785차 — 791차에 comparelist.ts에서 옮김)
  'comparelist.ts': 1, // CSV의 날 수(785차)
  'export.ts': 70, // 파일 글(SVG·PDF 내보내기 원문)
  'tablecmds.ts': 11, // 표 미리보기 SVG·표 정보 줄·물음 기본값
  'textedit/editor.ts': 8, // CSS px·입력 칸 값·기본값(505차 — 열 설정 상자의 저장된 열 폭·거터 칸 반올림 둘을 뺌)
  'modify.ts': 1, // 물음 기본값·설정 줄 각도(AutoCAD 꼴)
  'inquiry.ts': 10, // LIST 비율(417차 판단)·선가중치 mm·단위 벡터 성분
  'mlinecmds.ts': 8, // 여러 줄 축척·미리보기 SVG·입력 칸·요소 간격
  'textedit/commands.ts': 6, // 물음 기본값
  'tables.ts': 5, // 물음 기본값·표 값 글
  'papers.ts': 6, // 용지 이름·크기, 축척 칸 값 「n:d」(단위 없는 비율 — 417차 판단; 플롯·페이지 설정 두 상자가 같은 pageFormOf, 758차에 pagesetup-ui.ts에서 옮김)
  'lisp-gr.ts': 4, // 캐시 열쇠
  'hatchcmd.ts': 2, // 입력 칸·설정 줄 각도
  'express-util.ts': 4, // 열쇠·비율
  'dashcmds-hatch.ts': 4, // 물음 기본값
  'textedit/styledlg.ts': 3, // 입력 칸
  'textedit/dom.ts': 3, // CSS em
  'sysvars.ts': 3, // 변수 값(AutoCAD 꼴)
  'propcmds.ts': 1, // 물음 기본값
  'hatchedit.ts': 1, // 입력 칸·물음 기본값
  'commands.ts': 2, // MASSPROP 보통 값·주 방향 성분(741차: 두 방향 줄이 함수 하나로) — 지수 꼴은 formatLength(464차)
  'blockinsert.ts': 3, // 입력 칸
  'app.ts': 2, // 추적 열쇠 둘(칸 없는 점 물음 툴팁 각도는 507차부터 units.ts dirDegText — 한 바퀴 접기. 자리 꼴은 417차 판단 그대로 — 사용자 결정 거리)
  'ucs.ts': 2, // X축 각도 — 결정 거리(AUPREC 따를지), 원점은 formatLength(464차)
  'helix.ts': 2, // 회전 수
  'dimstyle.ts': 2, // 입력 칸
  'constraints.ts': 2, // 구속 값
  'annotate.ts': 2, // 물음 기본값
  'wblockcmd.ts': 1, // 바이트 KB
  'vports.ts': 1, // 뷰포트 칸(0~1 비율)
  'util2-select.ts': 1, // 값 글
  'util2-misc.ts': 1, // 선가중치 mm
  'util2-blocks.ts': 1, // 바이트 KB
  'ui/palettes.ts': 1, // 저장 값(화면 글 아님)
  'tracking.ts': 1, // 추적 십진 도(417차 판단)
  'terrain.ts': 2, // 깎고 쌓는 테두리의 지문(화면 글 아님 — 도면이 바뀌었는지 견주는 열쇠, 806차)
  'textedit/index.ts': 1, // 값 글
  'save.ts': 1, // 바이트 KB
  'propedit.ts': 1, // 입력 칸 값
  'polar.ts': 1, // 각도 도우미 안(formatPolarAngle)
  'modify2.ts': 1, // 물음 기본값
  'modify2-pedit.ts': 1, // 물음 기본값
  'mgr-ui.ts': 1, // 입력 칸 값
  'laytrans.ts': 1, // 선가중치 mm
  'layoutcmds-file.ts': 1, // 바이트 KB
  'fieldcmds.ts': 1, // 물음 기본값
  'dimcmds.ts': 1, // 물음 기본값
  'datetext.ts': 1, // 필드 수 글(필드 형식)
  'dashcmds-ask.ts': 1, // 값 글
  'autosave.ts': 1, // 바이트 KB
  'assocarray-core.ts': 1, // 값 글
  'annoscale.ts': 1, // 변수 값(CANNOSCALEVALUE)
};

/** `toExponential(`: PEDIT 맞춤 공차 기본값 하나(대문자 E — AutoCAD 꼴). MASSPROP은 464차부터 formatLength 과학 꼴 */
const TO_EXPONENTIAL: Record<string, number> = { 'modify2-pedit.ts': 1 };
