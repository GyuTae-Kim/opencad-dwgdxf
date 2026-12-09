/**
 * 위챗으로 받은 CAD 파일 열기 쪽(wechat/index.html — 유입 늘리기 ⑤, 중국어가 주 독자). 번역 감사(모든 글 마디가 네 사전에 있고 다른 언어 쪽에 한국어 0)는
 * tests/convert/i18n.test.ts의 도구 쪽 표가 본다. 여기서는
 *  가) 사실: 메뉴 이름 판·언어 차이 한 줄, 컴퓨터·휴대폰·위챗 안 브라우저 단계에 위챗 메뉴 원문(在文件夹中显示·另存为·用其他应用打开·存储到“文件”·在浏览器打开),
 *      자주 묻는 질문(不支持预览·설정 › 파일 관리), 큰 「파일 열기」는 앱 뿌리, 광고 자리 하나
 *  나) 형식별 앱 링크: DWG·DXF는 이 앱(../), STEP·SKP·IFC·NC는 다른 OpenCAD 앱 — 빌드 번역기로 옮긴 언어 쪽에서는 모두 그 언어 주소
 *  다) 중국어 쪽 제목은 사양 그대로(微信里收到的 CAD 文件怎么打开), 시작 화면 위챗 띠의 안내 링크(site-kit weChatGuideUrl)가 이 쪽의 그 언어 주소
 *  라) 쪽 스크립트는 테마·방문 통계(dwgdxf)·광고 자리만
 */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { localizeHtml } from 'opencad-site-kit/i18n/localization-plugin';
import { weChatGuideUrl } from 'opencad-site-kit/wechat';
import { site } from '../../tools/site.mjs';

const { JSDOM } = createRequire(import.meta.url)('jsdom');
const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const HTML = read('wechat/index.html');
const PAGE = site.pages.find((p) => p.path === 'wechat/')!;
const LANGS = ['en', 'ja', 'zh-CN', 'de'] as const;
const doc = (html: string): Document => new JSDOM(html).window.document;
/** 빌드가 쪽마다 하는 것처럼 머리 정보를 넣고 그 언어로 옮긴 쪽 */
const localized = (lang: string): Document =>
  doc(localizeHtml(HTML.replace('<!-- site-metadata -->', `<!-- localized-metadata:start -->${site.renderMetadata('ko', PAGE)}<!-- localized-metadata:end -->`), lang, site, PAGE));
/** 다른 OpenCAD 앱(형식별) */
const OTHER_APPS = ['opencad-step', 'opencad-skp', 'opencad-ifc', 'opencad-nc'];

describe('가) 쪽 글의 사실', () => {
  const d = doc(HTML);
  const text = d.body.textContent!.replace(/\s+/g, ' ');

  it('메뉴 이름 차이 한 줄, 위챗 메뉴 원문, 자주 묻는 질문 둘(不支持预览·파일 위치)', () => {
    expect(d.querySelector('.wx-note')?.textContent).toBe('위챗 메뉴 이름은 위챗 판과 언어에 따라 조금 다를 수 있습니다.');
    for (const menu of ['在文件夹中显示', '另存为', '用其他应用打开', '存储到“文件”', '在浏览器打开', '不支持预览']) expect(text, menu).toContain(menu);
    expect(text).toContain('「설정 › 파일 관리」');
    expect(text).toContain('Download › WeiXin');
    expect([...d.querySelectorAll('.cv-guide h2')].map((h) => h.textContent)).toEqual([
      '컴퓨터 위챗에서 받은 파일',
      '휴대폰 위챗에서 받은 파일',
      '위챗 안에서 OpenCAD 링크를 열었을 때',
      '파일 형식별 OpenCAD 앱',
      '다른 사람에게 도면을 보여 줄 때',
      '자주 묻는 질문',
    ]);
  });

  it('큰 「파일 열기」는 앱 뿌리, 광고 자리 하나, 스크립트는 쪽 입구 하나', () => {
    const open = d.querySelector<HTMLAnchorElement>('.wx-open a.btn.primary')!;
    expect([open.textContent, open.getAttribute('href')]).toEqual(['파일 열기', '../']);
    expect(d.querySelectorAll('#cv-ad').length).toBe(1);
    expect([...d.querySelectorAll('script[src]')].map((s) => s.getAttribute('src'))).toEqual(['/src/wechat/main.ts']);
  });
});

describe('나) 형식별 앱 링크 — 언어 쪽에서는 그 언어 주소', () => {
  it('원문: DWG·DXF는 이 앱(../), 나머지 넷은 다른 OpenCAD 앱 뿌리', () => {
    const links = [...doc(HTML).querySelectorAll('.wx-apps a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['../', ...OTHER_APPS.map((a) => `https://gyutae-kim.github.io/${a}/`)]);
  });

  it('언어 쪽 넷: 다섯 앱 링크가 모두 그 언어 주소', () => {
    for (const l of LANGS) {
      const links = [...localized(l).querySelectorAll('.wx-apps a')].map((a) => a.getAttribute('href'));
      expect(links, l).toEqual([`https://gyutae-kim.github.io/opencad-dwgdxf/${l}/`, ...OTHER_APPS.map((a) => `https://gyutae-kim.github.io/${a}/${l}/`)]);
    }
  });
});

describe('다) 중국어 쪽과 시작 화면 띠의 안내 링크', () => {
  it('중국어 쪽 제목은 사양 그대로, 메뉴 원문은 「」로', () => {
    const zh = localized('zh-CN');
    expect(zh.querySelector('h1')?.textContent).toBe('微信里收到的 CAD 文件怎么打开');
    expect(zh.querySelector('.wx-steps li')?.textContent).toBe('在聊天窗口中右键点击文件，选择「在文件夹中显示」或「另存为」。');
    expect(zh.documentElement.lang).toBe('zh-CN');
  });

  it('weChatGuideUrl(언어)는 이 쪽의 그 언어 주소(한국어는 뿌리)', () => {
    expect(weChatGuideUrl('ko')).toBe(PAGE.url);
    for (const l of LANGS) expect(weChatGuideUrl(l), l).toBe(`${PAGE.url}${l}/`);
  });
});

describe('라) 쪽 스크립트', () => {
  it('테마·방문 통계(앱 dwgdxf)·광고 자리만 — 편집기 조각을 가져오지 않는다', () => {
    const main = read('src/wechat/main.ts');
    expect(main).toContain("initAnalytics(OPENCAD_ANALYTICS, 'dwgdxf');");
    expect(main).toContain("root.querySelector('#cv-ad')?.append(adSlot());");
    const imports = [...main.matchAll(/^import .*from '([^']+)'|^import '([^']+)'/gm)].map((m) => m[1] ?? m[2]);
    expect(imports).toEqual(['opencad-site-kit/analytics', 'opencad-site-kit/ads', 'opencad-site-kit/presets/opencad', '../app/theme', '../convert/convert.css', './wechat.css']);
  });
});
