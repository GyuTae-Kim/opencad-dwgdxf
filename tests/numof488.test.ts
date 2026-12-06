// @vitest-environment jsdom
/**
 * 488차: 대화 상자 숫자 칸 읽기 `numOf`(mgr-ui — EATTEDIT·INSERT·ATTDEF·BLOCK·페이지 설정·옵션·플롯 매수 칸이 함께 씀)가 403차 숫자 칸 규칙
 * (`parseDecimal` — 유한 값만, 0x10은 NaN, 전각 숫자·소수점이 쉼표인 화면 언어의 1,5는 읽음)을 따른다(ROADMAP 403차 보고 (1)).
 * 전에는 `Number(t)`라 1e309·Infinity를 무한으로·0x10을 16으로 읽고 전각 숫자·독일어 화면 1,5를 버렸다 — EATTEDIT 높이·폭 비율은
 * 「0보다 큰가」만 봐 무한 높이·폭 비율 속성 글을 도면에 넣었다.
 *  가) numOf 단위 — numedge403 다) 표와 같은 값
 *  나) 진짜 명령 흐름(cmds2 하네스 — manage/ui 연기 시험 꼴): ATTDEF → BLOCK → INSERT → EATTEDIT 높이·폭 비율에 1e309·Infinity·400자리 수를 넣고
 *      확인하면 상자가 남고 알림, 속성 높이·폭 비율 그대로; 보통 값(높이 5·폭 비율 0.8)은 그대로 들어간다
 * 파일 끝에 바꾼 캔버스 getContext·화면 언어를 되돌린다.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { registerBlockCommands } from '../src/app/blocks';
import { screenLanguage } from '../src/app/i18n';
import { numOf } from '../src/app/mgr-ui';
import { MODEL_SPACE } from '../src/core/model';
import { makeHarness } from './cmds2/harness';

const ch = (...c: number[]) => String.fromCharCode(...c);
const langBefore = screenLanguage.value;
const getContext = HTMLCanvasElement.prototype.getContext;

const dlg = () => document.querySelector('.dialog') as HTMLElement;
// 명령이 나눠 받는 모듈을 기다린 뒤 상자를 연다 — 조건 기다림(공용 규칙 13번)
const dialogReady = (label: RegExp) => vi.waitFor(() => expect(dlg()?.getAttribute('aria-label') ?? '').toMatch(label), { timeout: 10_000, interval: 5 });
const input = (aria: string) => dlg().querySelector(`[aria-label="${aria}"]`) as HTMLInputElement;
const ok = () => (dlg().querySelector('footer .btn.primary') as HTMLButtonElement).click();
const button = (label: string) => [...dlg().querySelectorAll('button')].find((b) => b.textContent === label) as HTMLButtonElement;
const alerts = () => [...dlg().querySelectorAll('.mgr-err')].map((e) => e.textContent ?? '').join('');

/** 칸 하나짜리 입력 → numOf(그 화면 언어) */
function read(text: string, lang = 'ko'): number {
  screenLanguage.value = lang;
  const el = document.createElement('input');
  el.value = text;
  const v = numOf(el);
  screenLanguage.value = langBefore;
  return v;
}

beforeAll(() => {
  // jsdom에는 캔버스가 없다(블록 미리보기는 그리지 않고 넘어간다)
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
});

afterAll(() => {
  HTMLCanvasElement.prototype.getContext = getContext;
});

afterEach(() => {
  screenLanguage.value = langBefore;
  document.body.replaceChildren();
});

describe('488차 대화 상자 숫자 칸 읽기(numOf)', () => {
  it('가) 넘치는 수·Infinity·0x10·빈 칸은 NaN, 전각 숫자와 독일어 화면의 쉼표 소수는 반각과 같은 값(403차 parseDecimal 규칙)', () => {
    const bad: string[] = [];
    const good: [string, string, number][] = [
      ['2.5', 'ko', 2.5],
      [' 3 ', 'ko', 3],
      ['-4', 'ko', -4],
      ['1e3', 'ko', 1000],
      [ch(0xff11, 0xff12, 0xff0e, 0xff15), 'ko', 12.5],
      [ch(0xff0d, 0xff13), 'ko', -3],
      ['1,5', 'de', 1.5],
      ['2.5', 'de', 2.5],
    ];
    for (const [t, lang, v] of good) {
      const got = read(t, lang);
      if (got !== v) bad.push(`${lang} ${JSON.stringify(t)}: ${got}(바람 ${v})`);
    }
    for (const [t, lang] of [
      ['', 'ko'],
      ['  ', 'ko'],
      ['1e309', 'ko'],
      ['-1e309', 'ko'],
      ['Infinity', 'ko'],
      ['-Infinity', 'de'],
      ['9'.repeat(400), 'ko'],
      ['0x10', 'ko'],
      ['1,5', 'ko'],
      ['1.234,5', 'de'],
    ]) {
      const got = read(t!, lang);
      if (!Number.isNaN(got)) bad.push(`${lang} ${JSON.stringify(t!.length > 12 ? `${t!.slice(0, 6)}…` : t)}: ${got}(바람 NaN)`);
    }
    expect(bad).toEqual([]);
  });

  it('나) EATTEDIT 높이·폭 비율에 1e309·Infinity·400자리 수: 상자가 남고 알림, 속성 높이·폭 비율 그대로(전에는 무한 값이 도면에); 높이 5·폭 비율 0.8은 들어감', async () => {
    const h = makeHarness();
    registerBlockCommands(h.app);
    let run = h.run('ATTDEF', [{ click: [0, 0] }]);
    await dialogReady(/^속성 정의$/);
    input('태그').value = 'no';
    input('기본값').value = '1';
    ok();
    await run;
    for (const a of h.doc.blocks.get(MODEL_SPACE)!.entities) h.st.selection.add(a.handle);
    run = h.run('BLOCK', []);
    await dialogReady(/^블록 정의$/);
    input('이름').value = 'TAG';
    ok();
    await run;
    run = h.run('INSERT', [{ click: [50, 50] }]);
    await dialogReady(/^삽입$/);
    ok();
    await dialogReady(/^속성 편집$/);
    ok();
    await run;
    const ins = h.doc.blocks.get(MODEL_SPACE)!.entities.filter((e) => e.type === 'INSERT').at(-1) as { handle: string };
    const attrib = () => (h.doc.entityIndex.get(ins.handle) as unknown as { attribs: { height: number; widthFactor: number }[] }).attribs[0]!;
    const before = { height: attrib().height, widthFactor: attrib().widthFactor || 1 };
    expect(Number.isFinite(before.height) && before.height > 0, `처음 높이 ${before.height}`).toBe(true);

    const bad: string[] = [];
    const cases: [string, string, string][] = [];
    for (const t of ['1e309', 'Infinity', '9'.repeat(400)]) {
      cases.push(['높이', t, '높이는 0보다 커야 합니다.']);
      cases.push(['폭 비율', t, '폭 비율은 0보다 커야 합니다.']);
    }
    for (const [field, t, want] of cases) {
      run = h.run('EATTEDIT', [{ pick: ins.handle, at: [50, 50] }]);
      await dialogReady(/^향상된 속성 편집기/);
      input(field).value = t;
      ok();
      const open = dlg()?.getAttribute('aria-label')?.startsWith('향상된 속성 편집기') ?? false;
      const shown = open ? alerts() : '';
      if (open) button('취소').click();
      await run;
      const now = attrib();
      const label = `${field} ${t.length > 12 ? `${t.slice(0, 6)}…` : t}`;
      if (!open) bad.push(`${label}: 상자가 닫힘(받음)`);
      else if (shown !== want) bad.push(`${label}: 알림 ${JSON.stringify(shown)}`);
      if (now.height !== before.height || (now.widthFactor || 1) !== before.widthFactor) bad.push(`${label}: 높이 ${now.height}·폭 비율 ${now.widthFactor}`);
    }

    // 보통 값은 그대로 들어간다(대조)
    run = h.run('EATTEDIT', [{ pick: ins.handle, at: [50, 50] }]);
    await dialogReady(/^향상된 속성 편집기/);
    input('높이').value = '5';
    input('폭 비율').value = '0.8';
    ok();
    await run;
    if (attrib().height !== 5 || attrib().widthFactor !== 0.8) bad.push(`보통 값: 높이 ${attrib().height}·폭 비율 ${attrib().widthFactor}`);
    expect(bad).toEqual([]);
  });
});
