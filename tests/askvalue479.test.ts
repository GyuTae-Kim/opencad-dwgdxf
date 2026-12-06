/**
 * 479차: 틀 자리에 끼운 값 낱말(색 이름·「기본값」)이 영어·독일어 화면에 한국어로 남던 것(478차 보고 (1)).
 * - 번역층(공용 translate)은 틀 {0}이 잡은 값을 옮기지 않는다. -LAYER·-LAYERSTATE 색상(C) 물음 「색상 1 (빨간색)에 대한 도면층의 이름 리스트 입력 <0>:」은
 *   틀 「색상 {0}에 대한 …」이 「1 (빨간색)」을 잡아 en 「… for color 1 (빨간색) <0>:」로 남았고, 선가중치(LW) 「기본값」도 같았다.
 *   -LAYER ? 표 줄(칸을 빈칸으로 이음)은 틀도 조각 나눔도 없어 머리·상태·색·선가중치·플롯 칸이 통째 한국어였다.
 * - 셈(.runtime — 글 조립 자리마다 값 갈래를 번역층으로): 틀은 옮겨지는데 값 낱말이 남는 자리 129(거짓 포함) — 이번엔 -LAYER·-LAYERSTATE 물음 넷과 -LAYER ? 표.
 * - 고침: 도우미가 화면 언어로 옮긴 낱말을 낸다(앱에 있는 꼴 — 틀 자리 uiText·edit 도우미에 낱말 매퍼 maskText(mask, uiText)):
 *   layerColorText(색, 이름 매퍼)·uiText(lineweightText(…)), -LAYER ? 표는 칸마다(상태·플롯은 -LAYER 옵션 번역에서 고를 글자를 뗀 낱말 — 118차 defaultWord 꼴).
 *   한국어 화면은 uiText가 글을 그대로 돌려줘 글자 하나 안 바뀐다(아래 고정 글은 고치기 전 명령이 낸 그대로).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { guardedTranslate, translateTail, uiTextGuarded } from '../src/app/fileguard';
import { registerDashLayerCommand } from '../src/app/layercmd';
import { registerLayerStateCommands } from '../src/app/layerstate';
import { layerColorText } from '../src/edit/layercmd';
import { registerCatalog, translate } from '../site/i18n-core.mjs';
import { makeHarness } from './cmds2/harness';

const LANGS = ['en', 'de'] as const;
type Lang = (typeof LANGS)[number];
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${lang}.json`, import.meta.url), 'utf8'));
for (const l of ['en', 'de', 'ja', 'zh-CN']) registerCatalog(l, load(l));

// 화면 언어(location — 앱의 uiText·커서 옆 안내가 읽음)는 시험 안에서 걸고 시험마다 되돌린다(isolation462)
afterEach(() => vi.unstubAllGlobals());
const inLanguage = (l: Lang): void => {
  vi.stubGlobal('location', { href: `https://gyutae-kim.github.io/opencad-dwgdxf/${l}/` });
};
/** 명령행 물음 줄·기록 줄·휴대폰 카드의 통째 번역(fileguard 번역층 길) */
const whole = (q: string, l: Lang): string => {
  const tr = (s: string): string => guardedTranslate(s, l) ?? translate(s, l);
  return translateTail(q, tr(q), tr, l);
};
/** 통째 번역과 커서 옆 안내(끝 쌍점을 자른 꼴 — uiTextGuarded, 화면 언어를 건 채로)에 남은 한글 */
const shownLeft = (qs: readonly string[], l: Lang): string[] => {
  const out: string[] = [];
  for (const q of qs) {
    if (HANGUL.test(whole(q, l))) out.push(`${l}: ${JSON.stringify(q)} → ${JSON.stringify(whole(q, l))}`);
    const tip = q.replace(/\[.*$/, '').replace(/:\s*$/, '');
    if (HANGUL.test(uiTextGuarded(tip))) out.push(`${l} 안내: ${JSON.stringify(tip)} → ${JSON.stringify(uiTextGuarded(tip))}`);
  }
  return out;
};

/** -LAYER: 색상 1~7(이름 있는 색)·선가중치 기본값을 현재 도면층에 주고 ? 표를 본다 */
const runLayer = async (l?: Lang) => {
  if (l) inLanguage(l);
  const h = makeHarness();
  registerDashLayerCommand(h.app);
  const inputs: string[] = [];
  for (let c = 1; c <= 7; c++) inputs.push('C', String(c), '');
  inputs.push('LW', 'D', '', '?', '', '');
  await h.run('-LAYER', inputs);
  return { asks: h.prompts.filter((p) => p.includes('도면층의 이름 리스트 입력')), table: h.printed.slice(-3, -1) };
};
/** -LAYERSTATE 편집: 색상 1·선가중치 기본값의 도면층 이름 리스트 물음 */
const runState = async (l?: Lang) => {
  if (l) inLanguage(l);
  const h = makeHarness();
  registerLayerStateCommands(h.app);
  await h.run('-LAYERSTATE', ['S', 'E1', '', '']);
  await h.run('-LAYERSTATE', ['E', 'E1', 'C', '1', '', 'LW', 'D', '', '', '']);
  return h.prompts.filter((p) => p.endsWith('도면층의 이름 리스트 입력:'));
};

const NAMES = ['빨간색', '노란색', '초록색', '하늘색', '파란색', '선홍색', '흰색'];

describe('틀 자리에 끼운 값 낱말(479차)', () => {
  it('도우미: layerColorText는 색 이름만 매퍼로 옮긴다 — 번호·트루컬러는 그대로, 매퍼가 없으면 전과 같은 글', () => {
    expect(NAMES.map((_, i) => layerColorText({ aci: i + 1 }))).toEqual(NAMES.map((n, i) => `${i + 1} (${n})`));
    expect(layerColorText({ aci: 1 }, (s) => `<${s}>`)).toBe('1 (<빨간색>)');
    expect(layerColorText({ aci: -5 }, (s) => `<${s}>`)).toBe('5 (<파란색>)');
    expect(layerColorText({ aci: 30 }, (s) => `<${s}>`)).toBe('30');
    expect(layerColorText({ aci: 30, rgb: 0x0a0b0c }, (s) => `<${s}>`)).toBe('10,11,12');
  });

  it('-LAYER 색상(C) 1~7·선가중치(LW) 기본값 물음과 ? 표 — 영어·독일어 한글 0(물음 줄·기록 줄·휴대폰 카드·커서 옆 안내), 한국어 화면은 전과 같은 글', async () => {
    const ko = await runLayer();
    expect(ko.asks).toEqual([...NAMES.map((n, i) => `색상 ${i + 1} (${n})에 대한 도면층의 이름 리스트 입력 <0>:`), '선가중치 기본값에 대한 도면층의 이름 리스트 입력 <0>:']);
    expect(ko.table).toEqual([
      `도면층 이름  상태 색상${' '.repeat(5)}선종류${' '.repeat(7)}선가중치 투명도 플롯 설명`,
      `"0"${' '.repeat(10)}켜기 7 (흰색) Continuous${' '.repeat(3)}기본값${' '.repeat(3)}0${' '.repeat(6)}플롯${' '.repeat(5)}`,
    ]);
    const left: string[] = [];
    const rows: Record<string, string> = {};
    for (const l of LANGS) {
      const r = await runLayer(l);
      expect(r.asks, l).toHaveLength(8);
      left.push(...shownLeft(r.asks, l));
      for (const line of r.table) if (HANGUL.test(whole(line, l))) left.push(`${l} 표: ${JSON.stringify(line)} → ${JSON.stringify(whole(line, l))}`);
      rows[l] = r.table[1]!;
      vi.unstubAllGlobals();
    }
    expect(left, `한글이 남은 글 ${left.length}\n${left.join('\n')}`).toEqual([]);
    // 칸 낱말: 상태·플롯은 -LAYER 옵션 이름(켜기(ON) → ON·Ein), 색 이름·기본값은 사전의 그 낱말
    expect(rows.en).toMatch(/^"0"\s+ON\s+7 \(White\)\s+Continuous\s+Default\s+0\s+Plot\s*$/);
    expect(rows.de).toMatch(/^"0"\s+Ein\s+7 \(Weiß\)\s+Continuous\s+Standard\s+0\s+Plotten\s*$/);
  });

  it('-LAYERSTATE 편집 색상 1·선가중치 기본값의 도면층 이름 리스트 물음 — 영어·독일어 한글 0, 한국어 화면은 전과 같은 글', async () => {
    expect(await runState()).toEqual(['색상 1 (빨간색)에 대한 도면층의 이름 리스트 입력:', '선가중치 기본값에 대한 도면층의 이름 리스트 입력:']);
    const left: string[] = [];
    for (const l of LANGS) {
      const asks = await runState(l);
      expect(asks, l).toHaveLength(2);
      left.push(...shownLeft(asks, l));
      vi.unstubAllGlobals();
    }
    expect(left, `한글이 남은 물음 ${left.length}\n${left.join('\n')}`).toEqual([]);
  });

  it('정적 가드: src/app 템플릿 글에 도면층 값 도우미(layerColorText·lineweightText·layerStateText)를 끼우는 자리는 화면 언어로 옮겨 끼운다', () => {
    const SRC = new URL('../src/app/', import.meta.url);
    const walk = (dir: URL, pre = ''): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(new URL(`${e.name}/`, dir), `${pre}${e.name}/`) : e.name.endsWith('.ts') ? [`${pre}${e.name}`] : []));
    const bad: string[] = [];
    let seen = 0;
    for (const f of walk(SRC))
      readFileSync(new URL(f, SRC), 'utf8')
        .split('\n')
        .forEach((line, i) => {
          // 한글 든 템플릿의 ${도우미(…)} 자리 — uiText로 감싸거나(uiText(도우미(…))) 매퍼로 넘긴다(도우미(…, uiText))
          for (const m of line.matchAll(/\$\{(uiText\()?(layerColorText|lineweightText|layerStateText)\(([^)]*)\)/g)) {
            if (!HANGUL.test(line)) continue;
            seen++;
            if (!m[1] && !/,\s*uiText$/.test(m[3]!)) bad.push(`${f}:${i + 1} ${m[0]}`);
          }
        });
    expect(bad, `화면 언어로 옮기지 않고 끼운 자리 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
    // 시험 전제: -LAYER·-LAYERSTATE 물음 넷을 찾는다
    expect(seen).toBeGreaterThanOrEqual(4);
  });
});
