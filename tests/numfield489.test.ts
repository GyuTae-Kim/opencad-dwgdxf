// @vitest-environment jsdom
/**
 * 489차: 대화 상자·팔레트 칸을 `Number(칸.value)`로 바로 읽던 자리 가운데 빈칸·0x10을 도면·설정에 넣던 일곱 줄이 403차 숫자 칸 규칙
 * (`parseDecimal` — 유한 값만, 빈칸·0x10은 NaN, 전각 숫자·소수점이 쉼표인 화면 언어의 1,5는 읽음)을 따른다(ROADMAP 488차 보고 (1)).
 * 전에는 빈칸을 0으로·0x10을 16으로 읽어 그 자리의 거름(범위·isFinite)을 지나 들어갔다:
 *  가) 도면 비교 설정 허용 오차(number 칸) — 칸을 비우면 COMPARETOLERANCE 0
 *  나) 도면층 상태 편집 투명도 — 비우면 0%(불투명), 0x10이면 16%
 *  다) 여러 줄 스타일 편집 요소 간격띄우기·마구리 각도 — 간격 빈칸 0·0x10 16, 각도 0x10 16°
 *  라) 색 선택 색인 번호 — 0x10이면 색 16, 0b11이면 색 3
 *  마) 여러 줄 문자 편집기 기울기 각도·자간·폭 비율 — 기울기 빈칸 0(지움)·0x10 16°, 폭 비율 0x5 5, 자간 0x2 2
 * 보통 값은 그대로 들어가고, 독일어 화면 0,25·0,8과 전각 숫자는 새로 읽는다.
 *  바) 정적 가드: src/app의 `Number(<이름>.value)` 자리는 표의 열 줄(고르기 칸 select 여덟·막대 range 하나·QuickCalc 보이기만 하나)뿐
 * 파일 끝에 바꾼 캔버스 getContext·화면 언어·비교 허용 오차를 되돌린다.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { App } from '../src/app/app';
import { CompareToolbar } from '../src/app/compare-ui';
import { compareSettings, getCompareVar, setCompareVars } from '../src/app/compare-vars';
import { screenLanguage } from '../src/app/i18n';
import { editLayerStateDialog } from '../src/app/layerstate-ui';
import { registerMLineCommands } from '../src/app/mlinecmds';
import { TextEditor, activeEditor } from '../src/app/textedit/editor';
import { pickColor } from '../src/app/ui/colorpick';
import { captureLayerState } from '../src/edit/layerstate/store';
import { findMLineStyle } from '../src/edit/mline/style';
import { makeHarness } from './cmds2/harness';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const ch = (...c: number[]) => String.fromCharCode(...c);
const langBefore = screenLanguage.value;
const getContext = HTMLCanvasElement.prototype.getContext;
let tolBefore: string | number = 0;

const dlgOf = (title: string) => [...document.querySelectorAll<HTMLElement>('.dialog')].find((d) => d.getAttribute('aria-label') === title);
// 상자가 뜰 때까지 — 조건 기다림(공용 규칙 13번)
const ready = (title: string) =>
  vi.waitFor(
    () => {
      const d = dlgOf(title);
      if (!d) throw new Error(`상자 「${title}」 없음`);
      return d;
    },
    { timeout: 10_000, interval: 5 },
  );
/** 상자 아래 단추 누르기 */
const press = (d: HTMLElement, label: string) => ([...d.querySelectorAll<HTMLButtonElement>('footer button')].find((b) => b.textContent === label) as HTMLButtonElement).click();
const field = (box: ParentNode, aria: string) => box.querySelector(`input[aria-label="${aria}"]`) as HTMLInputElement;
const change = (el: HTMLInputElement, text: string) => {
  el.value = text;
  el.dispatchEvent(new Event('change'));
};
const show = (t: string) => JSON.stringify(t);

beforeAll(() => {
  // jsdom에는 캔버스가 없다(미리보기는 그리지 않고 넘어간다)
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  tolBefore = getCompareVar('COMPARETOLERANCE');
});

afterAll(() => {
  HTMLCanvasElement.prototype.getContext = getContext;
  setCompareVars({ COMPARETOLERANCE: tolBefore });
});

afterEach(() => {
  activeEditor()?.cancel();
  screenLanguage.value = langBefore;
  document.body.replaceChildren();
});

describe('489차 대화 상자 칸을 403차 숫자 칸 규칙으로 읽음', () => {
  it('가) 도면 비교 설정 허용 오차: 빈칸은 받지 않고 칸을 지금 값으로 되돌림(전에는 COMPARETOLERANCE 0); 3·2.6은 3', () => {
    // 641차: 허용 오차(COMPARETOLERANCE)는 도면 변수(「Saved in: Drawing」) — 비교하는 도면(st)을 설정 창에 주고 그 도면 값을 본다
    const { st } = makeHarness();
    setCompareVars({ COMPARETOLERANCE: 6 }, st);
    const el = document.body.appendChild(document.createElement('div'));
    const app = { view: { el }, coverEls: [] } as unknown as App;
    const bar = new CompareToolbar(app, { sets: [], current: -1, busy: false, result: null, settings: compareSettings(st.doc), st }, { prev() {}, next() {}, close() {} });
    bar.openSettings();
    const bad: string[] = [];
    for (const [text, want] of [
      ['', 6],
      ['3', 3],
      ['', 3],
      ['2.6', 3],
    ] as const) {
      const tol = field(el, '허용 오차');
      change(tol, text);
      const got = Number(getCompareVar('COMPARETOLERANCE', st.doc));
      if (got !== want) bad.push(`${show(text)}: COMPARETOLERANCE ${got}(바람 ${want})`);
      if (text === '' && tol.value !== String(want)) bad.push(`${show(text)}: 칸 ${show(tol.value)}(바람 ${want}으로 되돌림)`);
    }
    bar.closeSettings();
    expect(bad).toEqual([]);
  });

  it('나) 도면층 상태 편집 투명도: 빈칸·0x10은 받지 않고 되돌림(전에는 0%·16%); 20은 20%', async () => {
    const h = makeHarness();
    const bad: string[] = [];
    for (const [text, want] of [
      ['', 128],
      ['0x10', 128],
      ['20', 204],
    ] as const) {
      const state = captureLayerState(h.doc, { name: 'S' });
      state.layers = state.layers.slice(0, 1);
      state.layers[0]!.transparency = 128;
      const p = editLayerStateDialog(h.app, state);
      const d = await ready('도면층 상태 편집 - S');
      const tr = [...d.querySelectorAll<HTMLInputElement>('input')].find((i) => i.getAttribute('aria-label')?.endsWith(' 투명도'))!;
      expect(tr.value, '처음 칸(50%)').toBe('50');
      change(tr, text);
      if (want === 128 && tr.value !== '50') bad.push(`${show(text)}: 칸 ${show(tr.value)}(바람 50으로 되돌림)`);
      press(d, '확인');
      const out = await p;
      const got = out?.layers[0]?.transparency;
      if (got !== want) bad.push(`${show(text)}: 투명도 값 ${got}(바람 ${want})`);
    }
    expect(bad).toEqual([]);
  });

  it('다) 여러 줄 스타일 편집: 간격띄우기 빈칸·0x10, 마구리 각도 0x10은 상자가 남고 알림(전에는 0·16·16°로 스타일이 생김); 0.25·독일어 0,25·45°는 들어감', async () => {
    const h = makeHarness();
    registerMLineCommands(h.app);
    const run = h.run('MLSTYLE', []);
    const top = await ready('여러 줄 스타일');
    const OFFSET = '간격띄우기는 숫자여야 합니다.';
    const ANGLE = '마구리 각도는 10°에서 170° 사이여야 합니다.';
    const cases: [string, string, string, string][] = [
      ['요소 간격띄우기', '', 'ko', OFFSET],
      ['요소 간격띄우기', '0x10', 'ko', OFFSET],
      ['각도 시작', '0x10', 'ko', ANGLE],
      ['각도 끝', '0x10', 'ko', ANGLE],
      ['요소 간격띄우기', '0.25', 'ko', '간격 0.25,-0.5'],
      ['요소 간격띄우기', '0,25', 'de', '간격 0.25,-0.5'],
      ['각도 시작', '45', 'ko', '각도 45°·90°'],
    ];
    const bad: string[] = [];
    for (const [i, [label, text, lang, want]] of cases.entries()) {
      const name = `T${i}`;
      press(top, '새로 만들기...');
      const f = await ready('새 여러 줄 스타일 작성');
      field(f, '새 스타일 이름').value = name;
      // 「시작」은 늘 기본 스타일 값(앞 경우가 만든 스타일을 잇지 않게)
      const from = f.querySelector('select');
      if (from) from.value = '';
      press(f, '계속');
      const title = `새 여러 줄 스타일: ${name}`;
      const ed = await ready(title);
      screenLanguage.value = lang;
      field(ed, label).value = text;
      press(ed, '확인');
      screenLanguage.value = langBefore;
      const open = !!dlgOf(title);
      let got: string;
      if (open) {
        got = ed.querySelector('.form-error')?.textContent ?? '';
        press(ed, '취소');
      } else {
        const s = await vi.waitFor(
          () => {
            const e = findMLineStyle(h.doc, name);
            if (!e) throw new Error(`스타일 ${name} 없음`);
            return e.style;
          },
          { timeout: 2000, interval: 5 },
        );
        const deg = (a: number) => `${Math.round((a * 180) / Math.PI)}°`;
        got = label === '요소 간격띄우기' ? `간격 ${s.elements.map((e) => e.offset).join(',')}` : `각도 ${deg(s.startAngle)}·${deg(s.endAngle)}`;
      }
      if (got !== want) bad.push(`${label} ${lang} ${show(text)}: ${open ? '상자 남음' : '스타일 생김'} ${show(got)}(바람 ${show(want)})`);
    }
    press(top, '닫기');
    await run;
    expect(bad).toEqual([]);
  });

  it('라) 색 선택 색인 번호: 0x10·0b11은 받지 않고 지금 색(1) 그대로(전에는 색 16·3); 16은 16, 전각 16은 새로 읽음', async () => {
    const bad: string[] = [];
    for (const [text, want] of [
      ['0x10', 1],
      ['0b11', 1],
      ['', 1],
      ['16', 16],
      [ch(0xff11, 0xff16), 16],
    ] as const) {
      const p = pickColor({ aci: 1 });
      const d = await ready('색 선택');
      const aci = field(d, '색인 번호');
      change(aci, text);
      if (aci.value !== String(want)) bad.push(`${show(text)}: 칸 ${show(aci.value)}(바람 ${want})`);
      press(d, '확인');
      const got = await p;
      if (got?.aci !== want) bad.push(`${show(text)}: 고른 색 ${got?.aci}(바람 ${want})`);
    }
    expect(bad).toEqual([]);
  });

  it('마) 여러 줄 문자 편집기 기울기 각도·자간·폭 비율: 빈칸·0x 꼴은 서식을 바꾸지 않음(전에는 기울기 0·16°, 폭 비율 5, 자간 2); -15·0.8·독일어 0,8은 들어감', async () => {
    const ed = new TextEditor(null, { mode: 'mtext', label: '시험', text: 'abc', height: 2.5, style: 'Standard' });
    const p = ed.open();
    const got: string[] = [];
    // 서식 바꾸기는 선택·커서 자리에 따라 갈리므로 칸이 넘긴 값만 받아 적는다(이 편집기 하나에만)
    ed.applyFmt = (fn) => void got.push(JSON.stringify(fn({})));
    const byTitle = (head: string) => [...document.querySelectorAll<HTMLInputElement>('input')].find((i) => i.title.startsWith(head))!;
    const bad: string[] = [];
    for (const [head, text, lang, want] of [
      ['기울기 각도', '', 'ko', ''],
      ['기울기 각도', '0x10', 'ko', ''],
      ['폭 비율', '0x5', 'ko', ''],
      ['자간', '0x2', 'ko', ''],
      ['기울기 각도', '-15', 'ko', '{"oblique":-15}'],
      ['폭 비율', '0.8', 'ko', '{"width":0.8}'],
      ['폭 비율', '0,8', 'de', '{"width":0.8}'],
    ] as const) {
      got.length = 0;
      screenLanguage.value = lang;
      change(byTitle(head), text);
      screenLanguage.value = langBefore;
      const now = got.join(' ');
      if (now !== want) bad.push(`${head} ${lang} ${show(text)}: 넘긴 서식 ${now || '없음'}(바람 ${want || '없음'})`);
    }
    ed.cancel();
    expect(await p).toBeNull();
    expect(bad).toEqual([]);
  });

  it('바) 정적 가드: src/app에서 칸을 Number(<이름>.value)로 바로 읽는 자리는 고르기 칸·막대·보이기만 하는 열여덟 줄뿐(새 글 칸은 parseDecimal로)', () => {
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((n) => {
        const p = join(d, n);
        return statSync(p).isDirectory() ? walk(p) : p.endsWith('.ts') ? [p] : [];
      });
    const RAW = /Number\([A-Za-z_.0-9]+\.value(?:\.trim\(\))?\)/g;
    const seen: string[] = [];
    for (const f of walk(join(ROOT, 'src/app')))
      for (const l of readFileSync(f, 'utf8').split('\n')) for (const m of l.matchAll(RAW)) seen.push(`${relative(ROOT, f).split('\\').join('/')} ${m[0]}`);
    expect(seen.sort()).toEqual(
      [
        // 고르기 칸(select — 값이 정해진 option뿐)
        'src/app/blockdefine.ts Number(units.value)',
        'src/app/dimstyle.ts Number(sel.value)',
        'src/app/fieldcmds.ts Number(which.value)',
        'src/app/layerqty-panel.ts Number(this.unit.value)',
        'src/app/layerstate-ui.ts Number(lwSel.value)',
        // 801차: 한 장에 앉힐 자리의 수와 자리의 축척
        'src/app/layoutset-ui.ts Number(per.value)',
        'src/app/layoutset-ui.ts Number(scale.value)',
        'src/app/qtyset-ui.ts Number(unit.value)',
        'src/app/roomset.ts Number(this.unit.value)',
        // 808차: 개정 표시의 그림에서 배치 고르기, 기호 세기에서 단위가 없는 도면의 단위 고르기
        'src/app/revisepic.ts Number(pick.value)',
        'src/app/symbolcount-ui.ts Number(s.value)',
        // 810차: 주차 구획에서 단위가 없는 도면의 단위 고르기
        'src/app/parking-ui.ts Number(s.value)',
        'src/app/tablecell-palette.ts Number(align.value)',
        'src/app/textedit/styledlg.ts Number(fstyle.value)',
        'src/app/ui/palettes.ts Number(lw.value)',
        'src/app/ui/shell.ts Number(lw.value)',
        // 막대(range — 브라우저가 1~25 수로만 둔다)
        'src/app/compare-ui.ts Number(margin.value)',
        // QuickCalc 단위 변환 — 보이기만(도면·설정에 넣지 않음, 무한은 isFinite로 거름)
        'src/app/util2-misc.ts Number(uVal.value)',
      ].sort(),
    );
  });
});
