/**
 * DWG 버전 변환 쪽(dwg-version-converter/index.html)의 입구: 편집기 없이 엔진 워커로 읽기 → 쓰기만 한다(편집기 조각·화면 그리기를 받지 않는다).
 * 방문 통계·광고 자리는 앱 시작 화면과 같은 규칙(광고는 파일을 넣기 전까지 — opencad-site-kit/ads), 테마·화면 언어는 편집기와 같은 저장 값·사전.
 */
import { initAnalytics } from 'opencad-site-kit/analytics';
import { adSlot } from 'opencad-site-kit/ads';
import { OPENCAD_ANALYTICS } from 'opencad-site-kit/presets/opencad';
import { EngineClient } from '../app/engine';
import { installLocalization } from '../app/i18n';
import { applyColorTheme, colorTheme } from '../app/theme';
import { mountConverter } from './page';
import { appRootUrl } from './rules';
import './convert.css';

const root = document.getElementById('app');
if (root) {
  applyColorTheme(colorTheme());
  initAnalytics(OPENCAD_ANALYTICS, 'dwgdxf');
  // 글꼴은 앱 뿌리의 fonts/(여러 단 문자를 R2018 전으로 나눌 때만 받는다 — 워커 convert)
  mountConverter(root, new EngineClient(new URL('fonts/noto-sans-kr/', appRootUrl(location.href)).href));
  // 광고 자리: 끌어 놓기 칸 아래 안내 줄 뒤. 파일을 넣으면(beginOpen) 새로 요청하지 않고 접는다
  root.querySelector('#cv-ad')?.append(adSlot());
  void installLocalization(root, { metadata: false });
}
