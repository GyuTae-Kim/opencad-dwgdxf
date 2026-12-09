// 앱 안 도구 쪽 목록(opencad-site-kit 「도구 쪽」 — README "도구 쪽"). 빌드의 tools/site.mjs와 도구 쪽 화면(src/convert)이 같이 쓰도록 node 모듈을 가져오지 않는다.
// 쪽의 사이트 정보는 준 열쇠만 앱의 site/metadata.json을 바꾼다(공유 그림·작성자·사이트 이름은 앱 것). 다른 언어 쪽은 앱 사전(site/locales)으로 옮긴다
import converter from './pages/dwg-version-converter.json' with { type: 'json' };
import pdf from './pages/dwg-pdf-converter.json' with { type: 'json' };
import commands from './pages/autocad-commands.json' with { type: 'json' };

export const pages = [
  { path: 'dwg-version-converter/', name: 'DWG 버전 변환', metadata: converter },
  { path: 'dwg-pdf-converter/', name: 'DWG PDF 변환', metadata: pdf },
  { path: 'autocad-commands/', name: 'AutoCAD 명령어 사전', metadata: commands },
];
