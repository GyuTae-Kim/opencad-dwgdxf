/**
 * AutoCAD 명령어 사전 쪽(autocad-commands/index.html)의 입구: 찾기 칸·쪽 안 링크·테마·방문 통계·광고 자리만(편집기 조각·사전 받기 없이 — 쪽 글은 빌드가 만든
 * 정적 HTML이고 언어 쪽은 빌드 번역기가 이미 옮겼다. 언어는 쪽 머리의 언어 줄로 바꾼다).
 * 방문 통계는 앱(dwgdxf)으로 세고 쪽 주소·제목은 공용 설정의 도구 쪽(OPENCAD_ANALYTICS.apps.dwgdxf.pages — 「OpenCAD | AutoCAD 명령어 사전」)을 따른다.
 * 써 보기 링크(../?sample&cmd=…)를 누르면 공용 방문 통계가 앱으로 가는 링크(viewer_open — target_tool dwgdxf)로 센다(주소의 검색 글은 보내지 않는다).
 * 광고 자리는 자주 쓰는 단축키 표 아래 한 곳(분류표 앞 — 읽는 흐름을 표 안에서 끊지 않게).
 */
import { initAnalytics } from 'opencad-site-kit/analytics';
import { adSlot } from 'opencad-site-kit/ads';
import { OPENCAD_ANALYTICS } from 'opencad-site-kit/presets/opencad';
import { applyColorTheme, colorTheme } from '../app/theme';
import { localAnchors, mountSearch } from './search';
import '../convert/convert.css';
import './commands.css';

const root = document.getElementById('app');
if (root) {
  applyColorTheme(colorTheme());
  initAnalytics(OPENCAD_ANALYTICS, 'dwgdxf');
  localAnchors(root);
  mountSearch(root);
  root.querySelector('#cv-ad')?.append(adSlot());
}
