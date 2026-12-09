/**
 * DWG PDF 변환 쪽(dwg-pdf-converter/index.html)의 입구: 편집기 없이 엔진 워커로 열고 편집기 출력 길(app/plotpages.ts·app/export.ts)로 PDF를 만든다
 * (편집기 조각·명령·화면 그리기를 받지 않는다).
 * 방문 통계·광고 자리·테마·화면 언어는 DWG 버전 변환 쪽(main.ts)과 같은 규칙 — 광고는 파일을 넣기 전까지, 방문 통계는 앱(dwgdxf)으로 센다.
 */
import { initAnalytics } from 'opencad-site-kit/analytics';
import { adSlot } from 'opencad-site-kit/ads';
import { OPENCAD_ANALYTICS } from 'opencad-site-kit/presets/opencad';
import { resolvePages } from 'opencad-site-kit/seo/pages';
import metadata from '../../site/metadata.json';
import { pages } from '../../site/pages.mjs';
import { EngineClient } from '../app/engine';
import { installLocalization } from '../app/i18n';
import { applyColorTheme, colorTheme } from '../app/theme';
import { lazyWork, mountPdfConverter } from './pdf-page';
import { appRootUrl } from './rules';
import './convert.css';

const PATH = 'dwg-pdf-converter/';
const root = document.getElementById('app');
if (root) {
  applyColorTheme(colorTheme());
  initAnalytics(OPENCAD_ANALYTICS, 'dwgdxf');
  // 글꼴은 앱 뿌리의 fonts/(편집기와 같은 대체 글꼴 — 문자를 그릴 때 워커가 받는다). PDF 만들기(편집기 출력 길)는 첫 파일을 넣을 때 받는다
  const engine = new EngineClient(new URL('fonts/noto-sans-kr/', appRootUrl(location.href, PATH)).href);
  mountPdfConverter(root, lazyWork(async () => new (await import('./pdf-make')).PdfMaker(engine)));
  // 광고 자리: 끌어 놓기 칸 아래 안내 줄 뒤. 파일을 넣으면(beginOpen) 새로 요청하지 않고 접는다
  root.querySelector('#cv-ad')?.append(adSlot());
  // 언어를 바꾸면 머리 정보는 이 도구 쪽의 것(site/pages.mjs — 빌드의 tools/site.mjs와 같은 목록)으로
  const page = resolvePages(metadata, null, pages).find((p) => p.path === PATH);
  void installLocalization(root, { page });
}
