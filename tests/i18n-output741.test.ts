/**
 * 741차: 앱이 파일·출력·도면에 쓰는 글과 번역층이 건너뛰는 칸(pre·svg)의 화면 언어(480차 결정 거리 「내려받는 기록 글 언어」를 닫음).
 * 번역층(src/app/i18n.ts)은 화면의 글 마디만 옮기고 pre·svg는 SKIP이라, 앱이 이 자리에 쓰는 한국어는 영어·독일어·일본어·중국어 화면에서도 그대로 나갔다.
 * 진짜 시작 길(startEditor + 번역층)로 명령을 끝까지 돌려 내려받는 Blob의 글·도면에 넣은 표·출력 스탬프 줄·상자의 pre·svg 글을 모은다.
 * 가) 내려받는 글: ETRANSMIT 전송 보고서(.txt — zip 안), LAYTRANS 변환 로그(.log), MASSPROP 분석 결과(.mpr), DATAEXTRACTION CSV(열 머리글·객체 종류)
 * 나) 도면·출력에 그리는 글: DATAEXTRACTION 표·COUNTTABLE 표, 플롯 스탬프(PDF·SVG)의 「모형」·「용지에 맞춤」 — 도면 글꼴(Noto Sans KR 조각)에 없는 글자가 든
 *    낱말만 영어로(없는 글자는 「?」로 그려진다: 중국어 간체 「图层」, 일본어 「個数」)
 * 다) SKIP 칸: 전송 보고서 보기·XDLIST·TABLESTYLE·MLSTYLE 상자의 pre, TABLESTYLE 미리보기 svg
 * 라) 순수 함수(전송 보고서·변환 로그)의 모든 갈래와 소스 가드(edit 층이 넘기는 틀은 네 사전에 있다)
 * 한국어 화면은 글자 하나 바뀌지 않는다(KO). 도면 글(도면층·블록·파일 이름·메모)은 옮기지 않고 그대로 끼운다 — 걸음 도면의 이름은 모두 로마자라 남은 한글은 앱 글이다.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app/app';
import { DocState } from '../src/app/docstate';
import { stampPages } from '../src/app/filecmds-stamp';
import { bindCommitHooks } from '../src/app/hooks';
import { installLocalization } from '../src/app/i18n';
import { prefSet } from '../src/app/prefstore';
import type { CircleEntity, Entity, InsertEntity, LineEntity, TableEntity } from '../src/core/model';
import { MODEL_SPACE, entityDefaults } from '../src/core/model';
import { createNewDocument } from '../src/core/newdoc';
import { type PlotStampInfo, type PlotStampSettings } from '../src/edit/filecmds/stamp';
import { DEFAULT_TRANSLATE_SETTINGS, translateLog } from '../src/edit/layertools/translate';
import { EditSession } from '../src/edit/session';
import { type TransmitItem, DEFAULT_SETTINGS, FORMAT_LABELS, planPackage, transmitReport } from '../src/edit/transmit/plan';
import type { ZipEntry } from '../src/edit/transmit/zip';
import { startEditor } from '../src/editor';
import { strokeFace } from '../src/text/fonts';
import { translate } from '../site/i18n.mjs';
import { stubDom } from './i18n-screens327-shared';
import { settle } from './polish/real-app';

/** 가짜가 모으는 것: zip에 넣은 파일, 스탬프 줄 */
const got = vi.hoisted(() => ({ zip: [] as { name: string; data: Uint8Array }[], stamp: [] as string[] }));

vi.mock('../src/app/view', async (orig) => ({ ...(await orig<object>()), CadView: (await import('./polish/fakes')).FakeView }));
// 시작 길은 엔진의 save를 감싼다 — 도면 쓰기는 빈 바이트로(글만 본다)
vi.mock('../src/app/engine', async (orig) => {
  const { FakeEngine } = await import('./polish/fakes');
  class StartEngine extends FakeEngine {
    async open(): Promise<never> {
      throw new Error('open');
    }
    async adopt(): Promise<{ docId: number }> {
      return { docId: 99 };
    }
    async save(): Promise<{ data: Uint8Array; warnings: never[]; ms: number }> {
      return { data: new Uint8Array([1, 2, 3]), warnings: [], ms: 0 };
    }
    images(): void {}
    shx(): void {}
    replace(): void {}
  }
  return { ...(await orig<object>()), EngineClient: StartEngine };
});
// 글꼴: 출력 글꼴(Noto Sans KR 조각 — public/fonts/noto-sans-kr/manifest.json)에 있는 글자만 글리프가 있는 가짜
vi.mock('../src/text/fonts', async (orig) => {
  const { FakeFonts } = await import('./polish/fakes');
  const { readFileSync: read } = await import('node:fs');
  const m = JSON.parse(read(new URL('../public/fonts/noto-sans-kr/manifest.json', import.meta.url), 'utf8')) as { chunks: { ranges: [number, number][] }[] };
  const has = (c: number) => m.chunks.some((k) => k.ranges.some(([a, b]) => c >= a && c <= b));
  class Fonts extends FakeFonts {
    cjkFace = { glyph: (c: number) => (has(c) ? { advance: 1, strokes: [] } : null) };
  }
  return { ...(await orig<object>()), OutlineLibrary: Fonts };
});
vi.mock('../src/app/ui/dom', async (orig) => ({ ...(await orig<object>()), toast: vi.fn() }));
vi.mock('../src/app/pwa-app', () => ({ installPwa: vi.fn(), handleLaunchQuery: vi.fn(async () => {}) }));
vi.mock('../src/edit/transmit/zip', async (orig) => ({
  ...(await orig<object>()),
  buildZip: vi.fn(async (entries: ZipEntry[]) => {
    got.zip.push(...entries.map((e) => ({ name: e.name, data: e.data })));
    return new Uint8Array([0x50, 0x4b]);
  }),
}));
vi.mock('../src/edit/filecmds/stamp', async (orig) => {
  const real = await orig<{ plotStampLines(s: PlotStampSettings, i: PlotStampInfo): string[] }>();
  return {
    ...real,
    plotStampLines: (s: PlotStampSettings, i: PlotStampInfo) => {
      const out = real.plotStampLines(s, i);
      got.stamp.push(...out);
      return out;
    },
  };
});

const HANGUL = /[ㄱ-ㆎ가-힣]/;
const LANGS = ['en', 'de', 'ja', 'zh-CN'] as const;

interface Seen {
  /** 자리 → 그 글(줄은 \n) */
  text: Record<string, string>;
  errors: string[];
}

/** 진짜 시작 길로 한 언어를 열어 자리마다 앱이 쓴 글을 모은다 */
async function walk(lang: string): Promise<Seen> {
  const seen: Seen = { text: {}, errors: [] };
  got.zip.length = 0;
  got.stamp.length = 0;
  const dom = stubDom(lang);
  const w = dom.window as unknown as { HTMLAnchorElement: typeof HTMLAnchorElement; Event: typeof Event; KeyboardEvent: typeof KeyboardEvent };
  const files: { name: string; blob: Blob }[] = [];
  let last: Blob | null = null;
  const blobUrl = vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => ((last = b as Blob), 'blob:741'));
  w.HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    if (this.download && last) files.push({ name: this.download, blob: last });
  };
  const root = document.getElementById('app')!;
  startEditor(root);
  const app = (window as unknown as { opencad: App }).opencad;
  const dispose = await installLocalization(root);
  await settle();
  app.ensureScene = async () => {};
  const tr = (k: string) => translate(k, lang);
  const dialogs = () => Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]'));
  const top = () => dialogs().at(-1)!;
  const button = (ko: string) => Array.from(top().querySelectorAll<HTMLButtonElement>('button')).find((b) => (b.textContent ?? '').trim() === tr(ko))!;
  const waitTitle = async (ko: string) => {
    await vi.waitFor(() => expect(dialogs().at(-1)?.getAttribute('aria-label'), ko).toBe(tr(ko)), { timeout: 5000 });
    await settle();
  };
  const select = (value: string) => {
    const s = Array.from(top().querySelectorAll<HTMLSelectElement>('select')).find((x) => [...x.options].some((o) => o.value === value))!;
    s.value = value;
    s.dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  const typed = async (text: string) => {
    await vi.waitFor(() => expect(app.pendingInput, `물음(${text})`).toBeTruthy(), { timeout: 5000 });
    app.cmd.input.value = text;
    app.cmd.input.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await settle();
  };
  const file = async (name: string): Promise<string> => {
    await vi.waitFor(() => expect(files.map((f) => f.name).some((n) => n.endsWith(name)), name).toBe(true), { timeout: 5000 });
    // BOM은 글이 아니다(TextDecoder는 걷는다)
    return new TextDecoder().decode(await files.findLast((f) => f.name.endsWith(name))!.blob.arrayBuffer()).replace(/\r\n/g, '\n');
  };
  const run = async (name: string, f: () => Promise<void>) => {
    try {
      await f();
    } catch (e) {
      seen.errors.push(`${name}: ${String(e).slice(0, 300)}`);
    }
    for (const b of Array.from(document.querySelectorAll('.dialog-back'))) b.remove();
    app.cancel(true);
    app.setSelection([], 'replace');
    await settle();
  };
  try {
    const doc = createNewDocument('metric');
    const st = new DocState(1, doc, 'house.dwg', 10, 0);
    st.session = new EditSession(doc, () => {});
    bindCommitHooks(app, st);
    app.docs.push(st);
    app.activate(st);
    const ms = doc.blocks.get(MODEL_SPACE)!;
    doc.layers.set('A-WALL', { ...doc.layers.get('0')!, name: 'A-WALL', handle: 'A741' });
    doc.blocks.set('DOOR', { ...ms, name: 'DOOR', handle: 'B741', recordHandle: 'B742', entities: [] } as never);
    // 로드되지 않은 외부 참조 하나(전송 보고서의 「찾을 수 없는 파일」)
    doc.blocks.set('GRID', { ...ms, name: 'GRID', handle: 'B743', recordHandle: 'B744', flags: 4, xrefPath: '..\\xref\\grid.dwg', entities: [] } as never);
    const P = (x: number, y: number) => ({ x, y, z: 0 });
    const circle: CircleEntity = {
      ...entityDefaults(),
      handle: 'C741',
      owner: ms.recordHandle,
      layer: '0',
      type: 'CIRCLE',
      center: P(50, 50),
      radius: 25,
      xdata: [
        {
          app: 'ACME',
          items: [
            { code: 1000, value: 'abc' },
            { code: 1040, value: 1.5 },
          ],
        },
      ],
    };
    const line: LineEntity = { ...entityDefaults(), handle: 'C742', owner: ms.recordHandle, layer: 'A-WALL', type: 'LINE', start: P(0, 0), end: P(10, 0) };
    const ins = { ...entityDefaults(), handle: 'C743', owner: ms.recordHandle, layer: '0', type: 'INSERT', block: 'DOOR', insert: P(5, 5), scale: { x: 1, y: 1, z: 1 }, rotation: 0, attribs: [], columnCount: 1, rowCount: 1, columnSpacing: 0, rowSpacing: 0 } as unknown as InsertEntity;
    const add = (e: Entity) => {
      ms.entities.push(e);
      doc.entityIndex.set(e.handle, e);
    };
    [circle, line, ins].forEach(add);
    await settle();
    const tableText = (): string => {
      const t = [...ms.entities].reverse().find((e) => e.type === 'ACAD_TABLE') as TableEntity;
      const b = doc.blocks.get(t.block.toUpperCase());
      return (b?.entities ?? []).flatMap((e) => (e.type === 'MTEXT' ? [e.text] : [])).join('\n');
    };

    // 가)·다) ETRANSMIT: 보고서 보기(pre)와 zip 안 .txt(메모·형식 변환·경로 지우기)
    await run('ETRANSMIT', async () => {
      void app.run('ETRANSMIT');
      await waitTitle('전송 파일 작성');
      select('AC1027');
      top().querySelector('textarea')!.value = 'memo 741';
      button('보고서 보기').click();
      await waitTitle('전송 보고서 보기');
      seen.text['전송 보고서 보기(pre)'] = top().querySelector('pre')!.textContent!.replace(/\r\n/g, '\n');
      button('닫기').click();
      await settle();
      button('확인').click();
      await vi.waitFor(() => expect(got.zip.some((z) => z.name === 'house.txt')).toBe(true), { timeout: 5000 });
      seen.text['ETRANSMIT .txt'] = new TextDecoder().decode(got.zip.find((z) => z.name === 'house.txt')!.data).replace(/\r\n/g, '\n');
    });
    // 가) LAYTRANS: 설정에서 로그를 켜고 A-WALL → S-WALL
    await run('LAYTRANS', async () => {
      void app.run('LAYTRANS');
      await waitTitle('도면층 변환기');
      button('설정(G)...').click();
      await waitTitle('설정');
      const log = Array.from(top().querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))[5]!;
      log.checked = true;
      log.dispatchEvent(new w.Event('change', { bubbles: true }));
      top().querySelector<HTMLButtonElement>('footer .btn.primary')!.click();
      await waitTitle('도면층 변환기');
      button('새로 만들기(N)...').click();
      await waitTitle('새 도면층');
      top().querySelector<HTMLInputElement>('input[type="text"]')!.value = 'S-WALL';
      top().querySelector<HTMLButtonElement>('footer .btn.primary')!.click();
      await waitTitle('도면층 변환기');
      top().querySelector<HTMLInputElement>('input.ltx-input')!.value = 'A-*';
      button('선택(C)').click();
      button('매핑(M)').click();
      button('변환(T)').click();
      seen.text['LAYTRANS .log'] = await file('.log');
    });
    // 가) MASSPROP: 분석 결과를 파일에 쓰기 「예」
    await run('MASSPROP', async () => {
      app.setSelection(['C741'], 'replace');
      void app.run('MASSPROP');
      await typed('Y');
      seen.text['MASSPROP .mpr'] = await file('.mpr');
    });
    // 가)·나) DATAEXTRACTION: 모든 객체 종류·도면층 열·개수 열을 CSV와 표로
    await run('DATAEXTRACTION', async () => {
      void app.run('DATAEXTRACTION');
      await waitTitle('데이터 추출');
      select('all');
      select('both');
      const layer = Array.from(top().querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))[2]!; // 블록 안의 객체 · 속성 값 열 · 도면층 열(749차에 첫 칸이 늘었다)
      layer.checked = true;
      layer.dispatchEvent(new w.Event('change', { bubbles: true }));
      top().querySelector<HTMLButtonElement>('footer .btn.primary')!.click();
      seen.text['DATAEXTRACTION .csv'] = await file('.csv');
      await typed('0,0');
      seen.text['DATAEXTRACTION 표'] = tableText();
    });
    await run('COUNTTABLE', async () => {
      void app.run('COUNTTABLE');
      await typed('');
      await typed('0,200');
      seen.text['COUNTTABLE 표'] = tableText();
    });
    // 나) 플롯 스탬프: 모형을 용지에 맞춰 플롯할 때 쪽에 찍는 줄(배치·용지·축척 칸)
    await run('PLOTSTAMP', async () => {
      prefSet('opencad.plotstamp', JSON.stringify({ on: true, scale: true, paper: false }));
      got.stamp.length = 0;
      const page = { width: 420, height: 297, layers: [], background: 0xffffff, lwScale: 1 };
      await stampPages(app, st, { what: 'extents', format: 'pdf', paper: 'A3', scale: 'fit', margin: 5 } as never, [page] as never, 1);
      seen.text['플롯 스탬프'] = got.stamp.join('\n');
    });
    // 다) SKIP 칸 — XDLIST·TABLESTYLE·MLSTYLE 상자의 pre·svg
    await run('XDLIST', async () => {
      (app as unknown as { requestEntity: () => Promise<unknown> }).requestEntity = async () => ({ handle: 'C741', point: P(75, 50) });
      void app.run('XDLIST');
      await typed('*');
      await vi.waitFor(() => expect(top()?.querySelector('pre')).toBeTruthy(), { timeout: 5000 });
      seen.text['XDLIST(pre)'] = top().querySelector('pre')!.textContent!;
    });
    await run('TABLESTYLE', async () => {
      void app.run('TABLESTYLE');
      await vi.waitFor(() => expect(top()?.querySelector('svg text')).toBeTruthy(), { timeout: 5000 });
      await settle();
      seen.text['TABLESTYLE(pre)'] = top().querySelector('pre')!.textContent!;
      seen.text['TABLESTYLE(svg)'] = Array.from(top().querySelectorAll('svg text'), (t) => t.textContent).join('\n');
    });
    await run('MLSTYLE', async () => {
      void app.run('MLSTYLE');
      await vi.waitFor(() => expect(top()?.querySelector('pre')).toBeTruthy(), { timeout: 5000 });
      await settle();
      seen.text['MLSTYLE(pre)'] = top().querySelector('pre')!.textContent!;
    });
    return seen;
  } finally {
    app.cancel(true);
    await settle();
    dispose();
    dom.window.close();
    await settle();
    blobUrl.mockRestore();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
}

// ---------------------------------------------------------------- 한국어 화면(고치기 전 그대로)
const REPORT_HEAD = ['전송 보고서', '', '만든 날짜: <DATE>', '만든 프로그램: OpenCAD DWG·DXF(브라우저 — 파일은 이 컴퓨터에서 묶었습니다)', '주 도면: house.dwg', '전송 패키지: house.zip', ''];
const REPORT_BODY = [
  '전송 설정',
  '  폴더 유형: 트리 유지(도면에 저장된 상대 경로대로)',
  '  도면 파일 형식: AutoCAD 2013 도면(*.dwg)',
  '  외부 참조: 그대로',
  '  참조 경로: 유지',
  '',
  '포함한 파일 (1 + 이 보고서)',
  '  house.dwg    주 도면',
  '',
  '찾을 수 없는 파일 (1)',
  '  grid.dwg    외부 참조 — 경로 "..\\xref\\grid.dwg" — 이 세션에서 파일을 고르지 않았거나 로드되지 않았습니다. 받는 사람에게 따로 보내십시오.',
  '',
  '경로를 바꾼 참조 (1) — 패키지 안의 도면 사본만 바꿨습니다(열린 도면은 그대로)',
  '  house.dwg: "..\\xref\\grid.dwg" → "grid.dwg"',
  '',
];
const MEMO = ['메모', '  memo 741', ''];
const KO: Record<string, string[]> = {
  '전송 보고서 보기(pre)': [...REPORT_HEAD, ...REPORT_BODY, ...MEMO],
  'ETRANSMIT .txt': [...REPORT_HEAD, ...REPORT_BODY, '참고', '  - 모든 도면을 AutoCAD 2013 도면(*.dwg) 형식으로 바꿔 넣었습니다.', '', ...MEMO],
  'LAYTRANS .log': [
    '도면층 변환 로그 — house.dwg',
    '날짜: <DATE>',
    '',
    '[설정]',
    '객체 색상을 BYLAYER로 강제: 예',
    '객체 선종류를 BYLAYER로 강제: 예',
    '객체 투명도를 BYLAYER로 강제: 아니오',
    '블록의 객체 변환: 예',
    '변환한 원본 도면층 삭제: 예',
    '',
    '[매핑]',
    'A-WALL → S-WALL: 객체 1개',
    '',
    '옮긴 객체: 1개',
    '만든 도면층: S-WALL',
    '삭제한 도면층: A-WALL',
    '',
  ],
  'MASSPROP .mpr': [
    '----------------   영역   ----------------',
    '면적:                    1963.4954',
    '둘레:                    157.0796',
    '경계 상자:            X: 25.0000  --  75.0000',
    '                      Y: 25.0000  --  75.0000',
    '도심:                 X: 50.0000',
    '                      Y: 50.0000',
    '관성 모멘트:          X: 5.2155E+06',
    '                      Y: 5.2155E+06',
    '관성 곱:             XY: 4.9087E+06',
    '회전 반경:            X: 51.5388',
    '                      Y: 51.5388',
    '도심 기준 주 모멘트와 X-Y 방향:',
    '                      I: 306796.1576 방향 [1.0000 0.0000]',
    '                      J: 306796.1576 방향 [0.0000 1.0000]',
    '',
  ],
  'DATAEXTRACTION .csv': ['개수,종류,이름,도면층', '1,블록 참조,DOOR,0', '1,선,,S-WALL', '1,원,,0', ''],
  'DATAEXTRACTION 표': ['데이터 추출', '개수', '종류', '이름', '도면층', '1', '블록 참조', 'DOOR', '0', '1', '선', 'S-WALL', '1', '원', '0'],
  'COUNTTABLE 표': ['개수', '항목', '개수', 'DOOR', '1'],
  '플롯 스탬프': ['house.dwg, 모형, <DATE>, DWG To PDF.pc3, 용지에 맞춤'],
  'XDLIST(pre)': ['* 등록된 응용 프로그램 이름: ACME', '* 코드 1000, ASCII 문자열: abc', '* 코드 1040, 실수: 1.5'],
  'TABLESTYLE(pre)': ['표 방향: 아래로, 여백 1.5 / 1.5', '제목 Standard 6 · 중간 중심', '머리글 Standard 4.5 · 중간 중심', '데이터 Standard 4.5 · 맨 위 중심'],
  'TABLESTYLE(svg)': ['제목', '머리글', '머리글', '머리글', ...Array<string>(9).fill('데이터')],
  'MLSTYLE(pre)': ['설명: (없음)', '요소 2개(간격띄우기·색상·선종류):', '       0.5  ByLayer  BYLAYER', '      -0.5  ByLayer  BYLAYER', '채우기: 없음  조인 표시: 아니요'],
};
/** 옮기지 않고 그대로 끼우는 도면 글(파일·경로·도면층·블록 이름, 메모, 응용 프로그램 이름) */
const KEEP: Record<string, string[]> = {
  '전송 보고서 보기(pre)': ['house.dwg', 'house.zip', '"..\\xref\\grid.dwg" → "grid.dwg"', 'memo 741'],
  'ETRANSMIT .txt': ['house.dwg', 'house.zip', '"..\\xref\\grid.dwg" → "grid.dwg"', 'memo 741'],
  'LAYTRANS .log': ['house.dwg', 'A-WALL → S-WALL'],
  'DATAEXTRACTION .csv': ['DOOR,0', 'S-WALL'],
  'DATAEXTRACTION 표': ['DOOR', 'S-WALL'],
  'COUNTTABLE 표': ['DOOR'],
  '플롯 스탬프': ['house.dwg', 'DWG To PDF.pc3'],
  'XDLIST(pre)': ['ACME', 'abc'],
  'TABLESTYLE(pre)': ['Standard 6'],
  'MLSTYLE(pre)': ['ByLayer  BYLAYER'],
};
const SITES = Object.keys(KO);
/** 그리는 글(도면 글꼴로 — 나) */
const DRAWN = ['DATAEXTRACTION 표', 'COUNTTABLE 표', '플롯 스탬프'];

/** 때(분·초까지)는 자리만, 방향 격리 문자는 뺀다 */
const linesOf = (t: string | undefined): string[] => (t ?? '(없음)').replace(/\d{4}-\d\d-\d\d \d\d:\d\d(?::\d\d)?/g, '<DATE>').replace(/[\u2068\u2069]/g, '').split('\n');

const manifest = JSON.parse(readFileSync(new URL('../public/fonts/noto-sans-kr/manifest.json', import.meta.url), 'utf8')) as { chunks: { ranges: [number, number][] }[] };
/** 도면 글꼴(단선 글꼴 또는 Noto Sans KR 조각)이 그릴 수 있는 글자인가 */
const drawable = (ch: string) => {
  const c = ch.codePointAt(0)!;
  return strokeFace.has(c) || manifest.chunks.some((k) => k.ranges.some(([a, b]) => c >= a && c <= b));
};
const width = (s: string) => [...s].reduce((n, ch) => n + (/[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFF00-\uFF60]/.test(ch) ? 2 : 1), 0);

describe('파일·출력·도면에 쓰는 앱 글과 pre·svg 칸은 화면 언어로(741차) — 실제 App', () => {
  const at: Record<string, Seen> = {};
  beforeAll(async () => {
    for (const lang of ['ko', ...LANGS]) at[lang] = await walk(lang);
  }, 240_000);

  it('걸음마다 끝까지 갔다(다섯 언어 × 열두 자리)', () => {
    for (const lang of ['ko', ...LANGS]) {
      expect(at[lang]!.errors, lang).toEqual([]);
      expect(Object.keys(at[lang]!.text).sort(), lang).toEqual([...SITES].sort());
    }
  });
  it.each(SITES)('ko: %s — 한국어 화면의 글은 글자 하나 바뀌지 않는다', (site) => {
    expect(linesOf(at.ko!.text[site])).toEqual(KO[site]);
  });
  for (const lang of LANGS)
    it.each(SITES)(`${lang}: %s — 남은 한국어 앱 글 0, 도면 글은 그대로`, (site) => {
      const got = linesOf(at[lang]!.text[site]);
      expect(got.filter((l) => HANGUL.test(l))).toEqual([]);
      expect(got.length, '줄 수는 한국어 화면과 같다').toBe(KO[site]!.length);
      for (const k of KEEP[site] ?? []) expect(got.join('\n')).toContain(k);
    });
  it.each(['ko', ...LANGS])('%s: 도면·출력에 그리는 글은 모두 도면 글꼴이 그릴 수 있는 글자다(「?」로 그려지는 글자 0)', (lang) => {
    for (const site of DRAWN) {
      // 데이터 추출 표의 제목은 상자에서 사용자가 고치는 입력 칸 값이지만, 기본값도 앱이 지은 글이라 함께 본다
      const bad = [...new Set([...linesOf(at[lang]!.text[site]).join('').replace(/<DATE>/g, '')].filter((ch) => !drawable(ch)))];
      expect(bad, site).toEqual([]);
    }
  });
  it('그릴 수 없는 낱말만 영어로 — 파일(CSV)은 글꼴과 상관없이 화면 언어', () => {
    const first = (lang: string, site: string) => linesOf(at[lang]!.text[site]);
    expect(first('zh-CN', 'DATAEXTRACTION .csv')[0]).toBe('计数,类型,名称,图层');
    expect(first('zh-CN', 'DATAEXTRACTION 표').slice(0, 5)).toEqual(['Data Extraction', 'Count', 'Type', 'Name', 'Layer']);
    expect(first('ja', 'DATAEXTRACTION .csv')[0]).toBe('個数,種類,名前,画層');
    expect(first('ja', 'DATAEXTRACTION 표').slice(0, 5)).toEqual(['データ抽出', 'Count', '種類', '名前', '画層']);
    expect(first('ja', '플롯 스탬프')).toEqual(['house.dwg, モデル, <DATE>, DWG To PDF.pc3, 用紙に合わせる']);
    expect(first('zh-CN', '플롯 스탬프')).toEqual(['house.dwg, 模型, <DATE>, DWG To PDF.pc3, Fit to paper']);
    expect(first('en', '플롯 스탬프')).toEqual(['house.dwg, Model, <DATE>, DWG To PDF.pc3, Fit to paper']);
    expect(first('en', 'COUNTTABLE 표')).toEqual(['Count', 'Item', 'Count', 'DOOR', '1']);
  });
  it.each(['ko', ...LANGS])('%s: 분석 결과(.mpr)의 값은 이름표 길이와 상관없이 한 칸에서 시작한다', (lang) => {
    const rows = linesOf(at[lang]!.text['MASSPROP .mpr']).slice(1, 15).filter((l) => !/[:：]$/.test(l));
    expect(rows).toHaveLength(13);
    // 값(첫 숫자) 앞의 폭(한글·한자는 두 칸)
    const starts = rows.map((l) => width(l.slice(0, l.search(/\d/))));
    expect(new Set(starts).size, rows.join('\n')).toBe(1);
  });
  it('보고서·로그의 첫 줄과 영어 글(번역 확인)', () => {
    const en = (site: string) => linesOf(at.en!.text[site]);
    expect(en('ETRANSMIT .txt')).toContain('Included files (1 + this report)');
    expect(en('ETRANSMIT .txt')).toContain('Files not found (1)');
    expect(en('ETRANSMIT .txt')).toContain('  - All drawings have been converted to AutoCAD 2013 drawings (*.dwg) format.');
    expect(en('LAYTRANS .log')).toContain('A-WALL → S-WALL: 1 object(s)');
    expect(en('LAYTRANS .log')).toContain('Layers created: S-WALL');
    expect(en('MASSPROP .mpr').slice(0, 5)).toEqual([
      '----------------   Regions   ----------------',
      'Area:                    1963.4954',
      'Perimeter:               157.0796',
      'Bounding box:         X: 25.0000  --  75.0000',
      '                      Y: 25.0000  --  75.0000',
    ]);
    expect(linesOf(at['zh-CN']!.text['LAYTRANS .log'])).toContain('[映射]');
  });
});

// ---------------------------------------------------------------- 라) 모든 갈래·소스 가드
const dict = Object.fromEntries(LANGS.map((l) => [l, JSON.parse(readFileSync(new URL(`../site/locales/${l}.json`, import.meta.url), 'utf8'))])) as Record<string, Record<string, string>>;
const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

describe('전송 보고서·변환 로그의 모든 갈래(741차)', () => {
  const item = (o: Partial<TransmitItem> & Pick<TransmitItem, 'id' | 'kind' | 'name'>): TransmitItem => ({ key: o.name.toLowerCase(), path: '', owner: 'root', found: true, include: true, depth: 1, ...o });
  /** 도면·참조·이미지·PDF·글꼴·플롯 스타일과 빠진·뺀 파일, 참조 안의 참조. 한글 이름 하나는 사전 열쇠와 같은 글(「도면층」 — 옮기지 않아야 한다) */
  const items = (): TransmitItem[] => [
    item({ id: 'root', kind: 'drawing', name: 'main.dwg', owner: null, depth: 0 }),
    item({ id: 'x1', kind: 'xref', name: '도면층', path: 'sub\\b.dwg' }),
    item({ id: 'x2', kind: 'xref', name: 'c.dwg', path: 'c.dwg', owner: 'x1', depth: 2 }),
    item({ id: 'i1', kind: 'image', name: 'p.png', path: 'C:\\img\\p.png' }),
    item({ id: 'u1', kind: 'pdf', name: 'u.pdf', path: 'u.pdf', found: false }),
    item({ id: 'f1', kind: 'font', name: 'f.shx' }),
    item({ id: 's1', kind: 'plotstyle', name: 's.ctb', include: false }),
  ];
  const fillFor = (lang: string) => (t: string, ...v: string[]) => translate(t, lang).replace(/\{(\d+)\}/g, (m: string, i: string) => v[Number(i)] ?? m);
  const report = (lang: string, s: Partial<typeof DEFAULT_SETTINGS>) => {
    const settings = { ...DEFAULT_SETTINGS, ...s };
    const list = items();
    return transmitReport({ items: list, plan: planPackage(list, settings), settings, zipName: 'a.zip', date: new Date(2026, 11, 22, 9, 5), notes: ['note'], memo: 'memo', fill: fillFor(lang) } as never);
  };
  const log = (lang: string) => {
    const r = { ops: [], moved: 3, counts: new Map([['A', 3]]), created: ['B'], updated: ['C'], removed: ['A'], kept: ['D'] };
    const maps = [{ from: 'A', to: { name: 'B' } }];
    return (translateLog as (...a: unknown[]) => string)('main.dwg', maps, { ...DEFAULT_TRANSLATE_SETTINGS, forceTransparency: true, purge: false }, r, new Date(2026, 11, 22), fillFor(lang));
  };
  it.each(LANGS)('%s: 설정·종류·결합·뺀 파일·바뀐 경로·도면층 줄 어디에도 한국어 앱 글이 없고, 도면 글은 사전 열쇠와 같아도 옮기지 않는다', (lang) => {
    const left: string[] = [];
    for (const format of Object.keys(FORMAT_LABELS) as (keyof typeof FORMAT_LABELS)[])
      for (const s of [{ format }, { format, folder: 'flat' as const, report: false }, { format, bind: true, clearPaths: true }]) {
        const t = report(lang, s);
        expect(t).toContain('도면층');
        left.push(...t.split('\r\n').map((l) => l.replaceAll('도면층', '')).filter((l) => HANGUL.test(l)));
      }
    left.push(...log(lang).split('\r\n').filter((l) => HANGUL.test(l)));
    expect([...new Set(left)]).toEqual([]);
  });
  it('edit 층이 화면 언어로 넘기는 틀·낱말은 네 사전에 모두 있고 {n} 자리가 같다', () => {
    const keys = new Set<string>();
    for (const f of ['edit/transmit/plan.ts', 'edit/layertools/translate.ts', 'edit/express/xlist.ts', 'edit/extract.ts', 'app/commands.ts'])
      for (const m of src(f).matchAll(/\bfill\('((?:[^'\\]|\\.)*)'/g)) if (HANGUL.test(m[1]!)) keys.add(m[1]!);
    // 표 값(종류·형식·코드 이름)
    for (const [f, name] of [['edit/transmit/plan.ts', 'KIND_LABEL'], ['edit/transmit/plan.ts', 'FORMAT_LABELS'], ['edit/express/xlist.ts', 'CODE_LABEL'], ['edit/extract.ts', 'KIND']] as const) {
      const body = src(f).split(`const ${name}: Record<`)[1]!.split('};')[0]!;
      const vals = [...body.matchAll(/: '([^']+)'/g)].map((m) => m[1]!).filter((v) => HANGUL.test(v));
      expect(vals.length, name).toBeGreaterThan(4);
      for (const v of vals) keys.add(v);
    }
    expect(keys.size).toBeGreaterThan(80);
    const slots = (t: string) => [...t.matchAll(/\{\d+\}/g)].map((m) => m[0]).sort().join('');
    for (const l of LANGS)
      for (const k of keys) {
        expect(dict[l]![k], `${l} ${k}`).toBeTruthy();
        expect(dict[l]![k], `${l} ${k}`).not.toMatch(HANGUL);
        expect(slots(dict[l]![k]!), `${l} ${k}`).toBe(slots(k));
      }
  });
});
