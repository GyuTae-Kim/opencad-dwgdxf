/**
 * 490차: CAL 점 고르기 물음의 스냅 이름(ROADMAP 480·487차 보고 (1) 「CAL 스냅 물음 「>> 끝점 선택:」」 — 작업자가 고름, 다시 셈 1자리).
 * - CAL 식의 점 고르기 함수(end·mid·cen·int·nea·qua·per·ins·nod·tan·app 열하나)는 util2-misc pickPoints가 물음을 `>> ${SNAP_NAMES[snap]} 선택:`로 만들어
 *   날 한국어 스냅 이름을 끼웠다. 번역층 틀 「>> {0} 선택:」은 잡은 값을 그대로 끼우므로 영어·독일어 화면에 「>>끝점 Select:」 꼴로 한국어가 남았다
 *   (명령행 물음 줄·기록 줄·휴대폰 카드·커서 옆 안내 모두 — 같은 파일 STATUS 「객체 스냅 모드:」 줄은 이미 uiText로 옮김).
 * - 고침(479차 길 — 사전 바꿈 0): 끼우는 스냅 이름을 uiText로 화면 언어 낱말로. 한국어 화면은 uiText가 글을 그대로 돌려줘 글자 하나 안 바뀐다
 *   (아래 한국어 기대는 고치기 전 코드의 꼴 그대로).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { guardedTranslate, translateTail, uiTextGuarded } from '../src/app/fileguard';
import { SNAP_NAMES } from '../src/app/snap';
import { registerUtil2MiscCommands } from '../src/app/util2-misc';
import { registerCatalog, translate } from '../site/i18n-core.mjs';
import { makeHarness } from './cmds2/harness';

const LANGS = ['en', 'de'] as const;
type Lang = (typeof LANGS)[number];
const HANGUL = /[가-힣]/;
const load = (lang: string): Record<string, string> => JSON.parse(readFileSync(new URL(`../site/locales/${lang}.json`, import.meta.url), 'utf8'));
const CATALOG: Record<string, Record<string, string>> = {};
for (const l of ['en', 'de', 'ja', 'zh-CN']) registerCatalog(l, (CATALOG[l] = load(l)));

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

/** 스냅을 잠시 켜는 점 고르기 함수(src/app/util2-misc SNAP_FOR — cur는 스냅 없이 「>> 점 지정:」) */
const KINDS = ['end', 'mid', 'cen', 'int', 'nea', 'qua', 'per', 'ins', 'nod', 'tan', 'app'] as const;

/** CAL 식 하나를 돌려 물음·기록 줄과 끝난 뒤 스냅 상태를 받는다(점은 클릭 하나씩) */
const runCal = async (expr: string, clicks: number, l?: Lang) => {
  if (l) inLanguage(l);
  const h = makeHarness();
  const app = h.app as unknown as { snapModes: Set<string>; osnapOn: boolean };
  Object.assign(h.app, { findCommand: () => undefined, snapModes: new Set(['mid', 'cen']), osnapOn: false, busyCommand: null });
  registerUtil2MiscCommands(h.app);
  await h.run('CAL', Array.from({ length: clicks }, (_, i) => ({ click: [i + 1, 2 * i + 3] as [number, number] })), expr);
  return { prompts: h.prompts, printed: h.printed, modes: [...app.snapModes], on: app.osnapOn };
};

describe('CAL 점 고르기 물음의 스냅 이름(490차)', () => {
  it('한국어 화면은 전과 같은 물음(열하나 + cur), 고른 뒤 스냅 상태를 되돌림', async () => {
    for (const k of KINDS) {
      const r = await runCal(k, 1);
      expect(r.prompts, k).toEqual([`>> ${SNAP_NAMES[k]} 선택:`]);
      expect(r.printed.some((x) => x.startsWith('CAL:')), `${k}: ${r.printed.join(' | ')}`).toBe(false);
      expect([r.modes, r.on], k).toEqual([['mid', 'cen'], false]);
    }
    const two = await runCal('dist(end,mid)', 2);
    expect(two.prompts).toEqual([`>> ${SNAP_NAMES.end} 선택:`, `>> ${SNAP_NAMES.mid} 선택:`]);
    expect((await runCal('cur', 1)).prompts).toEqual(['>> 점 지정:']);
  });

  it('영어·독일어 화면 — 물음 줄·기록 줄·휴대폰 카드·커서 옆 안내에 한글 0, 스냅 이름은 사전의 그 언어 낱말', async () => {
    const left: string[] = [];
    const names: string[] = [];
    for (const l of LANGS)
      for (const k of KINDS) {
        const r = await runCal(k, 1, l);
        left.push(...shownLeft(r.prompts, l));
        for (const line of r.printed) if (HANGUL.test(whole(line, l))) left.push(`${l} 기록: ${JSON.stringify(line)}`);
        const word = CATALOG[l]![SNAP_NAMES[k]!]!;
        if (!whole(r.prompts[0]!, l).includes(word)) names.push(`${l}·${k}: ${JSON.stringify(whole(r.prompts[0]!, l))} — 「${word}」 없음`);
        vi.unstubAllGlobals();
      }
    expect(left, `한글이 남은 글 ${left.length}\n${left.join('\n')}`).toEqual([]);
    expect(names, names.join('\n')).toEqual([]);
  });

  it('물음이 떠 있는 동안 화면 언어를 바꾸면 물음을 다시 만드는 함수(relabel — 341차 App.relabelPrompt 길)가 새 언어 낱말을 끼운다', async () => {
    const h = makeHarness();
    Object.assign(h.app, { findCommand: () => undefined, snapModes: new Set<string>(), osnapOn: false, busyCommand: null });
    registerUtil2MiscCommands(h.app);
    const seen: string[] = [];
    const ctx = {
      app: h.app,
      print: () => {},
      group: 99,
      async getPoint(prompt: string, opt: { relabel?: () => string } = {}) {
        seen.push(prompt);
        inLanguage('de');
        seen.push(opt.relabel?.() ?? '(relabel 없음)');
        vi.unstubAllGlobals();
        return { point: { x: 1, y: 2 }, snap: null };
      },
    };
    const cal = (h.app as unknown as { commands: Map<string, { run(c: unknown, arg?: string): Promise<void> }> }).commands.get('CAL')!;
    await cal.run(ctx, 'end');
    expect(seen).toEqual([`>> ${SNAP_NAMES.end} 선택:`, `>> ${CATALOG.de![SNAP_NAMES.end!]} 선택:`]);
  });

  it('정적 가드: src/app에서 한글 든 템플릿 글의 ${…} 자리에 스냅 이름(SNAP_NAMES[…])을 uiText 없이 끼우지 않는다', () => {
    const SRC = new URL('../src/app/', import.meta.url);
    const walk = (dir: URL, pre = ''): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(new URL(`${d.name}/`, dir), `${pre}${d.name}/`) : d.name.endsWith('.ts') ? [`${pre}${d.name}`] : []));
    const bad: string[] = [];
    let slots = 0;
    for (const f of walk(SRC))
      readFileSync(new URL(f, SRC), 'utf8')
        .split('\n')
        .forEach((line, i) => {
          for (const t of line.matchAll(/`([^`]*)`/g)) {
            if (!HANGUL.test(t[1]!.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, ''))) continue;
            for (const s of t[1]!.matchAll(/\$\{((?:[^{}]|\{[^{}]*\})*)\}/g)) {
              if (!s[1]!.includes('SNAP_NAMES[')) continue;
              slots++;
              if (!/^\s*uiText\(/.test(s[1]!)) bad.push(`${f}:${i + 1} \${${s[1]}}`);
            }
          }
        });
    expect(bad, `화면 언어로 옮기지 않고 끼운 스냅 이름 ${bad.length}\n${bad.join('\n')}`).toEqual([]);
    // 시험 전제: CAL 물음 자리(util2-misc pickPoints)를 찾는다
    expect(slots).toBeGreaterThanOrEqual(1);
  });
});
