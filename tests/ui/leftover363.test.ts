// @vitest-environment jsdom
/**
 * 363차: 361·362차가 보고 둔 작은 것 둘(표는 CHANGELOG 363차 절).
 * (가) 문서 탭 닫기 단추 이름(aria-label)이 처음 이름(name)이라, 다른 이름으로 저장(SAVEAS)·복구본·DXF로 연 뒤 DWG로 저장한 도면은
 *      보이는 탭 글(saveName)과 달랐다(361차 (3) — WCAG 2.5.3·4.1.2: 말로 「평면도 닫기」를 부를 수 없음). 이제 탭 글과 같은 저장 이름의 「{0} 닫기」.
 * (나) 도면층 필터 삭제 안내 둘째 문장 「지우는 필터 안에 남길 필터가 있으면 그 필터는 위쪽으로 옮겨 남깁니다」 — 앱은 남길 필터를
 *      가장 가까운 남는 부모 아래로 옮긴다(layerfilter-core.ts deleteLayerFilters, tests/layerfilter/app.test.ts 「가장 가까운 남는 부모 아래로」).
 *      영어·일본어·중국어·독일어 값이 「맨 위로」(to the top·上側·顶部·nach oben)로 읽히던 것을 부모 쪽 단계 뜻으로(362차 (2)). 원문·열쇠 수 그대로.
 * 낮은 화면 휴대폰 결과 카드의 Tab 차례(362차 (1))는 보통 화면과 낮은 화면의 보이는 차례가 달라 한쪽을 맞추면 다른 쪽이 어긋나 둠(설계 결정 — 이 시험 밖).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ft } from '../../src/app/filetext';
import { h as el } from '../../src/app/ui/dom';
import { Shell } from '../../src/app/ui/shell';

// jsdom 환경에서는 import.meta.url이 file: 주소가 아니다 — 저장소 뿌리(vitest가 도는 곳)에서 찾는다
const dict = (l: string): Record<string, string> => JSON.parse(readFileSync(join(process.cwd(), 'site/locales', `${l}.json`), 'utf8'));

afterEach(() => {
  document.body.replaceChildren();
});

describe('문서 탭 닫기 단추 이름 = 보이는 탭 글의 저장 이름(363차)', () => {
  it('다른 이름으로 저장한 도면·저장하지 않은 변경이 있는 복구본·이름이 같은 도면 — 닫기 단추 이름은 탭 글의 이름으로 「{0} 닫기」', () => {
    const docs = [
      { name: '도면1.dxf', saveName: '평면도.dwg', size: 0, session: { dirty: false } },
      { name: '복구.dwg', saveName: '단면도.dwg', size: 0, session: { dirty: true } },
      { name: '입면도.dwg', saveName: '입면도.dwg', size: 0, session: { dirty: false } },
    ];
    const app = { docs, active: docs[0], activate() {}, close() {} };
    const fileTabs = el('div', { class: 'filetabs' });
    document.body.append(fileTabs);
    // 셸 전체를 만들지 않고 도면 탭 줄만 그린다(tabkeys259·relang349 꼴 — 리본 단추 상태 맞추기는 빈 함수)
    const sh = Object.assign(Object.create(Shell.prototype) as object, { app, fileTabs, refreshRibbonState() {} }) as unknown as { refreshTabs(): void };
    sh.refreshTabs();
    // 첫 탭은 「시작」(닫기 단추 없음)
    const tabs = [...fileTabs.querySelectorAll('.filetab')].slice(1);
    expect(tabs.map((t) => ({ text: t.querySelector('.filetab-open')?.textContent, close: t.querySelector('.x')?.getAttribute('aria-label') }))).toEqual([
      { text: '평면도.dwg', close: `${ft('평면도.dwg')} 닫기` },
      { text: '단면도.dwg *', close: `${ft('단면도.dwg')} 닫기` },
      { text: '입면도.dwg', close: `${ft('입면도.dwg')} 닫기` },
    ]);
  });
});

describe('도면층 필터 삭제 안내 — 남길 필터를 옮기는 곳은 부모 쪽 단계(363차)', () => {
  const KEEP = '남길 필터를 왼쪽 "유지할 필터" 목록으로 옮긴 뒤 "필터 삭제"를 누르십시오. 지우는 필터 안에 남길 필터가 있으면 그 필터는 위쪽으로 옮겨 남깁니다.';
  const PARENT_KEY = '부모 필터 "{0}"을(를) 찾을 수 없습니다.';
  /** 언어마다 「맨 위로」 뜻 낱말(옛 값 — 없어야 함)과 부모 쪽 단계 낱말(고친 값에서 읽음 — 사전의 「부모 필터」 값과 같은 낱말) */
  const WORDS: Record<string, { top: RegExp; parent: string }> = {
    en: { top: /top/i, parent: 'parent' },
    ja: { top: /上側|一番上|最上|トップ/, parent: '親' },
    'zh-CN': { top: /顶部|顶层|最上|置顶/, parent: '父级' },
    de: { top: /nach oben|ganz oben|oberst/i, parent: 'übergeordnet' },
  };

  it('영어·일본어·중국어·독일어 값에 「맨 위」 뜻 낱말이 없고 부모 쪽 단계 낱말이 있다(부모 필터 오류 글과 같은 낱말)', () => {
    for (const [l, w] of Object.entries(WORDS)) {
      const d = dict(l);
      const v = d[KEEP] ?? '';
      expect(v, `${l}: 값 없음`).not.toBe('');
      expect(v, `${l}: ${v}`).not.toMatch(w.top);
      expect(v.toLowerCase(), `${l}: ${v}`).toContain(w.parent);
      expect((d[PARENT_KEY] ?? '').toLowerCase(), `${l}: ${PARENT_KEY}`).toContain(w.parent);
    }
    // 앱이 옮긴다 — 사용자에게 옮기라고 시키는 꼴(옛 중국어 값 「请将该过滤器移到顶部」)이 아님
    expect(dict('zh-CN')[KEEP]).not.toContain('请将该过滤器');
  });
});
