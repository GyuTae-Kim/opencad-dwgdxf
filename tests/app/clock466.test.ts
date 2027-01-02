// @vitest-environment jsdom
/**
 * 466차 (A): 시간 재기 감사 — 벽시계 대 단조 시계(NC 344·STEP 355·SKP 358차와 같은 주제 — 공통 기준 topic-nc344). 표는 docs/CHANGELOG.md 466차 절.
 * 걸린 시간·남은 시간·마감·되풀이 간격·두 번 누름 사이는 단조 시계(performance.now)로 잰다 — 벽시계(Date.now·new Date)는 사용자가 시계를 돌리거나
 * NTP가 맞추거나 잠자기에서 깨면 앞뒤로 뛰어, 간격이 곧바로 끝나거나(앞으로) 음수가 된다(뒤로). 날짜·시각 자체(도면 변수 TDCREATE·TDUPDATE·DATE·
 * CDATE·PLOTSTAMP·필드, 최근 문서·자동 저장본 때, 파일 때)는 벽시계가 맞다 — 바꾸지 않는다.
 *  가) 소스 글 표: src(+ 서비스 워커 틀)에서 시계를 읽는 코드 줄이 파일마다 표와 같다(466차 셈 — 벽 25·단조 44·대체 8). 두 시계가 한 줄에 있으면
 *      「performance가 없을 때만 벽시계」 꼴뿐(③ 섞어 빼기 0), 벽시계 줄에 더하기·빼기 0(① — 차이·마감은 단조 시계로)
 *  나) 자동 저장 간격(466차가 고침 — 378차는 벽시계 차이에서 음수만 오래됨으로 봐, 시계를 앞으로 1시간 돌리거나 뒤로 돌리면 다음 30초 차례에
 *      곧바로 저장했다): 뛰지 않음·앞으로 1시간·뒤로 1시간·뒤로 하루 모두 처음 바뀐 것을 본 차례부터 SAVETIME(10분)이 지난 스무째 차례에 한 번,
 *      자동 저장본 때(savedAt)는 그때의 벽시계(②). 가짜 시계는 벽시계만 뛰게 한다(단조 시계·30초 시계 차례는 그대로).
 *      숨김(잠자기 전 — 잠든 동안 단조 시계가 멈추는 브라우저 꼴, ④)은 시계와 상관없이 곧바로 한 번(394차 — 통과 확인)
 *  다) ⑤ 한쪽 시계만 가짜로 두는 시험 파일은 표와 같고(그 파일이 부르는 길이 그 시계를 쓴다), Date만 가짜인 파일은 자동 저장 간격을 움직이지 않는다
 * 앱 자동 저장 길(registerAutosaveCommands — 30초 시계·숨김)을 작은 가짜 앱과 시험용 IndexedDB로 부른다. 파일 끝에 가짜를 되돌린다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../../src/app/app';
import { listRecovery, registerAutosaveCommands } from '../../src/app/autosave';
import { settle } from '../polish/real-app';
import { createFakeIndexedDB } from './fake-idb';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SELF = 'tests/app/clock466.test.ts';
const rel = (f: string): string => relative(ROOT, f).split('\\').join('/');
const walk = (d: string, ext: RegExp): string[] =>
  readdirSync(d).flatMap((n) => {
    const p = join(d, n);
    return statSync(p).isDirectory() ? walk(p, ext) : ext.test(n) ? [rel(p)] : [];
  });
const isComment = (l: string): boolean => /^\s*(?:\/\/|\*|\/\*)/.test(l);
const report = (fails: readonly string[]): string => `어긴 것 ${fails.length}:\n${fails.join('\n')}`;

// ---------------------------------------------------------------------------
// 가) 소스 글 표
// ---------------------------------------------------------------------------

const WALL = /Date\.now\(\)|new Date\(\)/;
const MONO = /performance\.now\(\)/;
/** 두 시계가 한 줄에 있어도 되는 꼴 — performance가 없는 환경만 벽시계(같은 줄의 앞뒤 값이 늘 같은 시계) */
const FALLBACK = "typeof performance !== 'undefined' ? performance.now() : Date.now()";
/** 벽시계로 차이·마감을 재는 꼴 */
const WALL_MATH = /Date\.now\(\)\s*[-+]|[-+]\s*Date\.now\(\)|new Date\(\)\.getTime\(\)\s*[-+]/;

const VAR = '도면 변수·필드 날짜 — 벽시계(바꾸지 않음)';
/** 파일 → [벽, 단조, 대체(한 줄에 둘 — performance 없을 때만 벽), 판정] — 466차 셈 */
const CLOCKS: Readonly<Record<string, readonly [number, number, number, string]>> = {
  'src/core/julian.ts': [1, 0, 0, `${VAR} — 율리우스일 지금(DATE·TDCREATE 꼴)`],
  'src/core/newdoc.ts': [1, 0, 0, `${VAR} — 새 도면 TDCREATE·TDUPDATE`],
  'src/io/dxf/writer.ts': [1, 0, 0, `${VAR} — 저장 때 빈 TDCREATE·TDUPDATE`],
  'src/app/plandim-ui.ts': [0, 2, 0, '판이 뜬 때부터 0.7초 안의, 판 안을 누르지 않은 클릭을 막음 — 단조 시계(차이 — 802차)'],
  'src/app/layoutset.ts': [1, 0, 0, '배치 한꺼번에 만들기의 날짜 칸에 처음 적힐 오늘 — 벽시계(보이기, 사람이 고친다 — 801차)'],
  'src/app/reviseset-ui.ts': [1, 0, 0, '개정 표시의 날짜 칸에 처음 적힐 오늘 — 벽시계(보이기, 사람이 고친다 — 806차)'],
  'src/app/bim.ts': [1, 0, 0, 'IFC 파일의 머리에 적는 지은 때 — 벽시계(보이기 — 834차)'],
  'src/app/bimhouse.ts': [1, 0, 0, '여러 층의 IFC 파일의 머리에 적는 지은 때 — 벽시계(보이기 — 835차)'],
  'src/app/save.ts': [1, 0, 0, `${VAR} — 새 도면 만든 때`],
  'src/app/fieldcmds.ts': [1, 0, 0, `${VAR} — 필드 날짜`],
  'src/app/textedit/commands.ts': [1, 0, 0, `${VAR} — 필드 날짜`],
  'src/app/textedit/editor.ts': [1, 3, 0, `${VAR} — 필드 날짜 · 단조: 연 직후 0.8초·되돌리기 묶음 0.7초(378차)`],
  'src/app/filecmds-stamp.ts': [2, 0, 0, `${VAR} — PLOTSTAMP`],
  'src/app/filecmds-layout.ts': [1, 0, 0, `${VAR} — 배치 DATE 칸`],
  'src/app/lisp-host.ts': [4, 1, 0, `${VAR} — CDATE·DATE, 파일 때 셋(벽시계) · 단조: MILLISECS`],
  'src/app/propcmds.ts': [1, 0, 0, 'TIME 현재 시간 — 벽시계(보이기)'],
  'src/app/transmit.ts': [2, 0, 0, '전송 보고 날짜 — 벽시계(보이기)'],
  'src/edit/transmit/zip.ts': [1, 0, 0, '압축 항목 때 — 벽시계(저장)'],
  'src/edit/layertools/translate.ts': [1, 0, 0, '도면층 바꾸기 기록 날짜 — 벽시계(보이기)'],
  'src/app/blkcmds-misc.ts': [1, 0, 0, '붙여 넣은 그림 이름 도장 — 벽시계(이름만)'],
  'src/app/openmarker.ts': [1, 0, 0, '열기 표시 id — 벽시계(id만)'],
  'src/app/autosave.ts': [2, 0, 1, '창 id·자동 저장본 때 — 벽시계 · 간격 — 단조(466차가 고침, performance 없으면 벽)'],
  'src/app/recent.ts': [1, 0, 0, '최근 문서 때(차례 — 다른 창·서비스 워커가 같은 저장소에 적음: 벽시계, 378차 앞서지 않게)'],
  'src/app/ui/shell.ts': [2, 0, 0, '최근 문서 때 글의 지금 — 벽시계(앞날 때는 지금으로 — 378차) · 켜 둔 채 자정을 넘긴 때 글 다시 쓰기의 지금(다음 날 0시는 달력 경계 — 벽시계, 484차)'],
  'tools/sw-template.js': [1, 0, 0, '공유 받은 파일의 최근 문서 때 — 벽시계(recent.ts와 같은 저장소)'],
  'src/app/hatchcmd.ts': [0, 0, 2, '내부 점 미리보기 쉼 0.15초 — 단조'],
  'src/app/app.ts': [0, 4, 2, '두 번 누름 0.5초 — 단조 · 선택 미리보기 0.1초·Ctrl 한 번 누름 — 단조(대체)'],
  'src/edit/constraint/solver.ts': [0, 0, 1, '구속 풀기 마감 — 단조(대체)'],
  'src/edit/constraint/system.ts': [0, 0, 1, '구속 풀기 마감 — 단조(대체)'],
  'src/edit/constraint/auto.ts': [0, 0, 1, '자동 구속 마감 0.5초 — 단조(대체)'],
  'src/app/designcenter.ts': [0, 2, 0, '미리보기 한 틀 예산 24 ms — 단조'],
  'src/app/util2-misc.ts': [0, 2, 0, '되풀이 명령이 0.12초 안에 끝나는지 — 단조'],
  'src/app/script.ts': [0, 3, 0, '스크립트 지금·DELAY 마감 — 단조'],
  'src/app/view.ts': [0, 6, 0, '오른쪽 누름·끌기·길게 누름 — 단조'],
  'src/app/commandline.ts': [0, 1, 0, '기록 몰림 1초 — 단조(399·378차)'],
  'src/app/roomkeep.ts': [1, 3, 0, '간직한 방의 번호 도장 — 벽시계(이름만) · 방 면적표가 이어서 재는 조각 12 ms — 단조(777차 roomcmd.ts에서 옮김)'],
  'src/app/checksetpdf.ts': [1, 0, 0, '점검한 도면들의 PDF에 적는 점검한 때(793차) — 벽시계(보이기)'],
  'src/app/comparesetpdf.ts': [1, 0, 0, '바뀐 도면만의 PDF에 적는 견준 때(791차) — 벽시계(보이기)'],
  'src/app/roomcmd.ts': [2, 0, 0, '간직한 목록의 때(차례 — 다른 창과 같은 저장소) · 그때 글의 지금 — 벽시계(최근 문서와 같음, 779차)'],
  'src/app/layerqty.ts': [0, 2, 0, '도면층 물량표를 세는 데 걸린 시간 — 단조(오래 걸리는 도면은 고칠 때마다 저절로 세지 않는다, 783차)'],
  'src/app/comparenumbers.ts': [0, 3, 0, '비교 화면의 번호를 놓는 데 걸린 시간과 움직이다 멈춘 뒤 0.16초(788차), 번호를 두 번 누른 사이 0.45초(789차) — 단조'],
  'src/app/filekeep.ts': [1, 0, 0, '파일마다 간직한 것의 때 — 오래된 것부터 버리는 차례에만 쓴다(벽시계, 798차)'],
  'src/app/roompanel.ts': [1, 0, 0, '앞 목록의 때 글의 지금 — 벽시계(앞날 때는 지금으로 — 378차의 recentTimeLabel)'],
  'src/app/xcompare.ts': [0, 1, 0, '참조 비교 다시 만들기 0.3초 — 단조'],
  'src/app/xreflt.ts': [0, 2, 0, '외부 참조의 배율 장면을 마지막으로 쓴 때(762차) — 단조'],
  'src/app/compare-session.ts': [0, 7, 0, '비교 걸린 시간·다시 비교 미룸 — 단조'],
  'src/render/build.ts': [0, 3, 0, '부분 그리기 간격 — 단조'],
  'src/edit/lisp/interp.ts': [0, 3, 0, 'LISP 시간 조각 — 단조'],
  'src/edit/compare/match.ts': [0, 2, 0, '맞추기 걸린 시간 — 단조'],
  'src/worker/engine.worker.ts': [0, 9, 0, '읽기·그리기(791차 — 견준 도면을 종이에 놓을 장면까지)·저장·변환(DWG 버전 변환 쪽) 걸린 시간 — 단조(워커)'],
};

describe('466차 가) 시계를 읽는 소스 줄', () => {
  it('파일마다 벽·단조·대체 줄 수가 표와 같고, 두 시계를 한 줄에서 섞지 않으며(③), 벽시계로 차이·마감을 재지 않는다(①)', () => {
    const files = [...walk(join(ROOT, 'src'), /\.[cm]?[jt]s$/), 'tools/sw-template.js'];
    const got: Record<string, [number, number, number]> = {};
    const fails: string[] = [];
    for (const f of files) {
      let [w, m, fb] = [0, 0, 0];
      readFileSync(join(ROOT, f), 'utf8')
        .split('\n')
        .forEach((l, i) => {
          if (isComment(l)) return;
          const wall = WALL.test(l);
          const mono = MONO.test(l);
          if (wall && mono) {
            fb++;
            if (!l.includes(FALLBACK)) fails.push(`③ ${f}:${i + 1} 두 시계를 한 줄에 — performance가 없을 때의 대체 꼴만: ${l.trim().slice(0, 140)}`);
          } else if (wall) {
            w++;
            if (WALL_MATH.test(l)) fails.push(`① ${f}:${i + 1} 벽시계로 차이·마감을 잰다 — 단조 시계(performance.now)로: ${l.trim().slice(0, 140)}`);
          } else if (mono) m++;
        });
      if (w + m + fb) got[f] = [w, m, fb];
    }
    for (const f of [...new Set([...Object.keys(got), ...Object.keys(CLOCKS)])].sort()) {
      const a = got[f]?.join('·') ?? '없음';
      const b = CLOCKS[f]?.slice(0, 3).join('·') ?? '없음';
      if (a !== b) fails.push(`표 ${f}: 벽·단조·대체 ${a}(표 ${b}) — 새 자리는 차이·마감이면 단조 시계로, 날짜·시각이면 판정과 함께 표에`);
    }
    const sum = (k: 0 | 1 | 2): number => Object.values(got).reduce((n, v) => n + v[k], 0);
    expect(fails, `${report(fails)}\n(셈: 벽 ${sum(0)}·단조 ${sum(1)}·대체 ${sum(2)} — 파일 ${Object.keys(got).length})`).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// 나) 자동 저장 간격 — 진짜 자동 저장 길(30초 시계·숨김), 작은 가짜 앱
// ---------------------------------------------------------------------------

/** 가짜 시계가 시작하는 때(UTC — 시간대와 상관없음) */
const AT = Date.UTC(2026, 11, 5, 3, 0, 0);
const TICK = 30_000;
const HOUR = 3_600_000;
const fake = createFakeIndexedDB();
const save = vi.fn(async () => ({ data: new Uint8Array([48, 10, 69, 79, 70, 10]), warnings: [], ms: 0 }));
interface Doc {
  docId: number;
  gen: number;
  session: { dirty: boolean };
  saveName: string;
  doc: { format: 'dxf'; version: string };
  /** 728차: 자동 저장도 QSAVE처럼 *Active 뷰를 지금 화면으로 맞춘다(app/vports.ts syncActiveVports) — 이 가짜 도면은 배치 탭(모형 카메라 없음)이라 맞출 것이 없다 */
  space: string;
  tiles: null;
  cameras: Map<string, unknown>;
}
const app = {
  docs: [] as Doc[],
  engine: { save },
  edits: { flush: async () => {} },
  register: () => {},
  onHide: undefined as (() => void) | undefined,
  onClosed: undefined as ((st: unknown) => void) | undefined,
};
/** 벽시계(가짜 Date)가 지금 가리키는 때 — 시험이 옮긴 만큼 따라 적는다 */
let wall = AT;
let seq = 0;

/** 30초 차례 n번 — 벽시계·단조 시계가 함께 가고 자동 저장 30초 시계가 n번 돈다 */
async function ticks(n: number): Promise<void> {
  vi.advanceTimersByTime(n * TICK);
  wall += n * TICK;
  await settle();
}
/** 벽시계만 뛴다(시계를 돌림·NTP 맞춤 — 단조 시계·시계 차례는 그대로) */
function jump(ms: number): void {
  wall += ms;
  vi.setSystemTime(wall);
}
/** 조건을 마감(진짜 3초 — 가짜로 두지 않은 setTimeout) 안에서 기다린다(공용 규칙 13번) */
async function until(ok: () => boolean, what: string): Promise<void> {
  let late = false;
  const limit = setTimeout(() => (late = true), 3000);
  while (!ok() && !late) await new Promise((r) => setTimeout(r, 0));
  clearTimeout(limit);
  if (!ok()) throw new Error(`3초 안에 ${what}`);
}
const stored = (name: string): boolean =>
  [...(fake.dbs.get('opencad-recovery')?.stores.get('docs')?.rows.values() ?? [])].some((v) => (v as { name?: string }).name === name) && fake.openConnections() === 0;
const newDoc = (name: string): Doc => ({ docId: 4660 + ++seq, gen: 1, session: { dirty: true }, saveName: name, doc: { format: 'dxf', version: 'AC1032' }, space: '*PAPER_SPACE', tiles: null, cameras: new Map() });

/** 새 바뀐 도면 하나: 처음 본 차례 → (벽시계만 뜀) → 19차례(9분 30초) 저장 0 → 스무째 차례(10분)에 한 번, 자동 저장본 때는 그때의 벽시계 */
async function caseOf(label: string, jumpMs: number, fails: string[]): Promise<void> {
  const name = `clock466-${seq + 1}.dxf`;
  const d = newDoc(name);
  app.docs = [d];
  const n0 = save.mock.calls.length;
  await ticks(1);
  if (save.mock.calls.length !== n0) fails.push(`${label}: 처음 바뀐 것을 본 차례에 저장함(SAVETIME 뒤에 — AutoCAD 꼴)`);
  if (jumpMs) jump(jumpMs);
  await ticks(19);
  if (save.mock.calls.length !== n0) fails.push(`${label}: 9분 30초(19차례) 안에 저장 ${save.mock.calls.length - n0}번 — 때가 아님(간격을 벽시계로 재면 시계가 뛸 때 곧바로 저장)`);
  await ticks(1);
  const at = wall;
  if (save.mock.calls.length !== n0 + 1) fails.push(`${label}: 10분(스무째 차례)까지 저장 ${save.mock.calls.length - n0}번(바람 1)`);
  await until(() => stored(name), `${label} 자동 저장본`);
  await settle();
  const e = (await listRecovery()).find((x) => x.name === name);
  if (e?.savedAt !== at) fails.push(`${label}: 자동 저장본 때 ${String(e?.savedAt)}(바람 저장한 차례의 벽시계 ${at} — ②)`);
  d.session.dirty = false;
  app.docs = [];
}

beforeAll(() => {
  vi.stubGlobal('indexedDB', fake.indexedDB);
  // 자동 저장 30초 시계가 가짜로 걸리게 부르기 전에(setTimeout은 진짜 — 시험용 IndexedDB·settle가 쓴다)
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date', 'performance'], now: AT });
  registerAutosaveCommands(app as unknown as App);
});

afterAll(async () => {
  app.docs = [];
  await settle();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('466차 나) 자동 저장 간격 — 벽시계가 뛰어도 처음 본 차례부터 10분에 한 번', () => {
  it('뛰지 않음·앞으로 1시간·뒤로 1시간·뒤로 하루 모두 스무째 차례(10분)에 한 번, 자동 저장본 때는 그때의 벽시계(466차가 고침 — 전에는 시계가 뛰면 다음 차례에 곧바로)', async () => {
    const fails: string[] = [];
    await caseOf('뛰지 않음', 0, fails);
    await caseOf('앞으로 1시간', HOUR, fails);
    await caseOf('뒤로 1시간', -HOUR, fails);
    await caseOf('뒤로 하루', -24 * HOUR, fails);
    expect(fails, report(fails)).toEqual([]);
  });

  it('숨김(잠자기 전): 시계와 상관없이 바뀐 도면을 곧바로 한 번(394차 — 잠든 동안 단조 시계가 멈추는 브라우저도 잃지 않음, 통과 확인)', async () => {
    const name = 'clock466-hide.dxf';
    const d = newDoc(name);
    app.docs = [d];
    const n0 = save.mock.calls.length;
    jump(2 * HOUR);
    app.onHide?.();
    await until(() => stored(name), '숨김 자동 저장본');
    expect(save.mock.calls.length - n0).toBe(1);
    d.session.dirty = false;
    app.docs = [];
  });
});

// ---------------------------------------------------------------------------
// 다) ⑤ 한쪽 시계만 가짜로 두는 시험
// ---------------------------------------------------------------------------

/** 큰따옴표·템플릿 글(다른 가드의 표 글)은 셈 밖 — 작은따옴표는 남긴다(toFake 이름) */
const DQ_TPL = /"(?:[^"\\\n]|\\.)*"|`(?:[^`\\\n]|\\.)*`/g;
/** 한쪽 시계만 가짜로 두는 시험 파일 → [그 시계, 그 파일이 부르는 길] — 466차 셈 12(Date 5·performance 7), 483·484차 Date 하나씩, 762·779·783·788·802차 performance 하나씩 더함 */
const ONE_SIDE: Readonly<Record<string, readonly ['Date' | 'performance', string]>> = {
  'tests/i18n-julian346.test.ts': ['Date', 'DATE·CDATE 율리우스일 — 벽시계 길'],
  'tests/i18n-relang349.test.ts': ['Date', '최근 문서 때 글 — 벽시계 길'],
  'tests/recentvisible483.test.ts': ['Date', '최근 문서 때 찍기·때 글(탭에 돌아와 다시 읽기 — 483차) — 벽시계 길, 자동 저장은 부르지 않음'],
  'tests/recentmidnight484.test.ts': ['Date', '최근 문서 때 찍기·때 글(켜 둔 채 자정을 넘김 — 484차) — 벽시계 길, 자동 저장은 부르지 않음'],
  'tests/dwg/dwgsave126.test.ts': ['Date', '저장 바이트의 TDCREATE·TDUPDATE를 같게 — 벽시계 길'],
  'tests/dxf/dxfsave126.test.ts': ['Date', '저장 바이트의 TDCREATE·TDUPDATE를 같게 — 벽시계 길'],
  'tests/dwg/dictvar237.test.ts': ['Date', '저장 바이트의 TDUPDATE를 같게 — 벽시계 길'],
  'tests/direct/touchtile243.test.ts': ['performance', '타일 길게 누름·끌기 판정 — 단조 길'],
  'tests/direct/viewonly.test.ts': ['performance', '두 번 누름 — 단조 길'],
  'tests/drawmod/hatch.test.ts': ['performance', '해치 내부 점 미리보기 쉼 — 단조 길(대체)'],
  'tests/table2/phonebar29.test.ts': ['performance', '편집기 연 직후 0.8초 — 단조 길'],
  'tests/table2/phonegrip30.test.ts': ['performance', '두 번 누름 — 단조 길'],
  'tests/table2/cellmenu29.test.ts': ['performance', '두 번 누름 — 단조 길'],
  'tests/table2/phonedbl267.test.ts': ['performance', '두 번 누름 — 단조 길'],
  'tests/app/layerqty783.test.ts': ['performance', '도면층 물량표를 세는 조각 12 ms(783차) — 단조 길'],
  'tests/app/roomkeep779.test.ts': ['performance', '앞 목록을 다시 재는 조각 12 ms(779차) — 단조 길'],
  'tests/app/comparelist786.test.ts': ['performance', '비교 화면의 번호를 놓는 데 걸린 시간 14 ms(788차) — 단조 길'],
  'tests/app/plandim802.test.ts': ['performance', '평면 치수 판이 뜬 직후 0.7초(802차) — 단조 길'],
  'tests/app/xreflt762.test.ts': ['performance', '외부 참조의 배율이 멈추기를 기다림(762차) — 단조 길'],
};

describe('466차 다) ⑤ 한쪽 시계만 가짜로 두는 시험', () => {
  it('표와 같고, Date만 가짜인 파일은 자동 저장 간격(466차부터 단조 시계)을 움직이지 않는다', () => {
    const fails: string[] = [];
    const got: Record<string, 'Date' | 'performance'> = {};
    for (const f of walk(join(ROOT, 'tests'), /\.ts$/)) {
      if (f === SELF) continue;
      let date = false;
      let perf = false;
      const code = readFileSync(join(ROOT, f), 'utf8')
        .split('\n')
        .filter((l) => !isComment(l))
        .map((l) => l.replace(DQ_TPL, '""'));
      for (const c of code) {
        const tf = /toFake:\s*\[([^\]]*)\]/.exec(c);
        if (tf?.[1]?.includes("'Date'")) date = true;
        if (tf?.[1]?.includes("'performance'")) perf = true;
        if (/useFakeTimers\(\)/.test(c)) date = perf = true;
        if (/spyOn\(Date, 'now'\)/.test(c)) date = true;
        if (/spyOn\(performance, 'now'\)/.test(c)) perf = true;
      }
      if (date !== perf) got[f] = date ? 'Date' : 'performance';
      if (date && !perf && /autosave|AUTOSAVE|SAVETIME|tick30/.test(code.join('\n')))
        fails.push(`${f}: Date만 가짜로 두고 자동 저장을 부른다 — 간격은 466차부터 단조 시계라 Date만 옮기면 때가 지나지 않는다(performance도 가짜로 두고 함께 옮긴다)`);
    }
    const want = Object.fromEntries(Object.entries(ONE_SIDE).map(([f, [k]]) => [f, k]));
    for (const f of [...new Set([...Object.keys(got), ...Object.keys(want)])].sort())
      if (got[f] !== want[f]) fails.push(`표 ${f}: 한쪽 시계 ${got[f] ?? '아님'}(표 ${want[f] ?? '없음'}) — 그 파일이 부르는 길의 시계와 같은지 보고 판정을 더한다`);
    expect(fails, report(fails)).toEqual([]);
  });
});
