/**
 * DWGCONVERT(여러 도면 바꾸기 — 790차) · COMPARESET(여러 도면을 앞 판과 견주기 — 791차) · TITLESET(여러 도면 표제란 고치기 — 792차) ·
 * CHECKSET(여러 도면 점검 — 793차) · QTYSET(여러 도면 수량 — 794차) · SHEETLIST(도면 목록표 — 794차) · SENDSET(보낼 묶음 만들기 — 795차) · MODELSHEETS(모형에 든 도면 — 797차) ·
 * WORDSET(두 말 도면 — 800차) · LAYOUTSET(배치 한꺼번에 만들기 — 801차)의 명령 등록. 창과 셈은
 * 부를 때 받는다(batch-ui.ts · compareset-ui.ts · titleset-ui.ts · checkset-ui.ts · qtyset-ui.ts · sendset-ui.ts · modelsheets-ui.ts · wordset-ui.ts · layoutset-ui.ts).
 *
 * 근거(AutoCAD 도움말을 읽음 — 「DWG Convert Dialog Box」 · 「Modify Conversion Setup Dialog Box」): 파일을 목록에 모아 한 형식으로 바꾸고 제자리 · 폴더 · ZIP으로 낸다.
 * 정한 것: 제자리 덮어쓰기는 두지 않는다(원본은 그대로 둔다). 글 찾아 바꾸기 · 속성 값 바꾸기 · PDF · 바꾸기 전에 보기 · 결과 표는 AutoCAD의 이 명령에 없다
 */
import type { App } from './app';

export function registerBatchCommands(app: App): void {
  app.register({ name: 'DWGCONVERT', title: '여러 도면 바꾸기', noDoc: true, run: async () => (await import('./batch-ui')).openBatch(app) });
  // AutoCAD의 도면 비교는 한 쌍씩이라, 여럿을 한꺼번에 견주는 명령과 그 이름은 정한 것이다
  app.register({ name: 'COMPARESET', title: '여러 도면 비교', noDoc: true, run: async () => (await import('./compareset-ui')).openCompareSet(app) });
  // 바뀐 자리에 구름과 번호를 달고 개정 표에 줄을 넣는 명령을 AutoCAD에서 찾지 못했다(REVCLOUD는 구름을 하나씩 그린다). 이 명령과 그 이름은 정한 것이다(806차)
  app.register({ name: 'REVISIONSET', title: '개정 표시', noDoc: true, run: async (ctx, arg) => (arg?.trim().toUpperCase() === 'MERGE' ? (await import('./reviseset-ui')).mergeClouds(app, ctx) : (await import('./compareset-ui')).openRevise(app)) });
  // AutoCAD의 ATTOUT · ATTIN은 열린 도면 하나의 속성만 표로 내고 들인다. 여럿을 한 표에서 고치는 명령과 그 이름은 정한 것이다(792차)
  app.register({ name: 'TITLESET', title: '여러 도면 표제란 고치기', noDoc: true, run: async () => (await import('./titleset-ui')).openTitleSet(app) });
  // AutoCAD의 기계 툴셋에는 글을 사전 파일과 견주어 바꾸는 Language Converter가 있으나(도움말을 읽음) 표로 뽑고 두 말로 함께 적는 것은 없다. 이 명령과 그 이름은 정한 것이다(800차)
  app.register({ name: 'WORDSET', title: '두 말 도면', noDoc: true, run: async () => (await import('./wordset-ui')).openWordSet(app) });
  // AutoCAD의 Batch Standards Checker는 따로 있는 프로그램이고 이름 있는 객체를 표준과 견줄 뿐이다. 이 명령과 그 이름은 정한 것이다(793차)
  app.register({ name: 'CHECKSET', title: '여러 도면 점검', noDoc: true, run: async () => (await import('./checkset-ui')).openCheckSet(app) });
  // AutoCAD의 데이터 추출은 도면 여럿을 고를 수 있으나 두 번 세는 것을 가리지 않고, 도면 목록표는 시트 세트에서만 만든다. 이 명령들과 그 이름은 정한 것이다(794차)
  app.register({ name: 'QTYSET', title: '여러 도면 수량', noDoc: true, run: async (ctx, arg) => (await import('./qtyset-ui')).qtySet(app, ctx, 'qty', arg) });
  // AutoCAD의 ETRANSMIT은 열린 도면(이나 시트 세트) 하나의 전송이다. 도면 여럿의 이름을 표제란에서 짓고, 낸 것을 다시 읽어 견주는 명령과 그 이름은 정한 것이다(795차)
  app.register({ name: 'SENDSET', title: '보낼 묶음 만들기', noDoc: true, run: async () => (await import('./sendset-ui')).openSendSet(app) });
  // 모형에 늘어놓은 도면들을 테두리로 나누는 기능은 AutoCAD에서 찾지 못했다. 이 명령과 그 이름은 정한 것이다(797차)
  app.register({ name: 'MODELSHEETS', title: '모형에 든 도면', run: async (ctx, arg) => (await import('./modelsheets-ui')).openModelSheets(app, ctx, arg) });
  // AutoCAD의 시트 세트는 시트마다 뷰를 끌어다 놓고(도움말을 읽음) 한 뷰씩이다. 모형의 자리 여럿을 배치 하나를 틀로 삼아 한꺼번에 앉히는 명령과 그 이름은 정한 것이다(801차)
  app.register({ name: 'LAYOUTSET', title: '배치 한꺼번에 만들기', run: async (ctx, arg) => (await import('./layoutset-ui')).openLayoutSet(app, ctx, arg) });
  app.register({ name: 'SHEETLIST', title: '도면 목록표', noDoc: true, run: async (ctx, arg) => (await import('./qtyset-ui')).qtySet(app, ctx, 'list', arg) });
}
