/**
 * 480차: 479차가 남긴 값 낱말 나머지(479차 보고 (1) — 다시 셈: 479차 셈 그대로 124 자리, 실제 글로 진짜·거짓을 가름).
 * - STATUS: 한계·사용·화면 표시·삽입 기준점은·스냅 해상도는·그리드 간격은 줄은 padWide 빈칸이 열쇠와 어긋나 통째 한국어였고, 「현재 공간:」 값(모형 공간)·
 *   「두께:」·채우기 줄 켜기/끄기·객체 스냅 모드 「없음」·스냅 이름은 틀이 잡은 값이라 번역층이 옮기지 않았다(영어·독일어 화면에 한국어).
 * - CDORDER: 목록 「1. 빨간색 (1)」·결과 줄 색 순서의 색 이름(colorKeyLabel). PLOTSTYLE 상자 알림·MLSTYLE 설명·REFEDIT 경로의 「없음」·「(없음)」·「*여러 값*」·예/아니요.
 * - 고침(479차 길 — 사전 바꿈 0): 자리가 화면 언어 낱말을 낸다(uiText — 낱말 열쇠·틀 열쇠 「{0} 한계」·「{0} 사용」·「(블록 편집기: {0})」는 이미 있음),
 *   colorKeyLabel(열쇠, 낱말 매퍼). 켜기/끄기는 사전 「켜기」 값 Enable(동작 뜻 — 사용자 결정 거리)을 쓰지 않고 상태 낱말 켜짐·꺼짐(On·Off).
 *   한국어 화면은 uiText가 글을 그대로 돌려줘 글자 하나 안 바뀐다(아래 한국어 기대는 고치기 전 코드의 꼴 그대로).
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MODEL_SPACE } from '../src/core/model';
import { formatLength } from '../src/core/units';
import { guardedTranslate, translateTail } from '../src/app/fileguard';
import { ft } from '../src/app/filetext';
import { uiText } from '../src/app/i18n-text';
import { registerUtil2MiscCommands } from '../src/app/util2-misc';
import { padWide } from '../src/app/util2-ui';
import { colorKeyLabel } from '../src/edit/express/cdorder';
import { registerCatalog, translate } from '../site/i18n-core.mjs';
import { makeHarness } from './cmds2/harness';

const LANGS = ['en', 'de'] as const;
type Lang = (typeof LANGS)[number];
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${lang}.json`, import.meta.url), 'utf8'));
for (const l of ['en', 'de', 'ja', 'zh-CN']) registerCatalog(l, load(l));

// 화면 언어(location — uiText가 읽음)는 시험 안에서 걸고 시험마다 되돌린다(isolation462)
afterEach(() => vi.unstubAllGlobals());
const inLanguage = (l: Lang): void => {
  vi.stubGlobal('location', { href: `https://gyutae-kim.github.io/opencad-dwgdxf/${l}/` });
};
/** 명령행 기록 줄의 통째 번역(fileguard 번역층 길) */
const whole = (q: string, l: Lang): string => {
  const tr = (s: string): string => guardedTranslate(s, l) ?? translate(s, l);
  return translateTail(q, tr(q), tr, l);
};
/** 상자 글 마디(i18n.ts value — 도면 글 지킴 먼저, 없으면 translate) */
const dom = (s: string, l: Lang): string => guardedTranslate(s, l) ?? translate(s, l);

/** STATUS — a: 한계 끔·장면 없음·스냅 모드 둘, b: 한계 켬·한계 밖 장면·뷰포트 스냅/그리드·블록 편집기·스냅 모드 없음 */
const runStatus = async (variant: 'a' | 'b', l?: Lang) => {
  if (l) inLanguage(l);
  const h = makeHarness((doc) => {
    for (const [k, v] of Object.entries({ $LIMCHECK: variant === 'b' ? 1 : 0, $LIMMIN: { x: 0, y: 0 }, $LIMMAX: { x: 420, y: 297 }, $INSBASE: { x: 0, y: 0, z: 0 }, $FILLMODE: 1, $QTEXTMODE: 0, $ELEVATION: 1.5, $THICKNESS: 2 })) doc.header.set(k, v as never);
    if (variant === 'b') doc.vports.push({ name: '*ACTIVE', snapSpacing: { x: 10, y: 10 }, snapBase: { x: 0, y: 0 }, gridSpacing: { x: 5, y: 5 } } as never);
  });
  Object.assign(h.app, { findCommand: () => undefined, orthoOn: false, polarOn: true, osnapOn: variant === 'a', dynOn: true, snapModes: new Set(variant === 'a' ? ['end', 'mid'] : []) });
  Object.assign(h.app.view, { visibleWorld: () => [0, 0, 100, 50] });
  if (variant === 'b') {
    h.st.scenes.set(MODEL_SPACE, { bounds: { minX: -10, minY: 0, maxX: 500, maxY: 300 } } as never);
    h.st.blockEdit = { name: 'B1', key: 'B1', back: MODEL_SPACE, depth: 1 };
  }
  registerUtil2MiscCommands(h.app);
  await h.run('STATUS', []);
  return { printed: h.printed, units: h.st.units };
};

describe('479차가 남긴 값 낱말 나머지(480차)', () => {
  it('STATUS — 영어·독일어 기록 줄 한글 0(한계·사용·화면 표시·삽입 기준점·스냅·그리드·현재 공간·두께·켜기/끄기·스냅 모드), 한국어 화면은 전과 같은 글', async () => {
    for (const variant of ['a', 'b'] as const) {
      const { printed, units } = await runStatus(variant);
      const L = (v: number) => formatLength(v, units).padStart(12);
      const on = (b: boolean) => (b ? '켜기' : '끄기');
      const ko = [
        `${padWide('모형 공간 한계', 16)} X:${L(0)}  Y:${L(0)}  (${on(variant === 'b')})`,
        `${padWide('', 16)} X:${L(420)}  Y:${L(297)}`,
        ...(variant === 'b' ? [`${padWide('모형 공간 사용', 16)} X:${L(-10)}  Y:${L(0)}  **한계 초과`, `${padWide('', 16)} X:${L(500)}  Y:${L(300)}`] : [`${padWide('모형 공간 사용', 16)} *없음*`]),
        `${padWide('화면 표시', 16)} X:${L(0)}  Y:${L(0)}`,
        `${padWide('', 16)} X:${L(100)}  Y:${L(50)}`,
        `${padWide('삽입 기준점은', 16)} X:${L(0)}  Y:${L(0)}  Z:${L(0)}`,
        ...(variant === 'b' ? [`${padWide('스냅 해상도는', 16)} X:${L(10)}  Y:${L(10)}`, `${padWide('그리드 간격은', 16)} X:${L(5)}  Y:${L(5)}`] : []),
        `${padWide('현재 공간:', 16)} 모형 공간${variant === 'b' ? ' (블록 편집기: B1)' : ''}`,
        `${padWide('현재 고도:', 16)} ${formatLength(1.5, units)}  두께: ${formatLength(2, units)}`,
        `채우기 켜기  직교 끄기  극좌표 켜기  Qtext 끄기  객체 스냅 ${on(variant === 'a')}  동적 입력 켜기`,
        `${padWide('객체 스냅 모드:', 16)} ${variant === 'a' ? '끝점, 중간점' : '없음'}`,
      ];
      expect(printed, variant).toEqual(expect.arrayContaining(ko));
    }
    const left: string[] = [];
    const fill: Record<string, string> = {};
    for (const l of LANGS)
      for (const variant of ['a', 'b'] as const) {
        const { printed } = await runStatus(variant, l);
        for (const line of printed) if (HANGUL.test(whole(line, l))) left.push(`${l}·${variant}: ${JSON.stringify(line)} → ${JSON.stringify(whole(line, l))}`);
        if (variant === 'a') fill[l] = whole(printed.find((x) => /^(채우기|Fill|Füllung) /.test(x)) ?? '', l);
        vi.unstubAllGlobals();
      }
    expect(left, `한글이 남은 줄 ${left.length}\n${left.join('\n')}`).toEqual([]);
    // 켜기/끄기는 상태 낱말(켜짐·꺼짐 — On·Off), 사전 「켜기」 값 Enable(동작 뜻)이 아니다
    expect(fill).toEqual({ en: 'Fill On Ortho Off Polar On Qtext Off Object Snap On Dynamic Input On', de: 'Füllung Ein Orthogonal Aus Polar Ein Qtext Aus Objektfang Ein Dynamische Eingabe Ein' });
  });

  it('CDORDER 색 이름(colorKeyLabel 낱말 매퍼) — 영어·독일어 목록 줄·결과 줄 한글 0, 매퍼가 없거나 한국어 화면이면 전과 같은 글', () => {
    const KEYS = ['aci:1', 'aci:2', 'aci:3', 'aci:4', 'aci:5', 'aci:6', 'aci:7', 'aci:30', 'rgb:0A141E'];
    const KO = ['빨간색 (1)', '노란색 (2)', '초록색 (3)', '하늘색 (4)', '파란색 (5)', '선홍색 (6)', '흰색 (7)', '색상 30', '트루컬러 10,20,30'];
    expect(KEYS.map((k) => colorKeyLabel(k))).toEqual(KO);
    expect(KEYS.map((k) => colorKeyLabel(k, uiText))).toEqual(KO);
    expect(colorKeyLabel('aci:1', (s) => `<${s}>`)).toBe('<빨간색> (1)');
    const left: string[] = [];
    for (const l of LANGS) {
      inLanguage(l);
      const labels = KEYS.map((k) => colorKeyLabel(k, uiText));
      // 상자 목록 줄(express-draw 「${i + 1}. ${colorKeyLabel(k, uiText)}」)·결과 줄(같은 꼴 — 놓은 자리는 이미 uiText)
      for (const [i, s] of labels.entries()) if (HANGUL.test(dom(`${i + 1}. ${s}`, l))) left.push(`${l} 목록: ${s}`);
      const res = `객체 3개를 색상 순서(${labels.slice(0, 3).join(' > ')})로 ${uiText('맨 앞에')} 놓았습니다.`;
      if (HANGUL.test(whole(res, l))) left.push(`${l} 결과: ${whole(res, l)}`);
      vi.unstubAllGlobals();
    }
    expect(left, left.join('\n')).toEqual([]);
  });

  it('상자 글의 값 낱말(PLOTSTYLE 알림·MLSTYLE 설명·REFEDIT 경로) — 화면 언어 낱말을 끼운 꼴이 영어·독일어에 한글 0', () => {
    const left: string[] = [];
    for (const l of LANGS) {
      inLanguage(l);
      const shapes = [
        `원래 값: ${uiText('*여러 값*')} · 활성 플롯 스타일 테이블: ${uiText('없음')}`,
        `원래 값: ${ft('ByLayer')} · 활성 플롯 스타일 테이블: ${ft('a.stb')}${uiText('(불러오지 않음 — PLOT에서 STB 파일을 불러오면 목록에 나옵니다)')}`,
        `설명: ${uiText('(없음)')}\n요소 2개(간격띄우기·색상·선종류):\n       0.5  ByLayer  ${ft('BYLAYER')}\n채우기: ${uiText('없음')}  조인 표시: ${uiText('아니요')}`,
        `설명: ${ft('d')}\n요소 1개(간격띄우기·색상·선종류):\n         0  ByLayer  ${ft('BYLAYER')}\n채우기: 1  조인 표시: ${uiText('예')}`,
        `경로: ${uiText('(없음)')}`,
      ];
      for (const s of shapes) if (HANGUL.test(dom(s, l))) left.push(`${l}: ${JSON.stringify(s)} → ${JSON.stringify(dom(s, l))}`);
      vi.unstubAllGlobals();
    }
    expect(left, `한글이 남은 글 ${left.length}\n${left.join('\n')}`).toEqual([]);
  });

  it('정적 가드: 색 이름 도우미(479차 넷 + colorKeyLabel)는 화면 언어로 옮겨 끼우고, 고친 자리(STATUS·PLOTSTYLE·MLSTYLE·REFEDIT)의 값 낱말·칸 이름은 uiText로', () => {
    const src = (f: string): string => readFileSync(new URL(`../src/app/${f}`, import.meta.url), 'utf8');
    const bad: string[] = [];
    // 가) 479차 가드를 넓힘: 한글 든 템플릿의 ${도우미(…)} 자리 — uiText로 감싸거나 매퍼를 넘긴다. 콜백으로 넘기면(.map(colorKeyLabel)) 매퍼 자리에 차례 번호가 들어간다
    let helpers = 0;
    for (const f of ['layercmd.ts', 'layerstate-cmd.ts', 'express-draw.ts'])
      src(f)
        .split('\n')
        .forEach((line, i) => {
          for (const m of line.matchAll(/(\$\{|=> )(uiText\()?(layerColorText|lineweightText|layerStateText|colorKeyLabel)\(([^)]*)\)/g)) {
            // CDORDER 목록 줄(`${i + 1}. ${…}`)은 한글 없는 템플릿이어도 상자 글이라 센다
            if (!HANGUL.test(line) && m[1] === '${' && m[3] !== 'colorKeyLabel') continue;
            helpers++;
            if (!m[2] && !/,\s*uiText$/.test(m[4]!)) bad.push(`${f}:${i + 1} ${m[0]}`);
          }
          if (/\.map\(colorKeyLabel\)/.test(line)) bad.push(`${f}:${i + 1} .map(colorKeyLabel)`);
        });
    // 나) 고친 자리: 한글 든 템플릿 글의 ${…} 자리에 값 낱말 글자를 uiText 없이 끼우지 않는다(물음 꼬리 <기본값> 자리는 번역층 defaultWord 몫이라 뺌)
    const WORDS = /'(없음|\(없음\)|\*없음\*|\*여러 값\*|예|아니요|아니오|켜기|끄기)'/g;
    const status = src('util2-misc.ts').split("name: 'STATUS'")[1]!.split('app.register(')[0]!;
    let words = 0;
    for (const [f, text] of [['util2-misc.ts STATUS', status], ['filecmds-plot.ts', src('filecmds-plot.ts')], ['mlinecmds.ts', src('mlinecmds.ts')], ['refedit-ui.ts', src('refedit-ui.ts')]] as const)
      text.split('\n').forEach((line, i) => {
        for (const t of line.matchAll(/`([^`]*)`/g)) {
          const slots = [...t[1]!.matchAll(/(<?)\$\{((?:[^{}]|\{[^{}]*\})*)\}/g)];
          // STATUS 줄은 칸 이름도 자리(padWide)에 들어 바깥 글에 한글이 없어도 기록 줄 번역층을 거친다
          // MLSTYLE 설명(pre 칸)은 741차부터 이름표까지 uiText로 끼워 바깥 글에 한글이 없다 — 그 줄도 본다
          if (!f.startsWith('util2-misc') && !/info\.textContent = `/.test(line) && !HANGUL.test(t[1]!.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, ''))) continue;
          for (const s of slots) {
            if (s[1] === '<') continue;
            for (const w of s[2]!.matchAll(WORDS)) {
              words++;
              if (!/^\s*uiText\(/.test(s[2]!) && !/uiText\(\s*$/.test(s[2]!.slice(0, w.index))) bad.push(`${f}:${i + 1} ${w[0]}`);
            }
          }
        }
        // STATUS 칸 이름: 쌍점 없는 한국어 칸 이름(번역층이 머리를 떼어 옮기지 못함)·템플릿 칸 이름은 uiText로
        if (f.startsWith('util2-misc') && /padWide\((`|'[^']*[가-힣][^':]*')/.test(line)) bad.push(`${f}:${i + 1} ${line.trim().slice(0, 60)}`);
      });
    expect(bad, `화면 언어로 옮기지 않고 끼운 자리 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
    // 시험 전제: 도우미 자리(-LAYER·-LAYERSTATE 넷 + -LAYER ? 표 + CDORDER 둘)·값 낱말 자리(STATUS·PLOTSTYLE·MLSTYLE·REFEDIT)를 찾는다
    expect(helpers).toBeGreaterThanOrEqual(6);
    expect(words).toBeGreaterThanOrEqual(9);
  });
});
