// 앱 안 도구 쪽 목록(opencad-site-kit 「도구 쪽」 — README "도구 쪽"). 빌드의 tools/site.mjs와 도구 쪽 화면(src/convert)이 같이 쓰도록 node 모듈을 가져오지 않는다.
// 쪽의 사이트 정보는 준 열쇠만 앱의 site/metadata.json을 바꾼다(공유 그림·작성자·사이트 이름은 앱 것). 다른 언어 쪽은 앱 사전(site/locales)으로 옮긴다
import converter from './pages/dwg-version-converter.json' with { type: 'json' };
import pdf from './pages/dwg-pdf-converter.json' with { type: 'json' };
import commands from './pages/autocad-commands.json' with { type: 'json' };
import wechat from './pages/wechat.json' with { type: 'json' };

export const pages = [
  { path: 'dwg-version-converter/', name: 'DWG 버전 변환', metadata: converter },
  { path: 'dwg-pdf-converter/', name: 'DWG PDF 변환', metadata: pdf },
  { path: 'autocad-commands/', name: 'AutoCAD 명령어 사전', metadata: commands },
  // 위챗으로 받은 CAD 파일 여는 법(유입 늘리기 ⑤ — 중국 방문자는 위챗 대화의 링크로 들어온다. 시작 화면 위챗 띠의 안내 링크가 여기로)
  { path: 'wechat/', name: '위챗 파일 열기', metadata: wechat },
];
