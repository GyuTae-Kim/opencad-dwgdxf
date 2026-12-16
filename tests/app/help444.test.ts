// @vitest-environment jsdom
/**
 * 444차: 문맥 도움말 감사(WCAG 3.3.5 도움말 — AAA라 판단 거리; NC 322·STEP 333·SKP 336차와 같은 주제). 표는 docs/CHANGELOG.md 444차 절.
 * 인지 장애·CAD를 처음 쓰는 사람은 칸에 무엇을 넣을지 모르면 기본값을 그대로 두거나 잘못 넣는다. 고치는 것은 도움이 화면 어디에도 없어 칸 이름만으로는
 * 넣을 값을 알 수 없는 칸만(NC 322차가 찾은 꼴 — 넘는 값을 오류 없이 끝 값으로 바꾸는데 받는 범위가 어디에도 없음).
 *  가) 특성 팔레트 칸 표(propedit.ts — 일반 + 종류 12): 숫자 칸(길이·수·각도)마다 받는 범위 밖 글(−1·0·10)을 칸 읽기(parseValue)와 쓰기(set)로 넣어
 *      「넣은 뒤 오류로 알림」·「그대로 받음」·「오류 없이 다른 값으로 바꿈」을 가른다. 바꾸는 칸은 도움 글(hint)이 있거나(HINTED) 판단 거리 표(JUDGE —
 *      까닭)에 있어야 하고, 칸 수(70)·숫자 칸(50)·0보다 커야 하는 칸(15)을 고정한다.
 *  나) 실제 특성 팔레트(Palette — numfmt417 꼴 가짜 보기)·빠른 특성 창: 타원 「반지름 비율」 칸의 설명(aria-describedby)이 같은 칸 줄 안 보이는 도움 줄 글
 *      (손가락 기기·화면 낭독기)이고 빠른 특성 칸 title도 같은 글(마우스). 도움 글이 없는 칸에는 설명·도움 줄이 붙지 않는다.
 *  다) 다른 창 칸의 범위·단위 자리(소스 글 표 OTHER): 옵션 창 줄 이름·플롯 매수·-LAYER·도면층 상태 투명도 물음·도면층 변환 창·치수 스타일 색 칸·
 *      시스템 변수 창 설명 줄·결정 거리(CHPROP 투명도 물음 — 범위 없이 0~90으로 묶음) — 자리가 바뀌면 표를 고친다.
 *  라) 도움 글이 네 언어 사전으로 옮겨진다(한글 없음, ja·zh 풀이 괄호 전각 — 공용 규칙 7번).
 * 어긴 것 목록 전체를 메시지로 낸다. 파일 끝에 팔레트·빠른 특성 창을 떼고 명령을 거둔다(앱 시계는 setupFiles가 파일 끝에 비운다 — 공용 규칙 18·19번).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Entity } from '../../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../../src/core/model';
import { showQuickProperties } from '../../src/app/editcmds2-qp';
import { type Field, GENERAL_FIELDS, geometryFields, parseValue } from '../../src/app/propedit';
import { Palette } from '../../src/app/ui/palettes';
import { translate } from '../../site/i18n.mjs';
import { type RealApp, makeApp, settle } from '../polish/real-app';

vi.mock('../../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('../polish/fakes')).FakeView }));
vi.mock('../../src/app/commandline', async (orig) => ({ ...(await orig<object>()), CommandLine: (await import('../direct/fakes')).DirectCommandLine }));
vi.mock('../../src/app/engine', async (orig) => ({ ...(await orig<object>()), EngineClient: (await import('../polish/fakes')).FakeEngine }));
vi.mock('../../src/text/fonts', async (orig) => ({ ...(await orig<object>()), OutlineLibrary: (await import('../polish/fakes')).FakeFonts }));
vi.mock('../../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), showMenu: vi.fn(), closeMenu: vi.fn(), toast: vi.fn() }));

const ROOT = process.cwd();
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const HANGUL = /[가-힣]/;

// ---------------------------------------------------------------------------
// 표
// ---------------------------------------------------------------------------

const V = (x: number, y: number, z = 0) => ({ x, y, z });
const base = () => entityDefaults() as unknown as Record<string, unknown>;
const ent = (o: Record<string, unknown>) => ({ ...base(), ...o }) as unknown as Entity;
/** 종류마다 칸을 넣어 볼 작은 객체(특성 팔레트가 고치는 칸을 가진 종류 — geometryFields) */
const SAMPLE: Record<string, () => Entity> = {
  LINE: () => ent({ type: 'LINE', start: V(0, 0), end: V(10, 0) }),
  CIRCLE: () => ent({ type: 'CIRCLE', center: V(0, 0), radius: 5 }),
  ARC: () => ent({ type: 'ARC', center: V(0, 0), radius: 5, startAngle: 0, endAngle: Math.PI / 2 }),
  ELLIPSE: () => ent({ type: 'ELLIPSE', center: V(0, 0), majorAxis: V(10, 0), ratio: 0.5, startParam: 0, endParam: Math.PI * 2 }),
  POINT: () => ent({ type: 'POINT', position: V(1, 2) }),
  LWPOLYLINE: () => ent({ type: 'LWPOLYLINE', verts: new Float64Array([0, 0, 0, 10, 0, 0]), closed: false, plinegen: false, constantWidth: 0, elevation: 0 }),
  TEXT: () => ent({ type: 'TEXT', text: 'A', style: 'Standard', height: 2.5, rotation: 0, widthFactor: 1, oblique: 0, insert: V(0, 0) }),
  MTEXT: () => ent({ type: 'MTEXT', text: 'A', style: 'Standard', height: 2.5, rotation: 0, width: 20, lineSpacingFactor: 1, attachment: 1, insert: V(0, 0) }),
  INSERT: () => ent({ type: 'INSERT', name: 'B', insert: V(0, 0), scale: V(1, 1, 1), rotation: 0, attribs: [] }),
  DIMENSION: () => ent({ type: 'DIMENSION', dimStyle: 'ISO-25', text: '' }),
  MULTILEADER: () =>
    ent({
      type: 'MULTILEADER',
      contentType: 2,
      landing: true,
      dogleg: true,
      doglegLength: 2,
      arrowSize: 1,
      context: { leaders: [{ hasDogleg: true, doglegLength: 2, doglegVector: V(1, 0) }], contentBase: V(0, 0), basePoint: V(0, 0), text: { text: 'A', location: V(0, 0) }, textHeight: 2.5, arrowSize: 1 },
    }),
  TOLERANCE: () => ent({ type: 'TOLERANCE', dimStyle: 'ISO-25', text: '' }),
};
/** 받는 범위 밖일 수 있는 글: 음수·0·큰 값 */
const PROBES = ['-1', '0', '10'];
/** 오류 없이 다른 값으로 바꾸는데 도움 글(hint)로 받는 범위를 보이는 칸(444차가 고침) */
const HINTED: Record<string, RegExp> = { 'ELLIPSE 반지름 비율': /장축.*0보다 크고 1 이하.*1보다 큰 값은 1/ };
/** 오류 없이 다른 값으로 바꾸지만 칸 이름으로 드러나 판단 거리로 둔 칸(까닭) */
const JUDGE: Record<string, string> = {
  'LWPOLYLINE 전역 폭': '0 밑은 0 — 폭은 음수가 없다는 것이 이름으로 드러나고, 바뀐 값이 곧 칸에 보인다',
  'MULTILEADER 연결선 거리': '0 밑은 0 — 거리(길이)라 같은 까닭',
  'INSERT 축척 X': '0은 지금 값 그대로 — 축척 0은 없고(음수는 대칭으로 받음), 칸이 다시 그려져 지금 값이 보인다',
  'INSERT 축척 Y': '같은 까닭',
  'INSERT 축척 Z': '같은 까닭',
};
/** 다른 창 칸의 범위·단위 자리(파일 · 소스 글 조각 · 판정) */
const OTHER: [string, string, string][] = [
  ['src/app/options.ts', "row('화면의 %(1~100)', cursor)", '지킴 — 옵션 창 줄 이름에 단위·범위'],
  ['src/app/options.ts', "row('픽셀(0~50)', pickbox)", '지킴'],
  ['src/app/options.ts', "row('픽셀(1~255)', gripsize)", '지킴'],
  ['src/app/options.ts', "row('1~20', markerSize)", '지킴'],
  ['src/app/options.ts', "row('픽셀(1~50)', aperture)", '지킴'],
  ['src/app/options.ts', "row('저장 간격 분(M)', saveMin)", '판단 거리 — 단위만(1~600은 확인 뒤 문구)'],
  ['src/app/options.ts', "row('길게 누르는 시간(밀리초)', duration)", '판단 거리 — 단위만(100~10000은 확인 뒤 문구)'],
  ['src/app/plot.ts', "group('매수(B)', row('1~99', copies))", '지킴 — 플롯 매수 범위'],
  ['src/app/layercmd.ts', "'투명도 값 입력 (0-90):'", '지킴 — -LAYER 물음에 범위'],
  ['src/app/layerstate-cmd.ts', "'투명도 값 입력 (0-90):'", '지킴 — 도면층 상태 물음에 범위'],
  ['src/app/laytrans.ts', "label: '투명도(0~90)'", '지킴 — 도면층 변환 창 이름에 범위'],
  ['src/app/layerfilter-ui.ts', "title: col.kind === 'transparency' ? '0~90(%)'", '판단 거리 — 도면층 필터 정의 칸 title(마우스만)'],
  ['src/app/dimstyle.ts', "label: '치수선 색상(ACI, 0 블록별·256 도면층별)'", '지킴 — 치수 스타일 선 탭 첫 칸'],
  ['src/app/dimstyle.ts', "{ v: 'DIMCLRT', label: '문자 색상', kind: 'color' }", '판단 거리 — ACI 풀이는 선 탭 첫 칸에만, 0~256 밖은 끝 값을 칸에 다시 보임(403차)'],
  ['src/app/sysvars.ts', "— ${r.desc || '설명 없음'}`", '판단 거리 — 시스템 변수 창 고른 변수 설명 줄(범위는 틀린 값 뒤 문구)'],
  ['src/app/propcmds.ts', "ask('새 투명도 값 입력 [BYLAYER/BYBLOCK] <BYLAYER>:')", '판단 거리 — CHPROP 투명도 물음에 범위 없음(넘으면 거절 글에 범위 — 714차)'],
  ['src/app/propcmds.ts', 'const pct = parseTransparency(t);', '지킴 — 0~90 밖은 -LAYER처럼 거절하고 범위를 알림(714차 — 전에는 오류 없이 끝 값)'],
];

const KINDS = new Set(['length', 'number', 'angle']);
const numeric = (f: Field) => KINDS.has(f.kind) && !f.readonly;
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));

// ---------------------------------------------------------------------------
// 가짜 세우기·거두기
// ---------------------------------------------------------------------------

let h: RealApp;
let root: HTMLDivElement;
let host: HTMLDivElement;
let pal: Palette;

beforeAll(async () => {
  h = makeApp((doc) => doc.header.set('$INSUNITS', 0));
  root = document.body.appendChild(document.createElement('div'));
  host = document.body.appendChild(document.createElement('div'));
  // 빠른 특성 창은 도면 영역(view.el)에 붙는다 — 가짜 보기의 el 대신 진짜 요소
  (h.app.view as unknown as { el: HTMLElement }).el = host;
  pal = new Palette(h.app, root);
  await settle();
});

afterAll(async () => {
  h?.app.setSelection([], 'replace');
  h?.app.cancel(true);
  await settle();
  root?.remove();
  host?.remove();
});

function add(e: Entity): string {
  e.handle = h.st.session.newHandle();
  e.owner = h.doc.blocks.get(MODEL_SPACE)!.recordHandle;
  h.st.session.commit({ label: 'T', ops: [{ kind: 'add', block: MODEL_SPACE, entity: e }] });
  return e.handle;
}

// ---------------------------------------------------------------------------
// 시험
// ---------------------------------------------------------------------------

describe('444차 문맥 도움말(WCAG 3.3.5)', () => {
  it('가) 특성 팔레트 칸 표 — 칸 70·숫자 50·0보다 커야 하는 칸 15(넣은 뒤 오류로 알림)', () => {
    const all = [...GENERAL_FIELDS, ...Object.keys(SAMPLE).flatMap((t) => geometryFields(t))];
    const num = all.filter(numeric);
    const zeroErr = num.filter((f) => 'error' in parseValue(f, '0', h.st.units));
    expect([all.length, num.length, zeroErr.length], `칸 ${all.length}·숫자 ${num.length}·0 거절 ${zeroErr.map((f) => f.label).join(',')}`).toEqual([70, 50, 15]);
  });

  it('가) 넘는 값을 오류 없이 다른 값으로 바꾸는 칸은 도움 글(hint)이 있거나 판단 거리 표에 있다 — 표 밖·낡은 표면 실패', () => {
    const fails: string[] = [];
    const changed = new Map<string, string[]>();
    const hinted: string[] = [];
    const probe = (type: string, f: Field) => {
      const key = `${type} ${f.label}`;
      if (f.hint) hinted.push(key);
      if (!numeric(f)) return;
      for (const t of PROBES) {
        const r = parseValue(f, t, h.st.units);
        if ('error' in r) continue;
        const e = SAMPLE[type]!();
        f.set(e, r.value);
        const got = Number(f.get(e));
        if (!near(got, r.value as number)) changed.set(key, [...(changed.get(key) ?? []), `${t} → ${got}`]);
      }
    };
    for (const f of GENERAL_FIELDS) probe('LINE', f);
    for (const t of Object.keys(SAMPLE)) for (const f of geometryFields(t)) probe(t, f);
    for (const [k, v] of changed) {
      if (k in HINTED) {
        const f = geometryFields(k.split(' ')[0]!).find((x) => x.label === k.slice(k.indexOf(' ') + 1));
        if (!f?.hint || !HINTED[k]!.test(f.hint)) fails.push(`${k} (${v.join(', ')}): 도움 글이 받는 범위를 말하지 않음 — 「${f?.hint ?? ''}」`);
      } else if (!(k in JUDGE)) fails.push(`${k} (${v.join(', ')}): 오류 없이 다른 값으로 바꾸는데 도움 글도 판단 거리 표도 없음`);
    }
    for (const k of [...Object.keys(HINTED), ...Object.keys(JUDGE)]) if (!changed.has(k)) fails.push(`표의 ${k}가 이제 값을 바꾸지 않음 — 표가 낡음`);
    for (const k of hinted) if (!(k in HINTED)) fails.push(`${k}: 표 밖 도움 글 — HINTED에 더한다`);
    expect(fails).toEqual([]);
  });

  it('나) 실제 특성 팔레트·빠른 특성 창 — 타원 반지름 비율 칸의 설명이 보이는 도움 줄 글, 빠른 특성 title도 같은 글, 다른 칸은 설명 없음', async () => {
    const fails: string[] = [];
    const hint = geometryFields('ELLIPSE').find((f) => f.label === '반지름 비율')?.hint ?? '';
    const el = add(SAMPLE.ELLIPSE!());
    const line = add(SAMPLE.LINE!());
    h.app.setSelection([el], 'replace');
    pal.open('props');
    await settle();
    const inp = pal.el.querySelector<HTMLInputElement>('input[data-field="pf-반지름 비율"]');
    if (!inp) fails.push('특성 팔레트에 반지름 비율 칸 없음(시험 전제)');
    else {
      const ids = (inp.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
      const note = ids.map((id) => document.getElementById(id));
      const text = note.map((n) => n?.textContent ?? '').join(' ').trim();
      if (!hint || text !== hint) fails.push(`특성 팔레트 반지름 비율: 설명 「${text}」 — 도움 글 「${hint}」`);
      if (note.some((n) => !n || n.closest('label') !== inp.closest('label') || n.hidden)) fails.push('특성 팔레트 반지름 비율: 도움 줄이 같은 칸 줄 안에 보이지 않음');
    }
    const others = [...pal.el.querySelectorAll<HTMLElement>('.prop-row.edit [data-field]')].filter((x) => x !== inp && x.hasAttribute('aria-describedby'));
    if (others.length) fails.push(`도움 글이 없는 칸에 설명: ${others.map((x) => x.dataset.field).join(', ')}`);
    // 빠른 특성 창(QUICKPROPERTIES — 같은 칸 정의)
    showQuickProperties(h.app);
    await settle();
    const qp = host.querySelector<HTMLInputElement>('.opencad-qp input[aria-label="반지름 비율"]');
    if (!qp) fails.push('빠른 특성 창에 반지름 비율 칸 없음(시험 전제)');
    else if (!hint || qp.title !== hint) fails.push(`빠른 특성 반지름 비율: title 「${qp.title}」 — 도움 글 「${hint}」`);
    const qpOthers = [...host.querySelectorAll<HTMLInputElement>('.opencad-qp input')].filter((x) => x !== qp && x.title);
    if (qpOthers.length) fails.push(`빠른 특성: 도움 글이 없는 칸에 title ${qpOthers.map((x) => x.getAttribute('aria-label')).join(', ')}`);
    // 선 하나: 도움 줄 없음
    h.app.setSelection([line], 'replace');
    pal.open('props');
    await settle();
    if (pal.el.querySelector('.prop-hint')) fails.push('선을 고른 특성 팔레트에 도움 줄이 남음');
    expect(fails).toEqual([]);
  });

  it('다) 다른 창 칸의 범위·단위 자리가 표 그대로(지킴·판단 거리·결정 거리)', () => {
    const missing = OTHER.filter(([f, s]) => !readFileSync(join(ROOT, f), 'utf8').includes(s)).map(([f, s, why]) => `${f}: 「${s}」 없음(${why}) — 표를 고친다`);
    expect(missing).toEqual([]);
  });

  it('라) 도움 글이 네 언어 사전으로 옮겨진다(한글 없음, ja·zh 풀이 괄호 전각)', () => {
    const fails: string[] = [];
    const hints = [...GENERAL_FIELDS, ...Object.keys(SAMPLE).flatMap((t) => geometryFields(t))].map((f) => f.hint).filter((x): x is string => !!x);
    if (!hints.length) fails.push('도움 글 0(시험 전제)');
    for (const g of hints)
      for (const lang of LANGS) {
        const t = String(translate(g, lang));
        if (t === g || HANGUL.test(t)) fails.push(`${lang} 「${g}」 → 「${t}」`);
        if ((lang === 'ja' || lang === 'zh-CN') && /\(/.test(t)) fails.push(`${lang} 「${t}」: 풀이 괄호가 반각`);
      }
    expect(fails).toEqual([]);
  });
});
