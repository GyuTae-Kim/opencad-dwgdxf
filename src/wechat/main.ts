/**
 * 위챗으로 받은 CAD 파일 열기 쪽(wechat/index.html — 유입 늘리기 ⑤)의 입구: 테마·방문 통계·광고 자리만(쪽 글은 정적 HTML이고 언어 쪽은 빌드 번역기가
 * 이미 옮겼다. 편집기 조각·사전 받기 없음). 방문 통계는 앱(dwgdxf)으로 세고 쪽 주소·제목은 공용 설정의 도구 쪽(「OpenCAD | 위챗 파일 열기」)을 따른다.
 * 광고 자리는 휴대폰 안내 아래 한 곳(AutoCAD 명령어 사전 쪽과 같은 꼴 — 읽는 흐름을 단계 목록 안에서 끊지 않게).
 */
import { initAnalytics } from 'opencad-site-kit/analytics';
import { adSlot } from 'opencad-site-kit/ads';
import { OPENCAD_ANALYTICS } from 'opencad-site-kit/presets/opencad';
import { applyColorTheme, colorTheme } from '../app/theme';
import '../convert/convert.css';
import './wechat.css';

const root = document.getElementById('app');
if (root) {
  applyColorTheme(colorTheme());
  initAnalytics(OPENCAD_ANALYTICS, 'dwgdxf');
  root.querySelector('#cv-ad')?.append(adSlot());
}
