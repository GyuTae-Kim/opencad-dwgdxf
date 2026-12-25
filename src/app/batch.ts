/**
 * DWGCONVERT(여러 도면 바꾸기 — 790차)의 명령 등록. 창과 셈은 부를 때 받는다(batch-ui.ts · batchrun.ts).
 *
 * 근거(AutoCAD 도움말을 읽음 — 「DWG Convert Dialog Box」 · 「Modify Conversion Setup Dialog Box」): 파일을 목록에 모아 한 형식으로 바꾸고 제자리 · 폴더 · ZIP으로 낸다.
 * 정한 것: 제자리 덮어쓰기는 두지 않는다(원본은 그대로 둔다). 글 찾아 바꾸기 · 속성 값 바꾸기 · PDF · 바꾸기 전에 보기 · 결과 표는 AutoCAD의 이 명령에 없다
 */
import type { App } from './app';

export function registerBatchCommands(app: App): void {
  app.register({ name: 'DWGCONVERT', title: '여러 도면 바꾸기', noDoc: true, run: async () => (await import('./batch-ui')).openBatch(app) });
}
